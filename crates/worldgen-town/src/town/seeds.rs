//! A town plan's patch seeds (`plan_town`'s first phase): the plaza's rhombus, the spiral of
//! town and outskirts seeds, pairs mirrored across a river and a shore, and their Voronoi cells
//! (the town's relaxed twice; outskirts cells reaching past the outskirts dropped).

use super::*;

const GOLDEN: f64 = 2.399_963_229_728_653;

/// A patch's roll at a stage of the plan, from the per-patch streams' seed (`Seeds::pseed`).
#[inline]
pub(super) fn roll(pseed: u64, i: usize, stage: i64) -> f64 {
    unit(hash3(pseed, i as i64, stage, 0x9a7c))
}

/// What the rest of the plan reads of the seeding: the per-patch stream's seed (`roll`), the
/// patch spacing, the outskirts' radius, whether the plaza is the rhombus (face 0), the town's
/// patch count (its seeds first), every seed and its cell.
pub(super) struct Seeds {
    pub(super) pseed: u64,
    pub(super) spacing: f64,
    pub(super) r_out: f64,
    pub(super) rhombus: bool,
    pub(super) n_inner: usize,
    pub(super) total: usize,
    pub(super) sites: Vec<P>,
    pub(super) cells: Vec<Labeled>,
    /// (161) Each seed's: on the planned lattice.
    pub(super) lattice: Vec<bool>,
    /// (189) Each seed's heading (radians) its lots run with on the planned part (`TownPlan::frames`).
    pub(super) frames: Vec<f64>,
    /// (189) The middle the rings run round (the harbour's, round a bay; else the town's).
    pub(super) hub: P,
}

