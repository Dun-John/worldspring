//! The village green's shape and where it lies: beside the road through the village, long along it, the
//! road its near side and a lane bowing out round the rest (`ring`); in the widest corner where roads
//! meet; beyond the end of a road that ends in the village, widening from it. Kept as the ring lane's
//! centre line, a convex polygon of even pieces; everything else is measured from that.

use super::*;

/// The ring's pieces (ft, about): a cottage's front on each.
const PIECE_FT: f64 = 19.0;
/// The ring stops this far short of a road's centre line it runs along (ft): the road is its side there.
const ROAD_IN_FT: f64 = 4.0;
/// The least ground a green beside a road takes within its ring (sq ft).
const LEAST_FT2: f64 = 5200.0;
/// How far from the village's middle the road its green lies by may pass, of the village's radius.
const ROAD_OFF: f64 = 0.4;

pub(super) struct Green {
    /// Its middle, where the well stands.
    pub c: P,
    /// The radius drawn for it (ft; 0: no green, the middle too wet).
    pub r: f64,
    /// The ring lane's centre line round it, anticlockwise, convex.
    pub ring: Vec<P>,
    /// From the middle to the ring's farthest point.
    far: f64,
}

/// A long rounded shape about `c`: half `a` along `u`, half `b` across, `e` 2 an ellipse and more squarer,
/// wider toward `u` by `taper`; from its end away from `u`, anticlockwise.
fn oval(c: P, u: P, a: f64, b: f64, e: f64, taper: f64) -> Vec<P> {
    let v = [-u[1], u[0]];
    let bent = |x: f64| if x < 0.0 { -libm::pow(-x, 2.0 / e) } else { libm::pow(x, 2.0 / e) };
    (0..32)
        .map(|k| {
            let t = std::f64::consts::PI + std::f64::consts::TAU * k as f64 / 32.0;
            let (x, y) = (bent(libm::cos(t)), bent(libm::sin(t)));
            add(c, add(mul(u, a * x), mul(v, b * (1.0 + taper * x) * y)))
        })
        .collect()
}

impl Green {
    /// None: the middle too wet.
    pub fn none(c: P) -> Self {
        Green { c, r: 0.0, ring: Vec::new(), far: 0.0 }
    }

    /// The green of radius `r` whose ring runs along convex `line` (anticlockwise), in even pieces from
    /// its first point.
    fn along(line: &[P], r: f64) -> Self {
        let round: Vec<P> = line.iter().chain(&line[..1]).copied().collect();
        let total = path_len(&round, false);
        let n = crate::core::round(total / PIECE_FT).clamp(14.0, 40.0) as usize;
        let ring: Vec<P> = (0..n).map(|k| point_along(&round, total * k as f64 / n as f64).0).collect();
        let c = centroid(&ring);
        let far = ring.iter().map(|&p| dist(p, c)).fold(0.0, f64::max);
        Green { c, r, ring, far }
    }

    /// A round one about `c`.
    pub fn round(c: P, r: f64) -> Self {
        Self::along(&circle(c, r + 0.5 * LANE_W, 48), r)
    }

    /// Beyond the end of a road arriving along `t` at the middle (`spur_end`): the road's end on the ring,
    /// which widens from it, square to it or turned by up to 30°; its middle `ok`, a quarter of it wet at most.
    pub fn beyond(site: &Site, t: P, r: f64, ok: &dyn Fn(P) -> bool) -> Option<Self> {
        [0.0, 15.0, -15.0, 30.0, -30.0].into_iter().find_map(|deg: f64| {
            let u = rotate(t, deg.to_radians());
            let g = Self::along(&oval(mul(u, 1.2 * r), u, 1.2 * r, 0.9 * r, 2.6, 0.2), r);
            (ok(g.c) && g.dry(site)).then_some(g)
        })
    }

    /// Beside the roads through the middle (their pieces `roads`, with half widths): of the spots round
    /// the point of them nearest the middle, the one with the most open, level ground for it.
    pub fn beside(site: &Site, seed: u64, r: f64, roads: &[(P, P, f64)], reach: f64, ok: &dyn Fn(P) -> bool) -> Option<Self> {
        let h = |k: i64| unit(hash3(seed, k, 0, 0x6e33));
        let by = roads.iter().map(|&(a, b, _)| nearest_on([0.0, 0.0], a, b)).min_by(|a, b| len(*a).total_cmp(&len(*b))).filter(|p| len(*p) < ROAD_OFF * reach)?;
        let near: Vec<(P, P, f64)> = roads.iter().copied().filter(|&(a, b, _)| seg_dist(by, a, b) < 3.0 * r).collect();
        let (a, b) = (r * (1.2 + 0.3 * h(0)), r * (0.8 + 0.15 * h(1)));
        let (e, taper) = (2.2 + 0.8 * h(2), 0.6 * (h(3) - 0.5));
        let mut best: Option<(f64, Self)> = None;
        for k in 0..24i64 {
            let at = add(by, polar_pt(if k % 2 == 0 { 0.6 * b } else { 0.95 * b }, std::f64::consts::TAU * (k as f64 + h(4)) / 24.0));
            let Some(&(p, q, _)) = near.iter().filter(|s| dist(s.0, s.1) > 1e-6).min_by(|x, y| seg_dist(at, x.0, x.1).total_cmp(&seg_dist(at, y.0, y.1))) else { continue };
            let u = mul(sub(q, p), 1.0 / dist(p, q));
            // (Each way out from there up to the first road.)
            let cut: Vec<P> = oval(at, u, a, b, e, taper)
                .into_iter()
                .map(|p| {
                    let l = dist(at, p);
                    let t = near.iter().filter_map(|s| seg_cross(at, p, s.0, s.1).map(|x| x.0)).fold(f64::MAX, f64::min);
                    if t < f64::MAX { add(at, mul(sub(p, at), ((t * l - ROAD_IN_FT) / l).max(0.0))) } else { p }
                })
                .collect();
            let line = hull(cut);
            if line.len() < 3 || area(&line) < LEAST_FT2 {
                continue;
            }
            let g = Self::along(&line, r);
            if !ok(g.c) || !g.dry(site) {
                continue;
            }
            let (lo, hi) = site.relief(&g.ring);
            let score = area(&g.ring) * (0.9 + 0.2 * h(10 + k)) / (1.0 + (hi - lo) / 12.0);
            if best.as_ref().is_none_or(|b| score > b.0) {
                best = Some((score, g));
            }
        }
        best.map(|b| b.1)
    }

