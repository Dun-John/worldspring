//! Local one-sided hills: bluffs, cuestas and crags half a mile to three and a half miles long and 80 to 400
//! ft high, a cliff on one side and a long gentle slope on the other. (The long escarpments are
//! the T0 grid's: `t0::landform`. These are smaller than its cells.)
//!
//! One chance per lattice cell, by the land round it (`chance`): common in hilly country, few in
//! lowland, none on true plains. Each is whole or not there: it stands clear of rivers, lakes,
//! roads, towns' and sites' pads and the stepped ground, made smaller where it must be. Cliffs of
//! one region face much the same way, as beds of rock dipping together do.
//!
//! A bluff is a closed-form height over (x, y), added to a tile after everything else in it
//! (`terrain_refine`) with its cliff as steep as the level's samples hold; a child takes its
//! parent's bluffs off again before refining the ground under them. So every level has the same
//! hills, sharper as the samples get finer, and nothing carved at a coarse level bites into them.

use super::crags::Crag;
use super::knolls::Knoll;
use super::quarry::Quarry;
use super::shelves::Shelves;
use crate::World;
use crate::core::hash::FastMap;
use crate::core::noise::{Gradient, smoothstep};
use crate::core::rng::{self, Pcg32};
use crate::core::tile::FINEST_SPACING_FT;
use crate::t0::{T0, biome::Biome};

const MI: f64 = 5280.0;
/// The lattice cell with one chance of a bluff (ft).
const CELL_FT: f64 = 2.2 * MI;
/// Their length along the cliff (ft).
const LEN: (f64, f64) = (0.7 * MI, 3.6 * MI);
/// Their height at the cliff's top (ft).
const RISE: (f64, f64) = (80.0, 400.0);
/// Levels with coarser samples than this (ft) show none.
pub const MAX_SPACING_FT: f64 = 700.0;
/// The share of the height in the cliff; the rest is the apron of debris under it.
const SHEER: f64 = 0.74;
/// How far the back slope's foot strays, as a share of its length.
const STRAY: f64 = 0.35;
/// Clear ground round one: from a river's bank, a road's middle and a point of interest (ft).
const RIVER_CLEAR: f64 = 350.0;
const ROAD_CLEAR: f64 = 200.0;
const POI_CLEAR: f64 = 300.0;
/// The sizes tried until one stands clear.
const FITS: [f64; 3] = [1.0, 0.68, 0.45];

/// A bluff. In its own frame `u` runs along the cliff and `v` uphill from its middle: the top of
/// the cliff is at `v = edge(u)`, the slope falls back over `back` ft behind it.
#[derive(Clone, Debug)]
pub struct Bluff {
    pub at: [f64; 2],
    /// Uphill (unit): the cliff faces the other way.
    pub up: [f64; 2],
    pub len: f64,
    pub back: f64,
    pub rise: f64,
    /// How far its ends turn back round the hill: 0.2 a straight bluff, over 1 a crag's nose.
    pub bend: f64,
    /// The share of its half length that stands at full height, 0 to 0.5.
    flat: f64,
    /// How much its edge wavers (1 the open country's; a town's own is steadier).
    waver: f64,
    /// How far the slope's foot strays (`STRAY`, less behind a castle's bank: its lane runs down it).
    stray: f64,
    seed: u64,
}

impl Bluff {
    /// How far from `at` any of it reaches (ft).
    pub fn reach(&self) -> f64 {
        let ends = self.tilt(0.5 * self.len);
        0.5 * self.len + 0.25 * self.bend * self.len + (self.back * (1.0 + STRAY) + self.apron() + self.wild()) * ends
    }

    /// How much farther than square to the edge a line straight uphill runs at `u` along it.
    #[inline]
    fn tilt(&self, u: f64) -> f64 {
        let bow = 2.0 * self.bend * u / self.len;
        crate::core::sqrt(1.0 + bow * bow)
    }

    /// The most its edge wavers (ft).
    fn wild(&self) -> f64 {
        self.waver * (0.05 * self.len + 60.0)
    }

    fn apron(&self) -> f64 {
        0.6 * self.rise
    }

    /// (x, y) in its frame.
    #[inline]
    pub fn local(&self, x: f64, y: f64) -> (f64, f64) {
        let (dx, dy) = (x - self.at[0], y - self.at[1]);
        (dx * self.up[1] - dy * self.up[0], dx * self.up[0] + dy * self.up[1])
    }

    /// The point (u, v) of its frame.
    #[inline]
    pub fn world(&self, u: f64, v: f64) -> [f64; 2] {
        [self.at[0] + u * self.up[1] + v * self.up[0], self.at[1] - u * self.up[0] + v * self.up[1]]
    }

