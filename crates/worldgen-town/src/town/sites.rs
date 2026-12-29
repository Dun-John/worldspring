//! Layouts for points of interest: ruins (broken shells around a courtyard, sometimes a
//! fallen hall, and a stair down to a dungeon or crypt), wizard's towers (a round tower with
//! an outbuilding), roadside inns (inn, stables and a yard beside the road), and the mouths
//! of caves, mines and lava tubes. Same `Layout` as settlements, so battlemaps, site tiles
//! and the gazetteer treat them alike.

use super::catalog::{self, Ward};
use super::geom::*;
use super::{Building, District, Ground, Layout, Structure, castle, clip_walls, rect, wall_pieces};
use crate::World;
use crate::core::rng::{Pcg32, hash2};
use crate::t0::T0;
use crate::t0::islets::Islet;
use crate::t0::settle::{PoiKind, Tier};
use crate::under::UnderKind;
pub use crate::model::consts::SITE_REACH_FT;
pub use crate::model::under::ruin_under;

/// A hag's hut: half its depth (ft), front to back, and half its width (along its front); its
/// shape (`HutShape`) stretches or rounds it.
const HUT_HALF_D_FT: f64 = 9.0;
const HUT_HALF_W_FT: f64 = 12.0;
/// From its front wall to its fire (ft).
const HUT_FIRE_FT: f64 = 8.0;
/// Its clearing's radius (ft), round the middle between the hut and the fire.
const HUT_CLEARING_FT: f64 = 44.0;

