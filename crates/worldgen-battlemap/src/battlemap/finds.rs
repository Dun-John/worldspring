//! The wild's rare finds (biome dressing, 0.67): a fairy ring in a forest glade, a hunter's hide at a grove's
//! edge, a mossy nurse log, an idol head among broken walls, a lone ancient oak, a savanna's termite mounds or
//! watering hole, a desert's hoodoos or giant ribcage, a lily-pad raft or drowned statue on a swamp's water, a
//! chest frozen in the ice, and the like, about one a screen or two. A watering hole or an oasis carves a small
//! round pond of real water (`carve_pond`); a hag's hut stands on a dry hummock in a swamp, a real
//! building (`interior::hut`: its place and footprint the cell's alone, so its interior agrees).
//!
//! One candidate per `CELL` x `CELL` squares of a global lattice (keyed by seed and cell, jittered), kept by
//! its biome's chance. A find stands wholly in the chunk holding its middle, its clearing well in from the
//! chunk's edges (`EDGE`, past any crown leaning in from the next chunk), so every decision about it is that
//! chunk's alone and no seam cuts one. It clears the land's own scatter off its footprint.

use super::*;

/// Side of a find's lattice cell (squares).
pub(super) const CELL: f64 = crate::interior::hut::FIND_CELL;
/// Room kept between a find's footprint and its chunk's edges (squares): more than the widest crown of the
/// scatter leaning in from the next chunk.
const EDGE: f64 = 5.0;
/// Steepest ground a find takes (`slope`).
const STEEP: f64 = 0.6;
/// Slope of the rising ground above avalanche debris (a mountain's battlemap relief is gentle).
const RISE: f64 = 0.3;

#[derive(Clone, Copy, PartialEq)]
enum Find {
    FairyRing,
    HunterHide,
    Camp,
    Stone,
    NurseLog,
    MossBoulder,
    Idol,
    CorpseFlower,
    Warren,
    AncientOak,
    StoneRing,
    Cart,
    Cairn,
    Kurgan,
    Termites,
    WateringHole,
    Skeleton,
    HollowOak,
    Ribcage,
    Hoodoos,
    Shrubs,
    Antlers,
    PrayerCairn,
    Avalanche,
    LilyRaft,
    DrownedStatue,
    WarpedStones,
    PetrifiedTree,
    FrozenChest,
    Oasis,
    HagHut,
}

impl Find {
    /// Whether it lies on a swamp's water, not on dry ground.
    #[inline]
    fn wet(self) -> bool {
        matches!(self, Find::LilyRaft | Find::DrownedStatue)
    }

    /// The pond it carves (radius, squares), if any.
    #[inline]
    fn pond(self) -> Option<f64> {
        match self {
            Find::WateringHole => Some(1.9),
            Find::Oasis => Some(2.0),
            _ => None,
        }
    }
}

/// A biome's chance of keeping a candidate, and its finds with their weights.
fn finds(b: Biome) -> (f64, &'static [(Find, u32)]) {
    use Find::*;
    match b {
        Biome::TemperateForest => (0.25, &[(FairyRing, 3), (HunterHide, 3), (Camp, 2), (Stone, 2), (HollowOak, 2)]),
        Biome::TemperateRainforest => (0.25, &[(NurseLog, 3), (MossBoulder, 2)]),
        Biome::Jungle => (0.25, &[(Idol, 2), (CorpseFlower, 3)]),
        Biome::Grassland => (0.25, &[(Warren, 3), (AncientOak, 2), (StoneRing, 2), (Cart, 2), (Cairn, 2)]),
        Biome::Steppe => (0.15, &[(Kurgan, 2), (Cairn, 3)]),
        Biome::Savanna => (0.25, &[(Termites, 3), (WateringHole, 2), (Skeleton, 2)]),
        Biome::HotDesert => (0.25, &[(Ribcage, 2), (Hoodoos, 3), (Shrubs, 3), (Oasis, 2)]),
        Biome::ColdDesert | Biome::Tundra => (0.25, &[(Antlers, 1)]),
        Biome::Alpine => (0.25, &[(PrayerCairn, 3), (Avalanche, 2)]),
        // (Most candidates miss its water, so a higher chance.)
        Biome::Swamp => (0.7, &[(LilyRaft, 3), (DrownedStatue, 2), (HagHut, 2)]),
        Biome::Blight => (0.25, &[(WarpedStones, 1)]),
        Biome::Volcanic | Biome::Ashland => (0.25, &[(PetrifiedTree, 1)]),
        Biome::Ice => (0.2, &[(FrozenChest, 1)]),
        _ => (0.0, &[]),
    }
}

