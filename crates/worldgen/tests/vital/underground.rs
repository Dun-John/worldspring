//! Underground sites: the guarantee, paired links, cellars, designed sites, climbing,
//! the site index and cellar entrances.

use super::*;

/// Seed 1 with every theme of site at every size, for the tests of what lies underground.
fn themed_world() -> &'static (World, worldgen::t0::T0) {
    static MADE: std::sync::OnceLock<(World, worldgen::t0::T0)> = std::sync::OnceLock::new();
    MADE.get_or_init(make_themed)
}

fn make_themed() -> (World, worldgen::t0::T0) {
    use worldgen::town;
    use worldgen::under::{SiteSize, THEMES};
    let (base, mut t0) = first_world();
    // Every theme at every size, as created sites (bare entrances on dry land clear of other
    // layouts); the huge ones as deep as a site goes, the rest 1 to 6 levels.
    let sea = base.params().sea_level_ft;
    let g = &base.geom;
    let spots: Vec<[f64; 2]> = (0..90 * 60)
        .map(|k| [(k % 90) as f64 / 90.0 * g.map_w_ft + 1_000.0, (k / 90) as f64 / 60.0 * g.map_h_ft + 1_000.0])
        .filter(|p| {
            let h = t0.sample(p[0], p[1], 20.0);
            h > sea + 20.0 && (t0.sample_water(p[0], p[1]) as f64) < h && town::layouts_near(&base, &t0, [p[0] - 300.0, p[1] - 300.0, p[0] + 300.0, p[1] + 300.0]).is_empty()
        })
        .collect();
    let mut file = base.file.clone();
    for (i, (t, size)) in THEMES.iter().flat_map(|t| SiteSize::ALL.map(|s| (t, s))).enumerate() {
        let p = spots[i * spots.len() / (THEMES.len() * 4)];
        let levels = if size == SiteSize::Huge { worldgen::under::MAX_LEVELS } else { 1 + (i % 6) as u8 };
        file.edits.created.push(worldgen::world::Created {
            id: format!("c:{i}"),
            kind: "entrance".into(),
            x: p[0],
            y: p[1],
            name: format!("{} {}", t.key, size.name()),
            under: Some(t.kind.key().into()),
            size: Some(size.name().into()),
            levels: Some(levels),
            theme: Some(t.key.into()),
            ..Default::default()
        });
    }
    let world = World::new(file).unwrap();
    t0.apply_edits(&world);
    (world, t0)
}

#[test]
fn designed_sites_guarantee() {
    let (world, t0) = themed_world();
    designed_site(world, t0);
}

#[test]
fn cellars_and_paired_links() {
    let (world, t0) = themed_world();
    designed_cellars(world, t0);
    paired_links(world, t0);
}

