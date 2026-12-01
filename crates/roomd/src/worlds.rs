//! The signed-in user's worlds: world files kept on the server, each with a revision that every
//! change bumps (a room playing the world bumps it too, as the GM edits). A write over a revision
//! that is no longer the current one is refused with the current file, for the app to merge.
//! Only a world's owner sees it (another user's world is a 404).

use std::sync::Arc;

use axum::extract::rejection::JsonRejection;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use serde_json::{Value, json};
use tokio::sync::oneshot;

use crate::db::{MAX_WORLD, Put, WorldRow};
use crate::room::Cmd;
use crate::{Server, blocking, body_json, clean_name, now_secs, random_id};

/// Worlds one user may keep.
const WORLDS_PER_USER: usize = 500;
/// A world's name, at most (characters).
const WORLD_NAME_MAX: usize = 64;

type Res = Result<Response, StatusCode>;

pub fn world_json(w: &WorldRow) -> Value {
    json!({ "id": w.id, "name": w.name, "gen": w.version, "updated": w.updated, "revision": w.revision })
}

/// A world file from a request: an object with an integer `gen_version` (its text and version).
fn world_file(body: &Value) -> Result<(String, i64), StatusCode> {
    let f = body.get("file").filter(|f| f.is_object()).ok_or(StatusCode::BAD_REQUEST)?;
    let version = f.get("gen_version").and_then(Value::as_i64).filter(|g| *g >= 1).ok_or(StatusCode::BAD_REQUEST)?;
    let text = f.to_string();
    if text.len() > MAX_WORLD {
        return Err(StatusCode::PAYLOAD_TOO_LARGE);
    }
    Ok((text, version))
}

fn world_name(body: &Value) -> String {
    let n = clean_name(body.get("name").and_then(Value::as_str).unwrap_or(""), WORLD_NAME_MAX);
    if n.is_empty() { "World".to_string() } else { n }
}

/// A 413 for a world past the user's quota (one past `MAX_WORLD` is a bare 413).
fn over_quota() -> Response {
    (StatusCode::PAYLOAD_TOO_LARGE, axum::Json(json!({ "error": "quota" }))).into_response()
}

