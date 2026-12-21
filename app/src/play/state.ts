// Play mode state (local table): tokens, shapes, fog of war, doors, per-location settings and
// the grid's scale. Every change is an `Op`, applied the same way by the DM window and the
// player window (event sourcing over a BroadcastChannel), and saved per world. Nothing here
// belongs to a game system: tokens have a size in squares, the ruler measures in the grid's
// unit, shapes are plain outlines.
//
// Positions are in the squares of a location's grid: the world's squares on the surface
// (x ft / 5), or a building's or site's own grid inside it (`Interior` grid units).

import type { HexSeen } from '../render/hex';
import { KINDS, type Weather, type WeatherKind } from '../render/weather/model';
import { cleanSettings, type WeatherSettings } from '../render/weather/store.svelte';

/** Token sizes (squares a side). */
export const SIZES = [0.5, 1, 2, 3, 4];

/** A character or creature, or a light source (a torch on a wall, a brazier). */
export type TokenKind = 'character' | 'light';

/** What a character token stands for (lights have none). */
export type TokenRole = 'pc' | 'npc' | 'creature' | 'object';
export const ROLES: TokenRole[] = ['pc', 'npc', 'creature', 'object'];

export interface Token {
  id: string;
  /** The location it stands in (`surface` or `<interior id>@<level>`). */
  loc: string;
  /** Centre, in squares of the location's grid. */
  x: number;
  y: number;
  name: string;
  kind: TokenKind;
  /** Characters only; missing: a PC if the players see by it, else an NPC (`roleOf`). */
  role?: TokenRole;
  /** Squares a side. */
  size: number;
  color: number;
  /** A picture (id in the session store). */
  image?: string;
  /** Only the DM sees it. */
  hidden?: boolean;
  /** The notebook NPC it was dropped for (so dropping them again finds it). */
  npc?: string;
  /** Over a room: the seat (a player's id) that may move it. */
  owner?: string;
  /** Over a room: a player character a player may claim (`owner`) from the players' window. */
  pc?: boolean;
  /** The players see what it sees (line of sight). */
  vision?: boolean;
  /** How far it sees (ft; missing: `DEFAULT_SIGHT_FT`): the reach of line of sight and of radius vision. */
  sight?: number;
  /** Light it gives: radius in squares (the panel shows it in the grid's unit). */
  light?: number;
  /** Table extensions' data on it, by extension id (`ExtRef.id`). */
  meta?: Record<string, unknown>;
}

/** How far a token sees when it has no `sight` of its own (ft). */
export const DEFAULT_SIGHT_FT = 30;
/** The farthest a token sees (ft): 60 squares, the reach line of sight always had. */
export const MAX_SIGHT_FT = 300;

/** A token's sight in squares (a battlemap square is always 5 ft; the grid's scale is a label). */
export const sightSquares = (t: Token) => Math.min(MAX_SIGHT_FT, t.sight ?? DEFAULT_SIGHT_FT) / 5;

/** A character token's role (older tokens carry none). */
export function roleOf(t: Token): TokenRole {
  return t.role && ROLES.includes(t.role) ? t.role : t.vision ? 'pc' : 'npc';
}

export type ShapeKind = 'circle' | 'rect' | 'line' | 'cone';

/** A shape drawn on the map: from an origin (a grid corner) along a vector (squares): a
 * circle's radius, a rectangle's opposite corner, a line's or cone's length and direction. */
export interface Shape {
  id: string;
  loc: string;
  kind: ShapeKind;
  x: number;
  y: number;
  dx: number;
  dy: number;
  color: number;
  /** Table extensions' data on it, by extension id. */
  meta?: Record<string, unknown>;
}

/** A table extension the GM enabled: its id (from its manifest), the manifest's address (absolute:
 * https:, or http: on localhost; or `builtin:<name>`, one of the app's own), its name and icon. */
export interface ExtRef {
  id: string;
  url: string;
  name: string;
  /** A picture's address (absolute, as `url`), else none. */
  icon?: string;
}

