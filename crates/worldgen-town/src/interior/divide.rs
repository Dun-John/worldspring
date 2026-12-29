//! A castle keep's and a tower's big rooms: cut up by inner walls (`divide`), and rooms furnished by
//! what they are for (`dress`).
//!
//! A big room (a drum's, a wide chamber) is cut straight across, wall to wall: what is cut off is one
//! room, or two or three side by side, each with a door back through the wall. Never a cut that crosses
//! its stairs, the floor a winding stair's flight reaches over or a doorway, nor one that leaves either
//! side bent or thin: then it stays whole. What is left, the biggest part, is still the room it was (its
//! index, its name, its doors, its stairs), so whatever names it still finds it; the rooms cut from it
//! come after every other.
//!
//! A room is dressed in set pieces (`Set`: a table and its seats, a bed and what stands by it, rows of
//! racks) by its kind's `program`: in the middle, square with each other, and against its walls, pieces
//! of a kind side by side. A kind without one goes by its rules (`furnish_rooms`). No table is left
//! without a seat (`seats`), and every square one could walk to is still reached.

use super::*;

/// Whose rooms they are: what those cut off become (`offshoots`).
#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Use {
    Castle,
    Wizard,
}

/// Whose rooms building `b`'s are, if they are cut up and dressed: a castle's keep and its towers, a
/// wizard's tower.
pub(super) fn use_of(b: &town::Building) -> Option<Use> {
    if b.keep.is_some() || matches!(func_key(b), Some("castle" | "castle_tower")) {
        return Some(Use::Castle);
    }
    (b.func.is_none() && b.residential as usize == town::catalog::WIZARD_TOWER).then_some(Use::Wizard)
}

/// A level's grid and its stairs: `st` as `furnish_rooms`, `held` the floor a winding stair's flight
/// reaches over (`winder::shy`), `whole` the squares the outer wall as drawn doesn't cut.
pub(super) struct Site<'a> {
    pub nx: usize,
    pub ny: usize,
    pub st: [usize; 4],
    pub held: &'a [usize],
    pub whole: Option<&'a [bool]>,
}

/// The least squares of a room cut up.
const LEAST: usize = 56;
/// The least squares of a grand room.
const GRAND: usize = 130;
/// The least squares and the least depth of a room cut off.
const PART: (usize, usize) = (15, 3);

/// What the rooms cut from a `main` on storey `z` become, in order of need, each with the least
/// squares it takes; None for a room never cut up (a hall, a chapel, a passage, a cell block).
fn offshoots(who: Use, main: &str, z: i8) -> Option<&'static [(&'static str, usize)]> {
    let known = matches!(
        main,
        "guardroom" | "guard post" | "garrison" | "armory" | "storeroom" | "wardrobe" | "chamber" | "guest chamber" | "great chamber" | "bedroom" | "bedchamber" | "study" | "library" | "solar" | "oratory" | "treasury"
            | "map room" | "council chamber" | "servants' quarters" | "officers' quarters" | "tower room" | "parlor" | "kitchen" | "vault" | "entry hall" | "laboratory" | "observatory"
    );
    if !known {
        return None;
    }
    Some(match (who, z) {
        // (A wizard's cellar alone: above, the stairs round the wall leave no way across.)
        (Use::Wizard, _) => &[("summoning room", 12), ("storeroom", 0), ("wine cellar", 0)],
        (Use::Castle, ..=-1) => &[("armory", 16), ("wine cellar", 0), ("well room", 0), ("storeroom", 0), ("vault", 0), ("guardroom", 16)],
        (Use::Castle, 0) => &[("armory", 16), ("kitchen", 18), ("storeroom", 0), ("garrison", 18), ("officers' quarters", 14), ("pantry", 0), ("buttery", 0)],
        // (The steward's room is his office.)
        (Use::Castle, 1) => &[("solar", 20), ("office", 12), ("wardrobe", 0), ("officers' quarters", 14), ("oratory", 12), ("guest chamber", 12), ("study", 12)],
        (Use::Castle, _) => &[("bedchamber", 16), ("study", 12), ("wardrobe", 0), ("guest chamber", 12), ("library", 16), ("map room", 16), ("storeroom", 0)],
    })
}

/// The squares walls and furniture keep off: the stairs' own (wells too), the squares round the
/// stair block and a spiral stair, `held` (the floor a winding stair's flight reaches over,
/// `winder::shy`); and the stairs' own alone.
fn stair_squares(lvl: &Level, at: &Site) -> (Vec<bool>, Vec<bool>) {
    let (nx, ny, st, held) = (at.nx, at.ny, at.st, at.held);
    let mut own = vec![false; nx * ny];
    if lvl.has_stairs {
        for j in st[1]..st[1] + st[3] {
            for i in st[0]..st[0] + st[2] {
                own[j * nx + i] = true;
            }
        }
    }
    let mut round = own.clone();
    for f in &lvl.furniture {
        let k = f.y as usize * nx + f.x as usize;
        match f.kind {
            "spiral_stair" => (own[k], round[k]) = (true, true),
            "winder" | "stair_well" => own[k] = true,
            _ => {}
        }
    }
    let mut keep = own.clone();
    for &k in held {
        keep[k] = true;
    }
    for k in (0..nx * ny).filter(|&k| round[k]) {
        let (i, j) = (k % nx, k / nx);
        for b in j.saturating_sub(1)..(j + 2).min(ny) {
            for a in i.saturating_sub(1)..(i + 2).min(nx) {
                keep[b * nx + a] = true;
            }
        }
    }
    (keep, own)
}

/// No more than one room lies between any room and a way about its floor (`is_way_through`, or the room
/// the front door opens into), as `connect` keeps it on floors of eight rooms or more.
fn near_ways(lvl: &Level) -> bool {
    let n = lvl.rooms.len();
    let entry = lvl.doors.iter().find(|d| d.kind == "front").map(|d| d.rooms[0]);
    let mut hops: Vec<usize> = (0..n).map(|r| if is_way_through(lvl.rooms[r].kind) || entry == Some(r as i16) { 0 } else { usize::MAX }).collect();
    if n < 8 || !(0..n).any(|r| is_way_through(lvl.rooms[r].kind)) {
        return true;
    }
    for h in 0..n {
        let mut on = false;
        for d in lvl.doors.iter().filter(|d| d.rooms[0] >= 0 && d.rooms[1] >= 0) {
            for (a, b) in [(d.rooms[0], d.rooms[1]), (d.rooms[1], d.rooms[0])] {
                if hops[a as usize] == h && hops[b as usize] > h + 1 {
                    hops[b as usize] = h + 1;
                    on = true;
                }
            }
        }
        if !on {
            break;
        }
    }
    hops.iter().all(|&h| h <= 2 || h == usize::MAX)
}

/// Whether room `r`'s squares have no gap along any row or column, and lie in one piece round its
/// stairs' wells (`well`).
fn plain(cells: &[i16], nx: usize, r: i16, well: &[bool]) -> bool {
    let Some([x, y, w, h]) = shape::room_box(cells, nx, r) else { return false };
    let mine = |i: usize, j: usize| cells[(y + j) * nx + x + i] == r;
    let runs = |n: usize, on: &dyn Fn(usize) -> bool| (0..n).filter(|&t| on(t) && (t == 0 || !on(t - 1))).count();
    if (0..h).any(|j| runs(w, &|i| mine(i, j)) != 1) || (0..w).any(|i| runs(h, &|j| mine(i, j)) != 1) {
        return false;
    }
    let open = |k: usize| cells[k] == r && !well[k];
    let Some(k0) = (0..cells.len()).find(|&k| open(k)) else { return false };
    let mut seen = vec![false; cells.len()];
    seen[k0] = true;
    let mut stack = vec![k0];
    while let Some(k) = stack.pop() {
        for (q, ok) in [(k.wrapping_sub(1), k % nx > 0), (k + 1, k % nx + 1 < nx), (k.wrapping_sub(nx), k >= nx), (k + nx, k + nx < cells.len())] {
            if ok && !seen[q] && open(q) {
                seen[q] = true;
                stack.push(q);
            }
        }
    }
    (0..cells.len()).all(|k| seen[k] || !open(k))
}

