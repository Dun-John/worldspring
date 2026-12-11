//! v67 battlemap micro-relief: one continuous field instead of a stamped knoll per cell. Bands of
//! gradient noise at fixed wavelengths (a style weighs them, so styles blend across a border
//! without stretching the noise), a domain warp, a ridged share, a patch mask multiplied in (flat
//! ground next to broken ground), terraces, thin `|A - B|` ditches, long stretched swells (steppe),
//! a few broad rises on open ground and isolated crags (alpine), both bumps on jittered cells
//! (`cell_bump`), and a swamp's pools and channels at its water table (`pool_at`, `water_table`,
//! `swamp_weight`). Each biome has its style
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
/// Wavelengths (squares) of the long swells across and along their run (steppe, savanna).
const LONG_WL: [f64; 2] = [28.0, 76.0];
/// Alpine crags: one at most per cell of `CRAG_CELL` squares (by lot `CRAG_P`), radius
/// `CRAG_R` squares, stretched up to `CRAG_ELONG`, their outline wobbled by noise of wavelength
/// `CRAG_WOB_WL` (squares).
const CRAG_CELL: f64 = 30.0;
const CRAG_P: f64 = 0.45;
const CRAG_R: [f64; 2] = [2.4, 4.2];
const CRAG_ELONG: f64 = 1.35;
const CRAG_WOB_WL: f64 = 4.0;
/// Rises on open ground (grassland, steppe, savanna): one at most per cell of `HILL_CELL` squares
/// (by lot `HILL_P`), radius `HILL_R` squares, stretched up to `HILL_ELONG` into a low ridge.
const HILL_CELL: f64 = 56.0;
const HILL_P: f64 = 0.6;
const HILL_R: [f64; 2] = [6.0, 10.0];
const HILL_ELONG: f64 = 2.0;
/// The wobble (squares) in where a square reads the biome lattice, and its wavelength, so styles'
/// borders wind instead of following the lattice's lines.
const MIX_WOB: f64 = 9.0;
const MIX_WOB_WL: f64 = 30.0;
/// A swamp's pools: wavelengths (squares) of their blobs, of the two fields whose meeting line is
/// a channel winding between them, and the channels' width (in `|A - B|` units).
const POOL_WL: [f64; 2] = [9.0, 4.5];
/// Wavelength (squares) of the slow mask that makes some stretches of a swamp mostly mud with a
/// few ponds and others a maze of water, and how far it moves the pools' threshold.
const PREV_WL: f64 = 170.0;
const PREV: f64 = 2.2;
/// Wavelengths (squares) of the noise that makes a swamp's border wind as its pools thin out.
const EDGE_WL: [f64; 2] = [14.0, 5.0];
const SLOUGH_WL: f64 = 26.0;
const SLOUGH_W: f64 = 0.06;
/// Depth (ft) of a swamp's pools under its water table (wadeable).
pub const POOL_FT: f64 = 1.6;
/// Least height (ft) of a swamp's dry ground over the water table, and how far (ft) the table sinks
/// under the ground toward the swamp's edge (none past it).
pub const TABLE_LIFT: f64 = 0.3;
const TABLE_DROP: f64 = 12.0;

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
    /// Height (ft) of the long low swells (steppe, savanna).
    pub long: f64,
    /// Height (ft) of the few large steep-sided outcrops (alpine).
    pub crag: f64,
    /// Height (ft, about) of the few broad rises on open ground.
    pub hill: f64,
    /// 0..1: how much the ground sits at a water table with pools and channels in it (swamps).
    pub pool: f64,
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
    pub long: f64,
    pub crag: f64,
    pub hill: f64,
    pub pool: f64,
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
            long: self.long,
            crag: self.crag,
            hill: self.hill,
            pool: self.pool,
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
        self.long += o.long * w;
        self.crag += o.crag * w;
        self.hill += o.hill * w;
        self.pool += o.pool * w;
    }
}