/** An extension's id: lower case letters, digits, `.`, `_`, `-`. */
export const EXT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
/** The longest JSON an extension's value (or message) may be. */
export const EXT_MAX = 16384;

/** Whether an address may serve an extension: https, http on this machine, or one of the app's own. */
export function extUrlOk(u: string): boolean {
  if (/^builtin:[a-z0-9][a-z0-9._-]{0,63}$/.test(u)) return true;
  try {
    const x = new URL(u);
    return x.protocol === 'https:' || (x.protocol === 'http:' && (x.hostname === 'localhost' || x.hostname === '127.0.0.1'));
  } catch {
    return false;
  }
}

/** A value's JSON length (-1: not JSON). */
export function jsonSize(v: unknown): number {
  try {
    return JSON.stringify(v ?? null).length;
  } catch {
    return -1;
  }
}

/** The enabled extensions as sent or saved, the bad entries dropped (one per id). */
export function cleanExts(raw: unknown): ExtRef[] {
  const out: ExtRef[] = [];
  if (!Array.isArray(raw)) return out;
  for (const e of raw as Record<string, unknown>[]) {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !EXT_ID.test(e.id) || typeof e.url !== 'string' || !extUrlOk(e.url)) continue;
    if (out.some((o) => o.id === e.id) || out.length >= 32) continue;
    const r: ExtRef = { id: e.id, url: e.url, name: String(e.name ?? e.id).slice(0, 64) };
    if (typeof e.icon === 'string' && extUrlOk(e.icon)) r.icon = e.icon;
    out.push(r);
  }
  return out;
}

/** Extensions' data as saved: a plain object, by valid id, each value within `EXT_MAX`. */
function cleanMeta(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (EXT_ID.test(k) && v !== null && v !== undefined && jsonSize(v) >= 0 && jsonSize(v) <= EXT_MAX) out[k] = v;
  return Object.keys(out).length ? out : undefined;
}

/** `meta` with extension `ext`'s value set (null: taken out); undefined once empty. */
function withMeta(meta: Record<string, unknown> | undefined, ext: string, value: unknown): Record<string, unknown> | undefined {
  const m = { ...(meta ?? {}) };
  if (value === null || value === undefined) delete m[ext];
  else m[ext] = value;
  return Object.keys(m).length ? m : undefined;
}

export interface DoorState {
  /** Open (a portcullis: raised). */
  open?: boolean;
  /** A secret door the players know about. */
  found?: boolean;
  /** A locked door the DM has unlocked (it stays shut until opened; afterwards it is a plain door). */
  unlocked?: boolean;
}

/** A secret site's way in (a cave behind a waterfall) the players know about: kept with the doors,
 * as `<site>#fall` → { found } (so a remade world moves it with the site). */
export const fallCaveKey = (site: string) => `${site}#fall`;

/** Whether the players know of the secret site `site` (`Feature.site`). */
export const fallCaveFound = (s: PlayState, site: string) => !!s.doors[fallCaveKey(site)]?.found;

/** A hidden hazard (a trap, a sinkhole) the players know about: kept with the doors, as
 * `<loc>#h<id>` → { found }; `id` is its index in the level's furniture inside, its square
 * (`<i>:<j>`, world squares) on the surface. */
export const hazardKey = (loc: string, id: number | string) => `${loc}#h${id}`;
export const isHazardKey = (key: string) => key.charAt(key.lastIndexOf('#') + 1) === 'h';

export interface LocSettings {
  /** Fog of war: players see only what has been revealed. */
  fog: boolean;
  /** Darkness: characters see only what light reaches (with line of sight). */
  dark: boolean;
  /** How the fog shows to the players: a colour or the map blurred (missing: the place's default,
   * `locDefaults`). */
  look?: FogLook;
  /** What the players see by under fog (missing: the place's default, `settingsOf`). */
  sight?: Sight;
}

/** Fog drawn in a colour (0xRRGGBB) or as the map blurred, so its rough layout shows. */
export type FogLook = number | 'blur';

