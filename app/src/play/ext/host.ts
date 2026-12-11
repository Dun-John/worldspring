// Table extensions: a page in a sandboxed frame beside the map (an initiative tracker, a dice tray)
// that reads and changes play through `ext-sdk.js` over postMessage. The host answers one frame:
// it reads what this window has (a player's frame sees only what that player was sent), keeps the
// extension to its own id's data, and lets a player change only its own token. See docs/extensions.md.

import { EXT_ID, EXT_MAX, extUrlOk, jsonSize, MAX_SIGHT_FT, ROLES, type ExtRef, type Op, type Shape, type Token, type TokenRole } from '../state';
import type { ExtEvent, PlayController } from '../controller';

/** An extension's manifest, its addresses made absolute. */
export interface Manifest {
  id: string;
  name: string;
  version: string;
  description?: string;
  icon?: string;
  panel?: { url: string; height: number };
  /** A page drawn over the map (transparent, never clicked), shown while the panel asks. */
  overlay?: { url: string };
  /** Where it was read from. */
  url: string;
}

/** The app's own address (its base), that `builtin:` names resolve against. */
const appBase = () => new URL(import.meta.env.BASE_URL, location.href);

/** The manifest's address: a built-in one's under the app's `extensions/`. */
export function manifestUrl(url: string): string {
  const b = /^builtin:(.+)$/.exec(url);
  return b ? new URL(`extensions/${b[1]}/manifest.json`, appBase()).href : url;
}

/** Whether a page or picture named by a manifest may be shown: https, http on this machine, or the
 * manifest's own site. */
function urlOk(u: string, manifest: string): boolean {
  return extUrlOk(u) || new URL(u).origin === new URL(manifest).origin;
}

/** The built-in extensions, offered in the panel. */
export const BUILTINS: { url: string; name: string }[] = [
  { url: 'builtin:initiative', name: 'Initiative tracker' },
  { url: 'builtin:dice', name: 'Dice' },
];

const manifests = new Map<string, Promise<Manifest>>();

/** Read and check a manifest (`ExtRef.url`; kept once read). Throws with a reason. */
export function loadManifest(url: string): Promise<Manifest> {
  let p = manifests.get(url);
  if (!p) {
    p = readManifest(url);
    manifests.set(url, p);
    p.catch(() => manifests.delete(url));
  }
  return p;
}

async function readManifest(url: string): Promise<Manifest> {
  if (!extUrlOk(url)) throw new Error('The address must start with https:// (or be http://localhost).');
  const at = manifestUrl(url);
  let raw: Record<string, unknown>;
  try {
    const r = await fetch(at, { credentials: 'omit', cache: 'no-cache' });
    if (!r.ok) throw new Error(`The manifest could not be read (${r.status}).`);
    raw = await r.json();
  } catch (e) {
    throw new Error(e instanceof SyntaxError ? 'The manifest is not JSON.' : e instanceof TypeError ? `The manifest could not be fetched from ${at} (offline, or its host does not allow it).` : (e as Error).message);
  }
  if (!raw || typeof raw !== 'object') throw new Error('The manifest is not an object.');
  const id = raw.id;
  if (typeof id !== 'string' || !EXT_ID.test(id)) throw new Error('The manifest needs an id: lower case letters, digits, ".", "_" or "-".');
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 64) : '';
  if (!name) throw new Error('The manifest needs a name.');
  const m: Manifest = { id, name, version: String(raw.version ?? ''), url: at };
  if (typeof raw.description === 'string') m.description = raw.description.slice(0, 300);
  const rel = (u: unknown): string | null => {
    if (typeof u !== 'string' || !u) return null;
    try {
      const abs = new URL(u, at).href;
      return urlOk(abs, at) ? abs : null;
    } catch {
      return null;
    }
  };
  const icon = rel(raw.icon);
  if (icon) m.icon = icon;
  const panel = raw.panel as { url?: unknown; height?: unknown } | undefined;
  if (panel && typeof panel === 'object') {
    const pu = rel(panel.url);
    if (!pu) throw new Error('The panel’s address must be https:// (or on the manifest’s site).');
    const h = Number(panel.height);
    m.panel = { url: pu, height: Number.isFinite(h) && h >= 80 ? Math.min(800, h) : 360 };
    const overlay = raw.overlay as { url?: unknown } | undefined;
    if (overlay && typeof overlay === 'object') {
      const ou = rel(overlay.url);
      if (!ou) throw new Error('The overlay’s address must be https:// (or on the manifest’s site).');
      m.overlay = { url: ou };
    }
  }
  return m;
}

/** Whether an enabled extension has a panel to open (its manifest read; null when it can't be, to ask again). */
export const hasPanel = (e: ExtRef): Promise<boolean | null> =>
  loadManifest(e.url).then(
    (m) => !!m.panel && m.id === e.id,
    () => null,
  );

