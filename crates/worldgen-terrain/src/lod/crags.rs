//! The rock under the world's lone castles (`t0::castles`): raised for each, so its walls run along
//! the edge of the rock and its yards step up it.
//!
//! A spire castle stands on a crag sheer on every side, with a gentle bank before it (an ordinary
//! `Bluff`) whose cliff faces it across a chasm: its bridge spans that. A ridge castle stands on a
//! long narrow ridge, its gate at the low end, where a tongue of land slopes down to the road.
//! A twin-tower stronghold and an old patched castle stand on one-sided hills, sheer behind and gentle
//! before the gate; a ringed fortress and an abbey on broad hills, gentle most of the way round (the
//! fortress's inner ring on higher rock); a hold on a terrace built out from the foot of a cliff; a
//! water castle on rock in a lake or the sea, its causeway's end on the shore.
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
    /// Two great towers and the hall between them on the drop, over water or a valley.
    Twin,
    /// A terrace at the foot of a cliff.
    Face,
    /// Its walls out of the water.
    Water,
    /// One ring within another.
    Ringed,
    Abbey,
    Patched,
}

impl CragKind {
    pub const ALL: [CragKind; 8] = [Self::Spire, Self::Ridge, Self::Twin, Self::Face, Self::Water, Self::Ringed, Self::Abbey, Self::Patched];

    /// Its name in a world file (`world::CASTLE_TYPES`, in `ALL`'s order).
    pub fn named(name: &str) -> Option<CragKind> {
        crate::world::CASTLE_TYPES.iter().position(|t| *t == name).map(|k| Self::ALL[k])
    }

    /// How its rock falls away: the way it is gentlest (radians off the gate's), and between which
    /// cosines of the angle from there the slope gives way to the cliff, and the least share of slope.
    fn lie(self, lean: f64) -> Option<(f64, f64, f64, f64)> {
        match self {
            Self::Twin => Some((0.0, -0.45, 0.35, 0.0)),
            Self::Patched => Some((0.6 * lean, -0.35, 0.45, 0.0)),
            Self::Ringed => Some((0.8 * lean, -1.0, 0.1, 0.35)),
            Self::Abbey => Some((0.9 * lean, -1.0, -0.2, 0.45)),
            _ => None,
        }
    }
}

/// From the curtain's line to the edge of the rock (ft): its towers stand on the rock.
const LEDGE: f64 = 17.0;
/// The same for an inner ring.
const INNER_LEDGE: f64 = 24.0;
/// The curtain's front side, where the gate is, half as long as this either way (ft).
const FRONT: f64 = 48.0;
/// The chasm under a spire castle's bridge, brow to rock (ft).
const CHASM: f64 = 88.0;
/// The share of the height in the cliff; the rest is the debris under it.
const SHEER: f64 = 0.8;
/// A stair between two yards (built on the lower one, `town::stonestair`; the rock has none): its run for
/// each foot it climbs, and how deep a landing half way up a long one is, from what rise (ft).
const STAIR_RUN: f64 = 2.0;
pub const STAIR_LANDING: f64 = 5.0;
const LONG_RISE: f64 = 12.0;
/// The hill over a hold runs back this many times its cliff's height.
const CREST: f64 = 8.0;
/// A water castle's causeway, shore to gate (ft): least and most. The radius of its gate islet.
pub const CAUSEWAY: (f64, f64) = (150.0, 420.0);
pub const ISLET: f64 = 27.0;
/// The spacing of the ground sampled under a water castle, and how many a side.
const BED: f64 = 24.0;
const BED_N: usize = 65;
/// How long the approach is for each foot it climbs.
const APPROACH: f64 = 9.0;
/// Sizes from here (of `SIZES`) are the world's few great ones.
pub const GREAT: u8 = 11;
pub const SIZES: u8 = 16;
/// How big for an ordinary one (0..1) a castle with the narrowest stairs is, at most.
const SMALL: f64 = 0.3;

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
        stair_run(self.rise)
    }
}

/// How long a stair climbing `rise` ft is, its landing with it (ft).
fn stair_run(rise: f64) -> f64 {
    STAIR_RUN * rise + if rise >= LONG_RISE { STAIR_LANDING } else { 0.0 }
}