/** What players see by: their characters' line of sight (walls block it, Darkness applies), a
 * circle round each character (through walls, in the dark too), or only what the GM reveals. */
export type Sight = 'los' | 'radius' | 'none';
export const SIGHTS: Sight[] = ['los', 'radius', 'none'];

/** The fog colours the GM picks from (black first: the default). */
export const FOG_COLORS: { color: number; name: string }[] = [
  { color: 0x000000, name: 'Black' },
  { color: 0x3d2c1c, name: 'Parchment brown' },
  { color: 0x1c2747, name: 'Deep blue' },
  { color: 0x4f5157, name: 'Grey' },
];

/** How the ruler counts a diagonal: as one square, as one then two alternately, as the
 * straight-line distance, or as two (one across and one along). */
export type Measure = 'chebyshev' | 'alternating' | 'euclidean' | 'manhattan';

export interface GridSettings {
  /** One square is this many `unit`s. */
  scale: number;
  unit: string;
  measure: Measure;
}

/** What the players' window shows of the overland hex grid (`Edits.hexes`): nothing, its lines,
 * or its lines with every hex not yet explored washed over (a hex crawl). */
export type HexMode = 'off' | 'grid' | 'crawl';
export const HEX_MODES: HexMode[] = ['off', 'grid', 'crawl'];

/** Fog chunks are 128 x 128 squares (a battlemap chunk on the surface). */
export const FOG_N = 128;

export interface PlayState {
  tokens: Record<string, Token>;
  shapes: Record<string, Shape>;
  /**
   * Per location, the squares the players know (by chunk, `cx,cy` → 0 unknown / 255 known):
   * revealed by the DM's fog brush, and everything their characters have seen.
   */
  fog: Record<string, Record<string, Uint8Array>>;
  /** By `<location>#<door index>`. */
  doors: Record<string, DoorState>;
  /** Locations' settings, where changed from the defaults (`locDefaults`). */
  locs: Record<string, LocSettings>;
  /** Legacy: line of sight in every place, before each place had its `sight`. `normalize` folds it
   * into the places' settings and clears it; always false since. */
  los: boolean;
  grid: GridSettings;
  /** The overland hexes in the players' window. */
  hexMode: HexMode;
  /** A PC entering a hex reveals the six round it too. */
  hexRing: boolean;
  /** Every hex explored ("Reveal all"), but those in `hexSeen`, hidden again since. */
  hexAll: boolean;
  /** The hexes the players have explored (`hexKey`: "col,row", global to the grid); with
   * `hexAll`, those hidden again. Kept in step with `hexIndex` by `apply`. */
  hexSeen: string[];
  /** The players see the names of rooms in buildings and underground sites (missing: no). */
  roomNames?: boolean;
  /** The weather over the surface, the GM's: as set (by hand or random), and what is shown now
   * (random weather drawn by the GM's window, so every window shows the same). Missing: the GM's
   * own weather setting, until changed here. Kept through a reset. */
  weather?: { settings: WeatherSettings; now: Weather | null };
  /** Table extensions' data for the room, by extension id (every player sees it). */
  meta?: Record<string, unknown>;
  /** The table extensions the GM enabled. */
  exts?: ExtRef[];
  /** When the DM last changed it (ms since 1970; missing: not since this was kept). */
  changed?: number;
  /** Carried over from another world's session when the world was remade: that world's hash,
   * and `changed` as it was then (the same now: nothing played here since). */
  came?: { from: string; changed: number };
}
// (Places are named by layout-local ids in tokens', shapes' and doors' `loc`, and the keys of
// `fog`, `doors` and `locs`: a remade world moves them (`carrySession`). A new field naming a
// place must be moved there too.)

export const DEFAULT_GRID: GridSettings = { scale: 5, unit: 'ft', measure: 'chebyshev' };

export function emptyState(): PlayState {
  return { tokens: {}, shapes: {}, fog: {}, doors: {}, locs: {}, los: false, grid: { ...DEFAULT_GRID }, hexMode: 'off', hexRing: false, hexAll: false, hexSeen: [] };
}