/// Cuts up `lvl`'s big rooms (those in `only`, or all of them but `skip`'s) before they are furnished.
pub(super) fn divide(lvl: &mut Level, at: &Site, who: Use, z: i8, only: Option<&[i16]>, skip: &[i16], seed: u64) {
    let (nx, ny) = (at.nx, at.ny);
    let big = |r: &Room| r.squares >= LEAST;
    if (who == Use::Wizard && z >= 0) || !lvl.rooms.iter().any(big) {
        return;
    }
    // (A chamber the size of a hall is no bedroom.)
    for ri in 0..lvl.rooms.len() {
        let grand = lvl.rooms[ri].squares >= GRAND && z > 0 && matches!(lvl.rooms[ri].kind, "chamber" | "guest chamber" | "bedchamber" | "wardrobe" | "storeroom" | "oratory" | "study");
        if grand && !skip.contains(&(ri as i16)) && only.is_none_or(|o| o.contains(&(ri as i16))) {
            let kinds: &[&'static str] = if z == 1 { &["council chamber", "solar", "library"] } else { &["solar", "library", "map room", "council chamber"] };
            lvl.rooms[ri].kind = kinds.iter().copied().min_by_key(|k| lvl.rooms.iter().filter(|r| r.kind == *k).count()).unwrap_or("solar");
        }
    }
    let (keep, _) = stair_squares(lvl, at);
    let first = lvl.rooms.len();
    for ri in 0..first as i16 {
        if only.is_some_and(|o| !o.contains(&ri)) || skip.contains(&ri) || !big(&lvl.rooms[ri as usize]) {
            continue;
        }
        let main = lvl.rooms[ri as usize].kind;
        let Some(kinds) = offshoots(who, main, z) else { continue };
        let n = lvl.rooms[ri as usize].squares;
        let was = (lvl.cells.clone(), lvl.rooms.clone(), lvl.doors.len());
        let from = lvl.rooms.len();
        // (Across it, and the far side of a very big one too.)
        let side = cut(lvl, at, ri, &keep, None, n, hash3(seed, ri as i64, 0, 0x1d));
        if let Some(side) = side
            && n >= 150
        {
            cut(lvl, at, ri, &keep, Some((side + 2) % 4), n, hash3(seed, ri as i64, 1, 0x1d));
        }
        if lvl.rooms.len() == from {
            continue;
        }
        // What each is: what the floor hasn't yet, in order of need, the biggest first.
        let mut order: Vec<usize> = (from..lvl.rooms.len()).collect();
        order.sort_by_key(|&r| (std::cmp::Reverse(lvl.rooms[r].squares), r));
        let mut used: Vec<&str> = lvl.rooms[..from].iter().filter(|r| r.squares > 0).map(|r| r.kind).collect();
        for r in order {
            let sq = lvl.rooms[r].squares;
            let kind = kinds.iter().filter(|k| k.1 <= sq).min_by_key(|k| used.iter().filter(|u| **u == k.0).count()).map_or("storeroom", |k| k.0);
            lvl.rooms[r].kind = kind;
            used.push(kind);
        }
        // (Too far from a way about the floor: left whole.)
        if !near_ways(lvl) {
            lvl.doors.truncate(was.2);
            (lvl.cells, lvl.rooms) = (was.0, was.1);
        }
    }
    if lvl.rooms.len() > first {
        for r in 0..lvl.rooms.len() {
            if lvl.rooms[r].shape != 0 && !shape::fits(&lvl.cells, nx, r as i16, lvl.rooms[r].shape) {
                lvl.rooms[r].shape = 0;
            }
        }
        // (The outer wall, and so its windows, as they were.)
        lvl.walls = wall_runs(&lvl.cells, &lvl.rooms, nx, ny, &lvl.doors);
    }
}

/// Room `ri` (of `n` squares before any cut) cut straight across by a wall, on `only` one side or the
/// best (0 north, 1 east, 2 south, 3 west): the side cut off, one to three rooms, last of the level's,
/// with their doors. None if no cut leaves both sides plain (`plain`), the rest the bigger.
fn cut(lvl: &mut Level, at: &Site, ri: i16, keep: &[bool], only: Option<usize>, n: usize, roll: u64) -> Option<usize> {
    let (nx, ny) = (at.nx, at.ny);
    let [bx, by, bw, bh] = shape::room_box(&lvl.cells, nx, ri)?;
    let doorway = super::winder::doorways(lvl, nx, ny);
    let mut well = vec![false; nx * ny];
    lvl.furniture.iter().filter(|f| f.kind == "stair_well").for_each(|f| well[f.y as usize * nx + f.x as usize] = true);
    let mine: Vec<usize> = (0..nx * ny).filter(|&k| lvl.cells[k] == ri).collect();
    let id = lvl.rooms.len() as i16;
    // How far square `k` lies in from a side of the room's box.
    let deep = |k: usize, side: usize| match side {
        0 => k / nx - by,
        1 => bx + bw - 1 - k % nx,
        2 => by + bh - 1 - k / nx,
        _ => k % nx - bx,
    };
    let mut best: Option<(i64, usize, usize)> = None;
    for side in (0..4).filter(|s| only.is_none_or(|o| o == *s)) {
        let depth = if side % 2 == 0 { bh } else { bw };
        for t in PART.1..depth.saturating_sub(PART.1) {
            let off = |k: &&usize| deep(**k, side) < t;
            if mine.iter().filter(off).any(|&k| keep[k] || doorway.contains(&k)) {
                break;
            }
            let m = mine.iter().filter(off).count();
            // (The rest the bigger, by a square's depth at least.)
            if m < PART.0 || m * 20 > mine.len() * 9 || mine.len() - m < n * 2 / 5 {
                continue;
            }
            let score = (m * 100 / mine.len()) as i64 + (hash3(roll, side as i64, 0, 5) % 12) as i64;
            if best.is_none_or(|b| score > b.0) {
                best = Some((score, side, t));
            }
        }
    }
    let (_, side, t) = best?;
    let mut cells = lvl.cells.clone();
    let off: Vec<usize> = mine.iter().copied().filter(|&k| deep(k, side) < t).collect();
    off.iter().for_each(|&k| cells[k] = id);
    if !plain(&cells, nx, id, &well) || !plain(&cells, nx, ri, &well) {
        return None;
    }
    // Side by side: two or three where each is roomy enough, cut across the other way at the middle.
    let along = |k: usize| if side % 2 == 0 { k % nx } else { k / nx };
    let (lo, hi) = (off.iter().map(|&k| along(k)).min()?, off.iter().map(|&k| along(k)).max()? + 1);
    let mut parts = 1;
    for p in [3usize, 2] {
        let of = |k: usize| (along(k) - lo) * p / (hi - lo);
        let mut then = cells.clone();
        off.iter().for_each(|&k| then[k] = id + of(k) as i16);
        let fits = (0..p).all(|q| off.iter().filter(|&&k| of(k) == q).count() >= PART.0 + 3 && plain(&then, nx, id + q as i16, &well));
        if (hi - lo) / p >= 5 && fits {
            (cells, parts) = (then, p);
            break;
        }
    }
    // Each one's door: in the wall across, off the stairs and other doorways, nearest its middle.
    let mut doors = Vec::new();
    for q in 0..parts as i16 {
        let own: Vec<usize> = off.iter().copied().filter(|&k| cells[k] == id + q).collect();
        let c = [own.iter().map(|k| (k % nx) as f64).sum::<f64>() / own.len() as f64, own.iter().map(|k| (k / nx) as f64).sum::<f64>() / own.len() as f64];
        let over = |k: usize| match side {
            0 => k + nx,
            1 => k.wrapping_sub(1),
            2 => k.wrapping_sub(nx),
            _ => k + 1,
        };
        let from = |k: usize| geom::dist([(k % nx) as f64, (k / nx) as f64], c);
        let k = own.iter().copied().filter(|&k| deep(k, side) + 1 == t && lvl.cells[over(k)] == ri && !keep[over(k)] && !doorway.contains(&over(k))).min_by(|&a, &b| from(a).total_cmp(&from(b)).then(a.cmp(&b)))?;
        let (x, y) = ((k % nx) as f32, (k / nx) as f32);
        let (a, b) = match side {
            0 => ([x, y + 1.0], [x + 1.0, y + 1.0]),
            1 => ([x, y], [x, y + 1.0]),
            2 => ([x, y], [x + 1.0, y]),
            _ => ([x + 1.0, y], [x + 1.0, y + 1.0]),
        };
        doors.push(Door { a, b, kind: "door", rooms: [ri, id + q], lock: 0 });
    }
    lvl.doors.extend(doors);
    lvl.cells = cells;
    lvl.rooms.extend((0..parts).map(|_| Room { kind: "storeroom", squares: 0, raise_ft: 0.0, center: [0.0; 2], shape: 0 }));
    finish_rooms(&mut lvl.rooms, &lvl.cells, nx);
    Some(side)
}

/// Pieces set down together: the squares they take (across, deep), then each piece (kind, x, y, w, h).
/// Against a wall its first row is the one at the wall.
type Set<'a> = ((usize, usize), &'a [(&'static str, usize, usize, usize, usize)]);

// Tables with their seats.
const TABLE_4: Set<'static> = ((4, 3), &[("bench", 0, 0, 4, 1), ("long_table", 0, 1, 4, 1), ("bench", 0, 2, 4, 1)]);
const TABLE_3: Set<'static> = ((3, 3), &[("bench", 0, 0, 3, 1), ("long_table", 0, 1, 3, 1), ("bench", 0, 2, 3, 1)]);
const ROUND: Set<'static> = ((3, 3), &[("table", 1, 1, 1, 1), ("chair", 1, 0, 1, 1), ("chair", 0, 1, 1, 1), ("chair", 2, 1, 1, 1), ("chair", 1, 2, 1, 1)]);
const PAIR: Set<'static> = ((3, 1), &[("chair", 0, 0, 1, 1), ("table", 1, 0, 1, 1), ("chair", 2, 0, 1, 1)]);
const ONE: Set<'static> = ((2, 1), &[("table", 0, 0, 1, 1), ("chair", 1, 0, 1, 1)]);
// At a wall, for a small room: its seat before it, or beside it.
const AT_WALL: Set<'static> = ((1, 2), &[("table", 0, 0, 1, 1), ("chair", 0, 1, 1, 1)]);
const BESIDE: Set<'static> = ((2, 1), &[("table", 0, 0, 1, 1), ("chair", 1, 0, 1, 1)]);
const DESK_WALL: Set<'static> = ((2, 2), &[("desk", 0, 0, 2, 1), ("chair", 0, 1, 1, 1)]);
const READING: Set<'static> = ((2, 3), &[("chair", 0, 0, 1, 1), ("chair", 1, 0, 1, 1), ("table", 0, 1, 2, 1), ("chair", 0, 2, 1, 1), ("chair", 1, 2, 1, 1)]);
const MAPS: Set<'static> = ((3, 3), &[("chair", 0, 0, 1, 1), ("chair", 2, 0, 1, 1), ("long_table", 0, 1, 3, 1), ("chair", 0, 2, 1, 1), ("chair", 2, 2, 1, 1)]);
const COUNCIL_6: Set<'static> = ((6, 2), &[("council_table", 0, 0, 6, 2)]);
const COUNCIL_4: Set<'static> = ((4, 2), &[("council_table", 0, 0, 4, 2)]);
// Books: rows of cases, the reading table before them.
const BOOKS_6: Set<'static> = ((6, 5), &[("bookcase", 0, 0, 2, 1), ("bookcase", 2, 0, 2, 1), ("bookcase", 4, 0, 2, 1), ("chair", 2, 2, 1, 1), ("chair", 3, 2, 1, 1), ("table", 2, 3, 2, 1), ("chair", 2, 4, 1, 1), ("chair", 3, 4, 1, 1), ("armchair", 0, 3, 1, 1), ("armchair", 5, 3, 1, 1)]);
const BOOKS_4: Set<'static> = ((4, 5), &[("bookcase", 0, 0, 2, 1), ("bookcase", 2, 0, 2, 1), ("chair", 1, 2, 1, 1), ("chair", 2, 2, 1, 1), ("table", 1, 3, 2, 1), ("chair", 1, 4, 1, 1), ("chair", 2, 4, 1, 1)]);
const BOOKS_4S: Set<'static> = ((4, 4), &[("bookcase", 0, 0, 2, 1), ("bookcase", 2, 0, 2, 1), ("table", 1, 2, 2, 1), ("chair", 1, 3, 1, 1), ("chair", 2, 3, 1, 1)]);
const STACKS_3: Set<'static> = ((4, 5), &[("bookcase", 0, 0, 2, 1), ("bookcase", 2, 0, 2, 1), ("bookcase", 0, 2, 2, 1), ("bookcase", 2, 2, 2, 1), ("bookcase", 0, 4, 2, 1), ("bookcase", 2, 4, 2, 1)]);
const STACKS_2: Set<'static> = ((4, 3), &[("bookcase", 0, 0, 2, 1), ("bookcase", 2, 0, 2, 1), ("bookcase", 0, 2, 2, 1), ("bookcase", 2, 2, 2, 1)]);
// A desk, a screen of cases at the scholar's back where there is room.
const DESK_4: Set<'static> = ((4, 4), &[("bookcase", 0, 0, 2, 1), ("bookcase", 2, 0, 2, 1), ("chair", 1, 1, 1, 1), ("desk", 1, 2, 2, 1), ("rug", 1, 3, 2, 1)]);
const DESK_2: Set<'static> = ((2, 3), &[("chair", 0, 0, 1, 1), ("desk", 0, 1, 2, 1), ("rug", 0, 2, 2, 1)]);
const DESK: Set<'static> = ((2, 2), &[("chair", 0, 0, 1, 1), ("desk", 0, 1, 2, 1)]);
// Benches to work at, each with its stool.
const LAB_5: Set<'static> = ((5, 4), &[("shelf", 0, 0, 2, 1), ("shelf", 3, 0, 2, 1), ("alchemy_bench", 0, 2, 2, 1), ("cauldron", 2, 2, 1, 1), ("alchemy_bench", 3, 2, 2, 1), ("chair", 0, 3, 1, 1), ("chair", 4, 3, 1, 1)]);
const LAB_4: Set<'static> = ((5, 2), &[("alchemy_bench", 0, 0, 2, 1), ("cauldron", 2, 0, 1, 1), ("alchemy_bench", 3, 0, 2, 1), ("chair", 0, 1, 1, 1), ("chair", 4, 1, 1, 1)]);
const LAB_3: Set<'static> = ((3, 2), &[("alchemy_bench", 0, 0, 2, 1), ("cauldron", 2, 0, 1, 1), ("chair", 0, 1, 1, 1)]);
const LAB_WALL: Set<'static> = ((2, 2), &[("alchemy_bench", 0, 0, 2, 1), ("chair", 0, 1, 1, 1)]);
const WORK_5: Set<'static> = ((5, 2), &[("workbench", 0, 0, 2, 1), ("crate", 2, 0, 1, 1), ("workbench", 3, 0, 2, 1), ("chair", 0, 1, 1, 1), ("chair", 4, 1, 1, 1)]);
const WORK_WALL: Set<'static> = ((2, 2), &[("workbench", 0, 0, 2, 1), ("chair", 0, 1, 1, 1)]);
const SKY_5: Set<'static> = ((5, 2), &[("telescope", 0, 0, 2, 2), ("desk", 3, 0, 2, 1), ("chair", 3, 1, 1, 1)]);
const SKY_3: Set<'static> = ((3, 2), &[("telescope", 0, 0, 2, 2), ("chair", 2, 1, 1, 1)]);
const SKY: Set<'static> = ((2, 2), &[("telescope", 0, 0, 2, 2)]);
const RITUAL_5: Set<'static> = ((5, 5), &[("glyph", 1, 1, 3, 3), ("candles", 0, 0, 1, 1), ("candles", 4, 0, 1, 1), ("candles", 0, 4, 1, 1), ("candles", 4, 4, 1, 1)]);
const RITUAL_3: Set<'static> = ((3, 3), &[("glyph", 0, 0, 3, 3)]);
const RITUAL_2: Set<'static> = ((2, 2), &[("glyph", 0, 0, 2, 2)]);
// Beds: at a wall; free, their heads to a screen of cases.
const BED_4: Set<'static> = ((4, 3), &[("chest", 0, 0, 1, 1), ("bed", 1, 0, 2, 2), ("wardrobe", 3, 0, 1, 1), ("rug", 1, 2, 2, 1)]);
const BED_3: Set<'static> = ((3, 2), &[("bed", 0, 0, 2, 2), ("chest", 2, 0, 1, 1)]);
const BED_2: Set<'static> = ((2, 2), &[("bed", 0, 0, 1, 2), ("chest", 1, 0, 1, 1)]);
const BED_1: Set<'static> = ((1, 2), &[("bed", 0, 0, 1, 2)]);
const SCREENED: Set<'static> = ((4, 4), &[("bookcase", 0, 0, 2, 1), ("bookcase", 2, 0, 2, 1), ("chest", 0, 1, 1, 1), ("bed", 1, 1, 2, 2), ("washstand", 3, 1, 1, 1), ("rug", 1, 3, 2, 1)]);
const FREE_BED: Set<'static> = ((3, 2), &[("bed", 0, 0, 2, 2), ("chest", 2, 0, 1, 1)]);
const COTS_5: Set<'static> = ((5, 2), &[("cot", 0, 0, 1, 2), ("chest", 1, 0, 1, 1), ("cot", 2, 0, 1, 2), ("chest", 3, 0, 1, 1), ("cot", 4, 0, 1, 2)]);
const COTS_3: Set<'static> = ((3, 2), &[("cot", 0, 0, 1, 2), ("chest", 1, 0, 1, 1), ("cot", 2, 0, 1, 2)]);
// Seats round a rug.
const SITTING: Set<'static> = ((4, 3), &[("couch", 1, 0, 2, 1), ("armchair", 0, 1, 1, 1), ("rug", 1, 1, 2, 2), ("armchair", 3, 1, 1, 1)]);
const RUG_4: Set<'static> = ((4, 3), &[("rug", 0, 0, 4, 3)]);
const RUG_3: Set<'static> = ((3, 2), &[("rug", 0, 0, 3, 2)]);
const RUG_2: Set<'static> = ((2, 2), &[("rug", 0, 0, 2, 2)]);
// Rows of racks, crates, casks, chests.
const RACKS_6: Set<'static> = ((4, 5), &[("weapon_rack", 0, 0, 2, 1), ("weapon_rack", 2, 0, 2, 1), ("weapon_rack", 0, 2, 2, 1), ("weapon_rack", 2, 2, 2, 1), ("weapon_rack", 0, 4, 2, 1), ("weapon_rack", 2, 4, 2, 1)]);
const RACKS_4: Set<'static> = ((4, 3), &[("weapon_rack", 0, 0, 2, 1), ("weapon_rack", 2, 0, 2, 1), ("weapon_rack", 0, 2, 2, 1), ("weapon_rack", 2, 2, 2, 1)]);
const RACKS_2: Set<'static> = ((2, 3), &[("weapon_rack", 0, 0, 2, 1), ("weapon_rack", 0, 2, 2, 1)]);
const RACK: Set<'static> = ((2, 1), &[("weapon_rack", 0, 0, 2, 1)]);
const CRATES_4: Set<'static> = ((5, 5), &[("crate", 0, 0, 2, 2), ("crate", 3, 0, 2, 2), ("crate", 0, 3, 2, 2), ("crate", 3, 3, 2, 2)]);
const CRATES_2: Set<'static> = ((5, 2), &[("crate", 0, 0, 2, 2), ("crate", 3, 0, 2, 2)]);
const CRATES_1: Set<'static> = ((3, 2), &[("crate", 0, 0, 2, 2), ("barrel", 2, 0, 1, 1), ("barrel", 2, 1, 1, 1)]);
const CASKS: Set<'static> = ((2, 2), &[("barrel", 0, 0, 1, 1), ("barrel", 1, 0, 1, 1), ("barrel", 0, 1, 1, 1), ("barrel", 1, 1, 1, 1)]);
const KEGS: Set<'static> = ((4, 3), &[("keg_rack", 0, 0, 2, 1), ("keg_rack", 2, 0, 2, 1), ("keg_rack", 0, 2, 2, 1), ("keg_rack", 2, 2, 2, 1)]);
const CHESTS_6: Set<'static> = ((3, 3), &[("chest", 0, 0, 1, 1), ("chest", 1, 0, 1, 1), ("chest", 2, 0, 1, 1), ("chest", 0, 2, 1, 1), ("chest", 1, 2, 1, 1), ("chest", 2, 2, 1, 1)]);
const CHESTS_2: Set<'static> = ((2, 1), &[("chest", 0, 0, 1, 1), ("strongbox", 1, 0, 1, 1)]);
// An altar between its candles, the pews before it.
const ALTAR_P2: Set<'static> = ((4, 5), &[("candles", 0, 0, 1, 1), ("altar", 1, 0, 2, 1), ("candles", 3, 0, 1, 1), ("pew", 0, 2, 2, 1), ("pew", 2, 2, 2, 1), ("pew", 0, 4, 2, 1), ("pew", 2, 4, 2, 1)]);
const ALTAR_P1: Set<'static> = ((4, 3), &[("candles", 0, 0, 1, 1), ("altar", 1, 0, 2, 1), ("candles", 3, 0, 1, 1), ("pew", 0, 2, 2, 1), ("pew", 2, 2, 2, 1)]);
const ALTAR_S: Set<'static> = ((2, 3), &[("altar", 0, 0, 2, 1), ("pew", 0, 2, 2, 1)]);
const ALTAR: Set<'static> = ((2, 1), &[("altar", 0, 0, 2, 1)]);

/// A step of dressing a room.
enum Step {
    /// Against a wall, about its middle: the first of these that fits.
    Key(&'static [Set<'static>]),
    /// In the room's middle: the first of these that fits.
    One(&'static [Set<'static>]),
    /// As `One`, where none of the `Key` before it fitted.
    Else(&'static [Set<'static>]),
    /// In the middle: a list for each part of a big one (row by row, in turn), the first of each that
    /// fits.
    Mid(&'static [&'static [Set<'static>]]),
    /// Along the walls, side by side: (kind, length, depth), how many, one more for so many squares (0
    /// none), at most.
    Wall(&'static str, usize, usize, usize, usize, usize),
}

/// How a room of `kind` is dressed, in order; None for one that goes by its rules (`furnishing`).
/// `circle`: a vault holds the summoning circle (a wizard's without a room for it).
fn program(kind: &str, circle: bool) -> Option<&'static [Step]> {
    use Step::*;
    Some(match kind {
        "guardroom" | "guard post" => &[Mid(&[&[TABLE_4, TABLE_3, ROUND, PAIR, ONE], &[COTS_5, COTS_3, RACKS_2]]), Key(&[AT_WALL, BESIDE]), Wall("weapon_rack", 2, 1, 1, 40, 4), Wall("cot", 1, 2, 1, 20, 4), Wall("chest", 1, 1, 1, 60, 3), Wall("barrel", 1, 1, 1, 60, 3)],
        "garrison" | "servants' quarters" | "officers' quarters" => &[Wall("cot", 1, 2, 1, 8, 8), Mid(&[&[TABLE_3, PAIR, ONE], &[COTS_5, COTS_3]]), Wall("chest", 1, 1, 1, 16, 4), Wall("weapon_rack", 2, 1, 1, 0, 1)],
        "armory" => &[Mid(&[&[RACKS_6, RACKS_4, RACKS_2, RACK], &[WORK_5, WORK_WALL]]), Key(&[WORK_WALL]), Wall("weapon_rack", 2, 1, 2, 24, 6), Wall("barrel", 1, 1, 2, 60, 4), Wall("chest", 1, 1, 1, 0, 1)],
        "library" => &[Mid(&[&[BOOKS_6, BOOKS_4, BOOKS_4S, READING, PAIR, ONE], &[STACKS_3, STACKS_2, READING]]), Wall("bookcase", 2, 1, 2, 10, 8), Wall("armchair", 1, 1, 1, 40, 2)],
        "study" => &[Mid(&[&[DESK_4, DESK_2, DESK], &[STACKS_2]]), Key(&[DESK_WALL, AT_WALL, BESIDE]), Wall("bookcase", 2, 1, 2, 20, 5), Wall("armchair", 1, 1, 1, 0, 1), Wall("chest", 1, 1, 1, 0, 1)],
        "office" | "archive" => &[Mid(&[&[DESK_4, DESK_2, DESK], &[STACKS_3, STACKS_2]]), Key(&[DESK_WALL, AT_WALL, BESIDE]), Wall("bookcase", 2, 1, 1, 16, 5), Wall("chest", 1, 1, 1, 30, 3)],
        "map room" => &[Mid(&[&[MAPS, READING, PAIR], &[STACKS_2]]), Wall("bookcase", 2, 1, 1, 20, 4), Wall("chest", 1, 1, 1, 30, 3)],
        "laboratory" => &[Mid(&[&[LAB_5, LAB_4, LAB_3, LAB_WALL]]), Wall("shelf", 2, 1, 1, 30, 3), Wall("bookcase", 2, 1, 1, 0, 1), Wall("barrel", 1, 1, 1, 40, 2)],
        "workshop" => &[Key(&[WORK_WALL]), Mid(&[&[WORK_5, WORK_WALL], &[CRATES_1]]), Wall("shelf", 2, 1, 1, 24, 3), Wall("crate", 1, 1, 1, 24, 3)],
        "summoning room" => &[Mid(&[&[RITUAL_5, RITUAL_3, RITUAL_2]]), Wall("bookcase", 2, 1, 1, 24, 3), Wall("candles", 1, 1, 2, 0, 2), Wall("chest", 1, 1, 1, 0, 1)],
        "vault" if circle => &[Mid(&[&[RITUAL_5, RITUAL_3, RITUAL_2]]), Wall("bookcase", 2, 1, 1, 24, 3), Wall("chest", 1, 1, 2, 20, 4)],
        "vault" | "treasury" => &[Mid(&[&[CHESTS_6, CHESTS_2]]), Wall("shelf", 2, 1, 1, 20, 3), Wall("strongbox", 1, 1, 1, 30, 2), Wall("chest", 1, 1, 2, 16, 5)],
        "observatory" => &[Mid(&[&[SKY_5, SKY_3, SKY]]), Key(&[DESK]), Wall("bookcase", 2, 1, 1, 24, 3), Wall("chest", 1, 1, 1, 0, 1), Wall("armchair", 1, 1, 1, 0, 1)],
        "chamber" | "bedroom" | "guest chamber" | "bedchamber" | "great chamber" => {
            &[Key(&[BED_4, BED_3, BED_2, BED_1]), Else(&[SCREENED, FREE_BED, BED_2, BED_1]), Mid(&[&[SITTING, PAIR, RUG_3, RUG_2]]), Wall("hearth", 2, 1, 0, 24, 1), Wall("wardrobe", 1, 1, 1, 0, 1), Wall("bookcase", 2, 1, 0, 40, 2), Wall("armchair", 1, 1, 0, 24, 1)]
        }
        "solar" | "parlor" => &[Key(&[((2, 1), &[("hearth", 0, 0, 2, 1)])]), Mid(&[&[SITTING, PAIR, RUG_3, RUG_2], &[ROUND, PAIR]]), Wall("bookcase", 2, 1, 1, 40, 3), Wall("tapestry", 2, 1, 1, 40, 3), Wall("couch", 2, 1, 0, 50, 1)],
        "council chamber" => &[Key(&[((1, 1), &[("chair_of_office", 0, 0, 1, 1)])]), One(&[COUNCIL_6, COUNCIL_4, MAPS, PAIR]), Wall("tapestry", 2, 1, 2, 40, 5), Wall("bench", 2, 1, 1, 50, 4), Wall("bookcase", 2, 1, 1, 40, 3)],
        "wardrobe" => &[Wall("wardrobe", 1, 1, 2, 12, 5), Wall("chest", 1, 1, 1, 16, 3), Mid(&[&[RUG_3, RUG_2]])],
        "storeroom" => &[Mid(&[&[CRATES_4, CRATES_2, CRATES_1], &[CRATES_2, CASKS]]), Wall("shelf", 2, 1, 1, 20, 4), Wall("barrel", 1, 1, 2, 14, 6), Wall("crate", 1, 1, 1, 20, 3)],
        "pantry" | "buttery" => &[Wall("shelf", 2, 1, 1, 12, 4), Wall("barrel", 1, 1, 2, 14, 5), Wall("crate", 1, 1, 1, 24, 2), Mid(&[&[CRATES_2, CASKS]])],
        "wine cellar" => &[Mid(&[&[KEGS, CASKS]]), Wall("keg_rack", 2, 1, 1, 12, 5), Wall("barrel", 1, 1, 2, 14, 5)],
        "kitchen" => &[Key(&[((2, 1), &[("oven", 0, 0, 2, 1)])]), Mid(&[&[TABLE_3, PAIR, ONE], &[CRATES_1, CASKS]]), Key(&[AT_WALL, BESIDE]), Wall("dresser", 2, 1, 1, 30, 2), Wall("shelf", 2, 1, 1, 30, 2), Wall("barrel", 1, 1, 2, 24, 4)],
        "chapel" | "oratory" => &[Key(&[ALTAR_P2, ALTAR_P1, ALTAR_S, ALTAR]), Wall("statue", 1, 1, 1, 0, 1)],
        "entry hall" | "entrance hall" | "stair hall" => &[Mid(&[&[RUG_4, RUG_3, RUG_2]]), Wall("bench", 2, 1, 1, 30, 3), Wall("statue", 1, 1, 1, 40, 2), Wall("tapestry", 2, 1, 0, 24, 3)],
        "tower room" => &[Mid(&[&[PAIR, ONE]]), Wall("weapon_rack", 1, 1, 1, 0, 1), Wall("crate", 1, 1, 1, 0, 1), Wall("barrel", 1, 1, 1, 0, 1)],
        _ => return None,
    })
}

/// What fills floor a room's program left open, and what stands at a wall where next to nothing
/// fitted (single pieces).
fn filler(kind: &str) -> (&'static [Set<'static>], &'static [&'static str]) {
    match kind {
        "guardroom" | "guard post" | "garrison" | "tower room" | "servants' quarters" | "officers' quarters" => (&[TABLE_4, TABLE_3, PAIR, CASKS], &["weapon_rack", "barrel", "chest", "crate"]),
        "armory" | "winch room" => (&[RACKS_4, RACKS_2, CASKS], &["weapon_rack", "barrel", "chest", "crate"]),
        "storeroom" | "pantry" | "buttery" | "kitchen" | "workshop" | "laboratory" | "well room" | "wine cellar" => (&[CRATES_2, CRATES_1, CASKS], &["barrel", "crate", "barrel", "crate"]),
        "library" | "study" | "office" | "archive" | "map room" | "observatory" => (&[STACKS_2, READING, PAIR, RUG_2], &["chest", "armchair", "candles"]),
        "chapel" | "oratory" => (&[((4, 1), &[("pew", 0, 0, 2, 1), ("pew", 2, 0, 2, 1)]), RUG_3, RUG_2], &["candles", "statue", "candles"]),
        "torture chamber" | "prison block" => (&[((2, 1), &[("rack", 0, 0, 2, 1)])], &["cage", "bucket", "chest"]),
        "vault" | "treasury" => (&[CHESTS_6, CHESTS_2], &["chest", "strongbox", "chest"]),
        "council chamber" => (&[PAIR, RUG_2], &["armchair", "chest"]),
        "entry hall" | "entrance hall" | "stair hall" | "corridor" => (&[RUG_3, RUG_2], &["statue", "candles", "chest"]),
        "wardrobe" => (&[((2, 1), &[("chest", 0, 0, 1, 1), ("chest", 1, 0, 1, 1)])], &["wardrobe", "chest", "chest"]),
        _ => (&[SITTING, ROUND, PAIR, RUG_3, RUG_2], &["chest", "wardrobe", "armchair"]),
    }
}

