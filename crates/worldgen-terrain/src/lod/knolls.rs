//! (0.68 cities) The rock a citadel city's castle stands on (`Signature::Citadel`): a knoll raised inside its wall,
//! sheer but for one side, where the ground slopes up to the gate from the market. Like the crags, a closed-form
//! height added to a tile last and taken off its parent first; a function of the generated settlements alone.

use super::signature::Signature;
use crate::World;
use crate::core::noise::{Gradient, smoothstep};
use crate::core::rng;
use crate::core::tile::FINEST_SPACING_FT;
use crate::t0::{T0, radii};

type P = [f64; 2];

/// The radius of its level top, how high it stands (least, and the most over that; ft).
const TOP_FT: f64 = 135.0;
const RISE_FT: (f64, f64) = (40.0, 16.0);
/// The gentle side's run for each foot it climbs, and between which cosines off its way it gives way to the cliff.
const RUN: f64 = 5.0;
const GENTLE: (f64, f64) = (0.78, 0.93);
/// The share of the height in the cliff; the rest is the debris under it.
const SHEER: f64 = 0.8;
/// How far from the city's middle it stands (of its radius), and the least (ft).
const OUT: [f64; 3] = [0.45, 0.5, 0.55];
const LEAST_OUT_FT: f64 = 500.0;
/// Clear of a river's bank (ft).
const RIVER_CLEAR_FT: f64 = 60.0;

#[derive(Clone, Debug)]
pub struct Knoll {
    /// Its city's place in `T0::settlements`.
    pub town: usize,
    pub at: P,
    pub top: f64,
    pub rise: f64,
    /// The way down its gentle side, toward the city's middle (a unit).
    pub way: P,
    /// How the ground under it climbs (ft a foot, along x and y), which its top takes off: it is level.
    pub tilt: P,
    seed: u64,
}

impl Knoll {
    /// How far its cliff and debris reach from the edge of its top (ft).
    pub fn foot(&self) -> f64 {
        0.95 * self.rise
    }

    pub fn reach(&self) -> f64 {
        1.1 * self.top + (RUN * self.rise).max(self.foot() + 30.0)
    }

    pub fn meets(&self, r: [f64; 4], s: f64) -> bool {
        let e = self.reach() + 3.0 * s;
        self.at[0] + e >= r[0] && self.at[0] - e <= r[2] && self.at[1] + e >= r[1] && self.at[1] - e <= r[3]
    }

    /// Its height over the ground at (x, y), as the finest terrain has it (ft).
    pub fn height(&self, x: f64, y: f64) -> f64 {
        Raised::new(self, FINEST_SPACING_FT).map_or(0.0, |mut r| r.at(x, y))
    }
}

/// A knoll made ready to be read at one level.
pub struct Raised<'a> {
    k: &'a Knoll,
    share: f64,
    s: f64,
    bays: Gradient,
}

impl<'a> Raised<'a> {
    /// At samples `s` ft apart; None where it is too small to show.
    pub fn new(k: &'a Knoll, s: f64) -> Option<Raised<'a>> {
        let share = smoothstep(2.0, 5.0, 2.0 * k.top / s);
        (share > 0.0).then(|| Raised { k, share, s, bays: Gradient::new(k.seed) })
    }

    pub fn at(&mut self, x: f64, y: f64) -> f64 {
        let k = self.k;
        let (dx, dy) = (x - k.at[0], y - k.at[1]);
        let r = crate::core::sqrt(dx * dx + dy * dy);
        if r > k.reach() + 3.0 * self.s {
            return 0.0;
        }
        let gentle = if r > 1.0 { smoothstep(GENTLE.0, GENTLE.1, (dx * k.way[0] + dy * k.way[1]) / r) } else { 0.0 };
        // (The brow wanders in and out; only the cliff has noses and clefts.)
        let bay = (0.09 * k.top * self.bays.at(x / 120.0, y / 120.0)).max(-0.06 * k.top);
        let d = r - k.top - bay;
        // (Past its edge no more of the tilt than there.)
        let near = (1.1 * k.top / r.max(1.0)).min(1.0);
        let rise = (k.rise - near * (dx * k.tilt[0] + dy * k.tilt[1])).max(0.3 * k.rise);
        if d <= 0.0 {
            return self.share * rise;
        }
        let slope = {
            let t = (1.0 - d / (RUN * k.rise)).max(0.0);
            t * t * (3.0 - 2.0 * t)
        };
        let cliff = {
            let (face, apron) = ((2.4 * self.s).max(0.3 * k.rise), (3.0 * self.s).max(0.65 * k.rise));
            let nose = (0.5 + 0.9 * self.bays.at(x / 47.0 + 7.7, y / 47.0)).clamp(0.0, 1.0);
            let d = (d - 14.0 * nose * smoothstep(0.0, 10.0, d)).max(0.0);
            let foot = (1.0 - d / (face + apron)).max(0.0);
            SHEER * (1.0 - smoothstep(0.0, face, d)) + (1.0 - SHEER) * foot * foot
        };
        self.share * rise * (gentle * slope + (1.0 - gentle) * cliff)
    }
}

/// The citadel cities' knolls.
pub fn all<'a>(world: &World, t0: &'a T0) -> &'a [Knoll] {
    t0.bluffs.knolls(|| super::signature::all(world, t0).iter().enumerate().filter(|(_, s)| **s == Some(Signature::Citadel)).filter_map(|(k, _)| place(world, t0, k)).collect())
}

