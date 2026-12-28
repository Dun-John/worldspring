//! A city's sewers: the ground under the paved streets of one section, a sewage channel down the runs.

use crate::interior::{Item, SQUARE_FT};
use crate::t0::T0;
use crate::town::{Layout, geom::P};
use crate::under::*;

/// A square whose middle `c` is wet, yet a street (`ab`) crosses dry ground in it: the street's
/// own dry points there have a sewer beneath (the nearest point to `c` and some along the street).
fn dry_street_in(t0: &T0, c: P, a: P, b: P) -> bool {
    let ab = town::geom::sub(b, a);
    let len = town::geom::dot(ab, ab).max(1e-12);
    let t = (town::geom::dot(town::geom::sub(c, a), ab) / len).clamp(0.0, 1.0);
    let u = town::geom::mul(ab, 1.0 / crate::core::sqrt(len));
    let q = town::geom::add(a, town::geom::mul(ab, t));
    let half = SQUARE_FT * 0.5;
    [-2.5, -1.25, 0.0, 1.25, 2.5].iter().any(|&d| {
        let s = town::geom::add(q, town::geom::mul(u, d));
        town::geom::seg_dist(s, a, b) < 1e-6 && (s[0] - c[0]).abs() <= half && (s[1] - c[1]).abs() <= half && !wet(t0, s)
    })
}

