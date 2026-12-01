//! Rooms on disk: one SQLite file (`roomd.sqlite` in the data folder). Play writes come in batches
//! (a room flushes about once a second), in WAL mode without a sync per commit. Also the accounts:
//! users, sessions (token hashes), players' seats, and settings (the admin password's hash). And the
//! users' worlds (world files with a revision) and pictures (`assets`: their files are on disk).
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
    /// The generator version of the world just stored (`gen_version`), if it has one.
    pub version: Option<i64>,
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
CREATE TABLE IF NOT EXISTS worlds (id TEXT PRIMARY KEY, owner INTEGER NOT NULL, name TEXT NOT NULL, gen INTEGER NOT NULL, file TEXT NOT NULL, revision INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS worlds_owner ON worlds (owner);
CREATE TABLE IF NOT EXISTS world_tables (world TEXT PRIMARY KEY, owner INTEGER NOT NULL, state TEXT NOT NULL, revision INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS world_tables_owner ON world_tables (owner);
CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, size INTEGER NOT NULL, mime TEXT NOT NULL, created INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS asset_owners (asset TEXT NOT NULL, user INTEGER NOT NULL, PRIMARY KEY (asset, user)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS asset_owners_user ON asset_owners (user);
";

/// The largest world file stored (bytes); a room's bigger world is not copied to its world.
pub const MAX_WORLD: usize = 16 << 20;

/// Columns added to `rooms` since the first version: the owner (a user id; none for rooms made by
/// the command line), a name, the hash of the invite secret, the world it plays (a `worlds` id; none
/// for older rooms and the command line's) and its generator version (the stored world's).
const ROOM_COLUMNS: [(&str, &str); 5] = [("owner", "INTEGER"), ("name", "TEXT NOT NULL DEFAULT ''"), ("invite_hash", "BLOB"), ("world_id", "TEXT"), ("gen", "INTEGER")];

/// A room as its owner lists it.
pub struct RoomRow {
    pub id: String,
    pub owner: Option<i64>,
    pub name: String,
    pub created: i64,
    pub world_id: Option<String>,
    pub version: Option<i64>,
}

/// A world as its owner lists it.
pub struct WorldRow {
    pub id: String,
    pub owner: i64,
    pub name: String,
    pub version: i64,
    pub revision: i64,
    pub updated: i64,
}

/// What a `put_world` did.
pub enum Put {
    /// Stored as this revision.
    Done(i64),
    /// The base revision isn't the current one: the current revision and file.
    Stale(i64, String),
    Missing,
    /// It would take the user past their quota.
    Quota,
}

/// What an `add_asset` did.
pub enum AddAsset {
    Done,
    /// It would take the user past the quota: what the user's pictures take now (bytes).
    Quota(i64),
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
        conn.execute_batch("CREATE INDEX IF NOT EXISTS rooms_owner ON rooms (owner); CREATE INDEX IF NOT EXISTS rooms_world ON rooms (world_id)")?;
        Ok(Db { conn: Mutex::new(conn) })
    }

    fn conn(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(|e| e.into_inner())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn create_room(&self, id: &str, key_hash: &[u8], invite_hash: &[u8], owner: Option<i64>, name: &str, created: i64, world: Option<(&str, i64)>) -> rusqlite::Result<()> {
        self.conn().execute(
            "INSERT INTO rooms (id, key_hash, invite_hash, owner, name, created, world_id, gen) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![id, key_hash, invite_hash, owner, name, created, world.map(|w| w.0), world.map(|w| w.1)],
        )?;
        Ok(())
    }

    fn room_row(r: &rusqlite::Row) -> rusqlite::Result<RoomRow> {
        Ok(RoomRow {
            id: r.get(0)?,
            owner: r.get(1)?,
            name: r.get(2)?,
            created: r.get(3)?,
            world_id: r.get(4)?,
            version: r.get(5)?,
        })
    }

    pub fn room(&self, id: &str) -> rusqlite::Result<Option<RoomRow>> {
        self.conn().query_row("SELECT id, owner, name, created, world_id, gen FROM rooms WHERE id = ?1", [id], Self::room_row).optional()
    }

    /// The `hash` of the world in the room's stored snapshot (None: no snapshot, or none stamped).
    pub fn snapshot_hash(&self, id: &str) -> Option<String> {
        let extra: String = self.conn().query_row("SELECT extra FROM snapshots WHERE room = ?1", [id], |r| r.get(0)).optional().ok()??;
        let v: serde_json::Value = serde_json::from_str(&extra).ok()?;
        v.get("hash")?.as_str().map(str::to_string)
    }

    pub fn rooms_of(&self, owner: i64) -> rusqlite::Result<Vec<RoomRow>> {
        let c = self.conn();
        let mut q = c.prepare("SELECT id, owner, name, created, world_id, gen FROM rooms WHERE owner = ?1 ORDER BY created, id")?;
        q.query_map([owner], Self::room_row)?.collect()
    }

    /// The owner's rooms bound to a world (their ids).
    pub fn rooms_bound(&self, world: &str, owner: i64) -> rusqlite::Result<Vec<String>> {
        let c = self.conn();
        let mut q = c.prepare("SELECT id FROM rooms WHERE world_id = ?1 AND owner = ?2")?;
        q.query_map(params![world, owner], |r| r.get::<_, String>(0))?.collect()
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

    /// Deletes a user and everything they own: their rooms (play, ops, seats), worlds, sessions and their
    /// claim on pictures. Returns the pictures no one else claims any more (their rows are gone; the caller
    /// removes the files).
    pub fn delete_user(&self, id: i64) -> rusqlite::Result<Vec<String>> {
        let mut c = self.conn();
        let tx = c.transaction()?;
        for t in [
            "DELETE FROM ops WHERE room IN (SELECT id FROM rooms WHERE owner = ?1)",
            "DELETE FROM snapshots WHERE room IN (SELECT id FROM rooms WHERE owner = ?1)",
            "DELETE FROM players WHERE room IN (SELECT id FROM rooms WHERE owner = ?1)",
            "DELETE FROM rooms WHERE owner = ?1",
            "DELETE FROM worlds WHERE owner = ?1",
            "DELETE FROM world_tables WHERE owner = ?1",
            "DELETE FROM sessions WHERE user = ?1",
        ] {
            tx.execute(t, [id])?;
        }
        let mine: Vec<String> = tx.prepare("SELECT asset FROM asset_owners WHERE user = ?1")?.query_map([id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        tx.execute("DELETE FROM asset_owners WHERE user = ?1", [id])?;
        let mut orphans = Vec::new();
        for a in mine {
            if tx.query_row("SELECT 1 FROM asset_owners WHERE asset = ?1", [&a], |_| Ok(())).optional()?.is_none() {
                tx.execute("DELETE FROM assets WHERE id = ?1", [&a])?;
                orphans.push(a);
            }
        }
        tx.execute("DELETE FROM users WHERE id = ?1", [id])?;
        tx.commit()?;
        Ok(orphans)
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
        // (The room's world is its bound world's newest file: a new revision when it changed.)
        if let Some(w) = b.world.as_ref().or(b.snapshot.as_ref().map(|s| &s.world)) {
            if let Some(g) = b.version {
                tx.execute("UPDATE rooms SET gen = ?2 WHERE id = ?1", params![id, g])?;
            }
            if w.len() <= MAX_WORLD {
                tx.execute(
                    "UPDATE worlds SET file = ?2, gen = COALESCE(?3, gen), revision = revision + 1, updated = ?4
                     WHERE id = (SELECT world_id FROM rooms WHERE id = ?1) AND file IS NOT ?2",
                    params![id, w, b.version, crate::now_secs()],
                )?;
            }
        }
        {
            let mut ins = tx.prepare_cached("INSERT OR REPLACE INTO ops (room, seq, op) VALUES (?1, ?2, ?3)")?;
            for (seq, op) in &b.ops {
                ins.execute(params![id, seq, op])?;
            }
        }
        tx.commit()
    }

    fn world_row(r: &rusqlite::Row) -> rusqlite::Result<WorldRow> {
        Ok(WorldRow {
            id: r.get(0)?,
            owner: r.get(1)?,
            name: r.get(2)?,
            version: r.get(3)?,
            revision: r.get(4)?,
            updated: r.get(5)?,
        })
    }

    pub fn worlds_of(&self, owner: i64) -> rusqlite::Result<Vec<WorldRow>> {
        let c = self.conn();
        let mut q = c.prepare("SELECT id, owner, name, gen, revision, updated FROM worlds WHERE owner = ?1 ORDER BY updated DESC, id")?;
        q.query_map([owner], Self::world_row)?.collect()
    }

    /// A world and its file.
    pub fn world(&self, id: &str) -> rusqlite::Result<Option<(WorldRow, String)>> {
        self.conn()
            .query_row("SELECT id, owner, name, gen, revision, updated, file FROM worlds WHERE id = ?1", [id], |r| Ok((Self::world_row(r)?, r.get(6)?)))
            .optional()
    }

    pub fn add_world(&self, w: &WorldRow, file: &str) -> rusqlite::Result<()> {
        self.conn().execute(
            "INSERT INTO worlds (id, owner, name, gen, file, revision, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![w.id, w.owner, w.name, w.version, file, w.revision, w.updated],
        )?;
        Ok(())
    }

    /// Stores the owner's world file over revision `base` (the current one, else `Stale`).
    pub fn put_world(&self, id: &str, owner: i64, file: &str, version: i64, base: i64, now: i64, quota: i64) -> rusqlite::Result<Put> {
        let mut c = self.conn();
        let tx = c.transaction()?;
        let cur: Option<(i64, String)> = tx.query_row("SELECT revision, file FROM worlds WHERE id = ?1 AND owner = ?2", params![id, owner], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        let r = match cur {
            None => Put::Missing,
            Some((rev, file)) if rev != base => Put::Stale(rev, file),
            // (A save that grows the world past the user's quota is refused; one that shrinks it never is.)
            Some((_, old)) if file.len() > old.len() && Self::usage_in(&tx, owner)? + (file.len() - old.len()) as i64 > quota => Put::Quota,
            Some((rev, _)) => {
                tx.execute("UPDATE worlds SET file = ?2, gen = ?3, revision = ?4, updated = ?5 WHERE id = ?1", params![id, file, version, rev + 1, now])?;
                Put::Done(rev + 1)
            }
        };
        tx.commit()?;
        Ok(r)
    }

    /// The owner's world's table (its play state as JSON text, revision, updated); `None`: no such world of
    /// theirs. A world with no table yet has `(None, 0, 0)`.
    pub fn world_table(&self, id: &str, owner: i64) -> rusqlite::Result<Option<(Option<String>, i64, i64)>> {
        let c = self.conn();
        if c.query_row("SELECT 1 FROM worlds WHERE id = ?1 AND owner = ?2", params![id, owner], |_| Ok(())).optional()?.is_none() {
            return Ok(None);
        }
        let t = c.query_row("SELECT state, revision, updated FROM world_tables WHERE world = ?1", [id], |r| Ok((Some(r.get(0)?), r.get(1)?, r.get(2)?))).optional()?;
        Ok(Some(t.unwrap_or((None, 0, 0))))
    }

    /// Stores the owner's world's table over revision `base` (the current one, 0 for none yet, else `Stale`).
    pub fn put_world_table(&self, id: &str, owner: i64, state: &str, base: i64, now: i64, quota: i64) -> rusqlite::Result<Put> {
        let mut c = self.conn();
        let tx = c.transaction()?;
        if tx.query_row("SELECT 1 FROM worlds WHERE id = ?1 AND owner = ?2", params![id, owner], |_| Ok(())).optional()?.is_none() {
            return Ok(Put::Missing);
        }
        let cur: Option<(i64, String)> = tx.query_row("SELECT revision, state FROM world_tables WHERE world = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        let (rev, old) = cur.unwrap_or((0, String::new()));
        let r = if rev != base {
            Put::Stale(rev, old)
        } else if state.len() > old.len() && Self::usage_in(&tx, owner)? + (state.len() - old.len()) as i64 > quota {
            Put::Quota
        } else {
            tx.execute("INSERT OR REPLACE INTO world_tables (world, owner, state, revision, updated) VALUES (?1, ?2, ?3, ?4, ?5)", params![id, owner, state, rev + 1, now])?;
            Put::Done(rev + 1)
        };
        tx.commit()?;
        Ok(r)
    }

    /// Renames the owner's world; false: no such world of theirs.
    pub fn rename_world(&self, id: &str, owner: i64, name: &str, now: i64) -> rusqlite::Result<bool> {
        Ok(self.conn().execute("UPDATE worlds SET name = ?3, updated = ?4 WHERE id = ?1 AND owner = ?2", params![id, owner, name, now])? > 0)
    }

    /// Deletes the owner's world (its rooms keep their play, bound to nothing); false: no such world of theirs.
    pub fn delete_world(&self, id: &str, owner: i64) -> rusqlite::Result<bool> {
        let mut c = self.conn();
        let tx = c.transaction()?;
        let n = tx.execute("DELETE FROM worlds WHERE id = ?1 AND owner = ?2", params![id, owner])?;
        if n > 0 {
            tx.execute("DELETE FROM world_tables WHERE world = ?1", [id])?;
        }
        tx.execute("UPDATE rooms SET world_id = NULL WHERE world_id = ?1", [id])?;
        tx.commit()?;
        Ok(n > 0)
    }

    /// A stored picture's size and media type.
    pub fn asset(&self, id: &str) -> rusqlite::Result<Option<(i64, String)>> {
        self.conn().query_row("SELECT size, mime FROM assets WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?))).optional()
    }

    /// The user uploaded this picture.
    pub fn asset_owned(&self, id: &str, user: i64) -> rusqlite::Result<bool> {
        Ok(self.conn().query_row("SELECT 1 FROM asset_owners WHERE asset = ?1 AND user = ?2", params![id, user], |_| Ok(())).optional()?.is_some())
    }

    /// What the user keeps on the server (bytes): their pictures (each distinct one once), saved worlds and
    /// their rooms' stored play (snapshots and ops). `octet_length` reads only the record headers.
    pub fn usage(&self, user: i64) -> rusqlite::Result<i64> {
        Self::usage_in(&self.conn(), user)
    }

    fn usage_in(c: &Connection, user: i64) -> rusqlite::Result<i64> {
        c.query_row(
            "SELECT (SELECT COALESCE(SUM(a.size), 0) FROM asset_owners o JOIN assets a ON a.id = o.asset WHERE o.user = ?1)
                  + (SELECT COALESCE(SUM(octet_length(file)), 0) FROM worlds WHERE owner = ?1)
                  + (SELECT COALESCE(SUM(octet_length(state)), 0) FROM world_tables WHERE owner = ?1)
                  + (SELECT COALESCE(SUM(octet_length(s.world) + octet_length(s.state) + octet_length(s.extra)), 0) FROM snapshots s JOIN rooms r ON r.id = s.room WHERE r.owner = ?1)
                  + (SELECT COALESCE(SUM(octet_length(p.op)), 0) FROM ops p JOIN rooms r ON r.id = p.room WHERE r.owner = ?1)",
            [user],
            |r| r.get(0),
        )
    }

    /// What the user keeps, by kind (bytes): pictures, saved worlds (with their tables), games (their rooms' play). The three add
    /// up to `usage`.
    pub fn usage_parts(&self, user: i64) -> rusqlite::Result<(i64, i64, i64)> {
        self.conn().query_row(
            "SELECT (SELECT COALESCE(SUM(a.size), 0) FROM asset_owners o JOIN assets a ON a.id = o.asset WHERE o.user = ?1),
                    (SELECT COALESCE(SUM(octet_length(file)), 0) FROM worlds WHERE owner = ?1) + (SELECT COALESCE(SUM(octet_length(state)), 0) FROM world_tables WHERE owner = ?1),
                    (SELECT COALESCE(SUM(octet_length(s.world) + octet_length(s.state) + octet_length(s.extra)), 0) FROM snapshots s JOIN rooms r ON r.id = s.room WHERE r.owner = ?1)
                  + (SELECT COALESCE(SUM(octet_length(p.op)), 0) FROM ops p JOIN rooms r ON r.id = p.room WHERE r.owner = ?1)",
            [user],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
    }

    /// What the user's pictures take (each distinct one once, bytes).
    pub fn asset_bytes(&self, user: i64) -> rusqlite::Result<i64> {
        self.conn().query_row("SELECT COALESCE(SUM(a.size), 0) FROM asset_owners o JOIN assets a ON a.id = o.asset WHERE o.user = ?1", [user], |r| r.get(0))
    }

    /// Counts a picture (stored on disk already) among the user's, within `quota` bytes (`usage`).
    pub fn add_asset(&self, id: &str, user: i64, size: i64, mime: &str, quota: i64, now: i64) -> rusqlite::Result<AddAsset> {
        let mut c = self.conn();
        let tx = c.transaction()?;
        if tx.query_row("SELECT 1 FROM asset_owners WHERE asset = ?1 AND user = ?2", params![id, user], |_| Ok(())).optional()?.is_some() {
            return Ok(AddAsset::Done);
        }
        let used = Self::usage_in(&tx, user)?;
        if used + size > quota {
            return Ok(AddAsset::Quota(used));
        }
        tx.execute("INSERT OR IGNORE INTO assets (id, size, mime, created) VALUES (?1, ?2, ?3, ?4)", params![id, size, mime, now])?;
        tx.execute("INSERT INTO asset_owners (asset, user) VALUES (?1, ?2)", params![id, user])?;
        tx.commit()?;
        Ok(AddAsset::Done)
    }
}
