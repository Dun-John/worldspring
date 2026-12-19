//! Grid helpers: bilinear sampling, land-only blur, half-resolution averaging.

use super::*;

#[inline]
pub(super) fn bilinear(g: &Grid<f32>, x: f64, y: f64) -> f64 {
    bilinear_with(g, bilinear_axis(x, g.w), bilinear_axis(y, g.h))
}

/// One axis of `bilinear` over `n` cells: (lower cell, upper cell, fraction).
#[inline]
pub(super) fn bilinear_axis(v: f64, n: usize) -> (usize, usize, f64) {
    let v = v.clamp(0.0, (n - 1) as f64);
    let v0 = crate::core::floor(v) as usize;
    (v0, (v0 + 1).min(n - 1), v - v0 as f64)
}

#[inline]
pub(super) fn bilinear_with(g: &Grid<f32>, (x0, x1, fx): (usize, usize, f64), (y0, y1, fy): (usize, usize, f64)) -> f64 {
    let a = g.get(x0, y0) as f64 * (1.0 - fx) + g.get(x1, y0) as f64 * fx;
    let b = g.get(x0, y1) as f64 * (1.0 - fx) + g.get(x1, y1) as f64 * fx;
    a * (1.0 - fy) + b * fy
}

/// Box blur `2r + 1` cells across, onto land cells only (every cell contributes), by
/// summed-area table.
pub(super) fn blur_land(w: usize, h: usize, v: &[f64], land: &[bool], r: usize) -> Vec<f64> {
    let sw = w + 1;
    let mut sum = vec![0.0f64; sw * (h + 1)];
    for j in 0..h {
        let mut rs = 0.0;
        for i in 0..w {
            rs += v[j * w + i];
            let t = (j + 1) * sw + i + 1;
            sum[t] = sum[t - sw] + rs;
        }
    }
    let mut out = v.to_vec();
    for j in 0..h {
        let (y0, y1) = (j.saturating_sub(r), (j + r + 1).min(h));
        for i in 0..w {
            let k = j * w + i;
            if !land[k] {
                continue;
            }
            let (x0, x1) = (i.saturating_sub(r), (i + r + 1).min(w));
            let s = sum[y1 * sw + x1] - sum[y0 * sw + x1] - sum[y1 * sw + x0] + sum[y0 * sw + x0];
            out[k] = s / ((y1 - y0) * (x1 - x0)) as f64;
        }
    }
    out
}

/// 2x2 box average to half resolution (odd edges average with themselves).
pub(super) fn downsample(w: usize, h: usize, v: &[f64]) -> Vec<f64> {
    let (ew, eh) = (w.div_ceil(2), h.div_ceil(2));
    let mut out = vec![0.0; ew * eh];
    for j in 0..eh {
        for i in 0..ew {
            let (x0, x1) = ((2 * i).min(w - 1), (2 * i + 1).min(w - 1));
            let (y0, y1) = ((2 * j).min(h - 1), (2 * j + 1).min(h - 1));
            out[j * ew + i] = 0.25 * (v[y0 * w + x0] + v[y0 * w + x1] + v[y1 * w + x0] + v[y1 * w + x1]);
        }
    }
    out
}
