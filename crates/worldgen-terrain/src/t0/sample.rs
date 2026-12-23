//! Sampling the grids: ground height with the shore bank, water, lakes and biome texels.

use super::*;
use super::biome::Biome;


/// Height of the bank at the dry edge of a shore cell above the water (ft).
pub(super) const SHORE_BANK_FT: f64 = 6.0;
/// At the sea (a water level at most this, ft: the default sea level), the shore bank's floor
/// drops away only under this mask (the far side of a cell with a wet corner).
pub(super) const SHORE_FLOOR_SEA_FT: f64 = 0.5;
pub(super) const SHORE_FLOOR_MASK: f64 = 0.05;

impl T0 {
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
    pub(super) fn ground_nodes(&self, lattice_ft: f64) -> std::sync::Arc<(Vec<f64>, i64, i64)> {
        match self.ground_cache.get() {
            Some((l, nodes)) if *l == lattice_ft => nodes.clone(),
            _ => std::sync::Arc::new(self.ground_nodes_uncached(lattice_ft)),
        }
    }

    pub(super) fn ground_nodes_uncached(&self, lattice_ft: f64) -> (Vec<f64>, i64, i64) {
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

    /// `sample_biome_with` for the map's colours: the two biomes that weigh most among the four cells round
    /// (x, y) and how far the second runs into the first, so no border between two is a cut edge.
    pub fn sample_ecotone(&self, x_ft: f64, y_ft: f64, warp: (f64, f64), col: (usize, usize, f64), row: (usize, usize, f64)) -> [u8; 4] {
        let (w, h) = (self.biome.w, self.biome.h);
        let wx = (x_ft / self.cell_ft + warp.0).clamp(0.0, (w - 1) as f64);
        let wy = (y_ft / self.cell_ft + warp.1).clamp(0.0, (h - 1) as f64);
        let (i, j) = (wx as usize, wy as usize);
        let (fx, fy) = (smoothstep(0.1, 0.9, wx - i as f64), smoothstep(0.1, 0.9, wy - j as f64));
        let (i1, j1) = ((i + 1).min(w - 1), (j + 1).min(h - 1));
        let cells = [
            (self.biome.get(i, j), (1.0 - fx) * (1.0 - fy)),
            (self.biome.get(i1, j), fx * (1.0 - fy)),
            (self.biome.get(i, j1), (1.0 - fx) * fy),
            (self.biome.get(i1, j1), fx * fy),
        ];
        let mut out = Self::biome_bytes(cells[0].0, bilinear_with(&self.coast, col, row));
        if cells.iter().all(|c| c.0 == cells[0].0) {
            return out;
        }
        // (Water's edge is the ground's own, not its cells': they weigh nothing.)
        let mut sums = [(0u8, 0.0f64); 8];
        for (k, (b, v)) in cells.into_iter().enumerate() {
            let half = 0.5 * ((b >> 16) & 0xff) as f64 / 255.0;
            for (m, q, v) in [(2 * k, b as u8, v * (1.0 - half)), (2 * k + 1, (b >> 8) as u8, v * half)] {
                if v > 0.0 && q > Biome::Lake as u8 {
                    let at = sums[..m].iter().position(|s| s.0 == q && s.1 > 0.0).unwrap_or(m);
                    sums[at] = (q, sums[at].1 + v);
                }
            }
        }
        // (Ties to the lower id: either side of a line of equal weights has the same pair.)
        sums.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
        let (a, b, c) = (sums[0], sums[1], sums[2].1);
        if a.1 > 0.0 {
            (out[0], out[1]) = (a.0, if b.1 > 0.0 { b.0 } else { a.0 });
            // (Fading out where a third is about to take the second's place, but not where the two are about to
            // change places themselves: neither shows as an edge.)
            let (clear, even) = ((b.1 - c) / (0.35 * b.1).max(1e-9), 1.0 - (a.1 - b.1) / (0.35 * a.1));
            out[2] = (255.0 * 2.0 * b.1 / (a.1 + b.1) * clear.max(even).clamp(0.0, 1.0)).min(255.0) as u8;
        }
        out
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
}

/// Catmull-Rom weights for the four nodes round fraction `t` (`T0::ground_with`).
pub(crate) fn catmull_rom(t: f64) -> [f64; 4] {
    let (t2, t3) = (t * t, t * t * t);
    [0.5 * (-t3 + 2.0 * t2 - t), 0.5 * (3.0 * t3 - 5.0 * t2 + 2.0), 0.5 * (-3.0 * t3 + 4.0 * t2 + t), 0.5 * (t3 - t2)]
}

/// (water level or `DRY`, wet fraction 0..1) at a world position, with the shoreline wobble
/// (see `T0::sample_lake`); usable before the T0 exists.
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
