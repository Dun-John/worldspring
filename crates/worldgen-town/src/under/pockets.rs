//! Sewer pockets: places in the rock between a city's sewer runs (a thieves' den behind a hidden door, a rat nest
//! broken through the wall, an old-city ruin, a forgotten crypt…), after the side rooms and hidden ways of RPG sewers.
//! About two sections in five roll one (`pocket_of`, a hash of the section alone: the section's own draws don't
//! move); `place` lays it out once the tunnels are settled, in a block of rock between the runs (well clear of them
//! and of the section's edge), inside that block's own outline: four to ten rooms off a corridor down its length, or
//! a natural pocket's chambers grown like a cave's, with a second way in on a big one. Three in five of those that can
//! lead down: a threshold deep in the pocket, whose stairs go down to a deep site (`y:<layout>:<sx>:<sy>`). A fitting
//! building in the section (a thieves' guild over a thieves' den) makes its pocket likelier, and its cellar's ladder
//! comes down into the pocket instead of the tunnel. Only `sewer_site` calls this: world, continent and layout
//! generation never do.

use crate::World;
use crate::core::rng::{Pcg32, hash3, unit};
use crate::interior::{Item, Link};
use crate::t0::T0;
use crate::town::{self, Layout};
use crate::core::hash::FastSet;
use crate::under::grow::{Grower, RESERVE, Side, Spec, Template};
use crate::under::*;
use crate::world::PocketEdit;
use serde_json::{Value, json};

/// How a pocket opens on the tunnel.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum PocketDoor {
    /// A door hidden in the wall, found at this Perception DC.
    Secret(u8),
    /// The wall broken through: an open gap, rubble spilled.
    Breach,
    /// A plain door.
    Plain,
}

/// A kind of pocket: its rooms (kind, template, size: `S`mall, `M`edium, `L`arge; the first its main room, the rest
/// taken in turn and again), the corridor they hang off (None: a natural pocket, chambers grown like a cave's), how
/// many rooms on a block big enough, its door, the themes a deep one goes down into, the buildings whose presence in
/// the section makes it likelier (`town::catalog` keys; "graveyard" also a cemetery park), and its weight.
pub struct PocketKind {
    pub key: &'static str,
    pub name: &'static str,
    pub(crate) rooms: &'static [(&'static str, Template, usize)],
    pub hall: Option<&'static str>,
    pub count: (usize, usize),
    pub door: PocketDoor,
    pub deep: &'static [&'static str],
    pub surface: &'static [&'static str],
    pub weight: u32,
}

use Template::{Apse, Octagon, Rect, Round};
/// Room sizes, in tenths of the pocket's room side (`place`).
const S: usize = 6;
const M: usize = 10;
const L: usize = 13;

/// The pocket catalogue.
pub const POCKETS: &[PocketKind] = &[
    PocketKind { key: "thieves_den", name: "thieves' den", rooms: &[("common room", Rect, L), ("fence's counter", Rect, S), ("loot store", Rect, M), ("bunk room", Rect, M), ("lookout", Rect, S), ("captain's quarters", Rect, M), ("kitchen", Rect, S), ("escape crawl", Rect, S)], hall: Some("back passage"), count: (5, 9), door: PocketDoor::Secret(15), deep: &["bandit_hideout"], surface: &["thieves_guild", "gambling_den", "black_market"], weight: 4 },
    PocketKind { key: "smugglers_cache", name: "smugglers' cache", rooms: &[("smugglers' cache", Rect, L), ("culvert landing", Rect, M), ("contraband store", Rect, M), ("counting room", Rect, S), ("cistern dock", Rect, L), ("bunk room", Rect, M), ("contraband store", Rect, S)], hall: Some("smugglers' run"), count: (4, 8), door: PocketDoor::Secret(13), deep: &["flooded_vault"], surface: &["smugglers_den", "warehouse", "pawnbroker"], weight: 4 },
    PocketKind { key: "cult_shrine", name: "cult shrine", rooms: &[("shrine", Octagon, L), ("vestibule", Rect, S), ("robing room", Rect, M), ("ritual chamber", Round, M), ("cultists' cells", Rect, S), ("ossuary", Apse, M), ("cultists' cells", Rect, S), ("summoning circle", Round, M)], hall: Some("processional way"), count: (4, 8), door: PocketDoor::Secret(15), deep: &["cult_sanctum"], surface: &["temple"], weight: 3 },
    PocketKind { key: "rat_nest", name: "rat nest", rooms: &[("rat warren", Round, L), ("gnawed burrow", Rect, M), ("bone midden", Rect, M), ("rat warren", Rect, M), ("gnawed burrow", Rect, M), ("rat-king's nest", Rect, M)], hall: None, count: (4, 8), door: PocketDoor::Breach, deep: &["goblin_warren"], surface: &[], weight: 4 },
    PocketKind { key: "old_ruin", name: "old-city ruin", rooms: &[("ruined hall", Rect, L), ("collapsed street", Rect, M), ("buried house", Rect, M), ("fallen shrine", Rect, M), ("collapsed street", Rect, M), ("buried house", Rect, M), ("old well", Rect, S)], hall: None, count: (4, 9), door: PocketDoor::Breach, deep: &["dungeon", "temple"], surface: &[], weight: 3 },
    PocketKind { key: "forgotten_crypt", name: "forgotten crypt", rooms: &[("burial niches", Rect, L), ("ossuary", Rect, M), ("sealed tomb", Rect, S), ("charnel pit", Round, M), ("bone chapel", Apse, M), ("burial niches", Rect, M), ("embalming room", Rect, S)], hall: Some("crypt passage"), count: (4, 8), door: PocketDoor::Breach, deep: &["crypt", "catacombs"], surface: &["graveyard", "tomb"], weight: 3 },
    PocketKind { key: "hidden_lab", name: "hidden laboratory", rooms: &[("laboratory", Rect, L), ("specimen store", Rect, M), ("study", Rect, S), ("still room", Rect, S), ("library", Rect, M), ("summoning circle", Round, M), ("menagerie", Rect, M)], hall: Some("back passage"), count: (4, 7), door: PocketDoor::Secret(14), deep: &["wizard_lair"], surface: &["alchemist"], weight: 2 },
    PocketKind { key: "squatters_refuge", name: "squatters' refuge", rooms: &[("camp hall", Rect, L), ("sleeping nook", Rect, S), ("cook corner", Rect, S), ("sleeping nook", Rect, S), ("store nook", Rect, S), ("sick bay", Rect, M), ("sleeping nook", Rect, S), ("sleeping nook", Rect, S)], hall: Some("squatters' alley"), count: (5, 10), door: PocketDoor::Plain, deep: &["dungeon", "catacombs"], surface: &[], weight: 3 },
    PocketKind { key: "dung_pit", name: "dung-pit lair", rooms: &[("dung pit", Round, L), ("carrion hollow", Rect, M), ("gnawed burrow", Rect, M), ("bone midden", Rect, M), ("carrion hollow", Rect, M)], hall: None, count: (4, 6), door: PocketDoor::Breach, deep: &["goblin_warren", "beast_den"], surface: &[], weight: 2 },
];

