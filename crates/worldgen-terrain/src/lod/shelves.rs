//! (0.68 cities) The hillside a terraced city stands on (`Signature::Terraces`), cut into level shelves a row of blocks
//! deep with a steep bank between each and the next. A closed-form change to the ground (the shelves less the slope they
//! replace, so never more than half a bank either way), eased out round the city; like the crags it is added to a tile
//! last and taken off its parent first. A function of the generated settlements alone.

use super::signature::Signature;
use crate::World;
use crate::core::noise::{Gradient, smoothstep};
use crate::core::rng;
use crate::core::tile::FINEST_SPACING_FT;
use crate::t0::{T0, radii};

type P = [f64; 2];

/// The hillsides it suits (height over length), and how much of the ground's rise and fall is one slope.
const GRADE: (f64, f64) = (0.04, 0.17);
const FIT: f64 = 0.55;
/// A bank's height (ft), and the depth of a shelf, least and most.
const BANK_FT: f64 = 16.0;
const SHELF_FT: (f64, f64) = (190.0, 380.0);
/// A bank's run for each foot it climbs: a rock face, but a street goes up it by steps (`town::stairs`).
const RUN: f64 = 0.8;
/// The street along a bank's foot has its middle this far out from it (ft).
pub const STREET_FT: f64 = 14.0;
/// How far the banks' lines wander (ft), and over what length.
const WAVER_FT: f64 = 24.0;
const WAVER_SPAN_FT: f64 = 620.0;
/// Where the shelves ease out into the hillside (of the city's radius).
const EASE: (f64, f64) = (0.85, 1.05);
/// The market's shelf (of the city's radius), and its most (ft).
const MIDDLE: (f64, f64) = (0.36, 420.0);
/// They start this far up from the water (ft).
const SHORE_FT: f64 = 90.0;
/// Ground this low over the water counts as the shore: a shelf's outer half is cut down (ft).
const LOW_FT: f64 = 12.0;

#[derive(Clone, Debug)]
pub struct Shelves {
    /// Its city's place in `T0::settlements`.
    pub town: usize,
    pub at: P,
    /// Uphill (a unit), and the hillside's slope.
    pub up: P,
    pub grade: f64,
    /// A shelf's depth, bank to bank (ft).
    pub depth: f64,
    /// The middle one's, which holds the market (ft).
    pub middle: f64,
    /// The city's radius (ft).
    pub radius: f64,
    /// How far up from its middle the lowest bank may be (ft).
    pub from: f64,
    seed: u64,
}

impl Shelves {
    /// A bank's height and its run (ft): the market's shelf's are higher.
    pub fn bank(&self) -> (f64, f64) {
        let rise = self.grade * self.depth;
        (rise, RUN * rise)
    }

    pub fn reach(&self) -> f64 {
        EASE.1 * self.radius
    }

    pub fn meets(&self, r: [f64; 4], s: f64) -> bool {
        let e = self.reach() + 3.0 * s;
        self.at[0] + e >= r[0] && self.at[0] - e <= r[2] && self.at[1] + e >= r[1] && self.at[1] - e <= r[3]
    }

    /// Its change to the ground at (x, y), as the finest terrain has it (ft).
    pub fn height(&self, x: f64, y: f64) -> f64 {
        Cut::new(self, FINEST_SPACING_FT).map_or(0.0, |mut c| c.at(x, y))
    }

    /// How far (x, y) is uphill of the middle of the nearest bank (ft, below 0 downhill of it); none off the shelves.
    pub fn bank_at(&self, x: f64, y: f64) -> Option<f64> {
        let mut c = Cut::new(self, FINEST_SPACING_FT)?;
        (c.on(x, y) > 0.25).then(|| c.bank(x, y).0)
    }

    /// The line the street along a bank's foot runs on, as `bank_at` has it (ft).
    pub fn street(&self) -> f64 {
        -(0.5 * self.bank().1 + STREET_FT)
    }
}

/// Shelves made ready to be read at one level.
pub struct Cut<'a> {
    k: &'a Shelves,
    share: f64,
    s: f64,
    waver: Gradient,
}

