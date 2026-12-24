//! Roads at every zoom level: the T0 road control points (grade-profiled) with a spatial
//! index, evaluated as Catmull-Rom curves plus a gentle sideways wander; per-tile pieces;
//! and cut/fill carving of the road bed.
//!
//! The curve is the same at every level that carves (the wander's shortest wavelength is
//! resolved at all carving spacings), so fine tiles keep the road where coarse ones put it.

use crate::core::geom::{dist, seg_dist};
use crate::core::noise::{gradient2, smoothstep};
use crate::core::rng::hash2;
use crate::t0::roads::RoadClass;

#[derive(Clone, Debug)]
pub struct RoadCurve {
    pub class: RoadClass,
    /// Control points (ft) and road surface elevation (ft) at each.
    pub pts: Vec<[f64; 2]>,
    pub z: Vec<f32>,
    /// Wander weight per control point (0 on switchback legs).
    pub wander: Vec<f32>,
    pub seed: u64,
    /// Cumulative chord length (ft) at each control point.
    pub s: Vec<f64>,
    /// The sketch's road stroke it follows, if drawn.
    pub stroke: Option<u32>,
}

/// Broad sweeps and gentle bends (in T0 cells) and short kinks (ft).
const SWEEP_AMP_CELLS: f64 = 0.8;
const SWEEP_WAVELENGTH_CELLS: f64 = 14.0;
const BEND_AMP_CELLS: f64 = 0.22;
const BEND_WAVELENGTH_CELLS: f64 = 4.0;
const KINK_AMP_FT: f64 = 70.0;
const KINK_WAVELENGTH_FT: f64 = 1_600.0;

impl RoadCurve {
    pub fn new(class: RoadClass, pts: Vec<[f64; 2]>, z: Vec<f32>, wander: Vec<f32>, seed: u64) -> RoadCurve {
        let mut s = vec![0.0; pts.len()];
        for k in 1..pts.len() {
            let (a, b) = (pts[k - 1], pts[k]);
            s[k] = s[k - 1] + crate::core::sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]));
        }
        RoadCurve { class, pts, z, wander, seed, s, stroke: None }
    }

    /// The same, following drawn road `stroke`.
    pub fn drawn(mut self, stroke: Option<u32>) -> RoadCurve {
        self.stroke = stroke;
        self
    }

    /// Point on segment `k` at parameter `t`: centripetal Catmull-Rom through the control
    /// points (no loops or cusps where a short segment follows a long one), offset along the
    /// normal by the wander (tapered to zero at both ends so junctions meet).
    pub fn eval(&self, k: usize, t: f64, spacing: f64, cell_ft: f64) -> RoadPoint {
        let n = self.pts.len();
        let p = |i: isize| self.pts[i.clamp(0, n as isize - 1) as usize];
        let ki = k as isize;
        let (p0, p1, p2, p3) = (p(ki - 1), p(ki), p(ki + 1), p(ki + 2));
        // Knot intervals: the square roots of the chord lengths (zero past either end).
        let chord = |i: usize| if i >= 1 && i < n { crate::core::sqrt(self.s[i] - self.s[i - 1]) } else { 0.0 };
        let (d0, d1, d2) = (chord(k), chord(k + 1).max(1e-9), chord(k + 2));
        // Hermite tangents (per unit t) at p1 and p2, through a–b–c with knot intervals da, db;
        // at an end (a repeated point) the uniform one.
        let tangent = |a: f64, b: f64, c: f64, da: f64, db: f64| {
            if da < 1e-9 || db < 1e-9 { 0.5 * (c - a) } else { d1 * ((b - a) / da - (c - a) / (da + db) + (c - b) / db) }
        };
        let m1 = [tangent(p0[0], p1[0], p2[0], d0, d1), tangent(p0[1], p1[1], p2[1], d0, d1)];
        let m2 = [tangent(p1[0], p2[0], p3[0], d1, d2), tangent(p1[1], p2[1], p3[1], d1, d2)];
        let (t2, t3) = (t * t, t * t * t);
        let (h00, h10, h01, h11) = (2.0 * t3 - 3.0 * t2 + 1.0, t3 - 2.0 * t2 + t, 3.0 * t2 - 2.0 * t3, t3 - t2);
        let (g00, g10, g01, g11) = (6.0 * t2 - 6.0 * t, 3.0 * t2 - 4.0 * t + 1.0, 6.0 * t - 6.0 * t2, 3.0 * t2 - 2.0 * t);
        let base = [h00 * p1[0] + h10 * m1[0] + h01 * p2[0] + h11 * m2[0], h00 * p1[1] + h10 * m1[1] + h01 * p2[1] + h11 * m2[1]];
        let (tx, ty) = (g00 * p1[0] + g10 * m1[0] + g01 * p2[0] + g11 * m2[0], g00 * p1[1] + g10 * m1[1] + g01 * p2[1] + g11 * m2[1]);
        let tl = crate::core::sqrt(tx * tx + ty * ty).max(1e-9);
        let nrm = [-ty / tl, tx / tl];
        let s = self.s[k] + (self.s[k + 1] - self.s[k]) * t;
        let total = self.s[n - 1];
        let wt = (self.wander[k] as f64 + (self.wander[k + 1] - self.wander[k]) as f64 * t)
            * smoothstep(0.0, 0.6 * cell_ft, s)
            * smoothstep(0.0, 0.6 * cell_ft, total - s);
        let mut off = 0.0;
        if wt > 0.0 {
            let sweep_len = SWEEP_WAVELENGTH_CELLS * cell_ft;
            // Sweeps need room: fade them in over the first/last sweep half-wavelength.
            let room = smoothstep(0.0, 0.5 * sweep_len, s) * smoothstep(0.0, 0.5 * sweep_len, total - s);
            off += room * SWEEP_AMP_CELLS * cell_ft * gradient2(self.seed ^ 0x3c, s / sweep_len, 0.19);
            let bend_len = BEND_WAVELENGTH_CELLS * cell_ft;
            off += BEND_AMP_CELLS * cell_ft * gradient2(self.seed, s / bend_len, 0.37);
            let resolve = 1.0 - smoothstep(0.12, 0.35, spacing / KINK_WAVELENGTH_FT);
            off += resolve * KINK_AMP_FT * gradient2(self.seed ^ 0x5a, s / KINK_WAVELENGTH_FT, 0.71);
            off *= wt;
        }
        // (Roadmap 7 item 168) The surface climbs evenly along the curve, not along its parameter
        // (whose pace changes through a segment): the profile's grade holds at every sample, not
        // only from point to point. Arc length by three-point Gauss on the base curve's speed.
        let speed = |t: f64| {
            let (t2, g) = (t * t, |a: f64, b: f64, c: f64, d: f64| a * p1[0] + b * m1[0] + c * p2[0] + d * m2[0]);
            let (a, b, c, d) = (6.0 * t2 - 6.0 * t, 3.0 * t2 - 4.0 * t + 1.0, 6.0 * t - 6.0 * t2, 3.0 * t2 - 2.0 * t);
            let (gx, gy) = (g(a, b, c, d), a * p1[1] + b * m1[1] + c * p2[1] + d * m2[1]);
            crate::core::sqrt(gx * gx + gy * gy)
        };
        let arc = |t: f64| {
            const X: f64 = 0.774_596_669_241_483_4;
            0.5 * t * (5.0 / 9.0 * speed(0.5 * t * (1.0 - X)) + 8.0 / 9.0 * speed(0.5 * t) + 5.0 / 9.0 * speed(0.5 * t * (1.0 + X)))
        };
        let whole = arc(1.0);
        let frac = if whole > 1e-9 && t > 0.0 && t < 1.0 { (arc(t) / whole).clamp(0.0, 1.0) } else { t };
        let z = self.z[k] as f64 + (self.z[k + 1] - self.z[k]) as f64 * frac;
        RoadPoint { p: [base[0] + nrm[0] * off, base[1] + nrm[1] * off], z }
    }
}

