//! MCP tools for the ward editor (`Edits.towns`): a town's plan (its patches and their corners)
//! read, and changed: corners moved, patches given another ward, lot size, merge or roll, a
//! temple's close, a park's garden, a district, squares where streets meet, walls up or down
//! (`worldgen::town::wards`).

use serde_json::{Value, json};
use worldgen::agent;
use worldgen::town::wards;
use worldgen::world::{LOT_SIZES, PARK_KINDS, SQUARE_KINDS, TOWN_WARDS};

use crate::Shared;
use crate::tools::args::town_index;
use crate::tools::{schema, text};

pub fn list() -> Vec<Value> {
    let pt = json!({ "type": "array", "items": { "type": "number" }, "minItems": 2, "maxItems": 2 });
    let tower_ref = json!({ "oneOf": [{ "type": "integer", "minimum": 0 }, { "type": "string" }] });
    let corners = json!({ "type": "array", "items": { "type": "integer", "minimum": 0 } });
    let walls = json!({ "type": "object", "properties": {
        "built": { "oneOf": [{ "type": "boolean" }, { "type": "string", "enum": ["auto"] }] },
        "gates_add": corners.clone(),
        "gates_remove": corners,
        "towers_add": { "type": "array", "items": { "oneOf": [{ "type": "integer", "minimum": 0 }, { "type": "array", "items": { "type": "number" }, "minItems": 3, "maxItems": 3 }] } },
        "towers_remove": { "type": "array", "items": tower_ref },
    } });
    let ids = json!({ "type": "array", "items": { "type": "string" } });
    let town = json!({ "type": "string", "description": "The town or city (its id; villages have no wards)" });
    vec![
        json!({
            "name": "get_town_plan",
            "title": "A town's wards",
            "description": "A town's or city's plan as the ward editor sees it: patches (number, middle, corners, ward, lots, district, neighbours, merge, reroll, close, park; what was set by hand or refused), corners (number, place, pinned, gate, wall, junction where a square can open, square), districts, max_move_ft and the walls. within: only patches whose middle is in a rectangle. See MCP.md > Towns.",
            "inputSchema": schema(json!({ "id": town, "within": { "type": "array", "items": { "type": "number" }, "minItems": 4, "maxItems": 4, "description": "[x0_ft, y0_ft, x1_ft, y1_ft]" } }), &["id"]),
        }),
        json!({
            "name": "edit_town",
            "title": "Lay out a town anew",
            "description": "Change a town's or city's layout as the ward editor does; give any of: moves (corners to or by a place), equalize (patch numbers), relax (corners round a point), patches (ward, lots, merge_with, reroll, close, park, district; \"auto\" puts a field back), squares (where streets meet), walls, reset, members. Corners go only as far as keeps every patch convex. dry_run reports only. See MCP.md > Towns.",
            "inputSchema": schema(json!({
                "id": town,
                "moves": { "type": "array", "items": { "type": "object", "properties": { "corner": { "type": "integer", "minimum": 0 }, "to": pt, "by": pt, "as_generated": { "type": "boolean" } }, "required": ["corner"] } },
                "equalize": { "type": "array", "items": { "type": "integer", "minimum": 0 } },
                "relax": { "type": "object", "properties": { "at": crate::tools::args::point_schema("The middle: an id, {x_ft, y_ft} or [x_ft, y_ft]"), "radius_ft": { "type": "number", "minimum": 1, "maximum": 5000 }, "amount": { "type": "number", "minimum": 0, "maximum": 1, "default": 0.5 } }, "required": ["at", "radius_ft"] },
                "patches": { "type": "array", "items": { "type": "object", "properties": {
                    "patch": { "type": "integer", "minimum": 0 },
                    "ward": { "type": "string", "enum": ([TOWN_WARDS.as_slice(), &["auto"]].concat()), "description": "empty: open ground (for buildings of your own)" },
                    "lots": { "type": "string", "enum": ([LOT_SIZES.as_slice(), &["auto"]].concat()) },
                    "merge_with": { "oneOf": [{ "type": "integer", "minimum": 0 }, { "type": "string", "enum": ["none"] }], "description": "A neighbouring patch whose district it joins, with no street between; or \"none\"" },
                    "reroll": { "type": "boolean" },
                    "close": { "oneOf": [{ "type": "boolean" }, { "type": "string", "enum": ["auto"] }], "description": "A temple's patch: true keeps a close round the temple, false builds it up, \"auto\" as generated" },
                    "park": { "type": "string", "enum": ([PARK_KINDS.as_slice(), &["auto"]].concat()), "description": "A park's patch (ward park): its layout; \"auto\" as generated" },
                    "district": { "type": "string", "description": "A district's id (d:<layout>:<n>), a name (that district, else a new one) or \"auto\"" },
                    "as_generated": { "type": "boolean" },
                }, "required": ["patch"] } },
                "squares": { "type": "array", "items": { "type": "object", "properties": {
                    "corner": { "type": "integer", "minimum": 0, "description": "A corner where three streets or more meet (junction in get (view town_plan))" },
                    "kind": { "type": "string", "enum": ([SQUARE_KINDS.as_slice(), &["none", "auto"]].concat()), "description": "The square opened there; none for no square, auto as generated" },
                }, "required": ["corner", "kind"] } },
                "walls": { "oneOf": [{ "type": "boolean" }, { "type": "string", "enum": ["auto"] }, walls], "description": "true, false or \"auto\" (as generated), or {built, gates_add, gates_remove (corners), towers_add ([corner, next corner, f 0.05-0.95] or a corner), towers_remove (corner or t:<layout>:<n>)}" },
                "reset": { "type": "string", "enum": ["all", "corners", "patches", "squares", "walls"] },
                "members": { "type": "object", "properties": { "add": ids.clone(), "remove": ids }, "description": "By hand: c:<n> drawn things (add joins, remove leaves); b:<layout>:<id> outskirt buildings (remove pushes out into a new place, add takes back)" },
                "planning": { "oneOf": [{ "type": "number", "minimum": 0, "maximum": 1 }, { "type": "string", "enum": ["auto"] }], "description": "How planned its streets are, given alone: 0-0.3 grown, 0.3-0.7 a planned quarter beside a grown core, 0.7-1 planned throughout (a regular grid); \"auto\" as rolled. Lays the town out anew: the changes made inside it are set aside" },
                "pattern": { "type": "string", "enum": ["auto", "grid", "rings", "radial", "linear", "castrum", "culdesac"], "description": "The street pattern of its planned part (see planning): a regular grid, concentric rings, streets radiating from the centre, one long street with cross streets, castrum (a square walled town on two streets crossing in the middle, a gate at each end of both) or culdesac (few streets go through, the rest lanes that end among the houses), those two whatever the planning; \"auto\" as picked from its land and culture. Alone or with planning; lays the town out anew like planning does, setting aside the changes made inside it. Not for villages, nor towns laid out by hand" },
                "signature": { "type": "string", "enum": (["auto", "none"].iter().chain(worldgen::lod::signature::NAMES.iter()).collect::<Vec<_>>()), "description": "What it is known for, given alone: canals, terraces up its hillside, a fort on its bridge, twin towns across a river, an old wall inside it, a citadel on a crag, a processional way to a great temple, a ruined quarter, a foreign quarter, or a great tree; none for nothing, \"auto\" for its own. Refused where its land does not allow it, naming those it does. Lays the town out anew: the changes made inside it are set aside" },
                "roofs": { "type": "array", "description": "The roof most of a district's homes and shops have, given alone: landmarks keep theirs and nothing moves", "items": { "type": "object", "properties": {
                    "district": { "type": "string", "description": "A district's id (d:<layout>:<n>)" },
                    "material": { "type": "string", "enum": (worldgen::town::roof::MATERIALS.iter().chain(["auto"].iter()).collect::<Vec<_>>()), "description": "auto: as its people and wealth have it" },
                }, "required": ["district", "material"] } },
                "dry_run": { "type": "boolean", "default": false },
            }), &["id"]),
        }),
    ]
}