/// The inner ring of a ringed fortress, on rock of its own: its curtain's line, its first side its
/// gate's, and how high it stands over the outer yard. A stair comes up to the gate.
#[derive(Clone, Debug)]
pub struct Inner {
    pub ring: Vec<P>,
    pub rise: f64,
}

impl Inner {
    /// The middle of its gate and the way out of it (u, v).
    pub fn gate(&self) -> (P, P) {
        let (a, b) = (self.ring[0], self.ring[1]);
        let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
        let l = crate::core::sqrt(dx * dx + dy * dy);
        ([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])], [dy / l, -dx / l])
    }

    /// How far out from the gate the stair starts, and where it ends (ft).
    pub fn stair(&self) -> (f64, f64) {
        (INNER_LEDGE + stair_run(self.rise), INNER_LEDGE)
    }

    fn height(&self, u: f64, v: f64, soft: f64) -> f64 {
        self.rise * (1.0 - smoothstep(-0.5 * soft, 0.5 * soft, outside(&self.ring, u, v) - INNER_LEDGE))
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
    /// One of the smallest.
    pub small: bool,
    /// The land across a spire castle's chasm, and where its bridge leaves it (v).
    pub bank: Option<Bluff>,
    pub brow: f64,
    pub inner: Option<Inner>,
    /// How high the cliff over a hold's terrace is (ft; 0 for the others).
    pub wall: f64,
    /// The water a castle stands in, or over (ft above datum).
    pub water: Option<f64>,
    /// The ground under a castle in the water, every `BED` ft of its frame (`BED_N` a side, `BED_N / 2`
    /// at its middle).
    bed: Vec<f64>,
    /// Which way its slope leans (-1..1: `CragKind::lie`).
    lean: f64,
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
    let kind = CragKind::ALL[(seed >> 20 & 7) as usize];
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
        (CragKind::Twin, false) => 155.0 + 45.0 * big,
        (CragKind::Twin, true) => 270.0 + 80.0 * big,
        (CragKind::Face, false) => 150.0 + 45.0 * big,
        (CragKind::Face, true) => 260.0 + 70.0 * big,
        (CragKind::Water, false) => 128.0 + 52.0 * big,
        (CragKind::Water, true) => 240.0 + 70.0 * big,
        (CragKind::Ringed, false) => 190.0 + 35.0 * big,
        (CragKind::Ringed, true) => 340.0 + 140.0 * big,
        (CragKind::Abbey, false) => 175.0 + 35.0 * big,
        (CragKind::Abbey, true) => 270.0 + 60.0 * big,
        (CragKind::Patched, false) => 140.0 + 60.0 * big,
        (CragKind::Patched, true) => 260.0 + 90.0 * big,
    }
}

/// `half_of` a castle's seed.
pub fn half(p: &Poi) -> f64 {
    let (kind, great, big) = size_of(p.seed);
    half_of(kind, great, big)
}

