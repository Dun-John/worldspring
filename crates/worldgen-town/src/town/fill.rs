//! A block's filling: its lots and buildings, a square, a park or farmland, as its town decided
//! (`Fill`). `build_town` decides each patch's fill (its ward, neighbours, slope, park kind, a
//! temple's close) and calls `fill_block` with the patch's block; a hand-laid town calls it with
//! a block of its own. Nothing here knows patches: a block is a polygon (town-local ft) with the
//! street lines along it (outward normal, offset), the rolls are a function of a stage number,
//! and the square's or park's id comes from its `places::Spot`.

use super::catalog::Ward;
use super::clip::{self, Shape};
use super::country;
use super::geom::*;
use super::{Building, Ground, Layout, PARK_GROUND_FT, Park, ParkGround, ParkKind, Plaza, PlazaKind, Site, Structure, cemetery, places, rect, rotate, squares};
use crate::core::rng::{Pcg32, hash2};
use crate::t0::settle::Tier;

/// What a block is filled with.
pub(super) enum Fill {
    /// A market square of its kind (`square_kind`), with a monument on it by roll.
    Square(PlazaKind),
    /// A town's market square (`square_kind`) built on along some of its sides by roll
    /// (`squares::market_open`): a merchant ward's lots there (the district's sizes and the
    /// stream that cuts them), cut back to face the square; the whole block a square where no
    /// shape leaves it open enough.
    Market { kind: PlazaKind, dp: District, rng: Pcg32 },
    /// Farmland (`farm`): its plots' class, and the stream that cuts them.
    Farm { class: u8, rng: Pcg32 },
    /// A park of its kind: its ways in on the block's sides along `ways` (street lines, as the
    /// block's), its look's key and, a cemetery's, its style.
    Park { kind: ParkKind, ways: Vec<(P, f64)>, key: u64, cemetery: Option<cemetery::Style> },
    /// A ward's lots (`build_block`): the district's sizes and the stream that cuts them; the
    /// outskirts' thinning (the corners kept by, and how far it reaches); `close`, a temple's close
    /// round them (the block is known to fit one). A temple's block with no lots that would do
    /// keeps its temple, alone.
    Lots { ward: Ward, dp: District, rng: Pcg32, thin: Option<(Vec<P>, f64)>, close: bool },
    /// (0.68 cities) A temple ward's lots round a great temple, its front to `toward` (local ft) over a
    /// paved forecourt (`squares::great_plan`), where one fits.
    Great { toward: P, dp: District, rng: Pcg32 },
}

/// What a market square is for, by roll `t`: a market, busy, sparse or for a market day; a
/// city's may be a civic square with no market at all.
pub(super) fn square_kind(t: f64, city: bool) -> PlazaKind {
    let civic = if city { 0.25 } else { 0.0 };
    if t < civic {
        PlazaKind::Civic
    } else if t < civic + 0.4 * (1.0 - civic) {
        PlazaKind::Market
    } else if t < civic + 0.75 * (1.0 - civic) {
        PlazaKind::MarketSparse
    } else {
        PlazaKind::MarketDay
    }
}

impl super::TownPlan {
    /// What its main square (patch `i`) is for: now and then (roll 45) a fish market in a town on
    /// the water, a livestock market in one amid its farms, a city's cloth market or, with a castle
    /// or barracks (most often by it), its parade ground, or its civic square; else by `square_kind` (roll 44). From the plan alone.
    /// (0.68 cities) The far market of two towns always a market, for another trade than the main one (`twins`).
    /// (0.68 cities) A quarry city's pit is a ground of its own.
    pub(super) fn main_kind(&self, i: usize, city: bool) -> PlazaKind {
        if self.quarry == Some(i) {
            return PlazaKind::Quarry;
        }
        if self.twins.market == Some(i) {
            use PlazaKind as K;
            let main = self.plaza.map(|pz| self.main_kind(pz, city));
            let kinds: Vec<K> = [K::FishMarket, K::LivestockMarket, K::ClothMarket, K::Market].into_iter().filter(|&k| Some(k) != main).collect();
            return kinds[((self.roll(i, 45) * kinds.len() as f64) as usize).min(kinds.len() - 1)];
        }
        let ward = |f: i32| if f >= 0 { self.ward.get(f as usize).copied().flatten() } else { None };
        let arms = |w: Option<Ward>| matches!(w, Some(Ward::Castle | Ward::Military));
        let by_arms = city && self.mesh.labels[i].iter().any(|&f| arms(ward(f)));
        let armed = city && self.ward.iter().any(|w| arms(*w));
        let wet = !self.shore.is_empty() || self.ward.iter().any(|w| *w == Some(Ward::Docks));
        let farms = self.ward.iter().filter(|w| **w == Some(Ward::Farm)).count();
        let odds = [(armed, if by_arms { 0.45 } else { 0.12 }, PlazaKind::ParadeGround), (wet, 0.2, PlazaKind::FishMarket), (farms >= 4, 0.2, PlazaKind::LivestockMarket), (city, 0.15, PlazaKind::ClothMarket), (city, 0.2, PlazaKind::Civic)];
        let all: f64 = odds.iter().filter(|o| o.0).map(|o| o.1).sum();
        let (u, mut lo) = (self.roll(i, 45) * all.max(0.8) / 0.8, 0.0);
        for (ok, p, kind) in odds {
            if ok {
                lo += p;
                if u < lo {
                    return kind;
                }
            }
        }
        square_kind(self.roll(i, 44), city)
    }
}

/// A square's monument by roll (stages 40-43), pushed from its middle toward its longest side
/// (watabou's market): none one time in ten.
fn monument(block: &[P], roll: &dyn Fn(i64) -> f64, l: &mut Layout) {
    let mr = roll(40);
    if mr < 0.9 {
        let mb = block.len();
        let e = (0..mb).max_by(|&x, &y| dist(block[x], block[(x + 1) % mb]).total_cmp(&dist(block[y], block[(y + 1) % mb]))).unwrap_or(0);
        let (a, b) = (block[e], block[(e + 1) % mb]);
        let cen = centroid(block);
        let at = lerp(cen, lerp(a, b, 0.5), 0.2 + 0.4 * roll(41));
        let u = mul(sub(b, a), 1.0 / dist(a, b).max(1e-9));
        let size = 13.0 + 13.0 * roll(42);
        let plinth = if mr < 0.6 {
            rect(at, u, size, 13.0 + 13.0 * roll(43))
        } else {
            let o = circle(at, 0.6 * size, 8);
            o.iter().map(|q| add(at, rotate(sub(*q, at), libm::atan2(u[1], u[0])))).collect()
        };
        l.monuments.push(plinth);
    }
}

/// Fill `block` (town-local ft) as `fill` says: `streets`, the street lines along it (a lot needs
/// frontage on one); `roll`, the block's rolls by stage (a patch's `TownPlan::roll`); `spot`, what a
/// square's or park's id is keyed by; farmland's plots go to `plots` (kept or not once the town's
/// fields are all known). The block itself is not recorded in `l.blocks`: its town does that.
#[allow(clippy::too_many_arguments)]
pub(super) fn fill_block(site: &Site, block: &[P], streets: Vec<(P, f64)>, fill: Fill, roll: &dyn Fn(i64) -> f64, spot: places::Spot, l: &mut Layout, plots: &mut Vec<(Vec<P>, u8)>) {
    let (first, alleys) = (l.buildings.len(), l.roads.len());
    lay_fill(site, block, streets, fill, roll, spot, l, plots);
    // (0.68 cities) What a great tree stands on gives way to it.
    super::great_tree::give_way(site, block, first, alleys, l);
    // (Nor does a house stand over a quarry's edge.)
    if let Some(q) = site.quarry {
        let over = |b: &Building| (0..b.poly.len()).any(|k| (0..4).any(|j| q.inside(0, site.world(lerp(b.poly[k], b.poly[(k + 1) % b.poly.len()], j as f64 / 4.0))).0 > -4.0));
        let mut k = 0;
        l.buildings.retain(|b| {
            k += 1;
            k <= first || !over(b)
        });
    }
}

