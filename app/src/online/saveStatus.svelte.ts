// Where the open world's changes are kept, said in one place (World › Library, the chip on the map,
// Play's Online menu), and the account's copy kept up with them: a world that is in the signed-in
// account (`server.link`) is saved there by itself a few seconds after each change, while this
// browser keeps its own copy as always (App's `saveEdits`). A game hosted from it keeps it instead.
import { untrack } from 'svelte';
import type { WorldFile } from '../gen/protocol';
import { diffEdits } from '../sync/ops';
import { sameWorld } from '../world/world';
import { online, refreshStorage, spaceError } from './online.svelte';
import { sessionLost } from './rooms.svelte';
import { fetchServerWorld, hooks, pushToServer, relink, saveToServer, server } from './worlds.svelte';

/** `local`: signed out (or no accounts here), the world only in this browser; `offer`: signed in, the
 * world not in the account; `room`: the game hosted from it keeps it. */
export type SaveKind = 'local' | 'offer' | 'saving' | 'saved' | 'room' | 'failed';

/** How long after the last change the account's copy is saved, and after a world becomes the account's
 * one (checked: it may differ). */
const AFTER_MS = 4000;
const CHECK_MS = 400;
/** Waits between tries when the account couldn't be reached (doubling up to the most). */
const RETRY_MS = 5000;
const RETRY_MAX_MS = 60000;
/** The account's space is asked for again after a save at most this often. */
const STORAGE_EVERY_MS = 30000;
/** What a reload needs to find the open world's account copy again (this browser's storage). */
const RECORD = 'ws-account-world';
/** The largest save sent as the page goes (a browser takes ~64 KB then). */
const PAGEHIDE_MAX = 48000;

class AccountSave {
  /** The world open now and whether it is still being made (App sets them). */
  world = $state.raw<WorldFile | null>(null);
  busy = $state(true);
  /** Changes here the account's copy doesn't have yet (as far as is known). */
  dirty = $state(false);
  saving = $state(false);
  /** When the account's copy last matched this browser's (ms). */
  savedAt = $state.raw<number | null>(null);
  /** Why the last save failed, in a few words, and the whole of it (empty: it didn't). */
  error = $state('');
  detail = $state('');
  /** Saving waits for Retry (the space is full, or both copies changed). */
  held = $state(false);

  /** The open world is the account's one. */
  here = $derived(!!online.user && !!server.link && !!this.world && sameWorld(server.link.base, this.world));
  kind = $derived.by<SaveKind>(() => {
    if (!online.user) return 'local';
    if (!this.here) return 'offer';
    if (server.room) return 'room';
    if (this.error) return 'failed';
    return this.saving || this.dirty ? 'saving' : 'saved';
  });
}
export const account = new AccountSave();

/** The open world changed, or another opened (App, on every change). */
export function trackWorld(w: WorldFile, busy: boolean) {
  account.world = w;
  account.busy = busy;
}
/** The open world autosaves to the account (App's "kept only in this browser" reminder isn't for it). */
export const savesToAccount = () => account.here && !server.room;

