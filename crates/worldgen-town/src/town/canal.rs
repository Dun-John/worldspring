//! (0.68 cities) The canals of a city known for them (`Signature::Canals`): loops of water along its side streets, off
//! the river or the shore and back to it, or arms ending in the town, with a quay on each side and a bridge wherever a street meets them.
//!
//! Planned on the patches' corners (`plan`: the sides they run along are side streets no longer), laid as lines
//! (`lay`), dug on the battlemap as a wet moat is (`battlemap::canal`).

use super::mesh::Mesh;
use super::*;
use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet, BinaryHeap};

/// Half a canal's water (ft): a town's, a city's; and the quay along each side of it.
const HALF_FT: (f64, f64) = (8.0, 11.0);
pub(super) const QUAY_FT: f64 = 12.0;
/// How far under the lowest of its banks its water stands, and how far that bank's height may stand under another's (ft).
const DOWN_FT: f64 = 0.8;
const RELIEF_FT: f64 = 9.0;
/// A loop's length: the least and the most (of the town's radius).
const LOOP: (f64, f64) = (0.7, 3.2);
/// An arm's, and how much more a side a main street runs along costs than a side street's.
const ARM: (f64, f64) = (0.25, 1.3);
pub(super) const MAIN_COST: f64 = 2.5;
/// The least between two bridges off the main streets (ft).
const BRIDGES_APART_FT: f64 = 110.0;

/// Canals as planned: runs of the patches' corners, end to end (each end in the river, on the shore or on an earlier
/// canal; an arm's last in the town, on dry ground).
#[derive(Clone, Debug, Default)]
pub(super) struct Plan {
    pub runs: Vec<Vec<usize>>,
    arms: Vec<bool>,
    sides: FastSet<(usize, usize)>,
    pub half: f64,
}

impl Plan {
    /// Whether one runs along the side between corners `a` and `b`.
    pub fn on(&self, a: usize, b: usize) -> bool {
        self.sides.contains(&(a.min(b), a.max(b)))
    }
    /// Whether one goes through corner `v`.
    pub fn at(&self, v: usize) -> bool {
        self.runs.iter().any(|r| r.contains(&v))
    }
    /// How far a block stands back from a canal's line.
    pub fn back(&self) -> f64 {
        self.half + QUAY_FT
    }
}

/// A canal: its middle line, half its water's width, its level (world ft once the layout is).
#[derive(Clone, Debug, PartialEq)]
pub struct Canal {
    pub line: Vec<P>,
    pub half: f64,
    pub level: f32,
}

impl Canal {
    /// How far `p` is inside its water (less than 0: outside).
    pub fn inside(&self, p: P) -> f64 {
        self.half - self.line.windows(2).map(|s| seg_dist(p, s[0], s[1])).fold(f64::MAX, f64::min)
    }
    pub fn bbox(&self) -> [f64; 4] {
        let b = bbox(&self.line);
        [b[0] - self.half, b[1] - self.half, b[2] + self.half, b[3] + self.half]
    }
    /// Its two edges, `d` ft out from its water, mitred: the left's points and the right's, one of each to a point of
    /// its line.
    pub fn edges(&self, d: f64) -> (Vec<P>, Vec<P>) {
        let n = self.line.len();
        let way = |k: usize| {
            let v = sub(self.line[k + 1], self.line[k]);
            mul(v, 1.0 / len(v).max(1e-9))
        };
        (0..n)
            .map(|k| {
                let (a, b) = (way(k.max(1) - 1), way(k.min(n - 2)));
                let (na, m) = ([-a[1], a[0]], add([-a[1], a[0]], [-b[1], b[0]]));
                let m = mul(m, 1.0 / len(m).max(1e-9));
                let o = mul(m, (self.half + d) / dot(m, na).max(0.5));
                (add(self.line[k], o), sub(self.line[k], o))
            })
            .unzip()
    }
    /// The half circles its two ends are cut in (each from its left edge to its right, the water on their left).
    pub fn ends(&self) -> [Vec<P>; 2] {
        let n = self.line.len();
        [(self.line[0], self.line[1]), (self.line[n - 1], self.line[n - 2])].map(|(a, b)| {
            let u = mul(sub(a, b), self.half / dist(a, b).max(1e-9));
            (0..=6)
                .map(|k| {
                    let t = std::f64::consts::PI * (k as f64 / 6.0 - 0.5);
                    add(a, add(mul(u, libm::cos(t)), mul([-u[1], u[0]], libm::sin(t))))
                })
                .collect()
        })
    }
}

