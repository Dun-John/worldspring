use crate::prelude::*;
use worldgen::t0::settle::Tier;

/// (0.68 cities) Streets as laid out, towns and up: main, side and alley widths (ft, by length), alleys that can't
/// be walked end to end on the battlemap's squares (one whose middle no building covers, stepping to any of the
/// eight round it), and street ends that meet nothing.
pub(crate) fn streets(ctx: &mut Ctx, label: &str, r: &mut Report) {
    let (world, t0) = (&ctx.ex.world, &ctx.ex.t0);
    for li in (0..t0.settlements.len()).filter(|&li| t0.settlements[li].tier >= Tier::Town) {
        let l = town::layout(world, t0, li);
        let sq = |p: P| ((p[0] / SQUARE_FT).floor() as i64, (p[1] / SQUARE_FT).floor() as i64);
        let mid = |q: (i64, i64)| [(q.0 as f64 + 0.5) * SQUARE_FT, (q.1 as f64 + 0.5) * SQUARE_FT];
        let mut built: std::collections::HashSet<(i64, i64)> = Default::default();
        for b in &l.buildings {
            let (lo, hi) = b.poly.iter().fold(([f64::MAX; 2], [f64::MIN; 2]), |(lo, hi), p| ([lo[0].min(p[0]), lo[1].min(p[1])], [hi[0].max(p[0]), hi[1].max(p[1])]));
            let (a, c) = (sq(lo), sq(hi));
            for j in a.1..=c.1 {
                for i in a.0..=c.0 {
                    if contains(&b.poly, mid((i, j))) {
                        built.insert((i, j));
                    }
                }
            }
        }
        let in_block = |p: P| l.blocks.iter().any(|b| contains(b, p));
        let (mut shut, mut alleys, mut stubs) = (Vec::new(), 0, Vec::new());
        for (k, (pts, class, w)) in l.roads.iter().enumerate() {
            let length: f64 = pts.windows(2).map(|s| dist(s[0], s[1])).sum();
            if *class < 3 || length < 20.0 || pts.len() < 2 {
                continue;
            }
            let (a, b) = (pts[0], pts[pts.len() - 1]);
            let alley = *class == 3 && pts.len() == 2 && *w <= 17.5 && in_block(lerp(a, b, 0.5));
            if alley {
                alleys += 1;
                r.value("alley ft", *w - 1.0, format!("L{li}"));
                // (Its band and a square either side: from the squares by one end to one by the other.)
                let open = |q: (i64, i64)| !built.contains(&q) && seg_dist(mid(q), a, b) < 0.5 * w + 3.0;
                let mut seen: std::collections::HashSet<(i64, i64)> = Default::default();
                let mut todo: VecDeque<(i64, i64)> = VecDeque::new();
                let near = |p: P| {
                    let c = sq(p);
                    (-1..=1).flat_map(move |j| (-1..=1).map(move |i| (c.0 + i, c.1 + j)))
                };
                for q in near(a).filter(|&q| open(q)) {
                    seen.insert(q);
                    todo.push_back(q);
                }
                let goal: Vec<(i64, i64)> = near(b).collect();
                let mut through = false;
                while let Some(q) = todo.pop_front() {
                    if goal.contains(&q) {
                        through = true;
                        break;
                    }
                    for j in -1..=1 {
                        for i in -1..=1 {
                            let n = (q.0 + i, q.1 + j);
                            if open(n) && seen.insert(n) {
                                todo.push_back(n);
                            }
                        }
                    }
                }
                if !through {
                    shut.push(lerp(a, b, 0.5));
                }
            } else {
                r.value(if *class == 4 { "main street ft (its middle strip)" } else { "side strip ft (half the street)" }, *w, format!("L{li}"));
            }
            for p in [a, b] {
                let meets = l.roads.iter().enumerate().any(|(j, (q, _, v))| j != k && q.windows(2).any(|s| seg_dist(p, s[0], s[1]) < 0.5 * (w + v) + 3.0))
                    || l.plazas.iter().any(|z| contains(&z.pts, p) || (0..z.pts.len()).any(|e| seg_dist(p, z.pts[e], z.pts[(e + 1) % z.pts.len()]) < 0.5 * w + 3.0))
                    || l.gates.iter().any(|g| dist(*g, p) < 60.0);
                if !meets {
                    // (Why: the town's edge, its wall, a castle, or loose among the houses, and how far short.)
                    let gap = l.roads.iter().enumerate().filter(|(j, _)| *j != k).flat_map(|(_, (q, _, v))| q.windows(2).map(move |s| (s[0], s[1], *v))).map(|(s, t, v)| seg_dist(p, s, t) - 0.5 * (w + v)).fold(f64::MAX, f64::min);
                    let near_ring = |ring: &[P], d: f64| (0..ring.len()).any(|e| seg_dist(p, ring[e], ring[(e + 1) % ring.len()]) < d);
                    let why = if l.walls.iter().any(|x| x.windows(2).any(|s| seg_dist(p, s[0], s[1]) < 45.0)) {
                        "by a wall"
                    } else if l.castles.iter().any(|c| dist(c.0, p) < c.1 + 45.0) {
                        "by a castle"
                    } else if l.districts.iter().filter(|d| near_ring(d, 30.0) || contains(d, p)).count() < 2 {
                        "at the town's edge"
                    } else {
                        r.value("loose end inside: gap to the next street ft", gap, format!("L{li} {:.6},{:.6}", p[0] / world.geom.map_w_ft, p[1] / world.geom.map_h_ft));
                        "inside"
                    };
                    if why == "inside" {
                        let mut wards: Vec<u8> = l.districts.iter().zip(&l.district_wards).filter(|(d, _)| near_ring(d, 30.0) || contains(d, p)).map(|(_, w)| *w).collect();
                        wards.sort_unstable();
                        r.tally(&format!("    inside, between wards {wards:?}"), 1);
                    }
                    // (A closed court: its end against a building's back, no way on.)
                    let dir = { let o = if p == a { b } else { a }; mul(sub(p, o), 1.0 / dist(p, o)) };
                    let backs = (1..=4).any(|k| built.contains(&sq(add(p, mul(dir, 4.0 * k as f64)))));
                    let kind = if alley { "alley" } else if *class == 4 { "main" } else { "side" };
                    r.value(&format!("gap ft, {kind} end {why}, {}", if backs { "house beyond" } else { "open beyond" }), gap, format!("L{li} {:.6},{:.6}", p[0] / world.geom.map_w_ft, p[1] / world.geom.map_h_ft));
                    r.tally(&format!("  end {why} ({})", if alley { "alley" } else if *class == 4 { "main" } else { "side" }), 1);
                    stubs.push(p);
                }
            }
        }
        // (Yards: the open squares inside the blocks, in pockets, and those no street, alley or edge of the block opens on.)
        let mut open: std::collections::HashSet<(i64, i64)> = Default::default();
        for b in &l.blocks {
            let (lo, hi) = b.iter().fold(([f64::MAX; 2], [f64::MIN; 2]), |(lo, hi), p| ([lo[0].min(p[0]), lo[1].min(p[1])], [hi[0].max(p[0]), hi[1].max(p[1])]));
            let (a, c) = (sq(lo), sq(hi));
            for j in a.1..=c.1 {
                open.extend((a.0..=c.0).map(|i| (i, j)).filter(|&q| !built.contains(&q) && contains(b, mid(q))));
            }
        }
        let lanes: std::collections::HashSet<(i64, i64)> = l.roads.iter().filter(|r| r.1 >= 3).flat_map(|(q, _, _)| q.windows(2).flat_map(|s| { let n = (dist(s[0], s[1]) / 2.0).ceil() as usize; (0..=n).map(|k| sq(lerp(s[0], s[1], k as f64 / n.max(1) as f64))).collect::<Vec<_>>() }).collect::<Vec<_>>()).collect();
        let mut todo: Vec<(i64, i64)> = open.iter().copied().collect();
        todo.sort_unstable();
        let mut seen: std::collections::HashSet<(i64, i64)> = Default::default();
        for q0 in todo {
            if !seen.insert(q0) {
                continue;
            }
            let (mut pocket, mut out) = (vec![q0], false);
            let mut k = 0;
            while k < pocket.len() {
                let q = pocket[k];
                k += 1;
                out |= lanes.contains(&q);
                for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)] {
                    let n = (q.0 + dx, q.1 + dy);
                    if open.contains(&n) {
                        if seen.insert(n) {
                            pocket.push(n);
                        }
                    } else {
                        // (Off the block: onto its street.)
                        out |= !built.contains(&n);
                    }
                }
            }
            if pocket.len() >= 12 {
                r.tally(if out { "yards open to a street" } else { "yards shut in" }, 1);
                if !out {
                    let c = mid(pocket[pocket.len() / 2]);
                    let w = l.districts.iter().position(|d| contains(d, c)).and_then(|k| l.district_wards.get(k)).copied();
                    r.tally(&format!("  shut in, ward {w:?}"), 1);
                    r.value("shut yard squares", pocket.len() as f64, format!("L{li} {:.6},{:.6}", mid(q0)[0] / world.geom.map_w_ft, mid(q0)[1] / world.geom.map_h_ft));
                }
            }
        }
        // (Junctions: the patches meeting at each corner of the plan.)
        let mut corners: BTreeMap<(i64, i64), usize> = BTreeMap::new();
        for p in l.districts.iter().flatten() {
            *corners.entry((p[0].round() as i64, p[1].round() as i64)).or_default() += 1;
        }
        r.tally("junctions of three", corners.values().filter(|&&n| n == 3).count());
        r.tally("junctions of four or more", corners.values().filter(|&&n| n > 3).count());
        r.tally("alleys", alleys);
        r.tally("alleys not walkable", shut.len());
        r.tally("street ends meeting nothing", stubs.len());
        for (what, at) in [("alley shut", &shut), ("stub", &stubs)] {
            for p in at.iter().take(2) {
                if std::env::var("STREETS_LIST").is_ok() {
                    say!("    {label} L{li} {what} at fx {:.6} fy {:.6}", p[0] / world.geom.map_w_ft, p[1] / world.geom.map_h_ft);
                }
            }
        }
    }
}
