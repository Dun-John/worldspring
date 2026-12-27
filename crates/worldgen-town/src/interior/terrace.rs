//! A flat roof walked on: where its stairs come up and what stands on it, worked out from the footprint
//! alone. The interior's roof level and the roof the battlemap draws are both made from it, so they match.

use serde::Serialize;

use super::*;
use super::builder::{sides_of, street_front};
use super::frames::{mill_stairs, place_stairs, pub_stairs, shrine_stairs};
use super::rooms::{finish_rooms, layout_level};

/// What stands on a flat roof (`roof_plan`), in the grid of its interior.
pub struct RoofPlan {
    /// World position (ft) of grid corner (0, 0), and the way grid x runs.
    pub origin: P,
    pub axis: P,
    /// The stair block: a hatch, or under a stair house (`head`).
    pub stairs: [usize; 4],
    /// The stair house's door: the stair's square (0 its first, 1 its second) and the side of it (0 top,
    /// 1 right, 2 bottom, 3 left).
    pub head: Option<(usize, usize)>,
    /// Its domes first.
    pub items: Vec<Item>,
}

/// A roof as the battlemap has it (`Chunk::building_polys`): its outline (grid units), its style, tint
/// and mark (`town::roof::roof_byte`) and its look (`town::roof::look_bytes`).
#[derive(Serialize, Debug, Clone)]
pub struct RoofSkin {
    pub outline: Vec<[f32; 2]>,
    pub style: u8,
    pub look: [u8; 3],
}

/// The skin of an interior's roof terrace; None without one.
pub(super) fn roof_skin(l: &Layout, b: &town::Building, sh: &Shell, levels: &[Level]) -> Option<RoofSkin> {
    if !levels.iter().any(|lv| lv.rooms.iter().any(|r| r.kind == TERRACE)) || terrace(l, b).is_none() {
        return None;
    }
    let grid = |p: &P| {
        let d = sub(*p, sh.origin);
        [(dot(d, sh.u) / SQUARE_FT) as f32, (dot(d, sh.v) / SQUARE_FT) as f32]
    };
    Some(RoofSkin { outline: b.poly.iter().map(grid).collect(), style: town::roof::roof_byte(l, b, false), look: town::roof::look_bytes(l, b) })
}

/// What stands on building `b`'s flat roof, as its interior's roof level has it before any change by
/// hand; None where no one walks on it. Lays out no rooms (but a tavern's ground floor, whose stairs
/// stand in its taproom).
pub fn roof_plan(world: &World, t0: &T0, l: &Layout, b: &town::Building) -> Option<RoofPlan> {
    let (arch, key) = (arch_of(b), func_key(b));
    if zoned_arch(b) || arch == Arch::Arena || key == Some("tomb") || (arch == Arch::House && b.parts.is_empty() && round_ish(b)) {
        return None;
    }
    let domes = terrace(l, b)?;
    let settlement = l.index as usize;
    let sh = Shell::of(l, b);
    let front = front_of(world, t0, l, b, &sh);
    let mut stairs = roof_block(&sh, &b.poly, &domes, front, arch, key);
    if is_pub(arch) {
        let mut rng = interior_rng(world, t0, settlement, b);
        if let Some((st, _)) = pub_ground(&sh, front, arch, b.floors.max(1) == 1, key, None, &mut rng) {
            stairs = st;
        }
    }
    let laid = lay_terrace(&sh.inside, stairs, b.floors, &domes, &sh, &b.poly, terrace_seed(world, t0, settlement, b))?;
    let head = laid.head.map(|(k, side)| (usize::from(k != stairs[1] * sh.nx + stairs[0]), side));
    Some(RoofPlan { origin: sh.origin, axis: sh.u, stairs, head, items: laid.items })
}

/// The stream a building's rooms are laid out from.
pub(super) fn interior_rng(world: &World, t0: &T0, settlement: usize, b: &town::Building) -> Pcg32 {
    Pcg32::new(hash3(world.stream("interior"), town::rng_key(t0, settlement), b.id as i64, 0x1a7), 71)
}