/// The room kind of a deep pocket's threshold (its stairs down) and of the passages dug to pockets.
pub const THRESHOLD: &str = "threshold";
const PASSAGES: [&str; 3] = ["hidden passage", "broken passage", "side passage"];

/// Whether a room of this kind is part of a sewer pocket (its rooms, threshold or passage).
pub fn is_pocket_room(kind: &str) -> bool {
    kind == THRESHOLD || PASSAGES.contains(&kind) || POCKETS.iter().any(|k| k.hall == Some(kind) || k.rooms.iter().any(|r| r.0 == kind))
}

/// The share of sections that roll a pocket (some find no room for it), and of those that can that go deep.
const POCKET_SHARE: f64 = 0.45;
const DEEP_SHARE: f64 = 0.6;
/// A pocket's squares stay this far (Chebyshev) from any other floor, and this far in from the section's edge.
const CLEAR: i32 = 3;
const INSET: usize = 4;

/// A section's pocket, resolved: its kind (`POCKETS` index), whether it leads down to a deep site of `floors` levels
/// themed `theme`, whether its door is hidden, and the seed its shape and props are drawn from. (A hand edit hands
/// one in place of `pocket_of`'s.)
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct PocketChoice {
    pub kind: usize,
    pub deep: bool,
    pub floors: u8,
    pub hidden: bool,
    pub theme: Option<&'static str>,
    pub seed: u64,
}

/// The buildings of `l` in section (`sx`, `sy`) that fit pocket kind `kind` (`POCKETS` index): their ids, and whether
/// a cemetery lies there (for the crypt). A temple only one time in three (the heretic one), by a hash of it.
pub(crate) fn ties(l: &Layout, kind: usize, sx: i64, sy: i64) -> (Vec<usize>, bool) {
    let k = &POCKETS[kind];
    let s = SEWER_SECTION_FT;
    let (x0, y0) = (sx as f64 * s, sy as f64 * s);
    let inside = |c: P| c[0] >= x0 && c[0] < x0 + s && c[1] >= y0 && c[1] < y0 + s;
    let mut out = Vec::new();
    if k.surface.is_empty() {
        return (out, false);
    }
    for b in &l.buildings {
        let Some(f) = b.func else { continue };
        let key = town::catalog::CATALOG[f as usize].key;
        if !k.surface.contains(&key) || !inside(town::geom::centroid(&b.poly)) {
            continue;
        }
        if key == "temple" && crate::core::rng::hash2(l.roof_seed ^ 0x7e3b, b.id as i64, 3) % 3 != 0 {
            continue;
        }
        out.push(b.id as usize);
    }
    let cemetery = k.surface.contains(&"graveyard") && l.parks.iter().any(|p| p.kind == town::ParkKind::Cemetery && !p.pts.is_empty() && inside(town::geom::centroid(&p.pts)));
    (out, cemetery)
}

/// The pocket section (`sx`, `sy`) of layout `l` rolls, if any: a hash of the section alone (its own stream), so the
/// section's tunnels and draws stay as they were.
pub fn pocket_of(world: &World, t0: &T0, l: &Layout, sx: i64, sy: i64) -> Option<PocketChoice> {
    let h = hash3(world.stream("under.pocket"), town::rng_key(t0, l.index as usize), sx, sy);
    if unit(h) >= POCKET_SHARE {
        return None;
    }
    let weights: Vec<u32> = (0..POCKETS.len())
        .map(|i| {
            let (b, cem) = ties(l, i, sx, sy);
            POCKETS[i].weight * if b.is_empty() && !cem { 1 } else { 4 }
        })
        .collect();
    let total: u32 = weights.iter().sum();
    let mut x = (unit(hash3(h, 1, 0, 0x90c4)) * total as f64) as u32;
    let mut kind = POCKETS.len() - 1;
    for (i, &w) in weights.iter().enumerate() {
        if x < w {
            kind = i;
            break;
        }
        x -= w;
    }
    let k = &POCKETS[kind];
    let deep = !k.deep.is_empty() && unit(hash3(h, 2, 0, 0x90c4)) < DEEP_SHARE;
    let theme = (!k.deep.is_empty()).then(|| k.deep[(hash3(h, 3, 0, 0x90c4) % k.deep.len() as u64) as usize]);
    Some(PocketChoice { kind, deep, floors: 2 + (hash3(h, 4, 0, 0x90c4) % 3) as u8, hidden: matches!(k.door, PocketDoor::Secret(_)), theme, seed: hash3(h, 5, 0, 0x90c4) })
}

/// Section (`sx`, `sy`) of layout `l`'s pocket as the world has it: the roll (`pocket_of`) with the hand edit
/// (`Edits.pockets`, key `w:<layout>:<sx>:<sy>`) laid over it. Kind "none" is no pocket; a kind on a section that
/// rolled none (or another kind) is that kind with its defaults; "auto" or a kind not in the catalogue keeps the
/// roll; `deep`, `floors`, `hidden`, `theme` replace the choice's own (`deep` only on kinds that have deep themes);
/// `seed` rerolls the pocket's draws. Nothing else reads the roll: every sewer interior and `y:` site goes through
/// here. (Whether it found room is the section's: `place` may still return None.)
pub fn choice_for(world: &World, t0: &T0, l: &Layout, sx: i64, sy: i64) -> Option<PocketChoice> {
    let rolled = pocket_of(world, t0, l, sx, sy);
    let Some(e) = world
        .file
        .edits
        .pockets
        .get(&format!("w:{}:{sx}:{sy}", l.index))
    else {
        return rolled;
    };
    choice_with(world, t0, l, sx, sy, e)
}

/// The section's pocket as edit `e` would make it (`choice_for`, for an edit not yet saved).
pub fn choice_with(
    world: &World,
    t0: &T0,
    l: &Layout,
    sx: i64,
    sy: i64,
    e: &PocketEdit,
) -> Option<PocketChoice> {
    edited(
        pocket_of(world, t0, l, sx, sy),
        e,
        hash3(
            world.stream("under.pocket"),
            town::rng_key(t0, l.index as usize),
            sx,
            sy ^ 0x4ed1,
        ),
    )
}

