//! T0: the authoritative continent-scale grids covering the map rectangle.
//!
//! Pipeline: plates → uplift → stream-power erosion (half resolution) → heights in feet +
//! bathymetry → volcanoes → climate → hydrology (lakes, rivers) → biomes → named features.
//! Tiles sample height, water surface, biome and coast distance from here at any level.

pub mod biome;
pub mod climate;
pub mod economy;
pub mod ferries;
pub mod erosion;
pub mod features;
pub mod flood;
pub mod hydro;
pub mod islands;
pub mod islets;
pub mod landform;
pub mod layout_index;
pub mod made;
pub mod names;
pub mod plates;
pub mod pois;
pub mod radii;
pub mod roads;
pub mod sealanes;
pub mod settle;
pub mod sketch;
pub mod volcano;

use crate::World;
use crate::core::grid::Grid;
use crate::lod::rivers::{RiverCurve, RiverNet, river_seed};
use crate::lod::roads::{RoadCurve, RoadNet, road_seed};
use crate::core::noise::{Fbm, fbm, smoothstep};
use features::Overlay;
use volcano::Activity;

const MAGIC: u32 = 0x5430_4736; // "T0G6"
/// Height of the bank at the dry edge of a shore cell above the water (ft).
const SHORE_BANK_FT: f64 = 6.0;
/// At the sea (a water level at most this, ft: the default sea level), the shore bank's floor
/// drops away only under this mask (the far side of a cell with a wet corner).
const SHORE_FLOOR_SEA_FT: f64 = 0.5;
const SHORE_FLOOR_MASK: f64 = 0.05;
/// The eroded land's 99.5th percentile on default maps (model units, unit ruggedness): mapped
/// to 85% of max elevation on every map.
const Z_REF: f64 = 15.6;
/// The plates' uplift at its 95th percentile on default maps (unit ruggedness): what weakly
/// uplifted land, filled as lowland, is measured against.
const UP_REF: f64 = 1.0;
/// Ocean distance encoded in the biome texture saturates here (ft).
pub const COAST_ENCODE_FT: f64 = 250_000.0;

pub struct T0 {
    pub height: Grid<f32>,
    /// Water surface elevation (sea / lake level) or `hydro::DRY`.
    pub water: Grid<f32>,
    /// Distance from land for ocean cells (ft); 0 on land.
    pub coast: Grid<f32>,
    /// primary | secondary << 8 | blend << 16 (see `biome::classify`).
    pub biome: Grid<u32>,
    pub cell_ft: f64,
    /// Terrace weights per cell (`landform`: refined levels step the ground again where it is
    /// above 0); empty when the map has none.
    pub landform: Grid<f32>,
    /// River curves (shared by every zoom level) with a spatial index.
    pub rivers: RiverNet,
    /// Road polylines (grade-profiled) with a spatial index.
    pub roads: RoadNet,
    /// Settlements (their layouts are generated on demand, see `crate::town`).
    pub settlements: Vec<settle::Settlement>,
    /// Points of interest (ruins, towers, roadside inns), same order as their features; then
    /// the sites created by edits (`apply_edits`), from `base_pois` on.
    pub pois: Vec<settle::Poi>,
    /// How many points of interest were generated (created sites follow).
    pub base_pois: usize,
    /// Per created site (index `poi - base_pois`): removed, and what lies beneath a ruin.
    pub created: Vec<CreatedSite>,
    /// The sketch's sites (by point of interest) and their options.
    pub sketched: Vec<(usize, CreatedSite)>,
    /// The settlements created by edits (`made`), by point of interest; removed ones left out.
    pub made: Vec<made::Made>,
    /// The lanes laid by hand outside any town (`made::lanes`), joining the world's roads.
    pub lanes: Vec<made::Lane>,
    /// The sea lanes between ports (`sealanes::lanes`; none with generated roads off).
    pub sea_lanes: Vec<sealanes::SeaLane>,
    /// The ferries over the sea to near islands (`ferries`; none with generated roads off).
    pub ferries: Vec<ferries::SeaFerry>,
    /// The active volcanoes' craters (`volcano::active_craters`): lava lakes on battlemaps and
    /// the far map.
    pub craters: Vec<volcano::Crater>,
    biome_seed: u64,
    /// mips[0] is `height`; each next level is a 2x2 box downsample.
    mips: Vec<Grid<f32>>,
    /// `ground_nodes` kept for one lattice while generating (they depend on `height` and
    /// `water` only, which never change after `from_grids`); empty otherwise.
    ground_cache: std::sync::OnceLock<(f64, std::sync::Arc<(Vec<f64>, i64, i64)>)>,
    /// The world's islets by its cities (`islets::islets`), worked out on first use.
    pub(crate) islets: std::sync::OnceLock<Vec<islets::Islet>>,
    /// (Roadmap 6 R5) Each stretch's index in `roads.roads` by its `rd:` id's number
    /// (`lod::roads::road_keys`), worked out on first use (`gone_roads`).
    road_index: std::sync::OnceLock<crate::core::hash::FastMap<u32, u32>>,
    /// Generation-time products; `None` when loaded from bytes in another worker.
    pub extra: Option<T0Extra>,
}

/// A created site's generation options (see `world::Created`).
#[derive(Clone, Copy, Debug, Default)]
pub struct CreatedSite {
    pub removed: bool,
    /// How far (ft) its layout reaches from its point (`world::Created::reach`).
    pub reach: f64,
    pub under: Option<crate::model::under::UnderKind>,
    /// Its site underground: size, levels, theme.
    pub spec: crate::model::under::SiteSpec,
}

/// A coarse picture of a world (see `T0::preview`).
pub struct Preview {
    pub w: usize,
    pub h: usize,
    pub rgba: Vec<u8>,
    pub conflicts: Vec<sketch::Conflict>,
}

/// What the terrain stages produce (see `T0::shape`).
struct Shaped {
    height: Vec<f64>,
    land: Vec<bool>,
    clim: climate::Climate,
    hydro: hydro::Hydro,
    biome: Vec<u32>,
    volcanoes: Vec<volcano::Volcano>,
    conflicts: Vec<sketch::Conflict>,
    pins: Vec<sketch::Pin>,
    sites: Vec<sketch::Site>,
    /// The drawn rivers' courses (stroke, cells).
    courses: Vec<(usize, Vec<usize>)>,
    /// Terrace weights per cell (`T0::landform`).
    landform: Vec<f32>,
}

pub struct T0Extra {
    pub temp: Vec<f32>,
    pub precip: Vec<f32>,
    pub hydro: hydro::Hydro,
    pub volcanoes: Vec<volcano::Volcano>,
    pub overlay: Overlay,
    pub settlements: Vec<settle::Settlement>,
    pub pois: Vec<settle::Poi>,
    pub crossings: Vec<roads::Crossing>,
    /// What the towns and up earned, and the roads' traffic.
    pub economy: economy::Report,
    pub traffic: Vec<roads::SegTraffic>,
    /// Each isolated realm's routes (`roads::Network::realm_paths`).
    pub realm_paths: Vec<(usize, Vec<[f64; 2]>)>,
    /// Per cell: on a coast, a lake shore or a river (`settle::Ground`; QA's waterside shares).
    pub waterside: Vec<bool>,
}

impl T0 {
    pub fn generate(world: &World) -> T0 {
        Self::generate_with_progress(world, &mut |_, _| {})
    }

