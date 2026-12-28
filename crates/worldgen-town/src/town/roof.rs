//! Roofs: a material, a shape and a weathering per building, picked from the settlement's culture
//! (`Layout::culture`: 0 north, 1 west, 2 south, 3 dry, 4 steppe), its ward (wealth), its function
//! (civic and sacred stand out, working buildings plain), its size and storeys, and its own hash.
//! A pure function of the layout and the building (`look`), so a function or storeys changed by
//! hand change the roof with them; a material or shape set by hand (`Building::material`,
//! `Building::shape`, or the old `tint`) wins.
//!
//! The ids below are stable once shipped (payload, edits by name): only ever append.
//!
//! Materials (`MATERIALS`, colours as `app/src/gen/protocol.ts` `ROOF_MATERIALS`):
//!   0 thatch, 1 slate, 2 clay_tile (terracotta barrel), 3 shingle (wood shingle/shake), 4 turf,
//!   5 lead, 6 copper (verdigris), 7 glazed_tile, 8 flat_clay (mud plaster), 9 hide (hide/felt),
//!   10 plank, 11 whitewash (lime-washed plaster: the dry lands' domes).
//! Shapes (`SHAPES`): 0 hip, 1 gable, 2 cone, 3 dome, 4 flat (behind a parapet), 5 round (a low
//!   cone, yurt-like).
//! Weathering: 0-255 (moss, missing tiles, repairs; more on poor wards, old towns, sites), and
//!   `Look::smoke`: a smoke-darkened patch (smithies, kilns).

use super::catalog::{CATALOG, Ward};
use super::geom::P;
use super::{Building, Layout, RoofStyle, Structure};
use crate::core::rng::{hash3, unit};

pub const MATERIALS: [&str; 13] = ["thatch", "slate", "clay_tile", "shingle", "turf", "lead", "copper", "glazed_tile", "flat_clay", "hide", "plank", "whitewash", "stone"];
pub const SHAPES: [&str; 6] = ["hip", "gable", "cone", "dome", "flat", "round"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Material {
    Thatch = 0,
    Slate,
    ClayTile,
    Shingle,
    Turf,
    Lead,
    Copper,
    GlazedTile,
    FlatClay,
    Hide,
    Plank,
    Whitewash,
    /// Flagstone slabs, set by hand only (drawn with slate's pattern in stone colours).
    Stone,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Shape {
    Hip = 0,
    Gable,
    Cone,
    Dome,
    Flat,
    Round,
}

use Material::*;
use Shape::*;

/// The old hand-set tints (`world::TINTS`: terracotta, slate, thatch, shingle, moss) as materials
/// (their colours are those materials' base colours).
pub const TINT_MATERIAL: [Material; 5] = [ClayTile, Slate, Thatch, Shingle, Turf];

const ALL_MATERIALS: [Material; 13] = [Thatch, Slate, ClayTile, Shingle, Turf, Lead, Copper, GlazedTile, FlatClay, Hide, Plank, Whitewash, Stone];
const ALL_SHAPES: [Shape; 6] = [Hip, Gable, Cone, Dome, Flat, Round];

impl Material {
    pub fn from_u8(v: u8) -> Option<Material> {
        ALL_MATERIALS.get(v as usize).copied()
    }
    pub fn by_name(s: &str) -> Option<Material> {
        MATERIALS.iter().position(|m| *m == s).map(|i| ALL_MATERIALS[i])
    }
}

impl Shape {
    pub fn from_u8(v: u8) -> Option<Shape> {
        ALL_SHAPES.get(v as usize).copied()
    }
    pub fn by_name(s: &str) -> Option<Shape> {
        SHAPES.iter().position(|m| *m == s).map(|i| ALL_SHAPES[i])
    }
}

/// A building's roof as picked (or set by hand).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Look {
    pub material: Material,
    pub shape: Shape,
    pub wear: u8,
    pub smoke: bool,
    /// Colour variant 0-4 of the material (`app/src/gen/protocol.ts` `ROOF_SHADES`); 2 the usual.
    pub shade: u8,
}

/// What a building is for, as its roof tells it.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Role {
    Home,
    Civic,
    Sacred,
    Working,
    Trade,
}

fn role(b: &Building) -> Role {
    let Some(f) = b.func else { return Role::Home };
    let f = &CATALOG[f as usize];
    match f.key {
        "temple" | "shrine" | "monastery" | "mausoleum" | "catacombs" | "tomb" => Role::Sacred,
        "library" | "arcane_academy" | "observatory" | "bank" | "auction_house" | "merchant_guild" | "craft_guild" | "mages_guild" | "theater" | "bards_college" | "arena" | "bathhouse" => Role::Civic,
        "blacksmith" | "armorer" | "weaponsmith" | "glassblower" | "potter" | "brewery" | "winery" | "distillery" | "leatherworker" | "mill" | "windmill" | "stables" | "warehouse" | "shipwright" | "carpenter" | "mason" | "cooper" | "cartwright" | "weaver" => Role::Working,
        _ if f.category == "civic & military" => Role::Civic,
        _ => Role::Trade,
    }
}

/// (0.68 cities) What an ordinary roof shows besides its own covering, drawn by `roofDetails.ts`: a
/// shop's awning or a big house's balcony over its street front (`front`), a guildhall's (and the
/// like's) lantern on its ridge, a northern or western house's dormers on its slope over the street.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Mark {
    None = 0,
    Awning = 1,
    Balcony = 2,
    Lantern = 3,
    Dormers = 4,
}

