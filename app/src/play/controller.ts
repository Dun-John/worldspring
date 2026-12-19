// Play mode: one per window. In the DM's window it owns the play state (changed through ops,
// saved per world), the tools (tokens, ruler, shapes, fog brush, doors, pings), what the
// characters can see, and the link to the player window; in the player window it follows the
// DM (state, location, camera, place pins) and draws the players' view.
import { cleanSettings, weatherStore, type WeatherDriver, type WeatherSettings } from '../render/weather/store.svelte';
import type { Weather } from '../render/weather/model';
import { layoutOfId } from '../editor/reanchor';
import { linkSites, type Feature, type Interior, type LinkEdit, type Overlay, type WorldFile } from '../gen/protocol';
import type { InteriorLayer } from '../render/InteriorLayer';
import type { MapView, PointerTool } from '../render/MapView';
import { hexAt, hexFrame, hexKey, hexRing, parseHexKey, type HexFrame, type HexSeen } from '../render/hex';
import { drawnDoorsOf } from '../render/roomShapes';
import { SECTION_N, Sewers } from '../render/Sewers';
import { lavaShorePoints } from '../render/underField';
import { makeDmLink, makeLink, PlayChannel, SocketLink, type LinkSet, type LinkStatus, type From, type PlayLink, type CameraMsg, type Msg, type Role, type Ruler, type Scene, type StoredMsg, type Vision } from './channel';
import { PIN, PlayLayer } from './PlayLayer';
import { settle, type Carried, type Carry } from './carry';
import { forgetRehosted } from './rehosted';
import { getAsset, keepAsset, MAX_PICTURE_BYTES, serverPut, setHostedRoom, setPictureSource } from '../world/assets';
import { getImage, hasImage, loadSession, localImage, putImage, saveSession } from './session';
import { apply, FOG_N, emptyState, fallCaveFound, fallCaveKey, hazardKey, hexSeenOf, isHazardKey, type HexMode, followed, hasSession, isUnderground, locKey, newId, normalize, parseLoc, revealed, revealsNew, settingsOf, sightOf, sightSquares, type DoorState, type GridSettings, type LocSettings, type Op, type PlayState, type ExtRef, type Shape, type ShapeKind, roleOf, type Token, type TokenKind, type TokenRole } from './state';
import { BLOCKS, bitAt, computeVision, dmOnlyHazard, lavaLights, showNiches, gridDistance, interiorGrid, measure, OPAQUE, rulerLabel, rulerTerrain, SOLID, UNKNOWN, type Eye, type TacticalGrid } from './vision';
import { floorOf } from '../gen/floor';

export type Tool = 'select' | 'token' | 'measure' | 'shape' | 'fog' | 'hex';

/** A location's grid on the map: squares to world ft and back. */
export interface Place {
  loc: string;
  toWorld(gx: number, gy: number): [number, number];
  toGrid(wx: number, wy: number): [number, number];
  /** The grid's x axis on screen (radians). */
  rotation: number;
  /** The building or site and level (null on the surface); `layer` when it is the one open. */
  it: Interior | null;
  level: number;
  layer: InteriorLayer | null;
  /** A city's sewers: one place in world squares across its sections. */
  sewers?: Sewers;
}

/** A thing the players don't see (or saw only since the Vision menu opened), for its Hidden
 * items: a token (`id` its id), a secret door of this level (`id` its index), a secret cave
 * (`id` its site) or a hidden hazard (`id` its `hazardKey`, `at` its middle in squares). `found`:
 * the players see it. */
export interface HiddenItem {
  kind: 'token' | 'cave' | 'door' | 'hazard';
  id: string;
  name: string;
  found: boolean;
  at?: [number, number];
}

/** The section of a building, site or the sewers under a square: its plan and level, where
 * its grid starts in the place's, and the location its doors' states are kept under. */
interface Section {
  it: Interior;
  level: number;
  ox: number;
  oy: number;
  doorLoc: string;
}

const SURFACE: Place = {
  loc: 'surface',
  toWorld: (gx, gy) => [gx * 5, gy * 5],
  toGrid: (wx, wy) => [wx / 5, wy / 5],
  rotation: 0,
  it: null,
  level: 0,
  layer: null,
};

/** A level of a building or site as a place (its grid laid on the world). */
function interiorPlace(it: Interior, level: number, layer: InteriorLayer | null): Place {
  const [ox, oy] = it.origin;
  const [ax, ay] = it.axis;
  const [bx, by] = it.across;
  return {
    loc: locKey(it.id, level),
    toWorld: (gx, gy) => [ox + (ax * gx + bx * gy) * 5, oy + (ay * gx + by * gy) * 5],
    toGrid: (wx, wy) => [((wx - ox) * ax + (wy - oy) * ay) / 5, ((wx - ox) * bx + (wy - oy) * by) / 5],
    rotation: Math.atan2(ay, ax),
    it,
    level,
    layer,
  };
}

/** The floor square nearest a grid point on a level (its centre), or null if none. */
function nearestFloor(it: Interior, level: number, gx: number, gy: number): [number, number] | null {
  const cells = it.levels[level]?.cells;
  if (!cells) return null;
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let k = 0; k < cells.length; k++) {
    if (cells[k] < 0) continue;
    const [i, j] = [k % it.nx, Math.floor(k / it.nx)];
    const d = (i + 0.5 - gx) ** 2 + (j + 0.5 - gy) ** 2;
    if (d < bestD) [best, bestD] = [[i + 0.5, j + 0.5], d];
  }
  return best;
}

/** Whether a grid point is on a level's floor. */
function onFloor(it: Interior, level: number, gx: number, gy: number): boolean {
  const [i, j] = [Math.floor(gx), Math.floor(gy)];
  return i >= 0 && j >= 0 && i < it.nx && j < it.ny && (it.levels[level]?.cells[j * it.nx + i] ?? -1) >= 0;
}

/** Feature kinds that are places of interest (their labels are pins like businesses'). */
const POI_KINDS = new Set(['waystation', 'ruin', 'tower', 'cave', 'mine', 'lava_tube', 'camp', 'entrance', 'building', 'place', 'hag_hut', 'druid_grove', 'hideout', 'mausoleum', 'monastery', 'hermitage']);

/** DM: each token's place and owner as the room had them (see `roomMerge`). */
type RoomBase = Map<string, { x: number; y: number; loc: string; owner: string }>;

/** Labels naming an area or a line (a region, a range, water, a river): hidden from players crawling
 * where any part of them reaches into a hex not explored. */
const AREA_KINDS = new Set(['continent', 'ocean', 'sea', 'range', 'bay', 'lake', 'island', 'salt_flat', 'plains', 'desert', 'forest', 'jungle', 'glacier', 'swamp', 'taiga', 'river']);

/** The eyes the players see by: characters with vision, each as far as its own sight. */
const eyesOf = (toks: Token[]): Eye[] => toks.filter((t) => t.kind === 'character' && t.vision).map((t) => ({ x: t.x, y: t.y, above: 5, range: sightSquares(t), size: t.size }));
/** Tokens a vision is worked out from: characters with sight, and lights. */
const seesOrLights = (t: Token) => (t.kind === 'character' && t.vision) || (t.light ?? 0) > 0;

/** Pings: the DM's orange, the players' blue. */
const PING_DM = 0xf97316;
const PING_PLAYER = 0x38bdf8;
/** A hex paint stroke is sent once it holds this many hexes (and goes on as another). */
const HEX_STROKE_MAX = 4000;

/** A role's colour, a new token's (changed in its menu afterwards). */
export const ROLE_COLORS = { pc: 0x2f5d8a, npc: 0x3f7a3a, creature: 0x8b2e2e, object: 0x7a5a2a } as const;
/** A role's name, a new token's (numbered after the others so named). */
export const ROLE_NAMES = { pc: 'PC', npc: 'NPC', creature: 'Creature', object: 'Object' } as const;
/** A new light's colour. */
export const LIGHT_COLOR = 0xc2a14a;
export const TOKEN_COLORS = [0x8b2e2e, 0x2f5d8a, 0x3f7a3a, 0x7a5a2a, 0x6b3f7a, 0x2a6b6b, 0xc2a14a, 0x4a4a4a, 0xd8d1c2];
export const SHAPE_COLORS = [0xf97316, 0x3b82f6, 0x22c55e, 0xa855f7, 0xeab308];

/** A token drawn in the view: in the location in view, outside a building one is inside
 * (`outside`, draggable in), or inside a building while the view is outside (`inside`, the
 * DM's faint marker, draggable out), or a PC inside a building or underground as a pin at its
 * way in on the surface (`entrance`, at `at` world ft, or where it stands in the sewers; not
 * dragged). */
export interface ShownToken {
  t: Token;
  place: Place;
  where: 'here' | 'outside' | 'inside' | 'entrance';
  at?: [number, number];
}

/** What a table extension's host hears of play in this window (`PlayController.extListeners`). */
export type ExtEvent =
  /** An op applied here (the window's own, the GM's, or a player's the room let through). */
  | { t: 'op'; op: Op }
  /** The whole state replaced (a snapshot, another world, the room's play). */
  | { t: 'state' }
  /** An extension's message from another window. */
  | { t: 'msg'; ext: string; data: unknown; from: { role: Role; player?: string; name?: string } };

export class PlayController implements PointerTool {
  /** A second finger turns a press into a pinch (the map cancels it). */
  readonly pinchCancels = true;
  private _state: PlayState = emptyState();
  get state(): PlayState {
    return this._state;
  }
  set state(s: PlayState) {
    this._state = s;
    this.extEmit({ t: 'state' });
  }
  /** Table extensions' hosts open in this window. */
  readonly extListeners = new Set<(e: ExtEvent) => void>();
  private extEmit(e: ExtEvent) {
    for (const f of this.extListeners) {
      try {
        f(e);
      } catch (err) {
        console.error('extension host', err);
      }
    }
  }
  /** Play mode on (the DM's choice; the player window follows it). */
  on = false;
  tool: Tool = 'select';
  /** The DM's selected tokens: dragged together, and brought along to wherever the DM goes
   * next (into a building or underground, up or down a floor, out to the street). */
  readonly selection = new Set<string>();
  /** The tokens being dragged by the DM (drawn where the pointer puts them). */
  readonly dragging = new Set<string>();
  /** A selection box being dragged out (world ft: x0, y0, x1, y1). */
  box: [number, number, number, number] | null = null;
  ruler: Ruler | null = null;
  /** The GM's ruler is a player's, received. */
  private peerRuler = false;
  draftShape: Shape | null = null;
  pings: { loc: string; x: number; y: number; t: number; color: number }[] = [];
  /** The fog brush under the pointer. */
  brush: { x: number; y: number; r: number; reveal: boolean } | null = null;
  /** What the characters see now (the DM works it out, without hidden tokens' light and sight, and sends it). */
  vision: Vision | null = null;
  /** New tokens: their kind and role (a light keeps the role last chosen); name and colour follow the role. */
  draft: { kind: TokenKind; role: TokenRole } = { kind: 'character', role: 'pc' };
  /** The last pointer position over the map (world ft), null off it. */
  pointer: [number, number] | null = null;
  /** Copied tokens (Ctrl+C): kept in memory, pasted with Ctrl+V. */
  private clip: Token[] = [];
  shapeKind: ShapeKind = 'circle';
  shapeColor = SHAPE_COLORS[0];
  fogReveal = true;
  /** Fog brush radius (squares). */
  fogRadius = 3;
  /** The fog tool reveals or hides whole rooms (inside). */
  fogRooms = false;
  /** The hex tool reveals hexes (else hides them). */
  hexReveal = true;
  /** The hexes painted by the stroke under way (shown at once, sent as one op once it ends). */
  private hexStroke: { reveal: boolean; keys: Set<string> } | null = null;
  /** The explored hexes as the play state has them, and as the view draws them (with a stroke under way). */
  private readonly hexSeen: HexSeen = hexSeenOf(() => this.state);
  private hexShown: HexSeen = this.hexSeen;
  /** Players' window: whether a feature's label reaches into a hex not explored (by feature id;
   * asked again once the hexes change). */
  private readonly hexHides = new Map<string, boolean>();
  /** The player window's camera follows the DM's, and can't be moved there. */
  follow = false;
  lock = false;
  /** The players' view follows a token (its id) or the party ('party') on its own (DM: the
   * mode; players' window: what it follows). */
  followTarget: string | null = null;
  /** Players' window: the tokens its view is on (drawn with a ring). */
  readonly followedIds = new Set<string>();
  /** Players' window: the next tap or click on the map is a ping (the bar's Ping button; the map still pans and pinches meanwhile). */
  pingArmed = false;
  /** Players' window: the next press on the map draws a ruler (kept until switched off). */
  measureArmed = false;
  /** Players' window: which of the seat's tokens Find goes to next. */
  private findNext = 0;
  /** Players' window: what the bar depends on as it was last frame (place, seat, the DM's hold), to call `onChange` when it changes. */
  private readonly barSig: [string, string | null, string, string | null] = ['', null, '', null];
  /** A player window is open. */
  /** DM: the players' windows heard from (peer id → when last), so one leaving leaves the others. */
  private readonly peers = new Map<string, number>();
  /** DM, over a room: the seats heard from (seat id → its name and the peers of its windows). */
  private readonly seats = new Map<string, { name: string; peers: Set<string> }>();
  /** DM: the seats with a window open now (over a room). */
  seatsOnline(): { id: string; name: string }[] {
    return [...this.seats].filter(([, s]) => s.peers.size > 0).map(([id, s]) => ({ id, name: s.name }));
  }
  /** DM, over a room: every seat heard from this session (connected or not), by name. */
  seatList(): { id: string; name: string; online: boolean }[] {
    return [...this.seats].map(([id, s]) => ({ id, name: s.name, online: s.peers.size > 0 }));
  }
  /** DM: whether `id` is a seat heard from this session or one that owns a token (an owner an extension may set). */
  knownSeat(id: string): boolean {
    return this.seats.has(id) || Object.values(this.state.tokens).some((t) => t.owner === id);
  }
  /** Whether a room's socket is open (the DM can give a token to a seat). */
  get inRoom(): boolean {
    return this.channel.remote;
  }
  private readonly links: LinkSet | null = null;
  private roomLink: SocketLink | null = null;
  /** DM: the room this window hosts (opened from the panel or by the address). */
  hosting: string | null = null;
  /** The world's hash (empty before one is loaded). */
  get worldKey() {
    return this.worldHash;
  }
  get worldSeed() {
    return this.world?.seed ?? null;
  }
  /** The world loaded (without its notes), and its play state as it is now. */
  get worldFile(): WorldFile | null {
    return this.world;
  }
  get table(): PlayState {
    return this.state;
  }
  /** DM: play over this room (the signed-in GM: the server knows the cookie). */
  host(room: string) {
    if (!this.links) return;
    this.leaveRoom();
    this.hosting = room;
    setHostedRoom(room);
    void this.shareImages();
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    this.roomLink = new SocketLink('dm', `${proto}://${location.host}/r/${room}`, true);
    this.links.add(this.roomLink);
    this.onChange();
  }
  /** DM, hosting a room: the token pictures go to the server (those from before pictures were
   * content-addressed are re-made under `img-a-<hash>` first), so players get them from there. */
  private async shareImages() {
    for (const t of Object.values(this.state.tokens)) {
      const id = t.image;
      if (!id) continue;
      const blob = await getImage(id).catch(() => null);
      if (!blob) continue;
      if (id.startsWith('img-a-')) {
        void serverPut(id.slice(6), blob);
        continue;
      }
      const made = await putImage(blob).catch(() => id);
      if (made === id) continue;
      this.layer.imageChanged(made);
      this.updateToken(t.id, { image: made });
    }
  }
  /** DM: stop playing over the room (its players are left to the server's). */
  leaveRoom() {
    if (this.links && this.roomLink) this.links.remove(this.roomLink);
    this.roomLink = null;
    this.roomBase = null;
    this.linkStatus = this.channel.status;
    this.hosting = null;
    setHostedRoom(null);
    this.seats.clear();
    for (const k of [...this.peers.keys()]) if (k !== 'local') this.peers.delete(k);
    this.onChange();
  }
  /** DM: whether any players' window is open. */
  get players() {
    return this.peers.size > 0;
  }
  /** Player window: the DM shows business and place pins (the players see those in sight). */
  dmPlaces = false;
  /** Something the panel shows changed. */
  onChange: () => void = () => {};
  /** The room's link (open with none): players are told while it is down, the GM in a notice. */
  linkStatus: LinkStatus = 'open';
  /** DM: the play state changed (kept, a moment later, in this browser; the account keeps a copy). */
  onTable: () => void = () => {};
  /** DM: another world's play state was loaded. */
  onTableWorld: () => void = () => {};
  /** A tool did its work on the map (its how-to line is shown no more). */
  onToolUsed: (t: Tool) => void = () => {};
  /** Something went wrong that the DM should hear about (a picture refused). */
  onError: (text: string) => void = () => {};
  /** The DM right-pressed a token: its menu for these tokens at a screen point (null: closed,
   * the map moved). */
  onTokenMenu: (m: { ids: string[]; x: number; y: number; box: [number, number, number, number] } | null) => void = () => {};
  /** The picture picker for these tokens (the menu's and the editor's Picture…). */
  onPickPicture: (ids: string[]) => void = () => {};
  /** Where the camera was when the token menu opened (it closes once the map moves). */
  private menuCam: [number, number, number] | null = null;
  /** When the token menu last closed (performance.now ms). */
  private menuShut = -Infinity;
  /** DM: where the "⋯" button for the selected tokens goes (their box on screen; null: none,
   * while nothing is selected, a press or drag is under way, the menu is open or the map moves). */
  onTokenAnchor: (box: [number, number, number, number] | null) => void = () => {};
  /** The anchor last sent (whole px) and the camera of the frame before (cx, cy, zoom, turn). */
  private anchorSent: [number, number, number, number] | null = null;
  private anchorCam: [number, number, number, number] = [0, 0, 0, 0];
  /** When the camera last moved (ms: the button waits until it has settled). */
  private anchorMoved = 0;
  /** What the anchor was last worked out from: the tokens' draw key and the canvas's box (NaN: work it out again). */
  private anchorKey = NaN;
  private anchorRect: DOMRect | null = null;
  /** Touch or pen held on a token: its menu opens after a moment unless the press moves (the
   * press it belongs to, where it began in window coordinates, the camera then, and where the
   * dragged tokens stood). */
  private hold: { timer: ReturnType<typeof setTimeout>; press: object; id: string; x: number; y: number; cam: [number, number, number]; at: { id: string; x: number; y: number }[] } | null = null;
  /** Touch or pen held still on a door, a secret site's mouth or a shape (select tool): what the right
   * button does there (`rightClick`). Ends with `endHold`. */
  private ctxHold: { timer: ReturnType<typeof setTimeout>; stop: () => void; x: number; y: number } | null = null;
  /** Player window: show this world (resolves once it is loaded). */
  onWorld: (w: WorldFile) => Promise<void> = async () => {};
  /** Player window: the world's edits changed. */
  onEdits: (w: WorldFile) => void = () => {};

  readonly layer: PlayLayer;
  private readonly channel: PlayLink;
  private world: WorldFile | null = null;
  private worldHash = '';
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private placeCache: { key: string; place: Place } | null = null;
  /** Buildings and sites tokens stand in (null: none by that id), and their places. */
  private visionFailed = false;
  private readonly interiors = new Map<string, Interior | null>();
  private readonly places = new Map<string, Place>();
  /** Where buildings and sites are entered from the surface (`entranceOf`). */
  private readonly entrances = new Map<string, [number, number] | null>();
  /** Sites designed by hand, as last seen (JSON by id). */
  private designsSeen: Record<string, { ref: unknown; json: string }> = {};
  private lastLoc = '';
  /** The place of the frame before (left when the location changes). */
  private prevPlace: Place | null = null;
  /** Ways out to the street from the sewers round the view (world ft), kept while there. */
  private sewerExits: [number, number][] = [];
  private sewerExitsAt = 0;
  private visionDirty = true;
  private visionAt = 0;
  private visionChunks = -1;
  /** What `vision` was worked out from (`visionSig`). */
  private visionSig = '';
  private camKey = '';
  private camAt = 0;
  private camTarget: CameraMsg | null = null;
  private sceneSeq = 0;
  private sentPlaces: boolean | null = null;
  /** Players' window: the last vision of each location (the view may show another than the DM's). */
  private readonly visions = new Map<string, Vision>();
  /** Players' window: the DM's scene, kept while following (it goes back there after). */
  private dmScene: Scene | null = null;
  /** Players' window, following: where the view goes (world ft; `zoom` null keeps the players'
   * zoom), once in `loc`. */
  private aim: { loc: string; ids: string[]; cx: number; cy: number; zoom: number | null; fit: boolean; first: boolean; ready: boolean } | null = null;
  private going: string | null = null;
  private aimTried = 0;
  /** DM: the vision of other locations than the one in view (the followed one, those characters
   * with sight stand in), each with what it was computed from. */
  private readonly otherVisions = new Map<string, { sig: string; vision: Vision }>();
  private followVisionAt = 0;
  private followDirty = true;
  private followSurface = false;
  /** The battlemap's `made` and layer at the last look, and the newest chunk where the surface's
   * characters see at the last surface vision (sight is looked at again when a newer one comes). */
  private followMade = 0;
  private followBattle: unknown = null;
  private followNewest = 0;
  /** Sewer sections' grids (by section id), kept until one of their doors changes. */
  private readonly sewerGrids = new Map<string, { it: Interior; grid: TacticalGrid; doors: number }>();
  /** Changes to doors, by the location they are in. */
  private readonly doorChanges = new Map<string, number>();
  /** DM, crawling: where each PC on the surface was when the hexes were last explored (world ft). */
  private readonly trail = new Map<string, [number, number]>();
  private readonly concealFn = (f: Feature, path: [number, number][] | undefined, area: boolean) => this.conceal(f, path, area);
  private press: {
    kind: 'door' | 'token' | 'place' | 'measure' | 'shape' | 'fog' | 'hex' | 'ping' | 'box' | 'none';
    x: number;
    y: number;
    /** (`bridge`: a castle's drawbridge on the surface, by its door key.) */
    door?: { k: number; loc: string; lock: number; secret: boolean; bridge?: string };
    /** Dragged tokens and their offsets from the pointer (world ft). */
    group?: { id: string; dx: number; dy: number; from?: [number, number] }[];
    /** World point pressed (a selection box's corner). */
    wx?: number;
    wy?: number;
    pts?: number[];
    /** Dragged from a pin (zoomed out): lands on the ground, never inside a building. */
    pin?: boolean;
    /** Pressed on a pin: it stays put until dragged past a click's wobble from (`cx`, `cy`, window
     * px), then folds (`on`: its disc on its spot, under the pointer). */
    fold?: { cx: number; cy: number; on: boolean };
    /** Pressed on a token already selected (DM): let go without dragging, its menu opens there.
     * (`cx`, `cy`: the press in window px; `moved`: it went further than a click's wobble.) */
    again?: { id: string; cx: number; cy: number; moved: boolean };
  } | null = null;
  /** The pins being dragged are folded (their discs drawn on their spots). */
  get pinFolded(): boolean {
    return !!this.press?.fold?.on;
  }
  private rulerTimer: ReturnType<typeof setTimeout> | null = null;
  private lastDragSend = 0;
  private lastRulerSend = 0;

