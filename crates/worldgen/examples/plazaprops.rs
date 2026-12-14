//! Props on every town's main square (its market or civic square), from the battlemap chunks
//! round it: per square its tier, kind, open area (sq ft) and how many props stand in it, and per
//! tier the most and the mean. `cargo run --release -p worldgen --example plazaprops -- [seed...]`
mod common;

use std::collections::{BTreeMap, HashMap};
use worldgen::battlemap::SQUARE_FT;
use worldgen::core::tile::TileKey;
use worldgen::pipeline::Executor;
use worldgen::town::{self, geom::{area, contains}};

fn main() {
    let args = common::args();
    let seeds: Vec<String> = if args.pos.is_empty() { (1..=6).map(|s| s.to_string()).collect() } else { args.pos.clone() };
    let mut tiers: BTreeMap<String, (usize, usize, f64)> = BTreeMap::new();
    for arg in &seeds {
        let mut ex = Executor::new(common::world(arg));
        let size = ex.world.geom.tile_size_ft(ex.world.geom.max_level);
        let mut chunks = HashMap::new();
        for li in 0..town::layout_count(&ex.t0) {
            let l = town::layout(&ex.world, &ex.t0, li);
            if l.tier < worldgen::t0::settle::Tier::Town || l.site {
                continue;
            }
            for pl in l.plazas.iter().filter(|p| p.kind.is_market() || p.kind == town::PlazaKind::Civic) {
                let b = pl.pts.iter().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |a, p| [a[0].min(p[0]), a[1].min(p[1]), a[2].max(p[0]), a[3].max(p[1])]);
                let k = |v: f64| (v / size).floor().max(0.0) as u32;
                let mut kinds: BTreeMap<String, usize> = BTreeMap::new();
                // (Once each: a prop near a chunk's edge may come in both chunks.)
                let mut seen = std::collections::HashSet::new();
                for ky in k(b[1])..=k(b[3]) {
                    for kx in k(b[0])..=k(b[2]) {
                        let c = chunks.entry((kx, ky)).or_insert_with(|| ex.battlemap(TileKey::surface(ex.world.geom.max_level, kx, ky)));
                        for o in &c.objects {
                            let p = [kx as f64 * size + o.x as f64 * SQUARE_FT, ky as f64 * size + o.y as f64 * SQUARE_FT];
                            if contains(&pl.pts, p) && seen.insert((o.kind as u16, (p[0] * 4.0).round() as i64, (p[1] * 4.0).round() as i64)) {
                                *kinds.entry(c.name(o).to_string()).or_default() += 1;
                            }
                        }
                    }
                }
                let n: usize = kinds.values().sum();
                let a = area(&pl.pts).abs();
                let m = town::geom::centroid(&pl.pts);
                println!("seed {arg} L{li} {:?} {:?} at ({:.0}, {:.0}) area {a:.0} props {n}  {kinds:?}", l.tier, pl.kind, m[0], m[1]);
                let t = tiers.entry(format!("{:?}", l.tier)).or_default();
                t.0 += 1;
                t.1 = t.1.max(n);
                t.2 += n as f64;
            }
        }
    }
    for (t, (k, max, sum)) in &tiers {
        println!("{t}: {k} squares, most props {max}, mean {:.1}", sum / *k as f64);
    }
}
