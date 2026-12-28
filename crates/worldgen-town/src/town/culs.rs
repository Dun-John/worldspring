//! (0.68 cities) A town of culs-de-sac (`pattern::Pattern::CulDeSac`): few of its streets go
//! through. Its main streets, the lane inside its wall, its quays and the streets round its open
//! grounds do; from their corners the rest are laid as trees of lanes that never meet again. A side
//! that would join two of them is shut: the houses of its two patches meet there, and the lanes that
//! come to it end in it. One in ten stays open, a way through for those who know it.
//!
//! `plan` settles on the plan which sides are shut (`Plan::shut`) and which are lanes
//! (`Plan::lane`); whoever asks whether a street runs between two patches asks `TownPlan::joined`.

use super::*;

/// A lane's half width at a corner (ft): the least, and how much more by the corner's roll.
pub(super) const LANE_HALF_FT: [f64; 2] = [4.0, 2.0];
/// How much further off (ft) a lane from the wall, a quay or an open ground counts as beginning than
/// one off a main street: most lanes hang off those.
const EDGE_FT: f64 = 120.0;
/// One side in so many that would join two lanes stays open.
const OPEN_SHARE: f64 = 0.1;
/// The least share of a patch's outline that keeps a street.
const FRONT_SHARE: f64 = 0.5;

#[derive(Clone, Debug, Default)]
pub(super) struct Plan {
    /// Sides with no street on them, and those with a lane (corner pairs, lower first).
    shut: FastSet<(usize, usize)>,
    lanes: FastSet<(usize, usize)>,
}

impl Plan {
    pub fn shut(&self, a: usize, b: usize) -> bool {
        self.shut.contains(&(a.min(b), a.max(b)))
    }
    pub fn lane(&self, a: usize, b: usize) -> bool {
        self.lanes.contains(&(a.min(b), a.max(b)))
    }
}

/// Wards whose houses may meet a neighbour's with no street between.
pub(super) fn houses(w: Option<Ward>) -> bool {
    matches!(w, Some(Ward::Merchant | Ward::Craft | Ward::Common | Ward::Noble | Ward::Slum | Ward::Temple))
}

/// The town's lanes on its plan. `free`: a side between two patches that may be a lane or shut;
/// `main`: a side along a main street.
pub(super) fn plan(mesh: &Mesh, n_inner: usize, pseed: u64, free: &dyn Fn(usize, usize) -> bool, main: &dyn Fn(usize, usize) -> bool) -> Plan {
    let mut out = Plan::default();
    // Each side once, by its corners (the patches it is between), and each corner's free sides.
    let mut sides: BTreeMap<(usize, usize), (usize, usize)> = BTreeMap::new();
    let mut from: FastMap<usize, f64> = FastMap::default();
    for i in 0..n_inner {
        let (f, m) = (&mesh.faces[i], mesh.faces[i].len());
        for e in 0..m {
            let (a, b) = (f[e], f[(e + 1) % m]);
            if free(i, e) {
                sides.insert((a.min(b), a.max(b)), (i, mesh.labels[i][e] as usize));
            } else {
                let off = if main(a, b) { 0.0 } else { EDGE_FT };
                for v in [a, b] {
                    let d = from.entry(v).or_insert(off);
                    *d = d.min(off);
                }
            }
        }
    }
    let mut nbs: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for &(a, b) in sides.keys() {
        nbs.entry(a).or_default().push(b);
        nbs.entry(b).or_default().push(a);
    }
    // The lanes grow out from the streets, each corner reached the shortest way.
    let mut open: Vec<(f64, usize, Option<usize>)> = from.iter().map(|(&v, &d)| (d, v, None)).collect();
    let mut done: FastSet<usize> = FastSet::default();
    while let Some(k) = (0..open.len()).min_by(|&x, &y| open[x].0.total_cmp(&open[y].0).then(open[x].1.cmp(&open[y].1)).then(open[x].2.cmp(&open[y].2))) {
        let (d, v, by) = open.swap_remove(k);
        if !done.insert(v) {
            continue;
        }
        if let Some(u) = by {
            out.lanes.insert((u.min(v), u.max(v)));
        }
        for &w in nbs.get(&v).into_iter().flatten() {
            if !done.contains(&w) {
                open.push((d + dist(mesh.pos[v], mesh.pos[w]), w, Some(v)));
            }
        }
    }
    // The rest are shut, the longest first, while both patches keep streets enough to live on.
    let around = |i: usize| (0..mesh.faces[i].len()).map(|e| dist(mesh.pos[mesh.faces[i][e]], mesh.pos[mesh.faces[i][(e + 1) % mesh.faces[i].len()]])).sum::<f64>();
    let mut left: FastMap<usize, f64> = FastMap::default();
    let mut rest: Vec<(f64, (usize, usize), (usize, usize))> = sides.iter().filter(|(k, _)| !out.lanes.contains(k)).map(|(&k, &fs)| (dist(mesh.pos[k.0], mesh.pos[k.1]), k, fs)).collect();
    rest.sort_by(|x, y| y.0.total_cmp(&x.0).then(x.1.cmp(&y.1)));
    for (el, (a, b), (i, j)) in rest {
        let room = |left: &FastMap<usize, f64>, k: usize| left.get(&k).copied().unwrap_or(around(k)) - el >= FRONT_SHARE * around(k);
        if unit(hash3(pseed, a as i64, b as i64, 0xc015)) < OPEN_SHARE || !room(&left, i) || !room(&left, j) {
            out.lanes.insert((a, b));
            continue;
        }
        for k in [i, j] {
            *left.entry(k).or_insert(around(k)) -= el;
        }
        out.shut.insert((a, b));
    }
    out
}

