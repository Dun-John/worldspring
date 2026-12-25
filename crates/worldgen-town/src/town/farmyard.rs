//! Farmyards out among the fields: a barn at the back of a trodden yard by a field's gate, a pen beside it, room for the
//! hen house, hay and a cart (`battlemap::farm` sets them out). One on some fields a track, a lane or a road passes, kept
//! apart from each other; chosen once a layout's fields and ways are final, a pure function of them and the ground.

use super::fields::FieldUse;
use super::tracks::foot;
use super::geom::*;
use super::{Layout, Structure};
use crate::World;
use crate::t0::T0;
use crate::core::rng::{hash3, unit};

/// A yard's length along its field's side and its depth from it (ft).
pub const YARD_W: f64 = 116.0;
pub const YARD_D: f64 = 62.0;
/// How far in from the field's edge it starts (ft).
const SET_IN: f64 = 4.0;
/// Yards apart at least (ft), and the share of the fields that could that have one.
const APART: f64 = 750.0;
const SHARE: f64 = 0.3;
/// The steepest ground for one (rise over run along or across it).
const LEVEL: f64 = 0.09;

#[derive(Clone, Debug)]
pub struct Farmyard {
    /// Its field (`Layout::fields`).
    pub field: u32,
    /// Its gate, on the field's outline, and where the way outside passes it.
    pub gate: P,
    pub way: P,
    /// The way its field's side runs there and the way in (unit); the yard lies the pen's way along `along`.
    pub along: P,
    pub inward: P,
    /// Its barn's roof: 0 thatch, 1 shingles, 2 stone slates, 3 tiles.
    pub look: u8,
    pub key: u64,
}

impl Farmyard {
    /// A place in the yard: `u` ft along from its gate, `v` ft in from its front.
    pub fn at(&self, u: f64, v: f64) -> P {
        add(self.gate, add(mul(self.along, u), mul(self.inward, SET_IN + v)))
    }
    fn area(&self, u0: f64, v0: f64, u1: f64, v1: f64) -> [P; 4] {
        [self.at(u0, v0), self.at(u1, v0), self.at(u1, v1), self.at(u0, v1)]
    }
    /// The whole yard.
    pub fn outline(&self) -> [P; 4] {
        self.area(-0.5 * YARD_W, 0.0, 0.5 * YARD_W, YARD_D)
    }
    /// The barn, its first side the front.
    pub fn barn(&self) -> [P; 4] {
        let grow = 4.0 * unit(self.key ^ 0xba);
        self.area(-25.0 - grow, 31.0, 17.0 + grow, 55.0)
    }
    /// Its barn's id: the world foot its middle stands on (it keeps it whatever else is laid out round it).
    pub fn id(&self) -> String {
        let c = centroid(&self.barn());
        format!("fb:{}:{}", crate::core::round(c[0]) as i64, crate::core::round(c[1]) as i64)
    }
    /// The pen by it, its first side the front, a gap for its gate in it.
    pub fn pen(&self) -> [P; 4] {
        self.area(28.0, 28.0, 56.0, 56.0)
    }
    /// The trodden ground: lines and how far either side of them (ft).
    pub fn trodden(&self) -> [(P, P, f64); 2] {
        [(self.way, self.at(0.0, 14.0), 5.0), (self.at(-30.0, 17.0), self.at(30.0, 17.0), 13.0)]
    }
}

