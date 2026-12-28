//! (0.68 cities) The pit a quarry city's stone came out of (`Signature::Quarry`): four faces down to a floor, each a
//! rough six-sided cut inside the last, with a ledge between them, and a cart ramp down each face on the next side
//! round from the one before. Like the knolls, a closed-form change to the ground added to a tile last and taken off its
//! parent first; a function of the generated settlements alone.

use super::signature::Signature;
use crate::World;
use crate::core::noise::{Gradient, smoothstep};
use crate::core::rng;
use crate::core::tile::FINEST_SPACING_FT;
use crate::t0::{T0, radii};

type P = [f64; 2];

/// Its sides, and its faces from the rim to the floor.
pub const SIDES: usize = 6;
pub const FACES: usize = 4;
/// A face's height and its run (ft): sheer rock.
pub const FACE_FT: f64 = 10.0;
const FACE_RUN: f64 = 4.0;
/// Its depth (ft).
pub const DEPTH_FT: f64 = FACES as f64 * FACE_FT;
/// How far the rim's sides are from its middle, least and most (ft).
const RIM: (f64, f64) = (120.0, 134.0);
/// From one face to the next: a ledge and the face over it, least and most, and at least where a ramp comes down on it (ft).
const LEDGE: (f64, f64) = (18.0, 26.0);
const RAMP_LEDGE: f64 = 30.0;
/// A ramp's width, the longest it is, and the landing at its head (ft).
const RAMP_FT: f64 = 11.0;
const RAMP_LONG: f64 = 52.0;
const LANDING: f64 = 9.0;
/// Out to where the patch round it is drawn: past its corners and the yard along its rim (ft).
pub const REACH_FT: f64 = 172.0;
/// How far its faces' lines wander (ft), and over what length.
const WAVER_FT: f64 = 2.5;
const WAVER_SPAN_FT: f64 = 34.0;
/// How far from the city's middle it lies (of its radius), and the least (ft).
const OUT: [f64; 3] = [0.38, 0.43, 0.48];
const LEAST_OUT_FT: f64 = 470.0;
/// Clear of a river's bank (ft); its floor this far over the sea; the most the ground may rise and fall across it (ft).
const RIVER_CLEAR_FT: f64 = 130.0;
const OVER_SEA_FT: f64 = 12.0;
const LEVEL_FT: f64 = 22.0;

/// A cart ramp down a face: along the foot of side `side` of face `face`, from `from` to `to` ft along it from the middle
/// of the side (counterclockwise is up; `to` below `from` where it goes down the other way).
#[derive(Clone, Copy, Debug)]
pub struct Ramp {
    pub face: usize,
    pub side: usize,
    pub from: f64,
    pub to: f64,
}

#[derive(Clone, Debug)]
pub struct Quarry {
    /// Its city's place in `T0::settlements`.
    pub town: usize,
    pub at: P,
    /// Each side's way out from the middle (a unit).
    pub out: [P; SIDES],
    /// How far out each side of each face's top edge is from the middle (ft): the rim first.
    pub edge: [[f64; SIDES]; FACES],
    pub ramps: [Ramp; FACES],
    seed: u64,
}

impl Quarry {
    pub fn meets(&self, r: [f64; 4], s: f64) -> bool {
        let e = REACH_FT + 3.0 * s;
        self.at[0] + e >= r[0] && self.at[0] - e <= r[2] && self.at[1] + e >= r[1] && self.at[1] - e <= r[3]
    }

    /// How deep the ground at (x, y) is cut, as the finest terrain has it (ft).
    pub fn depth(&self, x: f64, y: f64) -> f64 {
        let d = [x - self.at[0], y - self.at[1]];
        if d[0] * d[0] + d[1] * d[1] > REACH_FT * REACH_FT {
            return 0.0;
        }
        Dug::new(self, FINEST_SPACING_FT).map_or(0.0, |mut d| -d.at(x, y))
    }

    /// How far (x, y) is inside the top edge of face `k` (ft; below 0 outside it), and by which side it is nearest.
    pub fn inside(&self, k: usize, p: P) -> (f64, usize) {
        let d = [p[0] - self.at[0], p[1] - self.at[1]];
        (0..SIDES).map(|i| (self.edge[k][i] - d[0] * self.out[i][0] - d[1] * self.out[i][1], i)).fold((f64::MAX, 0), |m, v| if v.0 < m.0 { v } else { m })
    }

    /// The top edge of face `k`, its corners counterclockwise: corner `i` between sides `i` and `i + 1` (ft).
    pub fn ring(&self, k: usize) -> [P; SIDES] {
        std::array::from_fn(|i| {
            let j = (i + 1) % SIDES;
            let (a, b, u, v) = (self.edge[k][i], self.edge[k][j], self.out[i], self.out[j]);
            let det = u[0] * v[1] - u[1] * v[0];
            [self.at[0] + (a * v[1] - b * u[1]) / det, self.at[1] + (b * u[0] - a * v[0]) / det]
        })
    }

