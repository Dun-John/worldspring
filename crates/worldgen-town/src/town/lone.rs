//! 0.67's lone sites, each in one of three looks: a druid's grove (a stone circle, a sacred oak among
//! yews, a druid's round lodge), a bandits' hideout (a stockade camp, a cave lair, a burnt farm taken
//! over), a mausoleum (in a railed graveyard over its crypt, a barrow over catacombs, a ruined chapel
//! over its crypt), a monastery (an abbey round its cloister garth, a mountain chapel and cells, a
//! priory with its watchtower inside a stockade) and a hermit's house (a cottage and its garden, a
//! round stone cell, a hut by a wayside shrine). Each is a `Plan` that `sites::generate` raises:
//! the buildings by its `push` (on the drawn ground, dry), the props as they are, the clearing
//! levelled (and the buildings in it at its level). Built from the kinds the map already draws.
//!
//! Also the extra props a few of the older sites take in their other looks (`fence`, `ring`).

use super::geom::*;
use super::{Prop, Structure, catalog, rect};
use crate::battle::Kind;
use crate::core::rng::Pcg32;
use crate::t0::settle::PoiKind;
use crate::under::UnderKind;
use std::f64::consts::{PI, TAU};

/// A building of a plan (local ft): its outline, structure, function or home kind, storeys, name,
/// and roof (material, shape) where it is not the culture's.
pub(super) struct Spec {
    pub poly: Vec<P>,
    pub structure: Structure,
    pub func: Option<&'static str>,
    pub residential: usize,
    pub floors: u8,
    pub name: Option<&'static str>,
    pub roof: Option<(super::roof::Material, super::roof::Shape)>,
}

/// A lone site's layout (local ft).
#[derive(Default)]
pub(super) struct Plan {
    pub buildings: Vec<Spec>,
    pub props: Vec<Prop>,
    pub plazas: Vec<Vec<P>>,
    /// A clearing levelled round its middle; the buildings standing in it at its level.
    pub clearing: Option<Vec<P>>,
    /// Ways underground: at, the way the passage runs in, kind.
    pub entrances: Vec<(P, P, UnderKind)>,
}

impl Plan {
    fn prop(&mut self, at: P, rot: f64, kind: Kind, variant: u8, scale: f64) {
        self.props.push(Prop { at, rot: rot as f32, kind, variant, scale: scale as f32 });
    }

    #[allow(clippy::too_many_arguments)]
    fn building(&mut self, poly: Vec<P>, structure: Structure, func: Option<&'static str>, residential: usize, floors: u8, name: Option<&'static str>, roof: Option<(super::roof::Material, super::roof::Shape)>) {
        self.buildings.push(Spec { poly, structure, func, residential, floors, name, roof });
    }
}

/// A ragged round clearing of radius `r` (ft) round `c`.
fn clearing(c: P, r: f64, rng: &mut Pcg32) -> Vec<P> {
    let a0 = rng.range(0.0, TAU);
    (0..16).map(|k| add(c, polar(a0 + TAU * k as f64 / 16.0, r * rng.range(0.92, 1.08)))).collect()
}

#[inline]
fn polar(a: f64, d: f64) -> P {
    [d * libm::cos(a), d * libm::sin(a)]
}

#[inline]
fn angle(v: P) -> f64 {
    libm::atan2(v[1], v[0])
}