/// Settlement `k`'s knoll, if there is one.
pub fn of_town<'a>(world: &World, t0: &'a T0, k: usize) -> Option<&'a Knoll> {
    all(world, t0).iter().find(|n| n.town == k)
}

/// Where settlement `k`'s would stand: on the highest ground part way out from its middle, off the water and the rivers.
pub(super) fn place(world: &World, t0: &T0, k: usize) -> Option<Knoll> {
    let s = &t0.settlements[k];
    let key = rng::hash2(world.stream("lod.knolls"), s.seed as i64, 0);
    let roll = |n: i64| rng::unit(rng::hash2(key, n, 1));
    let r = radii::urban_radius(s.tier, s.population);
    let mut n = Knoll { town: k, at: [s.x, s.y], top: TOP_FT, rise: RISE_FT.0 + RISE_FT.1 * roll(0), way: [1.0, 0.0], tilt: [0.0, 0.0], seed: rng::hash2(key, 7, 0) };
    let e = n.reach();
    let rivers: Vec<(P, f64)> = super::rivers::pieces(&t0.rivers, [s.x - r - e, s.y - r - e, s.x + r + e, s.y + r + e], &|w| 0.5 * w, 80.0, t0.cell_ft)
        .iter()
        .flat_map(|p| p.pts.iter().map(|q| (q.p, 0.5 * q.w)).collect::<Vec<_>>())
        .collect();
    let mut best: Option<(f64, P, P)> = None;
    for j in 0..16 {
        let a = std::f64::consts::TAU * (j as f64 + roll(1)) / 16.0;
        let out = [libm::cos(a), libm::sin(a)];
        for (m, share) in OUT.into_iter().enumerate() {
            let off = share * r;
            let p = [s.x + off * out[0], s.y + off * out[1]];
            let dry = |q: P| t0.sample_water(q[0], q[1]) <= crate::t0::hydro::DRY && t0.sample(q[0], q[1], 0.0) > world.params().sea_level_ft + 2.0;
            let clear = |q: &(P, f64)| {
                let d = [q.0[0] - p[0], q.0[1] - p[1]];
                crate::core::sqrt(d[0] * d[0] + d[1] * d[1]) > n.top + n.foot() + 30.0 + q.1 + RIVER_CLEAR_FT
            };
            if off < LEAST_OUT_FT || !(0..8).all(|c| { let b = std::f64::consts::TAU * c as f64 / 8.0; dry([p[0] + e * libm::cos(b), p[1] + e * libm::sin(b)]) }) || !rivers.iter().all(clear) {
                continue;
            }
            let score = t0.sample(p[0], p[1], 0.0) + 6.0 * roll(20 + 3 * j + m as i64);
            if best.is_none_or(|b| score > b.0) {
                best = Some((score, p, [-out[0], -out[1]]));
            }
        }
    }
    let (_, at, way) = best?;
    (n.at, n.way) = (at, way);
    // (The ground there with the city's own cliff's slope.)
    let cliff = super::bluffs::towns(world, t0).iter().find(|c| c.town == k);
    let ground = |x: f64, y: f64| t0.sample(at[0] + x, at[1] + y, 0.0) + cliff.map_or(0.0, |c| c.bluff.height(at[0] + x, at[1] + y));
    n.tilt = [(ground(n.top, 0.0) - ground(-n.top, 0.0)) / (2.0 * n.top), (ground(0.0, n.top) - ground(0.0, -n.top)) / (2.0 * n.top)];
    Some(n)
}
