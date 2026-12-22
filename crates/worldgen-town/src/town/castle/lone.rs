//! The world's lone castles, laid out on the rock raised for them (`lod::crags`): the curtain along
//! its edge, a wall and a stair at each step up between the yards, round towers under tall roofs
//! at the corners, the keep on the highest yard, and the way up: over a chasm by a narrow bridge
//! (a spire castle), or along the ridge's tongue (a ridge castle).

use super::super::catalog;
use super::super::stairs::STAIR_TIER;
use super::super::wallstyle::shape_towers;
use super::super::{RoofStyle, Stair};
use super::keep::Frame;
use super::*;
use crate::lod::crags::{Crag, CragKind, STAIR_HALF};

/// The class of the ways through a lone castle's yards in its layout's roads.
pub const YARD_WAY: u8 = 3;

/// Whether `l` is a lone castle's layout.
pub fn is_lone_castle(l: &Layout) -> bool {
    l.site && l.roads.iter().any(|r| r.1 == YARD_WAY)
}

/// The bridge's width, a great castle's, and the lane's (ft).
const BRIDGE: f64 = 14.0;
const GREAT_BRIDGE: f64 = 18.0;
const LANE: f64 = 12.0;
/// The ways through the yards (ft).
const WAY: f64 = 10.0;
const HALF: f64 = 0.5 * WAY;
/// How far along a keep's hall its front door is (ft).
const DOOR: f64 = 17.5;
/// A round tower's corners.
const ROUND: usize = 14;

/// What a lone castle is laid out on.
struct Yards<'a, G: Ground> {
    site: &'a G,
    c: &'a Crag,
    /// The curtain's line (local ft), and the walls' and towers' ground, that nothing else stands on.
    ring: Vec<P>,
    towers: Vec<(P, f64)>,
    /// The ways through the yards, and half how wide each is.
    ways: Vec<(P, P, f64)>,
}

impl<G: Ground> Yards<'_, G> {
    /// The point (u, v) of the rock's frame, local.
    fn at(&self, u: f64, v: f64) -> P {
        sub(self.c.world(u, v), self.c.at)
    }

    /// Yard `k`'s line (0 the lowest).
    fn yard(&self, k: usize) -> Vec<P> {
        let (up, side) = (self.c.up, [self.c.up[1], -self.c.up[0]]);
        // (Square to a step's line, as long as makes `v` count.)
        let over = |s: &crate::lod::crags::Step| sub(up, mul(side, s.tilt));
        let mut q = self.ring.clone();
        if k > 0 {
            q = clip_plain(&q, mul(over(&self.c.steps[k - 1]), -1.0), -self.c.steps[k - 1].v);
        }
        if let Some(s) = self.c.steps.get(k) {
            q = clip_plain(&q, over(s), s.v);
        }
        q
    }

    /// Whether a footprint stands clear in yard `q`: `wall` ft in from its edge, off the towers, the
    /// ways and what is built.
    fn clear(&self, q: &[P], poly: &[P], wall: f64, built: &[Building]) -> bool {
        poly.iter().all(|p| inset_depth(q, *p) >= wall)
            && !q.iter().any(|p| inset_depth(poly, *p) > -wall)
            && self.towers.iter().all(|(t, r)| inset_depth(poly, *t) < -(r + 5.0))
            && self.ways.iter().all(|&(a, b, w)| super::super::poly_seg_dist(poly, a, b) >= w + 4.0 && !contains(poly, a))
            && built.iter().all(|b| apart_by(&b.poly, poly) >= 8.0)
            && self.site.buildable(poly)
    }

    /// The first place in yard `q` a footprint made at (middle, way it lies) stands clear, the
    /// nearest `to` first.
    fn place(&self, q: &[P], to: P, ways: &[P], wall: f64, built: &[Building], make: &dyn Fn(P, P) -> Vec<P>) -> Option<(P, P)> {
        let b = bbox(q);
        let (nx, ny) = (((b[2] - b[0]) / 6.0) as usize, ((b[3] - b[1]) / 6.0) as usize);
        let mut spots: Vec<P> = (0..=nx * ny + nx + ny).map(|k| [b[0] + 6.0 * (k % (nx + 1)) as f64, b[1] + 6.0 * (k / (nx + 1)) as f64]).filter(|p| inset_depth(q, *p) >= wall).collect();
        spots.sort_by(|x, y| dist(*x, to).total_cmp(&dist(*y, to)));
        spots.into_iter().find_map(|p| ways.iter().find(|w| self.clear(q, &make(p, **w), wall, built)).map(|w| (p, *w)))
    }
}

