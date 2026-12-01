//! Accounts: who a request comes from (the `roomd_session` cookie), the admin password, and
//! sign-in with Discord or Google (OAuth 2 authorization code with `state` and PKCE; Google through
//! its OpenID Connect endpoints and userinfo). Only hashes of session tokens are stored, and no
//! password but the admin's (argon2id).

use std::net::SocketAddr;
use std::sync::Arc;
use std::time::{Duration, Instant};

use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use axum::extract::rejection::JsonRejection;
use axum::extract::{ConnectInfo, Path, Query, State};
use axum::http::header::{ACCEPT, COOKIE, LOCATION, SET_COOKIE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{AppendHeaders, IntoResponse, Response};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::db::{Db, User};
use crate::{Server, blocking, body_json, clean_name, key_hash, now_secs, random_id};

pub const SESSION_COOKIE: &str = "roomd_session";
const OAUTH_COOKIE: &str = "roomd_oauth";
/// A session lasts this long since it was last used.
const SESSION_SECS: i64 = 30 * 86400;
/// The settings key of the admin password's hash.
pub const ADMIN_PASSWORD: &str = "admin_password";
/// Password logins one address may try in `LOGIN_WINDOW`.
const LOGINS: usize = 10;
const LOGIN_WINDOW: Duration = Duration::from_secs(15 * 60);
/// A sign-in must come back from the provider this soon.
const OAUTH_TTL: Duration = Duration::from_secs(10 * 60);
const OAUTH_PENDING: usize = 10_000;

/// A sign-in provider: its app's client id and secret and its endpoints.
#[derive(Clone)]
pub struct Provider {
    /// `discord` or `google` (the path in `/auth/<name>/…`).
    pub name: String,
    pub client_id: String,
    pub client_secret: String,
    pub auth_url: String,
    pub token_url: String,
    pub user_url: String,
    pub scope: String,
}

impl Provider {
    pub fn discord(client_id: &str, client_secret: &str) -> Provider {
        Provider {
            name: "discord".into(),
            client_id: client_id.into(),
            client_secret: client_secret.into(),
            auth_url: "https://discord.com/oauth2/authorize".into(),
            token_url: "https://discord.com/api/oauth2/token".into(),
            user_url: "https://discord.com/api/users/@me".into(),
            scope: "identify".into(),
        }
    }

    pub fn google(client_id: &str, client_secret: &str) -> Provider {
        Provider {
            name: "google".into(),
            client_id: client_id.into(),
            client_secret: client_secret.into(),
            auth_url: "https://accounts.google.com/o/oauth2/v2/auth".into(),
            token_url: "https://oauth2.googleapis.com/token".into(),
            user_url: "https://openidconnect.googleapis.com/v1/userinfo".into(),
            scope: "openid profile".into(),
        }
    }

    /// `ROOMD_<NAME>_CLIENT_ID` and `_CLIENT_SECRET` (both set: the provider is on); the endpoints
    /// may be replaced by `_AUTH_URL`, `_TOKEN_URL` and `_USER_URL`.
    pub fn from_env(name: &str) -> Option<Provider> {
        let up = name.to_ascii_uppercase();
        let var = |k: &str| std::env::var(format!("ROOMD_{up}_{k}")).ok().filter(|v| !v.trim().is_empty());
        let (id, secret) = (var("CLIENT_ID")?, var("CLIENT_SECRET")?);
        let mut p = match name {
            "discord" => Provider::discord(&id, &secret),
            "google" => Provider::google(&id, &secret),
            _ => return None,
        };
        for (k, field) in [("AUTH_URL", &mut p.auth_url), ("TOKEN_URL", &mut p.token_url), ("USER_URL", &mut p.user_url)] {
            if let Some(v) = var(k) {
                *field = v;
            }
        }
        Some(p)
    }

    /// The user's id at the provider and a display name, from its user endpoint's answer.
    fn user(&self, v: &Value) -> Option<(String, String)> {
        let s = |k: &str| v.get(k).and_then(Value::as_str).filter(|s| !s.is_empty());
        let (subject, name) = if self.name == "discord" {
            (s("id")?, s("global_name").or(s("username")))
        } else {
            (s("sub")?, s("name").or(s("given_name")))
        };
        let name = clean_name(name.unwrap_or(""), 64);
        Some((subject.to_string(), if name.is_empty() { format!("{} user", self.name) } else { name }))
    }
}

/// A sign-in under way: sent to the provider, not back yet.
pub struct Pending {
    provider: String,
    verifier: String,
    next: String,
    at: Instant,
}

fn hash_password(pw: &str) -> String {
    let mut salt = [0u8; 16];
    getrandom::fill(&mut salt).expect("OS randomness");
    let salt = SaltString::encode_b64(&salt).expect("salt");
    Argon2::default().hash_password(pw.as_bytes(), &salt).expect("argon2").to_string()
}

fn verify_password(hash: &str, pw: &str) -> bool {
    PasswordHash::new(hash).is_ok_and(|h| Argon2::default().verify_password(pw.as_bytes(), &h).is_ok())
}

/// Stores the admin password (its argon2id hash).
pub fn set_password(db: &Db, pw: &str) -> rusqlite::Result<()> {
    db.set_setting(ADMIN_PASSWORD, &hash_password(pw))
}

/// A cookie's value from the request.
fn cookie<'a>(headers: &'a HeaderMap, name: &str) -> Option<&'a str> {
    headers
        .get_all(COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .find_map(|kv| kv.trim().split_once('=').filter(|(k, _)| *k == name).map(|(_, v)| v))
}

