//! MCP tools for castles and walls drawn by hand (`Created` sites of kind `castle` and `wall`):
//! `create_feature` with those kinds comes here, and `update_fortification` changes one.

use serde_json::{Value, json};
use worldgen::agent;
use worldgen::town::pieces;
use worldgen::under::{MAX_LEVELS, SiteSize, THEMES};
use worldgen::world::{BuildingEdit, CASTLE_MAX_FT, CASTLE_MAX_GATES, CASTLE_MIN_FT, CastlePiece, CASTLE_TYPES, Created, CreatedChecks, KEEP_SHAPES, MOATS, STRUCTURES, WALL_MAX_FT, WALL_RING_MAX_FT};

use crate::tools::args::read_back;
use crate::Shared;
use crate::worker::NO_WORLD;
use crate::tools::{found, schema, text};

const SQUARE_FT: f64 = 5.0;

/// The fields of a castle or wall, for `create_feature` and `update_fortification`.
pub fn props() -> Value {
    let pt = json!({ "type": "array", "items": { "type": "number" }, "minItems": 2, "maxItems": 2 });
    json!({
        "poly": { "type": "array", "items": pt, "minItems": 3, "maxItems": 32, "description": format!("A castle's outline: corners in order (it may turn inward, not cross itself), {CASTLE_MIN_FT} to {CASTLE_MAX_FT} ft across") },
        "rect": { "type": "object", "properties": { "x_ft": { "type": "number" }, "y_ft": { "type": "number" }, "width_ft": { "type": "number" }, "depth_ft": { "type": "number" }, "angle_deg": { "type": "number", "default": 0 } }, "required": ["x_ft", "y_ft", "width_ft", "depth_ft"], "description": "Instead of poly: a rectangle about its middle (angle_deg clockwise from east)" },
        "gate": { "type": "integer", "minimum": 0, "description": "A castle's gate: its side (corner gate to the next); else facing a road (several: gates)" },
        "keep": { "type": "boolean", "default": true, "description": "A castle's keep in the yard" },
        "castle_type": { "type": "string", "enum": CASTLE_TYPES.iter().chain(&["plain"]).collect::<Vec<_>>(), "description": "What kind of castle: spire (gothic, crowded towers), ridge, twin (two great towers and a hall at the back), face (a hall at the back between two towers), water (a round great tower, a wet moat), ringed (a ring within a ring), abbey (temple and cloister), patched (old, mismatched towers, a fallen corner); its keep is that kind's. plain (default): a curtain, keep and ranges" },
        "keep_shape": { "type": "string", "enum": KEEP_SHAPES.iter().chain(&["auto"]).collect::<Vec<_>>(), "description": "A castle's keep: square (of pieces, never a shell keep), round (a great tower), drawn (keep_poly); auto: as rolled" },
        "keep_poly": { "type": "array", "items": pt, "minItems": 3, "maxItems": 32, "description": "A castle's keep drawn by hand: its outline, 12 ft or more inside the castle's" },
        "moat": { "type": "string", "enum": MOATS.iter().chain(&["auto"]).collect::<Vec<_>>(), "description": "A castle's moat: none, dry (a ditch) or wet; auto: by roll, wet by water on level ground (as shaped)" },
        "yard_buildings": { "type": "boolean", "default": true, "description": "Barracks, stables, a smithy... along the inside of the walls" },
        "structure": { "type": "string", "enum": STRUCTURES, "description": "Roofed (default) or in ruins (with a way down in its yard: under, size, levels, theme)" },
        "under": { "type": "string", "enum": ["dungeon", "crypt", "catacombs"], "description": "Beneath a castle in ruins (default dungeon); given anew, size, levels and theme left out go back to any" },
        "size": { "type": "string", "enum": SiteSize::NAMES, "description": "The site underground" },
        "levels": { "type": "integer", "minimum": 1, "maximum": MAX_LEVELS },
        "theme": { "type": "string", "enum": THEMES.iter().map(|t| t.key).collect::<Vec<_>>(), "description": "Themes by kind: MCP.md" },
        "keep_func": { "type": "string", "description": "The keep's business (a list (what names) key) or home; auto: the castle itself" },
        "keep_name": { "type": "string", "description": "The keep's own name; empty: the castle's" },
        "pts": { "type": "array", "items": pt, "minItems": 2, "maxItems": 256, "description": format!("A wall's line: corners in order, sides 10 ft or more, {WALL_MAX_FT} ft in all ({WALL_RING_MAX_FT} closed)") },
        "settlement": { "type": "string", "description": "With around_patches: the town (its id)" },
        "around_patches": { "type": "array", "items": { "type": "integer", "minimum": 0 }, "minItems": 1, "maxItems": 256, "description": "Instead of pts: a closed wall round these plan patches (get (view town_plan)); give again after moving corners" },
        "street_gates": { "type": "boolean", "default": false, "description": "A gate on every street crossing the wall (else only roads and main streets)" },
        "gates": { "type": "array", "items": { "type": "integer", "minimum": 0 }, "maxItems": 256, "description": format!("A wall's corners (indices into its line) that are gates; a castle's sides (corner g to the next) gated in their middle, the first the main one, {CASTLE_MAX_GATES} at most (replaces gate)") },
        "closed": { "type": "boolean", "default": false, "description": "A wall's last corner joins its first (a ring)" },
        "snap": { "type": "boolean", "default": true, "description": "Snap to the 5-ft grid" },
        "remove_in_way": { "type": "boolean", "default": false, "description": "Take away the world's buildings in its way (else refused)" },
        "raise_hill": { "type": "boolean", "default": false, "description": "A castle on a hill: adds a round hill (as set_ground kind hill; h:...) centred on it, 60 to 120 ft high with a flat crown wider than the castle, unless a hill already stands under its middle. remove takes the hill away." },
    })
}