/// `rolled` with edit `e` laid over it (`choice_for`); `salt` seeds a kind set where none rolled.
pub fn edited(rolled: Option<PocketChoice>, e: &PocketEdit, salt: u64) -> Option<PocketChoice> {
    let mut c = match e.kind.as_str() {
        "none" => return None,
        key => match POCKETS.iter().position(|k| k.key == key) {
            Some(kind) if rolled.is_none_or(|r| r.kind != kind) => {
                let k = &POCKETS[kind];
                PocketChoice {
                    kind,
                    deep: false,
                    floors: 2,
                    hidden: matches!(k.door, PocketDoor::Secret(_)),
                    theme: k.deep.first().copied(),
                    seed: hash3(salt, 1, 0, 0x90c4),
                }
            }
            _ => rolled?,
        },
    };
    let k = &POCKETS[c.kind];
    if let Some(t) = e
        .theme
        .as_deref()
        .and_then(|t| crate::under::THEMES.iter().find(|x| x.key == t))
    {
        c.theme = Some(t.key);
    }
    if let Some(d) = e.deep {
        c.deep = d && !k.deep.is_empty();
    }
    if c.deep && c.theme.is_none() {
        c.theme = k.deep.first().copied();
    }
    if let Some(f) = e.floors {
        c.floors = f.clamp(2, 4);
    }
    if let Some(h) = e.hidden {
        c.hidden = h;
    }
    if let Some(s) = e.seed {
        c.seed = hash3(c.seed, s as i64, 0, 0x5eed);
    }
    Some(c)
}

/// The note on a hidden pocket door's tell-tale (static: an item's hazard).
fn secret_note(dc: u8) -> &'static str {
    match dc {
        13 => "hidden door: DC 13 Perception to find",
        14 => "hidden door: DC 14 Perception to find",
        _ => "hidden door: DC 15 Perception to find",
    }
}

/// The most of a block (squares a side) a pocket is laid out in, the share of it its rooms aim to fill, and the
/// fewest squares a block may have for one.
const SPAN: usize = 48;
const FILL: f64 = 0.45;
const MIN_BLOCK: usize = 110;
/// A pocket with this many squares of floor gets a second way in, where one can be dug to another stretch of tunnel
/// this far (Chebyshev) from the first.
const TWO_WAYS: usize = 450;
const APART: usize = 16;

/// Put pocket `c` in the rock of sewer level `p` (its tunnels settled, nothing furnished, no way down yet): in a block
/// of rock between the runs (squares `CLEAR` from all floor, `INSET` in from the edge, on dry ground: `wet`), the
/// biggest first, its rooms laid out inside the block's own outline (rooms off a corridor down its length, or a
/// natural pocket's chambers grown like a cave's), a passage dug to the nearest `tunnel` with the pocket's door where it
/// meets it, a second to another stretch of tunnel on a big one, and a deep pocket's threshold (stairs down, linked
/// `to`) in its farthest room from the way in. The pocket's main room, or None (nothing changed) where none fits.
#[allow(clippy::too_many_arguments)]
pub(crate) fn place(p: &mut Plan, nx: usize, ny: usize, c: &PocketChoice, tunnel: i16, wet: &mut dyn FnMut(usize) -> bool, to: String) -> Option<i16> {
    let n = nx * ny;
    // How far each square lies from floor (Chebyshev), up to CLEAR.
    let mut d = vec![i32::MAX; n];
    let mut q = std::collections::VecDeque::new();
    for s in 0..n {
        if p.cells[s] >= 0 {
            d[s] = 0;
            q.push_back(s);
        }
    }
    while let Some(s) = q.pop_front() {
        if d[s] >= CLEAR {
            continue;
        }
        for m in around8(s, nx, ny) {
            if d[m] == i32::MAX {
                d[m] = d[s] + 1;
                q.push_back(m);
            }
        }
    }
    let ok: Vec<bool> = (0..n).map(|s| d[s] >= CLEAR && s % nx >= INSET && s / nx >= INSET && s % nx + INSET < nx && s / nx + INSET < ny).collect();
    // The blocks: connected stretches of such rock, biggest first (ties by the pocket's seed).
    let mut blocks = components(&ok, nx, ny);
    blocks.retain(|b| b.len() >= MIN_BLOCK);
    blocks.sort_by_key(|b| (std::cmp::Reverse(b.len()), hash3(c.seed, b[0] as i64, 0, 0xb10c)));
    let mut rng = Pcg32::new(c.seed, 95);
    for block in blocks.iter().take(3) {
        // (A big block: the part of it within SPAN of its middle.)
        let (cx, cy) = block.iter().fold((0, 0), |a, &s| (a.0 + s % nx, a.1 + s / nx));
        let (cx, cy) = (cx / block.len(), cy / block.len());
        let half = SPAN / 2;
        let mut m = vec![false; n];
        for &s in block {
            m[s] = (s % nx).abs_diff(cx) < half && (s / nx).abs_diff(cy) < half;
        }
        // Off the water (tested every third square, for the three by three round it), then its biggest part.
        let probes: Vec<usize> = block.iter().copied().filter(|&s| m[s] && s % nx % 3 == 1 && s / nx % 3 == 1).collect();
        for s in probes {
            if wet(s) {
                for j in s / nx - 1..=s / nx + 1 {
                    for i in s % nx - 1..=s % nx + 1 {
                        m[j * nx + i] = false;
                    }
                }
            }
        }
        let Some(part) = components(&m, nx, ny).into_iter().max_by_key(|b| b.len()) else { continue };
        if part.len() < MIN_BLOCK {
            continue;
        }
        let mut m = vec![false; n];
        for &s in &part {
            m[s] = true;
        }
        if let Some(main) = lay_out(p, nx, ny, c, &m, part.len(), tunnel, &to, &mut rng) {
            return Some(main);
        }
    }
    None
}

/// The eight squares round square `k` (those on the grid).
fn around8(k: usize, nx: usize, ny: usize) -> impl Iterator<Item = usize> {
    let (i, j) = ((k % nx) as isize, (k / nx) as isize);
    [(-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)].into_iter().filter_map(move |(di, dj)| {
        let (a, b) = (i + di, j + dj);
        (a >= 0 && b >= 0 && a < nx as isize && b < ny as isize).then(|| b as usize * nx + a as usize)
    })
}

