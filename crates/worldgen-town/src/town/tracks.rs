//! Farm tracks: the earth ways between fields. The open country's run along the lattice's blocks and through the
//! middle of the bigger ones (`country`); a settlement's own between its farm patches (`fill::farm`) or its village's
//! blocks of fields. Each is a candidate line first, then kept piece by piece (`kept`) where there are fields by it and
//! nothing in its way: a pure function of the layout.

use super::Layout;
use super::geom::*;
use crate::core::hash::FastMap;

/// A track's width (ft), a cart's.
pub const TRACK_W: f64 = 8.0;
/// How near a field is one the track serves (ft).
const BY_FIELD: f64 = 26.0;
/// The pieces a line is looked at in (ft), the most of them in a row a track runs on with no field by it, and the
/// shortest track (ft).
const PIECE_FT: f64 = 30.0;
const BRIDGED: usize = 6;
pub(super) const SHORTEST: f64 = 90.0;
/// Two of a settlement's tracks side by side are one when nearer than this, and an end this near another way runs on to
/// it (ft).
const BESIDE: f64 = 38.0;
const JOIN: f64 = 60.0;

/// Things found by where they lie, so a place is held against those by it alone, not all of a city's.
#[derive(Default)]
pub(super) struct Cells(FastMap<(i64, i64), Vec<u32>>);

impl Cells {
    const FT: f64 = 160.0;
    pub fn new(boxes: impl Iterator<Item = [f64; 4]>) -> Cells {
        let mut out = Cells::default();
        boxes.enumerate().for_each(|(k, b)| out.add(b, k));
        out
    }
    fn span(b: [f64; 4]) -> impl Iterator<Item = (i64, i64)> {
        let c = |v: f64| crate::core::floor(v / Self::FT) as i64;
        let (x0, x1) = (c(b[0]), c(b[2]));
        (c(b[1])..=c(b[3])).flat_map(move |y| (x0..=x1).map(move |x| (x, y)))
    }
    fn add(&mut self, b: [f64; 4], k: usize) {
        Self::span(b).for_each(|c| self.0.entry(c).or_default().push(k as u32));
    }
    /// Those whose box may hold `p`, in the order they were put in.
    pub fn at(&self, p: P) -> impl Iterator<Item = usize> {
        let c = Self::span([p[0], p[1], p[0], p[1]]).next().unwrap();
        self.0.get(&c).into_iter().flatten().map(|&k| k as usize)
    }
    /// Those whose box may meet `b`, each once, in order.
    pub fn over(&self, b: [f64; 4]) -> Vec<usize> {
        let mut out: Vec<usize> = Self::span(b).filter_map(|c| self.0.get(&c)).flatten().map(|&k| k as usize).collect();
        out.sort_unstable();
        out.dedup();
        out
    }
}

/// The settlement's walls by where they lie: whether a place is inside one or near it asks only the sides about it (a
/// metropolis' have thousands).
struct Walls {
    sides: Vec<(P, P)>,
    /// Sides by the ground within `off` ft of them; each wall's by the band of land across they pass.
    at: Cells,
    bands: Vec<FastMap<i64, Vec<(P, P)>>>,
    off: f64,
}

impl Walls {
    fn band(y: f64) -> i64 {
        crate::core::floor(y / Cells::FT) as i64
    }
    fn new(walls: &[Vec<P>], off: f64) -> Walls {
        let of = |w: &Vec<P>| (0..w.len()).map(|k| (w[k], w[(k + 1) % w.len()])).collect::<Vec<_>>();
        let rings: Vec<Vec<(P, P)>> = walls.iter().filter(|w| w.len() >= 3).map(of).collect();
        let bands = rings.iter().map(|sides| {
            let mut out: FastMap<i64, Vec<(P, P)>> = FastMap::default();
            for &(a, b) in sides {
                (Self::band(a[1].min(b[1]))..=Self::band(a[1].max(b[1]))).for_each(|y| out.entry(y).or_default().push((a, b)));
            }
            out
        });
        let bands = bands.collect();
        let sides: Vec<(P, P)> = rings.into_iter().flatten().collect();
        Walls { at: Cells::new(sides.iter().map(|s| grow(bbox(&[s.0, s.1]), off + 1.0))), sides, bands, off }
    }
    /// Inside a wall, or within `off` ft of one.
    fn keeps(&self, p: P) -> bool {
        // (As `contains` has it: a side wholly above or below `p` is never crossed.)
        let inside = |sides: &Vec<(P, P)>| sides.iter().filter(|(b, a)| (a[1] > p[1]) != (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]).count() % 2 == 1;
        self.at.at(p).any(|k| seg_dist(p, self.sides[k].0, self.sides[k].1) < self.off) || self.bands.iter().any(|b| b.get(&Self::band(p[1])).is_some_and(inside))
    }
}

