//! Pockets laid out room by room: a kind with a plan of its own (a thieves' den, a forgotten crypt) has its main room
//! put down first, then each other room in the plan's order, off the rooms it belongs with, by way of a door or a
//! short passage, wherever it fits best in the block (`Pull`): the entry toward the tunnel, the inner rooms away from
//! it, the last behind a hidden door. Rock is left between rooms that don't open on each other, so the outline is the
//! rooms'. A block too tight for the plan is laid out as the other kinds are (`built`).

use super::*;
use crate::under::grow::{Side, mask};

/// Which walls of the room it opens off a room may take.
#[derive(Clone, Copy, PartialEq)]
enum Walls {
    Any,
    /// The short ones, at the ends of its length (any of a square one's), in their middle.
    Ends,
    /// The long ones.
    Flanks,
}

/// Where in the block a room leans.
#[derive(Clone, Copy, PartialEq)]
enum Pull {
    /// Toward the tunnel the way in comes from.
    Tunnel,
    /// Away from it.
    Away,
    /// Anywhere.
    Free,
}

/// A room of a plan: its kind, template, sizes (along the wall it opens off, deep; the first that fits), the kinds it
/// may open off (any already placed), walls, passage lengths to it (0: straight through the wall), pull, and whether
/// its door is hidden.
struct Step {
    kind: &'static str,
    t: Template,
    sizes: &'static [(usize, usize)],
    off: &'static [&'static str],
    walls: Walls,
    neck: (usize, usize),
    pull: Pull,
    secret: bool,
}

/// A plan: its first room (kind, template, sizes: long side first, rock kept free along its long walls for niches),
/// its entry, and the rest in order; `back`: rooms its second way out leaves from, and that way's kind.
struct Layout {
    first: (&'static str, Template, &'static [(usize, usize)], usize),
    entry: Step,
    rooms: &'static [Step],
    back: Option<(&'static [&'static str], &'static str)>,
}

const fn step(kind: &'static str, t: Template, sizes: &'static [(usize, usize)], off: &'static [&'static str], neck: (usize, usize), pull: Pull) -> Step {
    Step { kind, t, sizes, off, walls: Walls::Any, neck, pull, secret: false }
}
const fn ends(s: Step) -> Step {
    Step { walls: Walls::Ends, ..s }
}
const fn flanks(s: Step) -> Step {
    Step { walls: Walls::Flanks, ..s }
}
const fn secret(s: Step) -> Step {
    Step { secret: true, ..s }
}

const NICHES: &str = "burial niches";
/// How long a niche gallery's bays reach into the rock.
const BAY: usize = 2;