  constructor(
    readonly view: MapView,
    readonly role: Role,
  ) {
    this.layer = new PlayLayer(view, this);
    this.channel = role === 'dm' ? (this.links = makeDmLink()) : makeLink(role);
    this.channel.onMessage = (m, from) => this.arrived(m, from);
    this.linkStatus = this.channel.status;
    this.channel.onStatus = (s, unacked) => this.linkChanged(s, unacked);
    view.onFrame = (now) => this.frame(now);
    if (role === 'player') view.canChangeLevel = () => !this.held;
    view.interiorStyle.roomNames = () => !!this.state.roomNames;
    // (A player's window shows the weather the GM's sends; the GM's is set by the app.)
    if (role !== 'dm') view.weatherAt = () => this.state.weather?.now ?? null;
    if (role === 'dm') {
      // (A players' window left open while this one reloaded makes itself known.)
      this.channel.send({ t: 'dm' });
      // (A socket opening again: the players there say hello again. A player gone quiet is dropped.)
      // (A room's server keeps the play for players who join while this window is away: it gets it all
      // afresh, to it alone.) Only sockets call these: a room may be opened from the panel later.
      this.channel.onStored = (m) => this.roomStored(m);
      this.channel.onOpen = () => {
        // (What the room had when the link went is no use after `stored`, which comes first if at all.)
        this.roomBase = null;
        this.channel.send({ t: 'dm' });
        this.snapshot(true);
      };
      setInterval(() => this.dropQuiet(), 10_000);
    } else {
      this.channel.onOpen = () => {
        // (A new socket: its hello is never the same one as an earlier socket's.)
        this.lastHello = -1e9;
        this.connect();
      };
      if (this.channel.remote) {
        this.pictureAsker();
      }
      view.tool = this;
      // (From the first frame of every label set: a secret site's name never shows.)
      view.labelConceal = this.concealFn;
      if (view.labels) view.labels.conceal = this.concealFn;
      window.addEventListener('beforeunload', () => this.channel.send({ t: 'bye' }));
    }
  }

  // ---------------------------------------------------------------------------------------
  // Where play is.

  /** The location in view: the building or site level open, else the surface. */
  get place(): Place | null {
    const v = this.view;
    if (!v.geom) return null;
    const layer = v.interior;
    if (!layer) return SURFACE;
    // The sewer level of a city: the whole network is one place (world squares, like the surface).
    const sewers = v.sewers;
    if (sewers && layer.currentLevel === layer.interior.entry_level) {
      const key = `w:${sewers.layout}`;
      if (this.placeCache?.key === key && this.placeCache.place.sewers === sewers) return this.placeCache.place;
      const place: Place = { ...SURFACE, loc: key, it: null, level: layer.currentLevel, layer: null, sewers };
      this.placeCache = { key, place };
      return place;
    }
    const key = locKey(layer.interior.id, layer.currentLevel);
    if (this.placeCache?.key === key && this.placeCache.place.layer === layer) return this.placeCache.place;
    const place = interiorPlace(layer.interior, layer.currentLevel, layer);
    this.placeCache = { key, place };
    this.interiors.set(layer.interior.id, layer.interior);
    return place;
  }

  /** Any location's place: the one in view, the surface, or a building known here (asked
   * for, and null meanwhile). */
  placeOf(loc: string): Place | null {
    const here = this.place;
    if (here?.loc === loc) return here;
    if (loc === 'surface') return SURFACE;
    const cached = this.places.get(loc);
    if (cached) return cached;
    const { interior, level } = parseLoc(loc);
    if (!interior) return null;
    const it = this.interiors.get(interior);
    if (it === undefined) {
      void this.fetchInterior(interior);
      return null;
    }
    if (!it) return null;
    const place = interiorPlace(it, level, null);
    this.places.set(loc, place);
    return place;
  }

  /** Where a building or site is entered from the surface (world ft): outside a building's
   * front door (else another door to the street, its way up, its middle); a site behind an
   * entrance at the entrance; a keep's deep dungeons at the keep's door. Null while not known
   * (asked for once). */
  private entranceOf(id: string): [number, number] | null {
    const known = this.entrances.get(id);
    if (known !== undefined) return known;
    if (id.startsWith('k:')) return this.entranceOf(`b:${id.slice(2)}`);
    if (isUnderground(id)) {
      this.entrances.set(id, null);
      void this.view.gen.place(id).then((p) => {
        if (p) this.entrances.set(id, [p.x, p.y]);
      });
      return null;
    }
    const it = this.interiors.get(id);
    if (it === undefined) void this.fetchInterior(id);
    if (!it) return null;
    const level = it.entry_level;
    const lv = it.levels[level];
    const ground = interiorPlace(it, level, null);
    const door = lv.doors.find((d) => d.kind === 'front') ?? lv.doors.find((d) => d.kind === 'back' || (d.kind === 'arch' && d.rooms.includes(-1)));
    const exit = lv.furniture.find((f) => f.kind === 'exit');
    const at = door ? ground.toWorld(...this.outsideOf(it, level, door)) : exit ? ground.toWorld(exit.x + 0.5, exit.y + 0.5) : ground.toWorld(it.nx / 2, it.ny / 2);
    this.entrances.set(id, at);
    return at;
  }

  private async fetchInterior(id: string): Promise<Interior | null> {
    if (this.interiors.has(id)) return this.interiors.get(id) ?? null;
    this.interiors.set(id, null);
    const it = await this.view.gen.interior(id);
    this.interiors.set(id, it);
    // (Sight in other places waits for it.)
    this.followDirty = true;
    return it;
  }

  /** The location's name, for the panel. */
  get placeName(): string {
    const it = this.view.interior;
    if (!it) return 'The surface';
    const lv = it.interior.levels[it.currentLevel];
    return `${it.interior.name ?? it.interior.function} · ${lv?.name ?? ''}`;
  }

  /** The one token selected (its editor shows), if exactly one is. */
  get selected(): string | null {
    return this.selection.size === 1 ? [...this.selection][0] : null;
  }

  /** Select just this token (none: nothing). */
  select(id: string | null) {
    this.selection.clear();
    if (id) this.selection.add(id);
    this.onChange();
  }

  /** Select the PCs (not hidden) on the place shown: the stairs carry them along together. */
  selectParty() {
    const loc = this.place?.loc;
    this.selection.clear();
    for (const t of Object.values(this.state.tokens)) if (t.loc === loc && t.kind === 'character' && !t.hidden && roleOf(t) === 'pc') this.selection.add(t.id);
    this.onChange();
  }

  get scene(): Scene {
    const it = this.view.interior;
    return { interior: it?.interior.id ?? null, level: it?.currentLevel ?? 0, loc: this.place?.loc };
  }

  door(loc: string, index: number): DoorState {
    return this.state.doors[`${loc}#${index}`] ?? {};
  }

  /** Whether the players know of the hidden hazard `id` of `loc` (`hazardKey`). */
  hazardFound(loc: string, id: number | string): boolean {
    return !!this.state.doors[hazardKey(loc, id)]?.found;
  }

  /** The surface's drawbridges drawn and their squares' flags as the door states have them (after
   * the states change wholesale), and the surface's vision made again. */
  private bridgesChanged() {
    this.doorChanges.set('surface', (this.doorChanges.get('surface') ?? 0) + 1);
    this.view.battle?.refreshBridges();
    this.view.battle?.refreshHazards();
  }

  /**
   * Lava's glow as lights (Roadmap 7, 199), where darkness applies: on the surface, those near the eyes (cached per
   * chunk in the battlemap layer; the players' window gets the vision this makes, as the DM's); underground, the
   * level's painted lava (`lavaShorePoints`, kept per level).
   */
  private lavaOf(place: Place, eyes: Eye[], dark: boolean): Eye[] {
    if (!dark || !eyes.length || place.sewers) return [];
    if (place.it) return lavaLights(lavaShorePoints(place.it, place.level), eyes);
    if (place.loc !== 'surface') return [];
    const b = this.view.battle;
    if (!b) return [];
    let [i0, j0, i1, j1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const e of eyes) {
      const r = e.range + 16;
      [i0, j0, i1, j1] = [Math.min(i0, e.x - r), Math.min(j0, e.y - r), Math.max(i1, e.x + r), Math.max(j1, e.y + r)];
    }
    if (!Number.isFinite(i0 + j0 + i1 + j1)) return [];
    return lavaLights(b.lavaShore(i0, j0, i1, j1), eyes);
  }

  /** The tactical grid of the location in view. */
  gridOf(place: Place | null): TacticalGrid | null {
    if (!place) return null;
    if (place.sewers) return this.sewerGrid(place.sewers);
    if (!place.it) return this.view.battle?.grid() ?? null;
    return interiorGrid(place.it, place.level, (k) => !this.door(place.loc, k).open, (n) => this.hazardFound(place.loc, n));
  }

  /**
   * A city's sewers as one grid of world squares: each section's sewer level from its own plan
   * (sections not loaded stop sight), without the walls the plans draw along sections' shared
   * edges where the tunnel runs on across.
   */
  private sewerGrid(sewers: Sewers): TacticalGrid {
    const N = SECTION_N;
    // The section of the square asked last (most questions are about the same one).
    let [lx, ly] = [NaN, NaN];
    let last: TacticalGrid | null | undefined;
    const section = (i: number, j: number): TacticalGrid | null | undefined => {
      const [sx, sy] = [Math.floor(i / N), Math.floor(j / N)];
      if (sx !== lx || sy !== ly) [lx, ly, last] = [sx, sy, this.sectionGrid(sewers, sx, sy)];
      return last;
    };
    const flags = (i: number, j: number) => {
      const g = section(i, j);
      return g === undefined ? UNKNOWN : g === null ? SOLID | OPAQUE | BLOCKS : g.flags(i - lx * N, j - ly * N);
    };
    const floor = (i: number, j: number) => !(flags(i, j) & (SOLID | UNKNOWN));
    return {
      flags,
      elev: () => NaN,
      wallW: (i, j) => {
        if (((i % N) + N) % N === 0) return !(floor(i - 1, j) && floor(i, j));
        const g = section(i, j);
        return !!g && g.wallW(i - lx * N, j - ly * N);
      },
      wallN: (i, j) => {
        if (((j % N) + N) % N === 0) return !(floor(i, j - 1) && floor(i, j));
        const g = section(i, j);
        return !!g && g.wallN(i - lx * N, j - ly * N);
      },
      bounds: null,
      // Whole runs of a row from each section.
      fill: (x0, y0, w, h, out, elev) => {
        elev.fill(NaN);
        const row = new Uint8Array(N);
        const dummy = new Float32Array(N);
        for (let j = 0; j < h; j++) {
          const gj = y0 + j;
          for (let i = 0; i < w; ) {
            const gi = x0 + i;
            const sx = Math.floor(gi / N);
            const run = Math.min(w - i, N - (gi - sx * N));
            const g = this.sectionGrid(sewers, sx, Math.floor(gj / N));
            const o = j * w + i;
            if (g === undefined) out.fill(UNKNOWN, o, o + run);
            else if (g === null) out.fill(SOLID | OPAQUE | BLOCKS, o, o + run);
            else {
              g.fill!(gi - sx * N, gj - Math.floor(gj / N) * N, run, 1, row, dummy);
              out.set(row.subarray(0, run), o);
            }
            i += run;
          }
        }
      },
    };
  }

  /** A sewer section's grid (kept while its plan and the doors stay the same); null where no
   * sewers run, undefined while not loaded. */
  private sectionGrid(sewers: Sewers, sx: number, sy: number): TacticalGrid | null | undefined {
    const it = sewers.interiorAt(sx, sy);
    if (!it) return it;
    const loc = locKey(it.id, it.entry_level);
    const doors = this.doorChanges.get(loc) ?? 0;
    const have = this.sewerGrids.get(it.id);
    if (have && have.it === it && have.doors === doors) return have.grid;
    const grid = interiorGrid(it, it.entry_level, (k) => !this.door(loc, k).open, (n) => this.hazardFound(loc, n));
    this.sewerGrids.set(it.id, { it, grid, doors });
    if (this.sewerGrids.size > 128) this.sewerGrids.delete(this.sewerGrids.keys().next().value!);
    return grid;
  }

  /** The building, site or sewer section under a square of a place. */
  private sectionAt(place: Place, gx: number, gy: number): Section | null {
    if (place.sewers) {
      const layer = place.sewers.layerAt(...place.toWorld(gx, gy));
      if (!layer) return null;
      const it = layer.interior;
      return { it, level: it.entry_level, ox: Math.round(it.origin[0] / 5), oy: Math.round(it.origin[1] / 5), doorLoc: locKey(it.id, it.entry_level) };
    }
    return place.it ? { it: place.it, level: place.level, ox: 0, oy: 0, doorLoc: place.loc } : null;
  }

  measureRuler(r: Ruler) {
    return measure(r.a, r.b, this.state.grid);
  }

  /** What the ruler reads: the distance, and (where the ground is known at both ends and it
   * rises or falls a square or more) a short line for that. */
  rulerText(r: Ruler): string {
    const g = this.state.grid;
    const place = this.place;
    const here = place?.loc === r.loc ? place : null;
    // Zoomed out: straight-line distance, heights from the map's terrain at the two points.
    const height = (p: [number, number]) => (!here ? null : r.free ? (here.it || here.sewers ? null : this.view.tiles?.heightAt(...here.toWorld(p[0], p[1])) ?? null) : this.elevationAt(here, p[0], p[1]));
    const [za, zb] = [height(r.a), height(r.b)];
    const [dx, dy] = [r.b[0] - r.a[0], r.b[1] - r.a[1]];
    const dist = r.free ? Math.hypot(dx, dy) : gridDistance(dx, dy, g.measure);
    const label = rulerLabel(dist, za === null || zb === null ? null : zb - za, g);
    const crossed = here && !r.free ? this.rulerCrossed(here, r) : '';
    return crossed ? `${label}\n${crossed}` : label;
  }

  /** The climbs and difficult squares along a ruler inside a site (`rulerTerrain`), kept while the ruler stays. */
  private crossedMemo = { key: '', text: '' };
  private rulerCrossed(here: Place, r: Ruler): string {
    if (!here.sewers && !(here.it && isUnderground(here.it.id))) return '';
    const key = `${r.loc}|${here.level}|${r.a}|${r.b}`;
    if (this.crossedMemo.key !== key) {
      const grid = this.gridOf(here);
      const lv = here.it?.levels[here.level];
      const floor = here.it && lv ? floorOf(lv, here.it.nx, here.it.ny) : null;
      this.crossedMemo = { key, text: grid ? rulerTerrain(measure(r.a, r.b, this.state.grid).squares, grid, floor) : '' };
    }
    return this.crossedMemo.text;
  }

  /** The height (ft above the sea) of the ground or floor under a square of the place in view:
   * terrain, a wall walk, a building's or site's floor; null where it isn't loaded or there
   * is no floor. */
  elevationAt(place: Place, i: number, j: number): number | null {
    const [wx, wy] = place.toWorld(i + 0.5, j + 0.5);
    if (place.sewers) return place.sewers.layerAt(wx, wy)?.inspect(wx, wy)?.elevationFt ?? null;
    if (place.it) return place.layer?.inspect(wx, wy)?.elevationFt ?? null;
    return this.view.battle?.inspect(wx, wy)?.elevationFt ?? null;
  }

  /** The tokens to draw: those here; inside a building, those outside it (the players see
   * only their own characters there); outside, the DM's markers of those inside buildings. */
  tokensInView(): ShownToken[] {
    const here = this.place;
    if (!here) return [];
    const player = this.role === 'player';
    const building = !!here.it && !isUnderground(here.it.id);
    // On the surface, PCs inside show as pins at the way in: for the players at any zoom, for
    // the DM once a square is smaller than a pin (closer, the DM's roof markers).
    const pins = !here.it && !here.sewers && (player || 5 * this.view.cam.ppf < PIN * this.layer.tableScale);
    const out: ShownToken[] = [];
    for (const t of Object.values(this.state.tokens)) {
      if (t.loc === here.loc) {
        out.push({ t, place: here, where: 'here' });
      } else if (building && t.loc === 'surface') {
        if (!player || (t.vision && !t.hidden)) out.push({ t, place: SURFACE, where: 'outside' });
      } else if (pins && t.kind === 'character' && roleOf(t) === 'pc' && !(player && t.hidden)) {
        // (The sewers are in world squares; a building or site shows at its way in.)
        const { interior } = parseLoc(t.loc);
        const at = interior ? this.entranceOf(interior) : undefined;
        if (at !== null) out.push({ t, place: SURFACE, where: 'entrance', at });
      } else if (!here.it && !here.sewers && !player && t.loc !== 'surface' && !isUnderground(t.loc)) {
        const place = this.placeOf(t.loc);
        if (place) out.push({ t, place, where: 'inside' });
      }
    }
    return out;
  }

  /** The levels of the building a token stands in (for moving it up and down). */
  levelsOf(t: Token): { name: string; i: number }[] {
    const { interior } = parseLoc(t.loc);
    const it = interior ? this.interiors.get(interior) : null;
    return it ? it.levels.map((l, i) => ({ name: l.name, i })) : [];
  }

  // ---------------------------------------------------------------------------------------
  // The DM's side.

  /** Whether the session holds anything (a remake carries it; another world leaves it). */
  get hasSession(): boolean {
    return hasSession(this.state);
  }

  /**
   * The session taken out before the world shown is remade (null: there is none), while its
   * buildings and sites can still be read: a copy, and for each token inside one, or in the
   * sewers, the surface square it would wait on if its place came out differently: outside the
   * nearest way out, else where it stands, else where its place stands (`fallback`, by layout).
   * The world as it was keeps its session as it is.
   */
  async carryOut(fallback: (li: number) => [number, number] | null): Promise<Carry | null> {
    if (!hasSession(this.state)) return null;
    this.flushSave();
    const state = structuredClone(this.state);
    const tokens = Object.values(state.tokens);
    const taken = new Set(tokens.filter((t) => t.loc === 'surface').map((t) => `${Math.floor(t.x)},${Math.floor(t.y)}`));
    const outside: Record<string, [number, number]> = {};
    for (const t of tokens) {
      if (t.loc === 'surface') continue;
      let at: [number, number] | null;
      const { interior, level } = parseLoc(t.loc);
      // (The sewer level is in world squares already.)
      if (!interior) at = [t.x * 5, t.y * 5];
      else {
        const it = await this.fetchInterior(interior);
        const here = it ? interiorPlace(it, level, null).toWorld(t.x, t.y) : null;
        at = (it && here && nearest(this.exitsOf(interiorPlace(it, it.entry_level, null)), here)) ?? here;
      }
      at ??= fallback(layoutOfId(t.loc) ?? -1) ?? [this.view.cam.cx, this.view.cam.cy];
      const [sq] = gather(null, [Math.floor(at[0] / 5), Math.floor(at[1] / 5)], 1, taken);
      taken.add(`${sq[0]},${sq[1]}`);
      outside[t.id] = snap(sq[0] + 0.5, sq[1] + 0.5, t.size);
    }
    return { state, from: this.worldHash, outside };
  }

  /**
   * A world was loaded (DM): its saved session comes back, or the one `carried` from the world it
   * was remade from (`settle`: kept at once, so a reload has it); the player window follows.
   * Which opened: its own, the one carried, or its own come back as it was.
   */
  async setWorld(world: WorldFile, hash: string, carried: Carried | null = null): Promise<'own' | 'carried' | 'back'> {
    this.world = forPlayers(world);
    let how: 'own' | 'carried' | 'back' = 'own';
    let mine = true;
    if (hash !== this.worldHash) {
      this.flushSave();
      // (Play on: the table lock moves to the new world, or play stops if another window has it.)
      const locked = this.lockHash !== '';
      this.releaseTable();
      const before = this.fogKeys();
      // (The hash and the state change together, after both awaits: a save in between keeps the old world's.)
      mine = !locked || (await this.claimTable(false, hash));
      const stored = await loadSession(hash);
      this.worldHash = hash;
      if (carried) ({ state: this.state, how } = settle(carried, stored, hash));
      else this.state = stored;
      const room = this.takeRoomState(hash);
      if (room) {
        this.state = room;
        void saveSession(hash, room);
      }
      if (how === 'carried') void saveSession(hash, this.state);
      this.interiors.clear();
      this.places.clear();
      this.layer.fogChanged([...before, ...this.fogKeys()]);
      this.selection.clear();
      this.vision = null;
      this.otherVisions.clear();
      this.trail.clear();
      this.ruler = null;
      this.visionDirty = true;
      this.bridgesChanged();
      // The buildings tokens stand in, for the DM's markers.
      for (const t of Object.values(this.state.tokens)) {
        const id = parseLoc(t.loc).interior;
        if (id) void this.fetchInterior(id);
      }
      this.hexesChanged();
      if (how === 'carried') this.onTable();
      this.onTableWorld();
    }
    this.snapshot();
    this.onChange();
    if (!mine) this.onTableLost();
    return how;
  }

  /** What a room's server holds of this GM's play (it authenticated): kept until the world is known. */
  private roomHeld: StoredMsg | null = null;

  private roomStored(m: StoredMsg) {
    const base = this.roomBase;
    this.roomBase = null;
    if (base && this.worldHash && m.hash === this.worldHash && hasSession(this.state)) return this.roomMerge(m, base);
    this.roomHeld = m;
    // (A world already loaded and an empty session: the room's play comes back now.)
    if (!this.worldHash) return;
    const room = this.takeRoomState(this.worldHash);
    if (!room) return;
    this.takeState(room);
    this.onChange();
  }

  /**
   * DM: each token's place and owner as the room had them when an open link went down (the tokens with
   * ops the room never acked left out), for `roomMerge` on reconnecting. Null otherwise.
   */
  private roomBase: RoomBase | null = null;

  private lostToastAt = -1e9;
  private lostShown = false;

  private linkChanged(s: LinkStatus, unacked: string[] = []) {
    const was = this.linkStatus;
    this.linkStatus = s;
    if (this.role === 'dm') {
      if (s === 'down' && was === 'open') {
        const skip = new Set(unacked);
        this.roomBase = new Map(Object.values(this.state.tokens).filter((t) => !skip.has(t.id)).map((t) => [t.id, { x: t.x, y: t.y, loc: t.loc, owner: t.owner ?? '' }]));
        const now = performance.now();
        if (now - this.lostToastAt > 10000) {
          this.lostToastAt = now;
          this.lostShown = true;
          this.onNotify('Room link lost — reconnecting');
        }
      } else if (s === 'open' && was === 'down') {
        if (this.lostShown) this.onNotify('Room link back');
        this.lostShown = false;
      }
      else if (s === 'refused') {
        this.roomBase = null;
        this.onNotify('GM key refused: the room is closed to this window');
      }
    }
    if (s !== was) this.onChange();
  }

  /**
   * DM, reconnecting with play of its own: what players did in the room while the link was down (moves,
   * claims, releases, a kick's give-back) is taken onto this window's tokens before its snapshot replaces
   * the room's. A token's place (`x`, `y` and `loc` together, a floor by stairs too) or `owner` that the
   * room changed since `base` is taken unless this window changed the same thing meanwhile (the GM's wins); tokens deleted here or
   * made since stay as they are here. By value against `base`, not by `seq`: the GM never hears its own
   * ops' numbers.
   */
  private roomMerge(m: StoredMsg, base: RoomBase) {
    const room = normalize(m.state);
    for (const op of m.ops) apply(room, op);
    const moved: Token[] = [];
    for (const r of Object.values(room.tokens)) {
      const t = this.state.tokens[r.id];
      const b = base.get(r.id);
      if (!t || !b) continue;
      const next: Token = { ...t };
      if ((r.x !== b.x || r.y !== b.y || r.loc !== b.loc) && t.x === b.x && t.y === b.y && t.loc === b.loc) [next.x, next.y, next.loc] = [r.x, r.y, r.loc];
      const ro = r.owner ?? '';
      if (ro !== b.owner && (t.owner ?? '') === b.owner) {
        if (ro) next.owner = ro;
        else delete next.owner;
      }
      if (next.x === t.x && next.y === t.y && next.loc === t.loc && next.owner === t.owner) continue;
      this.applyOp({ t: 'token', token: next });
      moved.push(next);
    }
    if (!moved.length) return;
    this.state.changed = Date.now();
    this.partyExplores(moved);
    this.scheduleSave();
    this.onChange();
  }

  /** The play state replaced (kept here too): the room's, or the account's copy of the table. */
  private takeState(state: PlayState) {
    const before = this.fogKeys();
    this.state = state;
    void saveSession(this.worldHash, state);
    this.layer.fogChanged([...before, ...this.fogKeys()]);
    this.selection.clear();
    this.vision = null;
    this.trail.clear();
    this.visionDirty = true;
    for (const t of Object.values(this.state.tokens)) {
      const id = parseLoc(t.loc).interior;
      if (id) void this.fetchInterior(id);
    }
    this.hexesChanged();
  }

