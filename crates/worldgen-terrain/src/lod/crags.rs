//! The rock under the world's lone castles (`t0::castles`): raised for each, so its walls run along
//! the edge of the rock and its yards step up it.
//!
//! A spire castle stands on a crag sheer on every side, with a gentle bank before it (an ordinary
//! `Bluff`) whose cliff faces it across a chasm: its bridge spans that. A ridge castle stands on a
//! long narrow ridge, its gate at the low end, where a tongue of land slopes down to the road.
//!
//! Its shape is a function of its point of interest alone (which way it faces, how high and how big
//! it stands are in the seed's low bits: `pack`) and of the ground there; like the bluffs it is a
//! closed-form height added to a tile last, and taken off its parent first.

use super::bluffs::Bluff;
use crate::World;
use crate::core::noise::{Gradient, smoothstep};
use crate::core::rng::{self, Pcg32};
use crate::core::tile::FINEST_SPACING_FT;
use crate::t0::T0;
use crate::t0::settle::{Poi, PoiKind};

type P = [f64; 2];

/// What the ground makes of a castle.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CragKind {
    Spire,
    Ridge,
}

/// From the curtain's line to the edge of the rock (ft): its towers stand on the rock.
const LEDGE: f64 = 17.0;
/// The curtain's front side, where the gate is, half as long as this either way (ft).
const FRONT: f64 = 48.0;
/// The chasm under a spire castle's bridge, brow to rock (ft).
const CHASM: f64 = 88.0;
/// The share of the height in the cliff; the rest is the debris under it.
const SHEER: f64 = 0.8;
/// A stair between two yards: its run for each foot it climbs, and its half width (ft).
const STAIR_RUN: f64 = 2.0;
pub const STAIR_HALF: f64 = 8.0;
/// How long the approach is for each foot it climbs.
const APPROACH: f64 = 9.0;
/// Sizes from here (of `SIZES`) are the world's few great ones.
pub const GREAT: u8 = 11;
pub const SIZES: u8 = 16;

/// A step up from one yard to the next: the line across the rock it is at (`v`), how high it is,
/// and where along it the stair goes up (`u`). The line runs a little aslant (`tilt`: `v` for each foot
/// of `u`).
#[derive(Clone, Copy, Debug)]
pub struct Step {
    pub v: f64,
    pub rise: f64,
    pub u: f64,
    pub tilt: f64,
}

impl Step {
    /// The line's v at `u`.
    pub fn at(&self, u: f64) -> f64 {
        self.v + self.tilt * u
    }

    /// How far before the line the stair starts (ft).
    pub fn run(&self) -> f64 {
        STAIR_RUN * self.rise
    }
}

/// A castle's rock. In its own frame `v` runs from the gate to the back of the castle and `u` across,
/// from the castle's middle.
#[derive(Clone, Debug)]
pub struct Crag {
    /// Its place in `T0::pois`.
    pub poi: usize,
    pub kind: CragKind,
    pub at: P,
    pub up: P,
    /// The curtain's line (u, v), anticlockwise, its first side the front with the gate in its middle.
    pub ring: Vec<P>,
    pub steps: Vec<Step>,
    /// The first yard's height (ft above datum), and how high the rock stands there.
    pub level: f64,
    pub rise: f64,
    /// One of the world's few great castles.
    pub great: bool,
    /// The land across a spire castle's chasm, and where its bridge leaves it (v).
    pub bank: Option<Bluff>,
    pub brow: f64,
    /// How long the slope up to it is, and how far a ridge's bends aside.
    back: f64,
    bow: f64,
    /// The ground's height at `at` and its slope: it is near flat over so little land.
    plane: [f64; 3],
    seed: u64,
}

/// A seed with the kind, size (0 to 15), rise (0..1) and way uphill (radians) of its castle in its
/// low bits.
pub fn pack(seed: u64, kind: CragKind, size: u8, rise: f64, way: f64) -> u64 {
    let turn = way / std::f64::consts::TAU;
    let way = crate::core::floor((turn - crate::core::floor(turn)) * 256.0) as u64 & 255;
    let rise = crate::core::floor(rise * 255.0).clamp(0.0, 255.0) as u64;
    seed & !0xff_ffff | (kind as u64) << 20 | (size as u64 & 15) << 16 | rise << 8 | way
}

