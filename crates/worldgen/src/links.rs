//! Paired exits put down by hand (`Edits::links`, `j:<id>`): a square on a level of a site
//! underground (`u:`, `k:`), of a sewer section (`w:<layout>:<sx>:<sy>`) or of a building's cellar
//! (`b:`, a level below ground) joined to another such square. Each end shows on its own map as a
//! `link` item with a way (`Level::links`) naming the far site, its level, square and name; the
//! furniture under it gives way. Only places a link names change (`dress`, the one hook, in
//! `interior::generate_id`): a world without links builds as before.

use serde_json::{Value, json};

use crate::interior::{Far, Interior, Item, Level, Link as Way, SQUARE_FT, generated_id};
use crate::t0::T0;
use crate::world::{Edits, World};
pub use crate::model::links::{End, Link, WAYS};

/// The item kind each end shows as.
pub const KIND: &str = "link";

/// The way's own static name (an unknown one reads as stairs) and its place in `WAYS`.
pub fn way_of(way: &str) -> (&'static str, usize) {
    WAYS.iter().position(|w| *w == way).map_or((WAYS[0], 0), |i| (WAYS[i], i))
}

/// The site and level an end's level id names: `l:<site>:<level>` of a site underground, a sewer
/// section, a sewer pocket's deep site or a building (`u:`, `k:`, `w:`, `y:`, `b:`).
pub fn site_of(level: &str) -> Option<(&str, usize)> {
    let (site, li, room) = crate::agent::split_room_id(level)?;
    let ok = room.is_none() && level.starts_with("l:") && matches!(site.as_bytes(), [b'u' | b'k' | b'w' | b'y' | b'b', b':', ..]);
    ok.then_some((site, li))
}

/// A level's id.
pub fn level_id(site: &str, li: usize) -> String {
    format!("l:{site}:{li}")
}

/// A site's name as a link's far end gives it: renamed, else its own (a sewer section's: its
/// sewers'; generating nothing), with its level's name after it where that was renamed.
pub fn site_name(world: &World, t0: &T0, level: &str) -> String {
    let Some((site, _)) = site_of(level) else { return level.to_string() };
    let renames = &world.file.edits.renames;
    // (A sewer section by its sewers' name, as `undersearch` gives it.)
    let sewers = || {
        let li: usize = site.split(':').nth(1)?.parse().ok()?;
        let named = renames.get(&format!("w:{li}")).cloned();
        named.or_else(|| crate::town::is_settlement(t0, li).then(|| format!("Sewers of {}", crate::agent::whereabouts(world, t0, li).0["name"].as_str().unwrap_or("the city"))))
    };
    let mut name = match renames.get(site) {
        Some(n) => n.clone(),
        None if site.starts_with("w:") => sewers().unwrap_or_else(|| "Sewers".into()),
        None => feature_name(world, t0, site).or_else(|| crate::agent::name_any(world, t0, site)).unwrap_or_else(|| site.to_string()),
    };
    if let Some(n) = renames.get(level) {
        name = format!("{name} › {n}");
    }
    name
}

/// The name of the feature a site underground (`u:<layout>:<n>`) is the inside of (a cave's, a
/// mine's: "The Spore Caverns"), renamed first, unless its entrance has a name of its own.
fn feature_name(world: &World, t0: &T0, site: &str) -> Option<String> {
    let li: usize = site.strip_prefix("u:")?.split(':').next()?.parse().ok()?;
    if crate::sitelinks::dungeon_name(world, t0, li).is_some() {
        return None;
    }
    // A settlement's undercroft is its own site (named by `name_any`), not the whole town.
    if li < t0.settlements.len() {
        return None;
    }
    crate::agent::name_of(world, t0, &crate::agent::feature_of_layout(world, t0, li)?).filter(|n| !n.trim().is_empty())
}

/// Whether an item stays where a link would go (a way, a key, a picture, a hazard, another link).
fn fixed(f: &Item) -> bool {
    f.kind == KIND || f.hazard.is_some() || crate::sitelinks::KEPT.contains(&f.kind)
}

