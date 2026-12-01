// World files kept on the room server (roomd), for a signed-in user: saved, opened, renamed, deleted,
// and saved again over a copy another tab changed (merged edit by edit). A world opened from here keeps
// its server id and revision; hosting a room binds the room to one.
import type { Edits, WorldFile } from '../gen/protocol';
import { diffEdits, applyOps } from '../sync/ops';
import { assetIds, serverShare } from '../world/assets';
import { sameWorld } from '../world/world';
import type { PlayController } from '../play/controller';
import { call, online, roomLink } from './online.svelte';

export interface ServerWorld {
  id: string;
  name: string;
  gen: number;
  updated: number;
  revision: number;
}

/** The server world this tab's world came from: its id, the revision last seen and that copy's file
 * (what later changes are measured against). It stands for the open world while that is the same world. */
export interface Link {
  id: string;
  name: string;
  revision: number;
  base: WorldFile;
}
/** Each field is reactive when reassigned; the values themselves aren't proxied (world files are big). */
class ServerState {
  link = $state.raw<Link | null>(null);
  list = $state.raw<ServerWorld[]>([]);
  /** The user whose worlds `list` is, as the server answered (null: not asked yet, or the last ask failed). */
  listed = $state.raw<string | null>(null);
  /** The last ask for the list failed. */
  listFailed = $state.raw(false);
  room = $state.raw<string | null>(null);
}
export const server = new ServerState();
/** Set by the app: the world open now, and how to open another (true once it is shown). */
export const hooks = {
  current: (): WorldFile | null => null,
  open: async (_w: WorldFile): Promise<boolean> => false,
  /** Make these the open world's edits (changes saved elsewhere, merged in). */
  setEdits: (_e: Edits) => {},
};

/** The open world is the linked one. */
export const linked = (w: WorldFile) => !!server.link && sameWorld(server.link.base, w);

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export async function refreshServerWorlds() {
  const who = online.user?.id ?? null;
  try {
    server.list = (await call<{ worlds: ServerWorld[] }>('GET', 'api/worlds')).worlds;
    server.listed = who;
    server.listFailed = false;
  } catch {
    server.list = [];
    server.listed = null;
    server.listFailed = true;
  }
}

export async function fetchServerWorld(id: string): Promise<{ file: WorldFile; revision: number; name: string }> {
  return await call('GET', `api/worlds/${id}`);
}

/** Make the world open now the linked one (a copy opened from the server, or just saved to it). */
function link(id: string, name: string, revision: number, file: WorldFile) {
  server.link = { id, name, revision, base: plain(file) };
}
/** Link the world open now to a server world again (a reload: the account's copy, `file`, at `revision`). */
export const relink = (id: string, name: string, revision: number, file: WorldFile) => link(id, name, revision, file);

/** Save a world to the server as a new one, and link it. */
export async function saveToServer(file: WorldFile, name: string): Promise<string> {
  const f = plain(file);
  const r = await call<{ id: string; revision: number }>('POST', 'api/worlds', { name, file: f });
  link(r.id, name, r.revision, f);
  void serverShare(assetIds(f.edits));
  await refreshServerWorlds();
  return r.id;
}

/** This browser's changes since `base`, put on the server's copy. Where an entry changed on both sides,
 * this browser's wins (and is logged). */
export function mergeInto(base: WorldFile, mine: WorldFile, theirs: WorldFile): WorldFile {
  const ops = diffEdits(base.edits ?? {}, mine.edits ?? {});
  const both = new Set(diffEdits(base.edits ?? {}, theirs.edits ?? {}).map((o) => `${o.field}/${o.key}`));
  const clash = ops.filter((o) => both.has(`${o.field}/${o.key}`));
  if (clash.length) console.warn(`[worlds] ${clash.length} entries changed here and on the server: this browser's kept`, clash.slice(0, 20).map((o) => `${o.field}/${o.key}`));
  const edits: Edits = applyOps(theirs.edits ?? {}, ops, (op, err) => console.warn('[worlds] a change could not be merged', op, err)).edits;
  // (Whatever else changed here, the sketch, wins as well.)
  const keep = JSON.stringify(mine.sketch) !== JSON.stringify(base.sketch) ? { sketch: mine.sketch } : {};
  return { ...theirs, ...keep, edits };
}

/** Save the linked world's changes (to its server copy, merging over what another tab saved meanwhile,
 * which then shows here too). Returns whether something was merged in. `quiet`: the list of worlds
 * isn't asked for again (an autosave). */
