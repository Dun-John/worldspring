//! Squares, markets, parks and baileys dressed with props.

use super::*;

/// How far (squares, by the most of either way, to 12) each square is from one a lawn's knoll
/// mustn't touch: off the lawn and its gravel, a building, a road, ground within a foot of the water
/// below it (in a park, the water), a park's pond's or stream's banks (`park` bit 4, as `enforce`
/// has it), and the chunk's edge.
pub(super) fn lawn_room(c: &Chunk, park: &[u8]) -> Vec<u8> {
    let mut d = vec![u8::MAX; SQ * SQ];
    let mut queue = std::collections::VecDeque::new();
    for k in 0..SQ * SQ {
        let (x, y) = (k % SQ, k / SQ);
        let edge = x == 0 || y == 0 || x == SQ - 1 || y == SQ - 1;
        // (In a park only its water counts: the ground of a river's flat may stand a foot over the
        // water's level all across it.)
        let banks = park.get(k).is_some_and(|&p| p & 4 != 0);
        let shore = c.water_level[k] > c.height[k] - if park.get(k).is_some_and(|&p| p & 3 != 0) { 0.0 } else { 1.0 };
        if edge || banks || shore || !matches!(c.urban[k], URBAN_PARK | URBAN_PATH) || c.building[k] != 0 || c.road_halo[(k / SQ + 1) * HS + k % SQ + 1] != 0 {
            d[k] = if edge && matches!(c.urban[k], URBAN_PARK | URBAN_PATH) { 1 } else { 0 };
            queue.push_back(k);
        }
    }
    while let Some(k) = queue.pop_front() {
        if d[k] >= 12 {
            continue;
        }
        let (x, y) = ((k % SQ) as i64, (k / SQ) as i64);
        for dy in -1..=1 {
            for dx in -1..=1 {
                let (nx, ny) = (x + dx, y + dy);
                if nx < 0 || ny < 0 || nx >= SQ as i64 || ny >= SQ as i64 {
                    continue;
                }
                let n = ny as usize * SQ + nx as usize;
                if d[n] > d[k] + 1 {
                    d[n] = d[k] + 1;
                    queue.push_back(n);
                }
            }
        }
    }
    d
}

/// How a market fills its square: half-extents (ft, ranges) of the part round the well it keeps
/// to, the share of its cells left open, the spacing of stalls along a block's edge (ft) and the
/// share of stalls left out.
#[derive(Clone, Copy)]
pub(super) struct Market {
    hu: (f64, f64),
    hv: (f64, f64),
    open: f64,
    spacing: f64,
    drop: f64,
}

impl Market {
    pub(super) fn of(kind: crate::town::PlazaKind) -> Option<Market> {
        use crate::town::PlazaKind as K;
        match kind {
            K::Market => Some(Market { hu: (110.0, 150.0), hv: (80.0, 110.0), open: 0.12, spacing: 9.2, drop: 0.04 }),
            // Few stalls: wide lanes, many open cells, gaps along the rows.
            K::MarketSparse => Some(Market { hu: (100.0, 140.0), hv: (70.0, 100.0), open: 0.4, spacing: 11.5, drop: 0.2 }),
            // A market day's huddle round the well.
            K::MarketDay => Some(Market { hu: (55.0, 80.0), hv: (40.0, 60.0), open: 0.12, spacing: 9.2, drop: 0.06 }),
            // A few stalls in the middle: the beasts stand round the edge (`trade`).
            K::LivestockMarket => Some(Market { hu: (45.0, 65.0), hv: (30.0, 45.0), open: 0.3, spacing: 11.5, drop: 0.2 }),
            // A market day's huddle, its gutting tables among it.
            K::FishMarket => Some(Market { hu: (55.0, 80.0), hv: (40.0, 60.0), open: 0.15, spacing: 9.2, drop: 0.08 }),
            // Tight rows over the most of it.
            K::ClothMarket => Some(Market { hu: (110.0, 150.0), hv: (80.0, 110.0), open: 0.06, spacing: 9.2, drop: 0.02 }),
            _ => None,
        }
    }
}

/// A polygon's bounds (world ft): x0, y0, x1, y1.
pub(super) fn bounds(poly: &[[f64; 2]]) -> (f64, f64, f64, f64) {
    let b = crate::town::geom::bbox(poly);
    (b[0], b[1], b[2], b[3])
}

/// A prop's footprint radius (ft).
fn foot(kind: Kind) -> f64 {
    info(kind as u16).radius as f64 * SQUARE_FT
}

/// Room for props on an open space (world ft): spots on the battlemap's squares inside it, each
/// kept clear of the lanes across it (streets and roads: centre line, half width), the buildings
/// round it (and on it: a temple on its close), its monuments and what is set out on it already
/// (centre, radius).
pub(super) struct Room<'a> {
    poly: &'a [[f64; 2]],
    c: [f64; 2],
    lanes: Vec<([f64; 2], [f64; 2], f64)>,
    blds: Vec<&'a [[f64; 2]]>,
    pub(super) taken: Vec<([f64; 2], f64)>,
    /// The spots, each with how far it is inside the outline, and (worked out when first asked:
    /// NaN till then) how far it is clear of the lanes (past their half width) and of buildings
    /// (ft; below 0 inside one).
    grid: Vec<([f64; 2], f64, std::cell::Cell<f64>, std::cell::Cell<f64>)>,
    /// The spot being scored (`best`) and its depth: `depth` of it is asked again and again.
    here: std::cell::Cell<([f64; 2], f64)>,
    seed: u64,
    /// How much was taken when it was made (what is taken after: set out on it since).
    base: usize,
}

impl<'a> Room<'a> {
    pub(super) fn new(poly: &'a [[f64; 2]], l: &'a crate::town::Layout, lanes: &[([f64; 2], [f64; 2], f64)], taken: &[([f64; 2], f64)], seed: u64) -> Room<'a> {
        use crate::town::geom::{centroid, contains, dist};
        let (x0, y0, x1, y1) = bounds(poly);
        let near = |b: (f64, f64, f64, f64), m: f64| b.0 <= x1 + m && b.2 >= x0 - m && b.1 <= y1 + m && b.3 >= y0 - m;
        let lanes = lanes.iter().copied().filter(|&(a, b, w)| near((a[0].min(b[0]), a[1].min(b[1]), a[0].max(b[0]), a[1].max(b[1])), w + 15.0)).collect();
        let blds = l.buildings.iter().map(|b| b.poly.as_slice()).filter(|b| near(bounds(b), 15.0)).collect();
        let mut taken = taken.to_vec();
        for m in l.monuments.iter().filter(|m| near(bounds(m), 0.0)) {
            let mc = centroid(m);
            taken.push((mc, m.iter().map(|q| dist(*q, mc)).fold(0.0, f64::max) + 3.0));
        }
        let base = taken.len();
        let mut room = Room { poly, c: centroid(poly), lanes, blds, taken, grid: Vec::new(), here: std::cell::Cell::new(([f64::NAN; 2], 0.0)), seed, base };
        // Square centres (by their global index on the world's 5-ft grid, as every chunk lays its
        // squares).
        let cell = |v: f64| crate::core::floor(v / SQUARE_FT) as i64;
        for j in cell(y0)..=cell(y1) {
            for i in cell(x0)..=cell(x1) {
                let p = [(i as f64 + 0.5) * SQUARE_FT, (j as f64 + 0.5) * SQUARE_FT];
                if contains(poly, p) {
                    room.grid.push((p, room.depth(p), std::cell::Cell::new(f64::NAN), std::cell::Cell::new(f64::NAN)));
                }
            }
        }
        room
    }

    /// How far `p` is from the lanes, past their half width (ft).
    fn lane_gap(&self, p: [f64; 2]) -> f64 {
        self.lanes.iter().map(|&(a, b, w)| crate::town::geom::seg_dist(p, a, b) - w).fold(f64::MAX, f64::min)
    }

    /// How far `p` is from the buildings (ft; -1 inside one).
    fn bld_gap(&self, p: [f64; 2]) -> f64 {
        use crate::town::geom::{contains, seg_dist};
        self.blds.iter().map(|b| if contains(b, p) { -1.0 } else { (0..b.len()).map(|e| seg_dist(p, b[e], b[(e + 1) % b.len()])).fold(f64::MAX, f64::min) }).fold(f64::MAX, f64::min)
    }

    /// How far `p` lies inside the outline (ft; 0 outside it).
    fn depth(&self, p: [f64; 2]) -> f64 {
        use crate::town::geom::{contains, seg_dist};
        let (at, depth) = self.here.get();
        if at == p {
            return depth;
        }
        if !contains(self.poly, p) {
            return 0.0;
        }
        let m = self.poly.len();
        (0..m).map(|e| seg_dist(p, self.poly[e], self.poly[(e + 1) % m])).fold(f64::MAX, f64::min)
    }

    /// Whether a prop `r` ft round fits at `p` (off the lanes too, with `lanes`).
    fn free(&self, p: [f64; 2], r: f64, lanes: bool) -> bool {
        let nan = || std::cell::Cell::new(f64::NAN);
        self.fits(&(p, self.depth(p), nan(), nan()), r, lanes)
    }

    /// `free` for a spot of the grid (the cheap tests first; the gaps worked out once).
    fn fits(&self, (p, depth, lane, bld): &([f64; 2], f64, std::cell::Cell<f64>, std::cell::Cell<f64>), r: f64, lanes: bool) -> bool {
        let gap = |c: &std::cell::Cell<f64>, f: &dyn Fn([f64; 2]) -> f64| {
            if c.get().is_nan() {
                c.set(f(*p));
            }
            c.get()
        };
        *depth >= r + 1.0
            && self.taken.iter().all(|&(q, s)| (p[0] - q[0]) * (p[0] - q[0]) + (p[1] - q[1]) * (p[1] - q[1]) >= (r + s + 2.0) * (r + s + 2.0))
            && (!lanes || gap(lane, &|p| self.lane_gap(p)) >= r + 1.0)
            && gap(bld, &|p| self.bld_gap(p)) >= r + 3.0
    }

    /// A little noise by spot (0–1), pure in the spot.
    fn jit(&self, p: [f64; 2], salt: i64) -> f64 {
        unit(hash3(self.seed, crate::core::round(p[0] * 2.0) as i64, crate::core::round(p[1] * 2.0) as i64, salt))
    }

    /// The free spot for a prop `r` ft round that scores best, taken; none if nothing fits.
    fn best(&mut self, r: f64, lanes: bool, score: impl Fn(&Room, [f64; 2]) -> f64) -> Option<[f64; 2]> {
        let mut best: Option<(f64, [f64; 2])> = None;
        for spot in &self.grid {
            if self.fits(spot, r, lanes) {
                self.here.set((spot.0, spot.1));
                let (p, s) = (spot.0, score(self, spot.0));
                if best.is_none_or(|b| s > b.0) {
                    best = Some((s, p));
                }
            }
        }
        let p = best?.1;
        self.taken.push((p, r));
        Some(p)
    }

    /// Lamp posts of one look round the square, spread apart: each at about `at` ft from the middle
    /// (or `at` ft in from the edge, with `edge`), as far as it can be from the others.
    fn lamps(&mut self, n: i64, at: f64, edge: bool, look: u8, out: &mut Vec<([f64; 2], f32, Kind, u8)>) {
        use crate::town::geom::dist;
        let mut lamps: Vec<[f64; 2]> = Vec::new();
        for k in 0..n {
            let spread = |r: &Room, p: [f64; 2]| {
                let off = if edge { r.depth(p) - at } else { dist(p, r.c) - at };
                -0.4 * off.abs() + 0.15 * lamps.iter().map(|q| dist(*q, p)).fold(150.0, f64::min) + r.jit(p, 70 + k)
            };
            if let Some(p) = self.best(foot(Kind::LampPost) + 2.0, true, spread) {
                lamps.push(p);
                out.push((p, 0.0, Kind::LampPost, look));
            }
        }
    }

    /// The direction (rad) of the outline's edge nearest `p`.
    fn along(&self, p: [f64; 2]) -> f32 {
        use crate::town::geom::seg_dist;
        let m = self.poly.len();
        let e = (0..m).min_by(|&a, &b| seg_dist(p, self.poly[a], self.poly[(a + 1) % m]).total_cmp(&seg_dist(p, self.poly[b], self.poly[(b + 1) % m]))).unwrap_or(0);
        let (a, b) = (self.poly[e], self.poly[(e + 1) % m]);
        libm::atan2(b[1] - a[1], b[0] - a[0]) as f32
    }
}

