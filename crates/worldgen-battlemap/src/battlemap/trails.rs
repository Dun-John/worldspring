//! The wild's game trails and windthrow (biome dressing, 0.67): faint animal paths winding through forest and
//! grassland between the find lattice's sites (`finds::site`: where a find stands, a trail leads to it), drawn
//! as a narrow worn footpath in the road coverage (`road_cover`: looks only, the ground stays as it was, so no
//! easier going), the scatter kept off its line; and deadfall lines in the forests, a few logs blown down
//! the same way with their root plates and the gap they left in the canopy.
//!
//! Seams: a trail is a global edge between two neighbouring sites, its curve a function of the edge's own
//! hash and the sites alone, so every chunk it crosses computes the same line; it is kept piece by piece by
//! the biome at the pieces' ends (sampled from the world, not the chunk). A deadfall's logs each belong to
//! the chunk holding them, and its gap thins the trees of every chunk round it alike.

use super::*;

/// Trail ground's chance per site edge (east and south from each site): forests, then open grassland.
const P_FOREST: f64 = 0.25;
const P_OPEN: f64 = 0.1;
/// Points along a trail's curve.
const STEPS: usize = 24;
/// The drawn path: coverage held at `TOP` along the line, `EDGE` 2.5 ft off it (half a square, so a line
/// between two squares' middles still reads), falling away to nothing about 1.5 squares out.
const TOP: f64 = 0.62;
const EDGE: f64 = 0.55;
/// The corridor the scatter keeps off (squares from the line, besides each thing's own reach).
const CLEAR: f64 = 0.6;
/// A site's clearing where a trail meets it (squares).
const GLADE: f64 = 2.4;

/// Deadfall: one candidate per `DF_CELL`² squares, kept by `DF_CHANCE` (forests only).
const DF_CELL: f64 = 52.0;
const DF_CHANCE: f64 = 0.4;

pub(super) struct Trails {
    /// Pieces of trail (global squares).
    pub segs: Vec<([f64; 2], [f64; 2])>,
    /// Sites a trail reaches (global squares): small glades.
    pub glades: Vec<[f64; 2]>,
    /// Per `HS`² halo square: the distance from its middle to the nearest trail (squares), large off them.
    pub dist: Vec<f32>,
}

/// 0 no trails, 1 open grassland, 2 forest.
#[inline]
fn ground(b: Biome) -> u8 {
    match b {
        Biome::TemperateForest | Biome::TemperateRainforest | Biome::Taiga | Biome::Jungle => 2,
        Biome::Grassland | Biome::Savanna => 1,
        _ => 0,
    }
}

#[inline]
fn forest(b: Biome) -> bool {
    ground(b) == 2
}

