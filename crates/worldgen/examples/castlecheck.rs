//! QA: the lone castles (`t0::castles`) per seed: how many, of what kind and size, how high, where,
//! and whether the ground a tile draws holds their yards level. Then their layouts, checked, and the
//! tile seams (halo mismatches, must be 0) at every level that shows them, round a few.
//! `cargo run --profile fast -p worldgen --example castlecheck -- [seeds]`; `STAIRS=1`: castles' built stone stairs alone,
//! as the battlemap has them (`STAIRS=2` lists each).

use worldgen::lod::crags::{self, CragKind};
use worldgen::core::tile::{HALO, TILE_N, TileKey};
use worldgen::lod::{bluffs, terrain_refine::padded_index};
use worldgen::pipeline::Executor;
use worldgen::{World, WorldFile, t0::T0};

fn main() {
    if std::env::var("DRAWN").is_ok() {
        return drawn();
    }
    let a: Vec<u32> = std::env::args().skip(1).filter_map(|s| s.parse().ok()).collect();
    if let Ok(v) = std::env::var("STAIRS") {
        return if a.is_empty() { vec![1, 2, 3, 4] } else { a }.into_iter().for_each(|seed| stone_stairs(seed, v == "2"));
    }
    for seed in if a.is_empty() { vec![1, 2, 3] } else { a } {
        let world = World::new(WorldFile { seed, ..Default::default() }).unwrap();
        let start = std::time::Instant::now();
        let t0 = T0::generate(&world);
        let took = start.elapsed();
        let g = &world.geom;
        let all = crags::all(&world, &t0);
        println!("seed {seed}: {} castles, {:?}, {} great; {} settlements; world in {took:.1?}", all.len(), CragKind::ALL.map(|k| (k, all.iter().filter(|c| c.kind == k).count())), all.iter().filter(|c| c.great).count(), t0.settlements.len());
        let ex = t0.extra.as_ref().unwrap();
        for c in all {
            let f = ex.overlay.features.iter().filter(|f| f.kind == "castle").min_by(|a, b| {
                let d = |f: &worldgen::t0::features::Feature| (f.x - c.at[0]).abs() + (f.y - c.at[1]).abs();
                d(a).total_cmp(&d(b))
            });
            println!(
                "  {:?}{} {} #{} r {:.0} rise {:.0} steps {:?} at {:.0},{:.0} r={:.5},{:.5}",
                c.kind,
                if c.great { " GREAT" } else { "" },
                f.map_or("?", |f| &f.name),
                t0.settlements.len() + c.poi,
                c.radius(),
                c.rise,
                c.steps.iter().map(|s| s.rise.round()).collect::<Vec<_>>(),
                c.at[0],
                c.at[1],
                c.at[0] / g.map_w_ft,
                c.at[1] / g.map_h_ft
            );
            if std::env::var("PLACES").is_ok() {
                continue;
            }
            faults(&world, &t0, c, t0.settlements.len() + c.poi);
        }
        if std::env::var("QUICK").is_ok() {
            continue;
        }
        let some: Vec<[f64; 2]> = all.iter().step_by((all.len() / 3).max(1)).take(3).map(|c| c.at).collect();
        println!("  castle seam mismatches {}", seams(seed, &some));
    }
}

