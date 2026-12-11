//! One room: a task that owns its play (the GM's last snapshot and the ops since, numbered), its
//! connections, and what its players hold (`shown`). Every message in the room goes through it, one
//! at a time, so everyone sees one order.

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::extract::ws::Utf8Bytes;
use serde_json::{Map, Value, json};
use tokio::sync::{mpsc, oneshot};

use crate::db::{Batch, Db, Parts};
use crate::{Store, filter};

/// To one connection: a text frame, or close it.
pub enum Out {
    Text(Utf8Bytes),
    Close,
}

/// A player's seat as the room knows it: its id and name.
#[derive(Clone)]
pub struct Who {
    pub id: String,
    pub name: String,
}

pub enum Cmd {
    /// A connection enters: `owner`, its session's user owns the room (it may `auth` with no key);
    /// `player`, the seat it joined with (None: it can only `auth` as the GM).
    Join { conn: u64, tx: mpsc::Sender<Out>, owner: bool, player: Option<Who> },
    Frame { conn: u64, text: Utf8Bytes },
    Leave { conn: u64 },
    /// A seat was kicked: its connections are closed and it can't come back.
    Kick { player: String },
    /// The seats with a connection open.
    Online { reply: oneshot::Sender<Vec<String>> },
    Shutdown { done: oneshot::Sender<()> },
    /// Whether the room's world or tokens refer to a picture (`filter::refers_to`).
    Refers { asset: String, player: bool, reply: oneshot::Sender<bool> },
    /// Whether the room keeps its bound world now: its GM (or a connection of its owner's) is in it,
    /// or a world the GM sent is still to be written.
    Hosting { reply: oneshot::Sender<bool> },
    /// The room was deleted: close everything, write nothing.
    Delete { done: oneshot::Sender<()> },
}

/// The live rooms by id (each one's inbox); `closing`: the server is stopping, no more joins.
#[derive(Default)]
pub struct Rooms {
    pub map: HashMap<String, mpsc::Sender<Cmd>>,
    pub closing: bool,
}

pub type Registry = Arc<Mutex<Rooms>>;

pub fn lock(r: &Registry) -> std::sync::MutexGuard<'_, Rooms> {
    r.lock().unwrap_or_else(|e| e.into_inner())
}

/// Connections per room.
pub const MAX_CONNS: usize = 32;
/// The op log asks the GM for a new snapshot past this many ops or bytes.
pub const COMPACT_OPS: usize = 2000;
pub const COMPACT_BYTES: usize = 16 << 20;
/// A player's message is small (pings, the ruler, presence).
const PLAYER_MAX: usize = 64 << 10;
/// A player's token move: squares from where it stood at most, and moves a second per seat.
const MOVE_MAX: f64 = 64.0;
const MOVES_PER_SEC: u32 = 30;
/// `ext` messages a second per connection.
const EXTS_PER_SEC: u32 = 10;
/// Ops written at once at most (more: flushed at once).
const FLUSH_OPS: usize = 256;
/// A room with nobody in it is put away after this long.
const IDLE: Duration = Duration::from_secs(60);
/// The GM is asked again for a snapshot after this long.
const ASK_AGAIN: Duration = Duration::from_secs(30);
/// The peer name messages from the server itself carry.
pub const SERVER_PEER: &str = "roomd";

struct Conn {
    tx: mpsc::Sender<Out>,
    gm: bool,
    owner: bool,
    player: Option<Who>,
    peer: Option<String>,
    bye: bool,
    /// Token moves in the current second (its start, the count).
    moves: (Instant, u32),
    /// `ext` messages in the current second.
    exts: (Instant, u32),
}

/// The GM's last snapshot: the world file, the play state, and the message's other fields
/// (`t`, `scene`, `camera`, `vision`, `visions`, `on`, `places`); `seq`: the last op before it.
struct Snap {
    seq: u64,
    world: Value,
    state: Value,
    extra: Map<String, Value>,
}

struct Room {
    id: String,
    key_hash: Vec<u8>,
    db: Arc<Db>,
    dropped: Arc<AtomicU64>,
    store: Arc<Store>,
    /// When the owner's quota was last looked at (only while the server is full), and whether it was over.
    quota_seen: Option<(Instant, bool)>,
    conns: HashMap<u64, Conn>,
    snap: Option<Snap>,
    ops: Vec<(u64, Value)>,
    op_bytes: usize,
    /// The tokens players hold now (after the snapshot and every op since).
    shown: HashSet<String>,
    /// Every token now (hidden ones too): the owners and the places a player's move is checked against.
    tokens: Map<String, Value>,
    next_seq: u64,
    batch: Batch,
    /// The snapshot's `extra` changed since the last save: written out at the next flush (not per
    /// message: a GM's drag sends several visions a second).
    extra_dirty: bool,
    flush_now: bool,
    asked: Option<Instant>,
    /// Connections whose queue overflowed: closed after the message at hand.
    kick: Vec<u64>,
    /// Seats kicked (no connection of theirs is let in).
    kicked: HashSet<String>,
}

