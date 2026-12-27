use crate::prelude::*;
use worldgen::t0::settle::Tier;

/// (Roadmap 7, 189) How a town's patches' sides (its streets' lines, inside radius `r` but
/// beyond a sixth of it) run round its middle `c`: the share of their length within 15 deg of
/// the way round (on a ring) and within 15 deg of the way out (a spoke).
fn round_and_out(l: &Layout, c: P, r: f64) -> (f64, f64) {
    let (mut ring, mut spoke, mut total) = (0.0, 0.0, 0.0);
    for (a, b) in l.districts.iter().filter(|p| p.len() >= 3).flat_map(|p| (0..p.len()).map(move |k| (p[k], p[(k + 1) % p.len()]))) {
        let (m, d) = (lerp(a, b, 0.5), dist(a, b));
        let out = sub(m, c);
        if d < 5.0 || len(out) > r || len(out) < r / 6.0 {
            continue;
        }
        let t = (dot(sub(b, a), out) / (d * len(out))).abs().min(1.0);
        let off_out = libm::acos(t).to_degrees();
        total += d;
        if off_out <= 15.0 {
            spoke += d;
        } else if off_out >= 75.0 {
            ring += d;
        }
    }
    if total > 0.0 { (ring / total, spoke / total) } else { (0.0, 0.0) }
}

/// (189) How much of a straight high street town `l` (urban radius `r`) has: the most main-street
/// length on one line (within 10 deg of one of 36 headings, within 60 ft across), over its width
/// (2 `r`).
fn straight(l: &Layout, r: f64) -> f64 {
    let segs: Vec<(P, P)> = l.roads.iter().filter(|x| x.1 == 4).flat_map(|x| x.0.windows(2).map(|w| (sub(w[0], l.center), sub(w[1], l.center))).collect::<Vec<_>>()).collect();
    let mut best = 0.0f64;
    for k in 0..36 {
        let a = k as f64 * std::f64::consts::PI / 36.0;
        let u = [libm::cos(a), libm::sin(a)];
        let along: Vec<&(P, P)> = segs.iter().filter(|(p, q)| dist(*p, *q) > 1.0 && (dot(sub(*q, *p), u) / dist(*p, *q)).abs() > libm::cos(10f64.to_radians())).collect();
        // (Lines: each aligned piece's offset across; the best 60 ft band's length.)
        for (p, q) in &along {
            let off = cross(u, lerp(*p, *q, 0.5));
            let t: f64 = along.iter().filter(|(a, b)| (cross(u, lerp(*a, *b, 0.5)) - off).abs() < 60.0).map(|(a, b)| dist(*a, *b)).sum();
            best = best.max(t);
        }
    }
    best / (2.0 * r)
}

/// (189) Per town and city (as generated, not by hand): the street pattern it is laid out on
/// (`Layout::pattern`; every town's set with `TC_PATTERN`), how its streets run round its middle
/// (`round_and_out`), and its buildings' wedges (`wedges::wedge_of`, `eye_corner`) and overlaps,
/// by pattern.
pub(crate) fn patterns(world: &World, t0: &T0, label: &str, r: &mut Report) {
    use town::clip::{self, Shape};
    for li in (0..t0.settlements.len()).filter(|&li| t0.settlements[li].tier >= Tier::Town && town::hand::size(world, li).is_none()) {
        let s = &t0.settlements[li];
        let l = town::layout(world, t0, li);
        let p = town::pattern::Pattern::from_code(l.pattern).name();
        let ur = worldgen::t0::radii::urban_radius(s.tier, s.population);
        let (ring, spoke) = round_and_out(&l, l.center, ur);
        crate::planning::svg_dump(label, li, &l, [world.geom.map_w_ft, world.geom.map_h_ft], t0);
        let (mut sharp, mut eye, mut over, mut n) = (0, 0, 0, 0);
        let bs: Vec<&town::Building> = l.buildings.iter().filter(|b| b.parts.is_empty() && b.deck.is_none() && b.keep.is_none()).collect();
        let boxes: Vec<[f64; 4]> = bs.iter().map(|b| bbox(&b.poly)).collect();
        for (i, b) in bs.iter().enumerate() {
            n += 1;
            if crate::wedges::wedge_of(&b.poly).0 < 60.0 {
                sharp += 1;
            }
            if crate::wedges::eye_corner(&b.poly) < 70.0 {
                eye += 1;
            }
            for j in i + 1..bs.len() {
                let (a, c) = (boxes[i], boxes[j]);
                if a[0] > c[2] || c[0] > a[2] || a[1] > c[3] || c[1] > a[3] {
                    continue;
                }
                let x = clip::area(&clip::intersection(&[Shape::ring(b.poly.clone())], &[Shape::ring(bs[j].poly.clone())]));
                if x > 1.0 {
                    over += 1;
                    r.add(&format!("buildings overlapping ({p})"), x, format!("{label} L{li} b{} {:?}/{:?} b{} {:?}/{:?}: {x:.0} ft2 at {:.0},{:.0}", b.id, b.func, b.ward, bs[j].id, bs[j].func, bs[j].ward, centroid(&b.poly)[0] - l.center[0], centroid(&b.poly)[1] - l.center[1]));
                }
            }
        }
        let hs = straight(&l, ur);
        let wide: f64 = l.roads.iter().filter(|x| x.1 == 4 && x.2 > 20.0).map(|x| x.0.windows(2).map(|w| dist(w[0], w[1])).sum::<f64>()).sum();
        r.value(&format!("high street % ({p})"), 100.0 * hs, format!("{label} L{li}"));
        say!("    {label} L{li} {} {p} (planning {}): round {:.0}%, out {:.0}%, high street {:.0}% ({wide:.0} ft wide); {n} buildings (r {ur:.0} ft), {sharp} corner < 60, {eye} eye < 70, {over} overlapping; fx {:.4} fy {:.4}", s.tier.name(), l.planning, 100.0 * ring, 100.0 * spoke, 100.0 * hs, l.center[0] / world.geom.map_w_ft, l.center[1] / world.geom.map_h_ft);
        r.tally(&format!("towns {p}"), 1);
        r.value(&format!("round % ({p})"), 100.0 * ring, format!("{label} L{li}"));
        r.value(&format!("out % ({p})"), 100.0 * spoke, format!("{label} L{li}"));
        r.tally(&format!("buildings ({p})"), n);
        r.tally(&format!("corner < 60 ({p})"), sharp);
        r.tally(&format!("eye corner < 70 ({p})"), eye);
    }
}