/** Whether a session holds anything: tokens, shapes, fog, doors, settings, line of sight, or a
 * grid changed. */
export function hasSession(s: PlayState): boolean {
  const g = s.grid;
  const grid = g.scale !== DEFAULT_GRID.scale || g.unit !== DEFAULT_GRID.unit || g.measure !== DEFAULT_GRID.measure;
  return grid || s.los || !!s.exts?.length || !!s.meta || s.hexMode !== 'off' || s.hexRing || s.hexAll || s.hexSeen.length > 0 || !!s.roomNames || [s.tokens, s.shapes, s.fog, s.doors, s.locs].some((r) => Object.keys(r).length > 0);
}

/** A location's key: the surface, or a level of a building or site. */
export const locKey = (interior: string | null, level: number) => (interior ? `${interior}@${level}` : 'surface');

/** The interior id and level of a location key (null id: the surface). */
export function parseLoc(loc: string): { interior: string | null; level: number } {
  const at = loc.lastIndexOf('@');
  return at < 0 ? { interior: null, level: 0 } : { interior: loc.slice(0, at), level: Number(loc.slice(at + 1)) };
}

/** Underground sites (behind entrances, sewers, keeps' dungeons), not buildings. */
export const isUnderground = (interior: string) => /^[uwky]:/.test(interior);

/** Every place inside (buildings, underground sites) starts fogged, seen by line of sight with the
 * fog blurred, underground sites dark too; the surface in plain view, by radius vision once fogged. */
export function locDefaults(loc: string): LocSettings {
  const inside = loc !== 'surface';
  return inside ? { fog: true, dark: isUnderground(loc), look: 'blur', sight: 'los' } : { fog: false, dark: false, look: 0, sight: 'radius' };
}

/** Filled settings, by the stored entry they were made from (an entry is replaced, never changed,
 * by `apply`), and each place's defaults: read every frame, made once. Shared: never change one. */
const filled = new WeakMap<LocSettings, Required<LocSettings>>();
const defaults = new Map<string, Required<LocSettings>>();

/** A place's settings, every field filled: what was set there over its defaults. */
export function settingsOf(s: PlayState, loc: string): Readonly<Required<LocSettings>> {
  const set = s.locs[loc];
  let out = set ? filled.get(set) : defaults.get(loc);
  if (out) return out;
  const d = locDefaults(loc) as Required<LocSettings>;
  if (!set) {
    if (defaults.size > 256) defaults.clear();
    defaults.set(loc, d);
    return d;
  }
  out = { fog: !!set.fog, dark: !!set.dark, look: set.look ?? d.look, sight: SIGHTS.includes(set.sight as Sight) ? set.sight! : d.sight };
  filled.set(set, out);
  return out;
}

/** What the players see by in a place, if their characters' sight is worked out there: under fog,
 * the place's `sight` ('none': only what is revealed); without fog, line of sight in Darkness, else
 * nothing (all shows). */
export function sightOf(set: LocSettings): 'los' | 'radius' | null {
  if (set.fog) return set.sight === 'los' || set.sight === 'radius' ? set.sight : null;
  return set.dark ? 'los' : null;
}

/** A place's settings as stored before each place had its `sight`: line of sight where the old
 * global switch was on, else only what is revealed; no `look` was Black (now: the default, Blur
 * inside, which would show the layout of places kept black). Settings already current stay. */
function migrateLoc(set: LocSettings, los: boolean): LocSettings {
  if (SIGHTS.includes(set.sight as Sight) && set.look !== undefined) return set;
  return { ...set, look: set.look ?? 0, sight: SIGHTS.includes(set.sight as Sight) ? set.sight : los ? 'los' : 'none' };
}

