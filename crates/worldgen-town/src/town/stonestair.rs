//! Built stone stairs up to a castle: straight flights of cut treads the stair's whole width, low walls with a
//! coping either side, and level landings at the foot, at the head, at each turn and part way up a long climb.
//! Two are built so: a lone castle's, from one yard up to the next or to its inner gate (`climb`), and the way up
//! to a town castle's gate where it is steep enough for steps (`along`). A stair is planned once per layout, its
//! treads' line in heights too, so every chunk it crosses raises or cuts its squares to the same line.
//! Where the rock is too steep for one (`lost`) the climb is steps cut in it as it lies (`hewn`): no walls, no landings.

use super::{Layout, Stair};
use super::geom::*;
use super::stairs::{Profile, StairParams, TREAD, runs};

/// The walls' thickness: a broad stair's, an ordinary one's, a single square's plain kerb (ft).
const WALL: [f64; 3] = [1.5, 1.0, 0.75];
/// How deep a landing is (ft), and a broad stair's.
const LANDING: f64 = 5.0;
const BROAD_LANDING: f64 = 7.5;
/// The longest flight without a landing on a way that follows the ground (ft).
const FLIGHT: f64 = 27.5;
/// A stair from here up is a broad one (ft).
pub const BROAD: f64 = 15.0;
/// Two flights nearer than this (over a level landing) are one climb (`flights`; ft).
const ONE_CLIMB: f64 = 12.0;
/// Where the grade beside a wall is judged from: this far past it (ft).
const BESIDE: f64 = 2.5;
/// Gentler than this a stretch between landings is paved, without steps.
const PAVED: f64 = 0.11;
/// Runs of steps this near on one way are one climb (ft).
const CLIMBS_APART: f64 = 25.0;
/// How far past a climb's ends its landing goes on, in search of level ground (ft).
const SETTLE: usize = 16;
/// The grade flights keep to by leaving out landings, that of those between short ones, and the steepest a stair is
/// built at.
const STEEP: f64 = 0.8;
const TIGHT: f64 = 0.85;
const STEEPEST: f64 = 1.0;
/// How far the ground just past a stair's end may lie off it (ft).
const MEETS: f64 = 0.5;
/// The way starts at the landing by the gate when its last steps end within this of it (ft).
const TO_GATE: f64 = 35.0;

/// A stretch of a stair: a flight (`treads` over 0) or a landing, by its ends along the line and its height there.
#[derive(Clone, Copy, Debug)]
pub struct Part {
    pub s: [f64; 2],
    pub z: [f64; 2],
    pub treads: u16,
    /// How far it stands over the ground beside its left wall and its right (going up; ft), by its lower end
    /// and by its upper.
    pub drop: [[f32; 2]; 2],
}

impl Part {
    /// Whether it goes down on the way up the stair.
    pub fn down(&self) -> bool {
        self.z[1] < self.z[0]
    }
}

#[derive(Clone, Debug)]
pub struct StoneStair {
    /// Its middle line from the foot up (world ft).
    pub line: Vec<P>,
    /// The width of its treads, clear between the walls (ft; whole squares), and each wall's thickness (0: `hewn`).
    pub width: f64,
    pub wall: f64,
    pub parts: Vec<Part>,
    /// A ruined castle's: treads and walls broken away.
    pub worn: bool,
}

impl StoneStair {
    pub fn half(&self) -> f64 {
        0.5 * self.width
    }

    /// Half its width with its walls (ft).
    pub fn reach(&self) -> f64 {
        self.half() + self.wall
    }

    /// Steps cut in the rock: its squares lie as the ground does.
    pub fn is_hewn(&self) -> bool {
        self.wall == 0.0
    }

    pub fn len(&self) -> f64 {
        path_len(&self.line, false)
    }

    pub fn is_empty(&self) -> bool {
        self.parts.is_empty()
    }

    /// The point `s` ft up it and the way it runs there (a unit).
    pub fn at(&self, s: f64) -> (P, P) {
        point(&self.line, s)
    }

    /// The line from `s0` to `s1`, its turns with it.
    pub fn stretch(&self, s0: f64, s1: f64) -> Vec<P> {
        let cum = cumulative(&self.line);
        let mut out = vec![self.at(s0).0];
        out.extend((1..self.line.len() - 1).filter(|&k| cum[k] > s0 + 1e-6 && cum[k] < s1 - 1e-6).map(|k| self.line[k]));
        out.push(self.at(s1).0);
        out
    }

