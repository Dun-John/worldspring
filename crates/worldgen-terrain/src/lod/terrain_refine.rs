//! Terrain height tiles for every quadtree level.
//!
//! Levels coarser than `first_refine_level` sample the T0 grid. Finer levels are
//! Catmull-Rom interpolation of the parent tile plus band-limited detail noise whose
//! wavelength is below what the parent can represent, so the parent's shape is kept.
//!
//! Invariant (seams): every sample, halo included, is a pure function of its global
//! lattice index at that level. Positions are always `global_index * spacing` (exact in
//! f64), and every stencil reads only parent samples that exist in the parent's halo.

use super::bluffs;
use super::rivers::{self, Piece};
use super::relief::Relief;
use super::roads::{self, RoadPiece};
use crate::World;
use crate::core::{
    noise::{Gradient, smoothstep},
    rng,
    tile::{HALO, PADDED, TILE_N, TileKey},
};
use crate::t0::{T0, biome::Biome, hydro::DRY};

/// Detail amplitude scale: amplitude = C * wavelength^H (ft).
const DETAIL_C: f64 = 0.05;
const DETAIL_H: f64 = 0.8;
/// Detail wavelength in samples of the level being generated.
const DETAIL_WAVELENGTH: f64 = 5.0;

/// Each level's detail lattice is turned its own way (cos, sin), so the levels' rows never line up with
/// each other or the tile's (which shows as a weave).
const TURNS: [(f64, f64); 4] = [(0.8, 0.6), (12.0 / 13.0, -5.0 / 13.0), (0.6, 0.8), (15.0 / 17.0, 8.0 / 17.0)];

/// A turned lattice's coordinate at sample (a along, b across).
#[inline]
fn lattice(a: i64, b: i64, turn: (f64, f64), wavelength: f64) -> f64 {
    (a as f64 * turn.0 + b as f64 * turn.1) / wavelength
}

/// Wavelength (ft) of the slow patch mask that makes stretches of hilly ground beside flat
/// ground. It shapes a level's detail fully while the detail's wavelength is under an eighth of
/// it, and not at all from a half (the product would leave the level's band).
const PATCH_WL_FT: f64 = 12_000.0;

/// A biome's map relief: (detail factor, patch contrast, ridged share). The factor scales the
/// refinement detail, the contrast how far the patch mask moves it (factor x 1 -/+ contrast),
/// the ridged share how much of it has sharp crests. In step with the battlemap field's
/// styles (`battlemap::relief_field::style`): grassland rolling and patchy, steppe and savanna
/// long and low, desert dunes, alpine broken, swamps and salt flats near flat, water none.
fn biome_relief(b: Biome) -> [f64; 3] {
    match b {
        Biome::Ocean | Biome::Lake => [0.0, 0.0, 0.0],
        Biome::Grassland => [2.4, 0.85, 0.0],
        Biome::TemperateForest | Biome::TemperateRainforest => [1.9, 0.7, 0.0],
        Biome::Jungle => [1.9, 0.7, 0.1],
        Biome::Taiga => [1.8, 0.7, 0.1],
        Biome::Blight => [1.5, 0.6, 0.0],
        Biome::Steppe | Biome::Savanna => [1.4, 0.35, 0.0],
        Biome::HotDesert => [2.2, 0.5, 0.35],
        Biome::ColdDesert => [1.8, 0.6, 0.15],
        Biome::SaltFlat => [0.15, 0.0, 0.0],
        Biome::Tundra => [1.2, 0.6, 0.0],
        Biome::Ice => [1.0, 0.3, 0.2],
        Biome::Alpine => [2.0, 0.6, 0.5],
        Biome::Volcanic => [1.9, 0.7, 0.35],
        Biome::Swamp => [0.2, 0.0, 0.0],
        Biome::Ashland => [1.5, 0.6, 0.15],
    }
}

/// `biome_relief` bilinear on the T0 grid (cell (i, j) sits at (i, j) x `cell_ft`, each cell its
/// two biomes blended), with the four corners kept while a row stays in one cell.
struct BiomeRelief<'a> {
    t0: &'a T0,
    cell: (usize, usize),
    corners: [[f64; 3]; 4],
}

impl<'a> BiomeRelief<'a> {
    fn new(t0: &'a T0) -> Self {
        BiomeRelief { t0, cell: (usize::MAX, usize::MAX), corners: [[0.0; 3]; 4] }
    }

    fn texel(&self, i: usize, j: usize) -> [f64; 3] {
        let b = self.t0.biome.get(i, j);
        let (p, q) = (biome_relief(Biome::from_u8((b & 0xff) as u8)), biome_relief(Biome::from_u8(((b >> 8) & 0xff) as u8)));
        // The blend byte holds twice the secondary's share (`biome::classify`).
        let t = 0.5 * ((b >> 16) & 0xff) as f64 / 255.0;
        [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]
    }