fn covers(f: &Item, x: u16, y: u16) -> bool {
    x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h
}

/// Why square `x, y` of level `li` of `it` (site `site`) can take no link: off the grid or the
/// level, in the rock, on a building's stairs or on a cellar's ground floor and above, on a way
/// or another link. Furniture that may move gives way.
pub fn spot_problem(it: &Interior, site: &str, li: usize, x: u16, y: u16) -> Option<String> {
    let Some(lv) = it.levels.get(li) else { return Some(format!("{site} has no level {li} (levels 0-{}, from the bottom)", it.levels.len().saturating_sub(1))) };
    let (nx, ny) = (it.nx, it.ny);
    if x as usize >= nx || y as usize >= ny {
        return Some(format!("{x},{y} is off {site}'s grid ({nx} x {ny} squares)"));
    }
    if site.starts_with("b:") {
        if lv.z >= 0 {
            return Some(format!("level {li} of {site} is not a cellar (only a building's cellars take a link)"));
        }
        let s = it.stairs;
        if (x as usize) >= s[0] && (x as usize) < s[0] + s[2] && (y as usize) >= s[1] && (y as usize) < s[1] + s[3] {
            return Some(format!("{x},{y} is on {site}'s stairs"));
        }
    }
    if lv.cells[y as usize * nx + x as usize] < 0 {
        return Some(format!("{x},{y} on level {li} of {site} is not floor"));
    }
    if lv.links.iter().any(|w| w.x == x && w.y == y) {
        return Some(format!("{x},{y} on level {li} of {site} already leads elsewhere"));
    }
    if let Some(f) = lv.furniture.iter().find(|f| covers(f, x, y) && fixed(f)) {
        return Some(format!("{x},{y} on level {li} of {site} holds a {} ({}) that stays", f.kind, f.name));
    }
    None
}

/// Put the ends of the links that name site `id` on `it` (in key order; an end whose square can't
/// take one is left off: `problems` says so).
pub fn dress(world: &World, t0: &T0, id: &str, it: &mut Interior) {
    for (key, l) in &world.file.edits.links {
        for (here, there) in [(&l.a, &l.b), (&l.b, &l.a)] {
            let (Some((site, li)), Some((far, fli))) = (site_of(&here.level), site_of(&there.level)) else { continue };
            if site != id || spot_problem(it, site, li, here.x, here.y).is_some() {
                continue;
            }
            let (way, look) = way_of(&l.way);
            let to = Far { level: fli, x: there.x, y: there.y, name: site_name(world, t0, &there.level), label: l.name.clone().filter(|n| !n.trim().is_empty()), way };
            put(&mut it.levels[li], here.x, here.y, way, look, Way { x: here.x, y: here.y, to: far.to_string(), id: key.clone(), far: Some(to) });
        }
    }
}

fn put(lv: &mut Level, x: u16, y: u16, way: &'static str, look: usize, link: Way) {
    lv.furniture.retain(|f| !covers(f, x, y));
    lv.furniture.push(Item { kind: KIND, name: way, x, y, w: 1, h: 1, cover: 0, blocks_move: false, height_ft: 0.0, hazard: None, sprite: 0, back: None, variant: Some(look as u8) });
    lv.links.push(link);
}

/// The links with an end at `id`: a site (`u:`, `k:`, `w:`, `b:`) or one of its levels (`l:`).
pub fn of<'a>(edits: &'a Edits, id: &'a str) -> impl Iterator<Item = (&'a String, &'a Link)> + 'a {
    let at = move |e: &End| e.level == id || site_of(&e.level).is_some_and(|(s, _)| s == id);
    edits.links.iter().filter(move |(_, l)| at(&l.a) || at(&l.b))
}