pub(super) fn terrace_seed(world: &World, t0: &T0, settlement: usize, b: &town::Building) -> u64 {
    hash3(world.stream("interior.terrace"), town::rng_key(t0, settlement), b.id as i64, 0)
}

/// The squares lying whole on the roof `foot` as the battlemap draws it (its footprint, which the grid may
/// overhang): what stands on them hangs over no parapet.
fn on_roof(sh: &Shell, foot: &[P]) -> Vec<bool> {
    let m = foot.len();
    let on = |p: P| geom::contains(foot, p) || (0..m).any(|e| geom::seg_dist(p, foot[e], foot[(e + 1) % m]) < 0.6);
    // (Nor does an L's inner corner cut into them.)
    let corners: Vec<P> = foot.iter().map(|p| sub(*p, sh.origin)).map(|d| [dot(d, sh.u) / SQUARE_FT, dot(d, sh.v) / SQUARE_FT]).collect();
    (0..sh.nx * sh.ny)
        .map(|k| {
            let (i, j) = ((k % sh.nx) as f64, (k / sh.nx) as f64);
            sh.inside[k]
                && [[i, j], [i + 1.0, j], [i + 1.0, j + 1.0], [i, j + 1.0]].iter().all(|c| on(sh.world_at(c[0], c[1])))
                && !corners.iter().any(|c| (c[0] - i - 0.5).abs() < 0.38 && (c[1] - j - 0.5).abs() < 0.38)
        })
        .collect()
}

/// The boxes of squares a roof's domes stand on (x, y, w, h): each over the squares of `mine` whose
/// middles lie inside its drum by a quarter of a square or more.
fn dome_boxes(mine: &[bool], domes: &[(P, f64)], sh: &Shell) -> Vec<[usize; 4]> {
    let nx = sh.nx;
    let mut out = Vec::new();
    for &(c, r) in domes {
        let ks = (0..mine.len()).filter(|&k| mine[k] && geom::dist(sh.world_at((k % nx) as f64 + 0.5, (k / nx) as f64 + 0.5), c) < r - 0.25 * SQUARE_FT);
        let (x0, y0, x1, y1) = ks.fold((usize::MAX, usize::MAX, 0, 0), |a, k| (a.0.min(k % nx), a.1.min(k / nx), a.2.max(k % nx), a.3.max(k / nx)));
        if x0 <= x1 {
            out.push([x0, y0, x1 - x0 + 1, y1 - y0 + 1]);
        }
    }
    out
}

/// The stairs of a building under a roof terrace: `place_block` on squares whole on its roof, clear of its
/// domes, if they fit there; else off the domes; else as any building's.
pub(super) fn roof_block(sh: &Shell, foot: &[P], domes: &[(P, f64)], front: usize, arch: Arch, key: Option<&str>) -> [usize; 4] {
    let mut open = sh.whole.clone();
    for [x, y, w, h] in dome_boxes(&sh.inside, domes, sh) {
        for k in (y..y + h).flat_map(|j| (x..x + w).map(move |i| j * sh.nx + i)) {
            open[k] = false;
        }
    }
    let both: Vec<bool> = on_roof(sh, foot).iter().zip(&open).map(|(a, b)| *a && *b).collect();
    // (Clear of the domes' shade too, where they leave room.)
    let mid = |k: usize| sh.world_at((k % sh.nx) as f64 + 0.5, (k / sh.nx) as f64 + 0.5);
    let far: Vec<bool> = (0..both.len()).map(|k| both[k] && domes.iter().all(|&(c, r)| geom::dist(mid(k), c) > r + 0.55 * SQUARE_FT)).collect();
    for m in [&far, &both, &open] {
        let st = place_block(m, sh.nx, sh.ny, front, arch, key);
        if st[2] * st[3] > 1 && (st[1]..st[1] + st[3]).all(|j| (st[0]..st[0] + st[2]).all(|i| m[j * sh.nx + i])) {
            return st;
        }
    }
    clear_block(place_block(&sh.whole, sh.nx, sh.ny, front, arch, key), sh, &sh.whole, front, arch, key, &|m| m)
}