/// A lamp post's look for a square's set (one look for all): lit iron or two lanterns on a rich
/// square, else any but the unlit one, now and then that.
fn lamp_look(rng: &mut Pcg32, rich: bool) -> u8 {
    if rich {
        [0, 2][rng.below(2) as usize]
    } else if rng.next_f64() < 0.15 {
        3
    } else {
        rng.below(3) as u8
    }
}

/// A market cross by the well of a main square, 22 to 40 ft out along its long axis: on some
/// markets (a buttercross, mostly) and every civic square, its one landmark (taken in `room`).
/// Pure in the plaza.
pub(super) fn main_cross(pl: &crate::town::Plaza, room: &mut Room, seed: u64) -> Option<([f64; 2], f32, Kind, u8)> {
    use crate::town::PlazaKind as K;
    use crate::town::geom::{add, main_axis, mul};
    let c = room.c;
    let mut rng = Pcg32::new(hash2(seed ^ 0xc205, crate::core::round(c[0]) as i64, crate::core::round(c[1]) as i64), 23);
    let chance = match pl.kind {
        K::Market | K::MarketSparse => 0.45,
        K::MarketDay | K::LivestockMarket | K::FishMarket => 0.3,
        K::ClothMarket => 0.45,
        // (A parade ground's landmark is its flagpoles.)
        K::ParadeGround => 0.0,
        _ => 1.0,
    };
    if rng.next_f64() >= chance {
        return None;
    }
    let look = if pl.kind.is_market() { [1, 1, 0, 3][rng.below(4) as usize] } else { [0, 3, 2][rng.below(3) as usize] };
    let u = main_axis(&pl.pts);
    let side = if rng.next_f64() < 0.5 { 1.0 } else { -1.0 };
    // (A civic square's, its landmark, also further out or across the axis where a street
    // crosses the middle.)
    let (ds, axes): (&[f64], &[[f64; 2]]) = if pl.kind == K::Civic { (&[28.0, 34.0, 22.0, 40.0, 50.0, 60.0], &[u, [-u[1], u[0]]]) } else { (&[28.0, 34.0, 22.0, 40.0], &[u]) };
    for &a in axes {
        for &d in ds {
            for s in [side, -side] {
                let p = add(c, mul(a, d * s));
                if room.free(p, cross_ft() + 3.0, true) {
                    room.taken.push((p, cross_ft()));
                    return Some((p, 0.0, Kind::MarketCross, look));
                }
            }
        }
    }
    None
}

/// A main square's edge, once its market and features are laid out (taken in `room`): a notice
/// board (a civic square two), a trough or two along the edge, a city's lamp posts spread round it
/// (one look for all), and a civic square's stocks or pillory (a market day's now and then); then
/// its `clutter`. Pure in the plaza.
pub(super) fn dress_main(pl: &crate::town::Plaza, l: &crate::town::Layout, room: &mut Room, seed: u64, out: &mut Vec<([f64; 2], f32, Kind, u8)>) {
    use crate::town::PlazaKind as K;
    let c = room.c;
    let mut rng = Pcg32::new(hash2(seed ^ 0xd3a1, crate::core::round(c[0]) as i64, crate::core::round(c[1]) as i64), 29);
    let civic = pl.kind == K::Civic;
    let city = l.tier >= crate::t0::settle::Tier::City;
    // (What stands on it already: all taken since `room` was made but its heart's well.)
    let (set, first) = (room.taken.len() - room.base - 1, out.len());
    // Just inside the edge (`want` ft in), here or there.
    let edge = |want: f64, salt: i64| move |r: &Room, p: [f64; 2]| -(r.depth(p) - want).abs() + 3.0 * r.jit(p, salt);
    for k in 0..1 + civic as i64 {
        if let Some(p) = room.best(foot(Kind::NoticeBoard), true, edge(6.0, 10 + k)) {
            out.push((p, 0.0, Kind::NoticeBoard, rng.below(4) as u8));
        }
    }
    let trough = if city { [1, 3][rng.below(2) as usize] } else { [0, 2, 1][rng.below(3) as usize] };
    for k in 0..1 + (rng.next_f64() < 0.5) as i64 {
        if let Some(p) = room.best(foot(Kind::WaterTrough), true, edge(7.0, 20 + k)) {
            out.push((p, room.along(p), Kind::WaterTrough, trough));
        }
    }
    if city {
        let look = lamp_look(&mut rng, civic || l.tier == crate::t0::settle::Tier::Metropolis);
        room.lamps(4 + rng.below(3) as i64, 5.0, true, look, out);
    }
    if (civic && rng.next_f64() < 0.6) || (pl.kind == K::MarketDay && rng.next_f64() < 0.25) {
        let look = if civic { [0, 2, 3][rng.below(3) as usize] } else { [0, 3][rng.below(2) as usize] };
        if let Some(p) = room.best(foot(Kind::Stocks), true, edge(10.0, 40)) {
            out.push((p, 0.0, Kind::Stocks, look));
        }
    }
    trade(pl, l, room, set, first, seed, out);
    if pl.kind == K::ParadeGround {
        return;
    }
    let dressed = out.len() - first;
    clutter(pl, l, room, set + dressed, seed, out);
}

/// A main square's landmark and its trade, once its edge is dressed (`dress_main`), on a stream of
/// their own and within `MAIN_PROPS`: a civic square's gallows (two times in five), a parade
/// ground's flagpoles along its edge, a livestock market's cattle and sheep in groups round
/// troughs near its edge, a fish market's gutting tables by its stalls and nets drying by its edge,
/// a cloth market's tables of bolts by its stalls. Pure in the plaza.
fn trade(pl: &crate::town::Plaza, l: &crate::town::Layout, room: &mut Room, set: usize, first: usize, seed: u64, out: &mut Vec<([f64; 2], f32, Kind, u8)>) {
    use crate::town::PlazaKind as K;
    use crate::town::geom::{dist, sub};
    let c = room.c;
    let mut rk = Pcg32::new(hash2(seed ^ 0x7a6e, crate::core::round(c[0]) as i64, crate::core::round(c[1]) as i64), 37);
    let cap = MAIN_PROPS[(l.tier as usize).clamp(1, 3) - 1];
    let left = |out: &Vec<([f64; 2], f32, Kind, u8)>| cap.saturating_sub(set + out.len() - first);
    let edge = |want: f64, salt: i64| move |r: &Room, p: [f64; 2]| -(r.depth(p) - want).abs() + 3.0 * r.jit(p, salt);
    let spin = |rk: &mut Pcg32| (rk.next_f64() * std::f64::consts::TAU) as f32;
    let stall_r = foot(Kind::MarketStall) + 3.0;
    let stalls: Vec<[f64; 2]> = room.taken[room.base..].iter().filter(|t| (t.1 - stall_r).abs() < 1e-6).map(|t| t.0).collect();
    let near = |p: [f64; 2]| stalls.iter().map(|q| dist(*q, p)).fold(f64::MAX, f64::min);
    // Tables by the stalls, else round the middle.
    let tables = |room: &mut Room, out: &mut Vec<([f64; 2], f32, Kind, u8)>, rk: &mut Pcg32, kind: Kind, n: u32| {
        let r = foot(kind) + 1.5;
        for k in 0..n as i64 {
            if left(out) == 0 {
                return;
            }
            let at = room.best(r, true, |rm, p| {
                let d = if stalls.is_empty() { dist(p, c) - 30.0 } else { near(p) - stall_r - r };
                -d.abs() + 3.0 * rm.jit(p, 80 + k)
            });
            if let Some(p) = at {
                out.push((p, crate::park::facing(sub(c, p)), kind, rk.below(4) as u8));
            }
        }
    };
    match pl.kind {
        K::Civic if rk.next_f64() < 0.4 && left(out) > 0 => {
            let r = foot(Kind::Gallows) + 2.0;
            if let Some(p) = room.best(r, true, edge(r + 6.0, 41)) {
                out.push((p, crate::park::facing(sub(c, p)), Kind::Gallows, rk.below(4) as u8));
            }
        }
        K::ParadeGround => {
            let look = rk.below(4) as u8;
            for k in 0..2 + rk.below(3) as i64 {
                if left(out) == 0 {
                    break;
                }
                if let Some(p) = room.best(foot(Kind::Flagpole) + 2.0, true, |r, p| edge(5.0, 50 + k)(r, p) + 0.02 * out[first..].iter().filter(|o| o.2 == Kind::Flagpole).map(|o| dist(o.0, p)).fold(120.0, f64::min)) {
                    out.push((p, 0.0, Kind::Flagpole, look));
                }
            }
        }
        K::LivestockMarket => {
            // Groups by a trough: cattle at its four sides, sheep packed round it.
            const ROUND: [[f64; 2]; 8] = [[7.0, 0.0], [-7.0, 0.0], [0.0, 7.0], [0.0, -7.0], [5.0, 5.0], [-5.0, 5.0], [5.0, -5.0], [-5.0, -5.0]];
            for g in 0..3 + rk.below(4) as i64 {
                let cows = rk.next_f64() < 0.5;
                let n = if cows { 2 + rk.below(3) } else { 4 + rk.below(5) } as usize;
                if left(out) < n + 1 {
                    break;
                }
                let Some(p) = room.best(if cows { 12.0 } else { 10.0 }, true, edge(16.0, 60 + g)) else { break };
                out.push((p, room.along(p), Kind::WaterTrough, 0));
                for q in ROUND.iter().take(n) {
                    let (a, b) = (rk.next_f64() - 0.5, rk.next_f64() - 0.5);
                    let at = [p[0] + q[0] + 2.0 * a, p[1] + q[1] + 2.0 * b];
                    out.push((at, spin(&mut rk), if cows { Kind::Cow } else { Kind::Sheep }, rk.below(4) as u8));
                }
            }
        }
        K::FishMarket => {
            let n = 3 + rk.below(3);
            tables(room, out, &mut rk, Kind::GuttingTable, n);
            for k in 0..1 + rk.below(3) as i64 {
                if left(out) == 0 {
                    break;
                }
                if let Some(p) = room.best(foot(Kind::FishNets) + 2.0, true, edge(7.0, 70 + k)) {
                    out.push((p, room.along(p), Kind::FishNets, rk.below(4) as u8));
                }
            }
        }
        K::ClothMarket => {
            let n = 4 + rk.below(5);
            tables(room, out, &mut rk, Kind::ClothTable, n)
        }
        _ => {}
    }
}

/// The most props a main square of each tier (town, city, metropolis) carries, stalls, features
/// and dressing together, so that none draws more than the busiest did before its clutter came
/// (seeds 1-6): then 186, 199 and 139 of these, 196, 186 and 161 objects drawn on it with the
/// guarantee's cover (up to 8, 70 and 11 more on a square with its clutter).
const MAIN_PROPS: [usize; 3] = [186, 112, 139];

/// The most benches clutter puts round a square's heart, and in all.
const BENCHES_ROUND: usize = 8;
const BENCHES: usize = 14;

/// The open ground per group of clutter (sq ft).
const CLUTTER_FT2: f64 = 1000.0;

