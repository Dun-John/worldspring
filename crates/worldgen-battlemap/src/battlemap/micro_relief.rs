//! Micro-relief on the halo grid (dry ground only): the continuous field, or the old stamps.

use super::*;

/// What the micro-relief leaves for the rest of `generate`: the heights as they were, the squares
/// it softens, and a swamp's squares whose water level is its water table (empty when none).
pub(super) struct Raised {
    pub base: Vec<f32>,
    pub soft: Vec<bool>,
    pub swamp: Vec<bool>,
}

/// Raise the halo grid `hh` (and a swamp's `hw`) by the micro-relief; `gsx`, `gsy` the chunk's first square.
pub(super) fn raise(world: &World, t0: &T0, gsx: i64, gsy: i64, hh: &mut [f32], hw: &mut [f32]) -> Raised {
    let rseed = relief_field::relief_seed(world);
    let legacy = world.file.params.legacy_relief;
    let (relief_base, mut reliefs) = (hh.to_vec(), Vec::new());
    let mut field = Vec::new();
    // (A swamp's squares whose water level is its water table, `relief_field::water_table`.)
    let mut swamp_m = Vec::new();
    if legacy {
        let (cx0, cy0) = (gsx.div_euclid(RELIEF_CELL) - 1, gsy.div_euclid(RELIEF_CELL) - 1);
        let (cx1, cy1) = ((gsx + SQ as i64).div_euclid(RELIEF_CELL) + 1, (gsy + SQ as i64).div_euclid(RELIEF_CELL) + 1);
        for cy in cy0..=cy1 {
            for cx in cx0..=cx1 {
                // Biome at the feature cell's true world position (not clamped into this chunk),
                // so a feature straddling two chunks is identical in both.
                let (wx, wy) = (((cx * RELIEF_CELL + RELIEF_CELL / 2) as f64 + 0.5) * SQUARE_FT, ((cy * RELIEF_CELL + RELIEF_CELL / 2) as f64 + 0.5) * SQUARE_FT);
                let b = Biome::from_u8(t0.sample_biome(wx, wy, t0.biome_warp(wx, wy))[0]);
                for f in relief_in_cell(rseed, cx, cy, b) {
                    apply_relief(&f, hh, hw, gsx - 1, gsy - 1, HS);
                    reliefs.push(f);
                }
            }
        }
    } else {
        let ms = relief_field::mixes(rseed, t0, gsx - 1, gsy - 1, HS);
        field = vec![0f32; HS * HS];
        for k in 0..HS * HS {
            // (Never on water or by it, and depressions never cut below the water table.)
            if hw[k] > hh[k] - 1.0 {
                continue;
            }
            let (x, y) = ((gsx - 1 + (k % HS) as i64) as f64 + 0.5, (gsy - 1 + (k / HS) as i64) as f64 + 0.5);
            let (base, w0) = (hh[k] as f64, hw[k] as f64);
            let mut g = base + relief_field::relief_at(rseed, x, y, &ms[k]);
            // A swamp: dry ground just over its water table, pools and channels just under it.
            if ms[k].pool > 0.05 {
                let e = relief_field::swamp_weight(rseed, x, y, &ms[k]);
                let table = relief_field::water_table(base, e);
                g = g.max(table + relief_field::TABLE_LIFT);
                g += relief_field::pool_at(rseed, x, y, e) * (table - relief_field::pool_ft(e) - g);
                if swamp_m.is_empty() {
                    swamp_m = vec![false; HS * HS];
                }
                swamp_m[k] = table > w0;
                hw[k] = table.max(w0) as f32;
            }
            hh[k] = g.max(w0 + 0.5) as f32;
            field[k] = hh[k] - base as f32;
        }
    }
    let soft = if legacy { soft_relief::mask(&reliefs, &relief_base, gsx - 1, gsy - 1) } else { relief_field::soft_mask(&field, &relief_base) };
    Raised { base: relief_base, soft, swamp: swamp_m }
}
