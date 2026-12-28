//! (0.68 cities) The great tree a city is known for (`Signature::GreatTree`): a trunk some 75 ft across inside its wall,
//! roots over the ground round it among the houses, a crown over the whole quarter. One a world at most, and none with
//! the world's `great_trees` off. Where it stands and how its roots run are a function of the generated settlements and
//! land alone, so the town (`town::great_tree`), the battlemap and the app all have the same one.

use super::signature::Signature;
use crate::World;
use crate::core::rng::{self, Pcg32};
use crate::model::biome::Biome;
use crate::t0::{T0, radii};

type P = [f64; 2];

/// How far its roots reach, its trunk's radius over the flare, and its crown's (ft).
pub const REACH_FT: f64 = 185.0;
pub const TRUNK_FT: f64 = 37.0;
pub const CROWN_FT: f64 = 215.0;
/// How far from the city's middle it stands (of its radius), and the least (ft).
const OUT: [f64; 4] = [0.3, 0.36, 0.42, 0.5];
const LEAST_OUT_FT: f64 = 460.0;
/// Clear of a river's bank, and the most the ground may fall across its roots (ft).
const RIVER_CLEAR_FT: f64 = 60.0;
const FALL_FT: f64 = 24.0;
/// Its great roots, and the steps each is laid in.
const ROOTS: usize = 8;
const STEPS: usize = 40;

/// A root from the trunk out: its line (world ft) and its half width along it.
#[derive(Clone, Debug)]
pub struct Root {
    pub line: Vec<P>,
    pub half: Vec<f64>,
}

#[derive(Clone, Debug)]
pub struct GreatTree {
    /// Its city's place in `T0::settlements`.
    pub town: usize,
    pub at: P,
    pub roots: Vec<Root>,
    pub seed: u64,
}

impl GreatTree {
    /// How far `p` is inside its wood (ft; below 0 outside): the trunk, or a root thicker than `thick` either side.
    pub fn inside(&self, p: P, thick: f64) -> f64 {
        let d = [p[0] - self.at[0], p[1] - self.at[1]];
        let off = crate::core::sqrt(d[0] * d[0] + d[1] * d[1]);
        let mut best = TRUNK_FT - off;
        if off > REACH_FT + 10.0 {
            return best;
        }
        for r in &self.roots {
            for k in 1..r.line.len() {
                if r.half[k - 1] < thick {
                    break;
                }
                let (a, b) = (r.line[k - 1], r.line[k]);
                let (u, d) = ([b[0] - a[0], b[1] - a[1]], [p[0] - a[0], p[1] - a[1]]);
                let t = ((d[0] * u[0] + d[1] * u[1]) / (u[0] * u[0] + u[1] * u[1]).max(1e-9)).clamp(0.0, 1.0);
                let o = [d[0] - t * u[0], d[1] - t * u[1]];
                best = best.max(r.half[k - 1] + (r.half[k] - r.half[k - 1]) * t - crate::core::sqrt(o[0] * o[0] + o[1] * o[1]));
            }
        }
        best
    }
}

/// A root of `len` ft from `from` the way `a`, winding, `half` ft thick either side where it starts.
fn root(rng: &mut Pcg32, from: P, a: f64, len: f64, half: f64, wind: f64) -> Root {
    let mut pts = vec![from];
    let (mut a, mut p) = (a, from);
    let turn = if rng.next_f64() < 0.5 { -1.0 } else { 1.0 };
    for i in 0..5 {
        p = [p[0] + libm::cos(a) * len / 5.0, p[1] + libm::sin(a) * len / 5.0];
        pts.push(p);
        a += turn * wind * if i % 2 == 0 { 1.0 } else { -1.0 } * (0.6 + 0.8 * rng.next_f64());
    }
    // (A smooth curve through them.)
    let at = |i: i64| pts[i.clamp(0, pts.len() as i64 - 1) as usize];
    let n = STEPS / 5;
    let mut line = Vec::with_capacity(STEPS + 1);
    for i in 0..5i64 {
        let (q0, q1, q2, q3) = (at(i - 1), at(i), at(i + 1), at(i + 2));
        for k in 0..n {
            let t = k as f64 / n as f64;
            let f = |j: usize| 0.5 * (2.0 * q1[j] + (q2[j] - q0[j]) * t + (2.0 * q0[j] - 5.0 * q1[j] + 4.0 * q2[j] - q3[j]) * t * t + (3.0 * q1[j] - q0[j] - 3.0 * q2[j] + q3[j]) * t * t * t);
            line.push([f(0), f(1)]);
        }
    }
    line.push(pts[5]);
    let half = (0..line.len()).map(|k| k as f64 / (line.len() - 1) as f64).map(|t| half * (1.0 - t) * (1.0 - 0.35 * t) + 0.5).collect();
    Root { line, half }
}

fn roots(at: P, seed: u64) -> Vec<Root> {
    let mut rng = Pcg32::new(seed, 71);
    let turn = rng.next_f64() * std::f64::consts::TAU;
    let mut out = Vec::new();
    for i in 0..ROOTS {
        let a = turn + (i as f64 + 0.4 * (rng.next_f64() - 0.5)) / ROOTS as f64 * std::f64::consts::TAU;
        let len = REACH_FT * (0.62 + 0.22 * rng.next_f64());
        let half = REACH_FT * (0.045 + 0.018 * rng.next_f64());
        let from = [at[0] + 0.5 * TRUNK_FT * libm::cos(a), at[1] + 0.5 * TRUNK_FT * libm::sin(a)];
        let main = root(&mut rng, from, a, len, half, 0.42);
        // (A fork or two off it.)
        for share in [0.42, 0.66] {
            if rng.next_f64() < 0.35 {
                continue;
            }
            let k = (share * STEPS as f64) as usize;
            let (p, q) = (main.line[k - 1], main.line[k + 1]);
            let side = if rng.next_f64() < 0.5 { -1.0 } else { 1.0 };
            let a = libm::atan2(q[1] - p[1], q[0] - p[0]) + side * (0.5 + 0.35 * rng.next_f64());
            let (l, h) = (len * (0.26 + 0.1 * rng.next_f64()), half * (1.0 - share) * 0.72);
            out.push(root(&mut rng, main.line[k], a, l, h, 0.35));
        }
        out.push(main);
    }
    out
}