/// `next` after sign-in: a path on this site only.
fn safe_next(n: &str) -> bool {
    n.starts_with('/') && !n.starts_with("//") && !n.contains('\\') && n.len() <= 512 && !n.chars().any(char::is_control)
}

fn user_json(u: &User) -> Value {
    json!({ "id": u.id, "name": u.name, "provider": u.provider })
}

impl Server {
    /// Sign-in redirects go back here (`public_url` without a trailing `/`).
    fn base(&self) -> Option<&str> {
        self.cfg.public_url.as_deref().map(|u| u.trim_end_matches('/'))
    }

    fn provider(&self, name: &str) -> Option<&Provider> {
        self.base()?;
        self.cfg.providers.iter().find(|p| p.name == name)
    }

    fn has_password(&self) -> bool {
        self.db.setting(ADMIN_PASSWORD).ok().flatten().is_some()
    }

    /// Cookies need https, except on a plain-http public URL on this machine.
    fn set_cookie(&self, name: &str, value: &str, path: &str, max_age: i64) -> HeaderValue {
        let local = self.base().is_some_and(|u| ["http://localhost", "http://127.0.0.1", "http://[::1]"].iter().any(|l| u.starts_with(l)));
        let secure = if local { "" } else { "; Secure" };
        HeaderValue::from_str(&format!("{name}={value}; Path={path}; Max-Age={max_age}; HttpOnly; SameSite=Lax{secure}")).expect("cookie")
    }

    /// The signed-in user (its session pushed on to 30 days from now, at most once a day).
    pub(crate) async fn session_user(&self, headers: &HeaderMap) -> Option<User> {
        let hash = key_hash(cookie(headers, SESSION_COOKIE)?);
        let db = self.db.clone();
        blocking(move || {
            let now = now_secs();
            let Some((user, expires)) = db.session(&hash, now)? else { return Ok(None) };
            if expires - now < SESSION_SECS - 86400 {
                db.touch_session(&hash, now + SESSION_SECS)?;
            }
            db.user(user)
        })
        .await
        .ok()
        .flatten()
    }

    /// The signed-in user owns this room.
    pub(crate) async fn owns(&self, headers: &HeaderMap, room: &str) -> bool {
        let Some(u) = self.session_user(headers).await else { return false };
        let (db, room) = (self.db.clone(), room.to_string());
        blocking(move || db.room(&room)).await.ok().flatten().is_some_and(|r| r.owner == Some(u.id))
    }

    /// A new session for the user: its cookie.
    async fn start_session(&self, user: i64) -> Result<HeaderValue, StatusCode> {
        let token = random_id(32);
        let (db, hash) = (self.db.clone(), key_hash(&token));
        blocking(move || {
            let now = now_secs();
            db.add_session(&hash, user, now + SESSION_SECS, now)
        })
        .await?;
        Ok(self.set_cookie(SESSION_COOKIE, &token, "/", SESSION_SECS))
    }
}

/// `GET /api/config`: how one signs in here.
pub async fn config(State(s): State<Arc<Server>>) -> Response {
    let s2 = s.clone();
    let password = tokio::task::spawn_blocking(move || s2.has_password()).await.unwrap_or(false);
    let providers: Vec<&str> = if s.base().is_some() { s.cfg.providers.iter().map(|p| p.name.as_str()).collect() } else { Vec::new() };
    let mut modes = Vec::new();
    if password {
        modes.push("password");
    }
    if !providers.is_empty() {
        modes.push("oauth");
    }
    axum::Json(json!({ "modes": modes, "providers": providers, "version": env!("CARGO_PKG_VERSION"), "open_create": s.cfg.open_create, "max_picture": s.cfg.max_picture })).into_response()
}

