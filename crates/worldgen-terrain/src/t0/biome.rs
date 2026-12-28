//! Biomes from climate (a weighted Whittaker diagram) plus terrain overrides: alpine and ice
//! on high ground, swamps on flat wet floodplains and lake margins, volcanic waste around
//! active volcanoes, salt flats in dry basins (blighted woods and ashlands are only painted).
//! Each cell keeps its two best climate biomes and a blend factor so the renderer can draw
//! ecotones instead of hard borders.

use super::climate::Climate;
use super::hydro::{Hydro, LakeKind, NO_LAKE};
use crate::World;
use crate::core::noise::smoothstep;
pub use crate::model::biome::{Biome, ALL};

/// Whittaker climate niches: (biome, mean °C, annual mm, spread °C, spread mm).
const NICHES: [(Biome, f64, f64, f64, f64); 11] = [
    (Biome::Tundra, -7.0, 300.0, 5.0, 400.0),
    (Biome::Taiga, 0.5, 600.0, 4.5, 450.0),
    (Biome::TemperateForest, 11.0, 1050.0, 6.5, 550.0),
    (Biome::TemperateRainforest, 10.0, 2400.0, 5.0, 700.0),
    (Biome::Grassland, 13.0, 500.0, 6.0, 170.0),
    (Biome::Steppe, 8.0, 330.0, 7.0, 140.0),
    (Biome::ColdDesert, 6.0, 130.0, 7.0, 120.0),
    (Biome::HotDesert, 23.0, 100.0, 5.0, 120.0),
    (Biome::Savanna, 25.0, 800.0, 3.5, 330.0),
    (Biome::Jungle, 26.0, 2300.0, 4.0, 800.0),
    (Biome::Grassland, 20.0, 560.0, 4.0, 160.0),
];

/// Lowland this cold (mean °C) lies under snow the year round (`Biome::Ice`); high ground is alpine till it is colder.
const SNOW_C: f64 = -4.0;

pub struct Volcanic {
    /// (cell x, cell y, radius in cells) of active volcanoes.
    pub vents: Vec<(f64, f64, f64)>,
}