/// The canals: up to four in a metropolis, three in a city, two in a town. `open`: what a side a canal may run along (its
/// corners) costs for its length; `mouth`: a corner one may begin at. Each the fattest loop for its length there is,
/// failing one the longest arm, the later ones off the earlier too.
#[allow(clippy::too_many_arguments)]
pub(super) fn plan(mesh: &mut Mesh, vf: &[Vec<usize>], tier: Tier, r: f64, open: &dyn Fn(usize, usize) -> Option<f64>, mouth: &dyn Fn(usize) -> bool, height: &dyn Fn(usize) -> f64, free: &dyn Fn(usize) -> bool) -> Plan {
    let mut out = Plan { half: if tier >= Tier::City { HALF_FT.1 } else { HALF_FT.0 }, ..Default::default() };
    let mut near: BTreeMap<usize, Vec<(usize, f64)>> = BTreeMap::new();
    for face in &mesh.faces {
        for k in 0..face.len() {
            let (a, b) = (face[k], face[(k + 1) % face.len()]);
            if let Some(cost) = open(a, b).filter(|_| a != b) {
                let w = cost * dist(mesh.pos[a], mesh.pos[b]);
                for (x, y) in [(a, b), (b, a)] {
                    let to = near.entry(x).or_default();
                    if to.iter().all(|t| t.0 != y) {
                        to.push((y, w));
                    }
                }
            }
        }
    }
    let mouths: BTreeSet<usize> = near.keys().copied().filter(|&v| mouth(v)).collect();
    let mut low = f64::MAX;
    for _ in 0..if tier >= Tier::Metropolis { 4 } else if tier >= Tier::City { 3 } else { 2 } {
        // The way from every corner to the nearest mouth.
        let from: Vec<usize> = mouths.iter().copied().chain(out.runs.iter().flat_map(|p| p[1..p.len() - 1].to_vec())).filter(|v| near.contains_key(v)).collect();
        let is_from: BTreeSet<usize> = from.iter().copied().collect();
        let mut way: BTreeMap<usize, (f64, usize, usize)> = from.iter().map(|&v| (v, (0.0, v, v))).collect();
        let mut heap: BinaryHeap<Reverse<(u64, usize)>> = from.iter().map(|&v| Reverse((0, v))).collect();
        while let Some(Reverse((d, v))) = heap.pop() {
            let (at, _, root) = way[&v];
            if d > at.to_bits() {
                continue;
            }
            for &(u, w) in &near[&v] {
                if is_from.contains(&u) || out.on(v, u) || (!mouths.contains(&u) && height(u) > low.min(height(u)) + RELIEF_FT) {
                    continue;
                }
                if way.get(&u).is_none_or(|x| at + w < x.0) {
                    way.insert(u, (at + w, v, root));
                    heap.push(Reverse(((at + w).to_bits(), u)));
                }
            }
        }
        // Where two such ways meet from different mouths, a loop: the fattest for its length.
        let back = |mut v: usize| {
            let mut p = vec![v];
            while way[&v].1 != v {
                v = way[&v].1;
                p.push(v);
            }
            p
        };
        let mut best: Option<(f64, Vec<usize>)> = None;
        for (&a, to) in &near {
            for &(b, w) in to.iter().filter(|t| a < t.0 && !out.on(a, t.0)) {
                let (Some(x), Some(y)) = (way.get(&a), way.get(&b)) else { continue };
                let run = x.0 + w + y.0;
                if x.2 == y.2 || run < LOOP.0 * r || run > LOOP.1 * r {
                    continue;
                }
                let mut p = back(a);
                p.reverse();
                p.extend(back(b));
                let (lo, hi) = p[1..p.len() - 1].iter().fold((low, f64::MIN), |h, &v| (h.0.min(height(v)), h.1.max(height(v))));
                if p.len() < 4 || hi - lo > RELIEF_FT {
                    continue;
                }
                let fat = area(&p.iter().map(|&v| mesh.pos[v]).collect::<Vec<_>>()).abs() / run;
                if best.as_ref().is_none_or(|b| fat > b.0) {
                    best = Some((fat, p));
                }
            }
        }
        let mut arm = false;
        if best.as_ref().is_none_or(|b| b.0 <= 0.05 * r) {
            arm = true;
            best = None;
            for (&v, x) in way.iter().filter(|w| w.1.0 > 0.0 && !out.at(*w.0) && !mouths.contains(w.0)) {
                let mut p = back(v);
                p.reverse();
                let run: f64 = p.windows(2).map(|s| dist(mesh.pos[s[0]], mesh.pos[s[1]])).sum();
                let score = run * run / x.0;
                if run >= ARM.0 * r && run <= ARM.1 * r && best.as_ref().is_none_or(|b| score > b.0) {
                    best = Some((score, p));
                }
            }
        }
        let Some((_, p)) = best else { break };
        low = p[1..].iter().filter(|v| !mouths.contains(v)).fold(low, |h, &v| h.min(height(v)));
        out.sides.extend(p.windows(2).map(|s| (s[0].min(s[1]), s[0].max(s[1]))));
        out.runs.push(p);
        out.arms.push(arm);
        let run = out.runs[out.runs.len() - 1].clone();
        let shared = |v: usize| out.runs.iter().filter(|r| r.contains(&v)).count() > 1;
        mesh.smooth_chain(vf, &run, false, &|v| !free(v) || shared(v), 2);
    }
    out
}

