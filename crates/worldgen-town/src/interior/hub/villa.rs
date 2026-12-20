//! Noble estates as Victorian houses, by zones on the box of their footprint's squares
//! (`civic::frames`), from the street front (s, the frame's depth from it) and across it (t):
//! - the ground floor: the entrance hall from the front door back through the house (2 squares
//!   across, 3 from a front of 13, a staircase hall from a front of 20), down its middle where the
//!   front is 10 squares or more (rooms either side), else along one side wall; the main stair in it
//!   at its far end, rising along it (down a staircase hall's middle). Either side of it the
//!   reception rooms, cut along it (across it, two, where a side is shallow): at the front the
//!   drawing room and the dining room, behind them the morning room and the library (a study in a
//!   small house); a big house (`BIG` squares or more) a billiard room and a conservatory at the
//!   back; a wide side more (a music room, a smoking room, a parlor). Behind them across the back
//!   the service range (the servants' side, deep enough for rooms of 2.5:1 at most): a back passage
//!   on from the hall to the back wall, two rooms at most either side of it (the second through the
//!   first): the kitchen with its scullery off it on the dining room's side, the larder, and in a big
//!   house the servants' hall and the butler's pantry. No great hall, no dais: the family's rooms
//!   are rooms;
//! - the floors above: a corridor over the stair the depth of the house, rooms either side of it
//!   (cut along it where a side is 6 deep or less, else parted, `partition`), tidied and varied
//!   (`kit`): on the first floor the master bedroom with its dressing room off it, a bathroom, the
//!   bedrooms; on the top floor the nursery, a box room and the servants' bedrooms (in a house of
//!   two storeys these share the first floor, the servants over the service range);
//! - the cellar as every house's (the wine cellar and stores).

use super::civic::{bbox, frames};
use super::kit::Lay;
use super::{Frame, Kind, Kinds, Laid, Piece, Plan};
use crate::core::rng::Pcg32;
use crate::interior::Shell;
use crate::town::{self, geom::P};

/// The least ground-floor squares a noble estate is laid out by zones with (else as other houses
/// are), and the least share of its box its squares fill.
pub const LEAST: usize = 40;
pub const FILL: f64 = 0.8;
/// A house of this many squares or more is a villa (a billiard room, a conservatory, the servants'
/// hall and the butler's pantry); less, a townhouse.
pub const BIG: usize = 130;
/// The narrowest and widest, the shallowest and deepest box a house is laid out on (squares).
const NARROWEST: usize = 6;
const WIDEST: usize = 24;
const SHALLOWEST: usize = 7;
const DEEPEST: usize = 26;

/// A house's zones in its frame.
#[derive(Clone, Copy, Debug)]
pub(super) struct Zones {
    /// The entrance hall's columns (t0..t1), rows 0..`front`.
    pub(super) hall: (usize, usize),
    /// The rows the reception rooms and the hall take from the front; the service range the rest.
    pub(super) front: usize,
    /// The back passage's column through the service range.
    pub(super) passage: usize,
    /// The stair's first square (s, t; the second at s + 1): the column the floors above's corridor
    /// runs down.
    pub(super) stairs: (usize, usize),
}

impl Zones {
    /// The reception rooms' sides beside the hall (t0..t1 each; none under 2 across).
    fn sides(&self, w: usize) -> Vec<(usize, usize)> {
        [(0, self.hall.0), (self.hall.1, w)].into_iter().filter(|s| s.1 >= s.0 + 2).collect()
    }
}

