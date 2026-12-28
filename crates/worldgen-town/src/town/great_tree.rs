//! (0.68 cities) The houses under a city's great tree (`lod::great_tree`): each block it reaches is laid out as any
//! other, then what stands on its trunk or its roots gives way, the houses beside a root cut back to it and those round
//! the trunk to an open ring; the lanes run up to it. Worked out from the tree alone, so a block laid again by itself is
//! the same.

use super::geom::*;
use super::*;
use crate::lod::great_tree::{GreatTree, REACH_FT, TRUNK_FT};

/// The open ring round the trunk, and what is left between a root and a house (ft).
const RING_FT: f64 = 26.0;
const CLEAR_FT: f64 = 3.0;
/// Roots thinner than this either side are stepped over by a lane (ft).
const STEP_FT: f64 = 2.5;
/// The least house left by a cut (sq ft, and ft across).
const LEAST: (f64, f64) = (330.0, 16.0);

/// Whether `poly` stands on it (local ft; `mid` the trunk's middle, local).
fn stands_on(t: &GreatTree, mid: P, poly: &[P]) -> bool {
    let off = sub(t.at, mid);
    contains(poly, mid)
        || (0..poly.len()).any(|k| {
            let (a, b) = (poly[k], poly[(k + 1) % poly.len()]);
            let n = crate::core::ceil(dist(a, b) / 3.0).max(1.0) as usize;
            (0..n).any(|j| {
                let p = lerp(a, b, j as f64 / n as f64);
                dist(p, mid) < TRUNK_FT + RING_FT - 1.0 || t.inside(add(p, off), 0.0) > -CLEAR_FT + 0.5
            })
        })
}

/// Whether `poly` (local ft) stands on the city's great tree, or in the open ring round its trunk.
pub(super) fn under(site: &Site, poly: &[P]) -> bool {
    site.tree.is_some_and(|t| stands_on(t, sub(t.at, site.center), poly))
}

/// Whether `p` (local ft) is within `gap` ft of its roots, or of the open ring round its trunk.
pub(super) fn near(site: &Site, p: P, gap: f64) -> bool {
    site.tree.is_some_and(|t| {
        let w = add(p, site.center);
        dist(w, t.at) < TRUNK_FT + RING_FT + gap || t.inside(w, 0.0) > -gap
    })
}

/// `under` for a tree alone, `poly` in world ft.
pub(super) fn takes(t: &GreatTree, poly: &[P]) -> bool {
    stands_on(t, t.at, poly)
}

/// `poly` cut back off the trunk's ring and each root it stands on, the larger side of it kept; none where too little is.
fn cut_back(t: &GreatTree, mid: P, poly: &[P]) -> Option<Vec<P>> {
    let off = sub(t.at, mid);
    let mut poly = poly.to_vec();
    let c = centroid(&poly);
    let n = mul(sub(c, mid), 1.0 / dist(c, mid).max(1e-9));
    poly = clean(&clip_plain(&poly, mul(n, -1.0), -(dot(mid, n) + TRUNK_FT + RING_FT)));
    for r in &t.roots {
        if poly.len() < 3 {
            return None;
        }
        let bb = bbox(&poly);
        let e = CLEAR_FT + r.half[0];
        let near: Vec<usize> = (0..r.line.len())
            .filter(|&k| {
                let p = sub(r.line[k], off);
                p[0] > bb[0] - e && p[0] < bb[2] + e && p[1] > bb[1] - e && p[1] < bb[3] + e
            })
            .collect();
        let (Some(&a), Some(&b)) = (near.first(), near.last()) else { continue };
        let (a, b) = if a == b { (a.saturating_sub(1), (b + 1).min(r.line.len() - 1)) } else { (a, b) };
        let (p, q) = (sub(r.line[a], off), sub(r.line[b], off));
        let u = mul(sub(q, p), 1.0 / dist(p, q).max(1e-9));
        let n = [-u[1], u[0]];
        // (How far the root swells to each side of its chord there.)
        let (mut lo, mut hi) = (f64::MAX, f64::MIN);
        for k in a..=b {
            let d = dot(sub(r.line[k], off), n);
            (lo, hi) = (lo.min(d - r.half[k] - CLEAR_FT), hi.max(d + r.half[k] + CLEAR_FT));
        }
        let sides = [clean(&clip_plain(&poly, n, lo)), clean(&clip_plain(&poly, mul(n, -1.0), -hi))];
        // (Untouched where the root only comes near it.)
        let before = area(&poly).abs();
        let best = sides.into_iter().filter(|s| s.len() >= 3).max_by(|x, y| area(x).abs().total_cmp(&area(y).abs()))?;
        if area(&best).abs() < before - 0.5 && stands_on(t, mid, &poly) {
            poly = best;
        }
    }
    let good = |p: &[P]| p.len() >= 3 && area(p).abs() >= LEAST.0 && obb(p).short >= LEAST.1 && !squares::wedge(p) && fill::eye_corner(p) >= 70.0 && !stands_on(t, mid, p);
    if good(&poly) {
        return Some(poly);
    }
    fill::square_off(&poly, None).filter(|p| good(p))
}

