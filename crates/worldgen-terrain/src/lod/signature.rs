//! (0.68 cities) What each city is known for: its signature, the one idea its plan is built round (canals, a fort on
//! its bridge, an old wall inside it). Every city and metropolis has one, and about a third of the towns.
//!
//! Handed out in one pass over the world's own settlements, the most populous first: each takes what suits its land
//! best (`suits`), less what others have taken already, the more the nearer they are, so no two alike stand close.
//! A function of the generated world alone (`T0::settlements` and the land): a town added by hand is not among them,
//! so it changes no other's.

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
}

pub const ALL: [Signature; 9] = [
    Signature::Canals,
    Signature::Terraces,
    Signature::BridgeFort,
    Signature::Twins,
    Signature::OldWall,
    Signature::Citadel,
    Signature::Procession,
    Signature::Ruins,
    Signature::Foreigners,
];

/// Their names, in `ALL`'s order: as an edit keeps them.
pub const NAMES: [&str; 9] = ["canals", "terraces", "bridge_fort", "twins", "old_wall", "citadel", "procession", "ruins", "foreigners"];

impl Signature {
    pub fn name(self) -> &'static str {
        NAMES[self as usize]
    }
    pub fn parse(s: &str) -> Option<Signature> {
        NAMES.iter().position(|n| n.eq_ignore_ascii_case(s.trim())).map(|k| ALL[k])
    }
    /// What the town's card calls such a place.
    pub fn label(self) -> &'static str {
        ["Canal city", "Terraced city", "Bridge city", "Twin city", "Old-wall city", "Citadel city", "Temple city", "Half-ruined city", "City of two peoples"][self as usize]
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

/// How well `sig` suits settlement `k` on `land`, about 0 to 1; none where it can't be.
pub fn suits(world: &World, t0: &T0, k: usize, land: &Land, sig: Signature) -> Option<f64> {
    let s = &t0.settlements[k];
    let city = s.tier >= Tier::City;
    let water = s.coastal || land.river >= 30.0;
    let trade = matches!(s.reason, Reason::Harbour | Reason::Mouth | Reason::Crossroads | Reason::Crossing | Reason::Confluence);
    match sig {
        Signature::Canals => (water && land.span <= 30.0).then(|| 1.0 - land.span / 60.0),
        Signature::Terraces => (land.span >= 60.0).then(|| (land.span / 140.0).min(1.0)),
        Signature::BridgeFort => (land.river >= 60.0 && land.river_off < 0.7).then(|| 0.6 + (land.river / 600.0).min(0.4)),
        Signature::Twins => (city && land.river >= 30.0 && land.river_off < 0.4).then_some(0.85),
        Signature::OldWall => city.then_some(if s.tier == Tier::Metropolis { 0.75 } else { 0.5 }),
        // (On a rock of its own, `knolls`: a city's, whose castle it is.)
        Signature::Citadel => (city && super::knolls::place(world, t0, k).is_some()).then_some(if land.over >= 18.0 { 0.9 } else if land.cliff { 0.7 } else { 0.5 }),
        Signature::Procession => Some(if s.capital { 0.75 } else { 0.4 }),
        Signature::Ruins => Some(0.4),
        Signature::Foreigners => (city || trade).then_some(if trade || s.coastal { 0.7 } else { 0.3 }),
    }
}

/// Each settlement's signature, by its place in `T0::settlements`.
pub fn all<'a>(world: &World, t0: &'a T0) -> &'a [Option<Signature>] {
    t0.signatures.get_or_init(|| {
        let mut out: Vec<Option<Signature>> = vec![None; t0.settlements.len()];
        let roll = |k: usize, n: i64| rng::unit(rng::hash2(world.stream("signature"), t0.settlements[k].seed as i64, n));
        let mut order: Vec<usize> = (0..out.len()).filter(|&k| t0.settlements[k].tier >= Tier::City || (t0.settlements[k].tier == Tier::Town && roll(k, 0) < TOWN_SHARE)).collect();
        order.sort_by(|&a, &b| t0.settlements[b].population.cmp(&t0.settlements[a].population).then(a.cmp(&b)));
        let half = NEAR_SPAN * world.geom.map_w_ft;
        let mut taken: Vec<(usize, Signature)> = Vec::new();
        for k in order {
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
