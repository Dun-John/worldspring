//! (0.68 cities) What a city's signature (`lod::signature`) does to its layout.

use super::catalog::RUINED;
use super::geom::{P, area, bbox, centroid, contains, dist, dot, sub, unit};
use super::mesh::Mesh;
use super::{Layout, QuarterKind, Structure};
use crate::World;
use crate::core::rng;
use crate::lod::signature::{self, Signature};
use crate::t0::T0;
use crate::t0::settle::Tier;

/// Layout `index`'s signature: one of the world's own towns', else none.
pub fn of(world: &World, t0: &T0, index: usize) -> Option<Signature> {
    signature::all(world, t0).get(index).copied().flatten()
}

/// The share of a ruined quarter's homes that fell; squatters keep the rest.
const FALLEN: f64 = 0.8;
/// How much of a town lies in ruins: its share of the buildings, and at the least and the most (homes).
const RUINED_SHARE: f64 = 0.1;
const RUINED_HOMES: (f64, f64) = (24.0, 120.0);

/// A generated town with its buildings given their uses: a quarter of it left in ruins, where that is what it is known
/// for. An edited town takes each building's from this one (`wards::inherit`).
pub(super) fn apply(world: &World, t0: &T0, l: &mut Layout) {
    if of(world, t0, l.index as usize) == Some(Signature::Ruins) {
        ruin_quarter(world, l);
    }
}

/// A run of neighbouring blocks out from the middle, from the one with the fewest trades to its homes, most of whose
/// homes have fallen in: inside the walls, or in the sprawl where nothing inside will do.
fn ruin_quarter(world: &World, l: &mut Layout) {
    let want = (RUINED_SHARE * l.buildings.len() as f64).clamp(RUINED_HOMES.0, RUINED_HOMES.1);
    let fallen = run_of(l, want, false).or_else(|| run_of(l, want, true)).unwrap_or_default();
    for k in fallen {
        let b = &mut l.buildings[k];
        if rng::unit(rng::hash2(world.stream("signature.ruins"), l.index as i64, b.id as i64)) < FALLEN {
            b.structure = Structure::Ruin;
            b.residential = RUINED as _;
            b.floors = 1;
        }
    }
}

/// The homes (by place in `l.buildings`) of such a run, about `want` of them; `sprawl`: outside the walls.
fn run_of(l: &Layout, want: f64, sprawl: bool) -> Option<Vec<usize>> {
    let fit = |k: QuarterKind| (k == QuarterKind::Sprawl) == sprawl && !matches!(k, QuarterKind::Center | QuarterKind::Castle | QuarterKind::Docks | QuarterKind::Park);
    // Each block's middle, homes and trades.
    let mut blocks: Vec<(P, Vec<usize>, usize)> = Vec::new();
    for p in l.quarters.iter().filter(|q| fit(q.kind)).flat_map(|q| &q.patches).filter(|p| p.len() > 2) {
        let o = bbox(p);
        let (mut homes, mut used) = (Vec::new(), 0);
        for (k, b) in l.buildings.iter().enumerate().filter(|(_, b)| b.structure == Structure::Roofed) {
            let c = centroid(&b.poly);
            if c[0] < o[0] || c[0] > o[2] || c[1] < o[1] || c[1] > o[3] || !contains(p, c) {
                continue;
            }
            if b.func.is_none() && b.keep.is_none() { homes.push(k) } else { used += 1 }
        }
        if !homes.is_empty() {
            blocks.push((centroid(p), homes, used));
        }
    }
    let off = |c: P| dist(c, l.center) / l.radius.max(1.0);
    let score = |b: &(P, Vec<usize>, usize)| off(b.0).min(1.0) - 1.5 * b.2 as f64 / b.1.len() as f64;
    let from = blocks.iter().filter(|b| b.1.len() >= 4 && off(b.0) > 0.35).max_by(|a, b| score(a).total_cmp(&score(b)))?.0;
    blocks.sort_by(|a, b| dist(a.0, from).total_cmp(&dist(b.0, from)));
    let mut out: Vec<usize> = Vec::new();
    for (c, homes, _) in blocks {
        // (Never up to the market, nor far off in another part of town.)
        if out.len() as f64 >= want || dist(c, from) > 0.8 * l.radius {
            break;
        }
        if off(c) > 0.3 {
            out.extend(homes);
        }
    }
    (out.len() >= 12).then_some(out)
}

