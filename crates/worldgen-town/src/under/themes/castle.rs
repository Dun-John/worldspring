//! A great castle's planned dungeon (`planned`: the landmarks' and a realm's capital's), three levels laid out to be
//! played through rather than grown at random. Every level has a main route, from the way in through a hub and a
//! locked door to a great hall and the way on; the lock's key at the end of a side wing; a second wing, joined to the
//! first by a corridor (two ways round); a hidden vault off the great hall, on the middle level locked with a key of
//! its own; on the deepest the climax, behind the great hall, and a hidden stair up to the keep's top floor
//! (`links::hidden`), barred from below: the way home, or in for those who find it from above.
//!
//! What the rooms are goes by the castle (`theme_of`): a gaol, haunted crypts, sunken cellars, old halls in the rock.
//! A level is drawn again until it keeps all its promises (`TRIES`), else the best of them stands.

use crate::core::rng::{Pcg32, hash3};
use crate::under::grow::{Grower, ROOMS_GROWING, ROOMS_MAX, Side, Spec, Template, boss_room, first_room, flood_room, grate};
use crate::under::*;

use super::keep::{CELL, ROW, cell_block, finish};

/// The room at the foot of the hidden stair.
pub const HIDDEN: &str = "hidden stair";
/// How often a level is drawn before the best one stands.
const TRIES: i64 = 48;
/// What a level that keeps all its promises scores.
const WHOLE: usize = 8;

/// What the rooms of one level are.
struct Act {
    first: &'static str,
    hub: &'static str,
    great: &'static str,
    /// Along the two wings, and what else grows.
    side: &'static [&'static str],
    /// Where the main lock's key lies, and the vault's.
    key: &'static str,
    key2: &'static str,
    vault: &'static str,
    /// The room with the way down.
    end: &'static str,
    cells: bool,
}