/// A link as the agent tools give it: id, way, name, and each end's level, site, square and name.
pub fn link_json(world: &World, t0: &T0, key: &str, l: &Link) -> Value {
    let end = |e: &End| json!({ "level": e.level, "site": site_of(&e.level).map(|s| s.0), "x": e.x, "y": e.y, "name": site_name(world, t0, &e.level) });
    let mut v = json!({ "id": key, "way": way_of(&l.way).0, "a": end(&l.a), "b": end(&l.b) });
    if let Some(n) = &l.name {
        v["name"] = json!(n);
    }
    v
}

/// What keeps link `key` from showing at either end (empty: both maps show it, on floor,
/// leading to each other).
pub fn problems(world: &World, t0: &T0, key: &str, l: &Link) -> Vec<String> {
    let mut out = Vec::new();
    for (here, there) in [(&l.a, &l.b), (&l.b, &l.a)] {
        let Some((site, li)) = site_of(&here.level) else {
            out.push(format!("{}: not a level of a site underground, a sewer section or a cellar", here.level));
            continue;
        };
        let Some(it) = crate::interior::generate_id(world, t0, site) else {
            out.push(format!("{site} is not there"));
            continue;
        };
        let shown = it.levels.get(li).and_then(|lv| lv.links.iter().find(|w| w.id == key && (w.x, w.y) == (here.x, here.y)).map(|w| (lv, w)));
        match shown {
            Some((lv, w)) => {
                let far = site_of(&there.level).map(|f| f.0);
                let item = lv.furniture.iter().any(|f| f.kind == KIND && (f.x, f.y) == (w.x, w.y));
                if !item || lv.cells[w.y as usize * it.nx + w.x as usize] < 0 || far != Some(w.to.as_str()) {
                    out.push(format!("{}: shown at {},{} leading to {}", here.level, w.x, w.y, w.to));
                }
            }
            // (Not put down: why.)
            None => out.push(format!("{}: {}", here.level, spot_problem(&it, site, li, here.x, here.y).unwrap_or_else(|| "not shown".into()))),
        }
    }
    out
}

/// Interior by id: `b:<settlement>:<building>` or `t:<settlement>:<tower>` (wall towers,
/// then gate towers, of that layout).
pub fn generate_id(world: &World, t0: &T0, id: &str) -> Option<Interior> {
    let mut it = generated_id(world, t0, id)?;
    // (Paired exits put down by hand on its levels.)
    if !world.file.edits.links.is_empty() {
        crate::links::dress(world, t0, id, &mut it);
    }
    hidden(world, t0, id, &mut it);
    Some(it)
}

/// The hidden stair of a planned dungeon (`under::planned`), at whichever end `it` (site `id`) is: from its foot past
/// the climax's lock up to the keep's top floor, barred from below. Only while both ends are there and free (a keep
/// redrawn by hand may have neither).
fn hidden(world: &World, t0: &T0, id: &str, it: &mut Interior) {
    // (Behind an entrance of its own, no keep over it: up to the landing on its first level.)
    if let Some((li, k)) = id.strip_prefix("u:").and_then(|s| s.split_once(':')).and_then(|(l, k)| Some((l.parse::<usize>().ok()?, k.parse::<usize>().ok()?))) {
        let wild = li >= t0.settlements.len() && li < crate::town::layout_count(t0) && crate::lod::crags::of_poi(world, t0, li - t0.settlements.len()).is_some_and(|c| c.great);
        if wild
            && crate::under::landmark(world, t0, &crate::town::layout(world, t0, li), k).is_some()
            && let (Some(foot), Some(head)) = (foot_end(it), landing_end(it))
        {
            for (here, there, label) in [(foot, head, "Hidden stair"), (head, foot, "Hidden stair (barred from below)")] {
                let name = it.levels[there.0].name.clone();
                stair(it, here, there, id.into(), &name, label);
            }
        }
        return;
    }
    let Some((keep, li, bi)) = id.strip_prefix("b:").map(|s| (true, s)).or_else(|| id.strip_prefix("k:").map(|s| (false, s))).and_then(|(keep, s)| {
        let (l, b) = s.split_once(':')?;
        Some((keep, l.parse::<usize>().ok()?, b.parse::<usize>().ok()?))
    }) else {
        return;
    };
    // (Most buildings stand in no such place: told without laying one out.)
    let may = match t0.settlements.get(li) {
        Some(s) => s.capital,
        None => li < crate::town::layout_count(t0) && crate::lod::crags::of_poi(world, t0, li - t0.settlements.len()).is_some_and(|c| c.great),
    };
    if !may {
        return;
    }
    let l = crate::town::layout(world, t0, li);
    if l.building(bi).is_none_or(|b| crate::under::planned(world, t0, &l, b).is_none()) {
        return;
    }
    let other = format!("{}:{li}:{bi}", if keep { "k" } else { "b" });
    let Some(far) = generated_id(world, t0, &other) else { return };
    let (Some(here), Some(there)) = (if keep { (top_end(it), foot_end(&far)) } else { (foot_end(it), top_end(&far)) }) else { return };
    let (name, label) = if keep { ("the deep dungeons", "Hidden stair (barred from below)") } else { ("the keep's top floor", "Hidden stair") };
    stair(it, here, there, other, name, label);
}