pub fn mark(l: &Layout, b: &Building) -> Mark {
    if b.structure != super::Structure::Roofed || !b.parts.is_empty() || b.keep.is_some() || b.deck.is_some() || b.ward == Ward::Castle {
        return Mark::None;
    }
    let roll = || unit(hash3(l.roof_seed, b.id as i64, 11, 0x726f_6f66));
    let key = b.func.map_or("", |f| CATALOG[f as usize].key);
    match role(b) {
        Role::Civic if key != "arena" => Mark::Lantern,
        Role::Trade if !matches!(key, "inn" | "caravanserai") && roll() < 0.75 => Mark::Awning,
        Role::Home if b.floors >= 2 && (matches!(b.residential, 2 | 3) || b.floors >= 3) && roll() < 0.25 => Mark::Balcony,
        Role::Home | Role::Trade if b.floors >= 2 && l.culture_of(b.id) % 5 < 2 && unit(hash3(l.roof_seed, b.id as i64, 23, 0x726f_6f66)) < 0.8 => Mark::Dormers,
        _ => Mark::None,
    }
}

/// The side of its footprint (+ 1; 0 none) a building's awning or balcony hangs over, or its dormers face: its longest within
/// 2 ft of being nearest a street, at least `HANG_FT` long. Read from the town's streets, not a chunk's
/// ground, so it is the same in every chunk.
pub fn front(l: &Layout, b: &Building) -> u8 {
    const HANG_FT: f64 = 12.0;
    if !matches!(mark(l, b), Mark::Awning | Mark::Balcony | Mark::Dormers) || b.poly.len() > 8 {
        return 0;
    }
    let bb = super::geom::bbox(&b.poly);
    let near: Vec<(P, P, f64)> = l
        .roads
        .iter()
        .flat_map(|(pts, _, w)| pts.windows(2).map(move |q| (q[0], q[1], 0.5 * w)))
        .filter(|(p, q, hw)| {
            let m = hw + 14.0;
            p[0].min(q[0]) - m < bb[2] && p[0].max(q[0]) + m > bb[0] && p[1].min(q[1]) - m < bb[3] && p[1].max(q[1]) + m > bb[1]
        })
        .collect();
    let n = b.poly.len();
    let mut best: Option<(f64, f64, u8)> = None;
    for k in 0..n.min(7) {
        let (p, q) = (b.poly[k], b.poly[(k + 1) % n]);
        let long = super::geom::dist(p, q);
        let mid = [0.5 * (p[0] + q[0]), 0.5 * (p[1] + q[1])];
        let d = near.iter().map(|&(a, c, hw)| super::geom::seg_dist(mid, a, c) - hw).fold(f64::MAX, f64::min);
        if long < HANG_FT || d > 14.0 {
            continue;
        }
        if best.is_none_or(|(bd, bl, _)| d < bd - 2.0 || (d < bd + 2.0 && long > bl)) {
            best = Some((d, long, k as u8 + 1));
        }
    }
    best.map_or(0, |b| b.2)
}

/// Wealth 0 poor, 1 middling, 2 rich: the ward's, a home's kind nudging it.
pub(crate) fn wealth(b: &Building) -> u8 {
    if b.func.is_none() {
        match b.residential {
            0 | 5 => return 0,
            2 => return 2.min(ward_wealth(b.ward) + 1),
            4 => return 2,
            _ => {}
        }
    }
    ward_wealth(b.ward)
}

fn ward_wealth(w: Ward) -> u8 {
    match w {
        Ward::Noble | Ward::Castle | Ward::Plaza | Ward::Temple => 2,
        Ward::Merchant | Ward::Common | Ward::Craft | Ward::Military | Ward::Docks | Ward::Park => 1,
        Ward::Slum | Ward::Farm | Ward::Rural => 0,
    }
}

/// Picks one of `opts` by weight with `u` in [0, 1).
fn pick<T: Copy>(u: f64, opts: &[(T, u32)]) -> T {
    let total: u32 = opts.iter().map(|o| o.1).sum();
    let mut t = u * total as f64;
    for o in opts {
        if t < o.1 as f64 {
            return o.0;
        }
        t -= o.1 as f64;
    }
    opts[opts.len() - 1].0
}

/// (0.68 cities) The share of a district's ordinary roofs (homes, trades, workshops) that take its own
/// main roll, and its second; the rest roll their own. One in the colour variant most have there, and
/// one with its ridge laid as most there, likewise (`DISTRICT_MAIN`).
const DISTRICT_MAIN: f64 = 0.72;
const DISTRICT_SECOND: f64 = 0.2;

/// What a district's roofs are rolled by (its last two bits its wealth, `settle_districts`): its name (the far town
/// of two, one family all through: `twins`).
pub fn district_key(q: &super::Quarter) -> u64 {
    let name = if q.kind == super::QuarterKind::Twin { "twin" } else { &q.name };
    name.bytes().fold(0xcbf2_9ce4_8422_2325u64, |h, c| (h ^ c as u64).wrapping_mul(0x0100_0000_01b3))
}

/// The roofs chosen by hand for layout `index`'s districts (`Edits.roofs`): each its number and material.
pub(super) fn chosen(world: &crate::World, index: usize) -> impl Iterator<Item = (usize, Material)> {
    let prefix = format!("d:{index}:");
    let n = prefix.len();
    world.file.edits.roofs.range(prefix.clone()..).take_while(move |(k, _)| k.starts_with(&prefix)).filter_map(move |(k, m)| Some((k[n..].parse().ok()?, Material::by_name(m)?)))
}