pub fn generate(world: &World, t0: &T0, poi: usize, index: u32) -> Layout {
    let p = &t0.pois[poi];
    let center = [p.x, p.y];
    // (A town's outskirts pushed out into a place: its buildings stay in the town's layout.)
    if p.kind == PoiKind::Place {
        return Layout { site: true, ..Layout::empty(index, center, 0.0, Tier::Village) };
    }
    // (Keyed by its seed, or a created site's by its id, not its place in the list: `rng_key`.)
    let key = super::rng_key(t0, t0.settlements.len() + poi);
    let mut rng = Pcg32::new(hash2(world.stream("site"), key, p.seed as i64), 41);
    // The ground the map draws round it (`Shore`): every site's buildings stand on it (0.67: on the
    // T0 grid's, a hillside's tower stood tens of feet into the hill). A site created by hand is laid
    // out on it too (as it was placed: `agent::creation_spot`), and so is a hag's hut (its clearing
    // level with the swamp round it); the world's other sites are laid out on the T0 grid they were
    // placed on (which way a mouth opens, which buildings are dry), so none moves.
    let r = SITE_REACH_FT;
    let drawn_ground = super::Shore::new(world, t0, [center[0] - r, center[1] - r, center[0] + r, center[1] + r]);
    let shore = (poi >= t0.base_pois || matches!(p.kind, PoiKind::HagHut | PoiKind::DruidGrove | PoiKind::Hideout | PoiKind::Mausoleum | PoiKind::Monastery | PoiKind::Hermitage)).then_some(&drawn_ground);
    let ground = |q: P| match &shore {
        Some(s) => s.ground(add(q, center)),
        None => t0.land_at(center[0] + q[0], center[1] + q[1]),
    };
    let dry = |poly: &[P]| {
        poly.iter().all(|q| match &shore {
            Some(s) => !s.wet(add(*q, center)),
            None => (t0.sample_water(center[0] + q[0], center[1] + q[1]) as f64) < ground(*q),
        })
    };
    let pad = |poly: &[P]| {
        let n = poly.len() as f64;
        (poly.iter().map(|q| drawn_ground.ground(add(*q, center))).sum::<f64>() / n) as f32
    };
    let mut buildings: Vec<Building> = Vec::new();
    let mut plazas: Vec<Vec<P>> = Vec::new();
    // (A castle's bailey: an open yard of grass.)
    let mut baileys: Vec<Vec<P>> = Vec::new();
    let mut entrances: Vec<super::Entrance> = Vec::new();
    let mut yards: Vec<(Vec<P>, f32)> = Vec::new();
    let mut props: Vec<super::Prop> = Vec::new();
    // A castle's or wall's works (local): built on a layout of their own, then taken from it.
    let mut works = scratch(index);
    // (Its walls as the nearest settlement builds them, neither rich nor poor: item 104.)
    let near = |s: &&crate::t0::settle::Settlement| (s.x - center[0]) * (s.x - center[0]) + (s.y - center[1]) * (s.y - center[1]);
    if let Some(s) = t0.settlements.iter().min_by(|a, b| near(a).total_cmp(&near(b))) {
        works.wall_style = super::wallstyle::WallStyle::with(s.culture % 5, false, false, s.seed);
    }
    // (R5 towns, M18: a wall in or round a town as that town builds its own, rich or poor.)
    if p.kind == PoiKind::Wall && let Some(s) = super::handwall::town_of_wall(t0, center) {
        works.wall_style = super::wallstyle::WallStyle::of(s);
    }
    let created = poi.checked_sub(t0.base_pois).and_then(|k| world.file.edits.created.get(k));
    // (A plot drawn by hand: its outline filled as a hand town's block, `hand::plot_layout`.)
    if p.kind == PoiKind::Plot && let Some(c) = created {
        return super::hand::plot_layout(world, t0, t0.settlements.len() + poi, c);
    }
    // Uphill (unit, local): passages run into the hill.
    let uphill = |q: P| {
        let e = 60.0;
        let g = [ground(add(q, [e, 0.0])) - ground(add(q, [-e, 0.0])), ground(add(q, [0.0, e])) - ground(add(q, [0.0, -e]))];
        let l = len(g);
        if l < 1e-6 { None } else { Some(mul(g, 1.0 / l)) }
    };
    let any_dir = |rng: &mut Pcg32| {
        let a = rng.range(0.0, std::f64::consts::TAU);
        [libm::cos(a), libm::sin(a)]
    };
    let push = |poly: Vec<P>, structure: Structure, func: Option<&str>, residential: usize, floors: u8, buildings: &mut Vec<Building>| {
        if poly.len() < 3 || !dry(&poly) || buildings.iter().any(|b| b.poly.iter().any(|q| contains(&poly, *q)) || poly.iter().any(|q| contains(&b.poly, *q))) {
            return;
        }
        let pad_ft = pad(&poly);
        buildings.push(Building {
            poly,
            ward: Ward::Rural,
            func: func.and_then(catalog::index_of).map(|i| i as u16),
            residential: residential as u8,
            name: None,
            floors,
            pad_ft,
            structure,
            roof: None,
            tint: None,
            material: None,
            shape: None,
            shade: None,
            id: 0,
            parts: Vec::new(),
            keep: None,
            deck: None,
        });
    };
    match p.kind {
        PoiKind::Ruin => {
            // A courtyard ringed by broken shells; sometimes a great hall in the middle.
            let yard = rng.range(35.0, 70.0);
            let n = 3 + rng.below(5) as usize;
            let a0 = rng.range(0.0, std::f64::consts::TAU);
            let mut dir = [libm::cos(a0), libm::sin(a0)];
            // A dungeon under the hold, or its crypt (from the seed alone, so placement knows the
            // theme: `ruin_under`). A dwarven hall's gate is cut into the hill (or a crag the
            // battlemap raises), the ruined outbuildings standing before it.
            let site = t0.created_site(poi);
            let bare = site.is_some_and(|c| c.bare);
            let kind = site.and_then(|c| c.under).unwrap_or_else(|| ruin_under(world, p.seed));
            let dwarven = !bare && crate::under::surface::theme_at(world, t0, t0.settlements.len() + poi, 0, kind, true).key == "dwarven_hall";
            let gate = dwarven.then(|| uphill([0.0, 0.0]).unwrap_or(dir));
            for k in 0..n {
                let a = a0 + std::f64::consts::TAU * (k as f64 + rng.range(-0.2, 0.2)) / n as f64;
                let (w, d) = (rng.range(24.0, 48.0), rng.range(18.0, 30.0));
                let c = [(yard + 0.5 * d) * libm::cos(a), (yard + 0.5 * d) * libm::sin(a)];
                if gate.is_some_and(|g| c[0] * g[0] + c[1] * g[1] > -0.3 * len(c)) {
                    continue;
                }
                push(rect(c, [-libm::sin(a), libm::cos(a)], w, d), Structure::Ruin, None, catalog::RUINED, 1, &mut buildings);
            }
            if rng.next_f64() < 0.5 && gate.is_none() {
                let a = rng.range(0.0, std::f64::consts::PI);
                dir = [libm::cos(a), libm::sin(a)];
                push(rect([0.0, 0.0], dir, yard * 1.1, yard * 0.7), Structure::Ruin, None, catalog::RUINED, 1, &mut buildings);
            } else if let Some(g) = gate {
                dir = g;
                plazas.push(circle(mul(g, -0.6 * yard), yard * 0.5, 10));
            } else {
                plazas.push(circle([0.0, 0.0], yard * 0.6, 10));
            }
            // A stair down in the middle, square to the old hall (or facing the first shell).
            let _ = rng.next_f64();
            if !bare {
                entrances.push(super::Entrance { at: mul(dir, -7.5), dir, kind, id: 0 });
            }
        }
        PoiKind::Cave => {
            let dir = uphill([0.0, 0.0]).unwrap_or_else(|| any_dir(&mut rng));
            entrances.push(super::Entrance { at: [0.0, 0.0], dir, kind: UnderKind::Cave, id: 0 });
        }
        PoiKind::Mine => {
            // The adit runs into the hill; the miners' shed and the yard stand below it.
            let dir = uphill([0.0, 0.0]).unwrap_or_else(|| any_dir(&mut rng));
            let side = [-dir[1], dir[0]];
            entrances.push(super::Entrance { at: [0.0, 0.0], dir, kind: UnderKind::Mine, id: 0 });
            push(rect(add(mul(dir, -40.0), mul(side, 28.0)), dir, 26.0, 18.0), Structure::Roofed, None, 1, 1, &mut buildings);
            plazas.push(rect(mul(dir, -30.0), dir, 40.0, 30.0));
        }
        PoiKind::LavaTube => {
            // Tubes run down the flank, the way the lava flowed.
            let dir = uphill([0.0, 0.0]).map(|u| mul(u, -1.0)).unwrap_or_else(|| any_dir(&mut rng));
            entrances.push(super::Entrance { at: [0.0, 0.0], dir, kind: UnderKind::LavaTube, id: 0 });
        }
        PoiKind::Entrance => {
            // Just the way down: into the hill for caves and mines, down the flank for lava
            // tubes; stairs square to the battlemap's grid, on a square's middle.
            let kind = t0.created_site(poi).and_then(|c| c.under).unwrap_or(UnderKind::Dungeon);
            let (at, dir) = match kind {
                UnderKind::Cave | UnderKind::Mine => ([0.0, 0.0], uphill([0.0, 0.0]).unwrap_or_else(|| any_dir(&mut rng))),
                UnderKind::LavaTube => ([0.0, 0.0], uphill([0.0, 0.0]).map(|u| mul(u, -1.0)).unwrap_or_else(|| any_dir(&mut rng))),
                _ => {
                    let sq = crate::battle::SQUARE_FT;
                    let snap = |v: f64| crate::core::floor(v / sq) * sq + 0.5 * sq - v;
                    ([snap(center[0]), snap(center[1])], [[1.0, 0.0], [0.0, 1.0], [-1.0, 0.0], [0.0, -1.0]][rng.below(4) as usize])
                }
            };
            entrances.push(super::Entrance { at, dir, kind, id: 0 });
        }
        PoiKind::Tower => {
            // Its form (0.67, from its seed alone; the draws as before, so its annex stays put): a
            // slender round tower under a cone (as it was), an octagon under a slate or copper
            // spire, a square tower under a pyramid of tiles or slate, or a broad, squat round one
            // under a copper dome; tall as it was, the squat one a storey or two lower.
            use super::roof::{Material, Shape};
            let r = rng.range(16.0, 22.0);
            let floors = 4 + rng.below(3) as u8;
            let form = (hash2(0x746f7772, p.seed as i64, 1) % 4) as u8;
            let (poly, floors, roof) = match form {
                1 => (circle([0.0, 0.0], r, 8), floors, Some((if p.seed % 2 == 0 { Material::Slate } else { Material::Copper }, Shape::Cone))),
                2 => (rect([0.0, 0.0], [libm::cos(p.seed as f64), libm::sin(p.seed as f64)], 1.7 * r, 1.7 * r), floors, Some((if p.seed % 2 == 0 { Material::ClayTile } else { Material::Slate }, Shape::Hip))),
                3 => (circle([0.0, 0.0], r + 5.0, 16), floors - 1 - (p.seed % 2) as u8, Some((Material::Copper, Shape::Dome))),
                _ => (circle([0.0, 0.0], r, 14), floors, None),
            };
            let r = if form == 3 { r + 5.0 } else { r };
            let n = buildings.len();
            push(poly, Structure::Roofed, None, catalog::WIZARD_TOWER, floors, &mut buildings);
            if let (Some(b), Some((m, s))) = (buildings.get_mut(n), roof) {
                b.material = Some(m as u8);
                b.shape = Some(s as u8);
            }
            let a = rng.range(0.0, std::f64::consts::TAU);
            let c = [(r + 24.0) * libm::cos(a), (r + 24.0) * libm::sin(a)];
            push(rect(c, [-libm::sin(a), libm::cos(a)], 26.0, 18.0), Structure::Roofed, None, 1, 1, &mut buildings);
        }
        PoiKind::HagHut => {
            // One thatched hovel on a dry clearing in the swamp, its door toward its fire at the
            // site's middle (a building's front faces its layout's middle with no street near);
            // a drying rack and firewood to either side of the fire, old bones by the door and
            // toadstools behind. The clearing and the hut's floor are one level: the ground there,
            // or just over the swamp's water where that is higher.
            use crate::battle::Kind;
            use std::f64::consts::{PI, TAU};
            let a = rng.range(0.0, TAU);
            let u = [libm::cos(a), libm::sin(a)];
            let v = [-u[1], u[0]];
            // Its shape (0.67, from its seed alone): a square-ish hovel (hipped thatch), a round one
            // (a cone of thatch), a long one (gabled turf) or a crooked one, its corners pushed out
            // of true (hipped thatch).
            let shape = (hash2(0x68757473, p.seed as i64, 1) % 4) as u8;
            let (hd, hw) = match shape {
                1 => (HUT_HALF_D_FT + 1.0, HUT_HALF_D_FT + 1.0),
                2 => (HUT_HALF_D_FT - 1.5, HUT_HALF_W_FT + 4.0),
                _ => (HUT_HALF_D_FT, HUT_HALF_W_FT),
            };
            let hut_at = mul(u, -(hd + HUT_FIRE_FT));
            let poly = match shape {
                1 => circle(hut_at, hd, 12),
                3 => {
                    let mut q = rect(hut_at, v, 2.0 * hw, 2.0 * hd);
                    for c in q.iter_mut() {
                        let o = sub(*c, hut_at);
                        *c = add(hut_at, mul(o, rng.range(0.9, 1.12)));
                    }
                    q
                }
                _ => rect(hut_at, v, 2.0 * hw, 2.0 * hd),
            };
            let (material, roof_shape) = match shape {
                1 => (super::roof::Material::Thatch, super::roof::Shape::Cone),
                2 => (super::roof::Material::Turf, super::roof::Shape::Gable),
                _ => (super::roof::Material::Thatch, super::roof::Shape::Hip),
            };
            let mid = mul(u, -0.5 * (hd + HUT_FIRE_FT));
            let r = HUT_CLEARING_FT;
            let clearing: Vec<P> = (0..16)
                .map(|k| {
                    let t = a + TAU * k as f64 / 16.0;
                    add(mid, mul([libm::cos(t), libm::sin(t)], r * rng.range(0.92, 1.08)))
                })
                .collect();
            let n = clearing.len() as f64;
            let wet = clearing.iter().map(|q| t0.sample_water(center[0] + q[0], center[1] + q[1]) as f64).sum::<f64>() / n;
            let level = (pad(&clearing) as f64).max(wet + 0.5) as f32;
            // (Its building lies in its clearing: the battlemap levels the clearing to its floor.)
            yards.push((clearing, level));
            buildings.push(Building {
                poly,
                ward: Ward::Rural,
                func: None,
                residential: 0,
                name: Some("Hag's hut".into()),
                floors: 1,
                pad_ft: level,
                structure: Structure::Roofed,
                roof: None,
                tint: None,
                material: Some(material as u8),
                shape: Some(roof_shape as u8),
                shade: None,
                id: 0,
                parts: Vec::new(),
                keep: None,
                deck: None,
            });
            // (Out from the hut's front by `d` ft, `s` ft to its side.)
            let by = |d: f64, s: f64| add(add(hut_at, mul(u, hd + d)), mul(v, s));
            let mut prop = |at: P, rot: f64, kind: Kind, variant: u8, scale: f64| props.push(super::Prop { at, rot: rot as f32, kind, variant, scale: scale as f32 });
            prop([0.0, 0.0], rng.range(0.0, TAU), Kind::Campfire, rng.below(8) as u8, 1.0);
            let side = if rng.below(2) == 0 { 1.0 } else { -1.0 };
            prop(by(HUT_FIRE_FT - 1.0, side * 12.0), a + 0.5 * PI, Kind::NetRack, rng.below(8) as u8, 0.8);
            prop(by(HUT_FIRE_FT - 2.0, -side * 10.0), rng.range(0.0, TAU), Kind::Firewood, rng.below(8) as u8, 0.9);
            for k in 0..1 + rng.below(2) as usize {
                prop(by(rng.range(2.0, 4.0), side * (4.0 + 4.0 * k as f64)), rng.range(0.0, TAU), Kind::Bones, rng.below(8) as u8, rng.range(0.8, 1.0));
            }
            prop(by(-2.0 * hd - rng.range(3.0, 5.0), rng.range(-6.0, 6.0)), rng.range(0.0, TAU), Kind::Mushrooms, rng.below(8) as u8, rng.range(0.8, 1.0));
            // (0.67) More of her things: a rain barrel and a crate by the walls, a second rack, a
            // pile of skulls on a stake by the way in; a willow or two, dead trees and reeds at the
            // clearing's edge, toadstools in its shade.
            prop(by(-hd + rng.range(-2.0, 2.0), side * (hw + 2.5)), 0.0, Kind::Barrel, rng.below(8) as u8, 0.9);
            prop(by(-hd + rng.range(-3.0, 1.0), -side * (hw + 2.5)), rng.range(0.0, TAU), Kind::Crate, rng.below(8) as u8, 0.9);
            prop(by(HUT_FIRE_FT + 6.0, -side * 14.0), a + 0.5 * PI, Kind::NetRack, rng.below(8) as u8, 0.8);
            prop(by(HUT_FIRE_FT + 12.0, side * rng.range(4.0, 8.0)), a, Kind::IdolHead, rng.below(8) as u8, 0.6);
            let edge = |t: f64, f: f64| add(mid, mul([libm::cos(t), libm::sin(t)], HUT_CLEARING_FT * f));
            for k in 0..1 + rng.below(2) as usize {
                prop(edge(a + PI + rng.range(-1.2, 1.2) + 0.6 * k as f64, 0.95), 0.0, Kind::TreeWillow, rng.below(8) as u8, rng.range(0.9, 1.1));
            }
            prop(edge(a + rng.range(1.0, 2.0), 0.9), 0.0, Kind::TreeDead, rng.below(8) as u8, 1.0);
            for _ in 0..3 + rng.below(3) as usize {
                prop(edge(rng.range(0.0, TAU), rng.range(0.88, 1.0)), 0.0, Kind::Reeds, rng.below(8) as u8, rng.range(0.8, 1.1));
            }
            for _ in 0..2 {
                prop(edge(rng.range(0.0, TAU), rng.range(0.6, 0.8)), 0.0, Kind::Mushrooms, rng.below(8) as u8, rng.range(0.7, 0.9));
            }
        }
        PoiKind::DruidGrove | PoiKind::Hideout | PoiKind::Mausoleum | PoiKind::Monastery | PoiKind::Hermitage => {
            // 0.67's lone sites, each in one of its looks (`lone`): from the seed alone, by a
            // hash of its own, so the look is known without laying the site out.
            let look = super::lone::look(p.seed);
            let plan = super::lone::plan(p.kind, look, &mut rng, uphill([0.0, 0.0]));
            let level = plan.clearing.as_ref().map(|c| {
                let wet = c.iter().map(|q| t0.sample_water(center[0] + q[0], center[1] + q[1]) as f64).sum::<f64>() / c.len() as f64;
                (pad(c) as f64).max(wet + 0.5) as f32
            });
            for s in plan.buildings {
                let n = buildings.len();
                push(s.poly, s.structure, s.func, s.residential, s.floors, &mut buildings);
                if let Some(b) = buildings.get_mut(n) {
                    b.name = s.name.map(String::from);
                    if let Some((m, sh)) = s.roof {
                        b.material = Some(m as u8);
                        b.shape = Some(sh as u8);
                    }
                    if let (Some(c), Some(l)) = (&plan.clearing, level)
                        && contains(c, centroid(&b.poly))
                    {
                        b.pad_ft = l;
                    }
                }
            }
            if let (Some(c), Some(l)) = (plan.clearing, level) {
                yards.push((c, l));
            }
            plazas.extend(plan.plazas);
            props.extend(plan.props);
            for (at, dir, kind) in plan.entrances {
                entrances.push(super::Entrance { at, dir, kind, id: 0 });
            }
        }
        PoiKind::Camp => {
            // A clearing trodden bare round a stone-ringed fire; tents round it with their
            // doors to the fire (the leader's pavilion a little farther out); bedrolls and the
            // firewood by the fire in the gaps between tents, a cart with its stores at the edge.
            use crate::battle::Kind;
            use std::f64::consts::{PI, TAU};
            let r = rng.range(32.0, 42.0);
            let a0 = rng.range(0.0, TAU);
            let clearing: Vec<P> = (0..16)
                .map(|k| {
                    let a = a0 + TAU * k as f64 / 16.0;
                    let rr = r * rng.range(0.9, 1.1);
                    [rr * libm::cos(a), rr * libm::sin(a)]
                })
                .collect();
            let level = (pad(&clearing) + ground([0.0, 0.0]) as f32) * 0.5;
            yards.push((clearing, level));
            let polar = |d: f64, a: f64| [d * libm::cos(a), d * libm::sin(a)];
            let mut prop = |at: P, rot: f64, kind: Kind, variant: u8, scale: f64| props.push(super::Prop { at, rot: rot as f32, kind, variant, scale: scale as f32 });
            prop([0.0, 0.0], rng.range(0.0, TAU), Kind::Campfire, rng.below(4) as u8, 1.0);
            let tents = 4 + rng.below(4) as usize;
            let lead = rng.below(tents as u32) as usize;
            let ring = r * 0.62;
            for t in 0..tents {
                let a = a0 + TAU * (t as f64 + rng.range(-0.12, 0.12)) / tents as f64;
                // (A tent is drawn with its door along +x: turned to face the fire.)
                if t == lead {
                    prop(polar(ring + 4.0, a), a + PI, Kind::Tent, 3, 1.45);
                } else {
                    prop(polar(ring + rng.range(-2.5, 2.5), a), a + PI, Kind::Tent, rng.below(3) as u8, rng.range(0.9, 1.05));
                }
            }
            // The gaps between tents: the cart in one, the firewood in the next, bedrolls
            // (feet to the fire) in the rest, up to three.
            let gap = |g: usize| a0 + TAU * (g as f64 + 0.5) / tents as f64;
            let g0 = rng.below(tents as u32) as usize;
            let ca = gap(g0);
            let tangent = ca + 0.5 * PI;
            prop(polar(r - 5.0, ca), tangent, Kind::Cart, rng.below(4) as u8, 1.0);
            for (k, kind) in [Kind::Barrel, Kind::Crate].into_iter().enumerate() {
                let side = if k == 0 { 1.0 } else { -1.0 };
                prop(add(polar(r - 7.0, ca), polar(side * 10.0, tangent)), rng.range(0.0, TAU), kind, rng.below(4) as u8, 1.0);
            }
            prop(polar(14.0, gap(g0 + 1)), gap(g0 + 1) + 0.5 * PI, Kind::Firewood, rng.below(4) as u8, 1.0);
            for g in (g0 + 2..g0 + tents).take(3) {
                let a = gap(g) + rng.range(-0.1, 0.1);
                prop(polar(rng.range(9.0, 11.0), a), a, Kind::Bedroll, rng.below(4) as u8, 1.0);
            }
        }
        PoiKind::Castle => {
            if let Some(c) = crate::lod::crags::of_poi(world, t0, poi) {
                // (One of the world's own, on its rock.)
                let r = c.radius() + 60.0;
                let open = Open::new(world, t0, center, &[[center[0] - r, center[1] - r], [center[0] + r, center[1] + r]]);
                let foot = c.approach().last().map(|p| nearest_road(t0, *p, 3_000.0).map(|q| sub(q, center))).unwrap_or_default();
                super::castle::lone(&open, c, center, foot, None, &mut rng, &mut works);
                entrances.append(&mut works.entrances);
                let ruined = crate::core::rng::unit(hash2(p.seed, 0x7215, 1)) < 0.25;
                if ruined {
                    ruin_works(&mut works, &mut rng);
                }
                // (About half of those half fallen, their keep still roofed, have one too, where their yard has good room;
                // a great one's planned dungeon is under its keep.)
                let half = !ruined && c.kind == crate::lod::crags::CragKind::Patched && !c.great && crate::core::rng::unit(hash2(p.seed, 0x9a1f, 1)) < 0.5;
                if ruined || half {
                    // (Its way down, its keep's cellar stair gone: a broken stair in the yard beside the keep; a
                    // great one's to its planned dungeon, `under::landmark`.)
                    if entrances.is_empty() {
                        let kind = if c.kind == crate::lod::crags::CragKind::Spire { UnderKind::Crypt } else { UnderKind::Dungeon };
                        let ring: Vec<P> = c.ring.iter().map(|q| sub(c.world(q[0], q[1]), center)).collect();
                        entrances.extend(ruin_stair(&open, &|q| c.yard_at(add(q, center)), &ring, (sub(c.at, center), c.up), kind, &[], &works, ruined));
                    }
                }
                buildings = std::mem::take(&mut works.buildings);
                baileys.extend(works.plazas.drain(..).map(|p| p.pts));
            } else if let Some(c) = created {
                castle_site(world, t0, c, center, &mut rng, &mut works, &mut Default::default());
                entrances.append(&mut works.entrances);
                buildings = std::mem::take(&mut works.buildings);
                for p in works.plazas.drain(..) {
                    if p.kind == super::PlazaKind::Bailey { baileys.push(p.pts) } else { plazas.push(p.pts) }
                }
            }
        }
        PoiKind::Wall => {
            if let Some(c) = created {
                wall_site(world, t0, c, center, &mut works);
            }
        }
        // (Laid out as a settlement, `town::generate`; never here.)
        PoiKind::Settlement | PoiKind::Plot | PoiKind::Place => {}
        PoiKind::Building => {
            // Drawn by hand: one building, as the world file has it.
            if let Some(c) = created {
                let poly: Vec<P> = c.poly.iter().map(|q| sub(*q, center)).collect();
                // (R5 M20: on a deck put down by hand, at its level, with no cellar; none once
                // the deck is gone.)
                match c.on.as_deref() {
                    Some(on) => {
                        if let Some((top, line)) = crate::wharf::deck_of(world, t0, on).filter(|_| poly.len() >= 3) {
                            let top = crate::wharf::deck_level_at(world, t0, on, crate::town::centroid(&c.poly)).unwrap_or(top);
                            let mut b = drawn(c, poly, top, &mut rng, t0, center);
                            b.deck = Some(line);
                            buildings.push(b);
                        }
                    }
                    None if poly.len() >= 3 => {
                        let pad_ft = Open::new(world, t0, center, &c.poly).pad(&poly);
                        buildings.push(drawn(c, poly, pad_ft, &mut rng, t0, center));
                    }
                    None => {}
                }
            }
        }
        PoiKind::Waystation => {
            // Beside the road: find its direction here and set the buildings back from it.
            let mut dir = [1.0, 0.0];
            let mut best = f64::MAX;
            for (ri, k) in t0.roads.segments_near([p.x - 400.0, p.y - 400.0, p.x + 400.0, p.y + 400.0], 0.0) {
                let rc = &t0.roads.roads[ri as usize];
                for j in 0..16 {
                    let a = rc.eval(k as usize, j as f64 / 16.0, 5.0, t0.cell_ft).p;
                    let b = rc.eval(k as usize, (j + 1) as f64 / 16.0, 5.0, t0.cell_ft).p;
                    let d = seg_dist(center, a, b);
                    if d < best {
                        best = d;
                        dir = mul(sub(b, a), 1.0 / dist(a, b).max(1e-9));
                    }
                }
            }
            let side = if rng.next_f64() < 0.5 { 1.0 } else { -1.0 };
            let nrm = mul([-dir[1], dir[0]], side);
            // The site stands on the road; buildings face it from one side.
            let at = |along: f64, out: f64| add(mul(dir, along), mul(nrm, out));
            push(rect(at(0.0, 40.0), dir, 56.0, 34.0), Structure::Roofed, Some("inn"), 0, 2, &mut buildings);
            push(rect(at(48.0, 44.0), dir, 34.0, 26.0), Structure::Roofed, Some("stables"), 0, 1, &mut buildings);
            plazas.push(rect(at(20.0, 88.0), dir, 70.0, 40.0));
        }
    }
    // (0.67) The older sites' looks: the same layout, dressed one of three ways (`lone::look`), from a
    // stream of their own so nothing laid out above moves. Each extra keeps off the buildings and
    // the props already there; look 0 is the site as it was.
    if matches!(p.kind, PoiKind::Ruin | PoiKind::Tower | PoiKind::Camp | PoiKind::Waystation | PoiKind::Cave | PoiKind::Mine | PoiKind::LavaTube | PoiKind::HagHut) {
        let look = super::lone::look(p.seed);
        let mut xr = Pcg32::new(hash2(world.stream("site.look"), key, p.seed as i64), 43);
        let mut extra: Vec<super::Prop> = Vec::new();
        dress(p.kind, look, &mut xr, &buildings, &plazas, &entrances, &mut extra);
        for e in extra {
            let clear = |q: &super::Prop| dist(q.at, e.at) < 3.5;
            if buildings.iter().any(|b| contains(&b.poly, e.at)) || props.iter().any(clear) || entrances.iter().any(|n| dist(n.at, e.at) < 8.0) || !dry(&[e.at]) {
                continue;
            }
            props.push(e);
        }
    }
    super::wallstyle::shape_rest(&mut works, [0.0, 0.0]);
    let super::Layout { mut walls, mut towers, mut gate_towers, mut castles, mut square_towers, mut tower_forms, wall_style, mut mottes, mut moats, mut roads, mut bridges, mut spans, mut stairs, mut stone_stairs, .. } = works;
    let mut bb = [f64::MAX, f64::MAX, f64::MIN, f64::MIN];
    let reach = |q: &P, r: f64| [[q[0] - r, q[1] - r], [q[0] + r, q[1] + r]];
    let tower_reach = towers.iter().flat_map(|t| reach(t, 11.0)).chain(gate_towers.iter().flat_map(|t| reach(t, 15.0)));
    for q in buildings.iter().flat_map(|b| b.poly.iter()).chain(plazas.iter().flatten()).chain(baileys.iter().flatten()).chain(yards.iter().flat_map(|y| y.0.iter())).chain(walls.iter().flatten()).chain(roads.iter().flat_map(|r| r.0.iter())).copied().chain(tower_reach) {
        let q = &q;
        let w = add(*q, center);
        bb = [bb[0].min(w[0]), bb[1].min(w[1]), bb[2].max(w[0]), bb[3].max(w[1])];
    }
    for b in &mut buildings {
        b.poly.iter_mut().chain(b.parts.iter_mut().flat_map(|p| p.poly.iter_mut())).for_each(|q| *q = add(*q, center));
    }
    for poly in plazas.iter_mut().chain(&mut baileys) {
        poly.iter_mut().for_each(|q| *q = add(*q, center));
    }
    for e in &mut entrances {
        e.at = add(e.at, center);
    }
    for (poly, _) in &mut yards {
        poly.iter_mut().for_each(|q| *q = add(*q, center));
    }
    for p in &mut props {
        p.at = add(p.at, center);
    }
    walls.iter_mut().flatten().chain(&mut towers).chain(&mut gate_towers).for_each(|q| *q = add(*q, center));
    for c in &mut castles {
        c.0 = add(c.0, center);
    }
    for t in &mut square_towers {
        t.0 = add(t.0, center);
    }
    for t in &mut tower_forms {
        t.0 = add(t.0, center);
    }
    roads.iter_mut().flat_map(|r| &mut r.0).chain(bridges.iter_mut().flatten()).chain(spans.iter_mut().flat_map(|s| &mut s.0)).chain(stairs.iter_mut().flat_map(|s| &mut s.pts)).chain(stone_stairs.iter_mut().flat_map(|s| &mut s.line)).for_each(|q| *q = add(*q, center));
    for m in &mut mottes {
        m.at = add(m.at, center);
    }
    for m in &mut moats {
        m.shift(center);
        bb = [bb[0].min(m.bbox[0]), bb[1].min(m.bbox[1]), bb[2].max(m.bbox[2]), bb[3].max(m.bbox[3])];
    }
    // A castle is picked anywhere in its walls; a wall on its line (`gazetteer::query`).
    let radius = match p.kind {
        PoiKind::Castle => match created {
            Some(c) => c.poly.iter().map(|q| dist(*q, center)).fold(0.0, f64::max),
            None => castles.first().map_or(80.0, |c| c.1),
        },
        PoiKind::Wall => 30.0,
        _ => 80.0,
    };
    let mut l = Layout {
        walls,
        towers,
        plazas: plazas.into_iter().map(|pts| super::Plaza { pts, kind: super::PlazaKind::Yard, spot: super::places::Spot::None }).chain(baileys.into_iter().map(|pts| super::Plaza { pts, kind: super::PlazaKind::Bailey, spot: super::places::Spot::None })).collect(),
        buildings,
        gate_towers,
        castles,
        square_towers,
        tower_forms,
        wall_style,
        mottes,
        moats,
        roads,
        bridges,
        spans,
        stairs,
        stone_stairs,
        bbox: if bb[0] <= bb[2] { bb } else { [center[0] - 40.0, center[1] - 40.0, center[0] + 40.0, center[1] + 40.0] },
        site: true,
        entrances,
        yards,
        props,
        ..Layout::empty(index, center, radius, Tier::Village)
    };
    let d2 = |s: &&crate::t0::settle::Settlement| (s.x - center[0]) * (s.x - center[0]) + (s.y - center[1]) * (s.y - center[1]);
    let culture = t0.settlements.iter().min_by(|a, b| d2(a).total_cmp(&d2(b))).map_or(0, |s| s.culture);
    l.set_roofs(world, t0, culture);
    l.number();
    // (A building drawn by hand keeps its outline.)
    if p.kind != PoiKind::Building {
        super::round_off(&mut l, None);
    }
    // (R5 towns: a hand castle's pieces as changed by hand.)
    if let Some(c) = created.filter(|c| c.kind == "castle") {
        super::pieces::apply(world, t0, c, &mut l);
    }
    l
}