/// Whether a noble estate is laid out by zones (and as which): `LEAST` squares or more filling
/// `FILL` of their box, on a frame its zones fit with its front door onto open ground.
pub(super) fn kind(b: &town::Building, sh: &Shell) -> Option<Kind> {
    if !b.parts.is_empty() || b.keep.is_some() || sh.nx == 0 {
        return None;
    }
    let (x0, x1, y0, y1, m) = bbox(&sh.inside, sh.nx)?;
    if m < LEAST || (m as f64) < FILL * ((x1 - x0 + 1) * (y1 - y0 + 1)) as f64 {
        return None;
    }
    let ground = |i: isize, j: isize| sh.ext_free(i, j);
    let fits = frames(sh).iter().any(|f| [false, true].iter().any(|&flip| fit(sh, f, flip).is_some_and(|z| door_out(sh, f, &z, &ground))));
    fits.then_some(if m >= BIG { Kind::Villa } else { Kind::Townhouse })
}

fn inside(sh: &Shell, (i, j): (isize, isize)) -> bool {
    i >= 0 && j >= 0 && (i as usize) < sh.nx && (j as usize) < sh.ny && sh.inside[j as usize * sh.nx + i as usize]
}

fn whole(sh: &Shell, (i, j): (isize, isize)) -> bool {
    i >= 0 && j >= 0 && (i as usize) < sh.nx && (j as usize) < sh.ny && sh.whole[j as usize * sh.nx + i as usize]
}

/// The hall's front squares (t) that open onto open ground, those clear of the stair's column first.
fn door_ts(sh: &Shell, f: &Frame, z: &Zones, ground: &dyn Fn(isize, isize) -> bool) -> Vec<isize> {
    let mut ts: Vec<isize> = (z.hall.0 as isize..z.hall.1 as isize).collect();
    ts.sort_by_key(|&t| (t == z.stairs.1 as isize, t));
    ts.into_iter().filter(|&t| inside(sh, f.grid(0, t)) && ground(f.grid(-1, t).0, f.grid(-1, t).1)).collect()
}

fn door_out(sh: &Shell, f: &Frame, z: &Zones, ground: &dyn Fn(isize, isize) -> bool) -> bool {
    !door_ts(sh, f, z, ground).is_empty()
}

/// The zones for a frame `l` deep from the street and `w` across (`flip`: the hall, the stair and
/// the passage toward the high t side): the service range 2 rows deep (3 to 5 from a depth of 10,
/// about 0.3 of it), the reception rooms 4 rows or more in front of it; the hall down the middle
/// from a front of 10 (else along a side wall), the stair against the hall's side at its far end
/// (the outer wall's side for a side hall), the back passage on down the hall's other column. None
/// where they don't fit.
fn zones(l: usize, w: usize, flip: bool) -> Option<Zones> {
    if !(NARROWEST..=WIDEST).contains(&w) || !(SHALLOWEST..=DEEPEST).contains(&l) {
        return None;
    }
    // (Deep enough too for the rooms either side of the back passage, 2 to a side, at 2.5:1 at most.)
    let back = (if l >= 10 { ((3 * l) / 10).clamp(3, 5) } else { 2 }).max(((w - 1) / 2).div_ceil(5)).min(l.saturating_sub(4)).max(2);
    let front = l - back;
    if front < 4 {
        return None;
    }
    // (A front of 20 or more: the hall wider, a staircase hall, so the rooms either side are 8 across
    // at most.)
    let hw = if w >= 20 { w - 16 } else if w >= 13 { 3 } else { 2 };
    let h0 = if w >= 10 { (w - hw) / 2 + usize::from(flip && (w - hw) % 2 == 1) } else if flip { w - hw } else { 0 };
    let hall = (h0, h0 + hw);
    // (A side hall's stair by its outer wall, the passage by the rooms; a middle hall's stair on the
    // flip's side.)
    // (A staircase hall's stair down its middle, the floors above's corridor halving the house.)
    let ts = if w < 10 {
        if flip { w - 1 } else { 0 }
    } else if hw > 3 {
        hall.0 + (hw - 1 + usize::from(flip)) / 2
    } else if flip {
        hall.1 - 1
    } else {
        hall.0
    };
    // (The back passage down a column of the hall that leaves each side of it no room or 2 squares
    // across at least, off the stair's column where it can.)
    let ok = |c: usize| [c, w - c - 1].iter().all(|&x| x == 0 || x >= 2);
    let mut cols: Vec<usize> = (hall.0..hall.1).collect();
    cols.sort_by_key(|&c| (c == ts, c.abs_diff(hall.0 + hw / 2)));
    let passage = cols.into_iter().find(|&c| ok(c))?;
    Some(Zones { hall, front, passage, stairs: (front - 2, ts) })
}

