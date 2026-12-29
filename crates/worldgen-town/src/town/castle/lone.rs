//! The world's lone castles, laid out on the rock raised for them (`lod::crags`): the curtain along
//! its edge, a wall and a stair at each step up between the yards, round towers under tall roofs
//! at the corners, the keep on the highest yard, and the way up: over a chasm by a narrow bridge
//! (a spire castle), or along the ridge's tongue (a ridge castle).
//!
//! The other kinds share all that, each with its own keep and yard: a stronghold's two great towers and
//! the hall between them stand in the curtain on the drop; a hold's hall is set into its cliff, a carved
//! gate beside it; a water castle has a round great tower, a causeway broken by a gate islet, and a
//! quay behind; a ringed fortress an inner ring within the outer; an abbey its temple and cloister
//! (`abbey`); an old castle mismatched towers and a corner fallen away. One drawn by hand (`Drawn`) has
//! its curtain on the outline drawn, on the ground as it lies.

use super::super::catalog;
use super::super::stairs::STAIR_TIER;
use super::super::wallstyle::shape_towers;
use super::super::RoofStyle;
use super::super::stonestair;
use super::keep::Frame;
use super::*;
use crate::lod::crags::{Crag, CragKind, ISLET, STAIR_LANDING};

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
/// How far the paving at a stair's two ends reaches (ft).
const APRON: f64 = 12.0;
/// How far along a keep's hall its front door is (ft).
const DOOR: f64 = 17.5;
/// A round tower's corners.
const ROUND: usize = 14;

/// What a castle of a kind drawn by hand asks for besides its outline and main gate.
#[derive(Clone, Debug, Default)]
pub(in crate::town) struct Drawn {
    /// Its other gates (local ft: the middles of their sides).
    pub gates: Vec<P>,
    pub no_keep: bool,
    pub no_yard: bool,
    /// Buildings drawn in its yard (local ft).
    pub built: Vec<Vec<P>>,
}

/// What a lone castle is laid out on.
struct Yards<'a, G: Ground> {
    site: &'a G,
    c: &'a Crag,
    /// The layout's own middle (world ft).
    origin: P,
    /// What stands in the yards already: an inner ring, buildings drawn by hand.
    blocked: Vec<Vec<P>>,
    /// The curtain's line (local ft), and the walls' and towers' ground, that nothing else stands on.
    ring: Vec<P>,
    towers: Vec<(P, f64)>,
    /// The ways through the yards, and half how wide each is.
    ways: Vec<(P, P, f64)>,
}

