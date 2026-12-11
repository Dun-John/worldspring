// How a players' window gets into a room on a server (roomd): the room from the address, the invite
// from the link's fragment (it never goes to the server in a request), a name asked once, and the seat
// kept in this browser so a reload comes back to it.
import type { JoinCred, JoinSpec } from './channel';

export interface RoomRef {
  /** The room's id, when the address gives one. */
  id: string | null;
  /** Its WebSocket address. */
  url: string;
  /** The address named only the id: the room is on the site this page came from. */
  byId: boolean;
}

/** The room the address names: `?room=<id>` (on the site serving the rooms) or `?room=ws://host/r/<id>`. */
export function roomRef(): RoomRef | null {
  if (typeof location === 'undefined') return null;
  const room = new URLSearchParams(location.search).get('room');
  if (!room) return null;
  if (/^wss?:\/\//.test(room)) return { id: /\/r\/([A-Za-z0-9_-]+)\/?$/.exec(room)?.[1] ?? null, url: room, byId: false };
  if (/^[A-Za-z0-9_-]{8,}$/.test(room)) return { id: room, url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/r/${room}`, byId: true };
  return null;
}

/** The invite link of a room: `<origin>/player.html?room=<id>#invite=<secret>` (`page`: the players' page the
 * server names, for the generator the room's world was made with). */
export function inviteLink(room: string, invite: string, page?: string): string {
  return `${location.origin}${page ?? `${import.meta.env.BASE_URL}player.html`}?room=${encodeURIComponent(room)}#invite=${encodeURIComponent(invite)}`;
}

/** What the players' window shows while it joins (set by `Player.svelte`). */
export const joinUi = {
  /** Ask for a name (null: the player gave up). */
  askName: async (_prefill: string): Promise<string | null> => null,
  refused: (_reason: string) => {},
};

export const REFUSALS: Record<string, string> = {
  invite: 'This invite link no longer works. Ask your GM for a new one.',
  name: 'A name is needed to join.',
  seat: 'Your seat in this game was not found. Open the invite link again.',
  kicked: 'The GM has removed you from this game.',
  full: 'This game is full.',
};
export const refusalText = (reason: string) => REFUSALS[reason] ?? 'Could not join the game. Try again in a moment.';

const NAME_KEY = 'worldspring-player-name';
const seatKey = (room: string) => `worldspring-seat:${room}`;

function store<T>(f: () => T): T | null {
  try {
    return f();
  } catch {
    return null;
  }
}

/** The invite in the address's fragment (`#invite=…`), read once. */
let invite: string | null | undefined;
function readInvite(): string | null {
  if (invite === undefined) invite = store(() => new URLSearchParams(location.hash.slice(1)).get('invite')) || null;
  return invite;
}

/** Take the invite out of the address bar (the rest of the fragment stays). */
function clearInvite() {
  invite = null;
  store(() => {
    const h = new URLSearchParams(location.hash.slice(1));
    h.delete('invite');
    const rest = h.toString();
    history.replaceState(history.state, '', location.pathname + location.search + (rest ? `#${rest}` : ''));
  });
}

/** Seats and the typed name also kept here: where storage fails (a private window, a blip) the invite is gone once used. */
const memSeats = new Map<string, { player: string; token: string; pick?: true }>();
let typedName: string | null = null;

function seatOf(room: string): { player: string; token: string; pick?: true } | null {
  const t = store(() => localStorage.getItem(seatKey(room)));
  if (!t) return memSeats.get(room) ?? null;
  try {
    const s = JSON.parse(t) as { player?: unknown; token?: unknown; pick?: unknown };
    return typeof s.player === 'string' && typeof s.token === 'string' ? { player: s.player, token: s.token, ...(s.pick === true ? { pick: true } : {}) } : null;
  } catch {
    return null;
  }
}

/** The room of this page's seat, if it has one. */
function seatRoom(): string | null {
  const ref = roomRef();
  return ref ? (ref.id ?? ref.url) : null;
}

/** Whether this seat is new and has not yet picked a PC or chosen to watch (kept with the seat, so a
 * reload before choosing asks again, and a return to a seat never does). */
export function pickPending(): boolean {
  const room = seatRoom();
  return !!room && !!seatOf(room)?.pick;
}

/** The seat's player picked a PC or chose to watch: not asked again. */
export function pickDone() {
  const room = seatRoom();
  const seat = room ? seatOf(room) : null;
  if (room && seat?.pick) memSeats.set(room, { player: seat.player, token: seat.token });
  if (room && seat?.pick) store(() => localStorage.setItem(seatKey(room), JSON.stringify({ player: seat.player, token: seat.token })));
}

/** What a players' window sends to fetch pictures from the server: `<room>.<seat>.<token>` (null: not seated). */
export function seatHeader(): string | null {
  const ref = roomRef();
  const seat = ref?.id ? seatOf(ref.id) : null;
  return ref?.id && seat ? `${ref.id}.${seat.player}.${seat.token}` : null;
}

/** The join for this room, or null for a room that takes anyone (a plain relay, a script). */
export function joinSpec(ref: RoomRef): JoinSpec | null {
  const key = ref.id ?? ref.url;
  if (!ref.byId && !readInvite() && !seatOf(key)) return null;
  return {
    async credentials(): Promise<JoinCred | null> {
      const seat = seatOf(key);
      if (seat) return { player: seat.player, token: seat.token };
      const inv = readInvite();
      if (!inv) return null;
      const prefill = typedName ?? store(() => localStorage.getItem(NAME_KEY)) ?? '';
      const name = (await joinUi.askName(prefill))?.trim();
      // (A first connection that fails asks again with this name filled in.)
      if (name) typedName = name;
      return name ? { invite: inv, name } : null;
    },
    joined(j) {
      // (A new seat: its player is asked for a PC once the map is in, `pickPending`.)
      if (j.token) memSeats.set(key, { player: j.player, token: j.token, pick: true });
      if (j.token) store(() => localStorage.setItem(seatKey(key), JSON.stringify({ player: j.player, token: j.token, pick: true })));
      store(() => localStorage.setItem(NAME_KEY, j.name));
      clearInvite();
    },
    refused(reason) {
      // (A kicked seat stays stored: a reload is told so again, not that the invite is gone.)
      if (reason === 'seat') memSeats.delete(key);
      if (reason === 'seat') store(() => localStorage.removeItem(seatKey(key)));
      joinUi.refused(reason);
    },
  };
}