/// Puts each building in the named district it stands in (`Layout::roof_districts`): its roof then rolls
/// with its neighbours' (`look`), so a quarter reads as one colour family from above.
pub(super) fn settle_districts(l: &mut Layout) {
    use super::geom::{bbox, centroid, contains};
    const CELL: f64 = 120.0;
    let at = |x: f64| crate::core::floor(x / CELL) as i64;
    // (Its patches by the cells they reach, so that a city's thousands of houses each try a few.)
    let mut cells: crate::core::hash::FastMap<(i64, i64), Vec<(u32, u32)>> = Default::default();
    for (q, d) in l.quarters.iter().enumerate() {
        for (k, p) in d.patches.iter().enumerate().filter(|(_, p)| p.len() > 2) {
            let b = bbox(p);
            for cy in at(b[1])..=at(b[3]) {
                for cx in at(b[0])..=at(b[2]) {
                    cells.entry((cx, cy)).or_default().push((q as u32, k as u32));
                }
            }
        }
    }
    let keys: Vec<u64> = l.quarters.iter().map(district_key).collect();
    let mut out: Vec<(u32, u64)> = l
        .buildings
        .iter()
        // (Not a lined bridge's houses, over the water: no district's.)
        .filter(|b| b.deck.is_none())
        .filter_map(|b| {
            let c = centroid(&b.poly);
            let near = cells.get(&(at(c[0]), at(c[1])))?;
            near.iter().find(|&&(q, k)| contains(&l.quarters[q as usize].patches[k as usize], c)).map(|&(q, _)| (b.id, keys[q as usize]))
        })
        .collect();
    out.sort_unstable();
    // (Its wealth, most of its ordinary buildings', in its key's last two bits: its roofs from one table, `look`.)
    let mut kin: std::collections::BTreeMap<u64, [u32; 3]> = Default::default();
    for b in l.buildings.iter().filter(|b| matches!(role(b), Role::Home | Role::Trade)) {
        if let Ok(k) = out.binary_search_by_key(&b.id, |d| d.0) {
            kin.entry(out[k].1).or_default()[wealth(b).min(2) as usize] += 1;
        }
    }
    // (Its foreign quarter's, built in their own way: `Layout::culture_of`.)
    let foreign: Vec<u64> = l.quarters.iter().zip(&keys).filter(|(q, _)| q.kind == super::QuarterKind::Foreign).map(|(_, &k)| k).collect();
    l.foreign = out.iter().filter(|d| foreign.contains(&d.1)).map(|d| d.0).collect();
    for d in &mut out {
        let n = kin.get(&d.1).copied().unwrap_or([0, 1, 0]);
        let most = (0..3).max_by_key(|&k| (n[k], 2 - k)).unwrap_or(1);
        d.1 = d.1 & !3 | most as u64;
    }
    l.roof_districts = out;
}

