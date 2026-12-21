//! MCP tools for the pockets in the rock between a city's sewer runs (`Edits::pockets`, `worldgen::under::pockets`):
//! read what lies in a section, list a city's, set one by hand over what the roll gave, or give it back.

use serde_json::{Value, json};
use worldgen::t0::T0;
use worldgen::under::{self, POCKETS, PocketChoice, THEMES, is_pocket_room};
use worldgen::world::{PocketEdit, World};

use crate::Shared;
use crate::tools::{arg_str, listed, schema, text};

const ID: &str = "A sewer section (w:<layout>:<sx>:<sy>), or a room or level of one";

fn kinds() -> Vec<&'static str> {
    ["auto", "none"]
        .into_iter()
        .chain(POCKETS.iter().map(|k| k.key))
        .collect()
}

fn themes() -> Vec<&'static str> {
    THEMES.iter().map(|t| t.key).collect()
}

pub fn list() -> Vec<Value> {
    vec![
        json!({ "name": "get_sewer_pocket", "title": "Sewer pocket", "description": "What lies in the rock of one sewer section (w:<layout>:<sx>:<sy>): its kind and name, whether it leads down to a deep site (its y:<layout>:<sx>:<sy> id), floors, theme, whether its door is hidden, its rooms (level, kind, squares, a square in them) and the door where it meets the tunnel, whether it is generated or set by hand (source), and problems (e.g. no room for a pocket there). kind none: the section has none. Lays the section out (about 7 ms).", "inputSchema": schema(json!({ "id": { "type": "string", "description": ID } }), &["id"]) }),
        json!({ "name": "list_sewer_pockets", "title": "Sewer pockets of a city", "description": "The sewer sections of a city (a layout number; its grate sections and the ring round them) that have a pocket or a hand edit: id, kind, name, deep, source, placed, y id. Generates them on demand (about 7 ms a section), so a big city takes a moment; near sorts by distance to a place. Returns {items, found}.", "inputSchema": schema(json!({
            "layout": { "type": "integer", "minimum": 0, "description": "The city's layout number (the <layout> of its w:/b:/u: ids)" },
            "near": crate::tools::args::point_schema("A place to sort by"),
            "limit": crate::tools::limit_prop(100, 1000),
        }), &["layout"]) }),
        json!({ "name": "set_sewer_pocket", "title": "Set a sewer pocket", "description": "Set what lies in the rock of a sewer section by hand, over what the roll gave. kind: auto (the roll's), none (no pocket there) or a kind (a kind on a section with none, or another kind, comes with its defaults). deep: lead down to a deep site (only kinds that have deep themes); floors 2-4 and theme (a deep theme) set that site; hidden: a secret door (true) or the kind's open way (false); reroll: draw its shape and props anew. Fields left out keep what the edit or the roll has. A saved design of its y: site is dropped when the pocket's kind, depth or theme changes. Where no room fits the kind, the edit is kept and the problem is reported. Changes only that section's sewers and its y: site.", "inputSchema": schema(json!({
            "id": { "type": "string", "description": ID },
            "kind": { "type": "string", "enum": kinds() },
            "deep": { "type": "boolean" },
            "floors": { "type": "integer", "minimum": 2, "maximum": 4 },
            "theme": { "type": "string", "enum": themes() },
            "hidden": { "type": "boolean" },
            "reroll": { "type": "boolean", "default": false },
        }), &["id"]) }),
        json!({ "name": "clear_sewer_pocket", "title": "Sewer pocket as generated", "description": "Drop a section's hand-set pocket: it is whatever the roll gave (or nothing) again.", "inputSchema": schema(json!({ "id": { "type": "string", "description": ID } }), &["id"]) }),
    ]
}

pub async fn call(app: &Shared, name: &str, a: &Value) -> Option<Result<Vec<Value>, String>> {
    Some(match name {
        "get_sewer_pocket" => get(app, a).await.map(text),
        "list_sewer_pockets" => list_all(app, a).await.map(text),
        "set_sewer_pocket" => set(app, a).await.map(text),
        "clear_sewer_pocket" => clear(app, a).await.map(text),
        _ => return None,
    })
}