const fn st(amp: f64, wavelength: f64, octaves: f64, warp: f64, ridged: f64, mask_coarse: f64, mask_at: f64, terrace: f64, step_ft: f64, channel: f64, channel_w: f64) -> ReliefStyle {
    ReliefStyle { amp, wavelength, octaves, warp, ridged, mask_coarse, mask_at, terrace, step_ft, channel, channel_w, long: 0.0, crag: 0.0, hill: 0.0, pool: 0.0 }
}

/// Each biome's relief: meadows rolling with flat patches and a ditch now and then, forests
/// lumpier, steppe and savanna long low continuous swells with shallow dry gullies, hot deserts long
/// dune crests, cold deserts stepped mesas cut by arroyos, salt flats all but flat, alpine broad
/// calm swells with a few large outcrops, volcanic ground broken and sharp, swamps at their water
/// table (pools and channels between low mounds, `pool_at`), open water none.
pub fn style(b: Biome) -> ReliefStyle {
    let mut s = base_style(b);
    match b {
        Biome::Steppe | Biome::Savanna => {
            s.long = 9.0;
            s.hill = 6.0;
        }
        Biome::Grassland => s.hill = 6.0,
        Biome::Swamp => s.pool = 1.0,
        Biome::Alpine => s.crag = 18.0,
        _ => {}
    }
    s
}

fn base_style(b: Biome) -> ReliefStyle {
    //                                   amp   wl   oct  warp ridge coarse at  terr step chan  w
    match b {
        Biome::Ocean | Biome::Lake => st(0.0, 16.0, 1.0, 0.0, 0.0, 0.5, 0.0, 0.0, 4.0, 0.0, 0.1),
        Biome::Grassland => st(11.0, 16.0, 2.0, 4.0, 0.0, 0.6, 0.0, 0.0, 4.0, 1.5, 0.10),
        Biome::TemperateForest | Biome::TemperateRainforest => st(12.0, 12.0, 2.5, 5.0, 0.1, 0.4, -0.15, 0.0, 4.0, 2.0, 0.10),
        Biome::Jungle => st(12.0, 12.0, 2.5, 6.0, 0.15, 0.3, -0.2, 0.0, 4.0, 2.2, 0.11),
        Biome::Taiga => st(11.0, 10.0, 2.5, 4.0, 0.25, 0.4, -0.1, 0.0, 4.0, 1.5, 0.09),
        Biome::Blight => st(9.0, 12.0, 2.0, 5.0, 0.1, 0.4, -0.05, 0.0, 4.0, 1.5, 0.10),
        Biome::Steppe | Biome::Savanna => st(3.5, 32.0, 1.0, 8.0, 0.0, 0.8, -1.5, 0.0, 4.0, 1.2, 0.07),
        Biome::HotDesert => st(12.0, 28.0, 1.5, 8.0, 0.45, 0.7, -0.2, 0.0, 4.0, 0.0, 0.08),
        Biome::ColdDesert => st(14.0, 18.0, 2.0, 5.0, 0.2, 0.6, -0.05, 0.6, 4.0, 2.5, 0.09),
        Biome::SaltFlat => st(2.5, 24.0, 1.0, 4.0, 0.0, 0.8, 0.3, 0.0, 4.0, 0.5, 0.06),
        Biome::Tundra => st(7.0, 10.0, 2.5, 4.0, 0.0, 0.4, -0.1, 0.0, 4.0, 1.0, 0.06),
        Biome::Ice => st(6.0, 14.0, 2.0, 5.0, 0.3, 0.5, 0.0, 0.0, 4.0, 0.0, 0.08),
        Biome::Alpine => st(9.0, 28.0, 1.0, 6.0, 0.0, 0.9, -0.3, 0.0, 5.0, 1.0, 0.07),
        Biome::Volcanic => st(18.0, 9.0, 3.0, 4.0, 0.5, 0.3, -0.1, 0.3, 4.0, 1.0, 0.08),
        Biome::Swamp => st(3.0, 8.0, 1.5, 4.0, 0.0, 0.4, -0.3, 0.0, 4.0, 0.0, 0.1),
        Biome::Ashland => st(10.0, 14.0, 2.0, 5.0, 0.2, 0.5, -0.05, 0.2, 3.0, 1.0, 0.08),
    }
}