/// What was laid on `block` (local ft), buildings from `first` on in `l.buildings` and alleys from `alleys` in `l.roads`,
/// made to give way to the great tree where it stands there.
pub(super) fn give_way(site: &Site, block: &[P], first: usize, alleys: usize, l: &mut Layout) {
    let Some(t) = site.tree else { return };
    let mid = sub(t.at, site.center);
    let b = bbox(block);
    let e = REACH_FT + 10.0;
    if mid[0] + e < b[0] || mid[0] - e > b[2] || mid[1] + e < b[1] || mid[1] - e > b[3] {
        return;
    }
    let mut k = first;
    while k < l.buildings.len() {
        if !stands_on(t, mid, &l.buildings[k].poly) {
            k += 1;
            continue;
        }
        // (A house of pieces keeps them whole or goes.)
        match cut_back(t, mid, &l.buildings[k].poly).filter(|_| l.buildings[k].parts.is_empty()) {
            Some(kept) => {
                l.buildings[k].poly = kept;
                k += 1;
            }
            None => {
                l.buildings.remove(k);
            }
        }
    }
    // The lanes as far as the ring round the trunk and the roots too thick to step over.
    let off = sub(t.at, mid);
    let shut = |p: P| dist(p, mid) < TRUNK_FT + 0.5 * RING_FT || t.inside(add(p, off), STEP_FT) > -2.0;
    let mut kept: Vec<(Vec<P>, u8, f64)> = Vec::new();
    for (pts, class, w) in l.roads.drain(alleys..) {
        let mut run: Vec<P> = Vec::new();
        for s in pts.windows(2) {
            let n = crate::core::ceil(dist(s[0], s[1]) / 4.0).max(1.0) as usize;
            for j in 0..=n {
                let p = lerp(s[0], s[1], j as f64 / n as f64);
                if shut(p) {
                    if run.len() > 1 {
                        kept.push((std::mem::take(&mut run), class, w));
                    }
                    run.clear();
                } else if j == 0 || j == n || run.is_empty() || shut(lerp(s[0], s[1], (j + 1) as f64 / n as f64)) {
                    if run.last().is_none_or(|q| dist(*q, p) > 0.01) {
                        run.push(p);
                    }
                }
            }
        }
        if run.len() > 1 {
            kept.push((run, class, w));
        }
    }
    // (Each still led to from a street or another lane, at one end at least; the other may end at the tree.)
    let tol = ALLEY_HALF_FT + 1.5;
    loop {
        let led = |me: usize, p: P| {
            (0..block.len()).any(|e| seg_dist(p, block[e], block[(e + 1) % block.len()]) < tol)
                || kept.iter().enumerate().any(|(j, (q, _, _))| j != me && q.windows(2).any(|s| seg_dist(p, s[0], s[1]) < tol))
        };
        let at_tree = |p: P| dist(p, mid) < TRUNK_FT + RING_FT + 6.0 || t.inside(add(p, off), 0.0) > -10.0;
        let ok: Vec<bool> = (0..kept.len())
            .map(|j| {
                let (a, b) = (kept[j].0[0], kept[j].0[kept[j].0.len() - 1]);
                let (x, y) = (led(j, a), led(j, b));
                (x && (y || at_tree(b))) || (y && at_tree(a))
            })
            .collect();
        if ok.iter().all(|&x| x) {
            break;
        }
        let mut j = 0;
        kept.retain(|_| {
            j += 1;
            ok[j - 1]
        });
    }
    l.roads.extend(kept);
}
