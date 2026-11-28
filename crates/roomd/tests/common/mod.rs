//! The test server and clients the account tests share: a server on a temporary data folder with the
//! admin password and a mock Discord, signed-in requests, and WebSocket clients.
#![allow(dead_code)]

use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use axum::Router;
use axum::extract::Form;
use axum::http::HeaderMap;
use axum::routing::{get, post};
use futures_util::{SinkExt, StreamExt};
use roomd::auth::Provider;
use roomd::{Config, Server};
use serde_json::{Value, json};
use tokio::net::TcpStream;
use tokio::sync::oneshot;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream};

pub const PASSWORD: &str = "correct horse battery";

/// A provider that gives the code back as the access token, and the user whose id is the code.
pub async fn mock_provider() -> SocketAddr {
    async fn token(Form(f): Form<std::collections::HashMap<String, String>>) -> axum::Json<Value> {
        assert!(f.get("code_verifier").is_some_and(|v| v.len() >= 43), "PKCE verifier sent");
        axum::Json(json!({ "access_token": format!("at-{}", f["code"]), "token_type": "Bearer" }))
    }
    async fn user(h: HeaderMap) -> axum::Json<Value> {
        let code = h["authorization"].to_str().unwrap().trim_start_matches("Bearer at-").to_string();
        axum::Json(json!({ "id": code, "username": format!("user {code}") }))
    }
    let app = Router::new().route("/token", post(token)).route("/user", get(user));
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = l.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(l, app).await.unwrap() });
    addr
}

pub struct Srv {
    pub addr: SocketAddr,
    pub base: String,
    pub http: reqwest::Client,
    stop: oneshot::Sender<()>,
    done: tokio::task::JoinHandle<std::io::Result<()>>,
}

pub async fn start() -> (Srv, tempfile::TempDir) {
    let dir = tempfile::tempdir().unwrap();
    (start_in(dir.path(), |_| {}).await, dir)
}

/// A server on the data folder `dir`, its config changed by `f`.
pub async fn start_in(dir: &Path, f: impl FnOnce(&mut Config)) -> Srv {
    let mock = mock_provider().await;
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let base = format!("http://{addr}");
    let mut cfg = Config::new(PathBuf::from(dir));
    cfg.public_url = Some(base.clone());
    cfg.admin_password = Some(PASSWORD.into());
    let mut p = Provider::discord("cid", "csecret");
    p.auth_url = format!("http://{mock}/authorize");
    p.token_url = format!("http://{mock}/token");
    p.user_url = format!("http://{mock}/user");
    cfg.providers.push(p);
    f(&mut cfg);
    let server: Arc<Server> = Server::open(cfg).unwrap();
    let (stop, rx) = oneshot::channel::<()>();
    let done = tokio::spawn(roomd::serve(server, listener, async move {
        let _ = rx.await;
    }));
    let http = reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).build().unwrap();
    Srv { addr, base, http, stop, done }
}

/// The value a response sets for a cookie.
pub fn set_cookie(r: &reqwest::Response, name: &str) -> Option<String> {
    r.headers().get_all("set-cookie").iter().filter_map(|v| v.to_str().ok()).find_map(|v| {
        let (kv, _) = v.split_once(';').unwrap_or((v, ""));
        kv.strip_prefix(&format!("{name}=")).filter(|v| !v.is_empty()).map(str::to_string)
    })
}

impl Srv {
    /// Stops the server (every room writes what it holds) and waits for it.
    pub async fn stop(self) {
        let _ = self.stop.send(());
        tokio::time::timeout(Duration::from_secs(10), self.done).await.expect("the server stops").unwrap().unwrap();
    }

    /// Signs in with the admin password: the session token.
    pub async fn login(&self) -> String {
        let r = self.http.post(format!("{}/api/login", self.base)).header("x-requested-with", "x").json(&json!({ "password": PASSWORD })).send().await.unwrap();
        assert_eq!(r.status(), 200);
        set_cookie(&r, "roomd_session").unwrap()
    }