/// What wants a seat beside it, and what is one.
const TABLES: &[&str] = &["table", "long_table", "desk", "workbench", "alchemy_bench"];
const SEATS: &[&str] = &["chair", "bench", "armchair", "couch", "pew", "booth_seat", "throne", "chair_of_office"];

/// A set turned so that its first row lies at a side (0 north, 1 east, 2 south, 3 west), its corner at
/// (x, y): its pieces, and its size.
fn turned(s: &Set, q: usize, x: usize, y: usize) -> (Vec<Item>, (usize, usize)) {
    let ((w, h), pieces) = *s;
    let boxes: Vec<(&str, [usize; 4])> = pieces
        .iter()
        .map(|&(kind, a, b, pw, ph)| {
            (kind, match q {
                0 => [a, b, pw, ph],
                1 => [h - b - ph, a, ph, pw],
                2 => [w - a - pw, h - b - ph, pw, ph],
                _ => [b, w - a - pw, ph, pw],
            })
        })
        .collect();
    let items = boxes
        .iter()
        .filter_map(|&(kind, [a, b, pw, ph])| {
            let mut it = building_item(kind, x + a, y + b, pw, ph)?;
            it.back = match kind {
                // (A seat's back away from its table.)
                "chair" | "armchair" => boxes.iter().filter(|o| TABLES.contains(&o.0)).find_map(|&(_, [c, d, tw, th])| {
                    let (over, by) = (a >= c && a < c + tw, b >= d && b < d + th);
                    if over && d == b + 1 { Some(0) } else if over && b == d + th { Some(2) } else if by && c == a + 1 { Some(3) } else if by && a == c + tw { Some(1) } else { None }
                }).or(Some(q as u8)),
                "bookcase" | "shelf" | "weapon_rack" | "keg_rack" | "bed" | "couch" | "wardrobe" | "washstand" | "hearth" | "oven" | "dresser" | "altar" | "tapestry" | "chair_of_office" => Some(q as u8),
                _ => None,
            };
            Some(it)
        })
        .collect();
    (items, if q % 2 == 0 { (w, h) } else { (h, w) })
}

