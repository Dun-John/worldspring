//! Sewer pockets: places in the rock between a city's sewer runs (a thieves' den behind a hidden door, a rat nest
//! broken through the wall, an old-city ruin, a forgotten crypt…), after the side rooms and hidden ways of RPG sewers.
//! About two sections in five roll one (`pocket_of`, a hash of the section alone: the section's own draws don't
//! move); `place` lays it out once the tunnels are settled, in a block of rock between the runs (well clear of them
//! and of the section's edge), inside that block's own outline: rooms filling the part of it nearest a tunnel either
//! side of a corridor, or a natural pocket's chambers grown like a cave's (one cave, no walls between them), a short
//! way in and a second on a big one. Where the block has room, though, each kind is laid out room by room by a plan of its
//! own (`plans`), with rock between the rooms; the outline is the fallback. Three in five of those that can lead down: a threshold, its farthest room, whose
//! stairs go down to a deep site (`y:<layout>:<sx>:<sy>`). A fitting
//! building in the section (a thieves' guild over a thieves' den) makes its pocket likelier, and its cellar's ladder
//! comes down into the pocket instead of the tunnel. Only `sewer_site` calls this: world, continent and layout
//! generation never do.

use crate::World;
use crate::core::rng::{Pcg32, hash3, unit};
use crate::interior::{Item, Link};
use crate::t0::T0;
use crate::town::{self, Layout};
use crate::core::hash::FastSet;
use crate::under::grow::Template;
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
    /// The room its stairs down stand in.
    pub stair: &'static str,
    pub surface: &'static [&'static str],
    pub weight: u32,
}

mod plans;

use Template::{Apse, Octagon, Rect, Round};
/// Room sizes, in tenths of the pocket's room side (`place`).
const S: usize = 6;
const M: usize = 10;
const L: usize = 13;

/// The pocket catalogue.
pub const POCKETS: &[PocketKind] = &[
    PocketKind { key: "thieves_den", name: "thieves' den", rooms: &[("common room", Rect, L), ("fence's counter", Rect, S), ("loot store", Rect, M), ("bunk room", Rect, M), ("lookout", Rect, S), ("captain's quarters", Rect, M), ("kitchen", Rect, S), ("escape crawl", Rect, S), ("counting room", Rect, S), ("storeroom", Rect, M)], hall: Some("back passage"), count: (5, 9), door: PocketDoor::Secret(15), deep: &["bandit_hideout"], stair: "guild stair", surface: &["thieves_guild", "gambling_den", "black_market"], weight: 4 },
    PocketKind { key: "smugglers_cache", name: "smugglers' cache", rooms: &[("smugglers' cache", Rect, L), ("culvert landing", Rect, M), ("contraband store", Rect, M), ("counting room", Rect, S), ("cistern dock", Rect, L), ("bunk room", Rect, M), ("storeroom", Rect, S), ("lookout", Rect, S), ("kitchen", Rect, S)], hall: Some("smugglers' run"), count: (4, 8), door: PocketDoor::Secret(13), deep: &["flooded_vault"], stair: "sump stair", surface: &["smugglers_den", "warehouse", "pawnbroker"], weight: 4 },
    PocketKind { key: "cult_shrine", name: "cult shrine", rooms: &[("shrine", Octagon, L), ("vestibule", Rect, S), ("robing room", Rect, M), ("ritual chamber", Round, M), ("cultists' cells", Rect, S), ("ossuary", Apse, M), ("summoning circle", Round, M), ("sacrifice pit", Rect, M), ("vestry", Rect, S)], hall: Some("processional way"), count: (4, 8), door: PocketDoor::Secret(15), deep: &["cult_sanctum"], stair: "unhallowed stair", surface: &["temple"], weight: 3 },
    PocketKind { key: "rat_nest", name: "rat nest", rooms: &[("rat warren", Round, L), ("gnawed burrow", Rect, M), ("bone midden", Rect, M), ("rat-king's nest", Rect, M), ("carrion hollow", Rect, M), ("refuse pit", Rect, M), ("nest chamber", Rect, M), ("gnawing chamber", Rect, M), ("den", Rect, M), ("lair", Rect, M)], hall: None, count: (4, 8), door: PocketDoor::Breach, deep: &["goblin_warren"], stair: "gnawed shaft", surface: &[], weight: 4 },
    PocketKind { key: "old_ruin", name: "old-city ruin", rooms: &[("ruined hall", Rect, L), ("collapsed street", Rect, M), ("buried house", Rect, M), ("fallen shrine", Rect, M), ("old well", Rect, S), ("cave-in", Rect, M), ("broken gatehouse", Rect, M), ("pillared hall", Rect, M), ("tower cellar", Rect, M), ("cellar", Rect, M)], hall: None, count: (4, 9), door: PocketDoor::Breach, deep: &["dungeon", "temple"], stair: "sunken stair", surface: &[], weight: 3 },
    PocketKind { key: "forgotten_crypt", name: "forgotten crypt", rooms: &[("burial niches", Rect, L), ("ossuary", Rect, M), ("sealed tomb", Rect, S), ("charnel pit", Round, M), ("bone chapel", Apse, M), ("embalming room", Rect, S), ("tomb", Rect, S), ("reliquary", Rect, S), ("burial hall", Rect, M)], hall: Some("crypt passage"), count: (4, 8), door: PocketDoor::Breach, deep: &["crypt", "catacombs"], stair: "grave stair", surface: &["graveyard", "tomb"], weight: 3 },
    PocketKind { key: "hidden_lab", name: "hidden laboratory", rooms: &[("laboratory", Rect, L), ("specimen store", Rect, M), ("study", Rect, S), ("still room", Rect, S), ("library", Rect, M), ("summoning circle", Round, M), ("menagerie", Rect, M), ("scrying room", Rect, S)], hall: Some("back passage"), count: (4, 7), door: PocketDoor::Secret(14), deep: &["wizard_lair"], stair: "warded stair", surface: &["alchemist"], weight: 2 },
    PocketKind { key: "squatters_refuge", name: "squatters' refuge", rooms: &[("camp hall", Rect, L), ("sleeping nook", Rect, S), ("cook corner", Rect, S), ("store nook", Rect, S), ("sick bay", Rect, M), ("dormitory", Rect, M), ("cellar", Rect, S), ("well room", Rect, S), ("storeroom", Rect, S), ("lookout", Rect, S)], hall: Some("squatters' alley"), count: (5, 10), door: PocketDoor::Plain, deep: &["dungeon", "catacombs"], stair: "cellar stair", surface: &[], weight: 3 },
    PocketKind { key: "dung_pit", name: "dung-pit lair", rooms: &[("dung pit", Round, L), ("carrion hollow", Rect, M), ("gnawed burrow", Rect, M), ("bone midden", Rect, M), ("lair", Rect, M), ("den", Rect, M), ("nest chamber", Rect, M), ("refuse pit", Rect, M), ("gnawing chamber", Rect, M), ("bat roost", Rect, M)], hall: None, count: (4, 6), door: PocketDoor::Breach, deep: &["goblin_warren", "beast_den"], stair: "lair shaft", surface: &[], weight: 2 },
];

