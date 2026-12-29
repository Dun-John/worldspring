// The map: Pixi application, camera, input (wheel/drag/pinch/keys with inertia), fly-to,
// and per-frame styling (zoom-adaptive hillshade and contour interval).
import { underOf } from '../world/world';
import { Application, Container, Graphics } from 'pixi.js';
import { GenClient, type Ready } from '../gen/client';
import type { KindInfo } from '../gen/client';
import { type Created, type Edits, type Feature, type GenFall, type GenIslet, type MadeSettlement, type Placed, type GenStats, type Geom, type Interior, type NamedPlaces, type Overlay, type Rect, type TownEdit, type WantTile, type WorldFile, TILE_N, SITE_MIN_LEVEL, halfToFloat, linkSites } from '../gen/protocol';
import { hillLevel } from '../editor/hill';
import { CASTLE_KINDS, castleGates } from '../editor/works';
import { layoutsOf } from '../editor/reanchor';
import { setAside } from '../ui/gazetteer';
import { BattlemapLayer, dropSharedAtlas, lavaGroundProgram, warmAtlas, type SquareInfo } from './BattlemapLayer';
import { Camera, flyPath, type CameraState } from './camera';
import { ItemAtlas } from './itemAtlas';
import { loadSprites } from './spriteCode';
import { noteMarkers } from '../ui/notes';
import { InteriorLayer, setUndergroundGrid, underProgram, warmUnderground, type InteriorStyle, type LinkFar, type Move } from './InteriorLayer';
import { precompile } from './precompile';
import { SQUARE_FT } from './scale';
import { Labels } from './Labels';
import { BridgeMarks } from './BridgeMarks';
import { TownStandins } from './TownStandins';
import { FallMarks } from './FallMarks';
import { GreatTrees } from './GreatTrees';
import { ferryFade, SeaLanes, seaLaneProgram } from './SeaLanes';
import { Waters } from './Waters';
import { HexLayer, hexPrograms, type CrawlMode } from './HexLayer';
import { HEX_DEFAULTS, hexGrid, NO_HEXES, type Hex, type HexSeen } from './hex';
import { MadeTracks } from './MadeTracks';
import { DrawnRoads } from './DrawnRoads';
import { underlay, type Underlay } from '../editor/trace/underlay.svelte';
import { TraceSprite } from './TraceSprite';
import { tracer } from '../editor/trace/tracer.svelte';
import { SketchLayer } from './SketchLayer';
import { prepareField, SECTION_FT, Sewers } from './Sewers';
import type { Sketcher } from '../editor/sketcher';
import { lookOf, shore } from '../editor/water';
import { editDirty, isMade, siteReach } from './editDirty';
import { ReliefShade, reliefFade, reliefPrograms } from './ReliefShade';
import { RIVER_Q, TileLayer, warmLeanTerrain, type LayerStats } from './TileLayer';
import { FOREST_TINT } from './palette';
import { WeatherLayer } from './WeatherLayer';
import type { Weather } from './weather/model';

/** What shows behind the map: the page's blue-grey, darker in the dark look. */
const pageColour = () => (document.documentElement.dataset.theme === 'dark' ? '#2f3a3c' : '#8aa0a8');

export interface InteriorState {
  id: string;
  name: string;
  levels: { name: string; z: number; way?: string }[];
  level: number;
}

export interface HudState {
  zoom: number;
  ftPerPx: number;
  /** World position at the centre of the view (ft). */
  center: { x: number; y: number };
  tier: string;
  cursor: { x: number; y: number; elev: number | null; square: SquareInfo | null } | null;
  fps: number;
  layer: LayerStats;
  gen: GenStats | null;
  status: string;
  /** 0..1 while the continent is generating, else null. */
  progress: number | null;
}

const STAGES: Record<string, string> = {
  plates: 'Moving tectonic plates',
  erosion: 'Eroding mountains',
  terrain: 'Shaping terrain',
  volcanoes: 'Raising volcanoes',
  climate: 'Simulating climate',
  rivers: 'Tracing rivers and lakes',
  biomes: 'Growing biomes',
  settlements: 'Founding settlements',
  roads: 'Laying roads',
  names: 'Naming the land',
  done: 'Finishing',
};
/** Share of a continent's generation per stage, for the progress bar, as measured (T0 in WASM,
 * seeds 1-3, v63): `done` is the encoding after it and the hand-over to the map. They sum to 1.
 * (Measure again when a stage is added or grows: a stage missing here holds the bar where it is.) */
const STAGE_WEIGHT: [string, number][] = [
  ['plates', 0.112],
  ['erosion', 0.26],
  ['terrain', 0.055],
  ['volcanoes', 0.007],
  ['climate', 0.025],
  ['rivers', 0.021],
  ['biomes', 0.093],
  ['settlements', 0.184],
  ['roads', 0.103],
  ['names', 0.092],
  ['done', 0.048],
];

/** A wall's length (ft). */
export function wallLength(pts: [number, number][], closed: boolean): number {
  let s = 0;
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) s += Math.hypot(pts[(i + 1) % n][0] - pts[i][0], pts[(i + 1) % n][1] - pts[i][1]);
  return s;
}

/** What a created site is, for its card (agents read `worldgen::agent::created_detail`). */
function createdDetail(c: Created): string {
  const words = (s: string) => s.replace(/_/g, ' ');
  const said = (opts: (string | false | null | undefined | 0)[]) => `Made by hand${opts.some(Boolean) ? `: ${opts.filter(Boolean).join(', ')}` : ''}`;
  const site = [c.theme && words(c.theme), c.size, c.levels && `${c.levels} level${c.levels === 1 ? '' : 's'}`];
  const under = c.kind === 'castle' ? underOf(c) : c.under && c.under !== 'none' ? c.under : null;
  const over = under && `${c.kind === 'entrance' ? 'the way down to' : 'over'} ${/^[aeiou]/.test(under) ? 'an' : /s$/.test(under) ? '' : 'a'} ${words(under)}`.replace('  ', ' ');
  if (c.kind === 'building') {
    const floors = c.floors && `${c.floors} ${c.floors === 1 ? 'storey' : 'storeys'}`;
    return said([c.func && words(c.func), c.structure === 'ruin' ? 'in ruins' : floors, c.roof && (c.roof === 'hip' ? 'hip roof' : c.roof), c.material ? `${words(c.material)} roof` : c.tint && `${c.tint} roof`, c.shape && `${c.shape} shape`]);
  }
  if (c.kind === 'castle') {
    const gates = castleGates(c).length;
    const type = CASTLE_KINDS.find((k) => k.key === c.castle_type)?.label.toLowerCase();
    const keep = c.keep_shape ?? (c.keep_poly?.length ? 'drawn' : null);
    return said([
      type && `${/^[aeiou]/.test(type) ? 'an' : 'a'} ${type}`,
      c.structure === 'ruin' && 'in ruins',
      c.keep === false && 'no keep',
      keep && (keep === 'drawn' ? 'its keep drawn too' : `a ${keep} keep`),
      c.yard_buildings === false && 'an empty yard',
      c.moat && (c.moat === 'none' ? 'no moat' : `a ${c.moat} moat`),
      gates > 1 && `${gates} gates`,
      over,
      ...site,
    ]);
  }
  if (c.kind === 'wall') {
    const g = c.gates?.length ?? 0;
    return said([c.closed && 'a ring', `${Math.round(wallLength(c.pts ?? [], !!c.closed)).toLocaleString('en-US')} ft`, g === 1 ? 'a gate' : g && `${g} gates`]);
  }
  if (isMade(c)) return `${c.kind} (added by hand)`;
  return said([over, ...site]);
}

/** A created site as a named feature (as `worldgen::agent::features` lists it). */
function createdFeature(c: Created, population?: number): Feature {
  // (A village or town added by hand: labelled as the world's own of its tier, `features.rs`, its
  // population in its detail once known, as theirs: the breadcrumbs size a settlement by it.)
  const extent = c.kind === 'building' ? 0.5 * 5280 : c.kind === 'castle' || c.kind === 'wall' ? Math.max(2 * (siteReach(c) - 100), 0.5 * 5280) : c.kind === 'plot' ? 2 * (siteReach(c) - 100) : (MADE_EXTENT_MI[c.kind] ?? 2) * 5280;
  const detail = createdDetail(c) + (isMade(c) && population ? `, pop. ${population.toLocaleString('en-US')}` : '');
  // (A place, `town::members`: a village whatever its count, as `worldgen::agent::features` lists it.)
  if (c.kind === 'place') return { id: c.id, kind: 'village', name: c.name, x: c.x, y: c.y, angle: 0, extent_ft: 5 * 5280, detail: '' };
  return { id: c.id, kind: c.kind, name: c.name, x: c.x, y: c.y, angle: 0, extent_ft: extent, detail };
}

/** Label extents (mi) of the villages and towns added by hand, as the world's own have them. */
const MADE_EXTENT_MI: Record<string, number> = { village: 5, town: 12 };
/** How far one of the world's own castles reaches from its middle, its lane left out (ft). */
const CASTLE_REACH_FT = 700;
/** Screenshots for agents (`render_view`): pixels. */
const CAPTURE_W = 1536;
const CAPTURE_H = 1024;

/** A tool that takes pointer input on the map (play mode): it can claim a pointer on its way
 * down (no pan, no pick then) and follow the pointer about while nothing is pressed. */
export interface PointerTool {
  down(x: number, y: number, e: PointerEvent): boolean;
  move(x: number, y: number, e: PointerEvent): void;
  up(x: number, y: number, e: PointerEvent): void;
  cancel(): void;
  hover(x: number, y: number): void;
  /** Draw what the tool shows over the map (screen px), every frame. */
  draw?(g: Graphics, cam: Camera): void;
  /** A double click on the map: true if the tool took it (else it goes into a building). */
  dblclick?(x: number, y: number): boolean;
  /** What its drawing shows besides the camera: while this and the camera's zoom stay the same,
   * the last frame's drawing is kept, shifted as the map pans (for a tool that draws a lot; it
   * must draw at least a quarter of the view beyond each side). */
  drawKey?(): string;
  /** The wheel over the map: true if the tool took it (else it zooms). */
  wheel?(e: WheelEvent, x: number, y: number): boolean;
  /** A click or tap the tool's `down` didn't take (a right click, say): true if the tool took
   * it (else it picks, or offers the ways on inside a site). */
  tap?(x: number, y: number, e: PointerEvent): boolean;
  /** The pointer left the map (a finger lifted leaves it too). */
  leave?(e: PointerEvent): void;
  /** Hovered again where the pointer now is when the camera moves under a still pointer (for
   * a ghost or ring that follows it). */
  readonly hoverFollows?: boolean;
  /** A second finger cancels the stroke under way (`cancel`) and pinches the map instead. */
  readonly pinchCancels?: boolean;
}

/** The rooms an open court is (a palace's court, a monastery's garth, a coaching inn's yard): what stands in one is
 * drawn on the battlemap as the building's ground floor has it. */
const COURTS = new Set(['courtyard', 'garth', 'inn yard', 'dirt yard']);

const TIERS: [number, string][] = [
  [1500, 'Continent'],
  [150, 'Region'],
  [20, 'Local'],
  [0.3, 'Site'],
  [0, 'Battlemap'],
];

/** A lost context this soon after the last: not reopening what was open (`restoreGpu`). */
const RESTORE_AGAIN_MS = 30_000;

export class MapView {
  readonly app = new Application();
  readonly cam = new Camera();
  readonly gen = new GenClient();
  geom: Geom | null = null;
  tiles: TileLayer | null = null;
  private relief: ReliefShade | null = null;
  battle: BattlemapLayer | null = null;
  /** Play's drawbridges raised, by door key (`BattlemapLayer.raisedOf`); null: all lowered. */
  bridgeRaised: ((key: string) => boolean) | null = null;
  /** Play's hidden hazards the players have found, by door key (`BattlemapLayer.foundOf`). */
  hazardFound: ((key: string) => boolean) | null = null;
  labels: Labels | null = null;
  /** What hides labels in this window (the players': play mode's), handed to each `Labels` as it
   * is made, so none draws before it has it. */
  labelConceal: Labels['conceal'] = null;
  /** Named features: the generated ones, then created sites. */
  overlay: Overlay | null = null;
  private baseOverlay: Overlay | null = null;
  /** The world file's edits as applied (labels, created sites, generators). */
  edits: Edits = {};
  private editEpoch = 0;
  /** Objects already drawn by `previewObjects` (by place), not drawn again when they arrive. */
  private previewed = new Set<string>();
  /** Sketch mode: the strokes and preview on the map, and the editor pointer input goes to. */
  sketchLayer: SketchLayer | null = null;
  /** Edit › Streets' trace picture (session-only, never in the players' window): shown while set. */
  townTrace: Underlay | null = null;
  private readonly townTraceSprite = new TraceSprite();
  private sketcher: Sketcher | null = null;
  /** The pointer drawing a stroke. */
  private sketching: number | null = null;
  /** The pointer dragging the trace picture (Adjust). */
  private adjusting: number | null = null;
  /** Tiles and chunks asked for in the last frame. */
  private lastWants = 0;
  /** Frames drawn so far. */
  private frameCount = 0;
  /** The canvas size while capturing a screenshot. */
  private captureSize: [number, number] | null = null;
  /** The map element's size, read again only after it is resized (`ResizeObserver`): read every
   * frame, it made the browser lay the page out then whenever the UI had changed (481 ms of main
   * thread in the first 22 s of a `?bench=1` run, most as the first map shows). */
  private elSize: [number, number] | null = null;
  /** The canvas's box in the window, read again only after a resize or a scroll (as `elSize`). */
  private elRect: DOMRect | null = null;
  /** How long the first view's labels took to make (`Labels.prewarm`, ms). */
  labelsPrewarmMs = 0;
  /** The building being viewed inside, if any. */
  interior: InteriorLayer | null = null;
  /** In a city's sewers: the whole network round the view (`interior` is then the section
   * in the middle of it). */
  sewers: Sewers | null = null;
  /** The zoom-out limit before going down into the sewers (they are drawn near the view only). */
  private sewerMinZoom: number | null = null;
  /** Inside a building or site: the view turned so that its plan stands north up (`turnView`). */
  northUp = false;
  /** Inside a building or site: quarter turns (0..3, clockwise) on top of north up or of the map
   * as it lies (`turnView`). Both are put back on leaving it or opening another (`onTurn`). */
  quarter = 0;
  /** Called when the view's turn changes (`cam.turn`), and when north up and the quarters are put
   * back by themselves (out of the building or site, or into another). */
  onTurn: () => void = () => {};
  /** The building or site the turn is for. */
  private turnFor: string | null = null;
  /** Roof fade: the ground floor of the hovered building at close battlemap zoom. */
  private catalog: KindInfo[] | null = null;
  private restoredAt = -Infinity;
  private peek: { id: string; layer: InteriorLayer; out: boolean } | null = null;
  private peekBusy = false;
  private lastPeekCheck = 0;
  private peekCache = new Map<string, Interior | null>();
  /** Called when entering, changing level in or leaving a building. */
  onInterior: (s: InteriorState | null) => void = () => {};
  /** Renamed features and districts (the world file's edits), for labels that arrive later. */
  renames: Record<string, string> = {};
  /** Settlements (layout order) and which have had their districts asked for. */
  private towns: { x: number; y: number; r: number; index: number; made?: boolean }[] = [];
  /** The generated villages (no district labels): where a change to their lanes redraws, without a hint. */
  private villages: { x: number; y: number; r: number; index: number }[] = [];
  /** The villages and towns added by hand as the generator last had them, their tracks' layer,
   * and the latest ask for them (an older answer is dropped). */
  private made: MadeSettlement[] = [];
  private madeTracks: MadeTracks | null = null;
  /** Roads drawn by hand (`Edits.paths`). */
  private drawnRoads: DrawnRoads | null = null;
  private madeAsk = 0;
  private readonly townHints = new Map<string, { edit: string; rects: Rect[] }>();
  private readonly streetHints = new Map<string, { records: [string, string][]; rects: Rect[] }>();
  /** (By which question: an answer to one asked before the town changed is dropped.) */
  private districtsAsked = new Map<number, number>();
  private districtAsk = 0;
  /** The last ask for the roads someone named (a later one wins). */
  private roadsAsk = 0;
  private lastDistrictCheck = 0;
  /** Business pins ("Places"): shown or not, the area asked for last, and a pending ask. */
  places = false;
  onPlaces: (on: boolean) => void = () => {};
  /** The roads someone named, as asked for after a road was renamed or hidden (the one ask for those: the app's lists use it too). */
  onNamed: (r: NamedPlaces) => void = () => {};
  /** Sea lanes between ports (Layers): shown or not. */
  seaLanes = true;
  onSeaLanes: (on: boolean) => void = () => {};
  private lanes: SeaLanes | null = null;
  /** The overland hex grid (`Edits.hexes`) over the surface map: drawn when `hexesOn` (Layers in
   * the DM's window; the play session's choice in the players'). */
  private hexLayer: HexLayer | null = null;
  /** The grid as the edits have it (each field filled in: a world without one has the default). */
  hexGrid: Hex = HEX_DEFAULTS;
  hexesOn = false;
  onHexes: (on: boolean) => void = () => {};
  /** The ferries' water legs: their own layer, shown further in than the lanes. */
  private ferryLanes: SeaLanes | null = null;
  private bridgeMarks: BridgeMarks | null = null;
  /** Towns' plans drawn while their tiles are made (`TownStandins`), and the edits they are of. */
  private standins: TownStandins | null = null;
  private standinEpoch = 0;
  /** Dev (`?holdsites`): no tile from `SITE_MIN_LEVEL` is asked for, so the stand-ins stay. */
  private readonly holdSites = import.meta.env.DEV && new URLSearchParams(location.search).has('holdsites');
  /** The world's waterfalls (`GenClient.falls`, asked for once a world is in) and their map marks. */
  private falls: GenFall[] = [];
  private fallMarks: FallMarks | null = null;
  private greatTrees: GreatTrees | null = null;
  private secretCaves: boolean | null = null;
  private caveShown: ((site: string) => boolean) | null = null;
  private placesRect: [number, number, number, number] | null = null;
  /** Bumped when buildings are changed by hand: an answer asked for before is dropped. */
  private placesEpoch = 0;
  private placesBusy = false;
  onHud: (s: HudState) => void = () => {};
  /** A click (not a drag) on the map: world and screen position. */
  onPick: (x: number, y: number, sx: number, sy: number) => void = () => {};
  /** Inside a site, a click: the ways on from that square (empty elsewhere) and the screen
   * position, for a menu. */
  onMoves: (moves: Move[], sx: number, sy: number) => void = () => {};
  private longPress: { id: number; x: number; y: number; timer: number } | null = null;
  private longPressAt = -1e9;
  /** The menu opened under a finger: the touchend that lifts it is swallowed (else it clicks an item). */
  private menuTouch = false;
  /** Touch and pen have no right button, and iOS Safari sends no contextmenu: a held press opens the menu. */
  private armLongPress(e: PointerEvent) {
    this.cancelLongPress();
    if (e.pointerType === 'mouse' || this.sketcher || this.tool || this.interiorStyle.player) return;
    const [id, x, y] = [e.pointerId, e.clientX, e.clientY];
    const timer = window.setTimeout(() => {
      this.longPress = null;
      if (this.openNotesMenu(x, y)) {
        this.longPressAt = performance.now();
        this.menuTouch = true;
        this.tap = null;
      }
    }, 500);
    this.longPress = { id, x, y, timer };
  }
  private cancelLongPress() {
    if (this.longPress) window.clearTimeout(this.longPress.timer);
    this.longPress = null;
  }
  /** The one place the inside menu (ways on, a room's notes, a note here) opens from a right-click or long-press. */
  private openNotesMenu(clientX: number, clientY: number): boolean {
    if (this.inputOff) return false;
    const r = this.app.canvas.getBoundingClientRect();
    const [x, y] = this.cam.screenToWorld(clientX - r.left, clientY - r.top);
    const site = this.interiorAt(x, y);
    const notes = site?.noteMoves(x, y) ?? [];
    if (!site || !notes.length) return false;
    this.onMoves([...site.movesAt(x, y), ...notes], clientX - r.left, clientY - r.top);
    return true;
  }
  /** The DM clicked a point note's marker inside (`m:` id). */
  onNote: (id: string) => void = () => {};
  /** The DM clicked a room inside where there is no way on (`r:` id). */
  onRoom: (id: string) => void = () => {};
  /** The features changed outside `setEdits` (the populations of the settlements added by hand,
   * once the generators have them). */
  onOverlay: (overlay: Overlay) => void = () => {};
  private tap: { x: number; y: number; t: number } | null = null;
  /** When set, called each frame to drive the camera (benchmarks); input is ignored. */
  driver: ((now: number) => CameraState | null) | null = null;
  /** Map input off (the player window while the DM holds its camera). */
  locked = false;
  /** Zoom only, no panning or going anywhere (the players' window while its view follows a
   * token or the party: it keeps them centred). Zooming keeps the middle of the view. */
  zoomOnly = false;
  /** Players' window: false while the DM holds the view, so no floor change (keys, buttons). */
  canChangeLevel: () => boolean = () => true;
  /** Play mode: tokens and templates (under the labels), fog, rulers and pings (over all). */
  readonly playUnder = new Container();
  readonly playOver = new Container();
  /** The weather over the surface (`WeatherLayer`), and what decides it: the weather asked for at
   * a world point, the view's middle (set by the app: the weather store's, or the play session's). */
  readonly weather = new WeatherLayer();
  weatherAt: (cx: number, cy: number) => Weather | null = () => null;
  /** The world's seed (random weather is drawn from it). */
  worldSeed = 0;
  /** Takes pointer input before panning and picking (play mode tools). */
  tool: PointerTool | null = null;
  /** Plots drawn by hand, outlined while the Build panel is open (`setPlotOutlines`). */
  private readonly plotLayer = new Graphics();
  private plotOutlines: { poly: [number, number][]; color: number }[] = [];
  private plotDrawn = '';
  /** What the tool draws over everything (`PointerTool.draw`). */
  private readonly toolLayer = new Graphics();
  private toolDrawn = false;
  /** The drawing kept from the last frame: its key and tool (`PointerTool.drawKey`). */
  private toolKey: string | null = null;
  private toolKeyOf: PointerTool | null = null;
  /** The camera (centre, zoom) a `hoverFollows` tool was last hovered at. */
  private readonly hoverCam = [NaN, NaN, NaN];
  private toolAt: [number, number] = [0, 0];
  private toolPointer: number | null = null;
  /** Where the tool's pointer is (client px). */
  private toolClient = { x: 0, y: 0 };
  /** Called every frame after the camera moved and the map updated. */
  onFrame: ((now: number) => void) | null = null;
  /** How interiors draw doors and what they keep from the players. */
  readonly interiorStyle: InteriorStyle;
  /** The way last taken (a door, stairs, a grate, an entrance clicked on the map; world ft),
   * and where the way into another site came out: play mode brings tokens along there. */
  lastWay: { at: [number, number]; kind: string; t: number } | null = null;
  lastArrival: { at: [number, number]; t: number } | null = null;

