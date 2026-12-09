//! What players may see: the one place that decides it. Everything a player receives from the GM
//! passes through here first. Messages are the app's JSON (`play/channel.ts` `Msg`, `play/state.ts`
//! `Op`); byte arrays inside (`{ "$u8": base64 }`, or run-length coded `{ "$r8": base64 }`) are left
//! as they are.

use std::collections::HashSet;

use serde_json::{Map, Value, json};

/// The world's edits only the GM sees (as the app's `forPlayers` drops them).
pub const GM_EDITS: [&str; 3] = ["notes", "npcs", "plots"];

/// JavaScript truthiness of a JSON value (the app tests `if (t.hidden)`).
pub fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_none_or(|f| f != 0.0 && !f.is_nan()),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

/// Whether a token is for the GM's eyes only.
pub fn token_hidden(token: &Value) -> bool {
    token.get("hidden").is_some_and(truthy)
}

/// A world file without the GM's notes, NPCs and plots.
pub fn world_for_players(world: &Value) -> Value {
    let mut w = world.clone();
    if let Some(edits) = w.get_mut("edits").and_then(Value::as_object_mut) {
        for k in GM_EDITS {
            edits.remove(k);
        }
    }
    w
}

/// The tokens players hold: those of the play state that are not hidden.
pub fn shown_tokens(state: &Value) -> HashSet<String> {
    let Some(tokens) = state.get("tokens").and_then(Value::as_object) else {
        return HashSet::new();
    };
    tokens.iter().filter(|(_, t)| !token_hidden(t)).map(|(id, _)| id.clone()).collect()
}

/// Every token of the play state, by id.
pub fn tokens_of(state: &Value) -> Map<String, Value> {
    state.get("tokens").and_then(Value::as_object).cloned().unwrap_or_default()
}

/// Keeps `tokens` as the play state's would be after `op`.
pub fn track_tokens(op: &Value, tokens: &mut Map<String, Value>) {
    match op.get("t").and_then(Value::as_str) {
        Some("token") => {
            if let Some(t) = op.get("token")
                && let Some(id) = t.get("id").and_then(Value::as_str)
            {
                tokens.insert(id.to_string(), t.clone());
            }
        }
        Some("untoken") => {
            if let Some(id) = op.get("id").and_then(Value::as_str) {
                tokens.remove(id);
            }
        }
        Some("reset") => tokens.clear(),
        Some("meta") => {
            if let Some(id) = op.get("token").and_then(Value::as_str)
                && let Some(ext) = op.get("ext").and_then(Value::as_str)
                && let Some(t) = tokens.get_mut(id).and_then(Value::as_object_mut)
            {
                let value = op.get("value").cloned().unwrap_or(Value::Null);
                if value.is_null() {
                    if let Some(m) = t.get_mut("meta").and_then(Value::as_object_mut) {
                        m.remove(ext);
                    }
                } else {
                    let m = t.entry("meta").or_insert_with(|| Value::Object(Map::new()));
                    if !m.is_object() {
                        *m = Value::Object(Map::new());
                    }
                    m[ext] = value;
                }
            }
        }
        _ => {}
    }
}

/// A play state without its hidden tokens.
pub fn state_for_players(state: &Value) -> Value {
    let mut s = state.clone();
    if let Some(tokens) = s.get_mut("tokens").and_then(Value::as_object_mut) {
        tokens.retain(|_, t| !token_hidden(t));
        // (A token's `npc` names the GM's notebook entry.)
        for t in tokens.values_mut() {
            if let Some(o) = t.as_object_mut() {
                o.remove("npc");
            }
        }
    }
    s
}

/// A GM `snapshot` message as players get it.
pub fn snapshot_for_players(m: &Value) -> Value {
    let mut out = Map::new();
    if let Some(o) = m.as_object() {
        for (k, v) in o {
            let v = match k.as_str() {
                "world" => world_for_players(v),
                "state" => state_for_players(v),
                _ => v.clone(),
            };
            out.insert(k.clone(), v);
        }
    }
    Value::Object(out)
}

/// A GM `edits` message as players get it.
pub fn edits_for_players(m: &Value) -> Value {
    let mut out = m.clone();
    if let Some(w) = m.get("world") {
        out["world"] = world_for_players(w);
    }
    out
}

