//! Flat binary payloads handed to JavaScript (zero-copy views on the receiving side).
//!
//! Terrain tile layout, little-endian, 48-byte header:
//!   0 magic u32 | 4 level u32 | 8 x u32 | 12 y u32
//!  16 base f32  | 20 min f32  | 24 max f32 | 28 grad_rms f32
//!  32 padded_len u32 (f32 count) | 36 tex_len u32 (u16 count) | 40 biome_len u32 (bytes) | 44 rivers_len u32 (bytes)
//!  48 padded heights f32[PADDED²]      (kept by the coordinator for child tiles; as generated)
//!  .. render texels u16[TILE_SAMPLES² * 4] as f16 RGBA: (h - base, dh/dx, dh/dy, water - base),
//!     h as drawn (at the three finest levels the ground shaped by hand: `shaped_heights`; base,
//!     min, max and grad_rms are of it too)
//!  .. biome texels u8[TILE_SAMPLES² * 4]: (primary, secondary, blend, coast distance)
//!  .. rivers: n_lines u32, n_verts u32, starts u32[n_lines + 1], verts f32[n_verts * 4]
//!     as (x, y in tile units 0..1, width ft, discharge). Each segment belongs to the one tile
//!     containing its midpoint, so neighbours never draw the same segment twice.
//!  .. roads: same layout, vertices as (x, y in tile units, bed width ft, class).
//!  .. site polygons (levels >= SITE_MIN_LEVEL): n u32, n_verts u32, starts u32[n + 1],
//!     attrs u32[n] (kind | ward << 8 | floors (to 15) << 16 | roof material (`town::roof`, to 15)
//!     << 20 | has-function << 24 | (a plain building) roof colour variant 0-4 << 29; kind 0 building
//!     (bit 7 of its ward byte: drawn by hand, `Created` kind building),
//!     1 plaza, 2 field, 3 block, 4 ruin, 5 graveyard (a cemetery's plot too), 6 deck: bridge or pier (bit 20
//!     set: stone), 7 monument,
//!     8 a camp's clearing, 9 a tent (or a park's gazebo), 11 a park's water (its pond as a fan
//!     from its middle, its stream's pieces), 12 its gravel (a path's piece or a round), 13 a
//!     parterre, 14 a tree's (or topiary's) crown, 15 a flowerbed, 24 a castle's wet moat, 25 its
//!     dry ditch (`town::moat::Moat::pieces`; in place of a ward, its inked edges: `Moat::inks`), 26
//!     its drawbridge's deck, 20 a headstone, 22 a churchyard's wall,
//!     23 a windmill's sails (a village's plots: the battlemap only); a park's raised features as
//!     monuments; all of a park's in the tile holding its middle; a ruin's plan as 28 its floor,
//!     29 a standing wall, 30 rubble (`battlemap::ruin_plan`) instead of kind 4), 32 a town wall's
//!     bastion (`town::Layout::bastions`: flank, face, point, face, flank, the curtain's corner),
//!     33 a cemetery's kurgan (R5 towns: a circle of its diameter, 12 points, `town::cemetery`),
//!     verts f32[n_verts * 2] (tile units).
//!     A polygon belongs to
//!     the tile containing its centroid.
//!  .. site lines: the line layout, vertices (x, y, width ft, kind: 0 wall, 1 tower, 2 steps, 3 square tower).
//!  .. site looks (item 104): the line layout again, a line for each site line with its points
//!     (x, y, a, b): a wall's a its `WallStyle::code` (group, stone, material), a tower's a its
//!     `WallStyle::code` with its shape (round, square, D, octagon) and b the way a D faces (an
//!     octagon's or a square's sides run), radians; 0, 0 for the rest (`town::wallside::plan_looks`).

use crate::World;
use crate::core::tile::{HALO, PADDED, TILE_N, TILE_SAMPLES, TileKey};
use crate::lod::terrain_refine::TerrainOut;
use crate::t0::T0;

mod sites;

pub const TERRAIN_MAGIC: u32 = 0x5445_5252; // "TERR"
pub const HEADER_BYTES: usize = 48;