    /// How far up it a point lies and how far aside of its line, if it is on it or its walls.
    pub fn on(&self, p: P) -> Option<(f64, f64)> {
        self.within(p, self.reach())
    }

    /// `on`, as far as `reach` ft aside.
    pub fn within(&self, p: P, reach: f64) -> Option<(f64, f64)> {
        let (mut best, mut s0) = (None, 0.0);
        let last = self.line.len() - 2;
        for (k, w) in self.line.windows(2).enumerate() {
            let d = dist(w[0], w[1]).max(1e-9);
            let u = mul(sub(w[1], w[0]), 1.0 / d);
            let t = dot(sub(p, w[0]), u);
            if !(k == 0 && t < 0.0 || k == last && t > d) {
                let t = t.clamp(0.0, d);
                let aside = dist(p, add(w[0], mul(u, t)));
                if aside <= reach && best.is_none_or(|b: (f64, f64)| aside < b.1) {
                    best = Some((s0 + t, aside));
                }
            }
            s0 += d;
        }
        best
    }

    /// The part `s` ft up it.
    pub fn part(&self, s: f64) -> usize {
        self.parts.partition_point(|q| q.s[1] < s).min(self.parts.len() - 1)
    }

    /// Its height `s` ft up it (ft above datum): the treads' line, level over a landing.
    pub fn z(&self, s: f64) -> f64 {
        let q = &self.parts[self.part(s)];
        q.z[0] + (q.z[1] - q.z[0]) * ((s - q.s[0]) / (q.s[1] - q.s[0]).max(1e-9)).clamp(0.0, 1.0)
    }

    /// Whether ground shaped by hand has levelled one of its flights: the whole stair is gone then, a street again. By
    /// the stair's own reach, so every chunk and tile it meets answers the same.
    pub fn levelled(&self, world: &crate::World, t0: &crate::t0::T0) -> bool {
        let edits = &world.file.edits;
        if !crate::ground::shapes(edits) {
            return false;
        }
        let Some(by) = crate::ground::Shaper::new(edits, t0, grow(bbox(&self.line), self.reach()), 5.0) else { return false };
        let z = |s: f64, z: f64| {
            let p = self.at(s).0;
            by.at_point(p[0], p[1], z as f32, f32::MIN) as f64
        };
        self.parts.iter().filter(|q| q.treads > 0).any(|q| {
            let was = q.z[1] - q.z[0];
            (z(q.s[1], q.z[1]) - z(q.s[0], q.z[0])) * was.signum() < 0.5 * was.abs()
        })
    }

    /// Its climbs as the layout's steps (`Layout::stairs`), numbered from `flight`: flights with no more than a
    /// landing between them are one.
    pub fn flights(&self, mut flight: u32) -> Vec<Stair> {
        climbs(&self.parts)
            .into_iter()
            .map(|(a, b)| {
                let (a, b) = (&self.parts[a], &self.parts[b]);
                flight += 1;
                let mut pts = self.stretch(a.s[0], b.s[1]);
                if a.down() {
                    pts.reverse();
                }
                Stair { pts, width: self.width, rise: (b.z[1] - a.z[0]).abs() as f32, flight: flight - 1, stone: true }
            })
            .collect()
    }

    /// The middle lines of its two walls between `s0` and `s1`, left (going up) then right.
    pub fn walls(&self, s0: f64, s1: f64) -> [Vec<P>; 2] {
        let line = self.stretch(s0, s1);
        let off = self.half() + 0.5 * self.wall;
        [offset(&line, off), offset(&line, -off)]
    }
}

/// A line moved `d` ft to the left of the way it runs, its turns mitred.
pub fn offset(line: &[P], d: f64) -> Vec<P> {
    let way = |k: usize| unit(sub(line[k + 1], line[k]));
    (0..line.len())
        .map(|k| {
            let (a, b) = (way(k.max(1) - 1), way(k.min(line.len() - 2)));
            let n = [-(a[1] + b[1]), a[0] + b[0]];
            // (Half the turn's cosine, squared, is what the mitre is longer by.)
            add(line[k], mul(n, d / (0.5 * dot(n, n)).max(0.5)))
        })
        .collect()
}