/// An envelope as it goes out (`from` and `peer` set by the server).
fn envelope(from: &str, peer: &str, m: Value, seq: Option<u64>) -> Utf8Bytes {
    Utf8Bytes::from(Value::Object(envelope_map(from, peer, m, seq)).to_string())
}

fn envelope_map(from: &str, peer: &str, m: Value, seq: Option<u64>) -> Map<String, Value> {
    let mut o = Map::new();
    o.insert("from".into(), Value::String(from.into()));
    o.insert("peer".into(), Value::String(peer.into()));
    o.insert("m".into(), m);
    if let Some(s) = seq {
        o.insert("seq".into(), s.into());
    }
    o
}

/// A player's envelope: with its seat's id and name (`player`, `name`) when it joined with one.
fn player_envelope(peer: &str, who: Option<&Who>, m: Value) -> Utf8Bytes {
    let mut o = envelope_map("player", peer, m, None);
    if let Some(w) = who {
        o.insert("player".into(), Value::String(w.id.clone()));
        o.insert("name".into(), Value::String(w.name.clone()));
    }
    Utf8Bytes::from(Value::Object(o).to_string())
}

/// What the server tells the sender of a `token` op once it is numbered (a refused player move: with the
/// token the room holds): clients skip others' ops for that token until all of their own are acked.
fn ack(id: &str, token: Option<Value>) -> Utf8Bytes {
    let mut m = json!({ "t": "ack", "id": id });
    if let Some(t) = token {
        m["token"] = t;
    }
    envelope("server", SERVER_PEER, m, None)
}

fn valid_peer(p: &str) -> bool {
    !p.is_empty() && p.len() <= 64 && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-' || b == b'.')
}

/// The most locations whose vision the snapshot keeps.
const VISIONS_MAX: usize = 24;

/// A `vision` kept in the snapshot's `visions` by its location (`vision.loc`), so a late joiner gets
/// every location's last; `null` with a `loc` drops that location's, without one all of them.
fn keep_vision(extra: &mut Map<String, Value>, m: &Value) {
    // (`visionsOrder`: the locations by how lately each was set, the oldest first, for the eviction.)
    let mut order = match extra.remove("visionsOrder") {
        Some(Value::Array(a)) => a,
        _ => Vec::new(),
    };
    let vs = extra.entry("visions").or_insert_with(|| Value::Object(Map::new()));
    if !vs.is_object() {
        *vs = Value::Object(Map::new());
    }
    let vs = vs.as_object_mut().unwrap();
    let v = m.get("vision").filter(|v| v.is_object());
    let loc = v.unwrap_or(m).get("loc").and_then(Value::as_str);
    match (v, loc) {
        (Some(v), Some(l)) => {
            vs.insert(l.into(), v.clone());
            order.retain(|o| o.as_str() != Some(l));
            order.push(l.into());
            while vs.len() > VISIONS_MAX && !order.is_empty() {
                if let Some(k) = order.remove(0).as_str() {
                    vs.remove(k);
                }
            }
        }
        (None, Some(l)) => {
            vs.remove(l);
            order.retain(|o| o.as_str() != Some(l));
        }
        _ => {
            vs.clear();
            order.clear();
        }
    }
    extra.insert("visionsOrder".into(), Value::Array(order));
}

fn players_snapshot(s: &Snap) -> Value {
    let mut m = s.extra.clone();
    m.insert("t".into(), "snapshot".into());
    m.insert("world".into(), filter::world_for_players(&s.world));
    m.insert("state".into(), filter::state_for_players(&s.state));
    Value::Object(m)
}

pub fn key_matches(hash: &[u8], key: &str) -> bool {
    let h = crate::key_hash(key);
    hash.len() == h.len() && hash.iter().zip(h.iter()).fold(0u8, |a, (x, y)| a | (x ^ y)) == 0
}

impl Room {
    fn send(&mut self, conn: u64, out: Utf8Bytes) {
        if let Some(c) = self.conns.get(&conn)
            && c.tx.try_send(Out::Text(out)).is_err()
        {
            self.kick.push(conn);
        }
    }

    fn send_where(&mut self, out: Utf8Bytes, who: impl Fn(u64, &Conn) -> bool) {
        let ids: Vec<u64> = self.conns.iter().filter(|(id, c)| who(**id, c)).map(|(id, _)| *id).collect();
        for id in ids {
            self.send(id, out.clone());
        }
    }

    fn send_players(&mut self, out: Utf8Bytes) {
        self.send_where(out, |_, c| !c.gm);
    }

    fn send_gms(&mut self, out: Utf8Bytes) {
        self.send_where(out, |_, c| c.gm);
    }

    fn drop_one(&self) {
        self.dropped.fetch_add(1, Ordering::Relaxed);
    }