pub fn list() -> Vec<Value> {
    let mut update = props();
    if let Some(m) = update.as_object_mut() {
        m.insert("id".into(), json!({ "type": "string", "description": "A castle or wall drawn by hand (its created id c:<n>)" }));
        m.insert("name".into(), json!({ "type": "string" }));
    }
    vec![json!({ "name": "update_fortification", "title": "Change a castle or wall", "description": "Change a castle or wall made with create_feature: outline (poly or rect), line (pts), gate or gates, keep, keep_shape, keep_poly, keep_func, keep_name, yard_buildings, moat, structure (in ruins also under, size, levels, theme), closed, name. Fields left out stay; checked like a new one. delete_feature takes it away.", "inputSchema": schema(update, &["id"]) })]
}

pub async fn call(app: &Shared, name: &str, a: &Value) -> Option<Result<Vec<Value>, String>> {
    Some(match name {
        "update_fortification" => match a["id"].as_str() {
            Some(id) => place(app, a, Some(id.to_string()), None).await.map(text),
            None => Err("missing 'id'".into()),
        },
        _ => return None,
    })
}

/// Corners from `a[key]` (snapped to the grid unless `snap` is false).
fn corners(a: &Value, key: &str) -> Result<Option<Vec<[f64; 2]>>, String> {
    let snap = a["snap"].as_bool().unwrap_or(true);
    let grid = |v: f64| if snap { (v / SQUARE_FT).round() * SQUARE_FT } else { v };
    let Some(p) = a[key].as_array() else { return Ok(None) };
    let pts: Option<Vec<[f64; 2]>> = p.iter().map(|q| Some([grid(q.get(0)?.as_f64()?), grid(q.get(1)?.as_f64()?)])).collect();
    let mut pts = pts.ok_or_else(|| format!("{key}: corners as [x_ft, y_ft]"))?;
    pts.dedup();
    Ok(Some(pts))
}