/// A fence of `kind` along `pts` (closed: round to the first again) in 5-ft sections, as a town's
/// runs are laid (`fence::objects`); a gate (its open leaf) in place of the run from point `gate` to
/// the next, if any.
pub(super) fn fence(props: &mut Vec<Prop>, pts: &[P], closed: bool, kind: Kind, gate: Option<usize>) {
    let n = pts.len();
    let runs = if closed { n } else { n.saturating_sub(1) };
    for i in 0..runs {
        let (a, e) = (pts[i], pts[(i + 1) % n]);
        let l = dist(a, e);
        if l < 1.0 {
            continue;
        }
        let rot = angle(sub(e, a)) as f32;
        if gate == Some(i) {
            props.push(Prop { at: lerp(a, e, 0.5), rot, kind: Kind::Gate, variant: 0, scale: 1.0 });
            continue;
        }
        let k = crate::core::ceil(l / 5.0).max(1.0) as usize;
        for j in 0..k {
            props.push(Prop { at: lerp(a, e, (j as f64 + 0.5) / k as f64), rot, kind, variant: 0, scale: (l / k as f64 / 5.0) as f32 });
        }
    }
}

/// `n` props of `kind` round `c` at radius `r` from angle `a0`, over `span` radians (TAU: all the
/// way round), each turned to face the middle.
#[allow(clippy::too_many_arguments)]
pub(super) fn ring(props: &mut Vec<Prop>, c: P, r: f64, n: usize, a0: f64, span: f64, kind: Kind, rng: &mut Pcg32, scale: f64) {
    let full = (span - TAU).abs() < 1e-9;
    for k in 0..n {
        let t = if full { k as f64 / n as f64 } else if n > 1 { k as f64 / (n - 1) as f64 } else { 0.5 };
        let a = a0 + span * t + rng.range(-0.06, 0.06);
        props.push(Prop { at: add(c, polar(a, r * rng.range(0.95, 1.05))), rot: (a + PI) as f32, kind, variant: rng.below(4) as u8, scale: (scale * rng.range(0.9, 1.1)) as f32 });
    }
}

/// `n` props of `kind` strewn over the ring between radii `r0` and `r1` round `c`.
pub(super) fn strew(props: &mut Vec<Prop>, c: P, r0: f64, r1: f64, n: usize, kind: Kind, rng: &mut Pcg32) {
    for _ in 0..n {
        let a = rng.range(0.0, TAU);
        props.push(Prop { at: add(c, polar(a, rng.range(r0, r1))), rot: rng.range(0.0, TAU) as f32, kind, variant: rng.below(4) as u8, scale: rng.range(0.85, 1.1) as f32 });
    }
}

/// Rows of `kind` (a garden's beds, a graveyard's stones) in the rectangle centred at `c`, `w` along
/// `u` by `d` across: `rows` rows of `per` each, turned along `u`.
#[allow(clippy::too_many_arguments)]
pub(super) fn rows(props: &mut Vec<Prop>, c: P, u: P, w: f64, d: f64, rows: usize, per: usize, kind: Kind, rng: &mut Pcg32) {
    let v = [-u[1], u[0]];
    for r in 0..rows {
        for k in 0..per {
            let s = -0.5 * w + w * (k as f64 + 0.5) / per as f64;
            let t = -0.5 * d + d * (r as f64 + 0.5) / rows as f64;
            let at = add(c, add(mul(u, s + rng.range(-0.6, 0.6)), mul(v, t)));
            props.push(Prop { at, rot: angle(u) as f32, kind, variant: rng.below(4) as u8, scale: rng.range(0.9, 1.05) as f32 });
        }
    }
}

/// A closed rectangle's corners (`rect`'s), for a fence round it.
#[inline]
fn corners(c: P, u: P, w: f64, d: f64) -> Vec<P> {
    rect(c, u, w, d)
}

/// Which of its three looks a site with seed `seed` takes (0-2): from the seed alone.
#[inline]
pub fn look(seed: u64) -> u32 {
    (crate::core::rng::hash2(0x6c6f6f6b, seed as i64, 0) % 3) as u32
}