#[allow(clippy::too_many_arguments)]
fn lay_fill(site: &Site, block: &[P], streets: Vec<(P, f64)>, fill: Fill, roll: &dyn Fn(i64) -> f64, spot: places::Spot, l: &mut Layout, plots: &mut Vec<(Vec<P>, u8)>) {
    let first = l.buildings.len();
    // (0.68 cities) Crossed by a terraced town's banks: its houses on each band between them, anything laid out as a
    // whole on the largest.
    let bands = if matches!(fill, Fill::Lots { .. } | Fill::Great { .. } | Fill::Park { .. }) { super::shelved::bands(site, block) } else { None };
    let largest = bands.as_ref().and_then(|v| v.iter().max_by(|a, b| area(&a.pts).abs().total_cmp(&area(&b.pts).abs())));
    let (block, streets) = match (&bands, largest) {
        (Some(_), None) => return,
        (_, Some(b)) => (&b.pts[..], streets.iter().chain(&b.sides).copied().collect()),
        _ => (block, streets),
    };
    match fill {
        Fill::Square(kind) => {
            if kind != PlazaKind::Quarry {
                monument(block, roll, l);
            }
            l.plazas.push(Plaza { pts: block.to_vec(), kind, spot })
        }
        Fill::Market { kind, mut dp, mut rng } => match squares::market_open(block, &streets, l.tier, roll(46), roll(47)) {
            Some((open, built)) => {
                dp.squares = false;
                let alleys = l.roads.len();
                build_block(site, Block::Plain(block), &Front::of(block, &built), Ward::Merchant, &dp, &mut rng, l, None);
                squares::clear_open(block, &open, first, alleys, l);
                squares::landmark(&open, first, l.tier, roll(48), l);
                monument(&open, roll, l);
                l.plazas.push(Plaza { pts: open, kind, spot })
            }
            None => {
                monument(block, roll, l);
                l.plazas.push(Plaza { pts: block.to_vec(), kind, spot })
            }
        },
        Fill::Farm { class, mut rng } => farm(site, block, &mut rng, l, plots, class, true),
        Fill::Park { kind, ways, key, cemetery } => {
            let nb = block.len();
            let fronts = (0..nb).map(|e| ways.iter().any(|&(n, off)| (dot(lerp(block[e], block[(e + 1) % nb], 0.5), n) - off).abs() < 1.0)).collect();
            let mut pk = park(site, block, kind, fronts, key);
            pk.cemetery = cemetery;
            pk.spot = spot;
            l.parks.push(pk);
        }
        Fill::Great { toward, dp, mut rng } => {
            let alleys = l.roads.len();
            build_block(site, Block::Plain(block), &Front::of(block, &streets), Ward::Temple, &dp, &mut rng, l, None);
            let most = if l.tier >= Tier::City { 1.0 } else { 0.75 };
            if let Some((hall, open)) = squares::great_plan(site, block, toward, most) {
                squares::clear_open(block, &open, first, alleys, l);
                squares::raise_great(site, hall, l);
                l.plazas.push(Plaza { pts: open, kind: PlazaKind::Civic, spot });
            }
        }
        Fill::Lots { ward, dp, mut rng, thin, close } => {
            // A temple's close: the block's lots, then the temple and its churchyard in the
            // middle, the houses round them cut back to face them.
            let alleys = l.roads.len();
            if let Some(bands) = bands.as_ref().filter(|_| !close) {
                for b in bands {
                    let streets: Vec<(P, f64)> = streets.iter().filter(|s| largest.is_none_or(|k| !k.sides.contains(s))).chain(&b.sides).copied().collect();
                    build_block(site, Block::Plain(&b.pts), &Front::of(&b.pts, &streets), ward, &dp, &mut rng, l, thin.as_ref().map(|(a, reach)| (a.as_slice(), *reach)));
                }
                return;
            }
            build_block(site, Block::Plain(block), &Front::of(block, &streets), ward, &dp, &mut rng, l, thin.as_ref().map(|(a, reach)| (a.as_slice(), *reach)));
            if close {
                let laid = squares::close(site, block, &streets, roll(65), first, alleys, l);
                debug_assert!(laid, "a close that fits is laid out");
            } else if ward == Ward::Temple && l.buildings.len() == first {
                squares::lone_temple(site, block, roll(65), l);
            }
        }
    }
}

/// Block and lot parameters shared by a district (after watabou's per-district rolls).
pub(super) struct District {
    /// Target lot area (ft²).
    pub(super) min_sq: f64,
    /// 0.2–1: how irregular alley cuts are allowed to be.
    pub(super) grid_chaos: f64,
    /// 0.4–1: how much lot and block sizes vary.
    pub(super) size_chaos: f64,
    /// Lots per block before an alley cuts it (4–14).
    pub(super) block_size: f64,
    /// (0.68 cities) Half the width of its alleys (ft, `alley_half`).
    pub(super) alley: f64,
    /// (R6 P8) A docks ward on a sloping shore (grade over 0.09): a lot too steep for one pad
    /// (`Ground::stepped`) stands on two (`step_pads`).
    pub(super) stepped: bool,
    /// (0.68 cities) Small squares and greens may open in its blocks (not beside a market's own).
    pub(super) squares: bool,
    /// (161) A planned block's lattice heading (unit vector): its alleys cut square to it, its
    /// lots laid back to back in rows along it (`rows`), none left without a street.
    pub(super) frame: Option<P>,
    /// (189) A Linear town's planned block: its lots (`rows`) long narrow burgage plots the depth
    /// of the block, the house at the street end of each, a yard behind.
    pub(super) burgage: bool,
    /// (189) A Linear town's: a point on its high street (it runs along `frame`), the plots'
    /// fronts on it where they have one there.
    pub(super) high: Option<P>,
    /// (0.68 cities) Its alleys end at a house: one way in to each (`culs::close`).
    pub(super) culs: bool,
}

impl District {
    /// The ward's usual lot area (ft²).
    pub(super) fn base(w: Ward) -> f64 {
        match w {
            Ward::Merchant => 1400.0,
            Ward::Craft => 1600.0,
            Ward::Noble => 4200.0,
            Ward::Slum => 650.0,
            Ward::Docks => 2600.0,
            Ward::Military => 2400.0,
            Ward::Temple => 2200.0,
            Ward::Castle => 2600.0,
            Ward::Park => 9000.0,
            _ => 1100.0,
        }
    }

    pub(super) fn roll(w: Ward, seed: u64) -> District {
        let mut r = Pcg32::new(seed, 53);
        let base = District::base(w);
        let spread = r.next_f64();
        let mut d = District {
            // (0.68 cities: a tenth more, the ground its narrower alleys give back, so a town has as many houses.)
            min_sq: 1.1 * base * (0.75 + 0.9 * spread),
            grid_chaos: 0.2 + 0.8 * r.next_f64(),
            size_chaos: 0.4 + 0.6 * r.next_f64(),
            block_size: 4.0 + 10.0 * r.next_f64(),
            alley: alley_half(w, seed),
            stepped: false,
            squares: true,
            frame: None,
            burgage: false,
            high: None,
            culs: false,
        };
        if w == Ward::Slum {
            d.grid_chaos *= 0.5;
            d.block_size *= 2.0;
        }
        d
    }
}

/// A street front: the street's line as a block's street lines always were (outward normal `n`,
/// offset `c`: the block lies where `dot(p, n) <= c`) and the stretch of it from `a` to `b` (both on
/// the line) that the street runs along. A lot fronts it when one of its edges, longer than 6 ft,
/// lies on the line within 0.5 ft and overlaps the stretch by more than 6 ft, so a zero-length
/// stretch (`a == b`, as `Front::of` gives a line the block does not touch) means no frontage at
/// all, never an unbounded one.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Front {
    pub n: P,
    pub c: f64,
    pub a: P,
    pub b: P,
}

impl Front {
    /// Fronts from street lines (as `street_lines` gives them) and the block they run along: each
    /// line's stretch is where the block's outline lies on it (none: an empty stretch, at the point
    /// of the line nearest the block's first corner). The lines keep their order and their floats.
    pub(super) fn of(block: &[P], lines: &[(P, f64)]) -> Vec<Front> {
        let m = block.len();
        lines
            .iter()
            .map(|&(n, c)| {
                let t = [-n[1], n[0]];
                let on = |p: P| (dot(p, n) - c).abs() < 0.5;
                let (mut lo, mut hi) = (f64::MAX, f64::MIN);
                for i in 0..m {
                    let (p, q) = (block[i], block[(i + 1) % m]);
                    if on(p) && on(q) {
                        lo = lo.min(dot(p, t)).min(dot(q, t));
                        hi = hi.max(dot(p, t)).max(dot(q, t));
                    }
                }
                if lo > hi {
                    let s = block.first().map_or(0.0, |p| dot(*p, t));
                    (lo, hi) = (s, s);
                }
                Front { n, c, a: add(mul(n, c), mul(t, lo)), b: add(mul(n, c), mul(t, hi)) }
            })
            .collect()
    }

    /// Whether `poly` fronts this street: one of its edges longer than 6 ft lies on the line within
    /// 0.5 ft and overlaps the stretch by more than 6 ft.
    pub fn fronted_by(&self, poly: &[P]) -> bool {
        let t = [-self.n[1], self.n[0]];
        let (s0, s1) = (dot(self.a, t).min(dot(self.b, t)), dot(self.a, t).max(dot(self.b, t)));
        let m = poly.len();
        (0..m).any(|i| {
            let (p, q) = (poly[i], poly[(i + 1) % m]);
            on_line(p, q, self.n, self.c) && dist(p, q) > 6.0 && dot(p, t).max(dot(q, t)).min(s1) - dot(p, t).min(dot(q, t)).max(s0) > 6.0
        })
    }
}