/** Whether an enabled extension draws over the map (it has an overlay; null when its manifest can't be
 * read). Such a one runs in every window whether its pane is open or not, so what others do with it
 * (a GM's throw of the dice) shows on every screen. */
export const hasOverlay = (e: ExtRef): Promise<boolean | null> =>
  loadManifest(e.url).then(
    (m) => !!m.panel && !!m.overlay && m.id === e.id,
    () => null,
  );

/** The entry the room keeps for an extension read from `url`. */
export function refOf(url: string, m: Manifest): ExtRef {
  const r: ExtRef = { id: m.id, url, name: m.name };
  if (m.icon && extUrlOk(m.icon)) r.icon = m.icon;
  return r;
}

/** The frame's sandbox: scripts, forms and popups; its own origin only when it is not the app's. */
export function sandboxFor(panelUrl: string): string {
  const own = new URL(panelUrl).origin === location.origin;
  return `allow-scripts allow-forms allow-popups${own ? '' : ' allow-same-origin'}`;
}

/** A call from the frame: `{ ws: 'worldspring', id, call, args }`. */
interface Call {
  ws: 'worldspring';
  id: number;
  call: string;
  args: unknown[];
}

/** Fields a GM's extension may change on a token, and how each is checked. */
const TOKEN_FIELDS: Record<string, (v: unknown) => boolean> = {
  name: (v) => typeof v === 'string' && v.length <= 80,
  loc: (v) => typeof v === 'string' && v.length > 0 && v.length <= 200,
  x: (v) => typeof v === 'number' && Number.isFinite(v),
  y: (v) => typeof v === 'number' && Number.isFinite(v),
  size: (v) => typeof v === 'number' && v > 0 && v <= 16,
  color: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 0xffffff,
  kind: (v) => v === 'character' || v === 'light',
  role: (v) => v === undefined || v === null || ROLES.includes(v as TokenRole),
  image: (v) => v === undefined || v === null || (typeof v === 'string' && v.length <= 200),
  hidden: (v) => v === undefined || v === null || typeof v === 'boolean',
  owner: (v) => v === undefined || v === null || (typeof v === 'string' && v.length <= 64),
  vision: (v) => v === undefined || v === null || typeof v === 'boolean',
  light: (v) => v === undefined || v === null || (typeof v === 'number' && v >= 0 && v <= 200),
  sight: (v) => v === undefined || v === null || (typeof v === 'number' && v >= 0 && v <= MAX_SIGHT_FT),
};

/** The app's look in this window. */
const themeNow = (): 'light' | 'dark' => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/** Ops and messages an extension may send a second (the room allows a player 30 moves and 10 messages). */
const OPS_PER_SEC = 20;
const MSGS_PER_SEC = 10;

export class ExtHost {
  private ready = false;
  private dirty = { tokens: false, shapes: false };
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private sceneTimer: ReturnType<typeof setInterval>;
  private sceneLoc = '';
  private readonly themeWatch: MutationObserver;
  private themeSent: 'light' | 'dark' = themeNow();
  private readonly counts = { ops: [0, 0], msgs: [0, 0], notes: [0, 0] } as Record<'ops' | 'msgs' | 'notes', [number, number]>;
  private readonly onWindow = (e: MessageEvent) => this.heard(e);
  private readonly onPlay = (e: ExtEvent) => this.played(e);
  /** Where answers go: the panel's origin, or anywhere for a frame without one of its own. */
  private readonly target: string;
  private readonly overlayTarget: string;