/// Where a roof terrace's name stands, off its `domes`: on the open square (`free`, in order) farthest from
/// them with open ones either side; None without a dome (its middle, as any room's).
pub(super) fn name_spot(free: &[usize], domes: &[Item], nx: usize) -> Option<[f32; 2]> {
    if domes.is_empty() {
        return None;
    }
    let mid = |k: usize| [(k % nx) as f64 + 0.5, (k / nx) as f64 + 0.5];
    let gap = |k: usize| domes.iter().map(|d| geom::dist(mid(k), [d.x as f64 + d.w as f64 / 2.0, d.y as f64 + d.h as f64 / 2.0]) - d.w.max(d.h) as f64 / 2.0).fold(f64::MAX, f64::min);
    let open = |k: usize| free.binary_search(&k).is_ok();
    let sides = |k: usize| usize::from(k % nx > 0 && open(k - 1)) + usize::from(k % nx + 1 < nx && open(k + 1));
    let best = free.iter().copied().max_by(|&a, &b| sides(a).cmp(&sides(b)).then(gap(a).total_cmp(&gap(b))).then(b.cmp(&a)))?;
    Some(mid(best).map(|v| v as f32))
}

/// What `lay_terrace` puts on a roof: the pieces; the stair house's door (the stairs' square and its
/// side); where its name stands off its domes.
struct Laid {
    items: Vec<Item>,
    head: Option<(usize, usize)>,
    center: Option<[f32; 2]>,
}