/// The 4-connected stretches of `ok` squares, each in order from its first square.
fn components(ok: &[bool], nx: usize, ny: usize) -> Vec<Vec<usize>> {
    let mut seen = vec![false; ok.len()];
    let mut out = Vec::new();
    for s in 0..ok.len() {
        if !ok[s] || seen[s] {
            continue;
        }
        seen[s] = true;
        let mut part = vec![s];
        let mut i = 0;
        while i < part.len() {
            for m in neighbours(part[i], nx, ny) {
                if ok[m] && !seen[m] {
                    seen[m] = true;
                    part.push(m);
                }
            }
            i += 1;
        }
        out.push(part);
    }
    out
}

/// Pocket `c` laid out in block `m` (`area` squares) with its ways in and threshold (`place`); None, the plan as it
/// was, where it doesn't fit.
#[allow(clippy::too_many_arguments)]
fn lay_out(p: &mut Plan, nx: usize, ny: usize, c: &PocketChoice, m: &[bool], area: usize, tunnel: i16, to: &str, rng: &mut Pcg32) -> Option<i16> {
    let k = &POCKETS[c.kind];
    let n = nx * ny;
    let saved = (p.cells.clone(), p.rooms.len(), p.doors.clone(), p.gaps.clone());
    let undo = |p: &mut Plan, saved: &(Vec<i16>, usize, FastSet<(usize, usize)>, FastSet<(usize, usize)>)| {
        p.cells.clone_from(&saved.0);
        p.rooms.truncate(saved.1);
        p.doors.clone_from(&saved.2);
        p.gaps.clone_from(&saved.3);
    };
    let first = p.rooms.len() as i16;
    // How many rooms (fewer on a small block), and their side: enough to fill FILL of the block between them.
    let want = k.count.0 + rng.below((k.count.1 - k.count.0 + 1) as u32) as usize;
    let rooms = want.min(area / 40).max(3);
    let side = crate::core::sqrt(FILL * area as f64 / (rooms as f64 + 1.0)).clamp(4.0, 9.0);
    let mut g = Grower::new(nx, ny, -1, None);
    let main = match k.hall {
        Some(hall) => {
            // (Rock outside the block kept from the rooms while they grow.)
            fence(p, m, true);
            let laid = halls(p, nx, ny, &mut g, k, hall, m, rooms, side, rng);
            fence(p, m, false);
            laid
        }
        None => chambers(p, nx, ny, k, m, rooms, rng),
    };
    let Some(main) = main else {
        undo(p, &saved);
        return None;
    };
    let made = p.rooms.len() as i16;
    if made - first < 3 {
        undo(p, &saved);
        return None;
    }
    // The way in: a passage from the nearest room to the nearest tunnel.
    let pass_kind = if c.hidden {
        PASSAGES[0]
    } else if k.door == PocketDoor::Breach {
        PASSAGES[1]
    } else {
        PASSAGES[2]
    };
    let pass = p.room(pass_kind, 0.0);
    let Some(way) = join(p, nx, ny, &|r| r >= first && r < made, &|_| true, tunnel, pass) else {
        undo(p, &saved);
        return None;
    };
    let inside = |p: &Plan, d: (usize, usize)| if p.cells[d.0] == pass { d.1 } else { d.0 };
    let entry = inside(p, way[0]);
    let dist = p.distances(entry, ny, None);
    let pocket_sq = |p: &Plan, s: usize| p.cells[s] >= first && p.cells[s] < made;
    let far_d = (0..n).filter(|&s| pocket_sq(p, s)).map(|s| dist[s]).max().unwrap_or(0);
    let mut ways = vec![(way, pass)];
    // A second way in on a big pocket: from its far half to another stretch of tunnel.
    let floor = (0..n).filter(|&s| pocket_sq(p, s)).count();
    if floor >= TWO_WAYS {
        let mut far_room = vec![false; p.rooms.len()];
        for s in (0..n).filter(|&s| pocket_sq(p, s) && 2 * dist[s] >= far_d) {
            far_room[p.cells[s] as usize] = true;
        }
        // (The spine's far end counts, but not the spine as a whole: it runs back to the way in.)
        if k.hall.is_some() {
            far_room[first as usize] = false;
        }
        let t = if p.cells[way[1].0] == tunnel { way[1].0 } else { way[1].1 };
        let apart = move |s: usize| (s % nx).abs_diff(t % nx).max((s / nx).abs_diff(t / nx)) >= APART;
        let before = (p.cells.clone(), p.doors.clone());
        let pass2 = p.room(pass_kind, 0.0);
        match join(p, nx, ny, &|r| r >= first && r < made && far_room[r as usize], &apart, tunnel, pass2) {
            Some(w) => ways.push((w, pass2)),
            None => {
                (p.cells, p.doors) = before;
                p.rooms.pop();
            }
        }
    }
    for &(way, pass) in &ways {
        let outer = way[1];
        let inner = if p.cells[outer.0] == tunnel { outer.1 } else { outer.0 };
        if c.hidden {
            p.secret.insert(outer);
            let dc = if let PocketDoor::Secret(dc) = k.door { dc } else { 15 };
            p.place(Item::new("cobweb", "draught through a crack in the wall", inner % nx, inner / nx, 1, 1, 0, false, 0.5, Some(secret_note(dc))), Some(pass), ny);
        } else if k.door == PocketDoor::Breach {
            // Broken through: open gaps (the way in and into the pocket), rubble spilled in the passage.
            for &(a, b) in &way {
                p.gaps.insert((a, b));
            }
            let mut gr = Ground::of_plan(p);
            for s in 0..n {
                gr.free[s] &= p.cells[s] == pass;
            }
            let (i, j) = (inner % nx, inner / nx);
            let spill = rubble_slope(&gr, i.saturating_sub(1), j.saturating_sub(1), 3, 3);
            p.put_all(spill);
        }
    }
    if c.deep {
        // The threshold, deep in the pocket: a room off its farthest room from the way in (else that room itself),
        // its stairs down as near its middle as is free and off its doorways.
        let far = (0..n).filter(|&s| pocket_sq(p, s) && (k.hall.is_none() || p.cells[s] != first)).max_by_key(|&s| (dist[s], std::cmp::Reverse(s))).map(|s| p.cells[s]);
        let mut room = None;
        if let Some(far) = far
            && k.hall.is_some()
        {
            fence(p, m, true);
            let open: Vec<bool> = g.pieces.iter().map(|f| f.open).collect();
            let near: Vec<usize> = (0..g.pieces.len()).filter(|&i| g.pieces[i].room == far).collect();
            for (i, f) in g.pieces.iter_mut().enumerate() {
                f.open = near.contains(&i);
            }
            for (a, dp) in [(6, 6), (5, 5), (4, 4)] {
                if let Some(r) = g.attach(p, &near, THRESHOLD, if rng.next_f64() < 0.4 { Apse } else { Rect }, (a, dp), 0, rng) {
                    room = Some(g.pieces[r].room);
                    break;
                }
            }
            for (f, o) in g.pieces.iter_mut().zip(open) {
                f.open = o;
            }
            fence(p, m, false);
        }
        let room = room.or_else(|| {
            let far = far?;
            p.rooms[far as usize].kind = THRESHOLD;
            Some(far)
        });
        if let Some(room) = room {
            let sq: Vec<usize> = (0..n).filter(|&s| p.cells[s] == room).collect();
            let (sx, sy) = sq.iter().fold((0, 0), |a, &s| (a.0 + s % nx, a.1 + s / nx));
            let (cx, cy) = (2 * sx / sq.len().max(1) + 1, 2 * sy / sq.len().max(1) + 1);
            let doorway = |s: usize| p.doors.iter().any(|&(a, b)| a == s || b == s);
            let spot = sq.iter().copied().filter(|&s| !p.taken[s] && !doorway(s)).min_by_key(|&s| ((2 * (s % nx) + 1).abs_diff(cx).pow(2) + (2 * (s / nx) + 1).abs_diff(cy).pow(2), s));
            if let Some(s) = spot {
                p.put(Item::new("link_down", "stairs down into the depths", s % nx, s / nx, 1, 1, 0, false, 0.0, None));
                p.links.push(Link { x: (s % nx) as u16, y: (s / nx) as u16, to: to.to_string(), id: String::new(), far: None });
            }
        }
    }
    p.pocket = Some((first, c.seed));
    Some(main)
}