/// Forgotten crypt: a long gallery of burial bays from an embalming room to a bone chapel, a sealed tomb hidden behind
/// the chapel; or an octagonal ossuary with galleries running off it.
static CRYPT: [Layout; 2] = [
    Layout {
        first: (NICHES, Rect, &[(23, 3), (19, 3), (15, 3), (11, 3), (9, 3)], BAY),
        entry: step("embalming room", Rect, &[(5, 4), (4, 4), (3, 3)], &[NICHES], (1, 5), Pull::Tunnel),
        rooms: &[
            ends(step("bone chapel", Apse, &[(9, 8), (7, 7), (7, 6), (5, 5)], &[NICHES], (0, 2), Pull::Away)),
            secret(step("sealed tomb", Rect, &[(5, 5), (4, 4), (3, 4)], &["bone chapel"], (1, 3), Pull::Away)),
            flanks(step("ossuary", Octagon, &[(7, 7), (5, 5)], &[NICHES], (3, 4), Pull::Free)),
            flanks(step("charnel pit", Round, &[(7, 7), (5, 5)], &[NICHES], (3, 4), Pull::Free)),
            step("reliquary", Rect, &[(4, 4), (3, 3)], &["ossuary", "bone chapel"], (1, 3), Pull::Away),
            step("tomb", Rect, &[(5, 4), (3, 4)], &["charnel pit", "ossuary", "embalming room"], (1, 3), Pull::Free),
        ],
        back: None,
    },
    Layout {
        first: ("ossuary", Octagon, &[(11, 11), (9, 9), (7, 7)], 0),
        entry: step("embalming room", Rect, &[(5, 4), (4, 4), (3, 3)], &["ossuary"], (1, 5), Pull::Tunnel),
        rooms: &[
            step(NICHES, Rect, &[(3, 15), (3, 11), (3, 9), (3, 7)], &["ossuary"], (0, 1), Pull::Away),
            // (Off a gallery's end, or the ossuary where the gallery took the block's length.)
            ends(step("bone chapel", Apse, &[(7, 7), (7, 6), (5, 5)], &[NICHES, "ossuary"], (0, 3), Pull::Away)),
            secret(step("sealed tomb", Rect, &[(5, 5), (4, 4), (3, 4)], &["bone chapel"], (1, 3), Pull::Away)),
            step(NICHES, Rect, &[(3, 13), (3, 9), (3, 7)], &["ossuary"], (0, 1), Pull::Free),
            step("charnel pit", Round, &[(7, 7), (5, 5)], &["ossuary", "embalming room"], (1, 4), Pull::Free),
            step("tomb", Rect, &[(5, 4), (3, 4)], &["ossuary", "charnel pit"], (1, 3), Pull::Free),
        ],
        back: None,
    },
];

/// Thieves' den: a lookout behind the hidden door, a big common room everything opens off, the captain at the back
/// with the loot behind another hidden door and a crawl out to another tunnel. The common room square-built or
/// eight-sided.
static DEN: [Layout; 2] = [
    Layout {
        first: ("common room", Rect, &[(13, 10), (12, 9), (10, 8), (9, 7), (7, 6)], 0),
        entry: DEN_ENTRY,
        rooms: DEN_ROOMS,
        back: DEN_BACK,
    },
    Layout {
        first: ("common room", Octagon, &[(13, 13), (11, 11), (9, 9), (7, 7)], 0),
        entry: DEN_ENTRY,
        rooms: DEN_ROOMS,
        back: DEN_BACK,
    },
];
const DEN_ENTRY: Step = step("lookout", Rect, &[(4, 3), (3, 3)], &["common room"], (2, 6), Pull::Tunnel);
static DEN_ROOMS: &[Step] = &[
    step("captain's quarters", Rect, &[(7, 5), (6, 5), (5, 4), (4, 4)], &["common room"], (1, 4), Pull::Away),
    secret(step("loot store", Rect, &[(5, 4), (4, 4), (3, 3)], &["captain's quarters"], (0, 2), Pull::Away)),
    step("fence's counter", Rect, &[(5, 4), (4, 3)], &["lookout", "common room"], (0, 2), Pull::Tunnel),
    step("bunk room", Rect, &[(8, 4), (6, 4), (5, 4)], &["common room"], (0, 3), Pull::Free),
    step("kitchen", Rect, &[(5, 4), (4, 4)], &["common room"], (0, 1), Pull::Free),
    step("storeroom", Rect, &[(4, 5), (4, 4), (3, 3)], &["kitchen", "bunk room"], (0, 2), Pull::Free),
    step("counting room", Rect, &[(4, 4), (3, 3)], &["captain's quarters", "common room"], (0, 3), Pull::Free),
];
const DEN_BACK: Option<(&[&str], &str)> = Some((&["captain's quarters", "loot store"], "escape crawl"));

/// The stairs down of a deep pocket: behind its last hidden room, else off its innermost one.
static STAIRS: [Step; 2] = [
    step(THRESHOLD, Rect, &[(4, 4), (3, 4), (3, 3)], &["sealed tomb", "loot store"], (1, 5), Pull::Away),
    step(THRESHOLD, Rect, &[(4, 4), (3, 3)], &["bone chapel", "captain's quarters", "ossuary", "bunk room"], (1, 5), Pull::Away),
];

