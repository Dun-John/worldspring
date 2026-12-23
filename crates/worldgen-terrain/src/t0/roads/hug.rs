//! Laying a routed line along the hills between the T0 cells (`lod::relief`): of all the lines that keep
//! within a mile or so of the route, the one that climbs least for its length: up the hollows,
//! round the spurs, over the saddles.

use super::*;
use crate::core::hash::FastMap;

/// The ground (ft) at points in cells, from nodes every eighth of a cell worked out as asked for.
pub(super) struct FineGround<'a> {
    ground: &'a dyn Fn([f64; 2]) -> f64,
    nodes: std::cell::RefCell<FastMap<(i32, i32), Box<[f32; 64]>>>,
}

const PER_CELL: f64 = 8.0;

impl<'a> FineGround<'a> {
    pub fn new(ground: &'a dyn Fn([f64; 2]) -> f64) -> FineGround<'a> {
        FineGround { ground, nodes: Default::default() }
    }

    pub fn z(&self, p: [f64; 2]) -> f64 {
        let (u, v) = (p[0] * PER_CELL, p[1] * PER_CELL);
        let (i, j) = (crate::core::floor(u), crate::core::floor(v));
        let (fu, fv) = (u - i, v - j);
        let (i, j) = (i as i32, j as i32);
        let mut nodes = self.nodes.borrow_mut();
        let mut at = |i: i32, j: i32| {
            let block = nodes.entry((i >> 3, j >> 3)).or_insert_with(|| Box::new([f32::NAN; 64]));
            let n = &mut block[((j & 7) * 8 + (i & 7)) as usize];
            if n.is_nan() {
                *n = (self.ground)([i as f64 / PER_CELL, j as f64 / PER_CELL]) as f32;
            }
            *n as f64
        };
        let (a, b, c, d) = (at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1));
        let top = a + (b - a) * fu;
        top + (c + (d - c) * fu - top) * fv
    }
}

/// Stations this far apart along the route, and the lines tried either side of it (cells).
const STATION: f64 = 0.12;
const ASIDE: f64 = 0.06;
const LINES: i32 = 14;

/// `pts` (cells) laid along the ground, its ends and switchback legs (wander under a half) left as they are.
pub(super) fn hug_terrain(pts: &mut Vec<[f64; 2]>, wander: &mut Vec<f32>, ground: &FineGround, gmax: f64, cell: f64, dry: &dyn Fn(i64, i64) -> bool) {
    let n = pts.len();
    if n < 2 {
        return;
    }
    let (mut out, mut wout) = (vec![pts[0]], vec![wander[0]]);
    let mut a = 0;
    while a + 1 < n {
        // The run from `a` up to the next point that stays.
        let mut b = a + 1;
        while b + 1 < n && wander[b] >= 0.5 {
            b += 1;
        }
        match lay(&pts[a..=b], ground, gmax, cell, dry) {
            Some(line) => {
                let last = line.len() - 1;
                for (k, p) in line.into_iter().enumerate().skip(1) {
                    out.push(p);
                    wout.push(if k == last { wander[b] } else { 1.0 });
                }
            }
            None => {
                out.extend_from_slice(&pts[a + 1..=b]);
                wout.extend_from_slice(&wander[a + 1..=b]);
            }
        }
        a = b;
    }
    (*pts, *wander) = (out, wout);
}