/// A deep pocket's threshold in its plan (its stairs down; a pocket's own name for it: `PocketKind::stair`).
const THRESHOLD: &str = "threshold";
/// The room kinds of the passages dug to pockets.
/// (The last a natural pocket's crawlways, `plans`.)
const PASSAGES: [&str; 4] = ["hidden passage", "broken passage", "side passage", "gnawed run"];

/// Whether a room of this kind is part of a sewer pocket (its rooms, threshold or passage).
pub fn is_pocket_room(kind: &str) -> bool {
    PASSAGES.contains(&kind) || POCKETS.iter().any(|k| k.hall == Some(kind) || k.stair == kind || k.rooms.iter().any(|r| r.0 == kind))
}

/// Whether `kind` is what joins a pocket's rooms rather than one of them.
pub(crate) fn is_passage(kind: &str) -> bool {
    PASSAGES.contains(&kind) || POCKETS.iter().any(|k| k.hall == Some(kind))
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
    // (0.68 cities: none hidden in the rock a quarry took away.)
    let mid = mul(add([sx as f64, sy as f64], [0.5, 0.5]), super::SEWER_SECTION_FT);
    if crate::lod::quarry::of_town(world, t0, l.index as usize).is_some_and(|q| town::geom::dist(q.at, mid) < crate::lod::quarry::REACH_FT) {
        return None;
    }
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

/// The most of a block (squares a side) a pocket is laid out in, the share of it a built pocket's rooms fill, and the
/// fewest squares a block may have for one.
const SPAN: usize = 48;
const FILL: f64 = 0.6;
const MIN_BLOCK: usize = 110;
/// A pocket with this many squares of floor gets a second way in, where one can be dug to another stretch of tunnel
/// this far (Chebyshev) from the first, in at most `SECOND` squares; the first way in is at most `FIRST`.
const TWO_WAYS: usize = 450;
const APART: usize = 16;
const FIRST: i32 = 14;
const SECOND: i32 = 8;
/// The longest a planned pocket's own back way runs.
const CRAWL: i32 = 26;
/// How often a plan is tried on a block before its outline is filled instead.
const TRIES: usize = 8;
/// From this try on, a kind's plan for a tight block (`plans::compose`).
const TIGHT: usize = 6;

/// Put pocket `c` in the rock of sewer level `p` (its tunnels settled, nothing furnished, no way down yet): in a block
/// of rock between the runs (squares `CLEAR` from all floor, `INSET` in from the edge, on dry ground: `wet`), the
/// biggest first, its rooms laid out inside the block's own outline (a built pocket's grown from the block's edge
/// nearest a tunnel, a natural pocket's chambers grown like a cave's), a short passage dug to the nearest `tunnel` with
/// the pocket's door where it meets it, a second to another stretch of tunnel on a big one, and a deep pocket's
/// threshold (stairs down, linked `to`) in its farthest room from the way in. The pocket's main room, or None (nothing
/// changed) where none fits.
#[allow(clippy::too_many_arguments)]
pub(crate) fn place(p: &mut Plan, nx: usize, ny: usize, c: &PocketChoice, tunnel: i16, wet: &mut dyn FnMut(usize) -> bool, to: String) -> Option<i16> {
    let n = nx * ny;
    // How far each square lies from floor (Chebyshev), up to CLEAR, and whether that floor is the tunnel's.
    let mut d = vec![i32::MAX; n];
    let mut by_tunnel = vec![false; n];
    let mut q = std::collections::VecDeque::new();
    for s in 0..n {
        if p.cells[s] >= 0 {
            d[s] = 0;
            by_tunnel[s] = p.cells[s] == tunnel;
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
                by_tunnel[m] = by_tunnel[s];
                q.push_back(m);
            }
        }
    }
    let ok: Vec<bool> = (0..n).map(|s| d[s] >= CLEAR && s % nx >= INSET && s / nx >= INSET && s % nx + INSET < nx && s / nx + INSET < ny).collect();
    // The blocks: connected stretches of such rock, those with a tunnel just beyond their edge first (a short way in),
    // then the biggest (ties by the pocket's seed).
    let mut blocks = components(&ok, nx, ny);
    blocks.retain(|b| b.len() >= MIN_BLOCK);
    blocks.sort_by_key(|b| (!b.iter().any(|&s| d[s] == CLEAR && by_tunnel[s]), std::cmp::Reverse(b.len()), hash3(c.seed, b[0] as i64, 0, 0xb10c)));
    let mut rng = Pcg32::new(c.seed, 95);
    let mut fits = Vec::new();
    for block in blocks.iter().take(3) {
        // (A big block: the part of it within SPAN of its middle, moved toward its edge square nearest that middle of
        // those a tunnel lies just beyond, to take that square in.)
        let (cx, cy) = block.iter().fold((0, 0), |a, &s| (a.0 + s % nx, a.1 + s / nx));
        let (cx, cy) = (cx / block.len(), cy / block.len());
        let half = SPAN / 2;
        let (cx, cy) = match block.iter().copied().filter(|&s| d[s] == CLEAR && by_tunnel[s]).min_by_key(|&s| ((s % nx).abs_diff(cx).pow(2) + (s / nx).abs_diff(cy).pow(2), s)) {
            Some(e) => (cx.clamp((e % nx).saturating_sub(half - 3), e % nx + half - 3), cy.clamp((e / nx).saturating_sub(half - 3), e / nx + half - 3)),
            None => (cx, cy),
        };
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
        // Where a built pocket starts: the block's edge square nearest its middle of those a tunnel lies just beyond
        // (else of any on its edge).
        let (px, py) = part.iter().fold((0, 0), |a, &s| (a.0 + s % nx, a.1 + s / nx));
        let (px, py) = (px / part.len(), py / part.len());
        let off = |s: usize| (s % nx).abs_diff(px).pow(2) + (s / nx).abs_diff(py).pow(2);
        let anchor = part.iter().copied().filter(|&s| d[s] == CLEAR && by_tunnel[s]).min_by_key(|&s| (off(s), s)).or_else(|| part.iter().copied().filter(|&s| d[s] == CLEAR).min_by_key(|&s| (off(s), s))).unwrap_or(part[0]);
        if let Some(main) = lay_out(p, nx, ny, c, &m, part.len(), anchor, tunnel, &to, false, &mut rng) {
            return Some(main);
        }
        fits.push((m, part.len(), anchor));
    }
    // (No block takes a plan: the first that can be is filled by its outline.)
    fits.into_iter().find_map(|(m, area, anchor)| lay_out(p, nx, ny, c, &m, area, anchor, tunnel, &to, true, &mut rng))
}

