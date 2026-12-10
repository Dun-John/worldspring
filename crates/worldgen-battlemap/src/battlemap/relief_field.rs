//! v67 battlemap micro-relief: one continuous field instead of a stamped knoll per cell. Bands of
//! gradient noise at fixed wavelengths (a style weighs them, so styles blend across a border
//! without stretching the noise), a domain warp, a ridged share, a patch mask multiplied in (flat
//! ground next to broken ground), terraces, and thin `|A - B|` ditches. Each biome has its style
//! (`style`); styles come from a global lattice of biome samples, one per `RELIEF_CELL`, blended
//! per square. Everything is a function of the seed and global square coordinates, so chunks agree.
//! `world.params.legacy_relief` keeps the old stamps (`ground::relief_in_cell`).

use super::*;
use crate::core::noise::gradient2;

/// The bands' wavelengths (squares). The largest stays near the old stamps' size: the map's tiles
/// carry the larger shapes.
const BANDS: [f64; 4] = [4.0, 8.0, 16.0, 32.0];
/// Wavelength (squares) of the domain warp.
const WARP_WL: f64 = 24.0;
/// Wavelengths (squares) of the fine and coarse patch masks.
const MASK_WL: [f64; 2] = [18.0, 52.0];
/// Wavelength (squares) of the two fields whose meeting line is a ditch, and of the mask that
/// keeps ditches to some stretches.
const CHAN_WL: f64 = 36.0;
const CHAN_GATE_WL: f64 = 60.0;
/// Fall-off of each finer octave.
const GAIN: f64 = 0.5;

/// A biome's relief, as designed.
#[derive(Clone, Copy, Debug)]
pub struct ReliefStyle {
    /// Height of the swells (ft, about their peak).
    pub amp: f64,
    /// Base wavelength (squares, within `BANDS`).
    pub wavelength: f64,
    /// Octaves below the base (fractional).
    pub octaves: f64,
    /// Domain warp (squares).
    pub warp: f64,
    /// 0 rounded swells .. 1 sharp crests.
    pub ridged: f64,
    /// 0 small patches .. 1 large ones.
    pub mask_coarse: f64,
    /// Patch threshold, -1..1: higher, more flat ground between the broken patches.
    pub mask_at: f64,
    /// 0..1: how much the ground steps in terraces of `step_ft`.
    pub terrace: f64,
    pub step_ft: f64,
    /// Depth (ft) of the ditches and dry gullies, and their width (in `|A - B|` units).
    pub channel: f64,
    pub channel_w: f64,
}

/// A style in its linear form (band heights instead of wavelength and octaves), blended per square.
#[derive(Clone, Copy, Debug, Default)]
pub struct ReliefMix {
    pub band: [f64; 4],
    pub warp: f64,
    pub ridged: f64,
    pub mask_coarse: f64,
    pub mask_at: f64,
    pub terrace: f64,
    pub step_ft: f64,
    pub channel: f64,
    pub channel_w: f64,
}

impl ReliefStyle {
    pub fn mix(&self) -> ReliefMix {
        let mut band = [0.0; 4];
        for (k, &l) in BANDS.iter().enumerate() {
            // Octaves below the base: 0 at it, 1 at half its wavelength; bands above it fade in over one.
            let o = libm::log2(self.wavelength / l);
            band[k] = if o < 0.0 { (1.0 + o).max(0.0) } else { libm::pow(GAIN, o) * (self.octaves - o).clamp(0.0, 1.0) };
        }
        let sum: f64 = band.iter().sum();
        if sum > 0.0 {
            band.iter_mut().for_each(|b| *b *= self.amp / sum);
        }
        ReliefMix {
            band,
            warp: self.warp,
            ridged: self.ridged,
            mask_coarse: self.mask_coarse,
            mask_at: self.mask_at,
            terrace: self.terrace,
            step_ft: self.step_ft,
            channel: self.channel,
            channel_w: self.channel_w,
        }
    }
}