/// A road's seed, from where it runs (its ends, ft), not its place in the network: one road more
/// or less elsewhere changes no other.
pub fn road_seed(world_seed: u64, pts: &[[f64; 2]]) -> u64 {
    let (a, b) = (pts.first().copied().unwrap_or_default(), pts.last().copied().unwrap_or_default());
    hash2(hash2(world_seed, (a[0] / 10.0) as i64, (a[1] / 10.0) as i64), (b[0] / 10.0) as i64, (b[1] / 10.0) as i64 ^ 0x20AD)
}

#[derive(Clone)]
pub struct RoadNet {
    pub roads: Vec<RoadCurve>,
    bin_ft: f64,
    bins_w: usize,
    bins_h: usize,
    bins: Vec<Vec<(u32, u32)>>,
    cell_ft: f64,
}

/// Embankment / cutting side slope (rise per run): a grassed bank, not a wall.
const SIDE_SLOPE: f64 = 0.5;
/// Road beds only matter where samples are this fine.
pub const CARVE_MAX_SPACING_FT: f64 = 160.0;

impl RoadNet {
    pub fn new(roads: Vec<RoadCurve>, map_w_ft: f64, map_h_ft: f64, cell_ft: f64) -> RoadNet {
        let bin_ft = cell_ft * 8.0;
        let bins_w = (map_w_ft / bin_ft).ceil() as usize + 1;
        let bins_h = (map_h_ft / bin_ft).ceil() as usize + 1;
        let mut bins = vec![Vec::new(); bins_w * bins_h];
        // Curve overshoot + wander stay within this of the chords.
        let pad = (SWEEP_AMP_CELLS + BEND_AMP_CELLS + 0.3) * cell_ft;
        for (ri, r) in roads.iter().enumerate() {
            for k in 0..r.pts.len().saturating_sub(1) {
                let (a, b) = (r.pts[k], r.pts[k + 1]);
                let (x0, x1) = ((a[0].min(b[0]) - pad) / bin_ft, (a[0].max(b[0]) + pad) / bin_ft);
                let (y0, y1) = ((a[1].min(b[1]) - pad) / bin_ft, (a[1].max(b[1]) + pad) / bin_ft);
                for by in (y0.floor().max(0.0) as usize)..=((y1.floor().max(0.0) as usize).min(bins_h - 1)) {
                    for bx in (x0.floor().max(0.0) as usize)..=((x1.floor().max(0.0) as usize).min(bins_w - 1)) {
                        bins[by * bins_w + bx].push((ri as u32, k as u32));
                    }
                }
            }
        }
        RoadNet { roads, bin_ft, bins_w, bins_h, bins, cell_ft }
    }

    pub fn segments_near(&self, rect: [f64; 4], pad: f64) -> Vec<(u32, u32)> {
        let bx0 = ((rect[0] - pad) / self.bin_ft).floor().max(0.0) as usize;
        let by0 = ((rect[1] - pad) / self.bin_ft).floor().max(0.0) as usize;
        let bx1 = (((rect[2] + pad) / self.bin_ft).floor().max(0.0) as usize).min(self.bins_w - 1);
        let by1 = (((rect[3] + pad) / self.bin_ft).floor().max(0.0) as usize).min(self.bins_h - 1);
        let mut out = Vec::new();
        for by in by0.min(by1)..=by1 {
            for bx in bx0.min(bx1)..=bx1 {
                out.extend_from_slice(&self.bins[by * self.bins_w + bx]);
            }
        }
        out.sort_unstable();
        out.dedup();
        out
    }
}

impl RoadNet {
    /// Nearest point (ft) of any road curve within `reach` of (x, y).
    pub fn nearest_point(&self, x: f64, y: f64, reach: f64) -> Option<(f64, f64)> {
        let mut best: Option<(f64, [f64; 2])> = None;
        for (ri, k) in self.segments_near([x - reach, y - reach, x + reach, y + reach], 0.0) {
            let r = &self.roads[ri as usize];
            let n = ((r.s[k as usize + 1] - r.s[k as usize]) / 50.0).ceil().clamp(1.0, 400.0) as usize;
            for j in 0..=n {
                let p = r.eval(k as usize, j as f64 / n as f64, 5.0, self.cell_ft).p;
                let d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
                if best.is_none_or(|b| d < b.0) {
                    best = Some((d, p));
                }
            }
        }
        best.map(|(_, p)| (p[0], p[1]))
    }
}

#[derive(Clone, Copy, Debug)]
pub struct RoadPoint {
    pub p: [f64; 2],
    pub z: f64,
}

#[derive(Clone)]
pub struct RoadPiece {
    pub class: RoadClass,
    pub pts: Vec<RoadPoint>,
    /// (Roadmap 6 R5) The stretch it is part of (index in `RoadNet::roads`); `u32::MAX` for a
    /// created settlement's link (`t0::made`). Never drawn or hashed: only what removal asks.
    pub road: u32,
}

/// Where a road crosses a river (both as sampled for a tile): the point, the road's unit
/// direction, the river's width there, the sine of the crossing angle (≥ 0.35), the water
/// level, the road's class and how it crosses.
#[derive(Clone, Copy, Debug)]
pub struct RiverCrossing {
    pub at: [f64; 2],
    pub u: [f64; 2],
    pub w: f64,
    pub sin: f64,
    pub z: f64,
    pub class: RoadClass,
    pub kind: crate::t0::roads::CrossingKind,
}

impl RiverCrossing {
    /// Half the road's run over the channel.
    pub fn half_span(&self) -> f64 {
        0.5 * self.w / self.sin
    }
    /// Whether `p` lies on the road where it crosses the channel (a few feet beyond either way).
    pub fn covers(&self, p: [f64; 2]) -> bool {
        let (a, x) = self.local(p);
        a.abs() <= self.half_span() + 8.0 && x.abs() <= 0.5 * self.class.width_ft() + 5.0
    }
    /// (along the road, across it) from the crossing point to `p`.
    pub fn local(&self, p: [f64; 2]) -> (f64, f64) {
        let (dx, dy) = (p[0] - self.at[0], p[1] - self.at[1]);
        (dx * self.u[0] + dy * self.u[1], -dx * self.u[1] + dy * self.u[0])
    }
}

