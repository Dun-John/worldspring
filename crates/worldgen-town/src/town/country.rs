//! 0.68 farmland past the settlements' own ground. A layout reaches only as far as the terrain is
//! levelled for it (`radii::reach`), so the fields farther out belong to no settlement: they lie on one
//! lattice over the world, each a pure function of its place, and come as parcels (`near`), small
//! layouts holding nothing but fields, so that hedges, gates, rows, hay and copses are the
//! settlements' (`rural`, `farm`). A field wholly inside a settlement's reach is that settlement's to lay
//! (`fill`: those clear of what stands there); every other is its parcel's, and the settlement's own
//! fields give way to it.
//!
//! The lattice: jittered seeds `BLOCK_FT` apart, a block of land round each (its Voronoi cell), cut
//! along the roads and rivers through it, then into fields the way the country is farmed
//! (`Style`): hedged closes, open strips, or stone-walled hill fields, lying along the road or the river
//! beside them, else along the slope. How far they run is each settlement's belt (`belt_ft`), longer
//! on good soil and beside roads and rivers, thinning a block at a time into the land's own meadow,
//! scrub and wood.

use super::fields::{Crop, FieldBound, FieldInfo, FieldUse};
use super::geom::*;
use super::{Layout, hand};
use crate::World;
use crate::core::hash::{FastMap, Fnv64};
use crate::core::noise::{gradient2, smoothstep};
use crate::core::rng::{Pcg32, hash2, hash3, unit};
use crate::paths::PathLine;
use crate::core::tile::{HALO, PADDED, TILE_N, TileKey};
use crate::t0::T0;
use crate::t0::biome::Biome;
use crate::t0::radii;
use crate::t0::settle::{PoiKind, Tier};
use std::cell::RefCell;
use std::rc::Rc;

/// A parcel's side (ft): what is laid, kept and looked up at a time.
const PARCEL_FT: f64 = 5_120.0;
/// The lattice's seeds apart (ft), and how far a block can reach from its seed.
const BLOCK_FT: f64 = 860.0;
const BLOCK_REACH: f64 = 1_300.0;
/// Half the green lane between two blocks (ft), and what a field keeps off a road's or a river's edge.
const LANE_HALF: f64 = 4.0;
const ROAD_OFF: f64 = 7.0;
const RIVER_OFF: f64 = 22.0;
/// The ground is read at this spacing (ft): the finest at which a slope is a field's, not a bump's.
const GROUND_FT: f64 = 80.0;
/// Steeper than this (rise over run between neighbouring samples) nothing is farmed: a cliff or a scarp;
/// and the mean grade a field can have.
const SCARP: f64 = 0.42;
const TOO_STEEP: f64 = 0.24;
/// From this grade fields are hill fields wherever they are.
const HILL_GRADE: f64 = 0.085;

/// How the country is farmed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Style {
    /// Irregular fields, a hedge round each.
    Closes,
    /// Open fields: long strips side by side, no bounds.
    Strips,
    /// Small fields along the hillside, dry-stone walls round them, more of them grazed.
    Hill,
}

/// The way the land round `p` (world ft) is farmed where it slopes by `grade`: one way over tens of
/// miles, leaning to hedges in woodland and to open strips on the plains.
pub fn style(t0: &T0, p: P, biome: Biome, grade: f64) -> Style {
    if grade > HILL_GRADE || matches!(biome, Biome::Alpine | Biome::Tundra | Biome::ColdDesert | Biome::Ice) {
        return Style::Hill;
    }
    let seed = t0.land_seed() ^ 0xfa12_57e1;
    let n = gradient2(seed, p[0] / 150_000.0, p[1] / 150_000.0) + 0.4 * gradient2(seed ^ 1, p[0] / 45_000.0, p[1] / 45_000.0);
    let lean = match biome {
        Biome::TemperateForest | Biome::TemperateRainforest | Biome::Jungle | Biome::Swamp => 0.18,
        Biome::Steppe | Biome::Savanna | Biome::HotDesert => -0.22,
        Biome::Taiga => 0.05,
        _ => 0.0,
    };
    if n + lean > 0.0 { Style::Closes } else { Style::Strips }
}

/// How good the soil is, 0 (nothing grows) to 1.
fn soil(b: Biome) -> f64 {
    match b {
        Biome::Grassland => 1.0,
        Biome::TemperateForest => 0.85,
        Biome::TemperateRainforest | Biome::Savanna | Biome::Taiga => 0.65,
        Biome::Steppe | Biome::Jungle => 0.55,
        Biome::ColdDesert | Biome::Tundra => 0.4,
        Biome::Alpine => 0.3,
        Biome::Swamp => 0.2,
        Biome::HotDesert => 0.35,
        _ => 0.0,
    }
}

/// A settlement as the lattice sees it: its middle, its layout's reach, its layout (none: one made by
/// hand, which lays its own ground alone).
struct Home {
    at: P,
    reach: f64,
    /// The ground its own plots and closes fill (ft): no field of the open country comes nearer.
    core: f64,
    layout: Option<usize>,
}

impl Home {
    /// How far its fields run on middling ground (ft): about half as far again as its layout.
    fn belt_ft(&self) -> f64 {
        1.5 * self.reach + 250.0
    }
}

