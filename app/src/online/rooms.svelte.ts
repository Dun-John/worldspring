// The signed-in user's games on the room server, as the app (not one panel) keeps them: the list,
// where each one's pages are, the invite links this browser knows, which one this tab hosts, and
// what that means for the world's copy on the server.
import { untrack } from 'svelte';
import { listRooms, online, roomLink, type RoomInfo, type RoomPages } from './online.svelte';
import { refreshLinked, server } from './worlds.svelte';

/** Each field is reactive; `pages` and `invites` are small records changed in place. */
class RoomsState {
  /** The signed-in user's games (empty until asked, signed out, or when asking failed). */
  list = $state.raw<RoomInfo[]>([]);
  /** Where each room's pages are (its generator's build), as the server said, by room id. */
  pages = $state<Record<string, RoomPages>>({});
  /** The invite secrets this browser knows, by room id (the server keeps only their hash). */
  invites = $state<Record<string, string>>({});
}
export const rooms = new RoomsState();

/** Ask the server for the signed-in user's games again (an empty list when that fails). */
export async function refreshRooms() {
  try {
    rooms.list = await listRooms();
  } catch {
    rooms.list = [];
  }
}

const asking = new Map<string, Promise<RoomPages & { world_id: string | null }>>();
/** A room's link answer, asked once at a time; it also fills `pages`. */
function link(id: string) {
  let p = asking.get(id);
  if (!p) {
    p = roomLink(id).then((l) => ((rooms.pages[id] = l), l)).finally(() => asking.delete(id));
    asking.set(id, p);
  }
  return p;
}
/** Where a room's pages are: what the server said already, or asked now (rejects when that fails). */
export async function roomPages(id: string): Promise<RoomPages> {
  return rooms.pages[id] ?? (await link(id));
}
/** Keep where a room's pages are (from `createRoom`'s answer, say). */
export function setPages(id: string, p: RoomPages) {
  rooms.pages[id] = { gen: p.gen, latest: p.latest, gm: p.gm, player: p.player, served: p.served };
}

const INVITE = 'worldspring-invite:';
/** The invite secret this browser knows for a room (null: none; `recall` it first). */
export const known = (room: string) => rooms.invites[room] ?? null;
/** Keep a room's invite secret, here and in this browser's storage. */
export function remember(room: string, secret: string) {
  rooms.invites[room] = secret;
  try {
    localStorage.setItem(INVITE + room, secret);
  } catch {
    /* no storage */
  }
}
/** Bring a room's invite secret back from this browser's storage, if it keeps one. */
export function recall(room: string) {
  try {
    const s = localStorage.getItem(INVITE + room);
    if (s) rooms.invites[room] = s;
  } catch {
    /* no storage */
  }
}
/** Let go of a room's invite secret (the room is deleted). */
export function forget(room: string) {
  delete rooms.invites[room];
  try {
    localStorage.removeItem(INVITE + room);
  } catch {
    /* no storage */
  }
}
/** Let go of the invite secrets of the account's games (the account is deleted); another account's
 * kept in this browser stay. */
export function forgetAll() {
  for (const r of rooms.list) forget(r.id);
}

/** After signing out (`deleted`: the account is gone): the games are let go, and with a deleted
 * account the invites and the server worlds too. Leave a hosted room first. */
export function signedOut(deleted = false) {
  // (The games' invites are let go before the list is emptied.)
  if (deleted) forgetAll();
  rooms.list = [];
  if (!deleted) return;
  server.link = null;
  server.list = [];
}

/** The server said the session is gone (a 401): signed out here too, the games let go, and the
 * sign-in places say so until someone signs in again. */
export function sessionLost() {
  online.user = null;
  online.storage = null;
  online.lost = true;
  signedOut();
}

/** The room this tab hosts and its world, once known. */
type Hosted = { room: string; world: string | null };
let was: Hosted | null = null;
/** How often the hosted room's world is asked for, and how long apart (ms). */
const TRIES = 3;
const RETRY_MS = 2500;

/** Ask which world the hosted room keeps, trying again a few times while it is still the one hosted. */
function learn(now: Hosted, left = TRIES) {
  link(now.room).then(
    (l) => {
      if (was !== now) return;
      now.world = l.world_id;
      server.room = l.world_id ? now.room : null;
    },
    () => {
      if (was === now && left > 1) setTimeout(() => was === now && learn(now, left - 1), RETRY_MS);
    },
  );
}

/**
 * The room this tab hosts now (null: none). While a room bound to a server world plays, the room
 * keeps that world in step and this tab doesn't save it (`server.room`); once the room is left, the
 * library's copy is brought up to date. Called whenever play changes: it acts only when the room does.
 */
export function syncHosted(room: string | null) {
  if (room === (was?.room ?? null)) return;
  const left = was;
  was = room ? { room, world: null } : null;
  server.room = null;
  // (Called from an effect: the list is read, not followed.)
  const listed = (id: string) => untrack(() => rooms.list.find((r) => r.id === id));
  const leftWorld = left ? (left.world ?? listed(left.room)?.world_id ?? null) : null;
  if (leftWorld) void refreshLinked(leftWorld);
  if (!room) return;
  const now = was!;
  const world = listed(room)?.world_id;
  if (world) {
    now.world = world;
    server.room = room;
  } else learn(now);
}
