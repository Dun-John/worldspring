// The play table (tokens, fog, doors, shapes, play settings) of a world in the signed-in account, kept
// with it on the server, so another device that opens the world finds the game as it was left. This
// browser keeps its own copy as always (`play/session.ts`); a change here goes to the account a moment
// later, and the account's copy is asked for when the world is opened, linked again, or the page is
// shown again. Changed on both sides: the user picks one. A game hosted from this tab keeps the table
// instead (the room has it), and a players' window never syncs.
import { untrack } from 'svelte';
import type { PlayController } from '../play/controller';
import { decodeMsg, encodeMsg } from '../play/channel';
import { localImage, loadTableSync, saveTableSync, type TableSync } from '../play/session';
import { hasSession, normalize, type PlayState } from '../play/state';
import { serverShareImages } from '../world/assets';
import { sameWorld } from '../world/world';
import { call, online, spaceError } from './online.svelte';
import { sessionLost } from './rooms.svelte';
import { account } from './saveStatus.svelte';
import { server } from './worlds.svelte';

/** How long after the last change the table is sent. */
const AFTER_MS = 2000;
const RETRY_MS = 5000;
const RETRY_MAX_MS = 60000;
/** The largest table sent as the page goes, in bytes (a browser takes ~64 KB then). */
const PAGEHIDE_MAX = 48000;

/** The question asked when the table changed both here and on another device (App shows it). */
export const tableAsk = $state<{ choose: ((keep: boolean) => void) | null }>({ choose: null });

let play: PlayController | null = null;
/** The record of the world followed now (its server id), as loaded or last noted. */
let cur: { id: string; rec: TableSync } | null = null;
/** The linked world, account and table last checked (empty: none could sync). */
let lastKey = '';
let timer: ReturnType<typeof setTimeout> | null = null;
let flight: Promise<void> | null = null;
let again = false;
let wait = 0;
/** Changes made here so far (one sent is the one measured). */
let changes = 0;
/** The world whose table isn't sent any more until it is linked again (the account's space is full). */
let held: string | null = null;
let asking = false;

/** The linked world is the one played here. */
function linkedHere(): boolean {
  const l = server.link;
  const w = play?.worldFile;
  return !!l && !!w && !!play!.worldKey && sameWorld(l.base, w);
}
/** The table can be synced now: signed in to the world's account, its table played here, no game hosted. */
function able(): boolean {
  const l = server.link;
  return !!play && !!online.user && !!l && l.user === online.user.id && !play.hosting && !server.room && !account.busy && linkedHere();
}

async function record(id: string, user: string): Promise<TableSync> {
  if (cur?.id === id && cur.rec.user === user) return cur.rec;
  const r = await loadTableSync(id);
  // (None yet: what is here counts as unsent, if anything.)
  const rec = r && r.user === user ? r : { user, rev: 0, dirty: !!play && hasSession(play.table), pics: [] };
  cur = { id, rec };
  return rec;
}
function note(id: string, rec: TableSync) {
  if (cur?.id === id) cur.rec = rec;
  void saveTableSync(id, rec);
}

/** The table as it travels (byte arrays as `$r8`/`$u8`). */
const wire = (s: PlayState): unknown => JSON.parse(encodeMsg(s));
/** JSON with sorted keys (the server gives back its own key order). */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canon(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}
const pictures = (s: PlayState) => Object.values(s.tokens).flatMap((t) => (t.image ? [t.image] : []));

function schedule(ms: number) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void push();
  }, ms);
}
function cancel() {
  if (timer) clearTimeout(timer);
  timer = null;
}

/** The table changed here (the controller, after each change). */
function changed() {
  changes++;
  const l = server.link;
  if (!l || !l.user || !linkedHere()) return;
  // (Noted even signed out or while hosting: sent once it can be.)
  if (cur?.id !== l.id || !cur.rec.dirty || cur.rec.user !== l.user) {
    const id = l.id;
    void record(id, l.user).then((rec) => {
      if (!rec.dirty) note(id, { ...rec, dirty: true });
    });
  }
  if (!able() || held === l.id) return;
  account.table = true;
  schedule(AFTER_MS);
}

/** Send the table to the account (over the revision last seen). */
async function push(): Promise<void> {
  cancel();
  if (flight) return void (again = true);
  if (!able() || asking) return;
  const l = server.link!;
  if (held === l.id) return;
  const user = online.user!.id;
  flight = (async () => {
    try {
      const rec = await record(l.id, user);
      if (!rec.dirty) return void (account.table = false);
      const state = play!.table;
      const made = changes;
      const body = wire(state);
      // (The pictures it names go first: those added before signing in weren't sent.)
      const pics = await serverShareImages(pictures(state), new Set(rec.pics), localImage);
      if (server.link?.id !== l.id || !able()) return;
      let r: { revision: number };
      try {
        r = await call<{ revision: number }>('PUT', `api/worlds/${l.id}/table`, { table: body, base_revision: rec.rev });
      } catch (e) {
        const x = e as { status?: number; body?: { revision?: number; table?: unknown; error?: string } | null };
        const s = x.status;
        if (s === 409 && typeof x.body?.revision === 'number') return void differs(l.id, x.body.revision, x.body.table ?? null, true);
        if (s === 401) return void sessionLost();
        // (Not this account's, or gone: the world's own save finds out.)
        if (s === 404 || s === 403) return void (account.table = false);
        if (s === 413 || s === 507) {
          held = l.id;
          account.table = false;
          online.notice = s === 413 && x.body?.error !== 'quota' ? 'This game’s table is too big to keep in your account. It stays in this browser.' : `${spaceError(s)} This game’s table stays in this browser for now.`;
          return;
        }
        if (s !== undefined && s >= 400 && s < 500) return void (account.table = false);
        wait = Math.min(wait ? wait * 2 : RETRY_MS, RETRY_MAX_MS);
        schedule(wait);
        return;
      }
      wait = 0;
      // (Changed again meanwhile: sent next.)
      const dirty = changes !== made;
      note(l.id, { user, rev: r.revision, dirty, pics });
      account.table = dirty;
      account.savedAt = Date.now();
      if (dirty) schedule(AFTER_MS);
    } finally {
      flight = null;
      if (again) {
        again = false;
        if (!timer) schedule(AFTER_MS);
      }
    }
  })();
  await flight;
}