/// The most the ground can stretch a belt (`Lay::far`).
const STRETCH: f64 = 1.75;

/// The world's own settlements by `rect`, or (`made`) those made by hand.
fn homes(t0: &T0, rect: [f64; 4], made: bool) -> Vec<Home> {
    let home = |s: &crate::t0::settle::Settlement, layout: Option<usize>| Home { at: [s.x, s.y], reach: radii::reach(s), core: radii::reach(s) * if s.tier == Tier::Village { 0.8 } else { 0.94 }, layout };
    let all: Vec<Home> = if made { t0.made.iter().map(|m| home(&m.s, None)).collect() } else { t0.settlements.iter().enumerate().map(|(i, s)| home(s, Some(i))).collect() };
    all.into_iter().filter(|h| box_gap([h.at[0], h.at[1], h.at[0], h.at[1]], rect) < STRETCH * h.belt_ft()).collect()
}

fn holds(h: &Home, f: &[P]) -> bool {
    f.iter().all(|&p| dist(p, h.at) < h.reach)
}

// ---------------------------------------------------------------------------------------
// The ground.

thread_local! {
    /// The terrain's tiles at `GROUND_FT` and the coarser ones they are refined from.
    static TILES: RefCell<(u64, FastMap<(u8, u32, u32), Rc<Vec<f32>>>)> = RefCell::new((0, FastMap::default()));
    /// Parcels laid, by (world and hand edits, parcel): None where there are no fields.
    /// (Those the world has by itself, then those with the hand's changes.)
    static PARCELS: RefCell<[Kept; 2]> = RefCell::new([(0, FastMap::default()), (0, FastMap::default())]);
}

type Kept = (u64, FastMap<(i32, i32), Option<Rc<Parcel>>>);

/// Kept at most (dropped all together past it).
const MAX_TILES: usize = 48;
const MAX_PARCELS: usize = 1_500;

fn tile(world: &World, t0: &T0, level: u8, x: u32, y: u32) -> Rc<Vec<f32>> {
    if let Some(t) = TILES.with(|c| {
        let c = c.borrow();
        if c.0 == world.hash { c.1.get(&(level, x, y)).cloned() } else { None }
    }) {
        return t;
    }
    let up = (level >= world.geom.first_refine_level && level > 0).then(|| tile(world, t0, level - 1, x / 2, y / 2));
    let t = Rc::new(crate::lod::terrain_refine::terrain_tile(world, t0, &TileKey::surface(level, x, y), up.as_ref().map(|u| &u[..])).padded);
    TILES.with(|c| {
        let mut c = c.borrow_mut();
        if c.0 != world.hash || c.1.len() >= MAX_TILES {
            c.0 = world.hash;
            c.1.clear();
        }
        c.1.insert((level, x, y), t.clone());
    });
    t
}

/// The drawn ground's height (ft), at `GROUND_FT`.
struct Ground<'a> {
    world: &'a World,
    t0: &'a T0,
    level: u8,
    s: f64,
    last: RefCell<Vec<((i64, i64), Rc<Vec<f32>>)>>,
}

impl<'a> Ground<'a> {
    fn new(world: &'a World, t0: &'a T0) -> Ground<'a> {
        let g = &world.geom;
        let level = (0..=g.max_level).find(|&l| g.spacing_ft(l) <= GROUND_FT + 0.5).unwrap_or(g.max_level);
        Ground { world, t0, level, s: g.spacing_ft(level), last: RefCell::new(Vec::new()) }
    }

    fn at(&self, p: P) -> f64 {
        let n = TILE_N as i64;
        let (u, v) = (p[0] / self.s, p[1] / self.s);
        let (i, j) = (crate::core::floor(u) as i64, crate::core::floor(v) as i64);
        let (ax, ay) = self.world.geom.tiles_across(self.level);
        let key = (i.div_euclid(n).clamp(0, ax as i64 - 1), j.div_euclid(n).clamp(0, ay as i64 - 1));
        let mut last = self.last.borrow_mut();
        let k = match last.iter().position(|t| t.0 == key) {
            Some(k) => k,
            None => {
                last.push((key, tile(self.world, self.t0, self.level, key.0 as u32, key.1 as u32)));
                last.len() - 1
            }
        };
        let t = &last[k].1;
        let get = |a: i64, b: i64| {
            let (a, b) = ((a - key.0 * n + HALO as i64).clamp(0, PADDED as i64 - 1), (b - key.1 * n + HALO as i64).clamp(0, PADDED as i64 - 1));
            t[b as usize * PADDED + a as usize] as f64
        };
        let (fu, fv) = (u - i as f64, v - j as f64);
        let (a, b) = (get(i, j) + (get(i + 1, j) - get(i, j)) * fu, get(i, j + 1) + (get(i + 1, j + 1) - get(i, j + 1)) * fu);
        a + (b - a) * fv
    }

    /// Its gradient (rise per ft) at `p`, over `d` ft either way.
    fn slope(&self, p: P, d: f64) -> P {
        [(self.at([p[0] + d, p[1]]) - self.at([p[0] - d, p[1]])) / (2.0 * d), (self.at([p[0], p[1] + d]) - self.at([p[0], p[1] - d])) / (2.0 * d)]
    }
}