  /** DM: this world's table as the account keeps it (changed on another device), in place of this one. */
  replaceTable(state: PlayState) {
    if (this.role !== 'dm' || !this.worldHash) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.takeState(state);
    this.ruler = null;
    this.bridgesChanged();
    const ft = this.followTarget;
    if (ft && ft !== 'party' && !this.state.tokens[ft]) this.setFollowTarget(null);
    // (The players' window takes it whole.)
    this.snapshot();
    this.onChange();
  }

  /**
   * The room's own play for this world, if this window has none of its own (a fresh browser must not
   * wipe the room by pushing an empty snapshot): the stored snapshot with its ops applied. A room of
   * another world is replaced by this one (as before), with a warning. Taken once.
   */
  private takeRoomState(hash: string): PlayState | null {
    const m = this.roomHeld;
    if (!m) return null;
    if (m.hash !== undefined && m.hash !== hash) {
      this.roomHeld = null;
      console.warn('[room] the room holds play for another world; this world replaces it');
      return null;
    }
    if (m.hash === undefined) return null;
    this.roomHeld = null;
    if (hasSession(this.state)) return null;
    const state = normalize(m.state);
    for (const op of m.ops) apply(state, op);
    return state;
  }

  /** The world's edits changed (DM): the player window takes them too. */
  setEdits(world: WorldFile) {
    this.world = forPlayers(world);
    this.forgetRedesigned(world);
    this.forgetReshaped(world);
    // To the players' window, if one is open: once a burst of changes settles (a big world's
    // edits take a while to send).
    if (!this.players && !this.channel.remote) return;
    if (this.editsTimer) clearTimeout(this.editsTimer);
    this.editsTimer = setTimeout(() => {
      this.editsTimer = null;
      if ((this.players || this.channel.remote) && this.world) this.channel.send({ t: 'edits', world: this.world });
    }, 250);
  }
  private editsTimer: ReturnType<typeof setTimeout> | null = null;

  /** The ground last seen (by reference: edits are never changed in place). */
  private groundSeen: [unknown, unknown, unknown] = [undefined, undefined, undefined];

  /** Ground shaped by hand since the last edits (rare in play): buildings' floors may have moved
   * with it, so every interior is fetched again. */
  private forgetReshaped(world: WorldFile) {
    const now: [unknown, unknown, unknown] = [world.edits?.ground, world.edits?.plateaus, world.edits?.waters];
    const seen = this.groundSeen;
    this.groundSeen = now;
    if (seen.every((v, k) => v === now[k])) return;
    if (seen.every((v, k) => JSON.stringify(v ?? {}) === JSON.stringify(now[k] ?? {}))) return;
    this.interiors.clear();
    this.entrances.clear();
    for (const loc of [...this.places.keys()]) if (parseLoc(loc).interior) this.places.delete(loc);
    this.placeCache = null;
    this.visionDirty = true;
  }

  /** The paired exits last seen (by reference). */
  private linksSeen: Record<string, LinkEdit> | undefined = undefined;

  /** Sites designed anew since the last edits: their walls and levels are fetched again (and the
   * sites at the ends of paired exits put down or taken away). */
  private forgetRedesigned(world: WorldFile) {
    if (forgetRehosted(this, world, this.interiors, this.entrances, this.places)) [this.placeCache, this.visionDirty] = [null, true];
    const links = world.edits?.links;
    for (const id of linkSites(this.linksSeen, links)) {
      this.interiors.delete(id);
      for (const loc of [...this.places.keys()]) if (parseLoc(loc).interior === id) this.places.delete(loc);
      [this.placeCache, this.visionDirty] = [null, true];
    }
    this.linksSeen = links;
    const now = world.edits?.designs ?? {};
    for (const id of new Set([...Object.keys(this.designsSeen), ...Object.keys(now)])) {
      // (The same design object is the same design; one received anew is compared as JSON.)
      const was = this.designsSeen[id];
      if (was && was.ref === now[id]) continue;
      const json = now[id] ? JSON.stringify(now[id]) : '';
      if (was?.json === json || (!was && !json)) {
        if (was) was.ref = now[id];
        continue;
      }
      if (json) this.designsSeen[id] = { ref: now[id], json };
      else delete this.designsSeen[id];
      this.interiors.delete(id);
      this.entrances.delete(id);
      for (const loc of [...this.places.keys()]) if (parseLoc(loc).interior === id) this.places.delete(loc);
      this.placeCache = null;
      this.visionDirty = true;
    }
  }

  setOn(on: boolean) {
    this.on = on;
    this.view.tool = on || this.role === 'player' ? this : null;
    this.view.interiorStyle.doors = on ? (loc, k) => this.door(loc, k) : null;
    this.view.interiorStyle.hazards = on ? (loc, n) => this.hazardFound(loc, n) : null;
    this.view.hazardFound = on ? (key) => !!this.state.doors[key]?.found : null;
    this.view.redrawInterior();
    // (A castle's drawbridge: lowered unless shut, the reverse of a door; all lowered with play off.)
    this.view.bridgeRaised = on ? (key) => this.state.doors[key]?.open === false : null;
    this.bridgesChanged();
    if (!on) {
      this.brush = null;
      this.ruler = null;
      this.draftShape = null;
      this.endHold();
    }
    this.visionDirty = true;
    this.hexesChanged();
    if (this.role === 'dm') this.channel.send({ t: 'mode', on });
    this.onChange();
  }

  /** Change the play state (DM): here, in the player window, and in the saved session. */
  dispatch(op: Op) {
    this.applyOp(op);
    this.state.changed = Date.now();
    this.channel.send({ t: 'op', op });
    if (op.t === 'token') this.partyExplores([op.token]);
    if (op.t === 'reset') this.trail.clear();
    // (The token the players' view follows gone: it follows the DM again.)
    // (Or hidden: the players' window goes back to the DM's scene and camera, as on Stop.)
    const ft = this.followTarget;
    if ((op.t === 'untoken' && op.id === this.followTarget) || (op.t === 'reset' && ft && ft !== 'party') || (ft && ft !== 'party' && this.state.tokens[ft]?.hidden)) this.setFollowTarget(null);
    this.scheduleSave();
    this.onChange();
  }

  private applyOp(op: Op) {
    const keys = apply(this.state, op);
    this.layer.fogChanged(keys);
    this.extEmit({ t: 'op', op });
    if (op.t === 'door') {
      const loc = op.key.slice(0, op.key.lastIndexOf('#'));
      this.doorChanges.set(loc, (this.doorChanges.get(loc) ?? 0) + 1);
      if (loc !== 'surface') this.view.redrawInterior();
      else if (isHazardKey(op.key)) this.view.battle?.refreshHazards();
      else this.view.battle?.refreshBridges();
    }
    if (op.t === 'reset') this.bridgesChanged();
    if ((op.t === 'roomnames' || op.t === 'reset') && this.view.interiorStyle.player) this.view.redrawInterior();
    if (op.t === 'reset') this.selection.clear();
    if (op.t === 'hexes' || op.t === 'hexset' || op.t === 'reset') this.hexesChanged();
    if (op.t === 'untoken') this.selection.delete(op.id);
    if (op.t !== 'fog' && op.t !== 'fogbits' && op.t !== 'fogreset' && op.t !== 'shape' && op.t !== 'unshape' && op.t !== 'grid' && op.t !== 'hexes' && op.t !== 'hexset' && op.t !== 'roomnames' && op.t !== 'weather') this.visionDirty = this.followDirty = true;
  }

  setTool(t: Tool) {
    this.tool = t;
    if (t !== 'fog') this.brush = null;
    this.onChange();
  }

  // ---------------------------------------------------------------------------------------
  // The overland hex crawl (`state.hexMode`, `hexSeen`; the grid is the world's, `Edits.hexes`).

  /** The world's hex grid's lattice. */
  private get hexFrame(): HexFrame {
    return hexFrame(this.view.hexGrid);
  }

  /** What the players see of the hexes: off, the lines, or the lines and the crawl (where the
   * PCs stand explored at once). */
  setHexMode(mode: HexMode) {
    this.dispatch({ t: 'hexset', mode });
    if (mode === 'crawl') this.partyExplores(Object.values(this.state.tokens), false);
  }

  /** A PC entering a hex reveals the six round it too (round each PC at once). */
  setHexRing(ring: boolean) {
    this.dispatch({ t: 'hexset', ring });
    if (ring) this.partyExplores(Object.values(this.state.tokens), false);
  }

  /** Whether the players see the names of rooms (the whole session; off unless set). */
  get roomNames(): boolean {
    return !!this.state.roomNames;
  }

  setRoomNames(on: boolean) {
    this.dispatch({ t: 'roomnames', on });
  }

  /** The session's weather settings: as changed here, else the GM's own (`weatherStore`). */
  get weatherSettings(): WeatherSettings {
    return this.state.weather?.settings ?? weatherStore.settings;
  }

  setWeather(change: Partial<WeatherSettings>) {
    this.dispatch({ t: 'weather', settings: cleanSettings({ ...this.weatherSettings, ...change }) });
  }

  /**
   * The weather to show at the view's middle: the GM's window draws it (by hand or at random,
   * `driver`) and sends it when it changes; a player's shows what was sent.
   */
  weatherNow(cx: number, cy: number, driver: WeatherDriver | null): Weather | null {
    if (this.role !== 'dm' || !driver) return this.state.weather?.now ?? null;
    const w = driver.tick(this.weatherSettings, cx, cy);
    const was = this.state.weather?.now ?? null;
    const moved = !w !== !was || (w && was && (w.kind !== was.kind || Math.abs(w.strength - was.strength) > 0.04 || w.wind[0] !== was.wind[0] || w.wind[1] !== was.wind[1]));
    if (moved && performance.now() - this.weatherSent > 500) {
      this.weatherSent = performance.now();
      // (A plain copy: the GM's own settings are a `$state` proxy, which a channel can't clone.)
      this.dispatch({ t: 'weather', settings: cleanSettings(this.weatherSettings), now: w });
    }
    return w;
  }
  private weatherSent = -Infinity;

  /** Every hex on the map explored, or none. */
  hexAll(reveal: boolean) {
    const { hexAll, hexSeen } = this.state;
    const seen = [...hexSeen];
    this.dispatch({ t: 'hexset', all: reveal });
    if (reveal || (!hexAll && !seen.length)) return;
    this.onUndoable('Hexes hidden', () => {
      if (hexAll) {
        this.dispatch({ t: 'hexset', all: true });
        if (seen.length) this.dispatch({ t: 'hexes', reveal: [], hide: seen });
      } else this.dispatch({ t: 'hexes', reveal: seen, hide: [] });
    });
  }

  /** The hexes as the play state has them now: drawn anew (and the players' labels asked again). */
  private hexesChanged() {
    this.hexHides.clear();
    this.showHexes();
  }

  /** The view's hexes: the players' lines and crawl as the DM sets them (play on), the DM's
   * hatch over what the players haven't explored (with the stroke under way), and the DM's
   * lines while the players have them. */
  private showHexes() {
    const crawl = this.on && this.state.hexMode === 'crawl';
    const base = this.hexSeen;
    const st = this.hexStroke;
    const shown: HexSeen = !st
      ? base
      : {
          all: base.all,
          explored: (k) => (st.keys.has(k) ? st.reveal : base.explored(k)),
          *marks() {
            yield* base.marks();
            yield* st.keys;
          },
        };
    this.hexShown = shown;
    const lines = this.on && this.state.hexMode !== 'off';
    if (this.role === 'player') {
      this.view.setHexGrid(this.view.hexGrid, lines);
      this.view.setHexCrawl(crawl ? 1 : 0, shown);
    } else {
      this.view.setHexPlay(lines);
      this.view.setHexCrawl(crawl ? 2 : 0, shown);
    }
  }

  /** Players' window, crawling: whether a world point (ft) is in a hex not explored. */
  unexplored(x: number, y: number): boolean {
    if (!this.on || this.state.hexMode !== 'crawl') return false;
    const [c, r] = hexAt(this.hexFrame, x, y);
    return !this.hexShown.explored(hexKey(c, r));
  }

  /** PCs on the surface moved or came there (DM, crawling): the hexes they stand in are
   * explored, and those they went through since the last (`path`), with the six round each if
   * the DM said so (one op). */
  private partyExplores(ts: Token[], path = true) {
    const s = this.state;
    if (this.role !== 'dm' || s.hexMode !== 'crawl') return;
    const f = this.hexFrame;
    const add = new Set<string>();
    const passed = new Set<string>();
    const take = (x: number, y: number) => {
      const [c, r] = hexAt(f, x, y);
      if (passed.has(hexKey(c, r))) return;
      passed.add(hexKey(c, r));
      for (const [a, b] of [[c, r], ...(s.hexRing ? hexRing(f, c, r) : [])]) if (!this.hexSeen.explored(hexKey(a, b))) add.add(hexKey(a, b));
    };
    for (const t of ts) {
      if (t.loc !== 'surface' || t.kind !== 'character' || t.hidden || roleOf(t) !== 'pc') {
        this.trail.delete(t.id);
        continue;
      }
      const [x1, y1] = [t.x * 5, t.y * 5];
      const from = path ? this.trail.get(t.id) : undefined;
      this.trail.set(t.id, [x1, y1]);
      if (!from) take(x1, y1);
      else {
        // (As the hex brush: a few points a hex along the way.)
        const n = Math.min(4096, Math.max(1, Math.ceil(Math.hypot(x1 - from[0], y1 - from[1]) / (f.s / 4))));
        for (let k = 0; k <= n; k++) take(from[0] + ((x1 - from[0]) * k) / n, from[1] + ((y1 - from[1]) * k) / n);
      }
    }
    if (add.size) this.dispatch({ t: 'hexes', reveal: [...add], hide: [] });
  }