/// A castle's outline from `rect`.
fn rect(a: &Value) -> Result<Option<Vec<[f64; 2]>>, String> {
    let r = &a["rect"];
    if !r.is_object() {
        return Ok(None);
    }
    let num = |k: &str| r[k].as_f64().filter(|v| v.is_finite()).ok_or_else(|| format!("rect: missing '{k}'"));
    let (x, y, w, d) = (num("x_ft")?, num("y_ft")?, num("width_ft")?, num("depth_ft")?);
    let ang = r["angle_deg"].as_f64().unwrap_or(0.0).to_radians();
    let (u, v) = ([ang.cos(), ang.sin()], [-ang.sin(), ang.cos()]);
    let snap = a["snap"].as_bool().unwrap_or(true) && ang.abs() < 1e-9;
    let corner = |s: f64, t: f64| {
        let p = [x + u[0] * s * w / 2.0 + v[0] * t * d / 2.0, y + u[1] * s * w / 2.0 + v[1] * t * d / 2.0];
        if snap { p.map(|c| (c / SQUARE_FT).round() * SQUARE_FT) } else { p }
    };
    Ok(Some(vec![corner(-1.0, -1.0), corner(1.0, -1.0), corner(1.0, 1.0), corner(-1.0, 1.0)]))
}

/// Create a castle or wall (`id` None, `kind` given) or change one: checked like a new one; the
/// world's own buildings in its way are taken away with it only with `remove_in_way`.
pub async fn place(app: &Shared, a: &Value, id: Option<String>, kind: Option<&str>) -> Result<Value, String> {
    let creating = id.is_none();
    let mut c = match &id {
        Some(id) => app
            .with_edits(|e| e.created.iter().find(|c| &c.id == id && !c.removed && (c.kind == "castle" || c.kind == "wall")).cloned())
            .ok_or(NO_WORLD)?
            .ok_or_else(|| format!("{id} is not a castle or wall made by hand"))?,
        None => {
            let n = app.with_edits(|e| e.created.len()).unwrap_or(0);
            Created { id: format!("c:{n}"), kind: kind.unwrap_or("castle").into(), ..Default::default() }
        }
    };
    let castle = c.kind == "castle";
    let mut ring_report = serde_json::Map::new();
    if castle {
        if let Some(p) = corners(a, "poly")?.or(rect(a)?) {
            if c.gate.is_some_and(|g| g as usize >= p.len()) {
                c.gate = None;
            }
            c.gates.retain(|g| (*g as usize) < p.len());
            c.poly = p;
        }
        if let Some(g) = a["gates"].as_array() {
            let mut sides: Vec<u32> = Vec::new();
            for v in g {
                let k = v.as_u64().filter(|k| *k < 1000).ok_or("gates: the sides' indices")? as u32;
                if !sides.contains(&k) {
                    sides.push(k);
                }
            }
            (c.gate, c.gates) = (None, sides);
        }
        match &a["gate"] {
            Value::Null => {}
            v => {
                let g = v.as_u64().filter(|g| *g < 1000).ok_or("gate: a side's index")? as u32;
                c.gates.retain(|k| *k != g);
                c.gate = Some(g);
            }
        }
        match a["castle_type"].as_str() {
            None => {}
            Some("plain") => c.castle_type = None,
            Some(k) => {
                c.castle_type = Some(k.to_string());
                (c.keep_shape, c.keep_poly) = (None, Vec::new());
            }
        }
        if let Some(k) = a["keep_poly"].as_array().map(|_| corners(a, "keep_poly")).transpose()?.flatten() {
            c.keep_poly = k;
            if c.keep_shape.as_deref() != Some("drawn") {
                c.keep_shape = None;
            }
        }
        match a["keep_shape"].as_str() {
            None => {}
            Some("auto") => (c.keep_shape, c.keep_poly) = (None, Vec::new()),
            Some(k) => {
                if k != "drawn" {
                    c.keep_poly.clear();
                }
                c.keep_shape = Some(k.to_string());
            }
        }
        match a["moat"].as_str() {
            None => {}
            Some("auto") => c.moat = None,
            Some(m) => c.moat = Some(m.to_string()),
        }
        for (k, slot) in [("keep", &mut c.keep), ("yard_buildings", &mut c.yard_buildings)] {
            if let Some(b) = a[k].as_bool() {
                *slot = (!b).then_some(false);
            }
        }
        if a["keep"].as_bool() == Some(false) && a["keep_shape"].is_null() && a["keep_poly"].is_null() {
            (c.keep_shape, c.keep_poly) = (None, Vec::new());
        }
        if let Some(s) = a["structure"].as_str() {
            c.structure = Some(s.to_string()).filter(|s| s != "roofed");
            // (Standing again: what lay beneath its ruins goes.)
            if !c.is_ruin() {
                (c.under, c.size, c.levels, c.theme) = (None, None, None, None);
            }
        }
        if let Some(u) = a["under"].as_str() {
            (c.under, c.size, c.levels, c.theme) = (Some(u.to_string()), None, None, None);
        }
        for (k, slot) in [("size", &mut c.size), ("theme", &mut c.theme)] {
            if let Some(s) = a[k].as_str() {
                *slot = Some(s.to_string());
            }
        }
        if !a["levels"].is_null() {
            c.levels = Some(a["levels"].as_u64().filter(|l| *l <= 255).ok_or("levels: a whole number")? as u8);
        }
        keep_args(a, &mut c)?;
    } else {
        let (before, was_closed) = (c.pts.clone(), c.closed);
        if let Some(b) = a["closed"].as_bool() {
            c.closed = b;
        }
        let ringed = match crate::edit::handwalls::line(app, a, &mut c).await? {
            Some(r) => {
                ring_report = r;
                true
            }
            None => false,
        };
        if !ringed && let Some(p) = corners(a, "pts")? {
            c.pts = p;
            c.gates.retain(|g| (*g as usize) < c.pts.len());
        }
        if let Some(g) = a["gates"].as_array() {
            let hand = g.iter().map(|v| v.as_u64().filter(|k| *k < 1000).map(|k| k as u32)).collect::<Option<Vec<_>>>().ok_or("gates: corner indices")?;
            if ringed { c.gates.extend(hand) } else { c.gates = hand }
            c.gates.sort_unstable();
            c.gates.dedup();
        }
        if !ringed && (creating || c.pts != before || c.closed != was_closed || a["street_gates"].is_boolean()) {
            ring_report = crate::edit::handwalls::street_gates(app, a, &mut c).await?;
        }
    }
    let pts = if castle { &c.poly } else { &c.pts };
    if pts.is_empty() {
        return Err(if castle { "give the castle's outline: poly or rect".into() } else { "give the wall's line: pts".into() });
    }
    // Its point (checked against the corners) before the generator puts it in the middle.
    let n = pts.len() as f64;
    (c.x, c.y) = (pts.iter().map(|q| q[0]).sum::<f64>() / n, pts.iter().map(|q| q[1]).sum::<f64>() / n);
    c.check()?;
    let asked = a["name"].as_str().map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let at = [c.x, c.y];
    if creating && let Some(id) = app.with_edits(|e| e.existing_site(&Created { name: asked.clone().unwrap_or_default(), ..c.clone() }, at).map(|o| o.id.clone())).flatten() {
        return found(app, id).await;
    }
    let probe = c.clone();
    let spot = app
        .worker
        .with(move |ex| {
            let skip = agent::layout_of(&ex.world, &ex.t0, &probe.id).filter(|_| !creating);
            agent::works_spot(&ex.world, &ex.t0, &probe, &probe.id, skip).map(|s| (s.at, s.name, s.in_way, s.in_way_names, s.pts, s.gates_not_built))
        })
        .await?;
    let (p, name, in_way, names, joined, gates_not_built) = spot;
    // (A wall's ends put onto the walls they meet: a T-join.)
    let joins = joined.is_some();
    if let Some(pts) = joined {
        c.pts = pts;
    }
    if !in_way.is_empty() && !a["remove_in_way"].as_bool().unwrap_or(false) {
        let ids: Vec<String> = in_way.iter().map(|(id, _)| names.get(id).map_or_else(|| id.clone(), |n| format!("{id} ({n})"))).take(20).collect();
        // (A ring round patches: most stand where one district's lots run across a patch edge.)
        let bare = ring_report.get("sides_without_street").map(|s| format!(" (the ring's sides from corners {s} run where lots cross a patch edge with no street)")).unwrap_or_default();
        return Err(format!(
            "{} of the world's own buildings stand in the way ({}{}){bare}: pass remove_in_way: true to take them away with it",
            in_way.len(),
            ids.join(", "),
            if in_way.len() > ids.len() { ", ..." } else { "" }
        ));
    }
    (c.x, c.y) = (p[0], p[1]);
    if creating {
        c.name = name;
    }
    if let Some(n) = asked {
        c.name = n;
    }
    let tool = if creating { "create_feature" } else { "update_fortification" };
    let removed: Vec<String> = in_way.iter().map(|(id, _)| id.clone()).collect();
    let mut reply = json!({ "tool": tool, "id": c.id, "kind": c.kind, "name": c.name, "x_ft": c.x.round(), "y_ft": c.y.round() });
    let joined_pts = joins.then(|| c.pts.iter().map(|p| [p[0].round(), p[1].round()]).collect::<Vec<_>>());
    if !removed.is_empty() {
        reply["removed"] = json!(removed);
    }

    // A hill raised under a castle (its own entry: undone or taken away like any hill).
    let hill = if castle && a["raise_hill"].as_bool().unwrap_or(false) {
        let key = crate::edit::notebook::new_id("h");
        Some((worldgen::ground::castle_hill(&key, &c.poly)?, key))
    } else {
        None
    };
    let cid = c.id.clone();
    let change = app
        .edit("agent", 0, move |e| {
            if let Some((p, key)) = hill {
                let mid = [c.x, c.y];
                let under = e.plateaus.iter().find(|(_, q)| q.hill.is_some() && worldgen::town::geom::contains(&q.pts, mid)).map(|(k, _)| k.clone());
                match under {
                    Some(k) => reply["hill"] = json!({ "id": k, "added": false }),
                    None if e.plateaus.len() >= worldgen::ground::MAX_PLATEAUS => return Err(format!("a world holds at most {} plateaus and hills", worldgen::ground::MAX_PLATEAUS)),
                    None => {
                        reply["hill"] = json!({ "id": key, "added": true, "peak_ft": p.level, "radius_ft": p.hill.as_ref().map(|h| h.rx), "crown_ft": p.hill.as_ref().map(|h| h.crown) });
                        e.plateaus.insert(key, p);
                    }
                }
            }
            if creating {
                if let Some(o) = e.existing_site(&c, at) {
                    return Ok(json!({ "existing": o.id }));
                }
                // (Another client may have created a site meanwhile: take the next id.)
                c.id = format!("c:{}", e.created.len());
                reply["id"] = json!(c.id);
                e.created.push(c);
            } else {
                let slot = e.created.iter_mut().find(|x| x.id == c.id && !x.removed).ok_or_else(|| format!("{} was deleted meanwhile", c.id))?;
                *slot = c;
            }
            for (id, at) in in_way {
                e.buildings.insert(id, worldgen::world::BuildingEdit { at, removed: true, ..Default::default() });
            }
            Ok(reply)
        })
        .await?;
    if let Some(id) = change["existing"].as_str() {
        return found(app, id.to_string()).await;
    }
    let id = if creating { change["id"].as_str().unwrap_or_default().to_string() } else { cid };
    let cid2 = id.clone();
    let mut v = app
        .worker
        .with(move |ex| {
            let mut v = agent::get(&ex.world, &ex.t0, &id).ok_or_else(read_back("made"))?;
            if let Some(li) = agent::layout_of(&ex.world, &ex.t0, &id) {
                let l = worldgen::town::layout(&ex.world, &ex.t0, li);
                v["towers"] = json!(l.towers.len());
                v["gates"] = json!(l.gate_towers.len() / 2);
                if let Some(k) = worldgen::town::pieces::keep_index(&l).map(|i| &l.buildings[i]) {
                    v["keep"] = json!(format!("b:{li}:{}", k.id));
                }
                v["buildings"] = json!(l.buildings.len());
                if castle {
                    v["moat"] = json!(l.moats.first().map_or("none", |m| if m.wet { "wet" } else { "dry" }));
                }
            }
            if castle {
                let aside = aside_of(ex, &cid2);
                if !aside.is_empty() {
                    v["pieces_set_aside"] = json!(aside);
                }
            }
            Ok::<_, String>(v)
        })
        .await?;
    v["tool"] = json!(tool);
    if let Some(pts) = joined_pts {
        v["pts"] = json!(pts);
        v["joined"] = json!("its open ends put onto the walls they meet (T-joins)");
    }
    if !castle {
        crate::edit::handwalls::reply(app, &mut v, ring_report).await;
    }
    if !removed.is_empty() {
        v["removed"] = json!(removed);
    }
    // (A castle's gates asked for that could not be built, and why.)
    if !gates_not_built.is_empty() {
        v["gates_not_built"] = json!(gates_not_built.iter().map(|(g, why)| json!({ "side": g, "why": why })).collect::<Vec<_>>());
    }
    Ok(v)
}