  constructor(
    private readonly play: PlayController,
    readonly ref: ExtRef,
    private readonly frame: HTMLIFrameElement,
    panelUrl: string,
    /** The overlay's frame (over the map), if the manifest has one: it may only talk to the panel. */
    private readonly overlay: HTMLIFrameElement | null = null,
    overlayUrl = '',
  ) {
    const targetOf = (u: string) => (new URL(u).origin === location.origin ? '*' : new URL(u).origin);
    this.target = targetOf(panelUrl);
    this.overlayTarget = overlay ? targetOf(overlayUrl) : '';
    window.addEventListener('message', this.onWindow);
    play.extListeners.add(this.onPlay);
    this.sceneTimer = setInterval(() => this.watchScene(), 500);
    // (The app's look, light or dark: `theme.svelte.ts` keeps it on the root element in either window.)
    this.themeWatch = new MutationObserver(() => this.watchTheme());
    this.themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  dispose() {
    window.removeEventListener('message', this.onWindow);
    this.play.extListeners.delete(this.onPlay);
    clearInterval(this.sceneTimer);
    this.themeWatch.disconnect();
    if (this.flushTimer) clearTimeout(this.flushTimer);
  }

  private get gm() {
    return this.play.role === 'dm';
  }

  private post(m: Record<string, unknown>, toOverlay = false) {
    const [f, target] = toOverlay ? [this.overlay, this.overlayTarget] : [this.frame, this.target];
    try {
      f?.contentWindow?.postMessage({ ws: 'worldspring', ...m }, target);
    } catch {
      /* the frame went away */
    }
  }

  private emit(ev: string, data: unknown) {
    if (this.ready) this.post({ ev, data });
  }

  /** At most `n` a second of `kind`. */
  private allow(kind: 'ops' | 'msgs' | 'notes', n: number): boolean {
    const c = this.counts[kind];
    const now = Math.floor(performance.now() / 1000);
    if (c[0] !== now) [c[0], c[1]] = [now, 0];
    return ++c[1] <= n;
  }

  // What the extension sees.

  /** The tokens this window has (a player's: not the hidden ones), as the extension gets them. */
  private tokens(): ReturnType<ExtHost['tokenView']>[] {
    return Object.values(this.play.state.tokens)
      .filter((t) => this.gm || !t.hidden)
      .map((t) => this.tokenView(t));
  }

  private tokenView(t: Token) {
    const { meta, ...rest } = t;
    return { ...rest, meta: meta?.[this.ref.id] ?? null };
  }

  private shapeView(s: Shape) {
    const { meta, ...rest } = s;
    return { ...rest, meta: meta?.[this.ref.id] ?? null };
  }

  private shown(id: unknown): Token | null {
    const t = typeof id === 'string' ? this.play.state.tokens[id] : undefined;
    return t && (this.gm || !t.hidden) ? t : null;
  }

  private watchScene() {
    if (!this.ready) return;
    const s = this.play.sceneHere;
    if (s.loc === this.sceneLoc) return;
    this.sceneLoc = s.loc;
    this.emit('scene', s);
  }

  private watchTheme() {
    const t = themeNow();
    if (t === this.themeSent) return;
    this.themeSent = t;
    this.emit('theme', t);
  }

  private later(kind: 'tokens' | 'shapes') {
    this.dirty[kind] = true;
    // (A drag sends a move many times a second: the frame hears the list a few times a second.)
    this.flushTimer ??= setTimeout(() => {
      this.flushTimer = null;
      if (this.dirty.tokens) this.emit('tokens', this.tokens());
      if (this.dirty.shapes) this.emit('shapes', Object.values(this.play.state.shapes).map((s) => this.shapeView(s)));
      this.dirty = { tokens: false, shapes: false };
    }, 80);
  }

  private played(e: ExtEvent) {
    if (!this.ready) return;
    if (e.t === 'state') {
      this.later('tokens');
      this.later('shapes');
      this.emit('meta', { value: this.play.state.meta?.[this.ref.id] ?? null });
      return;
    }
    if (e.t === 'msg') {
      if (e.ext === this.ref.id) this.emit('message', { data: e.data, from: e.from });
      return;
    }
    const op = e.op;
    if (op.t === 'token' || op.t === 'untoken') this.later('tokens');
    else if (op.t === 'shape' || op.t === 'unshape') this.later('shapes');
    else if (op.t === 'reset') {
      this.later('tokens');
      this.later('shapes');
      this.emit('meta', { value: null });
    } else if (op.t === 'meta' && op.ext === this.ref.id) {
      if (op.token !== undefined) {
        if (!this.shown(op.token)) return;
        this.later('tokens');
        this.emit('meta', { token: op.token, value: op.value ?? null });
      } else if (op.shape !== undefined) {
        this.later('shapes');
        this.emit('meta', { shape: op.shape, value: op.value ?? null });
      } else this.emit('meta', { value: op.value ?? null });
    }
  }

  // Calls from the frame.

  private heard(e: MessageEvent) {
    // (Only this extension's frames; anything else on the page is not for this host.)
    const fromOverlay = !!this.overlay?.contentWindow && e.source === this.overlay.contentWindow;
    if (!fromOverlay && (!this.frame.contentWindow || e.source !== this.frame.contentWindow)) return;
    const c = e.data as Call;
    if (!c || typeof c !== 'object' || c.ws !== 'worldspring' || typeof c.id !== 'number' || typeof c.call !== 'string') return;
    if (fromOverlay) {
      // The overlay reaches the table only through its panel.
      if (c.call !== 'peer') return this.post({ re: c.id, ok: false, error: 'An overlay may only call peer' }, true);
      const a = Array.isArray(c.args) ? c.args : [];
      const n = jsonSize(a[0]);
      if (n < 0 || n > EXT_MAX) return this.post({ re: c.id, ok: false, error: 'Too big' }, true);
      this.post({ ev: 'peer', data: a[0] ?? null });
      return this.post({ re: c.id, ok: true, value: null }, true);
    }
    let value: unknown;
    try {
      value = this.answer(c.call, Array.isArray(c.args) ? c.args : []);
    } catch (err) {
      return this.post({ re: c.id, ok: false, error: (err as Error).message || 'Failed' });
    }
    this.post({ re: c.id, ok: true, value: value ?? null });
  }

  private change(op: Op) {
    if (!this.allow('ops', OPS_PER_SEC)) throw new Error('Too many changes at once');
    const why = this.play.extChange(op);
    if (why) throw new Error(why);
  }

  private checkSize(value: unknown) {
    const n = jsonSize(value);
    if (n < 0) throw new Error('Not JSON');
    if (n > EXT_MAX) throw new Error(`Too big (${n} > ${EXT_MAX} characters of JSON)`);
  }

  private gmOnly() {
    if (!this.gm) throw new Error('Only the GM may do that');
  }

  private answer(call: string, a: unknown[]): unknown {
    const ext = this.ref.id;
    const st = this.play.state;
    switch (call) {
      case 'ready': {
        // (A second `ready`: the panel reloaded, and its overlay is off again.)
        if (this.ready) this.overlay?.classList.remove('on');
        this.ready = true;
        this.sceneLoc = this.play.sceneHere.loc;
        this.themeSent = themeNow();
        return { ext, role: this.gm ? 'gm' : 'player', player: this.gm ? null : this.play.seatOf, online: this.play.online, theme: this.themeSent };
      }
      case 'tokens.list':
        return this.tokens();
      case 'tokens.get': {
        const t = this.shown(a[0]);
        return t ? this.tokenView(t) : null;
      }
      case 'tokens.update': {
        const t = this.shown(a[0]);
        if (!t) throw new Error('No such token');
        const patch = a[1] as Record<string, unknown>;
        if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('The patch must be an object');
        const keys = Object.keys(patch);
        if (!this.gm) {
          if (keys.some((k) => k !== 'x' && k !== 'y') || keys.some((k) => !TOKEN_FIELDS[k](patch[k]))) throw new Error('A player may only move its token (x, y)');
          return this.change({ t: 'token', token: { ...t, x: (patch.x as number) ?? t.x, y: (patch.y as number) ?? t.y } });
        }
        const next: Record<string, unknown> = { ...t };
        for (const k of keys) {
          const ok = TOKEN_FIELDS[k];
          if (!ok) throw new Error(`Not a token field: ${k}`);
          if (!ok(patch[k])) throw new Error(`Not a good value for ${k}`);
          if (k === 'owner' && typeof patch[k] === 'string' && !this.play.knownSeat(patch[k] as string)) throw new Error('Not a seat at this table');
          if (patch[k] === null || patch[k] === undefined || patch[k] === false) delete next[k];
          else next[k] = patch[k];
        }
        if (next.kind === 'light') delete next.role;
        return this.change({ t: 'token', token: next as unknown as Token });
      }
      case 'tokens.setMeta': {
        if (!this.shown(a[0])) throw new Error('No such token');
        this.checkSize(a[1]);
        return this.change({ t: 'meta', ext, token: a[0] as string, value: a[1] ?? null });
      }
      case 'shapes.list':
        return Object.values(st.shapes).map((s) => this.shapeView(s));
      case 'shapes.setMeta': {
        this.gmOnly();
        if (typeof a[0] !== 'string' || !st.shapes[a[0]]) throw new Error('No such shape');
        this.checkSize(a[1]);
        return this.change({ t: 'meta', ext, shape: a[0], value: a[1] ?? null });
      }
      case 'room.getMeta':
        return st.meta?.[ext] ?? null;
      case 'room.setMeta':
        this.gmOnly();
        this.checkSize(a[0]);
        return this.change({ t: 'meta', ext, value: a[0] ?? null });
      case 'scene':
        return this.play.sceneHere;
      case 'broadcast': {
        this.checkSize(a[0]);
        if (!this.allow('msgs', MSGS_PER_SEC)) throw new Error('Too many messages (10 a second)');
        if (!this.play.extSend(ext, a[0] ?? null)) throw new Error('Not connected');
        return null;
      }
      case 'peer': {
        if (!this.overlay) throw new Error('This extension has no overlay');
        this.checkSize(a[0]);
        this.post({ ev: 'peer', data: a[0] ?? null }, true);
        return null;
      }
      case 'overlay': {
        if (!this.overlay) throw new Error('This extension has no overlay');
        this.overlay.classList.toggle('on', !!a[0]);
        return null;
      }
      case 'notify': {
        const text = String(a[0] ?? '').trim().slice(0, 160);
        if (text && this.allow('notes', 2)) this.play.notify(`${this.ref.name}: ${text}`);
        return null;
      }
    }
    throw new Error(`Unknown call: ${call}`);
  }
}