/// The zones on frame `f` where they fit its footprint: the hall's squares all inside, the stair on
/// whole squares, every row of the service range 80% the footprint's.
fn fit(sh: &Shell, f: &Frame, flip: bool) -> Option<Zones> {
    let z = zones(f.len, f.wid, flip)?;
    let at = |s: usize, t: usize| inside(sh, f.grid(s as isize, t as isize));
    let hall = (0..z.front).all(|s| (z.hall.0..z.hall.1).all(|t| at(s, t)));
    let (s, t) = z.stairs;
    let stair = whole(sh, f.grid(s as isize, t as isize)) && whole(sh, f.grid(s as isize + 1, t as isize));
    let rows = (z.front..f.len).all(|s| 5 * (0..f.wid).filter(|&t| at(s, t)).count() >= 4 * f.wid);
    let passage = (z.front..f.len).all(|s| at(s, z.passage));
    (hall && stair && rows && passage).then_some(z)
}

/// A house's plan: on the frame that fits (`fit`) with its front nearest a street and its front
/// door onto open ground; its zones, its stair. None where no frame fits.
pub(super) fn plan(sh: &Shell, kind: Kind, floors: i8, seed: u64, near: &dyn Fn(P) -> f64, ground: &dyn Fn(isize, isize) -> bool) -> Option<Plan> {
    let (nx, ny) = (sh.nx, sh.ny);
    let pt = |f: &Frame, s: f64, t: f64| {
        let (i, j) = f.grid(0, 0);
        let c = [i as f64 + 0.5 - 0.5 * (f.ds.0 + f.dt.0) as f64, j as f64 + 0.5 - 0.5 * (f.ds.1 + f.dt.1) as f64];
        [c[0] + f.ds.0 as f64 * s + f.dt.0 as f64 * t, c[1] + f.ds.1 as f64 * s + f.dt.1 as f64 * t]
    };
    let (_, f, z) = frames(sh)
        .into_iter()
        .enumerate()
        .flat_map(|(k, f)| {
            // (The hall's side the seed picks first, else the other.)
            let first = ((seed >> 9) ^ k as u64) & 1 == 1;
            [first, !first].into_iter().enumerate().filter_map(move |(n, flip)| {
                let z = fit(sh, &f, flip)?;
                let door = door_out(sh, &f, &z, ground);
                let d = near(pt(&f, 0.0, 0.5 * f.wid as f64));
                Some(((!door, d >= 80.0, crate::core::round(d) as i64, (k as u64 & 1) ^ ((seed >> 7) & 1), k, n), f, z))
            })
        })
        .min_by_key(|x| x.0)?;
    let (s, t) = (z.stairs.0 as isize, z.stairs.1 as isize);
    let (a, e) = (f.grid(s, t), f.grid(s + 1, t));
    let stairs = [a.0.min(e.0) as usize, a.1.min(e.1) as usize, a.0.abs_diff(e.0) + 1, a.1.abs_diff(e.1) + 1];
    let piece = sh.inside.iter().map(|&i| if i { Piece::Body } else { Piece::Out }).collect();
    let mut p = Plan::bare(kind, nx, ny, f, piece, stairs, floors, seed);
    p.vil = Some(z);
    Some(p)
}