    /// The top of its cliff every `step` ft along it, where it stands more than half its height:
    /// (u, v) in its frame, on the finest terrain.
    pub fn brow(&self, step: f64) -> Vec<(f64, f64)> {
        let Some(mut d) = Drawn::new(self, FINEST_SPACING_FT) else { return Vec::new() };
        let mut h = |u: f64, v: f64| {
            let p = self.world(u, v);
            d.at(p[0], p[1])
        };
        let n = crate::core::floor(0.5 * self.len / step) as i64;
        let mut out = Vec::new();
        for k in -n..=n {
            let u = k as f64 * step;
            let mid = self.bend * u * u / self.len;
            let far = (self.wild() + 0.3 * self.rise) * self.tilt(u);
            // Down from behind it to where the ground falls away.
            let mut v = mid + far;
            while v > mid - far && h(u, v) - h(u, v - 5.0) < 2.5 {
                v -= 5.0;
            }
            if v > mid - far && h(u, v) > 0.5 * self.rise {
                out.push((u, v));
            }
        }
        out
    }

    /// The land across the chasm from a spire castle (`lod::crags`): a cliff `rise` ft high facing it,
    /// sloping gently back from there over `back` ft.
    pub(super) fn bank(at: [f64; 2], up: [f64; 2], len: f64, back: f64, rise: f64, seed: u64) -> Bluff {
        Bluff { at, up, len, back, rise, bend: 0.6, flat: 0.1, waver: 0.36, stray: 0.1, seed }
    }

    /// Where the top of its cliff is on its middle line (v), on the finest terrain.
    pub(super) fn brow_at(&self) -> f64 {
        let far = self.wild() + 0.3 * self.rise;
        let mut v = far;
        while v > -far && self.height_at(0.0, v) - self.height_at(0.0, v - 5.0) < 1.5 {
            v -= 5.0;
        }
        v
    }

    fn height_at(&self, u: f64, v: f64) -> f64 {
        let p = self.world(u, v);
        self.height(p[0], p[1])
    }

    /// Its height over the ground at (x, y), as the finest terrain has it (ft).
    pub(crate) fn height(&self, x: f64, y: f64) -> f64 {
        Drawn::new(self, FINEST_SPACING_FT).map_or(0.0, |mut d| d.at(x, y))
    }

    /// How far below its top the cliff and the debris under it reach (ft).
    pub fn foot(&self) -> f64 {
        self.apron() + 0.3 * self.rise
    }

    /// Whether (u, v) is within `margin` ft of any of it (its wavering edge allowed for).
    fn near(&self, u: f64, v: f64, margin: f64) -> bool {
        let m = margin + self.wild();
        let c = u.clamp(-0.5 * self.len, 0.5 * self.len);
        let d = (v - self.bend * c * c / self.len) / self.tilt(c);
        crate::core::fabs(u) < 0.5 * self.len + margin && d > -self.apron() - m && d < self.back * (1.0 + 0.5 * STRAY) + m
    }
}

/// A bluff made ready to be read at one level: its noise, and how wide its cliff is there.
struct Drawn<'a> {
    b: &'a Bluff,
    share: f64,
    face: f64,
    apron: f64,
    bays: Gradient,
    nicks: Gradient,
    fine: f64,
}