/// A find's reach round its middle (squares): its pieces and the clearing kept round them.
fn reach(f: Find) -> f64 {
    use Find::*;
    match f {
        FairyRing => 3.4,
        // (And a small glade round it.)
        HunterHide => 2.9,
        Camp => 3.0,
        Stone => 2.4,
        NurseLog => 3.3,
        MossBoulder => 1.6,
        Idol => 4.7,
        CorpseFlower => 2.2,
        Warren => 2.0,
        // (Its crown and a ring of open grass round it.)
        AncientOak => 6.0,
        StoneRing => 5.3,
        Cart => 1.9,
        // (Kept clear of the scatter's rock piles, so it reads as made.)
        Cairn => 2.6,
        Kurgan => 4.6,
        Termites => 4.0,
        // (Its pond, the rim drawn round it and reeds.)
        WateringHole => 4.0,
        Skeleton => 3.6,
        // (Its crown and a small glade round it.)
        HollowOak => 5.6,
        Ribcage => 3.2,
        Hoodoos => 5.4,
        Shrubs => 3.2,
        // (And a cairn beside it, sometimes.)
        Antlers => 4.4,
        PrayerCairn => 3.6,
        Avalanche => 3.2,
        // (Its water: every square of it a swamp's.)
        LilyRaft => 1.3,
        DrownedStatue => 2.0,
        WarpedStones => 2.4,
        PetrifiedTree => 3.0,
        FrozenChest => 3.0,
        // (Its pond, the grass ring and palms round it.)
        Oasis => 5.0,
        // (The hut, its fire, rack and bones.)
        HagHut => 4.6,
    }
}

/// A piece of a find: its kind, place from the middle (squares), scale, look and turn (NaN: any).
type Piece = (Kind, f64, f64, f64, u8, f64);