/// A building's roof: as set by hand, else as its culture, ward, function and size have it.
pub fn look(l: &Layout, b: &Building) -> Look {
    let h = |k: i64| unit(hash3(l.roof_seed, b.id as i64, k, 0x726f_6f66));
    let culture = l.culture_of(b.id) % 5;
    let role = role(b);
    let rich = wealth(b);
    let city = l.tier as u8 >= 2;
    // (Roadmap 7, 163: an L's, a U's or a court's its lot's, as when it was shaped, `wings::shaped`.)
    let lot = if super::wings::is_shaped(l, b) { super::wings::lot(l, b.id) } else { None };
    let o = super::geom::obb(lot.unwrap_or(&b.poly));
    let area = super::geom::area(lot.unwrap_or(&b.poly)).abs();
    let compact = o.long <= 1.35 * o.short.max(1.0);
    let small = area < 1000.0 && b.floors <= 1;
    // (A village's manor is a big house, not a grand one: `town::village`.)
    let grand = matches!(role, Role::Civic | Role::Sacred) || (rich == 2 && area > 1600.0 && l.tier != crate::t0::settle::Tier::Village);
    let key = b.func.map(|f| CATALOG[f as usize].key).unwrap_or("");
    // (R5 towns: a cemetery's tombs in the dry lands domed, `cemetery`.)
    let temple = matches!(key, "temple" | "monastery" | "mausoleum") || (key == "tomb" && culture == 3);
    // (0.68 cities) An ordinary roof mostly as its district's (`settle_districts`): the same roll on the
    // same table, so rich and poor, home and workshop still differ, each quarter in a few of its own.
    let district = match role {
        Role::Home | Role::Trade | Role::Working if city => l.roof_districts.binary_search_by_key(&b.id, |d| d.0).ok().map(|k| l.roof_districts[k].1),
        _ => None,
    };
    let of = |own: f64, by: i64, main: i64, second: i64| match district {
        Some(d) if h(by) < DISTRICT_MAIN => unit(hash3(l.roof_seed, d as i64, main, 0x6469_7374)),
        Some(d) if h(by) < DISTRICT_MAIN + DISTRICT_SECOND => unit(hash3(l.roof_seed, d as i64, second, 0x6469_7374)),
        _ => own,
    };
    let (u0, u1, u2) = (of(h(1), 20, 1, 2), of(h(2), 21, 3, 4), h(3));
    // (As rich as its district for its material, where that is its district's: the same roll on another table is
    // another material, and a street of them a speckle.)
    let kin = match district {
        Some(d) if role != Role::Working && h(20) < DISTRICT_MAIN + DISTRICT_SECOND => (d & 3) as u8,
        _ => rich,
    };
    let (material, shape) = match culture {
        // North: steep shake and turf, dark slate on the rich; stave-like shingle on the sacred.
        0 => {
            let m = match role {
                Role::Sacred => pick(u0, &[(Copper, 6), (Shingle, 2), (Lead, 2)]),
                Role::Civic => pick(u0, &[(Copper, 8), (Lead, 2)]),
                Role::Working => pick(u0, &[(Shingle, 4), (Turf, 3), (Plank, 3)]),
                _ => match kin {
                    0 => pick(u0, &[(Turf, 6), (Shingle, 3), (Thatch, 1)]),
                    1 => pick(u0, &[(Shingle, 5), (Turf, 3), (Slate, 2)]),
                    _ => pick(u0, &[(Slate, 5), (Shingle, 5)]),
                },
            };
            (m, if temple && compact { Cone } else { pick(u1, &[(Gable, 9), (Hip, 1)]) })
        }
        // West: thatch on the poor, slate on the rich, red clay tile in the big cities.
        1 => {
            let m = match role {
                Role::Sacred => pick(u0, &[(Lead, 2), (Copper, 8)]),
                Role::Civic => pick(u0, &[(Lead, 4), (Copper, 6)]),
                Role::Working => pick(u0, &[(Shingle, 4), (Plank, 2), (Thatch, 3), (ClayTile, if city { 2 } else { 0 })]),
                _ => match (kin, city) {
                    (0, false) => pick(u0, &[(Thatch, 8), (Shingle, 2)]),
                    (0, true) => pick(u0, &[(Thatch, 5), (ClayTile, 3), (Shingle, 2)]),
                    (1, false) => pick(u0, &[(Thatch, 5), (Shingle, 3), (Slate, 2)]),
                    (1, true) => pick(u0, &[(ClayTile, 4), (Slate, 3), (Thatch, 2), (Shingle, 1)]),
                    (_, false) => pick(u0, &[(Slate, 7), (Shingle, 2), (ClayTile, 1)]),
                    (_, true) => pick(u0, &[(Slate, 6), (ClayTile, 4)]),
                },
            };
            (m, pick(u1, &[(Hip, 4), (Gable, 6)]))
        }
        // South: terracotta barrel tile at a low pitch, tiled domes on temples.
        2 => {
            let m = match role {
                Role::Sacred => pick(u0, &[(GlazedTile, 4), (ClayTile, 4), (Copper, 2)]),
                Role::Civic => pick(u0, &[(ClayTile, 5), (GlazedTile, 3), (Copper, 1), (Lead, 1)]),
                Role::Working => pick(u0, &[(ClayTile, 6), (Plank, 3), (Thatch, 1)]),
                _ => match kin {
                    0 => pick(u0, &[(ClayTile, 6), (Thatch, 2), (FlatClay, 2)]),
                    1 => pick(u0, &[(ClayTile, 6), (GlazedTile, 3), (FlatClay, 1)]),
                    _ => pick(u0, &[(ClayTile, 8), (GlazedTile, 2)]),
                },
            };
            // (Glazed homes only as their whole quarter is: scattered, they pass for landmarks.)
            let m = if m == GlazedTile && matches!(role, Role::Home | Role::Trade) && district.is_some() && h(20) >= DISTRICT_MAIN { ClayTile } else { m };
            let shape = if m == FlatClay {
                Flat
            } else if (temple || (grand && compact && u2 < 0.4)) && role != Role::Working {
                Dome
            } else {
                pick(u1, &[(Hip, 5), (Gable, 5)])
            };
            (m, shape)
        }
        // Dry: flat clay behind parapets; whitewashed domes on temples, some grand buildings and a
        // few homes.
        3 => {
            let dome = temple || (grand && u2 < 0.5) || (role == Role::Home && compact && u2 < if rich == 2 { 0.16 } else { 0.05 });
            if dome {
                (if grand && u0 < 0.65 { GlazedTile } else { Whitewash }, Dome)
            } else {
                let m = match role {
                    Role::Working => pick(u0, &[(FlatClay, 8), (Plank, 2)]),
                    _ => pick(u0, &[(FlatClay, 7), (Whitewash, 3)]),
                };
                (m, Flat)
            }
        }
        // Steppe: low felt (hide), thatch and plank, round roofs on small homes (on a ring their lot
        // holds: `round_footprint`) and on the town's felt halls (its hall, temples, inns:
        // `hall_ring`); no clay tile or shingle; glazed tile on some temples and halls of a rich city.
        _ => {
            let ring = || b.poly.len() == ROUND_SIDES || round_footprint(&b.poly).is_some();
            if role == Role::Home && small && (compact || u2 < 0.5) && ring() {
                (pick(u0, &[(Hide, 7), (Thatch, 3)]), Round)
            } else if hall_ring(l, b).is_some() {
                (Hide, Round)
            } else {
                // (R5 item 123: ordinary roofs as before 114, the European hip and gable; the felt halls above.)
                let m = match role {
                    // (A temple not a felt hall, in pieces: glazed tile as before 114, hipped or gabled, never round or domed.)
                    Role::Sacred if key == "temple" => GlazedTile,
                    Role::Sacred => pick(u0, &[(GlazedTile, 4), (Copper, 3), (Hide, 3)]),
                    Role::Civic => pick(u0, &[(GlazedTile, 5), (Copper, 3), (Hide, 2)]),
                    Role::Working => pick(u0, &[(Plank, 5), (Thatch, 3), (Hide, 2)]),
                    _ => match kin {
                        0 => pick(u0, &[(Hide, 5), (Thatch, 5)]),
                        1 => pick(u0, &[(Thatch, 6), (Hide, 2), (Shingle, 2)]),
                        _ => pick(u0, &[(Thatch, 4), (Shingle, 3), (Hide, 2), (ClayTile, 1)]),
                    },
                };
                let shape = if temple && compact && key != "temple" {
                    Dome
                } else if role == Role::Sacred && key != "temple" && u1 < 0.5 && ring() {
                    Round
                } else {
                    pick(u1, &[(Hip, 6), (Gable, 4)])
                };
                (m, shape)
            }
        }
    };
    // (The roof chosen by hand for its district, on as many of its homes and shops as share its own.)
    let chosen = if matches!(role, Role::Home | Role::Trade) && !grand && !l.roof_chosen.is_empty() && h(20) < DISTRICT_MAIN {
        let d = l.roof_districts.binary_search_by_key(&b.id, |d| d.0).ok().map(|k| l.roof_districts[k].1 & !3);
        d.and_then(|d| l.roof_chosen.iter().find(|c| c.0 == d)).map(|c| c.1)
    } else {
        None
    };
    let (material, shape) = match (chosen, shape) {
        (None, _) | (_, Dome | Round) => (material, shape),
        (Some(m @ (FlatClay | Whitewash)), _) => (m, Flat),
        (Some(m), Flat) => (m, pick(u1, &[(Hip, 5), (Gable, 5)])),
        (Some(m), s) => (m, s),
    };
    // (Roadmap 7, 164) An inn, a tavern or an alehouse pitched in its culture's style, never flat nor
    // domed: in the south its terracotta, in the dry lands low terracotta hips (a rich one's glazed).
    let (material, shape) = match (key, material, shape) {
        ("inn" | "tavern" | "alehouse", m, Flat | Dome) => {
            let m = match m {
                FlatClay | Whitewash if culture == 3 && rich == 2 && h(15) < 0.3 => GlazedTile,
                FlatClay | Whitewash => ClayTile,
                m => m,
            };
            (m, if culture == 3 { pick(h(16), &[(Hip, 8), (Gable, 2)]) } else { pick(h(16), &[(Hip, 7), (Gable, 3)]) })
        }
        _ => (material, shape),
    };
    // R5 towns: a cemetery's tomb in quiet stone, lead or weathered pale tile; in the dry lands its
    // dome whitewashed, ochre plaster or weathered stone (no glaze).
    let tomb = key == "tomb";
    let material = match (tomb, culture) {
        (false, _) => material,
        (true, 3) => pick(h(12), &[(Whitewash, 5), (FlatClay, 3), (Slate, 2)]),
        _ => pick(h(12), &[(Slate, 4), (Lead, 3), (ClayTile, 3)]),
    };
    // A tower mill: its battered walls rising to the cap, seen from above as a cone (the cap drawn
    // over it with the sails): lime-washed in the south and the dry lands, else tarred boards,
    // stone or weatherboard.
    let (material, shape) = if key == "arena" {
        // (Open to the sky: its stands' timber, stone, mudbrick or banked turf, `roofMesh.ts`.)
        ([Plank, Plank, Stone, FlatClay, Turf][culture as usize], Flat)
    } else if key == "windmill" {
        (if matches!(culture, 2 | 3) { Whitewash } else { pick(u0, &[(Plank, 4), (Slate, 3), (Shingle, 3)]) }, Cone)
    } else if matches!(key, "watchtower" | "lighthouse" | "castle_tower") {
        // (R5 M20: an islet's watchtower and a breakwater's lighthouse round towers under a slate cone.)
        (Slate, Cone)
    } else {
        (material, shape)
    };
    // (R5 M20: a house on a bridge's deck roofed in tile or slate, never in a timber-toned thatch,
    // shingle, plank, turf or hide that reads as the deck under it.)
    let material = match material {
        Thatch | Shingle | Plank | Turf | Hide if b.deck.is_some() => if u2 < 0.5 { ClayTile } else { Slate },
        m => m,
    };
    // (Hand-set: a material, else the old tint; a shape, else the old roof style.)
    let material = b.material.and_then(Material::from_u8).or_else(|| b.tint.and_then(|t| TINT_MATERIAL.get(t as usize).copied())).unwrap_or(material);
    let shape = match (b.shape.and_then(Shape::from_u8), b.roof) {
        (Some(s), _) => s,
        (None, Some(RoofStyle::Cone)) => Cone,
        (None, Some(RoofStyle::Hip)) => Hip,
        // (A dome or a flat roof on a thatched or hide roof set by hand: a hip / a round.)
        _ if b.material.is_some() || b.tint.is_some() => match (material, shape) {
            (Thatch | Turf | Shingle | Plank, Dome | Flat) => Hip,
            (Hide, Dome | Flat) => Round,
            (FlatClay, Hip | Gable) => Flat,
            _ => shape,
        },
        _ => shape,
    };
    // Weathering: the town's age, poverty, soft materials, a site's neglect; grand ones kept up.
    let mut wear = l.roof_age as f64 + [70.0, 30.0, 10.0][rich as usize] + 60.0 * h(4);
    wear += match material {
        Thatch | Turf | Hide => 25.0,
        Shingle | Plank => 15.0,
        GlazedTile | Copper | Lead | Whitewash => -20.0,
        _ => 0.0,
    };
    if grand {
        wear -= 30.0;
    }
    if tomb {
        wear += 60.0;
    }
    if l.site || b.structure == Structure::Ruin {
        wear += 70.0;
    }
    let smoke = matches!(key, "blacksmith" | "armorer" | "weaponsmith" | "glassblower" | "potter" | "distillery");
    // Colour: by hand, else (an old tint keeping its colour) the usual one or a hashed variant.
    let shade = match b.shade {
        Some(s) => s.min(4),
        None if b.tint.is_some() => 2,
        // (A tomb's the material's quiet ones: moss or warm grey slate, warm or light lead, brown
        // tile; cream or sand whitewash, sand or warm clay plaster.)
        None if tomb => match material {
            Slate => pick(h(13), &[(1u8, 1), (3, 1)]),
            Lead => pick(h(13), &[(3u8, 1), (4, 1)]),
            Whitewash => pick(h(13), &[(1u8, 1), (4, 1)]),
            FlatClay => pick(h(13), &[(2u8, 1), (3, 1)]),
            _ => 3,
        },
        // (R5 towns, 115: a yurt's felt, off-white to smoke-browned, a few banded or crowned dark:
        // `yurts::felt`.)
        None if culture == 4 && shape == Round && b.poly.len() == ROUND_SIDES && role == Role::Home => super::yurts::felt(h(14)),
        // (Glazed homes all in their district's one glaze, blue or green: mixed they speckle. Purple is a landmark's.)
        None if material == GlazedTile && district.is_some() => pick(unit(hash3(l.roof_seed, district.unwrap_or(0) as i64, 5, 0x6469_7374)), &[(0u8, 2), (1, 3), (2, 3), (3, 3)]),
        // (A grand building's tile the bright ones, never the brown that sinks among its neighbours'.)
        None if material == ClayTile && matches!(role, Role::Civic | Role::Sacred) => pick(h(11), &[(1u8, 1), (2, 1), (4, 1)]),
        // (A landmark's lead warm or light, clear of the slate round it.)
        None if material == Lead => pick(h(11), &[(3u8, 1), (4, 1)]),
        // (Plaster each house's own, four close ones: one all over is a blank.)
        None if material == FlatClay => pick(h(11), &[(0u8, 1), (1, 3), (2, 4), (3, 3), (4, 3)]),
        // (Three shingle roofs in ten weathered grey among their quarter's brown: all one brown, a town is a blank.)
        None if material == Shingle && culture != 4 && h(23) < 0.3 => pick(h(11), &[(4u8, 3), (0, 1), (1, 1)]),
        // (A district's own variant from all five nearly evenly, so that two in one material still differ.)
        None if district.is_some() && h(22) < DISTRICT_MAIN => pick(of(h(11), 22, 5, 6), &[(0u8, 2), (1, 3), (2, 4), (3, 3), (4, 2)]),
        None => pick(of(h(11), 22, 5, 6), &[(0u8, 1), (1, 3), (2, 8), (3, 3), (4, 1)]),
    };
    // (The steppe's shingle warm, never the weathered grey-green: a drab street among its thatch and felt.)
    let shade = if culture == 4 && material == Shingle && shade == 1 && b.shade.is_none() { 3 } else { shade };
    Look { material, shape, wear: wear.clamp(0.0, 255.0) as u8, smoke, shade }
}