/// A play op as players get it, given the tokens they hold (`shown`, kept up to date): a token
/// hidden now leaves them (`untoken`), one shown again arrives as a plain token, and a hidden one's
/// moves and removal don't reach them at all. None: nothing for players.
pub fn op_for_players(op: &Value, shown: &mut HashSet<String>) -> Option<Value> {
    match op.get("t").and_then(Value::as_str)? {
        "token" => {
            let token = op.get("token")?;
            let id = token.get("id").and_then(Value::as_str)?;
            if token_hidden(token) {
                shown.remove(id).then(|| json!({ "t": "untoken", "id": id }))
            } else {
                shown.insert(id.to_string());
                let mut op = op.clone();
                if let Some(o) = op.get_mut("token").and_then(Value::as_object_mut) {
                    o.remove("npc");
                }
                Some(op)
            }
        }
        "untoken" => {
            let id = op.get("id").and_then(Value::as_str)?;
            shown.remove(id).then(|| op.clone())
        }
        "reset" => {
            shown.clear();
            Some(op.clone())
        }
        // (A token's `meta` travels with the token; a `meta` op for it only while players hold it. Shapes
        // are all sent to players, so their `meta` is too, as the room's.)
        "meta" => match op.get("token").and_then(Value::as_str) {
            Some(id) => shown.contains(id).then(|| op.clone()),
            None => Some(op.clone()),
        },
        _ => Some(op.clone()),
    }
}

/// A message from a player, rebuilt from the fields its kind has (anything else in it is dropped).
/// None: players may not send it (`snapshot`, `edits`, ...).
pub fn from_player(m: &Value) -> Option<Value> {
    let t = m.get("t").and_then(Value::as_str)?;
    let keep: &[&str] = match t {
        "hello" | "alive" | "bye" => &[],
        "ping" => &["loc", "x", "y"],
        "ruler" => &["ruler"],
        "ext" => &["ext", "data"],
        "picture?" => &["id"],
        _ => return None,
    };
    let mut out = Map::new();
    out.insert("t".into(), Value::String(t.into()));
    for k in keep {
        if let Some(v) = m.get(*k) {
            out.insert((*k).into(), v.clone());
        }
    }
    Some(Value::Object(out))
}

/// Whether a room's world or tokens refer to the picture `id`: as the app's `assetIds` (NPC
/// portraits, uploaded sprites, objects placed as `s:<id>`), and token pictures (`image`, as
/// `img-a-<id>` or the id itself). For a player only what players receive counts (no NPCs, no
/// hidden tokens).
pub fn refers_to(world: &Value, tokens: &Map<String, Value>, id: &str, player: bool) -> bool {
    let edits = world.get("edits");
    let sprite = edits.and_then(|e| e.get("sprites")).and_then(Value::as_object).is_some_and(|s| s.contains_key(id));
    let placed = || {
        let kind = format!("s:{id}");
        edits.and_then(|e| e.get("objects")).and_then(Value::as_object).is_some_and(|o| o.values().any(|o| o.get("kind").and_then(Value::as_str) == Some(kind.as_str())))
    };
    let portrait = || {
        !player && edits.and_then(|e| e.get("npcs")).and_then(Value::as_object).is_some_and(|n| n.values().any(|n| n.get("portrait").and_then(Value::as_str) == Some(id)))
    };
    let token = || {
        let img = format!("img-a-{id}");
        tokens.values().any(|t| (!player || !token_hidden(t)) && t.get("image").and_then(Value::as_str).is_some_and(|i| i == img || i == id))
    };
    sprite || placed() || portrait() || token()
}

/// Longest JSON an extension's `meta` value or `ext` data may be.
pub const EXT_MAX: usize = 16384;

/// A player's `meta` op as it goes on, rebuilt from `t`, `ext`, `value`, `token` (the value's size capped).
/// None: not a token's meta, or too big.
pub fn player_meta(op: &Value) -> Option<Value> {
    let ext = op.get("ext").and_then(Value::as_str)?;
    let token = op.get("token").and_then(Value::as_str)?;
    let value = op.get("value").cloned().unwrap_or(Value::Null);
    (value.to_string().len() <= EXT_MAX).then(|| json!({ "t": "meta", "ext": ext, "value": value, "token": token }))
}