/// One end of the hidden stair on `it`, leading to square `there` of site `to`.
fn stair(it: &mut Interior, here: (usize, u16, u16), there: (usize, u16, u16), to: String, name: &str, label: &str) {
    let (way, look) = way_of("stairs");
    let far = Far { level: there.0, x: there.1, y: there.2, name: name.into(), label: Some(label.into()), way };
    put(&mut it.levels[here.0], here.1, here.2, way, look, Way { x: here.1, y: here.2, to, id: String::new(), far: Some(far) });
    // (The DM's alone until found, as an escape tunnel is; its foot is behind a secret door already.)
    if let Some(f) = it.levels[here.0].furniture.last_mut() {
        f.name = "hidden stair";
        f.hazard = Some("hidden: DC 17 Perception to find");
    }
}

/// A square by a wall of the room one comes in by (its way in stays clear).
fn landing_end(it: &Interior) -> Option<(usize, u16, u16)> {
    let li = it.entry_level;
    let lv = it.levels.get(li)?;
    let e = lv.furniture.iter().find(|f| f.kind == "exit")?;
    let ri = lv.cells[e.y as usize * it.nx + e.x as usize];
    let away = |q: &(u16, u16)| q.0.abs_diff(e.x) + q.1.abs_diff(e.y);
    free_floor(it, li, ri.max(0) as usize).into_iter().filter(|q| away(q) >= 2).max_by_key(|q| (away(q), *q)).map(|(x, y)| (li, x, y))
}

/// Free floor of room `ri` on `lv`: nothing on it, no way, and off its doorways.
fn free_floor(it: &Interior, li: usize, ri: usize) -> Vec<(u16, u16)> {
    let lv = &it.levels[li];
    let s = it.stairs;
    let on_stair = |x: usize, y: usize| x >= s[0] && x < s[0] + s[2] && y >= s[1] && y < s[1] + s[3];
    (0..it.nx * it.ny)
        .filter(|&k| lv.cells[k] == ri as i16)
        .map(|k| (k % it.nx, k / it.nx))
        .filter(|&(x, y)| {
            let (px, py) = (x as f32 + 0.5, y as f32 + 0.5);
            let door = |d: &crate::interior::Door| {
                let m = [(d.a[0] + d.b[0]) / 2.0, (d.a[1] + d.b[1]) / 2.0];
                (m[0] - px).abs() + (m[1] - py).abs() < 0.8
            };
            !on_stair(x, y) && !lv.doors.iter().any(door) && !lv.furniture.iter().any(|f| covers(f, x as u16, y as u16)) && !lv.links.iter().any(|w| (w.x, w.y) == (x as u16, y as u16))
        })
        .map(|(x, y)| (x as u16, y as u16))
        .collect()
}

