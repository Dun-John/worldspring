//! Road coverage per halo square.

use super::*;

/// Road coverage per `HS`² square (`Chunk::road_cover`) from the road lines near the chunk
/// (`origin`: the halo's corner, ft): from the signed distance of the square's middle to the
/// nearest road's edge, half coverage on the edge, ramped over two squares (so bilinear filtering
/// puts the 0.5 contour where the edge runs), held on the marks' side of a half: a road square at
/// least half, a square beside one under half. Squares no line comes near keep the marks (255 on
/// a road, 0 off it); a bridge's deck is 0.
pub(super) fn road_cover(road_h: &[u8], roads: impl Iterator<Item = (f64, [f64; 2], [f64; 2])>, lanes: &[(f64, [f64; 2], [f64; 2])], street: impl Fn(usize) -> bool, origin: [f64; 2], trail: impl Fn(usize) -> f64) -> Vec<u8> {
    const RAMP: f64 = 2.0 * SQUARE_FT;
    // Per square: the largest (half width - distance) of any road near it (ft), MIN where none.
    let near = |segs: &mut dyn Iterator<Item = (f64, [f64; 2], [f64; 2])>| {
        let mut sd = vec![f64::MIN; HS * HS];
        for (half, a, b) in segs {
            let reach = half + RAMP;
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
    };
    let sd = near(&mut roads.into_iter());
    let ld = if lanes.is_empty() { Vec::new() } else { near(&mut lanes.iter().copied()) };
    (0..HS * HS)
        .map(|h| {
            let on = road_h[h] != 0;
            if road_h[h] & 0x80 != 0 {
                return 0;
            }
            // (A village's lanes, on its own streets' squares and beside them.)
            if let Some(&d) = ld.get(h).filter(|&&d| d >= -RAMP && d > sd[h] && !on) {
                let v = (0.5 + d / RAMP).clamp(0.0, 1.0);
                return crate::core::round((if street(h) { v.max(0.52) } else { v.min(0.48).max(trail(h)) }) * 255.0) as u8;
            }
            if sd[h] < -RAMP {
                // (Away from the roads, a game trail's own coverage, `trails::cover`.)
                return if on { 255 } else { crate::core::round(trail(h) * 255.0) as u8 };
            }
            let v = (0.5 + sd[h] / RAMP).clamp(0.0, 1.0);
            // (A trail runs right up to the road.)
            let v = if on { v.max(0.52) } else { v.min(0.48).max(trail(h)) };
            crate::core::round(v * 255.0) as u8
        })
        .collect()
}
