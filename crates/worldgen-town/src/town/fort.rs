//! (0.68 cities) A fort on a town's bridge (`Signature::BridgeFort`): a stone platform in the river that the main
//! bridge runs over, a gatehouse at each end of its yard and curtains between them, so that whoever crosses goes
//! through it. A narrow river's has one gatehouse and no yard. The platform is made ground, as a breakwater's
//! (`harbour::raised_near`), its walls and gate towers the town's own in style; in the yard a guard post and a toll house.

use super::*;

/// The least water a fort stands in, and the least with a yard between two gatehouses (ft).
const LEAST_WATER_FT: f64 = 80.0;
const YARD_WATER_FT: f64 = 170.0;
/// How far a gate tower stands from the road's middle, and the curtains beside the yard.
const TOWER_FT: f64 = 26.0;
const CURTAIN_FT: f64 = 36.0;
/// The platform past the road's middle each way, past a gatehouse's, and its corners' cut.
const SIDE_FT: f64 = 50.0;
const END_FT: f64 = 28.0;
const CUT_FT: f64 = 16.0;

/// A bridge a fort may stand on: whether a main street's, then the water it spans, the crossing, the street's way, the
/// water ahead and behind (as `lined_bridge`'s).
pub(super) type Over = (bool, (f64, P, P, f64, f64));

/// How clear of the town's wall the road is past each bank, and the platform (ft).
const ROAD_CLEAR_FT: f64 = 30.0;
const WALL_CLEAR_FT: f64 = 24.0;

/// A fort's platform (its outline; world ft once the layout is), its level, its middle, the way the road runs through it
/// and how far from the middle its gatehouses stand (0: one, in the middle).
#[derive(Clone, Debug, PartialEq)]
pub struct Fort {
    pub pts: Vec<P>,
    pub level: f32,
    pub at: P,
    pub way: P,
    pub yard: f64,
}

impl Fort {
    fn p(&self, along: f64, side: f64) -> P {
        add(self.at, add(mul(self.way, along), mul([-self.way[1], self.way[0]], side)))
    }

    /// Bridge deck `d` as it is drawn, up to the platform's ends (2 ft onto it): the road over the platform is its paving.
    pub fn deck_pieces(&self, d: &[P]) -> Vec<Vec<P>> {
        let across = [-self.way[1], self.way[0]];
        let ((lo, hi), (s0, s1)) = (extent(d, self.way), extent(d, across));
        let (at, end) = (dot(self.at, self.way), self.yard + END_FT - 2.0);
        [(lo, at - end), (at + end, hi)].iter().filter(|p| p.1 - p.0 > 4.0).map(|&(a, b)| rect(add(mul(self.way, 0.5 * (a + b)), mul(across, 0.5 * (s0 + s1))), self.way, b - a, s1 - s0)).collect()
    }

    /// The boulders round its foot: the line they face away from, and their two runs, clear of the bridge at either end
    /// (wound as a breakwater's, `harbour::Mole::edges`).
    pub fn foot(&self) -> ([P; 2], [Vec<P>; 2]) {
        const GAP_FT: f64 = 14.0;
        let (e, s) = (self.yard + END_FT, SIDE_FT);
        let run = |k: f64| [(-e, GAP_FT), (-e, s - CUT_FT), (CUT_FT - e, s), (e - CUT_FT, s), (e, s - CUT_FT), (e, GAP_FT)].iter().map(|q| self.p(k * q.0, k * q.1)).collect();
        ([self.p(-self.yard - 4.0, 0.0), self.p(self.yard + 4.0, 0.0)], [run(1.0), run(-1.0)])
    }

    /// Its platform as the ground shaper takes it.
    pub fn raised(&self) -> crate::ground::Raised {
        crate::ground::Raised { pts: self.pts.clone(), level: self.level, band: 0.0, look: crate::ground::Look::Made }
    }
}

/// The fort on the first of the bridges with room for it, over water enough and clear of the world's islets: the main
/// streets' first, the widest first; none whose road the town's `walls` stand on. Whether it has one.
pub(super) fn site_on(site: &Site, over: &mut [Over], walls: &[Vec<P>], l: &mut Layout) -> bool {
    over.sort_by(|x, y| y.0.cmp(&x.0).then(y.1.0.total_cmp(&x.1.0)));
    over.iter().filter(|o| o.1.0 >= LEAST_WATER_FT).any(|o| site_at(site, o.1, walls, l))
}