/// The kind of a castle's rock, whether it is a great one, and how big for one (0..1).
fn size_of(seed: u64) -> (CragKind, bool, f64) {
    let kind = if seed >> 20 & 15 == 0 { CragKind::Spire } else { CragKind::Ridge };
    let size = (seed >> 16 & 15) as u8;
    let great = size >= GREAT;
    (kind, great, if great { (size - GREAT) as f64 / (SIZES - 1 - GREAT) as f64 } else { size as f64 / (GREAT - 1) as f64 })
}

/// A spire castle's radius or half a ridge castle's length (ft).
fn half_of(kind: CragKind, great: bool, big: f64) -> f64 {
    match (kind, great) {
        (CragKind::Spire, false) => 118.0 + 72.0 * big,
        (CragKind::Spire, true) => 235.0 + 115.0 * big,
        (CragKind::Ridge, false) => 170.0 + 85.0 * big,
        (CragKind::Ridge, true) => 330.0 + 140.0 * big,
    }
}

/// How far from a lone castle's middle its yards and its bridge reach (ft): the ground its layout is
/// planned on (`radii::pads`).
pub fn pad(p: &Poi) -> f64 {
    let (kind, great, big) = size_of(p.seed);
    1.25 * half_of(kind, great, big) + 150.0
}

/// How far from its middle a site of the world's own reaches (ft), a lone castle's lane to the road
/// with it.
pub fn site_reach(p: &Poi) -> f64 {
    if p.kind != PoiKind::Castle || p.stroke.is_some() {
        return crate::model::consts::SITE_REACH_FT;
    }
    let great = size_of(p.seed).1;
    pad(p) + if great { 3_400.0 } else { 2_800.0 }
}

