//! Where ruins, wizard towers, caves, mines, lava tubes and hag's huts go: the points of interest T0
//! scatters.

use super::biome::Biome;
use super::hydro::NO_LAKE;
use super::settle::{Inputs, Poi, PoiKind, Settlement};
use crate::core::rng::{Pcg32, hash3};

/// Miles from each cell to the nearest of `own`'s settlements or a cell of the world's own roads
/// (`roads`: route usage per cell, empty with no roads): a two-pass 8-neighbour chamfer, so it
/// goes by the cells alone.
fn people_field(inp: &Inputs, own: &[&Settlement], roads: &[u8]) -> Vec<f32> {
    let (w, h, cell) = (inp.w, inp.h, inp.cell_ft);
    let mut d = vec![f32::MAX; w * h];
    for s in own {
        let (i, j) = (((s.x / cell).round().max(0.0) as usize).min(w - 1), ((s.y / cell).round().max(0.0) as usize).min(h - 1));
        d[j * w + i] = 0.0;
    }
    for (k, &u) in roads.iter().enumerate().take(w * h) {
        if u > 0 {
            d[k] = 0.0;
        }
    }
    let (a, b) = ((cell / 5280.0) as f32, (cell * std::f64::consts::SQRT_2 / 5280.0) as f32);
    let relax = |d: &mut [f32], x: usize, y: usize, nx: i64, ny: i64, c: f32| {
        if nx >= 0 && ny >= 0 && (nx as usize) < w && (ny as usize) < h {
            let v = d[ny as usize * w + nx as usize] + c;
            if v < d[y * w + x] {
                d[y * w + x] = v;
            }
        }
    };
    for y in 0..h {
        for x in 0..w {
            let (xi, yi) = (x as i64, y as i64);
            relax(&mut d, x, y, xi - 1, yi, a);
            relax(&mut d, x, y, xi, yi - 1, a);
            relax(&mut d, x, y, xi - 1, yi - 1, b);
            relax(&mut d, x, y, xi + 1, yi - 1, b);
        }
    }
    for y in (0..h).rev() {
        for x in (0..w).rev() {
            let (xi, yi) = (x as i64, y as i64);
            relax(&mut d, x, y, xi + 1, yi, a);
            relax(&mut d, x, y, xi, yi + 1, a);
            relax(&mut d, x, y, xi + 1, yi + 1, b);
            relax(&mut d, x, y, xi - 1, yi + 1, b);
        }
    }
    d
}

/// How willing a cave is to open this far (miles) from people: 0.2 at the 2-mi clear zone's edge
/// rising to 1.0 at 5 mi, 1.0 to 25 mi, falling fast to 0.05 at 35 mi and flat to 50, then 0.6
/// beyond (the wilds are their own draw, about a fifth of the caves).
fn cave_pull(mi: f64) -> f64 {
    const WILD: f64 = 0.6;
    if mi < 5.0 {
        0.2 + 0.8 * ((mi - 2.0) / 3.0).clamp(0.0, 1.0)
    } else if mi <= 25.0 {
        1.0
    } else if mi < 50.0 {
        if mi < 35.0 { 1.0 - 0.95 * (mi - 25.0) / 10.0 } else { 0.05 }
    } else {
        WILD
    }
}