impl ReliefMix {
    fn add(&mut self, o: &ReliefMix, w: f64) {
        for k in 0..4 {
            self.band[k] += o.band[k] * w;
        }
        self.warp += o.warp * w;
        self.ridged += o.ridged * w;
        self.mask_coarse += o.mask_coarse * w;
        self.mask_at += o.mask_at * w;
        self.terrace += o.terrace * w;
        self.step_ft += o.step_ft * w;
        self.channel += o.channel * w;
        self.channel_w += o.channel_w * w;
    }
}

const fn st(amp: f64, wavelength: f64, octaves: f64, warp: f64, ridged: f64, mask_coarse: f64, mask_at: f64, terrace: f64, step_ft: f64, channel: f64, channel_w: f64) -> ReliefStyle {
    ReliefStyle { amp, wavelength, octaves, warp, ridged, mask_coarse, mask_at, terrace, step_ft, channel, channel_w }
}

/// Each biome's relief: meadows rolling with flat patches and a ditch now and then, forests
/// lumpier, steppe and savanna long and low with dry gullies, hot deserts long dune crests, cold
/// deserts stepped mesas cut by arroyos, salt flats all but flat, alpine and volcanic ground broken
/// and sharp (their outcrops may be steep), swamps shallow, open water none.
pub fn style(b: Biome) -> ReliefStyle {
    //                                   amp   wl   oct  warp ridge coarse at  terr step chan  w
    match b {
        Biome::Ocean | Biome::Lake => st(0.0, 16.0, 1.0, 0.0, 0.0, 0.5, 0.0, 0.0, 4.0, 0.0, 0.1),
        Biome::Grassland => st(11.0, 16.0, 2.0, 4.0, 0.0, 0.6, 0.0, 0.0, 4.0, 1.5, 0.10),
        Biome::TemperateForest | Biome::TemperateRainforest => st(12.0, 12.0, 2.5, 5.0, 0.1, 0.4, -0.15, 0.0, 4.0, 2.0, 0.10),
        Biome::Jungle => st(12.0, 12.0, 2.5, 6.0, 0.15, 0.3, -0.2, 0.0, 4.0, 2.2, 0.11),
        Biome::Taiga => st(11.0, 10.0, 2.5, 4.0, 0.25, 0.4, -0.1, 0.0, 4.0, 1.5, 0.09),
        Biome::Blight => st(9.0, 12.0, 2.0, 5.0, 0.1, 0.4, -0.05, 0.0, 4.0, 1.5, 0.10),
        Biome::Steppe | Biome::Savanna => st(9.0, 22.0, 2.0, 6.0, 0.0, 0.8, 0.1, 0.0, 4.0, 2.0, 0.08),
        Biome::HotDesert => st(12.0, 28.0, 1.5, 8.0, 0.45, 0.7, -0.2, 0.0, 4.0, 0.0, 0.08),
        Biome::ColdDesert => st(14.0, 18.0, 2.0, 5.0, 0.2, 0.6, -0.05, 0.6, 4.0, 2.5, 0.09),
        Biome::SaltFlat => st(2.5, 24.0, 1.0, 4.0, 0.0, 0.8, 0.3, 0.0, 4.0, 0.5, 0.06),
        Biome::Tundra => st(7.0, 10.0, 2.5, 4.0, 0.0, 0.4, -0.1, 0.0, 4.0, 1.0, 0.06),
        Biome::Ice => st(6.0, 14.0, 2.0, 5.0, 0.3, 0.5, 0.0, 0.0, 4.0, 0.0, 0.08),
        Biome::Alpine => st(20.0, 10.0, 3.0, 4.0, 0.6, 0.3, -0.3, 0.2, 5.0, 2.0, 0.09),
        Biome::Volcanic => st(18.0, 9.0, 3.0, 4.0, 0.5, 0.3, -0.1, 0.3, 4.0, 1.0, 0.08),
        Biome::Swamp => st(4.0, 8.0, 2.0, 3.0, 0.0, 0.4, 0.0, 0.0, 4.0, 1.0, 0.12),
        Biome::Ashland => st(10.0, 14.0, 2.0, 5.0, 0.2, 0.5, -0.05, 0.2, 3.0, 1.0, 0.08),
    }
}

