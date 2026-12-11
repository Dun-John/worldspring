//! Dev tool: battlemap micro-relief per biome (v67 relief field, or `--legacy` the old stamps).
//! `cargo run --profile fast -p worldgen --example reliefcheck -- [--legacy] [seeds...]` (seeds 1-4 by default)
//! Per biome over sampled chunks: the relief alone (mean, std, max |ft|), the share of squares whose
//! grade from the relief alone passes a cliff face's (`cliff::CLIFF_SLOPE`) and bare rock's (0.9),
//! the share of dry squares drawn soft (edges bit 128), and each chunk's halo against its east and
//! south neighbours' own squares (seam mismatches over 0.01 ft, heights and water levels), and the
//! soft bit's flips across those edges against one row in (equal when the mask is chunk-blind). Also
//! `iso%`: rock-grade squares with under two rock-grade 4-neighbours (per-square speckle); `fine`:
//! RMS of the relief minus its 4-neighbour mean (ft; busy fine shading); `rockS%`: squares drawn bare
//! rock in the chunk; `wet%`: squares under water in the chunk; `guar`: the battlemap guarantee's
//! failures (dry squares too far from cover, 32² windows short of cover or with one tier).
//! Per biome too: `flat32` (32² windows whose relief spans under 5 ft: where the guarantee raises a
//! knoll), rock-grade patches and those 14+ squares long (ribbons), each swamp chunk's wet%, and a
//! swamp's water share at full weight over 128² windows (the prevalence mask's spread).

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
    /// Soft bit (128) flips between dry neighbours: across a chunk edge, and one row in from it
    /// ([flips, pairs] each; a mask that sees less past the edge flips more across it).
    soft_seam: [f64; 2],
    soft_inner: [f64; 2],
    /// Per chunk: its wet share (%).
    wets: Vec<f64>,
    /// 32² windows (stride 16) whose relief spans under 5 ft, and all windows.
    flat_w: f64,
    wins: f64,
    /// Rock-grade patches (4-connected) and those whose bounding box runs 14 squares or more.
    patches: f64,
    ribbons: f64,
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
            for wy in (1..=SQ + 1 - 32).step_by(16) {
                for wx in (1..=SQ + 1 - 32).step_by(16) {
                    let (mut lo, mut hi) = (f64::MAX, f64::MIN);
                    for q in 0..32 * 32 {
                        let v = rv(wx + q % 32, wy + q / 32);
                        lo = lo.min(v);
                        hi = hi.max(v);
                    }
                    acc.wins += 1.0;
                    acc.flat_w += (hi - lo < 5.0) as u8 as f64;
                }
            }
            let mut seen = vec![false; HS * HS];
            for j in 1..SQ {
                for i in 1..SQ {
                    if seen[j * HS + i] || !rock_at(i, j) {
                        continue;
                    }
                    let (mut st, mut b) = (vec![(i, j)], [i, j, i, j]);
                    seen[j * HS + i] = true;
                    while let Some((x, y)) = st.pop() {
                        b = [b[0].min(x), b[1].min(y), b[2].max(x), b[3].max(y)];
                        for (a, c) in [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)] {
                            if (1..SQ).contains(&a) && (1..SQ).contains(&c) && !seen[c * HS + a] && rock_at(a, c) {
                                seen[c * HS + a] = true;
                                st.push((a, c));
                            }
                        }
                    }
                    acc.patches += 1.0;
                    acc.ribbons += ((b[2] - b[0]).max(b[3] - b[1]) + 1 >= 14) as u8 as f64;
                }
            }
            let a = ex.battlemap(TileKey::surface(g.max_level, tx, ty));
            acc.wets.push(100.0 * (0..SQ * SQ).filter(|&k| a.water_level[k] > a.height[k]).count() as f64 / (SQ * SQ) as f64);
            for k in 0..SQ * SQ {
                acc.wet += (a.water_level[k] > a.height[k]) as u8 as f64;
                acc.rock_s += (a.surface[k] == worldgen::battlemap::Surface::Rock) as u8 as f64;
                if a.water_level[k] < a.height[k] {
                    acc.dry += 1.0;
                    acc.soft += (a.edges[k] & 128 != 0) as u8 as f64;
                }
            }
            acc.guar += guarantee_failures(&a);
            // Soft bit across the east and south edges against the pair one row in.
            let soft_dry = |c: &worldgen::battlemap::Chunk, i: usize, j: usize| (c.water_level[j * SQ + i] < c.height[j * SQ + i]).then_some(c.edges[j * SQ + i] & 128 != 0);
            for (ox, oy) in [(1u32, 0u32), (0, 1)] {
                let b = ex.battlemap(TileKey::surface(g.max_level, tx + ox, ty + oy));
                for k in 0..SQ {
                    let (p, q, r) = if ox == 1 { ((SQ - 2, k), (SQ - 1, k), (0, k)) } else { ((k, SQ - 2), (k, SQ - 1), (k, 0)) };
                    if let (Some(x), Some(y), Some(z)) = (soft_dry(&a, p.0, p.1), soft_dry(&a, q.0, q.1), soft_dry(&b, r.0, r.1)) {
                        acc.soft_inner[0] += (x != y) as u8 as f64;
                        acc.soft_inner[1] += 1.0;
                        acc.soft_seam[0] += (y != z) as u8 as f64;
                        acc.soft_seam[1] += 1.0;
                    }
                }
            }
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
        let mut w = a.wets.clone();
        w.sort_by(f64::total_cmp);
        println!(
            "  flat32 {:.0}%  rock patches/chunk {:.1} (ribbons >= 14 sq {:.1})  wet% per chunk {}",
            100.0 * a.flat_w / a.wins.max(1.0),
            a.patches / a.chunks as f64,
            a.ribbons / a.chunks as f64,
            if name.contains("wamp") { w.iter().map(|v| format!("{v:.0}")).collect::<Vec<_>>().join(" ") } else { String::from("-") }
        );
        if a.guar > 0 {
            println!("  {name}: {} guarantee failures", a.guar);
        }
        tot.seams += a.seams;
        tot.seam_max = tot.seam_max.max(a.seam_max);
        for i in 0..2 {
            tot.soft_seam[i] += a.soft_seam[i];
            tot.soft_inner[i] += a.soft_inner[i];
        }
    }
    println!("seam mismatches {} (max {:.3} ft)", tot.seams, tot.seam_max);
    println!(
        "soft bit flips between dry neighbours: across chunk edges {:.2}% ({} pairs), one row in {:.2}%",
        100.0 * tot.soft_seam[0] / tot.soft_seam[1].max(1.0),
        tot.soft_seam[1],
        100.0 * tot.soft_inner[0] / tot.soft_inner[1].max(1.0)
    );
    // A swamp's water share at full weight over 128² windows (the prevalence mask's spread).
    let mut rng = Pcg32::new(7, 3);
    let rseed = worldgen::battlemap::relief_field::relief_seed(&World::new(WorldFile { seed: seeds[0], ..Default::default() }).unwrap());
    let mut sh: Vec<f64> = (0..200)
        .map(|_| {
            let (x0, y0) = (rng.range(0.0, 1e5), rng.range(0.0, 1e5));
            (0..64 * 64).filter(|q| worldgen::battlemap::relief_field::pool_at(rseed, x0 + (q % 64 * 2) as f64 + 0.5, y0 + (q / 64 * 2) as f64 + 0.5, 1.0) > 0.5).count() as f64 / 40.96
        })
        .collect();
    sh.sort_by(f64::total_cmp);
    println!("swamp water % per 128^2 window at full weight: p10 {:.0} p50 {:.0} p90 {:.0} mean {:.0}", sh[20], sh[100], sh[180], sh.iter().sum::<f64>() / 200.0);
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