/// A pocket laid out by its plan: the rooms `lay_out` digs its ways in from and out to.
pub(super) struct Composed {
    pub(super) main: i16,
    pub(super) entry: i16,
    /// Its back way: rooms it may leave from, and the passage's kind.
    pub(super) back: Option<(Vec<i16>, &'static str)>,
}

/// A room put down: its box.
#[derive(Clone, Copy)]
struct Put {
    room: i16,
    x: usize,
    y: usize,
    w: usize,
    h: usize,
}

/// `near`: no room by this square, or several.
const NONE: i16 = -1;
const MANY: i16 = -2;

struct Composer<'a> {
    nx: usize,
    ny: usize,
    /// The block.
    m: &'a [bool],
    /// Per square, the one room (or passage) it lies on or beside.
    near: Vec<i16>,
    put: Vec<Put>,
    /// The room of the short passages between rooms, once there is one, and its kind.
    neck: Option<i16>,
    hall: &'static str,
    anchor: (usize, usize),
}

/// Kind `k`'s plan (one of its variants) laid out in block `m`; None where it has none, or fits too little of it (the
/// caller takes back what was put down).
#[allow(clippy::too_many_arguments)]
pub(super) fn compose(p: &mut Plan, nx: usize, ny: usize, k: &PocketKind, m: &[bool], anchor: usize, deep: bool, rng: &mut Pcg32) -> Option<Composed> {
    let plans: &[Layout] = match k.key {
        "forgotten_crypt" => &CRYPT,
        "thieves_den" => &DEN,
        _ => return None,
    };
    let plan = &plans[rng.below(plans.len() as u32) as usize];
    let mut c = Composer { nx, ny, m, near: vec![NONE; nx * ny], put: Vec::new(), neck: None, hall: k.hall.unwrap_or(PASSAGES[2]), anchor: (anchor % nx, anchor / nx) };
    c.first(p, plan, rng)?;
    let entry = c.add(p, &plan.entry, rng)?;
    // (The rooms of the way in to the last secret come first, then the stairs, then the rest where they fit.)
    let hidden = plan.rooms.iter().position(|s| s.secret).map_or(0, |i| i + 1);
    let mut made = 0;
    for s in &plan.rooms[..hidden] {
        made += c.add(p, s, rng).is_some() as usize;
    }
    if deep {
        // (Where neither fits, `lay_out` makes its farthest room the threshold.)
        let _ = STAIRS.iter().find_map(|s| c.add(p, s, rng));
    }
    for s in &plan.rooms[hidden..] {
        made += c.add(p, s, rng).is_some() as usize;
    }
    if made < 3 {
        return None;
    }
    let of = |kind: &str| c.put.iter().find(|q| p.rooms[q.room as usize].kind == kind).map(|q| q.room);
    let main = of(k.rooms[0].0)?;
    let back = plan.back.map(|(kinds, way)| (kinds.iter().filter_map(|k| of(k)).collect(), way));
    Some(Composed { main, entry, back })
}

