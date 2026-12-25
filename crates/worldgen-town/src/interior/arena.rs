//! An arena: sand sunk 10 ft below a ring of stands open to the sky, a gate passage in from the street, a beast
//! gate across from it, the undercroft below (`levels::program`). A pure function of the building's grid and its rng.
//!
//! The sand is one of five floors (`LAYOUTS`), laid in pairs turned half about its middle, so neither gate has the
//! better of it. Every floor of an arena with stands keeps the rules `faults` counts: cover within `COVER_REACH`
//! squares of every open square, no clear sight along the sand's full length or from gate to gate, two ways between
//! the gates apart from each other and two squares wide, every square reached. A footprint too small for stands gets
//! the sand alone behind its gate passage, with cover by the same rules where it has the room.

use super::*;
use std::collections::VecDeque;
use std::rc::Rc;

/// The stands' height over the sand (ft).
pub const RISE_FT: f32 = 10.0;
/// No open square of the sand is more than this from cover (squares, diagonals counted as one).
pub const COVER_REACH: usize = 3;
/// How many floors are tried at most for one that keeps every rule.
const TRIES: usize = 18;
pub const LAYOUTS: [&str; 5] = ["ruins", "high ground", "pits and bridges", "flooded", "beast hunt"];

/// Whether a building is an arena.
pub fn is(b: &town::Building) -> bool {
    func_key(b) == Some("arena")
}

/// Whether two rooms lie open to each other with no wall between: the sand below its stands.
pub fn open_between(a: &str, b: &str) -> bool {
    matches!((a, b), ("arena floor", "stands") | ("stands", "arena floor"))
}

/// Pieces that shape the floor and are walked over: another piece may stand on one, and it may lie in a doorway.
pub fn underfoot(kind: &str) -> bool {
    hall::is_platform(kind) || matches!(kind, "platform" | "steps")
}

/// How many squares in from the outer wall each square is (1 against it, 0 outside).
fn depths(inside: &[bool], nx: usize, ny: usize) -> Vec<usize> {
    let mut d = vec![0; nx * ny];
    let mut q = VecDeque::new();
    let around = |k: usize| {
        let (i, j) = ((k % nx) as isize, (k / nx) as isize);
        [(i, j - 1), (i + 1, j), (i, j + 1), (i - 1, j)].map(|(a, b)| (a >= 0 && b >= 0 && a < nx as isize && b < ny as isize).then(|| b as usize * nx + a as usize))
    };
    for k in (0..nx * ny).filter(|&k| inside[k]) {
        if around(k).iter().any(|m| m.is_none_or(|m| !inside[m])) {
            d[k] = 1;
            q.push_back(k);
        }
    }
    while let Some(k) = q.pop_front() {
        for m in around(k).into_iter().flatten() {
            if inside[m] && d[m] == 0 {
                d[m] = d[k] + 1;
                q.push_back(m);
            }
        }
    }
    d
}

/// How deep the stands of an arena on this grid are (squares), 0 where it is too small for any.
pub fn ring(inside: &[bool], nx: usize, ny: usize) -> usize {
    let d = depths(inside, nx, ny);
    [3, 2].into_iter().find(|&r| {
        let (mut x0, mut x1, mut y0, mut y1, mut n) = (nx, 0, ny, 0, 0);
        for k in (0..nx * ny).filter(|&k| d[k] > r) {
            (x0, x1, y0, y1, n) = (x0.min(k % nx), x1.max(k % nx), y0.min(k / nx), y1.max(k / nx), n + 1);
        }
        n >= 126 && x1 - x0 + 1 >= 10 && y1 - y0 + 1 >= 10
    }).unwrap_or(0)
}

/// An arena as the maps draw it from above, from the ground floor one walks into (as a coaching inn's yard:
/// `plans::court_plan`).
pub struct Open {
    /// The middle of its outer wall as its floor plans draw it (world ft; `Shell::outline`).
    pub wall: Vec<P>,
    /// The sand's outline, square by square as the floor has it (world ft).
    pub sand: Vec<P>,
    /// The roofed passages through the stands, the street's and the beasts' (world ft), each from its side on the sand.
    pub gates: Vec<[P; 4]>,
    /// The street door's opening (world ft), its two ends.
    pub door: Option<[P; 2]>,
    /// What stands on the sand and on the stands, as the ground floor has it (grid squares).
    pub pieces: Vec<Item>,
    /// The grid the pieces lie on: its corner (world ft) and the way its x runs (unit).
    pub origin: P,
    pub axis: P,
}

/// The pieces an arena's battlemap draws (`ShapeKind::ArenaPiece`), by their place here (`protocol.ts` has the same list).
pub const PIECES: [&str; 27] = [
    "platform", "water_shallow", "water_deep", "pit", "spiked_pit", "flooded_pit", "sand_hatch", "steps", "rubble", "collapsed_wall", "fallen_column", "wall_stub", "bones", "barricade", "crate", "cage", "timber",
    "pillar", "boulder", "brazier", "bench", "barrel", "barrels", "statue", "stalagmite", "post", "bone_mound",
];

/// Building `b` as `Open`, if it is an arena with stands; `pieces`: with what stands in it (its floor laid whole).
pub fn open(world: &World, t0: &T0, l: &Layout, b: &town::Building, pieces: bool) -> Option<Open> {
    if !is(b) || b.structure != Structure::Roofed || !b.parts.is_empty() || b.poly.len() < 4 {
        return None;
    }
    let sh = Shell::of(l, b);
    let (nx, ny) = (sh.nx, sh.ny);
    if ring(&sh.inside, nx, ny) == 0 {
        return None;
    }
    let designed = (!world.file.edits.designs.is_empty()).then(|| world.file.edits.designs.get(&format!("b:{}:{}", l.index, b.id))).flatten().and_then(|d| design::designed(world, t0, l, l.index as usize, b, d));
    let (cells, kinds, items, doors): (Vec<i16>, Vec<&'static str>, Vec<Item>, Vec<Door>) = match designed {
        Some(it) => {
            let lv = it.levels.into_iter().find(|lv| lv.z == 0)?;
            (lv.cells, lv.rooms.iter().map(|r| r.kind).collect(), lv.furniture, lv.doors)
        }
        None => {
            let front = builder::street_front(l, b, &sh).0;
            let free = |i: isize, j: isize| sh.ext_free(i, j);
            if pieces {
                let (lv, _) = ground(&sh.inside, &sh.whole_by(SEAT), nx, ny, front, &free, floor_seed(world, t0, l, b))?;
                (lv.cells, lv.rooms.iter().map(|r| r.kind).collect(), lv.furniture, lv.doors)
            } else {
                let deep = ring(&sh.inside, nx, ny);
                let from_wall = depths(&sh.inside, nx, ny);
                let (s, d) = sides(front).find_map(|side| {
                    let f = Frame { side, nx, ny };
                    let s = shape(&sh.inside, f, deep, &from_wall)?;
                    front_door(&f, &sh.inside, &s.cells, s.c0..s.c0 + s.wide, &free).map(|d| (s, d))
                })?;
                (s.cells, ROOMS.to_vec(), Vec::new(), vec![d])
            }
        }
    };
    let kind = |k: usize| if cells[k] < 0 { "" } else { kinds[cells[k] as usize] };
    let sand: Vec<bool> = (0..nx * ny).map(|k| kind(k) == "arena floor").collect();
    if !kinds.contains(&"stands") {
        return None;
    }
    let outline = around(&sand, nx, ny)?.into_iter().map(|(x, y)| sh.world_at(x as f64, y as f64)).collect();
    let mut gates = Vec::new();
    for r in 0..kinds.len() as i16 {
        let sq: Vec<usize> = (0..nx * ny).filter(|&k| cells[k] == r && matches!(kinds[r as usize], "gate passage" | "beast pen")).collect();
        let (Some(x0), Some(x1), Some(y0), Some(y1)) = (sq.iter().map(|k| k % nx).min(), sq.iter().map(|k| k % nx + 1).max(), sq.iter().map(|k| k / nx).min(), sq.iter().map(|k| k / nx + 1).max()) else { continue };
        let q = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)];
        // (The side it meets the sand on: the most of its squares there.)
        let meets = |side: usize| {
            sq.iter().filter(|&&k| {
                let (x, y) = (k % nx, k / nx);
                match side {
                    0 => y > 0 && sand[k - nx],
                    1 => x + 1 < nx && sand[k + 1],
                    2 => y + 1 < ny && sand[k + nx],
                    _ => x > 0 && sand[k - 1],
                }
            }).count()
        };
        let Some(side) = (0..4).max_by_key(|&s| (meets(s), 4 - s)).filter(|&s| meets(s) > 0) else { continue };
        gates.push([0, 1, 2, 3].map(|i| q[(side + i) % 4]).map(|(x, y)| sh.world_at(x as f64, y as f64)));
    }
    let pieces = items.into_iter().filter(|it| matches!(kind(it.y as usize * nx + it.x as usize), "arena floor" | "stands") && PIECES.contains(&it.kind)).collect();
    let door = doors.iter().find(|d| d.kind == "front").map(|d| [d.a, d.b].map(|p| sh.world_at(p[0] as f64, p[1] as f64)));
    let wall = if sh.outline.is_empty() { b.poly.clone() } else { sh.outline.iter().map(|p| sh.world_at(p[0], p[1])).collect() };
    Some(Open { wall, sand: outline, gates, door, pieces, origin: sh.origin, axis: sh.u })
}

