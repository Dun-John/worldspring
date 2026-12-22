//! Local one-sided hills: bluffs, cuestas and crags half a mile to three miles long and 80 to 400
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
const LEN: (f64, f64) = (0.5 * MI, 3.0 * MI);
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
        0.05 * self.len + 60.0
    }

    fn apron(&self) -> f64 {
        0.6 * self.rise
    }

    /// (x, y) in its frame.
    #[inline]
    fn local(&self, x: f64, y: f64) -> (f64, f64) {
        let (dx, dy) = (x - self.at[0], y - self.at[1]);
        (dx * self.up[1] - dy * self.up[0], dx * self.up[0] + dy * self.up[1])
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
        let share = smoothstep(4.0, 9.0, b.len.min(1.6 * b.back) / s);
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
        let waver = 0.09 * b.len * self.bays.at(u / bay, 0.35 * v / bay) + 0.035 * b.len * self.bays.at(u / (0.3 * bay) + 31.7, 0.35 * v / (0.3 * bay));
        let mut d = rough + waver;
        if self.fine > 0.0 {
            d += self.fine * (38.0 * self.nicks.at(x / 150.0, y / 150.0) + 14.0 * self.nicks.at(x / 47.0 + 9.3, y / 47.0));
        }
        let half = 0.5 * self.face;
        if d <= -self.apron - half {
            return 0.0;
        }
        // The hill's own lumps: its ends and the slope's foot stray, so no two have one outline.
        let lump = self.bays.at(u / (0.4 * b.len) + 5.1, v / (0.4 * b.len) + 77.7).clamp(-1.0, 1.0);
        let along = 1.0 - smoothstep(0.1, 0.5, t * (1.0 + 0.45 * (lump + 0.5).max(0.0)));
        let foot = {
            let k = ((d + half + self.apron) / self.apron).clamp(0.0, 1.0);
            k * k * (1.6 - 0.6 * k)
        };
        let cliff = smoothstep(-half, half, d);
        let behind = rough + waver * (1.0 - smoothstep(0.0, 0.3 * b.back, rough));
        let k = (1.0 - behind.max(0.0) / (b.back * (1.0 + STRAY * lump))).max(0.0);
        // An even slope down from the crest, easing out at its foot.
        let slope = k * k * (2.0 - k);
        self.share * b.rise * along * slope * ((1.0 - SHEER) * foot + SHEER * cliff)
    }
}

/// The bluffs settled so far, by lattice cell (each a function of the world alone).
#[derive(Default)]
pub struct Settled(std::sync::Mutex<FastMap<(i32, i32), Option<Bluff>>>);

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
    out
}

/// The bluffs over a stretch of country, for what is laid on the ground by hand (lanes, links,
/// created towns): `T0::ground_at` is the land without them.
pub struct Over(Vec<Bluff>);

impl Over {
    pub fn rect(world: &World, t0: &T0, rect: [f64; 4]) -> Over {
        Over(in_rect(world, t0, rect, FINEST_SPACING_FT))
    }

    /// Round some points (none, no bluffs).
    pub fn points(world: &World, t0: &T0, pts: &[[f64; 2]]) -> Over {
        let b = pts.iter().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |b, p| [b[0].min(p[0]), b[1].min(p[1]), b[2].max(p[0]), b[3].max(p[1])]);
        if pts.is_empty() { Over(Vec::new()) } else { Over::rect(world, t0, b) }
    }

    /// Their height over the ground at (x, y), as the finest terrain has it (ft).
    pub fn at(&self, x: f64, y: f64) -> f64 {
        self.0.iter().filter_map(|b| Drawn::new(b, FINEST_SPACING_FT)).fold(0.0, |m, mut d| m.max(d.at(x, y)))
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
    (biome * ranges * thick * (0.12 * some + 0.62 * hilly), hilly)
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
    // Short ones the commonest.
    let q = rng.next_f64();
    let len = LEN.0 + (LEN.1 - LEN.0) * (0.1 + 0.9 * q * crate::core::sqrt(q)) * (0.45 + 0.55 * hilly);
    let rise = ((60.0 + 0.026 * len) * rng.range(0.8, 1.35) * (0.7 + 0.45 * hilly)).clamp(RISE.0, RISE.1);
    // A third are crags, their cliff turning round the hill's nose; the long ones run straight.
    let bend = if rng.next_f64() < 0.36 && len < 1.7 * MI { rng.range(0.8, 1.5) } else { rng.range(0.1, 0.45) };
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
        Bluff { at, up, len: (len * f).max(0.8 * LEN.0), back: (back * f).max(8.0 * rise), rise, bend, seed }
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

/// The bluffs' height over the ground at every sample of a `w` x `w` grid from `origin` (ft),
/// `s` ft apart: where two overlap, the higher.
pub fn heights(bluffs: &[Bluff], origin: [f64; 2], s: f64, w: usize) -> Option<Vec<f32>> {
    let mut out: Option<Vec<f32>> = None;
    for b in bluffs {
        let Some(mut d) = Drawn::new(b, s) else { continue };
        let r = b.reach() + 3.0 * s;
        let span = |c: f64, o: f64| {
            let last = w as f64 - 1.0;
            let (a, z) = (crate::core::floor((c - r - o) / s), crate::core::floor((c + r - o) / s) + 1.0);
            (z >= 0.0 && a <= last).then(|| (a.max(0.0) as usize, z.min(last) as usize))
        };
        let (Some((i0, i1)), Some((j0, j1))) = (span(b.at[0], origin[0]), span(b.at[1], origin[1])) else { continue };
        let grid = out.get_or_insert_with(|| vec![0.0; w * w]);
        for j in j0..=j1 {
            let y = origin[1] + j as f64 * s;
            for i in i0..=i1 {
                let h = d.at(origin[0] + i as f64 * s, y) as f32;
                let k = j * w + i;
                if h > grid[k] {
                    grid[k] = h;
                }
            }
        }
    }
    out
}