  /** The hex stroke takes in the hexes from the last point to (x, y) (world ft). */
  private paintHexes(x0: number, y0: number, x1: number, y1: number) {
    const st = this.hexStroke;
    if (!st) return;
    const f = this.hexFrame;
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (f.s / 4)));
    let keys = st.keys;
    for (let k = 0; k <= n; k++) {
      const [c, r] = hexAt(f, x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n);
      keys.add(hexKey(c, r));
      // (A long stroke goes as several ops, none too big.)
      if (keys.size >= HEX_STROKE_MAX) {
        this.endHexStroke();
        this.hexStroke = { reveal: st.reveal, keys: (keys = new Set()) };
      }
    }
    this.showHexes();
  }

  /** The stroke ended: one op for the hexes it changed. */
  private endHexStroke() {
    const st = this.hexStroke;
    this.hexStroke = null;
    if (!st) return;
    const keys = [...st.keys].filter((k) => parseHexKey(k) && this.hexSeen.explored(k) !== st.reveal);
    if (keys.length) this.dispatch(st.reveal ? { t: 'hexes', reveal: keys, hide: [] } : { t: 'hexes', reveal: [], hide: keys });
    else this.showHexes();
  }

  /** A new token at a world point (or the middle of the view), 1×1, named and coloured after
   * its role, and selected (its menu stays shut); `as`: a character with this name and picture
   * (an NPC from the notebook) rather than the token being drafted. */
  addToken(wx?: number, wy?: number, as?: { name: string; image?: string; role?: TokenRole; hidden?: boolean; npc?: string }): Token | null {
    const place = this.place;
    if (!place) return null;
    const [gx, gy] = place.toGrid(wx ?? this.view.cam.cx, wy ?? this.view.cam.cy);
    const d = as ? { kind: 'character' as TokenKind, role: as.role ?? ('npc' as TokenRole) } : this.draft;
    const light = d.kind === 'light';
    const name = as?.name.trim() || (light ? 'Light' : ROLE_NAMES[d.role]);
    // (A role's name is always numbered, "PC 1" on: a name given is bare until it repeats.)
    const t: Token = { id: newId(), loc: place.loc, x: 0, y: 0, name: this.numbered(name, [], !as?.name.trim()), kind: d.kind, size: 1, color: light ? LIGHT_COLOR : ROLE_COLORS[d.role] };
    if (as?.image) t.image = as.image;
    if (as?.hidden) t.hidden = true;
    if (as?.npc) t.npc = as.npc;
    if (d.kind === 'light') t.light = 4;
    else {
      t.role = d.role;
      if (d.role === 'pc') t.vision = true;
      if (d.role === 'creature') t.hidden = true;
    }
    [t.x, t.y] = snap(gx, gy, t.size);
    this.dispatch({ t: 'token', token: t });
    this.select(t.id);
    return t;
  }

  /** `base` numbered after the highest number the tokens named so carry (a bare `base` is 1;
   * removed ones leave gaps, never a repeat); bare when none is (unless `always`). */
  private numbered(base: string, taken: Token[] = [], always = false): string {
    let top = 0;
    for (const t of [...Object.values(this.state.tokens), ...taken]) {
      if (t.name === base) top = Math.max(top, 1);
      else if (t.name.startsWith(`${base} `)) {
        const n = Number(t.name.slice(base.length + 1));
        if (Number.isInteger(n) && n > 0) top = Math.max(top, n);
      }
    }
    return top || always ? `${base} ${top + 1}` : base;
  }

  updateToken(id: string, patch: Partial<Token>) {
    const t = this.state.tokens[id];
    if (!t) return;
    const next = { ...t, ...patch };
    // A new role: becoming a PC turns vision on, leaving PC turns it off.
    if (patch.role && next.kind === 'character' && patch.role !== roleOf(t)) next.vision = patch.role === 'pc' ? true : undefined;
    if (next.kind === 'light') delete next.role;
    if (patch.size) [next.x, next.y] = snap(next.x, next.y, next.size);
    this.dispatch({ t: 'token', token: next });
  }

  removeToken(id: string) {
    this.dispatch({ t: 'untoken', id });
  }

  /** The token's name without its number, numbered after the others (and `extra`). */
  private copyName(name: string, extra: Token[]): string {
    return this.numbered(name.replace(/ \d+$/, ''), extra);
  }

  /** The selected tokens in view, as copies (new ids, nothing placed yet). */
  private selectedHere(): Token[] {
    return this.tokensInView().filter((s) => s.where === 'here' && this.selection.has(s.t.id)).map((s) => s.t);
  }

  /** Put copies of `src` down with their centre at (cx, cy) squares; they become the selection. */
  private putCopies(src: Token[], cx: number, cy: number, loc: string) {
    if (!src.length) return;
    const mx = src.reduce((a, t) => a + t.x, 0) / src.length;
    const my = src.reduce((a, t) => a + t.y, 0) / src.length;
    const made: Token[] = [];
    for (const t of src) {
      const [x, y] = snap(cx + t.x - mx, cy + t.y - my, t.size);
      made.push({ ...t, id: newId(), loc, x, y, name: this.copyName(t.name, made), owner: undefined });
    }
    this.selection.clear();
    for (const t of made) {
      this.dispatch({ t: 'token', token: t });
      this.selection.add(t.id);
    }
    this.onChange();
  }

  /** N: a new token (the draft) at the pointer, or the middle of the view. */
  newTokenAtPointer() {
    if (this.role !== 'dm' || !this.on) return;
    if (this.pointer) this.addToken(...this.pointer);
    else this.addToken();
  }

  /** Ctrl+D: the selection again, beside itself (the next free squares to the right). */
  duplicateSelected() {
    const src = this.selectedHere();
    const place = this.place;
    if (!place || !src.length) return;
    const taken = new Set(Object.values(this.state.tokens).filter((t) => t.loc === place.loc && !t.hidden).map((t) => `${Math.floor(t.x)},${Math.floor(t.y)}`));
    const w = Math.max(...src.map((t) => t.x + t.size / 2)) - Math.min(...src.map((t) => t.x - t.size / 2));
    const mx = src.reduce((a, t) => a + t.x, 0) / src.length;
    const my = src.reduce((a, t) => a + t.y, 0) / src.length;
    // Step right until none of the copies lands on a taken square.
    let dx = Math.max(1, Math.ceil(w));
    for (let k = 0; k < 60; k++, dx++) {
      if (src.every((t) => !taken.has(`${Math.floor(snap(t.x + dx, t.y, t.size)[0])},${Math.floor(t.y)}`))) break;
    }
    this.putCopies(src, mx + dx, my, place.loc);
  }

  /** Ctrl+C: remember the selected tokens in view. */
  copySelected() {
    const src = this.selectedHere();
    if (src.length) this.clip = src.map((t) => ({ ...t }));
  }

  /** Ctrl+V: the copied tokens at the pointer, in the location in view. */
  pasteAtPointer() {
    const place = this.place;
    if (this.role !== 'dm' || !this.on || !place || !this.clip.length) return;
    const [gx, gy] = place.toGrid(...(this.pointer ?? [this.view.cam.cx, this.view.cam.cy]));
    this.putCopies(this.clip, gx, gy, place.loc);
  }

  /** Remove every selected token. */
  removeSelected() {
    const gone = [...this.selection].flatMap((id) => this.state.tokens[id] ?? []);
    for (const t of gone) this.dispatch({ t: 'untoken', id: t.id });
    if (gone.length) this.onUndoable(gone.length === 1 ? 'Token removed' : `${gone.length} tokens removed`, () => gone.forEach((token) => this.dispatch({ t: 'token', token })));
  }

  /** An NPC from the notebook (`npc`) as a token here, hidden from the players (with their
   * portrait); null when there is no place to put one. `again`: they already had one, now
   * selected (and shown, if it is here) instead of a second. */
  async dropNpc(npc: string, name: string, portrait: Blob | null, wx?: number, wy?: number): Promise<{ t: Token; again: boolean; here: boolean } | null> {
    const place = this.place;
    if (!place) return null;
    const had = Object.values(this.state.tokens).find((t) => t.npc === npc);
    if (had) {
      const here = had.loc === place.loc;
      if (here) {
        this.select(had.id);
        const [cx, cy] = place.toWorld(had.x, had.y);
        this.view.flyTo({ cx, cy, zoom: this.view.cam.zoom });
      }
      return { t: had, again: true, here };
    }
    const image = portrait ? await putImage(portrait).catch(() => undefined) : undefined;
    if (image) this.layer.imageChanged(image);
    const t = this.addToken(wx, wy, { name, image, hidden: true, npc });
    return t && { t, again: false, here: true };
  }

  async setTokenImage(id: string, file: File | null) {
    if (!file) return this.updateToken(id, { image: undefined });
    let image: string;
    try {
      image = await putImage(file);
    } catch (e) {
      return this.onError(e instanceof Error ? e.message : String(e));
    }
    this.layer.imageChanged(image);
    this.updateToken(id, { image });
  }

  /** DM: the menu for the selected tokens, beside the one pressed (`at`: its id and the press
   * in window coordinates) or beside them all (the "⋯" button). */
  openTokenMenu(at?: { id: string; x: number; y: number }) {
    if (this.role !== 'dm' || !this.selection.size) return;
    const box = at ? this.layer.tokenBox(at.id, at.x, at.y) : this.layer.selectionBox(this.selection);
    if (!box) return;
    const cam = this.view.cam;
    this.menuCam = [cam.cx, cam.cy, cam.zoom];
    this.onTokenMenu({ ids: [...this.selection], x: at?.x ?? box[2], y: at?.y ?? box[1], box });
  }

  /** The token menu is closed (or the map moved under it). */
  closeTokenMenu() {
    if (!this.menuCam) return;
    this.menuCam = null;
    this.menuShut = performance.now();
    this.onTokenMenu(null);
  }

  /** A token's role (the menu's and the editor's control): Light is a kind of its own. */
  setTokenRole(id: string, r: TokenRole | 'light') {
    const t = this.state.tokens[id];
    if (!t) return;
    if (r === 'light') this.updateToken(id, { kind: 'light', light: t.light || 4 });
    else this.updateToken(id, { kind: 'character', role: r, light: t.kind === 'light' ? undefined : t.light });
  }

  /** These tokens' picture: one stored in this session (by id), or none. */
  setTokensImage(ids: string[], image: string | null) {
    if (image) {
      this.layer.imageChanged(image);
      // (Kept on the server too, if it was stored here before sign-in; `serverPut` sends each once.)
      if (image.startsWith('img-a-')) void localImage(image).then((b) => b && serverPut(image.slice(6), b));
    }
    for (const id of ids) this.updateToken(id, { image: image ?? undefined });
  }

  /** A picture of the world's (an NPC portrait, an uploaded sprite) as a session picture:
   * copied into the session's store once, as `img-a-<asset>`; null if it could not be. */
  async assetImage(asset: string, load: () => Promise<Blob | null>): Promise<string | null> {
    const id = `img-a-${asset}`;
    if (await hasImage(id)) {
      void localImage(id).then((b) => b && serverPut(asset, b));
      return id;
    }
    try {
      const blob = await load();
      if (!blob) throw new Error('That picture is no longer in this world');
      return await putImage(blob, id);
    } catch (e) {
      this.onError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }

  /** Picture files dropped on the map (world ft): on a token, the first is its picture; else
   * each is a new token (in a row, a square apart), its role the draft's (Light: NPC), named
   * after its file. */
  async dropImages(files: File[], wx: number, wy: number) {
    const place = this.place;
    if (this.role !== 'dm' || !this.on || !place) return;
    files = files.filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    const hit = this.tokenAt(wx, wy);
    if (hit) return this.setTokenImage(hit.t.id, files[0]);
    const role: TokenRole = this.draft.kind === 'light' ? 'npc' : this.draft.role;
    const [gx, gy] = place.toGrid(wx, wy);
    const made: string[] = [];
    for (const [i, f] of files.entries()) {
      let image: string;
      try {
        image = await putImage(f);
      } catch (e) {
        this.onError(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
        continue;
      }
      this.layer.imageChanged(image);
      const [x, y] = place.toWorld(gx + i, gy);
      const t = this.addToken(x, y, { name: fileTitle(f.name), image, role });
      if (t) made.push(t.id);
    }
    if (made.length > 1) {
      this.selection.clear();
      for (const id of made) this.selection.add(id);
      this.onChange();
    }
  }

  /** Move a token in a building to another of its levels (onto the floor nearest where it
   * stands; stairs line up between floors). */
  tokenToLevel(id: string, level: number) {
    const t = this.state.tokens[id];
    const name = t ? parseLoc(t.loc).interior : null;
    const it = name ? this.interiors.get(name) : null;
    if (!t || !it) return this.notify("That place isn't loaded, so the token can't change floor.");
    // (Where the stairs come out, when set by hand: the level's landing.)
    const landing = it.levels[level]?.landing;
    const sq = landing ? nearestFloor(it, level, landing[0] + 0.5, landing[1] + 0.5) : nearestFloor(it, level, t.x, t.y);
    if (!sq) return this.notify('No floor to stand on there.');
    const [x, y] = snap(sq[0], sq[1], t.size);
    this.dispatch({ t: 'token', token: { ...t, loc: locKey(it.id, level), x, y } });
  }

  /** The paired exit (one put down by hand) under a token in the place in view, if any: its label
   * and where it comes out (the far site, its level and square). */
  linkOf(id: string): { label: string; way: string; to: string; level: number; x: number; y: number } | null {
    const t = this.state.tokens[id];
    const here = this.place;
    if (!t || !here || t.loc !== here.loc) return null;
    // (Any square the token covers.)
    const r = Math.max(0.5, t.size) / 2 - 0.01;
    for (let j = Math.floor(t.y - r); j <= Math.floor(t.y + r); j++) {
      for (let i = Math.floor(t.x - r); i <= Math.floor(t.x + r); i++) {
        const sec = this.sectionAt(here, i + 0.5, j + 0.5);
        if (!sec) continue;
        const k = sec.it.levels[sec.level]?.links?.find((k) => k.far && k.x === i - sec.ox && k.y === j - sec.oy);
        if (!k?.far) continue;
        const layer = here.sewers?.layerAt(...here.toWorld(i + 0.5, j + 0.5)) ?? here.layer;
        const to = k.to === sec.it.id ? (layer?.levelName(k.far.level) ?? sec.it.levels[k.far.level]?.name ?? 'another level') : k.far.name;
        return { label: layer ? layer.linkText(k) : `${k.far.label || k.far.way} to ${to}`, way: k.far.way, to: k.to, level: k.far.level, x: k.far.x, y: k.far.y };
      }
    }
    return null;
  }

  /** Step a token across the paired exit it stands on to the far end (a city's sewers: in the
   * network's world squares); the DM's view goes along (and the players' window, following). */
  async stepAcross(id: string) {
    const l = this.linkOf(id);
    const here = this.place;
    const was = this.state.tokens[id];
    if (!l || !here || !was) return this.notify('This token is not on a paired exit.');
    const at = here.toWorld(was.x, was.y);
    const it = await this.fetchInterior(l.to);
    const t = this.state.tokens[id];
    if (!t) return;
    if (!it || !it.levels[l.level]) return this.notify("The place on the other side couldn't be opened.");
    const sewer = l.to.startsWith('w:') && l.level === it.entry_level;
    const loc = sewer ? `w:${l.to.split(':')[1]}` : locKey(it.id, l.level);
    const [ox, oy] = sewer ? [Math.round(it.origin[0] / 5), Math.round(it.origin[1] / 5)] : [0, 0];
    const [x, y] = snap(ox + l.x + 0.5, oy + l.y + 0.5, t.size);
    this.dispatch({ t: 'token', token: { ...t, loc, x, y } });
    await this.view.move({ kind: 'site', label: l.label, to: l.to, from: '', at, far: { level: l.level, x: l.x, y: l.y } });
  }

  settingsHere(): Readonly<Required<LocSettings>> {
    return settingsOf(this.state, this.place?.loc ?? 'surface');
  }

  setSettingsHere(patch: Partial<LocSettings>) {
    this.setSettingsAt(this.place?.loc ?? 'surface', patch);
  }

  /** Every field is kept (a look or sight the same as the default too, so a later default can't
   * change what the GM chose). */
  private setSettingsAt(loc: string, patch: Partial<LocSettings>) {
    const settings: LocSettings = { ...settingsOf(this.state, loc), ...patch };
    this.dispatch({ t: 'loc', loc, settings });
  }

  /** A fog brush stroke where fog is off turns it on there (as the Vision switch does), with a
   * notice that takes it back (`onFogOn`). */
  private fogOnAtStroke(loc: string) {
    if (settingsOf(this.state, loc).fog) return;
    this.setSettingsAt(loc, { fog: true });
    this.onFogOn(() => this.setSettingsAt(loc, { fog: false }));
  }
  /** A notice with Undo for what was just done (tokens removed, fog hidden). */
  onUndoable: (text: string, undo: () => void) => void = () => {};
  /** Fog turned on by a brush stroke: `undo` turns it off again. */
  onFogOn: (undo: () => void) => void = () => {};

  setGrid(patch: Partial<GridSettings>) {
    this.dispatch({ t: 'grid', grid: { ...this.state.grid, ...patch } });
  }

  /** Reveal every square of the level in view (inside only), or forget all that is known
   * here. */
  fogAll(reveal: boolean) {
    const place = this.place;
    if (!place) return;
    if (!reveal) {
      const loc = place.loc;
      // (The known squares kept, to give back.)
      const known = Object.entries(this.state.fog[loc] ?? {}).map(([k, c]) => [k, c.map((v) => (v ? 1 : 0))] as const);
      this.dispatch({ t: 'fogreset', loc });
      if (!known.length) return;
      this.onUndoable('Fog is back here', () => {
        for (const [k, bits] of known) {
          const [cx, cy] = k.split(',').map(Number);
          this.dispatch({ t: 'fogbits', loc, reveal: true, x0: cx * FOG_N, y0: cy * FOG_N, w: FOG_N, h: FOG_N, bits });
        }
      });
      return;
    }
    // (In the sewers, the section in the middle of the view.)
    const sec = this.sectionAt(place, ...place.toGrid(this.view.cam.cx, this.view.cam.cy));
    if (!sec) return;
    const { nx, ny } = sec.it;
    this.dispatch({ t: 'fogbits', loc: place.loc, reveal, x0: sec.ox, y0: sec.oy, w: nx, h: ny, bits: new Uint8Array(nx * ny).fill(1) });
  }

  clearShapes() {
    const loc = this.place?.loc;
    if (!loc) return;
    const gone = Object.values(this.state.shapes).filter((t) => t.loc === loc);
    this.dispatch({ t: 'unshape', id: '*', loc });
    if (gone.length) this.onUndoable('Shapes cleared', () => gone.forEach((shape) => this.dispatch({ t: 'shape', shape: { ...shape } })));
  }

  /** Wipe the table (tokens, fog, doors, hexes, shapes); Undo puts the whole state back as it was
   * (the players' windows and the room take it as a snapshot). */
  resetSession() {
    const was = structuredClone(this.state);
    this.dispatch({ t: 'reset' });
    this.onUndoable('Session reset', () => {
      if (this.role !== 'dm' || !this.worldHash) return;
      const names = JSON.stringify(this.state.roomNames ?? null) !== JSON.stringify(was.roomNames ?? null);
      this.replaceTable(structuredClone(was));
      if (names && this.view.interiorStyle.player) this.view.redrawInterior();
    });
  }

  openPlayerWindow() {
    if (!this.world) return;
    // (The DM's window keeps its world's link in its address: the players' window opens on it
    // if no DM window answers.)
    const url = `${import.meta.env.BASE_URL}player.html${location.hash}`;
    if (!window.open(url, 'fantasy-map-player', 'popup=yes,width=1280,height=800')) this.notify("Popup blocked: allow popups for this site to open the players' window");
  }

  /** The players' view goes to the DM's once (`follow` and `lock`: and keeps up with it). */
  sendCamera(force = false) {
    const cam = this.view.cam;
    const [x0, y0, x1, y1] = cam.viewRect();
    const camera: CameraMsg = { cx: cam.cx, cy: cam.cy, w: x1 - x0, h: y1 - y0, follow: this.follow, lock: this.lock, target: this.followTarget };
    const key = `${camera.cx.toFixed(1)},${camera.cy.toFixed(1)},${camera.w.toFixed(1)},${this.follow},${this.lock},${this.followTarget}`;
    if (!force && key === this.camKey) return;
    this.camKey = key;
    this.channel.send({ t: 'camera', camera });
  }

  setFollow(follow: boolean, lock: boolean) {
    this.follow = follow || lock;
    this.lock = lock;
    this.followTarget = null;
    this.sendCamera(true);
    this.onChange();
  }

  /** The players' view follows a token or the party ('party') on its own (one message; their
   * window follows the token ops). Null: back to following the DM. */
  setFollowTarget(target: string | null) {
    if (!target) {
      this.setFollow(true, false);
      return;
    }
    this.follow = this.lock = false;
    this.followTarget = target;
    this.followDirty = true;
    this.sendCamera(true);
    this.onChange();
  }

  /** The token the players' view follows, if it follows one (not the party). */
  get followedToken(): Token | null {
    const id = this.followTarget;
    return id && id !== 'party' ? (this.state.tokens[id] ?? null) : null;
  }

  /** What the characters see in a location (players' window: the last sent for it). */
  visionOf(loc: string): Vision | null {
    if (this.role === 'player') return this.visions.get(loc) ?? null;
    if (this.vision?.loc === loc) return this.vision;
    return this.otherVisions.get(loc)?.vision ?? null;
  }

  private snapshot(remoteOnly = false) {
    if (this.role !== 'dm' || !this.world) return;
    const cam = this.view.cam;
    const [x0, y0, x1, y1] = cam.viewRect();
    this.sentPlaces = this.view.places;
    const send = (m: Msg) => this.channel.send(m, remoteOnly);
    send({
      t: 'snapshot',
      world: this.world,
      state: this.state,
      scene: this.scene,
      camera: { cx: cam.cx, cy: cam.cy, w: x1 - x0, h: y1 - y0, follow: this.follow, lock: this.lock, target: this.followTarget },
      vision: this.vision,
      visions: Object.fromEntries([...[...this.otherVisions].map(([loc, o]) => [loc, o.vision] as const), ...(this.vision ? [[this.vision.loc, this.vision] as const] : [])]),
      on: this.on,
      places: this.view.places,
      hash: this.worldHash || undefined,
    });
  }

  private fogKeys(): string[] {
    return Object.entries(this.state.fog).flatMap(([loc, chunks]) => Object.keys(chunks).map((k) => `${loc}|${k}`));
  }

  private scheduleSave() {
    if (this.role !== 'dm' || !this.worldHash) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushSave(), 700);
    this.onTable();
  }

  private flushSave(): Promise<void> {
    if (!this.saveTimer) return Promise.resolve();
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    return saveSession(this.worldHash, this.state).then((err) => {
      if (err && !this.saveWarned) {
        this.saveWarned = true;
        this.notify(`This session isn't being saved: ${err}`);
      }
    });
  }
  private saveWarned = false;

  private lockHash = '';
  private lockRelease: (() => void) | null = null;
  /** Another window took this table over (its lock stolen): play stops. */
  onTableLost: () => void = () => {};
  /** DM: take this world's table lock (one GM window per world; `steal`: from the window holding it). False if another has it. */
  async claimTable(steal = false, hash = this.worldHash): Promise<boolean> {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    if (this.role !== 'dm' || !hash || !locks) return true;
    if (this.lockHash === hash) return true;
    this.releaseTable();
    // (A stolen-from window says so on this channel once its save has landed.)
    const bc = steal && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('worldspring-gm-saved:' + hash) : null;
    const saved = bc ? new Promise<void>((r) => (bc.onmessage = () => r())) : null;
    const got = await new Promise<boolean>((res) => {
      let held = false;
      locks
        .request('worldspring-gm:' + hash, steal ? { steal: true } : { ifAvailable: true }, (lock) => {
          if (!lock) return void res(false);
          held = true;
          this.lockHash = hash;
          res(true);
          return new Promise<void>((rel) => (this.lockRelease = rel));
        })
        .catch(() => {
          // (Stolen: what this window had is saved, then it stands down.)
          if (!held || this.lockHash !== hash) return;
          this.lockHash = '';
          this.lockRelease = null;
          void this.flushSave().then(() => {
            if (typeof BroadcastChannel === 'undefined') return;
            const out = new BroadcastChannel('worldspring-gm-saved:' + hash);
            out.postMessage(1);
            out.close();
          });
          this.onTableLost();
        });
    });
    // (The window that had it saves as it stands down: the table is read after.)
    if (got && steal) {
      await Promise.race([saved, new Promise((r) => setTimeout(r, 1500))]);
      bc?.close();
      if (this.worldHash === hash) this.replaceTable(await loadSession(hash));
    }
    bc?.close(); // (closing twice is harmless)
    return got;
  }
  /** DM: let the table lock go (play stopped, or another world). */
  releaseTable() {
    this.lockRelease?.();
    this.lockRelease = null;
    this.lockHash = '';
  }
  /** Save now if a save is waiting (the page is going away or hidden). */
  flushNow() {
    this.flushSave();
  }

  // ---------------------------------------------------------------------------------------
  // Pointer input (the map hands it over first while play mode is on).

  down(x: number, y: number, e: PointerEvent): boolean {
    const place = this.place;
    if (!place) return false;
    const [gx, gy] = place.toGrid(x, y);
    // Alt-click or middle button: a ping (the players' window too, with the right button).
    if ((e.button === 0 && e.altKey) || e.button === 1 || (this.role === 'player' && e.button === 2)) {
      this.press = { kind: 'ping', x: gx, y: gy };
      return true;
    }
    // (Ping armed: the press is the map's, so it can still pan or pinch; a tap pings, in `tap`. Before any grab of a token.)
    if (this.pingArmed) return false;
    if (this.role === 'player' && this.measureArmed && e.button === 0) return this.startMeasure(place, gx, gy);
    if (this.role === 'player') return e.button === 0 && this.pressOwn(x, y, gx, gy, e);
    if (!this.on) return false;
    if (e.button === 2) return this.rightClick(place, gx, gy, x, y, e);
    if (e.button !== 0) return false;
    // A PC's pin (zoomed out), or a party's: its PCs.
    const pin = this.tool === 'select' || this.tool === 'token' ? this.layer.pinAt(x, y) : null;
    if (pin) return this.pressPin(pin.ids, pin.entrance, gx, gy, x, y, e);
    // The Tokens tool picks up a token it is pressed on (as Select does); open ground places one.
    const pick = this.tool === 'token' ? this.tokenAt(x, y) : null;
    switch (pick ? 'select' : this.tool) {
      case 'select': {
        // A token first (one may stand by a door), then a door.
        const hit = pick ?? this.tokenAt(x, y);
        if (hit) {
          const id = hit.t.id;
          // Shift-click: add to or take from the selection.
          if (e.shiftKey) {
            if (this.selection.has(id)) this.selection.delete(id);
            else this.selection.add(id);
            this.press = { kind: 'none', x: gx, y: gy };
            this.onChange();
            return true;
          }
          // (Already selected, with no menu open: a click opens the menu; the first click only selects.
          // The menu shut by this very press, a press outside it, counts as open: that click only closes it.)
          const noMenu = !this.menuCam && performance.now() - this.menuShut > 100;
          const again = this.selection.has(id) && noMenu ? { id, cx: e.clientX, cy: e.clientY, moved: false } : undefined;
          if (!this.selection.has(id)) {
            this.selection.clear();
            this.selection.add(id);
          }
          // Drag every selected token in view together.
          const group = this.tokensInView()
            .filter((s) => this.selection.has(s.t.id) && s.where !== 'entrance')
            .map((s) => {
              const [wx, wy] = s.place.toWorld(s.t.x, s.t.y);
              return { id: s.t.id, dx: wx - x, dy: wy - y, from: [s.t.x, s.t.y] as [number, number] };
            });
          this.dragging.clear();
          for (const g of group) this.dragging.add(g.id);
          this.press = { kind: 'token', x: gx, y: gy, group, again };
          if (e.pointerType !== 'mouse') this.startHold(id, e, group);
          this.onChange();
          return true;
        }
        if (e.pointerType !== 'mouse') this.startCtxHold(place, gx, gy, x, y, e);
        const door = this.doorAt(place, gx, gy);
        if (door) {
          const d = door.sec.it.levels[door.sec.level].doors[door.k];
          this.press = { kind: 'door', x: gx, y: gy, door: { k: door.k, loc: door.sec.doorLoc, lock: d.lock ?? 0, secret: d.kind === 'secret' } };
          return true;
        }
        // (On the surface: a castle's drawbridge, its deck or its gate.)
        const bridge = place.loc === 'surface' ? this.view.battle?.bridgeAt(Math.floor(gx), Math.floor(gy)) : null;
        if (bridge) {
          this.press = { kind: 'door', x: gx, y: gy, door: { k: -1, loc: 'surface', lock: 0, secret: false, bridge } };
          return true;
        }
        // Shift-drag on open ground: a selection box.
        if (e.shiftKey) {
          this.press = { kind: 'box', x: gx, y: gy, wx: x, wy: y };
          this.box = [x, y, x, y];
          return true;
        }
        if (this.selection.size) this.select(null);
        return false;
      }
      case 'token':
        this.press = { kind: 'place', x: gx, y: gy };
        return true;
      case 'measure': {
        return this.startMeasure(place, gx, gy);
      }
      case 'shape':
        this.draftShape = { id: newId(), loc: place.loc, kind: this.shapeKind, x: Math.round(gx), y: Math.round(gy), dx: 0, dy: 0, color: this.shapeColor };
        this.press = { kind: 'shape', x: gx, y: gy };
        return true;
      case 'hex': {
        // (The overland hexes: on the surface only.)
        if (place.loc !== 'surface') return false;
        this.hexStroke = { reveal: this.hexReveal !== e.shiftKey, keys: new Set() };
        this.press = { kind: 'hex', x: gx, y: gy, wx: x, wy: y };
        this.paintHexes(x, y, x, y);
        return true;
      }
      case 'fog': {
        const reveal = this.fogReveal !== e.shiftKey;
        this.fogOnAtStroke(place.loc);
        if (this.fogRooms && (place.it || place.sewers)) {
          this.fogRoom(place, gx, gy, reveal);
          this.onToolUsed('fog');
          return true;
        }
        this.press = { kind: 'fog', x: gx, y: gy, pts: [gx, gy] };
        this.dispatch({ t: 'fog', loc: place.loc, reveal, pts: [gx, gy], r: this.fogRadius });
        return true;
      }
    }
  }

  /** A press on a pin: its PCs selected (shift: added, or taken away if all were) and, unless
   * they are all inside somewhere, dragged with the rest of the selection in view (formation
   * kept; `drop` lands each). Held with a finger or pen: their menu, at the pin. */
  private pressPin(ids: string[], inside: boolean, gx: number, gy: number, x: number, y: number, e: PointerEvent): boolean {
    const all = ids.every((id) => this.selection.has(id));
    if (e.shiftKey) {
      for (const id of ids) {
        if (all) this.selection.delete(id);
        else this.selection.add(id);
      }
      this.press = { kind: 'none', x: gx, y: gy };
      this.onChange();
      return true;
    }
    if (!all) {
      this.selection.clear();
      for (const id of ids) this.selection.add(id);
    }
    const group = inside
      ? []
      : this.tokensInView()
          .filter((s) => this.selection.has(s.t.id) && s.where !== 'entrance')
          .map((s) => {
            const [wx, wy] = s.place.toWorld(s.t.x, s.t.y);
            return { id: s.t.id, dx: wx - x, dy: wy - y, from: [s.t.x, s.t.y] as [number, number] };
          });
    this.dragging.clear();
    for (const g of group) this.dragging.add(g.id);
    this.press = group.length ? { kind: 'token', x: gx, y: gy, group, pin: true, fold: { cx: e.clientX, cy: e.clientY, on: false } } : { kind: 'none', x: gx, y: gy };
    if (e.pointerType !== 'mouse') this.startHold(ids[0], e, group);
    this.onChange();
    return true;
  }

  /** Touch or pen pressed on a token (the press just set): its menu after half a second held still. */
  private startHold(id: string, e: PointerEvent, group: { id: string }[]) {
    this.endHold();
    const press = this.press;
    if (!press) return;
    const at = group.flatMap((g) => {
      const t = this.state.tokens[g.id];
      return t ? [{ id: g.id, x: t.x, y: t.y }] : [];
    });
    const cam = this.view.cam;
    this.hold = { timer: setTimeout(() => this.holdDone(), 500), press, id, x: e.clientX, y: e.clientY, cam: [cam.cx, cam.cy, cam.zoom], at };
  }

  /** Touch or pen pressed on open ground, a door or a shape: after half a second held still (the
   * camera too), the right-button action there. The press is spent if it did something. */
  private startCtxHold(place: Place, gx: number, gy: number, wx: number, wy: number, e: PointerEvent) {
    this.endHold();
    const cam = this.view.cam;
    const at = [cam.cx, cam.cy, cam.zoom];
    const stop = () => this.endHold();
    const timer = setTimeout(() => {
      this.endHold();
      if (!this.on || !this.press || this.place !== place) return;
      if (Math.abs(cam.cx - at[0]) * cam.ppf > 1 || Math.abs(cam.cy - at[1]) * cam.ppf > 1 || Math.abs(cam.zoom - at[2]) > 0.0072) return;
      if (this.rightClick(place, gx, gy, wx, wy, e) && this.press) this.press = { kind: 'none', x: gx, y: gy };
    }, 500);
    window.addEventListener('pointerup', stop, { once: true });
    window.addEventListener('pointercancel', stop, { once: true });
    this.ctxHold = { timer, stop, x: e.clientX, y: e.clientY };
  }

  /** The hold is let go of (the press moved, ended or was cancelled). */
  private endHold() {
    if (this.ctxHold) {
      clearTimeout(this.ctxHold.timer);
      window.removeEventListener('pointerup', this.ctxHold.stop);
      window.removeEventListener('pointercancel', this.ctxHold.stop);
      this.ctxHold = null;
    }
    if (!this.hold) return;
    clearTimeout(this.hold.timer);
    this.hold = null;
  }

  /** Held long enough: the press is spent (its `up` does nothing) and the menu opens. (A second
   * finger panning or pinching the map meanwhile leaves it a drag; a zoom still easing out by a
   * hair doesn't.) */
  private holdDone() {
    const h = this.hold;
    this.hold = null;
    const p = this.press;
    if (!h || !p || p !== h.press || !this.on) return;
    const cam = this.view.cam;
    // (Moved by more than a pixel on screen, or zoomed by more than half a percent.)
    if (Math.abs(cam.cx - h.cam[0]) * cam.ppf > 1 || Math.abs(cam.cy - h.cam[1]) * cam.ppf > 1 || Math.abs(cam.zoom - h.cam[2]) > 0.0072) return;
    // (The tokens don't follow the finger while it is held: any that moved anyway go back, for the players too.)
    for (const s of h.at) {
      const t = this.state.tokens[s.id];
      if (!t || (t.x === s.x && t.y === s.y)) continue;
      t.x = s.x;
      t.y = s.y;
      this.channel.send({ t: 'op', op: { t: 'token', token: { ...t } } });
    }
    this.dragging.clear();
    this.press = { kind: 'none', x: p.x, y: p.y };
    this.visionDirty = true;
    this.openTokenMenu({ id: h.id, x: h.x, y: h.y });
  }

  /** Players' window: whether it can move a token: over a room, one the DM gave its seat; in this
   * browser (the local window, no seat), any PC. Never a hidden one. */
  private canMove(t: Token): boolean {
    if (this.role !== 'player' || t.hidden) return false;
    const seat = this.channel.seat;
    if (seat) return t.owner === seat;
    return this.channel instanceof PlayChannel && t.kind === 'character' && roleOf(t) === 'pc';
  }

  /** Players' window: a press on a token it may move picks it up (it moves as the DM's do). */
  private pressOwn(x: number, y: number, gx: number, gy: number, e: PointerEvent): boolean {
    // (No grab without a live link: a kicked seat's window has none.)
    const hit = this.channel.open ? this.tokenAt(x, y) : null;
    if (!hit || hit.where !== 'here' || !this.canMove(hit.t)) return false;
    const [wx, wy] = hit.place.toWorld(hit.t.x, hit.t.y);
    this.selection.clear();
    this.selection.add(hit.t.id);
    this.dragging.clear();
    this.dragging.add(hit.t.id);
    this.owned = { ...hit.t };
    // (Its pin, zoomed out: folds when dragged, as the DM's do.)
    const fold = this.layer.isPin(hit.t.id) ? { cx: e.clientX, cy: e.clientY, on: false } : undefined;
    this.press = { kind: 'token', x: gx, y: gy, group: [{ id: hit.t.id, dx: wx - x, dy: wy - y }], fold };
    this.onChange();
    return true;
  }
  /** Players' window: the token being moved as it stood (a refused move puts it back). */
  private owned: Token | null = null;
  /** Local players' window: the token it dropped last, and when (the DM's echoes of the drag's
   * earlier moves, still on their way, don't pull it back). */
  private droppedAt: { id: string; at: number } | null = null;

  /** Players' window: a grab in progress ends and the token goes back (the link is gone: the seat was kicked or the server is away). */
  private cancelOwn(): boolean {
    if (this.role !== 'player' || !this.owned || this.channel.open) return false;
    const t = this.state.tokens[this.owned.id];
    if (t) [t.x, t.y] = [this.owned.x, this.owned.y];
    this.owned = null;
    this.press = null;
    this.dragging.clear();
    this.visionDirty = true;
    this.onChange();
    return true;
  }

  /** A tap or click the map kept as its own: with a ping armed, a ping there (then disarmed). */
  tap(x: number, y: number, e: PointerEvent): boolean {
    const place = this.place;
    if (!this.pingArmed || e.button !== 0 || !place) return false;
    const [gx, gy] = place.toGrid(x, y);
    this.ping(place.loc, gx, gy);
    this.armPing(false);
    return true;
  }

  private startMeasure(place: Place, gx: number, gy: number): boolean {
    // Zoomed out (squares a few pixels wide or less), a straight line between points.
    const free = 5 * this.view.cam.ppf < 4;
    const sq: [number, number] = free ? [gx, gy] : [Math.floor(gx), Math.floor(gy)];
    if (this.rulerTimer) clearTimeout(this.rulerTimer);
    this.peerRuler = false;
    this.ruler = { loc: place.loc, a: sq, b: sq, free };
    this.press = { kind: 'measure', x: gx, y: gy };
    this.sendRuler(true);
    return true;
  }

  /** Players' window: arm the ruler for the presses that follow (false: off). */
  armMeasure(on: boolean) {
    if (this.measureArmed === on) return;
    this.measureArmed = on;
    if (on) this.pingArmed = false;
    this.onChange();
  }

  /** Players' window: arm a ping for the next tap or click (false: disarm). */
  armPing(on: boolean) {
    if (this.pingArmed === on) return;
    this.pingArmed = on;
    if (on) this.measureArmed = false;
    this.onChange();
  }

  /** Players' window: the tokens the DM gave this seat (none without a seat). */
  ownTokens(): Token[] {
    const seat = this.channel.seat;
    return seat ? Object.values(this.state.tokens).filter((t) => t.owner === seat && !t.hidden) : [];
  }

  /** Players' window over a room: its seat's id (null: local, or not seated yet). */
  get seat(): string | null {
    return this.channel.seat ?? null;
  }
  /** Players' window: the snapshots applied so far (the tokens are known once there is one). */
  snapshots = 0;

  /** Players' window over a room: the PCs the GM flagged (`pc`) that it can see, and the seat's own
   * tokens (so it can always give one back), with who has each (`mine`: this seat's; `free`: a PC
   * nobody has), sorted by name. */
  pcChoices(): { t: Token; mine: boolean; free: boolean }[] {
    const seat = this.channel.seat;
    if (!seat) return [];
    return Object.values(this.state.tokens)
      .filter((t) => (t.pc || t.owner === seat) && !t.hidden)
      .map((t) => ({ t, mine: t.owner === seat, free: !!t.pc && !t.owner }))
      .sort((a, b) => a.t.name.localeCompare(b.t.name) || (a.t.id < b.t.id ? -1 : 1));
  }

  /** Players' window over a room: ask the server for a PC (`claim`) or give one back (`release`);
   * the owner change comes back as the room's op, the answer through `onClaimed`. */
  claimToken(id: string, take: boolean) {
    this.channel.send(take ? { t: 'claim', token: id } : { t: 'release', token: id });
  }
  /** Players' window: the server's answer to a `claim` or `release` of this end's. */
  onClaimed: (m: Extract<Msg, { t: 'claimed' | 'released' }>) => void = () => {};

  /** Players' window: whether an op (before it is applied) can change what the bar shows: a token
   * added, taken out, given, flagged a PC, renamed, hidden or shown, or moved to another place (not a move within one). */
  private touchesBar(op: Op): boolean {
    if (op.t === 'untoken' || op.t === 'reset') return true;
    if (op.t !== 'token') return false;
    const was = this.state.tokens[op.token.id];
    const t = op.token;
    return !was || was.owner !== t.owner || !!was.pc !== !!t.pc || !!was.hidden !== !!t.hidden || was.loc !== t.loc || was.name !== t.name;
  }

  /** Players' window: whether Find can go to a token of the seat's: 'none' (it has none), 'held'
   * (the DM holds the view: following, locked or on a token), 'elsewhere' (none on the floor or
   * site shown), else 'ok'. */
  get findState(): 'ok' | 'held' | 'elsewhere' | 'none' {
    const own = this.ownTokens();
    if (!own.length) return 'none';
    if (this.camTarget || this.followTarget) return 'held';
    const loc = this.place?.loc;
    return own.some((t) => t.loc === loc) ? 'ok' : 'elsewhere';
  }

  /** Players' window: the DM holds the view (following, locked, or on a token). */
  get held(): boolean {
    return !!(this.camTarget || this.followTarget);
  }

  /** Players' window: out of the building, site or sewers open, back to the surface (not while held). */
  leavePlace() {
    if (this.held) return;
    // (An entry in flight is called off: `applyScene` and `findOwn` see another seq when it arrives.)
    ++this.sceneSeq;
    if (this.view.interior) this.view.exitBuilding();
    else this.leaveAsked = performance.now();
  }

  /** Players' window: a Leave pressed while a building was still opening (the view's own entry can't
   * be called off): true once, when the interior arrives within 5 s of it. */
  private leaveAsked = -1e9;
  takeLeave(): boolean {
    const was = performance.now() - this.leaveAsked < 5000;
    this.leaveAsked = -1e9;
    return was;
  }

  /** Players' window: fly to the seat's next token on the place shown (the zoom kept, unless a
   * square is under 8 px: then about 40 px a square). With none there ('elsewhere': the player went
   * into a building, or onto another floor, its token didn't), first go where the next one is. */
  async findOwn() {
    const state = this.findState;
    if (state !== 'ok' && state !== 'elsewhere') return;
    const byId = (a: Token, b: Token) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    let here = this.place;
    if (!here) return;
    if (state === 'elsewhere') {
      const all = this.ownTokens().sort(byId);
      const t = all[this.findNext++ % all.length];
      const sc = await this.sceneOf(t.loc, t);
      // (Held meanwhile, or the place couldn't be opened: the GM's view or the map as it is wins.)
      if (!sc || this.camTarget || this.followTarget) return;
      await this.applyScene(sc);
      here = this.place;
      if (!here || here.loc !== t.loc) {
        // (A site not found yet is held back: nowhere to go. Else silent.)
        const secret = sc.interior !== null && this.secretSite(sc.interior);
        if (here && secret && !this.camTarget && !this.followTarget) this.notify('Your token is somewhere not yet found.');
        return;
      }
    }
    const loc = here.loc;
    const own = this.ownTokens().filter((t) => t.loc === loc).sort(byId);
    if (!own.length) return;
    const t = own[this.findNext++ % own.length];
    const [cx, cy] = here.toWorld(t.x, t.y);
    const cam = this.view.cam;
    this.view.flyTo({ cx, cy, zoom: 5 * cam.ppf < 8 ? Math.log2(40 / 5) : cam.zoom });
  }

  move(x: number, y: number, e: PointerEvent) {
    const place = this.place;
    const p = this.press;
    if (this.hold && Math.hypot(e.clientX - this.hold.x, e.clientY - this.hold.y) > 8) this.endHold();
    if (this.ctxHold && Math.hypot(e.clientX - this.ctxHold.x, e.clientY - this.ctxHold.y) > 8) this.endHold();
    if (p?.again && Math.hypot(e.clientX - p.again.cx, e.clientY - p.again.cy) > 6) p.again.moved = true;
    if (!place || !p) return;
    if (this.cancelOwn()) return;
    const [gx, gy] = place.toGrid(x, y);
    if (p.kind === 'token' && p.group) {
      // (Held still for the menu: the tokens stay put until the finger moves away.)
      if (this.hold) return;
      // A pin stays put through a click's wobble; dragged further it folds: its PCs move up to the
      // disc's middle (each pin's by the same step, so nothing jumps on screen).
      const f = p.fold;
      if (f && !f.on) {
        if (Math.hypot(e.clientX - f.cx, e.clientY - f.cy) <= 6) return;
        f.on = true;
        const lift = this.layer.pinLift();
        for (const g of p.group) if (this.layer.isPin(g.id)) g.dy -= lift;
      }
      // Live, for the DM (each in its own grid); the players see them move a few times a second.
      const now = performance.now();
      const send = now - this.lastDragSend > 120;
      if (send) this.lastDragSend = now;
      for (const g of p.group) {
        const t = this.state.tokens[g.id];
        const tp = t && this.placeOf(t.loc);
        if (!t || !tp) continue;
        [t.x, t.y] = tp.toGrid(x + g.dx, y + g.dy);
        if (send) this.channel.send({ t: 'op', op: { t: 'token', token: { ...t } } });
      }
      this.visionDirty = true;
    } else if (p.kind === 'box') {
      this.box = [p.wx!, p.wy!, x, y];
    } else if (p.kind === 'measure' && this.ruler) {
      const b: [number, number] = this.ruler.free ? [gx, gy] : [Math.floor(gx), Math.floor(gy)];
      if (b[0] !== this.ruler.b[0] || b[1] !== this.ruler.b[1]) {
        this.ruler = { ...this.ruler, b };
        this.sendRuler(false);
      }
    } else if (p.kind === 'shape' && this.draftShape) {
      this.draftShape = aim(this.draftShape, gx, gy);
    } else if (p.kind === 'hex') {
      this.paintHexes(p.wx!, p.wy!, x, y);
      [p.wx, p.wy] = [x, y];
    } else if (p.kind === 'fog') {
      const pts = p.pts!;
      const [lx, ly] = [pts[pts.length - 2], pts[pts.length - 1]];
      const step = Math.max(0.5, this.fogRadius / 2);
      const d = Math.hypot(gx - lx, gy - ly);
      if (d < step) return;
      const add: number[] = [];
      for (let k = 1; k <= Math.ceil(d / step); k++) {
        const f = Math.min(1, (k * step) / d);
        add.push(lx + (gx - lx) * f, ly + (gy - ly) * f);
      }
      pts.push(...add);
      this.dispatch({ t: 'fog', loc: place.loc, reveal: this.fogReveal !== e.shiftKey, pts: add, r: this.fogRadius });
      this.brush = { x: gx, y: gy, r: this.fogRadius, reveal: this.fogReveal !== e.shiftKey };
    }
  }

  up(x: number, y: number, e?: PointerEvent) {
    const place = this.place;
    const p = this.press;
    this.press = null;
    this.endHold();
    if (!place || !p) return;
    if (this.cancelOwn()) return;
    const [gx, gy] = place.toGrid(x, y);
    const still = Math.hypot(gx - p.x, gy - p.y) < 0.6;
    // (A press that does nothing, a drag with the Tokens tool, isn't a use.)
    if (p.kind !== 'ping' && p.kind !== 'none' && (p.kind !== 'place' || still)) this.onToolUsed(p.kind === 'token' || p.kind === 'door' || p.kind === 'box' ? 'select' : p.kind === 'place' ? 'token' : p.kind);
    switch (p.kind) {
      case 'ping':
        if (still) this.ping(place.loc, gx, gy);
        break;
      case 'door':
        if (still && p.door?.bridge) {
          // A drawbridge: raised (stored shut) or lowered (no state, or open).
          const st = this.state.doors[p.door.bridge] ?? {};
          this.dispatch({ t: 'door', key: p.door.bridge, state: { ...st, open: st.open === false } });
        } else if (still && p.door) {
          const st = this.door(p.door.loc, p.door.k);
          const key = `${p.door.loc}#${p.door.k}`;
          if (p.door.lock && !st.unlocked && !st.open) {
            // A locked door: the first click unlocks it (still shut), the next opens it. A secret one
            // is found first (right button).
            if (!p.door.secret || st.found) this.dispatch({ t: 'door', key, state: { ...st, unlocked: true } });
          } else this.dispatch({ t: 'door', key, state: { ...st, open: !st.open, found: st.found || !st.open } });
        }
        break;
      case 'token': {
        this.dragging.clear();
        const landed: string[] = [];
        for (const g of p.group ?? []) {
          const t = this.state.tokens[g.id];
          if (t) this.drop(t, place, !!p.pin);
          if (t && p.pin && !place.it && !place.sewers) landed.push(t.id);
        }
        if (landed.length) void this.clearOfBuildings(landed);
        // A click (no drag) on a token that was already selected: its menu, at the token.
        const a = p.again;
        if (a && !a.moved && still && (!e || Math.hypot(e.clientX - a.cx, e.clientY - a.cy) <= 6)) this.openTokenMenu({ id: a.id, x: a.cx, y: a.cy });
        break;
      }
      case 'box': {
        // Every token drawn inside it joins the selection.
        const [x0, y0, x1, y1] = this.box ?? [0, 0, 0, 0];
        this.box = null;
        for (const s of this.tokensInView()) {
          const [wx, wy] = s.at ?? s.place.toWorld(s.t.x, s.t.y);
          if (wx >= Math.min(x0, x1) && wx <= Math.max(x0, x1) && wy >= Math.min(y0, y1) && wy <= Math.max(y0, y1)) this.selection.add(s.t.id);
        }
        this.onChange();
        break;
      }
      case 'none':
        break;
      case 'place':
        if (still) this.addToken(...place.toWorld(gx, gy));
        break;
      case 'measure':
        // The ruler stays a moment, for the table to read (its last end sent, past the throttle).
        if (this.ruler) this.sendRuler(true);
        if (this.rulerTimer) clearTimeout(this.rulerTimer);
        this.rulerTimer = setTimeout(() => {
          this.ruler = null;
          this.sendRuler(true);
        }, 4000);
        break;
      case 'shape': {
        const d = this.draftShape;
        this.draftShape = null;
        if (d && Math.hypot(d.dx, d.dy) >= 1) this.dispatch({ t: 'shape', shape: d });
        break;
      }
      case 'fog':
        break;
      case 'hex':
        this.endHexStroke();
        break;
    }
  }

  /**
   * A dragged token lands where it is dropped. Inside a building: on this level's floor it is
   * in, off it (from any floor) out on the street. Outside: on a building it goes in, onto the
   * ground floor (the DM sees a marker of it on the roof); a marker dragged off its building's
   * floor comes out (or into the building it lands on).
   */
  private drop(t: Token, here: Place, pinned = false) {
    if (this.role === 'player') {
      // (A player's token stays where it is: it lands on its square, and the room says if that is allowed.)
      const [x, y] = snap(t.x, t.y, t.size);
      t.x = x;
      t.y = y;
      this.visionDirty = true;
      this.channel.send({ t: 'op', op: { t: 'token', token: { ...t } } });
      this.owned = null;
      this.droppedAt = { id: t.id, at: performance.now() };
      return;
    }
    const tp = this.placeOf(t.loc) ?? here;
    const [wx, wy] = tp.toWorld(t.x, t.y);
    const it = here.it;
    const out = () => {
      const [x, y] = snap(wx / 5, wy / 5, t.size);
      const outside: Token = { ...t, loc: 'surface', x, y };
      this.dispatch({ t: 'token', token: outside });
      return outside;
    };
    // A pin (zoomed out) lands on the ground where it is dropped.
    if (pinned && !it && !here.sewers) {
      out();
      return;
    }
    if (it && !isUnderground(it.id)) {
      const [gx, gy] = here.toGrid(wx, wy);
      if (onFloor(it, here.level, gx, gy)) {
        const [x, y] = snap(gx, gy, t.size);
        this.dispatch({ t: 'token', token: { ...t, loc: here.loc, x, y } });
      } else {
        out();
      }
      return;
    }
    if (!it && !here.sewers && tp.it && !isUnderground(tp.it.id)) {
      const [gx, gy] = tp.toGrid(wx, wy);
      if (onFloor(tp.it, tp.level, gx, gy)) {
        const [x, y] = snap(gx, gy, t.size);
        this.dispatch({ t: 'token', token: { ...t, x, y } });
      } else {
        void this.enterAt(out(), wx, wy);
      }
      return;
    }
    const [x, y] = snap(t.x, t.y, t.size);
    const landed = { ...t, x, y };
    this.dispatch({ t: 'token', token: landed });
    if (!it && !here.sewers && t.loc === 'surface') void this.enterAt(landed, wx, wy);
  }

  /**
   * Pins dropped on the surface land on open ground: any that came to rest inside a building's
   * footprint move straight out from its middle to the nearest square outside every building
   * (at most 40 squares), the others of the group by the same step so the formation holds.
   */
  private async clearOfBuildings(ids: string[]) {
    const inBuilding = async (x: number, y: number) => {
      const h = await this.view.gen.query(x, y);
      return h?.kind === 'building' ? h : null;
    };
    // The step out from (x, y), in squares; null if none within 40 squares.
    const stepOut = async (x: number, y: number, hit: { x: number; y: number }): Promise<[number, number] | null> => {
      let [dx, dy] = [x - hit.x, y - hit.y];
      const len = Math.hypot(dx, dy) || 1;
      [dx, dy] = dx === 0 && dy === 0 ? [1, 0] : [dx / len, dy / len];
      for (let k = 1; k <= 40; k++) {
        if (!(await inBuilding(x + dx * 5 * k, y + dy * 5 * k))) return [dx * k, dy * k];
      }
      return null;
    };
    const at = ids.map((id) => this.state.tokens[id]).filter((t): t is Token => !!t && t.loc === 'surface');
    let group: [number, number] = [0, 0];
    for (const t of at) {
      const h = await inBuilding(t.x * 5, t.y * 5);
      if (h) {
        group = (await stepOut(t.x * 5, t.y * 5, h)) ?? group;
        break;
      }
    }
    for (const t of at) {
      let [dx, dy] = group;
      let h = await inBuilding((t.x + dx) * 5, (t.y + dy) * 5);
      if (h) {
        const s = await stepOut((t.x + dx) * 5, (t.y + dy) * 5, h);
        if (s) [dx, dy] = [dx + s[0], dy + s[1]];
      }
      if (!dx && !dy) continue;
      const now = this.state.tokens[t.id];
      // Moved again (or removed) meanwhile: leave it.
      if (!now || now.loc !== 'surface' || now.x !== t.x || now.y !== t.y) continue;
      const [x, y] = snap(t.x + dx, t.y + dy, t.size);
      this.dispatch({ t: 'token', token: { ...now, x, y } });
    }
  }

  /** A token dropped on a building on the surface goes inside, if it can be entered. */
  private async enterAt(t: Token, wx: number, wy: number) {
    const hit = await this.view.gen.query(wx, wy);
    if (hit?.kind !== 'building') return;
    const it = await this.fetchInterior(hit.id);
    const now = this.state.tokens[t.id];
    // Moved again (or removed) meanwhile: leave it.
    if (!it || !now || now.loc !== t.loc || now.x !== t.x || now.y !== t.y) return;
    const level = it.entry_level;
    const [gx, gy] = interiorPlace(it, level, null).toGrid(wx, wy);
    const sq = onFloor(it, level, gx, gy) ? [gx, gy] : nearestFloor(it, level, gx, gy);
    if (!sq) return;
    const [x, y] = snap(sq[0], sq[1], t.size);
    this.dispatch({ t: 'token', token: { ...now, loc: locKey(it.id, level), x, y } });
  }

  /** Esc: undo the smallest thing in progress (a press, an armed ping or ruler, a half-made shape, the selection); false when none. */
  escape(): boolean {
    if (this.press) {
      this.cancel();
      this.onChange();
      return true;
    }
    if (this.pingArmed || this.measureArmed) {
      this.armPing(false);
      this.armMeasure(false);
      return true;
    }
    if (this.ruler || this.draftShape) {
      if (this.rulerTimer) clearTimeout(this.rulerTimer);
      if (this.ruler) {
        this.ruler = null;
        this.sendRuler(true);
      }
      this.draftShape = null;
      this.onChange();
      return true;
    }
    if (this.selection.size) {
      this.selection.clear();
      this.onChange();
      return true;
    }
    return false;
  }

  cancel() {
    this.endHold();
    // (Players' window: a drag cut short puts the token back where it stood, there and for the DM.)
    const o = this.role === 'player' ? this.owned : null;
    const back = o && this.state.tokens[o.id];
    if (o && back) {
      [back.x, back.y] = [o.x, o.y];
      this.dragging.delete(o.id);
      this.visionDirty = true;
      this.channel.send({ t: 'op', op: { t: 'token', token: { ...back } } });
      this.droppedAt = { id: o.id, at: performance.now() };
    }
    this.owned = null;
    // (The DM's drag cut short: every token back where it was pressed, saved and sent.)
    for (const g of this.press?.group ?? []) {
      const t = this.state.tokens[g.id];
      if (t && g.from && (t.x !== g.from[0] || t.y !== g.from[1])) this.dispatch({ t: 'token', token: { ...t, x: g.from[0], y: g.from[1] } });
    }
    if (this.press?.kind === 'measure') {
      if (this.rulerTimer) clearTimeout(this.rulerTimer);
      this.ruler = null;
      this.sendRuler(true);
    }
    this.press = null;
    this.dragging.clear();
    this.box = null;
    this.draftShape = null;
    if (this.hexStroke) {
      this.hexStroke = null;
      this.showHexes();
    }
  }

  leave() {
    this.pointer = null;
  }

  hover(x: number, y: number) {
    this.pointer = [x, y];
    const place = this.place;
    if (!place || this.role !== 'dm' || !this.on || this.tool !== 'fog' || (this.fogRooms && (place.it || place.sewers))) {
      this.brush = null;
      return;
    }
    const [gx, gy] = place.toGrid(x, y);
    this.brush = { x: gx, y: gy, r: this.fogRadius, reveal: this.fogReveal };
  }

  /** Right button: a token's menu, a secret door or hidden hazard found (or not), a shape taken away. */
  private rightClick(place: Place, gx: number, gy: number, wx: number, wy: number, e: PointerEvent): boolean {
    // (A party's pin, or several tokens' pin inside a building: the menu is for those tokens.)
    const pin = this.layer.pinAt(wx, wy);
    if (pin && pin.ids.length > 1) {
      if (!pin.ids.every((id) => this.selection.has(id))) {
        this.selection.clear();
        for (const id of pin.ids) this.selection.add(id);
        this.onChange();
      }
      this.openTokenMenu({ id: pin.ids[0], x: e.clientX, y: e.clientY });
      return true;
    }
    const hit = this.tokenAt(wx, wy);
    if (hit) {
      // On a token of the selection: the menu is for all of them; else just this one.
      if (!this.selection.has(hit.t.id)) this.select(hit.t.id);
      this.openTokenMenu({ id: hit.t.id, x: e.clientX, y: e.clientY });
      return true;
    }
    const door = this.doorAt(place, gx, gy);
    const dd = door ? door.sec.it.levels[door.sec.level].doors[door.k] : null;
    if (door && dd?.lock) {
      // An unlocked, shut door locks again (a secret one once found; right click again hides it).
      const st = this.door(door.sec.doorLoc, door.k);
      if (st.unlocked && !st.open && (dd.kind !== 'secret' || st.found)) {
        this.dispatch({ t: 'door', key: `${door.sec.doorLoc}#${door.k}`, state: { ...st, unlocked: false } });
        return true;
      }
    }
    // On the surface by a secret site's mouth: the players learn of it (or forget it again).
    if (!place.it && !place.sewers) {
      const near = this.secretSites().find((f) => Math.hypot(f.x - wx, f.y - wy) <= 20);
      if (near?.site) {
        this.revealSecret(near.site, !fallCaveFound(this.state, near.site));
        return true;
      }
    }
    if (door && dd?.kind === 'secret') {
      const st = this.door(door.sec.doorLoc, door.k);
      this.dispatch({ t: 'door', key: `${door.sec.doorLoc}#${door.k}`, state: { ...st, found: !st.found, open: st.found ? false : st.open } });
      return true;
    }
    // On a hidden hazard (a trap, a sinkhole): the players see it (or not again).
    const hazard = this.hazardAt(place, gx, gy, wx, wy);
    if (hazard) {
      this.revealHazard(hazard, !this.state.doors[hazard]?.found);
      return true;
    }
    const shape = Object.values(this.state.shapes)
      .filter((s) => s.loc === place.loc)
      .reverse()
      .find((s) => shapeHas(s, gx, gy));
    if (shape) {
      this.dispatch({ t: 'unshape', id: shape.id });
      return true;
    }
    return false;
  }

  private ping(loc: string, x: number, y: number) {
    this.pings.push({ loc, x, y, t: performance.now(), color: this.role === 'dm' ? PING_DM : PING_PLAYER });
    this.channel.send({ t: 'ping', loc, x, y });
  }

  private sendRuler(force: boolean) {
    const now = performance.now();
    if (!force && now - this.lastRulerSend < 60) return;
    this.lastRulerSend = now;
    this.channel.send({ t: 'ruler', ruler: this.ruler });
  }

  /** The token under a world point that can be picked up: here, outside the building in
   * view, or (the DM's markers on the street) inside a building. */
  private tokenAt(wx: number, wy: number): ShownToken | null {
    // A PC's pin zoomed out: by its size on screen.
    const pin = this.layer.pinAt(wx, wy);
    if (pin?.ids.length === 1) {
      const s = this.tokensInView().find((s) => s.t.id === pin.ids[0]);
      if (s) return s;
    }
    let best: ShownToken | null = null;
    let bestD = Infinity;
    for (const s of this.tokensInView()) {
      const [gx, gy] = s.place.toGrid(wx, wy);
      const d = Math.hypot(s.t.x - gx, s.t.y - gy);
      // Here first, at the same distance (then those outside, then markers of those inside).
      const rank = d + (s.where === 'here' ? 0 : s.where === 'outside' ? 0.01 : 0.02);
      if (d <= Math.max(0.5, s.t.size / 2) && rank < bestD) [best, bestD] = [s, rank];
    }
    return best;
  }

  /** The door near a grid point (inside): its square edge's middle, or the door as drawn (on a
   * curved or slanted wall); and the section it is in. */
  private doorAt(place: Place, gx: number, gy: number): { k: number; sec: Section } | null {
    const sec = this.sectionAt(place, gx, gy);
    if (!sec) return null;
    const doors = sec.it.levels[sec.level]?.doors ?? [];
    const drawn = sec.it.levels[sec.level] ? drawnDoorsOf(sec.it, sec.level) : null;
    const [x, y] = [gx - sec.ox, gy - sec.oy];
    // (From a point to a segment.)
    const toSeg = (a: [number, number], b: [number, number]) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / Math.max(dx * dx + dy * dy, 1e-9)));
      return Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y);
    };
    let best = -1;
    let bestD = 0.5;
    doors.forEach((d, k) => {
      const m = drawn?.[k];
      const dist = Math.min(Math.hypot((d.a[0] + d.b[0]) / 2 - x, (d.a[1] + d.b[1]) / 2 - y), m?.moved ? toSeg(m.a, m.b) : Infinity);
      if (dist < bestD) [best, bestD] = [k, dist];
    });
    return best >= 0 ? { k: best, sec } : null;
  }

  /** Reveal or hide the room under a point, with its walls (in the sewers, within its section). */
  private fogRoom(place: Place, gx: number, gy: number, reveal: boolean) {
    const sec = this.sectionAt(place, gx, gy);
    if (!sec) return;
    const { it, ox, oy } = sec;
    const lv = it.levels[sec.level];
    const { nx, ny } = it;
    const [i, j] = [Math.floor(gx) - ox, Math.floor(gy) - oy];
    if (i < 0 || j < 0 || i >= nx || j >= ny) return;
    const room = lv.cells[j * nx + i];
    if (room < 0) return;
    // (A building's with a ring of squares round its grid: its walls as drawn can stand beyond it.)
    const m = place.it ? 1 : 0;
    const [w, h] = [nx + 2 * m, ny + 2 * m];
    const cell = (a: number, b: number) => (a >= 0 && b >= 0 && a < nx && b < ny ? lv.cells[b * nx + a] : -1);
    const bits = new Uint8Array(w * h);
    for (let k = 0; k < w * h; k++) {
      const [a, b] = [(k % w) - m, Math.floor(k / w) - m];
      if (cell(a, b) === room) {
        bits[k] = 1;
        continue;
      }
      if (cell(a, b) >= 0 || !reveal) continue;
      // Rock or outside next to the room: its wall.
      for (let dy = -1; dy <= 1 && !bits[k]; dy++) for (let dx = -1; dx <= 1; dx++) if (cell(a + dx, b + dy) === room) bits[k] = 1;
    }
    this.dispatch({ t: 'fogbits', loc: place.loc, reveal, x0: ox - m, y0: oy - m, w, h, bits });
  }

  // ---------------------------------------------------------------------------------------
  // Taking tokens along.

  /**
   * The DM went from one place to another: the selected tokens that were there come along.
   * Through a way (a door, stairs, a grate, a trapdoor, an entrance clicked on the map) they
   * gather round where it comes out; up or down a floor of the same building (the levels
   * list) each keeps its spot; otherwise they gather at the nearest way in or out. Returns how
   * many came.
   */
  private carry(from: Place, to: Place): number {
    const going = [...this.selection].map((id) => this.state.tokens[id]).filter((t): t is Token => !!t && t.loc === from.loc);
    if (!going.length) return 0;
    const now = performance.now();
    const way = this.view.lastWay && now - this.view.lastWay.t < 4000 ? this.view.lastWay : null;
    const same = siteOf(from.loc) === siteOf(to.loc);
    const grid = this.gridOf(to);
    const taken = new Set(Object.values(this.state.tokens).filter((t) => t.loc === to.loc && !this.selection.has(t.id)).map((t) => `${Math.floor(t.x)},${Math.floor(t.y)}`));
    const place = (t: Token, sq: [number, number]) => {
      const [x, y] = snap(sq[0] + 0.5, sq[1] + 0.5, t.size);
      this.dispatch({ t: 'token', token: { ...t, loc: to.loc, x, y } });
    };
    if (same && !way) {
      for (const t of going) {
        const [gx, gy] = to.toGrid(...from.toWorld(t.x, t.y));
        const [sq] = gather(grid, [Math.floor(gx), Math.floor(gy)], 1, taken);
        taken.add(`${sq[0]},${sq[1]}`);
        place(t, sq);
      }
    } else {
      let at: [number, number];
      if (way?.kind === 'site' && this.view.lastArrival && now - this.view.lastArrival.t < 4000) at = this.view.lastArrival.at;
      else if (way && (same || !to.it)) at = way.at;
      else if (!to.it && !to.sewers) at = nearest(this.exitsOf(from), way?.at ?? [this.view.cam.cx, this.view.cam.cy]) ?? [this.view.cam.cx, this.view.cam.cy];
      else at = nearest(this.entriesOf(to), way?.at ?? [this.view.cam.cx, this.view.cam.cy]) ?? way?.at ?? [this.view.cam.cx, this.view.cam.cy];
      const [gx, gy] = to.toGrid(...at);
      gather(grid, [Math.floor(gx), Math.floor(gy)], going.length, taken).forEach((sq, k) => place(going[k], sq));
    }
    this.selection.clear();
    for (const t of going) this.selection.add(t.id);
    this.onChange();
    return going.length;
  }

  /** Ways in from the street to a place (world ft): its ways up to the surface and its front
   * and back doors (inside them). */
  private entriesOf(to: Place): [number, number][] {
    if (to.sewers) return this.exitsOfSewers(to.sewers);
    const it = to.it;
    if (!it) return [];
    const lv = it.levels[to.level];
    const out: [number, number][] = lv.furniture.filter((f) => f.kind === 'exit').map((f) => to.toWorld(f.x + 0.5, f.y + 0.5));
    for (const d of lv.doors) {
      // (An arch to the outside: a carriage arch, not a gap a cave-in broke between rooms underground.)
      if (d.kind !== 'front' && d.kind !== 'back' && !(d.kind === 'arch' && d.rooms.includes(-1))) continue;
      const [ox, oy] = this.outsideOf(it, to.level, d);
      const [mx, my] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
      out.push(to.toWorld(mx * 2 - ox, my * 2 - oy));
    }
    return out;
  }

  /** Ways out to the street from a place (world ft): its ways up and the street outside its
   * front and back doors. */
  private exitsOf(from: Place): [number, number][] {
    if (from.sewers) return this.sewerExits;
    const it = from.it;
    if (!it) return [];
    // Whichever floor the DM left from, the ways out are on the ground floor.
    const level = it.entry_level;
    const lv = it.levels[level];
    const ground = interiorPlace(it, level, null);
    const out: [number, number][] = lv.furniture.filter((f) => f.kind === 'exit').map((f) => ground.toWorld(f.x + 0.5, f.y + 0.5));
    for (const d of lv.doors) if (d.kind === 'front' || d.kind === 'back' || (d.kind === 'arch' && d.rooms.includes(-1))) out.push(ground.toWorld(...this.outsideOf(it, level, d)));
    return out;
  }

  /** The sewers' ways up to the street in the sections round the view (world ft). */
  private exitsOfSewers(sewers: Sewers): [number, number][] {
    const out: [number, number][] = [];
    const [cx, cy] = [this.view.cam.cx, this.view.cam.cy];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const layer = sewers.layerAt(cx + dx * 480, cy + dy * 480);
        if (!layer) continue;
        const it = layer.interior;
        for (const f of it.levels[it.entry_level].furniture) if (f.kind === 'exit') out.push(layer.toWorld(f.x + 0.5, f.y + 0.5));
      }
    }
    return out;
  }

  /** The middle of the square outside a door in a building's outer wall (grid units). */
  private outsideOf(it: Interior, level: number, d: Interior['levels'][number]['doors'][number]): [number, number] {
    const [mx, my] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
    const [nx, ny] = d.a[0] === d.b[0] ? [1, 0] : [0, 1];
    const s = onFloor(it, level, mx + nx * 0.5, my + ny * 0.5) ? -1 : 1;
    return [mx + nx * 0.5 * s, my + ny * 0.5 * s];
  }

  // ---------------------------------------------------------------------------------------
  // Every frame.

  private frame(now: number) {
    if (this.pings.length) this.pings = this.pings.filter((p) => now - p.t < 1700);
    if (this.menuCam) {
      const cam = this.view.cam;
      const [cx, cy, zoom] = this.menuCam;
      if (cam.cx !== cx || cam.cy !== cy || cam.zoom !== zoom) this.closeTokenMenu();
    }
    const place = this.place;
    const loc = place?.loc ?? '';
    if (this.role === 'dm') {
      if (loc !== this.lastLoc) {
        this.lastLoc = loc;
        // The selected tokens come along; any others are let go.
        const carried = this.prevPlace && place ? this.carry(this.prevPlace, place) : 0;
        if (!carried) this.selection.clear();
        // (The place left keeps its vision with the others, if they still look there.)
        const v = this.vision;
        if (v && v.loc !== loc && this.othersSee(v.loc, loc)) {
          this.otherVisions.set(v.loc, { sig: this.visionSig, vision: v });
          this.vision = null;
        }
        this.visionDirty = this.followDirty = true;
        this.channel.send({ t: 'scene', scene: this.scene });
        this.onChange();
      }
      if (this.view.places !== this.sentPlaces) {
        this.sentPlaces = this.view.places;
        this.channel.send({ t: 'places', on: this.view.places });
      }
      if (this.on && (this.follow || this.lock) && now - this.camAt > 50) {
        this.camAt = now;
        this.sendCamera();
      }
      try {
        this.updateVision(now, place);
        this.updateFollowVision(now, place);
      } catch (err) {
        // (Not the render loop's end: said once, and the next frame goes on.)
        if (!this.visionFailed) console.error('vision failed', err);
        this.visionFailed = true;
      }
      // Where the sewers come up to the street, round the view (they are gone once left).
      if (place?.sewers && now - this.sewerExitsAt > 500) {
        this.sewerExitsAt = now;
        this.sewerExits = this.exitsOfSewers(place.sewers);
      }
      this.prevPlace = place;
    } else {
      // Following: not there yet (the world or the building still loading): try again now and then.
      const a = this.followTarget ? this.aim : null;
      if (a && !a.ready && !this.going && now - this.aimTried > 400) {
        this.aimTried = now;
        this.aimAt();
      }
      this.followCamera();
      // (The window's bar: Find and Ping depend on the place shown, the seat and the DM's hold.)
      const b = this.barSig;
      const hold = this.camTarget ? (this.camTarget.lock ? 'lock' : 'follow') : '';
      const seat = this.channel.seat ?? null;
      const target = this.followTarget ?? null;
      if (b[0] !== loc || b[1] !== seat || b[2] !== hold || b[3] !== target) {
        [b[0], b[1], b[2], b[3]] = [loc, seat, hold, target];
        this.onChange();
      }
      const labels = this.view.labels;
      if (labels && labels.conceal !== this.concealFn) labels.conceal = this.concealFn;
    }
    this.syncSecretCaves();
    this.releaseHeldScene();
    this.layer.update(now);
    // (After the tokens are placed for this frame, so the button sits where they are drawn.)
    if (this.role === 'dm') this.updateAnchor(now);
  }

  /** DM: the "⋯" button's place, sent when it changes. Worked out again only when a token moved
   * on screen or the canvas did (every frame with a selection, this must cost next to nothing). */
  private updateAnchor(now: number) {
    let show = false;
    if (this.on && this.selection.size) {
      const cam = this.view.cam;
      const c = this.anchorCam;
      if (cam.cx !== c[0] || cam.cy !== c[1] || cam.zoom !== c[2] || cam.turn !== c[3]) {
        c[0] = cam.cx;
        c[1] = cam.cy;
        c[2] = cam.zoom;
        c[3] = cam.turn;
        this.anchorMoved = now;
      }
      // (Shown once the map has settled for a moment and nothing presses on it.)
      show = now - this.anchorMoved >= 150 && !this.press && !this.dragging.size && !this.menuCam && !this.view.pointerDown;
    }
    let box: [number, number, number, number] | null = null;
    if (show) {
      const key = this.layer.drawKey;
      const rect = this.view.canvasRect;
      if (key === this.anchorKey && rect === this.anchorRect) return;
      this.anchorKey = key;
      this.anchorRect = rect;
      const b = this.layer.selectionBox(this.selection);
      // (Whole px: a token easing onto its square stops sending once it is there to the pixel.)
      if (b) box = [Math.round(b[0]), Math.round(b[1]), Math.round(b[2]), Math.round(b[3])];
    } else this.anchorKey = NaN;
    const a = this.anchorSent;
    if (a === box || (a && box && a[0] === box[0] && a[1] === box[1] && a[2] === box[2] && a[3] === box[3])) return;
    this.anchorSent = box;
    this.onTokenAnchor(box);
  }

  /** Work out what the characters see (when something that matters changed). */
  private updateVision(now: number, place: Place | null) {
    if (!this.on || !place) return;
    const s = this.state;
    const settings = settingsOf(s, place.loc);
    const mode = sightOf(settings);
    if (!mode) {
      // (None here: the players drop this location's, and keep the others'.)
      if (this.vision) {
        const old = this.vision.loc;
        this.vision = null;
        this.channel.send({ t: 'vision', vision: null, loc: old });
      }
      return;
    }
    // On the surface, battlemap chunks arriving show more of what blocks sight (sight stops
    // where nothing is loaded; chunks dropped when zoomed out don't take sight away).
    const chunks = place.sewers ? place.sewers.loaded : place.it ? -1 : (this.view.battle?.stats.chunks ?? 0);
    if (chunks > this.visionChunks) this.visionDirty = true;
    this.visionChunks = chunks;
    if (!this.visionDirty || now - this.visionAt < (this.dragging.size ? 120 : 60)) return;
    this.visionAt = now;
    // (No grid yet: as `gridOf` gives none.)
    if (!place.it && !place.sewers && !this.view.battle) return;
    const radius = mode === 'radius';
    // (Hidden tokens' light and sight left out: the DM's view shows what the players get.)
    const here = Object.values(s.tokens).filter((t) => t.loc === place.loc && !t.hidden);
    const dark = settings.dark && !radius;
    const pick = here.find((t) => this.selection.has(t.id) && t.vision) ?? here.find((t) => t.vision);
    const toks = here.filter(seesOrLights);
    const chunkKey = place.sewers ? `s${place.sewers.loaded}.${this.geomId(place.sewers)}` : place.it ? `${this.geomId(place.it)}` : this.surfaceChunks(toks).join(':');
    const sig = this.sigOf(place.loc, mode, dark, chunkKey, toks, pick);
    // (Arrived where the other places' vision is current: that one, as it is.)
    const other = this.otherVisions.get(place.loc);
    if (other?.sig === sig) {
      this.visionDirty = false;
      this.otherVisions.delete(place.loc);
      this.vision = other.vision;
      this.visionSig = sig;
      this.channel.send({ t: 'vision', vision: this.vision });
      return;
    }
    const grid = this.gridOf(place);
    if (!grid) return;
    this.visionDirty = false;
    const eyes = eyesOf(here);
    const lights: Eye[] = radius ? [] : [...this.lavaOf(place, eyes, dark), ...here.filter((t) => (t.light ?? 0) > 0).map((t) => ({ x: t.x, y: t.y, above: 5, range: t.light! }))];
    const v = computeVision(grid, eyes, lights, dark, pick ? [pick.x, pick.y] : undefined, radius);
    if (!radius && place.it && !place.sewers && v.w) showNiches(place.it.levels[place.level], place.it.nx, place.it.ny, v);
    this.vision = { loc: place.loc, x0: v.x0, y0: v.y0, w: v.w, h: v.h, bits: v.bits };
    this.visionSig = sig;
    this.channel.send({ t: 'vision', vision: this.vision });
    // What they have seen, they know: it stays clear (dimmed under fog) once out of sight.
    if (v.w && revealsNew(s, place.loc, v.x0, v.y0, v.w, v.h, v.bits)) {
      this.dispatch({ t: 'fogbits', loc: place.loc, reveal: true, x0: v.x0, y0: v.y0, w: v.w, h: v.h, bits: v.bits });
    }
  }

  /** A location's tokens a vision is worked out from (`seesOrLights`, not hidden). */
  private sightTokens(loc: string): Token[] {
    return Object.values(this.state.tokens).filter((t) => t.loc === loc && !t.hidden && seesOrLights(t));
  }

  /** What a location's vision is worked out from: the same signature, the same vision. `toks`: its
   * `sightTokens`; `ref`: the eye kept to where they stand far apart (`computeVision`'s `near`). */
  private readonly geomIds = new WeakMap<object, number>();
  private geomSeq = 0;
  /** A number for this interior or sewer object, new when the place is rebuilt (an edited site). */
  private geomId(o: object | null | undefined): number {
    if (!o) return 0;
    let n = this.geomIds.get(o);
    if (!n) this.geomIds.set(o, (n = ++this.geomSeq));
    return n;
  }

  private sigOf(loc: string, mode: string, dark: boolean, chunkKey: string, toks: Token[], ref: Token | undefined): string {
    const eyes = toks.map((t) => `${t.x},${t.y},${t.size},${t.vision ? 1 : 0},${t.sight ?? ''},${t.light ?? 0}`).join(';');
    return `${mode}|${dark}|${this.doorChanges.get(loc) ?? 0}|${chunkKey}|${ref ? `${ref.x},${ref.y}` : ''}|${eyes}`;
  }

  /** The battlemap chunks loaded where these surface tokens see (sight with lava's reach, as
   * `lavaOf`, and light; squares): how many, and the newest's `n`. */
  private surfaceChunks(toks: Token[]): [number, number] {
    const b = this.view.battle;
    if (!b) return [0, 0];
    let [i0, j0, i1, j1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const t of toks) {
      const r = Math.max(t.kind === 'character' && t.vision ? sightSquares(t) + 16 : 0, t.light ?? 0) + t.size + 1;
      [i0, j0, i1, j1] = [Math.min(i0, t.x - r), Math.min(j0, t.y - r), Math.max(i1, t.x + r), Math.max(j1, t.y + r)];
    }
    return Number.isFinite(i0 + j0 + i1 + j1) ? b.chunksIn(i0, j0, i1, j1) : [0, 0];
  }

  /** DM: whether the players' view still needs `loc`'s vision with the DM in `here` (as
   * `updateFollowVision` picks them). */
  private othersSee(loc: string, here: string): boolean {
    if (loc.startsWith('w:') || !sightOf(settingsOf(this.state, loc))) return false;
    if (followed(this.state, this.followTarget ?? 'party', here)?.loc === loc) return true;
    return Object.values(this.state.tokens).some((t) => t.loc === loc && t.kind === 'character' && t.vision && !t.hidden);
  }

  /**
   * What the characters see in other locations than the DM's: where the players' view follows a
   * token or the party, and where characters with sight stand (the party split, or the DM looking
   * elsewhere). Worked out again when their tokens, doors or settings changed, or more of the
   * surface's battlemap came in, as `updateVision` does, so the players' window has it. Where a
   * grid can't be built here (the sewers, the surface with no battlemap), the last stays.
   */
  private updateFollowVision(now: number, place: Place | null) {
    if (!this.on || !place) return;
    const b = this.view.battle;
    const made = b?.made ?? 0;
    if (!this.followDirty && !(this.followSurface && (made !== this.followMade || b !== this.followBattle))) return;
    if (now - this.followVisionAt < 120) return;
    this.followVisionAt = now;
    const s = this.state;
    if (!this.followDirty && b === this.followBattle) {
      // (Only battlemap chunks came or went: looked at again if a new one is where the surface's
      // characters see; those panned past elsewhere, or dropped, change nothing.)
      this.followMade = made;
      if (this.surfaceChunks(this.sightTokens('surface'))[1] <= this.followNewest) return;
    }
    if (b !== this.followBattle) this.followNewest = 0;
    this.followMade = made;
    this.followBattle = b;
    this.followDirty = this.followSurface = false;
    const locs = new Set<string>();
    const f = followed(s, this.followTarget ?? 'party', place.loc);
    if (f) locs.add(f.loc);
    for (const t of Object.values(s.tokens)) if (t.kind === 'character' && t.vision && !t.hidden) locs.add(t.loc);
    locs.delete(place.loc);
    // (A location dropped: the players lose its sight too, unless it is the one `updateVision` covers.)
    const drop = (loc: string) => {
      this.otherVisions.delete(loc);
      if (loc !== place.loc) this.channel.send({ t: 'vision', vision: null, loc });
    };
    for (const loc of [...this.otherVisions.keys()]) if (!locs.has(loc)) drop(loc);
    for (const loc of locs) {
      // (Sight off there: what was sent stays in their window, unused; sent again once it is back on.)
      const settings = settingsOf(s, loc);
      const mode = sightOf(settings);
      if (!mode || loc.startsWith('w:')) {
        if (this.otherVisions.has(loc)) drop(loc);
        continue;
      }
      // (An interior still being fetched: looked at again once it is in, `fetchInterior`.)
      const tp = this.placeOf(loc);
      if (!tp) continue;
      const surface = loc === 'surface';
      const here = this.sightTokens(loc);
      let chunkKey = String(this.geomId(tp.sewers ?? tp.it));
      if (surface) {
        this.followSurface = true;
        const [n, newest] = this.surfaceChunks(here);
        if (!n) continue;
        this.followNewest = newest;
        chunkKey = `${n}:${newest}`;
      }
      const radius = mode === 'radius';
      const dark = settings.dark && !radius;
      const sig = this.sigOf(loc, mode, dark, chunkKey, here, here.find((t) => t.kind === 'character' && t.vision));
      if (this.otherVisions.get(loc)?.sig === sig) continue;
      const grid = this.gridOf(tp);
      if (!grid) continue;
      const eyes = eyesOf(here);
      const lights: Eye[] = radius ? [] : [...this.lavaOf(tp, eyes, dark), ...here.filter((t) => (t.light ?? 0) > 0).map((t) => ({ x: t.x, y: t.y, above: 5, range: t.light! }))];
      const v = computeVision(grid, eyes, lights, dark, undefined, radius);
      if (!radius && tp.it && v.w) showNiches(tp.it.levels[tp.level], tp.it.nx, tp.it.ny, v);
      const vision = { loc, x0: v.x0, y0: v.y0, w: v.w, h: v.h, bits: v.bits };
      this.otherVisions.set(loc, { sig, vision });
      this.channel.send({ t: 'vision', vision });
      if (v.w && revealsNew(s, loc, v.x0, v.y0, v.w, v.h, v.bits)) {
        this.dispatch({ t: 'fogbits', loc, reveal: true, x0: v.x0, y0: v.y0, w: v.w, h: v.h, bits: v.bits });
      }
    }
  }

  /**
   * Players' window: labels of businesses and places of interest show only while the DM shows
   * place pins, and then only where the players can see (in sight with line of sight on; else
   * revealed under fog; else anywhere).
   */
  private conceal(f: Feature, path?: [number, number][], area = false): boolean {
    if (f.secret && !this.secretShown(f)) return true;
    if (this.on && this.state.hexMode === 'crawl' && this.hexHidden(f, path, area)) return true;
    if (!POI_KINDS.has(f.kind) && !f.id.startsWith('c:')) return false;
    if (!this.dmPlaces) return true;
    if (!this.on) return false;
    const surface = settingsOf(this.state, 'surface');
    const sight = sightOf(surface);
    if (!sight && !surface.fog) return false;
    // A building's pin is at its middle, which sight never reaches (walls stop it): any
    // square of the building or just round it will do.
    const size = this.view.labels?.placeHit(f.id)?.size_ft ?? 20;
    const r = Math.min(8, Math.max(1, size / 10 + 1));
    const [ci, cj] = [f.x / 5, f.y / 5];
    const surfaceVision = this.visionOf('surface');
    const known = (i: number, j: number) => (sight ? !!surfaceVision && bitAt(surfaceVision, i, j) : revealed(this.state, 'surface', i, j));
    for (let j = Math.floor(cj - r); j <= Math.floor(cj + r); j++) {
      for (let i = Math.floor(ci - r); i <= Math.floor(ci + r); i++) {
        if ((i + 0.5 - ci) ** 2 + (j + 0.5 - cj) ** 2 <= r * r && known(i, j)) return false;
      }
    }
    return true;
  }

  /** Players' window, crawling: a label reaching into a hex not explored: its anchor's hex, or
   * for a curved label points along its line, for an area's (a region, a range, a sea) points
   * across its extent. Kept per feature until the hexes change. */
  private hexHidden(f: Feature, path?: [number, number][], area = false): boolean {
    let hide = this.hexHides.get(f.id);
    if (hide === undefined) {
      const fr = this.hexFrame;
      const out = (x: number, y: number) => {
        const [c, r] = hexAt(fr, x, y);
        return !this.hexShown.explored(hexKey(c, r));
      };
      hide = out(f.x, f.y);
      if (!hide && path && path.length > 1) {
        // (Evenly along the line, by length.)
        let len = 0;
        for (let k = 1; k < path.length; k++) len += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]);
        // (Every third of a hex, so a lone hex the line crosses is caught; asked once per change.)
        const n = Math.min(240, Math.max(4, Math.ceil(len / (fr.s / 3))));
        let [k, done] = [1, 0];
        for (let i = 0; i <= n && !hide; i++) {
          const want = (len * i) / n;
          for (;;) {
            const seg = Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]);
            if (done + seg >= want || k === path.length - 1) {
              const t = seg > 0 ? Math.min(1, (want - done) / seg) : 0;
              hide = out(path[k - 1][0] + (path[k][0] - path[k - 1][0]) * t, path[k - 1][1] + (path[k][1] - path[k - 1][1]) * t);
              break;
            }
            done += seg;
            k++;
          }
        }
      } else if (!hide && area && AREA_KINDS.has(f.kind) && f.extent_ft > fr.s * 0.3) {
        // (A lattice along its direction and a little across it, every third of a hex.)
        const [ux, uy] = [Math.cos(f.angle), Math.sin(f.angle)];
        const e = f.extent_ft;
        const na = Math.min(40, Math.max(4, Math.ceil(e / (fr.s / 3))));
        const nb = Math.min(12, Math.max(2, Math.ceil((0.4 * e) / (fr.s / 3))));
        for (let i = 0; i <= na && !hide; i++) {
          const a = i / na - 0.5;
          for (let j = 0; j <= nb && !hide; j++) {
            const b = (j / nb - 0.5) * 0.4;
            hide = out(f.x + (ux * a - uy * b) * e, f.y + (uy * a + ux * b) * e);
          }
        }
      }
      this.hexHides.set(f.id, hide);
    }
    return hide;
  }

  // ---------------------------------------------------------------------------------------
  // The player window's side.

  /** Say hello to the DM's window (it answers with everything). */
  connect() {
    // (A socket opening and the window starting both ask: once.)
    // (A socket not yet joined drops what is sent: that is no hello made, and none counts for the dedupe.)
    if (!this.channel.open) return;
    const now = performance.now();
    if (this.channel.remote && now - this.lastHello < 1500) return;
    this.lastHello = now;
    this.channel.send({ t: 'hello' });
  }
  private lastHello = -1e9;

  /** DM: a seat's windows come and go (from `hello`, `alive` and `bye` in the room's envelopes). */
  private seen(from: From, m: Msg) {
    const id = from.player!;
    let s = this.seats.get(id);
    if (!s) this.seats.set(id, (s = { name: from.name ?? '', peers: new Set() }));
    if (from.name) s.name = from.name;
    if (m.t === 'bye') s.peers.delete(from.peer);
    else if (m.t === 'hello' || m.t === 'alive') s.peers.add(from.peer);
  }

  /** DM: drop the players' windows over a socket not heard from for a while (no goodbye came). */
  private dropQuiet() {
    const now = performance.now();
    let dropped = false;
    for (const [peer, t] of this.peers) {
      if (peer !== 'local' && now - t > 35_000) {
        dropped = this.peers.delete(peer) || dropped;
        for (const s of this.seats.values()) s.peers.delete(peer);
      }
    }
    if (dropped) this.onChange();
  }

  /** Players' window over a socket: pictures this browser lacks are asked of the DM. */
  private readonly asked = new Map<string, ((data: string | null) => void)[]>();
  private pictureAsker() {
    const ask = (id: string) =>
      new Promise<Blob | null>((resolve) => {
        const waiting = this.asked.get(id);
        const done = async (data: string | null) => {
          try {
            resolve(data ? await (await fetch(data)).blob() : null);
          } catch {
            resolve(null);
          }
        };
        if (waiting) waiting.push((d) => void done(d));
        else {
          this.asked.set(id, [(d) => void done(d)]);
          this.channel.send({ t: 'picture?', id });
          setTimeout(() => this.answered(id, null), 20_000);
        }
      });
    setPictureSource(async (id) => {
      const blob = await ask(id);
      if (blob) await putImage(blob, id).catch(() => {});
      return blob;
    }, async (id) => {
      const blob = await ask(id);
      if (blob) await keepAsset(id, blob);
      return blob;
    });
  }
  private answered(id: string, data: string | null) {
    const w = this.asked.get(id);
    if (!w) return;
    this.asked.delete(id);
    for (const f of w) f(data);
  }

  /** DM: whether players may have this picture: a token's that is not hidden, or one the players' world
   * file refers to. */
  private mayShowPicture(id: string): boolean {
    if (Object.values(this.state.tokens).some((t) => !t.hidden && t.image === id)) return true;
    if (!this.world) return false;
    if (this.worldText?.[0] !== this.world) this.worldText = [this.world, JSON.stringify(this.world)];
    return this.worldText[1].includes(JSON.stringify(id));
  }
  private worldText: [WorldFile, string] | null = null;

  /** DM: a picture a players' window asks for (a token's, or a world asset). */
  private async sendPicture(id: string, to?: string) {
    let blob: Blob | null = null;
    try {
      blob = id.startsWith('img-') ? await getImage(id) : ((await getAsset(id))?.blob ?? null);
    } catch {
      blob = null;
    }
    let data: string | null = null;
    if (blob && blob.size <= MAX_PICTURE_BYTES) {
      data = await new Promise<string | null>((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => resolve(null);
        r.readAsDataURL(blob!);
      });
    }
    this.channel.send({ t: 'picture', id, data, ...(to ? { to } : {}) });
  }

  /** Messages are handled in the order they came: a snapshot takes seconds to apply (the world is
   * drawn anew), and what follows it must not be overtaken by it. Pictures bypass the line (the
   * snapshot itself may be waiting for one); the DM's window handles all at once. */
  private inbox: Promise<void> = Promise.resolve();
  private arrived(m: Msg, from: From) {
    if (this.role === 'dm' || m.t === 'picture') {
      void this.receive(m, from);
      return;
    }
    this.inbox = this.inbox.then(() => this.receive(m, from)).catch((e) => console.error('play message', m.t, e));
  }

  /** DM: a local players' window's move of a token, as an op on the DM's copy, or null when it
   * isn't allowed (not a visible PC, or anything but x/y changed). */
  private localMove(was: Token, t: Token): Op | null {
    if (!t || typeof t !== 'object' || was.hidden || was.kind !== 'character' || roleOf(was) !== 'pc') return null;
    if (typeof t.x !== 'number' || typeof t.y !== 'number' || !Number.isFinite(t.x) || !Number.isFinite(t.y)) return null;
    if (!sameButXY(was, t)) return null;
    const [x, y] = snap(t.x, t.y, was.size);
    return { t: 'token', token: { ...was, x, y } };
  }

  /** Local players' window: whether a DM's op only echoes a move of a token it is moving, or
   * dropped a moment ago (nothing but x/y differs): it waits, so the token doesn't jump back. */
  private localEcho(t: Token): boolean {
    if (!(this.channel instanceof PlayChannel)) return false;
    const d = this.droppedAt;
    const held = this.owned?.id === t.id || (!!d && d.id === t.id && performance.now() - d.at < 400);
    const mine = this.state.tokens[t.id];
    return held && !!mine && sameButXY(mine, t);
  }

  /** Local players' window: the DM changed the token being dragged (hidden, edited, moved
   * elsewhere): the drag keeps its x/y, or ends when the token left the place or was hidden. */
  private keepDrag(before: Token | undefined) {
    const t = this.owned && this.state.tokens[this.owned.id];
    if (!t || !before || before.id !== t.id) return;
    if (t.hidden || t.loc !== before.loc) {
      this.owned = null;
      this.press = null;
      this.dragging.clear();
      this.onChange();
    } else [t.x, t.y] = [before.x, before.y];
  }

  /** Players' window over a room: the last op in the snapshot it applied last. */
  private snapSeq = -1;

  private async receive(m: Msg, from: From) {
    if (m.t === 'ack') {
      // (The room, or for a local window the DM, refused this end's move of a token: it holds this one.)
      if (m.token && (this.role === 'dm' ? from.peer !== 'local' : from.role === 'dm')) {
        this.applyOp({ t: 'token', token: m.token });
        if (this.role === 'dm') {
          this.state.changed = Date.now();
          this.scheduleSave();
        } else this.onNotify('Can’t move there');
        this.onChange();
      }
      return;
    }
    if (this.role === 'dm') {
      if (from.player) this.seen(from, m);
      if (m.t === 'op' && from.player && typeof from.seq === 'number' && m.op.t === 'meta' && typeof m.op.token === 'string') {
        // (A player's extension data on its token, as the room checked it.)
        this.applyOp(m.op);
        this.state.changed = Date.now();
        this.scheduleSave();
        this.onChange();
        return;
      }
      if (m.t === 'ext') {
        this.extHeard(m, from);
        return;
      }
      if (m.t === 'op' && from.player && typeof from.seq === 'number' && m.op.t === 'token') {
        // (A player's move of the token it was given, as the room checked and numbered it.)
        this.applyOp(m.op);
        this.state.changed = Date.now();
        this.partyExplores([m.op.token]);
        this.scheduleSave();
        this.onChange();
        return;
      }
      if (m.t === 'op' && m.op.t === 'token' && from.role === 'player' && from.peer === 'local' && !from.player) {
        // (The local players' window moved a PC: only its x/y are taken, onto the DM's own copy.)
        const was = this.state.tokens[m.op.token?.id];
        const op = was && this.localMove(was, m.op.token);
        if (op) this.dispatch(op);
        else if (was) this.links?.sendLocal({ t: 'ack', id: was.id, token: { ...was } });
        return;
      }
      if (m.t === 'hello' && from.peer === 'roomd') {
        // (The room's server wants a fresh snapshot to compact its log with: it is no player.)
        this.snapshot(true);
      } else if (m.t === 'hello' || (m.t === 'alive' && !this.peers.has(from.peer))) {
        this.peers.set(from.peer, performance.now());
        // (Over a room the server answers a player's hello itself, from its snapshot and log: a
        // snapshot from here would go to every player. A local window has only this one.)
        if (from.peer === 'local') this.snapshot();
        this.onChange();
      } else if (m.t === 'alive') {
        this.peers.set(from.peer, performance.now());
      } else if (m.t === 'bye') {
        this.peers.delete(from.peer);
        this.onChange();
      } else if (m.t === 'ping') {
        this.pings.push({ loc: m.loc, x: m.x, y: m.y, t: performance.now(), color: PING_PLAYER });
      } else if (m.t === 'ruler') {
        // (A player's ruler: shown here; a clear from the player takes down only that one.)
        if (m.ruler) {
          this.ruler = m.ruler;
          this.peerRuler = true;
        } else if (this.peerRuler) {
          this.ruler = null;
          this.peerRuler = false;
        }
        this.onChange();
      } else if (m.t === 'picture?' && typeof m.id === 'string') {
        if (from.peer === 'local' || this.mayShowPicture(m.id)) void this.sendPicture(m.id, from.peer === 'local' ? undefined : from.peer);
      }
      return;
    }
    switch (m.t) {
      case 'snapshot': {
        // (Over a room: what is in the snapshot needs no op's replay.)
        this.snapSeq = from.seq ?? -1;
        const before = this.fogKeys();
        await this.onWorld(m.world);
        // (Another world's labels: asked again in its hexes.)
        this.hexHides.clear();
        this.state = normalize(m.state);
        this.layer.fogChanged([...before, ...this.fogKeys()]);
        this.vision = m.vision;
        this.visions.clear();
        for (const v of Object.values(m.visions ?? {})) this.visions.set(v.loc, v);
        if (m.vision) this.visions.set(m.vision.loc, m.vision);
        this.setOn(m.on);
        this.setDmPlaces(m.places);
        this.dmScene = m.scene;
        this.snapshots++;
        // (The tokens are all new: the window's bar is drawn again.)
        this.onChange();
        if (m.camera?.target) {
          this.followTo(m.camera.target);
          break;
        }
        this.unfollow();
        this.camTarget = m.camera && (m.camera.follow || m.camera.lock) ? m.camera : null;
        this.view.locked = !!this.camTarget?.lock;
        // (Locked: no ping stays armed for when it is let go.)
        if (this.view.locked) (this.armPing(false), this.armMeasure(false));
        if (m.camera) this.jumpCamera(m.camera);
        await this.applyScene(m.scene);
        break;
      }
      case 'edits':
        this.forgetRedesigned(m.world);
        this.onEdits(m.world);
        // (The hex grid may have changed: labels are placed in their hexes again.)
        this.hexesChanged();
        break;
      case 'op': {
        if (from.seq !== undefined && from.seq <= this.snapSeq) break;
        if (this.role === 'player' && m.op.t === 'token' && this.localEcho(m.op.token)) break;
        const touches = this.touchesFollow(m.op);
        const bar = this.role === 'player' && this.touchesBar(m.op);
        const dragged = this.role === 'player' && m.op.t === 'token' && this.owned?.id === m.op.token.id ? { ...this.state.tokens[m.op.token.id] } : undefined;
        this.applyOp(m.op);
        if (dragged) this.keepDrag(dragged);
        if (touches) this.refollow();
        if (bar) this.onChange();
        break;
      }
      case 'scene':
        // (Following a token: the DM's scene waits until the view follows the DM again.)
        this.dmScene = m.scene;
        if (!this.followTarget) await this.applyScene(m.scene);
        break;
      case 'camera':
        if (m.camera.target) {
          this.followTo(m.camera.target);
          break;
        }
        if (this.followTarget) {
          this.unfollow();
          if (this.dmScene) await this.applyScene(this.dmScene);
        }
        const wasHeld = !!this.camTarget;
        this.camTarget = m.camera.follow || m.camera.lock ? m.camera : null;
        this.view.locked = m.camera.lock;
        if (m.camera.lock) this.armPing(false);
        if (!this.camTarget) this.flyCamera(m.camera);
        // (Held: wherever the player went, the DM's place comes with the view; once, not on every pan.)
        else if (this.dmScene && (!wasHeld || this.sceneApplied !== this.dmScene)) await this.applyScene(this.dmScene);
        if (wasHeld !== !!this.camTarget) this.onChange();
        break;
      case 'ping':
        this.pings.push({ loc: m.loc, x: m.x, y: m.y, t: performance.now(), color: from.role === 'player' ? PING_PLAYER : PING_DM });
        break;
      case 'ruler':
        this.ruler = m.ruler;
        break;
      case 'vision':
        this.vision = m.vision;
        // (None in a location: that one's dropped; with no location, all.)
        if (!m.vision && m.loc) this.visions.delete(m.loc);
        else if (!m.vision) this.visions.clear();
        else {
          this.visions.delete(m.vision.loc);
          this.visions.set(m.vision.loc, m.vision);
          // (Only the last few locations are kept.)
          if (this.visions.size > 24) this.visions.delete(this.visions.keys().next().value!);
        }
        break;
      case 'mode':
        this.setOn(m.on);
        // (Play stopped: the view is the players' own again, not held frozen.)
        if (!m.on && this.role === 'player') {
          const was = this.held;
          this.camTarget = null;
          this.view.locked = false;
          this.unfollow();
          if (was) this.onChange();
        }
        break;
      case 'places':
        this.setDmPlaces(m.on);
        break;
      case 'dm':
        this.connect();
        break;
      case 'picture':
        this.answered(m.id, m.data);
        break;
      case 'ext':
        this.extHeard(m, from);
        break;
      case 'claimed':
      case 'released':
        this.onClaimed(m);
        this.onChange();
        break;
      case 'bye':
        break;
    }
  }

  // ---------------------------------------------------------------------------------------
  // Table extensions (`ext/host.ts`): the GM enables them (`state.exts`); each keeps its data under
  // its id on tokens, shapes and the room (`meta` ops) and sends messages in passing (`ext`).

  private extHeard(m: Extract<Msg, { t: 'ext' }>, from: From) {
    if (typeof m.ext !== 'string') return;
    this.extEmit({ t: 'msg', ext: m.ext, data: m.data, from: { role: from.role, ...(from.player ? { player: from.player, name: from.name } : {}) } });
  }

  /** Whether this window plays over a room's server. */
  get online(): boolean {
    return this.channel.remote;
  }

  /** Players' window over a room: its seat and the name it goes by. */
  get seatOf(): { id: string; name: string } | null {
    const id = this.channel.seat;
    return id ? { id, name: this.channel.seatName ?? '' } : null;
  }

  /** The location this window shows, and its name. */
  get sceneHere(): { loc: string; name: string } {
    return { loc: this.place?.loc ?? 'surface', name: this.placeName };
  }

  /** DM: the extensions enabled, as a whole list. */
  setExts(exts: ExtRef[]) {
    if (this.role !== 'dm') return;
    this.dispatch({ t: 'exts', exts });
  }

  /** An extension's change to play (checked by its host): the GM's goes out as any; a player may only
   * move its own token or keep data on it, sent as an owner move is (the room acks it, or puts it back).
   * Null if it went, else why not. */
  extChange(op: Op): string | null {
    if (this.role === 'dm') {
      this.dispatch(op);
      return null;
    }
    const seat = this.channel.seat;
    if (!seat || !this.channel.open) return 'Not in a room';
    const id = op.t === 'token' ? op.token.id : op.t === 'meta' ? op.token : undefined;
    const t = id !== undefined ? this.state.tokens[id] : undefined;
    if (!t || t.owner !== seat || t.hidden) return 'Not your token';
    if (op.t === 'token') {
      // (A move only: the room keeps the rest as it holds it.)
      const [x, y] = snap(op.token.x, op.token.y, t.size);
      op = { t: 'token', token: { ...t, x, y } };
    } else if (op.t !== 'meta') return 'Not allowed';
    this.applyOp(op);
    this.channel.send({ t: 'op', op });
    this.onChange();
    return null;
  }

  /** An extension's message to every other window at the table. */
  extSend(ext: string, data: unknown): boolean {
    if (!this.channel.open) return false;
    this.channel.send({ t: 'ext', ext, data });
    return true;
  }

  /** A short notice (an extension's). */
  notify(text: string) {
    this.onNotify(text);
  }
  /** Shows a short notice in this window. */
  onNotify: (text: string) => void = () => {};

  // ---------------------------------------------------------------------------------------
  // Secret sites (a cave behind a waterfall): the DM sees them; the players' window shows its
  // label, its mouth and its way in only once the DM has revealed it (a play op, kept in the
  // session with the doors: `fallCaveKey`).

  /** The secret sites' features (`Feature.secret`, with their `site`). */
  secretSites(): Feature[] {
    const o = this.view.overlay;
    if (this.secretOf !== o) [this.secretOf, this.secrets] = [o, (o?.features ?? []).filter((f) => f.secret && f.site)];
    return this.secrets;
  }
  private secretOf: Overlay | null = null;
  private secrets: Feature[] = [];

  /** Whether this window shows the secret site `f` (the DM's always; the players' once found). */
  secretShown(f: Feature): boolean {
    return this.role === 'dm' || (!!f.site && fallCaveFound(this.state, f.site));
  }

  /** Whether site `id` (`u:<layout>:0`) is a secret one the players don't know yet. */
  secretSite(id: string): boolean {
    // (Players: no site at all before the world's features are here to tell.)
    if (this.role === 'player' && !this.view.overlay) return id.startsWith('u:');
    return this.secretSites().some((f) => f.site === id && !fallCaveFound(this.state, id));
  }

  /** DM, on the surface: the secret sites in view (nearest the middle first, at most `n`), with
   * whether the players know them (the play panel's Reveal buttons). */
  secretSitesInView(n = 4): { site: string; name: string; found: boolean }[] {
    if (this.role !== 'dm' || this.place?.it || this.place?.sewers) return [];
    const cam = this.view.cam;
    const [x0, y0, x1, y1] = cam.viewRect();
    return this.secretSites()
      .filter((f) => f.site && f.x >= x0 && f.x <= x1 && f.y >= y0 && f.y <= y1)
      .sort((a, b) => Math.hypot(a.x - cam.cx, a.y - cam.cy) - Math.hypot(b.x - cam.cx, b.y - cam.cy))
      .slice(0, n)
      .map((f) => ({ site: f.site!, name: f.name, found: fallCaveFound(this.state, f.site!) }));
  }

  /** DM: everything the players don't know about here, for the Vision menu's Hidden items: the
   * hidden tokens (and those in `keep`, shown since) and secret doors of this place and, on the
   * surface, the secret caves in view (at most `n` tokens and caves; none while the view is wider
   * than a region: `cavesFar`). `found` is whether the players have it (a token: shown). */
  hiddenInView(n = 8, keep?: ReadonlySet<string>): { items: HiddenItem[]; cavesFar: boolean } {
    const items: HiddenItem[] = [];
    const place = this.place;
    if (this.role !== 'dm' || !place) return { items, cavesFar: false };
    let tokens = 0;
    for (const t of Object.values(this.state.tokens)) {
      if (t.loc === place.loc && (t.hidden || keep?.has(t.id)) && tokens++ < n) items.push({ kind: 'token', id: t.id, name: t.name || 'Unnamed token', found: !t.hidden });
    }
    const it = place.it && !place.sewers ? place.it : null;
    const lv = it?.levels[place.level];
    const room = (ri: number) => (ri < 0 ? 'outside' : lv?.rooms[ri] ? (place.layer?.roomName(place.level, ri) ?? lv.rooms[ri].kind).trim() : '');
    const named: Record<string, number> = {};
    (lv?.doors ?? []).forEach((d, k) => {
      if (d.kind !== 'secret') return;
      const [a, b] = (d.rooms ?? []).map(room);
      let name = a && b ? `${a[0].toUpperCase()}${a.slice(1)} – ${b}` : `Secret door ${k + 1}`;
      named[name] = (named[name] ?? 0) + 1;
      if (named[name] > 1) name += ` (${named[name]})`;
      items.push({ kind: 'door', id: String(k), name, found: !!this.door(place.loc, k).found });
    });
    const cavesFar = !it && !place.sewers && 1 / this.view.cam.ppf > 150;
    for (const h of this.hazardsInView(place, n, !cavesFar)) items.push({ kind: 'hazard', id: h.key, name: h.name, found: !!this.state.doors[h.key]?.found, at: [h.x, h.y] });
    if (!cavesFar) for (const c of this.secretSitesInView(n)) items.push({ kind: 'cave', id: c.site, name: c.name, found: c.found });
    return { items, cavesFar };
  }

  /** DM: the hidden hazards (`dmOnlyHazard`) of this place in view (`surface`: none on the
   * surface), at most `n`. */
  private hazardsInView(place: Place, n: number, surface: boolean): { key: string; name: string; x: number; y: number }[] {
    const [x0, y0, x1, y1] = this.view.cam.viewRect();
    if (!place.it && !place.sewers) return surface ? (this.view.battle?.hiddenHazards(x0, y0, x1, y1, n) ?? []) : [];
    const out: { key: string; name: string; x: number; y: number }[] = [];
    const secs: Section[] = [];
    if (place.sewers) {
      // (The sewers: the loaded sections in view, while few are.)
      const [[sx0, sy0], [sx1, sy1]] = [Sewers.sectionOf(x0, y0), Sewers.sectionOf(x1, y1)];
      if ((sx1 - sx0 + 1) * (sy1 - sy0 + 1) <= 16) {
        for (let sy = sy0; sy <= sy1; sy++) {
          for (let sx = sx0; sx <= sx1; sx++) {
            const it = place.sewers.interiorAt(sx, sy);
            if (it) secs.push({ it, level: it.entry_level, ox: Math.round(it.origin[0] / 5), oy: Math.round(it.origin[1] / 5), doorLoc: locKey(it.id, it.entry_level) });
          }
        }
      }
    } else if (place.it) secs.push({ it: place.it, level: place.level, ox: 0, oy: 0, doorLoc: place.loc });
    for (const sec of secs) {
      sec.it.levels[sec.level]?.furniture.forEach((f, k) => {
        if (out.length >= n || !dmOnlyHazard(f.hazard)) return;
        const [x, y] = [sec.ox + f.x + f.w / 2, sec.oy + f.y + f.h / 2];
        const [wx, wy] = place.toWorld(x, y);
        if (wx < x0 || wx > x1 || wy < y0 || wy > y1) return;
        out.push({ key: hazardKey(sec.doorLoc, k), name: f.name || f.kind, x, y });
      });
    }
    return out;
  }

  /** DM: the hidden hazard under a point of `place` (grid squares; `wx`, `wy` world feet), if any. */
  private hazardAt(place: Place, gx: number, gy: number, wx: number, wy: number): string | null {
    if (!place.it && !place.sewers) return this.view.battle?.hiddenHazards(wx - 10, wy - 10, wx + 10, wy + 10, 1, [wx, wy])[0]?.key ?? null;
    const sec = this.sectionAt(place, gx, gy);
    const [x, y] = sec ? [gx - sec.ox, gy - sec.oy] : [0, 0];
    const k = sec?.it.levels[sec.level]?.furniture.findIndex((f) => dmOnlyHazard(f.hazard) && x >= f.x && y >= f.y && x < f.x + f.w && y < f.y + f.h) ?? -1;
    return sec && k >= 0 ? hazardKey(sec.doorLoc, k) : null;
  }

  /** DM: fly the map to a hidden item of `hiddenInView` and mark it with a ping on this window
   * only (the players' aren't sent it). */
  findHidden(h: HiddenItem) {
    const place = this.place;
    if (this.role !== 'dm' || !place) return;
    let at: [number, number] | null = null;
    if (h.kind === 'token') {
      const t = this.state.tokens[h.id];
      if (t && t.loc === place.loc) at = [t.x, t.y];
    } else if (h.kind === 'door') {
      const d = place.it?.levels[place.level]?.doors[Number(h.id)];
      if (d) at = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
    } else if (h.kind === 'hazard') {
      at = h.at ?? null;
    } else {
      const f = this.secretSites().find((f) => f.site === h.id);
      if (f) at = place.toGrid(f.x, f.y);
    }
    if (!at) return;
    const [cx, cy] = place.toWorld(at[0], at[1]);
    const cam = this.view.cam;
    // (A cave: about the Site tier, 4 ft a pixel; else about 40 px a square, as Find mine.)
    const zoom = h.kind === 'cave' ? Math.max(cam.zoom, Math.log2(1 / 4)) : 5 * cam.ppf < 8 ? Math.log2(40 / 5) : cam.zoom;
    this.view.flyTo({ cx, cy, zoom });
    const mark = { loc: place.loc, x: at[0], y: at[1], color: PING_DM };
    this.pings.push({ ...mark, t: performance.now() });
    setTimeout(() => this.pings.push({ ...mark, t: performance.now() }), 1200);
  }

  /** DM: show the secret door `k` of this place to the players, or hide it again. */
  revealDoor(k: number, found: boolean) {
    const place = this.place;
    if (this.role !== 'dm' || !place?.it) return;
    const st = this.door(place.loc, k);
    this.dispatch({ t: 'door', key: `${place.loc}#${k}`, state: { ...st, found, open: found ? st.open : false } });
    this.onChange();
  }

  /** DM: show the hidden hazard `key` (`hazardKey`) to the players, or hide it again. */
  revealHazard(key: string, found: boolean) {
    if (this.role !== 'dm') return;
    this.dispatch({ t: 'door', key, state: found ? { found } : null });
    this.onChange();
  }

  /** DM: reveal the secret site `site` to the players, or hide it again. */
  revealSecret(site: string, found: boolean) {
    if (this.role !== 'dm') return;
    const key = fallCaveKey(site);
    const st = this.state.doors[key] ?? {};
    this.dispatch({ t: 'door', key, state: found || Object.keys(st).some((k) => k !== 'found') ? { ...st, found } : null });
    this.onChange();
  }

  /** The renderer's view of the secret caves in this window: `MapView.showSecretCaves` (all or
   * none: on for the DM only) and, per cave, the hook
   * `secretCaveShown(site)` for a renderer that draws them one by one. */
  private syncSecretCaves() {
    const v = this.view as unknown as { showSecretCaves?: (on: boolean) => void; secretCaveShown?: ((site: string) => boolean) | null };
    const sites = this.secretSites();
    // (All at once for the DM only: the players' window shows each found one by itself, and before
    // the features arrive there are none to find, which must not show them all.)
    const all = this.role === 'dm';
    // Handed over again only when the found ones change (the renderer re-applies it on each set).
    const found = this.role === 'dm' ? 'dm' : sites.filter((f) => this.secretShown(f)).map((f) => f.site).join(',');
    if (v.secretCaveShown !== undefined && (found !== this.secretFound || v.secretCaveShown === null)) {
      this.secretFound = found;
      v.secretCaveShown = (site: string) => this.role === 'dm' || fallCaveFound(this.state, site);
    }
    if (all !== this.secretCavesOn) {
      this.secretCavesOn = all;
      v.showSecretCaves?.(all);
    }
  }
  private secretCavesOn: boolean | null = null;
  private secretFound: string | null = null;
  /** Players: the DM's scene held back at a secret site (`applyScene`). */
  private heldScene: Scene | null = null;
  /** Players: the scene `applyScene` was last asked for (shown or in flight). */
  private sceneApplied: Scene | null = null;

  /** Players: go into the site held back once it may be entered (the features arrived and it is no
   * secret one, or the DM revealed it), if the DM is still there and the view still follows the DM. */
  private releaseHeldScene() {
    const sc = this.heldScene;
    if (!sc || sc.interior === null || this.secretSite(sc.interior)) return;
    this.heldScene = null;
    if (sc === this.dmScene && !this.followTarget) void this.applyScene(sc);
  }

  /** Player window: the DM's place pins on or off (pins show in the players' sight only). */
  setDmPlaces(on: boolean) {
    this.dmPlaces = on;
    this.view.setPlaces(on);
  }

  /** Go where the DM is: out to the surface, or into the same building or site and level. */
  private async applyScene(sc: Scene) {
    this.sceneApplied = sc;
    const seq = ++this.sceneSeq;
    const v = this.view;
    if (!v.geom) return;
    const cur = v.interior?.interior.id ?? null;
    if (sc.interior === null) {
      if (cur) v.exitBuilding();
      return;
    }
    // (Not into a secret site the players don't know yet: they wait on the surface, until it is
    // found or, before the world's features are here, until they are: `releaseHeldScene`.)
    this.heldScene = null;
    if (this.role === 'player' && this.secretSite(sc.interior)) {
      this.heldScene = sc;
      if (cur) v.exitBuilding();
      return;
    }
    if (cur !== sc.interior) {
      // Following the DM's camera: no framing flight of its own.
      const ok = await v.enterBuilding(sc.interior, this.camTarget || this.followTarget ? { level: sc.level } : undefined);
      if (!ok || seq !== this.sceneSeq) return;
    }
    if (v.interior && v.interior.currentLevel !== sc.level) v.setInteriorLevel(sc.level);
  }

  /** Players' window: follow a token or the party (the first time: go there, about 40 px a
   * square for a token, the party's box fitted). */
  private followTo(target: string) {
    this.camTarget = null;
    this.view.locked = false;
    this.view.zoomOnly = true;
    if (this.followTarget === target && this.aim) return;
    this.followTarget = target;
    this.aim = null;
    this.refollow();
  }

  /** Players' window: stop following (the view is the players' own again). */
  private unfollow() {
    if (!this.followTarget) return;
    this.followTarget = null;
    this.aim = null;
    this.followedIds.clear();
    this.view.zoomOnly = false;
    // (A building being entered for the token: the DM's scene comes after it.)
    this.sceneSeq++;
  }

  /** Whether an op moves, shows, hides or removes what the players' view follows. */
  private touchesFollow(op: Op): boolean {
    const target = this.followTarget;
    if (!target) return false;
    if (op.t === 'reset') return true;
    if (op.t !== 'token' && op.t !== 'untoken') return false;
    const id = op.t === 'token' ? op.token.id : op.id;
    if (target !== 'party') return id === target;
    const pc = (t: Token | undefined) => !!t && t.kind === 'character' && roleOf(t) === 'pc';
    return pc(this.state.tokens[id]) || (op.t === 'token' && pc(op.token));
  }

  /** Players' window: what it follows changed (or the mode did): where to aim the view. A
   * hidden or gone target isn't followed: the view stays where it is. */
  private refollow() {
    const target = this.followTarget;
    if (!target) return;
    const f = followed(this.state, target, this.dmScene?.loc ?? 'surface');
    this.followedIds.clear();
    if (!f) return;
    for (const id of f.ids) this.followedIds.add(id);
    const cam = this.view.cam;
    const a = this.aim;
    if (!a) {
      this.aim = { loc: f.loc, ids: f.ids, cx: cam.cx, cy: cam.cy, zoom: target === 'party' ? null : Math.log2(40 / 5), fit: target === 'party', first: true, ready: false };
    } else {
      [a.loc, a.ids, a.ready] = [f.loc, f.ids, false];
    }
    this.aimAt();
  }

  /** Players' window: aim at the followed tokens once their location is in view (going there
   * first: building and level, site, sewers, or the surface). */
  private aimAt() {
    const a = this.aim;
    const here = this.place;
    if (!a || !here) return;
    if (here.loc !== a.loc) {
      void this.goTo(a.loc);
      return;
    }
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const id of a.ids) {
      const t = this.state.tokens[id];
      if (!t || t.loc !== a.loc || t.hidden) continue;
      const [wx, wy] = here.toWorld(t.x, t.y);
      const r = Math.max(0.5, t.size) * 2.5;
      [x0, y0, x1, y1] = [Math.min(x0, wx - r), Math.min(y0, wy - r), Math.max(x1, wx + r), Math.max(y1, wy + r)];
    }
    if (x0 > x1) return;
    [a.cx, a.cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    if (a.fit) {
      // The party's box with about six squares round it, never closer than ~48 px a square;
      // after the first fit only zoomed out when they no longer fit (the players' zoom stays).
      const m = 2 * 6 * 5;
      const fit = Math.min(this.view.cam.fitZoom(x1 - x0 + m, y1 - y0 + m, 1), Math.log2(48 / 5));
      a.zoom = a.first || fit < this.view.cam.zoom - 0.01 ? fit : a.zoom;
    }
    a.first = false;
    a.ready = true;
  }

  /** Players' window, following: go to a location (its scene), then aim. */
  private async goTo(loc: string) {
    if (this.going === loc) return;
    this.going = loc;
    try {
      const sc = await this.sceneOf(loc);
      if (sc && this.aim?.loc === loc) await this.applyScene(sc);
    } finally {
      if (this.going === loc) this.going = null;
    }
    if (this.aim?.loc === loc && this.place?.loc === loc) this.aimAt();
  }

  /** The scene that shows a location (the sewers: the section under `near`, else the followed token). */
  private async sceneOf(loc: string, near?: Token): Promise<Scene | null> {
    if (loc === 'surface') return { interior: null, level: 0 };
    if (loc.startsWith('w:') && !loc.includes('@')) {
      const t = near ?? this.aim?.ids.map((id) => this.state.tokens[id]).find((t) => t?.loc === loc);
      if (!t) return null;
      const id = `${loc}:${Math.floor(t.x / SECTION_N)}:${Math.floor(t.y / SECTION_N)}`;
      const it = await this.view.gen.interior(id);
      return it ? { interior: id, level: it.entry_level } : null;
    }
    const { interior, level } = parseLoc(loc);
    return interior ? { interior, level } : null;
  }

  private zoomFor(c: CameraMsg): number {
    const cam = this.view.cam;
    return Math.log2(Math.min(cam.width / Math.max(1e-6, c.w), cam.height / Math.max(1e-6, c.h)));
  }

  private jumpCamera(c: CameraMsg) {
    this.view.cam.set({ cx: c.cx, cy: c.cy, zoom: this.zoomFor(c) });
  }

  private flyCamera(c: CameraMsg) {
    this.view.flyTo({ cx: c.cx, cy: c.cy, zoom: this.zoomFor(c) });
  }

  /** Ease toward the DM's view, or the followed tokens (a jump if it is far). */
  private followCamera() {
    const a = this.followTarget ? this.aim : null;
    const c = a ? (a.ready ? a : null) : this.camTarget;
    if (!c) return;
    const cam = this.view.cam;
    const zoom = a ? (a.zoom ?? cam.zoom) : this.zoomFor(c as CameraMsg);
    // (Zoomed in or out to the aim: from then on the players' zoom is theirs.)
    if (a && a.zoom !== null && Math.abs(zoom - cam.zoom) < 0.002) a.zoom = null;
    const span = cam.width / cam.ppf;
    if (Math.abs(zoom - cam.zoom) > 3 || Math.hypot(c.cx - cam.cx, c.cy - cam.cy) > span * 3) {
      cam.set({ cx: c.cx, cy: c.cy, zoom });
      return;
    }
    // Close enough: settle exactly (a camera that never stops moving holds back detail).
    if (Math.abs(zoom - cam.zoom) < 0.002 && Math.hypot(c.cx - cam.cx, c.cy - cam.cy) * cam.ppf < 0.5) {
      if (cam.cx !== c.cx || cam.cy !== c.cy || cam.zoom !== zoom) cam.set({ cx: c.cx, cy: c.cy, zoom });
      return;
    }
    const k = 0.25;
    cam.set({ cx: cam.cx + (c.cx - cam.cx) * k, cy: cam.cy + (c.cy - cam.cy) * k, zoom: cam.zoom + (zoom - cam.zoom) * k });
  }
}