fn building(site: &impl Ground, poly: Vec<P>, key: Option<&str>, floors: u8) -> Building {
    Building {
        pad_ft: site.pad(&poly),
        poly,
        ward: Ward::Castle,
        func: key.and_then(catalog::index_of).map(|i| i as u16),
        residential: 4,
        name: None,
        floors,
        structure: Structure::Roofed,
        roof: None,
        // (Slate, as a castle's ranges are.)
        tint: Some(1),
        material: None,
        shape: None,
        shade: None,
        id: 0,
        parts: Vec::new(),
        keep: None,
        deck: None,
    }
}

/// The point of `a`-`b` nearest `p`.
fn nearest_on(p: P, a: P, b: P) -> P {
    let d = sub(b, a);
    lerp(a, b, (dot(sub(p, a), d) / dot(d, d).max(1e-9)).clamp(0.0, 1.0))
}

fn circle(c: P, r: f64, n: usize) -> Vec<P> {
    (0..n)
        .map(|k| {
            let a = std::f64::consts::TAU * k as f64 / n as f64;
            [c[0] + r * libm::cos(a), c[1] + r * libm::sin(a)]
        })
        .collect()
}

fn oblong(c: P, u: P, l: f64, w: f64) -> Vec<P> {
    let v = [-u[1], u[0]];
    let at = |s: f64, t: f64| add(c, add(mul(u, s), mul(v, t)));
    vec![at(-0.5 * l, -0.5 * w), at(0.5 * l, -0.5 * w), at(0.5 * l, 0.5 * w), at(-0.5 * l, 0.5 * w)]
}