    fn handle(&mut self, cmd: Cmd) {
        match cmd {
            Cmd::Join { conn, tx, owner, player } => {
                if self.conns.len() >= MAX_CONNS || player.as_ref().is_some_and(|w| self.kicked.contains(&w.id)) {
                    let _ = tx.try_send(Out::Close);
                    return;
                }
                self.conns.insert(
                    conn,
                    Conn {
                        tx,
                        gm: false,
                        owner,
                        player,
                        peer: None,
                        bye: false,
                        moves: (Instant::now(), 0),
                        exts: (Instant::now(), 0),
                    },
                );
            }
            Cmd::Frame { conn, text } => self.frame(conn, text.as_str()),
            Cmd::Leave { conn } => self.leave(conn),
            Cmd::Kick { player } => {
                let ids: Vec<u64> = self.conns.iter().filter(|(_, c)| c.player.as_ref().is_some_and(|w| w.id == player)).map(|(id, _)| *id).collect();
                // (The seat's tokens are given back, as its `release` would: another seat may claim them.)
                let who = ids.iter().find_map(|id| self.conns[id].player.clone()).unwrap_or(Who { id: player.clone(), name: String::new() });
                let peer = ids.iter().find_map(|id| self.conns[id].peer.clone()).unwrap_or_else(|| SERVER_PEER.to_string());
                let mut owned: Vec<&String> = self.tokens.iter().filter(|(_, t)| t.get("owner").and_then(Value::as_str) == Some(player.as_str())).map(|(id, _)| id).collect();
                owned.sort();
                let owned: Vec<Value> = owned.into_iter().map(|id| self.tokens[id].clone()).collect();
                for mut token in owned {
                    if let Some(o) = token.as_object_mut() {
                        o.remove("owner");
                    }
                    self.publish_owner_op(&peer, &who, token);
                }
                for id in ids {
                    let c = self.conns.get_mut(&id).unwrap();
                    let _ = c.tx.try_send(Out::Close);
                    // (The GM hears it went, even after a `bye` of its own.)
                    c.bye = false;
                    if c.peer.is_none() {
                        c.peer = Some(player.clone());
                    }
                    self.leave(id);
                }
                self.kicked.insert(player);
            }
            Cmd::Online { reply } => {
                let mut ids: Vec<String> = self.conns.values().filter_map(|c| c.player.as_ref().map(|w| w.id.clone())).collect();
                ids.sort();
                ids.dedup();
                let _ = reply.send(ids);
            }
            Cmd::Refers { asset, player, reply } => {
                let world = self.snap.as_ref().map_or(&Value::Null, |s| &s.world);
                let _ = reply.send(filter::refers_to(world, &self.tokens, &asset, player));
            }
            Cmd::Hosting { reply } => {
                let gm = self.conns.values().any(|c| c.gm || c.owner);
                let _ = reply.send(gm || self.batch.world.is_some() || self.batch.snapshot.is_some());
            }
            Cmd::Shutdown { .. } | Cmd::Delete { .. } => {}
        }
        for id in std::mem::take(&mut self.kick) {
            if let Some(c) = self.conns.get(&id) {
                let _ = c.tx.try_send(Out::Close);
            }
            self.leave(id);
        }
    }

    fn leave(&mut self, conn: u64) {
        let Some(c) = self.conns.remove(&conn) else { return };
        // (A player gone without a word: the GM hears it left.)
        if !c.gm
            && !c.bye
            && let Some(p) = &c.peer
        {
            self.send_gms(player_envelope(p, c.player.as_ref(), json!({ "t": "bye" })));
        }
    }

    /// The connection's peer name: the one it gave, unless another connection has it (or it is not
    /// a plain name), then made unique.
    fn assign_peer(&mut self, conn: u64, want: Option<&str>) -> String {
        let base = match want {
            Some(p) if valid_peer(p) && p != SERVER_PEER => p.to_string(),
            _ => crate::random_id(9),
        };
        let taken = |p: &str| self.conns.iter().any(|(id, c)| *id != conn && c.peer.as_deref() == Some(p));
        let mut peer = base.clone();
        let mut n = 2;
        while taken(&peer) {
            peer = format!("{base}~{n}");
            n += 1;
        }
        if let Some(c) = self.conns.get_mut(&conn) {
            c.peer = Some(peer.clone());
        }
        peer
    }

    fn frame(&mut self, conn: u64, text: &str) {
        let Some(c) = self.conns.get(&conn) else { return };
        let gm = c.gm;
        if !gm && text.len() > PLAYER_MAX {
            return self.drop_one();
        }
        let Ok(mut env) = serde_json::from_str::<Value>(text) else { return self.drop_one() };
        let m = env.get_mut("m").map(Value::take).unwrap_or(Value::Null);
        let Some(t) = m.get("t").and_then(Value::as_str).map(str::to_string) else {
            return self.drop_one();
        };
        let peer = match self.conns[&conn].peer.clone() {
            Some(p) => p,
            None => self.assign_peer(conn, env.get("peer").and_then(Value::as_str)),
        };
        if t == "auth" {
            self.auth(conn, &m);
        } else if gm {
            self.on_gm(conn, &peer, &t, m);
        } else if self.conns[&conn].player.is_some() {
            self.on_player(conn, &peer, &m);
        } else {
            // (Not joined, not the GM: nothing but `auth` counts.)
            self.drop_one();
        }
    }