pub async fn call(app: &Shared, name: &str, a: &Value) -> Option<Result<Vec<Value>, String>> {
    Some(match name {
        "get_town_plan" => plan(app, a).await.map(text),
        "edit_town" => edit(app, a).await.map(text),
        _ => return None,
    })
}

/// (161, 189) `edit_town` with `planning` and/or `pattern` (given alone, or together): through
/// `Edits.planning` (`town::planning`) and `Edits.patterns` (`town::pattern`), the town laid
/// out anew and the edits in it set aside.
async fn planning(app: &Shared, a: &Value, id: String, p: Option<&Value>, pat: Option<&Value>, dry: bool) -> Result<Value, String> {
    if a.as_object().is_some_and(|m| m.keys().any(|k| !["id", "dry_run", "world", "planning", "pattern"].contains(&k.as_str()))) {
        return Err("planning, pattern: give them alone (with id and dry_run): they lay the town out anew, setting aside the changes made inside it".into());
    }
    let to: Option<Option<u8>> = match p {
        None => None,
        Some(Value::String(s)) if s == "auto" => Some(None),
        Some(Value::Number(n)) => Some(Some(n.as_f64().filter(|v| (0.0..=1.0).contains(v)).map(|v| (v * 100.0).round() as u8).ok_or_else(|| format!("planning: 0 to 1, got {n}"))?)),
        Some(p) => return Err(format!("planning: a number 0 to 1 or \"auto\", got {p}")),
    };
    use worldgen::town::pattern::{Pattern, NAMES};
    let pattern: Option<Option<Pattern>> = match pat {
        None => None,
        Some(Value::String(s)) if s == "auto" => Some(None),
        Some(Value::String(s)) if Pattern::parse(s).is_some() => Some(Pattern::parse(s)),
        Some(p) => return Err(format!("pattern: one of auto, {}; got {p}", NAMES.join(", "))),
    };
    // Applies what was asked to `e`: `(planning change, pattern change)` as JSON.
    let apply = move |e: &mut worldgen::world::Edits, li: usize, rolled: f64| -> (Value, Value) {
        let pl = to.map_or(Value::Null, |t| worldgen::town::planning::change_own(e, li, rolled, t).to_json());
        let pa = pattern.map_or(Value::Null, |t| worldgen::town::pattern::change_own(e, li, t).to_json());
        (pl, pa)
    };
    let same = |pl: &Value, pa: &Value| [pl, pa].iter().filter(|v| !v.is_null()).all(|v| v["unchanged"] == json!(true));
    let put = |v: &mut Value, pl: Value, pa: Value| {
        if !pl.is_null() {
            v["planning"] = pl;
        }
        if !pa.is_null() {
            v["pattern"] = pa;
        }
    };
    let town = id.clone();
    let (li, rolled) = app
        .worker
        .with(move |ex| {
            let li = town_index(ex, &town)?;
            if li >= ex.t0.settlements.len() || ex.t0.settlements[li].tier < worldgen::t0::settle::Tier::Town || worldgen::town::hand::is_hand(&ex.world, li) {
                return Err(format!("{town}: planning and pattern are for the world's own towns and cities laid out as generated (not a village, nor one added or laid out by hand)"));
            }
            let s = worldgen::town::culture::settlement(&ex.world, &ex.t0, li).ok_or("not a settlement")?;
            Ok((li, worldgen::town::planning::rolled(&s)))
        })
        .await?;
    if dry {
        let mut e = app.worker.with(|ex| Ok(ex.world.file.edits.clone())).await?;
        let (pl, pa) = apply(&mut e, li, rolled);
        let mut v = json!({});
        put(&mut v, pl, pa);
        v["tool"] = json!("edit_town");
        v["id"] = json!(id);
        v["layout"] = json!(li);
        v["dry_run"] = json!(true);
        return Ok(v);
    }
    let both = app.edit("agent", 0, move |e| { let (a, b) = apply(e, li, rolled); Ok(json!([a, b])) }).await?;
    let (pl, pa) = (both[0].clone(), both[1].clone());
    let unchanged = same(&pl, &pa);
    let mut out = json!({ "tool": "edit_town", "id": id, "layout": li });
    put(&mut out, pl, pa);
    out["note"] = json!(if unchanged {
        "It was laid out so already: nothing changed"
    } else {
        "Laid out anew at once: its streets and buildings follow the planning; roads and neighbours stay; its name, notes, NPCs and plot points stay on it; the changes made inside it are set aside (set_aside_by counts them by field)"
    });
    Ok(out)
}

