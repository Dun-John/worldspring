//! (0.68 cities) What each city is known for: its signature, the one idea its plan is built round (canals, a fort on
//! its bridge, an old wall inside it). Every city and metropolis has one, and about a third of the towns.
//!
//! Handed out in one pass over the world's own settlements, the most populous first: each takes what suits its land
//! best (`suits`), less what others have taken already, the more the nearer they are, so no two alike stand close.
//! A function of the generated world alone (`T0::settlements` and the land): a town added by hand is not among them,
//! so it changes no other's. One chosen by hand (`Edits.signatures`) takes the place of a settlement's own, and changes
//! no other's either; `T0::apply_edits` forgets what was worked out from the ones before.

use crate::World;
use crate::core::rng;
use crate::t0::settle::{Reason, Tier};
use crate::t0::{T0, radii};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Signature {
    /// Canals through its low ground, off the river or the sea.
    Canals,
    /// Built up a hillside in terraces.
    Terraces,
    /// A fort on its bridge over a great river.
    BridgeFort,
    /// Two towns, one on each bank, each with its market and its wall.
    Twins,
    /// Grown past its old wall, whose ring and gates still stand inside.
    OldWall,
    /// A citadel on a crag over the lower town.
    Citadel,
    /// A processional way from the gate to its great temple.
    Procession,
    /// A quarter left in ruins, walled off.
    Ruins,
    /// A quarter of foreigners, built their way.
    Foreigners,
    /// A quarter under a tree as big as a castle (`great_tree`): one a world at most.
    GreatTree,
    /// Round the stepped pit its stone came out of (`quarry`).
    Quarry,
}

pub const ALL: [Signature; 11] = [
    Signature::Canals,
    Signature::Terraces,
    Signature::BridgeFort,
    Signature::Twins,
    Signature::OldWall,
    Signature::Citadel,
    Signature::Procession,
    Signature::Ruins,
    Signature::Foreigners,
    Signature::GreatTree,
    Signature::Quarry,
];

/// Their names, in `ALL`'s order: as an edit keeps them.
pub const NAMES: [&str; 11] = ["canals", "terraces", "bridge_fort", "twins", "old_wall", "citadel", "procession", "ruins", "foreigners", "great_tree", "quarry"];

impl Signature {
    pub fn name(self) -> &'static str {
        NAMES[self as usize]
    }
    pub fn parse(s: &str) -> Option<Signature> {
        NAMES.iter().position(|n| n.eq_ignore_ascii_case(s.trim())).map(|k| ALL[k])
    }
    /// What the town's card calls such a place.
    pub fn label(self, tier: Tier) -> String {
        let place = if tier >= Tier::City { "city" } else { "town" };
        match self {
            Signature::Foreigners => format!("{} of two peoples", if tier >= Tier::City { "City" } else { "Town" }),
            Signature::Twins => format!("Twin {place}"),
            _ => format!("{} {place}", ["Canal", "Terraced", "Bridge", "Twin", "Old-wall", "Citadel", "Temple", "Half-ruined", "", "Great-tree", "Quarry"][self as usize]),
        }
    }
}

/// The share of the towns that have a signature (a city always does).
const TOWN_SHARE: f64 = 1.0 / 3.0;
/// How much a place's own roll counts beside its land.
const LUCK: f64 = 0.35;
/// What one alike right beside it costs, how far off (of the map's width) that has halved, and what each one alike
/// anywhere costs.
const NEAR: f64 = 0.9;
const NEAR_SPAN: f64 = 0.15;
const EACH: f64 = 0.12;

/// The land a settlement stands on, as its signature reads it (ft).
#[derive(Clone, Copy, Debug)]
pub struct Land {
    /// Its widest river within its radius, and how near its middle that comes (of its radius).
    pub river: f64,
    pub river_off: f64,
    /// From the lowest to the highest ground across it, and how far its middle stands over the ground round it.
    pub span: f64,
    pub over: f64,
    pub cliff: bool,
}

pub fn land(world: &World, t0: &T0, k: usize) -> Land {
    let s = &t0.settlements[k];
    let r = radii::urban_radius(s.tier, s.population);
    let (mut river, mut river_off) = (0.0f64, 9.0f64);
    for p in super::rivers::pieces(&t0.rivers, [s.x - r, s.y - r, s.x + r, s.y + r], &|w| 0.5 * w, 80.0, t0.cell_ft) {
        for q in &p.pts {
            let d = [q.p[0] - s.x, q.p[1] - s.y];
            let off = crate::core::sqrt(d[0] * d[0] + d[1] * d[1]) / r;
            if off < 1.0 {
                river = river.max(q.w);
                river_off = river_off.min(off);
            }
        }
    }
    let mid = t0.sample(s.x, s.y, 0.0);
    let (mut lo, mut hi, mut sum) = (mid, mid, 0.0);
    for n in 0..16 {
        let a = std::f64::consts::TAU * n as f64 / 8.0;
        let d = if n < 8 { 0.45 * r } else { 0.85 * r };
        let h = t0.sample(s.x + d * libm::cos(a), s.y + d * libm::sin(a), 0.0);
        (lo, hi) = (lo.min(h), hi.max(h));
        if n >= 8 {
            sum += h / 8.0;
        }
    }
    Land { river, river_off, span: hi - lo, over: mid - sum, cliff: super::bluffs::towns(world, t0).iter().any(|c| c.town == k) }
}