fn point(line: &[P], s: f64) -> (P, P) {
    let cum = cumulative(line);
    let k = cum.partition_point(|&c| c <= s).clamp(1, line.len() - 1);
    let d = (cum[k] - cum[k - 1]).max(1e-9);
    (lerp(line[k - 1], line[k], ((s - cum[k - 1]) / d).clamp(0.0, 1.0)), unit(sub(line[k], line[k - 1])))
}

/// First and last part of each climb: flights one way (up, or down) with no more than a landing between them.
fn climbs(parts: &[Part]) -> Vec<(usize, usize)> {
    let mut out: Vec<(usize, usize)> = Vec::new();
    for (k, q) in parts.iter().enumerate().filter(|q| q.1.treads > 0) {
        match out.last_mut() {
            Some(c) if q.s[0] - parts[c.1].s[1] <= ONE_CLIMB && q.down() == parts[c.1].down() => c.1 = k,
            _ => out.push((k, k)),
        }
    }
    out
}

fn wall_of(width: f64) -> f64 {
    WALL[if width >= BROAD { 0 } else if width > 5.0 { 1 } else { 2 }]
}

/// Half as wide as a stair of a width is with its walls (ft).
pub fn reach_of(width: f64) -> f64 {
    0.5 * width + wall_of(width)
}

fn landing(width: f64) -> f64 {
    if width >= BROAD { BROAD_LANDING } else { LANDING }
}

fn stair(line: Vec<P>, width: f64, stretches: Vec<([f64; 2], [f64; 2])>, height: &dyn Fn(P) -> f64) -> StoneStair {
    let mut out = StoneStair { line, width, wall: wall_of(width), parts: Vec::new(), worn: false };
    let aside = out.reach() + BESIDE;
    for (s, z) in stretches.into_iter().filter(|q| q.0[1] - q.0[0] > 1e-6) {
        let long = s[1] - s[0];
        // (Steps down as well: a way up may dip.)
        let treads = if (z[1] - z[0]).abs() >= PAVED * long { crate::core::round(long / TREAD).max(1.0) as u16 } else { 0 };
        // (A little in from its ends, off the bank it climbs.)
        let within = (0.3 * long).min(4.0);
        let drop = [s[0] + within, s[1] - within].map(|at| {
            let (p, u) = out.at(at);
            let left = mul([-u[1], u[0]], aside);
            let top = z[0] + (z[1] - z[0]) * (at - s[0]) / long;
            [(top - height(add(p, left))) as f32, (top - height(sub(p, left))) as f32]
        });
        out.parts.push(Part { s, z, treads, drop });
    }
    // (Each side one even face: where two parts meet they stand as high.)
    for k in 1..out.parts.len() {
        for side in 0..2 {
            let mean = 0.5 * (out.parts[k - 1].drop[1][side] + out.parts[k].drop[0][side]);
            out.parts[k - 1].drop[1][side] = mean;
            out.parts[k].drop[0][side] = mean;
        }
    }
    out
}

/// Whether a stair and its walls lie clear of the layout's walls, towers and buildings.
pub fn clear(st: &StoneStair, l: &Layout) -> bool {
    let near = grow(bbox(&st.line), st.reach() + 30.0);
    let r = st.reach();
    st.line.windows(2).all(|s| {
        l.walls.iter().flat_map(|w| w.windows(2)).filter(|w| boxes_meet(bbox(w), near)).all(|w| seg_seg_dist(s[0], s[1], w[0], w[1]) >= r + 4.0)
            && l.towers.iter().map(|t| (t, 11.0)).chain(l.gate_towers.iter().map(|t| (t, 15.0))).chain(l.extra_towers.iter().map(|t| (&t.0, if t.1 { 15.0 } else { 11.0 }))).all(|(t, tr)| seg_dist(*t, s[0], s[1]) >= r + tr)
            && l.buildings.iter().filter(|b| boxes_meet(bbox(&b.poly), near)).all(|b| super::poly_seg_dist(&b.poly, s[0], s[1]) >= r + 0.25)
    })
}

/// Whether a street or a lane comes to a stair from the side, between its ends: it would end at the stair's wall.
pub fn crossed(st: &StoneStair, l: &Layout) -> bool {
    let long = st.len();
    l.roads.iter().filter(|r| r.1 >= 3).flat_map(|r| [r.0[0], r.0[r.0.len() - 1]]).any(|q| st.within(q, st.reach() + 5.0).is_some_and(|(s, _)| s > LANDING && s < long - LANDING))
}

