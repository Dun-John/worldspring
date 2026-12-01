// Where the open world's changes are kept, said in one place (World › Library, the chip on the map,
// Play's Online menu), and the account's copy kept up with them: a world that is in the signed-in
// account (`server.link`) is saved there by itself a few seconds after each change, while this
// browser keeps its own copy as always (App's `saveEdits`). A game hosted from it keeps it instead.
import { untrack } from 'svelte';
import type { WorldFile } from '../gen/protocol';
import { forgetAccountBase, loadAccountBase } from '../world/library';
import { sameWorld } from '../world/world';
import { online, refreshStorage, spaceError } from './online.svelte';
import { sessionLost } from './rooms.svelte';
import { adopt, baseKey, fetchServerWorld, hooks, keepBase, linked, pushToServer, relink, sameChanges, saveToServer, server, serverOpening } from './worlds.svelte';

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
/** The largest save sent as the page goes, in bytes (a browser takes ~64 KB then). */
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
  /** Saving waits for Retry (the space is full, the world too big, or a game keeps it). */
  held = $state(false);
  /** The play table has changes the account's copy doesn't have yet (`tableSync`). */
  table = $state(false);

  /** The open world is the account's one. */
  here = $derived(!!online.user && !!server.link && !!this.world && sameWorld(server.link.base, this.world));
  kind = $derived.by<SaveKind>(() => {
    if (!online.user) return 'local';
    if (!this.here) return 'offer';
    if (server.room) return 'room';
    if (this.error) return 'failed';
    return this.saving || this.dirty || this.table ? 'saving' : 'saved';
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
/** The account copy whose saving waits for Retry (`account.held`). */
let heldFor: string | null = null;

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
  heldFor = null;
  wait = 0;
}
/** Saving waits for Retry (or Save), with why. */
function hold(id: string, error: string, detail: string) {
  account.error = error;
  account.detail = detail;
  account.held = true;
  heldFor = id;
}

/** The open world can be saved to the account now. */
const able = () =>
  !!online.user && !!server.link && server.link.user === online.user.id && !server.room && !account.busy && !!account.world && sameWorld(server.link.base, account.world);

/** `w` differs from the account's copy (as this browser last saved it, or found it). */
const differs = (w: WorldFile) => !sameChanges(w, server.link!.base);

/** The world-size limit the account keeps (roomd's `MAX_WORLD`). */
const TOO_BIG = 'This world is too big for your account (16 MB)';

/** Save the open world's changes to the account now (merging over changes made elsewhere). */
async function save(): Promise<void> {
  cancel();
  if (flight) return void (again = true);
  if (!able() || account.held) return;
  const w = hooks.current();
  const l = server.link;
  if (!w || !l || !sameWorld(l.base, w)) return;
  if (!differs(w)) {
    account.dirty = false;
    account.savedAt ??= Date.now();
    clearError();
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
      // (Changes made meanwhile to the world still linked are saved next: the watch has them.)
      const cur = account.world;
      account.dirty = !!cur && cur !== sentFrom && !!server.link && sameWorld(server.link.base, cur);
      if (Date.now() - storageAt > STORAGE_EVERY_MS) {
        storageAt = Date.now();
        void refreshStorage().then((r) => r === 'lost' && sessionLost());
      }
    } catch (e) {
      const x = e as { status?: number; body?: { error?: string } | null };
      const s = x.status;
      // (A game hosted here keeps it now: the status says so.)
      if (server.room) return;
      if (s === 401) return void sessionLost();
      if (s === 404 || s === 403) {
        // (Deleted from the account elsewhere, or not this account's: this browser's copy is all there is.)
        if (s === 404) void forgetAccountBase(baseKey(l.base), l.id);
        if (server.link?.id === l.id) server.link = null;
        return;
      }
      if (s === 409 && x.body?.error === 'hosted') {
        return hold(
          l.id,
          'A game is keeping this world',
          'A game you’re hosting (in another tab or on another device) plays this world and saves it to your account as it goes, so changes made here wait. Once the game is over, Save puts them in, merged with the game’s.',
        );
      }
      if (s === 413) {
        if (x.body?.error === 'quota') return hold(l.id, 'Not saved to your account: your space is full', spaceError(413)!);
        return hold(l.id, TOO_BIG, 'Your account keeps worlds of up to 16 MB, and this one has grown past that. Download the world file to keep a copy.');
      }
      if (s === 507) return hold(l.id, 'Not saved to your account: the server is full', spaceError(507)!);
      if (s !== undefined && s >= 400 && s < 500) {
        // (Asked the same way again, the answer is the same: no retrying by itself.)
        return hold(l.id, 'Not saved to your account', `Your account refused this save (error ${s}).`);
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
    void refreshStorage().then((r) => r === 'lost' && sessionLost());
    return '';
  } catch (e) {
    const x = e as { status?: number; body?: { error?: string } | null };
    const s = x.status;
    if (s === 401) {
      sessionLost();
      return 'You were signed out. Sign in and try again.';
    }
    if (s === 413 && x.body?.error !== 'quota') return `${TOO_BIG}.`;
    return spaceError(s) ?? 'That did not work. Try again.';
  }
}

/** A world was opened over the open one's changes here (a file, a link, a saved world: its edits, or
 * none, chosen over those this browser had): the account's copy no longer stands for them, so it is
 * let go (App; not for a world opened from the account). From then on it is only in this browser. */
export function openedOver(w: WorldFile) {
  if (serverOpening()) return;
  const l = server.link && sameWorld(server.link.base, w) ? server.link : null;
  void forgetAccountBase(baseKey(w), l?.id);
  if (l) server.link = null;
}

/** Follows the open world, the account and the hosted game: changes are saved a few seconds after
 * the last one; a world that just became the account's is checked first. */
function watch(w: WorldFile | null, busy: boolean) {
  if (!online.user || !w || busy) return cancel();
  const l = server.link;
  // (Another account signed in: its worlds are its own.)
  if (l && l.user !== online.user.id) {
    cancel();
    server.link = null;
    return;
  }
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
    // (Just linked here, saved or opened from the account, or this world opened again: checked
    // at once. A save waiting for Retry still waits.)
    lastLink = l.id;
    lastWorld = w;
    if (heldFor !== l.id) {
      clearError();
      account.savedAt = null;
    }
    return schedule(CHECK_MS);
  }
  if (w === lastWorld) return;
  const was = lastWorld;
  lastWorld = w;
  if (was && was.edits === w.edits && was.sketch === w.sketch) return;
  account.dirty = true;
  schedule(AFTER_MS);
}

// A reload (or the world opened again, or signing in) finds the account's copy again: this browser
// notes, beside each world's edits, the account copy they were last saved over (`keepBase`). What
// changed here since is measured against that copy, so a save over its revision gets what the
// account got since and merges it (`mergeInto`): nothing is guessed from revisions.

/** Worlds whose account copy is being looked for (by `baseKey`), and those whose look failed, when. */
const looking = new Set<string>();
const lookFailed = new Map<string, number>();

async function resume(w: WorldFile) {
  const user = online.user;
  if (!user || linked(w) || serverOpening()) return;
  const key = baseKey(w);
  if (looking.has(key) || Date.now() - (lookFailed.get(key) ?? 0) < RETRY_MS) return;
  looking.add(key);
  const was = server.link;
  try {
    const r = await loadAccountBase(key);
    if (!r || r.user !== user.id || !sameWorld(r.base, w)) return;
    let f: { file: WorldFile; revision: number; name: string };
    try {
      f = await fetchServerWorld(r.id);
    } catch (e) {
      const s = (e as { status?: number }).status;
      if (s === 404 || s === 403) void forgetAccountBase(key, r.id);
      else if (s === 401) sessionLost();
      else lookFailed.set(key, Date.now());
      return;
    }
    const now = hooks.current();
    // (Something else happened meanwhile: another world, account or copy, or one being opened.)
    if (server.link !== was || serverOpening() || !now || baseKey(now) !== key || online.user?.id !== user.id || account.busy) return;
    lookFailed.delete(key);
    // (The watch takes it as followed already: what to do is decided here.)
    lastLink = r.id;
    lastWorld = account.world;
    if (heldFor !== r.id) clearError();
    if (sameChanges(now, f.file)) {
      // The same here and there (the save sent as the page went got there, say).
      relink(r.id, f.name, f.revision, f.file);
      account.dirty = false;
      account.savedAt = Date.now();
      return void keepBase();
    }
    if (sameChanges(now, r.base)) {
      // Nothing changed here since: brought up to what was saved elsewhere (a game, another device).
      // (The copy noted stays the one before until a save here: these edits aren't stored yet.)
      relink(r.id, f.name, f.revision, f.file);
      account.dirty = false;
      account.savedAt = Date.now();
      // (Not redrawn: measured against the copy noted, as if changed here.)
      void adopt(f.file, now).then((ok) => {
        if (!ok && server.link?.id === r.id && server.link.revision === f.revision) relink(r.id, f.name, r.revision, r.base);
      });
      return;
    }
    // Changed here: measured against the copy they were last saved over. Saved over its revision,
    // the account answers with what it got since (if anything), merged in.
    relink(r.id, f.name, r.revision, r.base);
    account.dirty = true;
    account.savedAt = null;
    schedule(CHECK_MS);
  } catch {
    lookFailed.set(key, Date.now());
  } finally {
    looking.delete(key);
  }
}

if (typeof window !== 'undefined') {
  // (The note an earlier build kept of the one world a reload linked again.)
  try {
    localStorage.removeItem('ws-account-world');
  } catch {
    /* no storage */
  }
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
  });
  // The page hidden (a phone switching apps): saved now. The page going: a small save sent as it goes
  // (its answer never comes: the next page finds out, measuring against the copy noted).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && account.dirty && !account.held) void save();
  });
  window.addEventListener('pagehide', () => {
    if (flight || account.held || !able()) return;
    const l = server.link!;
    const w = hooks.current();
    if (!w || !sameWorld(l.base, w) || !differs(w)) return;
    const body = JSON.stringify({ file: w, base_revision: l.revision });
    if (new Blob([body]).size > PAGEHIDE_MAX) return;
    try {
      void fetch(`${location.origin}/api/worlds/${l.id}`, { method: 'PUT', keepalive: true, credentials: 'same-origin', headers: { 'X-Requested-With': 'roomd', 'Content-Type': 'application/json' }, body }).catch(() => {});
    } catch {
      /* the next page saves it */
    }
  });
}