/// Every castle's built stone stairs (`town::stonestair`), a town's and a lone one's: how many of each width, and on the
/// battlemaps they cross what is wrong with them (all 0): squares off the treads' line, the ground more than a foot and a half off
/// their foot or head, squares taken by a wall or a building, a climb between squares too steep to walk, a foot no walk joins
/// to its head, things standing on them, parts drawn twice or not at all, a chunk's halo unlike the next chunk's squares.
fn stone_stairs(seed: u32, list: bool) {
    use std::collections::{BTreeMap, HashSet};
    use worldgen::battlemap::{SQ, SQUARE_FT, ShapeKind, Surface};
    use worldgen::town::{self, geom};
    let mut ex = Executor::new(World::new(WorldFile { seed, ..Default::default() }).unwrap());
    let g = ex.world.geom.clone();
    let size = g.tile_size_ft(g.max_level);
    let n = ex.t0.settlements.len();
    let towns = (0..n).filter(|&i| ex.t0.settlements[i].tier >= town::stairs::STAIR_TIER);
    let all: Vec<usize> = towns.chain(crags::all(&ex.world, &ex.t0).iter().map(|c| n + c.poi)).collect();
    let mut widths: BTreeMap<(bool, u32), usize> = BTreeMap::new();
    let mut bad: BTreeMap<&str, usize> = ["off the line", "gap at the foot", "gap at the head", "taken squares", "too steep", "no walk", "things on it", "drawn not once", "seams"].into_iter().map(|k| (k, 0)).collect();
    let (mut over, mut under, mut grade, mut squares, mut spent, mut chunks) = (0.0f64, 0.0f64, 0.0f64, 0, 0.0, 0);
    for li in all {
        let l = town::layout(&ex.world, &ex.t0, li);
        for st in &l.stone_stairs {
            *widths.entry((li < n, st.width as u32)).or_default() += 1;
            let before = bad.clone();
            let (mut fill, mut cut) = (0.0f64, 0.0f64);
            let b = geom::grow(geom::bbox(&st.line), st.reach() + 6.0);
            let mut tiles = BTreeMap::new();
            for y in (b[1] / size) as u32..=(b[3] / size) as u32 {
                for x in (b[0] / size) as u32..=(b[2] / size) as u32 {
                    let key = TileKey::surface(g.max_level, x, y);
                    ex.terrain(key);
                    let at = std::time::Instant::now();
                    tiles.insert((x, y), ex.battlemap(key));
                    spent += at.elapsed().as_secs_f64();
                    chunks += 1;
                }
            }
            let square = |p: [f64; 2]| {
                let (x, y) = ((p[0] / size) as u32, (p[1] / size) as u32);
                let o = g.tile_origin_ft(&TileKey::surface(g.max_level, x, y));
                ((x, y), ((p[1] - o.1) / SQUARE_FT) as usize * SQ + ((p[0] - o.0) / SQUARE_FT) as usize)
            };
            let height = |p: [f64; 2]| {
                let (t, k) = square(p);
                tiles.get(&t).map_or(f64::NAN, |c| c.height[k] as f64)
            };
            let long = st.len();
            for (s, what, way) in [(0.0, "gap at the foot", -1.0), (long, "gap at the head", 1.0)].into_iter().filter(|_| !st.is_hewn()) {
                let (p, u) = st.at(s);
                let near = |d: f64| height(geom::add(p, geom::mul(u, way * d)));
                // (The square past its end, and the one after, as it stands: a 5-ft square's middle is up to 3.5 ft off.)
                let gap = (near(3.6) - st.z(s)).abs().min((near(6.0) - st.z(s)).abs());
                if gap > 1.5 {
                    *bad.get_mut(what).unwrap() += 1;
                    if list {
                        println!("      {what}: {gap:.1} ft");
                    }
                }
            }
            // Its squares, world square by world square.
            let mut on: HashSet<(i64, i64)> = HashSet::new();
            let to = |v: f64| (v / SQUARE_FT).floor() as i64;
            for j in to(b[1])..=to(b[3]) {
                for i in to(b[0])..=to(b[2]) {
                    let p = [(i as f64 + 0.5) * SQUARE_FT, (j as f64 + 0.5) * SQUARE_FT];
                    let Some((s, aside)) = st.on(p) else { continue };
                    let (t, k) = square(p);
                    let c = &tiles[&t];
                    let clear = aside < st.half();
                    if !matches!(c.surface[k], Surface::Stairs | Surface::Cobble) || c.building[k] != 0 {
                        *bad.get_mut("taken squares").unwrap() += clear as usize;
                        if clear && list {
                            let near = |v: f64| if v < 99.0 { v } else { 99.0 };
                            let wall = l.walls.iter().flat_map(|w| w.windows(2)).map(|w| geom::seg_dist(p, w[0], w[1])).fold(99.0, f64::min);
                            let tower = l.towers.iter().chain(&l.gate_towers).map(|t| geom::dist(p, *t)).fold(99.0, f64::min);
                            let house = l.buildings.iter().map(|b| geom::outline_dist(&b.poly, p)).fold(99.0, f64::min);
                            println!("      taken: {:?} urban {} blocks {}, {:.1} ft off its line, {:.1} of {long:.0} ft up, wall {:.1}, tower {:.1}, building {:.1}", c.surface[k], c.urban[k], c.building[k], c.height[k] as f64 - st.z(s), s, near(wall), near(tower), near(house));
                        }
                        continue;
                    }
                    squares += 1;
                    let ground = (c.height[k] - c.roof_lift[(k / SQ + 1) * (SQ + 2) + k % SQ + 1]) as f64;
                    if !st.is_hewn() {
                        (fill, cut) = (fill.max(st.z(s) - ground), cut.max(ground - st.z(s)));
                    }
                    // (Steps cut in the rock: on the ground.)
                    let line = if st.is_hewn() { ground } else { st.z(s) };
                    *bad.get_mut("off the line").unwrap() += ((c.height[k] as f64 - line).abs() > 0.05) as usize;
                    if clear {
                        on.insert((i, j));
                    }
                }
            }
            for &(i, j) in &on {
                let h = |i: i64, j: i64| height([(i as f64 + 0.5) * SQUARE_FT, (j as f64 + 0.5) * SQUARE_FT]);
                for (a, b) in [(1, 0), (0, 1)] {
                    if on.contains(&(i + a, j + b)) {
                        let d = (h(i, j) - h(i + a, j + b)).abs() / SQUARE_FT;
                        grade = grade.max(d);
                        *bad.get_mut("too steep").unwrap() += (d > 1.2 && !st.is_hewn()) as usize;
                    }
                }
            }
            // A walk up it, square to square (corners too).
            let place = |s: f64| on.iter().copied().min_by(|a, b| {
                let d = |q: &(i64, i64)| geom::dist([(q.0 as f64 + 0.5) * SQUARE_FT, (q.1 as f64 + 0.5) * SQUARE_FT], st.at(s).0);
                d(a).total_cmp(&d(b))
            });
            if let (Some(a), Some(z)) = (place(0.0), place(long)) {
                let (mut seen, mut next) = (HashSet::from([a]), vec![a]);
                while let Some((i, j)) = next.pop() {
                    for q in (-1..=1).flat_map(|y| (-1..=1).map(move |x| (i + x, j + y))) {
                        if on.contains(&q) && seen.insert(q) {
                            next.push(q);
                        }
                    }
                }
                *bad.get_mut("no walk").unwrap() += !seen.contains(&z) as usize;
            } else {
                *bad.get_mut("no walk").unwrap() += 1;
            }
            let mut drawn = 0;
            for (&(x, y), c) in &tiles {
                let o = g.tile_origin_ft(&TileKey::surface(g.max_level, x, y));
                for t in &c.objects {
                    let p = [o.0 + t.x as f64 * SQUARE_FT, o.1 + t.y as f64 * SQUARE_FT];
                    // (Over it with its crown too, but what stands on a tower or a wall.)
                    let k = (t.y as usize).min(SQ - 1) * SQ + (t.x as usize).min(SQ - 1);
                    let crown = (c.info(t).radius * t.scale) as f64 * SQUARE_FT;
                    let over = t.kind != worldgen::battlemap::Kind::Gate && !matches!(c.urban[k], 7 | 8) && st.line.windows(2).any(|s| geom::seg_dist(p, s[0], s[1]) < st.reach() + crown);
                    if st.on(p).is_some() || over {
                        *bad.get_mut("things on it").unwrap() += 1;
                        if list {
                            println!("      on it: {:?} at {p:?}", t.kind);
                        }
                    }
                }
                drawn += c.structures.iter().filter(|s| s.kind == ShapeKind::StoneStair && s.pts[1][1] > 0.0).filter(|s| {
                    let m = geom::lerp([s.pts[4][0] as f64, s.pts[4][1] as f64], [s.pts[s.pts.len() - 1][0] as f64, s.pts[s.pts.len() - 1][1] as f64], 0.5);
                    st.on([o.0 + m[0] * SQUARE_FT, o.1 + m[1] * SQUARE_FT]).is_some()
                }).count();
                // The halo past its right and lower sides as the next chunks have it.
                for k in 0..SQ {
                    for (t, own, q) in [((x + 1, y), (k + 1) * (SQ + 2) + SQ + 1, k * SQ), ((x, y + 1), (SQ + 1) * (SQ + 2) + k + 1, k)] {
                        let p = if t.0 > x { [o.0 + size + 2.5, o.1 + (k as f64 + 0.5) * SQUARE_FT] } else { [o.0 + (k as f64 + 0.5) * SQUARE_FT, o.1 + size + 2.5] };
                        if let Some(d) = tiles.get(&t).filter(|_| st.on(p).is_some()) {
                            *bad.get_mut("seams").unwrap() += (c.halo_height[own].to_bits() != d.height[q].to_bits()) as usize;
                        }
                    }
                }
            }
            (over, under) = (over.max(fill), under.max(cut));
            *bad.get_mut("drawn not once").unwrap() += (drawn != st.parts.len()) as usize;
            if list || bad != before {
                let faults: Vec<String> = bad.iter().filter(|(k, v)| before[*k] != **v).map(|(k, v)| format!("{k} {}", v - before[k])).collect();
                let m = st.at(0.5 * long).0;
                let steep = st.parts.iter().filter(|q| q.treads > 0).map(|q| (q.z[1] - q.z[0]) / (q.s[1] - q.s[0])).fold(0.0, f64::max);
                println!("    #{li} steepest flight {steep:.2}, fill {fill:.1}, cut {cut:.1}, longest flight {:.0} ft, {:.0} wide, {long:.0} ft, up {:.1}, {} flights at {:.0},{:.0} {}{}", st.parts.iter().filter(|q| q.treads > 0).map(|q| q.s[1] - q.s[0]).fold(0.0, f64::max), st.width, st.z(long) - st.z(0.0), st.parts.iter().filter(|q| q.treads > 0).count(), m[0], m[1], if st.is_hewn() { "CUT IN THE ROCK " } else { "" }, faults.join(", "));
            }
        }
        // (A citadel's flights up its rock left as plain street steps.)
        if li < n && let Some(k) = worldgen::lod::knolls::of_town(&ex.world, &ex.t0, li) {
            let mut seen = HashSet::new();
            for s in l.stairs.iter().filter(|s| !s.stone && s.rise >= 8.0) {
                let (a, b) = (s.pts[0], s.pts[s.pts.len() - 1]);
                if geom::dist(b, k.at) < k.top + k.foot() + 30.0 && geom::dist(b, k.at) < geom::dist(a, k.at) && seen.insert(s.flight) {
                    let long: f64 = s.pts.windows(2).map(|w| geom::dist(w[0], w[1])).sum();
                    println!("    #{li} plain steps up its rock: up {:.1} in {long:.0} ft ({:.2}) at {:.0},{:.0}", s.rise, s.rise as f64 / long, b[0], b[1]);
                }
            }
        }
        if li < n && list {
            // (A castle's way that has steps, or a gate on a height, and no built stair.)
            if !l.castles.is_empty() && (l.stone_stairs.is_empty() || worldgen::lod::knolls::of_town(&ex.world, &ex.t0, li).is_some()) {
                let gate = |q: &[f64; 2]| l.castles.iter().any(|c| geom::dist(*q, c.0) < c.1 + 1.0) && l.gate_towers.iter().filter(|t| geom::dist(**t, *q) < 28.0).count() == 2;
                let prm = town::stairs::StairParams::DEFAULT;
                let way: Vec<String> = town::stairs::survey(&ex.world, &ex.t0, li).iter().filter(|p| p.pieces.is_empty() && gate(&p.line[0])).map(|p| {
                    format!("way {:.0} ft long, {:.1} to {:.1} ft, steepest {:.2}, steps {:?}, level at {}, ends {:.0?}", p.len, p.h[0], p.h[p.h.len() - 1], p.g.iter().fold(0.0f64, |a, g| a.max(*g)), town::stairs::runs(p, &prm).iter().map(|r| [r.0.round(), r.1.round()]).collect::<Vec<_>>(), p.level.iter().filter(|v| **v).count(), p.ends)
                }).collect();
                let rock = if worldgen::lod::knolls::of_town(&ex.world, &ex.t0, li).is_some() { " (a citadel)" } else { "" };
                if let Some(n) = worldgen::lod::knolls::of_town(&ex.world, &ex.t0, li) {
                    let from = |q: [f64; 2]| { let d = geom::sub(q, n.at); (d[0] * n.way[0] + d[1] * n.way[1], d[1] * n.way[0] - d[0] * n.way[1]) };
                    println!("      rock: top {:.0}, {:.0} high, reach {:.0}, at {:.0?}; castle {:.0?} r {:.0}", n.top, n.rise, n.reach(), n.at, from(l.castles[0].0), l.castles[0].1);
                    l.gate_towers.iter().filter(|t| geom::dist(**t, n.at) < n.reach()).for_each(|t| println!("      gate tower {:.0?}", from(*t)));
                    for s in l.stairs.iter().filter(|s| geom::dist(s.pts[0], n.at) < n.reach() + 60.0) {
                        println!("      flight #{} {:.0} wide, up {:.1}: {:.0?} to {:.0?}", s.flight, s.width, s.rise, from(s.pts[0]), from(s.pts[s.pts.len() - 1]));
                    }
                    for p in town::stairs::survey(&ex.world, &ex.t0, li).iter().filter(|p| p.line.iter().any(|q| geom::dist(*q, n.at) < n.reach())) {
                        println!("      way {} pieces, {:.0?}, {:.0} to {:.0} ft, steepest {:.2}", p.pieces.len(), p.line.iter().map(|q| from(*q)).collect::<Vec<_>>(), p.h[0], p.h[p.h.len() - 1], p.g.iter().fold(0.0f64, |a, g| a.max(*g)));
                    }
                }
                println!("    #{li} {:?}{rock}: {} built stairs; {}", ex.t0.settlements[li].tier, l.stone_stairs.len(), way.join("; "));
            }
        }
    }
    println!("seed {seed}: {widths:?} (in a town, width ft); {squares} squares, up to {over:.1} ft over the ground, {under:.1} under, steepest {grade:.2}; {bad:?}; {chunks} chunks {:.1} ms each", 1e3 * spent / chunks.max(1) as f64);
}