/// A find's pieces round its middle.
fn pieces(f: Find, rng: &mut Pcg32, look: u8) -> Vec<Piece> {
    use std::f64::consts::TAU;
    let mut v: Vec<Piece> = Vec::new();
    let polar = |a: f64, d: f64| (libm::cos(a) * d, libm::sin(a) * d);
    match f {
        Find::FairyRing => v.push((Kind::FairyRing, 0.0, 0.0, 1.2, look, f64::NAN)),
        Find::HunterHide => v.push((Kind::HunterHide, 0.0, 0.0, 1.3, look, f64::NAN)),
        Find::Camp => {
            v.push((Kind::Campfire, 0.0, 0.0, 1.0, look8(rng), f64::NAN));
            let a0 = rng.range(0.0, TAU);
            let beds = 1 + rng.below(2) as usize;
            for i in 0..beds {
                let (x, y) = polar(a0 + i as f64 * rng.range(0.9, 1.5), rng.range(1.5, 1.9));
                v.push((Kind::Bedroll, x, y, 1.0, look8(rng), f64::NAN));
            }
            let (x, y) = polar(a0 + std::f64::consts::PI + rng.range(-0.5, 0.5), 2.0);
            v.push((Kind::Firewood, x, y, 1.0, look8(rng), f64::NAN));
        }
        Find::Stone => v.push((Kind::StandingStone, 0.0, 0.0, rng.range(2.0, 2.4), look8(rng), f64::NAN)),
        Find::NurseLog => v.push((Kind::NurseLog, 0.0, 0.0, 1.0, look, f64::NAN)),
        Find::MossBoulder => v.push((Kind::MossBoulder, 0.0, 0.0, rng.range(0.95, 1.15), look, f64::NAN)),
        Find::Idol => {
            v.push((Kind::IdolHead, 0.0, 0.0, 1.0, look, f64::NAN));
            // The broken walls of what stood round it: two or three sides of a square,
            // low lines of rubble, with breaches, the open end crumbled.
            let half = rng.range(2.7, 3.1);
            let turn = rng.range(0.0, TAU);
            let (cs, sn) = (libm::cos(turn), libm::sin(turn));
            let corner = |i: usize| [[-half, -half], [half, -half], [half, half], [-half, half]][i % 4];
            let (s0, sides) = (rng.below(4) as usize, 2 + rng.below(2) as usize);
            for side in s0..s0 + sides {
                let (a, e) = (corner(side), corner(side + 1));
                // (Tumbled footings: rubble about a square apart along the side, with gaps.)
                let len = 2.0 * half;
                let m = crate::core::round(len) as usize;
                for st in 0..m {
                    let worn = side + 1 == s0 + sides && st + 1 + rng.below(3) as usize > m;
                    if worn || rng.next_f64() < 0.2 {
                        continue;
                    }
                    let t = (st as f64 + 0.5 + rng.range(-0.2, 0.2)) / m as f64;
                    let off = rng.range(-0.25, 0.25);
                    let (dx, dy) = ((e[0] - a[0]) / len, (e[1] - a[1]) / len);
                    let (x, y) = (a[0] + (e[0] - a[0]) * t - dy * off, a[1] + (e[1] - a[1]) * t + dx * off);
                    let (kind, sc) = if rng.below(3) == 0 { (Kind::Boulder, rng.range(0.5, 0.8)) } else { (Kind::RockPile, rng.range(0.8, 1.3)) };
                    v.push((kind, x * cs - y * sn, x * sn + y * cs, sc, look8(rng), rng.range(0.0, TAU)));
                }
            }
        }
        Find::CorpseFlower => {
            let n = 1 + rng.below(3) as usize;
            let a0 = rng.range(0.0, TAU);
            for i in 0..n {
                let (x, y) = if i == 0 { (0.0, 0.0) } else { polar(a0 + i as f64 * 2.4, rng.range(1.1, 1.6)) };
                v.push((Kind::CorpseFlower, x, y, rng.range(0.85, 1.1), (look + i as u8) & 3, f64::NAN));
            }
        }
        Find::Warren => v.push((Kind::Warren, 0.0, 0.0, 1.0, look, f64::NAN)),
        Find::AncientOak => v.push((Kind::AncientOak, 0.0, 0.0, 1.0, look, f64::NAN)),
        Find::StoneRing => {
            // (A ring of big boulders; a lone stone is a megalith, some 6 ft long.)
            let n = 6 + rng.below(4) as usize;
            let rad = rng.range(3.2, 4.0);
            let a0 = rng.range(0.0, TAU);
            for i in 0..n {
                let (x, y) = polar(a0 + (i as f64 + rng.range(-0.15, 0.15)) * TAU / n as f64, rad);
                v.push((Kind::Boulder, x, y, rng.range(1.6, 2.2), look8(rng), f64::NAN));
            }
        }
        Find::Cart => v.push((Kind::Cart, 0.0, 0.0, 1.0, look8(rng), f64::NAN)),
        Find::Cairn => v.push((Kind::Cairn, 0.0, 0.0, rng.range(1.7, 2.1), look8(rng), f64::NAN)),
        Find::Kurgan => v.push((Kind::Kurgan, 0.0, 0.0, rng.range(0.85, 1.15), look8(rng), f64::NAN)),
        Find::Termites => {
            // Often two to four together, a mound's width or two apart.
            let n = if rng.below(3) == 0 { 1 } else { 2 + rng.below(3) as usize };
            let mut at: Vec<(f64, f64)> = vec![(0.0, 0.0)];
            for _ in 0..24 {
                if at.len() >= n {
                    break;
                }
                let (x, y) = polar(rng.range(0.0, TAU), rng.range(1.9, 3.0));
                if at.iter().all(|&(px, py)| (px - x) * (px - x) + (py - y) * (py - y) > 1.9 * 1.9) {
                    at.push((x, y));
                }
            }
            for (i, (x, y)) in at.into_iter().enumerate() {
                let s = if i == 0 { rng.range(1.0, 1.15) } else { rng.range(0.7, 1.0) };
                v.push((Kind::TermiteMound, x, y, s, (look + i as u8) & 3, f64::NAN));
            }
        }
        Find::WateringHole => {
            // (Its rim drawn round the carved pond: the drawing's water's edge at 0.56 of its radius.)
            v.push((Kind::WateringHole, 0.0, 0.0, 1.25, look, f64::NAN));
            // Reeds round a part of its rim.
            let a0 = rng.range(0.0, TAU);
            let n = 3 + rng.below(4) as usize;
            for i in 0..n {
                let (x, y) = polar(a0 + (i as f64 - n as f64 / 2.0) * 0.38 + rng.range(-0.1, 0.1), rng.range(2.0, 2.5));
                v.push((Kind::Reeds, x, y, rng.range(0.8, 1.1), look8(rng), f64::NAN));
            }
        }
        Find::Skeleton => {
            v.push((Kind::BeastSkeleton, 0.0, 0.0, 1.0, look, f64::NAN));
            let a0 = rng.range(0.0, TAU);
            for i in 0..1 + rng.below(3) as usize {
                let (x, y) = polar(a0 + i as f64 * 1.3, rng.range(2.3, 3.0));
                v.push((Kind::Bones, x, y, rng.range(0.8, 1.1), look8(rng), f64::NAN));
            }
            let a1 = rng.range(0.0, TAU);
            for i in 0..2 + rng.below(3) as usize {
                let (x, y) = polar(a1 + i as f64 * 1.1, rng.range(1.6, 3.0));
                v.push((Kind::TallGrass, x, y, rng.range(0.8, 1.05), look8(rng), f64::NAN));
            }
        }
        Find::HollowOak => v.push((Kind::HollowOak, 0.0, 0.0, 1.0, look, f64::NAN)),
        Find::Ribcage => v.push((Kind::GiantRibcage, 0.0, 0.0, rng.range(0.9, 1.1), look, f64::NAN)),
        Find::Hoodoos | Find::Shrubs => {
            // Hoodoos often two or three together; shrubs two to four in a clump.
            let (kind, n, gap, far) = if f == Find::Hoodoos {
                (Kind::Hoodoo, if rng.below(4) == 0 { 1 } else { 2 + rng.below(2) as usize }, 2.6, 3.4)
            } else {
                (Kind::DesertShrub, 2 + rng.below(3) as usize, 1.5, 2.2)
            };
            let mut at = [(0.0, 0.0); 4];
            let mut m = 1;
            for _ in 0..24 {
                if m >= n {
                    break;
                }
                let (x, y) = polar(rng.range(0.0, TAU), rng.range(gap, far));
                if at[..m].iter().all(|&(px, py)| (px - x) * (px - x) + (py - y) * (py - y) > gap * gap) {
                    at[m] = (x, y);
                    m += 1;
                }
            }
            for (i, &(x, y)) in at[..m].iter().enumerate() {
                let s = if f == Find::Hoodoos { if i == 0 { rng.range(1.45, 1.6) } else { rng.range(1.3, 1.5) } } else if i == 0 { rng.range(1.0, 1.1) } else { rng.range(0.75, 1.0) };
                v.push((kind, x, y, s, (look + i as u8) & 3, f64::NAN));
            }
        }
        Find::Antlers => {
            v.push((Kind::AntlerPile, 0.0, 0.0, rng.range(1.6, 1.8), look, f64::NAN));
            if rng.below(5) < 2 {
                let (x, y) = polar(rng.range(0.0, TAU), rng.range(2.8, 3.2));
                v.push((Kind::Cairn, x, y, rng.range(1.5, 1.7), look8(rng), f64::NAN));
            }
        }
        Find::PrayerCairn => v.push((Kind::PrayerCairn, 0.0, 0.0, rng.range(1.55, 1.7), look, f64::NAN)),
        Find::Avalanche => v.push((Kind::AvalancheDebris, 0.0, 0.0, rng.range(0.95, 1.15), look, f64::NAN)),
        Find::LilyRaft => {
            v.push((Kind::LilyRaft, 0.0, 0.0, rng.range(0.9, 1.1), look, f64::NAN));
            if rng.below(2) == 0 {
                let (x, y) = polar(rng.range(0.0, TAU), 0.9);
                v.push((Kind::LilyRaft, x, y, rng.range(0.55, 0.75), (look + 1) & 3, f64::NAN));
            }
        }
        Find::DrownedStatue => v.push((Kind::DrownedStatue, 0.0, 0.0, rng.range(1.45, 1.6), look, f64::NAN)),
        Find::WarpedStones => v.push((Kind::WarpedStones, 0.0, 0.0, rng.range(0.95, 1.1), look, f64::NAN)),
        Find::PetrifiedTree => v.push((Kind::PetrifiedTree, 0.0, 0.0, rng.range(0.9, 1.05), look, f64::NAN)),
        Find::FrozenChest => v.push((Kind::FrozenChest, 0.0, 0.0, rng.range(1.35, 1.45), look, f64::NAN)),
        Find::Oasis => {
            // (Its grass ring round the carved pond: the drawing's water's edge at 0.58 of its radius.)
            v.push((Kind::Oasis, 0.0, 0.0, 1.3, look, f64::NAN));
            // Palms round it, two to four, bunched on a side.
            let a0 = rng.range(0.0, TAU);
            let n = 2 + rng.below(3) as usize;
            for i in 0..n {
                let (x, y) = polar(a0 + i as f64 * rng.range(0.7, 1.2), rng.range(3.3, 3.8));
                v.push((Kind::TreePalm, x, y, rng.range(0.85, 1.05), look8(rng), f64::NAN));
            }
        }
        // (The hut is a building, its things round it by its door: `hag_props`.)
        Find::HagHut => {}
    }
    v
}