/// `f` cut back to the open country: one across a settlement's edge ends at a straight line by its core.
fn clear_of_homes(mut f: Vec<P>, homes: &[Home]) -> Vec<P> {
    for h in homes {
        if f.len() < 3 || holds(h, &f) || (!contains(&f, h.at) && outline_dist(&f, h.at) >= h.core) {
            continue;
        }
        let n = unit_of(sub(centroid(&f), h.at));
        f = clean(&clip_plain(&f, mul(n, -1.0), -(dot(h.at, n) + h.core)));
    }
    f
}

fn biome_at(t0: &T0, p: P) -> Biome {
    Biome::from_u8(t0.sample_biome(p[0], p[1], t0.biome_warp(p[0], p[1]))[0])
}

/// A line the fields keep off: its points, and how far (ft) either side of it.
struct Line {
    pts: Vec<P>,
    off: f64,
    bbox: [f64; 4],
}

impl Line {
    fn new(pts: Vec<P>, off: f64) -> Line {
        let bbox = grow(bbox(&pts), off);
        Line { pts, off, bbox }
    }
    /// Its distance from `p` and the way it runs there.
    fn near(&self, p: P) -> (f64, P) {
        self.pts.windows(2).fold((f64::MAX, [1.0, 0.0]), |best, s| {
            let d = seg_dist(p, s[0], s[1]);
            if d < best.0 && dist(s[0], s[1]) > 1e-6 { (d, unit_of(sub(s[1], s[0]))) } else { best }
        })
    }
}

fn unit_of(v: P) -> P {
    mul(v, 1.0 / len(v).max(1e-9))
}

// ---------------------------------------------------------------------------------------
// Laying it.

/// A parcel's fields: all of the lattice's, with whose each is.
struct Parcel {
    fields: Vec<(Vec<P>, FieldInfo, Option<usize>)>,
    /// The blocks farmed.
    blocks: Vec<(i64, i64)>,
    /// Its own (no settlement's), as a layout; None: none.
    own: Option<Rc<Layout>>,
}

struct Lay<'a> {
    t0: &'a T0,
    seed: u64,
    ground: Ground<'a>,
    homes: Vec<Home>,
    roads: Vec<Line>,
    rivers: Vec<Line>,
}

/// The lattice's seed (i, j) (world ft).
fn block_seed(seed: u64, i: i64, j: i64) -> P {
    let at = |v: i64, salt: i64| (v as f64 + 0.5 + 0.8 * (unit(hash3(seed, i, j, salt as _)) - 0.5)) * BLOCK_FT;
    [at(i, 0xb10c), at(j, 0xb10d)]
}

/// The land nearer seed (i, j) than any other.
fn block(seed: u64, i: i64, j: i64) -> Vec<P> {
    let c = block_seed(seed, i, j);
    let mut poly = rect(c, [1.0, 0.0], 2.0 * BLOCK_REACH, 2.0 * BLOCK_REACH);
    for dj in -2..=2i64 {
        for di in -2..=2i64 {
            if (di, dj) != (0, 0) {
                let q = block_seed(seed, i + di, j + dj);
                let n = unit_of(sub(q, c));
                poly = clip_plain(&poly, n, dot(lerp(c, q, 0.5), n) - LANE_HALF);
            }
        }
    }
    clean(&poly)
}