/// How far from a lone castle's middle its yards and its bridge reach (ft): the ground its layout is
/// planned on (`radii::pads`).
pub fn pad(p: &Poi) -> f64 {
    let (kind, great, big) = size_of(p.seed);
    1.25 * half_of(kind, great, big) + if kind == CragKind::Water { CAUSEWAY.1 } else { 150.0 }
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

/// How far off along `up` from `at` the water starts, looked for from `from` to `to` ft out; None: no
/// water there.
pub fn shore(t0: &T0, at: P, up: P, from: f64, to: f64, wet: bool) -> Option<f64> {
    let n = ((to - from) / 5.0) as i64;
    (0..=n).map(|k| from + 5.0 * k as f64).find(|d| (t0.sample_lake(at[0] + d * up[0], at[1] + d * up[1]).1 >= 0.5) == wet)
}

impl Crag {
    /// The rock of point of interest `k`, if it is a castle of the world's own.
    pub fn of(world: &World, t0: &T0, k: usize, p: &Poi) -> Option<Crag> {
        let mut c = Crag::without_bed(world, t0, k, p)?;
        if c.kind == CragKind::Water {
            let lattice = world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1));
            c.bed = (0..BED_N * BED_N)
                .map(|k| {
                    let q = c.world(((k % BED_N) as f64 - (BED_N / 2) as f64) * BED, ((k / BED_N) as f64 - (BED_N / 2) as f64) * BED);
                    t0.ground_at(q[0], q[1], lattice)
                })
                .collect();
        }
        Some(c)
    }

    /// `of`, one in the water without the lake bed under it (`bed`, the most of its cost): enough to tell where
    /// it stands and how high.
    pub fn without_bed(world: &World, t0: &T0, k: usize, p: &Poi) -> Option<Crag> {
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
        let (mut inner, mut wall, mut water, mut brow) = (None, 0.0, None, None);
        let half = half_of(kind, great, big);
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
            CragKind::Twin => {
                let deep = half * rng.range(0.66, 0.76);
                let rise = if great { 80.0 + 50.0 * high } else { 60.0 + 40.0 * high };
                let j = |rng: &mut Pcg32| rng.range(0.94, 1.06);
                let ring = vec![[-FRONT, -deep], [FRONT, -deep], [0.74 * half * j(&mut rng), -0.82 * deep * j(&mut rng)], [half * j(&mut rng), -0.15 * deep], [0.95 * half * j(&mut rng), deep], [-0.95 * half * j(&mut rng), deep], [-half * j(&mut rng), -0.15 * deep], [-0.74 * half * j(&mut rng), -0.82 * deep * j(&mut rng)]];
                (ring, Vec::new(), rise, deep)
            }
            CragKind::Face => {
                let deep = half * rng.range(0.6, 0.68);
                let rise = 26.0 + 14.0 * high;
                wall = if great { 170.0 + 70.0 * high } else { 120.0 + 70.0 * high };
                let j = |rng: &mut Pcg32| rng.range(0.93, 1.07);
                let ring = vec![[-FRONT, -deep], [FRONT, -deep], [0.72 * half * j(&mut rng), -0.78 * deep * j(&mut rng)], [half * j(&mut rng), -0.1 * deep], [half * j(&mut rng), deep], [-half * j(&mut rng), deep], [-half * j(&mut rng), -0.1 * deep], [-0.72 * half * j(&mut rng), -0.78 * deep * j(&mut rng)]];
                (ring, Vec::new(), rise, deep)
            }
            CragKind::Water => {
                let rise = 9.0 + 3.0 * high;
                let n = if great { 11 } else { 9 };
                let ring = oval_ring(half, half * rng.range(0.84, 0.96), n, 0.05, &mut rng);
                (ring, Vec::new(), rise, half)
            }
            CragKind::Ringed => {
                let rise = if great { 70.0 + 40.0 * high } else { 45.0 + 35.0 * high };
                let ring = oval_ring(half, half * rng.range(0.9, 1.0), if great { 13 } else { 9 }, 0.08, &mut rng);
                // (Its gate well round from the outer one, never in line with it.)
                let turn = rng.range(0.75, 1.1) * if rng.next_f64() < 0.5 { 1.0 } else { -1.0 };
                let (ct, st) = (libm::cos(turn), libm::sin(turn));
                let r = 0.53 * half;
                let q = oval_ring(r, r * rng.range(0.88, 0.98), if great { 9 } else { 7 }, 0.05, &mut rng);
                inner = Some(Inner { ring: q.iter().map(|p| [ct * p[0] - st * p[1], st * p[0] + ct * p[1] + 0.06 * half]).collect(), rise: if great { rng.range(16.0, 22.0) } else { rng.range(11.0, 15.0) } });
                let front = -ring[0][1];
                (ring, Vec::new(), rise, front)
            }
            CragKind::Abbey => {
                let rise = 24.0 + 22.0 * high;
                let ring = oval_ring(half, half * rng.range(0.88, 0.98), if great { 11 } else { 9 }, 0.05, &mut rng);
                let front = -ring[0][1];
                (ring, Vec::new(), rise, front)
            }
            CragKind::Patched => {
                let rise = if great { 70.0 + 40.0 * high } else { 50.0 + 45.0 * high };
                let ring = oval_ring(half, half * rng.range(0.84, 1.0), if great { 11 } else { 9 }, 0.16, &mut rng);
                let front = -ring[0][1];
                let steps = vec![Step { v: half * rng.range(0.0, 0.14), rise: rng.range(9.0, 14.0), u: 0.0, tilt: rng.range(-0.25, 0.25) }];
                (ring, steps, rise, front)
            }
        };
        let front = if kind == CragKind::Water { -ring[0][1] } else { front };
        let lean = if matches!(kind, CragKind::Spire | CragKind::Ridge) { 0.0 } else { rng.range(-1.0, 1.0) };
        if kind == CragKind::Water {
            // Its causeway runs back to the shore, and its rock stands on the bed as it lies there.
            let d = shore(t0, at, [-up[0], -up[1]], front, front + CAUSEWAY.1 + 60.0, false)?;
            brow = Some(-d - 24.0);
            water = Some(t0.sample_lake(at[0], at[1]).0 as f64);
        } else if kind == CragKind::Twin {
            let b = ring[4][1];
            water = shore(t0, at, up, b, b + 200.0, true).map(|d| t0.sample_lake(at[0] + (d + 5.0) * up[0], at[1] + (d + 5.0) * up[1]).0 as f64);
        }
        let mut c = Crag { poi: k, kind, at, up, ring, steps, level: 0.0, rise, great, small: !great && big < SMALL, bank: None, brow: brow.unwrap_or(-front - LEDGE), back: APPROACH * rise, bow: 0.0, plane, inner, wall, water, bed: Vec::new(), lean, seed: rng::hash2(p.seed, 0x726f_636b, 0) };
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
            CragKind::Water => {
                c.level = c.water.unwrap_or(0.0) + rise;
                c.back = APPROACH * (c.level - g(at[0] + c.brow * up[0], at[1] + c.brow * up[1])).max(4.0) + 60.0;
            }
            _ => {
                let q = c.world(0.0, -front);
                c.level = c.ground(q) + rise;
                c.back = if kind == CragKind::Face { 8.0 } else { 7.5 } * rise + 60.0;
                c.bow = 0.07 * c.back * lean;
            }
        }
        Some(c)
    }

    /// The ground without it, near enough (ft).
    fn ground(&self, p: P) -> f64 {
        if !self.bed.is_empty() {
            let q = self.local(p);
            let at = |v: f64| (v / BED + (BED_N / 2) as f64).clamp(0.0, (BED_N - 1) as f64 - 1e-9);
            let (x, y) = (at(q[0]), at(q[1]));
            let (i, j) = (x as usize, y as usize);
            let (fx, fy) = (x - i as f64, y - j as f64);
            let b = |i: usize, j: usize| self.bed[j * BED_N + i];
            return (b(i, j) * (1.0 - fx) + b(i + 1, j) * fx) * (1.0 - fy) + (b(i, j + 1) * (1.0 - fx) + b(i + 1, j + 1) * fx) * fy;
        }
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

    /// How far toward its cliffs (from its slope) a point of its frame lies: the more the steeper there.
    pub fn sheer(&self, q: P) -> f64 {
        let way = self.kind.lie(self.lean).map_or(0.0, |l| l.0);
        (q[1] * libm::cos(way) - q[0] * libm::sin(way)) / crate::core::sqrt(q[0] * q[0] + q[1] * q[1]).max(1.0)
    }

    /// A castle of a kind drawn by hand: its curtain on the outline drawn (`ring`, world ft,
    /// anticlockwise, the main gate in its first side's middle), on the ground as it lies.
    pub fn drawn(kind: CragKind, ring: &[P], seed: u64) -> Crag {
        let n = ring.len() as f64;
        let (a, b) = (ring[0], ring[1]);
        let l = crate::core::sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])).max(1e-9);
        let up = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
        let gate = [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])];
        let deep = ring.iter().map(|q| (q[0] - gate[0]) * up[0] + (q[1] - gate[1]) * up[1]).sum::<f64>() / n;
        let at = [gate[0] + deep * up[0], gate[1] + deep * up[1]];
        let mut c = Crag { poi: usize::MAX, kind, at, up, ring: Vec::new(), steps: Vec::new(), level: 0.0, rise: 0.0, great: false, small: false, bank: None, brow: 0.0, inner: None, wall: 0.0, water: None, bed: Vec::new(), lean: 0.0, back: 0.0, bow: 0.0, plane: [0.0; 3], seed };
        c.ring = ring.iter().map(|q| c.local(*q)).collect();
        c.great = c.radius() >= 240.0;
        // (An inner ring where the yard holds one: half as wide, its gate round from the outer one.)
        if kind == CragKind::Ringed {
            let least = (0..72).map(|k| k as f64 * std::f64::consts::TAU / 72.0).map(|t| (0..200).map(|k| 3.0 * k as f64).find(|r| outside(&c.ring, r * libm::cos(t), r * libm::sin(t)) >= 0.0).unwrap_or(600.0)).fold(f64::MAX, f64::min);
            let r = 0.5 * least;
            if r >= 70.0 {
                let q = oval_ring(r, r, 7, 0.0, &mut Pcg32::new(seed, 5));
                let t = if seed & 1 == 0 { 0.9 } else { -0.9 };
                let (ct, st) = (libm::cos(t), libm::sin(t));
                c.inner = Some(Inner { ring: q.iter().map(|p| [ct * p[0] - st * p[1], st * p[0] + ct * p[1]]).collect(), rise: 0.0 });
            }
        }
        c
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

    /// How wide the stairs between its yards are (ft, whole squares): a great castle's broad, a small one's
    /// a single square.
    pub fn stair_width(&self) -> f64 {
        if self.great {
            20.0
        } else if self.small {
            5.0
        } else {
            10.0
        }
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
            None if self.kind == CragKind::Face => rock.max(self.radius() + 1.35 * self.back).max(self.ring[4][1] + 1.2 * CREST * self.wall).max(self.hill() + 60.0),
            None if self.kind == CragKind::Water => rock.max(-self.brow + 1.2 * self.back),
            None => rock.max(self.radius() + 1.35 * self.back),
        }
    }

    /// Half how long the hill over a hold is (ft).
    fn hill(&self) -> f64 {
        self.radius() + 3.0 * self.wall + 120.0
    }

    /// How far from the road its middle stands (ft): the slope up to it starts a little off the road.
    pub fn from_road(&self) -> f64 {
        -self.brow + if self.kind.lie(0.0).is_some() { 1.35 } else { 1.12 } * self.back + 160.0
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

    /// The yards' height over the first at (u, v): its steps, softened over `soft` ft.
    fn yard(&self, u: f64, v: f64, soft: f64) -> f64 {
        self.steps
            .iter()
            .map(|s| s.rise * smoothstep(-0.5 * soft, 0.5 * soft, v - s.at(u)))
            .sum::<f64>()
            + self.inner.as_ref().map_or(0.0, |i| i.height(u, v, soft))
    }

    /// Where a water castle's gate islet stands (v).
    pub fn islet(&self) -> f64 {
        0.5 * (self.brow + self.ring[0][1] - LEDGE)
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
        // (A water castle's rock is trimmed close to its walls.)
        let trim = if c.kind == CragKind::Water { 0.2 } else { 1.0 };
        let mut d = off - if c.kind == CragKind::Water { 15.0 } else { LEDGE };
        // (How much of its fall is slope rather than cliff, this way out from its middle.)
        let gentle = c.kind.lie(c.lean).map_or(0.0, |(way, lo, hi, least)| {
            let r = crate::core::sqrt(u * u + v * v).max(1.0);
            least + (1.0 - least) * smoothstep(lo, hi, (u * libm::sin(way) - v * libm::cos(way)) / r)
        });
        if gentle > 0.0 {
            let lump = 1.0 + 0.3 * self.bays.at(x / 340.0 + 11.3, y / 340.0) * smoothstep(0.0, 120.0, d);
            let k = (1.0 - (d - 14.0).max(0.0) * lump / c.back.max(4.0 * self.s)).max(0.0);
            h = top * gentle * k * k * (2.0 - k);
        }
        if gentle < 1.0 && d < face + apron + 48.0 {
            if d > 0.0 {
                let nose = 0.5 + 0.9 * self.bays.at(x / 95.0, y / 95.0) + 0.45 * self.bays.at(x / 23.0 + 7.7, y / 23.0);
                d = (d - 30.0 * trim * nose.clamp(0.0, 1.0) * smoothstep(0.0, 12.0, d)).max(0.0);
            }
            let foot = (1.0 - d.max(0.0) / (face + apron)).max(0.0);
            h += (1.0 - gentle) * top * (SHEER * (1.0 - smoothstep(0.0, face, d)) + (1.0 - SHEER) * foot * foot);
        }
        // The cliff over a hold's terrace, its edge wandering back from it, and the hill behind.
        if c.kind == CragKind::Face {
            let past = (crate::core::fabs(u) - c.ring[3][0].max(-c.ring[6][0])).max(0.0);
            let nose = 0.5 + 0.7 * self.bays.at(x / 150.0 + 5.1, y / 150.0) + 0.4 * self.bays.at(x / 31.0, y / 31.0 + 2.3);
            let edge = c.ring[4][1].max(c.ring[5][1]) + 5.0 + 30.0 * nose.clamp(0.0, 1.0) * smoothstep(0.0, 60.0, past) + past * past / (1.6 * c.hill());
            let ends = 1.0 - smoothstep(0.35 * c.hill(), c.hill(), crate::core::fabs(u));
            let full = (c.level + c.wall - ground) * ends;
            let on = smoothstep(0.0, (2.4 * self.s).max(0.22 * full), v - edge);
            let k = (1.0 - (v - edge).max(0.0) / (CREST * c.wall)).max(0.0);
            h = h.max(full * on * k * k * (3.0 - 2.0 * k));
        }
        // A ridge's tongue of land, down from the gate to the road.
        // (Level a little way past the ledge, then falling away.)
        let start = c.brow - 24.0;
        if matches!(c.kind, CragKind::Ridge | CragKind::Face | CragKind::Water) && v < c.brow + 4.0 {
            let t = ((start - v) / c.back).max(0.0);
            if t < 1.0 {
                let k = 1.0 - t;
                let along = k * k * (2.0 - k);
                let lump = self.bays.at(x / 260.0 + 3.1, y / 260.0);
                let w = if c.kind == CragKind::Water { 20.0 } else { FRONT + LEDGE - 12.0 } + (0.10 + 0.05 * lump) * c.back * t;
                let side = crate::core::fabs(u - c.bend(t)) - w;
                let fall = (2.4 * self.s).max((0.45 + 2.4 * t) * c.rise);
                h = h.max((c.level - ground) * along * (1.0 - smoothstep(0.0, fall, side)));
            }
        }
        // The islet its causeway breaks at.
        if c.kind == CragKind::Water {
            let dv = v - c.islet();
            let off = crate::core::sqrt(u * u + dv * dv) - ISLET;
            h = h.max((c.level - ground) * (1.0 - smoothstep(0.0, (2.4 * self.s).max(14.0), off)));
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

/// An uneven oval curtain of `n` corners and a straight front, `a` across and `b` deep either way of its
/// middle, each corner `wild` of that in or out.
fn oval_ring(a: f64, b: f64, n: usize, wild: f64, rng: &mut Pcg32) -> Vec<P> {
    let front = 0.95 * b;
    let from = libm::atan2(-front, FRONT);
    let turn = std::f64::consts::TAU - crate::core::fabs(libm::atan2(-front, -FRONT) - from);
    let mut ring = vec![[-FRONT, -front], [FRONT, -front]];
    for k in 1..=n {
        let t = from + turn * (k as f64 + rng.range(-0.14, 0.14)) / (n + 1) as f64;
        let q = 1.0 + rng.range(-wild, 0.75 * wild);
        ring.push([a * q * libm::cos(t), b * q * libm::sin(t)]);
    }
    ring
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

/// What the way down at point of interest `poi` is asked to lead to: as its maker chose, or a hold's halls
/// cut in its rock.
pub fn spec_of(t0: &T0, poi: usize) -> crate::model::under::SiteSpec {
    if let Some(c) = t0.created_site(poi) {
        return c.spec;
    }
    let held = t0.pois.get(poi).is_some_and(|p| p.kind == PoiKind::Castle && p.stroke.is_none() && size_of(p.seed).0 == CragKind::Face);
    crate::model::under::SiteSpec { theme: held.then(|| crate::model::under::theme("dwarven_hall")).flatten().map(|i| i as u8), ..Default::default() }
}