impl<'a> Drawn<'a> {
    /// At samples `s` ft apart; None where it is too small to show.
    fn new(b: &'a Bluff, s: f64) -> Option<Drawn<'a>> {
        if s > MAX_SPACING_FT {
            return None;
        }
        // (Under a few dozen samples long it is a wart on the map, not a hill.)
        let share = smoothstep(40.0, 90.0, b.len.min(1.6 * b.back) / s);
        (share > 0.0).then(|| Drawn {
            b,
            share,
            face: (2.4 * s).max(0.3 * b.rise),
            apron: b.apron().max(3.0 * s),
            bays: Gradient::new(b.seed),
            nicks: Gradient::new(b.seed ^ 0x51ab_77c3),
            // (The edge's small nicks only where samples hold them.)
            fine: 1.0 - smoothstep(12.0, 45.0, s),
        })
    }

    /// Its height over the ground (ft).
    #[inline]
    fn at(&mut self, x: f64, y: f64) -> f64 {
        let b = self.b;
        let (u, v) = b.local(x, y);
        let t = crate::core::fabs(u) / b.len;
        if t >= 0.5 {
            return 0.0;
        }
        let rough = (v - b.bend * u * u / b.len) / b.tilt(u);
        let wild = b.wild();
        if rough < -self.apron - self.face - wild || rough > b.back * (1.0 + STRAY) + wild {
            return 0.0;
        }
        // The edge's bays and noses, then nicks a few dozen feet across.
        let bay = 0.24 * b.len;
        // (The slope behind forgets them a little way back: no furrows up it.)
        let waver = b.waver * (0.09 * b.len * self.bays.at(u / bay, 0.35 * v / bay) + 0.035 * b.len * self.bays.at(u / (0.3 * bay) + 31.7, 0.35 * v / (0.3 * bay)));
        let mut d = rough + waver;
        if self.fine > 0.0 {
            d += self.fine * b.waver * (38.0 * self.nicks.at(x / 150.0, y / 150.0) + 14.0 * self.nicks.at(x / 47.0 + 9.3, y / 47.0));
        }
        let half = 0.5 * self.face;
        if d <= -self.apron - half {
            return 0.0;
        }
        // The hill's own lumps: its ends and the slope's foot stray, so no two have one outline.
        let lump = self.bays.at(u / (0.4 * b.len) + 5.1, v / (0.4 * b.len) + 77.7).clamp(-1.0, 1.0);
        let along = 1.0 - smoothstep(b.flat, 0.5, t * (1.0 + 0.45 * (lump + 0.5).max(0.0) * b.waver));
        let foot = {
            let k = ((d + half + self.apron) / self.apron).clamp(0.0, 1.0);
            k * k * (1.6 - 0.6 * k)
        };
        let cliff = smoothstep(-half, half, d);
        let behind = rough + waver * (1.0 - smoothstep(0.0, 0.3 * b.back, rough));
        let k = (1.0 - behind.max(0.0) / (b.back * (1.0 + b.stray * lump))).max(0.0);
        // An even slope down from the crest, easing out at its foot.
        let slope = k * k * (2.0 - k);
        self.share * b.rise * along * slope * ((1.0 - SHEER) * foot + SHEER * cliff)
    }
}

/// The bluffs settled so far, by lattice cell, and the towns' own (each a function of the
/// generated world alone).
#[derive(Default)]
pub struct Settled(std::sync::Mutex<FastMap<(i32, i32), Option<Bluff>>>, std::sync::OnceLock<Vec<TownCliff>>, std::sync::OnceLock<Vec<Crag>>, std::sync::OnceLock<Vec<Knoll>>, std::sync::OnceLock<Vec<Shelves>>, std::sync::OnceLock<Vec<Quarry>>);

/// A copy starts empty: what is kept here is worked out again from the world as it is asked for.
impl Clone for Settled {
    fn clone(&self) -> Settled {
        Settled::default()
    }
}

impl Settled {
    /// Forgets the citadels' rock, the terraced cities' shelves and the quarries: other cities have them now.
    pub(crate) fn forget_cities(&mut self) {
        (self.3, self.4, self.5) = Default::default();
    }

    /// The lone castles' rock (`crags::all`), made by `make` the first time.
    pub(super) fn crags(&self, make: impl FnOnce() -> Vec<Crag>) -> &[Crag] {
        self.2.get_or_init(make)
    }

    /// The citadels' rock (`knolls::all`), likewise.
    pub(super) fn knolls(&self, make: impl FnOnce() -> Vec<Knoll>) -> &[Knoll] {
        self.3.get_or_init(make)
    }

    /// The terraced cities' shelves (`shelves::all`), likewise.
    pub(super) fn shelves(&self, make: impl FnOnce() -> Vec<Shelves>) -> &[Shelves] {
        self.4.get_or_init(make)
    }