/// What of a castle's layout is wrong: no keep, few buildings, one on uneven ground, over another or
/// across a way, its ways steeper than a stair.
fn faults(world: &World, t0: &T0, c: &crags::Crag, li: usize) {
    use worldgen::town::{self, geom};
    let l = town::layout(world, t0, li);
    let mut kinds: Vec<&str> = l.buildings.iter().map(|b| b.label()).collect();
    kinds.sort();
    let mut counts: Vec<(usize, &str)> = Vec::new();
    for k in kinds {
        match counts.last_mut() {
            Some(c) if c.1 == k => c.0 += 1,
            _ => counts.push((1, k)),
        }
    }
    println!("      {}", counts.iter().map(|c| format!("{} {}", c.0, c.1)).collect::<Vec<_>>().join(", "));
    if l.buildings.iter().any(|b| b.structure == town::Structure::Ruin) {
        println!("      in ruins, ways down {:?}", l.entrances.iter().map(|e| (e.kind.name(), [e.at[0].round(), e.at[1].round()])).collect::<Vec<_>>());
    }
    let over = worldgen::lod::bluffs::Over::rect(world, t0, [c.at[0] - 900.0, c.at[1] - 900.0, c.at[0] + 900.0, c.at[1] + 900.0]);
    let lattice = world.geom.spacing_ft(world.geom.first_refine_level - 1);
    let ground = |p: [f64; 2]| t0.ground_at(p[0], p[1], lattice) + over.at(p[0], p[1]);
    if !l.buildings.iter().any(|b| b.keep.is_some()) {
        println!("      NO KEEP");
    }
    for (i, b) in l.buildings.iter().enumerate() {
        let h: Vec<f64> = b.poly.iter().map(|p| ground(*p)).collect();
        // (A hold's hall runs back into its cliff.)
        if c.kind == CragKind::Face && b.keep.is_some() {
            continue;
        }
        let spread = h.iter().fold(f64::MIN, |a, v| a.max(*v)) - h.iter().fold(f64::MAX, |a, v| a.min(*v));
        if spread > 5.0 {
            println!("      {} on ground {spread:.1} ft uneven", b.label());
        }
        if l.buildings[i + 1..].iter().any(|o| o.poly.iter().any(|p| geom::contains(&b.poly, *p)) || b.poly.iter().any(|p| geom::contains(&o.poly, *p))) {
            println!("      {} over another", b.label());
        }
        if l.roads.iter().any(|(r, _, w)| r.windows(2).any(|s| (0..=20).any(|k| geom::contains(&b.poly, geom::lerp(s[0], s[1], k as f64 / 20.0)) || b.poly.iter().any(|p| geom::seg_dist(*p, s[0], s[1]) < 0.4 * w)))) {
            println!("      {} across a way", b.label());
        }
    }
    let deck = |p: [f64; 2]| l.spans.iter().find(|s| geom::contains(&s.0, p)).map(|s| s.1 as f64);
    let mut worst = [0.0f64; 2];
    let mut at = [0.0; 2];
    for (k, (r, class, _)) in l.roads.iter().enumerate() {
        for s in r.windows(2) {
            let n = (geom::dist(s[0], s[1]) / 10.0).ceil().max(1.0) as usize;
            for j in 0..n {
                let (a, b) = (geom::lerp(s[0], s[1], j as f64 / n as f64), geom::lerp(s[0], s[1], (j + 1) as f64 / n as f64));
                // (Its climb over the ground here at its foot: this ground is coarser than the layout's.)
                let stair = |p: [f64; 2]| l.stone_stairs.iter().find_map(|s| s.on(p).map(|o| ground(s.line[0]) + s.z(o.0) - s.z(0.0)));
                let z = |p| deck(p).or_else(|| stair(p)).unwrap_or_else(|| ground(p));
                let g = (z(b) - z(a)).abs() / geom::dist(a, b).max(1.0);
                if g > worst[k.min(1)] {
                    worst[k.min(1)] = g;
                    at = c.local(a);
                }
            }
        }
        let _ = class;
    }
    if std::env::var("PROFILE").is_ok() && c.kind == CragKind::Ridge {
        let f = c.ring[0][1];
        println!("      {:?}", (0..14).map(|k| { let v = f + 10.0 - 5.0 * k as f64; let p = c.world(0.0, v); (v.round(), (ground(p) - c.level).round(), c.height(p[0], p[1]).round()) }).collect::<Vec<_>>());
    }
    if worst[0] > 0.75 || worst[1] > 0.3 {
        println!("      steep: yards {:.2}, lane {:.2} at {:.0},{:.0} (front {:.0}, brow {:.0})", worst[0], worst[1], at[0], at[1], c.ring[0][1], c.brow);
    }
}

