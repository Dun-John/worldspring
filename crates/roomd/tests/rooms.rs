//! The room server's vital guarantees, through real sockets: players never receive what only the GM
//! may see; everyone gets ops in one order; a late player (or one after a restart) catches up to
//! the same state; a player can't pass off messages as the GM's.

use std::collections::BTreeMap;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use roomd::{Config, Server};
use serde_json::{Value, json};
use tokio::net::TcpStream;
use tokio::sync::oneshot;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream};

struct Srv {
    server: Arc<Server>,
    addr: SocketAddr,
    stop: oneshot::Sender<()>,
    task: tokio::task::JoinHandle<std::io::Result<()>>,
}

async fn start(dir: &std::path::Path) -> Srv {
    let server = Server::open(Config::new(dir.to_path_buf())).unwrap();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let (stop, rx) = oneshot::channel::<()>();
    let task = tokio::spawn(roomd::serve(server.clone(), listener, async move {
        let _ = rx.await;
    }));
    Srv { server, addr, stop, task }
}

async fn stop(s: Srv) {
    let _ = s.stop.send(());
    tokio::time::timeout(Duration::from_secs(10), s.task).await.expect("server stops").unwrap().unwrap();
}

struct Client {
    ws: WebSocketStream<MaybeTlsStream<TcpStream>>,
    peer: String,
}

impl Client {
    async fn connect(addr: SocketAddr, room: &str, peer: &str) -> Client {
        let (ws, _) = tokio_tungstenite::connect_async(format!("ws://{addr}/r/{room}")).await.unwrap();
        Client { ws, peer: peer.into() }
    }

    /// A player with a new seat (joined by the invite).
    async fn player(addr: SocketAddr, room: &str, peer: &str, invite: &str) -> Client {
        let mut c = Client::connect(addr, room, peer).await;
        c.send_as("player", json!({ "t": "join", "invite": invite, "name": peer })).await;
        let got = c.next().await;
        assert_eq!(got["m"]["t"], "joined", "{got}");
        c
    }

    async fn next(&mut self) -> Value {
        loop {
            match tokio::time::timeout(Duration::from_secs(5), self.ws.next()).await.expect("a reply").expect("open").unwrap() {
                Message::Text(t) => return serde_json::from_str(t.as_str()).unwrap(),
                _ => continue,
            }
        }
    }

    async fn send_as(&mut self, from: &str, m: Value) {
        let env = json!({ "from": from, "peer": self.peer, "m": m });
        self.ws.send(Message::Text(env.to_string().into())).await.unwrap();
    }

    /// Everything that arrives until the socket is quiet for a moment.
    async fn drain(&mut self) -> Vec<Value> {
        let mut out = Vec::new();
        while let Ok(Some(Ok(msg))) = tokio::time::timeout(Duration::from_millis(400), self.ws.next()).await {
            if let Message::Text(t) = msg {
                out.push(serde_json::from_str(t.as_str()).unwrap());
            }
        }
        out
    }
}

fn token(id: &str, name: &str, hidden: bool, x: i32) -> Value {
    let mut t = json!({ "id": id, "loc": "surface", "x": x, "y": 1, "name": name, "kind": "character", "size": 1, "color": 0 });
    if hidden {
        t["hidden"] = json!(true);
    }
    t
}

fn tok_op(id: &str, name: &str, hidden: bool, x: i32) -> Value {
    json!({ "t": "op", "op": { "t": "token", "token": token(id, name, hidden, x) } })
}

fn world(note: &str) -> Value {
    json!({ "gen_version": 1, "seed": 7, "params": {}, "edits": {
        "renames": { "s:1": "Brindle" },
        "notes": { "s:1": { "text": note } },
        "npcs": { "n:1": { "name": "SECRET-npc" } },
        "plots": { "p:1": { "title": "SECRET-plot" } },
    } })
}

fn snapshot() -> Value {
    let mut tokens = serde_json::Map::new();
    for t in [token("t1", "Hero", false, 1), token("t2", "Ambusher", true, 2), token("t5", "SECRET-5", true, 5)] {
        tokens.insert(t["id"].as_str().unwrap().into(), t);
    }
    json!({ "t": "snapshot", "world": world("SECRET-note"),
        "state": { "tokens": tokens, "shapes": {}, "fog": { "surface": { "0,0": { "$u8": "AAEC" } } }, "doors": {}, "locs": {},
                   "los": false, "grid": { "scale": 5, "unit": "ft", "measure": "chebyshev" }, "hexMode": "off", "hexRing": false, "hexAll": false, "hexSeen": [] },
        "scene": { "interior": null, "level": 0 }, "camera": null, "vision": null, "on": true, "places": false })
}