  private el!: HTMLElement;
  private vel = { x: 0, y: 0, z: 0 };
  private drag: { id: number; x: number; y: number; t: number } | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private lastTap: { x: number; y: number; t: number } | null = null;
  private lastPointerType = 'mouse';
  private pinchDist = 0;
  private fly: { path: ReturnType<typeof flyPath>; start: number; ms: number } | null = null;
  private cursor: { sx: number; sy: number } | null = null;
  private frameTimes: number[] = [];
  private lastFrame = performance.now();
  /** The camera at the last frame, and when it last moved (or was dragged). */
  private lastCam: [number, number, number] = [0, 0, 0];
  private movedAt = performance.now();
  /** Per-frame CPU timings (ms) of the last frame, for the benchmark's slow-frame breakdown. */
  prof = { tiles: 0, labels: 0, play: 0, uploads: 0, render: 0, gpu: 0, frame: 0, ev: '' };
  /** CPU time (ms) of play mode in the last frame (part of `labels` in the profile). */
  private playMs = 0;
  /** Worker messages (tiles, chunks) received since the last frame. */
  private received = 0;
  /** CPU time of the last Pixi render (ms). */
  private renderMs = 0;
  /** GPU time of a recent render (ms; with ?gpu=1 only). */
  private gpuMs = 0;
  /** Smoothed camera velocity (ft/ms) for predictive tile prefetch. */
  private camVel: [number, number] = [0, 0];
  private prevCenter: [number, number] = [0, 0];
  private lastHud = 0;
  private genStats: GenStats | null = null;
  private status = 'starting';
  /** How long the last continent took to generate (ms, in the worker that made it). */
  t0Ms = 0;
  private exagFactor = 1;
  /** The progress bar as last shown (0..1 while a continent generates, else null): it only grows. */
  private progress: number | null = null;
  /** The generator's last stage report: the bar there, where that stage ends, and when. */
  private stage: { base: number; end: number; at: number } | null = null;
  /** When the continent's first stage was reported (its pace so far sets how the bar moves on). */
  private genStarted = 0;
  /** Shaders compiled and sprites drawn (`warmGpu`). */
  private warmed = false;
  private lastWantKey = '';

  /** Its own keys (zoom, pan, grid, floors…); the map's window turns them off and drives the
   * map through the methods below from its shortcuts. */
  private readonly ownKeys: boolean;
  /** The battlemap grid shown (kept across worlds). */
  private gridOn = true;
  /** Tree crowns shown on battlemaps (the canopy toggle: else trunks and a faint ring; display only). */
  private canopyOn = true;

  /** `player`: the players' window at a local table (DM-only things are left out). */
  constructor(
    readonly role: 'dm' | 'player' = 'dm',
    opts: { keys?: boolean } = {},
  ) {
    this.interiorStyle = { player: role === 'player', doors: null };
    this.ownKeys = opts.keys ?? true;
  }

  /** Input is off: a script drives the camera, or the DM holds it. */
  get inputOff(): boolean {
    return !!this.driver || this.locked;
  }

  /** A pointer is down on the map (panning, pinching or pressing for a tool). */
  get pointerDown(): boolean {
    return this.pointers.size > 0 || this.toolPointer !== null;
  }

  /** The canvas's box in the window (cached: for what runs every frame). */
  get canvasRect(): DOMRect {
    return (this.elRect ??= this.app.canvas.getBoundingClientRect());
  }

  /** Zoom by a nudge (log2 px per ft a frame, eased like the wheel). */
  zoomBy(dz: number) {
    if (this.inputOff) return;
    this.fly = null;
    this.vel.z += dz;
  }

  panBy(dx: number, dy: number) {
    if (this.inputOff || this.zoomOnly) return;
    this.fly = null;
    this.cam.panPixels(dx, dy);
  }

  /** Fly out to the whole map. */
  fitWorld() {
    const g = this.geom;
    if (!g || this.inputOff || this.zoomOnly) return;
    this.flyTo({ cx: g.map_w_ft / 2, cy: g.map_h_ft / 2, zoom: Math.max(this.cam.minZoom, this.cam.fitZoom(g.map_w_ft, g.map_h_ft)) });
  }

  /** Up (1) or down (-1) a floor inside a building or site. */
  levelBy(d: number) {
    if (this.interior && this.canChangeLevel()) this.setInteriorLevel(this.interior.currentLevel + d);
  }

  get grid(): boolean {
    return this.gridOn;
  }

  setGrid(on: boolean) {
    this.gridOn = on;
    setUndergroundGrid(on);
    this.battle?.setGrid(on);
  }

  get canopy(): boolean {
    return this.canopyOn;
  }

  /** Tree crowns on the battlemap, or only their trunks (kept by the map across worlds). */
  setCanopy(on: boolean) {
    this.canopyOn = on;
    this.battle?.setCanopy(on);
    if (this.greatTrees) this.greatTrees.canopy = on;
  }

  /** Where interiors go in the stage: above the map and battlemap, under tokens and labels. */
  private get interiorIndex(): number {
    return this.playUnder.parent === this.app.stage ? this.app.stage.getChildIndex(this.playUnder) : this.app.stage.children.length;
  }

