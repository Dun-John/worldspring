//! (0.68 cities) Twin towns (`Signature::Twins`): a city on both banks of a river that was once two. The far bank's
//! has a market of its own with a street to the bridge, its districts' roofs in one family (`QuarterKind::Twin`), and
//! each bank is walled along the water, with a gate at every bridge and a postern where a street comes down to it.

use super::*;

/// The far town's least share of the city's ground.
const LEAST_SHARE: f64 = 0.12;
/// How far the bank walls' middle stands from the water, and the blocks behind them (ft).
const WALL_FT: f64 = 14.0;
pub(super) const BACK_FT: f64 = 30.0;
/// The shortest run of wall (ft).
const RUN_FT: f64 = 120.0;
/// Half a postern's opening, and how far it keeps from a gate or another (ft).
const POSTERN_FT: f64 = 6.0;
const POSTERNS_APART_FT: f64 = 160.0;

/// The far town: its patches, and its market's.
#[derive(Clone, Debug, Default)]
pub(super) struct Plan {
    pub far: Vec<bool>,
    pub market: Option<usize>,
}

impl Plan {
    pub(super) fn is(&self) -> bool {
        self.market.is_some()
    }
}

/// The largest part of the town the river cuts off from its market (`pz`; its patches those `usable`), and the patch
/// there for a market of its own: near its middle, off the gates (`fit`), by a main street if one is, off the town wall if it can be.
pub(super) fn plan(mesh: &Mesh, pz: usize, usable: &dyn Fn(usize) -> bool, river: &dyn Fn(usize, usize) -> bool, fit: &dyn Fn(usize) -> bool, on_main: &dyn Fn(usize) -> bool, on_wall: &dyn Fn(usize) -> bool) -> Plan {
    let total = mesh.faces.len();
    let size = |i: usize| area(&mesh.face_pts(i)).abs();
    let mut part = vec![usize::MAX; total];
    let mut sizes: Vec<f64> = Vec::new();
    for i in (0..total).filter(|&i| usable(i)) {
        if part[i] != usize::MAX {
            continue;
        }
        let k = sizes.len();
        sizes.push(0.0);
        part[i] = k;
        let mut todo = vec![i];
        while let Some(f) = todo.pop() {
            sizes[k] += size(f);
            let (face, m) = (&mesh.faces[f], mesh.faces[f].len());
            for e in 0..m {
                let nb = mesh.labels[f][e];
                if nb >= 0 && usable(nb as usize) && part[nb as usize] == usize::MAX && !river(face[e], face[(e + 1) % m]) {
                    part[nb as usize] = k;
                    todo.push(nb as usize);
                }
            }
        }
    }
    let whole: f64 = sizes.iter().sum();
    let Some(k) = (0..sizes.len()).filter(|&k| k != part[pz] && sizes[k] >= LEAST_SHARE * whole).max_by(|&a, &b| sizes[a].total_cmp(&sizes[b]).then(b.cmp(&a))) else { return Plan::default() };
    let far: Vec<bool> = part.iter().map(|&p| p == k).collect();
    let mut mid = [0.0, 0.0];
    for i in (0..total).filter(|&i| far[i]) {
        mid = add(mid, mul(centroid(&mesh.face_pts(i)), size(i) / sizes[k]));
    }
    let across = crate::core::sqrt(sizes[k]);
    let score = |i: usize| dist(centroid(&mesh.face_pts(i)), mid) / across - if mesh.faces[i].iter().any(|&v| on_main(v)) { 0.25 } else { 0.0 }
        + if mesh.faces[i].iter().any(|&v| on_wall(v)) { 0.6 } else { 0.0 };
    let market = (0..total).filter(|&i| far[i] && fit(i)).min_by(|&a, &b| score(a).total_cmp(&score(b)).then(a.cmp(&b)));
    Plan { far, market }
}

