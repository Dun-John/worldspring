//! Dev tool: the planned ground (T0, hills, river valleys, bluffs) as a hillshaded picture with
//! rivers, water, roads and settlements' built-up circles.
//! `landshot <seed|world.json> <out.png> <x ft> <y ft> <miles across> [pixels]`, or `<x>` = `t<i>`
//! (settlement i, then the miles). Under 4 miles across: its fields and buildings too.
mod common;
use worldgen::town::{self, country, fields::{Crop, FieldBound, FieldUse}, geom::*};
use worldgen::{World, lod::bluffs::Over, t0::{T0, radii}};

fn main() {
    let a = common::args();
    let world = World::new(common::world_file(a.get(0).unwrap_or("1"))).unwrap();
    let out = a.get(1).expect("out.png").to_string();
    let t0 = T0::generate(&world);
    let mut shots: Vec<([f64; 2], f64, String)> = Vec::new();
    // (Several at once: `x,y,miles` or `t<i>,miles` each.)
    for (k, s) in (2..).map_while(|k| a.get(k)).enumerate() {
        let v: Vec<&str> = s.split(',').collect();
        let (c, mi) = match v[0].strip_prefix('t') {
            Some(i) => {
                let s = &t0.settlements[i.parse::<usize>().unwrap()];
                println!("t{i}: {:?} at {:.0},{:.0} pop {}", s.tier, s.x, s.y, s.population);
                ([s.x, s.y], v[1])
            }
            None => ([v[0].parse().unwrap(), v[1].parse().unwrap()], v[2]),
        };
        shots.push((c, mi.parse().unwrap(), out.replace(".png", &format!("{k}.png"))));
    }
    let lattice = world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1));
    for (c, mi, path) in shots {
        let n = 700usize;
        let s = mi * 5280.0 / n as f64;
        let o = [c[0] - 0.5 * n as f64 * s, c[1] - 0.5 * n as f64 * s];
        let rect = [o[0], o[1], o[0] + n as f64 * s, o[1] + n as f64 * s];
        let over = Over::rect(&world, &t0, rect);
        let ground = t0.ground_sampler(lattice);
        let z: Vec<f64> = (0..n * n).map(|k| { let (x, y) = (o[0] + (k % n) as f64 * s, o[1] + (k / n) as f64 * s); t0.rivers.valley(ground(x, y), x, y) + over.at(x, y) }).collect();
        let mut px = vec![0u8; n * n * 3];
        let (lo, hi) = z.iter().fold((f64::MAX, f64::MIN), |(a, b), &v| (a.min(v), b.max(v)));
        let mut grades = Vec::new();
        for j in 0..n {
            for i in 0..n {
                let k = j * n + i;
                let (x, y) = (o[0] + i as f64 * s, o[1] + j as f64 * s);
                let at = |i: usize, j: usize| z[j.min(n - 1) * n + i.min(n - 1)];
                let (gx, gy) = ((at(i + 1, j) - at(i.saturating_sub(1), j)) / (2.0 * s), (at(i, j + 1) - at(i, j.saturating_sub(1))) / (2.0 * s));
                let l = 1.0 / (1.0 + 9.0 * (gx * gx + gy * gy)).sqrt();
                let lit = ((-0.6 * 3.0 * -gx + -0.6 * 3.0 * -gy) * -1.0 * l + 0.55 * l).clamp(0.0, 1.2);
                let t = ((z[k] - lo) / (hi - lo).max(1.0)).clamp(0.0, 1.0);
                let wet = t0.sample_water(x, y) as f64 > z[k];
                let c = if wet { [120.0, 160.0, 180.0] } else { [(140.0 + 60.0 * t) * (0.35 + lit), (155.0 + 20.0 * t) * (0.35 + lit), (95.0 + 40.0 * t) * (0.35 + lit)] };
                if !wet { grades.push((gx * gx + gy * gy).sqrt()); }
                for q in 0..3 { px[3 * k + q] = c[q].clamp(0.0, 255.0) as u8; }
            }
        }
        if mi < 4.0 {
            let mut fill = |f: &[[f64; 2]], c: [f64; 3], edge: Option<f64>| {
                let b = bbox(f);
                let at = |v: f64, o: f64| (((v - o) / s).floor().max(0.0) as usize).min(n - 1);
                for j in at(b[1], o[1])..=at(b[3], o[1]) {
                    for i in at(b[0], o[0])..=at(b[2], o[0]) {
                        let p = [o[0] + (i as f64 + 0.5) * s, o[1] + (j as f64 + 0.5) * s];
                        if contains(f, p) {
                            let hedge = edge.is_some_and(|w| outline_dist(f, p) < w.max(0.6 * s));
                            for q in 0..3 {
                                let k = 3 * (j * n + i) + q;
                                let lit = 0.45 + 0.55 * px[k] as f64 / 190.0;
                                px[k] = (c[q] * lit * if hedge { 0.5 } else { 1.0 }).clamp(0.0, 255.0) as u8;
                            }
                        }
                    }
                }
            };
            let near: Vec<_> = (0..town::layout_count(&t0)).filter(|&i| { let c = if i < t0.settlements.len() { [t0.settlements[i].x, t0.settlements[i].y] } else { let p = &t0.pois[i - t0.settlements.len()]; [p.x, p.y] }; box_gap([c[0], c[1], c[0], c[1]], rect) < 6_000.0 }).map(|i| town::layout(&world, &t0, i)).collect();
            let mut count = 0;
            for l in near.iter().map(|l| &**l).chain(country::near(&world, &t0, rect).iter().map(|l| &**l)) {
                for (f, i) in l.fields.iter().zip(&l.field_info) {
                    count += 1;
                    let c = match (i.kind, i.crop) {
                        (FieldUse::Pasture, _) => [128.0, 158.0, 84.0],
                        (FieldUse::Orchard, _) => [100.0, 140.0, 70.0],
                        (FieldUse::Fallow, _) => [160.0, 135.0, 95.0],
                        (_, Crop::Wheat) => [208.0, 180.0, 96.0],
                        (_, Crop::Barley) => [205.0, 195.0, 135.0],
                        (_, Crop::Ploughed) => [150.0, 115.0, 80.0],
                        (_, Crop::Flax) => [135.0, 160.0, 130.0],
                        _ => [135.0, 170.0, 90.0],
                    };
                    fill(f, c, (i.bound != FieldBound::None).then_some(4.0));
                }
            }
            for b in near.iter().flat_map(|l| &l.buildings) {
                fill(&b.poly, [120.0, 85.0, 75.0], None);
            }
            println!("{count} fields");
        }
        let mut dot = |p: [f64; 2], r: f64, c: [u8; 3]| {
            let (cx, cy) = ((p[0] - o[0]) / s, (p[1] - o[1]) / s);
            for j in (cy - r).ceil() as i64..=(cy + r) as i64 { for i in (cx - r).ceil() as i64..=(cx + r) as i64 {
                if i >= 0 && j >= 0 && (i as usize) < n && (j as usize) < n { let k = 3 * (j as usize * n + i as usize); px[k..k + 3].copy_from_slice(&c); }
            } }
        };
        for (ri, k) in t0.rivers.segments_near(rect[0], rect[1], rect[2], rect[3], 0.0) {
            for t in 0..=300 { let c = t0.rivers.rivers[ri as usize].eval(k as usize, t as f64 / 300.0, s.max(5.0), t0.cell_ft); dot(c.p, (0.5 * c.w / s).max(0.8), [60, 100, 140]); }
        }
        for r in &t0.roads.roads {
            for q in r.pts.windows(2) {
                let d = ((q[1][0] - q[0][0]).powi(2) + (q[1][1] - q[0][1]).powi(2)).sqrt();
                if d > 0.0 && q[0][0] > rect[0] - d && q[0][0] < rect[2] + d && q[0][1] > rect[1] - d && q[0][1] < rect[3] + d {
                    let m = (d / s).ceil() as usize + 1;
                    for t in 0..=m { let t = t as f64 / m as f64; dot([q[0][0] + (q[1][0] - q[0][0]) * t, q[0][1] + (q[1][1] - q[0][1]) * t], if r.class as u8 == 2 { 0.6 } else { 1.2 }, [110, 50, 25]); }
                }
            }
        }
        for t in &t0.settlements {
            let r = radii::urban_radius(t.tier, t.population);
            for q in 0..720 { let a = q as f64 / 720.0 * std::f64::consts::TAU; dot([t.x + r * a.cos(), t.y + r * a.sin()], 0.7, [150, 30, 90]); }
        }
        grades.sort_by(f64::total_cmp);
        let g = |f: f64| grades.get((f * grades.len().max(1) as f64) as usize).copied().unwrap_or(0.0);
        println!("{path}: {lo:.0}..{hi:.0} ft, grade median {:.3} p90 {:.3} p99 {:.3}", g(0.5), g(0.9), g(0.99));
        let mut enc = png::Encoder::new(std::io::BufWriter::new(std::fs::File::create(&path).unwrap()), n as u32, n as u32);
        enc.set_color(png::ColorType::Rgb);
        enc.set_depth(png::BitDepth::Eight);
        enc.write_header().unwrap().write_image_data(&px).unwrap();
    }
}