/// The layout index of the town `id` names.
async fn plan(app: &Shared, a: &Value) -> Result<Value, String> {
    let id = a["id"].as_str().ok_or("missing 'id'")?.to_string();
    let within: Option<Vec<f64>> = a["within"].as_array().map(|r| r.iter().filter_map(Value::as_f64).collect());
    let mut v = app.worker.with(move |ex| wards::plan_json(&ex.world, &ex.t0, town_index(ex, &id)?)).await?;
    if let Some(r) = within {
        let [x0, y0, x1, y1] = r[..] else { return Err("within: [x0_ft, y0_ft, x1_ft, y1_ft]".into()) };
        let inside = |p: &Value| p["at"][0].as_f64().is_some_and(|x| x >= x0 && x <= x1) && p["at"][1].as_f64().is_some_and(|y| y >= y0 && y <= y1);
        let patches: Vec<Value> = v["patches"].as_array().into_iter().flatten().filter(|p| inside(p)).cloned().collect();
        let used: std::collections::BTreeSet<u64> = patches.iter().flat_map(|p| p["corners"].as_array().into_iter().flatten().filter_map(Value::as_u64)).collect();
        let corners: Vec<Value> = v["corners"].as_array().into_iter().flatten().filter(|c| c["corner"].as_u64().is_some_and(|k| used.contains(&k))).cloned().collect();
        v["patches"] = json!(patches);
        v["corners"] = json!(corners);
    }
    Ok(v)
}