/// M6: every underground site opens where its entrance is on the surface, has at least two
/// levels joined by a way down and a way up on the same square, can be walked end to end
/// (around blocking furniture), and ends in one boss chamber on its deepest level that is a
/// dead end (nothing else on the level is reached through it) apart from at most one side way in
/// (a door, secret or not, or an arch on a natural level). Sewers match the streets above:
/// their tunnels lie under paved streets, and the streets over dry ground have sewer beneath.
/// Each site generates within 300 ms.
#[test]
fn underground_guarantee() {
    use worldgen::interior::{self, Level};
    use worldgen::town::{self, geom};
    let (world, t0) = themed_world();
    // Squares reached from `start` over floor, stepping between rooms only through doors (any
    // step on a natural level), never onto `blocked`.
    let flood = |lv: &Level, nx: usize, ny: usize, start: usize, blocked: &dyn Fn(usize) -> bool| {
        let door = |a: usize, b: usize| {
            let (ia, ja, ib, jb) = ((a % nx) as f32, (a / nx) as f32, (b % nx) as f32, (b / nx) as f32);
            // The shared edge of two neighbouring squares.
            let (p, q) = if ja == jb { ([ia.max(ib), ja], [ia.max(ib), ja + 1.0]) } else { ([ia, ja.max(jb)], [ia + 1.0, ja.max(jb)]) };
            lv.doors.iter().any(|d| (d.a == p && d.b == q) || (d.a == q && d.b == p))
        };
        let mut seen = vec![false; nx * ny];
        let mut stack = vec![start];
        seen[start] = true;
        while let Some(k) = stack.pop() {
            let (i, j) = (k % nx, k / nx);
            for q in [(i > 0).then(|| k - 1), (i + 1 < nx).then(|| k + 1), (j > 0).then(|| k - nx), (j + 1 < ny).then(|| k + nx)].into_iter().flatten() {
                if seen[q] || lv.cells[q] < 0 || blocked(q) {
                    continue;
                }
                if !lv.natural && lv.cells[q] != lv.cells[k] && !door(k, q) {
                    continue;
                }
                seen[q] = true;
                stack.push(q);
            }
        }
        seen
    };
    // Every way to another site leads to one that has a way straight back.
    let links_back = |tag: &str, it: &interior::Interior| {
        for lv in &it.levels {
            for k in &lv.links {
                let there = interior::generate_id(world, t0, &k.to).unwrap_or_else(|| panic!("{tag}: a way to {} that doesn't exist", k.to));
                assert!(there.levels.iter().any(|l2| l2.links.iter().any(|b| b.to == it.id)), "{tag}: {} has no way back", k.to);
            }
        }
    };
    let check = |tag: &str, it: &interior::Interior, l: &town::Layout, entrance: Option<[f64; 2]>| {
        links_back(tag, it);
        let (nx, ny) = (it.nx, it.ny);
        let n = it.levels.len();
        assert!(n >= 1, "{tag}: no levels");
        assert_eq!(it.entry_level, n - 1, "{tag}: the way in is not on the top level");
        let at = |lv: &Level, kind: &str| lv.furniture.iter().filter(|f| f.kind == kind).map(|f| f.y as usize * nx + f.x as usize).collect::<Vec<_>>();
        // The way in sits on the surface entrance (a sewer section without a grate is entered
        // from its neighbours: walk it from any square).
        let exit = at(&it.levels[n - 1], "exit");
        let mut start = match entrance {
            Some(e_at) => {
                // (A sewer section has a way up at each of its grates.)
                assert!(exit.len() == 1 || (it.function == "sewer" && !exit.is_empty()), "{tag}: {} ways in", exit.len());
                let near = |k: usize| geom::dist(interior::to_world(it, (k % nx) as f64 + 0.5, (k / nx) as f64 + 0.5), e_at);
                let k = *exit.iter().min_by(|&&a, &&b| near(a).total_cmp(&near(b))).unwrap();
                assert!(near(k) < 8.0, "{tag}: the way in is {:.0} ft from the entrance", near(k));
                k
            }
            None => {
                assert!(exit.is_empty(), "{tag}: a way in with no entrance above");
                // From the way up (deep dungeons), else any square no furniture stands on.
                let top = &it.levels[n - 1];
                let held = |q: usize| top.furniture.iter().any(|f| f.blocks_move && (f.x as usize..(f.x + f.w) as usize).contains(&(q % nx)) && (f.y as usize..(f.y + f.h) as usize).contains(&(q / nx)));
                at(top, "up").first().copied().or_else(|| (0..nx * ny).find(|&q| top.cells[q] >= 0 && !held(q))).unwrap_or_else(|| panic!("{tag}: no floor"))
            }
        };
        // Levels bottom to top: each but the deepest has a way down onto the way up below.
        for li2 in (0..n).rev() {
            let lv = &it.levels[li2];
            let down = at(lv, "down");
            if li2 == 0 {
                assert!(down.is_empty(), "{tag}: a way down from the deepest level");
            } else {
                assert_eq!(down.len(), 1, "{tag} {}: {} ways down", lv.name, down.len());
                assert_eq!(at(&it.levels[li2 - 1], "up"), down, "{tag} {}: the way down and the way up below differ", lv.name);
            }
            // Everything is reached, around blocking furniture too.
            // (Deep water and chasms block but where a rope bridge or stepping stones cross them.)
            let blocks: Vec<bool> = worldgen::under::blocked_squares(&lv.furniture, nx, ny);
            assert!(!blocks[start] && lv.cells[start] >= 0, "{tag} {}: the way in is not open floor", lv.name);
            for f in &lv.furniture {
                for j in f.y..f.y + f.h {
                    for i in f.x..f.x + f.w {
                        assert!(lv.cells[j as usize * nx + i as usize] >= 0, "{tag} {}: {} in the rock", lv.name, f.name);
                    }
                }
            }
            let seen = flood(lv, nx, ny, start, &|q| blocks[q]);
            let lost = (0..nx * ny).filter(|&q| lv.cells[q] >= 0 && !blocks[q] && !seen[q]).count();
            assert_eq!(lost, 0, "{tag} {}: {lost} squares unreachable", lv.name);
            r5_no_climb(tag, lv, nx, ny, start);
            if li2 > 0 {
                start = at(lv, "down")[0];
            }
        }
        // One boss chamber, on the deepest level, a dead end apart from one side way at most.
        let boss: Vec<(usize, usize)> = it.levels.iter().enumerate().flat_map(|(li2, lv)| lv.rooms.iter().enumerate().filter(|(_, r)| r.kind == worldgen::under::BOSS && r.squares > 0).map(move |(ri, _)| (li2, ri))).collect();
        assert_eq!(boss.len(), 1, "{tag}: {} boss chambers", boss.len());
        let (bl, br) = boss[0];
        assert_eq!(bl, 0, "{tag}: the boss chamber is not on the deepest level");
        let deep = &it.levels[0];
        // (From the way up; a site of one level from its way in.)
        let up = at(deep, "up").first().or(at(deep, "exit").first()).copied().unwrap_or_else(|| panic!("{tag}: no way onto the deepest level"));
        let seen = flood(deep, nx, ny, up, &|q| deep.cells[q] == br as i16);
        let cut = (0..nx * ny).filter(|&q| deep.cells[q] >= 0 && deep.cells[q] != br as i16 && !seen[q]).count();
        assert_eq!(cut, 0, "{tag}: {cut} squares are reached only through the boss chamber");
        // (Its doors: a built level's way in and one more; a natural level's way in is open floor, so one.)
        let ways = deep.doors.iter().filter(|d| d.rooms.contains(&(br as i16))).count();
        assert!(ways <= if deep.natural { 1 } else { 2 }, "{tag}: {ways} doors into the boss chamber");
        // Locked doors open in order: each key reached without its lock, every square in the end.
        let order = worldgen::under::design::key_order(it);
        assert!(order.is_empty(), "{tag}: keys out of order: {order:?}");
        if it.function == "sewer" {
            let top = &it.levels[n - 1];
            let streets = worldgen::under::street_segments(l);
            let reach = worldgen::under::SEWER_REACH_FT + 0.01;
            // (Or the tunnel out to an outfall: from a street to its mouth.)
            let corner = interior::to_world(it, 0.0, 0.0);
            let mouths = worldgen::under::outfalls(world, t0, l, worldgen::under::sewer_section([corner[0] + 1.0, corner[1] + 1.0]));
            let out = |c: [f64; 2]| {
                mouths.iter().any(|o| {
                    let mid = |q: [usize; 2]| interior::to_world(it, q[0] as f64 + 0.5, q[1] as f64 + 0.5);
                    geom::seg_dist(c, mid(o.from), mid(o.to)) <= worldgen::under::SEWER_REACH_FT * 1.42
                })
            };
            for q in 0..nx * ny {
                let r = top.cells[q];
                if r >= 0 && top.rooms[r as usize].kind == "sewer tunnel" {
                    let c = interior::to_world(it, (q % nx) as f64 + 0.5, (q / nx) as f64 + 0.5);
                    assert!(streets.iter().any(|&(a, b, _)| geom::seg_dist(c, a, b) <= reach) || out(c), "{tag}: a sewer tunnel under no street at {c:?}");
                }
            }
            let wet = |p: [f64; 2]| t0.sample_water(p[0], p[1]) as f64 > t0.sample(p[0], p[1], 5.0);
            let (mut points, mut missed) = (0, 0);
            for &(a, b, _) in &streets {
                let steps = (geom::dist(a, b) / 2.5).ceil().max(1.0) as usize;
                for s in 0..=steps {
                    let p = geom::lerp(a, b, s as f64 / steps as f64);
                    let g = interior::to_grid(it, p);
                    // The whole section, edges included: neighbouring sections line up only
                    // if neither drops its edge runs.
                    if g[0] < 0.0 || g[1] < 0.0 || g[0] >= nx as f64 || g[1] >= ny as f64 || wet(p) {
                        continue;
                    }
                    points += 1;
                    if top.cells[g[1] as usize * nx + g[0] as usize] < 0 {
                        missed += 1;
                    }
                }
            }
            // (One in fifty, or one in a section with fewer: a corner square cut off by water.)
            assert!(missed * 50 <= points.max(50), "{tag}: {missed} of {points} street points have no sewer beneath");
        }
    };
    // (Its slowest site, sites by kind, sites designed, shaped rooms, pockets, sewer sections.)
    let found = in_parallel(0..town::layout_count(t0), |li| {
        let (mut worst_ms, mut kinds) = (0.0f64, std::collections::BTreeMap::<&str, usize>::new());
        let (mut designed, mut shaped_rooms) = (0, 0);
        let (mut pockets, mut sections) = (0usize, 0usize);
        let l = town::layout(world, t0, li);
        for (k, e) in l.entrances.iter().enumerate() {
            let tag = format!("u:{li}:{k} ({})", e.kind.name());
            let t = std::time::Instant::now();
            let it = interior::generate_id(world, t0, &format!("u:{li}:{k}")).unwrap_or_else(|| panic!("{tag}: no site"));
            worst_ms = worst_ms.max(t.elapsed().as_secs_f64() * 1e3);
            *kinds.entry(e.kind.name()).or_default() += 1;
            check(&tag, &it, &l, Some(e.at));
            // The designer holds sites to the same rules, and copies one exactly (as a design,
            // and through the text form agents write).
            if e.kind != worldgen::under::UnderKind::Sewer {
                use worldgen::under::design;
                // (As generated: a planned dungeon's hidden stair is put in afterwards, on either.)
                let it = interior::generated_id(world, t0, &it.id).unwrap();
                let d = design::SiteDesign::from_interior(&it);
                let problems = design::check(&it, Some(d.entry));
                assert!(problems.is_empty(), "{tag}: the designer finds {problems:?}");
                let mut again = d.build(&it.id, it.settlement, it.building, &Default::default());
                worldgen::sitelinks::dress(world, t0, li, &mut again);
                assert_eq!(serde_json::to_string(&again).unwrap(), serde_json::to_string(&it).unwrap(), "{tag}: its design builds something else");
                let text = design::to_text(&d, &|_, _| None).unwrap_or_else(|e| panic!("{tag}: {e}"));
                // (Over the same site emptied: the text says it all.)
                let mut blank = d.clone();
                for lv in &mut blank.levels {
                    *lv = design::DesignLevel { elevation_ft: lv.elevation_ft, natural: lv.natural, cells: vec![-1, (it.nx * it.ny) as i32], ..Default::default() };
                }
                let (back, names) = design::from_text(&text, &blank).unwrap_or_else(|e| panic!("{tag}: {e}\n{text}"));
                // (Rooms left with no squares are not in the text: chambers, after the last one used.)
                let mut same = d.clone();
                for lv in &mut same.levels {
                    let cells = design::decode(&lv.cells, it.nx * it.ny).unwrap();
                    let used = |r: usize| cells.contains(&(r as i16));
                    while lv.rooms.len() > 0 && !used(lv.rooms.len() - 1) {
                        lv.rooms.pop();
                    }
                    for (r, room) in lv.rooms.iter_mut().enumerate() {
                        if !used(r) {
                            *room = design::DesignRoom { kind: design::CHAMBER.into(), ..Default::default() };
                        }
                    }
                }
                assert!(names.is_empty() && back == same, "{tag}: its text reads back as something else");
                designed += 1;
                // Shaped rooms come back as well: every third room given a shape in turn (its squares
                // fitted to it; one whose squares can't be is built square), as built and as text.
                use worldgen::interior::shape;
                let mut shaped = d.clone();
                let mut turn = 0;
                for li2 in 0..shaped.levels.len() {
                    for ri in (0..shaped.levels[li2].rooms.len()).step_by(3) {
                        let code = [shape::ROUND, shape::OCTAGON, shape::APSE_N, shape::APSE_E, shape::APSE_S, shape::APSE_W, shape::CHAMFERED, shape::CAVERN][turn % 8];
                        turn += 1;
                        // (Refused where another room or a rule is in the way: nothing changes; taken,
                        // the site keeps every rule.)
                        // (Checked the cheap way round: the change alone, then held to the rules.)
                        let mut next = shaped.clone();
                        if next.set_shape(li2, ri, code).is_err() {
                            assert!(next == shaped, "{tag}: a shape refused, yet the design changed");
                            continue;
                        }
                        if next.problems(world, t0, &it.id).unwrap().1.iter().all(|p| !p.blocking) {
                            shaped = next;
                        } else {
                            let before = shaped.clone();
                            assert!(shaped.set_shape_checked(world, t0, &it.id, li2, ri, code).is_err() && shaped == before, "{tag}: a shape that breaks a rule is taken");
                        }
                    }
                }
                let built = shaped.build(&it.id, it.settlement, it.building, &Default::default());
                let mut kept = shaped.clone();
                for (lv, b) in kept.levels.iter_mut().zip(&built.levels) {
                    for (ri, (r, br)) in lv.rooms.iter_mut().zip(&b.rooms).enumerate() {
                        if br.shape != r.shape {
                            assert!(br.squares == 0 || !shape::fits(&b.cells, it.nx, ri as i16, r.shape), "{tag}: a room fitting its shape built square");
                            r.shape = 0;
                        } else if r.shape != 0 {
                            shaped_rooms += 1;
                        }
                    }
                }
                // (Doors in any order: a doorway moved round a shape's corner comes last in the design.)
                let doors_sorted = |mut d: design::SiteDesign| {
                    d.levels.iter_mut().for_each(|lv| lv.doors.sort());
                    d
                };
                let (fa, fb) = (doors_sorted(design::SiteDesign::from_interior(&built)), doors_sorted(kept.clone()));
                assert!(fa == fb, "{tag}: its shaped rooms don't come back from what it builds");
                let text = design::to_text(&kept, &|_, _| None).unwrap_or_else(|e| panic!("{tag}: {e}"));
                assert!(design::from_text(&text, &kept).unwrap_or_else(|e| panic!("{tag}: {e}\n{text}")).0 == kept, "{tag}: its shaped rooms' text reads back as something else");
            }
            // A created site is what it was asked to be.
            if let Some(c) = li.checked_sub(t0.settlements.len() + t0.base_pois).and_then(|c| world.file.edits.created.get(c)) {
                assert_eq!(it.levels.len(), c.levels.unwrap() as usize, "{tag} ({}): levels", c.name);
                assert_eq!(it.theme, c.theme.as_deref(), "{tag} ({}): theme", c.name);
            }
        }
        // Every section of a city's sewers, grate or not.
        let streets = worldgen::under::street_segments(&l);
        if !l.entrances.iter().any(|e| e.kind == worldgen::under::UnderKind::Sewer) {
            return (worst_ms, kinds, designed, shaped_rooms, pockets, sections);
        }
        let s = worldgen::under::SEWER_SECTION_FT;
        let sec = |v: f64| (v / s).floor() as i64;
        let (x0, y0) = streets.iter().fold((i64::MAX, i64::MAX), |m, (a, b, _)| (m.0.min(sec(a[0].min(b[0]))), m.1.min(sec(a[1].min(b[1])))));
        let (x1, y1) = streets.iter().fold((i64::MIN, i64::MIN), |m, (a, b, _)| (m.0.max(sec(a[0].max(b[0]))), m.1.max(sec(a[1].max(b[1])))));
        let mut n_sec = 0;
        for sy in y0..=y1 {
            for sx in x0..=x1 {
                let id = format!("w:{li}:{sx}:{sy}");
                let t = std::time::Instant::now();
                let Some(it) = interior::generate_id(world, t0, &id) else { continue };
                worst_ms = worst_ms.max(t.elapsed().as_secs_f64() * 1e3);
                let grate = l.entrances.iter().find(|e| e.kind == worldgen::under::UnderKind::Sewer && worldgen::under::sewer_section(e.at) == [sx as f64 * s, sy as f64 * s]).map(|e| e.at);
                check(&format!("{id} (sewer section)"), &it, &l, grate);
                n_sec += 1;
                // Its mouths in the banks (`under::outfalls`): each a way out standing at its tunnel's end, by
                // its mouth on the surface, on dry ground; and no others.
                let mouths = worldgen::under::outfalls(world, t0, &l, [sx as f64 * s, sy as f64 * s]);
                let ends: Vec<_> = it.levels[it.levels.len() - 1].furniture.iter().filter(|f| f.kind == "outfall").collect();
                assert_eq!(ends.len(), mouths.len(), "{id}: outfalls below and in the banks");
                *kinds.entry("outfalls").or_default() += mouths.len();
                for o in &mouths {
                    let f = ends.iter().find(|f| [f.x as usize, f.y as usize] == o.to).unwrap_or_else(|| panic!("{id}: no outfall at {:?}", o.to));
                    assert_eq!(f.back, Some(o.back()), "{id}: the outfall's wall");
                    let at = interior::to_world(&it, f.x as f64 + 0.5, f.y as f64 + 0.5);
                    assert!(town::geom::dist(at, o.at) <= 20.0, "{id}: {} ft from the outfall to its mouth", town::geom::dist(at, o.at));
                    let q = f.y as usize * it.nx + f.x as usize;
                    assert!(it.levels[it.levels.len() - 1].cells[q] >= 0, "{id}: an outfall in the rock");
                    assert!(l.buildings.iter().all(|b| !town::geom::contains(&b.poly, o.at)), "{id}: a mouth under a building");
                }
                // Its pocket (`under::pockets`), if any: reached with the rest (`check`), at least 4 squares inside
                // the section, and the same whatever was generated before it.
                let top = &it.levels[it.levels.len() - 1];
                let (nx, ny) = (it.nx, it.ny);
                let rooms: Vec<usize> = (0..nx * ny).filter(|&q| top.cells[q] >= 0 && { let k = top.rooms[top.cells[q] as usize].kind; worldgen::under::is_pocket_room(k) && !k.ends_with("passage") }).collect();
                // A deep pocket's site (`y:`): its way in on the threshold's stairs, held to every site's rules.
                let yid = worldgen::under::pocket_id(li, sx, sy);
                if let Some(down) = top.links.iter().find(|k| k.to == yid) {
                    let t = std::time::Instant::now();
                    let deep = interior::generate_id(world, t0, &yid).unwrap_or_else(|| panic!("{yid}: no deep site under the threshold"));
                    worst_ms = worst_ms.max(t.elapsed().as_secs_f64() * 1e3);
                    *kinds.entry("deep pockets").or_default() += 1;
                    let at = interior::to_world(&it, down.x as f64 + 0.5, down.y as f64 + 0.5);
                    check(&format!("{yid} (deep pocket)"), &deep, &l, Some(at));
                    assert!((2..=4).contains(&deep.levels.len()), "{yid}: {} levels", deep.levels.len());
                    // (Designed like any site: its generated plan read back as a design breaks no rule.)
                    if kinds["deep pockets"] <= 3 {
                        let v: serde_json::Value = serde_json::from_str(&worldgen::under::design::design_json(world, t0, &yid, None, None)).unwrap();
                        assert!(v["error"].is_null() && v["problems"].as_array().is_some_and(|p| p.is_empty()), "{yid}: as a design: {} {}", v["error"], v["problems"]);
                    }
                }
                if !rooms.is_empty() {
                    pockets += 1;
                    assert!(rooms.iter().all(|&q| (4..nx - 4).contains(&(q % nx)) && (4..ny - 4).contains(&(q / nx))), "{id}: a pocket within 4 squares of the section's edge");
                    if pockets % 4 == 1 {
                        let _ = interior::generate_id(world, t0, &format!("w:{li}:{}:{sy}", sx + 1));
                        let again = interior::generate_id(world, t0, &id).unwrap();
                        assert_eq!(serde_json::to_string(&again).unwrap(), serde_json::to_string(&it).unwrap(), "{id}: its pocket differs a second time");
                    }
                }
            }
        }
        assert!(n_sec > 0, "layout {li}: no sewer sections");
        sections += n_sec;
        // Keeps' deep dungeons, and the cellars that open into the sewers.
        for (k, b) in l.buildings.iter().enumerate() {
            let bi = b.id;
            if interior::has_deep_dungeon(&l.buildings[k]) {
                let id = format!("k:{li}:{bi}");
                let t = std::time::Instant::now();
                let it = interior::generate_id(world, t0, &id).unwrap_or_else(|| panic!("{id}: no deep dungeons"));
                worst_ms = worst_ms.max(t.elapsed().as_secs_f64() * 1e3);
                *kinds.entry("deep dungeons").or_default() += 1;
                check(&format!("{id} (deep dungeons)"), &it, &l, None);
                // A great castle's or a capital's is planned: a lock on every level, and the hidden stair from its
                // foot to the keep's upper floors, each end leading to the other.
                if worldgen::under::planned(world, t0, &l, b).is_some() {
                    assert!(it.levels.len() == 3 && it.levels.iter().all(|lv| lv.doors.iter().any(|d| d.lock != 0)), "{id}: a planned level with no lock");
                    let keep = interior::generate_id(world, t0, &format!("b:{li}:{bi}")).unwrap();
                    let end = |it: &interior::Interior, to: &str| it.levels.iter().enumerate().find_map(|(li2, lv)| lv.links.iter().find(|k| k.to == to && k.far.is_some()).map(|k| (li2, k.x, k.y, k.far.clone().unwrap())));
                    let rooms = |it: &interior::Interior| it.levels.iter().map(|lv| format!("{}: {}", lv.z, lv.rooms.iter().filter(|r| r.squares > 0).map(|r| r.kind).collect::<Vec<_>>().join(", "))).collect::<Vec<_>>().join("; ");
                    let (Some(foot), Some(head)) = (end(&it, &keep.id), end(&keep, &id)) else { panic!("{id}: no hidden stair ({:?}; below {}; above {})", b.func.map(|f| town::catalog::CATALOG[f as usize].key), rooms(&it), rooms(&keep)) };
                    assert!((foot.3.level, foot.3.x, foot.3.y) == (head.0, head.1, head.2) && (head.3.level, head.3.x, head.3.y) == (foot.0, foot.1, foot.2), "{id}: the hidden stair's ends differ");
                    assert!(foot.0 == 0 && keep.levels[head.0].z > 0, "{id}: the hidden stair joins the wrong floors");
                    *kinds.entry("planned dungeons").or_default() += 1;
                }
            }
            if worldgen::under::sewer_link_of(t0, &l, &l.buildings[k]).is_some() {
                let id = format!("b:{li}:{bi}");
                let it = interior::generate_id(world, t0, &id).unwrap();
                assert!(it.levels[0].links.iter().any(|k| k.to.starts_with("w:")), "{id}: no way into the sewers");
                links_back(&id, &it);
                *kinds.entry("sewer cellars").or_default() += 1;
            }
        }
        (worst_ms, kinds, designed, shaped_rooms, pockets, sections)
    });
    let (mut worst_ms, mut kinds) = (0.0f64, std::collections::BTreeMap::<&str, usize>::new());
    let (mut designed, mut shaped_rooms) = (0, 0);
    let (mut pockets, mut sections) = (0usize, 0usize);
    for (ms, k, d, r, p, s) in found {
        worst_ms = worst_ms.max(ms);
        k.into_iter().for_each(|(kind, n)| *kinds.entry(kind).or_default() += n);
        (designed, shaped_rooms, pockets, sections) = (designed + d, shaped_rooms + r, pockets + p, sections + s);
    }
    for kind in ["dungeon", "crypt", "cave", "mine", "lava tube", "sewer", "catacombs", "deep dungeons", "sewer cellars", "deep pockets", "planned dungeons"] {
        assert!(kinds.get(kind).copied().unwrap_or(0) > 0, "no {kind} in the world: {kinds:?}");
    }
    assert!(worst_ms < 300.0, "slowest underground site took {worst_ms:.1} ms");
    // About two sewer sections in five have a pocket (some roll one and find no room for it).
    let rate = pockets as f64 / sections.max(1) as f64;
    eprintln!("sewer pockets: {pockets} of {sections} sections ({rate:.2}), {} deep; slowest site {worst_ms:.1} ms", kinds.get("deep pockets").copied().unwrap_or(0));
    assert!((0.3..=0.5).contains(&rate), "sewer pockets in {pockets} of {sections} sections");
    assert!(designed > 0, "no site to design");
    assert!(shaped_rooms > 100, "too few shaped rooms built ({shaped_rooms})");
    ruined_castles();
}