/// A building drawn by hand (footprint local to its point): its function (a business, else a
/// home; a house by default), storeys, structure, roof and tint as chosen; named as created,
/// else as its trade would be.
fn drawn(c: &crate::world::Created, poly: Vec<P>, pad_ft: f32, rng: &mut Pcg32, t0: &T0, center: P) -> Building {
    let ruin = c.structure.as_deref() == Some("ruin");
    let (func, residential) = func_of(c.func.as_deref().unwrap_or(""), ruin);
    let name = Some(c.name.trim().to_string()).filter(|n| !n.is_empty()).or_else(|| trade_name(func, rng, t0, center, []));
    let tower = func.is_none() && residential as usize == catalog::WIZARD_TOWER;
    let mut b = Building {
        poly,
        ward: Ward::Rural,
        func,
        residential,
        name,
        floors: c.floors.unwrap_or(if tower { 4 } else { 1 }).max(1),
        pad_ft,
        structure: Structure::Roofed,
        roof: None,
        tint: None,
        material: None,
        shape: None,
            shade: None,
        id: 0,
        parts: Vec::new(),
        keep: None,
        deck: None,
    };
    apply_looks(&mut b, c.roof.as_deref(), c.tint.as_deref(), c.structure.as_deref());
    apply_roof(&mut b, c.material.as_deref(), c.shape.as_deref(), c.shade);
    b
}