/// Every intersection of a road piece with a river piece's centre line.
pub fn river_crossings(roads: &[RoadPiece], rivers: &[crate::lod::rivers::Piece]) -> Vec<RiverCrossing> {
    let bbox = |pts: &mut dyn Iterator<Item = [f64; 2]>| pts.fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |b, p| [b[0].min(p[0]), b[1].min(p[1]), b[2].max(p[0]), b[3].max(p[1])]);
    let apart = |a: &[f64; 4], b: &[f64; 4]| a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3];
    let river_boxes: Vec<[f64; 4]> = rivers.iter().map(|r| bbox(&mut r.pts.iter().map(|c| c.p))).collect();
    let mut out = Vec::new();
    for piece in roads {
        let road_box = bbox(&mut piece.pts.iter().map(|c| c.p));
        let near: Vec<&crate::lod::rivers::Piece> = rivers.iter().zip(&river_boxes).filter(|(_, b)| !apart(&road_box, b)).map(|(r, _)| r).collect();
        if near.is_empty() {
            continue;
        }
        for rs in piece.pts.windows(2) {
            let (a, b) = (rs[0].p, rs[1].p);
            let (rx, ry) = (b[0] - a[0], b[1] - a[1]);
            let rl = crate::core::sqrt(rx * rx + ry * ry);
            if rl < 1e-6 {
                continue;
            }
            let seg_box = [a[0].min(b[0]), a[1].min(b[1]), a[0].max(b[0]), a[1].max(b[1])];
            for river in &near {
                for vs in river.pts.windows(2) {
                    let (c, d) = (vs[0].p, vs[1].p);
                    if apart(&seg_box, &[c[0].min(d[0]), c[1].min(d[1]), c[0].max(d[0]), c[1].max(d[1])]) {
                        continue;
                    }
                    let (sx, sy) = (d[0] - c[0], d[1] - c[1]);
                    let den = rx * sy - ry * sx;
                    if den.abs() < 1e-9 {
                        continue;
                    }
                    let t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
                    let v = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
                    if !(0.0..1.0).contains(&t) || !(0.0..1.0).contains(&v) {
                        continue;
                    }
                    let sl = crate::core::sqrt(sx * sx + sy * sy).max(1e-9);
                    let w = vs[0].w + (vs[1].w - vs[0].w) * v;
                    out.push(RiverCrossing {
                        at: [a[0] + rx * t, a[1] + ry * t],
                        u: [rx / rl, ry / rl],
                        w,
                        sin: (den / (rl * sl)).abs().max(0.35),
                        z: vs[0].z + (vs[1].z - vs[0].z) * v,
                        class: piece.class,
                        kind: crate::t0::roads::crossing_kind(piece.class, w),
                    });
                }
            }
        }
    }
    out
}

/// The most a battlemap road chord turns (radians), and the most parts one step splits into.
const MAX_CHORD_TURN: f64 = 0.06;
const MAX_CHORD_SPLIT: usize = 16;

/// Road polylines near a rectangle, resampled at about `spacing` (never coarser than the
/// stored points), consecutive segments of one road joined into one piece.
pub fn pieces(net: &RoadNet, rect: [f64; 4], pad: f64, spacing: f64) -> Vec<RoadPiece> {
    let near = net.segments_near(rect, pad);
    let mut out: Vec<RoadPiece> = Vec::new();
    let mut i = 0;
    while i < near.len() {
        let (ri, k0) = near[i];
        let mut k1 = k0;
        while i + 1 < near.len() && near[i + 1].0 == ri && near[i + 1].1 == k1 + 1 {
            i += 1;
            k1 += 1;
        }
        i += 1;
        let r = &net.roads[ri as usize];
        // Enough points to follow the curve (bends, kinks) without over-sampling; levels too
        // coarse to carve only need half their sample spacing. Samples sit at multiples of
        // the step along the whole road (the same in every tile), plus the run's ends.
        let step = if spacing > CARVE_MAX_SPACING_FT { 0.5 * spacing } else { spacing.max(KINK_WAVELENGTH_FT / 12.0).min(net.cell_ft / 6.0) };
        let (k0, k1) = (k0 as usize, k1 as usize);
        let (s0, s1) = (r.s[k0], r.s[k1 + 1]);
        let total = r.s[r.pts.len() - 1];
        // The curve at distance `d` along the road (its segment found from `k` on, either way;
        // past the run too, so what a step looks at is the same whichever tile asks).
        let last = r.pts.len() - 2;
        let mut k = k0;
        let mut at = |d: f64| {
            let d = d.clamp(0.0, total);
            while k < last && r.s[k + 1] <= d {
                k += 1;
            }
            while k > 0 && r.s[k] > d {
                k -= 1;
            }
            let t = (d - r.s[k]) / (r.s[k + 1] - r.s[k]).max(1e-9);
            r.eval(k, t.clamp(0.0, 1.0), spacing, net.cell_ft)
        };
        if spacing > CARVE_MAX_SPACING_FT {
            let mut pts: Vec<RoadPoint> = vec![r.eval(k0, 0.0, spacing, net.cell_ft)];
            let mut m = crate::core::floor(s0 / step) as i64 + 1;
            while (m as f64 * step) < s1 {
                pts.push(at(m as f64 * step));
                m += 1;
            }
            pts.push(r.eval(k1, 1.0, spacing, net.cell_ft));
            if pts.len() >= 2 {
                out.push(RoadPiece { class: r.class, pts, road: ri });
            }
            continue;
        }
        // (Roadmap 7 P5) Where beds are carved (battlemaps), the road is the smooth curve the map
        // draws: a centripetal Catmull-Rom through the curve's samples at the step's multiples
        // (and its ends), so the control points' short jitter, which the map's samples step over,
        // stays out too. A step that bends is split so no chord turns more than `MAX_CHORD_TURN`;
        // how many parts depends only on the step's own samples, so every tile splits it alike.
        let jb = crate::core::floor(s0 / step) as i64 - 1;
        let samples: Vec<RoadPoint> = (jb..=crate::core::floor(s1 / step) as i64 + 3).map(|j| at((j as f64 * step).min(total))).collect();
        let base = |j: i64| samples[(j - jb) as usize];
        // Point on the step from sample `m` at fraction `t` (of the step, or of what is left of the road).
        let smooth = |m: i64, t: f64| -> RoadPoint {
            let (b0, b1, b2, b3) = (base(m - 1), base(m), base(m + 1), base(m + 2));
            let chord = |a: RoadPoint, b: RoadPoint| crate::core::sqrt(dist(a.p, b.p));
            let (d0, d1, d2) = (chord(b0, b1), chord(b1, b2).max(1e-9), chord(b2, b3));
            let tangent = |a: f64, b: f64, c: f64, da: f64, db: f64| {
                if da < 1e-6 || db < 1e-6 { 0.5 * (c - a) } else { d1 * ((b - a) / da - (c - a) / (da + db) + (c - b) / db) }
            };
            let m1 = [tangent(b0.p[0], b1.p[0], b2.p[0], d0, d1), tangent(b0.p[1], b1.p[1], b2.p[1], d0, d1)];
            let m2 = [tangent(b1.p[0], b2.p[0], b3.p[0], d1, d2), tangent(b1.p[1], b2.p[1], b3.p[1], d1, d2)];
            let (t2, t3) = (t * t, t * t * t);
            let (h00, h10, h01, h11) = (2.0 * t3 - 3.0 * t2 + 1.0, t3 - 2.0 * t2 + t, 3.0 * t2 - 2.0 * t3, t3 - t2);
            RoadPoint {
                p: [h00 * b1.p[0] + h10 * m1[0] + h01 * b2.p[0] + h11 * m2[0], h00 * b1.p[1] + h10 * m1[1] + h01 * b2.p[1] + h11 * m2[1]],
                z: b1.z + (b2.z - b1.z) * t,
            }
        };
        // The step holding distance `d` and the fraction of it.
        let place = |d: f64| {
            let m = crate::core::floor(d / step) as i64;
            let (a, b) = (m as f64 * step, ((m + 1) as f64 * step).min(total));
            (m, ((d - a) / (b - a).max(1e-9)).clamp(0.0, 1.0))
        };
        let split = |m: i64| -> usize {
            let (a, mid, b) = (base(m), smooth(m, 0.5), base(m + 1));
            let (u, v) = ([mid.p[0] - a.p[0], mid.p[1] - a.p[1]], [b.p[0] - mid.p[0], b.p[1] - mid.p[1]]);
            let turn = libm::atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]).abs();
            // The half chords turn about half the step's whole turn.
            (crate::core::ceil(2.0 * turn / MAX_CHORD_TURN) as usize).clamp(1, MAX_CHORD_SPLIT)
        };
        let (m0, f0) = place(s0);
        let mut pts: Vec<RoadPoint> = vec![smooth(m0, f0)];
        let mut m = m0;
        loop {
            let d = m as f64 * step;
            if d >= s1 {
                break;
            }
            let n = split(m);
            for i in 0..n {
                let e = d + (((m + 1) as f64 * step).min(total) - d) * i as f64 / n as f64;
                if e > s0 && e < s1 {
                    pts.push(smooth(m, i as f64 / n as f64));
                }
            }
            m += 1;
        }
        let (m1, f1) = place(s1);
        pts.push(if s1 >= total { base(m1 + 1) } else { smooth(m1, f1) });
        if pts.len() >= 2 {
            out.push(RoadPiece { class: r.class, pts, road: ri });
        }
    }
    out
}