/// Every castle in ruins has a way down, and some of those half fallen (the world's own, each kind placed, one drawn by hand): in its yard on dry
/// ground, clear of walls, towers and buildings, walked to from outside, into a site whose way in is under it.
fn ruined_castles() {
    use worldgen::town::{self, geom};
    use worldgen::world::{CASTLE_TYPES, Created};
    use worldgen::{agent, interior};
    let way = |tag: &str, world: &World, t0: &worldgen::t0::T0, li: usize| -> interior::Interior {
        let l = town::layout(world, t0, li);
        let e = *l.entrances.first().unwrap_or_else(|| panic!("{tag}: no way down"));
        let edge = |p: &[[f64; 2]], q: [f64; 2]| (0..p.len()).map(|k| geom::seg_dist(q, p[k], p[(k + 1) % p.len()])).fold(f64::MAX, f64::min);
        let towers = interior::towers(&l);
        let wall = |q: [f64; 2]| l.walls.iter().flat_map(|w| w.windows(2)).map(|s| geom::seg_dist(q, s[0], s[1])).fold(f64::MAX, f64::min);
        let free = |q: [f64; 2], by: f64| wall(q) >= by && towers.iter().all(|t| geom_dist(q, t.0) >= t.1 + by - 4.0) && l.buildings.iter().all(|b| !geom::contains(&b.poly, q) && edge(&b.poly, q) >= by - 4.0);
        assert!(free(e.at, 9.0), "{tag}: the way down at {:?} is in a wall, tower or building: {:.1} ft from a wall, towers {:?}, buildings {:?}", e.at, wall(e.at), towers.iter().map(|t| geom_dist(e.at, t.0) - t.1).fold(f64::MAX, f64::min), l.buildings.iter().map(|b| (geom::contains(&b.poly, e.at), edge(&b.poly, e.at).round(), b.poly.len(), geom::bbox(&b.poly).map(|v| v.round()))).collect::<Vec<_>>());
        // Walked out from it, on 5-ft squares: round walls, towers and buildings, and off its ways, stairs and decks neither up
        // a cliff (over 45 degrees), through water nor over its moat.
        let r = l.radius + 80.0;
        let n = (2.0 * r / 5.0) as i64;
        let at = |k: i64| [l.center[0] - r + (k % n) as f64 * 5.0, l.center[1] - r + (k / n) as f64 * 5.0];
        let start = (((e.at[1] - l.center[1] + r) / 5.0).round() as i64) * n + ((e.at[0] - l.center[0] + r) / 5.0).round() as i64;
        let rect = [l.center[0] - r, l.center[1] - r, l.center[0] + r, l.center[1] + r];
        let shore = town::Shore::new(world, t0, rect);
        let over = worldgen::lod::bluffs::Over::rect(world, t0, rect);
        let lattice = world.geom.spacing_ft(world.geom.first_refine_level - 1);
        let ground = |q: [f64; 2]| t0.ground_at(q[0], q[1], lattice) + over.at(q[0], q[1]);
        let way = |q: [f64; 2]| {
            let on = |pts: &[[f64; 2]], w: f64| pts.windows(2).any(|s| geom::seg_dist(q, s[0], s[1]) <= (0.5 * w).max(3.6));
            l.roads.iter().any(|r| on(&r.0, r.2)) || l.stairs.iter().any(|s| on(&s.pts, s.width)) || l.bridges.iter().any(|b| geom::contains(b, q)) || l.moats.iter().any(|m| m.bridged(q))
        };
        // (A water hold's islet is raised out of its lake.)
        let dry = |q: [f64; 2]| way(q) || ((!shore.wet(q) || over.at(q[0], q[1]) > 2.0) && !l.moats.iter().any(|m| m.spot(q).is_some_and(|s| s.inside())));
        assert!(dry(e.at), "{tag}: the way down at {:?} is under water", e.at);
        let (mut seen, mut stack, mut out) = (vec![false; (n * n) as usize], vec![start], false);
        while let Some(k) = stack.pop() {
            let (i, j) = (k % n, k / n);
            if i == 0 || j == 0 || i == n - 1 || j == n - 1 {
                out = true;
                break;
            }
            for q in [k - 1, k + 1, k - n, k + n] {
                let (a, b) = (at(k), at(q));
                if !seen[q as usize] && free(b, 4.0) && dry(b) && ((ground(a) - ground(b)).abs() <= 5.0 || (way(a) && way(b))) {
                    seen[q as usize] = true;
                    stack.push(q);
                }
            }
        }
        assert!(out, "{tag}: the way down at {:?} is shut in ({} squares reached)", e.at, seen.iter().filter(|s| **s).count());
        let it = interior::generate_id(world, t0, &format!("u:{li}:{}", e.id)).unwrap_or_else(|| panic!("{tag}: its way down leads nowhere"));
        let top = &it.levels[it.entry_level];
        let up = top.furniture.iter().find(|f| f.kind == "exit").unwrap_or_else(|| panic!("{tag}: no way back up"));
        assert!(geom_dist(interior::to_world(&it, up.x as f64 + 0.5, up.y as f64 + 0.5), e.at) < 8.0, "{tag}: the way up is not under the way down");
        it
    };
    let found = in_parallel(1..=4u32, |seed| {
        let world = World::from_json(&world_json(seed)).unwrap();
        let t0 = made_t0(&world);
        let (mut n, mut halves) = (0usize, [0usize; 2]);
        for c in worldgen::lod::crags::all(&world, &t0) {
            let li = t0.settlements.len() + c.poi;
            let l = town::layout(&world, &t0, li);
            let whole = l.buildings.iter().all(|b| b.structure == town::Structure::Ruin);
            // (Some of those half fallen, their keep still roofed, have one too.)
            let half = !whole && c.kind == worldgen::lod::crags::CragKind::Patched;
            if half {
                halves[l.entrances.is_empty() as usize] += 1;
            }
            if whole || (half && !l.entrances.is_empty()) {
                let tag = format!("seed {seed}, castle {li} ({:?})", c.kind);
                way(&tag, &world, &t0, li);
                n += whole as usize;
                // A building drawn by hand on the way down: it lies elsewhere in the yard, clear of that too (a hold's gate and
                // an abbey's crypt stay where they were cut); one drawn elsewhere moves nothing.
                use worldgen::lod::crags::CragKind;
                if !matches!(c.kind, CragKind::Face | CragKind::Abbey) {
                    let was = l.entrances[0].at;
                    let hut = |p: [f64; 2]| Created { id: "c:0".into(), kind: "building".into(), name: "Hut".into(), x: p[0], y: p[1], poly: vec![[p[0] - 10.0, p[1] - 8.0], [p[0] + 10.0, p[1] - 8.0], [p[0] + 10.0, p[1] + 8.0], [p[0] - 10.0, p[1] + 8.0]], ..Default::default() };
                    let with = |p: [f64; 2]| {
                        let mut f = world.file.clone();
                        f.edits.created.push(hut(p));
                        World::new(f).unwrap()
                    };
                    let on = with(was);
                    // (One half fallen goes without when its yard has no other good room.)
                    if half && town::layout(&on, &t0, li).entrances.is_empty() {
                        continue;
                    }
                    way(&format!("{tag}, built on"), &on, &t0, li);
                    let e = town::layout(&on, &t0, li).entrances[0].at;
                    let p = &on.file.edits.created[0].poly;
                    assert!(!geom::contains(p, e) && (0..4).all(|k| geom::seg_dist(e, p[k], p[(k + 1) % 4]) >= 9.0), "{tag}: the way down at {e:?} is in a building drawn by hand");
                    assert_eq!(town::layout(&with([was[0] + 60.0, was[1]]), &t0, li).entrances[0].at, was, "{tag}: a building drawn elsewhere moved the way down");
                }
            }
        }
        (n, halves)
    });
    eprintln!("ruined castles by seed, each with a way down, and those half fallen with and without one: {found:?}");
    assert!(found.iter().map(|f| f.0).sum::<usize>() > 0, "no castle in ruins");
    assert!((0..2).all(|k| found.iter().map(|f| f.1[k]).sum::<usize>() > 0), "of the castles half fallen, some have a way down and some none: {found:?}");
    // Placed and drawn: each kind, a plain one, one without a keep on an uneven outline, the smallest.
    let world = World::from_json(&world_json(1)).unwrap();
    let t0 = made_t0(&world);
    let make = |k: usize, p: [f64; 2]| -> Created {
        let sq = |h: f64| vec![[p[0] - h, p[1] - h], [p[0] + h, p[1] - h], [p[0] + h, p[1] + h], [p[0] - h, p[1] + h]];
        let mut c = Created { id: "c:0".into(), kind: "castle".into(), name: "Broken Hold".into(), x: p[0], y: p[1], structure: Some("ruin".into()), poly: sq(150.0), ..Default::default() };
        match k {
            0..8 => {
                // (As Places puts each kind down: `placedCastle` in the app's `editor/works.ts`.)
                let bx = |w: f64, h: f64| vec![[-w, -h], [w, -h], [w, h], [-w, h]];
                let round = |r: f64, c: f64| vec![[-c, -r], [c, -r], [r, -c], [r, c], [c, r], [-c, r], [-r, c], [-r, -c]];
                c.poly = match CASTLE_TYPES[k] {
                    "ridge" => bx(90.0, 170.0),
                    "ringed" => round(210.0, 85.0),
                    "abbey" => bx(160.0, 150.0),
                    "spire" | "water" => round(145.0, 60.0),
                    _ => bx(145.0, 125.0),
                };
                c.gate = (CASTLE_TYPES[k] == "ridge").then_some(2);
                c.poly.iter_mut().for_each(|q| *q = [q[0] + p[0], q[1] + p[1]]);
                c.castle_type = Some(CASTLE_TYPES[k].into());
            }
            8 => (c.under, c.size, c.levels, c.theme) = (Some("crypt".into()), Some("small".into()), Some(2), Some("tomb".into())),
            9 => (c.keep, c.poly) = (Some(false), vec![[p[0] - 140.0, p[1] - 90.0], [p[0] + 60.0, p[1] - 130.0], [p[0] + 150.0, p[1] + 20.0], [p[0] + 10.0, p[1] + 60.0], [p[0] - 60.0, p[1] + 150.0]]),
            _ => c.poly = sq(40.0),
        }
        c
    };
    let spots: Vec<[f64; 2]> = t0.settlements.iter().flat_map(|s| [[s.x + 9_000.0, s.y], [s.x, s.y + 9_000.0], [s.x - 9_000.0, s.y]]).collect();
    in_parallel(0..11usize, |k| {
        let c = make(k, spots[0]);
        c.check().unwrap_or_else(|e| panic!("castle {k}: {e}"));
        let free = spots.iter().cycle().skip(7 * k).take(spots.len()).filter(|p| agent::works_spot(&world, &t0, &make(k, **p), "c:0", None).is_ok_and(|s| s.in_way.is_empty())).take(3);
        let mut stood = 0;
        for p in free {
            stood += 1;
            let mut f = world.file.clone();
            f.edits.created.push(make(k, *p));
            let ex = executor(World::new(f.clone()).unwrap());
            let li = ex.t0.settlements.len() + ex.t0.base_pois;
            // (This thread's layouts are kept by number: the last castle's is another's.)
            town::forget_from(li);
            let it = way(&format!("placed castle {k} at {p:?}"), &ex.world, &ex.t0, li);
            if k == 8 {
                assert!(it.levels.len() == 2 && it.theme == Some("tomb"), "a ruined castle's crypt is not as asked: {} levels, {:?}", it.levels.len(), it.theme);
            }
        }
        assert!(stood > 0, "castle {k} could be placed nowhere");
    });
    // Standing it has none; and a small ruin may have nothing beneath it.
    let mut c = make(1, spots[0]);
    c.structure = None;
    assert!(c.check().is_ok() && c.under_kind().is_none());
    c.under = Some("crypt".into());
    assert!(c.check().is_err(), "a standing castle takes a crypt");
    let mut f = world.file.clone();
    f.edits.created.push(Created { id: "c:0".into(), kind: "ruin".into(), x: spots[0][0], y: spots[0][1], under: Some("none".into()), ..Default::default() });
    assert!(f.edits.created[0].check().is_ok());
    let ex = executor(World::new(f).unwrap());
    town::forget_from(ex.t0.settlements.len() + ex.t0.base_pois);
    let l = town::layout(&ex.world, &ex.t0, ex.t0.settlements.len() + ex.t0.base_pois);
    assert!(l.entrances.is_empty() && !l.buildings.is_empty(), "a ruin with nothing beneath it has a way down");
}