/// Whether wall `w` comes within `ROAD_CLEAR_FT` of the line `road`.
fn poly_line_near(w: &[P], road: [P; 2]) -> bool {
    let n = crate::core::ceil(dist(road[0], road[1]) / 8.0).max(1.0) as usize;
    (0..=n).map(|k| lerp(road[0], road[1], k as f64 / n as f64)).any(|p| w.windows(2).any(|s| seg_dist(p, s[0], s[1]) < ROAD_CLEAR_FT))
}

fn site_at(site: &Site, (water, p, u, wf, wb): (f64, P, P, f64, f64), walls: &[Vec<P>], l: &mut Layout) -> bool {
    // (Bank to bank and 40 ft on.)
    let road = [add(p, mul(u, -wb - 40.0)), add(p, mul(u, wf + 40.0))];
    if walls.iter().any(|w| poly_line_near(w, road)) {
        return false;
    }
    let yard = if water >= YARD_WATER_FT { crate::core::round((0.17 * water).clamp(46.0, 74.0)) } else { 0.0 };
    let mut f = Fort { pts: Vec::new(), level: 0.0, at: add(p, mul(u, 0.5 * (wf - wb))), way: u, yard };
    let (e, s) = (yard + END_FT, SIDE_FT);
    f.pts = [(-e, CUT_FT - s), (CUT_FT - e, -s), (e - CUT_FT, -s), (e, CUT_FT - s), (e, s - CUT_FT), (e - CUT_FT, s), (CUT_FT - e, s), (-e, s - CUT_FT)].iter().map(|q| f.p(q.0, q.1)).collect();
    let world: Vec<P> = f.pts.iter().map(|&q| add(q, site.center)).collect();
    if walls.iter().any(|w| w.windows(2).any(|s| poly_seg_dist(&f.pts, s[0], s[1]) < WALL_CLEAR_FT)) || crate::t0::islets::near(site.t0, bbox(&world)).any(|i| poly_gap(&world, &i.pts) < 10.0) {
        return false;
    }
    let bank = |sign: f64, reach: f64| add(add(p, mul(u, sign * reach)), site.center);
    f.level = crate::battle::deck_top(bank(-1.0, wb), bank(1.0, wf), site.t0);
    l.forts.push(f);
    true
}

/// Its curtains and gate towers, once the town's own walls are cut at the river (`walls_off_river`), after every other
/// tower (no `t:` id moves).
pub(super) fn raise(l: &mut Layout) {
    for f in l.forts.clone() {
        for side in [-1.0, 1.0] {
            let (t, c) = (side * TOWER_FT, side * CURTAIN_FT);
            if f.yard > 0.0 {
                l.walls.push(vec![f.p(-f.yard, t), f.p(-f.yard, c), f.p(f.yard, c), f.p(f.yard, t)]);
            } else {
                l.walls.push(vec![f.p(0.0, t), f.p(0.0, c + side * 6.0)]);
            }
        }
        for along in if f.yard > 0.0 { vec![-f.yard, f.yard] } else { vec![0.0] } {
            l.extra_towers.extend([-1.0, 1.0].map(|side| (f.p(along, side * TOWER_FT), true)));
        }
    }
}

/// A guard post and a toll house either side of the road through its yard (world ft), after every other building.
pub(super) fn houses(l: &mut Layout) {
    let mut id = l.buildings.iter().map(|b| b.id + 1).max().unwrap_or(0);
    for f in l.forts.clone().iter().filter(|f| f.yard > 0.0) {
        let line = [f.p(-f.yard, 0.0), f.p(f.yard, 0.0)];
        let long = (2.0 * f.yard - 48.0).min(46.0);
        for (key, side) in [("guard_post", 1.0), (if l.tier >= Tier::City { "customs_house" } else { "guard_post" }, -1.0)] {
            let mut poly = rect(f.p(0.0, side * 23.0), f.way, long, 16.0);
            if area(&poly) < 0.0 {
                poly.reverse();
            }
            let func = catalog::index_of(key).map(|k| k as u16);
            l.buildings.push(Building { poly, ward: Ward::Military, func, residential: 0, name: None, floors: 2, pad_ft: f.level, structure: Structure::Roofed, roof: None, tint: None, material: None, shape: None, shade: None, id, parts: Vec::new(), keep: None, deck: Some(line) });
            id += 1;
            if key == "guard_post" && l.tier < Tier::City {
                break;
            }
        }
    }
}

/// Whether gatehouse `a`-`b` is a fort's: no room there for a bent way in.
pub(super) fn holds(l: &Layout, a: P, b: P) -> bool {
    l.forts.iter().any(|f| contains(&f.pts, lerp(a, b, 0.5)))
}
