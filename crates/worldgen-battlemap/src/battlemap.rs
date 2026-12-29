//! Battlemap chunks: one finest-level tile = 128 × 128 five-foot squares.
//!
//! Everything here is the world's own detail at 5-ft scale (not a template): square heights
//! come from the L_max terrain plus deterministic micro-relief (knolls, outcrops, ditches,
//! dune ridges, hummocks), quantized into 5-ft tiers with cliff/slope edges; surfaces come
//! from biome and water; objects (vegetation, rocks, props, hazards) carry 5e tactical data.
//!
//! **Battlemap guarantee.** Rules are enforced on grid-aligned cells inside the chunk, so they
//! are local and deterministic yet hold for every window:
//! - every aligned 8 × 8 cell has ≥ 1 cover object (≥ half cover) → any 32 × 32 window holds ≥ 9;
//! - every aligned 16 × 16 cell spans ≥ 2 tiers → any 32 × 32 window contains one such cell;
//! - every aligned 16 × 16 cell has a hazard or prop cluster (a chunk's `atmosphere`, its biome's
//!   pick, is no longer drawn: the app's weather draws on the battlemap instead);
//! - no dry square is more than `MAX_COVER_GAP` squares from cover (`cover_gap`: more in a castle's
//!   yard and on a field, where walls and hedgerows are the cover).
//! Open water far from shore is exempt (cells that are entirely deep water).


use crate::World;
use crate::core::noise::{fbm, smoothstep};
use crate::core::rng::{Pcg32, hash2, hash3, unit};
use crate::core::tile::{HALO, PADDED, TileKey};
use crate::lod::terrain_refine::TerrainOut;
use crate::t0::T0;
use crate::t0::biome::Biome;
use crate::t0::roads::CrossingKind;

/// A park laid out (`town::Park`): what a park's chunks and tiles draw.
pub use crate::park::layout as park_layout;

thread_local! {
    // Parks laid out (`park_layout`) by (layout index, park), so a park reaching several chunks is
    // laid out once: kept with its layout (the same `Rc`, so the same park) and the other inputs.
    static PARKS: std::cell::RefCell<crate::core::hash::FastMap<(u32, usize), (std::rc::Rc<crate::town::Layout>, Biome, bool, u64, std::rc::Rc<crate::park::ParkLayout>)>> = Default::default();
}

/// Park `pki` of layout `l` laid out (`park_layout`), remembered.
fn park_laid(l: &std::rc::Rc<crate::town::Layout>, pki: usize, biome: Biome, city: bool, seed: u64) -> std::rc::Rc<crate::park::ParkLayout> {
    use std::rc::Rc;
    let key = (l.index, pki);
    if let Some(lay) = PARKS.with(|m| m.borrow().get(&key).filter(|e| Rc::ptr_eq(&e.0, l) && e.1 == biome && e.2 == city && e.3 == seed).map(|e| e.4.clone())) {
        return lay;
    }
    let lay = Rc::new(park_layout(&l.parks[pki], biome, city, seed));
    PARKS.with(|m| {
        let mut m = m.borrow_mut();
        if m.len() > 256 {
            m.clear();
        }
        m.insert(key, (l.clone(), biome, city, seed, lay.clone()));
    });
    lay
}

// v63 underground: a ruin's plan at site zoom; small closed relief drawn soft.
pub mod ruin_plan;
mod soft_relief;
pub mod relief_field;

// v63 castles: a castle's kitchen garden and its smithy's anvil.
mod kitchen;
mod moat;
// v63 countryside: where haystacks stand (stack yards, by field gates).
mod farm;
mod ground;
mod crossings;
mod hand;
mod walls;
mod objects;
mod finds;
mod trails;
mod shore;
mod plaza;
mod cover;
// Roadmap 7 (170): cliff faces and their scree.
mod cliff;
mod quarry;
mod pack;
mod hand_steps;
mod stone_stairs;
mod micro_relief;
mod edits;
mod types;
mod road_cover;
mod town_ground;
mod footprint;
mod set_pieces;
use ground::*;
pub use crossings::*;
use objects::*;
use shore::*;
use plaza::*;
pub use cover::*;
use pack::*;
use edits::*;
use types::*;
use road_cover::*;
use town_ground::Side;
use footprint::*;
pub use crate::battle::*;
pub use crate::model::consts::{SQ, SQUARE_FT, DECK_CLEARANCE_FT};

const COVER_CELL: usize = 8;
const TIER_CELL: usize = 16;
/// A road drawn by hand marks the squares within at least this (ft) of its line, so a narrow one is a
/// line of squares unbroken on the diagonal.
const PATH_MIN_HALF_FT: f64 = 3.6;

/// Micro-relief feature grid (squares).
const RELIEF_CELL: i64 = 20;

// v63 countryside
/// Wall-walk and tower-top heights above the ground (ft).
const WALL_FT: f32 = 20.0;
const TOWER_FT: f32 = 30.0;
/// A palace forecourt's low garden wall and its gate's piers (ft).
const GARDEN_WALL_FT: f32 = 4.0;
const PIER_FT: f32 = 8.0;
/// (Roadmap 6 R6) A high wall's height (ft).
const HIGH_WALL_FT: f32 = 8.0;
/// How tall a great tree's trunk stands where its boughs spread (ft).
const TREE_FT: f32 = 60.0;

/// How tall a field barn stands (ft; `town::farmyard`).
const BARN_FT: f32 = 14.0;
/// Eave height per storey (ft): a building's squares stand this much per floor above its pad.
const STOREY_FT: f32 = 10.0;