    fn auth(&mut self, conn: u64, m: &Value) {
        let c = &self.conns[&conn];
        let ok = c.gm || (c.owner && m.get("key").is_none()) || m.get("key").and_then(Value::as_str).is_some_and(|k| key_matches(&self.key_hash, k));
        let first = ok && !self.conns[&conn].gm;
        let stored = first && self.snap.is_some();
        let reply = envelope("server", SERVER_PEER, if stored { json!({ "t": "auth", "ok": true, "stored": true }) } else { json!({ "t": "auth", "ok": ok }) }, None);
        self.send(conn, reply);
        if stored {
            // (The GM alone, unfiltered: its own window may be a fresh browser that holds nothing.)
            let s = self.snap.as_ref().unwrap();
            let mut m = s.extra.clone();
            m.insert("t".into(), "stored".into());
            m.insert("world".into(), s.world.clone());
            m.insert("state".into(), s.state.clone());
            m.insert("ops".into(), Value::Array(self.ops.iter().map(|(_, o)| o.clone()).collect()));
            let out = envelope("server", SERVER_PEER, Value::Object(m), Some(s.seq));
            self.send(conn, out);
        }
        let c = self.conns.get_mut(&conn).unwrap();
        if !ok {
            // (A refused key closes the socket, after the `ok: false` above.)
            self.kick.push(conn);
            return self.drop_one();
        }
        if c.gm {
            return;
        }
        c.gm = true;
        let peer = c.peer.clone().unwrap_or_default();
        self.send_players(envelope("dm", &peer, json!({ "t": "dm" }), None));
        self.asked = None;
        self.maybe_compact();
    }

    /// Asks the GM for a new snapshot when the op log has grown long.
    fn maybe_compact(&mut self) {
        if self.ops.len() < COMPACT_OPS && self.op_bytes < COMPACT_BYTES {
            return;
        }
        if self.asked.is_some_and(|t| t.elapsed() < ASK_AGAIN) || !self.conns.values().any(|c| c.gm) {
            return;
        }
        self.asked = Some(Instant::now());
        self.send_gms(envelope("player", SERVER_PEER, json!({ "t": "hello" }), None));
    }

    fn on_gm(&mut self, conn: u64, peer: &str, t: &str, mut m: Value) {
        match t {
            "snapshot" => {
                let Some(o) = m.as_object_mut() else { return self.drop_one() };
                if !o.get("world").is_some_and(Value::is_object) || !o.get("state").is_some_and(Value::is_object) {
                    return self.drop_one();
                }
                let world = o.remove("world").unwrap();
                let state = o.remove("state").unwrap();
                let extra = std::mem::take(o);
                let seq = self.next_seq - 1;
                self.batch.snapshot = Some(Parts {
                    seq,
                    world: world.to_string(),
                    state: state.to_string(),
                    extra: Value::Object(extra.clone()).to_string(),
                });
                self.batch.world = None;
                self.batch.extra = None;
                self.extra_dirty = false;
                self.batch.ops.clear();
                self.batch.version = world.get("gen_version").and_then(Value::as_i64);
                self.shown = filter::shown_tokens(&state);
                self.tokens = filter::tokens_of(&state);
                let snap = Snap { seq, world, state, extra };
                let out = envelope("dm", peer, players_snapshot(&snap), Some(seq));
                self.snap = Some(snap);
                self.ops.clear();
                self.op_bytes = 0;
                self.asked = None;
                self.send_players(out);
            }
            "op" => {
                let Some(op) = m.get("op").filter(|o| o.get("t").is_some_and(Value::is_string)) else {
                    return self.drop_one();
                };
                let seq = self.next_seq;
                self.next_seq += 1;
                let text = op.to_string();
                self.op_bytes += text.len();
                self.batch.ops.push((seq, text));
                if self.batch.ops.len() >= FLUSH_OPS {
                    self.flush_now = true;
                }
                filter::track_tokens(op, &mut self.tokens);
                if op.get("t").and_then(Value::as_str) == Some("token") {
                    // (The sender is told its token op was taken, in order with what it hears of the others'.)
                    let id = op.get("token").and_then(|t| t.get("id")).and_then(Value::as_str).unwrap_or("");
                    self.send(conn, ack(id, None));
                }
                if let Some(p) = filter::op_for_players(op, &mut self.shown) {
                    self.send_players(envelope("dm", peer, json!({ "t": "op", "op": p }), Some(seq)));
                }
                self.ops.push((seq, m["op"].take()));
                self.maybe_compact();
            }
            "edits" => {
                if !m.get("world").is_some_and(Value::is_object) {
                    return self.drop_one();
                }
                let out = envelope("dm", peer, filter::edits_for_players(&m), None);
                if let Some(s) = &mut self.snap {
                    s.world = m["world"].take();
                    self.batch.world = Some(s.world.to_string());
                    self.batch.version = s.world.get("gen_version").and_then(Value::as_i64);
                }
                self.send_players(out);
            }
            "scene" | "camera" | "vision" | "mode" | "places" => {
                // (`mode` and `places` carry `on`; in the snapshot they are `on` and `places`.)
                let (from, field) = match t {
                    "mode" => ("on", "on"),
                    "places" => ("on", "places"),
                    f => (f, f),
                };
                if let Some(s) = &mut self.snap {
                    if t == "vision" {
                        keep_vision(&mut s.extra, &m);
                    }
                    s.extra.insert(field.into(), m.get(from).cloned().unwrap_or(Value::Null));
                    self.extra_dirty = true;
                }
                self.send_players(envelope("dm", peer, m, None));
            }
            "ping" | "ruler" | "dm" | "bye" => self.send_players(envelope("dm", peer, m, None)),
            "ext" => {
                if m.get("data").is_some_and(|d| d.to_string().len() > filter::EXT_MAX) {
                    return self.drop_one();
                }
                self.send_where(envelope("dm", peer, m, None), |id, _| id != conn);
            }
            "picture" => {
                let to = m.get("to").and_then(Value::as_str).map(str::to_string);
                let out = envelope("dm", peer, m, None);
                match to {
                    Some(to) => self.send_where(out, |_, c| !c.gm && c.peer.as_deref() == Some(to.as_str())),
                    None => self.send_players(out),
                }
            }
            _ => self.drop_one(),
        }
    }

