// Messages between the DM's window and the player window (same browser, same origin): play
// state changes as ops, plus what is only shown in passing (camera, pings, the ruler, what
// the characters see now). The player window builds its own map from the world file.
import type { WorldFile } from '../gen/protocol';
import type { Bitmap } from './vision';
import type { Op, PlayState } from './state';

/** Where the DM is playing: the surface, or a level of a building or site. */
export interface Scene {
  interior: string | null;
  level: number;
  /** The DM's location key (ties when the players' view follows the party). */
  loc?: string;
}

/** The DM's view: centre and how much ground it shows (ft), and what the players' view does
 * with it. */
export interface CameraMsg {
  cx: number;
  cy: number;
  w: number;
  h: number;
  follow: boolean;
  lock: boolean;
  /** The players' view follows a token (its id) or the party ('party') on its own: it goes
   * where they are, whatever the DM's camera and scene do. */
  target?: string | null;
}

/** A ruler between two squares, or (`free`, measuring the map zoomed out) between two
 * points, in a straight line (squares of the location's grid either way). */
export interface Ruler {
  loc: string;
  a: [number, number];
  b: [number, number];
  free?: boolean;
}

export type Vision = Bitmap & { loc: string };

export type Msg =
  /** A player window opened (or reloaded): it wants everything. */
  | { t: 'hello' }
  /** The DM's window (re)opened: a players' window open says hello again. */
  | { t: 'dm' }
  | { t: 'snapshot'; world: WorldFile; state: PlayState; scene: Scene; camera: CameraMsg | null; vision: Vision | null; on: boolean; places: boolean; hash?: string }
  /** The world's edits changed (names, created sites). */
  | { t: 'edits'; world: WorldFile }
  | { t: 'op'; op: Op }
  | { t: 'scene'; scene: Scene }
  | { t: 'camera'; camera: CameraMsg }
  | { t: 'ping'; loc: string; x: number; y: number }
  | { t: 'ruler'; ruler: Ruler | null }
  | { t: 'vision'; vision: Vision | null }
  /** Play mode on or off in the DM's window (off: the players see the bare map). */
  | { t: 'mode'; on: boolean }
  /** The DM shows business and place pins (the players see those in sight). */
  | { t: 'places'; on: boolean }
  | { t: 'bye' }
  /** Over a socket, a player window's heartbeat (the DM drops a player that goes quiet). */
  | { t: 'alive' }
  /** A picture the sender lacks (a token's `img-…` id or a world asset id): the DM answers. */
  | { t: 'picture?'; id: string }
  /** A picture by id, as a data URL (null: the DM has none by that id). */
  | { t: 'picture'; id: string; data: string | null; /** Over a room: the player (its peer) who asked. */ to?: string };

export type Role = 'dm' | 'player';

/** Who sent a message that came over the link (a local window has the peer 'local'). */
export interface From {
  role: Role;
  peer: string;
  /** Over a room server: the op's number in the room (a snapshot's: the last op in it). */
  seq?: number;
}

/** One end of the link between the DM's window and the players': the same window, another
 * window of this browser (`PlayChannel`), or a room on a server (`SocketLink`). */
export interface PlayLink {
  onMessage: (m: Msg, from: From) => void;
  /** The link (re)opened (a socket connected): say hello again, or announce the DM. */
  onOpen?: () => void;
  /** A room's server handed this GM what it holds (before `onOpen`, which then pushes the GM's own). */
  onStored?: (m: StoredMsg) => void;
  /** Whether messages can go out now. */
  readonly open: boolean;
  /** Whether pictures can only come over this link (a socket) and not from this browser's store. */
  readonly remote: boolean;
  /** `remoteOnly`: leave a local window out (a socket's own business). */
  send(m: Msg, remoteOnly?: boolean): void;
  close(): void;
}

/** One end of the link. Messages from the same role are ignored (a second DM tab). */
export class PlayChannel implements PlayLink {
  onMessage: (m: Msg, from: From) => void = () => {};
  onOpen?: () => void;
  readonly open = true;
  readonly remote = false;
  private readonly ch: BroadcastChannel | null;