export type Op =
  | { t: 'token'; token: Token }
  | { t: 'untoken'; id: string }
  | { t: 'shape'; shape: Shape }
  /** `id` '*': every shape in `loc`. */
  | { t: 'unshape'; id: string; loc?: string }
  /** A fog brush stroke: a disc of radius `r` round each point (x, y, x, y, ...). */
  | { t: 'fog'; loc: string; reveal: boolean; pts: number[]; r: number }
  /** Squares set in `bits` (w x h from x0, y0) revealed or hidden (rooms, what was seen). */
  | { t: 'fogbits'; loc: string; reveal: boolean; x0: number; y0: number; w: number; h: number; bits: Uint8Array }
  /** Forget everything known here. */
  | { t: 'fogreset'; loc: string }
  | { t: 'door'; key: string; state: DoorState | null }
  | { t: 'loc'; loc: string; settings: LocSettings }
  | { t: 'settings'; los: boolean }
  | { t: 'grid'; grid: GridSettings }
  /** Hexes explored or hidden again (one paint stroke, or a PC's move). */
  | { t: 'hexes'; reveal: string[]; hide: string[] }
  /** `all`: every hex explored (true) or none (false). */
  | { t: 'hexset'; mode?: HexMode; ring?: boolean; all?: boolean }
  /** Whether the players see the names of rooms (the whole session). */
  | { t: 'roomnames'; on: boolean }
  /** The weather: its settings changed, or what is shown now. */
  | { t: 'weather'; settings?: WeatherSettings; now?: Weather | null }
  /** The table extensions enabled (the whole list; the GM's). */
  | { t: 'exts'; exts: ExtRef[] }
  /** One extension's data on a token, a shape, or (neither) the room; null takes it out. */
  | { t: 'meta'; ext: string; value: unknown; token?: string; shape?: string }
  | { t: 'reset' };

/**
 * Apply an op in place. Returns the fog chunks it changed (`loc|cx,cy`), so the renderer
 * uploads only those.
 */
export function apply(s: PlayState, op: Op): string[] {
  switch (op.t) {
    case 'token':
      s.tokens[op.token.id] = op.token;
      return [];
    case 'untoken':
      delete s.tokens[op.id];
      return [];
    case 'shape':
      s.shapes[op.shape.id] = op.shape;
      return [];
    case 'unshape':
      if (op.id === '*') for (const [id, t] of Object.entries(s.shapes)) if (t.loc === op.loc) delete s.shapes[id];
      delete s.shapes[op.id];
      return [];
    case 'fog':
      return paintDiscs(s, op.loc, op.pts, op.r, op.reveal ? 255 : 0);
    case 'fogbits':
      return paintBits(s, op.loc, op.x0, op.y0, op.w, op.h, op.bits, op.reveal ? 255 : 0);
    case 'fogreset': {
      const keys = Object.keys(s.fog[op.loc] ?? {}).map((k) => `${op.loc}|${k}`);
      delete s.fog[op.loc];
      return keys;
    }
    case 'door':
      // (null: the entry is dropped, as when a hazard is hidden again.)
      if (op.state) s.doors[op.key] = op.state;
      else delete s.doors[op.key];
      return [];
    case 'loc':
      // (An older client's settings have no `sight` or `look`: made current as `normalize` does.)
      s.locs[op.loc] = migrateLoc(op.settings, false);
      return [];
    case 'settings':
      // An older client's global line of sight switch: ignored, every place has its own `sight`
      // now (kept, it would force line of sight everywhere for as long as the session lives).
      return [];
    case 'grid':
      s.grid = op.grid;
      return [];
    case 'hexes': {
      // (With every hex explored, the list holds those hidden again.)
      const [add, drop] = s.hexAll ? [op.hide, op.reveal] : [op.reveal, op.hide];
      const at = hexIndex(s);
      const list = s.hexSeen;
      for (const k of drop) {
        const i = at.get(k);
        if (i === undefined) continue;
        const last = list.pop()!;
        at.delete(k);
        if (i < list.length) {
          list[i] = last;
          at.set(last, i);
        }
      }
      for (const k of add) {
        if (typeof k !== 'string' || at.has(k)) continue;
        at.set(k, list.length);
        list.push(k);
      }
      return [];
    }
    case 'hexset':
      if (op.mode && HEX_MODES.includes(op.mode)) s.hexMode = op.mode;
      if (op.ring !== undefined) s.hexRing = !!op.ring;
      if (op.all !== undefined) {
        s.hexAll = !!op.all;
        s.hexSeen = [];
      }
      return [];
    case 'roomnames':
      if (op.on) s.roomNames = true;
      else delete s.roomNames;
      return [];
    case 'weather': {
      const was = s.weather;
      s.weather = { settings: op.settings ? cleanSettings(op.settings) : (was?.settings ?? cleanSettings(null)), now: op.now !== undefined ? cleanWeather(op.now) : (was?.now ?? null) };
      return [];
    }
    case 'exts':
      s.exts = cleanExts(op.exts);
      if (!s.exts.length) delete s.exts;
      return [];
    case 'meta': {
      if (typeof op.ext !== 'string' || !EXT_ID.test(op.ext)) return [];
      const size = jsonSize(op.value);
      if (size < 0 || size > EXT_MAX) return [];
      // (A new object each time: what watches a token or shape sees it changed.)
      if (op.token !== undefined) {
        const t = s.tokens[op.token];
        if (t) s.tokens[op.token] = { ...t, meta: withMeta(t.meta, op.ext, op.value) };
        if (t && !s.tokens[op.token].meta) delete s.tokens[op.token].meta;
      } else if (op.shape !== undefined) {
        const t = s.shapes[op.shape];
        if (t) s.shapes[op.shape] = { ...t, meta: withMeta(t.meta, op.ext, op.value) };
        if (t && !s.shapes[op.shape].meta) delete s.shapes[op.shape].meta;
      } else {
        s.meta = withMeta(s.meta, op.ext, op.value);
        if (!s.meta) delete s.meta;
      }
      return [];
    }
    case 'reset': {
      const keys = Object.entries(s.fog).flatMap(([loc, chunks]) => Object.keys(chunks).map((k) => `${loc}|${k}`));
      // (The extensions enabled stay; their data goes with the rest.)
      const exts = s.exts;
      Object.assign(s, emptyState());
      delete s.meta;
      delete s.roomNames;
      if (exts) s.exts = exts;
      return keys;
    }
  }
}