/// Where the name of a pocket's room `ri` goes (`Room::center`): its square nearest its `middle` whose row, two squares
/// either side, has least of its things in it (the name runs across), its big ones counting most.
pub(crate) fn label(cells: &[i16], items: &[Item], nx: usize, ri: i16, middle: [f32; 2], names: &[[f32; 2]]) -> [f32; 2] {
    let of: Vec<&Item> = items.iter().filter(|o| cells[o.y as usize * nx + o.x as usize] == ri).collect();
    let mut best = (f32::MAX, middle);
    for k in (0..cells.len()).filter(|&k| cells[k] == ri) {
        let (x, y) = ((k % nx) as f32 + 0.5, (k / nx) as f32 + 0.5);
        let over: f32 = of
            .iter()
            .filter(|o| (o.y as f32..o.y as f32 + o.h as f32).contains(&y))
            .map(|o| {
                let wide = ((o.x as f32 + o.w as f32).min(x + 2.5) - (o.x as f32).max(x - 2.5)).max(0.0);
                wide * if matches!(o.kind, "altar" | "campfire" | "glyph" | "pit" | "well" | "sarcophagus" | "hoard" | "link_down" | "fountain" | "statue") { 3.0 } else { 0.7 }
            })
            .sum();
        let (dx, dy) = (x - middle[0], y - middle[1]);
        let near = names.iter().filter(|n| (n[0] - x).abs() < 5.0 && (n[1] - y).abs() < 1.0).count() as f32;
        let score = over + 6.0 * near + 0.8 * crate::core::sqrt((dx * dx + dy * dy) as f64) as f32;
        if score < best.0 {
            best = (score, [x, y]);
        }
    }
    best.1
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

/// Pocket `c` laid out in block `m` (`area` squares; a built one from its edge square `anchor`) with its ways in and
/// threshold (`place`), by its kind's plan or (`outline`) filling the block; None, the plan as it was, where it doesn't
/// fit.
#[allow(clippy::too_many_arguments)]
fn lay_out(p: &mut Plan, nx: usize, ny: usize, c: &PocketChoice, m: &[bool], area: usize, anchor: usize, tunnel: i16, to: &str, outline: bool, rng: &mut Pcg32) -> Option<i16> {
    let k = &POCKETS[c.kind];
    let n = nx * ny;
    let saved = (p.cells.clone(), p.rooms.len(), p.doors.clone(), p.gaps.clone(), p.secret.clone());
    let undo = |p: &mut Plan, saved: &(Vec<i16>, usize, FastSet<(usize, usize)>, FastSet<(usize, usize)>, FastSet<(usize, usize)>)| {
        p.cells.clone_from(&saved.0);
        p.rooms.truncate(saved.1);
        p.doors.clone_from(&saved.2);
        p.gaps.clone_from(&saved.3);
        p.secret.clone_from(&saved.4);
    };
    let first = p.rooms.len() as i16;
    // How many rooms (fewer on a small block).
    let want = k.count.0 + rng.below((k.count.1 - k.count.0 + 1) as u32) as usize;
    let rooms = want.min(area / 40).max(3);
    // (By its plan: the first try with all its key rooms in place, else the one that lacks the fewest.)
    let pick = rng.below(2) as usize;
    let mut composed: Option<plans::Composed> = None;
    if !outline {
        let mut kept = None;
        for t in 0..TRIES {
            let made = plans::compose(p, nx, ny, k, m, anchor, c.deep, (pick, t), rng);
            let better = made.as_ref().is_some_and(|a| composed.as_ref().is_none_or(|b| a.missing < b.missing));
            if better {
                let done = made.as_ref().is_some_and(|a| a.missing == 0);
                composed = made;
                if done {
                    kept = None;
                    break;
                }
                let rooms: Vec<_> = p.rooms[first as usize..].iter().map(|r| (r.kind, r.shape)).collect();
                kept = Some((p.cells.clone(), rooms, p.doors.clone(), p.gaps.clone(), p.secret.clone()));
            }
            undo(p, &saved);
        }
        if let Some((cells, rooms, doors, gaps, secret)) = kept {
            (p.cells, p.doors, p.gaps, p.secret) = (cells, doors, gaps, secret);
            for (kind, shape) in rooms {
                let r = p.room(kind, 0.0);
                p.rooms[r as usize].shape = shape;
            }
        }
        composed.as_ref()?;
    }
    let main = match k.hall {
        _ if composed.is_some() => composed.as_ref().map(|c| c.main),
        Some(hall) => built(p, nx, ny, k, hall, m, area, anchor, rooms, rng),
        None => chambers(p, nx, ny, k, m, anchor, rooms, rng),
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
    // The way in: a passage from the nearest room to the nearest tunnel (two squares wide where it can be).
    let pass_kind = if c.hidden {
        PASSAGES[0]
    } else if k.door == PocketDoor::Breach {
        PASSAGES[1]
    } else {
        PASSAGES[2]
    };
    let pass = p.room(pass_kind, 0.0);
    // (Short where it can be; else as long as it takes.)
    let any = |r: i16| r >= first && r < made;
    // (Never out of a room behind a hidden door, which its way in would go round.)
    let shown = |r: i16| any(r) && composed.as_ref().is_none_or(|c| !c.hidden.contains(&r));
    let way = composed.as_ref().and_then(|c| join(p, nx, ny, &|r| r == c.entry, &|_| true, tunnel, pass, FIRST, true, Some(&|_| true)).or_else(|| join(p, nx, ny, &|r| r == c.entry, &|_| true, tunnel, pass, FIRST, true, None)));
    let way = way.or_else(|| join(p, nx, ny, &shown, &|_| true, tunnel, pass, FIRST, true, None)).or_else(|| join(p, nx, ny, &shown, &|_| true, tunnel, pass, i32::MAX, true, None)).or_else(|| join(p, nx, ny, &any, &|_| true, tunnel, pass, i32::MAX, true, None));
    let Some(way) = way else {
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
    let back = composed.as_ref().map(|c| &c.back);
    if floor >= TWO_WAYS || back.is_some() {
        let mut far_room = vec![false; p.rooms.len()];
        for s in (0..n).filter(|&s| pocket_sq(p, s) && 2 * dist[s] >= far_d) {
            far_room[p.cells[s] as usize] = true;
        }
        // (The spine's far end counts, but not the spine as a whole: it runs back to the way in.)
        if let Some(hall) = k.hall {
            for r in first..made {
                far_room[r as usize] &= p.rooms[r as usize].kind != hall;
            }
        }
        let t = if p.cells[way[1].0] == tunnel { way[1].0 } else { way[1].1 };
        let apart = move |s: usize| (s % nx).abs_diff(t % nx).max((s / nx).abs_diff(t / nx)) >= APART;
        let before = (p.cells.clone(), p.doors.clone());
        let pass2 = p.room(back.map_or(pass_kind, |b| b.1), 0.0);
        let leaves = |r: i16| back.map_or(r >= first && r < made && far_room[r as usize], |b| b.0.contains(&r));
        // (A back way with a kind of its own is a room of the pocket: `INSET` in from the edge like the rest.)
        let within = |s: usize| back.is_none() || (INSET..nx - INSET).contains(&(s % nx)) && (INSET..ny - INSET).contains(&(s / nx));
        match join(p, nx, ny, &leaves, &apart, tunnel, pass2, if back.is_some() { CRAWL } else { SECOND }, false, Some(&within)) {
            Some(w) if (0..n).all(|s| p.cells[s] != pass2 || within(s)) => ways.push((w, pass2)),
            _ => {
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
    fill_specks(p, nx, ny, first);
    // A cistern dock's water: shallow water off its walls and doorways, a dry quay round it.
    if let Some(dock) = (first..made).find(|&r| p.rooms[r as usize].kind == "cistern dock") {
        let doorway = |p: &Plan, s: usize| p.doors.iter().any(|&(a, b)| a == s || b == s);
        let wet: Vec<usize> = (0..n).filter(|&s| p.cells[s] == dock && around8(s, nx, ny).all(|t| p.cells[t] == dock && !doorway(p, t))).collect();
        for s in wet {
            p.place(crate::under::kit::item("water_shallow", s % nx, s / nx, 1, 1), Some(dock), ny);
        }
    }
    if composed.is_some() {
        let dc = if let PocketDoor::Secret(dc) = k.door { dc } else { 15 };
        plans::dress(p, nx, ny, m, first, dc);
    }
    if c.deep {
        // The threshold, deep in the pocket: its farthest room from the way in (not the corridor nor the main room),
        // its stairs down as near its middle as is free and off its doorways.
        // (A planned pocket has one of its own, where it fitted.)
        let own = (first..made).find(|&r| p.rooms[r as usize].kind == k.stair);
        let neck = composed.as_ref().and_then(|c| c.neck);
        let room_ok = |p: &Plan, r: i16| r != main && Some(r) != neck && k.hall.is_none_or(|h| p.rooms[r as usize].kind != h);
        // (Else not one of its key rooms, where there is another.)
        let key = |p: &Plan, r: i16| composed.as_ref().is_some_and(|c| c.keys.contains(&p.rooms[r as usize].kind));
        let far = own.or_else(|| (0..n).filter(|&s| pocket_sq(p, s) && room_ok(p, p.cells[s])).max_by_key(|&s| (!key(p, p.cells[s]), dist[s], std::cmp::Reverse(s))).map(|s| p.cells[s]));
        if let Some(room) = far {
            p.rooms[room as usize].kind = k.stair;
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

/// A built pocket's rooms in block `m` (`area` squares): the `FILL` of it nearest its edge square `anchor` (by
/// Chebyshev steps inside it, so it keeps to the block's outline wherever it reaches it), split by a two-square
/// corridor (`hall`) down its length where it is wide enough, into rooms (about `rooms`, the catalogue's names each
/// once) in slices across it either side, each cut once more where deep: every room clipped to that outline, a door
/// from each to the corridor or to a neighbour nearer it. The main room (the biggest).
#[allow(clippy::too_many_arguments)]
fn built(p: &mut Plan, nx: usize, ny: usize, k: &PocketKind, hall: &'static str, m: &[bool], area: usize, anchor: usize, rooms: usize, rng: &mut Pcg32) -> Option<i16> {
    let n = nx * ny;
    // The ground: grown from the anchor by Chebyshev rings inside the block, spurs trimmed, its biggest part.
    // (At most about a hundred squares a name: rooms stay room-sized on a big block.)
    let names = k.rooms.len();
    let target = ((FILL * area as f64) as usize).min(95 * names + 60);
    let mut r = vec![false; n];
    let mut seen = vec![false; n];
    let mut q = std::collections::VecDeque::from([anchor]);
    seen[anchor] = true;
    let mut got = 0;
    while let Some(s) = q.pop_front() {
        r[s] = true;
        got += 1;
        if got >= target {
            break;
        }
        for t in around8(s, nx, ny) {
            if m[t] && !seen[t] {
                seen[t] = true;
                q.push_back(t);
            }
        }
    }
    for _ in 0..2 {
        let spur: Vec<usize> = (0..n).filter(|&s| r[s] && neighbours(s, nx, ny).filter(|&t| r[t]).count() <= 1).collect();
        for s in spur {
            r[s] = false;
        }
    }
    let ground = components(&r, nx, ny).into_iter().max_by_key(|b| b.len())?;
    if ground.len() < 60 {
        return None;
    }
    let (x0, x1) = (ground.iter().map(|s| s % nx).min()?, ground.iter().map(|s| s % nx).max()?);
    let (y0, y1) = (ground.iter().map(|s| s / nx).min()?, ground.iter().map(|s| s / nx).max()?);
    // Along (u) its longer side, across (v) the other.
    let wide = x1 - x0 >= y1 - y0;
    let uv = |s: usize| if wide { (s % nx, s / nx) } else { (s / nx, s % nx) };
    let (u0, u1, v0, v1) = if wide { (x0, x1, y0, y1) } else { (y0, y1, x0, x1) };
    let rooms = rooms.max(names.min(ground.len() / 70));
    let side = crate::core::sqrt(ground.len() as f64 / (rooms as f64 + 1.0)).clamp(4.0, 9.0) as usize;
    // The corridor: two squares across its middle (where at least 3 squares lie either side), short of its ends by a
    // room's width.
    let vh = (v0 + v1) / 2;
    let corridor = v1 - v0 + 1 >= 8;
    let (ha, hb) = (u0 + side, u1.saturating_sub(side));
    let corridor = corridor && hb >= ha + 4;
    // Cuts along it: every `side` squares or so.
    let mut cuts = vec![u0];
    while *cuts.last()? + side + 2 <= u1 {
        let w = side - 1 + rng.below(3) as usize;
        cuts.push(cuts.last()? + w);
    }
    let slice = |u: usize| cuts.iter().rposition(|&c| c <= u).unwrap_or(0);
    // Each square's piece: the corridor (0), else (side, slice, layer) packed.
    let deep_cut = side + 1;
    let piece = |s: usize| -> u32 {
        let (u, v) = uv(s);
        if !corridor {
            return 1 + slice(u) as u32 * 8;
        }
        if (v == vh || v == vh + 1) && u >= ha && u <= hb {
            return 0;
        }
        if u < ha || u > hb {
            // (An end: across the corridor's line, cut at the room depth.)
            let end = if u < ha { 0 } else { 1 };
            let band = if v >= vh { (v - vh) / deep_cut } else { (vh - v - 1) / deep_cut + 3 };
            return 1 + (1000 + end * 10 + band.min(5)) as u32 * 8;
        }
        let (sd, dep) = if v < vh { (0, vh - 1 - v) } else { (1, v - vh - 2) };
        1 + (slice(u) as u32 * 2 + sd) * 8 + (dep / deep_cut).min(2) as u32
    };
    // The pieces, each split into its 4-connected parts; parts under 8 squares go to the neighbour they share most with.
    let mut key = vec![u32::MAX; n];
    for &s in &ground {
        key[s] = piece(s);
    }
    let mut id = vec![-1i32; n];
    let mut parts: Vec<Vec<usize>> = Vec::new();
    for &s in &ground {
        if id[s] >= 0 {
            continue;
        }
        let pi = parts.len() as i32;
        id[s] = pi;
        let mut part = vec![s];
        let mut i = 0;
        while i < part.len() {
            for t in neighbours(part[i], nx, ny) {
                if id[t] < 0 && key[t] == key[s] {
                    id[t] = pi;
                    part.push(t);
                }
            }
            i += 1;
        }
        parts.push(part);
    }
    let hall_part = if corridor { ground.iter().find(|&&s| key[s] == 0).map(|&s| id[s] as usize) } else { None };
    // (Merge part `a` into the neighbour it shares most edges with, never the corridor.)
    let merge = |a: usize, parts: &mut Vec<Vec<usize>>, id: &mut Vec<i32>| -> bool {
        let mut share: std::collections::BTreeMap<usize, usize> = std::collections::BTreeMap::new();
        for &s in &parts[a] {
            for t in neighbours(s, nx, ny) {
                if id[t] >= 0 && id[t] as usize != a && Some(id[t] as usize) != hall_part && !parts[id[t] as usize].is_empty() {
                    *share.entry(id[t] as usize).or_default() += 1;
                }
            }
        }
        let Some((&b, _)) = share.iter().max_by_key(|&(&b, &c)| (c, std::cmp::Reverse(b))) else { return false };
        let moved = std::mem::take(&mut parts[a]);
        for &s in &moved {
            id[s] = b as i32;
        }
        parts[b].extend(moved);
        true
    };
    // Small parts merged; then the smallest merged while there are more rooms than names.
    loop {
        let live: Vec<usize> = (0..parts.len()).filter(|&i| !parts[i].is_empty() && Some(i) != hall_part).collect();
        let small = live.iter().copied().filter(|&i| parts[i].len() < 8 || (live.len() > names)).min_by_key(|&i| (parts[i].len(), i));
        let Some(a) = small else { break };
        if !merge(a, &mut parts, &mut id) {
            // (Cut off: back to rock.)
            for s in std::mem::take(&mut parts[a]) {
                id[s] = -1;
            }
        }
    }
    // Rooms: the corridor first, then the parts biggest first (the main room) and the catalogue's names in turn.
    let mut order: Vec<usize> = (0..parts.len()).filter(|&i| !parts[i].is_empty() && Some(i) != hall_part).collect();
    order.sort_by_key(|&i| (std::cmp::Reverse(parts[i].len()), i));
    let mut room_of = vec![-1i16; parts.len()];
    if let Some(h) = hall_part {
        room_of[h] = p.room(hall, 0.0);
    }
    // (The names by size, the main room's first: the biggest rooms get the large ones.)
    let mut by_size: Vec<usize> = (1..names).collect();
    by_size.sort_by_key(|&j| (std::cmp::Reverse(k.rooms[j].2), j));
    by_size.insert(0, 0);
    for (j, &i) in order.iter().enumerate() {
        room_of[i] = p.room(k.rooms[by_size[j % names]].0, 0.0);
    }
    let main = room_of[*order.first()?];
    for (i, part) in parts.iter().enumerate() {
        for &s in part {
            p.cells[s] = room_of[i];
        }
    }
    // Doors: from the corridor (or the main room) out, room by room, at the middle of each shared wall.
    let mut meet: std::collections::BTreeMap<(i16, i16), Vec<(usize, usize)>> = std::collections::BTreeMap::new();
    for part in &parts {
        for &s in part {
            for t in [s + 1, s + nx] {
                if t < n && p.cells[t] >= 0 && id[t] >= 0 && p.cells[t] != p.cells[s] {
                    let (a, b) = (p.cells[s].min(p.cells[t]), p.cells[s].max(p.cells[t]));
                    meet.entry((a, b)).or_default().push((s, t));
                }
            }
        }
    }
    let hub = hall_part.map_or(main, |h| room_of[h]);
    let lo = room_of.iter().copied().filter(|&r| r >= 0).min()?;
    let count = room_of.iter().filter(|&&r| r >= 0).count();
    let mut reached = vec![false; count];
    reached[(hub - lo) as usize] = true;
    let mut frontier = vec![hub];
    while let Some(a) = frontier.pop() {
        for (&(x, y), pairs) in &meet {
            let b = if x == a { y } else if y == a { x } else { continue };
            // (Off the corridor every room has its door; between rooms only where neither has one yet.)
            if reached[(b - lo) as usize] {
                continue;
            }
            reached[(b - lo) as usize] = true;
            let (s, t) = pairs[pairs.len() / 2];
            p.door(s, t);
            frontier.insert(0, b);
        }
    }
    if !reached[(main - lo) as usize] {
        return None;
    }
    // (Rooms cut off from the rest: rock again.)
    for (i, part) in parts.iter().enumerate() {
        if room_of[i] >= 0 && !reached[(room_of[i] - lo) as usize] {
            for &s in part {
                p.cells[s] = -1;
            }
        }
    }
    Some(main)
}

/// A natural pocket's chambers in block `m`: open ground grown by cellular steps inside the block's outline (its
/// biggest stretch), split into up to `rooms` chambers about seeds spread over it, open gaps between neighbours. The
/// main (the one nearest its middle).
#[allow(clippy::too_many_arguments)]
fn chambers(p: &mut Plan, nx: usize, ny: usize, k: &PocketKind, m: &[bool], anchor: usize, rooms: usize, rng: &mut Pcg32) -> Option<i16> {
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
    // (Of the stretches big enough, the one reaching nearest `anchor`, by the block's edge nearest a tunnel: a short
    // way in; then the biggest.)
    let (ax, ay) = (anchor % nx, anchor / nx);
    let reach = |b: &Vec<usize>| b.iter().map(|&s| (s % nx).abs_diff(ax).max((s / nx).abs_diff(ay))).min().unwrap_or(usize::MAX);
    let part = components(&open, nx, ny).into_iter().filter(|b| b.len() >= 60).min_by_key(|b| (reach(b) / 4, std::cmp::Reverse(b.len())))?;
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

/// The stretch of rock square `s` is in, where it is of at most three squares (else, or no rock: None).
fn speck(p: &Plan, nx: usize, ny: usize, s: usize) -> Option<Vec<usize>> {
    let mut part = vec![s];
    let mut i = 0;
    while i < part.len() {
        if p.cells[part[i]] >= 0 || part.len() > 3 {
            return None;
        }
        let more: Vec<usize> = neighbours(part[i], nx, ny).filter(|&t| p.cells[t] < 0 && !part.contains(&t)).collect();
        part.extend(more);
        i += 1;
    }
    Some(part)
}

/// Whether passage squares `dug` cut off a stub of rock (`speck`).
fn specks(p: &Plan, nx: usize, ny: usize, dug: &[usize]) -> bool {
    dug.iter().any(|&s| around8(s, nx, ny).any(|t| speck(p, nx, ny, t).is_some()))
}

/// Dig out the stubs of rock left inside a pocket (rooms from `first`): each into the cave, squared room or passage it
/// touches the most (a round room keeps its shape: `interior::shape`).
fn fill_specks(p: &mut Plan, nx: usize, ny: usize, first: i16) {
    for s in 0..nx * ny {
        if p.cells[s] >= 0 || !neighbours(s, nx, ny).any(|t| p.cells[t] >= first) {
            continue;
        }
        let Some(part) = speck(p, nx, ny, s) else { continue };
        let mut by: Vec<(usize, i16)> = Vec::new();
        for r in part.iter().flat_map(|&q| neighbours(q, nx, ny)).map(|t| p.cells[t]) {
            if r >= first && matches!(p.rooms[r as usize].shape, 0 | crate::interior::shape::CAVERN) {
                match by.iter_mut().find(|b| b.1 == r) {
                    Some(b) => b.0 += 1,
                    None => by.push((1, r)),
                }
            }
        }
        by.sort_unstable();
        if let Some(&(_, r)) = by.last() {
            for q in part {
                p.cells[q] = r;
            }
        }
    }
}

/// Dig a passage (room `pass`) through the rock from the nearest square of rooms `from` to the nearest square of
/// `tunnel` that is `to` (the shortest way, at most `most` squares, running straight where it can; never through another
/// room nor onto the ring of rock round the level), with a door at each end; `wide`: two squares across where the rock
/// beside it is free; `clear`: only over squares it holds for, and (but for the first) with no floor round them but the
/// tunnel's, so it runs along no room. Its doors (into the pocket, onto the tunnel; square pairs, smaller first), or None (nothing dug).
#[allow(clippy::too_many_arguments)]
fn join(p: &mut Plan, nx: usize, ny: usize, from: &dyn Fn(i16) -> bool, to: &dyn Fn(usize) -> bool, tunnel: i16, pass: i16, most: i32, wide: bool, clear: Option<&dyn Fn(usize) -> bool>) -> Option<[(usize, usize); 2]> {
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
            if dist[m] < 0 && p.cells[m] < 0 && inner_ring(m) && dist[s] < most && clear.is_none_or(|ok| ok(m) && (dist[s] == 0 || around8(m, nx, ny).all(|t| p.cells[t] < 0 || p.cells[t] == tunnel))) {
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
    for &s in &path {
        p.cells[s] = pass;
    }
    if wide {
        // (Beside each square, on its right going in: rock with no other floor round it but the passage, the tunnel
        // and the pocket.)
        for (w, &s) in path.iter().enumerate() {
            let next = if w + 1 < path.len() { path[w + 1] } else { into };
            let (dx, dy) = ((next % nx) as isize - (s % nx) as isize, (next / nx) as isize - (s / nx) as isize);
            let (bx, by) = ((s % nx) as isize - dy, (s / nx) as isize + dx);
            if bx < 1 || by < 1 || bx >= nx as isize - 1 || by >= ny as isize - 1 {
                continue;
            }
            let b = by as usize * nx + bx as usize;
            if p.cells[b] < 0 && around8(b, nx, ny).all(|t| p.cells[t] < 0 || p.cells[t] == pass || p.cells[t] == tunnel || from(p.cells[t])) {
                p.cells[b] = pass;
            }
        }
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
