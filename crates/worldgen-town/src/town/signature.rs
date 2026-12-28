//! (0.68 cities) What a city's signature (`lod::signature`) does to its layout.

use super::catalog::RUINED;
use super::geom::{P, area, bbox, centroid, contains, dist, dot, lerp, sub, unit};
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

/// A mark of the signature chosen by hand for layout `index` (0: none, its own; `pattern::mark`).
pub(super) fn mark(world: &World, t0: &T0, index: usize) -> u64 {
    signature::by_hand(&world.file.edits, t0, index).map_or(0, |s| s.map_or(1, |s| s as u64 + 2))
}

/// What town layout `index` of the world's own is known for, for its card and `edit_town`: now, as chosen in
/// `edits` (`none`: nothing; null: its own), its own, and those its land allows, each `{name, label}`.
pub fn to_json(world: &World, edits: &crate::world::Edits, t0: &T0, index: usize) -> serde_json::Value {
    let tier = t0.settlements[index].tier;
    let own = signature::own(world, t0)[index];
    let set = signature::by_hand(edits, t0, index);
    let say = |s: Option<Signature>| s.map(|s| serde_json::json!({ "name": s.name(), "label": s.label(tier) }));
    let land = signature::land(world, t0, index);
    let can: Vec<_> = signature::ALL.into_iter().filter(|&s| Some(s) == own || signature::can(world, t0, index, &land, s)).map(|s| say(Some(s))).collect();
    serde_json::json!({ "signature": say(set.unwrap_or(own)), "set": set.map(|s| s.map_or(signature::PLAIN, |s| s.name())), "own": say(own), "can": can })
}

