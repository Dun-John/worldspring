//! Sewer pockets: places in the rock between a city's sewer runs (a thieves' den behind a hidden door, a rat nest
//! broken through the wall, an old-city ruin, a forgotten crypt…), after the side rooms and hidden ways of RPG sewers.
//! About two sections in five roll one (`pocket_of`, a hash of the section alone: the section's own draws don't
//! move); `place` puts it in the rock nearest the section's middle, well clear of the runs and of the section's edge,
//! once the tunnels are settled. Most are vignettes of one to three rooms on the sewer level; one in four of those
//! that can be is a threshold room whose stairs lead down to a deep site (`y:<layout>:<sx>:<sy>`). A fitting
//! building in the section (a thieves' guild over a thieves' den) makes its pocket likelier, and its cellar's ladder
//! comes down into the pocket instead of the tunnel. Only `sewer_site` calls this: world, continent and layout
//! generation never do.

use crate::World;
use crate::core::rng::{Pcg32, hash3, unit};
use crate::interior::{Item, Link};
use crate::t0::T0;
use crate::town::{self, Layout};
use crate::under::grow::{Grower, Side, Template};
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

/// A kind of pocket: its rooms (kind, template), door, the themes a deep one goes down into, the buildings whose
/// presence in the section makes it likelier (`town::catalog` keys; "graveyard" also a cemetery park), its weight,
/// and its vignette's box (squares: width range, height range).
pub struct PocketKind {
    pub key: &'static str,
    pub name: &'static str,
    pub(crate) rooms: &'static [(&'static str, Template)],
    pub door: PocketDoor,
    pub deep: &'static [&'static str],
    pub surface: &'static [&'static str],
    pub weight: u32,
    pub size: ((usize, usize), (usize, usize)),
}

use Template::{Octagon, Rect, Round};

/// The pocket catalogue.
pub const POCKETS: &[PocketKind] = &[
    PocketKind { key: "thieves_den", name: "thieves' den", rooms: &[("common room", Rect), ("loot store", Rect), ("lookout", Rect)], door: PocketDoor::Secret(15), deep: &["bandit_hideout"], surface: &["thieves_guild", "gambling_den", "black_market"], weight: 4, size: ((11, 15), (8, 11)) },
    PocketKind { key: "smugglers_cache", name: "smugglers' cache", rooms: &[("smugglers' cache", Rect), ("culvert landing", Rect)], door: PocketDoor::Secret(13), deep: &["flooded_vault"], surface: &["smugglers_den", "warehouse", "pawnbroker"], weight: 4, size: ((9, 13), (6, 8)) },
    PocketKind { key: "cult_shrine", name: "cult shrine", rooms: &[("shrine", Octagon), ("vestibule", Rect)], door: PocketDoor::Secret(15), deep: &["cult_sanctum"], surface: &["temple"], weight: 3, size: ((11, 14), (7, 9)) },
    PocketKind { key: "rat_nest", name: "rat nest", rooms: &[("rat warren", Round), ("rat warren", Rect)], door: PocketDoor::Breach, deep: &["goblin_warren"], surface: &[], weight: 4, size: ((9, 13), (7, 9)) },
    PocketKind { key: "old_ruin", name: "old-city ruin", rooms: &[("collapsed street", Rect), ("ruined hall", Rect)], door: PocketDoor::Breach, deep: &["dungeon", "temple"], surface: &[], weight: 3, size: ((12, 16), (8, 12)) },
    PocketKind { key: "forgotten_crypt", name: "forgotten crypt", rooms: &[("ossuary", Rect), ("burial niches", Rect)], door: PocketDoor::Breach, deep: &["crypt", "catacombs"], surface: &["graveyard", "tomb"], weight: 3, size: ((10, 14), (6, 9)) },
    PocketKind { key: "hidden_lab", name: "hidden laboratory", rooms: &[("laboratory", Rect), ("specimen store", Rect)], door: PocketDoor::Secret(14), deep: &[], surface: &["alchemist"], weight: 2, size: ((10, 13), (6, 8)) },
    PocketKind { key: "squatters_refuge", name: "squatters' refuge", rooms: &[("camp hall", Rect), ("sleeping nook", Rect), ("sleeping nook", Rect)], door: PocketDoor::Plain, deep: &[], surface: &[], weight: 3, size: ((10, 14), (7, 10)) },
    PocketKind { key: "dung_pit", name: "dung-pit lair", rooms: &[("dung pit", Round)], door: PocketDoor::Breach, deep: &[], surface: &[], weight: 2, size: ((8, 10), (8, 10)) },
];

/// The room kind of a deep pocket's threshold (its stairs down) and of the passages dug to pockets.
pub const THRESHOLD: &str = "threshold";
const PASSAGES: [&str; 3] = ["hidden passage", "broken passage", "side passage"];

/// Whether a room of this kind is part of a sewer pocket (its rooms, threshold or passage).
pub fn is_pocket_room(kind: &str) -> bool {
    kind == THRESHOLD || PASSAGES.contains(&kind) || POCKETS.iter().any(|k| k.rooms.iter().any(|r| r.0 == kind))
}