/// How far a `faces` chord may be from its building's middle (ft): a row's deepest lot (120)
/// set back from a wide road, with room to spare.
const FACES_REACH_FT: f64 = 160.0;

/// (Roadmap 6 R4) What a drawn building's layout `l` fronts on: its created entry's `faces`
/// chord (world ft; a row's house, toward the row's road).
pub fn faces(world: &World, t0: &T0, l: &Layout) -> Option<[P; 2]> {
    if !l.site {
        return None;
    }
    let c = crate::sitelinks::created_of(world, t0, l.index as usize)?;
    // (A chord left far behind by a footprint moved since is no front: ignored.)
    let mid = centroid(&c.poly);
    c.faces.filter(|f| c.kind == "building" && !c.removed && (c.poly.is_empty() || seg_dist(mid, f[0], f[1]) <= FACES_REACH_FT))
}

/// A roof material (`roof::MATERIALS`) and shape (`roof::SHAPES`) chosen by hand; each not given
/// stays as it is.
pub fn apply_roof(b: &mut Building, material: Option<&str>, shape: Option<&str>, shade: Option<u8>) {
    if let Some(m) = material.and_then(super::roof::Material::by_name) {
        b.material = Some(m as u8);
    }
    if let Some(s) = shape.and_then(super::roof::Shape::by_name) {
        b.shape = Some(s as u8);
    }
    if shade.is_some() {
        b.shade = shade;
    }
}

/// A building's function from a catalog key or a home (`BUILDING_HOMES`); else a house, or a
/// ruined building for a ruin. (`func`, `residential`)
pub fn func_of(key: &str, ruin: bool) -> (Option<u16>, u8) {
    use crate::world::BUILDING_HOMES;
    let func = catalog::index_of(key);
    let home = BUILDING_HOMES.iter().position(|h| *h == key);
    let residential = if ruin && func.is_none() && home.is_none() { catalog::RUINED } else { home.unwrap_or(1) };
    debug_assert!(residential < catalog::RESIDENTIAL.len());
    (func.map(|i| i as u16), residential as u8)
}

/// The name a business would have here (in the nearest settlement's culture), its key words and
/// head noun unlike those of the businesses named `town` (`Locale::beside`); none for a home.
pub fn trade_name<'a>(func: Option<u16>, rng: &mut Pcg32, t0: &T0, center: P, town: impl IntoIterator<Item = &'a str>) -> Option<String> {
    let f = &catalog::CATALOG[func? as usize];
    let culture = t0.settlements.iter().min_by(|a, b| (a.x - center[0]).hypot(a.y - center[1]).total_cmp(&(b.x - center[0]).hypot(b.y - center[1]))).map_or(0, |s| s.culture as usize);
    let mut namer = crate::t0::names::Namer::new(rng.next_u32() as u64);
    super::business_name(f, &mut namer, &mut super::Locale::beside(culture, town), None)
}

/// A roof (`ROOFS`), tint (`TINTS`) and structure (`STRUCTURES`) chosen by hand; each not
/// given stays as it is.
pub fn apply_looks(b: &mut Building, roof: Option<&str>, tint: Option<&str>, structure: Option<&str>) {
    use super::RoofStyle;
    use crate::world::TINTS;
    match roof {
        Some("hip") => b.roof = Some(RoofStyle::Hip),
        Some("battlements") => b.roof = Some(RoofStyle::Battlements),
        Some("cone") => b.roof = Some(RoofStyle::Cone),
        _ => {}
    }
    if let Some(t) = tint.and_then(|t| TINTS.iter().position(|x| *x == t)) {
        b.tint = Some(t as u8);
    }
    match structure {
        Some("ruin") => b.structure = Structure::Ruin,
        Some("roofed") => b.structure = Structure::Roofed,
        _ => {}
    }
}

/// An empty layout to build a castle's or wall's works on (local coordinates).
fn scratch(index: u32) -> Layout {
    Layout { site: true, ..Layout::empty(index, [0.0, 0.0], 80.0, Tier::Village) }
}

/// The open ground round a site, as its buildings stand on it (local coordinates): dry
/// everywhere along a footprint's outline (the shore as drawn: `Shore`, over the works drawn
/// by hand), built at the mean ground under it.
struct Open<'a> {
    t0: &'a T0,
    center: P,
    shore: super::Shore<'a>,
    /// The bluffs there (`lod::bluffs`), which `shore`'s ground is without.
    over: crate::lod::bluffs::Over,
    /// The river curves sampled near it, shared by every point asked about.
    rivers: crate::lod::rivers::ClearCache,
}

impl<'a> Open<'a> {
    /// Round `pts` (world ft).
    fn new(world: &'a World, t0: &'a T0, center: P, pts: &[P]) -> Open<'a> {
        let r = bbox(pts);
        Open { t0, center, shore: super::Shore::new(world, t0, r), over: crate::lod::bluffs::Over::rect(world, t0, r), rivers: Default::default() }
    }
    /// Standing water or a river channel at `q` (local).
    fn wet(&self, q: P) -> bool {
        self.near_water(q, 2.0)
    }
    /// Standing water at `q` (local) or a river channel within `margin` ft of it.
    fn near_water(&self, q: P, margin: f64) -> bool {
        let w = add(q, self.center);
        if self.shore.wet(w) {
            // (Not on the rock raised in it for a water castle: `lod::crags`.)
            let up = self.over.at(w[0], w[1]);
            return up <= 0.0 || self.shore.ground(w) + up < self.t0.sample_water(w[0], w[1]) as f64 + 1.0;
        }
        if self.shore.on_islet(w) {
            return false;
        }
        let c = crate::lod::rivers::clear_of_rivers_with(&self.t0.rivers, w[0], w[1], margin, self.t0.cell_ft, &self.rivers);
        (c.0 - w[0]).abs() + (c.1 - w[1]).abs() > 0.01
    }
}