/**
 * A saved (or sent) state as this version has it. Sessions from before carried game-system
 * fields (5e sizes and conditions, spell areas, a diagonal rule): sizes become squares, player
 * characters share their vision, spell areas become shapes, the rest is dropped.
 */
export function normalize(raw: unknown): PlayState {
  const r = (raw ?? {}) as Record<string, unknown> & Partial<PlayState>;
  const s: PlayState = { ...emptyState(), fog: r.fog ?? {}, doors: r.doors ?? {}, locs: {} };
  // Places set before each had its `sight` (`migrateLoc`); the global switch goes with it.
  for (const [loc, set] of Object.entries(r.locs ?? {})) s.locs[loc] = migrateLoc(set, !!r.los);
  const old: Record<string, number> = { tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 };
  for (const t of Object.values((r.tokens ?? {}) as unknown as Record<string, Record<string, unknown>>)) {
    const kind = t.kind === 'light' ? 'light' : 'character';
    const size = typeof t.size === 'number' ? t.size : (old[String(t.size)] ?? 1);
    const token: Token = { id: String(t.id), loc: String(t.loc), x: Number(t.x), y: Number(t.y), name: String(t.name ?? ''), kind, size, color: Number(t.color ?? 0x8b2e2e) };
    if (t.image) token.image = String(t.image);
    if (t.hidden) token.hidden = true;
    if (typeof t.npc === 'string' && t.npc) token.npc = t.npc;
    if (typeof t.owner === 'string' && t.owner) token.owner = t.owner;
    if (t.pc === true) token.pc = true;
    if (t.vision || t.kind === 'pc') token.vision = true;
    if (typeof t.sight === 'number' && t.sight >= 0 && Number.isFinite(t.sight)) token.sight = Math.min(MAX_SIGHT_FT, t.sight);
    if (kind === 'character') token.role = ROLES.includes(t.role as TokenRole) ? (t.role as TokenRole) : token.vision ? 'pc' : 'npc';
    // Older sessions gave light in feet.
    if (Number(t.light) > 0) token.light = r.grid ? Number(t.light) : Number(t.light) / 5;
    const meta = cleanMeta(t.meta);
    if (meta) token.meta = meta;
    s.tokens[token.id] = token;
  }
  const kinds: Record<string, ShapeKind> = { sphere: 'circle', cube: 'rect', line: 'line', cone: 'cone', circle: 'circle', rect: 'rect' };
  const shapes = { ...((r as { templates?: Record<string, Record<string, unknown>> }).templates ?? {}), ...((r.shapes ?? {}) as unknown as Record<string, Record<string, unknown>>) };
  for (const v of Object.values(shapes)) {
    const kind = kinds[String(v.kind ?? v.shape)];
    if (!kind) continue;
    let [dx, dy] = [Number(v.dx), Number(v.dy)];
    // A spell cube's vector was its side along the diagonal: the corner opposite.
    if (v.shape === 'cube') [dx, dy] = [Math.sign(dx || 1) * Math.max(Math.abs(dx), Math.abs(dy)), Math.sign(dy || 1) * Math.max(Math.abs(dx), Math.abs(dy))];
    s.shapes[String(v.id)] = { id: String(v.id), loc: String(v.loc), kind, x: Number(v.x), y: Number(v.y), dx, dy, color: Number(v.color) };
    const meta = cleanMeta(v.meta);
    if (meta) s.shapes[String(v.id)].meta = meta;
  }
  const g = r.grid;
  if (g && g.scale > 0) s.grid = { scale: g.scale, unit: String(g.unit ?? ''), measure: g.measure ?? 'chebyshev' };
  else if ((r as { diagonal?: string }).diagonal === '5-10') s.grid.measure = 'alternating';
  if (HEX_MODES.includes(r.hexMode as HexMode)) s.hexMode = r.hexMode as HexMode;
  s.hexRing = !!r.hexRing;
  s.hexAll = !!r.hexAll;
  if (r.roomNames === true) s.roomNames = true;
  if (r.weather && typeof r.weather === 'object') s.weather = { settings: cleanSettings(r.weather.settings), now: cleanWeather(r.weather.now) };
  if (Array.isArray(r.hexSeen)) s.hexSeen = [...new Set(r.hexSeen.filter((k): k is string => typeof k === 'string'))];
  const meta = cleanMeta(r.meta);
  if (meta) s.meta = meta;
  const exts = cleanExts(r.exts);
  if (exts.length) s.exts = exts;
  if (typeof r.changed === 'number') s.changed = r.changed;
  if (r.came && typeof r.came.from === 'string') s.came = { from: r.came.from, changed: Number(r.came.changed) || 0 };
  return s;
}