/// Whether `p` is within `d` ft of `poly`'s outline (`outline_dist` < `d`, no further than it takes to tell).
#[inline]
pub(super) fn within(poly: &[P], p: P, d: f64) -> bool {
    let off = d + 0.01;
    (0..poly.len()).any(|k| {
        let (a, b) = (poly[k], poly[(k + 1) % poly.len()]);
        p[0] > a[0].min(b[0]) - off && p[0] < a[0].max(b[0]) + off && p[1] > a[1].min(b[1]) - off && p[1] < a[1].max(b[1]) + off && seg_dist(p, a, b) < d
    })
}

/// The stretches of `line` worth a track: where every piece may `pass`, and is `near` a field or in a short gap between
/// two that are; none under `shortest` ft.
pub(super) fn kept(line: &[P], pass: &dyn Fn(P, P) -> bool, near: &dyn Fn(P) -> bool, shortest: f64) -> Vec<Vec<P>> {
    let mut bits: Vec<(P, P, bool)> = Vec::new();
    for s in line.windows(2) {
        let m = (dist(s[0], s[1]) / PIECE_FT).ceil().max(1.0) as usize;
        bits.extend((0..m).map(|j| (lerp(s[0], s[1], j as f64 / m as f64), lerp(s[0], s[1], (j + 1) as f64 / m as f64), false)));
    }
    // (`pass` reads the land, so it is asked only by a field or between two.)
    let mut last: Option<usize> = None;
    for k in 0..bits.len() {
        let (a, b, _) = bits[k];
        if near(lerp(a, b, 0.5)) && pass(a, b) {
            if let Some(l) = last
                && k - l - 1 <= BRIDGED
                && bits[l + 1..k].iter().all(|b| pass(b.0, b.1))
            {
                bits[l..k].iter_mut().for_each(|b| b.2 = true);
            }
            bits[k].2 = true;
            last = Some(k);
        }
    }
    let mut out: Vec<Vec<P>> = Vec::new();
    for run in bits.split(|b| !b.2).filter(|r| !r.is_empty()) {
        let pts: Vec<P> = std::iter::once(run[0].0).chain(run.iter().map(|b| b.1)).collect();
        if path_len(&pts, false) >= shortest {
            out.push(pts);
        }
    }
    out
}

/// Whether a piece of track from `a` to `b` runs along `s`-`e` within `off` ft of it (one across it does not).
pub(super) fn alongside(a: P, b: P, s: P, e: P, off: f64) -> bool {
    let (u, v) = (sub(b, a), sub(e, s));
    seg_dist(lerp(a, b, 0.5), s, e) < off && dot(u, v).abs() > 0.75 * len(u) * len(v)
}