    /// The quarry cities' pits (`quarry::all`), likewise.
    pub(super) fn quarries(&self, make: impl FnOnce() -> Vec<Quarry>) -> &[Quarry] {
        self.5.get_or_init(make)
    }
}

/// The hills over a stretch of country: the bluffs, and the lone castles' rock.
#[derive(Clone, Debug, Default)]
pub struct Hills {
    pub bluffs: Vec<Bluff>,
    pub crags: Vec<Crag>,
    pub knolls: Vec<Knoll>,
    pub shelves: Vec<Shelves>,
    pub quarries: Vec<Quarry>,
}

/// The bluffs (`in_rect`) and the lone castles' rock that reach into `rect`, with samples `s` ft apart.
pub fn hills(world: &World, t0: &T0, rect: [f64; 4], s: f64) -> Hills {
    let mut out = Hills { bluffs: in_rect(world, t0, rect, s), crags: super::crags::all(world, t0).iter().filter(|c| c.meets(rect, s)).cloned().collect(), knolls: super::knolls::all(world, t0).iter().filter(|k| k.meets(rect, s)).cloned().collect(), shelves: super::shelves::all(world, t0).iter().filter(|k| k.meets(rect, s)).cloned().collect(), quarries: super::quarry::all(world, t0).iter().filter(|k| k.meets(rect, s)).cloned().collect() };
    out.bluffs.extend(out.crags.iter().filter_map(|c| c.bank.clone()));
    out
}

/// The bluffs that reach into `rect` (x0, y0, x1, y1 ft) with samples `s` ft apart (their aprons
/// widen with the samples), in lattice order.
pub fn in_rect(world: &World, t0: &T0, rect: [f64; 4], s: f64) -> Vec<Bluff> {
    let ask = crate::t0::landform::strength(world.params().ruggedness);
    if ask <= 0.0 {
        return Vec::new();
    }
    // The farthest any reaches: the longest, with the most bend and back slope `propose` gives.
    let far = 2.2 * LEN.1 + 3.0 * s;
    let cell = |v: f64| crate::core::floor(v / CELL_FT) as i32;
    let mut out = Vec::new();
    for j in cell(rect[1] - far)..=cell(rect[3] + far) {
        for i in cell(rect[0] - far)..=cell(rect[2] + far) {
            let kept = t0.bluffs.0.lock().unwrap().get(&(i, j)).cloned();
            let b = kept.unwrap_or_else(|| {
                let b = settle(world, t0, ask, i, j);
                t0.bluffs.0.lock().unwrap().insert((i, j), b.clone());
                b
            });
            if let Some(b) = b {
                let r = b.reach() + 3.0 * s;
                if b.at[0] + r >= rect[0] && b.at[0] - r <= rect[2] && b.at[1] + r >= rect[1] && b.at[1] - r <= rect[3] {
                    out.push(b);
                }
            }
        }
    }
    let hits = |b: &Bluff| {
        let r = b.reach() + 3.0 * s;
        b.at[0] + r >= rect[0] && b.at[0] - r <= rect[2] && b.at[1] + r >= rect[1] && b.at[1] - r <= rect[3]
    };
    out.extend(towns(world, t0).iter().map(|c| &c.bluff).filter(|b| hits(b)).cloned());
    out
}

/// The bluffs over a stretch of country, for what is laid on the ground by hand (lanes, links,
/// created towns): `T0::ground_at` is the land without them.
pub struct Over(Hills);

impl Over {
    pub fn rect(world: &World, t0: &T0, rect: [f64; 4]) -> Over {
        Over(hills(world, t0, rect, FINEST_SPACING_FT))
    }

    /// Round some points (none, no bluffs).
    pub fn points(world: &World, t0: &T0, pts: &[[f64; 2]]) -> Over {
        let b = pts.iter().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |b, p| [b[0].min(p[0]), b[1].min(p[1]), b[2].max(p[0]), b[3].max(p[1])]);
        if pts.is_empty() { Over(Hills::default()) } else { Over::rect(world, t0, b) }
    }

    /// Their height over the ground at (x, y), as the finest terrain has it (ft).
    pub fn at(&self, x: f64, y: f64) -> f64 {
        self.0.bluffs.iter().map(|b| b.height(x, y)).chain(self.0.crags.iter().map(|c| c.height(x, y))).fold(0.0, f64::max) + self.0.knolls.iter().map(|k| k.height(x, y)).sum::<f64>() + self.0.shelves.iter().map(|k| k.height(x, y)).sum::<f64>()
            - self.0.quarries.iter().map(|q| q.depth(x, y)).sum::<f64>()
    }
}

/// How likely a bluff is at (x, y), 0..1, and how hilly the land is there, 0..1.
fn chance(world: &World, t0: &T0, x: f64, y: f64) -> (f64, f64) {
    let biome = match Biome::from_u8((t0.sample_biome(x, y, (0.0, 0.0))[0]) as u8) {
        Biome::Ocean | Biome::Lake | Biome::Swamp | Biome::SaltFlat | Biome::Ice => 0.0,
        Biome::Steppe | Biome::Savanna => 0.6,
        Biome::Tundra => 0.7,
        _ => 1.0,
    };
    if biome <= 0.0 {
        return (0.0, 0.0);
    }
    // The land's relief within four miles.
    let (mut lo, mut hi) = (f64::MAX, f64::MIN);
    for (dx, dy) in [(0.0, 0.0), (1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0), (0.7, 0.7), (-0.7, 0.7), (0.7, -0.7), (-0.7, -0.7)] {
        let h = t0.sample(x + dx * 4.0 * MI, y + dy * 4.0 * MI, 0.0);
        (lo, hi) = (lo.min(h), hi.max(h));
    }
    let relief = hi - lo.max(world.params().sea_level_ft);
    let hilly = smoothstep(120.0, 900.0, relief);
    let some = smoothstep(40.0, 160.0, relief);
    // (High ranges have their own cliffs; fewer there.)
    let ranges = 1.0 - 0.6 * smoothstep(3_000.0, 6_000.0, relief);
    // Country thick with them beside country with few.
    let mut patch = Gradient::new(world.stream("lod.bluffs.patch"));
    let thick = 0.55 + 0.9 * smoothstep(-0.3, 0.35, patch.at(x / (22.0 * MI), y / (22.0 * MI)));
    (biome * ranges * thick * (0.05 * some + 0.69 * hilly), hilly)
}

