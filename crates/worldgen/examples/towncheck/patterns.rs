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
        say!("    {label} L{k} {} fx {:.6} fy {:.6}", worldgen::town::culture::NAMES[s.culture as usize % 5], s.x / world.geom.map_w_ft, s.y / world.geom.map_h_ft);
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
        if *sig == signature::Signature::BridgeFort {
            let l = worldgen::town::layout(world, t0, k);
            let houses = worldgen::town::gatehouse::houses(&l);
            for f in &l.forts {
                let on = |p: [f64; 2]| worldgen::town::geom::contains(&f.pts, p);
                let gates = houses.iter().filter(|h| on(worldgen::town::geom::lerp(h.a, h.b, 0.5))).count();
                let want = if f.yard > 0.0 { 2 } else { 1 };
                // (The road over the bridge, through it from end to end.)
                let decks = l.bridges.iter().filter(|d| on(f.at) && worldgen::town::geom::contains(d, f.at)).count();
                let inside = l.buildings.iter().filter(|b| on(worldgen::town::geom::centroid(&b.poly))).count();
                say!("      fort: {gates} of {want} gatehouses, yard {:.0} ft, level {:.1}, {decks} decks through it, {inside} buildings, about fx {:.6} fy {:.6}", 2.0 * f.yard, f.level, f.at[0] / world.geom.map_w_ft, f.at[1] / world.geom.map_h_ft);
                r.tally(if gates == want && decks > 0 { "bridge forts laid" } else { "BRIDGE FORT INCOMPLETE" }, 1);
            }
            if l.forts.is_empty() {
                say!("      no fort: {} bridges, longest {:.0} ft", l.bridges.len(), l.bridges.iter().map(|d| worldgen::town::geom::obb(d).long).fold(0.0, f64::max));
                r.tally("NO BRIDGE FORT", 1);
            }
        }
        if *sig == signature::Signature::Canals {
            let l = worldgen::town::layout(world, t0, k);
            let run: f64 = l.canals.iter().flat_map(|c| c.line.windows(2)).map(|w| worldgen::town::geom::dist(w[0], w[1])).sum();
            let over = |c: &worldgen::town::canal::Canal| l.bridges.iter().filter(|d| c.inside(worldgen::town::geom::centroid(d)) > 0.0).count();
            say!("      {} canals, {run:.0} ft, bridges {:?}, {} buildings, about fx {:.6} fy {:.6}", l.canals.len(), l.canals.iter().map(over).collect::<Vec<_>>(), l.buildings.len(), l.center[0] / world.geom.map_w_ft, l.center[1] / world.geom.map_h_ft);
            for c in &l.canals {
                let m = c.line[c.line.len() / 2];
                say!("        by fx {:.6} fy {:.6}, level {:.1}", m[0] / world.geom.map_w_ft, m[1] / world.geom.map_h_ft, c.level);
            }
            r.tally(if l.canals.is_empty() { "NO CANALS" } else { "canals laid" }, 1);
        }
        if *sig == signature::Signature::Citadel {
            use worldgen::town::geom::{centroid, dist};
            let l = worldgen::town::layout(world, t0, k);
            match worldgen::lod::knolls::of_town(world, t0, k) {
                None => {
                    say!("      no rock for its citadel");
                    r.tally("NO CITADEL ROCK", 1);
                }
                Some(n) => {
                    let near = l.castles.iter().map(|c| dist(c.0, n.at)).fold(f64::MAX, f64::min);
                    let on: Vec<f64> = l.buildings.iter().filter(|b| dist(centroid(&b.poly), n.at) < n.top + n.foot()).map(|b| b.pad_ft as f64).collect();
                    let round: Vec<f64> = l.buildings.iter().filter(|b| (n.reach()..n.reach() + 300.0).contains(&dist(centroid(&b.poly), n.at))).map(|b| b.pad_ft as f64).collect();
                    let mean = |v: &[f64]| v.iter().sum::<f64>() / v.len().max(1) as f64;
                    say!("      rock {:.0} ft high by fx {:.6} fy {:.6}, castle {near:.0} ft from its middle, {} buildings on it {:.0} ft over the {} round it, {} in all", n.rise, n.at[0] / world.geom.map_w_ft, n.at[1] / world.geom.map_h_ft, on.len(), mean(&on) - mean(&round), round.len(), l.buildings.len());
                    let gates: Vec<f64> = l.gate_towers.chunks(2).filter(|g| g.len() == 2 && dist(g[0], n.at) < n.top + n.foot()).map(|g| { let m = [(g[0][0] + g[1][0]) / 2.0 - n.at[0], (g[0][1] + g[1][1]) / 2.0 - n.at[1]]; (m[0] * n.way[0] + m[1] * n.way[1]) / (m[0] * m[0] + m[1] * m[1]).sqrt() }).collect();
                    say!("      its gates off its slope by (cosines) {gates:.2?}");
                    r.tally(if gates.iter().any(|c| *c > 0.8) { "citadel gates on their slope" } else { "CITADEL GATE OVER ITS CLIFF" }, 1);
                    r.tally(if near < 60.0 { "citadels on their rock" } else { "CITADEL OFF ITS ROCK" }, 1);
                }
            }
        }
        if *sig == signature::Signature::GreatTree {
            use worldgen::lod::great_tree::{REACH_FT, TRUNK_FT, all};
            use worldgen::town::geom::{centroid, dist};
            let l = worldgen::town::layout(world, t0, k);
            match all(world, t0).iter().find(|t| t.town == k) {
                None => r.tally("NO GREAT TREE", 1),
                Some(t) => {
                    let on = |p: &Vec<[f64; 2]>| (0..p.len()).any(|e| (0..8).any(|j| t.inside(worldgen::town::geom::lerp(p[e], p[(e + 1) % p.len()], j as f64 / 8.0), 0.0) > 0.0));
                    let bad = l.buildings.iter().filter(|b| on(&b.poly)).count();
                    let under = l.buildings.iter().filter(|b| dist(centroid(&b.poly), t.at) < REACH_FT).count();
                    for b in l.buildings.iter().filter(|b| on(&b.poly)) {
                        say!("        on it: {:?} {:?} {:?} id {}, {} parts, {:.0} ft from the trunk's middle", b.func, b.ward, b.structure, b.id, b.parts.len(), dist(centroid(&b.poly), t.at));
                    }
                    let lanes = l.roads.iter().filter(|x| x.0.iter().any(|p| dist(*p, t.at) < REACH_FT) && x.0.iter().all(|p| dist(*p, t.at) < REACH_FT + 60.0)).count();
                    let walls = l.walls.iter().flatten().filter(|p| dist(**p, t.at) < TRUNK_FT + 20.0).count();
                    say!("      great tree fx {:.6} fy {:.6}, {:.0} ft from the middle, {under} houses under it, {bad} on its roots, {lanes} lanes, {walls} wall points on its trunk", t.at[0] / world.geom.map_w_ft, t.at[1] / world.geom.map_h_ft, dist(t.at, l.center));
                    r.tally(if bad > 0 || walls > 0 { "SOMETHING ON A GREAT TREE" } else if under < 12 { "GREAT TREE WITH FEW HOUSES" } else { "great trees grown" }, 1);
                }
            }
        }
        if *sig == signature::Signature::Quarry {
            use worldgen::lod::quarry::{DEPTH_FT, FACES, of_town};
            use worldgen::town::geom::{centroid, contains, dist, lerp};
            let l = worldgen::town::layout(world, t0, k);
            match of_town(world, t0, k) {
                None => r.tally("NO QUARRY", 1),
                Some(q) => {
                    let rim = q.ring(0);
                    let yard = l.plazas.iter().find(|p| p.kind == worldgen::town::PlazaKind::Quarry);
                    let clear = yard.map_or(-1.0, |y| if rim.iter().all(|p| contains(&y.pts, *p)) { rim.iter().flat_map(|p| (0..y.pts.len()).map(move |e| worldgen::town::geom::seg_dist(*p, y.pts[e], y.pts[(e + 1) % y.pts.len()]))).fold(f64::MAX, f64::min) } else { -1.0 });
                    if clear < 0.0 {
                        let near = |v: &[Vec<[f64; 2]>]| v.iter().flatten().map(|p| dist(*p, q.at)).fold(f64::MAX, f64::min);
                        let river = worldgen::lod::rivers::pieces(&t0.rivers, [q.at[0] - 900.0, q.at[1] - 900.0, q.at[0] + 900.0, q.at[1] + 900.0], &|w| 0.5 * w, 80.0, t0.cell_ft).iter().flat_map(|p| p.pts.iter().map(|x| dist(x.p, q.at) - 0.5 * x.w).collect::<Vec<_>>()).fold(f64::MAX, f64::min);
                        say!("      quarry off its square: {:?} from its middle, {:.2} r out, its yard's corners {:.0?}, rim {:.0?}, walls {:.0} ft off, river {river:.0}", yard.map(|y| dist(centroid(&y.pts), q.at).round()), dist(q.at, l.center) / worldgen::t0::radii::urban_radius(s.tier, s.population), yard.map(|y| y.pts.iter().map(|p| dist(*p, q.at)).collect::<Vec<_>>()), rim.map(|p| dist(p, q.at)), near(&l.walls));
                    }
                    let on = |p: &[[f64; 2]], round: bool| (0..p.len() - !round as usize).any(|e| (0..8).any(|j| q.inside(0, lerp(p[e], p[(e + 1) % p.len()], j as f64 / 8.0)).0 > 0.0));
                    let houses = l.buildings.iter().filter(|b| on(&b.poly, true)).count();
                    let walls = l.walls.iter().filter(|w| w.len() > 1 && on(w, false)).count();
                    let ways = l.roads.iter().filter(|w| w.0.len() > 1 && on(&w.0, false)).count();
                    let floor = q.depth(q.at[0], q.at[1]);
                    let mouths = l.entrances.iter().filter(|e| e.kind == worldgen::under::UnderKind::Mine).count();
                    let ledges: Vec<f64> = (1..FACES).map(|f| q.edge[f].iter().copied().fold(f64::MAX, f64::min)).collect();
                    // (Down each ramp from end to end: no step near as steep as a face, 1.2.)
                    let steep = q.ramps.iter().map(|m| { let [a, b] = q.ramp_line(m); let n = 40; (0..n).map(|j| { let (p, z) = (lerp(a, b, j as f64 / n as f64), lerp(a, b, (j + 1) as f64 / n as f64)); (q.depth(p[0], p[1]) - q.depth(z[0], z[1])).abs() / dist(p, z) }).fold(0.0, f64::max) }).fold(0.0, f64::max);
                    say!("      quarry fx {:.6} fy {:.6}, {:.0} ft from the middle, {floor:.0} ft deep, ledges out to {ledges:.0?}, rim clear of the streets by {clear:.0} ft, {houses} houses, {walls} walls and {ways} ways over it, {mouths} mouths, steepest ramp {steep:.2}, {} buildings; {:?}", q.at[0] / world.geom.map_w_ft, q.at[1] / world.geom.map_h_ft, dist(q.at, l.center), l.buildings.len(), yard.map(|y| centroid(&y.pts)));
                    r.tally(if clear < 0.0 || houses + walls + ways > 0 || mouths != 2 || (floor - DEPTH_FT).abs() > 0.5 || steep > 0.8 { "QUARRY GONE WRONG" } else { "quarries dug" }, 1);
                }
            }
        }
        if *sig == signature::Signature::Terraces {
            let l = worldgen::town::layout(world, t0, k);
            match worldgen::lod::shelves::of_town(world, t0, k) {
                None => r.tally("NO SHELVES", 1),
                Some(n) => {
                    let half = 0.5 * n.bank().1;
                    let on = |b: &worldgen::town::Building| {
                        let v: Vec<f64> = b.poly.iter().filter_map(|p| n.bank_at(p[0], p[1])).collect();
                        let (lo, hi) = v.iter().fold((f64::MAX, f64::MIN), |m, x| (m.0.min(*x), m.1.max(*x)));
                        hi - lo < 0.7 * n.depth && lo < half - 2.0 && hi > 2.0 - half
                    };
                    let shelved = l.buildings.iter().filter(|b| b.poly.first().is_some_and(|p| n.bank_at(p[0], p[1]).is_some())).count();
                    let bad = l.buildings.iter().filter(|b| on(b)).count();
                    let steps = l.stairs.iter().filter(|s| s.pts.first().is_some_and(|p| n.bank_at(p[0], p[1]).is_some())).count();
                    say!("      shelves {:.0} ft deep, banks {:.0} ft high, {} buildings, {shelved} on shelves, {bad} over a bank, {steps} flights", n.depth, n.bank().0, l.buildings.len());
                    r.tally("terraced towns laid", 1);
                    r.tally("buildings over a bank", bad);
                }
            }
        }
        if *sig == signature::Signature::Twins {
            use worldgen::town::geom::{centroid, contains, dist, obb, seg_seg_dist};
            let by = |p: &[[f64; 2]], s: &([f64; 2], [f64; 2])| (0..p.len()).map(|e| seg_seg_dist(p[e], p[(e + 1) % p.len()], s.0, s.1)).fold(f64::MAX, f64::min);
            let l = worldgen::town::layout(world, t0, k);
            let far = |p: [f64; 2]| l.quarters.iter().any(|q| q.kind == worldgen::town::QuarterKind::Twin && q.patches.iter().any(|x| x.len() > 2 && contains(x, p)));
            let markets: Vec<bool> = l.plazas.iter().filter(|p| matches!(p.spot, worldgen::town::places::Spot::Patch(_)) && p.kind.is_market()).map(|p| far(centroid(&p.pts))).collect();
            let segs: Vec<([f64; 2], [f64; 2])> = l.walls.iter().flat_map(|w| w.windows(2)).map(|s| (s[0], s[1])).collect();
            // (A bridge shut by a wall across its middle, up to 40 ft past its ends.)
            let shut = l
                .bridges
                .iter()
                .filter(|d| {
                    let (o, c) = (obb(d), centroid(d));
                    let u = (0..d.len()).map(|e| (d[e], d[(e + 1) % d.len()])).max_by(|a, b| dist(a.0, a.1).total_cmp(&dist(b.0, b.1))).map(|(a, b)| [(b[0] - a[0]) / dist(a, b), (b[1] - a[1]) / dist(a, b)]).unwrap();
                    let n = (o.long / 2.0 + 40.0) as i64;
                    (-n..=n).step_by(3).any(|t| { let p = [c[0] + u[0] * t as f64, c[1] + u[1] * t as f64]; segs.iter().any(|s| by(&[p], s) < 6.0) })
                })
                .count();
            let on: Vec<_> = l.buildings.iter().filter(|b| b.keep.is_none() && !l.castles.iter().any(|c| dist(c.0, centroid(&b.poly)) < c.1 + 30.0) && segs.iter().any(|s| by(&b.poly, s) < 2.0)).map(|b| (b.id, b.func, centroid(&b.poly))).collect();
            for p in l.plazas.iter().filter(|p| matches!(p.spot, worldgen::town::places::Spot::Patch(_))) {
                let c = centroid(&p.pts);
                let q = l.quarters.iter().find(|q| q.patches.iter().any(|x| x.len() > 2 && contains(x, c)));
                say!("      square {:?} in {:?} by fx {:.6} fy {:.6}", p.kind, q.map(|q| (&q.name, q.kind)), c[0] / world.geom.map_w_ft, c[1] / world.geom.map_h_ft);
            }
            for d in &l.bridges {
                say!("      bridge by fx {:.6} fy {:.6}", centroid(d)[0] / world.geom.map_w_ft, centroid(d)[1] / world.geom.map_h_ft);
            }
            say!("      markets (far?) {markets:?}, {} bridges, {shut} shut by a wall, {} buildings of which {} far, {} on a wall", l.bridges.len(), l.buildings.len(), l.buildings.iter().filter(|b| far(centroid(&b.poly))).count(), on.len());
            for (id, f, c) in on.iter().take(4) {
                say!("        {id} ({f:?}) by fx {:.6} fy {:.6}", c[0] / world.geom.map_w_ft, c[1] / world.geom.map_h_ft);
            }
            // (The first town's square may be a civic one.)
            r.tally(if markets.contains(&true) && l.plaza_patch.is_some() && shut == 0 { "twin towns laid" } else { "TWIN TOWNS INCOMPLETE" }, 1);
        }
        if *sig == signature::Signature::Foreigners {
            let l = worldgen::town::layout(world, t0, k);
            let at: Vec<[f64; 2]> = l.buildings.iter().filter(|b| l.foreign.binary_search(&b.id).is_ok()).map(|b| worldgen::town::geom::centroid(&b.poly)).collect();
            let c = at.iter().fold([0.0, 0.0], |a, p| [a[0] + p[0] / at.len() as f64, a[1] + p[1] / at.len() as f64]);
            let name = l.quarters.iter().find(|q| q.kind == worldgen::town::QuarterKind::Foreign).map_or("none", |q| &q.name);
            say!("      {name}: {} of {} buildings, culture {} in {}, about fx {:.6} fy {:.6}", at.len(), l.buildings.len(), worldgen::town::signature::foreign_culture(l.culture), l.culture % 5, c[0] / world.geom.map_w_ft, c[1] / world.geom.map_h_ft);
            r.tally(if at.is_empty() { "FOREIGN QUARTER MISSING" } else { "foreign quarters laid" }, 1);
        }
        let near = (0..all.len()).filter(|&o| o != k && all[o] == Some(*sig)).map(|o| ((t0.settlements[o].x - s.x).powi(2) + (t0.settlements[o].y - s.y).powi(2)).sqrt() / world.geom.map_w_ft).fold(f64::MAX, f64::min);
        if near < 0.06 {
            r.tally("two alike within 6% of the map's width", 1);
        }
    }
}