/// Sides of a round roof's footprint (`round_footprint`).
pub const ROUND_SIDES: usize = 16;

/// A round roof's footprint (`Shape::Round`: a steppe home's, a shrine's) on its lot: a ring of
/// `ROUND_SIDES` about the lot's widest middle, a yard inside its sides (half a foot on a tight lot),
/// wound as the lot is; `None` on a lot under about 19 ft across (no round roof there: `look`).
/// The walls, the interior and the roof all follow it (`super::round_off`).
pub fn round_footprint(lot: &[P]) -> Option<Vec<P>> {
    // (A yard round it where the lot allows: about 6 ft to the lot's sides, at least 18 ft across,
    // at most 30.)
    round_footprint_sized(lot, &|clear| (clear - 6.0).clamp(9.0, 15.0))
}

/// `round_footprint` with its radius from the lot's clearance about its widest middle (ft) by `size`
/// (R5 towns, 115: a yurt's, `yurts::ring`).
pub fn round_footprint_sized(lot: &[P], size: &dyn Fn(f64) -> f64) -> Option<Vec<P>> {
    if lot.len() < 3 {
        return None;
    }
    let (c, clear) = widest(lot);
    if clear - 0.5 < 9.0 {
        return None;
    }
    let r = size(clear);
    let u = super::geom::obb(lot).axis;
    let mut out: Vec<P> = (0..ROUND_SIDES)
        .map(|k| {
            let a = std::f64::consts::TAU * (k as f64 + 0.5) / ROUND_SIDES as f64;
            let (co, si) = (libm::cos(a), libm::sin(a));
            [c[0] + r * (co * u[0] - si * u[1]), c[1] + r * (co * u[1] + si * u[0])]
        })
        .collect();
    if super::geom::area(lot) < 0.0 {
        out.reverse();
    }
    Some(out)
}