/// What else stands about a main square once its edge is dressed (`dress_main`), a group per
/// `CLUTTER_FT2` of its free ground, kinds in turn: crates and barrels stacked by the stalls,
/// carts and haystacks at the ends of their rows and by the streets' mouths, benches round its
/// cross (else its well or fountain) and against its edge, hitching rails along its edge and a
/// market day's tents. Off the lanes, with a walk kept clear from each street's mouth to the
/// middle, and no more props than `MAIN_PROPS` with the `set` already on it. Pure in the plaza.
fn clutter(pl: &crate::town::Plaza, l: &crate::town::Layout, room: &mut Room, set: usize, seed: u64, out: &mut Vec<([f64; 2], f32, Kind, u8)>) {
    use crate::town::PlazaKind as K;
    use crate::town::geom::{dist, lerp, sub};
    let cap = MAIN_PROPS[(l.tier as usize).clamp(1, 3) - 1];
    if set >= cap {
        return;
    }
    let mut left = cap - set;
    let (c, from) = (room.c, out.len());
    let mut rng = Pcg32::new(hash2(seed ^ 0x6c57, crate::core::round(c[0]) as i64, crate::core::round(c[1]) as i64), 31);
    // The streets' mouths: runs of the outline (every 5 ft) on a lane, each by its middle.
    let m = room.poly.len();
    let mut rim: Vec<([f64; 2], bool)> = Vec::new();
    for e in 0..m {
        let (a, b) = (room.poly[e], room.poly[(e + 1) % m]);
        let n = crate::core::ceil(dist(a, b) / 5.0).max(1.0) as usize;
        for k in 0..n {
            let p = lerp(a, b, k as f64 / n as f64);
            rim.push((p, room.lane_gap(p) <= 1.0));
        }
    }
    let mut mouths: Vec<[f64; 2]> = Vec::new();
    if let Some(off) = rim.iter().position(|r| !r.1) {
        let mut run: Vec<[f64; 2]> = Vec::new();
        for k in 1..=rim.len() {
            let (p, on) = rim[(off + k) % rim.len()];
            if on {
                run.push(p);
            } else if !run.is_empty() {
                mouths.push(run[run.len() / 2]);
                run.clear();
            }
        }
    }
    // A walk 8 ft wide from each to the middle, kept as a lane (the spots' lane gaps worked out
    // anew).
    let lanes = room.lanes.len();
    room.lanes.extend(mouths.iter().map(|&q| (q, c, 4.0)));
    let reset = |room: &Room| room.grid.iter().for_each(|s| s.2.set(f64::NAN));
    reset(room);
    let open = room.grid.iter().filter(|s| room.fits(s, 1.5, true)).count() as f64 * SQUARE_FT * SQUARE_FT;
    let mut groups = crate::core::round(open / CLUTTER_FT2) as i64;
    // What it has to stand by: the stalls (row ends: those with one neighbour or none), its cross
    // or else the biggest thing at its heart.
    let stall_r = foot(Kind::MarketStall) + 3.0;
    let taken = &room.taken[room.base..];
    let stalls: Vec<[f64; 2]> = taken.iter().filter(|t| (t.1 - stall_r).abs() < 1e-6).map(|t| t.0).collect();
    let ends: Vec<[f64; 2]> = stalls.iter().copied().filter(|&p| stalls.iter().filter(|&&q| dist(p, q) < 13.0).count() <= 2).collect();
    let heart = taken.iter().find(|t| (t.1 - cross_ft()).abs() < 1e-6).or_else(|| taken.iter().filter(|t| dist(t.0, c) < 30.0).max_by(|a, b| a.1.total_cmp(&b.1))).map_or((c, 6.0), |t| *t);
    let near = |set: &[[f64; 2]], p: [f64; 2]| set.iter().map(|q| dist(*q, p)).fold(f64::MAX, f64::min);
    // The kinds in turn (the stall-side ones only on a market), from a turn of the list on.
    let mut turn: Vec<u8> = if stalls.is_empty() { vec![2, 3, 1, 2, 4] } else { vec![0, 1, 2, 0, 3, 4, 0, 2] };
    if pl.kind == K::MarketDay {
        turn.extend([5, 5]);
    }
    let mut k = rng.below(turn.len() as u32) as usize;
    let mut misses = 0;
    while groups > 0 && left > 0 && misses < turn.len() {
        let what = turn[k % turn.len()];
        k += 1;
        let salt = 200 + k as i64;
        let benches: Vec<[f64; 2]> = if what == 2 || what == 4 { out[from..].iter().filter(|o| o.2 == Kind::Bench).map(|o| o.0).collect() } else { Vec::new() };
        let placed = match what {
            // Benches enough (round the heart, then in all): the turn goes on to the rest.
            2 if benches.iter().filter(|&&p| dist(p, heart.0) < heart.1 + 12.0).count() >= BENCHES_ROUND => None,
            2 | 4 if benches.len() >= BENCHES => None,
            // Crates and barrels, two or three, beside a stall.
            0 => room.best(4.0, true, |r, p| -(near(&stalls, p) - stall_r - 3.0).abs() + 3.0 * r.jit(p, salt)).map(|p| {
                let n = (2 + (rng.next_f64() < 0.5) as usize).min(left);
                for _ in 0..n {
                    let (a, b) = (rng.next_f64(), rng.next_f64());
                    let q = [p[0] + (a - 0.5) * 4.0, p[1] + (b - 0.5) * 4.0];
                    let kind = if rng.next_f64() < 0.5 { Kind::Crate } else { Kind::Barrel };
                    out.push((q, (a * std::f64::consts::TAU) as f32, kind, 0));
                }
                n
            }),
            // A cart (along the way round the middle) or a haystack at a row's end or by a
            // street's mouth.
            1 => {
                let hay = rng.next_f64() < 0.35;
                let r = if hay { foot(Kind::Haystack) + 1.0 } else { 6.5 };
                room.best(r, true, |rm, p| -(near(&ends, p) - stall_r - r).abs().min((near(&mouths, p) - 14.0).abs()) + 4.0 * rm.jit(p, salt)).map(|p| {
                    let d = sub(c, p);
                    out.push((p, if hay { 0.0 } else { crate::park::facing([-d[1], d[0]]) }, if hay { Kind::Haystack } else { Kind::Cart }, 0));
                    1
                })
            }
            // A bench round the heart, facing it, away from the others.
            2 => room.best(foot(Kind::Bench) + 1.0, true, |r, p| -(dist(p, heart.0) - heart.1 - 6.0).abs() + 0.05 * near(&benches, p).min(40.0) + 2.0 * r.jit(p, salt)).map(|p| {
                out.push((p, crate::park::facing(sub(heart.0, p)), Kind::Bench, 0));
                1
            }),
            // A hitching rail just in from the edge, along it.
            3 => room.best(5.5, true, |r, p| -(r.depth(p) - 5.0).abs() + 3.0 * r.jit(p, salt)).map(|p| {
                out.push((p, room.along(p), Kind::HitchingRail, rng.below(4) as u8));
                1
            }),
            // A bench against the edge, facing in.
            4 => room.best(foot(Kind::Bench) + 1.0, true, |r, p| -(r.depth(p) - 4.0).abs() + 3.0 * r.jit(p, salt)).map(|p| {
                out.push((p, crate::park::facing(sub(c, p)), Kind::Bench, 0));
                1
            }),
            // A market day's tent among the stalls.
            _ => room.best(foot(Kind::Tent) + 1.5, true, |r, p| -(near(&stalls, p) - stall_r - 6.0).abs() + 3.0 * r.jit(p, salt)).map(|p| {
                out.push((p, (rng.next_f64() * std::f64::consts::TAU) as f32, Kind::Tent, 0));
                1
            }),
        };
        match placed {
            Some(n) => {
                left -= n;
                groups -= 1;
                misses = 0;
            }
            None => misses += 1,
        }
    }
    room.lanes.truncate(lanes);
    reset(room);
}

/// How much larger than its place a square's market cross is drawn (its steps and cross read from
/// afar; the squares keep room for it).
pub(super) const MARKET_CROSS_SCALE: f32 = 1.35;

/// A square's market cross's footprint radius (ft), as drawn.
pub(super) fn cross_ft() -> f64 {
    MARKET_CROSS_SCALE as f64 * foot(Kind::MarketCross)
}

/// A castle's well where its keep's court has no spot with 25 ft of room (`dress_bailey`): with
/// less room round it, in the court first, else anywhere in the bailey, by the keep. (v63: a well
/// in every castle, down to any free spot of the bailey.)
fn bailey_well(
    spots: &[[f64; 2]],
    placed: &[([f64; 2], f64)],
    well_r: f64,
    in_court: &dyn Fn([f64; 2]) -> bool,
    room: &dyn Fn([f64; 2]) -> f64,
    to_keep: &dyn Fn([f64; 2]) -> f64,
    free: &dyn Fn(&[([f64; 2], f64)], [f64; 2], f64, Option<usize>) -> bool,
) -> Option<[f64; 2]> {
    for court in [true, false] {
        for least in [18.0, 12.0, 6.0, 0.0] {
            let well = spots
                .iter()
                .copied()
                .filter(|&p| (!court || in_court(p)) && room(p) >= least && free(placed, p, well_r, None))
                .min_by(|&a, &b| (to_keep(a) - room(a)).total_cmp(&(to_keep(b) - room(b))).then(a[1].total_cmp(&b[1])).then(a[0].total_cmp(&b[0])));
            if well.is_some() {
                return well;
            }
        }
    }
    None
}

pub(super) use crate::town::YARD_WAY;

/// A lone castle's ways through its yards (none in any other layout).
pub(super) fn yard_ways(l: &crate::town::Layout) -> impl Iterator<Item = ([f64; 2], [f64; 2])> + '_ {
    l.roads.iter().filter(|r| l.site && r.1 == YARD_WAY).flat_map(|r| r.0.windows(2).map(|s| (s[0], s[1])))
}