/// The trails near the chunk whose first square is (`gsx`, `gsy`).
pub(super) fn trails(t0: &T0, seed: u64, gsx: i64, gsy: i64) -> Trails {
    let cell = finds::CELL;
    let tseed = hash2(seed, 0x7a11, 67);
    // A curve leans at most about 0.3 of its length (two cells) off the straight, plus its wiggle.
    let m = 0.3 * 2.0 * cell + 3.0;
    let (x0, y0, x1, y1) = (gsx as f64 - 2.0, gsy as f64 - 2.0, (gsx + SQ as i64) as f64 + 2.0, (gsy + SQ as i64) as f64 + 2.0);
    let (lx0, ly0) = (crate::core::floor((x0 - m) / cell) as i64 - 1, crate::core::floor((y0 - m) / cell) as i64 - 1);
    let (lx1, ly1) = (crate::core::floor((x1 + m) / cell) as i64 + 1, crate::core::floor((y1 + m) / cell) as i64 + 1);
    let mut segs = Vec::new();
    let mut glades: Vec<[f64; 2]> = Vec::new();
    let mut pts = [[0f64; 2]; STEPS + 1];
    let mut keep = [false; STEPS + 1];
    for ly in ly0..=ly1 {
        for lx in lx0..=lx1 {
            for dir in 0..2i64 {
                let h = hash3(tseed, lx, ly, dir);
                let u = unit(h);
                if u >= P_FOREST {
                    continue;
                }
                let a = finds::site(seed, lx, ly);
                let b = if dir == 0 { finds::site(seed, lx + 1, ly) } else { finds::site(seed, lx, ly + 1) };
                let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
                let len = crate::core::sqrt(dx * dx + dy * dy).max(1.0);
                let reach = 0.3 * len + 3.0;
                if a[0].max(b[0]) + reach < x0 || a[0].min(b[0]) - reach > x1 || a[1].max(b[1]) + reach < y0 || a[1].min(b[1]) - reach > y1 {
                    continue;
                }
                // (None up a lone castle's rock.)
                if t0.pois[..t0.base_pois.min(t0.pois.len())].iter().filter(|p| p.kind == crate::t0::settle::PoiKind::Castle).any(|p| crate::town::geom::seg_dist([p.x / SQUARE_FT, p.y / SQUARE_FT], a, b) < reach + crate::lod::crags::pad(p) / SQUARE_FT) {
                    continue;
                }
                // A cubic leaning off the straight by the edge's own hash, with a slow wiggle.
                let mut rng = Pcg32::new(h, 7);
                let (nx, ny) = (-dy / len, dx / len);
                let o1 = (rng.next_f64() - 0.5) * 0.5 * len;
                let o2 = (rng.next_f64() - 0.5) * 0.5 * len;
                let amp = 0.6 + 1.2 * rng.next_f64();
                let waves = 2.0 + crate::core::floor(rng.next_f64() * 3.0);
                let phase = rng.next_f64() * std::f64::consts::TAU;
                let c1 = [a[0] + dx / 3.0 + nx * o1, a[1] + dy / 3.0 + ny * o1];
                let c2 = [a[0] + 2.0 * dx / 3.0 + nx * o2, a[1] + 2.0 * dy / 3.0 + ny * o2];
                let open = u < P_OPEN;
                for (i, p) in pts.iter_mut().enumerate() {
                    let t = i as f64 / STEPS as f64;
                    let s = 1.0 - t;
                    let (w0, w1, w2, w3) = (s * s * s, 3.0 * s * s * t, 3.0 * s * t * t, t * t * t);
                    let wig = amp * libm::sin(t * waves * std::f64::consts::PI + phase) * libm::sin(t * std::f64::consts::PI);
                    *p = [w0 * a[0] + w1 * c1[0] + w2 * c2[0] + w3 * b[0] + nx * wig, w0 * a[1] + w1 * c1[1] + w2 * c2[1] + w3 * b[1] + ny * wig];
                }
                // Kept where the ground is a forest's (or open grassland's, on the fewer edges).
                let near = |p: &[f64; 2]| p[0] > x0 - 6.0 && p[0] < x1 + 6.0 && p[1] > y0 - 6.0 && p[1] < y1 + 6.0;
                for i in 0..=STEPS {
                    let touches = (i > 0 && near(&pts[i - 1])) || near(&pts[i]) || (i < STEPS && near(&pts[i + 1])) || i == 0 || i == STEPS;
                    keep[i] = touches && {
                        let (x, y) = (pts[i][0] * SQUARE_FT, pts[i][1] * SQUARE_FT);
                        let g = ground(Biome::from_u8(t0.sample_biome(x, y, t0.biome_warp(x, y))[0]));
                        g == 2 || (g == 1 && open)
                    };
                }
                for i in 0..STEPS {
                    if keep[i] && keep[i + 1] && (near(&pts[i]) || near(&pts[i + 1])) {
                        segs.push((pts[i], pts[i + 1]));
                    }
                }
                for (end, k) in [(a, keep[0] && keep[1]), (b, keep[STEPS] && keep[STEPS - 1])] {
                    if k && !glades.contains(&end) {
                        glades.push(end);
                    }
                }
            }
        }
    }
    // The halo squares' distance to the trails, only round the pieces.
    let mut dist = vec![f32::MAX; HS * HS];
    let r = 3.0;
    for &(a, b) in &segs {
        let lo = |v: f64, o: i64| (crate::core::floor(v - r) as i64 - o + 1).max(0);
        let hi = |v: f64, o: i64| (crate::core::ceil(v + r) as i64 - o + 1).min(HS as i64 - 1);
        let (i0, i1) = (lo(a[0].min(b[0]), gsx), hi(a[0].max(b[0]), gsx));
        let (j0, j1) = (lo(a[1].min(b[1]), gsy), hi(a[1].max(b[1]), gsy));
        for j in j0..=j1 {
            for i in i0..=i1 {
                let c = [(gsx - 1 + i) as f64 + 0.5, (gsy - 1 + j) as f64 + 0.5];
                let h = j as usize * HS + i as usize;
                dist[h] = dist[h].min(crate::town::geom::seg_dist(c, a, b) as f32);
            }
        }
    }
    Trails { segs, glades, dist }
}