// R5 towns: a steppe town's round felt halls.

/// Sides of a round felt hall's footprint (`hall_ring`): more than a yurt's, being bigger.
pub const HALL_SIDES: usize = 24;

/// The least a round felt hall's radius (ft): 30 ft across.
pub const HALL_LEAST_R: f64 = 15.0;
/// The yard a felt hall keeps to its lot's sides (ft): a neighbour's roof, its ink and shadow, then
/// never seem to butt into its wall.
pub const HALL_YARD_FT: f64 = 3.0;

/// What a steppe town's round felt hall is for: its hall (the town hall), a temple, an inn.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FeltUse {
    Hall,
    Temple,
    Inn,
}

impl FeltUse {
    pub fn of_key(key: &str) -> Option<FeltUse> {
        match key {
            "town_hall" => Some(FeltUse::Hall),
            "temple" => Some(FeltUse::Temple),
            "inn" => Some(FeltUse::Inn),
            _ => None,
        }
    }
    pub fn name(self) -> &'static str {
        ["hall", "temple", "inn"][self as usize]
    }
}

/// Why a steppe town's hall, temple or inn stands rectangular under a felt roof (`hall_refused`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HallRefused {
    /// Its lot holds no ring of radius `HALL_LEAST_R` (a temple then shaped on its lot as
    /// elsewhere, a city's hall raised with its belfry).
    Small,
    /// A castle's, a keep, or not roofed (a ruin).
    Pieces,
}

