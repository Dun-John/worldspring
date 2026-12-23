//! Fluvial erosion with tectonic uplift: the implicit stream-power solver of Braun & Willett
//! (2013), as used for large-scale terrain by Cordonnier et al. (2016). Iterating uplift +
//! erosion toward steady state yields dendritic valley networks, ridges and passes that
//! noise alone cannot. Heights are in model units; the caller rescales to feet.
//!
//! Flow directions are stochastic (steepest descent with per-iteration jitter), which removes
//! the parallel, grid-aligned valleys plain D8 produces on a regular grid.

use super::flood::{D8, neighbors, priority_flood};
use crate::core::rng::{mix64, unit};

/// Stream-power erodibility.
const K: f64 = 0.35;
// Drainage-area exponent m = 0.5 in E = K A^m S^n (n = 1), applied as a square root below.
const DT: f64 = 2.0;
/// Hillslope diffusion per iteration (keeps ridges from becoming knife-edges), in the default
/// map's cells. On finer cells it reaches farther in cells (as `scale^-1.5`, short of the
/// `scale^-2` of a fixed reach in miles): smaller valleys between, but not fur.
const KAPPA: f64 = 0.03;
/// Receiver choice weighs each downhill slope by a random factor in [1 - J, 1 + J].
const JITTER: f64 = 0.45;
/// Iterations per depression fill (the fill is most of an iteration's time).
const REFLOOD: usize = 2;
/// The share of the iterations run on the half-size grid.
const COARSE: f64 = 0.65;

/// `land[i]` cells erode; everything else is a fixed base-level outlet at height 0. `scale` is
/// the cell against the default map's (`core::tile::cell_scale`): stream power is the same at
/// any cell size (m/n = 1/2); diffusion grows on finer cells and the starting relief keeps its
/// size in miles.
///
/// The first `COARSE` of the iterations run on a grid of half the size, a quarter of the work: it finds
/// the great valleys, and the rest cut the small ones into its land.
pub fn erode(w: usize, h: usize, land: &[bool], uplift: &[f64], iterations: usize, scale: f64, seed: u64, mut progress: impl FnMut(f64)) -> Vec<f64> {
    let first = (COARSE * iterations as f64) as usize;
    if first < 8 || w < 64 || h < 64 {
        return run(w, h, land, uplift, iterations, scale, seed, None, progress);
    }
    let (cw, ch) = (w.div_ceil(2), h.div_ceil(2));
    let mut c_land = vec![false; cw * ch];
    let mut c_up = vec![0.0; cw * ch];
    for j in 0..ch {
        for i in 0..cw {
            let (mut sum, mut dry, mut n) = (0.0, 0, 0);
            for (x, y) in [(2 * i, 2 * j), (2 * i + 1, 2 * j), (2 * i, 2 * j + 1), (2 * i + 1, 2 * j + 1)] {
                if x < w && y < h {
                    sum += uplift[y * w + x];
                    dry += land[y * w + x] as usize;
                    n += 1;
                }
            }
            c_up[j * cw + i] = sum / n as f64;
            c_land[j * cw + i] = 2 * dry >= n;
        }
    }
    let share = COARSE * 0.25 / (COARSE * 0.25 + 1.0 - COARSE);
    let c = run(cw, ch, &c_land, &c_up, first, scale * 2.0, seed ^ 0x2c, None, |f| progress(f * share));
    let start: Vec<f64> = (0..w * h)
        .map(|k| {
            if !land[k] {
                return 0.0;
            }
            let (u, v) = ((((k % w) as f64 - 0.5) * 0.5).clamp(0.0, (cw - 1) as f64), (((k / w) as f64 - 0.5) * 0.5).clamp(0.0, (ch - 1) as f64));
            let (i, j) = ((u as usize).min(cw - 2), (v as usize).min(ch - 2));
            let (fu, fv) = (u - i as f64, v - j as f64);
            let top = c[j * cw + i] + (c[j * cw + i + 1] - c[j * cw + i]) * fu;
            let low = c[(j + 1) * cw + i] + (c[(j + 1) * cw + i + 1] - c[(j + 1) * cw + i]) * fu;
            top + (low - top) * fv
        })
        .collect();
    run(w, h, land, uplift, iterations - first, scale, seed, Some(start), |f| progress(share + f * (1.0 - share)))
}