impl Ground for Open<'_> {
    fn buildable(&self, poly: &[P]) -> bool {
        let m = poly.len();
        (0..m).all(|k| {
            let (a, b) = (poly[k], poly[(k + 1) % m]);
            let n = (dist(a, b) / 10.0).ceil().max(1.0) as usize;
            (0..n).all(|j| !self.wet(lerp(a, b, j as f64 / n as f64)))
        }) && !self.wet(centroid(poly))
    }
    fn pad(&self, poly: &[P]) -> f32 {
        (poly.iter().map(|q| self.height(*q)).sum::<f64>() / poly.len() as f64) as f32
    }
    fn height(&self, p: P) -> f64 {
        let w = add(p, self.center);
        self.shore.ground(w) + self.over.at(w[0], w[1])
    }
    fn wet(&self, p: P) -> bool {
        Open::wet(self, p)
    }
    fn near_water(&self, p: P, margin: f64) -> bool {
        Open::near_water(self, p, margin.max(2.0))
    }
}

/// The nearest point of a road within `r` ft of `center`.
fn nearest_road(t0: &T0, center: P, r: f64) -> Option<P> {
    let mut best: Option<(f64, P)> = None;
    for (ri, k) in t0.roads.segments_near([center[0] - r, center[1] - r, center[0] + r, center[1] + r], 0.0) {
        let rc = &t0.roads.roads[ri as usize];
        for j in 0..=16 {
            let q = rc.eval(k as usize, j as f64 / 16.0, 5.0, t0.cell_ft).p;
            let d = dist(q, center);
            if d <= r && best.is_none_or(|b| d < b.0) {
                best = Some((d, q));
            }
        }
    }
    best.map(|b| b.1)
}

/// Where a castle's gate faces when none was chosen (local): the nearest road within half a
/// mile, else the nearest settlement.
fn gate_toward(t0: &T0, center: P) -> P {
    if let Some(q) = nearest_road(t0, center, 2640.0) {
        return sub(q, center);
    }
    let town = t0.settlements.iter().min_by(|a, b| dist([a.x, a.y], center).total_cmp(&dist([b.x, b.y], center)));
    town.map_or([0.0, -1000.0], |s| sub([s.x, s.y], center))
}

/// Where the way down lies in a castle's ruins (local ft): dry, level ground of its yard, clear of what stands of its walls
/// and towers, of its buildings, its mound and those drawn in the yard (`drawn`), off its ways while there is room, the
/// nearest such to the keep; the way leading in under the castle's middle `mid`. `height`: the ground. Where nothing in
/// the yard is so clear, the clearest dry spot of it if `always` (every ruined castle has its way down), else none.
fn ruin_stair(ground: &Open, height: &dyn Fn(P) -> f64, outline: &[P], (mid, up): (P, P), kind: UnderKind, drawn: &[Vec<P>], l: &Layout, always: bool) -> Option<super::Entrance> {
    let yard = l.plazas.iter().find(|p| p.kind == super::PlazaKind::Bailey).map_or(outline, |p| &p.pts);
    let keep = l.buildings.iter().rfind(|b| b.keep.is_some()).or(l.buildings.last()).map_or(mid, |b| centroid(&b.poly));
    let far = |poly: &[P], q: P| (0..poly.len()).map(|i| seg_dist(q, poly[i], poly[(i + 1) % poly.len()])).fold(f64::MAX, f64::min);
    let towers = crate::interior::towers(l);
    // (How far a spot is from the nearest thing in its way, and from the ways through the yard.)
    let clear = |q: P| {
        let solid = l.buildings.iter().map(|b| &b.poly).chain(drawn).map(|p| if contains(p, q) { 0.0 } else { far(p, q) });
        let walls = l.walls.iter().flat_map(|w| w.windows(2)).map(|s| seg_dist(q, s[0], s[1]) - 2.0);
        let round = towers.iter().map(|t| dist(q, t.0) - t.1).chain(l.mottes.iter().map(|m| dist(q, m.at) - m.foot_r));
        // (A castle's stone stairs with their walls and landings.)
        let plain = l.stairs.iter().filter(|s| !s.stone).flat_map(|s| s.pts.windows(2).map(|w| seg_dist(q, w[0], w[1]) - 0.5 * s.width));
        let steps = plain.chain(l.stone_stairs.iter().flat_map(|s| s.line.windows(2).map(|w| seg_dist(q, w[0], w[1]) - s.reach())));
        solid.chain(walls).chain(round).chain(steps).fold(far(yard, q) - 6.0, f64::min)
    };
    let off_ways = |q: P| l.roads.iter().all(|r| r.0.windows(2).all(|s| seg_dist(q, s[0], s[1]) >= 0.5 * r.2 + 8.0));
    let b = bbox(yard);
    let step = 8.0f64.max((b[2] - b[0]).max(b[3] - b[1]) / 100.0);
    let (i0, j0) = (crate::core::floor(b[0] / step) as i64, crate::core::floor(b[1] / step) as i64);
    let (i1, j1) = (crate::core::ceil(b[2] / step) as i64, crate::core::ceil(b[3] / step) as i64);
    let mut spots: Vec<(P, f64)> = (i0..=i1).flat_map(|i| (j0..=j1).map(move |j| [i as f64 * step, j as f64 * step])).filter(|q| contains(yard, *q)).map(|q| (q, clear(q))).collect();
    spots.sort_by(|a, b| dist(a.0, keep).total_cmp(&dist(b.0, keep)));
    let level = |q: P, by: f64| {
        let h = height(q);
        circle(q, 22.0, 8).iter().all(|e| (height(*e) - h).abs() < by)
    };
    // (On sloping ground, as level as may be; the nearest few hundred spots tell.)
    const LOOKED_AT: usize = 400;
    let picked = [1.0, 3.0, f64::MAX].into_iter().find_map(|by| {
        [(22.0, true), (16.0, true), (22.0, false), (16.0, false), (12.0, true), (12.0, false)]
            .into_iter()
            .find_map(|(r, off)| spots.iter().filter(|s| s.1 >= r && (!off || off_ways(s.0))).take(LOOKED_AT).map(|s| s.0).find(|&q| (by == f64::MAX || level(q, by)) && !ground.wet(q)))
    });
    // (A yard with no such room: looked over closer, for its clearest spot.)
    let clearest = || {
        let n = |lo: f64, hi: f64| crate::core::ceil((hi - lo) / (0.25 * step)) as i64;
        let fine = (0..=n(b[0], b[2])).flat_map(|i| (0..=n(b[1], b[3])).map(move |j| add([b[0], b[1]], [i as f64 * 0.25 * step, j as f64 * 0.25 * step])));
        fine.filter(|q| contains(yard, *q) && !ground.wet(*q)).map(|q| (q, clear(q))).max_by(|a, b| a.1.total_cmp(&b.1)).map(|s| s.0)
    };
    let at = picked.or_else(|| always.then(clearest).flatten())?;
    let to = sub(mid, at);
    let len = crate::core::sqrt(to[0] * to[0] + to[1] * to[1]);
    let dir = if len > 1.0 { mul(to, 1.0 / len) } else { up };
    Some(super::Entrance { at, dir, kind, id: 0 })
}

/// How near a building drawn by hand may stand to the way down of one of the world's own ruined castles (ft).
const DRAWN_OFF_FT: f64 = 12.0;

/// The buildings drawn by hand (world ft) round the world's own ruined castle laid out as `l`, when one of them stands on or
/// against the way down in its yard; none otherwise, so the way down stays where it is. (Kept out of the layout as
/// generated, which reads nothing drawn: `layouts::layout` lays the way down anew over it.)
pub(super) fn drawn_on_stair(world: &World, t0: &T0, l: &Layout) -> Option<Vec<Vec<P>>> {
    let poi = (l.index as usize).checked_sub(t0.settlements.len()).filter(|&p| p < t0.base_pois)?;
    let e = l.entrances.first().filter(|_| l.site && t0.pois[poi].kind == PoiKind::Castle && !world.file.edits.created.is_empty())?;
    let near = l.radius + 100.0;
    let drawn: Vec<Vec<P>> = world.file.edits.created.iter().filter(|o| o.kind == "building" && !o.removed && o.poly.len() >= 3 && o.poly.iter().any(|q| dist(*q, l.center) <= near)).map(|o| o.poly.clone()).collect();
    let on = |p: &Vec<P>| contains(p, e.at) || (0..p.len()).any(|i| seg_dist(e.at, p[i], p[(i + 1) % p.len()]) < DRAWN_OFF_FT);
    if !drawn.iter().any(on) {
        return None;
    }
    // (A hold's gate in its cliff and an abbey's crypt stand where they were cut.)
    crate::lod::crags::of_poi(world, t0, poi).filter(|c| !matches!(c.kind, crate::lod::crags::CragKind::Face | crate::lod::crags::CragKind::Abbey)).map(|_| drawn)
}

/// The way down of `drawn_on_stair`'s castle, clear of `drawn` (all world ft); none if one only half in ruins has no other room.
pub(super) fn stair_clear_of(world: &World, t0: &T0, l: &Layout, drawn: &[Vec<P>]) -> Option<super::Entrance> {
    let c = crate::lod::crags::of_poi(world, t0, l.index as usize - t0.settlements.len())?;
    let r = l.radius + 60.0;
    let open = Open::new(world, t0, [0.0, 0.0], &[sub(l.center, [r, r]), add(l.center, [r, r])]);
    let ring: Vec<P> = c.ring.iter().map(|q| c.world(q[0], q[1])).collect();
    let was = l.entrances.first()?;
    ruin_stair(&open, &|q| c.yard_at(q), &ring, (c.at, c.up), was.kind, drawn, l, l.buildings.iter().all(|b| b.structure == Structure::Ruin)).map(|e| super::Entrance { id: was.id, ..e })
}