/// Packed per cell: primary | secondary << 8 | blend(0..255) << 16.
pub fn classify(world: &World, w: usize, h: usize, cell_ft: f64, height: &[f64], land: &[bool], clim: &Climate, hydro: &Hydro, volcanic: &Volcanic) -> Vec<u32> {
    let p = world.params();
    let sea = p.sea_level_ft;
    let weights: Vec<f64> = NICHES.iter().map(|n| p.biome_weight(n.0.name())).collect();
    let swamp_w = p.biome_weight("swamp");
    let noise = world.stream("t0.biome.noise");
    let n = w * h;
    let mut out = vec![0u32; n];

    // Near-river / lake wetness for swamps, spread a few miles by a cheap dilation (and the
    // niches' noise, in miles too).
    let k_cell = crate::core::tile::cell_scale(cell_ft);
    let (spread, fade) = ((crate::core::round(3.0 / k_cell) as usize).max(1), libm::pow(0.7, k_cell.min(1.0)) as f32);
    let mut wet = vec![0.0f32; n];
    for i in 0..n {
        if hydro.lake_of[i] != NO_LAKE {
            wet[i] = 1.0;
        } else if land[i] {
            wet[i] = (libm::log10(hydro.discharge[i].max(1.0) as f64) as f32 - 4.5).clamp(0.0, 1.0);
        }
    }
    for _ in 0..spread {
        let prev = wet.clone();
        for j in 1..h - 1 {
            for i in 1..w - 1 {
                let k = j * w + i;
                let m = prev[k - 1].max(prev[k + 1]).max(prev[k - w]).max(prev[k + w]);
                wet[k] = prev[k].max(m * fade);
            }
        }
    }

    let mut niche_noise = crate::core::noise::Fbm::new(noise, 3, 2.0, 0.5);
    let mut lobes = crate::core::noise::Fbm::new(noise ^ 0x10be, 3, 2.0, 0.5);
    let mut ragged = crate::core::noise::Fbm::new(noise ^ 0x5a6e, 3, 2.0, 0.5);
    for k in 0..n {
        let (i, j) = (k % w, k / w);
        if !land[k] {
            out[k] = Biome::Ocean as u32;
            continue;
        }
        if hydro.lake_of[k] != NO_LAKE {
            let lake = &hydro.lakes[hydro.lake_of[k] as usize];
            out[k] = if lake.kind == LakeKind::SaltFlat { Biome::SaltFlat } else { Biome::Lake } as u32;
            continue;
        }
        let t = clim.temp[k] as f64;
        let pr = clim.precip[k] as f64;
        let nz = niche_noise.at(i as f64 * k_cell / 7.0, j as f64 * k_cell / 7.0);
        // Snowlines and the like stay ragged on fine cells, where the niches' noise is smooth.
        let edge = if k_cell < 1.0 { nz + (1.0 - k_cell) * 0.8 * ragged.at(i as f64 / 4.0, j as f64 / 4.0) } else { nz };

        // Climate niches: best two by weighted score.
        let mut score = [0.0f64; ALL.len()];
        for (idx, &(b, tc, pc, st, sp)) in NICHES.iter().enumerate() {
            let dt = (t - tc) / st;
            let dp = (pr - pc) / sp;
            let s = weights[idx] * libm::exp(-(dt * dt + dp * dp));
            score[b as usize] = score[b as usize].max(s);
        }
        let (mut first, mut second) = ((Biome::Grassland as usize, 0.0), (Biome::Grassland as usize, 0.0));
        for (b, &s) in score.iter().enumerate() {
            if s > first.1 {
                second = first;
                first = (b, s);
            } else if s > second.1 {
                second = (b, s);
            }
        }
        let mut b1 = Biome::from_u8(first.0 as u8);
        let mut b2 = Biome::from_u8(second.0 as u8);
        if first.1 <= 0.0 {
            // Every plausible biome is disabled by weights: fall back by temperature.
            b1 = if t < 0.0 { Biome::Tundra } else { Biome::Grassland };
            b2 = b1;
        }
        let mut blend = if first.1 > 0.0 { second.1 / (first.1 + second.1) } else { 0.0 };

        // Terrain overrides.
        let above = height[k] - sea;
        let slope = local_slope(w, h, height, i, j, cell_ft);
        let override_to = if t < if above > 5_500.0 { -10.0 } else { SNOW_C } + 2.0 * edge && p.biome_weight("ice") > 0.0 {
            Some(Biome::Ice)
        } else if t < 3.0 + 2.0 * edge && above > 5_500.0 && p.biome_weight("alpine") > 0.0 {
            Some(Biome::Alpine)
        } else if volcanic.vents.iter().any(|&(vx, vy, r)| {
            // Lobed as flows run out from it, at any size of cone or cell.
            let (dx, dy) = (i as f64 - vx, j as f64 - vy);
            let d = crate::core::sqrt(dx * dx + dy * dy);
            if d >= 1.3 * r {
                return false;
            }
            let (ca, sa) = if d > 0.0 { (dx / d, dy / d) } else { (1.0, 0.0) };
            let lobe = lobes.at(vx + 2.2 * ca, vy + 2.2 * sa) + 0.25 * nz;
            d < r * (0.8 + 0.4 * lobe)
        }) && p.biome_weight("volcanic") > 0.0
        {
            Some(Biome::Volcanic)
        } else {
            let flat = 1.0 - smoothstep(0.002, 0.01, slope);
            let score = wet[k] as f64 * flat * smoothstep(700.0, 1300.0, pr) * smoothstep(0.0, 4.0, t) * swamp_w;
            (score + 0.25 * nz > 0.55).then_some(Biome::Swamp)
        };
        if let Some(o) = override_to {
            b2 = b1;
            b1 = o;
            blend = 0.0;
        }
        let blend_byte = ((blend * 2.0).min(1.0) * 255.0) as u32;
        out[k] = b1 as u32 | (b2 as u32) << 8 | blend_byte << 16;
    }
    out
}

pub fn local_slope(w: usize, h: usize, height: &[f64], i: usize, j: usize, cell_ft: f64) -> f64 {
    let at = |x: usize, y: usize| height[y.min(h - 1) * w + x.min(w - 1)];
    let gx = (at(i + 1, j) - at(i.saturating_sub(1), j)) / (2.0 * cell_ft);
    let gy = (at(i, j + 1) - at(i, j.saturating_sub(1))) / (2.0 * cell_ft);
    crate::core::sqrt(gx * gx + gy * gy)
}