/// The outline round a set of squares (grid corners, straight runs as one side): the longest way round where there are several.
fn around(on: &[bool], nx: usize, ny: usize) -> Option<Vec<(usize, usize)>> {
    let is = |x: isize, y: isize| x >= 0 && y >= 0 && (x as usize) < nx && (y as usize) < ny && on[y as usize * nx + x as usize];
    // (Each side once, the squares on its right.)
    let mut from: std::collections::BTreeMap<(usize, usize), Vec<(usize, usize)>> = Default::default();
    for k in (0..nx * ny).filter(|&k| on[k]) {
        let (x, y) = (k % nx, k / nx);
        let (i, j) = (x as isize, y as isize);
        for (open, a, b) in [(!is(i, j - 1), (x, y), (x + 1, y)), (!is(i + 1, j), (x + 1, y), (x + 1, y + 1)), (!is(i, j + 1), (x + 1, y + 1), (x, y + 1)), (!is(i - 1, j), (x, y + 1), (x, y))] {
            if open {
                from.entry(a).or_default().push(b);
            }
        }
    }
    let mut best: Vec<(usize, usize)> = Vec::new();
    while let Some((&start, _)) = from.iter().find(|e| !e.1.is_empty()) {
        let (mut at, mut way) = (start, vec![start]);
        while let Some(next) = from.get_mut(&at).and_then(|v| v.pop()) {
            at = next;
            if at == start {
                break;
            }
            way.push(at);
        }
        if way.len() > best.len() {
            best = way;
        }
    }
    let n = best.len();
    let turns: Vec<(usize, usize)> = (0..n).filter(|&i| {
        let (a, b, c) = (best[(i + n - 1) % n], best[i], best[(i + 1) % n]);
        !(a.0 == b.0 && b.0 == c.0 || a.1 == b.1 && b.1 == c.1)
    }).map(|i| best[i]).collect();
    (turns.len() >= 4).then_some(turns)
}

/// The seed an arena's floor is laid from: its own, so that the maps lay the same one without the floors round it.
pub(super) fn floor_seed(world: &World, t0: &T0, l: &Layout, b: &town::Building) -> u64 {
    hash3(world.stream("interior.arena"), town::rng_key(t0, l.index as usize), b.id as i64, 0xa2e)
}

/// What an arena's stands are built of (`Interior::stone`): 1 timber (the north, the west), 2 stone (the south), 3
/// mudbrick (the dry lands), 4 a turfed bank (the steppe); 0 for any other building.
pub fn build_of(l: &Layout, b: &town::Building) -> u8 {
    if is(b) { [1, 1, 2, 3, 4][(l.culture % 5) as usize] } else { 0 }
}

/// `Level::floor` and `Level::ramps` of an arena's ground floor (generated or designed): its stands, platforms, steps.
pub(super) fn shape_floor(lvl: &mut Level, nx: usize) {
    if !lvl.rooms.iter().any(|r| r.kind == "arena floor" && r.squares > 0) {
        return;
    }
    let ny = lvl.cells.len() / nx.max(1);
    let doors: Vec<(usize, usize)> = lvl.doors.iter().filter(|d| d.rooms[1] >= 0).map(|d| {
        let (x, y) = (d.a[0].min(d.b[0]) as usize, d.a[1].min(d.b[1]) as usize);
        let k = y * nx + x;
        if d.a[0] == d.b[0] { (k - 1, k) } else { (k - nx, k) }
    }).collect();
    let kind = |k: usize| lvl.rooms[lvl.cells[k] as usize].kind;
    let step = |a: usize, b: usize| lvl.cells[a] == lvl.cells[b] || doors.contains(&(a.min(b), a.max(b))) || open_between(kind(a), kind(b));
    let f = height::floor(nx, ny, &lvl.cells, &|r| lvl.rooms[r as usize].raise_ft, &lvl.furniture, &step);
    (lvl.floor, lvl.ramps) = height::encode(&f);
}

/// Squares by their depth in from the front side and their place across it.
#[derive(Clone, Copy)]
struct Frame {
    side: usize,
    nx: usize,
    ny: usize,
}

impl Frame {
    fn size(&self) -> (usize, usize) {
        if self.side % 2 == 0 { (self.ny, self.nx) } else { (self.nx, self.ny) }
    }
    fn at(&self, d: usize, a: usize) -> usize {
        let (i, j) = match self.side {
            0 => (a, d),
            1 => (self.nx - 1 - d, a),
            2 => (a, self.ny - 1 - d),
            _ => (d, a),
        };
        j * self.nx + i
    }
    fn of(&self, k: usize) -> (usize, usize) {
        let (i, j) = (k % self.nx, k / self.nx);
        match self.side {
            0 => (j, i),
            1 => (self.nx - 1 - i, j),
            2 => (self.ny - 1 - j, i),
            _ => (i, j),
        }
    }
    /// `design::door_at`'s side (0 east, 1 south, 2 west, 3 north) toward: 0 the front, 1 inward, 2 less across, 3 more.
    fn way(&self, to: usize) -> u16 {
        [[3, 1, 2, 0], [0, 2, 3, 1], [1, 3, 2, 0], [2, 0, 3, 1]][self.side][to]
    }
}