    /// No more than a quarter of its ring wet, nor its middle.
    fn dry(&self, site: &Site) -> bool {
        !site.wet(self.c) && 4 * self.ring.iter().filter(|p| site.wet(**p)).count() <= self.ring.len()
    }

    /// The ring's point `k` (round and round) and the way the ring runs there.
    pub fn at(&self, k: i64) -> (P, P) {
        let n = self.ring.len() as i64;
        let p = |k: i64| self.ring[k.rem_euclid(n) as usize];
        let t = sub(p(k + 1), p(k - 1));
        (p(k), mul(t, 1.0 / len(t).max(1e-9)))
    }

    /// The ring's piece `k` from its start, along it (unit) and out from it (unit).
    fn piece(&self, k: usize) -> (P, P, P) {
        let (a, b) = (self.ring[k], self.ring[(k + 1) % self.ring.len()]);
        let u = mul(sub(b, a), 1.0 / dist(a, b).max(1e-9));
        (a, u, [u[1], -u[0]])
    }

    /// How far outside the ring's centre line `p` is (ft; negative within), and past which piece.
    fn past(&self, p: P) -> (f64, usize) {
        (0..self.ring.len()).map(|k| { let (a, _, n) = self.piece(k); (dot(sub(p, a), n), k) }).fold((f64::MIN, 0), |b, x| if x.0 > b.0 { x } else { b })
    }

    /// How far outside the ring's centre line `p` is (ft; negative within; far off with no green).
    pub fn out(&self, p: P) -> f64 {
        let d = dist(p, self.c) - self.far;
        // (Well off it: at least this.)
        if self.ring.is_empty() { f64::MAX } else if d > 60.0 { d } else { self.past(p).0 }
    }

    /// Whether `p` is on the ring's centre line.
    pub fn on(&self, p: P) -> bool {
        self.out(p).abs() < 0.75
    }

    /// Where on the ring `p` is: a point's number and the share of the piece on from it.
    pub fn pos(&self, p: P) -> f64 {
        let k = self.past(p).1;
        let (a, u, _) = self.piece(k);
        k as f64 + (dot(sub(p, a), u) / dist(a, self.ring[(k + 1) % self.ring.len()]).max(1e-9)).clamp(0.0, 1.0)
    }

    /// The way the ring runs by `p`, and the way out from it there (unit).
    pub fn dirs(&self, p: P) -> (P, P) {
        let (_, u, n) = self.piece(self.past(p).1);
        (u, n)
    }

    /// Where the line through `a` and `b` runs within `out` ft outside the ring's centre line: from and
    /// to (shares of `ab`).
    pub fn cross(&self, a: P, b: P, out: f64) -> Option<(f64, f64)> {
        if self.ring.is_empty() || seg_dist(self.c, a, b) > self.far + out.max(0.0) + 120.0 {
            return None;
        }
        let d = sub(b, a);
        let (mut t0, mut t1) = (f64::MIN, f64::MAX);
        for k in 0..self.ring.len() {
            let (p, _, n) = self.piece(k);
            let (s, v) = (dot(sub(a, p), n) - out, dot(d, n));
            if v.abs() < 1e-12 {
                if s > 0.0 {
                    return None;
                }
            } else if v > 0.0 {
                t1 = t1.min(-s / v);
            } else {
                t0 = t0.max(-s / v);
            }
        }
        (t0 < t1).then_some((t0, t1))
    }

    /// Its grass's edge: the ring lane's inner side.
    pub fn rim(&self) -> Vec<P> {
        inset(&self.ring, &vec![0.5 * LANE_W; self.ring.len()])
    }

    /// The front of a yard `out` ft outside the grass, the way `a` from the middle: on a piece's middle,
    /// and out from it (unit). With no green, that far beyond the radius `r` it would have.
    pub fn front(&self, a: f64, out: f64, r: f64) -> (P, P) {
        let d = polar_pt(1.0, a);
        if self.ring.is_empty() {
            return (add(self.c, mul(d, r + out)), d);
        }
        let (k, _) = (0..self.ring.len()).map(|k| { let (p, u, _) = self.piece(k); let m = sub(add(p, mul(u, 0.5 * dist(p, self.ring[(k + 1) % self.ring.len()]))), self.c); (k, dot(m, d) / len(m).max(1e-9)) }).fold((0, f64::MIN), |b, x| if x.1 > b.1 { x } else { b });
        let (p, _, n) = self.piece(k);
        let m = lerp(p, self.ring[(k + 1) % self.ring.len()], 0.5);
        (add(m, mul(n, out - 0.5 * LANE_W)), n)
    }

    /// How far its grass runs from the middle, the way `a` (ft).
    pub fn grass(&self, a: f64) -> f64 {
        self.cross(self.c, add(self.c, polar_pt(1.0, a)), -0.5 * LANE_W).map_or(0.0, |t| t.1)
    }
}