/// The districts mostly in the far town, marked as its own.
pub(super) fn mark(twins: &Plan, quarters: &mut [(Quarter, Vec<usize>)], cells: &[Labeled]) {
    for (q, patches) in quarters.iter_mut().filter(|(q, _)| !matches!(q.kind, QuarterKind::Sprawl | QuarterKind::Castle)) {
        let size = |far: bool| patches.iter().filter(|&&p| !far || twins.far[p]).map(|&p| area(&cells[p].pts).abs()).sum::<f64>();
        if size(true) > 0.5 * size(false) {
            q.kind = QuarterKind::Twin;
        }
    }
}

/// Where `a`-`b` crosses `c`-`d`: the share along each.
fn crossing(a: P, b: P, c: P, d: P) -> Option<(f64, f64)> {
    let (r, s) = (sub(b, a), sub(d, c));
    let k = cross(r, s);
    if k.abs() < 1e-9 {
        return None;
    }
    let (t, u) = (cross(sub(c, a), s) / k, cross(sub(c, a), r) / k);
    ((0.0..=1.0).contains(&t) && (0.0..=1.0).contains(&u)).then_some((t, u))
}

/// `line` with no corner that stands less than `tol` off the straight between its neighbours kept.
fn simplify(line: &[P], tol: f64) -> Vec<P> {
    if line.len() < 3 {
        return line.to_vec();
    }
    let (a, b) = (line[0], line[line.len() - 1]);
    let (k, off) = (1..line.len() - 1).map(|k| (k, seg_dist(line[k], a, b))).max_by(|x, y| x.1.total_cmp(&y.1)).unwrap_or((0, 0.0));
    if off <= tol {
        return vec![a, b];
    }
    let mut out = simplify(&line[..=k], tol);
    out.pop();
    out.extend(simplify(&line[k..], tol));
    out
}