/// Where snow lies on tundra: soft patches of snow and of grass, a pure function of world position
/// (ft) and the world's seed, sized so a battlemap's view (a few hundred feet) holds several of
/// each. Battlemaps lay `Surface::Snow` where it passes `TUNDRA_SNOW_AT`; the map shows none (its
/// tundra is one painted grass texture). Value noise on a turned lattice, its coordinates warped
/// twice so outlines wind; three octaves (115, 48 and 18 ft), the later ones only looked up where
/// they can still decide it. About half the tundra.
pub fn tundra_snow(seed: u32, x: f64, y: f64) -> bool {
    let (mut rx, mut ry) = (0.8 * x - 0.6 * y, 0.6 * x + 0.8 * y);
    let s = |k: u32| snow_hash(seed.wrapping_add(k.wrapping_mul(0x632b_e5ab)));
    let (wx, wy) = (snow_noise(rx / 200.0, ry / 200.0, s(1)), snow_noise(rx / 200.0, ry / 200.0, s(2)));
    rx += 55.0 * (wx - 0.5);
    ry += 55.0 * (wy - 0.5);
    let (wx, wy) = (snow_noise(rx / 40.0, ry / 40.0, s(3)), snow_noise(rx / 40.0, ry / 40.0, s(4)));
    rx += 12.0 * (wx - 0.5);
    ry += 12.0 * (wy - 0.5);
    // (The noise is 0..1: `v` only grows, by no more than the weights left.)
    let v = 0.55 * snow_noise(rx / 115.0, ry / 115.0, s(5));
    if v >= TUNDRA_SNOW_AT || v + 0.3 + 0.15 < TUNDRA_SNOW_AT {
        return v >= TUNDRA_SNOW_AT;
    }
    let v = v + 0.3 * snow_noise(rx / 48.0, ry / 48.0, s(6));
    if v >= TUNDRA_SNOW_AT || v + 0.15 < TUNDRA_SNOW_AT {
        return v >= TUNDRA_SNOW_AT;
    }
    v + 0.15 * snow_noise(rx / 18.0, ry / 18.0, s(7)) >= TUNDRA_SNOW_AT
}

/// The pattern of `tundra_snow` at or over this: snow.
const TUNDRA_SNOW_AT: f64 = 0.5;

/// Whether snow lies on a taiga's floor at (x, y) ft: as `tundra_snow`, but small patches (most under 50 ft
/// across) on about 6% of it (the user, 2026-12-28: "similar to tundra but much less").
pub fn taiga_snow(seed: u32, x: f64, y: f64) -> bool {
    let (mut rx, mut ry) = (0.8 * x - 0.6 * y, 0.6 * x + 0.8 * y);
    let s = |k: u32| snow_hash(seed.wrapping_add(k.wrapping_mul(0x632b_e5ab)));
    let (wx, wy) = (snow_noise(rx / 40.0, ry / 40.0, s(8)), snow_noise(rx / 40.0, ry / 40.0, s(9)));
    rx += 12.0 * (wx - 0.5);
    ry += 12.0 * (wy - 0.5);
    // (Most squares are settled by the first octave or two: the noise is 0..1.)
    let mid = 0.45 * snow_noise(rx / 42.0, ry / 42.0, s(11));
    if mid < 0.149 {
        return false;
    }
    let v = 0.3 * snow_noise(rx / 115.0, ry / 115.0, s(10)) + mid;
    v + 0.25 >= 0.7 && v + 0.25 * snow_noise(rx / 18.0, ry / 18.0, s(12)) >= 0.7
}

/// lowbias32 (Chris Wellons): a 32-bit mix.
fn snow_hash(mut h: u32) -> u32 {
    h ^= h >> 16;
    h = h.wrapping_mul(0x7feb_352d);
    h ^= h >> 15;
    h = h.wrapping_mul(0x846c_a68b);
    h ^ (h >> 16)
}

fn snow_corner(ix: i32, iy: i32, s: u32) -> f64 {
    let h = snow_hash((ix as u32).wrapping_mul(0x9e37_79b1) ^ (iy as u32).wrapping_mul(0x85eb_ca77) ^ s);
    (h >> 8) as f64 / 16_777_216.0
}

fn snow_noise(x: f64, y: f64, s: u32) -> f64 {
    let (fx0, fy0) = (crate::core::floor(x), crate::core::floor(y));
    let (ix, iy) = (fx0 as i32, fy0 as i32);
    let (fx, fy) = (x - fx0, y - fy0);
    let (ux, uy) = (fx * fx * (3.0 - 2.0 * fx), fy * fy * (3.0 - 2.0 * fy));
    let a = snow_corner(ix, iy, s);
    let b = snow_corner(ix + 1, iy, s);
    let c = snow_corner(ix, iy + 1, s);
    let d = snow_corner(ix + 1, iy + 1, s);
    let top = a + (b - a) * ux;
    top + (c + (d - c) * ux - top) * uy
}