impl Crag {
    /// The rock of point of interest `k`, if it is a castle of the world's own.
    pub fn of(world: &World, t0: &T0, k: usize, p: &Poi) -> Option<Crag> {
        if p.kind != PoiKind::Castle || p.stroke.is_some() {
            return None;
        }
        let (kind, great, big) = size_of(p.seed);
        let high = (p.seed >> 8 & 255) as f64 / 255.0;
        let a = std::f64::consts::TAU * (p.seed & 255) as f64 / 256.0;
        let up = [libm::cos(a), libm::sin(a)];
        let at = [p.x, p.y];
        let mut rng = Pcg32::new(rng::hash2(p.seed, 0x63_7261_67, 0), 5);
        let lattice = world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1));
        let g = |x: f64, y: f64| t0.ground_at(x, y, lattice);
        let e = 200.0;
        let plane = [g(at[0], at[1]), (g(at[0] + e, at[1]) - g(at[0] - e, at[1])) / (2.0 * e), (g(at[0], at[1] + e) - g(at[0], at[1] - e)) / (2.0 * e)];
        let (ring, steps, rise, front) = match kind {
            CragKind::Spire => {
                let r = half_of(kind, great, big);
                let rise = if great { 170.0 + 70.0 * high } else { 120.0 + 80.0 * high };
                let (ring, front) = spire_ring(r, &mut rng);
                let mut steps = vec![Step { v: r * rng.range(-0.12, 0.0), rise: rng.range(12.0, 16.0), u: 0.0, tilt: rng.range(-0.28, 0.28) }];
                if great {
                    steps[0].v = -0.3 * r;
                    steps.push(Step { v: r * rng.range(0.16, 0.24), rise: rng.range(14.0, 20.0), u: 0.0, tilt: rng.range(-0.28, 0.28) });
                }
                (ring, steps, rise, front)
            }
            CragKind::Ridge => {
                let half = half_of(kind, great, big);
                let wide = if great { 105.0 + 25.0 * big } else { 78.0 + 16.0 * big };
                let rise = if great { 100.0 + 60.0 * high } else { 70.0 + 60.0 * high };
                let ring = ridge_ring(half, wide, &mut rng);
                let steps = vec![
                    Step { v: -half + 2.0 * half * rng.range(0.33, 0.38), rise: rng.range(13.0, 19.0), u: 0.0, tilt: rng.range(-0.3, 0.3) },
                    Step { v: -half + 2.0 * half * rng.range(0.63, 0.67), rise: rng.range(14.0, 22.0), u: 0.0, tilt: rng.range(-0.3, 0.3) },
                ];
                (ring, steps, rise, half)
            }
        };
        let mut c = Crag { poi: k, kind, at, up, ring, steps, level: 0.0, rise, great, bank: None, brow: -front - LEDGE, back: APPROACH * rise, bow: 0.0, plane, seed: rng::hash2(p.seed, 0x726f_636b, 0) };
        // The stairs to one side and the other, so the way up winds through the yards.
        let mut side = if rng.next_f64() < 0.5 { 1.0 } else { -1.0 };
        for k in 0..c.steps.len() {
            let (l, r) = c.across(&c.steps[k]);
            let room = (0.5 * (r - l) - 50.0).max(0.0);
            c.steps[k].u = 0.5 * (l + r) + side * rng.range(0.4, 0.9) * room;
            side = -side;
        }
        match kind {
            CragKind::Spire => {
                // The bank's brow a chasm's width before the rock; the first yard level with it.
                let want = -front - LEDGE - CHASM;
                let mut b = Bluff::bank(c.world(0.0, want), [-up[0], -up[1]], (5.0 * front).max(1_000.0), c.back, rise, rng::hash2(c.seed, 3, 0));
                let brow = b.at;
                for _ in 0..3 {
                    // (Its own frame runs the other way.)
                    let off = b.brow_at();
                    b.at = [brow[0] + up[0] * off, brow[1] + up[1] * off];
                }
                let q = c.world(0.0, want - 4.0);
                c.level = g(q[0], q[1]) + b.height(q[0], q[1]);
                c.brow = want;
                c.bank = Some(b);
            }
            CragKind::Ridge => {
                let q = c.world(0.0, -front);
                c.level = c.ground(q) + rise;
                c.bow = rng.range(0.06, 0.13) * c.back * side;
            }
        }
        Some(c)
    }

    /// The ground without it, near enough (ft).
    fn ground(&self, p: P) -> f64 {
        self.plane[0] + self.plane[1] * (p[0] - self.at[0]) + self.plane[2] * (p[1] - self.at[1])
    }

    #[inline]
    pub fn local(&self, p: P) -> P {
        let (dx, dy) = (p[0] - self.at[0], p[1] - self.at[1]);
        [dx * self.up[1] - dy * self.up[0], dx * self.up[0] + dy * self.up[1]]
    }

    /// The point (u, v) of its frame.
    #[inline]
    pub fn world(&self, u: f64, v: f64) -> P {
        [self.at[0] + u * self.up[1] + v * self.up[0], self.at[1] - u * self.up[0] + v * self.up[1]]
    }

    /// Where a step's line meets the curtain: least and most u.
    pub fn across(&self, s: &Step) -> (f64, f64) {
        let n = self.ring.len();
        let (mut lo, mut hi) = (f64::MAX, f64::MIN);
        for k in 0..n {
            let (a, b) = (self.ring[k], self.ring[(k + 1) % n]);
            let (da, db) = (a[1] - s.at(a[0]), b[1] - s.at(b[0]));
            if (da <= 0.0) != (db <= 0.0) {
                let u = a[0] + (b[0] - a[0]) * da / (da - db);
                (lo, hi) = (lo.min(u), hi.max(u));
            }
        }
        if lo <= hi { (lo, hi) } else { (0.0, 0.0) }
    }

    /// How far from its middle its curtain reaches (ft).
    pub fn radius(&self) -> f64 {
        self.ring.iter().map(|q| crate::core::sqrt(q[0] * q[0] + q[1] * q[1])).fold(0.0, f64::max)
    }

    /// How far from its middle any of it, or the lane up to it, reaches (ft).
    pub fn reach(&self) -> f64 {
        let rock = self.radius() + LEDGE + 2.0 * self.rise;
        match &self.bank {
            Some(b) => rock.max(-self.brow + 1.5 * b.back).max(-self.brow + 0.9 * b.len),
            None => rock.max(self.radius() + 1.35 * self.back),
        }
    }

    /// How far from the road its middle stands (ft): the slope up to it starts a little off the road.
    pub fn from_road(&self) -> f64 {
        -self.brow + 1.12 * self.back + 160.0
    }

    /// The middle of the way up to it from its gate or its bridge down to the foot of the slope
    /// (world ft).
    pub fn approach(&self) -> Vec<P> {
        let n = 24;
        (0..=n)
            .map(|k| {
                let t = k as f64 / n as f64;
                self.world(self.bend(t), self.brow - t * self.back)
            })
            .collect()
    }

    /// How far aside the approach lies `t` of the way down it (ft).
    fn bend(&self, t: f64) -> f64 {
        let s = libm::sin(std::f64::consts::PI * t.clamp(0.0, 1.0));
        let bow = if self.bank.is_some() { 0.05 * self.back * if self.seed & 1 == 0 { 1.0 } else { -1.0 } } else { self.bow };
        bow * s * s
    }

    /// The yards' height over the first at (u, v): its steps, softened over `soft` ft, and stairs.
    fn yard(&self, u: f64, v: f64, soft: f64) -> f64 {
        self.steps
            .iter()
            .map(|s| {
                let step = smoothstep(-0.5 * soft, 0.5 * soft, v - s.at(u));
                let stair = if crate::core::fabs(u - s.u) <= STAIR_HALF + 1.0 { ((v - s.at(s.u) + s.run()) / s.run()).clamp(0.0, 1.0) } else { 0.0 };
                s.rise * step.max(stair)
            })
            .sum()
    }

    /// The yard's height at a point of the world, as laid out (ft above datum).
    pub fn yard_at(&self, p: P) -> f64 {
        let q = self.local(p);
        self.level + self.yard(q[0], q[1], 5.0)
    }

    /// Whether any of it may reach into a rect, its foot widened for samples `s` ft apart.
    pub fn meets(&self, r: [f64; 4], s: f64) -> bool {
        let e = self.reach() + 3.0 * s;
        self.at[0] + e >= r[0] && self.at[0] - e <= r[2] && self.at[1] + e >= r[1] && self.at[1] - e <= r[3]
    }

    /// The height of the rock and its approach over the ground (not the bank's) at (x, y), as the
    /// finest terrain has it.
    pub fn height(&self, x: f64, y: f64) -> f64 {
        Raised::new(self, FINEST_SPACING_FT).map_or(0.0, |mut d| d.at(x, y))
    }
}

