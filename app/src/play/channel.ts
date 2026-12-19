// Messages between the DM's window and the player window (same browser, same origin): play
// state changes as ops, plus what is only shown in passing (camera, pings, the ruler, what
// the characters see now). The player window builds its own map from the world file.
import type { WorldFile } from '../gen/protocol';
import type { Bitmap } from './vision';
import type { Op, PlayState, Token } from './state';
import { joinSpec, roomRef } from './joinroom';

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
  | { t: 'snapshot'; world: WorldFile; state: PlayState; scene: Scene; camera: CameraMsg | null; vision: Vision | null; visions?: Record<string, Vision>; on: boolean; places: boolean; hash?: string }
  /** The world's edits changed (names, created sites). */
  | { t: 'edits'; world: WorldFile }
  | { t: 'op'; op: Op }
  /** Over a room: the server's last word on a token this end moved (the token it holds, when it refused the move). */
  | { t: 'ack'; id: string; token?: Token }
  | { t: 'scene'; scene: Scene }
  | { t: 'camera'; camera: CameraMsg }
  | { t: 'ping'; loc: string; x: number; y: number }
  | { t: 'ruler'; ruler: Ruler | null }
  | { t: 'vision'; vision: Vision | null; loc?: string }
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
  | { t: 'picture'; id: string; data: string | null; /** Over a room: the player (its peer) who asked. */ to?: string }
  /** A table extension's message in passing (not kept): to every other window at the table. */
  | { t: 'ext'; ext: string; data: unknown }
  /** Over a room, a player: take a PC the GM flagged (`Token.pc`) that nobody has, or give one of its own back. */
  | { t: 'claim'; token: string }
  | { t: 'release'; token: string }
  /** Over a room, from the server: its answer to this end's `claim` or `release` (refused: why). */
  | { t: 'claimed' | 'released'; ok: boolean; token: string; reason?: string };

export type Role = 'dm' | 'player';

/** A link's state: `open`; `connecting` (never open yet); `down` (lost, trying again); `refused` (the room
 * turned the GM key away: not tried again). A local channel is always open. */
export type LinkStatus = 'open' | 'connecting' | 'down' | 'refused';

/** Who sent a message that came over the link (a local window has the peer 'local'). */
export interface From {
  role: Role;
  peer: string;
  /** Over a room server: the op's number in the room (a snapshot's: the last op in it). */
  seq?: number;
  /** Over a room server: the seat (and its name) of a player the server let in. */
  player?: string;
  name?: string;
}

/** One end of the link between the DM's window and the players': the same window, another
 * window of this browser (`PlayChannel`), or a room on a server (`SocketLink`). */
