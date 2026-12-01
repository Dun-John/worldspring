//! `roomd`: the room server for online play. Relays a GM's play messages to the players in a room,
//! filtering what players may not see (`filter`), numbering ops into one order, and keeping each
//! room's play (snapshot + ops since) in SQLite so players can join late and rooms survive a
//! restart. It never generates anything: every browser builds the map from the world file.
//! Accounts (`auth`): GMs sign in (admin password, Discord, Google) and own rooms (`api`); players
//! join a room by its invite and keep a seat. Users keep their worlds here (`worlds`), rooms play one
//! of them, and pictures are stored by content hash (`assets`). Protocol and endpoints: `docs/roomd.md`.

mod api;
mod assets;
pub mod auth;
pub mod db;
pub mod filter;
mod room;
mod worlds;

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use axum::Router;
use axum::extract::DefaultBodyLimit;
use axum::extract::rejection::JsonRejection;
use axum::extract::ws::rejection::WebSocketUpgradeRejection;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{ConnectInfo, Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{delete, get, post};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::json;
use sha2::{Digest, Sha256};
use tokio::sync::{mpsc, oneshot};
use tower_http::services::{ServeDir, ServeFile};

use crate::auth::Provider;
use crate::db::{Db, Seat};
use crate::room::{Cmd, Out, Registry, Who, key_matches};

/// The largest message (a big world's snapshot).
pub const MAX_MESSAGE: usize = 32 << 20;
/// Messages waiting for one connection; a connection that falls this far behind is closed.
const OUT_QUEUE: usize = 8192;
/// Rooms one address may make an hour (`--open-create`).
const CREATES_PER_HOUR: usize = 10;
/// Seats one room may hold (kicked ones count).
const MAX_SEATS: usize = 256;
/// A player's name, at most (characters).
pub const NAME_MAX: usize = 32;
/// A connection must say who it is (`join` or `auth`) this soon.
const HELLO_WITHIN: Duration = Duration::from_secs(60);

pub struct Config {
    pub data: PathBuf,
    /// `POST /api/rooms` makes rooms for anyone who asks (for development only).
    pub open_create: bool,
    /// Where browsers reach the server (`https://host`): the base of the sign-in redirects, and an
    /// origin allowed to act as a signed-in GM.
    pub public_url: Option<String>,
    /// Sign-in providers (need `public_url`).
    pub providers: Vec<Provider>,
    /// Stored as the admin password on start when none is stored yet.
    pub admin_password: Option<String>,
    /// The client's address is taken from `CF-Connecting-IP` or `X-Forwarded-For` (behind a proxy).
    pub trust_proxy: bool,
    /// A built app served at `/`.
    pub app: Option<PathBuf>,
    /// The page origins allowed to connect (empty: any).
    pub origins: Vec<String>,
    /// Connections one address may hold.
    pub max_per_ip: usize,
    /// The largest picture taken (bytes).
    pub max_picture: usize,
    /// What one user may keep in all (bytes): pictures (each distinct one once), saved worlds and their
    /// rooms' stored play.
    pub quota: u64,
    /// The most the data folder may hold (bytes; 0: no cap). Past it, nothing new is taken in, and rooms
    /// whose owner is over quota stop saving.
    pub max_data: u64,
}

impl Config {
    pub fn new(data: PathBuf) -> Config {
        Config {
            data,
            open_create: false,
            app: None,
            origins: Vec::new(),
            max_per_ip: 64,
            max_picture: 5 << 20,
            quota: 500 << 20,
            max_data: 0,
            public_url: None,
            providers: Vec::new(),
            admin_password: None,
            trust_proxy: false,
        }
    }

    /// Fills the accounts settings from the environment: `ROOMD_PUBLIC_URL`, `ROOMD_ADMIN_PASSWORD`,
    /// and the providers (`Provider::from_env`).
    pub fn with_env(mut self) -> Config {
        let var = |k: &str| std::env::var(k).ok().filter(|v| !v.trim().is_empty());
        if let Some(u) = var("ROOMD_PUBLIC_URL") {
            self.public_url = Some(u.trim().trim_end_matches('/').to_string());
        }
        self.admin_password = var("ROOMD_ADMIN_PASSWORD");
        self.providers.extend(["discord", "google"].into_iter().filter_map(Provider::from_env));
        self
    }
}

/// The limits on what the server keeps, shared with the rooms.
pub struct Store {
    /// What one user may keep (bytes; `Db::usage`).
    pub quota: i64,
    /// The data folder's cap (bytes; 0: none).
    pub max: u64,
    /// The data folder's size when last measured (bytes).
    pub size: AtomicU64,
}

impl Store {
    /// The data folder has reached its cap.
    pub fn full(&self) -> bool {
        self.max > 0 && self.size.load(Ordering::Relaxed) >= self.max
    }
}

/// What the data folder holds (bytes): the database with its journal, and the pictures.
fn data_size(dir: &std::path::Path) -> u64 {
    let len = |p: PathBuf| std::fs::metadata(p).map(|m| m.len()).unwrap_or(0);
    let mut n: u64 = ["roomd.sqlite", "roomd.sqlite-wal", "roomd.sqlite-shm"].iter().map(|f| len(dir.join(f))).sum();
    if let Ok(rd) = std::fs::read_dir(dir.join("assets")) {
        n += rd.flatten().filter_map(|e| e.metadata().ok()).map(|m| m.len()).sum::<u64>();
    }
    n
}

pub struct Server {
    cfg: Config,
    /// The quota and the data cap.
    pub store: Arc<Store>,
    db: Arc<Db>,
    rooms: Registry,
    ips: Mutex<HashMap<IpAddr, usize>>,
    created: Mutex<HashMap<IpAddr, Vec<Instant>>>,
    /// Password logins per address (recent ones).
    logins: Mutex<HashMap<IpAddr, Vec<Instant>>>,
    /// Sign-ins under way, by their `state`.
    oauth: Mutex<HashMap<String, auth::Pending>>,
    http: reqwest::Client,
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

pub(crate) fn now_secs() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64)
}