/// `towncheck signed <seed>`: each town with a signature (cities too with `-v`: their conversion takes long) laid out
/// by hand as generated, and with its wall taken down: the first keeps every building, roof, wall and square, the
/// second its foreign quarter and ruins but for the few lots laid anew.
pub(crate) fn signed(world: &World, t0: &T0, r: &mut Report) {
    use worldgen::lod::signature;
    use worldgen::town::{self, Structure, handedit, wards};
    let round = |p: [f64; 2]| ((p[0] * 4.0).round() as i64, (p[1] * 4.0).round() as i64);
    for (k, sig) in signature::all(world, t0).iter().enumerate() {
        let Some(sig) = sig else { continue };
        let s = &t0.settlements[k];
        if s.tier > Tier::Town && !std::env::args().any(|a| a == "-v") {
            continue;
        }
        let was = town::generated_layout(world, t0, k);
        let asked: handedit::HandRequest = serde_json::from_str(r#"{"op": "lay_out_by_hand"}"#).unwrap();
        match handedit::change(world, t0, k, &asked) {
            Err(e) => {
                say!("  L{k} {}: not converted: {e}", sig.name());
                r.tally("NOT CONVERTED", 1);
            }
            Ok((ch, _)) => {
                let mut f = world.file.clone();
                ch.apply(&mut f.edits);
                let w = World::new(f).unwrap();
                let now = town::base_layout(&w, t0, k);
                let (mut roofs, mut worn, mut stands, mut gone) = (0, 0, 0, 0);
                for b in &was.buildings {
                    match now.building(b.id as usize) {
                        None => gone += 1,
                        Some(n) => {
                            stands += (n.structure != b.structure || n.func != b.func || n.poly.len() != b.poly.len() || n.poly.iter().zip(&b.poly).any(|(p, q)| town::geom::dist(*p, *q) > 0.1)) as usize;
                            // (Weathering apart: an L-shaped inn or shop laid out by hand is judged by its footprint, not its lot.)
                            let (a, z) = (town::roof::look(&was, b), town::roof::look(&now, n));
                            worn += (a.wear != z.wear) as usize;
                            if (town::roof::Look { wear: a.wear, ..z }) != a {
                                roofs += 1;
                                say!("      roof of {} ({:?}): {a:?} then, {z:?} now", b.id, b.ward);
                            }
                        }
                    }
                }
                // (Those with no such id: standing under another, or not at all.)
                let at: std::collections::BTreeSet<(i64, i64)> = now.buildings.iter().map(|b| round(town::geom::centroid(&b.poly))).collect();
                let near = |c: [f64; 2]| { let (x, y) = round(c); (-1..=1).any(|i| (-1..=1).any(|j| at.contains(&(x + i, y + j)))) };
                let lost: Vec<_> = was.buildings.iter().filter(|b| now.building(b.id as usize).is_none() && !near(town::geom::centroid(&b.poly))).collect();
                let of: std::collections::BTreeMap<u32, usize> = lost.iter().fold(Default::default(), |mut m, b| { *m.entry(b.id).or_default() += 1; m });
                say!("    {} buildings now, {} not standing at all; ids from {:?} to {:?}", now.buildings.len(), lost.len(), of.keys().next(), of.keys().last());
                // (A block's houses are laid again from its fill: a fill that lays them otherwise loses the block.)
                let recs = town::hand::HandRecords::of(&w.file.edits.streets, k);
                if let Some(t) = &recs.town {
                    let ground = town::hand::KeptGround::of(&w, t0, k, t);
                    for (id, b) in &recs.blocks {
                        if let Some(Err(e)) = b.kept.as_ref().map(|kp| town::hand::kept_on(&ground, kp)) {
                            let rf = b.kept.as_ref().and_then(|kp| kp.refill.clone());
                            say!("    block {id}: {e}; {:?}", rf.map(|r| (r.k, r.w, r.close, r.nb, r.nl, r.nt, r.st, r.bu, r.fr.is_some())));
                        }
                    }
                }
                let walls = was.walls.len() != now.walls.len() || was.towers.len() != now.towers.len() || was.gate_towers.len() != now.gate_towers.len();
                let squares: Vec<_> = was.plazas.iter().filter(|p| !now.plazas.iter().any(|q| q.kind == p.kind && round(q.pts[0]) == round(p.pts[0]))).map(|p| p.kind).collect();
                let more = now.plazas.len() as i64 - was.plazas.len() as i64;
                let wet = |l: &town::Layout| l.canals.iter().flat_map(|c| c.line.windows(2)).map(|w| town::geom::dist(w[0], w[1])).sum::<f64>();
                if (wet(&was) - wet(&now)).abs() > 5.0 || was.bridges.len() != now.bridges.len() {
                    say!("    canals {:.0} ft and {} bridges then, {:.0} ft and {} now", wet(&was), was.bridges.len(), wet(&now), now.bridges.len());
                    r.tally("CANALS OR BRIDGES DIFFER", 1);
                }
                let bad = (now.forts.len() != was.forts.len()) as usize + more.unsigned_abs() as usize + roofs + stands + gone + squares.len() + walls as usize;
                say!("  L{k} {} by hand: {} buildings, {gone} gone, {stands} changed, {roofs} roofs changed, {worn} weathered otherwise, walls differ {walls}, squares missing {squares:?}, {more} more", sig.name(), was.buildings.len());
                r.tally(if bad == 0 { "converted as generated" } else { "CONVERTED OTHERWISE" }, 1);
            }
        }
        let mut f = world.file.clone();
        f.edits.towns.insert(wards::key(k), worldgen::world::TownEdit { at: [s.x, s.y], walls: Some(false), ..Default::default() });
        let now = town::layout(&World::new(f).unwrap(), t0, k);
        let fallen = |l: &town::Layout| l.buildings.iter().filter(|b| b.structure == Structure::Ruin).count();
        say!("  L{k} {} without its wall: foreign {} -> {}, ruins {} -> {}, buildings {} -> {}", sig.name(), was.foreign.len(), now.foreign.len(), fallen(&was), fallen(&now), was.buildings.len(), now.buildings.len());
        let kept = |a: usize, b: usize| b as f64 >= 0.9 * a as f64;
        let canals = was.canals.len() == now.canals.len();
        r.tally(if canals && kept(was.foreign.len(), now.foreign.len()) && kept(fallen(&was), fallen(&now)) { "edited, signature kept" } else { "SIGNATURE LOST IN AN EDIT" }, 1);
    }
}

/// The bridge forts on the battlemap (`town::fort`): no water on the platform, the road through it open from bank to
/// bank, no step over 3 ft on to it or along it (a bridge's own step at its banks apart).
pub(crate) fn forts(ctx: &mut Ctx, r: &mut Report) {
    use worldgen::battlemap::{URBAN_TOWER, URBAN_WALL};
    use worldgen::town::{self, geom::*};
    let size = ctx.ex.world.geom.tile_size_ft(ctx.ex.world.geom.max_level);
    for k in 0..ctx.ex.t0.settlements.len() {
        if worldgen::lod::signature::all(&ctx.ex.world, &ctx.ex.t0)[k] != Some(worldgen::lod::signature::Signature::BridgeFort) {
            continue;
        }
        let l = town::layout(&ctx.ex.world, &ctx.ex.t0, k);
        for f in l.forts.clone() {
            let mut square = |p: [f64; 2]| {
                let c = ctx.chunk((p[0] / size) as u32, (p[1] / size) as u32);
                let q = (((p[1] / size).fract() * SQ as f64) as usize) * SQ + ((p[0] / size).fract() * SQ as f64) as usize;
                (c.height[q], c.water_level[q] > c.height[q], c.urban[q], c.building[q] != 0, c.surface[q])
            };
            let bb = bbox(&f.pts);
            let sq = worldgen::battlemap::SQUARE_FT;
            let mut kinds: std::collections::BTreeMap<String, usize> = Default::default();
            let (mut wet, mut all) = (Vec::new(), 0);
            for j in (bb[1] / sq) as i64..=(bb[3] / sq) as i64 {
                for i in (bb[0] / sq) as i64..=(bb[2] / sq) as i64 {
                    let p = [(i as f64 + 0.5) * sq, (j as f64 + 0.5) * sq];
                    if contains(&f.pts, p) {
                        all += 1;
                        let s = square(p);
                        *kinds.entry(format!("{:?}/{}", s.4, s.2)).or_default() += 1;
                        if s.1 || matches!(s.4, Surface::Deep | Surface::Shallow) {
                            let edge = (0..f.pts.len()).map(|k| seg_dist(p, f.pts[k], f.pts[(k + 1) % f.pts.len()])).fold(f64::MAX, f64::min);
                            wet.push(format!("{:?} {} {:.1} ft high, {edge:.0} ft in", s.4, s.2, s.0));
                        }
                    }
                }
            }
            let deck = l.bridges.iter().find(|d| contains(d, f.at)).map_or(0.0, |d| 0.5 * obb(d).long);
            let line: Vec<_> = (-(deck / 5.0) as i64..=(deck / 5.0) as i64).map(|n| square(add(f.at, mul(f.way, 5.0 * n as f64)))).collect();
            let own = ((f.yard + 40.0) / 5.0) as i64;
            let on: Vec<f32> = (-own..=own).filter(|n| (5.0 * *n as f64).abs() < deck - 25.0).map(|n| square(add(f.at, mul(f.way, 5.0 * n as f64))).0).collect();
            let step = on.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0, f32::max);
            let shut = line.iter().filter(|s| s.1 || s.3 || matches!(s.2, URBAN_WALL | URBAN_TOWER)).count();
            say!("  L{k} fort: {} of {all} squares wet, road's greatest step {step:.1} ft, {shut} of {} squares shut; level {:.1}", wet.len(), line.len(), f.level);
            say!("    heights {:?}", line.iter().map(|s| format!("{:.1}/{}", s.0, s.2)).collect::<Vec<_>>().join(" "));
            say!("    ground {kinds:?}");
            say!("    ends at {:?} (fx, fy)", [-1.0, 1.0].map(|q| add(f.at, mul(f.way, q * deck))).map(|p| (p[0] / ctx.ex.world.geom.map_w_ft, p[1] / ctx.ex.world.geom.map_h_ft)));
            for w in wet.iter().take(4) {
                say!("    wet: {w}");
            }
            r.tally(if wet.is_empty() && step <= 3.0 && shut == 0 { "forts sound" } else { "FORT UNSOUND" }, 1);
        }
    }
}