impl<'a> Cut<'a> {
    /// At samples `s` ft apart; None where they are too narrow to show.
    pub fn new(k: &'a Shelves, s: f64) -> Option<Cut<'a>> {
        let share = smoothstep(3.0, 8.0, k.depth / s);
        (share > 0.0).then(|| Cut { k, share, s, waver: Gradient::new(k.seed) })
    }

    /// The bank nearest (x, y): how far uphill of its middle that is, its rise, and the change to the ground (ft).
    fn bank(&mut self, x: f64, y: f64) -> (f64, f64, f64) {
        let k = self.k;
        let mut wave = |x: f64, y: f64| WAVER_FT * self.waver.at(x / WAVER_SPAN_FT, y / WAVER_SPAN_FT);
        let mid = wave(k.at[0], k.at[1]);
        let v = (x - k.at[0]) * k.up[0] + (y - k.at[1]) * k.up[1] + wave(x, y) - mid;
        // (Alike uphill and down from the middle of the market's shelf.)
        let (sign, v) = (if v < 0.0 { -1.0 } else { 1.0 }, crate::core::fabs(v));
        let n = crate::core::round((v - 0.5 * k.middle) / k.depth).max(0.0);
        let at = 0.5 * k.middle + n * k.depth;
        let below = if n > 0.0 { 0.5 * k.depth } else { 0.5 * k.middle };
        let rise = k.grade * (below + 0.5 * k.depth);
        let up = ((v - at) / (RUN * rise).max(2.0 * self.s)).clamp(-0.5, 0.5) + 0.5;
        (sign * (v - at), rise, sign * (k.grade * (at - below) + rise * up - k.grade * v))
    }

    /// How much of a shelf (x, y) has, 0 to 1.
    fn on(&self, x: f64, y: f64) -> f64 {
        let k = self.k;
        let (dx, dy) = (x - k.at[0], y - k.at[1]);
        let r = crate::core::sqrt(dx * dx + dy * dy) / k.radius;
        if r >= EASE.1 {
            return 0.0;
        }
        let v = dx * k.up[0] + dy * k.up[1];
        (1.0 - smoothstep(EASE.0, EASE.1, r)) * smoothstep(k.from, k.from + 0.5 * k.depth, v)
    }

    pub fn at(&mut self, x: f64, y: f64) -> f64 {
        let on = self.on(x, y);
        if on <= 0.0 {
            return 0.0;
        }
        self.share * on * self.bank(x, y).2
    }
}

/// The terraced cities' shelves.
pub fn all<'a>(world: &World, t0: &'a T0) -> &'a [Shelves] {
    t0.bluffs.shelves(|| super::signature::all(world, t0).iter().enumerate().filter(|(_, s)| **s == Some(Signature::Terraces)).filter_map(|(k, _)| place(world, t0, k)).collect())
}

/// Settlement `k`'s shelves, if it has them.
pub fn of_town<'a>(world: &World, t0: &'a T0, k: usize) -> Option<&'a Shelves> {
    all(world, t0).iter().find(|n| n.town == k)
}

/// How settlement `k`'s hillside would be cut: none on ground too level, too steep or too uneven, or by a river.
pub(super) fn place(world: &World, t0: &T0, k: usize) -> Option<Shelves> {
    let s = &t0.settlements[k];
    let r = radii::urban_radius(s.tier, s.population);
    let cliff = super::bluffs::towns(world, t0).iter().find(|c| c.town == k);
    let sea = world.params().sea_level_ft;
    // (On four rings, alike all round, so the plane's two slopes fit apart; what is dry of them.)
    let mut pts: Vec<(P, f64)> = Vec::new();
    let mut wet: Vec<P> = Vec::new();
    for share in [0.25, 0.5, 0.75, 1.0] {
        for n in 0..24 {
            let a = std::f64::consts::TAU * n as f64 / 24.0;
            let p = [share * r * libm::cos(a), share * r * libm::sin(a)];
            let (x, y) = (s.x + p[0], s.y + p[1]);
            let h = t0.sample(x, y, 0.0);
            if t0.sample_water(x, y) > crate::t0::hydro::DRY || h <= sea + LOW_FT {
                wet.push(p);
            } else {
                pts.push((p, h + cliff.map_or(0.0, |c| c.bluff.height(x, y))));
            }
        }
    }
    if pts.len() < 48 {
        return None;
    }
    let n = pts.len() as f64;
    let mid = pts.iter().fold([0.0; 3], |m, (p, h)| [m[0] + p[0] / n, m[1] + p[1] / n, m[2] + h / n]);
    let (mut xx, mut xy, mut yy, mut xh, mut yh, mut hh) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
    for (p, h) in &pts {
        let (x, y, h) = (p[0] - mid[0], p[1] - mid[1], h - mid[2]);
        (xx, xy, yy) = (xx + x * x, xy + x * y, yy + y * y);
        (xh, yh, hh) = (xh + x * h, yh + y * h, hh + h * h);
    }
    let det = xx * yy - xy * xy;
    if det < 1e-6 * xx * yy {
        return None;
    }
    let g = [(xh * yy - yh * xy) / det, (yh * xx - xh * xy) / det];
    let grade = crate::core::sqrt(g[0] * g[0] + g[1] * g[1]);
    if !(GRADE.0..=GRADE.1).contains(&grade) || (g[0] * xh + g[1] * yh) / hh.max(1e-9) < FIT {
        return None;
    }
    let up = [g[0] / grade, g[1] / grade];
    let from = wet.iter().map(|p| p[0] * up[0] + p[1] * up[1] + SHORE_FT).fold(-2.0 * r, f64::max);
    // (Water up the hillside: a lake above it, no shelves.)
    if from > 0.1 * r {
        return None;
    }
    let e = EASE.1 * r;
    let river = super::rivers::pieces(&t0.rivers, [s.x - e, s.y - e, s.x + e, s.y + e], &|w| 0.5 * w, 80.0, t0.cell_ft).iter().any(|p| {
        p.pts.iter().any(|q| {
            let d = [q.p[0] - s.x, q.p[1] - s.y];
            crate::core::sqrt(d[0] * d[0] + d[1] * d[1]) < e + 0.5 * q.w
        })
    });
    if river {
        return None;
    }
    let key = rng::hash2(world.stream("lod.shelves"), s.seed as i64, 0);
    let depth = (BANK_FT / grade).clamp(SHELF_FT.0, SHELF_FT.1);
    Some(Shelves { town: k, middle: (MIDDLE.0 * r).min(MIDDLE.1).max(depth), at: [s.x, s.y], up, grade, depth, radius: r, from, seed: rng::hash2(key, 7, 0) })
}