/// `edit_town` with `signature` (given alone): through `Edits.signatures` (`town::signature::change_own`), the town laid
/// out anew and the edits in it set aside.
async fn signature(app: &Shared, a: &Value, id: String, to: String, dry: bool) -> Result<Value, String> {
    if a.as_object().is_some_and(|m| m.keys().any(|k| !["id", "dry_run", "world", "signature"].contains(&k.as_str()))) {
        return Err("signature: give it alone (with id and dry_run): it lays the town out anew, setting aside the changes made inside it".into());
    }
    let town = id.clone();
    let (li, change, edits, now) = app
        .worker
        .with(move |ex| {
            let li = town_index(ex, &town)?;
            if li >= ex.t0.settlements.len() || ex.t0.settlements[li].tier < worldgen::t0::settle::Tier::Town || worldgen::town::hand::is_hand(&ex.world, li) {
                return Err(format!("{town}: signature is for the world's own towns and cities laid out as generated (not a village, nor one added or laid out by hand)"));
            }
            let mut e = ex.world.file.edits.clone();
            let change = worldgen::town::signature::change_own(&ex.world, &ex.t0, &mut e, li, &to)?;
            let now = worldgen::town::signature::to_json(&ex.world, &e, &ex.t0, li);
            Ok((li, change, e, now))
        })
        .await?;
    let unchanged = change["unchanged"] == json!(true);
    let mut out = json!({ "tool": "edit_town", "id": id, "layout": li, "signature": change, "known_for": now["signature"]["label"], "can": now["can"] });
    if dry {
        out["dry_run"] = json!(true);
        return Ok(out);
    }
    if !unchanged {
        app.edit("agent", 0, move |e| { *e = edits; Ok(Value::Null) }).await?;
    }
    out["note"] = json!(if unchanged {
        "It was so already: nothing changed"
    } else {
        "Laid out anew at once, its ground with it; no other town changes; its name, notes, NPCs and plot points stay on it; the changes made inside it are set aside (set_aside_by counts them by field)"
    });
    Ok(out)
}

