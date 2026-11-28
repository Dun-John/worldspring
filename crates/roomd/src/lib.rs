//! `roomd`: the room server for online play. Relays a GM's play messages to the players in a room,
//! filtering what players may not see (`filter`), numbering ops into one order, and keeping each
//! room's play (snapshot + ops since) in SQLite so players can join late and rooms survive a
//! restart. It never generates anything: every browser builds the map from the world file.
//! Protocol: `docs/roomd.md`.

pub mod db;
pub mod filter;
mod room;

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use axum::Router;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{ConnectInfo, Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::json;
use sha2::{Digest, Sha256};
use tokio::sync::{mpsc, oneshot};
use tower_http::services::{ServeDir, ServeFile};

use crate::db::Db;
use crate::room::{Cmd, Out, Registry};

/// The largest message (a big world's snapshot).
pub const MAX_MESSAGE: usize = 32 << 20;
/// Messages waiting for one connection; a connection that falls this far behind is closed.
const OUT_QUEUE: usize = 8192;
/// Rooms one address may make an hour (`--open-create`).
const CREATES_PER_HOUR: usize = 10;

pub struct Config {
    pub data: PathBuf,
    /// `POST /api/rooms` makes rooms for anyone who asks.
    pub open_create: bool,
    /// A built app served at `/`.
    pub app: Option<PathBuf>,
    /// The page origins allowed to connect (empty: any).
    pub origins: Vec<String>,
    /// Connections one address may hold.
    pub max_per_ip: usize,
}

impl Config {
    pub fn new(data: PathBuf) -> Config {
        Config {
            data,
            open_create: false,
            app: None,
            origins: Vec::new(),
            max_per_ip: 64,
        }
    }
}

pub struct Server {
    cfg: Config,
    db: Arc<Db>,
    rooms: Registry,
    ips: Mutex<HashMap<IpAddr, usize>>,
    created: Mutex<HashMap<IpAddr, Vec<Instant>>>,
    next_conn: AtomicU64,
    /// Messages dropped (a player's op or snapshot, a wrong key, malformed frames).
    pub dropped: Arc<AtomicU64>,
}

/// `n` random bytes from the OS, URL-safe base64.
pub fn random_id(n: usize) -> String {
    let mut b = vec![0u8; n];
    getrandom::fill(&mut b).expect("OS randomness");
    URL_SAFE_NO_PAD.encode(b)
}

pub fn key_hash(key: &str) -> [u8; 32] {
    Sha256::digest(key.as_bytes()).into()
}

fn now_secs() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64)
}

/// Makes a room: its id (128 bits) and GM key (256 bits); only the key's hash is kept.
pub fn create_room(db: &Db) -> rusqlite::Result<(String, String)> {
    let (id, key) = (random_id(16), random_id(32));
    db.create_room(&id, &key_hash(&key), now_secs())?;
    Ok((id, key))
}