/// `iterations` of uplift and erosion from `start` (none: gentle relief).
#[allow(clippy::too_many_arguments)]
fn run(w: usize, h: usize, land: &[bool], uplift: &[f64], iterations: usize, scale: f64, seed: u64, start: Option<Vec<f64>>, mut progress: impl FnMut(f64)) -> Vec<f64> {
    let n = w * h;
    let outlet: Vec<bool> = land.iter().map(|l| !l).collect();
    // Start from gentle multi-scale relief so early drainage is irregular, not grid-aligned.
    let mut relief = crate::core::noise::Fbm::new(seed, 5, 2.0, 0.55);
    let mut z: Vec<f64> = start.unwrap_or_else(|| (0..n)
        .map(|i| {
            if !land[i] {
                return 0.0;
            }
            let (x, y) = ((i % w) as f64, (i / w) as f64);
            0.5 * (1.0 + relief.at(x * scale / 18.0, y * scale / 18.0))
        })
        .collect());
    // Hard and soft rock (K varies a few times over, over tens of miles and a few): valleys turn and
    // fork where it changes, instead of combing a range's flanks side by side.
    let mut rock = crate::core::noise::Fbm::new(seed ^ 0x70c4, 4, 2.3, 0.6);
    let rock: Vec<f64> = (0..n)
        .map(|i| if land[i] { K * DT * libm::exp2(2.4 * rock.at((i % w) as f64 * scale / 21.0, (i / w) as f64 * scale / 21.0)) } else { 0.0 })
        .collect();
    // Diffusion per iteration in these cells, in explicit steps the 4-neighbour Laplacian
    // keeps stable.
    let kappa = KAPPA / libm::pow(scale, 1.5);
    let steps = libm::ceil(kappa / 0.2).max(1.0) as usize;
    let kappa = kappa / steps as f64;
    let mut area = vec![0.0f64; n];
    let mut rec = vec![0u32; n];
    let mut dist = vec![1.0f64; n];
    let mut lap = vec![0.0f64; n];
    let mut fl = super::flood::Flooded { filled: Vec::new(), order: Vec::new() };

    // Each iteration starts with uplift (after the first, done in the previous one's last
    // diffusion pass: the same sums).
    if iterations > 0 {
        for i in 0..n {
            if land[i] {
                z[i] += uplift[i] * DT;
            }
        }
    }
    for it in 0..iterations {

        // Route flow over the depression-filled surface; the flood order is a valid
        // downstream-first ordering for the implicit solve. Filled again only every few
        // iterations: in between, receivers are still chosen downhill on the last filled
        // surface, so its order stays valid for them (and the surface moves little meanwhile).
        if it % REFLOOD == 0 {
            fl = priority_flood(w, h, &z, &outlet, 1e-7);
        }
        // hash3(seed, i, it, k) = mix64(seed ^ mix64(i ^ inner[k])): the inner mixes depend
        // only on the iteration and neighbour slot, so they are computed once per iteration.
        let inner: [u64; 8] = std::array::from_fn(|k| mix64((it as u64) ^ mix64((k as u64) ^ 0x632b_e59b_d9b4_e019)));
        // (Only land cells: the solve and the drainage areas read no outlet's receiver.)
        for y in 0..h {
            for x in 0..w {
                let i = y * w + x;
                if outlet[i] {
                    continue;
                }
                let (mut best, mut best_s, mut best_d) = (i, 0.0, 1.0);
                let mut take = |k: usize, nb: usize, d: f64| {
                    let drop = fl.filled[i] - fl.filled[nb];
                    if drop <= 0.0 {
                        return;
                    }
                    let jitter = 1.0 + JITTER * (2.0 * unit(mix64(seed ^ mix64((i as u64) ^ inner[k]))) - 1.0);
                    let s = drop / d * jitter;
                    if s > best_s {
                        (best, best_s, best_d) = (nb, s, d);
                    }
                };
                if x > 0 && y > 0 && x + 1 < w && y + 1 < h {
                    // Inside the grid every neighbour is there: slot k is the D8 slot.
                    for (k, &(dx, dy, d)) in D8.iter().enumerate() {
                        take(k, (i as isize + dy as isize * w as isize + dx as isize) as usize, d);
                    }
                } else {
                    for (k, (nb, d)) in neighbors(w, h, i).enumerate() {
                        take(k, nb, d);
                    }
                }
                rec[i] = best as u32;
                dist[i] = best_d;
            }
        }

        area.iter_mut().for_each(|a| *a = 1.0);
        for &i in fl.order.iter().rev() {
            let i = i as usize;
            let r = rec[i] as usize;
            if r != i {
                area[r] += area[i];
            }
        }

        for &i in &fl.order {
            let i = i as usize;
            let r = rec[i] as usize;
            if r == i {
                continue;
            }
            // A^M with M = 0.5: drainage areas are whole cell counts, for which sqrt gives
            // the same bits as pow(A, 0.5) (checked exhaustively up to 2^24), far faster.
            let f = rock[i] * crate::core::sqrt(area[i]) / dist[i];
            z[i] = (z[i] + f * z[r]) / (1.0 + f);
        }

        // Hillslope diffusion (4-neighbor Laplacian, outlets fixed).
        for step in 0..steps {
            let lift = step + 1 == steps && it + 1 < iterations;
            for i in 0..n {
                if !land[i] {
                    continue;
                }
                let (x, y) = (i % w, i / w);
                let mut s = 0.0;
                for (nx, ny) in [(x.wrapping_sub(1), y), (x + 1, y), (x, y.wrapping_sub(1)), (x, y + 1)] {
                    s += if nx < w && ny < h { z[ny * w + nx] } else { 0.0 };
                }
                lap[i] = s - 4.0 * z[i];
            }
            if lift {
                for i in 0..n {
                    if land[i] {
                        z[i] = (z[i] + kappa * lap[i]).max(0.0) + uplift[i] * DT;
                    }
                }
            } else {
                for i in 0..n {
                    if land[i] {
                        z[i] = (z[i] + kappa * lap[i]).max(0.0);
                    }
                }
            }
        }
        progress((it + 1) as f64 / iterations as f64);
    }
    z
}