  async mount(el: HTMLElement) {
    this.el = el;
    new ResizeObserver(() => (this.elSize = this.elRect = null)).observe(el);
    // (The canvas's place in the window moves only with a resize or a scroll.)
    const moved = () => (this.elRect = null);
    window.addEventListener('resize', moved, { passive: true });
    window.addEventListener('scroll', moved, { capture: true, passive: true });
    await this.app.init({
      resizeTo: el,
      background: pageColour(),
      antialias: false,
      preference: 'webgl',
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });
    // (The canvas's clear colour is the page's, so it follows the look.)
    new MutationObserver(() => (this.app.renderer.background.color = pageColour())).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    el.appendChild(this.app.canvas);
    InteriorLayer.renderer = this.app.renderer;
    // Time Pixi's render (batching, lazy Graphics tessellation, texture uploads, GL calls that
    // wait on the GPU) for the frame profile.
    // With ?gpu=1, also GPU time per render (timer queries; results arrive a few frames
    // later). Opt-in: the disjoint check is a synchronous round trip to the GPU process.
    const renderer = this.app.renderer;
    const render = renderer.render.bind(renderer);
    const gl = (renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
    const timer = gl && new URLSearchParams(location.search).has('gpu') ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
    const queries: WebGLQuery[] = [];
    renderer.render = ((...args: Parameters<typeof render>) => {
      const t = performance.now();
      const q = timer && gl && queries.length < 6 ? gl.createQuery() : null;
      if (q) gl!.beginQuery(timer!.TIME_ELAPSED_EXT, q);
      const out = render(...args);
      if (q) {
        gl!.endQuery(timer!.TIME_ELAPSED_EXT);
        queries.push(q);
      }
      while (gl && queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) {
        const done = queries.shift()!;
        if (!gl.getParameter(timer!.GPU_DISJOINT_EXT)) this.gpuMs = gl.getQueryParameter(done, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(done);
      }
      this.renderMs = performance.now() - t;
      return out;
    }) as typeof renderer.render;
    // (Shaders are compiled in the background and warmed while the first continent generates:
    // `warmGpu`, `warmBattle`, then `warmUnder`.)
    const stub = { max_level: 0, domain_ft: 1, sea_level_ft: 0, map_w_ft: 1, map_h_ft: 1 } as Geom;
    // The GPU's copies are gone: Pixi uploads again what it has the data for, not what was drawn.
    this.app.canvas.addEventListener('webglcontextrestored', () => void this.restoreGpu());
    this.gen.onCatalog = (catalog) => void this.warmBattle(stub, catalog);
    this.gen.onTile = (t, epoch) => {
      this.received++;
      this.tiles?.receive(t, epoch);
    };
    this.gen.onBattlemap = (l, x, y, chunk, epoch) => {
      this.received++;
      this.battle?.receive(l, x, y, chunk, epoch);
    };
    this.gen.onStats = (s) => (this.genStats = s);
    this.gen.onProgress = (stage, frac) => {
      this.status = `${STAGES[stage] ?? stage}…`;
      let start = 0;
      const i = STAGE_WEIGHT.findIndex(([s]) => s === stage);
      if (i < 0 || this.progress === null) return;
      for (let k = 0; k < i; k++) start += STAGE_WEIGHT[k][1];
      const w = STAGE_WEIGHT[i][1];
      // (`done` comes once T0 is made: the encoding and the hand-over still to come.)
      const f = stage === 'done' ? 0 : frac;
      const now = performance.now();
      if (this.progress === 0 && !this.stage) this.genStarted = now;
      this.stage = { base: Math.max(this.progress, start + w * f), end: start + w, at: now };
    };
    this.gen.onError = (m) => {
      console.error('[gen]', m);
      this.status = `error: ${m}`;
    };
    this.bindInput();
    this.app.ticker.add(() => this.frame());
  }

  /** After a lost context (a phone switching apps, a GPU crash): make again what was only ever
   * on the GPU, the sprites and what is drawn with them, where the map is. */
  private async restoreGpu() {
    if (!this.geom || !this.battle || !this.catalog) return;
    const renderer = this.app.renderer;
    this.relief?.reset();
    dropSharedAtlas();
    ItemAtlas.drop(renderer);
    const open = this.interior ? { id: this.interior.interior.id, level: this.interior.currentLevel } : null;
    this.exitBuilding();
    this.peek?.layer.destroy();
    this.peek = null;
    const at = this.app.stage.getChildIndex(this.battle.container);
    this.battle.destroy();
    this.app.stage.addChildAt(this.makeBattle(this.geom, this.catalog).container, at);
    this.lastWantKey = '';
    // (Lost again right after reopening it: leave it shut, it may be what loses the context.)
    const now = performance.now();
    const again = now - this.restoredAt < RESTORE_AGAIN_MS;
    this.restoredAt = now;
    if (open && !again) await this.enterBuilding(open.id, { level: open.level });
  }

  private makeBattle(geom: Geom, catalog: KindInfo[]) {
    this.catalog = catalog;
    this.battle = new BattlemapLayer(geom, this.app.renderer, catalog, this.role === 'player');
    this.battle.setGrid(this.gridOn);
    this.battle.setCanopy(this.canopyOn);
    this.battle.craters = this.tiles?.craters ?? [];
    this.battle.raisedOf = (key) => !!this.bridgeRaised?.(key);
    this.battle.foundOf = (key) => !!this.hazardFound?.(key);
    this.battle.sprites = this.edits.sprites ?? {};
    if (this.secretCaves !== null) this.battle.showSecretCaves = this.secretCaves;
    this.battle.secretCaveShown = this.caveShown;
    this.battle.setFalls(this.falls);
    this.battle.warmup();
    return this.battle;
  }

  /** Whether layout `index` is a town (with streets to edit), not a village or a site. */
  hasTown(index: number): boolean {
    return this.towns.some((t) => t.index === index);
  }

  /** The town (layout index) whose patches lie round (x, y): the nearest within 2.3 of its
   * radii (its farms and sprawl), else -1. Villages have none. */
  townAt(x: number, y: number): number {
    let best = -1;
    let bestD = 2.3;
    for (const t of this.towns) {
      const d = Math.hypot(x - t.x, y - t.y) / Math.max(1, t.r);
      if (d < bestD) [best, bestD] = [t.index, d];
    }
    return best;
  }

  /** The rectangles a change to town `key` redraws (the generator's, from the ward editor),
   * taken when edits holding `edit` for it come in; any other change redraws all it reaches. */
  hintTown(key: string, edit: TownEdit | null, rects: Rect[]) {
    this.townHints.set(key, { edit: JSON.stringify(edit), rects });
  }

  /** What a change to a hand town's streets (`Edits.streets`, layout `li`) redraws: `rects`, as
   * long as its records come out as `records` (null: removed) when the edits arrive. */
  hintStreets(li: string, records: Record<string, unknown>, rects: Rect[]) {
    this.streetHints.set(li, { records: Object.entries(records).map(([k, v]) => [k, JSON.stringify(v ?? null)]), rects });
  }

  /** At town zoom, ask once for the districts of each town in view (or its cemeteries by the roads
   * out: up to 1,100 ft past its gates, `town::cemetery`). */
  private askDistricts() {
    if (!this.labels || this.cam.ppf < 1 / 16) return;
    const [x0, y0, x1, y1] = this.cam.viewRect();
    const labels = this.labels;
    for (const t of this.towns) {
      const r = t.r + 1200;
      if (this.districtsAsked.has(t.index) || t.x + r < x0 || t.x - r > x1 || t.y + r < y0 || t.y - r > y1) continue;
      const ask = ++this.districtAsk;
      this.districtsAsked.set(t.index, ask);
      void this.gen.districts(t.index).then((list) => {
        if (this.labels === labels && this.districtsAsked.get(t.index) === ask) labels.addDistricts(list, this.renames);
      });
    }
  }

  /** The great trees, as they stand now (asked once the generators have the edits). */
  private askGreatTrees() {
    const layer = this.greatTrees;
    void this.gen.greatTrees().then((list) => {
      if (layer === this.greatTrees) layer?.set(list ?? []);
    }, () => {});
  }

  /** Letter the roads someone named as the generators have them now. */
  private askRoads() {
    const [labels, n] = [this.labels, ++this.roadsAsk];
    void this.gen.named().then((r) => {
      if (this.labels !== labels || n !== this.roadsAsk) return;
      labels?.setRoads(r.labels, r.walls ?? []);
      this.onNamed(r);
    });
  }

  /** Show business names on the map (as pins) or not. */
  setPlaces(on: boolean) {
    this.places = on;
    this.labels?.setPlaces(on && !this.interior);
    this.onPlaces(on);
  }

  /** The hex grid as drawn last frame (for checks). */
  get hexStats(): { alpha: number; numbers: number } {
    return { alpha: this.hexLayer?.alpha ?? 0, numbers: this.hexLayer?.shownNumbers ?? 0 };
  }

  /** A hex crawl over the surface (play): the players' wash (1) or the DM's hatch (2) over the
   * hexes not in `seen`, or none (0). `seen` is kept: call again once it changes. */
  setHexCrawl(mode: CrawlMode, seen: HexSeen) {
    this.hexCrawl = mode;
    this.hexSeen = seen;
    this.hexLayer?.setCrawl(mode, seen);
  }
  private hexCrawl: CrawlMode = 0;
  private hexSeen: HexSeen = NO_HEXES;

  /** The DM's window in play: the grid's lines shown while the players have them, Layers or not. */
  setHexPlay(shown: boolean) {
    this.hexPlay = shown;
  }
  private hexPlay = false;

  /** The hex crawl as drawn last frame (for checks). */
  get crawlStats(): { mode: CrawlMode; shown: boolean; washed: boolean; writes: number } {
    return { mode: this.hexCrawl, shown: this.hexLayer?.crawlShown ?? false, washed: this.hexLayer?.washed ?? false, writes: this.hexLayer?.maskWrites ?? 0 };
  }

  /** The hex grid shown or not (Layers). */
  setHexes(on: boolean) {
    this.setHexGrid(this.hexGrid, on);
    this.onHexes(on);
  }

  /** Draw `grid` over the surface map (`shown`), or not: the players' window sets it from the play
   * session, the DM's from Layers (`setHexes`) with the grid the edits have (`setEdits`). */
  setHexGrid(grid: Hex, shown: boolean) {
    this.hexGrid = grid;
    this.hexesOn = shown;
    if (this.hexLayer && this.geom) this.hexLayer.set(grid, this.geom.map_w_ft, this.geom.map_h_ft);
  }

  /** Ground and water's surface (ft) at a world point as the finest loaded tile has them, or null. */
  surfaceAt(x: number, y: number): [number, number] | null {
    return this.tiles?.surfaceAt(x, y) ?? null;
  }

  setSeaLanes(on: boolean) {
    this.seaLanes = on;
    if (this.lanes) this.lanes.on = on;
    if (this.ferryLanes) this.ferryLanes.on = on;
    this.onSeaLanes(on);
  }

  /**
   * Ask the generator for the villages and towns added by hand as it now has them (after the
   * edits sent so far): their tracks are drawn, the towns among them get district labels and the
   * ward editor, and, with `invalidate`, what changed is made again: the site tiles over each
   * layout's reach, the battlemaps over its pad and track, as it was and as it is.
   */
  private refreshMade(invalidate: boolean) {
    const ask = ++this.madeAsk;
    const tracks = this.madeTracks;
    void this.gen.made().then((list) => {
      if (ask !== this.madeAsk || !list || !tracks || tracks !== this.madeTracks) return;
      const key = (m: MadeSettlement) => JSON.stringify(m);
      const was = new Map(this.made.map((m) => [m.id, m]));
      const now = new Set(list.map((m) => m.id));
      const changed: MadeSettlement[] = [];
      for (const m of list) {
        const o = was.get(m.id);
        if (o && key(o) === key(m)) continue;
        changed.push(m);
        if (o) changed.push(o);
      }
      for (const o of this.made) if (!now.has(o.id)) changed.push(o);
      this.made = list;
      tracks.set(list);
      const pops = new Map(list.map((m) => [m.id, m.population]));
      const stale = (f: Feature) => (f.kind === 'village' || f.kind === 'town') && pops.has(f.id) && !f.detail?.includes(`pop. ${pops.get(f.id)!.toLocaleString('en-US')}`);
      if (this.overlay?.features.some(stale)) {
        const created = new Map((this.edits.created ?? []).map((c) => [c.id, c]));
        this.overlay = { ...this.overlay, features: this.overlay.features.map((f) => (stale(f) && created.has(f.id) ? { ...createdFeature(created.get(f.id)!, pops.get(f.id)), name: f.name } : f)) };
        this.onOverlay(this.overlay);
      }
      this.towns = [...this.towns.filter((t) => !t.made), ...list.filter((m) => m.tier === 'town').map((m) => ({ x: m.x, y: m.y, r: 12 * Math.sqrt(m.population), index: m.layout, made: true }))];
      for (const m of changed) {
        this.districtsAsked.delete(m.layout);
        this.labels?.forgetTown(m.layout);
      }
      if (!invalidate || !changed.length) return;
      this.placesRect = null;
      this.placesEpoch++;
      const rects: Rect[] = changed.map((m) => [m.x - m.reach, m.y - m.reach, m.x + m.reach, m.y + m.reach]);
      const battleRects = changed.map((m) => m.rect);
      const epoch = ++this.editEpoch;
      this.gen.setEdits(this.edits, rects, epoch, battleRects);
      this.tiles?.invalidate(rects, SITE_MIN_LEVEL, epoch);
      this.battle?.invalidate([...rects, ...battleRects], epoch);
      this.lastWantKey = '';
    });
  }

  /** The villages and towns added by hand as drawn last (for checks): how many, the track
   * segments drawn and whether the track layer shows. */
  get madeStats(): { count: number; towns: number; segments: number; visible: boolean; made: MadeSettlement[] } {
    return { count: this.made.length, towns: this.towns.filter((t) => t.made).length, segments: this.madeTracks?.segments ?? 0, visible: !!this.madeTracks?.container.visible, made: this.made };
  }

  /** The waterfall marks as drawn last (for checks): how many, of how many falls, and the
   * falls drawn on the battlemap's chunks (with their caves, how many of them show, and whether all do). */
  get fallStats(): { drawn: number; total: number; visible: boolean; battle: number; caves: number; cavesShown: number; secretCaves: boolean } {
    const f = this.fallMarks;
    const b = this.battle?.fallStats ?? { falls: 0, caves: 0, cavesShown: 0, secretCaves: false };
    return { drawn: f?.drawn ?? 0, total: f?.total ?? 0, visible: !!f?.container.visible, battle: b.falls, caves: b.caves, cavesShown: b.cavesShown, secretCaves: b.secretCaves };
  }

  /** Whether the battlemap draws the hidden caves behind waterfalls (the DM's view: on; the players'
   * window: off until play reveals them). */
  showSecretCaves(on: boolean) {
    this.secretCaves = on;
    if (this.battle) this.battle.showSecretCaves = on;
  }

  /** Per cave (by its site, `u:N:0`): drawn although `showSecretCaves` is off. Play mode sets it in
   * the players' window to the caves they have found. */
  get secretCaveShown(): ((site: string) => boolean) | null {
    return this.caveShown;
  }
  set secretCaveShown(fn: ((site: string) => boolean) | null) {
    this.caveShown = fn;
    if (this.battle) this.battle.secretCaveShown = fn;
  }

  /** The bridge marks as drawn last (for checks): how many, of how many crossings. */
  get bridgeStats(): { drawn: number; total: number; visible: boolean } {
    const b = this.bridgeMarks;
    return { drawn: b?.drawn ?? 0, total: b?.total ?? 0, visible: !!b?.container.visible };
  }

  /** The sea lanes as drawn last (for checks): segments, and the strength shown (0: hidden). */
  get laneStats(): { segments: number; alpha: number; visible: boolean; ferrySegments: number; ferryAlpha: number; ferryVisible: boolean } {
    const l = this.lanes;
    const f = this.ferryLanes;
    return { segments: l?.segments ?? 0, alpha: l?.alpha ?? 0, visible: !!l?.container.visible, ferrySegments: f?.segments ?? 0, ferryAlpha: f?.alpha ?? 0, ferryVisible: !!f?.container.visible };
  }

  /** While Places is on at town zoom: ask for the businesses round the view once it has moved
   * off the area asked for last (the view and half again each way). */
  private askPlaces() {
    const labels = this.labels;
    if (!this.places || !labels || this.interior || this.placesBusy || this.cam.ppf < 1 / 8) return;
    const [x0, y0, x1, y1] = this.cam.viewRect();
    const r = this.placesRect;
    if (r && x0 >= r[0] && y0 >= r[1] && x1 <= r[2] && y1 <= r[3]) return;
    const [w, h] = [x1 - x0, y1 - y0];
    const rect: [number, number, number, number] = [x0 - w / 2, y0 - h / 2, x1 + w / 2, y1 + h / 2];
    this.placesBusy = true;
    const epoch = this.placesEpoch;
    void this.gen
      .inView(rect)
      .then((hits) => {
        if (this.labels !== labels || epoch !== this.placesEpoch) return;
        labels.addPlaces(
          hits.filter((h): h is Extract<typeof h, { kind: 'building' }> => h.kind === 'building'),
          this.renames,
        );
        this.placesRect = rect;
      })
      .finally(() => (this.placesBusy = false));
  }

  /** Roof fade: at battlemap zoom (a 5-ft square ≥ 8 px) the roof of the building
   * under the mouse fades away to show its ground floor. */
  private updatePeek(now: number) {
    const p = this.peek;
    if (p) {
      p.layer.update(this.cam);
      const target = p.out ? 0 : 1;
      p.layer.container.alpha += (target - p.layer.container.alpha) * 0.2;
      if (p.out && p.layer.container.alpha < 0.03) {
        p.layer.destroy();
        this.peek = null;
      }
    }
    const close = !this.interior && !!this.battle && this.battle.stats.alpha > 0.4 && this.cam.ppf * 5 >= 8 && this.lastPointerType === 'mouse';
    if (!close || !this.cursor) {
      if (this.peek) this.peek.out = true;
      return;
    }
    if (this.peekBusy || now - this.lastPeekCheck < 120) return;
    this.lastPeekCheck = now;
    this.peekBusy = true;
    const [x, y] = this.cam.screenToWorld(this.cursor.sx, this.cursor.sy);
    void (async () => {
      try {
        const hit = await this.gen.query(x, y);
        // (Players crawling: nothing seen inside in a hex not explored.)
        // (Nor what lies under a way down, a sewer's grate or mouth, a dungeon's entrance: no roof fades there.)
        const under = !!this.interiorStyle.player && hit?.kind === 'building' && /^[uwky]:/.test(hit.id);
        const id = hit?.kind === 'building' && !under && !(this.hexCrawl === 1 && this.hexLayer?.unexplored(x, y)) ? hit.id : null;
        if (id === this.peek?.id && this.peek) {
          this.peek.out = false;
          return;
        }
        if (this.peek) this.peek.out = true;
        if (!id || this.interior || !this.geom) return;
        let it = this.peekCache.get(id);
        if (it === undefined) {
          it = await this.gen.interior(id);
          this.peekCache.set(id, it);
          if (this.peekCache.size > 64) this.peekCache.delete(this.peekCache.keys().next().value!);
        }
        if (!it || this.interior) return;
        this.peek?.layer.destroy();
        if (this.battle) InteriorLayer.paving = this.battle.stoneAt(Math.floor(it.origin[0] / SQUARE_FT), Math.floor(it.origin[1] / SQUARE_FT));
        const layer = new InteriorLayer(it, this.geom.sea_level_ft, true, false, this.interiorStyle);
        layer.container.alpha = 0;
        this.app.stage.addChildAt(layer.container, this.interiorIndex);
        this.peek = { id, layer, out: false };
      } finally {
        this.peekBusy = false;
      }
    })();
  }

  /** Go inside a building or a site, over the map, framed; false if it can't be entered.
   * `keep`: on that level, the camera staying where it is; `from`: arriving at this site's way
   * back to that one (a trapdoor, stairs or ladder between sites), or at a level and square (a
   * paired exit's far end). A city's sewers open as one
   * network (`Sewers`); a section's undercroft on its own. `stay`: stepping down into the sewers
   * (a grate, a way in), the camera keeps its zoom and place, as between a building's levels. */
  async enterBuilding(id: string, keep?: { level: number }, from?: string | LinkFar, stay = false): Promise<boolean> {
    this.unmarkUnless(id);
    const it = await this.gen.interior(id);
    if (it) await this.nameWays(it);
    if (!it || !this.geom) {
      // (Nothing opened: a room picked in it is not marked.)
      if (InteriorLayer.picked?.startsWith(`r:${id}:`)) this.markRoom(null);
      return false;
    }
    const back = typeof from === 'string' ? linkIn(it, from) : from && from.level < it.levels.length ? from : null;
    const level = back?.level ?? keep?.level ?? it.entry_level;
    const sewer = id.startsWith('w:') && level === it.entry_level;
    stay &&= sewer;
    // (The players' window: a sewer section as they know it.)
    const seen = sewer ? InteriorLayer.seenBy(it, this.interiorStyle).shown : it;
    // Underground, the level one arrives on is shaded in a worker first (no stall here).
    const fields = /^[uwky]:/.test(id) && !(sewer && this.sewers?.layout === Number(id.split(':')[1])) ? new Map([[level, await prepareField(seen, level)]]) : undefined;
    if (!this.geom) return false;
    let layer: InteriorLayer;
    if (sewer) {
      const layout = Number(id.split(':')[1]);
      if (this.sewers?.layout === layout) {
        // Already down there: that section is the one in view.
        layer = this.sewers.layerOf(it);
        this.interior = layer;
      } else {
        this.exitBuilding(true);
        this.dropPeek();
        this.sewers = new Sewers(layout, this.gen, this.geom.sea_level_ft, this.interiorStyle, it, fields?.get(level), seen);
        this.app.stage.addChildAt(this.sewers.container, this.interiorIndex);
        layer = this.interior = this.sewers.layerOf(it);
        // Only the sections round the view are drawn: no further out than a few across.
        this.sewerMinZoom = this.cam.minZoom;
        this.cam.minZoom = Math.max(this.cam.minZoom, Math.log2(Math.max(this.cam.width, this.cam.height) / (SECTION_FT * 5)));
        if (this.cam.zoom < this.cam.minZoom) this.cam.zoom = this.cam.minZoom;
        this.labels?.setPlaces(false);
      }
    } else {
      this.exitBuilding(true);
      this.dropPeek();
      if (this.battle) InteriorLayer.paving = this.battle.stoneAt(Math.floor(it.origin[0] / SQUARE_FT), Math.floor(it.origin[1] / SQUARE_FT));
      layer = new InteriorLayer(it, this.geom.sea_level_ft, false, false, this.interiorStyle, false, fields, level);
      layer.prefetch(prepareField);
      this.interior = layer;
      // Above the map and battlemap, under tokens and labels.
      this.app.stage.addChildAt(layer.container, this.interiorIndex);
      // Business pins belong to the streets outside.
      this.labels?.setPlaces(false);
    }
    if (back) {
      const [wx, wy] = layer.toWorld(back.x + 0.5, back.y + 0.5);
      this.lastArrival = { at: [wx, wy], t: performance.now() };
      if (!stay) this.flyTo({ cx: wx, cy: wy, zoom: Math.max(this.cam.zoom, 1.5) });
      else {
        // (Stepping down: the view stays put, unless the way in is off screen.)
        const [sx, sy] = this.cam.worldToPage(wx, wy);
        if (sx < 0 || sy < 0 || sx > this.cam.width || sy > this.cam.height) this.flyTo({ cx: wx, cy: wy, zoom: this.cam.zoom });
      }
      this.emitInterior();
      return true;
    }
    if (keep || stay) {
      this.emitInterior();
      return true;
    }
    // Frame the building, or underground the floor of the level one arrives on.
    let [x0, y0, x1, y1] = [0, 0, it.nx, it.ny];
    if (layer.underground) {
      const lv = it.levels[level];
      [x0, y0, x1, y1] = [it.nx, it.ny, 0, 0];
      lv.cells.forEach((c, k) => {
        if (c < 0) return;
        const [i, j] = [k % it.nx, Math.floor(k / it.nx)];
        [x0, y0, x1, y1] = [Math.min(x0, i), Math.min(y0, j), Math.max(x1, i + 1), Math.max(y1, j + 1)];
      });
    }
    const [cx, cy] = layer.toWorld((x0 + x1) / 2, (y0 + y1) / 2);
    const size = Math.max(x1 - x0, y1 - y0) * 5 * 1.3;
    const zoom = Math.min(this.cam.maxZoom, Math.log2((Math.min(this.cam.width, this.cam.height) * 0.85) / size));
    this.flyTo({ cx, cy, zoom });
    this.emitInterior();
    return true;
  }

  private dropPeek() {
    this.peek?.layer.destroy();
    this.peek = null;
  }

  /** The building or site drawn under a world point: in the sewers, that point's section. */
  interiorAt(x: number, y: number): InteriorLayer | null {
    return this.sewers?.layerAt(x, y) ?? this.interior;
  }

  /** The site being designed (its draft is shown, `showInterior`): edits to its design don't
   * reload it, and Esc doesn't leave it. */
  designing: string | null = null;
  private shown = 0;

  /** Show `it` in place of the site we are in (the designer's draft), on the level in view
   * (counted from the top: levels come and go at the bottom), the camera staying. */
  async showInterior(it: Interior): Promise<void> {
    const layer = this.interior;
    if (!layer || this.sewers || !this.geom || layer.interior.id !== it.id) return;
    const ticket = ++this.shown;
    const level = Math.max(0, Math.min(it.levels.length - 1, layer.currentLevel + it.levels.length - layer.interior.levels.length));
    // (Underground floors are shaded in a worker first; a building's need nothing.)
    const field = /^[uwky]:/.test(it.id) ? await prepareField(it, level) : null;
    if (ticket !== this.shown || this.interior !== layer || !this.geom) return;
    const next = new InteriorLayer(it, this.geom.sea_level_ft, false, false, this.interiorStyle, false, field ? new Map([[level, field]]) : undefined, level);
    const at = this.app.stage.getChildIndex(layer.container);
    layer.destroy();
    this.app.stage.addChildAt(next.container, at);
    this.interior = next;
    next.update(this.cam);
    this.emitInterior();
  }

  /** Draw the building or site again (doors opened or shut, play mode on or off). */
  redrawInterior() {
    if (this.sewers) this.sewers.redraw();
    else this.interior?.redraw();
  }

  /** Take a way on from a square: to another level, out to the surface, or into another site. */
  async move(m: Move) {
    if (!this.interior || m.kind === 'room' || m.kind === 'note') return;
    this.onMoves([], 0, 0);
    this.lastWay = { at: m.at, kind: m.kind, t: performance.now() };
    if (m.kind === 'level') {
      // In the sewers, the shaft may be in another section than the one in the middle.
      if (m.from !== this.interior.interior.id) await this.enterBuilding(m.from, { level: m.level });
      else this.setInteriorLevel(m.level);
    } else if (m.kind === 'surface') this.exitBuilding();
    else await this.enterBuilding(m.to, undefined, m.far ?? m.from, m.to.startsWith('w:'));
  }

  /** Outline a room picked from the search (`r:` id; null: none), on whichever layer shows it. */
  markRoom(id: string | null) {
    InteriorLayer.picked = id;
    if (id) InteriorLayer.pickedAt = 0;
    this.interior?.drawPicked();
    this.sewers?.drawPicked();
  }

  /** The picked room's mark goes once another site (another city's sewers) or another level of
   * its own opens. */
  private unmarkUnless(site: string, level?: number) {
    const m = /^r:(.+):(\d+):\d+$/.exec(InteriorLayer.picked ?? '');
    if (!m) return;
    const sewers = (id: string) => /^w:(\d+)/.exec(id)?.[1];
    const same = m[1] === site || (!!sewers(site) && sewers(site) === sewers(m[1]));
    if (!same || (level !== undefined && m[1] === site && Number(m[2]) !== level)) this.markRoom(null);
  }

  setInteriorLevel(i: number) {
    const layer = this.interior;
    if (!layer) return;
    const it = layer.interior;
    const level = Math.max(0, Math.min(it.levels.length - 1, i));
    this.unmarkUnless(it.id, level);
    // Down from the sewers into a section's undercroft, or back up into the whole network.
    if (it.id.startsWith('w:') && level !== layer.currentLevel && (this.sewers || level === it.entry_level)) {
      void this.enterBuilding(it.id, { level });
      return;
    }
    layer.setLevel(level);
    this.emitInterior();
  }

  /** Leave the building or site open (`keepMark`: on the way into another, which judges the
   * search's room mark itself). */
  exitBuilding(keepMark = false) {
    if (!this.interior) return;
    if (!keepMark) this.markRoom(null);
    if (this.sewers) {
      this.sewers.destroy();
      this.sewers = null;
      if (this.sewerMinZoom !== null) this.cam.minZoom = this.sewerMinZoom;
      this.sewerMinZoom = null;
    } else {
      this.interior.destroy();
    }
    this.interior = null;
    this.labels?.setPlaces(this.places);
    this.labels?.setInside(null);
    this.onInterior(null);
  }

  /** North up (`northUp`) and quarter turns (`quarter`): the whole stage turned about the middle
   * of the screen so the open building or site's plan stands square to it, then by 90° steps
   * clockwise, the map round it turned alike (sewers already stand north up and don't turn).
   * The camera turns the pointer back (`Camera.turn`). */
  private turnView() {
    const it = this.interior && !this.sewers ? this.interior.interior : null;
    if ((it?.id ?? null) !== this.turnFor) {
      this.turnFor = it?.id ?? null;
      if (this.northUp || this.quarter) {
        this.northUp = false;
        this.quarter = 0;
        this.onTurn();
      }
    }
    const q = (((this.quarter % 4) + 4) % 4) * (Math.PI / 2);
    const turn = it ? (this.northUp ? -Math.atan2(it.axis[1], it.axis[0]) : 0) + q : 0;
    const st = this.app.stage;
    if (turn === this.cam.turn && (!turn || (st.pivot.x === this.cam.width / 2 && st.pivot.y === this.cam.height / 2))) return;
    this.cam.turn = turn;
    st.pivot.set(this.cam.width / 2, this.cam.height / 2);
    st.position.set(this.cam.width / 2, this.cam.height / 2);
    st.rotation = turn;
    this.onTurn();
  }

  /** The open interior's name, as the map's label for it says it. */
  private openName(): string | null {
    const it = this.interior?.interior;
    return it ? (this.renames[it.id] ?? it.name ?? null) : null;
  }

  /** Whether the open interior is a site underground (but a sewer). */
  private buried(): boolean {
    return /^[uky]:/.test(this.interior?.interior.id ?? '');
  }

  /** Where the app's bars and buttons (`data-over-map`) cover the map (screen px), read twice a second at most and
   * between frames: read within one, after its changes to the page, it makes the browser lay the page out again. */
  private readonly covers = { at: -Infinity, asked: false, boxes: [] as [number, number, number, number][] };
  private coverBoxes() {
    const c = this.covers;
    if (!c.asked && performance.now() - c.at > 500) {
      c.asked = true;
      const read = () => {
        c.asked = false;
        c.at = performance.now();
        const o = this.app.canvas?.getBoundingClientRect();
        if (!o) return;
        c.boxes = [...document.querySelectorAll('[data-over-map]')].map((e) => {
          const r = e.getBoundingClientRect();
          return [r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top];
        });
      };
      if (typeof requestIdleCallback === 'function') requestIdleCallback(read, { timeout: 1000 });
      else setTimeout(read);
    }
    return c.boxes;
  }

  private emitInterior() {
    const it = this.interior;
    if (!it) return;
    this.markNpcs();
    this.onInterior({ id: it.interior.id, name: this.renames[it.interior.id] ?? it.interior.name ?? it.interior.function, levels: it.levelInfo(), level: it.currentLevel });
    this.labels?.setInside(this.inBuilding, this.openName(), this.buried());
  }

  /** The created entrances in a building (`in_building`): their map labels stand on the building, so inside
   * a building or site they would sit on its rooms' (the way down there has its own label). */
  private inBuilding = new Set<string>();

  /** A created change: the dungeons' names for the ways to them (`InteriorLayer.ways`, `u:<layout>:0`), and
   * the interiors peeked at forgotten (an entrance moved into, out of or between buildings changes them). */
  private createdWays(list: Created[]) {
    this.peekCache.clear();
    const first = this.baseOverlay?.first_created ?? this.overlay?.first_created;
    // (The buildings' names are asked again as needed: a drawn building may have changed.)
    const ways: Record<string, string> = {};
    this.inBuilding = new Set();
    list.forEach((c, k) => {
      if (c.kind !== 'entrance' || c.removed) return;
      if (c.in_building) this.inBuilding.add(c.id);
      if (first !== undefined && c.name?.trim()) ways[`u:${first + k}:0`] = c.name.trim();
    });
    InteriorLayer.ways = ways;
    // (Inside, the labels hide the new set at once.)
    this.labels?.setInside(this.interior ? this.inBuilding : null, this.openName(), this.buried());
  }

  /** The names of the buildings a site's ways lead back up to (`b:` links), for its labels: a business pin's,
   * else the building's own (its interior, as peeked). */
  private async nameWays(it: Interior) {
    if (!/^u:/.test(it.id)) return;
    InteriorLayer.tops = { ...InteriorLayer.tops, [it.id]: this.topOf(Number(it.id.split(':')[1])) };
    for (const lv of it.levels) {
      for (const k of lv.links ?? []) {
        if (!k.to.startsWith('b:') || InteriorLayer.siteName(k.to)) continue;
        const hit = this.labels?.placeHit(k.to);
        let name = hit ? (hit.name ?? `the ${hit.function}`) : undefined;
        if (!name) {
          let host = this.peekCache.get(k.to);
          if (host === undefined) {
            host = await this.gen.interior(k.to);
            // (Not a host that is gone: none is kept, so once it is restored its name is asked again.)
            if (host) this.peekCache.set(k.to, host);
            if (this.peekCache.size > 64) this.peekCache.delete(this.peekCache.keys().next().value!);
          }
          name = host ? (host.name ?? `the ${host.function}`) : undefined;
        }
        if (name) InteriorLayer.ways = { ...InteriorLayer.ways, [k.to]: name };
      }
    }
  }

  /** The place (a settlement, a castle, a ruin…) whose grounds a way up of layout `li` opens in; null for a way underground
   * that stands in the open, and for a place the players must not learn of. */
  private topOf(li: number): { id: string; name: string } | null {
    if (!this.baseOverlay) return null;
    const { list, first } = layoutsOf(this.baseOverlay);
    const f = li < first ? list[li] : this.edits.created?.[li - first];
    if (!f || ['entrance', 'cave', 'mine', 'lava_tube'].includes(f.kind) || ('secret' in f && f.secret) || !f.name?.trim()) return null;
    return { id: f.id, name: f.name.trim() };
  }

  /** Whether the created entrance `id` lies beneath a building that stands: its mark is on that building. */
  isBeneath(id: string): boolean {
    if (!this.inBuilding.has(id)) return false;
    const host = this.edits.created?.find((c) => c.id === id)?.in_building;
    return !!host && !setAside(host) && !this.isGone(host, this.edits);
  }

  /** The created id of a building drawn by hand, from its building id (else null). */
  private drawnAlias(id: string): string | null {
    const m = /^b:(\d+):0$/.exec(id);
    const first = this.overlay?.first_created;
    const c = m && first !== undefined ? this.edits.created?.[Number(m[1]) - first] : undefined;
    return c?.kind === 'building' ? c.id : null;
  }

  /** The named plateaus' labels as last set (`plateauLabels`). */
  private plateauKey = '';
  /** Water drawn by hand, above the finest levels (`Waters`), and its labels as last set. */
  private readonly waterLayer = new Waters();
  private waterKey = '';

  /** The labels hidden: a building drawn by hand is one place under two ids (its created id and
   * its building id), so hidden under either, both its map label and its business pin go. */
  private hiddenLabels(e: Edits): Set<string> {
    const set = new Set(e.hidden ?? []);
    const first = this.overlay?.first_created;
    if (first === undefined) return set;
    (e.created ?? []).forEach((c, k) => {
      if (c.kind !== 'building') return;
      const b = `b:${first + k}:0`;
      if (set.has(c.id)) set.add(b);
      else if (set.has(b)) set.add(c.id);
    });
    return set;
  }

  /** The point notes inside (the DM's map only; never the players'). */
  private markNotes() {
    if (this.interiorStyle.player) return;
    // (Only a point note's change redraws the markers, not any edit to a note's text on a place.)
    const next = noteMarkers(this.edits.notes);
    if (JSON.stringify(next) === JSON.stringify(InteriorLayer.notes)) return;
    InteriorLayer.notes = next;
    this.interior?.drawNotes();
    this.sewers?.drawNotes();
  }

  /** Show the point notes inside or not (Layers › Room notes). */
  setRoomNotes(on: boolean) {
    if (InteriorLayer.notesOn === on) return;
    InteriorLayer.notesOn = on;
    this.interior?.drawNotes();
    this.sewers?.drawNotes();
  }

  /** Show the NPCs placed in the building or site we are in (the DM's map only). */
  private markNpcs() {
    const it = this.interior;
    if (!it || this.interiorStyle.player) return;
    const id = it.interior.id;
    const alias = this.drawnAlias(id);
    const list = Object.entries(this.edits.npcs ?? {})
      .filter(([, n]) => n.location?.id === id || (!!alias && n.location?.id === alias))
      .map(([k, n]) => {
        const l = n.location!;
        return { id: k, name: n.name, level: l.level ?? it.interior.entry_level, at: l.x !== undefined && l.y !== undefined ? ([l.x, l.y] as [number, number]) : undefined };
      });
    it.setNpcs(list);
  }

  /**
   * Generate `world` and show it. `adjust`: once its overlay is known and before anything else is
   * made, the edits to use instead of the world's (a remade world's keys moved with their places),
   * or null to keep them; the generators have them before any tile is asked for.
   */
  async loadWorld(world: WorldFile, adjust?: (overlay: Overlay) => Promise<Edits | null>) {
    this.worldSeed = world.seed >>> 0;
    this.status = 'Generating continent…';
    this.progress = 0;
    this.stage = null;
    let ready: Ready, adjusted: Edits | null;
    try {
      const made = this.gen.init(world);
      // The first time: the map's shaders compiled in the background and warmed while the
      // continent generates, after a frame shows the bar.
      if (!this.warmed) requestAnimationFrame(() => setTimeout(() => void this.warmGpu(), 0));
      // The sprites' drawing code fetched meanwhile (`spriteCode.ts`): there before the first layer is made.
      [ready] = await Promise.all([made, loadSprites()]);
      adjusted = (await adjust?.(ready.overlay)) ?? null;
    } catch (e) {
      // (Said so, not left "Generating" for good.)
      this.status = 'This world could not be opened';
      this.progress = null;
      this.stage = null;
      throw e;
    }
    const { geom, t0Ms, overlay, catalog } = ready;
    // (Anything made while it was worked out was made from the edits as they were: dropped.)
    const all: Rect = [0, 0, geom.domain_ft, geom.domain_ft];
    if (adjusted) this.gen.setEdits(adjusted, [all], ++this.editEpoch, [all]);
    this.relief?.destroy();
    this.tiles?.destroy();
    this.battle?.destroy();
    this.labels?.destroy();
    this.lanes?.destroy();
    this.ferryLanes?.destroy();
    this.hexLayer?.destroy();
    this.bridgeMarks?.destroy();
    this.standins?.destroy();
    this.standins = null;
    this.fallMarks?.destroy();
    this.greatTrees?.destroy();
    this.madeTracks?.destroy();
    this.drawnRoads?.destroy();
    this.exitBuilding();
    this.peek?.layer.destroy();
    this.peek = null;
    this.peekCache.clear();
    this.lastWantKey = '';
    this.geom = geom;
    this.overlay = this.baseOverlay = overlay;
    this.islets = null;
    this.tiles = new TileLayer(geom, this.gen);
    this.tiles.craters = overlay.craters ?? [];
    this.relief = new ReliefShade(this.app.renderer, this.tiles.geometry);
    if (this.battle) this.battle.craters = this.tiles.craters;
    this.labels = new Labels(overlay.features);
    this.labels.conceal = this.labelConceal;
    this.labels.bounds = [geom.map_w_ft, geom.map_h_ft];
    this.labels.covers = () => this.coverBoxes();
    this.lanes = new SeaLanes(overlay.sea_lanes ?? [], [geom.domain_ft / 2, geom.domain_ft / 2]);
    this.lanes.on = this.seaLanes;
    this.ferryLanes = new SeaLanes(overlay.sea_lanes ?? [], [geom.domain_ft / 2, geom.domain_ft / 2], true);
    this.ferryLanes.on = this.seaLanes;
    this.madeTracks = new MadeTracks(this.tiles.riverFrame);
    this.drawnRoads = new DrawnRoads(this.tiles.riverFrame);
    this.bridgeMarks = new BridgeMarks(overlay.bridges ?? []);
    this.standins = new TownStandins((town) => this.gen.standin(town));
    this.standinEpoch = this.editEpoch;
    this.fallMarks = new FallMarks();
    this.falls = [];
    void this.gen.falls().then((list) => {
      if (geom !== this.geom) return;
      this.falls = list ?? [];
      this.fallMarks?.set(this.falls);
      this.battle?.setFalls(this.falls);
    }, () => {});
    this.greatTrees = new GreatTrees(this.app.renderer);
    this.greatTrees.canopy = this.canopyOn;
    this.askGreatTrees();
    this.hexLayer = new HexLayer();
    this.hexGrid = hexGrid(adjusted ?? world.edits);
    this.hexLayer.set(this.hexGrid, geom.map_w_ft, geom.map_h_ft);
    this.hexLayer.setCrawl(this.hexCrawl, this.hexSeen);
    this.made = [];
    // The generators have the world's edits already; the labels take them now.
    this.edits = {};
    this.plateauKey = '';
    this.waterKey = '';
    this.waterLayer.set((adjusted ?? world.edits)?.waters, geom.sea_level_ft);
    this.townHints.clear();
    this.streetHints.clear();
    this.setEdits(adjusted ?? world.edits ?? {}, false);
    this.labels.setPlaces(this.places);
    this.placesRect = null;
    // Towns and up get district labels once zoomed in on them (layout order = settlement order).
    const kinds = ['metropolis', 'city', 'town', 'village'];
    const settled = overlay.features
      .filter((f) => kinds.includes(f.kind))
      .map((f, index) => ({ x: f.x, y: f.y, r: 12 * Math.sqrt(Number(/pop\. ([\d,]+)/.exec(f.detail ?? '')?.[1]?.replace(/,/g, '') ?? 0)), index, kind: f.kind }));
    this.towns = settled.filter((t) => t.kind !== 'village');
    this.villages = settled.filter((t) => t.kind === 'village');
    this.districtsAsked.clear();
    this.refreshMade(false);
    const battle = this.makeBattle(geom, catalog);
    this.app.stage.addChild(this.tiles.container);
    this.app.stage.addChild(this.waterLayer.container);
    this.app.stage.addChild(this.relief.container);
    this.app.stage.addChild(this.madeTracks.container);
    this.app.stage.addChild(this.drawnRoads.container);
    this.app.stage.addChild(this.bridgeMarks.container);
    this.app.stage.addChild(this.standins.container);
    this.app.stage.addChild(this.fallMarks.container);
    this.app.stage.addChild(this.lanes.container);
    this.app.stage.addChild(this.ferryLanes.container);
    this.app.stage.addChild(battle.container);
    this.app.stage.addChild(this.greatTrees.container);
    this.app.stage.addChild(this.hexLayer.container);
    this.app.stage.addChild(this.townTraceSprite.container);
    this.app.stage.addChild(this.playUnder);
    this.app.stage.addChild(this.labels.container);
    this.app.stage.addChild(this.weather.container);
    this.app.stage.addChild(this.playOver);
    this.app.stage.addChild(this.plotLayer);
    this.app.stage.addChild(this.toolLayer);
    this.progress = null;
    this.stage = null;
    // (Underground's shader once the map is up: its compile is long (~10 s on the reference laptop)
    // and slows the GPU's other work while it runs, and nothing needs it sooner. The user's call:
    // the map sooner, a few seconds of hitches after.)
    if (!this.warmed) {
      this.warmed = true;
      void this.warmUnder();
    }
    this.syncSize();
    this.cam.minZoom = this.cam.fitZoom(geom.map_w_ft, geom.map_h_ft, 0.5);
    this.cam.set({ cx: geom.map_w_ft / 2, cy: geom.map_h_ft / 2, zoom: this.cam.fitZoom(geom.map_w_ft, geom.map_h_ft) });
    // (The first view's labels made before it shows: `Labels.prewarm`.)
    this.labelsPrewarmMs = this.labels.prewarm(this.cam, this.app.renderer);
    this.t0Ms = t0Ms;
    this.status = `Continent generated in ${(t0Ms / 1000).toFixed(1)} s`;
  }

  /** Outline these plots (world ft, each in its fill's colour) over the map; none: hidden. */
  setPlotOutlines(plots: { poly: [number, number][]; color: number }[]) {
    this.plotOutlines = plots;
    this.plotDrawn = '';
  }

  /** The plots' outlines as dashes of ink, drawn again when the camera or the plots change. */
  private drawPlots() {
    const cam = this.cam;
    const key = this.plotOutlines.length ? `${cam.cx},${cam.cy},${cam.zoom},${cam.width},${cam.height}` : 'none';
    if (key === this.plotDrawn) return;
    this.plotDrawn = key;
    const g = this.plotLayer;
    g.clear();
    const [on, off] = [9, 6];
    for (const { poly, color } of this.plotOutlines) {
      const s = poly.map((p) => cam.worldToScreen(p[0], p[1]));
      if (s.length < 3 || s.every((q) => q[0] < 0) || s.every((q) => q[1] < 0) || s.every((q) => q[0] > cam.width) || s.every((q) => q[1] > cam.height)) continue;
      g.poly(s.flat()).fill({ color, alpha: 0.1 });
      // (Dashes laid along the whole ring, so a corner doesn't start one afresh.)
      let run = 0;
      for (let i = 0; i < s.length; i++) {
        const [a, b] = [s[i], s[(i + 1) % s.length]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 1e-6) continue;
        const at = (t: number) => [a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len] as const;
        for (let t = -(run % (on + off)); t < len; t += on + off) {
          const [t0, t1] = [Math.max(0, t), Math.min(len, t + on)];
          if (t1 > t0) g.moveTo(...at(t0)).lineTo(...at(t1));
        }
        run += len;
      }
      g.stroke({ width: 2.5, color, alpha: 0.95 });
    }
  }

  /**
   * Apply the world file's edits live: names, hidden labels, created sites (labels, and the
   * generators, which make the tiles and battlemaps around changed sites again).
   * `send`: false when the generators already have them. `changed`: the keys each field's
   * changes touch since the edits applied last (from their ops), so a field of thousands of
   * entries isn't searched for the few that changed.
   */
  setEdits(next: Edits, send = true, changed?: Record<string, string[]>) {
    const prev = this.edits;
    this.edits = next;
    // (The hex grid is drawn here, never generated from.)
    if (prev.hexes !== next.hexes) this.setHexGrid(hexGrid(next), this.hexesOn);
    // (What the edits alone say they redraw: `editDirty`; the towns' reach and hints are ours.)
    const d = editDirty(prev, next, changed);
    const after = next.created ?? [];
    const rects: Rect[] = [...d.createdRects];
    let pieceHere = false;
    let madeChanged = d.made;
    // A hand castle's pieces changed: their business pins asked for again, an open one shown anew.
    const first = this.overlay?.first_created;
    if (first !== undefined) for (const k of d.castles) {
      const pre = `b:${first + k}:`;
      this.labels?.forgetPlaces(pre);
      this.placesRect = null;
      this.placesEpoch++;
      if (this.interior?.interior.id.startsWith(pre)) pieceHere = true;
    }
    const createdChanged = d.createdChanged;
    // (A building drawn on the way down of one of the world's own ruined castles moves it elsewhere in the yard: the castle whole.)
    for (const [x0, y0, x1, y1] of d.createdRects)
      for (const f of this.baseOverlay?.features ?? [])
        if (f.kind === 'castle' && f.x > x0 - CASTLE_REACH_FT && f.x < x1 + CASTLE_REACH_FT && f.y > y0 - CASTLE_REACH_FT && f.y < y1 + CASTLE_REACH_FT)
          rects.push([f.x - CASTLE_REACH_FT, f.y - CASTLE_REACH_FT, f.x + CASTLE_REACH_FT, f.y + CASTLE_REACH_FT]);
    if (createdChanged) this.createdWays(after);
    if (createdChanged && this.baseOverlay) {
      const created = after.filter((c) => !c.removed).map((c) => createdFeature(c, this.made.find((m) => m.id === c.id)?.population));
      this.overlay = { ...this.baseOverlay, features: [...this.baseOverlay.features, ...created] };
      this.labels?.setCreated(created);
    }
    // Changed names, and created sites' (their labels are new).
    const pr = prev.renames ?? {};
    const nr = next.renames ?? {};
    const renamed = d.renamedInside;
    const roadNames = d.roadNames;
    for (const [id, name] of d.relabel) {
      this.labels?.rename(id, name);
      // (A made one's feature may be another object than its label's: its people came in since.)
      const c = id.startsWith('c:') ? after.find((x) => x.id === id) : undefined;
      const f = c && this.overlay?.features.find((x) => x.id === id);
      if (f) f.name = name ?? c.name;
    }
    this.renames = nr;
    InteriorLayer.names = nr;
    // Plateaus someone named: their names at their middles.
    if (prev.plateaus !== next.plateaus || pr !== nr) {
      const named = plateauLabels(next);
      const key = JSON.stringify(named.map((f) => [f.id, f.name, f.x, f.y]));
      if (key !== this.plateauKey) {
        this.plateauKey = key;
        this.labels?.setPlateaus(named);
      }
    }
    // Water drawn by hand: drawn above the finest levels, its names at its middle.
    if (prev.waters !== next.waters) this.waterLayer.set(next.waters, this.geom?.sea_level_ft ?? 0);
    // Roads drawn by hand: drawn over the tiles at every zoom.
    if (prev.paths !== next.paths || !prev.paths) this.drawnRoads?.set(next.paths);
    if (prev.waters !== next.waters || pr !== nr) {
      const named = waterLabels(next, this.geom?.sea_level_ft ?? 0);
      const key = JSON.stringify(named.map((f) => [f.id, f.name, f.x, f.y]));
      if (key !== this.waterKey) {
        this.waterKey = key;
        this.labels?.setWaters(named);
      }
    }
    // (And the walls someone named: drawn by hand, or a hand town's wall lines.)
    if (roadNames || createdChanged || prev.streets !== next.streets) queueMicrotask(() => this.askRoads());
    // Inside: the title, level and room names as renamed.
    if (renamed && this.interior) {
      this.redrawInterior();
      this.emitInterior();
    }
    if (prev.hidden !== next.hidden || createdChanged) this.labels?.setHidden(this.hiddenLabels(next));
    if (prev.npcs !== next.npcs) this.markNpcs();
    if (prev.notes !== next.notes) this.markNotes();
    // A site designed anew while we are in it (by undo, an agent): shown as it is now. Paired
    // exits put down or taken away: both ends' sites are made again (the sewers, if any end is
    // in a section of the network open).
    const here = this.interior?.interior.id;
    const linked = linkSites(prev.links, next.links);
    for (const id of linked) this.peekCache.delete(id);
    const relink = !!here && [...linked].some((id) => id === here || (!!this.sewers && id.startsWith(`w:${this.sewers.layout}:`)));
    if (here && here !== this.designing && !relink && prev.designs?.[here] !== next.designs?.[here] && JSON.stringify(prev.designs?.[here]) !== JSON.stringify(next.designs?.[here])) {
      void this.enterBuilding(here, { level: this.interior!.currentLevel });
    }
    if (this.battle) this.battle.sprites = next.sprites ?? {};
    // Objects put down or taken away, cleared, sprites' rules: only the battlemaps holding them are made again.
    const battleRects: Rect[] = [...d.battleRects];
    const added = d.put.filter((b) => !this.previewed.delete(`${b.x},${b.y}`));
    // Crossings, roads and wharves built by hand: the battlemaps and site tiles along them.
    rects.push(...d.worksRects);
    let reenter = pieceHere && this.interior?.interior.id !== this.designing;
    // Inside a building whose ways down changed (an entrance put in its cellar, taken out, stairs for a trapdoor): its cellar as it is now.
    if (createdChanged && here && here !== this.designing) {
      const ways = (l: Created[]) => JSON.stringify(l.filter((c) => c.kind === 'entrance' && !c.removed && c.in_building === here).map((c) => [c.id, c.under, c.way]));
      if (ways(prev.created ?? []) !== ways(after)) reenter = true;
    }
    // Inside what was just deleted: back on the map. Beneath a building deleted or brought back: its way up as it is now.
    if (here && here !== this.designing) {
      const li = first !== undefined && here.startsWith('u:') ? Number(here.split(':')[1]) - first : -1;
      const host = after[li]?.in_building;
      if (this.isGone(here, next) && !this.isGone(here, prev)) this.exitBuilding();
      else if (host && this.isGone(host, next) !== this.isGone(host, prev)) reenter = true;
    }
    // Ground shaped by hand (with the world's own islets taken away or brought back: round each
    // one, its edge, `ground::ISLET_EDGE_FT`, and a margin. Where they are is asked for once;
    // before that they are redrawn when it comes, `redrawIslets`).
    const ground: Rect[] = d.ground;
    if (d.islets.length && this.islets) ground.push(...this.isletRects(d.islets));
    else if (d.islets.length) void this.redrawIslets(d.islets);
    const REACH = 160;
    for (const r of ground) battleRects.push([r[0] - REACH, r[1] - REACH, r[2] + REACH, r[3] + REACH]);
    // The tiles that draw it (the three finest levels), one of their samples round it: a sample
    // just outside slopes into it.
    const tileLevel = this.geom ? Math.max(0, this.geom.max_level - 2) : 0;
    const pad = this.geom ? this.geom.domain_ft / 2 ** tileLevel / TILE_N : 0;
    const groundRects: Rect[] = ground.map((r) => [r[0] - pad, r[1] - pad, r[2] + pad, r[3] + pad]);
    // (A big hill is drawn on coarser levels too, down to `hillLevel`: its box there, a sample round it.)
    const groundLevels: number[] = groundRects.map(() => tileLevel);
    if (this.geom) {
      for (const p of d.hills) {
        const l = hillLevel(p, this.geom.max_level, this.geom.domain_ft, TILE_N);
        if (l >= tileLevel) continue;
        const e = this.geom.domain_ft / 2 ** l / TILE_N;
        const xs = p.pts.map((q) => q[0]);
        const ys = p.pts.map((q) => q[1]);
        groundRects.push([Math.min(...xs) - e, Math.min(...ys) - e, Math.max(...xs) + e, Math.max(...ys) + e]);
        groundLevels.push(l);
      }
    }
    // Inside a building over it: shown as it now stands (its floors follow the ground).
    const inside = this.interior?.interior;
    if (inside && ground.length && /^(?:[btck]|fb):/.test(inside.id) && inside.id !== this.designing) {
      const [x, y] = inside.origin;
      if (ground.some((r) => x >= r[0] - REACH && x <= r[2] + REACH && y >= r[1] - REACH && y <= r[3] + REACH)) reenter = true;
    }
    // The world's own buildings changed or taken away.
    rects.push(...d.buildingRects);
    // A building round an open court designed anew (here, in the designer or by an agent): the
    // battlemap draws the court's things as its ground floor has them (`interior::court_props`).
    if (inside && /^b:/.test(inside.id) && prev.designs?.[inside.id] !== next.designs?.[inside.id] && inside.levels.some((lv) => lv.z === 0 && lv.rooms.some((r) => COURTS.has(r.kind)))) {
      const pts = [[0, 0], [inside.nx, 0], [0, inside.ny], [inside.nx, inside.ny]].map(([x, y]) => [inside.origin[0] + (inside.axis[0] * x + inside.across[0] * y) * SQUARE_FT, inside.origin[1] + (inside.axis[1] * x + inside.across[1] * y) * SQUARE_FT]);
      battleRects.push([Math.min(...pts.map((p) => p[0])) - 5, Math.min(...pts.map((p) => p[1])) - 5, Math.max(...pts.map((p) => p[0])) + 5, Math.max(...pts.map((p) => p[1])) + 5]);
    }
    const replaced = d.replaced;
    // Inside one: shown as it is now (unless it is being designed: the designer shows it).
    const nb = next.buildings ?? {};
    if (here && replaced.includes(here) && nb[here] && !nb[here].removed && here !== this.designing) reenter = true;
    // Towns laid out anew by hand: all they reach (fields and sprawl, 2.3 radii), and their
    // district labels and business pins asked for again.
    const pt = prev.towns ?? {};
    const nt = next.towns ?? {};
    const fenceIds = d.fenceIds;
    for (const key of d.replanned) {
      const t = this.towns.find((t) => t.index === Number(key));
      if (!t) {
        // A village (no district labels): only its streets can change; redraw what they reach.
        const hint = this.townHints.get(key);
        this.townHints.delete(key);
        if (hint && hint.edit === JSON.stringify(nt[key] ?? null)) rects.push(...hint.rects);
        else {
          const pts = [...Object.values(pt[key]?.streets ?? {}), ...Object.values(nt[key]?.streets ?? {})].flatMap((s) => s.pts);
          const v = this.villages.find((v) => String(v.index) === key);
          const removed = JSON.stringify(pt[key]?.removed ?? []) !== JSON.stringify(nt[key]?.removed ?? []);
          // (Lanes, decks and gravel taken off or back: the village's whole reach, as a town's.)
          if (removed && v) {
            const r = 2.3 * v.r + 200;
            rects.push([v.x - r, v.y - r, v.x + r, v.y + r]);
          } else if (pts.length) rects.push([Math.min(...pts.map((p) => p[0])) - 150, Math.min(...pts.map((p) => p[1])) - 150, Math.max(...pts.map((p) => p[0])) + 150, Math.max(...pts.map((p) => p[1])) + 150]);
        }
        continue;
      }
      // (The ward editor's own changes come with what they redraw, worked out by the generator.)
      const hint = this.townHints.get(key);
      this.townHints.delete(key);
      const r = 2.3 * t.r + 200;
      if (hint && hint.edit === JSON.stringify(nt[key] ?? null)) rects.push(...hint.rects);
      else rects.push([t.x - r, t.y - r, t.x + r, t.y + r]);
      this.districtsAsked.delete(t.index);
      this.labels?.forgetTown(t.index);
      this.placesRect = null;
      this.placesEpoch++;
    }
    // Towns' members changed by hand: what joined or left looks as its town's now (or no longer does), so
    // the town's reach and each thing's own area are made again, with the town's labels and business pins.
    if (d.members) {
      rects.push(...d.members.rects);
      for (const li of d.members.towns) {
        const t = this.towns.find((t) => t.index === li);
        if (!t) continue;
        const r = 2.3 * t.r + 200;
        rects.push([t.x - r, t.y - r, t.x + r, t.y + r]);
        this.districtsAsked.delete(li);
        this.labels?.forgetTown(li);
        this.labels?.forgetPlaces(`b:${li}:`);
      }
      this.placesRect = null;
      this.placesEpoch++;
    }
    // Towns laid out by hand as streets: what their change said it redraws, else all they reach.
    const hn = (next.streets ?? {}) as Record<string, unknown>;
    if (d.streets) for (const li of d.streets) {
      const t = this.towns.find((t) => String(t.index) === li);
      if (!t) continue;
      const hint = this.streetHints.get(li);
      this.streetHints.delete(li);
      const r = 2.3 * t.r + 200;
      if (hint && hint.records.every(([k, v]) => JSON.stringify(hn[k] ?? null) === v)) rects.push(...hint.rects);
      else rects.push([t.x - r, t.y - r, t.x + r, t.y + r]);
      this.districtsAsked.delete(t.index);
      this.labels?.forgetTown(t.index);
      this.placesRect = null;
      this.placesEpoch++;
    }
    // The world's own settlements laid out in another culture (`Edits.cultures`): all they reach,
    // as a town re-planned; their district labels, business pins and an open building anew.
    // A district's roofs chosen (`Edits.roofs`).
    for (const li of new Set(d.roofs)) {
      const t = this.towns.find((t) => t.index === li);
      if (t) rects.push([t.x - 1.5 * t.r, t.y - 1.5 * t.r, t.x + 1.5 * t.r, t.y + 1.5 * t.r]);
    }
    // (Known for something else, `Edits.signatures`: its ground too, at every zoom.)
    const allRects: Rect[] = [];
    for (const key of d.cultures) {
      const li = Number(key);
      const f = this.baseOverlay?.features.filter((g) => ['metropolis', 'city', 'town', 'village'].includes(g.kind))[li];
      if (!f) continue;
      const r = 2.3 * 12 * Math.sqrt(Number(/pop\. ([\d,]+)/.exec(f.detail ?? '')?.[1]?.replace(/,/g, '') ?? 0)) + 200;
      rects.push([f.x - r, f.y - r, f.x + r, f.y + r]);
      if (d.signatures.includes(key)) allRects.push([f.x - r, f.y - r, f.x + r, f.y + r]);
      this.districtsAsked.delete(li);
      this.labels?.forgetTown(li);
      this.labels?.forgetPlaces(`b:${li}:`);
      this.placesRect = null;
      this.placesEpoch++;
      if (here && new RegExp(`^(?:[lr]:)?[btuk]:${li}:`).test(here) && here !== this.designing) reenter = true;
    }
    // Their business pins: dropped, and asked for again (as they are now).
    if (replaced.length) {
      this.labels?.forgetPlaces(replaced);
      this.placesRect = null;
      this.placesEpoch++;
    }
    // Roads, streets and paths taken off the map or brought back: drawn again where they ran, at every
    // zoom (asked of the generator, once it has the edits: `redrawRoads`); names and made links follow.
    const cutIds = d.cutIds;
    if (cutIds.some((id) => id.startsWith('mt:'))) madeChanged = true;
    if (cutIds.length) queueMicrotask(() => this.askRoads());
    // Fences and hedges drawn by hand or gaps cut: round their lines now; a generated run's changes (`fenceIds`) as the generator says.
    battleRects.push(...d.fenceRects);
    // (Asked once the generators have the edits: after they are sent.)
    if (!send) {
      this.refreshBridgeMarks(cutIds);
      if (madeChanged) this.refreshMade(false);
      if (relink) this.relinkHere();
      this.pocketsChanged(prev, next);
      return;
    }
    if (rects.length || battleRects.length) {
      const epoch = ++this.editEpoch;
      this.gen.setEdits(next, rects, epoch, battleRects, changed && { prev, changed }, groundRects, allRects, groundLevels);
      if (allRects.length) this.tiles?.invalidate(allRects, 0, epoch);
      if (d.signatures.length) this.askGreatTrees();
      if (rects.length) this.tiles?.invalidate(rects, SITE_MIN_LEVEL, epoch);
      for (const l of new Set(groundLevels)) this.tiles?.invalidate(groundRects.filter((_, i) => groundLevels[i] === l), l, epoch, true);
      this.battle?.invalidate([...rects, ...battleRects], epoch);
      if (added.length) this.battle?.preview(added, epoch);
      // Wanted again next frame though the wants look the same: one made before this edit and
      // still on its way is dropped when it arrives, and the generator has it as sent.
      this.lastWantKey = '';
    } else {
      this.gen.setEdits(next, [], this.editEpoch, [], changed && { prev, changed });
    }
    if (madeChanged) this.refreshMade(true);
    if (cutIds.length) void this.redrawRoads(cutIds);
    if (fenceIds.length) void this.redrawFences(fenceIds);
    this.pocketsChanged(prev, next);
    if (relink) this.relinkHere();
    else if (reenter) void this.reopenHere();
  }

  /** The building or site open, shown as it is now; left for the map when it is there no more. */
  private async reopenHere() {
    if (!this.interior) return;
    const [id, level] = [this.interior.interior.id, this.interior.currentLevel];
    if (!(await this.enterBuilding(id, { level })) && this.interior?.interior.id === id) this.exitBuilding();
  }

  /** Whether the building or site `id` is gone from `next`: deleted, or what it is part of was (put down by hand) or
   * is not there yet (undone). */
  private isGone(id: string, next: Edits): boolean {
    if (next.buildings?.[id]?.removed) return true;
    const m = /^[btuyk]:(\d+):/.exec(id);
    const first = this.overlay?.first_created;
    if (!m || first === undefined || Number(m[1]) < first) return false;
    const c = next.created?.[Number(m[1]) - first];
    return !c || !!c.removed;
  }

  /** The overland bridge marks (static in the overlay) asked again, less the stretches taken off, when `ids` hold a world road. */
  private refreshBridgeMarks(ids: string[]) {
    const geom = this.geom;
    if (!ids.some((id) => id.startsWith('rd:'))) return;
    void this.gen.bridgeMarks().then((rows) => {
      if (geom === this.geom) this.bridgeMarks?.setRows(rows);
    }, () => {});
  }

  /** Tiles and battlemaps where roads `ids` ran (taken away, or brought back), as the generator says (a dry
   * `roadCut`): every level for a world road or track, site level for a town's streets and paths. */
  private async redrawRoads(ids: string[]) {
    const geom = this.geom;
    this.refreshBridgeMarks(ids);
    const cut = await this.gen.roadCut(ids, false, true).catch(() => null);
    if (!cut || 'error' in cut || !geom || geom !== this.geom) return;
    const rects = cut.rects;
    const all = cut.all_rects;
    if (!rects.length && !all.length) return;
    const epoch = ++this.editEpoch;
    this.gen.setEdits(this.edits, rects, epoch, [], undefined, [], all);
    if (all.length) this.tiles?.invalidate(all, 0, epoch);
    if (rects.length) this.tiles?.invalidate(rects, SITE_MIN_LEVEL, epoch);
    this.battle?.invalidate([...rects, ...all], epoch);
    this.lastWantKey = '';
  }

  /** Battlemaps (and site tiles, for what the plan marks) where generated fences `ids` ran, changed or back, as the generator says (a dry `fenceChange`). */
  private async redrawFences(ids: string[]) {
    const geom = this.geom;
    const cut = await this.gen.fenceChange({ ids, op: 'restore', dry: true }).catch(() => null);
    if (!cut || 'error' in cut || !geom || geom !== this.geom) return;
    if (!cut.rects.length && !cut.site_rects.length) return;
    const epoch = ++this.editEpoch;
    this.gen.setEdits(this.edits, cut.site_rects, epoch, cut.rects);
    if (cut.site_rects.length) this.tiles?.invalidate(cut.site_rects, SITE_MIN_LEVEL, epoch);
    this.battle?.invalidate([...cut.rects, ...cut.site_rects], epoch);
    this.lastWantKey = '';
  }

  /** The world's own islets (`GenClient.islets`), once asked for in this world. */
  private islets: GenIslet[] | null = null;

  /** Round the world's islets with these ids: each one's outline (out to 1.12 of its radius,
   * `ground::islet_ring`), its edge and a margin. */
  private isletRects(ids: string[]): Rect[] {
    return (this.islets ?? []).filter((i) => ids.includes(i.id)).map((i) => {
      const e = 1.15 * i.r + 6 + 10;
      return [i.x - e, i.y - e, i.x + e, i.y + e];
    });
  }

  /** Islets taken away or brought back before where they are was known: asked for, then their
   * tiles (the three finest levels) and battlemaps made again. */
  private async redrawIslets(ids: string[]) {
    const geom = this.geom;
    const list = await this.gen.islets().catch(() => null);
    if (!list || !geom || geom !== this.geom) return;
    this.islets = list;
    const ground = this.isletRects(ids);
    if (!ground.length) return;
    const REACH = 160;
    const tileLevel = Math.max(0, geom.max_level - 2);
    const pad = geom.domain_ft / 2 ** tileLevel / TILE_N;
    const groundRects: Rect[] = ground.map((r) => [r[0] - pad, r[1] - pad, r[2] + pad, r[3] + pad]);
    const battleRects: Rect[] = ground.map((r) => [r[0] - REACH, r[1] - REACH, r[2] + REACH, r[3] + REACH]);
    const epoch = ++this.editEpoch;
    this.gen.setEdits(this.edits, [], epoch, battleRects, undefined, groundRects);
    this.tiles?.invalidate(groundRects, tileLevel, epoch, true);
    this.battle?.invalidate(battleRects, epoch);
    this.lastWantKey = '';
  }

  /** Sewer pockets edited: those sections' drawings (and a deep site open or peeked) go and are made again; no map tile or
   * layout is touched (a pocket changes only its own section). */
  private pocketsChanged(prev: Edits, next: Edits) {
    if (prev.pockets === next.pockets) return;
    const a = prev.pockets ?? {};
    const b = next.pockets ?? {};
    const ids = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    const here = this.interior?.interior.id;
    for (const id of ids) {
      const [, l, sx, sy] = id.split(':');
      const y = `y:${l}:${sx}:${sy}`;
      this.peekCache.delete(id);
      this.peekCache.delete(y);
      if (here === y && y !== this.designing) void this.enterBuilding(y, { level: this.interior!.currentLevel });
      else if (this.sewers && this.sewers.layout === Number(l)) {
        if (here === id) this.relinkHere();
        else this.sewers.forget(Number(sx), Number(sy));
      }
    }
  }

  /** The site in view made again for its paired exits (the sewers' sections all made again). */
  private relinkHere() {
    if (!this.interior || this.interior.interior.id === this.designing) return;
    const [id, level] = [this.interior.interior.id, this.interior.currentLevel];
    if (this.sewers) this.exitBuilding(true);
    void this.enterBuilding(id, { level });
  }

  /** Draw objects about to be put down (a brush stroke) at once, before the change is made. */
  previewObjects(objs: Placed[]) {
    if (!this.battle) return;
    this.battle.preview(objs, this.editEpoch + 1);
    for (const o of objs) this.previewed.add(`${o.x},${o.y}`);
  }

  /**
   * A PNG (data URL) of the map, `CAPTURE_W` x `CAPTURE_H` px, centred on (cx, cy) with
   * `sizeFt` of ground across it, once everything there has loaded (or after `timeoutMs`).
   * The canvas takes that size meanwhile; then the view goes back to where it was. Works
   * with the page in the background too (frames are driven by hand then).
   */
  async capture(cx: number, cy: number, sizeFt: number, timeoutMs = 20000): Promise<string> {
    const back = { cx: this.cam.cx, cy: this.cam.cy, zoom: this.cam.zoom };
    const resolution = this.app.renderer.resolution;
    this.fly = null;
    this.captureSize = [CAPTURE_W, CAPTURE_H];
    this.app.renderer.resize(CAPTURE_W, CAPTURE_H, 1);
    this.syncSize();
    this.cam.set({ cx, cy, zoom: Math.max(this.cam.minZoom, Math.min(this.cam.maxZoom, Math.log2(CAPTURE_W / Math.max(20, sizeFt)))) });
    let driving = true;
    const channel = new MessageChannel();
    // Without animation frames (a hidden page), tick by hand: messages aren't throttled.
    channel.port1.onmessage = () => {
      if (!driving) return;
      const now = performance.now();
      if (now - this.lastFrame > 100) this.app.ticker.update(now);
      setTimeout(() => channel.port2.postMessage(0), 16);
    };
    channel.port2.postMessage(0);
    try {
      const end = performance.now() + timeoutMs;
      const start = this.frameCount;
      let calm = 0;
      while (calm < 5 && performance.now() < end) {
        await new Promise((r) => setTimeout(r, 50));
        // Only frames drawn at the new place count.
        const quiet = this.frameCount > start + 1 && this.lastWants === 0 && this.readiness >= 1 && !this.battle?.pending && !this.labels?.lastCreated;
        calm = quiet ? calm + 1 : 0;
      }
      // Draw and read back in one go (the drawing buffer is not kept after it is shown).
      this.app.ticker.update(performance.now());
      return this.app.canvas.toDataURL('image/png');
    } finally {
      driving = false;
      channel.port1.close();
      this.captureSize = null;
      this.app.renderer.resize(this.el.clientWidth, this.el.clientHeight, resolution);
      this.syncSize();
      this.cam.set(back);
    }
  }

  /** Sketch mode on: the primary button (or one finger) draws with `sketcher`; the right or
   * middle button (or two fingers) pans. Returns the layer showing strokes and the preview. */
  enterSketch(sketcher: Sketcher): SketchLayer | null {
    this.exitSketch();
    if (!this.geom) return null;
    this.sketcher = sketcher;
    this.sketchLayer = new SketchLayer(this.geom, sketcher);
    this.app.stage.addChild(this.sketchLayer.container);
    return this.sketchLayer;
  }

  exitSketch() {
    this.sketcher?.cancel();
    this.sketcher = null;
    this.sketching = null;
    this.adjusting = null;
    underlay.adjustUp();
    this.sketchLayer?.destroy();
    this.sketchLayer = null;
  }

  flyTo(target: CameraState, speed = 1) {
    // Snapshot the start: the path reads it every frame, and the camera moves along it.
    const from = { cx: this.cam.cx, cy: this.cam.cy, zoom: this.cam.zoom };
    const path = flyPath(from, target, this.cam.width);
    this.fly = { path, start: performance.now(), ms: Math.max(300, (path.duration * 1000) / speed) };
  }

  /** How long (ms) the map has been still: no pan, zoom, fly or drag. Work that costs a frame
   * (the address bar's link) waits for it, so the frame it drops is one nobody sees move. */
  stillMs(): number {
    return performance.now() - this.movedAt;
  }

  private noteMotion(now: number) {
    const [x, y, z] = this.lastCam;
    const c = this.cam;
    if (this.drag || this.fly || c.cx !== x || c.cy !== y || c.zoom !== z) this.movedAt = now;
    this.lastCam = [c.cx, c.cy, c.zoom];
  }

  /** Fraction of target-level tiles in view that are loaded and faded in. */
  get readiness(): number {
    const s = this.tiles?.stats;
    return s && s.targetTiles ? s.targetReady / s.targetTiles : 0;
  }

  private syncSize() {
    [this.cam.width, this.cam.height] = this.captureSize ?? (this.elSize ??= [this.el.clientWidth, this.el.clientHeight]);
  }

  private frame() {
    const now = performance.now();
    const dt = Math.min(100, now - this.lastFrame);
    this.lastFrame = now;
    this.frameCount++;
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 120) this.frameTimes.shift();
    this.syncSize();
    this.turnView();

    this.noteMotion(now);
    const driven = this.driver?.(now);
    if (driven) {
      this.cam.set(driven);
    } else if (this.fly) {
      const t = Math.min(1, (now - this.fly.start) / this.fly.ms);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      this.cam.set(this.fly.path.at(e));
      if (t >= 1) this.fly = null;
    } else if (!this.drag) {
      // Inertia.
      const decay = Math.exp(-dt / 180);
      if (Math.abs(this.vel.x) + Math.abs(this.vel.y) > 0.01) {
        this.cam.panPixels(this.vel.x * dt, this.vel.y * dt);
        this.vel.x *= decay;
        this.vel.y *= decay;
      }
      if (Math.abs(this.vel.z) > 1e-4) {
        const cx = this.zoomOnly ? this.cam.width / 2 : (this.cursor?.sx ?? this.cam.width / 2);
        const cy = this.zoomOnly ? this.cam.height / 2 : (this.cursor?.sy ?? this.cam.height / 2);
        this.cam.zoomAt(this.vel.z * dt, cx, cy);
        this.vel.z *= Math.exp(-dt / 90);
      }
    }

    if (this.tiles) {
      this.applyStyle();
      const [vx0, , vx1] = this.cam.viewRect();
      const viewW = vx1 - vx0;
      const jx = this.cam.cx - this.prevCenter[0];
      const jy = this.cam.cy - this.prevCenter[1];
      this.prevCenter = [this.cam.cx, this.cam.cy];
      if (Math.hypot(jx, jy) > viewW) {
        // A jump (fly-to, search, reload, script), not motion: no look-ahead.
        this.camVel = [0, 0];
      } else {
        const d = Math.max(1, dt);
        this.camVel = [this.camVel[0] * 0.8 + (jx / d) * 0.2, this.camVel[1] * 0.8 + (jy / d) * 0.2];
      }
      // Look ahead at most one view width, whatever the speed.
      const LEAD_MS = Math.min(500, viewW / Math.max(1e-9, Math.hypot(this.camVel[0], this.camVel[1])));
      const t0 = performance.now();
      const want: WantTile[] = this.tiles.update(this.cam, this.app.renderer.resolution, now, [this.camVel[0] * LEAD_MS, this.camVel[1] * LEAD_MS]);
      // (Not in the sewers: the town's battlemap isn't drawn there, so none of it is asked for or built.)
      if (this.battle && !this.sewers) want.push(...this.battle.update(this.cam, now));
      if (this.holdSites) for (let k = want.length - 1; k >= 0; k--) if (want[k].kind === 'battlemap' || want[k].level >= SITE_MIN_LEVEL) want.splice(k, 1);
      this.lastWants = want.length;
      // Under a fully built battlemap the tile layer is invisible, and in the sewers (solid rock
      // round the tunnels) the whole street map: skip drawing them. (The town's battlemaps under
      // every sewer frame cost ~5-8 ms of GPU a frame on the reference laptop.)
      // Inside an underground site likewise (`InteriorLayer.hidesSurface`: flat ground under its rock).
      const below = this.sewers || !!this.interior?.hidesSurface;
      this.tiles.container.visible = !this.battle?.covering && !below;
      if (this.battle) this.battle.container.visible &&= !below;
      // Down in the sewers the town's roofs stay out of sight (the streets and ground show, dimmed).
      this.battle?.setRoofs(!this.sewers);
      // Safety net: a screenful needs a few hundred tiles at most; never flood the generator.
      const MAX_WANT = 600;
      if (want.length > MAX_WANT) {
        want.sort((a, b) => a.pri - b.pri);
        want.length = MAX_WANT;
      }
      // A hash of the wanted tiles (two 32-bit FNV-style lanes), not a string of every id: this
      // runs every frame and a long joined string is a lot of garbage.
      let h1 = 0x811c9dc5;
      let h2 = 0x9e3779b9;
      // (Kind, level, x, y in turn, written out: no array a tile.)
      for (const w of want) {
        const k = w.kind === 'battlemap' ? 1 : 0;
        h1 = Math.imul(h1 ^ k, 0x01000193);
        h2 = Math.imul(h2 ^ k, 0x85ebca6b) ^ (h2 >>> 13);
        h1 = Math.imul(h1 ^ w.level, 0x01000193);
        h2 = Math.imul(h2 ^ w.level, 0x85ebca6b) ^ (h2 >>> 13);
        h1 = Math.imul(h1 ^ w.x, 0x01000193);
        h2 = Math.imul(h2 ^ w.x, 0x85ebca6b) ^ (h2 >>> 13);
        h1 = Math.imul(h1 ^ w.y, 0x01000193);
        h2 = Math.imul(h2 ^ w.y, 0x85ebca6b) ^ (h2 >>> 13);
      }
      const wantKey = `${h1 >>> 0}.${h2 >>> 0}.${want.length}`;
      if (wantKey !== this.lastWantKey) {
        this.lastWantKey = wantKey;
        this.gen.want(want);
      }
      const t1 = performance.now();
      // Sea lanes at every overland zoom, gone as the battlemap comes in over it (like the water
      // layer: not cut off chunk by chunk under it) and inside an interior; the ferries' legs hand
      // over to the tiles' ferry line at `FERRY_HAND_OVER`.
      const level = Math.log2((this.geom!.domain_ft * this.cam.ppf * this.app.renderer.resolution) / TILE_N);
      const overland = this.interior ? 0 : 1 - Math.min(1, Math.max(0, this.battle?.stats.alpha ?? 0));
      this.lanes?.update(this.cam, overland, level);
      this.ferryLanes?.update(this.cam, overland * ferryFade(level), level);
      // The hex grid over the surface (not inside a building or site, nor in the sewers).
      // (A players' crawl washes with the whole-map tile's land and water, made once it is here.)
      if (this.hexLayer && this.hexCrawl === 1 && !this.hexLayer.washed) {
        const c = this.tiles.coarse();
        if (c) this.hexLayer.setWash(c.tex, c.biome, halfToFloat, this.geom!.domain_ft);
      }
      const surface = !this.interior && !this.sewers;
      this.hexLayer?.update(this.cam, (this.hexesOn || this.hexPlay) && surface ? 1 : 0, this.app.renderer.resolution, surface);
      // Tracks to the villages and towns added by hand: wherever the tiles' own roads show.
      this.madeTracks?.update(this.cam, this.tiles.container.visible && !this.interior);
      this.drawnRoads?.update(this.cam, this.tiles.container.visible && !this.interior);
      this.bridgeMarks?.update(this.cam, this.tiles.container.visible && !this.interior);
      if (this.standins) {
        if (this.standinEpoch !== this.editEpoch) {
          this.standinEpoch = this.editEpoch;
          this.standins.reset();
        }
        const tiles = this.tiles;
        this.standins.update(this.cam, now, this.towns, (r, t) => tiles.siteReady(r, t), tiles.container.visible && !this.interior);
      }
      this.fallMarks?.update(this.cam, this.tiles.container.visible && !this.interior, this.battle?.stats.alpha ?? 0);
      this.greatTrees?.update(this.cam, surface);
      // (The three finest levels draw it in the terrain too: the layer over it gives each kind its
      // look there; gone as the battlemap comes in over it.)
      this.waterLayer.update(this.cam, this.tiles.container.visible && !this.interior ? 1 - Math.min(1, Math.max(0, this.battle?.stats.alpha ?? 0)) : 0, level > this.geom!.max_level - 2.5);
      // The relief's shadows and hollows, over the tiles alone (the battlemap has its own, and `reliefFade` is out by then).
      const lit = this.tiles;
      this.relief?.update(this.cam, lit.container.visible ? overland * reliefFade(1 / 2 ** this.cam.zoom) : 0, lit.version, (r) => lit.heightTiles(r));
      this.labels?.update(this.cam, now);
      this.sketchLayer?.update(this.cam);
      this.townTraceSprite.update(this.cam, this.townTrace && !this.interior ? this.townTrace : null);
      if (this.sewers) {
        this.sewers.update(this.cam, now);
        // The section in the middle of the view is the one the levels list speaks of.
        const mid = this.sewers.layerAt(this.cam.cx, this.cam.cy);
        if (mid && mid !== this.interior) {
          this.interior = mid;
          this.emitInterior();
        }
      } else {
        this.interior?.update(this.cam);
      }
      this.updatePeek(now);
      const tp = performance.now();
      this.onFrame?.(now);
      this.playMs = performance.now() - tp;
      // (A ghost or ring stays under a still pointer as the camera moves.)
      const cam0 = this.cam;
      if (this.tool?.hoverFollows && this.cursor && !this.pointers.size && this.toolPointer === null) {
        const h = this.hoverCam;
        if (h[0] !== cam0.cx || h[1] !== cam0.cy || h[2] !== cam0.zoom) {
          [h[0], h[1], h[2]] = [cam0.cx, cam0.cy, cam0.zoom];
          this.tool.hover(...cam0.screenToWorld(this.cursor.sx, this.cursor.sy));
        }
      }
      this.drawPlots();
      if (this.tool?.draw || this.toolDrawn) {
        // (A tool with a key: its drawing kept and shifted while only the camera's middle moves,
        // drawn again once that is a quarter of the view away.)
        const cam = this.cam;
        const key = this.tool?.drawKey ? `${this.tool.drawKey()}|${cam.zoom},${cam.width},${cam.height}` : null;
        const [ax, ay] = this.toolAt;
        const far = Math.abs(cam.cx - ax) * cam.ppf > cam.width / 4 || Math.abs(cam.cy - ay) * cam.ppf > cam.height / 4;
        if (key === null || key !== this.toolKey || this.tool !== this.toolKeyOf || far) {
          this.toolLayer.position.set(0, 0);
          this.toolLayer.clear();
          this.tool?.draw?.(this.toolLayer, cam);
          this.toolDrawn = !!this.tool?.draw;
          this.toolKey = key;
          this.toolKeyOf = this.tool;
          this.toolAt = [cam.cx, cam.cy];
        } else {
          this.toolLayer.position.set((ax - cam.cx) * cam.ppf, (ay - cam.cy) * cam.ppf);
        }
      }
      if (now - this.lastDistrictCheck > 300) {
        this.lastDistrictCheck = now;
        this.askDistricts();
        this.askPlaces();
      }
      const t2 = performance.now();
      // What happened this frame: tiles uploaded, chunks built, labels lettered, messages in.
      // (Only while the benchmark drives the camera: a string a frame is garbage otherwise.)
      const ev = this.driver ? `u${this.tiles.lastUploads} b${this.battle?.lastBuilt ?? 0} l${this.labels?.lastCreated ?? 0} m${this.received}` : '';
      this.received = 0;
      this.prof = { tiles: t1 - t0, labels: t2 - t1 - this.playMs, play: this.playMs, uploads: this.tiles.lastUploadMs, render: this.renderMs, gpu: this.gpuMs, frame: dt, ev };
    }

    // The weather: on the surface only, and not in a picture taken of the map.
    if (this.geom) {
      const out = !this.interior && !this.sewers && !this.captureSize;
      const battle = out ? Math.min(1, Math.max(0, this.battle?.stats.alpha ?? 0)) : 0;
      const w = this.captureSize ? null : this.weatherAt(this.cam.cx, this.cam.cy);
      this.weather.update(dt, out ? w : null, this.cam, this.cam.width, this.cam.height, battle);
      // (The battlemap's atmosphere is the weather's: embers, fireflies, falling leaves, snow and the
      // rest drawn on the ground, the same over every chunk.)
      if (this.battle) this.battle.weatherAtmo = out ? this.weather.ground : { kind: 0, strength: 0 };
    }

    if (now - this.lastHud > 100) {
      this.lastHud = now;
      this.emitHud();
    }
  }

  private applyStyle() {
    const tiles = this.tiles!;
    const ftPerPx = 1 / this.cam.ppf;
    // Relief is weaker at coarse scales: exaggerate more when zoomed out, then partially
    // normalize to the view's measured relief so ranges don't drown the rest (never drawn up: a plain stays calm).
    const base = Math.min(25, Math.max(1, (ftPerPx / 2) ** 0.35));
    const target = Math.min(1, Math.max(0.6, Math.sqrt(0.22 / Math.max(1e-4, tiles.reliefRms * base))));
    this.exagFactor += (target - this.exagFactor) * 0.08;
    const u = tiles.frameUniforms.uniforms;
    u.uExag = base * this.exagFactor;
    u.uFtPerPx = ftPerPx;
    const r = tiles.riverFrame.uniforms;
    r.uPpf = this.cam.ppf;
    // Only big rivers when zoomed out; every mapped river from region zoom in.
    r.uMinQ = Math.min(5e6, Math.max(RIVER_Q, RIVER_Q * (ftPerPx / 200)));
    // Map symbols ~11 px apart at any zoom: two power-of-two octaves, crossfaded.
    const k = Math.log2(11 * ftPerPx);
    const k0 = Math.floor(k);
    const f = k - k0;
    tiles.patternCells = [2 ** k0, 2 ** (k0 + 1)];
    // The crossfade between octaves is kept to the middle of each octave, so most of the time
    // only one octave's symbols are evaluated (each costs about half a millisecond a frame).
    const fm = Math.min(1, Math.max(0, (f - 0.3) / 0.4));
    u.uPatMix = fm * fm * (3 - 2 * fm);
    // Symbols are a cartographic abstraction: fade them out at site/battlemap zoom.
    u.uPatAlpha = Math.min(1, Math.max(0, (ftPerPx - 0.8) / 3.2));
    // And at region and continent zoom (from ~6 ft/px, gone by 12: zoom -2.6 to -3.6) they would only be
    // an even wallpaper of dots, so they fade out and are skipped; the forests keep their area tint.
    const far = Math.min(1, Math.max(0, (ftPerPx - 6) / 6));
    u.uSymAlpha = u.uPatAlpha * (1 - far * far * (3 - 2 * far));
    // The paper grain is tied to screen pixels, so zoomed out it is the only detail on wide seas and
    // plains and reads as a speckle over the screen: full up to 12 ft/px, gone by 50.
    const grain = Math.min(1, Math.max(0, (ftPerPx - 12) / 38));
    u.uGrainAlpha = 1 - grain * grain * (3 - 2 * grain);
    // Forest tufts: out to the whole continent, gone (0.9 to 0.574 ft/px) as the battlemap's trees come in,
    // so the fade band past 0.574 draws the tile programs without them.
    const near = Math.min(1, Math.max(0, (ftPerPx - 0.574) / 0.326));
    u.uForestAlpha = near * near * (3 - 2 * near);
    // The woods' area tint, from region zoom out (4 to 24 ft/px), where the tufts' fine hatch
    // averages away.
    const wide = Math.min(1, Math.max(0, (ftPerPx - 4) / 20));
    u.uForestTint = FOREST_TINT * wide * wide * (3 - 2 * wide);
    if (ftPerPx > 300) [u.uContour, u.uIndexEvery] = [1000, 5];
    else if (ftPerPx > 30) [u.uContour, u.uIndexEvery] = [200, 5];
    else if (ftPerPx > 3) [u.uContour, u.uIndexEvery] = [50, 5];
    else [u.uContour, u.uIndexEvery] = [5, 5];
  }

  /** The progress bar now: between the generator's reports it moves on through the stage at the
   * pace the generation has kept so far (each stage's share is `STAGE_WEIGHT`), stopping short of
   * the stage's end until the next report. */
  private shownProgress(): number | null {
    const s = this.stage;
    if (this.progress === null || !s) return this.progress;
    // (Until a tenth is done, a continent of about 5 s.)
    const total = s.base > 0.1 ? (s.at - this.genStarted) / s.base : 5000;
    const left = s.end - s.base;
    const along = Math.min(0.95, (performance.now() - s.at) / Math.max(1, left * total));
    this.progress = Math.max(this.progress, s.base + left * along);
    return this.progress;
  }

  /** The map tiles' shaders compiled in the background (`precompile`) and warmed, while the first
   * continent generates. Compiled in one go, the shaders held the main thread for seconds on some
   * GPUs (the reference laptop: ~8 s with the underground one), and they did so before the
   * generation even started. (The battlemap's: `warmBattle`; underground's: `warmUnder`.) */
  private async warmGpu() {
    const renderer = this.app.renderer;
    const stub = { max_level: 0, domain_ft: 1, sea_level_ft: 0, map_w_ft: 1, map_h_ft: 1 } as Geom;
    const warmTiles = new TileLayer(stub, this.gen);
    await precompile(renderer, [...warmTiles.programs, ...reliefPrograms(), seaLaneProgram(), ...hexPrograms()]);
    warmTiles.warmup(renderer);
    warmTiles.destroy();
    const warmHexes = new HexLayer();
    warmHexes.warmup(renderer);
    warmHexes.destroy();
  }

  /** The lean terrain shaders (`warmLeanTerrain`: ~4 s), then the underground shader
   * compiled in the background and warmed (the reference laptop: ~12 s
   * of compiling, which held the main thread ~7 s when done in one go), then the battlemap's
   * ground with lava (`lavaGroundProgram`: only chunks by lava or a crater use it), after it, so the
   * two compiles never compete with each other or with the map's first seconds. */
  private async warmUnder() {
    await warmLeanTerrain(this.app.renderer);
    await precompile(this.app.renderer, [underProgram]);
    warmUnderground(this.app.renderer);
    await precompile(this.app.renderer, [lavaGroundProgram]);
  }

  /** The battlemap's shaders compiled in the background and its sprite atlas drawn, once the
   * generator has sent the object catalog (early in a continent's generation). */
  private async warmBattle(stub: Geom, catalog: KindInfo[]) {
    const warm = new BattlemapLayer(stub, this.app.renderer, catalog);
    await precompile(this.app.renderer, warm.programs);
    await loadSprites();
    // (Drawn a batch per task: one task drawing it all held the main thread for most of a second.)
    await warmAtlas(this.app.renderer, catalog);
    warm.warmup();
    warm.destroy();
  }

  private emitHud() {
    const sorted = [...this.frameTimes].sort((a, b) => a - b);
    const avg = sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length);
    const ftPerPx = 1 / this.cam.ppf;
    let cursor: HudState['cursor'] = null;
    if (this.cursor && this.tiles) {
      const [x, y] = this.cam.screenToWorld(this.cursor.sx, this.cursor.sy);
      const inside = this.interiorAt(x, y)?.inspect(x, y) ?? null;
      const square = inside ?? (this.battle && this.battle.stats.alpha > 0.5 ? this.battle.inspect(x, y) : null);
      const wood = !inside && square && !square.object ? this.greatTrees?.at(x, y) : null;
      if (square && wood) square.surface = wood === 'trunk' ? 'great tree' : "great tree's root";
      cursor = { x, y, elev: this.tiles.heightAt(x, y), square };
    }
    this.onHud({
      zoom: this.cam.zoom,
      ftPerPx,
      center: { x: this.cam.cx, y: this.cam.cy },
      tier: TIERS.find(([t]) => ftPerPx > t)?.[1] ?? 'Battlemap',
      cursor,
      fps: avg ? 1000 / avg : 0,
      layer: this.tiles?.stats ?? { level: 0, targetTiles: 0, targetReceived: 0, targetUploaded: 0, targetReady: 0, gpuTiles: 0, queuedUploads: 0 },
      gen: this.genStats,
      status: this.status,
      progress: this.shownProgress(),
    });
  }

