//! Outfalls: where a city's sewers empty into the open, each a way in and out. A tunnel leaves the
//! nearest run under a paved street and ends in the bank of a river, a lake, the sea or a castle's
//! moat, wet or dry (through a quay's face where one stands).
//!
//! Worked out a section at a time from the layout and the ground alone (as `drain_grates`), so the
//! battlemap draws the mouth on the bank and the sewer section digs the tunnel to it, each for
//! itself; nothing of it is known to the layout or the world's generation. Tunnels run along the
//! grid, `EDGE` squares or more inside their section, so neighbouring sections never see them.

use super::*;
use crate::lod::plan_ground::Shore;
use crate::lod::rivers::{Piece, pieces};
use crate::town::geom::{contains, dist, seg_dist};

/// How an outfall's mouth is closed (`Outfall::look`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mouth {
    /// An open brick arch.
    Culvert,
    /// An arch behind a hinged iron grate.
    Grate,
    /// The end of a wide pipe.
    Pipe,
}

impl Mouth {
    /// Its name on the surface.
    pub fn name(self) -> &'static str {
        match self {
            Mouth::Culvert => "Sewer culvert",
            Mouth::Grate => "Grated sewer outfall",
            Mouth::Pipe => "Sewer outfall pipe",
        }
    }

}

/// What an outfall empties into.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Into {
    River,
    Shore,
    Moat,
    /// A castle's dry moat.
    Ditch,
}

impl Into {
    /// No water stands or runs where it comes out.
    pub fn dry(self) -> bool {
        self == Into::Ditch
    }

    pub fn name(self) -> &'static str {
        match self {
            Into::River => "river",
            Into::Shore => "shore",
            Into::Moat => "moat",
            Into::Ditch => "dry moat",
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Outfall {
    /// Its mouth on the surface (world ft), at the water's edge, and the way it faces (unit).
    pub at: P,
    pub out: P,
    pub look: Mouth,
    pub into: Into,
    /// Its tunnel by the section's squares: from the run to the last square before the open, along
    /// the grid.
    pub from: [usize; 2],
    pub to: [usize; 2],
}

impl Outfall {
    /// Its style as the battlemap draws it (`VectorShape::size`, 16 times this): 7-9 by its mouth
    /// over water, 10-12 over dry ground.
    pub fn style(&self) -> u8 {
        7 + self.look as u8 + if self.into.dry() { 3 } else { 0 }
    }

    /// The wall of its last square the mouth is in: 0 north, 1 east, 2 south, 3 west.
    pub fn back(&self) -> u8 {
        let (dx, dy) = self.way();
        if dy < 0 { 0 } else if dx > 0 { 1 } else if dy > 0 { 2 } else { 3 }
    }

    /// The way its tunnel runs, along the grid (its mouth's own where the run itself ends at the bank).
    fn way(&self) -> (i64, i64) {
        let d = |k: usize| (self.to[k] as i64 - self.from[k] as i64).signum();
        if self.from != self.to {
            (d(0), d(1))
        } else if fabs(self.out[0]) > fabs(self.out[1]) {
            (if self.out[0] > 0.0 { 1 } else { -1 }, 0)
        } else {
            (0, if self.out[1] > 0.0 { 1 } else { -1 })
        }
    }
}

use crate::core::fabs;

/// A section's squares a side.
const N: usize = (SEWER_SECTION_FT / SQUARE_FT) as usize;
/// Squares an outfall keeps from its section's edge: past what the neighbours look out over.
const EDGE: usize = SEWER_RIM + 2;
/// The longest tunnel out from its run (squares).
const REACH: usize = 24;
/// How far apart two outfalls stand (squares).
const APART: usize = 26;

/// The open water of a section as the battlemap has it: lakes and the sea, rivers' channels, moats;
/// quay fronts are made ground.
struct Open<'a> {
    t0: &'a T0,
    l: &'a Layout,
    /// The ground and the still water as drawn.
    shore: Shore<'a>,
    rivers: Vec<Piece>,
    moats: Vec<&'a town::moat::Moat>,
    quays: Vec<(&'a town::harbour::Quay, [f64; 4])>,
}

fn bbox(pts: &[P]) -> [f64; 4] {
    pts.iter().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |b, p| [b[0].min(p[0]), b[1].min(p[1]), b[2].max(p[0]), b[3].max(p[1])])
}

fn meet(a: [f64; 4], b: [f64; 4]) -> bool {
    a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1]
}