/** `hexSeen`'s keys and where each is in it (made once per list, then kept in step by `apply`). */
const hexIndices = new WeakMap<string[], Map<string, number>>();
export function hexIndex(s: PlayState): Map<string, number> {
  let at = hexIndices.get(s.hexSeen);
  if (!at) {
    at = new Map(s.hexSeen.map((k, i) => [k, i]));
    hexIndices.set(s.hexSeen, at);
  }
  return at;
}

/** Whether the players have explored a hex (`hexKey`). */
export const hexExplored = (s: PlayState, key: string) => hexIndex(s).has(key) !== s.hexAll;

/** The explored hexes of the state `of` gives, as the map draws them. */
export function hexSeenOf(of: () => PlayState): HexSeen {
  return {
    get all() {
      return of().hexAll;
    },
    explored: (k) => hexExplored(of(), k),
    marks: () => hexIndex(of()).keys(),
  };
}

/** The fog chunk holding a square, made (all hidden) if `make`. */
function chunk(s: PlayState, loc: string, cx: number, cy: number, make: boolean): Uint8Array | null {
  const key = `${cx},${cy}`;
  const fog = (s.fog[loc] ??= {});
  return fog[key] ?? (make ? (fog[key] = new Uint8Array(FOG_N * FOG_N)) : null);
}

