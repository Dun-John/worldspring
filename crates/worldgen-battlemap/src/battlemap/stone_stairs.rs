//! Castles' built stone stairs (`town::stonestair`) on the battlemap: their squares set to the treads' line, their low
//! walls' rules, their parts as shapes.

use super::*;
use crate::town::stonestair::StoneStair;

/// A halo square's place on a stair: on a flight, on a landing, under a wall (its middle; 0 elsewhere).
pub(super) const TREADS: u8 = 1;
pub(super) const LANDING: u8 = 2;
pub(super) const WALL: u8 = 3;

/// The halo as it stands, what a stair changes of it, and the ground before (`plain`: a square's, unshaped).
pub(super) struct Halo<'a> {
    pub(super) hh: &'a mut [f32],
    pub(super) lift: &'a mut [f32],
    pub(super) urb_h: &'a mut [u8],
    pub(super) bld_h: &'a [u16],
    /// Shaped by hand (empty: nothing here is).
    pub(super) moved: &'a [bool],
}

/// What the chunk keeps of the stairs near it: per halo square its place on one (empty: none), and their walls' middle
/// lines (world ft).
#[derive(Default)]
pub(super) struct Stairs {
    pub(super) at: Vec<u8>,
    walls: Vec<([f64; 2], [f64; 2])>,
    /// Those near enough that a crown in the chunk may reach over them: their lines, and half their widths.
    near: Vec<(Vec<[f64; 2]>, f64)>,
}

/// Lays stair `st`: the squares whose middles are on it stand at the treads' line, whatever the ground does (which is
/// drawn as it lies: `lift`), and its parts that reach the chunk are shapes.
pub(super) fn lay(
    st: &StoneStair,
    h: Halo,
    out: &mut Stairs,
    shapes: &mut Vec<VectorShape>,
    plain: impl Fn(usize, usize) -> f32,
    center: impl Fn(usize, usize) -> [f64; 2],
    range: impl Fn((f64, f64, f64, f64)) -> (usize, usize, f64, f64),
    overlaps: impl Fn((f64, f64, f64, f64)) -> bool,
    owns: impl Fn([f64; 2]) -> bool,
    local: impl Fn(&[f64; 2]) -> [f32; 2],
) {
    use crate::town::geom;
    let r = st.reach();
    let bound = |line: &[[f64; 2]]| {
        let b = geom::grow(geom::bbox(line), 1.5 * r);
        (b[0], b[1], b[2], b[3])
    };
    let all = bound(&st.line);
    if !overlaps(all) {
        return;
    }
    let (i0, j0, i1, j1) = range(all);
    if i1 >= 0.0 && j1 >= 0.0 {
        out.at.resize(HS * HS, 0);
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let k = j * HS + i;
                let Some((s, aside)) = st.on(center(i, j)) else { continue };
                if h.bld_h[k] != 0 || matches!(h.urb_h[k], URBAN_WALL | URBAN_TOWER | URBAN_TOWER_FLOOR) {
                    continue;
                }
                if st.is_hewn() {
                    (h.urb_h[k], out.at[k]) = (URBAN_STREET, TREADS);
                    continue;
                }
                let by_hand = if h.moved.get(k) == Some(&true) { h.hh[k] - plain(i, j) } else { 0.0 };
                let z = st.z(s) as f32 + by_hand;
                h.lift[k] = z - h.hh[k];
                h.hh[k] = z;
                h.urb_h[k] = URBAN_STREET;
                out.at[k] = if aside >= st.half() {
                    WALL
                } else if st.parts[st.part(s)].treads > 0 {
                    TREADS
                } else {
                    LANDING
                };
            }
        }
    }
    let last = st.parts.len() - 1;
    for (k, q) in st.parts.iter().enumerate() {
        let mut line = st.stretch(q.s[0], q.s[1]);
        if !overlaps(bound(&line)) {
            continue;
        }
        for w in st.walls(q.s[0], q.s[1]).into_iter().filter(|_| !st.is_hewn()) {
            out.walls.extend(w.windows(2).map(|s| (s[0], s[1])));
        }
        let sq = |ft: f64| (ft / SQUARE_FT) as f32;
        let ends = (k == 0) as u8 + 2 * (k == last) as u8 + 4 * st.worn as u8;
        // (A flight that dips on the way up is drawn from its own bottom.)
        let mut drop = q.drop;
        if q.treads > 0 && q.down() {
            line.reverse();
            drop = [[drop[1][1], drop[1][0]], [drop[0][1], drop[0][0]]];
        }
        let mut pts = vec![[q.treads as f32, ends as f32], [sq(st.wall), owns(geom::lerp(line[0], line[line.len() - 1], 0.5)) as u8 as f32], drop[0].map(|d| sq(d as f64)), drop[1].map(|d| sq(d as f64))];
        pts.extend(line.iter().map(&local));
        shapes.push(VectorShape { kind: ShapeKind::StoneStair, size: sq(st.width), pts });
    }
}

impl Stairs {
    pub(super) fn of(&self, h: usize) -> u8 {
        self.at.get(h).copied().unwrap_or(0)
    }

    /// Each square of the chunk a wall runs over, but the treads' and landings' own.
    pub(super) fn each_wall(&self, ox: f64, oy: f64, f: &mut dyn FnMut(usize)) {
        for &(a, b) in &self.walls {
            let n = crate::core::ceil(crate::town::geom::dist(a, b) / 1.25).max(1.0) as usize;
            for j in 0..=n {
                let p = crate::town::geom::lerp(a, b, j as f64 / n as f64);
                let (x, y) = (crate::core::floor((p[0] - ox) / SQUARE_FT), crate::core::floor((p[1] - oy) / SQUARE_FT));
                if x >= 0.0 && y >= 0.0 && x < SQ as f64 && y < SQ as f64 && !matches!(self.of((y as usize + 1) * HS + x as usize + 1), TREADS | LANDING) {
                    f(y as usize * SQ + x as usize);
                }
            }
        }
    }

    pub(super) fn any_near(&self) -> bool {
        !self.near.is_empty()
    }

    pub(super) fn near(&mut self, st: &StoneStair) {
        self.near.push((st.line.clone(), st.reach()));
    }

    /// Whether something `r` ft about `p` reaches over a stair.
    pub(super) fn over(&self, p: [f64; 2], r: f64) -> bool {
        self.near.iter().any(|(line, reach)| line.windows(2).any(|s| crate::town::geom::seg_dist(p, s[0], s[1]) < reach + r))
    }

    /// Whether anything of a stair is near the chunk.
    pub(super) fn any(&self) -> bool {
        !self.walls.is_empty()
    }
}