fn door(frame: &Frame, cells: &[i16], k: usize, to: usize, kind: &'static str) -> Option<Door> {
    let (_, other, a, b) = design::door_at((k % frame.nx) as u16, (k / frame.nx) as u16, frame.way(to), frame.nx, frame.ny)?;
    let (r, o) = (cells[k], other.map_or(-1, |o| cells[o]));
    Some(Door { a, b, kind, rooms: if o < 0 { [r, -1] } else { [r.min(o), r.max(o)] }, lock: 0 })
}

/// The ground floor of an arena, and its stair block; None where no front can be had (its plain floor instead).
pub(super) fn ground(inside: &[bool], whole: &[bool], nx: usize, ny: usize, front: usize, ext_free: &dyn Fn(isize, isize) -> bool, seed: u64) -> Option<(Level, [usize; 4])> {
    let deep = ring(inside, nx, ny);
    sides(front).find_map(|side| {
        let f = Frame { side, nx, ny };
        let mut rng = Pcg32::new(hash3(seed, side as i64, 0, 0xa2e), 79);
        if deep > 0 { with_stands(inside, whole, f, deep, ext_free, &mut rng) } else { bare(inside, f, ext_free, &mut rng) }
    })
}

/// The sides its front is tried on, in order.
fn sides(front: usize) -> impl Iterator<Item = usize> {
    std::iter::once(front).chain((0..4).filter(move |&s| s != front))
}

/// The front door of the gate passage: the open edge of it nearest the middle of its front.
fn front_door(f: &Frame, inside: &[bool], cells: &[i16], cols: std::ops::Range<usize>, ext_free: &dyn Fn(isize, isize) -> bool) -> Option<Door> {
    let (nd, _) = f.size();
    let mid = (cols.start + cols.end - 1) as isize;
    let mut cs: Vec<usize> = cols.collect();
    cs.sort_by_key(|&a| ((2 * a as isize - mid).abs(), a));
    cs.into_iter().find_map(|a| {
        let k = (0..nd).map(|d| f.at(d, a)).find(|&k| inside[k])?;
        let (i, j) = ((k % f.nx) as isize, (k / f.nx) as isize);
        let (di, dj) = [(0, -1), (1, 0), (0, 1), (-1, 0)][f.side];
        (cells[k] == 0 && ext_free(i + di, j + dj)).then(|| door(f, cells, k, 0, "front")).flatten()
    })
}

fn room(kind: &'static str, raise_ft: f32) -> Room {
    Room { kind, squares: 0, raise_ft, center: [0.0; 2], shape: 0 }
}

fn level(cells: Vec<i16>, mut rooms: Vec<Room>, doors: Vec<Door>, nx: usize, ny: usize) -> Level {
    finish_rooms(&mut rooms, &cells, nx);
    let walls = wall_runs(&cells, &rooms, nx, ny, &doors);
    Level { z: 0, name: String::new(), elevation_ft: 0.0, cells, rooms, walls, doors, windows: Vec::new(), furniture: Vec::new(), roof: false, has_stairs: true, natural: false, paths: Vec::new(), rim: Vec::new(), links: Vec::new(), floor: String::new(), ramps: Vec::new(), landing: None }
}

/// The stair block on the two squares from (d, a) across.
fn block(f: &Frame, d: usize, a: usize) -> [usize; 4] {
    let (p, q) = (f.at(d, a), f.at(d, a + 1));
    let (x, y) = ((p % f.nx).min(q % f.nx), (p / f.nx).min(q / f.nx));
    [x, y, (p % f.nx).abs_diff(q % f.nx) + 1, (p / f.nx).abs_diff(q / f.nx) + 1]
}

/// The rooms of a ground floor with stands, by their numbers in its cells.
const ROOMS: [&str; 5] = ["gate passage", "arena floor", "stands", "stands", "beast pen"];

/// A ground floor with stands before anything is put on it: its cells (`ROOMS`), the gates' columns (`wide` from `c0`,
/// the portcullis on `gate` and the next), the last row of the passage and the first of the beast gate.
struct Shape {
    cells: Vec<i16>,
    c0: usize,
    wide: usize,
    gate: usize,
    d1: usize,
    d4: usize,
}

fn shape(inside: &[bool], f: Frame, deep: usize, from_wall: &[usize]) -> Option<Shape> {
    let (nx, ny) = (f.nx, f.ny);
    let (nd, na) = f.size();
    // The gates' columns: six or seven in the middle, the portcullis on the middle two.
    let wide = 6 + na % 2;
    let c0 = (na - wide) / 2;
    let gate = c0 + wide / 2 - 1;
    // Rooms: 0 the gate passage, 1 the sand, 2 and 3 the stands either side, 4 the beast gate.
    let mut cells = vec![-1i16; nx * ny];
    for k in (0..nx * ny).filter(|&k| inside[k]) {
        let (d, a) = f.of(k);
        cells[k] = if from_wall[k] > deep {
            1
        } else if (c0..c0 + wide).contains(&a) {
            if d < nd / 2 { 0 } else { 4 }
        } else if a < c0 {
            2
        } else {
            3
        };
    }
    // (The passage and the beast gate run straight back to the sand, `deep` squares each.)
    let last = |r: i16, a: usize| (0..nd).filter(|&d| cells[f.at(d, a)] == r).max();
    let first = |r: i16, a: usize| (0..nd).find(|&d| cells[f.at(d, a)] == r);
    let (d1, d4) = (last(0, gate)?, first(4, gate)?);
    let at = |d: usize, a: usize| f.at(d, a);
    let ok = d1 + 1 >= deep
        && [gate, gate + 1].iter().all(|&a| cells[at(d1 + 1, a)] == 1 && cells[at(d4 - 1, a)] == 1 && cells[at(d1, a)] == 0 && cells[at(d4, a)] == 4)
        && [c0, c0 + 1].iter().all(|&a| cells[at(d1, a)] == 0);
    (ok && rooms_whole(&cells, nx, ny)).then_some(Shape { cells, c0, wide, gate, d1, d4 })
}

fn with_stands(inside: &[bool], whole: &[bool], f: Frame, deep: usize, ext_free: &dyn Fn(isize, isize) -> bool, rng: &mut Pcg32) -> Option<(Level, [usize; 4])> {
    let (nx, ny) = (f.nx, f.ny);
    let (nd, _) = f.size();
    let from_wall = depths(inside, nx, ny);
    let Shape { cells, c0, wide, gate, d1, d4 } = shape(inside, f, deep, &from_wall)?;
    let at = |d: usize, a: usize| f.at(d, a);
    let mut doors = vec![front_door(&f, inside, &cells, c0..c0 + wide, ext_free)?];
    for a in [gate, gate + 1] {
        doors.push(door(&f, &cells, at(d1, a), 1, "portcullis")?);
        doors.push(door(&f, &cells, at(d4, a), 0, "portcullis")?);
    }
    // Up to the stands each side: a door off the passage a row before the stairs, two squares of steps past it.
    let sd = d1.checked_sub(1)?;
    let mut steps = Vec::new();
    for (a, to, s) in [(c0, 2, [c0 - 1, c0 - 2]), (c0 + wide - 1, 3, [c0 + wide, c0 + wide + 1])] {
        if s.iter().any(|&s| !matches!(cells[at(sd, s)], 2 | 3)) || cells[at(sd, a)] != 0 {
            return None;
        }
        doors.push(door(&f, &cells, at(sd, a), to, "door")?);
        // (Each step's back is the way up: 0 north 1 east 2 south 3 west.)
        let up = [1u8, 2, 3, 0][f.way(to) as usize];
        steps.extend(s.map(|s| (at(sd, s), up)));
    }
    let st = block(&f, d1, c0);
    let sand: Vec<bool> = cells.iter().map(|&c| c == 1).collect();
    let floor = Sand::laid(f, sand, gate, true, rng);
    let rooms = ROOMS.map(|k| room(k, if k == "stands" { RISE_FT } else { 0.0 })).to_vec();
    let mut lvl = level(cells, rooms, doors, nx, ny);
    lvl.furniture = floor.items;
    let put = |lvl: &mut Level, kind: &str, k: usize, back: Option<u8>| {
        lvl.furniture.extend(building_item(kind, k % nx, k / nx, 1, 1).map(|it| Item { back, ..it }));
    };
    for &(k, up) in &steps {
        put(&mut lvl, "steps", k, Some(up));
    }
    put(&mut lvl, "winch", at(d1, c0 + wide - 1), None);
    // The beasts' cages against the wall either side of their gate.
    for a in [c0, c0 + wide - 1] {
        if let Some(d) = (d4..nd).rev().find(|&d| lvl.cells[at(d, a)] == 4) {
            put(&mut lvl, "cage", at(d, a), None);
        }
    }
    seats(&mut lvl, nx, ny, &from_wall, whole, deep, &steps.iter().map(|s| s.0).collect::<Vec<_>>());
    reaches_all(&lvl, nx, ny, st).then_some((lvl, st))
}

