//! T0: the authoritative continent-scale grids covering the map rectangle.
//!
//! Pipeline: plates → uplift → stream-power erosion (half resolution) → heights in feet +
//! bathymetry → volcanoes → climate → hydrology (lakes, rivers) → biomes → named features.
//! Tiles sample height, water surface, biome and coast distance from here at any level.

pub mod biome;
pub mod castles;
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

mod codec;
mod grids;
mod preview;
mod rivers;
mod sample;

use grids::*;
use rivers::*;
pub(crate) use sample::catmull_rom;
pub use sample::{EcotoneScan, lake_at};

use crate::World;
use crate::core::grid::Grid;
use crate::lod::rivers::{RiverCurve, RiverNet, river_seed};
use crate::lod::roads::{RoadCurve, RoadNet, road_seed};
use crate::core::noise::{Fbm, fbm, smoothstep};
use features::Overlay;
use volcano::Activity;

/// The eroded land's 99.5th percentile on default maps (model units, unit ruggedness): mapped
/// to 85% of max elevation on every map.
const Z_REF: f64 = 15.6;
/// The plates' uplift at its 95th percentile on default maps (unit ruggedness): what weakly
/// uplifted land, filled as lowland, is measured against.
const UP_REF: f64 = 1.0;
/// Ocean distance encoded in the biome texture saturates here (ft).
pub const COAST_ENCODE_FT: f64 = 250_000.0;

#[derive(Clone)]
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
    /// The hills between the cells, which everything on the land stands on.
    pub relief: crate::lod::relief::Relief,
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
    /// The local bluffs, settled as tiles ask for them (`lod::bluffs`).
    pub(crate) bluffs: crate::lod::bluffs::Settled,
    /// Its cities' signatures (`lod::signature`), worked out on first use.
    pub(crate) signatures: std::sync::OnceLock<Vec<Option<crate::lod::signature::Signature>>>,
    /// Those as handed out, and the ones chosen by hand `signatures` was worked out with (`apply_edits`).
    pub(crate) own_signatures: std::sync::OnceLock<Vec<Option<crate::lod::signature::Signature>>>,
    chosen: std::collections::BTreeMap<String, String>,
    /// Its great trees (`lod::great_tree`), likewise.
    pub(crate) great_trees: std::sync::OnceLock<Vec<crate::lod::great_tree::GreatTree>>,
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
    /// A ruin made with nothing beneath it.
    pub bare: bool,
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