/// The hidden stair's foot: the middle of its room on the deepest level.
fn foot_end(it: &Interior) -> Option<(usize, u16, u16)> {
    let ri = it.levels.first()?.rooms.iter().position(|r| r.kind == crate::under::HIDDEN && r.squares > 0)?;
    let c = it.levels[0].rooms[ri].center;
    let off = |q: &(u16, u16)| ((q.0 as f32 + 0.5 - c[0]).abs() * 100.0) as i32 + ((q.1 as f32 + 0.5 - c[1]).abs() * 100.0) as i32;
    free_floor(it, 0, ri).into_iter().min_by_key(|q| (off(q), *q)).map(|(x, y)| (0, x, y))
}

/// Its head: against a wall of the highest room fit to hide one (a study or library first), on the floor that has one.
fn top_end(it: &Interior) -> Option<(usize, u16, u16)> {
    const FIT: [&str; 12] = ["study", "library", "map room", "oratory", "solar", "great chamber", "treasury", "chamber", "wardrobe", "guest chamber", "chapel", "garrison"];
    // (A low barracks over the deep dungeons has none of those: its officers' or its guards' room under the leads.)
    const LAST: [&str; 3] = ["officers' quarters", "guardroom", "storeroom"];
    // Whether an outer wall drawn off the grid (a round tower's) runs through the square: only with no other.
    let cut = |q: &(u16, u16)| {
        let p = [q.0 as f64 + 0.5, q.1 as f64 + 0.5];
        let at = |v: &[f32; 2]| [v[0] as f64, v[1] as f64];
        it.outlines.iter().any(|o| (0..o.len()).any(|k| crate::town::geom::seg_dist(p, at(&o[k]), at(&o[(k + 1) % o.len()])) < 0.6))
    };
    for (li, fit) in [&FIT[..], &LAST[..]].into_iter().flat_map(|fit| (0..it.levels.len()).rev().filter(|&li| it.levels[li].z > 0).map(move |li| (li, fit))) {
        let lv = &it.levels[li];
        for &kind in fit {
            for ri in (0..lv.rooms.len()).filter(|&r| lv.rooms[r].kind == kind && lv.rooms[r].squares > 0) {
                let free = free_floor(it, li, ri);
                let floor = |x: i32, y: i32| x >= 0 && y >= 0 && x < it.nx as i32 && y < it.ny as i32 && lv.cells[y as usize * it.nx + x as usize] == ri as i16;
                let sides = |q: &(u16, u16)| [(1, 0), (-1, 0), (0, 1), (0, -1)].map(|d| (q.0 as i32 + d.0, q.1 as i32 + d.1));
                // Whether a stair on `q` would leave the rest of the room in two (just inside its door).
                let shuts = |q: &(u16, u16)| {
                    let walk = |x: i32, y: i32| floor(x, y) && (x as u16, y as u16) != *q && !lv.furniture.iter().any(|f| f.kind != "spiral_stair" && f.kind != "rug" && covers(f, x as u16, y as u16));
                    let open: Vec<(i32, i32)> = (0..it.ny as i32).flat_map(|y| (0..it.nx as i32).map(move |x| (x, y))).filter(|&(x, y)| walk(x, y)).collect();
                    let mut seen: Vec<(i32, i32)> = open.iter().take(1).copied().collect();
                    let mut k = 0;
                    while k < seen.len() {
                        let (x, y) = seen[k];
                        for to in [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)] {
                            if walk(to.0, to.1) && !seen.contains(&to) {
                                seen.push(to);
                            }
                        }
                        k += 1;
                    }
                    seen.len() < open.len()
                };
                // (A free square beside it to step on from; a corner before a side, against a wall before out on the floor.)
                let best = free
                    .iter()
                    .filter(|q| sides(q).iter().any(|&(x, y)| x >= 0 && y >= 0 && free.contains(&(x as u16, y as u16))))
                    .min_by_key(|q| (shuts(q), cut(q), sides(q).iter().filter(|&&(x, y)| floor(x, y)).count(), **q));
                if let Some(&(x, y)) = best {
                    return Some((li, x, y));
                }
            }
        }
    }
    None
}