/// A room of the owner's bound to the world is being played (`Cmd::Hosting`): the room keeps the
/// world then, and its next write would put its own file over anything put meanwhile.
async fn hosted(s: &Server, world: &str, owner: i64) -> Result<bool, StatusCode> {
    let (db, w) = (s.db.clone(), world.to_string());
    for room in blocking(move || db.rooms_bound(&w, owner)).await? {
        if let Some(tx) = s.live(&room) {
            let (reply, wait) = oneshot::channel();
            if tx.send(Cmd::Hosting { reply }).await.is_ok() && wait.await.unwrap_or(false) {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

/// The signed-in user's id (a state-changing request also needs `same_origin`).
async fn user(s: &Server, headers: &HeaderMap, changes: bool) -> Result<i64, StatusCode> {
    if changes && !s.same_origin(headers) {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(s.session_user(headers).await.ok_or(StatusCode::UNAUTHORIZED)?.id)
}

/// `GET /api/worlds`: `{worlds: [{id, name, gen, updated, revision}]}`, the newest first.
pub async fn list(State(s): State<Arc<Server>>, headers: HeaderMap) -> Res {
    let u = user(&s, &headers, false).await?;
    let db = s.db.clone();
    let worlds = blocking(move || db.worlds_of(u)).await?;
    Ok(axum::Json(json!({ "worlds": worlds.iter().map(world_json).collect::<Vec<_>>() })).into_response())
}

/// `GET /api/worlds/<id>`: `{id, name, gen, updated, revision, file}`.
pub async fn get(State(s): State<Arc<Server>>, Path(id): Path<String>, headers: HeaderMap) -> Res {
    let u = user(&s, &headers, false).await?;
    let db = s.db.clone();
    let (w, file) = blocking(move || db.world(&id)).await?.filter(|(w, _)| w.owner == u).ok_or(StatusCode::NOT_FOUND)?;
    let mut j = world_json(&w);
    j["file"] = serde_json::from_str(&file).unwrap_or(Value::Null);
    Ok(axum::Json(j).into_response())
}

/// `POST /api/worlds {name, file}`: `{id, revision}`.
pub async fn create(State(s): State<Arc<Server>>, headers: HeaderMap, body: Result<axum::Json<Value>, JsonRejection>) -> Res {
    let u = user(&s, &headers, true).await?;
    let body = body_json(body)?;
    let (file, version) = world_file(&body)?;
    if s.store.full() {
        return Err(StatusCode::INSUFFICIENT_STORAGE);
    }
    let w = WorldRow { id: random_id(16), owner: u, name: world_name(&body), version, revision: 1, updated: now_secs() };
    let (db, quota) = (s.db.clone(), s.store.quota);
    let id = w.id.clone();
    let added = blocking(move || {
        if db.worlds_of(u)?.len() >= WORLDS_PER_USER {
            return Ok(Err(StatusCode::TOO_MANY_REQUESTS));
        }
        if db.usage(u)? + file.len() as i64 > quota {
            return Ok(Ok(false));
        }
        db.add_world(&w, &file).map(|()| Ok(true))
    })
    .await??;
    if !added {
        return Ok(over_quota());
    }
    Ok(axum::Json(json!({ "id": id, "revision": 1 })).into_response())
}

/// `PUT /api/worlds/<id> {file, base_revision}`: `{revision}`; 409 `{revision, file}` when
/// `base_revision` is not the current one (nothing stored: the client merges and tries again);
/// 409 `{error: "hosted"}` while a room bound to it is played (`hosted`).
pub async fn put(State(s): State<Arc<Server>>, Path(id): Path<String>, headers: HeaderMap, body: Result<axum::Json<Value>, JsonRejection>) -> Res {
    let u = user(&s, &headers, true).await?;
    let body = body_json(body)?;
    let (file, version) = world_file(&body)?;
    let base = body.get("base_revision").and_then(Value::as_i64).ok_or(StatusCode::BAD_REQUEST)?;
    if s.store.full() {
        return Err(StatusCode::INSUFFICIENT_STORAGE);
    }
    if hosted(&s, &id, u).await? {
        return Ok((StatusCode::CONFLICT, axum::Json(json!({ "error": "hosted" }))).into_response());
    }
    let (db, quota) = (s.db.clone(), s.store.quota);
    match blocking(move || db.put_world(&id, u, &file, version, base, now_secs(), quota)).await? {
        Put::Done(rev) => Ok(axum::Json(json!({ "revision": rev })).into_response()),
        Put::Stale(rev, file) => {
            let file: Value = serde_json::from_str(&file).unwrap_or(Value::Null);
            Ok((StatusCode::CONFLICT, axum::Json(json!({ "revision": rev, "file": file }))).into_response())
        }
        Put::Missing => Err(StatusCode::NOT_FOUND),
        Put::Quota => Ok(over_quota()),
    }
}

/// `GET /api/worlds/<id>/table`: `{table, revision, updated}`, the world's play state (opaque JSON);
/// `{table: null, revision: 0, updated: 0}` before any is stored.
pub async fn get_table(State(s): State<Arc<Server>>, Path(id): Path<String>, headers: HeaderMap) -> Res {
    let u = user(&s, &headers, false).await?;
    let db = s.db.clone();
    let (t, revision, updated) = blocking(move || db.world_table(&id, u)).await?.ok_or(StatusCode::NOT_FOUND)?;
    let table = t.and_then(|t| serde_json::from_str::<Value>(&t).ok()).unwrap_or(Value::Null);
    Ok(axum::Json(json!({ "table": table, "revision": revision, "updated": updated })).into_response())
}

/// `PUT /api/worlds/<id>/table {table, base_revision}`: `{revision}`; 409 `{revision, table}` when
/// `base_revision` is not the current one (0 when none is stored yet; nothing stored).
pub async fn put_table(State(s): State<Arc<Server>>, Path(id): Path<String>, headers: HeaderMap, body: Result<axum::Json<Value>, JsonRejection>) -> Res {
    let u = user(&s, &headers, true).await?;
    let body = body_json(body)?;
    let table = body.get("table").ok_or(StatusCode::BAD_REQUEST)?.to_string();
    if table.len() > MAX_WORLD {
        return Err(StatusCode::PAYLOAD_TOO_LARGE);
    }
    let base = body.get("base_revision").and_then(Value::as_i64).ok_or(StatusCode::BAD_REQUEST)?;
    if s.store.full() {
        return Err(StatusCode::INSUFFICIENT_STORAGE);
    }
    let (db, quota) = (s.db.clone(), s.store.quota);
    match blocking(move || db.put_world_table(&id, u, &table, base, now_secs(), quota)).await? {
        Put::Done(rev) => Ok(axum::Json(json!({ "revision": rev })).into_response()),
        Put::Stale(rev, table) => {
            let table: Value = serde_json::from_str(&table).unwrap_or(Value::Null);
            Ok((StatusCode::CONFLICT, axum::Json(json!({ "revision": rev, "table": table }))).into_response())
        }
        Put::Missing => Err(StatusCode::NOT_FOUND),
        Put::Quota => Ok(over_quota()),
    }
}

/// `PATCH /api/worlds/<id> {name}`: 204.
pub async fn rename(State(s): State<Arc<Server>>, Path(id): Path<String>, headers: HeaderMap, body: Result<axum::Json<Value>, JsonRejection>) -> Res {
    let u = user(&s, &headers, true).await?;
    let name = world_name(&body_json(body)?);
    let db = s.db.clone();
    if !blocking(move || db.rename_world(&id, u, &name, now_secs())).await? {
        return Err(StatusCode::NOT_FOUND);
    }
    Ok(StatusCode::NO_CONTENT.into_response())
}

/// `DELETE /api/worlds/<id>`: 204 (its table goes too); rooms that played it keep their play, bound to no world.
pub async fn delete(State(s): State<Arc<Server>>, Path(id): Path<String>, headers: HeaderMap) -> Res {
    let u = user(&s, &headers, true).await?;
    let db = s.db.clone();
    if !blocking(move || db.delete_world(&id, u)).await? {
        return Err(StatusCode::NOT_FOUND);
    }
    Ok(StatusCode::NO_CONTENT.into_response())
}