/// The least of a city on the river's far bank for it to have been a town of its own.
const FAR_SHARE: f64 = 0.2;

/// The share of settlement `k`'s ground its rivers cut off from the largest part of it, in the largest such piece.
fn far_share(t0: &T0, k: usize) -> f64 {
    const N: usize = 25;
    let s = &t0.settlements[k];
    let r = radii::urban_radius(s.tier, s.population);
    let cell = 2.0 * r / N as f64;
    let segs: Vec<([f64; 2], [f64; 2], f64)> = super::rivers::pieces(&t0.rivers, [s.x - r, s.y - r, s.x + r, s.y + r], &|w| 0.5 * w, 80.0, t0.cell_ft)
        .iter()
        .flat_map(|p| p.pts.windows(2).map(|q| (q[0].p, q[1].p, 0.5 * q[0].w.max(q[1].w))).collect::<Vec<_>>())
        .collect();
    // (Ground a cell can be crossed at, corner to corner, only where the river is not: it counts as at least that wide.)
    let mut free: Vec<bool> = (0..N * N)
        .map(|c| {
            let (x, y) = (((c % N) as f64 + 0.5) * cell - r, ((c / N) as f64 + 0.5) * cell - r);
            let p = [s.x + x, s.y + y];
            x * x + y * y <= r * r
                && t0.sample_water(p[0], p[1]) <= crate::t0::hydro::DRY
                && segs.iter().all(|&(a, b, half)| {
                    let (u, d) = ([b[0] - a[0], b[1] - a[1]], [p[0] - a[0], p[1] - a[1]]);
                    let t = ((d[0] * u[0] + d[1] * u[1]) / (u[0] * u[0] + u[1] * u[1]).max(1e-9)).clamp(0.0, 1.0);
                    let o = [d[0] - t * u[0], d[1] - t * u[1]];
                    o[0] * o[0] + o[1] * o[1] > half.max(0.75 * cell) * half.max(0.75 * cell)
                })
        })
        .collect();
    let mut parts: Vec<usize> = Vec::new();
    for c in 0..N * N {
        if !std::mem::take(&mut free[c]) {
            continue;
        }
        let (mut todo, mut n) = (vec![c], 0);
        while let Some(c) = todo.pop() {
            n += 1;
            let (i, j) = (c % N, c / N);
            for (ok, o) in [(i > 0, c.wrapping_sub(1)), (i + 1 < N, c + 1), (j > 0, c.wrapping_sub(N)), (j + 1 < N, c + N)] {
                if ok && std::mem::take(&mut free[o]) {
                    todo.push(o);
                }
            }
        }
        parts.push(n);
    }
    parts.sort_unstable_by(|a, b| b.cmp(a));
    parts.get(1).map_or(0.0, |&n| n as f64 / parts.iter().sum::<usize>() as f64)
}

/// How well `sig` suits settlement `k` on `land`, about 0 to 1; none where it can't be.
pub fn suits(world: &World, t0: &T0, k: usize, land: &Land, sig: Signature) -> Option<f64> {
    let s = &t0.settlements[k];
    let city = s.tier >= Tier::City;
    let trade = matches!(s.reason, Reason::Harbour | Reason::Mouth | Reason::Crossroads | Reason::Crossing | Reason::Confluence);
    match sig {
        // (Fed by water that comes into the town, not a river going by at its edge.)
        Signature::Canals => ((s.coastal || (land.river >= 30.0 && (city || land.river_off < 0.75))) && land.span <= 30.0).then(|| 1.0 - land.span / 60.0),
        Signature::Terraces => super::shelves::place(world, t0, k).map(|c| 0.45 + (3.0 * c.grade).min(0.4)),
        Signature::BridgeFort => (land.river >= 60.0 && land.river_off < if city { 0.7 } else { 0.55 }).then(|| 0.6 + (land.river / 600.0).min(0.4)),
        Signature::Twins => (city && land.river >= 80.0 && land.river_off < 0.4 && far_share(t0, k) >= FAR_SHARE).then_some(0.85),
        Signature::OldWall => city.then_some(if s.tier == Tier::Metropolis { 0.75 } else { 0.5 }),
        // (On a rock of its own, `knolls`: a city's, whose castle it is.)
        Signature::Citadel => (city && super::knolls::place(world, t0, k).is_some()).then_some(if land.over >= 18.0 { 0.9 } else if land.cliff { 0.7 } else { 0.5 }),
        Signature::Procession => Some(if s.capital { 0.75 } else { 0.4 }),
        Signature::Ruins => Some(0.4),
        Signature::Foreigners => (city || trade).then_some(if trade || s.coastal { 0.7 } else { 0.3 }),
        Signature::GreatTree => (city && world.params().great_trees).then(|| super::great_tree::suits(world, t0, k)).flatten(),
        // (On level dry ground well over the water; most of all where the land is worked for its ore.)
        Signature::Quarry => (city && super::quarry::place(world, t0, k).is_some()).then_some(if s.reason == Reason::Ore { 0.95 } else if land.span >= 25.0 { 0.6 } else { 0.5 }),
    }
}

