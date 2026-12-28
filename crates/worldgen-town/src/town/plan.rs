//! Town plans: road ends and directions, Voronoi patches, `TownPlan` and `plan_town`.

use super::*;
use crate::lod::signature::Signature;
pub(super) use crate::t0::radii::OUTSKIRTS;

/// What a settlement is laid out from: its ground (`Site`), where its roads arrive (local
/// coords: the road ends and passes near it), and its random stream.
pub(super) fn prepare<'a>(world: &World, t0: &'a T0, index: usize) -> (Site<'a>, Vec<(P, u8)>, Pcg32) {
    let s = settlement(t0, index).expect("layout of a settlement");
    let center = [s.x, s.y];
    let lattice = world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1));
    let site = Site::new(world, t0, center, lattice, reach(s) + 500.0, river_pieces(t0, center, reach(s) + 500.0), world.params().sea_level_ft);
    let rng = Pcg32::new(hash2(world.stream("town"), rng_key(t0, index), s.seed as i64), 31);
    (site, ends_of(t0, index), rng)
}

/// Where the roads reaching settlement `index` come in (local ft from its centre), with their
/// class: one added by hand meets its own link (a town's at its edge); no network road comes so
/// near it.
pub(crate) fn ends_of(t0: &T0, index: usize) -> Vec<(P, u8)> {
    let s = settlement(t0, index).expect("layout of a settlement");
    let center = [s.x, s.y];
    let r = urban_radius(s.tier, s.population);
    let track = index.checked_sub(t0.settlements.len()).and_then(|poi| t0.made.iter().find(|m| m.poi == poi)).and_then(|m| m.track.first());
    match track {
        Some(&a) => vec![(sub(a, center), crate::t0::made::link_class(s.tier) as u8)],
        None => road_ends(t0, center, r, road_trim_radius(s.tier, s.population)),
    }
}

/// A town's plan (kept by `wards::plan`), without building it; `None` for a village or a site.
pub(super) fn town_plan(world: &World, t0: &T0, index: usize) -> Option<Rc<TownPlan>> {
    let s = culture::settlement(world, t0, index).filter(|s| s.tier >= Tier::Town)?;
    Some(wards::plan(world, t0, index, s.culture, || {
        let (site, road_ends, mut rng) = prepare(world, t0, index);
        plan_for(world, t0, index, &site, &s, urban_radius(s.tier, s.population), &road_ends, &mut rng)
    }))
}

/// (Roadmap 7, 183) `plan_town` from the road ends town `index`'s ward edit was made on
/// (`frozen_ends`), else from where the roads come in now (`now`, local ft). The roads come in
/// since then are joined to it as it is built (`rejoined`).
#[allow(clippy::too_many_arguments)]
pub(super) fn plan_for(world: &World, t0: &T0, index: usize, site: &Site, s: &Settlement, r: f64, now: &[(P, u8)], rng: &mut Pcg32) -> TownPlan {
    let planning = super::planning::of(world, t0, index, s);
    // (189) Its street pattern: as set, else as its ward edit was made on, else as its land and
    // culture pick.
    let set = super::pattern::override_in(&world.file.edits, t0, index);
    let frozen = || frozen_edit(world, t0, index).and_then(|e| e.pattern.as_deref()).and_then(super::pattern::Pattern::parse);
    let pattern = set.or_else(frozen).unwrap_or_else(|| super::pattern::auto(site, s, r, planning));
    let laid = pattern.laid(planning, set.is_some());
    let known = super::signature::of(world, t0, index);
    match frozen_ends(world, t0, index) {
        Some((was, heading)) => plan_town(site, s, r, &was, Some(&heading), planning, laid, pattern, known, rng),
        None => plan_town(site, s, r, now, None, planning, laid, pattern, known, rng),
    }
}

/// (183) `plan` with the roads of `now` joined to its gates (`rejoin`), those put in by `wall` (the
/// edit it is built with) among them.
pub(super) fn rejoined(plan: &TownPlan, site: &Site, now: &[(P, u8)], wall: Option<&crate::world::WallEdit>, frozen_roads: usize) -> TownPlan {
    let mut p = plan.clone();
    rejoin(&mut p, site, now, wall.unwrap_or(&crate::world::WallEdit::default()), frozen_roads);
    p
}

/// How far a road's end may have moved and still be the same road (ft).
const MATCH_FT: f64 = 250.0;

/// The roads of `now` that came in since `plan` was planned meet its nearest gate (the plan's
/// not taken out, or one put in by hand in `wall`: its way in, then, no way out of its own); the
/// ends that moved under `MATCH_FT` start there. Those gone stay as planned.
fn rejoin(plan: &mut TownPlan, site: &Site, now: &[(P, u8)], wall: &crate::world::WallEdit, frozen_roads: usize) {
    let mut used = vec![false; now.len()];
    // (The two ends made up for a town frozen with no road are no roads: no road joins them.)
    let made_up = if frozen_roads == 0 { plan.ends.len() } else { 0 };
    // The nearest pairs first, over all of them (ties by index, so the order of the roads is no matter).
    let mut pairs: Vec<(f64, usize, usize)> = (made_up..plan.ends.len()).flat_map(|k| (0..now.len()).map(move |j| (k, j))).map(|(k, j)| (dist(now[j].0, plan.ends[k].0), k, j)).filter(|p| p.0 <= MATCH_FT).collect();
    pairs.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)).then(a.2.cmp(&b.2)));
    let mut done = vec![false; plan.ends.len()];
    for (d, k, j) in pairs {
        if used[j] || done[k] {
            continue;
        }
        used[j] = true;
        done[k] = true;
        if d > 0.0 {
            plan.ends[k].0 = now[j].0;
            plan.heading_of[k] = site.road_heading(now[j].0);
        }
    }
    for (_, &(e, class)) in now.iter().enumerate().filter(|(j, _)| !used[*j]) {
        let heading = site.road_heading(e);
        // (The gate its approach reaches round the town, never through it: the shortest; none, it
        // stops where it ends, for a gate put in by hand to take it, `wallgates::way_out`.)
        let on_wall = |v: usize| plan.wall_runs.iter().any(|(chain, _, _)| chain.contains(&v));
        let taken_out = |v: usize| wall.gates_remove.iter().any(|c| c.v as usize == v);
        let hand = wall.gates_add.iter().map(|c| c.v as usize).filter(|&v| v < plan.mesh.pos.len() && on_wall(v));
        let gates: Vec<usize> = plan.gates.iter().copied().chain(hand).filter(|&v| !taken_out(v)).collect();
        let gate = gates
            .iter()
            .filter_map(|&g| {
                let curve = approach_curve(e, plan.mesh.pos[g], heading);
                let total: f64 = curve.windows(2).map(|w| dist(w[0], w[1])).sum();
                let n = (total / 15.0).ceil().max(1.0) as usize;
                let through = (0..=n).map(|j| point_along(&curve, total * j as f64 / n as f64).0).any(|p| {
                    dist(p, plan.mesh.pos[g]) >= 40.0 && !site.wet(p) && plan.town_faces.iter().any(|(bb, poly)| p[0] >= bb[0] && p[0] <= bb[2] && p[1] >= bb[1] && p[1] <= bb[3] && contains(poly, p))
                });
                (!through).then_some((total, g))
            })
            .min_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)))
            .map(|(_, g)| g);
        plan.ends.push((e, class));
        plan.heading_of.push(heading);
        plan.gate_of.push(gate);
    }
}

/// (183) The ward edit of town `index` that keeps the roads it was planned from: one standing on
/// the town where it is (the ward editor's, not a town laid out by hand).
fn frozen_edit<'a>(world: &'a World, t0: &T0, index: usize) -> Option<&'a crate::world::TownEdit> {
    if world.file.edits.towns.is_empty() {
        return None;
    }
    let e = world.file.edits.towns.get(&wards::key(index)).filter(|e| e.roads.is_some())?;
    let s = settlement(t0, index).filter(|s| s.tier >= Tier::Town)?;
    (dist(e.at, [s.x, s.y]) <= crate::world::TownEdit::SAME_AT_FT && !hand::is_hand(world, index)).then_some(e)
}

/// (183) The road ends (local ft, class) town `index` is planned from while its ward edit stands,
/// and the way each came in (`Site::road_heading` then).
pub(super) fn frozen_ends(world: &World, t0: &T0, index: usize) -> Option<(Vec<(P, u8)>, Vec<Option<P>>)> {
    let e = frozen_edit(world, t0, index)?;
    let roads = e.roads.as_deref().unwrap_or_default();
    Some((roads.iter().map(|r| ([r[0], r[1]], r[2] as u8)).collect(), roads.iter().map(|r| (r[3] != 0.0 || r[4] != 0.0).then_some([r[3], r[4]])).collect()))
}

/// (183) A hash of `frozen_ends` (0: none), for the caches of plans and layouts.
pub(super) fn frozen_fp(world: &World, t0: &T0, index: usize) -> u64 {
    let Some(e) = frozen_edit(world, t0, index) else { return 0 };
    let mut f = crate::core::hash::Fnv64::default();
    for r in e.roads.as_deref().unwrap_or_default() {
        for x in r {
            f.write(&x.to_le_bytes());
        }
    }
    for x in e.at {
        f.write(&x.to_le_bytes());
    }
    f.write(e.pattern.as_deref().unwrap_or("").as_bytes());
    f.finish() | 1
}

/// (183) The roads to keep in a new ward edit of town `index`, planned as `plan` (from the roads
/// as they come in: none kept yet): local ft, class, heading (none: 0, 0).
pub(super) fn ends_to_keep(t0: &T0, index: usize, plan: &TownPlan) -> Vec<[f64; 5]> {
    // (No road comes in: the two ends `plan_town` made up are no roads.)
    if ends_of(t0, index).is_empty() {
        return Vec::new();
    }
    plan.ends.iter().zip(&plan.heading_of).map(|((p, c), h)| [p[0], p[1], *c as f64, h.map_or(0.0, |h| h[0]), h.map_or(0.0, |h| h[1])]).collect()
}

/// (183) What a remake must find alike in a town whose ward edit keeps its roads, for the edits
/// made on it to follow it: its plan (patches, wards, gates, main streets, districts), not the
/// roads round it. None for any other layout.
pub(super) fn frozen_print(world: &World, t0: &T0, index: usize) -> Option<u64> {
    frozen_edit(world, t0, index)?;
    let plan = town_plan(world, t0, index)?;
    let mut f = crate::core::hash::Fnv64::default();
    for p in &plan.mesh.pos {
        f.write(&p[0].to_le_bytes());
        f.write(&p[1].to_le_bytes());
    }
    let text = format!("{:?}|{:?}|{:?}|{:?}|{}|{:?}", plan.mesh.faces, plan.ward, plan.gates, plan.paths, plan.walled, plan.quarters.iter().map(|(q, m)| (&q.name, m)).collect::<Vec<_>>());
    f.write(text.as_bytes());
    Some(f.finish() | 1)
}