/** "just now", "5 min ago", "at 14:05". */
export function savedWhen(at: number, now = Date.now()): string {
  const s = (now - at) / 1000;
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  return `at ${new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

/** What the status says: its icon, a few words for the chip, the line, the tooltip, and its button. */
export interface SaveWords {
  icon: 'monitor' | 'cloud-up' | 'cloud-check' | 'cloud-alert' | 'pawn';
  short: string;
  text: string;
  tip: string;
  action: 'sign-in' | 'save' | 'retry' | null;
  actionLabel: string;
}
const BROWSER = 'Every change is saved in this browser too, so you can keep working offline.';
export function saveWords(kind: SaveKind, now = Date.now()): SaveWords {
  switch (kind) {
    case 'local':
      return {
        icon: 'monitor',
        short: 'In this browser',
        text: 'Only in this browser',
        tip: online.config
          ? 'This world and its changes are saved only in this browser: clearing its site data loses them. Sign in to keep your worlds in your account.'
          : 'This world and its changes are saved only in this browser: clearing its site data loses them. Download the world file to keep a copy.',
        action: online.config ? 'sign-in' : null,
        actionLabel: 'Sign in',
      };
    case 'offer':
      return {
        icon: 'monitor',
        short: 'In this browser',
        text: 'Only in this browser',
        tip: 'This world and its changes are saved only in this browser: clearing its site data loses them. Save it to your account to keep it there too; from then on every change goes there by itself.',
        action: 'save',
        actionLabel: 'Save to account',
      };
    case 'saving':
      return { icon: 'cloud-up', short: 'Saving…', text: 'Saving to your account…', tip: `This world is in your account: each change is saved there a few seconds after you make it. ${BROWSER}`, action: null, actionLabel: '' };
    case 'saved':
      return {
        icon: 'cloud-check',
        short: 'Saved to account',
        text: account.savedAt ? `Saved to your account · ${savedWhen(account.savedAt, now)}` : 'Saved to your account',
        tip: `This world is in your account: each change is saved there by itself a few seconds after you make it. ${BROWSER}`,
        action: null,
        actionLabel: '',
      };
    case 'room':
      return { icon: 'pawn', short: 'Kept by game', text: 'Kept by the game you’re hosting', tip: `The game you are hosting saves this world to your account as it plays. ${BROWSER}`, action: null, actionLabel: '' };
    case 'failed':
      return { icon: 'cloud-alert', short: 'Not saved', text: account.error, tip: `${account.detail} Your changes are still saved in this browser.`, action: 'retry', actionLabel: account.held ? 'Save' : 'Retry' };
  }
}

// Saving.

let timer: ReturnType<typeof setTimeout> | null = null;
let flight: Promise<void> | null = null;
/** A save was asked for while one was on its way. */
let again = false;
let wait = 0;
let storageAt = 0;
/** The world and account copy last watched. */
let lastWorld: WorldFile | null = null;
let lastLink: string | null = null;

function schedule(ms: number) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void save();
  }, ms);
}
function cancel() {
  if (timer) clearTimeout(timer);
  timer = null;
}
function clearError() {
  account.error = '';
  account.detail = '';
  account.held = false;
  wait = 0;
}

/** The open world can be saved to the account now. */
const able = () => !!online.user && !!server.link && !server.room && !account.busy && !!account.world && sameWorld(server.link.base, account.world);

/** `w` differs from the account's copy. */
function differs(w: WorldFile): boolean {
  const base = server.link!.base;
  return diffEdits(base.edits ?? {}, w.edits ?? {}).length > 0 || JSON.stringify(w.sketch ?? null) !== JSON.stringify(base.sketch ?? null);
}

/** Save the open world's changes to the account now (merging over changes made elsewhere). */
async function save(): Promise<void> {
  cancel();
  if (flight) return void (again = true);
  if (!able() || account.held) return;
  const w = hooks.current();
  if (!w || !server.link || !sameWorld(server.link.base, w)) return;
  if (!differs(w)) {
    account.dirty = false;
    account.savedAt ??= Date.now();
    if (!account.held) clearError();
    return;
  }
  const sentFrom = account.world;
  account.saving = true;
  account.dirty = true;
  flight = (async () => {
    try {
      await pushToServer(w, true);
      account.savedAt = Date.now();
      clearError();
      // (Changes made meanwhile are saved next: the watch has them.)
      account.dirty = account.world !== sentFrom;
      if (Date.now() - storageAt > STORAGE_EVERY_MS) {
        storageAt = Date.now();
        void refreshStorage();
      }
    } catch (e) {
      const s = (e as { status?: number }).status;
      if (s === 401) return void sessionLost();
      if (s === 404 || s === 403) {
        // (Deleted from the account elsewhere: this browser's copy is all there is.)
        forgetRecord();
        server.link = null;
        return;
      }
      const space = spaceError(s);
      if (space) {
        account.error = s === 413 ? 'Not saved to your account: your space is full' : 'Not saved to your account: the server is full';
        account.detail = space;
        account.held = true;
        return;
      }
      wait = Math.min(wait ? wait * 2 : RETRY_MS, RETRY_MAX_MS);
      account.error = 'Not saved to your account yet';
      account.detail = s === undefined || s >= 500 ? 'Your account couldn’t be reached; trying again by itself.' : 'That save did not work; trying again by itself.';
      schedule(wait);
    } finally {
      account.saving = false;
      flight = null;
      if (again) {
        again = false;
        if (!timer) schedule(CHECK_MS);
      }
    }
  })();
  await flight;
}

/** Try the failed save again now (Retry). */
export function retrySave() {
  clearError();
  void save();
}

/** Save the open world to the account as a new world (the first time); returns what went wrong, if
 * anything. From then on it saves there by itself. */
export async function saveToAccount(name?: string): Promise<string> {
  const w = hooks.current();
  if (!w) return 'There is no world open yet.';
  try {
    await saveToServer(w, name?.trim() || `World ${w.seed}`);
    storageAt = Date.now();
    void refreshStorage();
    return '';
  } catch (e) {
    const s = (e as { status?: number }).status;
    if (s === 401) {
      sessionLost();
      return 'You were signed out. Sign in and try again.';
    }
    return spaceError(s) ?? 'That did not work. Try again.';
  }
}

/** Follows the open world, the account and the hosted game: changes are saved a few seconds after
 * the last one; a world that just became the account's is checked first. */
function watch(w: WorldFile | null, busy: boolean) {
  if (!online.user || !w || busy) return cancel();
  const l = server.link;
  if (!l || !sameWorld(l.base, w)) {
    cancel();
    account.dirty = false;
    lastWorld = w;
    lastLink = null;
    return void resume(w);
  }
  if (server.room) {
    cancel();
    account.dirty = false;
    lastWorld = w;
    lastLink = l.id;
    return;
  }
  if (l.id !== lastLink) {
    lastLink = l.id;
    lastWorld = w;
    clearError();
    account.savedAt = Date.now();
    return schedule(CHECK_MS);
  }
  if (w === lastWorld) return;
  const was = lastWorld;
  lastWorld = w;
  if (was && was.edits === w.edits && was.sketch === w.sketch) return;
  account.dirty = true;
  schedule(AFTER_MS);
}

// A reload finds the account's copy of the world it opens again (by what this browser noted).

interface LinkNote {
  user: string;
  id: string;
  name: string;
  revision: number;
  world: Pick<WorldFile, 'seed' | 'params'>;
  dirty: boolean;
  /** The revision a save sent as the page went was made over (its answer never came). */
  flushed?: number;
}
function readRecord(): LinkNote | null {
  try {
    const r = JSON.parse(localStorage.getItem(RECORD) ?? 'null') as LinkNote | null;
    return r && typeof r.id === 'string' && typeof r.revision === 'number' ? r : null;
  } catch {
    return null;
  }
}
function writeRecord(r: LinkNote) {
  try {
    localStorage.setItem(RECORD, JSON.stringify(r));
  } catch {
    /* no storage: a reload offers to save it again */
  }
}
function forgetRecord() {
  try {
    localStorage.removeItem(RECORD);
  } catch {
    /* no storage */
  }
}

/** Account copies already looked for on this page. */
const sought = new Set<string>();
async function resume(w: WorldFile) {
  const user = online.user;
  if (server.link || !user) return;
  const r = readRecord();
  if (!r || r.user !== user.id || sought.has(r.id) || !sameWorld(r.world as WorldFile, w)) return;
  sought.add(r.id);
  try {
    const f = await fetchServerWorld(r.id);
    const now = account.world;
    if (server.link || !now || !sameWorld(r.world as WorldFile, now) || online.user?.id !== user.id) return;
    // (The watch takes it as followed already: what to do is decided here.)
    lastLink = r.id;
    lastWorld = now;
    relink(r.id, f.name, f.revision, f.file);
    const ours = f.revision === r.revision || (r.flushed === r.revision && f.revision === r.revision + 1);
    if (ours) {
      account.savedAt = null;
      return schedule(CHECK_MS);
    }
    if (!r.dirty) {
      // Saved elsewhere since (a game, another device) and nothing new here: brought up to it.
      hooks.setEdits(f.file.edits ?? {});
      account.savedAt = Date.now();
      return;
    }
    account.error = 'Changed in your account and here';
    account.detail = 'This world was changed elsewhere (another device, or a game) since this browser last saved it, and here too. Save puts this browser’s changes over it.';
    account.held = true;
    account.dirty = true;
  } catch (e) {
    const s = (e as { status?: number }).status;
    if (s === 404 || s === 403) forgetRecord();
    else if (s === 401) sessionLost();
    else sought.delete(r.id);
  }
}

if (typeof window !== 'undefined') {
  $effect.root(() => {
    $effect(() => {
      const w = account.world;
      const busy = account.busy;
      // (Followed: who is signed in, the account's copy and the hosted game.)
      void online.user;
      void server.link;
      void server.room;
      untrack(() => watch(w, busy));
    });
    // What a reload needs, noted as it changes.
    $effect(() => {
      const l = server.link;
      const user = online.user;
      const dirty = account.dirty;
      if (!l || !user) return;
      untrack(() => writeRecord({ user: user.id, id: l.id, name: l.name, revision: l.revision, world: { seed: l.base.seed, params: l.base.params }, dirty }));
    });
  });
  // The page hidden (a phone switching apps): saved now. The page going: a small save sent as it goes.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && account.dirty && !account.held) void save();
  });
  window.addEventListener('pagehide', () => {
    if (!account.dirty || flight || account.held || !able()) return;
    const l = server.link!;
    const w = hooks.current();
    if (!w || !differs(w)) return;
    const body = JSON.stringify({ file: w, base_revision: l.revision });
    if (body.length > PAGEHIDE_MAX) return;
    try {
      void fetch(`${location.origin}/api/worlds/${l.id}`, { method: 'PUT', keepalive: true, credentials: 'same-origin', headers: { 'X-Requested-With': 'roomd', 'Content-Type': 'application/json' }, body }).catch(() => {});
      const r = readRecord();
      if (r?.id === l.id) writeRecord({ ...r, flushed: l.revision });
    } catch {
      /* the next page offers it again */
    }
  });
}