/// The sewers of a section: the ground under the paved streets, joined where runs meet only
/// outside the section by service passages; a sewage channel down the runs, tunnels out to
/// its outfalls; the drain shaft down at the far end from the way in (the
/// grate, else the run nearest the section's middle). None if no street runs here.
/// (`members`: the cellars of drawn buildings part of the city, `under::member_links`; `pocket`: what lies in the
/// rock between the runs, `pockets`; `mouths`: its ways out in a bank, `outfalls`.)
#[allow(clippy::too_many_arguments)]
pub(crate) fn sewer(t0: &T0, l: &Layout, origin: P, nx: usize, ny: usize, grate: Option<usize>, last: bool, members: &[(P, String)], pocket: Option<&crate::under::PocketChoice>, mouths: &[crate::under::Outfall]) -> Option<Plan> {
    let n = nx * ny;
    let mut p = Plan::new(nx, ny, 0, false);
    let tunnel = p.room("sewer tunnel", 0.0);
    let centre = |k: usize| [origin[0] + ((k % nx) as f64 + 0.5) * SQUARE_FT, origin[1] + ((k / nx) as f64 + 0.5) * SQUARE_FT];
    let mut is_wet: Vec<Option<bool>> = vec![None; n];
    let r = SEWER_REACH_FT;
    // The floor just beyond the section, from the streets alone: what the neighbours lay there
    // (they are never read: a section is worked out by itself).
    let rim = SEWER_RIM as i64;
    let (side, tall) = (nx as i64, ny as i64);
    let outer = (side + 2 * rim) as usize;
    let at_rim = |i: i64, j: i64| (j + rim) as usize * outer + (i + rim) as usize;
    let mut beyond = vec![false; outer * (tall + 2 * rim) as usize];
    let mut dry: Vec<Option<bool>> = vec![None; beyond.len()];
    for (a, b, _) in street_segments(l) {
        let (x0, y0) = (a[0].min(b[0]) - r - origin[0], a[1].min(b[1]) - r - origin[1]);
        let (x1, y1) = (a[0].max(b[0]) + r - origin[0], a[1].max(b[1]) + r - origin[1]);
        let span = nx as f64 * SQUARE_FT;
        let out = SEWER_RIM as f64 * SQUARE_FT;
        if x1 < -out || y1 < -out || x0 > span + out || y0 > span + out {
            continue;
        }
        let g = |p: P| [((p[0] - origin[0]) / SQUARE_FT) as f32, ((p[1] - origin[1]) / SQUARE_FT) as f32];
        let (ga, gb) = (g(a), g(b));
        p.paths.push([ga[0], ga[1], gb[0], gb[1], (r / SQUARE_FT) as f32]);
        let i0 = (x0 / SQUARE_FT).floor().max(0.0) as usize;
        let j0 = (y0 / SQUARE_FT).floor().max(0.0) as usize;
        let i1 = ((x1 / SQUARE_FT).ceil() as usize).min(nx - 1);
        let j1 = ((y1 / SQUARE_FT).ceil() as usize).min(ny - 1);
        for j in j0..=j1 {
            for i in i0..=i1 {
                let k = j * nx + i;
                if p.cells[k] >= 0 || town::geom::seg_dist(centre(k), a, b) > r {
                    continue;
                }
                if !*is_wet[k].get_or_insert_with(|| wet(t0, centre(k))) || dry_street_in(t0, centre(k), a, b) {
                    p.cells[k] = tunnel;
                }
            }
        }
        let (ri0, rj0) = (((x0 / SQUARE_FT).floor() as i64).max(-rim), ((y0 / SQUARE_FT).floor() as i64).max(-rim));
        let (ri1, rj1) = (((x1 / SQUARE_FT).ceil() as i64).min(side + rim - 1), ((y1 / SQUARE_FT).ceil() as i64).min(tall + rim - 1));
        for j in rj0..=rj1 {
            for i in ri0..=ri1 {
                if (0..side).contains(&i) && (0..tall).contains(&j) || beyond[at_rim(i, j)] {
                    continue;
                }
                let c = [origin[0] + (i as f64 + 0.5) * SQUARE_FT, origin[1] + (j as f64 + 0.5) * SQUARE_FT];
                if town::geom::seg_dist(c, a, b) <= r && (*dry[at_rim(i, j)].get_or_insert_with(|| !wet(t0, c)) || dry_street_in(t0, c, a, b)) {
                    beyond[at_rim(i, j)] = true;
                }
            }
        }
    }
    for j in -rim..tall + rim {
        for i in -rim..side + rim {
            if beyond[at_rim(i, j)] {
                p.rim.push([i as i16, j as i16]);
            }
        }
    }
    // Where cellars and keep tunnels meet this section: their squares are sewer.
    let s_ft = SEWER_SECTION_FT;
    let here = [origin[0] / s_ft, origin[1] / s_ft];
    let mut joins: Vec<(usize, Link, &'static str, &'static str)> = Vec::new();
    let square_of = |q: P| {
        let (i, j) = (((q[0] - origin[0]) / SQUARE_FT).floor(), ((q[1] - origin[1]) / SQUARE_FT).floor());
        (i >= 0.0 && j >= 0.0 && (i as usize) < nx && (j as usize) < ny).then(|| j as usize * nx + i as usize)
    };
    for b in &l.buildings {
        let (c, bi) = (town::geom::centroid(&b.poly), b.id);
        // (A keep's escape tunnel may reach a street up to 400 ft off: `keep_escape`.)
        let near = if crate::interior::has_deep_dungeon(b) { 0.8 + 400.0 / s_ft } else { 0.8 };
        if (c[0] / s_ft - here[0] - 0.5).abs() > near || (c[1] / s_ft - here[1] - 0.5).abs() > near {
            continue;
        }
        if let Some(q) = sewer_link_of(t0, l, b)
            && let Some(k) = square_of(q)
        {
            joins.push((k, Link { x: (k % nx) as u16, y: (k / nx) as u16, to: format!("b:{}:{bi}", l.index), id: String::new(), far: None }, "ladder", "ladder up into a cellar"));
        }
        if let Some(q) = keep_escape(t0, l, b)
            && let Some(k) = square_of(q)
        {
            joins.push((k, Link { x: (k % nx) as u16, y: (k / nx) as u16, to: format!("k:{}:{bi}", l.index), id: String::new(), far: None }, "tunnel", "tunnel to the keep's dungeons"));
        }
    }
    for (q, to) in members {
        if let Some(k) = square_of(*q) {
            joins.push((k, Link { x: (k % nx) as u16, y: (k / nx) as u16, to: to.clone(), id: String::new(), far: None }, "ladder", "ladder up into a cellar"));
        }
    }
    for (k, _, _, _) in &joins {
        p.cells[*k] = tunnel;
    }
    // Every street grate over this section is a way up (the first is the way in).
    let grates: Vec<usize> = l.entrances.iter().filter(|e| e.kind == UnderKind::Sewer && sewer_section(e.at) == origin).filter_map(|e| square_of(e.at)).collect();
    for &k in &grates {
        p.cells[k] = tunnel;
    }
    // The tunnels out to the open (`outfalls`), as wide as the runs.
    let reach = (r / SQUARE_FT) as f32;
    let last_of = |o: &crate::under::Outfall| o.to[1] * nx + o.to[0];
    for o in mouths {
        let (x0, x1, y0, y1) = (o.from[0].min(o.to[0]), o.from[0].max(o.to[0]), o.from[1].min(o.to[1]), o.from[1].max(o.to[1]));
        let along = o.back() % 2 == 1;
        let (pi, pj) = if along { (0, 1) } else { (1, 0) };
        for j in y0 - pj..=y1 + pj {
            for i in x0 - pi..=x1 + pi {
                p.cells[j * nx + i] = tunnel;
            }
        }
        let mid = |q: [usize; 2]| [q[0] as f32 + 0.5, q[1] as f32 + 0.5];
        let (a, b) = (mid(o.from), mid(o.to));
        p.paths.push([a[0], a[1], b[0], b[1], reach]);
    }
    let arrive = match grate {
        Some(g) => {
            p.cells[g] = tunnel;
            g
        }
        None => {
            let mid = |k: usize| (k % nx).abs_diff(nx / 2).pow(2) + (k / nx).abs_diff(ny / 2).pow(2);
            (0..n).filter(|&k| p.cells[k] == tunnel).min_by_key(|&k| mid(k))?
        }
    };
    p.up = arrive;
    // Runs that meet only outside the section: each its own room for a moment, dug to the
    // grate's run by a service passage, then one sewer again.
    let mut comp = vec![-1i32; n];
    let mut comps: Vec<Vec<usize>> = Vec::new();
    for s in 0..n {
        if p.cells[s] != tunnel || comp[s] >= 0 {
            continue;
        }
        let id = comps.len() as i32;
        let mut stack = vec![s];
        comp[s] = id;
        let mut members = Vec::new();
        while let Some(k) = stack.pop() {
            members.push(k);
            for m in neighbours(k, nx, ny) {
                if p.cells[m] == tunnel && comp[m] < 0 {
                    comp[m] = id;
                    stack.push(m);
                }
            }
        }
        comps.push(members);
    }
    if comps.len() > 1 {
        let main = comp[arrive] as usize;
        let mut ids = vec![tunnel; comps.len()];
        for (c, members) in comps.iter().enumerate() {
            if c != main {
                ids[c] = p.room("sewer tunnel", 0.0);
                for &k in members {
                    p.cells[k] = ids[c];
                }
            }
        }
        let passage = p.room("service passage", 0.0);
        // Each run joins the grate's network as soon as it is dug to it (a later run may
        // reach the network only through it); rounds until no more join.
        let mut left: Vec<usize> = (0..comps.len()).filter(|&c| c != main).collect();
        loop {
            let before = left.len();
            left.retain(|&c| {
                let id = ids[c];
                let doors = p.doors.len();
                dig(&mut p, nx, ny, id, tunnel, passage, false);
                if p.doors.len() == doors {
                    return true;
                }
                for &k in &comps[c] {
                    p.cells[k] = tunnel;
                }
                false
            });
            if left.is_empty() || left.len() == before {
                break;
            }
        }
        // The doors dug between a run and its passage stay; any between two runs go.
        let doors: Vec<(usize, usize)> = p.doors.iter().copied().filter(|&(a, b)| p.cells[a] != p.cells[b]).collect();
        p.doors = doors.into_iter().collect();
    }
    let dist = p.distances(arrive, ny, None);
    for k in 0..n {
        if dist[k] < 0 {
            p.cells[k] = -1;
        }
    }
    // The drain shaft down: the farthest run from the grate, clear of the section's edge.
    if !last {
        let inner = |k: usize| (3..nx - 3).contains(&(k % nx)) && (3..ny - 3).contains(&(k / nx));
        // (Never on a grate or where a cellar or keep joins.)
        let kept = |k: usize| grates.contains(&k) || joins.iter().any(|j| j.0 == k) || mouths.iter().any(|o| last_of(o) == k);
        let far = |ok: &dyn Fn(usize) -> bool| (0..n).filter(|&k| dist[k] > 0 && p.cells[k] == tunnel && !p.taken[k] && !kept(k) && ok(k)).max_by_key(|&k| dist[k]);
        // (Never on the section's outermost squares: the level below keeps a ring of rock.)
        let margin1 = |k: usize| (1..nx - 1).contains(&(k % nx)) && (1..ny - 1).contains(&(k / nx));
        p.down = far(&inner).or_else(|| far(&margin1));
        // A scrap of tunnel too small for a shaft: no sewer section here.
        p.down?;
    }
    // A pocket in the rock between the runs (after the way down, so the level under it is the same
    // with a pocket or without), and the cellar of a building over it that fits it coming down into it
    // rather than the tunnel.
    let (sx, sy) = ((origin[0] / s_ft).round() as i64, (origin[1] / s_ft).round() as i64);
    let mut tied: Option<(usize, i16)> = None;
    if let Some(c) = pocket {
        // (Its door keeps off the shaft.)
        if let Some(k) = p.down {
            p.taken[k] = true;
        }
        let mut wet_at = |k: usize| *is_wet[k].get_or_insert_with(|| wet(t0, centre(k)));
        if let Some(main) = crate::under::pockets::place(&mut p, nx, ny, c, tunnel, &mut wet_at, crate::under::pocket_id(l.index as usize, sx, sy)) {
            let (bs, _) = crate::under::pockets::ties(l, c.kind, sx, sy);
            tied = bs.iter().find_map(|&bi| joins.iter().position(|j| j.1.to == format!("b:{}:{bi}", l.index))).map(|j| (j, main));
        }
        if let Some(k) = p.down {
            p.taken[k] = false;
        }
    }
    let in_pocket = |p: &Plan, k: usize| p.pocket.is_some_and(|(first, _)| p.cells[k] >= first);
    let keep = |p: &Plan, k: usize| k == p.up || Some(k) == p.down;
    // The outfalls: ways out into the open.
    for o in mouths {
        let k = last_of(o);
        if dist[k] < 0 || p.taken[k] || keep(&p, k) {
            continue;
        }
        use crate::under::outfalls::Mouth;
        let name = match o.look {
            Mouth::Culvert => "open culvert out of the sewers",
            Mouth::Grate => "grated outfall",
            Mouth::Pipe => "outfall pipe",
        };
        let note = match (o.look, o.into.dry()) {
            (Mouth::Culvert, true) => None,
            (Mouth::Grate, true) => Some("locked grate: DC 15 Dex (thieves' tools) or DC 18 Str (Athletics)"),
            (Mouth::Pipe, true) => Some("tight pipe: Medium creatures squeeze through"),
            (Mouth::Culvert, false) => Some("strong current: DC 12 Str (Athletics) or swept 20 ft toward the water"),
            (Mouth::Grate, false) => Some("locked grate: DC 15 Dex (thieves' tools) or DC 18 Str (Athletics); strong current: DC 12 Str (Athletics) or swept 20 ft toward the water"),
            (Mouth::Pipe, false) => Some("tight pipe: Medium creatures squeeze through; strong current: DC 12 Str (Athletics) or swept 20 ft toward the water"),
        };
        let mut mouth = Item::new("outfall", name, k % nx, k / nx, 1, 1, 0, false, 0.0, note);
        mouth.back = Some(o.back());
        mouth.variant = Some(o.look as u8);
        p.put(mouth);
    }
    // The other grates: ladders up to the street.
    let up = p.up;
    for &k in grates.iter().filter(|&&k| k != up) {
        if dist[k] >= 0 && !p.taken[k] && Some(k) != p.down {
            p.put(Item::new("exit", "ladder up to a street grate", k % nx, k / nx, 1, 1, 0, false, 0.0, None));
        }
    }
    // The ladders and tunnels where the cellars and keeps join (one per square).
    // (Two cellars facing across a street can meet at one square: the second ladder takes the
    // nearest free square of tunnel.)
    for (ji, (k, link, kind, name)) in joins.into_iter().enumerate() {
        if dist[k] < 0 {
            continue;
        }
        if let Some((_, room)) = tied.filter(|t| t.0 == ji)
            && let Some(m) = crate::under::pockets::ladder_spot(&p, nx, ny, room)
        {
            p.put(Item::new(kind, name, m % nx, m / nx, 1, 1, 0, false, 0.0, None));
            p.links.push(Link { x: (m % nx) as u16, y: (m / nx) as u16, ..link });
            continue;
        }
        let mut seen = vec![false; n];
        let mut q = std::collections::VecDeque::from([k]);
        seen[k] = true;
        let mut spot = None;
        while let Some(m) = q.pop_front() {
            if !p.taken[m] && m != p.up && Some(m) != p.down {
                spot = Some(m);
                break;
            }
            for o in neighbours(m, nx, ny) {
                if !seen[o] && p.cells[o] >= 0 {
                    seen[o] = true;
                    q.push_back(o);
                }
            }
        }
        if let Some(m) = spot {
            p.put(Item::new(kind, name, m % nx, m / nx, 1, 1, 0, false, 0.0, None));
            p.links.push(Link { x: (m % nx) as u16, y: (m / nx) as u16, ..link });
        }
    }
    // Where runs leave the section (one mark per opening).
    for k in 0..n {
        let (i, j) = (k % nx, k / nx);
        let edge = i == 0 || j == 0 || i == nx - 1 || j == ny - 1;
        if !edge || p.cells[k] != tunnel || p.taken[k] || keep(&p, k) {
            continue;
        }
        let prev = if i == 0 || i == nx - 1 { (j > 0).then(|| k - nx) } else { (i > 0).then(|| k - 1) };
        if prev.is_some_and(|q| p.cells[q] >= 0) {
            continue;
        }
        p.put(Item::new("continues", "the sewer runs on (double-click to follow)", i, j, 1, 1, 0, false, 0.0, None));
    }
    // Sewage down the middle of the runs, where the channel is painted; dry floor along the walls.
    let sewage = channel(&p, nx, ny, &beyond);
    // (Squares with something on them before the sewage: the drains and grilles keep off them.)
    let held = p.taken.clone();
    let mut wet_sq = vec![false; n];
    for k in 0..n {
        if sewage[k] && p.cells[k] == tunnel && !p.taken[k] && !keep(&p, k) {
            p.put(Item::new("sewage", "sewage channel", k % nx, k / nx, 1, 1, 0, false, 0.0, Some("difficult terrain; swallowed: DC 11 Con save or poisoned for 1 hour")));
            wet_sq[k] = true;
        }
    }
    // Daylight through the drain grates in the street overhead (`drain_grates`, as the battlemap
    // draws them), over the sewage or the walkway alike.
    for (q, _) in drain_grates(t0, l, origin) {
        if let Some(k) = square_of(q)
            && p.cells[k] >= 0
            && !in_pocket(&p, k)
            && !held[k]
            && !keep(&p, k)
        {
            p.put(Item::new("drain", "drain grate overhead (daylight)", k % nx, k / nx, 1, 1, 0, false, 0.0, None));
        }
    }
    // An iron grille across the channel where runs meet: on the first channel square a run
    // reaches from the junction (the runs taken in their order, the first that has one).
    let mut ends: Vec<([f32; 2], usize)> = Vec::new();
    for l in &p.paths {
        for e in [[l[0], l[1]], [l[2], l[3]]] {
            match ends.iter_mut().find(|(o, _)| (o[0] - e[0]).abs() < 0.05 && (o[1] - e[1]).abs() < 0.05) {
                Some(o) => o.1 += 1,
                None => ends.push((e, 1)),
            }
        }
    }
    // (A run ending on another's middle meets it too: a T.)
    for (e, deg) in ends.iter_mut() {
        for l in &p.paths {
            let (dx, dy) = (l[2] - l[0], l[3] - l[1]);
            let len2 = (dx * dx + dy * dy).max(1e-6);
            let t = ((e[0] - l[0]) * dx + (e[1] - l[1]) * dy) / len2;
            let (ex, ey) = (e[0] - l[0] - t * dx, e[1] - l[1] - t * dy);
            if t * t * len2 > 0.25 && (1.0 - t) * (1.0 - t) * len2 > 0.25 && (0.0..=1.0).contains(&t) && ex * ex + ey * ey < 0.09 {
                *deg += 2;
            }
        }
    }
    // (One a junction: ends a little apart at one meeting count once.)
    let mut met: Vec<[f32; 2]> = Vec::new();
    for (j, _) in ends.iter().filter(|e| e.1 >= 3) {
        if met.len() >= 3 {
            break;
        }
        if met.iter().any(|m| (m[0] - j[0]).powi(2) + (m[1] - j[1]).powi(2) < 9.0) {
            continue;
        }
        let run = p.paths.iter().find_map(|l| {
            let (a, b) = if (l[0] - j[0]).abs() < 0.05 && (l[1] - j[1]).abs() < 0.05 { ([l[0], l[1]], [l[2], l[3]]) } else if (l[2] - j[0]).abs() < 0.05 && (l[3] - j[1]).abs() < 0.05 { ([l[2], l[3]], [l[0], l[1]]) } else { return None };
            let len = ((b[0] - a[0]).powi(2) + (b[1] - a[1]).powi(2)).sqrt();
            if len < 3.0 {
                return None;
            }
            // From a square and a half out to three: past the junction's pool.
            (3..=6).find_map(|h| {
                let t = h as f32 * 0.5 / len;
                let (x, y) = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
                if x < 0.0 || y < 0.0 || x >= nx as f32 || y >= ny as f32 {
                    return None;
                }
                let k = y as usize * nx + x as usize;
                (wet_sq[k] && !p.items.iter().any(|it| it.kind == "drain" && it.x as usize == k % nx && it.y as usize == k / nx)).then_some(k)
            })
        });
        if let Some(k) = run {
            p.put(Item::new("grille", "iron grille across the channel", k % nx, k / nx, 1, 1, 0, false, 0.0, None));
            met.push(*j);
        }
    }
    Some(p)
}