/// The section an id names: `w:<layout>:<sx>:<sy>` (or a level or room of it), as (layout, sx, sy) and its plain id.
fn section(world: &World, t0: &T0, id: &str) -> Result<(usize, i64, i64, String), String> {
    let site = worldgen::agent::split_room_id(id).map_or(id, |s| s.0);
    let site = site
        .strip_prefix("l:")
        .or_else(|| site.strip_prefix("r:"))
        .unwrap_or(site);
    let site = if site.starts_with("w:") {
        site.split(':').take(4).collect::<Vec<_>>().join(":")
    } else {
        site.to_string()
    };
    let parts: Vec<&str> = site.split(':').collect();
    let ["w", l, sx, sy] = parts.as_slice() else {
        return Err(format!("{id}: not a sewer section (w:<layout>:<sx>:<sy>)"));
    };
    let (Ok(l), Ok(sx), Ok(sy)) = (l.parse::<usize>(), sx.parse::<i64>(), sy.parse::<i64>()) else {
        return Err(format!("{id}: not a sewer section (w:<layout>:<sx>:<sy>)"));
    };
    if l >= worldgen::town::layout_count(t0) {
        return Err(format!("no such place: {id}"));
    }
    if under::sewer_site(world, t0, l, sx, sy).is_none() {
        return Err(format!(
            "{id}: no sewers there (a section lies under a paved street of a city)"
        ));
    }
    Ok((l, sx, sy, format!("w:{l}:{sx}:{sy}")))
}

fn name_of(c: &PocketChoice) -> &'static str {
    POCKETS[c.kind].name
}

/// A section as the tools give it.
fn describe(world: &World, t0: &T0, l: usize, sx: i64, sy: i64, id: &str, full: bool) -> Value {
    let lay = worldgen::town::layout(world, t0, l);
    let choice = under::choice_for(world, t0, &lay, sx, sy);
    let edit = world.file.edits.pockets.get(id);
    let mut v = json!({ "id": id, "source": if edit.is_some() { "edited" } else { "generated" }, "kind": choice.map_or("none", |c| POCKETS[c.kind].key) });
    let mut problems: Vec<String> = Vec::new();
    if let Some(e) = edit {
        v["edit"] = json!(e);
        if e.kind != "none" && e.kind != "auto" && !POCKETS.iter().any(|k| k.key == e.kind) {
            problems.push(format!(
                "kind {}: not a pocket kind (allowed: {})",
                e.kind,
                kinds().join(", ")
            ));
        }
        if e.deep == Some(true) && choice.is_some_and(|c| !c.deep) {
            problems.push(format!(
                "deep ignored: {} has no deep site",
                choice.map_or("", |c| POCKETS[c.kind].key)
            ));
        }
        if e.kind == "auto"
            && under::pocket_of(world, t0, &lay, sx, sy).is_none()
            && choice.is_none()
        {
            problems.push("auto: the roll gave this section no pocket".into());
        }
    }
    let Some(c) = choice else {
        v["problems"] = json!(problems);
        return v;
    };
    let it = under::sewer_site(world, t0, l, sx, sy);
    let mut rooms = Vec::new();
    let mut door = Value::Null;
    if let Some(it) = &it {
        for (li, lv) in it
            .levels
            .iter()
            .enumerate()
            .skip(it.levels.len().saturating_sub(1))
        {
            let is = |r: i16| {
                r >= 0
                    && lv
                        .rooms
                        .get(r as usize)
                        .is_some_and(|r| is_pocket_room(r.kind))
            };
            for (ri, r) in lv
                .rooms
                .iter()
                .enumerate()
                .filter(|(_, r)| is_pocket_room(r.kind))
            {
                let at = (0..lv.cells.len())
                    .find(|&k| lv.cells[k] == ri as i16)
                    .map(|k| json!([k % it.nx, k / it.nx]));
                rooms.push(json!({ "room": format!("r:{id}:{li}:{ri}"), "level": li, "kind": r.kind, "squares": r.squares, "at": at }));
            }
            for d in &lv.doors {
                if is(d.rooms[0]) == is(d.rooms[1]) {
                    continue;
                }
                let inside = if is(d.rooms[0]) {
                    d.rooms[0]
                } else {
                    d.rooms[1]
                };
                let (mx, my) = ((d.a[0] + d.b[0]) / 2.0, (d.a[1] + d.b[1]) / 2.0);
                let cand = if (d.a[0] - d.b[0]).abs() < 1e-3 {
                    [(mx - 1.0, my - 0.5), (mx, my - 0.5)]
                } else {
                    [(mx - 0.5, my - 1.0), (mx - 0.5, my)]
                };
                let sq = cand
                    .iter()
                    .map(|&(x, y)| (x.floor() as i64, y.floor() as i64))
                    .find(|&(x, y)| {
                        x >= 0
                            && y >= 0
                            && (x as usize) < it.nx
                            && lv.cells.get(y as usize * it.nx + x as usize) == Some(&inside)
                    });
                door = json!({ "level": li, "kind": d.kind, "square": sq.map(|(x, y)| json!([x, y])) });
            }
        }
    }
    let placed = !rooms.is_empty();
    if !placed {
        problems.push("no room for a pocket here".into());
    }
    v["name"] = json!(name_of(&c));
    v["deep"] = json!(c.deep);
    v["hidden"] = json!(c.hidden);
    if c.deep || POCKETS[c.kind].deep.len() > 0 {
        v["theme"] = json!(c.theme);
    }
    if c.deep {
        v["floors"] = json!(c.floors);
        if placed {
            v["y"] = json!(under::pocket_id(l, sx, sy));
        }
    }
    v["placed"] = json!(placed);
    if full {
        v["rooms"] = json!(rooms);
        v["door"] = door;
    }
    v["problems"] = json!(problems);
    v
}