impl<'a> Open<'a> {
    fn new(world: &'a World, t0: &'a T0, l: &'a Layout, r: [f64; 4]) -> Self {
        Open {
            t0,
            l,
            shore: Shore::new(world, t0, r),
            rivers: pieces(&t0.rivers, r, &|w| 0.5 * w + 20.0, 2.5, t0.cell_ft),
            moats: l.moats.iter().filter(|m| meet(m.bbox, r)).collect(),
            quays: town::harbour::quays_kept(world, l).map(|q| (q, bbox(&q.pts))).filter(|q| meet(q.1, r)).collect(),
        }
    }

    fn at(&self, p: P) -> Option<Into> {
        if self.quays.iter().any(|(q, b)| meet([p[0], p[1], p[0], p[1]], *b) && contains(&q.pts, p)) {
            return None;
        }
        for r in &self.rivers {
            for s in r.pts.windows(2) {
                let (a, b) = (s[0].p, s[1].p);
                let h = 0.5 * s[0].w.min(s[1].w);
                if (p[0] < a[0].min(b[0]) - h) || (p[0] > a[0].max(b[0]) + h) || (p[1] < a[1].min(b[1]) - h) || (p[1] > a[1].max(b[1]) + h) {
                    continue;
                }
                if seg_dist(p, a, b) < h {
                    return Some(Into::River);
                }
            }
        }
        if self.shore.wet(p) {
            return Some(Into::Shore);
        }
        // (A dry moat's ditch, in past the bank raised along its rim.)
        let m = self.moats.iter().find(|m| m.spot(p).is_some_and(|s| s.inside() && (m.wet || s.outer >= town::moat::BANK_FT + 1.0)) && !m.bridged(p))?;
        Some(if m.wet { Into::Moat } else { Into::Ditch })
    }

    /// Whether a section can have any at all: its rivers, moats, or standing water on a 40-ft lattice.
    fn any(&self, origin: P) -> bool {
        !self.rivers.is_empty() || !self.moats.is_empty() || (0..=N / 8).any(|j| (0..=N / 8).any(|i| self.t0.sample_water(origin[0] + i as f64 * 40.0, origin[1] + j as f64 * 40.0) > crate::t0::hydro::DRY))
    }

    /// Nothing built stands at a mouth (`p`).
    fn clear(&self, p: P) -> bool {
        let l = self.l;
        let off = |polys: &[Vec<P>], m: f64| {
            polys.iter().all(|d| {
                let b = bbox(d);
                !meet([p[0] - m, p[1] - m, p[0] + m, p[1] + m], b) || (!contains(d, p) && (0..d.len()).all(|k| seg_dist(p, d[k], d[(k + 1) % d.len()]) >= m))
            })
        };
        l.buildings.iter().all(|b| off(std::slice::from_ref(&b.poly), 5.0))
            && off(&l.bridges, 8.0)
            && off(&l.piers, 5.0)
            && l.walls.iter().all(|w| w.windows(2).all(|e| seg_dist(p, e[0], e[1]) >= 9.0))
            && crate::interior::towers(l).iter().all(|&(t, r, _)| dist(p, t) >= r + 6.0)
            && l.moles.iter().all(|m| m.pts.windows(2).all(|e| seg_dist(p, e[0], e[1]) >= m.width))
            && !self.quays.iter().any(|(q, _)| q.timber && (contains(&q.pts, p) || q.pts.windows(2).any(|e| seg_dist(p, e[0], e[1]) < 6.0)))
    }
}