    fn at(&mut self, x_ft: f64, y_ft: f64) -> [f64; 3] {
        let g = &self.t0.biome;
        let (cx, cy) = ((x_ft / self.t0.cell_ft).max(0.0), (y_ft / self.t0.cell_ft).max(0.0));
        let (i, j) = ((crate::core::floor(cx) as usize).min(g.w.saturating_sub(2)), (crate::core::floor(cy) as usize).min(g.h.saturating_sub(2)));
        if self.cell != (i, j) {
            self.cell = (i, j);
            self.corners = [self.texel(i, j), self.texel(i + 1, j), self.texel(i, j + 1), self.texel(i + 1, j + 1)];
        }
        let (fx, fy) = ((cx - i as f64).clamp(0.0, 1.0), (cy - j as f64).clamp(0.0, 1.0));
        let c = &self.corners;
        let mut out = [0.0; 3];
        for k in 0..3 {
            let top = c[0][k] + (c[1][k] - c[0][k]) * fx;
            let bot = c[2][k] + (c[3][k] - c[2][k]) * fx;
            out[k] = top + (bot - top) * fy;
        }
        out
    }
}

/// Padded heights: `PADDED`² f32, row-major; sample (i, j) of the tile, with i and j in
/// `-HALO ..= TILE_N + HALO`, lives at `(j + HALO) * PADDED + (i + HALO)`.
pub type Padded = Vec<f32>;

#[inline]
pub fn padded_index(i: i64, j: i64) -> usize {
    ((j + HALO as i64) as usize) * PADDED + (i + HALO as i64) as usize
}

/// Gully spacing and blending-cell size, in samples of the level being generated.
const GULLY_SPACING: f64 = 3.0;
const GULLY_CELL: f64 = 8.0;
/// Rivers re-carve a band this many samples wide at each level (coarser levels carved the
/// broad valley already; finer levels sharpen the channel).
const CARVE_REACH_SAMPLES: f64 = 8.0;
/// Ground left unstepped round a settlement's pad (ft): no cliff at a town's edge.
const CLIFF_CLEAR_FT: f64 = 2_000.0;
/// Refined levels step terraced ground again down to this sample spacing (ft): the risers
/// halve with the samples level by level, so on battlemaps a cliff face is a few squares wide
/// (the 5- and 2.5-ft levels below only interpolate it).
pub const SHARPEN_MIN_FT: f64 = 5.0;
/// Water over a ford's bed (ft): wading depth.
pub const FORD_DEPTH_FT: f32 = 0.8;
/// Levels with coarser sample spacing than this skip carving.
const CARVE_MAX_SPACING_FT: f64 = 2_500.0;

pub struct TerrainOut {
    /// Final (carved) heights, `PADDED`².
    pub padded: Padded,
    /// River water surface per padded sample (`DRY` outside channels).
    pub river_water: Vec<f32>,
    /// `T0::sample_water` per padded sample (lakes and the sea; looked up for the shore banks).
    pub still: Vec<f32>,
    /// River polylines near the tile, sampled for this level.
    pub pieces: Vec<Piece>,
    /// Road polylines near the tile, sampled for this level.
    pub roads: Vec<RoadPiece>,
    /// Road class + 1 per padded sample (0 = none); empty where roads are not carved.
    pub road_mask: Vec<u8>,
}