/// A room just made: its id, GM key and invite secret (only their hashes are kept).
pub struct NewRoom {
    pub id: String,
    pub key: String,
    pub invite: String,
}

/// Makes a room: its id (128 bits), GM key and invite secret (256 bits each).
pub fn create_room(db: &Db, owner: Option<i64>, name: &str) -> rusqlite::Result<NewRoom> {
    create_room_in(db, owner, name, None)
}

/// Makes a room that plays a world (its id and generator version).
pub fn create_room_in(db: &Db, owner: Option<i64>, name: &str, world: Option<(&str, i64)>) -> rusqlite::Result<NewRoom> {
    let (id, key, invite) = (random_id(16), random_id(32), random_id(32));
    db.create_room(&id, &key_hash(&key), &key_hash(&invite), owner, name, now_secs(), world)?;
    Ok(NewRoom { id, key, invite })
}

/// A name as people typed it: control characters out, trimmed, at most `max` characters.
pub fn clean_name(s: &str, max: usize) -> String {
    let s: String = s.chars().filter(|c| !c.is_control()).collect();
    s.trim().chars().take(max).collect::<String>().trim_end().to_string()
}

/// Runs a database call off the async threads; an error is logged and becomes a 500.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> rusqlite::Result<T> + Send + 'static) -> Result<T, StatusCode> {
    match tokio::task::spawn_blocking(f).await {
        Ok(Ok(v)) => Ok(v),
        Ok(Err(e)) => {
            eprintln!("roomd: database: {e}");
            Err(StatusCode::INTERNAL_SERVER_ERROR)
        }
        Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

/// A JSON request body as an object (an empty or missing body: an empty one).
fn body_json(body: Result<axum::Json<serde_json::Value>, JsonRejection>) -> Result<serde_json::Value, StatusCode> {
    match body {
        Ok(axum::Json(v)) if v.is_object() => Ok(v),
        Err(JsonRejection::MissingJsonContentType(_)) => Ok(json!({})),
        _ => Err(StatusCode::BAD_REQUEST),
    }
}

fn valid_room(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

impl Server {
    pub fn open(cfg: Config) -> rusqlite::Result<Arc<Server>> {
        let db = Arc::new(Db::open(&cfg.data)?);
        if let Some(pw) = &cfg.admin_password
            && db.setting(auth::ADMIN_PASSWORD)?.is_none()
        {
            auth::set_password(&db, pw)?;
        }
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .expect("HTTP client");
        let store = Arc::new(Store {
            quota: cfg.quota.min(i64::MAX as u64) as i64,
            max: cfg.max_data,
            size: AtomicU64::new(if cfg.max_data > 0 { data_size(&cfg.data) } else { 0 }),
        });
        Ok(Arc::new(Server {
            cfg,
            store,
            db,
            rooms: Registry::default(),
            ips: Mutex::new(HashMap::new()),
            created: Mutex::new(HashMap::new()),
            logins: Mutex::new(HashMap::new()),
            oauth: Mutex::new(HashMap::new()),
            http,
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

    /// The origin is the public URL's or a `--origin` (a browser page may act with the cookie).
    fn trusted_origin(&self, o: &str) -> bool {
        self.cfg.public_url.iter().chain(&self.cfg.origins).any(|a| a.trim_end_matches('/') == o)
    }

    /// A state-changing request from this site's own pages: an `X-Requested-With` header (which
    /// another site's page can't send without a CORS preflight, never answered), or an `Origin`
    /// that is this host's or a trusted one.
    fn same_origin(&self, headers: &HeaderMap) -> bool {
        if headers.contains_key("x-requested-with") {
            return true;
        }
        let Some(o) = headers.get("origin").and_then(|o| o.to_str().ok()) else { return false };
        let host = headers.get("host").and_then(|h| h.to_str().ok()).unwrap_or("");
        let o_host = o.split_once("://").map_or("", |(_, h)| h);
        (!host.is_empty() && o_host == host) || self.trusted_origin(o)
    }

    /// The client's address: the socket's, or behind a trusted proxy the one it names.
    fn client_ip(&self, headers: &HeaderMap, addr: SocketAddr) -> IpAddr {
        if self.cfg.trust_proxy {
            let h = |k: &str| headers.get(k).and_then(|v| v.to_str().ok());
            let named = h("cf-connecting-ip").or_else(|| h("x-forwarded-for").and_then(|v| v.rsplit(',').next()));
            if let Some(ip) = named.and_then(|v| v.trim().parse().ok()) {
                return ip;
            }
        }
        addr.ip()
    }

    /// The room's live task, if it is running.
    fn live(&self, room: &str) -> Option<mpsc::Sender<Cmd>> {
        room::lock(&self.rooms).map.get(room).filter(|tx| !tx.is_closed()).cloned()
    }

    /// A player's `join`: a new seat by the room's invite (with a name), or a returning one by its
    /// token. Ok: the seat, and its token when new. Err: why not.
    async fn seat(&self, room: &str, m: &serde_json::Value) -> Result<(Who, Option<String>), &'static str> {
        let (db, room) = (self.db.clone(), room.to_string());
        let s = |k: &str| m.get(k).and_then(serde_json::Value::as_str).map(str::to_string);
        let r = if let Some(invite) = s("invite") {
            let name = clean_name(&s("name").unwrap_or_default(), NAME_MAX);
            if name.is_empty() {
                return Err("name");
            }
            blocking(move || {
                if !db.invite_hash(&room)?.is_some_and(|h| key_matches(&h, &invite)) {
                    return Ok(Err("invite"));
                }
                if db.seats(&room)?.len() >= MAX_SEATS {
                    return Ok(Err("full"));
                }
                let (id, token) = (random_id(9), random_id(32));
                db.add_seat(&Seat {
                    id: id.clone(),
                    room,
                    name: name.clone(),
                    token_hash: key_hash(&token).to_vec(),
                    created: now_secs(),
                    kicked: false,
                })?;
                Ok(Ok((Who { id, name }, Some(token))))
            })
            .await
        } else if let (Some(player), Some(token)) = (s("player"), s("token")) {
            blocking(move || {
                Ok(match db.seat(&player)? {
                    Some(seat) if seat.room == room && key_matches(&seat.token_hash, &token) => {
                        if seat.kicked {
                            Err("kicked")
                        } else {
                            Ok((Who { id: seat.id, name: seat.name }, None))
                        }
                    }
                    _ => Err("seat"),
                })
            })
            .await
        } else {
            return Err("join");
        };
        r.unwrap_or(Err("server"))
    }

    /// Puts a connection in a room (starting the room's task if it isn't running). None: the
    /// server is stopping, or the room is too busy.
    fn join(&self, room: &str, conn: u64, tx: mpsc::Sender<Out>, owner: bool, player: Option<Who>) -> Option<mpsc::Sender<Cmd>> {
        let mut rooms = room::lock(&self.rooms);
        if rooms.closing {
            return None;
        }
        let inbox = match rooms.map.get(room) {
            Some(tx) if !tx.is_closed() => tx.clone(),
            _ => {
                let (tx, rx) = mpsc::channel(256);
                tokio::spawn(room::run(room.to_string(), self.db.clone(), self.rooms.clone(), self.dropped.clone(), self.store.clone(), rx));
                rooms.map.insert(room.to_string(), tx.clone());
                tx
            }
        };
        inbox.try_send(Cmd::Join { conn, tx, owner, player }).ok()?;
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

/// `/r/<room>`: the room's WebSocket; a plain page load (an invite link) gets the app.
async fn ws_room(
    State(s): State<Arc<Server>>,
    Path(room): Path<String>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    ws: Result<WebSocketUpgrade, WebSocketUpgradeRejection>,
) -> Response {
    let ws = match ws {
        Ok(ws) => ws,
        Err(e) => return app_page(&s).await.unwrap_or_else(|| e.into_response()),
    };
    if !s.origin_ok(&headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    if !valid_room(&room) || !s.room_exists(&room).await {
        return StatusCode::NOT_FOUND.into_response();
    }
    // The session's user owns the room, from a trusted page (else another site's page could
    // open the socket with the cookie).
    let trusted = headers.get("origin").and_then(|o| o.to_str().ok()).is_some_and(|o| s.trusted_origin(o));
    let owner = trusted && s.owns(&headers, &room).await;
    let ip = s.client_ip(&headers, addr);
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
        .on_upgrade(move |sock| connection(s, room, sock, slot, owner))
}

/// The app's `index.html` (with `--app`).
async fn app_page(s: &Server) -> Option<Response> {
    let page = tokio::fs::read_to_string(s.cfg.app.as_ref()?.join("index.html")).await.ok()?;
    Some(Html(page).into_response())
}

fn server_msg(m: serde_json::Value) -> Message {
    Message::Text(json!({ "from": "server", "peer": room::SERVER_PEER, "m": m }).to_string().into())
}

async fn connection(s: Arc<Server>, room: String, mut sock: WebSocket, _slot: IpSlot, owner: bool) {
    // The first frame says who this is: a player's `join` (answered here, then the seat enters the
    // room), or anything else (the GM's `auth`), which goes to the room as it is.
    let first = loop {
        match tokio::time::timeout(HELLO_WITHIN, sock.recv()).await {
            Ok(Some(Ok(Message::Text(t)))) => break t,
            Ok(Some(Ok(Message::Close(_)) | Err(_)) | None) | Err(_) => return,
            Ok(Some(Ok(_))) => {}
        }
    };
    let m = serde_json::from_str::<serde_json::Value>(first.as_str()).ok().and_then(|mut e| e.get_mut("m").map(serde_json::Value::take));
    let mut forward = Some(first);
    let mut player = None;
    if let Some(m) = m.filter(|m| m.get("t").and_then(serde_json::Value::as_str) == Some("join")) {
        match s.seat(&room, &m).await {
            Ok((who, token)) => {
                let mut r = json!({ "t": "joined", "player": who.id, "name": who.name });
                if let Some(t) = token {
                    r["token"] = t.into();
                }
                if sock.send(server_msg(r)).await.is_err() {
                    return;
                }
                player = Some(who);
                forward = None;
            }
            Err(reason) => {
                let _ = sock.send(server_msg(json!({ "t": "join", "ok": false, "reason": reason }))).await;
                let _ = sock.send(Message::Close(None)).await;
                return;
            }
        }
    }
    let conn = s.next_conn.fetch_add(1, Ordering::Relaxed);
    let (tx, mut out) = mpsc::channel(OUT_QUEUE);
    let Some(inbox) = s.join(&room, conn, tx, owner, player) else {
        let _ = sock.send(Message::Close(None)).await;
        return;
    };
    if let Some(text) = forward
        && inbox.send(Cmd::Frame { conn, text }).await.is_err()
    {
        return;
    }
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

/// `POST /api/rooms` without a session, with `--open-create`: a room for anyone (10 an hour per
/// address), with its GM key.
async fn open_create(s: Arc<Server>, ip: IpAddr, name: String) -> Response {
    {
        let mut created = s.created.lock().unwrap_or_else(|e| e.into_inner());
        let hour = Duration::from_secs(3600);
        created.retain(|_, v| {
            v.retain(|t| t.elapsed() < hour);
            !v.is_empty()
        });
        let v = created.entry(ip).or_default();
        if v.len() >= CREATES_PER_HOUR {
            return StatusCode::TOO_MANY_REQUESTS.into_response();
        }
        v.push(Instant::now());
    }
    let db = s.db.clone();
    match blocking(move || create_room(&db, None, &name)).await {
        Ok(r) => axum::Json(json!({ "room": r.id, "gm_key": r.key, "invite": r.invite })).into_response(),
        Err(c) => c.into_response(),
    }
}

pub fn router(s: Arc<Server>) -> Router {
    let mut r = Router::new()
        .route("/r/{room}", get(ws_room))
        .route("/api/config", get(auth::config))
        .route("/api/me", get(auth::me).delete(auth::delete_me))
        .route("/api/login", post(auth::login))
        .route("/api/logout", post(auth::logout))
        .route("/auth/{provider}/start", get(auth::start))
        .route("/auth/{provider}/callback", get(auth::callback))
        .route("/api/rooms", get(api::list).post(api::create))
        .route("/api/rooms/{id}", delete(api::delete))
        .route("/api/rooms/{id}/invite", post(api::rotate))
        .route("/api/rooms/{id}/players", get(api::players))
        .route("/api/rooms/{id}/kick", post(api::kick))
        .route("/api/rooms/{id}/link", get(api::link))
        .route("/api/worlds", get(worlds::list).post(worlds::create).layer(DefaultBodyLimit::max(db::MAX_WORLD + 4096)))
        .route(
            "/api/worlds/{id}",
            get(worlds::get).put(worlds::put).patch(worlds::rename).delete(worlds::delete).layer(DefaultBodyLimit::max(db::MAX_WORLD + 4096)),
        )
        .route("/api/worlds/{id}/table", get(worlds::get_table).put(worlds::put_table).layer(DefaultBodyLimit::max(db::MAX_WORLD + 4096)))
        .route("/api/assets/{id}", get(assets::get).put(assets::put).layer(DefaultBodyLimit::max(s.cfg.max_picture + 1)));
    if let Some(dist) = &s.cfg.app {
        r = r.fallback_service(ServeDir::new(dist).fallback(ServeFile::new(dist.join("index.html"))));
    }
    let hsts = s.cfg.public_url.as_deref().is_some_and(|u| u.starts_with("https://"));
    r.with_state(s).layer(axum::middleware::map_response(move |res: Response| async move { security_headers(res, hsts) }))
}

/// What the app's pages may load: scripts, workers and WebAssembly only from this server ('unsafe-eval':
/// PixiJS builds its shader uploads with `new Function`); pictures, extension panels, extension manifests and
/// rooms on other servers over https/wss (and a local mapd or extension over localhost); no plugins, no
/// framing by other sites.
const CSP: &str = concat!(
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; ",
    "img-src 'self' data: blob: https:; font-src 'self' data:; media-src 'self' data: blob:; worker-src 'self' blob:; ",
    "connect-src 'self' https: wss: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*; ",
    "frame-src 'self' https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
);

/// Headers every response carries (a response that sets its own CSP, as pictures do, keeps it). HSTS only when
/// the server's public address is https. Pages (index.html and the app's other HTML) are asked again on every
/// visit, so an updated app is never served from a stale cached page whose scripts are gone; the hashed scripts
/// and styles they load keep the browser's usual caching.
fn security_headers(mut res: Response, hsts: bool) -> Response {
    use axum::http::{HeaderValue, header};
    let h = res.headers_mut();
    if !h.contains_key(header::CONTENT_SECURITY_POLICY) {
        h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static(CSP));
    }
    let html = h.get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).is_some_and(|v| v.starts_with("text/html"));
    if html && !h.contains_key(header::CACHE_CONTROL) {
        h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    }
    h.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    h.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("SAMEORIGIN"));
    h.insert(header::REFERRER_POLICY, HeaderValue::from_static("same-origin"));
    h.insert("permissions-policy", HeaderValue::from_static("camera=(), microphone=(), geolocation=(), payment=(), usb=()"));
    if hsts {
        h.insert(header::STRICT_TRANSPORT_SECURITY, HeaderValue::from_static("max-age=31536000"));
    }
    res
}

/// Serves on `listener` until `stop` resolves; then every room writes what it has.
pub async fn serve(s: Arc<Server>, listener: tokio::net::TcpListener, stop: impl Future<Output = ()> + Send + 'static) -> std::io::Result<()> {
    if s.store.max > 0 {
        // (The data folder is measured every half minute; crossing the cap either way is logged.)
        let (store, dir) = (s.store.clone(), s.cfg.data.clone());
        tokio::spawn(async move {
            let mut was = store.full();
            loop {
                tokio::time::sleep(Duration::from_secs(30)).await;
                let d = dir.clone();
                if let Ok(n) = tokio::task::spawn_blocking(move || data_size(&d)).await {
                    store.size.store(n, Ordering::Relaxed);
                }
                if store.full() != was {
                    was = store.full();
                    eprintln!("roomd: data folder {} its cap ({} MB)", if was { "has reached" } else { "is back under" }, store.max >> 20);
                }
            }
        });
        if s.store.full() {
            eprintln!("roomd: data folder has reached its cap ({} MB)", s.store.max >> 20);
        }
    }
    let app = router(s.clone()).into_make_service_with_connect_info::<SocketAddr>();
    let s2 = s.clone();
    axum::serve(listener, app)
        .with_graceful_shutdown(async move {
            stop.await;
            s2.shutdown().await;
        })
        .await
}