    fn on_player(&mut self, conn: u64, peer: &str, m: &Value) {
        match m.get("t").and_then(Value::as_str) {
            Some("claim") => return self.player_claim(conn, peer, m, true),
            Some("release") => return self.player_claim(conn, peer, m, false),
            _ => {}
        }
        if m.get("t").and_then(Value::as_str) == Some("op") {
            return match m.get("op").and_then(|o| o.get("t")).and_then(Value::as_str) {
                Some("meta") => self.player_meta(conn, peer, m),
                _ => self.player_move(conn, peer, m),
            };
        }
        let Some(m) = filter::from_player(m) else { return self.drop_one() };
        let t = m["t"].as_str().unwrap_or("").to_string();
        let ext_bad = t == "ext" && (m.get("data").is_some_and(|d| d.to_string().len() > filter::EXT_MAX) || !m.get("ext").is_some_and(Value::is_string));
        let out = player_envelope(peer, self.conns[&conn].player.as_ref(), m);
        match t.as_str() {
            "hello" | "alive" => {
                self.conns.get_mut(&conn).unwrap().bye = false;
                if t == "hello" {
                    self.catch_up(conn);
                }
                self.send_gms(out);
            }
            "bye" => {
                self.conns.get_mut(&conn).unwrap().bye = true;
                self.send_gms(out);
            }
            "ping" | "ruler" => self.send_where(out, |id, _| id != conn),
            "ext" => {
                let c = self.conns.get_mut(&conn).unwrap();
                if c.exts.0.elapsed() >= Duration::from_secs(1) {
                    c.exts = (Instant::now(), 0);
                }
                c.exts.1 += 1;
                if ext_bad || c.exts.1 > EXTS_PER_SEC {
                    return self.drop_one();
                }
                self.send_where(out, |id, _| id != conn);
            }
            _ => self.send_gms(out),
        }
    }

    /// A player moves a token: allowed for the token the GM gave them (`owner` is their seat), and
    /// only its place. The op that goes on is the stored token with the new `x`, `y`: numbered, logged
    /// and sent to the GM and the other players. The mover gets an `ack` for it (its screen
    /// has the move already), with the stored token in it when it is refused.
    fn player_move(&mut self, conn: u64, peer: &str, m: &Value) {
        let who = self.conns[&conn].player.clone();
        let id = m.get("op").and_then(|o| o.get("token")).and_then(|t| t.get("id")).and_then(Value::as_str).unwrap_or("").to_string();
        let new = self.checked_move(conn, who.as_ref(), m, &id);
        let Some(token) = new else {
            // (Refused: what the mover holds goes back to what the room has; a hidden or unknown token: nothing.)
            let stored = self.tokens.get(&id).filter(|t| !filter::token_hidden(t)).cloned();
            self.send(conn, ack(&id, stored));
            return self.drop_one();
        };
        let op = json!({ "t": "token", "token": token });
        self.publish_player_op(conn, peer, who.as_ref(), op, &id);
    }

    /// A player's `meta` op for a token of theirs: the same checks as a move (owner, not hidden), the
    /// size capped, nothing but `t`, `ext`, `value`, `token` kept. Numbered, acked and sent like a move.
    fn player_meta(&mut self, conn: u64, peer: &str, m: &Value) {
        let who = self.conns[&conn].player.clone();
        let op = m.get("op").and_then(filter::player_meta);
        let id = op.as_ref().and_then(|o| o["token"].as_str()).or_else(|| m.get("op")?.get("token")?.as_str()).unwrap_or("").to_string();
        let ok = op.is_some()
            && who.as_ref().is_some_and(|w| self.tokens.get(&id).is_some_and(|t| !filter::token_hidden(t) && t.get("owner").and_then(Value::as_str) == Some(w.id.as_str())))
            && self.move_allowed(conn);
        let Some(op) = op.filter(|_| ok) else {
            let stored = self.tokens.get(&id).filter(|t| !filter::token_hidden(t)).cloned();
            self.send(conn, ack(&id, stored));
            return self.drop_one();
        };
        self.publish_player_op(conn, peer, who.as_ref(), op, &id);
    }