/// A castle drawn by hand (`Created` kind `castle`): its curtain on the outline drawn, the gate
/// on the side chosen (else facing the nearest road), the keep (the castle, named as the site)
/// and the buildings round the yard (the biggest the barracks, then the stables and the smithy);
/// in ruins, broken walls, roofless shells and a way down.
fn castle_site(world: &World, t0: &T0, c: &crate::world::Created, center: P, rng: &mut Pcg32, l: &mut Layout, report: &mut super::castle::Report) {
    let mut block: Vec<P> = c.poly.iter().map(|q| sub(*q, center)).collect();
    if block.len() < 3 {
        return;
    }
    let m = block.len();
    // (Its gates in the middles of their sides, the main one first.)
    let gates: Vec<P> = c.castle_gates().iter().map(|&g| g as usize).filter(|&g| g < m).map(|g| lerp(block[g], block[(g + 1) % m], 0.5)).collect();
    let toward = gates.first().copied().unwrap_or_else(|| gate_toward(t0, center));
    if area(&block) < 0.0 {
        block.reverse();
    }
    // (Laid from the canonical outline too, anticlockwise from its least corner: the same outline
    // gives the same castle, whichever corner it was drawn from and whichever way round.)
    if let Some(k) = (0..m).min_by_key(|&i| (crate::core::round(block[i][0] + center[0]) as i64, crate::core::round(block[i][1] + center[1]) as i64, i)) {
        block.rotate_left(k);
    }
    let ground = Open::new(world, t0, center, &c.poly);
    let dp = District::roll(Ward::Castle, hash2(world.stream("castle"), rng.next_u32() as i64, 0));
    let keep = c.keep.unwrap_or(true);
    // (The curtain on the outline drawn; the keep, and an inner curtain in a big one, on the high
    // ground. Its bailey an open yard of grass, built on only by hand.)
    // (A moat as asked, else by roll, v63 castles: the likelier for a ruin (older), a big one or
    // one with a keep. Keyed to its outline, to the foot, whichever corner it starts at and
    // whichever way round it runs: the same castle made again, under another id, keeps its roll.)
    let mut bytes: Vec<u8> = Vec::with_capacity(16 * c.poly.len());
    for q in canonical_ring(&c.poly) {
        for v in q {
            bytes.extend(v.to_le_bytes());
        }
    }
    let key = hash2(world.stream("castle.moat"), crate::core::hash::fnv64(&bytes) as i64, 0);
    let roll = |salt: i64| crate::core::rng::unit(hash2(key, salt, 0));
    let p = super::moat::odds(roll(3), c.structure.as_deref() == Some("ruin"), keep, area(&block).abs() >= 80_000.0);
    let moat = match c.moat.as_deref() {
        Some("none") => None,
        Some(k) => Some(super::moat::Plan { wet: Some(k == "wet"), ..super::moat::roll(0.0, roll(2), 1.0, false).expect("a moat at odds 1") }),
        // (One of a kind has none unasked, but a water castle.)
        None if c.castle_type.is_some() => (c.castle_type.as_deref() == Some("water")).then(|| super::moat::Plan { width: 32.0, wet: Some(true), level: None }),
        None => super::moat::roll(roll(1), roll(2), p, false).map(|m| super::moat::Plan { level: shaped_level(&ground, &block, m.width), ..m }),
    };
    let set = super::castle::Setting { follow: false, capital: false, wall_up: false, planned: false, inner: None, hall: false, moat, rock: None };
    // (Buildings drawn by hand in its yard: its own stand clear of them.)
    let reach = c.reach();
    let drawn: Vec<Vec<P>> = world
        .file
        .edits
        .created
        .iter()
        .filter(|o| o.kind == "building" && !o.removed && o.poly.len() >= 3 && o.poly.iter().any(|q| dist(*q, center) <= reach))
        .map(|o| o.poly.iter().map(|q| sub(*q, center)).collect())
        .collect();
    let keep_shape = match (c.keep_shape.as_deref(), c.keep_poly.is_empty()) {
        (Some("drawn") | None, false) => super::castle::KeepShape::Drawn(c.keep_poly.iter().map(|q| sub(*q, center)).collect()),
        (k, _) => super::castle::KeepShape::of(k),
    };
    // (One of a kind: laid out as the world's own of that kind are.)
    if let Some(kind) = c.castle_type.as_deref().and_then(crate::lod::crags::CragKind::named) {
        let e = (0..m).min_by(|&a, &b| seg_dist(toward, block[a], block[(a + 1) % m]).total_cmp(&seg_dist(toward, block[b], block[(b + 1) % m]))).unwrap_or(0);
        let mut ring = inset(&block, &vec![super::castle::CURTAIN_IN; m]);
        let e = if ring.len() == m { e } else { (0..ring.len()).min_by(|&a, &b| seg_dist(toward, ring[a], ring[(a + 1) % ring.len()]).total_cmp(&seg_dist(toward, ring[b], ring[(b + 1) % ring.len()]))).unwrap_or(0) };
        if ring.len() < 3 {
            return;
        }
        ring.rotate_left(e);
        let n = ring.len();
        let on = |g: P| (0..n).map(|k| lerp(ring[k], ring[(k + 1) % n], 0.5)).min_by(|a, b| dist(*a, g).total_cmp(&dist(*b, g)));
        let ask = super::castle::Drawn { gates: gates.iter().skip(1).filter_map(|g| on(*g)).collect(), no_keep: !keep, no_yard: c.yard_buildings == Some(false), built: drawn };
        let rock = crate::lod::crags::Crag::drawn(kind, &ring.iter().map(|q| add(*q, center)).collect::<Vec<_>>(), key);
        super::castle::lone(&ground, &rock, center, None, Some(&ask), rng, l);
        if let Some(mo) = set.moat {
            let ways: Vec<(P, P)> = std::iter::once(lerp(ring[0], ring[1], 0.5)).chain(ask.gates.iter().copied()).map(|g| (g, sub(centroid(&ring), g))).collect();
            super::moat::lay(&ground, l, mo, &ring, &vec![false; n], &[], &ways, true, false);
        }
        if let Some(b) = l.buildings.iter_mut().find(|b| b.keep.is_some()) {
            b.name = Some(c.name.trim().to_string()).filter(|s| !s.is_empty());
        }
        for k in 0..l.buildings.len() {
            if l.buildings[k].keep.is_none() && l.buildings[k].func.is_some_and(|f| !matches!(catalog::CATALOG[f as usize].key, "castle_tower" | "hall")) {
                l.buildings[k].name = trade_name(l.buildings[k].func, rng, t0, center, []);
            }
        }
        if c.is_ruin() {
            ruin_works(l, rng);
            l.entrances = ruined_way(&ground, c, &block, &ask.built, l);
        }
        return;
    }
    let asked = super::castle::Asked { gates, keep: keep_shape, drawn, ..Default::default() };
    castle(&ground, &block, toward, Ward::Castle, &dp, set, &[], &[], (&[], &[]), rng, l, keep, c.yard_buildings.unwrap_or(true), Some(&asked));
    *report = asked.report.into_inner();
    // The keep (pushed last) is the castle; the yard's buildings by size.
    let n = l.buildings.len();
    let kept = keep && l.buildings.last().is_some_and(|b| b.keep.is_some() && b.func.is_none());
    if kept && let Some(fi) = catalog::index_of("castle") {
        let b = &mut l.buildings[n - 1];
        b.func = Some(fi as u16);
        b.name = Some(c.name.trim().to_string()).filter(|s| !s.is_empty()).or_else(|| trade_name(b.func, rng, t0, center, []));
    }
    let yard = if kept { n - 1 } else { n };
    let mut by_size: Vec<usize> = (0..yard).collect();
    by_size.sort_by(|&a, &b| area(&l.buildings[b].poly).abs().total_cmp(&area(&l.buildings[a].poly).abs()).then(a.cmp(&b)));
    for (rank, &bi) in by_size.iter().enumerate() {
        let big = area(&l.buildings[bi].poly).abs() > 2500.0;
        // (Stables and a smithy in every castle with two buildings or more; a barracks, the
        // biggest, in one with three.)
        let trades: &[&str] = if by_size.len() >= 3 { &["barracks", "stables", "blacksmith"] } else { &["stables", "blacksmith"] };
        let func = trades.get(rank).and_then(|k| catalog::index_of(k));
        let b = &mut l.buildings[bi];
        b.func = func.map(|f| f as u16);
        b.residential = catalog::residential_for(Ward::Castle, big) as u8;
        b.floors = if func.is_some() { 1 + (rank == 0) as u8 } else { 2 + (rng.next_f64() < 0.4) as u8 };
        b.name = trade_name(b.func, rng, t0, center, []);
    }
    if c.is_ruin() {
        ruin_works(l, rng);
        l.entrances = ruined_way(&ground, c, &block, &asked.drawn, l);
    }
}

/// The way down in the ruins of a castle drawn by hand, to what its maker chose.
fn ruined_way(ground: &Open, c: &crate::world::Created, outline: &[P], drawn: &[Vec<P>], l: &Layout) -> Vec<super::Entrance> {
    let kind = c.under_kind().unwrap_or(UnderKind::Dungeon);
    ruin_stair(ground, &|q| ground.height(q), outline, (centroid(outline), [1.0, 0.0]), kind, drawn, l, true).into_iter().collect()
}

/// A ring's corners to the foot, anticlockwise from the least (by x, then y): the same outline
/// gives the same, whichever corner it was drawn from and whichever way round.
fn canonical_ring(poly: &[P]) -> Vec<[i64; 2]> {
    let mut r: Vec<[i64; 2]> = poly.iter().map(|q| [crate::core::round(q[0]) as i64, crate::core::round(q[1]) as i64]).collect();
    let twice: i64 = (0..r.len()).map(|i| r[i][0] * r[(i + 1) % r.len()][1] - r[(i + 1) % r.len()][0] * r[i][1]).sum();
    if twice < 0 {
        r.reverse();
    }
    if let Some(k) = (0..r.len()).min_by_key(|&i| (r[i], i)) {
        r.rotate_left(k);
    }
    r
}

/// (Roadmap 6 P7) What of a castle drawn by hand's asks would not be built (gates, a drawn keep
/// on what it must not stand on), it standing at `at` (`agent::works_spot`).
pub fn castle_report(world: &World, t0: &T0, c: &crate::world::Created, at: P) -> super::castle::Report {
    let mut report = super::castle::Report::default();
    let mut works = scratch(0);
    let mut rng = Pcg32::new(hash2(world.stream("site"), 0, 0), 41);
    castle_site(world, t0, c, at, &mut rng, &mut works, &mut report);
    report
}

/// Whether a hand castle's ground as shaped by hand (plateaus, the brush) holds a wet moat
/// (`moat::level_enough`: its inside on a 10-ft lattice, its moat's line every 10 ft), where shaping
/// reaches it and changes it there; else None (its own survey says, as for any castle).
fn shaped_level(ground: &Open, block: &[P], width: f64) -> Option<bool> {
    let shaped = |p: P| ground.shore.shaped_ground(add(p, ground.center));
    let (mut inside, mut line, mut moved) = (Vec::new(), Vec::new(), false);
    let mut take = |p: P, out: &mut Vec<f64>| {
        if let Some(h) = shaped(p) {
            moved |= (h - ground.height(p)).abs() > 0.5;
            out.push(h);
        }
    };
    let b = bbox(block);
    let (i0, j0) = (crate::core::ceil(b[0] / 10.0) as i64, crate::core::ceil(b[1] / 10.0) as i64);
    let (i1, j1) = (crate::core::floor(b[2] / 10.0) as i64, crate::core::floor(b[3] / 10.0) as i64);
    for j in j0..=j1 {
        for i in i0..=i1 {
            let p = [i as f64 * 10.0, j as f64 * 10.0];
            if contains(block, p) && !ground.wet(p) {
                take(p, &mut inside);
            }
        }
    }
    // (The moat's middle line, out from each side: the block runs anticlockwise.)
    let n = block.len();
    let out = super::moat::BERM + 0.5 * width - super::castle::CURTAIN_IN;
    for k in 0..n {
        let (a, z) = (block[k], block[(k + 1) % n]);
        let u = mul(sub(z, a), 1.0 / dist(a, z).max(1e-9));
        let steps = crate::core::ceil(dist(a, z) / 10.0).max(1.0) as usize;
        for s in 0..=steps {
            take(add(lerp(a, z, s as f64 / steps as f64), mul([u[1], -u[0]], out)), &mut line);
        }
    }
    moved.then(|| super::moat::level_enough(&inside, &line, super::castle::FLAT_FT))
}