const fn act(first: &'static str, hub: &'static str, great: &'static str, side: &'static [&'static str], keys: (&'static str, &'static str), vault: &'static str, end: &'static str, cells: bool) -> Act {
    Act { first, hub, great, side, key: keys.0, key2: keys.1, vault, end, cells }
}

const GAOL: [Act; 3] = [
    act("landing", "guard room", "mess hall", &["storeroom", "armory", "interrogation room", "barracks"], ("warden's office", "oubliette"), "secret vault", "well room", true),
    act("antechamber", "burial hall", "crypt of the old lords", &["ossuary", "shrine", "tomb", "chapel of rest"], ("reliquary", "sealed tomb"), "treasury", "bone chapel", false),
    act("guard room", "barracks", "great hall", &["torture chamber", "oubliette", "armory", "cell block"], ("shrine", "oubliette"), "secret vault", "guard room", true),
];
const CRYPTS: [Act; 3] = [
    act("landing", "chapel of rest", "burial hall", &["storeroom", "ossuary", "embalming room", "vestry"], ("reliquary", "tomb"), "secret vault", "antechamber", false),
    act("antechamber", "bone chapel", "crypt of the old lords", &["tomb", "charnel pit", "burial niches", "ossuary"], ("sealed tomb", "tomb"), "treasury", "skull gallery", false),
    act("antechamber", "library", "summoning circle", &["laboratory", "study", "specimen vault", "scrying room"], ("study", "laboratory"), "specimen vault", "antechamber", false),
];
const SUNKEN: [Act; 3] = [
    act("landing", "guard room", "cistern", &["storeroom", "smugglers' cache", "armory", "overflow chamber"], ("warden's office", "smugglers' cache"), "secret vault", "well room", true),
    act("antechamber", "drowned barracks", "flooded hall", &["cistern", "old vault", "overflow chamber", "storeroom"], ("sunken chapel", "old vault"), "treasury", "overflow chamber", false),
    act("antechamber", "sunken chapel", "flooded hall", &["tomb", "old vault", "ritual pool", "shrine"], ("reliquary", "tomb"), "secret vault", "antechamber", false),
];
const HALLS: [Act; 3] = [
    act("landing", "guard room", "great hall", &["storeroom", "brewery", "barracks", "armory"], ("warden's office", "storeroom"), "secret vault", "well room", true),
    act("gate hall", "barracks", "great hall", &["forge", "armory", "mushroom farm", "storeroom"], ("forge", "armory"), "treasury", "guard room", false),
    act("gate hall", "ancestor hall", "burial hall", &["shrine", "tomb", "treasury", "reliquary"], ("reliquary", "tomb"), "treasury", "ancestor hall", false),
];

const fn castle_theme(key: &'static str, kinds: &'static [&'static str], passage: &'static str) -> Theme {
    Theme { key, kind: UnderKind::KeepDungeon, first: "landing", kinds, passage, rooms: (14, 5), corridor: 2, ledge: "", planner: Planner::Castle, water: Wetness::Dry }
}

/// The planned dungeons' themes. (Their `kinds` name every room not in another theme, for the designer.)
pub static CASTLES: [Theme; 4] = [
    castle_theme("castle_gaol", &[HIDDEN, "interrogation room", "bone chapel"], "corridor"),
    castle_theme("castle_crypts", &[HIDDEN, "skull gallery", "charnel pit"], "passage"),
    castle_theme("castle_sunken", &[HIDDEN, "ritual pool"], "flooded passage"),
    castle_theme("castle_halls", &[HIDDEN, "mushroom farm"], "gallery"),
];

/// Which of `CASTLES` lies under a castle of kind `kind` (None: a capital's).
pub(crate) fn theme_of(kind: Option<crate::lod::crags::CragKind>) -> &'static Theme {
    use crate::lod::crags::CragKind::*;
    &CASTLES[match kind {
        None | Some(Twin | Ringed) => 0,
        Some(Spire | Abbey) => 1,
        Some(Water) => 2,
        Some(Ridge | Face | Patched) => 3,
    }]
}

/// Level `d` of a planned dungeon.
pub(crate) fn castle(nx: usize, ny: usize, arrive: usize, d: usize, last: bool, theme: &Theme, rng: &mut Pcg32) -> Plan {
    let acts = match theme.key {
        "castle_crypts" => &CRYPTS,
        "castle_sunken" => &SUNKEN,
        "castle_halls" => &HALLS,
        _ => &GAOL,
    };
    let act = &acts[if last { 2 } else { d.min(1) }];
    let seed = (rng.next_u32() as u64) << 32 | rng.next_u32() as u64;
    let mut best: Option<(usize, Plan)> = None;
    for t in 0..TRIES {
        let mut r = Pcg32::new(hash3(seed, t, d as i64, 0xca57), 97);
        let (score, p) = draw(nx, ny, arrive, d, last, theme, act, &mut r);
        let whole = score >= WHOLE;
        if best.as_ref().is_none_or(|b| score > b.0) {
            best = Some((score, p));
        }
        if whole {
            break;
        }
    }
    best.map(|b| b.1).expect("a level is drawn")
}

/// A level under way: its plan and grower.
struct Draw<'a> {
    p: Plan,
    g: Grower,
    ny: usize,
    cw: usize,
    rng: &'a mut Pcg32,
}