/// Buildings with no way in: every point just outside their walls lies inside another
/// building (lot splitting can box one in). They become yards.
pub(super) fn drop_walled_in(l: &mut Layout) {
    const CELL: f64 = 80.0;
    let mut grid: FastMap<(i64, i64), Vec<usize>> = FastMap::default();
    for (k, b) in l.buildings.iter().enumerate() {
        let (x0, y0, x1, y1) = b.poly.iter().fold((f64::MAX, f64::MAX, f64::MIN, f64::MIN), |a, p| (a.0.min(p[0]), a.1.min(p[1]), a.2.max(p[0]), a.3.max(p[1])));
        for cy in crate::core::floor(y0 / CELL) as i64..=crate::core::floor(y1 / CELL) as i64 {
            for cx in crate::core::floor(x0 / CELL) as i64..=crate::core::floor(x1 / CELL) as i64 {
                grid.entry((cx, cy)).or_default().push(k);
            }
        }
    }
    let covered = |p: P, own: usize| {
        grid.get(&(crate::core::floor(p[0] / CELL) as i64, crate::core::floor(p[1] / CELL) as i64)).into_iter().flatten().any(|&k| k != own && l.buildings[k].structure == Structure::Roofed && contains(&l.buildings[k].poly, p))
    };
    let walled: Vec<bool> = (0..l.buildings.len())
        .map(|k| {
            let b = &l.buildings[k];
            if b.structure != Structure::Roofed {
                return false;
            }
            let c = centroid(&b.poly);
            let m = b.poly.len();
            // Points 3 ft outside each wall, at its quarters.
            (0..m).all(|e| {
                let (a, q) = (b.poly[e], b.poly[(e + 1) % m]);
                [0.25, 0.5, 0.75].iter().all(|&t| {
                    let p = lerp(a, q, t);
                    let d = sub(p, c);
                    covered(add(p, mul(d, 3.0 / len(d).max(1e-9))), k)
                })
            })
        })
        .collect();
    let mut k = 0;
    l.buildings.retain(|_| {
        k += 1;
        !walled[k - 1]
    });
}

/// Where roads arrive (local coords): the end of every road curve that stops at this
/// settlement (roads to towns are trimmed at the urban edge), with its road class. Roads that
/// pass by without ending are reported by direction at the urban edge (class 2).
fn road_ends(t0: &T0, center: P, r: f64, trim: f64) -> Vec<(P, u8)> {
    let mut out: Vec<(P, u8)> = Vec::new();
    let reach = (1.6 * r).max(1.1 * trim) + 200.0;
    for (ri, k) in t0.roads.segments_near([center[0] - reach, center[1] - reach, center[0] + reach, center[1] + reach], 0.0) {
        let rc = &t0.roads.roads[ri as usize];
        let n = rc.pts.len();
        for (kk, t) in [(0usize, 0.0), (n.saturating_sub(2), 1.0)] {
            if k as usize != kk {
                continue;
            }
            let e = sub(rc.eval(kk, t, 5.0, t0.cell_ft).p, center);
            if len(e) < 1.05 * trim + 50.0 && !out.iter().any(|(q, _)| dist(*q, e) < 1.0) {
                out.push((e, rc.class as u8));
            }
        }
    }
    if out.is_empty() {
        out = road_dirs(t0, center, r).into_iter().map(|p| (p, 2)).collect();
    }
    out
}

/// Directions roads come from: the nearest point of each road curve within reach, as a
/// local point on or near the urban edge.
fn road_dirs(t0: &T0, center: P, r: f64) -> Vec<P> {
    let reach = r * 1.6 + 200.0;
    let mut out: Vec<P> = Vec::new();
    for (ri, k) in t0.roads.segments_near([center[0] - reach, center[1] - reach, center[0] + reach, center[1] + reach], 0.0) {
        let rc = &t0.roads.roads[ri as usize];
        for j in 0..=8 {
            let p = sub(rc.eval(k as usize, j as f64 / 8.0, 20.0, t0.cell_ft).p, center);
            let d = len(p);
            if d < reach && d > r * 0.5 {
                // One entry per direction.
                let dir = mul(p, 1.0 / d);
                if !out.iter().any(|q| dot(mul(*q, 1.0 / len(*q)), dir) > 0.93) {
                    out.push(mul(dir, r));
                }
            }
        }
    }
    out
}

// ---------------------------------------------------------------------------------------
// Towns and cities.

pub(super) fn voronoi(sites: &[P], boundary: &[P]) -> Vec<Labeled> {
    let base = Labeled { pts: boundary.to_vec(), labels: vec![-1; boundary.len()] };
    (0..sites.len())
        .map(|i| {
            let si = sites[i];
            // Distances once, not per comparison (the same values, so the same order).
            let d: Vec<f64> = sites.iter().map(|&s| dist(s, si)).collect();
            let mut order: Vec<usize> = (0..sites.len()).filter(|&j| j != i).collect();
            order.sort_by(|&a, &b| d[a].total_cmp(&d[b]));
            let mut poly = base.clone();
            let reach = |poly: &Labeled| poly.pts.iter().map(|p| dist(*p, si)).fold(0.0, f64::max);
            let mut r = reach(&poly);
            for j in order {
                let sj = sites[j];
                if d[j] > 2.0 * r {
                    break;
                }
                let n = sub(sj, si);
                let c = (dot(sj, sj) - dot(si, si)) * 0.5;
                let cut = clip(&poly, n, c, j as i32);
                if cut.pts.len() < 3 {
                    poly = cut;
                    break;
                }
                r = reach(&cut);
                poly = cut;
            }
            poly
        })
        .collect()
}

/// How far (ft) a town's edge stands back from the brow of its cliff (`Site::cliff`).
const CLIFF_BACK_FT: f64 = 24.0;
/// A city's castle patch: room for a castle (its block 18 ft in: at least this many sq ft, and this
/// many ft across), and what a patch on the town wall gains (ft) against the height of one inside.
/// (Below zero: towns stand on gentle ground, mostly a little higher at the edge; so about two
/// castles in five stand inside the town, on 24 worlds.)
const CASTLE_MIN_AREA: f64 = 20_000.0;
const CASTLE_MIN_SHORT: f64 = 120.0;
const WALL_BIAS_FT: f64 = -0.4;
/// (171) A citadel's spur: the ring round a patch its foot is sampled on (ft beyond its farthest
/// corner, rays), how far over that foot a patch stands to be one (ft), and how much its height
/// over the foot counts beside its height.
const SPUR_OUT_FT: f64 = 120.0;
const SPUR_RAYS: usize = 12;
const SPUR_MIN_FT: f64 = 5.0;
const SPUR_WEIGHT: f64 = 3.0;

/// Water (the sea, a lake or a river's channel) on a patch side from `a` to `b` or beyond it, away
/// from `inside` (its patch's middle): at two neighbouring points of those every 15 ft out to 120 ft
/// from the side's middle (not a fleck on flat ground at the water's level).
fn water_beyond(site: &Site, a: P, b: P, inside: P) -> bool {
    let (mid, el) = (lerp(a, b, 0.5), dist(a, b));
    if el < 1e-6 {
        return site.wet(mid);
    }
    let mut out = [(a[1] - b[1]) / el, (b[0] - a[0]) / el];
    if dot(out, sub(mid, inside)) < 0.0 {
        out = mul(out, -1.0);
    }
    let wet: Vec<bool> = (0..=8).map(|k| site.wet(add(mid, mul(out, 15.0 * k as f64)))).collect();
    wet.windows(2).any(|w| w[0] && w[1])
}