/// The castle on `c` in `l` (local to its middle), its lane running to `road` (local) where there is
/// one near. (Its buildings in `l.buildings`, the keep last.)
pub(in crate::town) fn lone<G: Ground>(site: &G, c: &Crag, road: Option<P>, prng: &mut Pcg32, l: &mut Layout) {
    let style = l.wall_style.castle();
    let spire = c.kind == CragKind::Spire;
    let mut y = Yards { site, c, ring: Vec::new(), towers: Vec::new(), ways: Vec::new() };
    y.ring = c.ring.iter().map(|q| y.at(q[0], q[1])).collect();
    let n = y.ring.len();
    let front = c.ring[0][1];
    let gate = y.at(0.0, front);
    // The curtain, its gatehouse in the middle of the front.
    let mut corners = vec![(gate, true)];
    corners.extend((1..=n).map(|k| (y.ring[k % n], false)));
    let (walls, mut towers, gate_towers) = wall_pieces(&corners, true, style.spacing);
    // (The front's own corners stand beside the gate's towers.)
    towers.retain(|t| gate_towers.iter().all(|g| dist(*g, *t) >= 34.0));
    // Round towers of rooms under tall roofs on some of its corners: most of a spire castle's, one in
    // two of a ridge's, of different girths; the curtain runs into them.
    let mut rounds: Vec<Building> = Vec::new();
    let mut odd = prng.below(2) as usize;
    let back = y.at(0.0, c.ring.iter().map(|q| q[1]).fold(f64::MIN, f64::max));
    towers.retain(|t| {
        let corner = y.ring.iter().any(|q| dist(*q, *t) < 0.5);
        odd += 1;
        // (A ridge castle's keep stands at its far end.)
        let tip = !spire && dist(*t, back) < 90.0;
        // (Nor half up a step.)
        let q = c.local(add(*t, c.at));
        let split = c.steps.iter().any(|s| (q[1] - s.at(q[0])).abs() < 28.0);
        if !corner || tip || split || !(if spire { odd % 4 != 0 } else { odd % 2 == 0 }) {
            return true;
        }
        let r = [12.5, 15.0, 15.0, 17.5][prng.below(4) as usize] + if c.great { 2.5 } else { 0.0 };
        let at = add(*t, mul(*t, -3.0 / len(*t).max(1.0)));
        let mut b = building(site, circle(at, r, ROUND), Some("castle_tower"), 3 + prng.below(3) as u8);
        b.pad_ft = site.height(at) as f32;
        b.roof = Some(RoofStyle::Cone);
        rounds.push(b);
        y.towers.push((at, r));
        false
    });
    let mut pieces: Vec<Vec<P>> = walls;
    for b in &rounds {
        pieces = pieces.iter().flat_map(|w| cut_out(w, &b.poly)).collect();
    }
    l.walls.extend(pieces);
    y.towers.extend(towers.iter().map(|t| (*t, 11.0)).chain(gate_towers.iter().map(|t| (*t, 15.0))));
    // A wall along each step between two yards, open where its stair comes up, a tower to each side.
    let mut foot = add(gate, mul(c.up, 34.0));
    y.ways.push((gate, foot, HALF));
    for (k, s) in c.steps.iter().enumerate() {
        let (lo, hi) = c.across(s);
        let off = STAIR_HALF + 1.0 + 11.0;
        for (end, side) in [(lo, -1.0), (hi, 1.0)] {
            let by = s.u + side * off;
            let line = vec![y.at(end, s.at(end)), y.at(by, s.at(by))];
            let mut line = vec![line];
            for b in &rounds {
                line = line.iter().flat_map(|w| cut_out(w, &b.poly)).collect();
            }
            l.walls.extend(line);
            let t = y.at(by, s.at(by));
            towers.push(t);
            y.towers.push((t, 11.0));
        }
        let v = s.at(s.u);
        let (a, b) = (y.at(s.u, v - s.run()), y.at(s.u, v));
        l.stairs.push(Stair { pts: vec![a, b], width: 2.0 * STAIR_HALF, rise: s.rise as f32, flight: k as u32 });
        let from = y.at(s.u, v - s.run() - 12.0);
        let on = y.at(s.u, v + 22.0);
        y.ways.extend([(foot, from, HALF), (from, a, HALF), (a, b, STAIR_HALF + 2.0), (b, on, HALF)]);
        foot = on;
    }
    l.gate_towers.extend(gate_towers);
    l.towers.extend(towers.iter().copied());
    shape_towers(l, &style, &towers, [0.0, 0.0], true);
    l.castles.push(([0.0, 0.0], c.radius()));
    // The keep on the highest yard, as far back as it goes.
    let top = c.steps.len();
    let high = y.yard(top);
    let side = [c.up[1], -c.up[0]];
    let kept = lone_keep(&y, &high, if spire { centroid(&high) } else { back }, side, foot, prng);
    let mut built: Vec<Building> = Vec::new();
    if let Some(k) = &kept {
        // (The way on to the keep's front.)
        // (Its front door is on its hall's long side, some way in from the end nearer the way: the
        // hall's screens passage. To the nearest of its walls where a tower stands between.)
        let body = &k.parts[0].poly;
        let door = (0..body.len())
            .filter(|&i| dist(body[i], body[(i + 1) % 4]) >= dist(body[(i + 1) % 4], body[(i + 2) % 4]))
            .flat_map(|i| [(body[i], body[(i + 1) % 4]), (body[(i + 1) % 4], body[i])])
            .map(|(a, b)| {
                // (A little out from it, clear of the wall.)
                let at = lerp(a, b, (DOOR / dist(a, b)).min(0.5));
                let out = sub(lerp(a, b, 0.5), centroid(body));
                add(at, mul(out, 7.0 / len(out).max(1.0)))
            })
            .min_by(|a, b| dist(*a, foot).total_cmp(&dist(*b, foot)))
            .filter(|d| super::super::poly_seg_dist(&k.poly, foot, *d) >= HALF + 0.5);
        let m = k.poly.len();
        let to = door.or_else(|| (0..m).map(|i| nearest_on(foot, k.poly[i], k.poly[(i + 1) % m])).min_by(|a, b| dist(*a, foot).total_cmp(&dist(*b, foot)))).unwrap_or(foot);
        let to = if door.is_some() { to } else { lerp(to, foot, (6.0 / dist(to, foot).max(6.0)).min(1.0)) };
        y.ways.push((foot, to, HALF));
        built.push(k.clone());
    }
    // What stands free in the yards: a chapel by the keep, a hall where a middle yard has room, then
    // stables and a smithy near the gate and a barracks.
    let axes = [side, c.up];
    let stand = |k: usize, key: &str, l: f64, w: f64, floors: u8, to: P, built: &mut Vec<Building>| {
        let q = y.yard(k);
        for f in [1.0, 0.84, 0.7] {
            let (l, w) = (5.0 * crate::core::round(f * l / 5.0), 5.0 * crate::core::round(f * w / 5.0));
            if let Some((p, u)) = y.place(&q, to, &axes, 11.0, built, &|p, u| oblong(p, u, l, w)) {
                built.push(building(site, oblong(p, u, l, w), Some(key), floors));
                return;
            }
        }
    };
    let g = if c.great { 1.25 } else { 1.0 };
    let mid = |k: usize| centroid(&y.yard(k));
    let past = |k: usize, s: f64| add(mid(k), mul(side, s * 400.0));
    let turn = if prng.next_f64() < 0.5 { 1.0 } else { -1.0 };
    stand(top, "chapel", 40.0 * g, 25.0 * g, 1, past(top, turn), &mut built);
    if top >= 2 {
        stand(1, "hall", 70.0 * g, 35.0 * g, 2, past(1, -turn), &mut built);
        stand(1, "library", 35.0 * g, 25.0 * g, 2, past(1, turn), &mut built);
    }
    stand(0, "stables", 45.0 * g, 25.0, 1, past(0, turn), &mut built);
    stand(0, "barracks", 55.0 * g, 25.0 * g, 2, past(0, -turn), &mut built);
    stand(0, "blacksmith", 30.0, 20.0, 1, past(0, turn), &mut built);
    if c.great {
        stand(1, "barracks", 55.0, 30.0, 2, past(1, turn), &mut built);
        stand(0, "armorer", 35.0, 25.0, 2, past(0, turn), &mut built);
        stand(0, "alehouse", 40.0, 25.0, 2, past(0, -turn), &mut built);
    }
    // Ranges along the curtain in what is left of each yard.
    let from = l.buildings.len();
    let mut all: Vec<Building> = rounds;
    all.extend(built);
    l.buildings.extend(all.iter().cloned());
    let lanes: Vec<(P, P)> = y.ways.iter().map(|w| (w.0, w.1)).collect();
    for k in 0..=top {
        let q = y.yard(k);
        let had = l.buildings.len();
        // (Clear of the buildings above by hand: `ranges` counts only its own sides'.)
        let open = vec![false; q.len()];
        ranges(site, &q, &open, None, &[gate], &y.towers, &[], &lanes, &[], None, Ward::Castle, RANGE, had, prng, l);
        let mut i = 0;
        l.buildings.retain(|b| {
            i += 1;
            // (Only along the curtain, not both sides of the walls between.)
            i <= had || inset_depth(&y.ring, centroid(&b.poly)) < 32.0 && all.iter().all(|o| apart_by(&o.poly, &b.poly) >= 8.0)
        });
    }
    for b in &mut l.buildings[from + all.len()..] {
        b.floors = 1 + prng.below(2) as u8;
        b.residential = 1;
    }
    // (The keep last, as every castle's is.)
    if let Some(i) = l.buildings.iter().position(|b| b.keep.is_some()) {
        let k = l.buildings.remove(i);
        l.buildings.push(k);
    }
    l.plazas.push(Plaza { pts: y.ring.clone(), kind: PlazaKind::Bailey, spot: super::super::places::Spot::None });
    // The ways: through the yards, the bridge or the tongue, and down to the road.
    let mut line: Vec<P> = Vec::new();
    for &(a, b, _) in &y.ways {
        if line.last().is_none_or(|p| dist(*p, a) > 0.5) {
            line.push(a);
        }
        line.push(b);
    }
    l.roads.push((line, YARD_WAY, WAY));
    let mut down: Vec<P> = c.approach().iter().map(|p| sub(*p, c.at)).collect();
    if let Some(r) = road {
        down.push(r);
    }
    down.insert(0, gate);
    l.roads.push((down, 2, LANE));
    if spire {
        let w = if c.great { GREAT_BRIDGE } else { BRIDGE };
        let (a, b) = (y.at(0.0, c.brow - 12.0), y.at(0.0, front - 4.0));
        let deck = oblong(lerp(a, b, 0.5), c.up, dist(a, b), w);
        l.bridges.push(deck.clone());
        l.spans.push((deck, c.level as f32 + 0.5));
    }
    debug_assert!(l.tier < STAIR_TIER);
}