    /// Along side `i` (counterclockwise), from the foot of its normal.
    fn along(&self, i: usize) -> P {
        [-self.out[i][1], self.out[i][0]]
    }

    /// A ramp's middle line, from its head to its foot (ft).
    pub fn ramp_line(&self, r: &Ramp) -> [P; 2] {
        let (u, t) = (self.out[r.side], self.along(r.side));
        let off = self.edge[r.face][r.side] - FACE_RUN - 0.5 * RAMP_FT;
        [r.from, r.to].map(|s| [self.at[0] + off * u[0] + s * t[0], self.at[1] + off * u[1] + s * t[1]])
    }

    /// The tunnels' mouths: at the foot of the deepest face, on the side across from its ramp, and at the foot of the
    /// second, on the side across from both the ramps by it; each with the way in (a unit).
    pub fn mouths(&self) -> [(P, P); 2] {
        let at = |k: usize, side: usize| {
            let u = self.out[side];
            let e = self.edge[k][side] - FACE_RUN - 3.5;
            ([self.at[0] + e * u[0], self.at[1] + e * u[1]], u)
        };
        let across = |k: usize| (self.ramps[k].side + SIDES / 2) % SIDES;
        [at(FACES - 1, across(FACES - 1)), at(1, across(1))]
    }
}

/// A quarry made ready to be read at one level.
pub struct Dug<'a> {
    q: &'a Quarry,
    share: f64,
    s: f64,
    waver: Gradient,
}

impl<'a> Dug<'a> {
    /// At samples `s` ft apart; None where it is too small to show.
    pub fn new(q: &'a Quarry, s: f64) -> Option<Dug<'a>> {
        let share = smoothstep(2.0, 5.0, 2.0 * RIM.0 / s);
        (share > 0.0).then(|| Dug { q, share, s, waver: Gradient::new(q.seed) })
    }

    pub fn at(&mut self, x: f64, y: f64) -> f64 {
        let q = self.q;
        let d = [x - q.at[0], y - q.at[1]];
        if d[0] * d[0] + d[1] * d[1] > (REACH_FT + 3.0 * self.s) * (REACH_FT + 3.0 * self.s) {
            return 0.0;
        }
        let run = FACE_RUN.max(1.5 * self.s);
        let waver = WAVER_FT * self.waver.at(x / WAVER_SPAN_FT, y / WAVER_SPAN_FT);
        let mut deep = 0.0;
        for k in 0..FACES {
            let (within, _) = q.inside(k, [x, y]);
            if within + WAVER_FT <= 0.0 {
                break;
            }
            // (Never out past its own edge, so the yard along the rim stays whole.)
            let within = within + waver.min(0.0);
            let mut cut = (within / run).clamp(0.0, 1.0);
            let r = q.ramps[k];
            let (u, t) = (q.out[r.side], q.along(r.side));
            // How far in from its face's edge, and how far down along it.
            let v = q.edge[k][r.side] - d[0] * u[0] - d[1] * u[1];
            let long = crate::core::fabs(r.to - r.from);
            let a = (d[0] * t[0] + d[1] * t[1] - r.from) * if r.to > r.from { 1.0 } else { -1.0 };
            if v < FACE_RUN + RAMP_FT + run && a > -run && a < long {
                let down = if a < 0.0 { -a / run } else { ((a - LANDING) / (long - LANDING)).clamp(0.0, 1.0) };
                let off = ((v - FACE_RUN - RAMP_FT) / run).clamp(0.0, 1.0);
                cut = cut.min(down + (1.0 - down) * off);
            }
            deep += FACE_FT * cut;
        }
        -self.share * deep
    }
}

/// The quarry cities' pits.
pub fn all<'a>(world: &World, t0: &'a T0) -> &'a [Quarry] {
    t0.bluffs.quarries(|| super::signature::all(world, t0).iter().enumerate().filter(|(_, s)| **s == Some(Signature::Quarry)).filter_map(|(k, _)| place(world, t0, k)).collect())
}

/// Settlement `k`'s pit, if it has one.
pub fn of_town<'a>(world: &World, t0: &'a T0, k: usize) -> Option<&'a Quarry> {
    all(world, t0).iter().find(|n| n.town == k)
}