/// The share of sections that roll a pocket (some find no room for it), and of those that can that go deep.
const POCKET_SHARE: f64 = 0.45;
const DEEP_SHARE: f64 = 0.25;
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

/// Put pocket `c` in the rock of sewer level `p` (its tunnels settled, nothing furnished, no way down yet): in the box
/// nearest the middle that lies `CLEAR` from all floor, `INSET` in from the edge and on dry ground (`wet`), its rooms
/// grown there, a passage dug to the nearest `tunnel` with the pocket's door where it meets it. The pocket's main
/// room, or None (nothing changed) where none fits.
#[allow(clippy::too_many_arguments)]
pub(crate) fn place(p: &mut Plan, nx: usize, ny: usize, c: &PocketChoice, tunnel: i16, wet: &mut dyn FnMut(usize) -> bool, to: String) -> Option<i16> {
    let k = &POCKETS[c.kind];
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
        let (i, j) = ((s % nx) as isize, (s / nx) as isize);
        for (di, dj) in [(-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)] {
            let (a, b) = (i + di, j + dj);
            if a < 0 || b < 0 || a >= nx as isize || b >= ny as isize {
                continue;
            }
            let m = b as usize * nx + a as usize;
            if d[m] == i32::MAX {
                d[m] = d[s] + 1;
                q.push_back(m);
            }
        }
    }
    // Squares a pocket may not take, summed for box tests.
    let bad = |s: usize| d[s] < CLEAR || s % nx < INSET || s / nx < INSET || s % nx + INSET >= nx || s / nx + INSET >= ny;
    let w1 = nx + 1;
    let mut sum = vec![0u32; w1 * (ny + 1)];
    for j in 0..ny {
        for i in 0..nx {
            sum[(j + 1) * w1 + i + 1] = sum[j * w1 + i + 1] + sum[(j + 1) * w1 + i] - sum[j * w1 + i] + bad(j * nx + i) as u32;
        }
    }
    let clear = |x: usize, y: usize, w: usize, h: usize| sum[(y + h) * w1 + x + w] + sum[y * w1 + x] == sum[y * w1 + x + w] + sum[(y + h) * w1 + x];
    // Its box: a size drawn from the kind's range (a deep pocket's threshold a small hall), shrunk step by step and
    // turned, the first that fits nearest the middle.
    let ((wa, wb), (ha, hb)) = if c.deep { ((7, 9), (6, 8)) } else { k.size };
    let mut rng = Pcg32::new(c.seed, 95);
    let (w0, h0) = (wa + rng.below((wb - wa + 1) as u32) as usize, ha + rng.below((hb - ha + 1) as u32) as usize);
    let turn = rng.next_f64() < 0.5;
    let mut sizes: Vec<(usize, usize)> = Vec::new();
    for s in 0..=4 {
        let (w, h) = (w0.saturating_sub(s).max(wa), h0.saturating_sub(s).max(ha));
        for (a, b) in if turn { [(h, w), (w, h)] } else { [(w, h), (h, w)] } {
            if !sizes.contains(&(a, b)) {
                sizes.push((a, b));
            }
        }
    }
    let mut at = None;
    'sizes: for &(w, h) in &sizes {
        if w + 2 * INSET > nx || h + 2 * INSET > ny {
            continue;
        }
        let mut fits: Vec<(usize, usize, usize)> = Vec::new();
        for y in INSET..=ny - INSET - h {
            for x in INSET..=nx - INSET - w {
                if clear(x, y, w, h) {
                    let (dx, dy) = ((2 * x + w).abs_diff(nx), (2 * y + h).abs_diff(ny));
                    fits.push((dx * dx + dy * dy, y, x));
                }
            }
        }
        // (Off the water: the first few nearest the middle, tested every other square and along the edges.)
        let few = fits.len().min(6);
        if fits.len() > few {
            fits.select_nth_unstable(few);
        }
        fits[..few].sort_unstable();
        for &(_, y, x) in &fits[..few] {
            let rows = (y..y + h).filter(|j| (j - y) % 2 == 0 || *j + 1 == y + h);
            if rows.into_iter().all(|j| (x..x + w).filter(|i| (i - x) % 2 == 0 || *i + 1 == x + w).all(|i| !wet(j * nx + i))) {
                at = Some((x, y, w, h));
                break 'sizes;
            }
        }
    }
    let (x, y, w, h) = at?;
    // (Undone whole if its passage can't be dug.)
    let saved = (p.cells.clone(), p.rooms.len(), p.doors.clone());
    let first = p.rooms.len() as i16;
    let rooms: &[(&'static str, Template)] = if c.deep { &[(THRESHOLD, Rect)] } else { k.rooms };
    let mut g = Grower::new(nx, ny, -1, None);
    let wide = w >= h;
    let (long, short) = if wide { (w, h) } else { (h, w) };
    let side = if wide { Side::E } else { Side::S };
    // The first room along the long side, the rest beyond it (two side by side across the short side for three).
    let m = match rooms.len() {
        1 => long,
        2 => (long * 3 / 5).max(3),
        _ => (long / 2).max(3),
    };
    let (mw, mh) = if wide { (m, h) } else { (w, m) };
    let main = g.seed(p, rooms[0].0, rooms[0].1, x, y, mw, mh)?;
    let rest = long - m;
    if rooms.len() == 2 && rest >= 3 {
        g.deck(p, main, side, rooms[1].0, rooms[1].1, short, rest, 0, false);
    } else if rooms.len() >= 3 && rest >= 3 {
        let a = short / 2;
        let b = short - a;
        g.deck(p, main, side, rooms[1].0, rooms[1].1, a, rest, -(((short - a) / 2) as isize), false);
        g.deck(p, main, side, rooms[2].0, rooms[2].1, b, rest, a as isize - ((short - b) / 2) as isize, false);
    }
    let main = g.pieces[main].room;
    let pass = p.room(
        if c.hidden {
            PASSAGES[0]
        } else if k.door == PocketDoor::Breach {
            PASSAGES[1]
        } else {
            PASSAGES[2]
        },
        0.0,
    );
    let made = join(p, nx, ny, main, tunnel, pass);
    let Some(made) = made else {
        (p.cells, p.doors) = (saved.0, saved.2);
        p.rooms.truncate(saved.1);
        return None;
    };
    let outer = made[1];
    let inner = if p.cells[outer.0] == tunnel { outer.1 } else { outer.0 };
    if c.hidden {
        p.secret.insert(outer);
        let dc = if let PocketDoor::Secret(dc) = k.door { dc } else { 15 };
        p.place(Item::new("cobweb", "draught through a crack in the wall", inner % nx, inner / nx, 1, 1, 0, false, 0.5, Some(secret_note(dc))), Some(pass), ny);
    } else if k.door == PocketDoor::Breach {
        // Broken through: open gaps (the way in and into the pocket), a cave's outline, rubble spilled in the passage.
        for &(a, b) in &made {
            p.gaps.insert((a, b));
        }
        if k.key == "rat_nest" {
            for r in first..p.rooms.len() as i16 {
                p.rooms[r as usize].shape = crate::interior::shape::CAVERN;
            }
        }
        let mut gr = Ground::of_plan(p);
        for s in 0..n {
            gr.free[s] &= p.cells[s] == pass;
        }
        let (i, j) = (inner % nx, inner / nx);
        let spill = rubble_slope(&gr, i.saturating_sub(1), j.saturating_sub(1), 3, 3);
        p.put_all(spill);
    }
    if c.deep {
        // The threshold's stairs down to the deep site, as near its middle as is free.
        let (cx, cy) = (2 * x + w, 2 * y + h);
        let spot = (0..n).filter(|&s| p.cells[s] == main && !p.taken[s]).min_by_key(|&s| ((2 * (s % nx) + 1).abs_diff(cx).pow(2) + (2 * (s / nx) + 1).abs_diff(cy).pow(2), s));
        if let Some(s) = spot {
            p.put(Item::new("link_down", "stairs down into the depths", s % nx, s / nx, 1, 1, 0, false, 0.0, None));
            p.links.push(Link { x: (s % nx) as u16, y: (s / nx) as u16, to, id: String::new(), far: None });
        }
    }
    p.pocket = Some((first, c.seed));
    Some(main)
}

/// Dig a passage (room `pass`) through the rock from room `main` to the nearest square of `tunnel` (the shortest way,
/// running straight where it can; never through another room nor onto the ring of rock round the level), with a door
/// at each end. Its doors (into the pocket, onto the tunnel; square pairs, smaller first), or None (nothing dug).
fn join(p: &mut Plan, nx: usize, ny: usize, main: i16, tunnel: i16, pass: i16) -> Option<[(usize, usize); 2]> {
    let n = nx * ny;
    let mut dist = vec![-1i32; n];
    let mut q = std::collections::VecDeque::new();
    for s in 0..n {
        if p.cells[s] == main {
            dist[s] = 0;
            q.push_back(s);
        }
    }
    let inner_ring = |m: usize| (1..nx - 1).contains(&(m % nx)) && (1..ny - 1).contains(&(m / nx));
    let mut goal = None;
    'bfs: while let Some(s) = q.pop_front() {
        for m in neighbours(s, nx, ny) {
            if dist[s] > 0 && p.cells[m] == tunnel {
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
    p.cells[cur] = pass;
    while dist[cur] > 1 {
        let next = neighbours(cur, nx, ny).filter(|&m| dist[m] == dist[cur] - 1).min_by_key(|&m| (m as isize - cur as isize != step, m))?;
        step = next as isize - cur as isize;
        cur = next;
        p.cells[cur] = pass;
    }
    let into = neighbours(cur, nx, ny).filter(|&m| p.cells[m] == main).min_by_key(|&m| (m as isize - cur as isize != step, m))?;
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