/// Lattice cell (i, j)'s bluff, if it has one.
fn settle(world: &World, t0: &T0, ask: f64, i: i32, j: i32) -> Option<Bluff> {
    let g = &world.geom;
    let key = rng::hash2(world.stream("lod.bluffs"), i as i64, j as i64);
    let mut rng = Pcg32::new(key, 1);
    let roll = rng.next_f64();
    // (Ruggedness 1, the default, asks for the chances as they are.)
    let more = (ask / crate::t0::landform::strength(1.0)).min(1.8);
    if roll >= 1.1 * more {
        return None;
    }
    let at = [(i as f64 + rng.next_f64()) * CELL_FT, (j as f64 + rng.next_f64()) * CELL_FT];
    if at[0] < 0.0 || at[1] < 0.0 || at[0] > g.map_w_ft || at[1] > g.map_h_ft {
        return None;
    }
    let (p, hilly) = chance(world, t0, at[0], at[1]);
    if roll >= p * more {
        return None;
    }
    // Short ones a little the commonest.
    let q = rng.next_f64();
    let len = LEN.0 + (LEN.1 - LEN.0) * (0.15 + 0.85 * q) * (0.45 + 0.55 * hilly);
    let rise = ((60.0 + 0.026 * len) * rng.range(0.8, 1.35) * (0.7 + 0.45 * hilly)).clamp(RISE.0, RISE.1);
    // A few are crags, their cliff turning round the hill's nose; the long ones run straight.
    let bend = if rng.next_f64() < 0.18 && len < 1.7 * MI { rng.range(0.8, 1.5) } else { rng.range(0.1, 0.45) };
    let back = (if bend > 0.5 { rng.range(0.5, 0.7) } else { rng.range(0.65, 0.95) } * len).max(8.0 * rise);
    // The region's way of dipping, the lie of the land where it slopes, and a little of its own.
    let mut dip = Gradient::new(world.stream("lod.bluffs.dip"));
    let a = std::f64::consts::TAU * 1.4 * dip.at(at[0] / (45.0 * MI), at[1] / (45.0 * MI)) + rng.range(-0.4, 0.4);
    let e = 1.5 * MI;
    let (gx, gy) = ((t0.sample(at[0] + e, at[1], 0.0) - t0.sample(at[0] - e, at[1], 0.0)) / (2.0 * e), (t0.sample(at[0], at[1] + e, 0.0) - t0.sample(at[0], at[1] - e, 0.0)) / (2.0 * e));
    let up = [libm::cos(a) + 45.0 * gx, libm::sin(a) + 45.0 * gy];
    let l = crate::core::sqrt(up[0] * up[0] + up[1] * up[1]);
    let up = if l > 1e-6 { [up[0] / l, up[1] / l] } else { [1.0, 0.0] };
    let seed = rng::hash2(key, 7, 0);
    let made = |f: f64| {
        let rise = (rise * (0.35 + 0.65 * f)).max(RISE.0);
        Bluff { at, up, len: (len * f).max(0.8 * LEN.0), back: (back * f).max(8.0 * rise), rise, bend, flat: 0.1, waver: 1.0, stray: STRAY, seed }
    };
    // What it must stand clear of, looked up once for the biggest.
    let whole = made(FITS[0]);
    let r = whole.reach();
    debug_assert!(r <= 2.2 * LEN.1);
    let rect = [at[0] - r, at[1] - r, at[0] + r, at[1] + r];
    if rect[0] < 0.0 || rect[1] < 0.0 || rect[2] > g.map_w_ft || rect[3] > g.map_h_ft {
        return None;
    }
    // (Points along the rivers and roads, and how far to keep from each.)
    let mut lines: Vec<([f64; 2], f64)> = Vec::new();
    for piece in super::rivers::pieces(&t0.rivers, rect, &|w| 0.5 * w + RIVER_CLEAR, 160.0, t0.cell_ft) {
        lines.extend(piece.pts.iter().map(|c| (c.p, 0.5 * c.w + RIVER_CLEAR)));
    }
    for piece in super::roads::pieces(&t0.roads, rect, ROAD_CLEAR, 160.0) {
        lines.extend(piece.pts.iter().map(|c| (c.p, ROAD_CLEAR)));
    }
    let near = |x: f64, y: f64, e: f64| crate::core::fabs(x - at[0]) < r + e && crate::core::fabs(y - at[1]) < r + e;
    lines.extend(crate::t0::radii::pads(t0).map(|(x, y, reach)| ([x, y], crate::t0::radii::pad_extent(reach))).filter(|&(p, e)| near(p[0], p[1], e)));
    lines.extend(t0.pois[..t0.base_pois.min(t0.pois.len())].iter().map(|p| ([p.x, p.y], POI_CLEAR)).filter(|&(p, e)| near(p[0], p[1], e)));
    lines.extend(towns(world, t0).iter().map(|c| (c.bluff.at, c.bluff.reach())).filter(|&(p, e)| near(p[0], p[1], e)));
    lines.extend(super::crags::all(world, t0).iter().map(|c| (c.at, c.reach())).filter(|&(p, e)| near(p[0], p[1], e)));
    lines.extend(t0.craters.iter().map(|c| ([c.x, c.y], 3.0 * c.r)).filter(|&(p, e)| near(p[0], p[1], e)));
    FITS.iter().map(|&f| made(f)).find(|b| {
        lines.iter().all(|&(p, clear)| {
            let (u, v) = b.local(p[0], p[1]);
            !b.near(u, v, clear)
        }) && dry(world, t0, b)
    })
}