/// Lay the planned canals on the patches as they stand, with their bridges: one at every corner a main street crosses
/// at, at the others a street comes to, not too near one another, and one along the bank over each mouth.
pub(super) fn lay(site: &Site, s: &Settlement, plan: &TownPlan, mesh: &Mesh, l: &mut Layout) {
    let half = plan.canals.half;
    let city = s.tier >= Tier::City;
    let runs: Vec<Vec<P>> = plan
        .canals
        .runs
        .iter()
        .zip(&plan.canals.arms)
        .map(|(run, &arm)| {
            let mut line: Vec<P> = run.iter().map(|&v| mesh.pos[v]).collect();
            // (Off a lake or the sea: out into it.)
            if arm {
                // (Short of the street past its end.)
                let k = line.len() - 1;
                line[k] = lerp(line[k], line[k - 1], ((half + 16.0) / dist(line[k], line[k - 1]).max(1e-9)).min(0.6));
            }
            for end in [false, true].into_iter().take(if arm { 1 } else { 2 }) {
                let (v, a, b) = if end { (run[run.len() - 1], line[line.len() - 1], line[line.len() - 2]) } else { (run[0], line[0], line[1]) };
                if plan.canals.runs.iter().any(|o| o[1..o.len() - 1].contains(&v)) {
                    continue;
                }
                // (Off a river: from just inside its bank.)
                if site.near_river(a, 0.0) {
                    let n = crate::core::ceil(dist(a, b) / 3.0).max(1.0);
                    let bank = (0..n as usize).map(|k| lerp(a, b, k as f64 / n)).find(|&p| !site.near_river(p, 0.0) || p == b).unwrap_or(a);
                    let back = add(bank, mul(sub(a, b), 6.0 / dist(a, b).max(1e-9)));
                    let k = if end { line.len() - 1 } else { 0 };
                    line[k] = back;
                    continue;
                }
                let u = mul(sub(a, b), 1.0 / dist(a, b).max(1e-9));
                let out = add(a, mul(u, (1..=12).map(|k| 10.0 * k as f64).find(|&t| site.wet(add(a, mul(u, t)))).map_or(0.0, |t| t + 20.0)));
                if end { line.push(out) } else { line.insert(0, out) }
            }
            line
        })
        .collect();
    // (All at one level, under the lowest of their banks.)
    let level = plan.canals.runs.iter().flat_map(|r| &r[1..]).filter(|&&v| !site.near_river(mesh.pos[v], 0.0)).map(|&v| site.height(mesh.pos[v])).fold(f64::MAX, f64::min) - DOWN_FT;
    let deck = |at: P, u: P, long: f64, wide: f64, l: &mut Layout| {
        l.bridges.push(rect(at, u, long, wide));
    };
    let mut plain: Vec<(P, P, f64)> = Vec::new();
    for run in &plan.canals.runs {
        for k in 1..run.len() - 1 {
            let v = run[k];
            let p = mesh.pos[v];
            let t = sub(mesh.pos[run[k + 1]], mesh.pos[run[k - 1]]);
            let n = mul([-t[1], t[0]], 1.0 / len(t).max(1e-9));
            // (The streets to it on either side, the main one's first.)
            let mut on: [Option<(bool, P)>; 2] = [None, None];
            let mut meets = false;
            for u in adj_vertices(mesh, v) {
                if plan.canals.on(v, u) {
                    meets |= u != run[k - 1] && u != run[k + 1];
                    continue;
                }
                let d = sub(mesh.pos[u], p);
                let side = &mut on[(dot(d, n) < 0.0) as usize];
                let main = plan.main_edge(v, u);
                if side.is_none_or(|x| main && !x.0) {
                    *side = Some((main, mul(d, 1.0 / len(d).max(1e-9))));
                }
            }
            if on == [None, None] || (meets && !on.iter().flatten().any(|x| x.0)) {
                continue;
            }
            let main = matches!(on, [Some((true, _)), Some((true, _))]);
            let u = match on {
                [Some(a), Some(b)] => sub(a.1, b.1),
                _ => n,
            };
            let u = mul(u, 1.0 / len(u).max(1e-9));
            let u = if dot(u, n) < 0.88 { n } else { u };
            if main {
                deck(p, u, 2.0 * (half + 9.0) / dot(u, n), if city { 24.0 } else { 16.0 }, l);
            } else {
                plain.push((p, u, 2.0 * (half + 8.0) / dot(u, n)));
            }
        }
    }
    for ((run, line), &arm) in plan.canals.runs.iter().zip(&runs).zip(&plan.canals.arms) {
        for end in [false, true].into_iter().take(if arm { 1 } else { 2 }) {
            let (v, at) = if end { (run[run.len() - 1], line.len() - 1) } else { (run[0], 0) };
            let joins = plan.canals.runs.iter().any(|o| o[1..o.len() - 1].contains(&v));
            let (a, b) = if end { (line[at], line[at - 1]) } else { (line[0], line[1]) };
            let (el, u) = (dist(a, b), mul(sub(b, a), 1.0 / dist(a, b).max(1e-9)));
            // (Clear of the water it runs into, on the quay along that.)
            let t = if joins { Some(half + 7.0) } else { (0..60).map(|k| 5.0 * k as f64).find(|&t| !site.wet_or_near(add(a, mul(u, t)), 8.0)) };
            if let Some(t) = t.filter(|&t| t < el - 20.0) {
                deck(add(a, mul(u, t)), [-u[1], u[0]], 2.0 * (half + 8.0), 10.0, l);
            }
        }
    }
    for (p, u, long) in plain {
        if l.bridges.iter().all(|d| dist(centroid(d), p) > BRIDGES_APART_FT) {
            deck(p, u, long, if city { 14.0 } else { 10.0 }, l);
        }
    }
    l.canals = runs.into_iter().map(|line| Canal { line, half, level: level as f32 }).collect();
}