/// (0.68 cities) What each city is known for (`lod::signature`): how many of each, how near two alike stand, and any
/// city with none.
pub(crate) fn signatures(world: &World, t0: &T0, label: &str, r: &mut Report) {
    use worldgen::lod::signature;
    let all = signature::all(world, t0);
    for (k, sig) in all.iter().enumerate() {
        let s = &t0.settlements[k];
        let Some(sig) = sig else {
            if s.tier >= Tier::City {
                r.tally("CITY WITH NO SIGNATURE", 1);
            }
            continue;
        };
        let land = signature::land(world, t0, k);
        say!("    {label} L{k} {:?} {} pop {}: river {:.0} at {:.1} r, span {:.0}, over {:.0}, cliff {}, {:?}", s.tier, sig.name(), s.population, land.river, land.river_off, land.span, land.over, land.cliff, s.reason);
        r.tally(&format!("{} {}", if s.tier >= Tier::City { "city" } else { "town" }, sig.name()), 1);
        if *sig == signature::Signature::Ruins {
            let l = worldgen::town::layout(world, t0, k);
            let fallen: Vec<[f64; 2]> = l.buildings.iter().filter(|b| b.structure == worldgen::town::Structure::Ruin).map(|b| worldgen::town::geom::centroid(&b.poly)).collect();
            let c = fallen.iter().fold([0.0, 0.0], |a, p| [a[0] + p[0] / fallen.len() as f64, a[1] + p[1] / fallen.len() as f64]);
            let within = l.quarters.iter().find(|q| q.patches.iter().any(|p| worldgen::town::geom::contains(p, c)));
            say!("      {:?} ruined homes {} of {}, about fx {:.6} fy {:.6}", within.map(|q| q.kind), fallen.len(), l.buildings.len(), c[0] / world.geom.map_w_ft, c[1] / world.geom.map_h_ft);
            r.tally(if fallen.is_empty() { "RUINED QUARTER MISSING" } else { "ruined quarters laid" }, 1);
        }
        if *sig == signature::Signature::Procession {
            let l = worldgen::town::layout(world, t0, k);
            let way = l.roads.iter().filter(|r| r.1 == 4).max_by(|a, b| a.2.total_cmp(&b.2));
            let run = way.map_or(0.0, |w| w.0.windows(2).map(|s| worldgen::town::geom::dist(s[0], s[1])).sum::<f64>());
            let direct = way.map_or(1.0, |w| worldgen::town::geom::dist(w.0[0], w.0[w.0.len() - 1]));
            let great = l.buildings.iter().filter(|b| worldgen::town::temple::is_temple(b)).max_by(|a, b| worldgen::town::geom::area(&a.poly).abs().total_cmp(&worldgen::town::geom::area(&b.poly).abs()));
            let (size, c) = great.map_or((0.0, [0.0, 0.0]), |b| (worldgen::town::geom::area(&b.poly).abs(), worldgen::town::geom::centroid(&b.poly)));
            let ft = way.map_or(0.0, |w| w.2);
            say!("      way {ft:.0} ft wide, {run:.0} ft long ({:.2} of straight), temple {size:.0} sq ft, about fx {:.6} fy {:.6}", run / direct.max(1.0), c[0] / world.geom.map_w_ft, c[1] / world.geom.map_h_ft);
            r.tally(if ft >= 30.0 { "processional ways laid" } else { "PROCESSIONAL WAY MISSING" }, 1);
        }
        if *sig == signature::Signature::OldWall {
            let l = worldgen::town::layout(world, t0, k);
            // (Inside: its middle under 0.62 of the town's radius from its middle.)
            let deep = |p: [f64; 2]| worldgen::town::geom::dist(p, l.center) < 0.62 * l.radius && !l.castles.iter().any(|(c, r)| worldgen::town::geom::dist(p, *c) < r + 30.0);
            let run: f64 = l.walls.iter().flat_map(|w| w.windows(2)).filter(|s| deep(worldgen::town::geom::lerp(s[0], s[1], 0.5))).map(|s| worldgen::town::geom::dist(s[0], s[1])).sum();
            let gates = l.gate_towers.iter().filter(|p| deep(**p)).count();
            say!("      old wall {run:.0} ft standing, {gates} gate towers, town radius {:.0}, about fx {:.6} fy {:.6}", l.radius, l.center[0] / world.geom.map_w_ft, l.center[1] / world.geom.map_h_ft);
            r.tally(if run > 200.0 { "old walls laid" } else { "OLD WALL MISSING" }, 1);
        }
        let near = (0..all.len()).filter(|&o| o != k && all[o] == Some(*sig)).map(|o| ((t0.settlements[o].x - s.x).powi(2) + (t0.settlements[o].y - s.y).powi(2)).sqrt() / world.geom.map_w_ft).fold(f64::MAX, f64::min);
        if near < 0.06 {
            r.tally("two alike within 6% of the map's width", 1);
        }
    }
}