/// What stands round a hag's hut (squares from its middle): a fire before its door, a drying rack,
/// firewood, old bones and toadstools.
fn hag_props(hut: &crate::interior::hut::Hut, rng: &mut Pcg32) -> Vec<Piece> {
    let mut v: Vec<Piece> = Vec::new();
    let a0 = libm::atan2(hut.door[1], hut.door[0]);
    // (Out from its walls the way of `a` by `d` squares.)
    let polar = |a: f64, d: f64| {
        let r = hut.wall_at(a) / SQUARE_FT + d;
        (r * libm::cos(a), r * libm::sin(a))
    };
    let (x, y) = polar(a0, 1.4);
    v.push((Kind::Campfire, x, y, 1.0, look8(rng), f64::NAN));
    let (x, y) = polar(a0 + rng.range(1.7, 2.3), 1.0);
    v.push((Kind::NetRack, x, y, 0.8, look8(rng), f64::NAN));
    let (x, y) = polar(a0 - rng.range(1.6, 2.1), 0.8);
    v.push((Kind::Firewood, x, y, 0.9, look8(rng), f64::NAN));
    for i in 0..1 + rng.below(2) as usize {
        let (x, y) = polar(a0 + 0.6 + i as f64 * 0.7, rng.range(1.0, 1.4));
        v.push((Kind::Bones, x, y, rng.range(0.8, 1.0), look8(rng), f64::NAN));
    }
    let (x, y) = polar(a0 + std::f64::consts::PI + rng.range(-0.4, 0.4), rng.range(0.9, 1.3));
    v.push((Kind::Mushrooms, x, y, rng.range(0.8, 1.0), look8(rng), f64::NAN));
    v
}