/// Whether two stairs run into one another.
pub fn meet(a: &StoneStair, b: &StoneStair) -> bool {
    a.line.windows(2).any(|s| b.line.windows(2).any(|t| seg_seg_dist(s[0], s[1], t[0], t[1]) < a.reach() + b.reach() + 1.0))
}

/// A stair straight up from `a` to `b` built between two levels, a landing past each end (`foot`, `head` ft deep)
/// and, over `rest` ft, one half way up. `height`: the ground's.
pub fn climb(a: P, b: P, width: f64, (foot, head, rest): (f64, f64, f64), height: &dyn Fn(P) -> f64) -> StoneStair {
    let u = unit(sub(b, a));
    // (Longer at its foot where the ground there lies lower than the step alone: no steeper than one in two.)
    let mut a = a;
    for _ in 0..3 {
        let need = 2.0 * (height(add(b, mul(u, head))) - height(sub(a, mul(u, foot)))) + rest - dist(a, b);
        a = sub(a, mul(u, need.clamp(0.0, 10.0)));
    }
    let line = vec![sub(a, mul(u, foot)), add(b, mul(u, head))];
    let (z0, z1) = (height(line[0]), height(line[1]));
    let (s0, s3) = (foot, foot + dist(a, b));
    let mid = 0.5 * (s0 + s3);
    let (s1, s2, z) = (mid - 0.5 * rest, mid + 0.5 * rest, 0.5 * (z0 + z1));
    stair(line, width, vec![([0.0, s0], [z0, z0]), ([s0, s1], [z0, z]), ([s1, s2], [z, z]), ([s2, s3], [z, z1]), ([s3, s3 + head], [z1, z1])], height)
}

/// The climbs of a way judged for steps: its runs of steps, those with no more than `CLIMBS_APART` between them one.
pub fn climbs_of(p: &Profile, prm: &StairParams) -> Vec<[f64; 2]> {
    let mut out: Vec<[f64; 2]> = Vec::new();
    let up = |a: f64, b: f64| p.h_at(b) > p.h_at(a);
    for (s0, s1, _) in runs(p, prm) {
        match out.last_mut() {
            // (Not up one side and down the other.)
            Some(c) if s0 - c[1] <= CLIMBS_APART && up(c[0], c[1]) == up(s0, s1) => c[1] = s1,
            _ => out.push([s0, s1]),
        }
    }
    out
}

/// Steps cut in the rock up a climb (`climbs_of`) as it lies.
pub fn hewn(p: &Profile, climb: [f64; 2], width: f64, height: &dyn Fn(P) -> f64) -> StoneStair {
    let mut out = StoneStair { line: p.line.clone(), width, wall: 0.0, parts: Vec::new(), worn: false };
    out.line = out.stretch(climb[0], climb[1]);
    if height(out.line[0]) > height(out.line[out.line.len() - 1]) {
        out.line.reverse();
    }
    let long = out.len();
    let z = [0.0, long].map(|s| height(out.at(s).0));
    out.parts.push(Part { s: [0.0, long], z, treads: crate::core::round(long / TREAD).max(1.0) as u16, drop: [[0.0; 2]; 2] });
    out
}

/// Whether a stair stands so far over the ground beside it, or lies so far under it, that it no longer goes up the hill
/// but through it or past it: more than `LOST` ft off the mean of its two sides, or `SLOT` ft off both where both are paved.
pub fn lost(st: &StoneStair, l: &Layout, height: &dyn Fn(P) -> f64) -> bool {
    let aside = st.reach() + BESIDE;
    let paved = |q: P| l.roads.iter().any(|(pts, class, w)| *class >= 3 && pts.windows(2).any(|s| seg_dist(q, s[0], s[1]) < 0.5 * w));
    let n = crate::core::ceil(st.len() / TREAD) as usize;
    (0..=n).any(|k| {
        let s = st.len() * k as f64 / n as f64;
        let (p, u) = st.at(s);
        let out = mul([-u[1], u[0]], aside);
        let (a, b) = (add(p, out), sub(p, out));
        let (l, r) = (st.z(s) - height(a), st.z(s) - height(b));
        (0.5 * (l + r)).abs() > LOST || l * r > 0.0 && l.abs().min(r.abs()) > SLOT && paved(a) && paved(b)
    })
}