impl Plan {
    /// A house's floor `z`: the ground floor (`villa_ground`), the floors above (`villa_upper`); its
    /// cellar as every house's.
    pub(super) fn villa_level(&mut self, z: i8, lay: Lay, mut rng: Pcg32) -> Option<Laid> {
        let zn = self.vil?;
        match z {
            0 => Some(self.villa_ground(lay, &zn)),
            1.. => Some(self.villa_upper(lay, &zn, z, &mut rng)),
            _ => None,
        }
    }

    /// The ground floor: the entrance hall, the reception rooms either side of it, the service range
    /// across the back off the back passage (`Zones`).
    fn villa_ground(&mut self, mut lay: Lay, zn: &Zones) -> Laid {
        let (l, w, d) = (self.f.len, self.f.wid, zn.front);
        let big = self.kind == Kind::Villa;
        let hall = self.put_box(&mut lay, "entrance hall", 0, d, zn.hall.0, zn.hall.1);
        // The reception rooms, the best at the front: one side the drawing room and the morning room
        // (a conservatory behind in a villa), the other the dining room and the library (a study in a
        // townhouse; a billiard room behind in a villa). A side hall's rooms all down its one side.
        let sides = zn.sides(w);
        let (first, second): (Kinds, Kinds) = if big {
            (vec![("drawing room", 1.7), ("morning room", 1.0), ("conservatory", 1.1)], vec![("dining room", 1.5), ("library", 1.2), ("billiard room", 1.4)])
        } else {
            (vec![("drawing room", 1.6), ("morning room", 1.0)], vec![("dining room", 1.4), ("study", 0.9)])
        };
        // (A big side more rooms behind, none over about 45 squares: a music room and a sitting room on
        // the drawing room's side, a smoking room and a study on the dining room's.)
        let more = |k: &mut Kinds, pool: &[(&'static str, f64)], area: usize| {
            for &x in pool {
                if area.div_ceil(45) <= k.len() {
                    break;
                }
                k.push(x);
            }
        };
        let mut reception = Vec::new();
        match sides[..] {
            [(t0, t1)] => {
                let mut k = vec![first[0], second[0], first[1], second[1]];
                if big {
                    k.push(first[2]);
                }
                more(&mut k, &[("music room", 1.1), ("smoking room", 1.0), ("sitting room", 1.0)], d * (t1 - t0));
                reception.extend(self.reception_side(&mut lay, d, t0, t1, zn.hall.0, &k));
            }
            [(a0, a1), (b0, b1)] => {
                // (The drawing room on the wider side.)
                let ((a0, a1), (b0, b1)) = if a1 - a0 >= b1 - b0 { ((a0, a1), (b0, b1)) } else { ((b0, b1), (a0, a1)) };
                let (mut fa, mut fb) = (first.clone(), second.clone());
                more(&mut fa, &[("music room", 1.1), ("sitting room", 1.0), ("parlor", 1.0)], d * (a1 - a0));
                more(&mut fb, &[("smoking room", 1.0), ("study", 0.9), ("parlor", 1.0)], d * (b1 - b0));
                reception.extend(self.reception_side(&mut lay, d, a0, a1, zn.hall.0, &fa));
                reception.extend(self.reception_side(&mut lay, d, b0, b1, zn.hall.0, &fb));
            }
            _ => {}
        }
        // (An odd outline can leave a box all or most outside the house: the drawing room and the
        // dining room, where under 9 squares, change names with the biggest of the lesser rooms.)
        const LESSER: [&str; 9] = ["parlor", "sitting room", "smoking room", "music room", "billiard room", "conservatory", "study", "library", "morning room"];
        for want in ["drawing room", "dining room"] {
            let have = reception.iter().copied().filter(|&r| lay.rooms[r as usize].kind == want).max_by_key(|&r| (lay.count(r), -r));
            let n = have.map_or(0, |r| lay.count(r));
            if n >= 9 {
                continue;
            }
            let Some(&r) = reception.iter().filter(|&&r| LESSER.contains(&lay.rooms[r as usize].kind)).max_by_key(|&&r| (lay.count(r), -r)) else { continue };
            if lay.count(r) >= 6 && lay.count(r) > n {
                if let Some(h) = have {
                    lay.rooms[h as usize].kind = lay.rooms[r as usize].kind;
                }
                lay.rooms[r as usize].kind = want;
            }
        }
        // The service range: the back passage on from the hall, a room or two either side of it (the
        // first by the passage, the second off it); the kitchen on the dining room's side where the
        // house has two (the food comes the shortest way), else the kitchen and the scullery.
        let pc = zn.passage;
        let passage = self.put_box(&mut lay, "corridor", d, l, pc, pc + 1);
        let svc: Vec<(usize, usize)> = [(0, pc), (pc + 1, w)].into_iter().filter(|s| s.1 > s.0).collect();
        let cook: Kinds = vec![("kitchen", 2.0), ("scullery", 0.9)];
        let keep: Kinds = if big { vec![("servants' hall", 1.6), ("butler's pantry", 0.9)] } else { vec![("larder", 1.0), ("storeroom", 0.8)] };
        let mut service = Vec::new();
        // (Kinds by the passage first: a side below it runs from its far wall, so reversed.)
        let side = |this: &Self, lay: &mut Lay, t0: usize, t1: usize, kinds: &Kinds, fill: &'static str| -> Vec<i16> {
            let n = if t1 - t0 >= 5 { 2 } else { 1 };
            let mut k: Kinds = kinds.iter().copied().take(n).collect();
            // (Even shares where the bigger would run past 2.5 times the range's depth.)
            if n == 2 && 20 * (t1 - t0) > 29 * ((5 * (l - d)) / 2) {
                k.iter_mut().for_each(|x| x.1 = 1.0);
            }
            // (The first, by the passage, the bigger where they would share alike.)
            if n == 2 {
                k[0].1 += 0.05;
            }
            if n == 1 {
                return this.run_dir(lay, d, l, t0, t1, &k, fill, Some(true));
            }
            // (Two and no more, the second through the first: a third would be two rooms from the
            // passage. The first, by the passage, at the side's end next to it.)
            let len = t1 - t0;
            let a = (crate::core::floor(len as f64 * k[0].1 / (k[0].1 + k[1].1) + 0.5) as usize).clamp(2, len - 2);
            let (r0, r1) = (lay.room(k[0].0), lay.room(k[1].0));
            if t1 <= pc {
                this.fill(lay, d, l, t1 - a, t1, r0);
                this.fill(lay, d, l, t0, t1 - a, r1);
                vec![r1, r0]
            } else {
                this.fill(lay, d, l, t0, t0 + a, r0);
                this.fill(lay, d, l, t0 + a, t1, r1);
                vec![r0, r1]
            }
        };
        let dining_low = lay.rooms.iter().enumerate().any(|(r, room)| room.kind == "dining room" && self.span_cols(&lay, r as i16).is_some_and(|c| c < pc));
        match svc[..] {
            // (One side: a villa's kitchen and its servants' hall beyond it, else the kitchen and its
            // scullery.)
            [(t0, t1)] if big => service.extend(side(self, &mut lay, t0, t1, &vec![("kitchen", 2.0), ("servants' hall", 1.4)], "scullery")),
            [(t0, t1)] => service.extend(side(self, &mut lay, t0, t1, &cook, "scullery")),
            [(a0, a1), (b0, b1)] => {
                // (The dining room's side unless it is under 4 across.)
                let low = if dining_low { a1 - a0 >= 4 || b1 - b0 < 4 } else { b1 - b0 < 4 && a1 - a0 >= 4 };
                let ((a0, a1), (b0, b1)) = if low { ((a0, a1), (b0, b1)) } else { ((b0, b1), (a0, a1)) };
                service.extend(side(self, &mut lay, a0, a1, &cook, "scullery"));
                service.extend(side(self, &mut lay, b0, b1, &keep, "storeroom"));
            }
            _ => {}
        }
        let of = |lay: &Lay, kind: &str| lay.rooms.iter().position(|r| r.kind == kind).map(|r| r as i16);
        if let (Some(sc), Some(k)) = (of(&lay, "scullery"), of(&lay, "kitchen")) {
            self.open_onto(&mut lay, &[sc], k, false);
        }
        if let (Some(bp), Some(dr)) = (of(&lay, "butler's pantry"), of(&lay, "dining room")) {
            self.open_onto(&mut lay, &[bp], dr, false);
        }
        // (The conservatory and the billiard room open off the room before them as well as the hall:
        // the morning room's garden door, the library's.)
        for (a, b) in [("conservatory", "morning room"), ("billiard room", "library")] {
            if let (Some(x), Some(y)) = (of(&lay, a), of(&lay, b)) {
                self.open_onto(&mut lay, &[x], y, false);
            }
        }
        self.open_onto(&mut lay, &reception, hall, true);
        self.open_onto(&mut lay, &service, passage, true);
        // (The front door into the hall at the front, clear of the stair's column first.)
        let mut first_t: Vec<isize> = (zn.hall.0 as isize..zn.hall.1 as isize).collect();
        first_t.sort_by_key(|&t| (t == zn.stairs.1 as isize, t));
        self.front_door(&mut lay, hall, &first_t, zn.hall.0 as isize..zn.hall.1 as isize);
        // (Squares a slanted wall left no zone's: a room of their own where they make one, else the
        // room beside them's; rooms it left under 4 squares the room beside them's.)
        let mut free = Vec::new();
        self.leftovers(&mut lay, &mut free);
        self.absorb(&mut lay, &mut free, 4);
        for r in free {
            if lay.count(r) > 0 && lay.rooms[r as usize].kind == "chamber" {
                lay.rooms[r as usize].kind = "storeroom";
            }
        }
        self.links(&mut lay);
        self.near_links(&mut lay);
        Laid { cells: lay.cells, rooms: lay.rooms, hints: lay.hints, public: Some("entrance hall"), name: "Ground floor", roof: false, items: lay.items, towers: Vec::new(), corners: Vec::new(), halls: Vec::new() }
    }