/// `keep_func` and `keep_name` on a castle: its keep's piece edit (`Created::pieces`).
fn keep_args(a: &Value, c: &mut Created) -> Result<(), String> {
    let (func, name) = (a["keep_func"].as_str().map(str::trim), a["keep_name"].as_str().map(str::trim));
    if func.is_none() && name.is_none() {
        return Ok(());
    }
    if c.keep == Some(false) {
        return Err("keep_func and keep_name are for a castle with a keep (it was made with keep: false)".into());
    }
    // (Where the keep stood when changed: kept for reading; the keep's edit follows the keep.)
    let n = c.poly.len().max(1) as f64;
    let at = if c.poly.is_empty() { [c.x, c.y] } else { [c.poly.iter().map(|q| q[0]).sum::<f64>() / n, c.poly.iter().map(|q| q[1]).sum::<f64>() / n] };
    let p = c.pieces.entry(CastlePiece::KEEP.to_string()).or_insert_with(|| CastlePiece { edit: BuildingEdit { at, ..Default::default() }, name: None });
    if let Some(f) = func {
        p.edit.func = Some(f.to_string()).filter(|f| !f.is_empty() && f != "auto");
    }
    if let Some(n) = name {
        p.name = Some(n.to_string()).filter(|n| !n.is_empty());
    }
    if p.is_noop() {
        c.pieces.remove(CastlePiece::KEEP);
    }
    Ok(())
}