pub fn pack_terrain(world: &World, t0: &T0, key: &TileKey, tile: &TerrainOut) -> Vec<u8> {
    let padded = &tile.padded;
    assert_eq!(padded.len(), PADDED * PADDED);
    let s = world.geom.spacing_ft(key.level);
    // What is drawn (and read back for heights) is the ground shaped by hand; the samples sent on
    // for child tiles are as generated.
    let shaped = shaped(world, t0, key, tile);
    let h: &[f32] = shaped.as_ref().map_or(padded, |s| &s.0);
    // (Bare rock where a plateau's rock floor holds the ground: as an alpine scree.)
    let rock: &[bool] = shaped.as_ref().map_or(&[], |s| &s.1);
    // (The water's surface where water drawn by hand holds a sample; NaN elsewhere, empty when none.)
    let wat: &[f32] = shaped.as_ref().map_or(&[], |s| &s.2);
    let at = |i: usize, j: usize| h[(j + HALO) * PADDED + i + HALO];

    let (mut min, mut max) = (f32::INFINITY, f32::NEG_INFINITY);
    for j in 0..TILE_SAMPLES {
        for i in 0..TILE_SAMPLES {
            let v = at(i, j);
            min = min.min(v);
            max = max.max(v);
        }
    }
    let base = (min + max) * 0.5;

    let inv_2s = 1.0 / (2.0 * s);
    let (gx0, gy0) = (key.x as i64 * TILE_N as i64, key.y as i64 * TILE_N as i64);

    // Biome warp on a stride-4 grid anchored to the global lattice, interpolated per sample:
    // 16x fewer noise evaluations, still a pure function of lattice position (seamless).
    const WS: usize = 4;
    const WN: usize = TILE_N / WS + 1;
    let mut warp = vec![(0.0f64, 0.0f64); WN * WN];
    for gj in 0..WN {
        for gi in 0..WN {
            let (x, y) = ((gx0 + (gi * WS) as i64) as f64 * s, (gy0 + (gj * WS) as i64) as f64 * s);
            warp[gj * WN + gi] = t0.biome_warp(x, y);
        }
    }
    let thin = thin_water(key, s, tile);
    let mut ecotone = crate::t0::EcotoneScan::new(t0);
    let mut tex = Vec::with_capacity(TILE_SAMPLES * TILE_SAMPLES * 4);
    let mut biome = Vec::with_capacity(TILE_SAMPLES * TILE_SAMPLES * 4);
    let mut grad_sq = 0.0f64;
    // (The coast's interpolation weights by column, worked out once.)
    let coast_cols: Vec<(usize, usize, f64)> = (0..TILE_SAMPLES).map(|i| t0.coast_axis((gx0 + i as i64) as f64 * s, false)).collect();
    for j in 0..TILE_SAMPLES {
        let y = (gy0 + j as i64) as f64 * s;
        let coast_row = t0.coast_axis(y, true);
        for i in 0..TILE_SAMPLES {
            let x = (gx0 + i as i64) as f64 * s;
            let k = (j + HALO) * PADDED + i + HALO;
            let gx = (h[k + 1] - h[k - 1]) as f64 * inv_2s;
            let gy = (h[k + PADDED] - h[k - PADDED]) as f64 * inv_2s;
            grad_sq += gx * gx + gy * gy;
            tex.push(f16_bits(h[k] - base));
            tex.push(f16_bits(gx as f32));
            tex.push(f16_bits(gy as f32));
            let hw = if thin.get(k).copied().unwrap_or(false) { tile.still[k] } else { tile.still[k].max(tile.river_water[k]) };
            let hw = wat.get(k).copied().filter(|v| !v.is_nan()).unwrap_or(hw);
            tex.push(f16_bits(hw - base));
            let (gi, gj) = ((i / WS).min(WN - 2), (j / WS).min(WN - 2));
            let (fx, fy) = ((i - gi * WS) as f64 / WS as f64, (j - gj * WS) as f64 / WS as f64);
            let lerp2 = |a: (f64, f64), b: (f64, f64), t: f64| (a.0 + (b.0 - a.0) * t, a.1 + (b.1 - a.1) * t);
            let top = lerp2(warp[gj * WN + gi], warp[gj * WN + gi + 1], fx);
            let bot = lerp2(warp[(gj + 1) * WN + gi], warp[(gj + 1) * WN + gi + 1], fx);
            let b = ecotone.at(x, y, lerp2(top, bot, fy), coast_cols[i], coast_row);
            // (Not on a coarse tile, where it is single samples: a row of pale dots.)
            if s < 60.0 && rock.get(k).copied().unwrap_or(false) && h[k] >= hw {
                let a = crate::t0::biome::Biome::Alpine as u8;
                biome.extend_from_slice(&[a, a, 0, b[3]]);
            } else {
                biome.extend_from_slice(&b);
            }
        }
    }
    let grad_rms = crate::core::sqrt(grad_sq / (TILE_SAMPLES * TILE_SAMPLES) as f64) as f32;
    let (ox, oy) = world.geom.tile_origin_ft(key);
    let size = world.geom.tile_size_ft(key.level);
    // River lines stop at the shore: split pieces where they run out over a lake or the sea.
    let river_lines = tile.pieces.iter().flat_map(|p| {
        let mut runs: Vec<Vec<[f64; 4]>> = vec![Vec::new()];
        for c in &p.pts {
            if t0.sample_water(c.p[0], c.p[1]) > crate::t0::hydro::DRY {
                // Keep the first point in the water so the line reaches the shore.
                if let Some(run) = runs.last_mut().filter(|r| !r.is_empty()) {
                    run.push([c.p[0], c.p[1], c.w, c.q]);
                    runs.push(Vec::new());
                }
            } else {
                runs.last_mut().unwrap().push([c.p[0], c.p[1], c.w, c.q]);
            }
        }
        runs.into_iter().filter(|r| r.len() >= 2)
    });
    let rivers = pack_lines(ox, oy, size, river_lines);
    // Roads, and the streets towns draw as roads (approaches to gates, main streets, streets
    // over bridges) from site levels in.
    // (The layouts over the tile and what of each is removed by hand, once: `pack_sites` reads them
    // too.)
    let near: Vec<std::rc::Rc<crate::town::Layout>> = if key.level >= SITE_MIN_LEVEL { crate::town::layouts_near(world, t0, [ox, oy, ox + size, oy + size]) } else { Vec::new() };
    let cuts: Vec<Option<crate::town::cut::Cut>> = near.iter().map(|l| crate::town::cut::Cut::of(world, t0, l)).collect();
    let town_roads: Vec<Vec<[f64; 4]>> = if key.level >= SITE_MIN_LEVEL {
        near.iter()
            .zip(&cuts)
            .flat_map(|(l, cut)| {
                // (Roadmap 6 R5: its streets and lanes removed by hand left out.)
                let roads = l.roads.iter().enumerate().filter(|(k, _)| !cut.as_ref().is_some_and(|c| c.road(*k))).map(|(_, (pts, class, w))| pts.iter().map(|p| [p[0], p[1], *w, *class as f64]).collect::<Vec<_>>());
                let lanes = crate::town::village::plan_lanes(l).into_iter().enumerate().filter(|(k, _)| !cut.as_ref().is_some_and(|c| c.street(*k))).map(|(_, v)| v);
                roads.chain(lanes).collect::<Vec<_>>()
            })
            .collect()
    } else {
        Vec::new()
    };
    // Network roads are sampled finely for carving; the renderer only needs about one vertex
    // per half sample of this level (far fewer capsules at continent zoom).
    let cell = 0.5 * size / TILE_N as f64;
    // Over a ferry's river the road is the ferry's line (class 5, drawn dashed), from the level
    // where a crossing is a few samples across.
    // (Roadmap 6 R5: the network's stretches removed by hand drawn nowhere.)
    let kept = crate::lod::roads::kept(world, t0, tile, key);
    let ferries: Vec<_> = if key.level >= FERRY_MIN_LEVEL {
        crate::lod::roads::river_crossings(&kept.roads, &tile.pieces).into_iter().filter(|c| c.kind == crate::t0::roads::CrossingKind::Ferry).collect()
    } else {
        Vec::new()
    };
    let class_at = |r: &crate::lod::roads::RoadPiece, p: [f64; 2]| {
        if ferries.iter().any(|f| f.class == r.class && {
            let (a, x) = f.local(p);
            a.abs() <= f.half_span() && x.abs() <= 1.0
        }) {
            5.0
        } else {
            r.class as u8 as f64
        }
    };
    let roads = pack_lines(
        ox,
        oy,
        size,
        kept.roads.iter().map(|r| decimate(r.pts.iter().map(|c| [c.p[0], c.p[1], r.class.width_ft(), class_at(r, c.p)]).collect(), cell)).chain(town_roads)
            // (Ferries over the sea: their lines from `FERRY_MIN_LEVEL`, `t0::ferries`.)
            .chain(crate::t0::ferries::tile_lines(world, t0, [ox, oy, ox + size, oy + size], size / 16.0, key.level >= FERRY_MIN_LEVEL)),
    );

    let mut out = Vec::with_capacity(HEADER_BYTES + padded.len() * 4 + tex.len() * 2 + biome.len());
    for v in [TERRAIN_MAGIC, key.level as u32, key.x, key.y] {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for v in [base, min, max, grad_rms] {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for v in [padded.len() as u32, tex.len() as u32, biome.len() as u32, rivers.len() as u32] {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for v in padded {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for v in &tex {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out.extend_from_slice(&biome);
    out.extend_from_slice(&rivers);
    out.extend_from_slice(&roads);
    out.extend_from_slice(&pack_sites(world, t0, key, tile, &near, &cuts));
    out
}

/// The samples whose river is under `THIN_SAMPLES` samples wide here: its water would catch one sample and miss
/// the next, a row of dots, so it is left to the river's line (empty where there are none).
fn thin_water(key: &TileKey, s: f64, tile: &TerrainOut) -> Vec<bool> {
    const THIN_SAMPLES: f64 = 2.5;
    let narrow = |w: f64| w < THIN_SAMPLES * s;
    if !tile.pieces.iter().any(|p| p.pts.iter().any(|c| narrow(c.w))) {
        return Vec::new();
    }
    let origin = [(key.x as i64 * TILE_N as i64 - HALO as i64) as f64 * s, (key.y as i64 * TILE_N as i64 - HALO as i64) as f64 * s];
    let mut thin: Vec<bool> = tile.river_water.iter().map(|&w| w > crate::t0::hydro::DRY).collect();
    // (All of it but what a wide river's own channel holds.)
    for seg in tile.pieces.iter().flat_map(|p| p.pts.windows(2)).filter(|q| !narrow(q[0].w.min(q[1].w))) {
        let (a, b, r) = (seg[0].p, seg[1].p, 0.5 * seg[0].w.max(seg[1].w) + s);
        let at = |v: f64, k: usize| (((v - origin[k]) / s).max(0.0) as usize).min(PADDED - 1);
        let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
        let l2 = (dx * dx + dy * dy).max(1e-9);
        for j in at(a[1].min(b[1]) - r, 1)..=at(a[1].max(b[1]) + r, 1) {
            for i in at(a[0].min(b[0]) - r, 0)..=at(a[0].max(b[0]) + r, 0) {
                let p = [origin[0] + i as f64 * s - a[0], origin[1] + j as f64 * s - a[1]];
                let t = ((p[0] * dx + p[1] * dy) / l2).clamp(0.0, 1.0);
                let (ex, ey) = (p[0] - dx * t, p[1] - dy * t);
                if ex * ex + ey * ey <= r * r {
                    thin[j * PADDED + i] = false;
                }
            }
        }
    }
    thin
}

/// A tile's heights as drawn, at the three finest levels: the ground shaped by hand (coarser
/// levels: only the hills big enough to show there, `ground::BigHills`); at the finest three
/// by `ground::Shaper` (a sheer edge eased over a sample or a battlemap square, whichever is wider)
/// over the samples it reaches, one round the texels for the gradients; `None` where nothing
/// shaped reaches the tile. Each sample is a pure function of its position (seamless), and at the
/// finest level a battlemap square's centre is shaped exactly as the battlemap shapes it.
pub fn shaped_heights(world: &World, t0: &T0, key: &TileKey, tile: &TerrainOut) -> Option<Vec<f32>> {
    shaped(world, t0, key, tile).map(|s| s.0)
}

/// `shaped_heights`, and per sample (as they) whether a plateau's rock floor holds it (empty
/// when none can: `ground::Plateau::floor`) and the water's surface where water drawn by hand
/// holds it (NaN elsewhere; empty when none meets the tile: `waters`).
fn shaped(world: &World, t0: &T0, key: &TileKey, tile: &TerrainOut) -> Option<(Vec<f32>, Vec<bool>, Vec<f32>)> {
    let s = world.geom.spacing_ft(key.level);
    let (gx0, gy0) = (key.x as i64 * TILE_N as i64, key.y as i64 * TILE_N as i64);
    let (lo, hi) = (|g: i64| (g - 1) as f64 * s, |g: i64| (g + TILE_SAMPLES as i64) as f64 * s);
    let rect = [lo(gx0), lo(gy0), hi(gx0), hi(gy0)];
    // The span of samples (-1 to TILE_SAMPLES, tile-local) inside a reach.
    let span = |a: f64, b: f64, g0: i64| ((crate::core::ceil(a / s) as i64 - g0).max(-1), (crate::core::floor(b / s) as i64 - g0).min(TILE_SAMPLES as i64));
    if key.level + 2 < world.geom.max_level {
        // Coarser levels draw only hills big enough to show there (each sample by its global
        // lattice index, so tiles agree at seams; never in `padded`, so refinement doesn't see it).
        let hills = crate::ground::BigHills::new(&world.file.edits, rect, s)?;
        let r = hills.reach();
        let ((i0, i1), (j0, j1)) = (span(r[0], r[2], gx0), span(r[1], r[3], gy0));
        let mut out = tile.padded.clone();
        for j in j0..=j1 {
            let y = (gy0 + j) as f64 * s;
            for i in i0..=i1 {
                let x = (gx0 + i) as f64 * s;
                let k = (j + HALO as i64) as usize * PADDED + (i + HALO as i64) as usize;
                out[k] += hills.at(x, y) as f32;
            }
        }
        return Some((out, Vec::new(), Vec::new()));
    }
    // (R5 M20: and big ports' breakwaters, as the battlemap shapes them.)
    let moles = crate::town::harbour::raised_near(world, t0, rect);
    // (Hills without their crags: the battlemap draws those.)
    let sh = crate::ground::Shaper::with_extra(&world.file.edits, t0, &moles, rect, s.max(crate::battlemap::SQUARE_FT))?.smooth_hills();
    let r = sh.reach();
    let ((i0, i1), (j0, j1)) = (span(r[0], r[2], gx0), span(r[1], r[3], gy0));
    let mut out = tile.padded.clone();
    let mut rock = if sh.has_floors() { vec![false; out.len()] } else { Vec::new() };
    let mut wat = if sh.has_waters() { vec![f32::NAN; out.len()] } else { Vec::new() };
    for j in j0..=j1 {
        let y = (gy0 + j) as f64 * s;
        for i in i0..=i1 {
            let x = (gx0 + i) as f64 * s;
            let k = (j + HALO as i64) as usize * PADDED + (i + HALO as i64) as usize;
            let hw = tile.still[k].max(tile.river_water[k]);
            if !wat.is_empty() {
                let w = sh.water(x, y, hw);
                if w != hw {
                    wat[k] = w;
                }
            }
            if rock.is_empty() {
                out[k] = sh.at_point(x, y, out[k], hw);
            } else {
                (out[k], rock[k]) = sh.at_point_floor(x, y, out[k], hw);
            }
        }
    }
    Some((out, rock, wat))
}

/// A simple polygon as triangles (ear clipping); a convex one as itself.
/// A monastery church's bell-cote (`interior::Court::church`: its corners from its west end along
/// it): a square 6 ft across on its ridge, its middle 6 ft in from the west end (world ft).
pub fn bell_cote(c: &[[f64; 2]; 4]) -> Vec<[f64; 2]> {
    use crate::town::geom::{add, dist, lerp, mul, sub};
    let w = lerp(c[0], c[3], 0.5);
    let along = mul(sub(lerp(c[1], c[2], 0.5), w), 1.0 / dist(c[0], c[1]).max(1e-9));
    let across = [-along[1], along[0]];
    let m = add(w, mul(along, 6.0));
    let r = 3.0;
    vec![add(m, add(mul(along, -r), mul(across, -r))), add(m, add(mul(along, r), mul(across, -r))), add(m, add(mul(along, r), mul(across, r))), add(m, add(mul(along, -r), mul(across, r)))]
}

fn ears(poly: &[[f64; 2]]) -> Vec<Vec<[f64; 2]>> {
    use crate::town::geom::{area, cross, sub};
    let n = poly.len();
    let ccw = area(poly) > 0.0;
    let turn = |a: [f64; 2], b: [f64; 2], c: [f64; 2]| {
        let t = cross(sub(b, a), sub(c, b));
        if ccw { t } else { -t }
    };
    if n < 3 || (0..n).all(|i| turn(poly[(i + n - 1) % n], poly[i], poly[(i + 1) % n]) >= 0.0) {
        return vec![poly.to_vec()];
    }
    let inside = |p: [f64; 2], a: [f64; 2], b: [f64; 2], c: [f64; 2]| turn(a, b, p) > 0.0 && turn(b, c, p) > 0.0 && turn(c, a, p) > 0.0;
    let mut idx: Vec<usize> = (0..n).collect();
    let mut out = Vec::new();
    while idx.len() > 3 {
        let m = idx.len();
        let Some(k) = (0..m).find(|&k| {
            let (a, b, c) = (poly[idx[(k + m - 1) % m]], poly[idx[k]], poly[idx[(k + 1) % m]]);
            turn(a, b, c) > 0.0 && !idx.iter().any(|&j| ![idx[(k + m - 1) % m], idx[k], idx[(k + 1) % m]].contains(&j) && inside(poly[j], a, b, c))
        }) else {
            break;
        };
        out.push(vec![poly[idx[(k + m - 1) % m]], poly[idx[k]], poly[idx[(k + 1) % m]]]);
        idx.remove(k);
    }
    if idx.len() == 3 {
        out.push(idx.iter().map(|&j| poly[j]).collect());
    }
    out
}

/// Decks (world ft polygons) where network roads bridge rivers: along the road, over the
/// channel at the crossing's angle with a landing each side, as wide as the road plus 4 ft.
/// (Roadmap 6 R5: none on a stretch removed by hand.)
fn road_bridges(world: &World, t0: &T0, key: &TileKey, tile: &TerrainOut) -> Vec<Vec<[f64; 2]>> {
    crate::lod::roads::river_crossings(&crate::lod::roads::kept(world, t0, tile, key).roads, &tile.pieces)
        .iter()
        .filter(|c| c.kind == crate::t0::roads::CrossingKind::Bridge)
        .map(|c| crate::town::rect(c.at, c.u, c.w / c.sin + 24.0, c.class.width_ft() + 4.0))
        .collect()
}

/// Ferry lines are drawn from this level (40-ft samples).
const FERRY_MIN_LEVEL: u8 = 10;

/// Settlements appear from this level (blocks), buildings from `BUILDING_MIN_LEVEL`.
pub const SITE_MIN_LEVEL: u8 = 9;
pub const BUILDING_MIN_LEVEL: u8 = 11;

/// `near`: the layouts over the tile (from `SITE_MIN_LEVEL`), `cuts` what of each is removed by hand.
fn pack_sites(world: &World, t0: &T0, key: &TileKey, tile: &TerrainOut, near: &[std::rc::Rc<crate::town::Layout>], cuts: &[Option<crate::town::cut::Cut>]) -> Vec<u8> {
    let (ox, oy) = world.geom.tile_origin_ft(key);
    let size = world.geom.tile_size_ft(key.level);
    let mut starts: Vec<u32> = vec![0];
    let mut attrs: Vec<u32> = Vec::new();
    let mut verts: Vec<f32> = Vec::new();
    let mut lines: Vec<Vec<[f64; 4]>> = Vec::new();
    let mut looks: Vec<Vec<[f64; 4]>> = Vec::new();
    if key.level >= SITE_MIN_LEVEL {
        let owns = |p: [f64; 2]| p[0] >= ox && p[0] < ox + size && p[1] >= oy && p[1] < oy + size;
        // (A park's polygons all belong to the tile holding the park's middle, so they are drawn in
        // order: `whole` while one is pushed.)
        let whole = std::cell::Cell::new(None::<bool>);
        let mut push = |poly: &[[f64; 2]], attr: u32| {
            if poly.len() < 3 || !whole.get().unwrap_or_else(|| owns(crate::town::geom::centroid(poly))) {
                return;
            }
            for p in poly {
                verts.extend_from_slice(&[((p[0] - ox) / size) as f32, ((p[1] - oy) / size) as f32]);
            }
            starts.push((verts.len() / 2) as u32);
            attrs.push(attr);
        };
        // R5 M20: islets drawn by hand (44, rock), quays' and breakwaters' made ground (45, stone)
        // and piers' decks (6).
        for (pts, _, _) in crate::ground::islets_in(&world.file.edits, [ox, oy, ox + size, oy + size]) {
            push(&pts, 44);
        }
        // (And the world's own, by its cities: `t0::islets`.)
        for i in crate::t0::islets::near_in(t0, &world.file.edits, [ox, oy, ox + size, oy + size]) {
            push(&i.pts, 44);
        }
        // (R7 173: a shore quay's piers as piers of their own; a timber one planked over.)
        let near_wharves: Vec<std::borrow::Cow<crate::world::Wharf>> = crate::wharf::near(world, [ox, oy, ox + size, oy + size]).flat_map(|(_, w)| std::iter::once(std::borrow::Cow::Borrowed(w)).chain(crate::wharf::shore_piers(w, t0).into_iter().map(std::borrow::Cow::Owned))).collect();
        for w in near_wharves.iter().map(|w| w.as_ref()) {
            if w.kind == crate::world::WharfKind::Pier {
                if key.level >= BUILDING_MIN_LEVEL {
                    let stone = (w.material == crate::world::CrossingMaterial::Stone) as u32;
                    for d in crate::wharf::decks(w) {
                        push(&d, 6 | stone << 20);
                    }
                }
            } else {
                let planked = w.shore && w.material == crate::world::CrossingMaterial::Timber && key.level >= BUILDING_MIN_LEVEL;
                for strip in crate::wharf::strips(w, t0) {
                    push(&strip, if planked { 6 } else { 45 });
                }
            }
        }
        // Network roads over rivers: a deck where each road crosses a river (the battlemap
        // draws the full bridge).
        if key.level >= BUILDING_MIN_LEVEL {
            // (R5 M20: none under a metropolis's lined bridge, which carries the road on.)
            let lined: Vec<Vec<[f64; 2]>> = near.iter().filter_map(|l| l.lined.as_ref().map(|d| d.0.clone())).collect();
            for d in road_bridges(world, t0, key, tile) {
                if !lined.iter().any(|deck| crate::town::geom::contains(deck, crate::town::geom::centroid(&d))) {
                    push(&d, 6);
                }
            }
            // Crossings put down by hand: a bridge's deck; a ferry's jetties, raft and rope.
            for c in world.file.edits.crossings.values().filter(|c| c.problem(world.geom.map_w_ft, world.geom.map_h_ft).is_none()) {
                let stone = (c.material == crate::world::CrossingMaterial::Stone) as u32;
                for d in crate::battlemap::hand_decks(c) {
                    push(&d, 6 | stone << 20);
                }
            }
            // (And the network's stone bridges over lava drawn by hand.)
            for c in crate::paths::lava_crossings_near(world, t0, [ox, oy, ox + size, oy + size], 0.0) {
                for d in crate::battlemap::hand_decks(&c) {
                    push(&d, 6 | 1 << 20);
                }
            }
            // (And the bridges of roads drawn by hand.)
            if !world.file.edits.paths.is_empty() {
                for c in crate::paths::crossings_near(world, t0, [ox, oy, ox + size, oy + size], 0.0).iter().filter(|c| c.kind == crate::world::CrossingKind::Bridge) {
                    let stone = (c.material == crate::world::CrossingMaterial::Stone) as u32;
                    for d in crate::battlemap::hand_decks(c) {
                        push(&d, 6 | stone << 20);
                    }
                }
            }
        }
        // 0.68: the farmland past the settlements' own (`town::country`), under everything of theirs.
        for l in crate::town::country::near(world, t0, [ox, oy, ox + size, oy + size]) {
            for (k, f) in l.fields.iter().enumerate() {
                push(f, crate::town::fields::plan_code(l.field_info.get(k)));
            }
            crate::town::tracks::plan_polys(&l, &mut push);
            crate::town::rural::plan_polys(&l, &mut push);
        }
        for (l, cut) in near.iter().zip(cuts) {
            // (Roadmap 6 R5: its decks and park paths removed by hand drawn nowhere: `cut`.)
            // (Roadmap 6 R6: the marks of corrals, pens and the churchyard's wall removed by hand
            // left out.)
            let fence_gone = crate::town::fence::FenceCut::of(world, t0, &l).map(|c| c.plan_gone(&l, t0)).unwrap_or_default();
            for (k, f) in l.fields.iter().enumerate() {
                push(f, crate::town::fields::plan_code(l.field_info.get(k)));
            }
            crate::town::tracks::plan_polys(l, &mut push);
            // v63 castles: a castle's moat, its pieces (24 wet, 25 a dry ditch).
            for m in &l.moats {
                for (p, &ink) in m.pieces.iter().zip(&m.inks) {
                    push(p, if m.wet { 24 } else { 25 } | (ink as u32) << 8);
                }
                // (Its drawbridge, 26: a deck from its berm over the gap to its far end.)
                for b in &m.bridges {
                    let (g, side) = (crate::town::geom::mul(b.dir, 1.0), crate::town::geom::mul([-b.dir[1], b.dir[0]], 0.5 * b.width));
                    let (a, z) = (crate::town::geom::add(b.at, crate::town::geom::mul(g, crate::town::moat::BERM - 1.0)), crate::town::geom::add(b.at, crate::town::geom::mul(g, b.span)));
                    let deck = [crate::town::geom::add(a, side), crate::town::geom::add(z, side), crate::town::geom::sub(z, side), crate::town::geom::sub(a, side)];
                    push(&deck, 26);
                }
            }
            // (0.68 cities) Its canals (27), inked along their quays.
            for c in &l.canals {
                let (a, b) = c.edges(0.0);
                for k in 0..a.len() - 1 {
                    push(&[a[k], a[k + 1], b[k + 1], b[k]], 27 | 5 << 8);
                }
            }
            if fence_gone.is_empty() {
                crate::town::village::plan_polys(&l, t0, &mut push);
            } else {
                crate::town::village::plan_polys(&l, t0, &mut |p, c| if !crate::town::fence::plan_mark_gone(&fence_gone, p, c) { push(p, c) });
            }
            crate::town::rural::plan_polys(&l, &mut push);
            // A lone castle's yards, trodden bare while it is lived in.
            if l.site && l.roads.iter().any(|r| r.1 == crate::town::YARD_WAY) && l.buildings.iter().any(|b| b.structure != crate::town::Structure::Ruin) {
                for p in l.plazas.iter().filter(|p| p.kind == crate::town::PlazaKind::Bailey) {
                    // (Cut at the tile's edge: a piece past it would lie over the next tile's buildings.)
                    for tri in ears(&p.pts) {
                        let q = [([1.0, 0.0], ox + size), ([-1.0, 0.0], -ox), ([0.0, 1.0], oy + size), ([0.0, -1.0], -oy)];
                        push(&q.iter().fold(tri.to_vec(), |t, (n, c)| crate::town::geom::clip_plain(&t, *n, *c)), 8 | 1 << 8);
                    }
                }
            }
            // A green (a village's or a town's) and a temple's close are the ground round them, as
            // on the battlemap; a town's squares are paved.
            // (A square where streets meet need not be convex: drawn as triangles.)
            // (A castle's bailey is its block's, not paved.)
            for p in l.plazas.iter().filter(|p| l.tier != crate::t0::settle::Tier::Village && !p.kind.is_lawn() && p.kind != crate::town::PlazaKind::Bailey) {
                // (R5 item 123: a steppe town's squares are trodden dirt, as its yurts' ground.)
                // (0.68 cities) A quarry's pit, ring in ring, each face a step deeper, its ramps down them; its yard is
                // its block's ground.
                if p.kind == crate::town::PlazaKind::Quarry {
                    if let Some(q) = crate::lod::quarry::of_town(world, t0, l.index as usize) {
                        let b = crate::town::geom::bbox(&q.ring(0));
                        whole.set(Some(b[2] >= ox && b[0] < ox + size && b[3] >= oy && b[1] < oy + size));
                        for k in 0..crate::lod::quarry::FACES {
                            push(&q.ring(k), 47 | (k as u32) << 8);
                        }
                        for r in &q.ramps {
                            let [a, e] = q.ramp_line(r);
                            let u = crate::town::geom::unit(crate::town::geom::sub(e, a));
                            let n = [-5.5 * u[1], 5.5 * u[0]];
                            push(&[[a[0] + n[0], a[1] + n[1]], [e[0] + n[0], e[1] + n[1]], [e[0] - n[0], e[1] - n[1]], [a[0] - n[0], a[1] - n[1]]], 47 | 4 << 8);
                        }
                        whole.set(None);
                    }
                    continue;
                }
                let code = if crate::town::yurts::dirt_squares(&l) { 8 } else { 1 };
                let pts = crate::town::harbour::plaza_pts(world, l, p);
                // (Roadmap 7: a standing quay front's paving, a long thin strip along the shore, in
                // quads from face to back, each with the tile holding it: no slivers across tiles.)
                if p.kind == crate::town::PlazaKind::Quay && matches!(pts, std::borrow::Cow::Borrowed(_)) && pts.len() >= 4 && l.quays.iter().any(|q| q.pts == p.pts) {
                    let h = pts.len() / 2;
                    for i in 0..h - 1 {
                        for tri in ears(&[pts[i], pts[i + 1], pts[2 * h - 2 - i], pts[2 * h - 1 - i]]) {
                            push(&tri, code);
                        }
                    }
                    continue;
                }
                for tri in ears(&pts) {
                    push(&tri, code);
                }
            }
            // Parks as their battlemaps lay them out (the lawn is the ground, as a green's): gravel
            // paths and rounds, the pond and the stream, a formal garden's parterres and its basins,
            // planters and daises, the gazebo or bandstand, the trees' crowns and the beds (once
            // buildings are drawn).
            for (pki, pk) in l.parks.iter().enumerate().filter(|_| key.level >= BUILDING_MIN_LEVEL) {
                let pc = crate::town::geom::centroid(&pk.pts);
                if !owns(pc) {
                    continue;
                }
                whole.set(Some(true));
                // R5 towns (114): a horse park's trodden ground and its corrals' fences.
                if pk.kind == crate::town::ParkKind::Horses {
                    if fence_gone.is_empty() {
                        crate::town::horses::plan_polys(pk, &mut push);
                    } else {
                        crate::town::horses::plan_polys(pk, &mut |p, c| if !crate::town::fence::plan_mark_gone(&fence_gone, p, c) { push(p, c) });
                    }
                    whole.set(None);
                    continue;
                }
                let lay = crate::battlemap::park_layout(pk, crate::battlemap::land_biome(t0, pc), l.tier >= crate::t0::settle::Tier::City, world.stream("battlemap"));
                // R5 towns: a cemetery's plot as a graveyard (its grave marks the tiles' own), its yews' crowns.
                if pk.kind == crate::town::ParkKind::Cemetery {
                    push(&pk.pts, 5);
                    for &(at, _, _, _, scale) in lay.props.iter().filter(|p| p.2 == crate::battlemap::Kind::Yew) {
                        let r = crate::battlemap::info(crate::battlemap::Kind::Yew as u16).radius as f64 * crate::battlemap::SQUARE_FT * scale as f64;
                        push(&crate::town::geom::circle(at, 0.85 * r, 8), 14);
                    }
                    // R5 towns: its kurgans, round mounds the plan draws (kind 33).
                    for &(at, _, _, _, scale) in lay.props.iter().filter(|p| p.2 == crate::battlemap::Kind::Kurgan) {
                        push(&crate::town::geom::circle(at, crate::town::cemetery::KURGAN_R * scale as f64, 12), 33);
                    }
                    whole.set(None);
                    continue;
                }
                let gone = cut.as_ref().and_then(|c| c.paths(pki));
                for (_, (pts, w)) in lay.paths.iter().enumerate().filter(|(j, _)| !gone.is_some_and(|g| g.contains(&(*j as u32)))) {
                    for q in pts.windows(2) {
                        let d = crate::town::geom::sub(q[1], q[0]);
                        let l = crate::town::geom::len(d);
                        if l > 0.5 {
                            push(&crate::town::rect(crate::town::geom::lerp(q[0], q[1], 0.5), crate::town::geom::mul(d, 1.0 / l), l + 0.5 * w, *w), 12);
                        }
                    }
                }
                for &(c, r) in &lay.rounds {
                    push(&crate::town::geom::circle(c, r, 14), 12);
                }
                // (The pond fanned from its middle: its outline is star-shaped about it, not convex.)
                if let Some(pond) = &lay.pond {
                    let mut fan = vec![pond.centre];
                    fan.extend(pond.pts.iter().copied());
                    fan.push(pond.pts[0]);
                    push(&fan, 11);
                }
                for s in lay.stream.windows(2) {
                    let d = crate::town::geom::sub(s[1].0, s[0].0);
                    let l = crate::town::geom::len(d);
                    if l > 0.5 {
                        push(&crate::town::rect(crate::town::geom::lerp(s[0].0, s[1].0, 0.5), crate::town::geom::mul(d, 1.0 / l), l + 2.0, crate::park::STREAM_FT), 11);
                    }
                }
                for q in &lay.parterres {
                    push(q, 13);
                }
                for &(c, r, _) in &lay.features {
                    push(&crate::town::geom::circle(c, r + 1.0, 12), 7);
                }
                for &(at, rot, kind, _, scale) in &lay.props {
                    let inf = crate::battlemap::info(kind as u16);
                    let r = inf.radius as f64 * crate::battlemap::SQUARE_FT * scale as f64;
                    if (inf.height_ft >= 15.0 && inf.blocks_move) || kind == crate::battlemap::Kind::Topiary {
                        push(&crate::town::geom::circle(at, 0.85 * r, 8), 14);
                    } else if kind == crate::battlemap::Kind::Flowerbed {
                        push(&crate::town::rect(at, [libm::cos(rot as f64), libm::sin(rot as f64)], 1.6 * r, 0.9 * r), 15);
                    } else if matches!(kind, crate::battlemap::Kind::Gazebo | crate::battlemap::Kind::Bandstand) {
                        push(&crate::town::geom::circle(at, 0.8 * r, 8), 9);
                    }
                }
                whole.set(None);
            }
            // A camp: its clearing, and its tents (as the battlemap's sprites lie).
            for (y, _) in &l.yards {
                push(y, 8);
            }
            for p in l.props.iter().filter(|p| p.kind == crate::battlemap::Kind::Tent) {
                let r = crate::battlemap::info(p.kind as u16).radius as f64 * crate::battlemap::SQUARE_FT * p.scale as f64;
                let poly = if p.variant == 3 {
                    crate::town::geom::circle(p.at, 0.95 * r, 10)
                } else {
                    let dir = [libm::cos(p.rot as f64), libm::sin(p.rot as f64)];
                    crate::town::rect(p.at, dir, 1.8 * r, 1.4 * r)
                };
                push(&poly, 9);
            }
            // (R5 M20: a metropolis's lined bridge paved as its street (46), the street's own bridge
            // under it left out, so the street runs on over it between its houses.)
            // (A stone bridge's deck with bit 20 set, as the battlemap builds it: `battlemap::bridge_style`.)
            let lined = l.lined.as_ref().map(|(deck, _)| deck);
            let bridges = l.bridges.iter().enumerate().filter(|(k, _)| !cut.as_ref().is_some_and(|c| c.deck(*k))).map(|(_, d)| (d, (crate::battlemap::bridge_style(world.stream("battlemap"), &l, d) >= 2.0) as u32));
            for (d, stone) in bridges.chain(l.piers.iter().map(|d| (d, 0))) {
                match lined {
                    Some(deck) if deck == d => push(d, 46),
                    Some(deck) if crate::town::geom::contains(deck, crate::town::geom::centroid(d)) => {}
                    _ => push(d, 6 | stone << 20),
                }
            }
            // R5 M20: a big port's breakwater, made ground (45).
            // (One outline, and its ramp onto the bank with it: the made ground the ground shaper lifts
            // there; `Mole::plan`.)
            for m in &l.moles {
                for p in m.plan() {
                    push(&p, 45);
                }
            }
            // (0.68 cities) The platform of the fort on its bridge.
            for f in &l.forts {
                push(&f.pts, 45);
            }
            // P2 160: a city's quay fronts along the face, made ground (45), a timber one planked over (6).
            // (Roadmap 7: one outline along the whole front, drawn by every tile it crosses, so the
            // next tile's paving never covers it.)
            for q in crate::town::harbour::quays_kept(world, l) {
                let band = q.band();
                let b = crate::town::geom::bbox(&band);
                whole.set(Some(b[2] >= ox && b[0] < ox + size && b[3] >= oy && b[1] < oy + size));
                push(&band, if q.timber && key.level >= BUILDING_MIN_LEVEL { 6 } else { 45 });
                whole.set(None);
            }
            for m in &l.monuments {
                push(m, 7);
            }
            let detailed = key.level >= BUILDING_MIN_LEVEL || l.tier == crate::t0::settle::Tier::Village;
            if detailed {
                // (0.68 cities) A town's ground inside its blocks, under its streets and houses.
                // (A small green (4) lies white (5) in a town of the snow lands.)
                let snow = crate::battlemap::land_biome(t0, l.center) == crate::t0::biome::Biome::Ice;
                for (bl, code) in crate::town::block_ground(l, [ox, oy, ox + size, oy + size]) {
                    push(bl, 8 | (if snow && code == 4 { 5 } else { code }) << 8);
                }
                // (A layout of one building drawn by hand: `Created` kind building, `town::sites::drawn`.)
                let drawn = l.site && (l.index as usize).checked_sub(t0.settlements.len()).and_then(|p| t0.pois.get(p)).is_some_and(|p| p.kind == crate::t0::settle::PoiKind::Building);
                // R5 towns (115): the yurts' trodden ground and pens, under the buildings.
                if fence_gone.is_empty() {
                    crate::town::yurts::plan_polys(&l, &mut push);
                } else {
                    crate::town::yurts::plan_polys(&l, &mut |p, c| if !crate::town::fence::plan_mark_gone(&fence_gone, p, c) { push(p, c) });
                }
                for b in &l.buildings {
                    sites::building_marks(world, t0, &l, b, drawn, &owns, &whole, &mut push, &mut lines);
                }
            } else {
                for bl in &l.blocks {
                    push(bl, 3);
                }
            }
            if key.level >= BUILDING_MIN_LEVEL {
                crate::town::village::plan_ticks(&l, &mut push);
                crate::town::rural::plan_ticks(&l, &mut push);
            }
            // A town wall's bastions (item 104, `Layout::bastions`): each its ground inside its walls, as 32
            // (the walls round it are in `l.walls`).
            for q in &l.bastions {
                push(q, 32);
            }
            // (Its width by what it is built of, item 104: stone 9 ft, a palisade 5, rammed earth 12.)
            let ww = match l.wall_style.material {
                crate::town::wallstyle::Material::Stone => 9.0,
                crate::town::wallstyle::Material::Palisade => 5.0,
                crate::town::wallstyle::Material::Earth => 12.0,
            };
            // (Roadmap 6 P7: a wall someone named drawn heavier, `agent::named_walls`.)
            let named: Vec<Vec<[f64; 2]>> = if l.walls.is_empty() { Vec::new() } else { crate::agent::named_walls(world, t0, Some(l.index as usize)).into_iter().map(|n| n.2).collect() };
            let on_named = |p: [f64; 2]| named.iter().any(|n| n.windows(2).any(|s| crate::town::geom::seg_dist(p, s[0], s[1]) < 8.0));
            for w in &l.walls {
                let ww = if l.wall_style_at(w[w.len() / 2]).material == l.wall_style.material { ww } else { 9.0 };
                let ww = if !named.is_empty() && on_named(w[w.len() / 2]) { ww * 1.8 } else { ww };
                lines.push(w.iter().map(|p| [p[0], p[1], ww, 0.0]).collect());
            }
            for t in &l.towers {
                // (A square tower: a stroke as wide as it, along its sides.)
                if let Some(u) = l.square_tower(*t) {
                    let (a, b) = (crate::town::geom::sub(*t, crate::town::geom::mul(u, 11.0)), crate::town::geom::add(*t, crate::town::geom::mul(u, 11.0)));
                    lines.push(vec![[a[0], a[1], 22.0, 3.0], [b[0], b[1], 22.0, 3.0]]);
                    continue;
                }
                lines.push(vec![[t[0], t[1], 22.0, 1.0], [t[0] + 0.01, t[1], 22.0, 1.0]]);
            }
            for t in &l.gate_towers {
                lines.push(vec![[t[0], t[1], 30.0, 1.0], [t[0] + 0.01, t[1], 30.0, 1.0]]);
            }
            for &(t, gate) in &l.extra_towers {
                if let Some(u) = l.square_tower(t).filter(|_| !gate) {
                    let (a, b) = (crate::town::geom::sub(t, crate::town::geom::mul(u, 11.0)), crate::town::geom::add(t, crate::town::geom::mul(u, 11.0)));
                    lines.push(vec![[a[0], a[1], 22.0, 3.0], [b[0], b[1], 22.0, 3.0]]);
                    continue;
                }
                let w = if gate { 30.0 } else { 22.0 };
                lines.push(vec![[t[0], t[1], w, 1.0], [t[0] + 0.01, t[1], w, 1.0]]);
            }
            // (Each wall's and tower's look, item 104: the lines' looks after them.)
            crate::town::wallside::plan_looks(&l, &lines, &mut looks);
            // Flights of steps: hatched ink (style 2) along each axis, over the street's whole width.
            for ax in crate::town::stairs::axes(&l.stairs).into_iter().filter(|a| !a.stone) {
                lines.push(vec![[ax.a[0], ax.a[1], ax.width, 2.0], [ax.b[0], ax.b[1], ax.width, 2.0]]);
            }
            // (A castle's stone stair: each flight hatched, its low walls along it.)
            for st in l.stone_stairs.iter().filter(|s| !cut.as_ref().is_some_and(|c| c.stair(l, s)) && !s.levelled(world, t0)) {
                for q in st.parts.iter().filter(|q| q.treads > 0) {
                    lines.extend(st.stretch(q.s[0], q.s[1]).windows(2).map(|s| vec![[s[0][0], s[0][1], st.width, 2.0], [s[1][0], s[1][1], st.width, 2.0]]));
                }
                lines.extend(st.walls(0.0, st.len()).iter().filter(|_| !st.is_hewn()).map(|w| w.iter().map(|p| [p[0], p[1], st.wall, 0.0]).collect::<Vec<_>>()));
            }
        }
    }
    let n = attrs.len() as u32;
    let mut out = Vec::with_capacity(8 + starts.len() * 4 + attrs.len() * 4 + verts.len() * 4);
    out.extend_from_slice(&n.to_le_bytes());
    out.extend_from_slice(&((verts.len() / 2) as u32).to_le_bytes());
    for v in &starts {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for v in &attrs {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for v in &verts {
        out.extend_from_slice(&v.to_le_bytes());
    }
    // (The looks: a line for each site line, at the same points, owned the same way.)
    looks.extend(lines[looks.len()..].iter().map(|w| w.iter().map(|p| [p[0], p[1], 0.0, 0.0]).collect::<Vec<_>>()));
    out.extend_from_slice(&pack_lines(ox, oy, size, lines.into_iter()));
    out.extend_from_slice(&pack_lines(ox, oy, size, looks.into_iter()));
    out
}

/// Keep a polyline's vertices where it enters a new world-grid cell (and both ends). A pure
/// function of each vertex and its predecessor, so neighbouring tiles decimate the same line
/// the same way and their segments still meet.
fn decimate(line: Vec<[f64; 4]>, cell: f64) -> Vec<[f64; 4]> {
    if line.len() <= 2 {
        return line;
    }
    let key = |p: &[f64; 4]| (crate::core::floor(p[0] / cell) as i64, crate::core::floor(p[1] / cell) as i64);
    let last = line.len() - 1;
    // (Where the class changes, a ferry's line, the point stays.)
    line.iter().enumerate().filter(|&(i, p)| i == 0 || i == last || key(p) != key(&line[i - 1]) || p[3] != line[i - 1][3] || p[3] != line[i + 1][3]).map(|(_, p)| *p).collect()
}

/// Polylines of (x ft, y ft, a, b) as the segments this tile owns (by segment midpoint).
fn pack_lines(ox: f64, oy: f64, size: f64, lines: impl Iterator<Item = Vec<[f64; 4]>>) -> Vec<u8> {
    let owns = |ax: f64, ay: f64, bx: f64, by: f64| {
        let (mx, my) = (0.5 * (ax + bx), 0.5 * (ay + by));
        mx >= ox && mx < ox + size && my >= oy && my < oy + size
    };
    let mut starts: Vec<u32> = Vec::new();
    let mut verts: Vec<f32> = Vec::new();
    let push = |verts: &mut Vec<f32>, p: &[f64; 4]| {
        verts.extend_from_slice(&[((p[0] - ox) / size) as f32, ((p[1] - oy) / size) as f32, p[2] as f32, p[3] as f32]);
    };
    for line in lines {
        let mut open = false;
        for seg in line.windows(2) {
            let (a, b) = (&seg[0], &seg[1]);
            if owns(a[0], a[1], b[0], b[1]) {
                if !open {
                    starts.push((verts.len() / 4) as u32);
                    push(&mut verts, a);
                    open = true;
                }
                push(&mut verts, b);
            } else {
                open = false;
            }
        }
    }
    let n_lines = starts.len() as u32;
    starts.push((verts.len() / 4) as u32);
    let mut out = Vec::with_capacity(8 + starts.len() * 4 + verts.len() * 4);
    out.extend_from_slice(&n_lines.to_le_bytes());
    out.extend_from_slice(&((verts.len() / 4) as u32).to_le_bytes());
    for v in &starts {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for v in &verts {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

#[inline]
pub fn f16_bits(v: f32) -> u16 {
    half::f16::from_f32(v).to_bits()
}