/// `edit_town` with `roofs` (given alone): the roofs of its districts (`Edits.roofs`).
async fn roofs(app: &Shared, a: &Value, id: String, list: Vec<Value>, dry: bool) -> Result<Value, String> {
    if a.as_object().is_some_and(|m| m.keys().any(|k| !["id", "dry_run", "world", "roofs"].contains(&k.as_str()))) {
        return Err("roofs: give them alone (with id and dry_run)".into());
    }
    let town = id.clone();
    let (li, set) = app
        .worker
        .with(move |ex| {
            let li = town_index(ex, &town)?;
            let n = worldgen::town::layout(&ex.world, &ex.t0, li).quarters.len();
            let mut set: Vec<(String, String)> = Vec::new();
            for r in &list {
                let d = r["district"].as_str().ok_or("roofs: each {district, material}")?;
                let m = r["material"].as_str().ok_or("roofs: each {district, material}")?;
                if d.strip_prefix(&format!("d:{li}:")).and_then(|q| q.parse::<usize>().ok()).is_none_or(|q| q >= n) {
                    return Err(format!("{d}: not a district of {town} (d:{li}:0 to d:{li}:{})", n.saturating_sub(1)));
                }
                if m != "auto" && worldgen::town::roof::Material::by_name(m).is_none() {
                    return Err(format!("material: one of auto, {}; got {m}", worldgen::town::roof::MATERIALS.join(", ")));
                }
                set.push((d.to_string(), m.to_string()));
            }
            Ok((li, set))
        })
        .await?;
    let mut out = json!({ "tool": "edit_town", "id": id, "layout": li, "roofs": set.iter().map(|(d, m)| json!({ "district": d, "material": m })).collect::<Vec<_>>() });
    if dry {
        out["dry_run"] = json!(true);
        return Ok(out);
    }
    app.edit("agent", 0, move |e| {
        for (d, m) in set {
            if m == "auto" { e.roofs.remove(&d) } else { e.roofs.insert(d, m) };
        }
        Ok(Value::Null)
    })
    .await?;
    out["note"] = json!("Most of its homes and shops now have that roof; landmarks keep theirs, and a building's own roof set by hand wins");
    Ok(out)
}