/// Where settlement `k`'s would lie: on the most level ground part way out from its middle, off the water and the
/// rivers and well over the sea.
pub(super) fn place(world: &World, t0: &T0, k: usize) -> Option<Quarry> {
    let s = &t0.settlements[k];
    let key = rng::hash2(world.stream("lod.quarry"), s.seed as i64, 0);
    let roll = |n: i64| rng::unit(rng::hash2(key, n, 1));
    let r = radii::urban_radius(s.tier, s.population);
    let e = REACH_FT;
    let rivers: Vec<(P, f64)> = super::rivers::pieces(&t0.rivers, [s.x - r - e, s.y - r - e, s.x + r + e, s.y + r + e], &|w| 0.5 * w, 80.0, t0.cell_ft)
        .iter()
        .flat_map(|p| p.pts.iter().map(|q| (q.p, 0.5 * q.w)).collect::<Vec<_>>())
        .collect();
    let cliff = super::bluffs::towns(world, t0).iter().find(|c| c.town == k);
    let sea = world.params().sea_level_ft;
    let mut best: Option<(f64, P, P)> = None;
    for j in 0..16 {
        let a = std::f64::consts::TAU * (j as f64 + roll(1)) / 16.0;
        let out = [libm::cos(a), libm::sin(a)];
        for (m, share) in OUT.into_iter().enumerate() {
            let off = share * r;
            let p = [s.x + off * out[0], s.y + off * out[1]];
            let clear = |q: &(P, f64)| {
                let d = [q.0[0] - p[0], q.0[1] - p[1]];
                crate::core::sqrt(d[0] * d[0] + d[1] * d[1]) > e + q.1 + RIVER_CLEAR_FT
            };
            if off < LEAST_OUT_FT || !rivers.iter().all(clear) {
                continue;
            }
            // (Its middle and two rings: all dry, how they rise and fall, and none on the town's own cliff.)
            let (mut lo, mut hi, mut dry) = (f64::MAX, f64::MIN, true);
            for c in 0..17 {
                let b = std::f64::consts::TAU * c as f64 / 8.0;
                let d = if c == 16 { 0.0 } else if c < 8 { e } else { 0.5 * e };
                let (x, y) = (p[0] + d * libm::cos(b), p[1] + d * libm::sin(b));
                let h = t0.sample(x, y, 0.0) + cliff.map_or(0.0, |c| c.bluff.height(x, y));
                (lo, hi) = (lo.min(h), hi.max(h));
                dry &= t0.sample_water(x, y) <= crate::t0::hydro::DRY;
            }
            if !dry || hi - lo > LEVEL_FT || lo < sea + DEPTH_FT + OVER_SEA_FT {
                continue;
            }
            let score = lo - hi + 6.0 * roll(20 + 3 * j + m as i64);
            if best.is_none_or(|b| score > b.0) {
                best = Some((score, p, [-out[0], -out[1]]));
            }
        }
    }
    let (_, at, toward) = best?;
    // (Its sides face the six patches round its own, `town::seeds`, a little askew.)
    let first = libm::atan2(toward[1], toward[0]);
    let out: [P; SIDES] = std::array::from_fn(|i| {
        let a = first + (i as f64 + 0.14 * (roll(80 + i as i64) - 0.5)) * std::f64::consts::TAU / SIDES as f64;
        [libm::cos(a), libm::sin(a)]
    });
    // The ramps wind down one side at a time, from a side of the rim by roll, one way or the other round.
    let start = (roll(90) * SIDES as f64) as usize % SIDES;
    let ccw = roll(91) < 0.5;
    let side = |k: usize| (start + if ccw { k } else { SIDES * FACES - k }) % SIDES;
    let mut edge = [[0.0; SIDES]; FACES];
    for (i, e) in edge[0].iter_mut().enumerate() {
        *e = RIM.0 + (RIM.1 - RIM.0) * roll(100 + i as i64);
    }
    for k in 1..FACES {
        for i in 0..SIDES {
            let deep = LEDGE.0 + (LEDGE.1 - LEDGE.0) * roll(110 + (10 * k + i) as i64);
            // (Room beside the ramp that comes down on the ledge.)
            edge[k][i] = edge[k - 1][i] - if side(k - 1) == i { deep.max(RAMP_LEDGE) } else { deep };
        }
    }
    let ramps = std::array::from_fn(|face| Ramp { face, side: side(face), from: 0.0, to: 0.0 });
    let mut q = Quarry { town: k, at, out, edge, ramps, seed: rng::hash2(key, 7, 0) };
    for face in 0..FACES {
        let (i, ring) = (side(face), q.ring(face));
        let t = q.along(i);
        let s = |p: P| (p[0] - at[0]) * t[0] + (p[1] - at[1]) * t[1];
        // (From near the corner it comes round, down toward the next.)
        let (a, b) = (s(ring[(i + SIDES - 1) % SIDES]) + 8.0, s(ring[i]) - 8.0);
        let long = RAMP_LONG.min(b - a);
        (q.ramps[face].from, q.ramps[face].to) = if ccw { (a, a + long) } else { (b, b - long) };
    }
    Some(q)
}