/// The outfalls of the sewer section at `origin` (its corner, world ft): at most two, the shortest
/// tunnels first. Cities only, as their sewers.
pub fn outfalls(world: &World, t0: &T0, l: &Layout, origin: P) -> Vec<Outfall> {
    let mut out: Vec<Outfall> = Vec::new();
    if l.site || l.tier < crate::t0::settle::Tier::City {
        return out;
    }
    let rect = [origin[0], origin[1], origin[0] + SEWER_SECTION_FT, origin[1] + SEWER_SECTION_FT];
    // The squares under the streets' lines, dry ones: where a tunnel can start.
    let mut run = vec![false; N * N];
    let mut starts: Vec<(usize, usize)> = Vec::new();
    for (a, b, _) in street_segments(l) {
        if !meet(bbox(&[a, b]), rect) {
            continue;
        }
        let n = crate::core::ceil(dist(a, b) / SQUARE_FT).max(1.0) as usize;
        for k in 0..=n {
            let p = town::geom::lerp(a, b, k as f64 / n as f64);
            let (i, j) = (crate::core::floor((p[0] - origin[0]) / SQUARE_FT), crate::core::floor((p[1] - origin[1]) / SQUARE_FT));
            if i < 0.0 || j < 0.0 || i >= N as f64 || j >= N as f64 || run[j as usize * N + i as usize] || wet(t0, p) {
                continue;
            }
            run[j as usize * N + i as usize] = true;
            starts.push((i as usize, j as usize));
        }
    }
    if starts.is_empty() {
        return out;
    }
    let open = Open::new(world, t0, l, rect);
    let centre = |i: usize, j: usize| [origin[0] + (i as f64 + 0.5) * SQUARE_FT, origin[1] + (j as f64 + 0.5) * SQUARE_FT];
    let roll = |i: usize, j: usize, salt: u64| crate::core::rng::unit(hash3(l.roof_seed ^ 0x0f7a_11, (rect[0] / SQUARE_FT) as i64 + i as i64, (rect[1] / SQUARE_FT) as i64 + j as i64, salt as i64));
    let inner = |i: i64, j: i64| i >= EDGE as i64 && j >= EDGE as i64 && i < (N - EDGE) as i64 && j < (N - EDGE) as i64;
    let ways: Vec<P> = l.entrances.iter().filter(|e| e.kind == UnderKind::Sewer).map(|e| e.at).collect();
    // Ground shaped by hand by the water isn't known here: no mouth near any.
    let by_hand = |p: P| {
        let e = &world.file.edits;
        let r = [p[0] - 25.0, p[1] - 25.0, p[0] + 25.0, p[1] + 25.0];
        (!e.waters.is_empty() && !crate::waters::near(e, r).is_empty()) || e.wharves.values().any(|w| meet(crate::wharf::bounds(w), r))
    };
    const WAYS: [(i64, i64); 4] = [(0, -1), (1, 0), (0, 1), (-1, 0)];
    let look = |i: usize, j: usize| match roll(i, j, 0x100c) {
        u if u < 0.45 => Mouth::Culvert,
        u if u < 0.8 => Mouth::Grate,
        _ => Mouth::Pipe,
    };
    let far = |out: &[Outfall], to: [usize; 2]| out.iter().all(|o| o.to[0].abs_diff(to[0]).max(o.to[1].abs_diff(to[1])) >= APART);

    if !open.any(origin) {
        return out;
    }
    // (Each square asked once.)
    let known: std::cell::RefCell<Vec<Option<Option<Into>>>> = std::cell::RefCell::new(vec![None; N * N]);
    let water = |i: i64, j: i64| -> Option<Into> {
        if i < 0 || j < 0 || i >= N as i64 || j >= N as i64 {
            return None;
        }
        let k = j as usize * N + i as usize;
        let seen = known.borrow()[k];
        seen.unwrap_or_else(|| {
            let w = open.at(centre(i as usize, j as usize));
            known.borrow_mut()[k] = Some(w);
            w
        })
    };
    // (Length and a little chance, the run's square, the mouth's, the way, what it meets.)
    let mut found: Vec<(f64, [usize; 2], [usize; 2], (i64, i64), Into)> = Vec::new();
    for &(si, sj) in &starts {
        for d in WAYS {
            let across = (d.1, d.0);
            let at = |s: usize| (si as i64 + d.0 * s as i64, sj as i64 + d.1 * s as i64);
            for s in 0..REACH {
                let (i, j) = at(s);
                if !inner(i, j) || water(i, j).is_some() || (s > 0 && run[j as usize * N + i as usize]) {
                    break;
                }
                // The tunnel's three squares end on dry ground, open water past them.
                let side = |s: usize, o: i64| {
                    let (i, j) = at(s);
                    water(i + across.0 * o, j + across.1 * o)
                };
                if side(s + 1, 0).is_none() && side(s + 1, -1).is_none() && side(s + 1, 1).is_none() {
                    continue;
                }
                let into = side(s + 2, 0);
                if let Some(into) = into
                    && side(s, -1).is_none()
                    && side(s, 1).is_none()
                    && [-1, 1].iter().all(|&o| side(s + 3, o).is_some())
                    && side(s + 3, 0).is_some()
                {
                    found.push((s as f64 + 5.0 * roll(i as usize, j as usize, 0x1e57), [si, sj], [i as usize, j as usize], d, into));
                }
                break;
            }
        }
    }
    found.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.2.cmp(&b.2)).then(a.1.cmp(&b.1)));
    for (_, from, to, d, into) in found {
        if out.len() >= 2 {
            break;
        }
        let c = centre(to[0], to[1]);
        if !far(&out, to) || ways.iter().any(|w| dist(*w, c) < 20.0) {
            continue;
        }
        // The water's edge along the way out, to half a foot, and the way the bank faces.
        let dir = [d.0 as f64, d.1 as f64];
        let Some(edge) = (0..36).map(|k| add(c, mul(dir, 0.5 * k as f64))).find(|&p| open.at(p).is_some()) else { continue };
        let mut toward = [0.0, 0.0];
        for v in -4i64..=4 {
            for u in -4i64..=4 {
                if u * u + v * v <= 16 && open.at([edge[0] + 2.5 * u as f64, edge[1] + 2.5 * v as f64]).is_some() {
                    toward = [toward[0] + u as f64, toward[1] + v as f64];
                }
            }
        }
        let len = town::geom::len(toward);
        let out_way = if len > 1.0 { mul(toward, 1.0 / len) } else { dir };
        // (A bank running askew to the tunnel makes no mouth.)
        if town::geom::dot(out_way, dir) < 0.6 || !open.clear(edge) || by_hand(edge) {
            continue;
        }
        out.push(Outfall { at: edge, out: out_way, look: look(to[0], to[1]), into, from, to });
    }
    out
}

/// Every outfall of a layout's sewers with its section's id, section by section.
pub fn all_outfalls(world: &World, t0: &T0, l: &Layout) -> Vec<(String, Outfall)> {
    let mut secs: std::collections::BTreeSet<(i64, i64)> = Default::default();
    let s = SEWER_SECTION_FT;
    for (a, b, _) in street_segments(l) {
        let r = bbox(&[a, b]);
        let sec = |v: f64| crate::core::floor(v / s) as i64;
        for j in sec(r[1])..=sec(r[3]) {
            for i in sec(r[0])..=sec(r[2]) {
                secs.insert((j, i));
            }
        }
    }
    secs.into_iter().flat_map(|(j, i)| outfalls(world, t0, l, [i as f64 * s, j as f64 * s]).into_iter().map(move |o| (format!("w:{}:{i}:{j}", l.index), o))).collect()
}
