//! Dev tool: the climate the map's weather reads (`gazetteer::climate_json`) at one point of each
//! biome in a few worlds. `cargo run --profile fast -p worldgen --example climatecheck -- [seeds...]`
use worldgen::pipeline::Executor;
use worldgen::{World, WorldFile};

fn main() {
    let mut seeds: Vec<u32> = std::env::args().skip(1).filter_map(|a| a.parse().ok()).collect();
    if seeds.is_empty() {
        seeds = vec![1, 2, 3];
    }
    for seed in seeds {
        let world = World::new(WorldFile { seed, ..Default::default() }).unwrap();
        let ex = Executor::new(world);
        let t0 = &ex.t0;
        let (w, h, cell) = (t0.height.w, t0.height.h, t0.cell_ft);
        println!("seed {seed}");
        let mut seen = std::collections::BTreeSet::new();
        for j in (0..h).step_by(7) {
            for i in (0..w).step_by(7) {
                let (x, y) = (i as f64 * cell, j as f64 * cell);
                let c = worldgen::gazetteer::climate_json(&ex.world, t0, x, y);
                let v: serde_json::Value = serde_json::from_str(&c).unwrap();
                let b = v["biome"].as_str().unwrap().to_string();
                if seen.insert(b) {
                    println!("  {c}");
                }
            }
        }
    }
}