/// (161: `planning`, 0-1, how planned its streets are: `town::planning`.)
#[allow(clippy::too_many_arguments)]
pub(super) fn plan_town(site: &Site, s: &Settlement, r: f64, road_ends: &[(P, u8)], headings: Option<&[Option<P>]>, planning: f64, laid: f64, pattern: super::pattern::Pattern, known: Option<Signature>, rng: &mut Pcg32) -> TownPlan {
    // (161) A planned town's lattice runs with its chief road's way in (the first of the most
    // important class), else with a rolled heading.
    let axis = match road_ends.iter().filter(|(e, _)| len(*e) > 1.0).min_by_key(|(_, c)| *c) {
        Some((e, _)) => libm::atan2(e[1], e[0]),
        None => unit(hash2(s.seed, 0xa715, 161)) * std::f64::consts::PI,
    };
    // (On a hillside it is laid to the slope: its avenues along the contour, the streets between
    // them up and down it.)
    let axis = reach::contour(site, r).unwrap_or(axis);
    // (189: a Linear town's high street runs along its valley, ridge or river, else the road.)
    let axis = match pattern {
        super::pattern::Pattern::Linear => super::pattern::long_axis(site, r).map_or(axis, |a| a.0),
        _ => axis,
    };
    // (189: `laid`: a pattern on a grown town is laid out as a planned quarter beyond its core.)
    let seeds::Seeds { pseed, spacing, r_out, rhombus, n_inner, total, sites, cells, lattice, frames, hub } = seeds::plant(site, s, r, laid, axis, pattern, rng);
    // (A Linear town's rows' depth, `seeds::plant`'s: the high street's line within a third of it.)
    let high_gy = (0.5 * spacing).clamp(100.0, 150.0);
    // Per-patch random streams (`seeds::plant`).
    let roll = |i: usize, stage: i64| seeds::roll(pseed, i, stage);

    // Shared-vertex mesh; tiny edges collapse so patches are mostly quads and pentagons.
    let mut mesh = Mesh::from_cells(&cells);
    mesh.collapse_short_edges((0.3 * spacing).min(100.0));
    let vf = mesh.vertex_faces();
    // The town's cliff: its corners near the brow stand back from it, on one line along it.
    if let Some(cliff) = &site.cliff {
        // (A few passes: a corner held by its patches' shapes is freed as its neighbours move.)
        for _ in 0..8 {
            for v in 0..mesh.pos.len() {
                let b = cliff.behind(mesh.pos[v]);
                let edge = vf[v].iter().any(|&f| f >= n_inner) && b >= CLIFF_BACK_FT && b < 0.8 * spacing;
                if vf[v].iter().any(|&f| f < n_inner) && (edge || b < CLIFF_BACK_FT && b > -0.55 * spacing) && (b - CLIFF_BACK_FT).abs() > 1.0 {
                    let to = cliff.shifted(mesh.pos[v], CLIFF_BACK_FT - b);
                    mesh.try_move(&vf, v, to);
                }
            }
        }
    }
    // Its streets laid to the slope (not the market square's sides, nor a planned quarter's avenues,
    // whose lattice is turned to it as a whole).
    let square = |v: usize| rhombus && vf[v].contains(&0) || vf[v].iter().any(|&f| lattice[f]) || vf[v].iter().all(|&f| f >= n_inner);
    reach::along_contours(site, &mut mesh, &vf, &square, 0.34 * spacing);
    reach::to_banks(site, &mut mesh, &vf, &|v| rhombus && vf[v].contains(&0) || vf[v].iter().all(|&f| f >= n_inner));
    reach::to_brows(site, &mut mesh, &vf, n_inner, (0.22 * spacing).min(50.0));
    let inner = |j: i32| j >= 0 && (j as usize) < n_inner;
    // (An outer cell left empty, reaching past the outskirts, is water only if its seed is: it
    // is the country beyond the wall, which stands along it.)
    let wet: Vec<bool> = (0..total)
        .map(|i| if mesh.faces[i].len() < 3 { i < n_inner || site.wet(sites[i]) } else { site.wet(centroid(&mesh.face_pts(i))) })
        .collect();
    let face_ok: Vec<bool> = mesh.faces.iter().map(|f| f.len() >= 3).collect();
    // (Nothing is laid on the cliff or under it to the foot of its debris: those patches are left
    // out as the water's are.)
    let off: Vec<bool> = (0..total).map(|i| face_ok[i] && site.cliff.as_ref().is_some_and(|c| c.takes(&mesh.face_pts(i), i < n_inner))).collect();
    let wet: Vec<bool> = wet.iter().zip(&off).map(|(&w, &o)| w || o).collect();
    let usable = |i: usize| i < n_inner && !wet[i] && face_ok[i];
    // A patch is on the water by its middle; a town patch's side facing one is on the shore (a
    // quay, no wall) only where water lies beyond it. A town patch on the water with no run of
    // such patches out to the outskirts (a river or lake patch amid the town) is ground the town
    // encloses: no wall round it.
    let mut enclosed: Vec<bool> = (0..total).map(|i| i < n_inner && wet[i] && face_ok[i]).collect();
    let mut open: Vec<usize> = (0..n_inner).filter(|&i| enclosed[i] && mesh.labels[i].iter().any(|&j| !inner(j))).collect();
    while let Some(i) = open.pop() {
        if enclosed[i] {
            enclosed[i] = false;
            open.extend(mesh.labels[i].iter().filter(|&&j| inner(j) && enclosed[j as usize]).map(|&j| j as usize));
        }
    }
    let mut shore_sides: FastSet<(usize, usize)> = Default::default();
    for i in (0..n_inner).filter(|&i| usable(i)) {
        let (face, cen) = (&mesh.faces[i], centroid(&mesh.face_pts(i)));
        for e in 0..face.len() {
            let nb = mesh.labels[i][e];
            let (a, b) = (face[e], face[(e + 1) % face.len()]);
            if nb >= 0 && wet[nb as usize] && water_beyond(site, mesh.pos[a], mesh.pos[b], cen) {
                shore_sides.insert((a.min(b), a.max(b)));
            }
        }
    }
    // (By the edge of its cliff: no wall, and no way in.)
    let by_brow = |p: P| site.cliff.as_ref().is_some_and(|c| c.behind(p) < 0.8 * spacing);
    // (Per patch side: by the water or that enclosed ground, so not on the wall.)
    let by_water: Vec<Vec<bool>> = (0..total)
        .map(|i| {
            let f = &mesh.faces[i];
            (0..f.len())
                .map(|e| {
                    let (nb, a, b) = (mesh.labels[i][e], f[e], f[(e + 1) % f.len()]);
                    // (Nor along the brow: the cliff is the wall there. A patch outside may lie on the cliff
                    // at one end and run on far behind it, with a wall along that part.)
                    let brow = |i: usize| off[i] && (i < n_inner || [a, b].iter().all(|&v| by_brow(mesh.pos[v])));
                    nb >= 0 && (brow(nb as usize) || wet[nb as usize] && (enclosed[nb as usize] || shore_sides.contains(&(a.min(b), a.max(b)))))
                })
                .collect()
        })
        .collect();
    // Edges on the river channel, and vertices that must not move (water, river).
    let mut river_edge: FastSet<(usize, usize)> = Default::default();
    for face in &mesh.faces {
        let m = face.len();
        for k in 0..m {
            let (a, b) = (face[k], face[(k + 1) % m]);
            if site.near_river(lerp(mesh.pos[a], mesh.pos[b], 0.5), 2.0) {
                river_edge.insert((a.min(b), a.max(b)));
            }
        }
    }
    let is_river_edge = |a: usize, b: usize| river_edge.contains(&(a.min(b), a.max(b)));
    let pinned: Vec<bool> = (0..mesh.pos.len()).map(|v| site.near_river(mesh.pos[v], 0.3 * spacing) || vf[v].iter().any(|&f| wet[f])).collect();

    let castrum = pattern == super::pattern::Pattern::Castrum;
    let walled = s.tier >= Tier::City || rng.next_f64() < 0.4 || s.isolated || castrum;
    // Wall ring: its runs, every corner on them, its sides (`wallring::chains`).
    let (chains, ring, ring_edges) = wallring::chains(site, &mesh, n_inner, &wet, &by_water, &usable, &is_river_edge);
    let on_wall = |a: usize, b: usize| ring_edges.contains(&(a.min(b), a.max(b)));

    // Gates where roads arrive (or two, if none do).
    let mut ends: Vec<(P, u8)> = road_ends.to_vec();
    if ends.is_empty() {
        let a = rng.range(0.0, std::f64::consts::TAU);
        ends = vec![([r * libm::cos(a), r * libm::sin(a)], 2), ([-r * libm::cos(a), -r * libm::sin(a)], 2)];
    }
    // Ring neighbours of each wall corner.
    let mut ring_nb: FastMap<usize, Vec<usize>> = FastMap::default();
    for (chain, closed) in &chains {
        let n = chain.len();
        for k in 0..n {
            if *closed || k > 0 {
                ring_nb.entry(chain[k]).or_default().push(chain[(k + n - 1) % n]);
            }
            if *closed || k + 1 < n {
                ring_nb.entry(chain[k]).or_default().push(chain[(k + 1) % n]);
            }
        }
    }
    // Gates: each road gets its own, never next to another gate: the wall corner (or, for a
    // road that comes in where the wall leaves the waterfront open, a corner of the built
    // edge, from which a main street runs) its approach reaches most cheaply: short, little
    // over water, and not through the town. `gate_of[i]` is the gate for road end i (roads
    // that find none share the nearest).
    // (183: as they came in when the ward edit was made, kept with it.)
    let mut heading_of: Vec<Option<P>> = match headings.filter(|h| h.len() == ends.len()) {
        Some(h) => h.to_vec(),
        None => ends.iter().map(|(e, _)| site.road_heading(*e)).collect(),
    };
    let town_faces: Vec<([f64; 4], Vec<P>)> = (0..n_inner)
        .filter(|&i| usable(i))
        .map(|i| {
            let pts = mesh.face_pts(i);
            let bb = bbox(&pts);
            (bb, pts)
        })
        .collect();
    let in_town = |p: P| town_faces.iter().any(|(bb, poly)| p[0] >= bb[0] && p[0] <= bb[2] && p[1] >= bb[1] && p[1] <= bb[3] && contains(poly, p));
    // What the approach from road end k to a gate costs: its length, plus 4× the stretch over
    // water (a bridge), plus 20× the stretch through the town on land (not counting its last
    // 40 ft).
    let way_cost = |k: usize, g: P| {
        let curve = approach_curve(ends[k].0, g, heading_of[k]);
        let total: f64 = curve.windows(2).map(|w| dist(w[0], w[1])).sum();
        let n = (total / 15.0).ceil().max(1.0) as usize;
        let step = total / n as f64;
        let samples: Vec<P> = (0..=n).map(|j| point_along(&curve, step * j as f64).0).collect();
        let (mut wet, mut through) = (0.0, 0.0);
        for p in &samples {
            if site.over_cliff(*p) || by_brow(*p) && !in_town(*p) {
                through += 5.0 * step;
            } else if site.wet(*p) {
                wet += step;
            } else if dist(*p, g) >= 40.0 && in_town(*p) {
                through += step;
            }
        }
        total + 4.0 * wet + 20.0 * through
    };
    // Corners of the built edge: town corners next to the outskirts, the water, or a corner in
    // the river (town patches reach the channel's centre line).
    let edge_vertices: Vec<usize> = (0..mesh.pos.len())
        .filter(|&v| {
            !site.near_river(mesh.pos[v], 0.0)
                && vf[v].iter().any(|&f| usable(f))
                && (vf[v].iter().any(|&f| !usable(f)) || adj_vertices(&mesh, v).iter().any(|&u| site.near_river(mesh.pos[u], 0.0)))
        })
        .collect();
    // A walled town's main street goes straight in from its gate, so a gate wants a spoke: a side
    // going in between two town patches (its far end off the river and reaching the central
    // patch without passing the gate or running along the wall), as square to the wall as can be. Gates are costed
    // where they will stand (a wall gate's corner is flattened onto its neighbours' line); a
    // spoke turning more than 20° off the wall's normal costs more.
    // (A corner in the river channel, by its position: also used once the corners have moved.)
    let in_river = |p: P| site.near_river(p, 0.0);
    // (The central patch as the plaza will be found, near enough: the castle, chosen once the
    // gates are, may yet push a plaza that is not the rhombus one patch over. The routing
    // tests the plaza itself: `is_spoke`.)
    let (joined, central): (Vec<Vec<usize>>, Vec<usize>) = if walled {
        let c = rhombus.then_some(0).filter(|&i| usable(i)).or_else(|| (0..n_inner).filter(|&i| usable(i)).min_by(|&a, &b| len(sites[a]).total_cmp(&len(sites[b]))));
        (joins(&mesh, site, &vf, &usable, &|a, b| on_wall(a, b) || is_river_edge(a, b)), c.map(|c| mesh.faces[c].clone()).unwrap_or_default())
    } else {
        (Vec::new(), Vec::new())
    };
    // (Whether u reaches one of the corners `to` without passing v.)
    let reaches = |v: usize, u: usize, to: &[usize]| {
        let mut seen: FastSet<usize> = [v, u].into_iter().collect();
        let mut open = vec![u];
        while let Some(x) = open.pop() {
            if to.contains(&x) {
                return true;
            }
            open.extend(joined[x].iter().copied().filter(|&y| seen.insert(y)));
        }
        false
    };
    let spoke_ok = |v: usize, u: usize| {
        !ring.contains(&u) && !in_river(mesh.pos[u]) && !is_river_edge(v, u) && vf[v].iter().filter(|&&f| vf[u].contains(&f) && usable(f)).count() == 2 && reaches(v, u, &central)
    };
    let flat_at = |v: usize| match ring_nb.get(&v) {
        Some(nb) if nb.len() == 2 => lerp(mesh.pos[nb[0]], mesh.pos[nb[1]], 0.5),
        _ => mesh.pos[v],
    };
    // (How far a side from v to u turns off the wall's normal at v, radians.)
    let off_normal = |pos: &[P], v: usize, at: P, u: usize| -> f64 {
        let Some(nb) = ring_nb.get(&v).filter(|nb| nb.len() == 2) else { return 0.0 };
        let (t, d) = (sub(pos[nb[1]], pos[nb[0]]), sub(pos[u], at));
        libm::asin((dot(d, t) / (len(d) * len(t)).max(1e-9)).abs().min(1.0))
    };
    // (Each corner's once: a search to the central patch per side, asked per road end.)
    let spoke_memo: std::cell::RefCell<FastMap<usize, Option<f64>>> = Default::default();
    let spoke_off = |v: usize| {
        if let Some(&off) = spoke_memo.borrow().get(&v) {
            return off;
        }
        let at = flat_at(v);
        let off = adj_vertices(&mesh, v).into_iter().filter(|&u| spoke_ok(v, u)).map(|u| off_normal(&mesh.pos, v, at, u)).min_by(f64::total_cmp);
        spoke_memo.borrow_mut().insert(v, off);
        off
    };
    let gate_at = |v: usize| if walled { flat_at(v) } else { mesh.pos[v] };
    // (Whether the approach from road end k to v crosses the wall off v's own sides.)
    let crosses_wall = |k: usize, v: usize| {
        let curve = approach_curve(ends[k].0, gate_at(v), heading_of[k]);
        let x = |p: P, q: P, a: P, b: P| {
            let c = |o: P, x: P, y: P| cross(sub(x, o), sub(y, o));
            c(p, q, a) * c(p, q, b) < 0.0 && c(a, b, p) * c(a, b, q) < 0.0
        };
        ring_edges
            .iter()
            .filter(|e| e.0 != v && e.1 != v)
            .any(|&(a, b)| curve.windows(2).any(|w| x(w[0], w[1], mesh.pos[a], mesh.pos[b])))
    };
    // (0.68 cities) A castrum's gates: where its two main streets meet the wall.
    let axis_gates: Vec<usize> = if castrum {
        let u = [libm::cos(axis), libm::sin(axis)];
        let across = [-u[1], u[0]];
        [u, across, mul(u, -1.0), mul(across, -1.0)]
            .into_iter()
            .filter_map(|d| {
                let e = [-d[1], d[0]];
                ring.iter().copied().filter(|&v| !pinned[v] && dot(mesh.pos[v], d) > 0.0 && dot(mesh.pos[v], e).abs() < 0.2 * spacing).max_by(|&a, &b| dot(mesh.pos[a], d).total_cmp(&dot(mesh.pos[b], d)).then(b.cmp(&a)))
            })
            .collect()
    } else {
        Vec::new()
    };
    let mut gates: Vec<usize> = Vec::new();
    let mut gate_of: Vec<Option<usize>> = Vec::new();
    for (k, (e, _)) in ends.iter().enumerate() {
        let mut cands: Vec<usize> = ring.iter().copied().filter(|v| !pinned[*v]).collect();
        cands.sort_by(|&p, &q| dist(mesh.pos[p], *e).total_cmp(&dist(mesh.pos[q], *e)).then(p.cmp(&q)));
        let next_to_gate = |v: usize, gates: &[usize]| ring_nb.get(&v).is_some_and(|nb| nb.iter().any(|x| gates.contains(x)));
        // The nearest few wall corners (in a walled town, every other one with a spoke too), and
        // (costing 150 ft more: a wall gate is preferred) the nearest corners of the built edge
        // (off the water where any is); the cheapest way in wins.
        let free: Vec<usize> = cands.iter().copied().filter(|&v| !gates.contains(&v) && !next_to_gate(v, &gates)).collect();
        let mut options: Vec<(f64, usize)> = free.iter().copied().take(8).map(|v| (way_cost(k, gate_at(v)), v)).collect();
        // (A walled town's other corners with a spoke too.)
        if walled {
            options.extend(free.iter().copied().skip(8).filter(|&v| spoke_off(v).is_some()).map(|v| (way_cost(k, gate_at(v)), v)));
        }
        let mut edge: Vec<usize> = edge_vertices.iter().copied().filter(|v| !gates.contains(v) && !ring.contains(v)).collect();
        edge.sort_by(|&p, &q| dist(mesh.pos[p], *e).total_cmp(&dist(mesh.pos[q], *e)).then(p.cmp(&q)));
        options.extend(edge.into_iter().take(12).map(|v| (way_cost(k, mesh.pos[v]) + 150.0, v)));
        // (A gate over water would have its street cut off at the shore, so one on dry ground wins.)
        if options.iter().any(|o| !site.wet(mesh.pos[o.1])) {
            options.retain(|o| !site.wet(mesh.pos[o.1]));
        }
        // (Nor does a road come in along the edge of the cliff, where there is another way.)
        if options.iter().any(|o| !by_brow(mesh.pos[o.1])) {
            options.retain(|o| !by_brow(mesh.pos[o.1]));
        }
        // (In a walled town: a gate with no spoke is taken only where none has one, and one
        // whose approach crosses the wall elsewhere last of all.)
        if walled {
            let offs: Vec<Option<f64>> = options.iter().map(|o| spoke_off(o.1)).collect();
            let some_spoke = offs.iter().any(|off| off.is_some());
            for (o, off) in options.iter_mut().zip(offs) {
                o.0 += match off {
                    Some(a) => 2000.0 * (a - 20f64.to_radians()).max(0.0),
                    None if some_spoke => 100_000.0,
                    None => 0.0,
                };
                if crosses_wall(k, o.1) {
                    o.0 += 1_000_000.0;
                }
            }
        }
        // (A castrum's roads come round to its own four gates first.)
        if options.iter().any(|o| axis_gates.contains(&o.1)) {
            options.retain(|o| axis_gates.contains(&o.1));
        }
        let pick = options.iter().min_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1))).map(|o| o.1);
        match pick {
            Some(g) => {
                gates.push(g);
                gate_of.push(Some(g));
            }
            None => gate_of.push(None),
        }
    }
    // Roads that found no gate of their own share the nearest one.
    for (k, (e, _)) in ends.iter().enumerate() {
        if gate_of[k].is_none() {
            gate_of[k] = gates.iter().copied().min_by(|&p, &q| dist(mesh.pos[p], *e).total_cmp(&dist(mesh.pos[q], *e)));
        }
    }
    // (A castrum's gate no road comes to stands all the same, a track going out from it to the nearest road it can
    // reach round the walls on dry ground; else it opens on the fields.)
    let by_road: Vec<P> = if axis_gates.iter().any(|g| !gates.contains(g)) { roads_round(site, 2.4 * r) } else { Vec::new() };
    for &g in &axis_gates {
        let p = mesh.pos[g];
        let dry = |a: P, b: P| (0..=4).all(|k| !site.wet_or_near(lerp(a, b, k as f64 / 4.0), 20.0) && !site.over_cliff(lerp(a, b, k as f64 / 4.0)));
        // (Straight there, or bowed out to either side round a corner of the walls.)
        let way = |e: P| -> Option<(f64, Option<P>)> {
            let into = geom::unit(sub(p, e));
            let bow = |c: f64, s: f64| Some([into[0] * c - into[1] * s, into[1] * c + into[0] * s]);
            [None, bow(0.8, 0.6), bow(0.8, -0.6), bow(0.45, 0.893), bow(0.45, -0.893)].into_iter().find_map(|h| {
                let c = approach_curve(e, p, h);
                let clear = c.windows(2).all(|w| (dist(w[1], p) < 40.0 || (!in_town(w[1]) && !in_town(lerp(w[0], w[1], 0.5)))) && dry(w[0], w[1]));
                clear.then(|| (c.windows(2).map(|w| dist(w[0], w[1])).sum(), h))
            })
        };
        let near = by_road.iter().copied().filter(|&e| (120.0..2.2 * r).contains(&dist(e, p)) && !in_town(e));
        let found = near.filter_map(|e| way(e).map(|(l, h)| (l, e, h))).min_by(|a, b| a.0.total_cmp(&b.0));
        if !gates.contains(&g) && !ring_nb.get(&g).is_some_and(|nb| nb.iter().any(|x| gates.contains(x))) {
            gates.push(g);
            if let Some((_, e, heading)) = found {
                gate_of.push(Some(g));
                ends.push((e, 2));
                heading_of.push(heading);
            }
        }
    }
    // A gate sits in a straight run of wall: flatten its corner.
    for &g in &gates {
        if let Some(nb) = ring_nb.get(&g)
            && nb.len() == 2
        {
            let mid = lerp(mesh.pos[nb[0]], mesh.pos[nb[1]], 0.5);
            mesh.try_move(&vf, g, mid);
        }
    }
    // Round the wall: three smoothing passes (gates, water and river corners stay put; 161: one
    // pass round a town with a planned quarter, its blocks kept near square).
    let wall_passes = if castrum { 0 } else if laid >= super::planning::MIXED { 1 } else { 3 };
    for (chain, closed) in &chains {
        mesh.smooth_chain(&vf, chain, *closed, &|v| gates.contains(&v) || pinned[v], wall_passes);
    }
    // (0.68 cities) A citadel's rock: the patch its middle is in drawn in or out round its foot, for the castle.
    // (A great tree's likewise, round its roots, and a quarry's round its rim.)
    let apart: Option<usize> = site.set_apart().and_then(|(at, foot)| {
        let i = (0..n_inner).filter(|&i| usable(i) && contains(&mesh.face_pts(i), at)).find(|&i| !(rhombus && i == 0) && (site.quarry.is_some() || !mesh.faces[i].iter().any(|v| gates.contains(v))))?;
        let corners = mesh.faces[i].clone();
        let free = |v: usize| !pinned[v] && !ring.contains(&v) && !gates.contains(&v);
        let mut way: Vec<P> = corners.iter().map(|&v| geom::unit(sub(mesh.pos[v], at))).collect();
        // (A quarry's evened out round it: each free corner toward halfway between its neighbours.)
        for _ in 0..if site.quarry.is_some() { 6 } else { 0 } {
            for (k, &v) in corners.iter().enumerate() {
                let n = way.len();
                let mid = add(way[(k + 1) % n], way[(k + n - 1) % n]);
                if free(v) && dot(mid, way[k]) > 0.2 {
                    way[k] = geom::unit(add(mul(way[k], 0.5), mul(geom::unit(mid), 0.5)));
                }
            }
        }
        for (k, &v) in corners.iter().enumerate() {
            if free(v) {
                // (A quarry's rim is wide: the corners of a long side stand further out, so it passes clear of it.)
                let long = |j: usize| (foot - 6.0) / crate::core::sqrt(0.5 * (1.0 + dot(way[k], way[j]))).max(0.7);
                let far = if site.quarry.is_some() { long((k + 1) % way.len()).max(long((k + way.len() - 1) % way.len())) } else { 0.0 };
                mesh.try_move(&vf, v, add(at, mul(way[k], far.max(foot + 14.0))));
            }
        }
        Some(i)
    });
    let (rock, lone) = if site.knoll.is_some() { (apart, None) } else { (None, apart) };
    // Citadel: the highest city patch with room for a castle, inside the town (a full curtain of
    // its own) or on its wall (sharing the city wall; `WALL_BIAS_FT`), not by the market square nor
    // at a gate; reshaped toward a regular polygon.
    let plaza_face = rhombus.then_some(0).filter(|&i| usable(i));
    let labels = mesh.labels.clone();
    let next_to = |i: usize, j: usize| i == j || labels[j].contains(&(i as i32));
    let castle_face = if s.tier >= Tier::City {
        // (Its block as `build_town` will have it, near enough: 18 ft in, from the river its quay.)
        let roomy = |i: usize| {
            let pts = mesh.face_pts(i);
            let d: Vec<f64> = (0..pts.len())
                .map(|e| {
                    let mid = lerp(pts[e], pts[(e + 1) % pts.len()], 0.5);
                    if site.near_river(mid, 2.0) { site.nearest_river(mid).map_or(20.0, |r| r.2) + 16.0 } else { 18.0 }
                })
                .collect();
            let block = inset(&pts, &d);
            block.len() >= 3 && area(&block).abs() >= CASTLE_MIN_AREA && obb(&block).short >= CASTLE_MIN_SHORT
        };
        // On the wall: a side of it is the wall's (one touching it at a corner alone would stand
        // aslant just inside it), and none where the wall runs by the water (its quay leaves the
        // curtain just inside that wall); inside: no corner on it.
        let wall_sides = |i: usize, shore: bool| {
            let f = &mesh.faces[i];
            (0..f.len()).any(|e| {
                let nb = labels[i][e];
                ring.contains(&f[e]) && ring.contains(&f[(e + 1) % f.len()]) && (nb < 0 || nb as usize >= n_inner) && by_water[i][e] == shore
            })
        };
        let wall_side = |i: usize| wall_sides(i, false) && !wall_sides(i, true);
        let inside = |i: usize| !mesh.faces[i].iter().any(|v| ring.contains(v));
        let ground = |i: usize| {
            let f = &mesh.faces[i];
            (site.height(sites[i]) + f.iter().map(|&v| site.height(mesh.pos[v])).sum::<f64>()) / (f.len() + 1) as f64
        };
        let candidates: Vec<usize> =
            (0..n_inner).filter(|&i| usable(i) && Some(i) != lone && (rock == Some(i) || wall_side(i) || inside(i)) && (rock == Some(i) || !plaza_face.is_some_and(|pz| next_to(i, pz))) && !mesh.faces[i].iter().any(|v| gates.contains(v)) && roomy(i)).collect();
        // (171: a spur, knoll or hill top: how far the patch stands over its foot, a ring
        // `SPUR_OUT_FT` beyond its corners (beyond the wall too; two in three of it dry). Where one
        // above the town stands `SPUR_MIN_FT` or more over it, its height over its foot counts
        // `SPUR_WEIGHT` times beside its height: a knoll is taken over a little higher slope, not
        // over the top of a hillside town. On a slope or on the flat, as before: the highest patch.)
        let spur = |i: usize| {
            let (c, f) = (sites[i], &mesh.faces[i]);
            let r = f.iter().map(|&v| dist(mesh.pos[v], c)).fold(0.0, f64::max) + SPUR_OUT_FT;
            // (Its foot on dry ground: a patch by the sea or a river is no spur for the water's
            // bed below it, a headland's or a bluff's taken from the land round it.)
            let ring: Vec<f64> = (0..SPUR_RAYS)
                .map(|k| {
                    let a = k as f64 * std::f64::consts::TAU / SPUR_RAYS as f64;
                    add(c, [r * libm::cos(a), r * libm::sin(a)])
                })
                .filter(|&p| !site.wet(p))
                .map(|p| site.height(p))
                .collect();
            if ring.len() * 3 < SPUR_RAYS * 2 {
                return 0.0;
            }
            ground(i) - ring.iter().sum::<f64>() / ring.len() as f64
        };
        // (Above the town: on ground no lower than its patches' mean.)
        let inner: Vec<usize> = (0..n_inner).filter(|&i| usable(i)).collect();
        let town_mean = inner.iter().map(|&i| ground(i)).sum::<f64>() / inner.len().max(1) as f64;
        let spurs: Vec<f64> = candidates.iter().map(|&i| if ground(i) >= town_mean { spur(i) } else { 0.0 }).collect();
        let score = |k: usize| {
            let i = candidates[k];
            let raised = if spurs[k] >= SPUR_MIN_FT { SPUR_WEIGHT * spurs[k] } else { 0.0 };
            raised + ground(i) + if inside(i) { 0.0 } else { WALL_BIAS_FT } + if rock == Some(i) { 1_000.0 } else { 0.0 }
        };
        (0..candidates.len()).max_by(|&a, &b| score(a).total_cmp(&score(b)).then(candidates[b].cmp(&candidates[a]))).map(|k| candidates[k])
    } else {
        None
    };
    if let Some(cf) = castle_face.filter(|_| castle_face != rock) {
        mesh.equalize(&vf, cf, &|v| gates.contains(&v) || pinned[v], 0.75);
    }

    // Street graph over city patch edges (never along the river channel); main streets run
    // from each gate to the plaza (the most central patch, if no market square was laid out:
    // never the castle's nor one beside it).
    let plaza = plaza_face.or_else(|| {
        (0..n_inner)
            .filter(|&i| usable(i) && Some(i) != lone && !castle_face.is_some_and(|cf| next_to(i, cf)))
            .min_by(|&a, &b| len(sites[a]).total_cmp(&len(sites[b])))
    });
    debug_assert!(castle_face.is_none() || castle_face != plaza, "the castle is never on the market square");
    // Vertices in the river channel; streets cross only by explicit links between the banks
    // (each link is a bridge along the street).
    let crossing_links = bank_links(&mesh, site, &vf, &usable);
    let mut adj: Graph = FastMap::default();
    for &(a, _, b) in &crossing_links {
        let w = dist(mesh.pos[a], mesh.pos[b]) + 150.0;
        adj.entry((a as i64, 0)).or_default().push(((b as i64, 0), w));
        adj.entry((b as i64, 0)).or_default().push(((a as i64, 0), w));
    }
    for i in (0..n_inner).filter(|&i| usable(i)) {
        let face = &mesh.faces[i];
        let m = face.len();
        for e in 0..m {
            let (a, b) = (face[e], face[(e + 1) % m]);
            if is_river_edge(a, b) || in_river(mesh.pos[a]) || in_river(mesh.pos[b]) {
                continue;
            }
            let (pa, pb) = (mesh.pos[a], mesh.pos[b]);
            let grade = (site.height(pa) - site.height(pb)).abs() / dist(pa, pb).max(1.0);
            // (Along the castle's sides at twice the cost: the main streets go round it.)
            let castle_side = castle_face.is_some_and(|cf| {
                let f = &mesh.faces[cf];
                (0..f.len()).any(|k| (f[k], f[(k + 1) % f.len()]) == (a, b) || (f[k], f[(k + 1) % f.len()]) == (b, a))
            });
            // (189: on rings, round a ring at 1.6 times the cost: the main streets keep to the
            // spokes, and a corner moved never sends them round another way far off.)
            let round = pattern.polar() && lattice[i] && {
                let (m, d) = (sub(lerp(pa, pb, 0.5), hub), sub(pb, pa));
                dot(m, d).abs() < 0.5 * len(m) * len(d)
            };
            // (189: on Linear, along the high street at 0.6 times the cost: the main streets take it.)
            let high = pattern == super::pattern::Pattern::Linear && lattice[i] && {
                let (m, d, u) = (sub(lerp(pa, pb, 0.5), hub), sub(pb, pa), [libm::cos(axis), libm::sin(axis)]);
                cross(u, m).abs() < 0.35 * high_gy && dot(u, d).abs() > 0.9 * len(d)
            };
            let w = dist(pa, pb) * (1.0 + 40.0 * grade * grade) * if castle_side { 2.0 } else { 1.0 } * if round { 1.6 } else if high { 0.6 } else { 1.0 };
            adj.entry((a as i64, 0)).or_default().push(((b as i64, 0), w));
            adj.entry((b as i64, 0)).or_default().push(((a as i64, 0), w));
        }
    }
    // (A walled town's main streets never run along the wall nor come back to it at another
    // corner (another gate's, or one a street would meet the wall at off any gate); from a gate
    // with no way in but along it, they leave it as soon as they can.)
    let plaza_corners: Vec<usize> = plaza.map(|pz| mesh.faces[pz].clone()).unwrap_or_default();
    let (adj_main, adj_wall): (Graph, Graph) = if walled {
        let wall = |k: &(i64, i64), x: &((i64, i64), f64)| on_wall(k.0 as usize, x.0.0 as usize);
        let back = |x: &((i64, i64), f64)| ring.contains(&(x.0.0 as usize)) && !plaza_corners.contains(&(x.0.0 as usize));
        (
            adj.iter().map(|(k, nbs)| (*k, nbs.iter().copied().filter(|x| !wall(k, x) && !back(x)).collect())).collect(),
            adj.iter().map(|(k, nbs)| (*k, nbs.iter().map(|&x| if wall(k, &x) { (x.0, x.1 * 4.0) } else { x }).collect())).collect(),
        )
    } else {
        (Graph::default(), Graph::default())
    };
    let is_spoke = |g: usize, u: usize| !ring.contains(&u) && vf[g].iter().filter(|&&f| vf[u].contains(&f) && usable(f)).count() == 2 && reaches(g, u, &plaza_corners);
    let mut paths: Vec<Vec<usize>> = Vec::new();
    // (Spoke ends taken by an earlier gate: another gate shares one only if it has no other.)
    let mut taken: Vec<usize> = Vec::new();
    if let Some(pz) = plaza {
        let mut targets: std::collections::BTreeSet<(i64, i64)> = mesh.faces[pz].iter().map(|&v| (v as i64, 0)).collect();
        // (A castrum's run on past the market to where they cross, its corner.)
        if let Some(&x) = mesh.faces[pz].iter().min_by(|&&a, &&b| len(mesh.pos[a]).total_cmp(&len(mesh.pos[b]))).filter(|&&x| castrum && len(mesh.pos[x]) < 0.3 * spacing) {
            targets = [(x as i64, 0)].into_iter().collect();
        }
        for &g in &gates {
            let start = (g as i64, 0);
            // (In a walled town: the first step is the spoke for which the street, its length
            // stretched by how far the spoke turns off the wall's normal, is shortest; failing a
            // spoke, a side going in off the wall, never a bridge. The gate stands where it was
            // flattened to, so its spoke's turn is measured from there.)
            let mut best: Option<(f64, Vec<(i64, i64)>)> = None;
            if walled && !targets.contains(&start) {
                let out = adj_main.get(&start).map_or(&[][..], |v| v.as_slice());
                let mut first: Vec<((i64, i64), f64)> = out.iter().copied().filter(|x| is_spoke(g, x.0.0 as usize)).collect();
                if first.iter().any(|x| !taken.contains(&(x.0.0 as usize))) {
                    first.retain(|x| !taken.contains(&(x.0.0 as usize)));
                }
                if first.is_empty() {
                    let sides = adj_vertices(&mesh, g);
                    first = out.iter().copied().filter(|x| !ring.contains(&(x.0.0 as usize)) && sides.contains(&(x.0.0 as usize))).collect();
                }
                for &(u, w) in &first {
                    let Some(rest) = shortest(&adj_main, u, &targets).filter(|p| !p.contains(&start)) else { continue };
                    let cost: f64 = rest.windows(2).map(|x| adj_main[&x[0]].iter().find(|y| y.0 == x[1]).map_or(0.0, |y| y.1)).sum();
                    // (Past 20° a spoke costs more, as squaring it may fall short; one whose end
                    // cannot be moved, a corner of the plaza or the castle's or by the river,
                    // keeps its turn and costs twice that.)
                    let ui = u.0 as usize;
                    let a = off_normal(&mesh.pos, g, mesh.pos[g], ui);
                    let fixed = pinned[ui] || plaza_corners.contains(&ui) || castle_face.is_some_and(|cf| mesh.faces[cf].contains(&ui));
                    let c = (w + cost) * (1.0 + a + (if fixed { 4.0 } else { 2.0 }) * (a - 20f64.to_radians()).max(0.0));
                    if best.as_ref().is_none_or(|b| c < b.0) {
                        best = Some((c, std::iter::once(start).chain(rest).collect()));
                    }
                }
            }
            if let Some(path) = best.map(|b| b.1).or_else(|| shortest(if walled { &adj_wall } else { &adj }, start, &targets)) {
                if walled && path.len() >= 2 {
                    taken.push(path[1].0 as usize);
                }
                paths.push(path.iter().map(|k| k.0 as usize).collect());
            }
        }
    }
    // (189) Linear: the high street a main street from end to end, each half from the market
    // square out to the last corner on its line in the town (on the wall, or by it: laid from the
    // square, so the wall's gates and spokes never take it for one of theirs).
    let high_from = paths.len();
    if pattern == super::pattern::Pattern::Linear
        && let Some(pz) = plaza
    {
        let targets: std::collections::BTreeSet<(i64, i64)> = mesh.faces[pz].iter().map(|&v| (v as i64, 0)).collect();
        let u = [libm::cos(axis), libm::sin(axis)];
        let on_line: Vec<usize> = (0..mesh.pos.len())
            .filter(|&v| {
                let m = sub(mesh.pos[v], hub);
                cross(u, m).abs() < 0.35 * high_gy && !vf[v].is_empty() && vf[v].iter().all(|&f| usable(f) || !inner(f as i32)) && vf[v].iter().any(|&f| lattice[f] && usable(f))
            })
            .collect();
        let at = |v: usize| dot(u, sub(mesh.pos[v], hub));
        let ends = [on_line.iter().copied().min_by(|&a, &b| at(a).total_cmp(&at(b)).then(a.cmp(&b))), on_line.iter().copied().max_by(|&a, &b| at(a).total_cmp(&at(b)).then(b.cmp(&a)))];
        for e in ends.into_iter().flatten() {
            if targets.contains(&(e as i64, 0)) {
                continue;
            }
            if let Some(path) = shortest(&adj, (e as i64, 0), &targets) {
                paths.push(path.iter().rev().map(|k| k.0 as usize).collect());
            }
        }
    }
    // (The main streets that are the high street: those laid along it, and a gate's run mostly
    // along its line.)
    let mut wide: Vec<f64> = paths
        .iter()
        .enumerate()
        .map(|(pi, p)| {
            if castrum && axis_gates.contains(&p[0]) {
                return super::HIGH_STREET_FT;
            }
            if pattern != super::pattern::Pattern::Linear {
                return super::MAIN_STREET_FT;
            }
            let u = [libm::cos(axis), libm::sin(axis)];
            let (mut on, mut all) = (0.0, 0.0);
            for w in p.windows(2) {
                let (pa, pb) = (mesh.pos[w[0]], mesh.pos[w[1]]);
                let (m, d) = (sub(lerp(pa, pb, 0.5), hub), sub(pb, pa));
                all += len(d);
                if cross(u, m).abs() < 0.35 * high_gy && dot(u, d).abs() > 0.9 * len(d) {
                    on += len(d);
                }
            }
            if pi >= high_from || (all > 0.0 && on >= 0.5 * all) { super::HIGH_STREET_FT } else { super::MAIN_STREET_FT }
        })
        .collect();
    // (0.68 cities) The processional way, one of the gates' main streets, and the patch of the great
    // temple it leads to across the market (`signature::procession`).
    let open = |i: usize| usable(i) && Some(i) != castle_face && Some(i) != plaza && site.grade(&mesh.face_pts(i)) < 0.12;
    let procession = plaza.filter(|_| known == Some(Signature::Procession)).and_then(|pz| super::signature::procession(&mesh, &paths[..high_from], pz, &labels[pz], &open));
    if let Some((pi, _)) = procession {
        wide[pi] = super::signature::way_width(s.tier);
    }
    // (0.68 cities) Two towns: the far one's market, and its street to the bridge or the first main street it meets.
    let twins = match plaza.filter(|_| known == Some(Signature::Twins)) {
        Some(pz) => {
            let on_main: std::collections::BTreeSet<usize> = paths.iter().flatten().copied().collect();
            let fit = |i: usize| {
                let f = &mesh.faces[i];
                let size = area(&mesh.face_pts(i)).abs();
                Some(i) != castle_face
                    && !f.iter().any(|v| gates.contains(v) || in_river(mesh.pos[*v]))
                    && (0.4..1.8).contains(&(size / (spacing * spacing)))
                    && site.grade(&mesh.face_pts(i)) < 0.12
            };
            super::twins::plan(&mesh, pz, &usable, &is_river_edge, &fit, &|v| on_main.contains(&v), &|v| ring.contains(&v))
        }
        None => Default::default(),
    };
    if let (Some(pz), Some(m)) = (plaza, twins.market) {
        let targets: std::collections::BTreeSet<(i64, i64)> = mesh.faces[pz].iter().map(|&v| (v as i64, 0)).collect();
        let on: std::collections::BTreeSet<usize> = paths.iter().flatten().copied().collect();
        let long = |p: &[usize]| p.windows(2).map(|w| dist(mesh.pos[w[0]], mesh.pos[w[1]])).sum::<f64>();
        let way = mesh.faces[m]
            .iter()
            .filter_map(|&v| shortest(&adj, (v as i64, 0), &targets))
            .map(|p| {
                let mut p: Vec<usize> = p.iter().map(|k| k.0 as usize).collect();
                let met = p.iter().position(|v| on.contains(v)).map_or(p.len(), |k| k + 1);
                p.truncate(met);
                p
            })
            .min_by(|a, b| long(a).total_cmp(&long(b)));
        if let Some(way) = way.filter(|w| w.len() > 1) {
            paths.push(way);
            wide.push(super::MAIN_STREET_FT);
        }
    }
    // Curve the main streets: the patches along them bend with them.
    let mut keep_v: Vec<usize> = plaza.map(|pz| mesh.faces[pz].clone()).unwrap_or_default();
    keep_v.extend(twins.market.iter().flat_map(|&m| mesh.faces[m].iter().copied()));
    for f in castle_face.into_iter().chain(lone) {
        keep_v.extend(mesh.faces[f].iter().copied());
    }
    // A walled town's spoke is squared to the wall. First the gate is slid along the straight line
    // between its wall neighbours (in its middle 40%) toward the foot of the spoke's inner end, as
    // far as keeps its patches convex, off the water, and no road's approach crossing the wall.
    // Then that end is moved toward the wall's normal at the gate, at least 110 ft in: of the spots
    // tried (on the normal at its own distance in, at its distance along the normal, and part way
    // to each; at most 0.6 of the patch spacing off), the one squarest to the wall that keeps the
    // patches convex and is off the river and wet ground. It is kept there while the street is
    // curved. A corner two gates share is squared to the first.
    let mut spoke_end: Vec<usize> = Vec::new();
    for path in paths.iter().filter(|p| walled && p.len() >= 2 && !ring.contains(&p[1])) {
        let (g, v) = (path[0], path[1]);
        if let Some(nb) = ring_nb.get(&g).filter(|nb| nb.len() == 2)
            && !(pinned[v] || keep_v.contains(&v) || gates.contains(&v) || spoke_end.contains(&v))
        {
            let (a, t) = (mesh.pos[nb[0]], sub(mesh.pos[nb[1]], mesh.pos[nb[0]]));
            let n = mul([-t[1], t[0]], 1.0 / len(t).max(1e-9));
            let dry = |q: P| !site.near_river(q, 0.0) && !site.wet(q);
            let foot = add(a, mul(t, (dot(sub(mesh.pos[v], a), t) / dot(t, t).max(1e-9)).clamp(0.3, 0.7)));
            // (Whether a road's approach to the gate at q crosses the wall off the gate: its own
            // sides too, but for their 30 ft at the gate.)
            let crosses = |q: P| {
                let x = |p: P, q: P, a: P, b: P| {
                    let c = |o: P, x: P, y: P| cross(sub(x, o), sub(y, o));
                    c(p, q, a) * c(p, q, b) < 0.0 && c(a, b, p) * c(a, b, q) < 0.0
                };
                let side = |a: usize, b: usize| match (a == g, b == g) {
                    (true, _) => (lerp(q, mesh.pos[b], (30.0 / dist(q, mesh.pos[b]).max(1e-9)).min(1.0)), mesh.pos[b]),
                    (_, true) => (mesh.pos[a], lerp(q, mesh.pos[a], (30.0 / dist(q, mesh.pos[a]).max(1e-9)).min(1.0))),
                    _ => (mesh.pos[a], mesh.pos[b]),
                };
                (0..ends.len()).filter(|&k| gate_of[k] == Some(g)).any(|k| {
                    let curve = approach_curve(ends[k].0, q, heading_of[k]);
                    ring_edges.iter().map(|&(a, b)| side(a, b)).any(|(a, b)| curve.windows(2).any(|w| x(w[0], w[1], a, b)))
                })
            };
            // (Never beside the castle: its bailey is laid against the wall there.)
            let by_castle = castle_face.is_some_and(|cf| vf[g].iter().any(|&f| next_to(f, cf)));
            let crossed = crosses(mesh.pos[g]);
            if !by_castle
                && let Some(q) = [1.0, 0.75, 0.5, 0.25].into_iter().map(|f| lerp(mesh.pos[g], foot, f)).find(|&q| dry(q) && mesh.can_move(&vf, g, q) && (crossed || !crosses(q)))
            {
                mesh.pos[g] = q;
            }
            let (o, p) = (mesh.pos[g], mesh.pos[v]);
            let d = sub(p, o);
            let n = if dot(n, d) < 0.0 { mul(n, -1.0) } else { n };
            let off = |q: P| libm::atan2(cross(n, sub(q, o)).abs(), dot(n, sub(q, o)));
            let mut best: Option<(f64, f64, P)> = None;
            for along in [len(d), dot(d, n)] {
                let target = add(o, mul(n, along.max(110.0)));
                let to = lerp(p, target, (0.6 * spacing / dist(target, p).max(1e-9)).min(1.0));
                for f in [1.0, 0.85, 0.7, 0.55, 0.4, 0.25] {
                    let q = lerp(p, to, f);
                    let key = (off(q), dist(p, q));
                    if best.is_none_or(|b| key.0 < b.0 - 1e-9 || (key.0 < b.0 + 1e-9 && key.1 < b.1)) && dry(q) && mesh.can_move(&vf, v, q) {
                        best = Some((key.0, key.1, q));
                    }
                }
            }
            if let Some((a, _, q)) = best
                && a < off(p)
            {
                mesh.pos[v] = q;
            }
        }
        spoke_end.push(v);
    }
    // (161: never among a planned quarter's blocks: its streets run straight.)
    let on_grid = |v: usize| !vf[v].is_empty() && vf[v].iter().all(|&f| lattice[f]);
    for (pi, path) in paths.iter().enumerate() {
        // (A processional way runs straight in from its gate, as far as the patches along it allow.)
        if procession.is_some_and(|p| p.0 == pi) {
            let free = |v: usize| !(gates.contains(&v) || pinned[v] || ring.contains(&v) || keep_v.contains(&v) || spoke_end.contains(&v));
            super::signature::straighten(&mut mesh, &vf, path, &free, &|q| !site.wet(q) && !site.near_river(q, 0.0));
            continue;
        }
        mesh.smooth_chain(&vf, path, false, &|v| gates.contains(&v) || pinned[v] || ring.contains(&v) || keep_v.contains(&v) || spoke_end.contains(&v) || on_grid(v), 2);
    }

    // Bridges carry streets: every crossing link a main street uses gets a bridge along it;
    // then more links (watabou's rule u < 1 − 2·bridged/crossings, spaced out) get a bridge
    // with a short street linking the blocks on either bank.
    let mut bridged: Vec<((usize, usize, usize), bool)> = Vec::new();
    for path in &paths {
        for w in path.windows(2) {
            if let Some(&link) = crossing_links.iter().find(|&&(a, _, b)| (a == w[0] && b == w[1]) || (a == w[1] && b == w[0]))
                && !bridged.iter().any(|(k, _)| *k == link)
            {
                bridged.push((link, true));
            }
        }
    }
    let n_cross = crossing_links.len().max(1);
    for &link in &crossing_links {
        let p = river_crossing(site, mesh.pos[link.0], mesh.pos[link.2]);
        if bridged.iter().any(|((a, _, b), _)| dist(river_crossing(site, mesh.pos[*a], mesh.pos[*b]), p) < 1.5 * spacing) {
            continue;
        }
        if rng.next_f64() < 1.0 - 2.0 * bridged.len() as f64 / n_cross as f64 {
            bridged.push((link, false));
        }
    }
    // The river vertex moves onto the straight bank-to-bank line, so the patch edges on
    // either side run with the street and the blocks leave room for it.
    for &((a, v, b), _) in &bridged {
        mesh.pos[v] = river_crossing(site, mesh.pos[a], mesh.pos[b]);
    }
    let mut main_edges: FastSet<(usize, usize)> = FastSet::default();
    for &((a, v, b), _) in &bridged {
        for (p, q) in [(a, v), (v, b)] {
            main_edges.insert((p.min(q), p.max(q)));
        }
    }
    for path in &paths {
        for w in path.windows(2) {
            main_edges.insert((w[0].min(w[1]), w[0].max(w[1])));
        }
    }
    let main_edge = |a: usize, b: usize| main_edges.contains(&(a.min(b), a.max(b)));
    // Wall runs, and how many towers stand along each stretch (fixed here, so a corner moved
    // later never adds or drops one).
    let mut wall_runs: Vec<(Vec<usize>, bool, Vec<usize>)> = Vec::new();
    for (chain, closed) in &chains {
        let mut chain = chain.clone();
        // A closed ring starts at a plain corner so a gate never falls on the seam.
        if *closed && let Some(k) = chain.iter().position(|v| !gates.contains(v)) {
            chain.rotate_left(k);
        }
        let corners: Vec<(P, bool)> = chain.iter().map(|&v| (mesh.pos[v], gates.contains(&v))).collect();
        let along = wall_pieces_spaced(&corners, *closed, None, wallstyle::WallStyle::of(s).spacing).3;
        wall_runs.push((chain, *closed, along));
    }

    // (0.68 cities) The town's first wall, outgrown (`signature::old_wall`).
    let old_wall = match plaza.filter(|_| known == Some(Signature::OldWall)) {
        Some(pz) => {
            let on_main: std::collections::BTreeSet<usize> = paths.iter().flatten().copied().collect();
            let free = |v: usize| !(gates.contains(&v) || pinned[v] || ring.contains(&v) || keep_v.contains(&v) || on_main.contains(&v) || on_grid(v));
            let dry = |a: P, b: P| (0..=4).all(|j| !site.near_river(lerp(a, b, j as f64 / 4.0), 12.0) && !site.wet_or_near(lerp(a, b, j as f64 / 4.0), 12.0));
            super::signature::old_wall(&mut mesh, &vf, pz, &|i| usable(i) && Some(i) != castle_face, castle_face, &main_edge, &ring, &free, &dry, pseed)
        }
        None => Default::default(),
    };
    // (0.68 cities) Its canals (`canal`): along side streets inside the wall, clear of the castle and the market.
    let canals = if known == Some(Signature::Canals) {
        let shore: std::collections::BTreeSet<usize> = shore_sides.iter().flat_map(|&(a, b)| [a, b]).collect();
        let bridge: std::collections::BTreeSet<usize> = bridged.iter().map(|b| b.0.1).collect();
        let bank: std::collections::BTreeSet<usize> = bridged.iter().flat_map(|b| [b.0.0, b.0.1, b.0.2]).collect();
        let on_main: std::collections::BTreeSet<usize> = paths.iter().flatten().copied().collect();
        let mouth = |v: usize| (in_river(mesh.pos[v]) && !bridge.contains(&v) || shore.contains(&v)) && !ring.contains(&v);
        let ground_at = mesh.pos.clone();
        let ground: Vec<f64> = mesh.pos.iter().map(|&p| site.height(p)).collect();
        let can: FastSet<(usize, usize)> = (0..n_inner)
            .filter(|&i| usable(i))
            .flat_map(|i| {
                let (f, m) = (&mesh.faces[i], mesh.faces[i].len());
                (0..m)
                    .filter(|&e| {
                        let (a, b, nb) = (f[e], f[(e + 1) % m], labels[i][e]);
                        let wet_end = |v: usize| in_river(mesh.pos[v]) || shore.contains(&v);
                        nb >= 0
                            && usable(nb as usize)
                            && Some(i) != castle_face
                            && Some(nb as usize) != castle_face
                            && Some(i) != plaza
                            && Some(nb as usize) != plaza
                            // (Along a main street only clear of the market, the gates and the bridges.)
                            && !(main_edge(a, b) && [a, b].iter().any(|v| keep_v.contains(v) || bank.contains(v)))
                            && !is_river_edge(a, b)
                            && !(wet_end(a) && wet_end(b))
                            && [a, b].iter().all(|v| !ring.contains(v) && !gates.contains(v) && (!wet_end(*v) || mouth(*v)))
                    })
                    .map(|e| (f[e].min(f[(e + 1) % m]), f[e].max(f[(e + 1) % m])))
                    .collect::<Vec<_>>()
            })
            .collect();
        let free = |v: usize| !(gates.contains(&v) || pinned[v] || ring.contains(&v) || keep_v.contains(&v) || on_main.contains(&v) || on_grid(v));
        super::canal::plan(&mut mesh, &vf, s.tier, r, &|a, b| can.contains(&(a.min(b), a.max(b))).then(|| if main_edge(a, b) { super::canal::MAIN_COST } else { 1.0 }), &|v| shore.contains(&v) || site.near_river(ground_at[v], 0.0), &|v| ground[v], &free)
    } else {
        Default::default()
    };
    // Patches as planned (wards, districts and their names are decided on these).
    let cells: Vec<Labeled> = (0..total).map(|i| Labeled { pts: mesh.face_pts(i), labels: mesh.labels[i].clone() }).collect();
    let gate_pts: Vec<P> = gates.iter().map(|&g| mesh.pos[g]).collect();
    // Patch edges as vertex pairs (edge e of patch i runs from corner e to e + 1).
    let edge_v = |i: usize, e: usize| (mesh.faces[i][e], mesh.faces[i][(e + 1) % mesh.faces[i].len()]);

    // Wards.
    let mut ward: Vec<Option<Ward>> = vec![None; total];
    let neighbors = |i: usize| -> Vec<usize> { cells[i].labels.iter().filter(|&&j| j >= 0).map(|&j| j as usize).collect() };
    if let Some(pz) = plaza {
        ward[pz] = Some(Ward::Plaza);
    }
    if let Some(m) = twins.market {
        ward[m] = Some(Ward::Plaza);
        if let Some(t) = neighbors(m).into_iter().find(|&j| usable(j) && twins.far[j] && ward[j].is_none() && Some(j) != castle_face) {
            ward[t] = Some(Ward::Temple);
        }
    }
    // (Homes under the great tree. A quarry is an open ground of its own, `main_kind`, with the masons' yards by it.)
    let quarry = lone.filter(|_| site.quarry.is_some());
    if let Some(t) = lone {
        ward[t] = Some(if quarry.is_some() { Ward::Plaza } else { Ward::Common });
    }
    if let Some(q) = quarry {
        for j in neighbors(q).into_iter().filter(|&j| usable(j) && ward[j].is_none() && Some(j) != castle_face).take(3).collect::<Vec<_>>() {
            ward[j] = Some(Ward::Craft);
        }
    }
    let great = procession.and_then(|p| p.1);
    if let Some(g) = great {
        ward[g] = Some(Ward::Temple);
    }
    let mut free: Vec<usize> = (0..n_inner).filter(|&i| usable(i) && ward[i].is_none()).collect();
    if let Some(castle) = castle_face {
        ward[castle] = Some(Ward::Castle);
        let nobles: Vec<usize> = neighbors(castle).into_iter().filter(|&j| usable(j) && ward[j].is_none()).take(3).collect();
        for j in nobles {
            ward[j] = Some(Ward::Noble);
        }
    }
    let temples = match s.tier {
        Tier::Town => 1,
        Tier::City => 2,
        _ => 3,
    };
    if let Some(pz) = plaza {
        let chosen: Vec<usize> = neighbors(pz).into_iter().filter(|&j| usable(j) && ward[j].is_none()).take(temples - great.is_some() as usize).collect();
        for j in chosen {
            ward[j] = Some(Ward::Temple);
        }
    }
    free.retain(|&i| ward[i].is_none());
    let touches_water = |i: usize| neighbors(i).iter().any(|&j| wet[j] && !off[j]) || cells[i].pts.iter().any(|p| site.wet_or_near(*p, 40.0));
    let mut docks = 0;
    for &i in &free {
        if touches_water(i) && docks < (n_inner / 5).max(1) {
            ward[i] = Some(Ward::Docks);
            docks += 1;
        }
    }
    let gate_patch = |i: usize| gate_pts.iter().any(|g| cells[i].pts.iter().any(|p| dist(*p, *g) < 12.0));
    let on_main = |i: usize| (0..cells[i].pts.len()).any(|e| {
        let (a, b) = edge_v(i, e);
        main_edge(a, b)
    });
    // Where a park may be (generated or set by hand): inside the town, with a street to come in from
    // (a side on a dry patch of the town), its block (10 ft in) 9,000 sq ft or more and 60 ft across,
    // no cliff across it (no grade over 0.6 between points 20 ft apart), mostly dry (15% of it on the
    // water at most).
    let park_refused: Vec<Option<&'static str>> = (0..total)
        .map(|i| {
            let block = || inset(&cells[i].pts, &vec![10.0; cells[i].pts.len()]);
            if i >= n_inner || cells[i].pts.len() < 3 {
                Some(PARK_OUT)
            } else if !cells[i].labels.iter().any(|&j| j >= 0 && usable(j as usize)) {
                Some(PARK_SHUT)
            } else if block().len() < 3 || area(&block()).abs() < 9000.0 || obb(&block()).short < 60.0 {
                Some(PARK_SMALL)
            } else if site.max_grade(&cells[i].pts) > 0.6 {
                Some(PARK_CLIFF)
            } else if site.wet_share(&cells[i].pts) > 0.15 {
                Some(PARK_WET)
            } else {
                None
            }
        })
        .collect();
    // Too steep to build a street front on (the dry ground across a patch's block falling more than
    // 18 in 100, no more than 40): a park, a common on the slope (not the market square or a castle),
    // where a park may be, but not by a river (a gorge's drawn banks stand over the plan). Two at most, none beside another; any other steep block is a terraced
    // garden of a few houses, as before (`build_town`).
    let mut steep = vec![false; total];
    for i in 0..n_inner {
        if (0..total).filter(|&j| steep[j]).count() >= 2 || neighbors(i).iter().any(|&j| steep[j]) {
            continue;
        }
        let grade = || site.dry_grade(&inset(&cells[i].pts, &vec![7.0; cells[i].pts.len()]));
        if usable(i)
            && !matches!(ward[i], Some(Ward::Plaza | Ward::Castle))
            && Some(i) != lone
            && park_refused[i].is_none()
            && (0.18..=0.4).contains(&grade())
            && site.river_share(&cells[i].pts) <= 0.15
        {
            steep[i] = true;
            ward[i] = Some(Ward::Park);
        }
    }
    free.retain(|&i| ward[i].is_none());
    // Parks: a metropolis has one to three, a city most often one, a town now and then a small
    // one (a green; a village keeps its own), those on slopes counted. Each a whole patch on level
    // ground, off the gates, set back from the main streets and the middle of the town, apart from
    // one another; the first of a city's by its castle and nobles where it can be. A metropolis's or
    // a capital city's first is its palace garden (formal), on a slope or not.
    let quota = match s.tier {
        Tier::Town => (roll(0, 70) < 0.25) as usize,
        Tier::City => (roll(0, 70) < 0.7) as usize,
        Tier::Metropolis => 1 + ((roll(0, 70) * 3.0) as usize).min(2),
        Tier::Village => 0,
    };
    let rich = s.tier >= Tier::City && (s.capital || s.tier == Tier::Metropolis);
    let sloped: Vec<usize> = (0..total).filter(|&i| steep[i]).collect();
    let parks = if rich { quota.saturating_sub(sloped.len()).max(1) } else { quota.saturating_sub(sloped.len()) };
    let mut chosen: Vec<usize> = Vec::new();
    // (A metropolis's first is the patch it has always had for its park, where a park can be.)
    if s.tier == Tier::Metropolis
        && parks > 0
        && let Some(&p) = free.iter().find(|&&i| ward[i].is_none() && len(sites[i]) > 0.5 * r)
        && park_refused[p].is_none()
    {
        ward[p] = Some(Ward::Park);
        chosen.push(p);
    }
    for k in chosen.len()..parks {
        let near_rich = |i: usize| neighbors(i).iter().any(|&j| matches!(ward[j], Some(Ward::Castle | Ward::Noble)));
        let score = |i: usize| {
            let size = area(&cells[i].pts).abs() / (spacing * spacing);
            let off = len(centroid(&cells[i].pts)) / r;
            let fit = if s.tier == Tier::Town { -0.6 * size } else { 0.3 * size.min(1.5) };
            roll(i, 71) + fit + if k == 0 && s.tier >= Tier::City && near_rich(i) { 0.6 } else { 0.0 } - 0.5 * on_main(i) as u8 as f64 - 3.0 * site.dry_grade(&cells[i].pts) - 0.4 * (off - 0.6).abs()
        };
        let pick = free
            .iter()
            .copied()
            .filter(|&i| ward[i].is_none() && cells[i].pts.len() >= 3 && !gate_patch(i) && area(&cells[i].pts).abs() > 0.3 * spacing * spacing && site.dry_grade(&cells[i].pts) < 0.15)
            .filter(|&i| park_refused[i].is_none())
            // (Not on a slope down to a river: its drawn banks stand well over the plan's ground.)
            .filter(|&i| site.river_share(&cells[i].pts) <= 0.15 || site.fall(&cells[i].pts) <= 0.1)
            .filter(|&i| chosen.iter().chain(&sloped).all(|&j| dist(centroid(&cells[i].pts), centroid(&cells[j].pts)) > 2.2 * spacing))
            .max_by(|&a, &b| score(a).total_cmp(&score(b)).then(b.cmp(&a)));
        if let Some(p) = pick {
            ward[p] = Some(Ward::Park);
            chosen.push(p);
        }
    }
    let palace = chosen.first().copied().filter(|_| rich);
    for &i in &free {
        if ward[i].is_some() {
            continue;
        }
        let roll = roll(i, 10);
        ward[i] = Some(if s.tier >= Tier::City && gate_patch(i) && roll < 0.5 {
            Ward::Military
        } else if on_main(i) && roll < 0.65 {
            Ward::Merchant
        } else if roll < 0.45 {
            Ward::Craft
        } else if s.tier == Tier::Metropolis && roll > 0.9 {
            Ward::Noble
        } else {
            Ward::Common
        });
    }
    // Shanty towns and farmland round the town (`shanty::grow`).
    shanty::grow(&cells, &wet, n_inner, pseed, spacing, r_out, &gate_pts, &usable, &neighbors, castrum, &mut ward);

    // District groups (`groups::merge`).
    // (On culs-de-sac each patch is its own: its shut sides join it to its neighbours instead.)
    let culs = if pattern == super::pattern::Pattern::CulDeSac {
        let mine = |i: usize| usable(i) && culs::houses(ward[i]) && Some(i) != great && Some(i) != lone;
        let free = |i: usize, e: usize| {
            let nb = cells[i].labels[e];
            let (a, b) = edge_v(i, e);
            nb >= 0
                && mine(i)
                && mine(nb as usize)
                && !main_edge(a, b)
                && !is_river_edge(a, b)
                && !old_wall.on(a, b)
                && !canals.on(a, b)
                && !shore_sides.contains(&(a.min(b), a.max(b)))
        };
        culs::plan(&mesh, n_inner, pseed, &free, &main_edge)
    } else {
        Default::default()
    };
    // (The great temple's patch keeps to itself.)
    let mut alone = ward.clone();
    for g in great.into_iter().chain(lone) {
        alone[g] = None;
    }
    let (base_seed, mut group) = groups::merge(&cells, &alone, &wet, n_inner, pseed, &edge_v, &|a: usize, b: usize| main_edge(a, b) || old_wall.on(a, b) || canals.on(a, b));
    // (A castrum's blocks each have their streets round them.)
    if castrum || pattern == super::pattern::Pattern::CulDeSac {
        group[..n_inner].fill(usize::MAX);
    }

    // Named districts.
    let crossings: Vec<P> = bridged.iter().map(|&((_, v, _), _)| mesh.pos[v]).collect();
    let edge_w: Vec<Vec<f64>> = (0..total)
        .map(|i| {
            let c = &cells[i];
            let m = c.pts.len();
            (0..m)
                .map(|e| {
                    let (a, b) = (c.pts[e], c.pts[(e + 1) % m]);
                    let nb = c.labels[e];
                    let (va, vb) = edge_v(i, e);
                    if site.near_river(lerp(a, b, 0.5), 2.0) || (walled && nb >= 0 && (i < n_inner) != ((nb as usize) < n_inner)) {
                        0.0
                    } else if main_edge(va, vb) {
                        0.9
                    } else {
                        1.0
                    }
                })
                .collect()
        })
        .collect();
    let landing: Vec<bool> = (0..total)
        .map(|i| {
            let c = &cells[i];
            let m = c.pts.len();
            (0..m).any(|e| (c.labels[e] >= 0 && wet[c.labels[e] as usize] && !off[c.labels[e] as usize]) || site.near_river(lerp(c.pts[e], c.pts[(e + 1) % m], 0.5), 2.0))
        })
        .collect();
    let mut quarters = quarters(s, &QuarterInput { cells: &cells, ward: &ward, n_inner, plaza, castle: castle_face, gates: &gate_pts, crossings: &crossings, edge_w: &edge_w, landing: &landing });
    if known == Some(Signature::Foreigners) {
        super::signature::foreign_quarter(&mut quarters, &cells, &ward, s, total);
    }
    if twins.is() {
        super::twins::mark(&twins, &mut quarters, &cells);
    }
    let mut plan = TownPlan {
        spacing,
        mesh,
        vf,
        n_inner,
        wet,
        face_ok,
        shore: shore_sides,
        enclosed,
        pinned,
        walled,
        wall_runs,
        gates,
        ends,
        heading_of,
        gate_of,
        town_faces,
        plaza_face,
        plaza,
        crossing_links,
        bridged,
        paths,
        main_edges,
        ward,
        group,
        pseed,
        base_seed,
        quarters,
        squares: Vec::new(),
        closes: Vec::new(),
        steep,
        palace,
        park_refused,
        planning,
        laid,
        hub,
        wide,
        great,
        old_wall,
        canals,
        quarry,
        culs,
        twins,
        fort: known == Some(Signature::BridgeFort),
        lattice,
        axis,
        pattern,
        frames,
    };
    // Its other open spaces, on the plan as it stands.
    (plan.squares, plan.closes) = squares::plan(&plan, site, s.tier);
    plan
}