/// A roof terrace on the squares `mine`: its domes as pieces standing on it (`dome_boxes`); over the stairs of a house of two
/// storeys or more (but beside a dome, which it would crowd) mostly a stair house, its door where every square is reached from it (else an open
/// stair, as on a low house); then, sparsely, along its parapet water jars, planters, a bench and sacks of grain, out on
/// it an awning, a rug or a washing line, clear of the stairs and never cutting it in two. None (no
/// terrace) where a dome stands on the stairs or leaves fewer than six squares, or parts of it out of reach.
fn lay_terrace(mine: &[bool], st: [usize; 4], floors: u8, domes: &[(P, f64)], sh: &Shell, foot: &[P], seed: u64) -> Option<Laid> {
    let (nx, ny) = (sh.nx, sh.ny);
    let n = nx * ny;
    let on_st = |k: usize| (st[0]..st[0] + st[2]).contains(&(k % nx)) && (st[1]..st[1] + st[3]).contains(&(k / nx));
    let mut blocked = vec![false; n];
    let mut items: Vec<Item> = Vec::new();
    for [x, y, w, h] in dome_boxes(mine, domes, sh) {
        for k in (y..y + h).flat_map(|j| (x..x + w).map(move |i| j * nx + i)) {
            if on_st(k) {
                return None;
            }
            blocked[k] = true;
        }
        items.extend(building_item("roof_dome", x, y, w, h));
    }
    let beside = |k: usize| {
        let (i, j) = (k % nx, k / nx);
        [(j > 0).then(|| k - nx), (i + 1 < nx).then(|| k + 1), (j + 1 < ny).then(|| k + nx), (i > 0).then(|| k - 1)]
    };
    // (How many squares are reached from `from`, and whether that is every one not blocked.)
    let whole = |from: &[usize], blocked: &[bool]| {
        let mut seen = vec![false; n];
        let mut stack = from.to_vec();
        for &k in from {
            seen[k] = true;
        }
        let mut count = 0;
        while let Some(k) = stack.pop() {
            count += 1;
            for q in beside(k).into_iter().flatten() {
                if !seen[q] && mine[q] && !blocked[q] {
                    seen[q] = true;
                    stack.push(q);
                }
            }
        }
        (count, (0..n).all(|k| seen[k] || !mine[k] || blocked[k]))
    };
    let steps: Vec<usize> = (0..n).filter(|&k| on_st(k) && mine[k]).collect();
    let (open, ok) = whole(&steps, &blocked);
    if !ok || open < 6 + st[2] * st[3] {
        return None;
    }
    let free: Vec<usize> = (0..n).filter(|&k| mine[k] && !blocked[k] && !on_st(k)).collect();
    let m = free.iter().fold([0.0, 0.0], |a, &k| [a[0] + ((k % nx) as f64 + 0.5) / free.len() as f64, a[1] + ((k / nx) as f64 + 0.5) / free.len() as f64]);
    let off = |k: usize| geom::dist([(k % nx) as f64 + 0.5, (k / nx) as f64 + 0.5], m);
    let center = name_spot(&free, &items, nx);
    // The stair house, on two such roofs in three: a door at the top of the stairs (their second square), off
    // their end if it can be, else to a side of it toward the middle of the roof.
    let mut head = None;
    let mut from = steps.clone();
    if floors >= 2 && Pcg32::new(seed, 84).below(3) > 0 && domes.is_empty() && steps.len() == 2 && st[2] * st[3] == 2 {
        let mut shut = blocked.clone();
        for &k in &steps {
            shut[k] = true;
        }
        let along = |side: usize| (side % 2 == 1) == (st[2] == 2);
        let top = |k: usize| k == steps[1];
        let mut doors: Vec<(usize, usize, usize)> = steps
            .iter()
            .flat_map(|&k| beside(k).into_iter().enumerate().filter_map(move |(side, q)| q.map(|q| (k, side, q))))
            .filter(|&(_, _, q)| mine[q] && !shut[q])
            .collect();
        doors.sort_by(|a, b| top(b.0).cmp(&top(a.0)).then(along(b.1).cmp(&along(a.1))).then(off(a.2).total_cmp(&off(b.2))).then(a.cmp(b)));
        if let Some(&(k, side, q)) = doors.iter().find(|d| whole(&[d.2], &shut).1) {
            head = Some((k, side));
            from = vec![q];
            blocked = shut;
        }
    }
    // Free squares: on it, off the domes, the stairs and the landing squares round them (round the
    // stair house's door).
    let clear = on_roof(sh, foot);
    let mut taken: Vec<bool> = (0..n).map(|k| !mine[k] || !clear[k] || blocked[k]).collect();
    for &k in &from {
        for j in (k / nx).saturating_sub(1)..(k / nx + 2).min(ny) {
            for i in (k % nx).saturating_sub(1)..(k % nx + 2).min(nx) {
                taken[j * nx + i] = true;
            }
        }
    }
    for it in &items {
        for j in (it.y as usize).saturating_sub(1)..((it.y + it.h) as usize + 1).min(ny) {
            for i in (it.x as usize).saturating_sub(1)..((it.x + it.w) as usize + 1).min(nx) {
                taken[j * nx + i] = true;
            }
        }
    }
    let wall = |k: usize| beside(k).into_iter().any(|q| q.is_none_or(|q| !mine[q] || !clear[q]));
    let mut rng = Pcg32::new(seed, 83);
    let mut spots: Vec<usize> = (0..n).filter(|&k| !taken[k] && wall(k)).collect();
    for k in (1..spots.len()).rev() {
        spots.swap(k, rng.below(k as u32 + 1) as usize);
    }
    // Out on it (walked over, walked under), one of these, two or all on a big roof, none on some: an
    // awning against the parapet, a rug laid out, a washing line between its posts.
    let lived = rng.below(10);
    let mut out = [("awning", 3, 2), ("rug", 3, 2), ("washing_line", 4, 1)];
    let first = rng.below(10);
    out.swap(0, if first < 5 { 0 } else if first < 8 { 1 } else { 2 });
    let many = if lived < 3 { 0 } else if open >= 100 { 3 } else if open >= 48 && lived >= 6 { 2 } else { 1 };
    let mut laid = 0;
    let mut apart = vec![false; n];
    for (kind, w, h) in out {
        if laid >= many {
            break;
        }
        let turned = rng.below(2) == 1;
        let sizes = if turned { [(h, w), (w, h)] } else { [(w, h), (h, w)] };
        for (w, h) in sizes {
            let cells = |i: usize, j: usize| (j..j + h).flat_map(move |y| (i..i + w).map(move |x| y * nx + x));
            let by_wall = |&(i, j): &(usize, usize)| cells(i, j).filter(|&k| wall(k)).count();
            let fits: Vec<(usize, usize)> = (0..(ny + 1).saturating_sub(h)).flat_map(|j| (0..(nx + 1).saturating_sub(w)).map(move |i| (i, j))).filter(|&(i, j)| cells(i, j).all(|k| !taken[k] && !apart[k])).collect();
            // (The awning along the parapet, the others off it where they can be.)
            let want = if kind == "awning" { fits.iter().map(by_wall).max() } else { fits.iter().map(by_wall).min() };
            let fits: Vec<(usize, usize)> = fits.into_iter().filter(|f| Some(by_wall(f)) == want).collect();
            if fits.is_empty() {
                continue;
            }
            let (i, j) = fits[rng.below(fits.len() as u32) as usize];
            // (And the squares round it: two of these side by side run together.)
            for y in j.saturating_sub(1)..(j + h + 1).min(ny) {
                for x in i.saturating_sub(1)..(i + w + 1).min(nx) {
                    let beside = (i..i + w).contains(&x) || (j..j + h).contains(&y);
                    apart[y * nx + x] |= beside;
                }
            }
            for k in cells(i, j) {
                taken[k] = true;
            }
            items.extend(building_item(kind, i, j, w, h).map(|it| Item { variant: Some(rng.below(4) as u8), ..it }));
            laid += 1;
            break;
        }
    }
    // (Nothing right beside those: drawn in off the parapet, they would touch.)
    for k in 0..n {
        taken[k] |= apart[k];
    }
    // Along the parapet: a few of these, more on a big terrace.
    let mut along = ["water_jar", "planter", "bench", "water_jar", "sacks", "planter", "water_jar"];
    along.rotate_left(rng.below(5) as usize);
    let want = if lived < 3 { 1 } else { (open / 18).clamp(1, 6) };
    let mut placed = 0;
    for &k in &spots {
        if placed >= want {
            break;
        }
        if taken[k] {
            continue;
        }
        let kind = along[placed];
        // (A bench two squares along the parapet where there is room, else one.)
        let (i, j) = (k % nx, k / nx);
        let pair = if kind == "bench" { [(i + 1 < nx).then(|| k + 1), (j + 1 < ny).then(|| k + nx)].into_iter().flatten().find(|&q| !taken[q] && wall(q)) } else { None };
        let (w, h) = match pair {
            Some(q) if q == k + 1 => (2, 1),
            Some(_) => (1, 2),
            None => (1, 1),
        };
        let Some(it) = building_item(kind, i, j, w, h) else { continue };
        let cells: Vec<usize> = (j..j + h).flat_map(|y| (i..i + w).map(move |x| y * nx + x)).collect();
        if it.blocks_move {
            let mut b2 = blocked.clone();
            for &q in &cells {
                b2[q] = true;
            }
            if !whole(&from, &b2).1 {
                continue;
            }
            blocked = b2;
        }
        for &q in &cells {
            taken[q] = true;
        }
        items.push(Item { variant: Some(rng.below(4) as u8), ..it });
        placed += 1;
    }
    Some(Laid { items, head, center })
}

