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
use crate::lod::bluffs::Over;
use crate::lod::plan_ground::PlanGround;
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
/// Half the lane between two blocks (ft: a track and its verges, `tracks`), and what a field keeps off a road's or a river's edge.
const LANE_HALF: f64 = 8.0;
/// A block's piece bigger than this (sq ft) has a track through its middle too.
const HALVED: f64 = 260_000.0;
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
    /// Parcels laid, by (world and hand edits, parcel): None where there are no fields.
    /// (Those the world has by itself, then those with the hand's changes.)
    static PARCELS: RefCell<[Kept; 2]> = RefCell::new([(0, FastMap::default()), (0, FastMap::default())]);
}

type Kept = (u64, FastMap<(i32, i32), Option<Rc<Parcel>>>);

/// Kept at most (dropped all together past it).
const MAX_PARCELS: usize = 1_500;

/// The lie of the land (ft) round a parcel, every `GROUND_FT`: the ground the terrain is built on with its river
/// valleys, bluffs and crags, without the finer roughness (terrain tiles, exact, cost a village half a second).
struct Ground<'a> {
    plan: PlanGround<'a>,
    over: Over,
    /// Heights read so far: the parcel's by row from `from`, `across` a row (NaN: not yet), those beyond by their place.
    nodes: Vec<std::cell::Cell<f64>>,
    from: (i64, i64),
    across: i64,
    beyond: RefCell<FastMap<(i64, i64), f64>>,
}