/// The plan of a lone site of `kind` in look `look` (0-2), its middle at (0, 0); `up` uphill there
/// (unit), if the ground slopes.
pub(super) fn plan(kind: PoiKind, look: u32, rng: &mut Pcg32, up: Option<P>) -> Plan {
    use super::roof::{Material, Shape};
    let mut p = Plan::default();
    let a = rng.range(0.0, TAU);
    let u = [libm::cos(a), libm::sin(a)];
    let v = [-u[1], u[0]];
    let thatch = Some((Material::Thatch, Shape::Hip));
    match (kind, look) {
        // A ring of standing stones round an altar stone, an old yew by it.
        (PoiKind::DruidGrove, 0) => {
            p.clearing = Some(clearing([0.0, 0.0], 42.0, rng));
            let n = 7 + rng.below(5) as usize;
            ring(&mut p.props, [0.0, 0.0], rng.range(16.0, 21.0), n, a, TAU, Kind::StandingStone, rng, 1.0);
            p.prop([0.0, 0.0], a, Kind::TombSlab, rng.below(4) as u8, 1.0);
            p.prop(polar(a + rng.range(0.5, 2.5), 31.0), 0.0, Kind::Yew, rng.below(4) as u8, 1.1);
            strew(&mut p.props, [0.0, 0.0], 8.0, 30.0, 4, Kind::Flowers, rng);
            strew(&mut p.props, [0.0, 0.0], 24.0, 36.0, 3, Kind::Mushrooms, rng);
        }
        // A great oak in a ring of yews, a fairy ring and a cairn or two at its feet.
        (PoiKind::DruidGrove, 1) => {
            p.clearing = Some(clearing([0.0, 0.0], 44.0, rng));
            p.prop([0.0, 0.0], rng.range(0.0, TAU), Kind::AncientOak, rng.below(4) as u8, 1.15);
            let n = 4 + rng.below(3) as usize;
            ring(&mut p.props, [0.0, 0.0], rng.range(28.0, 33.0), n, a, TAU, Kind::Yew, rng, 1.0);
            p.prop(polar(a + 0.6, 17.0), 0.0, Kind::FairyRing, rng.below(4) as u8, 1.0);
            for k in 0..1 + rng.below(2) as usize {
                p.prop(polar(a + PI + 0.8 * k as f64, 16.0), rng.range(0.0, TAU), Kind::Cairn, rng.below(4) as u8, 0.8);
            }
            strew(&mut p.props, [0.0, 0.0], 12.0, 26.0, 5, Kind::Flowers, rng);
        }
        // The druid's round lodge, a half ring of stones before its door, herb beds and hives.
        (PoiKind::DruidGrove, _) => {
            p.clearing = Some(clearing([0.0, 0.0], 44.0, rng));
            let hut = mul(u, -14.0);
            p.building(circle(hut, 9.0, 10), Structure::Roofed, None, 0, 1, Some("Druid's lodge"), Some((Material::Thatch, Shape::Cone)));
            ring(&mut p.props, [0.0, 0.0], 15.0, 5, a - 0.9, 1.8, Kind::StandingStone, rng, 0.8);
            p.prop(mul(u, 4.0), 0.0, Kind::Campfire, rng.below(4) as u8, 1.0);
            let bed = add(hut, mul(v, 22.0));
            rows(&mut p.props, bed, u, 14.0, 10.0, 3, 1, Kind::VegRow, rng);
            fence(&mut p.props, &corners(bed, u, 18.0, 14.0), true, Kind::WattleFence, Some(2));
            for k in 0..2 + rng.below(2) as usize {
                p.prop(add(hut, add(mul(v, -18.0), mul(u, 5.0 * k as f64 - 4.0))), a, Kind::Beehive, rng.below(4) as u8, 1.0);
            }
            p.prop(polar(a + PI * 0.6, 32.0), 0.0, Kind::AncientOak, rng.below(4) as u8, 1.0);
        }
        // A stockade ring, its gate toward the way in: a shack, tents round a fire, the horses by
        // the gate, the loot stacked by the cart.
        (PoiKind::Hideout, 0) => {
            p.clearing = Some(clearing([0.0, 0.0], 46.0, rng));
            let wall: Vec<P> = (0..14).map(|k| polar(a + TAU * k as f64 / 14.0, 32.0 * rng.range(0.96, 1.04))).collect();
            fence(&mut p.props, &wall, true, Kind::Stockade, Some(0));
            p.prop([0.0, 0.0], 0.0, Kind::Campfire, rng.below(4) as u8, 1.0);
            p.building(rect(mul(u, -18.0), v, 16.0, 12.0), Structure::Roofed, None, 0, 1, Some("Bandits' shack"), None);
            let tents = 3 + rng.below(3) as usize;
            for k in 0..tents {
                let t = a + 0.9 + (TAU - 1.8) * (k as f64 + 0.5) / tents as f64;
                p.prop(polar(t, 15.0), t + PI, Kind::Tent, rng.below(3) as u8, 1.0);
            }
            strew(&mut p.props, [0.0, 0.0], 5.0, 9.0, 3, Kind::Bedroll, rng);
            let gate = polar(a + TAU / 28.0, 24.0);
            p.prop(gate, a + PI * 0.5, Kind::HitchingRail, 0, 1.0);
            p.prop(add(gate, polar(a + PI * 0.5, 6.0)), a, Kind::Horse, rng.below(4) as u8, 1.0);
            let cart = polar(a + PI * 0.75, 22.0);
            p.prop(cart, a, Kind::Cart, rng.below(4) as u8, 1.0);
            strew(&mut p.props, cart, 4.0, 8.0, 2, Kind::Crate, rng);
            strew(&mut p.props, cart, 4.0, 8.0, 2, Kind::Barrel, rng);
        }
        // A cave in the hill, a barricade before its mouth, the camp in front of it.
        (PoiKind::Hideout, 1) => {
            let dir = up.unwrap_or(u);
            let side = [-dir[1], dir[0]];
            p.clearing = Some(clearing(mul(dir, -12.0), 40.0, rng));
            p.entrances.push((mul(dir, 14.0), dir, UnderKind::Cave));
            let bar: Vec<P> = (0..4).map(|k| add(mul(dir, 3.0), mul(side, -10.0 + 6.5 * k as f64))).collect();
            fence(&mut p.props, &bar, false, Kind::Stockade, Some(1));
            let fire = mul(dir, -14.0);
            p.prop(fire, 0.0, Kind::Campfire, rng.below(4) as u8, 1.0);
            for k in 0..2 {
                let t = angle(dir) + PI + (k as f64 - 0.5) * 1.6;
                p.prop(add(fire, polar(t, 12.0)), t + PI, Kind::Tent, rng.below(3) as u8, 1.0);
            }
            strew(&mut p.props, fire, 5.0, 8.0, 3, Kind::Bedroll, rng);
            let stores = add(mul(dir, -4.0), mul(side, 16.0));
            p.prop(stores, angle(dir), Kind::Cart, rng.below(4) as u8, 1.0);
            strew(&mut p.props, stores, 3.0, 7.0, 3, Kind::Crate, rng);
            p.prop(add(fire, mul(side, -16.0)), 0.0, Kind::Firewood, rng.below(4) as u8, 1.0);
        }
        // A burnt farmhouse's shell, the barn beside it made their den, a stockade across the yard.
        (PoiKind::Hideout, _) => {
            p.clearing = Some(clearing([0.0, 0.0], 50.0, rng));
            p.building(rect(mul(u, 16.0), u, 32.0, 20.0), Structure::Ruin, None, catalog::RUINED, 1, None, None);
            p.building(rect(add(mul(u, -14.0), mul(v, 14.0)), v, 26.0, 16.0), Structure::Roofed, Some("smugglers_den"), 0, 1, Some("Bandits' den"), Some((Material::Plank, Shape::Gable)));
            let yard: Vec<P> = vec![add(mul(u, -32.0), mul(v, -10.0)), add(mul(u, -32.0), mul(v, -30.0)), add(mul(u, 4.0), mul(v, -30.0)), add(mul(u, 4.0), mul(v, -14.0))];
            fence(&mut p.props, &yard, false, Kind::Stockade, Some(1));
            p.prop(mul(v, -16.0), 0.0, Kind::Campfire, rng.below(4) as u8, 1.0);
            strew(&mut p.props, mul(v, -16.0), 5.0, 8.0, 2, Kind::Bedroll, rng);
            p.prop(add(mul(u, -22.0), mul(v, -22.0)), a, Kind::Horse, rng.below(4) as u8, 1.0);
            p.prop(add(mul(u, -14.0), mul(v, -24.0)), a, Kind::Horse, rng.below(4) as u8, 1.0);
            p.prop(add(mul(u, -30.0), mul(v, 30.0)), 0.0, Kind::Haystack, rng.below(4) as u8, 1.0);
            strew(&mut p.props, mul(u, 16.0), 8.0, 18.0, 3, Kind::RockPile, rng);
        }
        // A mausoleum among headstones and yews, an iron railing round them, the stair down to
        // its crypt behind it.
        (PoiKind::Mausoleum, 0) => {
            p.clearing = Some(clearing([0.0, 0.0], 46.0, rng));
            let back = mul(u, 10.0);
            p.building(rect(back, v, 18.0, 24.0), Structure::Roofed, Some("mausoleum"), 0, 1, None, Some((Material::Stone, Shape::Gable)));
            p.entrances.push((mul(u, 26.0), u, UnderKind::Crypt));
            rows(&mut p.props, mul(u, -20.0), v, 44.0, 18.0, 3, 5, Kind::Headstone, rng);
            fence(&mut p.props, &corners(mul(u, -2.0), u, 70.0, 58.0), true, Kind::IronRailing, Some(3));
            ring(&mut p.props, mul(u, -2.0), 36.0, 3, a + 2.0, 1.6, Kind::Yew, rng, 0.9);
            p.prop(mul(u, -4.0), a, Kind::Statue, rng.below(4) as u8, 1.0);
        }
        // An old barrow, its stones before the way down into the catacombs, slabs fallen round it.
        (PoiKind::Mausoleum, 1) => {
            p.clearing = Some(clearing([0.0, 0.0], 44.0, rng));
            p.prop([0.0, 0.0], a, Kind::Kurgan, rng.below(4) as u8, 1.5);
            p.entrances.push((mul(u, 22.0), mul(u, -1.0), UnderKind::Catacombs));
            for s in [-1.0, 1.0] {
                p.prop(add(mul(u, 25.0), mul(v, 6.0 * s)), a, Kind::StandingStone, rng.below(4) as u8, 1.0);
                p.prop(add(mul(u, 31.0), mul(v, 8.0 * s)), a, Kind::StandingStone, rng.below(4) as u8, 0.8);
            }
            strew(&mut p.props, [0.0, 0.0], 24.0, 36.0, 2 + rng.below(2) as usize, Kind::TombSlab, rng);
            strew(&mut p.props, [0.0, 0.0], 26.0, 38.0, 2, Kind::Bones, rng);
        }
        // A roofless chapel, its graves gone to grass, its crypt opening in the nave.
        (PoiKind::Mausoleum, _) => {
            p.clearing = Some(clearing([0.0, 0.0], 46.0, rng));
            p.building(rect([0.0, 0.0], u, 34.0, 18.0), Structure::Ruin, None, catalog::RUINED, 1, None, None);
            p.entrances.push((mul(u, -6.0), u, UnderKind::Crypt));
            strew(&mut p.props, [0.0, 0.0], 22.0, 38.0, 8 + rng.below(5) as usize, Kind::Headstone, rng);
            p.prop(add(mul(u, 26.0), mul(v, 8.0)), 0.0, Kind::Yew, rng.below(4) as u8, 1.0);
            p.prop(add(mul(u, -24.0), mul(v, -10.0)), a, Kind::Statue, rng.below(4) as u8, 1.0);
            strew(&mut p.props, [0.0, 0.0], 18.0, 30.0, 3, Kind::Brambles, rng);
        }
        // An abbey: its church along the garth, the dormitory and the refectory round it; the
        // gardens, hives and well past them, the brothers' graves by the church.
        (PoiKind::Monastery, 0) => {
            p.building(rect(mul(v, -26.0), u, 62.0, 26.0), Structure::Roofed, Some("monastery"), 0, 2, None, None);
            p.building(rect(mul(u, 44.0), v, 44.0, 20.0), Structure::Roofed, None, 1, 2, Some("Dormitory"), None);
            p.building(rect(mul(v, 26.0), u, 40.0, 20.0), Structure::Roofed, None, 1, 1, Some("Refectory"), None);
            p.plazas.push(rect([0.0, 0.0], u, 44.0, 30.0));
            p.prop([0.0, 0.0], 0.0, Kind::Well, rng.below(4) as u8, 1.0);
            let garden = add(mul(u, -50.0), mul(v, 10.0));
            rows(&mut p.props, garden, v, 34.0, 26.0, 5, 1, Kind::VegRow, rng);
            fence(&mut p.props, &corners(garden, v, 40.0, 32.0), true, Kind::WattleFence, Some(1));
            for k in 0..3 {
                p.prop(add(garden, add(mul(u, -22.0), mul(v, -12.0 + 12.0 * k as f64))), a, Kind::Beehive, rng.below(4) as u8, 1.0);
            }
            rows(&mut p.props, add(mul(u, -6.0), mul(v, -52.0)), u, 30.0, 10.0, 2, 4, Kind::Headstone, rng);
            p.prop(add(mul(u, 20.0), mul(v, -50.0)), 0.0, Kind::Yew, rng.below(4) as u8, 1.0);
            // (At the beds' end, looking over them.)
            p.prop(add(garden, mul(u, 14.5)), a + std::f64::consts::PI, Kind::Scarecrow, rng.below(4) as u8, 1.0);
        }
        // High in the hills: a chapel, the brothers' cells in a row, prayer cairns along the path.
        (PoiKind::Monastery, 1) => {
            p.building(rect([0.0, 0.0], u, 30.0, 18.0), Structure::Roofed, Some("chapel"), 0, 1, None, Some((Material::Slate, Shape::Gable)));
            for k in 0..3 {
                p.building(rect(add(mul(v, 22.0), mul(u, -15.0 + 15.0 * k as f64)), u, 12.0, 12.0), Structure::Roofed, None, 0, 1, Some("Cell"), Some((Material::Slate, Shape::Hip)));
            }
            p.plazas.push(rect(mul(v, 11.0), u, 50.0, 6.0));
            p.prop(add(mul(u, 22.0), mul(v, 10.0)), 0.0, Kind::Well, rng.below(4) as u8, 1.0);
            for k in 0..4 {
                p.prop(add(mul(u, -24.0 - 9.0 * k as f64), mul(v, -6.0 + 3.0 * k as f64)), rng.range(0.0, TAU), Kind::Cairn, rng.below(4) as u8, 0.8);
            }
            strew(&mut p.props, [0.0, 0.0], 30.0, 40.0, 2, Kind::StandingStone, rng);
        }
        // A priory with its watchtower, the dormitory between, a stockade round all.
        (PoiKind::Monastery, _) => {
            p.building(rect(mul(v, -14.0), u, 50.0, 22.0), Structure::Roofed, Some("monastery"), 0, 2, None, None);
            p.building(circle(add(mul(u, 32.0), mul(v, 16.0)), 12.0, 12), Structure::Roofed, Some("watchtower"), 0, 3, None, None);
            p.building(rect(add(mul(u, -12.0), mul(v, 22.0)), u, 34.0, 18.0), Structure::Roofed, None, 1, 2, Some("Dormitory"), None);
            p.plazas.push(rect(mul(v, 5.0), u, 40.0, 16.0));
            let wall: Vec<P> = (0..18).map(|k| polar(a + TAU * k as f64 / 18.0, 58.0)).collect();
            fence(&mut p.props, &wall, true, Kind::Stockade, Some(9));
            p.prop(mul(v, 5.0), 0.0, Kind::Well, rng.below(4) as u8, 1.0);
            rows(&mut p.props, add(mul(u, -30.0), mul(v, 30.0)), u, 14.0, 10.0, 3, 1, Kind::VegRow, rng);
        }
        // A thatched cottage, its herb garden in a wattle fence, a hive or two and the woodpile.
        (PoiKind::Hermitage, 0) => {
            p.clearing = Some(clearing([0.0, 0.0], 34.0, rng));
            p.building(rect(mul(u, -8.0), v, 18.0, 14.0), Structure::Roofed, None, 0, 1, Some("Hermit's house"), thatch);
            let bed = add(mul(u, 10.0), mul(v, 14.0));
            rows(&mut p.props, bed, u, 12.0, 10.0, 3, 1, Kind::VegRow, rng);
            fence(&mut p.props, &corners(bed, u, 16.0, 14.0), true, Kind::WattleFence, Some(0));
            p.prop(add(mul(u, 4.0), mul(v, -12.0)), a, Kind::Beehive, rng.below(4) as u8, 1.0);
            p.prop(add(mul(u, -8.0), mul(v, -14.0)), a, Kind::Firewood, rng.below(4) as u8, 1.0);
            p.prop(add(mul(u, 4.0), mul(v, -2.0)), a + PI * 0.5, Kind::Bench, rng.below(4) as u8, 1.0);
        }
        // A round cell of dry stone, a cairn and a standing stone by it, his fire outside.
        (PoiKind::Hermitage, 1) => {
            p.clearing = Some(clearing([0.0, 0.0], 30.0, rng));
            p.building(circle(mul(u, -6.0), 8.0, 10), Structure::Roofed, None, 0, 1, Some("Hermit's cell"), Some((Material::Stone, Shape::Cone)));
            p.prop(mul(u, 7.0), 0.0, Kind::Campfire, rng.below(4) as u8, 0.9);
            p.prop(add(mul(u, 4.0), mul(v, 12.0)), 0.0, Kind::Cairn, rng.below(4) as u8, 0.9);
            p.prop(add(mul(u, -4.0), mul(v, -14.0)), a, Kind::StandingStone, rng.below(4) as u8, 1.0);
            p.prop(add(mul(u, 10.0), mul(v, -6.0)), a, Kind::Firewood, rng.below(4) as u8, 0.9);
        }
        // A hut beside a little wayside shrine, its saint's statue and flowers before it.
        (PoiKind::Hermitage, _) => {
            p.clearing = Some(clearing([0.0, 0.0], 34.0, rng));
            p.building(rect(mul(u, -10.0), v, 16.0, 12.0), Structure::Roofed, None, 0, 1, Some("Hermit's hut"), thatch);
            p.building(rect(add(mul(u, 10.0), mul(v, 12.0)), u, 10.0, 10.0), Structure::Roofed, Some("shrine"), 0, 1, None, Some((Material::Stone, Shape::Hip)));
            p.prop(add(mul(u, 17.0), mul(v, 12.0)), a, Kind::Statue, rng.below(4) as u8, 0.8);
            strew(&mut p.props, add(mul(u, 17.0), mul(v, 12.0)), 3.0, 7.0, 4, Kind::Flowers, rng);
            p.prop(add(mul(u, 2.0), mul(v, -8.0)), a, Kind::Bench, rng.below(4) as u8, 1.0);
            p.prop(add(mul(u, -10.0), mul(v, -14.0)), a, Kind::Firewood, rng.below(4) as u8, 1.0);
        }
        _ => {}
    }
    p
}