pub fn terrain_tile(world: &World, t0: &T0, key: &TileKey, parent: Option<&[f32]>) -> TerrainOut {
    let g = &world.geom;
    let s = g.spacing_ft(key.level);
    let (ox, oy) = g.tile_origin_ft(key);
    let size = g.tile_size_ft(key.level);
    let refined = key.level >= g.first_refine_level;
    let road_pad = (HALO as f64 + CORRIDOR_OUT_SAMPLES) * s + 200.0;
    let carves_roads = refined && s <= roads::CARVE_MAX_SPACING_FT;
    // (Roadmap 7 P5) Where beds are carved, the roads from twice as far as a bridge squares them
    // (`roads::square_bridges`: its run and the line it looks at), on the rivers out once that far.
    let mut road_pieces = roads::pieces(&t0.roads, [ox, oy, ox + size, oy + size], road_pad + if carves_roads { 2.0 * roads::BRIDGE_SQUARE_REACH_FT } else { 0.0 }, s.max(20.0));
    if carves_roads && !road_pieces.is_empty() {
        let far = rivers::pieces(&t0.rivers, [ox, oy, ox + size, oy + size], &|_| road_pad + roads::BRIDGE_SQUARE_REACH_FT, s, t0.cell_ft);
        roads::square_bridges(&mut road_pieces, &far);
    }
    // Road corridors: refinement detail fades out near roads at every level, so the ground
    // stays close to the road's profile and the bed only cuts and fills where the grade
    // demands it (instead of a dike or a trench as deep as the detail beside it).
    let corridor = refined.then(|| road_corridor(&road_pieces, key, s));
    // The local bluffs stand on the ground: taken off the parent, put back at the end.
    // (Padded sample (0, 0) is lattice index -HALO: position = global index * spacing.)
    let corner = |k: &TileKey, s: f64| [(k.x as i64 * TILE_N as i64 - HALO as i64) as f64 * s, (k.y as i64 * TILE_N as i64 - HALO as i64) as f64 * s];
    let hills = if refined && s <= bluffs::MAX_SPACING_FT {
        // (The parent's halo reaches past the tile's.)
        let (up, o) = (TileKey { level: key.level - 1, x: key.x / 2, y: key.y / 2, ..*key }, 2.0 * s);
        let from = corner(&up, o);
        let to = PADDED as f64 * o;
        Some((bluffs::hills(world, t0, [from[0], from[1], from[0] + to, from[1] + to], o), from, o))
    } else {
        None
    };
    let bare = hills.as_ref().and_then(|(list, from, o)| {
        let ([is, _], [_, js]) = (parent_reads(key.x), parent_reads(key.y));
        let over = bluffs::heights(list, *from, *o, PADDED, is, js)?;
        Some(parent?.iter().zip(&over).map(|(h, b)| h - b).collect::<Vec<f32>>())
    });
    let parent = bare.as_deref().or(parent);
    let (mut padded, still) = if refined {
        refine(world, t0, parent.expect("refined levels need the parent tile"), key, corridor.as_deref(), &t0.relief)
    } else {
        (sample_t0(world, t0, key), vec![DRY; PADDED * PADDED])
    };
    let mut still = still;
    // Shore banks: a pure function of position, applied at every level (idempotent), so
    // lake and sea shores follow the smooth water contour at any zoom. (Refined levels apply
    // them inside `refine`, sharing the water lookup.)
    if !refined {
        for j in -(HALO as i64)..=(TILE_N + HALO) as i64 {
            for i in -(HALO as i64)..=(TILE_N + HALO) as i64 {
                let (level, mask) = t0.sample_lake((key.x as i64 * TILE_N as i64 + i) as f64 * s, (key.y as i64 * TILE_N as i64 + j) as f64 * s);
                let k = padded_index(i, j);
                padded[k] = T0::shore_bank(padded[k] as f64, level, mask) as f32;
                still[k] = if mask >= 0.5 { level } else { DRY };
            }
        }
    }
    let mut river_water = vec![DRY; PADDED * PADDED];
    // Each river is sampled as far out as it carves (plus the halo and a sample of slack).
    let pieces = rivers::pieces(&t0.rivers, [ox, oy, ox + size, oy + size], &|w| rivers::carve_reach(w, s, CARVE_REACH_SAMPLES) + (HALO as f64 + 1.0) * s, s, t0.cell_ft);
    // Padded sample (0, 0) is lattice index -HALO: position = global index * spacing.
    let origin = [(key.x as i64 * TILE_N as i64 - HALO as i64) as f64 * s, (key.y as i64 * TILE_N as i64 - HALO as i64) as f64 * s];
    // Coarse levels already have the T0 valleys and cannot resolve a channel; carving
    // starts where samples get fine enough to matter (children carve for themselves).
    if refined && s <= CARVE_MAX_SPACING_FT {
        // (Settlement pads, as `refine` resets them: no levee raised over the ground a layout was
        // planned on.)
        let span = size + 2.0 * (HALO as f64 + 1.0) * s;
        let pads: Vec<(f64, f64, f64)> = crate::t0::radii::pads(t0)
            .filter(|&(x, y, r)| {
                let e = crate::t0::radii::pad_extent(r);
                x + e >= origin[0] && x - e <= origin[0] + span && y + e >= origin[1] && y - e <= origin[1] + span
            })
            .collect();
        let pad = |x: f64, y: f64| {
            pads.iter().fold(0.0f64, |m, &(px, py, r)| {
                if (x - px).abs() >= crate::t0::radii::pad_extent(r) || (y - py).abs() >= crate::t0::radii::pad_extent(r) {
                    return m;
                }
                m.max(crate::t0::radii::pad_weight(crate::core::sqrt((x - px) * (x - px) + (y - py) * (y - py)), r))
            })
        };
        rivers::carve(&pieces, &mut padded, &mut river_water, PADDED, origin, s, CARVE_REACH_SAMPLES, &|x, y| t0.sample_water(x, y), &pad);
    }
    // Road beds after the rivers: a road keeps its bed (an embankment to the bank where it
    // crosses a valley) and leaves the water to the river, which its bridge spans.
    let mut road_mask = Vec::new();
    if carves_roads {
        road_mask = roads::carve(&road_pieces, &mut padded, &river_water, &still, PADDED, origin, s);
        // Fords: the bed under the road comes up to a wading depth.
        for c in roads::river_crossings(&road_pieces, &pieces).iter().filter(|c| c.kind == crate::t0::roads::CrossingKind::Ford) {
            let (along, across) = (c.half_span() + 3.0, 0.5 * c.class.width_ft() + 3.0);
            let r = along.max(across) + s;
            let (i0, i1) = (((c.at[0] - r - origin[0]) / s).ceil().max(0.0) as usize, (((c.at[0] + r - origin[0]) / s).floor().max(0.0) as usize).min(PADDED - 1));
            let (j0, j1) = (((c.at[1] - r - origin[1]) / s).ceil().max(0.0) as usize, (((c.at[1] + r - origin[1]) / s).floor().max(0.0) as usize).min(PADDED - 1));
            for j in j0..=j1 {
                for i in i0..=i1 {
                    let k = j * PADDED + i;
                    let (a, x) = c.local([origin[0] + i as f64 * s, origin[1] + j as f64 * s]);
                    if river_water[k] > DRY && a.abs() <= along && x.abs() <= across {
                        padded[k] = padded[k].max(river_water[k] - FORD_DEPTH_FT);
                    }
                }
            }
        }
    }
    if let Some(over) = hills.and_then(|(list, ..)| bluffs::heights(&list, origin, s, PADDED, 0..PADDED, 0..PADDED)) {
        padded.iter_mut().zip(&over).for_each(|(h, b)| *h += b);
    }
    TerrainOut { padded, river_water, still, pieces, roads: road_pieces, road_mask }
}