    /// One side of the hall's reception rooms, rows 0..`d`, columns t0..t1: front to back where the side
    /// is deep enough, every room on the hall; else (a shallow house's side, 1.25 times as wide as deep
    /// or more) two across it, the first on the hall, the second off it beyond.
    fn reception_side(&self, lay: &mut Lay, d: usize, t0: usize, t1: usize, hall: usize, kinds: &Kinds) -> Vec<i16> {
        // (Also where front to back would leave one room: too shallow for two.)
        let least_s = (2 * (t1 - t0)).div_ceil(5).max(2);
        if 4 * (t1 - t0) >= 5 * d || (d < 2 * least_s && t1 - t0 >= 4) {
            let mut k: Kinds = kinds.iter().copied().take(2).collect();
            if t1 <= hall {
                k.reverse();
            }
            return self.run_dir(lay, 0, d, t0, t1, &k, "parlor", Some(true));
        }
        self.run_dir(lay, 0, d, t0, t1, kinds, "parlor", Some(false))
    }

    /// The lowest column (t) room `r` holds.
    fn span_cols(&self, lay: &Lay, r: i16) -> Option<usize> {
        (0..self.f.wid).find(|&t| (0..self.f.len).any(|s| self.at(s as isize, t as isize).is_some_and(|k| lay.cells[k] == r)))
    }