export interface PlayLink {
  onMessage: (m: Msg, from: From) => void;
  /** The link (re)opened (a socket connected): say hello again, or announce the DM. */
  onOpen?: () => void;
  /** A room's server handed this GM what it holds (before `onOpen`, which then pushes the GM's own). */
  onStored?: (m: StoredMsg) => void;
  /** The link's state changed (`unacked`, going down: the tokens whose ops this end sent the room never took). */
  onStatus?: (s: LinkStatus, unacked?: string[]) => void;
  readonly status: LinkStatus;
  /** Whether messages can go out now. */
  readonly open: boolean;
  /** A players' window over a room: its seat's id. */
  readonly seat?: string | null;
  /** A players' window over a room: the name its seat goes by. */
  readonly seatName?: string | null;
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
  readonly status: LinkStatus = 'open';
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
    if (remoteOnly || !this.ch) return;
    const out = { from: this.role, m };
    try {
      this.ch.postMessage(out);
    } catch {
      // (A DataCloneError: a reactive proxy or a function in the message. Plain data goes through JSON.)
      try {
        this.ch.postMessage(JSON.parse(JSON.stringify(out)));
      } catch (e) {
        console.warn('play channel: message not sent', e);
      }
    }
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

/** The longest byte array a `$r8` may unpack to (a corrupt length allocates no more). */
const R8_MAX = 1 << 24;

/** `b` run-length coded: its length, then a (run, byte) pair per run, numbers as LEB128 varints.
 * Null when that is not shorter than `b` (noise, tiny arrays). */
function toRle(b: Uint8Array): Uint8Array | null {
  if (b.length > R8_MAX) return null;
  const out = new Uint8Array(b.length);
  let n = 0;
  const put = (v: number) => {
    for (; v > 127; v >>>= 7) {
      if (n >= out.length) return false;
      out[n++] = (v & 127) | 128;
    }
    if (n >= out.length) return false;
    out[n++] = v;
    return true;
  };
  if (!put(b.length)) return null;
  for (let i = 0; i < b.length; ) {
    let j = i + 1;
    while (j < b.length && b[j] === b[i]) j++;
    if (!put(j - i) || n >= out.length) return null;
    out[n++] = b[i];
    i = j;
  }
  return n < b.length ? out.subarray(0, n) : null;
}

function fromRle(t: string): Uint8Array {
  const r = fromB64(t);
  let i = 0;
  const get = () => {
    let v = 0;
    for (let s = 0; s < 28 && i < r.length; s += 7) {
      const c = r[i++];
      v |= (c & 127) << s;
      if (c < 128) return v;
    }
    throw new Error('bad $r8');
  };
  const len = get();
  if (len > R8_MAX) throw new Error('bad $r8');
  const b = new Uint8Array(len);
  let o = 0;
  while (i < r.length) {
    const run = get();
    if (i >= r.length || run === 0 || run > len - o) throw new Error('bad $r8');
    b.fill(r[i++], o, o + run);
    o += run;
  }
  if (o !== len) throw new Error('bad $r8');
  return b;
}

/** A message as JSON: byte arrays (fog chunks, `fogbits.bits`) travel as `{ $r8: base64 }` (run-length
 * coded) when that is shorter, else `{ $u8: base64 }`. */
export function encodeMsg(env: unknown): string {
  return JSON.stringify(env, (_k, v) => {
    if (!(v instanceof Uint8Array)) return v;
    const r = toRle(v);
    return r ? { $r8: toB64(r) } : { $u8: toB64(v) };
  });
}

/** Reads both forms (snapshots stored before `$r8` use `$u8`); throws on a bad one. */
export function decodeMsg(text: string): unknown {
  return JSON.parse(text, (_k, v) => {
    if (!v || typeof v !== 'object') return v;
    if (typeof v.$u8 === 'string') return fromB64(v.$u8);
    if (typeof v.$r8 === 'string') return fromRle(v.$r8);
    return v;
  });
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
  m: Msg | { t: 'auth'; ok: boolean; stored?: boolean } | { t: 'joined'; player: string; name: string; token?: string } | { t: 'join'; ok: false; reason: string } | StoredMsg;
  seq?: number;
  player?: string;
  name?: string;
}

/** What a player sends first over a room: an invite and a name (a new seat), or its seat and token. */
export type JoinCred = { invite: string; name: string } | { player: string; token: string };

/** How a players' window gets into a room (see `joinroom.ts`). */
export interface JoinSpec {
  /** What to send first (asked before each connect; null: nothing to join with). */
  credentials(): Promise<JoinCred | null>;
  joined(j: { player: string; name: string; token?: string }): void;
  refused(reason: string): void;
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
/** A token op's ack not back after this long: the others' ops for the token count again. */
const PENDING_MS = 10_000;

/** The token an op is about, for the acks the room sends (a token's move, or extension data on it). */
function pendingKey(m: Msg): string | null {
  if (m.t !== 'op') return null;
  if (m.op.t === 'token') return m.op.token.id;
  if (m.op.t === 'meta' && typeof m.op.token === 'string') return m.op.token;
  return null;
}

export class SocketLink implements PlayLink {
  onMessage: (m: Msg, from: From) => void = () => {};
  onOpen?: () => void;
  onStored?: (m: StoredMsg) => void;
  onStatus?: (s: LinkStatus, unacked?: string[]) => void;
  status: LinkStatus = 'connecting';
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
  /** Token ops this end sent that the server has not acked yet, per token (with when the last went out).
   * Meanwhile the others' ops for that token are skipped, so every end ends on the server's last one. */
  private readonly pending = new Map<string, { n: number; at: number }>();

