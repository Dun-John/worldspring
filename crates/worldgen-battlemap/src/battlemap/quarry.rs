//! (0.68 cities) A quarry city's pit on the battlemap (`lod::quarry`): bare stone on its ledges and floor, trodden earth
//! down its ramps and along its rim, and what the masons left standing in it.

use super::*;
use crate::lod::quarry::{FACES, Quarry, REACH_FT, SIDES};
use crate::town::catalog::Ward;
use crate::town::geom::{P, add, contains, dist, lerp, mul, seg_dist};

/// What a square of it is (0: none of it).
pub(super) const YARD: u8 = 1;
pub(super) const STONE: u8 = 2;
pub(super) const RAMP: u8 = 3;

/// The ward whose rule the yard along the rim takes: paved by the street, trodden behind (`town_ground`).
pub(super) const YARD_WARD: u8 = Ward::Military as u8 + 1;

/// How far each side of a ramp's middle line is worn (ft).
const WORN_FT: f64 = 5.0;

/// What `p` (world ft) is of `q`, its yard `yard`.
pub(super) fn mark(q: &Quarry, yard: &[P], p: P) -> u8 {
    if dist(p, q.at) > 1.2 * REACH_FT {
        0
    } else if q.inside(0, p).0 > 0.0 {
        let worn = q.ramps.iter().any(|r| { let [a, b] = q.ramp_line(r); seg_dist(p, a, b) < WORN_FT });
        if worn { RAMP } else { STONE }
    } else if contains(yard, p) {
        YARD
    } else {
        0
    }
}

/// Takes the scree off the squares that `pit` says are its own (`cliff::marks`): the masons cart it away.
pub(super) fn swept(marks: &mut [u8], pit: &dyn Fn(usize) -> u8) {
    for (k, m) in marks.iter_mut().enumerate() {
        if *m == 16 | 64 && pit(k) != 0 {
            *m = 0;
        }
    }
}

/// What stands in it and along its rim (world ft, the way it faces, kind, look): cranes over its edge, cut stone along the
/// ledges, the carts, the waste. A function of the pit alone, so chunks agree.
pub(super) fn dress(q: &Quarry, yard: &[P], seed: u64) -> Vec<(P, f32, Kind, u8)> {
    let key = hash2(seed ^ 0x9a77, crate::core::round(q.at[0]) as i64, crate::core::round(q.at[1]) as i64);
    let roll = |a: i64, b: i64| unit(hash2(key, a, b));
    let look = |a: i64, b: i64| (roll(a, b + 500) * 4.0) as u8 & 3;
    let mut out: Vec<(P, f32, Kind, u8)> = Vec::new();
    let ramps: Vec<[P; 2]> = q.ramps.iter().map(|r| q.ramp_line(r)).collect();
    let mouths = q.mouths();
    let put = |out: &mut Vec<(P, f32, Kind, u8)>, p: P, rot: f64, kind: Kind, v: u8| {
        let r = info(kind as u16).radius as f64 * SQUARE_FT;
        // (Off the ramps and the way round their ends, clear of the tunnels and of each other; whole on one level.)
        let clear = ramps.iter().all(|l| seg_dist(p, l[0], l[1]) > 7.0 + 0.8 * r && l.iter().all(|e| dist(*e, p) > 10.0 + r))
            && mouths.iter().all(|m| dist(p, add(m.0, mul(m.1, -6.0))) > 14.0 + r)
            && out.iter().all(|o| dist(p, o.0) > r + info(o.2 as u16).radius as f64 * SQUARE_FT);
        let foot = if kind == Kind::DockCrane { 5.0 } else { 0.8 * r };
        let level = (0..FACES).all(|k| { let d = q.inside(k, p).0; d > 4.5 + foot || d < -foot });
        if clear && level && (q.inside(0, p).0 > 0.0 || contains(yard, p)) {
            // (Carts empty or with barrels, not sacks or hay.)
            out.push((p, rot as f32, kind, if kind == Kind::Cart { v & 2 } else { v }));
        }
    };
    let side = |k: usize, i: usize, t: f64, off: f64| {
        let ring = q.ring(k);
        let (a, b) = (ring[(i + SIDES - 1) % SIDES], ring[i]);
        (add(lerp(a, b, t), mul(q.out[i], off)), libm::atan2(b[1] - a[1], b[0] - a[0]))
    };
    // The cranes: two on the rim, one on the second ledge, each with its jib out over the drop.
    let first = q.ramps[0].side;
    for (n, (k, turn)) in [(0, 2), (0, 4), (2, 0)].into_iter().enumerate() {
        let i = (if k == 0 { first } else { q.ramps[k].side + 2 } + turn) % SIDES;
        let (p, _) = side(k, i, 0.4 + 0.2 * roll(1, n as i64), 5.5);
        put(&mut out, p, libm::atan2(-q.out[i][1], -q.out[i][0]), Kind::DockCrane, look(2, n as i64));
        // (What it lifted, beside it.)
        for (j, along) in [-14.0, 13.0].into_iter().enumerate() {
            let t = [-q.out[i][1], q.out[i][0]];
            put(&mut out, add(p, add(mul(t, along), mul(q.out[i], 1.5))), libm::atan2(t[1], t[0]), Kind::CutStone, look(3 + j as i64, n as i64));
        }
    }
    // The floor: a cart or two being loaded, stone waiting, the waste heaped.
    for n in 0..14i64 {
        let a = std::f64::consts::TAU * (n as f64 + 0.6 * roll(10, n)) / 14.0;
        let p = add(q.at, mul([libm::cos(a), libm::sin(a)], 8.0 + 34.0 * crate::core::sqrt(roll(11, n))));
        let kind = [Kind::Cart, Kind::CutStone, Kind::RockPile, Kind::CutStone, Kind::Handcart, Kind::CutStone, Kind::Crate][n as usize % 7];
        put(&mut out, p, std::f64::consts::TAU * roll(12, n), kind, look(13, n));
    }
    // Along the foot of each face: stone cut and left, rubble under it.
    for k in 0..FACES {
        for i in 0..SIDES {
            for n in 0..5i64 {
                let c = (100 * k + 10 * i) as i64 + n;
                if roll(20, c) > 0.42 {
                    continue;
                }
                let (p, along) = side(k, i, 0.1 + 0.2 * (n as f64 + 0.7 * roll(21, c)), -9.0 - 2.0 * roll(22, c));
                let u = roll(23, c);
                let kind = if u < 0.62 { Kind::CutStone } else if u < 0.85 { Kind::RockPile } else { Kind::RockSmall };
                put(&mut out, p, along + 0.25 * (roll(24, c) - 0.5), kind, look(25, c));
            }
        }
    }
    // The yard: a cart by the ramp's head, blocks in rows waiting for the masons.
    for i in 0..SIDES {
        for n in 0..3i64 {
            let c = (10 * i) as i64 + n;
            if roll(30, c) < 0.5 {
                let (p, along) = side(0, i, 0.15 + 0.35 * n as f64, 9.0 + 3.0 * roll(31, c));
                put(&mut out, p, along, if roll(32, c) < 0.2 { Kind::Cart } else { Kind::CutStone }, look(33, c));
            }
        }
    }
    out
}