impl<G: Ground> Yards<'_, G> {
    /// The point (u, v) of the rock's frame, local.
    fn at(&self, u: f64, v: f64) -> P {
        sub(self.c.world(u, v), self.origin)
    }

    /// Yard `k`'s line (0 the lowest).
    fn yard(&self, k: usize) -> Vec<P> {
        if let (Some(i), 1) = (&self.c.inner, k) {
            return i.ring.iter().map(|q| self.at(q[0], q[1])).collect();
        }
        let (up, side) = (self.c.up, [self.c.up[1], -self.c.up[0]]);
        // (Square to a step's line, as long as makes `v` count.)
        let over = |s: &crate::lod::crags::Step| sub(up, mul(side, s.tilt));
        // (One drawn by hand has no steps: all one yard.)
        let k = k.min(self.c.steps.len());
        let m = self.at(0.0, 0.0);
        let mut q = self.ring.clone();
        if k > 0 {
            let o = over(&self.c.steps[k - 1]);
            q = clip_plain(&q, mul(o, -1.0), -self.c.steps[k - 1].v - dot(o, m));
        }
        if let Some(s) = self.c.steps.get(k) {
            q = clip_plain(&q, over(s), s.v + dot(over(s), m));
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
            // (An inner ring's own yard is inside it.)
            && self.blocked.iter().all(|b| apart_by(b, poly) >= 24.0 || contains(b, centroid(q)) && inset_depth(b, q[0]) > -0.5)
            && self.site.buildable(poly)
    }

    /// The shortest way from `a` to `b` in yard `q` clear of what is built and the towers: straight, or
    /// round one corner.
    fn thread(&self, q: &[P], a: P, b: P, built: &[Building]) -> Option<Vec<P>> {
        let clear = |a: P, b: P| {
            built.iter().all(|o| super::super::poly_seg_dist(&o.poly, a, b) >= HALF + 1.5) && self.towers.iter().all(|(t, r)| seg_dist(*t, a, b) >= r + HALF)
        };
        if clear(a, b) {
            return Some(vec![a, b]);
        }
        let r = bbox(q);
        let (nx, ny) = (((r[2] - r[0]) / 10.0) as usize + 1, ((r[3] - r[1]) / 10.0) as usize + 1);
        (0..nx * ny)
            .map(|k| [r[0] + 10.0 * (k % nx) as f64, r[1] + 10.0 * (k / nx) as f64])
            .filter(|p| inset_depth(q, *p) >= 14.0 && clear(a, *p) && clear(*p, b))
            .min_by(|p, o| (dist(a, *p) + dist(*p, b)).total_cmp(&(dist(a, *o) + dist(*o, b))))
            .map(|p| vec![a, p, b])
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

/// The ring's side at the back, across the middle line: its first corner's place in `ring`.
fn back_side(ring: &[P]) -> Option<usize> {
    let n = ring.len();
    (1..n).filter(|&k| ring[k][0] > 0.0 && ring[(k + 1) % n][0] <= 0.0).max_by(|&a, &b| ring[a][1].total_cmp(&ring[b][1]))
}

/// The castle on `c` in `l` (local to `origin`, world ft), its lane running to `road` (local) where
/// there is one near. (Its buildings in `l.buildings`, the keep last.) `drawn`: one drawn by hand.
pub(in crate::town) fn lone<G: Ground>(site: &G, c: &Crag, origin: P, road: Option<P>, drawn: Option<&Drawn>, prng: &mut Pcg32, l: &mut Layout) {
    use CragKind::*;
    let style = l.wall_style.castle();
    let mut y = Yards { site, c, origin, blocked: Vec::new(), ring: Vec::new(), towers: Vec::new(), ways: Vec::new() };
    y.ring = c.ring.iter().map(|q| y.at(q[0], q[1])).collect();
    y.blocked = c.inner.iter().map(|i| i.ring.iter().map(|q| y.at(q[0], q[1])).collect()).collect();
    y.blocked.extend(drawn.iter().flat_map(|d| d.built.iter().cloned()));
    let middle = y.at(0.0, 0.0);
    let keepless = drawn.is_some_and(|d| d.no_keep);
    let n = y.ring.len();
    let front = c.ring[0][1];
    let gate = y.at(0.0, front);
    // The curtain, its gatehouse in the middle of the front.
    let mut corners = vec![(gate, true)];
    // (More: a water castle's to its quay, those drawn by hand; each on a side long enough.)
    let mut more: Vec<(usize, P)> = drawn.iter().flat_map(|d| d.gates.iter()).filter_map(|g| (1..n).find(|&k| seg_dist(*g, y.ring[k], y.ring[(k + 1) % n]) < 1.0).map(|k| (k, *g))).collect();
    if c.kind == Water && more.is_empty() && let Some(k) = back_side(&c.ring) {
        more.push((k, lerp(y.ring[k], y.ring[(k + 1) % n], 0.5)));
    }
    more.retain(|(k, _)| dist(y.ring[*k], y.ring[(*k + 1) % n]) >= 72.0);
    more.dedup_by_key(|g| g.0);
    for k in 1..=n {
        corners.push((y.ring[k % n], false));
        corners.extend(more.iter().filter(|g| g.0 == k).map(|g| (g.1, true)));
    }
    let (walls, mut towers, mut gate_towers) = wall_pieces(&corners, true, style.spacing);
    // A stronghold's towers and hall, a hold's hall, stand in the line of the curtain itself.
    let fixed = if keepless { None } else { set_keep(&y, &more, prng) };
    // Where the curtain is down or was never built: a hold's side by the cliff, an old castle's fallen
    // corner.
    let mut gaps: Vec<Vec<P>> = fixed.iter().map(|k| hull(k.poly.clone())).collect();
    if c.kind == Face && drawn.is_none() {
        let (a, b) = (1.5 * c.radius(), c.ring[4][1]);
        gaps.push(vec![y.at(-a, b - 3.0), y.at(a, b - 3.0), y.at(a, b + 60.0), y.at(-a, b + 60.0)]);
    }
    let fallen = (c.kind == Patched).then(|| {
        let k = (3..n - 1).max_by(|&a, &b| c.sheer(c.ring[a]).total_cmp(&c.sheer(c.ring[b]))).unwrap_or(n / 2);
        y.ring[k]
    });
    gaps.extend(fallen.map(|f| circle(f, 38.0, 12)));
    towers.retain(|t| fixed.iter().all(|k| apart_by(&k.poly, &circle(*t, 11.0, 8)) >= 12.0) && fallen.is_none_or(|f| dist(f, *t) > 46.0));
    // (The front's own corners stand beside the gate's towers.)
    towers.retain(|t| gate_towers.iter().all(|g| dist(*g, *t) >= 34.0));
    // Round towers of rooms under tall roofs on some of its corners: most of a spire castle's, one in
    // two of a ridge's, of different girths; the curtain runs into them.
    let mut rounds: Vec<Building> = Vec::new();
    let mut odd = prng.below(2) as usize;
    let back = y.at(0.0, c.ring.iter().map(|q| q[1]).fold(f64::MIN, f64::max));
    let roomy = |odd: usize| match c.kind {
        Spire => odd % 4 != 0,
        Ridge | Abbey => odd % 2 == 0,
        Twin | Water => true,
        Face | Ringed => odd % 3 == 0,
        Patched => odd % 4 != 1,
    };
    towers.retain(|t| {
        let corner = y.ring.iter().any(|q| dist(*q, *t) < 0.5);
        odd += 1;
        // (A ridge castle's keep stands at its far end.)
        let tip = c.kind == Ridge && dist(*t, back) < 90.0;
        // (Nor half up a step.)
        let q = c.local(add(*t, origin));
        let split = c.steps.iter().any(|s| (q[1] - s.at(q[0])).abs() < if c.great { 38.0 } else { 28.0 })
            // (Nor against a hold's cliff.)
            || c.kind == Face && drawn.is_none() && q[1] > c.ring[4][1] - 30.0;
        if !corner || tip || split || !roomy(odd) {
            return true;
        }
        let r = if c.kind == Abbey { 12.5 } else { [12.5, 15.0, 15.0, 17.5][prng.below(4) as usize] } + if c.great { 2.5 } else { 0.0 };
        let out = sub(*t, middle);
        let at = add(*t, mul(out, if c.great && c.kind == Water { -6.0 } else { -3.0 } / len(out).max(1.0)));
        // (An old castle's are of every age: square, eight-sided, round.)
        let (poly, r) = match (c.kind, odd % 4) {
            (Patched, 2) => (oblong(at, mul(out, 1.0 / len(out).max(1.0)), 2.0 * r, 2.0 * r), 1.3 * r),
            (Patched, 3) => (circle(at, r + 2.5, 8), r + 2.5),
            _ => (circle(at, r, ROUND), r),
        };
        let floors = if c.kind == Abbey { 2 + prng.below(2) } else { 3 + prng.below(3) } as u8;
        let mut b = building(site, poly, Some("castle_tower"), floors);
        b.pad_ft = site.height(at) as f32;
        b.roof = Some(if matches!(c.kind, Ringed | Face) || c.kind == Patched && odd % 4 == 2 { RoofStyle::Battlements } else { RoofStyle::Cone });
        rounds.push(b);
        y.towers.push((at, r));
        false
    });
    let mut pieces: Vec<Vec<P>> = walls;
    for q in rounds.iter().map(|b| &b.poly).chain(&gaps) {
        pieces = pieces.iter().flat_map(|w| cut_out(w, q)).collect();
    }
    l.walls.extend(pieces);
    y.towers.extend(towers.iter().map(|t| (*t, 11.0)).chain(gate_towers.iter().map(|t| (*t, 15.0))));
    // A wall along each step between two yards, open where its stair comes up, a tower to each side.
    // (Each stair's foot and head, its width, how deep the landing at its head is.)
    let mut stairs_at: Vec<(P, P, f64, f64)> = Vec::new();
    let mut foot = add(gate, mul(c.up, 34.0));
    y.ways.push((gate, foot, HALF));
    for s in c.steps.iter() {
        let (lo, hi) = c.across(s);
        // (The towers beside it stand square to the wall, which may run aslant: clear of the stair to their corners, and
        // of the squares they take past them.)
        let slant = (s.at(s.u + 10.0) - s.at(s.u)).abs() / 10.0;
        let off = stonestair::reach_of(c.stair_width()) + 1.0 + 11.0 * (1.0 + slant) / crate::core::sqrt(1.0 + slant * slant);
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
        stairs_at.push((a, b, c.stair_width(), 8.0));
        let from = y.at(s.u, v - s.run() - 12.0);
        let on = y.at(s.u, v + 22.0);
        y.ways.extend([(foot, from, HALF), (from, a, HALF), (a, b, stonestair::reach_of(c.stair_width()) + 1.0), (b, on, HALF)]);
        foot = on;
    }
    // The inner ring of a ringed fortress, its gate round from the outer one: the way in runs between the
    // two walls, then up a stair.
    if let Some(i) = &c.inner {
        let q = &y.blocked[0];
        let (g, out) = i.gate();
        let mut corners = vec![(lerp(q[0], q[1], 0.5), true)];
        corners.extend((1..=q.len()).map(|k| (q[k % q.len()], false)));
        let (walls, mut inside, gates) = wall_pieces(&corners, true, style.spacing);
        inside.retain(|t| gates.iter().all(|g| dist(*g, *t) >= 34.0));
        let mut pieces = walls;
        let mut k = 0;
        let mid = centroid(q);
        inside.retain(|t| {
            k += 1;
            if k % 3 == 0 {
                return true;
            }
            let r = if c.great { 17.5 } else { 12.5 };
            let at = add(*t, mul(sub(mid, *t), 3.0 / dist(mid, *t).max(1.0)));
            let mut b = building(site, circle(at, r, ROUND), Some("castle_tower"), 4 + (k % 2) as u8);
            b.pad_ft = site.height(at) as f32;
            b.roof = Some(RoofStyle::Cone);
            rounds.push(b);
            y.towers.push((at, r));
            false
        });
        for b in &rounds {
            pieces = pieces.iter().flat_map(|w| cut_out(w, &b.poly)).collect();
        }
        l.walls.extend(pieces);
        y.towers.extend(inside.iter().map(|t| (*t, 11.0)).chain(gates.iter().map(|t| (*t, 15.0))));
        towers.extend(inside);
        gate_towers.extend(gates);
        let at = |d: f64| y.at(g[0] + d * out[0], g[1] + d * out[1]);
        let (from, to) = if i.rise > 0.0 { i.stair() } else { (30.0, 16.0) };
        let (a, b, on) = (at(from), at(to), at(-30.0));
        if i.rise > 0.0 {
            // (Its landing ends before the gatehouse, whose passage is no broader than an ordinary stair.)
            stairs_at.push((a, b, c.stair_width().min(15.0), STAIR_LANDING));
        }
        y.ways.extend([(foot, at(from + 14.0), HALF), (at(from + 14.0), a, HALF), (a, b, stonestair::reach_of(c.stair_width()) + 1.0), (b, on, HALF)]);
        foot = on;
    }
    for (a, b, width, head) in stairs_at {
        let rest = if dist(a, b) > 30.0 - STAIR_LANDING { STAIR_LANDING } else { 0.0 };
        let st = stonestair::climb(a, b, width, (STAIR_LANDING, head, rest), &|p| site.height(p));
        l.stairs.extend(st.flights(l.stairs.len() as u32));
        l.stone_stairs.push(st);
    }
    // (Walks to a hold's carved gate, a water castle's quay, the other gates.)
    let main = foot;
    let mut walks: Vec<Vec<P>> = Vec::new();
    if c.kind == Face && drawn.is_none() {
        let (u, b) = (carved(c), c.ring[4][1]);
        walks.push(vec![main, y.at(u, b - 62.0), y.at(u, b + 1.0)]);
    }
    for (k, g) in &more {
        let out = sub(lerp(y.ring[*k], y.ring[(*k + 1) % n], 0.5), middle);
        let u = mul(out, 1.0 / len(out).max(1.0));
        // (Round the keep, which stands in the middle.)
        let inside = add(*g, mul(u, -30.0));
        let aside = y.at(0.62 * c.ring.iter().map(|q| q[0]).fold(0.0, f64::max), 0.0);
        walks.push(if contains(&circle(middle, 60.0, 8), lerp(inside, main, 0.5)) { vec![main, aside, inside, *g] } else { vec![main, inside, *g] });
    }
    let aside = y.ways.len()..y.ways.len() + walks.iter().map(|w| w.len() - 1).sum::<usize>();
    y.ways.extend(walks.iter().flat_map(|w| w.windows(2).map(|s| (s[0], s[1], HALF))));
    l.gate_towers.extend(gate_towers.iter().copied());
    l.towers.extend(towers.iter().copied());
    shape_towers(l, &style, &towers, middle, true);
    l.castles.push((middle, c.radius()));
    // The keep on the highest yard, as far back as it goes.
    let top = if c.inner.is_some() { 1 } else { c.steps.len() };
    let high = y.yard(top);
    let side = [c.up[1], -c.up[0]];
    let mut built: Vec<Building> = Vec::new();
    // (An abbey's temple and cloister first: its abbot's tower goes where there is room.)
    let crypt = if c.kind == Abbey { abbey(&y, foot, prng, &mut built) } else { None };
    y.blocked.extend(crypt.map(|(p, _)| circle(p, 14.0, 8)));
    // (And the ground before the temple's door open.)
    let porch = built.first().filter(|_| c.kind == Abbey).map(|t| {
        let body = t.parts.first().map_or(&t.poly, |p| &p.poly);
        let door = lerp(body[0], body[body.len() - 1], 0.5);
        let out = sub(door, lerp(body[1], body[2], 0.5));
        let out = mul(out, 1.0 / len(out).max(1.0));
        (add(door, mul(out, 34.0)), add(door, mul(out, 7.0)))
    });
    y.blocked.extend(porch.map(|(p, _)| circle(p, 6.0, 6)));
    let kept = fixed.or_else(|| if keepless { None } else { lone_keep(&y, &high, if c.kind == Ridge { back } else { centroid(&high) }, side, foot, &built, prng) });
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
        // (Round what stands between, an abbey's temple and cloister.)
        if built.is_empty() {
            y.ways.push((foot, to, HALF));
        } else if let Some(w) = y.thread(&high, foot, to, &built) {
            walks.push(w);
        }
        built.push(k.clone());
    }
    // The way on to an abbey's west door.
    if let Some((before, at)) = porch {
        // (Clear of the keep too, pushed last.)
        if let Some(w) = y.thread(&high, foot, before, &built) {
            y.ways.extend(w.windows(2).map(|s| (s[0], s[1], HALF)).chain([(before, at, HALF)]));
        }
        y.ways.extend(walks.iter().flat_map(|w| w.windows(2).map(|s| (s[0], s[1], HALF))));
    }
    // What stands free in the yards: a chapel by the keep, a hall where a middle yard has room, then
    // stables and a smithy near the gate and a barracks.
    let axes = [side, c.up];
    let stand = |k: usize, key: &str, l: f64, w: f64, floors: u8, to: P, built: &mut Vec<Building>| {
        let q = y.yard(k.min(top));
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
    let yards: &[(usize, &str, f64, f64, u8, f64)] = match c.kind {
        Spire | Ridge => &[],
        Twin | Face => &[(0, "chapel", 40.0, 25.0, 1, 1.0), (0, "stables", 45.0, 25.0, 1, -1.0), (0, "barracks", 55.0, 25.0, 2, -1.0), (0, "blacksmith", 30.0, 20.0, 1, 1.0)],
        Water => &[(0, "hall", 60.0, 30.0, 2, 1.0), (0, "chapel", 35.0, 25.0, 1, -1.0), (0, "barracks", 45.0, 25.0, 2, -1.0), (0, "stables", 40.0, 25.0, 1, 1.0), (0, "blacksmith", 30.0, 20.0, 1, 1.0)],
        Ringed => &[
            (1, "chapel", 40.0, 25.0, 1, 1.0),
            (1, "hall", 55.0, 30.0, 2, -1.0),
            (0, "stables", 50.0, 25.0, 1, 1.0),
            (0, "barracks", 60.0, 25.0, 2, -1.0),
            (0, "blacksmith", 35.0, 25.0, 1, 1.0),
            (0, "alehouse", 40.0, 30.0, 2, -1.0),
            (0, "armorer", 35.0, 25.0, 2, 1.0),
            (0, "bakery", 30.0, 25.0, 1, -1.0),
            (0, "warehouse", 45.0, 25.0, 1, 1.0),
        ],
        Abbey => &[(0, "library", 40.0, 25.0, 2, 1.0), (0, "healer", 40.0, 25.0, 1, -1.0), (0, "stables", 40.0, 25.0, 1, 1.0), (0, "brewery", 35.0, 25.0, 1, -1.0), (0, "bakery", 30.0, 20.0, 1, 1.0)],
        Patched => &[(1, "hall", 75.0, 30.0, 2, 1.0), (1, "chapel", 35.0, 25.0, 1, -1.0), (0, "stables", 45.0, 25.0, 1, 1.0), (0, "barracks", 50.0, 25.0, 2, -1.0), (0, "blacksmith", 30.0, 20.0, 1, 1.0)],
    };
    if drawn.is_some_and(|d| d.no_yard) {
        // (Its walls and keep alone.)
    } else if matches!(c.kind, Spire | Ridge) {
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
    } else {
        for (i, &(k, key, l, w, floors, to)) in yards.iter().enumerate() {
            // (All round the yards, not in two heaps.)
            let k = k.min(top);
            let a = turn * to * (0.5 + 0.7 * i as f64);
            let at = y.at(0.8 * c.radius() * libm::sin(a), -0.8 * c.radius() * libm::cos(a));
            stand(k, key, l * g, w * g, floors, if k == 0 { at } else { past(k, turn * to) }, &mut built);
        }
        if c.great {
            for i in 0..5 {
                let a = 1.1 * i as f64 + 0.3;
                stand(0, ["barracks", "carpenter", "armorer", "stables", "alehouse"][i], 45.0, 25.0, 2, y.at(0.75 * c.radius() * libm::sin(a), -0.75 * c.radius() * libm::cos(a)), &mut built);
            }
            // (And what a great household keeps in the midst of its yard.)
            for (i, (key, l, w)) in [("hall", 70.0, 35.0), ("bathhouse", 45.0, 35.0), ("warehouse", 55.0, 30.0), ("bowyer", 35.0, 25.0), ("library", 45.0, 30.0), ("bakery", 35.0, 25.0), ("cooper", 35.0, 25.0)].into_iter().enumerate() {
                let a = 0.9 * i as f64 + 0.7;
                stand(0, key, l, w, 2, y.at(0.42 * c.radius() * libm::sin(a), -0.42 * c.radius() * libm::cos(a)), &mut built);
            }
        }
    }
    // Ranges along the curtain in what is left of each yard.
    let from = l.buildings.len();
    let mut all: Vec<Building> = rounds;
    all.extend(built);
    l.buildings.extend(all.iter().cloned());
    let lanes: Vec<(P, P)> = y.ways.iter().map(|w| (w.0, w.1)).collect();
    let gate_at: Vec<P> = std::iter::once(gate).chain(more.iter().map(|g| g.1)).collect();
    for k in 0..=top {
        if drawn.is_some_and(|d| d.no_yard) {
            break;
        }
        let q = y.yard(k);
        let had = l.buildings.len();
        // (Clear of the buildings above by hand: `ranges` counts only its own sides'.)
        let open = vec![false; q.len()];
        ranges(site, &q, &open, None, &gate_at, &y.towers, &[], &lanes, &[], None, Ward::Castle, RANGE, had, prng, l);
        let mut i = 0;
        l.buildings.retain(|b| {
            i += 1;
            // (Only along the curtain, not both sides of the walls between.)
            let mid = centroid(&b.poly);
            let along = inset_depth(if c.inner.is_some() { &q } else { &y.ring }, mid) < 32.0;
            // (A hold's cliff and the old castle's fallen corner want none; nor what stands there already.)
            let off = c.kind == Face && drawn.is_none() && c.local(add(mid, origin))[1] > c.ring[4][1] - 45.0 || fallen.is_some_and(|f| dist(f, mid) < 60.0);
            i <= had || along && !off && y.blocked.iter().skip(if k == 1 { c.inner.iter().len() } else { 0 }).all(|o| apart_by(o, &b.poly) >= 24.0) && all.iter().all(|o| apart_by(&o.poly, &b.poly) >= 8.0)
        });
    }
    for b in &mut l.buildings[from + all.len()..] {
        b.floors = 1 + prng.below(2) as u8;
        b.residential = 1;
    }
    // An old castle's range by its fallen corner has lost its roof.
    if let Some(f) = fallen
        && let Some(b) = l.buildings[from + all.len()..].iter_mut().min_by(|a, b| dist(centroid(&a.poly), f).total_cmp(&dist(centroid(&b.poly), f)))
    {
        b.structure = Structure::Ruin;
        b.residential = catalog::RUINED as u8;
    }
    // (The keep last, as every castle's is.)
    if let Some(i) = l.buildings.iter().position(|b| b.keep.is_some()) {
        let k = l.buildings.remove(i);
        l.buildings.push(k);
    }
    l.plazas.push(Plaza { pts: y.ring.clone(), kind: PlazaKind::Bailey, spot: super::super::places::Spot::None });
    // The ways: through the yards, the bridge or the tongue, and down to the road.
    let mut lines: Vec<Vec<P>> = Vec::new();
    for &(a, b, _) in y.ways.iter().enumerate().filter(|w| !aside.contains(&w.0)).map(|w| w.1) {
        match lines.last_mut() {
            Some(l) if dist(l[l.len() - 1], a) <= 0.5 => l.push(b),
            _ => lines.push(vec![a, b]),
        }
    }
    l.roads.extend(lines.into_iter().map(|w| (w, YARD_WAY, WAY)));
    // (Paved the whole width of a stair at its foot and its head, wherever the way comes to it.)
    for st in &l.stone_stairs {
        for (s, way) in [(0.0, -1.0), (st.len(), 1.0)] {
            let (at, u) = st.at(s);
            let w = (2.0 * st.reach()).max(WAY);
            l.roads.push((vec![at, add(at, mul(u, way * (APRON - 0.5 * w).max(1.0)))], YARD_WAY, w));
        }
    }
    l.roads.extend(walks.into_iter().map(|w| (w, YARD_WAY, WAY)));
    if drawn.is_some() {
        return;
    }
    if let Some((at, dir)) = crypt {
        l.entrances.push(super::super::Entrance { at, dir, kind: crate::under::UnderKind::Crypt, id: 0 });
    }
    if c.kind == Face {
        l.entrances.push(super::super::Entrance { at: y.at(carved(c), c.ring[4][1] + 13.0), dir: c.up, kind: crate::under::UnderKind::Dungeon, id: 0 });
    }
    let mut down: Vec<P> = c.approach().iter().map(|p| sub(*p, origin)).collect();
    if let Some(r) = road {
        down.push(r);
    }
    down.insert(0, gate);
    l.roads.push((down, 2, LANE));
    let w = if c.great { GREAT_BRIDGE } else { BRIDGE };
    let mut span = |v0: f64, v1: f64, w: f64, top: f64| {
        let deck = oblong(y.at(0.0, 0.5 * (v0 + v1)), c.up, v1 - v0, w);
        l.bridges.push(deck.clone());
        l.spans.push((deck, top as f32));
    };
    let behind = c.ring.iter().map(|q| q[1]).fold(f64::MIN, f64::max);
    match c.kind {
        Spire => span(c.brow - 12.0, front - 4.0, w, c.level + 0.5),
        // (The causeway, shore to islet and islet to gate; the quay behind.)
        Water => {
            let i = c.islet();
            span(c.brow - 10.0, i - ISLET + 5.0, w, c.level + 0.5);
            span(i + ISLET - 5.0, front - 4.0, w, c.level + 0.5);
            let t = y.at(ISLET - 9.0, i);
            l.towers.push(t);
            shape_towers(l, &style, &[t], middle, true);
            if let Some((_, g)) = more.first() {
                let q = c.local(add(*g, origin));
                let deck = oblong(y.at(q[0], q[1] + 42.0), c.up, 84.0, 14.0);
                l.bridges.push(deck.clone());
                l.spans.push((deck, c.level as f32 + 0.5));
            }
        }
        // (A landing at the foot of the rock, where the water is.)
        Twin => {
            if let Some(water) = c.water
                && let Some(v) = (0..60).map(|k| behind + 20.0 + 5.0 * k as f64).find(|v| site.height(y.at(0.0, *v)) < water - 1.0)
            {
                span(v - 14.0, v + 56.0, 14.0, water + 3.0);
            }
        }
        _ => {}
    }
    debug_assert!(l.tier < STAIR_TIER);
}

/// A lone castle's keep in yard `q`, near `to`, as big as fits: a spire castle's a great hall and its
/// cross range, one great spire at its end and lesser ones at its corners; a ridge castle's a tower
/// house between two round towers, a great round tower behind it.
fn lone_keep<G: Ground>(y: &Yards<G>, q: &[P], to: P, side: P, foot: P, built: &[Building], prng: &mut Pcg32) -> Option<Building> {
    let rolls: [f64; 3] = std::array::from_fn(|_| prng.next_f64());
    let flip = if prng.next_f64() < 0.5 { 1.0 } else { -1.0 };
    let big = if y.c.great { 1.5 } else { 1.0 };
    // (Its front, the frame's low `t`, toward the stair.)
    let toward = |u: P| dot([-u[1], u[0]], y.c.up) >= 0.0;
    let ways: Vec<P> = [mul(side, flip), mul(side, -flip), y.c.up, mul(y.c.up, -1.0)].into_iter().filter(|u| toward(*u) || dot(*u, side).abs() < 0.5).collect();
    // (Last, in a yard too small for its own: a tower house.)
    for (kind, f) in [1.25, 1.1, 1.0, 0.9, 0.8, 0.7, 0.6].map(|f| (y.c.kind, f)).into_iter().chain([(CragKind::Abbey, 1.0)]) {
        let f = f * big;
        let fr = lone_frame(kind, f, &rolls);
        let shape = |p: P, u: P| -> Vec<Vec<P>> {
            let v = [-u[1], u[0]];
            fr.parts.iter().map(|(q, _)| q.iter().map(|s| add(p, add(mul(u, s[0]), mul(v, s[1])))).collect()).collect()
        };
        // (Its room by the hull; its outline once it has a place.)
        let room = |p: P, u: P| hull(shape(p, u).concat());
        let free = |p: P, u: P| {
            let h = room(p, u);
            y.clear(q, &h, if kind == CragKind::Ridge { 15.0 } else { 10.0 }, built) && !contains(&h, foot) && super::super::poly_seg_dist(&h, foot, foot) >= 10.0
        };
        let b = bbox(q);
        let (nx, ny) = (((b[2] - b[0]) / 8.0) as usize + 1, ((b[3] - b[1]) / 8.0) as usize + 1);
        let mut spots: Vec<P> = (0..nx * ny).map(|k| [b[0] + 8.0 * (k % nx) as f64, b[1] + 8.0 * (k / nx) as f64]).filter(|p| inset_depth(q, *p) >= 20.0).collect();
        spots.sort_by(|a, b| dist(*a, to).total_cmp(&dist(*b, to)));
        let Some((p, u)) = spots.iter().find_map(|&p| ways.iter().find(|u| free(p, **u)).map(|u| (p, *u))) else { continue };
        let polys = shape(p, u);
        let Some(poly) = union_outline(&polys) else { continue };
        let mut k = building(y.site, poly, Some("castle"), if y.c.great { 5 } else { 4 });
        k.tint = None;
        k.parts = polys.into_iter().zip(&fr.parts).map(|(poly, (_, kind))| Part { poly, kind: *kind }).collect();
        k.keep = Some(match y.c.kind {
            CragKind::Spire => KeepKind::T,
            CragKind::Water | CragKind::Abbey => KeepKind::Plain,
            _ => KeepKind::Great,
        });
        return Some(k);
    }
    None
}

/// Where across a hold's cliff its carved gate is (u).
fn carved(c: &Crag) -> f64 {
    0.68 * c.ring[3][0]
}

/// The keep of a kind that stands in the line of the curtain's back: a stronghold's two great towers and
/// the hall between them, a hold's hall against its cliff with a round tower at each front corner.
/// Another's: None.
fn set_keep<G: Ground>(y: &Yards<G>, gates: &[(usize, P)], prng: &mut Pcg32) -> Option<Building> {
    let c = y.c;
    let twin = c.kind == CragKind::Twin;
    if !twin && c.kind != CragKind::Face {
        return None;
    }
    let e = back_side(&c.ring)?;
    if gates.iter().any(|g| g.0 == e) {
        return None;
    }
    let (a, b) = (c.ring[e], c.ring[(e + 1) % c.ring.len()]);
    let long = dist(a, b);
    // (Along the side as it runs, its yard side the frame's low `t`.)
    let along = mul(sub(b, a), -1.0 / long.max(1.0));
    let out = [-along[1], along[0]];
    let (u, v) = (sub(y.at(along[0], along[1]), y.at(0.0, 0.0)), sub(y.at(out[0], out[1]), y.at(0.0, 0.0)));
    let roll = prng.next_f64();
    let mut f = 1.0;
    while f > 0.45 {
        let big = f * if c.great { 1.45 } else { 1.0 };
        let mut fr = Frame { parts: Vec::new() };
        let l = 10.0 * crate::core::round((if twin { 0.5 } else { 0.44 } * f * long) / 10.0).max(5.0);
        let w = 10.0 * crate::core::round(big * (42.0 + 6.0 * roll) / 10.0).max(3.0);
        let (hl, hw) = (0.5 * l, 0.5 * w);
        fr.rect(-hl, hl, -hw, hw, PartKind::Body);
        let deep = if twin {
            let ww = 10.0 * crate::core::round(big * 26.0 / 10.0).max(2.0);
            fr.rect(-0.5 * ww, 0.5 * ww, -hw - sq(big * 16.0, 10.0), -hw + 5.0, PartKind::Wing);
            let d = 2 * (crate::core::round(big * 63.0 / 10.0) as u32).max(3);
            fr.tower(-hl, 0.0, -1.0, 1.0, d, true);
            fr.tower(hl, 0.0, 1.0, 1.0, d, true);
            // (The hall's outer wall just past the curtain's line.)
            hw - 3.0
        } else {
            let d = 2 * (crate::core::round(big * 26.0 / 10.0) as u32).max(2);
            fr.tower(-hl, -hw, -1.0, -1.0, d, true);
            fr.tower(hl, -hw, 1.0, -1.0, d, true);
            // (Its back well into the rock.)
            hw - 14.0
        };
        let m = [0.5 * (a[0] + b[0]) - deep * out[0], 0.5 * (a[1] + b[1]) - deep * out[1]];
        let p = y.at(m[0], m[1]);
        let polys: Vec<Vec<P>> = fr.parts.iter().map(|(q, _)| q.iter().map(|s| add(p, add(mul(u, s[0]), mul(v, s[1])))).collect()).collect();
        f -= 0.1;
        let h = hull(polys.concat());
        let front = y.at(0.0, c.ring[0][1]);
        if poly_seg(&h, front) < 60.0 || !y.site.buildable(&h) || y.blocked.iter().any(|b| apart_by(b, &h) < 8.0) {
            continue;
        }
        let Some(poly) = union_outline(&polys) else { continue };
        let mut k = building(y.site, poly, Some("castle"), if c.great { 5 } else { 4 });
        k.tint = None;
        k.pad_ft = y.site.height(add(p, mul(v, -hw))) as f32;
        k.parts = polys.into_iter().zip(&fr.parts).map(|(poly, (_, kind))| Part { poly, kind: *kind }).collect();
        k.keep = Some(if twin { KeepKind::Hall } else { KeepKind::Great });
        return Some(k);
    }
    None
}

/// How far `p` is from a footprint (ft).
fn poly_seg(poly: &[P], p: P) -> f64 {
    super::super::poly_seg_dist(poly, p, p)
}

/// An abbey's temple (first), the two towers of its west front, and its cloister, on yard ground clear of
/// the way in; where the way down to the crypts is, and the way it runs.
fn abbey<G: Ground>(y: &Yards<G>, foot: P, prng: &mut Pcg32, built: &mut Vec<Building>) -> Option<(P, P)> {
    let q = y.yard(0);
    let c = y.c;
    let side = [c.up[1], -c.up[0]];
    let turn = if prng.next_f64() < 0.5 { 1.0 } else { -1.0 };
    let half = c.radius();
    let g = if c.great { 1.35 } else { 1.0 };
    let (at, u, l, w) = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5].iter().find_map(|f| {
        let (l, w) = (5.0 * crate::core::round(f * g * 34.0), 5.0 * crate::core::round(f * g * 15.0));
        // (Its door end toward the gate or across the yard.)
        y.place(&q, y.at(turn * 0.12 * half, 0.22 * half), &[mul(side, turn), c.up], 24.0, built, &|p, u| oblong(p, u, l, w + 6.0)).map(|(p, u)| (p, u, l, w))
    })?;
    let lot = oblong(at, u, l, w);
    let shaped = |back| super::super::temple::shape(&lot, back, false);
    let door = |s: &(Vec<P>, Vec<Part>)| lerp(s.1[0].poly[0], s.1[0].poly[3], 0.5);
    let (poly, parts) = [shaped(false), shaped(true)].into_iter().flatten().min_by(|a, b| dist(door(a), foot).total_cmp(&dist(door(b), foot)))?;
    let body = parts[0].poly.clone();
    let mut t = building(y.site, poly, Some("temple"), 2);
    t.parts = parts;
    t.residential = 0;
    built.push(t);
    let es = mul(sub(body[1], body[0]), 1.0 / dist(body[1], body[0]).max(1e-9));
    let r = if c.great { 12.5 } else { 10.0 };
    for (corner, other) in [(body[0], body[3]), (body[3], body[0])] {
        let out = mul(sub(corner, other), 1.0 / dist(corner, other).max(1e-9));
        let p = add(corner, add(mul(out, r + 1.0), mul(es, r)));
        let mut b = building(y.site, oblong(p, es, 2.0 * r, 2.0 * r), Some("castle_tower"), 5);
        b.roof = Some(RoofStyle::Cone);
        built.push(b);
    }
    // The cloister beside it, its garth within (`interior::hub`'s monastery).
    let near = add(at, mul([-u[1], u[0]], if dot([-u[1], u[0]], sub(y.at(0.0, 0.0), at)) >= 0.0 { 0.9 * w } else { -0.9 * w }));
    for (l, w) in [(130.0, 80.0), (115.0, 70.0), (110.0, 60.0), (90.0, 55.0), (70.0, 45.0)] {
        if let Some((p, u)) = y.place(&q, near, &[u, [-u[1], u[0]]], 16.0, built, &|p, u| oblong(p, u, l, w)) {
            built.push(building(y.site, oblong(p, u, l, w), Some("monastery"), 2));
            break;
        }
    }
    // The way down by the temple's far end.
    let end = add(lerp(body[1], body[2], 0.5), mul(es, 0.5 * dist(body[1], body[2])));
    (0..12).find_map(|k| {
        let a = 0.5 * k as f64 * if k % 2 == 0 { 0.5 } else { -0.5 };
        let d = add(mul(es, libm::cos(a)), mul([-es[1], es[0]], libm::sin(a)));
        let p = add(end, mul(d, 24.0 + 2.0 * k as f64));
        let spot = circle(p, 10.0, 8);
        (y.clear(&q, &spot, 14.0, built)).then_some((p, mul(es, -1.0)))
    })
}

/// The pieces of the keep of a castle of a kind, scaled by `f` (`rolls`: 0..1 each), in its own frame.
/// (A town's castle may have one too: `place_keep`.)
pub(super) fn lone_frame(kind: CragKind, f: f64, rolls: &[f64; 3]) -> Frame {
    let mut fr = Frame { parts: Vec::new() };
    if kind == CragKind::Spire {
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
    } else if kind == CragKind::Water {
        // A round great tower, a low hall against it.
        let l = 10.0 * crate::core::round(f * 44.0 / 10.0).max(3.0);
        let w = 10.0 * crate::core::round(f * 32.0 / 10.0).max(3.0);
        fr.rect(-0.5 * l, 0.5 * l, -0.5 * w, 0.5 * w, PartKind::Body);
        fr.tower(0.5 * l, 0.0, 1.0, 1.0, 2 * (crate::core::round(f * (60.0 + 8.0 * rolls[0]) / 10.0) as u32).max(3), true);
    } else if kind == CragKind::Abbey {
        // The abbot's house and its tower.
        fr.rect(-20.0, 20.0, -15.0, 15.0, PartKind::Body);
        fr.tower(20.0, 15.0, 1.0, 1.0, 4, false);
    } else if kind == CragKind::Ringed {
        // Four round towers about a great block.
        let l = 10.0 * crate::core::round(f * (55.0 + 15.0 * rolls[0]) / 10.0).max(4.0);
        let w = 10.0 * crate::core::round(f * (44.0 + 8.0 * rolls[1]) / 10.0).max(3.0);
        let d = 2 * (crate::core::round(f * 26.0 / 10.0) as u32).max(2);
        fr.rect(-0.5 * l, 0.5 * l, -0.5 * w, 0.5 * w, PartKind::Body);
        for (ds, dt) in [(-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0)] {
            fr.tower(0.5 * ds * l, 0.5 * dt * w, ds, dt, d, true);
        }
    } else if kind == CragKind::Patched {
        // A square old keep, a square turret and a later round tower at its corners.
        let l = sq(f * (50.0 + 10.0 * rolls[0]), 35.0);
        let w = 10.0 * crate::core::round(f * (42.0 + 6.0 * rolls[1]) / 10.0).max(3.0);
        fr.rect(-0.5 * l, 0.5 * l, -0.5 * w, 0.5 * w, PartKind::Body);
        fr.tower(-0.5 * l, 0.5 * w, -1.0, 1.0, 4, false);
        fr.tower(0.5 * l, 0.5 * w, 1.0, 1.0, 2 * (crate::core::round(f * 32.0 / 10.0) as u32).max(2), true);
    } else {
        let l = sq(f * (60.0 + 15.0 * rolls[0]), 45.0);
        let w = (10.0 * crate::core::round(f * (36.0 + 6.0 * rolls[1]) / 10.0)).max(30.0);
        let (hl, hw) = (0.5 * l, 0.5 * w);
        fr.rect(-hl, hl, -hw, hw, PartKind::Body);
        let d = (crate::core::round(f * 22.0 / 5.0) as u32).max(4);
        fr.tower(-hl, -hw, -1.0, -1.0, d, true);
        fr.tower(hl, -hw, 1.0, -1.0, d, true);
        let great = 2 * (crate::core::round(f * 48.0 / 10.0) as u32).max(3);
        // (Standing out from its side: two squares into the hall, which keeps its floor.)
        fr.tower(-hl + 5.0 * crate::core::round(l * (0.35 + 0.3 * rolls[2]) / 5.0), hw + (2.5 * great as f64 - 10.0).max(5.0), 1.0, 1.0, great, true);
    }
    fr
}
