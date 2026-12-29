//! QA: the lone castles (`t0::castles`) per seed: how many, of what kind and size, how high, where,
//! and whether the ground a tile draws holds their yards level. Then their layouts, checked, and the
//! tile seams (halo mismatches, must be 0) at every level that shows them, round a few.
//! `cargo run --profile fast -p worldgen --example castlecheck -- [seeds]`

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
                let z = |p| deck(p).unwrap_or_else(|| ground(p));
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