impl Composer<'_> {
    /// The plan's first room: the biggest of its sizes that fits and leaves the block room for the rest, a few squares
    /// in from the tunnel's side of it.
    fn first(&mut self, p: &mut Plan, plan: &Layout, rng: &mut Pcg32) -> Option<()> {
        let (kind, t, sizes, bay) = plan.first;
        let (nx, ny) = (self.nx, self.ny);
        // (Squares of the block above and left of each corner: whether a box lies in it in one look.)
        let mut sum = vec![0u32; (nx + 1) * (ny + 1)];
        for j in 0..ny {
            for i in 0..nx {
                sum[(j + 1) * (nx + 1) + i + 1] = sum[j * (nx + 1) + i + 1] + sum[(j + 1) * (nx + 1) + i] - sum[j * (nx + 1) + i] + self.m[j * nx + i] as u32;
            }
        }
        let area = sum[ny * (nx + 1) + nx] as usize;
        let block: Vec<usize> = (0..nx * ny).filter(|&s| self.m[s]).collect();
        let (cx, cy) = block.iter().fold((0, 0), |a, &s| (a.0 + s % nx, a.1 + s / nx));
        let mid = ((cx / area.max(1)) as f64, (cy / area.max(1)) as f64);
        for &(long, short) in sizes {
            if long * (short + 2 * bay) * 3 > area {
                continue;
            }
            let mut best: Option<(f64, Put)> = None;
            for turned in [false, true] {
                if turned && long == short {
                    break;
                }
                // (The box to find, niches' rock included, and the room in it.)
                let (bw, bh) = if turned { (short + 2 * bay, long) } else { (long, short + 2 * bay) };
                for &s in &block {
                    let (x, y) = (s % nx, s / nx);
                    if x + bw > nx || y + bh > ny {
                        continue;
                    }
                    let at = |i: usize, j: usize| sum[j * (nx + 1) + i];
                    if (at(x + bw, y + bh) + at(x, y) - at(x + bw, y) - at(x, y + bh)) as usize != bw * bh {
                        continue;
                    }
                    let (mx, my) = (x as f64 + bw as f64 / 2.0, y as f64 + bh as f64 / 2.0);
                    let off = |a: f64, b: f64| crate::core::sqrt((mx - a) * (mx - a) + (my - b) * (my - b));
                    let want = short as f64 / 2.0 + 9.0;
                    let score = -(off(self.anchor.0 as f64, self.anchor.1 as f64) - want).abs() - 0.6 * off(mid.0, mid.1) + 2.0 * rng.next_f64();
                    if best.as_ref().is_none_or(|b| score > b.0) {
                        let put = if turned { Put { room: 0, x: x + bay, y, w: short, h: long } } else { Put { room: 0, x, y: y + bay, w: long, h: short } };
                        best = Some((score, put));
                    }
                }
            }
            if let Some((_, b)) = best {
                self.lay(p, kind, t, b, Side::E);
                return Some(());
            }
        }
        None
    }

    /// Put a room's squares down.
    fn lay(&mut self, p: &mut Plan, kind: &'static str, t: Template, b: Put, out: Side) -> i16 {
        let room = p.room(kind, 0.0);
        let (cells, shape) = mask(t, b.x, b.y, b.w, b.h, out);
        p.rooms[room as usize].shape = shape;
        for k in (0..b.w * b.h).filter(|&k| cells[k]) {
            self.dig(p, (b.y + k / b.w) * self.nx + b.x + k % b.w, room);
        }
        self.put.push(Put { room, ..b });
        room
    }

    fn dig(&mut self, p: &mut Plan, s: usize, room: i16) {
        p.cells[s] = room;
        for t in around8(s, self.nx, self.ny).chain([s]) {
            self.near[t] = if self.near[t] == NONE || self.near[t] == room { room } else { MANY };
        }
    }

    /// Put step `s` down where it fits best: its room, or None.
    fn add(&mut self, p: &mut Plan, s: &Step, rng: &mut Pcg32) -> Option<i16> {
        let (nx, ny) = (self.nx as isize, self.ny as isize);
        let free = |c: &Self, p: &Plan, q: usize, by: i16| c.m[q] && p.cells[q] < 0 && (c.near[q] == NONE || c.near[q] == by);
        for &(across, deep) in s.sizes {
            // (Score, the parent, the side it grows out of, its box, the parent's doorway square, the passage's length.)
            let mut best: Option<(f64, i16, Side, Put, usize, usize)> = None;
            for f in self.put.iter().filter(|f| s.off.contains(&p.rooms[f.room as usize].kind)) {
                for side in Side::ALL {
                    let flat = matches!(side, Side::N | Side::S);
                    let wall = if flat { f.w } else { f.h };
                    let long = f.w.max(f.h);
                    if s.walls == Walls::Ends && wall == long && f.w != f.h || s.walls == Walls::Flanks && wall != long {
                        continue;
                    }
                    let (w, h) = if flat { (across, deep) } else { (deep, across) };
                    let cells = mask(s.t, 0, 0, w, h, side).0;
                    let (dx, dy): (isize, isize) = match side {
                        Side::N => (0, -1),
                        Side::E => (1, 0),
                        Side::S => (0, 1),
                        Side::W => (-1, 0),
                    };
                    for along in 0..wall {
                        // The square of the parent's wall it opens through (at the ends of a run: its middle).
                        if s.walls == Walls::Ends && along != wall / 2 {
                            continue;
                        }
                        let (ax, ay) = match side {
                            Side::N => (f.x + along, f.y),
                            Side::S => (f.x + along, f.y + f.h - 1),
                            Side::W => (f.x, f.y + along),
                            Side::E => (f.x + f.w - 1, f.y + along),
                        };
                        let from = ay * self.nx + ax;
                        if p.cells[from] != f.room {
                            continue;
                        }
                        let (ax, ay) = (ax as isize, ay as isize);
                        for neck in s.neck.0..=s.neck.1 {
                            let step = |i: usize| (ax + dx * (i as isize + 1), ay + dy * (i as isize + 1));
                            // (Its nearest square on the line of the door; the box centred on that line.)
                            let (ex, ey) = step(neck);
                            let (x, y) = match side {
                                Side::N => (ex - across as isize / 2, ey - deep as isize + 1),
                                Side::S => (ex - across as isize / 2, ey),
                                Side::W => (ex - deep as isize + 1, ey - across as isize / 2),
                                Side::E => (ex, ey - across as isize / 2),
                            };
                            if x < 1 || y < 1 || x + w as isize >= nx || y + h as isize >= ny {
                                continue;
                            }
                            // (A passage touches nothing but the room it leaves.)
                            if (0..neck).any(|i| !free(self, p, (step(i).1 * nx + step(i).0) as usize, f.room)) {
                                break;
                            }
                            let (x, y) = (x as usize, y as usize);
                            let by = if neck == 0 { f.room } else { NONE };
                            let ok = (0..w * h).all(|k| !cells[k] || free(self, p, (y + k / w) * self.nx + x + k % w, by));
                            if !ok {
                                continue;
                            }
                            let (mx, my) = (x as f64 + w as f64 / 2.0 - self.anchor.0 as f64, y as f64 + h as f64 / 2.0 - self.anchor.1 as f64);
                            let far = crate::core::sqrt(mx * mx + my * my);
                            let score = match s.pull {
                                Pull::Tunnel => -far,
                                Pull::Away => far,
                                Pull::Free => 0.0,
                            } + 3.0 * rng.next_f64();
                            if best.as_ref().is_none_or(|b| score > b.0) {
                                best = Some((score, f.room, side, Put { room: 0, x, y, w, h }, from, neck));
                            }
                        }
                    }
                }
            }
            let Some((_, _, side, b, from, neck)) = best else { continue };
            let by = match side {
                Side::N => -nx,
                Side::E => 1,
                Side::S => nx,
                Side::W => -1,
            };
            let at = |i: usize| (from as isize + by * i as isize) as usize;
            if neck > 0 {
                let hall = *self.neck.get_or_insert_with(|| p.room(self.hall, 0.0));
                for i in 1..=neck {
                    self.dig(p, at(i), hall);
                }
                // (One door to a passage: at the room it leads to, or the hidden one where it starts.)
                p.door(at(neck), at(neck + 1));
                let open = if s.secret { (at(neck), at(neck + 1)) } else { (from, at(1)) };
                p.gaps.insert((open.0.min(open.1), open.0.max(open.1)));
            }
            p.door(from, at(1));
            if s.secret {
                p.secret.insert((from.min(at(1)), from.max(at(1))));
            }
            return Some(self.lay(p, s.kind, s.t, b, side));
        }
        None
    }
}

