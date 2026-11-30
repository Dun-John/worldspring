//! Pictures (custom sprites, portraits, token pictures) stored by content: the id is the hex of the
//! first 16 bytes of the bytes' SHA-256 (as the app's `world/assets.ts` makes them), so one picture
//! is stored once (`<data>/assets/<id>`) whoever uploads it. Each upload counts once against its
//! uploader's quota. A picture is served to whoever uploaded it, and to the GM (by `X-Room`) and
//! seated players (by `X-Seat`) of a room whose world or tokens refer to it (`filter::refers_to`);
//! to anyone else it doesn't exist.

use std::sync::Arc;

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, header};
use axum::response::{IntoResponse, Response};
use serde_json::json;
use sha2::{Digest, Sha256};

use crate::db::AddAsset;
use crate::room::{Cmd, key_matches};
use crate::{Server, blocking, filter, now_secs, random_id};

type Res = Result<Response, StatusCode>;

fn valid_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// The id of these bytes: the first 16 bytes of their SHA-256, lowercase hex.
pub fn asset_id(bytes: &[u8]) -> String {
    Sha256::digest(bytes)[..16].iter().map(|b| format!("{b:02x}")).collect()
}

/// The media type of a picture by its first bytes (PNG, JPEG, WebP, GIF); None: not one of them.
fn sniff(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if b.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("image/jpeg")
    } else if b.len() >= 12 && &b[..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        Some("image/webp")
    } else if b.starts_with(b"GIF87a") || b.starts_with(b"GIF89a") {
        Some("image/gif")
    } else {
        None
    }
}

fn error(code: StatusCode, why: &str) -> Response {
    (code, axum::Json(json!({ "error": why }))).into_response()
}

impl Server {
    pub(crate) fn asset_path(&self, id: &str) -> std::path::PathBuf {
        self.cfg.data.join("assets").join(id)
    }

    /// Whether a room's world or tokens refer to the picture: asked of the live room, else read
    /// from its stored play.
    async fn room_refers(&self, room: &str, asset: &str, player: bool) -> bool {
        if let Some(tx) = self.live(room) {
            let (reply, wait) = tokio::sync::oneshot::channel();
            if tx.send(Cmd::Refers { asset: asset.to_string(), player, reply }).await.is_ok()
                && let Ok(r) = wait.await
            {
                return r;
            }
        }
        let (db, room, asset) = (self.db.clone(), room.to_string(), asset.to_string());
        blocking(move || {
            let l = db.load(&room)?;
            let Some(snap) = l.snapshot else { return Ok(false) };
            let parse = |s: &str| serde_json::from_str::<serde_json::Value>(s).unwrap_or_default();
            let mut tokens = filter::tokens_of(&parse(&snap.state));
            for (_, op) in &l.ops {
                filter::track_tokens(&parse(op), &mut tokens);
            }
            Ok(filter::refers_to(&parse(&snap.world), &tokens, &asset, player))
        })
        .await
        .unwrap_or(false)
    }

    /// May this request see the picture: its uploader (by session), the GM of the room `X-Room`
    /// names, or the seated player `X-Seat: <room>.<player>.<token>` names, when the room refers to it.
    async fn may_see(&self, headers: &HeaderMap, id: &str) -> bool {
        let h = |k: &str| headers.get(k).and_then(|v| v.to_str().ok()).map(str::to_string);
        let user = self.session_user(headers).await;
        if let Some(u) = &user {
            let (db, aid, uid) = (self.db.clone(), id.to_string(), u.id);
            if blocking(move || db.asset_owned(&aid, uid)).await.unwrap_or(false) {
                return true;
            }
            if let Some(room) = h("x-room")
                && self.owns(headers, &room).await
                && self.room_refers(&room, id, false).await
            {
                return true;
            }
        }
        let Some(seat) = h("x-seat") else { return false };
        let mut parts = seat.splitn(3, '.');
        let (Some(room), Some(player), Some(token)) = (parts.next(), parts.next(), parts.next()) else { return false };
        let (db, p) = (self.db.clone(), player.to_string());
        let seated = blocking(move || db.seat(&p)).await.ok().flatten().is_some_and(|s| s.room == room && !s.kicked && key_matches(&s.token_hash, token));
        seated && self.room_refers(room, id, true).await
    }
}