  constructor(readonly role: Role) {
    this.ch = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('fantasy-map-play');
    if (this.ch) {
      this.ch.onmessage = (e: MessageEvent<{ from: Role; m: Msg }>) => {
        if (e.data?.from && e.data.from !== role) this.onMessage(e.data.m, { role: e.data.from, peer: 'local' });
      };
    }
  }

  send(m: Msg, remoteOnly?: boolean) {
    if (!remoteOnly) this.ch?.postMessage({ from: this.role, m });
  }

  close() {
    this.ch?.close();
  }
}

// ---------------------------------------------------------------------------------------
// A room on a server.

const rand = () => Math.random().toString(36).slice(2, 10);

function toB64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(t: string): Uint8Array {
  const s = atob(t);
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}

/** A message as JSON: byte arrays (`fogbits.bits`) travel as `{ $u8: base64 }`. */
export function encodeMsg(env: unknown): string {
  return JSON.stringify(env, (_k, v) => (v instanceof Uint8Array ? { $u8: toB64(v) } : v));
}

export function decodeMsg(text: string): unknown {
  return JSON.parse(text, (_k, v) => (v && typeof v === 'object' && typeof v.$u8 === 'string' ? fromB64(v.$u8) : v));
}

const HEARTBEAT_MS = 10_000;

/** What a room holds of its GM's play (sent to a GM that authenticates; unfiltered): the last snapshot
 * (`hash`: the world hash the GM put in it) and the ops since. */
export interface StoredMsg {
  t: 'stored';
  world: WorldFile;
  state: PlayState;
  ops: Op[];
  hash?: string;
}

/** The wire form of a message over a socket: who, which end of the link, and the message. */
interface Envelope {
  from: Role | 'server';
  peer: string;
  m: Msg | { t: 'auth'; ok: boolean; stored?: boolean } | StoredMsg;
  seq?: number;
}

/** The GM key of a room: `?gmkey=` (taken once: stored under the room's address, and gone from the
 * address bar), else what an earlier load stored. */