/// The walls along both banks, their towers and their gates' towers, once the bridges are laid.
pub(super) fn walls(site: &Site, plan: &TownPlan, mesh: &Mesh, castle: &dyn Fn(usize) -> bool, spacing: f64, l: &Layout) -> (Vec<Vec<P>>, Vec<P>, Vec<P>) {
    let faces: Vec<(Vec<P>, [f64; 4])> = (0..plan.n_inner).filter(|&i| plan.usable(i) && !castle(i)).map(|i| { let f = mesh.face_pts(i); let b = bbox(&f); (f, b) }).collect();
    let stands = |p: P| {
        faces.iter().any(|(f, b)| p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3] && contains(f, p))
            && !site.near_river(p, WALL_FT - 3.0)
            && !site.wet_or_near(p, 6.0)
    };
    // The bridges' middles, reaching past the walls.
    let decks: Vec<(P, P)> = l
        .bridges
        .iter()
        .filter(|d| d.len() == 4)
        .map(|d| {
            let (a, b, c, e) = (lerp(d[0], d[1], 0.5), lerp(d[2], d[3], 0.5), lerp(d[1], d[2], 0.5), lerp(d[3], d[0], 0.5));
            let (a, b) = if dist(a, b) > dist(c, e) { (a, b) } else { (c, e) };
            let u = mul(sub(b, a), 60.0 / dist(a, b).max(1e-9));
            (sub(a, u), add(b, u))
        })
        .collect();
    // The streets that end at the water, from their last corner on the bank.
    let ways: Vec<(P, P)> = (0..mesh.pos.len())
        .filter(|&v| site.near_river(mesh.pos[v], 0.0) && !plan.bridged.iter().any(|b| b.0.1 == v))
        .flat_map(|v| adj_vertices(mesh, v).into_iter().map(move |u| (v, u)))
        .filter(|&(_, u)| !site.near_river(mesh.pos[u], 0.0))
        .map(|(v, u)| (mesh.pos[v], mesh.pos[u]))
        .collect();
    let mut chains: Vec<Vec<(P, f64)>> = Vec::new();
    for &(a, b, hw) in &site.river {
        match chains.last_mut().filter(|c| c.last().is_some_and(|x| dist(x.0, a) < 0.1)) {
            Some(c) => c.push((b, hw)),
            None => chains.push(vec![(a, hw), (b, hw)]),
        }
    }
    let mut out: (Vec<Vec<P>>, Vec<P>, Vec<P>) = Default::default();
    let mut posterns: Vec<P> = Vec::new();
    for c in &chains {
        for side in [-1.0, 1.0] {
            let mut runs: Vec<Vec<P>> = vec![Vec::new()];
            for k in 0..c.len() - 1 {
                let ((a, wa), (b, wb)) = (c[k], c[k + 1]);
                let n = crate::core::ceil(dist(a, b) / 12.0).max(1.0) as usize;
                let u = geom::unit(sub(b, a));
                for j in 0..n {
                    let t = j as f64 / n as f64;
                    let p = add(lerp(a, b, t), mul([-u[1], u[0]], side * (wa + (wb - wa) * t + WALL_FT)));
                    let run = runs.last_mut().unwrap();
                    if !stands(p) {
                        continue;
                    }
                    match run.last() {
                        // (Round the inside of a bend, back over itself.)
                        Some(&q) if dot(sub(p, q), u) <= 0.0 => {}
                        Some(&q) if dist(p, q) > 60.0 => runs.push(vec![p]),
                        _ => run.push(p),
                    }
                }
            }
            for run in runs {
                let line = simplify(&run, 4.0);
                if line.windows(2).map(|w| dist(w[0], w[1])).sum::<f64>() < RUN_FT {
                    continue;
                }
                let mut corners: Vec<(P, bool)> = Vec::new();
                for (k, w) in line.windows(2).enumerate() {
                    if k == 0 {
                        corners.push((w[0], false));
                    }
                    let mut at: Vec<f64> = decks.iter().filter_map(|d| crossing(w[0], w[1], d.0, d.1)).map(|x| x.0).collect();
                    at.sort_by(f64::total_cmp);
                    corners.extend(at.into_iter().map(|t| (lerp(w[0], w[1], t), true)));
                    corners.push((w[1], false));
                }
                // (No corner in a gate's towers.)
                let gates: Vec<P> = corners.iter().filter(|c| c.1).map(|c| c.0).collect();
                corners.retain(|c| c.1 || gates.iter().all(|g| dist(*g, c.0) > 40.0));
                let (walls, towers, gate_towers) = quarters::wall_pieces(&corners, false, spacing);
                let mut open: Vec<P> = Vec::new();
                for w in &walls {
                    for s in w.windows(2) {
                        for x in ways.iter().filter_map(|y| crossing(s[0], s[1], y.0, y.1)) {
                            let p = lerp(s[0], s[1], x.0);
                            if gates.iter().chain(&posterns).chain(&open).all(|g| dist(*g, p) > POSTERNS_APART_FT) && dist(p, s[0]).min(dist(p, s[1])) > 2.0 * POSTERN_FT {
                                open.push(p);
                            }
                        }
                    }
                }
                for w in walls {
                    let mut cur = vec![w[0]];
                    for s in w.windows(2) {
                        let u = geom::unit(sub(s[1], s[0]));
                        let mut at: Vec<f64> = open.iter().filter(|p| seg_dist(**p, s[0], s[1]) < 0.1).map(|p| dist(*p, s[0])).collect();
                        at.sort_by(f64::total_cmp);
                        for t in at {
                            cur.push(add(s[0], mul(u, t - POSTERN_FT)));
                            out.0.push(std::mem::replace(&mut cur, vec![add(s[0], mul(u, t + POSTERN_FT))]));
                        }
                        cur.push(s[1]);
                    }
                    out.0.push(cur);
                }
                // (None in a postern, nor against a gate's.)
                out.1.extend(towers.into_iter().filter(|t| open.iter().all(|p| dist(*p, *t) > 20.0) && gate_towers.iter().all(|g| dist(*g, *t) > 46.0)));
                out.2.extend(gate_towers);
                posterns.extend(open);
            }
        }
    }
    out
}