pub fn generate(world: &World, t0: &T0, key: &TileKey, tile: &TerrainOut) -> Chunk {
    let g = &world.geom;
    let sea = world.params().sea_level_ft;
    let (ox, oy) = g.tile_origin_ft(key);
    let (gsx, gsy) = (key.x as i64 * SQ as i64, key.y as i64 * SQ as i64);
    let n = SQ * SQ;
    let seed = world.stream("battlemap");

    // Square centers are odd lattice samples of the finest level (2.5 ft spacing). Square
    // (i, j) with i, j in -1..=SQ (halo included) is sample (2i + 1, 2j + 1) of the tile.
    let sidx = |i: i64, j: i64| ((2 * j + 1 + HALO as i64) as usize) * PADDED + (2 * i + 1 + HALO as i64) as usize;
    let mut hh = vec![0f32; HS * HS];
    let mut hw = vec![0f32; HS * HS];
    // Road class + 1 per halo square (0 = none); bridges where a road meets water.
    let mut road_h = vec![0u8; HS * HS];
    // Villages' lanes (half width, ends): their edges drawn as the roads' are (`road_cover`).
    let mut lane_segs: Vec<(f64, [f64; 2], [f64; 2])> = Vec::new();
    let mut green_paths: Vec<(f64, [f64; 2], [f64; 2])> = Vec::new();
    let mut lift = vec![0f32; HS * HS];
    // Where roads cross rivers, and how (see `RiverCrossing`).
    // Settlements added by hand: their pads and links over the terrain (`t0::made::Ground`), their
    // links' river crossings as the network's.
    let made = crate::t0::made::Ground::new(world, t0, [ox - 2.0 * SQUARE_FT, oy - 2.0 * SQUARE_FT, ox + (SQ + 2) as f64 * SQUARE_FT, oy + (SQ + 2) as f64 * SQUARE_FT]);
    let made_roads = made.as_ref().map_or(Vec::new(), |m| m.pieces());
    // (Roadmap 6 R5: the network's stretches removed by hand left out, their bridges and fords
    // with them; the ground beneath shows, as carved.)
    let kept = crate::lod::roads::kept(world, t0, tile, key);
    let (tile_roads, tile_mask): (&[crate::lod::roads::RoadPiece], &[u8]) = (&kept.roads, &kept.mask);
    let mut crossings = crate::lod::roads::river_crossings(tile_roads, &tile.pieces);
    crossings.extend(crate::lod::roads::river_crossings(&made_roads, &tile.pieces));
    let mut crossing_shapes: Vec<CrossingShape> = crossings.iter().map(|x| crossing_shape(x, tile)).collect();
    merge_bridges(&crossings, &mut crossing_shapes);
    let x_ft = |i: i64| ox + (i as f64 + 0.5) * SQUARE_FT;
    let y_ft = |j: i64| oy + (j as f64 + 0.5) * SQUARE_FT;
    // Ground shaped by hand, applied as heights are read (so whatever stands on the ground
    // follows it); `plat_w` is the plateaus' weight per halo square (they are kept flat), `moved`
    // where the shaping changed the ground (the slope is measured on the shaped ground there).
    // (R5 M20: and big ports' breakwaters, `town::harbour`.)
    let shape_rect = [ox - SQUARE_FT, oy - SQUARE_FT, ox + (SQ + 1) as f64 * SQUARE_FT, oy + (SQ + 1) as f64 * SQUARE_FT];
    let moles = crate::town::harbour::raised_near(world, t0, shape_rect);
    let shaper = crate::ground::Shaper::with_extra(&world.file.edits, t0, &moles, shape_rect, SQUARE_FT);
    let (mut plat_w, mut moved) = if shaper.is_some() { (vec![0f32; HS * HS], vec![false; HS * HS]) } else { (Vec::new(), Vec::new()) };
    // (Item 172: a hill raised by hand is natural ground, so its steep bands are cliff faces: the
    // tile's samples raised by the hills for `cliff::marks`, each by its global lattice index.)
    let cliff_pad: std::borrow::Cow<[f32]> = match shaper.as_ref().filter(|s| s.has_hills()) {
        Some(s) => {
            let half = SQUARE_FT * 0.5;
            let (gx0, gy0) = (crate::core::round(ox / half) as i64 - HALO as i64, crate::core::round(oy / half) as i64 - HALO as i64);
            let mut p = tile.padded.clone();
            for r in 0..PADDED {
                for c in 0..PADDED {
                    let (x, y) = ((gx0 + c as i64) as f64 * half, (gy0 + r as i64) as f64 * half);
                    p[r * PADDED + c] += s.hill_at(x, y) as f32;
                }
            }
            std::borrow::Cow::Owned(p)
        }
        None => std::borrow::Cow::Borrowed(tile.padded.as_slice()),
    };
    // R5 M20: what the shaping makes of each halo square (an islet's rock, a quay's made ground;
    // empty when nothing here is either).
    let mut look_h = vec![crate::ground::Look::Ground; if shaper.as_ref().is_some_and(|s| s.has_looks()) { HS * HS } else { 0 }];
    // (P6: a plateau's rock floor, `Plateau::floor`: scree, no trees or ground cover on it.)
    let mut floor_h = vec![false; if shaper.as_ref().is_some_and(|s| s.has_floors()) { HS * HS } else { 0 }];
    // (A river's channel stays as the river carved it: a link crosses it on a bridge or a ford.)
    let base_at = |x: f64, y: f64, c: usize| made.as_ref().filter(|_| tile.river_water[c] <= tile.padded[c]).map_or(tile.padded[c], |m| m.at(x, y, tile.padded[c]));
    for j in -1..=SQ as i64 {
        for i in -1..=SQ as i64 {
            let (x, y) = (ox + (i as f64 + 0.5) * SQUARE_FT, oy + (j as f64 + 0.5) * SQUARE_FT);
            let c = sidx(i, j);
            let h = (j + 1) as usize * HS + (i + 1) as usize;
            hh[h] = base_at(x, y, c);
            hw[h] = tile.still[c].max(tile.river_water[c]);
            if let Some(s) = &shaper {
                let (look, floor);
                (hh[h], plat_w[h], look, floor) = s.at_square_look(gsx + i, gsy + j, hh[h], hw[h]);
                if !floor_h.is_empty() {
                    floor_h[h] = floor;
                }
                // (Water drawn by hand: its surface over the bed `at_square_look` dug.)
                hw[h] = s.water(x, y, hw[h]);
                moved[h] = hh[h] != tile.padded[c] || plat_w[h] > 0.0;
                if !look_h.is_empty() && plat_w[h] >= 0.5 {
                    look_h[h] = look;
                }
            }
            road_h[h] = tile_mask.get(c).copied().unwrap_or(0);
            if road_h[h] == 0
                && let Some(class) = made.as_ref().and_then(|m| m.on_track(x, y))
            {
                road_h[h] = class as u8 + 1;
            }
            // A ford or a ferry leaves the water as it is (wading, or the raft).
            if road_h[h] != 0 && hw[h] > hh[h] && crossings.iter().any(|x| x.kind != CrossingKind::Bridge && x.covers([x_ft(i), y_ft(j)])) {
                road_h[h] = 0;
            }
            if road_h[h] != 0 && hw[h] > hh[h] {
                // The deck carries the road at its own level (its embankments reach the
                // banks), at least clear of the water.
                let top = (hw[h] + DECK_CLEARANCE_FT).max(road_level(tile_roads, [x, y]).or_else(|| road_level(&made_roads, [x, y])).unwrap_or(f32::MIN));
                lift[h] = top - hh[h];
                hh[h] = top;
                road_h[h] |= 0x80;
            }
        }
    }
    sea_ferry_tracks(world, t0, [ox - SQUARE_FT, oy - SQUARE_FT], &hh, &hw, &mut road_h);
    // Settlements: buildings (roofs at eave height), streets and plazas, fields.
    let mut bld_h = vec![0u16; HS * HS];
    let mut urb_h = vec![0u8; HS * HS];
    // v63 countryside: the fields' furrows per halo square (`town::fields::square_byte`).
    let mut fld_h = vec![0u8; HS * HS];
    let mut crop_h = vec![0u8; HS * HS];
    // A village's green per halo square (1; 0 elsewhere): its cover is the green's own (`enforce`).
    let mut green_h = vec![0u8; HS * HS];
    // (R5 item 123: squares of a steppe town or one with yurts, packed dirt, not cobbles.)
    let mut dirt_sq = vec![false; HS * HS];
    // Ground kept clear round a way underground (its own ground stays: graveyard grass, ruin
    // dirt, street cobbles).
    let mut ent_h = vec![false; HS * HS];
    let mut crags: Vec<crate::under::surface::Crag> = Vec::new();
    // Squares on a flight of steps (only where a flight comes near the chunk).
    let mut stair_h: Option<Vec<bool>> = None;
    // Where the ground was shaped by hand round a city's streets: the street line nearest each such
    // square (steps follow the slopes made by hand; empty when nothing is shaped here).
    let mut hand_st: Vec<Option<HandStreet>> = Vec::new();
    let mut refs: Vec<(u32, u32)> = Vec::new();
    let mut wards: Vec<u8> = Vec::new();
    let mut polys: Vec<(Vec<[f32; 2]>, u8, u8, u8, [u8; 3])> = Vec::new();
    let mut poly_parts: Vec<Vec<(u8, Vec<[f32; 2]>)>> = Vec::new();
    let mut shapes: Vec<VectorShape> = Vec::new();
    let local = |p: &[f64; 2]| [((p[0] - ox) / SQUARE_FT) as f32, ((p[1] - oy) / SQUARE_FT) as f32];
    let chunk_ft = SQ as f64 * SQUARE_FT;
    let owns = |p: [f64; 2]| p[0] >= ox && p[0] < ox + chunk_ft && p[1] >= oy && p[1] < oy + chunk_ft;
    let mut wells: Vec<[f64; 2]> = Vec::new();
    // Market stalls in blocks on town plazas (world ft, rotation, kind).
    let mut stalls: Vec<([f64; 2], f32, Kind)> = Vec::new();
    // R5 M20: a harbour's things (`dock_works`): world ft, rotation, kind, look, afloat.
    let mut dock: Vec<([f64; 2], f32, Kind, u8, bool)> = Vec::new();
    // Props set out on squares by what they are for (world ft, rotation, kind, variant).
    let mut dressing: Vec<([f64; 2], f32, Kind, u8)> = Vec::new();
    // What stands in a coaching inn's yard (`interior::court_props`): where its ground floor has it,
    // whatever battlemap square its middle falls in (the yard's squares the interior's, turned).
    let mut court_dressing: Vec<([f64; 2], f32, Kind, u8)> = Vec::new();
    // Temples' churchyards in closes (their headstones are the close's dressing).
    let mut churchyards: Vec<Vec<[f64; 2]>> = Vec::new();
    // (R5 towns: the squares of cemeteries' links from their roads, kept up a bank like their walks.)
    let mut cem_links: Vec<usize> = Vec::new();
    // The capital's palace's court's squares (halo-indexed): a lawn, nothing added on it but what it
    // sets out.
    let mut court_h = vec![false; HS * HS];
    // (An arena's sand; empty: none here.)
    let mut sand_h: Vec<bool> = Vec::new();
    // Round raised features on town squares: (centre, radius ft, kind, steps angle).
    let mut features: Vec<([f64; 2], f64, PlazaFeature, f64)> = Vec::new();
    let mut in_town = vec![false; HS * HS];
    // (0.68 cities: the ward (from 1) of the district a square is in, 0 off them: `town_ground`.)
    let mut ward_h = vec![0u8; HS * HS];
    // R7 159: whose ground a district's square is (an index into `town_land`, from 1: the land's
    // biome round the town's middle, the same in every chunk).
    let mut town_ix = vec![0u8; HS * HS];
    let mut town_land: Vec<Biome> = Vec::new();
    let mut ruins: Vec<Vec<[f64; 2]>> = Vec::new();
    let mut statues: Vec<[f64; 2]> = Vec::new();
    // Props a layout sets out itself (a camp's tents and fire).
    let mut props: Vec<crate::town::Prop> = Vec::new();
    // Gates' passages (their towers' centres, world ft): kept clear of generated objects.
    let mut gates: Vec<([f64; 2], [f64; 2])> = Vec::new();
    // Parks (`park_layout`): which squares are a park's (1 a common, 2 a formal garden) and which
    // park (an index into `park_biomes`, from 1: the biome its lawn takes, the same in every chunk),
    // their ponds, streams (centre line and water's level), raised tiers (middle, top radius), swells
    // (middle, radius, rise), formal terraces (outline, level), sunk parterres, what they set out,
    // ground the guarantee keeps clear, and each park's outline, benches' look and paths (for the
    // benches the guarantee adds).
    let mut park_h = vec![0u8; HS * HS];
    let mut park_ix = vec![0u8; HS * HS];
    let mut park_biomes: Vec<Biome> = Vec::new();
    let mut swells: Vec<crate::park::Swell> = Vec::new();
    let mut terraces: Vec<(Vec<[f64; 2]>, f32)> = Vec::new();
    let mut park_keep: Vec<([f64; 2], [f64; 2], f64)> = Vec::new();
    let mut ponds: Vec<crate::park::Pond> = Vec::new();
    let mut streams: Vec<Vec<([f64; 2], f32)>> = Vec::new();
    let mut mounds: Vec<([f64; 2], f64)> = Vec::new();
    let mut sunk: Vec<Vec<[f64; 2]>> = Vec::new();
    let mut park_props: Vec<([f64; 2], f32, Kind, u8, f32)> = Vec::new();
    let mut park_meta: Vec<ParkMeta> = Vec::new();
    // Camps' and hag's huts' clearings, levelled (outline, height ft, whether a building stands in it).
    let mut yards: Vec<(Vec<[f64; 2]>, f32, bool)> = Vec::new();
    // (Star walls' bastions over the chunk: the guarantee adds nothing on their tops, which have their own props.)
    let mut bastion_tops: Vec<Vec<[f64; 2]>> = Vec::new();
    // A shell keep's motte: the ground raised to its top round the keep, easing down to the ground
    // round it (never lowered); a gravel path up it to the shell's gate (`Motte::way`).
    // Castles' baileys: grass (squares marked).
    let mut motte_path = vec![false; HS * HS];
    let mut bailey_h = vec![false; HS * HS];
    // (What the guarantee may set out where: 1 a bailey's, 2 a garden yard's; 4 on a motte (but its
    // toe), nothing.)
    let mut bailey_kind = vec![0u8; HS * HS];
    // A lived-in castle's yards, worn to bare earth along their ways and before their doors (empty: none here).
    let mut worn_h: Vec<bool> = Vec::new();
    // (And the land at a lone castle's middle: its yards are all of one ground, whatever borders cross them.)
    let mut yard_land: Option<Biome> = None;
    // A bailey's dressing (`dress_bailey`: world ft, rotation, kind, look, scale).
    // (0.68 cities: the quarries in reach, each with its yard's outline.)
    let mut pits: Vec<(&crate::lod::quarry::Quarry, Vec<[f64; 2]>)> = Vec::new();
    let mut bailey_props: Vec<([f64; 2], f32, Kind, u8, f32)> = Vec::new();
    let mut bailey_ways: Vec<([f64; 2], [f64; 2])> = Vec::new();
    // A lone castle's ways through its yards, stone-paved (empty: none here).
    let mut way_h: Vec<bool> = Vec::new();
    // Castles' built stone stairs.
    let mut stone = stone_stairs::Stairs::default();
    // v63 countryside: the layouts here, for `town::rural` below.
    let mut rural_ls: Vec<std::rc::Rc<crate::town::Layout>> = Vec::new();
    // (The layouts round the chunk and its halo, once: the mottes, moats and walls below read them.)
    let near = crate::town::layouts_near(world, t0, [ox - SQUARE_FT, oy - SQUARE_FT, ox + (SQ + 1) as f64 * SQUARE_FT, oy + (SQ + 1) as f64 * SQUARE_FT]);
    for l in &near {
        rural_ls.push(l.clone());
        for m in &l.mottes {
            let (a, b) = (crate::town::geom::add(m.at, crate::town::geom::mul(m.way, m.top_r - 8.0)), crate::town::geom::add(m.at, crate::town::geom::mul(m.way, m.foot_r + 6.0)));
            for j in 0..HS {
                for i in 0..HS {
                    let p = [ox + (i as f64 - 0.5) * SQUARE_FT, oy + (j as f64 - 0.5) * SQUARE_FT];
                    if crate::town::geom::seg_dist(p, a, b) < 4.0 {
                        motte_path[j * HS + i] = true;
                    }
                    let d = crate::town::geom::dist(p, m.at);
                    // (The mound, but its toe, where the guarantee's cover may stand round it: what
                    // stands on a square by it not reaching past its last 8 ft.)
                    if d < m.foot_r - 4.0 {
                        bailey_kind[j * HS + i] |= 4;
                    }
                    if d >= m.foot_r {
                        continue;
                    }
                    let t = ((d - m.top_r) / (m.foot_r - m.top_r)).clamp(0.0, 1.0);
                    let k = (1.0 - crate::core::noise::hermite(t)) as f32;
                    let h = j * HS + i;
                    if hw[h] <= hh[h] {
                        hh[h] = hh[h].max(hh[h] + (m.top - hh[h]) * k);
                    }
                }
            }
        }
    }
    // Castles' moats, dug before anything stands on the ground, and their drawbridges (v63 castles).
    let moats: Vec<crate::town::moat::Moat> = near.iter().flat_map(|l| l.moats.clone()).collect();
    let mut dug = moat::dig(&moats, ox - SQUARE_FT, oy - SQUARE_FT, &mut hh, &mut hw, &mut road_h, &mut lift);
    for m in &moats {
        for b in &m.bridges {
            let far = crate::town::geom::add(b.at, crate::town::geom::mul(b.dir, b.span));
            if owns(crate::town::geom::lerp(b.at, far, 0.5)) {
                shapes.push(VectorShape { kind: ShapeKind::Drawbridge, size: (b.width / SQUARE_FT) as f32, pts: vec![local(&b.at), local(&far), [m.wet as u8 as f32, 0.0]] });
            }
        }
        // A dry ditch's two banks inked along their tops (by the chunk holding each stretch's
        // middle).
        for &(a, z, down, bank) in &m.banks {
            if owns(crate::town::geom::lerp(a, z, 0.5)) {
                shapes.push(VectorShape { kind: ShapeKind::DitchBank, size: 0.0, pts: vec![local(&a), local(&z), [down[0] as f32, down[1] as f32], [bank as u8 as f32, 0.0]] });
            }
        }
    }
    // (0.68 cities) A town's canals between their quays, coped in stone but for where a bridge or other water comes to them.
    for l in &near {
        moat::dig_canals(&l.canals, ox - SQUARE_FT, oy - SQUARE_FT, &mut hh, &mut hw, &mut road_h, &mut dug);
        for (k, c) in l.canals.iter().enumerate() {
            let (left, right) = c.edges(0.0);
            let [first, last] = c.ends();
            for (side, flip) in [(left, false), (right, true), (first, false), (last, false)] {
                for s in side.windows(2) {
                    let n = crate::core::ceil(crate::town::geom::dist(s[0], s[1]) / 20.0).max(1.0) as usize;
                    for j in 0..n {
                        let (a, b) = (crate::town::geom::lerp(s[0], s[1], j as f64 / n as f64), crate::town::geom::lerp(s[0], s[1], (j + 1) as f64 / n as f64));
                        let m = crate::town::geom::lerp(a, b, 0.5);
                        if !owns(m) || l.canals.iter().enumerate().any(|(o, x)| o != k && x.inside(m) > 0.0) || l.bridges.iter().any(|d| crate::town::geom::contains(d, m)) {
                            continue;
                        }
                        let q = |v: f64, o: f64| (((v - o) / SQUARE_FT + 1.0).max(0.0) as usize).min(HS - 1);
                        let h = q(m[1], oy) * HS + q(m[0], ox);
                        if hw[h] > hh[h] && !dug.wet[h] {
                            continue;
                        }
                        let pts = if flip { vec![local(&a), local(&b)] } else { vec![local(&b), local(&a)] };
                        shapes.push(VectorShape { kind: ShapeKind::Coping, size: (2.2 / SQUARE_FT) as f32, pts });
                    }
                }
            }
        }
    }
    // Ground before anything is raised on it (walls stand on the ground, not on roofs).
    let ground_h = hh.clone();
    let (hx0, hy0) = (ox - SQUARE_FT, oy - SQUARE_FT);
    let span = HS as f64 * SQUARE_FT;
    let center = |i: usize, j: usize| [hx0 + (i as f64 + 0.5) * SQUARE_FT, hy0 + (j as f64 + 0.5) * SQUARE_FT];
    let bbox = bounds;
    // Halo squares a polygon's bbox may cover.
    let range = |b: (f64, f64, f64, f64)| {
        let i0 = (((b.0 - hx0) / SQUARE_FT - 0.5).floor().max(0.0)) as usize;
        let j0 = (((b.1 - hy0) / SQUARE_FT - 0.5).floor().max(0.0)) as usize;
        let i1 = (((b.2 - hx0) / SQUARE_FT - 0.5).ceil()).min(HS as f64 - 1.0);
        let j1 = (((b.3 - hy0) / SQUARE_FT - 0.5).ceil()).min(HS as f64 - 1.0);
        (i0, j0, i1, j1)
    };
    let overlaps = |b: (f64, f64, f64, f64)| b.2 >= hx0 && b.0 <= hx0 + span && b.3 >= hy0 && b.1 <= hy0 + span;
    // (R5 towns, 114: whether every town round the chunk is a steppe one, `steppe_only`.)
    let (mut steppe_any, mut steppe_all) = (false, true);
    // (R5 M20: town bridges' decks over an islet and their flat level; lined bridges' spans.)
    let mut islet_decks: Vec<(Vec<[f64; 2]>, f32)> = Vec::new();
    let mut lined_decks: Vec<Vec<[f64; 2]>> = Vec::new();
    // (Roadmap 6 R6: parks' hedges and manors' yard walls changed by hand, as whole runs (world ft)
    // and gates' leaves, for `town::rural` below; the eraser's gaps.)
    let mut hand_fences = crate::town::rural::Battle::default();
    let fence_gaps: Vec<crate::model::fences::FenceGap> = world.file.edits.fence_gaps.values().cloned().collect();
    // 0.68: the farmland past the settlements' own (`town::country`), under everything of theirs.
    let country = crate::town::country::near(world, t0, [ox - SQUARE_FT, oy - SQUARE_FT, ox + (SQ + 1) as f64 * SQUARE_FT, oy + (SQ + 1) as f64 * SQUARE_FT]);
    for (f, info) in country.iter().flat_map(|l| l.fields.iter().zip(&l.field_info)) {
        let b = crate::town::geom::bbox(f);
        let at = |v: f64, o: f64| ((v - o) / SQUARE_FT + 0.5).floor().clamp(-1.0, HS as f64);
        for j in at(b[1], oy).max(0.0) as usize..=(at(b[3], oy) + 1.0).min(HS as f64 - 1.0).max(0.0) as usize {
            for i in at(b[0], ox).max(0.0) as usize..=(at(b[2], ox) + 1.0).min(HS as f64 - 1.0).max(0.0) as usize {
                if crate::town::geom::contains(f, [ox + (i as f64 - 0.5) * SQUARE_FT, oy + (j as f64 - 0.5) * SQUARE_FT]) {
                    urb_h[j * HS + i] = URBAN_FIELD;
                    fld_h[j * HS + i] = crate::town::fields::square_byte(info);
                    crop_h[j * HS + i] = info.crop as u8;
                }
            }
        }
    }
    rural_ls.extend(country);
    for (li, l) in near.into_iter().enumerate() {
        // (Roadmap 6 R5: its streets, lanes, decks and park paths removed by hand, drawn nowhere.)
        let cut = crate::town::cut::Cut::of(world, t0, &l);
        // (Roadmap 6 R6: its fences and hedges changed by hand.)
        let fcut = crate::town::fence::FenceCut::of(world, t0, &l);
        let cut_deck = |k: usize| cut.as_ref().is_some_and(|c| c.deck(k));
        if l.culture % 5 == 4 {
            steppe_any = true;
        } else {
            steppe_all = false;
        }
        let stamp = |poly: &[[f64; 2]], val: u8, urb_h: &mut Vec<u8>| {
            let b = bbox(poly);
            if !overlaps(b) {
                return;
            }
            let (i0, j0, i1, j1) = range(b);
            if i1 < 0.0 || j1 < 0.0 {
                return;
            }
            for j in j0..=j1 as usize {
                for i in i0..=i1 as usize {
                    let h = j * HS + i;
                    // Anything more specific than a street wins (plazas, graveyards, ruins).
                    if (urb_h[h] == 0 || val != URBAN_STREET) && crate::town::geom::contains(poly, center(i, j)) {
                        urb_h[h] = val;
                    }
                }
            }
        };
        // Only streets are paved (stamped from the town's road lines below); yards and
        // gardens between buildings keep their natural ground, but no mounds or ditches.
        let mut land_ix = 0u8;
        for (di, d) in l.districts.iter().enumerate() {
            let b = bbox(d);
            if !overlaps(b) {
                continue;
            }
            let (i0, j0, i1, j1) = range(b);
            if i1 < 0.0 || j1 < 0.0 {
                continue;
            }
            for j in j0..=j1 as usize {
                for i in i0..=i1 as usize {
                    if crate::town::geom::contains(d, center(i, j)) {
                        in_town[j * HS + i] = true;
                        ward_h[j * HS + i] = l.district_wards.get(di).map_or(0, |w| w + 1);
                        if land_ix == 0 {
                            town_land.push(land_biome(t0, l.center));
                            land_ix = town_land.len().min(255) as u8;
                        }
                        town_ix[j * HS + i] = land_ix;
                    }
                }
            }
        }
        for d in l.bridges.iter().enumerate().filter(|(k, _)| !cut_deck(*k)).map(|(_, d)| d).chain(&l.piers) {
            stamp(d, URBAN_DECK, &mut urb_h);
        }
        // R5 M20: a bridge over one of the world's islets runs flat over it, at the islet's top
        // or clear of its water, whichever is higher (`islet_decks`, after the decks are lifted).
        for d in l.bridges.iter().enumerate().filter(|(k, d)| !cut_deck(*k) && overlaps(bbox(d))).map(|(_, d)| d) {
            let b = bbox(d);
            for isl in crate::t0::islets::near_in(t0, &world.file.edits, [b.0, b.1, b.2, b.3]).filter(|i| crate::town::geom::poly_gap(d, &i.pts) < 1.0) {
                islet_decks.push((d.clone(), isl.level.max(isl.water + DECK_CLEARANCE_FT)));
            }
        }
        // (R5 M20: a lined bridge's span, flat at its level, `Layout::lined`.)
        if let Some((d, top)) = l.lined.as_ref().filter(|(d, _)| overlaps(bbox(d))) {
            islet_decks.push((d.clone(), *top));
            lined_decks.push(d.clone());
        }
        // (A lone castle's bridge over its chasm, flat at its level.)
        // (0.68 cities: the road through the fort on a town's bridge, flat at its platform's level.)
        islet_decks.extend(l.forts.iter().filter(|f| overlaps(bbox(&f.pts))).map(|f| (f.pts.clone(), f.level)));
        islet_decks.extend(l.spans.iter().filter(|s| overlaps(bbox(&s.0))).cloned());
        for y in &l.yards {
            stamp(&y.0, URBAN_YARD, &mut urb_h);
            let built = l.buildings.iter().any(|b| crate::town::geom::contains(&y.0, crate::town::geom::centroid(&b.poly)));
            yards.push((y.0.clone(), y.1, built));
        }
        // A star wall's bastions: their terreplein packed earth (no scatter on it; the walls round it
        // are raised over its edge below).
        for q in l.bastions.iter().filter(|q| overlaps(bbox(q))) {
            stamp(q, URBAN_YARD, &mut urb_h);
            bastion_tops.push(q.clone());
        }
        crate::town::village::stamp(&l, &mut |poly, val| stamp(poly, val, &mut urb_h));
        // (0.68 cities) The kitchen gardens behind its cottages: furrows, as a field's.
        for p in l.crofts.iter().filter(|p| overlaps(bbox(&p.pts))) {
            if let Some((ground, info)) = crate::town::village::tilled(&l, p, crate::battle::land_biome(t0, l.center)).filter(|t| t.1.kind == crate::town::fields::FieldUse::Arable) {
                stamp(&ground, URBAN_FIELD, &mut urb_h);
                stamp(&ground, crate::town::fields::square_byte(&info), &mut fld_h);
                stamp(&ground, info.crop as u8, &mut crop_h);
            }
        }
        // R5 towns (115): bare trodden earth round a steppe town's yurts, on ground nothing else
        // claims (a street, a square, a park stamped after it wins).
        // (A pen's ground and a cart's trodden too, a little past them so no square they reach keeps
        // its grass; a village's croft under them trodden as well.)
        let yurt_props: Vec<[[f64; 2]; 4]> = l.props.iter().filter(|p| matches!(p.kind, Kind::Cart | Kind::Haystack) && l.yurts.iter().any(|y| crate::town::geom::contains(&y.lot, p.at))).map(|p| crate::town::horses::foot(p.kind, p.at, p.rot, p.scale)).collect();
        let grow = |b: [[f64; 2]; 4]| {
            let m = crate::town::geom::mean(&b);
            b.map(|q| {
                let d = crate::town::geom::sub(q, m);
                crate::town::geom::add(m, crate::town::geom::mul(d, 1.0 + 3.6 / crate::town::geom::len(d).max(1e-9)))
            })
        };
        let pens: Vec<[[f64; 2]; 4]> = l.yurts.iter().filter_map(|y| y.pen.map(|p| p.pts)).chain(yurt_props).map(grow).collect();
        for poly in l.yurts.iter().map(|y| y.trodden.as_slice()).chain(pens.iter().map(|p| p.as_slice())) {
            let b = bbox(poly);
            if !overlaps(b) {
                continue;
            }
            let (i0, j0, i1, j1) = range(b);
            if i1 < 0.0 || j1 < 0.0 {
                continue;
            }
            for j in j0..=j1 as usize {
                for i in i0..=i1 as usize {
                    let h = j * HS + i;
                    if (urb_h[h] == 0 || urb_h[h] == URBAN_CROFT) && crate::town::geom::contains(poly, center(i, j)) {
                        urb_h[h] = URBAN_YARD;
                    }
                }
            }
        }
        let steppe_from = features.len();
        for pl in &l.plazas {
            use crate::town::PlazaKind as K;
            // (P2 160: a quay plaza over a front that gave way to hand work is its strip again.)
            let p_cow = crate::town::harbour::plaza_pts(world, &l, pl);
            let p = &*p_cow;
            // (0.68 cities: a quarry's ground is its own, `quarry::mark`.)
            if pl.kind == K::Quarry {
                if overlaps(bbox(p)) && let Some(q) = crate::lod::quarry::of_town(world, t0, l.index as usize) {
                    pits.push((q, p.to_vec()));
                }
                continue;
            }
            // A town's green and a temple's close are lawns; a village's green keeps the ground
            // round it as it is.
            let lawn = pl.kind.is_lawn() && l.tier >= crate::t0::settle::Tier::Town;
            // (Roadmap 7: a standing timber front's paving only behind its deck, the band planked.)
            let timber = (pl.kind == K::Quay && matches!(p_cow, std::borrow::Cow::Borrowed(_))).then(|| l.quays.iter().find(|q| q.timber && q.pts == pl.pts)).flatten();
            match timber {
                Some(q) => {
                    stamp(&q.band(), URBAN_DECK, &mut urb_h);
                    if let Some(b) = q.behind() {
                        stamp(&b, URBAN_PLAZA, &mut urb_h);
                    }
                }
                None => stamp(p, if lawn { URBAN_PARK } else { URBAN_PLAZA }, &mut urb_h),
            }
            if !lawn && pl.kind != K::Bailey && crate::town::yurts::dirt_squares(&l) {
                let b = bbox(p);
                if overlaps(b) {
                    let (i0, j0, i1, j1) = range(b);
                    if i1 >= 0.0 && j1 >= 0.0 {
                        for j in j0..=j1 as usize {
                            for i in i0..=i1 as usize {
                                if crate::town::geom::contains(p, center(i, j)) {
                                    dirt_sq[j * HS + i] = true;
                                }
                            }
                        }
                    }
                }
            }
            if pl.kind == K::Green && !lawn {
                stamp(p, 1, &mut green_h);
            }
            // A castle's bailey: an open yard of grass, dressed sparingly (`dress_bailey`).
            if pl.kind == K::Bailey {
                let (i0, j0, i1, j1) = range(bbox(p));
                if overlaps(bbox(p)) && i1 >= 0.0 && j1 >= 0.0 {
                    let garden = dress_bailey(pl, &l, t0, seed, &mut bailey_props, &mut bailey_ways);
                    // (Bit 8: a lone castle lived in, its yards kept fairly clear: `yard_ok`.)
                    let tended = if yard_ways(&l).next().is_some() && l.buildings.iter().any(|b| b.structure != crate::town::Structure::Ruin) { 8 } else { 0 };
                    for j in j0..=j1 as usize {
                        for i in i0..=i1 as usize {
                            if crate::town::geom::contains(p, center(i, j)) {
                                bailey_h[j * HS + i] = true;
                                bailey_kind[j * HS + i] |= tended | if garden { 2 } else { 1 };
                            }
                        }
                    }
                    if yard_ways(&l).next().is_some() {
                        let c = l.center;
                        yard_land = Some(Biome::from_u8(t0.sample_biome(c[0], c[1], t0.biome_warp(c[0], c[1]))[0])).filter(|b| !matches!(b, Biome::Ocean | Biome::Lake));
                    }
                    // (0.68 cities: a town's castle's yard worn round its buildings too.)
                    if tended != 0 || !l.site {
                        plaza::wear(p, &l, seed, [i0, j0, i1 as usize, j1 as usize], &center, &mut worn_h);
                    }
                }
                continue;
            }
            // A quay takes cargo, no well or market (R5 M20: bollards along its edge, a city's cranes).
            if pl.kind == K::Quay {
                if overlaps(bbox(p)) {
                    quay_cargo(p, seed, &mut stalls);
                    // (A city's quay front: its face along the shore; any other quay: its side 0-1.)
                    let front = matches!(p_cow, std::borrow::Cow::Borrowed(_)).then(|| l.quays.iter().find(|q| q.pts == pl.pts)).flatten();
                    let edge = front.map_or(&p[..2], |q| q.face());
                    quay_works(p, edge, seed, &l.piers, l.tier >= crate::t0::settle::Tier::City, &mut dock);
                }
                continue;
            }
            // The main square and a village's green have a well at the heart; the other squares
            // are dressed by what they are for (`dress_square`).
            let main = pl.kind.is_main() || (pl.kind == K::Green && !lawn);
            // (A town's market's well, one time in three, under a well-house: its landmark, drawn
            // with its dressing.)
            let heart = crate::town::geom::centroid(p);
            let house = (pl.kind.is_market() && l.tier >= crate::t0::settle::Tier::Town)
                .then(|| hash2(seed ^ 0x3e11, crate::core::round(heart[0]) as i64, crate::core::round(heart[1]) as i64))
                .filter(|&h| unit(h) < 0.33);
            if !l.site {
                if main && house.is_none() {
                    wells.push(heart);
                }
                if l.tier >= crate::t0::settle::Tier::Town && overlaps(bbox(p)) {
                    let first = stalls.len();
                    // Lanes the features keep off: the town's streets and roads, and the
                    // world's roads across the square. Only those near it (features stand in
                    // the square and are far smaller than 200 ft: farther lanes never stop one).
                    let b = bbox(p);
                    let near = |q: &[[f64; 2]], w: f64| {
                        let m = w + 200.0;
                        q[0][0].min(q[1][0]) <= b.2 + m && q[0][0].max(q[1][0]) >= b.0 - m && q[0][1].min(q[1][1]) <= b.3 + m && q[0][1].max(q[1][1]) >= b.1 - m
                    };
                    let mut lanes: Vec<([f64; 2], [f64; 2], f64)> = Vec::new();
                    for (pts, _, w) in &l.roads {
                        lanes.extend(pts.windows(2).filter(|q| near(q, 0.5 * w)).map(|q| (q[0], q[1], 0.5 * w)));
                    }
                    for st in &l.streets {
                        lanes.extend(st.windows(2).filter(|q| near(q, 5.0)).map(|q| (q[0], q[1], 5.0)));
                    }
                    for (ri, k) in t0.roads.segments_near([b.0 - 50.0, b.1 - 50.0, b.2 + 50.0, b.3 + 50.0], 0.0) {
                        let rc = &t0.roads.roads[ri as usize];
                        for j in 0..16 {
                            let a = rc.eval(k as usize, j as f64 / 16.0, 5.0, t0.cell_ft).p;
                            let e = rc.eval(k as usize, (j + 1) as f64 / 16.0, 5.0, t0.cell_ft).p;
                            lanes.push((a, e, 12.0));
                        }
                    }
                    let ffirst = features.len();
                    if !main {
                        dress_square(pl, &l, t0, &lanes, seed, &mut features, &mut dressing);
                        continue;
                    }
                    // A city's squares are laid out first, in a pattern round the well, and the
                    // market fits round them; a town's features go where the market leaves room.
                    let patterned = l.tier >= crate::t0::settle::Tier::City;
                    if patterned {
                        plaza_features(p, &l.monuments, &[], &lanes, seed, true, matches!(pl.kind, K::Civic | K::ParadeGround), l.tier, &mut features);
                    }
                    let mut keep: Vec<([f64; 2], f64)> = features[ffirst..].iter().map(|f| (f.0, f.1)).collect();
                    let mut room = Room::new(p, &l, &lanes, &keep, seed ^ 0xd3a1);
                    room.taken.push((heart, 6.0));
                    if let Some(h) = house {
                        dressing.push((heart, 0.0, Kind::WellHouse, (h >> 40) as u8 % 4));
                    }
                    // A market cross by the well, which the stalls keep clear of.
                    let cross = main_cross(pl, &mut room, seed);
                    if let Some(x) = cross {
                        keep.push((x.0, cross_ft()));
                        dressing.push(x);
                    }
                    if let Some(m) = Market::of(pl.kind) {
                        market_stalls(p, &l.monuments, &keep, &lanes, m, seed, l.index, &mut stalls);
                    }
                    if !patterned {
                        // (Clear of the market cross as of a monument.)
                        let mut stands = l.monuments.clone();
                        stands.extend(cross.map(|x| crate::town::geom::circle(x.0, cross_ft(), 8)));
                        plaza_features(p, &stands, &stalls[first..], &lanes, seed, false, false, l.tier, &mut features);
                    }
                    // Then round its edge: notices, troughs, lamps; a civic square's stocks.
                    room.taken.extend(features[ffirst..].iter().map(|f| (f.0, f.1 + 2.0)));
                    room.taken.extend(stalls[first..].iter().map(|s| (s.0, info(s.2 as u16).radius as f64 * SQUARE_FT + 3.0)));
                    dress_main(pl, &l, &mut room, seed, &mut dressing);
                }
            }
        }
        // (R5 towns, 114: a steppe town's squares raise no planted trees, a dark crown on the dust: a
        // dais in a planter's place.)
        if l.culture % 5 == 4 {
            for f in features[steppe_from..].iter_mut().filter(|f| f.2 == PlazaFeature::Planter) {
                f.2 = PlazaFeature::Dais;
                // (The tier's own dais size, not the planter's.)
                let (a, b) = plaza::across(l.tier, false);
                f.1 = (0.25 * (a + b) - 2.0).max(0.5);
            }
        }
        // Parks: a lawn (a formal garden's mown), gravel paths and rounds on it; its pond, stream
        // and raised tier, round features raised a tier and what it sets out (laid out whole by
        // every chunk it reaches, so they agree).
        // (Roadmap 7: a park or a field never over paving or a deck, where a city's quay front
        // runs past it.)
        let stamp_unpaved = |poly: &[[f64; 2]], val: u8, urb_h: &mut Vec<u8>| {
            let b = bbox(poly);
            let paved: Vec<(usize, u8)> = if !overlaps(b) {
                Vec::new()
            } else {
                let (i0, j0, i1, j1) = range(b);
                if i1 < 0.0 || j1 < 0.0 { Vec::new() } else { (j0..=j1 as usize).flat_map(|j| (i0..=i1 as usize).map(move |i| j * HS + i)).filter(|&h| matches!(urb_h[h], URBAN_PLAZA | URBAN_DECK)).map(|h| (h, urb_h[h])).collect() }
            };
            stamp(poly, val, urb_h);
            for &(h, u) in &paved {
                urb_h[h] = u;
            }
        };
        for (pki, pk) in l.parks.iter().enumerate() {
            let b = bbox(&pk.pts);
            if !overlaps((b.0 - 20.0, b.1 - 20.0, b.2 + 20.0, b.3 + 20.0)) {
                continue;
            }
            // R5 towns (114): a horse park's ground trodden bare (a camp's clearing's), its corrals'
            // fences the countryside's (`town::rural`), what it sets out (`town::horses`, cover enough
            // for the guarantee; its knolls as on open ground).
            if let Some(hp) = crate::town::horses::plan(pk) {
                stamp(&pk.pts, URBAN_YARD, &mut urb_h);
                // (Its squares marked, `HORSE_PARK_MARK`: the guarantee's rise there an auction block.)
                let (i0, j0, i1, j1) = range(b);
                if i1 >= 0.0 && j1 >= 0.0 {
                    for j in j0..=j1 as usize {
                        for i in i0..=i1 as usize {
                            if crate::town::geom::contains(&pk.pts, center(i, j)) {
                                park_h[j * HS + i] |= HORSE_PARK_MARK;
                            }
                        }
                    }
                }
                park_keep.extend(hp.keep());
                park_props.extend(hp.props.iter().copied());
                continue;
            }
            let pb = land_biome(t0, crate::town::geom::centroid(&pk.pts));
            let mut lay = park_laid(&l, pki, pb, l.tier >= crate::t0::settle::Tier::City, seed);
            // (Roadmap 6 R6: its hedges and topiary rows changed by hand: gone, or laid again as runs.)
            if let Some(ch) = fcut.as_ref().and_then(|c| c.park(pki)) {
                crate::town::fence::park_change(std::rc::Rc::make_mut(&mut lay), ch, &mut hand_fences);
            }
            // (Roadmap 6 R5: its paths removed by hand left out of the gravel, the lawn closing over;
            // what stands by them stays.)
            let gone = cut.as_ref().and_then(|c| c.paths(pki));
            let paths: Vec<&(Vec<[f64; 2]>, f64)> = lay.paths.iter().enumerate().filter(|(j, _)| !gone.is_some_and(|g| g.contains(&(*j as u32)))).map(|(_, p)| p).collect();
            // R5 towns: a cemetery's ground is a churchyard's (its rows its own, nothing added), its
            // walks gravel, what it sets out on it (`town::cemetery`).
            if pk.kind == crate::town::ParkKind::Cemetery {
                stamp(&pk.pts, URBAN_GRAVEYARD, &mut urb_h);
                churchyards.push(pk.pts.clone());
                // (A foot and a half wider than drawn: a slanting walk stays a ribbon once the ground
                // smooths its squares.)
                for (a, e, half) in paths.iter().flat_map(|(pts, w)| pts.windows(2).map(move |q| (q[0], q[1], 0.5 * w + 1.5))) {
                    let (i0, j0, i1, j1) = range((a[0].min(e[0]) - half, a[1].min(e[1]) - half, a[0].max(e[0]) + half, a[1].max(e[1]) + half));
                    if i1 < 0.0 || j1 < 0.0 {
                        continue;
                    }
                    for j in j0..=j1 as usize {
                        for i in i0..=i1 as usize {
                            let h = j * HS + i;
                            // (Its link from the road over open ground outside, `cemetery::Plan::link`.)
                            let inside = crate::town::geom::contains(&pk.pts, center(i, j));
                            if ((urb_h[h] == URBAN_GRAVEYARD && inside) || (urb_h[h] == 0 && road_h[h] == 0 && !inside)) && crate::town::geom::seg_dist(center(i, j), a, e) < half {
                                urb_h[h] = URBAN_PATH;
                                if !inside {
                                    cem_links.push(h);
                                }
                            }
                        }
                    }
                }
                park_keep.extend(lay.keep.iter().copied());
                park_props.extend(lay.props.iter().copied());
                continue;
            }
            stamp_unpaved(&pk.pts, URBAN_PARK, &mut urb_h);
            park_biomes.push(pb);
            let (i0, j0, i1, j1) = range(b);
            if i1 >= 0.0 && j1 >= 0.0 {
                let mark = if pk.kind == crate::town::ParkKind::Formal { 2 } else { 1 };
                for j in j0..=j1 as usize {
                    for i in i0..=i1 as usize {
                        if crate::town::geom::contains(&pk.pts, center(i, j)) {
                            park_h[j * HS + i] = mark;
                            park_ix[j * HS + i] = park_biomes.len().min(255) as u8;
                        }
                    }
                }
            }
            // A square is gravel where a path's or a round's edge reaches past its middle (a path a
            // little wider than drawn, so a slanting one stays joined), but under a gazebo.
            let reserved = |p: [f64; 2]| lay.reserved.iter().any(|&(c, r)| crate::town::geom::dist(p, c) < r);
            let segs = paths.iter().flat_map(|(pts, w)| pts.windows(2).map(move |q| (q[0], q[1], 0.5 * w + 0.6)));
            for (a, e, half) in segs.chain(lay.rounds.iter().map(|&(c, r)| (c, c, r))) {
                let (i0, j0, i1, j1) = range((a[0].min(e[0]) - half, a[1].min(e[1]) - half, a[0].max(e[0]) + half, a[1].max(e[1]) + half));
                if i1 < 0.0 || j1 < 0.0 {
                    continue;
                }
                for j in j0..=j1 as usize {
                    for i in i0..=i1 as usize {
                        let h = j * HS + i;
                        if urb_h[h] == URBAN_PARK && park_h[h] != 0 && crate::town::geom::seg_dist(center(i, j), a, e) < half && !reserved(center(i, j)) {
                            urb_h[h] = URBAN_PATH;
                        }
                    }
                }
            }
            ponds.extend(lay.pond.clone());
            if !lay.stream.is_empty() {
                streams.push(lay.stream.clone());
            }
            mounds.extend(lay.mound);
            swells.extend(lay.swells.iter().copied());
            terraces.extend(lay.level.map(|v| (pk.pts.clone(), v)));
            park_keep.extend(lay.keep.iter().copied());
            sunk.extend(lay.sunk.iter().cloned());
            park_meta.push(ParkMeta {
                poly: pk.pts.clone(),
                bench: lay.bench,
                segs: lay.paths.iter().flat_map(|(pts, _)| pts.windows(2).map(|q| (q[0], q[1]))).collect(),
                rounds: lay.rounds.clone(),
                axis: lay.axis,
            });
            for &(c, r, kind) in &lay.features {
                // (Held to the settlement's band for its kind, as its squares' are.)
                let r = plaza::cap_radius(l.tier, kind, r);
                features.push((c, r, kind, unit(hash3(seed, crate::core::round(c[0]) as i64, crate::core::round(c[1]) as i64, 0x9a5)) * std::f64::consts::TAU));
            }
            park_props.extend(lay.props.iter().copied());
        }
        for (fi, f) in l.fields.iter().enumerate() {
            stamp_unpaved(f, URBAN_FIELD, &mut urb_h);
            if let Some(info) = l.field_info.get(fi) {
                stamp(f, crate::town::fields::square_byte(info), &mut fld_h);
                stamp(f, info.crop as u8, &mut crop_h);
            }
        }
        // Ways underground: the opening's ground stays clear; the chunk holding it draws it.
        // `size` = kind + 16 × style (0 plain, 1 a ruin's broken stair, 2 a graveyard's
        // mausoleum headhouse, 4-6 a wild site's by theme: `under::surface`).
        // (An entrance made in a building's cellar is drawn by the building: the same for each of the
        // layout's entrances, so asked once.)
        let in_building = !l.entrances.is_empty() && crate::sitelinks::building_of(world, t0, l.index as usize).is_some();
        // (A cave behind a waterfall is drawn by the app under the falling water, hidden from
        // players until found: nothing of it on the ground here, no cleared ring either.)
        let behind_fall = l.site && (l.index as usize).checked_sub(t0.settlements.len()).is_some_and(|p| t0.fall_of_poi(p).is_some());
        for e in l.entrances.iter().filter(|_| !in_building && !behind_fall) {
            use crate::town::geom::{add, mul};
            // (Roadmap 7, 193: a mausoleum where one fits inside the lot's wall, else the plain stair.)
            // (Asked of the catacombs' ways down alone: a city's sewer grates, hundreds of them, are
            // not looked up among its buildings in every chunk.)
            let in_yard = || l.buildings.iter().any(|b| b.structure == crate::town::Structure::Open && crate::town::geom::contains(&b.poly, e.at) && crate::town::cemetery::lot(&l, b).is_some_and(|p| p.mausoleum));
            let style = match e.kind {
                crate::under::UnderKind::Dungeon | crate::under::UnderKind::Crypt => 1u8,
                crate::under::UnderKind::Catacombs if in_yard() => 2,
                _ => 0,
            };
            // v63 underground: a wild site's way down by its theme (`under::surface`), and the crag
            // a dwarven hall's gate is cut into.
            let style = crate::under::surface::entrance_style(world, t0, &l, e).unwrap_or(style);
            // (A castle's is cut in its own cliff.)
            if style == crate::under::surface::STYLE_RUNE_GATE
                && l.castles.is_empty()
                && let Some(c) = crate::under::surface::Crag::new(t0, e)
                && overlaps(c.bbox())
            {
                crags.push(c);
            }
            let clear = if style == crate::under::surface::STYLE_BARROW {
                crate::under::surface::barrow_ground(e)
            } else if style == 2 {
                // The headhouse (4 × 3 squares) and a square round it.
                let side = [-e.dir[1], e.dir[0]];
                let at = |a: f64, b: f64| add(e.at, add(mul(e.dir, a * SQUARE_FT), mul(side, b * SQUARE_FT)));
                vec![at(-2.5, -2.5), at(3.5, -2.5), at(3.5, 2.5), at(-2.5, 2.5)]
            } else {
                // A street grate needs no clearing; stairs a little; mouths in the wild more.
                let r = match e.kind {
                    crate::under::UnderKind::Sewer => 3.0,
                    crate::under::UnderKind::Catacombs => 9.0,
                    _ => 18.0,
                };
                crate::town::geom::circle(e.at, r, 16)
            };
            let b = bbox(&clear);
            if overlaps(b) {
                let (i0, j0, i1, j1) = range(b);
                if i1 >= 0.0 && j1 >= 0.0 {
                    for j in j0..=j1 as usize {
                        for i in i0..=i1 as usize {
                            if crate::town::geom::contains(&clear, center(i, j)) {
                                ent_h[j * HS + i] = true;
                            }
                        }
                    }
                }
            }
            if owns(e.at) {
                let inward = add(e.at, mul(e.dir, SQUARE_FT));
                shapes.push(VectorShape { kind: ShapeKind::Entrance, size: (e.kind as u8 + 16 * style) as f32, pts: vec![local(&e.at), local(&inward)] });
            }
        }
        // Drain grates in the streets over the sewers (style 3, along the street), as each
        // sewer section works them out (`under::drain_grates`).
        if l.tier >= crate::t0::settle::Tier::City && !l.site {
            let s = crate::under::SEWER_SECTION_FT;
            let (si0, sj0) = (crate::core::floor(ox / s) as i64, crate::core::floor(oy / s) as i64);
            let (si1, sj1) = (crate::core::floor((ox + chunk_ft - 1e-6) / s) as i64, crate::core::floor((oy + chunk_ft - 1e-6) / s) as i64);
            for sj in sj0..=sj1 {
                for si in si0..=si1 {
                    for (at, dir) in crate::under::drain_grates(t0, &l, [si as f64 * s, sj as f64 * s]) {
                        if owns(at) {
                            let k = (((at[1] - hy0) / SQUARE_FT) as usize) * HS + ((at[0] - hx0) / SQUARE_FT) as usize;
                            ent_h[k] = true;
                            let along = crate::town::geom::add(at, crate::town::geom::mul(dir, SQUARE_FT));
                            shapes.push(VectorShape { kind: ShapeKind::Entrance, size: (crate::under::UnderKind::Sewer as u8 + 48) as f32, pts: vec![local(&at), local(&along)] });
                        }
                    }
                    // The sewers' mouths in the banks (styles 7-12, facing out: `under::outfalls`), the
                    // ground about them kept clear.
                    for o in crate::under::outfalls(world, t0, &l, [si as f64 * s, sj as f64 * s]) {
                        let clear = crate::town::geom::circle(o.at, 6.0, 12);
                        if overlaps(bbox(&clear)) {
                            for h in 0..HS * HS {
                                ent_h[h] |= hw[h] <= hh[h] && crate::town::geom::contains(&clear, center(h % HS, h / HS));
                            }
                        }
                        if owns(o.at) {
                            let ahead = crate::town::geom::add(o.at, crate::town::geom::mul(o.out, SQUARE_FT));
                            shapes.push(VectorShape { kind: ShapeKind::Entrance, size: (crate::under::UnderKind::Sewer as u8 + 16 * o.style()) as f32, pts: vec![local(&o.at), local(&ahead)] });
                        }
                    }
                }
            }
        }
        // Streets drawn as roads (approaches to gates, main streets, bridge streets): street
        // ground wherever they run, inside the walls or out.
        // (A castle's stone stairs near: not one whose street is removed by hand, nor one levelled.)
        let stone_here: Vec<&crate::town::stonestair::StoneStair> = l
            .stone_stairs
            .iter()
            .filter(|s| {
                let b = crate::town::geom::grow(crate::town::geom::bbox(&s.line), 40.0);
                overlaps((b[0], b[1], b[2], b[3])) && !cut.as_ref().is_some_and(|c| c.stair(&l, s)) && !s.levelled(world, t0)
            })
            .collect();
        stone_here.iter().for_each(|s| stone.near(s));
        let hand = shaper.is_some() && l.tier >= crate::town::stairs::STAIR_TIER;
        for (ri, (pts, class, width)) in l.roads.iter().enumerate() {
            if cut.as_ref().is_some_and(|c| c.road(ri)) {
                continue;
            }
            let half = 0.5 * width;
            let way = l.site && *class == YARD_WAY;
            // (A lane no broader than the stair is with its walls and a square has no paving left beside it.)
            let lane = way || *width < 12.5;
            for (si, seg) in pts.windows(2).enumerate() {
                let b = (seg[0][0].min(seg[1][0]) - half, seg[0][1].min(seg[1][1]) - half, seg[0][0].max(seg[1][0]) + half, seg[0][1].max(seg[1][1]) + half);
                // (Its edge's ramp and its houses' fronts reach further than its own squares: `town_ground`.)
                let far = town_ground::REACH_FT;
                if !l.site && overlaps((b.0 - far, b.1 - far, b.2 + far, b.3 + far)) {
                    lane_segs.push((half, seg[0], seg[1]));
                }
                if !overlaps(b) {
                    continue;
                }
                let (i0, j0, i1, j1) = range(b);
                if i1 < 0.0 || j1 < 0.0 {
                    continue;
                }
                for j in j0..=j1 as usize {
                    for i in i0..=i1 as usize {
                        let h = j * HS + i;
                        let d = crate::town::geom::seg_dist(center(i, j), seg[0], seg[1]);
                        // (Not beside a stair narrower than its way or lane.)
                        if urb_h[h] != URBAN_DECK && d < half && !(lane && stone_here.iter().any(|s| s.within(center(i, j), half).is_some())) {
                            urb_h[h] = URBAN_STREET;
                            if way {
                                if way_h.is_empty() {
                                    way_h = vec![false; HS * HS];
                                }
                                way_h[h] = true;
                            }
                            // An own square the shaping reaches (or its neighbours'), off the plazas.
                            if hand
                                && (1..=SQ).contains(&i)
                                && (1..=SQ).contains(&j)
                                && [h, h - 1, h + 1, h - HS, h + HS].iter().any(|&q| moved[q])
                                && hand_st.get(h).is_none_or(|r| r.as_ref().is_none_or(|r| d < r.d))
                                && !l.plazas.iter().any(|p| crate::town::geom::contains(&p.pts, center(i, j)))
                            {
                                if hand_st.is_empty() {
                                    hand_st = vec![None; HS * HS];
                                }
                                hand_st[h] = Some(HandStreet { key: (li as u32, ri as u32, si as u32), a: seg[0], b: seg[1], width: *width, d });
                            }
                        }
                    }
                }
            }
        }
        // Flights of steps: the squares of the street under them, square at their ends (a round
        // end would reach past the landing), never on a plaza (the street stamp paves over plazas).
        for st in l.stairs.iter().filter(|s| !s.stone && (l.site || l.tier >= crate::town::stairs::STAIR_TIER)) {
            let half = 0.5 * st.width;
            let last = st.pts.len() - 2;
            for (k, seg) in st.pts.windows(2).enumerate() {
                let b = (seg[0][0].min(seg[1][0]) - half, seg[0][1].min(seg[1][1]) - half, seg[0][0].max(seg[1][0]) + half, seg[0][1].max(seg[1][1]) + half);
                if !overlaps(b) {
                    continue;
                }
                let (i0, j0, i1, j1) = range(b);
                if i1 < 0.0 || j1 < 0.0 {
                    continue;
                }
                let plazas: Vec<&Vec<[f64; 2]>> = l.plazas.iter().filter(|p| p.kind != crate::town::PlazaKind::Bailey).map(|p| &p.pts).filter(|p| {
                    let q = bbox(p);
                    q.0 <= b.2 && q.2 >= b.0 && q.1 <= b.3 && q.3 >= b.1
                }).collect();
                let (u, len) = (crate::town::geom::sub(seg[1], seg[0]), crate::town::geom::dist(seg[0], seg[1]).max(1e-9));
                for j in j0..=j1 as usize {
                    for i in i0..=i1 as usize {
                        let c = center(i, j);
                        let t = crate::town::geom::dot(crate::town::geom::sub(c, seg[0]), u) / len;
                        if (k == 0 && t < 0.0) || (k == last && t > len) || crate::town::geom::seg_dist(c, seg[0], seg[1]) >= half {
                            continue;
                        }
                        if !plazas.iter().any(|p| crate::town::geom::contains(p, c)) {
                            stair_h.get_or_insert_with(|| vec![false; HS * HS])[j * HS + i] = true;
                        }
                    }
                }
            }
        }
        if (l.site || l.tier >= crate::town::stairs::STAIR_TIER) && !l.stairs.is_empty() {
            for ax in crate::town::stairs::axes(&l.stairs).into_iter().filter(|a| !a.stone) {
                let half = 0.5 * ax.width;
                let b = (ax.a[0].min(ax.b[0]) - half, ax.a[1].min(ax.b[1]) - half, ax.a[0].max(ax.b[0]) + half, ax.a[1].max(ax.b[1]) + half);
                if overlaps(b) {
                    let pts = vec![local(&ax.a), local(&ax.b), [(ax.s0 / SQUARE_FT) as f32, (ax.tread / SQUARE_FT) as f32]];
                    shapes.push(VectorShape { kind: ShapeKind::Stairs, size: (ax.width / SQUARE_FT) as f32, pts });
                }
            }
        }
        if l.tier == crate::t0::settle::Tier::Village {
            // The green's grass worn by feet from the road's end to the well and round it.
            for pl in l.plazas.iter().filter(|p| p.kind == crate::town::PlazaKind::Green) {
                let c = crate::town::geom::centroid(&pl.pts);
                if !overlaps((c[0] - 90.0, c[1] - 90.0, c[0] + 90.0, c[1] + 90.0)) {
                    continue;
                }
                green_paths.push((10.0, c, c));
                if crate::town::geom::dist(l.center, c) < 90.0 {
                    green_paths.push((5.0, l.center, c));
                }
            }
            // Village lanes (10 ft wide).
            for (lk, lane) in l.streets.iter().enumerate() {
                if cut.as_ref().is_some_and(|c| c.street(lk)) {
                    continue;
                }
                for seg in lane.windows(2) {
                    let b = (seg[0][0].min(seg[1][0]) - 5.0, seg[0][1].min(seg[1][1]) - 5.0, seg[0][0].max(seg[1][0]) + 5.0, seg[0][1].max(seg[1][1]) + 5.0);
                    if !overlaps(b) {
                        continue;
                    }
                    lane_segs.push((5.0, seg[0], seg[1]));
                    let (i0, j0, i1, j1) = range(b);
                    if i1 < 0.0 || j1 < 0.0 {
                        continue;
                    }
                    for j in j0..=j1 as usize {
                        for i in i0..=i1 as usize {
                            if crate::town::geom::seg_dist(center(i, j), seg[0], seg[1]) < 5.0 && urb_h[j * HS + i] != URBAN_PLAZA {
                                urb_h[j * HS + i] = URBAN_STREET;
                            }
                        }
                    }
                }
            }
        }
        // The capital's palace's court and forecourt (`interior::court_plan`), where the chunk meets
        // them: the forecourt paved, nothing added on it, its walls and the gate's piers raised with
        // the town's walls below. (A coaching inn's carriage arch with its yard, from the one plan:
        // `interior::court_and_arch`.)
        let mut courts: Vec<(u32, crate::interior::Court, Option<Vec<[f64; 2]>>)> = Vec::new();
        let mut fore_walls: Vec<([f64; 2], [f64; 2])> = Vec::new();
        let mut fore_piers: Vec<([f64; 2], [f64; 2])> = Vec::new();
        let mut fore_gates: Vec<[[f64; 2]; 3]> = Vec::new();
        let mut walks: Vec<[[f64; 2]; 4]> = Vec::new();
        match &fcut {
            Some(c) => fore_walls.extend(crate::town::fence::garden_walls(crate::town::village::wall_runs(&l), c, &mut hand_fences.gates)),
            None => fore_walls.extend(crate::town::village::wall_runs(&l)),
        }
        for b in l.buildings.iter().filter(|b| crate::town::palace::merges(&l, b)) {
            let bb = bbox(&b.poly);
            if !overlaps((bb.0 - 40.0, bb.1 - 40.0, bb.2 + 40.0, bb.3 + 40.0)) {
                continue;
            }
            let Some((c, arch)) = crate::interior::court_and_arch(world, t0, &l, b) else { continue };
            if let Some(fc) = &c.forecourt {
                stamp(&fc.yard, URBAN_PLAZA, &mut urb_h);
                let (fi0, fj0, fi1, fj1) = range(bbox(&fc.yard));
                if fi1 >= 0.0 && fj1 >= 0.0 {
                    for j in fj0..=fj1 as usize {
                        for i in fi0..=fi1 as usize {
                            if crate::town::geom::contains(&fc.yard, center(i, j)) {
                                court_h[j * HS + i] = true;
                            }
                        }
                    }
                }
                fore_walls.extend(fc.walls.iter().copied());
                fore_piers.extend(fc.piers.iter().map(|&p| (p, fc.along)));
                fore_gates.push(fc.gate);
            }
            courts.push((b.id, c, arch));
        }
        // An arena's sand open ground, with what stands on it, as its ground floor has them (`interior::arena::open`).
        let mut arenas: Vec<(u32, crate::interior::arena::Open)> = Vec::new();
        for b in l.buildings.iter().filter(|b| crate::interior::arena::is(b) && overlaps(bbox(&b.poly))) {
            let Some(o) = crate::interior::arena::open(world, t0, &l, b, true) else { continue };
            let (i0, j0, i1, j1) = range(bbox(&o.sand));
            if i1 >= 0.0 && j1 >= 0.0 {
                sand_h.resize(HS * HS, false);
                for j in j0..=j1 as usize {
                    for i in i0..=i1 as usize {
                        if crate::town::geom::contains(&o.sand, center(i, j)) {
                            (urb_h[j * HS + i], court_h[j * HS + i], sand_h[j * HS + i]) = (URBAN_PLAZA, true, true);
                        }
                    }
                }
            }
            arenas.push((b.id, o));
        }
        // (Roadmap 7, 164) An inn round its yard (a U or a court, `town::wings`): the yard cobbled as a
        // coaching inn's, as its interior shows it (`Interior::yard`).
        for b in l.buildings.iter().filter(|b| crate::town::palace::is_inn(b)) {
            let Some(arms) = crate::town::wings::ranges(&l, b).filter(|a| a.len() >= 3) else { continue };
            let u = crate::town::geom::obb(&b.poly).axis;
            let v = [-u[1], u[0]];
            let span = |d: [f64; 2]| arms.iter().flatten().map(|p| crate::town::geom::dot(*p, d)).fold((f64::MAX, f64::MIN), |(a, c), x| (a.min(x), c.max(x)));
            let ((s0, s1), (t0_, t1)) = (span(u), span(v));
            let at = |a: f64, c: f64| [u[0] * a + v[0] * c, u[1] * a + v[1] * c];
            stamp(&[at(s0, t0_), at(s1, t0_), at(s1, t1), at(s0, t1)], URBAN_PLAZA, &mut urb_h);
        }
        for b in &l.buildings {
            let bb = bbox(&b.poly);
            if !overlaps(bb) {
                continue;
            }
            match b.structure {
                crate::town::Structure::Roofed => {}
                crate::town::Structure::Open => {
                    stamp(&b.poly, URBAN_GRAVEYARD, &mut urb_h);
                    // A close's churchyard has its rows laid along it (`dress_square`).
                    let c = crate::town::geom::centroid(&b.poly);
                    if l.plazas.iter().any(|p| p.kind == crate::town::PlazaKind::TempleClose && crate::town::geom::contains(&p.pts, c)) {
                        churchyards.push(b.poly.clone());
                    } else if let Some(lp) = crate::town::cemetery::lot(&l, b).filter(|p| p.own) {
                        // (Roadmap 7, 193) A town's graveyard lot: its headstones in rows along its way
                        // in, its walk gravel from the street to the stair (`cemetery::lot`).
                        churchyards.push(b.poly.clone());
                        park_props.extend(lp.stones.iter().map(|&(p, v)| (p, libm::atan2(lp.along[1], lp.along[0]) as f32, Kind::Headstone, v, 1.0)));
                        let (a, e, w) = lp.walk;
                        let half = 0.5 * w + 1.5;
                        let (i0, j0, i1, j1) = range((a[0].min(e[0]) - half, a[1].min(e[1]) - half, a[0].max(e[0]) + half, a[1].max(e[1]) + half));
                        if i1 >= 0.0 && j1 >= 0.0 {
                            for j in j0..=j1 as usize {
                                for i in i0..=i1 as usize {
                                    let h = j * HS + i;
                                    if urb_h[h] == URBAN_GRAVEYARD && crate::town::geom::contains(&b.poly, center(i, j)) && crate::town::geom::seg_dist(center(i, j), a, e) < half {
                                        urb_h[h] = URBAN_PATH;
                                    }
                                }
                            }
                        }
                    }
                    continue;
                }
                crate::town::Structure::Ruin => {
                    stamp(&b.poly, URBAN_RUIN, &mut urb_h);
                    ruins.push(b.poly.clone());
                    continue;
                }
            }
            let (i0, j0, i1, j1) = range(bb);
            if i1 < 0.0 || j1 < 0.0 {
                continue;
            }
            let mut id = 0u16;
            // (Its ground floor rides on ground shaped by hand: `ground::pad_shift`.)
            let mut pad = b.pad_ft;
            // (The capital's palace's court open to the sky: not the building's. A lawn with gravel
            // walks, its fountain and its benches, as its ground floor has them:
            // `interior::court_plan`.)
            let (court, mut arch) = match courts.iter().position(|c| c.0 == b.id) {
                Some(k) => {
                    let (_, c, a) = courts.swap_remove(k);
                    (Some(c), Some(a))
                }
                None => (None, None),
            };
            if let Some(c) = &court {
                // (A coaching inn's yard cobbled as the street.)
                stamp(&c.court, if c.paved { URBAN_PLAZA } else { URBAN_PARK }, &mut urb_h);
                let (ci0, cj0, ci1, cj1) = range(bbox(&c.court));
                if ci1 >= 0.0 && cj1 >= 0.0 {
                    for j in cj0..=cj1 as usize {
                        for i in ci0..=ci1 as usize {
                            if crate::town::geom::contains(&c.court, center(i, j)) {
                                court_h[j * HS + i] = true;
                            }
                        }
                    }
                }
                // (The walks drawn as the ground floor has them, straight-edged on their squares: on
                // the lawn, walked over; the fountain its size there, a square's a basin.)
                for (kind, q, back) in &c.pieces {
                    let m = crate::town::geom::mean(q);
                    match *kind {
                        "garden_path" => walks.push(*q),
                        "fountain" => park_props.push((m, 0.0, Kind::Fountain, 0, (0.5 * crate::town::geom::dist(q[0], q[1]) / SQUARE_FT).max(0.75) as f32)),
                        // (A monastery's garth: its cloister well in its middle, its size there.)
                        "cloister_well" => park_props.push((m, 0.0, Kind::Well, 0, (0.8 * crate::town::geom::dist(q[0], q[1]).min(crate::town::geom::dist(q[1], q[2])) / SQUARE_FT).max(0.8) as f32)),
                        "bench" => dressing.push((m, crate::park::facing(back.map_or([0.0, 1.0], |d| [-d[0], -d[1]])), Kind::Bench, 0)),
                        // (A coaching inn's yard: its trough along its box, its barrels, its cart; as
                        // designed, a barrel or a crate put down there too: `interior::court_props`.)
                        "water_trough" | "cart" | "barrels" | "barrel" | "crate" => {
                            let (a, e) = (crate::town::geom::sub(q[1], q[0]), crate::town::geom::sub(q[3], q[0]));
                            // (Along its first side but where the other is the longer: a square one along x,
                            // as the interior draws it, whatever the rounding of its corners.)
                            let long = if crate::town::geom::dot(e, e) > 1.01 * crate::town::geom::dot(a, a) { e } else { a };
                            let kind = match *kind {
                                "water_trough" => Kind::WaterTrough,
                                "cart" => Kind::Cart,
                                "crate" => Kind::Crate,
                                _ => Kind::Barrel,
                            };
                            court_dressing.push((m, crate::park::facing([-long[1], long[0]]), kind, 0));
                        }
                        _ => {}
                    }
                }
            }
            // (Roadmap 7, 192) A coaching inn's lane: the squares between its arch's mouth and the
            // street the street's surface, two squares wide and square to the wall, a few at most
            // and only if they reach the street across bare ground.
            if let Some(q) = arch.as_ref().and_then(|a| a.as_ref()).filter(|q| q.len() == 4) {
                let (a, bb, d) = (q[0], q[1], q[3]);
                let len = crate::town::geom::dist(a, bb);
                let dn = crate::town::geom::dist(a, d);
                if len > 1e-6 && dn > 1e-6 {
                    let (u, n) = ([(bb[0] - a[0]) / len, (bb[1] - a[1]) / len], [(a[0] - d[0]) / dn, (a[1] - d[1]) / dn]);
                    let at = |t: f64, s: f64| {
                        let p = [a[0] + u[0] * t + n[0] * s, a[1] + u[1] * t + n[1] * s];
                        let (i, j) = (((p[0] - hx0) / SQUARE_FT).floor(), ((p[1] - hy0) / SQUARE_FT).floor());
                        (i >= 0.0 && j >= 0.0 && i < HS as f64 && j < HS as f64).then(|| j as usize * HS + i as usize)
                    };
                    // (Each of the mouth's two squares across: out from the wall until a street square.)
                    let mut lane: Vec<usize> = Vec::new();
                    for col in [0.125, 0.375, 0.625, 0.875] {
                        let mut run: Vec<usize> = Vec::new();
                        let mut reached = false;
                        for step in 0..6 {
                            let Some(h) = at(col * len, (step as f64 + 0.5) * SQUARE_FT) else { break };
                            if urb_h[h] == URBAN_STREET && bld_h[h] == 0 {
                                reached = true;
                                break;
                            }
                            if urb_h[h] != 0 || bld_h[h] != 0 || road_h[h] != 0 {
                                break;
                            }
                            run.push(h);
                        }
                        if reached {
                            lane.extend(run);
                        }
                    }
                    for h in lane {
                        urb_h[h] = URBAN_STREET;
                    }
                }
            }
            let (court, church) = court.map_or((None, None), |c| (Some(c.court), c.church));
            let arena = arenas.iter().position(|a| a.0 == b.id).map(|k| arenas.swap_remove(k).1);
            if let Some(o) = &arena {
                arena_shapes(o, ox, oy, &mut shapes);
            }
            let open_ground = court.as_ref().or(arena.as_ref().map(|o| &o.sand));
            // (An arena's walls where its floor plan has them.)
            let foot = arena.as_ref().map_or(&b.poly, |o| &o.wall);
            for j in j0..=j1 as usize {
                for i in i0..=i1 as usize {
                    if crate::town::geom::contains(foot, center(i, j)) && !open_ground.is_some_and(|q| crate::town::geom::contains(q, center(i, j))) {
                        if id == 0 {
                            // (R5 M20: a building on a deck stands at the deck's level.)
                            if b.deck.is_none() {
                                pad += crate::ground::pad_shift(&world.file.edits, t0, &b.poly, b.pad_ft);
                            }
                            refs.push((l.index, b.id));
                            wards.push(b.ward as u8);
                            let battlements = crate::interior::battlements(b);
                            // (A castle's keep with no pieces: its top in the high two bits.)
                            let top = if battlements.is_some() { crate::town::plain_keep_top(b, world.stream("keep.tops")) } else { 0 };
                            polys.push((
                                foot.iter().map(|p| [((p[0] - ox) / SQUARE_FT) as f32, ((p[1] - oy) / SQUARE_FT) as f32]).collect(),
                                b.floors,
                                crate::town::roof::roof_byte(&l, b, battlements.is_some()),
                                crate::core::round(battlements.unwrap_or(0.0) / SQUARE_FT) as u8 | top << 6,
                                crate::town::roof::look_bytes(&l, b),
                            ));
                            // (Each piece's code, how it is topped above it: `town::keep_tops`.)
                            let tops = crate::town::keep_tops(b, world.stream("keep.tops"));
                            let mut parts: Vec<(u8, Vec<[f32; 2]>)> = b.parts.iter().zip(&tops).map(|(p, &top)| (part_code(p.kind) | top << 4, p.poly.iter().map(local).collect())).collect();
                            parts.extend(court.as_ref().map(|q| (COURT_PART, q.iter().map(local).collect())));
                            parts.extend(church.as_ref().map(|q| (CHURCH_PART, q.iter().map(local).collect())));
                            // (A villa: its main range and its back wing, roofed apart.)
                            if let Some((main, wing)) = crate::interior::cross_wing_of(world, t0, &l, b) {
                                parts.push((MAIN_RANGE_PART, main.iter().map(local).collect()));
                                parts.push((CROSS_WING_PART, wing.iter().map(local).collect()));
                            }
                            // (A city's town hall on its arcade: its piers along the front.)
                            // (A coaching inn's carriage arch likewise: its piers either side of it.)
                            // (Its arch found with its court, else `arch_front`.)
                            if let Some(front) = crate::interior::arcade_front(world, t0, &l, b).or_else(|| arch.take().unwrap_or_else(|| crate::interior::arch_front(world, t0, &l, b))) {
                                parts.push((ARCADE_PART, front.iter().map(local).collect()));
                            }
                            // (An arena: its sand inside its stands, the passages through them.)
                            if let Some(o) = &arena {
                                parts.push((SAND_PART | crate::interior::arena::build_of(&l, b) << 4, o.sand.iter().map(local).collect()));
                                parts.extend(o.gates.iter().map(|q| (ARENA_GATE_PART, q.iter().map(local).collect())));
                                parts.extend(o.door.iter().map(|q| (ARENA_DOOR_PART, q.iter().map(local).collect())));
                            }
                            // (An L, a U or a court: its ranges, `town::wings`.)
                            for q in crate::town::wings::ranges(&l, b).into_iter().flatten() {
                                parts.push((RANGE_PART, q.iter().map(local).collect()));
                            }
                            // (0.68 cities: a flat roof walked on: what stands on it, as its interior has it.)
                            parts.extend(crate::interior::roof_plan(world, t0, &l, b).map(|p| (ROOF_PLAN_PART, roof_plan_points(&p, local(&p.origin)))));

                            poly_parts.push(parts);
                            id = refs.len().min(u16::MAX as usize) as u16;
                        }
                        let h = j * HS + i;
                        bld_h[h] = id;
                        lift[h] = pad + STOREY_FT * b.floors as f32 - hh[h];
                        hh[h] = pad + STOREY_FT * b.floors as f32;
                    }
                }
            }
        }
        // Walls (8 ft thick), towers and gates, a palace's forecourt (`walls::build`): raised stone,
        // then the same as vectors.
        walls::build(
            &walls::Ctx { l: &l, seed, hx0, hy0, bld_h: &bld_h, hw: &hw, ground_h: &ground_h, fence_gaps: &fence_gaps, fore_piers: &fore_piers, fore_gates: &fore_gates, walks: &walks },
            walls::Halo { hh: &mut hh, lift: &mut lift, urb_h: &mut urb_h, shapes: &mut shapes, gates: &mut gates },
            fore_walls,
            center,
            range,
            overlaps,
            owns,
            local,
        );
        // A castle's built stone stairs, over the ground as it lies.
        for &st in &stone_here {
            stone_stairs::lay(
                st,
                stone_stairs::Halo { hh: &mut hh, lift: &mut lift, urb_h: &mut urb_h, bld_h: &bld_h, moved: &moved },
                &mut stone,
                &mut shapes,
                |i, j| tile.padded[sidx(i as i64 - 1, j as i64 - 1)],
                center,
                range,
                overlaps,
                owns,
                local,
            );
        }
        // Deck style: 0 pier, else `bridge_style`.
        let style = |d: &Vec<[f64; 2]>| bridge_style(seed, &l, d);
        for (d, size) in l.bridges.iter().enumerate().filter(|(k, _)| !cut_deck(*k)).map(|(_, d)| (d, style(d))).chain(l.piers.iter().map(|d| (d, 0.0))) {
            // (0.68 cities: a stone one a fort stands on, either side of it, its road there paved; a town's planks run through.)
            let pieces = l.forts.iter().find(|f| l.tier >= crate::t0::settle::Tier::City && crate::town::geom::contains(d, f.at)).map_or_else(|| vec![d.clone()], |f| f.deck_pieces(d));
            for d in pieces.iter().filter(|d| owns(crate::town::geom::centroid(d))) {
                shapes.push(VectorShape { kind: ShapeKind::Deck, size, pts: d.iter().map(local).collect() });
            }
        }
        // R5 M20: a port's breakwater armoured where water meets it, its lighthouse's lantern, the
        // boats moored by its piers, bollards along them.
        // (0.68 cities: and the foot of the fort on a town's bridge.)
        for f in &l.forts {
            let (line, runs) = f.foot();
            armour(&line, &runs, &hh, &hw, hx0, hy0, &owns, &local, &mut shapes);
        }
        for m in &l.moles {
            armour(&m.pts, &m.edges(crate::town::harbour::MOLE_HEAD_FT), &hh, &hw, hx0, hy0, &owns, &local, &mut shapes);
        }
        // P2 160: a timber quay front planked over (a stone one is the quay's paving).
        // (Roadmap 7: drawn as the hand shore quay's planks, `Deck` style 4, in ~40 ft pieces each
        // owned where its middle is.)
        for q in crate::town::harbour::quays_kept(world, &l) {
            for piece in q.band_pieces(8).iter().filter(|p| owns(crate::town::geom::centroid(p))) {
                if q.timber {
                    shapes.push(VectorShape { kind: ShapeKind::Deck, size: 4.0, pts: piece.iter().map(local).collect() });
                    continue;
                }
                // (A stone one's coping along its face, the water on the line's left.)
                let h = piece.len() / 2;
                let (a, e, b) = (piece[0], piece[h - 1], piece[piece.len() - 1]);
                let flip = (e[0] - a[0]) * (b[1] - a[1]) - (e[1] - a[1]) * (b[0] - a[0]) > 0.0;
                let pts: Vec<[f32; 2]> = (0..h).map(|j| if flip { h - 1 - j } else { j }).map(|j| local(&piece[j])).collect();
                shapes.push(VectorShape { kind: ShapeKind::Coping, size: (2.2 / SQUARE_FT) as f32, pts });
            }
        }
        for b in l.buildings.iter().filter(|b| crate::town::harbour::is_lighthouse(b)) {
            let c = crate::town::geom::mean(&b.poly);
            if owns(c) {
                // (Roadmap 7 P8: the size its tower's radius at the foot, the top drawn tapering in from it.)
                let r = b.poly.iter().map(|p| crate::town::geom::dist(*p, c)).sum::<f64>() / b.poly.len().max(1) as f64;
                shapes.push(VectorShape { kind: ShapeKind::Lantern, size: (r / SQUARE_FT) as f32, pts: vec![local(&c)] });
            }
        }
        for m in &l.moored {
            use crate::town::harbour::Afloat;
            let look = (hash2(seed ^ 0xb0a7, crate::core::round(m.at[0]) as i64, crate::core::round(m.at[1]) as i64) >> 20) as u8 & 3;
            match m.kind {
                Afloat::Cog => {
                    if owns(m.at) {
                        let bow = [m.at[0] + libm::cos(m.rot as f64) * SQUARE_FT, m.at[1] + libm::sin(m.rot as f64) * SQUARE_FT];
                        shapes.push(VectorShape { kind: ShapeKind::Ship, size: m.length / SQUARE_FT as f32, pts: vec![local(&m.at), local(&bow), [(look & 1) as f32, 0.0]] });
                    }
                }
                Afloat::Rowboat => dock.push((m.at, m.rot, Kind::Rowboat, look, true)),
                Afloat::FishingBoat => dock.push((m.at, m.rot, Kind::FishingBoat, look, true)),
                Afloat::Buoy => dock.push((m.at, 0.0, Kind::Buoy, look, true)),
            }
        }
        // (0.68 cities: and the boats along its canals.)
        for (at, rot) in crate::town::canal::boats(&l) {
            dock.push((at, rot, Kind::Rowboat, (hash2(seed ^ 0xb0a7, crate::core::round(at[0]) as i64, crate::core::round(at[1]) as i64) >> 20) as u8 & 3, true));
        }
        for d in l.piers.iter().filter(|d| overlaps(bbox(d))) {
            pier_bollards(d, seed, &mut dock);
        }
        props.extend(l.props.iter().copied());
        for q in l.bastions.iter().filter(|q| overlaps(bbox(q))) {
            props.extend(crate::town::wallside::bastion_props(q, l.wall_style_at(crate::town::geom::centroid(q)).thickness()));
        }
        for m in &l.monuments {
            statues.push(crate::town::geom::centroid(m));
        }
    }
    // The hand-built part (`hand::build`): what stands along water drawn by hand, quays, piers and
    // breakwaters built by hand, crossings put down by hand, roads drawn by hand, decks over
    // water, and the road crossings drawn as vectors.
    let hand::Built { quay_h, path_near, path_h, path_stairs, path_runs } = hand::build(
        &hand::Ctx { world, t0, seed, sea, hx0, hy0, span, shaper: &shaper, crossings: &crossings, crossing_shapes: &crossing_shapes, islet_decks: &islet_decks, lined_decks: &lined_decks, look_h: &look_h, bld_h: &bld_h, hw: &hw },
        hand::Halo { hh: &mut hh, lift: &mut lift, road_h: &mut road_h, urb_h: &mut urb_h, shapes: &mut shapes, dock: &mut dock, stalls: &mut stalls },
        center,
        range,
        overlaps,
        owns,
        local,
    );
    let road_bed = hh.clone();
    let mut biome = vec![Biome::Grassland; n];
    let mut slope = vec![0f64; n];
    // (The warp as `T0::biome_warp` gives it, its noise cells kept along the scan.)
    let mut warp = t0.biome_warper();
    // Steps on slopes made by hand, by street segment and way up: (segment start, its direction,
    // street width, the squares' places along it).
    let mut hand_runs = hand_steps::HandRuns::new();
    // (Footpaths drawn by hand: their steps, `hand::build`.)
    for &(key, up, a, u, width, t) in &path_runs {
        hand_runs.entry((key, up)).or_insert((a, u, width, Vec::new())).3.push(t);
    }
    for j in 0..SQ {
        for i in 0..SQ {
            let k = j * SQ + i;
            let (x, y) = (ox + (i as f64 + 0.5) * SQUARE_FT, oy + (j as f64 + 0.5) * SQUARE_FT);
            biome[k] = Biome::from_u8(t0.sample_biome(x, y, warp(x, y))[0]);
            let c = sidx(i as i64, j as i64);
            let h = (j + 1) * HS + i + 1;
            // (Over a created settlement's pad or track, from the padded heights.)
            let plain = || match &made {
                Some(_) => {
                    let at = |dx: f64, dy: f64, c: usize| base_at(x + dx, y + dy, c);
                    ((at(2.5, 0.0, c + 1) - at(-2.5, 0.0, c - 1)) as f64 / 5.0, (at(0.0, 2.5, c + PADDED) - at(0.0, -2.5, c - PADDED)) as f64 / 5.0)
                }
                None => ((tile.padded[c + 1] - tile.padded[c - 1]) as f64 / 5.0, (tile.padded[c + PADDED] - tile.padded[c - PADDED]) as f64 / 5.0),
            };
            let (gx, gy) = match &shaper {
                Some(s) if [h, h - 1, h + 1, h - HS, h + HS].iter().any(|&q| moved[q]) => {
                    let at = |dx: f64, dy: f64, c: usize| s.at_point(x + dx, y + dy, base_at(x + dx, y + dy, c), hw[h]) as f64;
                    ((at(2.5, 0.0, c + 1) - at(-2.5, 0.0, c - 1)) / 5.0, (at(0.0, 2.5, c + PADDED) - at(0.0, -2.5, c - PADDED)) / 5.0)
                }
                _ => plain(),
            };
            slope[k] = crate::core::sqrt(gx * gx + gy * gy);
            // Steps on a city street's slope made by hand, or paving again where shaping levelled a
            // flight, judged by the climb along the street (square by square: a pure function of
            // the square, so chunks agree).
            if let Some(Some(st)) = hand_st.get(h) {
                let len = crate::town::geom::dist(st.a, st.b).max(1e-9);
                let u = [(st.b[0] - st.a[0]) / len, (st.b[1] - st.a[1]) / len];
                let (px, py) = plain();
                let (along, was) = ((gx * u[0] + gy * u[1]).abs(), (px * u[0] + py * u[1]).abs());
                let prm = crate::town::stairs::StairParams::DEFAULT;
                let flight = stair_h.as_ref().is_some_and(|s| s[h]);
                // (A flight by the slope's whole grade: its square's nearest line may be a street
                // crossing it. A plateau's top is flat, steps or not before.)
                if flight && slope[k] < prm.g_off && (plat_w[h] >= 0.5 || slope[k] < crate::core::sqrt(px * px + py * py) - HAND_MARGIN) {
                    stair_h.as_mut().expect("a flight")[h] = false;
                } else if !flight && along >= prm.g_on && along >= was + HAND_MARGIN && slope[k] < HAND_CLIFF && urb_h[h] == URBAN_STREET && road_h[h] == 0 && hw[h] <= hh[h] {
                    stair_h.get_or_insert_with(|| vec![false; HS * HS])[h] = true;
                    let t = crate::town::geom::dot([x - st.a[0], y - st.a[1]], u);
                    let up = gx * u[0] + gy * u[1] > 0.0;
                    hand_runs.entry((st.key, up)).or_insert((st.a, u, st.width, Vec::new())).3.push(t);
                }
            }
        }
    }

    hand_steps::push_shapes(&hand_runs, &mut shapes, local);

    // Micro-relief (dry ground only): the continuous field (`relief_field`), or with the world's
    // `legacy_relief` the old stamps from global feature cells.
    let micro_relief::Raised { base: relief_base, soft, swamp: swamp_m } = micro_relief::raise(world, t0, gsx, gsy, &mut hh, &mut hw);
    // Behind and below a waterfall its shelf stays as the river carved it (`rivers::ledge`).
    for f in t0.rivers.falls_touching([hx0, hy0, hx0 + span, hy0 + span]).filter(|f| f.bank.is_some()) {
        for (h, v) in hh.iter_mut().enumerate() {
            if crate::lod::rivers::ledge_zone(f, center(h % HS, h / HS)) {
                *v = relief_base[h];
            }
        }
    }
    // Micro-relief never lifts or digs a road bed, a building, a street, a field or the ground
    // at a way underground.
    let protected: Vec<bool> =
        (0..HS * HS).map(|h| road_h[h] != 0 || bld_h[h] != 0 || in_town[h] || ent_h[h] || matches!(urb_h[h], URBAN_STREET | URBAN_PLAZA | URBAN_WALL | URBAN_TOWER | URBAN_TOWER_FLOOR | URBAN_FIELD | URBAN_YARD)).collect();
    for h in 0..HS * HS {
        if protected[h] {
            hh[h] = road_bed[h];
        }
    }
    // Plateaus are flat: micro-relief fades out over them (empty when nothing is shaped here).
    for (h, &w) in plat_w.iter().enumerate() {
        if w > 0.0 {
            hh[h] = road_bed[h] + (hh[h] - road_bed[h]) * (1.0 - w);
        }
    }
    // (A swamp's water table stays under ground kept as it was: roads, buildings, fields, plateaus.)
    for h in 0..swamp_m.len() {
        if swamp_m[h] && (protected[h] || plat_w.get(h).is_some_and(|&w| w > 0.0)) {
            hw[h] = hw[h].min(hh[h] - 0.3);
        }
    }
    // v63 underground: a crag raised behind a dwarven hall's gate on flat ground (its rock drawn
    // below); buildings keep their pads.
    let mut crag_h = vec![0f32; if crags.is_empty() { 0 } else { HS * HS }];
    // Per square: 1 the face or its rim (rock), 2 by the face (inked; the rest of the crag soft).
    let mut crag_m = vec![0u8; crag_h.len()];
    let mut crag_w = vec![0f32; crag_h.len()];
    for c in &crags {
        let (i0, j0, i1, j1) = range(c.bbox());
        if i1 < 0.0 || j1 < 0.0 {
            continue;
        }
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let h = j * HS + i;
                let p = center(i, j);
                if bld_h[h] == 0 {
                    crag_h[h] += c.lift(p) as f32;
                    crag_w[h] = crag_w[h].max(c.apron(p) as f32);
                }
                crag_m[h] |= u8::from(c.rock(p)) | 2 * u8::from(c.by_face(p));
            }
        }
    }
    // The micro-relief under it and just past its back fades out (no hollow cut into it).
    for (h, &w) in crag_w.iter().enumerate().filter(|&(_, &w)| w > 0.0) {
        hh[h] += crag_h[h] - w * (hh[h] - relief_base[h]);
    }
    // A camp's clearing is level: the ground eases to one height from just past the rim to
    // three quarters of the way in (so the tents stand on one tier). That height is the mean
    // of the ground in it when the chunk holds it all (camps are placed so), else the layout's
    // (moved as a building's pad is by ground shaped by hand). A clearing a building stands in
    // (a hag's hut's) is always the layout's: its building's floor.
    for (poly, level, built) in &yards {
        let c = crate::town::geom::centroid(poly);
        let reach = poly.iter().map(|q| crate::town::geom::dist(*q, c)).fold(0.0, f64::max);
        let b = (c[0] - 1.2 * reach, c[1] - 1.2 * reach, c[0] + 1.2 * reach, c[1] + 1.2 * reach);
        if !overlaps(b) {
            continue;
        }
        let (i0, j0, i1, j1) = range(b);
        if i1 < 0.0 || j1 < 0.0 {
            continue;
        }
        let whole = b.0 >= ox && b.1 >= oy && b.2 < ox + chunk_ft && b.3 < oy + chunk_ft;
        let level = if whole && !built {
            let inside: Vec<f32> = (j0..=j1 as usize).flat_map(|j| (i0..=i1 as usize).map(move |i| (i, j))).filter(|&(i, j)| crate::town::geom::contains(poly, center(i, j))).map(|(i, j)| hh[j * HS + i]).collect();
            if inside.is_empty() { *level } else { inside.iter().sum::<f32>() / inside.len() as f32 }
        } else {
            *level + crate::ground::pad_shift(&world.file.edits, t0, poly, *level)
        };
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let h = j * HS + i;
                let t = ((crate::town::geom::dist(center(i, j), c) / reach - 0.75) / 0.4).clamp(0.0, 1.0);
                let w = 1.0 - crate::core::noise::hermite(t);
                if w > 0.0 && road_h[h] == 0 && bld_h[h] == 0 {
                    hh[h] += (level - hh[h]) * w as f32;
                    if swamp_m.get(h) == Some(&true) {
                        hw[h] = hw[h].min(hh[h] - 0.3);
                    }
                }
            }
        }
    }
    // Parks' ground where their features stand, each square by its place alone (chunks agree): a
    // common's swells (easing out over their radius); a formal garden laid level (eased to the
    // streets over 24 ft in, cut or filled no more than a quarter of the way in, to 8 ft), its raised
    // features then standing on the terrace.
    let at_ease = |h: usize| road_h[h] == 0 && bld_h[h] == 0;
    let mut terraced = vec![false; if terraces.is_empty() { 0 } else { HS * HS }];
    for sw in &swells {
        let (c, r) = (sw.at, sw.reach());
        let (i0, j0, i1, j1) = range((c[0] - r, c[1] - r, c[0] + r, c[1] + r));
        if i1 < 0.0 || j1 < 0.0 {
            continue;
        }
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let h = j * HS + i;
                if at_ease(h) && hw[h] <= hh[h] {
                    hh[h] += sw.lift(center(i, j));
                }
            }
        }
    }
    for (pts, level) in &terraces {
        let (i0, j0, i1, j1) = range(bbox(pts));
        if i1 < 0.0 || j1 < 0.0 {
            continue;
        }
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let h = j * HS + i;
                let din = crate::park::depth(pts, center(i, j));
                if din > 0.0 && at_ease(h) && hw[h] <= hh[h] {
                    // (Cut or filled no more than a quarter of the way in, to 8 ft: where the ground
                    // drawn strays from the plan, the terrace eases to it.)
                    let cap = (0.25 * din).min(8.0) as f32;
                    let target = level.clamp(hh[h] - cap, hh[h] + cap);
                    hh[h] += (target - hh[h]) * smoothstep(0.0, 24.0, din) as f32;
                    hw[h] = hw[h].min(hh[h] - 4.0);
                    terraced[h] = true;
                }
            }
        }
    }
    // Plaza features stand a tier above the paving (a fountain's rim, a planter, a cross's
    // steps), a formal garden's above its terrace: every square whose centre lies within the round.
    let floor = if terraced.is_empty() { Vec::new() } else { hh.clone() };
    for &(fc, r, _, _) in &features {
        let b = (fc[0] - r, fc[1] - r, fc[0] + r, fc[1] + r);
        if !overlaps(b) {
            continue;
        }
        let (i0, j0, i1, j1) = range(b);
        if i1 < 0.0 || j1 < 0.0 {
            continue;
        }
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let h = j * HS + i;
                if crate::town::geom::dist(center(i, j), fc) <= r && road_h[h] == 0 && bld_h[h] == 0 {
                    hh[h] = if terraced.get(h).is_some_and(|&t| t) { floor[h] } else { road_bed[h] } + (TIER_FT * 1.05) as f32;
                }
            }
        }
    }
    // Then by how far it is from the water's edge, a pond dug to its level (0.3 ft deep at its rim,
    // 0.2 ft deeper a foot in, to 3.5), its banks from 0.3 ft above the water (rising a tenth of a
    // foot a foot) eased out to the ground round it over its band, and no steeper than 0.35 from there
    // out to 30 ft past it, the water's level held a square past the rim (further out, well under the
    // ground: no wet shore drawn); a stream's bed below its water's level along it, its banks cut back
    // no steeper than three in ten for 40 ft and banked up where the ground beside it lies low; a
    // formal garden's parterres sunk inside their hedges; a raised tier 6 ft up, easing out over 20 ft
    // (no steeper than one in two).
    // (A park's own water and the two squares round it: `edges` bit 32, where the ground's drawing
    // keeps its dry fringe off the water's bed.)
    // (A swamp's pools too: the ground's drawing follows their edges.)
    let mut park_wet = if swamp_m.is_empty() { vec![false; HS * HS] } else { swamp_m.clone() };
    for pond in &ponds {
        let (pts, level) = (&pond.pts, pond.level);
        let b = bbox(pts);
        let r = pond.band;
        const CONE: f64 = crate::park::POND_CONE;
        let (i0, j0, i1, j1) = range((b.0 - r - CONE, b.1 - r - CONE, b.2 + r + CONE, b.3 + r + CONE));
        if i1 < 0.0 || j1 < 0.0 {
            continue;
        }
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let h = j * HS + i;
                let p = center(i, j);
                let edge = (0..pts.len()).map(|e| crate::town::geom::seg_dist(p, pts[e], pts[(e + 1) % pts.len()])).fold(f64::MAX, f64::min);
                let inside = crate::town::geom::contains(pts, p);
                // (Past the band, other water's ground is left as it is.)
                if !at_ease(h) || (!inside && (edge >= r + CONE || (edge >= r && hw[h] > hh[h] - 1.0))) {
                    continue;
                }
                park_wet[h] |= inside || edge <= 2.0 * SQUARE_FT;
                // (Its own water there, whatever level a sea or river nearby would give it.)
                if inside {
                    hh[h] = level - (0.3 + 0.2 * edge).min(3.5) as f32;
                    hw[h] = level;
                } else {
                    hh[h] = crate::park::pond_bank(hh[h] as f64, edge, level as f64, r) as f32;
                    // (Within the band, 4 ft under the ground, never the land's no-water level: the
                    // water's surface between squares then meets the ground along the rim, not in
                    // steps at the squares.)
                    hw[h] = if edge <= SQUARE_FT {
                        level
                    } else if edge < r {
                        hh[h] - 4.0
                    } else {
                        hw[h].min(hh[h] - 4.0)
                    };
                }
            }
        }
    }
    for pts in &streams {
        let half = 0.5 * crate::park::STREAM_FT;
        const BANK: f64 = crate::park::STREAM_BANK;
        let b = pts.iter().fold((f64::MAX, f64::MAX, f64::MIN, f64::MIN), |a, q| (a.0.min(q.0[0]), a.1.min(q.0[1]), a.2.max(q.0[0]), a.3.max(q.0[1])));
        let r = half + BANK;
        let (i0, j0, i1, j1) = range((b.0 - r, b.1 - r, b.2 + r, b.3 + r));
        if i1 < 0.0 || j1 < 0.0 {
            continue;
        }
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let h = j * HS + i;
                let p = center(i, j);
                if !at_ease(h) || hw[h] > hh[h] {
                    continue;
                }
                // The nearest point of its line, and the water's level there.
                let mut best: Option<(f64, f32)> = None;
                for s in pts.windows(2) {
                    let (q, t) = crate::park::project(s[0].0, s[1].0, p);
                    let d = crate::town::geom::dist(p, q);
                    if best.is_none_or(|x| d < x.0) {
                        best = Some((d, s[0].1 + (s[1].1 - s[0].1) * t as f32));
                    }
                }
                let Some((d, wl)) = best.filter(|x| x.0 < r) else { continue };
                park_wet[h] |= d < half + 2.0 * SQUARE_FT;
                // (The highest its water stands within a square and a half more than that: the water of
                // the square beside it upstream, on a falling stream.)
                let reach = d + 1.5 * SQUARE_FT;
                let mut up = wl;
                for s in pts.windows(2) {
                    let (q, t) = crate::park::project(s[0].0, s[1].0, p);
                    let dq = crate::town::geom::dist(p, q);
                    let ab = crate::town::geom::dist(s[0].0, s[1].0).max(1e-9);
                    if dq < reach {
                        let dt = crate::core::sqrt(reach * reach - dq * dq) / ab;
                        for tt in [(t - dt).max(0.0), (t + dt).min(1.0)] {
                            up = up.max(s[0].1 + (s[1].1 - s[0].1) * tt as f32);
                        }
                    }
                }
                if d < half {
                    hh[h] = hh[h].min(wl - (0.4 + 0.8 * (1.0 - d / half)) as f32);
                    hw[h] = wl;
                } else {
                    // (Cut back three in ten, and banked up where the ground beside it lies low: its
                    // water never stands above its banks.)
                    hh[h] = hh[h].min(crate::park::stream_bank(wl as f64, d - half) as f32);
                    // (0.3 ft over the water beside it out to 15 ft from its edge, then down a tenth of
                    // a foot a foot.)
                    if d < half + 25.0 {
                        hh[h] = hh[h].max(up + (0.3 - 0.1 * (d - half - 15.0).max(0.0)) as f32);
                    }
                    hw[h] = if d < half + SQUARE_FT { wl.min(hh[h] - 0.1) } else { hh[h] - 4.0 };
                }
            }
        }
    }
    // P146: water drawn by hand, as a park's: its squares and the two round it `edges` bit 32 (the
    // ground's drawing follows the water's edge, not the squares), and the dry squares by its
    // shore take its level (kept under their ground) instead of the land's no-water one, so the
    // surface between squares meets the ground along the shore, not in torn steps at the squares.
    // (`by_hand_water`: those squares, for the guarantee: no knoll in a cell the water reaches.)
    let mut by_hand_water = Vec::new();
    if let Some(sh) = shaper.as_ref().filter(|s| s.has_waters()) {
        by_hand_water = vec![false; HS * HS];
        for h in 0..HS * HS {
            let p = center(h % HS, h / HS);
            if hw[h] > hh[h] {
                let own = sh.outline_level(p[0], p[1]).is_some();
                park_wet[h] |= own;
                by_hand_water[h] = own;
                continue;
            }
            if let Some((_, d, l)) = sh.water_edge(p[0], p[1], 2.0 * SQUARE_FT, sea) {
                park_wet[h] = true;
                by_hand_water[h] = true;
                if d <= 1.5 * SQUARE_FT {
                    hw[h] = hw[h].max((l as f32).min(hh[h] - 0.3));
                }
            }
        }
    }
    for q in &sunk {
        let (i0, j0, i1, j1) = range(bbox(q));
        if i1 < 0.0 || j1 < 0.0 {
            continue;
        }
        let (a, b) = crate::park::SUNK_BANK;
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let h = j * HS + i;
                let din = crate::park::depth(q, center(i, j));
                if din > 0.0 && at_ease(h) && hw[h] <= hh[h] {
                    let w = 0.5 * ((din - a) / (b - a)).clamp(0.0, 1.0) + 0.5 * smoothstep(a, b, din);
                    hh[h] -= (crate::park::SUNK_FT * w) as f32;
                    hw[h] = hw[h].min(hh[h] - 4.0);
                }
            }
        }
    }
    for &(c, r) in &mounds {
        let reach = r + 20.0;
        let (i0, j0, i1, j1) = range((c[0] - reach, c[1] - reach, c[0] + reach, c[1] + reach));
        if i1 < 0.0 || j1 < 0.0 {
            continue;
        }
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let h = j * HS + i;
                let d = crate::town::geom::dist(center(i, j), c);
                if at_ease(h) && d < reach && hw[h] <= hh[h] {
                    hh[h] += (6.0 * (1.0 - smoothstep(r, reach, d))) as f32;
                }
            }
        }
    }
    // v63 countryside: hedgerows, dry-stone walls and fences (not on a road or water), orchards,
    // copses, windmills' sails and water wheels (`town::rural`).
    let mut rural = crate::town::rural::Battle::default();
    {
        let hilly = matches!(cliff_pad, std::borrow::Cow::Owned(_));
        let blocked = |p: [f64; 2]| {
            let (i, j) = (((p[0] - ox) / SQUARE_FT).floor() as i64, ((p[1] - oy) / SQUARE_FT).floor() as i64);
            if i < -1 || j < -1 || i > SQ as i64 || j > SQ as i64 {
                return false;
            }
            hw[(j + 1) as usize * HS + (i + 1) as usize] > hh[(j + 1) as usize * HS + (i + 1) as usize] || (-1..=1).any(|dy| (-1..=1).any(|dx| tile_mask.get(sidx(i + dx, j + dy)).is_some_and(|&r| r != 0))) || (hilly && {
                // (Item 172: nor over a hill's cliff face; the run breaks there.)
                let s = sidx(i, j);
                let (gx, gy) = ((cliff_pad[s + 1] - cliff_pad[s - 1]) as f64 / 5.0, (cliff_pad[s + PADDED] - cliff_pad[s - PADDED]) as f64 / 5.0);
                gx * gx + gy * gy >= cliff::CLIFF_SLOPE * cliff::CLIFF_SLOPE
            })
        };
        let rect = [ox, oy, ox + chunk_ft, oy + chunk_ft];
        for l in &rural_ls {
            let fcut = crate::town::fence::FenceCut::of(world, t0, l);
            crate::town::rural::battle(l, t0, rect, &blocked, fcut.as_ref(), &mut rural);
        }
        // (Roadmap 6 R6: parks' hedges and yard walls changed by hand, fences drawn by hand (cut by
        // water alone), then the eraser's gaps through all of them.)
        if !hand_fences.runs.is_empty() || !hand_fences.gates.is_empty() {
            crate::town::fence::take(&hand_fences, rect, &mut rural);
        }
        if !world.file.edits.fences.is_empty() {
            let wet = |p: [f64; 2]| {
                let (i, j) = (((p[0] - ox) / SQUARE_FT).floor() as i64, ((p[1] - oy) / SQUARE_FT).floor() as i64);
                i >= -1 && j >= -1 && i <= SQ as i64 && j <= SQ as i64 && hw[(j + 1) as usize * HS + (i + 1) as usize] > hh[(j + 1) as usize * HS + (i + 1) as usize]
            };
            crate::town::fence::drawn(&world.file.edits, rect, &wet, &mut rural);
        }
        crate::town::fence::cut_gaps(&fence_gaps, &mut rural);
    }
    // (Roadmap 6 R6: a high wall, generated run changed or drawn by hand, raised as a garden wall
    // is, `HIGH_WALL_FT` tall, over the halo too; drawn by `rural::shapes`. A square stands on it
    // when its middle lies by it and over it, from its start up to short of its end, none on a
    // building's entrance: a gate's opening (`fence::gate_span`) always leaves one square free.)
    for &(a, b, _) in rural.runs.iter().filter(|r| r.2 == crate::town::rural::RunKind::Wall) {
        let half = 0.5 * crate::interior::FORE_WALL_FT;
        let l = crate::town::geom::dist(a, b);
        if l < 1e-6 {
            continue;
        }
        let u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        let r = half + 1.5;
        let (i0, j0, i1, j1) = range((a[0].min(b[0]) - r, a[1].min(b[1]) - r, a[0].max(b[0]) + r, a[1].max(b[1]) + r));
        if i1 < 0.0 || j1 < 0.0 {
            continue;
        }
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let h = j * HS + i;
                let d = crate::town::geom::sub(center(i, j), a);
                let t = crate::town::geom::dot(d, u);
                if bld_h[h] != 0 || ent_h[h] || hw[h] > hh[h] || matches!(urb_h[h], URBAN_WALL | URBAN_TOWER | URBAN_TOWER_FLOOR) || !(0.0..l).contains(&t) || crate::town::geom::cross(u, d).abs() > half + 1.5 {
                    continue;
                }
                urb_h[h] = URBAN_WALL;
                hh[h] = hh[h].max(ground_h[h] + HIGH_WALL_FT);
                lift[h] = hh[h] - ground_h[h];
            }
        }
    }
    // 0.68: the farm tracks and farmyards' trodden ground (halo, cover as `road_cover`'s), the yards' own ground and the
    // barns, raised as walls are.
    let mut track_h: Vec<f32> = Vec::new();
    for l in &rural_ls {
        let tracks = l.tracks.iter().flat_map(|t| t.windows(2).map(|s| (s[0], s[1], 0.5 * crate::town::tracks::TRACK_W)));
        for (a, b, half) in tracks.chain(l.farmyards.iter().flat_map(|y| y.trodden())) {
            let r = half + SQUARE_FT;
            let bb = (a[0].min(b[0]) - r, a[1].min(b[1]) - r, a[0].max(b[0]) + r, a[1].max(b[1]) + r);
            if !overlaps(bb) {
                continue;
            }
            let (i0, j0, i1, j1) = range(bb);
            if i1 < 0.0 || j1 < 0.0 {
                continue;
            }
            if track_h.is_empty() {
                track_h = vec![0.0; HS * HS];
            }
            for j in j0..=j1 as usize {
                for i in i0..=i1 as usize {
                    let d = half - crate::town::geom::seg_dist(center(i, j), a, b);
                    let h = j * HS + i;
                    if d > -5.0 && road_h[h] == 0 && bld_h[h] == 0 && !ent_h[h] && hw[h] <= hh[h] && matches!(urb_h[h], 0 | URBAN_FIELD | URBAN_CROFT) {
                        track_h[h] = track_h[h].max((0.5 + 0.1 * d).min(0.85) as f32);
                    }
                }
            }
        }
        for y in &l.farmyards {
            let (o, barn) = (y.outline(), y.barn());
            let b = bbox(&o);
            if !overlaps(b) {
                continue;
            }
            let (i0, j0, i1, j1) = range(b);
            if i1 < 0.0 || j1 < 0.0 {
                continue;
            }
            for j in j0..=j1 as usize {
                for i in i0..=i1 as usize {
                    let h = j * HS + i;
                    if urb_h[h] != URBAN_FIELD || hw[h] > hh[h] || road_h[h] != 0 || !crate::town::geom::contains(&o, center(i, j)) {
                        continue;
                    }
                    urb_h[h] = URBAN_CROFT;
                    if crate::town::geom::contains(&barn, center(i, j)) {
                        urb_h[h] = URBAN_WALL;
                        hh[h] = hh[h].max(ground_h[h] + BARN_FT);
                        lift[h] = hh[h] - ground_h[h];
                    }
                }
            }
            let mid = crate::town::geom::centroid(&barn);
            if mid[0] >= ox && mid[0] < ox + chunk_ft && mid[1] >= oy && mid[1] < oy + chunk_ft {
                let at = |p: &[f64; 2]| [((p[0] - ox) / SQUARE_FT) as f32, ((p[1] - oy) / SQUARE_FT) as f32];
                let mut pts: Vec<[f32; 2]> = barn.iter().map(at).collect();
                pts.push([y.look as f32, 0.0]);
                shapes.push(VectorShape { kind: ShapeKind::Barn, size: 1.0, pts });
            }
        }
    }
    // (0.68 cities) A city's great tree (`lod::great_tree`): its trunk raised as a wall is, its thick roots cover and
    // hard going (`root_h`: 1 a root, 2 one to take cover behind), nothing set on either.
    let mut root_h: Vec<u8> = Vec::new();
    {
        use crate::lod::great_tree::{REACH_FT, TRUNK_FT};
        for t in crate::lod::great_tree::all(world, t0) {
            let b = (t.at[0] - REACH_FT, t.at[1] - REACH_FT, t.at[0] + REACH_FT, t.at[1] + REACH_FT);
            let (i0, j0, i1, j1) = range(b);
            if !overlaps(b) || i1 < 0.0 || j1 < 0.0 {
                continue;
            }
            root_h.resize(HS * HS, 0);
            for j in j0..=j1 as usize {
                for i in i0..=i1 as usize {
                    let (h, p) = (j * HS + i, center(i, j));
                    if bld_h[h] != 0 || hw[h] > hh[h] {
                        continue;
                    }
                    if crate::town::geom::dist(p, t.at) < TRUNK_FT + 1.0 {
                        urb_h[h] = URBAN_WALL;
                        hh[h] = ground_h[h] + TREE_FT;
                        lift[h] = hh[h] - ground_h[h];
                    } else if t.inside(p, 0.0) > -1.0 {
                        root_h[h] = if t.inside(p, 3.0) > -1.0 { 2 } else { 1 };
                    }
                }
            }
        }
    }
    // (0.68 cities) A quarry's pit: its stone, its ramps, and the yard along its rim (`quarry`).
    let mut pit_h: Vec<u8> = Vec::new();
    for (q, yard) in &pits {
        let (i0, j0, i1, j1) = range(bbox(yard));
        if i1 < 0.0 || j1 < 0.0 {
            continue;
        }
        pit_h.resize(HS * HS, 0);
        for j in j0..=j1 as usize {
            for i in i0..=i1 as usize {
                let h = j * HS + i;
                let m = quarry::mark(q, yard, center(i, j));
                if m == 0 || bld_h[h] != 0 || road_h[h] != 0 || urb_h[h] != 0 {
                    continue;
                }
                pit_h[h] = m;
                ward_h[h] = if m == quarry::YARD { quarry::YARD_WARD } else { 0 };
            }
        }
    }
    let pit = |k: usize| pit_h.get((k / SQ + 1) * HS + k % SQ + 1).copied().unwrap_or(0);
    let on_root = |k: usize| root_h.get((k / SQ + 1) * HS + k % SQ + 1).copied().unwrap_or(0);
    // (0.68 cities) A town's ground between its streets and its houses, and how far inside a street's band
    // each square lies (`town_ground`).
    let halo_at = [ox - SQUARE_FT, oy - SQUARE_FT];
    let mut street_d = if lane_segs.is_empty() { Vec::new() } else { band_depth(lane_segs.iter().copied(), town_ground::REACH_FT, halo_at) };
    if !street_d.is_empty() && ward_h.iter().any(|&w| w != 0) {
        // (An islet drawn by hand in a town's water stays rock.)
        let rock = |h: usize| matches!(look_h.get(h), Some(crate::ground::Look::Rock { .. }));
        town_ground::lay(seed, &ward_h, &mut urb_h, &mut street_d, |h| bld_h[h] == 0 && road_h[h] == 0 && hw[h] <= hh[h] && !ent_h[h] && !rock(h), |h| center(h % HS, h / HS));
    }
    let road: Vec<u8> = (0..n).map(|k| road_h[(k / SQ + 1) * HS + k % SQ + 1]).collect();
    let interior = |grid: &[f32]| -> Vec<f32> { (0..n).map(|k| grid[(k / SQ + 1) * HS + k % SQ + 1]).collect() };
    let height = interior(&hh);
    let water_level = interior(&hw);
    let dominant = dominant_biome(&biome, &water_level, &height);
    // A plateau's rock floor is scree, as the map draws it (`payload::shaped`): its boulders and
    // rubble, no trees (below) or ground cover. (After the chunk's own biome is known.)
    let on_floor = |k: usize| floor_h.get((k / SQ + 1) * HS + k % SQ + 1).is_some_and(|&f| f);
    if !floor_h.is_empty() {
        for k in (0..n).filter(|&k| on_floor(k)) {
            biome[k] = Biome::Alpine;
        }
    }
    // (A park's path doesn't go on under the water, nor over a step steeper than a cliff's grade
    // to a square beside it: it stops at the edge, but where the step is a raised feature's.)
    let on_feature = |h: usize| features.iter().any(|f| crate::town::geom::dist(center(h % HS, h / HS), f.0) <= f.1);
    let cliff = |h: usize| [1, HS].iter().any(|&o| [h + o, h - o].iter().any(|&nh| (hh[nh] - hh[h]).abs() > 2.75 && !on_feature(nh)));
    // (R5 towns: a cemetery's walks stay whole: its ground is levelled to the bed later, its tombs
    // stand by its walks.)
    let in_yard = |h: usize| churchyards.iter().any(|y| crate::town::geom::contains(y, center(h % HS, h / HS))) || cem_links.contains(&h);
    let urban: Vec<u8> = (0..n)
        .map(|k| {
            let h = (k / SQ + 1) * HS + k % SQ + 1;
            match urb_h[h] {
                _ if ent_h[h] => URBAN_ENTRANCE,
                URBAN_PATH if hw[h] > hh[h] || (cliff(h) && !in_yard(h)) => URBAN_PARK,
                // (A coaching inn's yard is its street's paving, laid as the street's, not in a plaza's fans.)
                URBAN_PLAZA if court_h[h] => URBAN_STREET,
                u => u,
            }
        })
        .collect();

    crate::town::rural::shapes(&rural, ox, oy, &mut shapes);
    // The wild's game trails (biome dressing): drawn in the road coverage on dry open ground, off roads,
    // buildings, settlements and fields.
    let mut trails = trails::trails(t0, seed, gsx, gsy);
    // (0.68 cities: none across a quarry.)
    for (d, _) in trails.dist.iter_mut().zip(&pit_h).filter(|(_, m)| **m != 0) {
        *d = f32::MAX;
    }
    let green_at = |h: usize| {
        let c = [ox + ((h % HS) as f64 - 0.5) * SQUARE_FT, oy + ((h / HS) as f64 - 0.5) * SQUARE_FT];
        green_paths.iter().map(|&(half, a, b)| half - crate::town::geom::seg_dist(c, a, b)).fold(f64::MIN, f64::max)
    };
    let trail_at = |h: usize| if track_h.get(h).is_some_and(|&w| w > 0.0) { track_h[h] as f64 } else if !green_paths.is_empty() && road_h[h] == 0 && bld_h[h] == 0 && urb_h[h] != URBAN_STREET && hw[h] <= hh[h] && green_at(h) > -5.0 { (0.5 + 0.1 * green_at(h)).min(0.9) } else if trails.dist[h] < 2.0 && road_h[h] == 0 && bld_h[h] == 0 && urb_h[h] == 0 && hw[h] <= hh[h] { trails::cover(trails.dist[h]) } else { 0.0 };
    let road_segs = tile_roads.iter().chain(&made_roads).flat_map(|r| r.pts.windows(2).map(|w| (0.5 * r.class.width_ft(), w[0].p, w[1].p)));
    let here = crate::town::layouts_near(world, t0, [ox, oy, ox + SQ as f64 * SQUARE_FT, oy + SQ as f64 * SQUARE_FT]);
    let tier_here = here.iter().map(|l| l.tier).max();
    let paved = tier_here.is_some_and(|t| t >= crate::t0::settle::Tier::Town);
    // (In a town its cobbled squares join the streets with no seam; what hides the ground lets the line run on.)
    let side = |h: usize| match urb_h[h] {
        URBAN_STREET => Side::On,
        _ if !paved => Side::Off,
        _ if bld_h[h] != 0 || hw[h] > hh[h] => Side::Free,
        URBAN_WALL | URBAN_TOWER | URBAN_TOWER_FLOOR => Side::Free,
        URBAN_PLAZA if !bailey_h[h] && !dirt_sq[h] && !motte_path[h] && sand_h.get(h) != Some(&true) => Side::On,
        _ => Side::Off,
    };
    let road_cov = road_cover(&road_h, road_segs, Streets { depth: &street_d, paved }, side, halo_at, trail_at);
    let mut chunk = Chunk {
        key: *key,
        tier: vec![0; n],
        surface: vec![Surface::Grass; n],
        edges: vec![0; n],
        objects: Vec::new(),
        atmosphere: atmosphere_for(dominant, hash3(seed, gsx, gsy, 0xa7)),
        height,
        water_level,
        halo_height: hh,
        halo_water: hw,
        road_cover: road_cov,
        road_halo: road_h,
        building: (0..n).map(|k| bld_h[(k / SQ + 1) * HS + k % SQ + 1]).collect(),
        buildings: refs,
        urban,
        building_polys: polys,
        building_parts: poly_parts,
        roof_lift: lift,
        structures: shapes,
        sprites: Vec::new(),
        yard: Vec::new(),
        stone: 0,
        field: Vec::new(),
        crop: Vec::new(),
        lava_field: Vec::new(),
        rim: Vec::new(),
    };
    retier(&mut chunk, sea);

    // Surfaces. Towns and cities pave their streets; villages have packed earth.
    let mid = [ox + SQ as f64 * SQUARE_FT / 2.0, oy + SQ as f64 * SQUARE_FT / 2.0];
    let away = |l: &crate::town::Layout| (l.center[0] - mid[0]).hypot(l.center[1] - mid[1]);
    chunk.stone = here.iter().filter(|l| Some(l.tier) == tier_here).min_by(|a, b| away(a).total_cmp(&away(b))).map_or(0, |l| (l.index + 1) & 0xff_ffff | (l.culture as u32 % 5 + 1) << 24);
    let village = tier_here == Some(crate::t0::settle::Tier::Village);
    // (P145: the walls and castles a moat drawn by hand may run by, found when one does.)
    let mut moat_stone: Option<Vec<([f64; 2], [f64; 2])>> = None;
    // R7 159: a town's built ground (its wards and buildings) is the town's, not a beach, but for
    // the squares at the water's edge (any of the eight round it wet); where the sea's or a lake's
    // biome reaches in, the ground of the land round the town (packed earth under a building off
    // its wards). (A hot desert's sand stays: inland it is the town's too.)
    let town_ground = |k: usize| {
        let h = (k / SQ + 1) * HS + k % SQ + 1;
        (in_town[h] || bld_h[h] != 0)
            && [h - HS - 1, h - HS, h - HS + 1, h - 1, h + 1, h + HS - 1, h + HS, h + HS + 1].iter().all(|&q| chunk.halo_water[q] <= chunk.halo_height[q])
    };
    for k in 0..n {
        let depth = chunk.water_level[k] - chunk.height[k];
        let town = depth <= 0.0 && town_ground(k);
        chunk.surface[k] = if depth > 4.0 {
            Surface::Deep
        } else if depth > 0.0 {
            Surface::Shallow
        } else if !town && beach(depth as f64, chunk.water_level[k] as f64, sea, slope[k]) {
            Surface::Sand
        } else {
            match surface_for(biome[k], slope[k]) {
                // Tundra: patches of snow among its grass; a taiga: a few small ones on its floor.
                Surface::ForestFloor if biome[k] == Biome::Taiga && snow_patch(world, ox, oy, k, true) => Surface::Snow,
                Surface::TundraGrass if snow_patch(world, ox, oy, k, false) => Surface::Snow,
                Surface::Sand if town && matches!(biome[k], Biome::Ocean | Biome::Lake) => match town_ix[(k / SQ + 1) * HS + k % SQ + 1] {
                    0 => Surface::Dirt,
                    ix => match surface_for(town_land[ix as usize - 1], slope[k]) {
                        Surface::TundraGrass if snow_patch(world, ox, oy, k, false) => Surface::Snow,
                        s => s,
                    },
                },
                s => s,
            }
        };
        if depth <= 0.0 {
            // The ground's own kind, under any keep-clear mark.
            // (A path's square cut at a cliff is the park's lawn.)
            let mark = match urb_h[(k / SQ + 1) * HS + k % SQ + 1] {
                URBAN_PATH if chunk.urban[k] != URBAN_PATH => URBAN_PARK,
                u => u,
            };
            match mark {
                // A castle's bailey, a village's green, a croft and pasture keep the biome's own ground;
                // a path up a motte is gravel, a town's plaza paved.
                // (R5 M20: a quay's or breakwater's top is paved, in a village too.)
                URBAN_PLAZA if look_h.get((k / SQ + 1) * HS + k % SQ + 1) == Some(&crate::ground::Look::Made) => chunk.surface[k] = Surface::Cobble,
                URBAN_PLAZA if quay_h.get((k / SQ + 1) * HS + k % SQ + 1) == Some(&true) => chunk.surface[k] = Surface::Cobble,
                URBAN_PLAZA if motte_path[(k / SQ + 1) * HS + k % SQ + 1] => chunk.surface[k] = Surface::Gravel,
                URBAN_PLAZA if bailey_h[(k / SQ + 1) * HS + k % SQ + 1] => {
                    if worn_h.get((k / SQ + 1) * HS + k % SQ + 1) == Some(&true) {
                        chunk.surface[k] = Surface::Dirt;
                    } else if let Some(b) = yard_land.filter(|&b| b != biome[k]) {
                        chunk.surface[k] = surface_for(b, slope[k]);
                    }
                }
                URBAN_PLAZA if sand_h.get((k / SQ + 1) * HS + k % SQ + 1) == Some(&true) => chunk.surface[k] = Surface::Sand,
                // (A coaching inn's yard takes its street's surface, as its ground floor has it: cobbles in a
                // town, packed earth in a village.)
                URBAN_PLAZA if court_h[(k / SQ + 1) * HS + k % SQ + 1] => chunk.surface[k] = if paved { Surface::Cobble } else { Surface::Road },
                URBAN_PLAZA if dirt_sq[(k / SQ + 1) * HS + k % SQ + 1] => chunk.surface[k] = Surface::Dirt,
                URBAN_PLAZA if !village => chunk.surface[k] = Surface::Cobble,
                URBAN_STREET if stone.of((k / SQ + 1) * HS + k % SQ + 1) != 0 => chunk.surface[k] = if stone.of((k / SQ + 1) * HS + k % SQ + 1) == stone_stairs::TREADS { Surface::Stairs } else { Surface::Cobble },
                // (Not at the mouth of a way underground on the flight: it keeps the street.)
                URBAN_STREET if chunk.urban[k] == URBAN_STREET && stair_h.as_ref().is_some_and(|s| s[(k / SQ + 1) * HS + k % SQ + 1]) => chunk.surface[k] = Surface::Stairs,
                URBAN_STREET => chunk.surface[k] = if paved || way_h.get((k / SQ + 1) * HS + k % SQ + 1) == Some(&true) { Surface::Cobble } else { Surface::Road },
                URBAN_FIELD => {
                    // Crops get their own surface; pasture keeps the biome's ground.
                    if crate::town::fields::is_crop(fld_h[(k / SQ + 1) * HS + k % SQ + 1]) {
                        chunk.surface[k] = Surface::Field;
                    }
                }
                URBAN_DECK => chunk.surface[k] = if paved { Surface::Cobble } else { Surface::Road },
                // (A town's yard on sand, salt, ash or bare rock is that, trodden.)
                URBAN_YARD if ward_h[(k / SQ + 1) * HS + k % SQ + 1] != 0 && matches!(chunk.surface[k], Surface::Sand | Surface::Salt | Surface::Ash | Surface::Rock) => {}
                URBAN_RUIN | URBAN_YARD => chunk.surface[k] = Surface::Dirt,
                URBAN_WALL | URBAN_TOWER | URBAN_TOWER_FLOOR => chunk.surface[k] = Surface::Rock,
                URBAN_PATH => chunk.surface[k] = Surface::Gravel,
                // (A formal garden's lawn is mown grass, whatever grows round the town; a common's is
                // the ground of the land round its middle, whatever the shore beside it.)
                // (A palace's court a mown lawn too.)
                URBAN_PARK if park_h[(k / SQ + 1) * HS + k % SQ + 1] == 2 || court_h[(k / SQ + 1) * HS + k % SQ + 1] => chunk.surface[k] = Surface::Grass,
                URBAN_PARK if park_ix[(k / SQ + 1) * HS + k % SQ + 1] != 0 => {
                    chunk.surface[k] = surface_for(park_biomes[park_ix[(k / SQ + 1) * HS + k % SQ + 1] as usize - 1], slope[k]);
                }
                0 if pit(k) >= quarry::STONE => chunk.surface[k] = if pit(k) == quarry::RAMP { Surface::Dirt } else { Surface::Rock },
                // (R5 M20: an islet drawn by hand is bare rock, gravel at its rim.)
                0 => match look_h.get((k / SQ + 1) * HS + k % SQ + 1) {
                    Some(crate::ground::Look::Rock { rim: false }) => chunk.surface[k] = Surface::Rock,
                    Some(crate::ground::Look::Rock { rim: true }) => chunk.surface[k] = Surface::Gravel,
                    // (A plateau's rock floor is bare rock, never the alpine snow of its biome.)
                    _ if on_floor(k) => chunk.surface[k] = Surface::Rock,
                    _ => {}
                },
                _ => {}
            }
        }
        // P145: the bank of water drawn by hand, by its look (`waters::Form::look`): a pond's mud,
        // a lake's pebbles, an inlet's sand, a moat's earth (stone by a castle or wall), a
        // stream's gravel a square wide each side (no patches), dug water's stone edge (a quay's
        // paving is the plaza's, `quay_h`) (on open ground only: a street, a field or a yard
        // keeps its own).
        if depth <= 0.0
            && urb_h[(k / SQ + 1) * HS + k % SQ + 1] == 0
            && let Some(sh) = shaper.as_ref().filter(|s| s.has_waters())
        {
            let (x, y) = (ox + ((k % SQ) as f64 + 0.5) * SQUARE_FT, oy + ((k / SQ) as f64 + 0.5) * SQUARE_FT);
            if let Some((look, d, _)) = sh.water_edge(x, y, HAND_BANK_FT, sea) {
                use crate::waters::WaterKind as W;
                let (reach, surface) = match look.kind {
                    W::Pond | W::Lake if look.dug => (4.0, Surface::Rock),
                    W::Pond => (6.0, Surface::Mud),
                    W::Lake => (5.0, Surface::Gravel),
                    W::Inlet => (8.0, Surface::Sand),
                    W::Basin => (QUAY_FT, Surface::Cobble),
                    W::Moat => (4.0, if moat_stone.get_or_insert_with(|| guarded_near(world, t0, [ox, oy, ox + SQ as f64 * SQUARE_FT, oy + SQ as f64 * SQUARE_FT])).iter().any(|&(a, b)| crate::town::geom::seg_dist([x, y], a, b) <= MOAT_STONE_FT) { Surface::Rock } else { Surface::Dirt }),
                    W::Stream => (6.0, Surface::Gravel),
                    // (Lava is no water: `water_edge` never finds it.)
                    W::Lava => (-1.0, Surface::Scorched),
                };
                if d <= reach {
                    chunk.surface[k] = surface;
                }
            }
        }
        if road[k] != 0 {
            chunk.surface[k] = if road[k] & 0x80 != 0 {
                Surface::Planks
            } else if road[k] == 1 {
                Surface::Cobble
            } else {
                Surface::Road
            };
        }
        // (A gravel road drawn by hand.)
        if path_h.get((k / SQ + 1) * HS + k % SQ + 1) == Some(&(crate::paths::PathKind::Gravel as u8 + 1)) && road[k] & 0x80 == 0 {
            chunk.surface[k] = Surface::Gravel;
        }
        // (A footpath's steps drawn by hand.)
        if path_stairs.get((k / SQ + 1) * HS + k % SQ + 1) == Some(&true) && road[k] & 0x80 == 0 && chunk.water_level[k] <= chunk.height[k] {
            chunk.surface[k] = Surface::Stairs;
        }
        if chunk.building[k] != 0 {
            chunk.surface[k] = Surface::Roof;
        }
    }
    // v63 countryside
    if chunk.urban.contains(&URBAN_FIELD) {
        chunk.field = (0..n).map(|k| if chunk.urban[k] == URBAN_FIELD && (chunk.surface[k] == Surface::Field || (fld_h[(k / SQ + 1) * HS + k % SQ + 1] >> 6 == 3)) { fld_h[(k / SQ + 1) * HS + k % SQ + 1] } else { 0 }).collect();
    }
    if chunk.surface.contains(&Surface::Field) {
        chunk.crop = (0..n).map(|k| if chunk.surface[k] == Surface::Field { crop_h[(k / SQ + 1) * HS + k % SQ + 1] } else { 0 }).collect();
    }
    // A swamp's own water (its pools and channels at its water table): `SWAMP_WATER` in `field` on
    // its wet squares (`Chunk::field`), which the ground draws murky.
    if swamp_m.iter().any(|&w| w) {
        for k in 0..n {
            if swamp_m[(k / SQ + 1) * HS + k % SQ + 1] && matches!(chunk.surface[k], Surface::Shallow | Surface::Deep) {
                if chunk.field.is_empty() {
                    chunk.field = vec![0; n];
                }
                chunk.field[k] = SWAMP_WATER;
            }
        }
        // (And the open natural ground round it, from the halo, so a pool by a chunk edge is
        // murky to its shore on both sides: not a river's or lake's water, a road, a building or a field.)
        let wet: Vec<bool> = (0..HS * HS).map(|h| swamp_m[h] && chunk.halo_water[h] > chunk.halo_height[h]).collect();
        for k in 0..n {
            let s = chunk.surface[k];
            if s as u8 > Surface::Dirt as u8 || chunk.building[k] != 0 || chunk.field.get(k).is_some_and(|&f| f != 0) {
                continue;
            }
            let h0 = (k / SQ + 1) * HS + k % SQ + 1;
            if [h0 - HS - 1, h0 - HS, h0 - HS + 1, h0 - 1, h0 + 1, h0 + HS - 1, h0 + HS, h0 + HS + 1].into_iter().any(|h| wet[h]) {
                if chunk.field.is_empty() {
                    chunk.field = vec![0; n];
                }
                chunk.field[k] = SWAMP_WATER;
            }
        }
    }

    // An active volcano's crater: a lava lake on its floor, scorched rock round it (dry open
    // ground only: a road, a building or a town's ground keeps its own).
    let craters: Vec<crate::t0::volcano::Crater> = t0.craters.iter().filter(|c| c.x + 1.1 * c.r > ox && c.x - 1.1 * c.r < ox + SQ as f64 * SQUARE_FT && c.y + 1.1 * c.r > oy && c.y - 1.1 * c.r < oy + SQ as f64 * SQUARE_FT).copied().collect();
    if !craters.is_empty() {
        for k in 0..n {
            if chunk.surface[k].is_road() || chunk.building[k] != 0 || chunk.urban[k] != 0 || chunk.water_level[k] > chunk.height[k] {
                continue;
            }
            let (x, y) = (ox + ((k % SQ) as f64 + 0.5) * SQUARE_FT, oy + ((k / SQ) as f64 + 0.5) * SQUARE_FT);
            match crate::t0::volcano::lava_at(&craters, x, y) {
                2 => chunk.surface[k] = Surface::Lava,
                1 => chunk.surface[k] = Surface::Scorched,
                _ => {}
            }
        }
    }
    // (Roadmap 7, 199) Lava drawn by hand (`waters::lava_near`): lava wherever it lies on dry ground
    // but a bridge's deck or a building, scorched rock round it on open ground (a road, a building
    // or a town's ground keeps its own). The squares' ids and the ground's smooth field
    // (`Chunk::lava_field`, over a ring of squares round the chunk too) come from the same values.
    let (cx1, cy1) = (ox + SQ as f64 * SQUARE_FT, oy + SQ as f64 * SQUARE_FT);
    let lava = crate::waters::lava_near(&world.file.edits, [ox, oy, cx1, cy1], LAVA_HALO as f64 * SQUARE_FT + crate::waters::LAVA_FIELD_FT);
    let mut lava_sq: Vec<(f64, f64)> = Vec::new();
    if !lava.is_empty() {
        let at = |i: usize, j: usize| crate::waters::lava_field_at(&lava, ox + (i as f64 - LAVA_HALO as f64 + 0.5) * SQUARE_FT, oy + (j as f64 - LAVA_HALO as f64 + 0.5) * SQUARE_FT);
        let f: Vec<(f64, f64)> = (0..LS * LS).map(|h| at(h % LS, h / LS)).collect();
        if f.iter().any(|v| v.0 > -crate::waters::LAVA_FIELD_FT) {
            chunk.lava_field = f.iter().flat_map(|v| [crate::waters::lava_field_byte(v.0), crate::waters::lava_field_byte(v.1)]).collect();
            lava_sq = (0..n).map(|k| f[(k / SQ + LAVA_HALO) * LS + k % SQ + LAVA_HALO]).collect();
        }
    }
    if !lava_sq.is_empty() {
        for k in 0..n {
            if chunk.building[k] != 0 || chunk.water_level[k] > chunk.height[k] || chunk.surface[k] == Surface::Planks {
                continue;
            }
            // (A field under the lava or its scorched rock is cut back to them, not drawn on.)
            let field = chunk.urban[k] == URBAN_FIELD;
            // (`waters::lava_at`, from the field's values.)
            let (d, s) = lava_sq[k];
            match if d >= 0.0 { 2 } else { (s > 0.0) as u8 } {
                2 => chunk.surface[k] = Surface::Lava,
                1 if !chunk.surface[k].is_road() && (chunk.urban[k] == 0 || field) => chunk.surface[k] = Surface::Scorched,
                _ => continue,
            }
            if field && let Some(f) = chunk.field.get_mut(k) {
                *f = 0;
            }
        }
    }
    // Road squares (bridges and fords too) two squares round the chunk, and the chunk's
    // streets: scatter keeps its footprint off them, across chunk edges too.
    let road_near: Vec<bool> = (0..RN * RN)
        .map(|h| {
            let (i, j) = ((h % RN) as i64 - 2, (h / RN) as i64 - 2);
            let inside = i >= 0 && j >= 0 && i < SQ as i64 && j < SQ as i64;
            // (Roads drawn by hand too: their band, a pure function of where the square is.)
            let drawn = || !path_near.is_empty() && crate::paths::at(&path_near, [ox + (i as f64 + 0.5) * SQUARE_FT, oy + (j as f64 + 0.5) * SQUARE_FT], 0.0, PATH_MIN_HALF_FT).is_some();
            tile_mask.get(sidx(i, j)).is_some_and(|&r| r != 0) || (inside && chunk.urban[j as usize * SQ + i as usize] == URBAN_STREET) || drawn()
                || (!inside && i >= -1 && j >= -1 && i <= SQ as i64 && j <= SQ as i64 && urb_h[(j + 1) as usize * HS + (i + 1) as usize] == URBAN_STREET)
        })
        .collect();
    // A castle's baileys take the land's own scatter (trees, bushes, rocks) on their open squares:
    // bit 4 (mottes) stays bare, and a square's width is kept round curtains, towers and roofs
    // (`place_objects` also keeps clear of the ways and the gate mouths by each thing's reach).
    let yard_ok: Vec<bool> = if bailey_kind.iter().all(|&v| v == 0) {
        Vec::new()
    } else {
        (0..n)
            .map(|k| {
                let (x, y) = ((k % SQ) as i64, (k / SQ) as i64);
                let h = |dx: i64, dy: i64| ((y + dy + 1) as usize) * HS + (x + dx + 1) as usize;
                chunk.urban[k] == URBAN_PLAZA
                    && bailey_kind[h(0, 0)] & 3 != 0
                    && bailey_kind[h(0, 0)] & 4 == 0
                    // (A castle lived in: only a clump here and there.)
                    && (bailey_kind[h(0, 0)] & 8 == 0 || unit(hash3(seed ^ 0xba12, (gsx + x).div_euclid(8), (gsy + y).div_euclid(8), 1)) < 0.2)
                    && (-1..=1).all(|dy| (-1..=1).all(|dx| !matches!(urb_h[h(dx, dy)], URBAN_WALL | URBAN_TOWER | URBAN_TOWER_FLOOR) && bailey_kind[h(dx, dy)] & 4 == 0))
            })
            .collect()
    };
    let yard = Yard { ok: &yard_ok, ways: &bailey_ways, gates: &gates, ox, oy };
    for k in (0..n).filter(|_| !crag_h.is_empty()) {
        if crag_m[(k / SQ + 1) * HS + k % SQ + 1] & 1 != 0 && stone.of((k / SQ + 1) * HS + k % SQ + 1) == 0 && chunk.water_level[k] <= chunk.height[k] && chunk.building[k] == 0 {
            chunk.surface[k] = Surface::Rock;
        }
    }
    // v63 countryside: a croft's or a field's squares (halo), which the land's scatter keeps off; and
    // a verge by the roads and streets (two squares) the land's trees and boulders keep off.
    let farm_h: Vec<bool> = urb_h.iter().enumerate().map(|(h, &u)| matches!(u, URBAN_FIELD | URBAN_CROFT) || track_h.get(h).is_some_and(|&w| w > 0.0)).collect();
    let verge: Vec<bool> = (0..RN * RN)
        .map(|h| {
            let (i, j) = ((h % RN) as i64, (h / RN) as i64);
            (-2..=2i64).any(|dy| (-2..=2i64).any(|dx| (i + dx) >= 0 && (j + dy) >= 0 && (i + dx) < RN as i64 && (j + dy) < RN as i64 && road_near[(j + dy) as usize * RN + (i + dx) as usize]))
        })
        .collect();
    let mut hedges = Vec::new();
    place_objects(&mut chunk, &biome, &slope, &road_near, &yard, &Keep { farm: &farm_h, verge: &verge }, seed, gsx, gsy, &mut hedges);
    trails::clear(&mut chunk, &trails, gsx, gsy);
    // (0.68: nor does the land's scatter lie on a farm track.)
    if !track_h.is_empty() {
        chunk.objects.retain(|o| {
            let r = info(o.kind as u16).radius * o.scale;
            let sq = |v: f32| (v.floor() + 1.0).clamp(0.0, HS as f32 - 1.0) as usize;
            !(sq(o.y - r)..=sq(o.y + r)).any(|j| (sq(o.x - r)..=sq(o.x + r)).any(|i| track_h[j * HS + i] > 0.45))
        });
    }
    trails::deadfall(&mut chunk, &biome, &slope, &trails, seed, gsx, gsy);
    for h in finds::place_finds(&mut chunk, &biome, &slope, &Keep { farm: &farm_h, verge: &verge }, &hedges, seed, gsx, gsy, sea) {
        park_wet[h] = true;
        // (A trail stops at a pond's edge.)
        if trails.dist[h] < 2.0 && chunk.road_halo[h] == 0 {
            chunk.road_cover[h] = 0;
        }
    }
    // The plains' hedgerows as the fields' (drawn, cover and hard going as theirs; the eraser's gaps
    // through them).
    if !hedges.is_empty() {
        let w = |p: [f64; 2]| [ox + p[0] * SQUARE_FT, oy + p[1] * SQUARE_FT];
        let mut plain = crate::town::rural::Battle::default();
        plain.runs = hedges.into_iter().map(|(a, e)| (w(a), w(e), crate::town::rural::RunKind::HedgeRow)).collect();
        crate::town::fence::cut_gaps(&fence_gaps, &mut plain);
        crate::town::rural::shapes(&plain, ox, oy, &mut chunk.structures);
        rural.runs.extend(plain.runs);
    }
    if !floor_h.is_empty() {
        let sq = |o: &Object| (o.y.max(0.0) as usize).min(SQ - 1) * SQ + (o.x.max(0.0) as usize).min(SQ - 1);
        chunk.objects.retain(|o| !(TREES_AND_COVER.contains(&o.kind) && on_floor(sq(o))));
    }
    // The land's scatter in a bailey gives way to what the bailey is dressed with (every prop of
    // the layout, not only this chunk's, so a seam cuts nothing differently).
    if !yard_ok.is_empty() {
        let kept: Vec<Object> = chunk
            .objects
            .iter()
            .filter(|o| {
                if !yard_ok[(o.y as usize).min(SQ - 1) * SQ + (o.x as usize).min(SQ - 1)] {
                    return true;
                }
                let r = (info(o.kind as u16).radius * o.scale) as f64 * SQUARE_FT;
                let p = [ox + o.x as f64 * SQUARE_FT, oy + o.y as f64 * SQUARE_FT];
                !bailey_props.iter().any(|(q, _, kd, _, sc)| crate::town::geom::dist(p, *q) < r + (info(*kd as u16).radius * *sc) as f64 * SQUARE_FT + 3.0)
                    && !wells.iter().any(|q| crate::town::geom::dist(p, *q) < r + 12.0)
            })
            .copied()
            .collect();
        chunk.objects = kept;
    }
    let rowless: Vec<bool> = if churchyards.is_empty() {
        Vec::new()
    } else {
        (0..n).map(|k| churchyards.iter().any(|y| crate::town::geom::contains(y, [ox + ((k % SQ) as f64 + 0.5) * SQUARE_FT, oy + ((k / SQ) as f64 + 0.5) * SQUARE_FT]))).collect()
    };
    place_town_props(&mut chunk, seed, gsx, gsy, &rowless, &wards, &ward_h);
    crate::town::rural::objects(&rural, ox, oy, &mut chunk);
    crate::town::fence::objects(&rural, ox, oy, &mut chunk.objects);
    // v63 countryside: haystacks in stack yards and by field gates (`farm`), each in the chunk holding
    // its middle, on its field's or croft's open ground, off what stands there already.
    {
        let mut hay: Vec<([f64; 2], f32, f32)> = Vec::new();
        for l in &rural_ls {
            farm::stacks(l, crate::battle::land_biome(t0, l.center), [ox, oy, ox + chunk_ft, oy + chunk_ft], &mut hay);
        }
        for (p, rot, scale) in hay {
            let (x, y) = (((p[0] - ox) / SQUARE_FT) as f32, ((p[1] - oy) / SQUARE_FT) as f32);
            let k = (y as usize).min(SQ - 1) * SQ + (x as usize).min(SQ - 1);
            let o = Object { kind: Kind::Haystack, variant: (hash2(seed, (p[0] * 4.0) as i64, (p[1] * 4.0) as i64) >> 40) as u8 & 7, x, y, rot, scale, sprite: 0, turned: false };
            let r = info(Kind::Haystack as u16).radius * scale;
            let free = !chunk.objects.iter().any(|q| {
                let rq = chunk.info(q).radius * q.scale;
                (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y) < (r + rq) * (r + rq)
            });
            if matches!(chunk.urban[k], URBAN_FIELD | URBAN_CROFT) && placeable(&chunk, k) && clear_of_roads(&chunk, k) && clear_of_buildings(&chunk, &o) && free {
                chunk.objects.push(o);
            }
        }
        // 0.68: farmyards' dressing, and the stock out on the pastures (`farm`): each clear of the bounds, the hay
        // and what else stands there.
        let mut stock: Vec<farm::Prop> = Vec::new();
        for l in &rural_ls {
            farm::dress(l, [ox, oy, ox + chunk_ft, oy + chunk_ft], &mut stock);
        }
        for q in stock {
            let (x, y) = (((q.at[0] - ox) / SQUARE_FT) as f32, ((q.at[1] - oy) / SQUARE_FT) as f32);
            let k = (y as usize).min(SQ - 1) * SQ + (x as usize).min(SQ - 1);
            let o = Object { kind: q.kind, variant: q.variant, x, y, rot: q.rot, scale: q.scale, sprite: 0, turned: true };
            let r = info(q.kind as u16).radius * q.scale;
            let free = !chunk.objects.iter().any(|p| {
                let rp = chunk.info(p).radius * p.scale;
                (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y) < (r + rp) * (r + rp)
            });
            let off_bounds = !rural.runs.iter().any(|&(a, b, _)| crate::town::geom::seg_dist(q.at, a, b) < r as f64 * SQUARE_FT + 1.5);
            if matches!(chunk.urban[k], URBAN_FIELD | URBAN_CROFT) && placeable(&chunk, k) && free && off_bounds && !on_wall(&chunk.urban, &o) {
                chunk.objects.push(o);
            }
        }
    }
    set_pieces::place(&mut chunk, &set_pieces::SetPieces { ox, oy, seed, ruins: &ruins, statues: &statues, props: &props, features: &features, stalls: &stalls, dock: &dock, court_dressing: &court_dressing, dressing: &dressing, park_props: &park_props, bailey_props: &bailey_props, bailey_kind: &bailey_kind, wells: &wells });
    // Nothing generated stands on a wall or a tower, or in a gate's passage (a cart under the
    // portcullis); nor does what the guarantee adds below (`keep_off`: those squares, the ones next
    // to a wall or a tower, and a square's raised features with the walk round them).
    // (A footprint `r` ft round reaching into a gate's passage.)
    let in_gate = |p: [f64; 2], r: f64| {
        gates.iter().any(|&(g, h)| {
            let u = unit2([h[0] - g[0], h[1] - g[1]]);
            let len = crate::core::sqrt((h[0] - g[0]) * (h[0] - g[0]) + (h[1] - g[1]) * (h[1] - g[1]));
            let (dx, dy) = (p[0] - g[0], p[1] - g[1]);
            let (along, across) = (dx * u[0] + dy * u[1], -dx * u[1] + dy * u[0]);
            along > 12.0 - r && along < len - 12.0 + r && across.abs() < 14.0 + r
        })
    };
    // (Nor does anything in the way stand on a flight of steps.)
    let on_steps = |surface: &[Surface], o: &Object| info(o.kind as u16).blocks_move && surface[(o.y.max(0.0) as usize).min(SQ - 1) * SQ + (o.x.max(0.0) as usize).min(SQ - 1)] == Surface::Stairs;
    // (And nothing at all on a castle's stone stair, its walls with it.)
    let on_stone = |o: &Object| stone.of(((o.y.max(0.0) as usize).min(SQ - 1) + 1) * HS + (o.x.max(0.0) as usize).min(SQ - 1) + 1) != 0;
    // (Nor over one, a tree's crown nor a crate by its wall.)
    let over_stone = |c: &Chunk, o: &Object| {
        let k = (o.y.max(0.0) as usize).min(SQ - 1) * SQ + (o.x.max(0.0) as usize).min(SQ - 1);
        stone.any_near() && o.kind != Kind::Gate && !matches!(c.urban[k], URBAN_WALL | URBAN_TOWER | URBAN_TOWER_FLOOR) && stone.over([ox + o.x as f64 * SQUARE_FT, oy + o.y as f64 * SQUARE_FT], 1.15 * (info(o.kind as u16).radius * o.scale) as f64 * SQUARE_FT)
    };
    // (A gate's leaf stands in its wall's opening, its middle maybe on a raised square beside it.)
    let blocked = |c: &Chunk, o: &Object| (o.kind != Kind::Gate && on_wall(&c.urban, o)) || on_steps(&c.surface, o) || on_stone(o) || over_stone(c, o) || in_gate([ox + o.x as f64 * SQUARE_FT, oy + o.y as f64 * SQUARE_FT], (info(o.kind as u16).radius * o.scale) as f64 * SQUARE_FT);
    {
        let kept: Vec<bool> = chunk.objects.iter().map(|o| !blocked(&chunk, o)).collect();
        let mut it = kept.iter();
        chunk.objects.retain(|_| *it.next().unwrap());
    }
    // A close's churchyard and its hedge (a square round it): nothing added, no knoll over it.
    let churchyard: Vec<bool> = if churchyards.is_empty() {
        Vec::new()
    } else {
        (0..n)
            .map(|k| {
                let p = [ox + ((k % SQ) as f64 + 0.5) * SQUARE_FT, oy + ((k / SQ) as f64 + 0.5) * SQUARE_FT];
                churchyards.iter().any(|y| crate::town::geom::contains(y, p) || (0..y.len()).any(|e| crate::town::geom::seg_dist(p, y[e], y[(e + 1) % y.len()]) < 1.5 * SQUARE_FT))
            })
            .collect()
    };
    // Nothing generated stands on a waterfall's sheet or the shelf behind it (`rivers::sheet_zone`),
    // and the guarantee keeps off it.
    let near_falls: Vec<&crate::lod::rivers::Fall> = t0.rivers.falls_touching([ox, oy, ox + chunk_ft, oy + chunk_ft]).collect();
    let on_sheet = |p: [f64; 2]| near_falls.iter().any(|f| crate::lod::rivers::sheet_zone(f, p));
    // Nothing generated stands on a cliff face (item 170): what did moves off it, and the guarantee
    // keeps off it (filling any gap the move left).
    let mut faces = cliff::marks(&chunk, &cliff_pad, &sidx);
    // (A quarry's ledges are worked clean, but for its own rubble.)
    if !pit_h.is_empty() {
        chunk.objects.retain(|o| pit((o.y.max(0.0) as usize).min(SQ - 1) * SQ + (o.x.max(0.0) as usize).min(SQ - 1)) == 0);
        quarry::swept(&mut faces, &pit);
        for (q, yard) in &pits {
            for (p, rot, kind, variant) in quarry::dress(q, yard, seed) {
                let (x, y) = ((p[0] - ox) / SQUARE_FT, (p[1] - oy) / SQUARE_FT);
                if x >= 0.0 && y >= 0.0 && x < SQ as f64 && y < SQ as f64 && pit(y as usize * SQ + x as usize) != 0 {
                    chunk.objects.push(Object { kind, variant, x: x as f32, y: y as f32, rot, scale: 1.0, sprite: 0, turned: false });
                }
            }
        }
    }
    cliff::clear_faces(&mut chunk, &faces);
    if !near_falls.is_empty() {
        chunk.objects.retain(|o| !on_sheet([ox + o.x as f64 * SQUARE_FT, oy + o.y as f64 * SQUARE_FT]));
    }
    // Nothing generated grows or stands on a dry ditch's floor (its sides and floor kept clear to
    // read): cleared before the guarantee counts it as cover, and kept off after (`keep_off`).
    chunk.objects.retain(|o| !dug.ditch[((o.y.max(0.0) as usize).min(SQ - 1) + 1) * HS + (o.x.max(0.0) as usize).min(SQ - 1) + 1]);
    // (0.68 cities: nor in a canal, but its boats.)
    chunk.objects.retain(|o| o.kind == Kind::Rowboat || dug.rise[((o.y.max(0.0) as usize).min(SQ - 1) + 1) * HS + (o.x.max(0.0) as usize).min(SQ - 1) + 1] == 0.0);
    // (Nor on an arena's sand but its own pieces: a barrel by a street's wall.)
    if !sand_h.is_empty() {
        chunk.objects.retain(|o| !sand_h[((o.y.max(0.0) as usize).min(SQ - 1) + 1) * HS + (o.x.max(0.0) as usize).min(SQ - 1) + 1]);
    }
    // (Nor on a great tree's roots or against its trunk, whose bark is drawn over it.)
    if !root_h.is_empty() {
        for t in crate::lod::great_tree::all(world, t0) {
            chunk.objects.retain(|o| {
                let reach = 0.8 * (info(o.kind as u16).radius * o.scale) as f64 * SQUARE_FT;
                let p = [ox + o.x as f64 * SQUARE_FT, oy + o.y as f64 * SQUARE_FT];
                crate::town::geom::dist(p, t.at) > 1.2 * crate::lod::great_tree::TRUNK_FT + reach && t.inside(p, 0.0) < -reach
            });
        }
    }
    let keep_off: Vec<bool> = (0..n)
        .map(|k| {
            let (x, y) = ((k % SQ) as i64, (k / SQ) as i64);
            let wall = |x: i64, y: i64| x >= 0 && y >= 0 && x < SQ as i64 && y < SQ as i64 && matches!(chunk.urban[y as usize * SQ + x as usize], URBAN_WALL | URBAN_TOWER | URBAN_TOWER_FLOOR);
            let p = [ox + (x as f64 + 0.5) * SQUARE_FT, oy + (y as f64 + 0.5) * SQUARE_FT];
            cliff::keep_clear(faces[k])
                || on_sheet(p)
                || (-1..=1).any(|dy| (-1..=1).any(|dx| wall(x + dx, y + dy)))
                || in_gate(p, 2.5)
                || features.iter().any(|f| crate::town::geom::dist(p, f.0) < f.1 + 4.0)
                || churchyard.get(k).is_some_and(|&y| y)
                || court_h[(y as usize + 1) * HS + x as usize + 1]
                || on_root(k) != 0
                || pit(k) == quarry::RAMP
                || chunk.urban[k] == URBAN_PATH
                || chunk.surface[k] == Surface::Stairs
                || stone.of((y as usize + 1) * HS + x as usize + 1) != 0
                || stone.over(p, 7.5)
                || bastion_tops.iter().any(|q| crate::town::geom::contains(q, p))
                || park_keep.iter().any(|&(a, b, r)| crate::town::geom::seg_dist(p, a, b) < r + 2.5)
                || bailey_kind[(y as usize + 1) * HS + x as usize + 1] & 4 != 0
                || dug.ditch[(y as usize + 1) * HS + x as usize + 1]
                || (bailey_kind[(y as usize + 1) * HS + x as usize + 1] & 3 != 0 && bailey_ways.iter().any(|&(a, b)| crate::town::geom::seg_dist(p, a, b) < 8.0))
        })
        .collect();
    // (The baileys' squares, as `bailey_kind` has them; empty: none here.)
    let bailey: Vec<u8> = if bailey_kind.iter().all(|&v| v == 0) { Vec::new() } else { (0..n).map(|k| bailey_kind[(k / SQ + 1) * HS + k % SQ + 1]).collect() };
    // The parks' squares (empty: none here): the low bits 1 a common's, 2 a formal garden's (what
    // the guarantee puts down there is a park's); 4 by a pond or stream (no knoll: its banks stay
    // eased, by the band and 8 ft more); 8 gravel at a path's or round's edge, clear of features,
    // where cover may go when the lawn is out of reach (a big round's middle); 16 off the parks but
    // within 8 squares of one (no knoll or feature off a lawn there).
    let park: Vec<u8> = if park_h.iter().all(|&v| v == 0) {
        Vec::new()
    } else {
        let half = 0.5 * crate::park::STREAM_FT;
        let rmax: Vec<f64> = ponds.iter().map(|pd| pd.pts.iter().map(|&q| crate::town::geom::dist(q, pd.centre)).fold(0.0, f64::max)).collect();
        let mut marks: Vec<u8> = (0..n)
            .map(|k| {
                let kind = park_h[(k / SQ + 1) * HS + k % SQ + 1];
                if kind == 0 {
                    return 0;
                }
                let (x, y) = (k % SQ, k / SQ);
                let p = [ox + (x as f64 + 0.5) * SQUARE_FT, oy + (y as f64 + 0.5) * SQUARE_FT];
                let by_pond = ponds.iter().zip(&rmax).any(|(pd, &rmax)| {
                    let reach = pd.band + 8.0;
                    crate::town::geom::dist(p, pd.centre) < rmax + reach
                        && (crate::town::geom::contains(&pd.pts, p) || (0..pd.pts.len()).any(|e| crate::town::geom::seg_dist(p, pd.pts[e], pd.pts[(e + 1) % pd.pts.len()]) < reach))
                });
                let by_stream = streams.iter().any(|s| s.windows(2).any(|w| crate::town::geom::seg_dist(p, w[0].0, w[1].0) < half + crate::park::STREAM_BANK + 8.0));
                let lawn = |dx: i64, dy: i64| {
                    let (i, j) = (x as i64 + dx, y as i64 + dy);
                    i >= 0 && j >= 0 && i < SQ as i64 && j < SQ as i64 && chunk.urban[j as usize * SQ + i as usize] == URBAN_PARK
                };
                let edge = chunk.urban[k] == URBAN_PATH
                    && [(1, 0), (-1, 0), (0, 1), (0, -1)].iter().any(|&(dx, dy)| lawn(dx, dy))
                    && !features.iter().any(|f| crate::town::geom::dist(p, f.0) < f.1 + 4.0)
                    && !in_gate(p, 2.5);
                kind | if by_pond || by_stream { 4 } else { 0 } | if edge { 8 } else { 0 }
            })
            .collect();
        // (16: off the parks, within 8 squares of one, either way.)
        let near: Vec<bool> = (0..n)
            .map(|k| {
                let x = k % SQ;
                (x.saturating_sub(8)..=(x + 8).min(SQ - 1)).any(|i| marks[k - x + i] & 3 != 0)
            })
            .collect();
        for k in 0..n {
            let (x, y) = (k % SQ, k / SQ);
            if marks[k] & 3 == 0 && (y.saturating_sub(8)..=(y + 8).min(SQ - 1)).any(|j| near[j * SQ + x]) {
                marks[k] |= 16;
            }
        }
        marks
    };
    // Where the ground is shaped, the guarantee's draws are keyed by cell (a mound in one corner
    // moves nothing elsewhere) and plateaus get no knolls (`shaped`: empty when nothing is). Nor
    // does a cell that water drawn by hand reaches: its dry squares are not the ground's as
    // generated, so its draw would set the knoll elsewhere, out on the ground round the water.
    // (Nor does a quarry.)
    let shaped: Vec<bool> = if shaper.is_some() || !pit_h.is_empty() {
        (0..n)
            .map(|k| {
                let h = (k / SQ + 1) * HS + k % SQ + 1;
                plat_w.get(h).is_some_and(|&w| w >= 0.5) || pit(k) != 0 || by_hand_water.get(h).is_some_and(|&w| w)
            })
            .collect()
    } else {
        Vec::new()
    };
    let before = if shaped.is_empty() { Vec::new() } else { chunk.height.clone() };
    // (Roadmap 6 R6: the eraser's gaps through hedges' and fences' pieces, before the guarantee
    // counts its cover.)
    crate::town::fence::gap_objects(&fence_gaps, ox, oy, &mut chunk.objects);
    let set_out = chunk.objects.len();
    chunk.yard = bailey.clone();
    // (The guarantee counts hedgerows and dry-stone walls as cover, and gives a village's green its
    // own: `Chunk::yard` bits 8 and 16.)
    if !rural.runs.is_empty() || green_h.iter().any(|&g| g != 0) {
        chunk.yard.resize(n, 0);
        crate::town::rural::cover(&rural, ox, oy, &mut chunk.yard);
        for k in 0..n {
            if green_h[(k / SQ + 1) * HS + k % SQ + 1] != 0 && chunk.urban[k] == URBAN_PLAZA {
                chunk.yard[k] |= 16;
            }
        }
    }
    // (A castle's stair's low walls too.)
    if stone.any() {
        chunk.yard.resize(n, 0);
        stone.each_wall(ox, oy, &mut |k| chunk.yard[k] |= 8);
    }
    if !root_h.is_empty() {
        chunk.yard.resize(n, 0);
        for k in (0..n).filter(|&k| on_root(k) == 2) {
            chunk.yard[k] |= 8;
        }
    }
    // (Not behind a waterfall's sheet.)
    let lodge: Vec<bool> = faces.iter().enumerate().map(|(k, &m)| cliff::keep_clear(m) && !on_sheet([ox + ((k % SQ) as f64 + 0.5) * SQUARE_FT, oy + ((k / SQ) as f64 + 0.5) * SQUARE_FT])).collect();
    enforce(&mut chunk, &biome, seed, gsx, gsy, sea, &shaped, &keep_off, &lodge, &park, &bailey, tier_here.unwrap_or(crate::t0::settle::Tier::Town));
    // (0.68 cities: rubble for cover in a quarry, not bushes.)
    if !pit_h.is_empty() {
        for o in chunk.objects.iter_mut().filter(|o| o.kind == Kind::Bush) {
            if pit((o.y.max(0.0) as usize).min(SQ - 1) * SQ + (o.x.max(0.0) as usize).min(SQ - 1)) != 0 {
                o.kind = Kind::RockPile;
            }
        }
    }
    // R5 towns (114): a steppe town's stone daises (its squares', a horse park's, the guarantee's
    // there) are banks of earth trodden by hooves (`PlazaFeature::Mound`).
    if steppe_any && steppe_all {
        for s in chunk.structures.iter_mut().filter(|s| s.kind == ShapeKind::Dais && s.size == PlazaFeature::Dais as u8 as f32) {
            s.size = PlazaFeature::Mound as u8 as f32;
        }
    }
    // A bench the guarantee put in a park is one of the park's, facing its nearest path, or the
    // middle of the gravel round it stands at; one out on the lawn, more than 12 ft from either, is a
    // shrub instead. Its flowerbeds lie square to a formal garden's axis.
    for o in chunk.objects[set_out..].iter_mut().filter(|o| matches!(o.kind, Kind::Bench | Kind::Flowerbed)) {
        let p = [ox + o.x as f64 * SQUARE_FT, oy + o.y as f64 * SQUARE_FT];
        let Some(m) = park_meta.iter().find(|m| crate::town::geom::contains(&m.poly, p)) else { continue };
        if o.kind == Kind::Flowerbed {
            if let Some(a) = m.axis {
                // (The quarter turn of the axis nearest its own.)
                let q = std::f32::consts::FRAC_PI_2;
                o.rot = a + q * crate::core::round(((o.rot - a) / q) as f64) as f32;
            }
            continue;
        }
        o.variant = m.bench;
        let path = m.segs.iter().map(|&(a, b)| crate::park::project(a, b, p).0).map(|q| (crate::town::geom::dist(q, p), q));
        let round = m.rounds.iter().map(|&(c, r)| ((crate::town::geom::dist(c, p) - r).abs(), c));
        match path.chain(round).min_by(|a, b| a.0.total_cmp(&b.0)) {
            Some((d, q)) if d <= 12.0 => {
                if crate::town::geom::dist(q, p) > 1.0 {
                    o.rot = crate::park::facing(crate::town::geom::sub(q, p));
                }
            }
            _ => (o.kind, o.variant) = (Kind::Bush, o.variant % 4),
        }
    }
    // A path square the guarantee left at a step steeper than a cliff's grade (a knoll beside it)
    // is the park's lawn: the path stops at the edge (but at a raised feature's step).
    if !park.is_empty() {
        // (Raised features' rounds, centre and radius squared plus half a square, in squares.)
        let raised: Vec<([f32; 2], f32)> = chunk
            .structures
            .iter()
            .filter(|s| s.kind == ShapeKind::Dais)
            .map(|s| {
                let (dx, dy) = (s.pts[1][0] - s.pts[0][0], s.pts[1][1] - s.pts[0][1]);
                let r = crate::core::sqrt((dx * dx + dy * dy) as f64) as f32 + 0.5;
                (s.pts[0], r * r)
            })
            .collect();
        let feature = |k: usize| {
            let (x, y) = ((k % SQ) as f32 + 0.5, (k / SQ) as f32 + 0.5);
            raised.iter().any(|&(c, r2)| (x - c[0]) * (x - c[0]) + (y - c[1]) * (y - c[1]) <= r2)
        };
        let cut: Vec<usize> = (0..n)
            .filter(|&k| chunk.urban[k] == URBAN_PATH && !churchyard.get(k).is_some_and(|&y| y))
            .filter(|&k| {
                let (x, y) = (k % SQ, k / SQ);
                [(1i64, 0i64), (-1, 0), (0, 1), (0, -1)].iter().any(|&(dx, dy)| {
                    let (i, j) = (x as i64 + dx, y as i64 + dy);
                    i >= 0 && j >= 0 && i < SQ as i64 && j < SQ as i64 && {
                        let nk = j as usize * SQ + i as usize;
                        (chunk.height[nk] - chunk.height[k]).abs() > 2.75 && !feature(nk) && !feature(k)
                    }
                })
            })
            .collect();
        for k in cut {
            let h = (k / SQ + 1) * HS + k % SQ + 1;
            chunk.urban[k] = URBAN_PARK;
            chunk.surface[k] = match (park_h[h], park_ix[h]) {
                (2, _) => Surface::Grass,
                (_, ix) if ix != 0 => surface_for(park_biomes[ix as usize - 1], slope[k]),
                _ => chunk.surface[k],
            };
        }
    }
    // What it added in a park stands wholly on its lawn: one reaching over the edge (a statue over the
    // street) stands in the middle of its square, smaller, or is a bush there (the cover kept).
    let p = |o: &Object| [ox + o.x as f64 * SQUARE_FT, oy + o.y as f64 * SQUARE_FT];
    let over = |o: &Object, poly: &[[f64; 2]]| crate::park::depth(poly, p(o)) < (info(o.kind as u16).radius * o.scale) as f64 * SQUARE_FT;
    for o in chunk.objects[set_out..].iter_mut().filter(|o| matches!(o.kind, Kind::GardenStatue | Kind::Topiary | Kind::Flowerbed | Kind::Bench)) {
        if let Some(m) = park_meta.iter().find(|m| crate::town::geom::contains(&m.poly, p(o)))
            && over(o, &m.poly)
        {
            (o.scale, o.x, o.y) = (0.85, o.x.floor() + 0.5, o.y.floor() + 0.5);
            if over(o, &m.poly) {
                (o.kind, o.variant) = (Kind::Bush, o.variant % 4);
            }
        }
    }
    // What it added that reaches a wall, a tower or a gate's passage (a cart by it) stands in the
    // middle of its square, smaller (a crate on paving), or goes.
    for k in (set_out..chunk.objects.len()).rev() {
        if !blocked(&chunk, &chunk.objects[k]) {
            continue;
        }
        let o = &mut chunk.objects[k];
        let q = (o.y.max(0.0) as usize).min(SQ - 1) * SQ + (o.x.max(0.0) as usize).min(SQ - 1);
        (o.scale, o.x, o.y) = (0.85, o.x.floor() + 0.5, o.y.floor() + 0.5);
        if chunk.surface[q].is_road() {
            o.kind = Kind::Crate;
        }
        if blocked(&chunk, &chunk.objects[k]) {
            chunk.objects.remove(k);
        }
    }
    // Enforcement knolls may have spilled onto a road bed or a building; those keep their
    // level (on a street or plaza a raised terrace or dais is fine), as does a plateau.
    let mut touched = false;
    for k in (0..shaped.len()).filter(|&k| shaped[k]) {
        if chunk.height[k] != before[k] {
            chunk.height[k] = before[k];
            touched = true;
        }
    }
    for k in 0..n {
        let h = (k / SQ + 1) * HS + k % SQ + 1;
        let bed = road_bed[h];
        if (chunk.road_halo[h] != 0 || chunk.building[k] != 0 || churchyard.get(k).is_some_and(|&y| y)) && chunk.height[k] != bed {
            chunk.height[k] = bed;
            touched = true;
        }
    }
    if touched {
        retier(&mut chunk, sea);
    }
    // Enforcement only edits the interior (≥ 7 squares from the edge); copy it back.
    for k in 0..n {
        chunk.halo_height[(k / SQ + 1) * HS + k % SQ + 1] = chunk.height[k];
    }
    // A dry ditch drawn shallower than it is dug (its tiers as dug: `moat::dig`).
    for (h, &d) in dug.soft.iter().enumerate() {
        if d != 0.0 {
            chunk.halo_height[h] += d;
            let (i, j) = (h % HS, h / HS);
            if (1..=SQ).contains(&i) && (1..=SQ).contains(&j) {
                chunk.height[(j - 1) * SQ + i - 1] += d;
            }
        }
    }
    // (0.68 cities: and a canal's bed and water, together: `moat::dig_canals`; not under a bridge's deck.)
    for (h, &d) in dug.rise.iter().enumerate() {
        if d != 0.0 && chunk.halo_water[h] > chunk.halo_height[h] {
            chunk.halo_height[h] += d;
            chunk.halo_water[h] += d;
            let (i, j) = (h % HS, h / HS);
            if (1..=SQ).contains(&i) && (1..=SQ).contains(&j) {
                let k = (j - 1) * SQ + i - 1;
                chunk.height[k] += d;
                chunk.water_level[k] += d;
            }
        }
    }
    // Cliff faces and scree (item 170) as the ground ended (`edges` below).
    let mut cliffs = cliff::marks(&chunk, &cliff_pad, &sidx);
    if !pit_h.is_empty() {
        quarry::swept(&mut cliffs, &pit);
    }
    apply_edits(&mut chunk, &world.file.edits, ox, oy);
    compute_edges(&mut chunk);
    crate::town::rural::mark(&rural, ox, oy, &mut chunk.edges);
    stone.each_wall(ox, oy, &mut |k| chunk.edges[k] |= 16);
    soft_relief::flag(&mut chunk.edges, &soft, &crag_h, &crag_m);
    for (e, &m) in chunk.edges.iter_mut().zip(&cliffs) {
        *e |= m & !cliff::DRAWN;
    }
    for k in (0..n).filter(|&k| on_root(k) != 0) {
        chunk.edges[k] |= 16;
    }
    for k in 0..n {
        let h = (k / SQ + 1) * HS + k % SQ + 1;
        // (A wet moat's water and its banks, as a park's pond's, v63 castles.)
        if park_wet[h] || dug.wet[h] {
            chunk.edges[k] |= 32;
        }
        // (A dry moat's ditch: difficult ground, its floor earth, v63 castles.)
        if dug.ditch[h] {
            chunk.edges[k] |= 16;
            if !chunk.surface[k].is_road() && chunk.building[k] == 0 && chunk.water_level[k] <= chunk.height[k] {
                chunk.surface[k] = Surface::Dirt;
            }
        }
    }
    // (Roadmap 7, 199) Lava (a crater's or one drawn by hand): no plant on it or in the scorched
    // rock round it, nothing loose on it (the land's scatter and what the guarantee added; a
    // building's or a town's own props stay). Tested at the thing's middle and round its drawn
    // reach (a crown's 1.6 footprints, a rock's 1.25), in world ft: the same either side of a
    // chunk's edge.
    if !lava.is_empty() || !craters.is_empty() {
        const RING: [(f64, f64); 8] = [(1.0, 0.0), (0.7071, 0.7071), (0.0, 1.0), (-0.7071, 0.7071), (-1.0, 0.0), (-0.7071, -0.7071), (0.0, -1.0), (0.7071, -0.7071)];
        let burnt = |x: f64, y: f64| crate::waters::lava_at(&lava, x, y).max(if craters.is_empty() { 0 } else { crate::t0::volcano::lava_at(&craters, x, y) });
        chunk.objects.retain(|o| {
            // (Quicksand as a plant: none in the scorched rock.)
            let plant = TREES_AND_COVER.contains(&o.kind) || o.kind == Kind::Quicksand;
            if !plant && !matches!(o.kind, Kind::Boulder | Kind::RockSmall | Kind::RockPile | Kind::Scree) {
                return true;
            }
            let r = info(o.kind as u16).radius as f64 * if plant { 1.6 } else { 1.25 } * o.scale as f64 * SQUARE_FT;
            let (x, y) = (ox + o.x as f64 * SQUARE_FT, oy + o.y as f64 * SQUARE_FT);
            let limit = if plant { 1 } else { 2 };
            burnt(x, y) < limit && RING.iter().all(|&(dx, dy)| burnt(x + r * dx, y + r * dy) < limit)
        });
    }
    // Quicksand is drawn as the ground it lies in: wet sand (looks 0, 1) on sand, mud (2, 3) elsewhere.
    for o in chunk.objects.iter_mut().filter(|o| o.kind == Kind::Quicksand) {
        let at = |v: f32| (v.max(0.0) as usize).min(SQ - 1);
        let sand = matches!(chunk.surface[at(o.y) * SQ + at(o.x)], Surface::Sand | Surface::Salt);
        o.variant = (o.variant & 1) | if sand { 0 } else { 2 };
    }
    chunk.rim = rim(world, t0, tile, &chunk, (ox, oy), sea, |h| chunk.road_halo[h] != 0 || urb_h[h] != 0 || bld_h[h] != 0 || in_town[h]);
    chunk
}