/// What makes a planned pocket's rooms what they are, put in once its ways are dug (`lay_out`) and before the rooms'
/// kits: burial bays down a crypt's galleries, a sarcophagus in state, a den's fire between its long tables; and the
/// notes on its inner hidden doors.
pub(super) fn dress(p: &mut Plan, nx: usize, ny: usize, m: &[bool], first: i16, dc: u8) {
    let n = nx * ny;
    let made = p.rooms.len() as i16;
    // (Off every doorway's squares.)
    let mut sill = vec![false; n];
    for &(a, b) in &p.doors {
        sill[a] = true;
        sill[b] = true;
    }
    let mut hidden: Vec<(usize, usize)> = p.secret.iter().copied().filter(|&(a, b)| p.cells[a] >= first && p.cells[b] >= first).collect();
    hidden.sort_unstable();
    for (a, b) in hidden {
        // (On the side one comes from: the lower room was put down first.)
        let s = if p.cells[a] != p.cells[b] && matches!(p.rooms[p.cells[a] as usize].kind, "bone chapel" | "captain's quarters") { a } else { b };
        p.place(Item::new("cobweb", "draught through a crack in the wall", s % nx, s / nx, 1, 1, 0, false, 0.5, Some(secret_note(dc))), None, ny);
    }
    for r in first..made {
        let sq: Vec<usize> = (0..n).filter(|&s| p.cells[s] == r).collect();
        let (Some(x0), Some(x1), Some(y0), Some(y1)) = (sq.iter().map(|s| s % nx).min(), sq.iter().map(|s| s % nx).max(), sq.iter().map(|s| s / nx).min(), sq.iter().map(|s| s / nx).max()) else { continue };
        let (w, h) = (x1 - x0 + 1, y1 - y0 + 1);
        let (cx, cy) = (x0 + w / 2, y0 + h / 2);
        let set = |p: &mut Plan, kind: &'static str, x: usize, y: usize, w: usize, h: usize| {
            let clear = (y..y + h).all(|j| (x..x + w).all(|i| j < ny && i < nx && !sill[j * nx + i]));
            clear && p.place(item(kind, x, y, w, h), Some(r), ny)
        };
        match p.rooms[r as usize].kind {
            NICHES => bays(p, nx, ny, m, r, (x0, y0, w, h)),
            "sealed tomb" => {
                // The dead in state: the sarcophagus in the middle, its guards in the corners.
                let _ = if w >= h { set(p, "sarcophagus", cx - 1, cy, 2, 1) } else { set(p, "sarcophagus", cx, cy - 1, 1, 2) };
                for (x, y) in [(x0, y0), (x1, y0), (x0, y1), (x1, y1)] {
                    set(p, "statue", x, y, 1, 1);
                }
            }
            "bone chapel" => {
                set(p, "altar", cx - 1, cy, 2, 1);
                for (x, y) in [(cx.saturating_sub(2), cy), (cx + 1, cy), (cx - 1, cy + 1), (cx, cy + 1)] {
                    set(p, "candles", x, y, 1, 1);
                }
                let walls: Vec<usize> = sq.iter().copied().filter(|&s| neighbours(s, nx, ny).any(|t| p.cells[t] < 0)).step_by(3).collect();
                for s in walls {
                    p.place(item("skulls", s % nx, s / nx, 1, 1), Some(r), ny);
                }
            }
            "ossuary" if w >= 7 && h >= 7 => {
                // Pillars in a ring, bones heaped between them.
                for (x, y) in [(cx - 2, cy - 2), (cx + 2, cy - 2), (cx - 2, cy + 2), (cx + 2, cy + 2)] {
                    set(p, "pillar", x, y, 1, 1);
                }
                for (x, y) in [(cx, cy), (cx - 1, cy), (cx, cy - 1), (cx + 1, cy), (cx, cy + 1)] {
                    set(p, if x == cx && y == cy { "statue" } else { "skulls" }, x, y, 1, 1);
                }
            }
            "common room" => {
                // The fire, a long table either side of it, and posts holding the roof.
                set(p, "campfire", cx, cy, 1, 1);
                let along = w >= h;
                let mid = if along { cx } else { cy };
                for at in [mid.saturating_sub(4), mid + 2] {
                    let _ = if along { set(p, "long_table", at, cy, 3, 1) } else { set(p, "long_table", cx, at, 1, 3) };
                }
                if w >= 9 && h >= 7 {
                    for (x, y) in [(x0 + 2, y0 + 2), (x1 - 2, y0 + 2), (x0 + 2, y1 - 2), (x1 - 2, y1 - 2)] {
                        set(p, "pillar", x, y, 1, 1);
                    }
                }
                for &s in sq.iter().filter(|&&s| !sill[s] && s / nx == y0).take(3) {
                    p.place(item("barrel", s % nx, s / nx, 1, 1), Some(r), ny);
                }
            }
            _ => {}
        }
    }
}

