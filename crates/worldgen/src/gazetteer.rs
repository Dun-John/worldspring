//! Gazetteer lookups over generated content: what is at a point (a building, a settlement)
//! and business search. Named T0 features are already in the overlay; this covers what only
//! exists once settlement layouts are generated. Results are JSON for the app and agents.
//!
//! Building ids are `b:<settlement>:<building>`, district ids `d:<settlement>:<district>`,
//! underground sites `u:<layout>:<entrance>`: stable for an unchanged world file.

use std::rc::Rc;

use serde::Serialize;

use crate::World;
use crate::t0::T0;
use crate::town::{self, catalog::CATALOG, geom};
pub use crate::town::places::DistrictLabel;

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Hit {
    Building {
        id: String,
        settlement: u32,
        name: Option<String>,
        function: &'static str,
        category: Option<&'static str>,
        ward: &'static str,
        /// The named district it stands in (its generated name), and its id (`d:<layout>:<i>`,
        /// for its rename).
        district: Option<String>,
        district_id: Option<String>,
        floors: u8,
        /// A roofless shell: no storeys (`floors` are those it was built with), no way in.
        #[serde(skip_serializing_if = "std::ops::Not::not")]
        ruin: bool,
        /// Footprint centre (ft).
        x: f64,
        y: f64,
        /// Footprint size (ft), for framing.
        size_ft: f64,
    },
    District {
        id: String,
        settlement: u32,
        name: String,
        /// What it grew from (`town::QuarterKind::name`).
        district_kind: &'static str,
        x: f64,
        y: f64,
        size_ft: f64,
    },
    Settlement {
        settlement: u32,
        x: f64,
        y: f64,
        radius_ft: f64,
    },
}

fn building_hit(world: &World, t0: &T0, layouts: &[Rc<town::Layout>], l: &town::Layout, b: &town::Building) -> Hit {
    let c = geom::centroid(&b.poly);
    let size = b.poly.iter().map(|p| geom::dist(*p, c)).fold(0.0, f64::max) * 2.0;
    // (The capital's palace's on its front range, over its entrance hall: not on its court's
    // fountain.)
    let c = l.forecourts.iter().find(|f| f.palace == b.id).map_or(c, |f| geom::sub(geom::mul(geom::add(f.front[0], f.front[1]), 0.5), geom::mul(f.out, 17.5)));
    // (A lighthouse's pin 20 ft out past its breakwater's head, on the head's rim, so the tower's mark shows and its name runs out over the water.)
    let c = if town::harbour::is_lighthouse(b) {
        l.moles
            .iter()
            .find(|m| m.pts.last().is_some_and(|t| geom::dist(*t, c) < 2.0) && m.pts.len() > 1)
            .map_or(c, |m| {
                let (t, q) = (m.pts[m.pts.len() - 1], m.pts[m.pts.len() - 2]);
                geom::add(t, geom::mul(geom::sub(t, q), 20.0 / geom::dist(q, t).max(1e-9)))
            })
    } else {
        c
    };
    let (district_id, district) = district_at(world, t0, layouts, l, c).unzip();
    Hit::Building {
        id: format!("b:{}:{}", l.index, b.id),
        settlement: l.index,
        name: b.name.clone(),
        function: b.label(),
        category: b.func.map(|f| CATALOG[f as usize].category),
        ward: b.ward.name(),
        district,
        district_id,
        floors: b.floors,
        ruin: b.structure == town::Structure::Ruin,
        x: c[0],
        y: c[1],
        size_ft: size,
    }
}

fn quarter_at(l: &town::Layout, p: [f64; 2]) -> Option<usize> {
    // (A patch's bounding box first: a point outside it, edges included, is outside the patch.)
    let near = |poly: &Vec<[f64; 2]>| {
        let (mut lo, mut hi) = ([f64::MAX; 2], [f64::MIN; 2]);
        for v in poly {
            lo = [lo[0].min(v[0]), lo[1].min(v[1])];
            hi = [hi[0].max(v[0]), hi[1].max(v[1])];
        }
        p[0] >= lo[0] && p[0] <= hi[0] && p[1] >= lo[1] && p[1] <= hi[1]
    };
    l.quarters.iter().position(|q| q.patches.iter().any(|poly| near(poly) && geom::contains(poly, p)))
}