/// A trail's coverage of a square whose middle is `d` squares off its line (`road_cover`'s 0..1).
#[inline]
pub(super) fn cover(d: f32) -> f64 {
    let ft = d as f64 * SQUARE_FT;
    if ft <= 2.5 {
        TOP - (TOP - EDGE) * ft / 2.5
    } else {
        (EDGE - (ft - 2.5) * 0.08).max(0.0)
    }
}

/// Keeps the scatter off the trails' line and out of the glades where they meet.
pub(super) fn clear(c: &mut Chunk, trails: &Trails, gsx: i64, gsy: i64) {
    if trails.segs.is_empty() {
        return;
    }
    c.objects.retain(|o| {
        let inf = info(o.kind as u16);
        let tree = inf.height_ft >= 15.0 && inf.blocks_move;
        let r = inf.radius as f64 * o.scale as f64;
        let (ix, iy) = (crate::core::floor(o.x as f64) as i64, crate::core::floor(o.y as f64) as i64);
        if ix < 0 || iy < 0 || ix >= SQ as i64 || iy >= SQ as i64 {
            return true;
        }
        let d = trails.dist[(iy as usize + 1) * HS + ix as usize + 1] as f64;
        // (A trunk keeps off the line, its crown may lean over it; low cover keeps its footprint off.)
        let reach = CLEAR + if tree { 0.3 * r } else if matches!(o.kind, Kind::TallGrass | Kind::Flowers | Kind::Mushrooms) { 0.3 * r } else { 0.7 * r };
        if d < reach {
            return false;
        }
        if tree || matches!(o.kind, Kind::Bush | Kind::Thicket | Kind::Brambles) {
            let p = [gsx as f64 + o.x as f64, gsy as f64 + o.y as f64];
            let g = GLADE + 0.3 * r;
            if trails.glades.iter().any(|q| (q[0] - p[0]) * (q[0] - p[0]) + (q[1] - p[1]) * (q[1] - p[1]) < g * g) {
                return false;
            }
        }
        true
    });
}