pub fn interior_json(world: &World, t0: &T0, id: &str) -> String {
    serde_json::to_string(&generate_id(world, t0, id)).expect("serializable")
}

/// Whether `id` names a city's sewers: the network (`w:<layout>`, a city's) or one of its
/// sections (`w:<layout>:<sx>:<sy>`, one under a paved street). None: not a `w:` id.
pub fn sewers_known(world: &World, t0: &T0, id: &str) -> Option<bool> {
    let n: Vec<&str> = id.strip_prefix("w:")?.split(':').collect();
    Some(match n.as_slice() {
        [l] => l.parse::<usize>().is_ok_and(|l| sewered(world, t0, l)),
        [_, _, _] => generated_id(world, t0, id).is_some(),
        _ => false,
    })
}

/// Whether layout `l` is a city with sewers (`under::drain_grates`: cities only).
fn sewered(world: &World, t0: &T0, l: usize) -> bool {
    crate::town::is_settlement(t0, l) && {
        let lay = crate::town::layout(world, t0, l);
        !lay.site && lay.tier >= crate::t0::settle::Tier::City
    }
}

/// The middle of an end's square (world ft), from its place's grid.
pub fn end_point(world: &World, t0: &T0, e: &End) -> Option<[f64; 2]> {
    let (site, _) = site_of(&e.level)?;
    let it = generated_id(world, t0, site)?;
    let (u, v) = ((e.x as f64 + 0.5) * SQUARE_FT, (e.y as f64 + 0.5) * SQUARE_FT);
    Some([it.origin[0] + u * it.axis[0] + v * it.across[0], it.origin[1] + u * it.axis[1] + v * it.across[1]])
}

/// The free walkway square of layout `l`'s sewers nearest world point `p` (sections round the
/// one under it, out to 3 sections away; the lowest section, then square, among equals). None:
/// no sewer walkway that near.
pub fn nearest_sewer_end(world: &World, t0: &T0, l: usize, p: [f64; 2]) -> Option<End> {
    if !sewered(world, t0, l) {
        return None;
    }
    let s = crate::under::SEWER_SECTION_FT;
    let (cx, cy) = (crate::core::floor(p[0] / s) as i64, crate::core::floor(p[1] / s) as i64);
    let mut best: Option<(f64, End)> = None;
    for r in 0..=3i64 {
        // (Ring r is at least r - 1 sections from p: stop once a nearer square was found.)
        let gap = (r - 1).max(0) as f64 * s;
        if best.as_ref().is_some_and(|b| b.0 <= gap * gap) {
            break;
        }
        for sy in cy - r..=cy + r {
            for sx in cx - r..=cx + r {
                if (sx - cx).abs().max((sy - cy).abs()) != r {
                    continue;
                }
                let site = format!("w:{l}:{sx}:{sy}");
                // (With the links already put down: their squares are taken.)
                let Some(it) = generate_id(world, t0, &site) else { continue };
                let li = it.entry_level;
                for k in 0..it.nx * it.ny {
                    let (x, y) = ((k % it.nx) as u16, (k / it.nx) as u16);
                    let q = [it.origin[0] + (x as f64 + 0.5) * SQUARE_FT, it.origin[1] + (y as f64 + 0.5) * SQUARE_FT];
                    let d = (q[0] - p[0]) * (q[0] - p[0]) + (q[1] - p[1]) * (q[1] - p[1]);
                    if best.as_ref().is_some_and(|b| b.0 <= d) || spot_problem(&it, &site, li, x, y).is_some() {
                        continue;
                    }
                    best = Some((d, End { level: level_id(&site, li), x, y }));
                }
            }
        }
    }
    best.map(|b| b.1)
}