/// Whether a bluff stands on land away from any lake or sea, and off the stepped ground.
fn dry(world: &World, t0: &T0, b: &Bluff) -> bool {
    let sea = world.params().sea_level_ft;
    let (nu, nv) = (6, 4);
    (0..=nu).all(|a| {
        let u = (a as f64 / nu as f64 - 0.5) * (b.len + 600.0);
        let e = b.bend * u * u / b.len;
        (0..=nv).all(|c| {
            let v = e - b.apron() - 300.0 + (b.back + b.apron() + 600.0) * c as f64 / nv as f64;
            let (x, y) = (b.at[0] + u * b.up[1] + v * b.up[0], b.at[1] - u * b.up[0] + v * b.up[1]);
            t0.sample_lake(x, y).1 <= 0.02 && t0.sample(x, y, 0.0) > sea + 12.0 && t0.landform_at(x, y) < 0.02
        })
    })
}

/// The hills' height over the ground at every sample of a `w` x `w` grid from `origin` (ft),
/// `s` ft apart, for i in `is` and j in `js` (0 elsewhere): where two overlap, the higher.
pub fn heights(hills: &Hills, origin: [f64; 2], s: f64, w: usize, is: std::ops::Range<usize>, js: std::ops::Range<usize>) -> Option<Vec<f32>> {
    if is.is_empty() || js.is_empty() {
        return None;
    }
    let mut out: Option<Vec<f32>> = None;
    let mut lay = |at: [f64; 2], r: f64, on: bool, h: &mut dyn FnMut(f64, f64) -> f64| {
        let span = |c: f64, o: f64, of: &std::ops::Range<usize>| {
            let (first, last) = (of.start as f64, of.end as f64 - 1.0);
            let (a, z) = (crate::core::floor((c - r - o) / s), crate::core::floor((c + r - o) / s) + 1.0);
            (z >= first && a <= last).then(|| (a.max(first) as usize, z.min(last) as usize))
        };
        let (Some((i0, i1)), Some((j0, j1))) = (span(at[0], origin[0], &is), span(at[1], origin[1], &js)) else { return };
        let grid = out.get_or_insert_with(|| vec![0.0; w * w]);
        for j in j0..=j1 {
            let y = origin[1] + j as f64 * s;
            for i in i0..=i1 {
                let h = h(origin[0] + i as f64 * s, y) as f32;
                let k = j * w + i;
                if on {
                    grid[k] += h;
                } else if h > grid[k] {
                    grid[k] = h;
                }
            }
        }
    };
    for b in &hills.bluffs {
        if let Some(mut d) = Drawn::new(b, s) {
            lay(b.at, b.reach() + 3.0 * s, false, &mut |x, y| d.at(x, y));
        }
    }
    for c in &hills.crags {
        if let Some(mut d) = super::crags::Raised::new(c, s) {
            lay(c.at, c.reach() + 3.0 * s, false, &mut |x, y| d.at(x, y));
        }
    }
    // (On whatever hill is under them, not the higher of the two.)
    for k in &hills.knolls {
        if let Some(mut d) = super::knolls::Raised::new(k, s) {
            lay(k.at, k.reach() + 3.0 * s, true, &mut |x, y| d.at(x, y));
        }
    }
    for k in &hills.shelves {
        if let Some(mut d) = super::shelves::Cut::new(k, s) {
            lay(k.at, k.reach() + 3.0 * s, true, &mut |x, y| d.at(x, y));
        }
    }
    for k in &hills.quarries {
        if let Some(mut d) = super::quarry::Dug::new(k, s) {
            lay(k.at, super::quarry::REACH_FT + 3.0 * s, true, &mut |x, y| d.at(x, y));
        }
    }
    out
}