/// Windthrow in the forests: 2-5 logs blown down the same way (the fall's direction a slow field over the
/// world, each log within about 20 degrees of it), side by side in a short line, some with their root plates
/// (stumps) at the butt; the trees where they stood thinned to a gap. Logs keep off trails, roads, water,
/// buildings, settlements and fields, beaches and steep ground.
pub(super) fn deadfall(c: &mut Chunk, biome: &[Biome], slope: &[f64], trails: &Trails, seed: u64, gsx: i64, gsy: i64) {
    let dseed = hash2(seed, 0xdead, 67);
    let fall_seed = hash2(seed, 0xfa11, 67);
    let m = 10.0;
    let (lx0, ly0) = (crate::core::floor((gsx as f64 - m) / DF_CELL) as i64, crate::core::floor((gsy as f64 - m) / DF_CELL) as i64);
    let (lx1, ly1) = (crate::core::floor(((gsx + SQ as i64) as f64 + m) / DF_CELL) as i64, crate::core::floor(((gsy + SQ as i64) as f64 + m) / DF_CELL) as i64);
    for ly in ly0..=ly1 {
        for lx in lx0..=lx1 {
            let mut rng = Pcg32::new(hash2(dseed, lx, ly), 5);
            if rng.next_f64() >= DF_CHANCE {
                continue;
            }
            let cx = (lx as f64 + 0.15 + 0.7 * rng.next_f64()) * DF_CELL;
            let cy = (ly as f64 + 0.15 + 0.7 * rng.next_f64()) * DF_CELL;
            let ang = fbm(fall_seed, cx / 90.0, cy / 90.0, 2, 2.0, 0.5) * 2.5 * std::f64::consts::PI;
            let (fa, fb) = (libm::cos(ang), libm::sin(ang));
            let n = 2 + rng.below(4) as usize;
            let gap = 1.4 * n as f64 + 1.5;
            // The logs (global squares, rotation, scale, a root plate or not).
            let mut logs: Vec<([f64; 2], f64, f64, bool)> = Vec::with_capacity(n);
            for i in 0..n {
                let across = (i as f64 - 0.5 * (n - 1) as f64) * 2.1 + (rng.next_f64() - 0.5) * 0.6;
                let along = (rng.next_f64() - 0.5) * 1.8;
                let p = [cx - fb * across + fa * along, cy + fa * across + fb * along];
                let a = ang + (rng.next_f64() - 0.5) * 0.7;
                let scale = 0.85 + 0.35 * rng.next_f64();
                logs.push((p, a, scale, rng.next_f64() < 0.5));
            }
            if cx < gsx as f64 - gap - 8.0 || cy < gsy as f64 - gap - 8.0 || cx > (gsx + SQ as i64) as f64 + gap + 8.0 || cy > (gsy + SQ as i64) as f64 + gap + 8.0 {
                continue;
            }
            // The gap: the forest's trees and undergrowth where they fell (an ellipse along the line),
            // thinned to a tree in four.
            let gh = hash2(dseed ^ 0x9a9, lx, ly);
            c.objects.retain(|o| {
                let (dx, dy) = (gsx as f64 + o.x as f64 - cx, gsy as f64 + o.y as f64 - cy);
                let (u, v) = (dx * fa + dy * fb, -dx * fb + dy * fa);
                if (u / 3.2) * (u / 3.2) + (v / gap) * (v / gap) >= 1.0 || info(o.kind as u16).height_ft < 5.0 {
                    return true;
                }
                let k = crate::core::floor(o.y as f64) as usize * SQ + crate::core::floor(o.x as f64) as usize;
                !biome.get(k).is_some_and(|&b| forest(b)) || hash2(gh, o.x.to_bits() as i64, o.y.to_bits() as i64) % 4 == 0
            });
            for (p, a, scale, plate) in logs {
                let butt = [p[0] + libm::cos(a + std::f64::consts::PI) * 1.3 * scale, p[1] + libm::sin(a + std::f64::consts::PI) * 1.3 * scale];
                // (The log's sprite lies along its rotation, butt at its +x end: it fell toward `a`.)
                let rot = a + std::f64::consts::PI;
                for (q, kind, s) in [(p, Kind::FallenLog, scale), (butt, Kind::Stump, 0.9 + 0.3 * scale - 0.2)] {
                    if kind == Kind::Stump && !plate {
                        continue;
                    }
                    let (x, y) = (q[0] - gsx as f64, q[1] - gsy as f64);
                    if x < 0.0 || y < 0.0 || x >= SQ as f64 || y >= SQ as f64 {
                        continue;
                    }
                    let (ix, iy) = (crate::core::floor(x) as usize, crate::core::floor(y) as usize);
                    let r = info(kind as u16).radius as f64 * s;
                    let ri = crate::core::ceil(r) as i64;
                    let ok = (-ri..=ri).all(|dy| {
                        (-ri..=ri).all(|dx| {
                            let (xx, yy) = (ix as i64 + dx, iy as i64 + dy);
                            if xx < 0 || yy < 0 || xx >= SQ as i64 || yy >= SQ as i64 {
                                return true;
                            }
                            let q = yy as usize * SQ + xx as usize;
                            forest(biome[q]) && placeable(c, q) && c.urban[q] == 0 && clear_of_roads(c, q) && !matches!(c.surface[q], Surface::Sand | Surface::Lava) && slope[q] <= 0.8
                        })
                    }) && (trails.dist[(iy + 1) * HS + ix + 1] as f64) >= CLEAR + 0.7 * r;
                    if !ok {
                        continue;
                    }
                    // (Off what lies there already: low cover and rocks under the log.)
                    let (fx, fy) = (x as f32, y as f32);
                    let rr = (r * 0.8) as f32;
                    c.objects.retain(|o| {
                        let inf = info(o.kind as u16);
                        inf.height_ft >= 15.0 || (o.x - fx) * (o.x - fx) + (o.y - fy) * (o.y - fy) >= rr * rr
                    });
                    let h = hash3(dseed, (q[0] * 64.0) as i64, (q[1] * 64.0) as i64, kind as u16 as i64);
                    c.objects.push(Object { kind, variant: (h >> 40) as u8 & 7, x: fx, y: fy, rot: rot as f32, scale: s as f32, sprite: 0, turned: false });
                }
            }
        }
    }
}
