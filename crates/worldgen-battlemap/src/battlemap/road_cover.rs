//! Road coverage per halo square.

use super::*;

/// How wide a road's edge is ramped (ft: two squares), half to each side of it.
pub(super) const ROAD_RAMP_FT: f64 = 2.0 * SQUARE_FT;

/// The village lanes and town streets by a chunk, for `road_cover`.
pub(super) struct Streets<'a> {
    /// Per halo square, how far (ft) it lies inside the nearest one's band (`band_depth`; empty: none here).
    pub depth: &'a [f64],
    /// A town's or city's: cobbled (the coverage's low bit).
    pub paved: bool,
}

/// Per `HS`² square (`origin`: the halo's corner, ft): the largest (half width - distance) of any band within
/// `reach` ft of its edge (ft), MIN where none.
pub(super) fn band_depth(segs: impl Iterator<Item = (f64, [f64; 2], [f64; 2])>, reach: f64, origin: [f64; 2]) -> Vec<f64> {
    let mut sd = vec![f64::MIN; HS * HS];
    for (half, a, b) in segs {
        let reach = half + reach;
        let lo = |v: f64, o: f64| (crate::core::floor((v - reach - o) / SQUARE_FT - 0.5) as i64).max(0);
        let hi = |v: f64, o: f64| (crate::core::ceil((v + reach - o) / SQUARE_FT - 0.5) as i64).min(HS as i64 - 1);
        let (i0, i1) = (lo(a[0].min(b[0]), origin[0]), hi(a[0].max(b[0]), origin[0]));
        let (j0, j1) = (lo(a[1].min(b[1]), origin[1]), hi(a[1].max(b[1]), origin[1]));
        for j in j0..=j1 {
            for i in i0..=i1 {
                let c = [origin[0] + (i as f64 + 0.5) * SQUARE_FT, origin[1] + (j as f64 + 0.5) * SQUARE_FT];
                let h = j as usize * HS + i as usize;
                sd[h] = sd[h].max(half - crate::town::geom::seg_dist(c, a, b));
            }
        }
    }
    sd
}

/// Road coverage per `HS`² square (`Chunk::road_cover`) from the road lines near the chunk
/// (`origin`: the halo's corner, ft): from the signed distance of the square's middle to the
/// nearest road's edge, half coverage on the edge, ramped over two squares (so bilinear filtering
/// puts the 0.5 contour where the edge runs), held on the marks' side of a half: a road square at
/// least half, a square beside one under half. Squares no line comes near keep the marks (255 on
/// a road, 0 off it); a bridge's deck is 0. The low bit marks a town's cobbled street (0.68), read
/// off the road squares only (`battlePrep.ts`).
pub(super) fn road_cover(road_h: &[u8], roads: impl Iterator<Item = (f64, [f64; 2], [f64; 2])>, streets: Streets, side: impl Fn(usize) -> Side, origin: [f64; 2], trail: impl Fn(usize) -> f64) -> Vec<u8> {
    const RAMP: f64 = ROAD_RAMP_FT;
    let sd = band_depth(roads, RAMP, origin);
    let byte = |v: f64| crate::core::round(v * 255.0) as u8;
    (0..HS * HS)
        .map(|h| {
            let on = road_h[h] != 0;
            if road_h[h] & 0x80 != 0 {
                return 0;
            }
            // (A village's lanes and a town's streets, on their own squares and beside them.)
            if let Some(&d) = streets.depth.get(h).filter(|&&d| d.max(sd[h]) >= -RAMP && !on) {
                let to = side(h);
                if streets.paved && (d > sd[h] || to == Side::On) {
                    let v = (0.5 + d.max(sd[h]) / RAMP).clamp(0.0, 1.0);
                    let v = match to {
                        Side::On => v.max(0.52),
                        Side::Off => v.min(0.48),
                        Side::Free => v,
                    };
                    return if v > 0.0 { byte(v) | 1 } else { 0 };
                }
                if d > sd[h] {
                    let v = (0.5 + d / RAMP).clamp(0.0, 1.0);
                    return byte(if to == Side::On { v.max(0.52) } else { v.min(0.48).max(trail(h)) }) & !1;
                }
            }
            if sd[h] < -RAMP {
                // (Away from the roads, a game trail's own coverage, `trails::cover`.)
                return if on { 255 } else { byte(trail(h)) & !1 };
            }
            let v = (0.5 + sd[h] / RAMP).clamp(0.0, 1.0);
            // (A trail runs right up to the road.)
            let v = if on { v.max(0.52) } else { v.min(0.48).max(trail(h)) };
            byte(v) & !1
        })
        .collect()
}