/// A ruin's works: every building a roofless shell (the keep still the castle), some stretches
/// of wall and some towers fallen.
fn ruin_works(l: &mut Layout, rng: &mut Pcg32) {
    l.stone_stairs.iter_mut().for_each(|st| st.worn = true);
    for b in &mut l.buildings {
        b.structure = Structure::Ruin;
        if b.func.is_none_or(|f| catalog::CATALOG[f as usize].key != "castle") {
            b.func = None;
            b.residential = catalog::RUINED as u8;
        }
    }
    // Stretches of about 40 ft; roughly one in four is down.
    let mut walls: Vec<Vec<P>> = Vec::new();
    for w in std::mem::take(&mut l.walls) {
        let mut cur: Vec<P> = Vec::new();
        for s in w.windows(2) {
            let n = (dist(s[0], s[1]) / 40.0).ceil().max(1.0) as usize;
            for j in 0..n {
                let (a, b) = (lerp(s[0], s[1], j as f64 / n as f64), lerp(s[0], s[1], (j + 1) as f64 / n as f64));
                if rng.next_f64() < 0.25 {
                    if cur.len() >= 2 {
                        walls.push(std::mem::take(&mut cur));
                    }
                    cur.clear();
                    continue;
                }
                if cur.last() != Some(&a) {
                    if cur.len() >= 2 {
                        walls.push(std::mem::take(&mut cur));
                    }
                    cur = vec![a];
                }
                cur.push(b);
            }
        }
        if cur.len() >= 2 {
            walls.push(cur);
        }
    }
    l.walls = walls;
    l.towers.retain(|_| rng.next_f64() < 0.65);
}

/// What a wall drawn by hand reads of its surroundings: the lanes that can cross it.
pub(super) struct WallLanes {
    /// The settlements whose reach meets the wall's bounding box (their streets are read).
    pub reached: Vec<u32>,
    /// World ft; only lanes whose own box overlaps the wall's (a segment outside it crosses no side).
    pub lanes: Vec<(P, P)>,
    /// A hash of `lanes`, in order: the wall's layout is a function of this, its own points and the ground.
    pub fp: u64,
}

/// The lanes that pass through a wall: the world's roads and the tracks of the villages and towns
/// added by hand, and the approaches and main streets of the towns it reaches (those added by
/// hand too), as those are laid out (`Edits.towns`; the paved side streets and
/// alleys, class 3, the wall closes).
pub(super) fn wall_lanes(world: &World, t0: &T0, c: &crate::world::Created) -> WallLanes {
    const MARGIN_FT: f64 = 1.0;
    let (x0, y0, x1, y1) = c.pts.iter().fold((f64::MAX, f64::MAX, f64::MIN, f64::MIN), |b, q| (b.0.min(q[0]), b.1.min(q[1]), b.2.max(q[0]), b.3.max(q[1])));
    let near = |p: P, q: P| p[0].max(q[0]) >= x0 - MARGIN_FT && p[0].min(q[0]) <= x1 + MARGIN_FT && p[1].max(q[1]) >= y0 - MARGIN_FT && p[1].min(q[1]) <= y1 + MARGIN_FT;
    let mut lanes: Vec<(P, P)> = Vec::new();
    for (ri, k) in t0.roads.segments_near([x0, y0, x1, y1], 20.0) {
        let rc = &t0.roads.roads[ri as usize];
        let pts: Vec<P> = (0..=16).map(|j| rc.eval(k as usize, j as f64 / 16.0, 5.0, t0.cell_ft).p).collect();
        lanes.extend(pts.windows(2).map(|s| (s[0], s[1])).filter(|s| near(s.0, s.1)));
    }
    let hit = |x: f64, y: f64, r: f64| x + r >= x0 && x - r <= x1 && y + r >= y0 && y - r <= y1;
    // (The tracks of the villages and towns added by hand are roads too.)
    for m in &t0.made {
        lanes.extend(m.track.windows(2).map(|q| (q[0], q[1])).filter(|q| near(q.0, q.1)));
    }
    let mut reached: Vec<u32> = Vec::new();
    let n = t0.settlements.len();
    for (i, s) in t0.settlements.iter().enumerate().chain(t0.made.iter().map(|m| (n + m.poi, &m.s))) {
        if !hit(s.x, s.y, super::reach(s)) {
            continue;
        }
        reached.push(i as u32);
        let town = super::base_layout(world, t0, i);
        for (pts, _, _) in town.roads.iter().filter(|r| r.1 != 3) {
            lanes.extend(pts.windows(2).map(|q| (q[0], q[1])).filter(|q| near(q.0, q.1)));
        }
    }
    let mut h = crate::core::hash::Fnv64::default();
    for (p, q) in &lanes {
        for v in [p[0], p[1], q[0], q[1]] {
            h.write(&v.to_le_bytes());
        }
    }
    WallLanes { reached, lanes, fp: h.finish() }
}

/// A wall drawn by hand (`Created` kind `wall`): towers on its corners and along long runs, a
/// gatehouse on each corner marked a gate and wherever a road or a town's main street crosses it,
/// broken where it would stand in water.
fn wall_site(world: &World, t0: &T0, c: &crate::world::Created, center: P, l: &mut Layout) {
    let n = c.pts.len();
    if n < 2 {
        return;
    }
    let mut corners: Vec<(P, bool)> = c.pts.iter().enumerate().map(|(i, q)| (sub(*q, center), c.gates.contains(&(i as u32)))).collect();
    let lanes: Vec<(P, P)> = wall_lanes(world, t0, c).lanes.into_iter().map(|(p, q)| (sub(p, center), sub(q, center))).collect();
    // Each crossing is a gate (a corner within 20 ft of it is made one instead), at least
    // 60 ft from the gate before it.
    let sides = if c.closed { n } else { n - 1 };
    // (A ring: only lanes through it, not along it: `handwall::ring_cuts`.)
    let ring_cuts = c.closed.then(|| super::handwall::ring_cuts(&corners.iter().map(|q| q.0).collect::<Vec<_>>(), &lanes));
    let mut line: Vec<(P, bool)> = Vec::new();
    for i in 0..sides {
        let (a, b) = (corners[i].0, corners[(i + 1) % n].0);
        let mut cuts: Vec<f64> = match &ring_cuts {
            Some(r) => r[i].clone(),
            None => lanes.iter().filter_map(|&(p, q)| crossing(a, b, p, q)).collect(),
        };
        cuts.sort_by(f64::total_cmp);
        line.push(corners[i]);
        let len_ab = dist(a, b);
        for t in cuts {
            let at = lerp(a, b, t);
            if t * len_ab < 20.0 {
                line.last_mut().expect("a corner").1 = true;
            } else if (1.0 - t) * len_ab < 20.0 {
                corners[(i + 1) % n].1 = true;
            } else if !line.iter().rev().take(2).any(|g| g.1 && dist(g.0, at) < 60.0) {
                line.push((at, true));
            }
        }
    }
    if c.closed {
        line[0].1 = corners[0].1;
    } else {
        line.push(corners[n - 1]);
    }
    // (Of two gates side by side, the second goes.)
    let mut k = 1;
    while k < line.len() {
        if line[k].1 && line[k - 1].1 && dist(line[k].0, line[k - 1].0) < 60.0 {
            line.remove(k);
        } else {
            k += 1;
        }
    }
    let (mut pieces, mut towers, mut gate_towers) = wall_pieces(&line, c.closed, l.wall_style.spacing);
    // (R5 towns, M18: a gate on a bend as wide as one on a straight wall.)
    super::wallgates::spread_gates(&line, c.closed, &mut pieces, &mut towers, &mut gate_towers);
    l.walls = pieces;
    l.towers = towers;
    l.gate_towers = gate_towers;
    let ground = Open::new(world, t0, center, &c.pts);
    clip_walls(l, |p| ground.wet(p), |p| ground.wet(p), &[]);
    if c.closed {
        let ring: Vec<P> = line.iter().map(|q| q.0).collect();
        let cc = centroid(&ring);
        l.castles.push((cc, ring.iter().map(|p| dist(*p, cc)).fold(0.0, f64::max)));
    }
}

/// Where the segment a→b crosses p→q, as a fraction along a→b.
fn crossing(a: P, b: P, p: P, q: P) -> Option<f64> {
    let (r, s) = (sub(b, a), sub(q, p));
    let d = cross(r, s);
    if d.abs() < 1e-9 {
        return None;
    }
    let ap = sub(p, a);
    let (t, u) = (cross(ap, s) / d, cross(ap, r) / d);
    ((0.0..=1.0).contains(&t) && (0.0..=1.0).contains(&u)).then_some(t)
}

/// (R5 towns, M18) The gates a wall drawn by hand would be built with (world ft), its middle
/// where `agent::works_spot` puts it.
pub(super) fn wall_gates(world: &World, t0: &T0, c: &crate::world::Created) -> Vec<P> {
    let (x0, y0, x1, y1) = c.pts.iter().fold((f64::MAX, f64::MAX, f64::MIN, f64::MIN), |b, q| (b.0.min(q[0]), b.1.min(q[1]), b.2.max(q[0]), b.3.max(q[1])));
    let center = [0.5 * (x0 + x1), 0.5 * (y0 + y1)];
    let mut l = scratch(0);
    wall_site(world, t0, c, center, &mut l);
    super::handwall::gates_of(&l).into_iter().map(|g| add(g, center)).collect()
}

/// The watchtower building (`b:<layout>:<id>`, and its middle in world ft) standing on islet `i`, if it has one.
pub fn tower_building(world: &crate::world::World, t0: &T0, i: &Islet) -> Option<(String, P)> {
    if !i.tower {
        return None;
    }
    let want = crate::town::catalog::index_of("watchtower").map(|f| f as u16)?;
    let l = crate::town::layout(world, t0, i.settlement as usize);
    l.buildings.iter().find_map(|b| {
        let w = crate::core::geom::centroid(&b.poly);
        (b.func == Some(want) && dist(w, i.at) <= i.r).then(|| (format!("b:{}:{}", l.index, b.id), w))
    })
}