/// The named district a point of layout `l` lies in (its id and generated name): the layout's own,
/// else for a drawn thing part of a settlement (`town::members::district`) the quarter it counts
/// in, else (a site of the world's own standing in a settlement, `town::parent_of`) the
/// settlement's, when its layout is among `layouts` (a town reaches past where it holds sites, so
/// those near a point or in an area have it).
fn district_at(world: &World, t0: &T0, layouts: &[Rc<town::Layout>], l: &town::Layout, p: [f64; 2]) -> Option<(String, String)> {
    let named = |t: &town::Layout, qi: usize| (format!("d:{}:{qi}", t.index), t.quarters[qi].name.clone());
    let li = l.index as usize;
    quarter_at(l, p).map(|qi| named(l, qi)).or_else(|| {
        if li >= t0.settlements.len() + t0.base_pois {
            let (_, qi) = town::members::district(world, t0, li)?;
            let tl = town::layout(world, t0, town::members::owner(world, t0, li)?.town);
            return qi.filter(|&q| q < tl.quarters.len()).map(|qi| named(&tl, qi));
        }
        let si = town::parent_of(t0, li)?;
        let tl = layouts.iter().find(|t| t.index as usize == si)?;
        quarter_at(tl, p).map(|qi| named(tl, qi))
    })
}

fn district_hit(l: &town::Layout, qi: usize) -> Hit {
    let q = &l.quarters[qi];
    let pts: Vec<[f64; 2]> = q.patches.iter().flatten().copied().collect();
    let (x0, y0, x1, y1) = {
        let b = crate::town::geom::bbox(&pts);
        (b[0], b[1], b[2], b[3])
    };
    Hit::District {
        id: format!("d:{}:{}", l.index, qi),
        settlement: l.index,
        name: q.name.clone(),
        district_kind: q.kind.name(),
        x: q.label[q.label.len() / 2][0],
        y: q.label[q.label.len() / 2][1],
        size_ft: (x1 - x0).max(y1 - y0),
    }
}

/// How near (ft) a point must be to an underground entrance to pick it.
const ENTRANCE_PICK_FT: f64 = 12.0;

/// The id of the sewer section holding a grate: `w:<layout>:<sx>:<sy>` (the section's corner over its size, floored).
pub fn sewer_id(layout: impl std::fmt::Display, at: [f64; 2]) -> String {
    let (o, s) = (crate::under::sewer_section(at), crate::under::SEWER_SECTION_FT);
    format!("w:{}:{}:{}", layout, crate::core::floor(o[0] / s) as i64, crate::core::floor(o[1] / s) as i64)
}