impl Draw<'_> {
    fn pick(&mut self, lo: usize, hi: usize) -> usize {
        lo + self.rng.below((hi - lo + 1) as u32) as usize
    }

    /// Free rock out of side `side` of piece `i`, to the grid's edge or the first floor (squares).
    fn room_out(&self, i: usize, side: Side) -> usize {
        let f = &self.g.pieces[i];
        let nx = self.p.nx;
        let (mut x, mut y) = (f.x + f.w / 2, f.y + f.h / 2);
        let mut n = 0;
        loop {
            match side {
                Side::N if y > 1 => y -= 1,
                Side::S if y + 2 < self.ny => y += 1,
                Side::W if x > 1 => x -= 1,
                Side::E if x + 2 < nx => x += 1,
                _ => return n,
            }
            let c = self.p.cells[y * nx + x];
            if c >= 0 && c != f.room {
                return n;
            }
            n += (c < 0) as usize;
        }
    }

    /// Room `kind` (`t`, one of `sizes` across by deep, the first that fits) off piece `from`, at the end of a corridor
    /// `cw` wide and `len` long (0: straight through the wall), out of the side with the most rock beyond it (with a
    /// little chance). The room's piece and the way into it: the door out of `from`.
    fn run(&mut self, from: usize, kind: &'static str, t: Template, sizes: &[(usize, usize)], (cw, len): (usize, usize)) -> Option<(usize, (usize, usize))> {
        if !self.g.pieces[from].open {
            return None;
        }
        let mut sides: Vec<(usize, Side)> = Side::ALL.into_iter().map(|s| (self.room_out(from, s) + self.rng.below(12) as usize, s)).collect();
        sides.sort_by_key(|s| std::cmp::Reverse(s.0));
        let f = self.g.pieces[from];
        for &(a, d) in sizes {
            for &(_, side) in &sides {
                let wall = if matches!(side, Side::N | Side::S) { f.w } else { f.h } as isize;
                for along in [0, wall / 3, -(wall / 3)] {
                    if len == 0 {
                        if let Some(&r) = self.g.deck(&mut self.p, from, side, kind, t, a, d, along, false).first() {
                            return self.g.pieces[r].door.map(|q| (r, q));
                        }
                        continue;
                    }
                    let Some(&c) = self.g.deck(&mut self.p, from, side, "", Template::Corridor, cw, len, along, false).first() else { continue };
                    if let Some(&r) = self.g.deck(&mut self.p, c, side, kind, t, a, d, 0, false).first() {
                        self.g.pieces[c].open = false;
                        return self.g.pieces[c].door.map(|q| (r, q));
                    }
                    self.g.undo_last(&mut self.p);
                }
            }
        }
        None
    }

    /// Room `kind` off the first of `froms` that has room for it.
    fn off(&mut self, froms: &[usize], kind: &'static str, sizes: &[(usize, usize)], way: (usize, usize)) -> Option<(usize, (usize, usize))> {
        froms.iter().find_map(|&f| self.run(f, kind, Template::Rect, sizes, way))
    }

    fn room(&self, i: usize) -> i16 {
        self.g.pieces[i].room
    }

    fn close(&mut self, i: usize) {
        self.g.pieces[i].open = false;
    }
}

fn pair((a, b): (usize, usize)) -> (usize, usize) {
    (a.min(b), a.max(b))
}