/// An arena's pieces as the battlemap draws them (`ShapeKind::ArenaPiece`), those that touch the chunk at (ox, oy).
fn arena_shapes(o: &crate::interior::arena::Open, ox: f64, oy: f64, shapes: &mut Vec<VectorShape>) {
    use crate::town::geom::{add, contains, mul};
    let across = [-o.axis[1], o.axis[0]];
    let at = |x: f64, y: f64| {
        let p = add(o.origin, add(mul(o.axis, x * SQUARE_FT), mul(across, y * SQUARE_FT)));
        [(p[0] - ox) / SQUARE_FT, (p[1] - oy) / SQUARE_FT]
    };
    let side = SQ as f64;
    for it in &o.pieces {
        let (x, y, w, h) = (it.x as f64, it.y as f64, it.w as f64, it.h as f64);
        let q = [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)];
        let span = |k: usize| q.iter().fold((f64::MAX, f64::MIN), |m, p| (m.0.min(p[k]), m.1.max(p[k])));
        let ((x0, x1), (y0, y1)) = (span(0), span(1));
        if x1 < 0.0 || y1 < 0.0 || x0 > side || y0 > side {
            continue;
        }
        let Some(kind) = crate::interior::arena::PIECES.iter().position(|k| *k == it.kind) else { continue };
        let mid = at(x + 0.5 * w, y + 0.5 * h);
        let owned = mid[0] >= 0.0 && mid[1] >= 0.0 && mid[0] < side && mid[1] < side;
        // (As play has them indoors, `play/vision.ts`; a hidden trap is no difficult ground.)
        let hidden = it.hazard.is_some_and(|z| z.starts_with("hidden"));
        let on_sand = contains(&o.sand, add(o.origin, add(mul(o.axis, (x + 0.5) * SQUARE_FT), mul(across, (y + 0.5) * SQUARE_FT))));
        let rules = it.blocks_move as u8
            | ((it.blocks_move && it.height_ft >= 6.0) as u8) << 1
            | ((!it.blocks_move && !hidden && (it.height_ft >= 1.0 || it.hazard.is_some())) as u8) << 2
            | (on_sand as u8) << 3
            | it.cover << 4;
        let f = |p: [f64; 2]| [p[0] as f32, p[1] as f32];
        let pts = vec![f(at(0.0, 0.0)), f(at(1.0, 0.0)), [x as f32, y as f32], [w as f32, h as f32], [kind as f32, it.back.map_or(-1.0, f32::from)], [rules as f32, it.height_ft]];
        shapes.push(VectorShape { kind: ShapeKind::ArenaPiece, size: owned as u8 as f32, pts });
    }
}