/// A town or city on a bluff of its own (`towns`): its place in `T0::settlements`.
#[derive(Clone, Debug)]
pub struct TownCliff {
    pub town: usize,
    pub bluff: Bluff,
}

/// The land counts as hilly for `towns` from here (`chance`'s second value).
const TOWN_HILLY: f64 = 0.3;
/// The share of the hilly country's towns that could stand on a cliff that do.
const TOWN_SHARE: f64 = 1.0;
/// Their cliffs' least and most height (ft), and the slope behind them (height over length).
const TOWN_RISE: (f64, f64) = (60.0, 260.0);
const TOWN_SLOPE: f64 = 0.075;

/// The towns and cities with a cliff for one side: on the slope behind its top, which falls away
/// just outside them. (Villages have none.) A big city may have a crag in its edge instead, where
/// its castle goes.
pub fn towns<'a>(world: &World, t0: &'a T0) -> &'a [TownCliff] {
    t0.bluffs.1.get_or_init(|| {
        if crate::t0::landform::strength(world.params().ruggedness) <= 0.0 {
            return Vec::new();
        }
        (0..t0.settlements.len())
            .filter_map(|k| {
                let key = rng::hash2(world.stream("lod.bluffs.town"), t0.settlements[k].seed as i64, 0);
                (rng::unit(rng::hash2(key, 1, 0)) < TOWN_SHARE).then(|| town_cliff(world, t0, k, key)).flatten().map(|bluff| TownCliff { town: k, bluff })
            })
            .collect()
    })
}

/// How hilly the country is round (x, y), 0 to 1.
pub fn hilly(world: &World, t0: &T0, x: f64, y: f64) -> f64 {
    chance(world, t0, x, y).1
}

/// Whether settlement `k` is one that may have a cliff: a town or a city in hilly country, off the sea.
pub fn may_have_cliff(world: &World, t0: &T0, k: usize) -> bool {
    let s = &t0.settlements[k];
    s.tier >= crate::t0::settle::Tier::Town && !s.coastal && hilly(world, t0, s.x, s.y) >= TOWN_HILLY
}