/// Links put down by hand (`Edits::links`): between a site's deepest level and a sewer section,
/// the section and a cellar, and two levels of one site; each end shows on its own map as a
/// `link` item on floor, reached from the level's way in, its way naming the far end; places no
/// link names build as before.
fn paired_links(world: &World, t0: &worldgen::t0::T0) {
    use worldgen::interior::{self, Interior, Level};
    use worldgen::links::{self, End, Link};
    use worldgen::town;
    use worldgen::under::UnderKind;
    // (A created site of two levels: `underground_guarantee`'s second.)
    let site = format!("u:{}:0", t0.settlements.len() + t0.base_pois + 1);
    let (sewer, cellar, other) = (0..t0.settlements.len())
        .find_map(|li| {
            let l = town::layout(world, t0, li);
            let e = l.entrances.iter().find(|e| e.kind == UnderKind::Sewer)?;
            let q = worldgen::under::sewer_section(e.at);
            let s = worldgen::under::SEWER_SECTION_FT;
            let b = l.buildings.iter().find(|b| worldgen::under::sewer_link_of(t0, &l, b).is_some())?;
            let other = l.entrances.iter().find(|e| e.kind != UnderKind::Sewer).map(|e| format!("u:{li}:{}", e.id))?;
            Some((format!("w:{li}:{}:{}", (q[0] / s) as i64, (q[1] / s) as i64), format!("b:{li}:{}", b.id), other))
        })
        .expect("a city with sewers, a cellar on them and a site underground");
    let built = |w: &World, id: &str| interior::generate_id(w, t0, id).unwrap_or_else(|| panic!("{id}: no interior"));
    // A free floor square of a level (one with furniture that may move on it, if there is one).
    let spot = |id: &str, li: usize, avoid: &[(u16, u16)]| -> End {
        let it = built(world, id);
        let lv = &it.levels[li];
        // (Not a corner shut in by crates and barrels: a free floor square beside it.)
        let blocks = worldgen::under::blocked_squares(&lv.furniture, it.nx, it.ny);
        let open = |x: u16, y: u16| {
            let (i, j) = (x as usize, y as usize);
            [(i > 0).then(|| (i - 1, j)), (i + 1 < it.nx).then(|| (i + 1, j)), (j > 0).then(|| (i, j - 1)), (j + 1 < it.ny).then(|| (i, j + 1))].into_iter().flatten().any(|(a, b)| lv.cells[b * it.nx + a] >= 0 && !blocks[b * it.nx + a])
        };
        let ok = |x: u16, y: u16| !avoid.contains(&(x, y)) && open(x, y) && links::spot_problem(&it, id, li, x, y).is_none();
        let under = lv.furniture.iter().filter(|f| !f.blocks_move && f.w == 1 && f.h == 1).map(|f| (f.x, f.y)).find(|&(x, y)| ok(x, y));
        let any = (0..it.nx * it.ny).map(|k| ((k % it.nx) as u16, (k / it.nx) as u16)).find(|&(x, y)| ok(x, y));
        let (x, y) = under.or(any).unwrap_or_else(|| panic!("{id} level {li}: no square for a link"));
        End { level: links::level_id(id, li), x, y }
    };
    let top = built(world, &site).levels.len() - 1;
    assert!(top > 0, "{site}: one level");
    let cellar_li = built(world, &cellar).levels.iter().position(|l| l.z < 0).expect("a cellar");
    let (deep, up_top) = (spot(&site, 0, &[]), spot(&site, top, &[]));
    let (deep2, up_top2) = (spot(&site, 0, &[(deep.x, deep.y)]), spot(&site, top, &[(up_top.x, up_top.y)]));
    let in_sewer = spot(&sewer, 0, &[]);
    let in_sewer2 = spot(&sewer, 0, &[(in_sewer.x, in_sewer.y)]);
    let mut file = world.file.clone();
    let mut put = |k: &str, a: &End, b: &End, way: &str| {
        file.edits.links.insert(k.into(), Link { a: a.clone(), b: b.clone(), way: way.into(), name: None });
    };
    put("j:a", &deep, &in_sewer, "ladder");
    put("j:b", &in_sewer2, &spot(&cellar, cellar_li, &[]), "trapdoor");
    put("j:c", &up_top, &deep2, "passage");
    // (An end on j:a's square: the second link there is not shown.)
    put("j:d", &up_top2, &deep, "rope");
    let w2 = World::new(file).unwrap();
    let edits = &w2.file.edits;
    let blocked_ok = ["j:d"];
    // Squares reached from `start` over floor, between rooms only through doors (any step on a natural level), round blocking furniture.
    let reached = |it: &Interior, lv: &Level, start: usize| {
        let (nx, ny) = (it.nx, it.ny);
        let blocks = worldgen::under::blocked_squares(&lv.furniture, nx, ny);
        let door = |a: usize, b: usize| {
            let (ia, ja, ib, jb) = ((a % nx) as f32, (a / nx) as f32, (b % nx) as f32, (b / nx) as f32);
            let (p, q) = if ja == jb { ([ia.max(ib), ja], [ia.max(ib), ja + 1.0]) } else { ([ia, ja.max(jb)], [ia + 1.0, ja.max(jb)]) };
            lv.doors.iter().any(|d| (d.a == p && d.b == q) || (d.a == q && d.b == p))
        };
        let mut seen = vec![false; nx * ny];
        let mut stack = vec![start];
        seen[start] = true;
        while let Some(k) = stack.pop() {
            let (i, j) = (k % nx, k / nx);
            for q in [(i > 0).then(|| k - 1), (i + 1 < nx).then(|| k + 1), (j > 0).then(|| k - nx), (j + 1 < ny).then(|| k + nx)].into_iter().flatten() {
                if !seen[q] && lv.cells[q] >= 0 && !blocks[q] && (lv.natural || lv.cells[q] == lv.cells[k] || door(k, q)) {
                    seen[q] = true;
                    stack.push(q);
                }
            }
        }
        seen
    };
    for (key, l) in &edits.links {
        let problems = links::problems(&w2, t0, key, l);
        if blocked_ok.contains(&key.as_str()) {
            assert!(problems.len() == 1 && problems[0].contains("already leads elsewhere"), "{key}: {problems:?}");
            continue;
        }
        assert!(problems.is_empty(), "{key}: {problems:?}");
        for (here, there) in [(&l.a, &l.b), (&l.b, &l.a)] {
            let (id, li) = links::site_of(&here.level).unwrap();
            let it = built(&w2, id);
            let lv = &it.levels[li];
            let (x, y) = (here.x, here.y);
            let item: Vec<_> = lv.furniture.iter().filter(|f| x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h).collect();
            assert!(item.len() == 1 && item[0].kind == links::KIND && !item[0].blocks_move, "{key} at {}: {:?} on its square", here.level, item.iter().map(|f| f.kind).collect::<Vec<_>>());
            let way = lv.links.iter().find(|w| w.id == *key && (w.x, w.y) == (x, y)).unwrap_or_else(|| panic!("{key}: no way at {}", here.level));
            let far = way.far.as_ref().unwrap();
            assert_eq!((way.to.as_str(), links::level_id(&way.to, far.level), far.x, far.y), (links::site_of(&there.level).unwrap().0, there.level.clone(), there.x, there.y), "{key}: the way leads elsewhere");
            // (From the way onto the level: the way in or up, else a cellar's stairs.)
            let at = |kind: &str| lv.furniture.iter().find(|f| f.kind == kind).map(|f| f.y as usize * it.nx + f.x as usize);
            let start = at("exit").or_else(|| at("up")).unwrap_or(it.stairs[1] * it.nx + it.stairs[0]);
            assert!(reached(&it, lv, start)[y as usize * it.nx + x as usize], "{key} at {}: not reached from the way in", here.level);
        }
    }
    // A place no link names builds as before.
    assert_eq!(serde_json::to_string(&built(&w2, &other)).unwrap(), serde_json::to_string(&built(world, &other)).unwrap(), "{other}: changed by links elsewhere");
}