/// How far either way of a bridge's middle (ft) its square run (deck, landings, the road's
/// way on) and the ease back to the curve beyond may reach: `square_bridges` moves no point
/// farther than this from a crossing, and looks at the road no farther than this either way.
/// (A king's road bridges any river: 250 ft wide at the shallowest crossing angle and more.)
pub const BRIDGE_SQUARE_REACH_FT: f64 = 600.0;

/// (Roadmap 7 P5) Each bridge carries its road straight: over the channel, the deck's landings
/// and a road's width on, the road runs on the chord of its own curve across that run (through
/// the crossing's middle), then curves back onto its line on a cubic that leaves the run on
/// its heading and meets the line on the line's (no corner either end). The deck is laid along
/// the squared road (`RiverCrossing::u`), so road and deck meet square and centred. Points move
/// by their distance along the road from the crossing (the surface level stays their own). A
/// pure function of the pieces and the river pieces (sampled the same in every tile), as long
/// as each piece runs `BRIDGE_SQUARE_REACH_FT` past every crossing that moves its points.
pub fn square_bridges(pieces: &mut [RoadPiece], rivers: &[crate::lod::rivers::Piece]) {
    for piece in pieces.iter_mut() {
        let crossings: Vec<RiverCrossing> = river_crossings(std::slice::from_ref(piece), rivers).into_iter().filter(|c| c.kind == crate::t0::roads::CrossingKind::Bridge).collect();
        let deck = piece.class.width_ft() + 4.0;
        let mut done: Vec<[f64; 2]> = Vec::new();
        for c in &crossings {
            let cos = crate::core::sqrt((1.0 - c.sin * c.sin).max(0.0));
            let ease0 = (4.0 * c.class.width_ft()).clamp(80.0, 150.0);
            let core = (c.half_span() + (0.5 * deck * cos + 4.0) / c.sin + 8.0 + c.class.width_ft()).min(BRIDGE_SQUARE_REACH_FT - ease0);
            // Braided channels: the first crossing's run carries the road over the others.
            if done.iter().any(|&p| dist(p, c.at) < BRIDGE_SQUARE_REACH_FT) {
                continue;
            }
            done.push(c.at);
            // Distance along the piece at each point, and the line as it is (point and level at a
            // distance along it, clamped to the piece; unit heading).
            let n = piece.pts.len();
            let mut along = vec![0.0; n];
            for k in 1..n {
                along[k] = along[k - 1] + dist(piece.pts[k - 1].p, piece.pts[k].p);
            }
            let line = piece.pts.clone();
            let total = along[n - 1];
            let at = |d: f64| -> RoadPoint {
                let d = d.clamp(0.0, total);
                let k = along.partition_point(|&s| s <= d).clamp(1, n - 1);
                let t = ((d - along[k - 1]) / (along[k] - along[k - 1]).max(1e-9)).clamp(0.0, 1.0);
                let (a, b) = (line[k - 1], line[k]);
                RoadPoint { p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t], z: a.z + (b.z - a.z) * t }
            };
            let unit = |v: [f64; 2]| {
                let l = crate::core::sqrt(v[0] * v[0] + v[1] * v[1]).max(1e-9);
                [v[0] / l, v[1] / l]
            };
            // Where along the piece the crossing is.
            let Some(sc) = line.windows(2).zip(&along).find_map(|(w, &s0)| (dist(w[0].p, w[1].p) > 1e-9 && seg_dist(c.at, w[0].p, w[1].p) < 1e-6).then(|| s0 + dist(w[0].p, c.at))) else {
                continue;
            };
            // The run: the chord of the line across it, moved to pass through the crossing.
            let (r0, r1) = (at(sc - core).p, at(sc + core).p);
            let u = if dist(r0, r1) > 1.0 { unit([r1[0] - r0[0], r1[1] - r0[1]]) } else { c.u };
            let heading = |d: f64| {
                let (q0, q1) = (at(d - 4.0).p, at(d + 4.0).p);
                unit([q1[0] - q0[0], q1[1] - q0[1]])
            };
            // Each side's ease back: long enough to turn from the run's heading to the line's
            // (about 200 ft a radian, judged where the shortest ease would meet the line).
            let ease_on = |sg: f64| {
                let h = heading(sc + sg * (core + ease0));
                let turn = libm::acos((h[0] * u[0] + h[1] * u[1]).clamp(-1.0, 1.0));
                (200.0 * turn).clamp(ease0, BRIDGE_SQUARE_REACH_FT - core)
            };
            let eases = [ease_on(-1.0), ease_on(1.0)];
            let moved = |d: f64| -> RoadPoint {
                let z = at(sc + d).z;
                if d.abs() <= core {
                    return RoadPoint { p: [c.at[0] + u[0] * d, c.at[1] + u[1] * d], z };
                }
                // Hermite from the run's end (heading out along it) to the line `ease` on.
                let sg = d.signum();
                let ease = eases[(sg > 0.0) as usize];
                let p0 = [c.at[0] + u[0] * sg * core, c.at[1] + u[1] * sg * core];
                let m0 = [u[0] * sg * ease, u[1] * sg * ease];
                let e = sc + sg * (core + ease);
                let (p1, h) = (at(e).p, heading(e));
                let m1 = [h[0] * sg * ease, h[1] * sg * ease];
                let t = (d.abs() - core) / ease;
                let (t2, t3) = (t * t, t * t * t);
                let (h00, h10, h01, h11) = (2.0 * t3 - 3.0 * t2 + 1.0, t3 - 2.0 * t2 + t, 3.0 * t2 - 2.0 * t3, t3 - t2);
                RoadPoint { p: [h00 * p0[0] + h10 * m0[0] + h01 * p1[0] + h11 * m1[0], h00 * p0[1] + h10 * m0[1] + h01 * p1[1] + h11 * m1[1]], z }
            };
            // The squared stretch resampled every `SQUARE_STEP_FT` from the crossing (the same
            // samples in every tile), the piece's own ends kept where they fall inside it.
            let (lo, hi) = ((sc - core - eases[0]).max(0.0), (sc + core + eases[1]).min(total));
            let mut pts: Vec<RoadPoint> = line.iter().zip(&along).filter(|&(_, &s)| s < lo).map(|(p, _)| *p).collect();
            if lo <= 0.0 {
                pts.push(moved(-sc));
            }
            let mut j = crate::core::floor((lo - sc) / SQUARE_STEP_FT) as i64 + 1;
            while sc + j as f64 * SQUARE_STEP_FT < hi {
                pts.push(moved(j as f64 * SQUARE_STEP_FT));
                j += 1;
            }
            if hi >= total {
                pts.push(moved(total - sc));
            }
            pts.extend(line.iter().zip(&along).filter(|&(_, &s)| s > hi).map(|(p, _)| *p));
            piece.pts = pts;
        }
    }
}