/// A bluff for settlement `k` that fits its rivers, roads and neighbours, if any does.
fn town_cliff(world: &World, t0: &T0, k: usize, key: u64) -> Option<Bluff> {
    use crate::t0::radii;
    if !may_have_cliff(world, t0, k) {
        return None;
    }
    let s = &t0.settlements[k];
    let c = [s.x, s.y];
    let r = radii::urban_radius(s.tier, s.population);
    let roll = |n: i64| rng::unit(rng::hash2(key, n, 1));
    // All that is near it, once.
    let far = 7.0 * r;
    let rect = [c[0] - far, c[1] - far, c[0] + far, c[1] + far];
    let g = &world.geom;
    if rect[0] < 0.0 || rect[1] < 0.0 || rect[2] > g.map_w_ft || rect[3] > g.map_h_ft {
        return None;
    }
    let rivers: Vec<([f64; 2], f64)> =
        super::rivers::pieces(&t0.rivers, rect, &|w| 0.5 * w, 80.0, t0.cell_ft).iter().flat_map(|p| p.pts.iter().map(|q| (q.p, 0.5 * q.w + (2.0 * q.w).max(80.0))).collect::<Vec<_>>()).collect();
    let roads = super::roads::pieces(&t0.roads, rect, 0.0, 80.0);
    let others: Vec<([f64; 2], f64)> = radii::pads(t0).filter(|p| p.0 != c[0] || p.1 != c[1]).map(|(x, y, e)| ([x, y], radii::pad_extent(e))).chain(t0.pois[..t0.base_pois.min(t0.pois.len())].iter().map(|p| ([p.x, p.y], POI_CLEAR))).chain(super::crags::all(world, t0).iter().map(|c| (c.at, c.reach()))).collect();
    // The land's own fall: a cliff looks out over it.
    let e = 3_000.0;
    let fall = [t0.sample(c[0] + e, c[1], 0.0) - t0.sample(c[0] - e, c[1], 0.0), t0.sample(c[0], c[1] + e, 0.0) - t0.sample(c[0], c[1] - e, 0.0)];
    let fl = crate::core::sqrt(fall[0] * fall[0] + fall[1] * fall[1]).max(1e-6);
    let mut ways: Vec<(f64, [f64; 2])> = (0..16)
        .map(|n| {
            let a = std::f64::consts::TAU * (n as f64 + roll(2)) / 16.0;
            let up = [libm::cos(a), libm::sin(a)];
            ((up[0] * fall[0] + up[1] * fall[1]) / fl + 0.8 * roll(10 + n), up)
        })
        .collect();
    ways.sort_by(|a, b| b.0.total_cmp(&a.0));
    let crag = s.tier >= crate::t0::settle::Tier::City && roll(3) < 0.4;
    let bend = 0.7 + 0.5 * roll(4);
    let seed = rng::hash2(key, 7, 0);
    // (Length, back slope and bend, in the town's radii: the longest first; a crag's before them.)
    let shapes = [(2.6, 1.6, 1.3, 0.2), (4.2, 2.5, bend, 0.27), (3.6, 2.0, bend, 0.28), (3.4, 1.5, bend, 0.29), (2.6, 1.5, 1.3, 0.2)];
    for &(len, back, bend, flat) in &shapes[if crag { 0 } else { 1 }..] {
        let rise = ((if flat < 0.25 { 1.3 } else { 1.0 }) * TOWN_SLOPE * back * r).min(TOWN_RISE.1);
        if rise < TOWN_RISE.0 {
            continue;
        }
        for &(_, up) in &ways {
            let b = Bluff { at: [c[0] - 0.93 * r * up[0], c[1] - 0.93 * r * up[1]], up, len: len * r, back: back * r, rise, bend, flat, waver: 0.3, stray: STRAY, seed };
            if town_fits(world, t0, &b, c, &rivers, &roads, &others) {
                return Some(b);
            }
        }
    }
    None
}

/// Whether a town's bluff leaves its rivers and neighbours as they are, its roads climbable and
/// none of them below its cliff.
fn town_fits(world: &World, t0: &T0, b: &Bluff, c: [f64; 2], rivers: &[([f64; 2], f64)], roads: &[super::roads::RoadPiece], others: &[([f64; 2], f64)]) -> bool {
    let Some(mut d) = Drawn::new(b, FINEST_SPACING_FT) else { return false };
    let mut low = |p: [f64; 2], m: f64| [[0.0, 0.0], [m, 0.0], [-m, 0.0], [0.0, m], [0.0, -m]].iter().all(|o| d.at(p[0] + o[0], p[1] + o[1]) < 0.5);
    if !rivers.iter().all(|&(p, m)| low(p, m)) {
        return false;
    }
    if others.iter().any(|&(p, m)| {
        let (u, v) = b.local(p[0], p[1]);
        b.near(u, v, m)
    }) {
        return false;
    }
    for piece in roads {
        let most = piece.class.max_grade();
        for w in piece.pts.windows(2) {
            let (p, q) = (w[0].p, w[1].p);
            let (hp, hq) = (d.at(p[0], p[1]), d.at(q[0], q[1]));
            let l = crate::core::sqrt((p[0] - q[0]) * (p[0] - q[0]) + (p[1] - q[1]) * (p[1] - q[1]));
            if hp.max(hq) > 0.0 && crate::core::fabs(w[1].z + hq - w[0].z - hp) > most * l.max(1.0) {
                return false;
            }
            // (None comes up to the town from under the cliff, whose line curves uphill to its ends,
            // nor so near an end that its gate would be on the edge.)
            let n = crate::core::ceil(l / 30.0).max(1.0) as i64;
            for k in 0..n {
                let t = k as f64 / n as f64;
                let s = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
                let (u, v) = b.local(s[0], s[1]);
                let out = crate::core::sqrt((s[0] - c[0]) * (s[0] - c[0]) + (s[1] - c[1]) * (s[1] - c[1]));
                if v < b.bend * u * u / b.len + 0.2 * b.rise + 0.12 * b.len && crate::core::fabs(u) < 0.62 * b.len && out < 1.6 * b.len {
                    return false;
                }
            }
        }
    }
    dry(world, t0, b)
}