/// Cellars designed where they lead on: a large keep's and a cellar on the sewers dug two deep
/// keep their ways on (the stairs down to the deep dungeons, the trapdoor to the sewers) on the
/// deepest, each with its way back, the deep dungeons below it; without a cellar, refused.
fn designed_cellars(world: &World, t0: &worldgen::t0::T0) {
    use worldgen::interior::{self, design as bd};
    use worldgen::town;
    let (li, keep, sewer) = (0..t0.settlements.len())
        .find_map(|li| {
            let l = town::layout(world, t0, li);
            let keep = l.buildings.iter().find(|b| interior::has_deep_dungeon(b))?.id;
            let sewer = l.buildings.iter().find(|b| worldgen::under::sewer_link_of(t0, &l, b).is_some() && !interior::has_deep_dungeon(b))?.id;
            Some((li, keep, sewer))
        })
        .expect("a city with a large keep and a cellar on the sewers");
    let mut file = world.file.clone();
    for bi in [keep, sewer] {
        let id = format!("b:{li}:{bi}");
        let (d, _) = bd::design_of(world, t0, &id, false).unwrap();
        let mut none = d.clone();
        assert!(bd::set_cellars(&mut none, 0));
        let (_, problems) = bd::problems(world, t0, &id, &none).unwrap();
        assert!(problems.iter().any(|p| p.blocking && p.text.contains("needs a cellar")), "{id}: no cellar, its way on lost: {problems:?}");
        let mut two = d.clone();
        assert!(bd::set_cellars(&mut two, 2));
        let (_, problems) = bd::problems(world, t0, &id, &two).unwrap();
        assert!(problems.iter().all(|p| !p.blocking), "{id}: two cellars: {problems:?}");
        file.edits.designs.insert(id, two);
    }
    let w = World::new(file).unwrap();
    let l = town::layout(&w, t0, li);
    for bi in [keep, sewer] {
        let id = format!("b:{li}:{bi}");
        let it = interior::generate_id(&w, t0, &id).unwrap();
        assert!(it.levels[0].z == -2 && !it.levels[0].links.is_empty() && it.levels[1].links.is_empty(), "{id}: its ways on not on the deepest cellar");
        for k in &it.levels[0].links {
            let there = interior::generate_id(&w, t0, &k.to).unwrap_or_else(|| panic!("{id}: a way to {} that doesn't exist", k.to));
            assert!(there.levels.iter().any(|lv| lv.links.iter().any(|b| b.to == id)), "{id}: {} has no way back", k.to);
            if k.to.starts_with("k:") {
                assert!(there.levels.iter().all(|lv| lv.elevation_ft < it.levels[0].elevation_ft), "{id}: the deep dungeons are not below its deepest cellar");
            }
        }
        check_interior(&w, t0, &l, li, &id, &building_buckets(&l));
    }
}