/// The dry floor along every wall of a sewer (squares): sewage lies this far from a wall or more.
/// `app/src/render/underField.ts` paints the channel by the same rule (`WALKWAY` there).
const WALKWAY: f64 = 0.9;
/// How finely the walls are followed (squares; `WALL_POINT` there).
const WALL_POINT: f64 = 0.1;

/// Which squares' middles lie in the channel: on a line's floor, at least `WALKWAY` from every wall
/// of it. The walls (as `sewerWalls` there) are each line's outline where no other line covers it, and
/// the edges of the band round floor where a line is cut off; `SEWER_RIM` squares past the section, so
/// the two sides of a border read the same (a passage is no wall). `beyond`: the rim's floor.
fn channel(p: &Plan, nx: usize, ny: usize, beyond: &[bool]) -> Vec<bool> {
    let rim = SEWER_RIM;
    let pad = rim as i64;
    let (across, down) = (nx + 2 * rim, ny + 2 * rim);
    let mut near = vec![false; across * down];
    let mut mark = |i: usize, j: usize| {
        for b in j.saturating_sub(1)..=(j + 1).min(down - 1) {
            for a in i.saturating_sub(1)..=(i + 1).min(across - 1) {
                near[b * across + a] = true;
            }
        }
    };
    for j in 0..down {
        for i in 0..across {
            let inside = (rim..rim + nx).contains(&i) && (rim..rim + ny).contains(&j);
            if if inside { p.cells[(j - rim) * nx + i - rim] >= 0 } else { beyond[j * across + i] } {
                mark(i, j);
            }
        }
    }
    let lines: Vec<[f64; 5]> = p.paths.iter().map(|l| l.map(f64::from)).collect();
    // How far (x, y) is past a line's reach (below 0 inside).
    let off = |l: &[f64; 5], x: f64, y: f64| {
        let (dx, dy) = (l[2] - l[0], l[3] - l[1]);
        let t = (((x - l[0]) * dx + (y - l[1]) * dy) / (dx * dx + dy * dy).max(1e-9)).clamp(0.0, 1.0);
        let (ex, ey) = (x - l[0] - t * dx, y - l[1] - t * dy);
        crate::core::sqrt(ex * ex + ey * ey) - l[4]
    };
    // `off(l, x, y) < c` (`<= c` with `or_eq`), bit for bit: the square root only where the
    // squared distance is within rounding of `(l[4] + c)²`.
    let off_below = |l: &[f64; 5], x: f64, y: f64, c: f64, or_eq: bool| {
        let r = l[4] + c;
        if r > 1e-6 * (l[4].abs() + c.abs()) {
            let (dx, dy) = (l[2] - l[0], l[3] - l[1]);
            let t = (((x - l[0]) * dx + (y - l[1]) * dy) / (dx * dx + dy * dy).max(1e-9)).clamp(0.0, 1.0);
            let (ex, ey) = (x - l[0] - t * dx, y - l[1] - t * dy);
            let (e2, r2) = (ex * ex + ey * ey, r * r);
            if e2 < r2 * (1.0 - 1e-7) {
                return true;
            }
            if e2 > r2 * (1.0 + 1e-7) {
                return false;
            }
        }
        let o = off(l, x, y);
        if or_eq { o <= c } else { o < c }
    };
    // The lines within reach of each square.
    let mut cover: Vec<Vec<usize>> = vec![Vec::new(); across * down];
    for (n, l) in lines.iter().enumerate() {
        let m = l[4] + 1.0;
        let i0 = ((l[0].min(l[2]) - m).floor() as i64).max(-pad);
        let j0 = ((l[1].min(l[3]) - m).floor() as i64).max(-pad);
        let i1 = ((l[0].max(l[2]) + m).floor() as i64).min(nx as i64 + pad - 1);
        let j1 = ((l[1].max(l[3]) + m).floor() as i64).min(ny as i64 + pad - 1);
        for j in j0..=j1 {
            for i in i0..=i1 {
                if off_below(l, i as f64 + 0.5, j as f64 + 0.5, 0.75, true) {
                    cover[(j + pad) as usize * across + (i + pad) as usize].push(n);
                }
            }
        }
    }
    let square = |x: f64, y: f64| {
        let (i, j) = (x.floor() as i64 + pad, y.floor() as i64 + pad);
        (i >= 0 && j >= 0 && (i as usize) < across && (j as usize) < down).then(|| j as usize * across + i as usize)
    };
    // Squares with a wall within `WALKWAY` of their middle.
    let mut shore = vec![false; nx * ny];
    let mut wall = |x: f64, y: f64| {
        let i0 = ((x - WALKWAY - 0.5).ceil() as i64).max(0);
        let j0 = ((y - WALKWAY - 0.5).ceil() as i64).max(0);
        let i1 = ((x + WALKWAY - 0.5).floor() as i64).min(nx as i64 - 1);
        let j1 = ((y + WALKWAY - 0.5).floor() as i64).min(ny as i64 - 1);
        for j in j0..=j1 {
            for i in i0..=i1 {
                let (dx, dy) = (i as f64 + 0.5 - x, j as f64 + 0.5 - y);
                if dx * dx + dy * dy < WALKWAY * WALKWAY {
                    shore[j as usize * nx + i as usize] = true;
                }
            }
        }
    };
    for l in &lines {
        let (x0, y0, x1, y1, r) = (l[0], l[1], l[2], l[3], l[4]);
        // A point of a line's outline is a wall on the band and inside no line (its end circles' far halves are inside it).
        let mut outline = |x: f64, y: f64| {
            if let Some(k) = square(x, y)
                && near[k]
                && !cover[k].iter().any(|&o| off_below(&lines[o], x, y, -1e-3, false))
            {
                wall(x, y);
            }
        };
        let len = crate::core::sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
        if len > 1e-6 {
            let (ox, oy) = (-(y1 - y0) / len * r, (x1 - x0) / len * r);
            let along = (len / WALL_POINT).ceil() as usize;
            for a in 0..=along {
                let t = a as f64 / along as f64;
                let (x, y) = (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
                outline(x + ox, y + oy);
                outline(x - ox, y - oy);
            }
        }
        let tau = 2.0 * core::f64::consts::PI;
        let round = (tau * r / WALL_POINT).ceil() as usize;
        for a in 0..round {
            let t = a as f64 * tau / round as f64;
            let (c, s) = (libm::cos(t) * r, libm::sin(t) * r);
            outline(x0 + c, y0 + s);
            outline(x1 + c, y1 + s);
        }
    }
    // Where the band is cut off: each side of a near square against one that isn't.
    let steps = (1.0 / WALL_POINT).round() as usize;
    for j in 0..down - 1 {
        for i in 0..across - 1 {
            let k = j * across + i;
            for (other, ax, ay) in [(k + 1, 1.0, 0.0), (k + across, 0.0, 1.0)] {
                if near[k] == near[other] {
                    continue;
                }
                let (x, y) = if ax > 0.0 { ((i + 1) as f64 - pad as f64, j as f64 - pad as f64) } else { (i as f64 - pad as f64, (j + 1) as f64 - pad as f64) };
                let over = if near[k] { k } else { other };
                for a in 0..=steps {
                    let (px, py) = (x + ay * a as f64 / steps as f64, y + ax * a as f64 / steps as f64);
                    if cover[over].iter().any(|&o| off_below(&lines[o], px, py, 0.0, false)) {
                        wall(px, py);
                    }
                }
            }
        }
    }
    (0..nx * ny)
        .map(|k| {
            let (x, y) = ((k % nx) as f64 + 0.5, (k / nx) as f64 + 0.5);
            !shore[k] && cover[(k / nx + rim) * across + k % nx + rim].iter().any(|&o| off_below(&lines[o], x, y, 0.0, true))
        })
        .collect()
}