/// Sample spacing (ft) along a road squared to its bridge.
const SQUARE_STEP_FT: f64 = 8.0;

/// Cut and fill a flat road bed with side slopes into a padded height grid.
///
/// Every road bounds each nearby sample's height to a band around its surface (exact on the
/// bed, widening with the side slope away from it). Bands are combined order-independently:
/// lower bounds by max, upper bounds by min; if roads disagree (junctions) the midpoint wins.
/// `water`: the rivers' level per sample, `still`: the lakes' and the sea's.
/// Returns a per-sample road mask (class + 1, 0 = none) for surface shading.
pub fn carve(pieces: &[RoadPiece], heights: &mut [f32], water: &[f32], still: &[f32], dim: usize, origin: [f64; 2], spacing: f64) -> Vec<u8> {
    let n = dim * dim;
    let mut lo = vec![f32::NEG_INFINITY; n];
    let mut hi = vec![f32::INFINITY; n];
    let mut mask = vec![0u8; n];
    // Beds win over side slopes: where roads at different heights pass close (a crossing on
    // a hillside), each keeps its own bed and the ground between steps instead of both beds
    // being cut to their average. Beds that overlap each other average (a junction).
    let mut bed_sum = vec![0f64; n];
    let mut bed_n = vec![0u16; n];
    // (Roadmap 7 P5) Within one piece a sample's bed is its nearest segment's (a bend's short
    // chords all lie within a road's half width of it: their clamped ends would smear the climb).
    let mut near_d = vec![f64::INFINITY; n];
    let mut near_z = vec![0f64; n];
    let mut touched: Vec<usize> = Vec::new();
    for piece in pieces {
        let half = 0.5 * piece.class.width_ft();
        // Side slopes reach until they would meet any plausible terrain offset.
        let reach = half + 60.0 / SIDE_SLOPE;
        for seg in piece.pts.windows(2) {
            let (a, b) = (seg[0], seg[1]);
            let (sx0, sx1) = ((a.p[0].min(b.p[0]) - reach - origin[0]) / spacing, (a.p[0].max(b.p[0]) + reach - origin[0]) / spacing);
            let (sy0, sy1) = ((a.p[1].min(b.p[1]) - reach - origin[1]) / spacing, (a.p[1].max(b.p[1]) + reach - origin[1]) / spacing);
            if sx1 < 0.0 || sy1 < 0.0 || sx0 > (dim - 1) as f64 || sy0 > (dim - 1) as f64 {
                continue;
            }
            let (ix0, ix1) = (sx0.ceil().max(0.0) as usize, (sx1.floor() as usize).min(dim - 1));
            let (iy0, iy1) = (sy0.ceil().max(0.0) as usize, (sy1.floor() as usize).min(dim - 1));
            let (dx, dy) = (b.p[0] - a.p[0], b.p[1] - a.p[1]);
            let len2 = (dx * dx + dy * dy).max(1e-9);
            for iy in iy0..=iy1 {
                let py = origin[1] + iy as f64 * spacing;
                for ix in ix0..=ix1 {
                    let px = origin[0] + ix as f64 * spacing;
                    let t = (((px - a.p[0]) * dx + (py - a.p[1]) * dy) / len2).clamp(0.0, 1.0);
                    let (cx, cy) = (a.p[0] + dx * t - px, a.p[1] + dy * t - py);
                    let d = crate::core::sqrt(cx * cx + cy * cy);
                    if d > reach {
                        continue;
                    }
                    let z = a.z + (b.z - a.z) * t;
                    let band = (d - half).max(0.0) * SIDE_SLOPE;
                    let k = iy * dim + ix;
                    lo[k] = lo[k].max((z - band) as f32);
                    hi[k] = hi[k].min((z + band) as f32);
                    if d <= half {
                        if near_d[k] == f64::INFINITY {
                            touched.push(k);
                        }
                        if d < near_d[k] {
                            (near_d[k], near_z[k]) = (d, z);
                        }
                    }
                    if d <= half + 0.5 * spacing {
                        let c = piece.class as u8 + 1;
                        mask[k] = if mask[k] == 0 { c } else { mask[k].min(c) };
                    }
                }
            }
        }
        for k in touched.drain(..) {
            bed_sum[k] += near_z[k];
            bed_n[k] += 1;
            near_d[k] = f64::INFINITY;
        }
    }
    for k in 0..n {
        // River water (its channel) stays as the river carved it: the road crosses on a bridge.
        if lo[k] == f32::NEG_INFINITY || water[k] > heights[k] {
            continue;
        }
        // (No bank out into a lake or the sea from a road along its shore: only the bed itself.)
        if mask[k] == 0 && still[k] > heights[k] {
            continue;
        }
        let v = if bed_n[k] > 0 {
            (bed_sum[k] / bed_n[k] as f64) as f32
        } else if lo[k] <= hi[k] {
            heights[k].clamp(lo[k], hi[k])
        } else {
            0.5 * (lo[k] + hi[k])
        };
        // (The water is marked a sample past its channel, over the dry bank: the bed comes up to
        // the bridge there, but never cuts the bank down for the river to spread over.)
        heights[k] = if water[k] > crate::t0::hydro::DRY { v.max(heights[k]) } else { v };
    }
    mask
}