fn sample_t0(world: &World, t0: &T0, key: &TileKey) -> Padded {
    let s = world.geom.spacing_ft(key.level);
    let (gx0, gy0) = (key.x as i64 * TILE_N as i64, key.y as i64 * TILE_N as i64);
    let h = HALO as i64;
    let mut out = vec![0f32; PADDED * PADDED];
    for j in -h..=TILE_N as i64 + h {
        let y = (gy0 + j) as f64 * s;
        for i in -h..=TILE_N as i64 + h {
            let x = (gx0 + i) as f64 * s;
            out[padded_index(i, j)] = t0.sample(x, y, s) as f32;
        }
    }
    // (The hills between the T0 cells, as `refine` takes them off again.)
    let from = [(gx0 - h) as f64 * s, (gy0 - h) as f64 * s];
    if let Some(hills) = t0.relief.tile_grid(t0, from, s, PADDED) {
        out.iter_mut().zip(hills.iter()).for_each(|(h, r)| *h += r);
    }
    out
}

/// Catmull-Rom at t = 0.5.
const HALF: [f32; 4] = [-0.0625, 0.5625, 0.5625, -0.0625];

/// Road corridors, in samples of the level: detail is gone within `IN` and back by `OUT`.
const CORRIDOR_IN_SAMPLES: f64 = 1.0;
const CORRIDOR_OUT_SAMPLES: f64 = 3.5;