/// Mark the rock outside block `m` kept (`RESERVE`: no room grows there), or make it rock again.
fn fence(p: &mut Plan, m: &[bool], on: bool) {
    for (s, cell) in p.cells.iter_mut().enumerate() {
        if on && *cell == -1 && !m[s] {
            *cell = RESERVE;
        } else if !on && *cell == RESERVE {
            *cell = -1;
        }
    }
}

/// A built pocket's rooms in block `m` (its outside fenced off): a corridor (`hall`) down the block's length where
/// one fits, the main room at one end of it, the rest (`rooms` in all, about `side` squares a side) off both its
/// walls in turn, then off each other where more fit. The main room.
#[allow(clippy::too_many_arguments)]
fn halls(p: &mut Plan, nx: usize, ny: usize, g: &mut Grower, k: &PocketKind, hall: &'static str, m: &[bool], rooms: usize, side: f64, rng: &mut Pcg32) -> Option<i16> {
    let size = |scale: usize, rng: &mut Pcg32| {
        let s = side * scale as f64 / 10.0;
        let a = (s as usize).max(3) + rng.below(2) as usize;
        let d = (s as usize).max(3) + rng.below(3) as usize;
        (a, d)
    };
    let list = |i: usize| if i == 0 { k.rooms[0] } else { k.rooms[1 + (i - 1) % (k.rooms.len() - 1)] };
    // A room off piece `from`'s side `sd`, `along` off its middle: sizes shrunk till it fits, round ones squared off.
    let try_deck = |p: &mut Plan, g: &mut Grower, from: usize, sd: Side, along: isize, (name, t, _): (&'static str, Template, usize), (a, d): (usize, usize), least: usize| -> Option<usize> {
        for (a, d) in [(a, d), (a, d.saturating_sub(2)), (a.saturating_sub(2), d), (a.saturating_sub(2), d.saturating_sub(2)), (3, 3)] {
            if a < least || d < least {
                continue;
            }
            for t in if t == Rect { [Rect, Rect] } else { [t, Rect] } {
                if let Some(&r) = g.deck(p, from, sd, name, t, a, d, along, false).first() {
                    return Some(r);
                }
            }
        }
        None
    };
    let pass = p.room(hall, 0.0);
    g.passage = pass;
    let cw = if side >= 8.0 { 3 } else { 2 };
    let mut placed = 0;
    let mut main = None;
    if let Some((x, y, w, h)) = spine(m, nx, ny, cw, ((rooms / 2) * 8 + 4).min(36)) {
        let spine = g.seed(p, hall, Template::Corridor, x, y, w, h)?;
        let wide = w > h;
        let len = if wide { w } else { h };
        // The main room across one end.
        let ends = if wide { [Side::E, Side::W] } else { [Side::S, Side::N] };
        let e = rng.below(2) as usize;
        for sd in [ends[e], ends[1 - e]] {
            let sz = size(list(0).2, rng);
            if let Some(r) = try_deck(p, g, spine, sd, 0, list(0), sz, 5) {
                main = Some(g.pieces[r].room);
                placed = 1;
                break;
            }
        }
        // The rest along both walls, the nearer-filled wall first: as wide as shares the corridor's length out
        // between them, as deep as the block lets them (a small room less), so their far ends follow its outline.
        let walls = if wide { [Side::N, Side::S] } else { [Side::W, Side::E] };
        let share = (2 * len / (rooms - placed).max(1)).clamp(4, 10);
        let mut at = [0usize, rng.below(3) as usize];
        let mut done = [false, false];
        while placed < rooms && !(done[0] && done[1]) {
            let wi = if done[0] { 1 } else if done[1] { 0 } else if at[0] <= at[1] { 0 } else { 1 };
            if at[wi] + 3 > len {
                done[wi] = true;
                continue;
            }
            let (name, t, scale) = list(placed);
            let a = (share * scale.min(M) / M + rng.below(2) as usize).clamp(3, len - at[wi]);
            let along = at[wi] as isize - (len as isize - a as isize).div_euclid(2);
            let deepest = match scale { S => 6, M => 10, _ => 12 };
            let mut laid = None;
            'd: for d in (3..=deepest).rev() {
                for t in if t == Rect { [Rect, Rect] } else { [t, Rect] } {
                    if let Some(&r) = g.deck(p, spine, walls[wi], name, t, a, d, along, false).first() {
                        laid = Some(r);
                        break 'd;
                    }
                }
            }
            match laid {
                Some(r) => {
                    let f = g.pieces[r];
                    at[wi] += if wide { f.w } else { f.h };
                    if main.is_none() {
                        main = Some(f.room);
                    }
                    placed += 1;
                }
                None => at[wi] += 1,
            }
        }
    } else {
        // No corridor fits: the main room at the block's deepest square, the rest grown off it.
        let (x, y) = deepest(m, nx, ny)?;
        let (a, d) = size(list(0).2, rng);
        for (w, h) in [(a, d), (a - 1, d - 1), (4, 4), (3, 3)] {
            let (x0, y0) = (x.saturating_sub(w / 2), y.saturating_sub(h / 2));
            if let Some(r) = g.seed(p, list(0).0, list(0).1, x0, y0, w, h).or_else(|| g.seed(p, list(0).0, Rect, x0, y0, w, h)) {
                main = Some(g.pieces[r].room);
                placed = 1;
                break;
            }
        }
    }
    let main = main?;
    // More off the rooms (and short corridors on) where the block has room.
    if placed < rooms {
        let mut specs: Vec<Spec> = (placed..rooms)
            .map(|i| {
                let (name, t, scale) = list(i);
                let s = ((side * scale as f64 / 10.0) as usize).max(3);
                Spec { kind: name, t, across: (3.max(s - 1), s + 1), deep: (3.max(s - 1), s + 2) }
            })
            .collect();
        specs.push(Spec { kind: "", t: Template::Corridor, across: (2, 2), deep: (3, 6) });
        g.grow(p, &specs, rooms - placed, false, rng);
    }
    Some(main)
}