/// The road mask alone, as `carve` gives it (class + 1 per sample within half the road's width
/// and half a sample, the best class where roads meet; 0 none), the heights left as they are.
pub fn mask_of(pieces: &[RoadPiece], dim: usize, origin: [f64; 2], spacing: f64) -> Vec<u8> {
    let mut mask = vec![0u8; dim * dim];
    for piece in pieces {
        let reach = 0.5 * piece.class.width_ft() + 0.5 * spacing;
        let c = piece.class as u8 + 1;
        for seg in piece.pts.windows(2) {
            let (a, b) = (seg[0].p, seg[1].p);
            let (sx0, sx1) = ((a[0].min(b[0]) - reach - origin[0]) / spacing, (a[0].max(b[0]) + reach - origin[0]) / spacing);
            let (sy0, sy1) = ((a[1].min(b[1]) - reach - origin[1]) / spacing, (a[1].max(b[1]) + reach - origin[1]) / spacing);
            if sx1 < 0.0 || sy1 < 0.0 || sx0 > (dim - 1) as f64 || sy0 > (dim - 1) as f64 {
                continue;
            }
            let (ix0, ix1) = (sx0.ceil().max(0.0) as usize, (sx1.floor() as usize).min(dim - 1));
            let (iy0, iy1) = (sy0.ceil().max(0.0) as usize, (sy1.floor() as usize).min(dim - 1));
            let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
            let len2 = (dx * dx + dy * dy).max(1e-9);
            for iy in iy0..=iy1 {
                let py = origin[1] + iy as f64 * spacing;
                for ix in ix0..=ix1 {
                    let px = origin[0] + ix as f64 * spacing;
                    let t = (((px - a[0]) * dx + (py - a[1]) * dy) / len2).clamp(0.0, 1.0);
                    let (cx, cy) = (a[0] + dx * t - px, a[1] + dy * t - py);
                    if crate::core::sqrt(cx * cx + cy * cy) <= reach {
                        let k = iy * dim + ix;
                        mask[k] = if mask[k] == 0 { c } else { mask[k].min(c) };
                    }
                }
            }
        }
    }
    mask
}

// ---------------------------------------------------------------------------------------
// Stretch ids, and stretches removed by hand (Roadmap 6 R5).

/// How finely a stretch's ends are told apart (ft).
const END_FT: f64 = 10.0;

fn q(p: [f64; 2]) -> (i64, i64) {
    (crate::core::round(p[0] / END_FT) as i64, crate::core::round(p[1] / END_FT) as i64)
}

/// A stretch's id before stretches with the same ends are told apart: its two ends, either way
/// round, hashed (32 bits).
pub fn ends_key(pts: &[[f64; 2]]) -> u32 {
    let (a, b) = (q(pts.first().copied().unwrap_or_default()), q(pts.last().copied().unwrap_or_default()));
    let (a, b) = if a <= b { (a, b) } else { (b, a) };
    (hash2(hash2(0x52D1_D5, a.0, a.1), b.0, b.1) & 0xffff_ffff) as u32
}

/// Each stretch's id number (`rd:<8 hex>` as `road_ids` writes it), in `net.roads` order
/// (`distinct`, keyed by `ends_key`, told apart by length and middle point).
pub fn road_keys(net: &RoadNet) -> Vec<u32> {
    let tie = |r: &RoadCurve| {
        let n = r.pts.len();
        let m = if n == 0 { (0, 0) } else { q(r.pts[n / 2]).min(q(r.pts[(n - 1) / 2])) };
        (crate::core::round(*r.s.last().unwrap_or(&0.0)) as i64, m)
    };
    distinct(net.roads.iter().map(|r| (ends_key(&r.pts), tie(r))).collect())
}

/// Ids for things keyed by their ends (`(key, tie)` per thing, in list order): things with the
/// same key are ordered by `tie` (length, then middle point) and the later ones re-hashed, so
/// the ids depend on the things there, not on the order they are listed in. (Stretches'
/// `rd:`; a town's streets' `tr:`, `town::cut`.)
pub fn distinct(keyed: Vec<(u32, (i64, (i64, i64)))>) -> Vec<u32> {
    let mut order: Vec<(u32, (i64, (i64, i64)), usize)> = keyed.iter().enumerate().map(|(i, &(k, t))| (k, t, i)).collect();
    order.sort_unstable();
    let mut taken: crate::core::hash::FastSet<u32> = Default::default();
    let mut out = vec![0u32; keyed.len()];
    for (key, _, i) in order {
        let mut id = key;
        let mut k = 1;
        while !taken.insert(id) {
            id = (hash2(key as u64, k, 0x7D) & 0xffff_ffff) as u32;
            k += 1;
        }
        out[i] = id;
    }
    out
}

/// Each stretch's id (`rd:<8 hex>`), in `net.roads` order (`road_keys`).
pub fn road_ids(net: &RoadNet) -> Vec<String> {
    road_keys(net).into_iter().map(|id| format!("rd:{id:08x}")).collect()
}

/// The number an `rd:<8 hex>` id holds.
#[inline]
pub fn parse_id(id: &str) -> Option<u32> {
    id.strip_prefix("rd:").filter(|h| h.len() == 8 && h.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))).and_then(|h| u32::from_str_radix(h, 16).ok())
}

/// A tile's roads and road mask as drawn (`TerrainOut::roads`, `road_mask`): the stretches
/// removed by hand (`Edits.removed_roads`, `T0::gone_roads`) left out, so the ground beneath
/// shows. Borrowed, nothing made, unless a removed stretch has a piece in the tile; then its
/// pieces are dropped and the mask is made again from the rest (`mask_of`). The carving stays:
/// heights, corridors and everything laid on them are as generated.
pub struct Kept<'a> {
    pub roads: std::borrow::Cow<'a, [RoadPiece]>,
    pub mask: std::borrow::Cow<'a, [u8]>,
}

/// The tile `key`'s roads as drawn (see `Kept`).
pub fn kept<'a>(world: &crate::World, t0: &crate::t0::T0, tile: &'a super::terrain_refine::TerrainOut, key: &crate::core::tile::TileKey) -> Kept<'a> {
    use crate::core::tile::{HALO, PADDED, TILE_N};
    use std::borrow::Cow;
    let gone = t0.gone_roads(world).filter(|g| tile.roads.iter().any(|r| g.contains(&r.road)));
    let Some(gone) = gone else { return Kept { roads: Cow::Borrowed(&tile.roads), mask: Cow::Borrowed(&tile.road_mask) } };
    let roads: Vec<RoadPiece> = tile.roads.iter().filter(|r| !gone.contains(&r.road)).cloned().collect();
    let mask = if tile.road_mask.is_empty() {
        Vec::new()
    } else {
        let s = world.geom.spacing_ft(key.level);
        let origin = [(key.x as i64 * TILE_N as i64 - HALO as i64) as f64 * s, (key.y as i64 * TILE_N as i64 - HALO as i64) as f64 * s];
        mask_of(&roads, PADDED, origin, s)
    };
    Kept { roads: Cow::Owned(roads), mask: Cow::Owned(mask) }
}

