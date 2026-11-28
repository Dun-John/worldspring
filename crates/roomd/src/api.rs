//! The signed-in GM's rooms: list, make, delete, rotate the invite, list and kick players. Only a
//! room's owner may use them (another user's room is a 404, as is a room made by the command line).

use std::net::SocketAddr;
use std::sync::Arc;

use axum::extract::rejection::JsonRejection;
use axum::extract::{ConnectInfo, Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use serde_json::{Value, json};
use tokio::sync::oneshot;

use crate::db::{RoomRow, User};
use crate::room::{self, Cmd};
use crate::{Server, blocking, body_json, clean_name, create_room, key_hash, random_id};

/// Rooms one user may own.
const ROOMS_PER_USER: usize = 100;
/// A room's name, at most (characters).
const ROOM_NAME_MAX: usize = 64;

type Res = Result<Response, StatusCode>;

fn room_json(r: &RoomRow) -> Value {
    json!({ "id": r.id, "name": r.name, "created": r.created })
}

impl Server {
    async fn user_or_401(&self, headers: &HeaderMap) -> Result<User, StatusCode> {
        self.session_user(headers).await.ok_or(StatusCode::UNAUTHORIZED)
    }

    /// The signed-in user's room (a state-changing request also needs `same_origin`).
    async fn my_room(&self, headers: &HeaderMap, id: &str, changes: bool) -> Result<RoomRow, StatusCode> {
        if changes && !self.same_origin(headers) {
            return Err(StatusCode::FORBIDDEN);
        }
        let u = self.user_or_401(headers).await?;
        let (db, id) = (self.db.clone(), id.to_string());
        blocking(move || db.room(&id)).await?.filter(|r| r.owner == Some(u.id)).ok_or(StatusCode::NOT_FOUND)
    }
}

/// `GET /api/rooms`: `{rooms: [{id, name, created, hash?}]}` (`hash`: the world in the room's stored play).
pub async fn list(State(s): State<Arc<Server>>, headers: HeaderMap) -> Res {
    let u = s.user_or_401(&headers).await?;
    let db = s.db.clone();
    let rooms = blocking(move || {
        let rooms = db.rooms_of(u.id)?;
        Ok(rooms.into_iter().map(|r| (db.snapshot_hash(&r.id), r)).collect::<Vec<_>>())
    })
    .await?;
    let list: Vec<Value> = rooms
        .iter()
        .map(|(hash, r)| {
            let mut j = room_json(r);
            if let Some(h) = hash {
                j["hash"] = h.clone().into();
            }
            j
        })
        .collect();
    Ok(axum::Json(json!({ "rooms": list })).into_response())
}

/// `POST /api/rooms {name}`: `{room, name, invite}`. Without a session, `--open-create` makes an
/// ownerless room and returns its GM key too.
pub async fn create(State(s): State<Arc<Server>>, ConnectInfo(addr): ConnectInfo<SocketAddr>, headers: HeaderMap, body: Result<axum::Json<Value>, JsonRejection>) -> Res {
    if !s.same_origin(&headers) {
        return Err(StatusCode::FORBIDDEN);
    }
    let body = body_json(body)?;
    let name = clean_name(body.get("name").and_then(Value::as_str).unwrap_or(""), ROOM_NAME_MAX);
    let name = if name.is_empty() { "Room".to_string() } else { name };
    let Some(u) = s.session_user(&headers).await else {
        if s.cfg.open_create {
            return Ok(crate::open_create(s.clone(), s.client_ip(&headers, addr), name).await);
        }
        return Err(StatusCode::UNAUTHORIZED);
    };
    let db = s.db.clone();
    let n = name.clone();
    let made = blocking(move || {
        if db.rooms_of(u.id)?.len() >= ROOMS_PER_USER {
            return Ok(None);
        }
        create_room(&db, Some(u.id), &n).map(Some)
    })
    .await?;
    let Some(r) = made else { return Err(StatusCode::TOO_MANY_REQUESTS) };
    Ok(axum::Json(json!({ "room": r.id, "name": name, "invite": r.invite })).into_response())
}

/// `DELETE /api/rooms/<id>`: the room, its play and its seats are gone; everyone in it is closed.
pub async fn delete(State(s): State<Arc<Server>>, Path(id): Path<String>, headers: HeaderMap) -> Res {
    s.my_room(&headers, &id, true).await?;
    let live = room::lock(&s.rooms).map.remove(&id);
    if let Some(tx) = live {
        let (done, wait) = oneshot::channel();
        if tx.send(Cmd::Delete { done }).await.is_ok() {
            let _ = wait.await;
        }
    }
    let db = s.db.clone();
    blocking(move || db.delete_room(&id)).await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

/// `POST /api/rooms/<id>/invite`: a new invite secret (`{invite}`); the old one stops admitting new
/// players, while the seats it gave keep working.
pub async fn rotate(State(s): State<Arc<Server>>, Path(id): Path<String>, headers: HeaderMap) -> Res {
    s.my_room(&headers, &id, true).await?;
    let invite = random_id(32);
    let (db, h) = (s.db.clone(), key_hash(&invite));
    blocking(move || db.set_invite(&id, &h)).await?;
    Ok(axum::Json(json!({ "invite": invite })).into_response())
}

/// `GET /api/rooms/<id>/players`: `{players: [{id, name, created, kicked, online}]}`.
pub async fn players(State(s): State<Arc<Server>>, Path(id): Path<String>, headers: HeaderMap) -> Res {
    s.my_room(&headers, &id, false).await?;
    let mut online = Vec::new();
    if let Some(tx) = s.live(&id) {
        let (reply, wait) = oneshot::channel();
        if tx.send(Cmd::Online { reply }).await.is_ok() {
            online = wait.await.unwrap_or_default();
        }
    }
    let db = s.db.clone();
    let seats = blocking(move || db.seats(&id)).await?;
    let list: Vec<Value> = seats
        .iter()
        .map(|p| json!({ "id": p.id, "name": p.name, "created": p.created, "kicked": p.kicked, "online": online.contains(&p.id) }))
        .collect();
    Ok(axum::Json(json!({ "players": list })).into_response())
}

/// `POST /api/rooms/<id>/kick {player}`: closes the seat's connections and refuses it from now on.
pub async fn kick(State(s): State<Arc<Server>>, Path(id): Path<String>, headers: HeaderMap, body: Result<axum::Json<Value>, JsonRejection>) -> Res {
    s.my_room(&headers, &id, true).await?;
    let Some(player) = body_json(body)?.get("player").and_then(Value::as_str).map(str::to_string) else {
        return Err(StatusCode::BAD_REQUEST);
    };
    // (Stored first, then the live room told: a room that starts in between loads it as kicked.)
    let (db, room, p) = (s.db.clone(), id.clone(), player.clone());
    if !blocking(move || db.kick(&room, &p)).await? {
        return Err(StatusCode::NOT_FOUND);
    }
    if let Some(tx) = s.live(&id) {
        let _ = tx.send(Cmd::Kick { player }).await;
    }
    Ok(StatusCode::NO_CONTENT.into_response())
}
