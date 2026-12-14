//! Dev tool: the hag's huts of a few worlds (`PoiKind::HagHut`): where each stands, its name, its
//! building's floor against the battlemap's ground round it (squares 1-3 out from its walls), and
//! whether its interior has its cauldron.
//! `cargo run --profile fast -p worldgen --example hutcheck -- [seeds...]` (seeds 1-6 by default)
//! `POI=<d>` sets "Ruins & sites" (`poi_density`); `KIND=<kind>` checks another kind's buildings instead
//! (`tower`, `ruin`, `mine`, `waystation`, `druid_grove`, `hideout`, `mausoleum`, `monastery`, `hermitage`);
//! `OFFROAD=1` leaves road squares out of the ground round it; `AGENT=1` also prints what an agent reads (mapd: `search "hut"`, `get` and `position` of the first hut).

use worldgen::battlemap::SQ;
use worldgen::core::tile::TileKey;
use worldgen::pipeline::Executor;
use worldgen::t0::settle::PoiKind;
use worldgen::town::geom::{centroid, contains, seg_dist};
use worldgen::{World, WorldFile};

fn main() {
    let mut seeds: Vec<u32> = std::env::args().skip(1).filter_map(|a| a.parse().ok()).collect();
    if seeds.is_empty() {
        seeds = (1..=6).collect();
    }
    for seed in seeds {
        let mut f = WorldFile { seed, ..Default::default() };
        if let Ok(d) = std::env::var("POI") {
            f.params.poi_density = d.parse().unwrap();
        }
        let world = World::new(f).unwrap();
        let g = world.geom.clone();
        let mut ex = Executor::new(world);
        let n = ex.t0.settlements.len();
        let names = ex.t0.extra.as_ref().unwrap().overlay.features.clone();
        let want = std::env::var("KIND").map_or(PoiKind::HagHut, |k| PoiKind::parse(&k));
        let huts: Vec<usize> = (0..ex.t0.base_pois).filter(|&k| ex.t0.pois[k].kind == want).collect();
        println!("seed {seed}: {} settlements, {} sites, {} of the kind", n, ex.t0.base_pois, huts.len());
        // What an agent sees (mapd's reads): the search, and the first hut's site and building.
        if std::env::var("AGENT").is_ok() {
            let q = std::env::var("SEARCH").unwrap_or("hut".into());
            let hits = worldgen::agent::search(&ex.world, &ex.t0, &q, None, 20, false);
            println!("  search {q:?}: {hits}");
            if let Some(&k) = huts.first() {
                let f = names.iter().find(|f| (f.x - ex.t0.pois[k].x).abs() < 1.0 && (f.y - ex.t0.pois[k].y).abs() < 1.0).unwrap();
                for id in [f.id.clone(), format!("b:{}:0", n + k)] {
                    println!("  get {id}: {}", worldgen::agent::get(&ex.world, &ex.t0, &id).map_or("NONE".into(), |v| v.to_string()));
                    println!("  position {id}: {:?}", worldgen::agent::position(&ex.world, &ex.t0, &id));
                }
            }
        }
        for k in huts {
            let li = n + k;
            let l = worldgen::town::layout(&ex.world, &ex.t0, li);
            let name = names.iter().find(|f| (f.x - ex.t0.pois[k].x).abs() < 1.0 && (f.y - ex.t0.pois[k].y).abs() < 1.0).map_or("?".to_string(), |f| f.name.clone());
            let look = worldgen::town::lone::look(ex.t0.pois[k].seed);
            println!("  #{li} {name}: look {look}, {} buildings, {} props, {} ways down, {} yards", l.buildings.len(), l.props.len(), l.entrances.len(), l.yards.len());
            for b in &l.buildings {
            let c = centroid(&b.poly);
            let size = g.tile_size_ft(g.max_level);
            let (tx, ty) = ((c[0] / size) as u32, (c[1] / size) as u32);
            let ch = ex.battlemap(TileKey::surface(g.max_level, tx, ty));
            let sq = worldgen::battlemap::SQUARE_FT;
            let (ox, oy) = (tx as f64 * size, ty as f64 * size);
            let (mut ring, mut wet, mut under) = (Vec::new(), 0, Vec::new());
            for j in 0..SQ {
                for i in 0..SQ {
                    let p = [ox + (i as f64 + 0.5) * sq, oy + (j as f64 + 0.5) * sq];
                    let q = j * SQ + i;
                    if contains(&b.poly, p) {
                        under.push(ch.height[q]);
                        continue;
                    }
                    let d = (0..b.poly.len()).map(|e| seg_dist(p, b.poly[e], b.poly[(e + 1) % b.poly.len()])).fold(f64::MAX, f64::min);
                    if d <= 3.0 * sq {
                        if std::env::var("OFFROAD").is_ok() && ch.surface[q].is_road() {
                            continue;
                        }
                        ring.push(ch.height[q] - b.pad_ft);
                        wet += (ch.water_level[q] > ch.height[q]) as usize;
                    }
                }
            }
            let mean = ring.iter().sum::<f32>() / ring.len().max(1) as f32;
            let (lo, hi) = (ring.iter().copied().fold(f32::MAX, f32::min), ring.iter().copied().fold(f32::MIN, f32::max));
            let inside = worldgen::interior::generate(&ex.world, &ex.t0, li, b.id as usize);
            let cauldron = inside.as_ref().is_some_and(|it| it.levels.iter().any(|lv| lv.furniture.iter().any(|f| f.kind == "cauldron")));
            if !cauldron && std::env::var("GRID").is_ok() && let Some(it) = &inside {
                let lv = &it.levels[it.entry_level];
                println!("    entry {} of {}, {}x{}, stairs {:?}, {} rooms, furniture {:?}", it.entry_level, it.levels.len(), it.nx, it.ny, it.stairs, lv.rooms.len(), lv.furniture.iter().map(|f| (f.kind, f.x, f.y, f.w, f.h)).collect::<Vec<_>>());
                for y in 0..it.ny {
                    println!("      {}", (0..it.nx).map(|x| { let c = lv.cells[y * it.nx + x]; if c < 0 { '#' } else { (b'0' + c as u8) as char } }).collect::<String>());
                }
            }
            println!(
                "    b:{li}:{} {name} ({} corners, roof {:?}/{:?}): at fx {:.5} fy {:.5}, floor {:.1} ft, ground 1-3 sq out {mean:+.2} ({lo:+.2}..{hi:+.2}) ft, {wet}/{} wet, {} squares under its roof (at floor {:+.1}), {} props, cauldron {cauldron}",
                b.id,
                b.poly.len(),
                b.material,
                b.shape,
                c[0] / g.map_w_ft,
                c[1] / g.map_h_ft,
                b.pad_ft,
                ring.len(),
                under.len(),
                under.iter().sum::<f32>() / under.len().max(1) as f32 - b.pad_ft,
                l.props.len()
            );
            }
        }
    }
}