/// A roof level (`terrace`, one room) laid out by `lay_terrace`, its stair house a landing with a door;
/// false where it is no terrace.
pub(super) fn furnish_terrace(lvl: &mut Level, st: [usize; 4], b: &town::Building, domes: &[(P, f64)], sh: &Shell, seed: u64) -> bool {
    let (nx, ny) = (sh.nx, sh.ny);
    let Some(ri) = lvl.cells.iter().copied().find(|&c| c >= 0 && lvl.rooms[c as usize].kind == TERRACE) else { return false };
    let mine: Vec<bool> = lvl.cells.iter().map(|&c| c == ri).collect();
    let Some(laid) = lay_terrace(&mine, st, b.floors, domes, sh, &b.poly, seed) else { return false };
    if let Some((k, side)) = laid.head {
        let r = lvl.rooms.len() as i16;
        for j in st[1]..st[1] + st[3] {
            for i in st[0]..st[0] + st[2] {
                lvl.cells[j * nx + i] = r;
            }
        }
        lvl.rooms.push(Room { kind: "landing", squares: 0, raise_ft: 0.0, center: [0.0; 2], shape: 0 });
        finish_rooms(&mut lvl.rooms, &lvl.cells, nx);
        let (x, y) = ((k % nx) as f32, (k / nx) as f32);
        let (a, b) = match side {
            0 => ([x, y], [x + 1.0, y]),
            1 => ([x + 1.0, y], [x + 1.0, y + 1.0]),
            2 => ([x, y + 1.0], [x + 1.0, y + 1.0]),
            _ => ([x, y], [x, y + 1.0]),
        };
        lvl.doors.push(Door { a, b, kind: "door", rooms: [ri, r], lock: 0 });
        lvl.walls = wall_runs(&lvl.cells, &lvl.rooms, nx, ny, &lvl.doors);
    }
    if let Some(c) = laid.center {
        lvl.rooms[ri as usize].center = c;
    }
    lvl.furniture.extend(laid.items);
    true
}