/// How far a stair's end may move out past its climb for a gentler one (ft), and by how much at a time.
const FURTHER: f64 = 40.0;
const STEP: f64 = 5.0;
/// A landing part way up where a whole one would make its flights too steep (ft).
const SHORT: f64 = 3.5;
/// How far a stair's end may be cut into a slope, or built up on it, to meet the ground past it (ft).
const SUNK: f64 = 2.0;
/// `lost`: past this off the ground beside it a stair is not built, and past this in the middle of a street (ft).
const LOST: f64 = 17.0;
const SLOT: f64 = 4.0;

/// The landings part way up: whole ones no more than `FLIGHT` apart, or short ones where that is too steep.
#[derive(Clone, Copy, PartialEq)]
enum Rests {
    Whole,
    Short,
}

/// The stair up a climb (`climbs_of`) of a way judged for steps: a landing at each end, out to where the ground is
/// level enough to walk on, at each turn and between flights. Where the climb is too short or too steep for its
/// landings, it starts lower down the way and goes on further past the top, cut into it, as little as will do. `gate`:
/// a castle's gate where the way starts, which the stair goes on to if that is near. `free`: whether there is room for
/// a stair. None: too steep, or no room for it.
pub fn along(p: &Profile, prm: &StairParams, climb: [f64; 2], gate: bool, width: f64, height: &dyn Fn(P) -> f64, free: &dyn Fn(&StoneStair) -> bool) -> Option<StoneStair> {
    let deep = landing(width);
    let on = |s: f64| height(point(&p.line, s).0);
    // (Out from an end of the climb while the ground still falls or rises there.)
    let settle = |s: f64, way: f64| {
        let far = (0..=SETTLE).map(|k| s + way * k as f64).take_while(|s| (0.0..=p.len).contains(s));
        let level = |s: f64| (on((s + 4.0 * way).clamp(0.0, p.len)) - on(s)).abs() <= 1.0;
        far.clone().find(|&s| level(s)).or(far.last()).unwrap_or(s)
    };
    let at_gate = gate && climb[0] <= TO_GATE;
    let from = if at_gate { 0.0 } else { settle((climb[0] - deep).max(p.ends[0].min(climb[0])), -1.0) };
    let to = settle((climb[1] + deep).min((p.len - p.ends[1]).max(climb[1])), 1.0);
    // (Not onto a crossing.)
    let crossings = || p.s.iter().zip(&p.level).filter(|q| *q.1).map(|q| *q.0);
    let least = crossings().filter(|s| *s <= climb[0]).fold(p.ends[0].min(from), f64::max);
    let most = crossings().filter(|s| *s >= climb[1]).fold((p.len - p.ends[1]).max(to), f64::min);
    let (from, to) = (from.max(least), to.min(most));
    if to <= from || crossings().any(|s| s > from && s < to) {
        return None;
    }
    let up = on(to) > on(from);
    // Its ends moved out by so many steps (0: a landing out to the climb itself), those at the top dearer.
    let steps = (FURTHER / STEP) as usize + 1;
    let mut moves: Vec<(usize, usize)> = (0..=steps).flat_map(|a| (0..=steps).map(move |b| (a, b))).filter(|m| !at_gate || m.0 <= 1).collect();
    moves.sort_by_key(|&(a, b)| if up { (2 * a + 3 * b, a) } else { (3 * a + 2 * b, b) });
    let ends = |(a, b): (usize, usize)| {
        let out = |k: usize| STEP * (k.max(1) - 1) as f64;
        let (s0, s1) = ((from - out(a)).max(least), (to + out(b)).min(most));
        (s0, s1, if a == 0 { (climb[0] - s0).max(deep) } else { deep }, if b == 0 { (s1 - climb[1]).max(deep) } else { deep })
    };
    let fits = |rests: Rests, m: (usize, usize)| {
        let (s0, s1, l0, l1) = ends(m);
        laid(p, prm, [s0, s1], [l0, l1], (at_gate, rests), width, height).filter(|st| free(st))
    };
    [Rests::Whole, Rests::Short].into_iter().find_map(|r| moves.iter().find_map(|&m| fits(r, m)))
}

