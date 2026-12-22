//! QA: the local bluffs (`lod::bluffs`) per seed: how many, by the land's hilliness, their sizes,
//! how near towns they come, and the ones by the biggest towns (map fractions to look at). Then
//! tile seams (halo mismatches, must be 0) at every level that shows them, round a few.
//! `cargo run --profile fast -p worldgen --example bluffcheck -- [seeds]`

use worldgen::core::tile::{HALO, TILE_N, TileKey};
use worldgen::lod::{bluffs, terrain_refine::padded_index};
use worldgen::pipeline::Executor;
use worldgen::{World, WorldFile, t0::T0};

fn main() {
    let a: Vec<u32> = std::env::args().skip(1).filter_map(|s| s.parse().ok()).collect();
    let rug = std::env::var("RUG").ok().and_then(|v| v.parse().ok()).unwrap_or(1.0);
    for seed in if a.is_empty() { vec![1, 2, 3] } else { a } {
        let mut file = WorldFile { seed, ..Default::default() };
        file.params.ruggedness = rug;
        let world = World::new(file).unwrap();
        let g = world.geom.clone();
        let t0 = T0::generate(&world);
        let start = std::time::Instant::now();
        let all = bluffs::in_rect(&world, &t0, [0.0, 0.0, g.map_w_ft, g.map_h_ft], 0.0);
        let took = start.elapsed();
        let sea = world.params().sea_level_ft;
        let land = t0.height.data.iter().filter(|&&h| h as f64 > sea).count() as f64 * (t0.cell_ft / 5280.0) * (t0.cell_ft / 5280.0);
        let share = |f: &dyn Fn(&bluffs::Bluff) -> bool| 100 * all.iter().filter(|b| f(b)).count() / all.len().max(1);
        println!(
            "seed {seed} rug {rug}: {} bluffs, one in {:.1} sq mi of land, settled in {took:.0?} | crags {}% | over 1 mi {}%, over 2 mi {}% | rise under 120 ft {}%, over 250 ft {}%",
            all.len(),
            land / all.len().max(1) as f64,
            share(&|b| b.bend >= 0.8),
            share(&|b| b.len > 5280.0),
            share(&|b| b.len > 10560.0),
            share(&|b| b.rise < 120.0),
            share(&|b| b.rise > 250.0)
        );
        // Land by how many bluffs stand within five miles of a place.
        let (mut none, mut few, mut many) = (0, 0, 0);
        for s in &t0.settlements {
            let n = all.iter().filter(|b| (b.at[0] - s.x).hypot(b.at[1] - s.y) < 3.0 * 5280.0).count();
            *(if n == 0 { &mut none } else if n < 3 { &mut few } else { &mut many }) += 1;
        }
        println!("  settlements with bluffs within 3 mi: none {none}, one or two {few}, three or more {many}");
        let mut towns: Vec<_> = t0.settlements.iter().collect();
        towns.sort_by_key(|s| std::cmp::Reverse(s.population));
        for s in towns.iter().take(40).filter_map(|s| {
            let b = all.iter().filter(|b| b.rise > 140.0).min_by(|a, b| (a.at[0] - s.x).hypot(a.at[1] - s.y).total_cmp(&(b.at[0] - s.x).hypot(b.at[1] - s.y)))?;
            let d = (b.at[0] - s.x).hypot(b.at[1] - s.y);
            (d < 2.5 * 5280.0).then(|| format!("pop {} at {:.6} {:.6}: {:.0} ft high, {:.1} mi long, {:.1} mi off", s.population, s.x / g.map_w_ft, s.y / g.map_h_ft, b.rise, b.len / 5280.0, d / 5280.0))
        }).take(5) {
            println!("  {s}");
        }
        let mut ex = Executor::new(world);
        let (h, n) = (HALO as i64, TILE_N as i64);
        let (mut bad, mut steep) = (0, 0f64);
        for b in all.iter().step_by((all.len() / 3).max(1)).take(3) {
            for level in (0..=g.max_level).filter(|&l| g.spacing_ft(l) <= 2.0 * bluffs::MAX_SPACING_FT) {
                let (size, s) = (g.tile_size_ft(level), g.spacing_ft(level));
                // (The tile corner nearest the cliff's middle, so the seams cross it.)
                let (x, y) = (((b.at[0] / size).round() as u32).max(1) - 1, ((b.at[1] / size).round() as u32).max(1) - 1);
                let a = ex.terrain(TileKey::surface(level, x, y)).padded.clone();
                let right = ex.terrain(TileKey::surface(level, x + 1, y)).padded.clone();
                let below = ex.terrain(TileKey::surface(level, x, y + 1)).padded.clone();
                for j in -h..=n + h {
                    for d in -h..=h {
                        if std::env::var("SEAMDBG").is_ok() {
                            for (way, p, q) in [("right", (n + d, j), right[padded_index(d, j)]), ("below", (j, n + d), below[padded_index(j, d)])] {
                                let v = a[padded_index(p.0, p.1)];
                                if v.to_bits() != q.to_bits() {
                                    let at = [(x as i64 * n + p.0) as f64 * s, (y as i64 * n + p.1) as f64 * s];
                                    let river = worldgen::lod::rivers::surface_near(&ex.t0.rivers, at[0], at[1], 3000.0, ex.t0.cell_ft);
                                    println!("    level {level} ({s} ft) {way} {p:?} at {at:.0?}: {v} vs {q}, river near {river:?}, bluff {:.0?} reach {:.0}", b.at, b.reach());
                                }
                            }
                        }
                        bad += (a[padded_index(n + d, j)].to_bits() != right[padded_index(d, j)].to_bits()) as usize;
                        bad += (a[padded_index(j, n + d)].to_bits() != below[padded_index(j, d)].to_bits()) as usize;
                    }
                }
                for k in 0..n * n {
                    let (i, j) = (k % n, k / n);
                    let v = a[padded_index(i, j)];
                    steep = steep.max(((a[padded_index(i + 1, j)] - v) as f64).hypot((a[padded_index(i, j + 1)] - v) as f64) / s);
                }
            }
        }
        println!("  seam mismatches {bad}, steepest grade {steep:.1}");
    }
}
