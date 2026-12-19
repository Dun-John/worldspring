// Play mode: one per window. In the DM's window it owns the play state (changed through ops,
// saved per world), the tools (tokens, ruler, shapes, fog brush, doors, pings), what the
// characters can see, and the link to the player window; in the player window it follows the
// DM (state, location, camera, place pins) and draws the players' view.
import { cleanSettings, weatherStore, type WeatherDriver, type WeatherSettings } from '../render/weather/store.svelte';
import type { Weather } from '../render/weather/model';
import { layoutOfId } from '../editor/reanchor';
import { linkSites, type Feature, type Interior, type LinkEdit, type Overlay, type WorldFile } from '../gen/protocol';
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
import { AREA_KINDS, type HiddenItem, POI_KINDS, type Place, SURFACE, type Section, type ShownToken, eyesOf, gather, interiorPlace, nearest, nearestFloor, onFloor, seesOrLights, siteOf, snap } from './place';
import { type Tool, type RoomBase, PING_DM, PING_PLAYER, HEX_STROKE_MAX, ROLE_COLORS, ROLE_NAMES, LIGHT_COLOR, SHAPE_COLORS, type ExtEvent, aim, shapeHas, forPlayers, fileTitle, sameButXY } from './defs';
import * as grids from './grids';
import * as hidden from './hidden';
import * as hexfog from './hexfog';
import * as pointer from './pointer';
import * as frameloop from './frameloop';
import * as messages from './messages';
import * as roomsync from './roomsync';
import * as scenes from './scenes';
import * as tokenops from './tokenops';
import * as worldsync from './worldsync';
import * as persist from './persist';
export type { Tool, ExtEvent } from './defs';
export { TOKEN_COLORS, SHAPE_COLORS } from './defs';
export type { Place, HiddenItem, ShownToken } from './place';
export { snap } from './place';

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
  extEmit(e: ExtEvent) {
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
  peerRuler = false;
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
  clip: Token[] = [];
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
  hexStroke: { reveal: boolean; keys: Set<string> } | null = null;
  /** The explored hexes as the play state has them, and as the view draws them (with a stroke under way). */
  readonly hexSeen: HexSeen = hexSeenOf(() => this.state);
  hexShown: HexSeen = this.hexSeen;
  /** Players' window: whether a feature's label reaches into a hex not explored (by feature id;
   * asked again once the hexes change). */
  readonly hexHides = new Map<string, boolean>();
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
  findNext = 0;
  /** Players' window: what the bar depends on as it was last frame (place, seat, the DM's hold), to call `onChange` when it changes. */
  readonly barSig: [string, string | null, string, string | null] = ['', null, '', null];
  /** A player window is open. */
  /** DM: the players' windows heard from (peer id → when last), so one leaving leaves the others. */
  readonly peers = new Map<string, number>();
  /** DM, over a room: the seats heard from (seat id → its name and the peers of its windows). */
  readonly seats = new Map<string, { name: string; peers: Set<string> }>();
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
  readonly links: LinkSet | null = null;
  roomLink: SocketLink | null = null;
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
    return roomsync.host(this, room);
  }
  /** DM: stop playing over the room (its players are left to the server's). */
  leaveRoom() {
    return roomsync.leaveRoom(this);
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
  menuCam: [number, number, number] | null = null;
  /** When the token menu last closed (performance.now ms). */
  menuShut = -Infinity;
  /** DM: where the "⋯" button for the selected tokens goes (their box on screen; null: none,
   * while nothing is selected, a press or drag is under way, the menu is open or the map moves). */
  onTokenAnchor: (box: [number, number, number, number] | null) => void = () => {};
  /** The anchor last sent (whole px) and the camera of the frame before (cx, cy, zoom, turn). */
  anchorSent: [number, number, number, number] | null = null;
  anchorCam: [number, number, number, number] = [0, 0, 0, 0];
  /** When the camera last moved (ms: the button waits until it has settled). */
  anchorMoved = 0;
  /** What the anchor was last worked out from: the tokens' draw key and the canvas's box (NaN: work it out again). */
  anchorKey = NaN;
  anchorRect: DOMRect | null = null;
  /** Touch or pen held on a token: its menu opens after a moment unless the press moves (the
   * press it belongs to, where it began in window coordinates, the camera then, and where the
   * dragged tokens stood). */
  hold: { timer: ReturnType<typeof setTimeout>; press: object; id: string; x: number; y: number; cam: [number, number, number]; at: { id: string; x: number; y: number }[] } | null = null;
  /** Touch or pen held still on a door, a secret site's mouth or a shape (select tool): what the right
   * button does there (`rightClick`). Ends with `endHold`. */
  ctxHold: { timer: ReturnType<typeof setTimeout>; stop: () => void; x: number; y: number } | null = null;
  /** Player window: show this world (resolves once it is loaded). */
  onWorld: (w: WorldFile) => Promise<void> = async () => {};
  /** Player window: the world's edits changed. */
  onEdits: (w: WorldFile) => void = () => {};

  readonly layer: PlayLayer;
  readonly channel: PlayLink;
  world: WorldFile | null = null;
  worldHash = '';
  saveTimer: ReturnType<typeof setTimeout> | null = null;
  placeCache: { key: string; place: Place } | null = null;
  /** Buildings and sites tokens stand in (null: none by that id), and their places. */
  visionFailed = false;
  readonly interiors = new Map<string, Interior | null>();
  readonly places = new Map<string, Place>();
  /** Where buildings and sites are entered from the surface (`entranceOf`). */
  readonly entrances = new Map<string, [number, number] | null>();
  /** Sites designed by hand, as last seen (JSON by id). */
  designsSeen: Record<string, { ref: unknown; json: string }> = {};
  lastLoc = '';
  /** The place of the frame before (left when the location changes). */
  prevPlace: Place | null = null;
  /** Ways out to the street from the sewers round the view (world ft), kept while there. */
  sewerExits: [number, number][] = [];
  sewerExitsAt = 0;
  visionDirty = true;
  visionAt = 0;
  visionChunks = -1;
  /** What `vision` was worked out from (`visionSig`). */
  visionSig = '';
  camKey = '';
  camAt = 0;
  camTarget: CameraMsg | null = null;
  sceneSeq = 0;
  sentPlaces: boolean | null = null;
  /** Players' window: the last vision of each location (the view may show another than the DM's). */
  readonly visions = new Map<string, Vision>();
  /** Players' window: the DM's scene, kept while following (it goes back there after). */
  dmScene: Scene | null = null;
  /** Players' window, following: where the view goes (world ft; `zoom` null keeps the players'
   * zoom), once in `loc`. */
  aim: { loc: string; ids: string[]; cx: number; cy: number; zoom: number | null; fit: boolean; first: boolean; ready: boolean } | null = null;
  going: string | null = null;
  aimTried = 0;
  /** DM: the vision of other locations than the one in view (the followed one, those characters
   * with sight stand in), each with what it was computed from. */
  readonly otherVisions = new Map<string, { sig: string; vision: Vision }>();
  followVisionAt = 0;
  followDirty = true;
  followSurface = false;
  /** The battlemap's `made` and layer at the last look, and the newest chunk where the surface's
   * characters see at the last surface vision (sight is looked at again when a newer one comes). */
  followMade = 0;
  followBattle: unknown = null;
  followNewest = 0;
  /** Sewer sections' grids (by section id), kept until one of their doors changes. */
  readonly sewerGrids = new Map<string, { it: Interior; grid: TacticalGrid; doors: number }>();
  /** Changes to doors, by the location they are in. */
  readonly doorChanges = new Map<string, number>();
  /** DM, crawling: where each PC on the surface was when the hexes were last explored (world ft). */
  readonly trail = new Map<string, [number, number]>();
  readonly concealFn = (f: Feature, path: [number, number][] | undefined, area: boolean) => hexfog.conceal(this, f, path, area);
  press: {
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
  rulerTimer: ReturnType<typeof setTimeout> | null = null;
  lastDragSend = 0;
  lastRulerSend = 0;

  constructor(
    readonly view: MapView,
    readonly role: Role,
  ) {
    this.layer = new PlayLayer(view, this);
    this.channel = role === 'dm' ? (this.links = makeDmLink()) : makeLink(role);
    this.channel.onMessage = (m, from) => messages.arrived(this, m, from);
    this.linkStatus = this.channel.status;
    this.channel.onStatus = (s, unacked) => roomsync.linkChanged(this, s, unacked);
    view.onFrame = (now) => frameloop.frame(this, now);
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
      this.channel.onStored = (m) => roomsync.roomStored(this, m);
      this.channel.onOpen = () => {
        // (What the room had when the link went is no use after `stored`, which comes first if at all.)
        this.roomBase = null;
        this.channel.send({ t: 'dm' });
        persist.snapshot(this, true);
      };
      setInterval(() => messages.dropQuiet(this), 10_000);
    } else {
      this.channel.onOpen = () => {
        // (A new socket: its hello is never the same one as an earlier socket's.)
        this.lastHello = -1e9;
        this.connect();
      };
      if (this.channel.remote) {
        messages.pictureAsker(this);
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
      void grids.fetchInterior(this, interior);
      return null;
    }
    if (!it) return null;
    const place = interiorPlace(it, level, null);
    this.places.set(loc, place);
    return place;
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
  bridgesChanged() {
    this.doorChanges.set('surface', (this.doorChanges.get('surface') ?? 0) + 1);
    this.view.battle?.refreshBridges();
    this.view.battle?.refreshHazards();
  }

  /** The tactical grid of the location in view. */
  gridOf(place: Place | null): TacticalGrid | null {
    return grids.gridOf(this, place);
  }

  measureRuler(r: Ruler) {
    return grids.measureRuler(this, r);
  }

  /** What the ruler reads: the distance, and (where the ground is known at both ends and it
   * rises or falls a square or more) a short line for that. */
  rulerText(r: Ruler): string {
    return grids.rulerText(this, r);
  }

  /** The climbs and difficult squares along a ruler inside a site (`rulerTerrain`), kept while the ruler stays. */
  crossedMemo = { key: '', text: '' };

  /** The height (ft above the sea) of the ground or floor under a square of the place in view:
   * terrain, a wall walk, a building's or site's floor; null where it isn't loaded or there
   * is no floor. */
  elevationAt(place: Place, i: number, j: number): number | null {
    return grids.elevationAt(this, place, i, j);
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
        const at = interior ? grids.entranceOf(this, interior) : undefined;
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
    return worldsync.carryOut(this, fallback);
  }

  /**
   * A world was loaded (DM): its saved session comes back, or the one `carried` from the world it
   * was remade from (`settle`: kept at once, so a reload has it); the player window follows.
   * Which opened: its own, the one carried, or its own come back as it was.
   */
  async setWorld(world: WorldFile, hash: string, carried: Carried | null = null): Promise<'own' | 'carried' | 'back'> {
    return worldsync.setWorld(this, world, hash, carried);
  }

  /** What a room's server holds of this GM's play (it authenticated): kept until the world is known. */
  roomHeld: StoredMsg | null = null;

  /**
   * DM: each token's place and owner as the room had them when an open link went down (the tokens with
   * ops the room never acked left out), for `roomMerge` on reconnecting. Null otherwise.
   */
  roomBase: RoomBase | null = null;

  lostToastAt = -1e9;
  lostShown = false;

  /** DM: this world's table as the account keeps it (changed on another device), in place of this one. */
  replaceTable(state: PlayState) {
    return roomsync.replaceTable(this, state);
  }

  /** The world's edits changed (DM): the player window takes them too. */
  setEdits(world: WorldFile) {
    return worldsync.setEdits(this, world);
  }
  editsTimer: ReturnType<typeof setTimeout> | null = null;

  /** The ground last seen (by reference: edits are never changed in place). */
  groundSeen: [unknown, unknown, unknown] = [undefined, undefined, undefined];

  /** The paired exits last seen (by reference). */
  linksSeen: Record<string, LinkEdit> | undefined = undefined;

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
      pointer.endHold(this);
    }
    this.visionDirty = true;
    hexfog.hexesChanged(this);
    if (this.role === 'dm') this.channel.send({ t: 'mode', on });
    this.onChange();
  }

  /** Change the play state (DM): here, in the player window, and in the saved session. */
  dispatch(op: Op) {
    this.applyOp(op);
    this.state.changed = Date.now();
    this.channel.send({ t: 'op', op });
    if (op.t === 'token') hexfog.partyExplores(this, [op.token]);
    if (op.t === 'reset') this.trail.clear();
    // (The token the players' view follows gone: it follows the DM again.)
    // (Or hidden: the players' window goes back to the DM's scene and camera, as on Stop.)
    const ft = this.followTarget;
    if ((op.t === 'untoken' && op.id === this.followTarget) || (op.t === 'reset' && ft && ft !== 'party') || (ft && ft !== 'party' && this.state.tokens[ft]?.hidden)) this.setFollowTarget(null);
    persist.scheduleSave(this);
    this.onChange();
  }

  applyOp(op: Op) {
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
    if (op.t === 'hexes' || op.t === 'hexset' || op.t === 'reset') hexfog.hexesChanged(this);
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
  get hexFrame(): HexFrame {
    return hexFrame(this.view.hexGrid);
  }

  /** What the players see of the hexes: off, the lines, or the lines and the crawl (where the
   * PCs stand explored at once). */
  setHexMode(mode: HexMode) {
    this.dispatch({ t: 'hexset', mode });
    if (mode === 'crawl') hexfog.partyExplores(this, Object.values(this.state.tokens), false);
  }

  /** A PC entering a hex reveals the six round it too (round each PC at once). */
  setHexRing(ring: boolean) {
    this.dispatch({ t: 'hexset', ring });
    if (ring) hexfog.partyExplores(this, Object.values(this.state.tokens), false);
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
    return hexfog.hexAll(this, reveal);
  }

  /** Players' window, crawling: whether a world point (ft) is in a hex not explored. */
  unexplored(x: number, y: number): boolean {
    return hexfog.unexplored(this, x, y);
  }

  /** A new token at a world point (or the middle of the view), 1×1, named and coloured after
   * its role, and selected (its menu stays shut); `as`: a character with this name and picture
   * (an NPC from the notebook) rather than the token being drafted. */
  addToken(wx?: number, wy?: number, as?: { name: string; image?: string; role?: TokenRole; hidden?: boolean; npc?: string }): Token | null {
    return tokenops.addToken(this, wx, wy, as);
  }

  updateToken(id: string, patch: Partial<Token>) {
    return tokenops.updateToken(this, id, patch);
  }

  removeToken(id: string) {
    return tokenops.removeToken(this, id);
  }

  /** N: a new token (the draft) at the pointer, or the middle of the view. */
  newTokenAtPointer() {
    return tokenops.newTokenAtPointer(this);
  }

  /** Ctrl+D: the selection again, beside itself (the next free squares to the right). */
  duplicateSelected() {
    return tokenops.duplicateSelected(this);
  }

  /** Ctrl+C: remember the selected tokens in view. */
  copySelected() {
    return tokenops.copySelected(this);
  }

  /** Ctrl+V: the copied tokens at the pointer, in the location in view. */
  pasteAtPointer() {
    return tokenops.pasteAtPointer(this);
  }

  /** Remove every selected token. */
  removeSelected() {
    return tokenops.removeSelected(this);
  }

  /** An NPC from the notebook (`npc`) as a token here, hidden from the players (with their
   * portrait); null when there is no place to put one. `again`: they already had one, now
   * selected (and shown, if it is here) instead of a second. */
  async dropNpc(npc: string, name: string, portrait: Blob | null, wx?: number, wy?: number): Promise<{ t: Token; again: boolean; here: boolean } | null> {
    return tokenops.dropNpc(this, npc, name, portrait, wx, wy);
  }

  async setTokenImage(id: string, file: File | null) {
    return tokenops.setTokenImage(this, id, file);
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
    return tokenops.setTokenRole(this, id, r);
  }

  /** These tokens' picture: one stored in this session (by id), or none. */
  setTokensImage(ids: string[], image: string | null) {
    return tokenops.setTokensImage(this, ids, image);
  }

  /** A picture of the world's (an NPC portrait, an uploaded sprite) as a session picture:
   * copied into the session's store once, as `img-a-<asset>`; null if it could not be. */
  async assetImage(asset: string, load: () => Promise<Blob | null>): Promise<string | null> {
    return tokenops.assetImage(this, asset, load);
  }

  /** Picture files dropped on the map (world ft): on a token, the first is its picture; else
   * each is a new token (in a row, a square apart), its role the draft's (Light: NPC), named
   * after its file. */
  async dropImages(files: File[], wx: number, wy: number) {
    return tokenops.dropImages(this, files, wx, wy);
  }

  /** Move a token in a building to another of its levels (onto the floor nearest where it
   * stands; stairs line up between floors). */
  tokenToLevel(id: string, level: number) {
    return tokenops.tokenToLevel(this, id, level);
  }

  /** The paired exit (one put down by hand) under a token in the place in view, if any: its label
   * and where it comes out (the far site, its level and square). */
  linkOf(id: string): { label: string; way: string; to: string; level: number; x: number; y: number } | null {
    return tokenops.linkOf(this, id);
  }

  /** Step a token across the paired exit it stands on to the far end (a city's sewers: in the
   * network's world squares); the DM's view goes along (and the players' window, following). */
  async stepAcross(id: string) {
    return tokenops.stepAcross(this, id);
  }

  settingsHere(): Readonly<Required<LocSettings>> {
    return settingsOf(this.state, this.place?.loc ?? 'surface');
  }

  setSettingsHere(patch: Partial<LocSettings>) {
    hexfog.setSettingsAt(this, this.place?.loc ?? 'surface', patch);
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
    return hexfog.fogAll(this, reveal);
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
    return persist.resetSession(this);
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
    return scenes.sendCamera(this, force);
  }

  setFollow(follow: boolean, lock: boolean) {
    return scenes.setFollow(this, follow, lock);
  }

  /** The players' view follows a token or the party ('party') on its own (one message; their
   * window follows the token ops). Null: back to following the DM. */
  setFollowTarget(target: string | null) {
    return scenes.setFollowTarget(this, target);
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

  saveWarned = false;

  lockHash = '';
  lockRelease: (() => void) | null = null;
  /** Another window took this table over (its lock stolen): play stops. */
  onTableLost: () => void = () => {};
  /** DM: take this world's table lock (one GM window per world; `steal`: from the window holding it). False if another has it. */
  async claimTable(steal = false, hash = this.worldHash): Promise<boolean> {
    return persist.claimTable(this, steal, hash);
  }
  /** DM: let the table lock go (play stopped, or another world). */
  releaseTable() {
    return persist.releaseTable(this);
  }
  /** Save now if a save is waiting (the page is going away or hidden). */
  flushNow() {
    return persist.flushNow(this);
  }

  down(x: number, y: number, e: PointerEvent): boolean {
    return pointer.down(this, x, y, e);
  }

  /** Players' window: the token being moved as it stood (a refused move puts it back). */
  owned: Token | null = null;
  /** Local players' window: the token it dropped last, and when (the DM's echoes of the drag's
   * earlier moves, still on their way, don't pull it back). */
  droppedAt: { id: string; at: number } | null = null;

  /** A tap or click the map kept as its own: with a ping armed, a ping there (then disarmed). */
  tap(x: number, y: number, e: PointerEvent): boolean {
    return pointer.tap(this, x, y, e);
  }

  /** Players' window: arm the ruler for the presses that follow (false: off). */
  armMeasure(on: boolean) {
    return pointer.armMeasure(this, on);
  }

  /** Players' window: arm a ping for the next tap or click (false: disarm). */
  armPing(on: boolean) {
    return pointer.armPing(this, on);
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
    return tokenops.pcChoices(this);
  }

  /** Players' window over a room: ask the server for a PC (`claim`) or give one back (`release`);
   * the owner change comes back as the room's op, the answer through `onClaimed`. */
  claimToken(id: string, take: boolean) {
    return tokenops.claimToken(this, id, take);
  }
  /** Players' window: the server's answer to a `claim` or `release` of this end's. */
  onClaimed: (m: Extract<Msg, { t: 'claimed' | 'released' }>) => void = () => {};

  /** Players' window: whether an op (before it is applied) can change what the bar shows: a token
   * added, taken out, given, flagged a PC, renamed, hidden or shown, or moved to another place (not a move within one). */
  touchesBar(op: Op): boolean {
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
    return scenes.leavePlace(this);
  }

  /** Players' window: a Leave pressed while a building was still opening (the view's own entry can't
   * be called off): true once, when the interior arrives within 5 s of it. */
  leaveAsked = -1e9;
  takeLeave(): boolean {
    return scenes.takeLeave(this);
  }

  /** Players' window: fly to the seat's next token on the place shown (the zoom kept, unless a
   * square is under 8 px: then about 40 px a square). With none there ('elsewhere': the player went
   * into a building, or onto another floor, its token didn't), first go where the next one is. */
  async findOwn() {
    return scenes.findOwn(this);
  }

  move(x: number, y: number, e: PointerEvent) {
    return pointer.move(this, x, y, e);
  }

  up(x: number, y: number, e?: PointerEvent) {
    return pointer.up(this, x, y, e);
  }

  /** Esc: undo the smallest thing in progress (a press, an armed ping or ruler, a half-made shape, the selection); false when none. */
  escape(): boolean {
    return pointer.escape(this);
  }

  cancel() {
    return pointer.cancel(this);
  }

  leave() {
    return pointer.leave(this);
  }

  hover(x: number, y: number) {
    return pointer.hover(this, x, y);
  }

  /** What a location's vision is worked out from: the same signature, the same vision. `toks`: its
   * `sightTokens`; `ref`: the eye kept to where they stand far apart (`computeVision`'s `near`). */
  readonly geomIds = new WeakMap<object, number>();
  geomSeq = 0;

  /** Say hello to the DM's window (it answers with everything). */
  connect() {
    return messages.connect(this);
  }
  lastHello = -1e9;

  /** Players' window over a socket: pictures this browser lacks are asked of the DM. */
  readonly asked = new Map<string, ((data: string | null) => void)[]>();

  worldText: [WorldFile, string] | null = null;

  /** Messages are handled in the order they came: a snapshot takes seconds to apply (the world is
   * drawn anew), and what follows it must not be overtaken by it. Pictures bypass the line (the
   * snapshot itself may be waiting for one); the DM's window handles all at once. */
  inbox: Promise<void> = Promise.resolve();

  /** Players' window over a room: the last op in the snapshot it applied last. */
  snapSeq = -1;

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
    return hidden.secretSites(this);
  }
  secretOf: Overlay | null = null;
  secrets: Feature[] = [];

  /** Whether this window shows the secret site `f` (the DM's always; the players' once found). */
  secretShown(f: Feature): boolean {
    return hidden.secretShown(this, f);
  }

  /** Whether site `id` (`u:<layout>:0`) is a secret one the players don't know yet. */
  secretSite(id: string): boolean {
    return hidden.secretSite(this, id);
  }

  /** DM, on the surface: the secret sites in view (nearest the middle first, at most `n`), with
   * whether the players know them (the play panel's Reveal buttons). */
  secretSitesInView(n = 4): { site: string; name: string; found: boolean }[] {
    return hidden.secretSitesInView(this, n);
  }

  /** DM: everything the players don't know about here, for the Vision menu's Hidden items: the
   * hidden tokens (and those in `keep`, shown since) and secret doors of this place and, on the
   * surface, the secret caves in view (at most `n` tokens and caves; none while the view is wider
   * than a region: `cavesFar`). `found` is whether the players have it (a token: shown). */
  hiddenInView(n = 8, keep?: ReadonlySet<string>): { items: HiddenItem[]; cavesFar: boolean } {
    return hidden.hiddenInView(this, n, keep);
  }

  /** DM: fly the map to a hidden item of `hiddenInView` and mark it with a ping on this window
   * only (the players' aren't sent it). */
  findHidden(h: HiddenItem) {
    return hidden.findHidden(this, h);
  }

  /** DM: show the secret door `k` of this place to the players, or hide it again. */
  revealDoor(k: number, found: boolean) {
    return hidden.revealDoor(this, k, found);
  }

  /** DM: show the hidden hazard `key` (`hazardKey`) to the players, or hide it again. */
  revealHazard(key: string, found: boolean) {
    return hidden.revealHazard(this, key, found);
  }

  /** DM: reveal the secret site `site` to the players, or hide it again. */
  revealSecret(site: string, found: boolean) {
    return hidden.revealSecret(this, site, found);
  }

  secretCavesOn: boolean | null = null;
  secretFound: string | null = null;
  /** Players: the DM's scene held back at a secret site (`applyScene`). */
  heldScene: Scene | null = null;
  /** Players: the scene `applyScene` was last asked for (shown or in flight). */
  sceneApplied: Scene | null = null;

  /** Player window: the DM's place pins on or off (pins show in the players' sight only). */
  setDmPlaces(on: boolean) {
    return scenes.setDmPlaces(this, on);
  }

}