export function gmKeyFor(room: string): string | null {
  const k = `worldspring-gmkey:${room}`;
  try {
    const u = new URL(location.href);
    const given = u.searchParams.get('gmkey');
    if (given) {
      localStorage.setItem(k, given);
      u.searchParams.delete('gmkey');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
      return given;
    }
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

/** One end of the link over a WebSocket to a room (`ws://host/r/<room>`): every message goes to every
 * other end in the room. Reconnects with backoff; each (re)connect calls `onOpen`.
 * (Everything is sent to every end: the server (roomd, later) filters what players may see; until then
 * the relay does not, so a room is for players the DM trusts with the whole picture.) */
export class SocketLink implements PlayLink {
  onMessage: (m: Msg, from: From) => void = () => {};
  onOpen?: () => void;
  onStored?: (m: StoredMsg) => void;
  readonly remote = true;
  readonly peer = rand() + rand();
  private ws: WebSocket | null = null;
  private tries = 0;
  private closed = false;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private beat: ReturnType<typeof setInterval> | null = null;
  /** The GM over a room: the server has accepted the key on this connection. */
  private authed = false;
  /** The server said it holds the room's play: `onOpen` waits for it (the GM may adopt it first). */
  private awaitStored = false;
  /** What the GM sent between opening and the server's answer. */
  private queue: string[] = [];

  constructor(
    readonly role: Role,
    readonly url: string,
    /** The GM's key for the room (sent first on every connect; nothing else goes before the server's yes). */
    private readonly gmKey: string | null = null,
  ) {
    this.connect();
  }

  get open() {
    return this.ws?.readyState === WebSocket.OPEN && (!this.gmKey || this.authed);
  }

  private connect() {
    if (this.closed) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.tries = 0;
      this.authed = false;
      this.awaitStored = false;
      this.queue = [];
      if (this.beat) clearInterval(this.beat);
      if (this.role === 'player') this.beat = setInterval(() => this.send({ t: 'alive' }), HEARTBEAT_MS);
      if (this.gmKey) ws.send(encodeMsg({ from: this.role, peer: this.peer, m: { t: 'auth', key: this.gmKey } }));
      else this.onOpen?.();
    };
    ws.onmessage = (e: MessageEvent) => {
      if (typeof e.data !== 'string') return;
      let env: Envelope;
      try {
        env = decodeMsg(e.data) as Envelope;
      } catch {
        return;
      }
      if (!env || typeof env !== 'object' || !env.m || typeof env.peer !== 'string' || env.peer === this.peer) return;
      if (env.from === 'server') {
        const a = env.m as { t: string; ok?: boolean; stored?: boolean };
        if (!this.gmKey || this.authed) return;
        if (a.t === 'stored' && this.awaitStored) {
          this.awaitStored = false;
          this.onStored?.(env.m as StoredMsg);
          this.ready(ws);
          return;
        }
        if (a.t !== 'auth') return;
        if (!a.ok) {
          console.warn('The room refused the GM key');
          // (A refused key is not kept: a reload with a new one is not shadowed, a stale one not reused.)
          try {
            localStorage.removeItem(`worldspring-gmkey:${this.url}`);
          } catch {
            /* no storage */
          }
          return;
        }
        if (a.stored) this.awaitStored = true;
        else this.ready(ws);
        return;
      }
      if (env.from !== 'dm' && env.from !== 'player') return;
      // (Same role is ignored, as on the local channel, except what players show each other.)
      if (env.from === this.role && !(env.from === 'player' && (env.m.t === 'ping' || env.m.t === 'ruler'))) return;
      this.onMessage(env.m as Msg, { role: env.from, peer: env.peer, ...(typeof env.seq === 'number' ? { seq: env.seq } : {}) });
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.authed = false;
      this.queue = [];
      if (this.beat) clearInterval(this.beat);
      this.beat = null;
      if (this.closed) return;
      const wait = Math.min(15_000, 500 * 2 ** this.tries++) * (0.75 + Math.random() * 0.5);
      this.retry = setTimeout(() => this.connect(), wait);
    };
    ws.onerror = () => ws.close();
  }

  /** The server has accepted the key (and the GM has had what the room holds). */
  private ready(ws: WebSocket) {
    this.authed = true;
    for (const t of this.queue.splice(0)) ws.send(t);
    this.onOpen?.();
  }

  send(m: Msg) {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    const text = encodeMsg({ from: this.role, peer: this.peer, m });
    if (this.gmKey && !this.authed) {
      // (Held until the server has said yes; a message not worth keeping if it never does.)
      if (this.queue.length < 256) this.queue.push(text);
      return;
    }
    this.ws.send(text);
  }

  close() {
    this.closed = true;
    if (this.retry) clearTimeout(this.retry);
    if (this.beat) clearInterval(this.beat);
    this.ws?.close();
    this.ws = null;
  }
}

/** Several links as one: sends to each, hears from each. */
export class LinkSet implements PlayLink {
  onMessage: (m: Msg, from: From) => void = () => {};
  onOpen?: () => void;
  onStored?: (m: StoredMsg) => void;
  constructor(private readonly links: PlayLink[]) {
    for (const l of links) {
      l.onMessage = (m, from) => this.onMessage(m, from);
      l.onOpen = () => this.onOpen?.();
      l.onStored = (m) => this.onStored?.(m);
    }
  }
  get open() {
    return this.links.some((l) => l.open);
  }
  get remote() {
    return this.links.some((l) => l.remote);
  }
  send(m: Msg, remoteOnly?: boolean) {
    for (const l of this.links) l.send(m, remoteOnly);
  }
  close() {
    for (const l of this.links) l.close();
  }
}

/** The link this page uses: the local channel, with a room's socket as well if the address names one
 * (`?room=ws://host/r/<name>`), or for a players' window the socket alone. */
export function makeLink(role: Role): PlayLink {
  const room = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('room');
  if (!room || !/^wss?:\/\//.test(room)) return new PlayChannel(role);
  const sock = new SocketLink(role, room, role === 'dm' ? gmKeyFor(room) : null);
  return role === 'dm' ? new LinkSet([new PlayChannel(role), sock]) : sock;
}