/// A corridor `cw` wide down block `m`'s length (along its longer side): the line with the longest straight run that
/// keeps 3 squares of the block on either side, nearest the block's middle; at most `most` squares, at least 6. Its
/// box.
fn spine(m: &[bool], nx: usize, ny: usize, cw: usize, most: usize) -> Option<(usize, usize, usize, usize)> {
    let sq: Vec<usize> = (0..nx * ny).filter(|&s| m[s]).collect();
    let (x0, x1) = (sq.iter().map(|s| s % nx).min()?, sq.iter().map(|s| s % nx).max()?);
    let (y0, y1) = (sq.iter().map(|s| s / nx).min()?, sq.iter().map(|s| s / nx).max()?);
    let wide = x1 - x0 >= y1 - y0;
    let at = |u: usize, v: usize| if wide { m[v * nx + u] } else { m[u * nx + v] };
    let (u0, u1, v0, v1) = if wide { (x0, x1, y0, y1) } else { (y0, y1, x0, x1) };
    let vc = 2 * sq.iter().map(|&s| if wide { s / nx } else { s % nx }).sum::<usize>() / sq.len();
    let mut best: Option<(usize, usize, usize, usize)> = None;
    for v in v0 + 3..=(v1 + 1).saturating_sub(cw + 3) {
        let mut run = 0;
        for u in u0..=u1 + 1 {
            if u <= u1 && (v - 3..v + cw + 3).all(|t| at(u, t)) {
                run += 1;
                continue;
            }
            let len = run.min(most);
            let off = (2 * v + cw).abs_diff(vc);
            if len >= 6 && best.is_none_or(|b| (len, std::cmp::Reverse(off)) > (b.0, std::cmp::Reverse(b.1))) {
                best = Some((len, off, u - run + (run - len) / 2, v));
            }
            run = 0;
        }
    }
    let (len, _, u, v) = best?;
    Some(if wide { (u, v, len, cw) } else { (v, u, cw, len) })
}

/// Block `m`'s square farthest from its edge (the first such).
fn deepest(m: &[bool], nx: usize, ny: usize) -> Option<(usize, usize)> {
    let n = nx * ny;
    let mut d = vec![-1i32; n];
    let mut q = std::collections::VecDeque::new();
    for s in 0..n {
        if m[s] && neighbours(s, nx, ny).any(|t| !m[t]) {
            d[s] = 0;
            q.push_back(s);
        }
    }
    let mut last = None;
    while let Some(s) = q.pop_front() {
        last = Some(s);
        for t in neighbours(s, nx, ny) {
            if m[t] && d[t] < 0 {
                d[t] = d[s] + 1;
                q.push_back(t);
            }
        }
    }
    last.map(|s| (s % nx, s / nx))
}

/// A natural pocket's chambers in block `m`: open ground grown by cellular steps inside the block's outline (its
/// biggest stretch), split into up to `rooms` chambers about seeds spread over it, open gaps between neighbours. The
/// main (the one nearest its middle).
fn chambers(p: &mut Plan, nx: usize, ny: usize, k: &PocketKind, m: &[bool], rooms: usize, rng: &mut Pcg32) -> Option<i16> {
    let n = nx * ny;
    let sq: Vec<usize> = (0..n).filter(|&s| m[s]).collect();
    let mut open: Vec<bool> = vec![false; n];
    for &s in &sq {
        open[s] = neighbours(s, nx, ny).all(|t| m[t]) && rng.next_f64() < 0.57;
    }
    for _ in 0..4 {
        let next: Vec<bool> = (0..n)
            .map(|s| {
                if !m[s] {
                    return false;
                }
                let c = around8(s, nx, ny).filter(|&t| open[t]).count();
                c >= 5 || (open[s] && c >= 4)
            })
            .collect();
        open = next;
    }
    let part = components(&open, nx, ny).into_iter().max_by_key(|b| b.len())?;
    if part.len() < 60 {
        return None;
    }
    // Seeds spread over it: the square nearest its middle, then each the farthest on foot from those before.
    let (cx, cy) = part.iter().fold((0, 0), |a, &s| (a.0 + s % nx, a.1 + s / nx));
    let (cx, cy) = (cx / part.len(), cy / part.len());
    let first = *part.iter().min_by_key(|&&s| ((s % nx).abs_diff(cx).pow(2) + (s / nx).abs_diff(cy).pow(2), s))?;
    let walk = |from: &[usize], open: &[bool]| {
        let mut d = vec![-1i32; n];
        let mut owner = vec![-1i16; n];
        let mut q = std::collections::VecDeque::new();
        for (i, &s) in from.iter().enumerate() {
            d[s] = 0;
            owner[s] = i as i16;
            q.push_back(s);
        }
        while let Some(s) = q.pop_front() {
            for t in neighbours(s, nx, ny) {
                if open[t] && d[t] < 0 {
                    d[t] = d[s] + 1;
                    owner[t] = owner[s];
                    q.push_back(t);
                }
            }
        }
        (d, owner)
    };
    // (More on a big stretch, up to ten, so no chamber grows huge.)
    let count = rooms.max(part.len() / 160).min(10).min(part.len() / 30).max(1);
    let mut seeds = vec![first];
    while seeds.len() < count {
        let (d, _) = walk(&seeds, &open);
        let Some(&s) = part.iter().max_by_key(|&&s| (d[s], std::cmp::Reverse(s))) else { break };
        if d[s] < 4 {
            break;
        }
        seeds.push(s);
    }
    let (_, owner) = walk(&seeds, &open);
    let base = p.rooms.len() as i16;
    for i in 0..seeds.len() {
        let (name, _, _) = if i == 0 { k.rooms[0] } else { k.rooms[1 + (i - 1) % (k.rooms.len() - 1)] };
        let r = p.room(name, 0.0);
        p.rooms[r as usize].shape = crate::interior::shape::CAVERN;
    }
    for &s in &part {
        p.cells[s] = base + owner[s];
    }
    // A gap between each two chambers that meet, at the middle of where they do.
    let mut meet: std::collections::BTreeMap<(i16, i16), Vec<(usize, usize)>> = std::collections::BTreeMap::new();
    for &s in &part {
        for t in [s + 1, s + nx] {
            if t < n && open[t] && owner[t] != owner[s] {
                let (a, b) = (owner[s].min(owner[t]), owner[s].max(owner[t]));
                meet.entry((a, b)).or_default().push((s, t));
            }
        }
    }
    for pairs in meet.values() {
        let (a, b) = pairs[pairs.len() / 2];
        p.door(a, b);
        p.gaps.insert((a, b));
    }
    Some(base)
}