  constructor(
    readonly role: Role,
    readonly url: string,
    /** The GM's key for the room (sent first on every connect; nothing else goes before the server's yes);
     * `true`: the GM signed in on this site (the server knows the cookie). */
    private readonly gmKey: string | true | null = null,
    /** A players' window over a server that asks for a seat. */
    private readonly join: JoinSpec | null = null,
  ) {
    this.connect();
  }

  private setStatus(s: LinkStatus, unacked?: string[]) {
    if (s === this.status) return;
    this.status = s;
    this.onStatus?.(s, unacked);
  }

  /** A players' window: the server has given it its seat. */
  private joined = false;
  seat: string | null = null;
  seatName: string | null = null;

  get open() {
    return this.ws?.readyState === WebSocket.OPEN && (!this.gmKey || this.authed) && (!this.join || this.joined);
  }

  private connect() {
    if (this.closed) return;
    if (!this.join) return this.dial(null);
    // (The name is asked before the socket opens: the server gives a silent one a minute.)
    void this.join.credentials().then((c) => {
      if (this.closed) return;
      if (!c) {
        this.closed = true;
        this.join?.refused('invite');
      } else this.dial(c);
    });
  }

  private dial(cred: JoinCred | null) {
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
      this.pending.clear();
      this.joined = false;
      if (this.beat) clearInterval(this.beat);
      this.beat = null;
      if (cred) ws.send(encodeMsg({ from: this.role, peer: this.peer, m: { t: 'join', ...cred } }));
      else this.started(ws);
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
      if (env.from === 'server' && env.m.t === 'ack' && typeof env.m.id === 'string') {
        const id = env.m.id;
        const p = this.pending.get(id);
        if (!p) return;
        // (An ack lost on the way: the count is let go once the last send is old.)
        if (--p.n > 0 && performance.now() - p.at < PENDING_MS) return;
        this.pending.delete(id);
        // (The last one acked: what the server holds goes on screen when it refused the move.)
        if (env.m.token) this.onMessage({ t: 'ack', id, token: env.m.token }, { role: 'dm', peer: env.peer });
        return;
      }
      if (env.from === 'server' && (env.m.t === 'claimed' || env.m.t === 'released')) {
        this.onMessage(env.m as Msg, { role: 'dm', peer: env.peer });
        return;
      }
      if (env.from === 'server') {
        const a = env.m as { t: string; ok?: boolean; stored?: boolean; reason?: string };
        if (this.join) {
          if (a.t === 'joined' && !this.joined) {
            this.joined = true;
            this.seat = String((env.m as { player: string }).player);
            this.seatName = String((env.m as { name?: string }).name ?? '');
            this.join.joined(env.m as { player: string; name: string; token?: string });
            this.started(ws);
          } else if (a.t === 'join' && a.ok === false) {
            this.closed = true;
            this.join.refused(String(a.reason ?? 'join'));
          }
          return;
        }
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
          // (The server closes the socket: not opened again with the same key.)
          this.closed = true;
          this.setStatus('refused');
          // (A refused key is not kept: a reload with a new one is not shadowed, a stale one not reused.)
          try {
            if (this.gmKey !== true) localStorage.removeItem(`worldspring-gmkey:${this.url}`);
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
      if (env.from === this.role && !(env.from === 'player' && (env.m.t === 'ping' || env.m.t === 'ruler' || env.m.t === 'ext'))) return;
      // (The GM's window takes every player's extension data: only its own moves wait for the room.)
      const held = pendingKey(env.m as Msg);
      if (held && (this.role === 'player' || (env.m as { op: Op }).op.t === 'token')) {
        const p = this.pending.get(held);
        if (p && performance.now() - p.at < PENDING_MS) return;
      }
      this.onMessage(env.m as Msg, {
        role: env.from,
        peer: env.peer,
        ...(typeof env.seq === 'number' ? { seq: env.seq } : {}),
        ...(typeof env.player === 'string' ? { player: env.player, name: String(env.name ?? '') } : {}),
      });
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.authed = false;
      this.queue = [];
      if (this.beat) clearInterval(this.beat);
      this.beat = null;
      if (this.closed) return;
      // (The tokens whose ops are not acked: the room may never have had them.)
      this.setStatus('down', [...this.pending.keys()]);
      const wait = Math.min(15_000, 500 * 2 ** this.tries++) * (0.75 + Math.random() * 0.5);
      this.retry = setTimeout(() => this.connect(), wait);
    };
    ws.onerror = () => ws.close();
  }

  /** The connection is usable for this end: a player has its seat, a GM sends its key, others are done. */
  private started(ws: WebSocket) {
    if (this.role === 'player') this.beat = setInterval(() => this.send({ t: 'alive' }), HEARTBEAT_MS);
    if (this.gmKey) {
      const m = this.gmKey === true ? { t: 'auth' } : { t: 'auth', key: this.gmKey };
      ws.send(encodeMsg({ from: this.role, peer: this.peer, m }));
    } else {
      this.setStatus('open');
      this.onOpen?.();
    }
  }

  /** The server has accepted the key (and the GM has had what the room holds). */
  private ready(ws: WebSocket) {
    this.authed = true;
    for (const t of this.queue.splice(0)) ws.send(t);
    this.setStatus('open');
    this.onOpen?.();
  }

  send(m: Msg) {
    if (this.ws?.readyState !== WebSocket.OPEN || (this.join && !this.joined)) return;
    const text = encodeMsg({ from: this.role, peer: this.peer, m });
    // (The room acks token ops, and a player's extension data on its token, by the token's id.)
    const held = pendingKey(m);
    if (held && (m.t !== 'op' || m.op.t === 'token' || this.role === 'player')) {
      // (A count older than PENDING_MS starts again: its acks are not coming.)
      const p = this.pending.get(held);
      const now = performance.now();
      this.pending.set(held, { n: p && now - p.at < PENDING_MS ? p.n + 1 : 1, at: now });
    }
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
  onStatus?: (s: LinkStatus, unacked?: string[]) => void;
  private readonly links: PlayLink[] = [];
  constructor(links: PlayLink[]) {
    for (const l of links) this.add(l);
  }
  add(l: PlayLink) {
    l.onMessage = (m, from) => this.onMessage(m, from);
    l.onOpen = () => this.onOpen?.();
    l.onStored = (m) => this.onStored?.(m);
    l.onStatus = (_, unacked) => this.onStatus?.(this.status, unacked);
    this.links.push(l);
    // (A room's socket added: `connecting` until it opens, never taken for a link that went down.)
    this.onStatus?.(this.status);
  }
  remove(l: PlayLink) {
    const i = this.links.indexOf(l);
    if (i < 0) return;
    this.links.splice(i, 1);
    l.close();
  }
  /** The room's socket's state (open with none). */
  get status(): LinkStatus {
    return this.links.find((l) => l.remote)?.status ?? 'open';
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
  /** To this browser's windows only (never a room's socket). */
  sendLocal(m: Msg) {
    for (const l of this.links) if (l instanceof PlayChannel) l.send(m);
  }
  close() {
    for (const l of this.links) l.close();
  }
}

/** The link this page uses: the local channel, with a room's socket as well if the address names one
 * (`?room=ws://host/r/<name>`, or `?room=<id>` on the site that serves the rooms), or for a players'
 * window the socket alone. The DM's window can open a room later (`LinkSet.add`). */
export function makeLink(role: Role): PlayLink {
  const ref = roomRef();
  if (!ref) return new PlayChannel(role);
  if (role === 'dm') {
    const set = new LinkSet([new PlayChannel(role)]);
    set.add(new SocketLink(role, ref.url, gmKeyFor(ref.url) ?? (ref.byId ? true : null)));
    return set;
  }
  const join = joinSpec(ref);
  return new SocketLink(role, ref.url, null, join);
}

/** The DM's window's link: always a set, so a room can be opened from the panel. */
export function makeDmLink(): LinkSet {
  const l = makeLink('dm');
  return l instanceof LinkSet ? l : new LinkSet([l]);
}