/// Detail weight per padded sample (1 = full detail, 0 on the road).
fn road_corridor(pieces: &[RoadPiece], key: &TileKey, s: f64) -> Vec<f32> {
    let mut w = vec![1f32; PADDED * PADDED];
    let origin = [(key.x as i64 * TILE_N as i64 - HALO as i64) as f64 * s, (key.y as i64 * TILE_N as i64 - HALO as i64) as f64 * s];
    // The mask is smooth over several samples: half-sample vertices are plenty (the road
    // pieces are sampled far more finely for carving). A vertex is kept where the line enters
    // a new world-grid cell, so neighbouring tiles thin a road identically.
    let cell = 0.5 * s;
    let key = |p: [f64; 2]| (crate::core::floor(p[0] / cell) as i64, crate::core::floor(p[1] / cell) as i64);
    for piece in pieces {
        let half = 0.5 * piece.class.width_ft();
        let (w_in, w_out) = (half + CORRIDOR_IN_SAMPLES * s, half + CORRIDOR_OUT_SAMPLES * s);
        let last = piece.pts.len().saturating_sub(1);
        let pts: Vec<[f64; 2]> = piece.pts.iter().enumerate().filter(|&(i, c)| i == 0 || i == last || key(c.p) != key(piece.pts[i - 1].p)).map(|(_, c)| c.p).collect();
        for seg in pts.windows(2) {
            let (a, b) = (seg[0], seg[1]);
            let (sx0, sx1) = ((a[0].min(b[0]) - w_out - origin[0]) / s, (a[0].max(b[0]) + w_out - origin[0]) / s);
            let (sy0, sy1) = ((a[1].min(b[1]) - w_out - origin[1]) / s, (a[1].max(b[1]) + w_out - origin[1]) / s);
            if sx1 < 0.0 || sy1 < 0.0 || sx0 > (PADDED - 1) as f64 || sy0 > (PADDED - 1) as f64 {
                continue;
            }
            let (ix0, ix1) = (sx0.ceil().max(0.0) as usize, (sx1.floor() as usize).min(PADDED - 1));
            let (iy0, iy1) = (sy0.ceil().max(0.0) as usize, (sy1.floor() as usize).min(PADDED - 1));
            let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
            let len2 = (dx * dx + dy * dy).max(1e-9);
            for iy in iy0..=iy1 {
                let py = origin[1] + iy as f64 * s;
                for ix in ix0..=ix1 {
                    let px = origin[0] + ix as f64 * s;
                    let t = (((px - a[0]) * dx + (py - a[1]) * dy) / len2).clamp(0.0, 1.0);
                    let (cx, cy) = (a[0] + dx * t - px, a[1] + dy * t - py);
                    let d = crate::core::sqrt(cx * cx + cy * cy);
                    let k = iy * PADDED + ix;
                    w[k] = w[k].min(smoothstep(w_in, w_out, d) as f32);
                }
            }
        }
    }
    w
}

/// The parent's padded samples `refine` reads for a child at `at` (its tile x or y): by column, and by row.
fn parent_reads(at: u32) -> [std::ops::Range<usize>; 2] {
    let (n, h) = (TILE_N as i64, HALO as i64);
    let off = (at & 1) as i64 * (n / 2);
    let reads = |lo: i64, hi: i64| ((lo + h).max(0) as usize)..(((hi + h + 1) as usize).min(PADDED));
    [reads(off - h / 2 - 1, off + n / 2 + h / 2 + 2), reads(off - h / 2 - 1, off + n / 2 + h / 2 + 1)]
}