async fn edit(app: &Shared, a: &Value) -> Result<Value, String> {
    let id = a["id"].as_str().ok_or("missing 'id'")?.to_string();
    let dry = a["dry_run"].as_bool().unwrap_or(false);
    if let Some(to) = a.get("signature").filter(|s| !s.is_null()) {
        let to = to.as_str().ok_or("signature: a name, \"none\" or \"auto\"")?.to_string();
        return signature(app, a, id, to, dry).await;
    }
    if let Some(list) = a.get("roofs").filter(|r| !r.is_null()) {
        let list = list.as_array().ok_or("roofs: a list of {district, material}")?.clone();
        return roofs(app, a, id, list, dry).await;
    }
    let (p, pat) = (a.get("planning").filter(|p| !p.is_null()), a.get("pattern").filter(|p| !p.is_null()));
    if p.is_some() || pat.is_some() {
        return planning(app, a, id, p, pat, dry).await;
    }
    let members = a.get("members").filter(|m| !m.is_null()).cloned();
    if members.as_ref().is_some_and(|m| !m.is_object()) {
        return Err("members: an object {add?, remove?}".into());
    }
    let others = a.as_object().is_some_and(|m| m.keys().any(|k| !["id", "dry_run", "world", "members"].contains(&k.as_str())));
    // (Members alone go to any town, a hand-laid one or a place too; the ward editor's edits to a generated one's.)
    if members.is_none() || others {
        let town = id.clone();
        let hand = app.worker.with(move |ex| Ok(agent::layout_of(&ex.world, &ex.t0, &town).is_some_and(|l| worldgen::town::hand::is_hand(&ex.world, l)))).await?;
        if hand {
            return Err(format!("{id} is laid out by hand: its streets are changed with edit_streets (get (view street_plan) reads them; edit_streets op back_to_generated returns it to the ward editor)"));
        }
    }
    let mut req = a.clone();
    if let Some(m) = req.as_object_mut() {
        for k in ["id", "dry_run", "world", "members"] {
            m.remove(k);
        }
    }
    // (relax's middle is a place like any other: an id, {x_ft, y_ft} or [x_ft, y_ft].)
    if let Some(at) = req["relax"].get("at").cloned() {
        req["relax"]["at"] = json!(crate::tools::args::point(app, "relax.at", &at).await?);
    }
    let only_members = members.is_some() && req.as_object().is_some_and(|m| m.is_empty());
    let req: wards::TownRequest = serde_json::from_value(req).map_err(|e| e.to_string())?;
    let ids_of = |k: &str| -> Result<Vec<String>, String> {
        let v = &members.as_ref().map(|m| m[k].clone()).unwrap_or(Value::Null);
        match v {
            Value::Null => Ok(Vec::new()),
            Value::Array(a) => a.iter().map(|x| x.as_str().map(str::to_string).ok_or_else(|| format!("members.{k}: ids (strings)"))).collect(),
            _ => Err(format!("members.{k}: an array of ids")),
        }
    };
    let (m_add, m_remove) = (ids_of("add")?, ids_of("remove")?);
    let town = id.clone();
    let (li, edit, mut report, mchange) = app
        .worker
        .with(move |ex| {
            let li = if only_members { agent::layout_of(&ex.world, &ex.t0, &id).filter(|&l| agent::is_town(&ex.world, &ex.t0, l)).ok_or_else(|| format!("{id} is not a settlement or a place"))? } else { town_index(ex, &id)? };
            let (edit, report) = if only_members { (None, json!({})) } else { wards::change(&ex.world, &ex.t0, li, &req)? };
            let mchange = if m_add.is_empty() && m_remove.is_empty() { None } else { Some(worldgen::town::members::change(&ex.world, &ex.t0, li, &m_add, &m_remove)?) };
            Ok((li, edit, report, mchange))
        })
        .await?;
    if let Some(c) = &mchange {
        report["members"] = c.report.clone();
        report["members_refused"] = json!(c.refused.iter().map(|(id, why)| json!({ "id": id, "why": why })).collect::<Vec<_>>());
    }
    report["tool"] = json!("edit_town");
    report["id"] = json!(town);
    report["layout"] = json!(li);
    if dry {
        report["dry_run"] = json!(true);
        report["edited"] = json!(edit.is_some() || mchange.as_ref().is_some_and(|c| !c.members.is_empty() || !c.created.is_empty()));
        return Ok(report);
    }
    if only_members && mchange.as_ref().is_none_or(|c| c.members.is_empty() && c.created.is_empty()) {
        report["edited"] = json!(false);
        return Ok(report);
    }
    let key = wards::key(li);
    let reply = report.clone();
    // (R5 towns: renames and notes go with the buildings that take their place.)
    let carried: Vec<(String, String)> = report["renames_carried"].as_array().into_iter().flatten().filter_map(|c| Some((c["from"].as_str()?.to_string(), c["to"].as_str()?.to_string()))).collect();
    app.edit("agent", 0, move |e| {
        if !only_members {
            match edit {
                Some(t) => e.towns.insert(key, t),
                None => e.towns.remove(&key),
            };
        }
        if let Some(c) = mchange {
            for (k, v) in c.members {
                if v.is_empty() {
                    e.members.remove(&k);
                } else {
                    e.members.insert(k, v);
                }
            }
            e.created.extend(c.created);
        }
        for (from, to) in carried {
            if let Some(n) = e.renames.remove(&from) {
                e.renames.insert(to.clone(), n);
            }
            if let Some(n) = e.notes.remove(&from) {
                e.notes.insert(to, n);
            }
        }
        Ok(reply)
    })
    .await
}