/// The GM's ops after the snapshot (and what the players' tokens are after them all: t1 hidden,
/// t2 shown, t3 new, t4 and t5 hidden throughout).
fn ops() -> Vec<Value> {
    vec![
        tok_op("t3", "Scout", false, 3),
        tok_op("t1", "Hero", true, 1),
        tok_op("t2", "Ambusher", false, 2),
        tok_op("t4", "SECRET-4", true, 4),
        tok_op("t5", "SECRET-5", true, 6),
        json!({ "t": "op", "op": { "t": "untoken", "id": "t4" } }),
        json!({ "t": "op", "op": { "t": "fogbits", "loc": "surface", "reveal": true, "x0": 0, "y0": 0, "w": 2, "h": 1, "bits": { "$u8": "Aw==" } } }),
        tok_op("t3", "Scout", false, 4),
    ]
}

/// What a player holds after these messages: token ids and names, the last snapshot's seq onward.
#[derive(Debug, PartialEq, Default)]
struct Seen {
    tokens: BTreeMap<String, Value>,
    seqs: Vec<u64>,
    fog_ops: usize,
}

fn replay(msgs: &[Value], into: &mut Seen) {
    for e in msgs {
        assert_ne!(e["from"], "player", "a GM message only: {e}");
        let m = &e["m"];
        match m["t"].as_str().unwrap() {
            "snapshot" => {
                into.tokens = m["state"]["tokens"].as_object().unwrap().iter().map(|(k, v)| (k.clone(), v.clone())).collect();
                into.seqs.clear();
                into.fog_ops = 0;
            }
            "op" => {
                into.seqs.push(e["seq"].as_u64().unwrap());
                let op = &m["op"];
                match op["t"].as_str().unwrap() {
                    "token" => drop(into.tokens.insert(op["token"]["id"].as_str().unwrap().into(), op["token"].clone())),
                    "untoken" => drop(into.tokens.remove(op["id"].as_str().unwrap())),
                    _ => into.fog_ops += 1,
                }
            }
            _ => {}
        }
    }
}

