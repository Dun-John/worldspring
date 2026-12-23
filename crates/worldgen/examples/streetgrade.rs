//! How the streets of the towns lie on their ground: `streetgrade <seed>...`. Per town, over its
//! streets (class 3 and up) in 20-ft steps: the grade along them against the ground's own slope there,
//! by length, and how many flights of steps it has.
use worldgen::{World, WorldFile, t0::{T0, settle::Tier}, town};

fn main() {
    for a in std::env::args().skip(1) {
        let world = World::new(WorldFile { seed: a.parse().expect("a seed"), ..Default::default() }).unwrap();
        let t0 = T0::generate(&world);
        let lattice = world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1));
        let h = |x: f64, y: f64| t0.ground_at(x, y, lattice);
        for (i, s) in t0.settlements.iter().enumerate().filter(|(_, s)| s.tier >= Tier::Town) {
            let l = town::layout(&world, &t0, i);
            let (mut along, mut land) = (vec![], vec![]);
            for (pts, _, _) in l.roads.iter().filter(|r| r.1 >= 3) {
                for w in pts.windows(2) {
                    let d = [w[1][0] - w[0][0], w[1][1] - w[0][1]];
                    let len = (d[0] * d[0] + d[1] * d[1]).sqrt();
                    let n = (len / 20.0) as usize;
                    for k in 0..n {
                        let at = |t: f64| [w[0][0] + d[0] * t / len, w[0][1] + d[1] * t / len];
                        let (p, q) = (at(k as f64 * 20.0), at(k as f64 * 20.0 + 20.0));
                        along.push((h(q[0], q[1]) - h(p[0], p[1])).abs() / 20.0);
                        land.push((h(p[0] + 10.0, p[1]) - h(p[0] - 10.0, p[1])).hypot(h(p[0], p[1] + 10.0) - h(p[0], p[1] - 10.0)) / 20.0);
                    }
                }
            }
            // (Of its streets on ground over 0.08: those within 20 degrees of the contour, and those
            // within 20 of straight up it; 22% each by chance.)
            let steep: Vec<f64> = along.iter().zip(&land).filter(|(_, g)| **g > 0.08).map(|(a, g)| (a / g).min(1.0)).collect();
            let share = |f: &dyn Fn(f64) -> bool| 100.0 * steep.iter().filter(|x| f(**x)).count() as f64 / steep.len().max(1) as f64;
            let (level, up) = (share(&|x| x < 0.342), share(&|x| x > 0.94));
            along.sort_by(f64::total_cmp);
            land.sort_by(f64::total_cmp);
            if along.is_empty() {
                continue;
            }
            let at = |v: &[f64], f: f64| v[((v.len() - 1) as f64 * f) as usize];
            let mean = |v: &[f64]| v.iter().sum::<f64>() / v.len() as f64;
            println!(
                "seed {a} #{i} {:?}: ground {:.3} (p90 {:.3}), streets {:.3} (p90 {:.3}), ratio {:.2}, steep: level {level:.0}% up {up:.0}%, flights {}, buildings {}",
                s.tier, mean(&land), at(&land, 0.9), mean(&along), at(&along, 0.9), mean(&along) / mean(&land).max(1e-6),
                l.stairs.iter().map(|x| x.flight).max().map_or(0, |m| m + 1), l.buildings.len()
            );
        }
    }
}
