//! Sampling the grids: ground height with the shore bank, water, lakes and biome texels.

use super::*;
use super::biome::Biome;


/// Height of the bank at the dry edge of a shore cell above the water (ft).
pub(super) const SHORE_BANK_FT: f64 = 6.0;
/// At the sea (a water level at most this, ft: the default sea level), the shore bank's floor
/// drops away only under this mask (the far side of a cell with a wet corner).
pub(super) const SHORE_FLOOR_SEA_FT: f64 = 0.5;
pub(super) const SHORE_FLOOR_MASK: f64 = 0.05;
/// How deep (ft) the sea is at the least a cell out from its shore.
const SEA_SHELF_FT: f64 = 40.0;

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
        // (The nodes a generating world keeps, where they are this lattice's.)
        let bare = match self.ground_cache.get() {
            Some((l, c)) if *l == lattice_ft => {
                let (nw, nh, stride) = (c.1, c.2, (c.1 + 1) as usize);
                self.ground_with_nodes(x_ft, y_ft, lattice_ft, true, |i, j| if i >= -1 && j >= -1 && i < nw && j < nh { c.0[(j + 1) as usize * stride + (i + 1) as usize] } else { self.ground_node(i, j, lattice_ft) })
            }
            _ => self.ground_with(x_ft, y_ft, lattice_ft, true, &mut |i, j| self.ground_node(i, j, lattice_ft)),
        };
        bare + self.relief_at(x_ft, y_ft)
    }

    /// The hills between the T0 cells at a point (`lod::relief`), which `ground_at` and its kin stand on.
    #[inline]
    pub fn relief_at(&self, x_ft: f64, y_ft: f64) -> f64 {
        self.relief.at(self, x_ft, y_ft, 0.0)
    }

    /// The land's height at a point (ft): the T0 surface and the hills on it.
    #[inline]
    pub fn land_at(&self, x_ft: f64, y_ft: f64) -> f64 {
        self.sample(x_ft, y_ft, 0.0) + self.relief_at(x_ft, y_ft)
    }

    /// `ground_at` over the whole map with its lattice nodes computed once (for callers that
    /// ask many thousands of times).
    pub fn ground_sampler(&self, lattice_ft: f64) -> impl Fn(f64, f64) -> f64 + '_ {
        let bare = self.bare_sampler(lattice_ft);
        move |x, y| bare(x, y) + self.relief_at(x, y)
    }

    /// `ground_sampler`, its hills as samples `near_ft` apart can show them.
    pub fn ground_sampler_near(&self, lattice_ft: f64, near_ft: f64) -> impl Fn(f64, f64) -> f64 + '_ {
        let bare = self.bare_sampler(lattice_ft);
        let noise = std::cell::RefCell::new(self.relief.noise());
        move |x, y| {
            let (lw, m) = self.sample_lake(x, y);
            let near = if lw > hydro::DRY && m >= 0.46 { 0.0 } else { self.relief.at_with(self, &mut noise.borrow_mut(), x, y, near_ft) };
            bare(x, y) + near
        }
    }

    /// `ground_sampler` without the hills (`lod::relief`): what the rivers' levels are settled on.
    pub fn bare_sampler(&self, lattice_ft: f64) -> impl Fn(f64, f64) -> f64 + '_ {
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
            _ => {
                // (Kept for the next to ask, unless another lattice's are.)
                let nodes = std::sync::Arc::new(self.ground_nodes_uncached(lattice_ft));
                let _ = self.ground_cache.set((lattice_ft, nodes.clone()));
                nodes
            }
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
        // (The hills as points this far apart can show them.)
        let near_ft = if w > 1 { 0.5 * (pos(1) - pos(0)) } else { 0.0 };
        let mut out = Vec::with_capacity(w * h);
        let mut noise = self.relief.noise();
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
                let near = if lw > hydro::DRY && m >= 0.46 { 0.0 } else { self.relief.at_with(self, &mut noise, x, y, near_ft) };
                out.push((Self::shore_bank(g, lw, m) + near) as f32);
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
        if level <= hydro::DRY {
            return h;
        }
        if mask >= 0.5 {
            // (The sea's floor under it all the way in: its shore is the contour, wherever the land
            // beside it would run out level.)
            return if level as f64 <= SHORE_FLOOR_SEA_FT { h.min(level as f64 + 0.5 - 2.0 * SEA_SHELF_FT * (mask - 0.5)) } else { h };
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

    /// `sample_biome_with` for the map's colours: two biomes and how far the second runs into the first,
    /// from the nine cells round (x, y), so no border is a cut edge.
    pub fn sample_ecotone(&self, x_ft: f64, y_ft: f64, warp: (f64, f64), col: (usize, usize, f64), row: (usize, usize, f64)) -> [u8; 4] {
        let (w, h) = (self.biome.w, self.biome.h);
        let wx = (x_ft / self.cell_ft + warp.0).clamp(0.0, (w - 1) as f64);
        let wy = (y_ft / self.cell_ft + warp.1).clamp(0.0, (h - 1) as f64);
        // (A quadratic B-spline over the 3 x 3 cells round it: a border's run is a cell and a half wide.)
        let (i, j) = ((wx + 0.5) as usize, (wy + 0.5) as usize);
        let spline = |f: f64| [0.5 * (0.5 - f) * (0.5 - f), 0.75 - f * f, 0.5 * (0.5 + f) * (0.5 + f)];
        let (ax, ay) = (spline(wx - i as f64), spline(wy - j as f64));
        let (is, js) = ([i.saturating_sub(1), i.min(w - 1), (i + 1).min(w - 1)], [j.saturating_sub(1), j.min(h - 1), (j + 1).min(h - 1)]);
        let mid = self.biome.get(is[1], js[1]);
        let mut out = Self::biome_bytes(mid, bilinear_with(&self.coast, col, row));
        if js.iter().all(|&j| is.iter().all(|&i| self.biome.get(i, j) == mid)) {
            return out;
        }
        // (Water's edge is the ground's own, not its cells': they weigh nothing.)
        let mut sums = [(0u8, 0.0f64); 18];
        let mut n = 0;
        for (q, &j) in js.iter().enumerate() {
            for (p, &i) in is.iter().enumerate() {
                let (b, v) = (self.biome.get(i, j), ax[p] * ay[q]);
                let half = 0.5 * ((b >> 16) & 0xff) as f64 / 255.0;
                for (kind, v) in [(b as u8, v * (1.0 - half)), ((b >> 8) as u8, v * half)] {
                    if v > 0.0 && kind > Biome::Lake as u8 {
                        let at = sums[..n].iter().position(|s| s.0 == kind).unwrap_or(n);
                        n = n.max(at + 1);
                        sums[at] = (kind, sums[at].1 + v);
                    }
                }
            }
        }
        let sums = &sums[..n];
        // The two (and their share) whose mix comes nearest all of them mixed: where three or four meet, the
        // colour still runs on smoothly.
        let total: f64 = sums.iter().map(|s| s.1).sum();
        if total <= 0.0 {
            return out;
        }
        let mut want = [0.0f64; 3];
        for &(q, v) in sums {
            for (w, c) in want.iter_mut().zip(MAP_RGB[(q as usize).min(18)]) {
                *w += v / total * c;
            }
        }
        let mut best = (f64::MAX, 0u8, 0u8, 0.0f64);
        for (k, a) in sums.iter().enumerate().filter(|(_, a)| a.1 > 0.0) {
            for b in sums[k..].iter().filter(|b| b.1 > 0.0) {
                let (p, q) = (MAP_RGB[(a.0 as usize).min(18)], MAP_RGB[(b.0 as usize).min(18)]);
                let (mut num, mut den) = (0.0, 0.0);
                for c in 0..3 {
                    num += (want[c] - p[c]) * (q[c] - p[c]);
                    den += (q[c] - p[c]) * (q[c] - p[c]);
                }
                let t = if den > 0.0 { (num / den).clamp(0.0, 1.0) } else { 0.0 };
                let err: f64 = (0..3).map(|c| (p[c] + (q[c] - p[c]) * t - want[c]) * (p[c] + (q[c] - p[c]) * t - want[c])).sum();
                if err < best.0 - 1e-9 {
                    best = (err, a.0, b.0, t);
                }
            }
        }
        let (_, a, b, t) = best;
        // (The first is the greater share; the byte holds twice the second's.)
        let (a, b, t) = if t > 0.5 { (b, a, 1.0 - t) } else { (a, b, t) };
        (out[0], out[1], out[2]) = (a, b, (510.0 * t).min(255.0) as u8);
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

/// `T0::sample_ecotone` in a scan over a grid: the same values, what the nine cells round a sample hold kept
/// from one to the next (a tile's samples lie many to a cell).
pub struct EcotoneScan<'a> {
    t0: &'a T0,
    /// The cell in the middle of the nine kept.
    at: (usize, usize),
    mid: u32,
    /// All nine alike.
    even: bool,
    kinds: Vec<u8>,
    /// What each cell adds: to which of `kinds`, its column and row of the nine, how much of its weight.
    adds: Vec<(usize, usize, usize, f64)>,
    /// Each two of `kinds`: the first's colour, the way to the second's, that way's length squared.
    pairs: Vec<(usize, usize, [f64; 3], [f64; 3], f64)>,
}

impl<'a> EcotoneScan<'a> {
    pub fn new(t0: &'a T0) -> EcotoneScan<'a> {
        EcotoneScan { t0, at: (usize::MAX, usize::MAX), mid: 0, even: false, kinds: Vec::new(), adds: Vec::new(), pairs: Vec::new() }
    }

    fn load(&mut self, i: usize, j: usize) {
        let b = &self.t0.biome;
        let (is, js) = ([i.saturating_sub(1), i.min(b.w - 1), (i + 1).min(b.w - 1)], [j.saturating_sub(1), j.min(b.h - 1), (j + 1).min(b.h - 1)]);
        self.at = (i, j);
        self.mid = b.get(is[1], js[1]);
        self.even = js.iter().all(|&j| is.iter().all(|&i| b.get(i, j) == self.mid));
        self.kinds.clear();
        self.adds.clear();
        self.pairs.clear();
        if self.even {
            return;
        }
        for (q, &j) in js.iter().enumerate() {
            for (p, &i) in is.iter().enumerate() {
                let c = b.get(i, j);
                let half = 0.5 * ((c >> 16) & 0xff) as f64 / 255.0;
                for (kind, share) in [(c as u8, 1.0 - half), ((c >> 8) as u8, half)] {
                    if share > 0.0 && kind > Biome::Lake as u8 {
                        let at = self.kinds.iter().position(|&k| k == kind).unwrap_or(self.kinds.len());
                        if at == self.kinds.len() {
                            self.kinds.push(kind);
                        }
                        self.adds.push((at, p, q, share));
                    }
                }
            }
        }
        for k in 0..self.kinds.len() {
            for l in k..self.kinds.len() {
                let (p, q) = (MAP_RGB[(self.kinds[k] as usize).min(18)], MAP_RGB[(self.kinds[l] as usize).min(18)]);
                let way = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
                let mut den = 0.0;
                for w in way {
                    den += w * w;
                }
                self.pairs.push((k, l, p, way, den));
            }
        }
    }

    #[inline]
    pub fn at(&mut self, x_ft: f64, y_ft: f64, warp: (f64, f64), col: (usize, usize, f64), row: (usize, usize, f64)) -> [u8; 4] {
        let t0 = self.t0;
        let wx = (x_ft / t0.cell_ft + warp.0).clamp(0.0, (t0.biome.w - 1) as f64);
        let wy = (y_ft / t0.cell_ft + warp.1).clamp(0.0, (t0.biome.h - 1) as f64);
        let (i, j) = ((wx + 0.5) as usize, (wy + 0.5) as usize);
        if self.at != (i, j) {
            self.load(i, j);
        }
        if self.even {
            return T0::biome_bytes(self.mid, bilinear_with(&t0.coast, col, row));
        }
        let spline = |f: f64| [0.5 * (0.5 - f) * (0.5 - f), 0.75 - f * f, 0.5 * (0.5 + f) * (0.5 + f)];
        let (ax, ay) = (spline(wx - i as f64), spline(wy - j as f64));
        // (On a cell's very edge some weigh nothing and `kinds` would be fewer.)
        if ax.iter().chain(&ay).any(|&a| a <= 0.0) {
            return t0.sample_ecotone(x_ft, y_ft, warp, col, row);
        }
        let mut out = T0::biome_bytes(self.mid, bilinear_with(&t0.coast, col, row));
        let mut sums = [0.0f64; 18];
        for &(at, p, q, share) in &self.adds {
            sums[at] += ax[p] * ay[q] * share;
        }
        let sums = &sums[..self.kinds.len()];
        let total: f64 = sums.iter().sum();
        if total <= 0.0 {
            return out;
        }
        let mut want = [0.0f64; 3];
        for (&q, v) in self.kinds.iter().zip(sums) {
            for (w, c) in want.iter_mut().zip(MAP_RGB[(q as usize).min(18)]) {
                *w += v / total * c;
            }
        }
        let mut best = (f64::MAX, 0usize, 0usize, 0.0f64);
        for &(a, b, p, way, den) in &self.pairs {
            let mut num = 0.0;
            for c in 0..3 {
                num += (want[c] - p[c]) * way[c];
            }
            let t = if den > 0.0 { (num / den).clamp(0.0, 1.0) } else { 0.0 };
            let err: f64 = (0..3).map(|c| (p[c] + way[c] * t - want[c]) * (p[c] + way[c] * t - want[c])).sum();
            if err < best.0 - 1e-9 {
                best = (err, a, b, t);
            }
        }
        let (_, a, b, t) = best;
        let (a, b, t) = if t > 0.5 { (b, a, 1.0 - t) } else { (a, b, t) };
        (out[0], out[1], out[2]) = (self.kinds[a], self.kinds[b], (510.0 * t).min(255.0) as u8);
        out
    }
}

/// The map's colour of each biome (the app's `terrain.frag` PALETTE): what `sample_ecotone` mixes.
const MAP_RGB: [[f64; 3]; 19] = [
    [0.54, 0.63, 0.66],
    [0.62, 0.72, 0.74],
    [0.95, 0.95, 0.93],
    [0.78, 0.80, 0.68],
    [0.74, 0.71, 0.64],
    [0.45, 0.54, 0.38],
    [0.50, 0.60, 0.37],
    [0.42, 0.55, 0.35],
    [0.70, 0.76, 0.53],
    [0.78, 0.77, 0.58],
    [0.84, 0.79, 0.66],
    [0.90, 0.82, 0.63],
    [0.79, 0.76, 0.52],
    [0.36, 0.52, 0.29],
    [0.49, 0.59, 0.50],
    [0.53, 0.48, 0.45],
    [0.93, 0.91, 0.86],
    [0.60, 0.57, 0.58],
    [0.60, 0.56, 0.51],
];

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
    let mut wobble = 0.3 * fbm(biome_seed ^ 0x51a4e, cx * 2.2, cy * 2.2, 3, 2.1, 0.5);
    // The sea's shore ragged along some stretches (coves, points between them, down to a battlemap's
    // width), a smooth beach along others.
    if level <= SHORE_FLOOR_SEA_FT {
        let rag = smoothstep(-0.3, 0.25, fbm(biome_seed ^ 0x51a4f, cx / 9.0, cy / 9.0, 2, 2.1, 0.5));
        if rag > 0.0 {
            let point = fbm(biome_seed ^ 0x51a50, cx * 1.1, cy * 1.1, 1, 2.0, 0.5).abs() - 0.2;
            wobble += rag * (0.9 * point + 0.45 * fbm(biome_seed ^ 0x51a51, cx * 3.1, cy * 3.1, 5, 2.1, 0.52));
        }
    }
    (level as f32, (wsum + wobble * (1.0 - (2.0 * wsum - 1.0).abs()) * smoothstep(0.15, 0.3, edge)).clamp(0.0, 1.0))
}