/// A settlement's tracks (world ft), once its fields are final: its own candidates (`l.tracks`) and the lattice's
/// (`lattice`), kept where fields are by them, off the fields that aren't its (`others`, with their boxes), its
/// buildings, blocks and yards, never beside a street or another track. `roads`: the ways through it that aren't the
/// layout's own (a village's roads; their pieces and half widths).
pub(super) fn settle(l: &mut Layout, lattice: Vec<Vec<P>>, others: &[(&Vec<P>, [f64; 4])], roads: &[(P, P, f64)]) {
    // (The lattice's are pieces of longer ones: one that runs on in the open country is kept however short.)
    let pieces = lattice.len();
    let mut lines = lattice;
    lines.append(&mut l.tracks);
    if (l.fields.is_empty() && others.is_empty()) || lines.is_empty() {
        return;
    }
    let fields: Vec<(&Vec<P>, [f64; 4])> = l.fields.iter().map(|f| (f, grow(bbox(f), BY_FIELD))).collect();
    let mut solid: Vec<(&[P], [f64; 4], f64)> = Vec::new();
    for (p, gap) in l
        .buildings
        .iter()
        .map(|b| (&b.poly[..], 9.0))
        .chain(l.blocks.iter().chain(&l.districts).map(|p| (&p[..], 6.0)))
        .chain(l.plazas.iter().map(|p| (&p.pts[..], 6.0)))
        .chain(l.parks.iter().map(|p| (&p.pts[..], 6.0)))
        .chain(l.crofts.iter().map(|p| (&p.pts[..], 6.0)))
        .filter(|(p, _)| p.len() >= 3)
    {
        solid.push((p, grow(bbox(p), gap), gap));
    }
    let ways: Vec<(P, P, f64)> = l
        .roads
        .iter()
        .flat_map(|(p, _, w)| p.windows(2).map(move |s| (s[0], s[1], 0.5 * w)))
        .chain(l.streets.iter().flat_map(|p| p.windows(2).map(|s| (s[0], s[1], 0.5 * super::village::LANE_W))))
        .chain(roads.iter().copied())
        .collect();
    let (field_at, solid_at, other_at) = (Cells::new(fields.iter().map(|f| f.1)), Cells::new(solid.iter().map(|s| s.1)), Cells::new(others.iter().map(|o| o.1)));
    let by_other = Cells::new(others.iter().map(|o| grow(o.1, BY_FIELD)));
    // (Ways and, below, the tracks as they are laid: by how near an end of one is looked for.)
    let mut segs: Vec<(P, P, f64, usize)> = ways.iter().map(|w| (w.0, w.1, w.2, usize::MAX)).collect();
    let seg_box = |a: P, b: P, half: f64| grow(bbox(&[a, b]), half + JOIN);
    let mut seg_at = Cells::new(segs.iter().map(|w| seg_box(w.0, w.1, w.2)));
    let holds = |b: &[f64; 4], p: P| p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3];
    let mut had: FastMap<(i64, i64), Vec<(P, P)>> = FastMap::default();
    let cell = |p: P| (crate::core::floor(p[0] / 40.0) as i64, crate::core::floor(p[1] / 40.0) as i64);
    let mut out: Vec<Vec<P>> = Vec::new();
    let in_field = |m: P| field_at.at(m).any(|k| holds(&fields[k].1, m) && contains(fields[k].0, m) && outline_dist(fields[k].0, m) > 1.5);
    let walls = Walls::new(&l.walls, 40.0);
    let mut runs_on: Vec<bool> = Vec::new();
    for (n, line) in lines.into_iter().enumerate() {
        let pass = |a: P, b: P| {
            let m = lerp(a, b, 0.5);
            let (i, j) = cell(m);
            !solid_at.at(m).any(|k| { let (p, bb, gap) = &solid[k]; holds(bb, m) && (contains(p, m) || within(p, m, *gap)) })
                && !in_field(m)
                && !other_at.at(m).any(|k| holds(&others[k].1, m) && contains(others[k].0, m))
                && !seg_at.at(m).any(|k| alongside(a, b, segs[k].0, segs[k].1, segs[k].2 + 12.0))
                && !walls.keeps(m)
                && !(-1..=1).any(|dj| (-1..=1).any(|di| had.get(&(i + di, j + dj)).is_some_and(|v| v.iter().any(|&(s, e)| alongside(a, b, s, e, BESIDE)))))
        };
        // (A lattice track runs on past a field that isn't its, too: no break at the settlement's edge.)
        let near = |p: P| field_at.at(p).any(|k| holds(&fields[k].1, p) && within(fields[k].0, p, BY_FIELD)) || (n < pieces && by_other.at(p).any(|k| within(others[k].0, p, BY_FIELD)));
        let new = kept(&line, &pass, &near, if n < pieces { 0.0 } else { SHORTEST });
        for s in new.iter().flat_map(|t| t.windows(2)) {
            had.entry(cell(lerp(s[0], s[1], 0.5))).or_default().push((s[0], s[1]));
        }
        let (first, last) = (line[0], line[line.len() - 1]);
        runs_on.extend(new.iter().map(|t| n < pieces && (dist(t[0], first) < 0.01 || dist(t[t.len() - 1], last) < 0.01)));
        out.extend(new);
    }
    // An end short of another track or a way runs on to it; a stub leading nowhere goes.
    for (i, t) in out.iter().enumerate() {
        for q in t.windows(2) {
            seg_at.add(seg_box(q[0], q[1], 0.0), segs.len());
            segs.push((q[0], q[1], 0.0, i));
        }
    }
    let ends = |segs: &[(P, P, f64, usize)], seg_at: &Cells, gone: &[bool], i: usize, p: P, reach: f64| -> Option<P> {
        seg_at
            .at(p)
            .map(|k| segs[k])
            .filter(|s| s.3 != i && (s.3 == usize::MAX || !gone[s.3]))
            .map(|(s, e, half, _)| {
                let q = foot(p, s, e);
                (dist(p, q) - half, q)
            })
            .filter(|d| d.0 < reach)
            .min_by(|a, b| a.0.total_cmp(&b.0))
            .map(|d| d.1)
    };
    let mut gone = vec![false; out.len()];
    for i in 0..out.len() {
        for last in [false, true] {
            let p = if last { out[i][out[i].len() - 1] } else { out[i][0] };
            let Some(q) = ends(&segs, &seg_at, &gone, i, p, JOIN) else { continue };
            let clear = (1..8).map(|k| lerp(p, q, k as f64 / 8.0)).all(|m| !solid_at.at(m).any(|k| holds(&solid[k].1, m) && contains(solid[k].0, m)) && !in_field(m));
            if dist(p, q) > 1.0 && clear {
                if last { out[i].push(q) } else { out[i].insert(0, q) }
                seg_at.add(seg_box(p, q, 0.0), segs.len());
                segs.push((p, q, 0.0, i));
            }
        }
    }
    for i in (0..out.len()).filter(|&i| !runs_on[i]) {
        let (a, b) = (out[i][0], out[i][out[i].len() - 1]);
        let met = ends(&segs, &seg_at, &gone, i, a, 8.0).is_some() as usize + ends(&segs, &seg_at, &gone, i, b, 8.0).is_some() as usize;
        gone[i] = path_len(&out[i], false) < [420.0, 200.0, 0.0][met];
    }
    let mut kept = gone.iter();
    out.retain(|_| !kept.next().unwrap());
    l.tracks = out;
}

