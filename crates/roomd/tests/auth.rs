//! Accounts and invites, through real sockets and a mock sign-in provider: only a room's owner is its
//! GM by cookie (and only from a trusted page); players need the room's invite, a rotated invite
//! admits no one new while seats rejoin with their token; a kicked seat stays out; a sign-in that
//! comes back with the wrong `state` is refused.

use std::net::SocketAddr;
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

const PASSWORD: &str = "correct horse battery";

/// A provider that gives the code back as the access token, and the user whose id is the code.
async fn mock_provider() -> SocketAddr {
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

struct Srv {
    addr: SocketAddr,
    base: String,
    http: reqwest::Client,
    _dir: tempfile::TempDir,
    _stop: oneshot::Sender<()>,
}

async fn start() -> Srv {
    let mock = mock_provider().await;
    let dir = tempfile::tempdir().unwrap();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let base = format!("http://{addr}");
    let mut cfg = Config::new(dir.path().to_path_buf());
    cfg.public_url = Some(base.clone());
    cfg.admin_password = Some(PASSWORD.into());
    let mut p = Provider::discord("cid", "csecret");
    p.auth_url = format!("http://{mock}/authorize");
    p.token_url = format!("http://{mock}/token");
    p.user_url = format!("http://{mock}/user");
    cfg.providers.push(p);
    let server: Arc<Server> = Server::open(cfg).unwrap();
    let (stop, rx) = oneshot::channel::<()>();
    tokio::spawn(roomd::serve(server, listener, async move {
        let _ = rx.await;
    }));
    let http = reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).build().unwrap();
    Srv { addr, base, http, _dir: dir, _stop: stop }
}

/// The value a response sets for a cookie.
fn set_cookie(r: &reqwest::Response, name: &str) -> Option<String> {
    r.headers().get_all("set-cookie").iter().filter_map(|v| v.to_str().ok()).find_map(|v| {
        let (kv, _) = v.split_once(';').unwrap_or((v, ""));
        kv.strip_prefix(&format!("{name}=")).filter(|v| !v.is_empty()).map(str::to_string)
    })
}

impl Srv {
    /// Signs in with the admin password: the session token.
    async fn login(&self) -> String {
        let r = self.http.post(format!("{}/api/login", self.base)).header("x-requested-with", "x").json(&json!({ "password": PASSWORD })).send().await.unwrap();
        assert_eq!(r.status(), 200);
        set_cookie(&r, "roomd_session").unwrap()
    }

    /// Starts a sign-in with the mock provider: the `state` and the browser's oauth cookie.
    async fn oauth_start(&self) -> (String, String) {
        let r = self.http.get(format!("{}/auth/discord/start?next=/play", self.base)).send().await.unwrap();
        assert_eq!(r.status(), 302);
        let loc = reqwest::Url::parse(r.headers()["location"].to_str().unwrap()).unwrap();
        assert!(loc.query_pairs().any(|(k, v)| k == "code_challenge_method" && v == "S256"));
        let state = loc.query_pairs().find(|(k, _)| k == "state").unwrap().1.to_string();
        (state, set_cookie(&r, "roomd_oauth").unwrap())
    }

    async fn oauth_callback(&self, code: &str, state: &str, cookie: &str) -> reqwest::Response {
        let url = format!("{}/auth/discord/callback?code={code}&state={state}", self.base);
        self.http.get(url).header("cookie", format!("roomd_oauth={cookie}")).send().await.unwrap()
    }

    /// Signs in with the mock provider as the user `code`: the session token.
    async fn oauth(&self, code: &str) -> String {
        let (state, cookie) = self.oauth_start().await;
        let r = self.oauth_callback(code, &state, &cookie).await;
        assert_eq!(r.status(), 302);
        assert_eq!(r.headers()["location"], "/play");
        set_cookie(&r, "roomd_session").unwrap()
    }

    async fn api(&self, method: reqwest::Method, path: &str, session: &str, body: Option<Value>) -> reqwest::Response {
        let mut rq = self.http.request(method, format!("{}{path}", self.base)).header("cookie", format!("roomd_session={session}")).header("x-requested-with", "x");
        if let Some(b) = body {
            rq = rq.json(&b);
        }
        rq.send().await.unwrap()
    }