/// Ruins and wizard towers, away from settlements; then cave mouths, mines and lava tubes
/// (`volcanoes`: T0 cell centre and cone radius ft).
pub fn place_pois(inp: &Inputs, settlements: &[Settlement], volcanoes: &[(f64, f64, f64)], roads: &[u8]) -> Vec<Poi> {
    let (w, h, cell) = (inp.w, inp.h, inp.cell_ft);
    let p = inp.world.params();
    // Each try draws from its own stream (where it looks, whether it takes the place, the seed),
    // so a try a settlement now blocks (or one more settlement's extra ruin) moves no other site.
    let stream = inp.world.stream("t0.poi");
    // How many there are, and which settlements mines are worked from, go by the world's own
    // settlements: one added beside them (`Pin::added`) only keeps sites off its ground.
    let own: Vec<&Settlement> = settlements.iter().filter(|s| !s.pin.is_some_and(|st| inp.pins.iter().any(|p| p.stroke == st as usize && p.added))).collect();
    let n_ruins = ((own.len() as f64) * 0.35 * p.poi_density).round() as usize;
    let n_towers = ((own.len() as f64) * 0.06 * p.poi_density).round().max(if p.poi_density > 0.0 { 1.0 } else { 0.0 }) as usize;
    let mut out: Vec<Poi> = Vec::new();
    let away = |x: f64, y: f64, out: &[Poi], min_s: f64, min_p: f64| {
        settlements.iter().all(|s| dist(s.x, s.y, x, y) >= min_s) && out.iter().all(|q| dist(q.x, q.y, x, y) >= min_p)
    };
    for (kind, count, min_s_mi) in [(PoiKind::Ruin, n_ruins, 6.0), (PoiKind::Tower, n_towers, 25.0)] {
        let mut tries = 0;
        let mut placed = 0;
        while placed < count && tries < count * 60 + 100 {
            tries += 1;
            let mut rng = Pcg32::new(hash3(stream, kind as i64, tries as i64, 0), 22);
            let k = rng.below((w * h) as u32) as usize;
            if !inp.land[k] || inp.hydro.lake_of[k] != NO_LAKE {
                continue;
            }
            let b = Biome::from_u8((inp.biome[k] & 0xff) as u8);
            if matches!(b, Biome::Ice | Biome::SaltFlat) {
                continue;
            }
            // Ruins favour old, overgrown or buried places.
            if kind == PoiKind::Ruin && !matches!(b, Biome::Jungle | Biome::HotDesert | Biome::TemperateForest | Biome::Swamp) && rng.next_f64() < 0.5 {
                continue;
            }
            let (x, y) = ((k % w) as f64 * cell, (k / w) as f64 * cell);
            if !away(x, y, &out, min_s_mi * 5280.0, 8.0 * 5280.0) {
                continue;
            }
            let seed = rng.next_u32() as u64 | (rng.next_u32() as u64) << 32;
            if kind == PoiKind::Ruin && !dwarven_ground(inp, k, seed) {
                continue;
            }
            out.push(Poi { kind, x, y, seed, stroke: None, fall: None });
            placed += 1;
        }
    }
    // Underground entrances, from their own stream (the surface sites above stay put).
    let stream = inp.world.stream("t0.poi.under");
    let sea = p.sea_level_ft;
    // Steepest drop to a neighbour (ft per cell): caves open in rugged ground and sea cliffs.
    let relief = |k: usize| {
        let (x, y) = (k % w, k / w);
        let mut r: f64 = 0.0;
        for (dx, dy) in [(1i64, 0i64), (-1, 0), (0, 1), (0, -1)] {
            let (nx, ny) = (x as i64 + dx, y as i64 + dy);
            if nx >= 0 && ny >= 0 && (nx as usize) < w && (ny as usize) < h {
                r = r.max((inp.height[k] - inp.height[ny as usize * w + nx as usize].max(sea)).abs());
            }
        }
        r
    };
    let people = people_field(inp, &own, roads);
    let n_caves = ((own.len() as f64) * 0.2 * p.poi_density).round() as usize;
    let n_mines = ((own.len() as f64) * 0.1 * p.poi_density).round() as usize;
    for (kind, count) in [(PoiKind::Cave, n_caves), (PoiKind::Mine, n_mines)] {
        let (mut tries, mut placed) = (0, 0);
        while placed < count && tries < count * 600 + 600 {
            tries += 1;
            let mut rng = Pcg32::new(hash3(stream, kind as i64, tries as i64, 0), 23);
            let k = rng.below((w * h) as u32) as usize;
            if !inp.land[k] || inp.hydro.lake_of[k] != NO_LAKE || inp.height[k] < sea + 20.0 {
                continue;
            }
            let b = Biome::from_u8((inp.biome[k] & 0xff) as u8);
            if matches!(b, Biome::SaltFlat | Biome::Swamp) || (b == Biome::Ice && kind == PoiKind::Mine) {
                continue;
            }
            let (x, y) = ((k % w) as f64 * cell, (k / w) as f64 * cell);
            let ok = match kind {
                PoiKind::Cave => relief(k) > 250.0 + 400.0 * rng.next_f64(),
                // Mines: hills, worked from a settlement a few miles off.
                _ => {
                    relief(k) > 150.0 && inp.height[k] > sea + 600.0 && own.iter().any(|s| (2.0 * 5280.0..15.0 * 5280.0).contains(&dist(s.x, s.y, x, y)))
                }
            };
            if !ok || !away(x, y, &out, 2.0 * 5280.0, 5.0 * 5280.0) {
                continue;
            }
            // Caves lean towards people (the try's own draw, so no other try moves).
            if kind == PoiKind::Cave && rng.next_f64() >= cave_pull(people[k] as f64) {
                continue;
            }
            out.push(Poi { kind, x, y, seed: rng.next_u32() as u64 | (rng.next_u32() as u64) << 32, stroke: None, fall: None });
            placed += 1;
        }
    }
    // A lava tube on each volcano's flank, where it opens on dry land.
    for (v, &(vx, vy, r_ft)) in volcanoes.iter().enumerate() {
        let mut rng = Pcg32::new(hash3(stream, PoiKind::LavaTube as i64, v as i64, 0), 23);
        for _ in 0..12 {
            let a = rng.range(0.0, std::f64::consts::TAU);
            let d = r_ft * rng.range(0.7, 1.4);
            let (x, y) = (vx * cell + d * libm::cos(a), vy * cell + d * libm::sin(a));
            let (i, j) = ((x / cell).round(), (y / cell).round());
            if i < 0.0 || j < 0.0 || i >= w as f64 || j >= h as f64 {
                continue;
            }
            let k = j as usize * w + i as usize;
            if !inp.land[k] || inp.hydro.lake_of[k] != NO_LAKE || inp.height[k] < sea + 20.0 || !away(x, y, &out, 1.0 * 5280.0, 2.0 * 5280.0) {
                continue;
            }
            out.push(Poi { kind: PoiKind::LavaTube, x, y, seed: rng.next_u32() as u64 | (rng.next_u32() as u64) << 32, stroke: None, fall: None });
            break;
        }
    }
    // Hag's huts deep in the swamps, far from people and from each other: last, from a stream of
    // their own, so every site above stays where it was (and keeps its place in the list).
    // (Level swamp: under `HUT_RELIEF` ft to each neighbour, so its clearing meets the ground round it.)
    let level = |k: usize| {
        let (x, y) = (k % w, k / w);
        [(1i64, 0i64), (-1, 0), (0, 1), (0, -1)].iter().all(|&(dx, dy)| {
            let (nx, ny) = (x as i64 + dx, y as i64 + dy);
            nx < 0 || ny < 0 || nx as usize >= w || ny as usize >= h || (inp.height[k] - inp.height[ny as usize * w + nx as usize].max(sea)).abs() < HUT_RELIEF
        })
    };
    let swamp: Vec<usize> = (0..w * h).filter(|&k| inp.land[k] && inp.hydro.lake_of[k] == NO_LAKE && Biome::from_u8((inp.biome[k] & 0xff) as u8) == Biome::Swamp && level(k)).collect();
    if !swamp.is_empty() && p.poi_density > 0.0 {
        let stream = inp.world.stream("t0.poi.hut");
        let count = ((own.len() as f64) * HUTS_PER_SETTLEMENT * p.poi_density).round().max(1.0) as usize;
        // (Closer together as the slider asks for more: 12 mi apart at 1, 7 at 3.)
        let apart = 12.0 * 5280.0 / crate::core::sqrt(p.poi_density.max(1.0));
        let (mut tries, mut placed) = (0, 0);
        while placed < count && tries < count * 60 + 100 {
            tries += 1;
            let mut rng = Pcg32::new(hash3(stream, PoiKind::HagHut as i64, tries as i64, 0), 24);
            let k = swamp[rng.below(swamp.len() as u32) as usize];
            let (x, y) = ((k % w) as f64 * cell, (k / w) as f64 * cell);
            if !away(x, y, &out, 4.0 * 5280.0, 2.0 * 5280.0) || out.iter().any(|q| q.kind == PoiKind::HagHut && dist(q.x, q.y, x, y) < apart) {
                continue;
            }
            out.push(Poi { kind: PoiKind::HagHut, x, y, seed: rng.next_u32() as u64 | (rng.next_u32() as u64) << 32, stroke: None, fall: None });
            placed += 1;
        }
    }
    // Then the lone sites of 0.67 (a druid's grove, a bandits' hideout, a mausoleum, a monastery,
    // a hermit's house), each kind from a stream of its own, in this order, after everything
    // above: each takes level ground (as a hut's) of the land it belongs to.
    if p.poi_density > 0.0 {
        let cells = lone_cells(inp, &own, roads);
        let kinds: [(PoiKind, &str, f64, f64); 5] = [
            (PoiKind::DruidGrove, "t0.poi.grove", 0.03, 5.0),
            (PoiKind::Hideout, "t0.poi.hideout", 0.04, 4.0),
            (PoiKind::Mausoleum, "t0.poi.tomb", 0.04, 1.5),
            (PoiKind::Monastery, "t0.poi.abbey", 0.02, 8.0),
            (PoiKind::Hermitage, "t0.poi.hermit", 0.05, 6.0),
        ];
        for ((kind, name, per, from_people_mi), cells) in kinds.into_iter().zip(cells) {
            if cells.is_empty() {
                continue;
            }
            let stream = inp.world.stream(name);
            let count = ((own.len() as f64) * per * p.poi_density).round().max(1.0) as usize;
            // (As the huts: closer together as the slider asks for more.)
            let apart = 12.0 * 5280.0 / crate::core::sqrt(p.poi_density.max(1.0));
            let (mut tries, mut placed) = (0, 0);
            while placed < count && tries < count * 60 + 100 {
                tries += 1;
                let mut rng = Pcg32::new(hash3(stream, kind as i64, tries as i64, 0), 24);
                let k = cells[rng.below(cells.len() as u32) as usize];
                let (x, y) = ((k % w) as f64 * cell, (k / w) as f64 * cell);
                if !away(x, y, &out, from_people_mi * 5280.0, 2.0 * 5280.0) || out.iter().any(|q| q.kind == kind && dist(q.x, q.y, x, y) < apart) {
                    continue;
                }
                out.push(Poi { kind, x, y, seed: rng.next_u32() as u64 | (rng.next_u32() as u64) << 32, stroke: None, fall: None });
                placed += 1;
            }
        }
    }
    out
}