#[derive(Clone)]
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
        let mut base = Self::from_grids(hgrid, Grid::from_vec(w, h, hydro.water.clone()), Grid::from_vec(w, h, coast.clone()), Grid::from_vec(w, h, biome.clone()), cell, world.stream("t0.biome.warp"), RiverNet::default(), RoadNet::new(Vec::new(), (w - 1) as f64 * cell, (h - 1) as f64 * cell, cell));
        let lattice = world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1));
        // The ground's lattice nodes, computed once for every sampler and grid below.
        let _ = base.ground_cache.set((lattice, std::sync::Arc::new(base.ground_nodes_uncached(lattice))));
        {
            let bare = base.bare_sampler(lattice);
            // Levels that agree with the ground the terrain is built on (before anything is
            // placed against the curves, whose meanders follow the levels).
            // Standing water: the lookup gives a level near any wet cell; it is water only
            // where that level is above the ground.
            rivers.settle_levels(&bare, &|x, y| base.sample_lake(x, y).0 as f64 > bare(x, y), cell);
            rivers.settle(&bare, cell);
            rivers.settled_on = Some(lattice);
        }
        let plan = {
            // The ground roads are routed on: the bare surface, in the river valleys, every half cell
            // (the hills between are smaller than that: `hug_terrain` finds the way among them).
            let s = roads::Plan::SCALE;
            let (pw, ph) = (((w - 1) as f64 * s) as usize + 1, ((h - 1) as f64 * s) as usize + 1);
            let mut z = base.ground_grid(lattice, pw, ph, &|i| i as f64 * cell / s);
            rivers.valley_grid(&mut z, pw, [0.0, 0.0], cell / s);
            Grid::from_vec(pw, ph, z)
        };
        base.relief = crate::lod::relief::Relief::new(&base, &rivers, world.params().ruggedness);
        let base = base;
        let plan = roads::Plan { grid: plan, cw: w, ch: h };
        progress("settlements", 0.0);
        // Staged, so later tiers grow on the roads the earlier ones made: cities, then king's
        // roads between them; towns (favouring those roads and their junctions), then roads;
        // villages (favouring any road).
        let sinp = settle::Inputs { world, w, h, cell_ft: cell, height: &height, land: &land, biome: &biome, hydro: &hydro, pins: &pins, ground: Default::default() };
        // The ground roads are planned on, at any point (the plan's grid every half cell is
        // too coarse for switchbacks to see a narrow valley).
        // (Its hills as points an eighth of a cell apart can show them: all a road is laid by.)
        let routed = base.ground_sampler_near(lattice, 500.0);
        let level = base.bare_sampler(lattice);
        let level = |x: f64, y: f64| rivers.valley(level(x, y), x, y);
        let planned = |x: f64, y: f64| rivers.valley(routed(x, y), x, y);
        let drawn = roads::drawn(world, w, h, cell);
        let rinp = roads::Inputs { world, drawn, pre: Default::default(), plan: &plan, ground: &planned, bare: &level, w, h, cell_ft: cell, height: &height, land: &land, biome: &biome, hydro: &hydro, rivers: &rivers, routes: Default::default(), fixed: Default::default(), masses: Default::default() };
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
        roads::ease_kinks(&mut network.roads);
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
        // The lone castles, last of the world's own sites.
        {
            let crossings: Vec<[f64; 2]> = network.crossings.iter().map(|c| [c.x, c.y]).collect();
            let near: Vec<settle::Poi> = pois.iter().chain(&drawn).cloned().collect();
            pois.extend(castles::place(world, &base, &castles::Around { settlements: &settlements, pois: &near, roads: &road_net, rivers: &rivers, crossings: &crossings, stepped: &landform }));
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
        t0.relief = base.relief.clone();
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
            // (Points of a road's line lie farther apart than the hills' lattice.)
            let bare = t0.bare_sampler(lattice);
            let hills = t0.ground_sampler_near(lattice, 160.0);
            let crossings = crate::lod::rivers::CrossingCache::default();
            let rs = &t0.roads.roads;
            // Where roads meet or cross, a point on each (their beds meet at one level there).
            let mut pts: Vec<Vec<[f64; 2]>> = rs.iter().map(|r| r.pts.clone()).collect();
            let mut wander: Vec<Vec<f32>> = rs.iter().map(|r| r.wander.clone()).collect();
            let meets = roads::meeting_points(&mut pts, &mut wander);
            let class: Vec<roads::RoadClass> = rs.iter().map(|r| r.class).collect();
            // In the river valleys the terrain carves (a road along a valley side runs on it, not
            // on a dike above it), and over every river it crosses: clear of the water by a
            // bridge's clearance at both ends of the crossing (the profile ramps up to it). Where the
            // line clips a lake or the sea the road stands as clear of it, not on the floor beneath
            // (whose depth would drag the dry road either side down under the water).
            let deck_over = |p: &[f64; 2]| match t0.sample_water(p[0], p[1]) {
                w if w > hydro::DRY => (w + crate::model::consts::DECK_CLEARANCE_FT) as f64,
                _ => f64::MIN,
            };
            // (The hills at every other point of a line, eased across the ones between: a few hundred feet.)
            let over = |p: &[f64; 2]| hills(p[0], p[1]) - bare(p[0], p[1]);
            let terrain: Vec<Vec<f64>> = pts
                .iter()
                .map(|q| {
                    let n = q.len();
                    let mut up: Vec<f64> = q.iter().enumerate().map(|(k, p)| if k % 2 == 0 || k + 1 == n { over(p) } else { 0.0 }).collect();
                    for k in (1..n.saturating_sub(1)).step_by(2) {
                        let at = |i: usize| up[i];
                        up[k] = if k >= 3 && k + 3 < n { 0.5625 * (at(k - 1) + at(k + 1)) - 0.0625 * (at(k - 3) + at(k + 3)) } else { 0.5 * (at(k - 1) + at(k + 1)) };
                    }
                    q.iter().zip(&up).map(|(p, up)| t0.rivers.valley(bare(p[0], p[1]) + up, p[0], p[1]).max(deck_over(p))).collect()
                })
                .collect();
            let floor: Vec<Vec<f64>> = pts
                .iter()
                .zip(&class)
                .map(|(q, &c)| {
                    let mut floor: Vec<f64> = q.iter().map(deck_over).collect();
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
        t0.bluffs = Default::default();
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
        let mut t0 = T0 { height, water, coast, biome, cell_ft, landform: Grid::from_vec(0, 0, Vec::new()), relief: Default::default(), rivers: RiverNet::default(), roads, settlements: Vec::new(), pois: Vec::new(), base_pois: 0, created: Vec::new(), sketched: Vec::new(), made: Vec::new(), lanes: Vec::new(), sea_lanes: Vec::new(), ferries: Vec::new(), craters: Vec::new(), biome_seed, mips, ground_cache: Default::default(), islets: Default::default(), bluffs: Default::default(), signatures: Default::default(), own_signatures: Default::default(), chosen: Default::default(), great_trees: Default::default(), road_index: Default::default(), extra: None };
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
            rivers.settle(&t0.bare_sampler(lattice), cell_ft);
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

    /// The seed of what is laid over the land by place alone (`town::country`'s fields).
    pub fn land_seed(&self) -> u64 {
        self.biome_seed ^ 0x1a2d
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
    /// and wherever it is applied. Whether the ground of a town changed too: it was given another
    /// signature by hand (`Edits.signatures`), whose rock or terraces are the land's.
    pub fn apply_edits(&mut self, world: &World) -> bool {
        let anew = self.chosen != world.file.edits.signatures;
        if anew {
            self.chosen = world.file.edits.signatures.clone();
            self.signatures = Default::default();
            self.great_trees = Default::default();
            self.bluffs.forget_cities();
            self.made.clear();
        }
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
            self.created.push(CreatedSite { removed: c.removed, reach, under, bare: c.under.as_deref() == Some(crate::world::NOTHING_UNDER), spec });
        }
        self.lanes = if world.file.edits.streets.is_empty() { Vec::new() } else { made::lanes(world, self) };
        anew
    }

    /// The options of the sketch's sites (what lies beneath a ruin or an entrance), from the
    /// world file's strokes.
    fn sketch_sites(&mut self, world: &World) {
        self.sketched = (0..self.base_pois)
            .filter_map(|i| {
                let s = world.file.sketch.strokes.get(self.pois[i].stroke? as usize)?;
                Some((i, CreatedSite { removed: false, reach: crate::model::consts::SITE_REACH_FT, under: s.under.as_deref().and_then(crate::model::under::UnderKind::parse), bare: false, spec: Default::default() }))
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
}