fn valid_room(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

impl Server {
    pub fn open(cfg: Config) -> rusqlite::Result<Arc<Server>> {
        let db = Arc::new(Db::open(&cfg.data)?);
        Ok(Arc::new(Server {
            cfg,
            db,
            rooms: Registry::default(),
            ips: Mutex::new(HashMap::new()),
            created: Mutex::new(HashMap::new()),
            next_conn: AtomicU64::new(1),
            dropped: Arc::new(AtomicU64::new(0)),
        }))
    }

    pub fn db(&self) -> &Db {
        &self.db
    }

    fn origin_ok(&self, headers: &HeaderMap) -> bool {
        if self.cfg.origins.is_empty() {
            return true;
        }
        // (No Origin: not a browser page; anything else can forge it anyway.)
        let Some(o) = headers.get("origin").and_then(|o| o.to_str().ok()) else { return true };
        self.cfg.origins.iter().any(|a| a.trim_end_matches('/') == o)
    }

    /// Puts a connection in a room (starting the room's task if it isn't running). None: the
    /// server is stopping, or the room is too busy.
    fn join(&self, room: &str, conn: u64, tx: mpsc::Sender<Out>) -> Option<mpsc::Sender<Cmd>> {
        let mut rooms = room::lock(&self.rooms);
        if rooms.closing {
            return None;
        }
        let inbox = match rooms.map.get(room) {
            Some(tx) if !tx.is_closed() => tx.clone(),
            _ => {
                let (tx, rx) = mpsc::channel(256);
                tokio::spawn(room::run(room.to_string(), self.db.clone(), self.rooms.clone(), self.dropped.clone(), rx));
                rooms.map.insert(room.to_string(), tx.clone());
                tx
            }
        };
        inbox.try_send(Cmd::Join { conn, tx }).ok()?;
        Some(inbox)
    }

    /// Stops every room (each writes what it has and closes its connections); no new joins.
    pub async fn shutdown(&self) {
        let inboxes: Vec<_> = {
            let mut rooms = room::lock(&self.rooms);
            rooms.closing = true;
            rooms.map.drain().map(|(_, tx)| tx).collect()
        };
        for tx in inboxes {
            let (done, wait) = oneshot::channel();
            if tx.send(Cmd::Shutdown { done }).await.is_ok() {
                let _ = wait.await;
            }
        }
    }

    async fn room_exists(&self, room: &str) -> bool {
        if room::lock(&self.rooms).map.contains_key(room) {
            return true;
        }
        let (db, id) = (self.db.clone(), room.to_string());
        matches!(tokio::task::spawn_blocking(move || db.room_key(&id)).await, Ok(Ok(Some(_))))
    }
}

/// One connection's place in the per-address count (given back when it ends).
struct IpSlot {
    server: Arc<Server>,
    ip: IpAddr,
}

impl Drop for IpSlot {
    fn drop(&mut self) {
        let mut ips = self.server.ips.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(n) = ips.get_mut(&self.ip) {
            *n -= 1;
            if *n == 0 {
                ips.remove(&self.ip);
            }
        }
    }
}

async fn ws_room(State(s): State<Arc<Server>>, Path(room): Path<String>, ConnectInfo(addr): ConnectInfo<SocketAddr>, headers: HeaderMap, ws: WebSocketUpgrade) -> Response {
    if !s.origin_ok(&headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    if !valid_room(&room) || !s.room_exists(&room).await {
        return StatusCode::NOT_FOUND.into_response();
    }
    let ip = addr.ip();
    {
        let mut ips = s.ips.lock().unwrap_or_else(|e| e.into_inner());
        let n = ips.entry(ip).or_insert(0);
        if *n >= s.cfg.max_per_ip {
            return StatusCode::TOO_MANY_REQUESTS.into_response();
        }
        *n += 1;
    }
    let slot = IpSlot { server: s.clone(), ip };
    ws.max_message_size(MAX_MESSAGE)
        .max_frame_size(MAX_MESSAGE)
        .on_upgrade(move |sock| connection(s, room, sock, slot))
}

async fn connection(s: Arc<Server>, room: String, mut sock: WebSocket, _slot: IpSlot) {
    let conn = s.next_conn.fetch_add(1, Ordering::Relaxed);
    let (tx, mut out) = mpsc::channel(OUT_QUEUE);
    let Some(inbox) = s.join(&room, conn, tx) else {
        let _ = sock.send(Message::Close(None)).await;
        return;
    };
    loop {
        tokio::select! {
            msg = sock.recv() => match msg {
                Some(Ok(Message::Text(text))) => {
                    if inbox.send(Cmd::Frame { conn, text }).await.is_err() {
                        break;
                    }
                }
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                Some(Ok(_)) => {}
            },
            o = out.recv() => match o {
                Some(Out::Text(t)) => {
                    if sock.send(Message::Text(t)).await.is_err() {
                        break;
                    }
                }
                Some(Out::Close) | None => {
                    let _ = sock.send(Message::Close(None)).await;
                    break;
                }
            },
        }
    }
    let _ = inbox.send(Cmd::Leave { conn }).await;
}

async fn create(State(s): State<Arc<Server>>, ConnectInfo(addr): ConnectInfo<SocketAddr>, headers: HeaderMap) -> Response {
    if !s.cfg.open_create {
        return StatusCode::NOT_FOUND.into_response();
    }
    if !s.origin_ok(&headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    {
        let mut created = s.created.lock().unwrap_or_else(|e| e.into_inner());
        let hour = Duration::from_secs(3600);
        created.retain(|_, v| {
            v.retain(|t| t.elapsed() < hour);
            !v.is_empty()
        });
        let v = created.entry(addr.ip()).or_default();
        if v.len() >= CREATES_PER_HOUR {
            return StatusCode::TOO_MANY_REQUESTS.into_response();
        }
        v.push(Instant::now());
    }
    let db = s.db.clone();
    match tokio::task::spawn_blocking(move || create_room(&db)).await {
        Ok(Ok((room, key))) => axum::Json(json!({ "room": room, "gm_key": key })).into_response(),
        _ => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }
}

pub fn router(s: Arc<Server>) -> Router {
    let mut r = Router::new().route("/r/{room}", get(ws_room)).route("/api/rooms", post(create));
    if let Some(dist) = &s.cfg.app {
        r = r.fallback_service(ServeDir::new(dist).fallback(ServeFile::new(dist.join("index.html"))));
    }
    r.with_state(s)
}

/// Serves on `listener` until `stop` resolves; then every room writes what it has.
pub async fn serve(s: Arc<Server>, listener: tokio::net::TcpListener, stop: impl Future<Output = ()> + Send + 'static) -> std::io::Result<()> {
    let app = router(s.clone()).into_make_service_with_connect_info::<SocketAddr>();
    let s2 = s.clone();
    axum::serve(listener, app)
        .with_graceful_shutdown(async move {
            stop.await;
            s2.shutdown().await;
        })
        .await
}