/// The relief (ft) at global square coordinates (x, y) (a square's centre is its index + 0.5).
pub fn relief_at(seed: u64, x: f64, y: f64, m: &ReliefMix) -> f64 {
    let amp: f64 = m.band.iter().sum::<f64>() + m.long + m.crag + m.hill;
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
        // Long low swells, stretched along one way per world (a prevailing wind's).
        if m.long > 1e-3 {
            let (dx, dy) = long_dir(seed);
            let (u, v) = (wx * dx + wy * dy, wy * dx - wx * dy);
            h += m.long * gradient2(s(15), u / LONG_WL[1], v / LONG_WL[0]);
        }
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
        // (After the patches, so they stand whole.) A few broad rises on open ground, 4-8 ft over
        // the ground round them, gentle all round: somewhere to take the high ground.
        if m.hill > 1e-3 {
            let (d, k) = cell_bump(s(18), x, y, HILL_CELL, HILL_P, HILL_R, HILL_ELONG);
            if d < 1.0 {
                h += m.hill * (0.67 + 0.66 * k) * (1.0 - smoothstep(0.0, 1.0, d));
            }
        }
        // A few isolated crags: lumpy round outlines, steep from a narrow rounded tip to the foot
        // (a dome's level top would read as a crater's floor inside a ring of rock).
        if m.crag > 1e-3 {
            let (d, k) = cell_bump(s(16), x, y, CRAG_CELL, CRAG_P, CRAG_R, CRAG_ELONG);
            if d < 1.3 {
                let d = d * (1.0 + 0.2 * gradient2(s(17), x / CRAG_WOB_WL, y / CRAG_WOB_WL));
                h += m.crag * (0.6 + 0.4 * k) * (1.0 - smoothstep(0.0, 1.0, d));
            }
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

/// The nearest bump of a lattice of `cell`-square cells at square coordinates (x, y): by lot `p`
/// one per cell, anywhere in it, radius `r` squares, stretched up to `elong` along its own way
/// (its reach, to 1.3 radii, under a cell, so the 3 x 3 cells round a square hold every bump reaching it). Its
/// distance in radii (infinite: none) and a lot 0..1 for its size.
fn cell_bump(seed: u64, x: f64, y: f64, cell: f64, p: f64, r: [f64; 2], elong: f64) -> (f64, f64) {
    let (cx, cy) = (crate::core::floor(x / cell) as i64, crate::core::floor(y / cell) as i64);
    let mut best = (f64::INFINITY, 0.0);
    for j in cy - 1..=cy + 1 {
        for i in cx - 1..=cx + 1 {
            let h = hash2(seed, i, j);
            if unit(h) >= p {
                continue;
            }
            let mut rng = Pcg32::new(h, 7);
            let (px, py) = ((i as f64 + rng.next_f64()) * cell, (j as f64 + rng.next_f64()) * cell);
            let (rad, e) = (rng.range(r[0], r[1]), rng.range(1.0, elong));
            let (ox, oy) = (x - px, y - py);
            // (1.3 radii: a crag's outline wobbles out to there.)
            if crate::core::fabs(ox) > 1.3 * rad * e || crate::core::fabs(oy) > 1.3 * rad * e {
                continue;
            }
            let (a, b) = (rng.range(-1.0, 1.0), rng.range(-1.0, 1.0));
            let l = crate::core::sqrt(a * a + b * b).max(1e-3);
            let (dx, dy) = (a / l, b / l);
            let (u, v) = ((ox * dx + oy * dy) / e, oy * dx - ox * dy);
            let d = crate::core::sqrt(u * u + v * v) / rad;
            let k = rng.next_f64();
            if d < best.0 {
                best = (d, k);
            }
        }
    }
    best
}

/// The long swells' run (a unit vector), one per world.
fn long_dir(seed: u64) -> (f64, f64) {
    let r = hash2(seed, 0x10, 0x7e12);
    let (a, b) = ((r & 0xffff) as f64 / 32768.0 - 1.0, ((r >> 16) & 0xffff) as f64 / 32768.0 - 1.0);
    let l = crate::core::sqrt(a * a + b * b);
    if l < 1e-3 { (1.0, 0.0) } else { (a / l, b / l) }
}

/// How much (0..1) a square is the swamp's at global square coordinates (x, y): its blended
/// weight, pushed about by noise where it is neither, so the border winds and frays instead of
/// following the biome lattice. 0 where the weight is under 0.05.
pub fn swamp_weight(seed: u64, x: f64, y: f64, m: &ReliefMix) -> f64 {
    let p = m.pool.min(1.0);
    if p < 0.05 {
        return 0.0;
    }
    if p > 0.999 {
        return 1.0;
    }
    let s = |k: i64| hash2(seed, k, 0x7e13);
    let n = gradient2(s(7), x / EDGE_WL[0], y / EDGE_WL[0]) + 0.4 * gradient2(s(8), x / EDGE_WL[1], y / EDGE_WL[1]);
    (p + 2.4 * p * (1.0 - p) * n).clamp(0.0, 1.0)
}

/// How wet (0..1) a swamp's ground is at global square coordinates (x, y) with swamp weight `e`
/// (`swamp_weight`): 1 in its pools and channels, 0 on the mounds between. Fewer and smaller pools
/// toward the swamp's edge (none under weight 0.3), and more or fewer from stretch to stretch (a
/// slow mask: mostly mud with a few ponds here, a maze of water there).
pub fn pool_at(seed: u64, x: f64, y: f64, e: f64) -> f64 {
    if e < 0.3 {
        return 0.0;
    }
    let s = |k: i64| hash2(seed, k, 0x7e13);
    let (wx, wy) = (x + 5.0 * gradient2(s(1), x / WARP_WL, y / WARP_WL), y + 5.0 * gradient2(s(2), x / WARP_WL, y / WARP_WL));
    let edge = smoothstep(0.3, 1.0, e);
    let prev = gradient2(s(9), x / PREV_WL, y / PREV_WL);
    let blob = gradient2(s(3), wx / POOL_WL[0], wy / POOL_WL[0]) + 0.5 * gradient2(s(4), wx / POOL_WL[1], wy / POOL_WL[1]);
    // (Pushed harder toward mud than toward water: dry stretches ~10-15% water, dense ones ~60%.)
    let t = POOL_AT - PREV * prev * if prev > 0.0 { 0.3 } else { 1.0 } + 0.7 * (1.0 - edge);
    let pond = smoothstep(t - 0.08, t + 0.08, blob);
    let (a, b) = (gradient2(s(5), wx / SLOUGH_WL, wy / SLOUGH_WL), gradient2(s(6), wx / SLOUGH_WL, wy / SLOUGH_WL));
    let w = SLOUGH_W * edge * smoothstep(-0.25, 0.45, prev);
    let chan = 1.0 - smoothstep(0.4 * w, w.max(1e-6), crate::core::fabs(a - b));
    pond.max(chan)
}

/// Pool threshold on the blob noise: lower, more water.
const POOL_AT: f64 = 0.04;

/// Depth (ft) of a swamp's pools under its table at swamp weight `e`: shallower toward its edge.
pub fn pool_ft(e: f64) -> f64 {
    POOL_FT * (0.35 + 0.65 * smoothstep(0.3, 1.0, e))
}

/// The swamp's water table (ft) under ground of height `base` (before relief) at swamp weight `e`:
/// at the ground's level wherever pools can be, sinking out of reach past them.
pub fn water_table(base: f64, e: f64) -> f64 {
    let t = 1.0 - smoothstep(0.05, 0.3, e);
    base - TABLE_DROP * t * t
}

/// The blended style per square of the `dim`² grid whose (0, 0) is global square (gx0, gy0), from
/// the biome at the lattice's nodes (every `RELIEF_CELL` squares, at their true world positions),
/// each square reading the lattice a little off its place (`MIX_WOB`, by noise on its global
/// coordinates) so the styles' borders wind.
pub fn mixes(seed: u64, t0: &T0, gx0: i64, gy0: i64, dim: usize) -> Vec<ReliefMix> {
    let rc = RELIEF_CELL;
    let reach = (1.5 * MIX_WOB) as i64 + 1;
    let (cx0, cy0) = ((gx0 - reach).div_euclid(rc), (gy0 - reach).div_euclid(rc));
    let (cx1, cy1) = ((gx0 + dim as i64 - 1 + reach).div_euclid(rc) + 1, (gy0 + dim as i64 - 1 + reach).div_euclid(rc) + 1);
    let nw = (cx1 - cx0 + 1) as usize;
    let mut nodes = Vec::with_capacity(nw * (cy1 - cy0 + 1) as usize);
    for cy in cy0..=cy1 {
        for cx in cx0..=cx1 {
            let (wx, wy) = (((cx * rc) as f64 + 0.5) * SQUARE_FT, ((cy * rc) as f64 + 0.5) * SQUARE_FT);
            nodes.push(style(Biome::from_u8(t0.sample_biome(wx, wy, t0.biome_warp(wx, wy))[0])).mix());
        }
    }
    let s = |k: i64| hash2(seed, k, 0x7e14);
    let mut out = Vec::with_capacity(dim * dim);
    for j in 0..dim as i64 {
        for i in 0..dim as i64 {
            let (gx, gy) = ((gx0 + i) as f64, (gy0 + j) as f64);
            let (fx, fy) = (gx + MIX_WOB * gradient2(s(1), gx / MIX_WOB_WL, gy / MIX_WOB_WL), gy + MIX_WOB * gradient2(s(2), gx / MIX_WOB_WL, gy / MIX_WOB_WL));
            let (cx, cy) = (crate::core::floor(fx / rc as f64), crate::core::floor(fy / rc as f64));
            let (tx, ty) = (smoothstep(0.0, 1.0, fx / rc as f64 - cx), smoothstep(0.0, 1.0, fy / rc as f64 - cy));
            let n = ((cy as i64 - cy0) as usize) * nw + (cx as i64 - cx0) as usize;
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
        let ms = mixes(rseed, t0, gx0, gy0, dim);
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

/// An outcrop keeps its ink: where the ground's grade passes `OUTCROP_AT` (where a steep face
/// starts to draw, so the soft ground round it meets it without a step) and the field's own grade
/// passes `OUTCROP`.
const OUTCROP_AT: f64 = 0.45;
const OUTCROP: f64 = 0.3;
/// Least relief (ft) within `MARGIN` squares for a square to count as in the field's swells. The
/// margin is the halo's width, so a chunk's edge square sees what the same square would mid-chunk
/// (at 2 it couldn't see past the halo and lost its mark: an inked rim along chunk edges); the
/// lower threshold keeps the soft share about what 1 ft over 2 squares gave.
const NOTICED_FT: f32 = 0.55;
const MARGIN: usize = 1;

/// The `HS`² soft mask for the field (`relief`: its value per halo square): squares by noticeable
/// relief whose ground before it (`base`) is gentle, except the field's own steep outcrops.
pub(super) fn soft_mask(relief: &[f32], base: &[f32]) -> Vec<bool> {
    let n = HS;
    let total: Vec<f32> = relief.iter().zip(base).map(|(r, b)| r + b).collect();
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
            let outcrop = soft_relief::grade(&total, x, y) >= OUTCROP_AT && soft_relief::grade(relief, x, y) >= OUTCROP;
            out[y * n + x] = near && soft_relief::grade(base, x, y) < soft_relief::GENTLE && !outcrop;
        }
    }
    out
}
