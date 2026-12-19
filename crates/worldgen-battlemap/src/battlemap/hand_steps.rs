//! The treads of steps on slopes made by hand, drawn as stair shapes.

use super::*;

/// Steps on slopes made by hand, by street segment and way up: (segment start, its direction,
/// street width, the squares' places along it).
pub(super) type HandRuns = std::collections::BTreeMap<((u32, u32, u32), bool), ([f64; 2], [f64; 2], f64, Vec<f64>)>;

/// Their treads, square across the street from the bottom up, in step across chunks and across
/// a street's strips side by side (counted along the way up from the world's origin). Each run
/// (a segment's steps, split where they stop for more than a square) is `[along, across]`
/// ranges in world ft on its way up `w` and the normal `[-w.y, w.x]`; runs on one way up side
/// by side or end to end are drawn as one axis.
pub(super) fn push_shapes(hand_runs: &HandRuns, shapes: &mut Vec<VectorShape>, local: impl Fn(&[f64; 2]) -> [f32; 2]) {
    let mut runs: Vec<([f64; 2], [f64; 2], [f64; 2])> = Vec::new();
    for (&(_, up), (a, u, width, ts)) in hand_runs {
        let w = if up { *u } else { [-u[0], -u[1]] };
        let off = crate::town::geom::dot(*a, [-w[1], w[0]]);
        let mut ts = ts.clone();
        ts.sort_by(f64::total_cmp);
        let along = |t: f64| crate::town::geom::dot([a[0] + u[0] * t, a[1] + u[1] * t], w);
        let mut first = 0;
        for k in 1..=ts.len() {
            if k == ts.len() || ts[k] - ts[k - 1] > 1.5 * SQUARE_FT {
                let (s0, s1) = (along(ts[first]), along(ts[k - 1]));
                runs.push((w, [s0.min(s1), s0.max(s1)], [off - 0.5 * width, off + 0.5 * width]));
                first = k;
            }
        }
    }
    let mut group: Vec<usize> = (0..runs.len()).collect();
    fn root(g: &[usize], mut i: usize) -> usize {
        while g[i] != i {
            i = g[i];
        }
        i
    }
    let gap = |a: [f64; 2], b: [f64; 2]| (a[0] - b[1]).max(b[0] - a[1]);
    for i in 0..runs.len() {
        for j in i + 1..runs.len() {
            let (p, q) = (&runs[i], &runs[j]);
            if (p.0[0] - q.0[0]).abs() < 1e-3 && (p.0[1] - q.0[1]).abs() < 1e-3 && gap(p.1, q.1) <= 1.5 * SQUARE_FT && gap(p.2, q.2) <= 1.0 {
                let (a, b) = (root(&group, i), root(&group, j));
                group[a.max(b)] = a.min(b);
            }
        }
    }
    let tread = crate::town::stairs::TREAD;
    for r in (0..runs.len()).filter(|&r| root(&group, r) == r) {
        let w = runs[r].0;
        let nrm = [-w[1], w[0]];
        let (mut s, mut o) = ([f64::MAX, f64::MIN], [f64::MAX, f64::MIN]);
        for q in (0..runs.len()).filter(|&q| root(&group, q) == r) {
            s = [s[0].min(runs[q].1[0]), s[1].max(runs[q].1[1])];
            o = [o[0].min(runs[q].2[0]), o[1].max(runs[q].2[1])];
        }
        let (lo, hi, mid) = (s[0] - 0.75 * SQUARE_FT, s[1] + 0.75 * SQUARE_FT, 0.5 * (o[0] + o[1]));
        let at = |t: f64| [w[0] * t + nrm[0] * mid, w[1] * t + nrm[1] * mid];
        let s0 = lo - crate::core::floor(lo / tread) * tread;
        shapes.push(VectorShape { kind: ShapeKind::Stairs, size: ((o[1] - o[0]) / SQUARE_FT) as f32, pts: vec![local(&at(lo)), local(&at(hi)), [(s0 / SQUARE_FT) as f32, (tread / SQUARE_FT) as f32]] });
    }
}