/// The side of the grid a building's front door opens on (0 top, 1 right, 2 bottom, 3 left): the one on
/// its street (`street_front`), or where what it is or where it stands says otherwise.
pub(super) fn front_of(world: &World, t0: &T0, l: &Layout, b: &town::Building, sh: &Shell) -> usize {
    let key = func_key(b);
    let world_at = |x: f64, y: f64| sh.world_at(x, y);
    let (nx, ny) = (sh.nx, sh.ny);
    let (front, open) = street_front(l, b, sh);
    let sides = sides_of(nx, ny);
    let any_open = open.iter().any(|&n| n > 0);
    // R5 towns: a cemetery's tomb, one chamber on one storey, its door on its footprint's first side
    // (toward its walk: `town::cemetery`).
    let tomb = key == Some("tomb");
    let front = if tomb && b.poly.len() >= 2 {
        let door = geom::lerp(b.poly[0], b.poly[1], 0.5);
        (0..4).min_by(|&x, &y| geom::dist(world_at(sides[x][0], sides[x][1]), door).total_cmp(&geom::dist(world_at(sides[y][0], sides[y][1]), door))).unwrap_or(front)
    } else {
        front
    };
    // (Roadmap 7 P8: a lighthouse's door not onto its keeper's cottage or oil store (`harbour::
    // annexes`): else the side clear of them nearest it.)
    let front = if key == Some("lighthouse") {
        let annex: Vec<&Vec<P>> = l.buildings.iter().filter(|o| town::harbour::is_annex(o) && geom::poly_gap(&o.poly, &b.poly) < 2.0).map(|o| &o.poly).collect();
        let along = |k: usize, t: f64| {
            let d = [[0.0, -0.5], [0.5, 0.0], [0.0, 0.5], [-0.5, 0.0]][k];
            world_at(sides[k][0] + d[0] + t * d[1].abs() * 2.0, sides[k][1] + d[1] + t * d[0].abs() * 2.0)
        };
        let out = |k: usize| along(k, 0.0);
        // (Its door's outside square anywhere along the middle of that side, a battlemap square off them.)
        // (And on the breakwater's made ground, the whole square round it, not out on its armour.)
        let made: Vec<Vec<P>> = l.moles.iter().filter(|m| m.pts.last().is_some_and(|t| geom::dist(*t, geom::centroid(&b.poly)) < 4.0)).flat_map(|m| m.polys()).collect();
        let dry = |p: P| made.is_empty() || [[-2.0, -2.0], [2.0, -2.0], [2.0, 2.0], [-2.0, 2.0]].iter().all(|d| made.iter().any(|g| geom::contains(g, add(p, *d))));
        let clear = |k: usize| dry(out(k)) && annex.iter().all(|a| [-1.0, 0.0, 1.0].iter().all(|&t| geom::poly_gap(a, &[along(k, t)]) >= 3.6));
        // (On a breakwater's head its grid runs along the mole (`shell::lighthouse_back`): the door
        // on the side toward the bank, down the lane its annexes leave along the mole's middle.)
        if shell::lighthouse_back(l, b).is_some() && open[1] > 0 {
            1
        } else if clear(front) {
            front
        } else {
            (0..4).filter(|&k| clear(k) && (!any_open || open[k] > 0)).min_by(|&x, &y| geom::dist(out(x), out(front)).total_cmp(&geom::dist(out(y), out(front)))).unwrap_or(front)
        }
    } else {
        front
    };
    // R5 M20: a building on a deck over the water opens on the deck's lane: the side nearest its
    // centre line.
    let front = match b.deck {
        Some([a, e]) => (0..4).min_by(|&x, &y| geom::seg_dist(world_at(sides[x][0], sides[x][1]), a, e).total_cmp(&geom::seg_dist(world_at(sides[y][0], sides[y][1]), a, e))).unwrap_or(front),
        None => front,
    };
    // (Roadmap 6 R4: a row's house opens on its row's road: the side nearest its `faces` chord.)
    let front = match town::sites::faces(world, t0, l) {
        Some([a, e]) => (0..4).min_by(|&x, &y| geom::seg_dist(world_at(sides[x][0], sides[x][1]), a, e).total_cmp(&geom::seg_dist(world_at(sides[y][0], sides[y][1]), a, e))).unwrap_or(front),
        None => front,
    };
    front
}