/// Seeds the patches of settlement `s` (urban radius `r`); draws the per-patch stream's seed
/// from `rng` (its first two draws). (161) A town planned (`planning`, 0-1: `town::planning`)
/// has the part of it beyond its grown core (all of it, planned throughout) seeded on a lattice
/// turned to `axis` (radians: its main road's way in), so its patches, and the streets between
/// them, are regular blocks; the lattice's seeds are never relaxed. (189) On `pattern` Rings or
/// Radial the planned part is seeded on rings round the middle instead (`ring_seeds`), beyond a
/// round grown core.
#[allow(clippy::too_many_arguments)]
pub(super) fn plant(site: &Site, s: &Settlement, r: f64, planning: f64, axis: f64, pattern: super::pattern::Pattern, rng: &mut Pcg32) -> Seeds {
    let pop = s.population as f64;
    let n_spiral = match s.tier {
        Tier::Town => (pop / 220.0).clamp(9.0, 26.0),
        _ => (pop / 420.0).clamp(12.0, 110.0),
    } as usize;
    // Per-patch random streams: a roll depends only on (settlement, patch, stage), so a
    // change in one patch never reshuffles the rest.
    let pseed = rng.next_u32() as u64 | (rng.next_u32() as u64) << 32;
    let roll = |i: usize, stage: i64| self::roll(pseed, i, stage);
    let spacing = r * crate::core::sqrt(std::f64::consts::PI / n_spiral as f64);
    let r_edge = r * crate::core::sqrt((n_spiral as f64 + 0.5) / n_spiral as f64);
    // Outskirts: seed radius grows linearly with the index, so patches (and the fields cut
    // from them) grow larger away from town; cells reaching past `r_out` are dropped, which
    // leaves an organic edge instead of a circle.
    let n_outer = ((n_spiral as f64 * 1.6) as usize).max(12);
    let r_out = OUTSKIRTS * r;
    // (Its edge, further out along easy ground than up a hillside.)
    let reach = super::reach::Reach::of(site, r_edge);
    // (0.68 cities) A castrum: its blocks each way from the two main streets' crossing and their size; its edge is
    // that rectangle's.
    let castrum = (pattern == super::pattern::Pattern::Castrum).then(|| super::pattern::castrum(1.04 * r_edge, spacing, roll(0, 8)));
    let (gu, gv) = ([libm::cos(axis), libm::sin(axis)], [-libm::sin(axis), libm::cos(axis)]);
    let edge = |p: P| match castrum {
        Some((n, g)) => {
            let l = len(p).max(1e-9);
            (n[0] as f64 * g[0] * l / dot(p, gu).abs().max(1e-9)).min(n[1] as f64 * g[1] * l / dot(p, gv).abs().max(1e-9))
        }
        None => r_edge * reach.toward(p),
    };
    let most = 1.32 * r_edge;
    let step = (r_out - r_edge) / n_outer as f64;
    // The plaza: a seed at the centre ringed by four at half-diagonals s and L, so the
    // centre's cell is an s × L rectangle (watabou's market square).
    let polar = |d: f64, a: f64| [d * libm::cos(a), d * libm::sin(a)];
    let pa = roll(0, 1) * std::f64::consts::TAU;
    // (Each side √¾ of what it was: squares about three quarters of the old area.)
    let plaza_s = spacing * 0.866 * (0.55 + 0.25 * roll(0, 2));
    let plaza_l = plaza_s * (1.0 + 0.5 * roll(0, 3));
    let rhombus = !site.near_river([0.0, 0.0], plaza_l);
    let linear = pattern == super::pattern::Pattern::Linear && super::planning::core_line(planning).is_some();
    let (lu, ld) = ((1.1 * spacing).clamp(220.0, 380.0), (0.5 * spacing).clamp(100.0, 150.0));
    // (Linear: no grown core on the high street, which runs right through the town; along a river
    // it runs beside it, on the town's middle's bank, a frontage row's depth off the bank, never
    // down the channel: `beside`. The market square on it, `c0` its point nearest the middle.)
    let beside = if linear { beside_river(site, r, axis, ld) } else { None };
    let c0 = beside.map_or([0.0, 0.0], |b| b.0);
    let rhombus = if linear { !site.near_river(c0, plaza_l) } else { rhombus };
    // (Castrum: the market is one of the four blocks at the crossing.)
    let forum = castrum.map(|(_, g)| {
        let q = (roll(0, 10) * 4.0) as i64;
        add(mul(gu, 0.5 * g[0] * (1 - 2 * (q % 2)) as f64), mul(gv, 0.5 * g[1] * (1 - 2 * (q / 2)) as f64))
    });
    let rhombus = forum.map_or(rhombus, |f| !site.wet(f) && !site.near_river(f, 0.8 * spacing));
    // (161) The grown core: the side of a line across the town (`planning::core_line`), the
    // planned quarter beyond it, which way out rolled (along or across the lattice); and the
    // lattice: square blocks, or (half the towns) blocks drawn out along the axis, avenues
    // between them.
    let line = super::planning::core_line(planning);
    let out = axis + std::f64::consts::FRAC_PI_2 * (roll(0, 9) * 4.0).floor();
    let out = [libm::cos(out), libm::sin(out)];
    // (189: on rings, the grown core is round, a little wider the less planned the town.)
    let ringed = pattern.polar() && line.is_some();
    // (189) Rings round a bay: arcs round its harbour (`pattern::harbour`), the core by it. Linear:
    // the lattice a band of blocks along the high street (`axis`), a frontage row and a back row
    // each side, the rest grown.
    let hub = if ringed && pattern == super::pattern::Pattern::Rings { super::pattern::harbour(site, r) } else { None };
    let o = hub.unwrap_or([0.0, 0.0]);
    let core_r = match line {
        Some(t) if t >= 0.0 => r_edge * (0.5 - 0.25 * (planning - super::planning::MIXED) / (super::planning::PLANNED - super::planning::MIXED)),
        _ => 0.0,
    };
    // (Radial: a narrower core, the spokes fanning out from near the market square.)
    let core_r = if pattern == super::pattern::Pattern::Radial { 0.6 * core_r } else { core_r };
    let gv0 = [-libm::sin(axis), libm::cos(axis)];
    let grown = |p: P| if ringed { len(sub(p, o)) < core_r } else if linear { dot(sub(p, c0), gv0).abs() > 2.0 * ld } else { line.is_none_or(|t| dot(p, out) < t * r_edge) };
    let aspect = if roll(0, 7) < 0.5 { 1.0 + 0.15 * roll(0, 8) } else { 1.4 + 0.6 * roll(0, 8) };
    let (gx, gy) = if let Some((_, g)) = castrum { (g[0], g[1]) } else if linear { (lu, ld) } else { (spacing * crate::core::sqrt(aspect), spacing / crate::core::sqrt(aspect)) };
    // (Planned throughout: the market square is the lattice's middle block.)
    // (Linear: the square's ring seeds off the high street, a quarter turn about, so it runs in at
    // one corner of the square and out at the other between their blocks, never through one.)
    let (pa, plaza_s, plaza_l) = if linear {
        (axis + std::f64::consts::FRAC_PI_4, plaza_s, plaza_s)
    } else if !ringed && line.is_some_and(|t| t < 0.0) {
        (axis, gx, gy)
    } else {
        (pa, plaza_s, plaza_l)
    };
    // (189) The rings' depth and the blocks' length along them (ft): Rings long blocks between
    // close rings, two lots deep (a ring street's houses back to back with the next's), Radial
    // long blocks out from the middle between many spokes.
    let (dr, w) = if pattern == super::pattern::Pattern::Rings {
        let dr = (0.6 * spacing).clamp(110.0, 170.0);
        (dr, 2.2 * dr)
    } else {
        // (No wider than two rows of lots back to back, so no block is left green inside.)
        let w = (0.5 * spacing).clamp(100.0, 150.0);
        ((1.6 * spacing).max(3.0 * w), w)
    };
    // (Where the first ring's blocks start: the grown core's edge, else just past the market
    // square; the rings fitted between there and the town's edge, the last along it.)
    let start = if core_r > 0.0 { core_r } else if rhombus { plaza_l + 0.45 * spacing } else { 0.35 * spacing };
    let dr = (r_edge - start).max(1.0) / crate::core::round((r_edge - start) / dr).max(1.0);
    let g = if ringed { dr.min(w) } else { gx.min(gy) };
    let block = if ringed { dr * w } else { gx * gy };
    // (Seed, fixed, on the lattice.)
    let mut seeds: Vec<(P, bool, bool)> = Vec::new();
    if let Some(f) = forum.filter(|_| rhombus) {
        seeds.push((f, true, true));
    } else if rhombus {
        let h = std::f64::consts::FRAC_PI_2;
        seeds.push((c0, true, false));
        for (d, a) in [(plaza_s, pa), (plaza_l, pa + h), (plaza_s, pa + 2.0 * h), (plaza_l, pa + 3.0 * h)] {
            seeds.push((add(c0, polar(d, a)), true, false));
        }
    }
    // (161) The shore's points, wanted by the lattice before the shore's seed pairs (below).
    let shore = shore_points(site, 0.5 * spacing, r_out * 1.1);
    // (Each lattice seed's mirror across the water, if it has one: their seeds' index pairs.)
    let mut partner: Vec<(usize, usize)> = Vec::new();
    if line.is_some() {
        let jit = (0.12 * (1.0 - planning) / (1.0 - super::planning::MIXED)).max(0.01) * spacing;
        // (Linear: a third of that, the high street and its rows straight.)
        let jit = if castrum.is_some() { 0.002 * spacing } else if linear { (jit / 3.0).max(0.01 * spacing) } else { jit };
        let k = (most / gx.min(gy)) as i64 + 1;
        // The lattice holds up to the water: a block by a river or the shore is clipped to the
        // bank by a mirror seed across it (the edge between them on the water's line), never
        // dropped for an odd patch. By a river, the town's middle's side keeps its lattice and
        // the far bank's band is its mirror; by the shore, a mirror stands in the water.
        let band = 0.75 * spacing;
        let mut cands: Vec<P> = Vec::new();
        if ringed {
            cands = ring_seeds(pseed, start, most + len(o), dr, w, axis, jit, pattern == super::pattern::Pattern::Rings).into_iter().map(|p| add(p, o)).collect();
        } else {
            // (Linear: the rows half a block off the high street, so it runs between them.)
            let (ky, half) = if linear { (2, 0.5) } else { (k, if castrum.is_some() { 0.5 } else { 0.0 }) };
            for ix in -k..=k {
                for iy in -ky..ky + if linear { 0 } else { 1 } {
                    let mut sr = Pcg32::new(hash2(pseed, ix, iy ^ 0x1a77), 67);
                    let (ja, j) = (sr.range(0.0, std::f64::consts::TAU), sr.range(0.0, jit));
                    // (Linear: the market square where a cross lane meets the high street.)
                    let p = add(add(add(c0, mul(gu, (ix as f64 + half) * gx)), mul(gv, (iy as f64 + half) * gy)), [j * libm::cos(ja), j * libm::sin(ja)]);
                    // (Beside a river: nothing of the band on the river's side of its frontage row.)
                    if beside.is_some_and(|(_, n, bank)| dot(sub(p, c0), n) > bank - 0.25 * gy) {
                        continue;
                    }
                    cands.push(p);
                }
            }
        }
        let mut pts: Vec<(P, Option<P>)> = Vec::new();
        {
            for p in cands {
                if len(p) >= edge(p) || grown(p) || seeds.iter().any(|(q, fixed, _)| *fixed && dist(*q, p) < 0.5 * g) {
                    continue;
                }
                if site.near_river(p, band) {
                    let Some(&(a, b, hw)) = site.river.iter().min_by(|x, y| seg_dist(p, x.0, x.1).total_cmp(&seg_dist(p, y.0, y.1))) else { continue };
                    let t = sub(b, a);
                    let tl = len(t);
                    if tl < 1e-9 {
                        continue;
                    }
                    let n = [-t[1] / tl, t[0] / tl];
                    let (sp, so) = (dot(sub(p, a), n), dot(mul(a, -1.0), n));
                    let m = sub(p, mul(n, 2.0 * sp));
                    if sp.abs() < hw + 0.2 * spacing {
                        // (A seed on the channel: its block split by the river, a half on each bank.)
                        let c = sub(p, mul(n, sp));
                        let d = hw + 0.15 * g;
                        pts.push((add(c, mul(n, d)), Some(sub(c, mul(n, d)))));
                    } else if (sp > 0.0) == (so > 0.0) {
                        pts.push((p, Some(m)));
                    } else {
                        // (The far bank's: kept unless a mirror stands there.)
                        pts.push((p, None));
                    }
                    continue;
                }
                if site.wet(p) {
                    continue;
                }
                let near_shore = shore.iter().filter(|(q, _)| dist(*q, p) < band).min_by(|x, y| dist(x.0, p).total_cmp(&dist(y.0, p)));
                let m = near_shore.map(|&(q, n)| sub(p, mul(n, 2.0 * dot(sub(p, q), n)))).filter(|&m| site.wet(m));
                pts.push((p, m));
            }
        }
        // (A lattice seed hard by another's mirror gives way to it.)
        let mirrors: Vec<P> = pts.iter().filter_map(|x| x.1).collect();
        for (p, m) in pts {
            if mirrors.iter().any(|q| dist(*q, p) < 0.55 * g) {
                continue;
            }
            seeds.push((p, false, true));
            if let Some(m) = m {
                partner.push((seeds.len() - 1, seeds.len()));
                seeds.push((m, false, true));
            }
        }
    }
    // (Castrum: a row of fields' seeds outside its edge, each across from a block's, so the wall runs straight.)
    if let Some((n, g)) = castrum {
        for ix in -n[0] - 1..=n[0] {
            for iy in -n[1] - 1..=n[1] {
                let p = add(mul(gu, (ix as f64 + 0.5) * g[0]), mul(gv, (iy as f64 + 0.5) * g[1]));
                let outside = ix < -n[0] || ix >= n[0] || iy < -n[1] || iy >= n[1];
                if outside && !site.wet(p) && !site.near_river(p, 0.75 * spacing) {
                    seeds.push((p, true, false));
                }
            }
        }
    }
    for i in 0..n_spiral + n_outer {
        if rhombus && i < 5 && !linear {
            continue;
        }
        let mut sr = Pcg32::new(hash2(pseed, i as i64, 0x5eed), 61);
        let (rad, local) = if i < n_spiral {
            (r * crate::core::sqrt((i as f64 + 0.5) / n_spiral as f64), spacing)
        } else {
            let rad = r_edge + ((i - n_spiral) as f64 + 0.5) * step;
            (rad, crate::core::sqrt(std::f64::consts::TAU * rad * step))
        };
        let a = i as f64 * GOLDEN + sr.range(-0.3, 0.3);
        let e = edge([libm::cos(a), libm::sin(a)]);
        let rad = if i < n_spiral { rad * e / r_edge } else { e + (rad - r_edge) * (r_out - e) / (r_out - r_edge) };
        let j = sr.range(0.0, 0.3 * local);
        let ja = sr.range(0.0, std::f64::consts::TAU);
        let p = [rad * libm::cos(a) + j * libm::cos(ja), rad * libm::sin(a) + j * libm::sin(ja)];
        if castrum.is_some_and(|(n, g)| dot(p, gu).abs() < (n[0] as f64 + 1.3) * g[0] && dot(p, gv).abs() < (n[1] as f64 + 1.3) * g[1]) {
            continue;
        }
        // (161: the planned quarter's seeds are the lattice's.)
        if i < n_spiral && !grown(p) {
            continue;
        }
        // (Linear: none on its market square, wherever on the high street it is.)
        if linear && rhombus && dist(p, c0) < plaza_l + 0.3 * spacing {
            continue;
        }
        // Near a river, seeds come in mirrored pairs across the channel instead (below).
        if site.near_river(p, 0.6 * spacing) {
            continue;
        }
        seeds.push((p, false, false));
    }
    // River: pairs of seeds mirrored across the centreline put a patch edge on the channel,
    // so blocks end at quays along it instead of losing buildings to the water one by one.
    for (c, t, hw) in river_samples(site, 0.9 * spacing, r_out * 1.1) {
        let n = [-t[1], t[0]];
        let off = hw + 0.45 * spacing;
        // (Not where the lattice meets the river: its mirrors put the edge on the channel.)
        if seeds.iter().any(|(p, _, lat)| *lat && dist(*p, c) < hw + 0.8 * spacing) {
            continue;
        }
        for q in [add(c, mul(n, off)), sub(c, mul(n, off))] {
            if !seeds.iter().any(|(p, fixed, _)| *fixed && dist(*p, q) < 0.4 * spacing) {
                seeds.push((q, true, false));
            }
        }
    }
    // Coast and lake shore: like the river, mirrored seed pairs across the shoreline put a
    // patch edge on it, so blocks line the water with a quay instead of straddling it.
    let mut shore_used: Vec<P> = Vec::new();
    for &(q, n) in &shore {
        if shore_used.iter().any(|u| dist(*u, q) < 0.85 * spacing) || site.near_river(q, 0.6 * spacing) || seeds.iter().any(|(p, _, lat)| *lat && dist(*p, q) < 0.85 * spacing) {
            continue;
        }
        shore_used.push(q);
        seeds.push((sub(q, mul(n, 0.45 * spacing)), true, false));
        seeds.push((add(q, mul(n, 0.45 * spacing)), true, false));
    }
    // (Lattice seeds kept, and their partners' indices with them.)
    let mut keep: Vec<bool> = seeds.iter().map(|(p, fixed, lat)| *fixed || *lat || shore_used.iter().all(|u| dist(*u, *p) > 0.55 * spacing)).collect();
    // (A lattice block left a sliver or a small triangle beside the water or the square gives its
    // ground to its neighbours: its seed, and its mirror, dropped.)
    if line.is_some() {
        let pos: Vec<P> = seeds.iter().map(|x| x.0).collect();
        let first = voronoi(&pos, &circle([0.0, 0.0], r_out * 1.3, 48));
        for i in 0..seeds.len() {
            let c = &first[i].pts;
            if !seeds[i].2 || c.len() < 3 || len(seeds[i].0) >= edge(seeds[i].0) || site.wet(seeds[i].0) {
                continue;
            }
            let a = area(c).abs();
            let corners = (0..c.len()).filter(|&k| {
                let (p, q, r) = (c[(k + c.len() - 1) % c.len()], c[k], c[(k + 1) % c.len()]);
                let (d1, d2) = (sub(q, p), sub(r, q));
                len(d1) > 0.15 * g && len(d2) > 0.15 * g && libm::atan2(cross(d1, d2), dot(d1, d2)).abs() > 15f64.to_radians()
            }).count();
            if a < 0.3 * block || (corners <= 3 && a < 0.6 * block) {
                keep[i] = false;
                for &(x, y) in &partner {
                    if x == i {
                        keep[y] = false;
                    } else if y == i {
                        keep[x] = false;
                    }
                }
            }
        }
    }
    let mut k = 0;
    seeds.retain(|_| {
        k += 1;
        keep[k - 1]
    });
    // (0.68 cities) A citadel's rock (`lod::knolls`), a great tree: one patch round it to just past its foot,
    // between six others.
    if let Some((at, foot)) = site.set_apart() {
        let toward = libm::atan2(-at[1], -at[0]);
        let round: Vec<P> = (0..6).map(|k| toward + k as f64 * std::f64::consts::FRAC_PI_3).map(|t| add(at, mul([libm::cos(t), libm::sin(t)], 2.0 * (foot + 16.0)))).collect();
        let square: Vec<P> = seeds.iter().take(if rhombus { 5 } else { 0 }).map(|x| x.0).collect();
        let round: Vec<P> = round.into_iter().filter(|p| !site.wet(*p) && !site.near_river(*p, 0.3 * spacing) && site.cliff.as_ref().is_none_or(|c| c.behind(*p) > 0.3 * spacing) && square.iter().all(|q| dist(*p, *q) > 0.5 * spacing)).collect();
        let mut k = 0;
        seeds.retain(|x| {
            k += 1;
            k <= square.len() || (dist(x.0, at) > 0.9 * spacing && round.iter().all(|p| dist(x.0, *p) > 0.6 * spacing))
        });
        seeds.extend(std::iter::once(at).chain(round).map(|p| (p, true, false)));
    }
    // Inner (city) seeds first.
    // (A citadel's neighbours all of them: the wall goes round them, not round its rock.)
    let by_rock = |p: P| site.set_apart().is_some_and(|(at, foot)| dist(p, at) < 2.0 * (foot + 16.0) + 1.0);
    let (inner_seeds, outer_seeds): (Vec<_>, Vec<_>) = seeds.into_iter().partition(|(p, _, _)| len(*p) < edge(*p) || by_rock(*p));
    let n_inner = inner_seeds.len();
    let seeds: Vec<(P, bool, bool)> = inner_seeds.into_iter().chain(outer_seeds).collect();
    let total = seeds.len();
    let mut sites: Vec<P> = seeds.iter().map(|x| x.0).collect();
    let fixed_seed: Vec<bool> = seeds.iter().map(|x| x.1 || x.2).collect();
    // (Planned throughout: the blocks by the water and the plaza's ring are cut as the lattice's.)
    let all = line.is_some_and(|t| t < 0.0);
    let lattice: Vec<bool> = seeds.iter().map(|x| x.2 || (all && x.1)).collect();
    // (189: on rings, a block's lots run along its ring (Rings) or out from the middle (Radial).)
    let turn = if pattern == super::pattern::Pattern::Rings { std::f64::consts::FRAC_PI_2 } else { 0.0 };
    let frames: Vec<f64> = seeds.iter().map(|x| if ringed { libm::atan2(x.0[1] - o[1], x.0[0] - o[0]) + turn } else { axis }).collect();
    // (Linear: a point on its high street, `hub`.)
    let o = if linear { c0 } else { o };
    let boundary = circle([0.0, 0.0], r_out * 1.3, 48);
    let mut cells = voronoi(&sites, &boundary);
    for _ in 0..2 {
        for i in 0..n_inner {
            if cells[i].pts.len() >= 3 && !fixed_seed[i] {
                sites[i] = centroid(&cells[i].pts);
            }
        }
        cells = voronoi(&sites, &boundary);
    }
    // On steep ground its blocks stand in rows along the slope, one above another, so the streets
    // between them run level.
    if super::reach::in_rows(site, &mut sites[..n_inner], &fixed_seed, spacing) {
        cells = voronoi(&sites, &boundary);
    }
    // (189) On Rings, the corners near a line between rings drawn onto it (as far as planned:
    // half the way at the least, all of it planned throughout), so the ring streets run round
    // the middle, not zigzagging between rings of blocks of unlike counts (never by the river
    // or on the water, whose banks the cells keep). A corner moves the same in every cell it is
    // on (a function of where it is).
    if ringed && pattern == super::pattern::Pattern::Rings {
        let strict = 0.5 + 0.5 * ((planning - super::planning::MIXED) / (1.0 - super::planning::MIXED)).clamp(0.0, 1.0);
        // (Round a harbour, the arcs drawn on firmly, so they read along the bay.)
        let strict = if hub.is_some() { strict.max(0.85) } else { strict };
        // (Round a harbour: not by the shore either, whose quays trace it, nor near the town's
        // edge, which no ring follows there.)
        let by_shore = |p: P| hub.is_some() && (len(p) > r_edge - 0.5 * dr || shore.iter().any(|(q, _)| dist(*q, p) < 0.4 * dr));
        for c in cells.iter_mut() {
            for p in c.pts.iter_mut() {
                let l = len(sub(*p, o));
                let k = crate::core::round((l - start) / dr);
                let rk = start + k * dr;
                if k >= 0.0 && (rk < r_edge - 1.0 || hub.is_some()) && (l - rk).abs() < 0.3 * dr && l > 1e-9 && !site.near_river(*p, 0.35 * dr) && !site.wet(*p) && !by_shore(*p) {
                    *p = add(o, mul(sub(*p, o), (l + strict * (rk - l)) / l));
                }
            }
        }
    }
    for c in cells.iter_mut().skip(n_inner) {
        // (Its fields too reach further over easy ground, never past the ground laid for them.)
        if c.pts.iter().any(|p| len(*p) > r_out * (0.35 + 0.65 * reach.toward(*p)).min(1.04)) {
            *c = Labeled { pts: Vec::new(), labels: Vec::new() };
        }
    }
    Seeds { pseed, spacing, r_out, rhombus, n_inner, total, sites, cells, lattice, frames, hub: o }
}