    /// A room the session's user owns: its id and invite.
    async fn room(&self, session: &str) -> (String, String) {
        let r: Value = self.api(reqwest::Method::POST, "/api/rooms", session, Some(json!({ "name": "Table" }))).await.json().await.unwrap();
        (r["room"].as_str().unwrap().into(), r["invite"].as_str().unwrap().into())
    }
}

struct Client {
    ws: WebSocketStream<MaybeTlsStream<TcpStream>>,
}

impl Client {
    async fn connect(addr: SocketAddr, room: &str, session: Option<&str>, origin: Option<&str>) -> Client {
        let mut rq = format!("ws://{addr}/r/{room}").into_client_request().unwrap();
        if let Some(s) = session {
            rq.headers_mut().insert("cookie", format!("roomd_session={s}").parse().unwrap());
        }
        if let Some(o) = origin {
            rq.headers_mut().insert("origin", o.parse().unwrap());
        }
        Client { ws: tokio_tungstenite::connect_async(rq).await.unwrap().0 }
    }

    async fn send(&mut self, peer: &str, m: Value) {
        let env = json!({ "from": "player", "peer": peer, "m": m });
        self.ws.send(Message::Text(env.to_string().into())).await.unwrap();
    }

    /// The next message (None: the socket closed).
    async fn next(&mut self) -> Option<Value> {
        loop {
            match tokio::time::timeout(Duration::from_secs(5), self.ws.next()).await.expect("a reply") {
                Some(Ok(Message::Text(t))) => return Some(serde_json::from_str(t.as_str()).unwrap()),
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => return None,
                Some(Ok(_)) => {}
            }
        }
    }

    /// Sends `auth` with no key: did it make this connection the GM?
    async fn gm_by_cookie(&mut self) -> bool {
        self.send("gm", json!({ "t": "auth" })).await;
        let m = self.next().await.unwrap();
        assert_eq!(m["m"]["t"], "auth");
        m["m"]["ok"] == true
    }