/// One go at a level: how many of its promises it keeps (`WHOLE`: all), and the level.
#[allow(clippy::too_many_arguments)]
fn draw(nx: usize, ny: usize, arrive: usize, depth: usize, last: bool, theme: &Theme, act: &Act, rng: &mut Pcg32) -> (usize, Plan) {
    let mut p = Plan::new(nx, ny, arrive, false);
    let passage = p.room(theme.passage, 0.0);
    let Some((g, core)) = first_room(&mut p, passage, act.first, Template::Rect, (5, 5), None, 0) else { return (0, crate::under::grow::fallback(p, last)) };
    let mut w = Draw { p, g, ny, cw: theme.corridor, rng };
    w.g.axis = None;
    w.g.cap = ROOMS_GROWING;
    let cw = w.cw;
    let mut score = 0;
    let mut wants: Vec<((usize, usize), i16)> = Vec::new();
    let mut pillared = Vec::new();
    let mut boss = None;
    let mut end = None;

    // The main route first, while there is rock for it: hub, the lock, the great hall, the way on.
    let t = [Template::Octagon, Template::Rect, Template::Cross][w.rng.below(3) as usize];
    let len = w.pick(3, 6);
    let hub = w.run(core, act.hub, t, &[(9, 9), (7, 7), (5, 5)], (cw, len));
    if let (Some((h, _)), 0) = (hub, depth) {
        // (The landing's one way on, behind a grate.)
        let c = w.g.pieces[h - 1];
        grate(&mut w.p, &c);
        w.close(core);
    }
    let h = hub.map_or(core, |q| q.0);
    score += hub.is_some() as usize;
    let (a, dp, len) = (7 + 2 * w.rng.below(2) as usize, w.pick(10, 13), w.pick(3, 5));
    let great = w.run(h, act.great, Template::Rect, &[(a, dp), (7, 9), (6, 7)], (cw, len));
    if let Some((r, gate)) = great {
        score += 1;
        pillared.push((w.room(r), 1));
        if last {
            // The climax: up a broad approach off the great hall, whose door is the lock.
            let others: Vec<(usize, bool)> = w.g.pieces.iter().enumerate().map(|(i, f)| (i, f.open)).collect();
            others.iter().filter(|q| q.0 != r).for_each(|q| w.g.pieces[q.0].open = false);
            let area = if nx * ny >= 2800 { 1.3 } else { 1.0 };
            boss = boss_off(&mut w, r, area);
            others.iter().for_each(|q| w.g.pieces[q.0].open = q.1);
            score += boss.is_some() as usize;
        } else {
            let len = w.pick(2, 5);
            let e = w.run(r, act.end, Template::Rect, &[(5, 5), (5, 4), (4, 4)], (cw, len));
            if let Some((e, _)) = e {
                w.close(e);
                end = Some(w.room(e));
                score += 1;
            }
        }

        // The key: at the end of the first wing, two rooms off the hub or more.
        let kinds = act.side;
        let k0 = w.rng.below(kinds.len() as u32) as usize;
        let kind = |i: usize| kinds[(k0 + i) % kinds.len()];
        let small = [(5, 5), (5, 4), (4, 4)];
        let from = if depth == 0 { vec![h] } else { vec![h, core] };
        let len = w.pick(2, 5);
        let one = w.off(&from, kind(0), &small, (1, len));
        let two = one.and_then(|(o, _)| w.off(&[o], kind(1), &small, (1, 3)).or_else(|| w.off(&[o], kind(1), &small, (1, 0))));
        let key = two.and_then(|(t, _)| w.off(&[t], act.key, &[(4, 4), (4, 3), (3, 3)], (1, 2)).or_else(|| w.off(&[t], act.key, &[(4, 3), (3, 3)], (1, 0))));
        if let Some((k, _)) = key {
            w.close(k);
            wants.push((pair(gate), w.room(k)));
            score += 1;
        }
        // The second wing, and the way round between the two.
        let len = w.pick(2, 5);
        let wing = w.off(&from, kind(2), &small, (1, len));
        let far = wing.and_then(|(o, _)| w.off(&[o], kind(3), &small, (1, 3)).or_else(|| w.off(&[o], kind(3), &small, (1, 0))));
        if let (Some((t, _)), Some((o, _))) = (two, far.or(wing)) {
            w.p.shortcuts.push((w.room(t), w.room(o)));
            score += 1;
        }
        // The vault, hidden off the great hall; the middle level's is locked too, its key in the second wing.
        if let Some((v, d)) = w.off(&[r], act.vault, &[(4, 4), (4, 3), (3, 3)], (1, 0)) {
            w.close(v);
            score += 1;
            let mut locked = false;
            if depth == 1
                && let Some((o, _)) = far.or(wing)
                && let Some((k2, _)) = w.off(&[o], act.key2, &[(3, 3)], (1, 2)).or_else(|| w.off(&[o], act.key2, &[(3, 3)], (1, 0)))
            {
                w.close(k2);
                wants.push((pair(d), w.room(k2)));
                locked = true;
            }
            if !locked {
                w.p.secret.insert(pair(d));
            }
        }
        if last {
            // (The foot of the hidden stair: past the lock, so it is found on the way out.)
            if let Some((s, d)) = w.off(&[r], HIDDEN, &[(3, 3)], (1, 0)).or_else(|| w.off(&[r], HIDDEN, &[(3, 3)], (1, 2))) {
                w.close(s);
                w.p.secret.insert(pair(d));
                let f = w.g.pieces[s];
                w.p.taken[(f.y + 1) * nx + f.x + 1] = true;
                score += 1;
            }
        } else {
            score += 1;
        }
        if act.cells {
            let near: Vec<usize> = one.iter().chain(&wing).map(|q| q.0).chain([h]).collect();
            let len = w.pick(5, 8);
            let rows = cell_block(&mut w.p, &mut w.g, &near, (ROW, 1, len), (CELL, 2, 2), w.rng);
            rows.into_iter().for_each(|i| w.close(i));
        }
        w.close(r);
    }

    // The rest of the household, off either side of the lock.
    let mut specs: Vec<Spec> = act.side.iter().flat_map(|&kind| [((3, 5), (3, 5)), ((4, 7), (4, 6))].map(|(across, deep)| Spec { kind, t: Template::Rect, across, deep })).collect();
    specs.push(Spec { kind: "", t: Template::Corridor, across: (1, 1), deep: (3, 6) });
    let have = crate::under::grow::rooms(&w.p, passage);
    let want = theme.rooms.0 + w.rng.below(theme.rooms.1) as usize;
    w.g.spread = true;
    w.g.grow(&mut w.p, &specs, want.saturating_sub(have), false, w.rng);
    if last && boss.is_none() {
        w.g.cap = ROOMS_MAX;
        boss = boss_room(&mut w.p, &mut w.g, ny, 1.0, w.rng);
    }

    let mut p = w.p;
    let mut pools = Vec::new();
    if theme.key == "castle_sunken" {
        // (Its halls under water, a wading ledge round them; the side rooms puddled.)
        for r in 0..p.rooms.len() as i16 {
            match p.rooms[r as usize].kind {
                "flooded hall" | "cistern" => pools.push((r, (-1.0, 0.1), true)),
                "overflow chamber" | "sunken chapel" | "drowned barracks" | "ritual pool" => pools.push((r, (0.45, 2.0), false)),
                _ => {}
            }
        }
    }
    // (The way down goes where the main route ends.)
    finish(&mut p, ny, passage, 1, last, boss, &[], &pillared);
    if let (Some(e), Some(was)) = (end, p.down) {
        p.taken[was] = false;
        let sq: Vec<usize> = (0..nx * ny).filter(|&k| p.cells[k] == e).collect();
        let at = |k: usize| p.doors.iter().any(|&(a, b)| a == k || b == k);
        let mid = |k: usize| sq.iter().map(|&q| (q % nx).abs_diff(k % nx) + (q / nx).abs_diff(k / nx)).sum::<usize>();
        let k = sq.iter().copied().filter(|&k| !at(k)).min_by_key(|&k| (mid(k), k)).unwrap_or(sq[0]);
        p.down = Some(k);
        p.taken[k] = true;
    }
    for (r, bands, ledge) in pools {
        flood_room(&mut p, ny, r, bands, ledge);
    }
    // Each lock truly parts the way in from what lies beyond it (corridors that met make a way round).
    wants.retain(|&(d, room)| {
        let seen = reach(&p, ny, p.up, &|q| q == d);
        let far = seen[d.0] != seen[d.1];
        far && (0..nx * ny).all(|k| p.cells[k] != room || seen[k])
    });
    score += (!wants.is_empty() && (depth != 1 || last || wants.len() == 2)) as usize;
    p.wants = wants;
    p.planned = true;
    (score, p)
}

/// The climax off the great hall `r`: an approach three squares wide, then the chamber.
fn boss_off(w: &mut Draw, r: usize, area: f64) -> Option<i16> {
    let size = crate::under::grow::boss_size(area, w.rng)?;
    let sizes: Vec<(Template, (usize, usize))> = crate::under::grow::boss_sizes(size).into_iter().map(|(t, a, d)| (t, (a, d))).collect();
    let len = w.pick(3, 5);
    for (t, s) in sizes {
        for len in [len, 2] {
            if let Some((b, _)) = w.run(r, BOSS, t, &[s], (3, len)) {
                w.close(b);
                return Some(w.room(b));
            }
        }
    }
    None
}