impl Lay<'_> {
    /// How far out `p` is in the nearest belt: 1 at its edge on ground like this.
    fn far(&self, p: P, biome: Biome) -> f64 {
        let road = self.roads.iter().filter(|l| box_gap(l.bbox, [p[0], p[1], p[0], p[1]]) < 900.0).map(|l| l.near(p).0).fold(f64::MAX, f64::min);
        let river = self.rivers.iter().filter(|l| box_gap(l.bbox, [p[0], p[1], p[0], p[1]]) < 1_200.0).map(|l| l.near(p).0 - l.off).fold(f64::MAX, f64::min);
        let n = gradient2(self.seed ^ 0x5eed, p[0] / 3_100.0, p[1] / 3_100.0) + 0.5 * gradient2(self.seed ^ 0x5eee, p[0] / 1_300.0, p[1] / 1_300.0);
        let k = 0.55 + 0.5 * soil(biome) + 0.4 * (1.0 - smoothstep(150.0, 900.0, road)) + 0.25 * (1.0 - smoothstep(200.0, 1_200.0, river)) + 0.35 * n;
        let k = k.clamp(0.3, STRETCH);
        self.homes.iter().map(|h| dist(p, h.at) / (h.belt_ft() * k)).fold(f64::MAX, f64::min)
    }

    /// The way fields lie at `p`: along the road or the river by it, else along the slope, else (level
    /// ground) a way of the country's.
    fn lie(&self, p: P) -> (P, f64) {
        let g = self.ground.slope(p, 160.0);
        let grade = len(g);
        let by = |ls: &[Line], reach: f64| ls.iter().map(|l| l.near(p)).filter(|x| x.0 < reach).min_by(|a, b| a.0.total_cmp(&b.0)).map(|x| x.1);
        // (On a real slope a road's lead is only the fields' right beside it.)
        let dir = by(&self.roads, if grade > 0.05 { 260.0 } else { 700.0 }).or_else(|| by(&self.rivers, 450.0)).unwrap_or_else(|| {
            if grade > 0.012 {
                unit_of([-g[1], g[0]])
            } else {
                // (Noise is nought at its lattice's corners: turned by the world's own angle and one of the place's.)
                let a = 2.0 * std::f64::consts::PI * (unit(self.seed ^ 0xa1e) + 0.9 * gradient2(self.seed ^ 0xd1e, p[0] / 11_000.0 + 0.37, p[1] / 11_000.0 + 0.61) + 0.5 * gradient2(self.seed ^ 0xd2e, p[0] / 2_600.0, p[1] / 2_600.0));
                [libm::cos(a), libm::sin(a)]
            }
        });
        (dir, grade)
    }

    /// `poly` on either side of each line through it, clear of its bends.
    /// (By the first `roads` roads alone, or, more than there are, by all and the rivers.)
    fn cut(&self, poly: Vec<P>, roads: usize) -> Vec<Vec<P>> {
        let mut out = vec![poly];
        let rivers = if roads > self.roads.len() { &self.rivers[..] } else { &[] };
        for l in self.roads.iter().take(roads).chain(rivers) {
            let mut next = Vec::new();
            for f in out {
                let fb = grow(bbox(&f), l.off);
                if !boxes_meet(fb, l.bbox) {
                    next.push(f);
                    continue;
                }
                // (The line's stretches by the land, every 40 ft or less.)
                let mut by: Vec<P> = Vec::new();
                for s in l.pts.windows(2) {
                    let m = (dist(s[0], s[1]) / 40.0).ceil().max(1.0) as usize;
                    for k in 0..=m {
                        let p = lerp(s[0], s[1], k as f64 / m as f64);
                        if contains(&f, p) || outline_dist(&f, p) < l.off {
                            by.push(p);
                        }
                    }
                }
                if by.len() < 2 {
                    next.push(f);
                    continue;
                }
                let (a, b) = (by[0], by[by.len() - 1]);
                let u = if dist(a, b) > 1.0 { unit_of(sub(b, a)) } else { l.near(a).1 };
                let n = [-u[1], u[0]];
                let (lo, hi) = by.iter().fold((f64::MAX, f64::MIN), |(lo, hi), &p| (lo.min(dot(p, n)), hi.max(dot(p, n))));
                next.push(clean(&clip_plain(&f, n, lo - l.off)));
                next.push(clean(&clip_plain(&f, mul(n, -1.0), -(hi + l.off))));
            }
            out = next.into_iter().filter(|f| f.len() >= 3 && area(f).abs() > 6_000.0).collect();
        }
        out
    }

    /// Whether `f` is ground to farm: dry, off scarps, no steeper than a field can be.
    fn farmable(&self, f: &[P]) -> bool {
        let g = &self.ground;
        let b = bbox(f);
        let step = GROUND_FT;
        let mut pts: Vec<P> = (0..f.len()).flat_map(|k| [f[k], lerp(f[k], f[(k + 1) % f.len()], 0.5)]).collect();
        pts.push(centroid(f));
        let at = |v: f64| crate::core::floor(v / step) as i64;
        for j in at(b[1])..=at(b[3]) + 1 {
            for i in at(b[0])..=at(b[2]) + 1 {
                let p = [i as f64 * step, j as f64 * step];
                if contains(f, p) {
                    pts.push(p);
                }
            }
        }
        let (mut lo, mut hi) = (f64::MAX, f64::MIN);
        for &p in &pts {
            let h = g.at(p);
            (lo, hi) = (lo.min(h), hi.max(h));
            if len(g.slope(p, 0.5 * step)) > SCARP {
                return false;
            }
            let (level, mask) = self.t0.sample_lake(p[0], p[1]);
            if level > crate::t0::hydro::DRY && (mask >= 0.5 || h < level as f64 + 9.0) {
                return false;
            }
        }
        (hi - lo) / obb(f).long.max(1.0) < TOO_STEEP
    }
}

/// `f` cut in two again and again, square to `u` or along it (whichever way it is longer) and up to
/// `skew` off it, until no piece is over `most` sq ft or it would be under 60 ft wide.
fn divide(f: Vec<P>, u: P, most: f64, skew: f64, rng: &mut Pcg32, out: &mut Vec<Vec<P>>, depth: u32) {
    let v = [-u[1], u[0]];
    let (a, b) = (extent(&f, u), extent(&f, v));
    let (la, lb) = (a.1 - a.0, b.1 - b.0);
    // (Fields a little longer along the lie than across it.)
    let (axis, (lo, hi)) = if la > 1.35 * lb { (u, a) } else { (v, b) };
    if area(&f).abs() <= most || hi - lo < 130.0 || depth > 8 {
        out.push(f);
        return;
    }
    let t = skew * (2.0 * rng.next_f64() - 1.0);
    let (c, s) = (libm::cos(t), libm::sin(t));
    let n = [axis[0] * c - axis[1] * s, axis[0] * s + axis[1] * c];
    let cen = centroid(&f);
    let at = add(cen, mul(axis, lo + (hi - lo) * rng.range(0.36, 0.64) - dot(cen, axis)));
    for half in [clean(&clip_plain(&f, n, dot(at, n))), clean(&clip_plain(&f, mul(n, -1.0), -dot(at, n)))] {
        if half.len() >= 3 {
            divide(half, u, most, skew, rng, out, depth + 1);
        }
    }
}