/// The extra props of an older site's look `look` (1-2; 0 adds none), local ft, from its laid-out
/// buildings, open ground and ways underground (`generate` keeps those that fit).
/// - A ruin: overgrown (brambles, a fallen statue, dead trees, a nurse log) or haunted (a ring of
///   standing stones, bones and old graves among the shells).
/// - A wizard's tower: a ring of standing stones round it, or its herb garden in a wattle fence with
///   a statue and a sundial's stone.
/// - A camp: hunters' (racks of hides, antlers, a carcass) or soldiers' (a picket line of horses, a
///   ballista and its shot, crates of stores).
/// - An inn: a well and a market stall in its yard, or a trough, a hitching rail and a wagon.
/// - A cave: a beast's lair (bones, a carcass) or a shrine at its mouth (cairns, an idol, flowers).
/// - A mine: spoil heaps and a cart of ore, or the miners' forge (an anvil, a woodpile, barrels).
/// - A lava tube: steam vents and obsidian, or a shrine of the fire (an idol and cairns).
/// - A hag's hut: idols and bones on poles round it, or her toadstool ring and a fenced bed of herbs.
fn dress(kind: PoiKind, look: u32, rng: &mut Pcg32, buildings: &[Building], plazas: &[Vec<P>], entrances: &[super::Entrance], out: &mut Vec<super::Prop>) {
    use super::lone::{fence, ring, rows, strew};
    use crate::battle::Kind;
    use std::f64::consts::TAU;
    if look == 0 {
        return;
    }
    let polar = |a: f64, d: f64| [d * libm::cos(a), d * libm::sin(a)];
    let a = rng.range(0.0, TAU);
    let u = [libm::cos(a), libm::sin(a)];
    let mid = buildings.first().map(|b| centroid(&b.poly)).unwrap_or([0.0, 0.0]);
    // (How far out the buildings reach from the middle.)
    let reach = buildings.iter().flat_map(|b| b.poly.iter()).map(|q| len(*q)).fold(10.0f64, f64::max);
    let mouth = entrances.first().map(|e| (e.at, e.dir));
    // (Before a way underground, away from the hill: where things stand at its mouth.)
    let before = |d: f64, s: f64| match mouth {
        Some((at, dir)) => add(add(at, mul(dir, -d)), mul([-dir[1], dir[0]], s)),
        None => add(mul(u, -d), mul([-u[1], u[0]], s)),
    };
    let mut one = |at: P, rot: f64, kind: Kind, scale: f64, rng: &mut Pcg32| out.push(super::Prop { at, rot: rot as f32, kind, variant: rng.below(4) as u8, scale: scale as f32 });
    match (kind, look) {
        (PoiKind::Ruin, 1) => {
            let mut o = Vec::new();
            strew(&mut o, [0.0, 0.0], 8.0, reach + 10.0, 8 + rng.below(6) as usize, Kind::Brambles, rng);
            strew(&mut o, [0.0, 0.0], reach * 0.6, reach + 16.0, 2 + rng.below(3) as usize, Kind::TreeDead, rng);
            strew(&mut o, [0.0, 0.0], 6.0, reach, 1, Kind::NurseLog, rng);
            strew(&mut o, [0.0, 0.0], 6.0, reach * 0.8, 1, Kind::Statue, rng);
            strew(&mut o, [0.0, 0.0], 6.0, reach, 3, Kind::MossBoulder, rng);
            out.extend(o);
        }
        (PoiKind::Ruin, _) => {
            let mut o = Vec::new();
            ring(&mut o, [0.0, 0.0], reach + 12.0, 6 + rng.below(4) as usize, a, TAU, Kind::StandingStone, rng, 0.9);
            strew(&mut o, [0.0, 0.0], 6.0, reach, 4 + rng.below(3) as usize, Kind::Bones, rng);
            strew(&mut o, [0.0, 0.0], reach * 0.5, reach + 6.0, 5 + rng.below(4) as usize, Kind::Headstone, rng);
            strew(&mut o, [0.0, 0.0], 4.0, 12.0, 1, Kind::TombSlab, rng);
            out.extend(o);
        }
        (PoiKind::Tower, 1) => {
            let mut o = Vec::new();
            ring(&mut o, mid, reach + 8.0, 7 + rng.below(4) as usize, a, TAU, Kind::StandingStone, rng, 1.0);
            strew(&mut o, mid, reach * 0.8, reach + 4.0, 1, Kind::FairyRing, rng);
            out.extend(o);
        }
        (PoiKind::Tower, _) => {
            let g = add(mid, mul(u, 34.0));
            let mut o = Vec::new();
            rows(&mut o, g, [-u[1], u[0]], 18.0, 14.0, 4, 1, Kind::VegRow, rng);
            fence(&mut o, &rect(g, [-u[1], u[0]], 24.0, 20.0), true, Kind::WattleFence, Some(0));
            one(add(g, mul(u, 14.0)), a, Kind::GardenStatue, 1.0, rng);
            strew(&mut o, g, 13.0, 18.0, 3, Kind::Flowers, rng);
            out.extend(o);
        }
        (PoiKind::Camp, 1) => {
            for k in 0..3 {
                let t = a + TAU * k as f64 / 3.0;
                one(polar(t, 12.0), t, [Kind::NetRack, Kind::AntlerPile, Kind::BeastSkeleton][k], 0.9, rng);
            }
            one(polar(a + 1.0, 9.0), a, Kind::Firewood, 0.9, rng);
        }
        (PoiKind::Camp, _) => {
            let line = polar(a, 14.0);
            one(line, a + 0.5 * TAU / 2.0, Kind::HitchingRail, 1.0, rng);
            for s in [-1.0, 1.0] {
                one(add(line, mul([-u[1], u[0]], 3.0 * s)), a, Kind::Horse, 1.0, rng);
            }
            one(polar(a + 2.1, 12.0), a + 2.1, Kind::Ballista, 1.0, rng);
            one(polar(a + 2.5, 10.0), 0.0, Kind::ShotStones, 0.9, rng);
            one(polar(a + 4.0, 11.0), a, Kind::Crate, 1.0, rng);
            one(polar(a + 4.3, 11.0), a, Kind::Crate, 1.0, rng);
        }
        (PoiKind::Waystation, _) => {
            let Some(yard) = plazas.first() else { return };
            let c = centroid(yard);
            let e = sub(yard[1], yard[0]);
            let along = mul(e, 1.0 / len(e).max(1e-9));
            let at = |s: f64| add(c, mul(along, s));
            if look == 1 {
                one(at(-18.0), 0.0, Kind::Well, 1.0, rng);
                one(at(6.0), libm::atan2(along[1], along[0]), Kind::MarketStall, 1.0, rng);
                one(at(20.0), 0.0, Kind::Barrel, 1.0, rng);
            } else {
                one(at(-16.0), libm::atan2(along[1], along[0]), Kind::WaterTrough, 1.0, rng);
                one(at(-4.0), libm::atan2(along[1], along[0]), Kind::HitchingRail, 1.0, rng);
                one(add(at(-4.0), mul([-along[1], along[0]], 4.0)), libm::atan2(along[1], along[0]), Kind::Horse, 1.0, rng);
                one(at(16.0), libm::atan2(along[1], along[0]), Kind::Cart, 1.0, rng);
            }
        }
        (PoiKind::Cave, 1) => {
            for k in 0..4 {
                one(before(6.0 + 3.0 * k as f64, rng.range(-7.0, 7.0)), rng.range(0.0, TAU), Kind::Bones, 0.9, rng);
            }
            one(before(16.0, 9.0), a, Kind::BeastSkeleton, 1.0, rng);
            one(before(10.0, -9.0), a, Kind::Brambles, 1.0, rng);
        }
        (PoiKind::Cave, _) | (PoiKind::LavaTube, 2) => {
            one(before(10.0, 0.0), mouth.map(|m| libm::atan2(m.1[1], m.1[0])).unwrap_or(a), Kind::IdolHead, 1.0, rng);
            for s in [-1.0, 1.0] {
                one(before(8.0, 8.0 * s), 0.0, Kind::Cairn, 0.8, rng);
                one(before(13.0, 5.0 * s), 0.0, Kind::Flowers, 0.9, rng);
            }
        }
        (PoiKind::LavaTube, _) => {
            for k in 0..3 {
                one(before(8.0 + 5.0 * k as f64, rng.range(-10.0, 10.0)), 0.0, Kind::SteamVent, 1.0, rng);
            }
            for _ in 0..3 {
                one(before(rng.range(6.0, 18.0), rng.range(-12.0, 12.0)), rng.range(0.0, TAU), Kind::Obsidian, 0.9, rng);
            }
        }
        (PoiKind::Mine, 1) => {
            one(before(12.0, 8.0), a, Kind::Cart, 1.0, rng);
            for k in 0..3 {
                one(before(10.0 + 6.0 * k as f64, -10.0), rng.range(0.0, TAU), Kind::RockPile, 1.1, rng);
            }
            one(before(18.0, 10.0), 0.0, Kind::Scree, 1.0, rng);
        }
        (PoiKind::Mine, _) => {
            one(before(12.0, -8.0), a, Kind::Anvil, 1.0, rng);
            one(before(16.0, -12.0), 0.0, Kind::Firewood, 1.0, rng);
            one(before(14.0, 9.0), 0.0, Kind::Barrel, 1.0, rng);
            one(before(17.0, 10.0), 0.0, Kind::Crate, 1.0, rng);
            one(before(9.0, 9.0), a, Kind::Signpost, 1.0, rng);
        }
        (PoiKind::HagHut, 1) => {
            let mut o = Vec::new();
            ring(&mut o, mid, 22.0, 4 + rng.below(3) as usize, a, TAU, Kind::IdolHead, rng, 0.7);
            strew(&mut o, mid, 10.0, 22.0, 4, Kind::Bones, rng);
            out.extend(o);
        }
        (PoiKind::HagHut, _) => {
            let g = add(mid, mul(u, 22.0));
            one(add(mid, mul(u, -22.0)), 0.0, Kind::FairyRing, 1.0, rng);
            let mut o = Vec::new();
            rows(&mut o, g, [-u[1], u[0]], 10.0, 8.0, 2, 1, Kind::VegRow, rng);
            fence(&mut o, &rect(g, [-u[1], u[0]], 14.0, 12.0), true, Kind::WattleFence, Some(2));
            strew(&mut o, mid, 14.0, 24.0, 3, Kind::Mushrooms, rng);
            out.extend(o);
        }
        _ => {}
    }
}