    /// A floor above: the corridor over the stair the depth of the house, rooms either side of it of
    /// a few sizes, tidied and varied; the first floor's master bedroom (its dressing room off it), a
    /// bathroom and bedrooms; the top floor's nursery, box room and servants' bedrooms.
    fn villa_upper(&mut self, mut lay: Lay, zn: &Zones, z: i8, rng: &mut Pcg32) -> Laid {
        let (l, w, c) = (self.f.len as isize, self.f.wid as isize, zn.stairs.1 as isize);
        self.put_box(&mut lay, "corridor", 0, l as usize, c as usize, c as usize + 1);
        let boxes: Vec<([isize; 4], usize)> = vec![([0, l, 0, c], 3), ([0, l, c + 1, w], 2)];
        let area: isize = boxes.iter().map(|(b, _)| (b[1] - b[0]).max(0) * (b[3] - b[2]).max(0)).sum::<isize>().max(1);
        let want = (crate::core::round(area as f64 / 12.0) as usize).max(3);
        let sizes = [1.0, 1.6, 0.8, 1.3, 2.0, 0.9];
        let mut free = Vec::new();
        let mut lines = Vec::new();
        for (bx, way) in &boxes {
            let (deep, len) = (bx[3] - bx[2], bx[1] - bx[0]);
            if deep <= 0 || len <= 0 {
                continue;
            }
            if deep <= 6 {
                // (Rooms about 3 squares along the corridor, of a few sizes.)
                let n = (crate::core::round(len as f64 / 3.2) as usize).max(1);
                let k0 = rng.next_u32() as usize % sizes.len();
                let kinds: Kinds = (0..n).map(|k| ("bedroom", sizes[(k0 + k) % sizes.len()])).collect();
                free.extend(self.run(&mut lay, bx[0] as usize, bx[1] as usize, bx[2] as usize, bx[3] as usize, &kinds, "bedroom"));
                continue;
            }
            let share = crate::core::round(want as f64 * (deep * len) as f64 / area as f64) as usize;
            free.extend(self.partition(&mut lay, *bx, *way, share.max(1), &mut lines, rng));
        }
        self.leftovers(&mut lay, &mut free);
        self.absorb(&mut lay, &mut free, 4);
        self.near_ways(&mut lay, &mut free);
        self.tidy(&mut lay, &mut free);
        self.vary(&mut lay, &mut free);
        // (By need, the biggest kinds to the biggest rooms: the family's on the first floor, the
        // nursery and the servants' at the top; a house of two storeys holds both on its first.)
        let (first, top) = (z == 1, z == self.floors - 1);
        let rooms = free.iter().filter(|&&r| lay.count(r) > 0).count();
        let mut kinds: Kinds = Vec::new();
        if first {
            kinds.extend([("master bedroom", 3.0), ("bedroom", 1.6), ("bathroom", 0.7), ("dressing room", 0.65)]);
            if self.kind == Kind::Villa && rooms >= 7 {
                kinds.push(("boudoir", 1.2));
            }
        }
        if top {
            kinds.extend([("nursery", if first { 1.4 } else { 2.2 }), ("servants' bedroom", 0.9)]);
            if !first || rooms >= 7 {
                kinds.push(("box room", 0.5));
            }
        }
        if !first && !top {
            kinds.extend([("bedroom", 1.6), ("sitting room", 1.4), ("bathroom", 0.7)]);
        }
        let fill: &[&str] = if top && !first { &["servants' bedroom", "bedroom"] } else { &["bedroom"] };
        Self::assign(&mut lay, &free, kinds, fill);
        // (The dressing room opens off the master bedroom where they meet.)
        let of = |lay: &Lay, kind: &str| lay.rooms.iter().position(|r| r.kind == kind).map(|r| r as i16);
        if let (Some(dr), Some(mb)) = (of(&lay, "dressing room"), of(&lay, "master bedroom")) {
            self.open_onto(&mut lay, &[dr], mb, false);
        }
        self.links(&mut lay);
        self.near_links(&mut lay);
        let name = match (first, top) {
            (true, _) => "First floor",
            (false, true) => "Attic floor",
            _ => "Second floor",
        };
        Laid { cells: lay.cells, rooms: lay.rooms, hints: lay.hints, public: None, name, roof: false, items: lay.items, towers: Vec::new(), corners: Vec::new(), halls: Vec::new() }
    }
}
