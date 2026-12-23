//! Dev tool: where world generation's time goes. `gentime <seed> [towns]`: T0 by its progress stages (ms), then the
//! first layout of the first `towns` settlements (default 12) and of every site.
use std::time::Instant;
use worldgen::{World, WorldFile, town};
fn main() {
    let a: Vec<u32> = std::env::args().skip(1).filter_map(|s| s.parse().ok()).collect();
    let w = World::new(WorldFile { seed: a[0], ..Default::default() }).unwrap();
    let (t, mut last, mut name) = (Instant::now(), Instant::now(), String::from("start"));
    let mut out: Vec<(String, f64)> = Vec::new();
    let t0 = worldgen::t0::T0::generate_with_progress(&w, &mut |s, _| {
        if s != name {
            out.push((name.clone(), last.elapsed().as_secs_f64() * 1e3));
            (name, last) = (s.to_string(), Instant::now());
        }
    });
    out.push((name.clone(), last.elapsed().as_secs_f64() * 1e3));
    println!("seed {} T0 {:.0} ms | {}", a[0], t.elapsed().as_secs_f64() * 1e3, out.iter().map(|(n, m)| format!("{n} {m:.0}")).collect::<Vec<_>>().join(" | "));
    let n = t0.settlements.len();
    let k = a.get(1).copied().unwrap_or(12) as usize;
    let mut ms: Vec<(f64, String)> = Vec::new();
    for i in (0..n.min(k)).chain((k..n).step_by(12)) {
        let s = Instant::now();
        let l = town::layout(&w, &t0, i);
        ms.push((s.elapsed().as_secs_f64() * 1e3, format!("{:?}#{i} b{}", t0.settlements[i].tier, l.buildings.len())));
    }
    let tot: f64 = ms.iter().map(|m| m.0).sum();
    ms.sort_by(|a, b| b.0.total_cmp(&a.0));
    println!("  {} towns laid {tot:.0} ms, slowest {}", ms.len(), ms.iter().take(8).map(|m| format!("{} {:.0}", m.1, m.0)).collect::<Vec<_>>().join(", "));
}
