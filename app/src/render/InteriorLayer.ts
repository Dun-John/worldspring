// A building's interior (or an underground site), drawn over the battlemap at its position
// and rotation: floors by room, walls, doors, windows, stairs and furniture for one level at
// a time, with the rest of the map dimmed. Underground, rock fills the site's grid and the
// surface shows through only faintly; caves get rough, chamfered rock edges. Geometry is in
// the interior's own 5-ft grid units; the container maps them to the screen every frame.
import { plainName } from './plainNames';
import { BufferImageSource, Container, Geometry, Graphics, Mesh, RenderTexture, Shader, Sprite, Text, TextStyle, Texture, UniformGroup, type Renderer } from 'pixi.js';
import { floorFt, lipOf } from '../gen/floor';
import { arenaWallRgb, LINK_WAYS, OPEN_BELOW, ROOF_SLOPE, TERRACE, type Interior, type InteriorItem, type InteriorLevel } from '../gen/protocol';
import { locKey, type DoorState } from '../play/state';
import { dmOnlyHazard } from '../play/vision';
import { customTexture, onLoaded } from './customAtlas';
import { ballistaProp } from './fortProps';
import { IN_RING, houseOf, looksOf, ORIENTED, PLATFORMS, UNDER_DRAWN, VARIED, type Fit } from './furniture';
import { HALL_TONED } from './furniture/tables';
import type { HallTone } from './furniture/hall';
import { sprites } from './spriteCode';
import { ITEM_PX, ItemAtlas, type ItemFrame } from './itemAtlas';
import { sheetFor, thumbSheet, type ThumbSheet, type ThumbTile } from './thumbs';
import type { SquareInfo } from './BattlemapLayer';
import type { Camera } from './camera';
import type { NoteMarker } from '../ui/notes';
import { noiseSource } from './noise';
import { DIST_PAD } from './rockDistance';
import { underLook } from './underTheme';
import { concealed } from './concealed';
import { LINE_ROOM } from './hiddenWays';
import { FIELD_RES, lineWall, nearFloor, roughness, SQUARE_SITES, TERRAIN_CHANNEL, underField, type UnderField } from './underField';
import { nearestWall, wallDistance, type WallDistance } from './wallField';
import { drawMass, drawnDoorsOf, drawnWindows, drawOpening, drawSlits, arcBetween, drawShapedFloors, shapedWalls, massPieces, WALL_OUT, fromSquares, insetParts, shapedPlanOf, shapeIndex, undergroundWalls, yurtRing, YURT_ROOMS, WALL_HALF, wallTangent, within, type Pt, type ShapedPlan } from './roomShapes';
import { drawWinders, winderLinks } from './interior/winder';
import { LAMP_ROOM, drawLampFloor, drawLampGlass, isLampTop } from './interior/lamp';
import { PLASTER, ON_WALL, BACKED, UNDERFOOT, ALONG_RUN, setBack, sideOf, sharedKind, SCATTERED, INK, lockColor, TERRAIN_KINDS, SPAN_KINDS, hash2, IRON, padlock, keyGlyph, blob, COVER, underProgram, yardProgram, UNDER_DIM, itemAt, inOutfallWall, itemVariant, BANNERS, floorColor, floorPattern, standsColor, OPEN_TOP, itemColor, wallTone, GLASS } from './interior/look';
import { SQUARE_FT } from './scale';
import { RAIL_SQUARES, drawRails, drawArcade, drawGatePassage } from './interior/rails';
import { roundVoids, drawRoofs } from './interior/roofs';
import { onRoof, stairBox, treads } from '../gen/roofDetails';
import { terraceRoof, terraceWalls, type TerraceRoof } from './interior/terrace';
import { platformTop, tierLines, waterPatch } from './interior/arena';
import { MADDER, ROOM_FELT, KHANA, yurtRugs, khana, yurtDoor } from './interior/yurt';

export { ON_WALL, BACKED, SCATTERED, LOCK_COLORS, lockColor, sharedKind, underProgram, UNDER_DIM } from './interior/look';
/** A prop on a curving wall: the wall's point (grid), the turn from north to its rock side, that turn
 * as one of 16 steps, and the light for its look drawn unturned. */
interface WallAnchor {
  x: number;
  y: number;
  angle: number;
  step: number;
  light: [number, number];
}
/** A level of smooth rock: its drawn wall, and what a prop on it keeps off (`roughAnchors`). */
interface RoughWalls {
  /** Items on the level when this was worked out. */
  n: number;
  dist: WallDistance;
  /** Where wall props are (grid). */
  taken: [number, number][];
  /** What stands on the floor, and doors' middles. */
  solid: InteriorItem[];
  doors: [number, number][];
}
/** How near a prop's wall must be (squares from its middle), and how much farther than the nearest it may go to keep
 * clear of something; how far props stay apart, and off a door's middle. */
const ROUGH_REACH = 1.75;
const ROUGH_DETOUR = 1;
const PROP_GAP = 0.85;
const DOOR_GAP = 1;
/** Per level, the squares a line's floor can be painted on (`nearFloor`). */
const NEAR_FLOOR = new WeakMap<InteriorLevel, Uint8Array>();
let underQuad: Geometry | null = null;
const quad = () =>
  (underQuad ??= new Geometry({
    attributes: {
      aPosition: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
      aUV: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
    },
    indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
  }));

/**
 * Compile the underground shader up front (by drawing a tiny site once, offscreen), instead
 * of stalling for a third of a second the first time anyone goes underground.
 */
export function warmUnderground(renderer: Renderer) {
  const it: Interior = {
    id: 'u:warmup',
    settlement: 0,
    building: 0,
    name: null,
    function: 'dungeon',
    origin: [0, 0],
    axis: [1, 0],
    across: [0, 1],
    nx: 2,
    ny: 2,
    levels: [{ z: -1, name: '', elevation_ft: 0, cells: [0, 0, -1, 0], rooms: [{ kind: 'chamber', squares: 3, raise_ft: 0, center: [1, 1] }], walls: [], doors: [], windows: [], furniture: [], roof: false, has_stairs: false, natural: false }],
    entry_level: 0,
    stairs: [0, 0, 0, 0],
  };
  const layer = new InteriorLayer(it, 0);
  const target = RenderTexture.create({ width: 4, height: 4 });
  renderer.render({ container: layer.container, target });
  target.destroy(true);
  layer.destroy();
}

/** A way from one square to somewhere else: another level of this site, out to the surface,
 * or another site (trapdoor, stairs, tunnel). `from`: the site it starts in (in a city's
 * sewers, the section under the square); `at`: where it is (world ft; for a front door, the
 * street outside it), so those who take it can arrive there. */
export type Move =
  | { kind: 'level'; label: string; level: number; from: string; at: [number, number] }
  | { kind: 'surface'; label: string; at: [number, number] }
  | { kind: 'site'; label: string; to: string; from: string; at: [number, number]; far?: LinkFar }
  // (The DM's: a room's notes, a note put down at a point; `grid` in the site's grid units.)
  | { kind: 'room'; label: string; id: string; at: [number, number] }
  | { kind: 'note'; label: string; site: string; level: number; grid: [number, number]; at: [number, number] };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Where a paired exit put down by hand comes out (`Level.links` `far`): the far site's level and square. */
export type LinkFar = { level: number; x: number; y: number };
type LevelLink = NonNullable<InteriorLevel['links']>[number];
/** A way's label in the moves list: "Stairs down to Undermountain" for "stairs down to the dungeon" when the
 * site has a name, else its own ("Trapdoor to the sewers · <name>" for other named ways). */
const wayLabel = (item: string, named?: string) => {
  const m = named ? /^(.*\b(?:up|down)) to the .+$/.exec(item) : null;
  return m ? `${cap(m[1])} to ${named}` : cap(item) + (named ? ` · ${named}` : '');
};

/** Squares from the world's corner, wrapped every 256 sewer sections (96 squares each). */
const wrap = (v: number) => (((Math.round(v) % (256 * 96)) + 256 * 96) % (256 * 96));

/** How interiors are drawn for play: for the players' eyes (hidden hazards and undiscovered
 * secret doors left out), and with doors shut or open (`doors`, by location key and door
 * index; null outside play mode: doors are drawn ajar). */
/** An NPC placed in a building or site (the DM's notebook): on a level, at a world point (else
 * in the level's biggest room). */
export interface NpcMarker {
  id: string;
  name: string;
  level: number;
  at?: [number, number];
}

export interface InteriorStyle {
  player: boolean;
  doors: ((loc: string, index: number) => DoorState) | null;
  /** Whether the players have found the hidden hazard `index` of the level's furniture (play's
   * `hazardFound`); unset: none. */
  hazards?: ((loc: string, index: number) => boolean) | null;
  /** Where the players' characters stand at a location (its squares), and the squares behind hidden doors they have
   * been in (`concealed`): a sewer's hidden places are shown to them from then on. */
  party?: (loc: string) => [number, number][];
  entered?: Map<string, Set<number>>;
  /** Whether the players' view shows the rooms' names (unset: it does). */
  roomNames?: () => boolean;
}

/** The ground under an entered underground site's fading rock (`hidesSurface`). */
const UNDER_GROUND = 0x4a4637;

let undergroundGrid = true;
/** The battlemap grid toggle, for underground floors too. */
export function setUndergroundGrid(on: boolean) {
  undergroundGrid = on;
}

/** How long a room picked from the search pulses (s). */
const PICK_PULSE_S = 2.4;
/** How much bigger than its square a way to another named site is drawn (a cellar's way down to a dungeon, the
 * dungeon's way back up): the generator leaves its eight neighbours free for it. */
const WAY_SCALE = 1.7;
/** The same against a wall or another room (the dungeon's way in, as generated): less, to stay off the wall. */
const WAY_SCALE_TIGHT = 1.35;
/** The ways' arrows: a darker warm tan than the stairs' cream (`wayArrow`). */
const WAY_ARROW = 0xb08654;

/** A point note's marker disc (screen px). */
const NOTE_R = 10;
/** The ring and glyph colour per quick-pick tag (else a plain note's). */
const NOTE_TONE: Record<string, number> = { treasure: 0xa87a1c, 'read-aloud': 0x2f5f94, trap: 0xa13a26, secret: 0x5e3f86, monster: 0x46612a };

/** A point note's marker (screen space, the DM's): a cream disc ringed in its tag's colour, with
 * the tag's glyph drawn in ink lines (a chest, a speech bubble, a sprung trap, a keyhole, a
 * skull; else a written page). */
function noteGlyph(tag: string | null): Container {
  const tone = (tag && NOTE_TONE[tag]) || 0x6b4a2c;
  const g = new Graphics().circle(0, 0, NOTE_R + 1.5).fill({ color: 0x2a1f14, alpha: 0.55 }).circle(0, 0, NOTE_R).fill(0xf6ecd0).stroke({ width: 2, color: tone });
  const line = { width: 1.4, color: tone, cap: 'round' as const, join: 'round' as const };
  switch (tag) {
    case 'treasure':
      g.roundRect(-5, -1.5, 10, 6, 1).fill(0xe8c66a).stroke(line);
      g.moveTo(-5, -1.5).quadraticCurveTo(0, -6.5, 5, -1.5).stroke(line);
      g.moveTo(-5, 1).lineTo(5, 1).stroke(line);
      g.rect(-1, 0.2, 2, 2.4).fill(tone);
      break;
    case 'read-aloud':
      g.ellipse(0, -1.2, 5.6, 4).stroke(line);
      g.moveTo(-2.6, 2.3).lineTo(-3.8, 5.4).lineTo(0, 2.7).stroke(line);
      g.moveTo(-2.8, -2.2).lineTo(2.8, -2.2).moveTo(-2.8, -0.2).lineTo(1.6, -0.2).stroke({ ...line, width: 1.1 });
      break;
    case 'trap':
      g.moveTo(-5.5, 3.6).lineTo(5.5, 3.6).stroke(line);
      g.moveTo(-5, 3.6).lineTo(-3.7, -1.8).lineTo(-2.2, 1.6).lineTo(-0.8, -3.6).lineTo(0.8, 1.6).lineTo(2.2, -1.8).lineTo(3.7, 1.6).lineTo(5, 3.6).stroke(line);
      break;
    case 'secret':
      g.circle(0, -1.8, 2.4).fill(tone);
      g.poly([-1.3, -0.6, 1.3, -0.6, 2.2, 4.6, -2.2, 4.6]).fill(tone);
      break;
    case 'monster':
      g.moveTo(-4.4, 1.2).quadraticCurveTo(-5.4, -5.6, 0, -5.8).quadraticCurveTo(5.4, -5.6, 4.4, 1.2).lineTo(2.6, 2.4).lineTo(2.6, 4.8).lineTo(-2.6, 4.8).lineTo(-2.6, 2.4).closePath().fill(0xf3e7c9).stroke(line);
      g.circle(-1.9, -1.4, 1.3).circle(1.9, -1.4, 1.3).fill(tone);
      g.moveTo(-0.9, 3).lineTo(-0.9, 4.8).moveTo(0.9, 3).lineTo(0.9, 4.8).stroke({ ...line, width: 1 });
      break;
    default:
      g.moveTo(-3.6, -5).lineTo(1.6, -5).lineTo(3.8, -2.8).lineTo(3.8, 5).lineTo(-3.6, 5).closePath().fill(0xfffaf0).stroke(line);
      g.moveTo(-1.8, -1.6).lineTo(2, -1.6).moveTo(-1.8, 0.8).lineTo(2, 0.8).moveTo(-1.8, 3).lineTo(0.8, 3).stroke({ ...line, width: 1 });
  }
  const node = new Container();
  node.addChild(g);
  return node;
}

/** A parapet's merlons on the wall band (`wallTone`): lighter, outlined. */
const MERLON = 0x7d776d;
/** The dark in an arrow slit. */
const SLIT = 0x14100c;

/** Walls on the squares as outlined bands (`roomShapes.WALL_OUT`): every one's ink, then their
 * tone over it, one stroke a width each. */
function inkedWalls<W extends { a: [number, number]; b: [number, number] }>(g: Graphics, walls: W[], width: (w: W) => number, tone: number) {
  const widths = [...new Set(walls.map(width))].sort((a, b) => b - a);
  for (const [color, less] of [[INK, 0], [tone, WALL_OUT * 2]]) {
    for (const wd of widths) {
      for (const w of walls) if (width(w) === wd) g.moveTo(w.a[0], w.a[1]).lineTo(w.b[0], w.b[1]);
      g.stroke({ width: wd - less, color, cap: 'square' });
    }
  }
}

/** Windows at `at` along their walls' tangents: an ink frame seated in the wall band, the glass in
 * it, a mullion across its middle. */
function windowPanes(g: Graphics, at: [Pt, Pt][]) {
  if (!at.length) return;
  const quad = ([cx, cy]: Pt, [tx, ty]: Pt, l: number, w: number) => [cx - tx * l - ty * w, cy - ty * l + tx * w, cx + tx * l - ty * w, cy + ty * l + tx * w, cx + tx * l + ty * w, cy + ty * l - tx * w, cx - tx * l + ty * w, cy - ty * l - tx * w];
  for (const [c, t] of at) g.poly(quad(c, t, 0.33, 0.12));
  g.fill(INK);
  for (const [c, t] of at) g.poly(quad(c, t, 0.29, 0.075));
  g.fill(GLASS);
  for (const [c, t] of at) g.poly(quad(c, t, 0.018, 0.08));
  g.fill(INK);
}

/** Props drawn against the wall: `ON_WALL`'s, a sewer's outfall, and its ways out up to a street grate (an `exit`
 * named for the grate, drawn as an iron ladder; other exits are stairs in the floor). */
function onWall(f: InteriorItem): boolean {
  return ON_WALL.has(f.kind) || f.kind === 'outfall' || (f.kind === 'exit' && /grate/i.test(f.name ?? ''));
}

export class InteriorLayer {
  /** The world's renames, for level and room names (`l:`/`r:` ids); set by `MapView`. */
  static names: Record<string, string> = {};
  /** The town's stone tone where the building stands (the ground's cobbles' tint), for a coaching inn's paving under its gallery; set by `MapView`. */
  static paving: ArrayLike<number> = [1, 1, 1];
  /** Other sites' names by id, for the ways to them (a dungeon's from its entrance, a building's); set by `MapView`.
   * The renames (`names`) come first. */
  static ways: Record<string, string> = {};
  /** The place each site underground opened comes up in (a castle, a town), by the site's id: the place's id (for its
   * rename) and name; none for one that comes up in the open. Set by `MapView`. */
  static tops: Record<string, { id: string; name: string } | null> = {};
  /** The renderer furniture and props are drawn into the item atlas with (`MapView`, the gallery);
   * without one they are drawn as vector paths. */
  static renderer: Renderer | null = null;
  /** The room picked from the search (`r:<site>:<level>:<room>`), outlined for the DM; set by `MapView.markRoom`. */
  static picked: string | null = null;
  /** When its outline started to pulse (ms; 0: not yet, the camera still on its way in): for a
   * moment, then it stays. */
  static pickedAt = 0;
  /** The point notes (`m:` ids) of every site, drawn for the DM on their levels; set by `MapView`. */
  static notes: NoteMarker[] = [];
  /** Whether point notes are shown (Layers › Room notes). */
  static notesOn = true;
  readonly container = new Container();
  /** The picked room's outline (grid units, like the plan). */
  private readonly pickedRoom = new Graphics();
  /** The picked room's name over it (screen space, always shown), its spot (grid) and room. */
  private readonly pickedName = new Container();
  private pickedSpot: [number, number] | null = null;
  private pickedRi = -1;
  private readonly dim = new Sprite(Texture.WHITE);
  /** The dim with a U's or a court's yard left open (`Interior.yard`), redrawn each frame; and whether
   * the map is dimmed at all. */
  private readonly yardDim = new Graphics();
  private dimmed = false;
  private readonly plan = new Container();
  /** What is in the hand (`setGhost`), over the plan (which every draw rebuilds). */
  private readonly ghostLayer = new Container();
  private ghostKey = '';
  private readonly labels = new Container();
  private level = 0;
  private labelSpots: { text: Text; x: number; y: number; min: number; ri?: number }[] = [];
  /** NPCs placed here, drawn for the DM only (screen space, like the labels). */
  private readonly marks = new Container();
  private npcs: NpcMarker[] = [];
  private markSpots: { node: Container; x: number; y: number; note?: string }[] = [];
  /** The camera of the last `update` (to find a marker under the pointer). */
  private cam: Camera | null = null;
  /** The underground level's shader mesh, its uniforms and textures. */
  /** A coaching inn's yard paving mesh (under the gallery): its uniforms, shader and geometry, freed with the plan. */
  private yard: { uniforms: UniformGroup; shader: Shader; geometry: Geometry } | null = null;
  /** The roof under a roof terrace, freed with the plan. */
  private terrace: TerraceRoof | null = null;
  private under: { uniforms: UniformGroup; sources: BufferImageSource[]; shader: Shader; mesh: Mesh<any, any>; level: number } | null = null;
  /** Underground levels' textures, worked out once each (`underField`). */
  private readonly fields = new Map<number, UnderField>();
  /** Props along a sewer run (`runOf`), worked out once each. */
  private readonly runs = new WeakMap<InteriorItem, { dir: [number, number]; at: [number, number]; span: [number, number] }>();
  /** Rough walls by level (`roughAnchors`). */
  private readonly rough = new Map<number, RoughWalls>();
  /** Props on a curving wall, worked out once each (`wallAnchor`). */
  private anchors = new WeakMap<InteriorItem, WallAnchor | null>();
  /** The plan as drawn: the players' window leaves out what lies behind hidden sewer doors they haven't found. */
  private shown: Interior;
  /** The squares left out of it (1), if any. */
  private concealed: Uint8Array | null = null;
  /** Toward the light (screen NW) in grid axes, rounded to 45 degrees, for items' shading. */
  private light: [number, number] = [-Math.SQRT1_2, -Math.SQRT1_2];
  /** The building's walls' tone (`wallTone`), for a secret door drawn as wall. */
  private wallColor = INK;
  /** The other levels' furniture going into the item atlas a little a frame (`update`), so that
   * changing level finds it drawn; or a sewer section's own before it is drawn (`drawSoon`); null once done (or
   * never: peeks, ghosts). */
  private warming: Iterator<boolean> | null = null;

  /** `peek`: the ground floor shown through a faded roof while hovering (no dimming or
   * labels). `ghost`: faint, floors only. `tile`: a section of a city's sewers drawn with the
   * others round it (`Sewers`: they dim the map; tunnels run to the edge). */
  constructor(
    /** The true plan (`shown`: as drawn). */
    readonly interior: Interior,
    private readonly sea: number,
    readonly peek = false,
    readonly ghost = false,
    private readonly style: InteriorStyle = { player: false, doors: null },
    readonly tile = false,
    /** Textures already worked out (in a worker), by level. */
    fields?: Map<number, UnderField>,
    /** The level shown first (else the one entered on). */
    start?: number,
    /** The plan `fields` were worked out from (else `interior`). */
    fieldsOf?: Interior,
    /** Not drawn yet: its props go into the item atlas a little a frame first (`drawSoon`). */
    later = false,
  ) {
    this.shown = interior;
    this.conceal();
    // (Worked out for another plan than the one drawn: made here instead.)
    if (!fieldsOf || fieldsOf === this.shown) for (const [l, f] of fields ?? []) this.fields.set(l, f);
    this.dimmed = this.dim.visible = !peek && !ghost && !tile;
    // Underground (entered) the map above isn't drawn (`hidesSurface`): where the rock fades out
    // the ground shows as one flat tone, about the surface's dimmed land. Else the map dimmed.
    this.dim.tint = this.hidesSurface ? UNDER_GROUND : 0x14100c;
    this.dim.alpha = this.hidesSurface ? 1 : this.underground ? UNDER_DIM : 0.55;
    this.labels.visible = !peek && !ghost;
    this.marks.visible = !peek && !ghost && !style.player;
    this.container.addChild(this.dim, this.yardDim, this.plan, this.pickedRoom, this.ghostLayer, this.labels, this.pickedName, this.marks);
    this.level = Math.max(0, Math.min(interior.levels.length - 1, start ?? interior.entry_level));
    // Light from the NW of the screen, in grid axes, rounded to 45 degrees so items lit alike share
    // one look in the item atlas.
    const [lx, ly] = [-Math.SQRT1_2, -Math.SQRT1_2];
    const la = Math.round(Math.atan2(lx * interior.across[0] + ly * interior.across[1], lx * interior.axis[0] + ly * interior.axis[1]) / (Math.PI / 4)) * (Math.PI / 4);
    this.light = [Math.cos(la), Math.sin(la)];
    if (later && InteriorLayer.renderer) {
      this.warming = this.warmLevel(this.level);
      return;
    }
    this.draw();
    if (!peek && !ghost && !tile && interior.levels.length > 1 && InteriorLayer.renderer) this.warming = this.warmLevels();
  }