/// The stairs of a building laid out by the shared code, off every square not in `whole`; by what it is
/// (a tower mill's stair up its wall, a straight one: the stones and the gearing in the middle).
pub(super) fn place_block(whole: &[bool], nx: usize, ny: usize, front: usize, arch: Arch, key: Option<&str>) -> [usize; 4] {
    let mill = arch == Arch::Tower && key == Some("windmill");
    let arch_st = if mill { Arch::Warehouse } else { arch };
    let own = if mill {
        mill_stairs(whole, nx, ny, front)
    } else if key == Some("shrine") {
        shrine_stairs(whole, nx, ny, front)
    } else {
        None
    };
    own.unwrap_or_else(|| place_stairs(whole, nx, ny, front, arch_st))
}

/// `stairs` (`place_block`) where the outer wall as drawn cuts them: moved to where it doesn't, or cuts
/// them least.
#[allow(clippy::too_many_arguments)]
pub(super) fn clear_block(mut stairs: [usize; 4], sh: &Shell, whole: &[bool], front: usize, arch: Arch, key: Option<&str>, off_towers: &dyn Fn(Vec<bool>) -> Vec<bool>) -> [usize; 4] {
    let (nx, ny) = (sh.nx, sh.ny);
    let arch_st = if arch == Arch::Tower && key == Some("windmill") { Arch::Warehouse } else { arch };
    let on = |st: [usize; 4], m: &[bool]| (st[1]..st[1] + st[3]).all(|j| (st[0]..st[0] + st[2]).all(|i| m[j * nx + i]));
    if !on(stairs, whole) {
        for t in [0.1, 0.0, f64::MIN] {
            let m = off_towers(sh.whole_by(t));
            stairs = place_stairs(&m, nx, ny, front, arch_st);
            if on(stairs, &m) {
                break;
            }
        }
        // (Where no two squares side by side are clear of the wall but one is: a ladder's square
        // there, the clear one nearest the stairs' place.)
        if !on(stairs, whole) {
            let c = [stairs[0] as f64 + 0.5 * stairs[2] as f64, stairs[1] as f64 + 0.5 * stairs[3] as f64];
            let d = |k: usize| ((k % nx) as f64 + 0.5 - c[0]).abs() + ((k / nx) as f64 + 0.5 - c[1]).abs();
            let clear = off_towers(sh.whole_by(WALL_HALF - 1e-3));
            if let Some(k) = (0..nx * ny).filter(|&k| clear[k]).min_by(|&a, &b| d(a).total_cmp(&d(b)).then(a.cmp(&b))) {
                stairs = [k % nx, k / nx, 1, 1];
            }
        }
    }
    stairs
}