/// How far inside the outer wall a bench's square must lie (squares; a hair under none: a side along the grid's own).
pub(super) const SEAT: f64 = -1e-6;
/// The shortest straight stretch of a stand that has benches (squares).
const ROW: usize = 4;

/// Rows of benches along the stands, each beside the wall it follows and backed to it: every row but the one at the lip
/// (the way along). An aisle runs through all the rows every fourth square, counted out from the middle of a side;
/// the corners (stretches under `ROW` squares, squares the outer wall cuts) and the ground round
/// the steps stay clear.
fn seats(lvl: &mut Level, nx: usize, ny: usize, from_wall: &[usize], whole: &[bool], deep: usize, steps: &[usize]) {
    let stand = |k: usize| matches!(lvl.cells[k], 2 | 3);
    let near_steps = |k: usize| steps.iter().any(|&s| (s % nx).abs_diff(k % nx) + (s / nx).abs_diff(k / nx) <= 1);
    let mut out: Vec<Item> = Vec::new();
    // (The back of a bench: 0 north 1 east 2 south 3 west.)
    for back in 0..4u8 {
        let along_x = back % 2 == 0;
        let (lines, len) = if along_x { (ny, nx) } else { (nx, ny) };
        let at = |line: usize, i: usize| if along_x { line * nx + i } else { i * nx + line };
        // (The square `n` further out, None off the grid.)
        let outward = |k: usize, n: usize| {
            let (x, y) = (k % nx, k / nx);
            match back {
                0 => y.checked_sub(n).map(|y| y * nx + x),
                1 => (x + n < nx).then_some(k + n),
                2 => (y + n < ny).then_some(k + n * nx),
                _ => x.checked_sub(n).map(|x| y * nx + x),
            }
        };
        // (On this side's straight: the wall right behind it, and the same to left and right of it.)
        let own = |k: usize| stand(k) && whole[k] && from_wall[k] < deep.max(2) && outward(k, from_wall[k]).is_none_or(|m| from_wall[m] == 0) && (1..from_wall[k]).all(|n| outward(k, n).is_some_and(|m| from_wall[m] + n == from_wall[k]));
        let aisle = |i: usize| ((2 * i + 1).abs_diff(len) / 2) % 4 == 3;
        for line in 0..lines {
            // (How long the straight stretch square `i` is on runs.)
            let mut stretch = vec![0; len];
            let mut i = 0;
            while i < len {
                let n = (i..len).take_while(|&q| own(at(line, q)) && lvl.cells[at(line, q)] == lvl.cells[at(line, i)]).count();
                stretch[i..i + n].fill(n);
                i += n.max(1);
            }
            let mut i = 0;
            while i < len {
                let k = at(line, i);
                if stretch[i] < ROW || near_steps(k) || aisle(i) {
                    i += 1;
                    continue;
                }
                let n = (i..len).take(3).take_while(|&q| stretch[q] == stretch[i] && !near_steps(at(line, q)) && !aisle(q) && lvl.cells[at(line, q)] == lvl.cells[k]).count();
                if n >= 2 {
                    let (w, h) = if along_x { (n, 1) } else { (1, n) };
                    out.extend(building_item("bench", k % nx, k / nx, w, h).map(|it| Item { back: Some(back), ..it }));
                }
                i += n.max(1);
            }
        }
    }
    // (A corner square may be on two sides' straights: the first one's.)
    let mut held = vec![false; nx * ny];
    for it in out {
        let sq: Vec<usize> = (it.y..it.y + it.h).flat_map(|y| (it.x..it.x + it.w).map(move |x| y as usize * nx + x as usize)).collect();
        if sq.iter().all(|&k| !held[k]) {
            sq.iter().for_each(|&k| held[k] = true);
            lvl.furniture.push(it);
        }
    }
}

/// Too small for stands: a gate passage two squares deep and the sand behind it.
fn bare(inside: &[bool], f: Frame, ext_free: &dyn Fn(isize, isize) -> bool, rng: &mut Pcg32) -> Option<(Level, [usize; 4])> {
    let (nx, ny) = (f.nx, f.ny);
    let (nd, na) = f.size();
    if nd < 7 || na < 6 {
        return None;
    }
    let cells: Vec<i16> = (0..nx * ny).map(|k| if !inside[k] { -1 } else if f.of(k).0 < 2 { 0 } else { 1 }).collect();
    let gate = na / 2 - 1;
    let c0 = (0..na).find(|&a| cells[f.at(1, a)] == 0)?;
    if c0 + 2 > gate || [c0, c0 + 1, gate, gate + 1].iter().any(|&a| cells[f.at(1, a)] != 0) || [gate, gate + 1].iter().any(|&a| cells[f.at(2, a)] != 1) || !rooms_whole(&cells, nx, ny) {
        return None;
    }
    let st = block(&f, 1, c0);
    let mut doors = vec![front_door(&f, inside, &cells, c0 + 1..na, ext_free)?];
    for a in [gate, gate + 1] {
        doors.push(door(&f, &cells, f.at(1, a), 1, "portcullis")?);
    }
    let floor = Sand::laid(f, cells.iter().map(|&c| c == 1).collect(), gate, false, rng);
    let mut lvl = level(cells, vec![room("gate passage", 0.0), room("arena floor", 0.0)], doors, nx, ny);
    lvl.furniture = floor.items;
    reaches_all(&lvl, nx, ny, st).then_some((lvl, st))
}

/// The sand while its floor is laid: squares by (depth from the front gate, place across), in the box round it.
#[derive(Clone)]
struct Sand {
    f: Frame,
    /// The box's first row and column, its size.
    o: (usize, usize),
    n: (usize, usize),
    sand: Vec<bool>,
    /// The gates' first column (box squares).
    gate: usize,
    /// With stands: every rule kept. Without: cover and one way through.
    full: bool,
    held: Vec<bool>,
    solid: Vec<bool>,
    /// Not for a lane: pits, hidden traps, raised floor.
    off: Vec<bool>,
    cover: Vec<bool>,
    tall: Vec<bool>,
    keep: Vec<bool>,
    /// The long lines over the bare sand (`Sand::lines`), found once for every try.
    long: Rc<Vec<Vec<u16>>>,
    items: Vec<Item>,
}