/// The way underground at a point, else the building, else the district, else the
/// settlement whose built-up area contains it.
pub fn query(world: &World, t0: &T0, x: f64, y: f64) -> Option<Hit> {
    let layouts = town::layouts_near(world, t0, [x, y, x, y]);
    for l in &layouts {
        for e in &l.entrances {
            if geom::dist(e.at, [x, y]) <= ENTRANCE_PICK_FT {
                // A sewer grate opens onto its section of the sewers.
                let id = if e.kind == crate::under::UnderKind::Sewer {
                    sewer_id(l.index, e.at)
                } else {
                    format!("u:{}:{}", l.index, e.id)
                };
                return Some(Hit::Building {
                    id,
                    settlement: l.index,
                    name: if e.kind == crate::under::UnderKind::Sewer { None } else { crate::sitelinks::dungeon_name(world, t0, l.index as usize) },
                    function: e.kind.entrance_name(),
                    category: Some("underground"),
                    ward: "underground",
                    district: None,
                    district_id: None,
                    floors: 0,
                    ruin: false,
                    x: e.at[0],
                    y: e.at[1],
                    size_ft: 2.0 * ENTRANCE_PICK_FT,
                });
            }
        }
    }
    // A sewer's mouth in a bank: into its section (which holds it, well inside its edge).
    for l in &layouts {
        for o in crate::under::outfalls(world, t0, l, crate::under::sewer_section([x, y])) {
            if geom::dist(o.at, [x, y]) <= ENTRANCE_PICK_FT {
                return Some(Hit::Building {
                    id: sewer_id(l.index, o.at),
                    settlement: l.index,
                    name: None,
                    function: o.look.name(),
                    category: Some("underground"),
                    ward: "underground",
                    district: None,
                    district_id: None,
                    floors: 0,
                    ruin: false,
                    x: o.at[0],
                    y: o.at[1],
                    size_ft: 2.0 * ENTRANCE_PICK_FT,
                });
            }
        }
    }
    for l in &layouts {
        for b in &l.buildings {
            if geom::contains(&b.poly, [x, y]) {
                return Some(building_hit(world, t0, &layouts, l, b));
            }
        }
    }
    // Wall and gate towers.
    for l in &layouts {
        for (k, (at, r, gate)) in crate::interior::towers(l).into_iter().enumerate() {
            if geom::dist(at, [x, y]) <= r {
                let (district_id, district) = district_at(world, t0, &layouts, l, at).unzip();
                return Some(Hit::Building {
                    id: format!("t:{}:{}", l.index, l.tower_id(k)),
                    settlement: l.index,
                    name: None,
                    function: if gate { "Gate tower" } else { "Wall tower" },
                    category: Some("fortification"),
                    ward: "wall",
                    district,
                    district_id,
                    floors: 3,
                    ruin: false,
                    x: at[0],
                    y: at[1],
                    size_ft: 2.0 * r,
                });
            }
        }
    }
    // 0.68: a barn out in the fields.
    if let Some(b) = town::farmyard::at(world, t0, [x, y]) {
        let c = geom::centroid(&b.barn());
        return Some(Hit::Building {
            id: b.id(),
            settlement: town::farmyard::nearest(t0, c),
            name: None,
            function: "Barn",
            category: Some("farm"),
            ward: "farmland",
            district: None,
            district_id: None,
            floors: 1,
            ruin: false,
            x: c[0],
            y: c[1],
            size_ft: 50.0,
        });
    }
    // A wall drawn by hand (or a castle's curtain) is picked on its line.
    for l in layouts.iter().filter(|l| l.site) {
        if l.walls.iter().any(|w| w.windows(2).any(|s| geom::seg_dist([x, y], s[0], s[1]) <= 6.0)) {
            return Some(Hit::Settlement { settlement: l.index, x: l.center[0], y: l.center[1], radius_ft: l.radius });
        }
    }
    for l in &layouts {
        if let Some(qi) = quarter_at(l, [x, y]) {
            return Some(district_hit(l, qi));
        }
    }
    layouts
        .iter()
        .filter(|l| geom::dist(l.center, [x, y]) < l.radius * 1.2)
        .min_by(|a, b| geom::dist(a.center, [x, y]).total_cmp(&geom::dist(b.center, [x, y])))
        .map(|l| Hit::Settlement { settlement: l.index, x: l.center[0], y: l.center[1], radius_ft: l.radius })
}

pub fn query_json(world: &World, t0: &T0, x: f64, y: f64) -> String {
    serde_json::to_string(&query(world, t0, x, y)).expect("serializable")
}

