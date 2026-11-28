//! Rooms on disk: one SQLite file (`roomd.sqlite` in the data folder). Writes come in batches (a
//! room flushes about once a second), in WAL mode without a sync per commit.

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
";

impl Db {
    pub fn open(dir: &Path) -> rusqlite::Result<Db> {
        let _ = std::fs::create_dir_all(dir);
        let conn = Connection::open(dir.join("roomd.sqlite"))?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.execute_batch(SCHEMA)?;
        Ok(Db { conn: Mutex::new(conn) })
    }

    fn conn(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn create_room(&self, id: &str, key_hash: &[u8], created: i64) -> rusqlite::Result<()> {
        self.conn()
            .execute("INSERT INTO rooms (id, key_hash, created) VALUES (?1, ?2, ?3)", params![id, key_hash, created])?;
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
        tx.execute("UPDATE rooms SET next_seq = ?2 WHERE id = ?1", params![id, b.next_seq])?;
        tx.commit()
    }
}