/// (189) Where a Linear town's high street runs, along `axis`, if the river it stands by runs
/// that way too (its nearest piece within 0.9 `r`, within 25 deg of it): beside it on the bank the
/// town's middle is on, the river's half width and a frontage row (`gy`) off its line, or where
/// it is if farther. The high street's point nearest the middle, the way across to the river
/// (unit), and the river's bank's distance that way from that point.
fn beside_river(site: &Site, r: f64, axis: f64, gy: f64) -> Option<(P, P, f64)> {
    let (a, b, hw) = site.river.iter().copied().filter(|&(a, b, _)| seg_dist([0.0, 0.0], a, b) < 0.9 * r && dist(a, b) > 1.0).min_by(|x, y| {
        seg_dist([0.0, 0.0], x.0, x.1).total_cmp(&seg_dist([0.0, 0.0], y.0, y.1))
    })?;
    let t = mul(sub(b, a), 1.0 / dist(a, b));
    let u = [libm::cos(axis), libm::sin(axis)];
    if dot(t, u).abs() < libm::cos(25f64.to_radians()) {
        return None;
    }
    // (`n` across from the middle towards the river; `sd` the middle's distance from its line.)
    let mut n = [-u[1], u[0]];
    let sd = dot(sub(a, [0.0, 0.0]), n);
    if sd < 0.0 {
        n = mul(n, -1.0);
    }
    let sd = sd.abs();
    let want = hw + 1.05 * gy;
    let c0 = if sd < want { mul(n, sd - want) } else { [0.0, 0.0] };
    Some((c0, n, sd.max(want) - hw))
}