/// `f` in strips along `u`, `wide` ft across or so, a balk between; a long one in two furlongs.
fn strips(f: &[P], u: P, wide: f64, rng: &mut Pcg32, out: &mut Vec<Vec<P>>) {
    let v = [-u[1], u[0]];
    let (a, b) = (extent(f, u), extent(f, v));
    let halves: Vec<Vec<P>> = if a.1 - a.0 > 820.0 {
        let m = a.0 + (a.1 - a.0) * rng.range(0.4, 0.6);
        vec![clip_plain(f, u, m - 5.0), clip_plain(f, mul(u, -1.0), -(m + 5.0))]
    } else {
        vec![f.to_vec()]
    };
    let n = crate::core::round((b.1 - b.0) / wide).max(1.0) as usize;
    let w = (b.1 - b.0) / n as f64;
    for h in halves {
        for k in 0..n {
            let (lo, hi) = (b.0 + k as f64 * w + 1.5, b.0 + (k + 1) as f64 * w - 1.5);
            let s = clean(&clip_plain(&clip_plain(&h, v, hi), mul(v, -1.0), -lo));
            if s.len() >= 3 {
                out.push(s);
            }
        }
    }
}

/// What grows on arable land, by a roll: mostly corn.
pub(super) fn crop(roll: f64) -> Crop {
    match roll {
        r if r < 0.3 => Crop::Wheat,
        r if r < 0.5 => Crop::Barley,
        r if r < 0.7 => Crop::Green,
        r if r < 0.84 => Crop::Beans,
        r if r < 0.93 => Crop::Ploughed,
        _ => Crop::Flax,
    }
}

/// What no field may lie on besides roads and rivers.
struct Off {
    /// The world's sites, and the room each keeps (ft).
    sites: Vec<(P, f64)>,
    /// Water drawn by hand.
    drawn: Vec<crate::waters::Near>,
    /// Towns laid out by hand.
    towns: Vec<[f64; 4]>,
}

impl Off {
    fn clear(&self, f: &[P]) -> bool {
        let (fb, fc) = (bbox(f), centroid(f));
        self.sites.iter().all(|&(q, d)| !contains(f, q) && outline_dist(f, q) > d)
            && self.towns.iter().all(|t| !boxes_meet(*t, fb))
            && (self.drawn.is_empty() || f.iter().chain(std::iter::once(&fc)).all(|p| crate::waters::at(&self.drawn, p[0], p[1], 20.0).is_none()))
    }
}