/// `along`, from `from` to `to` ft along the way, with landings so long at its two ends.
fn laid(p: &Profile, prm: &StairParams, [from, to]: [f64; 2], [mut foot, mut head]: [f64; 2], (at_gate, rests): (bool, Rests), width: f64, height: &dyn Fn(P) -> f64) -> Option<StoneStair> {
    let deep = landing(width);
    if to - from < foot + head + deep {
        return None;
    }
    let whole = StoneStair { line: p.line.clone(), width, wall: 0.0, parts: Vec::new(), worn: false };
    let mut line = whole.stretch(from, to);
    let mut gate_at = at_gate.then_some(false);
    if height(line[0]) > height(line[line.len() - 1]) {
        line.reverse();
        (foot, head) = (head, foot);
        gate_at = at_gate.then_some(true);
    }
    let long = path_len(&line, false);
    let ground = |s: f64| height(point(&line, s).0);
    // (Its foot and its head within a step of the ground a walk goes on over, cut into a slope or built up on it: a
    // crossing may hang on the hill. Not at a gate, whose sill is level.)
    let end = |s: f64, way: f64| {
        let (q, u) = point(&line, s);
        let past = height(add(q, mul(u, 4.0 * way)));
        let z = ground(s);
        let to = z.clamp(past - MEETS, past + MEETS);
        ((to - z).abs() <= SUNK).then_some(to)
    };
    let z0 = if gate_at == Some(false) { ground(0.0) } else { end(0.0, -1.0)? };
    let z1 = if gate_at == Some(true) { ground(long) } else { end(long, 1.0)? };
    // The landings that must be: the ends', the turns'.
    let mut level: Vec<[f64; 2]> = vec![[0.0, foot]];
    let cum = cumulative(&line);
    for k in 1..line.len() - 1 {
        let (a, b) = (unit(sub(line[k], line[k - 1])), unit(sub(line[k + 1], line[k])));
        let cos = dot(a, b);
        if cos < 0.5 {
            return None;
        }
        let half = (reach_of(width) * crate::core::sqrt((1.0 - cos) / (1.0 + cos)) + 0.5).max(0.5 * deep);
        level.push([cum[k] - half, cum[k] + half]);
    }
    level.push([long - head, long]);
    // (Two that meet are one.)
    let mut joined: Vec<[f64; 2]> = Vec::new();
    for l in level {
        match joined.last_mut() {
            Some(j) if l[0] - j[1] < 2.0 * TREAD => j[1] = l[1],
            _ => joined.push(l),
        }
    }
    let n = joined.len();
    let z_of = |k: usize, l: &[f64; 2]| if k == 0 { z0 } else if k == n - 1 { z1 } else { ground(0.5 * (l[0] + l[1])) };
    let mut out: Vec<([f64; 2], [f64; 2])> = Vec::new();
    for (k, l) in joined.iter().enumerate() {
        let z = z_of(k, l);
        out.push((*l, [z, z]));
        let Some(next) = joined.get(k + 1) else { break };
        // Flights as long as each other, a landing between.
        let gap = next[0] - l[1];
        let up = (z_of(k + 1, next) - z).abs();
        let rest = if rests == Rests::Short { SHORT } else { deep };
        let m = crate::core::ceil((gap + rest) / (FLIGHT + rest)).max(1.0);
        let steepest = match rests {
            Rests::Whole => STEEP,
            Rests::Short => TIGHT,
        };
        if up > steepest * (gap - (m - 1.0) * rest) {
            return None;
        }
        // (A climb steeper than the ground's own flights goes straight; a gentle one keeps to the ground.)
        let straight = up > 0.5 * gap;
        let run = (gap - (m - 1.0) * rest) / m;
        let (mut s, mut z) = (l[1], z);
        for j in 0..m as usize {
            let last = j + 1 == m as usize;
            let end = if last { next[0] } else { s + run };
            let to = if last { z_of(k + 1, next) } else if straight { z + (z_of(k + 1, next) - z) / (m - j as f64) } else { ground(end + 0.5 * rest) };
            out.push(([s, end], [z, to]));
            if !last {
                out.push(([end, end + rest], [to, to]));
            }
            (s, z) = (end + rest, to);
        }
    }
    // (None of its flights steeper than the whole may be, following the ground.)
    if out.iter().any(|(s, z)| (z[1] - z[0]).abs() > STEEPEST * (s[1] - s[0])) {
        return None;
    }
    let mut made = stair(line, width, out, height);
    // (A climb too low for steps is paved.)
    let low: Vec<(usize, usize)> = climbs(&made.parts).into_iter().filter(|&(a, b)| (made.parts[b].z[1] - made.parts[a].z[0]).abs() < prm.min_rise).collect();
    for (a, b) in low {
        made.parts[a..=b].iter_mut().for_each(|q| q.treads = 0);
    }
    made.parts.iter().any(|q| q.treads > 0).then_some(made)
}
