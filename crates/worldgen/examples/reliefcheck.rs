//! Dev tool: battlemap micro-relief per biome (v67 relief field, or `--legacy` the old stamps).
//! `cargo run --profile fast -p worldgen --example reliefcheck -- [--legacy] [seeds...]` (seeds 1-4 by default)
//! Per biome over sampled chunks: the relief alone (mean, std, max |ft|), the share of squares whose
//! grade from the relief alone passes a cliff face's (`cliff::CLIFF_SLOPE`) and bare rock's (0.9),
//! the share of dry squares drawn soft (edges bit 128), and each chunk's halo against its east and
//! south neighbours' own squares (seam mismatches over 0.01 ft, heights and water levels). Also
//! `iso%`: rock-grade squares with under two rock-grade 4-neighbours (per-square speckle); `fine`:
//! RMS of the relief minus its 4-neighbour mean (ft; busy fine shading); `rockS%`: squares drawn bare
//! rock in the chunk; `wet%`: squares under water in the chunk; `guar`: the battlemap guarantee's
//! failures (dry squares too far from cover, 32² windows short of cover or with one tier).

use std::collections::BTreeMap;
use worldgen::battlemap::relief_field::relief_patch;
use worldgen::battlemap::{HS, SQ};
use worldgen::core::rng::Pcg32;
use worldgen::core::tile::TileKey;
use worldgen::pipeline::Executor;
use worldgen::t0::biome::Biome;
use worldgen::{World, WorldFile};

/// `battlemap::cliff::CLIFF_SLOPE`.
const CLIFF_SLOPE: f64 = 1.2;
const ROCK_SLOPE: f64 = 0.9;
/// Spots per biome per seed.
const PER_BIOME: usize = 2;

#[derive(Default)]
struct Acc {
    chunks: usize,
    n: f64,
    sum: f64,
    sum2: f64,
    max: f64,
    cliff: f64,
    rock: f64,
    iso: f64,
    fine: f64,
    rock_s: f64,
    wet: f64,
    guar: usize,
    dry: f64,
    soft: f64,
    seams: usize,
    seam_max: f32,
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let legacy = args.iter().any(|a| a == "--legacy");
    let mut seeds: Vec<u32> = args.iter().filter_map(|a| a.parse().ok()).collect();
    if seeds.is_empty() {
        seeds = vec![1, 2, 3, 4];
    }
    println!("relief: {}", if legacy { "legacy stamps" } else { "v67 field" });
    let mut all: BTreeMap<&'static str, Acc> = BTreeMap::new();
    for &seed in &seeds {
        let mut f = WorldFile { seed, ..Default::default() };
        f.params.legacy_relief = legacy;
        let world = World::new(f).unwrap();
        let g = world.geom.clone();
        let mut ex = Executor::new(world);
        let size = g.tile_size_ft(g.max_level);
        let (nx, ny) = ((g.map_w_ft / size) as u32, (g.map_h_ft / size) as u32);
        let mut rng = Pcg32::new(0x5eed ^ seed as u64, 3);
        let mut taken: BTreeMap<&'static str, usize> = BTreeMap::new();
        for _ in 0..4000 {
            let (tx, ty) = (1 + rng.below(nx - 3), 1 + rng.below(ny - 3));
            let (cx, cy) = ((tx as f64 + 0.5) * size, (ty as f64 + 0.5) * size);
            let b = Biome::from_u8(ex.t0.sample_biome(cx, cy, ex.t0.biome_warp(cx, cy))[0]);
            if matches!(b, Biome::Ocean | Biome::Lake) {
                continue;
            }
            let t = taken.entry(b.name()).or_default();
            if *t >= PER_BIOME {
                continue;
            }
            *t += 1;
            let acc = all.entry(b.name()).or_default();
            acc.chunks += 1;
            let (gx0, gy0) = (tx as i64 * SQ as i64, ty as i64 * SQ as i64);
            // The relief alone over the chunk and a square round it (for the grade).
            let r = relief_patch(&ex.world, &ex.t0, gx0 - 1, gy0 - 1, HS, legacy);
            let rv = |i: usize, j: usize| r[j * HS + i] as f64;
            for j in 1..=SQ {
                for i in 1..=SQ {
                    let v = rv(i, j);
                    acc.n += 1.0;
                    acc.sum += v;
                    acc.sum2 += v * v;
                    acc.max = acc.max.max(v.abs());
                    let (gx, gy) = ((rv(i + 1, j) - rv(i - 1, j)) / 10.0, (rv(i, j + 1) - rv(i, j - 1)) / 10.0);
                    let gr = (gx * gx + gy * gy).sqrt();
                    acc.cliff += (gr >= CLIFF_SLOPE) as u8 as f64;
                    acc.rock += (gr >= ROCK_SLOPE) as u8 as f64;
                    let l = v - 0.25 * (rv(i + 1, j) + rv(i - 1, j) + rv(i, j + 1) + rv(i, j - 1));
                    acc.fine += l * l;
                }
            }
            let rock_at = |i: usize, j: usize| {
                let (gx, gy) = ((rv(i + 1, j) - rv(i - 1, j)) / 10.0, (rv(i, j + 1) - rv(i, j - 1)) / 10.0);
                (gx * gx + gy * gy).sqrt() >= ROCK_SLOPE
            };
            for j in 2..SQ {
                for i in 2..SQ {
                    if rock_at(i, j) {
                        let nb = [(i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)].iter().filter(|&&(a, b)| rock_at(a, b)).count();
                        acc.iso += (nb < 2) as u8 as f64;
                    }
                }
            }
            let a = ex.battlemap(TileKey::surface(g.max_level, tx, ty));
            for k in 0..SQ * SQ {
                acc.wet += (a.water_level[k] > a.height[k]) as u8 as f64;
                acc.rock_s += (a.surface[k] == worldgen::battlemap::Surface::Rock) as u8 as f64;
                if a.water_level[k] < a.height[k] {
                    acc.dry += 1.0;
                    acc.soft += (a.edges[k] & 128 != 0) as u8 as f64;
                }
            }
            acc.guar += guarantee_failures(&a);
            // Seams: A's halo against its east and south neighbours' own squares, and theirs against A's.
            let own = |c: &worldgen::battlemap::Chunk, i: usize, j: usize| c.height[j * SQ + i];
            for (ox, oy) in [(1u32, 0u32), (0, 1)] {
                let b = ex.battlemap(TileKey::surface(g.max_level, tx + ox, ty + oy));
                for k in 0..SQ {
                    let pairs = if ox == 1 {
                        [(a.halo_height[(k + 1) * HS + HS - 1], own(&b, 0, k)), (b.halo_height[(k + 1) * HS], own(&a, SQ - 1, k)), (a.halo_water[(k + 1) * HS + HS - 1], b.water_level[k * SQ]), (b.halo_water[(k + 1) * HS], a.water_level[k * SQ + SQ - 1])]
                    } else {
                        [(a.halo_height[(HS - 1) * HS + k + 1], own(&b, k, 0)), (b.halo_height[k + 1], own(&a, k, SQ - 1)), (a.halo_water[(HS - 1) * HS + k + 1], b.water_level[k]), (b.halo_water[k + 1], a.water_level[(SQ - 1) * SQ + k])]
                    };
                    for (h, o) in pairs {
                        let d = (h - o).abs();
                        acc.seam_max = acc.seam_max.max(d);
                        acc.seams += (d > 0.01) as usize;
                    }
                }
            }
        }
    }
    println!("{:<22} {:>3} {:>6} {:>6} {:>6} {:>7} {:>6} {:>6} {:>6} {:>6} {:>6} {:>6} {:>5} {:>7}", "biome", "n", "mean", "std", "max", "cliff%", "rock%", "iso%", "fine", "rockS%", "wet%", "soft%", "seam", "seamMax");
    let mut tot = Acc::default();
    for (name, a) in &all {
        let mean = a.sum / a.n;
        let std = (a.sum2 / a.n - mean * mean).max(0.0).sqrt();
        println!(
            "{name:<22} {:>3} {mean:>6.2} {std:>6.2} {:>6.1} {:>7.3} {:>6.2} {:>6.1} {:>6.3} {:>6.2} {:>6.1} {:>6.1} {:>5} {:>7.3}",
            a.chunks,
            a.max,
            100.0 * a.cliff / a.n,
            100.0 * a.rock / a.n,
            100.0 * a.iso / a.rock.max(1.0),
            (a.fine / a.n).sqrt(),
            100.0 * a.rock_s / a.n,
            100.0 * a.wet / a.n,
            100.0 * a.soft / a.dry.max(1.0),
            a.seams,
            a.seam_max
        );
        if a.guar > 0 {
            println!("  {name}: {} guarantee failures", a.guar);
        }
        tot.seams += a.seams;
        tot.seam_max = tot.seam_max.max(a.seam_max);
    }
    println!("seam mismatches {} (max {:.3} ft)", tot.seams, tot.seam_max);
}