/// (189) The planned part's seeds on rings round the middle, from `start` out to `r_edge`: rings
/// `dr` apart, on each the seeds about `w` apart (their count doubled as the rings widen, so the
/// spokes between them run on out), turned so a spoke runs along `axis`, each jittered up to
/// `jit` (from `pseed`, by ring and place). The cells between are blocks with ring streets on
/// their long sides (`rings`), or with spokes on theirs.
#[allow(clippy::too_many_arguments)]
fn ring_seeds(pseed: u64, start: f64, r_edge: f64, dr: f64, w: f64, axis: f64, jit: f64, rings: bool) -> Vec<P> {
    let tau = std::f64::consts::TAU;
    let mut out = Vec::new();
    let mut n = ((tau * (start + 0.5 * dr) / w) as usize).max(if rings { 6 } else { 8 });
    for k in 0.. {
        let rho = start + (k as f64 + 0.5) * dr;
        if rho >= r_edge {
            break;
        }
        while tau * rho / n as f64 > 1.45 * w {
            n *= 2;
        }
        for i in 0..n {
            let mut sr = Pcg32::new(hash2(pseed, k as i64, i as i64 ^ 0x2a11_0000), 67);
            let (ja, j) = (sr.range(0.0, tau), sr.range(0.0, jit));
            let a = axis + tau * (i as f64 + 0.5) / n as f64;
            out.push([rho * libm::cos(a) + j * libm::cos(ja), rho * libm::sin(a) + j * libm::sin(ja)]);
        }
    }
    out
}