/// The squares an item stands on.
fn squares_of(f: &Item, nx: usize) -> impl Iterator<Item = usize> + use<> {
    let (x, y, w, h) = (f.x as usize, f.y as usize, f.w as usize, f.h as usize);
    (y..y + h).flat_map(move |j| (x..x + w).map(move |i| j * nx + i))
}

/// A room being dressed.
struct Floor<'a> {
    at: &'a Site<'a>,
    ri: i16,
    /// Squares nothing stands on: another room's, stairs, doorways, what the wall cuts; those a piece
    /// stands on.
    shut: Vec<bool>,
    /// Those the stairs take.
    stairs: Vec<bool>,
    taken: Vec<bool>,
    /// Squares one can't walk over (all a piece but a rug stands on, in a room with a spiral or winding
    /// stair), and those kept to walk on round what stands in the middle.
    way: Vec<bool>,
    aisle: Vec<bool>,
    spiral: bool,
    /// Its squares at its doors and stairs.
    entries: Vec<usize>,
    /// Every square reached before anything is added.
    open: bool,
    /// The room's box, and the biggest rectangle clear of its stairs and doorways.
    box_: [usize; 4],
    clear: [usize; 4],
    /// Squares standing pieces may block yet.
    left: usize,
}

/// A level's squares nothing stands on, whatever the room (its stairs', doorways and links), and its
/// stairs' own.
fn base(lvl: &Level, at: &Site) -> (Vec<bool>, Vec<bool>) {
    let (mut shut, stairs) = stair_squares(lvl, at);
    super::winder::doorways(lvl, at.nx, at.ny).into_iter().chain(lvl.links.iter().map(|q| q.y as usize * at.nx + q.x as usize)).for_each(|k| shut[k] = true);
    (shut, stairs)
}

