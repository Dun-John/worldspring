//! Rooms on disk: one SQLite file (`roomd.sqlite` in the data folder). Play writes come in batches
//! (a room flushes about once a second), in WAL mode without a sync per commit. Also the accounts:
//! users, sessions (token hashes), players' seats, and settings (the admin password's hash).
//! Migrations only add tables and columns, so older data folders open as they are.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::{Connection, OptionalExtension, params};

pub struct Db {
    conn: Mutex<Connection>,
}

/// A room's stored play: the GM's last snapshot in parts (the world file, the play state, and the
/// rest of the message as one object) and the ops since, in order.
#[derive(Default)]
pub struct Loaded {
    pub snapshot: Option<Parts>,
    pub ops: Vec<(u64, String)>,
    pub next_seq: u64,
}

pub struct Parts {
    /// The last op's seq when the snapshot was taken.
    pub seq: u64,
    pub world: String,
    pub state: String,
    pub extra: String,
}

/// What a room wrote since its last flush.
#[derive(Default)]
pub struct Batch {
    /// A new snapshot (the op log starts again after it).
    pub snapshot: Option<Parts>,
    /// The stored snapshot's world, or its other fields, changed (without a new snapshot).
    pub world: Option<String>,
    pub extra: Option<String>,
    pub ops: Vec<(u64, String)>,
    pub next_seq: u64,
}