    /// A player claims a PC (`claim`: the token is shown, flagged `pc` by the GM, and has no owner or this
    /// seat already) or gives one of its own back (`release`). The owner change goes on as a `token` op:
    /// numbered, logged, sent to the GM (from the player) and to every player window (the claimer's too:
    /// it has nothing of it yet), then the claimer hears `claimed`. Counted against the moves a second.
    fn player_claim(&mut self, conn: u64, peer: &str, m: &Value, claim: bool) {
        let who = self.conns[&conn].player.clone();
        let id = m.get("token").and_then(Value::as_str).unwrap_or("").to_string();
        let reason = match (who.as_ref(), self.tokens.get(&id)) {
            (None, _) => Some("seat"),
            (_, None) => Some("unknown"),
            (_, Some(t)) if filter::token_hidden(t) => Some("hidden"),
            (Some(w), Some(t)) => {
                let owner = t.get("owner").and_then(Value::as_str).filter(|o| !o.is_empty());
                if claim && !t.get("pc").is_some_and(filter::truthy) {
                    Some("notpc")
                } else if claim && owner.is_some_and(|o| o != w.id) {
                    Some("taken")
                } else if !claim && owner != Some(w.id.as_str()) {
                    Some("notyours")
                } else {
                    None
                }
            }
        };
        let reason = reason.or_else(|| (!self.move_allowed(conn)).then_some("busy"));
        let t = if claim { "claimed" } else { "released" };
        if let Some(r) = reason {
            self.send(conn, envelope("server", SERVER_PEER, json!({ "t": t, "ok": false, "token": id, "reason": r }), None));
            return self.drop_one();
        }
        let w = who.unwrap();
        let mut token = self.tokens[&id].clone();
        let changed = match (claim, token.as_object_mut()) {
            (true, Some(o)) if o.get("owner").and_then(Value::as_str) != Some(w.id.as_str()) => {
                o.insert("owner".into(), Value::String(w.id.clone()));
                true
            }
            (false, Some(o)) => o.remove("owner").is_some(),
            _ => false,
        };
        if changed {
            self.publish_owner_op(peer, &w, token);
        }
        self.send(conn, envelope("server", SERVER_PEER, json!({ "t": t, "ok": true, "token": id }), None));
        self.maybe_compact();
    }

    /// A token with its new `owner` (a claim, a release, a kick) as a `token` op: numbered, logged, sent
    /// to the GM (from the seat) and to every player window.
    fn publish_owner_op(&mut self, peer: &str, w: &Who, token: Value) {
        let op = json!({ "t": "token", "token": token });
        let seq = self.next_seq;
        self.next_seq += 1;
        let text = op.to_string();
        self.op_bytes += text.len();
        self.batch.ops.push((seq, text));
        if self.batch.ops.len() >= FLUSH_OPS {
            self.flush_now = true;
        }
        filter::track_tokens(&op, &mut self.tokens);
        let mm = json!({ "t": "op", "op": op });
        let mut gm = envelope_map("player", peer, mm.clone(), Some(seq));
        gm.insert("player".into(), Value::String(w.id.clone()));
        gm.insert("name".into(), Value::String(w.name.clone()));
        self.send_gms(Utf8Bytes::from(Value::Object(gm).to_string()));
        self.send_players(envelope("dm", SERVER_PEER, mm, Some(seq)));
        self.ops.push((seq, op));
    }

    /// Counts a token op against the connection's moves a second.
    fn move_allowed(&mut self, conn: u64) -> bool {
        let Some(c) = self.conns.get_mut(&conn) else { return false };
        if c.moves.0.elapsed() >= Duration::from_secs(1) {
            c.moves = (Instant::now(), 0);
        }
        c.moves.1 += 1;
        c.moves.1 <= MOVES_PER_SEC
    }

    /// Numbers, logs and sends a checked player op: to the GMs (with the seat), the mover gets an ack,
    /// the other players hear it as the GM's own.
    fn publish_player_op(&mut self, conn: u64, peer: &str, who: Option<&Who>, op: Value, id: &str) {
        let seq = self.next_seq;
        self.next_seq += 1;
        let text = op.to_string();
        self.op_bytes += text.len();
        self.batch.ops.push((seq, text));
        if self.batch.ops.len() >= FLUSH_OPS {
            self.flush_now = true;
        }
        filter::track_tokens(&op, &mut self.tokens);
        let mm = json!({ "t": "op", "op": op });
        let mut gm = envelope_map("player", peer, mm.clone(), Some(seq));
        if let Some(w) = who {
            gm.insert("player".into(), Value::String(w.id.clone()));
            gm.insert("name".into(), Value::String(w.name.clone()));
        }
        self.send_gms(Utf8Bytes::from(Value::Object(gm).to_string()));
        self.send(conn, ack(id, None));
        // (To the others as the GM's own op: a player window ignores what players say, but for pings.)
        self.send_where(envelope("dm", peer, mm, Some(seq)), |id, c| !c.gm && id != conn);
        self.ops.push((seq, op));
        self.maybe_compact();
    }