/// A building's use as a round felt hall where it could be one: in a steppe town or city (not a
/// village, not a site), roofed, of one piece, not a castle's; its shape not set by hand.
fn felt_candidate(l: &Layout, b: &Building) -> Option<FeltUse> {
    let u = FeltUse::of_key(CATALOG[b.func? as usize].key)?;
    (l.culture_of(b.id) % 5 == 4 && !l.site && l.tier >= crate::t0::settle::Tier::Town && b.shape.is_none() && b.roof.is_none()).then_some(u)
}

/// Why steppe building `b` of layout `l`, a hall, temple or inn, is no round felt hall (`None`
/// when it is one, or isn't such a building).
pub fn hall_refused(l: &Layout, b: &Building) -> Option<HallRefused> {
    felt_candidate(l, b)?;
    if hall_ring(l, b).is_some() {
        return None;
    }
    Some(if b.structure != Structure::Roofed || b.keep.is_some() || b.ward == Ward::Castle { HallRefused::Pieces } else { HallRefused::Small })
}

/// A felt hall as built (`town::round_off`): a hall's, temple's or inn's ring of `HALL_SIDES`, of
/// one piece; its use. What the interior and the checks know one by.
pub fn felt_built(b: &Building) -> Option<FeltUse> {
    let u = FeltUse::of_key(CATALOG[b.func? as usize].key)?;
    (b.poly.len() == HALL_SIDES && b.parts.is_empty() && b.structure == Structure::Roofed).then_some(u)
}

/// The radius a felt hall wants (ft): by its use and the town's wealth (its ward's), a city's a
/// little bigger, a few feet either way by the building's hash: a hall 48-70 ft across, a temple
/// 40-62, an inn 32-52.
fn hall_radius(l: &Layout, b: &Building, u: FeltUse) -> f64 {
    let rich = ward_wealth(b.ward) as usize;
    let base = match u {
        FeltUse::Hall => [24.0, 27.0, 31.0][rich],
        FeltUse::Temple => [20.0, 23.0, 27.0][rich],
        FeltUse::Inn => [16.0, 19.0, 22.0][rich],
    };
    let city = if l.tier >= crate::t0::settle::Tier::City { 2.0 } else { 0.0 };
    base + city + 2.0 * (unit(hash3(l.roof_seed, b.id as i64, 21, 0x6665_6c74)) - 0.5) * 2.0
}

/// A steppe town's round felt hall's ring (`FeltUse`): on footprint `b.poly` (its lot) a ring of
/// `HALL_SIDES` about the lot's widest middle, as big as its use and wealth want (`hall_radius`)
/// and the lot holds (`HALL_YARD_FT` inside its sides), wound as the lot is; or as built, the ring it
/// stands on. `None` where it can't be one (`hall_refused`): a lot that holds no ring 30 ft across
/// keeps the building rectangular under a felt roof.
pub fn hall_ring(l: &Layout, b: &Building) -> Option<Vec<P>> {
    let u = felt_candidate(l, b)?;
    if b.structure != Structure::Roofed || !b.parts.is_empty() || b.keep.is_some() || b.ward == Ward::Castle || b.poly.len() < 3 {
        return None;
    }
    if b.poly.len() == HALL_SIDES {
        return Some(b.poly.clone());
    }
    let (c, clear) = widest(&b.poly);
    let r = hall_radius(l, b, u).min(clear - HALL_YARD_FT);
    if r < HALL_LEAST_R {
        return None;
    }
    let ax = super::geom::obb(&b.poly).axis;
    let mut out: Vec<P> = (0..HALL_SIDES)
        .map(|k| {
            let a = std::f64::consts::TAU * (k as f64 + 0.5) / HALL_SIDES as f64;
            let (co, si) = (libm::cos(a), libm::sin(a));
            [c[0] + r * (co * ax[0] - si * ax[1]), c[1] + r * (co * ax[1] + si * ax[0])]
        })
        .collect();
    if super::geom::area(&b.poly) < 0.0 {
        out.reverse();
    }
    Some(out)
}

/// Where a felt hall on lot `lot` stands (its ring's middle, `hall_ring`): for a town laid out anew to
/// know the ring a lot was given (`wards::inherit`).
pub fn hall_centre(lot: &[P]) -> P {
    widest(lot).0
}

/// Where a domed roof's domes stand (world ft): each its middle and its drum's radius, all inside the
/// footprint with a foot of roof round them: one over its widest middle, two along a long one (if
/// each half holds one near as big); none if it can't hold a dome 5 ft across. The battlemap draws
/// the same (`app/src/gen/roofGeom.ts` `domeSpots`, its maths step for step) and the roof terrace
/// keeps them clear (`interior::terrace`).
pub fn domes(poly: &[P]) -> Vec<(P, f64)> {
    use super::geom::{add, clip_plain, mul};
    let m = poly.len();
    if m < 3 {
        return Vec::new();
    }
    // (`frame`: the corners' mean, the longest side's way, the extent along and across it.)
    let c = poly.iter().fold([0.0, 0.0], |a, p| add(a, mul(*p, 1.0 / m as f64)));
    let (mut ud, mut best) = ([1.0, 0.0], 0.0);
    for k in 0..m {
        let e = [poly[(k + 1) % m][0] - poly[k][0], poly[(k + 1) % m][1] - poly[k][1]];
        let len = crate::core::sqrt(e[0] * e[0] + e[1] * e[1]);
        if len > best {
            (ud, best) = ([e[0] / len, e[1] / len], len);
        }
    }
    let (mut lo, mut hi, mut plo, mut phi) = (f64::MAX, f64::MIN, f64::MAX, f64::MIN);
    for p in poly {
        let d = [p[0] - c[0], p[1] - c[1]];
        let (a, q) = (d[0] * ud[0] + d[1] * ud[1], -d[0] * ud[1] + d[1] * ud[0]);
        (lo, hi, plo, phi) = (lo.min(a), hi.max(a), plo.min(q), phi.max(q));
    }
    let (mid, half_w, len) = (0.5 * (plo + phi), 0.5 * (phi - plo), hi - lo);
    let r0 = [c[0] - ud[1] * mid, c[1] + ud[0] * mid];
    let size = |w: f64, c: f64| (0.448 * w).min(c - 1.0);
    let (p, cl) = widest(poly);
    let mut out = vec![(p, size(len.min(2.0 * half_w), cl))];
    if len > 1.75 * 2.0 * half_w {
        let t = (lo + hi) * 0.5;
        let k = (r0[0] + ud[0] * t) * ud[0] + (r0[1] + ud[1] * t) * ud[1];
        let (a, b) = (clip_plain(poly, ud, k), clip_plain(poly, mul(ud, -1.0), -k));
        if a.len() >= 3 && b.len() >= 3 {
            let ((pa, ca), (pb, cb)) = (widest(&a), widest(&b));
            let two = size((len * 0.5).min(2.0 * half_w), ca).min(size((len * 0.5).min(2.0 * half_w), cb));
            if two >= 0.7 * out[0].1 {
                out = vec![(pa, two), (pb, two)];
            }
        }
    }
    if out[0].1 >= 2.5 { out } else { Vec::new() }
}