/// The squares of a lived-in castle's bailey `p` (halo squares `r`: i0, j0, i1, j1) worn to bare earth: along its
/// ways, round its buildings, ragged at the edge; what is left between is grass.
pub(super) fn wear(p: &[[f64; 2]], l: &crate::town::Layout, seed: u64, r: [usize; 4], center: &impl Fn(usize, usize) -> [f64; 2], out: &mut Vec<bool>) {
    use crate::core::noise::gradient2;
    use crate::town::geom::{bbox, boxes_meet, centroid, contains, dist, outline_dist, seg_dist};
    const REACH: f64 = 40.0;
    let nearest = |c: [f64; 2], a: [f64; 2], b: [f64; 2]| {
        let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
        let t = (((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / (dx * dx + dy * dy).max(1e-9)).clamp(0.0, 1.0);
        // (Slanting in along the way, one or the other end by the building's place, as feet cut a corner.)
        let l = crate::core::sqrt(dx * dx + dy * dy).max(1e-9);
        let off = dist(c, [a[0] + dx * t, a[1] + dy * t]);
        let turn = if hash3(seed ^ 0x3ea9, crate::core::round(c[0]) as i64, crate::core::round(c[1]) as i64, 0) & 1 == 0 { 0.8 } else { -0.5 };
        let t = (t + turn * off / l).clamp(0.0, 1.0);
        [a[0] + dx * t, a[1] + dy * t]
    };
    let (a, b) = (center(r[0], r[1]), center(r[2], r[3]));
    let near = [a[0] - REACH, a[1] - REACH, b[0] + REACH, b[1] + REACH];
    let polys: Vec<&Vec<[f64; 2]>> = l.buildings.iter().filter(|b| b.poly.len() >= 3 && boxes_meet(bbox(&b.poly), near)).map(|b| &b.poly).collect();
    let all: Vec<_> = yard_ways(l).collect();
    let ways: Vec<_> = all.iter().copied().filter(|s| boxes_meet(bbox(&[s.0, s.1]), near)).collect();
    // (Trodden from each building to the nearest of the ways.)
    let trod: Vec<_> = l
        .buildings
        .iter()
        .filter(|b| b.poly.len() >= 3)
        .map(|b| centroid(&b.poly))
        .filter(|&c| contains(p, c))
        .filter_map(|c| all.iter().map(|s| nearest(c, s.0, s.1)).min_by(|a, b| dist(*a, c).total_cmp(&dist(*b, c))).map(|n| (c, n)))
        .filter(|s| boxes_meet(bbox(&[s.0, s.1]), near))
        .collect();
    if out.is_empty() {
        out.resize(HS * HS, false);
    }
    for j in r[1]..=r[3] {
        for i in r[0]..=r[2] {
            let q = center(i, j);
            let n = gradient2(seed ^ 0x3ea7, q[0] / 34.0, q[1] / 34.0) + 0.5 * gradient2(seed ^ 0x3ea8, q[0] / 13.0, q[1] / 13.0);
            let d = polys.iter().map(|f| outline_dist(f, q)).chain(ways.iter().map(|s| seg_dist(q, s.0, s.1) - 8.0)).chain(trod.iter().map(|s| seg_dist(q, s.0, s.1) + 11.0)).fold(f64::MAX, f64::min);
            if d < 18.0 + 9.0 * n && contains(p, q) {
                out[j * HS + i] = true;
            }
        }
    }
}

/// A castle's bailey: whether it is one of the castles with a garden yard (rolled per castle), and
/// how it is dressed (world ft: place, turn, kind, look, scale), a pure function of its outer
/// bailey (`pl`) and its castle in `l`, so every chunk sets out the same. Nothing stands in the
/// way from a gate to the next gate or to the keep, on a motte, or close by a wall, a tower or
/// another building:
/// - by most ranges, a store's group against its yard side (barrels, crates, a cart, firewood, a
///   trough);
/// - inside each gate, to one side of the way, a cart, a trough or barrels;
/// (The ways from gate to gate and to the keep go in `ways`: the guarantee keeps off them too.)
/// - a well in the keep's court;
/// - an anvil and its quench tub before each smithy (`kitchen::anvils`), a trough and hay before
///   each stables (`kitchen::stables`);
/// - in a garden yard, a kitchen garden against a range, the keep or the curtain (`kitchen::garden`: rows
///   in a wattle fence, skeps) and a few of the biome's trees planted in the yard, spaced out.
pub(super) fn dress_bailey(pl: &crate::town::Plaza, l: &crate::town::Layout, t0: &T0, seed: u64, out: &mut Vec<([f64; 2], f32, Kind, u8, f32)>, ways: &mut Vec<([f64; 2], [f64; 2])>) -> bool {
    use crate::town::geom::{add, centroid, contains, dist, dot, lerp, mul, seg_dist, segs_cross_mul, sub};
    let ring = &pl.pts;
    let rn = ring.len();
    if rn < 3 {
        return false;
    }
    let c0 = centroid(ring);
    let key = hash3(seed ^ 0xba11, crate::core::round(c0[0]) as i64, crate::core::round(c0[1]) as i64, 7);
    let roll = |k: i64| unit(hash2(key, k, 0x5d));
    // (Topiary is a palace's, `palace::gardens`: a castle's garden yard is a kitchen garden.)
    let garden = roll(0) < 0.8;
    let depth = |p: [f64; 2]| {
        let d = (0..rn).map(|k| seg_dist(p, ring[k], ring[(k + 1) % rn])).fold(f64::MAX, f64::min);
        if contains(ring, p) { d } else { -d }
    };
    let poly_d = |poly: &[[f64; 2]], p: [f64; 2]| {
        if contains(poly, p) {
            return 0.0;
        }
        let m = poly.len();
        (0..m).map(|k| seg_dist(p, poly[k], poly[(k + 1) % m])).fold(f64::MAX, f64::min)
    };
    // The castle's buildings, walls and towers round the bailey.
    let reach = ring.iter().map(|p| dist(*p, c0)).fold(0.0, f64::max) + 60.0;
    let near = |p: &[f64; 2]| dist(*p, c0) < reach;
    let blds: Vec<&crate::town::Building> = l.buildings.iter().filter(|b| b.poly.iter().any(near)).collect();
    let walls: Vec<([f64; 2], [f64; 2])> = l.walls.iter().flat_map(|w| w.windows(2).map(|s| (s[0], s[1]))).filter(|s| near(&s.0) || near(&s.1)).collect();
    let towers: Vec<([f64; 2], f64)> = l
        .towers
        .iter()
        .map(|t| (*t, if l.square_tower(*t).is_some() { 15.6 } else { 11.0 }))
        .chain(l.gate_towers.iter().map(|t| (*t, 15.0)))
        .chain(l.extra_towers.iter().map(|t| (t.0, if t.1 { 15.0 } else { 11.0 })))
        .filter(|t| near(&t.0))
        .collect();
    let keep = blds.iter().find(|b| !b.parts.is_empty() && crate::town::belfry::of(b).is_none() && contains(ring, centroid(&b.poly)));
    let ranges: Vec<&&crate::town::Building> =
        blds.iter().filter(|b| b.parts.is_empty() && b.ward == crate::town::catalog::Ward::Castle && contains(ring, centroid(&b.poly))).collect();
    let mottes: Vec<&crate::town::Motte> = l.mottes.iter().filter(|m| contains(ring, m.at)).collect();
    // The gates: pairs of gate towers a passage apart (the outer one on the ring, an inner one
    // inside it), their middles and the way in (toward the keep). (A castle set in the town by hand
    // has its towers among `extra_towers`.)
    let gt: Vec<[f64; 2]> = l.gate_towers.iter().copied().chain(l.extra_towers.iter().filter(|t| t.1).map(|t| t.0)).filter(|t| depth(*t) > -20.0).collect();
    let to = keep.map_or(c0, |k| centroid(&k.poly));
    let mut gates: Vec<([f64; 2], [f64; 2])> = Vec::new();
    for a in 0..gt.len() {
        for b in a + 1..gt.len() {
            if (dist(gt[a], gt[b]) - 52.0).abs() < 0.5 {
                let m = lerp(gt[a], gt[b], 0.5);
                let u = mul(sub(gt[b], gt[a]), 1.0 / 52.0);
                let n = [-u[1], u[0]];
                gates.push((m, if dot(sub(to, m), n) >= 0.0 { n } else { mul(n, -1.0) }));
            }
        }
    }
    gates.sort_by(|a, b| depth(a.0).total_cmp(&depth(b.0)).then(a.0[0].total_cmp(&b.0[0])).then(a.0[1].total_cmp(&b.0[1])));
    // The ways: gate to gate, the last to the keep.
    let mut lanes: Vec<([f64; 2], [f64; 2])> = gates.windows(2).map(|g| (g[0].0, g[1].0)).collect();
    if let (Some(g), Some(k)) = (gates.last(), keep) {
        lanes.push((g.0, centroid(&k.poly)));
    }
    // (A lone castle's go by its stairs.)
    if yard_ways(l).next().is_some() {
        lanes = yard_ways(l).collect();
    }
    ways.extend(lanes.iter().copied());
    let inner_walls: Vec<([f64; 2], [f64; 2])> = walls.iter().copied().filter(|s| depth(s.0) > 20.0 && depth(s.1) > 20.0).collect();
    // The keep's court: inside the inner curtain if there is one (the way to its middle crosses
    // none of it).
    let ci = l.castles.get(1).map_or(c0, |c| c.0);
    let in_court = |p: [f64; 2]| {
        inner_walls.is_empty()
            || !inner_walls.iter().any(|&(a, b)| {
                segs_cross_mul(p, ci, a, b)
            })
    };
    let mut placed: Vec<([f64; 2], f64)> = Vec::new();
    // Room for something `r` ft round at `p`: in the bailey, clear of buildings (but `own`, by a
    // little), walls, towers, the ways and gates, mottes and what is set out already.
    let free = |placed: &[([f64; 2], f64)], p: [f64; 2], r: f64, own: Option<usize>| {
        depth(p) >= r + 8.0
            && blds.iter().enumerate().all(|(i, b)| poly_d(&b.poly, p) >= r + if own == Some(i) { 1.5 } else { 6.0 })
            && walls.iter().all(|&(a, b)| seg_dist(p, a, b) >= r + 10.0)
            && towers.iter().all(|&(t, tr)| dist(p, t) >= tr + r + 8.0)
            && lanes.iter().all(|&(a, b)| seg_dist(p, a, b) >= r + 14.0)
            && gates.iter().all(|&(g, _)| dist(p, g) >= r + 20.0)
            && mottes.iter().all(|m| dist(p, m.at) >= m.foot_r + r + 6.0)
            && placed.iter().all(|&(q, qr)| dist(p, q) >= r + qr + 2.0)
    };
    let along = |d: [f64; 2]| libm::atan2(d[1], d[0]) as f32;
    let look = |a: i64, b: i64| (hash2(key, a, b) >> 20) as u8 & 7;
    // v63 castles: an anvil before each smithy.
    kitchen::anvils(key, &ranges, &blds, &depth, &free, &mut placed, out);
    kitchen::stables(key, &ranges, &blds, &depth, &free, &mut placed, out);
    // By the ranges, a store's group against the yard side.
    for (ri, b) in ranges.iter().enumerate() {
        if roll(10 + ri as i64) >= 0.7 || b.poly.len() != 4 {
            continue;
        }
        let bi = blds.iter().position(|o| std::ptr::eq(*o, **b));
        // (Its long side deepest in the bailey.)
        let side = (0..4).filter(|&e| dist(b.poly[e], b.poly[(e + 1) % 4]) >= dist(b.poly[(e + 1) % 4], b.poly[(e + 2) % 4]) - 0.5).max_by(|&x, &y| {
            depth(lerp(b.poly[x], b.poly[(x + 1) % 4], 0.5)).total_cmp(&depth(lerp(b.poly[y], b.poly[(y + 1) % 4], 0.5))).then(y.cmp(&x))
        });
        let Some(e) = side else { continue };
        let (a, q) = (b.poly[e], b.poly[(e + 1) % 4]);
        let el = dist(a, q);
        let u = mul(sub(q, a), 1.0 / el.max(1e-9));
        let n0 = [-u[1], u[0]];
        let n = if dot(sub(lerp(a, q, 0.5), centroid(&b.poly)), n0) >= 0.0 { n0 } else { mul(n0, -1.0) };
        let group: &[Kind] = match (roll(30 + ri as i64) * 5.0) as usize {
            0 => &[Kind::Barrel, Kind::Crate],
            1 => &[Kind::Cart],
            2 => &[Kind::Firewood, Kind::Firewood],
            3 => &[Kind::Crate, Kind::Barrel, Kind::Crate],
            _ => &[Kind::WaterTrough],
        };
        let t = 0.2 + 0.6 * roll(50 + ri as i64);
        for (gi, &kind) in group.iter().enumerate() {
            let rad = info(kind as u16).radius as f64 * SQUARE_FT;
            let p = add(add(a, mul(u, (el * t + gi as f64 * 6.0).min(el - rad))), mul(n, rad + 2.0));
            if free(&placed, p, rad, bi) {
                placed.push((p, rad));
                out.push((p, along(u), kind, look(70 + ri as i64, gi as i64), 1.0));
            }
        }
    }
    // Inside each gate, to one side of the way in.
    for (gi, &(g, n)) in gates.iter().enumerate() {
        let s = if roll(90 + gi as i64) < 0.5 { [-n[1], n[0]] } else { [n[1], -n[0]] };
        let kind = [Kind::Cart, Kind::WaterTrough, Kind::Barrel][(roll(95 + gi as i64) * 3.0) as usize % 3];
        let rad = info(kind as u16).radius as f64 * SQUARE_FT;
        for (fwd, aside) in [(18.0, 26.0), (26.0, 30.0), (14.0, 34.0)] {
            let p = add(add(g, mul(n, fwd)), mul(s, aside));
            if free(&placed, p, rad, None) {
                placed.push((p, rad));
                out.push((p, along(n), kind, look(99, gi as i64), 1.0));
                break;
            }
        }
    }
    // Spots on a 15-ft grid in the bailey, whole multiples of world ft (the same in every chunk).
    let (x0, y0, x1, y1) = ring.iter().fold((f64::MAX, f64::MAX, f64::MIN, f64::MIN), |a, p| (a.0.min(p[0]), a.1.min(p[1]), a.2.max(p[0]), a.3.max(p[1])));
    const GRID: f64 = 15.0;
    let mut spots: Vec<[f64; 2]> = Vec::new();
    let mut y = crate::core::ceil(y0 / GRID) * GRID;
    while y <= y1 {
        let mut x = crate::core::ceil(x0 / GRID) * GRID;
        while x <= x1 {
            if depth([x, y]) > 20.0 {
                spots.push([x, y]);
            }
            x += GRID;
        }
        y += GRID;
    }
    let to_keep = |p: [f64; 2]| keep.map_or(dist(p, c0), |k| poly_d(&k.poly, p));
    let room = |p: [f64; 2]| {
        let b = blds.iter().map(|b| poly_d(&b.poly, p)).fold(f64::MAX, f64::min);
        let w = walls.iter().map(|&(a, q)| seg_dist(p, a, q)).fold(f64::MAX, f64::min);
        b.min(w).min(80.0)
    };
    // A well in the keep's court: by the keep, with room round it.
    let well_r = info(Kind::Well as u16).radius as f64 * SQUARE_FT + 6.0;
    let well = spots
        .iter()
        .copied()
        .filter(|&p| in_court(p) && room(p) >= 25.0 && free(&placed, p, well_r, None))
        .min_by(|&a, &b| (to_keep(a) - room(a)).total_cmp(&(to_keep(b) - room(b))).then(a[1].total_cmp(&b[1])).then(a[0].total_cmp(&b[0])));
    let well = well.or_else(|| bailey_well(&spots, &placed, well_r, &in_court, &room, &to_keep, &free));
    // Last resort in a cramped bailey: a finer grid, bare well footprint, least clearances.
    let well = well.or_else(|| {
        let r = well_r - 6.0;
        let mut best: Option<([f64; 2], f64)> = None;
        let mut y = crate::core::ceil(y0 / 5.0) * 5.0;
        while y <= y1 {
            let mut x = crate::core::ceil(x0 / 5.0) * 5.0;
            while x <= x1 {
                let p = [x, y];
                let ok = depth(p) >= r + 3.0
                    && blds.iter().all(|b| poly_d(&b.poly, p) >= r + 1.0)
                    && walls.iter().all(|&(a, b)| seg_dist(p, a, b) >= r + 3.0)
                    && towers.iter().all(|&(t, tr)| dist(p, t) >= tr + r + 2.0)
                    && lanes.iter().all(|&(a, b)| seg_dist(p, a, b) >= r + 4.0)
                    && gates.iter().all(|&(g, _)| dist(p, g) >= r + 8.0)
                    && mottes.iter().all(|m| dist(p, m.at) >= m.foot_r + r + 2.0)
                    && placed.iter().all(|&(q, qr)| dist(p, q) >= r + qr);
                let score = room(p) - 0.1 * to_keep(p);
                if ok && best.map_or(true, |(_, s)| score > s) {
                    best = Some((p, score));
                }
                x += 5.0;
            }
            y += 5.0;
        }
        best.map(|b| b.0)
    });
    if let Some(p) = well {
        placed.push((p, well_r));
        out.push((p, 0.0, Kind::Well, (key >> 24) as u8 & 7, 1.0));
    }
    if !garden {
        return false;
    }
    // v63 castles: the kitchen garden.
    kitchen::garden(key, &ranges, &blds, keep.copied(), to, ring, &spots, &to_keep, &depth, &free, &mut placed, out);
    // A few planted trees, spaced out over the yard (the biome's own).
    let tree = greenery(land_biome(t0, c0)).0.first().copied().unwrap_or(Kind::TreeDeciduous);
    let want = 3 + (roll(300) * 4.0) as usize;
    let mut cand: Vec<[f64; 2]> = spots.iter().copied().filter(|&p| room(p) >= 14.0).collect();
    cand.sort_by_key(|p| (hash2(key, crate::core::round(p[0]) as i64, crate::core::round(p[1]) as i64), crate::core::round(p[0]) as i64, crate::core::round(p[1]) as i64));
    let mut trees: Vec<[f64; 2]> = Vec::new();
    for p in cand {
        if trees.len() >= want {
            break;
        }
        if free(&placed, p, 8.0, None) && trees.iter().all(|q| dist(*q, p) >= 40.0) {
            placed.push((p, 8.0));
            out.push((p, 0.0, tree, look(310, trees.len() as i64), 1.0));
            trees.push(p);
        }
    }
    true
}

/// The other open spaces dressed by what they are for (`town::squares`), each a pure function of
/// its plaza (world ft) and the layout round it, so every chunk sets out the same:
/// - a widened crossroads: a signpost as near its middle as the lanes leave room (a city's, now
///   and then, a market cross in the middle for the traffic to go round), a lamp or two, a trough,
///   a notice board, a stack of barrels or crates;
/// - a well square: the well on a stepped plinth in the middle, troughs by it, lamps, a notice
///   board, sometimes stocks;
/// - a fountain square: a fountain in the middle (raised a tier, as the main square's; a well on
///   its plinth where the square is too small), lamp posts spread round it, one look for all;
/// - a green: a well, a cross or a great tree in the middle, the biome's trees round its edge clear
///   of the lanes, its shrubs and plants, sometimes stocks;
/// - a temple's close: a standing cross before the temple, a hedge round its churchyard behind it
///   and headstones in rows square to it, the biome's trees round the close.
/// A fountain's or a dais's drawn width across (ft) by the settlement's tier: a well-head in a
/// village, a basin in a town, grander in a city. The drawn round is the radius plus 2 ft.
pub(super) fn across(tier: crate::t0::settle::Tier, fountain: bool) -> (f64, f64) {
    use crate::t0::settle::Tier as T;
    match (tier, fountain) {
        (T::Village, true) => (3.0, 4.0),
        (T::Town, true) => (6.0, 10.0),
        (T::City, true) => (10.0, 12.0),
        (T::Metropolis, true) => (12.0, 14.0),
        (T::Village, false) => (5.0, 5.0),
        (T::Town, false) => (6.0, 8.0),
        (T::City, false) => (8.0, 10.0),
        (T::Metropolis, false) => (10.0, 12.0),
    }
}

/// The band (ft across, drawn) of a tree planter or a market cross's plinth by tier. A planter's bed
/// clears its tree's crown (`planter_crown_ft`) by a visible margin all round, 3 to 5.4 ft by tier;
/// a cross's plinth stays no wider than a dais.
pub(super) fn across_kind(tier: crate::t0::settle::Tier, kind: PlazaFeature) -> (f64, f64) {
    use crate::t0::settle::Tier as T;
    match kind {
        PlazaFeature::Fountain => across(tier, true),
        PlazaFeature::Planter => {
            let crown = planter_crown_ft();
            match tier {
                T::Village => (crown + 3.0, crown + 3.6),
                T::Town => (crown + 3.4, crown + 4.0),
                T::City => (crown + 3.6, crown + 4.8),
                T::Metropolis => (crown + 4.4, crown + 5.4),
            }
        }
        PlazaFeature::Cross => match tier {
            T::Village => (5.0, 6.0),
            T::Town => (6.0, 8.0),
            T::City => (8.0, 10.0),
            T::Metropolis => (10.0, 12.0),
        },
        _ => across(tier, false),
    }
}

/// A radius (ft) from the band of `across_kind`.
pub(super) fn radius_in(rng: &mut Pcg32, tier: crate::t0::settle::Tier, kind: PlazaFeature) -> f64 {
    let (a, b) = across_kind(tier, kind);
    (0.5 * rng.range(a, b + 1e-6) - 2.0).max(0.5)
}

/// `r` (ft) held to the top of `kind`'s band.
pub(super) fn cap_radius(tier: crate::t0::settle::Tier, kind: PlazaFeature, r: f64) -> f64 {
    r.min(0.5 * across_kind(tier, kind).1 - 2.0).max(0.5)
}

/// A radius (ft) from the band of `across`.
fn radius_for(rng: &mut Pcg32, tier: crate::t0::settle::Tier, fountain: bool) -> f64 {
    let (a, b) = across(tier, fountain);
    (0.5 * rng.range(a, b + 1e-6) - 2.0).max(0.5)
}

pub(super) fn dress_square(pl: &crate::town::Plaza, l: &crate::town::Layout, t0: &T0, lanes: &[([f64; 2], [f64; 2], f64)], seed: u64, features: &mut Vec<([f64; 2], f64, PlazaFeature, f64)>, out: &mut Vec<([f64; 2], f32, Kind, u8)>) {
    use crate::town::PlazaKind as K;
    use crate::town::geom::{add, area, centroid, contains, dist, len, lerp, mul, sub};
    let poly = &pl.pts;
    let mut room = Room::new(poly, l, lanes, &[], seed ^ 0xd2e5);
    let c = room.c;
    let mut rng = Pcg32::new(hash2(seed ^ 0xd2e5, crate::core::round(c[0]) as i64, crate::core::round(c[1]) as i64), 19);
    let city = l.tier >= crate::t0::settle::Tier::City;
    let reach = poly.iter().map(|q| dist(*q, c)).fold(0.0, f64::max);
    let outward = |p: [f64; 2]| libm::atan2(p[1] - c[1], p[0] - c[0]) as f32;
    let (trees, shrubs, plants, few) = greenery(land_biome(t0, c));
    let pick = |rng: &mut Pcg32, kinds: &[Kind]| kinds[rng.below(kinds.len() as u32) as usize];
    // Scores: nearest the middle; at a distance from it; just inside the edge.
    let middle = |salt: i64| move |r: &Room, p: [f64; 2]| -dist(p, r.c) + 2.0 * r.jit(p, salt);
    let ring = |at: f64, salt: i64| move |r: &Room, p: [f64; 2]| -(dist(p, r.c) - at).abs() + 3.0 * r.jit(p, salt);
    let edge = |want: f64, salt: i64| move |r: &Room, p: [f64; 2]| -(r.depth(p) - want).abs() + 3.0 * r.jit(p, salt);
    let cover = |room: &mut Room, rng: &mut Pcg32, out: &mut Vec<([f64; 2], f32, Kind, u8)>, salt: i64| {
        let kind = if rng.next_f64() < 0.5 { Kind::Barrel } else { Kind::Crate };
        if let Some(p) = room.best(foot(kind) + 1.0, true, edge(5.0, salt)) {
            out.push((p, rng.range(0.0, std::f64::consts::TAU) as f32, kind, rng.below(4) as u8));
        }
    };
    // A well on a stepped round plinth in the middle.
    let well = |room: &mut Room, rng: &mut Pcg32, out: &mut Vec<([f64; 2], f32, Kind, u8)>, features: &mut Vec<([f64; 2], f64, PlazaFeature, f64)>| {
        if !room.free(c, 7.0, false) {
            return false;
        }
        features.push((c, 2.5, PlazaFeature::Dais, rng.range(0.0, std::f64::consts::TAU)));
        room.taken.push((c, 9.0));
        out.push((c, 0.0, Kind::Well, rng.below(4) as u8));
        true
    };
    // Trees of the biome spread round a lawn, `inset` ft in from its edge.
    let grove = |room: &mut Room, rng: &mut Pcg32, out: &mut Vec<([f64; 2], f32, Kind, u8)>, n: i64, inset: f64| {
        let mut at: Vec<[f64; 2]> = Vec::new();
        let n = if few { n.min(1 + rng.below(2) as i64) } else { n };
        for k in 0..if trees.is_empty() { 0 } else { n } {
            let kind = pick(rng, trees);
            let spread = |r: &Room, p: [f64; 2]| -0.5 * (r.depth(p) - inset).abs() + 0.2 * at.iter().map(|q| dist(*q, p)).fold(100.0, f64::min) + 2.0 * r.jit(p, 10 + k);
            if let Some(p) = room.best(foot(kind), true, spread) {
                at.push(p);
                out.push((p, 0.0, kind, rng.below(4) as u8));
            }
        }
    };
    let start = out.len();
    match pl.kind {
        K::Crossroads => {
            if city && rng.next_f64() < 0.35 && room.free(c, cross_ft(), false) {
                room.taken.push((c, cross_ft()));
                out.push((c, 0.0, Kind::MarketCross, [0, 1, 3][rng.below(3) as usize]));
            } else if let Some(p) = room.best(foot(Kind::Signpost) + 1.0, true, middle(1)) {
                out.push((p, 0.0, Kind::Signpost, [1, 3][rng.below(2) as usize]));
            }
            let look = lamp_look(&mut rng, false);
            room.lamps(if city { 2 } else { (rng.next_f64() < 0.6) as i64 }, 0.6 * reach, false, look, out);
            // A trough where there's room, a notice board on some (on every one without a trough).
            let trough = room.best(foot(Kind::WaterTrough), true, ring(0.55 * reach, 20));
            if let Some(p) = trough {
                out.push((p, outward(p) + std::f32::consts::FRAC_PI_2, Kind::WaterTrough, rng.below(4) as u8));
            }
            if (trough.is_none() || rng.next_f64() < 0.5)
                && let Some(p) = room.best(foot(Kind::NoticeBoard), true, edge(4.0, 30))
            {
                out.push((p, 0.0, Kind::NoticeBoard, rng.below(4) as u8));
            }
            // At least two things to see: else by the edge, where the streets meet the houses, a
            // signpost (if none yet), a lamp post, a notice board.
            let signed = out[start..].iter().any(|o| matches!(o.2, Kind::Signpost | Kind::MarketCross));
            for (salt, kind) in [(45, Kind::Signpost), (46, Kind::LampPost), (47, Kind::NoticeBoard)] {
                if out.len() - start >= 2 || (kind == Kind::Signpost && signed) {
                    continue;
                }
                if let Some(p) = room.best(foot(kind) + 1.0, false, edge(3.0, salt)) {
                    let v = match kind {
                        Kind::Signpost => [1, 3][rng.below(2) as usize],
                        Kind::LampPost => look,
                        _ => rng.below(4) as u8,
                    };
                    out.push((p, 0.0, kind, v));
                }
            }
            for k in 0..1 + rng.below(2) as i64 {
                cover(&mut room, &mut rng, out, 40 + k);
            }
        }
        K::WellSquare => {
            well(&mut room, &mut rng, out, features);
            let trough = if city { [1, 3][rng.below(2) as usize] } else { [0, 2, 3][rng.below(3) as usize] };
            for k in 0..1 + (rng.next_f64() < 0.5) as i64 {
                if let Some(p) = room.best(foot(Kind::WaterTrough), false, ring(15.0, 10 + k)) {
                    out.push((p, outward(p) + std::f32::consts::FRAC_PI_2, Kind::WaterTrough, trough));
                }
            }
            let look = lamp_look(&mut rng, false);
            room.lamps(if city { 2 } else { (rng.next_f64() < 0.5) as i64 }, 0.65 * reach, false, look, out);
            if rng.next_f64() < 0.4
                && let Some(p) = room.best(foot(Kind::NoticeBoard), true, edge(4.0, 30))
            {
                out.push((p, 0.0, Kind::NoticeBoard, rng.below(4) as u8));
            }
            if rng.next_f64() < if city { 0.15 } else { 0.25 }
                && let Some(p) = room.best(foot(Kind::Stocks), true, edge(6.0, 31))
            {
                out.push((p, 0.0, Kind::Stocks, rng.below(4) as u8));
            }
            cover(&mut room, &mut rng, out, 40);
        }
        K::FountainSquare => {
            let fr = radius_for(&mut rng, l.tier, true);
            if room.free(c, fr + 2.0, false) {
                features.push((c, fr, PlazaFeature::Fountain, rng.range(0.0, std::f64::consts::TAU)));
                room.taken.push((c, fr + 4.0));
            } else {
                well(&mut room, &mut rng, out, features);
            }
            let look = lamp_look(&mut rng, city);
            room.lamps(3 + city as i64, fr + 0.5 * (reach - fr), false, look, out);
            if rng.next_f64() < 0.3
                && let Some(p) = room.best(foot(Kind::NoticeBoard), true, edge(4.0, 30))
            {
                out.push((p, 0.0, Kind::NoticeBoard, rng.below(4) as u8));
            }
        }
        K::Green => {
            // (A village's green has its well at the heart already, and its own tree by it.)
            let village = l.tier < crate::t0::settle::Tier::Town;
            let mid = if village { 1.0 } else { rng.next_f64() };
            if village || (mid < 0.4 && well(&mut room, &mut rng, out, features)) {
            } else if mid < 0.65 && room.free(c, cross_ft(), false) {
                room.taken.push((c, cross_ft() + 2.0));
                out.push((c, 0.0, Kind::MarketCross, [0, 2][rng.below(2) as usize]));
            } else if !trees.is_empty() && room.free(c, 9.0, true) {
                // A great tree in the middle.
                room.taken.push((c, 9.0));
                out.push((c, 0.0, pick(&mut rng, trees), rng.below(4) as u8));
            }
            if !village {
                grove(&mut room, &mut rng, out, ((area(poly).abs() / 3000.0) as i64).clamp(2, 6), 10.0);
            }
            for k in 0..if shrubs.is_empty() { 0 } else { 1 + rng.below(3) as i64 } {
                let kind = pick(&mut rng, shrubs);
                if let Some(p) = room.best(foot(kind), true, edge(4.0, 20 + k)) {
                    out.push((p, rng.range(0.0, std::f64::consts::TAU) as f32, kind, rng.below(4) as u8));
                }
            }
            for k in 0..if plants.is_empty() { 0 } else { 2 + rng.below(3) as i64 } {
                let kind = pick(&mut rng, plants);
                if let Some(p) = room.best(foot(kind), true, |r: &Room, p: [f64; 2]| r.jit(p, 30 + k)) {
                    out.push((p, rng.range(0.0, std::f64::consts::TAU) as f32, kind, rng.below(4) as u8));
                }
            }
            if rng.next_f64() < 0.3
                && let Some(p) = room.best(foot(Kind::Stocks), true, edge(6.0, 40))
            {
                out.push((p, 0.0, Kind::Stocks, rng.below(4) as u8));
            }
        }
        K::TempleClose => {
            // The temple and its churchyard: what stands on the close, roofed and open.
            let on = |s: crate::town::Structure| {
                l.buildings.iter().filter(|b| b.structure == s).map(|b| &b.poly).find(|b| {
                    let (x0, y0, x1, y1) = bounds(b);
                    contains(poly, [0.5 * (x0 + x1), 0.5 * (y0 + y1)])
                })
            };
            let temple = on(crate::town::Structure::Roofed);
            let tc = temple.map_or(c, |t| centroid(t));
            if let Some(t) = temple.filter(|t| t.len() >= 3) {
                // A standing cross before its front: of the hall's sides, the one toward the middle
                // of the town (as the close was laid out).
                let u = sub(t[1], t[0]);
                let u = mul(u, 1.0 / len(u).max(1e-9));
                let to = sub(l.center, tc);
                let front = [u, mul(u, -1.0), [-u[1], u[0]], [u[1], -u[0]]].into_iter().max_by(|a, b| crate::town::geom::dot(*a, to).total_cmp(&crate::town::geom::dot(*b, to))).unwrap_or(u);
                let ext = t.iter().map(|q| crate::town::geom::dot(sub(*q, tc), front)).fold(0.0, f64::max);
                let at = add(tc, mul(front, ext + 2.0 + cross_ft()));
                room.taken.push((at, cross_ft() + 2.0));
                out.push((at, 0.0, Kind::MarketCross, [0, 2][rng.below(2) as usize]));
            }
            if let Some(g) = on(crate::town::Structure::Open).filter(|g| g.len() == 4) {
                // A hedge round the churchyard 3 ft out (a steppe town's stones), with a gap for its gate
                // on the temple's side.
                let gc = centroid(g);
                let mid = |e: usize| lerp(g[e], g[(e + 1) % 4], 0.5);
                let gate = (0..4).min_by(|&a, &b| dist(mid(a), tc).total_cmp(&dist(mid(b), tc))).unwrap_or(0);
                for e in 0..4 {
                    let (a, b) = (g[e], g[(e + 1) % 4]);
                    let steps = (dist(a, b) / 5.0).floor().max(1.0) as usize;
                    for k in 0..=steps {
                        let q = lerp(a, b, k as f64 / steps as f64);
                        if e == gate && dist(q, mid(e)) < 6.0 {
                            continue;
                        }
                        let d = sub(q, gc);
                        let p = add(q, mul(d, 3.0 / len(d).max(1e-9)));
                        // (R5 towns, 114: a steppe town's a ring of stones, no hedge, as its cemetery's.)
                        let edge = if l.culture % 5 == 4 { Kind::RockSmall } else { Kind::Bush };
                        out.push((p, rng.range(0.0, std::f64::consts::TAU) as f32, edge, rng.below(4) as u8));
                    }
                }
                // Headstones in rows square to the churchyard, a path kept from its gate across.
                let (e0, e1) = (sub(g[1], g[0]), sub(g[3], g[0]));
                let (l0, l1) = (len(e0), len(e1));
                let (u0, u1) = (mul(e0, 1.0 / l0.max(1e-9)), mul(e1, 1.0 / l1.max(1e-9)));
                let (gm, way) = (mid(gate), sub(gc, mid(gate)));
                let way = mul(way, 1.0 / len(way).max(1e-9));
                let mut a = 4.5;
                while a <= l0 - 4.5 {
                    let mut b = 4.5;
                    while b <= l1 - 4.5 {
                        let p = add(g[0], add(mul(u0, a), mul(u1, b)));
                        let off = sub(p, gm);
                        let across = (off[0] * way[1] - off[1] * way[0]).abs();
                        if across > 3.5 && room.jit(p, 50) < 0.85 {
                            out.push((p, 0.0, Kind::Headstone, rng.below(4) as u8));
                        }
                        b += 8.0;
                    }
                    a += 5.0;
                }
                room.taken.push((gc, g.iter().map(|q| dist(*q, gc)).fold(0.0, f64::max) + 4.0));
            }
            let perimeter: f64 = (0..poly.len()).map(|e| dist(poly[e], poly[(e + 1) % poly.len()])).sum();
            grove(&mut room, &mut rng, out, ((perimeter / 50.0) as i64).clamp(3, 8), 8.0);
        }
        _ => {}
    }
    // Every square has its focus, however little room it leaves: a signpost at a crossroads, a
    // well at a well or fountain square, a tree or a well on a green.
    if out.len() == start && !(pl.kind == K::Green && l.tier < crate::t0::settle::Tier::Town) {
        let kind = match pl.kind {
            K::Crossroads => Kind::Signpost,
            K::Green if !trees.is_empty() => trees[0],
            _ => Kind::Well,
        };
        let p = room.best(foot(kind), false, middle(90)).unwrap_or(c);
        out.push((p, 0.0, kind, rng.below(4) as u8));
    }
}

/// A stall's half width (along its front) and half depth (ft), as `marketStall` draws it.
const STALL_HW: f64 = 4.7;
const STALL_HD: f64 = 3.5;
/// Stalls side by side: one every this many ft.
const STALL_PITCH: f64 = 10.0;
/// The round about the square's middle (its well or fountain) stalls keep clear of (ft).
const CENTRE_CLEAR: f64 = 24.0;

/// A market's stalls, carts and stock on its square (world ft). Each town keeps one way of setting
/// out its markets, drawn from its index (`town`): short double rows with aisles (`market_rows`),
/// a ring round the square's edge (`market_ring`) or loose clusters (`market_clusters`). A pure
/// function of the plaza, so every chunk lays out the same market. Stalls keep clear of the
/// monuments and the features (`keep`: centre and radius) and of the streets and roads (`lanes`:
/// segment and half width) where they enter or cross the square.
#[allow(clippy::too_many_arguments)]
pub(super) fn market_stalls(poly: &[[f64; 2]], monuments: &[Vec<[f64; 2]>], keep: &[([f64; 2], f64)], lanes: &[([f64; 2], [f64; 2], f64)], mk: Market, seed: u64, town: u32, out: &mut Vec<([f64; 2], f32, Kind)>) {
    let Some(s) = Stalls::new(poly, monuments, keep, lanes, mk, seed) else {
        return;
    };
    match hash2(seed ^ 0x51a7, town as i64, 0) % 3 {
        0 => market_rows(&s, out),
        1 => market_ring(&s, out),
        _ => market_clusters(&s, out),
    }
}

/// What the cheap market layouts share: the square, its frame (`eu` along its long axis), the
/// part round the well the market keeps to (`u0..u1`, `v0..v1` in that frame), what stalls keep
/// clear of, and the noise (pure in the plaza and an index).
struct Stalls<'a> {
    poly: &'a [[f64; 2]],
    c: [f64; 2],
    eu: [f64; 2],
    ev: [f64; 2],
    u0: f64,
    u1: f64,
    v0: f64,
    v1: f64,
    stands: Vec<([f64; 2], f64)>,
    lanes: Vec<([f64; 2], [f64; 2], f64)>,
    mk: Market,
    seed: u64,
}

impl<'a> Stalls<'a> {
    fn new(poly: &'a [[f64; 2]], monuments: &[Vec<[f64; 2]>], keep: &[([f64; 2], f64)], lanes: &[([f64; 2], [f64; 2], f64)], mk: Market, seed: u64) -> Option<Stalls<'a>> {
        use crate::town::geom::{centroid, dist, dot, main_axis, sub};
        let c = centroid(poly);
        let seed = hash2(seed ^ 0x3a2d, crate::core::round(c[0]) as i64, crate::core::round(c[1]) as i64);
        let eu = main_axis(poly);
        let ev = [-eu[1], eu[0]];
        let (mut u0, mut u1, mut v0, mut v1) = (f64::MAX, f64::MIN, f64::MAX, f64::MIN);
        for q in poly {
            let d = sub(*q, c);
            let (u, v) = (dot(d, eu), dot(d, ev));
            (u0, u1, v0, v1) = (u0.min(u), u1.max(u), v0.min(v), v1.max(v));
        }
        let h = |salt: i64| unit(hash3(seed, 0, 0, salt));
        let (hu, hv) = (mk.hu.0 + (mk.hu.1 - mk.hu.0) * h(1), mk.hv.0 + (mk.hv.1 - mk.hv.0) * h(2));
        (u0, u1, v0, v1) = (u0.max(-hu), u1.min(hu), v0.max(-hv), v1.min(hv));
        if u1 - u0 < 40.0 || v1 - v0 < 30.0 {
            return None;
        }
        let mut stands: Vec<([f64; 2], f64)> = monuments.iter().map(|m| (centroid(m), m.iter().map(|q| dist(*q, centroid(m))).fold(0.0, f64::max))).collect();
        stands.extend_from_slice(keep);
        let b = bounds(poly);
        let lanes = lanes.iter().copied().filter(|&(a, e, w)| a[0].max(e[0]) >= b.0 - w - 10.0 && a[0].min(e[0]) <= b.2 + w + 10.0 && a[1].max(e[1]) >= b.1 - w - 10.0 && a[1].min(e[1]) <= b.3 + w + 10.0).collect();
        Some(Stalls { poly, c, eu, ev, u0, u1, v0, v1, stands, lanes, mk, seed })
    }

    /// The point `u` ft along the square's long axis and `v` across it from the middle.
    fn at(&self, u: f64, v: f64) -> [f64; 2] {
        [self.c[0] + self.eu[0] * u + self.ev[0] * v, self.c[1] + self.eu[1] * u + self.ev[1] * v]
    }

    /// Noise (0–1) by index.
    fn h(&self, a: i64, b: i64, salt: i64) -> f64 {
        unit(hash3(self.seed, a, b, salt))
    }

    /// Whether a thing `r` ft round fits at `p`: on the square, `centre` ft (and its size) off the
    /// middle, a 5-ft walk round the monuments and features, off the streets and roads.
    fn free(&self, p: [f64; 2], r: f64, centre: f64) -> bool {
        use crate::town::geom::{contains, dist, outline_dist, seg_dist};
        dist(p, self.c) >= centre + r
            && contains(self.poly, p)
            && outline_dist(self.poly, p) >= r + 1.0
            && self.stands.iter().all(|&(q, sr)| dist(p, q) >= sr + r + 5.0)
            && self.lanes.iter().all(|&(a, b, w)| seg_dist(p, a, b) >= w + r + 1.0)
    }

    /// A stall at `p` facing `front` (a unit vector) if it fits; whether it went in.
    fn stall(&self, p: [f64; 2], front: [f64; 2], salt: (i64, i64), centre: f64, out: &mut Vec<([f64; 2], f32, Kind)>) -> bool {
        if !self.free(p, STALL_HW + 1.2, centre) {
            return false;
        }
        // Sprites face south (+y) unturned.
        let rot = libm::atan2(front[1], front[0]) - std::f64::consts::FRAC_PI_2 + 0.12 * (self.h(salt.0, salt.1, 91) - 0.5);
        out.push((p, rot as f32, Kind::MarketStall));
        true
    }

    /// A cart along `dir`, or a stack of two or three crates and barrels, at `p` if it fits.
    fn stock(&self, p: [f64; 2], dir: [f64; 2], cart: bool, salt: (i64, i64), centre: f64, out: &mut Vec<([f64; 2], f32, Kind)>) {
        if cart {
            if self.free(p, 6.5, centre) {
                out.push((p, (libm::atan2(dir[1], dir[0]) - std::f64::consts::FRAC_PI_2) as f32, Kind::Cart));
            }
            return;
        }
        if !self.free(p, 4.0, centre) {
            return;
        }
        for k in 0..2 + (self.h(salt.0, salt.1, 92) < 0.5) as i64 {
            let (a, b) = (self.h(salt.0, salt.1, 93 + 3 * k), self.h(salt.0, salt.1, 94 + 3 * k));
            let q = [p[0] + (a - 0.5) * 5.0, p[1] + (b - 0.5) * 5.0];
            let kind = if self.h(salt.0, salt.1, 95 + 3 * k) < 0.5 { Kind::Crate } else { Kind::Barrel };
            out.push((q, (a * std::f64::consts::TAU) as f32, kind));
        }
    }
}

/// Market layout 1: short double rows back to back along the square's long axis (stalls facing
/// out onto the aisles, 10 to 14 ft wide), runs of four to seven with walks between, a wide cross
/// aisle and a long one meeting at the well, which keeps its round clear. Now and then a run is
/// left out, a stall missing, a cart or a stack of crates and barrels at a run's end. O(stalls).
fn market_rows(s: &Stalls, out: &mut Vec<([f64; 2], f32, Kind)>) {
    use crate::town::geom::mul;
    // A double row's depth, back to back with its goods out front (16 ft).
    let deep = 2.0 * (2.0 * STALL_HD + 0.2) + 1.6;
    for k in crate::core::floor(s.v0 / 28.0 - 0.5) as i64..=crate::core::ceil(s.v1 / 28.0) as i64 {
        // Rows 26 to 30 ft apart (aisles of 10 to 14 ft), none on the middle line (the long aisle).
        let v = (k as f64 + 0.5) * 28.0 + 2.0 * (s.h(k, 0, 1) - 0.5);
        if v - deep / 2.0 < s.v0 || v + deep / 2.0 > s.v1 {
            continue;
        }
        // The cross aisle, 16 to 20 ft wide, a little off the middle row by row.
        let cross = 8.0 + 2.0 * s.h(k, 0, 2);
        let shift = 6.0 * (s.h(k, 0, 3) - 0.5);
        for (side, dir) in [(0i64, 1.0f64), (1, -1.0)] {
            let reach = if dir > 0.0 { s.u1 - shift } else { shift - s.u0 };
            let mut u = cross;
            for run in 0..64i64 {
                let id = (k, side * 64 + run);
                let n = 4 + (s.h(id.0, id.1, 4) * 4.0) as i64;
                // The run fits as far as the market reaches (a stall or two short at its end).
                let n = n.min(((reach - u) / STALL_PITCH) as i64);
                if n < 2 {
                    break;
                }
                let gone = s.h(id.0, id.1, 5) < 0.2 + 1.4 * s.mk.open;
                if !gone {
                    for i in 0..n {
                        let uc = shift + dir * (u + (i as f64 + 0.5) * STALL_PITCH);
                        for (f, sign) in [(0i64, 1.0f64), (1, -1.0)] {
                            if s.h(id.0, id.1 * 16 + i, 6 + f) >= (0.9 - s.mk.drop) * 9.2 / s.mk.spacing {
                                continue;
                            }
                            s.stall(s.at(uc, v + sign * (STALL_HD + 0.2)), mul(s.ev, sign), (id.1 * 16 + i, k * 2 + f), CENTRE_CLEAR, out);
                        }
                    }
                }
                u += n as f64 * STALL_PITCH;
                // At the run's end: a cart (with room past it) or some stock, now and then.
                let end = s.h(id.0, id.1, 7);
                let gap = 8.0 + 7.0 * s.h(id.0, id.1, 8);
                if !gone && end < 0.12 {
                    s.stock(s.at(shift + dir * (u + 8.0), v), s.eu, true, id, CENTRE_CLEAR, out);
                    u += 16.0 + gap;
                } else if !gone && end < 0.4 {
                    s.stock(s.at(shift + dir * (u + 3.0), v), s.eu, false, id, CENTRE_CLEAR, out);
                    u += 6.0 + gap;
                } else {
                    u += gap;
                }
            }
        }
    }
}

/// Market layout 2: stalls line the square's edge (kept to the part round the well), backs to the
/// houses with a lane left in front of their doors, awnings toward the middle; runs of three to
/// six with a way through between, none across a street's mouth. The middle stays open but for a
/// few carts and the well. O(stalls + the outline's corners).
fn market_ring(s: &Stalls, out: &mut Vec<([f64; 2], f32, Kind)>) {
    use crate::town::geom::{add, area, clip_plain, dist, dot, mul, outline_dist, sub};
    let half = [(s.eu, s.u1), (mul(s.eu, -1.0), -s.u0), (s.ev, s.v1), (mul(s.ev, -1.0), -s.v0)];
    let mut path = s.poly.to_vec();
    for (n, h) in half {
        path = clip_plain(&path, n, dot(s.c, n) + h);
        if path.len() < 3 {
            return;
        }
    }
    let ccw = area(&path) > 0.0;
    let m = path.len();
    let seg: Vec<f64> = (0..m).map(|e| dist(path[e], path[(e + 1) % m])).collect();
    let total: f64 = seg.iter().sum();
    let count = (total / STALL_PITCH) as i64;
    // A lane of 7 ft behind the stalls, by the doors.
    let inset = 7.0 + STALL_HD;
    let (mut e, mut acc) = (0usize, 0.0);
    let mut placed: Vec<[f64; 2]> = Vec::new();
    let (mut run, mut left) = (0i64, 0i64);
    let mut gone = false;
    for k in 0..count {
        let want = (k as f64 + 0.5) * total / count as f64;
        while e < m - 1 && acc + seg[e] < want {
            acc += seg[e];
            e += 1;
        }
        // Runs of three to six, a slot (or two) left out between for a way through.
        if left == 0 {
            run += 1;
            left = 3 + (s.h(run, 0, 1) * 4.0) as i64 + 1 + (s.h(run, 0, 2) < 0.3) as i64;
            gone = s.h(run, 0, 3) < s.mk.open;
        }
        left -= 1;
        if left < 1 + (s.h(run, 0, 2) < 0.3) as i64 || gone || s.h(k, 0, 4) < s.mk.drop {
            continue;
        }
        let (a, b) = (path[e], path[(e + 1) % m]);
        let t = mul(sub(b, a), 1.0 / seg[e].max(1e-9));
        let inward = if ccw { [-t[1], t[0]] } else { [t[1], -t[0]] };
        let p = add(add(a, mul(t, want - acc)), mul(inward, inset));
        // Clear of the ring's other sides (a corner) and of the stall before.
        if outline_dist(&path, p) < inset - 0.5 || placed.iter().rev().take(3).chain(placed.iter().take(3)).any(|q| dist(*q, p) < 2.0 * STALL_HW + 0.5) {
            continue;
        }
        if s.stall(p, inward, (k, 1), 0.0, out) {
            placed.push(p);
        }
    }
    // A few carts in the open middle, a good way off the stalls and the well.
    let (ru, rv) = ((s.u1 - s.u0) / 2.0, (s.v1 - s.v0) / 2.0);
    let (mu, mv) = ((s.u0 + s.u1) / 2.0, (s.v0 + s.v1) / 2.0);
    for k in 0..2 + (s.h(0, 1, 5) * 3.0) as i64 {
        let ang = std::f64::consts::TAU * (k as f64 + s.h(k, 1, 6)) / 4.0;
        let r = 0.35 + 0.2 * s.h(k, 1, 7);
        let p = s.at(mu + ru * r * libm::cos(ang), mv + rv * r * libm::sin(ang));
        if outline_dist(&path, p) > inset + 14.0 {
            let a = s.h(k, 1, 8) * std::f64::consts::TAU;
            s.stock(p, [libm::cos(a), libm::sin(a)], s.h(k, 1, 9) < 0.7, (k, 2), CENTRE_CLEAR, out);
        }
    }
}

/// Market layout 3: loose knots of three to five stalls (a short row, an L or a U round a little
/// court) on a jittered 52-ft lattice, some lattice cells left empty; stock behind each knot, a
/// cart beside some. Most of the square stays open. O(stalls).
fn market_clusters(s: &Stalls, out: &mut Vec<([f64; 2], f32, Kind)>) {
    use crate::town::geom::{add, mul};
    let pitch = 52.0;
    // (No knot reaches more than 23 ft from its point, and the points stay 46 ft apart.)
    let empty = |i: i64, j: i64| s.h(i, j, 3) < 0.12 + 0.6 * s.mk.open;
    for j in crate::core::floor(s.v0 / pitch) as i64..=crate::core::floor(s.v1 / pitch) as i64 {
        for i in crate::core::floor(s.u0 / pitch) as i64..=crate::core::floor(s.u1 / pitch) as i64 {
            let (u, v) = ((i as f64 + 0.5) * pitch + 6.0 * (s.h(i, j, 1) - 0.5), (j as f64 + 0.5) * pitch + 6.0 * (s.h(i, j, 2) - 0.5));
            if u < s.u0 - 5.0 || u > s.u1 + 5.0 || v < s.v0 - 5.0 || v > s.v1 + 5.0 || empty(i, j) {
                continue;
            }
            // The knot's frame: square to the square, a quarter turn or more, a little askew.
            let q = (s.h(i, j, 4) * 4.0) as i64;
            let tilt = 0.3 * (s.h(i, j, 5) - 0.5) + std::f64::consts::FRAC_PI_2 * q as f64;
            let (cs, sn) = (libm::cos(tilt), libm::sin(tilt));
            let a = [s.eu[0] * cs - s.eu[1] * sn, s.eu[0] * sn + s.eu[1] * cs];
            let b = [-a[1], a[0]];
            let o = s.at(u, v);
            let pt = |x: f64, y: f64| add(o, add(mul(a, x), mul(b, y)));
            // Stalls (along a, across b, front) and where the stock goes.
            let side = STALL_HW + STALL_HD + 0.6;
            let mut slots: Vec<([f64; 2], [f64; 2])> = Vec::new();
            let shape = s.h(i, j, 6);
            let back = if shape < 0.35 {
                // A short row, three or four.
                let n = 3 + (s.h(i, j, 7) < 0.5) as i64;
                for k in 0..n {
                    slots.push((pt((k as f64 - (n - 1) as f64 / 2.0) * STALL_PITCH, 0.0), b));
                }
                pt(0.0, -8.0)
            } else if shape < 0.7 {
                // An L, two or three along, two down its side, facing out.
                let n = 2 + (s.h(i, j, 7) < 0.5) as i64;
                for k in 0..n {
                    slots.push((pt((k as f64 - (n - 1) as f64 / 2.0) * STALL_PITCH, 0.0), b));
                }
                for k in 0..2 {
                    slots.push((pt(-side - (n - 1) as f64 * STALL_PITCH / 2.0, -1.2 - k as f64 * STALL_PITCH), mul(a, -1.0)));
                }
                pt(6.0, -9.0)
            } else {
                // A U round a little court open at the front: two or three at the back, one each side.
                let n = 2 + (s.h(i, j, 7) < 0.4) as i64;
                let w = n as f64 * STALL_PITCH / 2.0;
                for k in 0..n {
                    slots.push((pt((k as f64 - (n - 1) as f64 / 2.0) * STALL_PITCH, 0.0), b));
                }
                slots.push((pt(w - STALL_HW + side, 6.0), mul(a, -1.0)));
                slots.push((pt(-w + STALL_HW - side, 6.0), a));
                pt(0.0, -8.0)
            };
            let mut any = false;
            for (k, &(p, f)) in slots.iter().enumerate() {
                if s.h(i * 8 + k as i64, j, 8) >= s.mk.drop {
                    any |= s.stall(p, f, (i * 8 + k as i64, j), CENTRE_CLEAR, out);
                }
            }
            if any {
                s.stock(back, a, false, (i, j * 4), CENTRE_CLEAR, out);
                // A cart half way to the next cell along, when that is left empty.
                if s.h(i, j, 9) < 0.5 && empty(i + 1, j) {
                    s.stock(s.at(u + pitch / 2.0, v), s.eu, true, (i, j * 4 + 1), CENTRE_CLEAR, out);
                }
            }
        }
    }
}

/// Round raised features on a town square, on open paving: fountains, planters with a tree,
/// market crosses and speakers' daises, clear of the well, monuments, the market's stalls, the
/// square's edge, its streets and roads (`lanes`: segment and half width) and each other. A pure
/// function of the plaza (world ft).
///
/// A town scatters them (about one per 7,000 sq ft, up to six). A city lays them out sparingly in
/// a pattern round the well, square to the plaza's long axis (`patterned`): a pair of fountains on
/// the axis, four trees round the well, or fountains on the long axis and crosses (or daises) on
/// the short one. Every symmetric group goes in whole or not at all. Open paving must still span
/// two tiers in every 32-square window (`enforce`), so where some part of the square is more than
/// 70 ft from a raised feature, more trees go in, mirrored across both axes. A civic square
/// (`civic`) has no pattern, its market cross for a landmark: its trees go by its edges.
#[allow(clippy::too_many_arguments)]
pub(super) fn plaza_features(
    poly: &[[f64; 2]],
    monuments: &[Vec<[f64; 2]>],
    stalls: &[([f64; 2], f32, Kind)],
    lanes: &[([f64; 2], [f64; 2], f64)],
    seed: u64,
    patterned: bool,
    civic: bool,
    tier: crate::t0::settle::Tier,
    out: &mut Vec<([f64; 2], f64, PlazaFeature, f64)>,
) {
    use crate::town::geom::{add, area, centroid, contains, dist, dot, main_axis, mul, seg_dist, sub};
    use std::f64::consts::TAU;
    let c = centroid(poly);
    let mut rng = Pcg32::new(hash2(seed ^ 0xf0a7, crate::core::round(c[0]) as i64, crate::core::round(c[1]) as i64), 13);
    let first = out.len();
    // (All must hold: most candidates fail at the rim, the lanes cost most.)
    let rim: [[f64; 2]; 12] = std::array::from_fn(|k| {
        let t = TAU * k as f64 / 12.0;
        [libm::cos(t), libm::sin(t)]
    });
    let fits = |out: &[([f64; 2], f64, PlazaFeature, f64)], p: [f64; 2], r: f64| {
        rim.iter().all(|u| contains(poly, add(p, [(r + 6.0) * u[0], (r + 6.0) * u[1]])))
            && dist(p, c) > r + 22.0
            && out[first..].iter().all(|f| dist(p, f.0) > r + f.1 + 14.0)
            && stalls.iter().all(|s| dist(p, s.0) > r + 10.0)
            && monuments.iter().all(|m| {
                let mc = centroid(m);
                dist(p, mc) > r + 8.0 + m.iter().map(|q| dist(*q, mc)).fold(0.0, f64::max)
            })
            && lanes.iter().all(|&(a, b, w)| seg_dist(p, a, b) > r + w + 4.0)
    };
    if !patterned {
        let want = ((area(poly).abs() / 7000.0) as usize).min(6);
        let (x0, y0, x1, y1) = poly.iter().fold((f64::MAX, f64::MAX, f64::MIN, f64::MIN), |a, p| (a.0.min(p[0]), a.1.min(p[1]), a.2.max(p[0]), a.3.max(p[1])));
        let mut placed = 0;
        for _ in 0..60 {
            if placed >= want {
                break;
            }
            let p = [rng.range(x0, x1), rng.range(y0, y1)];
            let roll = rng.next_f64();
            let (kind, r) = if roll < 0.35 {
                (PlazaFeature::Fountain, radius_for(&mut rng, tier, true))
            } else if roll < 0.65 {
                (PlazaFeature::Planter, radius_in(&mut rng, tier, PlazaFeature::Planter))
            } else if roll < 0.85 {
                (PlazaFeature::Cross, radius_in(&mut rng, tier, PlazaFeature::Cross))
            } else {
                (PlazaFeature::Dais, radius_for(&mut rng, tier, false))
            };
            let ang = rng.range(0.0, TAU);
            if fits(&out[..], p, r) {
                out.push((p, r, kind, ang));
                placed += 1;
            }
        }
        return;
    }
    // Patterned: a point `u` along the plaza's long axis from the well and `v` across it.
    let eu = main_axis(poly);
    let ev = [-eu[1], eu[0]];
    let at = |u: f64, v: f64| add(c, add(mul(eu, u), mul(ev, v)));
    // A symmetric group, whole or not at all; each faces the well (a dais's steps come down
    // toward it).
    let whole = |out: &mut Vec<([f64; 2], f64, PlazaFeature, f64)>, pts: &[[f64; 2]], r: f64, kind: PlazaFeature| {
        let start = out.len();
        for &p in pts {
            if !fits(&out[..], p, r) {
                out.truncate(start);
                return false;
            }
            out.push((p, r, kind, libm::atan2(c[1] - p[1], c[0] - p[0])));
        }
        true
    };
    // How far the square reaches along each axis from the well.
    let (mut ru, mut rv) = (0.0f64, 0.0f64);
    for q in poly {
        let d = sub(*q, c);
        (ru, rv) = (ru.max(dot(d, eu).abs()), rv.max(dot(d, ev).abs()));
    }
    // Distances to try, nearest a preferred fraction of the reach first.
    let around = |reach: f64, frac: f64| {
        let mut ds: Vec<f64> = (0..).map(|k| 30.0 + 6.0 * k as f64).take_while(|&d| d < reach).collect();
        ds.sort_by(|a, b| (a - reach * frac).abs().total_cmp(&(b - reach * frac).abs()));
        ds
    };
    let (r_tree, r_fountain, r_cross, r_dais) = (radius_in(&mut rng, tier, PlazaFeature::Planter), radius_for(&mut rng, tier, true), radius_in(&mut rng, tier, PlazaFeature::Cross), radius_for(&mut rng, tier, false));
    let minor = if rng.next_f64() < 0.6 { (PlazaFeature::Cross, r_cross) } else { (PlazaFeature::Dais, r_dais) };
    let style = rng.below(3);
    // (A civic square has its cross for a landmark (`main_cross`) and trees by its edges, no more.)
    for attempt in (0..3).filter(|_| !civic) {
        match (style + attempt) % 3 {
            // A fountain either side of the well on the long axis.
            0 => {
                for u in around(ru, 0.4) {
                    if whole(out, &[at(u, 0.0), at(-u, 0.0)], r_fountain, PlazaFeature::Fountain) {
                        break;
                    }
                }
            }
            // Four trees round the well, square to the axes.
            1 => {
                for d in around(ru.min(rv), 0.35) {
                    if whole(out, &[at(d, d), at(-d, d), at(d, -d), at(-d, -d)], r_tree, PlazaFeature::Planter) {
                        break;
                    }
                }
            }
            // Fountains on the long axis, crosses or daises on the short one.
            _ => {
                for u in around(ru, 0.45) {
                    if whole(out, &[at(u, 0.0), at(-u, 0.0)], r_fountain, PlazaFeature::Fountain) {
                        for v in around(rv, 0.45) {
                            if whole(out, &[at(0.0, v), at(0.0, -v)], minor.1, minor.0) {
                                break;
                            }
                        }
                        break;
                    }
                }
            }
        }
        if out.len() > first {
            break;
        }
    }
    // Reach: no point of the square farther than 70 ft (along the map's axes, as the battlemap's
    // windows run) from a raised feature. The worst-served spot gets a mirrored group of trees
    // nearby; a spot nothing fits near is left to `enforce`.
    let (x0, y0, x1, y1) = poly.iter().fold((f64::MAX, f64::MAX, f64::MIN, f64::MIN), |a, p| (a.0.min(p[0]), a.1.min(p[1]), a.2.max(p[0]), a.3.max(p[1])));
    let mut samples: Vec<[f64; 2]> = Vec::new();
    let mut y = y0 + 5.0;
    while y < y1 {
        let mut x = x0 + 5.0;
        while x < x1 {
            if contains(poly, [x, y]) {
                samples.push([x, y]);
            }
            x += 10.0;
        }
        y += 10.0;
    }
    let reach = |out: &[([f64; 2], f64, PlazaFeature, f64)], p: [f64; 2]| out[first..].iter().map(|f| (f.0[0] - p[0]).abs().max((f.0[1] - p[1]).abs())).fold(f64::MAX, f64::min);
    let mut given_up: Vec<[f64; 2]> = Vec::new();
    let m = poly.len();
    let by_edge = |p: [f64; 2]| (0..m).map(|e| seg_dist(p, poly[e], poly[(e + 1) % m])).fold(f64::MAX, f64::min) <= r_tree + 14.0;
    for _ in 0..16 {
        let worst = samples
            .iter()
            .filter(|&&s| given_up.iter().all(|g| dist(*g, s) > 40.0))
            .map(|&s| (reach(&out[..], s), s))
            .filter(|&(d, _)| d > 70.0)
            .max_by(|a, b| a.0.total_cmp(&b.0));
        let Some((_, s)) = worst else { break };
        let mut spots: Vec<[f64; 2]> = (0..81).map(|q| [s[0] + ((q % 9) as f64 - 4.0) * 8.0, s[1] + ((q / 9) as f64 - 4.0) * 8.0]).filter(|&p| !civic || by_edge(p)).collect();
        spots.sort_by(|a, b| dist(*a, s).total_cmp(&dist(*b, s)));
        let placed = spots.into_iter().any(|p| {
            let d = sub(p, c);
            let (u, v) = (dot(d, eu), dot(d, ev));
            let near = r_tree + 7.0;
            let pts: Vec<[f64; 2]> = match (u.abs() < near, v.abs() < near) {
                (true, true) => return false,
                (true, false) => vec![at(0.0, v), at(0.0, -v)],
                (false, true) => vec![at(u, 0.0), at(-u, 0.0)],
                _ => vec![at(u, v), at(-u, v), at(u, -v), at(-u, -v)],
            };
            whole(out, &pts, r_tree, PlazaFeature::Planter)
        });
        if !placed {
            given_up.push(s);
        }
    }
}