    /// The terrain stages on a `w` × `h` grid of `cell` ft (the T0 grid, or a coarse one for
    /// sketch previews): plates and the sketch's land, sea, ranges and massifs → erosion →
    /// heights and the sketch's elevation → volcanoes (drawn and placed) → the sketch's rivers
    /// and lakes → climate → hydrology → biomes and the sketch's paint, and where its pins go.
    fn shape(world: &World, w: usize, h: usize, cell: f64, progress: &mut dyn FnMut(&str, f64)) -> Shaped {
        let p = world.params();
        let sea = p.sea_level_ft;
        let n = w * h;

        progress("plates", 0.0);
        let mut tect = plates::build(world, w, h);
        let mut thr = plates::threshold_for_fraction(&tect.crust, p.land_fraction);
        // Drawn land and sea decide the land mask; drawn ranges and massifs add uplift.
        let raster = sketch::Raster { w, h, cell };
        if let Some(crust) = sketch::land_crust(world, raster, &tect.crust, thr) {
            tect.crust = crust;
            thr = 0.0;
            // Rift valleys follow plate boundaries, which drawn land doesn't: no straight
            // channels through it.
            tect.rift.iter_mut().for_each(|r| *r = 0.0);
        }
        sketch::add_ranges(world, raster, &mut tect.uplift);
        let mut land: Vec<bool> = tect.crust.iter().map(|&c| c > thr).collect();

        // Erosion at half resolution.
        let (ew, eh) = (w.div_ceil(2), h.div_ceil(2));
        let k_cell = crate::core::tile::cell_scale(cell);
        let e_crust = downsample(w, h, &tect.crust);
        let e_land: Vec<bool> = e_crust.iter().map(|&c| c > thr).collect();
        let e_up = downsample(w, h, &tect.uplift);
        let iterations = (20.0 + 50.0 * p.erosion).round() as usize;
        let z = erosion::erode(ew, eh, &e_land, &e_up, iterations, k_cell, world.stream("t0.erosion"), |f| progress("erosion", f));

        // Model units → feet, the same on every map: a default map's highest ranges reach about
        // 85% of max elevation (the eroded land's 99.5th percentile there, for unit ruggedness),
        // so a small map with no plate boundary on it stays hills. Ruggedness shapes the land,
        // not its height.
        let ft_per_unit = 0.85 * p.max_elev_ft / (Z_REF * p.ruggedness.max(0.02));
        // Lowlands fill with sediment (which stream-power alone lacks): blend weakly uplifted
        // land toward a heavily smoothed surface so plains read as plains, ranges stay rugged.
        let mut smooth = z.clone();
        let reach = (crate::core::round(3.0 / k_cell) as usize).max(1);
        for _ in 0..4 {
            smooth = blur_land(ew, eh, &smooth, &e_land, reach);
        }
        // What counts as weakly uplifted, in the uplift's own units (fixed: with fewer of the
        // plates' mountains kept, the land left isn't counted as the ranges).
        let up_ref = UP_REF * p.ruggedness.max(0.02);
        // (`rough`: without the lowlands' fill, for where water would stand without it.)
        let blend = |rough: bool| {
            let z: Vec<f64> = if rough {
                z.clone()
            } else {
                (0..ew * eh)
                    .map(|k| {
                        let rugged = smoothstep(0.12, 0.45, e_up[k] / up_ref);
                        smooth[k] + (z[k] - smooth[k]) * (0.25 + 0.75 * rugged)
                    })
                    .collect()
            };
            Grid::from_vec(ew, eh, z.iter().map(|&v| (v * ft_per_unit) as f32).collect())
        };
        let zg = blend(false);

        progress("terrain", 0.0);
        let dist_land = climate::distance_to(w, h, &land);
        let (s_detail, s_kettle, s_bathy) = (world.stream("t0.detail"), world.stream("t0.kettle"), world.stream("t0.bathy"));
        let cap = 0.9 * p.max_elev_ft;
        // What doesn't depend on the eroded surface (detail and kettle noise, the sea floor), once
        // for both surfaces below: `fine` is a land cell's detail factor, or a sea cell's height.
        let (mut fine, mut hollow) = (vec![0.0f64; n], vec![0.0f64; n]);
        {
            let (mut detail, mut kettle, mut bathy) = (Fbm::new(s_detail, 3, 2.0, 0.5), Fbm::new(s_kettle, 2, 2.0, 0.5), Fbm::new(s_bathy, 4, 2.0, 0.5));
            for j in 0..h {
                let lat = climate::latitude(world, j, h);
                for i in 0..w {
                    let k = j * w + i;
                    let (fi, fj) = (i as f64, j as f64);
                    if land[k] {
                        // (Finer than the eroded grid; as tall as its wavelength allows.)
                        fine[k] = 1.0 + 0.12 * k_cell.min(1.0) * detail.at(fi / 3.0, fj / 3.0);
                        if crate::core::fabs(lat) > 50.0 {
                            hollow[k] = 160.0 * smoothstep(0.85, 0.95, kettle.at(fi * k_cell / 5.0, fj * k_cell / 5.0) + 0.5);
                        }
                    } else {
                        let d_mi = dist_land[k] * cell / 5280.0;
                        let depth = 60.0 + 540.0 * smoothstep(0.0, 50.0, d_mi) + 11_000.0 * smoothstep(40.0, 220.0, d_mi)
                            + 600.0 * bathy.at(fi * k_cell / 10.0, fj * k_cell / 10.0)
                            - 6_500.0 * tect.ridge[k];
                        fine[k] = sea - depth.max(20.0);
                    }
                }
            }
        }
        let heights = |zg: &Grid<f32>| {
            let mut height = vec![0.0f64; n];
            for j in 0..h {
                let lat = climate::latitude(world, j, h);
                for i in 0..w {
                    let k = j * w + i;
                    let (fi, fj) = (i as f64, j as f64);
                    if land[k] {
                        let base = zg.sample_cubic((fi - 0.5) / 2.0, (fj - 0.5) / 2.0).max(0.0);
                        let mut v = base * fine[k];
                        if v > cap {
                            // Soft ceiling: approach max elevation, never exceed it.
                            let room = p.max_elev_ft - cap;
                            v = cap + room * libm::tanh((v - cap) / room);
                        }
                        // Rift valleys subside (rift lakes); glaciated lowlands get kettle hollows.
                        v -= tect.rift[k] * 2_200.0;
                        if crate::core::fabs(lat) > 50.0 {
                            v -= hollow[k];
                        }
                        height[k] = sea + 5.0 + v;
                    } else {
                        height[k] = fine[k];
                    }
                }
            }
            height
        };
        let mut height = heights(&zg);

        // The world holds water where its land (or its sketch) puts it: hollows the lowlands' fill
        // deepened (sills across narrow valleys; between drawn mountains, most of all) are filled
        // to their brims, as basins fill with sediment. Then a sketch's plateaus and basins, which
        // cut outlets for water they would pond.
        let rough = sketch::depths(raster, &land, &heights(&blend(true)));
        sketch::fill(raster, &land, &mut height, &rough);
        if world.file.sketch.strokes.iter().any(|s| s.tool == crate::world::SketchTool::Elevation) {
            let before = sketch::depths(raster, &land, &height);
            sketch::elevate(world, raster, &land, &mut height);
            sketch::breach(raster, &land, &mut height, &before);
        }

        progress("volcanoes", 0.0);
        let volcanoes = volcano::place(world, w, h, cell, &tect.arc, &height);
        volcano::apply(&volcanoes, w, h, cell, sea, p.max_elev_ft, world.stream("t0.volcano.gullies"), &mut height);
        for k in 0..n {
            land[k] = land[k] || height[k] > sea;
        }
        // Land that subsided below sea level (rifts, kettles) and touches the ocean floods:
        // it becomes a gulf or sound instead of dry ground below the waterline.
        let mut queue: Vec<usize> = (0..n).filter(|&k| !land[k]).collect();
        while let Some(k) = queue.pop() {
            for (nb, _) in flood::neighbors(w, h, k) {
                if land[nb] && height[nb] < sea {
                    land[nb] = false;
                    queue.push(nb);
                }
            }
        }

        // Drawn rivers are carved downhill along their lines (and fed at their sources), then
        // drawn lakes on their beds, with their outlets.
        let mut conflicts = Vec::new();
        sketch::check_ranges(world, raster, &land, &mut conflicts);
        let mut lakes = sketch::lakes(world, raster, &land, &mut conflicts);
        let (feed, courses) = sketch::carve_rivers(world, raster, &mut height, &land, &lakes, &mut conflicts);
        sketch::carve_lakes(world, raster, &mut height, &land, &mut lakes, &courses, &mut conflicts);
        // (And, all drawn, no hollow holds water the land itself wouldn't but the drawn lakes and
        // volcanoes' craters: drawn mountains, plateaus and rivers together can still make some.)
        if !world.file.sketch.strokes.is_empty() {
            let mut before = rough;
            for k in (0..n).filter(|&k| lakes.of[k] != sketch::NONE) {
                before[k] = f64::INFINITY;
            }
            for v in &volcanoes {
                let r = (1.3 * v.radius_ft / cell).ceil() as i64;
                for j in (v.cy as i64 - r).max(0)..=(v.cy as i64 + r).min(h as i64 - 1) {
                    for i in (v.cx as i64 - r).max(0)..=(v.cx as i64 + r).min(w as i64 - 1) {
                        before[j as usize * w + i as usize] = f64::INFINITY;
                    }
                }
            }
            sketch::fill(raster, &land, &mut height, &before);
        }

        progress("climate", 0.0);
        let clim = climate::build(world, w, h, cell, &height, &land);
        // Landforms from ruggedness: plateaus and escarpments before the rivers find their way,
        // canyons cut along them after. Drawn lakes, rivers and volcanoes are left alone.
        let drawn_water: Vec<bool> = (0..n).map(|k| lakes.of[k] != sketch::NONE || courses.channel.get(k).copied().unwrap_or(false)).collect();
        // (And the country round them, which their water would leave if it were stepped.)
        let mut keep = drawn_water.clone();
        if drawn_water.iter().any(|&d| d) {
            let d = climate::distance_to(w, h, &drawn_water);
            let reach = 4.0f64.max(3.0 * 5280.0 / cell);
            keep = d.iter().map(|&v| v <= reach).collect();
        }
        for v in &volcanoes {
            let r = (1.3 * v.radius_ft / cell).ceil() as i64;
            for j in (v.cy as i64 - r).max(0)..=(v.cy as i64 + r).min(h as i64 - 1) {
                for i in (v.cx as i64 - r).max(0)..=(v.cx as i64 + r).min(w as i64 - 1) {
                    keep[j as usize * w + i as usize] = true;
                }
            }
        }
        let mut landform = landform::shape(world, w, h, cell, &mut height, &land, &clim, &keep);
        progress("rivers", 0.0);
        let drawn: Vec<(u32, bool, bool)> = lakes.list.iter().map(|l| (l.stroke as u32, l.salt, l.outflow)).collect();
        let hydro = hydro::build(w, h, cell, &mut height, &land, &clim, sea, p.river_density, &feed, hydro::Drawn { of: &lakes.of, lakes: &drawn, courses: &courses.channel });
        landform::incise(world, w, h, cell, &mut height, &land, &clim, &hydro, &keep, &mut landform);

        progress("biomes", 0.0);
        let vents = volcanoes
            .iter()
            .filter(|v| v.activity == Activity::Active)
            .map(|v| (v.cx, v.cy, 1.3 * v.radius_ft / cell))
            .collect();
        let mut biome = biome::classify(world, w, h, cell, &height, &land, &clim, &hydro, &biome::Volcanic { vents });
        sketch::paint_biomes(world, raster, &land, &hydro.lake_of, &mut biome);
        let pins = sketch::pins(world, raster, &land, &mut conflicts);
        let sites = sketch::sites(world, raster, &land, &hydro.lake_of, &mut conflicts);
        let courses = courses.strokes.iter().copied().zip(courses.cells).collect();
        Shaped { height, land, clim, hydro, biome, volcanoes, conflicts, pins, sites, courses, landform }
    }

