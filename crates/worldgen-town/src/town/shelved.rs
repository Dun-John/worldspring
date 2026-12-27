//! (0.68 cities) A terraced town's blocks on its shelves (`lod::shelves`): one a bank crosses is built on in bands, a
//! rock face between them, a lane along its foot and a walk along its brow.

use super::geom::*;
use super::*;

/// The lane under a bank and the walk along its brow (ft).
const FOOT_FT: f64 = 10.0;
const BROW_FT: f64 = 6.0;
/// The least of a band there are houses on (sq ft, and ft across); less is a garden.
const LEAST: (f64, f64) = (1500.0, 28.0);

/// A block between two banks, and its sides along them (outward normal, offset).
pub(super) struct Band {
    pub pts: Vec<P>,
    pub sides: Vec<(P, f64)>,
}

/// The bands the banks cut `block` into, lowest first: none where no bank crosses it.
pub(super) fn bands(site: &Site, block: &[P]) -> Option<Vec<Band>> {
    let k = site.shelves?;
    let (up, along) = (k.up, [k.up[1], -k.up[0]]);
    let c = centroid(block);
    let span = |u: P| block.iter().map(|p| dot(sub(*p, c), u)).fold((f64::MAX, f64::MIN), |m, v| (m.0.min(v), m.1.max(v)));
    let ((a0, a1), (v0, v1)) = (span(along), span(up));
    let half = 0.5 * k.bank().1;
    // (Each bank as the line through it at the block's two ends.)
    let mut lines: Vec<(P, f64)> = Vec::new();
    // (Looked for every half shelf up the block, and a shelf past it.)
    let step = 0.5 * k.depth;
    for n in -2..=crate::core::ceil((v1 - v0) / step) as i32 + 2 {
        let at = |t: f64| {
            let mut p = add(c, add(mul(along, t), mul(up, v0 + n as f64 * step)));
            for _ in 0..2 {
                let o = site.bank_at(p)?;
                p = add(p, mul(up, -o));
            }
            Some(p)
        };
        let (Some(p), Some(q)) = (at(a0), at(a1)) else { continue };
        let t = mul(sub(q, p), 1.0 / dist(p, q).max(1e-9));
        let nrm = [-t[1], t[0]];
        let nrm = if dot(nrm, up) < 0.0 { mul(nrm, -1.0) } else { nrm };
        let d = dot(p, nrm);
        let (lo, hi) = block.iter().map(|p| dot(*p, nrm) - d).fold((f64::MAX, f64::MIN), |m, v| (m.0.min(v), m.1.max(v)));
        if lo < half + BROW_FT && hi > -half - FOOT_FT && lines.iter().all(|l| (l.1 - d).abs() > 0.5 * step) {
            lines.push((nrm, d));
        }
    }
    lines.sort_by(|a, b| a.1.total_cmp(&b.1));
    if lines.is_empty() {
        return None;
    }
    let mut out = Vec::new();
    for n in 0..=lines.len() {
        let (mut pts, mut sides) = (block.to_vec(), Vec::new());
        if n > 0 {
            let (nrm, d) = lines[n - 1];
            let side = (mul(nrm, -1.0), -(d + half + BROW_FT));
            pts = clip_plain(&pts, side.0, side.1);
            sides.push(side);
        }
        if n < lines.len() && pts.len() >= 3 {
            let side = (lines[n].0, lines[n].1 - half - FOOT_FT);
            pts = clip_plain(&pts, side.0, side.1);
            sides.push(side);
        }
        if pts.len() >= 3 && area(&pts).abs() >= LEAST.0 && obb(&pts).short >= LEAST.1 {
            out.push(Band { pts, sides });
        }
    }
    Some(out)
}