/// Raises a hag's hut on its squares (those whose middles its walls hold), as a layout's building is
/// raised: its roof's outline and look, the roof's height over the ground (`roof_lift`), its squares'
/// level kept at the roof's as a building's are (`bed`: the halo's heights enforcement restores).
fn raise_hut(c: &mut Chunk, t0: &T0, bed: &mut [f32], hut: &crate::interior::hut::Hut, ox: f64, oy: f64, sea: f64) {
    let (l, b) = hut.layout(t0);
    let id = (c.building_polys.len() + 1).min(u16::MAX as usize) as u16;
    let local: Vec<[f32; 2]> = b.poly.iter().map(|p| [((p[0] - ox) / SQUARE_FT) as f32, ((p[1] - oy) / SQUARE_FT) as f32]).collect();
    c.buildings.push((l.index, b.id));
    c.building_polys.push((local, b.floors, roof_byte(&b, false), 0, look_bytes(&l, &b)));
    c.building_parts.push(Vec::new());
    let top = b.pad_ft + STOREY_FT * b.floors as f32;
    let r = crate::core::ceil(crate::interior::hut::HUT_R_FT / SQUARE_FT) as i64 + 1;
    let (cx, cy) = (crate::core::floor((hut.center[0] - ox) / SQUARE_FT) as i64, crate::core::floor((hut.center[1] - oy) / SQUARE_FT) as i64);
    for y in cy - r..=cy + r {
        for x in cx - r..=cx + r {
            if x < 0 || y < 0 || x >= SQ as i64 || y >= SQ as i64 || !crate::town::geom::contains(&b.poly, [ox + (x as f64 + 0.5) * SQUARE_FT, oy + (y as f64 + 0.5) * SQUARE_FT]) {
                continue;
            }
            let (k, h) = (y as usize * SQ + x as usize, (y as usize + 1) * HS + x as usize + 1);
            (c.building[k], c.surface[k]) = (id, Surface::Roof);
            c.roof_lift[h] = top - c.halo_height[h];
            (c.halo_height[h], c.height[k], bed[h]) = (top, top, top);
            c.tier[k] = crate::core::floor((top as f64 - sea) / TIER_FT) as i16;
        }
    }
}