/// Burial bays cut into the long walls of gallery `r` (its box), one every other square where the rock is free: by
/// turns two squares deep with a sarcophagus and one deep with a niche; its floor kept clear but for bones and candles.
fn bays(p: &mut Plan, nx: usize, ny: usize, m: &[bool], r: i16, (x0, y0, w, h): (usize, usize, usize, usize)) {
    let wide = w >= h;
    let len = w.max(h);
    for (si, far) in [false, true].into_iter().enumerate() {
        for t in (1..len.saturating_sub(1)).step_by(2) {
            // The bay's squares out from the wall, and the side its back is on (0 north, 1 east, 2 south, 3 west).
            let (x, y, dx, dy, back) = match (wide, far) {
                (true, false) => (x0 + t, y0, 0isize, -1isize, 0u8),
                (true, true) => (x0 + t, y0 + h - 1, 0, 1, 2),
                (false, false) => (x0, y0 + t, -1, 0, 3),
                (false, true) => (x0 + w - 1, y0 + t, 1, 0, 1),
            };
            let at = |i: isize| ((y as isize + dy * i) as usize) * nx + (x as isize + dx * i) as usize;
            let want = if (t / 2 + si) % 2 == 0 { BAY } else { 1 };
            let free = |p: &Plan, i: isize| {
                let s = at(i);
                m[s] && p.cells[s] < 0 && around8(s, nx, ny).all(|q| p.cells[q] < 0 || p.cells[q] == r)
            };
            let deep = (1..=want as isize).take_while(|&i| free(p, i)).count();
            if deep == 0 {
                continue;
            }
            for i in 1..=deep as isize {
                p.cells[at(i)] = r;
            }
            let (a, b) = (at(1), at(deep as isize));
            let (bx, by) = ((a % nx).min(b % nx), (a / nx).min(b / nx));
            if deep == BAY {
                p.place(item("sarcophagus", bx, by, if wide { 1 } else { 2 }, if wide { 2 } else { 1 }), Some(r), ny);
            } else {
                let mut it = item("niche", bx, by, 1, 1);
                it.back = Some(back);
                p.place(it, Some(r), ny);
            }
        }
    }
    // (Candles down one side and a few bones; the rest of its floor stays clear of the kit, but by its ends.)
    for t in 0..len {
        let (x, y) = if wide { (x0 + t, y0 + (t / 4 % 2) * (h - 1)) } else { (x0 + (t / 4 % 2) * (w - 1), y0 + t) };
        if t % 4 == 2 {
            p.place(item(if t % 8 == 2 { "candles" } else { "bones" }, x, y, 1, 1), Some(r), ny);
        }
    }
    for j in y0..y0 + h {
        for i in x0..x0 + w {
            let t = if wide { i - x0 } else { j - y0 };
            if t >= 2 && t + 2 < len {
                p.taken[j * nx + i] = true;
            }
        }
    }
}