/// (0.68 cities) Each quarry walked on its battlemap, square to square (none over 4 ft up or down, none blocked): from
/// the yard along its rim to every ledge, its floor and the tunnels' mouths; and what stands in it.
pub(crate) fn quarries(ctx: &mut Ctx, r: &mut Report) {
    use worldgen::lod::quarry::{FACES, all};
    let size = ctx.ex.world.geom.tile_size_ft(ctx.ex.world.geom.max_level);
    for q in all(&ctx.ex.world, &ctx.ex.t0).to_vec() {
        let e = 180.0;
        let w = ctx.window([q.at[0] - e, q.at[1] - e, q.at[0] + e, q.at[1] + e]);
        let h: Vec<f64> = (0..w.nx * w.ny)
            .map(|k| {
                let p = w.centre(k);
                let c = ctx.chunk((p[0] / size) as u32, (p[1] / size) as u32);
                let at = |v: f64| ((v / size).fract() * SQ as f64) as usize;
                c.height[at(p[1]) * SQ + at(p[0])] as f64
            })
            .collect();
        let near = |k: usize| dist(w.centre(k), q.at) < e;
        let mut seen: Vec<bool> = (0..h.len()).map(|k| near(k) && q.inside(0, w.centre(k)).0 < -5.0 && !w.block[k]).collect();
        let mut open: Vec<usize> = (0..h.len()).filter(|&k| seen[k]).collect();
        while let Some(k) = open.pop() {
            let (i, j) = (k % w.nx, k / w.nx);
            for (a, b) in [(i.wrapping_sub(1), j), (i + 1, j), (i, j.wrapping_sub(1)), (i, j + 1)] {
                if a < w.nx && b < w.ny {
                    let n = b * w.nx + a;
                    if !seen[n] && near(n) && !w.block[n] && (h[n] - h[k]).abs() < 4.0 {
                        seen[n] = true;
                        open.push(n);
                    }
                }
            }
        }
        // (Each level's squares well off its faces, and how many of them the walk got to.)
        let level = |f: usize| {
            let on: Vec<usize> = (0..h.len()).filter(|&k| !w.block[k] && q.inside(f, w.centre(k)).0 > 8.0 && (f + 1 == FACES || q.inside(f + 1, w.centre(k)).0 < -4.0)).collect();
            (on.iter().filter(|&&k| seen[k]).count(), on.len())
        };
        let levels: Vec<(usize, usize)> = (0..FACES).map(level).collect();
        let mouths = q.mouths().iter().filter(|m| w.index(sub(m.0, mul(m.1, 7.0))).is_some_and(|k| seen[k])).count();
        let mut kinds: std::collections::BTreeMap<String, usize> = Default::default();
        for (_, n) in w.objects.iter().filter(|o| q.inside(0, o.0).0 > -14.0) {
            *kinds.entry(n.clone()).or_default() += 1;
        }
        say!("    L{} quarry fx {:.6} fy {:.6}: ledges and floor reached {levels:?}, {mouths} mouths; {kinds:?}", q.town, q.at[0] / ctx.ex.world.geom.map_w_ft, q.at[1] / ctx.ex.world.geom.map_h_ft);
        r.tally(if mouths == 2 && levels.iter().all(|l| l.0 * 10 > l.1 * 9) { "quarries walked down" } else { "QUARRY WITH NO WAY DOWN" }, 1);
    }
}