impl<'a> Floor<'a> {
    fn of(lvl: &Level, at: &'a Site<'a>, base: &(Vec<bool>, Vec<bool>), ri: i16) -> Option<Floor<'a>> {
        let (nx, ny) = (at.nx, at.ny);
        let box_ = shape::room_box(&lvl.cells, nx, ri)?;
        let (mut shut, stairs) = base.clone();
        for k in 0..nx * ny {
            shut[k] |= lvl.cells[k] != ri || at.whole.is_some_and(|m| !m[k]);
        }
        let mine = |f: &&Item| lvl.cells[f.y as usize * nx + f.x as usize] == ri;
        let spiral = lvl.furniture.iter().filter(mine).any(|f| matches!(f.kind, "spiral_stair" | "winder"));
        let (mut taken, mut way) = (vec![false; nx * ny], vec![false; nx * ny]);
        for f in lvl.furniture.iter().filter(mine) {
            squares_of(f, nx).for_each(|k| taken[k] = true);
            if f.blocks_move || (spiral && !matches!(f.kind, "rug" | "spiral_stair" | "winder")) {
                squares_of(f, nx).for_each(|k| way[k] = true);
            }
        }
        let open = room_connected(lvl, nx, ny, at.st, ri, &way, true);
        let mut fl = Floor { at, ri, shut, stairs, taken, way, aisle: vec![false; nx * ny], spiral, entries: entry_squares(lvl, nx, ny, at.st, ri), open, box_, clear: [box_[0], box_[1], 0, 0], left: lvl.rooms[ri as usize].squares * 2 / 5 };
        fl.clear = fl.biggest();
        Some(fl)
    }

    /// The biggest rectangle of squares something may stand on: by its area, a wide one before a long
    /// strip.
    fn biggest(&self) -> [usize; 4] {
        let ([bx, by, bw, bh], nx) = (self.box_, self.at.nx);
        let mut up = vec![0usize; bw];
        let mut best = (0, [bx, by, 0, 0]);
        for j in 0..bh {
            for i in 0..bw {
                let k = (by + j) * nx + bx + i;
                up[i] = if self.shut[k] || self.taken[k] { 0 } else { up[i] + 1 };
            }
            for i in 0..bw {
                let mut h = usize::MAX;
                for e in i..bw {
                    h = h.min(up[e]);
                    if h == 0 {
                        break;
                    }
                    let w = e + 1 - i;
                    let score = (4 * w * h.min(2 * w)).saturating_sub(w.abs_diff(h));
                    if score > best.0 {
                        best = (score, [bx + i, by + j + 1 - h, w, h]);
                    }
                }
            }
        }
        best.1
    }

    /// Whether the open squares round `f` hang together, going round it, and it stands on none of the
    /// room's ways in.
    fn one_way_round(&self, lvl: &Level, f: &Item) -> bool {
        let (nx, ny) = (self.at.nx, self.at.ny);
        if squares_of(f, nx).any(|k| self.entries.contains(&k)) {
            return false;
        }
        let (x, y, w, h) = (f.x as isize, f.y as isize, f.w as isize, f.h as isize);
        let free = |(i, j): (isize, isize)| {
            i >= 0 && j >= 0 && (i as usize) < nx && (j as usize) < ny && {
                let k = j as usize * nx + i as usize;
                lvl.cells[k] == self.ri && !self.way[k]
            }
        };
        let round: Vec<bool> = (x - 1..x + w).map(|i| (i, y - 1)).chain((y - 1..y + h).map(|j| (x + w, j))).chain((x..=x + w).rev().map(|i| (i, y + h))).chain((y..=y + h).rev().map(|j| (x - 1, j))).map(free).collect();
        (0..round.len()).filter(|&i| round[i] && !round[(i + 1) % round.len()]).count() == 1 || round.iter().all(|&o| o)
    }

    /// Whether every open square of box `b` (squares blocked: `way`) leads out of it.
    fn leads_out(&self, b: [usize; 4], way: &[bool]) -> bool {
        let ([x, y, w, h], nx) = (b, self.at.nx);
        let edge = |i: usize, j: usize| i == 0 || j == 0 || i + 1 == w || j + 1 == h;
        let mut out: Vec<bool> = (0..w * h).map(|k| edge(k % w, k / w) && !way[(y + k / w) * nx + x + k % w]).collect();
        loop {
            let more: Vec<usize> = (0..w * h).filter(|&k| !out[k] && !way[(y + k / w) * nx + x + k % w] && (out[k - 1] || out[k + 1] || out[k - w] || out[k + w])).collect();
            if more.is_empty() {
                return (0..w * h).all(|k| out[k] || way[(y + k / w) * nx + x + k % w]);
            }
            more.into_iter().for_each(|k| out[k] = true);
        }
    }

    /// Puts `items` down if each stands on free floor and every square stays reached (`ringed`: their
    /// box, with open floor all round it).
    fn put(&mut self, lvl: &mut Level, items: Vec<Item>, ringed: Option<[usize; 4]>) -> bool {
        let nx = self.at.nx;
        if items.iter().any(|f| (f.x + f.w) as usize > nx || (f.y + f.h) as usize > self.at.ny || squares_of(f, nx).any(|k| self.shut[k] || self.taken[k])) {
            return false;
        }
        let mut then = self.way.clone();
        let stops = |f: &&Item| f.blocks_move || (self.spiral && f.kind != "rug");
        items.iter().filter(stops).flat_map(|f| squares_of(f, nx)).for_each(|k| then[k] = true);
        // (Pieces with floor all round, and a single one whose surroundings stay one stretch of it, cut
        // nothing off: no need to walk the whole room.)
        let clear = self.open
            && match ringed {
                Some(b) => !items.iter().any(|f| squares_of(f, nx).any(|k| self.entries.contains(&k))) && self.leads_out(b, &then),
                None => items.len() == 1 && self.one_way_round(lvl, &items[0]),
            };
        if !clear && !room_connected(lvl, nx, self.at.ny, self.at.st, self.ri, &then, self.open) {
            return false;
        }
        self.left = self.left.saturating_sub(items.iter().filter(|f| f.blocks_move).map(|f| (f.w * f.h) as usize).sum());
        self.way = then;
        items.iter().flat_map(|f| squares_of(f, nx)).for_each(|k| self.taken[k] = true);
        lvl.furniture.extend(items);
        true
    }

    /// `s`, its first row at side `q`, in the middle with its corner at (x, y): a square to walk on all
    /// round it.
    fn stand(&mut self, lvl: &mut Level, s: &Set, q: usize, x: isize, y: isize) -> bool {
        let (nx, ny) = (self.at.nx, self.at.ny);
        let (w, h) = if q % 2 == 0 { s.0 } else { (s.0.1, s.0.0) };
        if x < 1 || y < 1 || x as usize + w >= nx || y as usize + h >= ny {
            return false;
        }
        let (x, y) = (x as usize, y as usize);
        let ring = move || (y - 1..=y + h).flat_map(move |j| (x - 1..=x + w).map(move |i| (i, j))).filter(move |&(i, j)| i < x || i >= x + w || j < y || j >= y + h).map(move |(i, j)| j * nx + i);
        if ring().any(|k| lvl.cells[k] != self.ri || self.way[k]) || !self.put(lvl, turned(s, q, x, y).0, Some([x, y, w, h])) {
            return false;
        }
        ring().for_each(|k| self.aisle[k] = true);
        true
    }

    /// `s` against a wall, the best place `score` gives (the least; None for no place); which side.
    fn lean(&mut self, lvl: &mut Level, s: &Set, score: &dyn Fn(usize, [usize; 4]) -> i64) -> Option<(usize, [usize; 4])> {
        let ([bx, by, bw, bh], nx, ny) = (self.box_, self.at.nx, self.at.ny);
        let mut found: Vec<(i64, usize, [usize; 4])> = Vec::new();
        for q in 0..4 {
            let (w, h) = if q % 2 == 0 { s.0 } else { (s.0.1, s.0.0) };
            if w > bw || h > bh {
                continue;
            }
            let (items, _) = turned(s, q, 0, 0);
            for y in by..=by + bh - h {
                for x in bx..=bx + bw - w {
                    // (The wall behind all its first row; before it, floor to walk on.)
                    let other = |i: isize, j: isize| i < 0 || j < 0 || i >= nx as isize || j >= ny as isize || lvl.cells[j as usize * nx + i as usize] != self.ri;
                    let (xi, yi) = (x as isize, y as isize);
                    let (n, back, front): (usize, [isize; 2], [isize; 2]) = match q {
                        0 => (w, [xi, yi - 1], [xi, yi + h as isize]),
                        1 => (h, [xi + w as isize, yi], [xi - 1, yi]),
                        2 => (w, [xi, yi + h as isize], [xi, yi - 1]),
                        _ => (h, [xi - 1, yi], [xi + w as isize, yi]),
                    };
                    let step = |p: [isize; 2], t: usize| if q % 2 == 0 { (p[0] + t as isize, p[1]) } else { (p[0], p[1] + t as isize) };
                    let ok = (0..n).all(|t| {
                        let ((a, b), (c, d)) = (step(back, t), step(front, t));
                        other(a, b) && !other(c, d) && !self.way[d as usize * nx + c as usize]
                    });
                    let on = |f: &Item| squares_of(f, nx).map(|k| k + y * nx + x).any(|k| self.shut[k] || self.taken[k] || (f.blocks_move && self.aisle[k]));
                    if ok && !items.iter().any(on) {
                        found.push((score(q, [x, y, w, h]), q, [x, y, w, h]));
                    }
                }
            }
        }
        found.sort_unstable();
        // (Few fail for a square cut off: not every place tried.)
        for (_, q, b) in found.into_iter().take(12) {
            if self.put(lvl, turned(s, q, b[0], b[1]).0, None) {
                return Some((q, b));
            }
        }
        None
    }

    /// The biggest square of the room's floor with nothing on it: its corner and side.
    fn gap(&self, lvl: &Level) -> [usize; 3] {
        let ([bx, by, bw, bh], nx) = (self.box_, self.at.nx);
        let (mut above, mut best) = (vec![0usize; bw + 1], [bx, by, 0]);
        for j in 0..bh {
            let mut row = vec![0usize; bw + 1];
            for i in 0..bw {
                let k = (by + j) * nx + bx + i;
                if lvl.cells[k] == self.ri && !self.taken[k] && !self.stairs[k] {
                    row[i + 1] = 1 + row[i].min(above[i]).min(above[i + 1]);
                    if row[i + 1] > best[2] {
                        best = [bx + i + 1 - row[i + 1], by + j + 1 - row[i + 1], row[i + 1]];
                    }
                }
            }
            above = row;
        }
        best
    }

    /// Fills what floor is still open for four squares each way: a grand room's with pillars, the same
    /// about its middle both ways; else a set the way the room's others lie.
    fn fill(&mut self, lvl: &mut Level, turn: usize) {
        let room = &lvl.rooms[self.ri as usize];
        let (sets, grand) = (filler(room.kind).0, room.squares >= GRAND);
        let mid = self.middle();
        for _ in 0..12 {
            let [x, y, d] = self.gap(lvl);
            if d < 4 {
                return;
            }
            if !grand {
                let c = [(2 * x + d) as i64, (2 * y + d) as i64];
                let found = sets.iter().any(|s| {
                    [turn, (turn + 2) % 4].into_iter().any(|q| {
                        let (w, h) = if q % 2 == 0 { s.0 } else { (s.0.1, s.0.0) };
                        self.stand(lvl, s, q, (c[0] - w as i64).div_euclid(2) as isize, (c[1] - h as i64).div_euclid(2) as isize)
                    })
                });
                if !found {
                    return;
                }
                continue;
            }
            // (A square about the gap's middle: clear of the pillars there are, in a row with one, near
            // the room's middle; and those across from it.)
            let there: Vec<(i64, i64)> = lvl.furniture.iter().filter(|f| f.kind == "pillar" && lvl.cells[f.y as usize * self.at.nx + f.x as usize] == self.ri).map(|f| (f.x as i64, f.y as i64)).collect();
            let near = |a: i64, b: i64| there.iter().map(|p| (p.0 - a).abs().max((p.1 - b).abs())).min().unwrap_or(9);
            let about = |a: usize, d: usize| if d < 8 { a + d.saturating_sub(4)..=a + 3 } else { a + d / 2 - 1..=a + d / 2 };
            let spots = about(y, d).flat_map(|b| about(x, d).map(move |a| (a as i64, b as i64))).filter(|&(a, b)| a > x as i64 && b > y as i64 && a + 1 < (x + d) as i64 && b + 1 < (y + d) as i64);
            let best = spots.min_by_key(|&(a, b)| (4 - near(a, b).min(4), !there.iter().any(|p| p.0 == a || p.1 == b), (2 * a + 1 - mid[0]).abs() + (2 * b + 1 - mid[1]).abs(), b, a));
            let Some((px, py)) = best else { return };
            let (ox, oy) = (mid[0] - 1 - px, mid[1] - 1 - py);
            let pillar: Set = ((1, 1), &[("pillar", 0, 0, 1, 1)]);
            if !self.stand(lvl, &pillar, 0, px as isize, py as isize) {
                return;
            }
            // (None beside a stair, nor close to another.)
            let by_stair = |a: i64, b: i64| (b - 1..=b + 1).any(|j| (a - 1..=a + 1).any(|i| i >= 0 && j >= 0 && (i as usize) < self.at.nx && (j as usize) < self.at.ny && self.stairs[j as usize * self.at.nx + i as usize]));
            let across: Vec<(i64, i64)> = [(ox, py), (px, oy), (ox, oy)].into_iter().filter(|&(a, b)| !by_stair(a, b) && near(a, b) >= 3 && ((a, b) == (px, py) || (a - px).abs().max((b - py).abs()) >= 3)).collect();
            for (a, b) in across {
                self.stand(lvl, &pillar, 0, a as isize, b as isize);
            }
        }
    }

    /// Single pieces for a room next to nothing fitted in (its walls taken by its stair), until it has
    /// two: at a wall, else anywhere one can still walk round.
    fn few(&mut self, lvl: &mut Level, had: usize) {
        let nx = self.at.nx;
        for &kind in filler(lvl.rooms[self.ri as usize].kind).1 {
            if lvl.furniture.len() >= had + 2 {
                return;
            }
            let piece = [(kind, 0, 0, 1, 1)];
            if self.lean(lvl, &((1, 1), &piece), &|_, _| 0).is_none() {
                let free: Vec<usize> = (0..self.shut.len()).filter(|&k| !self.shut[k] && !self.taken[k]).collect();
                let _ = free.into_iter().any(|k| building_item(kind, k % nx, k / nx, 1, 1).is_some_and(|f| self.put(lvl, vec![f], None)));
            }
        }
    }

    /// The middle of the clear floor, in half squares.
    fn middle(&self) -> [i64; 2] {
        let [x, y, w, h] = self.clear;
        [(2 * x + w) as i64, (2 * y + h) as i64]
    }

    /// One of `sets` about the middle, the first that fits, long side along the clear floor's.
    fn centre(&mut self, lvl: &mut Level, sets: &[Set], parts: &[([i64; 2], usize)], lists: &[&[Set]], turn: usize) -> usize {
        // (Every part's the same step off its middle, so that they line up.)
        let off = |t: i64| -> Vec<[i64; 2]> {
            let mut v: Vec<[i64; 2]> = (-t..=t).flat_map(|b| (-t..=t).map(move |a| [a, b])).collect();
            v.sort_by_key(|o| (o[0] * o[0] + o[1] * o[1], o[1], o[0]));
            v
        };
        let mut done = 0;
        let mut lined: Option<[i64; 2]> = None;
        for &(c, li) in parts {
            let list = if lists.is_empty() { sets } else { lists[li % lists.len()] };
            let mut placed = false;
            'sets: for s in list {
                let tries = match lined {
                    Some(o) => vec![o],
                    None => off(if parts.len() > 1 { 1 } else { 2 }),
                };
                for o in tries {
                    for q in if parts.len() > 1 { vec![turn] } else { vec![turn, (turn + 1) % 4, (turn + 2) % 4, (turn + 3) % 4] } {
                        let (w, h) = if q % 2 == 0 { s.0 } else { (s.0.1, s.0.0) };
                        let (x, y) = ((c[0] - w as i64).div_euclid(2) + o[0], (c[1] - h as i64).div_euclid(2) + o[1]);
                        if self.stand(lvl, s, q, x as isize, y as isize) {
                            lined = lined.or(Some(o));
                            placed = true;
                            break 'sets;
                        }
                    }
                }
            }
            done += placed as usize;
        }
        done
    }

    /// Runs a kind's `program`; which way its sets lie.
    fn run(&mut self, lvl: &mut Level, steps: &[Step], seed: u64) -> usize {
        let n = lvl.rooms[self.ri as usize].squares;
        let [x, y, w, h] = self.clear;
        // (Sets lie with their width along the clear floor's length, all one way round.)
        let turn = if w > h || (w == h && seed & 1 == 0) { 0 } else { 1 } + if seed & 2 == 0 { 0 } else { 2 };
        let mid = self.middle();
        // Off a side's middle, for one about it; which side first.
        let off = move |q: usize, b: [usize; 4]| {
            let (c, m) = if q % 2 == 0 { ((2 * b[0] + b[2]) as i64, mid[0]) } else { ((2 * b[1] + b[3]) as i64, mid[1]) };
            (c - m).abs()
        };
        let mut keyed = true;
        for step in steps {
            match step {
                Step::Key(sets) => {
                    // (Not a second desk or bench beside the one in the middle, if that has one.)
                    let has = |kind: &str| TABLES.contains(&kind) && lvl.furniture.iter().any(|f| TABLES.contains(&f.kind) && lvl.cells[f.y as usize * self.at.nx + f.x as usize] == self.ri);
                    if sets.iter().any(|s| s.1.iter().any(|p| has(p.0))) {
                        continue;
                    }
                    let first = |q: usize, b: [usize; 4]| 4 * off(q, b) + (hash3(seed, q as i64, 0, 3) % 5) as i64;
                    keyed = sets.iter().any(|s| self.lean(lvl, s, &first).is_some());
                }
                Step::One(sets) => {
                    self.centre(lvl, sets, &[(mid, 0)], &[], turn);
                }
                Step::Else(sets) => {
                    if !keyed {
                        self.centre(lvl, sets, &[(mid, 0)], &[], turn);
                    }
                }
                Step::Mid(lists) => {
                    // (Of what is left clear, by now: a bed stands at a wall.)
                    let [x, y, w, h] = if self.left * 5 < n * 2 - 4 { self.biggest() } else { [x, y, w, h] };
                    let (a, b) = (if w >= 16 { 3 } else if w >= 11 { 2 } else { 1 }, if h >= 16 { 3 } else if h >= 11 { 2 } else { 1 });
                    // (The parts one way differ, those the other are alike: rows.)
                    let rows = if a >= b { (a, false) } else { (b, true) };
                    let mut parts = Vec::new();
                    for j in 0..b {
                        for i in 0..a {
                            let c = [(2 * x * a + w * (2 * i + 1)) as i64 / a as i64, (2 * y * b + h * (2 * j + 1)) as i64 / b as i64];
                            parts.push((c, if rows.1 { j } else { i }));
                        }
                    }
                    self.centre(lvl, &[], &parts, lists, turn);
                }
                &Step::Wall(kind, a, d, base, per, most) => {
                    let want = (base + n.checked_div(per).unwrap_or(0)).min(most);
                    let blocks = item_info(kind).2;
                    let pieces = [(kind, 0, 0, a, d)];
                    let mut last: Vec<(usize, [usize; 4])> = Vec::new();
                    for _ in 0..want {
                        if blocks && self.left < a * d {
                            break;
                        }
                        // Beside the last of its kind in its row, else across from it, else at a side's middle.
                        let near = |q: usize, b: [usize; 4]| {
                            let row = |l: &(usize, [usize; 4])| l.0 == q && if q % 2 == 0 { l.1[1] == b[1] && (l.1[0] + l.1[2] == b[0] || b[0] + b[2] == l.1[0]) } else { l.1[0] == b[0] && (l.1[1] + l.1[3] == b[1] || b[1] + b[3] == l.1[1]) };
                            let across = |l: &(usize, [usize; 4])| (l.0 + 2) % 4 == q && if q % 2 == 0 { l.1[0] == b[0] } else { l.1[1] == b[1] };
                            let rank = if last.iter().any(row) { 0 } else if last.iter().any(across) { 100 } else { 200 };
                            rank + 2 * off(q, b) + (hash3(seed, q as i64, a as i64, kind.len() as i64) % 9) as i64
                        };
                        let Some(got) = self.lean(lvl, &((a, d), &pieces), &near) else { break };
                        last.push(got);
                    }
                }
            }
        }
        turn
    }
}