/// Roads are routed on the T0 grid, where a river is a line; at fine levels it meanders
/// across a belt. A road running along or slantwise through that belt would cross the
/// meanders again and again. Where a road runs inside a belt it is pushed out to the side it
/// came from; if it leaves on the other side it crosses once, midway, on a short S. Its ends
/// stay where they are (the push eases in from them).
/// Returns the road resampled every ~200 ft (wander baked in, so 0) if anything moved.
/// `blocked(x, y)`: standing water, where a road must not be pushed.
/// Belt samples per river segment (33 along it: centre, normal, half width) and how far the
/// farthest centre strays from the segment's chord, shared by every road's `unweave` (roads
/// beside a river ask for the same segments over and over).
type Belt = ([([f64; 2], [f64; 2], f64); 33], f64);

#[derive(Default)]
pub struct BeltCache(std::cell::RefCell<crate::core::hash::FastMap<(u32, u32), std::rc::Rc<Belt>>>, std::cell::OnceCell<BeltIndex>);

/// River segments by `cell`-ft grid cell, each listed (in (river, segment) order) in every
/// cell within `unweave`'s search distance of its chord (for the widest road's margin).
struct BeltIndex {
    cell: f64,
    w: i64,
    h: i64,
    cells: Vec<Vec<(u32, u32)>>,
}

impl BeltCache {
    fn index(&self, rivers: &crate::lod::rivers::RiverNet, cell_ft: f64) -> &BeltIndex {
        self.1.get_or_init(|| {
            let pad_of = |r: &crate::lod::rivers::RiverCurve, k: usize| 0.6 * cell_ft + 2.5 * crate::lod::rivers::width_ft(r.q[k].max(r.q[k + 1]) as f64) + 0.5 * RoadClass::KingsRoad.width_ft() + 40.0 + 1.0;
            let (mut x1, mut y1) = (0.0f64, 0.0f64);
            for r in &rivers.rivers {
                for k in 0..r.pts.len().saturating_sub(1) {
                    let pad = pad_of(r, k);
                    for p in [r.pts[k], r.pts[k + 1]] {
                        (x1, y1) = (x1.max(p[0] + pad), y1.max(p[1] + pad));
                    }
                }
            }
            let cell = cell_ft;
            let (w, h) = ((x1 / cell) as i64 + 1, (y1 / cell) as i64 + 1);
            let mut cells: Vec<Vec<(u32, u32)>> = vec![Vec::new(); (w * h) as usize];
            for (ri, r) in rivers.rivers.iter().enumerate() {
                for k in 0..r.pts.len().saturating_sub(1) {
                    let (a, b) = (r.pts[k], r.pts[k + 1]);
                    let pad = pad_of(r, k);
                    let span = |lo: f64, hi: f64, n: i64| (((lo - pad) / cell).floor().max(0.0) as i64, (((hi + pad) / cell).floor() as i64).min(n - 1));
                    let ((cx0, cx1), (cy0, cy1)) = (span(a[0].min(b[0]), a[0].max(b[0]), w), span(a[1].min(b[1]), a[1].max(b[1]), h));
                    for cy in cy0..=cy1 {
                        for cx in cx0..=cx1 {
                            cells[(cy * w + cx) as usize].push((ri as u32, k as u32));
                        }
                    }
                }
            }
            BeltIndex { cell, w, h, cells }
        })
    }

    fn get(&self, rivers: &crate::lod::rivers::RiverNet, ri: u32, k: u32, cell_ft: f64) -> std::rc::Rc<Belt> {
        self.0
            .borrow_mut()
            .entry((ri, k))
            .or_insert_with(|| {
                let r = &rivers.rivers[ri as usize];
                let samples: [([f64; 2], [f64; 2], f64); 33] = std::array::from_fn(|j| r.belt(k as usize, j as f64 / 32.0, cell_ft));
                let (a, b) = (r.pts[k as usize], r.pts[k as usize + 1]);
                let stray = samples.iter().map(|s| seg_dist(s.0, a, b)).fold(0.0, f64::max);
                std::rc::Rc::new((samples, stray))
            })
            .clone()
    }
}

/// The meander belt `p` (ft) stands in, `margin` ft round it counted in: (river, signed offset
/// from its centre line, half width, unit normal), of the nearest centre.
fn belt_at(rivers: &crate::lod::rivers::RiverNet, cell_ft: f64, cache: &BeltCache, p: [f64; 2], margin: f64) -> Option<(u32, f64, f64, [f64; 2])> {
    let mut best: Option<(f64, (u32, f64, f64, [f64; 2]))> = None;
    // Every segment within its pad of `p` (the only ones that count) is listed in p's cell.
    let ix = cache.index(rivers, cell_ft);
    let (cx, cy) = ((p[0] / ix.cell).floor() as i64, (p[1] / ix.cell).floor() as i64);
    let segs: &[(u32, u32)] = if cx >= 0 && cy >= 0 && cx < ix.w && cy < ix.h { &ix.cells[(cy * ix.w + cx) as usize] } else { &[] };
    for &(ri, k) in segs {
        let r = &rivers.rivers[ri as usize];
        let k = k as usize;
        let (a, b) = (r.pts[k], r.pts[k + 1]);
        let pad = 0.6 * cell_ft + 2.5 * crate::lod::rivers::width_ft(r.q[k].max(r.q[k + 1]) as f64) + margin;
        let to_chord = seg_dist(p, a, b);
        if to_chord > pad {
            continue;
        }
        let belt = cache.get(rivers, ri, k as u32, cell_ft);
        // No centre here can be nearer than the best so far (a foot to spare for rounding).
        if best.is_some_and(|x| to_chord - belt.1 - 1.0 > x.0) {
            continue;
        }
        for &(c, nrm, half) in belt.0.iter() {
            let dd = dist(c, p);
            if best.is_none_or(|x| dd < x.0) {
                let d = (p[0] - c[0]) * nrm[0] + (p[1] - c[1]) * nrm[1];
                best = Some((dd, (ri, d, half, nrm)));
            }
        }
    }
    best.map(|b| b.1).filter(|&(_, d, half, _)| d.abs() < half + margin)
}