/// One parcel. The world's own first (`hand` false: from nothing an edit changes, so a settlement's layout as
/// generated is the same whatever is made by hand); with the hand's changes it is that, cut and cleared by what is
/// drawn, and the belts of settlements made by hand on blocks nobody farms.
fn lay(world: &World, t0: &T0, px: i32, py: i32, hand: bool) -> Option<Parcel> {
    let r = [px as f64 * PARCEL_FT, py as f64 * PARCEL_FT, (px + 1) as f64 * PARCEL_FT, (py + 1) as f64 * PARCEL_FT];
    let natural = if hand { parcel(world, t0, px, py, false) } else { None };
    let homes = homes(t0, r, hand);
    if (homes.is_empty() && natural.is_none()) || r[0] < 0.0 || r[1] < 0.0 || r[2] > world.geom.map_w_ft || r[3] > world.geom.map_h_ft {
        return None;
    }
    let seed = hash2(t0.land_seed(), 0xf1e1d5, 0xc0);
    let wide = grow(r, BLOCK_REACH);
    let mut by_hand = 0;
    let mut roads: Vec<Line> = crate::lod::roads::pieces(&t0.roads, wide, 200.0, 20.0)
        .into_iter()
        .map(|p| (p.pts.iter().map(|q| q.p).collect::<Vec<P>>(), p.class))
        .filter(|p| p.0.len() >= 2)
        .map(|(pts, class)| Line::new(pts, 0.5 * class.width_ft() + ROAD_OFF))
        .collect();
    if hand {
        // (The world's own roads cut nothing twice.)
        let own = std::mem::take(&mut roads);
        roads.extend(t0.made.iter().filter(|m| m.track.len() >= 2).map(|m| Line::new(m.track.clone(), 0.5 * m.class.width_ft() + ROAD_OFF)));
        roads.extend(crate::paths::near(&world.file.edits, wide, 0.0).into_iter().flat_map(|n| {
        let half = n.half;
        n.segs.into_iter().map(move |(a, b)| Line::new(vec![a, b], half + ROAD_OFF))
        }));
        by_hand = roads.len();
        roads.extend(own);
    }
    let rivers = crate::lod::rivers::pieces(&t0.rivers, wide, &|w| 0.5 * w + 200.0, 20.0, t0.cell_ft)
        .into_iter()
        .filter(|p| p.pts.len() >= 2)
        .map(|p| {
            let w = p.pts.iter().map(|q| q.w).fold(0.0, f64::max);
            Line::new(p.pts.iter().map(|q| q.p).collect(), 0.5 * w + RIVER_OFF)
        })
        .filter(|l| boxes_meet(l.bbox, wide))
        .collect();
    let lay = Lay { t0, seed, ground: Ground::new(world, t0), homes, roads, rivers };
    let pois = if hand { &t0.pois[..] } else { &t0.pois[..t0.base_pois] };
    let off = Off {
        sites: pois
            .iter()
            .filter(|p| p.kind != PoiKind::Settlement)
            .map(|p| ([p.x, p.y], if p.kind == PoiKind::Castle { crate::lod::crags::pad(p) } else { 240.0 }))
            .filter(|(c, d)| box_gap([c[0], c[1], c[0], c[1]], wide) < *d)
            .collect(),
        drawn: if hand { crate::waters::near(&world.file.edits, wide) } else { Vec::new() },
        towns: if hand { (0..t0.settlements.len()).filter(|&i| hand::is_hand(world, i)).filter_map(|i| hand::bounds(&world.file.edits.streets, i)).map(|b| grow(b, 40.0)).filter(|b| boxes_meet(*b, wide)).collect() } else { Vec::new() },
    };
    let mut fields: Vec<(Vec<P>, FieldInfo, Option<usize>)> = Vec::new();
    let mut blocks = Vec::new();
    let settled: Vec<Home> = if hand { self::homes(t0, wide, false) } else { Vec::new() };
    if let Some(n) = &natural {
        blocks = n.blocks.clone();
        for (f, info, whose) in &n.fields {
            if whose.is_some() {
                fields.push((f.clone(), *info, *whose));
                continue;
            }
            for g in lay.cut(f.clone(), by_hand) {
                let g = clear_of_homes(g, &lay.homes);
                if g.len() >= 3 && area(&g).abs() >= 5_000.0 && obb(&g).short >= 26.0 && off.clear(&g) && !lay.homes.iter().any(|h| holds(h, &g)) {
                    fields.push((g, *info, None));
                }
            }
        }
    }
    let cell = |v: f64| crate::core::floor(v / BLOCK_FT) as i64;
    for j in cell(r[1])..=cell(r[3]) {
        for i in cell(r[0])..=cell(r[2]) {
            let c = block_seed(seed, i, j);
            if lay.homes.is_empty() || blocks.contains(&(i, j)) {
                continue;
            }
            if c[0] < r[0] || c[0] >= r[2] || c[1] < r[1] || c[1] >= r[3] {
                continue;
            }
            let biome = biome_at(t0, c);
            if soil(biome) <= 0.0 {
                continue;
            }
            // (Deserts are farmed by their rivers alone.)
            if biome == Biome::HotDesert && !lay.rivers.iter().any(|l| l.near(c).0 < l.off + 500.0) {
                continue;
            }
            let far = lay.far(c, biome);
            let h = hash3(seed, i, j, 0xf0);
            let roll = |k: i64| unit(hash3(h, k, 0, 0xf1));
            // Whole blocks left to the land, more of them farther out.
            if roll(1) < 0.02 + 0.98 * smoothstep(0.72, 1.12, far) {
                continue;
            }
            let land = block(seed, i, j);
            if land.len() < 3 {
                continue;
            }
            blocks.push((i, j));
            let (mid_dir, mid_grade) = lay.lie(centroid(&land));
            let way = style(t0, c, biome, mid_grade);
            let mut rng = Pcg32::new(h, 68);
            // (Small near home, bigger out from it.)
            let near = lay.homes.iter().map(|h| dist(c, h.at) - 0.6 * h.reach).fold(f64::MAX, f64::min);
            let size = 0.6 + 0.4 * smoothstep(300.0, 3_500.0, near);
            for side in lay.cut(land, usize::MAX) {
                let (dir, _) = if side.len() >= 3 { lay.lie(centroid(&side)) } else { (mid_dir, mid_grade) };
                let mut cut = Vec::new();
                match way {
                    Style::Closes => divide(side, dir, 105_000.0 * size * rng.range(0.6, 1.5), 0.2, &mut rng, &mut cut, 0),
                    Style::Hill => divide(side, dir, 62_000.0 * size * rng.range(0.7, 1.4), 0.09, &mut rng, &mut cut, 0),
                    Style::Strips => strips(&side, dir, rng.range(64.0, 96.0), &mut rng, &mut cut),
                }
                // The furlong's own crop, which most of its strips carry.
                let main = rng.next_f64();
                // (A furlong lies fallow as a whole, one in four or so.)
                let resting = way == Style::Strips && rng.next_f64() < 0.22;
                for f in cut {
                    let f = clear_of_homes(f, &lay.homes);
                    if f.len() < 3 {
                        continue;
                    }
                    let o = obb(&f);
                    if area(&f).abs() < 5_000.0 || o.short < 26.0 || !lay.farmable(&f) {
                        continue;
                    }
                    let fc = centroid(&f);
                    let key = hash3(seed, crate::core::round(fc[0]) as i64, crate::core::round(fc[1]) as i64, 0xf2);
                    let roll = |k: i64| unit(hash3(key, k, 0, 0xf3));
                    if roll(1) < 0.4 * smoothstep(0.85, 1.15, far) {
                        continue;
                    }
                    // (A made settlement's farmland is none of the world's own settlements' ground.)
                    if !off.clear(&f) || settled.iter().any(|h| contains(&f, h.at) || outline_dist(&f, h.at) < h.reach) {
                        continue;
                    }
                    let wet = lay.rivers.iter().any(|l| l.near(fc).0 < l.off + 130.0);
                    let grazed = match way {
                        Style::Closes => 0.3,
                        Style::Hill => 0.5,
                        Style::Strips => 0.06,
                    } + if wet { 0.4 } else { 0.0 }
                        + 0.35 * smoothstep(0.6, 1.1, far);
                    let kind = if roll(2) < grazed && biome != Biome::HotDesert {
                        FieldUse::Pasture
                    } else if resting || (way != Style::Strips && roll(3) < 0.1) {
                        FieldUse::Fallow
                    } else {
                        FieldUse::Arable
                    };
                    // (A pasture under forest is a clearing, open.)
                    let open = kind == FieldUse::Pasture && way == Style::Strips;
                    let bound = match way {
                        _ if open || biome == Biome::HotDesert => FieldBound::None,
                        Style::Closes if roll(4) < 0.93 => FieldBound::Hedge,
                        Style::Hill if roll(4) < 0.9 => FieldBound::Wall,
                        _ => FieldBound::None,
                    };
                    let angle = libm::atan2(dir[1], dir[0]).rem_euclid(std::f64::consts::PI);
                    let crop = crop(if way == Style::Strips && roll(5) < 0.6 { main } else { roll(6) });
                    let whose = lay.homes.iter().filter(|h| holds(h, &f)).min_by_key(|h| h.layout.unwrap_or(usize::MAX)).map(|h| h.layout.unwrap_or(usize::MAX));
                    let info = FieldInfo { angle: angle as f32, kind, bound, strips: way == Style::Strips && kind != FieldUse::Pasture, tone: (key >> 40) as u8 & 7, rows: false, crop };
                    fields.push((f, info, whose));
                }
            }
        }
    }
    if fields.is_empty() {
        return None;
    }
    let mut own: Vec<(Vec<P>, FieldInfo)> = fields.iter().filter(|f| f.2.is_none()).map(|f| (f.0.clone(), f.1)).collect();
    let own = (!own.is_empty()).then(|| {
        let mid = [0.5 * (r[0] + r[2]), 0.5 * (r[1] + r[3])];
        // (A radius of a foot: every field of it is far out, `rural::copse`.)
        let mut l = Layout::empty(u32::MAX, mid, 1.0, Tier::Village);
        l.bbox = own.iter().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |a, f| {
            let b = bbox(&f.0);
            [a[0].min(b[0]), a[1].min(b[1]), a[2].max(b[2]), a[3].max(b[3])]
        });
        for (f, i) in own.drain(..) {
            l.fields.push(f);
            l.field_info.push(i);
        }
        Rc::new(l)
    });
    Some(Parcel { fields, blocks, own })
}