/** A token's centre snapped to the grid for its size (half-square tokens to a square's middle). */
export function snap(x: number, y: number, size: number): [number, number] {
  const n = Math.max(1, Math.round(size));
  return [Math.round(x - n / 2) + n / 2, Math.round(y - n / 2) + n / 2];
}

/** A shape aimed at a grid point: whole squares (a rectangle to the nearest corner). */
function aim(s: Shape, gx: number, gy: number): Shape {
  const [dx, dy] = [gx - s.x, gy - s.y];
  if (s.kind === 'rect') return { ...s, dx: Math.round(dx) || 1, dy: Math.round(dy) || 1 };
  const d = Math.hypot(dx, dy);
  const len = Math.max(1, Math.round(d));
  const [ux, uy] = d > 1e-6 ? [dx / d, dy / d] : [1, 0];
  return { ...s, dx: ux * len, dy: uy * len };
}

/** Whether a grid point is on a shape (for right-click removal). */
function shapeHas(s: Shape, gx: number, gy: number): boolean {
  const [vx, vy] = [gx - s.x, gy - s.y];
  const len = Math.hypot(s.dx, s.dy);
  if (Math.hypot(vx, vy) < 0.7) return true;
  switch (s.kind) {
    case 'circle':
      return vx * vx + vy * vy <= len * len;
    case 'rect':
      return vx * Math.sign(s.dx) >= 0 && vy * Math.sign(s.dy) >= 0 && Math.abs(vx) <= Math.abs(s.dx) && Math.abs(vy) <= Math.abs(s.dy);
    case 'line':
    case 'cone': {
      const along = (vx * s.dx + vy * s.dy) / len;
      const across = Math.abs(vx * s.dy - vy * s.dx) / len;
      return along > 0 && along <= len && across <= (s.kind === 'cone' ? along / 2 : 0.5);
    }
  }
}