fn lay(run: &[[f64; 2]], ground: &FineGround, gmax: f64, cell: f64, dry: &dyn Fn(i64, i64) -> bool) -> Option<Vec<[f64; 2]>> {
    let total: f64 = run.windows(2).map(|w| dist(w[0], w[1])).sum();
    let m = crate::core::round(total / STATION) as usize;
    if m < 6 {
        return None;
    }
    // Stations along it, and the route eased (a mean over half a cell either side) for its normals.
    let mut line = Vec::with_capacity(m + 1);
    let (mut k, mut from) = (0, 0.0);
    for i in 0..=m {
        let at = total * i as f64 / m as f64;
        while k + 2 < run.len() && from + dist(run[k], run[k + 1]) < at {
            from += dist(run[k], run[k + 1]);
            k += 1;
        }
        let t = ((at - from) / dist(run[k], run[k + 1]).max(1e-9)).clamp(0.0, 1.0);
        line.push([run[k][0] + (run[k + 1][0] - run[k][0]) * t, run[k][1] + (run[k + 1][1] - run[k][1]) * t]);
    }
    let eased: Vec<[f64; 2]> = (0..=m)
        .map(|i| {
            let r = 5.min(i).min(m - i);
            let s = line[i - r..=i + r].iter().fold([0.0; 2], |s, p| [s[0] + p[0], s[1] + p[1]]);
            [s[0] / (2 * r + 1) as f64, s[1] / (2 * r + 1) as f64]
        })
        .collect();
    let normal = |i: usize| {
        let (a, b) = (eased[i.saturating_sub(2)], eased[(i + 2).min(m)]);
        let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
        let l = crate::core::sqrt(dx * dx + dy * dy).max(1e-9);
        [-dy / l, dx / l]
    };
    let wide = (2 * LINES + 1) as usize;
    let mut cost = vec![f64::INFINITY; wide];
    cost[LINES as usize] = 0.0;
    let mut came = vec![0i8; (m + 1) * wide];
    let mut prev: Vec<([f64; 2], f64)> = vec![(eased[0], ground.z(eased[0])); wide];
    for i in 1..=m {
        // (Out from the ends at an easy angle.)
        let room = ((i.min(m - i) as f64 * STATION * 0.6 / ASIDE) as i32).min(LINES);
        let nrm = normal(i);
        let mut next = vec![f64::INFINITY; wide];
        let mut here = vec![(eased[i], 0.0); wide];
        for o in -room..=room {
            let q = [eased[i][0] + nrm[0] * o as f64 * ASIDE, eased[i][1] + nrm[1] * o as f64 * ASIDE];
            if o != 0 && !dry(crate::core::round(q[0]) as i64, crate::core::round(q[1]) as i64) {
                continue;
            }
            let c = (o + LINES) as usize;
            here[c] = (q, ground.z(q));
            for d in -2i32..=2 {
                let p = o - d;
                if p.abs() > LINES || !cost[(p + LINES) as usize].is_finite() {
                    continue;
                }
                let (a, za) = prev[(p + LINES) as usize];
                let run = dist(a, q);
                let g = crate::core::fabs(here[c].1 - za) / (run * cell).max(1.0);
                let over = (g - 0.8 * gmax).max(0.0);
                let step = run / STATION * (1.0 + 420.0 * g * g + 6_000.0 * over * over) + 0.05 * (d * d) as f64 + 0.0006 * (o * o) as f64;
                let t = cost[(p + LINES) as usize] + step;
                if t < next[c] {
                    next[c] = t;
                    came[i * wide + c] = d as i8;
                }
            }
        }
        (cost, prev) = (next, here);
    }
    if !cost[LINES as usize].is_finite() {
        return None;
    }
    let mut lines = vec![0i32; m + 1];
    let mut o = 0i32;
    for i in (1..=m).rev() {
        lines[i] = o;
        o -= came[i * wide + (o + LINES) as usize] as i32;
    }
    // (Its steps from line to line eased.)
    let at: Vec<f64> = (0..=m)
        .map(|i| {
            let r = 2.min(i).min(m - i);
            lines[i - r..=i + r].iter().sum::<i32>() as f64 / (2 * r + 1) as f64 * ASIDE
        })
        .collect();
    let mut out: Vec<[f64; 2]> = (0..=m).map(|i| { let v = normal(i); [eased[i][0] + v[0] * at[i], eased[i][1] + v[1] * at[i]] }).collect();
    (out[0], out[m]) = (run[0], run[run.len() - 1]);
    Some(out)
}