/// `edits` with town layout `index` of the world's own known for `to` (a name, `none`, or `auto`: its own again). It
/// is laid out anew, so the edits keyed to its layout are set aside, as a pattern's change does: `{from, to, unchanged,
/// set_aside, set_aside_by}`. An error where its land does not allow it.
pub fn change_own(world: &World, t0: &T0, edits: &mut crate::world::Edits, index: usize, to: &str) -> Result<serde_json::Value, String> {
    let to = to.trim().to_ascii_lowercase();
    let own = signature::own(world, t0)[index];
    if to != "auto" && to != signature::PLAIN {
        let sig = Signature::parse(&to).ok_or_else(|| format!("signature: one of auto, {}, {}; got {to}", signature::PLAIN, signature::NAMES.join(", ")))?;
        let land = signature::land(world, t0, index);
        if Some(sig) != own && !signature::can(world, t0, index, &land, sig) {
            let can: Vec<&str> = signature::ALL.into_iter().filter(|&s| Some(s) == own || signature::can(world, t0, index, &land, s)).map(|s| s.name()).collect();
            return Err(format!("signature {to}: its land does not allow it; it could be {}", can.join(", ")));
        }
    }
    let key = index.to_string();
    let was = signature::by_hand(edits, t0, index);
    let from = edits.signatures.get(&key).cloned().unwrap_or_else(|| "auto".into());
    if to == "auto" { edits.signatures.remove(&key) } else { edits.signatures.insert(key, to.clone()) };
    // (Chosen as it is already: nothing is laid out anew.)
    let unchanged = from == to;
    let anew = !unchanged && was.unwrap_or(own) != signature::by_hand(edits, t0, index).unwrap_or(own);
    let aside: Vec<(&'static str, usize)> = if anew { crate::t0::made::set_aside_by_field(edits, index).into_iter().filter(|a| a.1 > 0).collect() } else { Vec::new() };
    let by: serde_json::Map<String, serde_json::Value> = aside.iter().map(|&(f, n)| (f.to_string(), n.into())).collect();
    Ok(serde_json::json!({ "from": from, "to": to, "unchanged": unchanged, "set_aside": aside.iter().map(|a| a.1).sum::<usize>(), "set_aside_by": by }))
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
    let fallen = [Ruined::Quarter, Ruined::Sprawl, Ruined::Anywhere].into_iter().find_map(|w| run_of(l, want, w)).unwrap_or_default();
    for k in fallen {
        let b = &mut l.buildings[k];
        if rng::unit(rng::hash2(world.stream("signature.ruins"), l.index as i64, b.id as i64)) < FALLEN {
            b.structure = Structure::Ruin;
            b.residential = RUINED as _;
            b.floors = 1;
        }
    }
}

/// Where a town's ruined quarter may lie: a quarter inside the walls, the sprawl outside them, or any of its streets off
/// the market (a small town's, all one quarter).
#[derive(Clone, Copy, PartialEq)]
enum Ruined {
    Quarter,
    Sprawl,
    Anywhere,
}

/// The homes (by place in `l.buildings`) of such a run, about `want` of them.
fn run_of(l: &Layout, want: f64, place: Ruined) -> Option<Vec<usize>> {
    let fit = |k: QuarterKind| (place == Ruined::Anywhere || ((k == QuarterKind::Sprawl) == (place == Ruined::Sprawl) && k != QuarterKind::Center)) && !matches!(k, QuarterKind::Castle | QuarterKind::Docks | QuarterKind::Park);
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

/// How far a block stands back from the old wall's line (ft): the wall's half, and a lane.
pub(super) const OLD_WALL_BACK_FT: f64 = 16.0;
/// The share of the town's ground its first wall took in, and of that wall's sides since lost to houses.
const OLD_TOWN: f64 = 0.34;
const OLD_LOST: f64 = 0.3;
/// The least and the most it may come to, moved off the main streets.
const OLD_TOWN_SPAN: (f64, f64) = (0.22, 0.5);
/// Half a gate's opening in it (ft), as a town wall's (`quarters::wall_pieces_spaced`).
const OLD_GATE_FT: f64 = 26.0;

/// What stands of a town's first wall: its runs of corners (each with whether a gate stands there; whether the run
/// closes on itself).
#[derive(Clone, Debug, Default)]
pub(super) struct OldWall {
    runs: Vec<(Vec<(usize, bool)>, bool)>,
    sides: std::collections::BTreeSet<(usize, usize)>,
}

impl OldWall {
    /// Whether it stands along the side between corners `a` and `b`.
    pub(super) fn on(&self, a: usize, b: usize) -> bool {
        !self.sides.is_empty() && self.sides.contains(&(a.min(b), a.max(b)))
    }

    /// Its curtains, towers and gates' towers on `mesh`, a tower every `spacing` ft.
    pub(super) fn pieces(&self, mesh: &Mesh, spacing: f64) -> (Vec<Vec<P>>, Vec<P>, Vec<P>) {
        let mut out: (Vec<Vec<P>>, Vec<P>, Vec<P>) = Default::default();
        for (run, closed) in &self.runs {
            let n = run.len();
            let mut corners: Vec<(P, bool)> = run.iter().map(|&(v, gate)| (mesh.pos[v], gate)).collect();
            if !closed {
                // (A run ending at a gate's street, its other side gone: it stops short of the street.)
                for (e, next) in [(0, 1), (n - 1, n - 2)] {
                    if run[e].1 {
                        let (a, b) = (mesh.pos[run[e].0], mesh.pos[run[next].0]);
                        corners[e] = (lerp(a, b, (OLD_GATE_FT / dist(a, b).max(1e-9)).min(0.6)), false);
                    }
                }
            }
            let (walls, towers, gates) = super::quarters::wall_pieces(&corners, *closed, spacing);
            out.0.extend(walls);
            out.1.extend(towers);
            out.2.extend(gates);
        }
        out
    }
}

/// A town's first wall, round the patches nearest its market (`pz`; those `open`), smoothed where its corners are
/// `free`, with a gate where a main street went through: less the sides a main street runs along, by water or the
/// castle, on the town's own wall (`ring`), and some lost since.
#[allow(clippy::too_many_arguments)]
pub(super) fn old_wall(
    mesh: &mut Mesh,
    vf: &[Vec<usize>],
    pz: usize,
    open: &dyn Fn(usize) -> bool,
    castle: Option<usize>,
    main_edge: &dyn Fn(usize, usize) -> bool,
    ring: &std::collections::BTreeSet<usize>,
    free: &dyn Fn(usize) -> bool,
    dry: &dyn Fn(P, P) -> bool,
    pseed: u64,
) -> OldWall {
    // The old town: from the market out, the nearest patch beside it first.
    let mid = centroid(&mesh.face_pts(pz));
    let size = |i: usize| area(&mesh.face_pts(i)).abs();
    let whole: f64 = (0..mesh.faces.len()).filter(|&i| open(i)).map(size).sum();
    let mut within = vec![false; mesh.faces.len()];
    within[pz] = true;
    let mut taken = size(pz);
    while taken < OLD_TOWN * whole {
        let beside = |i: usize| mesh.labels[i].iter().any(|&j| j >= 0 && within[j as usize]);
        let far = |i: usize| dist(centroid(&mesh.face_pts(i)), mid);
        let Some(i) = (0..within.len()).filter(|&i| !within[i] && open(i) && beside(i)).min_by(|&a, &b| far(a).total_cmp(&far(b))) else { break };
        within[i] = true;
        taken += size(i);
    }
    // (A patch taken in or left out at a time while that leaves less of it along main streets, which are to go
    // through it at gates.)
    let along = |within: &[bool]| -> f64 {
        let mut run = 0.0;
        for i in (0..within.len()).filter(|&i| within[i]) {
            let (face, m) = (&mesh.faces[i], mesh.faces[i].len());
            for e in 0..m {
                let (nb, a, b) = (mesh.labels[i][e], face[e], face[(e + 1) % m]);
                if (nb < 0 || !within[nb as usize]) && main_edge(a, b) {
                    run += dist(mesh.pos[a], mesh.pos[b]);
                }
            }
        }
        run
    };
    let mut now = along(&within);
    for _ in 0..12 {
        let edge = |i: usize| mesh.labels[i].iter().any(|&j| j >= 0 && within[j as usize] != within[i]);
        let turns: Vec<usize> = (0..within.len()).filter(|&i| i != pz && (within[i] || open(i)) && edge(i)).collect();
        let mut best: Option<(f64, usize)> = None;
        for i in turns {
            let share = (taken + if within[i] { -size(i) } else { size(i) }) / whole.max(1.0);
            if !(OLD_TOWN_SPAN.0..=OLD_TOWN_SPAN.1).contains(&share) {
                continue;
            }
            let mut other = within.clone();
            other[i] = !other[i];
            let run = along(&other);
            if run < now - 1.0 && best.is_none_or(|b| run < b.0) {
                best = Some((run, i));
            }
        }
        let Some((run, i)) = best else { break };
        taken += if within[i] { -size(i) } else { size(i) };
        within[i] = !within[i];
        now = run;
    }
    // Its sides, chained round it: the longest ring.
    let mut next: std::collections::BTreeMap<usize, (usize, i32)> = Default::default();
    for i in (0..within.len()).filter(|&i| within[i]) {
        let (face, m) = (&mesh.faces[i], mesh.faces[i].len());
        for e in 0..m {
            let nb = mesh.labels[i][e];
            if nb < 0 || !within[nb as usize] {
                next.insert(face[e], (face[(e + 1) % m], nb));
            }
        }
    }
    let mut chain: Vec<(usize, i32)> = Vec::new();
    let mut seen: std::collections::BTreeSet<usize> = Default::default();
    for &start in next.keys() {
        let (mut run, mut at) = (Vec::new(), start);
        while let Some(&(to, nb)) = next.get(&at).filter(|_| seen.insert(at)) {
            run.push((at, nb));
            at = to;
        }
        if at == start && run.len() > chain.len() {
            chain = run;
        }
    }
    let n = chain.len();
    if n < 4 {
        return OldWall::default();
    }
    let corners: Vec<usize> = chain.iter().map(|c| c.0).collect();
    mesh.smooth_chain(vf, &corners, true, &|v| !free(v), 2);
    // A gate where a main street leaves the ring.
    let gate: Vec<bool> = (0..n)
        .map(|k| {
            let v = corners[k];
            let round = [corners[(k + n - 1) % n], corners[(k + 1) % n]];
            vf[v].iter().any(|&f| {
                let (face, m) = (&mesh.faces[f], mesh.faces[f].len());
                (0..m).any(|e| {
                    let (a, b) = (face[e], face[(e + 1) % m]);
                    (a == v || b == v) && !round.contains(&(a + b - v)) && main_edge(a, b)
                })
            })
        })
        .collect();
    let stands: Vec<bool> = (0..n)
        .map(|k| {
            let (a, b) = (corners[k], corners[(k + 1) % n]);
            let long = dist(mesh.pos[a], mesh.pos[b]) > 2.4 * OLD_GATE_FT || !(gate[k] || gate[(k + 1) % n]);
            let kept = gate[k] || gate[(k + 1) % n] || rng::unit(rng::hash3(pseed, a as i64, b as i64, 0x01d)) >= OLD_LOST;
            let nb = chain[k].1;
            let there = nb >= 0 && Some(nb as usize) != castle && !(ring.contains(&a) && ring.contains(&b));
            there && long && kept && !main_edge(a, b) && dry(mesh.pos[a], mesh.pos[b])
        })
        .collect();
    let mut out = OldWall::default();
    if stands.iter().all(|&s| s) {
        // (Closed: begun at a plain corner, so that no gate falls on the seam.)
        let from = (0..n).find(|&k| !gate[k]).unwrap_or(0);
        out.runs.push(((0..n).map(|j| (corners[(from + j) % n], gate[(from + j) % n])).collect(), true));
    } else {
        for k in (0..n).filter(|&k| stands[k] && !stands[(k + n - 1) % n]) {
            let many = (0..n).take_while(|&j| stands[(k + j) % n]).count();
            out.runs.push(((0..=many).map(|j| (corners[(k + j) % n], gate[(k + j) % n])).collect(), false));
        }
    }
    out.sides = (0..n).filter(|&k| stands[k]).map(|k| (corners[k].min(corners[(k + 1) % n]), corners[k].max(corners[(k + 1) % n]))).collect();
    out
}

/// The culture of the foreigners in a town of culture `own`: one whose roofs stand out most among its own.
pub fn foreign_culture(own: u8) -> u8 {
    [3, 3, 0, 2, 2][own as usize % 5]
}

/// How much of a town its foreign quarter may be (share of the ground its houses stand on), and where none is, up to.
const FOREIGN_SHARE: (f64, f64) = (0.05, 0.25);
const FOREIGN_MOST: f64 = 0.5;

/// One of a town's districts (each with its patches) a foreign quarter, named in their tongue: a plain one inside the
/// walls, by a gate or the docks where one is, near an eighth of the town.
pub(super) fn foreign_quarter(quarters: &mut [(super::Quarter, Vec<usize>)], cells: &[super::Labeled], ward: &[Option<super::Ward>], s: &crate::t0::settle::Settlement, total: usize) {
    use super::Ward;
    let homely = |p: usize| matches!(ward[p], Some(Ward::Merchant | Ward::Craft | Ward::Common | Ward::Slum));
    let size = |ps: &[usize]| ps.iter().filter(|&&p| homely(p)).map(|&p| area(&cells[p].pts).abs()).sum::<f64>();
    let whole = size(&(0..total).collect::<Vec<_>>()).max(1.0);
    let docks: Vec<P> = (0..total).filter(|&p| ward[p] == Some(Ward::Docks)).map(|p| centroid(&cells[p].pts)).collect();
    // (Failing a district of the size, a bigger one, or the sprawl outside the walls.)
    let pick = |most: f64, sprawl: bool| (0..quarters.len())
        .filter(|&k| matches!(quarters[k].0.kind, QuarterKind::Regular | QuarterKind::Gate | QuarterKind::Bank | QuarterKind::Bridge) || sprawl && quarters[k].0.kind == QuarterKind::Sprawl)
        .filter_map(|k| {
            let ps = &quarters[k].1;
            let share = size(ps) / whole;
            if !(FOREIGN_SHARE.0..=most).contains(&share) {
                return None;
            }
            let near = ps.iter().flat_map(|&p| docks.iter().map(move |d| dist(centroid(&cells[p].pts), *d))).fold(f64::MAX, f64::min);
            let trade = if near < 600.0 { 0.5 } else { 0.0 } + if quarters[k].0.kind == QuarterKind::Gate { 0.3 } else { 0.0 };
            Some((trade - 4.0 * (share - 0.125).abs(), k))
        })
        .max_by(|a, b| a.0.total_cmp(&b.0).then(b.1.cmp(&a.1)));
    let Some((_, k)) = pick(FOREIGN_SHARE.1, false).or_else(|| pick(FOREIGN_MOST, false)).or_else(|| pick(FOREIGN_MOST, true)) else { return };
    let noun = quarters[0].0.name.rsplit(' ').next().filter(|n| *n != "Gate").unwrap_or("Quarter").to_string();
    let mut namer = super::Namer::new(rng::hash2(s.seed, 0xf0e1, 1));
    let mut name = format!("{} {noun}", namer.word(foreign_culture(s.culture) as usize, 1, 2));
    while quarters.iter().any(|q| q.0.name == name) {
        name = format!("{} {noun}", namer.word(foreign_culture(s.culture) as usize, 1, 2));
    }
    quarters[k].0.name = name;
    quarters[k].0.kind = QuarterKind::Foreign;
}