/// A castle's piece edits that find no building now, as the overview lists them (they stay stored).
fn aside_of(ex: &worldgen::pipeline::Executor, castle: &str) -> Vec<Value> {
    pieces::set_aside(&ex.world, &ex.t0).into_iter().filter(|(_, c, _)| c == castle).map(|(id, _, why)| json!({ "id": id, "why": why, "kept": true })).collect()
}

/// A castle piece's edit stored on its castle (`None`: as built), found by its `c:` id.
async fn store_piece(app: &Shared, castle: String, key: String, piece: Option<CastlePiece>, tool: &'static str, id: String) -> Result<Value, String> {
    app.edit("agent", 0, move |e| {
        let c = e.created.iter_mut().find(|c| c.id == castle && !c.removed).ok_or_else(|| format!("{castle} was deleted meanwhile"))?;
        match piece {
            Some(p) => drop(c.pieces.insert(key, p)),
            None => drop(c.pieces.remove(&key)),
        }
        Ok(json!({ "tool": tool, "id": id }))
    })
    .await
}

/// A castle piece read back after a change, with its castle.
async fn piece_reply(app: &Shared, id: String, tool: &'static str, castle: (String, String)) -> Result<Value, String> {
    let id2 = id.clone();
    let c2 = castle.0.clone();
    let (mut v, aside) = app
        .worker
        .with(move |ex| agent::get(&ex.world, &ex.t0, &id2).map(|v| (v, aside_of(ex, &c2))).ok_or_else(read_back("changed")))
        .await?;
    if !aside.is_empty() {
        v["pieces_set_aside"] = json!(aside);
    }
    v["tool"] = json!(tool);
    v["id"] = json!(id);
    v["castle"] = json!({ "id": castle.0, "name": castle.1 });
    Ok(v)
}