/// How far (ft) an alley's end may stand off a street's line, or off another alley's side, and open on it.
const MEETS_FT: f64 = 3.0;
/// A house beside an alley's mouth stands within this of it, and is built across it at most this deep (ft).
const MOUTH_FT: f64 = 14.0;
const ACROSS_FT: f64 = 60.0;

/// The alleys of `block` (from `alleys` on in `l.roads`, `width` ft across), cut from side to side of it, left one way in
/// each: a house beside the other end (from `houses` on in `l.buildings`) is built out across it. An alley
/// is closed only while every other still comes out to a street (`streets`: the block's own).
pub(super) fn close<G: Ground>(site: &G, block: &[P], streets: &[super::fill::Front], width: f64, alleys: usize, houses: usize, l: &mut Layout) {
    let n = l.roads.len() - alleys;
    if n == 0 {
        return;
    }
    // What each end opens on: a street (`n`), another alley, or nothing (a neighbour's wall).
    let ways: Vec<(P, P)> = l.roads[alleys..].iter().map(|r| (r.0[0], r.0[1])).collect();
    let mut opens: Vec<[Option<usize>; 2]> = ways
        .iter()
        .enumerate()
        .map(|(k, &(a, b))| {
            [a, b].map(|p| {
                if streets.iter().any(|f| (dot(p, f.n) - f.c).abs() < MEETS_FT && seg_dist(p, f.a, f.b) < MEETS_FT) {
                    return Some(n);
                }
                (0..n).find(|&j| j != k && seg_dist(p, ways[j].0, ways[j].1) < 0.5 * width + MEETS_FT)
            })
        })
        .collect();
    // (Whether every alley that came out to a street still does.)
    let out = |opens: &[[Option<usize>; 2]]| -> usize {
        let mut seen = vec![false; n + 1];
        seen[n] = true;
        loop {
            let mut more = false;
            for (k, e) in opens.iter().enumerate() {
                for &j in e.iter().flatten() {
                    if seen[k] != seen[j] {
                        (seen[k], seen[j], more) = (true, true, true);
                    }
                }
            }
            if !more {
                return seen.iter().filter(|&&s| s).count();
            }
        }
    };
    let all = out(&opens);
    let turn = super::fill::lot_roll(block) < 0.5;
    for k in 0..n {
        for e in if turn == (k % 2 == 0) { [0, 1] } else { [1, 0] } {
            if opens[k][0].is_none() || opens[k][1].is_none() {
                break;
            }
            let was = opens[k][e].take();
            if out(&opens) == all
                && let Some((h, poly, end)) = across(site, block, (&ways, k), e, width, &l.buildings, houses)
            {
                let b = &mut l.buildings[h];
                b.pad_ft = site.pad(&poly);
                b.poly = poly;
                l.roads[alleys + k].0[e] = end;
                break;
            }
            opens[k][e] = was;
        }
    }
}

