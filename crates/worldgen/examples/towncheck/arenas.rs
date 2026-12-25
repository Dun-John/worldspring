use crate::prelude::*;
use worldgen::interior::arena;
use worldgen::t0::settle::Tier;

/// Arenas (`town::arena`, `interior::arena`): one in every metropolis and in about a third of the cities; over no
/// other building, street or wall; every rule of the fight floor kept (`arena::check`) and the designer's rules, on
/// each one placed and on bare grids of every size and shape a hand-drawn one may have (each 0 but the counts).
pub(crate) fn arenas(ctx: &mut Ctx, r: &mut Report) {
    r.counts(&["metropolises", "  with an arena", "cities", "  with an arena", "arenas with no stands", "over another building", "over a street", "over a wall", "fight rules broken", "designer's rules broken", "built otherwise from their design"]);
    r.counts(&["bare grids laid", "  with stands", "  refused (their plain floor)", "  rules broken"]);
    let (world, t0) = (&ctx.ex.world, &ctx.ex.t0);
    for li in 0..town::layout_count(t0) {
        if li >= t0.settlements.len() || t0.settlements[li].tier < Tier::City {
            continue;
        }
        let l = town::layout(world, t0, li);
        let tier = if l.tier == Tier::Metropolis { "metropolises" } else { "cities" };
        r.tally(tier, 1);
        for b in l.buildings.iter().filter(|b| b.func.is_some_and(|f| town::catalog::CATALOG[f as usize].key == "arena")) {
            let id = format!("b:{li}:{}", b.id);
            let tag = format!("seed {} {id} {:?} {:?} culture {}", world.file.seed, l.tier, b.ward, l.culture % 5);
            r.tally("  with an arena", 1);
            if l.buildings.iter().any(|o| o.id != b.id && dist(centroid(&o.poly), centroid(&b.poly)) < 400.0 && over(&o.poly, &b.poly)) {
                r.add("over another building", 0.0, tag.clone());
            }
            if l.roads.iter().any(|(pts, _, w)| pts.windows(2).any(|s| off(&b.poly, s[0], s[1]) < 0.5 * w - 1.0)) {
                r.add("over a street", 0.0, tag.clone());
            }
            if l.walls.iter().any(|w| w.windows(2).any(|s| off(&b.poly, s[0], s[1]) < 4.0)) {
                r.add("over a wall", 0.0, tag.clone());
            }
            let it = interior::generate_id(world, t0, &id).expect("enterable");
            let g = &it.levels[it.entry_level];
            if !g.rooms.iter().any(|x| x.kind == "stands") {
                r.add("arenas with no stands", 0.0, tag.clone());
            }
            eprintln!("{tag}: {}x{} squares, sand {}, {:?}", it.nx, it.ny, g.rooms.iter().filter(|x| x.kind == "arena floor").map(|x| x.squares).sum::<usize>(), b.name);
            for f in arena::check(&it) {
                r.add("fight rules broken", 0.0, format!("{tag}: {f}"));
            }
            let (d, _) = interior::design::design_of(world, t0, &id, false).unwrap();
            let (built, problems) = interior::design::problems(world, t0, &id, &d).unwrap();
            if !problems.is_empty() {
                r.add("designer's rules broken", 0.0, format!("{tag}: {problems:?}"));
            }
            if serde_json::to_string(&built).unwrap() != serde_json::to_string(&interior::generated_id(world, t0, &id).unwrap()).unwrap() {
                r.add("built otherwise from their design", 0.0, tag);
            }
        }
    }
    // Bare grids: rectangles, eight-sided and oval, fronts either way; other ones for each seed.
    for nx in 8..=34usize {
        for ny in 8..=nx.min(28) {
            for shape in 0..3usize {
                let inside: Vec<bool> = (0..nx * ny)
                    .map(|k| {
                        let (x, y) = (((k % nx) as f64 + 0.5) / nx as f64 * 2.0 - 1.0, ((k / nx) as f64 + 0.5) / ny as f64 * 2.0 - 1.0);
                        match shape {
                            0 => true,
                            1 => x.abs() + y.abs() < 1.6,
                            _ => x.abs().powi(3) + y.abs().powi(3) < 1.0,
                        }
                    })
                    .collect();
                let front = (nx + ny + shape + world.file.seed as usize) % 4;
                let tag = format!("seed {} {nx}x{ny} shape {shape} front {front}", world.file.seed);
                r.tally("bare grids laid", 1);
                let Some(lv) = arena::trial(&inside, nx, ny, front, world.file.seed as u64 * 1_000_003 + (nx * 64 + ny * 4 + shape) as u64) else {
                    r.tally("  refused (their plain floor)", 1);
                    continue;
                };
                if lv.rooms.iter().any(|x| x.kind == "stands") {
                    r.tally("  with stands", 1);
                }
                if std::env::var("ARENA_DRAW").is_ok_and(|v| v == format!("{nx}x{ny}x{shape}")) {
                    draw(&lv, nx, ny);
                }
                for f in arena::faults(&lv, nx, ny) {
                    if std::env::var("ARENA_ALL").is_ok() {
                        eprintln!("bad {tag}: {f}");
                    }
                    r.add("  rules broken", 0.0, format!("{tag}: {f}"));
                }
            }
        }
    }
}

/// How far segment (a, e) keeps off a convex outline (0 where they meet).
fn off(poly: &[P], a: P, e: P) -> f64 {
    if contains(poly, a) || contains(poly, e) {
        return 0.0;
    }
    (0..poly.len()).map(|k| worldgen::core::geom::seg_seg_dist(poly[k], poly[(k + 1) % poly.len()], a, e)).fold(f64::MAX, f64::min)
}

/// Whether two outlines overlap: a corner of one more than a foot inside the other.
fn over(p: &[P], q: &[P]) -> bool {
    let deep = |p: &[P], q: &[P]| p.iter().any(|&a| contains(q, a) && (0..q.len()).all(|k| seg_dist(a, q[k], q[(k + 1) % q.len()]) > 1.0));
    deep(p, q) || deep(q, p)
}

/// A level as text (`ARENA_DRAW=<nx>x<ny>x<shape>`).
fn draw(lv: &interior::Level, nx: usize, ny: usize) {
    let mut g: Vec<char> = lv.cells.iter().map(|&c| if c < 0 { ' ' } else { match lv.rooms[c as usize].kind { "arena floor" => '.', "stands" => ':', _ => '_' } }).collect();
    for f in lv.furniture.iter() {
        let c = match f.kind {
            "platform" => '=', "steps" => '/', "pit" | "spiked_pit" => 'O', "flooded_pit" => 'o', "sand_hatch" => 'T', "water_shallow" => '~', "water_deep" => '%', "pillar" | "post" | "boulder" => 'I',
            "wall_stub" => 'W', "rubble" | "collapsed_wall" | "bone_mound" => 'r', "fallen_column" => 'c', "barricade" | "crate" => 'b', "cage" => '#', "brazier" => '*', "bench" => '-', _ => '?',
        };
        for y in f.y..f.y + f.h {
            for x in f.x..f.x + f.w {
                g[y as usize * nx + x as usize] = c;
            }
        }
    }
    for j in 0..ny {
        eprintln!("  {}", g[j * nx..(j + 1) * nx].iter().map(|c| format!("{c} ")).collect::<String>());
    }
    eprintln!();
}