type Spot = (isize, isize, usize, usize);

impl Sand {
    /// The sand with its floor laid: the first try that keeps every rule, else the one that breaks fewest.
    fn laid(f: Frame, mask: Vec<bool>, gate: usize, full: bool, rng: &mut Pcg32) -> Sand {
        let empty = Sand::new(f, &mask, gate, full);
        let kind = if full { rng.below(5) as usize } else { [0, 4][rng.below(2) as usize] };
        let mut best: Option<(usize, Sand)> = None;
        for n in 0..TRIES {
            let mut s = empty.clone();
            // (Hard to do on a small or a square sand: the later tries leave out what is only there for show.)
            // (And the last ones lay another floor.)
            s.lay(LAYOUTS[(kind + n.saturating_sub(7)) % LAYOUTS.len()], n >= 3, rng);
            let bad = s.faults();
            if best.as_ref().is_none_or(|b| bad < b.0) {
                best = Some((bad, s));
            }
            if bad == 0 {
                break;
            }
        }
        best.map_or(empty, |b| b.1)
    }

    fn new(f: Frame, mask: &[bool], gate: usize, full: bool) -> Sand {
        let on: Vec<(usize, usize)> = (0..mask.len()).filter(|&k| mask[k]).map(|k| f.of(k)).collect();
        let lo = on.iter().fold((usize::MAX, usize::MAX), |m, p| (m.0.min(p.0), m.1.min(p.1)));
        let hi = on.iter().fold((0, 0), |m, p| (m.0.max(p.0), m.1.max(p.1)));
        let n = (hi.0 - lo.0 + 1, hi.1 - lo.1 + 1);
        let mut sand = vec![false; n.0 * n.1];
        for (d, a) in on {
            sand[(d - lo.0) * n.1 + a - lo.1] = true;
        }
        let gate = gate - lo.1;
        // (The ground before each gate stays open, four squares across and two deep.)
        let keep = (0..n.0 * n.1).map(|k| {
            let (d, a) = (k / n.1, k % n.1);
            (d < 2 || (full && d + 2 >= n.0)) && a + 1 >= gate && a <= gate + 2
        }).collect();
        let none = vec![false; n.0 * n.1];
        let mut s = Sand { f, o: lo, n, sand, gate, full, held: none.clone(), solid: none.clone(), off: none.clone(), cover: none.clone(), tall: none, keep, long: Rc::default(), items: Vec::new() };
        if full {
            s.long = Rc::new(s.lines());
        }
        s
    }

    fn at(&self, d: isize, a: isize) -> Option<usize> {
        let k = (d >= 0 && a >= 0 && d < self.n.0 as isize && a < self.n.1 as isize).then(|| d as usize * self.n.1 + a as usize)?;
        self.sand[k].then_some(k)
    }

    fn squares(&self, (d, a, dl, aw): Spot) -> Option<Vec<usize>> {
        (0..dl as isize).flat_map(|i| (0..aw as isize).map(move |j| (d + i, a + j))).map(|(d, a)| self.at(d, a)).collect()
    }

    /// The same place turned half about the sand's middle.
    fn twin(&self, (d, a, dl, aw): Spot) -> Spot {
        (self.n.0 as isize - d - dl as isize, self.n.1 as isize - a - aw as isize, dl, aw)
    }

    /// Puts a piece down on free ground (on a platform's top: `top`), no rule looked at.
    fn set(&mut self, kind: &str, s: Spot, back: Option<u8>, top: bool) -> bool {
        let Some(sq) = self.squares(s) else { return false };
        if sq.iter().any(|&k| self.held[k] || self.keep[k] || self.off[k] != top) {
            return false;
        }
        let (p, q) = (self.f.at(s.0 as usize + self.o.0, s.1 as usize + self.o.1), self.f.at(s.0 as usize + s.2 - 1 + self.o.0, s.1 as usize + s.3 - 1 + self.o.1));
        let (x, y) = ((p % self.f.nx).min(q % self.f.nx), (p / self.f.nx).min(q / self.f.nx));
        let (w, h) = ((p % self.f.nx).abs_diff(q % self.f.nx) + 1, (p / self.f.nx).abs_diff(q / self.f.nx) + 1);
        let Some(it) = building_item(kind, x, y, w, h) else { return false };
        let lies = kind == "platform";
        for k in sq {
            self.held[k] = !lies;
            self.solid[k] |= it.blocks_move;
            self.off[k] |= lies || kind == "steps" || matches!(kind, "pit" | "spiked_pit" | "flooded_pit" | "sand_hatch");
            self.cover[k] |= it.cover > 0 || lies;
            self.tall[k] |= it.blocks_move && it.height_ft >= 6.0;
        }
        // (The ground at the foot of a flight stays clear: a step from its back the other way.)
        if let ("steps", Some(b)) = (kind, back) {
            for (i, j) in (0..w).flat_map(|i| (0..h).map(move |j| (x + i, y + j))) {
                let (i, j) = match b {
                    0 => (i, j + 1),
                    1 => (i.wrapping_sub(1), j),
                    2 => (i, j.wrapping_sub(1)),
                    _ => (i + 1, j),
                };
                if i < self.f.nx && j < self.f.ny {
                    let (d, a) = self.f.of(j * self.f.nx + i);
                    if let Some(k) = self.at(d as isize - self.o.0 as isize, a as isize - self.o.1 as isize).filter(|&k| !self.off[k] && !self.held[k]) {
                        self.keep[k] = true;
                    }
                }
            }
        }
        self.items.push(Item { back, ..it });
        true
    }

    /// Every piece of `group` and its twin, or none of them where they break a way through or cut ground off.
    fn put(&mut self, group: &[(&str, Spot, Option<u8>, bool)]) -> bool {
        let was = self.clone();
        for &(kind, s, back, top) in group {
            let t = self.twin(s);
            let turned = back.map(|b| (b + 2) % 4);
            if !self.set(kind, s, back, top) || (t != s && !self.set(kind, t, turned, top)) {
                *self = was;
                return false;
            }
        }
        if self.ways() < self.wanted() || !self.reached() {
            *self = was;
            return false;
        }
        true
    }

    fn one(&mut self, kind: &str, s: Spot) -> bool {
        self.put(&[(kind, s, None, false)])
    }

    /// Whether a piece there stands free: open sand all round it, nothing put down on it.
    fn free(&self, (d, a, dl, aw): Spot) -> bool {
        (d - 1..=d + dl as isize).all(|i| (a - 1..=a + aw as isize).all(|j| self.at(i, j).is_some_and(|k| !self.held[k] && !self.off[k])))
    }

    /// A piece `dl` by `aw` (or turned) somewhere at random, `tries` times over: standing free, else anywhere it goes.
    fn scatter(&mut self, kind: &str, dl: usize, aw: usize, tries: u32, rng: &mut Pcg32) -> bool {
        (0..5 * tries).any(|n| {
            let (dl, aw) = if rng.below(2) == 0 { (dl, aw) } else { (aw, dl) };
            let s = (rng.below(self.n.0 as u32) as isize, rng.below(self.n.1 as u32) as isize, dl, aw);
            (n >= 4 * tries || self.free(s)) && self.one(kind, s)
        })
    }

