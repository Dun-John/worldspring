//! Dev tool: the farmland past the settlements' own (`town::country`) and what they take of it: fields by how the
//! country is farmed, how far they run, their cost, and what is amiss (two fields over each other, a field on a road,
//! a river or a building).
//! `cargo run --profile fast -p worldgen --example fieldcheck -- [seed...]`; TOWNS=n settlements a seed (12).
use worldgen::town::{self, country, fields::{FieldBound, FieldUse}, geom::*};
use worldgen::{World, WorldFile};

fn main() {
    let seeds: Vec<u32> = std::env::args().skip(1).filter_map(|s| s.parse().ok()).collect();
    let many: usize = std::env::var("TOWNS").ok().and_then(|v| v.parse().ok()).unwrap_or(12);
    for seed in if seeds.is_empty() { vec![3] } else { seeds } {
        let world = World::new(WorldFile { seed, ..Default::default() }).unwrap();
        let t0 = worldgen::t0::T0::generate(&world);
        let n = t0.settlements.len();
        // (Largest first, then spread through the list.)
        let pick: Vec<usize> = (0..many.min(n)).map(|k| if k < 3 { k } else { k * (n - 1) / (many - 1).max(1) }).collect();
        // (Of the country's fields, then of those a settlement laid by itself or took.)
        let mut print = 0u64;
        let (mut track_ft, mut yards, mut crossed, mut spots) = ([0.0; 2], [0; 2], [0; 2], Vec::<(usize, P, P)>::new());
        let (mut over, mut road, mut wet, mut built) = ([0; 2], [0; 2], [0; 2], [0; 2]);
        for i in pick {
            let s = &t0.settlements[i];
            let r = worldgen::t0::radii::reach(s);
            // (Cold: the ground its slopes are read from made too.)
            let t = std::time::Instant::now();
            country::near(&world, &t0, [s.x - 200.0, s.y - 200.0, s.x + 200.0, s.y + 200.0]);
            let cold = t.elapsed().as_secs_f64() * 1e3;
            let l = town::layout(&world, &t0, i);
            let t = std::time::Instant::now();
            let far = 2.4 * r + 1000.0;
            let c = country::near(&world, &t0, [s.x - far, s.y - far, s.x + far, s.y + far]);
            let ms = t.elapsed().as_secs_f64() * 1e3;
            let out: Vec<_> = c.iter().flat_map(|l| l.fields.iter().zip(&l.field_info)).filter(|f| dist(centroid(f.0), [s.x, s.y]) < far).collect();
            let mut all: Vec<(&Vec<P>, [f64; 4], usize)> = out.iter().map(|f| (f.0, 0)).chain(l.fields.iter().map(|f| (f, 1))).map(|(f, w)| (f, bbox(f), w)).collect();
            all.sort_by(|a, b| a.1[0].total_cmp(&b.1[0]));
            let mut bad = Vec::new();
            for (k, (f, fb, w)) in all.iter().enumerate() {
                // (Points 3 ft and more inside: neighbours share their sides, a strip's end a little rounded off.)
                let inside = |f: &[P], p: P| contains(f, p) && outline_dist(f, p) > 3.0;
                let step = 8.0;
                let spots: Vec<P> = if all[k + 1..].iter().take_while(|g| g.1[0] < fb[2]).any(|g| boxes_meet(*fb, g.1)) { (0..=((fb[3] - fb[1]) / step) as usize).flat_map(|j| (0..=((fb[2] - fb[0]) / step) as usize).map(move |i| [fb[0] + i as f64 * step, fb[1] + j as f64 * step])).filter(|&p| inside(f, p)).collect() } else { Vec::new() };
                for (g, gb, gw) in all[k + 1..].iter().take_while(|g| g.1[0] < fb[2]) {
                    if boxes_meet(*fb, *gb) && spots.iter().any(|&p| inside(g, p)) {
                        over[*w.min(gw)] += 1;
                        bad.push(centroid(f));
                        if std::env::var("LIST").is_ok() { println!("  over: {w}{gw} {:.0?} {:.0?}", f, g); }
                    }
                }
                if l.buildings.iter().any(|b| b.func.is_none_or(|_| !town::rural::windmill(b)) && b.ward != town::catalog::Ward::Farm && contains(f, centroid(&b.poly))) {
                    built[*w] += 1;
                }
                for (ri, k) in t0.roads.segments_near(*fb, 0.0) {
                    let rc = &t0.roads.roads[ri as usize];
                    let m = ((rc.s[k as usize + 1] - rc.s[k as usize]) / 30.0).ceil().clamp(1.0, 200.0) as usize;
                    if (0..=m).any(|j| contains(f, rc.eval(k as usize, j as f64 / m as f64, 5.0, t0.cell_ft).p)) {
                        road[*w] += 1;
                        if std::env::var("LIST").is_ok() { println!("  road: {w} {:.0?} of {i}", centroid(f)); }
                    }
                }
                for (ri, k) in t0.rivers.segments_near(fb[0], fb[1], fb[2], fb[3], 0.0) {
                    let rc = &t0.rivers.rivers[ri as usize];
                    if (0..=150).any(|j| contains(f, rc.eval(k as usize, j as f64 / 150.0, 5.0, t0.cell_ft).p)) {
                        wet[*w] += 1;
                    }
                }
            }
            // (0.68: farm tracks and farmyards: how much of them, a track in a field or on a building.)
            for (w, l) in c.iter().map(|l| (0, &**l)).chain([(1, &*l)]) {
                track_ft[w] += l.tracks.iter().map(|t| path_len(t, false)).sum::<f64>();
                yards[w] += l.farmyards.len();
                for p in l.tracks.iter().flatten().chain(l.farmyards.iter().flat_map(|y| [&y.gate, &y.way])) {
                    print = worldgen::core::rng::hash3(print, p[0].to_bits() as i64, p[1].to_bits() as i64, 0);
                }
                for p in l.tracks.iter().flat_map(|t| t.windows(2)).map(|s| lerp(s[0], s[1], 0.5)) {
                    if all.iter().any(|(f, b, _)| boxes_meet(*b, [p[0], p[1], p[0], p[1]]) && contains(f, p) && outline_dist(f, p) > 3.0) {
                        crossed[w] += 1;
                        if std::env::var("LIST").is_ok() { println!("  track in a field: {w} {p:.0?}"); }
                    }
                }
                if let (Some(y), Some(b)) = (l.farmyards.first(), l.tracks.first()) {
                    spots.push((w, y.gate, b[0]));
                }
            }
            let share = |p: &dyn Fn(&worldgen::town::fields::FieldInfo) -> bool| 100 * out.iter().filter(|f| p(f.1)).count() / out.len().max(1);
            let acres = |a: f64| a / 43_560.0;
            println!(
                "seed {seed} #{i} {:?} at {:.0},{:.0} reach {r:.0} | own {} fields {:.0} ac | country {} {:.0} ac | hedged {}% walled {}% fenced {}% hurdled {}% strips {}% grazed {}% | {} runs to {:.1} x reach | cold {cold:.0} ms, all {ms:.0} ms {}",
                s.tier, s.x, s.y, l.fields.len(), acres(l.fields.iter().map(|f| area(f).abs()).sum()), out.len(), acres(out.iter().map(|f| area(f.0).abs()).sum()),
                share(&|i| i.bound == FieldBound::Hedge), share(&|i| i.bound == FieldBound::Wall), share(&|i| i.bound == FieldBound::Fence), share(&|i| i.bound == FieldBound::Wattle), share(&|i| i.strips), share(&|i| i.kind == FieldUse::Pasture),
                if out.is_empty() { "none" } else { "it" }, out.iter().map(|f| dist(centroid(f.0), [s.x, s.y])).fold(0.0, f64::max) / r,
                bad.first().map_or(String::new(), |p| format!("!! over each other at {:.0},{:.0}", p[0], p[1])),
            );
        }
        println!("seed {seed}: {over:?} over each other, {road:?} on a road, {wet:?} on a river, {built:?} on a building (country, settlements)");
        println!("  tracks {track_ft:.0?} ft, {crossed:?} pieces in a field, {yards:?} farmyards (print {print:016x}); some: {:.0?}", spots.iter().step_by(spots.len() / 8 + 1).collect::<Vec<_>>());
    }
}