/// Dig a passage (room `pass`) through the rock from the nearest square of rooms `from` to the nearest square of
/// `tunnel` that is `to` (the shortest way, running straight where it can; never through another room nor onto the
/// ring of rock round the level), with a door at each end. Its doors (into the pocket, onto the tunnel; square pairs,
/// smaller first), or None (nothing dug).
fn join(p: &mut Plan, nx: usize, ny: usize, from: &dyn Fn(i16) -> bool, to: &dyn Fn(usize) -> bool, tunnel: i16, pass: i16) -> Option<[(usize, usize); 2]> {
    let n = nx * ny;
    let mut dist = vec![-1i32; n];
    let mut q = std::collections::VecDeque::new();
    for s in 0..n {
        if p.cells[s] >= 0 && from(p.cells[s]) {
            dist[s] = 0;
            q.push_back(s);
        }
    }
    let inner_ring = |m: usize| (1..nx - 1).contains(&(m % nx)) && (1..ny - 1).contains(&(m / nx));
    let mut goal = None;
    'bfs: while let Some(s) = q.pop_front() {
        for m in neighbours(s, nx, ny) {
            if dist[s] > 0 && p.cells[m] == tunnel && to(m) {
                goal = Some((s, m));
                break 'bfs;
            }
            if dist[m] < 0 && p.cells[m] < 0 && inner_ring(m) {
                dist[m] = dist[s] + 1;
                q.push_back(m);
            }
        }
    }
    let (end, t) = goal?;
    // Back to the pocket, keeping on in the same direction while that is as short.
    let mut cur = end;
    let mut step = end as isize - t as isize;
    let mut path = vec![cur];
    while dist[cur] > 1 {
        let next = neighbours(cur, nx, ny).filter(|&m| dist[m] == dist[cur] - 1).min_by_key(|&m| (m as isize - cur as isize != step, m))?;
        step = next as isize - cur as isize;
        cur = next;
        path.push(cur);
    }
    let into = neighbours(cur, nx, ny).filter(|&m| p.cells[m] >= 0 && from(p.cells[m])).min_by_key(|&m| (m as isize - cur as isize != step, m))?;
    for s in path {
        p.cells[s] = pass;
    }
    let (a, b) = ((cur.min(into), cur.max(into)), (end.min(t), end.max(t)));
    p.door(a.0, a.1);
    p.door(b.0, b.1);
    Some([a, b])
}

/// A square for a cellar's ladder down into pocket room `room`: free, against its wall, nearest its middle.
pub(crate) fn ladder_spot(p: &Plan, nx: usize, ny: usize, room: i16) -> Option<usize> {
    let sq: Vec<usize> = (0..nx * ny).filter(|&s| p.cells[s] == room).collect();
    let (sx, sy) = sq.iter().fold((0, 0), |a, &s| (a.0 + s % nx, a.1 + s / nx));
    let (cx, cy) = (2 * sx / sq.len().max(1), 2 * sy / sq.len().max(1));
    sq.iter().copied().filter(|&s| !p.taken[s] && neighbours(s, nx, ny).any(|m| p.cells[m] < 0)).min_by_key(|&s| ((2 * (s % nx)).abs_diff(cx).pow(2) + (2 * (s / nx)).abs_diff(cy).pow(2), s))
}

/// A deep pocket's rooms renamed after it has been laid out (its theme's planner names them for the theme's own site):
/// a thieves' den's bandit hideout reads as a thieves' guildhall, a rat nest's goblin warren as a ratfolk warren.
/// (pocket kind, from, to); their kits are the originals' (`kit`).
pub const RENAMES: &[(&str, &str, &str)] = &[
    ("thieves_den", "common room", "guild hall"),
    ("thieves_den", "captain's quarters", "guildmaster's quarters"),
    ("thieves_den", "loot store", "fence's vault"),
    ("thieves_den", "hidden entry", "thieves' stair"),
    ("rat_nest", "warren mouth", "ratfolk burrow"),
    ("rat_nest", "wolf pen", "giant rat pen"),
    ("rat_nest", "shaman's hut", "rat-priest's den"),
    ("rat_nest", "nest", "ratfolk nest"),
];

/// A deep pocket's site name, by its kind and theme.
pub fn deep_name(kind: &str, theme: &str) -> &'static str {
    match (kind, theme) {
        ("thieves_den", _) => "Thieves' guildhall",
        ("smugglers_cache", _) => "Smugglers' vault",
        ("cult_shrine", _) => "Cult sanctum",
        ("rat_nest", _) => "Ratfolk warren",
        ("old_ruin", "dungeon") => "Old-city dungeons",
        ("old_ruin", _) => "Sunken temple of the old city",
        ("forgotten_crypt", "catacombs") => "Forgotten catacombs",
        ("forgotten_crypt", _) => "Forgotten crypt",
        ("hidden_lab", _) => "Hidden laboratory's undercroft",
        ("squatters_refuge", "catacombs") => "Catacombs under the refuge",
        ("squatters_refuge", _) => "Forgotten dungeons",
        ("dung_pit", "beast_den") => "Beast den",
        ("dung_pit", _) => "Dung-pit warren",
        _ => "Depths",
    }
}

/// The kind keys a hand edit takes: "auto", "none", then each pocket kind.
pub fn kind_keys() -> Vec<&'static str> {
    ["auto", "none"].into_iter().chain(POCKETS.iter().map(|k| k.key)).collect()
}

