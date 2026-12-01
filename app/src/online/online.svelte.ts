// Online play: the site that serves this app may also run the room server (roomd). The app asks its
// own origin for `/api/config`; only a JSON answer turns the online features on (GitHub Pages and the dev
// server answer something else, and nothing shows).

export interface OnlineConfig {
  modes: string[];
  providers: string[];
  /** The largest picture the server keeps, in bytes. */
  max_picture?: number;
}
export interface OnlineUser {
  id: string;
  name: string;
  provider: string;
}
export interface RoomInfo {
  id: string;
  name: string;
  created: number;
  /** The world held in the room's stored play, when it has one. */
  hash?: string;
  /** The server world the room is bound to, and its generator. */
  world_id?: string | null;
  gen?: number | null;
}
/** Where a room's pages are: the GM's and the players' (the build for the room's generator). */
export interface RoomPages {
  gen: number | null;
  latest: number | null;
  gm: string;
  player: string;
  /** False: the server has no build for the room's generator (players may see another map). */
  served: boolean;
}
/** What the signed-in account keeps on the server, in bytes (`games`: its games' play). */
export interface AccountStorage {
  used: number;
  quota: number;
  pictures: number;
  worlds: number;
  games: number;
}
export interface SeatInfo {
  id: string;
  name: string;
  online: boolean;
  kicked: boolean;
}

/** `lost`: the server said the session is gone (shown until someone signs in again; see `sessionLost`). */
/** `storage`: the account's space, as of the last `refreshStorage` (null: not known, or an older server). */
export const online = $state<{ checked: boolean; config: OnlineConfig | null; user: OnlineUser | null; storage: AccountStorage | null; lost: boolean; notice: string }>({ checked: false, config: null, user: null, storage: null, lost: false, notice: '' });

const base = () => `${location.origin}/`;

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(base() + path.replace(/^\//, ''), {
    method,
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'roomd', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw Object.assign(new Error(`${r.status}`), { status: r.status, body: await r.json().catch(() => null) });
  return r.status === 204 ? (undefined as T) : ((await r.json()) as T);
}

/** What to tell the user when the server is out of room for them (413) or for everyone (507); null: another error. */
export function spaceError(status: number | undefined): string | null {
  if (status === 413) return 'Your account’s space is full. Delete games, worlds or pictures you no longer need.';
  if (status === 507) return 'This server is out of space for now. Try again later.';
  return null;
}

let probing: Promise<void> | null = null;
/** Ask the origin once whether it serves rooms, and who is signed in. */
export function probeOnline(): Promise<void> {
  return (probing ??= (async () => {
    try {
      let config: OnlineConfig | null = null;
      const r = await fetch(base() + 'api/config', { credentials: 'same-origin' });
      if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) {
        const c = (await r.json()) as Partial<OnlineConfig>;
        if (Array.isArray(c.modes)) config = { modes: c.modes, providers: Array.isArray(c.providers) ? c.providers : [], max_picture: typeof c.max_picture === 'number' ? c.max_picture : undefined };
      }
      // (Both answers are shown together, so "sign in" doesn't show for a moment before the user.)
      if (config) {
        const me = await call<{ user: OnlineUser | null; storage?: AccountStorage | null }>('GET', 'api/me');
        const user = me.user;
        online.config = config;
        online.user = user;
        online.storage = me.storage ?? null;
        if (user) online.lost = false;
      }
    } catch {
      online.config = null;
    }
    online.checked = true;
  })());
}

/** Asks the server again what the signed-in account keeps (the Account dialog shows it). `lost`:
 * the server says nobody is signed in any more, though this page has someone (the caller says so:
 * `sessionLost`). The user is set again only when it is someone else (so what follows it doesn't
 * run again for nothing). */
export async function refreshStorage(): Promise<'lost' | void> {
  if (!online.config) return;
  try {
    const me = await call<{ user: OnlineUser | null; storage?: AccountStorage | null }>('GET', 'api/me');
    if (!me.user) {
      online.storage = null;
      return online.user ? 'lost' : undefined;
    }
    if (me.user.id !== online.user?.id) online.user = me.user;
    online.storage = me.storage ?? null;
  } catch {
    // (Kept as it was: the dialog shows the last figure.)
  }
}

export const login = async (password: string) => {
  online.user = (await call<{ user: OnlineUser }>('POST', 'api/login', { password })).user;
  online.lost = false;
};
export const logout = async () => {
  await call<void>('POST', 'api/logout');
  online.user = null;
  online.storage = null;
};
/** Deletes the signed-in account and all it keeps on the server (rooms, worlds, pictures); signs out. */
export const deleteAccount = async () => {
  await call<void>('DELETE', 'api/me');
  online.user = null;
  online.storage = null;
};
/** Where a provider's sign-in starts (it comes back to this page). */
export const signInUrl = (provider: string) => `${base()}auth/${provider}/start?next=${encodeURIComponent(location.pathname + location.search)}`;
export const listRooms = async () => (await call<{ rooms: RoomInfo[] }>('GET', 'api/rooms')).rooms;
export const createRoom = (name: string, worldId?: string) => call<{ room: string; name: string; invite: string } & RoomPages>('POST', 'api/rooms', { name, ...(worldId ? { world_id: worldId } : {}) });
export const roomLink = (id: string) => call<RoomPages & { world_id: string | null }>('GET', `api/rooms/${id}/link`);
export const deleteRoom = (id: string) => call<void>('DELETE', `api/rooms/${id}`);
export const rotateInvite = (id: string) => call<{ invite: string } & Partial<RoomPages>>('POST', `api/rooms/${id}/invite`).then((r) => r.invite);
export const listSeats = async (id: string) => (await call<{ players: SeatInfo[] }>('GET', `api/rooms/${id}/players`)).players;
export const kickSeat = (id: string, player: string) => call<void>('POST', `api/rooms/${id}/kick`, { player });
