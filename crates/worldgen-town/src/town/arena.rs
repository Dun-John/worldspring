//! A big city's arena: every metropolis has one, about one city in three (`place`). It clears the homes of part of a
//! block in a common, military or poor ward as a monastery does (`palace::clear_ground`), never by the main square or
//! the castle; an oval of stone or mudbrick in the south and the dry lands, an eight-sided ring of timber or banked
//! earth elsewhere. What is inside it: `interior::arena`.

use super::*;
use crate::t0::settle::Tier;

/// The share of cities with an arena.
const CITY_ARENAS: f64 = 1.0 / 3.0;
/// Its footprint (squares), best first: a metropolis' and a city's.
const GRAND: [(usize, usize); 6] = [(30, 24), (28, 22), (26, 20), (24, 19), (22, 18), (20, 16)];
const CITY: [(usize, usize); 3] = [(22, 18), (21, 17), (20, 16)];
/// The blocks tried: a city gives up after a few, a metropolis looks further.
const BLOCKS: [usize; 2] = [4, 24];
/// Its walls keep this far from the middle of the main square and of a castle (ft).
const OFF_CENTER: f64 = 260.0;

/// Whether a building is an arena standing on ground it cleared (`Layout::grounds`), not one put down by hand.
pub fn is_arena(l: &Layout, b: &Building) -> bool {
    b.func.is_some_and(|f| CATALOG[f as usize].key == "arena") && l.grounds.iter().any(|g| g.0 == b.id)
}

/// Whether settlement `s` is to have one.
fn wanted(s: &Settlement) -> bool {
    match s.tier {
        Tier::Metropolis => true,
        Tier::City => unit(hash2(s.seed, 0xa2e_4a, 1)) < CITY_ARENAS,
        _ => false,
    }
}

/// The arena of layout `l` (local ft, its buildings numbered, its palaces grown): one home of a block becomes it, the
/// homes under its footprint go. A city where no block holds one goes without.
pub(super) fn place(site: &Site, s: &Settlement, l: &mut Layout) {
    let Some(fi) = catalog::index_of("arena").filter(|_| wanted(s)) else { return };
    let metropolis = s.tier == Tier::Metropolis;
    let home = |b: &Building| b.func.is_none() && b.keep.is_none() && b.parts.is_empty() && b.structure == Structure::Roofed && b.poly.len() >= 3;
    let rank = |w: Ward| match w {
        Ward::Common => Some(0u8),
        Ward::Military => Some(1),
        Ward::Slum => Some(2),
        Ward::Craft if metropolis => Some(3),
        _ => None,
    };
    let clear = |c: P| dist(c, [0.0, 0.0]) > OFF_CENTER && l.castles.iter().all(|k| dist(c, k.0) > OFF_CENTER) && l.plazas.first().is_none_or(|p| dist(c, centroid(&p.pts)) > OFF_CENTER);
    // The home nearest the middle of each block of a fitting ward, the biggest blocks of the best wards first.
    let homes: Vec<(usize, P)> = l.buildings.iter().enumerate().filter(|(_, b)| home(b) && rank(b.ward).is_some()).map(|(i, b)| (i, centroid(&b.poly))).filter(|h| clear(h.1)).collect();
    let least = 1.15 * 25.0 * (20 * 16) as f64;
    let mut picks: Vec<(u8, f64, usize)> = Vec::new();
    for block in &l.blocks {
        let size = area(block).abs();
        if size < least {
            continue;
        }
        let (bb, mid) = (geom::bbox(block), centroid(block));
        let inside = |c: P| c[0] >= bb[0] && c[0] <= bb[2] && c[1] >= bb[1] && c[1] <= bb[3] && contains(block, c);
        if let Some(&(i, _)) = homes.iter().filter(|h| inside(h.1)).min_by(|a, b| dist(a.1, mid).total_cmp(&dist(b.1, mid)).then(a.0.cmp(&b.0))) {
            picks.push((rank(l.buildings[i].ward).unwrap_or(9), size, i));
        }
    }
    picks.sort_by(|a, b| a.0.cmp(&b.0).then(b.1.total_cmp(&a.1)).then(a.2.cmp(&b.2)));
    let sizes: Vec<(usize, usize)> = if metropolis { &GRAND[..] } else { &CITY[..] }.iter().flat_map(|&(w, d)| [(w, d), (d, w)]).collect();
    for &(_, _, i) in picks.iter().take(BLOCKS[metropolis as usize]) {
        let p = l.buildings[i].clone();
        let Some((taken, rect)) = palace::clear_ground(site, l, &p, geom::obb(&p.poly).axis, area(&p.poly) > 0.0, [0.0, 0.0], &[], &sizes, true) else { continue };
        palace::cut_alleys(l, &rect);
        l.grounds.push((p.id, rect.clone()));
        let gone: Vec<u32> = taken.iter().map(|&k| l.buildings[k].id).filter(|&id| id != p.id).collect();
        let b = &mut l.buildings[i];
        (b.func, b.floors, b.residential) = (Some(fi as u16), 1, 0);
        b.pad_ft = site.pad(&rect);
        b.poly = ring(&rect, l.culture);
        let mut namer = Namer::new(hash2(s.seed, 0xa2e_4a, 2));
        let mut loc = Locale::beside(s.culture as usize, l.buildings.iter().filter_map(|b| b.name.as_deref()));
        l.buildings[i].name = business_name(&CATALOG[fi], &mut namer, &mut loc, Some(p.ward));
        l.buildings.retain(|b| !gone.contains(&b.id));
        return;
    }
}

/// An arena's outline in rectangle `r`: an oval of sixteen sides in the south and the dry lands, else eight sides.
fn ring(r: &[P], culture: u8) -> Vec<P> {
    let mid = geom::mean(r);
    let (a, b) = (mul(sub(r[1], r[0]), 0.5), mul(sub(r[3], r[0]), 0.5));
    // (Each corner cut at these points along and across its quarter, as shares of the half sides.)
    let cut: &[P] = if matches!(culture % 5, 2 | 3) { &[[1.0, 0.30], [0.90, 0.64], [0.64, 0.90], [0.30, 1.0]] } else { &[[1.0, 0.58], [0.62, 1.0]] };
    let mut out = Vec::with_capacity(4 * cut.len());
    for (sx, sy) in [(1.0, 1.0), (-1.0, 1.0), (-1.0, -1.0), (1.0, -1.0)] {
        let quarter = cut.iter().map(|c| add(mid, add(mul(a, sx * c[0]), mul(b, sy * c[1]))));
        if sx * sy > 0.0 { out.extend(quarter) } else { out.extend(quarter.rev()) }
    }
    out
}