/// How far (u, v) is outside a ring (less than 0 inside it).
fn outside(ring: &[P], u: f64, v: f64) -> f64 {
    let n = ring.len();
    let (mut best, mut within) = (f64::MAX, false);
    for k in 0..n {
        let (a, b) = (ring[k], ring[(k + 1) % n]);
        let (ex, ey) = (b[0] - a[0], b[1] - a[1]);
        let t = (((u - a[0]) * ex + (v - a[1]) * ey) / (ex * ex + ey * ey)).clamp(0.0, 1.0);
        let (dx, dy) = (u - a[0] - t * ex, v - a[1] - t * ey);
        best = best.min(dx * dx + dy * dy);
        if (a[1] > v) != (b[1] > v) && u < a[0] + ex * (v - a[1]) / ey {
            within = !within;
        }
    }
    let d = crate::core::sqrt(best);
    if within { -d } else { d }
}

/// A crag made ready to be read at one level.
pub struct Raised<'a> {
    c: &'a Crag,
    share: f64,
    s: f64,
    far: f64,
    bays: Gradient,
}

impl<'a> Raised<'a> {
    /// At samples `s` ft apart; None where it is too small to show.
    pub fn new(c: &'a Crag, s: f64) -> Option<Raised<'a>> {
        let share = smoothstep(2.0, 5.0, 2.0 * c.radius() / s);
        (share > 0.0).then(|| Raised { c, share, s, far: c.reach() + 3.0 * s, bays: Gradient::new(c.seed) })
    }

    /// Its height over the ground (ft).
    pub fn at(&mut self, x: f64, y: f64) -> f64 {
        let c = self.c;
        let [u, v] = c.local([x, y]);
        if u * u + v * v > self.far * self.far {
            return 0.0;
        }
        let ground = c.ground([x, y]);
        let mut h: f64 = 0.0;
        // The rock: whole out to its ledge, then a cliff with noses and clefts, then debris.
        // (Its steps ease out over the cliff.)
        let off = outside(&c.ring, u, v);
        let top = c.level + c.yard(u, v, (2.0 * self.s).max(5.0) + 4.0 * off.max(0.0)) - ground;
        let (face, apron) = ((2.4 * self.s).max(0.2 * top), (3.0 * self.s).max(0.55 * top));
        let mut d = off - LEDGE;
        if d < face + apron + 48.0 {
            if d > 0.0 {
                let nose = 0.5 + 0.9 * self.bays.at(x / 95.0, y / 95.0) + 0.45 * self.bays.at(x / 23.0 + 7.7, y / 23.0);
                d = (d - 30.0 * nose.clamp(0.0, 1.0) * smoothstep(0.0, 12.0, d)).max(0.0);
            }
            let foot = (1.0 - d.max(0.0) / (face + apron)).max(0.0);
            h = top * (SHEER * (1.0 - smoothstep(0.0, face, d)) + (1.0 - SHEER) * foot * foot);
        }
        // A ridge's tongue of land, down from the gate to the road.
        // (Level a little way past the ledge, then falling away.)
        let start = c.brow - 24.0;
        if c.kind == CragKind::Ridge && v < c.brow + 4.0 {
            let t = ((start - v) / c.back).max(0.0);
            if t < 1.0 {
                let k = 1.0 - t;
                let along = k * k * (2.0 - k);
                let lump = self.bays.at(x / 260.0 + 3.1, y / 260.0);
                let w = FRONT + LEDGE - 12.0 + (0.10 + 0.05 * lump) * c.back * t;
                let side = crate::core::fabs(u - c.bend(t)) - w;
                let fall = (2.4 * self.s).max((0.45 + 2.4 * t) * c.rise);
                h = h.max((c.level - ground) * along * (1.0 - smoothstep(0.0, fall, side)));
            }
        }
        self.share * h.max(0.0)
    }
}

/// A spire castle's curtain: about round, its front side straight, `r` ft from its middle; and how
/// far before the middle its front is.
fn spire_ring(r: f64, rng: &mut Pcg32) -> (Vec<P>, f64) {
    let front = 0.93 * r;
    let mut ring = vec![[-FRONT, -front], [FRONT, -front]];
    let from = libm::atan2(-front, FRONT);
    let turn = std::f64::consts::TAU - (libm::atan2(-front, -FRONT) - from).abs();
    let n = 5 + (r / 60.0) as usize + rng.below(2) as usize;
    let long = rng.range(0.98, 1.16);
    for k in 1..=n {
        let a = from + turn * (k as f64 + rng.range(-0.2, 0.2)) / (n + 1) as f64;
        let q = r * rng.range(0.85, 1.12);
        ring.push([q * libm::cos(a), q * long * libm::sin(a)]);
    }
    (ring, front)
}

/// A ridge castle's curtain: `half` ft from its middle to its front, about `wide` either side of the
/// ridge's line, which wanders a little, to a blunt point at the high end.
fn ridge_ring(half: f64, wide: f64, rng: &mut Pcg32) -> Vec<P> {
    let n = 3 + (half / 110.0) as usize;
    let bow = rng.range(-0.28, 0.28) * wide;
    let mid = |t: f64| bow * libm::sin(std::f64::consts::PI * t);
    let mut ring = vec![[-FRONT, -half], [FRONT, -half]];
    let mut left = Vec::new();
    for k in 1..=n {
        for right in [true, false] {
            let t = (k as f64 + rng.range(-0.18, 0.18)) / (n as f64 + 0.6);
            let w = wide * (0.86 + 0.2 * libm::sin(std::f64::consts::PI * t)) * rng.range(0.9, 1.1);
            let v = -half + 2.0 * half * t;
            if right { ring.push([mid(t) + w, v]) } else { left.push([mid(t) - w, v]) }
        }
    }
    ring.push([0.45 * wide, half + 0.12 * wide]);
    ring.push([-0.45 * wide, half + 0.12 * wide]);
    left.reverse();
    ring.extend(left);
    ring
}

/// Every lone castle's rock, in the order of the points of interest.
pub fn all<'a>(world: &World, t0: &'a T0) -> &'a [Crag] {
    t0.bluffs.crags(|| t0.pois[..t0.base_pois.min(t0.pois.len())].iter().enumerate().filter_map(|(k, p)| Crag::of(world, t0, k, p)).collect())
}

/// Point of interest `poi`'s rock, if it is a lone castle on one.
pub fn of_poi<'a>(world: &World, t0: &'a T0, poi: usize) -> Option<&'a Crag> {
    all(world, t0).iter().find(|c| c.poi == poi)
}