/// Furnishes `lvl`'s rooms (those in `only`, or all but `skip`'s): by their `program`s, those without
/// one, and those nothing of it fitted in, by their rules (`furnish_rooms`, `thrones` as there); then
/// gives every table a seat (`seats`).
#[allow(clippy::too_many_arguments)]
pub(super) fn dress(lvl: &mut Level, at: &Site, who: Use, thrones: bool, only: Option<&[i16]>, skip: &[i16], seed: u64) {
    let st = if lvl.has_stairs { at.st } else { [0; 4] };
    let at = &Site { nx: at.nx, ny: at.ny, st, held: at.held, whole: at.whole };
    let base = &base(lvl, at);
    let circle = who == Use::Wizard && !lvl.rooms.iter().any(|r| r.kind == "summoning room" && r.squares > 0);
    for ri in 0..lvl.rooms.len() as i16 {
        if lvl.rooms[ri as usize].squares == 0 || only.is_some_and(|o| !o.contains(&ri)) || skip.contains(&ri) {
            continue;
        }
        let roll = hash3(seed, ri as i64, 0x2f, 0);
        let had = lvl.furniture.len();
        let mut turn = None;
        if let Some(steps) = program(lvl.rooms[ri as usize].kind, circle)
            && let Some(mut fl) = Floor::of(lvl, at, base, ri)
        {
            turn = Some(fl.run(lvl, steps, roll));
        }
        if lvl.furniture.len() < had + 2 {
            furnish_rooms(lvl, at.nx, at.ny, st, Some(ri), at.whole, at.held, &[], thrones, true, &mut Pcg32::new(roll, 79));
        }
        seats(lvl, at, base, ri, had, true);
        let own = super::walkable(lvl.rooms[ri as usize].kind) && !matches!(lvl.rooms[ri as usize].kind, "landing" | "screens passage" | "mural passage" | "corridor" | "minstrels' gallery" | "cell" | "battlements" | "wall walk" | "gate passage" | "keep yard" | TERRACE | "tower top");
        if own && let Some(mut fl) = Floor::of(lvl, at, base, ri) {
            let [_, _, w, h] = fl.box_;
            if lvl.furniture.len() < had + 2 {
                fl.few(lvl, had);
            }
            fl.fill(lvl, turn.unwrap_or(if w >= h { 0 } else { 1 }));
        }
    }
}