  private bindInput() {
    const c = this.app.canvas;
    c.style.touchAction = 'none';
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.inputOff) return;
        this.fly = null;
        const r = c.getBoundingClientRect();
        this.cursor = { sx: e.clientX - r.left, sy: e.clientY - r.top };
        if (this.tool?.wheel?.(e, ...this.cam.screenToWorld(this.cursor.sx, this.cursor.sy))) return;
        const lines = e.deltaMode === 1 ? 40 : 1;
        this.vel.z += (-e.deltaY * lines) * 0.00004;
        this.vel.z = Math.max(-0.02, Math.min(0.02, this.vel.z));
      },
      { passive: false },
    );
    c.addEventListener('pointerdown', (e) => {
      this.lastPointerType = e.pointerType;
      if (this.inputOff) return;
      this.fly = null;
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        // Not a live pointer (synthetic input): no capture needed.
      }
      // A second finger on a tool that asks for it: not a stroke after all, but a pinch.
      if (this.tool?.pinchCancels && this.toolPointer !== null && e.pointerType === 'touch') {
        this.tool.cancel();
        this.pointers.set(this.toolPointer, { ...this.toolClient });
        this.toolPointer = null;
      }
      if (this.tool && this.pointers.size === 0 && this.toolPointer === null) {
        const r = c.getBoundingClientRect();
        const [x, y] = this.cam.screenToWorld(e.clientX - r.left, e.clientY - r.top);
        if (this.tool.down(x, y, e)) {
          this.toolPointer = e.pointerId;
          this.toolClient = { x: e.clientX, y: e.clientY };
          this.vel.x = this.vel.y = 0;
          return;
        }
      }
      if (this.sketcher && tracer.picking && underlay.visible) {
        // Picking a colour off the trace picture: the click is the pick (nothing is drawn).
        if (e.button === 0 && this.pointers.size === 0) {
          const r = c.getBoundingClientRect();
          const [x, y] = this.cam.screenToWorld(e.clientX - r.left, e.clientY - r.top);
          tracer.pickAt(x, y);
          return;
        }
      } else if (this.sketcher && underlay.adjust && underlay.visible) {
        // Adjusting the trace picture: a drag on it moves it; the pen doesn't draw (elsewhere pans).
        if (e.button === 0 && this.pointers.size === 0 && this.adjusting === null) {
          const r = c.getBoundingClientRect();
          const [x, y] = this.cam.screenToWorld(e.clientX - r.left, e.clientY - r.top);
          if (underlay.adjustDown(x, y, this.cam.ppf)) {
            this.adjusting = e.pointerId;
            this.vel.x = this.vel.y = 0;
            return;
          }
        }
      } else if (this.sketcher) {
        if (e.button === 0 && this.pointers.size === 0 && this.sketching === null) {
          const r = c.getBoundingClientRect();
          const [x, y] = this.cam.screenToWorld(e.clientX - r.left, e.clientY - r.top);
          this.sketching = e.pointerId;
          this.vel.x = this.vel.y = 0;
          this.sketcher.down(x, y, this.cam.ppf);
          return;
        }
        // A second finger: not a stroke after all, but a pan or pinch.
        if (this.sketching !== null) {
          this.sketcher.cancel();
          this.sketching = null;
        }
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.tap = { x: e.clientX, y: e.clientY, t: performance.now() };
        this.armLongPress(e);
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
        this.vel.x = this.vel.y = 0;
      } else if (this.pointers.size === 2) {
        this.tap = null;
        this.cancelLongPress();
        const [a, b] = [...this.pointers.values()];
        this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    c.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect();
      this.cursor = { sx: e.clientX - r.left, sy: e.clientY - r.top };
      if (e.pointerId === this.adjusting) {
        const [x, y] = this.cam.screenToWorld(e.clientX - r.left, e.clientY - r.top);
        underlay.adjustMove(x, y);
        return;
      }
      if (e.pointerId === this.sketching && this.sketcher) {
        const [x, y] = this.cam.screenToWorld(e.clientX - r.left, e.clientY - r.top);
        this.sketcher.move(x, y);
        return;
      }
      if (this.tool) {
        const [x, y] = this.cam.screenToWorld(e.clientX - r.left, e.clientY - r.top);
        if (e.pointerId === this.toolPointer) {
          this.toolClient = { x: e.clientX, y: e.clientY };
          this.tool.move(x, y, e);
          return;
        }
        if (!this.pointers.size) this.tool.hover(x, y);
      }
      if (!this.pointers.has(e.pointerId) || this.inputOff) return;
      if (this.longPress && e.pointerId === this.longPress.id && Math.hypot(e.clientX - this.longPress.x, e.clientY - this.longPress.y) > 8) this.cancelLongPress();
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchDist > 0) this.cam.zoomAt(Math.log2(d / this.pinchDist), this.zoomOnly ? this.cam.width / 2 : (a.x + b.x) / 2 - r.left, this.zoomOnly ? this.cam.height / 2 : (a.y + b.y) / 2 - r.top);
        this.pinchDist = d;
      } else if (this.drag && this.drag.id === e.pointerId && !this.zoomOnly) {
        const now = performance.now();
        const dx = e.clientX - this.drag.x;
        const dy = e.clientY - this.drag.y;
        this.cam.panPixels(dx, dy);
        const dt = Math.max(1, now - this.drag.t);
        this.vel.x = 0.8 * (dx / dt) + 0.2 * this.vel.x;
        this.vel.y = 0.8 * (dy / dt) + 0.2 * this.vel.y;
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: now };
      }
    });
    const end = (e: PointerEvent) => {
      if (this.longPress?.id === e.pointerId) this.cancelLongPress();
      // (Any click on the map, a tool's or a pick, lets go of a room picked from the search.)
      if (e.type === 'pointerup' && e.pointerId === this.toolPointer && InteriorLayer.picked) this.markRoom(null);
      if (e.pointerId === this.toolPointer) {
        this.toolPointer = null;
        const r = c.getBoundingClientRect();
        const [x, y] = this.cam.screenToWorld(e.clientX - r.left, e.clientY - r.top);
        if (e.type === 'pointerup') this.tool?.up(x, y, e);
        else this.tool?.cancel();
        return;
      }
      if (e.pointerId === this.adjusting) {
        this.adjusting = null;
        underlay.adjustUp();
        return;
      }
      if (e.pointerId === this.sketching) {
        this.sketching = null;
        if (e.type === 'pointerup') this.sketcher?.up();
        else this.sketcher?.cancel();
        return;
      }
      this.pointers.delete(e.pointerId);
      const tap = this.tap;
      this.tap = null;
      if (tap && e.type === 'pointerup' && this.pointers.size === 0 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 5 && performance.now() - tap.t < 400) {
        if (InteriorLayer.picked) this.markRoom(null);
        const r = c.getBoundingClientRect();
        const [x, y] = this.cam.screenToWorld(e.clientX - r.left, e.clientY - r.top);
        // Inside a site, a click offers the ways on from that square; outside, it picks.
        const site = this.interiorAt(x, y);
        // (A tap the tool takes, placing say, is never half a double-tap.)
        const taken = !!this.tool?.tap?.(x, y, e);
        // (Inside, only the main button clicks: a right-click there is the menu's; a tool may still take it.)
        if (e.button !== 0 && !taken && site) {
          if (this.drag?.id === e.pointerId) this.drag = null;
          return;
        }
        const note = !taken && site && !this.interiorStyle.player ? site.noteAt(x, y) : null;
        if (taken) this.lastTap = null;
        else if (note) {
          this.onMoves([], 0, 0);
          this.onNote(note);
        } else if (site) {
          const moves = site.movesAt(x, y);
          this.onMoves(moves, e.clientX - r.left, e.clientY - r.top);
          const room = !moves.length && !this.interiorStyle.player ? site.roomAt(x, y) : null;
          if (room) this.onRoom(room);
        }
        else this.onPick(x, y, e.clientX - r.left, e.clientY - r.top);
        // Touch screens: a second tap nearby soon after is a double-tap.
        if (e.pointerType !== 'mouse' && !taken) {
          const now = performance.now();
          const last = this.lastTap;
          if (last && now - last.t < 350 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30) {
            this.lastTap = null;
            void this.doubleTap(e.clientX - r.left, e.clientY - r.top, false);
          } else {
            this.lastTap = { x: e.clientX, y: e.clientY, t: now };
          }
        }
      }
      if (this.drag?.id === e.pointerId) {
        if (performance.now() - this.drag.t > 80) this.vel.x = this.vel.y = 0;
        this.drag = null;
      }
      if (this.pointers.size < 2) this.pinchDist = 0;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', (e) => {
      this.cursor = null;
      this.tool?.leave?.(e);
    });
    // Sketching pans with the right button, play tools use it: no menu.
    // Inside, for the DM: the ways on from there, a room's notes, a note put down there (a
    // long-press on touch screens).
    c.addEventListener('contextmenu', (e) => {
      if (this.sketcher || this.tool) return e.preventDefault();
      if (this.interiorStyle.player || this.inputOff) return;
      // (A long-press already opened the menu: Android sends contextmenu after it.)
      if (performance.now() - this.longPressAt < 1500) return e.preventDefault();
      // (Android may send it before the long-press timer runs out: one menu, opened here.)
      const touch = !!this.longPress || this.lastPointerType !== 'mouse';
      this.cancelLongPress();
      if (this.openNotesMenu(e.clientX, e.clientY)) {
        e.preventDefault();
        if (touch) {
          this.longPressAt = performance.now();
          this.menuTouch = true;
          this.tap = null;
        }
      }
    });
    // Lifting the finger after a long-press must not click the menu that opened under it.
    c.addEventListener('touchend', (e) => {
      if (!this.menuTouch || e.touches.length) return;
      this.menuTouch = false;
      if (e.cancelable) e.preventDefault();
    });
    c.addEventListener('dblclick', (e) => {
      // Touch double-taps are handled on pointerup (browsers differ on synthesizing these).
      if (this.lastPointerType !== 'mouse' || this.sketcher || this.inputOff) return;
      const r = c.getBoundingClientRect();
      if (this.tool?.dblclick?.(...this.cam.screenToWorld(e.clientX - r.left, e.clientY - r.top))) return;
      void this.doubleTap(e.clientX - r.left, e.clientY - r.top, e.shiftKey);
    });
    if (!this.ownKeys) return;
    window.addEventListener('keydown', (e) => {
      if (this.inputOff || (e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
      if (this.zoomOnly && /^(Arrow|Page|Escape$|\[$|\]$)/.test(e.key)) return;
      const step = 120;
      if (e.key === '+' || e.key === '=') this.zoomBy(0.006);
      else if (e.key === '-' || e.key === '_') this.zoomBy(-0.006);
      else if (e.key === 'ArrowLeft') this.panBy(step, 0);
      else if (e.key === 'ArrowRight') this.panBy(-step, 0);
      else if (e.key === 'ArrowUp') this.panBy(0, step);
      else if (e.key === 'ArrowDown') this.panBy(0, -step);
      else if (e.key === 'g' || e.key === 'G') this.setGrid(!this.gridOn);
      else if (e.key === 'p' || e.key === 'P') this.setPlaces(!this.places);
      else if (this.interior && e.key === 'Escape' && !this.designing) this.exitBuilding();
      else if (e.key === 'PageUp' || e.key === ']') this.levelBy(1);
      else if (e.key === 'PageDown' || e.key === '[') this.levelBy(-1);
    });
  }

  /** Double-click / double-tap: go into a building at battlemap zoom, else zoom in there. */
  private async doubleTap(sx: number, sy: number, shift: boolean) {
    if (this.inputOff || this.zoomOnly) return;
    const [x, y] = this.cam.screenToWorld(sx, sy);
    // Stairs, ladders, the way out, trapdoors, tunnels: take the first way on from the square
    // (into another site, arriving at its way back here).
    const moves = this.interiorAt(x, y)?.movesAt(x, y) ?? [];
    if (moves.length && this.canChangeLevel()) {
      await this.move(moves[0]);
      return;
    }
    if (!this.interior && this.battle && this.battle.stats.alpha > 0.5) {
      const hit = await this.gen.query(x, y);
      if (hit?.kind === 'building') {
        this.lastWay = { at: [x, y], kind: 'enter', t: performance.now() };
        if (await this.enterBuilding(hit.id, undefined, undefined, hit.id.startsWith('w:'))) return;
      }
    }
    this.flyTo({ cx: x, cy: y, zoom: Math.min(this.cam.maxZoom, this.cam.zoom + (shift ? -1.5 : 1.5)) }, 1.5);
  }
}