/// `PUT /api/assets/<id>` (signed in; the body is the picture): `{id, size, used, quota}` (bytes).
/// 400 when the id isn't the bytes' (or isn't a SHA-256 id), 415 when they aren't a PNG, JPEG,
/// WebP or GIF, 413 `{error: "size"}` over the size limit or `{error: "quota", used, quota}`.
pub async fn put(State(s): State<Arc<Server>>, Path(id): Path<String>, headers: HeaderMap, body: Bytes) -> Res {
    if !s.same_origin(&headers) {
        return Err(StatusCode::FORBIDDEN);
    }
    let u = s.session_user(&headers).await.ok_or(StatusCode::UNAUTHORIZED)?;
    if !valid_id(&id) {
        return Ok(error(StatusCode::BAD_REQUEST, "id"));
    }
    if body.len() > s.cfg.max_picture {
        return Ok(error(StatusCode::PAYLOAD_TOO_LARGE, "size"));
    }
    if asset_id(&body) != id {
        return Ok(error(StatusCode::BAD_REQUEST, "hash"));
    }
    let Some(mime) = sniff(&body) else { return Ok(error(StatusCode::UNSUPPORTED_MEDIA_TYPE, "type")) };
    if s.store.full() {
        return Ok(error(StatusCode::INSUFFICIENT_STORAGE, "full"));
    }
    let (db, path, quota) = (s.db.clone(), s.asset_path(&id), s.store.quota);
    let (uid, size, aid) = (u.id, body.len() as i64, id.clone());
    let r = blocking(move || {
        let used = db.usage(uid)?;
        if !db.asset_owned(&aid, uid)? && used + size > quota {
            return Ok(Err(used));
        }
        // (Written whole under another name, then moved into place: a reader never sees part of one.)
        if !path.exists() {
            let tmp = path.with_extension(format!("part-{}", random_id(6)));
            let write = std::fs::create_dir_all(path.parent().unwrap()).and_then(|_| std::fs::write(&tmp, &body)).and_then(|_| std::fs::rename(&tmp, &path));
            if let Err(e) = write {
                let _ = std::fs::remove_file(&tmp);
                return Err(rusqlite::Error::ToSqlConversionFailure(Box::new(e)));
            }
        }
        Ok(match db.add_asset(&aid, uid, size, mime, quota, now_secs())? {
            AddAsset::Done => Ok(db.usage(uid)?),
            AddAsset::Quota(used) => Err(used),
        })
    })
    .await?;
    match r {
        Ok(used) => Ok(axum::Json(json!({ "id": id, "size": size, "used": used, "quota": quota })).into_response()),
        Err(used) => Ok((StatusCode::PAYLOAD_TOO_LARGE, axum::Json(json!({ "error": "quota", "used": used, "quota": quota }))).into_response()),
    }
}

/// `GET`/`HEAD /api/assets/<id>`: the picture, to those who may see it (`may_see`); else 404.
pub async fn get(State(s): State<Arc<Server>>, Path(id): Path<String>, method: Method, headers: HeaderMap) -> Res {
    if !valid_id(&id) || !s.may_see(&headers, &id).await {
        return Err(StatusCode::NOT_FOUND);
    }
    let (db, aid) = (s.db.clone(), id.clone());
    let (size, mime) = blocking(move || db.asset(&aid)).await?.ok_or(StatusCode::NOT_FOUND)?;
    let body = if method == Method::HEAD {
        Bytes::new()
    } else {
        Bytes::from(tokio::fs::read(s.asset_path(&id)).await.map_err(|_| StatusCode::NOT_FOUND)?)
    };
    let mut r = body.into_response();
    let h = r.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_str(&mime).map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?);
    h.insert(header::CONTENT_LENGTH, HeaderValue::from(size));
    h.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("sandbox"));
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("private, max-age=31536000, immutable"));
    Ok(r)
}