/// A random look of an older kind (its variant byte, as the scatter's).
fn look8(rng: &mut Pcg32) -> u8 {
    (rng.next_u32() >> 8) as u8 & 7
}

#[inline]
fn dist(dx: f64, dy: f64) -> f64 {
    crate::core::sqrt(dx * dx + dy * dy)
}

/// A thing's reach over the ground round its middle (squares): a tall thing's drawn crown, else its footprint.
fn spread(o: &Object) -> f64 {
    let i = info(o.kind as u16);
    i.radius as f64 * o.scale as f64 * if i.height_ft >= 5.0 { 1.28 } else { 1.0 }
}

/// Carves a find's pond of radius `rp` (squares) round (px, py): a still pool at the lowest ground of its
/// footprint, shelving 1.5 ft a square to 2.5 ft deep, its banks rising as much a square from the rim and
/// eased out to the ground over `BAND` squares (as a park's pond: the water's level held a square past
/// the rim, so the water drawn between squares meets the ground along a round rim, not in steps). Touches
/// only its footprint; pushes its water and the two squares round it (on the `HS`² grid) to `wet`.
fn carve_pond(c: &mut Chunk, px: f64, py: f64, rp: f64, sea: f64, wet: &mut Vec<usize>) {
    const BAND: f64 = 2.0;
    const SHELF: f64 = 1.5;
    let ro = rp + BAND;
    let ri = crate::core::ceil(ro) as i64;
    let (cx, cy) = (crate::core::floor(px) as i64, crate::core::floor(py) as i64);
    let mut sq: Vec<(usize, f64)> = Vec::new();
    for y in cy - ri..=cy + ri {
        for x in cx - ri..=cx + ri {
            let d = dist(x as f64 + 0.5 - px, y as f64 + 0.5 - py);
            if d <= ro {
                sq.push((y as usize * SQ + x as usize, d));
            }
        }
    }
    let level = sq.iter().map(|&(q, _)| c.height[q] as f64).fold(f64::MAX, f64::min);
    for (q, d) in sq {
        let ground = if d < rp {
            level - (SHELF * (rp - d)).min(2.5)
        } else {
            let t = (d - rp) / BAND;
            let s = t * t * (3.0 - 2.0 * t);
            (level + SHELF * (d - rp)) * (1.0 - s) + c.height[q] as f64 * s
        };
        let w = if d <= rp + 1.0 { level } else { (c.water_level[q] as f64).min(ground - 4.0) };
        let h = (q / SQ + 1) * HS + q % SQ + 1;
        (c.height[q], c.water_level[q], c.halo_height[h], c.halo_water[h]) = (ground as f32, w as f32, ground as f32, w as f32);
        c.tier[q] = crate::core::floor((ground - sea) / TIER_FT) as i16;
        if w > ground {
            c.surface[q] = Surface::Shallow;
        }
        if d <= rp + 2.0 {
            wet.push(h);
        }
    }
}