  /** Draws the other levels' furniture into the item atlas one piece a step (yielding true), in
   * the order of how near each level is to the one shown; an underground level waits (yielding
   * false) for its textures from the worker (`prefetch`), which its props are fitted to. */
  private *warmLevels(): Generator<boolean> {
    const start = this.level;
    const order = this.shown.levels.map((_, li) => li).filter((li) => li !== start).sort((a, b) => Math.abs(a - start) - Math.abs(b - start) || a - b);
    for (const li of order) {
      while (this.underground && !this.fields.has(li)) yield false;
      yield* this.warmLevel(li);
    }
  }

  /** One level's (`warmLevels`). */
  private *warmLevel(li: number): Generator<boolean> {
    const atlas = ItemAtlas.for(InteriorLayer.renderer!);
    for (const f of this.shown.levels[li].furniture) {
      if (f.sprite || !this.drawnAsItem(f, li)) continue;
      const keep = this.level;
      this.level = li;
      try {
        atlas.get(this.itemKey(f), (ig) => this.drawItem(ig, f), [f.x, f.y]);
      } finally {
        this.level = keep;
      }
      yield true;
    }
  }

  /** Go on with the furniture into the item atlas for about `ms` of drawing (and its flush, up to as much again). */
  private warmFor(ms: number) {
    const t0 = performance.now();
    let drawn = false;
    while (this.warming && performance.now() - t0 < ms) {
      const step = this.warming.next();
      if (step.done) this.warming = null;
      else if (!step.value) break;
      else drawn = true;
    }
    if (drawn) ItemAtlas.for(InteriorLayer.renderer!).flush();
  }

  /** For a layer made `later`: a frame's work towards drawing it; true once it is drawn. (A big sewer section drawn
   * whole on the frame it came in held that frame 50-80 ms, most of it looks of props not seen before.) */
  drawSoon(): boolean {
    const t0 = performance.now();
    this.warmFor(2);
    // (Drawn on a frame of its own, unless there was next to nothing to do before it.)
    if (this.warming || performance.now() - t0 > 1.5) return false;
    this.redraw();
    return true;
  }

  /** Whether a piece of furniture is drawn as an item (from the item atlas, or from its uploaded
   * picture: `f.sprite`), not as floor or not at all here. */
  private drawnAsItem(f: InteriorItem, li = this.level): boolean {
    // (Underground, the shader paints sewage and lava channels and mycelium carpets; water, chasms
    // and rubble lie on the floor, the bridges over them are vector.)
    if (this.underground && (f.kind === 'sewage' || f.kind === 'lava' || f.kind === 'mycelium')) return false;
    if (TERRAIN_KINDS.has(f.kind) || SPAN_KINDS.has(f.kind)) return false;
    // (A round tower's winding stair is drawn whole, on the floor under the walls: `drawWinders`.)
    if (f.kind === 'winder' || f.kind === 'stair_well') return false;
    // (A boss chamber's platform and galleries are raised floor, drawn by the floor heights: `underField` `liftField`.)
    if (f.kind === 'platform' || f.kind === 'balcony') return false;
    // (A key is for the DM's eyes only.)
    if (this.style.player && f.kind === 'key') return false;
    // Marks where a tunnel leaves the section: the next section is drawn on from there.
    if (this.tile && f.kind === 'continues') return false;
    return !(this.style.player && this.hiddenHazard(f, li));
  }

  /** Whether `f` of level `li` is a hidden hazard the players haven't found. */
  private hiddenHazard(f: InteriorItem, li: number): boolean {
    return dmOnlyHazard(f.hazard) && !this.style.hazards?.(locKey(this.shown.id, li), this.interior.levels[li].furniture.indexOf(f));
  }

  /** An underground site (rock all round, levels below the surface). */
  get underground(): boolean {
    // (`u:` sites behind entrances, `w:` sewer sections, `k:` keeps' deep dungeons.)
    return /^[uwky]:/.test(this.shown.id);
  }

  /** Entered underground (not a peek or ghost): rock all round, the map above not drawn at all
   * (`MapView` hides the tiles and the battlemap under it, as in the sewers: they cost several ms
   * of GPU a frame on the reference laptop under a full screen of rock). */
  get hidesSurface(): boolean {
    return this.underground && this.dimmed;
  }

  /** The site a world point's square leads to (a trapdoor, stairs, ladder or tunnel to
   * another site), else null. */
  linkAt(wx: number, wy: number): string | null {
    const [gx, gy] = this.toGrid(wx, wy);
    const [i, j] = [Math.floor(gx), Math.floor(gy)];
    return this.shown.levels[this.level].links?.find((k) => k.x === i && k.y === j)?.to ?? null;
  }

  /** The room under a world point on the level in view (`r:<site>:<level>:<room>`), if any. */
  roomAt(wx: number, wy: number): string | null {
    const it = this.shown;
    const [i, j] = this.toGrid(wx, wy).map(Math.floor);
    const ri = i >= 0 && j >= 0 && i < it.nx && j < it.ny ? (it.levels[this.level]?.cells[j * it.nx + i] ?? -1) : -1;
    return ri >= 0 ? `r:${it.id}:${this.level}:${ri}` : null;
  }

  /** The DM's entries for a point inside (the context menu): the room's notes, a note here. */
  noteMoves(wx: number, wy: number): Move[] {
    const room = this.roomAt(wx, wy);
    if (!room) return [];
    const ri = Number(room.slice(room.lastIndexOf(':') + 1));
    const g = this.toGrid(wx, wy);
    const grid: [number, number] = [Math.round(g[0] * 100) / 100, Math.round(g[1] * 100) / 100];
    return [
      { kind: 'room', label: `Notes on ${this.roomName(this.level, ri)}`, id: room, at: [wx, wy] },
      { kind: 'note', label: 'Add a note here', site: this.shown.id, level: this.level, grid, at: [wx, wy] },
    ];
  }

  /** The ways on from the square under a world point (stairs and ladders up and down, the way
   * out, trapdoors and tunnels to other sites, a sewer run into the next section), first the
   * one a double-click takes. */
  movesAt(wx: number, wy: number): Move[] {
    const it = this.shown;
    const [gx, gy] = this.toGrid(wx, wy);
    const [i, j] = [Math.floor(gx), Math.floor(gy)];
    if (i < 0 || j < 0 || i >= it.nx || j >= it.ny) return [];
    const lv = it.levels[this.level];
    const n = it.levels.length;
    const out: Move[] = [];
    const at = this.toWorld(i + 0.5, j + 0.5);
    const level = (li: number, dir: 'up' | 'down', what?: string): Move => ({ kind: 'level', label: `${cap(what ?? `go ${dir}`)} to ${this.levelName(li)}`, level: li, from: it.id, at });
    const near = this.wayNear(lv, gx, gy);
    const item = near ?? itemAt(lv, i, j) ?? lv.furniture.find((f) => f.kind === 'outfall' && inOutfallWall(f, gx, gy));
    // A paired exit put down by hand: straight to its far end.
    const hand = near ? undefined : lv.links?.find((k) => k.far && k.x === i && k.y === j);
    if (hand?.far) out.push({ kind: 'site', label: this.linkText(hand), to: hand.to, from: it.id, at, far: hand.far });
    const link = near ? this.wayLink(lv, near) : hand ? undefined : lv.links?.find((k) => k.x === i && k.y === j);
    // (A renamed site goes by its name.)
    const named = link && InteriorLayer.siteName(link.to);
    if (link) out.push({ kind: 'site', label: wayLabel(item?.name ?? 'follow the way through', named), to: link.to, from: it.id, at });
    if (item && !link && !hand) {
      if (item.kind === 'exit') out.push({ kind: 'surface', label: `Up to the surface (${item.name.toLowerCase()})`, at });
      else if (item.kind === 'outfall') out.push({ kind: 'surface', label: `Out into the open (${item.name.toLowerCase()})`, at: this.toWorld(item.x + 0.5, item.y + 0.5) });
      // Ways up and down within the site: the level above or below has its pair here.
      else if (item.kind === 'up' && this.level + 1 < n) out.push(level(this.level + 1, 'up', item.name));
      else if (item.kind === 'down' && this.level > 0) out.push(level(this.level - 1, 'down', item.name));
    }
    // A building's stair block: up and down to the floors it reaches.
    const [sx, sy, sw, sh] = it.stairs;
    if (!this.underground && lv.has_stairs && i >= sx && i < sx + sw && j >= sy && j < sy + sh) {
      if (this.level + 1 < n && it.levels[this.level + 1].has_stairs) out.push(level(this.level + 1, 'up', 'stairs up'));
      if (this.level > 0 && it.levels[this.level - 1].has_stairs) out.push(level(this.level - 1, 'down', 'stairs down'));
    }
    // A round tower's winding stair: up from the landing at the top of its run, down from the one
    // where it comes up (the same square on both floors, marked by an arrow: `winderLinks`).
    if (!this.underground && item?.kind === 'winder') {
      const { up, down } = winderLinks(it, this.level);
      if (up.has(`${i},${j}`)) out.push(level(this.level + 1, 'up', 'up the winding stair'));
      if (down.has(`${i},${j}`)) out.push(level(this.level - 1, 'down', 'down the winding stair'));
    }
    // A building's front door (or a back door): out into the street.
    if (!this.underground && this.level === it.entry_level) {
      const door = lv.doors.find((d) => {
        if (d.kind !== 'front' && d.kind !== 'back' && d.kind !== 'arch') return false;
        const [mx, my] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
        return Math.abs(gx - mx) < 0.9 && Math.abs(gy - my) < 0.9;
      });
      if (door) out.push({ kind: 'surface', label: door.kind === 'arch' ? 'Leave by the carriage arch' : `Leave by the ${door.kind} door`, at: this.toWorld(...this.outside(door)) });
    }
    return out;
  }

  /** The middle of the square just outside a door in the outer wall (grid units). */
  outside(d: InteriorLevel['doors'][number]): [number, number] {
    const [mx, my] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
    // Across the door's edge, one side is a room and the other is out.
    const [nx, ny] = d.a[0] === d.b[0] ? [1, 0] : [0, 1];
    const lv = this.shown.levels[this.level];
    const inRoom = (x: number, y: number) => {
      const [i, j] = [Math.floor(x), Math.floor(y)];
      return i >= 0 && j >= 0 && i < this.shown.nx && j < this.shown.ny && lv.cells[j * this.shown.nx + i] >= 0;
    };
    const s = inRoom(mx + nx * 0.5, my + ny * 0.5) ? -1 : 1;
    return [mx + nx * 0.5 * s, my + ny * 0.5 * s];
  }

  /** Where this site's way back to `from` is: its level and grid square. */
  linkTo(from: string): { level: number; x: number; y: number } | null {
    for (let li = 0; li < this.shown.levels.length; li++) {
      const k = this.shown.levels[li].links?.find((l) => l.to === from);
      if (k) return { level: li, x: k.x, y: k.y };
    }
    return null;
  }

  /** A section of a city's sewers (`w:<layout>:<sx>:<sy>`). */
  get sewer(): boolean {
    return this.shown.id.startsWith('w:');
  }

  get currentLevel(): number {
    return this.level;
  }

  setLevel(i: number) {
    const n = this.shown.levels.length;
    this.level = Math.max(0, Math.min(n - 1, i));
    this.draw();
  }

  /** Work out the other levels' textures in the background, so changing level doesn't stall. */
  prefetch(prepare: (it: Interior, level: number) => Promise<UnderField>) {
    if (!this.underground) return;
    for (let l = 0; l < this.shown.levels.length; l++) {
      if (this.fields.has(l)) continue;
      void prepare(this.shown, l).then((f) => {
        if (!this.dead && !this.fields.has(l)) this.fields.set(l, f);
      });
    }
  }

  /** Draw the level again (doors opened or shut, play mode on or off). */
  redraw() {
    this.conceal();
    this.draw();
  }

  /** A sewer section as the players' window draws it (`concealed`); as it is, for the DM. */
  static seenBy(it: Interior, style: InteriorStyle) {
    if (!style.player) return { shown: it, hidden: null };
    const loc = locKey(it.id, it.entry_level);
    const found = (k: number) => {
      const st = style.doors?.(loc, k);
      return !!st && !!(st.found || st.open);
    };
    return concealed(it, found, InteriorLayer.partyIn(it, style), (style.entered ??= new Map()));
  }

  /** Where the party stands in a sewer section (its squares). */
  private static partyIn(it: Interior, style: InteriorStyle): [number, number][] {
    const [ox, oy] = [Math.round(it.origin[0] / SQUARE_FT), Math.round(it.origin[1] / SQUARE_FT)];
    return (style.party?.(`w:${it.settlement}`) ?? []).map(([x, y]) => [x - ox, y - oy]);
  }

  /** Take up the plan to draw: the shader's textures and what was fitted to the walls go when it changes. */
  private conceal() {
    if (!this.tile) return;
    const { shown, hidden } = InteriorLayer.seenBy(this.interior, this.style);
    this.concealed = hidden;
    if (shown === this.shown) return;
    this.shown = shown;
    this.fields.clear();
    this.rough.clear();
    this.anchors = new WeakMap();
    this.wayItems = null;
    this.freeUnder();
  }

  /** Whether a world point lies in a place the players don't know of (their window only). */
  concealedAt(wx: number, wy: number): boolean {
    if (!this.concealed) return false;
    const [i, j] = this.toGrid(wx, wy).map(Math.floor);
    return i >= 0 && j >= 0 && i < this.interior.nx && j < this.interior.ny && this.concealed[j * this.interior.nx + i] === 1;
  }

  /** The party moved: draw again if they now stand in such a place. */
  partyMoved() {
    const { nx, ny } = this.interior;
    const hidden = this.concealed;
    if (hidden && InteriorLayer.partyIn(this.interior, this.style).some(([x, y]) => x >= 0 && y >= 0 && x < nx && y < ny && hidden[Math.floor(y) * nx + Math.floor(x)])) this.redraw();
  }

  /** Position the plan for the camera (grid units → screen). */
  update(cam: Camera) {
    this.cam = cam;
    const it = this.shown;
    const [sx, sy] = cam.worldToScreen(it.origin[0], it.origin[1]);
    const s = SQUARE_FT * cam.ppf;
    for (const c of [this.plan, this.pickedRoom, this.ghostLayer]) {
      c.position.set(sx, sy);
      c.rotation = Math.atan2(it.axis[1], it.axis[0]);
      c.scale.set(s);
    }
    if (this.under) {
      this.under.uniforms.uniforms.uTime = performance.now() / 1000;
      this.under.uniforms.uniforms.uGrid = undergroundGrid ? 1 : 0;
    }
    if (this.terrace) this.terrace.uniforms.uniforms.uPxPerSq = s;
    if (this.yard) {
      this.yard.uniforms.uniforms.uPxPerSq = s;
      this.yard.uniforms.uniforms.uGrid = undergroundGrid ? 1 : 0;
    }
    // The other levels' furniture into the atlas, ~1.5 ms of drawing a frame (and its flush,
    // about as much again), so a change of level doesn't draw a whole level's on one frame.
    if (this.warming) this.warmFor(1.5);
    // (Over the whole screen, the view turned or not: `Camera.turn`.)
    const span = Math.hypot(cam.width, cam.height);
    this.dim.position.set((cam.width - span) / 2, (cam.height - span) / 2);
    this.dim.width = this.dim.height = span;
    // (Roadmap 7, 164: a yard the building stands round left undimmed, the ground as outside.)
    const yard = this.shown.yard;
    const open = this.dimmed && yard?.length === 4 && !this.underground && (this.shown.levels[this.level]?.z ?? -1) >= 0;
    this.dim.visible = this.dimmed && !open;
    this.yardDim.visible = open;
    if (open) {
      this.yardDim.clear();
      this.yardDim.rect(this.dim.position.x, this.dim.position.y, span, span).fill({ color: this.dim.tint, alpha: this.dim.alpha });
      this.yardDim.poly(yard.flatMap(([x, y]) => cam.worldToScreen(...this.toWorld(x, y)))).cut();
    }
    for (const l of this.labelSpots) {
      l.text.rotation = -cam.turn;
      const w = this.toWorld(l.x, l.y);
      const [lx, ly] = cam.worldToScreen(w[0], w[1]);
      l.text.position.set(lx, ly);
      // Only rooms big enough on screen get a label.
      l.text.visible = l.min * s > 70 && l.ri !== this.pickedRi;
    }
    this.placeWays(cam, s);
    if (this.pickedSpot) {
      this.pickedName.position.set(...cam.worldToScreen(...this.toWorld(...this.pickedSpot)));
      this.pickedName.rotation = -cam.turn;
      // (Three slow beats, from and back to full, once its squares are big enough to see.)
      if (!InteriorLayer.pickedAt && s >= 12) InteriorLayer.pickedAt = performance.now();
      const t = InteriorLayer.pickedAt ? (performance.now() - InteriorLayer.pickedAt) / 1000 : PICK_PULSE_S;
      this.pickedRoom.alpha = t < PICK_PULSE_S ? 0.45 + 0.55 * Math.cos((t * Math.PI * 2) / 1.6) ** 2 : 1;
    }
    this.placeMarks(cam);
  }

  private placeMarks(cam: Camera) {
    for (const m of this.markSpots) {
      const w = this.toWorld(m.x, m.y);
      m.node.position.set(...cam.worldToScreen(w[0], w[1]));
      m.node.rotation = -cam.turn;
    }
  }

  /** The NPCs placed in this building or site (the DM's). */
  setNpcs(list: NpcMarker[]) {
    if (JSON.stringify(list) === JSON.stringify(this.npcs)) return;
    this.npcs = list;
    this.drawMarks();
  }

  /** Where an NPC stands on its level (grid): their point, else the biggest room's middle. */
  npcSpot(m: NpcMarker): [number, number] {
    if (m.at) return this.toGrid(m.at[0], m.at[1]);
    const lv = this.shown.levels[m.level];
    const room = lv?.rooms.reduce((a, r) => (r.squares > a.squares && r.kind !== 'floor' ? r : a), lv.rooms[0]);
    // Just below the middle, clear of the room's name.
    return room ? [room.center[0], room.center[1] + 1.2] : [this.shown.nx / 2, this.shown.ny / 2];
  }

  private drawMarks() {
    this.marks.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.markSpots = [];
    if (!this.marks.visible) return;
    const style = new TextStyle({ fontFamily: ['Palatino Linotype', 'Georgia', 'serif'], fontSize: 12, fontWeight: 'bold', fill: '#fde68a', stroke: { color: '#2a1f14', width: 3, join: 'round' } });
    const here = this.npcs.filter((m) => m.level === this.level);
    // Several in one room spread out along a row.
    const taken = new Map<string, number>();
    for (const m of here) {
      const [gx, gy] = this.npcSpot(m);
      const k = `${Math.round(gx)},${Math.round(gy)}`;
      const n = taken.get(k) ?? 0;
      taken.set(k, n + 1);
      const node = new Container();
      const dot = new Graphics().circle(0, 0, 7).fill(0xb45309).stroke({ width: 2, color: 0xfde68a }).moveTo(-2.5, -1).lineTo(0, -4).lineTo(2.5, -1).stroke({ width: 1.5, color: 0xfde68a });
      const text = new Text({ text: m.name, style, anchor: { x: 0.5, y: 0 }, resolution: 2 });
      text.position.set(0, 8);
      node.addChild(dot, text);
      this.marks.addChild(node);
      this.markSpots.push({ node, x: gx + n * 1.2, y: gy });
    }
    if (!InteriorLayer.notesOn) return;
    for (const m of InteriorLayer.notes) {
      if (m.site !== this.shown.id || m.level !== this.level) continue;
      const node = noteGlyph(m.glyph);
      this.marks.addChild(node);
      this.markSpots.push({ node, x: m.at[0], y: m.at[1], note: m.id });
    }
  }

  /** Draw the point notes again (`InteriorLayer.notes` or `notesOn` changed). */
  drawNotes() {
    this.drawMarks();
    if (this.cam) this.placeMarks(this.cam);
  }

  /** The point note whose marker is under a world point (within its disc on screen), if any. */
  noteAt(wx: number, wy: number): string | null {
    if (!this.cam || !this.marks.visible || !this.container.visible) return null;
    const [px, py] = this.cam.worldToScreen(wx, wy);
    let best: string | null = null;
    let bestD = NOTE_R + 4;
    for (const m of this.markSpots) {
      if (!m.note) continue;
      const d = Math.hypot(m.node.position.x - px, m.node.position.y - py);
      if (d < bestD) [best, bestD] = [m.note, d];
    }
    return best;
  }