    /// Two ledges off to the sides, one for each gate: a platform and the steps up it.
    fn ledges(&mut self, inward: u8, rng: &mut Pcg32) {
        let (nd, na) = self.n;
        for n in 0..120 {
            let (d, a) = (1 + rng.below((nd / 2) as u32) as isize, rng.below(na as u32) as isize);
            let (dl, aw) = if rng.below(2) == 0 { (2, 3) } else { (3, 2) };
            if (n >= 80 || self.free((d - 1, a, dl + 1, aw))) && self.put(&[("platform", (d, a, dl, aw), None, false), ("steps", (d - 1, a + aw as isize / 2, 1, 1), Some(inward), false)]) {
                break;
            }
        }
    }

    /// A hazard on the ways between the gates, not in a corner: `dl` by `aw`, else as `scatter` puts it.
    fn peril(&mut self, kind: &str, dl: usize, aw: usize, rng: &mut Pcg32) -> bool {
        let (nd, na) = (self.n.0 as isize, self.n.1 as isize);
        (0..80).any(|_| {
            let (d, a) = (3 + rng.below((nd - 6).max(1) as u32) as isize, na / 5 + rng.below((na - 2 * (na / 5)).max(1) as u32) as isize);
            self.free((d, a, dl, aw)) && self.one(kind, (d, a, dl, aw))
        }) || self.scatter(kind, dl, aw, 12, rng)
    }

    /// Something tall and long across the most of the long lines still clear: standing free, else a shorter one.
    /// (Worth half with another tall piece within 10 ft: two walls side by side are only one.)
    fn screen(&mut self, kind: &str, hits: &[u32], rng: &mut Pcg32) -> bool {
        let w = self.n.1;
        let by_tall = |s: &Sand, (d, a, dl, aw): Spot| (d - 2..d + dl as isize + 2).any(|i| (a - 2..a + aw as isize + 2).any(|j| s.at(i, j).is_some_and(|k| s.tall[k])));
        [3, 2].into_iter().any(|long| {
            let mut best: Vec<(u32, Spot)> = Vec::new();
            for k in 0..hits.len() {
                for (dl, aw) in [(1, long), (long, 1)] {
                    let s = ((k / w) as isize, (k % w) as isize, dl, aw);
                    if (long == 2 || self.free(s)) && let Some(sq) = self.squares(s) {
                        best.push((sq.iter().map(|&k| hits[k]).sum::<u32>() * if by_tall(self, s) { 1 } else { 2 }, s));
                    }
                }
            }
            best.sort_by_key(|&(n, s)| (std::cmp::Reverse(n), s));
            best.truncate(40);
            let skip = rng.below(4.min(best.len().max(1) as u32)) as usize;
            let skip = skip.min(best.len());
            best.rotate_left(skip);
            best.into_iter().any(|(n, s)| n > 0 && self.one(kind, s))
        })
    }

    fn wanted(&self) -> usize {
        if self.full { 2 } else if self.n.1 >= 8 { 1 } else { 0 }
    }

    /// Ways from gate to gate a creature two squares across can take, apart from each other but near the gates (2 at most).
    fn ways(&self) -> usize {
        let (nd, na) = self.n;
        let free = |d: usize, a: usize| [(0, 0), (0, 1), (1, 0), (1, 1)].iter().all(|&(i, j)| self.at((d + i) as isize, (a + j) as isize).is_some_and(|k| !self.solid[k] && !self.off[k]));
        let mut open: Vec<bool> = (0..nd * na).map(|k| free(k / na, k % na)).collect();
        let (from, to) = (self.gate, (nd - 2) * na + self.gate);
        for found in 0..2 {
            let mut came = vec![usize::MAX; nd * na];
            let mut q = VecDeque::new();
            if open[from] {
                came[from] = from;
                q.push_back(from);
            }
            while let Some(k) = q.pop_front() {
                let (d, a) = (k / na, k % na);
                for (on, m) in [(d + 1 < nd, k + na), (a > 0, k.wrapping_sub(1)), (a + 1 < na, k + 1), (d > 0, k.wrapping_sub(na))] {
                    if on && open[m] && came[m] == usize::MAX {
                        came[m] = k;
                        q.push_back(m);
                    }
                }
            }
            if came[to] == usize::MAX {
                return found;
            }
            let mut k = to;
            while k != from {
                let (d, a) = (k / na, k % na);
                if d >= 3 && d + 5 <= nd {
                    for i in d - 1..=d + 1 {
                        for j in a.saturating_sub(1)..=(a + 1).min(na - 1) {
                            open[i * na + j] = false;
                        }
                    }
                }
                k = came[k];
            }
        }
        2
    }

    /// Every square that can be stood on is reached from the gate (raised floor by its steps, a pit's by its edge).
    fn reached(&self) -> bool {
        let start = self.gate;
        let mut seen = vec![false; self.sand.len()];
        let mut stack = vec![start];
        seen[start] = true;
        while let Some(k) = stack.pop() {
            let (d, a) = ((k / self.n.1) as isize, (k % self.n.1) as isize);
            for (i, j) in [(d - 1, a), (d + 1, a), (d, a - 1), (d, a + 1)] {
                if let Some(m) = self.at(i, j)
                    && !seen[m]
                    && !self.solid[m]
                {
                    seen[m] = true;
                    // (Nobody walks on through a pit.)
                    if !self.off[m] || !self.held[m] {
                        stack.push(m);
                    }
                }
            }
        }
        (0..self.sand.len()).all(|k| !self.sand[k] || self.solid[k] || seen[k])
    }

    fn uncovered(&self) -> Vec<usize> {
        let (nd, na) = self.n;
        let r = COVER_REACH;
        (0..nd * na).filter(|&k| self.sand[k] && !self.solid[k] && !self.cover[k]).filter(|&k| {
            let (d, a) = (k / na, k % na);
            !(d.saturating_sub(r)..=(d + r).min(nd - 1)).any(|i| (a.saturating_sub(r)..=(a + r).min(na - 1)).any(|j| self.cover[i * na + j]))
        }).collect()
    }

    /// The lines along the bare sand's full length (nine tenths of it or more) and from gate to gate: each the
    /// squares it crosses, its two ends first.
    fn lines(&self) -> Vec<Vec<u16>> {
        let (nd, na) = self.n;
        // (A sand near enough square has no longer side: its length is from gate to gate.)
        let square = nd.abs_diff(na) < 3;
        let far = 0.9 * if square { nd } else { nd.max(na) } as f64;
        let open: Vec<usize> = (0..nd * na).filter(|&k| self.sand[k]).collect();
        let gate = |k: usize, row: usize| k / na == row && (self.gate..self.gate + 2).contains(&(k % na));
        let mut out = Vec::new();
        for (n, &p) in open.iter().enumerate() {
            for &q in &open[n + 1..] {
                let (d0, a0, d1, a1) = ((p / na) as f64, (p % na) as f64, (q / na) as f64, (q % na) as f64);
                let (d, a) = (d1 - d0, a1 - a0);
                if (if square { d < far } else { d * d + a * a < far * far }) && !(gate(p, 0) && gate(q, nd - 1)) {
                    continue;
                }
                let steps = 4 * d.abs().max(a.abs()) as usize;
                let mut line = vec![p as u16, q as u16];
                for s in 1..steps {
                    let t = s as f64 / steps as f64;
                    let k = crate::core::floor(d0 + 0.5 + d * t) as usize * na + crate::core::floor(a0 + 0.5 + a * t) as usize;
                    if k != p && k != q && line.last() != Some(&(k as u16)) {
                        line.push(k as u16);
                    }
                }
                out.push(line);
            }
        }
        out
    }