/// A hash of what the parcels are laid from: the world, and the hand edits fields keep off.
fn key(world: &World, t0: &T0) -> u64 {
    let e = &world.file.edits;
    if e.paths.is_empty() && e.waters.is_empty() && e.streets.is_empty() && t0.pois.len() == t0.base_pois {
        return world.hash;
    }
    let mut h = Fnv64::default();
    h.write(&world.hash.to_le_bytes());
    let mut pt = |p: &[f64; 2]| p.iter().for_each(|v| h.write(&v.to_le_bytes()));
    e.paths.values().for_each(|p| {
        p.pts.iter().for_each(&mut pt);
        pt(&[p.width_ft(), 1.0]);
    });
    e.waters.values().for_each(|w| {
        w.pts.iter().for_each(&mut pt);
        pt(&[w.width_ft(), 2.0 + w.closed as u8 as f64]);
    });
    for i in (0..t0.settlements.len()).filter(|&i| !e.streets.is_empty() && hand::is_hand(world, i)) {
        if let Some(b) = hand::bounds(&e.streets, i) {
            pt(&[b[0], b[1]]);
            pt(&[b[2], b[3]]);
        }
    }
    for (p, c) in t0.pois[t0.base_pois..].iter().zip(&t0.created) {
        pt(&[p.x, p.y]);
        pt(&[c.reach, p.kind as u8 as f64 + if c.removed { 0.5 } else { 0.0 }]);
    }
    h.finish()
}

/// The parcel (px, py), laid once: the world's own, or with the hand's changes (`lay`).
fn parcel(world: &World, t0: &T0, px: i32, py: i32, hand: bool) -> Option<Rc<Parcel>> {
    let k = if hand { key(world, t0) } else { world.hash };
    // (Nothing made by hand: the world's own.)
    let hand = hand && k != world.hash;
    let had = PARCELS.with(|c| {
        let c = &c.borrow()[hand as usize];
        if c.0 == k { c.1.get(&(px, py)).cloned() } else { None }
    });
    had.unwrap_or_else(|| {
        let p = lay(world, t0, px, py, hand).map(Rc::new);
        PARCELS.with(|c| {
            let c = &mut c.borrow_mut()[hand as usize];
            if c.0 != k || c.1.len() >= MAX_PARCELS {
                c.0 = k;
                c.1.clear();
            }
            c.1.insert((px, py), p.clone());
        });
        p
    })
}