/// The cells each of 0.67's lone sites may take (grove, hideout, mausoleum, monastery, hermitage),
/// in cell order: level, dry land of the kind each belongs to. One pass over the map, with the
/// steepness, the ground near settlements and the ground near roads worked out once.
fn lone_cells(inp: &Inputs, own: &[&Settlement], roads: &[u8]) -> [Vec<usize>; 5] {
    let (w, h, cell) = (inp.w, inp.h, inp.cell_ft);
    let sea = inp.world.params().sea_level_ft;
    let n = w * h;
    // Within 6 mi of one of the world's own settlements (a mausoleum stands by a graveyard's town).
    let tomb_r = 6.0 * 5280.0;
    let mut near_own = vec![false; n];
    for s in own {
        let (i0, i1) = (crate::core::floor((s.x - tomb_r) / cell).max(0.0) as usize, (crate::core::ceil((s.x + tomb_r) / cell).max(0.0) as usize).min(w - 1));
        let (j0, j1) = (crate::core::floor((s.y - tomb_r) / cell).max(0.0) as usize, (crate::core::ceil((s.y + tomb_r) / cell).max(0.0) as usize).min(h - 1));
        for j in j0..=j1 {
            for i in i0..=i1 {
                if dist(s.x, s.y, i as f64 * cell, j as f64 * cell) < tomb_r {
                    near_own[j * w + i] = true;
                }
            }
        }
    }
    // Within two cells of a road the world's people use (a hideout watches one): every cell if there
    // are no roads.
    let by_road: Vec<bool> = if roads.is_empty() {
        vec![true; n]
    } else {
        let road = |k: usize| roads.get(k).is_some_and(|&u| u > 0);
        let mut row = vec![false; n];
        for y in 0..h {
            for x in 0..w {
                row[y * w + x] = (x.saturating_sub(2)..=(x + 2).min(w - 1)).any(|nx| road(y * w + nx));
            }
        }
        let mut out = vec![false; n];
        for y in 0..h {
            for x in 0..w {
                out[y * w + x] = (y.saturating_sub(2)..=(y + 2).min(h - 1)).any(|ny| row[ny * w + x]);
            }
        }
        out
    };
    let mut cells: [Vec<usize>; 5] = Default::default();
    for k in 0..n {
        let b = Biome::from_u8((inp.biome[k] & 0xff) as u8);
        if !(inp.land[k] && inp.hydro.lake_of[k] == NO_LAKE && inp.height[k] > sea + 10.0 && !matches!(b, Biome::Ice | Biome::SaltFlat)) {
            continue;
        }
        // Steepest drop to a neighbour (ft per cell; the sea counts at its level).
        let (x, y) = (k % w, k / w);
        let steep = [(1i64, 0i64), (-1, 0), (0, 1), (0, -1)]
            .iter()
            .map(|&(dx, dy)| {
                let (nx, ny) = (x as i64 + dx, y as i64 + dy);
                if nx < 0 || ny < 0 || nx as usize >= w || ny as usize >= h { 0.0 } else { (inp.height[k] - inp.height[ny as usize * w + nx as usize].max(sea)).abs() }
            })
            .fold(0.0f64, f64::max);
        let rough = matches!(b, Biome::Swamp | Biome::Volcanic | Biome::Ashland);
        if matches!(b, Biome::TemperateForest | Biome::TemperateRainforest | Biome::Taiga) && steep < 80.0 {
            cells[0].push(k);
        }
        if !matches!(b, Biome::HotDesert | Biome::ColdDesert | Biome::Swamp | Biome::Tundra) && steep < 120.0 && by_road[k] {
            cells[1].push(k);
        }
        if steep < 60.0 && (b == Biome::Blight || near_own[k]) {
            cells[2].push(k);
        }
        if (inp.height[k] > sea + 1200.0 || steep > 120.0) && steep < 250.0 && !rough {
            cells[3].push(k);
        }
        if steep < 150.0 && !rough {
            cells[4].push(k);
        }
    }
    cells
}