async fn get(app: &Shared, a: &Value) -> Result<Value, String> {
    let id = arg_str(a, "id")?;
    app.worker
        .with(move |ex| {
            let (l, sx, sy, id) = section(&ex.world, &ex.t0, &id)?;
            Ok(describe(&ex.world, &ex.t0, l, sx, sy, &id, true))
        })
        .await
}

async fn list_all(app: &Shared, a: &Value) -> Result<Value, String> {
    let l = a["layout"].as_u64().ok_or("layout: required")? as usize;
    let near = match &a["near"] {
        Value::Null => None,
        v => Some(crate::tools::args::point(app, "near", v).await?),
    };
    let limit = crate::tools::limit_of(a, 100);
    let items = app
        .worker
        .with(move |ex| {
            let (w, t0) = (&ex.world, &ex.t0);
            if l >= worldgen::town::layout_count(t0) {
                return Err(format!("no such layout: {l}"));
            }
            let lay = worldgen::town::layout(w, t0, l);
            let s = under::SEWER_SECTION_FT;
            let mut secs: Vec<(i64, i64)> = Vec::new();
            for e in lay
                .entrances
                .iter()
                .filter(|e| e.kind == under::UnderKind::Sewer)
            {
                let o = under::sewer_section(e.at);
                let (cx, cy) = ((o[0] / s).round() as i64, (o[1] / s).round() as i64);
                for dy in -1..=1 {
                    for dx in -1..=1 {
                        secs.push((cx + dx, cy + dy));
                    }
                }
            }
            if secs.is_empty() {
                return Err(format!(
                    "layout {l} has no sewers (a city's paved streets have them)"
                ));
            }
            secs.sort_unstable();
            secs.dedup();
            if let Some(p) = near {
                let d = |&(x, y): &(i64, i64)| {
                    ((x as f64 + 0.5) * s - p[0]).powi(2) + ((y as f64 + 0.5) * s - p[1]).powi(2)
                };
                secs.sort_by(|a, b| d(a).total_cmp(&d(b)).then(a.cmp(b)));
            }
            let mut out = Vec::new();
            for (sx, sy) in secs {
                let id = format!("w:{l}:{sx}:{sy}");
                if under::sewer_site(w, t0, l, sx, sy).is_none() {
                    continue;
                }
                let v = describe(w, t0, l, sx, sy, &id, false);
                if v["kind"] != "none" || v["source"] == "edited" {
                    out.push(v);
                }
            }
            Ok(out)
        })
        .await?;
    Ok(listed(json!(items), limit, json!({})))
}