export async function pushToServer(file: WorldFile, quiet = false): Promise<boolean> {
  const l = server.link;
  if (!l) throw new Error('not linked');
  const sent = plain(file);
  let mine = sent;
  let base = l.base;
  let revision = l.revision;
  let merged = false;
  for (let tries = 0; tries < 4; tries++) {
    try {
      const r = await call<{ revision: number }>('PUT', `api/worlds/${l.id}`, { file: mine, base_revision: revision });
      // (Another world opened from the server meanwhile is the linked one now.)
      if (server.link && server.link.id !== l.id) return merged;
      link(l.id, server.link?.name ?? l.name, r.revision, mine);
      const now = merged ? hooks.current() : null;
      // (Changes made here while this was on its way stay, put over the merged copy.)
      if (now && sameWorld(now, sent)) hooks.setEdits(mergeInto(sent, now, mine).edits ?? {});
      void serverShare(assetIds(mine.edits));
      if (!quiet) void refreshServerWorlds();
      return merged;
    } catch (e) {
      const x = e as { status?: number; body?: { revision: number; file: WorldFile } };
      if (x.status !== 409 || !x.body?.file) throw e;
      // (Measured against what this browser last saw; after a merge, against the server's file merged into.)
      mine = mergeInto(base, mine, x.body.file);
      base = x.body.file;
      revision = x.body.revision;
      merged = true;
    }
  }
  throw new Error('conflict');
}

/** Open a server world as this tab's world. */
export async function openFromServer(id: string): Promise<boolean> {
  const w = await fetchServerWorld(id);
  link(id, w.name, w.revision, w.file);
  const ok = await hooks.open(w.file);
  if (!ok) server.link = null;
  return ok;
}

export async function renameServerWorld(id: string, name: string) {
  await call<void>('PATCH', `api/worlds/${id}`, { name });
  if (server.link?.id === id) server.link = { ...server.link, name };
  await refreshServerWorlds();
}

export async function deleteServerWorld(id: string) {
  await call<void>('DELETE', `api/worlds/${id}`);
  if (server.link?.id === id) server.link = null;
  await refreshServerWorlds();
}

/** After leaving a room: its world's copy here is brought up to the revision the room made. */
export async function refreshLinked(id: string) {
  try {
    const w = await fetchServerWorld(id);
    if (server.link?.id === id) server.link = { id, name: w.name, revision: w.revision, base: plain(w.file) };
  } catch {
    /* gone or offline: the next save says so */
  }
  await refreshServerWorlds();
}

/** The page is going to another build's to host a game (`openRoom` sent it there). */
let leaving = false;
/** Whether `openRoom` sent this page to another build's (it is unloading). */
export const pageLeaving = () => leaving;

/** Open a room of yours to host it: its world is loaded from the server first (in the build for its
 * generator: another build's page is opened for that), then the room is joined as GM. Returns a
 * message when it could not be done. */
export async function openRoom(id: string, play: PlayController, _arrived = false): Promise<string | null> {
  leaving = false;
  try {
    const l = await roomLink(id);
    if (l.world_id) {
      if (l.gen !== null && l.served && l.gm !== import.meta.env.BASE_URL) {
        leaving = true;
        location.href = `${location.origin}${l.gm}?open=${encodeURIComponent(id)}`;
        return null;
      }
      const cur = hooks.current();
      // (The world already open from that copy is the room's: nothing to load.)
      if (!(cur && server.link?.id === l.world_id && linked(cur))) {
        const w = await fetchServerWorld(l.world_id);
        link(l.world_id, w.name, w.revision, w.file);
        if (!(await hooks.open(w.file))) {
          server.link = null;
          return 'That game’s world could not be opened. Try again.';
        }
      }
    }
    play.host(id);
    return null;
  } catch (e) {
    return (e as { status?: number }).status === 404 ? 'That game’s world is no longer in your account.' : 'That did not work. Try again.';
  }
}

/** The server world to bind a room to: the linked one (brought up to date, unless a room keeps it so),
 * else this tab's world saved as a new one. */
export async function bindWorld(name: string): Promise<string> {
  const cur = hooks.current();
  if (!cur) throw new Error('no world');
  if (server.link && linked(cur)) {
    if (!server.room) await pushToServer(cur);
    return server.link.id;
  }
  return saveToServer(cur, name);
}