/** Whether the players know a square. */
export function revealed(s: PlayState, loc: string, i: number, j: number): boolean {
  const cx = Math.floor(i / FOG_N);
  const cy = Math.floor(j / FOG_N);
  const c = s.fog[loc]?.[`${cx},${cy}`];
  return !!c && c[(j - cy * FOG_N) * FOG_N + (i - cx * FOG_N)] > 0;
}

function set(s: PlayState, loc: string, i: number, j: number, v: number, touched: Set<string>) {
  const cx = Math.floor(i / FOG_N);
  const cy = Math.floor(j / FOG_N);
  const c = chunk(s, loc, cx, cy, v > 0);
  if (!c) return;
  const k = (j - cy * FOG_N) * FOG_N + (i - cx * FOG_N);
  if (c[k] === v) return;
  c[k] = v;
  touched.add(`${loc}|${cx},${cy}`);
}

function paintDiscs(s: PlayState, loc: string, pts: number[], r: number, v: number): string[] {
  const touched = new Set<string>();
  for (let p = 0; p + 1 < pts.length; p += 2) {
    const [x, y] = [pts[p], pts[p + 1]];
    for (let j = Math.floor(y - r); j <= Math.ceil(y + r); j++) {
      for (let i = Math.floor(x - r); i <= Math.ceil(x + r); i++) {
        if ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 <= r * r) set(s, loc, i, j, v, touched);
      }
    }
  }
  return [...touched];
}

function paintBits(s: PlayState, loc: string, x0: number, y0: number, w: number, h: number, bits: Uint8Array, v: number): string[] {
  const touched = new Set<string>();
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (bits[j * w + i]) set(s, loc, x0 + i, y0 + j, v, touched);
  return [...touched];
}

/** Whether `bits` would reveal any square still unknown. */
export function revealsNew(s: PlayState, loc: string, x0: number, y0: number, w: number, h: number, bits: Uint8Array): boolean {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (bits[j * w + i] && !revealed(s, loc, x0 + i, y0 + j)) return true;
  return false;
}

/** A short random id. */
export const newId = () => Math.random().toString(36).slice(2, 10);

/**
 * What the players' view follows (`target`: a token's id or 'party'): the location and the
 * tokens it frames, or null (gone, hidden, or no PC in view). The party: the PCs not hidden, in
 * the location holding most of them (ties: `tie`, the DM's location, else the first found).
 */
export function followed(s: PlayState, target: string, tie: string): { loc: string; ids: string[] } | null {
  if (target !== 'party') {
    const t = s.tokens[target];
    return t && !t.hidden ? { loc: t.loc, ids: [t.id] } : null;
  }
  const by = new Map<string, string[]>();
  for (const t of Object.values(s.tokens)) {
    if (t.kind !== 'character' || t.hidden || roleOf(t) !== 'pc') continue;
    const ids = by.get(t.loc);
    if (ids) ids.push(t.id);
    else by.set(t.loc, [t.id]);
  }
  let best: { loc: string; ids: string[] } | null = null;
  for (const [loc, ids] of by) {
    if (!best || ids.length > best.ids.length || (ids.length === best.ids.length && loc === tie)) best = { loc, ids };
  }
  return best;
}

/** Weather shown, from anything stored or sent (null if it isn't one). */
export function cleanWeather(raw: unknown): Weather | null {
  const r = raw as Partial<Weather> | null;
  if (!r || !KINDS.includes(r.kind as WeatherKind) || typeof r.strength !== 'number' || !Number.isFinite(r.strength)) return null;
  const wind: [number, number] = Array.isArray(r.wind) && r.wind.length === 2 && r.wind.every(Number.isFinite) ? [Number(r.wind[0]), Number(r.wind[1])] : [1, 0];
  return { kind: r.kind as WeatherKind, strength: Math.min(1, Math.max(0, r.strength)), wind };
}
