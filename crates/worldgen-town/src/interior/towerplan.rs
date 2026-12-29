//! D and octagon towers' floors (item 104): laid inside the tower's real outline (`wallstyle::tower_outline`,
//! as its ring wall on the battlemap is), not a disc. The grid is set square to the way the tower faces (a D's
//! round front, an octagon's sides), so the shape lies even on it; a square is the tower's where its middle is
//! within 1.5 ft of the outline, as on the battlemap (`wallstyle::raster`). The rest (walls, stairs, the door
//! toward the town or the castle yard, the wall walk each way, the fighting top) is `tower`'s, on these squares.

use super::shell::{inset_by, outline_of};
use crate::town::Layout;
use crate::town::geom::{P, contains, seg_dist};
use crate::town::wallstyle::{TowerShape, tower_outline};

/// A D or octagon tower's grid axis (unit, the way it faces) and outline; `None` for any other shape.
pub(super) fn outline(l: &Layout, at: P, r: f64, gate: bool) -> Option<(P, Vec<P>)> {
    let (shape, dir, poly, _) = tower_outline(l, at, r, gate);
    matches!(shape, TowerShape::D | TowerShape::Octagon).then_some((dir, poly))
}

/// Whether the square with its middle at `p` is the tower's (outline `poly`).
pub(super) fn covers(poly: &[P], p: P) -> bool {
    let n = poly.len();
    contains(poly, p) || (0..n).any(|k| seg_dist(p, poly[k], poly[(k + 1) % n]) <= 1.5)
}

/// A D or octagon tower's outer wall as drawn (`shell::outline_of`), grid units.
pub(super) struct Wall(Vec<P>);

impl Wall {
    pub fn of(poly: &[P], in_tower: &[bool], n: usize, origin: P, u: P, v: P) -> Wall {
        Wall(outline_of(poly, in_tower, n, origin, u, v, false))
    }

    /// The tower's squares at least `t` (squares) inside it (all of them, drawn on its squares).
    pub fn clear(&self, in_tower: &[bool], n: usize, t: f64) -> Vec<bool> {
        let on = |k: usize| {
            let (i, j) = ((k % n) as f64, (k / n) as f64);
            [[i, j], [i + 1.0, j], [i + 1.0, j + 1.0], [i, j + 1.0]].iter().all(|c| inset_by(&self.0, *c) >= t)
        };
        (0..n * n).map(|k| in_tower[k] && (self.0.is_empty() || on(k))).collect()
    }

    /// `Interior::outlines`: the tower's own, then a box round each straight run of its wall walk's
    /// squares (`walk`: which way each square's is, -1 none), reaching a square into the tower it
    /// leaves: the app draws a floor inside these alone, and those that hold none of a level's
    /// squares not on it.
    pub fn outlines(&self, in_tower: &[bool], walk: &[i16], n: usize) -> Vec<Vec<[f32; 2]>> {
        if self.0.is_empty() {
            return Vec::new();
        }
        let mut out = vec![self.0.iter().map(|p| [p[0] as f32, p[1] as f32]).collect()];
        let mut boxed = vec![false; n * n];
        for along in [true, false] {
            let at = |line: usize, t: usize| if along { line * n + t } else { t * n + line };
            for line in 0..n {
                let mut t = 0;
                while t < n {
                    let (a, w) = (t, walk[at(line, t)]);
                    t += 1;
                    if w < 0 {
                        continue;
                    }
                    while t < n && walk[at(line, t)] == w {
                        t += 1;
                    }
                    // (A lone square in the other run it turns out of or into, unless it is in none.)
                    if (a..t).all(|q| boxed[at(line, q)]) || (along && t - a == 1 && [line.wrapping_sub(1), line + 1].iter().any(|&m| m < n && walk[at(m, a)] == w)) {
                        continue;
                    }
                    (a..t).for_each(|q| boxed[at(line, q)] = true);
                    let lo = if a > 0 && in_tower[at(line, a - 1)] { a - 1 } else { a } as f32;
                    let hi = if t < n && in_tower[at(line, t)] { t + 1 } else { t } as f32;
                    let l = line as f32;
                    out.push(if along { vec![[lo, l], [hi, l], [hi, l + 1.0], [lo, l + 1.0]] } else { vec![[l, lo], [l + 1.0, lo], [l + 1.0, hi], [l, hi]] });
                }
            }
        }
        out
    }
}
