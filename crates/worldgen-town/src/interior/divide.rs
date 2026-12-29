//! A castle keep's and a tower's big rooms: cut up by inner walls into rooms of their own
//! (`divide`), and the middle of the rooms still big furnished (`fill`).
//!
//! A big room (a drum's, a wizard's tower's floor, a wide chamber) gives up a few rooms, each the
//! squares of a box in it, most of them against its outer wall: never a square of its stairs or of
//! the floor a winding stair's flight reaches over, nor one beside its doors, no strip a square wide
//! left on either side, each with a door back into it. What is left, the biggest part, is still the
//! room it was (its index, its doors, its stairs), so whatever names it still finds it; the rooms cut
//! from it come after every other. A drum's chamber the stairs come up in becomes the stair hall the
//! rooms open off. Rooms small enough stay whole.

use super::*;

/// Whose rooms they are: what they become (`offshoots`) and what stands in their middles.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Use {
    Castle,
    Wizard,
}

/// Whose rooms building `b`'s are, if they are cut up and filled: a castle's keep and its towers, a
/// wizard's tower.
pub(super) fn use_of(b: &town::Building) -> Option<Use> {
    if b.keep.is_some() || matches!(func_key(b), Some("castle" | "castle_tower")) {
        return Some(Use::Castle);
    }
    (b.func.is_none() && b.residential as usize == town::catalog::WIZARD_TOWER).then_some(Use::Wizard)
}

/// The least squares of a room cut up: with stairs in it, and without.
const LEAST: (usize, usize) = (50, 44);

/// The rooms cut from one of `n` squares: how many, and about how big each.
fn cuts(n: usize) -> (usize, usize) {
    let k = match n {
        0..70 => 1,
        70..110 => 2,
        110..160 => 3,
        160..300 => 4,
        _ => 6,
    };
    // (A small one keeps the more of itself.)
    (k, (n * if n < 110 { 45 } else { 60 } / 100 / k).clamp(12, 48).min(n * 32 / 100))
}