    /// The token a player's move makes, or None: not theirs, hidden, unknown, too far, not numbers, too fast.
    fn checked_move(&mut self, conn: u64, who: Option<&Who>, m: &Value, id: &str) -> Option<Value> {
        let who = who?;
        let old = self.tokens.get(id)?;
        if filter::token_hidden(old) || old.get("owner").and_then(Value::as_str) != Some(who.id.as_str()) {
            return None;
        }
        let t = m.get("op")?.get("token")?;
        let (x, y) = (t.get("x")?.as_f64()?, t.get("y")?.as_f64()?);
        let (ox, oy) = (old.get("x")?.as_f64()?, old.get("y")?.as_f64()?);
        if !(x.is_finite() && y.is_finite()) || (x - ox).abs() > MOVE_MAX || (y - oy).abs() > MOVE_MAX {
            return None;
        }
        let c = self.conns.get_mut(&conn)?;
        if c.moves.0.elapsed() >= Duration::from_secs(1) {
            c.moves = (Instant::now(), 0);
        }
        c.moves.1 += 1;
        if c.moves.1 > MOVES_PER_SEC {
            return None;
        }
        let mut new = old.clone();
        new["x"] = json!(x);
        new["y"] = json!(y);
        Some(new)
    }

    /// A player said hello: the stored snapshot as players see it, then the ops since in order (the
    /// same filtering as live, from the snapshot on).
    fn catch_up(&mut self, conn: u64) {
        let mut outs = Vec::new();
        let mut shown = HashSet::new();
        // The tokens hidden at the end of the log: nothing of them may reach a late joiner (their
        // earlier `token` ops carry names and old positions); one `untoken` stands for all of it.
        let mut hidden_now: HashSet<String> = HashSet::new();
        if let Some(s) = &self.snap {
            outs.push(envelope("dm", SERVER_PEER, players_snapshot(s), Some(s.seq)));
            shown = filter::shown_tokens(&s.state);
            if let Some(ts) = s.state.get("tokens").and_then(Value::as_object) {
                hidden_now.extend(ts.iter().filter(|(_, t)| filter::token_hidden(t)).map(|(id, _)| id.clone()));
            }
        }
        for (_, op) in &self.ops {
            match op.get("t").and_then(Value::as_str) {
                Some("token") => {
                    if let Some(t) = op.get("token")
                        && let Some(id) = t.get("id").and_then(Value::as_str)
                    {
                        if filter::token_hidden(t) {
                            hidden_now.insert(id.to_string());
                        } else {
                            hidden_now.remove(id);
                        }
                    }
                }
                Some("untoken") => {
                    if let Some(id) = op.get("id").and_then(Value::as_str) {
                        hidden_now.remove(id);
                    }
                }
                Some("reset") => hidden_now.clear(),
                _ => {}
            }
        }
        for (seq, op) in &self.ops {
            let p = match op.get("t").and_then(Value::as_str) {
                Some("token") => {
                    let id = op.get("token").and_then(|t| t.get("id")).and_then(Value::as_str);
                    match id {
                        Some(id) if hidden_now.contains(id) => shown.remove(id).then(|| json!({ "t": "untoken", "id": id })),
                        _ => filter::op_for_players(op, &mut shown),
                    }
                }
                Some("meta") if op.get("token").and_then(Value::as_str).is_some_and(|id| hidden_now.contains(id)) => None,
                _ => filter::op_for_players(op, &mut shown),
            };
            if let Some(p) = p {
                outs.push(envelope("dm", SERVER_PEER, json!({ "t": "op", "op": p }), Some(*seq)));
            }
        }
        for o in outs {
            self.send(conn, o);
        }
    }

    async fn flush(&mut self) {
        self.flush_now = false;
        if std::mem::take(&mut self.extra_dirty)
            && let Some(s) = &self.snap
        {
            self.batch.extra = serde_json::to_string(&s.extra).ok();
        }
        if self.batch.is_empty() {
            return;
        }
        // (With the server full, a room whose owner is over quota keeps its changes in memory unsaved.)
        if self.store.full() && self.owner_over_quota().await {
            return;
        }
        self.batch.next_seq = self.next_seq;
        let b = std::mem::take(&mut self.batch);
        let (db, id) = (self.db.clone(), self.id.clone());
        let r = tokio::task::spawn_blocking(move || {
            let r = db.save(&id, &b);
            (r, b)
        })
        .await;
        match r {
            Ok((Ok(()), _)) => {}
            Ok((Err(e), b)) => {
                eprintln!("roomd: room {}: save failed ({e}); trying again", self.id);
                self.batch = b;
            }
            Err(e) => eprintln!("roomd: room {}: save failed ({e})", self.id),
        }
    }