/// The battlemap guarantee's checks (as `tests/vital/battlemap.rs`, without the castle yard cases).
fn guarantee_failures(c: &worldgen::battlemap::Chunk) -> usize {
    use worldgen::battlemap as bm;
    const W: usize = 32;
    let dry: Vec<bool> = (0..SQ * SQ).map(|k| c.water_level[k] <= c.height[k] && !matches!(c.surface[k], bm::Surface::Planks | bm::Surface::Lava)).collect();
    let dist = bm::cover_distance(c);
    let mut bad = (0..SQ * SQ).filter(|&k| dry[k] && dist[k] > bm::cover_gap(c, k)).count();
    for wy in (0..=SQ - W).step_by(8) {
        for wx in (0..=SQ - W).step_by(8) {
            let in_w = |ox: f32, oy: f32| ox >= wx as f32 && ox < (wx + W) as f32 && oy >= wy as f32 && oy < (wy + W) as f32;
            let (mut wet, mut tmin, mut tmax) = (0, i16::MAX, i16::MIN);
            for yy in wy..wy + W {
                for xx in wx..wx + W {
                    let k = yy * SQ + xx;
                    wet += !dry[k] as usize;
                    if dry[k] {
                        tmin = tmin.min(c.tier[k]);
                        tmax = tmax.max(c.tier[k]);
                    }
                }
            }
            if wet * 2 >= W * W {
                continue;
            }
            let cover = c.objects.iter().filter(|o| bm::info(o.kind as u16).cover >= 1 && in_w(o.x, o.y)).count() + (0..W * W).filter(|&q| c.building[(wy + q / W) * SQ + wx + q % W] != 0).count().min(1);
            bad += (cover < 3 && !bm::works_cover(c, wx, wy)) as usize + (tmax <= tmin) as usize;
        }
    }
    bad
}
