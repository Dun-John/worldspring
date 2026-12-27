//! How far a town spreads each way over the lie of its land: long down a valley floor or along a
//! terrace, short up a hillside, as much ground in all as on the flat. Its edge corners (and so its
//! wall) then stand on the brows by them, where the ground falls away outside.

use super::*;

const WAYS: usize = 48;
/// Nodes along each side of the ground looked at.
const N: usize = 37;
/// The least and the most of its radius a town reaches one way.
const LEAST: f64 = 0.68;
const MOST: f64 = 1.32;
/// Ground no steeper than this is as good as flat; steeper costs by the square of the rest.
const EASY: f64 = 0.07;
const HARD: f64 = 0.13;

pub(super) struct Reach {
    ways: [f64; WAYS],
}

impl Reach {
    /// The land round a town of radius `r_edge` (ft).
    pub(super) fn of(site: &Site, r_edge: f64) -> Reach {
        let half = 1.4 * r_edge;
        let d = 2.0 * half / (N - 1) as f64;
        let h: Vec<f64> = (0..N * N).map(|k| site.height([(k % N) as f64 * d - half, (k / N) as f64 * d - half])).collect();
        // What a foot of going costs at each node: by its slope alone (water has its own rules).
        let cost: Vec<f64> = (0..N * N)
            .map(|k| {
                let (i, j) = (k % N, k / N);
                let (i0, i1, j0, j1) = (i.saturating_sub(1), (i + 1).min(N - 1), j.saturating_sub(1), (j + 1).min(N - 1));
                let gx = (h[j * N + i1] - h[j * N + i0]) / ((i1 - i0) as f64 * d);
                let gy = (h[j1 * N + i] - h[j0 * N + i]) / ((j1 - j0) as f64 * d);
                let over = ((crate::core::sqrt(gx * gx + gy * gy) - EASY).max(0.0) / HARD).min(3.0);
                1.0 + 1.2 * over * over
            })
            .collect();
        let at = |p: P| {
            let (u, v) = (((p[0] + half) / d).clamp(0.0, N as f64 - 1.001), ((p[1] + half) / d).clamp(0.0, N as f64 - 1.001));
            let (i, j) = (u as usize, v as usize);
            let (fu, fv) = (u - i as f64, v - j as f64);
            let k = j * N + i;
            (cost[k] * (1.0 - fu) + cost[k + 1] * fu) * (1.0 - fv) + (cost[k + N] * (1.0 - fu) + cost[k + N + 1] * fu) * fv
        };
        // The going out each way, step by step.
        const STEPS: usize = 28;
        let step = MOST * r_edge / STEPS as f64;
        let going: Vec<[f64; STEPS]> = (0..WAYS)
            .map(|w| {
                let a = std::f64::consts::TAU * w as f64 / WAYS as f64;
                let u = [libm::cos(a), libm::sin(a)];
                let mut sum = 0.0;
                std::array::from_fn(|k| {
                    sum += step * at(mul(u, (k as f64 + 0.5) * step));
                    sum
                })
            })
            .collect();
        let out = |budget: f64| -> [f64; WAYS] {
            let far: [f64; WAYS] = std::array::from_fn(|w| {
                let g = &going[w];
                let k = g.partition_point(|&s| s < budget);
                if k >= STEPS {
                    return MOST;
                }
                let from = if k == 0 { 0.0 } else { g[k - 1] };
                ((k as f64 + (budget - from) / (g[k] - from)) * step / r_edge).clamp(LEAST, MOST)
            });
            // (No single way far beyond those beside it.)
            std::array::from_fn(|w| {
                [1.0, 2.0, 3.0, 2.0, 1.0].iter().enumerate().map(|(k, t)| t * far[(w + WAYS + k - 2) % WAYS]).sum::<f64>() / 9.0
            })
        };
        // The effort that takes in as much ground as the round town would.
        let (mut lo, mut hi) = (0.5 * r_edge, 12.0 * r_edge);
        for _ in 0..24 {
            let mid = 0.5 * (lo + hi);
            if out(mid).iter().map(|x| x * x).sum::<f64>() < WAYS as f64 {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        Reach { ways: out(hi) }
    }

    /// Its reach the way `p` lies from the middle, over its radius.
    pub(super) fn toward(&self, p: P) -> f64 {
        let t = libm::atan2(p[1], p[0]) / std::f64::consts::TAU;
        let u = (t - crate::core::floor(t)) * WAYS as f64;
        let k = u as usize;
        let f = u - k as f64;
        self.ways[k % WAYS] * (1.0 - f) + self.ways[(k + 1) % WAYS] * f
    }
}

/// A terraced town's corners near a bank drawn on to one line along its foot, where a street runs. `held`: corners
/// that stay.
pub(super) fn to_banks(site: &Site, mesh: &mut Mesh, vf: &[Vec<usize>], held: &dyn Fn(usize) -> bool) {
    let Some(k) = site.shelves else { return };
    // (A few passes: a corner held by its patches' shapes is freed as its neighbours move.)
    for _ in 0..8 {
        for v in 0..mesh.pos.len() {
            let p = mesh.pos[v];
            let Some(off) = site.bank_at(p) else { continue };
            let by = off - k.street();
            if (1.0..0.36 * k.depth).contains(&by.abs()) && !held(v) && !site.wet_or_near(p, 40.0) && !site.near_river(p, 80.0) {
                mesh.try_move(vf, v, add(p, mul(k.up, -by)));
            }
        }
    }
}

/// The town's edge corners moved in or out, `most` ft at the furthest, to the brow near each: level
/// ground behind it, falling ground before it.
pub(super) fn to_brows(site: &Site, mesh: &mut Mesh, vf: &[Vec<usize>], n_inner: usize, most: f64) {
    const LOOK: f64 = 70.0;
    for v in 0..mesh.pos.len() {
        let p = mesh.pos[v];
        let l = len(p);
        if l < 1.0 || !vf[v].iter().any(|&f| f < n_inner) || !vf[v].iter().any(|&f| f >= n_inner) || site.wet_or_near(p, most + 30.0) {
            continue;
        }
        let u = mul(p, 1.0 / l);
        let h: [f64; 11] = std::array::from_fn(|k| site.height(add(p, mul(u, (k as f64 - 5.0) / 3.0 * LOOK))));
        // (Stations a third of the look apart; how sharply the ground breaks at each.)
        let brow = |k: usize| (h[k] - h[k + 3]) - (h[k - 3] - h[k]).abs();
        let best = (3..=7).filter(|&k| ((k as f64 - 5.0) / 3.0 * LOOK).abs() <= most).max_by(|&a, &b| (brow(a) - 0.6 * a.abs_diff(5) as f64).total_cmp(&(brow(b) - 0.6 * b.abs_diff(5) as f64)));
        if let Some(k) = best.filter(|&k| k != 5 && brow(k) > brow(5) + 3.0) {
            mesh.try_move(vf, v, add(p, mul(u, (k as f64 - 5.0) / 3.0 * LOOK)));
        }
    }
}

/// The way the contours run under a town of radius `r` (radians) where it lies on a slope: the line
/// across the fall of the plane that best fits its ground. None on near-level or broken ground.
pub(super) fn contour(site: &Site, r: f64) -> Option<f64> {
    const LEAST_FALL: f64 = 0.045;
    let d = 0.35 * r;
    let (mut gx, mut gy, mut hh, mut mean, mut xx) = (0.0, 0.0, 0.0, 0.0, 0.0);
    let pts: Vec<(P, f64)> = (0..25)
        .map(|k| [(k % 5) as f64 * d - 2.0 * d, (k / 5) as f64 * d - 2.0 * d])
        .filter(|&p| !site.wet(p))
        .map(|p| (p, site.height(p)))
        .collect();
    if pts.len() < 25 {
        return None;
    }
    for (_, h) in &pts {
        mean += h / 25.0;
    }
    for (p, h) in &pts {
        gx += p[0] * (h - mean);
        gy += p[1] * (h - mean);
        xx += p[0] * p[0];
        hh += (h - mean) * (h - mean);
    }
    let (gx, gy) = (gx / xx, gy / xx);
    // (Of its rise and fall, how much the plane accounts for.)
    let fit = (gx * gx + gy * gy) * xx / hh.max(1e-9);
    (crate::core::sqrt(gx * gx + gy * gy) >= LEAST_FALL && fit >= 0.5).then(|| libm::atan2(gx, -gy))
}

/// The seeds of a town's blocks (`held`: those that stay) on steep ground drawn into rows along the
/// contours, spread out along each: blocks longer along the slope than up it. Whether any moved.
pub(super) fn in_rows(site: &Site, seeds: &mut [P], held: &[bool], spacing: f64) -> bool {
    /// From this slope on seeds are drawn to the rows, all the way at `FULL`.
    const FROM: f64 = 0.045;
    const FULL: f64 = 0.10;
    let e = 0.35 * spacing;
    // (The ground's fall at a seed, as wide as a block; its height there.)
    let lie = |p: P| {
        let at = |x: f64, y: f64| site.height(add(p, [x, y]));
        let (l, r, u, d) = (at(-e, 0.0), at(e, 0.0), at(0.0, -e), at(0.0, e));
        ([(r - l) / (2.0 * e), (d - u) / (2.0 * e)], 0.25 * (l + r + u + d))
    };
    // (On a terraced town's shelves the rows are those: one to a shelf, or more on a deep one, from the street
    // along the foot of its bank.)
    let shelf = |p: P| {
        let (k, off) = (site.shelves?, site.bank_at(p)?);
        let row = k.depth / crate::core::round(k.depth / spacing).max(1.0);
        let u = (off - k.street()) / row;
        Some((k.up, (crate::core::floor(u) + 0.5 - u) * row))
    };
    let start: Vec<P> = seeds.to_vec();
    let mut moved = false;
    for _ in 0..3 {
        for i in 0..seeds.len() {
            if held[i] || site.wet_or_near(seeds[i], 0.5 * spacing) || site.near_river(seeds[i], 0.8 * spacing) {
                continue;
            }
            let p = seeds[i];
            let on = shelf(p);
            let (g, h) = on.map_or_else(|| lie(p), |(up, _)| (up, 0.0));
            let fall = len(g);
            if fall <= FROM {
                continue;
            }
            let k = ((fall - FROM) / (FULL - FROM)).min(1.0);
            let (up, level) = (mul(g, 1.0 / fall), [-g[1] / fall, g[0] / fall]);
            // (Rows about two thirds of a block apart on the ground: as many feet of height as that
            // is on a slope like this, doubled or halved from one steepness to the next.)
            let row = 0.066 * spacing * libm::exp2(crate::core::round(libm::log2(fall / 0.1)));
            let to_row = on.map_or_else(|| ((crate::core::floor(h / row) + 0.5) * row - h) / fall, |o| o.1).clamp(-0.4 * spacing, 0.4 * spacing);
            // (Off those beside it in its row.)
            let mut aside = 0.0;
            for (j, &q) in seeds.iter().enumerate() {
                let d = sub(q, p);
                let (x, y) = (dot(d, level), dot(d, up));
                if j != i && y.abs() < 0.35 * spacing && x.abs() < 1.35 * spacing {
                    aside -= if x >= 0.0 { 1.35 * spacing - x } else { -1.35 * spacing - x } * 0.25;
                }
            }
            let to = add(p, add(mul(up, k * to_row), mul(level, k * aside.clamp(-0.3 * spacing, 0.3 * spacing))));
            let off = sub(to, start[i]);
            let most = 0.7 * spacing;
            seeds[i] = if len(off) > most { add(start[i], mul(off, most / len(off))) } else { to };
            moved = true;
        }
    }
    moved
}

/// Streets laid to the slope: where the ground is steep, corners move up or down it until the streets
/// that already run more or less across the fall run level, one above another; those between them
/// are left to climb, by steps where they must. `held`: corners that stay. No corner goes further
/// than `most` ft from where it was.
pub(super) fn along_contours(site: &Site, mesh: &mut Mesh, vf: &[Vec<usize>], held: &dyn Fn(usize) -> bool, most: f64) {
    /// Ground gentler than this has streets any way they like; over `STEEP`, they keep to the contour.
    const GENTLE: f64 = 0.05;
    const STEEP: f64 = 0.16;
    /// A street within this of the contour (the share of the ground's fall it takes) is made level.
    const NEAR: f64 = 0.72;
    let n = mesh.pos.len();
    let mut next: Vec<Vec<usize>> = vec![Vec::new(); n];
    for f in &mesh.faces {
        for k in 0..f.len() {
            let (a, b) = (f[k], f[(k + 1) % f.len()]);
            if !next[a].contains(&b) {
                next[a].push(b);
                next[b].push(a);
            }
        }
    }
    let from = mesh.pos.clone();
    let free: Vec<bool> = (0..n).map(|v| !held(v) && !site.wet_or_near(from[v], most + 20.0) && !site.near_river(from[v], most + 60.0)).collect();
    let needed: Vec<bool> = (0..n).map(|v| free[v] || next[v].iter().any(|&w| free[w])).collect();
    let mut h: Vec<f64> = (0..n).map(|v| if needed[v] { site.height(from[v]) } else { 0.0 }).collect();
    const E: f64 = 25.0;
    let fall: Vec<P> = (0..n)
        .map(|v| {
            if !free[v] {
                return [0.0, 0.0];
            }
            let at = |x: f64, y: f64| site.height(add(from[v], [x, y]));
            [(at(E, 0.0) - at(-E, 0.0)) / (2.0 * E), (at(0.0, E) - at(0.0, -E)) / (2.0 * E)]
        })
        .collect();
    for _ in 0..6 {
        for v in 0..n {
            let g = len(fall[v]);
            if !free[v] || g <= GENTLE {
                continue;
            }
            let p = mesh.pos[v];
            let (mut sum, mut weight) = (0.0, 0.0);
            for &w in &next[v] {
                let l = dist(p, mesh.pos[w]).max(1.0);
                let took = (h[w] - h[v]).abs() / (l * g);
                if took < NEAR {
                    let t = l * (1.0 - took / NEAR);
                    sum += t * (h[w] - h[v]);
                    weight += t;
                }
            }
            if weight <= 0.0 {
                continue;
            }
            let u = mul(fall[v], 1.0 / g);
            let go = 0.6 * ((g - GENTLE) / (STEEP - GENTLE)).min(1.0) * sum / (weight * g);
            let mut to = add(p, mul(u, go));
            let off = sub(to, from[v]);
            if len(off) > most {
                to = add(from[v], mul(off, most / len(off)));
            }
            if dist(p, to) > 1.0 && mesh.try_move(vf, v, to) {
                h[v] = site.height(mesh.pos[v]);
            }
        }
    }
}