/// Where a line (ft) crosses the belts rivers meander in (their centre lines): each point with
/// the belt's half width there, in the order met.
pub fn belt_crossings(line: &[[f64; 2]], rivers: &crate::lod::rivers::RiverNet, cell_ft: f64, cache: &BeltCache) -> Vec<([f64; 2], f64)> {
    let ix = cache.index(rivers, cell_ft);
    let mut out: Vec<([f64; 2], f64)> = Vec::new();
    for pair in line.windows(2) {
        let (a, b) = (pair[0], pair[1]);
        let m = [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])];
        let (cx, cy) = ((m[0] / ix.cell).floor() as i64, (m[1] / ix.cell).floor() as i64);
        if cx < 0 || cy < 0 || cx >= ix.w || cy >= ix.h {
            continue;
        }
        let mut here: Vec<(f64, [f64; 2], f64)> = Vec::new();
        for &(ri, k) in &ix.cells[(cy * ix.w + cx) as usize] {
            let r = &rivers.rivers[ri as usize];
            let belt = cache.get(rivers, ri, k, cell_ft);
            if seg_dist(m, r.pts[k as usize], r.pts[k as usize + 1]) > belt.1 + dist(a, b) + 1.0 {
                continue;
            }
            for w in belt.0.windows(2) {
                let (c, d) = (w[0].0, w[1].0);
                let (r0, s0) = ([b[0] - a[0], b[1] - a[1]], [d[0] - c[0], d[1] - c[1]]);
                let den = r0[0] * s0[1] - r0[1] * s0[0];
                if den.abs() < 1e-9 {
                    continue;
                }
                let (qx, qy) = (c[0] - a[0], c[1] - a[1]);
                let (t, u) = ((qx * s0[1] - qy * s0[0]) / den, (qx * r0[1] - qy * r0[0]) / den);
                // (Half-open on both, so a crossing on a joint counts once.)
                if (0.0..1.0).contains(&t) && (0.0..1.0).contains(&u) {
                    here.push((t, [a[0] + r0[0] * t, a[1] + r0[1] * t], w[0].2.max(w[1].2)));
                }
            }
        }
        here.sort_by(|x, y| x.0.total_cmp(&y.0));
        out.extend(here.into_iter().map(|h| (h.1, h.2)));
    }
    out
}

pub fn unweave(curve: &RoadCurve, rivers: &crate::lod::rivers::RiverNet, cell_ft: f64, blocked: &dyn Fn(f64, f64) -> bool, cache: &BeltCache) -> Option<(Vec<[f64; 2]>, Vec<f32>, Vec<f32>)> {
    const STEP: f64 = 200.0;
    let margin = 0.5 * curve.class.width_ft() + 40.0;
    let (mut pts, mut zs, mut sv): (Vec<[f64; 2]>, Vec<f32>, Vec<f64>) = (Vec::new(), Vec::new(), Vec::new());
    for k in 0..curve.pts.len().saturating_sub(1) {
        let len = curve.s[k + 1] - curve.s[k];
        let n = (len / STEP).ceil().max(1.0) as usize;
        // The segment's rise is spread by distance along the samples (never shorter than
        // the chord), so the resampled profile is no steeper than the original.
        let seg: Vec<[f64; 2]> = (0..=n).map(|j| curve.eval(k, j as f64 / n as f64, 2.5, cell_ft).p).collect();
        let mut cum = vec![0.0; n + 1];
        for j in 1..=n {
            cum[j] = cum[j - 1] + dist(seg[j - 1], seg[j]);
        }
        let (z0, z1) = (curve.z[k] as f64, curve.z[k + 1] as f64);
        for j in 0..=n {
            if j == 0 && k > 0 {
                continue;
            }
            pts.push(seg[j]);
            zs.push((z0 + (z1 - z0) * cum[j] / cum[n].max(1e-9)) as f32);
            sv.push(curve.s[k] + len * j as f64 / n as f64);
        }
    }
    let n = pts.len();
    if n < 3 {
        return None;
    }
    let belt_near = |p: [f64; 2]| belt_at(rivers, cell_ft, cache, p, margin);
    let mut changed = false;
    for _pass in 0..2 {
        let inside: Vec<Option<(u32, f64, f64, [f64; 2])>> = pts.iter().map(|&p| belt_near(p)).collect();
        let mut i = 0;
        while i < n {
            let Some((river, ..)) = inside[i] else {
                i += 1;
                continue;
            };
            let i0 = i;
            while i + 1 < n && inside[i + 1].is_some_and(|x| x.0 == river) {
                i += 1;
            }
            let i1 = i;
            i += 1;
            let side = |j: usize| if inside[j].unwrap().1 >= 0.0 { 1.0 } else { -1.0 };
            let (entry, exit) = (side(i0), side(i1));
            let half = (i0..=i1).map(|j| inside[j].unwrap().2).fold(0.0, f64::max);
            // A short run from one side to the other is already a clean crossing, if it is
            // square enough (within 45° of square to the belt): a slanting one runs a long way
            // over the channel (a long bridge, or a ford along the stream bed).
            let square = {
                let (a, b) = (pts[i0.saturating_sub(1)], pts[(i1 + 1).min(n - 1)]);
                let l = dist(a, b).max(1e-9);
                let nrm = inside[(i0 + i1) / 2].unwrap().3;
                ((b[0] - a[0]) * nrm[0] + (b[1] - a[1]) * nrm[1]).abs() / l > std::f64::consts::FRAC_1_SQRT_2
            };
            if entry != exit && sv[i1] - sv[i0] < 2.5 * (half + margin) && square {
                continue;
            }
            // A road that leaves on the other side crosses on a short S, half the belt's width
            // long (steep enough to cross the meanders near square; the corners are rounded
            // after), not a step with square turns on both banks; its ends (a
            // junction, a town's edge) stay put, the push easing in over 2.5 belt half widths.
            let (s_mid, run) = (0.5 * (sv[i0] + sv[i1]), sv[i1] - sv[i0]);
            let w = (0.25 * (half + margin)).min(0.5 * run).max(1.0);
            let ease = 2.5 * (half + margin);
            let smooth = crate::core::noise::hermite;
            let mut moved: Vec<(usize, [f64; 2])> = Vec::new();
            for j in i0.max(1)..=i1.min(n - 2) {
                let (_, d, half, nrm) = inside[j].unwrap();
                let s = if entry == exit { entry } else { entry + (exit - entry) * smooth(0.5 * (((sv[j] - s_mid) / w).clamp(-1.0, 1.0) + 1.0)) };
                let mut off = s * (half + margin) - d;
                if i0 == 0 {
                    off *= smooth(((sv[j] - sv[0]) / ease).min(1.0));
                }
                if i1 == n - 1 {
                    off *= smooth(((sv[n - 1] - sv[j]) / ease).min(1.0));
                }
                moved.push((j, [pts[j][0] + nrm[0] * off, pts[j][1] + nrm[1] * off]));
            }
            if moved.iter().any(|(_, q)| blocked(q[0], q[1])) {
                continue;
            }
            // The profile keeps its grade limit over the moved chords.
            let mut trial = pts.clone();
            for &(j, q) in &moved {
                trial[j] = q;
            }
            let gmax = curve.class.max_grade();
            let lo = i0.saturating_sub(1).max(1);
            if (lo..=(i1 + 1).min(n - 1)).any(|j| (zs[j] - zs[j - 1]).abs() as f64 > gmax * dist(trial[j], trial[j - 1])) {
                continue;
            }
            for (j, q) in moved {
                pts[j] = q;
                changed = true;
            }
        }
    }
    changed.then(|| {
        let wander = vec![0.0; n];
        (pts, zs, wander)
    })
}