fn assert_clean(msgs: &[Value]) {
    for e in msgs {
        let s = e.to_string();
        assert!(!s.contains("SECRET"), "a player got something secret: {s}");
        assert!(!s.contains("\"hidden\":true"), "a player got a hidden token: {s}");
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn players_see_no_secrets_and_agree() {
    let dir = tempfile::tempdir().unwrap();
    let srv = start(dir.path()).await;
    let r = roomd::create_room(srv.server.db(), None, "").unwrap();
    let (room, key, invite) = (r.id, r.key, r.invite);

    let mut gm = Client::connect(srv.addr, &room, "gm").await;
    gm.send_as("dm", json!({ "t": "auth", "key": key })).await;
    let got = gm.drain().await;
    assert_eq!(got[0]["m"], json!({ "t": "auth", "ok": true }));

    // A player live from the start (nothing stored yet: its hello reaches the GM).
    let mut a = Client::player(srv.addr, &room, "pa", &invite).await;
    a.send_as("player", json!({ "t": "hello" })).await;
    let got = gm.drain().await;
    assert!(got.iter().any(|e| e["m"]["t"] == "hello" && e["from"] == "player" && e["peer"] == "pa"));
    let mut seen_a = Seen::default();
    let mut all_a = a.drain().await;

    gm.send_as("dm", snapshot()).await;
    let ops = ops();
    for op in &ops[..4] {
        gm.send_as("dm", op.clone()).await;
    }
    gm.send_as("dm", json!({ "t": "edits", "world": world("SECRET-note-2") })).await;
    all_a.extend(a.drain().await);

    // A second player joins mid-way, then the rest of the ops.
    let mut b = Client::player(srv.addr, &room, "pb", &invite).await;
    b.send_as("player", json!({ "t": "hello" })).await;
    let mut all_b = b.drain().await;
    for op in &ops[4..] {
        gm.send_as("dm", op.clone()).await;
    }
    all_a.extend(a.drain().await);
    all_b.extend(b.drain().await);
    assert_clean(&all_a);
    assert_clean(&all_b);
    // (The edits came through, without the notes.)
    assert!(all_a.iter().any(|e| e["m"]["t"] == "edits" && e["m"]["world"]["edits"]["renames"]["s:1"] == "Brindle"));

    replay(&all_a, &mut seen_a);
    let mut seen_b = Seen::default();
    replay(&all_b, &mut seen_b);
    let names: Vec<_> = seen_a.tokens.keys().cloned().collect();
    assert_eq!(names, ["t2", "t3"]);
    assert_eq!(seen_a.tokens["t3"]["x"], 4);
    assert_eq!(seen_a.fog_ops, 1);
    // One order: the seqs climb, and both players end the same.
    assert!(seen_a.seqs.windows(2).all(|w| w[0] < w[1]));
    assert_eq!(seen_a.seqs.len(), 5);
    assert_eq!(seen_a, seen_b);

    // After a restart, with the GM away, a new player catches up to the same.
    drop((gm, a, b));
    stop(srv).await;
    let srv = start(dir.path()).await;
    let mut c = Client::player(srv.addr, &room, "pc", &invite).await;
    c.send_as("player", json!({ "t": "hello" })).await;
    let all_c = c.drain().await;
    assert_clean(&all_c);
    let mut seen_c = Seen::default();
    replay(&all_c, &mut seen_c);
    assert_eq!(seen_c.tokens, seen_a.tokens);
    assert_eq!(seen_c.fog_ops, seen_a.fog_ops);
    // (The edits sent after the snapshot are what it holds now.)
    let snap = all_c.iter().find(|e| e["m"]["t"] == "snapshot").unwrap();
    assert_eq!(snap["m"]["world"]["edits"]["renames"]["s:1"], "Brindle");
    assert!(snap["m"]["world"]["edits"].get("notes").is_none());
    stop(srv).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn players_cannot_pass_as_the_gm() {
    let dir = tempfile::tempdir().unwrap();
    let srv = start(dir.path()).await;
    let r = roomd::create_room(srv.server.db(), None, "").unwrap();
    let (room, key, invite) = (r.id, r.key, r.invite);
    let mut gm = Client::connect(srv.addr, &room, "gm").await;
    gm.send_as("dm", json!({ "t": "auth", "key": key })).await;
    gm.send_as("dm", snapshot()).await;
    let mut a = Client::player(srv.addr, &room, "pa", &invite).await;
    let mut b = Client::player(srv.addr, &room, "pb", &invite).await;
    a.send_as("player", json!({ "t": "hello" })).await;
    b.send_as("player", json!({ "t": "hello" })).await;
    gm.drain().await;
    a.drain().await;
    b.drain().await;

    // A player's op, snapshot, edits and forged GM messages, and a wrong key.
    a.send_as("dm", tok_op("tx", "Forged", false, 9)).await;
    a.send_as("player", tok_op("ty", "Forged", false, 9)).await;
    a.send_as("dm", snapshot()).await;
    a.send_as("dm", json!({ "t": "edits", "world": world("x") })).await;
    a.send_as("dm", json!({ "t": "mode", "on": false })).await;
    // (A wrong key is told so, and its socket closed.)
    let mut w = Client::connect(srv.addr, &room, "w").await;
    w.send_as("dm", json!({ "t": "auth", "key": "not-the-key" })).await;
    a.send_as("dm", tok_op("tz", "Forged", false, 9)).await;
    // A ping still goes through, as a player's.
    a.send_as("dm", json!({ "t": "ping", "loc": "surface", "x": 1, "y": 2, "extra": "dropped" })).await;
    // (The wrong key's connection going away says goodbye; that is no forgery.)
    let not_w = |v: Vec<serde_json::Value>| v.into_iter().filter(|e| e["peer"] != "w").collect::<Vec<_>>();
    let to_gm = not_w(gm.drain().await);
    let to_b = not_w(b.drain().await);
    let to_a = w.drain().await;
    for e in to_gm.iter().chain(&to_b) {
        assert_eq!(e["from"], "player", "forwarded as a player's: {e}");
        assert_eq!(e["m"]["t"], "ping", "only the ping goes on: {e}");
        assert!(e["m"].get("extra").is_none());
    }
    assert_eq!(to_b.len(), 1);
    assert_eq!(to_gm.len(), 1);
    assert_eq!(to_a, [json!({ "from": "server", "peer": "roomd", "m": { "t": "auth", "ok": false } })]);
    assert!(srv.server.dropped.load(std::sync::atomic::Ordering::Relaxed) >= 6);
    stop(srv).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn late_joiners_get_no_trace_of_hidden_tokens_and_a_fresh_gm_gets_the_room_back() {
    let dir = tempfile::tempdir().unwrap();
    let srv = start(dir.path()).await;
    let r = roomd::create_room(srv.server.db(), None, "").unwrap();
    let (room, key, invite) = (r.id, r.key, r.invite);
    let mut gm = Client::connect(srv.addr, &room, "gm").await;
    gm.send_as("dm", json!({ "t": "auth", "key": key })).await;
    // (A room with nothing stored says nothing of it.)
    assert_eq!(gm.drain().await[0]["m"], json!({ "t": "auth", "ok": true }));
    let mut snap = snapshot();
    snap["hash"] = json!("w-hash");
    gm.send_as("dm", snap).await;
    for op in [
        tok_op("g1", "Ghost", false, 8),
        tok_op("g1", "Ghost", true, 9), // seen, then hidden
        tok_op("g2", "Flicker", false, 1),
        tok_op("g2", "Flicker", true, 2),
        tok_op("g2", "Flicker", false, 3), // seen, hidden, shown again
        tok_op("t1", "Hero", true, 1),     // in the snapshot, then hidden
    ] {
        gm.send_as("dm", op).await;
    }
    gm.drain().await;
    let mut late = Client::player(srv.addr, &room, "late", &invite).await;
    late.send_as("player", json!({ "t": "hello" })).await;
    let got = late.drain().await;
    for e in &got {
        let s = e.to_string();
        assert!(!s.contains("Ghost") && !s.contains("SECRET"), "a late joiner got a hidden token: {s}");
    }
    let mut seen = Seen::default();
    replay(&got, &mut seen);
    assert_eq!(seen.tokens.keys().cloned().collect::<Vec<_>>(), ["g2"]);
    assert_eq!(seen.tokens["g2"]["x"], 3);

    // A GM from a fresh browser authenticates: it is told the room holds state, and gets it whole.
    let mut fresh = Client::connect(srv.addr, &room, "gm2").await;
    fresh.send_as("dm", json!({ "t": "auth", "key": key })).await;
    let got = fresh.drain().await;
    assert_eq!(got[0]["m"], json!({ "t": "auth", "ok": true, "stored": true }));
    let m = &got[1]["m"];
    assert_eq!(m["t"], "stored");
    assert_eq!(m["hash"], "w-hash");
    assert!(m["state"]["tokens"]["t5"]["hidden"] == true);
    assert!(m["world"]["edits"]["notes"].is_object());
    assert_eq!(m["ops"].as_array().unwrap().len(), 6);
    assert!(late.drain().await.iter().all(|e| e["m"]["t"] == "dm"));
    stop(srv).await;
}

fn mv(id: &str, x: f64, y: f64) -> Value {
    json!({ "t": "op", "op": { "t": "token", "token": { "id": id, "x": x, "y": y } } })
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_player_moves_only_the_token_the_gm_gave_them() {
    let dir = tempfile::tempdir().unwrap();
    let srv = start(dir.path()).await;
    let r = roomd::create_room(srv.server.db(), None, "").unwrap();
    let (room, key, invite) = (r.id, r.key, r.invite);
    let mut gm = Client::connect(srv.addr, &room, "gm").await;
    gm.send_as("dm", json!({ "t": "auth", "key": key })).await;
    gm.send_as("dm", snapshot()).await;
    let mut a = Client::connect(srv.addr, &room, "pa").await;
    a.send_as("player", json!({ "t": "join", "invite": invite, "name": "Ann" })).await;
    let a_id = a.next().await["m"]["player"].as_str().unwrap().to_string();
    let mut b = Client::player(srv.addr, &room, "pb", &invite).await;
    // t1 is Ann's; t2 (hidden) too, t3 nobody's.
    let mut own = token("t1", "Hero", false, 1);
    own["owner"] = json!(a_id);
    let mut own_hidden = token("t2", "Ambusher", true, 2);
    own_hidden["owner"] = json!(a_id);
    for t in [own, own_hidden, token("t3", "Scout", false, 3)] {
        gm.send_as("dm", json!({ "t": "op", "op": { "t": "token", "token": t } })).await;
    }
    a.send_as("player", json!({ "t": "hello" })).await;
    b.send_as("player", json!({ "t": "hello" })).await;
    gm.drain().await;
    a.drain().await;
    b.drain().await;

    // Moves of her own token: the GM and Bob get them in order, Ann (who has it on screen) an ack each.
    a.send_as("player", mv("t1", 4.0, 5.0)).await;
    a.send_as("player", mv("t1", 6.0, 5.5)).await;
    let (to_gm, to_b, to_a) = (gm.drain().await, b.drain().await, a.drain().await);
    assert!(to_a.len() == 2 && to_a.iter().all(|e| e["from"] == "server" && e["m"]["t"] == "ack" && e["m"]["id"] == "t1" && e["m"]["token"].is_null()), "{to_a:?}");
    for got in [&to_gm, &to_b] {
        assert_eq!(got.len(), 2, "{got:?}");
        let seqs: Vec<u64> = got.iter().map(|e| e["seq"].as_u64().unwrap()).collect();
        assert!(seqs[0] < seqs[1]);
        let t = &got[1]["m"]["op"]["token"];
        assert_eq!((t["x"].as_f64(), t["y"].as_f64()), (Some(6.0), Some(5.5)));
        // (The rest is what the room holds.)
        assert_eq!((t["name"].as_str(), t["owner"].as_str(), t["size"].as_i64()), (Some("Hero"), Some(a_id.as_str()), Some(1)));
    }
    assert_eq!(to_gm[0]["from"], "player");
    assert_eq!(to_gm[0]["player"], a_id.as_str());

    // Refused: someone else's, hidden, unowned, unknown; far, not a number; forged fields change nothing.
    b.send_as("player", mv("t1", 7.0, 7.0)).await;
    a.send_as("player", mv("t2", 7.0, 7.0)).await;
    a.send_as("player", mv("t3", 7.0, 7.0)).await;
    a.send_as("player", mv("nope", 7.0, 7.0)).await;
    a.send_as("player", mv("t1", 600.0, 5.5)).await;
    a.send_as("player", json!({ "t": "op", "op": { "t": "token", "token": { "id": "t1", "x": "7", "y": 1 } } })).await;
    let mut forged = token("t1", "Mine now", true, 6);
    forged["owner"] = json!("someone");
    forged["size"] = json!(9);
    forged["y"] = json!(5.5);
    a.send_as("player", json!({ "t": "op", "op": { "t": "token", "token": forged } })).await;
    a.send_as("player", json!({ "t": "op", "op": { "t": "untoken", "id": "t1" } })).await;
    let (to_gm, to_b, to_a) = (gm.drain().await, b.drain().await, a.drain().await);
    // (The forged one is a move to where it stands: taken, but nothing else of it.)
    assert_eq!(to_b.iter().filter(|e| e.get("seq").is_some()).count(), 1);
    assert_eq!(to_b.iter().filter(|e| e["m"]["t"] == "ack" && e["m"]["token"]["id"] == "t1").count(), 1);
    for got in [&to_gm, &to_b] {
        for e in got.iter().filter(|e| e["m"]["t"] != "ack") {
            let t = &e["m"]["op"]["token"];
            assert_eq!(e["m"]["op"]["t"], "token", "{e}");
            assert_eq!((t["name"].as_str(), t["owner"].as_str(), t["size"].as_i64(), t["hidden"].as_bool()), (Some("Hero"), Some(a_id.as_str()), Some(1), None), "{e}");
        }
    }
    assert_eq!(to_gm.len(), 1, "{}", serde_json::to_string(&to_gm).unwrap());
    // Bob's refused move: he gets the room's token back, with no number (his own screen); Ann's refused ones too, but no hidden token.
    assert!(to_a.iter().all(|e| e["m"]["t"] == "ack" && (e["m"]["token"]["id"] == e["m"]["id"] || e["m"]["token"].is_null())), "{to_a:?}");
    assert!(!to_a.iter().chain(&to_b).any(|e| e["m"]["token"]["id"] == "t2" || e["m"]["op"]["token"]["id"] == "t2"), "hidden token leaked");

    // The room kept the moves: a late player sees the last one.
    let mut c = Client::player(srv.addr, &room, "pc", &invite).await;
    c.send_as("player", json!({ "t": "hello" })).await;
    let late = c.drain().await;
    let last = late.iter().rev().find(|e| e["m"]["op"]["token"]["id"] == "t1").expect("t1 op");
    assert_eq!(last["m"]["op"]["token"]["x"].as_f64(), Some(6.0));
    stop(srv).await;
}

/// What the room answered a `claim` or `release` (refused: its reason).
fn answer(got: &[Value], t: &str) -> Result<(), String> {
    let e = got.iter().find(|e| e["from"] == "server" && e["m"]["t"] == t).unwrap_or_else(|| panic!("no {t}: {got:?}"));
    if e["m"]["ok"] == true { Ok(()) } else { Err(e["m"]["reason"].as_str().unwrap_or("").to_string()) }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn players_claim_only_free_pcs_and_release_their_own() {
    let dir = tempfile::tempdir().unwrap();
    let srv = start(dir.path()).await;
    let r = roomd::create_room(srv.server.db(), None, "").unwrap();
    let (room, key, invite) = (r.id, r.key, r.invite);
    let mut gm = Client::connect(srv.addr, &room, "gm").await;
    gm.send_as("dm", json!({ "t": "auth", "key": key })).await;
    gm.send_as("dm", snapshot()).await;
    let mut a = Client::connect(srv.addr, &room, "pa").await;
    a.send_as("player", json!({ "t": "join", "invite": invite, "name": "Ann" })).await;
    let a_id = a.next().await["m"]["player"].as_str().unwrap().to_string();
    let mut b = Client::connect(srv.addr, &room, "pb").await;
    b.send_as("player", json!({ "t": "join", "invite": invite, "name": "Bob" })).await;
    let b_id = b.next().await["m"]["player"].as_str().unwrap().to_string();
    // p1, p2: PCs; n1: not one; h1: a hidden PC.
    let mut p1 = token("p1", "Hero", false, 1);
    p1["pc"] = json!(true);
    let mut p2 = token("p2", "Sage", false, 2);
    p2["pc"] = json!(true);
    let mut h1 = token("h1", "SECRET-pc", true, 3);
    h1["pc"] = json!(true);
    for t in [p1, p2, token("n1", "Goblin", false, 4), h1] {
        gm.send_as("dm", json!({ "t": "op", "op": { "t": "token", "token": t } })).await;
    }
    a.send_as("player", json!({ "t": "hello" })).await;
    b.send_as("player", json!({ "t": "hello" })).await;
    gm.drain().await;
    a.drain().await;
    b.drain().await;

    // Ann claims p1: everyone hears the owner change (numbered), she can move it, and claiming it again is fine.
    a.send_as("player", json!({ "t": "claim", "token": "p1" })).await;
    let (to_gm, to_a, to_b) = (gm.drain().await, a.drain().await, b.drain().await);
    assert_eq!(answer(&to_a, "claimed"), Ok(()));
    for got in [&to_gm, &to_a, &to_b] {
        let op = got.iter().find(|e| e["m"]["op"]["t"] == "token").unwrap_or_else(|| panic!("{got:?}"));
        assert!(op["seq"].is_u64());
        assert_eq!((op["m"]["op"]["token"]["id"].as_str(), op["m"]["op"]["token"]["owner"].as_str()), (Some("p1"), Some(a_id.as_str())));
    }
    assert_eq!(to_gm[0]["player"], a_id.as_str());
    a.send_as("player", json!({ "t": "claim", "token": "p1" })).await;
    assert_eq!(answer(&a.drain().await, "claimed"), Ok(()));
    a.send_as("player", mv("p1", 2.0, 2.0)).await;
    assert!(a.drain().await.iter().any(|e| e["m"]["t"] == "ack" && e["m"]["token"].is_null()));

    // Bob: refused for Ann's, a non-PC, a hidden one, an unknown one; releasing Ann's too. Nothing changes.
    gm.drain().await;
    b.drain().await;
    for (t, id, why) in [("claim", "p1", "taken"), ("claim", "n1", "notpc"), ("claim", "h1", "hidden"), ("claim", "nope", "unknown"), ("release", "p1", "notyours")] {
        b.send_as("player", json!({ "t": t, "token": id })).await;
        let got = b.drain().await;
        assert_eq!(answer(&got, if t == "claim" { "claimed" } else { "released" }), Err(why.to_string()), "{t} {id}");
        assert!(!got.iter().any(|e| e.get("seq").is_some()), "{got:?}");
    }
    assert!(gm.drain().await.is_empty());
    b.send_as("player", mv("p1", 3.0, 3.0)).await;
    assert!(b.drain().await.iter().any(|e| e["m"]["t"] == "ack" && e["m"]["token"]["id"] == "p1"), "Bob's move refused");

    // The GM gives p1 to Bob: Ann's move is refused now.
    let mut given = token("p1", "Hero", false, 2);
    given["pc"] = json!(true);
    given["owner"] = json!(b_id);
    gm.send_as("dm", json!({ "t": "op", "op": { "t": "token", "token": given } })).await;
    a.drain().await;
    a.send_as("player", mv("p1", 4.0, 4.0)).await;
    assert!(a.drain().await.iter().any(|e| e["m"]["t"] == "ack" && e["m"]["token"]["owner"] == b_id.as_str()));

    // Bob releases it, and Ann claims it back.
    b.send_as("player", json!({ "t": "release", "token": "p1" })).await;
    let got = b.drain().await;
    assert_eq!(answer(&got, "released"), Ok(()));
    assert!(got.iter().any(|e| e["m"]["op"]["token"]["id"] == "p1" && e["m"]["op"]["token"].get("owner").is_none()));
    a.drain().await;
    a.send_as("player", json!({ "t": "claim", "token": "p1" })).await;
    assert_eq!(answer(&a.drain().await, "claimed"), Ok(()));

    // A late player (or one after a restart) sees the claim.
    let mut c = Client::player(srv.addr, &room, "pc", &invite).await;
    c.send_as("player", json!({ "t": "hello" })).await;
    let late = c.drain().await;
    let last = late.iter().rev().find(|e| e["m"]["op"]["token"]["id"] == "p1").expect("p1 op");
    assert_eq!(last["m"]["op"]["token"]["owner"].as_str(), Some(a_id.as_str()));
    assert!(!late.iter().any(|e| e.to_string().contains("SECRET-pc")));
    stop(srv).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn token_ops_of_the_gm_and_a_player_end_on_the_servers_last() {
    let dir = tempfile::tempdir().unwrap();
    let srv = start(dir.path()).await;
    let r = roomd::create_room(srv.server.db(), None, "").unwrap();
    let (room, key, invite) = (r.id, r.key, r.invite);
    let mut gm = Client::connect(srv.addr, &room, "gm").await;
    gm.send_as("dm", json!({ "t": "auth", "key": key })).await;
    gm.send_as("dm", snapshot()).await;
    let mut a = Client::connect(srv.addr, &room, "pa").await;
    a.send_as("player", json!({ "t": "join", "invite": invite, "name": "Ann" })).await;
    let a_id = a.next().await["m"]["player"].as_str().unwrap().to_string();
    let mut b = Client::player(srv.addr, &room, "pb", &invite).await;
    let mut own = token("t1", "Hero", false, 1);
    own["owner"] = json!(a_id);
    gm.send_as("dm", json!({ "t": "op", "op": { "t": "token", "token": own } })).await;
    a.send_as("player", json!({ "t": "hello" })).await;
    b.send_as("player", json!({ "t": "hello" })).await;
    gm.drain().await;
    a.drain().await;
    b.drain().await;

    // Interleaved: Ann, the GM, Ann, the GM (the room orders them as they arrive).
    for i in 0..4 {
        if i % 2 == 0 {
            a.send_as("player", mv("t1", 10.0 + i as f64, 5.0)).await;
        } else {
            let mut t = token("t1", "Hero", false, 20 + i);
            t["owner"] = json!(a_id);
            gm.send_as("dm", json!({ "t": "op", "op": { "t": "token", "token": t } })).await;
        }
    }
    let (to_gm, to_a, to_b) = (gm.drain().await, a.drain().await, b.drain().await);
    // What each client holds when it follows the rule: its own ops are its screen until acked, the others' skipped meanwhile.
    let end = |got: &[Value], mine: &[f64], from_me: &dyn Fn(&Value) -> bool| {
        let (mut pending, mut x) = (mine.len(), *mine.last().unwrap());
        for e in got {
            if e["m"]["t"] == "ack" {
                pending -= 1;
            } else if e["m"]["op"]["t"] == "token" && pending == 0 && !from_me(e) {
                x = e["m"]["op"]["token"]["x"].as_f64().unwrap();
            }
        }
        x
    };
    let last = to_b.iter().rev().find(|e| e["m"]["op"]["token"]["id"] == "t1").unwrap()["m"]["op"]["token"]["x"].as_f64().unwrap();
    assert_eq!(end(&to_gm, &[21.0, 23.0], &|_| false), last, "{to_gm:?}");
    assert_eq!(end(&to_a, &[10.0, 12.0], &|_| false), last, "{to_a:?}");
    stop(srv).await;
}

fn meta_op(token: Option<&str>, ext: &str, value: Value) -> Value {
    let mut op = json!({ "t": "meta", "ext": ext, "value": value });
    if let Some(t) = token {
        op["token"] = json!(t);
    }
    json!({ "t": "op", "op": op })
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn extension_data_never_reaches_players_for_hidden_tokens() {
    let dir = tempfile::tempdir().unwrap();
    let srv = start(dir.path()).await;
    let r = roomd::create_room(srv.server.db(), None, "").unwrap();
    let (room, key, invite) = (r.id, r.key, r.invite);
    let mut gm = Client::connect(srv.addr, &room, "gm").await;
    gm.send_as("dm", json!({ "t": "auth", "key": key })).await;
    gm.send_as("dm", snapshot()).await;
    let mut p = Client::player(srv.addr, &room, "pa", &invite).await;
    gm.send_as("dm", tok_op("s", "Shown", false, 1)).await;
    gm.send_as("dm", tok_op("h", "Hidden", true, 2)).await;
    p.send_as("player", json!({ "t": "hello" })).await;
    p.drain().await;
    gm.send_as("dm", meta_op(Some("h"), "x", json!("secret"))).await;
    gm.send_as("dm", meta_op(Some("s"), "x", json!("open"))).await;
    gm.send_as("dm", meta_op(None, "x", json!("room"))).await;
    let live = p.drain().await;
    assert_eq!(live.len(), 2, "{live:?}");
    assert!(!serde_json::to_string(&live).unwrap().contains("secret"));
    // A late joiner, and one when the token was shown and hidden again later.
    gm.send_as("dm", meta_op(Some("s"), "x", json!("late-secret"))).await;
    gm.send_as("dm", tok_op("s", "Shown", true, 1)).await;
    let mut q = Client::player(srv.addr, &room, "pq", &invite).await;
    q.send_as("player", json!({ "t": "hello" })).await;
    let late = serde_json::to_string(&q.drain().await).unwrap();
    assert!(!late.contains("secret") && !late.contains("open"), "{late}");
    stop(srv).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_player_sets_meta_on_their_own_token_and_sends_ext_messages() {
    let dir = tempfile::tempdir().unwrap();
    let srv = start(dir.path()).await;
    let r = roomd::create_room(srv.server.db(), None, "").unwrap();
    let (room, key, invite) = (r.id, r.key, r.invite);
    let mut gm = Client::connect(srv.addr, &room, "gm").await;
    gm.send_as("dm", json!({ "t": "auth", "key": key })).await;
    gm.send_as("dm", snapshot()).await;
    let mut a = Client::connect(srv.addr, &room, "pa").await;
    a.send_as("player", json!({ "t": "join", "invite": invite, "name": "Ann" })).await;
    let a_id = a.next().await["m"]["player"].as_str().unwrap().to_string();
    let mut b = Client::player(srv.addr, &room, "pb", &invite).await;
    let mut own = token("t1", "Hero", false, 1);
    own["owner"] = json!(a_id);
    gm.send_as("dm", json!({ "t": "op", "op": { "t": "token", "token": own } })).await;
    gm.send_as("dm", tok_op("t3", "Scout", false, 3)).await;
    a.send_as("player", json!({ "t": "hello" })).await;
    b.send_as("player", json!({ "t": "hello" })).await;
    gm.drain().await;
    a.drain().await;
    b.drain().await;

    // Own token: numbered, to the GM and Bob, acked; extra fields stripped.
    let mut op = meta_op(Some("t1"), "dice", json!({ "n": 3 }));
    op["op"]["name"] = json!("forged");
    a.send_as("player", op).await;
    let (to_gm, to_b, to_a) = (gm.drain().await, b.drain().await, a.drain().await);
    assert!(to_a.len() == 1 && to_a[0]["m"]["t"] == "ack" && to_a[0]["m"]["token"].is_null(), "{to_a:?}");
    for got in [&to_gm, &to_b] {
        assert_eq!(got.len(), 1, "{got:?}");
        assert!(got[0]["seq"].is_u64());
        assert_eq!(got[0]["m"]["op"], json!({ "t": "meta", "ext": "dice", "value": { "n": 3 }, "token": "t1" }));
    }
    // Refused: another's token, the room, a shape, the extension list, too big.
    a.send_as("player", meta_op(Some("t3"), "dice", json!(1))).await;
    a.send_as("player", meta_op(None, "dice", json!(1))).await;
    a.send_as("player", json!({ "t": "op", "op": { "t": "meta", "ext": "dice", "value": 1, "shape": "s1" } })).await;
    a.send_as("player", json!({ "t": "op", "op": { "t": "exts", "exts": [] } })).await;
    a.send_as("player", meta_op(Some("t1"), "dice", json!("x".repeat(20000)))).await;
    assert!(gm.drain().await.is_empty());
    assert!(b.drain().await.is_empty());
    // Ephemeral `ext`: to the GM and the other player, not back to the sender.
    a.drain().await;
    a.send_as("player", json!({ "t": "ext", "ext": "dice", "data": { "roll": 17 } })).await;
    for got in [gm.drain().await, b.drain().await] {
        assert!(got.len() == 1 && got[0]["m"]["data"]["roll"] == 17 && got[0]["peer"] == "pa" && got[0]["from"] == "player", "{got:?}");
    }
    assert!(a.drain().await.is_empty());
    stop(srv).await;
}