/// Values two neighbouring tiles hold differently where they overlap, with a tile corner by each place.
fn seams(seed: u32, at: &[[f64; 2]]) -> usize {
    let mut ex = Executor::new(World::new(WorldFile { seed, ..Default::default() }).unwrap());
    let g = ex.world.geom.clone();
    let (n, h) = (TILE_N as i64, HALO as i64);
    let mut bad = 0;
    for p in at {
        for level in (0..=g.max_level).filter(|&l| g.spacing_ft(l) <= 2.0 * bluffs::MAX_SPACING_FT) {
            let size = g.tile_size_ft(level);
            let (x, y) = (((p[0] / size).round() as u32).max(1) - 1, ((p[1] / size).round() as u32).max(1) - 1);
            let a = ex.terrain(TileKey::surface(level, x, y)).padded.clone();
            let right = ex.terrain(TileKey::surface(level, x + 1, y)).padded.clone();
            let below = ex.terrain(TileKey::surface(level, x, y + 1)).padded.clone();
            for j in -h..=n + h {
                for d in -h..=h {
                    bad += (a[padded_index(n + d, j)].to_bits() != right[padded_index(d, j)].to_bits()) as usize;
                    bad += (a[padded_index(j, n + d)].to_bits() != below[padded_index(j, d)].to_bits()) as usize;
                }
            }
        }
    }
    bad
}