/// Seats a hall furnished as a whole (`hall`): a stool at each of its tables without a bench or a
/// chair; where one has no floor for it, the runner gives way. Its pieces are the level's from `had`
/// on.
pub(super) fn seat_hall(lvl: &mut Level, at: &Site, ri: i16, had: usize) {
    let base = &base(lvl, at);
    if seats(lvl, at, base, ri, had, false) {
        return;
    }
    let runner = |f: &Item| f.kind == "carpet_runner" && lvl.cells[f.y as usize * at.nx + f.x as usize] == ri;
    if let Some(k) = (had..lvl.furniture.len()).find(|&k| runner(&lvl.furniture[k])) {
        lvl.furniture.remove(k);
    }
    seats(lvl, at, base, ri, had, true);
}

/// Takes away what stands on `held`, with the seats of a table gone and a table whose seats are (a seat
/// or a table of its own accord alone stays); stairs stay.
pub(super) fn clear_off(lvl: &mut Level, nx: usize, held: &[usize]) {
    let gone = |f: &Item| !matches!(f.kind, "winder" | "stair_well" | "spiral_stair") && squares_of(f, nx).any(|k| held.contains(&k));
    let touch = |a: &Item, b: &Item| {
        let (dx, dy) = ((a.x.max(b.x) as i32) - (a.x + a.w).min(b.x + b.w) as i32, (a.y.max(b.y) as i32) - (a.y + a.h).min(b.y + b.h) as i32);
        (dx == 0 && dy < 0 || dy == 0 && dx < 0) && lvl.cells[a.y as usize * nx + a.x as usize] == lvl.cells[b.y as usize * nx + b.x as usize]
    };
    let was = &lvl.furniture;
    let mut out: Vec<bool> = was.iter().map(gone).collect();
    if !out.contains(&true) {
        return;
    }
    // (Tables first, then the seats left without one.)
    for (these, those) in [(TABLES, SEATS), (SEATS, TABLES)] {
        for k in (0..was.len()).filter(|&k| these.contains(&was[k].kind)) {
            let by: Vec<usize> = (0..was.len()).filter(|&q| those.contains(&was[q].kind) && touch(&was[k], &was[q])).collect();
            out[k] |= !by.is_empty() && by.iter().all(|&q| out[q]);
        }
    }
    let mut out = out.into_iter();
    lvl.furniture.retain(|_| !out.next().unwrap_or(false));
}