async fn set(app: &Shared, a: &Value) -> Result<Value, String> {
    let id = arg_str(a, "id")?;
    let a = a.clone();
    let (l, sx, sy, id, merged, drop_design) = app
        .worker
        .with(move |ex| {
            let (w, t0) = (&ex.world, &ex.t0);
            let (l, sx, sy, id) = section(w, t0, &id)?;
            let lay = worldgen::town::layout(w, t0, l);
            let mut e: PocketEdit = w
                .file
                .edits
                .pockets
                .get(&id)
                .cloned()
                .unwrap_or(PocketEdit {
                    kind: "auto".into(),
                    ..Default::default()
                });
            if let Some(k) = a["kind"].as_str() {
                if !kinds().contains(&k) {
                    return Err(format!("kind: {k} is not one of {}", kinds().join(", ")));
                }
                e.kind = k.to_string();
            }
            if let Some(d) = a["deep"].as_bool() {
                e.deep = Some(d);
            }
            if let Some(f) = a["floors"].as_u64() {
                e.floors = Some(f as u8);
            }
            if let Some(t) = a["theme"].as_str() {
                if !themes().contains(&t) {
                    return Err(format!("theme: {t} is not one of {}", themes().join(", ")));
                }
                e.theme = Some(t.to_string());
            }
            if let Some(h) = a["hidden"].as_bool() {
                e.hidden = Some(h);
            }
            if a["reroll"].as_bool().unwrap_or(false) {
                e.seed = Some(e.seed.map_or(1, |s| s.wrapping_add(1)));
            }
            let after = under::choice_with(w, t0, &lay, sx, sy, &e);
            if a["deep"].as_bool() == Some(true) && after.is_some_and(|c| !c.deep) {
                let deep: Vec<&str> = POCKETS
                    .iter()
                    .filter(|k| !k.deep.is_empty())
                    .map(|k| k.key)
                    .collect();
                return Err(format!(
                    "deep: {} has no deep site; kinds that do: {} (set kind too)",
                    after.map_or("", |c| POCKETS[c.kind].key),
                    deep.join(", ")
                ));
            }
            if e.kind == "auto"
                && a["kind"].is_null()
                && after.is_none()
                && a["deep"].is_null()
                && a["floors"].is_null()
                && a["theme"].is_null()
                && a["hidden"].is_null()
                && e.seed.is_none()
            {
                return Err("nothing to set".into());
            }
            // (A saved design of the deep site was made for the pocket as it was.)
            let before = under::choice_for(w, t0, &lay, sx, sy);
            let same = |a: Option<PocketChoice>, b: Option<PocketChoice>| match (a, b) {
                (None, None) => true,
                (Some(a), Some(b)) => {
                    (a.kind, a.deep, a.theme, a.floors) == (b.kind, b.deep, b.theme, b.floors)
                }
                _ => false,
            };
            let design = !same(before, after)
                && w.file
                    .edits
                    .designs
                    .contains_key(&under::pocket_id(l, sx, sy));
            Ok((l, sx, sy, id, e, design))
        })
        .await?;
    let (id2, e2) = (id.clone(), merged.clone());
    app.edit("agent", 0, move |e| {
        e.pockets.insert(id2.clone(), e2);
        if drop_design {
            e.designs.remove(&under::pocket_id(l, sx, sy));
        }
        Ok(json!({ "tool": "set_sewer_pocket", "id": id2 }))
    })
    .await?;
    let mut v = app
        .worker
        .with(move |ex| Ok(describe(&ex.world, &ex.t0, l, sx, sy, &id, true)))
        .await?;
    if drop_design {
        v["design_dropped"] = json!(true);
    }
    Ok(v)
}

async fn clear(app: &Shared, a: &Value) -> Result<Value, String> {
    let id = arg_str(a, "id")?;
    let (l, sx, sy, id, drop_design) = app
        .worker
        .with(move |ex| {
            let (w, t0) = (&ex.world, &ex.t0);
            let (l, sx, sy, id) = section(w, t0, &id)?;
            if !w.file.edits.pockets.contains_key(&id) {
                return Err(format!(
                    "{id}: no hand-set pocket to clear (get_sewer_pocket shows what the roll gave)"
                ));
            }
            let lay = worldgen::town::layout(w, t0, l);
            let (before, after) = (
                under::choice_for(w, t0, &lay, sx, sy),
                under::pocket_of(w, t0, &lay, sx, sy),
            );
            let same = match (before, after) {
                (None, None) => true,
                (Some(a), Some(b)) => {
                    (a.kind, a.deep, a.theme, a.floors) == (b.kind, b.deep, b.theme, b.floors)
                }
                _ => false,
            };
            Ok((
                l,
                sx,
                sy,
                id,
                !same
                    && w.file
                        .edits
                        .designs
                        .contains_key(&under::pocket_id(l, sx, sy)),
            ))
        })
        .await?;
    let id2 = id.clone();
    app.edit("agent", 0, move |e| {
        e.pockets.remove(&id2);
        if drop_design {
            e.designs.remove(&under::pocket_id(l, sx, sy));
        }
        Ok(json!({ "tool": "clear_sewer_pocket", "id": id2 }))
    })
    .await?;
    let mut v = app
        .worker
        .with(move |ex| Ok(describe(&ex.world, &ex.t0, l, sx, sy, &id, true)))
        .await?;
    if drop_design {
        v["design_dropped"] = json!(true);
    }
    Ok(v)
}