/// Points every 40 ft or so along the roads of the network within `reach` of the town's middle (local ft).
fn roads_round(site: &Site, reach: f64) -> Vec<P> {
    let c = site.center;
    let mut out = Vec::new();
    for (ri, k) in site.t0.roads.segments_near([c[0] - reach, c[1] - reach, c[0] + reach, c[1] + reach], 0.0) {
        let rc = &site.t0.roads.roads[ri as usize];
        let k = k as usize;
        let m = ((rc.s[k + 1] - rc.s[k]) / 40.0).ceil().clamp(1.0, 400.0) as usize;
        out.extend((0..=m).map(|j| sub(rc.eval(k, j as f64 / m as f64, 5.0, site.t0.cell_ft).p, c)).filter(|p| len(*p) < reach));
    }
    out
}

/// Links across the river channel: per vertex in it, the pair of its neighbours on the two banks
/// most nearly opposite each other, across the stream (a street over it is a bridge).
fn bank_links(mesh: &Mesh, site: &Site, vf: &[Vec<usize>], usable: &dyn Fn(usize) -> bool) -> Vec<(usize, usize, usize)> {
    let bank_side = |p: P| site.nearest_river(p).map_or(0.0, |(c, t, _)| cross(t, sub(p, c)).signum());
    let in_river = |v: usize| site.near_river(mesh.pos[v], 0.0);
    let mut links: Vec<(usize, usize, usize)> = Vec::new();
    for v in 0..mesh.pos.len() {
        if !in_river(v) || !vf[v].iter().any(|&f| usable(f)) {
            continue;
        }
        let nbs: Vec<usize> = adj_vertices(mesh, v).into_iter().filter(|&u| !in_river(u) && vf[u].iter().any(|&f| usable(f))).collect();
        let p = mesh.pos[v];
        let mut best: Option<(f64, usize, usize)> = None;
        for (ia, &a) in nbs.iter().enumerate() {
            for &b in &nbs[ia + 1..] {
                if bank_side(mesh.pos[a]) * bank_side(mesh.pos[b]) >= 0.0 {
                    continue;
                }
                let (da, db) = (sub(mesh.pos[a], p), sub(mesh.pos[b], p));
                let c = dot(da, db) / (len(da) * len(db)).max(1e-9);
                let ab = sub(mesh.pos[b], mesh.pos[a]);
                let across = site.nearest_river(p).is_some_and(|(_, t, _)| dot(ab, t).abs() < 0.5 * len(ab));
                if across && c < -0.6 && best.is_none_or(|x| c < x.0) {
                    best = Some((c, a, b));
                }
            }
        }
        if let Some((_, a, b)) = best {
            links.push((a, v, b));
        }
    }
    links
}
/// Per corner, the corners it is joined to by town patches' sides off the river channel (not
/// `cut`), or by links over it.
fn joins(mesh: &Mesh, site: &Site, vf: &[Vec<usize>], usable: &dyn Fn(usize) -> bool, cut: &dyn Fn(usize, usize) -> bool) -> Vec<Vec<usize>> {
    let in_river = |v: usize| site.near_river(mesh.pos[v], 0.0);
    let mut nbs: Vec<Vec<usize>> = vec![Vec::new(); mesh.pos.len()];
    let mut join = |a: usize, b: usize| {
        if !nbs[a].contains(&b) {
            nbs[a].push(b);
            nbs[b].push(a);
        }
    };
    for face in (0..mesh.faces.len()).filter(|&i| usable(i)).map(|i| &mesh.faces[i]) {
        for e in 0..face.len() {
            let (a, b) = (face[e], face[(e + 1) % face.len()]);
            if !cut(a, b) && !in_river(a) && !in_river(b) {
                join(a, b);
            }
        }
    }
    for (a, _, b) in bank_links(mesh, site, vf, usable) {
        join(a, b);
    }
    nbs
}