/// The relief (ft) at global square coordinates (x, y) (a square's centre is its index + 0.5).
pub fn relief_at(seed: u64, x: f64, y: f64, m: &ReliefMix) -> f64 {
    let amp: f64 = m.band.iter().sum();
    if amp < 1e-3 && m.channel < 1e-3 {
        return 0.0;
    }
    let s = |k: i64| hash2(seed, k, 0x7e11);
    let (wx, wy) = if m.warp > 0.0 {
        (x + m.warp * gradient2(s(1), x / WARP_WL, y / WARP_WL), y + m.warp * gradient2(s(2), x / WARP_WL, y / WARP_WL))
    } else {
        (x, y)
    };
    let mut h = 0.0;
    if amp >= 1e-3 {
        let (mut smooth, mut sharp) = (0.0, 0.0);
        for (k, &l) in BANDS.iter().enumerate() {
            if m.band[k] < 1e-4 {
                continue;
            }
            let n = gradient2(s(10 + k as i64), wx / l, wy / l);
            let r = 1.0 - crate::core::fabs(n);
            smooth += m.band[k] * n;
            sharp += m.band[k] * (2.0 * r * r - 1.0);
        }
        h = smooth + (sharp - smooth) * m.ridged;
        // Patches: broken ground here, flat there (multiplied in).
        let fine = gradient2(s(20), x / MASK_WL[0], y / MASK_WL[0]);
        let coarse = gradient2(s(21), x / MASK_WL[1], y / MASK_WL[1]);
        let mv = fine + (coarse - fine) * m.mask_coarse;
        h *= smoothstep(m.mask_at - 0.25, m.mask_at + 0.25, mv);
        if m.terrace > 0.0 && m.step_ft > 0.5 {
            let t = h / m.step_ft;
            let f = crate::core::floor(t);
            let q = m.step_ft * (f + smoothstep(0.2, 0.8, t - f));
            h += (q - h) * m.terrace;
        }
    }
    if m.channel > 1e-3 && m.channel_w > 1e-3 {
        let gate = smoothstep(-0.15, 0.25, gradient2(s(30), x / CHAN_GATE_WL, y / CHAN_GATE_WL));
        if gate > 0.0 {
            let a = gradient2(s(31), wx / CHAN_WL, wy / CHAN_WL);
            let b = gradient2(s(32), wx / CHAN_WL, wy / CHAN_WL);
            h -= m.channel * gate * (1.0 - smoothstep(0.0, m.channel_w, crate::core::fabs(a - b)));
        }
    }
    h
}

/// The blended style per square of the `dim`² grid whose (0, 0) is global square (gx0, gy0), from
/// the biome at the lattice's nodes (every `RELIEF_CELL` squares, at their true world positions).
pub fn mixes(t0: &T0, gx0: i64, gy0: i64, dim: usize) -> Vec<ReliefMix> {
    let rc = RELIEF_CELL;
    let (cx0, cy0) = (gx0.div_euclid(rc), gy0.div_euclid(rc));
    let (cx1, cy1) = ((gx0 + dim as i64 - 1).div_euclid(rc) + 1, (gy0 + dim as i64 - 1).div_euclid(rc) + 1);
    let nw = (cx1 - cx0 + 1) as usize;
    let mut nodes = Vec::with_capacity(nw * (cy1 - cy0 + 1) as usize);
    for cy in cy0..=cy1 {
        for cx in cx0..=cx1 {
            let (wx, wy) = (((cx * rc) as f64 + 0.5) * SQUARE_FT, ((cy * rc) as f64 + 0.5) * SQUARE_FT);
            nodes.push(style(Biome::from_u8(t0.sample_biome(wx, wy, t0.biome_warp(wx, wy))[0])).mix());
        }
    }
    let mut out = Vec::with_capacity(dim * dim);
    for j in 0..dim as i64 {
        let gy = gy0 + j;
        let cy = gy.div_euclid(rc);
        let ty = smoothstep(0.0, 1.0, (gy - cy * rc) as f64 / rc as f64);
        for i in 0..dim as i64 {
            let gx = gx0 + i;
            let cx = gx.div_euclid(rc);
            let tx = smoothstep(0.0, 1.0, (gx - cx * rc) as f64 / rc as f64);
            let n = ((cy - cy0) as usize) * nw + (cx - cx0) as usize;
            let mut m = ReliefMix::default();
            m.add(&nodes[n], (1.0 - tx) * (1.0 - ty));
            m.add(&nodes[n + 1], tx * (1.0 - ty));
            m.add(&nodes[n + nw], (1.0 - tx) * ty);
            m.add(&nodes[n + nw + 1], tx * ty);
            out.push(m);
        }
    }
    out
}