/// Every kind drawn by hand, on outlines of several shapes and sizes, by a lone castle's road (`DRAWN=1`).
fn drawn() {
    use worldgen::world::{CASTLE_TYPES, Created};
    let world = World::new(WorldFile { seed: 3, ..Default::default() }).unwrap();
    let t0 = T0::generate(&world);
    let at: Vec<[f64; 2]> = t0.settlements.iter().map(|s| [s.x + 9_000.0, s.y + 9_000.0]).filter(|p| t0.sample_lake(p[0], p[1]).1 < 0.01 && (t0.sample(p[0] - 300.0, p[1], 0.0) - t0.sample(p[0] + 300.0, p[1], 0.0)).abs() < 12.0).collect();
    let outline = |shape: usize, c: [f64; 2]| -> Vec<[f64; 2]> {
        let ring = |n: usize, a: f64, b: f64| (0..n).map(|k| std::f64::consts::TAU * (k as f64 + 0.3) / n as f64).map(|t| [c[0] + a * t.cos(), c[1] + b * t.sin()]).collect();
        match shape {
            0 => vec![[c[0] - 65.0, c[1] - 60.0], [c[0] + 65.0, c[1] - 60.0], [c[0] + 65.0, c[1] + 60.0], [c[0] - 65.0, c[1] + 60.0]],
            1 => vec![[c[0] - 150.0, c[1] - 125.0], [c[0] + 150.0, c[1] - 125.0], [c[0] + 150.0, c[1] + 125.0], [c[0] - 150.0, c[1] + 125.0]],
            2 => ring(7, 190.0, 170.0),
            _ => ring(10, 420.0, 380.0),
        }
    };
    let mut made = Vec::new();
    for (i, k) in CASTLE_TYPES.iter().enumerate() {
        for shape in 0..4 {
            let c = at[made.len() % at.len()];
            made.push(Created { id: format!("c:{}", i * 4 + shape), kind: "castle".into(), x: c[0], y: c[1], poly: outline(shape, c), name: format!("{k} {shape}"), castle_type: Some(k.to_string()), ..Default::default() });
        }
    }
    let mut file = WorldFile { seed: 3, ..Default::default() };
    file.edits.created = made.clone();
    let world = World::new(file).unwrap();
    let mut t0 = t0;
    t0.apply_edits(&world);
    for (k, m) in made.iter().enumerate() {
        println!("  {}", m.name);
        let c = crags::Crag::drawn(CragKind::Twin, &m.poly, 1);
        faults(&world, &t0, &c, t0.settlements.len() + t0.base_pois + k);
    }
}