/** The account's table for world `id` is at `rev` (`table`), not the one this browser last synced:
 * taken here if nothing changed here since, else the user picks. `conflict`: a send was refused. */
async function differs(id: string, rev: number, table: unknown, conflict = false) {
  if (!play || server.link?.id !== id || !online.user) return;
  const user = online.user.id;
  const rec = await record(id, user);
  const here = play.table;
  if (!table) {
    // (The account has none: this one goes, if there is anything to send.)
    const dirty = rec.dirty || hasSession(here);
    note(id, { ...rec, rev, dirty });
    if (dirty && able()) {
      account.table = true;
      schedule(conflict ? 0 : AFTER_MS);
    }
    return;
  }
  // (The same as here: a send whose answer never came, say.)
  if (canon(table) === canon(wire(here))) {
    note(id, { ...rec, rev, dirty: false });
    account.table = false;
    return;
  }
  // (A change here waiting to be sent counts as unsent.)
  if (!rec.dirty && !timer) return take(id, rev, table);
  if (asking) return;
  asking = true;
  account.table = false;
  cancel();
  const keep = await new Promise<boolean>((choose) => (tableAsk.choose = choose));
  tableAsk.choose = null;
  asking = false;
  if (server.link?.id !== id || online.user?.id !== user) return;
  if (!keep) return take(id, rev, table);
  // Kept: sent over the account's.
  note(id, { ...(await record(id, user)), rev, dirty: true });
  if (able()) {
    account.table = true;
    schedule(0);
  }
}

/** Make the account's table the one played here. */
function take(id: string, rev: number, table: unknown) {
  // (A game hosted since keeps the table.)
  if (!play || play.hosting || server.room || server.link?.id !== id || !linkedHere()) return;
  let state: PlayState;
  try {
    state = normalize(decodeMsg(JSON.stringify(table)));
  } catch (e) {
    console.warn('[table] the account’s table could not be read', e);
    return;
  }
  cancel();
  play.replaceTable(state);
  const rec = cur?.id === id ? cur.rec : null;
  note(id, { user: online.user!.id, rev, dirty: false, pics: rec?.pics ?? [] });
  account.table = false;
}

/** Ask the account for the table of the world played here. */
async function pull() {
  if (!able() || asking) return;
  const id = server.link!.id;
  const user = online.user!.id;
  let r: { table: unknown; revision: number };
  try {
    r = await call<{ table: unknown; revision: number }>('GET', `api/worlds/${id}/table`);
  } catch (e) {
    if ((e as { status?: number }).status === 401) sessionLost();
    return;
  }
  if (!able() || server.link?.id !== id || online.user?.id !== user) return;
  const rec = await record(id, user);
  if (r.revision === rec.rev) {
    if (rec.dirty && held !== id) {
      account.table = true;
      schedule(AFTER_MS);
    }
    return;
  }
  await differs(id, r.revision, r.table);
}

/** Follows the linked world, the account and the table played: a world that can sync now is asked for. */
function check() {
  const key = able() ? `${online.user!.id}|${server.link!.id}|${play!.worldKey}` : '';
  if (key === lastKey) return;
  lastKey = key;
  held = null;
  wait = 0;
  cancel();
  account.table = false;
  if (key) void pull();
}

/** The DM's controller (App): its table syncs with the account's copy of the world. */
export function attachTable(p: PlayController) {
  play = p;
  p.onTable = changed;
  p.onTableWorld = check;
  $effect.root(() => {
    $effect(() => {
      // (Followed: who is signed in, the linked world, the hosted game, and the world shown.)
      void online.user;
      void server.link;
      void server.room;
      void account.world;
      void account.busy;
      untrack(check);
    });
  });
  // The page hidden: sent now. Shown again: asked for (another device may have played). The page
  // going: a small table sent as it goes (its answer never comes: the next page finds it the same).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (timer) void push();
    } else if (!flight && !timer) void pull();
  });
  window.addEventListener('pagehide', () => {
    if (flight || !timer || !able() || !cur || cur.id !== server.link!.id || held === cur.id) return;
    const body = JSON.stringify({ table: wire(play!.table), base_revision: cur.rec.rev });
    if (new Blob([body]).size > PAGEHIDE_MAX) return;
    try {
      void fetch(`${location.origin}/api/worlds/${cur.id}/table`, { method: 'PUT', keepalive: true, credentials: 'same-origin', headers: { 'X-Requested-With': 'roomd', 'Content-Type': 'application/json' }, body }).catch(() => {});
    } catch {
      /* the next page sends it */
    }
  });
}