/// The farmyards of `l`: `rise(a, b)` the ground's rise from `a` to `b` (ft), `ways` the roads by it besides its own
/// (with half their width), `taken` whether a place is another layout's field.
pub(super) fn choose(l: &Layout, rise: &dyn Fn(P, P) -> f64, ways: &[(P, P, f64)], taken: &dyn Fn(P) -> bool, look: &dyn Fn(P, u64) -> u8) -> Vec<Farmyard> {
    let ways: Vec<(P, P, f64)> = l
        .tracks
        .iter()
        .flat_map(|t| t.windows(2).map(|s| (s[0], s[1], 0.5 * super::tracks::TRACK_W)))
        .chain(l.streets.iter().flat_map(|t| t.windows(2).map(|s| (s[0], s[1], 0.5 * super::village::LANE_W))))
        .chain(l.roads.iter().flat_map(|r| r.0.windows(2).map(move |s| (s[0], s[1], 0.5 * r.2))))
        .chain(ways.iter().copied())
        .collect();
    let ways_at = super::tracks::Cells::new(ways.iter().map(|w| bbox(&[w.0, w.1])));
    let boxes: Vec<[f64; 4]> = l.fields.iter().map(|f| bbox(f)).collect();
    let field_at = super::tracks::Cells::new(boxes.iter().copied());
    // (Buildings by the furthest one is asked for from a yard.)
    const BY_YARD: f64 = 16.0;
    let built: Vec<[f64; 4]> = l.buildings.iter().map(|b| grow(bbox(&b.poly), BY_YARD)).collect();
    let mut built_at: Option<super::tracks::Cells> = None;
    let mut out: Vec<Farmyard> = Vec::new();
    for (i, f) in l.fields.iter().enumerate() {
        let Some(info) = l.field_info.get(i) else { continue };
        if info.kind == FieldUse::Orchard || info.strips || area(f).abs() < 26_000.0 {
            continue;
        }
        let c = centroid(f);
        let key = hash3(0xba21, crate::core::round(c[0]) as i64, crate::core::round(c[1]) as i64, 1);
        if unit(key) >= SHARE || super::rural::copse(l, i).is_some() || out.iter().any(|y| dist(y.gate, c) < APART) {
            continue;
        }
        let fb = grow(boxes[i], 30.0);
        let by: Vec<(P, P, f64)> = ways_at.over(fb).into_iter().map(|k| ways[k]).filter(|w| boxes_meet(bbox(&[w.0, w.1]), fb)).collect();
        if by.is_empty() {
            continue;
        }
        let n = f.len();
        let turn = (hash3(key, 2, 0, 0) % n as u64) as usize;
        for k in (0..n).map(|k| (k + turn) % n) {
            let g = lerp(f[k], f[(k + 1) % n], 0.5);
            let Some((_, way)) = by.iter().map(|&(s, e, half)| (seg_dist(g, s, e) - half, foot(g, s, e))).filter(|w| w.0 < 18.0).min_by(|a, b| a.0.total_cmp(&b.0)) else { continue };
            // (The side's run there, over its bends.)
            let t = super::geom::unit(sub(f[(k + 2) % n], f[(k + n - 1) % n]));
            let mut inward = [-t[1], t[0]];
            if !contains(f, add(g, mul(inward, 12.0))) {
                inward = mul(inward, -1.0);
            }
            let side = if unit(key ^ 3) < 0.5 { 1.0 } else { -1.0 };
            let y = Farmyard { field: i as u32, gate: g, way, along: mul(t, side), inward, look: look(g, key), key };
            let o = y.outline();
            let inside = (0..4).all(|a| (0..8).all(|j| { let p = lerp(o[a], o[(a + 1) % 4], j as f64 / 8.0); contains(f, p) && (a == 0 || !super::tracks::within(f, p, 3.0f64.next_up())) }));
            if !inside {
                continue;
            }
            // (Its way out over no neighbour's field, nor along one's edge.)
            let out_by = |s: f64| (1..=6).map(|j| add(lerp(g, way, j as f64 / 6.0), mul(t, s))).any(|p| dist(p, g) > 2.0 && (taken(p) || field_at.at(p).any(|j| j != i && super::country::in_box(boxes[j], p) && contains(&l.fields[j], p))));
            if out_by(0.0) || out_by(5.0) || out_by(-5.0) {
                continue;
            }
            let ob = bbox(&o);
            let near = built_at.get_or_insert_with(|| super::tracks::Cells::new(built.iter().copied())).over(ob);
            let clear = !near.into_iter().filter(|&k| boxes_meet(built[k], ob)).map(|k| &l.buildings[k]).any(|b| b.structure != Structure::Open && (poly_gap(&b.poly, &o) < if super::rural::windmill(b) { 34.0 } else { 14.0 } || contains(&o, b.poly[0])));
            let (across, deep) = (rise(y.at(-50.0, 40.0), y.at(50.0, 40.0)).abs() / 100.0, rise(y.at(0.0, 0.0), y.at(0.0, YARD_D)).abs() / YARD_D);
            if clear && across < LEVEL && deep < LEVEL {
                out.push(y);
                break;
            }
        }
    }
    out
}

/// The farmyard whose barn stands on `p` (world ft), a settlement's or the open country's.
pub fn at(world: &World, t0: &T0, p: P) -> Option<Farmyard> {
    let on = |l: &Layout| l.farmyards.iter().find(|y| contains(&y.barn(), p)).cloned();
    let r = [p[0], p[1], p[0], p[1]];
    super::layouts_near(world, t0, r).iter().find_map(|l| on(l)).or_else(|| super::country::near(world, t0, r).iter().find_map(|l| on(l)))
}

/// The farmyard of the barn `id` (`Farmyard::id`).
pub fn by_id(world: &World, t0: &T0, id: &str) -> Option<Farmyard> {
    let (x, y) = id.strip_prefix("fb:")?.split_once(':')?;
    let p = [x.parse::<i64>().ok()? as f64, y.parse::<i64>().ok()? as f64];
    at(world, t0, p).filter(|y| y.id() == id)
}

/// The settlement nearest `p` (its layout).
pub fn nearest(t0: &T0, p: P) -> u32 {
    (0..t0.settlements.len()).min_by(|&a, &b| dist([t0.settlements[a].x, t0.settlements[a].y], p).total_cmp(&dist([t0.settlements[b].x, t0.settlements[b].y], p))).unwrap_or(0) as u32
}

/// The farmyard on field `i`, if any.
pub fn on_field(l: &Layout, i: usize) -> Option<&Farmyard> {
    l.farmyards.iter().find(|y| y.field as usize == i)
}