pub fn name_of(c: &PocketChoice) -> &'static str {
    POCKETS[c.kind].name
}

/// A section's pocket as the tools and the app give it (id `w:<l>:<sx>:<sy>`): what the roll or the hand edit gives, its
/// rooms and door when `full`, its problems.
pub fn pocket_info(world: &World, t0: &T0, l: usize, sx: i64, sy: i64, id: &str, full: bool) -> Value {
    let lay = town::layout(world, t0, l);
    let choice = choice_for(world, t0, &lay, sx, sy);
    let edit = world.file.edits.pockets.get(id);
    let mut v = json!({ "id": id, "source": if edit.is_some() { "edited" } else { "generated" }, "kind": choice.map_or("none", |c| POCKETS[c.kind].key) });
    let mut problems: Vec<String> = Vec::new();
    if let Some(e) = edit {
        v["edit"] = serde_json::json!(e);
        if e.kind != "none" && e.kind != "auto" && !POCKETS.iter().any(|k| k.key == e.kind) {
            problems.push(format!(
                "kind {}: not a pocket kind (allowed: {})",
                e.kind,
                kind_keys().join(", ")
            ));
        }
        if e.deep == Some(true) && choice.is_some_and(|c| !c.deep) {
            problems.push(format!(
                "deep ignored: {} has no deep site",
                choice.map_or("", |c| POCKETS[c.kind].key)
            ));
        }
        if e.kind == "auto"
            && pocket_of(world, t0, &lay, sx, sy).is_none()
            && choice.is_none()
        {
            problems.push("auto: the roll gave this section no pocket".into());
        }
    }
    let Some(c) = choice else {
        v["problems"] = json!(problems);
        return v;
    };
    let it = sewer_site(world, t0, l, sx, sy);
    let mut rooms = Vec::new();
    let mut door = Value::Null;
    let mut bx: Option<[i64; 4]> = None;
    if let Some(it) = &it {
        for (li, lv) in it
            .levels
            .iter()
            .enumerate()
            .skip(it.levels.len().saturating_sub(1))
        {
            let is = |r: i16| {
                r >= 0
                    && lv
                        .rooms
                        .get(r as usize)
                        .is_some_and(|r| is_pocket_room(r.kind))
            };
            for (ri, r) in lv
                .rooms
                .iter()
                .enumerate()
                .filter(|(_, r)| is_pocket_room(r.kind))
            {
                let at = (0..lv.cells.len())
                    .find(|&k| lv.cells[k] == ri as i16)
                    .map(|k| json!([k % it.nx, k / it.nx]));
                rooms.push(json!({ "room": format!("r:{id}:{li}:{ri}"), "level": li, "kind": r.kind, "squares": r.squares, "at": at }));
            }
            for (k, &c) in lv.cells.iter().enumerate() {
                if is(c) {
                    let (x, y) = ((k % it.nx) as i64, (k / it.nx) as i64);
                    bx = Some(bx.map_or([x, y, x, y], |b: [i64; 4]| [b[0].min(x), b[1].min(y), b[2].max(x), b[3].max(y)]));
                }
            }
            for d in &lv.doors {
                if is(d.rooms[0]) == is(d.rooms[1]) {
                    continue;
                }
                let inside = if is(d.rooms[0]) {
                    d.rooms[0]
                } else {
                    d.rooms[1]
                };
                let (mx, my) = ((d.a[0] + d.b[0]) / 2.0, (d.a[1] + d.b[1]) / 2.0);
                let cand = if (d.a[0] - d.b[0]).abs() < 1e-3 {
                    [(mx - 1.0, my - 0.5), (mx, my - 0.5)]
                } else {
                    [(mx - 0.5, my - 1.0), (mx - 0.5, my)]
                };
                let sq = cand
                    .iter()
                    .map(|&(x, y)| (x.floor() as i64, y.floor() as i64))
                    .find(|&(x, y)| {
                        x >= 0
                            && y >= 0
                            && (x as usize) < it.nx
                            && lv.cells.get(y as usize * it.nx + x as usize) == Some(&inside)
                    });
                door = json!({ "level": li, "kind": d.kind, "square": sq.map(|(x, y)| json!([x, y])) });
            }
        }
    }
    let placed = !rooms.is_empty();
    if !placed {
        problems.push("no room for a pocket here".into());
    }
    v["name"] = json!(name_of(&c));
    v["deep"] = json!(c.deep);
    v["hidden"] = json!(c.hidden);
    if c.deep || !POCKETS[c.kind].deep.is_empty() {
        v["theme"] = json!(c.theme);
    }
    if c.deep {
        v["floors"] = json!(c.floors);
        if placed {
            v["y"] = json!(pocket_id(l, sx, sy));
        }
    }
    v["placed"] = json!(placed);
    if let Some(b) = bx {
        // The pocket's squares as a box in feet on the map (for the app's "Go to pocket").
        let (o, q) = ((sx as f64 * SEWER_SECTION_FT, sy as f64 * SEWER_SECTION_FT), SQUARE_FT);
        v["box"] = json!([o.0 + b[0] as f64 * q, o.1 + b[1] as f64 * q, o.0 + (b[2] + 1) as f64 * q, o.1 + (b[3] + 1) as f64 * q]);
    }
    if full {
        v["rooms"] = json!(rooms);
        v["door"] = door;
    }
    v["problems"] = json!(problems);
    v
}
/// What the app's pocket card shows for section `w:<l>:<sx>:<sy>`: `pocket_info`, plus the options (kinds with their
/// names and whether they can go deep, the deep themes) and `{error}` when the id is no sewer section.
pub fn pocket_info_json(world: &World, t0: &T0, id: &str) -> String {
    let parts: Vec<&str> = id.split(':').collect();
    let ["w", l, sx, sy] = parts.as_slice() else { return json!({ "error": "not a sewer section" }).to_string() };
    let (Ok(l), Ok(sx), Ok(sy)) = (l.parse::<usize>(), sx.parse::<i64>(), sy.parse::<i64>()) else { return json!({ "error": "not a sewer section" }).to_string() };
    if sewer_site(world, t0, l, sx, sy).is_none() {
        return json!({ "error": "no sewers there" }).to_string();
    }
    let mut v = pocket_info(world, t0, l, sx, sy, id, false);
    v["kinds"] = json!(POCKETS.iter().map(|k| json!({ "key": k.key, "name": k.name, "deep": !k.deep.is_empty(), "themes": k.deep })).collect::<Vec<_>>());
    v["themes"] = json!(THEMES.iter().map(|t| t.key).collect::<Vec<_>>());
    v.to_string()
}
