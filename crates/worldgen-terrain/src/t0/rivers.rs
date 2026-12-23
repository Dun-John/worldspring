//! River nets and waterfalls built from the hydrology.

use crate::core::noise::gradient2;
use super::*;

/// Whether a waterfall would stand in a settlement's pad or under a road (`T0::generate` drops
/// it): its lip, its face's foot or its cave within a road's reach, or within a pad.
pub(super) fn fall_blocked(f: &crate::lod::rivers::Fall, settlements: &[settle::Settlement], roads: &RoadNet) -> bool {
    let face = f.face_ft as f64;
    let foot = [f.at[0] + f.dir[0] * face, f.at[1] + f.dir[1] * face];
    let spread = 0.5 * f.width as f64 + face;
    let in_pad = settlements.iter().any(|s| {
        let (dx, dy) = (s.x - f.at[0], s.y - f.at[1]);
        crate::core::sqrt(dx * dx + dy * dy) < radii::pad_extent(radii::reach(s)) + spread
    });
    in_pad || [Some(f.at), Some(foot), f.cave.and(f.bank)].into_iter().flatten().any(|p| roads.nearest_point(p[0], p[1], 0.5 * f.width as f64 + FALL_ROAD_CLEAR_FT).is_some())
}

/// How far (ft, past the river's half width) a road keeps from a waterfall.
pub(super) const FALL_ROAD_CLEAR_FT: f64 = 60.0;

/// River curves from the hydrology chains. Water surface along each river is its cells'
/// (filled, strictly decreasing) heights, ending at the sea or lake level at the mouth.
/// Meanders are tapered to zero at sources, mouths and where tributaries join, so lines meet.
pub(super) fn build_river_net(world: &World, w: usize, cell: f64, height: &[f64], land: &[bool], hydro: &hydro::Hydro) -> RiverNet {
    let sea = world.params().sea_level_ft;
    let chains = &hydro.rivers;
    let s_sway = world.stream("t0.rivers.sway");
    let mut tapers: Vec<Vec<f32>> = chains
        .iter()
        .map(|r| {
            let n = r.cells.len();
            (0..n).map(|k| (k.min(n - 1 - k) as f32).min(1.0)).collect()
        })
        .collect();
    for r in chains {
        if let Some(p) = r.into {
            let join = *r.cells.last().unwrap();
            if let Some(m) = chains[p].cells.iter().position(|&c| c == join) {
                for (k, t) in tapers[p].iter_mut().enumerate() {
                    let d = (k as i64 - m as i64).unsigned_abs() as f32;
                    *t = t.min(d.min(1.0));
                }
            }
        }
    }
    let curves = chains
        .iter()
        .enumerate()
        .map(|(ri, r)| {
            // (Off their cells' middles on slow bends, the same for every river through a cell: a
            // valley winds instead of running down the grid's eight ways.)
            let pts = r
                .cells
                .iter()
                .map(|&c| {
                    let (c, x, y) = (c as usize, (c as usize % w) as f64, (c as usize / w) as f64);
                    if !land[c] || hydro.lake_of[c] != hydro::NO_LAKE {
                        return [x * cell, y * cell];
                    }
                    let sway = |s: u64| (0.62 * gradient2(s_sway ^ s, x / 3.3, y / 3.3) + 0.12 * (crate::core::rng::unit(crate::core::rng::hash2(s_sway ^ s, x as i64, y as i64)) - 0.5)).clamp(-0.4, 0.4);
                    [(x + sway(1)) * cell, (y + sway(2)) * cell]
                })
                .collect();
            let z = r
                .cells
                .iter()
                .map(|&c| {
                    let c = c as usize;
                    if !land[c] {
                        sea as f32
                    } else if hydro.lake_of[c] != hydro::NO_LAKE {
                        hydro.lakes[hydro.lake_of[c] as usize].level_ft as f32
                    } else {
                        height[c] as f32
                    }
                })
                .collect();
            // Water cells (the mouth) have no water balance of their own: the river keeps its
            // discharge (and width) into the lake or sea instead of pinching to nothing.
            let mut q = r.q.clone();
            for k in 1..q.len() {
                let c = r.cells[k] as usize;
                if !land[c] || hydro.lake_of[c] != hydro::NO_LAKE {
                    q[k] = q[k].max(q[k - 1]);
                }
            }
            RiverCurve::new(pts, z, q, tapers[ri].clone(), river_seed(world.seed, ri))
        })
        .collect();
    let h = height.len() / w;
    // Bin extents from the grid (not the world file) so loaded copies index identically.
    RiverNet::new(curves, (w - 1) as f64 * cell, (h - 1) as f64 * cell, cell)
}

/// Whether the river's water, as the finest level draws it, rings the bank a fall cave's shelf
/// comes out on (`Fall::bank`): most of a circle 30 ft round it, or two thirds of one 50 ft round
/// it, lies in a river (a braid's island, or a spit in a tight bend below the pool), so its shelf
/// could not reach the land. O(nearby
/// curve points).
pub(super) fn cave_pinched(rivers: &crate::lod::rivers::RiverNet, c: [f64; 2], fine: f64, cell: f64) -> bool {
    let pieces = crate::lod::rivers::pieces(rivers, [c[0] - 60.0, c[1] - 60.0, c[0] + 60.0, c[1] + 60.0], &|_| 60.0, fine, cell);
    let wet = |x: f64, y: f64| {
        pieces.iter().any(|pc| {
            pc.pts.windows(2).any(|w| {
                let (a, b) = (&w[0], &w[1]);
                let (dx, dy) = (b.p[0] - a.p[0], b.p[1] - a.p[1]);
                let l2 = (dx * dx + dy * dy).max(1e-9);
                let t = (((x - a.p[0]) * dx + (y - a.p[1]) * dy) / l2).clamp(0.0, 1.0);
                let (qx, qy) = (a.p[0] + dx * t - x, a.p[1] + dy * t - y);
                let r = 0.5 * (a.w + (b.w - a.w) * t) + 2.0;
                qx * qx + qy * qy < r * r
            })
        })
    };
    let ring = |rho: f64| (0..36).filter(|&k| {
        let th = k as f64 * (core::f64::consts::PI / 18.0);
        wet(c[0] + rho * libm::cos(th), c[1] + rho * libm::sin(th))
    }).count();
    ring(30.0) >= 30 || ring(50.0) >= 24
}