/// A lone castle's keep in yard `q`, near `to`, as big as fits: a spire castle's a great hall and its
/// cross range, one great spire at its end and lesser ones at its corners; a ridge castle's a tower
/// house between two round towers, a great round tower behind it.
fn lone_keep<G: Ground>(y: &Yards<G>, q: &[P], to: P, side: P, foot: P, prng: &mut Pcg32) -> Option<Building> {
    let spire = y.c.kind == CragKind::Spire;
    let rolls: [f64; 3] = std::array::from_fn(|_| prng.next_f64());
    let flip = if prng.next_f64() < 0.5 { 1.0 } else { -1.0 };
    let big = if y.c.great { 1.5 } else { 1.0 };
    // (Its front, the frame's low `t`, toward the stair.)
    let toward = |u: P| dot([-u[1], u[0]], y.c.up) >= 0.0;
    let ways: Vec<P> = [mul(side, flip), mul(side, -flip), y.c.up, mul(y.c.up, -1.0)].into_iter().filter(|u| toward(*u) || dot(*u, side).abs() < 0.5).collect();
    for f in [1.25, 1.1, 1.0, 0.9, 0.8, 0.7, 0.6] {
        let f = f * big;
        let mut fr = Frame { parts: Vec::new() };
        if spire {
            let l = sq(f * (75.0 + 25.0 * rolls[0]), 45.0);
            let w = (10.0 * crate::core::round(f * (32.0 + 8.0 * rolls[1]) / 10.0)).max(30.0);
            let (hl, hw) = (0.5 * l, 0.5 * w);
            fr.rect(-hl, hl, -hw, hw, PartKind::Body);
            // The cross range, both sides.
            let ww = sq(f * 25.0, 15.0);
            let s0 = -hl + 5.0 * crate::core::round((0.38 + 0.1 * rolls[2]) * l / 5.0);
            let out = sq(f * 22.0, 10.0);
            fr.rect(s0, s0 + ww, hw - 5.0, hw + out, PartKind::Wing);
            fr.rect(s0, s0 + ww, -hw - out, -hw + 5.0, PartKind::Wing);
            let d = |v: f64| (crate::core::round(f * v / 5.0) as u32).max(3);
            let great = 2 * (crate::core::round(f * 42.0 / 10.0) as u32).max(3);
            fr.tower(hl, 0.0, 1.0, 1.0, great, true);
            let small = d(20.0);
            fr.tower(-hl, -hw, -1.0, -1.0, small, true);
            fr.tower(-hl, hw, -1.0, 1.0, d(26.0), true);
            fr.tower(s0, hw + out, -1.0, 1.0, small.max(3), true);
            fr.tower(s0 + ww, -hw - out, 1.0, -1.0, small, true);
        } else {
            let l = sq(f * (60.0 + 15.0 * rolls[0]), 45.0);
            let w = (10.0 * crate::core::round(f * (36.0 + 6.0 * rolls[1]) / 10.0)).max(30.0);
            let (hl, hw) = (0.5 * l, 0.5 * w);
            fr.rect(-hl, hl, -hw, hw, PartKind::Body);
            let d = (crate::core::round(f * 22.0 / 5.0) as u32).max(4);
            fr.tower(-hl, -hw, -1.0, -1.0, d, true);
            fr.tower(hl, -hw, 1.0, -1.0, d, true);
            let great = 2 * (crate::core::round(f * 48.0 / 10.0) as u32).max(3);
            fr.tower(-hl + 5.0 * crate::core::round(l * (0.35 + 0.3 * rolls[2]) / 5.0), hw + 5.0, 1.0, 1.0, great, true);
        }
        let shape = |p: P, u: P| -> Vec<Vec<P>> {
            let v = [-u[1], u[0]];
            fr.parts.iter().map(|(q, _)| q.iter().map(|s| add(p, add(mul(u, s[0]), mul(v, s[1])))).collect()).collect()
        };
        // (Its room by the hull; its outline once it has a place.)
        let room = |p: P, u: P| hull(shape(p, u).concat());
        let free = |p: P, u: P| {
            let h = room(p, u);
            y.clear(q, &h, 10.0, &[]) && !contains(&h, foot) && super::super::poly_seg_dist(&h, foot, foot) >= 10.0
        };
        let b = bbox(q);
        let (nx, ny) = (((b[2] - b[0]) / 8.0) as usize + 1, ((b[3] - b[1]) / 8.0) as usize + 1);
        let mut spots: Vec<P> = (0..nx * ny).map(|k| [b[0] + 8.0 * (k % nx) as f64, b[1] + 8.0 * (k / nx) as f64]).filter(|p| inset_depth(q, *p) >= 25.0).collect();
        spots.sort_by(|a, b| dist(*a, to).total_cmp(&dist(*b, to)));
        let Some((p, u)) = spots.iter().find_map(|&p| ways.iter().find(|u| free(p, **u)).map(|u| (p, *u))) else { continue };
        let polys = shape(p, u);
        let Some(poly) = union_outline(&polys) else { continue };
        let mut k = building(y.site, poly, Some("castle"), if y.c.great { 5 } else { 4 });
        k.tint = None;
        k.parts = polys.into_iter().zip(&fr.parts).map(|(poly, (_, kind))| Part { poly, kind: *kind }).collect();
        k.keep = Some(if spire { KeepKind::T } else { KeepKind::Great });
        return Some(k);
    }
    None
}