impl Batch {
    pub fn is_empty(&self) -> bool {
        self.snapshot.is_none() && self.world.is_none() && self.extra.is_none() && self.ops.is_empty()
    }
}

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, key_hash BLOB NOT NULL, created INTEGER NOT NULL, next_seq INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS snapshots (room TEXT PRIMARY KEY, seq INTEGER NOT NULL, world TEXT NOT NULL, state TEXT NOT NULL, extra TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ops (room TEXT NOT NULL, seq INTEGER NOT NULL, op TEXT NOT NULL, PRIMARY KEY (room, seq)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, provider TEXT NOT NULL, subject TEXT NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE (provider, subject));
CREATE TABLE IF NOT EXISTS sessions (hash BLOB PRIMARY KEY, user INTEGER NOT NULL, expires INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, room TEXT NOT NULL, name TEXT NOT NULL, token_hash BLOB NOT NULL, created INTEGER NOT NULL, kicked INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS players_room ON players (room);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
";

/// Columns added to `rooms` since the first version: the owner (a user id; none for rooms made by
/// the command line), a name, and the hash of the invite secret.
const ROOM_COLUMNS: [(&str, &str); 3] = [("owner", "INTEGER"), ("name", "TEXT NOT NULL DEFAULT ''"), ("invite_hash", "BLOB")];

/// A room as its owner lists it.
pub struct RoomRow {
    pub id: String,
    pub owner: Option<i64>,
    pub name: String,
    pub created: i64,
}

/// A player's seat in a room.
pub struct Seat {
    pub id: String,
    pub room: String,
    pub name: String,
    pub token_hash: Vec<u8>,
    pub created: i64,
    pub kicked: bool,
}

pub struct User {
    pub id: i64,
    pub provider: String,
    pub name: String,
}

impl Db {
    pub fn open(dir: &Path) -> rusqlite::Result<Db> {
        let _ = std::fs::create_dir_all(dir);
        let conn = Connection::open(dir.join("roomd.sqlite"))?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.execute_batch(SCHEMA)?;
        let have: Vec<String> = conn.prepare("PRAGMA table_info(rooms)")?.query_map([], |r| r.get(1))?.collect::<rusqlite::Result<_>>()?;
        for (col, ty) in ROOM_COLUMNS {
            if !have.iter().any(|h| h == col) {
                conn.execute_batch(&format!("ALTER TABLE rooms ADD COLUMN {col} {ty}"))?;
            }
        }
        conn.execute_batch("CREATE INDEX IF NOT EXISTS rooms_owner ON rooms (owner)")?;
        Ok(Db { conn: Mutex::new(conn) })
    }

    fn conn(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn create_room(&self, id: &str, key_hash: &[u8], invite_hash: &[u8], owner: Option<i64>, name: &str, created: i64) -> rusqlite::Result<()> {
        self.conn().execute(
            "INSERT INTO rooms (id, key_hash, invite_hash, owner, name, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, key_hash, invite_hash, owner, name, created],
        )?;
        Ok(())
    }

    pub fn room(&self, id: &str) -> rusqlite::Result<Option<RoomRow>> {
        self.conn()
            .query_row("SELECT id, owner, name, created FROM rooms WHERE id = ?1", [id], |r| {
                Ok(RoomRow {
                    id: r.get(0)?,
                    owner: r.get(1)?,
                    name: r.get(2)?,
                    created: r.get(3)?,
                })
            })
            .optional()
    }

    /// The `hash` of the world in the room's stored snapshot (None: no snapshot, or none stamped).
    pub fn snapshot_hash(&self, id: &str) -> Option<String> {
        let extra: String = self.conn().query_row("SELECT extra FROM snapshots WHERE room = ?1", [id], |r| r.get(0)).optional().ok()??;
        let v: serde_json::Value = serde_json::from_str(&extra).ok()?;
        v.get("hash")?.as_str().map(str::to_string)
    }

    pub fn rooms_of(&self, owner: i64) -> rusqlite::Result<Vec<RoomRow>> {
        let c = self.conn();
        let mut q = c.prepare("SELECT id, owner, name, created FROM rooms WHERE owner = ?1 ORDER BY created, id")?;
        q.query_map([owner], |r| {
            Ok(RoomRow {
                id: r.get(0)?,
                owner: r.get(1)?,
                name: r.get(2)?,
                created: r.get(3)?,
            })
        })?
        .collect()
    }

    /// Removes a room and everything in it.
    pub fn delete_room(&self, id: &str) -> rusqlite::Result<()> {
        let mut c = self.conn();
        let tx = c.transaction()?;
        for t in ["DELETE FROM ops WHERE room = ?1", "DELETE FROM snapshots WHERE room = ?1", "DELETE FROM players WHERE room = ?1", "DELETE FROM rooms WHERE id = ?1"] {
            tx.execute(t, [id])?;
        }
        tx.commit()
    }

    /// The room's invite secret hash (None: no such room, or no invite yet).
    pub fn invite_hash(&self, room: &str) -> rusqlite::Result<Option<Vec<u8>>> {
        Ok(self.conn().query_row("SELECT invite_hash FROM rooms WHERE id = ?1", [room], |r| r.get(0)).optional()?.flatten())
    }

    pub fn set_invite(&self, room: &str, hash: &[u8]) -> rusqlite::Result<()> {
        self.conn().execute("UPDATE rooms SET invite_hash = ?2 WHERE id = ?1", params![room, hash])?;
        Ok(())
    }

    pub fn add_seat(&self, s: &Seat) -> rusqlite::Result<()> {
        self.conn().execute(
            "INSERT INTO players (id, room, name, token_hash, created, kicked) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![s.id, s.room, s.name, s.token_hash, s.created, s.kicked],
        )?;
        Ok(())
    }

    fn seat_row(r: &rusqlite::Row) -> rusqlite::Result<Seat> {
        Ok(Seat {
            id: r.get(0)?,
            room: r.get(1)?,
            name: r.get(2)?,
            token_hash: r.get(3)?,
            created: r.get(4)?,
            kicked: r.get(5)?,
        })
    }

    pub fn seat(&self, id: &str) -> rusqlite::Result<Option<Seat>> {
        self.conn()
            .query_row("SELECT id, room, name, token_hash, created, kicked FROM players WHERE id = ?1", [id], Self::seat_row)
            .optional()
    }

    pub fn seats(&self, room: &str) -> rusqlite::Result<Vec<Seat>> {
        let c = self.conn();
        let mut q = c.prepare("SELECT id, room, name, token_hash, created, kicked FROM players WHERE room = ?1 ORDER BY created, id")?;
        q.query_map([room], Self::seat_row)?.collect()
    }

    /// Marks a seat kicked; false: no such seat in that room.
    pub fn kick(&self, room: &str, player: &str) -> rusqlite::Result<bool> {
        Ok(self.conn().execute("UPDATE players SET kicked = 1 WHERE room = ?1 AND id = ?2", [room, player])? > 0)
    }

    /// The user with this provider and subject (made, or its name brought up to date).
    pub fn upsert_user(&self, provider: &str, subject: &str, name: &str, now: i64) -> rusqlite::Result<i64> {
        self.conn().query_row(
            "INSERT INTO users (provider, subject, name, created) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT (provider, subject) DO UPDATE SET name = excluded.name RETURNING id",
            params![provider, subject, name, now],
            |r| r.get(0),
        )
    }

    pub fn user(&self, id: i64) -> rusqlite::Result<Option<User>> {
        self.conn()
            .query_row("SELECT id, provider, name FROM users WHERE id = ?1", [id], |r| {
                Ok(User {
                    id: r.get(0)?,
                    provider: r.get(1)?,
                    name: r.get(2)?,
                })
            })
            .optional()
    }

    /// Stores a session (and drops the expired ones).
    pub fn add_session(&self, hash: &[u8], user: i64, expires: i64, now: i64) -> rusqlite::Result<()> {
        let c = self.conn();
        c.execute("DELETE FROM sessions WHERE expires <= ?1", [now])?;
        c.execute("INSERT INTO sessions (hash, user, expires) VALUES (?1, ?2, ?3)", params![hash, user, expires])?;
        Ok(())
    }

    /// The session's user and expiry, if it hasn't expired.
    pub fn session(&self, hash: &[u8], now: i64) -> rusqlite::Result<Option<(i64, i64)>> {
        self.conn()
            .query_row("SELECT user, expires FROM sessions WHERE hash = ?1 AND expires > ?2", params![hash, now], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()
    }

    pub fn touch_session(&self, hash: &[u8], expires: i64) -> rusqlite::Result<()> {
        self.conn().execute("UPDATE sessions SET expires = ?2 WHERE hash = ?1", params![hash, expires])?;
        Ok(())
    }

    pub fn delete_session(&self, hash: &[u8]) -> rusqlite::Result<()> {
        self.conn().execute("DELETE FROM sessions WHERE hash = ?1", [hash])?;
        Ok(())
    }

    pub fn setting(&self, k: &str) -> rusqlite::Result<Option<String>> {
        self.conn().query_row("SELECT v FROM settings WHERE k = ?1", [k], |r| r.get(0)).optional()
    }

    pub fn set_setting(&self, k: &str, v: &str) -> rusqlite::Result<()> {
        self.conn().execute("INSERT OR REPLACE INTO settings (k, v) VALUES (?1, ?2)", [k, v])?;
        Ok(())
    }

    /// A room's GM key hash (None: no such room).
    pub fn room_key(&self, id: &str) -> rusqlite::Result<Option<Vec<u8>>> {
        self.conn().query_row("SELECT key_hash FROM rooms WHERE id = ?1", [id], |r| r.get(0)).optional()
    }

    pub fn load(&self, id: &str) -> rusqlite::Result<Loaded> {
        let c = self.conn();
        let next: u64 = c.query_row("SELECT next_seq FROM rooms WHERE id = ?1", [id], |r| r.get(0)).optional()?.unwrap_or(1);
        let snapshot = c
            .query_row("SELECT seq, world, state, extra FROM snapshots WHERE room = ?1", [id], |r| {
                Ok(Parts {
                    seq: r.get(0)?,
                    world: r.get(1)?,
                    state: r.get(2)?,
                    extra: r.get(3)?,
                })
            })
            .optional()?;
        let mut q = c.prepare("SELECT seq, op FROM ops WHERE room = ?1 ORDER BY seq")?;
        let ops = q
            .query_map([id], |r| Ok((r.get::<_, u64>(0)?, r.get::<_, String>(1)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let last = ops.last().map_or(0, |o| o.0).max(snapshot.as_ref().map_or(0, |s| s.seq));
        Ok(Loaded {
            snapshot,
            ops,
            next_seq: next.max(last + 1),
        })
    }

    pub fn save(&self, id: &str, b: &Batch) -> rusqlite::Result<()> {
        let mut c = self.conn();
        let tx = c.transaction()?;
        // (A room deleted while it was live writes nothing: the transaction is dropped.)
        if tx.execute("UPDATE rooms SET next_seq = ?2 WHERE id = ?1", params![id, b.next_seq])? == 0 {
            return Ok(());
        }
        if let Some(s) = &b.snapshot {
            tx.execute("DELETE FROM ops WHERE room = ?1", [id])?;
            tx.execute(
                "INSERT OR REPLACE INTO snapshots (room, seq, world, state, extra) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![id, s.seq, s.world, s.state, s.extra],
            )?;
        }
        if let Some(w) = &b.world {
            tx.execute("UPDATE snapshots SET world = ?2 WHERE room = ?1", params![id, w])?;
        }
        if let Some(e) = &b.extra {
            tx.execute("UPDATE snapshots SET extra = ?2 WHERE room = ?1", params![id, e])?;
        }
        {
            let mut ins = tx.prepare_cached("INSERT OR REPLACE INTO ops (room, seq, op) VALUES (?1, ?2, ?3)")?;
            for (seq, op) in &b.ops {
                ins.execute(params![id, seq, op])?;
            }
        }
        tx.commit()
    }
}