/// How far a point is from a polygon's nearest side, negative outside it.
fn clearance(poly: &[P], x: f64, y: f64) -> f64 {
    let m = poly.len();
    let (mut d, mut inside) = (f64::MAX, false);
    let mut j = m - 1;
    for i in 0..m {
        let ([ax, ay], [bx, by]) = (poly[i], poly[j]);
        if (ay > y) != (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax {
            inside = !inside;
        }
        let (ex, ey) = (bx - ax, by - ay);
        let t = (((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey).max(1e-12)).clamp(0.0, 1.0);
        let (dx, dy) = (x - ax - ex * t, y - ay - ey * t);
        d = d.min(crate::core::sqrt(dx * dx + dy * dy));
        j = i;
    }
    if inside { d } else { -d }
}

/// The middle of the biggest circle in a polygon (the nearest such to its corners' mean) and its
/// radius: a coarse grid over it, then steps that halve.
fn widest(poly: &[P]) -> (P, f64) {
    const STEPS: [f64; 16] = [1.0, 0.0, -1.0, 0.0, 0.0, 1.0, 0.0, -1.0, 1.0, 1.0, 1.0, -1.0, -1.0, 1.0, -1.0, -1.0];
    let m = poly.len() as f64;
    let (mut cx, mut cy, mut x0, mut y0, mut x1, mut y1) = (0.0, 0.0, f64::MAX, f64::MAX, f64::MIN, f64::MIN);
    for &[x, y] in poly {
        (cx, cy) = (cx + x / m, cy + y / m);
        (x0, y0, x1, y1) = (x0.min(x), y0.min(y), x1.max(x), y1.max(y));
    }
    let size = (x1 - x0).max(y1 - y0);
    let score = |x: f64, y: f64| clearance(poly, x, y) - 0.02 * crate::core::sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
    let (mut bx, mut by, mut bs) = (cx, cy, score(cx, cy));
    for i in 0..=8 {
        for j in 0..=8 {
            let (x, y) = (x0 + (x1 - x0) * i as f64 / 8.0, y0 + (y1 - y0) * j as f64 / 8.0);
            let s = score(x, y);
            if s > bs {
                (bx, by, bs) = (x, y, s);
            }
        }
    }
    let mut step = size / 16.0;
    let mut it = 0;
    while it < 200 && step > size * 1e-4 {
        let mut moved = false;
        for k in (0..16).step_by(2) {
            let (x, y) = (bx + STEPS[k] * step, by + STEPS[k + 1] * step);
            let s = score(x, y);
            if s > bs {
                (bx, by, bs, moved) = (x, y, s, true);
            }
        }
        if !moved {
            step /= 2.0;
        }
        it += 1;
    }
    ([bx, by], clearance(poly, bx, by))
}

/// A roof as packed: style (0 hip, 1 battlements, 2 cone) | (tint + 1) << 2 (0: picked) | what else
/// it shows << 5 (`town::roof::mark`).
pub fn roof_byte(l: &super::Layout, b: &super::Building, battlements: bool) -> u8 {
    let style = if battlements {
        1
    } else if b.roof == Some(super::RoofStyle::Cone) {
        2
    } else {
        0
    };
    let mark = if style == 0 { mark(l, b) as u8 } else { 0 };
    style | (b.tint.map_or(0, |t| t + 1) & 7) << 2 | mark << 5
}

/// A roof's look as packed (`town::roof::look`): material id | its street front << 4 (the side of its
/// footprint + 1, for a mark that hangs there, `town::roof::front`) | 0x80 a steppe home's yurt (R5 towns,
/// 115: its colour variant then its felt, `town::yurts::felt`), or on clay tile no round roof's the south's and
/// the dry lands' barrel tile (0.68 cities; the rest's flat scales), shape id | 0x10 smoke-darkened |
/// colour variant << 5, weathering 0-255.
pub fn look_bytes(l: &super::Layout, b: &super::Building) -> [u8; 3] {
    let k = look(l, b);
    let yurt = k.shape == Shape::Round && b.poly.len() == ROUND_SIDES && super::yurts::is_steppe_home(l, b);
    let barrel = k.material == Material::ClayTile && k.shape != Shape::Round && matches!(l.culture_of(b.id) % 5, 2 | 3);
    [k.material as u8 | front(l, b) << 4 | if yurt || barrel { 0x80 } else { 0 }, k.shape as u8 | if k.smoke { 0x10 } else { 0 } | k.shade << 5, k.wear]
}