    /// The room's owner keeps more than their quota (asked again after half a minute).
    async fn owner_over_quota(&mut self) -> bool {
        if let Some((at, over)) = self.quota_seen
            && at.elapsed() < Duration::from_secs(30)
        {
            return over;
        }
        let (db, id, quota) = (self.db.clone(), self.id.clone(), self.store.quota);
        let over = tokio::task::spawn_blocking(move || -> rusqlite::Result<bool> {
            let Some(owner) = db.room(&id)?.and_then(|r| r.owner) else { return Ok(false) };
            Ok(db.usage(owner)? > quota)
        })
        .await
        .ok()
        .and_then(Result::ok)
        .unwrap_or(false);
        if over && !self.quota_seen.is_some_and(|q| q.1) {
            eprintln!("roomd: room {}: not saved (the server is full and its owner is over quota)", self.id);
        }
        self.quota_seen = Some((Instant::now(), over));
        over
    }

    fn close_all(&mut self) {
        for c in self.conns.values() {
            let _ = c.tx.try_send(Out::Close);
        }
        self.conns.clear();
    }
}

/// Runs a room until it is empty for a while (or the server stops): loads it, then handles its
/// inbox one command at a time and writes what changed about once a second.
pub async fn run(id: String, db: Arc<Db>, registry: Registry, dropped: Arc<AtomicU64>, store: Arc<Store>, mut rx: mpsc::Receiver<Cmd>) {
    let (db2, id2) = (db.clone(), id.clone());
    let loaded = tokio::task::spawn_blocking(move || Ok::<_, rusqlite::Error>((db2.room_key(&id2)?, db2.load(&id2)?, db2.seats(&id2)?))).await;
    let (key_hash, loaded, seats) = match loaded {
        Ok(Ok((Some(k), l, seats))) => (k, l, seats),
        other => {
            if let Ok(Err(e)) = other {
                eprintln!("roomd: room {id}: load failed ({e})");
            }
            let mut rooms = lock(&registry);
            rooms.map.remove(&id);
            drop(rooms);
            while let Ok(cmd) = rx.try_recv() {
                match cmd {
                    Cmd::Join { tx, .. } => drop(tx.try_send(Out::Close)),
                    Cmd::Shutdown { done } | Cmd::Delete { done } => drop(done.send(())),
                    _ => {}
                }
            }
            return;
        }
    };
    let parse = |s: &str| serde_json::from_str::<Value>(s).unwrap_or(Value::Null);
    let snap = loaded.snapshot.map(|p| Snap {
        seq: p.seq,
        world: parse(&p.world),
        state: parse(&p.state),
        extra: match parse(&p.extra) {
            Value::Object(o) => o,
            _ => Map::new(),
        },
    });
    let ops: Vec<(u64, Value)> = loaded.ops.iter().map(|(s, o)| (*s, parse(o))).collect();
    let mut shown = snap.as_ref().map_or_else(HashSet::new, |s| filter::shown_tokens(&s.state));
    for (_, op) in &ops {
        filter::op_for_players(op, &mut shown);
    }
    let mut tokens = snap.as_ref().map_or_else(Map::new, |s| filter::tokens_of(&s.state));
    for (_, op) in &ops {
        filter::track_tokens(op, &mut tokens);
    }
    let op_bytes = loaded.ops.iter().map(|(_, o)| o.len()).sum();
    let mut room = Room {
        id,
        key_hash,
        db,
        dropped,
        store,
        quota_seen: None,
        conns: HashMap::new(),
        snap,
        ops,
        op_bytes,
        shown,
        tokens,
        next_seq: loaded.next_seq,
        batch: Batch::default(),
        extra_dirty: false,
        flush_now: false,
        asked: None,
        kick: Vec::new(),
        kicked: seats.into_iter().filter(|s| s.kicked).map(|s| s.id).collect(),
    };
    let mut tick = tokio::time::interval(Duration::from_secs(1));
    let mut empty_since = Some(Instant::now());
    loop {
        tokio::select! {
            cmd = rx.recv() => match cmd {
                Some(Cmd::Shutdown { done }) => {
                    room.flush().await;
                    room.close_all();
                    let _ = done.send(());
                    return;
                }
                Some(Cmd::Delete { done }) => {
                    // (The registry no longer has it: whoever deleted it took it out.)
                    room.close_all();
                    let _ = done.send(());
                    return;
                }
                Some(cmd) => room.handle(cmd),
                None => {
                    room.flush().await;
                    return;
                }
            },
            _ = tick.tick() => {
                room.flush().await;
                room.maybe_compact();
                if room.conns.is_empty() && empty_since.is_some_and(|t| t.elapsed() >= IDLE) {
                    let mut rooms = lock(&registry);
                    if rx.is_empty() {
                        rooms.map.remove(&room.id);
                        return;
                    }
                }
            }
        }
        if room.flush_now {
            room.flush().await;
        }
        if room.conns.is_empty() {
            empty_since.get_or_insert_with(Instant::now);
        } else {
            empty_since = None;
        }
    }
}