/// `GET /api/me`: `{user: {id, name, provider}, storage: {used, quota, pictures, worlds, games}}` (bytes;
/// `storage` is null if it couldn't be read) or `{user: null}`; renews the cookie.
pub async fn me(State(s): State<Arc<Server>>, headers: HeaderMap) -> Response {
    match s.session_user(&headers).await {
        Some(u) => {
            let c = s.set_cookie(SESSION_COOKIE, cookie(&headers, SESSION_COOKIE).unwrap_or(""), "/", SESSION_SECS);
            let (db, id) = (s.db.clone(), u.id);
            let storage = match blocking(move || db.usage_parts(id)).await {
                Ok((pictures, worlds, games)) => {
                    json!({ "used": pictures + worlds + games, "quota": s.store.quota, "pictures": pictures, "worlds": worlds, "games": games })
                }
                Err(_) => Value::Null,
            };
            ([(SET_COOKIE, c)], axum::Json(json!({ "user": user_json(&u), "storage": storage }))).into_response()
        }
        None => axum::Json(json!({ "user": null })).into_response(),
    }
}

/// `POST /api/login {password}`: signs in as the admin.
pub async fn login(State(s): State<Arc<Server>>, ConnectInfo(addr): ConnectInfo<SocketAddr>, headers: HeaderMap, body: Result<axum::Json<Value>, JsonRejection>) -> Response {
    if !s.same_origin(&headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let ip = s.client_ip(&headers, addr);
    {
        let mut logins = s.logins.lock().unwrap_or_else(|e| e.into_inner());
        logins.retain(|_, v| {
            v.retain(|t| t.elapsed() < LOGIN_WINDOW);
            !v.is_empty()
        });
        let v = logins.entry(ip).or_default();
        if v.len() >= LOGINS {
            return StatusCode::TOO_MANY_REQUESTS.into_response();
        }
        v.push(Instant::now());
    }
    let body = match body_json(body) {
        Ok(b) => b,
        Err(c) => return c.into_response(),
    };
    let Some(pw) = body.get("password").and_then(Value::as_str).map(str::to_string) else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    let db = s.db.clone();
    let user = blocking(move || {
        let Some(hash) = db.setting(ADMIN_PASSWORD)? else { return Ok(None) };
        if !verify_password(&hash, &pw) {
            return Ok(None);
        }
        let id = db.upsert_user("local", "admin", "Admin", now_secs())?;
        db.user(id)
    })
    .await;
    let u = match user {
        Ok(Some(u)) => u,
        Ok(None) => return (StatusCode::UNAUTHORIZED, axum::Json(json!({ "error": "wrong password" }))).into_response(),
        Err(c) => return c.into_response(),
    };
    s.logins.lock().unwrap_or_else(|e| e.into_inner()).remove(&ip);
    match s.start_session(u.id).await {
        Ok(c) => ([(SET_COOKIE, c)], axum::Json(json!({ "user": user_json(&u) }))).into_response(),
        Err(c) => c.into_response(),
    }
}

/// `POST /api/logout`: ends this session.
pub async fn logout(State(s): State<Arc<Server>>, headers: HeaderMap) -> Response {
    if !s.same_origin(&headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    if let Some(t) = cookie(&headers, SESSION_COOKIE) {
        let (db, hash) = (s.db.clone(), key_hash(t));
        if let Err(c) = blocking(move || db.delete_session(&hash)).await {
            return c.into_response();
        }
    }
    ([(SET_COOKIE, s.set_cookie(SESSION_COOKIE, "", "/", 0))], StatusCode::NO_CONTENT).into_response()
}

/// `DELETE /api/me`: deletes the signed-in account and everything it owns (rooms with their play and
/// seats, worlds, sessions, and the pictures no other account uploaded too), and signs out.
pub async fn delete_me(State(s): State<Arc<Server>>, headers: HeaderMap) -> Response {
    if !s.same_origin(&headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let Some(u) = s.session_user(&headers).await else { return StatusCode::UNAUTHORIZED.into_response() };
    let db = s.db.clone();
    let rooms = match blocking(move || db.rooms_of(u.id)).await {
        Ok(r) => r,
        Err(c) => return c.into_response(),
    };
    for r in &rooms {
        s.close_room(&r.id).await;
    }
    let db = s.db.clone();
    let orphans = match blocking(move || db.delete_user(u.id)).await {
        Ok(o) => o,
        Err(c) => return c.into_response(),
    };
    for a in orphans {
        let _ = tokio::fs::remove_file(s.asset_path(&a)).await;
    }
    ([(SET_COOKIE, s.set_cookie(SESSION_COOKIE, "", "/", 0))], StatusCode::NO_CONTENT).into_response()
}

/// `GET /auth/<provider>/start?next=/path`: off to the provider.
pub async fn start(State(s): State<Arc<Server>>, Path(provider): Path<String>, Query(q): Query<std::collections::HashMap<String, String>>) -> Response {
    let (Some(p), Some(base)) = (s.provider(&provider), s.base()) else { return StatusCode::NOT_FOUND.into_response() };
    let next = q.get("next").filter(|n| safe_next(n)).cloned().unwrap_or_else(|| "/".into());
    let (state, verifier) = (random_id(16), random_id(32));
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    {
        let mut pending = s.oauth.lock().unwrap_or_else(|e| e.into_inner());
        pending.retain(|_, v| v.at.elapsed() < OAUTH_TTL);
        if pending.len() >= OAUTH_PENDING {
            return StatusCode::SERVICE_UNAVAILABLE.into_response();
        }
        pending.insert(state.clone(), Pending { provider: p.name.clone(), verifier, next, at: Instant::now() });
    }
    let redirect = format!("{base}/auth/{}/callback", p.name);
    let params = [
        ("response_type", "code"),
        ("client_id", &p.client_id),
        ("redirect_uri", &redirect),
        ("scope", &p.scope),
        ("state", &state),
        ("code_challenge", &challenge),
        ("code_challenge_method", "S256"),
    ];
    let Ok(url) = reqwest::Url::parse_with_params(&p.auth_url, &params) else { return StatusCode::INTERNAL_SERVER_ERROR.into_response() };
    let Ok(loc) = HeaderValue::from_str(url.as_str()) else { return StatusCode::INTERNAL_SERVER_ERROR.into_response() };
    (StatusCode::FOUND, [(LOCATION, loc), (SET_COOKIE, s.set_cookie(OAUTH_COOKIE, &state, "/auth", OAUTH_TTL.as_secs() as i64))]).into_response()
}

/// `GET /auth/<provider>/callback?code&state`: the provider sent the browser back. The `state`
/// must be one this server started, for this provider, in this browser (its cookie).
pub async fn callback(State(s): State<Arc<Server>>, Path(provider): Path<String>, Query(q): Query<std::collections::HashMap<String, String>>, headers: HeaderMap) -> Response {
    let (Some(p), Some(base)) = (s.provider(&provider).cloned(), s.base().map(str::to_string)) else { return StatusCode::NOT_FOUND.into_response() };
    let refuse = |why: &str| (StatusCode::BAD_REQUEST, format!("Sign-in refused: {why}.")).into_response();
    let Some(state) = q.get("state") else { return refuse("no state") };
    if cookie(&headers, OAUTH_COOKIE) != Some(state.as_str()) {
        return refuse("not started in this browser");
    }
    let pending = s.oauth.lock().unwrap_or_else(|e| e.into_inner()).remove(state);
    let Some(pending) = pending.filter(|v| v.provider == p.name && v.at.elapsed() < OAUTH_TTL) else { return refuse("unknown or expired state") };
    if q.contains_key("error") {
        return refuse("cancelled at the provider");
    }
    let Some(code) = q.get("code") else { return refuse("no code") };
    let redirect = format!("{base}/auth/{}/callback", p.name);
    let (subject, name) = match fetch_user(&s.http, &p, code, &pending.verifier, &redirect).await {
        Ok(u) => u,
        Err(e) => {
            eprintln!("roomd: sign-in with {}: {e}", p.name);
            return (StatusCode::BAD_GATEWAY, "Sign-in failed at the provider.").into_response();
        }
    };
    let (db, pname) = (s.db.clone(), p.name.clone());
    let user = match blocking(move || db.upsert_user(&pname, &subject, &name, now_secs())).await {
        Ok(u) => u,
        Err(c) => return c.into_response(),
    };
    let session = match s.start_session(user).await {
        Ok(c) => c,
        Err(c) => return c.into_response(),
    };
    let Ok(loc) = HeaderValue::from_str(&pending.next) else { return StatusCode::BAD_REQUEST.into_response() };
    (StatusCode::FOUND, AppendHeaders([(LOCATION, loc), (SET_COOKIE, session), (SET_COOKIE, s.set_cookie(OAUTH_COOKIE, "", "/auth", 0))])).into_response()
}

/// The code for an access token (with the PKCE verifier), then the user it belongs to.
async fn fetch_user(http: &reqwest::Client, p: &Provider, code: &str, verifier: &str, redirect: &str) -> Result<(String, String), String> {
    let form = [
        ("grant_type", "authorization_code"),
        ("code", code),
        ("redirect_uri", redirect),
        ("client_id", &p.client_id),
        ("client_secret", &p.client_secret),
        ("code_verifier", verifier),
    ];
    let e = |e: reqwest::Error| e.to_string();
    let tok: Value = http.post(&p.token_url).header(ACCEPT, "application/json").form(&form).send().await.map_err(e)?.error_for_status().map_err(e)?.json().await.map_err(e)?;
    let access = tok.get("access_token").and_then(Value::as_str).ok_or("no access token")?;
    let u: Value = http.get(&p.user_url).header(ACCEPT, "application/json").bearer_auth(access).send().await.map_err(e)?.error_for_status().map_err(e)?.json().await.map_err(e)?;
    p.user(&u).ok_or_else(|| "no user id".to_string())
}