/// What the rooms cut from a `main` on storey `z` become, in order of need, each with the least
/// squares it takes; None for a room never cut up (a hall, a chapel, a passage, a cell block).
fn offshoots(who: Use, main: &str, z: i8) -> Option<&'static [(&'static str, usize)]> {
    let known = matches!(
        main,
        "guardroom" | "guard post" | "garrison" | "armory" | "storeroom" | "wardrobe" | "chamber" | "guest chamber" | "great chamber" | "bedroom" | "bedchamber" | "study" | "library" | "solar" | "oratory" | "treasury"
            | "map room" | "servants' quarters" | "officers' quarters" | "tower room" | "parlor" | "kitchen" | "vault" | "entry hall" | "laboratory" | "observatory"
    );
    if !known {
        return None;
    }
    Some(match (who, z) {
        (Use::Wizard, ..=-1) => &[("summoning room", 12), ("storeroom", 0), ("wine cellar", 0)],
        (Use::Wizard, 0) => &[("kitchen", 12), ("workshop", 12), ("storeroom", 0), ("pantry", 0)],
        (Use::Wizard, _) => match main {
            "library" => &[("study", 12), ("archive", 0)],
            "laboratory" => &[("workshop", 12), ("storeroom", 0)],
            "study" => &[("bedchamber", 14), ("archive", 0), ("wardrobe", 0)],
            "bedchamber" => &[("study", 12), ("bathroom", 0), ("wardrobe", 0)],
            _ => &[("study", 12), ("library", 12), ("storeroom", 0)],
        },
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
fn stair_squares(lvl: &Level, nx: usize, ny: usize, st: [usize; 4], held: &[usize]) -> (Vec<bool>, Vec<bool>) {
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

/// Cuts up `lvl`'s big rooms (those in `only`, or all of them but `skip`'s) before they are furnished.
/// `held`: as `stair_squares`.
#[allow(clippy::too_many_arguments)]
pub(super) fn divide(lvl: &mut Level, nx: usize, ny: usize, st: [usize; 4], who: Use, z: i8, held: &[usize], only: Option<&[i16]>, skip: &[i16], seed: u64) {
    let big = |r: &Room| r.squares >= LEAST.1;
    if !lvl.rooms.iter().any(big) {
        return;
    }
    let (keep, own) = stair_squares(lvl, nx, ny, st, held);
    let first = lvl.rooms.len();
    for ri in 0..first as i16 {
        if only.is_some_and(|o| !o.contains(&ri)) || skip.contains(&ri) || !big(&lvl.rooms[ri as usize]) {
            continue;
        }
        let main = lvl.rooms[ri as usize].kind;
        let Some(kinds) = offshoots(who, main, z) else { continue };
        let n = lvl.rooms[ri as usize].squares;
        let stairs = (0..nx * ny).any(|k| own[k] && lvl.cells[k] == ri);
        if stairs && n < LEAST.0 {
            continue;
        }
        let was = (lvl.cells.clone(), lvl.rooms.clone(), lvl.doors.len());
        let (k, each) = cuts(n);
        let from = lvl.rooms.len();
        for c in 0..k {
            let roll = hash3(seed, ri as i64, c as i64, 0x1d);
            // (As big as wanted, else half that.)
            if !cut(lvl, nx, ny, ri, &keep, &own, each, n * 2 / 5, roll) && !cut(lvl, nx, ny, ri, &keep, &own, (each / 2).max(9), n * 2 / 5, roll) {
                break;
            }
        }
        if lvl.rooms.len() == from {
            continue;
        }
        // What each is: the biggest of them the drum's own chamber where that is now its stair hall.
        let mut order: Vec<usize> = (from..lvl.rooms.len()).collect();
        order.sort_by_key(|&r| (std::cmp::Reverse(lvl.rooms[r].squares), r));
        let mut used = vec![main];
        if stairs && z > 0 && n >= 130 && matches!(main, "chamber" | "guest chamber" | "bedchamber" | "wardrobe" | "storeroom" | "oratory" | "study") {
            lvl.rooms[ri as usize].kind = "stair hall";
            lvl.rooms[order.remove(0)].kind = main;
        }
        for r in order {
            let sq = lvl.rooms[r].squares;
            let fits = |k: &&(&'static str, usize)| k.1 <= sq;
            let kind = kinds.iter().filter(fits).find(|k| !used.contains(&k.0)).or(kinds.iter().rfind(fits)).map_or("storeroom", |k| k.0);
            lvl.rooms[r].kind = kind;
            used.push(kind);
        }
        // (Too far from a way about the floor: the stairs' own room one, else left whole.)
        if stairs && !near_ways(lvl) {
            lvl.rooms[ri as usize].kind = "stair hall";
        }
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

/// One room of about `want` squares (at most `most`) cut from room `ri`, last of the level's, with its
/// door; whether one could be.
#[allow(clippy::too_many_arguments)]
fn cut(lvl: &mut Level, nx: usize, ny: usize, ri: i16, keep: &[bool], own: &[bool], want: usize, most: usize, roll: u64) -> bool {
    let Some([bx, by, bw, bh]) = shape::room_box(&lvl.cells, nx, ri) else { return false };
    let doorway: Vec<usize> = super::winder::doorways(lvl, nx, ny);
    let mine = |i: usize, j: usize| lvl.cells[(by + j) * nx + bx + i] == ri;
    // Sums from the box's corner: its squares, those no room is cut from; along each row and column,
    // the squares joined to the next one down and the next one over.
    let w1 = bw + 1;
    let mut area = vec![0u32; w1 * (bh + 1)];
    let mut off = area.clone();
    let (mut down, mut over) = (area.clone(), area.clone());
    for j in 0..bh {
        for i in 0..bw {
            let k = (by + j) * nx + bx + i;
            let m = mine(i, j);
            let at = (j + 1) * w1 + i + 1;
            let sum = |t: &[u32], v: bool| t[at - 1] + t[at - w1] + v as u32 - t[at - w1 - 1];
            area[at] = sum(&area, m);
            off[at] = sum(&off, m && (keep[k] || doorway.contains(&k)));
            down[at] = down[at - 1] + (m && j + 1 < bh && mine(i, j + 1)) as u32;
            over[at] = over[at - w1] + (m && i + 1 < bw && mine(i + 1, j)) as u32;
        }
    }
    let total = area[w1 * (bh + 1) - 1] as usize;
    let within = |t: &[u32], a: usize, b: usize, c: usize, d: usize| (t[d * w1 + c] + t[b * w1 + a] - t[b * w1 + c] - t[d * w1 + a]) as usize;
    let least = (want * 2 / 3).max(9);
    let mut cands: Vec<(i64, [usize; 4])> = Vec::new();
    for b in 0..bh {
        for d in b + 3..=bh {
            for a in 0..bw {
                for c in a + 3..=bw {
                    let (w, h) = (c - a, d - b);
                    if w * h < least {
                        continue;
                    }
                    let n = within(&area, a, b, c, d);
                    // (Wider boxes only hold more.)
                    if n > most.min(want * 3 / 2) || within(&off, a, b, c, d) > 0 {
                        break;
                    }
                    if n < least || total < 2 * n || n * 10 < w * h * 7 || w.max(h) * 5 > w.min(h) * 12 {
                        continue;
                    }
                    let row = |j: usize| (down[(j + 1) * w1 + c] - down[(j + 1) * w1 + a]) as usize;
                    let col = |i: usize| (over[d * w1 + i + 1] - over[b * w1 + i + 1]) as usize;
                    let (top, left) = (if b > 0 { row(b - 1) } else { 0 }, if a > 0 { col(a - 1) } else { 0 });
                    let wall = top + left + row(d - 1) + col(c - 1);
                    let round = 2 * (w + h);
                    if wall == 0 || wall * 5 > round * 4 {
                        continue;
                    }
                    // Near the size wanted, on as little new wall as it can, filling its box.
                    let jitter = (hash3(roll, (b * bw + a) as i64, (d * bw + c) as i64, 7) % 150) as i64;
                    let score = 1000 * n.abs_diff(want) as i64 / want as i64 + 1100 * wall as i64 / round as i64 + 900 * (w * h - n) as i64 / (w * h) as i64 + 60 * w.abs_diff(h) as i64 + jitter;
                    cands.push((score, [bx + a, by + b, bx + c, by + d]));
                }
            }
        }
    }
    const TRIES: usize = 60;
    if cands.len() > TRIES {
        cands.select_nth_unstable(TRIES);
        cands.truncate(TRIES);
    }
    cands.sort_unstable();
    // (A square of a piece two squares wide each way in room `r`.)
    let wide = |cells: &[i16], k: usize, r: i16| {
        let (i, j) = (k % nx, k / nx);
        [(i.wrapping_sub(1), j.wrapping_sub(1)), (i, j.wrapping_sub(1)), (i.wrapping_sub(1), j), (i, j)].iter().any(|&(a, b)| a < nx - 1 && b < ny - 1 && [0, 1, nx, nx + 1].iter().all(|o| cells[b * nx + a + o] == r))
    };
    let mut well = vec![false; nx * ny];
    lvl.furniture.iter().filter(|f| f.kind == "stair_well").for_each(|f| well[f.y as usize * nx + f.x as usize] = true);
    let whole = |cells: &[i16], r: i16| {
        let open = |k: usize| cells[k] == r && !well[k];
        let Some(k0) = (0..nx * ny).find(|&k| open(k)) else { return false };
        let mut seen = vec![false; nx * ny];
        seen[k0] = true;
        let mut stack = vec![k0];
        while let Some(k) = stack.pop() {
            let (i, j) = (k % nx, k / nx);
            for (a, b) in [(i.wrapping_sub(1), j), (i + 1, j), (i, j.wrapping_sub(1)), (i, j + 1)] {
                if a < nx && b < ny && !seen[b * nx + a] && open(b * nx + a) {
                    seen[b * nx + a] = true;
                    stack.push(b * nx + a);
                }
            }
        }
        (0..nx * ny).all(|k| seen[k] || !open(k))
    };
    let id = lvl.rooms.len() as i16;
    let was: Vec<bool> = (0..nx * ny).map(|k| lvl.cells[k] == ri && !own[k] && wide(&lvl.cells, k, ri)).collect();
    let mut found = None;
    for (_, [x0, y0, x1, y1]) in cands {
        let mut cells = lvl.cells.clone();
        for j in y0..y1 {
            for i in x0..x1 {
                if cells[j * nx + i] == ri {
                    cells[j * nx + i] = id;
                }
            }
        }
        if (0..nx * ny).any(|k| was[k] && !wide(&cells, k, cells[k])) || !whole(&cells, id) || !whole(&cells, ri) {
            continue;
        }
        // Its door: off the stairs and other doorways, nearest the middle of its box.
        let mut edges: Vec<(usize, usize, bool)> = Vec::new();
        for j in y0..y1 {
            for i in x0..x1 {
                if cells[j * nx + i] != id {
                    continue;
                }
                for (a, b, e) in [(i.wrapping_sub(1), j, (i.wrapping_sub(1), j, true)), (i + 1, j, (i, j, true)), (i, j.wrapping_sub(1), (i, j.wrapping_sub(1), false)), (i, j + 1, (i, j, false))] {
                    if a < nx && b < ny && cells[b * nx + a] == ri && !keep[b * nx + a] && !doorway.contains(&(b * nx + a)) {
                        edges.push(e);
                    }
                }
            }
        }
        let c = [0.5 * (x0 + x1) as f64, 0.5 * (y0 + y1) as f64];
        let mid = |e: &(usize, usize, bool)| if e.2 { [(e.0 + 1) as f64, e.1 as f64 + 0.5] } else { [e.0 as f64 + 0.5, (e.1 + 1) as f64] };
        if let Some(e) = edges.iter().min_by(|p, q| geom::dist(mid(p), c).total_cmp(&geom::dist(mid(q), c)).then(p.cmp(q))) {
            found = Some((cells, *e));
            break;
        }
    }
    let Some((cells, (x, y, vert))) = found else { return false };
    let (x, y) = (x as f32, y as f32);
    let (a, b) = if vert { ([x + 1.0, y], [x + 1.0, y + 1.0]) } else { ([x, y + 1.0], [x + 1.0, y + 1.0]) };
    lvl.doors.push(Door { a, b, kind: "door", rooms: [ri, id], lock: 0 });
    lvl.cells = cells;
    lvl.rooms.push(Room { kind: "storeroom", squares: 0, raise_ft: 0.0, center: [0.0; 2], shape: 0 });
    finish_rooms(&mut lvl.rooms, &lvl.cells, nx);
    true
}

/// Pieces set down together in the middle of a room: its size (squares), then each piece in it (kind,
/// x, y, w, h).
type Group = ((usize, usize), &'static [(&'static str, usize, usize, usize, usize)]);

const TABLE_5: Group = ((5, 3), &[("bench", 0, 0, 5, 1), ("long_table", 0, 1, 5, 1), ("bench", 0, 2, 5, 1)]);
const TABLE_4: Group = ((4, 3), &[("bench", 0, 0, 4, 1), ("long_table", 0, 1, 4, 1), ("bench", 0, 2, 4, 1)]);
const TABLE_3: Group = ((3, 3), &[("bench", 0, 0, 3, 1), ("long_table", 0, 1, 3, 1), ("bench", 0, 2, 3, 1)]);
const TABLE_2: Group = ((2, 2), &[("table", 0, 0, 2, 1), ("bench", 0, 1, 2, 1)]);
const TABLE_1: Group = ((1, 1), &[("table", 0, 0, 1, 1)]);
const ROUND: Group = ((3, 3), &[("table", 1, 1, 1, 1), ("chair", 1, 0, 1, 1), ("chair", 0, 1, 1, 1), ("chair", 2, 1, 1, 1), ("chair", 1, 2, 1, 1)]);
const MAP: Group = ((3, 3), &[("long_table", 0, 1, 3, 1), ("chair", 0, 0, 1, 1), ("chair", 2, 0, 1, 1), ("chair", 1, 2, 1, 1)]);
const DESK: Group = ((2, 2), &[("desk", 0, 0, 2, 1), ("chair", 0, 1, 1, 1)]);
const RUG_4: Group = ((4, 3), &[("rug", 0, 0, 4, 3)]);
const RUG_3: Group = ((3, 2), &[("rug", 0, 0, 3, 2)]);
const RUG_2: Group = ((2, 2), &[("rug", 0, 0, 2, 2)]);
const COTS: Group = ((3, 2), &[("cot", 0, 0, 1, 2), ("chest", 1, 0, 1, 1), ("cot", 2, 0, 1, 2)]);
const STORES: Group = ((3, 2), &[("crate", 0, 0, 2, 2), ("barrel", 2, 0, 1, 1), ("barrel", 2, 1, 1, 1)]);
const CRATES: Group = ((2, 2), &[("crate", 0, 0, 2, 2)]);
const RACKS: Group = ((2, 3), &[("weapon_rack", 0, 0, 2, 1), ("weapon_rack", 0, 2, 2, 1)]);
const RACK: Group = ((2, 1), &[("weapon_rack", 0, 0, 2, 1)]);
const CHESTS: Group = ((2, 2), &[("chest", 0, 0, 1, 1), ("chest", 1, 0, 1, 1), ("strongbox", 0, 1, 1, 1)]);
const SHOWN: Group = ((2, 1), &[("display", 0, 0, 2, 1)]);
const PLINTH: Group = ((1, 1), &[("statue", 0, 0, 1, 1)]);
const BENCHES: Group = ((2, 3), &[("workbench", 0, 0, 2, 1), ("workbench", 0, 2, 2, 1)]);
const BENCH: Group = ((2, 1), &[("workbench", 0, 0, 2, 1)]);
const ALCHEMY: Group = ((2, 3), &[("alchemy_bench", 0, 0, 2, 1), ("alchemy_bench", 0, 2, 2, 1)]);
const STILL: Group = ((2, 1), &[("alchemy_bench", 0, 0, 2, 1)]);
const RITUAL_5: Group = ((5, 5), &[("glyph", 1, 1, 3, 3), ("candles", 0, 0, 1, 1), ("candles", 4, 0, 1, 1), ("candles", 0, 4, 1, 1), ("candles", 4, 4, 1, 1)]);
const RITUAL_3: Group = ((3, 3), &[("glyph", 0, 0, 3, 3)]);
const RITUAL_2: Group = ((2, 2), &[("glyph", 0, 0, 2, 2)]);
const PEWS: Group = ((3, 3), &[("pew", 0, 0, 3, 1), ("pew", 0, 2, 3, 1)]);
const CAGE: Group = ((2, 2), &[("cage", 0, 0, 2, 2)]);

/// What stands in the middle of a room of `kind`, the bigger groups first; empty for one kept open (a
/// passage, a roof). `circle`: a vault holds the summoning circle (a wizard's without a room for it).
fn groups(kind: &str, circle: bool) -> &'static [Group] {
    match kind {
        "guardroom" | "guard post" | "garrison" | "tower room" | "servants' quarters" | "officers' quarters" => &[TABLE_4, TABLE_3, ROUND, COTS, TABLE_2],
        "winch room" => &[TABLE_3, TABLE_2],
        "great hall" => &[TABLE_5, TABLE_4, TABLE_3, RUG_2],
        "armory" => &[RACKS, TABLE_3, BENCHES, RACK],
        "storeroom" | "wine cellar" | "pantry" | "buttery" | "well room" => &[STORES, CRATES],
        "kitchen" => &[TABLE_3, STORES, TABLE_2],
        "chamber" | "guest chamber" | "great chamber" | "bedroom" | "bedchamber" => &[RUG_4, ROUND, RUG_3, RUG_2],
        "wardrobe" => &[RUG_3, CHESTS, RUG_2],
        "solar" | "parlor" => &[RUG_4, ROUND, MAP, RUG_2],
        "study" | "library" | "archive" | "office" | "map room" => &[MAP, RUG_3, ROUND, DESK, RUG_2],
        "summoning room" => &[RITUAL_5, RITUAL_3, RITUAL_2],
        "vault" if circle => &[RITUAL_5, RITUAL_3, RITUAL_2],
        "vault" | "treasury" => &[CHESTS, STORES, SHOWN],
        "laboratory" => &[ALCHEMY, RITUAL_3, STILL],
        "workshop" => &[BENCHES, STORES, BENCH],
        "observatory" => &[RUG_4, MAP, DESK],
        "oratory" => &[PEWS, RUG_3, RUG_2],
        "torture chamber" | "holding cell" => &[CAGE],
        "stair hall" | "entry hall" | "entrance hall" => &[RUG_4, TABLE_4, ROUND, PLINTH, RUG_2],
        _ => &[],
    }
}

/// The least side of an empty square of floor that gets something in its middle.
const EMPTY: usize = 4;

/// Furnishes the empty middles of `lvl`'s rooms (those in `only`, or all but `skip`'s) after what stands
/// in them (`furnish_rooms`): in the middle of the biggest empty square of floor, while one is `EMPTY`
/// squares a side, a group of its room's (`groups`) with a square to walk by all round it, off the
/// doorways, the stairs, `held` (`stair_squares`) and the squares `whole` leaves out; every square one
/// could walk to still reached. A room with nothing in it at all gets the first small group that fits
/// nearest its middle, or a table.
#[allow(clippy::too_many_arguments)]
pub(super) fn fill(lvl: &mut Level, nx: usize, ny: usize, st: [usize; 4], who: Use, held: &[usize], whole: Option<&[bool]>, only: Option<&[i16]>, skip: &[i16], seed: u64) {
    let (mut shut, own) = stair_squares(lvl, nx, ny, st, held);
    let st = if lvl.has_stairs { st } else { [0, 0, 0, 0] };
    for k in super::winder::doorways(lvl, nx, ny) {
        shut[k] = true;
    }
    for q in &lvl.links {
        shut[q.y as usize * nx + q.x as usize] = true;
    }
    let mut stands = own;
    let mut blocked = vec![false; nx * ny];
    let cover = |f: &Item, m: &mut [bool]| {
        for j in f.y as usize..(f.y + f.h) as usize {
            for i in f.x as usize..(f.x + f.w) as usize {
                m[j * nx + i] = true;
            }
        }
    };
    for f in &lvl.furniture {
        cover(f, &mut stands);
        if f.blocks_move {
            cover(f, &mut blocked);
        }
    }
    let circle = who == Use::Wizard && !lvl.rooms.iter().any(|r| r.kind == "summoning room");
    let mut side = vec![0usize; nx * ny];
    for ri in 0..lvl.rooms.len() as i16 {
        let list = groups(lvl.rooms[ri as usize].kind, circle);
        if lvl.rooms[ri as usize].squares < EMPTY * EMPTY || list.is_empty() || only.is_some_and(|o| !o.contains(&ri)) || skip.contains(&ri) {
            continue;
        }
        let Some([bx, by, bw, bh]) = shape::room_box(&lvl.cells, nx, ri) else { continue };
        // (Nothing but a rug in the way to a spiral stair, as `furnish_rooms`.)
        let spiral = lvl.furniture.iter().any(|f| matches!(f.kind, "spiral_stair" | "winder") && lvl.cells[f.y as usize * nx + f.x as usize] == ri);
        let mut way = blocked.clone();
        if spiral {
            lvl.furniture.iter().filter(|f| !matches!(f.kind, "rug" | "spiral_stair" | "winder")).for_each(|f| cover(f, &mut way));
        }
        // (Every square reached before anything is added: `room_connected`'s `open`, asked when needed.)
        let mut open: Option<bool> = None;
        let c = lvl.rooms[ri as usize].center;
        // (Squares given up on too: nothing fitted round them.)
        let mut spent = stands.clone();
        let mut next = (hash3(seed, ri as i64, 0x2f, 0) % 2) as usize;
        for _ in 0..24 {
            let mut best: Option<(usize, i64, usize)> = None;
            for k in (by..by + bh).flat_map(|j| (bx..bx + bw).map(move |i| j * nx + i)) {
                let (i, j) = (k % nx, k / nx);
                side[k] = if lvl.cells[k] != ri || spent[k] { 0 } else if i == bx || j == by { 1 } else { 1 + side[k - 1].min(side[k - nx]).min(side[k - nx - 1]) };
                let s = side[k];
                if s < EMPTY {
                    continue;
                }
                // (Nearest the room's middle, of the biggest.)
                let mid = |v: usize, c: f32| ((v + 1) as f64 - 0.5 * s as f64 - c as f64) * 4.0;
                let (dx, dy) = (mid(i, c[0]), mid(j, c[1]));
                let d = -(crate::core::round(dx * dx + dy * dy) as i64);
                if best.is_none_or(|b| (s, d) > (b.0, b.1)) {
                    best = Some((s, d, k));
                }
            }
            let Some((s, _, k)) = best else { break };
            let (x0, y0) = (k % nx + 1 - s, k / nx + 1 - s);
            let turn = hash3(seed, ri as i64, k as i64, 0x31) & 1 == 1;
            let mut done = false;
            // (The groups in turn, so that two in a room differ where they can.)
            'groups: for g in (0..list.len()).map(|g| &list[(g + next) % list.len()]) {
                for turned in [turn, !turn] {
                    let (gw, gh) = if turned { (g.0.1, g.0.0) } else { g.0 };
                    if gw + 2 > s || gh + 2 > s {
                        continue;
                    }
                    let (x, y) = (x0 + (s - gw) / 2, y0 + (s - gh) / 2);
                    if (y..y + gh).any(|j| (x..x + gw).any(|i| shut[j * nx + i] || whole.is_some_and(|m| !m[j * nx + i]))) {
                        continue;
                    }
                    let items: Vec<Item> = g.1.iter().filter_map(|&(kind, a, b, w, h)| if turned { building_item(kind, x + b, y + a, h, w) } else { building_item(kind, x + a, y + b, w, h) }).collect();
                    let reached = *open.get_or_insert_with(|| room_connected(lvl, nx, ny, st, ri, &way, true));
                    let mut then = way.clone();
                    items.iter().filter(|f| f.blocks_move || (spiral && f.kind != "rug")).for_each(|f| cover(f, &mut then));
                    if !room_connected(lvl, nx, ny, st, ri, &then, reached) {
                        continue;
                    }
                    way = then;
                    for f in items {
                        cover(&f, &mut stands);
                        cover(&f, &mut spent);
                        lvl.furniture.push(f);
                    }
                    (done, next) = (true, next + 1);
                    break 'groups;
                }
            }
            if !done {
                spent[(y0 + s / 2) * nx + x0 + s / 2] = true;
            }
        }
        let bare = |f: &Item| lvl.cells[f.y as usize * nx + f.x as usize] != ri || matches!(f.kind, "winder" | "stair_well" | "spiral_stair");
        if !lvl.furniture.iter().all(bare) {
            continue;
        }
        let mut near: Vec<usize> = (0..nx * ny).filter(|&k| lvl.cells[k] == ri).collect();
        near.sort_by_key(|&k| {
            let (dx, dy) = (((k % nx) as f64 - c[0] as f64) * 4.0, ((k / nx) as f64 - c[1] as f64) * 4.0);
            (crate::core::round((dx + 2.0) * (dx + 2.0) + (dy + 2.0) * (dy + 2.0)) as i64, k)
        });
        'small: for g in list.iter().filter(|g| g.0.0 * g.0.1 <= 4).chain([&TABLE_1]) {
            for &k in &near {
                let (x, y, (gw, gh)) = (k % nx, k / nx, g.0);
                let free = |q: usize| lvl.cells[q] == ri && !stands[q] && !shut[q] && whole.is_none_or(|m| m[q]);
                if x + gw > nx || y + gh > ny || !(y..y + gh).all(|j| (x..x + gw).all(|i| free(j * nx + i))) {
                    continue;
                }
                let items: Vec<Item> = g.1.iter().filter_map(|&(kind, a, b, w, h)| building_item(kind, x + a, y + b, w, h)).collect();
                let reached = *open.get_or_insert_with(|| room_connected(lvl, nx, ny, st, ri, &way, true));
                let mut then = way.clone();
                items.iter().filter(|f| f.blocks_move || (spiral && f.kind != "rug")).for_each(|f| cover(f, &mut then));
                if room_connected(lvl, nx, ny, st, ri, &then, reached) {
                    items.iter().for_each(|f| cover(f, &mut stands));
                    lvl.furniture.extend(items);
                    break 'small;
                }
            }
        }
    }
}