/// The refined heights, and `T0::sample_water` per padded sample (looked up for the banks).
fn refine(world: &World, t0: &T0, parent: &[f32], key: &TileKey, corridor: Option<&[f32]>, relief: &Relief) -> (Padded, Vec<f32>) {
    assert_eq!(parent.len(), PADDED * PADDED);
    let p = world.params();
    let s = world.geom.spacing_ft(key.level);
    let h = HALO as i64;
    let n = TILE_N as i64;
    // Child sample c maps to parent coordinate off + c/2, where off is 0 or 128.
    let off_x = (key.x & 1) as i64 * (n / 2);
    let off_y = (key.y & 1) as i64 * (n / 2);
    let par = |pi: i64, pj: i64| parent[padded_index(pi, pj)];

    // Horizontal pass over the parent rows the vertical pass will need.
    let pj_min = off_y - h / 2 - 1;
    let pj_max = off_y + n / 2 + h / 2 + 1;
    // The hills between the T0 cells (`lod::relief`) are laid on whole at every level: the parent's
    // are taken off first.
    let (up, o) = (TileKey { level: key.level - 1, x: key.x / 2, y: key.y / 2, ..*key }, 2.0 * s);
    let corner = |k: &TileKey, s: f64| [(k.x as i64 * n - h) as f64 * s, (k.y as i64 * n - h) as f64 * s];
    let under = relief.kept_grid(corner(&up, o), o, PADDED).unwrap_or_else(|| {
        let ([is, _], [_, js]) = (parent_reads(key.x), parent_reads(key.y));
        relief.grid(t0, corner(&up, o), o, PADDED, is, js).map(std::rc::Rc::new)
    });
    let bared: Option<Vec<f32>> = under.map(|u| parent.iter().zip(u.iter()).map(|(p, u)| p - u).collect());
    let bared = bared.as_deref().unwrap_or(parent);
    let bare = |pi: i64, pj: i64| bared[padded_index(pi, pj)];
    let rows = (pj_max - pj_min + 1) as usize;
    let mut tmp = vec![0f32; rows * PADDED];
    for r in 0..rows {
        let pj = pj_min + r as i64;
        for c in -h..=n + h {
            let t = 2 * off_x + c;
            let pu = t.div_euclid(2);
            let v = if t & 1 == 0 {
                bare(pu, pj)
            } else {
                HALF[0] * bare(pu - 1, pj) + HALF[1] * bare(pu, pj) + HALF[2] * bare(pu + 1, pj) + HALF[3] * bare(pu + 2, pj)
            };
            tmp[r * PADDED + (c + h) as usize] = v;
        }
    }
    let row = |pj: i64, c: i64| tmp[(pj - pj_min) as usize * PADDED + (c + h) as usize];

    let seed = rng::hash2(world.stream("lod.detail"), key.level as i64, 0);
    let gseed = rng::hash2(world.stream("lod.gully"), key.level as i64, 0);
    let wavelength = DETAIL_WAVELENGTH * s;
    // (Quieter where a level's detail is wider than a battlemap's own relief: there it only crumples the map.)
    let amp = DETAIL_C * libm::pow(wavelength, DETAIL_H) * p.ruggedness * (1.0 - 0.4 * smoothstep(8.0, 24.0, s));
    let (gx0, gy0) = (key.x as i64 * n, key.y as i64 * n);
    let inv_2s = 1.0 / (2.0 * s);
    // Settlement pads: towns and their fields stand on the smooth ground their layout was
    // planned on (the T0 surface in its river valleys, `town::PlanGround`): over each pad
    // (`town::pad_weight`) the ground is reset to it, fine detail and all, so shorelines,
    // piers and buildings agree with the drawn terrain.
    let (tx0, ty0, tx1, ty1) = ((gx0 - h) as f64 * s, (gy0 - h) as f64 * s, (gx0 + n + h) as f64 * s, (gy0 + n + h) as f64 * s);
    // (And the world's own sites with buildings: `radii::pads`.)
    let pads: Vec<(f64, f64, f64)> = crate::t0::radii::pads(t0)
        .filter(|&(x, y, r)| {
            let e = crate::t0::radii::pad_extent(r);
            x + e >= tx0 && x - e <= tx1 && y + e >= ty0 && y - e <= ty1
        })
        .collect();
    // The layouts' valley lattice from the levels that show buildings down; coarser levels
    // (reset again by their children) take the valley on a lattice of their own.
    let plan = (!pads.is_empty()).then(|| {
        let lattice = world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1));
        let cell = if 2.0 * s <= crate::lod::plan_ground::VALLEY_CELL { crate::lod::plan_ground::VALLEY_CELL } else { 4.0 * s };
        crate::lod::plan_ground::PlanGround::new(t0, [tx0, ty0, tx1, ty1], [tx0, ty0, tx1, ty1], lattice, cell)
    });
    let cols = plan.as_ref().map(|p| p.columns(&(-h..=n + h).map(|ci| (gx0 + ci) as f64 * s).collect::<Vec<_>>()));

    // By a fall the gorge's walls and the valley sides reshaped round it (`rivers::fall_land`)
    // would roughen the ground about it in blotches: there the roughness follows the smooth
    // ground's slope (`T0::bare_sampler`) instead of the parent cell's.
    let calm_falls = crate::lod::rivers::falls_calm_in(&t0.rivers, [tx0, ty0, tx1, ty1]);
    let calm_ground = (!calm_falls.is_empty()).then(|| t0.bare_sampler(world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1))));
    // Landforms: where the T0 ground is terraced, each level steps it again, so risers narrow
    // as the samples do (`t0::landform`); road corridors are left to the road's profile.
    let sharpen = !t0.landform.data.is_empty() && s >= SHARPEN_MIN_FT;
    let mut terrace = crate::t0::landform::Terrace::new(world);
    // Settlements keep clear of cliffs: no stepping within their pads and a margin round them
    // (the T0 ramp stays there), so no town stands on or under a cliff edge.
    let clear: Vec<(f64, f64, f64)> = if sharpen {
        crate::t0::radii::pads(t0)
            .map(|(x, y, r)| (x, y, crate::t0::radii::pad_extent(r) + CLIFF_CLEAR_FT))
            .filter(|&(x, y, e)| x + e >= tx0 && x - e <= tx1 && y + e >= ty0 && y - e <= ty1)
            .collect()
    } else {
        Vec::new()
    };
    let turn = TURNS[key.level as usize % TURNS.len()];
    let mut out = vec![0f32; PADDED * PADDED];
    let mut still = vec![DRY; PADDED * PADDED];
    // (Along a row the samples ask about the same noise cell several times running.)
    let (mut detail_noise, mut along_noise) = (Gradient::new(seed), Gradient::new(gseed ^ 0x77));
    // Biome character and the patch mask. Both fields are slow; each shapes a level only while
    // the level's detail is short beside it, so every level's addition stays in its band (at the
    // levels just under T0 the detail is as wide as a T0 cell and keeps its plain roughness).
    let k_biome = 1.0 - smoothstep(t0.cell_ft, 4.0 * t0.cell_ft, wavelength);
    let k_patch = k_biome * (1.0 - smoothstep(PATCH_WL_FT / 8.0, PATCH_WL_FT / 2.0, wavelength));
    let mut biome_relief = BiomeRelief::new(t0);
    let mut patch_noise = Gradient::new(rng::hash2(world.stream("lod.patch"), 0, 0));
    for cj in -h..=n + h {
        let t = 2 * off_y + cj;
        let pv = t.div_euclid(2);
        let odd = t & 1 == 1;
        // Pads this row can touch.
        let y = (gy0 + cj) as f64 * s;
        let row_pads: Vec<(f64, f64, f64)> = pads.iter().copied().filter(|&(_, py, r)| (y - py).abs() < crate::t0::radii::pad_extent(r)).collect();
        let row_falls: Vec<&crate::lod::rivers::Fall> = calm_falls.iter().filter(|f| (y - f.at[1]).abs() <= crate::lod::rivers::calm_reach(f)).collect();
        // The planned ground along the row (ground, valley depth), where pads reach it.
        let planned = match (&plan, &cols) {
            (Some(plan), Some(cols)) if !row_pads.is_empty() => plan.row(y, cols, &|n| {
                let x = (gx0 + n as i64 - h) as f64 * s;
                row_pads.iter().any(|&(px, _, r)| (x - px).abs() < crate::t0::radii::pad_extent(r))
            }),
            _ => Vec::new(),
        };
        for ci in -h..=n + h {
            let mut base = if odd {
                HALF[0] * row(pv - 1, ci) + HALF[1] * row(pv, ci) + HALF[2] * row(pv + 1, ci) + HALF[3] * row(pv + 2, ci)
            } else {
                row(pv, ci)
            } as f64;
            let mut flat = 1.0;
            if sharpen {
                let x = (gx0 + ci) as f64 * s;
                let mut m = t0.landform_at(x, y) * corridor.map_or(1.0, |c| c[padded_index(ci, cj)] as f64);
                for &(px, py, e) in &clear {
                    if m > 0.01 && (x - px).abs() < e && (y - py).abs() < e {
                        let d = crate::core::sqrt((x - px) * (x - px) + (y - py) * (y - py));
                        m *= smoothstep(e - CLIFF_CLEAR_FT, e, d);
                    }
                }
                if m > 0.01 {
                    base += m * (terrace.at(x, y, base, crate::t0::landform::SHARPEN_RISER) - base);
                    flat = 1.0 - 0.5 * m;
                }
            }

            // Parent-cell slope drives roughness (steep ground gets rougher detail).
            let pu = (2 * off_x + ci).div_euclid(2);
            let (a, b, c, d) = (par(pu, pv), par(pu + 1, pv), par(pu, pv + 1), par(pu + 1, pv + 1));
            let sx = ((b - a) + (d - c)) as f64 * 0.5 * inv_2s;
            let sy = ((c - a) + (d - b)) as f64 * 0.5 * inv_2s;
            let mut slope = crate::core::sqrt(sx * sx + sy * sy);
            if let Some(g) = &calm_ground {
                let (x, y) = ((gx0 + ci) as f64 * s, (gy0 + cj) as f64 * s);
                let w = row_falls.iter().fold(0.0f64, |m, f| m.max(crate::lod::rivers::fall_calm(f, [x, y])));
                if w > 0.0 {
                    let e = 2.0 * s;
                    let (gx, gy) = ((g(x + e, y) - g(x - e, y)) / (2.0 * e), (g(x, y + e) - g(x, y - e)) / (2.0 * e));
                    slope += (slope.min(crate::core::sqrt(gx * gx + gy * gy)) - slope) * w;
                }
            }

            let above = base - p.sea_level_ft;
            // Roughness of open ground, and what slope and height add to it.
            let (mut rough, mut more) = (0.22, 2.4 * smoothstep(0.03, 0.6, slope) + 0.8 * smoothstep(1_500.0, 6_000.0, above));
            let nx = lattice(gx0 + ci, gy0 + cj, turn, DETAIL_WAVELENGTH);
            let ny = lattice(gy0 + cj, -(gx0 + ci), turn, DETAIL_WAVELENGTH);
            let mut n0 = detail_noise.at(nx, ny);
            // A biome's character (and the patches) shape open ground fully; ground already rough
            // with slope or height is calmed as much but roughened only a third as much (no new
            // cliffs on the slopes).
            if k_biome > 0.0 {
                let (x, y) = ((gx0 + ci) as f64 * s, (gy0 + cj) as f64 * s);
                let [f, contrast, ridged] = biome_relief.at(x, y);
                let mut g = 1.0 + (f - 1.0) * k_biome;
                if k_patch > 0.0 && contrast > 0.0 {
                    let m = smoothstep(-0.25, 0.25, patch_noise.at(x / PATCH_WL_FT, y / PATCH_WL_FT));
                    g *= 1.0 + contrast * k_patch * (2.0 * m - 1.0);
                }
                rough *= g;
                more *= g.min(1.0 + (g - 1.0) / 3.0);
                // Ridged share: crests where the noise crosses zero (about zero-mean), raised a
                // little to keep the mix's spread (|n| varies less than n).
                let r = ridged * k_biome;
                if r > 0.0 {
                    n0 = (n0 + r * (0.5 - 2.0 * crate::core::fabs(n0) - n0)) * (1.0 + 0.6 * r);
                }
            }
            let mut rough = rough + more;
            if above < 0.0 {
                rough *= 0.25;
            }
            let mut detail = amp * rough * flat * n0;

            // Gullies: ridges and furrows running down the fall line on steep ground, blended
            // over local cells so the direction stays stable at any world coordinate.
            let steep = smoothstep(0.05, 0.4, slope);
            if steep > 0.0 && above > 0.0 {
                let (px, py) = (-sy / slope, sx / slope);
                let (gx, gy) = ((gx0 + ci) as f64 / GULLY_CELL, (gy0 + cj) as f64 / GULLY_CELL);
                let (cx, cy) = (crate::core::floor(gx), crate::core::floor(gy));
                let (fx, fy) = (gx - cx, gy - cy);
                let (wx, wy) = (crate::core::noise::hermite(fx), crate::core::noise::hermite(fy));
                let mut v = 0.0;
                for (ox, oy, wt) in [(0.0, 0.0, (1.0 - wx) * (1.0 - wy)), (1.0, 0.0, wx * (1.0 - wy)), (0.0, 1.0, (1.0 - wx) * wy), (1.0, 1.0, wx * wy)] {
                    let (rx, ry) = ((fx - ox) * GULLY_CELL, (fy - oy) * GULLY_CELL);
                    let phase = rng::unit(rng::hash2(gseed, (cx + ox) as i64, (cy + oy) as i64));
                    let u = (rx * px + ry * py) / GULLY_SPACING + phase;
                    v += wt * (1.0 - 2.0 * crate::core::fabs(u - crate::core::floor(u) - 0.5));
                }
                let along = 0.6 + 0.4 * along_noise.at(nx * 0.4, ny * 0.4);
                detail += amp * 1.6 * steep * along * (v - 0.5);
            }
            // Shorelines stay where the parent put them: near a lake or sea surface the
            // detail fades out, otherwise a few feet of noise on flat ground would move the
            // shore by thousands of feet from one level to the next.
            if let Some(c) = corridor {
                detail *= c[padded_index(ci, cj)] as f64;
            }
            let mut pad = 0.0;
            if !row_pads.is_empty() {
                let x = (gx0 + ci) as f64 * s;
                pad = row_pads.iter().fold(0.0f64, |m, &(px, py, r)| {
                    if (x - px).abs() >= crate::t0::radii::pad_extent(r) {
                        return m;
                    }
                    let d = crate::core::sqrt((x - px) * (x - px) + (y - py) * (y - py));
                    m.max(crate::t0::radii::pad_weight(d, r))
                });
                detail *= 1.0 - pad;
            }
            let (w, mask) = t0.sample_lake((gx0 + ci) as f64 * s, (gy0 + cj) as f64 * s);
            let mut h = base + detail;
            if w > DRY {
                let band = 3.0 + 2.5 * amp * rough;
                h = base + detail * smoothstep(0.0, band, crate::core::fabs(base - w as f64));
                h = T0::shore_bank(h, w, mask);
            }
            if pad > 0.0 {
                // Banked from the lookup above (as `T0::ground_at` banks it).
                let (g, depth) = planned[(ci + HALO as i64) as usize];
                h += (T0::shore_bank(g, w, mask) + depth - h) * pad;
            }
            out[padded_index(ci, cj)] = h as f32;
            still[padded_index(ci, cj)] = if mask >= 0.5 { w } else { DRY };
        }
    }
    if let Some(hills) = relief.tile_grid(t0, corner(key, s), s, PADDED) {
        out.iter_mut().zip(hills.iter()).for_each(|(h, r)| *h += r);
    }
    (out, still)
}