/// Districts whose name contains `q`, then named buildings whose name or function does
/// (case-insensitive), name matches first. Names are matched as they are now (renamed or
/// generated); hidden places are left out unless `include_hidden`. Hits carry the generated
/// names (callers show the renames). With `rect` (world ft x0, y0, x1, y1) only settlements
/// reaching into it are searched and only hits inside it kept; without, every settlement
/// layout is generated on first use.
pub fn search_buildings(world: &World, t0: &T0, q: &str, limit: usize, rect: Option<[f64; 4]>, include_hidden: bool) -> Vec<Hit> {
    let q = q.trim().to_lowercase();
    if q.len() < 2 {
        return Vec::new();
    }
    let edits = &world.file.edits;
    let mut districts = Vec::new();
    let mut by_name = Vec::new();
    let mut by_function = Vec::new();
    let layouts: Vec<Rc<town::Layout>> = match rect {
        Some(r) => town::layouts_near(world, t0, r),
        None => (0..town::layout_count(t0)).filter(|&i| i < t0.settlements.len() + t0.base_pois || !edits.created.get(i - t0.settlements.len() - t0.base_pois).is_some_and(|c| c.removed)).map(|i| town::layout(world, t0, i)).collect(),
    };
    let inside = |x: f64, y: f64| rect.is_none_or(|r| x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]);
    // A place's name as it is now (None if hidden and not wanted).
    let current = |id: &str, generated: Option<&str>| -> Option<Option<String>> {
        if !include_hidden && edits.hidden.contains(id) {
            return None;
        }
        Some(edits.renames.get(id).map(String::as_str).or(generated).map(str::to_lowercase))
    };
    // (Without a rename or a hidden mark on a building, ids aren't looked up: skip building them.)
    let has_b_edits = edits.renames.keys().chain(edits.hidden.iter()).any(|k| k.starts_with("b:"));
    for l in &layouts {
        for qi in 0..l.quarters.len() {
            // (R5 towns: a district emptied by hand has no label.)
            let Some(&at) = l.quarters[qi].label.get(l.quarters[qi].label.len() / 2) else { continue };
            let name = current(&format!("d:{}:{qi}", l.index), Some(&l.quarters[qi].name)).flatten();
            if name.is_some_and(|n| n.contains(&q)) && districts.len() < limit && inside(at[0], at[1]) {
                districts.push(district_hit(l, qi));
            }
        }
        for b in &l.buildings {
            let id = if has_b_edits { format!("b:{}:{}", l.index, b.id) } else { String::new() };
            let renamed = has_b_edits && edits.renames.contains_key(&id);
            if b.func.is_none() && !renamed {
                continue;
            }
            let c = geom::centroid(&b.poly);
            if !inside(c[0], c[1]) {
                continue;
            }
            let name = if has_b_edits { current(&id, b.name.as_deref()) } else { Some(b.name.as_deref().map(str::to_lowercase)) };
            let Some(name) = name else { continue };
            if name.is_some_and(|n| n.contains(&q)) {
                // (Only the first `limit` of the answer are kept: districts, then these.)
                if by_name.len() < limit {
                    by_name.push(building_hit(world, t0, &layouts, l, b));
                }
            } else if b.func.is_some() && b.label().to_lowercase().contains(&q) && by_function.len() < limit {
                by_function.push(building_hit(world, t0, &layouts, l, b));
            }
        }
    }
    districts.extend(by_name);
    districts.extend(by_function);
    districts.truncate(limit);
    districts
}

pub fn districts_json(world: &World, t0: &T0, settlement: usize) -> String {
    if !town::is_settlement(t0, settlement) {
        return "[]".into();
    }
    let l = town::layout(world, t0, settlement);
    let out: Vec<DistrictLabel> = l
        .quarters
        .iter()
        .enumerate()
        .filter(|(_, q)| !q.label.is_empty())
        .map(|(qi, q)| DistrictLabel { id: format!("d:{}:{}", l.index, qi), name: q.name.clone(), kind: q.kind.name(), path: q.label.clone() })
        .chain(town::places::labels(world, t0, &l))
        .collect();
    serde_json::to_string(&out).expect("serializable")
}

pub fn search_json(world: &World, t0: &T0, q: &str, rect: Option<[f64; 4]>) -> String {
    serde_json::to_string(&search_buildings(world, t0, q, 30, rect, false)).expect("serializable")
}