impl<'a> Ground<'a> {
    fn new(world: &World, t0: &'a T0, rect: [f64; 4]) -> Ground<'a> {
        let g = &world.geom;
        let lattice = g.spacing_ft(g.first_refine_level.saturating_sub(1));
        let at = |v: f64| crate::core::floor(v / GROUND_FT) as i64;
        let (from, to) = ((at(rect[0]) - 2, at(rect[1]) - 2), (at(rect[2]) + 3, at(rect[3]) + 3));
        let across = to.0 - from.0 + 1;
        let nodes = vec![std::cell::Cell::new(f64::NAN); (across * (to.1 - from.1 + 1)) as usize];
        Ground { plan: PlanGround::new(t0, rect, rect, lattice, GROUND_FT), over: Over::rect(world, t0, rect), nodes, from, across, beyond: RefCell::new(FastMap::default()) }
    }

    fn node(&self, i: i64, j: i64) -> f64 {
        let read = || {
            let (x, y) = (i as f64 * GROUND_FT, j as f64 * GROUND_FT);
            self.plan.ground(x, y, true) + self.plan.depth(x, y) + self.over.at(x, y)
        };
        let (di, dj) = (i - self.from.0, j - self.from.1);
        if di < 0 || dj < 0 || di >= self.across {
            return *self.beyond.borrow_mut().entry((i, j)).or_insert_with(read);
        }
        let Some(had) = self.nodes.get((dj * self.across + di) as usize) else { return *self.beyond.borrow_mut().entry((i, j)).or_insert_with(read) };
        if had.get().is_nan() {
            had.set(read());
        }
        had.get()
    }

    fn at(&self, p: P) -> f64 {
        let (u, v) = (p[0] / GROUND_FT, p[1] / GROUND_FT);
        let (i, j) = (crate::core::floor(u) as i64, crate::core::floor(v) as i64);
        let (fu, fv) = (u - i as f64, v - j as f64);
        let (a, b) = (self.node(i, j) + (self.node(i + 1, j) - self.node(i, j)) * fu, self.node(i, j + 1) + (self.node(i + 1, j + 1) - self.node(i, j + 1)) * fu);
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
        // (Askew and a little nearer or farther by the field: a rough edge to the settlement's own ground, no ring.)
        let to = sub(centroid(&f), h.at);
        let key = hash2(0xc1ea2, crate::core::round(h.at[0] + to[0]) as i64, crate::core::round(h.at[1] + to[1]) as i64);
        let (a, d) = (0.7 * (unit(key) - 0.5), h.core * (1.02 + 0.18 * unit(hash2(key, 1, 0))));
        let (r, (s, c)) = (unit_of(to), (libm::sin(a), libm::cos(a)));
        let n = [r[0] * c - r[1] * s, r[0] * s + r[1] * c];
        f = clean(&clip_plain(&f, mul(n, -1.0), -(dot(add(h.at, mul(r, d)), n))));
    }
    f
}

/// (Dry ground the coarse map has for sea or lake, by a shore: the land's beside it; `farmable` tells what is wet.)
fn biome_at(t0: &T0, p: P) -> Biome {
    match Biome::from_u8(t0.sample_biome(p[0], p[1], t0.biome_warp(p[0], p[1]))[0]) {
        Biome::Ocean | Biome::Lake => crate::battle::land_biome(t0, p),
        b => b,
    }
}

/// A line the fields keep off: its points, and how far (ft) either side of it.
/// A piece of a line.
type P2 = (P, P);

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
    /// Its distance from `p` (`near`'s, without the way).
    fn dist(&self, p: P) -> f64 {
        self.pts.windows(2).map(|s| seg_dist(p, s[0], s[1])).fold(f64::MAX, f64::min)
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
    /// Its tracks, and whose ground each is on (as the fields).
    tracks: Vec<(Vec<P>, Option<usize>)>,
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

/// The lattice's seed (i, j) (world ft): every other row half a step along, so that no blocks' sides line up into
/// one long edge.
fn block_seed(seed: u64, i: i64, j: i64) -> P {
    let at = |v: i64, salt: i64| (v as f64 + 0.5 + 0.8 * (unit(hash3(seed, i, j, salt as _)) - 0.5)) * BLOCK_FT;
    [at(i, 0xb10c) + if j & 1 == 0 { 0.0 } else { 0.5 * BLOCK_FT }, at(j, 0xb10d)]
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

/// The sides of seed (i, j)'s block that are its to lay a track along: each between it and a later seed's.
fn block_sides(seed: u64, i: i64, j: i64) -> Vec<(P, P)> {
    let c = block_seed(seed, i, j);
    let round: Vec<((i64, i64), P)> = (-2..=2i64).flat_map(|dj| (-2..=2i64).map(move |di| (dj, di))).filter(|&d| d != (0, 0)).map(|(dj, di)| ((dj, di), block_seed(seed, i + di, j + dj))).collect();
    let mut out = Vec::new();
    for &(d, q) in round.iter().filter(|r| r.0 > (0, 0)) {
        let (m, n) = (lerp(c, q, 0.5), unit_of(sub(q, c)));
        let u = [-n[1], n[0]];
        let (mut lo, mut hi) = (-BLOCK_REACH, BLOCK_REACH);
        for &(_, o) in round.iter().filter(|r| r.0 != d) {
            // (Nearer `c` than `o`.)
            let v = sub(o, c);
            let (rate, room) = (dot(u, v), dot(sub(lerp(c, o, 0.5), m), v));
            if rate.abs() < 1e-9 {
                if room < 0.0 {
                    hi = lo;
                }
            } else if rate > 0.0 {
                hi = hi.min(room / rate);
            } else {
                lo = lo.max(room / rate);
            }
        }
        if hi - lo > 40.0 {
            out.push((add(m, mul(u, lo)), add(m, mul(u, hi))));
        }
    }
    out
}

/// A straight line as the fields' sides by it are bent.
fn bent_line(seed: u64, a: P, b: P) -> Vec<P> {
    let m = (dist(a, b) / 30.0).ceil().max(1.0) as usize;
    (0..=m).map(|k| lerp(a, b, k as f64 / m as f64)).map(|p| add(p, bend(seed, p))).collect()
}

impl Lay<'_> {
    /// Whether a track may run from `a` to `b`: on dry ground a cart can climb, off the settlements' own ground, not
    /// beside a road (it may meet one).
    /// (`rivers`, `roads`: the pieces of each by it, `Lay::by`.)
    fn way(&self, a: P, b: P, off: &Off, rivers: &[(f64, Vec<P2>)], roads: &[(f64, Vec<P2>)]) -> bool {
        let m = lerp(a, b, 0.5);
        // (The cheap ones first: the land is read last.)
        let near = |segs: &[P2]| {
            segs.iter().fold((f64::MAX, [1.0, 0.0]), |best, s| {
                let d = seg_dist(m, s.0, s.1);
                if d < best.0 && dist(s.0, s.1) > 1e-6 { (d, unit_of(sub(s.1, s.0))) } else { best }
            })
        };
        let clear = rivers.iter().all(|l| near(&l.1).0 > l.0 - RIVER_OFF + 8.0)
            && roads.iter().all(|l| {
                let (d, u) = near(&l.1);
                d > l.0 + 8.0 || dot(u, sub(b, a)).abs() < 0.75 * dist(a, b)
            })
            && off.clear_at(m);
        if !clear {
            return false;
        }
        let (level, mask) = self.t0.sample_lake(m[0], m[1]);
        !(level > crate::t0::hydro::DRY && (mask >= 0.5 || self.ground.at(m) < level as f64 + 5.0))
            && len(self.ground.slope(m, 0.5 * GROUND_FT)) < 0.3
    }

    /// The pieces of `lines` by `near` (each line's together, with how far off it fields keep).
    fn by(lines: &[Line], near: [f64; 4]) -> Vec<(f64, Vec<P2>)> {
        let of = |l: &Line| l.pts.windows(2).map(|s| (s[0], s[1])).filter(|s| boxes_meet(grow(bbox(&[s.0, s.1]), l.off + 12.0), near)).collect::<Vec<P2>>();
        lines.iter().filter(|l| boxes_meet(grow(l.bbox, 12.0), near)).map(|l| (l.off, of(l))).filter(|l| !l.1.is_empty()).collect()
    }

    /// `line`'s stretches with fields of `fields` by them, each on one settlement's ground or none's.
    fn tracks(&self, line: &[P], off: &Off, fields: &[(&Vec<P>, [f64; 4])], at: &super::tracks::Cells, out: &mut Vec<(Vec<P>, Option<usize>)>) {
        let (rivers, roads) = (Self::by(&self.rivers, bbox(line)), Self::by(&self.roads, bbox(line)));
        for t in super::tracks::kept(line, &|a, b| self.way(a, b, off, &rivers, &roads), &|p| super::tracks::by_field(fields, at, p), super::tracks::SHORTEST) {
            let whose = |s: &[P]| {
                let m = lerp(s[0], s[1], 0.5);
                self.homes.iter().filter(|h| dist(m, h.at) < h.reach).map(|h| h.layout.unwrap_or(usize::MAX)).min()
            };
            let mut at = 0;
            while at + 1 < t.len() {
                let w = whose(&t[at..]);
                let mut to = at + 1;
                while to + 1 < t.len() && whose(&t[to..]) == w {
                    to += 1;
                }
                out.push((t[at..=to].to_vec(), w));
                at = to;
            }
        }
    }

    /// How far out `p` is in the nearest belt: 1 at its edge on ground like this.
    fn far(&self, p: P, biome: Biome) -> f64 {
        let road = self.roads.iter().filter(|l| box_gap(l.bbox, [p[0], p[1], p[0], p[1]]) < 900.0).map(|l| l.dist(p)).fold(f64::MAX, f64::min);
        let river = self.rivers.iter().filter(|l| box_gap(l.bbox, [p[0], p[1], p[0], p[1]]) < 1_200.0).map(|l| l.dist(p) - l.off).fold(f64::MAX, f64::min);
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
    /// `exact`: each side clear of the line; else the two sides meet along its chord, to be bent and cut again.
    fn cut(&self, poly: Vec<P>, roads: usize, exact: bool) -> Vec<Vec<P>> {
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
                for s in l.pts.windows(2).filter(|s| boxes_meet(bbox(s), fb)) {
                    let m = (dist(s[0], s[1]) / 40.0).ceil().max(1.0) as usize;
                    for k in 0..=m {
                        let p = lerp(s[0], s[1], k as f64 / m as f64);
                        if p[0] > fb[0] - 1.0 && p[0] < fb[2] + 1.0 && p[1] > fb[1] - 1.0 && p[1] < fb[3] + 1.0 && (contains(&f, p) || super::tracks::within(&f, p, l.off)) {
                            by.push(p);
                        }
                    }
                }
                if by.is_empty() {
                    next.push(f);
                    continue;
                }
                let (a, b) = (by[0], by[by.len() - 1]);
                let u = if dist(a, b) > 1.0 { unit_of(sub(b, a)) } else { l.near(a).1 };
                let n = [-u[1], u[0]];
                let (lo, hi) = by.iter().fold((f64::MAX, f64::MIN), |(lo, hi), &p| (lo.min(dot(p, n)), hi.max(dot(p, n))));
                let (lo, hi) = if exact { (lo - l.off, hi + l.off) } else { (0.5 * (lo + hi), 0.5 * (lo + hi)) };
                next.push(clean(&clip_plain(&f, n, lo)));
                next.push(clean(&clip_plain(&f, mul(n, -1.0), -hi)));
            }
            out = next.into_iter().filter(|f| f.len() >= 3 && area(f).abs() > 3_500.0).collect();
        }
        out
    }

    /// Whether `f` is ground to farm: dry, off scarps, no steeper than a field can be.
    fn farmable(&self, f: &[P]) -> bool {
        let g = &self.ground;
        let b = bbox(f);
        let step = GROUND_FT;
        let mut pts: Vec<P> = f.iter().step_by(if f.len() > 10 { 2 } else { 1 }).copied().collect();
        pts.extend((0..f.len()).map(|k| (f[k], f[(k + 1) % f.len()])).filter(|&(a, b)| dist(a, b) > 60.0).map(|(a, b)| lerp(a, b, 0.5)));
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

/// `f` (convex) as fields of about `size` sq ft: irregular cells lying along `u`, `long` times as long as wide
/// (the land nearer one of a staggered, jittered lattice of middles than any other, distances along `u` counted
/// `long` times less), side against side.
pub(super) fn cells(f: &[P], u: P, size: f64, long: f64, rng: &mut Pcg32) -> Vec<Vec<P>> {
    let v = [-u[1], u[0]];
    let (a, b) = (extent(f, u), extent(f, v));
    let wide = crate::core::sqrt(0.73 * size / long);
    let (nu, nv) = (((a.1 - a.0) / (wide * long)).ceil() as i64 + 1, ((b.1 - b.0) / wide).ceil() as i64 + 1);
    if area(f).abs() < 1.5 * size || nu * nv > 900 {
        return vec![f.to_vec()];
    }
    // (In a frame where every cell is about 1 by 1.)
    let (u0, v0) = (0.5 * (a.0 + a.1) - 0.5 * nu as f64 * wide * long, 0.5 * (b.0 + b.1) - 0.5 * nv as f64 * wide);
    let seeds: Vec<P> = (0..nv).flat_map(|j| (0..nu).map(move |i| (i, j))).map(|(i, j)| [i as f64 + if j & 1 == 0 { 0.25 } else { 0.75 } + rng.range(-0.36, 0.36), j as f64 + 0.5 + rng.range(-0.34, 0.34)]).collect();
    // (One in four or so gone, its land its neighbours': fields of many sizes.)
    let gone: Vec<bool> = seeds.iter().map(|_| rng.next_f64() < 0.27).collect();
    let land: Vec<P> = f.iter().map(|&p| [(dot(p, u) - u0) / (wide * long), (dot(p, v) - v0) / wide]).collect();
    let mut round: Vec<(i64, i64)> = (-3..=3i64).flat_map(|dj| (-3..=3i64).map(move |di| (di, dj))).filter(|&d| d != (0, 0)).collect();
    round.sort_by_key(|&(di, dj)| (di * di + dj * dj, dj, di));
    let mut out = Vec::new();
    for (k, &c) in seeds.iter().enumerate() {
        let (i, j) = (k as i64 % nu, k as i64 / nu);
        if gone[k] {
            continue;
        }
        let mut cell = land.clone();
        // (Nearest first; one more than twice as far off as the cell's furthest corner cuts nothing.)
        let mut far2 = f64::MAX;
        for &(di, dj) in &round {
            let (x, y) = (i + di, j + dj);
            if x < 0 || y < 0 || x >= nu || y >= nv || cell.len() < 3 || gone[(y * nu + x) as usize] {
                continue;
            }
            let q = seeds[(y * nu + x) as usize];
            let to = sub(q, c);
            if dot(to, to) < 4.0 * far2 {
                cell = clip_plain(&cell, to, dot(lerp(c, q, 0.5), to));
                far2 = cell.iter().map(|&p| dot(sub(p, c), sub(p, c))).fold(0.0, f64::max);
            }
        }
        let cell: Vec<P> = clean(&cell.iter().map(|p| add(mul(u, u0 + p[0] * wide * long), mul(v, v0 + p[1] * wide))).collect::<Vec<P>>());
        if cell.len() >= 3 {
            out.push(cell);
        }
    }
    out
}

/// A furlong `f` in strips along `u`, `wide` ft across or so and no two alike, a balk between.
fn strips(f: &[P], u: P, wide: f64, rng: &mut Pcg32, out: &mut Vec<Vec<P>>) {
    let v = [-u[1], u[0]];
    let b = extent(f, v);
    let n = crate::core::round((b.1 - b.0) / wide).max(1.0) as usize;
    let mut at: Vec<f64> = vec![0.0];
    for _ in 0..n {
        at.push(at[at.len() - 1] + rng.range(0.6, 1.4));
    }
    let k = (b.1 - b.0) / at[n];
    for w in at.windows(2) {
        let (lo, hi) = (b.0 + w[0] * k + 1.0, b.0 + w[1] * k - 1.0);
        let s = clean(&clip_plain(&clip_plain(f, v, hi), mul(v, -1.0), -lo));
        if s.len() >= 3 {
            out.push(s);
        }
    }
}

/// How far fields' sides are bent off straight at `p` (world ft): slow swings a few fields long, shorter
/// ones on top. The same for whatever has a side there, so neighbours still meet along it.
pub(super) fn bend(seed: u64, p: P) -> P {
    let n = |salt: u64, k: f64| gradient2(seed ^ salt, p[0] / k + 0.37, p[1] / k + 0.61);
    [120.0 * n(0xbe41, 560.0) + 42.0 * n(0xbe42, 210.0), 120.0 * n(0xbe44, 560.0) + 42.0 * n(0xbe45, 210.0)]
}

/// What the fields of the world are laid by.
pub(super) fn field_seed(t0: &T0) -> u64 {
    hash2(t0.land_seed(), 0xf1e1d5, 0xc0)
}

/// How far (-1 to 1) a farm patch's edge is drawn in at `p` (world ft).
pub(super) fn ripple(seed: u64, p: P) -> f64 {
    gradient2(seed ^ 0xbe47, p[0] / 170.0 + 0.19, p[1] / 170.0 + 0.83).clamp(-1.0, 1.0)
}

/// `f` with its sides bent, each point by `k` of the way (`bend`).
pub(super) fn bent(seed: u64, f: &[P], off: P, k: &dyn Fn(P) -> f64) -> Vec<P> {
    const STEP: f64 = 38.0;
    let mut out = Vec::with_capacity(4 * f.len());
    for i in 0..f.len() {
        let (a, b) = (f[i], f[(i + 1) % f.len()]);
        let m = (dist(a, b) / STEP).ceil().max(1.0) as usize;
        for q in (0..m).map(|j| lerp(a, b, j as f64 / m as f64)) {
            let share = k(q);
            out.push(if share > 0.0 { add(q, mul(bend(seed, add(q, off)), share)) } else { q });
        }
    }
    clean(&out)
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
    /// Whether a track may pass `p`.
    fn clear_at(&self, p: P) -> bool {
        self.sites.iter().all(|&(q, d)| dist(p, q) > d) && self.towns.iter().all(|t| !boxes_meet(*t, [p[0], p[1], p[0], p[1]])) && (self.drawn.is_empty() || crate::waters::at(&self.drawn, p[0], p[1], 10.0).is_none())
    }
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
    let seed = field_seed(t0);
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
    let lay = Lay { t0, seed, ground: Ground::new(world, t0, wide), homes, roads, rivers };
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
    // (Tracks' lines, straight ones bent.)
    let mut lines: Vec<Vec<P>> = Vec::new();
    let settled: Vec<Home> = if hand { self::homes(t0, wide, false) } else { Vec::new() };
    if let Some(n) = &natural {
        blocks = n.blocks.clone();
        lines.extend(n.tracks.iter().filter(|t| t.1.is_none()).map(|t| t.0.clone()));
        for (f, info, whose) in &n.fields {
            if whose.is_some() {
                fields.push((f.clone(), *info, *whose));
                continue;
            }
            for g in lay.cut(f.clone(), by_hand, true) {
                let g = clear_of_homes(g, &lay.homes);
                if g.len() >= 3 && area(&g).abs() >= 5_000.0 && obb(&g).short >= 26.0 && off.clear(&g) && !lay.homes.iter().any(|h| holds(h, &g)) {
                    fields.push((g, *info, None));
                }
            }
        }
    }
    let cell = |v: f64| crate::core::floor(v / BLOCK_FT) as i64;
    for j in cell(r[1])..=cell(r[3]) {
        for i in cell(r[0]) - 1..=cell(r[2]) {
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
            // (Its fields end one by one, below.)
            if far > 1.5 {
                continue;
            }
            let land = block(seed, i, j);
            if land.len() < 3 {
                continue;
            }
            blocks.push((i, j));
            lines.extend(block_sides(seed, i, j).into_iter().map(|(a, b)| bent_line(seed, a, b)));
            // (One farmer's, bounded alike.)
            let farm = unit(hash2(h, 0xfa12, 0));
            let (mid_dir, mid_grade) = lay.lie(centroid(&land));
            let way = style(t0, c, biome, mid_grade);
            let mut rng = Pcg32::new(h, 68);
            // (Small near home, bigger out from it.)
            let near = lay.homes.iter().map(|h| dist(c, h.at) - 0.6 * h.reach).fold(f64::MAX, f64::min);
            let size = 0.6 + 0.4 * smoothstep(300.0, 3_500.0, near);
            for side in lay.cut(land, usize::MAX, false) {
                let (dir, _) = if side.len() >= 3 { lay.lie(centroid(&side)) } else { (mid_dir, mid_grade) };
                if side.len() < 3 {
                    continue;
                }
                // (Fields, or on open-field land furlongs: a few strips each, one crop on most of them, every
                // furlong its own way a little.)
                let (most, long) = match way {
                    Style::Closes => (74_000.0 * size * rng.range(0.7, 1.35), 1.5),
                    Style::Hill => (46_000.0 * size * rng.range(0.75, 1.3), 1.8),
                    Style::Strips => (125_000.0 * size * rng.range(0.75, 1.3), 1.4),
                };
                let mut cut: Vec<(Vec<P>, P, f64, bool, bool)> = Vec::new();
                // (A big piece in two, a track between: no field far from one.)
                let mut parts = vec![side];
                if area(&parts[0]).abs() > HALVED {
                    let v = [-dir[1], dir[0]];
                    let e = extent(&parts[0], v);
                    let at = 0.5 * (e.0 + e.1) + rng.range(-0.1, 0.1) * (e.1 - e.0);
                    let (lo, hi) = (clean(&clip_plain(&parts[0], v, at - LANE_HALF)), clean(&clip_plain(&parts[0], mul(v, -1.0), -at - LANE_HALF)));
                    if lo.len() >= 3 && hi.len() >= 3 {
                        let line = clip_plain(&parts[0], v, at);
                        let on: Vec<f64> = line.iter().filter(|p| (dot(**p, v) - at).abs() < 0.01).map(|p| dot(*p, dir)).collect();
                        let (a, b) = on.iter().fold((f64::MAX, f64::MIN), |(a, b), &x| (a.min(x), b.max(x)));
                        if b > a {
                            // (On to the lane round the block, or the road.)
                            let end = |s: f64| add(mul(dir, s), mul(v, at));
                            lines.push(bent_line(seed, end(a - LANE_HALF), end(b + LANE_HALF)));
                        }
                        parts = vec![lo, hi];
                    }
                }
                let mut laid: Vec<Vec<P>> = Vec::new();
                for part in &parts {
                    laid.extend(cells(part, dir, most, long, &mut rng));
                }
                for f in laid {
                    let (main, rest) = (rng.next_f64(), rng.next_f64() < 0.22);
                    if way == Style::Strips && area(&f).abs() > 50_000.0 && rng.next_f64() < 0.6 {
                        let t = rng.range(-0.16, 0.16);
                        let (c, s) = (libm::cos(t), libm::sin(t));
                        let u = [dir[0] * c - dir[1] * s, dir[0] * s + dir[1] * c];
                        let mut own = Vec::new();
                        strips(&f, u, rng.range(62.0, 96.0), &mut rng, &mut own);
                        cut.extend(own.into_iter().map(|f| (f, u, main, rest, true)));
                    } else {
                        cut.push((f, dir, main, false, false));
                    }
                }
                let cut = cut.into_iter().map(|c| (lay.far(centroid(&c.0), biome), c)).filter(|c| c.0 < 1.08).flat_map(|(far, (f, u, main, rest, strip))| lay.cut(bent(seed, &f, [0.0, 0.0], &|_| 1.0), usize::MAX, true).into_iter().map(move |f| (f, u, main, rest, strip, far)));
                for (f, dir, main, resting, strip, far) in cut {
                    let f = clear_of_homes(f, &lay.homes);
                    if f.len() < 3 {
                        continue;
                    }
                    let o = obb(&f);
                    if area(&f).abs() < 3_500.0 || o.short < 24.0 || area(&f).abs() < 0.42 * o.short * o.long {
                        continue;
                    }
                    let fc = centroid(&f);
                    let key = hash3(seed, crate::core::round(fc[0]) as i64, crate::core::round(fc[1]) as i64, 0xf2);
                    let roll = |k: i64| unit(hash3(key, k, 0, 0xf3));
                    // (The belt's edge frays field by field, not a block at a time.)
                    if far + 0.16 * (roll(1) - 0.5) > 1.0 || roll(7) < 0.03 + 0.25 * smoothstep(0.8, 1.0, far) || !lay.farmable(&f) {
                        continue;
                    }
                    // (A made settlement's farmland is none of the world's own settlements' ground.)
                    if !off.clear(&f) || settled.iter().any(|h| contains(&f, h.at) || outline_dist(&f, h.at) < h.reach) {
                        continue;
                    }
                    let wet = lay.rivers.iter().any(|l| in_box(grow(l.bbox, 131.0), fc) && l.dist(fc) < l.off + 130.0);
                    let grazed = match way {
                        Style::Closes => 0.3,
                        Style::Hill => 0.5,
                        Style::Strips if strip => 0.02,
                        Style::Strips => 0.3,
                    } + if wet { 0.4 } else { 0.0 }
                        + 0.35 * smoothstep(0.6, 1.1, far);
                    let kind = if roll(2) < grazed && biome != Biome::HotDesert {
                        FieldUse::Pasture
                    } else if resting || (!strip && roll(3) < 0.1) {
                        FieldUse::Fallow
                    } else {
                        FieldUse::Arable
                    };
                    // (Strips lie open to each other.)
                    let open = strip;
                    let usual = match way {
                        _ if open || biome == Biome::HotDesert => FieldBound::None,
                        Style::Closes if roll(4) < 0.95 => FieldBound::Hedge,
                        Style::Hill if roll(4) < 0.92 => FieldBound::Wall,
                        Style::Strips if roll(4) < 0.7 => FieldBound::Hedge,
                        _ => FieldBound::None,
                    };
                    let bound = super::fields::mixed(usual, biome, kind == FieldUse::Pasture, if roll(8) < 0.5 { farm } else { roll(9) });
                    let angle = libm::atan2(dir[1], dir[0]).rem_euclid(std::f64::consts::PI);
                    let crop = crop(if strip && roll(5) < 0.72 { main } else { roll(6) });
                    let whose = lay.homes.iter().filter(|h| holds(h, &f)).min_by_key(|h| h.layout.unwrap_or(usize::MAX)).map(|h| h.layout.unwrap_or(usize::MAX));
                    let info = FieldInfo { angle: angle as f32, kind, bound, strips: strip && kind != FieldUse::Pasture, tone: (key >> 40) as u8 & 7, rows: false, crop };
                    fields.push((f, info, whose));
                }
            }
        }
    }
    if fields.is_empty() {
        return None;
    }
    let mut tracks: Vec<(Vec<P>, Option<usize>)> = Vec::new();
    {
        let by: Vec<(&Vec<P>, [f64; 4])> = fields.iter().map(|f| (&f.0, super::tracks::reach_box(&f.0))).collect();
        let at = super::tracks::Cells::new(by.iter().map(|f| f.1));
        for l in &lines {
            lay.tracks(l, &off, &by, &at, &mut tracks);
        }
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
        l.tracks = tracks.iter().filter(|t| t.1.is_none()).map(|t| t.0.clone()).collect();
        let ways: Vec<(P, P, f64)> = lay.roads.iter().flat_map(|r| r.pts.windows(2).map(move |s| (s[0], s[1], r.off - ROAD_OFF))).collect();
        let theirs: Vec<(&Vec<P>, [f64; 4])> = fields.iter().filter(|f| f.2.is_some()).map(|f| (&f.0, bbox(&f.0))).collect();
        let theirs_at = super::tracks::Cells::new(theirs.iter().map(|f| f.1));
        l.farmyards = super::farmyard::choose(&l, &|a, b| lay.ground.at(b) - lay.ground.at(a), &ways, &|p| theirs_at.at(p).any(|k| in_box(theirs[k].1, p) && contains(theirs[k].0, p)), &|p, h| roof_look(t0, p, h));
        // (A yard's way out may reach past the fields.)
        l.bbox = l.tracks.iter().fold(l.bbox, |a, t| {
            let b = grow(bbox(t), 8.0);
            [a[0].min(b[0]), a[1].min(b[1]), a[2].max(b[2]), a[3].max(b[3])]
        });
        Rc::new(l)
    });
    Some(Parcel { fields, blocks, tracks, own })
}

/// What a barn at `p` is roofed with (`Farmyard::look`): stone slates in the hills and the cold, shingles in the woods,
/// thatch or tiles in the lowlands; by `h`.
pub(super) fn roof_look(t0: &T0, p: P, h: u64) -> u8 {
    let r = unit(h ^ 0x4001);
    match biome_at(t0, p) {
        Biome::Alpine | Biome::Tundra | Biome::ColdDesert | Biome::Ice => if r < 0.7 { 2 } else { 1 },
        Biome::Taiga | Biome::TemperateRainforest => if r < 0.7 { 1 } else { 0 },
        Biome::Steppe | Biome::Savanna | Biome::Jungle | Biome::HotDesert | Biome::Swamp => if r < 0.75 { 0 } else { 1 },
        _ if r < 0.42 => 0,
        _ if r < 0.66 => 3,
        _ if r < 0.86 => 1,
        _ => 2,
    }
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
    // (A citadel or terraces chosen by hand are the land's, under both: `T0::apply_edits`.)
    let k = world.file.edits.signatures.iter().fold(k, |k, (li, s)| crate::core::rng::hash2(k, crate::core::hash::fnv64(li.as_bytes()) as i64, crate::core::hash::fnv64(s.as_bytes()) as i64));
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

/// Whether a box holds `p`.
pub(super) fn in_box(b: [f64; 4], p: P) -> bool {
    p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]
}

/// The lattice's fields by settlement `index` that aren't its (world ft).
pub(super) fn others(world: &World, t0: &T0, index: usize, s: &crate::t0::settle::Settlement, c: P) -> Vec<(Vec<P>, [f64; 4])> {
    let r = radii::reach(s);
    let all = parcels(world, t0, [c[0] - r, c[1] - r, c[0] + r, c[1] + r], index >= t0.settlements.len());
    all.iter().flat_map(|p| &p.fields).filter(|f| f.2 != Some(index) && f.0.iter().any(|&q| dist(q, c) < r + 40.0)).map(|f| (f.0.clone(), bbox(&f.0))).collect()
}

/// Settlement `index`'s share of the lattice, laid with its own fields (world ft) once everything else
/// stands: the lattice's keep off all of that, and its own fields stay only where they leave room.
/// `ways`: the ways through it that aren't the layout's roads (`tracks::settle`).
pub(super) fn fill(world: &World, t0: &T0, index: usize, s: &crate::t0::settle::Settlement, l: &mut Layout, ways: &[(P, P, f64)]) -> Vec<(usize, FieldInfo)> {
    let r = radii::reach(s);
    let (c, reach) = (l.center, [l.center[0] - r, l.center[1] - r, l.center[0] + r, l.center[1] + r]);
    // (A settlement made by hand lies among what is, one of the world's own as the world has it.)
    let all = parcels(world, t0, reach, index >= t0.settlements.len());
    // (One wholly inside the other too.)
    let meets = |a: &[P], ab: [f64; 4], b: &[P], bb: [f64; 4], gap: f64| boxes_meet(grow(ab, gap), bb) && (contains(a, b[0]) || contains(b, a[0]) || !poly_gap_at_least(a, ab, b, bb, gap));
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
    let reaches: Vec<[f64; 4]> = lines.iter().map(|&(a, b, off)| grow(bbox(&[a, b]), off)).collect();
    let mut mine: Vec<(Vec<P>, FieldInfo)> = Vec::new();
    for (f, info, _) in all.iter().flat_map(|p| &p.fields).filter(|f| f.2 == Some(index)) {
        let fb = bbox(f);
        let hit = taken.iter().any(|(o, ob, gap)| meets(f, fb, o, *ob, *gap)) || lines.iter().zip(&reaches).any(|(&(a, b, off), &lb)| boxes_meet(lb, fb) && (contains(f, a) || poly_gap(f, &[a, b]) < off)) || l.walls.iter().any(|w| w.len() >= 3 && contains(w, f[0]));
        if !hit {
            mine.push((f.clone(), *info));
        }
    }
    let laid: Vec<(&Vec<P>, [f64; 4])> = outer.iter().copied().chain(mine.iter().map(|f| (&f.0, bbox(&f.0)))).collect();
    // (The world's roads run on where the layout's own end or leave off.)
    let on_road = |f: &[P], fb: [f64; 4]| {
        t0.roads.segments_near(fb, 0.0).into_iter().any(|(ri, k)| {
            let road = &t0.roads.roads[ri as usize];
            let m = ((road.s[k as usize + 1] - road.s[k as usize]) / 30.0).ceil().clamp(1.0, 200.0) as usize;
            (0..=m).any(|j| contains(f, road.eval(k as usize, j as f64 / m as f64, 5.0, t0.cell_ft).p))
        })
    };
    l.fields.retain(|f| {
        let fb = bbox(f);
        !laid.iter().any(|&(o, ob)| meets(f, fb, o, ob, 6.0)) && !on_road(f, fb)
    });
    // (Tracks last, by the fields as they stand.)
    let lattice: Vec<Vec<P>> = all.iter().flat_map(|p| &p.tracks).filter(|t| t.1 == Some(index)).map(|t| t.0.clone()).collect();
    let own = l.fields.len();
    let out = mine.into_iter()
        .enumerate()
        .map(|(k, (f, info))| {
            l.fields.push(f);
            (own + k, info)
        })
        .collect();
    super::tracks::settle(l, lattice, &outer, ways);
    out
}