/// A seat beside each of room `ri`'s tables (the level's pieces from `had` on) that has none, at the
/// middle of a long side; with `drop`, a table with no floor for one goes. Whether every one has one.
fn seats(lvl: &mut Level, at: &Site, base: &(Vec<bool>, Vec<bool>), ri: i16, had: usize, drop: bool) -> bool {
    let nx = at.nx;
    let beside = |t: &Item| -> Vec<(usize, u8)> {
        let (x, y, w, h) = (t.x as usize, t.y as usize, t.w as usize, t.h as usize);
        let mut v: Vec<(usize, u8, usize)> = Vec::new();
        for i in 0..w {
            let d = (2 * i + 1).abs_diff(w) + if w >= h { 0 } else { 100 };
            v.extend((y > 0).then(|| ((y - 1) * nx + x + i, 0, d)));
            v.extend((y + h < at.ny).then(|| ((y + h) * nx + x + i, 2, d)));
        }
        for j in 0..h {
            let d = (2 * j + 1).abs_diff(h) + if h >= w { 0 } else { 100 };
            v.extend((x > 0).then(|| ((y + j) * nx + x - 1, 3, d)));
            v.extend((x + w < nx).then(|| ((y + j) * nx + x + w, 1, d)));
        }
        v.sort_by_key(|s| (s.2, s.0));
        v.into_iter().map(|s| (s.0, s.1)).collect()
    };
    let (mut k, mut all) = (had, true);
    while k < lvl.furniture.len() {
        let t = lvl.furniture[k];
        k += 1;
        // (Another room's table is none of this one's.)
        if !TABLES.contains(&t.kind) || lvl.cells[t.y as usize * nx + t.x as usize] != ri {
            continue;
        }
        let by = beside(&t);
        let seated = lvl.furniture.iter().filter(|f| SEATS.contains(&f.kind)).any(|f| squares_of(f, nx).any(|q| by.iter().any(|b| b.0 == q) && lvl.cells[q] == ri));
        if seated {
            continue;
        }
        let Some(mut fl) = Floor::of(lvl, at, base, ri) else { return all };
        let put = by.iter().any(|&(q, side)| {
            building_item("chair", q % nx, q / nx, 1, 1).is_some_and(|mut c| {
                c.back = Some(side);
                fl.put(lvl, vec![c], None)
            })
        });
        all &= put;
        if !put && drop {
            k -= 1;
            lvl.furniture.remove(k);
        }
    }
    all
}