/// Everything named inside a rectangle (world ft): districts, then businesses (buildings
/// with a function), up to `limit`. For "what's here" lists.
pub fn in_view(world: &World, t0: &T0, rect: [f64; 4], limit: usize) -> Vec<Hit> {
    let inside = |p: [f64; 2]| p[0] >= rect[0] && p[0] <= rect[2] && p[1] >= rect[1] && p[1] <= rect[3];
    let (mut districts, mut shops) = (Vec::new(), Vec::new());
    let layouts = town::layouts_near(world, t0, rect);
    for l in &layouts {
        for qi in 0..l.quarters.len() {
            let q = &l.quarters[qi];
            if q.label.get(q.label.len() / 2).is_some_and(|&at| inside(at)) {
                districts.push(district_hit(l, qi));
            }
        }
        for b in &l.buildings {
            if b.func.is_some() && inside(geom::centroid(&b.poly)) && shops.len() < limit {
                shops.push(building_hit(world, t0, &layouts, l, b));
            }
        }
    }
    districts.extend(shops);
    districts
}

pub fn in_view_json(world: &World, t0: &T0, rect: [f64; 4]) -> String {
    // (A metropolis core holds hundreds of businesses; the map pins them all.)
    serde_json::to_string(&in_view(world, t0, rect, 1_500)).expect("serializable")
}

/// The climate at a world position, for the map's weather (`app/src/render/weather`): the biome,
/// the mean temperature (°C) and annual rain (mm) there, the ground's height (ft), the latitude,
/// the way the prevailing wind blows (unit, map axes: +x east, +y south), whether the sea is near
/// and whether a volcano or ash land is. (`null` before T0's climate is made.)
pub fn climate_json(world: &World, t0: &T0, x: f64, y: f64) -> String {
    use crate::t0::biome::Biome;
    use crate::world::Wind;
    let Some(ex) = t0.extra.as_ref() else { return "null".into() };
    let (w, h, cell) = (t0.height.w, t0.height.h, t0.cell_ft);
    let i = ((x / cell).max(0.0) as usize).min(w - 1);
    let j = ((y / cell).max(0.0) as usize).min(h - 1);
    let k = j * w + i;
    let b = t0.sample_biome(x, y, t0.biome_warp(x, y));
    let biome = Biome::from_u8(b[0]);
    let lat = crate::t0::climate::latitude(world, j, h);
    let alat = lat.abs();
    // (Westerlies between about 30° and 60°, easterlies nearer the equator and the poles.)
    let west = match world.params().wind {
        Wind::FromWest => true,
        Wind::FromEast => false,
        Wind::Belts => (30.0..60.0).contains(&alat),
    };
    let sea = world.params().sea_level_ft;
    let coast = (-2i64..=2).any(|dj| (-2i64..=2).any(|di| {
        let (ni, nj) = (i as i64 + di, j as i64 + dj);
        ni >= 0 && nj >= 0 && (ni as usize) < w && (nj as usize) < h && (t0.height.get(ni as usize, nj as usize) as f64) < sea
    })) && (t0.height.get(i, j) as f64) >= sea;
    let near_mi = 6.0 * 5280.0 / cell;
    let volcanic = matches!(biome, Biome::Volcanic | Biome::Ashland) || ex.volcanoes.iter().any(|v| (v.cx - i as f64).hypot(v.cy - j as f64) < near_mi);
    serde_json::json!({
        "biome": biome.name(),
        "temp_c": ex.temp.get(k).copied().unwrap_or(10.0),
        "precip_mm": ex.precip.get(k).copied().unwrap_or(600.0),
        "elevation_ft": crate::core::round(t0.land_at(x, y)),
        "lat": lat,
        "wind": if west { [1.0, 0.0] } else { [-1.0, 0.0] },
        "coast": coast,
        "volcanic": volcanic,
    })
    .to_string()
}