/** Which building, site or city's sewers a location is in (the street for the surface). */
function siteOf(loc: string): string {
  if (loc === 'surface') return loc;
  const sewer = /^w:(\d+)/.exec(loc);
  if (sewer) return `w:${sewer[1]}`;
  return parseLoc(loc).interior ?? loc;
}

/** The point nearest `p` (null if none). */
function nearest(pts: [number, number][], p: [number, number]): [number, number] | null {
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (const q of pts) {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bestD) [best, bestD] = [q, d];
  }
  return best;
}

/**
 * `n` free squares round a square, nearest first: walkable (no rock, wall mass or blocking
 * object; walls and shut doors not passed through), not `taken`. Where there aren't enough,
 * the start square again.
 */
function gather(grid: TacticalGrid | null, start: [number, number], n: number, taken: Set<string>): [number, number][] {
  const out: [number, number][] = [];
  const ok = (i: number, j: number) => !grid || !(grid.flags(i, j) & (SOLID | OPAQUE | BLOCKS));
  const seen = new Set<string>([`${start[0]},${start[1]}`]);
  const queue: [number, number][] = [start];
  for (let q = 0; q < queue.length && out.length < n && q < 4000; q++) {
    const [i, j] = queue[q];
    if (ok(i, j) && !taken.has(`${i},${j}`)) out.push([i, j]);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [a, b] = [i + di, j + dj];
      const key = `${a},${b}`;
      if (seen.has(key)) continue;
      // Not through a wall or a shut door.
      if (grid && (di === 1 ? grid.wallW(a, j) : di === -1 ? grid.wallW(i, j) : dj === 1 ? grid.wallN(i, b) : grid.wallN(i, j))) continue;
      // (Nor through a shut portcullis.)
      if (grid?.barW && (di === 1 ? grid.barW(a, j) : di === -1 ? grid.barW(i, j) : dj === 1 ? grid.barN!(i, b) : grid.barN!(i, j))) continue;
      seen.add(key);
      // Through rock and walls no further (but a start on rock may step off it).
      if (!ok(a, b) && ok(i, j)) continue;
      queue.push([a, b]);
    }
  }
  while (out.length < n) out.push(start);
  return out;
}

/** The world as the players' window gets it: without the DM's notes, NPCs and plots. */
function forPlayers(w: WorldFile): WorldFile {
  if (!w.edits) return w;
  const { notes: _, npcs: __, plots: ___, ...edits } = w.edits;
  return { ...w, edits };
}

/** A token's name from a picture's file name: no extension, `_` and `-` as spaces, the first
 * letter capitalised. */
function fileTitle(file: string): string {
  const s = file.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : 'Token';
}

/** Whether two copies of a token differ in nothing but x/y. */
function sameButXY(a: Token, b: Token): boolean {
  const ra = a as unknown as Record<string, unknown>;
  const rb = b as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(ra), ...Object.keys(rb)])) {
    if (k !== 'x' && k !== 'y' && JSON.stringify(ra[k]) !== JSON.stringify(rb[k])) return false;
  }
  return true;
}