    pub fn generate_with_progress(world: &World, progress: &mut dyn FnMut(&str, f64)) -> T0 {
        let g = &world.geom;
        let (w, h, cell) = (g.t0_w, g.t0_h, g.t0_cell_ft);
        let n = w * h;
        let Shaped { height, land, clim, hydro, biome, volcanoes, mut conflicts, pins, sites, courses, mut landform } = Self::shape(world, w, h, cell, progress);
        let dist_land = climate::distance_to(w, h, &land);
        let coast: Vec<f32> = (0..n).map(|k| if land[k] { 0.0 } else { (dist_land[k] * cell) as f32 }).collect();

        let mut rivers = build_river_net(world, w, cell, &height, &land, &hydro);
        let hgrid = Grid::from_vec(w, h, height.iter().map(|&v| v as f32).collect());
        let base = Self::from_grids(hgrid, Grid::from_vec(w, h, hydro.water.clone()), Grid::from_vec(w, h, coast.clone()), Grid::from_vec(w, h, biome.clone()), cell, world.stream("t0.biome.warp"), RiverNet::default(), RoadNet::new(Vec::new(), (w - 1) as f64 * cell, (h - 1) as f64 * cell, cell));
        let lattice = world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1));
        // The ground's lattice nodes, computed once for every sampler and grid below.
        let _ = base.ground_cache.set((lattice, std::sync::Arc::new(base.ground_nodes_uncached(lattice))));
        let ground = base.ground_sampler(lattice);
        let plan = {
            // Levels that agree with the ground the terrain is built on (before anything is
            // placed against the curves, whose meanders follow the levels).
            let lattice = world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1));
            // Standing water: the lookup gives a level near any wet cell; it is water only
            // where that level is above the ground.
            rivers.settle_levels(&ground, &|x, y| base.sample_lake(x, y).0 as f64 > ground(x, y), cell);
            rivers.settle(&ground, cell);
            rivers.settled_on = Some(lattice);
            // The ground roads are planned on: that ground, in the river valleys, every half cell.
            let s = roads::Plan::SCALE;
            let (pw, ph) = (((w - 1) as f64 * s) as usize + 1, ((h - 1) as f64 * s) as usize + 1);
            let mut z = base.ground_grid(lattice, pw, ph, &|i| i as f64 * cell / s);
            rivers.valley_grid(&mut z, pw, [0.0, 0.0], cell / s);
            Grid::from_vec(pw, ph, z)
        };
        let plan = roads::Plan { grid: plan, cw: w, ch: h };
        progress("settlements", 0.0);
        // Staged, so later tiers grow on the roads the earlier ones made: cities, then king's
        // roads between them; towns (favouring those roads and their junctions), then roads;
        // villages (favouring any road).
        let sinp = settle::Inputs { world, w, h, cell_ft: cell, height: &height, land: &land, biome: &biome, hydro: &hydro, pins: &pins, ground: Default::default() };
        // The ground roads are planned on, at any point (the plan's grid every half cell is
        // too coarse for switchbacks to see a narrow valley).
        let planned = |x: f64, y: f64| rivers.valley(ground(x, y), x, y);
        let drawn = roads::drawn(world, w, h, cell);
        let rinp = roads::Inputs { world, drawn, pre: Default::default(), plan: &plan, ground: &planned, w, h, cell_ft: cell, height: &height, land: &land, biome: &biome, hydro: &hydro, rivers: &rivers, routes: Default::default(), fixed: Default::default(), masses: Default::default() };
        use settle::Tier as T;
        let mut settlements = settle::place(&sinp, Vec::new(), &[T::Metropolis, T::City], None, &mut conflicts);
        // Isolated realms, well off the king's roads between the cities (which no realm changes:
        // they leave realms out), before the towns (nothing grows up beside them).
        let kings = world.file.params.generated_roads.then(|| roads::preview(&rinp, &settlements, &[roads::RoadClass::KingsRoad]));
        let economy;
        // Where the world's own roads run (no added settlement's), for the caves' pull towards people.
        let mut own_roads: Vec<u8> = Vec::new();
        if let Some(usage) = kings {
            let cities = settlements;
            // (A realm the roads between the towns pass too close to is given up and another site
            // found for it, twice at most; then the world has none.)
            let (mut banned, mut tries): (Vec<usize>, usize) = (Vec::new(), 0);
            let (towns, usage, found) = loop {
                let mut found = Vec::new();
                let mut towns = if tries < 3 { settle::place_realms(&sinp, cities.clone(), Some(&usage), &banned) } else { cities.clone() };
                towns = settle::place(&sinp, towns, &[T::Town], Some(&usage), &mut found);
                let preview = roads::preview(&rinp, &towns, &[roads::RoadClass::KingsRoad, roads::RoadClass::Road]);
                let crowded = settle::realm_crowded(&towns, &preview, w, cell);
                if crowded.is_empty() {
                    break (towns, preview, found);
                }
                banned.extend(crowded);
                tries += 1;
            };
            conflicts.extend(found);
            settlements = towns;
            // What the towns and up earn, trading along those roads, sets their tiers.
            economy = economy::run(&sinp, &mut settlements, Some(&usage.paths));
            // Villages by the world's own roads: towns added beside them (`Pin::added`) draw none
            // from far off to theirs (the villages are a fixed number). Routed again without them
            // (the routes before their first link reused), the memo kept for the network's own.
            let added = |s: &settle::Settlement| s.pin.is_some_and(|st| pins.iter().any(|p| p.stroke == st as usize && p.added));
            let own = settlements.iter().any(added).then(|| {
                let kept = rinp.routes.borrow().clone();
                let own: Vec<settle::Settlement> = settlements.iter().filter(|s| !added(s)).cloned().collect();
                let own = roads::preview(&rinp, &own, &[roads::RoadClass::KingsRoad, roads::RoadClass::Road]);
                *rinp.routes.borrow_mut() = kept;
                own
            });
            own_roads = own.as_ref().unwrap_or(&usage).usage.clone();
            settlements = settle::place(&sinp, settlements, &[T::Village], Some(own.as_ref().unwrap_or(&usage)), &mut conflicts);
        } else {
            // Placed without regard to roads (and sized without trade), so drawing one never moves
            // or resizes a settlement.
            settlements = settle::place_realms(&sinp, settlements, None, &[]);
            settlements = settle::place(&sinp, settlements, &[T::Town], None, &mut conflicts);
            economy = economy::run(&sinp, &mut settlements, None);
            settlements = settle::place(&sinp, settlements, &[T::Village], None, &mut conflicts);
        }
        // (A capital pinned where none could be placed leaves the first metropolis the capital.)
        if !settlements.iter().any(|s| s.capital)
            && let Some(s) = settlements.iter_mut().find(|s| s.tier == T::Metropolis)
        {
            s.capital = true;
        }
        // Waterside settlements stand on their water, not at the centre of their map cell.
        // Water where its level is above the ground the terrain draws (T0::ground_at): base's
        // (the same height and water grids; their coast and biome aren't asked).
        let ground_t0 = &base;
        let ground_wet = ground_t0.ground_sampler(lattice);
        let wet = |x: f64, y: f64| {
            let level = ground_t0.sample_water(x, y);
            level > hydro::DRY && level as f64 > ground_wet(x, y)
        };
        let nearest_river = |x: f64, y: f64| {
            let mut best: Option<(f64, [f64; 2], f64)> = None;
            for (ri, k) in rivers.segments_near(x - 1.5 * cell, y - 1.5 * cell, x + 1.5 * cell, y + 1.5 * cell, 0.0) {
                let r = &rivers.rivers[ri as usize];
                for j in 0..=24 {
                    let c = r.eval(k as usize, j as f64 / 24.0, 20.0, cell);
                    let d = crate::core::sqrt((c.p[0] - x) * (c.p[0] - x) + (c.p[1] - y) * (c.p[1] - y));
                    if d < 1.5 * cell && best.is_none_or(|b| d < b.0) {
                        best = Some((d, c.p, 0.5 * c.w));
                    }
                }
            }
            best.map(|(_, p, hw)| (p, hw))
        };
        // (R6 P8: not a pin's that says to stay where it stands.)
        let stays = |s: &settle::Settlement| s.pin.is_some_and(|st| pins.iter().any(|p| p.stroke == st as usize && !p.on_water));
        settle::snap_to_water(&mut settlements, cell, &wet, &nearest_river, &stays);
        let vents_at: Vec<(f64, f64, f64)> = volcanoes.iter().map(|v| (v.cx, v.cy, v.radius_ft)).collect();
        let mut pois = pois::place_pois(&sinp, &settlements, &vents_at, &own_roads);
        // Caves behind waterfalls (`lod::rivers::Fall::cave`): at the face's foot, where the fall
        // put them (not moved off the river like the rest).
        let s_fall = world.stream("t0.fall.cave");
        for f in rivers.falls.iter() {
            if let Some(c) = f.cave {
                pois.push(settle::Poi { kind: settle::PoiKind::Cave, x: c[0], y: c[1], seed: crate::core::rng::hash2(s_fall, f.river as i64, f.seg as i64), stroke: None, fall: Some((f.river, f.seg)) });
            }
        }
        // The sketch's sites (after the generated ones, so drawing one moves none of them), seeded
        // by where they were drawn.
        let s_site = world.stream("t0.sketch.site");
        let sketched_from = pois.len();
        for s in &sites {
            let seed = crate::core::rng::hash2(s_site, (s.x / 10.0) as i64, (s.y / 10.0) as i64);
            pois.push(settle::Poi { kind: s.kind, x: s.x, y: s.y, seed, stroke: Some(s.stroke as u32), fall: None });
        }
        // Towns sit beside rivers, not in them (the fine channel meanders through T0 cells).
        let clear = crate::lod::rivers::ClearCache::default();
        for s in &mut settlements {
            // Villages sit on the bank (fishing villages work the water); towns stand back.
            let margin = if s.tier == settle::Tier::Village { 40.0 } else { 300.0 };
            (s.x, s.y) = crate::lod::rivers::clear_of_rivers_with(&rivers, s.x, s.y, margin, cell, &clear);
        }
        for p in pois.iter_mut() {
            if p.fall.is_none() {
                (p.x, p.y) = crate::lod::rivers::clear_of_rivers_with(&rivers, p.x, p.y, 150.0, cell, &clear);
            }
        }
        progress("roads", 0.0);
        let mut network = roads::build(&rinp, &settlements, &economy.traffic);
        conflicts.extend(rinp.pre().conflicts.iter().cloned());
        // Roads keep out of the belts the rivers meander in, crossing each one once.
        let belts = crate::lod::roads::BeltCache::default();
        let seeds: Vec<u64> = network.roads.iter().map(|r| road_seed(world.seed, &r.pts)).collect();
        for (i, r) in network.roads.iter_mut().enumerate() {
            let curve = RoadCurve::new(r.class, r.pts.clone(), r.z.clone(), r.wander.clone(), seeds[i]);
            if let Some((pts, z, wander)) = crate::lod::roads::unweave(&curve, &rivers, cell, &|x, y| wet(x, y), &belts) {
                (r.pts, r.z, r.wander) = (pts, z, wander);
            }
            roads::tidy(r);
            // Corners left by pushing runs out of meander belts turn on arcs too (the profile
            // is fitted again below).
            let z = roads::round_corners(&r.pts, &r.z, 0.06 * cell, 0.05 * cell).1;
            (r.pts, r.wander) = roads::round_corners(&r.pts, &r.wander, 0.06 * cell, 0.05 * cell);
            r.z = z;
            roads::sweep_turns(r, cell, &|x, y| !wet(x, y), &|line| crate::lod::roads::belt_crossings(line, &rivers, cell, &belts));
            roads::ease_turns(r, cell, &|x, y| !wet(x, y));
            // (A track still running into a lake between the cells it was routed on keeps to the
            // shore, its turns eased again.)
            if r.class == roads::RoadClass::Track {
                let mut moved = false;
                for _ in 0..8 {
                    if !roads::keep_dry(r, &|x, y| !wet(x, y)) {
                        break;
                    }
                    moved = true;
                }
                if moved {
                    roads::ease_turns(r, cell, &|x, y| !wet(x, y));
                }
            }
            // The bends are in the points (`roads::follow_terrain`): no wander on top, which
            // would ignore the rivers and the profile (and, where two roads were joined into one,
            // swing at full strength round the joint).
            r.wander.iter_mut().for_each(|w| *w = 0.0);
        }
        // Each settlement's reason, checked where it now stands and against the roads as built.
        {
            let crossings: Vec<[f64; 2]> = network.crossings.iter().map(|c| [c.x, c.y]).collect();
            let roads: Vec<(roads::RoadClass, &[[f64; 2]])> = network.roads.iter().map(|r| (r.class, &r.pts[..])).collect();
            settle::verify(&sinp, &mut settlements, &settle::Placed { wet: &wet, ground: &planned, crossings: &crossings, roads: &roads });
        }
        let waterside = sinp.ground.get().map(|g| g.waterside()).unwrap_or_default();
        let (map_w, map_h) = ((w - 1) as f64 * cell, (h - 1) as f64 * cell);
        let road_net = RoadNet::new(
            network
                .roads
                .iter()
                .enumerate()
                .map(|(i, r)| RoadCurve::new(r.class, r.pts.clone(), r.z.clone(), r.wander.clone(), seeds[i]).drawn(r.stroke))
                .collect(),
            map_w,
            map_h,
            cell,
        );
        // Roadside inns stand on the road as drawn (the curve wanders off its control points),
        // before the sketch's sites.
        let drawn: Vec<settle::Poi> = pois.split_off(sketched_from);
        // No waterfall in a town's pad (its ground is eased flat) or where a road crosses the
        // river (a bridge or a ford over the lip or the pool): those rivers run on down their
        // steps as rapids, and their caves go with them (the last of the generated sites here).
        // Nor a shelf behind a fall (and the cave there) whose bank would stand in a lake or the
        // sea below it, nor a cave whose shelf's bank the river's own bends (as the finest level
        // draws them) shut in on an island or a spit, or another river joining in the gorge.
        {
            let fine = world.geom.spacing_ft(world.geom.max_level);
            let blocked: Vec<(u32, u32)> = rivers.falls.iter().filter(|f| fall_blocked(f, &settlements, &road_net)).map(|f| (f.river, f.seg)).collect();
            let drowned: Vec<(u32, u32)> = rivers
                .falls
                .iter()
                .filter(|f| {
                    // (Lake or sea at the pool's height or over it: the ground there is cut below the T0's.)
                    let drowns = |x: f64, y: f64| wet(x, y) || ground_t0.sample_water(x, y) as f64 > f.bottom as f64 - 1.0;
                    !blocked.contains(&(f.river, f.seg))
                        && f.bank.is_some_and(|c| [[0.0, 0.0], [6.0, 0.0], [-6.0, 0.0], [0.0, 6.0], [0.0, -6.0]].iter().any(|o| drowns(c[0] + o[0], c[1] + o[1])) || f.cave.is_some() && (cave_pinched(&rivers, c, fine, cell) || rivers.shelf_cut_off(f, cell)))
                })
                .map(|f| (f.river, f.seg))
                .collect();
            if !blocked.is_empty() || !drowned.is_empty() {
                rivers.drop_falls(&blocked);
                rivers.drop_caves(&drowned);
                pois.retain(|p| p.fall.is_none_or(|k| !blocked.contains(&k) && !drowned.contains(&k)));
            }
        }
        for ws in &network.waystations {
            let mut ws = ws.clone();
            (ws.x, ws.y) = road_net.nearest_point(ws.x, ws.y, 1.5 * cell).unwrap_or((ws.x, ws.y));
            pois.push(ws);
        }
        pois.extend(drawn);

        progress("names", 0.0);
        let mut overlay = features::extract(&features::Inputs {
            world,
            w,
            h,
            cell_ft: cell,
            height: &height,
            land: &land,
            biome: &biome,
            clim: &clim,
            hydro: &hydro,
            volcanoes: &volcanoes,
            settlements: &settlements,
            pois: &pois,
            courses: &courses,
            roads: &network.roads,
            falls: &rivers.falls,
        });
        conflicts.append(&mut overlay.conflicts);
        overlay.conflicts = conflicts;
        progress("done", 1.0);

        let mut t0 = Self::from_grids(
            Grid::from_vec(w, h, height.iter().map(|&v| v as f32).collect()),
            Grid::from_vec(w, h, hydro.water.clone()),
            Grid::from_vec(w, h, coast),
            Grid::from_vec(w, h, biome),
            cell,
            world.stream("t0.biome.warp"),
            rivers,
            road_net,
        );
        if landform.iter().any(|&m| m > 0.0) {
            // (Roads keep to the T0 ramps where they climb a step: no cliff within a mile or two.)
            let lines: Vec<&[[f64; 2]]> = t0.roads.roads.iter().map(|r| r.pts.as_slice()).collect();
            landform::clear_lines(w, h, cell, &lines, &mut landform);
            t0.landform = Grid::from_vec(w, h, landform);
        }
        // Its ground nodes are base's (the same height and water grids).
        if let Some(c) = base.ground_cache.get() {
            let _ = t0.ground_cache.set(c.clone());
        }
        // Road beds follow the ground the terrain actually builds along them (road corridors
        // keep refinement detail off it), so they cut and fill a few feet, not trenches.
        let lattice = world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1));
        let curves: Vec<RoadCurve> = {
            let ground = t0.ground_sampler(lattice);
            let crossings = crate::lod::rivers::CrossingCache::default();
            let rs = &t0.roads.roads;
            // Where roads meet or cross, a point on each (their beds meet at one level there).
            let mut pts: Vec<Vec<[f64; 2]>> = rs.iter().map(|r| r.pts.clone()).collect();
            let mut wander: Vec<Vec<f32>> = rs.iter().map(|r| r.wander.clone()).collect();
            let meets = roads::meeting_points(&mut pts, &mut wander);
            let class: Vec<roads::RoadClass> = rs.iter().map(|r| r.class).collect();
            // In the river valleys the terrain carves (a road along a valley side runs on it, not
            // on a dike above it), and over every river it crosses: clear of the water by a
            // bridge's clearance at both ends of the crossing (the profile ramps up to it).
            let terrain: Vec<Vec<f64>> = pts.iter().map(|q| q.iter().map(|p| t0.rivers.valley(ground(p[0], p[1]), p[0], p[1])).collect()).collect();
            let floor: Vec<Vec<f64>> = pts
                .iter()
                .zip(&class)
                .map(|(q, &c)| {
                    let mut floor = vec![f64::MIN; q.len()];
                    for k in 0..q.len().saturating_sub(1) {
                        // (A ford wades through and a ferry lands at the water: no clearance.)
                        if let Some((z, w)) = t0.rivers.crossing_level(q[k], q[k + 1], 0.5 * c.width_ft() + 2.0, cell, &crossings)
                            && roads::crossing_kind(c, w) == roads::CrossingKind::Bridge
                        {
                            let deck = z + crate::model::consts::DECK_CLEARANCE_FT as f64;
                            floor[k] = floor[k].max(deck);
                            floor[k + 1] = floor[k + 1].max(deck);
                        }
                    }
                    floor
                })
                .collect();
            let z = roads::level_profiles(&pts, &class, &terrain, &floor, &meets);
            rs.iter().zip(pts).zip(z).zip(wander).map(|(((r, p), z), w)| RoadCurve::new(r.class, p, z, w, r.seed).drawn(r.stroke)).collect()
        };
        t0.roads = RoadNet::new(curves, map_w, map_h, cell);
        t0.ground_cache = Default::default();
        t0.road_index = Default::default();
        for (s, &c) in settlements.iter_mut().zip(&overlay.settlement_cultures) {
            s.culture = c;
        }
        let mut lanes = sealanes::lanes(&economy.sea_links, &settlements, &land, w, h, cell);
        sealanes::clip_ports(&mut lanes, &|x, y| t0.sample_water(x, y) as f64 > t0.ground_at(x, y, lattice));
        t0.sea_lanes = lanes;
        t0.ferries = network.ferries.clone();
        t0.craters = volcano::active_craters(&volcanoes, cell);
        t0.settlements = settlements.clone();
        t0.base_pois = pois.len();
        t0.pois = pois.clone();
        t0.sketch_sites(world);
        // (Islets follow the settlements and roads, final only now.)
        t0.islets = Default::default();
        t0.extra = Some(T0Extra { temp: clim.temp, precip: clim.precip, hydro, volcanoes, overlay, settlements, pois, crossings: network.crossings, economy, traffic: network.traffic, realm_paths: network.realm_paths, waterside });
        t0
    }

    #[allow(clippy::too_many_arguments)]
    fn from_grids(height: Grid<f32>, water: Grid<f32>, coast: Grid<f32>, biome: Grid<u32>, cell_ft: f64, biome_seed: u64, rivers: RiverNet, roads: RoadNet) -> T0 {
        let mut mips = vec![height.clone()];
        while mips.last().is_some_and(|m| m.w > 4 && m.h > 4) {
            let next = mips.last().unwrap().downsample();
            mips.push(next);
        }
        let mut t0 = T0 { height, water, coast, biome, cell_ft, landform: Grid::from_vec(0, 0, Vec::new()), rivers: RiverNet::default(), roads, settlements: Vec::new(), pois: Vec::new(), base_pois: 0, created: Vec::new(), sketched: Vec::new(), made: Vec::new(), lanes: Vec::new(), sea_lanes: Vec::new(), ferries: Vec::new(), craters: Vec::new(), biome_seed, mips, ground_cache: Default::default(), islets: Default::default(), road_index: Default::default(), extra: None };
        // Water surfaces follow the ground the terrain is built on along each curve
        // (generated and loaded alike). That ground's lattice is the coarsest spacing
        // (2.5 · 2^n ft) at least a T0 cell.
        let mut lattice = 2.5;
        while lattice < cell_ft {
            lattice *= 2.0;
        }
        let mut rivers = rivers;
        // (Generating, they were settled on this ground already: the same grids, lattice.)
        if rivers.settled_on != Some(lattice) {
            rivers.settle(&t0.ground_sampler(lattice), cell_ft);
            rivers.settled_on = Some(lattice);
        }
        t0.rivers = rivers;
        t0
    }

    fn with_sea_lanes(mut self, sea_lanes: Vec<sealanes::SeaLane>, ferries: Vec<ferries::SeaFerry>) -> T0 {
        self.sea_lanes = sea_lanes;
        self.ferries = ferries;
        self
    }

    fn with_craters(mut self, craters: Vec<volcano::Crater>) -> T0 {
        self.craters = craters;
        self
    }

    fn with_landform(mut self, landform: Grid<f32>) -> T0 {
        self.landform = landform;
        self
    }

    /// The terrace weight at (x, y) ft (bilinear; 0 where the map has none).
    #[inline]
    pub fn landform_at(&self, x_ft: f64, y_ft: f64) -> f64 {
        if self.landform.data.is_empty() { 0.0 } else { bilinear(&self.landform, x_ft / self.cell_ft, y_ft / self.cell_ft) }
    }

    fn with_settlements(mut self, settlements: Vec<settle::Settlement>, pois: Vec<settle::Poi>) -> T0 {
        self.settlements = settlements;
        self.base_pois = pois.len();
        self.pois = pois;
        self
    }

    /// Put the world file's created sites after the generated points of interest (replacing
    /// any put there before). Their seeds come from their ids, so a site is the same whenever
    /// and wherever it is applied.
    pub fn apply_edits(&mut self, world: &World) {
        self.pois.truncate(self.base_pois);
        self.created.clear();
        self.sketch_sites(world);
        // (A settlement's track is kept while it stands where it was routed from.)
        let was = std::mem::take(&mut self.made);
        for (k, c) in world.file.edits.created.iter().enumerate() {
            let kind = settle::PoiKind::parse(&c.kind);
            let under = c.under.as_deref().and_then(crate::model::under::UnderKind::parse);
            let spec = crate::model::under::SiteSpec {
                size: c.size.as_deref().and_then(crate::model::under::SiteSize::parse),
                levels: c.levels,
                theme: c.theme.as_deref().and_then(crate::model::under::theme).map(|i| i as u8),
            };
            let seed = crate::core::hash::fnv64(c.id.as_bytes()) ^ world.seed;
            let mut reach = c.reach();
            if kind == settle::PoiKind::Settlement && !c.removed {
                let s = made::settlement(world, self, c, seed);
                reach = crate::t0::radii::reach(&s);
                let kept = was.iter().find(|m| m.s.seed == s.seed && m.s.x == s.x && m.s.y == s.y && m.s.tier == s.tier && m.s.population == s.population);
                let (track, z) = match kept {
                    Some(m) => (m.track.clone(), m.z.clone()),
                    None => made::track(world, self, &s),
                };
                self.made.push(made::Made { poi: self.base_pois + k, class: made::link_class(s.tier), s, track, z });
            }
            self.pois.push(settle::Poi { kind, x: c.x, y: c.y, seed, stroke: None, fall: None });
            self.created.push(CreatedSite { removed: c.removed, reach, under, spec });
        }
        self.lanes = if world.file.edits.streets.is_empty() { Vec::new() } else { made::lanes(world, self) };
    }

    /// The options of the sketch's sites (what lies beneath a ruin or an entrance), from the
    /// world file's strokes.
    fn sketch_sites(&mut self, world: &World) {
        self.sketched = (0..self.base_pois)
            .filter_map(|i| {
                let s = world.file.sketch.strokes.get(self.pois[i].stroke? as usize)?;
                Some((i, CreatedSite { removed: false, reach: crate::model::consts::SITE_REACH_FT, under: s.under.as_deref().and_then(crate::model::under::UnderKind::parse), spec: Default::default() }))
            })
            .collect();
    }

    /// (Roadmap 6 R5) The stretch an `rd:` id names (its index in `roads.roads`).
    pub fn road_index(&self, id: &str) -> Option<usize> {
        let index = self.road_index.get_or_init(|| crate::lod::roads::road_keys(&self.roads).into_iter().enumerate().map(|(i, k)| (k, i as u32)).collect());
        crate::lod::roads::parse_id(id).and_then(|k| index.get(&k)).map(|&i| i as usize)
    }

    /// (Roadmap 6 R5) The stretches removed by hand (`Edits.removed_roads`: indices in
    /// `roads.roads`), or None when none is (ids that no longer name one are passed over).
    pub fn gone_roads(&self, world: &World) -> Option<crate::core::hash::FastSet<u32>> {
        let ids = &world.file.edits.removed_roads;
        if ids.is_empty() {
            return None;
        }
        Some(ids.iter().filter_map(|id| self.road_index(id)).map(|i| i as u32).collect())
    }

    /// How cold the ground is at a world position (`under::cold_of` of its nearest cell).
    #[inline]
    pub fn cold_at(&self, world: &World, x_ft: f64, y_ft: f64) -> crate::model::under::Cold {
        let (w, h) = (self.height.w, self.height.h);
        let (i, j) = (((x_ft / self.cell_ft).round().max(0.0) as usize).min(w - 1), ((y_ft / self.cell_ft).round().max(0.0) as usize).min(h - 1));
        crate::model::under::cold_of(self.biome.get(i, j), self.height.get(i, j), world.params().sea_level_ft)
    }

    /// The coldness at a wild site's point (layout `layout`: the points of interest follow the settlements); No for a town.
    pub fn cold_of_layout(&self, world: &World, layout: usize) -> crate::model::under::Cold {
        layout.checked_sub(self.settlements.len()).and_then(|p| self.pois.get(p)).map_or(Default::default(), |p| self.cold_at(world, p.x, p.y))
    }

    /// The waterfall point of interest `poi` is the hidden cave behind, if it is one (secret:
    /// shown to the DM, hidden from players until found).
    pub fn fall_of_poi(&self, poi: usize) -> Option<&crate::lod::rivers::Fall> {
        let (r, k) = self.pois.get(poi)?.fall?;
        self.rivers.falls.iter().find(|f| f.river == r && f.seg == k && f.cave.is_some())
    }

    /// The created-site options for point of interest `poi`, if it is a created one or the
    /// sketch's.
    pub fn created_site(&self, poi: usize) -> Option<CreatedSite> {
        match poi.checked_sub(self.base_pois) {
            Some(k) => self.created.get(k).copied(),
            None => self.sketched.iter().find(|s| s.0 == poi).map(|s| s.1),
        }
    }

    /// Height (ft) at a world position, prefiltered for sample spacing `spacing_ft`.
    #[inline]
    pub fn sample(&self, x_ft: f64, y_ft: f64, spacing_ft: f64) -> f64 {
        let mut m = 0;
        while m + 1 < self.mips.len() && self.cell_ft * (1u64 << (m + 1)) as f64 <= spacing_ft {
            m += 1;
        }
        let scale = (1u64 << m) as f64;
        let cell = self.cell_ft * scale;
        // Box-filtered mip samples sit at the center of the texels they average.
        let off = (scale - 1.0) * 0.5 * self.cell_ft;
        self.mips[m].sample_cubic((x_ft - off) / cell, (y_ft - off) / cell)
    }

    /// Water surface (ft) at a world position: the wet corners' level where the bilinear
    /// wet/dry mask is at least one half (a smooth contour, not the cell edges), else
    /// `hydro::DRY`. The land side of that contour gets a bank, so the
    /// shoreline sits on it even where the ground is flat (`shore_bank`).
    #[inline]
    pub fn sample_water(&self, x_ft: f64, y_ft: f64) -> f32 {
        let (level, mask) = self.sample_lake(x_ft, y_ft);
        if mask >= 0.5 { level } else { hydro::DRY }
    }



    /// (level over the wet corners or `DRY`, bilinear wet fraction 0..1).
    #[inline]
    pub fn sample_lake(&self, x_ft: f64, y_ft: f64) -> (f32, f64) {
        lake_at(&self.water, self.cell_ft, self.biome_seed, x_ft, y_ft)
    }

    /// Smooth ground height (ft) as the terrain builds it without refinement detail (which
    /// settlement pads and road corridors remove): the banked T0 samples of the last coarse
    /// level (lattice spacing `lattice_ft`), interpolated Catmull-Rom as refinement does, and
    /// banked again at the point.
    #[inline]
    pub fn ground_at(&self, x_ft: f64, y_ft: f64, lattice_ft: f64) -> f64 {
        self.ground_with(x_ft, y_ft, lattice_ft, true, &mut |i, j| self.ground_node(i, j, lattice_ft))
    }

    /// `ground_at` over the whole map with its lattice nodes computed once (for callers that
    /// ask many thousands of times).
    pub fn ground_sampler(&self, lattice_ft: f64) -> impl Fn(f64, f64) -> f64 + '_ {
        let cached = self.ground_nodes(lattice_ft);
        let (nw, nh) = (cached.1, cached.2);
        let stride = (nw + 1) as usize;
        move |x, y| {
            self.ground_with_nodes(x, y, lattice_ft, true, |i, j| {
                if i >= -1 && j >= -1 && i < nw && j < nh { cached.0[(j + 1) as usize * stride + (i + 1) as usize] } else { self.ground_node(i, j, lattice_ft) }
            })
        }
    }

    /// The lattice nodes `ground_sampler` caches (row-major from node (-1, -1), `nw + 1` a
    /// row), and the node counts (nw, nh) past which it computes them as asked.
    fn ground_nodes(&self, lattice_ft: f64) -> std::sync::Arc<(Vec<f64>, i64, i64)> {
        match self.ground_cache.get() {
            Some((l, nodes)) if *l == lattice_ft => nodes.clone(),
            _ => std::sync::Arc::new(self.ground_nodes_uncached(lattice_ft)),
        }
    }

    fn ground_nodes_uncached(&self, lattice_ft: f64) -> (Vec<f64>, i64, i64) {
        let (nw, nh) = ((self.height.w as f64 * self.cell_ft / lattice_ft) as i64 + 4, (self.height.h as f64 * self.cell_ft / lattice_ft) as i64 + 4);
        let nodes: Vec<f64> = (-1..nh).flat_map(|j| (-1..nw).map(move |i| (i, j))).map(|(i, j)| self.ground_node(i, j, lattice_ft)).collect();
        (nodes, nw, nh)
    }

    /// `ground_sampler` over a `w` × `h` grid whose point (i, j) is at (`pos(i)`, `pos(j)`) ft,
    /// row-major: the same values (the same sums in the same order), with each column's and
    /// row's interpolation weights worked out once instead of per point.
    pub fn ground_grid(&self, lattice_ft: f64, w: usize, h: usize, pos: &dyn Fn(usize) -> f64) -> Vec<f32> {
        let cached = self.ground_nodes(lattice_ft);
        let (nodes, nw, nh) = (&cached.0, cached.1, cached.2);
        let stride = (nw + 1) as usize;
        let node = |i: i64, j: i64| if i >= -1 && j >= -1 && i < nw && j < nh { nodes[(j + 1) as usize * stride + (i + 1) as usize] } else { self.ground_node(i, j, lattice_ft) };
        let axis = |n: usize| -> Vec<(f64, i64, [f64; 4])> {
            (0..n)
                .map(|i| {
                    let x = pos(i);
                    let u = x / lattice_ft;
                    let i0 = crate::core::floor(u);
                    (x, i0 as i64, catmull_rom(u - i0))
                })
                .collect()
        };
        let (cols, rows) = (axis(w), axis(h));
        let mut out = Vec::with_capacity(w * h);
        for &(y, j0, wv) in &rows {
            for &(x, i0, wu) in &cols {
                let mut g = 0.0;
                if i0 >= 0 && j0 >= 0 && i0 + 2 < nw && j0 + 2 < nh {
                    // All 16 nodes cached: straight from the rows (the same sum, in the same order).
                    let base = j0 as usize * stride + i0 as usize;
                    for (b, wy) in wv.iter().enumerate() {
                        let row = &nodes[base + b * stride..base + b * stride + 4];
                        for (a, wx) in wu.iter().enumerate() {
                            g += wx * wy * row[a];
                        }
                    }
                } else {
                    for (b, wy) in wv.iter().enumerate() {
                        for (a, wx) in wu.iter().enumerate() {
                            g += wx * wy * node(i0 + a as i64 - 1, j0 + b as i64 - 1);
                        }
                    }
                }
                let (lw, m) = self.sample_lake(x, y);
                out.push(Self::shore_bank(g, lw, m) as f32);
            }
        }
        out
    }

    /// Banked T0 sample at lattice node (i, j) of `ground_at`'s lattice.
    #[inline]
    pub fn ground_node(&self, i: i64, j: i64, lattice_ft: f64) -> f64 {
        let (px, py) = (i as f64 * lattice_ft, j as f64 * lattice_ft);
        let (lw, m) = self.sample_lake(px, py);
        Self::shore_bank(self.sample(px, py, lattice_ft), lw, m)
    }

    /// `ground_at` with the lattice nodes supplied by `node` (so callers can cache them);
    /// `bank` false skips the shore bank at the point (callers that know no water is near).
    #[inline]
    pub fn ground_with(&self, x_ft: f64, y_ft: f64, lattice_ft: f64, bank: bool, node: &mut dyn FnMut(i64, i64) -> f64) -> f64 {
        self.ground_with_nodes(x_ft, y_ft, lattice_ft, bank, node)
    }

    /// `ground_with` for a node source known at compile time (no call through a pointer per
    /// node: the callers that ask most).
    pub fn ground_with_nodes(&self, x_ft: f64, y_ft: f64, lattice_ft: f64, bank: bool, mut node: impl FnMut(i64, i64) -> f64) -> f64 {
        let (u, v) = (x_ft / lattice_ft, y_ft / lattice_ft);
        let (i0, j0) = (crate::core::floor(u), crate::core::floor(v));
        let (wu, wv) = (catmull_rom(u - i0), catmull_rom(v - j0));
        let mut h = 0.0;
        for (b, wy) in wv.iter().enumerate() {
            for (a, wx) in wu.iter().enumerate() {
                h += wx * wy * node(i0 as i64 + a as i64 - 1, j0 as i64 + b as i64 - 1);
            }
        }
        if !bank {
            return h;
        }
        let (w, m) = self.sample_lake(x_ft, y_ft);
        Self::shore_bank(h, w, m)
    }

    /// Apply the shore bank to a ground height, given the sampled (level, mask): on the land
    /// side of the contour the ground is lifted to at least just above the water, rising
    /// toward the dry corners; the lift fades in with the mask so it is continuous across
    /// cell edges (a cell with no wet corner has mask 0 and no lift).
    #[inline]
    pub fn shore_bank(h: f64, level: f32, mask: f64) -> f64 {
        if level <= hydro::DRY || mask >= 0.5 {
            return h;
        }
        // A floor (so applying it at every level changes nothing twice) that drops away
        // steeply toward mask 0, where a cell edge with no wet corner has no floor at all.
        // At the sea, short of that drop it stays at least just above the water: the ground
        // between a land cell and a deep sea cell would otherwise dip below the sea on the dry
        // side of the contour (a dry trench, and a track's bed down in it). (Lakes keep the old
        // floor: their towns' banks and steps were laid on it.)
        let sea = level as f64 <= SHORE_FLOOR_SEA_FT;
        let (lift, drop) = if sea { (smoothstep(0.2, 0.3, mask), smoothstep(0.0, SHORE_FLOOR_MASK, mask)) } else { (1.0, smoothstep(0.0, 0.3, mask)) };
        let floor = level as f64 + 0.5 + SHORE_BANK_FT * (0.5 - mask) * 2.0 * lift - 3_000.0 * (1.0 - drop);
        h.max(floor)
    }

    /// Domain-warp offset (in T0 cells) that makes biome borders organic instead of blocky.
    #[inline]
    pub fn biome_warp(&self, x_ft: f64, y_ft: f64) -> (f64, f64) {
        let (cx, cy) = (x_ft / self.cell_ft, y_ft / self.cell_ft);
        (
            1.3 * fbm(self.biome_seed, cx / 2.0, cy / 2.0, 4, 2.2, 0.6),
            1.3 * fbm(self.biome_seed ^ 0x9e37, cx / 2.0 + 3.1, cy / 2.0 + 7.7, 4, 2.2, 0.6),
        )
    }

    /// `biome_warp` for a scan over a grid: the same values, each octave's noise cell kept from
    /// one point to the next (`noise::Fbm`; a battlemap's squares all lie in a cell or two).
    pub fn biome_warper(&self) -> impl FnMut(f64, f64) -> (f64, f64) + '_ {
        let mut a = crate::core::noise::Fbm::new(self.biome_seed, 4, 2.2, 0.6);
        let mut b = crate::core::noise::Fbm::new(self.biome_seed ^ 0x9e37, 4, 2.2, 0.6);
        move |x_ft, y_ft| {
            let (cx, cy) = (x_ft / self.cell_ft, y_ft / self.cell_ft);
            (1.3 * a.at(cx / 2.0, cy / 2.0), 1.3 * b.at(cx / 2.0 + 3.1, cy / 2.0 + 7.7))
        }
    }

    /// Biome texel: [primary, secondary, blend, coast distance (sqrt-encoded)]: the nearest
    /// cell after warping by `warp` (from `biome_warp`, possibly interpolated).
    #[inline]
    pub fn sample_biome(&self, x_ft: f64, y_ft: f64, warp: (f64, f64)) -> [u8; 4] {
        let (cx, cy) = (x_ft / self.cell_ft, y_ft / self.cell_ft);
        let (wx, wy) = (cx + warp.0, cy + warp.1);
        let i = (crate::core::round(wx).max(0.0) as usize).min(self.biome.w - 1);
        let j = (crate::core::round(wy).max(0.0) as usize).min(self.biome.h - 1);
        let b = self.biome.get(i, j);
        Self::biome_bytes(b, bilinear(&self.coast, cx, cy))
    }

    /// `sample_biome` over a grid's row, with its coast weights worked out once: `col` from
    /// `coast_axis(x, false)` for its column, `row` from `coast_axis(y, true)` (the same values).
    #[inline]
    pub fn sample_biome_with(&self, x_ft: f64, y_ft: f64, warp: (f64, f64), col: (usize, usize, f64), row: (usize, usize, f64)) -> [u8; 4] {
        let (cx, cy) = (x_ft / self.cell_ft, y_ft / self.cell_ft);
        let (wx, wy) = (cx + warp.0, cy + warp.1);
        let i = (crate::core::round(wx).max(0.0) as usize).min(self.biome.w - 1);
        let j = (crate::core::round(wy).max(0.0) as usize).min(self.biome.h - 1);
        Self::biome_bytes(self.biome.get(i, j), bilinear_with(&self.coast, col, row))
    }

    /// One axis of `sample_biome`'s coast interpolation at `v_ft` (y if `vertical`).
    #[inline]
    pub fn coast_axis(&self, v_ft: f64, vertical: bool) -> (usize, usize, f64) {
        bilinear_axis(v_ft / self.cell_ft, if vertical { self.coast.h } else { self.coast.w })
    }

    #[inline]
    fn biome_bytes(b: u32, coast: f64) -> [u8; 4] {
        let enc = crate::core::sqrt((coast / COAST_ENCODE_FT).clamp(0.0, 1.0)) * 255.0;
        [(b & 0xff) as u8, ((b >> 8) & 0xff) as u8, ((b >> 16) & 0xff) as u8, enc as u8]
    }

    /// Features + river polylines for labels and vector rendering, as JSON.
    /// A quick look at the world for sketching: the terrain stages on a coarse grid `width`
    /// points across, drawn as relief-shaded biomes, water and rivers (RGBA, row-major), with
    /// the sketch's conflicts. Close to the full world in layout, not in detail.
    pub fn preview(world: &World, width: usize) -> Preview {
        let g = &world.geom;
        let w = width.clamp(64, g.t0_w);
        let cell = g.map_w_ft / (w - 1) as f64;
        let h = ((g.map_h_ft / cell).floor() as usize + 1).max(2);
        let s = Self::shape(world, w, h, cell, &mut |_, _| {});
        let sea = world.params().sea_level_ft;
        const PALETTE: [[f64; 3]; biome::ALL.len()] = [
            [0.54, 0.63, 0.66],
            [0.62, 0.72, 0.74],
            [0.95, 0.95, 0.93],
            [0.80, 0.79, 0.70],
            [0.74, 0.71, 0.64],
            [0.64, 0.69, 0.57],
            [0.68, 0.74, 0.54],
            [0.58, 0.68, 0.52],
            [0.82, 0.82, 0.63],
            [0.85, 0.81, 0.64],
            [0.84, 0.79, 0.66],
            [0.91, 0.83, 0.63],
            [0.86, 0.81, 0.59],
            [0.52, 0.65, 0.45],
            [0.66, 0.71, 0.60],
            [0.53, 0.48, 0.45],
            [0.93, 0.91, 0.86],
            [0.60, 0.57, 0.58],
            [0.60, 0.56, 0.51],
        ];
        let threshold = hydro::river_q(world.params().river_density);
        let mut river = vec![false; w * h];
        for r in &s.hydro.rivers {
            for (&c, &q) in r.cells.iter().zip(&r.q) {
                if q as f64 >= threshold {
                    river[c as usize] = true;
                }
            }
        }
        let at = |i: usize, j: usize| s.height[j.min(h - 1) * w + i.min(w - 1)].max(sea);
        let mut rgba = Vec::with_capacity(w * h * 4);
        for j in 0..h {
            for i in 0..w {
                let k = j * w + i;
                let col = if !s.land[k] {
                    let depth = ((sea - s.height[k]) / 12_000.0).clamp(0.0, 1.0);
                    let t = crate::core::sqrt(depth);
                    [0.70 + (0.52 - 0.70) * t, 0.78 + (0.62 - 0.78) * t, 0.77 + (0.66 - 0.77) * t]
                } else if s.hydro.water[k] > hydro::DRY && s.hydro.water[k] as f64 > s.height[k] {
                    PALETTE[1]
                } else if river[k] {
                    [0.42, 0.58, 0.70]
                } else {
                    let b = s.biome[k];
                    let (b1, b2, f) = (PALETTE[(b & 0xff).min(16) as usize], PALETTE[((b >> 8) & 0xff).min(16) as usize], 0.5 * ((b >> 16) & 0xff) as f64 / 255.0);
                    let base = [b1[0] + (b2[0] - b1[0]) * f, b1[1] + (b2[1] - b1[1]) * f, b1[2] + (b2[2] - b1[2]) * f];
                    // North-west light on the relief, exaggerated for the coarse grid.
                    let gx = (at(i + 1, j) - at(i.saturating_sub(1), j)) / (2.0 * cell) * 12.0;
                    let gy = (at(i, j + 1) - at(i, j.saturating_sub(1))) / (2.0 * cell) * 12.0;
                    let nl = crate::core::sqrt(gx * gx + gy * gy + 1.0);
                    let lit = (gx + gy + 1.3) / (nl * crate::core::sqrt(3.69));
                    let shade = (0.45 + 0.75 * lit).clamp(0.4, 1.25);
                    [base[0] * shade, base[1] * shade, base[2] * shade]
                };
                rgba.extend_from_slice(&[(col[0].clamp(0.0, 1.0) * 255.0) as u8, (col[1].clamp(0.0, 1.0) * 255.0) as u8, (col[2].clamp(0.0, 1.0) * 255.0) as u8, 255]);
            }
        }
        Preview { w, h, rgba, conflicts: s.conflicts }
    }

    /// Where the roads as built cross a river, for region zoom's marks (overlay `bridges`): per
    /// crossing x, y, the road's unit direction there, its class, kind (`CrossingKind`) and the
    /// river's width (ft). Found as the battlemap finds them (`RiverNet::crossing_level`), narrowed
    /// down along the stretch of road that meets the water.
    pub fn bridge_marks(&self) -> Vec<[f64; 7]> {
        self.bridge_marks_but(None)
    }

    /// `bridge_marks` without the stretches in `gone` (`gone_roads`: removed by hand).
    pub fn bridge_marks_but(&self, gone: Option<&crate::core::hash::FastSet<u32>>) -> Vec<[f64; 7]> {
        let cache = crate::lod::rivers::CrossingCache::default();
        let mut out = Vec::new();
        for (ri, r) in self.roads.roads.iter().enumerate() {
            if gone.is_some_and(|g| g.contains(&(ri as u32))) {
                continue;
            }
            let first = out.len();
            // The places along the road that meet the water, with the road's direction there.
            let mut hits: Vec<([f64; 2], f64, [f64; 2])> = Vec::new();
            for pair in r.pts.windows(2) {
                let mut here = Vec::new();
                self.narrow_crossing(pair[0], pair[1], &cache, &mut here);
                let (dx, dy) = (pair[1][0] - pair[0][0], pair[1][1] - pair[0][1]);
                let l = crate::core::sqrt(dx * dx + dy * dy).max(1e-9);
                hits.extend(here.into_iter().map(|(p, w)| (p, w, [dx / l, dy / l])));
            }
            // One mark a crossing: a run of hits close together is one, marked at its middle.
            let mut k = 0;
            while k < hits.len() {
                let mut e = k + 1;
                while e < hits.len() && (hits[e].0[0] - hits[e - 1].0[0]).abs() + (hits[e].0[1] - hits[e - 1].0[1]).abs() < 250.0 {
                    e += 1;
                }
                let (p, _, d) = hits[(k + e - 1) / 2];
                let w = hits[k..e].iter().fold(0.0f64, |a, h| a.max(h.1));
                // The road runs along the river (a shallow angle: its wet stretch is long for the river's
                // width), or the last mark on this road is close: none, rather than a smudge.
                let run = (hits[e - 1].0[0] - hits[k].0[0]).abs() + (hits[e - 1].0[1] - hits[k].0[1]).abs() + 40.0;
                let near = out.len() > first && {
                    let l: &[f64; 7] = &out[out.len() - 1];
                    (l[0] - p[0]).abs() + (l[1] - p[1]).abs() < 400.0
                };
                if run > 2.8 * w + 200.0 || near {
                    k = e;
                    continue;
                }
                out.push([p[0], p[1], d[0], d[1], r.class as u8 as f64, roads::crossing_kind(r.class, w) as u8 as f64, w]);
                k = e;
            }
        }
        out
    }

    fn narrow_crossing(&self, a: [f64; 2], b: [f64; 2], cache: &crate::lod::rivers::CrossingCache, hits: &mut Vec<([f64; 2], f64)>) {
        let Some((_, w)) = self.rivers.crossing_level(a, b, 0.0, self.cell_ft, cache) else { return };
        let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
        if dx * dx + dy * dy < 40.0 * 40.0 {
            hits.push(([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])], w));
            return;
        }
        let m = [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])];
        self.narrow_crossing(a, m, cache, hits);
        self.narrow_crossing(m, b, cache, hits);
    }

    pub fn overlay_json(&self) -> String {
        let o = match &self.extra {
            Some(e) => serde_json::to_string(&e.overlay).expect("serializable"),
            None => "{\"features\":[]}".into(),
        };
        match o.strip_suffix('}') {
            Some(head) => {
                // (The ferries' water legs are entries of their own, `c` 3.)
                let (lanes, fer) = (sealanes::overlay_json(&self.sea_lanes), ferries::overlay_entries(self));
                let lanes = if fer.is_empty() { lanes } else { format!("{}{}{fer}]", &lanes[..lanes.len() - 1], if lanes.len() > 2 { "," } else { "" }) };
                let bridges = self.bridge_marks().iter().map(|b| format!("[{:.0},{:.0},{:.2},{:.2},{},{},{:.0}]", b[0], b[1], b[2], b[3], b[4], b[5], b[6])).collect::<Vec<_>>().join(",");
                let craters = self.craters.iter().map(|c| format!("[{:.0},{:.0},{:.0},{:.1},{:.1},{:.6}]", c.x, c.y, c.r, c.r * volcano::LAVA_SHARE, c.r * volcano::SCORCH_SHARE, c.phase())).collect::<Vec<_>>().join(",");
                format!("{head},\"sea_lanes\":{lanes},\"bridges\":[{bridges}],\"craters\":[{craters}]}}")
            }
            None => o,
        }
    }

    /// Grids needed by tile generation (not the generation-time extras).
    pub fn to_bytes(&self) -> Vec<u8> {
        let (w, h) = (self.height.w, self.height.h);
        let mut out = Vec::with_capacity(28 + w * h * 16);
        out.extend_from_slice(&MAGIC.to_le_bytes());
        out.extend_from_slice(&(w as u32).to_le_bytes());
        out.extend_from_slice(&(h as u32).to_le_bytes());
        out.extend_from_slice(&self.cell_ft.to_le_bytes());
        out.extend_from_slice(&self.biome_seed.to_le_bytes());
        for g in [&self.height, &self.water, &self.coast] {
            for v in &g.data {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        for v in &self.biome.data {
            out.extend_from_slice(&v.to_le_bytes());
        }
        // Rivers: count, then per river: point count, seed, then (x, y) f64 + (z, q, taper) f32.
        out.extend_from_slice(&(self.rivers.rivers.len() as u32).to_le_bytes());
        for r in &self.rivers.rivers {
            out.extend_from_slice(&(r.pts.len() as u32).to_le_bytes());
            out.extend_from_slice(&r.seed.to_le_bytes());
            for k in 0..r.pts.len() {
                out.extend_from_slice(&r.pts[k][0].to_le_bytes());
                out.extend_from_slice(&r.pts[k][1].to_le_bytes());
                out.extend_from_slice(&r.z[k].to_le_bytes());
                out.extend_from_slice(&r.q[k].to_le_bytes());
                out.extend_from_slice(&r.taper[k].to_le_bytes());
            }
        }
        // Roads: count, then per road: class u8, point count u32, seed u64, the drawn road's
        // stroke u32 (`u32::MAX`: none), then (x, y) f64 + (z, wander) f32.
        out.extend_from_slice(&(self.roads.roads.len() as u32).to_le_bytes());
        for r in &self.roads.roads {
            out.push(r.class as u8);
            out.extend_from_slice(&(r.pts.len() as u32).to_le_bytes());
            out.extend_from_slice(&r.seed.to_le_bytes());
            out.extend_from_slice(&r.stroke.unwrap_or(u32::MAX).to_le_bytes());
            for k in 0..r.pts.len() {
                out.extend_from_slice(&r.pts[k][0].to_le_bytes());
                out.extend_from_slice(&r.pts[k][1].to_le_bytes());
                out.extend_from_slice(&r.z[k].to_le_bytes());
                out.extend_from_slice(&r.wander[k].to_le_bytes());
            }
        }
        // Settlements: count, then per settlement: tier, kind, flags (coastal | river << 1 |
        // capital << 2 | reason << 3 | isolated << 7), culture as u8; cell u32; x, y f64; population u32; seed u64; the pin's
        // stroke u32 (`u32::MAX`: none).
        out.extend_from_slice(&(self.settlements.len() as u32).to_le_bytes());
        for s in &self.settlements {
            out.extend_from_slice(&[s.tier as u8, s.kind as u8, s.coastal as u8 | (s.river as u8) << 1 | (s.capital as u8) << 2 | (s.reason as u8) << 3 | (s.isolated as u8) << 7, s.culture]);
            out.extend_from_slice(&(s.cell as u32).to_le_bytes());
            out.extend_from_slice(&s.x.to_le_bytes());
            out.extend_from_slice(&s.y.to_le_bytes());
            out.extend_from_slice(&s.population.to_le_bytes());
            out.extend_from_slice(&s.seed.to_le_bytes());
            out.extend_from_slice(&s.pin.unwrap_or(u32::MAX).to_le_bytes());
        }
        // POIs: count, then per POI: kind u8, x, y f64, seed u64, the site stroke u32 (`u32::MAX`:
        // none).
        out.extend_from_slice(&(self.pois.len() as u32).to_le_bytes());
        for p in &self.pois {
            out.push(p.kind as u8);
            out.extend_from_slice(&p.x.to_le_bytes());
            out.extend_from_slice(&p.y.to_le_bytes());
            out.extend_from_slice(&p.seed.to_le_bytes());
            out.extend_from_slice(&p.stroke.unwrap_or(u32::MAX).to_le_bytes());
        }
        // Sea lanes (optional: a blob without them reads as none): count, then per lane: class u8,
        // flow f32, ends u32 x2, point count u32, then (x, y) f64.
        out.extend_from_slice(&(self.sea_lanes.len() as u32).to_le_bytes());
        for l in &self.sea_lanes {
            out.push(l.class);
            out.extend_from_slice(&l.flow.to_le_bytes());
            out.extend_from_slice(&l.ends[0].to_le_bytes());
            out.extend_from_slice(&l.ends[1].to_le_bytes());
            out.extend_from_slice(&(l.pts.len() as u32).to_le_bytes());
            for p in &l.pts {
                out.extend_from_slice(&p[0].to_le_bytes());
                out.extend_from_slice(&p[1].to_le_bytes());
            }
        }
        // Sea ferries (optional, after the lanes): count, then per ferry its landings (x, y f64 x2).
        out.extend_from_slice(&(self.ferries.len() as u32).to_le_bytes());
        for f in &self.ferries {
            for v in [f.a[0], f.a[1], f.b[0], f.b[1]] {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        // Settlements as planned (optional, after the ferries): count, then per settlement the
        // tier (u8) and population (u32) it was planned with (a pin in place of one names that tier).
        out.extend_from_slice(&(self.settlements.len() as u32).to_le_bytes());
        for s in &self.settlements {
            out.push(s.planned as u8);
            out.extend_from_slice(&s.planned_pop.to_le_bytes());
        }
        // Terrace weights (optional, after the plans): cell count (0: none), then f32 per cell.
        out.extend_from_slice(&(self.landform.data.len() as u32).to_le_bytes());
        for v in &self.landform.data {
            out.extend_from_slice(&v.to_le_bytes());
        }
        // Waterfalls kept from standing (optional, after the terraces): count, then (river, segment).
        // and those without their caves.
        for list in [&self.rivers.dropped_falls, &self.rivers.caveless_falls] {
            out.extend_from_slice(&(list.len() as u32).to_le_bytes());
            for &(r, k) in list {
                out.extend_from_slice(&r.to_le_bytes());
                out.extend_from_slice(&k.to_le_bytes());
            }
        }
        // Caves behind waterfalls (required: `from_bytes`), after those: count, then per cave its POI's index
        // and its fall's (river, segment), u32 each.
        let caves: Vec<(usize, (u32, u32))> = self.pois.iter().enumerate().filter_map(|(i, p)| p.fall.map(|k| (i, k))).collect();
        out.extend_from_slice(&(caves.len() as u32).to_le_bytes());
        for (i, (r, k)) in caves {
            for v in [i as u32, r, k] {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        // Active craters (optional, after the caves): count, then (x, y, r) f64 each.
        out.extend_from_slice(&(self.craters.len() as u32).to_le_bytes());
        for c in &self.craters {
            for v in [c.x, c.y, c.r] {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        out
    }

    pub fn from_bytes(bytes: &[u8]) -> Result<T0, String> {
        let rd = |o: usize| u32::from_le_bytes(bytes[o..o + 4].try_into().unwrap());
        if bytes.len() < 28 || rd(0) != MAGIC {
            return Err("not a T0 blob (or from another generator version)".into());
        }
        let (w, h) = (rd(4) as usize, rd(8) as usize);
        let n = w * h;
        if bytes.len() < 28 + n * 16 + 4 {
            return Err("truncated T0 blob".into());
        }
        let cell_ft = f64::from_le_bytes(bytes[12..20].try_into().unwrap());
        let biome_seed = u64::from_le_bytes(bytes[20..28].try_into().unwrap());
        let f32s = |o: usize| -> Vec<f32> { bytes[o..o + n * 4].chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect() };
        let base = 28;
        let biome_end = base + 4 * n * 4;
        let biome = bytes[base + 3 * n * 4..biome_end].chunks_exact(4).map(|c| u32::from_le_bytes(c.try_into().unwrap())).collect();
        let mut o = biome_end;
        let mut take = |len: usize| -> Result<&[u8], String> {
            let slice = bytes.get(o..o + len).ok_or("truncated T0 rivers")?;
            o += len;
            Ok(slice)
        };
        let count = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
        let mut curves = Vec::with_capacity(count);
        for _ in 0..count {
            let npts = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
            let seed = u64::from_le_bytes(take(8)?.try_into().unwrap());
            let (mut pts, mut z, mut q, mut taper) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
            for _ in 0..npts {
                let x = f64::from_le_bytes(take(8)?.try_into().unwrap());
                let y = f64::from_le_bytes(take(8)?.try_into().unwrap());
                pts.push([x, y]);
                z.push(f32::from_le_bytes(take(4)?.try_into().unwrap()));
                q.push(f32::from_le_bytes(take(4)?.try_into().unwrap()));
                taper.push(f32::from_le_bytes(take(4)?.try_into().unwrap()));
            }
            curves.push(RiverCurve::new(pts, z, q, taper, seed));
        }
        let count = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
        let mut road_curves = Vec::with_capacity(count);
        for _ in 0..count {
            let class = roads::RoadClass::from_u8(take(1)?[0]);
            let npts = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
            let seed = u64::from_le_bytes(take(8)?.try_into().unwrap());
            let stroke = Some(u32::from_le_bytes(take(4)?.try_into().unwrap())).filter(|&s| s != u32::MAX);
            let (mut pts, mut z, mut wander) = (Vec::with_capacity(npts), Vec::with_capacity(npts), Vec::with_capacity(npts));
            for _ in 0..npts {
                let x = f64::from_le_bytes(take(8)?.try_into().unwrap());
                let y = f64::from_le_bytes(take(8)?.try_into().unwrap());
                pts.push([x, y]);
                z.push(f32::from_le_bytes(take(4)?.try_into().unwrap()));
                wander.push(f32::from_le_bytes(take(4)?.try_into().unwrap()));
            }
            road_curves.push(RoadCurve::new(class, pts, z, wander, seed).drawn(stroke));
        }
        let count = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
        let mut settlements = Vec::with_capacity(count);
        for _ in 0..count {
            let b = take(4)?;
            let (tier, kind, flags, culture) = (b[0], b[1], b[2], b[3]);
            let cell = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
            let x = f64::from_le_bytes(take(8)?.try_into().unwrap());
            let y = f64::from_le_bytes(take(8)?.try_into().unwrap());
            let population = u32::from_le_bytes(take(4)?.try_into().unwrap());
            let seed = u64::from_le_bytes(take(8)?.try_into().unwrap());
            let pin = u32::from_le_bytes(take(4)?.try_into().unwrap());
            settlements.push(settle::Settlement {
                tier: settle::Tier::from_u8(tier),
                kind: settle::SettleKind::from_u8(kind),
                reason: settle::Reason::from_u8((flags >> 3) & 0x0f),
                cell,
                x,
                y,
                population,
                coastal: flags & 1 != 0,
                river: flags & 2 != 0,
                capital: flags & 4 != 0,
                seed,
                culture,
                pin: (pin != u32::MAX).then_some(pin),
                // (As placed, when the blob has them: read at its end.)
                planned: settle::Tier::from_u8(tier),
                planned_pop: population,
                isolated: flags & 0x80 != 0,
            });
        }
        let count = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
        let mut pois = Vec::with_capacity(count);
        for _ in 0..count {
            let kind = settle::PoiKind::from_u8(take(1)?[0]);
            let x = f64::from_le_bytes(take(8)?.try_into().unwrap());
            let y = f64::from_le_bytes(take(8)?.try_into().unwrap());
            let seed = u64::from_le_bytes(take(8)?.try_into().unwrap());
            let stroke = u32::from_le_bytes(take(4)?.try_into().unwrap());
            pois.push(settle::Poi { kind, x, y, seed, stroke: (stroke != u32::MAX).then_some(stroke), fall: None });
        }
        let mut sea_lanes = Vec::new();
        if let Ok(b) = take(4) {
            let count = u32::from_le_bytes(b.try_into().unwrap()) as usize;
            for _ in 0..count {
                let class = take(1)?[0];
                let flow = f32::from_le_bytes(take(4)?.try_into().unwrap());
                let ends = [u32::from_le_bytes(take(4)?.try_into().unwrap()), u32::from_le_bytes(take(4)?.try_into().unwrap())];
                let npts = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
                let mut pts = Vec::with_capacity(npts);
                for _ in 0..npts {
                    pts.push([f64::from_le_bytes(take(8)?.try_into().unwrap()), f64::from_le_bytes(take(8)?.try_into().unwrap())]);
                }
                sea_lanes.push(sealanes::SeaLane { pts, class, flow, ends });
            }
        }
        let mut sea_ferries = Vec::new();
        if let Ok(b) = take(4) {
            for _ in 0..u32::from_le_bytes(b.try_into().unwrap()) {
                let mut v = [0.0f64; 4];
                for x in &mut v {
                    *x = f64::from_le_bytes(take(8)?.try_into().unwrap());
                }
                sea_ferries.push(ferries::SeaFerry::new([v[0], v[1]], [v[2], v[3]]));
            }
        }
        if let Ok(b) = take(4)
            && u32::from_le_bytes(b.try_into().unwrap()) as usize == settlements.len()
        {
            for s in &mut settlements {
                s.planned = settle::Tier::from_u8(take(1)?[0]);
                s.planned_pop = u32::from_le_bytes(take(4)?.try_into().unwrap());
            }
        }
        let mut landform = Grid::from_vec(0, 0, Vec::new());
        if let Ok(b) = take(4)
            && u32::from_le_bytes(b.try_into().unwrap()) as usize == n
        {
            landform = Grid::from_vec(w, h, take(n * 4)?.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect());
        }
        let mut fall_lists: [Vec<(u32, u32)>; 2] = Default::default();
        for list in &mut fall_lists {
            if let Ok(b) = take(4) {
                for _ in 0..u32::from_le_bytes(b.try_into().unwrap()) {
                    let r = u32::from_le_bytes(take(4)?.try_into().unwrap());
                    list.push((r, u32::from_le_bytes(take(4)?.try_into().unwrap())));
                }
            }
        }
        let [dropped_falls, caveless_falls] = fall_lists;
        // (Required, unlike the sections before it: without it a cave behind a fall would read
        // as an ordinary site and show to players, so a blob from before it is refused. Blobs
        // only pass between one build's workers, so none should lack it.)
        {
            let b = take(4).map_err(|_| "T0 blob without its waterfall caves (from an older build)".to_string())?;
            for _ in 0..u32::from_le_bytes(b.try_into().unwrap()) {
                let i = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
                let r = u32::from_le_bytes(take(4)?.try_into().unwrap());
                let k = u32::from_le_bytes(take(4)?.try_into().unwrap());
                if let Some(p) = pois.get_mut(i) {
                    p.fall = Some((r, k));
                }
            }
        }
        let mut craters = Vec::new();
        if let Ok(b) = take(4) {
            for _ in 0..u32::from_le_bytes(b.try_into().unwrap()) {
                let mut v = [0.0f64; 3];
                for x in &mut v {
                    *x = f64::from_le_bytes(take(8)?.try_into().unwrap());
                }
                craters.push(volcano::Crater { x: v[0], y: v[1], r: v[2] });
            }
        }
        let map_w = (w - 1) as f64 * cell_ft;
        let map_h = (h - 1) as f64 * cell_ft;
        let mut rivers = RiverNet::new(curves, map_w, map_h, cell_ft);
        (rivers.dropped_falls, rivers.caveless_falls) = (dropped_falls, caveless_falls);
        Ok(Self::from_grids(
            Grid::from_vec(w, h, f32s(base)),
            Grid::from_vec(w, h, f32s(base + n * 4)),
            Grid::from_vec(w, h, f32s(base + 2 * n * 4)),
            Grid::from_vec(w, h, biome),
            cell_ft,
            biome_seed,
            rivers,
            RoadNet::new(road_curves, map_w, map_h, cell_ft),
        )
        .with_settlements(settlements, pois)
        .with_sea_lanes(sea_lanes, sea_ferries)
        .with_landform(landform)
        .with_craters(craters))
    }
}

/// Whether a waterfall would stand in a settlement's pad or under a road (`T0::generate` drops
/// it): its lip, its face's foot or its cave within a road's reach, or within a pad.
fn fall_blocked(f: &crate::lod::rivers::Fall, settlements: &[settle::Settlement], roads: &RoadNet) -> bool {
    let face = f.face_ft as f64;
    let foot = [f.at[0] + f.dir[0] * face, f.at[1] + f.dir[1] * face];
    let spread = 0.5 * f.width as f64 + face;
    let in_pad = settlements.iter().any(|s| {
        let (dx, dy) = (s.x - f.at[0], s.y - f.at[1]);
        crate::core::sqrt(dx * dx + dy * dy) < radii::pad_extent(radii::reach(s)) + spread
    });
    in_pad || [Some(f.at), Some(foot), f.cave.and(f.bank)].into_iter().flatten().any(|p| roads.nearest_point(p[0], p[1], 0.5 * f.width as f64 + FALL_ROAD_CLEAR_FT).is_some())
}

/// How far (ft, past the river's half width) a road keeps from a waterfall.
const FALL_ROAD_CLEAR_FT: f64 = 60.0;

/// (water level or `DRY`, wet fraction 0..1) at a world position, with the shoreline wobble
/// (see `T0::sample_lake`); usable before the T0 exists.
/// Catmull-Rom weights for the four nodes round fraction `t` (`T0::ground_with`).
pub(crate) fn catmull_rom(t: f64) -> [f64; 4] {
    let (t2, t3) = (t * t, t * t * t);
    [0.5 * (-t3 + 2.0 * t2 - t), 0.5 * (3.0 * t3 - 5.0 * t2 + 2.0), 0.5 * (-3.0 * t3 + 4.0 * t2 + t), 0.5 * (t3 - t2)]
}

pub fn lake_at(g: &Grid<f32>, cell_ft: f64, biome_seed: u64, x_ft: f64, y_ft: f64) -> (f32, f64) {
    let x = (x_ft / cell_ft).clamp(0.0, (g.w - 1) as f64);
    let y = (y_ft / cell_ft).clamp(0.0, (g.h - 1) as f64);
    let (x0, y0) = (crate::core::floor(x) as usize, crate::core::floor(y) as usize);
    let (x1, y1) = ((x0 + 1).min(g.w - 1), (y0 + 1).min(g.h - 1));
    let (fx, fy) = (x - x0 as f64, y - y0 as f64);
    let corners = [
        (g.get(x0, y0), (1.0 - fx) * (1.0 - fy)),
        (g.get(x1, y0), fx * (1.0 - fy)),
        (g.get(x0, y1), (1.0 - fx) * fy),
        (g.get(x1, y1), fx * fy),
    ];
    let (mut sum, mut wsum, mut any) = (0.0f64, 0.0f64, 0.0f64);
    for (v, wt) in corners {
        if v > hydro::DRY {
            sum += v as f64 * wt;
            wsum += wt;
            any += 1.0;
        }
    }
    if any == 0.0 {
        return (hydro::DRY, 0.0);
    }
    // Level from the wet corners present (cell-local weights can vanish at a corner).
    let level = if wsum > 1e-12 {
        sum / wsum
    } else {
        corners.iter().filter(|c| c.0 > hydro::DRY).map(|c| c.0 as f64).sum::<f64>() / any
    };
    if any == 4.0 {
        return (level as f32, 1.0);
    }
    // Wobble the wet fraction so contours between two wet and two dry corners are not
    // ruler-straight cell edges. Only the band around one half matters (and the noise is
    // not evaluated elsewhere); the amplitude tapers to zero at its ends.
    let edge = wsum.min(1.0 - wsum);
    if edge <= 0.15 {
        return (level as f32, wsum);
    }
    let (cx, cy) = (x_ft / cell_ft, y_ft / cell_ft);
    let wobble = 0.3 * fbm(biome_seed ^ 0x51a4e, cx * 2.2, cy * 2.2, 3, 2.1, 0.5);
    (level as f32, (wsum + wobble * (1.0 - (2.0 * wsum - 1.0).abs()) * smoothstep(0.15, 0.3, edge)).clamp(0.0, 1.0))
}

/// River curves from the hydrology chains. Water surface along each river is its cells'
/// (filled, strictly decreasing) heights, ending at the sea or lake level at the mouth.
/// Meanders are tapered to zero at sources, mouths and where tributaries join, so lines meet.
fn build_river_net(world: &World, w: usize, cell: f64, height: &[f64], land: &[bool], hydro: &hydro::Hydro) -> RiverNet {
    let sea = world.params().sea_level_ft;
    let chains = &hydro.rivers;
    let mut tapers: Vec<Vec<f32>> = chains
        .iter()
        .map(|r| {
            let n = r.cells.len();
            (0..n).map(|k| (k.min(n - 1 - k) as f32).min(1.0)).collect()
        })
        .collect();
    for r in chains {
        if let Some(p) = r.into {
            let join = *r.cells.last().unwrap();
            if let Some(m) = chains[p].cells.iter().position(|&c| c == join) {
                for (k, t) in tapers[p].iter_mut().enumerate() {
                    let d = (k as i64 - m as i64).unsigned_abs() as f32;
                    *t = t.min(d.min(1.0));
                }
            }
        }
    }
    let curves = chains
        .iter()
        .enumerate()
        .map(|(ri, r)| {
            let pts = r.cells.iter().map(|&c| [(c as usize % w) as f64 * cell, (c as usize / w) as f64 * cell]).collect();
            let z = r
                .cells
                .iter()
                .map(|&c| {
                    let c = c as usize;
                    if !land[c] {
                        sea as f32
                    } else if hydro.lake_of[c] != hydro::NO_LAKE {
                        hydro.lakes[hydro.lake_of[c] as usize].level_ft as f32
                    } else {
                        height[c] as f32
                    }
                })
                .collect();
            // Water cells (the mouth) have no water balance of their own: the river keeps its
            // discharge (and width) into the lake or sea instead of pinching to nothing.
            let mut q = r.q.clone();
            for k in 1..q.len() {
                let c = r.cells[k] as usize;
                if !land[c] || hydro.lake_of[c] != hydro::NO_LAKE {
                    q[k] = q[k].max(q[k - 1]);
                }
            }
            RiverCurve::new(pts, z, q, tapers[ri].clone(), river_seed(world.seed, ri))
        })
        .collect();
    let h = height.len() / w;
    // Bin extents from the grid (not the world file) so loaded copies index identically.
    RiverNet::new(curves, (w - 1) as f64 * cell, (h - 1) as f64 * cell, cell)
}

#[inline]
fn bilinear(g: &Grid<f32>, x: f64, y: f64) -> f64 {
    bilinear_with(g, bilinear_axis(x, g.w), bilinear_axis(y, g.h))
}

/// One axis of `bilinear` over `n` cells: (lower cell, upper cell, fraction).
#[inline]
fn bilinear_axis(v: f64, n: usize) -> (usize, usize, f64) {
    let v = v.clamp(0.0, (n - 1) as f64);
    let v0 = crate::core::floor(v) as usize;
    (v0, (v0 + 1).min(n - 1), v - v0 as f64)
}

#[inline]
fn bilinear_with(g: &Grid<f32>, (x0, x1, fx): (usize, usize, f64), (y0, y1, fy): (usize, usize, f64)) -> f64 {
    let a = g.get(x0, y0) as f64 * (1.0 - fx) + g.get(x1, y0) as f64 * fx;
    let b = g.get(x0, y1) as f64 * (1.0 - fx) + g.get(x1, y1) as f64 * fx;
    a * (1.0 - fy) + b * fy
}

/// Box blur `2r + 1` cells across, onto land cells only (every cell contributes), by
/// summed-area table.
fn blur_land(w: usize, h: usize, v: &[f64], land: &[bool], r: usize) -> Vec<f64> {
    let sw = w + 1;
    let mut sum = vec![0.0f64; sw * (h + 1)];
    for j in 0..h {
        let mut rs = 0.0;
        for i in 0..w {
            rs += v[j * w + i];
            let t = (j + 1) * sw + i + 1;
            sum[t] = sum[t - sw] + rs;
        }
    }
    let mut out = v.to_vec();
    for j in 0..h {
        let (y0, y1) = (j.saturating_sub(r), (j + r + 1).min(h));
        for i in 0..w {
            let k = j * w + i;
            if !land[k] {
                continue;
            }
            let (x0, x1) = (i.saturating_sub(r), (i + r + 1).min(w));
            let s = sum[y1 * sw + x1] - sum[y0 * sw + x1] - sum[y1 * sw + x0] + sum[y0 * sw + x0];
            out[k] = s / ((y1 - y0) * (x1 - x0)) as f64;
        }
    }
    out
}

/// 2x2 box average to half resolution (odd edges average with themselves).
fn downsample(w: usize, h: usize, v: &[f64]) -> Vec<f64> {
    let (ew, eh) = (w.div_ceil(2), h.div_ceil(2));
    let mut out = vec![0.0; ew * eh];
    for j in 0..eh {
        for i in 0..ew {
            let (x0, x1) = ((2 * i).min(w - 1), (2 * i + 1).min(w - 1));
            let (y0, y1) = ((2 * j).min(h - 1), (2 * j + 1).min(h - 1));
            out[j * ew + i] = 0.25 * (v[y0 * w + x0] + v[y0 * w + x1] + v[y1 * w + x0] + v[y1 * w + x1]);
        }
    }
    out
}

/// Whether the river's water, as the finest level draws it, rings the bank a fall cave's shelf
/// comes out on (`Fall::bank`): most of a circle 30 ft round it, or two thirds of one 50 ft round
/// it, lies in a river (a braid's island, or a spit in a tight bend below the pool), so its shelf
/// could not reach the land. O(nearby
/// curve points).
fn cave_pinched(rivers: &crate::lod::rivers::RiverNet, c: [f64; 2], fine: f64, cell: f64) -> bool {
    let pieces = crate::lod::rivers::pieces(rivers, [c[0] - 60.0, c[1] - 60.0, c[0] + 60.0, c[1] + 60.0], &|_| 60.0, fine, cell);
    let wet = |x: f64, y: f64| {
        pieces.iter().any(|pc| {
            pc.pts.windows(2).any(|w| {
                let (a, b) = (&w[0], &w[1]);
                let (dx, dy) = (b.p[0] - a.p[0], b.p[1] - a.p[1]);
                let l2 = (dx * dx + dy * dy).max(1e-9);
                let t = (((x - a.p[0]) * dx + (y - a.p[1]) * dy) / l2).clamp(0.0, 1.0);
                let (qx, qy) = (a.p[0] + dx * t - x, a.p[1] + dy * t - y);
                let r = 0.5 * (a.w + (b.w - a.w) * t) + 2.0;
                qx * qx + qy * qy < r * r
            })
        })
    };
    let ring = |rho: f64| (0..36).filter(|&k| {
        let th = k as f64 * (core::f64::consts::PI / 18.0);
        wet(c[0] + rho * libm::cos(th), c[1] + rho * libm::sin(th))
    }).count();
    ring(30.0) >= 30 || ring(50.0) >= 24
}