/// `update_building` on a piece of a castle made by hand (its keep or a yard building): `None`
/// when `id` is not one. The edit is kept on the castle (by its `c:` id).
pub async fn update_piece(app: &Shared, id: &str, change: &agent::BuildingChange, name: Option<&str>, args: &Value) -> Result<Option<Value>, String> {
    let (id2, change, name) = (id.to_string(), change.clone(), name.map(str::to_string));
    // (Asked for in words update_building has none for: answered, not skipped.)
    let stray = if args["removed"].as_bool() == Some(true) {
        Some(format!("{id} is a piece of a castle: set_building does not take it away (remove does, a yard building only; the keep goes with set_site {{id, keep: false}})"))
    } else if args.get("footprint").is_some() {
        Some(format!("{id} is a piece of a castle: its footprint is the castle's (redraw the castle with set_site {{id}}); set_building has no footprint argument"))
    } else {
        None
    };
    let r = app
        .worker
        .with(move |ex| {
            let Some(p) = pieces::piece_of(&ex.world, &ex.t0, &id2) else { return Ok(None) };
            if let Some(s) = stray {
                return Err(s);
            }
            let e = pieces::piece_edit(&ex.world, &p, &change, name.as_deref())?;
            Ok(Some((p.castle.clone(), p.castle_name.clone(), p.key.clone(), p.what(), e)))
        })
        .await?;
    let Some((castle, castle_name, key, what, e)) = r else { return Ok(None) };
    store_piece(app, castle.clone(), key, e, "update_building", id.to_string()).await?;
    let mut v = piece_reply(app, id.to_string(), "update_building", (castle, castle_name)).await?;
    v["piece"] = json!(what);
    Ok(Some(v))
}