/// A processional way's paved width (ft), by its town's size.
pub(super) fn way_width(tier: Tier) -> f64 {
    match tier {
        Tier::Metropolis => 46.0,
        Tier::City => 38.0,
        _ => 30.0,
    }
}

/// The least a great temple's patch covers (sq ft).
const GREAT_PATCH: f64 = 9_000.0;

/// The processional way: which of the main streets in from the gates (`paths`, each from its gate to a corner of the
/// market, patch `pz`), and the patch beside the market its great temple stands on, among those `open`: the longest,
/// straightest way with a roomy patch across the market from it.
pub(super) fn procession(mesh: &Mesh, paths: &[Vec<usize>], pz: usize, beside: &[i32], open: &dyn Fn(usize) -> bool) -> Option<(usize, Option<usize>)> {
    let square = centroid(&mesh.face_pts(pz));
    let longest = paths.iter().map(|p| dist(mesh.pos[p[0]], square)).fold(1.0, f64::max);
    let mut best: Option<(f64, (usize, Option<usize>))> = None;
    for (pi, path) in paths.iter().enumerate().filter(|(_, p)| p.len() > 1) {
        let gate = mesh.pos[path[0]];
        let run: f64 = path.windows(2).map(|w| dist(mesh.pos[w[0]], mesh.pos[w[1]])).sum();
        let straight = dist(gate, mesh.pos[path[path.len() - 1]]) / run.max(1.0);
        // (With no patch for its temple a way is laid all the same.)
        let way = 0.6 * dist(gate, square) / longest + straight;
        if best.is_none_or(|b| way - 9.0 > b.0) {
            best = Some((way - 9.0, (pi, None)));
        }
        for i in beside.iter().filter(|&&j| j >= 0).map(|&j| j as usize).filter(|&i| open(i)) {
            let face = mesh.face_pts(i);
            let size = area(&face).abs();
            if size < GREAT_PATCH {
                continue;
            }
            let across = dot(unit(sub(square, gate)), unit(sub(centroid(&face), square)));
            let score = way + 0.7 * across + 1.5 * (size / 30_000.0).min(1.0);
            if across > -0.2 && best.is_none_or(|b| score > b.0) {
                best = Some((score, (pi, Some(i))));
            }
        }
    }
    best.map(|b| b.1)
}

/// The corners of `path` that may move (`free`) onto the line between those either side of them that may not, as far
/// as `mesh` allows and where it is dry.
pub(super) fn straighten(mesh: &mut Mesh, vf: &[Vec<usize>], path: &[usize], free: &dyn Fn(usize) -> bool, dry: &dyn Fn(P) -> bool) {
    let stays: Vec<usize> = (0..path.len()).filter(|&k| k == 0 || k + 1 == path.len() || !free(path[k])).collect();
    // (Twice: a corner held back by its neighbours may go further once they have moved.)
    for _ in 0..2 {
        for w in stays.windows(2) {
            let (a, b) = (mesh.pos[path[w[0]]], mesh.pos[path[w[1]]]);
            let d = sub(b, a);
            for &v in &path[w[0] + 1..w[1]] {
                let t = (dot(sub(mesh.pos[v], a), d) / dot(d, d).max(1e-9)).clamp(0.05, 0.95);
                let to = [a[0] + d[0] * t, a[1] + d[1] * t];
                if dry(to) {
                    mesh.try_move(vf, v, to);
                }
            }
        }
    }
}