/// Hag's huts a world has for each of its own settlements at "Ruins & sites" 1 (one at least where
/// it has swamps): a few to a map.
const HUTS_PER_SETTLEMENT: f64 = 0.04;
/// The most a hag's hut's T0 cell may differ from a neighbour's height (ft).
const HUT_RELIEF: f64 = 40.0;

#[inline]
fn dist(ax: f64, ay: f64, bx: f64, by: f64) -> f64 {
    crate::core::sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by))
}

/// v63: a ruin over a dwarven hall stands in hills or mountains; on flat ground 6 in 7 such tries
/// are passed over (the count of ruins stays: another try takes the place).
fn dwarven_ground(inp: &Inputs, k: usize, seed: u64) -> bool {
    let world = inp.world;
    // (Never a cave: the cold only matters to ice.)
    if crate::model::under::wild_theme(world, seed, crate::model::under::ruin_under(world, seed), true, crate::model::under::Cold::No) != "dwarven_hall" {
        return true;
    }
    let (w, h, sea) = (inp.w, inp.h, world.params().sea_level_ft);
    let (x, y) = (k % w, k / w);
    let mut relief: f64 = 0.0;
    for (dx, dy) in [(1i64, 0i64), (-1, 0), (0, 1), (0, -1)] {
        let (nx, ny) = (x as i64 + dx, y as i64 + dy);
        if nx >= 0 && ny >= 0 && (nx as usize) < w && (ny as usize) < h {
            relief = relief.max((inp.height[k] - inp.height[ny as usize * w + nx as usize].max(sea)).abs());
        }
    }
    relief > 150.0 || inp.height[k] > sea + 1500.0 || crate::core::rng::unit(crate::core::rng::hash2(seed, 0x6477, 0)) < 1.0 / 7.0
}