/// Castle pieces among `ids` (yard buildings to take away): (id, castle, key, edit), each
/// checked; the rest are left in `ids`.
pub fn piece_removals(ex: &worldgen::pipeline::Executor, ids: &mut Vec<String>) -> Result<Vec<(String, String, String, CastlePiece)>, String> {
    let mut out = Vec::new();
    let mut rest = Vec::new();
    for id in ids.drain(..) {
        match pieces::piece_of(&ex.world, &ex.t0, &id) {
            Some(p) => out.push((id, p.castle.clone(), p.key.clone(), pieces::piece_removal(&p)?)),
            None => rest.push(id),
        }
    }
    *ids = rest;
    Ok(out)
}

/// `restore_building` on a castle piece: its edit taken off the castle. `None` when `id` is not
/// one.
pub async fn restore_piece(app: &Shared, id: &str) -> Result<Option<Value>, String> {
    let id2 = id.to_string();
    let r = app.worker.with(move |ex| Ok(pieces::piece_of(&ex.world, &ex.t0, &id2).map(|p| (p.castle.clone(), p.castle_name.clone(), p.key.clone())))).await?;
    let Some((castle, castle_name, key)) = r else { return Ok(None) };
    let (c2, k2, id3) = (castle.clone(), key.clone(), id.to_string());
    app.edit("agent", 0, move |e| {
        let c = e.created.iter_mut().find(|c| c.id == c2 && !c.removed).ok_or_else(|| format!("{c2} was deleted meanwhile"))?;
        match c.pieces.remove(&k2) {
            Some(_) => Ok(json!({ "tool": "restore_building", "id": id3 })),
            None => Err(format!("{id3} is as built already")),
        }
    })
    .await?;
    piece_reply(app, id.to_string(), "restore_building", (castle, castle_name)).await.map(Some)
}