/// A site designed by hand (as an agent writes one, in text): a level dug below the deepest,
/// joined by a way down, doors added where needed, a chest turned and in another look (read back
/// from the text plan), a room furnished; the world then builds the
/// design instead of the generated site. Breaking a rule (a room shut off, the way in moved, a
/// way up not under the way down) is caught.
/// A JSON value with every number that isn't a whole one rounded to 9 significant digits.
fn rounded(v: serde_json::Value) -> serde_json::Value {
    use serde_json::Value;
    match v {
        Value::Number(n) if !(n.is_i64() || n.is_u64()) => {
            let x = n.as_f64().unwrap();
            Value::String(format!("{x:.8e}"))
        }
        Value::Array(a) => Value::Array(a.into_iter().map(rounded).collect()),
        Value::Object(o) => Value::Object(o.into_iter().map(|(k, v)| (k, rounded(v))).collect()),
        v => v,
    }
}

fn designed_site(world: &World, t0: &worldgen::t0::T0) {
    use worldgen::under::design;
    let (li, k) = (0..worldgen::town::layout_count(t0))
        .find_map(|li| {
            let l = worldgen::town::layout(world, t0, li);
            l.entrances.iter().position(|e| e.kind == worldgen::under::UnderKind::Dungeon).map(|k| (li, k))
        })
        .expect("a dungeon");
    let id = format!("u:{li}:{k}");
    let base = design::design_of(world, t0, &id, false).unwrap();
    let (nx, ny, n) = (base.nx as usize, base.ny as usize, base.levels.len());
    // A free square of the deepest level's floor, clear of the edge, for the way down.
    let deep = &base.levels[0];
    let cells = design::decode(&deep.cells, nx * ny).unwrap();
    let held = |i: usize, j: usize| deep.items.iter().any(|f| (f.x as usize..(f.x + f.w) as usize).contains(&i) && (f.y as usize..(f.y + f.h) as usize).contains(&j));
    let (x, y) = (3..ny - 6)
        .flat_map(|j| (3..nx - 8).map(move |i| (i, j)))
        .find(|&(i, j)| cells[j * nx + i] >= 0 && !held(i, j) && !deep.doors.iter().any(|d| (d[0] as usize, d[1] as usize) == (i, j)))
        .expect("free floor");
    let items: Vec<String> = deep.items.iter().map(|f| format!("{} {},{} {}x{}", f.kind, f.x, f.y, f.w, f.h)).collect();
    // The new level: a landing round the way up, a vault east of it.
    let grid: String = (0..ny)
        .map(|j| (0..nx).map(|i| if i + 1 >= x && i <= x + 1 && j + 1 >= y && j <= y + 1 { 'a' } else if i >= x + 2 && i <= x + 6 && j + 2 >= y && j <= y + 2 { 'b' } else { '.' }).collect::<String>() + "\n")
        .collect();
    let level = |doors: &str| {
        format!(
            "site dungeon · {} levels\nlevel {n}\nitems: {}; down {x},{y}\nlevel {}: Level {} · the vault\nrooms: a=landing (cavern); b=secret vault (round) \"The Hoard\"\ngrid:\n{grid}doors: {doors}\nitems: chest {},{} variant 2 back e; chasm {},{} 1x5; rope_bridge {},{}; water_shallow {},{}; water_deep {},{}\n",
            n + 1,
            items.join("; "),
            n + 1,
            n + 1,
            x + 5,
            y,
            x + 4,
            y - 2,
            x + 4,
            y + 1,
            x + 3,
            y + 2,
            x + 3,
            y - 2
        )
    };
    let (d, names) = design::from_text(&level("auto"), &base).unwrap_or_else(|e| panic!("{id}: {e}"));
    assert_eq!(d.levels.len(), n + 1, "{id}: a level added");
    assert_eq!(names, vec![(0, 1, "The Hoard".to_string())], "{id}: an unknown kind of room is a chamber by that name");
    assert_eq!(d.levels[0].items.iter().filter(|f| f.kind == "up").map(|f| (f.x as usize, f.y as usize)).collect::<Vec<_>>(), vec![(x, y)], "{id}: the way up is put under the way down");
    let (it, problems) = d.problems(world, t0, &id).unwrap();
    assert!(problems.iter().all(|p| !p.blocking), "{id}: {problems:?}");
    assert_eq!(it.levels[0].doors.len(), 1, "{id}: one door from the landing into the vault");
    // A lock of colour 12 (door flags bits 8-11) on that door builds and reads back; the first seven keep bits 4-6.
    let mut locked = d.clone();
    locked.levels[0].doors[0][3] |= worldgen::interior::design::lock_flags(12);
    assert_eq!(locked.levels[0].doors[0][3] >> 4 & 7, 4, "{id}: the low bits of lock 12");
    assert_eq!(worldgen::interior::design::lock_flags(5), 5 << 4, "{id}: an old lock colour's flags changed");
    let (lit, lp) = locked.problems(world, t0, &id).unwrap();
    assert!(lit.levels[0].doors[0].lock == 12 && lp.iter().any(|p| p.text.contains("lock 12") && p.text.contains("no key")), "{id}: lock 12: {lp:?}");
    assert!(design::from_text(&design::to_text(&locked, &|_, _| None).unwrap(), &base).unwrap().0 == locked, "{id}: the lock 12 doesn't read back");
    // A landing set by hand: the way up must sit on it.
    let mut lands = d.clone();
    lands.levels[0].landing = Some([x as u16 - 1, y as u16]);
    assert!(lands.problems(world, t0, &id).unwrap().1.iter().any(|p| p.blocking && p.text.contains("not at the landing")), "{id}: a way up off its landing");
    lands.levels[0].items.iter_mut().filter(|f| f.kind == "up").for_each(|f| f.x -= 1);
    assert!(lands.problems(world, t0, &id).unwrap().1.iter().all(|p| !p.blocking), "{id}: the way up on its landing refused");
    assert!(design::from_text(&design::to_text(&lands, &|_, _| None).unwrap(), &base).unwrap().0 == lands, "{id}: the landing doesn't read back");
    let chest = it.levels[0].furniture.iter().find(|f| f.kind == "chest").expect("the chest");
    assert!((chest.back, chest.variant) == (Some(1), Some(2)), "{id}: the chest's side and look: {chest:?}");
    let text = design::to_text(&d, &|_, _| None).unwrap();
    assert!(text.contains(&format!("chest {},{} back e variant 2", x + 5, y)), "{id}: the chest in the text plan:\n{text}");
    assert!(design::from_text(&text, &base).unwrap().0 == d, "{id}: the text plan doesn't read back:\n{text}");
    // Terrain: a chasm across the vault (the chest beyond it) crossed by a rope bridge; without the bridge, cut off.
    assert!(text.contains(&format!("chasm {},{} 1x5; rope_bridge {},{}", x + 4, y - 2, x + 4, y + 1)), "{id}: the chasm and bridge in the text plan:\n{text}");
    // A stone bridge is a span like it: laid over the chasm, no clash, and the chest still reached.
    let mut stone = d.clone();
    stone.levels[0].items.iter_mut().filter(|f| f.kind == "rope_bridge").for_each(|f| f.kind = "stone_bridge".to_string());
    assert!(stone.problems(world, t0, &id).unwrap().1.iter().all(|p| !p.blocking), "{id}: a stone bridge over the chasm clashes or cuts off");
    let mut fallen = d.clone();
    fallen.levels[0].items.retain(|f| f.kind != "rope_bridge");
    assert!(fallen.problems(world, t0, &id).unwrap().1.iter().any(|p| p.blocking && p.text.contains("can't be reached")), "{id}: the chasm cut nothing off");
    // Shapes: the landing a cavern breaking in; the vault round in the plan but drawn square (its
    // squares fill their box: noted), until the designer fits it to an octagon (its corners rock).
    use worldgen::interior::shape;
    assert_eq!((it.levels[0].rooms[0].shape, it.levels[0].rooms[1].shape), (shape::CAVERN, 0), "{id}: the landing's and vault's shapes as built");
    assert!(problems.iter().any(|p| !p.blocking && p.text.contains("drawn square")), "{id}: the vault drawn square, not noted: {problems:?}");
    assert!(text.contains("a=landing (cavern); b=secret vault (round)"), "{id}: the shapes in the text plan:\n{text}");
    let v: serde_json::Value = serde_json::from_str(&design::design_json(world, t0, &id, Some(&serde_json::to_string(&d).unwrap()), Some(r#"{"shape":{"level":0,"room":1,"shape":"octagon"}}"#))).unwrap();
    let d: design::SiteDesign = serde_json::from_value(v["design"].clone()).unwrap();
    assert!(v["problems"].as_array().unwrap().iter().all(|p| p["blocking"] == false), "{id}: the octagonal vault: {}", v["problems"]);
    assert_eq!(v["interior"]["levels"][0]["rooms"][1]["shape"], shape::OCTAGON, "{id}: the vault not drawn octagonal");
    let vault = design::decode(&d.levels[0].cells, nx * ny).unwrap().iter().filter(|&&c| c == 1).count();
    assert_eq!(vault, 21, "{id}: the octagonal vault's squares");
    let text = design::to_text(&d, &|_, _| None).unwrap();
    assert!(text.contains("b=secret vault (octagon)") && design::from_text(&text, &base).unwrap().0 == d, "{id}: the octagonal vault's text plan doesn't read back:\n{text}");
    let built = d.problems(world, t0, &id).unwrap().0;
    assert!(design::SiteDesign::from_interior(&built).levels[0].rooms == d.levels[0].rooms, "{id}: the shapes don't come back from what the design builds");
    // Broken: the vault shut off; the way in moved; the way up off the way down.
    let (shut, _) = design::from_text(&level(""), &base).unwrap();
    assert!(shut.problems(world, t0, &id).unwrap().1.iter().any(|p| p.blocking && p.level == 0 && p.text.contains("can't be reached")), "{id}: a room shut off");
    let mut moved = d.clone();
    let top = moved.levels.last_mut().unwrap();
    let e = top.items.iter_mut().find(|f| f.kind == "exit").unwrap();
    e.x += 1;
    assert!(moved.problems(world, t0, &id).unwrap().1.iter().any(|p| p.blocking && p.text.contains("under the entrance")), "{id}: the way in moved");
    let mut off = d.clone();
    off.levels[0].items.iter_mut().find(|f| f.kind == "up").unwrap().y += 1;
    assert!(off.problems(world, t0, &id).unwrap().1.iter().any(|p| p.blocking && p.level == 0), "{id}: the way up off the way down");
    // Furnished: props go where they leave everything reachable.
    let mut f = d.clone();
    let had = f.levels[0].items.len();
    f.furnish(world, t0, &id, 0, 0, 7);
    f.levels[0].rooms[0].kind = "armory".into();
    f.furnish(world, t0, &id, 0, 0, 7);
    assert!(f.levels[0].items.len() > had, "{id}: the armory got nothing");
    assert!(f.problems(world, t0, &id).unwrap().1.iter().all(|p| !p.blocking), "{id}: furnishing broke it");
    // A design travels as an edit op (the app's, an agent's) and comes back as it was.
    let mut file = world.file.clone();
    let v = serde_json::to_value(&f).unwrap();
    let undo = file.edits.apply(&worldgen::world::EditOp::Set { field: "designs".into(), key: id.clone(), value: v.clone() }).unwrap();
    assert_eq!(serde_json::to_value(&file.edits.designs[&id]).unwrap(), v, "{id}: the design changed on the round trip");
    assert!(matches!(undo, worldgen::world::EditOp::Unset { .. }), "{id}: undoing a new design unsets it");
    // Live edits reach the generators field by field, or as patches of keyed fields: the same
    // edits as sent whole.
    let mut changed = file.edits.clone();
    changed.renames.insert(format!("r:{id}:0:1"), "The Hoard".into());
    changed.designs.remove(&id);
    let mut by_field = file.edits.clone();
    let fields = serde_json::json!({ "renames": changed.renames, "designs": changed.designs });
    assert!(by_field.set_fields(&fields.to_string()).unwrap().is_none(), "{id}: created sites untouched");
    assert!(by_field == changed, "{id}: edits set field by field differ");
    let mut patched = file.edits.clone();
    let patch = serde_json::json!({ "renames": { "set": { format!("r:{id}:0:1"): "The Hoard" } }, "designs": { "unset": [id] } });
    patched.patch_fields(&patch.to_string()).unwrap();
    assert!(patched == changed, "{id}: patched edits differ");
    // The world builds the design (its hash unchanged), the same in a world read back from JSON.
    let w2 = World::new(file).unwrap();
    assert_eq!(w2.hash, world.hash, "designs are edits: the world hash stays");
    let it2 = worldgen::interior::generate_id(&w2, t0, &id).unwrap();
    assert_eq!(it2.levels.len(), n + 1, "{id}: the world builds the design");
    assert_eq!(it2.levels[0].rooms[1].shape, shape::OCTAGON, "{id}: the world doesn't build the vault octagonal");
    let w3 = World::from_json(&serde_json::to_string(&w2.file).unwrap()).unwrap();
    // (serde_json reads a long float back to within a unit in its last place, the design's origin
    // among them: the same but for that.)
    let it3 = serde_json::to_value(worldgen::interior::generate_id(&w3, t0, &id).unwrap()).unwrap();
    assert_eq!(rounded(it3), rounded(serde_json::to_value(&it2).unwrap()), "{id}: read back");
    assert!(design::design_of(&w2, t0, &id, true).unwrap() == base, "{id}: the generated site is still there underneath");
    // The design under another site's key (edits kept for another sketch or generator): set
    // aside, that site built as generated; its own site keeps it.
    let other = (0..worldgen::town::layout_count(t0)).filter(|&l| l != li).map(|l| format!("u:{l}:0")).find(|o| design::editable(world, t0, o).is_ok()).expect("another site");
    let mut f4 = w2.file.clone();
    let d = f4.edits.designs.remove(&id).unwrap();
    f4.edits.designs.insert(other.clone(), d);
    let w4 = World::new(f4).unwrap();
    assert!(!design::misplaced(&w2, t0, &id), "{id}: its own design is built");
    assert!(design::misplaced(&w4, t0, &other), "{other}: a design made for {id} is not set aside");
    let ol = design::editable(world, t0, &other).unwrap().layout();
    let generated = serde_json::to_value(worldgen::under::generate(world, t0, ol, 0).unwrap()).unwrap();
    assert_eq!(serde_json::to_value(worldgen::interior::generate_id(&w4, t0, &other).unwrap()).unwrap(), generated, "{other}: not built as generated");
    assert!(design::design_of(&w4, t0, &other, false).unwrap() == design::design_of(&w4, t0, &other, true).unwrap(), "{other}: the misplaced design is read back");
    assert!(worldgen::interior::design::set_aside(&w4, t0).iter().any(|(i, _)| *i == other), "{other}: not listed as set aside");
}

/// Every floor square of a site's level is reached from `start` without climbing a sheer edge (`interior::height`: up
/// by ramps or steps, down by anything), around blocking furniture, between rooms through doors (any step on a natural
/// level). Called by `underground_guarantee` on every level.
fn r5_no_climb(tag: &str, lv: &worldgen::interior::Level, nx: usize, ny: usize, start: usize) {
    use worldgen::interior::height;
    assert!(lv.floor.is_empty() || lv.floor.len() == nx * ny, "{tag} {}: {} floor heights for {} squares", lv.name, lv.floor.len(), nx * ny);
    let f = height::of_level(lv, nx);
    let blocks = worldgen::under::blocked_squares(&lv.furniture, nx, ny);
    let door = |a: usize, b: usize| {
        let (ia, ja, ib, jb) = ((a % nx) as f32, (a / nx) as f32, (b % nx) as f32, (b / nx) as f32);
        let (p, q) = if ja == jb { ([ia.max(ib), ja], [ia.max(ib), ja + 1.0]) } else { ([ia, ja.max(jb)], [ia + 1.0, ja.max(jb)]) };
        lv.doors.iter().any(|d| (d.a == p && d.b == q) || (d.a == q && d.b == p))
    };
    let mut seen = vec![false; nx * ny];
    let mut stack = vec![start];
    seen[start] = true;
    while let Some(k) = stack.pop() {
        let (i, j) = (k % nx, k / nx);
        for q in [(i > 0).then(|| k - 1), (i + 1 < nx).then(|| k + 1), (j > 0).then(|| k - nx), (j + 1 < ny).then(|| k + nx)].into_iter().flatten() {
            if seen[q] || lv.cells[q] < 0 || blocks[q] || f.sheer(k, q) > 0.0 || (!lv.natural && lv.cells[q] != lv.cells[k] && !door(k, q)) {
                continue;
            }
            seen[q] = true;
            stack.push(q);
        }
    }
    let lost: Vec<usize> = (0..nx * ny).filter(|&q| lv.cells[q] >= 0 && !blocks[q] && !seen[q]).collect();
    assert!(lost.is_empty(), "{tag} {}: {} squares reached only by a climb (first at {}, {})", lv.name, lost.len(), lost[0] % nx, lost[0] / nx);
}

// R5 mcp

/// The underground search index (`undersearch::sites`, built without laying any site out) says
/// what the sites are when laid out: each `u:` site's levels, theme and size, and each keep's
/// deep dungeons' levels. A sample over seed 1 (T0 and the index cost seconds a seed) that takes the first temple (the sunken
/// rule's path) and keep dungeon, the first of each kind of `u:` site, and a spread.
#[test]
fn underground_index_matches_sites() {
    for (seed, spread, all_kinds) in [(1, 2, true)] {
        let world = World::from_json(&world_json(seed)).unwrap();
        let t0 = made_t0(&world);
        let sites = worldgen::undersearch::sites(&world, &t0);
        assert!(sites.iter().any(|s| s.id.starts_with("u:")), "seed {seed}: no site underground in the index");
        if seed == 1 {
            assert!(sites.iter().any(|s| s.id.starts_with("w:") && !s.grates.is_empty()), "seed {seed}: no sewers in the index");
        }
        let mut pick: Vec<usize> = Vec::new();
        let mut kinds: Vec<String> = Vec::new();
        for (i, s) in sites.iter().enumerate() {
            let first_kind = all_kinds && s.id.starts_with("u:") && !kinds.contains(&format!("{:?}", s.kind));
            if first_kind {
                kinds.push(format!("{:?}", s.kind));
            }
            let rare = (s.theme.ends_with("temple") || s.id.starts_with("k:")) && !pick.iter().any(|&j| sites[j].theme == s.theme);
            if first_kind || rare {
                pick.push(i);
            }
        }
        pick.extend((0..spread).map(|k| k * sites.len() / spread));
        pick.sort_unstable();
        pick.dedup();
        for s in pick.iter().map(|&i| &sites[i]) {
            let n: Vec<usize> = s.id.split(':').skip(1).filter_map(|x| x.parse().ok()).collect();
            let it = match s.id.as_bytes()[0] {
                b'u' => worldgen::under::generate(&world, &t0, n[0], n[1]),
                b'k' => worldgen::under::keep_dungeon(&world, &t0, n[0], n[1]),
                _ => continue,
            };
            let it = it.unwrap_or_else(|| panic!("seed {seed}: {} in the index but not generated", s.id));
            assert_eq!(it.levels.len(), s.levels as usize, "seed {seed}: {} levels", s.id);
            if s.id.starts_with("u:") {
                assert_eq!(it.theme, Some(s.theme), "seed {seed}: {} theme", s.id);
                assert_eq!(worldgen::under::site_size(&it).map(|z| z.name()), Some(s.size), "seed {seed}: {} size", s.id);
            }
        }
    }
}

/// An entrance made in a building's cellar (`Created::in_building`): the cellar has the way down
/// to the site and the site the way up to the building (both resolve and lead back), the
/// battlemap draws no opening on the surface for it, and the site takes its entrance's name.
#[test]
fn entrance_in_a_cellar_links_both_ways() {
    use worldgen::battlemap::ShapeKind;
    use worldgen::world::Created;
    use worldgen::{interior, sitelinks, town};
    let file: WorldFile = serde_json::from_str(&world_json(1)).unwrap();
    // (The towns are the same with or without the entrance: pick the building in a world that has the entrance far off.)
    let (bid, bi, li, mid, el) = {
        let ex = executor(World::new(file.clone()).unwrap());
        let t0 = &ex.t0;
        let li = (0..t0.settlements.len()).max_by_key(|&i| (t0.settlements[i].tier as u8, t0.settlements[i].population)).unwrap();
        let l = town::layout(&ex.world, t0, li);
        let b = l.buildings.iter().find(|b| b.structure == town::Structure::Roofed && interior::has_cellar(b)).expect("a building with a cellar");
        (format!("b:{li}:{}", b.id), b.id as usize, li, town::geom::centroid(&b.poly), t0.settlements.len() + t0.base_pois)
    };
    let made = |in_building: Option<String>| {
        let mut f = file.clone();
        let name = "Undermountain".to_string();
        f.edits.created.push(Created { id: "c:0".into(), kind: "entrance".into(), x: mid[0], y: mid[1], name, in_building, way: Some("stairs".into()), ..Default::default() });
        executor(World::new(f).unwrap())
    };
    let (mut ex, mut plain) = (made(Some(bid.clone())), made(None));
    assert!(ex.world.file.edits.created[0].check().is_ok());
    assert_eq!(sitelinks::building_of(&ex.world, &ex.t0, el), Some((li, bi)), "the entrance is not found in its building");
    let (cellar, site) = (interior::generate_id(&ex.world, &ex.t0, &bid).expect("the building"), interior::generate_id(&ex.world, &ex.t0, &format!("u:{el}:0")).expect("the site"));
    let to = format!("u:{el}:0");
    assert!(cellar.levels.iter().any(|lv| lv.z < 0 && lv.links.iter().any(|k| k.to == to)), "the cellar has no way down to {to}");
    assert!(site.levels.iter().any(|lv| lv.links.iter().any(|k| k.to == bid)), "{to} has no way up to {bid}");
    let up = site.levels.iter().flat_map(|lv| lv.furniture.iter()).any(|f| f.kind == "exit" && f.name == "stairs up to the cellar");
    assert!(up, "the way in is not the stairs up to the cellar");
    assert_eq!(site.name.as_deref(), Some("Undermountain"), "the site does not take its entrance's name");
    // Both ways resolve and lead back.
    for it in [&cellar, &site] {
        for k in it.levels.iter().flat_map(|lv| lv.links.iter()).filter(|k| k.to == bid || k.to == to) {
            let there = interior::generate_id(&ex.world, &ex.t0, &k.to).unwrap_or_else(|| panic!("a way to {} that doesn't exist", k.to));
            assert!(there.levels.iter().any(|lv| lv.links.iter().any(|b| b.to == it.id)), "{} has no way back", k.to);
        }
    }
    // The chunk holding the point draws no opening for it (the same entrance in no building does).
    let (level, size) = (ex.world.geom.max_level, ex.world.geom.tile_size_ft(ex.world.geom.max_level));
    let key = TileKey::surface(level, (mid[0] / size) as u32, (mid[1] / size) as u32);
    let openings = |ex: &mut Executor| ex.battlemap(key).structures.iter().filter(|s| s.kind == ShapeKind::Entrance).count();
    let (a, p) = (openings(&mut ex), openings(&mut plain));
    assert_eq!(a + 1, p, "the chunk draws {a} openings with the entrance in the building, {p} without");
    // In a roomy cellar several ways down keep a square between them (each is drawn bigger than its square), and what is beneath a building
    // is never named for a ruin.
    town::forget_from(el);
    let (bid, mid) = {
        let l = town::layout(&ex.world, &ex.t0, li);
        let roomy = l.buildings.iter().filter(|b| b.structure == town::Structure::Roofed && interior::has_cellar(b)).max_by(|a, b| town::geom::area(&a.poly).abs().total_cmp(&town::geom::area(&b.poly).abs())).unwrap();
        (format!("b:{li}:{}", roomy.id), town::geom::centroid(&roomy.poly))
    };
    let mut f = file.clone();
    for (k, under) in ["dungeon", "crypt", "cave"].iter().enumerate() {
        let id = format!("c:{k}");
        let (_, name) = worldgen::agent::creation_spot_with(&ex.world, &ex.t0, "entrance", Some(under), &id, mid, worldgen::agent::Overlap::Skip).expect("a name");
        assert!(!name.contains("Ruin"), "a {under} beneath a building is named {name}");
        f.edits.created.push(Created { id, kind: "entrance".into(), under: Some(under.to_string()), x: mid[0], y: mid[1], name, in_building: Some(bid.clone()), way: Some("stairs".into()), ..Default::default() });
    }
    let many = executor(World::new(f).unwrap());
    let it = interior::generate_id(&many.world, &many.t0, &bid).expect("the building");
    let ways: Vec<_> = it.levels.iter().filter(|lv| lv.z < 0).flat_map(|lv| lv.links.iter().filter(|k| k.to.starts_with("u:")).map(move |k| (lv.z, k.x, k.y))).collect();
    assert!(ways.len() >= 3, "{} ways down of 3", ways.len());
    for (i, a) in ways.iter().enumerate() {
        assert!(ways[..i].iter().all(|b| a.0 != b.0 || a.1.abs_diff(b.1).max(a.2.abs_diff(b.2)) > 1), "two ways down side by side: {ways:?}");
    }
}

// R5 world

/// A hand-set sewer pocket (`Edits.pockets`) changes only its own section and its `y:` site: a neighbour section is
/// the same, kind "none" takes the pocket away and leaves the tunnels as they were, and a deep pocket set on a bare
/// section opens its `y:` site.
#[test]
fn sewer_pocket_edits() {
    use worldgen::core::hash::fnv64;
    use worldgen::interior;
    use worldgen::under::{self, is_pocket_room};
    use worldgen::world::PocketEdit;
    let world = World::from_json(&world_json(1)).unwrap();
    let t0 = made_t0(&world);
    let with = |id: &str, e: PocketEdit| {
        let mut f = world.file.clone();
        f.edits.pockets.insert(id.to_string(), e);
        World::new(f).unwrap()
    };
    let hash = |w: &World, id: &str| {
        interior::generate_id(w, &t0, id)
            .map(|it| fnv64(serde_json::to_string(&it).unwrap().as_bytes()))
    };
    // Sections of the first sewered layout: one with a pocket that went down, one with none.
    let (mut with_pocket, mut bare) = (None, None);
    'l: for li in 0..worldgen::town::layout_count(&t0) {
        let l = worldgen::town::layout(&world, &t0, li);
        let Some(e) = l
            .entrances
            .iter()
            .find(|e| e.kind == under::UnderKind::Sewer)
        else {
            continue;
        };
        let o = under::sewer_section(e.at);
        let (cx, cy) = (
            (o[0] / under::SEWER_SECTION_FT) as i64,
            (o[1] / under::SEWER_SECTION_FT) as i64,
        );
        for sy in cy - 4..=cy + 4 {
            for sx in cx - 4..=cx + 4 {
                let Some(it) = under::sewer_site(&world, &t0, li, sx, sy) else {
                    continue;
                };
                let placed = it
                    .levels
                    .last()
                    .is_some_and(|lv| lv.rooms.iter().any(|r| is_pocket_room(r.kind)));
                if placed && with_pocket.is_none() {
                    with_pocket = Some((li, sx, sy));
                } else if !placed
                    && under::choice_for(&world, &t0, &l, sx, sy).is_none()
                    && bare.is_none()
                {
                    bare = Some((li, sx, sy));
                }
                if with_pocket.is_some() && bare.is_some() {
                    break 'l;
                }
            }
        }
    }
    let (p, b) = (
        with_pocket.expect("a section with a pocket"),
        bare.expect("a bare section"),
    );
    let id = |s: (usize, i64, i64)| format!("w:{}:{}:{}", s.0, s.1, s.2);
    // A neighbour that is not the edited section.
    let nb = (p.0, p.1 + 1, p.2);
    let before = (hash(&world, &id(p)), hash(&world, &id(nb)));
    // None: the pocket's rooms go, the section's other floor stays.
    let none = with(
        &id(p),
        PocketEdit {
            kind: "none".into(),
            ..Default::default()
        },
    );
    assert_eq!(
        hash(&none, &id(nb)),
        before.1,
        "an edit on {} changed its neighbour",
        id(p)
    );
    let (a, z) = (
        interior::generate_id(&world, &t0, &id(p)).unwrap(),
        interior::generate_id(&none, &t0, &id(p)).unwrap(),
    );
    assert!(
        !z.levels
            .last()
            .unwrap()
            .rooms
            .iter()
            .any(|r| is_pocket_room(r.kind)),
        "{}: kind none left pocket rooms",
        id(p)
    );
    for (la, lz) in a.levels.iter().zip(&z.levels) {
        let tunnel = |lv: &interior::Level, k: usize| {
            lv.cells[k] >= 0 && !is_pocket_room(lv.rooms[lv.cells[k] as usize].kind)
        };
        assert!(
            (0..a.nx * a.ny).all(|k| tunnel(la, k) == tunnel(lz, k)),
            "{}: the tunnels moved",
            id(p)
        );
    }
    // A deep pocket set by hand on a bare section opens its y: site (a kind that fits the box tried in turn).
    let l = worldgen::town::layout(&world, &t0, b.0);
    let mut opened = false;
    for kind in [
        "old_ruin",
        "cult_shrine",
        "thieves_den",
        "forgotten_crypt",
        "smugglers_cache",
    ] {
        let w = with(
            &id(b),
            PocketEdit {
                kind: kind.into(),
                deep: Some(true),
                floors: Some(3),
                ..Default::default()
            },
        );
        assert!(
            under::choice_for(&w, &t0, &l, b.1, b.2).is_some_and(|c| c.deep),
            "{kind}: not deep"
        );
        let yid = under::pocket_id(b.0, b.1, b.2);
        if let Some(y) = interior::generate_id(&w, &t0, &yid) {
            assert_eq!(y.levels.len(), 3, "{yid}: floors");
            assert!(
                under::design::editable(&w, &t0, &yid).is_ok(),
                "{yid}: not designable"
            );
            opened = true;
            break;
        }
    }
    assert!(
        opened,
        "no kind opened a deep site on bare section {}",
        id(b)
    );
    // Section b alone changed: the first section's neighbour is as it was.
    assert_eq!(hash(&world, &id(nb)), before.1);
}