/// The nearest point to `p` of `s`-`e`.
pub(super) fn foot(p: P, s: P, e: P) -> P {
    let d = sub(e, s);
    lerp(s, e, (dot(sub(p, s), d) / dot(d, d).max(1e-9)).clamp(0.0, 1.0))
}

/// Whether a field of `fields` (with its box grown by the reach; `at` where they lie) is by `p`.
pub(super) fn by_field(fields: &[(&Vec<P>, [f64; 4])], at: &Cells, p: P) -> bool {
    at.at(p).map(|k| &fields[k]).any(|(f, b)| p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3] && within(f, p, BY_FIELD))
}

/// A field's box as `by_field` takes it.
pub(super) fn reach_box(f: &[P]) -> [f64; 4] {
    grow(bbox(f), BY_FIELD)
}

/// A track's plan zoom kind (`payload::pack_sites`): bare earth, under the buildings. (Ward byte 1: a
/// farmyard; from 2: a barn, by its roof, `Farmyard::look`.)
pub const PLAN_TRACK: u32 = 35;

/// Plan zoom polygons: each track in convex pieces, no longer than it stays straight.
pub fn plan_polys(l: &Layout, push: &mut dyn FnMut(&[P], u32)) {
    for t in &l.tracks {
        let mut a = 0;
        while a + 1 < t.len() {
            let mut b = a + 1;
            while b + 1 < t.len() && t[a + 1..=b].iter().all(|&p| seg_dist(p, t[a], t[b + 1]) < 2.0) {
                b += 1;
            }
            let d = dist(t[a], t[b]);
            if d > 0.5 {
                push(&rect(lerp(t[a], t[b], 0.5), mul(sub(t[b], t[a]), 1.0 / d), d + 3.0, TRACK_W), PLAN_TRACK);
            }
            a = b;
        }
    }
    // (Farmyards: the trodden ground, and the barn by its roof.)
    for y in &l.farmyards {
        push(&y.outline(), PLAN_TRACK | 1 << 8);
        push(&y.barn(), PLAN_TRACK | (2 + y.look as u32) << 8);
    }
}