/** Where a site's way back to `from` is: its level and square. A paired exit (its own far end given: a hidden stair
 * from the deepest level to the keep's top floor) is not the other end of a plain way, so one of those only if there is no other. */
function linkIn(it: Interior, from: string): { level: number; x: number; y: number } | null {
  const ways = it.levels.flatMap((lv, level) => (lv.links ?? []).filter((l) => l.to === from).map((l) => ({ level, x: l.x, y: l.y, paired: !!l.far })));
  return ways.find((w) => !w.paired) ?? ways[0] ?? null;
}

/** Labels for the water drawn by hand that someone named (`e:` renames), at each outline's middle:
 * a lake's look (the sea's water a bay's), the sea at `sea` ft. */
export function waterLabels(e: Edits, sea: number): Feature[] {
  const out: Feature[] = [];
  for (const [id, name] of Object.entries(e.renames ?? {})) {
    const w = id.startsWith('e:') ? e.waters?.[id] : undefined;
    if (!w || !name || w.pts.length < 2) continue;
    const f = outlineLabel(id, name, shore(w));
    const k = lookOf(w, sea).kind;
    out.push({ ...f, kind: k === 'inlet' || k === 'basin' ? 'bay' : 'lake', detail: k });
  }
  return out;
}

/** A label at an outline's middle (its centroid), as wide as the outline. */
function outlineLabel(id: string, name: string, pts: [number, number][]): Feature {
  let [a, cx, cy] = [0, 0, 0];
  for (let k = 0; k < pts.length; k++) {
    const [x0, y0] = pts[k];
    const [x1, y1] = pts[(k + 1) % pts.length];
    const c = x0 * y1 - x1 * y0;
    [a, cx, cy] = [a + c, cx + (x0 + x1) * c, cy + (y0 + y1) * c];
  }
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  const [x, y] = Math.abs(a) > 1e-9 ? [cx / (3 * a), cy / (3 * a)] : [xs.reduce((s, v) => s + v, 0) / xs.length, ys.reduce((s, v) => s + v, 0) / ys.length];
  const extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 40);
  return { id, kind: 'lake', name, x, y, angle: 0, extent_ft: extent };
}