    /// Starts a sign-in with the mock provider: the `state` and the browser's oauth cookie.
    pub async fn oauth_start(&self) -> (String, String) {
        let r = self.http.get(format!("{}/auth/discord/start?next=/play", self.base)).send().await.unwrap();
        assert_eq!(r.status(), 302);
        let loc = reqwest::Url::parse(r.headers()["location"].to_str().unwrap()).unwrap();
        assert!(loc.query_pairs().any(|(k, v)| k == "code_challenge_method" && v == "S256"));
        let state = loc.query_pairs().find(|(k, _)| k == "state").unwrap().1.to_string();
        (state, set_cookie(&r, "roomd_oauth").unwrap())
    }

    pub async fn oauth_callback(&self, code: &str, state: &str, cookie: &str) -> reqwest::Response {
        let url = format!("{}/auth/discord/callback?code={code}&state={state}", self.base);
        self.http.get(url).header("cookie", format!("roomd_oauth={cookie}")).send().await.unwrap()
    }

    /// Signs in with the mock provider as the user `code`: the session token.
    pub async fn oauth(&self, code: &str) -> String {
        let (state, cookie) = self.oauth_start().await;
        let r = self.oauth_callback(code, &state, &cookie).await;
        assert_eq!(r.status(), 302);
        assert_eq!(r.headers()["location"], "/play");
        set_cookie(&r, "roomd_session").unwrap()
    }

    pub async fn api(&self, method: reqwest::Method, path: &str, session: &str, body: Option<Value>) -> reqwest::Response {
        let mut rq = self.http.request(method, format!("{}{path}", self.base)).header("cookie", format!("roomd_session={session}")).header("x-requested-with", "x");
        if let Some(b) = body {
            rq = rq.json(&b);
        }
        rq.send().await.unwrap()
    }

    /// A room the session's user owns: its id and invite.
    pub async fn room(&self, session: &str) -> (String, String) {
        let r: Value = self.api(reqwest::Method::POST, "/api/rooms", session, Some(json!({ "name": "Table" }))).await.json().await.unwrap();
        (r["room"].as_str().unwrap().into(), r["invite"].as_str().unwrap().into())
    }
}

pub struct Client {
    pub ws: WebSocketStream<MaybeTlsStream<TcpStream>>,
}

impl Client {
    pub async fn connect(addr: SocketAddr, room: &str, session: Option<&str>, origin: Option<&str>) -> Client {
        let mut rq = format!("ws://{addr}/r/{room}").into_client_request().unwrap();
        if let Some(s) = session {
            rq.headers_mut().insert("cookie", format!("roomd_session={s}").parse().unwrap());
        }
        if let Some(o) = origin {
            rq.headers_mut().insert("origin", o.parse().unwrap());
        }
        Client { ws: tokio_tungstenite::connect_async(rq).await.unwrap().0 }
    }

    pub async fn send(&mut self, peer: &str, m: Value) {
        let env = json!({ "from": "player", "peer": peer, "m": m });
        self.ws.send(Message::Text(env.to_string().into())).await.unwrap();
    }

    /// The next message (None: the socket closed).
    pub async fn next(&mut self) -> Option<Value> {
        loop {
            match tokio::time::timeout(Duration::from_secs(5), self.ws.next()).await.expect("a reply") {
                Some(Ok(Message::Text(t))) => return Some(serde_json::from_str(t.as_str()).unwrap()),
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => return None,
                Some(Ok(_)) => {}
            }
        }
    }

    /// Sends `auth` with no key: did it make this connection the GM?
    pub async fn gm_by_cookie(&mut self) -> bool {
        self.send("gm", json!({ "t": "auth" })).await;
        let m = self.next().await.unwrap();
        assert_eq!(m["m"]["t"], "auth");
        m["m"]["ok"] == true
    }

    /// Sends `join` and gets the answer's message.
    pub async fn join(&mut self, m: Value) -> Value {
        self.send("p", m).await;
        self.next().await.unwrap()["m"].clone()
    }
}