/// The world's great trees: none, or its one (and any chosen by hand, `Edits.signatures`).
pub fn all<'a>(world: &World, t0: &'a T0) -> &'a [GreatTree] {
    t0.great_trees.get_or_init(|| super::signature::all(world, t0).iter().enumerate().filter(|(_, s)| **s == Some(Signature::GreatTree)).filter_map(|(k, _)| place(world, t0, k)).collect())
}

/// The world's great trees for the app: `[{town, x, y, reach, trunk, crown, seed, roots: [{line: [[x, y]], half: [ft]}]}]`,
/// a root's line in ft from the tree's middle.
pub fn json(world: &World, t0: &T0) -> serde_json::Value {
    let cut = |v: f64| crate::core::round(v * 100.0) / 100.0;
    serde_json::Value::Array(
        all(world, t0)
            .iter()
            .map(|t| {
                let roots: Vec<_> = t
                    .roots
                    .iter()
                    .map(|r| serde_json::json!({ "line": r.line.iter().map(|p| [cut(p[0] - t.at[0]), cut(p[1] - t.at[1])]).collect::<Vec<_>>(), "half": r.half.iter().map(|&h| cut(h)).collect::<Vec<_>>() }))
                    .collect();
                serde_json::json!({ "town": t.town, "x": cut(t.at[0]), "y": cut(t.at[1]), "reach": REACH_FT, "trunk": TRUNK_FT, "crown": CROWN_FT, "seed": t.seed as u32, "roots": roots })
            })
            .collect(),
    )
}

/// How well a great tree grows in `b`, 0 to 1.
fn grows(b: Biome) -> f64 {
    match b {
        Biome::TemperateRainforest | Biome::Jungle => 1.0,
        Biome::TemperateForest => 0.95,
        Biome::Swamp | Biome::Taiga => 0.7,
        Biome::Grassland | Biome::Savanna => 0.55,
        _ => 0.0,
    }
}

/// How well settlement `k` suits one, 0 to 1 (none where there is no room for it).
pub(super) fn suits(world: &World, t0: &T0, k: usize) -> Option<f64> {
    let s = &t0.settlements[k];
    let fit = grows(Biome::from_u8(t0.sample_biome(s.x, s.y, t0.biome_warp(s.x, s.y))[0]));
    (fit > 0.0 && place(world, t0, k).is_some()).then_some(fit)
}

/// Where settlement `k`'s would stand: the most level ground part way out from its middle, off the water, the rivers and
/// its own cliff.
fn place(world: &World, t0: &T0, k: usize) -> Option<GreatTree> {
    let s = &t0.settlements[k];
    if super::bluffs::towns(world, t0).iter().any(|c| c.town == k) {
        return None;
    }
    let key = rng::hash2(world.stream("lod.great_tree"), s.seed as i64, 0);
    let roll = |n: i64| rng::unit(rng::hash2(key, n, 1));
    let r = radii::urban_radius(s.tier, s.population);
    let e = REACH_FT + 30.0;
    let rivers: Vec<(P, f64)> = super::rivers::pieces(&t0.rivers, [s.x - r - e, s.y - r - e, s.x + r + e, s.y + r + e], &|w| 0.5 * w, 80.0, t0.cell_ft)
        .iter()
        .flat_map(|p| p.pts.iter().map(|q| (q.p, 0.5 * q.w)).collect::<Vec<_>>())
        .collect();
    let mut best: Option<(f64, P)> = None;
    for j in 0..16 {
        let a = std::f64::consts::TAU * (j as f64 + roll(1)) / 16.0;
        for (m, share) in OUT.into_iter().enumerate() {
            let off = share * r;
            let p = [s.x + off * libm::cos(a), s.y + off * libm::sin(a)];
            if off < LEAST_OUT_FT || off + e > 0.85 * r {
                continue;
            }
            let clear = |q: &(P, f64)| {
                let d = [q.0[0] - p[0], q.0[1] - p[1]];
                crate::core::sqrt(d[0] * d[0] + d[1] * d[1]) > e + q.1 + RIVER_CLEAR_FT
            };
            if !rivers.iter().all(clear) {
                continue;
            }
            let (mut lo, mut hi, mut dry) = (f64::MAX, f64::MIN, true);
            for c in 0..8 {
                let b = std::f64::consts::TAU * c as f64 / 8.0;
                let q = [p[0] + e * libm::cos(b), p[1] + e * libm::sin(b)];
                let h = t0.sample(q[0], q[1], 0.0);
                dry &= t0.sample_water(q[0], q[1]) <= crate::t0::hydro::DRY && h > world.params().sea_level_ft + 2.0;
                (lo, hi) = (lo.min(h), hi.max(h));
            }
            let score = roll(20 + 4 * j + m as i64) - (hi - lo) / FALL_FT - 1.5 * share;
            if dry && hi - lo <= FALL_FT && best.is_none_or(|b| score > b.0) {
                best = Some((score, p));
            }
        }
    }
    let at = best?.1;
    let seed = rng::hash2(key, 7, 0);
    Some(GreatTree { town: k, at, roots: roots(at, seed), seed })
}