/// An inn's or a tavern's stairs in its taproom, and its ground floor laid out round them (`low`: its
/// only storey); None where they fit nowhere there.
#[allow(clippy::type_complexity)]
pub(super) fn pub_ground(sh: &Shell, front: usize, arch: Arch, low: bool, key: Option<&str>, rings: Option<&[(Vec<usize>, Vec<usize>)]>, rng: &mut Pcg32) -> Option<([usize; 4], Level)> {
    let (nx, ny, inside) = (sh.nx, sh.ny, &sh.inside);
    let ext_free = |i: isize, j: isize| sh.ext_free(i, j);
    let on = |st: [usize; 4], m: &[bool]| (st[1]..st[1] + st[3]).all(|j| (st[0]..st[0] + st[2]).all(|i| m[j * nx + i]));
    let prog = program(arch, 0, low, key);
    let lvl = layout_level(inside, nx, ny, &prog, [0, 0, 0, 0], front, true, arch, rings, None, &ext_free, rng);
    // (Clear of the outer wall as drawn if they can be; in the taproom whatever.)
    // (Then on squares the wall cuts if it leaves them clear enough (or none is), else, in a
    // taproom of 12 squares or more, a square beside a door clear of it, else on the cut squares;
    // where the taproom has room for them nowhere, the ground floor all taproom, as a small inn's
    // is, and a square beside a door if need be.)
    let clear = sh.whole_by(WALL_HALF - 1e-3);
    let cut = pub_stairs(&lvl, nx, ny, inside, true, false);
    let roomy = lvl.doors.iter().find(|d| d.kind == "front").is_some_and(|d| lvl.cells.iter().filter(|&&c| c == d.rooms[0]).count() >= 12);
    let st = pub_stairs(&lvl, nx, ny, &sh.whole, true, false)
        .or_else(|| pub_stairs(&lvl, nx, ny, &sh.whole, false, false))
        .or_else(|| cut.filter(|&s| on(s, &clear) || !clear.iter().any(|&c| c)))
        .or_else(|| if roomy { pub_stairs(&lvl, nx, ny, &sh.whole, false, true) } else { None })
        .or(cut);
    if let Some(st) = st {
        Some((st, lvl))
    } else {
        let all = LevelProgram { rooms: prog.rooms[..1].to_vec(), filler: None, ..prog };
        let lvl = layout_level(inside, nx, ny, &all, [0, 0, 0, 0], front, true, arch, rings, None, &ext_free, rng);
        let st = pub_stairs(&lvl, nx, ny, &sh.whole, true, false)
            .or_else(|| pub_stairs(&lvl, nx, ny, &sh.whole, false, false))
            .or_else(|| pub_stairs(&lvl, nx, ny, inside, true, false))
            .or_else(|| pub_stairs(&lvl, nx, ny, &sh.whole, false, true))
            .or_else(|| pub_stairs(&lvl, nx, ny, inside, false, true));
        st.map(|st| (st, lvl))
    }
}