/// The parcels whose blocks may reach `rect`.
fn parcels(world: &World, t0: &T0, rect: [f64; 4], hand: bool) -> Vec<Rc<Parcel>> {
    let cell = |v: f64| crate::core::floor(v / PARCEL_FT) as i32;
    let (x0, x1) = (cell(rect[0] - BLOCK_REACH), cell(rect[2] + BLOCK_REACH));
    (cell(rect[1] - BLOCK_REACH)..=cell(rect[3] + BLOCK_REACH)).flat_map(|py| (x0..=x1).map(move |px| (px, py))).filter_map(|(px, py)| parcel(world, t0, px, py, hand)).collect()
}

/// The farmland of no settlement that reaches `rect` (world ft): layouts of fields alone (their index
/// `u32::MAX`), in lattice order.
pub fn near(world: &World, t0: &T0, rect: [f64; 4]) -> Vec<Rc<Layout>> {
    parcels(world, t0, rect, true).iter().filter_map(|p| p.own.clone()).filter(|l| boxes_meet(l.bbox, rect)).collect()
}

/// Settlement `index`'s share of the lattice, laid with its own fields (world ft) once everything else
/// stands: the lattice's keep off all of that, and its own fields stay only where they leave room.
pub(super) fn fill(world: &World, t0: &T0, index: usize, s: &crate::t0::settle::Settlement, l: &mut Layout) -> Vec<(usize, FieldInfo)> {
    let r = radii::reach(s);
    let (c, reach) = (l.center, [l.center[0] - r, l.center[1] - r, l.center[0] + r, l.center[1] + r]);
    // (A settlement made by hand lies among what is, one of the world's own as the world has it.)
    let all = parcels(world, t0, reach, index >= t0.settlements.len());
    let meets = |a: &[P], ab: [f64; 4], b: &[P], bb: [f64; 4], gap: f64| boxes_meet(grow(ab, gap), bb) && !poly_gap_at_least(a, ab, b, bb, gap);
    let outer: Vec<(&Vec<P>, [f64; 4])> = all.iter().flat_map(|p| &p.fields).filter(|f| f.2 != Some(index) && f.0.iter().any(|&q| dist(q, c) < r + 40.0)).map(|f| (&f.0, bbox(&f.0))).collect();
    // What stands there: outlines and the room each keeps.
    let mut taken: Vec<(Vec<P>, [f64; 4], f64)> = Vec::new();
    let mut put = |p: &[P], gap: f64| {
        if p.len() >= 3 {
            taken.push((p.to_vec(), bbox(p), gap));
        }
    };
    l.buildings.iter().for_each(|b| put(&b.poly, 14.0));
    l.blocks.iter().chain(&l.districts).for_each(|p| put(p, 10.0));
    l.plazas.iter().map(|p| &p.pts).chain(l.parks.iter().map(|p| &p.pts)).chain(l.crofts.iter().map(|p| &p.pts)).for_each(|p| put(p, 8.0));
    for m in &l.moats {
        let b = m.bbox;
        put(&[[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], 8.0);
    }
    let lines: Vec<(P, P, f64)> = l
        .roads
        .iter()
        .flat_map(|(p, _, w)| p.windows(2).map(move |s| (s[0], s[1], 0.5 * w + 5.0)))
        .chain(l.streets.iter().flat_map(|p| p.windows(2).map(|s| (s[0], s[1], 0.5 * super::village::LANE_W + 4.0))))
        .chain(l.walls.iter().flat_map(|w| (0..w.len()).map(move |k| (w[k], w[(k + 1) % w.len()], 40.0))))
        .collect();
    let mut mine: Vec<(Vec<P>, FieldInfo)> = Vec::new();
    for (f, info, _) in all.iter().flat_map(|p| &p.fields).filter(|f| f.2 == Some(index)) {
        let fb = bbox(f);
        let hit = taken.iter().any(|(o, ob, gap)| meets(f, fb, o, *ob, *gap)) || lines.iter().any(|&(a, b, off)| boxes_meet(grow(bbox(&[a, b]), off), fb) && (contains(f, a) || poly_gap(f, &[a, b]) < off)) || l.walls.iter().any(|w| w.len() >= 3 && contains(w, f[0]));
        if !hit {
            mine.push((f.clone(), *info));
        }
    }
    let laid: Vec<(&Vec<P>, [f64; 4])> = outer.into_iter().chain(mine.iter().map(|f| (&f.0, bbox(&f.0)))).collect();
    l.fields.retain(|f| {
        let fb = bbox(f);
        !laid.iter().any(|&(o, ob)| meets(f, fb, o, ob, 6.0))
    });
    let own = l.fields.len();
    mine.into_iter()
        .enumerate()
        .map(|(k, (f, info))| {
            l.fields.push(f);
            (own + k, info)
        })
        .collect()
}