/// A block to fill with lots (`build_block`).
pub(super) enum Block<'a> {
    /// A block as `build_town` makes them (convex or nearly): filled as it always was, a lot
    /// fronting a street when it has an edge on the street's line (stretches not looked at).
    Plain(&'a [P]),
    /// A hand-laid block, convex, concave or with holes (courtyards): cut into convex pieces
    /// (`clip::convex_pieces`; a convex ring is its own one piece), each filled in turn as a plain
    /// block is, but with its lots fronting only along the fronts' stretches and the alleys cut in
    /// that piece. A piece fronting no street stays open.
    Region(&'a [Shape]),
}

/// Alleys, lots and buildings for one block (after watabou's Bisector), fronting `fronts`. Big
/// blocks are cut by alleys (`District::alley`) into blocks of about `block_size` lots; blocks are cut into lots
/// square to their street frontage; lots without frontage stay open (yards and gardens); buildings
/// fill their lots wall to wall, some standing back from the street. A region's pieces are filled
/// in `convex_pieces`' order, one stream through them all.
#[allow(clippy::too_many_arguments)]
pub(super) fn build_block<G: Ground>(site: &G, block: Block, fronts: &[Front], ward: Ward, dp: &District, rng: &mut Pcg32, l: &mut Layout, thin: Option<(&[P], f64)>) {
    // (The outskirts' thinning runs through the whole block, a region's pieces and all: one
    // running share, and "until a house stands" counted from the block's start.)
    let mut run = (l.buildings.len(), None);
    match block {
        Block::Plain(ring) => lay_block(site, ring, &mut fronts.to_vec(), false, ward, dp, rng, l, thin, &mut run),
        Block::Region(set) => {
            for piece in clip::convex_pieces(set) {
                if fronts.iter().any(|f| f.fronted_by(&piece)) {
                    lay_block(site, &piece, &mut fronts.to_vec(), true, ward, dp, rng, l, thin, &mut run);
                }
            }
        }
    }
}

/// One convex block's alleys, lots and buildings (`build_block`). The alleys' sides join
/// `fronts` as they are cut; `spans`: whether a lot must front a street along its stretch (a
/// region's piece) or only on its line (a plain block, as always).
#[allow(clippy::too_many_arguments)]
fn lay_block<G: Ground>(site: &G, block: &[P], fronts: &mut Vec<Front>, spans: bool, ward: Ward, dp: &District, rng: &mut Pcg32, l: &mut Layout, thin: Option<(&[P], f64)>, run: &mut (usize, Option<f64>)) {
    let mut parts: Vec<Vec<P>> = Vec::new();
    let (streets, alleys, houses) = (fronts.clone(), l.roads.len(), l.buildings.len());
    let alley_area = dp.min_sq * dp.block_size;
    if area(block).abs() > alley_area * libm::pow(2.0, dp.size_chaos * (2.0 * rng.next_f64() - 1.0)) {
        let mut chords: Vec<(P, P)> = Vec::new();
        // (On a hillside its alleys run along the slope and square up it, whichever way the block lies.)
        // (There, longer along it than up it.)
        let frame = dp.frame.map(|u| (u, 1.0)).or_else(|| if spans { None } else { slope_of(site, block).map(|u| (u, 1.7)) });
        bisect(block, alley_area, (16.0 * dp.grid_chaos).max(2.0), dp.alley, frame, rng, &mut parts, fronts, &mut chords, 0);
        // Alleys in towns are paved like their fronts (the sprawl outside keeps dirt lanes).
        if thin.is_none() && l.tier >= Tier::Town {
            for (a, b) in chords {
                l.roads.push((vec![a, b], 3, 2.0 * dp.alley + 1.0));
            }
        }
    } else {
        parts.push(block.to_vec());
    }
    let mut courts = false;
    let mut fronted_by: Vec<(usize, P, usize)> = Vec::new();
    // (0.68 cities) A part too deep for two rows of houses and a yard between them has a lane down its middle too,
    // its houses' backs no longer round a bare field; one in a few is left so, an open court (`HEART_KEPT`).
    if thin.is_none() && !spans && !dp.burgage && l.tier >= Tier::Town && matches!(ward, Ward::Common | Ward::Craft | Ward::Merchant | Ward::Slum) {
        let deep = 2.0 * crate::core::sqrt(1.3 * dp.min_sq) + HEART_FT;
        for part in std::mem::take(&mut parts) {
            halve_deep(part, deep, dp, fronts, l, &mut parts, 0);
        }
        courts = true;
    }
    let lot_variance = (4.0 * dp.size_chaos).max(1.2);
    // (The sprawl thinning out away from the city a block between alleys at a time, nearest
    // first: each block is kept with a share that falls with its distance from the corners the
    // patch shares with the city (to a tenth at the far side), the shares added up block by block
    // rather than each rolled alone, so the far blocks still stand here and there, one in so many,
    // never all lost to a run of bad rolls; and blocks are kept until one has a house standing.)
    let (order, share): (Vec<usize>, Vec<f64>) = match thin {
        None => ((0..parts.len()).collect(), vec![1.0; parts.len()]),
        Some((anchors, reach)) => {
            let ds: Vec<f64> = parts.iter().map(|part| anchors.iter().map(|a| dist(*a, centroid(part))).fold(f64::MAX, f64::min)).collect();
            let mut order: Vec<usize> = (0..parts.len()).collect();
            order.sort_by(|&a, &b| ds[a].total_cmp(&ds[b]).then(a.cmp(&b)));
            (order, ds.iter().map(|&d| if anchors.is_empty() { 0.35 } else { (1.0 - smoothstep_f(0.0, 0.9 * reach, d)).max(0.1) }).collect())
        }
    };
    if thin.is_some() && run.1.is_none() {
        run.1 = Some(rng.next_f64());
    }
    let (first, mut acc) = (run.0, run.1.unwrap_or(0.0));
    for pi in order {
        let part = &parts[pi];
        acc += share[pi];
        if acc >= 1.0 {
            acc -= 1.0;
        } else if l.buildings.len() > first {
            continue;
        }
        let mut lots: Vec<Vec<P>> = Vec::new();
        match dp.frame {
            Some(u) => rows(part, u, dp.min_sq, dp.burgage, rng, &mut lots),
            None => bisect(part, dp.min_sq, lot_variance, 0.0, None, rng, &mut lots, &mut Vec::new(), &mut Vec::new(), 0),
        }
        merge_wedges(&mut lots, 5.0 * dp.min_sq);
        // (0.68 cities: its houses, by their index, and the way out to their streets: `ways_in`.)
        let mut stood: Vec<(usize, P)> = Vec::new();
        for lot in lots {
            let lot = clean(&blunt(&clean(&lot), 60.0, 10.0));
            // No triangles, slivers or scraps: those corners stay open ground.
            if lot.len() < 4 {
                continue;
            }
            let la = area(&lot).abs();
            let o = obb(&lot);
            if la < dp.min_sq / 4.0 || o.short < 16.0 || la < 0.62 * o.long * o.short {
                continue;
            }
            // Frontage: a street or alley one of the lot's edges lies on (along its stretch, in a piece).
            let fronting = |f: &&Front| if spans { f.fronted_by(&lot) } else { on_line_lot(&lot, f.n, f.c) };
            // (189: a burgage plot fronts the high street where it reaches it, not its back lane.)
            let high = match (dp.burgage, dp.high, dp.frame) {
                (true, Some(h), Some(u)) => fronts.iter().filter(fronting).min_by(|x, y| {
                    let off = |f: &Front| cross(u, sub(lerp(f.a, f.b, 0.5), h)).abs();
                    off(x).total_cmp(&off(y))
                }),
                _ => None,
            };
            let Some(&Front { n, c, a: fa, b: fb }) = high.or_else(|| fronts.iter().find(fronting)) else { continue };
            // (189: a burgage plot's house at its street end, up to about twice its width deep.)
            // (A plot whose long side is on the street, at a block's end: the house at the end of
            // it nearer the street's stretch.)
            let lot = if dp.burgage && o.long > 2.4 * o.short {
                let deep = (1.9 * o.short).clamp(36.0, 60.0);
                let h = if dot(n, o.axis).abs() > 0.7 {
                    clip_plain(&lot, mul(n, -1.0), -(c - deep))
                } else {
                    let ((lo, hi), m) = (extent(&lot, o.axis), dot(lerp(fa, fb, 0.5), o.axis));
                    if m > 0.5 * (lo + hi) { clip_plain(&lot, mul(o.axis, -1.0), -(hi - deep)) } else { clip_plain(&lot, o.axis, lo + deep) }
                };
                let h = clean(&h);
                // (Never the whole long plot, or a sliver of it, for a house: then a yard only.)
                let ho = if h.len() >= 4 { Some(obb(&h)) } else { None };
                match ho {
                    Some(ho) if ho.short >= 0.28 * ho.long => h,
                    _ => continue,
                }
            } else {
                lot
            };
            // (A terraced garden on a steep block: a house here and there.)
            if ward == Ward::Park && rng.next_f64() > 0.15 {
                continue;
            }
            // Irregular street fronts: some buildings stand back from the street line.
            let indent = rng.next_f64() * (crate::core::sqrt(la) / 3.0).min(16.0);
            // (Blunted again: a corner cut off at the street may come back once set back. Not
            // where that leaves a wedge or a sliver, a shallow lot along its street (under 14 ft
            // deep), or no front.)
            let set = if indent > 6.5 { clean(&blunt(&clean(&clip_plain(&lot, n, c - indent)), 60.0, 10.0)) } else { Vec::new() };
            // (`d`: how far the footprint stands back.)
            let fronted = |p: &[P], d: f64| if spans { Front { n, c: c - d, a: sub(fa, mul(n, d)), b: sub(fb, mul(n, d)) }.fronted_by(p) } else { on_line_lot(p, n, c - d) };
            let (poly, d) = if set.len() >= 3 && fronted(&set, indent) && shapeliness(&set) >= shapeliness(&lot).min(1.0) && obb(&set).short >= 14.0 { (set, indent) } else { (lot, 0.0) };
            // (0.68 cities) A house stands at the street with its yard behind, so the backs of a block's houses leave
            // a yard they share; not a warehouse, a barracks or a burgage plot's (cut to its depth above), nor a big
            // lot (a hall's). And one on a skewed lot stands square to its street, the wedge left a side yard.
            let (poly, squared) = if thin.is_none() && !dp.burgage && matches!(ward, Ward::Common | Ward::Craft | Ward::Merchant | Ward::Slum | Ward::Noble) {
                let poly = back_yard(&poly, n, c - d, la > 2.5 * dp.min_sq, lot_roll(&poly)).filter(|h| fronted(h, d)).unwrap_or(poly);
                let square = if eye_corner(&poly) < 84.0 { square_off(&poly, Some((n, c - d))).filter(|r| fronted(r, d) && area(r).abs() >= 0.72 * area(&poly).abs()) } else { None };
                square.map_or((poly, false), |r| (r, true))
            } else {
                (poly, false)
            };
            // (P4) A footprint that still reads as a wedge (`eye_corner`: a trapezoid's narrow end, a
            // chord across a sharp corner): squared off on its front inside its lot, or the lot left
            // as yard.
            let poly = if !squared && eye_corner(&poly) < 70.0 {
                match square_off(&poly, Some((n, c - d))).filter(|r| fronted(r, d)) {
                    Some(r) => r,
                    None => continue,
                }
            } else {
                poly
            };
            if poly.len() < 3 || area(&poly).abs() < 150.0 {
                continue;
            }
            let pads: Vec<(Vec<P>, Option<f32>)> = if site.buildable(&poly) {
                vec![(poly, None)]
            } else if dp.stepped && site.stepped(&poly) {
                // ((P4) A half that reads as a wedge squared off, or left as yard.)
                step_pads(site, &poly).into_iter().filter_map(|h| if eye_corner(&h) < 70.0 { square_off(&h, poly_on(&h, n, c - d).then_some((n, c - d))).filter(|r| area(r).abs() >= 150.0 && site.buildable(r)) } else { Some(h) }).map(|h| (h, None)).collect()
            } else if let Some((poly, level)) = seat_or_shallower(site, &poly, n, c - d) {
                vec![(poly, Some(level))]
            } else if let Some(pair) = seat_pair(site, &poly, n, c - d) {
                pair
            } else {
                continue;
            };
            if pads.len() == 1 {
                stood.push((l.buildings.len(), n));
            }
            for (poly, level) in pads {
                let pad = level.unwrap_or_else(|| site.pad(&poly));
                l.buildings.push(Building { poly, ward, func: None, residential: 0, name: None, floors: 1, pad_ft: pad, structure: Structure::Roofed, roof: None, tint: None, material: None, shape: None, shade: None, id: 0, parts: Vec::new(), keep: None, deck: None });
            }
        }
        if !dp.burgage && ward != Ward::Park {
            ways_in(part, &stood, &mut l.buildings, first);
        }
        if courts {
            fronted_by.extend(stood.iter().map(|&(k, n)| (k, n, pi)));
        }
        if courts && obb(part).short > 110.0 && dp.squares {
            if let Some(pts) = court_green(part, &l.buildings[first..]) {
                l.plazas.push(Plaza { pts, kind: PlazaKind::Green, spot: places::Spot::None });
            }
        }
    }
    if thin.is_some() {
        run.1 = Some(acc);
    }
    if dp.culs && thin.is_none() {
        super::culs::close(site, block, &streets, 2.0 * dp.alley, alleys, houses, l);
    }
    if l.tier >= Tier::City && dp.squares && lot_roll(block) < POCKET_SHARE {
        pocket_square(block, ward, &parts, &fronted_by, l);
    }
}

/// Seating a house on a lot too steep to stand as it is (`Ground::buildable`'s 6 ft of relief
/// across it), dry (`Ground::dry`): its floor on a levelled pad at the street's level along its
/// front (the door a step or two off it at most), cut into the slope behind by up to 8 ft (its
/// eaves stand clear of the hill) and raised on its plinth over the fall by up to 16 ft, on a
/// grade of 0.6 at most (no cliff face). `None`: no seat (a few lots on the steepest ground).
/// Sampled as `Site::relief` is (corners, edge middles, centre): O(corners), only for the lots
/// `buildable` turns down.
fn seat<G: Ground>(site: &G, poly: &[P], n: P, front: f64) -> Option<f32> {
    const CUT_FT: f64 = 8.0;
    const FILL_FT: f64 = 16.0;
    const DOOR_STEP_FT: f64 = 3.0;
    const MAX_GRADE: f64 = 0.6;
    let m = poly.len();
    if m < 3 || !site.dry(poly) {
        return None;
    }
    let c = centroid(poly);
    let pts: Vec<P> = (0..m).flat_map(|k| [poly[k], lerp(poly[k], poly[(k + 1) % m], 0.5)]).chain(std::iter::once(c)).collect();
    let hs: Vec<f64> = pts.iter().map(|&p| site.height(p)).collect();
    let (lo, hi) = hs.iter().fold((f64::MAX, f64::MIN), |(lo, hi), &h| (lo.min(h), hi.max(h)));
    let width = 2.0 * poly.iter().map(|p| dist(*p, c)).fold(0.0, f64::max);
    if (hi - lo) / width.max(1.0) > MAX_GRADE {
        return None;
    }
    // (The street's level: the mean of the points along the front, within 2 ft of its line.)
    let (sum, k) = pts.iter().zip(&hs).filter(|(p, _)| dot(**p, n) >= front - 2.0).fold((0.0, 0.0), |(s, k), (_, &h)| (s + h, k + 1.0));
    let street = if k > 0.0 { sum / k } else { 0.5 * (lo + hi) };
    let level = street.max(hi - CUT_FT);
    (level - street <= DOOR_STEP_FT && level - lo <= FILL_FT).then_some(level as f32)
}

/// `seat`, or where the ground rises too far behind its front for that, the house made shallower
/// (seven tenths, then half its depth from the street, its back the yard climbing the hill), as
/// long as it stays a house (150 sq ft, 14 ft deep).
fn seat_or_shallower<G: Ground>(site: &G, poly: &[P], n: P, front: f64) -> Option<(Vec<P>, f32)> {
    if let Some(level) = seat(site, poly, n, front) {
        return Some((poly.to_vec(), level));
    }
    let back = poly.iter().map(|p| dot(*p, n)).fold(f64::MAX, f64::min);
    [0.7, 0.5].into_iter().find_map(|f| {
        let cut = front - f * (front - back);
        let h = clean(&clip_plain(poly, mul(n, -1.0), -cut));
        if h.len() < 3 || area(&h).abs() < 150.0 || front - cut < 14.0 {
            return None;
        }
        seat(site, &h, n, front).map(|level| (h, level))
    })
}

/// A lot on a street climbing along its front too steeply for one pad (`seat_or_shallower`):
/// halved across the street's fall, a pair of houses a step apart up the street, each on its own
/// pad (or none, where neither half finds one: at least 14 ft wide each, 150 sq ft). Dry lots
/// only (`Ground::dry`): one on the water stays open ground.
fn seat_pair<G: Ground>(site: &G, poly: &[P], n: P, front: f64) -> Option<Vec<(Vec<P>, Option<f32>)>> {
    if !site.dry(poly) {
        return None;
    }
    let t = [-n[1], n[0]];
    let k = dot(centroid(poly), t);
    let halves = [clip_plain(poly, t, k), clip_plain(poly, mul(t, -1.0), -k)];
    let mut out = Vec::new();
    for h in halves.iter().map(|h| clean(h)) {
        let (lo, hi) = extent(&h, t);
        if h.len() < 3 || area(&h).abs() < 150.0 || hi - lo < 14.0 {
            continue;
        }
        if site.buildable(&h) {
            out.push((h, None));
        } else if let Some((h, level)) = seat_or_shallower(site, &h, n, front) {
            out.push((h, Some(level)));
        }
    }
    (!out.is_empty()).then_some(out)
}

/// A docks lot on a slope too steep for one pad (`Ground::stepped`): cut across the fall
/// through its middle into an upper and a lower half, a pair of houses a step apart down the
/// shore, each on its own pad and each kept only where it stands as any lot does
/// (`Ground::buildable`), so their walls meet the ground as the rest of the town's do.
fn step_pads<G: Ground>(site: &G, poly: &[P]) -> Vec<Vec<P>> {
    let c = centroid(poly);
    let hs: Vec<f64> = poly.iter().map(|p| site.height(*p)).collect();
    let (lo, hi) = (0..poly.len()).fold((0, 0), |(lo, hi), k| (if hs[k] < hs[lo] { k } else { lo }, if hs[k] > hs[hi] { k } else { hi }));
    let fall = sub(poly[hi], poly[lo]);
    if len(fall) < 1.0 {
        return Vec::new();
    }
    let n = mul(fall, 1.0 / len(fall));
    let k = dot(c, n);
    [clip_plain(poly, n, k), clip_plain(poly, mul(n, -1.0), -k)].into_iter().map(|h| clean(&h)).filter(|h| h.len() >= 3 && area(h).abs() >= 150.0 && site.buildable(h)).collect()
}

/// How far a lot is from a wedge or a sliver, 0-1 (1: fine): the least of its sharpest corner
/// over 60 deg (edges under 4 ft taken as part of their corner), its fitted box's short side over
/// a quarter of its long one, and its area over 0.62 of that box's.
pub(super) fn shapeliness(lot: &[P]) -> f64 {
    let pts = corners(lot);
    let m = pts.len();
    if m < 3 {
        return 0.0;
    }
    let mut cos_max = -1.0f64;
    for i in 0..m {
        let (a, b) = (sub(pts[(i + m - 1) % m], pts[i]), sub(pts[(i + 1) % m], pts[i]));
        let (la, lb) = (len(a), len(b));
        if la > 1e-6 && lb > 1e-6 {
            cos_max = cos_max.max(dot(a, b) / (la * lb));
        }
    }
    let corner = libm::acos(cos_max.clamp(-1.0, 1.0)).to_degrees() / 60.0;
    let o = obb(lot);
    let aspect = if o.long > 1e-6 { o.short / (0.25 * o.long) } else { 0.0 };
    let fill = if o.long * o.short > 1e-6 { area(lot).abs() / (0.62 * o.long * o.short) } else { 0.0 };
    corner.min(aspect).min(fill).min(1.0)
}

/// (P4) A footprint's sharpest corner as the eye reads it (deg): each convex corner, and across
/// each short edge (under 14 ft, a `blunt` chord, and under half of both edges beside it) between
/// two convex corners the corner the two edges beside it would meet at ahead (a trapezoid's narrow
/// end, a corner cut by a chord; not where they run (nearly) parallel: a strip, a width's matter).
/// Vertices under 1 ft apart count as one.
pub(super) fn eye_corner(poly: &[P]) -> f64 {
    let mut p: Vec<P> = Vec::with_capacity(poly.len());
    for q in poly {
        if p.last().is_none_or(|l| dist(*l, *q) >= 1.0) {
            p.push(*q);
        }
    }
    while p.len() > 3 && dist(p[0], p[p.len() - 1]) < 1.0 {
        p.pop();
    }
    let m = p.len();
    if m < 3 {
        return 0.0;
    }
    let ccw = area(&p) > 0.0;
    let ang = |k: usize| -> Option<f64> {
        let (a, b, c) = (p[(k + m - 1) % m], p[k], p[(k + 1) % m]);
        if (cross(sub(b, a), sub(c, b)) > 0.0) != ccw {
            return None;
        }
        let (u, v) = (sub(a, b), sub(c, b));
        Some(libm::acos((dot(u, v) / (len(u) * len(v)).max(1e-9)).clamp(-1.0, 1.0)).to_degrees())
    };
    let mut sharp = 180.0f64;
    for k in 0..m {
        let Some(a0) = ang(k) else { continue };
        sharp = sharp.min(a0);
        let e = dist(p[k], p[(k + 1) % m]);
        let (before, after) = (dist(p[(k + m - 1) % m], p[k]), dist(p[(k + 1) % m], p[(k + 2) % m]));
        if e < 14.0 && e < 0.5 * before.min(after) {
            if let Some(a1) = ang((k + 1) % m).filter(|a1| a0 + a1 > 185.0) {
                sharp = sharp.min(a0 + a1 - 180.0);
            }
        }
    }
    sharp
}

/// (0.68 cities) A roll of a lot's own, 0 to 1, by where it lies: what it decides leaves the block's stream alone.
pub(super) fn lot_roll(lot: &[P]) -> f64 {
    let c = centroid(lot);
    crate::core::rng::unit(hash2(0x9a7d, crate::core::floor(c[0] * 8.0) as i64, crate::core::floor(c[1] * 8.0) as i64))
}

/// (0.68 cities) The part of a lot its house takes, from its front (normal `n` out to the street, offset `c`) to 55 to
/// 85% of its depth, never under 22 ft: what is behind is yard. None: it keeps its lot (a shallow lot, a `big` one, or one
/// in four).
fn back_yard(lot: &[P], n: P, c: f64, big: bool, roll: f64) -> Option<Vec<P>> {
    let depth = c - extent(lot, n).0;
    if big || roll > 0.75 || depth < 30.0 {
        return None;
    }
    let deep = (depth * (0.55 + 0.4 * roll)).max(22.0);
    let h = clean(&clip_plain(lot, mul(n, -1.0), -(c - deep)));
    (h.len() >= 4 && deep < depth - 4.0 && obb(&h).short >= 16.0 && area(&h).abs() >= 300.0).then_some(h)
}

/// (0.68 cities) A way in to each yard of the block's piece `part` that its houses (`stood`: index, the way out to its
/// street) shut off: a house with open ground behind it narrowed on that side (`way_by`), unless ground beside it, or a
/// way already left near by, leads there.
fn ways_in(part: &[P], stood: &[(usize, P)], all: &mut [Building], first: usize) {
    let free = |all: &[Building], p: P| contains(part, p) && !all[first..].iter().any(|b| contains(&b.poly, p));
    let mut left: Vec<P> = Vec::new();
    for &(k, n) in stood {
        let u = [-n[1], n[0]];
        let ((back, front), (lo, hi)) = (extent(&all[k].poly, n), extent(&all[k].poly, u));
        let at = |s: f64, t: f64| add(mul(u, s), mul(n, t));
        // (Behind it by the side the way goes, two squares deep.)
        let yard = at(hi - 0.5 * PASSAGE_FT, back - 6.0);
        if left.iter().any(|&w| dist(w, yard) < WAYS_APART_FT) || !free(all, yard) || !free(all, at(hi - 0.5 * PASSAGE_FT, back - 11.0)) {
            continue;
        }
        // (A gap beside it already, all the way back.)
        let gap = |s: f64| (0..4).all(|j| {
            let p = at(s, front + (back - front) * j as f64 / 3.0);
            !all[first..].iter().any(|b| contains(&b.poly, p))
        });
        if gap(lo - 4.0) || gap(hi + 4.0) {
            left.push(yard);
            continue;
        }
        if let Some(h) = way_by(&all[k].poly, n) {
            all[k].poly = h;
            left.push(yard);
        }
    }
}

/// One way in serves the yards this near it (ft).
const WAYS_APART_FT: f64 = 70.0;

/// (0.68 cities) A house narrowed on one side to leave a way by it from its street (normal `n`) to the yard behind:
/// `PASSAGE_FT` wide. None: too narrow a front for it.
fn way_by(house: &[P], n: P) -> Option<Vec<P>> {
    let u = [-n[1], n[0]];
    let (lo, hi) = extent(house, u);
    if hi - lo < PASSAGE_FT + 18.0 {
        return None;
    }
    let h = clean(&clip_plain(house, u, hi - PASSAGE_FT));
    (h.len() >= 4 && obb(&h).short >= 16.0 && area(&h).abs() >= 300.0).then_some(h)
}

/// A passage's width (ft): as narrow as leaves a run of 5-ft squares whichever way it slants.
const PASSAGE_FT: f64 = 7.0;

/// (P4) The largest rectangle inside a convex footprint standing on one of its edges (12 ft or
/// more each way, no more than three times as long as wide): on its street front where `front`
/// (the street line: normal, offset) is given, else on whichever edge does best. None where no
/// rectangle keeps 40% of the footprint (a sliver: left as yard).
pub(super) fn square_off(poly: &[P], front: Option<(P, f64)>) -> Option<Vec<P>> {
    let m = poly.len();
    let pa = area(poly).abs();
    if m < 3 || pa < 1.0 {
        return None;
    }
    let c = centroid(poly);
    let mut best: Option<(f64, Vec<P>)> = None;
    for i in 0..m {
        let (a, b) = (poly[i], poly[(i + 1) % m]);
        let el = dist(a, b);
        if el < 12.0 {
            continue;
        }
        let u = mul(sub(b, a), 1.0 / el);
        let mut w = [-u[1], u[0]];
        if dot(sub(c, a), w) < 0.0 {
            w = mul(w, -1.0);
        }
        let on_front = front.is_some_and(|(n, c)| dot(u, n).abs() < 0.05 && (dot(a, n) - c).abs() < 0.5);
        if front.is_some() && !on_front {
            continue;
        }
        let vmax = poly.iter().map(|p| dot(sub(*p, a), w)).fold(0.0, f64::max);
        // The footprint's extent along `u` at height `v` off the edge.
        let chord = |v: f64| -> (f64, f64) {
            let (mut lo, mut hi) = (f64::MAX, f64::MIN);
            for k in 0..m {
                let (p, q) = (poly[k], poly[(k + 1) % m]);
                let (vp, vq) = (dot(sub(p, a), w), dot(sub(q, a), w));
                if (vp - v) * (vq - v) > 0.0 || (vp - vq).abs() < 1e-9 && (vp - v).abs() > 1e-9 {
                    continue;
                }
                let t = if (vq - vp).abs() < 1e-9 { 0.0 } else { (v - vp) / (vq - vp) };
                let (up, uq) = (dot(sub(p, a), u), dot(sub(q, a), u));
                let x = up + t * (uq - up);
                lo = lo.min(x);
                hi = hi.max(x);
                if (vq - vp).abs() < 1e-9 {
                    lo = lo.min(uq);
                    hi = hi.max(uq);
                }
            }
            (lo, hi)
        };
        let base = chord(0.05);
        for s in 0..=24 {
            let d = 12.1 + (vmax - 12.1) * s as f64 / 24.0;
            if d < 12.1 {
                break;
            }
            let top = chord(d - 0.05);
            let (lo, hi) = (base.0.max(top.0), base.1.min(top.1));
            if hi - lo < 12.0 {
                continue;
            }
            // (No sliver either: its short side a third of its long one or more, kept in the middle.)
            let dd = (d - 0.05).min(3.0 * (hi - lo));
            let mid = 0.5 * (lo + hi);
            let half = 0.5 * (hi - lo).min(3.0 * dd);
            let (lo, hi) = (mid - half, mid + half);
            let ra = (hi - lo) * dd;
            let score = ra;
            if best.as_ref().is_none_or(|bb| score > bb.0) {
                let mut r = vec![add(a, mul(u, lo)), add(a, mul(u, hi)), add(add(a, mul(u, hi)), mul(w, dd)), add(add(a, mul(u, lo)), mul(w, dd))];
                if (area(&r) > 0.0) != (area(poly) > 0.0) {
                    r.reverse();
                }
                best = Some((score, r));
            }
        }
    }
    best.filter(|bb| area(&bb.1).abs() >= 0.4 * pa).map(|bb| bb.1)
}

/// A polygon's corners: its vertices, each edge under 4 ft taken as part of the corner it leads to.
fn corners(poly: &[P]) -> Vec<P> {
    let mut pts: Vec<P> = Vec::with_capacity(poly.len());
    for &p in poly {
        if pts.last().is_none_or(|q| dist(*q, p) >= 4.0) {
            pts.push(p);
        }
    }
    while pts.len() > 3 && dist(pts[0], pts[pts.len() - 1]) < 4.0 {
        pts.pop();
    }
    pts
}

/// (Roadmap 7, 162) Wedge and sliver lots (`shapeliness` under 1) merged into a neighbour, the
/// one they share the longest edge with whose union is convex, no bigger than `cap` sq ft, and
/// shaped better than the wedge was; a wedge at the block's own sharp corner (no merge helps) is
/// left to `blunt`. Worst first, until none is left to merge.
fn merge_wedges(lots: &mut Vec<Vec<P>>, cap: f64) {
    let mut score: Vec<f64> = lots.iter().map(|l| shapeliness(l)).collect();
    let mut stuck = vec![false; lots.len()];
    loop {
        let Some(i) = (0..lots.len()).filter(|&i| score[i] < 1.0 && !stuck[i]).min_by(|&a, &b| score[a].total_cmp(&score[b]).then(a.cmp(&b))) else { break };
        let ai = area(&lots[i]).abs();
        let mut cands: Vec<(f64, usize)> = (0..lots.len()).filter(|&j| j != i).map(|j| (shared(&lots[i], &lots[j]), j)).filter(|c| c.0 > 1.0).collect();
        cands.sort_by(|x, y| y.0.total_cmp(&x.0).then(x.1.cmp(&y.1)));
        let mut done = false;
        for (_, j) in cands {
            let aj = area(&lots[j]).abs();
            if ai + aj > cap {
                continue;
            }
            let mut h = hull(lots[i].iter().chain(lots[j].iter()).copied().collect());
            if h.len() < 3 || area(&h).abs() > ai + aj + 0.5 {
                continue;
            }
            let sh = shapeliness(&h);
            if sh <= score[i] + 0.05 {
                continue;
            }
            if (area(&h) > 0.0) != (area(&lots[j]) > 0.0) {
                h.reverse();
            }
            lots[j] = clean(&h);
            score[j] = sh;
            stuck[j] = false;
            lots.remove(i);
            score.remove(i);
            stuck.remove(i);
            done = true;
            break;
        }
        if !done {
            stuck[i] = true;
        }
    }
}

/// The length two lots' edges run together (collinear within half a foot, either way round).
fn shared(a: &[P], b: &[P]) -> f64 {
    let mut total = 0.0;
    for i in 0..a.len() {
        let (p, q) = (a[i], a[(i + 1) % a.len()]);
        let l = dist(p, q);
        if l < 1e-6 {
            continue;
        }
        let u = mul(sub(q, p), 1.0 / l);
        let nrm = [-u[1], u[0]];
        for k in 0..b.len() {
            let (r, s) = (b[k], b[(k + 1) % b.len()]);
            if dot(sub(r, p), nrm).abs() > 0.5 || dot(sub(s, p), nrm).abs() > 0.5 {
                continue;
            }
            let (t0, t1) = (dot(sub(r, p), u), dot(sub(s, p), u));
            total += (t0.max(t1).min(l) - t0.min(t1).max(0.0)).max(0.0);
        }
    }
    total
}

/// Cut off corners sharper than `min_deg` with a chord square to the corner's bisector,
/// `depth` ft in from the tip, deeper at a sharper corner so the chord is 12 ft or more (keeps the
/// polygon convex; houses don't come to a point).
pub(super) fn blunt(poly: &[P], min_deg: f64, depth: f64) -> Vec<P> {
    // (Corners as `corners` has them: a corner already cut a foot across is still a point.)
    let pts = corners(poly);
    let m = pts.len();
    if m < 3 {
        return poly.to_vec();
    }
    let cos_min = libm::cos(min_deg.to_radians());
    let mut out = poly.to_vec();
    for i in 0..m {
        let (p, a, b) = (pts[i], pts[(i + m - 1) % m], pts[(i + 1) % m]);
        let (u, v) = (sub(a, p), sub(b, p));
        let (lu, lv) = (len(u), len(v));
        if lu < 1e-9 || lv < 1e-9 {
            continue;
        }
        let (u, v) = (mul(u, 1.0 / lu), mul(v, 1.0 / lv));
        if dot(u, v) <= cos_min {
            continue;
        }
        // Inward bisector; keep the part at least `depth` along it from the tip.
        let bis = add(u, v);
        let bl = len(bis).max(1e-9);
        let n = mul(bis, -1.0 / bl);
        // (The chord at depth d is 2 d tan(half the corner) long.)
        let half = 0.5 * libm::acos(dot(u, v).clamp(-1.0, 1.0));
        let d = depth.max(6.0 / libm::tan(half).max(0.05));
        out = clip_plain(&out, n, dot(p, n) - d);
        if out.len() < 3 {
            return out;
        }
    }
    out
}

/// Half the width of the widest alley cut through a block (ft): one kept in a hand-made town from before 0.68
/// (`hand::Refill`); as generated, `alley_half`.
pub(super) const ALLEY_HALF_FT: f64 = 8.0;

/// (0.68 cities) Half the width of the alleys of a ward's block (ft): 7 to 10 ft across, tight among the poor, a
/// cart's width by the docks and the nobles. Never under 7: a slanting one would leave no run of 5-ft squares.
/// (Of the seed alone, not the block's stream: the lots roll as they did.)
fn alley_half(w: Ward, seed: u64) -> f64 {
    let (lo, hi) = match w {
        Ward::Slum => (3.5, 4.0),
        Ward::Docks | Ward::Military | Ward::Noble => (4.5, 5.0),
        Ward::Merchant | Ward::Craft => (4.0, 5.0),
        _ => (3.5, 4.5),
    };
    lo + (hi - lo) * crate::core::rng::unit(hash2(seed, 0xa11e, 0))
}

/// Some edge of `poly` lies on the line (normal `n`, offset `c`) within 0.5 ft.
fn poly_on(poly: &[P], n: P, c: f64) -> bool {
    (0..poly.len()).any(|i| on_line(poly[i], poly[(i + 1) % poly.len()], n, c))
}

/// A lot edge of useful length lies on the line (normal `n`, offset `c`).
fn on_line_lot(lot: &[P], n: P, c: f64) -> bool {
    let m = lot.len();
    (0..m).any(|i| {
        let (a, b) = (lot[i], lot[(i + 1) % m]);
        on_line(a, b, n, c) && dist(a, b) > 6.0
    })
}

/// Both ends of an edge lie on the line (normal `n`, offset `c`) within 0.5 ft.
fn on_line(a: P, b: P, n: P, c: f64) -> bool {
    (dot(a, n) - c).abs() < 0.5 && (dot(b, n) - c).abs() < 0.5
}

/// Recursive straight-cut bisection of a convex polygon (watabou's Bisector, straight cuts
/// only so pieces stay convex). The cut crosses the long axis of the minimum bounding box
/// near the middle; it runs square to the crossed edge that is most parallel to that axis,
/// so pieces meet their frontage at right angles. Cuts that split too unevenly are retried
/// in frames rotated by 36°. `gap` > 0 leaves a lane of width 2·gap along each cut, whose
/// sides are recorded in `cuts` as fronts, as far as the lane runs.
#[allow(clippy::too_many_arguments)]
/// (161) A planned block's lots (`District::frame`, `u` its lattice heading): one row of lots, or
/// two back to back (a yard between them where the block is deeper than two lots), along its
/// longer way on the lattice, every lot reaching a street or alley on the block's side.
fn rows(part: &[P], u: P, min_sq: f64, burgage: bool, rng: &mut Pcg32, out: &mut Vec<Vec<P>>) {
    let v = [-u[1], u[0]];
    let ((ulo, uhi), (vlo, vhi)) = (extent(part, u), extent(part, v));
    let (a, b, (blo, bhi)) = if uhi - ulo >= vhi - vlo { (u, v, (vlo, vhi)) } else { (v, u, (ulo, uhi)) };
    let deep = bhi - blo;
    let dt = crate::core::sqrt(1.5 * min_sq).clamp(22.0, 70.0);
    // (Lots about twice as deep as wide at most: a house fills its lot.)
    // (189: burgage plots: one row the block's depth, up to 170 ft, the plots 18-30 ft wide.)
    let dt = if burgage { 130.0 } else { dt };
    let strips: Vec<(Vec<P>, f64)> = if deep <= 1.3 * dt {
        vec![(part.to_vec(), deep)]
    } else {
        let d = (0.5 * deep).min(1.15 * dt);
        vec![(clean(&clip_plain(part, b, blo + d)), d), (clean(&clip_plain(part, mul(b, -1.0), -(bhi - d))), d)]
    };
    for (strip, d) in strips {
        if strip.len() < 3 {
            continue;
        }
        let (alo, ahi) = extent(&strip, a);
        let w = if burgage { (0.7 * crate::core::sqrt(min_sq)).clamp(18.0, 30.0) } else { (min_sq / d.max(1.0)).max(14.0) };
        let mut x = alo;
        while ahi - x > 1.0 {
            let mut step = w * (0.85 + 0.3 * rng.next_f64());
            if ahi - (x + step) < 0.6 * w {
                step = ahi - x;
            }
            let lot = clean(&clip_plain(&clip_plain(&strip, a, x + step), mul(a, -1.0), -x));
            if lot.len() >= 3 {
                out.push(lot);
            }
            x += step;
        }
    }
}

/// The way the contours run under `block` (a unit vector), where its ground falls by more than
/// `ALONG_FROM`: across the fall of the ground from side to side of it.
fn slope_of<G: Ground>(site: &G, block: &[P]) -> Option<P> {
    const ALONG_FROM: f64 = 0.06;
    let c = centroid(block);
    let e = (0.35 * crate::core::sqrt(area(block).abs())).max(30.0);
    let at = |x: f64, y: f64| site.height(add(c, [x, y]));
    let g = [(at(e, 0.0) - at(-e, 0.0)) / (2.0 * e), (at(0.0, e) - at(0.0, -e)) / (2.0 * e)];
    let fall = len(g);
    (fall > ALONG_FROM).then(|| [-g[1] / fall, g[0] / fall])
}

/// A piece's split into parts of about `min_area` (`variance` how far they may differ), cut by
/// lines across it (`gap` either side of each kept open as an alley, its sides `cuts` and its centre
/// line `chords`). (161) With `frame` (a planned block's lattice heading) the cuts run square to it.
#[allow(clippy::too_many_arguments)]
fn bisect(poly: &[P], min_area: f64, variance: f64, gap: f64, frame_to: Option<(P, f64)>, rng: &mut Pcg32, out: &mut Vec<Vec<P>>, cuts: &mut Vec<Front>, chords: &mut Vec<(P, P)>, depth: u32) {
    let a = area(poly).abs();
    let avg4 = (rng.next_f64() + rng.next_f64() + rng.next_f64() + rng.next_f64()) / 4.0;
    if depth > 18 || a < min_area * libm::pow(variance, (avg4 * 2.0 - 1.0).abs()) {
        out.push(poly.to_vec());
        return;
    }
    let c = centroid(poly);
    let m = poly.len();
    if let Some((u, longer)) = frame_to {
        // (Across the longer way first, then the other; `longer`: how much longer its pieces are along the frame.)
        let v = [-u[1], u[0]];
        let ((ulo, uhi), (vlo, vhi)) = (extent(poly, u), extent(poly, v));
        let order = if uhi - ulo >= longer * (vhi - vlo) { [u, v] } else { [v, u] };
        for attempt in 0..6 {
            let nrm = order[attempt % 2];
            let (lo, hi) = extent(poly, nrm);
            if hi - lo < 1e-6 {
                continue;
            }
            let avg3 = (rng.next_f64() + rng.next_f64() + rng.next_f64()) / 3.0;
            let cf = (dot(c, nrm) - lo) / (hi - lo);
            let cc = lo + (hi - lo) * (0.5 * (cf + 0.5) + 0.2 * (avg3 - 0.5));
            if split_at(poly, nrm, add(c, mul(nrm, cc - dot(c, nrm))), min_area, variance, gap, frame_to, rng, out, cuts, chords, depth) {
                return;
            }
        }
        out.push(poly.to_vec());
        return;
    }
    let frame = obb(poly).axis;
    for attempt in 0..10 {
        let ang = attempt as f64 * std::f64::consts::PI / 5.0;
        let (ca, sa) = (libm::cos(ang), libm::sin(ang));
        let axis = [frame[0] * ca - frame[1] * sa, frame[0] * sa + frame[1] * ca];
        let (lo, hi) = extent(poly, axis);
        if hi - lo < 1e-6 {
            continue;
        }
        let avg3 = (rng.next_f64() + rng.next_f64() + rng.next_f64()) / 3.0;
        let cf = (dot(c, axis) - lo) / (hi - lo);
        let pos = lo + (hi - lo) * (cf + avg3) / 2.0;
        // The crossed edge most parallel to the axis: the cut leaves it at a right angle.
        let mut best: Option<(f64, P, P)> = None;
        for i in 0..m {
            let (p, q) = (poly[i], poly[(i + 1) % m]);
            let (dp_, dq) = (dot(p, axis) - pos, dot(q, axis) - pos);
            if (dp_ <= 0.0) == (dq <= 0.0) {
                continue;
            }
            let e = sub(q, p);
            let el = len(e);
            if el < 1e-9 {
                continue;
            }
            let u = mul(e, 1.0 / el);
            let cs = dot(u, axis).abs();
            if best.is_none_or(|b| cs > b.0) {
                best = Some((cs, lerp(p, q, dp_ / (dp_ - dq)), u));
            }
        }
        let Some((_, x, nrm)) = best else { continue };
        if split_at(poly, nrm, x, min_area, variance, gap, None, rng, out, cuts, chords, depth) {
            return;
        }
    }
    out.push(poly.to_vec());
}

/// (0.68 cities) The yard between two rows of houses at its widest (ft), and the share of the parts deeper than
/// that, up to `HEART_MOST` across, left whole round an open court.
const HEART_FT: f64 = 60.0;
const HEART_KEPT: f64 = 0.25;
const HEART_MOST: f64 = 230.0;

/// The neighbours' green in an open court (`part`, its `houses` round it; `open_green`).
fn court_green(part: &[P], houses: &[Building]) -> Option<Vec<P>> {
    const STEP: f64 = 8.0;
    let u = obb(part).axis;
    let v = [-u[1], u[0]];
    let ((a0, a1), (b0, b1)) = (extent(part, u), extent(part, v));
    let (na, nb) = (crate::core::floor((a1 - a0) / STEP) as usize, crate::core::floor((b1 - b0) / STEP) as usize);
    let spots = (1..na).flat_map(|i| (1..nb).map(move |j| add(mul(u, a0 + STEP * i as f64), mul(v, b0 + STEP * j as f64))));
    let houses: Vec<&[P]> = houses.iter().map(|b| &b.poly[..]).collect();
    open_green(spots, u, &|p| contains(part, p), &houses)
}

/// (0.68 cities) A green on bare ground among `houses`: a rectangle along `u`, grown from the most open of `spots` to
/// 10 ft of every wall, its corners `inside`, at most 160 ft long. None: under 56 ft across (a yard).
pub(super) fn open_green(spots: impl Iterator<Item = P>, u: P, inside: &dyn Fn(P) -> bool, houses: &[&[P]]) -> Option<Vec<P>> {
    const LEAST: f64 = 56.0;
    const MOST: f64 = 160.0;
    const STEP: f64 = 8.0;
    let v = [-u[1], u[0]];
    let boxes: Vec<[f64; 4]> = houses.iter().map(|h| bbox(h)).collect();
    let mut best: Option<(f64, P)> = None;
    for p in spots.filter(|&p| inside(p)) {
        let mut room = f64::MAX;
        for (h, b) in houses.iter().zip(&boxes) {
            // (One whose box is farther off than the nearest so far.)
            let off = [(b[0] - p[0]).max(p[0] - b[2]).max(0.0), (b[1] - p[1]).max(p[1] - b[3]).max(0.0)];
            if off[0].max(off[1]) > room + 1e-6 {
                continue;
            }
            room = if contains(h, p) { 0.0 } else { (0..h.len()).map(|k| seg_dist(p, h[k], h[(k + 1) % h.len()])).fold(room, f64::min) };
            if best.is_some_and(|q| room <= q.0) {
                break;
            }
        }
        if best.is_none_or(|q| room > q.0) {
            best = Some((room, p));
        }
    }
    let (room, p) = best?;
    let h = 0.5 * LEAST;
    if room < h + 10.0 {
        return None;
    }
    let ring = |r: [f64; 4]| [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].map(|q| add(p, add(mul(u, q[0]), mul(v, q[1]))));
    let clear = |r: [f64; 4]| {
        let g = ring(r);
        let on = bbox(&g);
        let far = |b: &[f64; 4]| b[0] > on[2] + 10.1 || b[2] < on[0] - 10.1 || b[1] > on[3] + 10.1 || b[3] < on[1] - 10.1;
        g.iter().all(|&q| inside(q)) && houses.iter().zip(&boxes).all(|(b, o)| far(o) || !contains(&g, b[0]) && poly_gap(b, &g) >= 10.0)
    };
    let mut r = [-h, -h, h, h];
    if !clear(r) {
        return None;
    }
    let mut open = [true; 4];
    while open.contains(&true) {
        for k in 0..4 {
            let mut to = r;
            to[k] += if k < 2 { -STEP } else { STEP };
            open[k] = open[k] && to[k % 2 + 2] - to[k % 2] <= MOST && clear(to);
            if open[k] {
                r = to;
            }
        }
    }
    Some(ring(r).to_vec())
}

/// (0.68 cities) The share of a city's blocks with a small square on a street of theirs, its width along the street
/// and its depth (ft), and the most houses that make way for it.
const POCKET_SHARE: f64 = 0.4;
const POCKET_FT: [f64; 2] = [58.0, 52.0];
const POCKET_MOST: usize = 3;

/// A small square on `block`, open to the street: where the fewest houses (`stood`: index, the way out to the street,
/// piece of `parts`) stand in its way, which go.
fn pocket_square(block: &[P], ward: Ward, parts: &[Vec<P>], stood: &[(usize, P, usize)], l: &mut Layout) {
    let mut best: Option<(usize, f64, Vec<P>, Vec<usize>)> = None;
    for &(k, n, part) in stood {
        let (u, b) = ([-n[1], n[0]], &l.buildings[k].poly);
        let ((_, front), (lo, hi)) = (extent(b, n), extent(b, u));
        let sq = rect(add(mul(u, 0.5 * (lo + hi)), mul(n, front - 0.5 * POCKET_FT[1])), u, POCKET_FT[0], POCKET_FT[1]);
        // (Its corners a little in from the street, whose line may lean.)
        let c = centroid(&sq);
        if !sq.iter().all(|&p| contains(&parts[part], lerp(p, c, 0.08))) {
            continue;
        }
        let gone: Vec<usize> = stood.iter().filter(|q| q.2 == part && (contains(&sq, centroid(&l.buildings[q.0].poly)) || poly_gap(&l.buildings[q.0].poly, &sq) < 2.0)).map(|q| q.0).collect();
        let t = lot_roll(b);
        if gone.len() <= POCKET_MOST && best.as_ref().is_none_or(|q| (gone.len(), t) < (q.0, q.1)) {
            best = Some((gone.len(), t, sq, gone));
        }
    }
    let Some((_, _, pts, mut gone)) = best else { return };
    gone.sort_unstable();
    for k in gone.into_iter().rev() {
        l.buildings.remove(k);
    }
    let t = lot_roll(block) / POCKET_SHARE;
    let kind = match ward {
        Ward::Merchant | Ward::Noble if t < 0.6 => PlazaKind::FountainSquare,
        _ if t < 0.65 => PlazaKind::WellSquare,
        _ => PlazaKind::Green,
    };
    l.plazas.push(Plaza { pts, kind, spot: places::Spot::None });
}

/// `part`, more than `deep` across, halved the long way by an alley, and its halves likewise; to `out`.
fn halve_deep(part: Vec<P>, deep: f64, dp: &District, fronts: &mut Vec<Front>, l: &mut Layout, out: &mut Vec<Vec<P>>, depth: u32) {
    let o = obb(&part);
    if o.short <= deep || depth > 3 || (depth == 0 && o.short < HEART_MOST && lot_roll(&part) < HEART_KEPT) {
        out.push(part);
        return;
    }
    // (Square to a planned block's lattice.)
    let along = match dp.frame {
        Some(u) if dot(u, o.axis).abs() < std::f64::consts::FRAC_1_SQRT_2 => [-u[1], u[0]],
        Some(u) => u,
        None => o.axis,
    };
    let n = [-along[1], along[0]];
    let (lo, hi) = extent(&part, n);
    let c = 0.5 * (lo + hi);
    let halves = [clean(&clip_plain(&part, n, c - dp.alley)), clean(&clip_plain(&part, mul(n, -1.0), -(c + dp.alley)))];
    let m = part.len();
    let hits = (0..m).filter_map(|k| {
        let (a, b) = (part[k], part[(k + 1) % m]);
        let (da, db) = (dot(a, n) - c, dot(b, n) - c);
        (da * db < 0.0).then(|| lerp(a, b, da / (da - db)))
    });
    let mut hits: Vec<P> = hits.collect();
    hits.sort_by(|a, b| dot(*a, along).total_cmp(&dot(*b, along)));
    let (Some(&a), Some(&b)) = (hits.first(), hits.last()) else {
        out.push(part);
        return;
    };
    if halves.iter().any(|h| h.len() < 4 || obb(h).short < 0.3 * o.short) {
        out.push(part);
        return;
    }
    l.roads.push((vec![a, b], 3, 2.0 * dp.alley + 1.0));
    for (h, s) in halves.into_iter().zip([-1.0, 1.0]) {
        let at = |p: P| add(p, mul(n, s * dp.alley));
        fronts.push(Front { n: mul(n, -s), c: -s * c - dp.alley, a: at(a), b: at(b) });
        halve_deep(h, deep, dp, fronts, l, out, depth + 1);
    }
}

/// `bisect`'s cut of `poly` along the line through `x` square to `nrm`, if it leaves two parts near
/// enough in size; then each part's own.
#[allow(clippy::too_many_arguments)]
fn split_at(poly: &[P], nrm: P, x: P, min_area: f64, variance: f64, gap: f64, frame_to: Option<(P, f64)>, rng: &mut Pcg32, out: &mut Vec<Vec<P>>, cuts: &mut Vec<Front>, chords: &mut Vec<(P, P)>, depth: u32) -> bool {
    let cc = dot(x, nrm);
    let p1 = clean(&clip_plain(poly, nrm, cc - gap));
    let p2 = clean(&clip_plain(poly, mul(nrm, -1.0), -(cc + gap)));
    if p1.len() < 3 || p2.len() < 3 {
        return false;
    }
    let (a1, a2) = (area(&p1).abs(), area(&p2).abs());
    if a1.max(a2) > 2.0 * variance * a1.min(a2).max(1e-9) {
        return false;
    }
    if gap > 0.0 {
        // The alley's centre line across this piece; its sides, as far as it runs, are fronts.
        let dir = [-nrm[1], nrm[0]];
        let m = poly.len();
        let hits: Vec<P> = (0..m)
            .filter_map(|k| {
                let (a, b) = (poly[k], poly[(k + 1) % m]);
                let (da, db) = (dot(a, nrm) - cc, dot(b, nrm) - cc);
                (da * db < 0.0).then(|| lerp(a, b, da / (da - db)))
            })
            .collect();
        let lo = hits.iter().min_by(|a, b| dot(**a, dir).total_cmp(&dot(**b, dir)));
        let hi = hits.iter().max_by(|a, b| dot(**a, dir).total_cmp(&dot(**b, dir)));
        let (a, b) = match (lo, hi) {
            (Some(&a), Some(&b)) => {
                chords.push((a, b));
                (a, b)
            }
            _ => (x, x),
        };
        let side = |s: f64| (add(a, mul(nrm, s)), add(b, mul(nrm, s)));
        let ((a1, b1), (a2, b2)) = (side(-gap), side(gap));
        cuts.push(Front { n: nrm, c: cc - gap, a: a1, b: b1 });
        cuts.push(Front { n: mul(nrm, -1.0), c: -(cc + gap), a: a2, b: b2 });
    }
    bisect(&p1, min_area, variance, gap, frame_to, rng, out, cuts, chords, depth + 1);
    bisect(&p2, min_area, variance, gap, frame_to, rng, out, cuts, chords, depth + 1);
    true
}

/// Farmland: the patch in irregular fields lying along its long way, side against side, their sides bent as the
/// open country's are (`country::cells`, `country::bend`) and the patch's own edge drawn in unevenly, so none
/// leaves it; one plot in five gets a farmhouse on its longest side. The plots go to `out` with `class` (0: always
/// kept; one with its farmhouse on it is too), which fields the belt keeps chosen once all are known
/// (`build_town`); `houses` off: open ground past the farmland, fields only. (Of the patch and the world's place
/// alone: a town turned into one made by hand lays the same plots again, `hand::convert`.)
pub(super) fn farm(site: &Site, block: &[P], rng: &mut Pcg32, l: &mut Layout, out: &mut Vec<(Vec<P>, u8)>, class: u8, houses: bool) {
    let spread = rng.next_f64();
    let seed = country::field_seed(site.t0);
    let mid = centroid(block);
    // (A track round the patch, in the green its fields leave: kept where they are, `tracks::settle`.)
    l.tracks.push(block.iter().chain(block.first()).copied().collect());
    for plot in country::cells(block, obb(block).axis, 48_000.0 * (1.0 + spread), 1.5, rng) {
        let f = country::bent(seed, &plot, site.center, &|p| 0.7 * smoothstep_f(0.0, 190.0, outline_dist(block, p)));
        let f: Vec<P> = clean(&f.iter().map(|&p| lerp(p, mid, 0.02 + 0.05 * (1.0 + country::ripple(seed, add(p, site.center))))).collect::<Vec<P>>());
        if f.len() < 3 || area(&f).abs() < 2_000.0 || site.wet(centroid(&f)) || !site.dry_outline(&f, 8.0) || site.grade(&f) > 0.08 {
            continue;
        }
        let mut housed = false;
        if houses && rng.next_f64() < 0.2 {
            // (By the side as it was before it was bent.)
            let m = plot.len();
            let e = (0..m).max_by(|&x, &y| dist(plot[x], plot[(x + 1) % m]).total_cmp(&dist(plot[y], plot[(y + 1) % m]))).unwrap_or(0);
            let (a, b) = (plot[e], plot[(e + 1) % m]);
            let u = mul(sub(b, a), 1.0 / dist(a, b).max(1e-9));
            let mut inward = [-u[1], u[0]];
            if dot(inward, sub(centroid(&plot), a)) < 0.0 {
                inward = mul(inward, -1.0);
            }
            let (w, dp) = (rng.range(52.0, 65.0), rng.range(26.0, 39.0));
            let house = rect(add(add(a, mul(u, 0.5 * dist(a, b))), mul(inward, 0.5 * dp + 34.0)), u, w, dp);
            if house.iter().all(|p| contains(&f, *p)) && site.buildable(&house) {
                let pad = site.pad(&house);
                l.buildings.push(Building { poly: house, ward: Ward::Farm, func: None, residential: 5, name: None, floors: 1, pad_ft: pad, structure: Structure::Roofed, roof: None, tint: None, material: None, shape: None, shade: None, id: 0, parts: Vec::new(), keep: None, deck: None });
                housed = true;
            }
        }
        out.push((f, if housed { 0 } else { class }));
    }
}

/// A park on `block` (local ft) with the ground it is planned on: every `PARK_GROUND_FT` over its
/// bounds (on the world's grid of that spacing, so a corner moved changes no sample).
pub(super) fn park(site: &Site, block: &[P], kind: ParkKind, fronts: Vec<bool>, key: u64) -> Park {
    let (x0, y0, x1, y1) = block.iter().fold((f64::MAX, f64::MAX, f64::MIN, f64::MIN), |a, p| (a.0.min(p[0]), a.1.min(p[1]), a.2.max(p[0]), a.3.max(p[1])));
    let s = PARK_GROUND_FT;
    let snap = |v: f64, c: f64| crate::core::floor((v + c) / s) * s - c;
    let origin = [snap(x0, site.center[0]), snap(y0, site.center[1])];
    let (nx, ny) = (((x1 - origin[0]) / s) as usize + 2, ((y1 - origin[1]) / s) as usize + 2);
    let pts: Vec<P> = (0..ny).flat_map(|j| (0..nx).map(move |i| [origin[0] + i as f64 * s, origin[1] + j as f64 * s])).collect();
    // (Wet: on the water or by a river, whose valley the drawn ground cuts otherwise than planned.)
    let ground = ParkGround {
        origin,
        nx,
        ny,
        h: pts.iter().map(|&p| site.height(p) as f32).collect(),
        wet: pts.iter().map(|&p| site.wet_or_near(p, 80.0)).collect(),
        water: pts.iter().map(|&p| site.wet(p)).collect(),
    };
    Park { pts: block.to_vec(), kind, fronts, ground, key, cemetery: None, spot: places::Spot::None }
}

fn smoothstep_f(e0: f64, e1: f64, x: f64) -> f64 {
    crate::core::noise::hermite(((x - e0) / (e1 - e0).max(1e-9)).clamp(0.0, 1.0))
}

/// Level dry ground everywhere (`qa_fill`).
struct Level;

impl Ground for Level {
    fn buildable(&self, _: &[P]) -> bool {
        true
    }
    fn pad(&self, _: &[P]) -> f32 {
        0.0
    }
    fn height(&self, _: P) -> f64 {
        0.0
    }
    fn wet(&self, _: P) -> bool {
        false
    }
    fn near_water(&self, _: P, _: f64) -> bool {
        false
    }
}

/// QA entry for `towncheck fills`; generation never calls it. `region` (town-local ft) filled
/// through `Block::Region` as a hand-laid block is: `ward`'s lots fronting `fronts`, its `District`
/// rolled from `seed` and its lots cut by a stream of its own, on level dry ground in a town of
/// `tier`. Returns the buildings' outlines and the alleys cut (centre lines; a town's only).
pub fn qa_fill(region: &[Shape], fronts: &[Front], ward: Ward, seed: u64, tier: Tier) -> (Vec<Vec<P>>, Vec<(P, P)>) {
    let dp = District::roll(ward, seed);
    let mut rng = Pcg32::new(seed, 47);
    let mut l = Layout::empty(0, [0.0, 0.0], 0.0, tier);
    build_block(&Level, Block::Region(region), fronts, ward, &dp, &mut rng, &mut l, None);
    let alleys = l.roads.iter().filter(|r| r.0.len() == 2).map(|r| (r.0[0], r.0[1])).collect();
    (l.buildings.into_iter().map(|b| b.poly).collect(), alleys)
}