    /// Which of the long lines (`lines`) are clear: both ends stood on, nothing tall between.
    fn shots(&self) -> Vec<usize> {
        let long = &self.long;
        (0..long.len()).filter(|&l| !self.solid[long[l][0] as usize] && !self.solid[long[l][1] as usize] && !long[l][2..].iter().any(|&k| self.tall[k as usize])).collect()
    }

    /// How many rules the floor breaks.
    fn faults(&self) -> usize {
        let bare = self.uncovered().len();
        if !self.full {
            return bare;
        }
        bare + self.shots().len() + 100 * (2 - self.ways())
    }

    fn lay(&mut self, layout: &str, spare: bool, rng: &mut Pcg32) {
        let (nd, na) = (self.n.0 as isize, self.n.1 as isize);
        let area = self.sand.iter().filter(|&&s| s).count();
        let some = |per: usize| (area / if spare { 3 * per } else { per }).max(1);
        // (An item's back toward the sand's middle from the front half: inward, away from the front gate.)
        let inward = [1u8, 2, 3, 0][self.f.way(1) as usize];
        let (long, tall, low): (&str, &str, &[&str]) = match layout {
            "ruins" => ("wall_stub", "pillar", &["rubble", "rubble", "barricade"]),
            "high ground" => ("wall_stub", "pillar", &["barricade", "rubble"]),
            "pits and bridges" => ("wall_stub", "pillar", &["barricade", "rubble"]),
            "flooded" => ("wall_stub", "boulder", &["rubble"]),
            _ => ("post", "post", &["crate", "rubble", "crate"]),
        };
        match layout {
            "ruins" => {
                // A room still standing on three sides for each gate, a floor held up, and walls broken off short.
                if !spare {
                    self.ledges(inward, rng);
                }
                for n in 0..if spare { 0 } else { 80 } {
                    let (d, a) = (rng.below(nd as u32) as isize, rng.below(na as u32) as isize);
                    let whole = n < 50;
                    let mut room = vec![("wall_stub", (d, a, 1, 4), None, false), ("wall_stub", (d + 1, a, 2, 1), None, false)];
                    if whole {
                        room.push(("wall_stub", (d + 1, a + 3, 1, 1), None, false));
                    }
                    if self.free((d, a, 3, 4)) && self.put(&room) {
                        break;
                    }
                }
                for n in 0..some(140) {
                    self.scatter("wall_stub", 1, 2 + (n + rng.below(2) as usize) % 2, 12, rng);
                }
                self.scatter("fallen_column", 1, 3, 20, rng);
                for _ in 0..some(90) {
                    self.scatter("rubble", 1, 1, 8, rng);
                }
                if !spare {
                    self.scatter("barricade", 1, 2, 12, rng);
                }
            }
            "high ground" => {
                // The platform in the middle, a broken wall on it, a flight up from each gate's side.
                let (pd, pa) = (4 - nd % 2, 4 + na % 2);
                let (d0, a0) = ((nd - pd) / 2, (na - pa) / 2);
                let up = a0 + rng.below(pa as u32 - 1) as isize;
                self.put(&[("platform", (d0, a0, pd as usize, pa as usize), None, false), ("steps", (d0 - 1, up, 1, 2), Some(inward), false), ("wall_stub", (d0 + 1, a0 + 1, 1, 1), None, true)]);
                self.ledges(inward, rng);
            }
            "pits and bridges" => {
                // A band of pits across the middle, single squares of floor between them, a lane left at each end.
                let deep = 2 + nd % 2;
                let d0 = (nd - deep) / 2;
                // (A broken wall in the middle of it: nobody shoots along the pits.)
                // (Its twin beside it where the middle is two squares across: a wall is drawn one thick.)
                self.one("wall_stub", (d0, (na - 1) / 2, deep as usize, 1));
                let row = |s: &Sand, a: isize| (d0..d0 + deep).all(|d| s.at(d, a).is_some());
                if let (Some(lo), Some(hi)) = ((0..na).find(|&a| row(self, a)), (0..na).rev().find(|&a| row(self, a))) {
                    let (mut a, mut b) = (lo + 2, hi - 2);
                    while a <= b {
                        let left = b - a + 1;
                        let spikes = if rng.below(2) == 0 { "spiked_pit" } else { "pit" };
                        if left <= 3 {
                            self.one(spikes, (d0, a, deep as usize, left as usize));
                            break;
                        }
                        // (A square one staked: a plain one that shape is drawn round, as a hole in rock.)
                        let wide = 2.min(left / 2);
                        self.one(if wide == deep { "spiked_pit" } else { spikes }, (d0, a, deep as usize, wide as usize));
                        (a, b) = (a + 3, b - 3);
                    }
                }
                if !spare {
                    self.ledges(inward, rng);
                }
                self.scatter("wall_stub", 1, 2, 12, rng);
            }
            "flooded" => {
                for _ in 0..some(110) {
                    self.scatter("water_deep", 2, 3, 20, rng);
                }
                self.scatter("water_deep", 1, 2, 12, rng);
                self.scatter("fallen_column", 1, 3, 20, rng);
            }
            _ => {
                // Hunters' stands to shoot from, a pit to drive the beasts into, cages round the edge, what they left.
                if !spare {
                    self.ledges(inward, rng);
                    self.peril("spiked_pit", 2, 2, rng);
                }
                for _ in 0..60 {
                    let (d, a) = (rng.below(nd as u32) as isize, rng.below(na as u32) as isize);
                    let edge = [(d - 1, a), (d + 2, a), (d, a - 1), (d, a + 2)].iter().any(|&(i, j)| self.at(i, j).is_none());
                    if edge && self.one("cage", (d, a, 2, 2)) {
                        break;
                    }
                }
                for _ in 0..some(110) {
                    self.scatter("barricade", 1, 2, 12, rng);
                }
                self.scatter("bone_mound", 2, 2, 12, rng);
            }
        }
        // Hazards: two kinds or three, a pit band already one of them.
        let mut perils = match layout {
            "pits and bridges" => vec!["brazier", "sand_hatch"],
            "flooded" => vec!["flooded_pit", "sand_hatch", "brazier"],
            "beast hunt" => vec!["brazier", "sand_hatch"],
            _ => vec!["spiked_pit", "sand_hatch", "brazier"],
        };
        for i in (1..perils.len()).rev() {
            perils.swap(i, rng.below(i as u32 + 1) as usize);
        }
        let most = if layout == "pits and bridges" { 1 + rng.below(2) } else { 2 + rng.below(2) };
        let most = if spare { most } else { 3 };
        for kind in perils.into_iter().take(most as usize) {
            if kind != "spiked_pit" || spare || !self.peril(kind, 2, 2, rng) {
                self.peril(kind, 1, 1, rng);
            }
        }
        // Something tall across the clearest of the long lines till none is left.
        for n in 0..if self.full { 24 } else { 0 } {
            let shots = self.shots();
            if shots.is_empty() {
                break;
            }
            let mut hits = vec![0u32; self.sand.len()];
            shots.iter().flat_map(|&l| &self.long[l][2..]).for_each(|&k| hits[k as usize] += 1);
            // (A long one while there is room for it: a few screens to fight round, not a forest.)
            // (On a hunt every other one a broken wall.)
            if !spare && self.screen(if n % 2 == 1 { "wall_stub" } else { long }, &hits, rng) {
                continue;
            }
            let mut order: Vec<usize> = (0..hits.len()).filter(|&k| hits[k] > 0 && !self.held[k] && (spare || !self.off[k])).collect();
            // (Worth more standing free than against another piece: else they all crowd into the middle.)
            let w = self.n.1;
            order.iter().for_each(|&k| hits[k] *= if !spare && self.free(((k / w) as isize, (k % w) as isize, 1, 1)) { 2 } else { 1 });
            order.sort_by_key(|&k| (std::cmp::Reverse(hits[k]), k));
            // (One of the best few, so that floors differ.)
            let skip = rng.below(3.min(order.len().max(1) as u32)) as usize;
            let skip = skip.min(order.len());
            order.rotate_left(skip);
            if !order.into_iter().take(if spare { 200 } else { 60 }).any(|k| {
                // (On the platform's top too.)
                let top = self.off[k];
                self.put(&[(tall, ((k / w) as isize, (k % w) as isize, 1, 1), None, top)])
            }) {
                break;
            }
        }
        // Low cover where there is none near.
        for _ in 0..40 {
            let bare = self.uncovered();
            if bare.is_empty() {
                break;
            }
            let w = self.n.1;
            let near = |k: usize| bare.iter().filter(|&&b| (b / w).abs_diff(k / w).max((b % w).abs_diff(k % w)) <= COVER_REACH).count();
            let mut order: Vec<usize> = (0..self.sand.len()).filter(|&k| self.sand[k] && !self.held[k] && !self.off[k] && near(k) > 0).collect();
            // (Out from the wall before in its corners.)
            order.sort_by_key(|&k| (std::cmp::Reverse(near(k) * if self.free(((k / w) as isize, (k % w) as isize, 1, 1)) { 2 } else { 1 }), k));
            let kind = low[rng.below(low.len() as u32) as usize];
            let spot = |k: usize| ((k / w) as isize, (k % w) as isize, 1, 1);
            if !order.iter().take(60).any(|&k| self.one(kind, spot(k))) && !order.iter().take(60).any(|&k| self.one("rubble", spot(k))) {
                break;
            }
        }
        // The flood, over what ground is left but two islands and the gates'.
        if layout == "flooded" {
            let (id, ia) = (nd / 4 + rng.below(2) as isize, na / 4 + rng.below((na / 4) as u32) as isize);
            for d in 0..nd {
                let mut a = 0;
                while a < na {
                    let wet = |s: &Sand, a: isize| {
                        let dry = |d: isize, a: isize| (d - id).abs() <= 1 && (a - ia).abs() <= 1;
                        s.at(d, a).is_some_and(|k| !s.held[k] && !s.off[k] && !s.keep[k]) && !dry(d, a) && !dry(nd - 1 - d, na - 1 - a)
                    };
                    let run = (a..na).take_while(|&x| wet(self, x)).count();
                    if run > 0 {
                        self.set("water_shallow", (d, a, 1, run), None, false);
                    }
                    a += run as isize + 1;
                }
            }
        }
    }
}