    /// Sends `join` and gets the answer's message.
    async fn join(&mut self, m: Value) -> Value {
        self.send("p", m).await;
        self.next().await.unwrap()["m"].clone()
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn only_the_owner_is_gm_by_cookie_and_a_wrong_state_is_refused() {
    let srv = start().await;
    let admin = srv.login().await;
    let other = srv.oauth("bob").await;
    let (room, _) = srv.room(&admin).await;
    let base = srv.base.as_str();

    assert!(Client::connect(srv.addr, &room, Some(&admin), Some(base)).await.gm_by_cookie().await);
    assert!(!Client::connect(srv.addr, &room, Some(&other), Some(base)).await.gm_by_cookie().await, "another user");
    assert!(!Client::connect(srv.addr, &room, Some(&admin), Some("http://evil.example")).await.gm_by_cookie().await, "a foreign page");
    assert!(!Client::connect(srv.addr, &room, Some(&admin), None).await.gm_by_cookie().await, "no Origin");
    assert!(!Client::connect(srv.addr, &room, None, Some(base)).await.gm_by_cookie().await, "no session");
    // The room's endpoints are the owner's alone, and need a same-site request.
    assert_eq!(srv.api(reqwest::Method::GET, &format!("/api/rooms/{room}/players"), &other, None).await.status(), 404);
    let forged = srv.http.post(format!("{base}/api/rooms/{room}/invite")).header("cookie", format!("roomd_session={admin}")).header("origin", "http://evil.example").send().await.unwrap();
    assert_eq!(forged.status(), 403);

    // A sign-in that comes back with another state, or without this browser's cookie, is refused.
    let (state, cookie) = srv.oauth_start().await;
    let r = srv.oauth_callback("mallory", &format!("{state}x"), &cookie).await;
    assert_eq!(r.status(), 400);
    assert!(set_cookie(&r, "roomd_session").is_none());
    let r = srv.oauth_callback("mallory", &state, "someone-else").await;
    assert_eq!(r.status(), 400);
    assert!(set_cookie(&r, "roomd_session").is_none());
    // (The real one still goes through, once.)
    assert_eq!(srv.oauth_callback("carol", &state, &cookie).await.status(), 302);
    assert_eq!(srv.oauth_callback("carol", &state, &cookie).await.status(), 400);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn invites_admit_players_rotation_keeps_seats_and_kicked_seats_stay_out() {
    let srv = start().await;
    let admin = srv.login().await;
    let (room, invite) = srv.room(&admin).await;
    let mut gm = Client::connect(srv.addr, &room, Some(&admin), Some(&srv.base)).await;
    assert!(gm.gm_by_cookie().await);

    // Nothing but a join counts first, and a wrong invite is turned away.
    let mut x = Client::connect(srv.addr, &room, None, None).await;
    assert_eq!(x.join(json!({ "t": "join", "invite": "guess", "name": "X" })).await, json!({ "t": "join", "ok": false, "reason": "invite" }));
    assert!(x.next().await.is_none());

    let mut a = Client::connect(srv.addr, &room, None, None).await;
    let joined = a.join(json!({ "t": "join", "invite": invite, "name": "  Ann\u{7}ie  " })).await;
    assert_eq!(joined["t"], "joined");
    assert_eq!(joined["name"], "Annie");
    let (pa, token) = (joined["player"].as_str().unwrap().to_string(), joined["token"].as_str().unwrap().to_string());
    a.send("pa", json!({ "t": "hello" })).await;
    let hello = gm.next().await.unwrap();
    assert_eq!((hello["m"]["t"].as_str(), hello["player"].as_str(), hello["name"].as_str()), (Some("hello"), Some(pa.as_str()), Some("Annie")));

    // A new invite: the old one admits no one, the new one does, and the seat comes back by token.
    let r: Value = srv.api(reqwest::Method::POST, &format!("/api/rooms/{room}/invite"), &admin, None).await.json().await.unwrap();
    let fresh = r["invite"].as_str().unwrap();
    let mut b = Client::connect(srv.addr, &room, None, None).await;
    assert_eq!(b.join(json!({ "t": "join", "invite": invite, "name": "B" })).await["reason"], "invite");
    let mut c = Client::connect(srv.addr, &room, None, None).await;
    assert_eq!(c.join(json!({ "t": "join", "invite": fresh, "name": "C" })).await["t"], "joined");
    let mut a2 = Client::connect(srv.addr, &room, None, None).await;
    let back = a2.join(json!({ "t": "join", "player": pa, "token": token })).await;
    assert_eq!(back, json!({ "t": "joined", "player": pa, "name": "Annie" }));
    let mut bad = Client::connect(srv.addr, &room, None, None).await;
    assert_eq!(bad.join(json!({ "t": "join", "player": pa, "token": "wrong" })).await["reason"], "seat");

    // Kicked: its sockets close, the GM hears it go, and its token no longer works.
    let r = srv.api(reqwest::Method::POST, &format!("/api/rooms/{room}/kick"), &admin, Some(json!({ "player": pa }))).await;
    assert_eq!(r.status(), 204);
    assert!(a.next().await.is_none());
    assert!(a2.next().await.is_none());
    let mut byes = 0;
    while let Ok(Some(e)) = tokio::time::timeout(Duration::from_millis(400), gm.next()).await {
        if e["m"]["t"] == "bye" && e["player"] == pa {
            byes += 1;
        }
    }
    assert!(byes >= 1);
    let mut again = Client::connect(srv.addr, &room, None, None).await;
    assert_eq!(again.join(json!({ "t": "join", "player": pa, "token": token })).await["reason"], "kicked");
    let list: Value = srv.api(reqwest::Method::GET, &format!("/api/rooms/{room}/players"), &admin, None).await.json().await.unwrap();
    let ann = list["players"].as_array().unwrap().iter().find(|p| p["id"] == pa).unwrap();
    assert_eq!(ann["kicked"], true);
    assert_eq!(ann["online"], false);
}