  /** Mark the picked room (`InteriorLayer.picked`) if it is on this level: a soft gold wash
   * over its squares, a gold line (on a dark one) round its edges that border another room or
   * none, and its name over it. */
  drawPicked() {
    const g = this.pickedRoom.clear();
    this.pickedName.removeChildren().forEach((c) => c.destroy());
    [this.pickedSpot, this.pickedRi] = [null, -1];
    const m = /^r:(.+):(\d+):(\d+)$/.exec(InteriorLayer.picked ?? '');
    if (!m || m[1] !== this.shown.id || Number(m[2]) !== this.level || this.peek || this.ghost || this.style.player) return;
    const ri = Number(m[3]);
    const { nx, ny } = this.shown;
    const lv = this.shown.levels[this.level];
    const cells = lv?.cells;
    if (!cells || !lv.rooms[ri]) return;
    const at = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && cells[j * nx + i] === ri;
    let first: [number, number] | null = null;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        if (at(i, j)) {
          g.rect(i, j, 1, 1);
          first ??= [i + 0.5, j + 0.5];
        }
    g.fill({ color: 0xf5c04a, alpha: 0.2 });
    // (A stroke uses up its path: the edges are traced once per line.)
    const edges = () => {
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          if (!at(i, j)) continue;
          if (!at(i, j - 1)) g.moveTo(i, j).lineTo(i + 1, j);
          if (!at(i, j + 1)) g.moveTo(i, j + 1).lineTo(i + 1, j + 1);
          if (!at(i - 1, j)) g.moveTo(i, j).lineTo(i, j + 1);
          if (!at(i + 1, j)) g.moveTo(i + 1, j).lineTo(i + 1, j + 1);
        }
    };
    edges();
    g.stroke({ width: 0.42, color: 0x2a1f14, alpha: 0.6, cap: 'square' });
    edges();
    g.stroke({ width: 0.22, color: 0xf6c453, cap: 'square' });
    if (!first) return;
    const c = lv.rooms[ri].center;
    this.pickedSpot = at(Math.floor(c[0]), Math.floor(c[1])) ? [c[0], c[1]] : first;
    this.pickedRi = ri;
    const style = new TextStyle({ fontFamily: ['Palatino Linotype', 'Georgia', 'serif'], fontSize: 14, fontStyle: 'italic', fontWeight: 'bold', fill: '#fcd56a', stroke: { color: '#2a1f14', width: 4, join: 'round' } });
    this.pickedName.addChild(new Text({ text: this.roomName(this.level, ri), style, anchor: 0.5, resolution: 2 }));
  }

  /** World ft of a grid point. */
  toWorld(x: number, y: number): [number, number] {
    const it = this.shown;
    return [it.origin[0] + (it.axis[0] * x + it.across[0] * y) * SQUARE_FT, it.origin[1] + (it.axis[1] * x + it.across[1] * y) * SQUARE_FT];
  }

  /** Grid coordinates of a world point. */
  toGrid(wx: number, wy: number): [number, number] {
    const it = this.shown;
    const dx = wx - it.origin[0];
    const dy = wy - it.origin[1];
    return [(dx * it.axis[0] + dy * it.axis[1]) / SQUARE_FT, (dx * it.across[0] + dy * it.across[1]) / SQUARE_FT];
  }

  /** Tactical info for a world point inside the building (null outside it). */
  inspect(wx: number, wy: number): SquareInfo | null {
    const it = this.shown;
    const lv = it.levels[this.level];
    if (!lv) return null;
    const [gx, gy] = this.toGrid(wx, wy);
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    if (i < 0 || j < 0 || i >= it.nx || j >= it.ny) return null;
    const room = lv.cells[j * it.nx + i];
    // (A level still being laid out can name a room it has no entry for yet.)
    if (room < 0 || !lv.rooms[room]) return null;
    const onStairs = i >= it.stairs[0] && i < it.stairs[0] + it.stairs[2] && j >= it.stairs[1] && j < it.stairs[1] + it.stairs[3];
    const item = itemAt(lv, i, j);
    let object: SquareInfo['object'] = null;
    if (item) {
      const linked = lv.links?.some((k) => k.x === i && k.y === j) || ['exit', 'outfall', 'up', 'down'].includes(item.kind);
      const notes = [item.blocks_move ? 'blocks movement' : 'passable', item.height_ft >= 5 ? `${item.height_ft} ft tall` : '', item.hazard ?? '', linked ? 'double-click to follow' : ''].filter(Boolean).join(' · ');
      object = { name: this.itemName(item), cover: COVER[item.cover], notes };
    } else if (onStairs) {
      object = { name: 'stairs', cover: COVER[0], notes: 'difficult terrain' };
    }
    // (At a lip: the drop beside it and the cover its edge gives from below.)
    const lip = lipOf(lv, it.nx, it.ny, i, j);
    if (lip) object = object ? { ...object, cover: `${object.cover}; ${lip.cover}`, notes: [object.notes, lip.note].filter(Boolean).join(' · ') } : { name: 'lip', cover: lip.cover, notes: lip.note };
    const elev = lv.elevation_ft + floorFt(lv, it.nx, it.ny, i, j);
    return { elevationFt: Math.round(elev - this.sea), tier: Math.floor((elev - this.sea) / 5), surface: `${this.roomName(this.level, room)} (${this.levelName(this.level)})`, object };
  }

  private dead = false;

  destroy() {
    this.dead = true;
    this.container.destroy({ children: true });
    this.freeUnder();
    this.freeYard();
  }

  private freeYard() {
    this.terrace?.free();
    this.terrace = null;
    if (!this.yard) return;
    this.yard.shader.destroy();
    this.yard.geometry.destroy();
    this.yard = null;
  }

  /** Let go of the underground level's shader, then its textures (the shared program and
   * noise stay). */
  private freeUnder() {
    if (!this.under) return;
    this.under.shader.destroy();
    this.under.sources.forEach((t) => t.destroy());
    this.under = null;
  }

  /** The level painted by the underground shader from its textures (`underField`). */
  private drawUnderground(lv: InteriorLevel) {
    const it = this.shown;
    const { nx, ny } = it;
    this.freeUnder();
    let f = this.fields.get(this.level);
    if (!f) this.fields.set(this.level, (f = underField(it, this.level)));
    const { w, h, pad, data, cells, liquidKind, shapes, shapeCount, cave, caverns, mat, terrain, dist, lift } = f;
    // Built sites keep square corners: walls measured from the squares, the field unsmoothed.
    const square = SQUARE_SITES.has(it.function);
    const fieldSrc = new BufferImageSource({ resource: data, width: w, height: h, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: square ? 'nearest' : 'linear', addressMode: 'clamp-to-edge' });
    const cellSrc = new BufferImageSource({ resource: cells, width: nx, height: ny, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'nearest' });
    // Shaped rooms' boxes and looks; caverns breaking in and mycelium carpets (a blank texel when there are none).
    const shapeSrc = new BufferImageSource({ resource: shapes, width: Math.max(1, shapeCount), height: 2, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'nearest' });
    const caveSrc = new BufferImageSource({ resource: cave ?? new Uint8Array(4), width: cave ? nx * FIELD_RES : 1, height: cave ? ny * FIELD_RES : 1, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'linear', addressMode: 'clamp-to-edge' });
    // Water, chasms and rubble slopes (a blank texel when there are none).
    const terrainSrc = new BufferImageSource({ resource: terrain ?? new Uint8Array(4), width: terrain ? nx * FIELD_RES : 1, height: terrain ? ny * FIELD_RES : 1, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'linear', addressMode: 'clamp-to-edge' });
    // Ledges and steps: the edges between floor heights (a blank texel when it is flat).
    const liftSrc = new BufferImageSource({ resource: lift?.data ?? new Uint8Array(4), width: lift ? nx * lift.res : 1, height: lift ? ny * lift.res : 1, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'linear', addressMode: 'clamp-to-edge' });
    // How far the rock lies from the floor (hatched beside the walls, faded out beyond).
    const distSrc = new BufferImageSource({ resource: dist, width: (nx + 2 * DIST_PAD) * FIELD_RES, height: (ny + 2 * DIST_PAD) * FIELD_RES, format: 'r8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'linear', addressMode: 'clamp-to-edge' });
    // A site is drawn past its grid, so its rock fades out round it; sewer sections meet edge to edge.
    const grow = this.tile ? 0 : DIST_PAD;
    // Light from the NW of the screen, in grid axes.
    const [lx, ly] = [-Math.SQRT1_2, -Math.SQRT1_2];
    // The site's stone: wall style and palette by its theme (sewers: wet brick).
    const look = underLook(it.function, it.theme, it.look);
    const uniforms = new UniformGroup({
      uTheme: { value: look.style, type: 'f32' },
      uStone: { value: new Float32Array(look.stone), type: 'vec3<f32>' },
      uCoping: { value: new Float32Array(look.coping), type: 'vec3<f32>' },
      uRock: { value: new Float32Array(look.rock), type: 'vec3<f32>' },
      uLook: { value: look.feel, type: 'f32' },
      uTint: { value: new Float32Array(look.tint), type: 'vec3<f32>' },
      uGrow: { value: grow, type: 'f32' },
      uN: { value: new Float32Array([nx, ny]), type: 'vec2<f32>' },
      uPad: { value: pad, type: 'f32' },
      uLight: { value: new Float32Array([lx * it.axis[0] + ly * it.axis[1], lx * it.across[0] + ly * it.across[1]]), type: 'vec2<f32>' },
      uTime: { value: 0, type: 'f32' },
      uRough: { value: roughness(it.function), type: 'f32' },
      uSquare: { value: square ? 1 : 0, type: 'f32' },
      uLiquid: { value: liquidKind, type: 'f32' },
      uGhost: { value: this.ghost ? 1 : 0, type: 'f32' },
      uGridAlpha: { value: lv.natural ? 0.2 : 0.28, type: 'f32' },
      uGrid: { value: undergroundGrid ? 1 : 0, type: 'f32' },
      // Sewer sections: their place among the others (wrapped, to keep the GPU's sums small;
      // a seam once every 256 sections, far wider than any city).
      uOrigin: { value: new Float32Array(this.tile ? [wrap(it.origin[0] / 5), wrap(it.origin[1] / 5)] : [0, 0]), type: 'vec2<f32>' },
      uShapeCount: { value: shapeCount, type: 'f32' },
      uCaverns: { value: caverns ? 1 : 0, type: 'f32' },
      uMat: { value: mat ? 1 : 0, type: 'f32' },
      uHasTerrain: { value: terrain ? 1 : 0, type: 'f32' },
      uHasLift: { value: lift ? 1 : 0, type: 'f32' },
    });
    const shader = new Shader({ glProgram: underProgram, resources: { uField: fieldSrc, uCells: cellSrc, uShapes: shapeSrc, uCave: caveSrc, uTerrain: terrainSrc, uLift: liftSrc, uDist: distSrc, uNoise: noiseSource(), under: uniforms } });
    const mesh = new Mesh({ geometry: quad(), shader });
    mesh.position.set(-grow, -grow);
    mesh.scale.set(nx + 2 * grow, ny + 2 * grow);
    this.plan.addChild(mesh);
    this.under = { uniforms, sources: [fieldSrc, cellSrc, shapeSrc, caveSrc, terrainSrc, liftSrc, distSrc], shader, mesh, level: this.level };
  }

  private draw() {
    const it = this.shown;
    const lv = it.levels[this.level];
    // (The underground shader and its textures stay while the level does: a door click redraws only the vector parts.)
    const keep = this.underground && this.under && this.under.level === this.level ? this.under.mesh : null;
    for (const c of this.plan.removeChildren()) if (c !== keep) c.destroy();
    if (keep) this.plan.addChild(keep);
    this.freeYard();
    this.labels.removeChildren().forEach((c) => c.destroy());
    this.labelSpots = [];
    this.drawMarks();
    this.drawPicked();
    if (this.underground && !keep) this.drawUnderground(lv);
    if (this.ghost) return;
    let g = new Graphics();
    this.plan.addChild(g);
    const { nx, ny } = it;
    // (A flat roof walked on: the map's own under the level, its parapet the outer wall.)
    const roof = !this.underground && lv.rooms.some((r) => r.kind === TERRACE) ? terraceRoof(it, lv, this.cam ? SQUARE_FT * this.cam.ppf : 16) : null;
    this.terrace = roof;
    if (roof) this.plan.addChildAt(roof.mesh, 0);
    // (A coaching inn's yard and its arch lane are the street's own paving, the battlemap ground's cobbles or earth showing through: no floor over them.)
    const colorOf = (r: number) => ((roof && lv.rooms[r].kind === TERRACE) || lv.rooms[r].kind === 'inn yard' || lv.rooms[r].kind === 'dirt yard' ? -1 : lv.rooms[r].kind === 'stands' ? standsColor(it.stone ?? 0) : floorColor(lv.rooms[r].kind, lv.z, lv.natural, lv.rooms[r].raise_ft));
    // A footprint off the grid's rectangle, or shaped rooms: drawn to the walls as they stand.
    const sp = this.underground || roof ? null : shapedPlanOf(it, this.level);
    // A hall open two storeys: the floor below shows through its open height, dimmed (over the
    // floors drawn here, to a round yard's circle).
    if (!this.underground) this.drawBelow(g, sp);
    // (A coaching inn's yard under the floor above, its gallery's edge and the arch's lane: the range's roof would
    // show there, the yard being no floor. The paving's own tone over it, flat, in the gallery's shade.)
    const over = !this.underground && lv.z === 0 ? it.levels.find((u) => u.z === 1) : undefined;
    if (over) {
      const under = (i: number, j: number, kind: string) => {
        if (i < 0 || j < 0 || i >= nx || j >= ny) return false;
        const r = lv.cells[j * nx + i];
        return r >= 0 && lv.rooms[r].kind === kind && over.cells[j * nx + i] >= 0;
      };
      // (A dirt yard: flat earth.)
      let any = false;
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          if (!under(i, j, 'dirt yard')) continue;
          g.rect(i, j, 1, 1);
          any = true;
        }
      }
      if (any) g.fill(0x8f7c5f);
      // The inn yard's cobbles, the open yard's and those under the gallery alike: a shader mesh over its squares, the
      // ground's own cobbles from world coordinates (`yardpave.frag`), so the stones run on unbroken from the street
      // and the roofs' drawn shadow (the roof being off) doesn't part the open yard from the gallery's ring.
      const pos: number[] = [];
      const idx: number[] = [];
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const r = lv.cells[j * nx + i];
          if (r < 0 || lv.rooms[r].kind !== 'inn yard') continue;
          const k = pos.length / 2;
          pos.push(i, j, i + 1, j, i + 1, j + 1, i, j + 1);
          idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
        }
      }
      if (pos.length) {
        const wrap512 = (v: number) => ((v % 512) + 512) % 512;
        const geometry = new Geometry({
          attributes: { aPosition: { buffer: new Float32Array(pos), format: 'float32x2' }, aUV: { buffer: new Float32Array(pos), format: 'float32x2' } },
          indexBuffer: new Uint32Array(idx),
        });
        const uniforms = new UniformGroup({
          uOff: { value: new Float32Array([wrap512(it.origin[0] / SQUARE_FT), wrap512(it.origin[1] / SQUARE_FT)]), type: 'vec2<f32>' },
          uAxis: { value: new Float32Array(it.axis), type: 'vec2<f32>' },
          uAcross: { value: new Float32Array(it.across), type: 'vec2<f32>' },
          uPxPerSq: { value: this.cam ? SQUARE_FT * this.cam.ppf : 16, type: 'f32' },
          uStone: { value: new Float32Array(Array.from(InteriorLayer.paving).slice(0, 3)), type: 'vec3<f32>' },
          // (The ground's own light on flat paving: as bright as the street's stones outside.)
          uShade: { value: 0.6, type: 'f32' },
          uGrid: { value: undergroundGrid ? 1 : 0, type: 'f32' },
        });
        const shader = new Shader({ glProgram: yardProgram, resources: { uNoise: noiseSource(), yard: uniforms } });
        const mesh = new Mesh({ geometry, shader });
        // (Under the vector parts: the grid's lines, walls and rails over the paving.)
        this.plan.addChildAt(mesh, 0);
        this.yard = { uniforms, shader, geometry };
      }
    }
    const parts = sp?.real ? sp.parts : null;
    // A yurt: its rugs on the felt under the grid, its lattice wall, its door.
    const ring = this.underground ? null : yurtRing(it, this.level);
    if (sp) {
      const felt = ROOM_FELT[lv.rooms.find((r) => YURT_ROOMS.has(r.kind))?.kind ?? ''] ?? MADDER;
      drawShapedFloors(g, sp, lv, colorOf, floorPattern, ring ? () => yurtRugs(g, ring, drawnDoorsOf(it, this.level)?.find((_, k) => lv.doors[k].kind === 'front') ?? null, felt) : undefined);
    } else if (!this.underground) {
      // Floors; their texture (planks along x on wood, flagstone joints on stone); the 5-ft grid.
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const r = lv.cells[j * nx + i];
          if (r >= 0 && colorOf(r) >= 0) g.rect(i, j, 1, 1).fill(colorOf(r));
        }
      }
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const r = lv.cells[j * nx + i];
          if (r >= 0 && colorOf(r) >= 0) for (const [a, b] of floorPattern(i, j, colorOf(r))) g.moveTo(a[0], a[1]).lineTo(b[0], b[1]);
        }
      }
      g.stroke({ width: 0.03, color: 0x000000, alpha: 0.25 });
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const r = lv.cells[j * nx + i];
          if (r >= 0 && colorOf(r) >= 0) g.rect(i, j, 1, 1);
        }
      }
      g.stroke({ width: 0.04, color: 0x000000, alpha: 0.35 });
    }
    if (roof) {
      // (The 5-ft grid on the roof itself, held to its outline.)
      const [grid, hold] = [new Graphics(), new Graphics()];
      // (Nor over a dome.)
      for (let k = 0; k < lv.cells.length; k++) {
        const [i, j] = [k % nx, Math.floor(k / nx)];
        if (lv.cells[k] >= 0 && lv.rooms[lv.cells[k]].kind === TERRACE) grid.rect(i, j, 1, 1);
      }
      grid.stroke({ width: 0.04, color: 0x000000, alpha: 0.3 });
      hold.poly(it.roof!.outline.flat()).fill(0xffffff);
      for (const [x, y, r] of roof.domes) hold.circle(x, y, r).cut();
      grid.mask = hold;
      this.plan.addChildAt(hold, 1);
      this.plan.addChildAt(grid, 1);
    }
    if (!this.underground) {
      if (it.stone) tierLines(g, lv, nx, ny, parts);
      // Raised floors (arena stands): an inked edge where they drop to a lower room.
      const shade: [number, number, number, number][] = [];
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const r = lv.cells[j * nx + i];
          if (r < 0 || lv.rooms[r].raise_ft <= 0) continue;
          for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const q = i + di >= 0 && i + di < nx && j + dj >= 0 && j + dj < ny ? lv.cells[(j + dj) * nx + i + di] : -1;
            if (q >= 0 && lv.rooms[q].raise_ft < lv.rooms[r].raise_ft) {
              const [x0, y0, x1, y1] = di === 1 ? [i + 1, j, i + 1, j + 1] : di === -1 ? [i, j, i, j + 1] : dj === 1 ? [i, j + 1, i + 1, j + 1] : [i, j, i + 1, j];
              g.moveTo(x0, y0).lineTo(x1, y1);
              // (The stands' shade on an arena's sand, 10 ft below them.)
              if (lv.rooms[r].kind === 'stands') shade.push([Math.min(x0, x1, x0 + di * 0.4), Math.min(y0, y1, y0 + dj * 0.4), di ? 0.4 : 1, dj ? 0.4 : 1]);
            }
          }
        }
      }
      g.stroke({ width: 0.18, color: INK });
      for (const [x, y, w, h] of shade) g.rect(x, y, w, h).fill({ color: 0x000000, alpha: 0.28 });
      // A roof's slopes inside its parapet walk (after that stroke: one with nothing new would go
      // round the last shapes drawn).
      drawRoofs(g, lv, nx, ny, sp);
    }
    // Stairs: treads across the block, an arrow up or down (tower tops are reached only by
    // the towers' spiral stairs). A block the outer wall as drawn cuts (a building too small for
    // it to stand clear) goes over the wall, so it can be seen and used.
    const [sx, sy, sw, sh] = it.stairs;
    const stairsCut = !!parts && [[sx, sy], [sx + sw, sy], [sx, sy + sh], [sx + sw, sy + sh]].some((c) => insetParts(c as Pt, parts) < WALL_HALF - 1e-3);
    // (A roof terrace with no stair house: its stair comes up through a well in the roof.)
    const hatch = lv.rooms.some((r) => r.kind === TERRACE) && !lv.rooms.some((r) => r.kind === 'landing');
    const drawStairs = (g: Graphics) => {
      if (lv.rooms.some((r) => r.kind === TERRACE)) {
        const along = sw >= sh;
        // (The map's own stair, `treads`, with the way down: in a kerb clear of the parapet, or in its stair house.)
        const [x0, y0, x1, y1] = roof && it.roof && hatch ? stairBox(it.roof.outline.flat(), it.stairs, 0.08, 0.26) : [sx, sy, sx + sw, sy + sh];
        const d = hatch ? 0.12 : 0;
        if (hatch) g.rect(x0, y0, x1 - x0, y1 - y0).fill(0xe2bd92).stroke({ width: 0.05, color: INK });
        const well = [x0 + d, y0 + d, x1 - d, y1 - d];
        const steps = treads(well);
        for (const [a, b, c, e, rgb] of steps) g.rect(a, b, c - a, e - b).fill(rgb);
        for (const [a, b, c, e] of steps.slice(0, -1)) g.moveTo(a, b).lineTo(along ? a : c, along ? e : b);
        g.stroke({ width: 0.035, color: 0x241a12, alpha: 0.75 });
        g.rect(well[0], well[1], well[2] - well[0], well[3] - well[1]).stroke({ width: 0.04, color: INK });
        const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
        const len = (along ? x1 - x0 : y1 - y0) * 0.3;
        const p = (t: number, q: number): [number, number] => (along ? [mx - t, my + q] : [mx + q, my - t]);
        g.moveTo(...p(-len, 0)).lineTo(...p(len, 0)).moveTo(...p(len - 0.2, 0.15)).lineTo(...p(len, 0)).lineTo(...p(len - 0.2, -0.15));
        g.stroke({ width: 0.07, color: 0xf2e6c8 });
        return;
      }
      g.rect(sx, sy, sw, sh).fill(0x7a6a58);
      const along = sw >= sh;
      const steps = Math.max(sw, sh) * 3;
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        if (along) g.moveTo(sx + t * sw, sy).lineTo(sx + t * sw, sy + sh);
        else g.moveTo(sx, sy + t * sh).lineTo(sx + sw, sy + t * sh);
      }
      g.stroke({ width: 0.05, color: INK, alpha: 0.7 });
      g.rect(sx, sy, sw, sh).stroke({ width: 0.08, color: INK });
      const up = this.level + 1 < it.levels.length && it.levels[this.level + 1].has_stairs;
      const down = this.level > 0 && it.levels[this.level - 1].has_stairs;
      const arrow = (dir: 1 | -1) => {
        const cx = sx + sw / 2;
        const cy = sy + sh / 2;
        const len = (along ? sw : sh) * 0.35;
        const [ax, ay] = along ? [dir, 0] : [0, dir];
        const off = up && down ? (dir === 1 ? 0.18 : -0.18) : 0;
        const [ox, oy] = along ? [0, off] : [off, 0];
        g.moveTo(cx - ax * len + ox, cy - ay * len + oy).lineTo(cx + ax * len + ox, cy + ay * len + oy);
        g.moveTo(cx + ax * len + ox, cy + ay * len + oy).lineTo(cx + ax * (len - 0.25) - ay * 0.18 + ox, cy + ay * (len - 0.25) + ax * 0.18 + oy);
        g.moveTo(cx + ax * len + ox, cy + ay * len + oy).lineTo(cx + ax * (len - 0.25) + ay * 0.18 + ox, cy + ay * (len - 0.25) - ax * 0.18 + oy);
      };
      if (up) arrow(1);
      if (down) arrow(-1);
      g.stroke({ width: 0.09, color: 0xf2e6c8 });
    };
    // (Over a tower's winding stair, whose flight hugs the curved wall the block may stand into.)
    if (!this.underground) drawWinders(g, it, this.level);
    if (lv.has_stairs && !stairsCut) drawStairs(g);
    if (!this.underground) drawLampFloor(g, it, this.level);
    // Furniture, as sprites from the item atlas (or drawn here without a renderer).
    // (Underground, the shader paints sewage and lava channels.)
    const atlas = InteriorLayer.renderer ? ItemAtlas.for(InteriorLayer.renderer) : null;
    const items = new Container();
    // Water, chasms and rubble lie on the floor (underground the shader paints them, from
    // `underField`), the rope bridges and stepping stones over them (vector, not atlas: they can be big).
    for (const pass of this.underground ? [SPAN_KINDS] : [TERRAIN_KINDS, SPAN_KINDS]) for (const f of lv.furniture) if (pass.has(f.kind)) this.drawTerrain(g, f);
    if (!this.underground) for (const f of lv.furniture) if (f.kind === 'platform') platformTop(g, f, this.light);
    // (A platform under what stands on it.)
    for (const f of [...lv.furniture].sort((a, b) => +PLATFORMS.has(b.kind) - +PLATFORMS.has(a.kind))) {
      if (!this.drawnAsItem(f) || roof?.own(f)) continue;
      if (f.sprite && atlas) {
        const s = this.pictureOf(f);
        if (s) items.addChild(s);
        else this.drawItem(g, f);
        continue;
      }
      if (!atlas) {
        this.drawItem(g, f);
        continue;
      }
      const frame = atlas.get(this.itemKey(f), (ig) => this.drawItem(ig, f), [f.x, f.y]);
      if (!frame) continue;
      // (On a roof, in off the parapet as on the map.)
      const [x, y] = roof && lv.rooms[lv.cells[f.y * nx + f.x]]?.kind === TERRACE ? onRoof(it.roof!.outline.flat(), f) : [f.x, f.y];
      items.addChild(this.itemSprite(x === f.x && y === f.y ? f : { ...f, x, y }, frame));
    }
    if (atlas) {
      atlas.flush();
      this.plan.addChild(items);
      // (Inside an outer wall drawn off the squares, nothing shows beyond it.)
      if (parts) {
        const mask = new Graphics();
        for (const p of parts) mask.poly(p.flatMap((q) => q)).fill(0xffffff);
        this.plan.addChild(mask);
        items.mask = mask;
      }
      // Walls and doors go over the furniture.
      g = new Graphics();
      this.plan.addChild(g);
    } else {
      items.destroy();
    }
    // Walls: exterior thick, interior thinner; windows as light slots; doors as leaves. On an
    // open roof the outer wall is a parapet with merlons. Drawn to a shaped plan, doors and windows
    // stand on the walls as drawn (through a thick wall, with the floor to them).
    const drawn = drawnDoorsOf(it, this.level);
    const tone = (this.wallColor = it.stone && lv.z >= 0 ? arenaWallRgb(it.stone) : wallTone(it.function));
    const panes = sp && lv.z >= 0 ? drawnWindows(sp, lv) : [];
    let parapet: { a: Pt; b: Pt; out: Pt }[] | null = null;
    if (this.underground) {
      // The shader draws walls against the rock; between rooms of a built level, masonry (where
      // shaped rooms meet, only along their shapes).
      // (A sewer's pockets: their walls as plain against the flagstones as the tunnels' against the rock.)
      const masonry = undergroundWalls(lv, nx, ny);
      const pocket = it.function === 'sewer';
      for (const [a, b] of masonry) g.moveTo(a[0], a[1]).lineTo(b[0], b[1]);
      g.stroke({ width: pocket ? 0.42 : 0.3, color: pocket ? 0x55504a : 0x6f6a61, cap: 'square' });
      for (const [a, b] of masonry) g.moveTo(a[0], a[1]).lineTo(b[0], b[1]);
      g.stroke({ width: pocket ? 0.12 : 0.08, color: INK, alpha: pocket ? 0.9 : 0.6, cap: 'square' });
      // Built sites: the outer walls inked straight, square at the corners (but round shaped rooms
      // and caverns, which the shader draws).
      if (SQUARE_SITES.has(it.function)) {
        if (lv.rooms.some((r) => r.shape)) {
          const { index } = shapeIndex(lv, nx, ny);
          const box = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && lv.cells[j * nx + i] >= 0 && fromSquares(index[j * nx + i]);
          const rock = (i: number, j: number) => i < 0 || j < 0 || i >= nx || j >= ny || lv.cells[j * nx + i] < 0;
          for (let j = 0; j <= ny; j++) {
            for (let i = 0; i <= nx; i++) {
              if (i < nx && ((box(i, j - 1) && rock(i, j)) || (rock(i, j - 1) && box(i, j)))) g.moveTo(i, j).lineTo(i + 1, j);
              if (j < ny && ((box(i - 1, j) && rock(i, j)) || (rock(i - 1, j) && box(i, j)))) g.moveTo(i, j).lineTo(i, j + 1);
            }
          }
        } else {
          for (const w of lv.walls) if (w.exterior) g.moveTo(w.a[0], w.a[1]).lineTo(w.b[0], w.b[1]);
        }
        g.stroke({ width: 0.08, color: INK, alpha: 0.85, cap: 'square', join: 'miter' });
      }
    } else if (sp && drawn) {
      // The solid wall over the furniture; the walls; then the floor through thick walls to doors
      // and windows, over them. Each a band in its tone in an ink outline: all the ink first, the
      // tone over it, so walls and mass that meet merge into one outlined band.
      const mass = massPieces(sp);
      // (The players' view: no gap for a secret door they haven't found.)
      const hidden = (k: number) => this.style.player && lv.doors[k].kind === 'secret' && !!this.style.doors && !this.style.doors(locKey(it.id, this.level), k).found && !this.style.doors(locKey(it.id, this.level), k).open;
      const gapped = drawn.map((d, k) => (hidden(k) ? { ...d, inner: undefined, outer: undefined, threshold: undefined } : d));
      // (A yurt's lattice and its ink on a circle: `khana`.)
      const walls = shapedWalls(sp, lv, gapped, panes);
      const [wi, we] = [lv.roof && !sp.disc ? 0.45 : 0.28, ring ? 0 : 0.45];
      drawMass(g, mass, 'ink', INK);
      walls.paint(g, wi, we, INK);
      drawMass(g, mass, 'tone', tone);
      walls.paint(g, wi - WALL_OUT * 2, we - WALL_OUT * 2, tone, WALL_OUT);
      const kept = walls.kept;
      if (ring) khana(g, ring, gapped.filter((d) => d.out && d.outer));
      // (A parapet where the outer wall stands round an open top: a roof's walk, battlements, a
      // wing's or forebuilding's platform; not round a storey, a tower's room under its cone.)
      const open = (p: { a: Pt; b: Pt; out: Pt }) => {
        const [x, y] = [(p.a[0] + p.b[0]) / 2 - p.out[0] * (WALL_HALF + 0.4), (p.a[1] + p.b[1]) / 2 - p.out[1] * (WALL_HALF + 0.4)];
        const [i, j] = [Math.floor(x), Math.floor(y)];
        const r = i >= 0 && j >= 0 && i < nx && j < ny ? lv.cells[j * nx + i] : -1;
        return r >= 0 && OPEN_TOP.has(lv.rooms[r].kind);
      };
      parapet = sp.real ? kept.filter(open) : null;
      // (On the squares, but a round wall tower's: its ring and its walks' parapets are drawn already.)
      if (!sp.real && !sp.disc) inkedWalls(g, lv.walls.filter((w) => w.exterior), () => 0.45, tone);
      for (const d of gapped) if (d.threshold && d.room !== undefined) drawOpening(g, d.threshold, colorOf(d.room), INK, sp.disc?.c);
      for (const w of panes) if (w.splay) drawOpening(g, w.splay, colorOf(w.room), INK);
    } else if (roof) {
      inkedWalls(g, terraceWalls(lv, nx), () => 0.26, PLASTER);
    } else {
      inkedWalls(g, lv.walls.filter((w) => !w.rail && !w.arcade), (w) => (w.exterior || lv.roof ? 0.45 : 0.28), tone);
    }
    // Railings where a gallery or passage looks down into a hall open two storeys.
    if (!this.underground) drawRails(g, lv, nx, ny, sp);
    if (!this.underground) drawArcade(g, lv, nx, ny, !!sp?.real);
    if (!this.underground) drawGatePassage(g, lv, nx, ny);
    if (lv.has_stairs && stairsCut) drawStairs(g);
    if (parapet?.length) {
      // Merlons along the parapet, a square apart.
      let run = 0.75;
      for (const p of parapet) {
        const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
        const [ux, uy] = [(p.b[0] - p.a[0]) / len, (p.b[1] - p.a[1]) / len];
        for (; run < len; run += 1) {
          const [cx, cy] = [p.a[0] + ux * run, p.a[1] + uy * run];
          // (Square to the wall, across a corner at one; where that would reach past the wall's
          // outer face (a sharp corner), moved in a little, else square to its side and moved in, else none.)
          const corners = (c: Pt, [tx, ty]: Pt) => [-1, 1].flatMap((s) => [-1, 1].map((u): Pt => [c[0] + tx * 0.22 * s - ty * 0.22 * u, c[1] + ty * 0.22 * s + tx * 0.22 * u]));
          const fits = (c: Pt, t: Pt) => corners(c, t).every((q) => insetParts(q, sp!.parts) >= -WALL_HALF - 1e-3);
          const placed = [wallTangent([cx, cy], sp!.parts), [ux, uy] as Pt].map((t) => ({ t, at: within([cx, cy], t, 0.22, 0.22, sp!.parts) })).find((m) => Math.hypot(m.at[0] - cx, m.at[1] - cy) <= 0.2 && fits(m.at, m.t));
          if (!placed) continue;
          const [mx, my] = placed.at;
          const [tx, ty] = placed.t;
          g.poly([mx - tx * 0.22 - ty * 0.22, my - ty * 0.22 + tx * 0.22, mx + tx * 0.22 - ty * 0.22, my + ty * 0.22 + tx * 0.22, mx + tx * 0.22 + ty * 0.22, my + ty * 0.22 - tx * 0.22, mx - tx * 0.22 + ty * 0.22, my - ty * 0.22 - tx * 0.22]);
        }
        run -= len;
      }
      g.fill(MERLON).stroke({ width: 0.025, color: INK, join: 'miter' });
    } else if (lv.roof && sp?.disc) {
      // (A round wall tower's: evenly round its ring, their outer faces on its face.)
      const { c, r } = sp.disc;
      const [r0, r1] = [r - 0.47, r - 0.03];
      const n = Math.round(Math.PI * 2 * r);
      for (let k = 0; k < n; k++) {
        const a = ((k + 0.5) / n) * Math.PI * 2;
        const [ux, uy] = [Math.cos(a), Math.sin(a)];
        g.poly([[r0, -0.22], [r1, -0.22], [r1, 0.22], [r0, 0.22]].flatMap(([u, v]) => [c[0] + ux * u - uy * v, c[1] + uy * u + ux * v]));
      }
      g.fill(MERLON).stroke({ width: 0.025, color: INK, join: 'miter' });
    } else if (lv.roof && !lv.rooms.some((r) => r.kind === TERRACE) && !isLampTop(lv)) {
      for (const w of lv.walls) {
        if (!w.exterior) continue;
        const len = Math.abs(w.b[0] - w.a[0]) + Math.abs(w.b[1] - w.a[1]);
        const dx = Math.sign(w.b[0] - w.a[0]);
        const dy = Math.sign(w.b[1] - w.a[1]);
        for (let t = 0.25; t < len; t += 1) {
          const px = w.a[0] + dx * t;
          const py = w.a[1] + dy * t;
          g.rect(px - 0.22 + dx * 0.12, py - 0.22 + dy * 0.12, 0.44, 0.44);
        }
      }
      g.fill(MERLON).stroke({ width: 0.025, color: INK, join: 'miter' });
    }
    // A lighthouse's top: the lantern's glazing, the gallery's railing (`interior/lamp`).
    if (!this.underground) drawLampGlass(g, it, this.level, drawn);
    // Burial niches cut into the rock: the wall is open across their mouths.
    if (this.underground) {
      for (const f of lv.furniture) {
        if (f.kind !== 'niche' || f.sprite || this.wallAnchor(f) || !this.rockBehind(f)) continue;
        sprites().nicheMouth(g, f, this.light, this.propWall(f));
      }
    }
    // Windows: glass seated in the wall band in an ink frame, a mullion across its middle (filled
    // quads: fine strokes on the scaled plan render unreliably); drawn to a shaped plan, on the
    // outer wall as drawn.
    if (lv.z >= 0) {
      const at: [Pt, Pt][] = sp
        ? panes.map((w) => [w.at, w.tangent])
        : lv.windows.map(([x0, y0, x1, y1]): [Pt, Pt] => [[(x0 + x1) / 2, (y0 + y1) / 2], x0 === x1 ? [0, 1] : [1, 0]]);
      if (sp?.disc) drawSlits(g, panes, sp.disc, MERLON, SLIT);
      else windowPanes(g, at);
    }
    const doorState = this.style.doors;
    const loc = locKey(it.id, this.level);
    // (Doors as drawn: on a shaped room's wall, or the outer wall as drawn.)
    const shown = lv.doors.map((d, k) => (drawn ? { ...d, a: drawn[k].a, b: drawn[k].b } : d));
    shown.forEach((d, k) => {
      // (A carriage arch an opening, no leaves.)
      if (doorState && d.kind !== 'arch') this.drawPlayDoor(g, d, doorState(loc, k), !!drawn?.[k].moved, this.underground ? drawn?.[k].threshold : undefined);
    });
    for (const [k, d] of (doorState ? [] : shown).entries()) {
      if (d.kind === 'arch') continue;
      // (Out of play a portcullis is drawn down.)
      if (d.kind === 'portcullis') {
        this.drawPortcullis(g, d, false);
        continue;
      }
      if (d.kind === 'secret') {
        // For the DM: a dashed purple line where the wall hides a door.
        const [ax, ay] = d.a;
        const [bx, by] = d.b;
        for (let t = 0; t < 1; t += 0.34) g.moveTo(ax + (bx - ax) * t, ay + (by - ay) * t).lineTo(ax + (bx - ax) * (t + 0.18), ay + (by - ay) * (t + 0.18));
        g.stroke({ width: 0.14, color: 0x9333ea, alpha: 0.85 });
        continue;
      }
      if (d.kind === 'front' && ring) {
        yurtDoor(g, d, false, ring);
        continue;
      }
      const wood = d.kind === 'front' ? 0x5a3a1a : 0x7a5530;
      if (drawn?.[k].moved) {
        // Off the square edge (on a shaped room's wall, or the outer wall as drawn): a leaf a
        // quarter open from its hinge, swung into the room.
        const len = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
        const [ux, uy] = [(d.b[0] - d.a[0]) / len, (d.b[1] - d.a[1]) / len];
        // (In a sewer tunnel's wall: into the passage, clear of the tunnel.)
        const [vx, vy] = this.underground ? [uy, -ux] : [-uy, ux];
        const th = Math.atan2(vy, vx);
        this.doorLine(g, d).stroke({ width: 0.12, color: wood });
        g.moveTo(d.a[0], d.a[1]).lineTo(d.a[0] + (vx * 0.9 + ux * 0.1) * len, d.a[1] + (vy * 0.9 + uy * 0.1) * len).stroke({ width: 0.1, color: wood });
        g.arc(d.a[0], d.a[1], 0.9 * len, th - 0.2, th).stroke({ width: 0.03, color: INK, alpha: 0.5 });
        continue;
      }
      const [ax, ay] = d.a;
      const [bx, by] = d.b;
      // (A stair house's on a roof: shut, clear of its narrow stairs.)
      if (roof) {
        const [ux, uy] = [(bx - ax) * 0.16, (by - ay) * 0.16];
        g.moveTo(ax + ux, ay + uy).lineTo(bx - ux, by - uy).stroke({ width: 0.2, color: INK }).moveTo(ax + ux * 1.2, ay + uy * 1.2).lineTo(bx - ux * 1.2, by - uy * 1.2).stroke({ width: 0.12, color: wood });
        continue;
      }
      // A door leaf hinged at `a`, swung a quarter open into the square on one side.
      const vert = ax === bx;
      const lx = vert ? ax + 0.9 : ax + 0.1;
      const ly = vert ? ay + 0.1 : ay + 0.9;
      g.moveTo(ax, ay).lineTo(bx, by).stroke({ width: 0.12, color: wood });
      g.moveTo(ax, ay).lineTo(lx, ly).stroke({ width: 0.1, color: wood });
      g.arc(ax, ay, 0.9, vert ? 0 : Math.PI / 2 - 0.2, vert ? 0.2 : Math.PI / 2).stroke({ width: 0.03, color: INK, alpha: 0.5 });
    }
    // A lock on a door, for the DM only (open once unlocked; none on an open door).
    if (!this.style.player) {
      shown.forEach((d, k) => {
        if (!d.lock) return;
        const st = doorState ? doorState(loc, k) : null;
        if (st?.open) return;
        padlock(g, (d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2, lockColor(d.lock), !!st?.unlocked);
      });
    }
    // Room labels in screen space (in the players' view, only if the GM shows them).
    const names = !this.style.player || !this.style.roomNames || this.style.roomNames();
    // (One style for all of them: Pixi keeps a text's texture per style object, so a name on several levels is drawn once.)
    const style = (InteriorLayer.roomStyle ??= new TextStyle({ fontFamily: ['Palatino Linotype', 'Georgia', 'serif'], fontSize: 13, fontStyle: 'italic', fill: '#fbf4e2', align: 'center', lineHeight: 14, stroke: { color: '#2a1f14', width: 4, join: 'round' } }));
    lv.rooms.forEach((r, ri) => {
      if (!names) return;
      // Ring-shaped rooms (arena stands) have their centre in another room: no label. (Underground, a
      // bent chamber's or a loop's stands at its square nearest its middle.)
      const ci = Math.floor(r.center[0]);
      const cj = Math.floor(r.center[1]);
      if (r.squares < 4 || (!this.underground && lv.cells[cj * nx + ci] !== ri) || r.kind === 'floor' || r.kind === OPEN_BELOW || r.kind === ROOF_SLOPE) return;
      // The small crossings of galleries (3x3 junctions) need no name each.
      if (r.kind === 'junction' && r.squares <= 9) return;
      // (A lighthouse's lamp room is its lamp: the level's name says it, the lamp left unlabelled.)
      if (r.kind === LAMP_ROOM) return;
      // A network of sewers: the tunnels need no name in every section.
      if (this.tile && (r.kind === 'sewer tunnel' || r.kind === 'service passage')) return;
      const text = new Text({ text: this.roomName(this.level, ri), style, anchor: 0.5, resolution: 2 });
      this.labels.addChild(text);
      // (A round felt room's name below its hearth, halfway to the wall: R5 towns, 114.)
      const below = YURT_ROOMS.has(r.kind) ? 0.5 * Math.sqrt(r.squares / Math.PI) + 0.5 : 0;
      const [x, y] = below ? [r.center[0], r.center[1] + below] : this.clearSpot(lv, ri, lv.cells[cj * nx + ci] === ri ? r.center : this.nearestIn(lv, ri, r.center));
      this.labelSpots.push({ text, x, y, min: Math.sqrt(r.squares), ri });
    });
    this.wayLabels(lv);
  }

  private static roomStyle: TextStyle | null = null;

  /** The middle of a room's square nearest a point. */
  private nearestIn(lv: InteriorLevel, ri: number, [cx, cy]: [number, number]): [number, number] {
    const { nx, ny } = this.shown;
    const [ci, cj] = [Math.floor(cx), Math.floor(cy)];
    let best: [number, number] = [cx, cy];
    let least = Infinity;
    // (Ring by ring outwards, until no square further out can be nearer.)
    for (let r = 0; r <= Math.max(nx, ny) && r - 1 < least; r++) {
      for (let j = Math.max(0, cj - r); j <= Math.min(ny - 1, cj + r); j++) {
        const step = Math.abs(j - cj) === r ? 1 : 2 * r;
        for (let i = ci - r; i <= ci + r; i += step || 1) {
          if (i < 0 || i >= nx || lv.cells[j * nx + i] !== ri) continue;
          const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cy);
          if (d < least) [least, best] = [d, [i + 0.5, j + 0.5]];
        }
      }
    }
    return best;
  }

  /** Where a room's name lies: near its middle, on as little furniture as can be (a square each way
   * of the name in the room too). */
  private clearSpot(lv: InteriorLevel, ri: number, [cx, cy]: [number, number]): [number, number] {
    const { nx, ny, stairs } = this.shown;
    const inRoom = (x: number, y: number) => x >= 0 && y >= 0 && x < nx && y < ny && lv.cells[Math.floor(y) * nx + Math.floor(x)] === ri;
    const onStairs = (x: number, y: number) => lv.has_stairs && x > stairs[0] - 0.3 && x < stairs[0] + stairs[2] + 0.3 && y > stairs[1] - 0.3 && y < stairs[1] + stairs[3] + 0.3;
    // (Only what stands within reach of the spots tried: a dungeon level has hundreds of pieces.)
    const by = lv.furniture.filter((f) => f.x < cx + 3.3 && f.x + f.w > cx - 3.3 && f.y < cy + 3.3 && f.y + f.h > cy - 3.3);
    const busy = (x: number, y: number) => onStairs(x, y) || by.some((f) => x > f.x - 0.2 && x < f.x + f.w + 0.2 && y > f.y - 0.2 && y < f.y + f.h + 0.2);
    // (Along the text as it reads on the screen: the plan may stand a quarter turn round.)
    const [ax, ay] = Math.abs(this.shown.axis[0]) >= Math.abs(this.shown.axis[1]) ? [1, 0] : [0, 1];
    let best: [number, number] = [cx, cy];
    let least = Infinity;
    for (let j = -4; j <= 4; j++) {
      for (let i = -4; i <= 4; i++) {
        const [x, y] = [cx + i / 2, cy + j / 2];
        let cost = Math.hypot(i, j) * 0.4;
        if (cost >= least) continue;
        // (Off the walls beside it: against one it reads as the wall's.)
        for (const t of [-0.8, 0.8]) if (!inRoom(x + ay * t, y + ax * t)) cost += 2;
        for (const t of [-1, 0, 1]) {
          const [px, py] = [x + ax * t, y + ay * t];
          if (!inRoom(px, py)) cost += t ? 2 : 100;
          else if (busy(px, py)) cost += 1;
        }
        if (cost < least) [least, best] = [cost, [x, y]];
      }
    }
    return best;
  }

  /** Under a hall's height left open on this level (`OPEN_BELOW`), the nearest level below with a
   * floor there: its floors and furniture, dimmed, over this level's floors (`floors`), cut to the
   * open height (a round one's circle). */
  private drawBelow(floors: Graphics, sp: ShapedPlan | null) {
    const it = this.shown;
    const lv = it.levels[this.level];
    const { nx, ny } = it;
    const open = (l: InteriorLevel, k: number) => l.cells[k] >= 0 && l.rooms[l.cells[k]].kind === OPEN_BELOW;
    const from = new Int16Array(nx * ny).fill(-1);
    let any = false;
    for (let k = 0; k < nx * ny; k++) {
      if (!open(lv, k)) continue;
      for (let li = this.level - 1; li >= 0; li--) {
        const c = it.levels[li].cells[k];
        if (c < 0) break;
        if (!open(it.levels[li], k)) {
          from[k] = li;
          any = true;
          break;
        }
      }
    }
    if (!any) return;
    const box = new Container();
    this.plan.addChildAt(box, this.plan.getChildIndex(floors) + 1);
    const g = new Graphics();
    box.addChild(g);
    // (Its outline: a round one's circle, else its squares.)
    const voids = roundVoids(lv, sp);
    const outline = (m: Graphics) => {
      for (const p of voids.values()) m.poly(p.flatMap((q) => q));
      for (let k = 0; k < nx * ny; k++) if (from[k] >= 0 && !voids.has(lv.cells[k])) m.rect(k % nx, Math.floor(k / nx), 1, 1);
    };
    const mask = new Graphics();
    // Each square's floor below: its own, and round a round one (its circle reaches past its
    // squares by up to half a square) the floor below the square of it beside them.
    const floorAt = (k: number): number | null => {
      const li = from[k];
      if (li < 0) return null;
      const below = it.levels[li];
      const r = below.cells[k];
      const c = floorColor(below.rooms[r].kind, below.z, below.natural, below.rooms[r].raise_ft);
      return c < 0 ? 0x9d978c : c;
    };
    const ground = new Map<number, number>();
    for (let k = 0; k < nx * ny; k++) {
      const own = floorAt(k);
      if (own !== null) {
        ground.set(k, own);
        continue;
      }
      if (!voids.size) continue;
      const [i, j] = [k % nx, Math.floor(k / nx)];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const q = (j + dj) * nx + i + di;
        const c = i + di >= 0 && j + dj >= 0 && i + di < nx && j + dj < ny && voids.has(lv.cells[q]) ? floorAt(q) : null;
        if (c !== null) {
          ground.set(k, c);
          break;
        }
      }
    }
    for (const [k, c] of ground) g.rect(k % nx, Math.floor(k / nx), 1, 1).fill(c);
    outline(mask);
    mask.fill(0xffffff);
    for (const [k, c] of ground) for (const [a, b] of floorPattern(k % nx, Math.floor(k / nx), c)) g.moveTo(a[0], a[1]).lineTo(b[0], b[1]);
    g.stroke({ width: 0.03, color: 0x000000, alpha: 0.25 });
    // (Its furniture, each piece as it is drawn on its own level.)
    const atlas = InteriorLayer.renderer ? ItemAtlas.for(InteriorLayer.renderer) : null;
    const items = new Container();
    const levels = new Set<number>();
    for (let k = 0; k < nx * ny; k++) if (from[k] >= 0) levels.add(from[k]);
    const keep = this.level;
    for (const li of levels) {
      this.level = li;
      for (const f of it.levels[li].furniture) {
        let over = false;
        for (let j = f.y; j < f.y + f.h && !over; j++) for (let i = f.x; i < f.x + f.w && !over; i++) over = i < nx && j < ny && from[j * nx + i] === li;
        if (!over || (this.style.player && (this.hiddenHazard(f, li) || f.kind === 'key'))) continue;
        if (!atlas || f.sprite) {
          this.drawItem(g, f);
          continue;
        }
        const frame = atlas.get(this.itemKey(f), (ig) => this.drawItem(ig, f), [f.x, f.y]);
        if (!frame) continue;
        items.addChild(this.itemSprite(f, frame));
      }
    }
    this.level = keep;
    atlas?.flush();
    box.addChild(items);
    box.addChild(mask);
    box.mask = mask;
    // Dimmed: it lies a storey down.
    const dim = new Graphics();
    outline(dim);
    dim.fill({ color: 0x1a1612, alpha: 0.42 });
    box.addChild(dim);
  }

  /** A shut door's line traced on a shaped room's wall or the outer wall as drawn: along the ring in a round
   * wall tower. */
  private doorLine(g: Graphics, d: { a: Pt; b: Pt }): Graphics {
    const disc = this.underground ? null : shapedPlanOf(this.shown, this.level)?.disc;
    const [from, ...rest] = disc ? arcBetween(disc.c, d.a, d.b) : [d.a, d.b];
    g.moveTo(from[0], from[1]);
    for (const p of rest) g.lineTo(p[0], p[1]);
    return g;
  }

  /** A door in play: shut (a slab across the gap) or open (the leaf swung back); a secret door
   * the players have not found is wall to them and a dashed line to the DM. */
  private drawPlayDoor(g: Graphics, d: InteriorLevel['doors'][number], st: DoorState, moved = false, through?: Pt[]) {
    if (d.kind === 'portcullis') return this.drawPortcullis(g, d, !!st.open);
    const ring = d.kind === 'front' ? yurtRing(this.shown, this.level) : null;
    if (ring) return yurtDoor(g, d, !!st.open, ring);
    const [ax, ay] = d.a;
    const [bx, by] = d.b;
    const secret = d.kind === 'secret';
    if (secret && !st.found && !st.open) {
      if (this.style.player) {
        // (On a shaped room's wall the wall is drawn whole there already.)
        if (moved) return;
        if (this.underground) {
          g.moveTo(ax, ay).lineTo(bx, by).stroke({ width: 0.3, color: 0x6f6a61, cap: 'square' });
          g.moveTo(ax, ay).lineTo(bx, by).stroke({ width: 0.08, color: INK, alpha: 0.6, cap: 'square' });
        } else {
          inkedWalls(g, [d], () => 0.28, this.wallColor);
        }
        return;
      }
      for (let t = 0; t < 1; t += 0.34) g.moveTo(ax + (bx - ax) * t, ay + (by - ay) * t).lineTo(ax + (bx - ax) * (t + 0.18), ay + (by - ay) * (t + 0.18));
      g.stroke({ width: 0.14, color: 0x9333ea, alpha: 0.85 });
      return;
    }
    const wood = secret ? 0x6b4f7a : d.kind === 'front' ? 0x5a3a1a : 0x7a5530;
    // (Once found, a hidden way through a tunnel's wall: the floor through it.)
    if (secret && through) drawOpening(g, through, 0x7d776a, INK);
    if (!st.open) {
      const line = moved ? () => this.doorLine(g, d) : () => g.moveTo(ax, ay).lineTo(bx, by);
      line().stroke({ width: 0.26, color: INK, cap: 'butt' });
      line().stroke({ width: 0.16, color: wood, cap: 'butt' });
      return;
    }
    // Open: the leaf square to the wall from its hinge, and its swing.
    const closed = Math.atan2(by - ay, bx - ax);
    // (To the side the plan's own leaf stands on: into the room, `drawDoors`' rule.)
    const back = moved ? this.underground : ax === bx;
    const open = closed + (back ? -Math.PI : Math.PI) / 2;
    const len = Math.hypot(bx - ax, by - ay) * 0.95;
    g.moveTo(ax, ay).lineTo(ax + Math.cos(open) * len, ay + Math.sin(open) * len).stroke({ width: 0.12, color: wood });
    g.arc(ax, ay, len, Math.min(open, closed), Math.max(open, closed)).stroke({ width: 0.03, color: INK, alpha: 0.5 });
  }

  /** A portcullis in a doorway: dark grooves in both jambs, and down (shut) an iron grate across the gap, its
   * uprights spiked at the foot, seen from high up; raised, only the grooves and the dark slot it drops from. */
  private drawPortcullis(g: Graphics, d: InteriorLevel['doors'][number], raised: boolean) {
    const [ax, ay] = d.a;
    const len = Math.hypot(d.b[0] - ax, d.b[1] - ay);
    if (len < 1e-6) return;
    const [ux, uy] = [(d.b[0] - ax) / len, (d.b[1] - ay) / len];
    // (Across the doorway: the spikes and the grate's shadow fall away from the light.)
    const flip = -uy * this.light[0] + ux * this.light[1] > 0 ? -1 : 1;
    const [vx, vy] = [-uy * flip, ux * flip];
    const P = (t: number, v: number): [number, number] => [ax + ux * t + vx * v, ay + uy * t + vy * v];
    const quadAt = (t0: number, t1: number, v0: number, v1: number) => [...P(t0, v0), ...P(t1, v0), ...P(t1, v1), ...P(t0, v1)];
    const n = Math.max(4, Math.round(len * 5));
    const ts = Array.from({ length: n }, (_, k) => 0.06 + ((len - 0.12) * (k + 0.5)) / n);
    if (raised) {
      // Raised: stone jambs either side, a thin inked groove in the wall line it was pulled up into, and the grate's
      // lowest bar tips showing in it. The doorway floor between the jambs stays plainly open.
      const slot = quadAt(0.1, len - 0.1, -0.045, 0.045);
      g.poly(slot).fill(0x0c0907).stroke({ width: 0.03, color: INK, join: 'miter' });
      const bars = Math.max(3, Math.min(4, Math.round(len * 3.2)));
      const tips = Array.from({ length: bars }, (_, k) => 0.2 + ((len - 0.4) * (k + 0.5)) / bars);
      for (const t of tips) g.moveTo(...P(t, -0.035)).lineTo(...P(t, 0.035));
      g.stroke({ width: 0.05, color: IRON[1], cap: 'butt' });
      for (const [t0, t1] of [[-0.07, 0.07], [len - 0.07, len + 0.07]]) {
        g.poly(quadAt(t0, t1, -0.17, 0.17)).fill(0xa49c8a).stroke({ width: 0.045, color: INK, join: 'miter' });
        g.poly(quadAt(t0 + 0.035, t1 - 0.035, -0.12, 0.12)).fill(0xc2baa8);
      }
      return;
    }
    // The grooves in the jambs.
    g.poly(quadAt(-0.06, 0.08, -0.16, 0.16)).fill({ color: INK, alpha: 0.9 });
    g.poly(quadAt(len - 0.08, len + 0.06, -0.16, 0.16)).fill({ color: INK, alpha: 0.9 });
    // The dark of its slot and its shadow, then the grate: uprights across two rails, ink under iron (as
    // `roofMesh.arenaRing` has an arena's from above).
    g.poly(quadAt(0, len, -0.18, 0.3)).fill({ color: 0x1c1713, alpha: 0.55 });
    const bars = (w: number, c: number) => {
      for (const t of ts) g.moveTo(...P(t, -0.21)).lineTo(...P(t, 0.18));
      g.stroke({ width: w, color: c, cap: 'butt' });
    };
    const rails = (w: number, c: number) => {
      for (const v of [-0.12, 0.08]) g.moveTo(...P(0.0, v)).lineTo(...P(len, v));
      g.stroke({ width: w, color: c, cap: 'butt' });
    };
    bars(0.1, INK);
    rails(0.1, INK);
    bars(0.055, IRON[1]);
    rails(0.058, IRON[0]);
    for (const v of [-0.12, 0.08]) g.moveTo(...P(0.03, v - 0.014)).lineTo(...P(len - 0.03, v - 0.014));
    g.stroke({ width: 0.016, color: IRON[2], alpha: 0.9 });
    for (const t of ts) g.moveTo(...P(t - 0.014, -0.19)).lineTo(...P(t - 0.014, 0.16));
    g.stroke({ width: 0.012, color: IRON[2], alpha: 0.7 });
    // The spikes at the uprights' feet.
    for (const t of ts) g.poly([...P(t - 0.05, 0.17), ...P(t + 0.05, 0.17), ...P(t, 0.32)]);
    g.fill(IRON[1]).stroke({ width: 0.018, color: INK, join: 'miter' });
    for (const t of ts) g.circle(...P(t, -0.12), 0.022);
    g.fill(IRON[2]);
  }

  /** The side (0 north 1 east 2 south 3 west) an item would stand against where it is, if nothing
   * were set in its design: what it is drawn with on auto facing. Null for items with no back. */
  autoBack(f: InteriorItem): number | null {
    const g = { ...f, back: undefined };
    const shared = this.sharedKind(f.kind);
    if (shared) return ORIENTED.has(shared) ? sideOf(this.backSide({ ...g, kind: shared })) : null;
    if (onWall(f)) return sideOf(this.propWall(g));
    if (BACKED.has(f.kind)) return sideOf(this.backWall(g));
    return null;
  }

  /** What is in the hand, drawn where it would land on this level (grid): `bad` reddened where it
   * can't go, `doorway` amber where it fits but blocks a way. Null takes it away. */
  setGhost(f: InteriorItem | null, state: 'ok' | 'doorway' | 'bad' = 'ok') {
    const key = f ? `${this.itemKey(f)}|${f.x},${f.y}|${f.sprite ?? 0}|${f.back ?? ''}|${state}` : '';
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    this.ghostLayer.removeChildren().forEach((c) => c.destroy());
    if (!f) return;
    const atlas = InteriorLayer.renderer ? ItemAtlas.for(InteriorLayer.renderer) : null;
    let node: Container | null = f.sprite && atlas ? this.pictureOf(f) : null;
    // A picture still loading: a plain square for now, drawn again on the next call.
    if (f.sprite && atlas && !node) this.ghostKey = '';
    if (!node && atlas) {
      const frame = atlas.get(this.itemKey(f), (ig) => this.drawItem(ig, f), [f.x, f.y]);
      atlas.flush();
      if (frame) node = this.itemSprite(f, frame);
    }
    if (!node) {
      const g = new Graphics();
      this.drawItem(g, f);
      node = g;
    }
    node.tint = state === 'bad' ? 0xff7a6a : state === 'doorway' ? 0xffc46a : 0xffffff;
    node.alpha = state === 'ok' ? 0.85 : 0.75;
    this.ghostLayer.addChild(node);
  }

  /** Pictures of building furniture or underground props for a picker, as tiles for `thumbSheet`
   * (keyed by `key`, else the kind): each at its size, its back to the south, lit from the NW. */
  static thumbs(underground: boolean, items: { kind: string; w: number; h: number; key?: string }[]): ThumbTile[] {
    // A stand-in level of one square: with every back set, nothing reads it.
    const level = { z: -1, name: '', elevation_ft: 0, cells: [0], rooms: [{ kind: ' ', squares: 1, raise_ft: 0, center: [0.5, 0.5] as [number, number] }], walls: [], doors: [], windows: [], furniture: [], roof: false, has_stairs: false, natural: false };
    const it: Interior = { id: underground ? 'u:thumbs' : 'b:thumbs', settlement: 0, building: 0, name: null, function: underground ? 'dungeon' : 'house', origin: [0, 0], axis: [1, 0], across: [0, 1], nx: 1, ny: 1, levels: [level], entry_level: 0, stairs: [0, 0, 0, 0] };
    const layer = new InteriorLayer(it, 0, false, true);
    const atlas = InteriorLayer.renderer ? ItemAtlas.for(InteriorLayer.renderer) : null;
    const tiles: ThumbTile[] = [];
    for (const { kind, w, h, key } of items) {
      const f: InteriorItem = { kind, name: kind, x: 0, y: 0, w, h, cover: 0, blocks_move: false, height_ft: 3, back: 2 };
      const node = new Container();
      const frame = atlas?.get(layer.itemKey(f), (ig) => layer.drawItem(ig, f));
      if (frame) {
        const s = new Sprite(frame.texture);
        s.position.set(frame.x, frame.y);
        s.scale.set(1 / ITEM_PX);
        node.addChild(s);
      } else {
        const g = new Graphics();
        layer.drawItem(g, f);
        node.addChild(g);
      }
      tiles.push({ key: key ?? kind, node });
    }
    atlas?.flush();
    layer.destroy();
    return tiles;
  }

  /** The pickers' sheet of these pieces (keyed by kind), made once per renderer in idle time; null
   * before any inside has been drawn. */
  static sheet(underground: boolean, items: { kind: string; w: number; h: number }[]): Promise<ThumbSheet> | null {
    const r = InteriorLayer.renderer;
    if (!r) return null;
    const key = `${underground ? 'u' : 'b'}:${items.map((i) => `${i.kind}:${i.w}x${i.h}`).join('|')}`;
    return sheetFor(r, key, () => thumbSheet(r, InteriorLayer.thumbs(underground, items)));
  }

  /** What an item is called (an uploaded picture by its own name). */
  itemName(f: InteriorItem): string {
    return (f.sprite && this.shown.sprites?.[f.sprite - 1]?.name) || f.name;
  }

  /** An uploaded picture standing on the floor, fitted into its squares (its shape kept); null
   * while it loads (the level is drawn again once it has). */
  private pictureOf(f: InteriorItem): Sprite | null {
    const asset = this.shown.sprites?.[(f.sprite ?? 0) - 1]?.asset;
    if (!asset) return null;
    const tex = customTexture(asset);
    if (!tex) {
      const off = onLoaded((id) => {
        if (id !== asset) return;
        off();
        if (!this.dead) this.draw();
      });
      return null;
    }
    // Its top is its back: turned to the side set in its design (a quarter turn fits it across).
    const turn = setBack(f) ? f.back! : 0;
    const [tw, th] = turn % 2 ? [tex.height, tex.width] : [tex.width, tex.height];
    const s = new Sprite(tex);
    const k = Math.min(f.w / Math.max(1, tw), f.h / Math.max(1, th));
    s.anchor.set(0.5);
    s.scale.set(k);
    s.rotation = (turn * Math.PI) / 2;
    s.position.set(f.x + f.w / 2, f.y + f.h / 2);
    return s;
  }

  /** The kind a building's furniture or an underground prop is drawn as with the furniture's
   * drawing (in a building: everything but the indoor props, drawn as underground). */
  private sharedKind(kind: string): string | undefined {
    return sharedKind(kind, this.underground);
  }

  /** An item's look from the atlas where it goes; a prop on a curving wall stands on that wall,
   * turned to it (its look is drawn with the wall to the north: `wallAnchor`). */
  private itemSprite(f: InteriorItem, frame: ItemFrame): Sprite {
    const s = new Sprite(frame.texture);
    s.scale.set(1 / ITEM_PX);
    const a = this.wallAnchor(f);
    if (a) {
      s.pivot.set((f.w / 2 - frame.x) * ITEM_PX, -frame.y * ITEM_PX);
      s.position.set(a.x, a.y);
      s.rotation = a.angle;
    } else {
      s.position.set(f.x + frame.x, f.y + frame.y);
    }
    return s;
  }

  /** Where a prop hangs on a wall that isn't square: on the wall as painted, whatever squares it was given. Null for
   * a side set in a design and where no such wall is near: those go by `wallSide`. Drawn with the wall to the north
   * and turned, so its light is turned back by the nearest of 16 angles, to stay the screen's NW. (Without an atlas
   * nothing can be turned.) */
  private wallAnchor(f: InteriorItem): WallAnchor | null {
    if (!onWall(f) || !this.underground || !InteriorLayer.renderer || setBack(f)) return null;
    const lv = this.shown.levels[this.level];
    if (lv.paths?.length) return this.lineAnchor(f, lv);
    if (f.kind === 'niche' || this.tile || SQUARE_SITES.has(this.shown.function)) return null;
    const walls = this.roughAnchors(lv);
    let a = this.anchors.get(f);
    if (a === undefined) this.anchors.set(f, (a = this.roughAnchor(f, lv, walls)));
    return a;
  }

  /** On a floor that follows lines (a sewer tunnel): a section's border is no wall, and the squares of a passage dug
   * beside the tunnel go by `wallSide`. */
  private lineAnchor(f: InteriorItem, lv: InteriorLevel): WallAnchor | null {
    const hit = this.anchors.get(f);
    if (hit !== undefined) return hit;
    const { nx, ny } = this.shown;
    const room = f.x < nx && f.y < ny ? lv.cells[f.y * nx + f.x] : -1;
    let a: WallAnchor | null = null;
    if (room >= 0 && lv.rooms[room].kind === LINE_ROOM) {
      let near = NEAR_FLOOR.get(lv);
      if (!near) NEAR_FLOOR.set(lv, (near = nearFloor(lv, nx, ny)));
      const w = lineWall(lv, nx, ny, near, f.x + f.w / 2, f.y + f.h / 2);
      if (w) a = this.turnedTo(w);
    }
    this.anchors.set(f, a);
    return a;
  }

  /** A prop on the wall at (x, y), (dx, dy) the unit step into the rock. */
  private turnedTo({ x, y, dx, dy }: { x: number; y: number; dx: number; dy: number }): WallAnchor {
    const angle = Math.atan2(dx, -dy);
    const step = Math.round(angle / (Math.PI / 8));
    const [c, s] = [Math.cos((step * Math.PI) / 8), Math.sin((step * Math.PI) / 8)];
    const [lx, ly] = this.light;
    return { x, y, angle, step: ((step % 16) + 16) % 16, light: [lx * c + ly * s, -lx * s + ly * c] };
  }

  /** A level of smooth rock's wall props, placed together in the level's order, so that where each goes is the same
   * however it is reached. Worked out once a level, from the textures it is painted with. */
  private roughAnchors(lv: InteriorLevel): RoughWalls {
    const hit = this.rough.get(this.level);
    if (hit && hit.n === lv.furniture.length) return hit;
    const it = this.shown;
    let field = this.fields.get(this.level);
    if (!field) this.fields.set(this.level, (field = underField(it, this.level)));
    const placed = (g: InteriorItem) => onWall(g) && g.kind !== 'niche' && !setBack(g);
    const walls: RoughWalls = {
      n: lv.furniture.length,
      dist: wallDistance(field, it.nx, it.ny, roughness(it.function)),
      taken: lv.furniture.filter((g) => onWall(g) && !placed(g)).map((g) => [g.x + g.w / 2, g.y + g.h / 2]),
      solid: lv.furniture.filter((g) => !onWall(g) && !UNDERFOOT.has(g.kind) && TERRAIN_CHANNEL[g.kind] === undefined),
      doors: lv.doors.map((d) => [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2]),
    };
    this.rough.set(this.level, walls);
    for (const g of lv.furniture) {
      if (!placed(g)) continue;
      const a = this.roughAnchor(g, lv, walls);
      this.anchors.set(g, a);
      walls.taken.push(a ? [a.x, a.y] : [g.x + g.w / 2, g.y + g.h / 2]);
    }
    return walls;
  }

  /** The wall a prop goes on: the nearest place that keeps it clear of other props, doors and what stands on the
   * floor, else the nearest. By a shaped room (its walls are drawn from its shape) none is known. */
  private roughAnchor(f: InteriorItem, lv: InteriorLevel, { dist, taken, solid, doors }: RoughWalls): WallAnchor | null {
    const { nx, ny } = this.shown;
    const shaped = (x: number, y: number) => {
      const [i, j] = [Math.floor(x), Math.floor(y)];
      return i >= 0 && j >= 0 && i < nx && j < ny && dist.shaped[j * nx + i] !== 0;
    };
    const [cx, cy] = [f.x + f.w / 2, f.y + f.h / 2];
    if (shaped(cx, cy)) return null;
    const under = (g: InteriorItem, x: number, y: number) => x >= g.x && y >= g.y && x <= g.x + g.w && y <= g.y + g.h;
    const w = nearestWall(dist, cx, cy, ROUGH_REACH, ROUGH_DETOUR, (x, y, ux, uy) => {
      if (shaped(x, y)) return 2;
      const [fx, fy] = [x - ux * 0.4, y - uy * 0.4];
      return taken.some(([a, b]) => Math.hypot(a - x, b - y) < PROP_GAP) || doors.some(([a, b]) => Math.hypot(a - x, b - y) < DOOR_GAP) || solid.some((g) => under(g, x, y) || under(g, fx, fy)) ? 1 : 0;
    });
    return w && this.turnedTo(w);
  }

  /** The wall a prop hangs on: underground the rock beside it; in a building a wall or the
   * outside beside it. */
  private propWall(f: InteriorItem): [number, number] {
    return this.underground ? this.wallSide(f) : this.backSide(f);
  }

  /** An item's look: the one set in its design, else picked by position (a banner: the building's house). */
  private lookOf(f: InteriorItem): number {
    if (f.variant !== undefined) return f.variant;
    return BANNERS.has(f.kind) && !this.underground ? houseOf(this.shown.id) : itemVariant(f.x, f.y, looksOf(f.kind));
  }

  /** Everything an item's look depends on: what it is and its size; underground also the light, the
   * wall it is set against and its scatter variant. */
  /** A built site's columns' tones (`stoneColumn`), from its stone (`underLook`). */
  private columnTones(): number[] {
    return sprites().columnTones(underLook(this.shown.function, this.shown.theme).stone);
  }

  /** A hall's dais or high table: the floor of the room it stands in and the building's house (`HALL_TONED`). */
  private hallTone(f: InteriorItem): HallTone | undefined {
    if (this.underground || !HALL_TONED.has(f.kind)) return undefined;
    const it = this.shown;
    const lv = it.levels[this.level];
    const [i, j] = [Math.floor(f.x + f.w / 2), Math.floor(f.y + f.h / 2)];
    const r = lv && i >= 0 && j >= 0 && i < it.nx && j < it.ny ? lv.cells[j * it.nx + i] : -1;
    const room = r >= 0 ? lv.rooms[r] : undefined;
    return { floor: room ? floorColor(room.kind, lv.z, lv.natural, room.raise_ft) : undefined, house: houseOf(it.id) };
  }

  private itemKey(f: InteriorItem): string {
    if (f.kind === 'link') return `link:${f.variant ?? 0}:${this.linkUp(f) ? 1 : 0}:${this.light.map((v) => Math.round(v * 100)).join(',')}`;
    if (this.isWay(f)) return `way:${this.underground ? 'u' : 'b'}:${f.kind}:${f.w}x${f.h}:${this.light.map((v) => Math.round(v * 100)).join(',')}:${this.lookOf(f)}:q${this.wayTurn()}:${this.wayScale(f)}`;
    const base = `${f.kind}:${f.w}x${f.h}`;
    const light = this.light.map((v) => Math.round(v * 100)).join(',');
    const shared = this.sharedKind(f.kind);
    if (shared) {
      const g = { ...f, kind: shared };
      const back = ORIENTED.has(shared) ? this.backSide(g).join(',') : '';
      const fit = this.ringFit(f);
      const ring = fit ? `:y${[fit.c[0] - f.x, fit.c[1] - f.y, fit.r].map((v) => v.toFixed(2)).join(',')}` : '';
      const stone = this.underground && f.kind === 'pillar' ? `:s${this.columnTones().join(',')}` : '';
      const ht = this.hallTone(f);
      const tone = ht ? `:h${ht.floor ?? ''},${ht.house}` : '';
      return `${this.underground ? 'u' : 'b'}:${base}:${light}:${VARIED.has(shared) ? this.lookOf(f) : 0}:${back}${ring}${stone}${tone}`;
    }
    const turned = this.wallAnchor(f);
    const wall = turned ? `t${turned.step}` : onWall(f) ? this.propWall(f).join(',') : BACKED.has(f.kind) ? this.backWall(f).join(',') : '';
    const variant = SCATTERED.has(f.kind) || UNDER_DRAWN.has(f.kind) || f.kind === 'key' ? this.lookOf(f) : 0;
    const links = f.kind === 'rail' || f.kind === 'ore_cart' ? `:r${this.railLinks(f)}` : '';
    const rock = f.kind === 'niche' && !turned ? `:k${this.rockBehind(f)}` : '';
    const ro = ALONG_RUN.has(f.kind) ? this.runOf(f) : null;
    const run = ro ? `:d${ro.dir.map((v) => Math.round(v * 16)).join(',')}` + (f.kind === 'grille' ? `:${(ro.at[0] - f.x).toFixed(2)},${(ro.at[1] - f.y).toFixed(2)}:${ro.span.join(',')}` : '') : '';
    return `u:${base}:${light}:${wall}:${variant}${links}${rock}${run}`;
  }

  /** The way the sewer runs under prop `f` (unit, grid axes): its nearest line's, turned downstream (toward the way
   * every run flows, as `underField` paints it), rounded to 16ths, as its key; east where the level has no lines.
   * `at`: the square's middle moved onto that line, and `span` how far the channel reaches either side of it there
   * (squares, to tenths: a grille crosses it), from the level's field. */
  private runDir(f: InteriorItem): [number, number] {
    return this.runOf(f).dir;
  }

  private runOf(f: InteriorItem): { dir: [number, number]; at: [number, number]; span: [number, number] } {
    const hit = this.runs.get(f);
    if (hit) return hit;
    const lines = this.shown.levels[this.level].paths ?? [];
    const [px, py] = [f.x + 0.5, f.y + 0.5];
    let best: [number, number] = [1, 0];
    let at: [number, number] = [px, py];
    let near = Infinity;
    for (const [x0, y0, x1, y1] of lines) {
      const [dx, dy] = [x1 - x0, y1 - y0];
      const len2 = Math.max(dx * dx + dy * dy, 1e-9);
      const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2));
      const d = Math.hypot(px - x0 - t * dx, py - y0 - t * dy);
      if (d < near) {
        near = d;
        const s = (dx * 0.958 + dy * 0.287 < 0 ? -1 : 1) / Math.sqrt(len2);
        best = [dx * s, dy * s];
        at = [x0 + t * dx, y0 + t * dy];
      }
    }
    const [a, b] = [Math.round(best[0] * 16) / 16, Math.round(best[1] * 16) / 16];
    const l = Math.hypot(a, b) || 1;
    const dir: [number, number] = [a / l, b / l];
    at = [Math.round(at[0] * 20) / 20, Math.round(at[1] * 20) / 20];
    let span: [number, number] = [0.6, 0.6];
    if (f.kind === 'grille' && lines.length) {
      let field = this.fields.get(this.level);
      if (!field) this.fields.set(this.level, (field = underField(this.shown, this.level)));
      const fd = field;
      const wet = (x: number, y: number) => {
        const tx = Math.max(0, Math.min(fd.w - 1, Math.floor((x + fd.pad) * FIELD_RES)));
        const ty = Math.max(0, Math.min(fd.h - 1, Math.floor((y + fd.pad) * FIELD_RES)));
        return fd.data[(ty * fd.w + tx) * 4 + 1] >= 128;
      };
      const reach = (side: number) => {
        let d = 0;
        while (d < 2.5 && wet(at[0] - dir[1] * side * (d + 0.05), at[1] + dir[0] * side * (d + 0.05))) d += 0.05;
        return Math.max(0.3, Math.round(d * 10) / 10);
      };
      span = [reach(-1), reach(1)];
    }
    const r = { dir, at, span };
    this.runs.set(f, r);
    return r;
  }

  /** The sides (north 1, east 2, south 4, west 8) a rail or an ore cart joins the rails beside it: a rail its
   * neighbouring rails, and an ore cart standing on the line (where a rail runs into it from a side without two other
   * rails already; a cart parked beside the line joins none). */
  private railLinks(f: InteriorItem): number {
    if (f.kind !== 'rail' && f.kind !== 'ore_cart') return 0;
    const { nx, ny } = this.shown;
    const here = this.shown.levels[this.level];
    const items = here?.furniture.includes(f) ? here.furniture : (this.shown.levels.find((l) => l.furniture.includes(f))?.furniture ?? []);
    let on = RAIL_SQUARES.get(items);
    if (!on || on.n !== items.length) {
      const at = new Map<number, string>();
      for (const g of items) if ((g.kind === 'rail' || g.kind === 'ore_cart') && g.w === 1 && g.h === 1) at.set(g.y * nx + g.x, g.kind);
      on = { n: items.length, at };
      RAIL_SQUARES.set(items, on);
    }
    const sq = on.at;
    const kind = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= ny ? undefined : sq.get(j * nx + i));
    const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const railsBy = (i: number, j: number) => SIDES.reduce((b, [dx, dy], s) => (kind(i + dx, j + dy) === 'rail' ? b | (1 << s) : b), 0);
    const two = (b: number) => (b & (b - 1)) !== 0;
    if (f.kind === 'rail') {
      const b = railsBy(f.x, f.y);
      return two(b) ? b : SIDES.reduce((b, [dx, dy], s) => (kind(f.x + dx, f.y + dy) === 'ore_cart' ? b | (1 << s) : b), b);
    }
    return SIDES.reduce((b, [dx, dy], s) => (kind(f.x + dx, f.y + dy) === 'rail' && !two(railsBy(f.x + dx, f.y + dy)) ? b | (1 << s) : b), 0);
  }


  /** How many squares of rock (0 to 2) stand behind a wall prop's wall side: a niche cut into the rock goes as deep
   * as there is rock before the next room's floor. */
  private rockBehind(f: InteriorItem): number {
    const [dx, dy] = this.wallSide(f);
    if (!dx && !dy) return 0;
    const lv = this.shown.levels[this.level];
    const { nx, ny } = this.shown;
    let n = 0;
    for (; n < 2; n++) {
      const [i, j] = [f.x + dx * (n + 1), f.y + dy * (n + 1)];
      if (i >= 0 && j >= 0 && i < nx && j < ny && lv.cells[j * nx + i] >= 0) break;
    }
    return n;
  }

  /** The rock side of a wall-mounted prop's square (unit step), if any (the side set in its design
   * first). */
  private wallSide(f: InteriorItem): [number, number] {
    const set = setBack(f);
    if (set) return set;
    const lv = this.shown.levels[this.level];
    const { nx, ny } = this.shown;
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
      const [i, j] = [f.x + dx, f.y + dy];
      if (i < 0 || j < 0 || i >= nx || j >= ny || lv.cells[j * nx + i] < 0) return [dx, dy];
    }
    return [0, 0];
  }

  /** The back of a building's item (unit step in grid axes): a bed's head and a booth seat's back are
   * away from the room (the wall at a bed's end; the side away from its booth table; a corner seat,
   * diagonal to its table, backs onto both walls: a diagonal step); a pew's back is
   * away from the level's nearest altar; everything else backs onto the wall along a long side. A side
   * set in its design comes first. */
  private backSide(f: InteriorItem): [number, number] {
    const set = setBack(f);
    if (set) return set;
    const lv = this.shown.levels[this.level];
    const [cx, cy] = [f.x + f.w / 2, f.y + f.h / 2];
    if (f.kind === 'booth_seat') {
      const t = lv.furniture.find((o) => o.kind === 'booth_table' && Math.abs(o.x + o.w / 2 - cx) + Math.abs(o.y + o.h / 2 - cy) <= (o.w + f.w) / 2 + 0.01);
      if (t) {
        const [dx, dy] = [t.x + t.w / 2 - cx, t.y + t.h / 2 - cy];
        return Math.abs(dx) > Math.abs(dy) ? [-Math.sign(dx), 0] : [0, -Math.sign(dy)];
      }
      const c = lv.furniture.find((o) => o.kind === 'booth_table' && Math.abs(o.x + o.w / 2 - cx) <= (o.w + f.w) / 2 + 0.01 && Math.abs(o.y + o.h / 2 - cy) <= (o.h + f.h) / 2 + 0.01);
      if (c) return [-Math.sign(c.x + c.w / 2 - cx), -Math.sign(c.y + c.h / 2 - cy)];
    }
    if (f.kind === 'pew') {
      // Every pew in a room faces the same way: measured from the room's middle to the nearest altar,
      // across the pews (when the altar lies along them, the same side for all).
      const room = lv.rooms[lv.cells[f.y * this.shown.nx + f.x]];
      const [rx, ry] = room ? room.center : [cx, cy];
      let best: InteriorItem | null = null;
      for (const o of lv.furniture) if (o.kind === 'altar' && (!best || Math.hypot(o.x - rx, o.y - ry) < Math.hypot(best.x - rx, best.y - ry))) best = o;
      const [dx, dy] = best ? [best.x + best.w / 2 - rx, best.y + best.h / 2 - ry] : [0, 0];
      return f.w >= f.h ? [0, dy > 0.5 ? -1 : 1] : [dx > 0.5 ? -1 : 1, 0];
    }
    return this.backWall(f, f.kind === 'bed' || f.kind === 'stable_stall');
  }

  /** The side of a building's item that stands against a wall (unit step in grid axes): one along a
   * wall segment or the building's edge, else the first one. A long side; with `ends`, a short one.
   * A side set in its design comes first. */
  private backWall(f: InteriorItem, ends = false): [number, number] {
    const set = setBack(f);
    if (set) return set;
    const lv = this.shown.levels[this.level];
    const { nx, ny } = this.shown;
    const wide = ends ? f.h > f.w : f.w > f.h;
    const tall = ends ? f.w > f.h : f.h > f.w;
    const sides: [number, number][] = wide ? [[0, -1], [0, 1]] : tall ? [[-1, 0], [1, 0]] : [[0, -1], [-1, 0], [1, 0], [0, 1]];
    for (const [dx, dy] of sides) {
      // The side's line, and the squares beyond it.
      const vert = dx !== 0;
      const line = dx < 0 ? f.x : dx > 0 ? f.x + f.w : dy < 0 ? f.y : f.y + f.h;
      const [lo, hi] = vert ? [f.y, f.y + f.h] : [f.x, f.x + f.w];
      const walled = lv.walls.some((w) => {
        if (vert ? w.a[0] !== line || w.b[0] !== line : w.a[1] !== line || w.b[1] !== line) return false;
        const [p, q] = vert ? [w.a[1], w.b[1]] : [w.a[0], w.b[0]];
        return Math.min(Math.max(p, q), hi) - Math.max(Math.min(p, q), lo) > 0.5;
      });
      let outside = false;
      for (let t = lo; t < hi && !outside; t++) {
        const [i, j] = vert ? [dx < 0 ? f.x - 1 : f.x + f.w, t] : [t, dy < 0 ? f.y - 1 : f.y + f.h];
        outside = i < 0 || j < 0 || i >= nx || j >= ny || lv.cells[j * nx + i] < 0;
      }
      if (walled || outside) return [dx, dy];
    }
    return sides[0];
  }

  /** Water, a chasm, rubble, a rope bridge or stepping stones over their full w x h (water, chasms
   * and rubble only where the underground shader isn't drawing: thumbnails, rooms above ground). */
  private drawTerrain(g: Graphics, f: InteriorItem) {
    const { x, y, w, h, kind } = f;
    switch (kind) {
      case 'water_shallow':
      case 'water_deep':
        waterPatch(g, f, kind === 'water_deep');
        break;
      case 'chasm':
        g.rect(x, y, w, h).fill(0x060505);
        g.rect(x + 0.04, y + 0.04, w - 0.08, h - 0.08).stroke({ width: 0.08, color: 0x6a6358 });
        break;
      case 'rubble_slope':
        g.rect(x, y, w, h).fill({ color: 0x8a857c, alpha: 0.38 });
        for (let j = 0; j < h; j++) {
          for (let i = 0; i < w; i++) {
            for (let k = 0; k < 4; k++) {
              const [px, py] = [x + i + 0.1 + hash2(x + i, y + j, 10 + k) * 0.8, y + j + 0.1 + hash2(x + i, y + j, 20 + k) * 0.8];
              g.circle(px, py, 0.04 + hash2(x + i, y + j, 30 + k) * 0.05).fill(k % 2 ? 0x5e5a53 : 0xb4afa5);
            }
          }
        }
        break;
      case 'rope_bridge': {
        // Narrow planks (about 1.25 ft) across the way it runs (its long side) with gaps between, a rope rail along each
        // edge tied to a post at each end (the ends lie on the banks); the 5-ft grid drawn faintly over the deck.
        const along = w >= h;
        const [len, span] = along ? [w, h] : [h, w];
        const at = (a: number, b: number): [number, number] => (along ? [x + a, y + b] : [x + b, y + a]);
        const box = (a0: number, b0: number, a1: number, b1: number, j: number[]) => [...at(a0 + j[0], b0), ...at(a1 + j[1], b0), ...at(a1 + j[2], b1), ...at(a0 + j[3], b1)];
        const [r0, r1] = [0.1, span - 0.1];
        const PL: [number, number][] = [
          [0x8a6238, 0xb08a5a],
          [0x7d5a3c, 0xa8825a],
          [0x93693e, 0xbc9262],
          [0x80664a, 0xa88d6a],
        ];
        const per = 4;
        for (let k = 0; k < Math.round(len * per); k++) {
          const a0 = k / per + 0.02;
          const a1 = (k + 1) / per - 0.02;
          const hs = (n: number) => (hash2(x * 7 + k, y * 13 + k, n) - 0.5) * 0.02;
          const j = [hs(1), hs(2), hs(3), hs(4)];
          const [base, lit] = PL[Math.floor(hash2(x + k, y - k, 5) * PL.length)];
          const [b0, b1] = [0.04 + hs(6), span - 0.04 + hs(7)];
          g.poly(box(a0, b0, a1, b1, j)).fill(lit);
          g.poly(box(a0 + (a1 - a0) * 0.3, b0, a1, b1, j)).fill(base);
          g.poly(box(a1 - (a1 - a0) * 0.16, b0, a1, b1, j)).fill(0x5e4024);
          g.poly(box(a0, b0, a1, b1, j)).stroke({ width: 0.016, color: INK, join: 'round' });
        }
        // The posts on the banks, then the ropes (ink under, hemp over, a twist marked along them).
        const posts: [number, number][] = [];
        for (const a of [0.08, len - 0.08]) for (const b of [r0, r1]) posts.push(at(a, b));
        for (const [px, py] of posts) g.circle(px + 0.04, py + 0.05, 0.11).fill({ color: INK, alpha: 0.3 });
        for (const b of [r0, r1]) g.moveTo(...at(0.08, b)).lineTo(...at(len - 0.08, b));
        g.stroke({ width: 0.06, color: INK, cap: 'round' });
        for (const b of [r0, r1]) g.moveTo(...at(0.08, b)).lineTo(...at(len - 0.08, b));
        g.stroke({ width: 0.03, color: 0xc9a46a, cap: 'round' });
        for (const b of [r0, r1]) for (let t = 0.2; t < len - 0.15; t += 0.14) g.moveTo(...at(t - 0.03, b - 0.02)).lineTo(...at(t + 0.03, b + 0.02));
        g.stroke({ width: 0.014, color: 0x7a5a2e });
        for (const [px, py] of posts) {
          g.circle(px, py, 0.1).fill(0x6a4a2a).stroke({ width: 0.03, color: INK });
          g.circle(px - 0.02, py - 0.02, 0.06).fill(0x9a7448);
          g.circle(px - 0.02, py - 0.02, 0.025).fill(0x5e4024);
        }
        // (The 5-ft grid over the deck.)
        for (let t = 1; t < len; t++) g.moveTo(...at(t, 0.04)).lineTo(...at(t, span - 0.04));
        for (let b = 1; b < span; b++) g.moveTo(...at(0.12, b)).lineTo(...at(len - 0.12, b));
        g.stroke({ width: 0.02, color: INK, alpha: 0.3 });
        break;
      }
      case 'stone_bridge': {
        // A solid span: big slabs in the hall floor's flagstone tone across the way it runs (its long side), a thick
        // dark parapet wall with capstones along both edges, a soft shadow cast on the chasm beside each; the ends
        // lie on the banks; the 5-ft grid faint over the deck.
        const along = w >= h;
        const [len, span] = along ? [w, h] : [h, w];
        const at = (a: number, b: number): [number, number] => (along ? [x + a, y + b] : [x + b, y + a]);
        const quad = (a0: number, b0: number, a1: number, b1: number) => [...at(a0, b0), ...at(a1, b0), ...at(a1, b1), ...at(a0, b1)];
        const wall = Math.min(0.34, span * 0.3);
        // The shadow on the chasm, darkest at the wall, fading out.
        for (const side of [0, 1]) {
          for (let k = 0; k < 5; k++) {
            const d = 0.1 + k * 0.1;
            const [b0, b1] = side ? [span, span + d + 0.08] : [-d - 0.08, 0];
            g.poly(quad(0.06 + k * 0.03, b0, len - 0.06 - k * 0.03, b1)).fill({ color: 0x000000, alpha: 0.16 });
          }
        }
        // The deck: slabs a foot and a half long, rows staggered.
        const rows = Math.max(1, Math.round((span - 2 * wall) / 0.5));
        const rh = (span - 2 * wall) / rows;
        const SL = [0x8f8a7f, 0x948f84, 0x898478, 0x98938a];
        for (let r = 0; r < rows; r++) {
          const shift = r % 2 ? 0.45 : 0;
          for (let a = -shift; a < len; a += 0.9) {
            const [a0, a1] = [Math.max(0, a) + 0.015, Math.min(len, a + 0.9) - 0.015];
            if (a1 - a0 < 0.1) continue;
            const [b0, b1] = [wall + r * rh, wall + (r + 1) * rh];
            g.poly(quad(a0, b0, a1, b1)).fill(SL[Math.floor(hash2(x * 5 + Math.round(a * 4), y * 3 + r, 41) * SL.length)]);
            g.poly(quad(a0 + 0.03, b0 + 0.03, a1 - 0.03, b0 + 0.09)).fill({ color: 0xb0aaa0, alpha: 0.5 });
            g.poly(quad(a0, b0, a1, b1)).stroke({ width: 0.03, color: INK, alpha: 0.85, join: 'round' });
          }
        }
        // The parapets: dark thick walls, capstones along the top, inked.
        for (const side of [0, 1]) {
          const b0 = side ? span - wall : 0;
          g.poly(quad(0, b0, len, b0 + wall)).fill(0x2f2c28).stroke({ width: 0.05, color: INK, join: 'round' });
          const [c0, c1] = [b0 + wall * 0.2, b0 + wall * 0.8];
          for (let t = 0; t < len; t += 0.5) {
            const [t0, t1] = [t + 0.025, Math.min(len, t + 0.5) - 0.025];
            g.poly(quad(t0, c0, t1, c1)).fill(hash2(x + Math.round(t * 2), y + side, 43) < 0.5 ? 0x58534b : 0x625d54).stroke({ width: 0.025, color: INK, alpha: 0.9, join: 'round' });
            g.poly(quad(t0 + 0.02, c0 + 0.02, t1 - 0.02, c0 + 0.07)).fill({ color: 0x8d877b, alpha: 0.6 });
          }
        }
        for (let t = 1; t < len; t++) g.moveTo(...at(t, wall)).lineTo(...at(t, span - wall));
        for (let b = 1; b < span; b++) g.moveTo(...at(0, b)).lineTo(...at(len, b));
        g.stroke({ width: 0.02, color: INK, alpha: 0.25 });
        break;
      }
      case 'stepping_stone':
        // A flat-topped boulder a square: a wet dark ring at the water line, the stone inked, its top lit from
        // the north-west.
        for (let j = 0; j < h; j++) {
          for (let i = 0; i < w; i++) {
            const seed = (x + i) * 31 + (y + j) * 17;
            const [px, py] = [x + i + 0.5 + (hash2(x + i, y + j, 5) - 0.5) * 0.12, y + j + 0.5 + (hash2(x + i, y + j, 6) - 0.5) * 0.12];
            const r = 0.3 + hash2(x + i, y + j, 8) * 0.05;
            g.poly(blob(px + 0.03, py + 0.04, r * 1.22, seed)).fill({ color: 0x14242a, alpha: 0.4 });
            g.poly(blob(px, py, r * 1.32, seed + 1, 12)).stroke({ width: 0.018, color: 0xd8ece8, alpha: 0.35 });
            const body = blob(px, py, r, seed);
            g.poly(body).fill(0x5d5850).stroke({ width: 0.035, color: INK, join: 'round' });
            g.poly(blob(px - 0.035, py - 0.04, r * 0.78, seed)).fill(0x8f897e);
            g.poly(blob(px - 0.075, py - 0.085, r * 0.38, seed + 2, 7)).fill({ color: 0xb8b1a3, alpha: 0.9 });
            g.moveTo(px + r * 0.15, py - r * 0.1).lineTo(px + r * 0.35, py + r * 0.25).stroke({ width: 0.015, color: 0x4a463f, cap: 'round' });
          }
        }
        // (The 5-ft grid over them.)
        for (let i = 1; i < w; i++) g.moveTo(x + i, y).lineTo(x + i, y + h);
        for (let j = 1; j < h; j++) g.moveTo(x, y + j).lineTo(x + w, y + j);
        if (w > 1 || h > 1) g.stroke({ width: 0.02, color: INK, alpha: 0.3 });
        break;
    }
    // (The 5-ft grid across, as the floor's own is covered.)
    if (kind.startsWith('water') || kind === 'chasm') {
      for (let i = 1; i < w; i++) g.moveTo(x + i, y).lineTo(x + i, y + h);
      for (let j = 1; j < h; j++) g.moveTo(x, y + j).lineTo(x + w, y + j);
      g.stroke({ width: 0.02, color: 0x000000, alpha: 0.18 });
    }
  }

  /** A yurt's ring for a piece that stands by its wall (`IN_RING`): drawn inside it. */
  private ringFit(f: InteriorItem): Fit | undefined {
    if (this.underground || !IN_RING.has(f.kind)) return undefined;
    const ring = yurtRing(this.shown, this.level);
    return ring ? { c: ring.c, r: ring.r - KHANA / 2 } : undefined;
  }

  private drawItem(g: Graphics, f: InteriorItem) {
    if (this.drawWay(g, f)) return;
    const { x, y, w, h, kind } = f;
    if (TERRAIN_KINDS.has(kind) || SPAN_KINDS.has(kind)) return this.drawTerrain(g, f);
    if (kind === 'link') return this.drawLink(g, f);
    if (kind === 'key') return keyGlyph(g, x + 0.5, y + 0.5, lockColor(this.lookOf(f)));
    if (kind === 'ballista') return ballistaProp(g, x + w / 2, y + h / 2, this.lookOf(f));
    const c = itemColor(kind);
    const inset = 0.08;
    // A built site's columns, in its own stone.
    if (this.underground && kind === 'pillar') return sprites().stoneColumn(g, f, this.light, this.columnTones());
    // Building furniture, and underground props that share its drawing.
    const shared = this.sharedKind(kind);
    if (shared) {
      const s = { ...f, kind: shared };
      if (sprites().drawFurniture(g, s, this.light, this.lookOf(f), ORIENTED.has(shared) ? this.backSide(s) : null, this.ringFit(f), this.hallTone(f))) return;
    }
    // (Indoor props in a building too.)
    const turned = this.wallAnchor(f);
    if ((this.underground || !shared) && sprites().drawUnderProp(g, f, turned?.light ?? this.light, this.lookOf(f), turned ? [0, -1] : onWall(f) ? this.propWall(f) : BACKED.has(kind) ? this.backWall(f) : ALONG_RUN.has(kind) ? this.runDir(f) : [0, 0], this.railLinks(f), !!turned, kind === 'niche' && !turned ? this.rockBehind(f) : 2, kind === 'grille' ? this.runOf(f) : undefined)) return;
    if (kind === 'sprite') {
      // A picture not loaded yet (or no renderer): a plain square in its place.
      g.rect(x + 0.1, y + 0.1, w - 0.2, h - 0.2).fill({ color: 0x786046, alpha: 0.5 }).stroke({ width: 0.05, color: INK });
      return;
    }
    if (this.drawUnderItem(g, f)) return;
    if (kind === 'link_down') {
      g.rect(x + 0.06, y + 0.06, 0.88, 0.88).fill(0x1e1a16).stroke({ width: 0.06, color: INK });
      for (let k = 0; k < 4; k++) g.rect(x + 0.1 + k * 0.2, y + 0.1, 0.16, 0.8).fill(0x6f675b - k * 0x0c0c0c);
      g.moveTo(x + 0.5, y + 0.25).lineTo(x + 0.5, y + 0.75).moveTo(x + 0.35, y + 0.6).lineTo(x + 0.5, y + 0.75).lineTo(x + 0.65, y + 0.6).stroke({ width: 0.08, color: 0xf2e6c8 });
      return;
    }
    // Seating: a round table, stools around it, and corner booths.
    if (kind === 'table' && w === 1 && h === 1) {
      g.circle(x + 0.5, y + 0.5, 0.36).fill(0x8a6038).stroke({ width: 0.06, color: INK });
      g.circle(x + 0.5, y + 0.5, 0.24).stroke({ width: 0.03, color: INK, alpha: 0.4 });
      return;
    }
    if (kind === 'spiral_stair') {
      // A winding stair: a round well with treads radiating from the newel post.
      const [cx, cy] = [x + 0.5, y + 0.5];
      g.circle(cx, cy, 0.45).fill(0x7a6a58).stroke({ width: 0.06, color: INK });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        g.moveTo(cx, cy).lineTo(cx + Math.cos(a) * 0.45, cy + Math.sin(a) * 0.45);
      }
      g.stroke({ width: 0.03, color: INK, alpha: 0.7 });
      g.circle(cx, cy, 0.08).fill(INK);
      return;
    }
    if (kind === 'bucket') {
      g.circle(x + 0.5, y + 0.5, 0.18).fill(0x5e4a36).stroke({ width: 0.04, color: INK });
      return;
    }
    if (kind === 'rack') {
      g.rect(x + 0.08, y + 0.08, w - 0.16, h - 0.16).fill(0x6a4428).stroke({ width: 0.06, color: INK });
      g.moveTo(x + 0.25, y + h / 2).lineTo(x + w - 0.25, y + h / 2).stroke({ width: 0.05, color: 0x3f4448 });
      return;
    }
    if (kind === 'chair') {
      g.circle(x + 0.5, y + 0.5, 0.2).fill(0x6e4a2c).stroke({ width: 0.05, color: INK });
      return;
    }
    if (kind === 'booth_seat') {
      g.roundRect(x + 0.1, y + 0.1, 0.8, 0.8, 0.12).fill(0x7a3b2e).stroke({ width: 0.05, color: INK });
      g.roundRect(x + 0.22, y + 0.22, 0.56, 0.56, 0.08).fill(0x8f4a3a);
      return;
    }
    if (kind === 'booth_table') {
      g.rect(x + 0.08, y + 0.08, 0.84, 0.84).fill(0x6a4428).stroke({ width: 0.06, color: INK });
      g.rect(x + 0.16, y + 0.16, 0.68, 0.68).fill(0x8a6038);
      return;
    }
    const [x0, y0, x1, y1] = [x + inset, y + inset, x + w - inset, y + h - inset];
    const round = ['barrel', 'statue', 'pillar', 'cauldron', 'anvil', 'vat'].includes(kind);
    if (round) {
      const r = Math.min(w, h) / 2 - inset;
      g.circle(x + w / 2, y + h / 2, r).fill(c).stroke({ width: 0.06, color: INK });
      if (kind === 'barrel') g.circle(x + w / 2, y + h / 2, r * 0.6).stroke({ width: 0.04, color: INK, alpha: 0.6 });
      if (kind === 'vat') g.circle(x + w / 2, y + h / 2, r * 0.8).fill(0x9a6a2a).stroke({ width: 0.05, color: INK, alpha: 0.6 });
      return;
    }
    if (kind === 'rug') {
      g.rect(x0, y0, x1 - x0, y1 - y0).fill({ color: c, alpha: 0.85 }).stroke({ width: 0.06, color: 0xd9b36a });
      g.rect(x0 + 0.2, y0 + 0.2, x1 - x0 - 0.4, y1 - y0 - 0.4).stroke({ width: 0.03, color: 0xd9b36a, alpha: 0.8 });
      return;
    }
    g.rect(x0, y0, x1 - x0, y1 - y0).fill(c).stroke({ width: 0.06, color: INK });
    const long = w >= h;
    switch (kind) {
      case 'bed':
      case 'cot': {
        // Pillow at one end, blanket over the rest.
        const [px, py, pw, ph] = long ? [x0 + 0.05, y0 + 0.05, 0.35, y1 - y0 - 0.1] : [x0 + 0.05, y0 + 0.05, x1 - x0 - 0.1, 0.35];
        g.rect(px, py, pw, ph).fill(0xe8e0cc);
        const [bx, by] = long ? [x0 + 0.5, y0] : [x0, y0 + 0.5];
        g.rect(bx, by, x1 - bx, y1 - by).fill(kind === 'bed' ? 0x6b7f9a : 0x8a8270);
        break;
      }
      case 'crate':
        g.moveTo(x0, y0).lineTo(x1, y1).moveTo(x1, y0).lineTo(x0, y1).stroke({ width: 0.05, color: INK, alpha: 0.6 });
        break;
      case 'shelf':
      case 'bookcase': {
        const n = Math.max(w, h) * 3;
        for (let k = 1; k < n; k++) {
          const t = k / n;
          if (long) g.moveTo(x0 + t * (x1 - x0), y0).lineTo(x0 + t * (x1 - x0), y1);
          else g.moveTo(x0, y0 + t * (y1 - y0)).lineTo(x1, y0 + t * (y1 - y0));
        }
        g.stroke({ width: 0.05, color: kind === 'bookcase' ? 0xb04a3a : 0x8a6a45 });
        break;
      }
      case 'hearth':
      case 'forge':
      case 'oven':
        g.rect((x0 + x1) / 2 - 0.25, (y0 + y1) / 2 - 0.2, 0.5, 0.4).fill(0xe0782a);
        break;
      case 'trapdoor':
        g.moveTo(x0, (y0 + y1) / 2).lineTo(x1, (y0 + y1) / 2).stroke({ width: 0.05, color: INK });
        break;
      case 'cage':
        for (let k = 1; k < w * 3; k++) g.moveTo(x0 + (k / (w * 3)) * (x1 - x0), y0).lineTo(x0 + (k / (w * 3)) * (x1 - x0), y1);
        g.stroke({ width: 0.04, color: 0x9a968e });
        break;
      case 'table':
      case 'long_table':
      case 'desk':
      case 'display':
        g.rect(x0 + 0.1, y0 + 0.1, x1 - x0 - 0.2, y1 - y0 - 0.2).fill(0x8a6038);
        break;
      case 'altar':
        g.rect(x0 + 0.15, y0 + 0.15, x1 - x0 - 0.3, y1 - y0 - 0.3).fill(0xd8cfbd);
        break;
      case 'bath':
        g.rect(x0 + 0.15, y0 + 0.15, x1 - x0 - 0.3, y1 - y0 - 0.3).fill(0x4f8aa8);
        break;
      default:
        break;
    }
  }

  /** Underground props, painted: drop shadows away from the NW light, domed and bevelled
   * shading, soft halos round lights; props on a wall sit against it. False if `f` is drawn
   * like building furniture. */
  private drawUnderItem(g: Graphics, f: InteriorItem): boolean {
    if (!this.underground) return false;
    const { x, y, w, h, kind } = f;
    const [cx, cy] = [x + w / 2, y + h / 2];
    const [lx, ly] = this.light;
    const [sx, sy] = [-lx * 0.14, -ly * 0.14];
    const tone = (c: number, k: number) => {
      const ch = (s: number) => Math.min(255, Math.max(0, Math.round(((c >> s) & 255) * k)));
      return (ch(16) << 16) | (ch(8) << 8) | ch(0);
    };
    const shadow = (px: number, py: number, r: number, lift = 1) => g.ellipse(px + sx * lift, py + sy * lift, r * 1.08, r * 0.96).fill({ color: 0x000000, alpha: 0.32 });
    const ball = (px: number, py: number, r: number, c: number, lift = 1) => {
      if (lift > 0) shadow(px, py, r, lift);
      g.circle(px, py, r).fill(tone(c, 0.72));
      g.circle(px + lx * r * 0.16, py + ly * r * 0.16, r * 0.84).fill(c);
      g.circle(px + lx * r * 0.4, py + ly * r * 0.4, r * 0.36).fill({ color: tone(c, 1.35), alpha: 0.75 });
      g.circle(px, py, r).stroke({ width: 0.025, color: INK });
    };
    const block = (bx: number, by: number, bw: number, bh: number, c: number, lift = 1) => {
      if (lift > 0) g.rect(bx + sx * lift * 1.4, by + sy * lift * 1.4, bw, bh).fill({ color: 0x000000, alpha: 0.32 });
      g.rect(bx, by, bw, bh).fill(c);
      const e = Math.min(bw, bh) * 0.16;
      // Faces toward the light lit, away from it shaded.
      g.rect(lx < 0 ? bx : bx + bw - e, by, e, bh).fill({ color: tone(c, 1.3), alpha: 0.6 });
      g.rect(bx, ly < 0 ? by : by + bh - e, bw, e).fill({ color: tone(c, 1.3), alpha: 0.6 });
      g.rect(lx < 0 ? bx + bw - e : bx, by, e, bh).fill({ color: tone(c, 0.65), alpha: 0.6 });
      g.rect(bx, ly < 0 ? by + bh - e : by, bw, e).fill({ color: tone(c, 0.65), alpha: 0.6 });
      g.rect(bx, by, bw, bh).stroke({ width: 0.025, color: INK });
    };
    switch (kind) {
      case 'sewage':
      case 'lava':
        return true;
      case 'trapdoor':
        block(x + 0.12, y + 0.12, 0.76, 0.76, 0x6e4a2c, 0);
        g.moveTo(x + 0.12, cy).lineTo(x + 0.88, cy).stroke({ width: 0.025, color: INK });
        g.circle(cx, cy + 0.2, 0.07).stroke({ width: 0.03, color: 0x9ca3af });
        return true;
      case 'winch':
        block(x + 0.1, y + 0.2, 0.8, 0.6, 0x6e4a2c, 1.4);
        g.ellipse(cx, cy, 0.18, 0.28).fill(0x4a4440).stroke({ width: 0.025, color: INK });
        return true;
      case 'cot': {
        const along = h >= w;
        shadow(cx, cy, Math.max(w, h) * 0.32, 0.6);
        g.roundRect(x + 0.15, y + 0.15, w - 0.3, h - 0.3, 0.15).fill(kind === 'cot' ? 0x7d5a3c : 0x6b5d45).stroke({ width: 0.025, color: INK });
        g.roundRect(along ? x + 0.2 : x + 0.2, along ? y + 0.2 : y + 0.2, along ? w - 0.4 : 0.35, along ? 0.35 : h - 0.4, 0.1).fill(0xd8cfbd);
        return true;
      }
      case 'chest':
        block(x + 0.16, y + 0.24, 0.68, 0.52, 0x7a5530, 1);
        g.rect(x + 0.16, cy - 0.04, 0.68, 0.08).fill(0x3f4448);
        g.rect(cx - 0.05, cy - 0.06, 0.1, 0.12).fill(0xd9b36a);
        return true;
      case 'sarcophagus':
        block(x + 0.08, y + 0.08, w - 0.16, h - 0.16, 0xb8b2a6, 1.4);
        // The figure carved on the lid.
        ball(h > w ? cx : x + 0.3, h > w ? y + 0.3 : cy, 0.11, 0xcfc8ba, 0);
        g.roundRect(h > w ? cx - 0.14 : x + 0.45, h > w ? y + 0.45 : cy - 0.14, h > w ? 0.28 : w - 0.65, h > w ? h - 0.65 : 0.28, 0.08).fill({ color: 0xcfc8ba, alpha: 0.85 });
        return true;
      case 'statue':
        block(x + 0.1, y + 0.1, w - 0.2, h - 0.2, 0x8a857a, 1);
        ball(cx, cy, 0.24, 0xb8b2a6, 2.2);
        return true;
      case 'pillar':
        ball(cx, cy, Math.min(w, h) * 0.42, 0xa8a296, 2.6);
        return true;
      case 'bookshelf': {
        block(x + 0.1, y + 0.1, w - 0.2, h - 0.2, 0x5e4028, 2);
        const long = h > w;
        const n = 6;
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          const c = [0x7f1d1d, 0x1e3a5f, 0x3f5f2a, 0x7a5530][k % 4];
          if (long) g.rect(x + 0.2, y + 0.15 + t * (h - 0.4), w - 0.4, (h - 0.4) / n - 0.03).fill(c);
          else g.rect(x + 0.15 + t * (w - 0.4), y + 0.2, (w - 0.4) / n - 0.03, h - 0.4).fill(c);
        }
        return true;
      }
      case 'rug':
        g.rect(x + 0.1, y + 0.1, w - 0.2, h - 0.2).fill({ color: 0x6b2a2a, alpha: 0.75 }).stroke({ width: 0.05, color: 0xb08a4a, alpha: 0.7 });
        g.rect(x + 0.3, y + 0.3, w - 0.6, h - 0.6).stroke({ width: 0.03, color: 0xb08a4a, alpha: 0.5 });
        return true;
      case 'table':
        block(x + 0.1, y + 0.1, w - 0.2, h - 0.2, 0x7a5530, 1.2);
        return true;
      case 'crate':
        block(x + 0.12, y + 0.12, 0.76, 0.76, 0x9a7a4e, 1.2);
        g.moveTo(x + 0.14, y + 0.14).lineTo(x + 0.86, y + 0.86).moveTo(x + 0.86, y + 0.14).lineTo(x + 0.14, y + 0.86).stroke({ width: 0.04, color: 0x5e4028, alpha: 0.7 });
        return true;
      case 'barrel':
        ball(cx, cy, 0.36, 0x7a5530, 1.2);
        g.circle(cx, cy, 0.24).stroke({ width: 0.035, color: 0x3f4448, alpha: 0.8 });
        return true;
      case 'weapon_rack':
        block(x + 0.15, y + 0.3, 0.7, 0.4, 0x5e4028, 1.6);
        for (const t of [0.3, 0.5, 0.7]) g.moveTo(x + t, y + 0.18).lineTo(x + t, y + 0.82);
        g.stroke({ width: 0.035, color: 0x9ca3af });
        return true;
      case 'cage':
        shadow(cx, cy, Math.min(w, h) * 0.45, 1.6);
        g.rect(x + 0.1, y + 0.1, w - 0.2, h - 0.2).fill({ color: 0x1e1a16, alpha: 0.35 }).stroke({ width: 0.06, color: 0x55524d });
        for (let k = 1; k < w * 3; k++) g.moveTo(x + 0.1 + (k / (w * 3)) * (w - 0.2), y + 0.1).lineTo(x + 0.1 + (k / (w * 3)) * (w - 0.2), y + h - 0.1);
        g.stroke({ width: 0.035, color: 0x8a867e });
        return true;
      case 'rack':
        block(x + 0.15, y + 0.1, w - 0.3, h - 0.2, 0x6e4a2c, 1);
        g.circle(cx, y + 0.25, 0.08).circle(cx, y + h - 0.25, 0.08).fill(0x3f4448);
        return true;
      case 'altar':
        block(x + 0.08, y + 0.12, w - 0.16, h - 0.24, 0xc4bcae, 1.6);
        g.rect(cx - 0.2, cy - 0.08, 0.4, 0.16).fill({ color: 0x7f1d1d, alpha: 0.7 });
        return true;
      default:
        return false;
    }
  }

  levelInfo(): { name: string; z: number; way?: string }[] {
    return this.shown.levels.map((l: InteriorLevel, li) => ({ name: this.levelName(li), z: l.z, ...this.levelWay(l) }));
  }

  /** A site's name for the ways to it: as renamed, else as `ways` has it. */
  static siteName(id: string): string | undefined {
    return InteriorLayer.names[id] ?? InteriorLayer.ways[id];
  }

  /** The items that are ways to another named kind of site: in a building, down to a site underground
   * (`u:`); underground, back up to a building (`b:`). */
  private wayItems: Map<InteriorItem, number> | null = null;

  private isWay(f: InteriorItem): boolean {
    return this.wayScale(f) > 0;
  }

  /** How much bigger a way is drawn (0: not a way): less unless its eight neighbours are floor of its room. */
  private wayScale(f: InteriorItem): number {
    if (!this.wayItems) {
      this.wayItems = new Map();
      const { nx, ny } = this.shown;
      const to = this.underground ? 'b:' : 'u:';
      for (const lv of this.shown.levels) {
        for (const k of lv.links ?? []) {
          // (Paired exits put down by hand are drawn as their own way, labelled `linkText`.)
          if (!k.to.startsWith(to) || k.far) continue;
          const f = lv.furniture.find((f) => f.x === k.x && f.y === k.y && f.w === 1 && f.h === 1);
          if (!f) continue;
          const room = lv.cells[f.y * nx + f.x];
          let open = true;
          for (let j = f.y - 1; j <= f.y + 1; j++) for (let i = f.x - 1; i <= f.x + 1; i++) open &&= i >= 0 && j >= 0 && i < nx && j < ny && lv.cells[j * nx + i] === room;
          // (Another way on the next square, in a cellar too small to part them: each keeps to its own.)
          const beside = lv.links!.some((o) => (o.x !== k.x || o.y !== k.y) && Math.abs(o.x - k.x) <= 1 && Math.abs(o.y - k.y) <= 1);
          this.wayItems.set(f, beside ? 1 : open ? WAY_SCALE : WAY_SCALE_TIGHT);
        }
      }
    }
    return this.wayItems.get(f) ?? 0;
  }

  /** A paired exit's label ("Ladder to the Sewers of Waterdeep"): its own name or way, to the far
   * site as renamed, or to the far level when both ends are in this site. */
  linkText(k: LevelLink): string {
    const far = k.far!;
    const to = k.to === this.shown.id ? this.levelName(far.level) : (InteriorLayer.names[k.to] ?? far.name);
    return `${cap(far.label || far.way)} to ${to}`;
  }

  /** Whether stairs put down as a paired exit go up: into a building's cellar, or to a higher level
   * of this site (else down). */
  private linkUp(f: InteriorItem): boolean {
    // (The level the item is on, not the one in view: levels are drawn ahead too.)
    const li = this.shown.levels.findIndex((l) => l.furniture.includes(f));
    const k = this.shown.levels[li]?.links?.find((k) => k.far && k.x === f.x && k.y === f.y);
    if (!k?.far) return false;
    return k.to.startsWith('b:') || (k.to === this.shown.id && k.far.level > li);
  }

  /** A paired exit put down by hand (`link`, its way the variant): drawn as the way it goes. */
  private drawLink(g: Graphics, f: InteriorItem) {
    const way = LINK_WAYS[f.variant ?? 0] ?? 'stairs';
    const [cx, cy] = [f.x + 0.5, f.y + 0.5];
    const plain = { ...f, w: 1, h: 1 };
    if (way === 'ladder') sprites().drawUnderProp(g, { ...plain, kind: 'ladder' }, this.light, 0, [0, -1]);
    else if (way === 'passage') sprites().drawUnderProp(g, { ...plain, kind: 'tunnel' }, this.light, 0, [0, -1]);
    else if (way === 'trapdoor') sprites().drawFurniture(g, { ...plain, kind: 'trapdoor' }, this.light, 0);
    else if (way === 'rope') {
      // A dark shaft with a coil of rope at its lip, the rope running down into it.
      g.circle(cx, cy, 0.36).fill(0x1e1a16).stroke({ width: 0.06, color: INK });
      g.circle(cx + 0.18, cy - 0.18, 0.17).fill(0xb48a52).stroke({ width: 0.05, color: INK });
      g.circle(cx + 0.18, cy - 0.18, 0.09).stroke({ width: 0.04, color: 0x7a5a32 });
      g.moveTo(cx + 0.06, cy - 0.1).quadraticCurveTo(cx - 0.05, cy, cx - 0.02, cy + 0.2).stroke({ width: 0.07, color: 0xb48a52, cap: 'round' });
    } else if (way === 'portal') {
      // A ring of light on the floor.
      g.circle(cx, cy, 0.42).fill({ color: 0x6d4fc4, alpha: 0.3 }).stroke({ width: 0.06, color: INK });
      g.circle(cx, cy, 0.31).stroke({ width: 0.08, color: 0xb9a2ff });
      g.circle(cx, cy, 0.15).fill({ color: 0xeee6ff, alpha: 0.85 });
    } else sprites().drawUnderProp(g, { ...plain, kind: this.linkUp(f) ? 'up' : 'down' }, this.light, 0, [0, -1]);
  }

  /** The link of way item `f` on level `lv`. */
  private wayLink(lv: InteriorLevel, f: InteriorItem) {
    return lv.links?.find((k) => k.x === f.x && k.y === f.y);
  }

  /** The way item drawn over grid point (gx, gy) on `lv` (it is drawn bigger than its square), if any. */
  private wayNear(lv: InteriorLevel, gx: number, gy: number): InteriorItem | undefined {
    return lv.furniture.find((f) => Math.abs(gx - f.x - 0.5) < this.wayScale(f) / 2 && Math.abs(gy - f.y - 0.5) < this.wayScale(f) / 2);
  }

  /** Draw a way to another site bigger than its square, about its middle: a cellar's stairs down as the
   * underground stairs down (framed, steps and arrow), a dungeon's way up to a cellar as the stairs up, the rest as
   * they are; the arrow toned (`wayArrow`). False for other items. */
  private drawingWay = false;

  private drawWay(g: Graphics, f: InteriorItem): boolean {
    if (this.drawingWay || !this.isWay(f)) return false;
    const [cx, cy] = [f.x + 0.5, f.y + 0.5];
    this.drawingWay = true;
    // (Bigger about its middle, and turned by quarters so its arrow runs as near the screen's up and down as it can.)
    const [q, k] = [this.wayTurn(), this.wayScale(f)];
    const [cos, sin] = [[1, 0], [0, 1], [-1, 0], [0, -1]][q];
    const [a, b, c, d] = [k * cos, k * sin, -k * sin, k * cos];
    g.save().setTransform(a, b, c, d, cx - (a * cx + c * cy), cy - (b * cx + d * cy));
    try {
      if (f.kind === 'link_down' && !this.underground) sprites().drawUnderProp(g, { ...f, kind: 'down' }, this.light, this.lookOf(f), [0, -1]);
      // (The way back up into a cellar as the stone stairs up, not the way out to daylight: as plain to see as the way down.)
      else if (f.kind === 'exit' && this.underground) sprites().drawUnderProp(g, { ...f, kind: 'up' }, this.light, this.lookOf(f), [0, -1]);
      else this.drawItem(g, f);
      this.wayArrow(g, f);
    } finally {
      g.restore();
      this.drawingWay = false;
    }
    return true;
  }

  /** A way's arrow over its drawing's own pale one: a darker warm tan with a thin ink outline, pointing the way you go (a
   * way down's along its square's y, down its steps; a way up's against it, up them; `wayTurn` brings that y to the
   * screen's down). None on a trapdoor (none drawn). */
  private wayArrow(g: Graphics, f: InteriorItem) {
    const down = f.kind === 'link_down' || f.kind === 'down';
    if (!down && f.kind !== 'exit' && f.kind !== 'up') return;
    const { x, y } = f;
    const [t0, t1, head, tip] = down ? [0.26, 0.66, 0.54, 0.68] : [0.72, 0.3, 0.42, 0.28];
    for (const [w, color] of [[0.096, INK], [0.06, WAY_ARROW]]) {
      g.moveTo(x + 0.5, y + t0).lineTo(x + 0.5, y + t1).moveTo(x + 0.38, y + head).lineTo(x + 0.5, y + tip).lineTo(x + 0.62, y + head);
      g.stroke({ width: w, color, cap: 'round', join: 'round' });
    }
  }

  /** Labels for the ways to other sites on `lv` ("Down to Undermountain", "Up to The Lucky Shield", "Up to Pendor Castle") and, in a
   * cellar with such a way, for its stairs up ("Up to the ground floor"), so the two read apart; each with the
   * squares its drawing covers. `marks`: every way, link and stair block drawn on `lv`, for the labels to keep
   * nearer their own. Placed each frame by `placeWays`. */
  private waySpots: { text: Text; rect: number[] }[] = [];
  private wayMarks: number[][] = [];

  private wayLabels(lv: InteriorLevel) {
    this.waySpots = [];
    this.wayMarks = [];
    const style = new TextStyle({ fontFamily: ['Palatino Linotype', 'Georgia', 'serif'], fontSize: 12, fontWeight: 'bold', fill: '#fde68a', stroke: { color: '#2a1f14', width: 3, join: 'round' } });
    const add = (text: string, rect: number[]) => {
      const t = new Text({ text, style, anchor: 0.5, resolution: 2 });
      this.labels.addChild(t);
      this.waySpots.push({ text: t, rect });
    };
    for (const f of lv.furniture) {
      if (!this.isWay(f)) continue;
      const link = this.wayLink(lv, f);
      const named = link && InteriorLayer.siteName(link.to);
      const h = this.wayScale(f) / 2;
      add(named ? `${this.underground ? 'Up' : 'Down'} to ${named}` : cap(f.name), [f.x + 0.5 - h, f.y + 0.5 - h, f.x + 0.5 + h, f.y + 0.5 + h]);
    }
    const ways = this.waySpots.length;
    // The stairs out of a site underground, up to the place it lies beneath.
    if (/^u:/.test(this.shown.id)) {
      const top = InteriorLayer.tops[this.shown.id];
      for (const f of lv.furniture) {
        if (f.kind !== 'exit' || lv.links?.some((k) => k.x === f.x && k.y === f.y) || (this.style.player && this.hiddenHazard(f, this.level))) continue;
        add(`Up to ${top ? (InteriorLayer.names[top.id] ?? top.name) : 'the surface'}`, [f.x, f.y, f.x + f.w, f.y + f.h]);
      }
    }
    // (Not a hidden stair the players haven't found.)
    const unfound = (k: LevelLink) => this.style.player && lv.furniture.some((f) => f.x === k.x && f.y === k.y && this.hiddenHazard(f, this.level));
    for (const k of lv.links ?? []) if (k.far && !unfound(k)) add(this.linkText(k), [k.x, k.y, k.x + 1, k.y + 1]);
    for (const k of lv.links ?? []) if (!this.waySpots.some((w) => w.rect[0] < k.x + 0.5 && k.x + 0.5 < w.rect[2] && w.rect[1] < k.y + 0.5 && k.y + 0.5 < w.rect[3])) this.wayMarks.push([k.x, k.y, k.x + 1, k.y + 1]);
    const [sx, sy, sw, sh] = this.shown.stairs;
    if (!lv.has_stairs || this.underground) return;
    const above = this.shown.levels[this.level + 1];
    if (ways && lv.z < 0 && above?.has_stairs) add(above.z === 0 ? 'Up to the ground floor' : `Up to ${this.levelName(this.level + 1)}`, [sx, sy, sx + sw, sy + sh]);
    else this.wayMarks.push([sx, sy, sx + sw, sy + sh]);
  }

  /** Each way's label against its drawing on screen (below, else above, right or left: the first side nearer its
   * own drawing than any other way, link or stair block, with room to spare), shown once its squares are big
   * enough to see; a room's label that would sit on the drawing or that label moves to the drawing's other side. */
  private placeWays(cam: Camera, s: number) {
    // (Worked out on the screen as seen, the view turned or not: the labels' layer turns with the view.)
    const [c, n] = [Math.cos(cam.turn), Math.sin(cam.turn)];
    const seen = (x: number, y: number): [number, number] => [x * c - y * n, x * n + y * c];
    const back = (x: number, y: number): [number, number] => [x * c + y * n, -x * n + y * c];
    const box = (x: number, y: number, hw: number, hh: number) => [x - hw, y - hh, x + hw, y + hh];
    const hits = (p: number[], q: number[]) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
    const gap = (p: number[], q: number[]) => Math.hypot(Math.max(0, q[0] - p[2], p[0] - q[2]), Math.max(0, q[1] - p[3], p[1] - q[3]));
    // (A drawing's squares as a box on the screen.)
    const onScreen = (r: number[]) => {
      const pts = [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]].map(([x, y]) => seen(...cam.worldToScreen(...this.toWorld(x, y))));
      return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
    };
    const drawn = this.waySpots.map((w) => onScreen(w.rect));
    const marks = [...drawn, ...this.wayMarks.map(onScreen)];
    const placed: number[][] = [];
    this.waySpots.forEach((w, i) => {
      const t = w.text;
      t.rotation = -cam.turn;
      t.visible = s > 16;
      if (!t.visible) return;
      const own = drawn[i];
      const others = marks.filter((_, j) => j !== i);
      const [hw, hh, pad] = [t.width / 2, t.height / 2, 3];
      const [mx, my] = [(own[0] + own[2]) / 2, (own[1] + own[3]) / 2];
      const sides = [[mx, own[3] + pad + hh], [mx, own[1] - pad - hh], [own[2] + pad + hw, my], [own[0] - pad - hw, my]];
      const rated = sides.map(([x, y], side) => {
        const lb = box(x, y, hw, hh);
        const mine = gap([x, y, x, y], own);
        const theirs = Math.min(Infinity, ...others.map((o) => gap([x, y, x, y], o)));
        const room = Math.min(Infinity, ...[...others, ...placed].map((o) => gap(lb, o)));
        return { x, y, side, lb, ok: theirs > mine && room > 0, room, lead: theirs - mine };
      });
      const ok = rated.filter((r) => r.ok);
      const pick = ok.find((r) => r.room >= t.height) ?? ok.sort((a, b) => b.room - a.room)[0] ?? rated.sort((a, b) => b.lead - a.lead)[0];
      // (No side free in a small cellar: past the label it would sit on, a line up or down.)
      for (const p of placed) {
        if (!hits(pick.lb, p)) continue;
        pick.y = pick.y >= (p[1] + p[3]) / 2 ? p[3] + hh + 1 : p[1] - hh - 1;
        pick.lb = box(pick.x, pick.y, hw, hh);
      }
      t.position.set(...back(pick.x, pick.y));
      placed.push(pick.lb);
      // (A room's label on the drawing or its label: to the drawing's other side.)
      const [ox, oy] = sides[pick.side ^ 1];
      for (const l of this.labelSpots) {
        const lt = l.text;
        if (!lt.visible) continue;
        const [lx, ly] = seen(lt.x, lt.y);
        if (![own, pick.lb].some((m) => hits(m, box(lx, ly, lt.width / 2 + 4, lt.height / 2 + 2)))) continue;
        const [ax, ay] = pick.side < 2 ? [ox, oy + (pick.side === 0 ? -1 : 1) * (lt.height / 2 - hh)] : [ox + (pick.side === 2 ? -1 : 1) * (lt.width / 2 - hw), oy];
        lt.position.set(...back(ax, ay));
      }
    });
  }

  /** Quarter turns (0-3) that bring a way's drawn arrow (along its square's y) nearest the screen's up and down
   * (the world's y), with the view not turned. */
  private wayTurn(): number {
    const it = this.shown;
    const q = Math.round(Math.atan2(-it.axis[1], it.across[1]) / (Math.PI / 2));
    return ((q % 4) + 4) % 4;
  }

  /** The way to another site on level `l`, for the level picker ("up to The Lucky Shield"). */
  private levelWay(l: InteriorLevel): { way?: string } {
    const to = this.underground ? 'b:' : 'u:';
    const k = l.links?.find((k) => k.to.startsWith(to) && InteriorLayer.siteName(k.to));
    return k ? { way: `${this.underground ? 'up' : 'down'} to ${InteriorLayer.siteName(k.to)}` } : {};
  }

  /** A level's name, as renamed (`l:<site>:<level>`). */
  levelName(li: number): string {
    return InteriorLayer.names[`l:${this.shown.id}:${li}`] ?? this.shown.levels[li].name;
  }

  /** A room's name, as renamed (`r:<site>:<level>:<room>`), else what it is. */
  /** The name of the room under a world point on this level, if any. */
  roomNameAt(wx: number, wy: number): string | undefined {
    const r = this.roomAt(wx, wy);
    return r ? this.roomName(this.level, Number(r.slice(r.lastIndexOf(':') + 1))) : undefined;
  }

  roomName(li: number, ri: number): string {
    return InteriorLayer.names[`r:${this.shown.id}:${li}:${ri}`] ?? plainName(this.shown.levels[li].rooms[ri].kind);
  }
}