/** Labels for the plateaus someone named (`h:` renames), at each outline's middle (its centroid,
 * as `list_plateaus` gives it). */
export function plateauLabels(e: Edits): Feature[] {
  const out: Feature[] = [];
  for (const [id, name] of Object.entries(e.renames ?? {})) {
    const p = id.startsWith('h:') ? e.plateaus?.[id] : undefined;
    if (!p || !name || p.pts.length < 3) continue;
    let [a, cx, cy] = [0, 0, 0];
    for (let k = 0; k < p.pts.length; k++) {
      const [x0, y0] = p.pts[k];
      const [x1, y1] = p.pts[(k + 1) % p.pts.length];
      const c = x0 * y1 - x1 * y0;
      [a, cx, cy] = [a + c, cx + (x0 + x1) * c, cy + (y0 + y1) * c];
    }
    const xs = p.pts.map((q) => q[0]);
    const ys = p.pts.map((q) => q[1]);
    const [x, y] = Math.abs(a) > 1e-9 ? [cx / (3 * a), cy / (3 * a)] : [xs.reduce((s, v) => s + v, 0) / xs.length, ys.reduce((s, v) => s + v, 0) / ys.length];
    const extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 40);
    out.push({ id, kind: 'plateau', name, x, y, angle: 0, extent_ft: extent, detail: p.kind === 'islet' ? 'islet' : 'plateau' });
  }
  return out;
}