/// The boats tied up along a laid-out town's canals (middle, bow), by their places alone: about one to 90 ft, at either
/// quay, clear of its bridges and of where two canals meet.
pub fn boats(l: &Layout) -> Vec<(P, f32)> {
    let mut out = Vec::new();
    for (k, c) in l.canals.iter().enumerate() {
        for (j, s) in c.line.windows(2).enumerate() {
            let d = dist(s[0], s[1]);
            let u = mul(sub(s[1], s[0]), 1.0 / d.max(1e-9));
            for n in 0..(d / 90.0) as usize {
                let h = |salt: i64| unit(hash3(hash2(0xb0a7, l.index as i64, k as i64), j as i64, n as i64, salt));
                if h(1) < 0.3 {
                    continue;
                }
                let side = if h(2) < 0.5 { 1.0 } else { -1.0 };
                let at = add(lerp(s[0], s[1], (n as f64 + 0.25 + 0.5 * h(3)) * 90.0 / d), mul([-u[1], u[0]], side * (c.half - 4.0)));
                let clear = l.bridges.iter().chain(&l.piers).all(|b| poly_gap(b, &[at]) > 10.0) && l.canals.iter().enumerate().all(|(o, x)| o == k || x.inside(at) < -8.0) && c.inside(at) < 5.0;
                if clear {
                    let turn = if h(4) < 0.5 { 0.0 } else { std::f64::consts::PI };
                    out.push((at, (libm::atan2(u[1], u[0]) + turn + 0.12 * (h(5) - 0.5)) as f32));
                }
            }
        }
    }
    out
}