/// The relief seed of a world (shared by the field and the old stamps).
pub fn relief_seed(world: &World) -> u64 {
    hash2(world.stream("battlemap"), 0x5e11, 1)
}

/// The relief alone (ft) per square of the `dim`² grid whose (0, 0) is global square (gx0, gy0):
/// the field, or with `legacy` the old stamps on level ground (no water). For checks.
pub fn relief_patch(world: &World, t0: &T0, gx0: i64, gy0: i64, dim: usize, legacy: bool) -> Vec<f32> {
    let rseed = relief_seed(world);
    if !legacy {
        let ms = mixes(t0, gx0, gy0, dim);
        return (0..dim * dim).map(|k| relief_at(rseed, (gx0 + (k % dim) as i64) as f64 + 0.5, (gy0 + (k / dim) as i64) as f64 + 0.5, &ms[k]) as f32).collect();
    }
    let (mut h, water) = (vec![0f32; dim * dim], vec![-1e9f32; dim * dim]);
    let (cx0, cy0) = (gx0.div_euclid(RELIEF_CELL) - 1, gy0.div_euclid(RELIEF_CELL) - 1);
    let (cx1, cy1) = ((gx0 + dim as i64).div_euclid(RELIEF_CELL) + 1, (gy0 + dim as i64).div_euclid(RELIEF_CELL) + 1);
    for cy in cy0..=cy1 {
        for cx in cx0..=cx1 {
            let (wx, wy) = (((cx * RELIEF_CELL + RELIEF_CELL / 2) as f64 + 0.5) * SQUARE_FT, ((cy * RELIEF_CELL + RELIEF_CELL / 2) as f64 + 0.5) * SQUARE_FT);
            let b = Biome::from_u8(t0.sample_biome(wx, wy, t0.biome_warp(wx, wy))[0]);
            for f in relief_in_cell(rseed, cx, cy, b) {
                apply_relief(&f, &mut h, &water, gx0, gy0, dim);
            }
        }
    }
    h
}

/// Grade (ft per ft) above which the field's own slope is an outcrop (keeps its ink).
const OUTCROP: f64 = 0.8;
/// Least relief (ft) within `MARGIN` squares for a square to count as in the field's swells.
const NOTICED_FT: f32 = 1.0;
const MARGIN: usize = 2;

/// The `HS`² soft mask for the field (`relief`: its value per halo square): squares by noticeable
/// relief whose ground before it (`base`) is gentle, except the field's own steep outcrops.
pub(super) fn soft_mask(relief: &[f32], base: &[f32]) -> Vec<bool> {
    let n = HS;
    // Noticeable relief within the margin (a square max filter, rows then columns).
    let hit: Vec<bool> = relief.iter().map(|v| crate::core::fabs(*v as f64) as f32 >= NOTICED_FT).collect();
    let mut rows = vec![false; n * n];
    for y in 0..n {
        for x in 0..n {
            rows[y * n + x] = (x.saturating_sub(MARGIN)..(x + MARGIN + 1).min(n)).any(|xx| hit[y * n + xx]);
        }
    }
    let mut out = vec![false; n * n];
    for y in 0..n {
        for x in 0..n {
            let near = (y.saturating_sub(MARGIN)..(y + MARGIN + 1).min(n)).any(|yy| rows[yy * n + x]);
            out[y * n + x] = near && soft_relief::grade(base, x, y) < soft_relief::GENTLE && soft_relief::grade(relief, x, y) < OUTCROP;
        }
    }
    out
}