/// What an edit keeps for a settlement to be known for nothing.
pub const PLAIN: &str = "none";

/// The signature `edits` choose for one of the world's own towns or cities, layout `k`, if any (`Some(None)`: none).
pub fn by_hand(edits: &crate::world::Edits, t0: &T0, k: usize) -> Option<Option<Signature>> {
    if edits.signatures.is_empty() || t0.settlements.get(k).is_none_or(|s| s.tier < Tier::Town) {
        return None;
    }
    let v = edits.signatures.get(&k.to_string())?;
    if v == PLAIN { Some(None) } else { Signature::parse(v).map(Some) }
}

/// Whether settlement `k`'s land lets it have `sig` when it is chosen by hand (a world's great trees turned off or not).
pub fn can(world: &World, t0: &T0, k: usize, land: &Land, sig: Signature) -> bool {
    match sig {
        Signature::GreatTree => t0.settlements[k].tier >= Tier::City && super::great_tree::suits(world, t0, k).is_some(),
        _ => suits(world, t0, k, land, sig).is_some(),
    }
}

/// Each settlement's signature, by its place in `T0::settlements`: the one chosen by hand, else its own (`own`).
pub fn all<'a>(world: &World, t0: &'a T0) -> &'a [Option<Signature>] {
    t0.signatures.get_or_init(|| own(world, t0).iter().enumerate().map(|(k, &sig)| by_hand(&world.file.edits, t0, k).unwrap_or(sig)).collect())
}

/// Each settlement's signature as handed out, whatever the edits choose.
pub fn own<'a>(world: &World, t0: &'a T0) -> &'a [Option<Signature>] {
    t0.own_signatures.get_or_init(|| {
        let mut out: Vec<Option<Signature>> = vec![None; t0.settlements.len()];
        let roll = |k: usize, n: i64| rng::unit(rng::hash2(world.stream("signature"), t0.settlements[k].seed as i64, n));
        let mut order: Vec<usize> = (0..out.len()).filter(|&k| t0.settlements[k].tier >= Tier::City || (t0.settlements[k].tier == Tier::Town && roll(k, 0) < TOWN_SHARE)).collect();
        order.sort_by(|&a, &b| t0.settlements[b].population.cmp(&t0.settlements[a].population).then(a.cmp(&b)));
        let half = NEAR_SPAN * world.geom.map_w_ft;
        let mut taken: Vec<(usize, Signature)> = Vec::new();
        // (The great tree first, in the one city it grows best in: a wonder is one of its kind.)
        let grown = order.iter().filter_map(|&k| suits(world, t0, k, &land(world, t0, k), Signature::GreatTree).map(|v| (v + LUCK * roll(k, 1 + Signature::GreatTree as i64), k)));
        if let Some((_, k)) = grown.max_by(|a, b| a.0.total_cmp(&b.0).then(b.1.cmp(&a.1))) {
            out[k] = Some(Signature::GreatTree);
            taken.push((k, Signature::GreatTree));
        }
        for k in order {
            if out[k].is_some() {
                continue;
            }
            let (s, ground) = (&t0.settlements[k], land(world, t0, k));
            let cost = |sig: Signature| {
                taken
                    .iter()
                    .filter(|t| t.1 == sig)
                    .map(|t| {
                        let o = &t0.settlements[t.0];
                        let d = [(o.x - s.x) / half, (o.y - s.y) / half];
                        EACH + NEAR / (1.0 + d[0] * d[0] + d[1] * d[1])
                    })
                    .sum::<f64>()
            };
            let best = ALL
                .into_iter()
                .filter(|sig| *sig != Signature::GreatTree)
                .filter_map(|sig| suits(world, t0, k, &ground, sig).map(|v| (v + LUCK * roll(k, 1 + sig as i64) - cost(sig), sig)))
                .max_by(|a, b| a.0.total_cmp(&b.0));
            if let Some((_, sig)) = best {
                out[k] = Some(sig);
                taken.push((k, sig));
            }
        }
        out
    })
}