/// The rules an arena's ground floor breaks, for the tests and the QA sweep: each as a line of text. None for a level
/// with no stands round its sand.
pub fn check(it: &Interior) -> Vec<String> {
    faults(&it.levels[it.entry_level], it.nx, it.ny)
}

/// The ground floor laid on a bare grid, every side open (the QA sweep: sizes and shapes no town has yet).
pub fn trial(inside: &[bool], nx: usize, ny: usize, front: usize, seed: u64) -> Option<Level> {
    ground(inside, inside, nx, ny, front, &|_, _| true, seed).map(|(mut lvl, _)| {
        shape_floor(&mut lvl, nx);
        lvl
    })
}

/// `check` of one level on its grid.
pub fn faults(lv: &Level, nx: usize, ny: usize) -> Vec<String> {
    let kind = |r: i16| if r < 0 { "" } else { lv.rooms[r as usize].kind };
    if !lv.rooms.iter().any(|r| r.kind == "stands") {
        return Vec::new();
    }
    let mut out = Vec::new();
    let Some(front) = lv.doors.iter().find(|d| d.kind == "front") else { return vec!["no front door".into()] };
    // (The side the front door is on: the square inside it toward the outside one.)
    let inn = (0..nx * ny).find(|&k| {
        let (x, y) = (front.a[0].min(front.b[0]) as usize, front.a[1].min(front.b[1]) as usize);
        let pair = if front.a[0] == front.b[0] { [x.checked_sub(1).map(|x| y * nx + x), (x < nx).then(|| y * nx + x)] } else { [y.checked_sub(1).map(|y| y * nx + x), (y < ny).then(|| y * nx + x)] };
        pair.contains(&Some(k)) && lv.cells[k] >= 0
    });
    let Some(inn) = inn else { return vec!["the front door is off the floor".into()] };
    let side = if front.a[1] == front.b[1] { if front.a[1] as usize == inn / nx { 0 } else { 2 } } else if front.a[0] as usize == inn % nx { 3 } else { 1 };
    let f = Frame { side, nx: nx, ny: ny };
    let mask: Vec<bool> = lv.cells.iter().map(|&c| kind(c) == "arena floor").collect();
    let (_, na) = f.size();
    let mut s = Sand::new(f, &mask, (na - (6 + na % 2)) / 2 + (6 + na % 2) / 2 - 1, true);
    let fl = height::of_level(lv, nx);
    let (mut perils, mut kinds) = (0, Vec::new());
    for p in &lv.furniture {
        for y in p.y as usize..(p.y + p.h) as usize {
            for x in p.x as usize..(p.x + p.w) as usize {
                if !mask[y * nx + x] {
                    continue;
                }
                let (d, a) = f.of(y * nx + x);
                let k = (d - s.o.0) * s.n.1 + a - s.o.1;
                s.held[k] |= p.kind != "platform";
                s.solid[k] |= p.blocks_move;
                s.off[k] |= matches!(p.kind, "platform" | "steps" | "pit" | "spiked_pit" | "flooded_pit" | "sand_hatch");
                s.cover[k] |= p.cover > 0 || p.kind == "platform";
                s.tall[k] |= p.blocks_move && p.height_ft >= 6.0;
                if matches!(p.kind, "pit" | "spiked_pit" | "flooded_pit" | "sand_hatch" | "brazier") && !kinds.contains(&p.kind) {
                    kinds.push(p.kind);
                    perils += 1;
                }
            }
        }
    }
    let bare = s.uncovered().len();
    if bare > 0 {
        out.push(format!("{bare} squares over {COVER_REACH} from cover"));
    }
    let shots = s.shots().len();
    if shots > 0 {
        out.push(format!("{shots} clear lines along the sand"));
    }
    if s.ways() < 2 {
        out.push(format!("{} way(s) two squares wide between the gates", s.ways()));
    }
    if !s.reached() {
        out.push("sand cut off".into());
    }
    if perils == 0 {
        out.push("no hazard".into());
    }
    for k in 0..nx * ny {
        let want = match kind(lv.cells[k]) {
            "stands" => RISE_FT,
            _ => continue,
        };
        if fl.ft[k] != want && !fl.ramp[k] {
            out.push(format!("a stand at {},{} is {} ft up", k % nx, k / nx, fl.ft[k]));
            break;
        }
    }
    out
}
