//! Dev tool: the planned dungeons under great castles and capitals' (`under::planned`): for each its levels' rooms,
//! locks, ways round, secret doors, vault, and what is amiss (a promise not kept, a key out of order).
//! `cargo run --release -p worldgen --example dungeoncheck -- [seed...]`; PLAN=1 prints their ids for `under`.
use worldgen::under::{self, BOSS, design};
use worldgen::{World, WorldFile, interior, town};

fn main() {
    let seeds: Vec<u32> = std::env::args().skip(1).filter_map(|s| s.parse().ok()).collect();
    for seed in if seeds.is_empty() { vec![1] } else { seeds } {
        let world = World::new(WorldFile { seed, ..Default::default() }).unwrap();
        let t0 = worldgen::t0::T0::generate(&world);
        let (mut n, mut amiss) = (0, 0);
        for li in 0..town::layout_count(&t0) {
            // (Only where one can be: a capital, a great castle.)
            let may = match t0.settlements.get(li) {
                Some(s) => s.capital,
                None => worldgen::lod::crags::of_poi(&world, &t0, li - t0.settlements.len()).is_some_and(|c| c.great),
            };
            if !may {
                continue;
            }
            let l = town::layout(&world, &t0, li);
            let kept = l.buildings.iter().find_map(|b| Some((format!("k:{li}:{}", b.id), under::planned(&world, &t0, &l, b)?.theme.key)));
            let Some((id, plan)) = kept.or_else(|| Some((format!("u:{li}:0"), under::landmark(&world, &t0, &l, 0).filter(|_| !l.entrances.is_empty())?.key))) else {
                let c = t0.settlements.len();
                let kind = (li >= c).then(|| worldgen::lod::crags::of_poi(&world, &t0, li - c).map(|c| c.kind)).flatten();
                let keeps: Vec<String> = l.buildings.iter().filter(|b| b.func.is_some()).filter(|b| b.floors >= 4).map(|b| format!("{} {:.0} sq", b.label(), town::geom::area(&b.poly).abs() / 25.0)).collect();
                println!("seed {seed} layout {li}: {kind:?}, no keep with a planned dungeon ({}); ways down {:?}", keeps.join(", "), l.entrances.iter().map(|e| e.kind).collect::<Vec<_>>());
                continue;
            };
            n += 1;
            let t = std::time::Instant::now();
            let it = interior::generate_id(&world, &t0, &id).unwrap();
            let ms = t.elapsed().as_secs_f64() * 1e3;
            let mut bad: Vec<String> = design::key_order(&it).into_iter().map(|p| p.text).collect();
            let mut line = Vec::new();
            for (li2, lv) in it.levels.iter().enumerate().rev() {
                let has = |k: &str| lv.rooms.iter().any(|r| r.kind == k && r.squares > 0);
                let rooms = lv.rooms.iter().filter(|r| r.squares > 0).count();
                let locks = lv.doors.iter().filter(|d| d.lock != 0).count();
                let secret = lv.doors.iter().filter(|d| d.kind == "secret").count();
                // (Doors past a tree's: each one more is a way round.)
                let loops = (lv.doors.len() + 1).saturating_sub(regions(lv, it.nx));
                let want = if li2 == 1 { 2 } else { 1 };
                if locks < want {
                    bad.push(format!("level {li2}: {locks} locks of {want}"));
                }
                if loops == 0 {
                    bad.push(format!("level {li2}: no way round"));
                }
                if !has("secret vault") && !has("treasury") && !has("specimen vault") {
                    bad.push(format!("level {li2}: no vault"));
                }
                if li2 == 0 && (!has(BOSS) || !has("hidden stair")) {
                    bad.push("no climax or hidden stair".into());
                }
                if li2 == 0 && !lv.links.iter().any(|k| k.far.is_some()) {
                    bad.push("the hidden stair leads nowhere".into());
                }
                line.push(format!("{rooms} rooms {locks} locks {loops} round {secret} secret"));
            }
            // The hidden stair's head on the keep's upper floors: clear of its round walls.
            if let Some(b) = id.strip_prefix("k:").and_then(|r| interior::generate_id(&world, &t0, &format!("b:{r}"))) {
                let head = b.levels.iter().rev().find_map(|lv| lv.links.iter().find(|k| k.far.is_some()).map(|k| (lv.rooms[lv.cells[k.y as usize * b.nx + k.x as usize] as usize].kind, [k.x as f64 + 0.5, k.y as f64 + 0.5])));
                let at = |v: &[f32; 2]| [v[0] as f64, v[1] as f64];
                match head {
                    Some((room, p)) => {
                        let d = b.outlines.iter().flat_map(|o| (0..o.len()).map(|k| town::geom::seg_dist(p, at(&o[k]), at(&o[(k + 1) % o.len()])))).fold(f64::MAX, f64::min);
                        line.push(format!("up to the {room}"));
                        if d < 0.45 {
                            bad.push(format!("the stair's head {d:.2} squares from a wall"));
                        }
                    }
                    None => bad.push("no head to the hidden stair".into()),
                }
            }
            amiss += !bad.is_empty() as usize;
            println!("{id} {:14} {:22} {}x{} {ms:4.0} ms | {}{}", plan, l.buildings[0].name.clone().unwrap_or_default(), it.nx, it.ny, line.join(" | "), if bad.is_empty() { String::new() } else { format!("  !! {}", bad.join("; ")) });
        }
        println!("seed {seed}: {n} planned, {amiss} amiss");
    }
}

/// The level's stretches of floor of one room (a passage's corridors that don't meet are one each).
fn regions(lv: &interior::Level, nx: usize) -> usize {
    let mut seen = vec![false; lv.cells.len()];
    let mut n = 0;
    for s in 0..lv.cells.len() {
        if seen[s] || lv.cells[s] < 0 {
            continue;
        }
        n += 1;
        seen[s] = true;
        let mut stack = vec![s];
        while let Some(k) = stack.pop() {
            // (A site's edge is rock: no square of floor lies on it.)
            for q in [k - 1, k + 1, k - nx, k + nx] {
                if !seen[q] && lv.cells[q] == lv.cells[k] {
                    seen[q] = true;
                    stack.push(q);
                }
            }
        }
    }
    n
}