/// A lattice cell's candidate site (global squares), as `place_finds` draws it: where the game trails meet
/// (`trails`), so a find stands at a trail's end.
pub(super) fn site(seed: u64, lx: i64, ly: i64) -> [f64; 2] {
    let mut rng = Pcg32::new(hash2(hash2(seed, 0xf1d5, 67), lx, ly), 11);
    let px = (lx as f64 + 0.1 + 0.8 * rng.next_f64()) * CELL;
    [px, (ly as f64 + 0.1 + 0.8 * rng.next_f64()) * CELL]
}

/// Lays the finds whose middles are in this chunk, after the land's scatter (`place_objects`); returns the
/// squares of their ponds and the ground by them (`HS`² grid, `carve_pond`).
#[allow(clippy::too_many_arguments)]
pub(super) fn place_finds(c: &mut Chunk, t0: &T0, bed: &mut [f32], biome: &[Biome], slope: &[f64], keep: &Keep, hedges: &[([f64; 2], [f64; 2])], seed: u64, gsx: i64, gsy: i64, sea: f64) -> Vec<usize> {
    let mut wet_h: Vec<usize> = Vec::new();
    let fseed = hash2(seed, 0xf1d5, 67);
    let (lx0, ly0) = (crate::core::floor(gsx as f64 / CELL) as i64, crate::core::floor(gsy as f64 / CELL) as i64);
    let (lx1, ly1) = (crate::core::floor((gsx + SQ as i64) as f64 / CELL) as i64, crate::core::floor((gsy + SQ as i64) as f64 / CELL) as i64);
    // Finds laid so far (middle, reach): no two overlap.
    let mut laid: Vec<(f64, f64, f64)> = Vec::new();
    for ly in ly0..=ly1 {
        for lx in lx0..=lx1 {
            let h = hash2(fseed, lx, ly);
            let mut rng = Pcg32::new(h, 11);
            let px = (lx as f64 + 0.1 + 0.8 * rng.next_f64()) * CELL - gsx as f64;
            let py = (ly as f64 + 0.1 + 0.8 * rng.next_f64()) * CELL - gsy as f64;
            if px < 0.0 || py < 0.0 || px >= SQ as f64 || py >= SQ as f64 {
                continue;
            }
            let k = crate::core::floor(py) as usize * SQ + crate::core::floor(px) as usize;
            let b = biome[k];
            let (chance, table) = finds(b);
            if table.is_empty() || rng.next_f64() >= chance {
                continue;
            }
            let total: u32 = table.iter().map(|t| t.1).sum();
            let mut pick = rng.below(total);
            let f = table.iter().find(|t| if pick < t.1 { true } else { pick -= t.1; false }).map_or(table[0].0, |t| t.0);
            let r = reach(f);
            // Wholly in this chunk, well in from its edges.
            let m = r + EDGE;
            if px < m || py < m || px > SQ as f64 - m || py > SQ as f64 - m {
                continue;
            }
            if laid.iter().any(|&(x, y, rr)| (x - px) * (x - px) + (y - py) * (y - py) < (r + rr + 1.0) * (r + rr + 1.0)) {
                continue;
            }
            // Its ground: the one biome, dry and open, off roads and their verges, buildings, settlements,
            // crofts and fields, beaches and steep ground; off the hedgerows.
            let ri = crate::core::ceil(r) as i64;
            let (cx, cy) = (crate::core::floor(px) as i64, crate::core::floor(py) as i64);
            let wet = f.wet();
            // (Avalanche debris lies on a slope.)
            let steep = if f == Find::Avalanche { STEEP * 1.5 } else { STEEP };
            let open = (-ri..=ri).all(|dy| {
                (-ri..=ri).all(|dx| {
                    let (x, y) = (cx + dx, cy + dy);
                    let (ex, ey) = (x as f64 + 0.5 - px, y as f64 + 0.5 - py);
                    if ex * ex + ey * ey > (r + 0.5) * (r + 0.5) {
                        return true;
                    }
                    let q = y as usize * SQ + x as usize;
                    // (A wet find's squares: a swamp's own water, shallow under a statue.)
                    let ground = if wet {
                        c.field.get(q) == Some(&SWAMP_WATER) && (c.surface[q] == Surface::Shallow || (c.surface[q] == Surface::Deep && f == Find::LilyRaft))
                    } else {
                        c.surface[q] != Surface::Lava && (c.surface[q] != Surface::Sand || b == Biome::HotDesert) && c.water_level[q] <= c.height[q] && slope[q] <= steep
                    };
                    biome[q] == b
                        && ground
                        && !c.surface[q].is_road()
                        && c.building[q] == 0
                        && c.urban[q] == 0
                        && !keep.verge[(y + 2) as usize * RN + (x + 2) as usize]
                        && !keep.farm.get((y + 1) as usize * HS + (x + 1) as usize).is_some_and(|&f| f)
                })
            });
            if !open || hedges.iter().any(|&(a, e)| crate::town::geom::seg_dist([px, py], a, e) < r + 1.0) {
                continue;
            }
            // A hunter's hide stands at a grove's edge: a few trees near, not deep in the wood.
            if f == Find::HunterHide {
                let trees = c.objects.iter().filter(|o| info(o.kind as u16).height_ft >= 15.0 && dist(o.x as f64 - px, o.y as f64 - py) < 6.0).count();
                if !(3..=9).contains(&trees) {
                    continue;
                }
            }
            // A hag's hut stands on a dry hummock in the swamp: its water in sight round it.
            if f == Find::HagHut {
                let ro = r + 8.0;
                let roi = crate::core::ceil(ro) as i64;
                let pools = (-roi..=roi)
                    .flat_map(|dy| (-roi..=roi).map(move |dx| (dx, dy)))
                    .filter(|&(dx, dy)| {
                        let (x, y) = (cx + dx, cy + dy);
                        let d2 = (dx * dx + dy * dy) as f64;
                        d2 > r * r && d2 <= ro * ro && x >= 0 && y >= 0 && x < SQ as i64 && y < SQ as i64 && c.water_level[y as usize * SQ + x as usize] > c.height[y as usize * SQ + x as usize]
                    })
                    .count();
                if pools < 4 {
                    continue;
                }
            }
            // Avalanche debris lies below rising ground: a sloping square some 4 ft higher near its edge.
            if f == Find::Avalanche {
                let (h0, ro) = (c.height[cy as usize * SQ + cx as usize], r + EDGE);
                let roi = crate::core::ceil(ro) as i64;
                let below = (-roi..=roi).any(|dy| {
                    (-roi..=roi).any(|dx| {
                        let (d2, x, y) = ((dx * dx + dy * dy) as f64, cx + dx, cy + dy);
                        if d2 <= r * r || d2 > ro * ro || x < 0 || y < 0 || x >= SQ as i64 || y >= SQ as i64 {
                            return false;
                        }
                        let q = y as usize * SQ + x as usize;
                        slope[q] > RISE && c.height[q] > h0 + 4.0
                    })
                });
                if !below {
                    continue;
                }
            }
            let look = (h >> 40) as u8 & 3;
            // (A hag's hut: from its cell alone, as its interior has it.)
            let hut = (f == Find::HagHut).then(|| crate::interior::hut::hut(fseed, lx, ly));
            let parts = match &hut {
                Some(hut) => hag_props(hut, &mut rng),
                None => pieces(f, &mut rng, look),
            };
            // The land's scatter gives way to it.
            c.objects.retain(|o| dist(o.x as f64 - px, o.y as f64 - py) >= r + spread(o));
            for (kind, dx, dy, scale, variant, turn) in parts {
                let rot = if turn.is_nan() { rng.range(0.0, std::f64::consts::TAU) } else { turn };
                c.objects.push(Object { kind, variant, x: (px + dx) as f32, y: (py + dy) as f32, rot: rot as f32, scale: scale as f32, sprite: 0, turned: false });
            }
            if let Some(rp) = f.pond() {
                carve_pond(c, px, py, rp, sea, &mut wet_h);
            }
            if let Some(hut) = &hut {
                raise_hut(c, t0, bed, hut, gsx as f64 * SQUARE_FT, gsy as f64 * SQUARE_FT, sea);
            }
            laid.push((px, py, r));
        }
    }
    wet_h
}