/// A house beside end `e` of the alley `own` of `ways` built out across it to its far side (over no other's mouth): which, its outline then, and where
/// the alley now ends, at its back wall.
fn across<G: Ground>(site: &G, block: &[P], (ways, own): (&[(P, P)], usize), e: usize, width: f64, all: &[Building], first: usize) -> Option<(usize, Vec<P>, P)> {
    let way = ways[own];
    let (p, q) = if e == 0 { way } else { (way.1, way.0) };
    let (t, el) = (geom::unit(sub(q, p)), dist(p, q));
    let mut best: Option<(f64, usize, Vec<P>, P)> = None;
    for (k, b) in all.iter().enumerate().skip(first) {
        let m = b.poly.len();
        if b.structure != Structure::Roofed || m < 4 || !b.parts.is_empty() || bbox_gap(&b.poly, p) > MOUTH_FT + width {
            continue;
        }
        for s in [-1.0, 1.0] {
            let n = [-t[1] * s, t[0] * s];
            let off = |x: P| dot(sub(x, p), n);
            // Its wall on this side of the alley.
            let Some(i) = (0..m).find(|&i| [b.poly[i], b.poly[(i + 1) % m]].iter().all(|&x| (off(x) - 0.5 * width).abs() < 1.5)) else { continue };
            let j = (i + 1) % m;
            // (Each end of that wall run on along the wall it meets, to the alley's far side.)
            let run = |x: P, back: P| {
                let d = sub(x, back);
                let across = dot(d, n);
                (across < -0.5 * len(d)).then(|| add(x, mul(d, (-0.5 * width - off(x)) / across)))
            };
            let (Some(x), Some(y)) = (run(b.poly[i], b.poly[(i + m - 1) % m]), run(b.poly[j], b.poly[(j + 1) % m])) else { continue };
            let at = |x: P| dot(sub(x, p), t);
            let (near, far) = (at(x).min(at(y)), at(x).max(at(y)));
            if near < -MOUTH_FT || near > MOUTH_FT || far - near > ACROSS_FT || far > 0.6 * el {
                continue;
            }
            let mut poly = b.poly.clone();
            (poly[i], poly[j]) = (x, y);
            let inner = inset(&poly, &vec![0.3; m]);
            if super::fill::eye_corner(&poly) < 75.0 || inner.len() < 3 || inner.iter().any(|&c| !contains(block, c)) || !site.buildable(&poly) {
                continue;
            }
            if all.iter().enumerate().skip(first).any(|(o, h)| o != k && super::overlaps_or_crosses(&h.poly, &inner)) {
                continue;
            }
            // (Nor by another alley's mouth, where it would shut that too.)
            if ways.iter().enumerate().any(|(j, w)| j != own && [w.0, w.1].iter().any(|&m| bbox_gap(&poly, m) < 0.5 * width + 1.0)) {
                continue;
            }
            if best.as_ref().is_none_or(|b| near.abs() < b.0) {
                best = Some((near.abs(), k, poly, add(p, mul(t, far))));
            }
        }
    }
    best.map(|b| (b.1, b.2, b.3))
}

/// How far `p` is from the box round `poly` (ft).
fn bbox_gap(poly: &[P], p: P) -> f64 {
    let b = bbox(poly);
    (b[0] - p[0]).max(p[0] - b[2]).max(b[1] - p[1]).max(p[1] - b[3]).max(0.0)
}
