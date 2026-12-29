// Battlemap tier: painterly ground, objects and atmosphere for finest-level tiles, faded in
// over the ink map as the 5-ft grid becomes legible. Chunks arrive from the generator
// workers already decoded (`gen/battlePrep.ts`), so building one here only creates GPU objects.
import {
  BufferImageSource,
  Container,
  RenderTexture,
  Geometry,
  Graphics,
  GlProgram,
  Mesh,
  Particle,
  ParticleContainer,
  Shader,
  Sprite,
  Texture,
  UniformGroup,
  type Renderer,
} from 'pixi.js';
import { plainName } from './plainNames';
import { builtinKind, builtSquare, fromHalf, HS, kindRules, LS, prepareChunk, RIM, SPRITE_KIND, SQ, toHalf, WS, type ChunkSprite, type PreparedChunk, type Shape } from '../gen/battlePrep';
import type { KindInfo } from '../gen/client';
import type { Geom, Placed, Rect, SpriteMeta, WantTile } from '../gen/protocol';
import { dmOnlyHazard, UNKNOWN, type TacticalGrid } from '../play/vision';
import { hazardKey } from '../play/state';
import { Edited } from './TileLayer';
import { DRAWN_R, looks, PX, TREE_KINDS, UPRIGHT_FOOT, type Atlas } from './atlas';
import { sprites } from './spriteCode';
import type { AtlasBuild } from './atlas/build';
import { type BridgeGround, deckGrid, drawDeck, drawFerry, drawFord, drawRoadBridge } from './bridges';
import { BARN, boundAt, boundPieces, isBound, SAILS } from './countryside';
import { drawBreakwaterArmour, drawCog, drawLantern, drawQuayCoping } from './harbourShapes';
import { caveScale, drawCaveMark, drawFall, drawFallCave, drawFallCaveThrough, mistScale, sheetRun } from './fallShapes';
import { ARENA_PIECE, type GenFall } from '../gen/protocol';
import { arenaPieceAt, arenaPieces, sandGrid } from './interior/arena';
import { drawBastion, drawDitchBank, drawDrawbridge, drawDrawbridgeSill, drawGravelWalk, drawRaisedDrawbridge, topGrid } from './walls';
import { customReady, customTexture, onLoaded } from './customAtlas';
import { noiseSource } from './noise';
import { SQUARE_FT } from './scale';
import { drawStoneStairs } from './battlemap/stonestairs';
import { bridgeCells, bridgeKey, drawDais, drawStructures } from './battlemap/structures';
import { NATURAL, groundColour, stoneTone, type PlazaGround } from './battlemap/plaza';
import { drawBattlements } from './battlemap/keeps';
import { sheetFor, thumbSheet, type ThumbSheet } from './thumbs';
import type { Camera } from './camera';
import atmoFragment from './shaders/atmosphere.frag?raw';
import colorMeshFragment from './shaders/colormesh.frag?raw';
import colorMeshVertex from './shaders/colormesh.vert?raw';
import groundSource from './shaders/ground.frag?raw';
import { liftTables } from './shaderTables';
import vertex from './shaders/terrain.vert?raw';

const CHUNK_CAP = 24;
/** Battlemap fades in between these ft-per-pixel values (5-ft square ≈ 8 px → 12 px). Opaque well before a 16 px
 * square (0.3125 ft/px, two zoom steps out from the table's 64 px): held there a little short of opaque, the
 * tiles under it were a second full-screen pass every frame. */
const FADE_START = 0.62;
const FADE_END = 0.4;
/** How far into that fade (0-1) the objects are already opaque. */
const OBJECTS_OPAQUE_AT = 0.3;
/** Chunks are requested a little before they fade in. */
const REQUEST_BELOW = 1.2;

interface ChunkView {
  id: string;
  /** Its place in the order chunks were made (`made`). */
  n: number;
  /** The edits epoch it was made with. */
  epoch: number;
  x: number;
  y: number;
  /** One holder per draw layer (ground, low, shadows, tall, atmosphere), same transform. */
  parts: Container[];
  ground: Mesh<Geometry, Shader>;
  uniforms: UniformGroup;
  textures: Texture[];
  /** Its heights texture: what it was made with (half floats less `base`), and while the ground
   * is previewed there (`previewGround`), the copy shown instead. */
  hSrc: BufferImageSource;
  hdata: Uint16Array;
  base: number;
  shown: { data: Uint16Array; dirty: boolean } | null;
  /** The roof mesh's vertex buffers (a mesh does not free its geometry). */
  roofGeometry: Geometry | null;
  /** The ground's geometry with what the roofs hide left out (null: whole). */
  groundGeometry: Geometry | null;
  roofMesh: Mesh<Geometry, Shader> | null;
  /** Battlemented and leaded roofs (keeps, castle ranges, towers' flats): hidden with the roof mesh. */
  battleRoofs: Graphics;
  /** What stands in an arena on it (`arenaPieces`), over every chunk's roofs: hidden with them. */
  arena: Container[];
  /** The grids over bridge and pier decks, wall walks, tower tops and gravel walks, shown and hidden
   * with the ground's. */
  grids: Graphics[];
  /** Bridge and pier decks (and their grid): opaque whenever the ground is drawn. */
  decks: Container;
  atmo: Mesh<Geometry, Shader> | null;
  atmoUniforms: UniformGroup | null;
  atmosphere: number;
  /** The waterfalls drawn on it (`fallChunks`: ids, sorted, comma-joined), and the hidden caves
   * behind them. */
  falls: string;
  /** The players' window: the hidden hazards on it (`hazardKey`s) and those of them drawn, found
   * (comma-joined), so a change to the found ones builds it again (`refreshHazards`). */
  hazards: string[] | null;
  hazardsShown: string;
  /** One Graphics per cave, its `label` the cave's site (shown per `caveShown`): its mouth under
   * the sheet; `cavesThrough` the same over it (its dim shape seen through the water). */
  caves: Container | null;
  cavesThrough: Container | null;
  /** The DM's marks round the caves (shown with `showSecretCaves` only). */
  caveMarks: Container | null;
  /** Its trees (the canopy toggle, `setCanopy`): each one's particle with its crown and trunk-only frames, their
   * drop shadows with their alpha, and the containers holding them (re-uploaded once a toggle). */
  trees: { tall: ParticleContainer; shadows: ParticleContainer; crowns: [Particle, Texture, Texture][]; shade: [Particle, number][] } | null;
  lastUsed: number;
  /** Tactical data kept for inspection (HUD, play mode). */
  objects: number;
  /** Per square: surface, edges, tier, building (the ground texture's data). */
  data: Uint8Array;
  /** Per square: play mode's flags (`play/vision`), from the worker. */
  flags: Uint8Array;
  tier: Int16Array;
  surface: Uint8Array;
  heights: Float32Array;
  /** `PreppedChunk.stand`. */
  stand: Float32Array | null;
  /** Per square: height (ft) of what stands on the drawn ground, and its `URBAN_*` kind. */
  raised: Uint8Array | null;
  sea: number;
  objs: ChunkObject[];
  /** v63 countryside: its hedgerows, dry-stone walls and fences (`countryside.ts`), for inspection. */
  bounds: Shape[];
  /** Uploaded sprites its objects use. */
  sprites: ChunkSprite[];
  /** Its castles' drawbridges: the deck with its grid (lowered) and the stub at the gate (raised),
   * shown by play's door state (`raisedOf`). */
  bridges: { key: string; deck: Container; stub: Graphics }[];
  /** Its squares' play flags as they came, where a raised drawbridge changed them. */
  bridgeOrig: Map<number, number> | null;
  /** What it was built from, kept while a sprite's picture is loading (to build it again). */
  prepared: PreparedChunk | null;
}

/** An object as a chunk holds it (squares within the chunk). */
interface ChunkObject {
  kind: number;
  variant: number;
  x: number;
  y: number;
  rot: number;
  scale: number;
  /** Drawn at `rot` (`Placed.turned`). */
  turned: boolean;
}

/** The object under a point (`objectAt`): its kind (built-in id, or `s:<asset>`), centre (world ft)
 * and look. */
export interface ObjectHit {
  kind: number | string;
  x: number;
  y: number;
  variant: number;
  rot: number;
  scale: number;
  turned: boolean;
}

export interface SquareInfo {
  elevationFt: number;
  tier: number;
  surface: string;
  object: { name: string; cover: string; notes: string } | null;
}

const SURFACES = [
  'grass',
  'forest floor',
  'dry grass',
  'sand',
  'snow',
  'rock',
  'mud',
  'ash',
  'salt crust',
  'dirt',
  'shallow water',
  'deep water (swim)',
  'lava',
  'ice',
  "king's road (cobbles)",
  'road',
  'bridge deck',
  'building',
  'field (crops)',
  'stairs',
  'gravel path',
  'tundra grass',
  'scorched rock',
];
/**
 * What a dais or fountain (`s`, shape kind 5) stands on: the town's stone tone, the surface at its foot (the
 * commonest round it just outside its rim) and the land's own ground about the square (the commonest natural
 * surface in rings out to 20 squares; -1 if the chunk is all paving there).
 */
function plazaGround(c: PreparedChunk, s: Shape, cx: number, cy: number): PlazaGround {
  const [x, y] = [s.pts[0] / PX, s.pts[1] / PX];
  const r = Math.hypot(s.pts[2] - s.pts[0], s.pts[3] - s.pts[1]) / PX;
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= SQ || j >= SQ ? -1 : c.surface[j * SQ + i]);
  const commonest = (d0: number, d1: number, ok: (v: number) => boolean, share = 0) => {
    const n = new Map<number, number>();
    let all = 0;
    for (let d = d0; d <= d1; d += 2)
      for (let k = 0; k < 24; k++) {
        const t = (k / 24) * Math.PI * 2;
        const v = at(Math.floor(x + Math.cos(t) * d), Math.floor(y + Math.sin(t) * d));
        if (v >= 0) all++;
        if (v >= 0 && ok(v)) n.set(v, (n.get(v) ?? 0) + 1);
      }
    let [best, most] = [-1, 0];
    for (const [v, m] of n) if (m > most) [best, most] = [v, m];
    // (A share of every sampled square, not just the natural ones: lane mud and gardens don't make a biome.)
    return most > 0 && most >= share * all ? best : -1;
  };
  const foot = commonest(r + 0.7, r + 0.7, (v) => v !== 17);
  return { tone: stoneTone(c.stone), foot: foot >= 0 ? foot : 14, nature: commonest(r + 2, r + 20, (v) => NATURAL.has(v), 0.55), wx: cx * SQ * PX, wy: cy * SQ * PX };
}

/**
 * What a bridge, pier or ford (`s`) stands on, for its shadow, stone and landings: the town's stone tone, the commonest
 * water surface and the commonest dry natural/road surface in its bounding box and a little round it (chunk squares),
 * and whether a point (chunk px) is dry ground (-1 off the chunk counts as wet: no landing there).
 */
function bridgeGround(c: PreparedChunk, s: Shape): BridgeGround {
  const WATER = [0x4d8085, 0x264a61];
  const n = s.pts.length >> 1;
  const surf = (i: number, j: number) => (i < 0 || j < 0 || i >= SQ || j >= SQ ? -1 : c.surface[j * SQ + i]);
  const wet = (v: number) => v === 10 || v === 11;
  let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
  for (let k = 0; k < n; k++) [x0, y0, x1, y1] = [Math.min(x0, s.pts[k * 2] / PX), Math.min(y0, s.pts[k * 2 + 1] / PX), Math.max(x1, s.pts[k * 2] / PX), Math.max(y1, s.pts[k * 2 + 1] / PX)];
  const nw = new Map<number, number>();
  const nl = new Map<number, number>();
  for (let j = Math.floor(y0) - 3; j <= Math.ceil(y1) + 3; j += 2)
    for (let i = Math.floor(x0) - 3; i <= Math.ceil(x1) + 3; i += 2) {
      const v = surf(i, j);
      if (v < 0 || v === 16) continue;
      const m = wet(v) ? nw : nl;
      m.set(v, (m.get(v) ?? 0) + 1);
    }
  const top = (m: Map<number, number>, d: number) => [...m].reduce((b, e) => (e[1] > b[1] ? e : b), [d, 0])[0];
  const tone = stoneTone(c.stone);
  return {
    tone,
    water: WATER[top(nw, 10) === 11 ? 1 : 0],
    land: groundColour(top(nl, 14), tone),
    dry: (x, y) => {
      const v = surf(Math.floor(x / PX), Math.floor(y / PX));
      return v >= 0 && !wet(v);
    },
  };
}

/** The most flights of steps' axes one chunk's ground draws treads for (`ground.frag`; `battlemap::MAX_STAIR_AXES`). */
const STAIR_AXES = 64;
let noStairsGroup: UniformGroup | null = null;
/** The treads of a chunk with no steps: one static group for them all, so the 2 KB array is not
 * sent with every such chunk's draw (Pixi sends a non-static array uniform each time). What it holds
 * is never read: `uStairN` 0 stops the ground's loop before it. */
function noStairs(): UniformGroup {
  return (noStairsGroup ??= new UniformGroup({ uStairs: { value: new Float32Array(STAIR_AXES * 8), type: 'vec4<f32>', size: STAIR_AXES * 2 } }, { isStatic: true }));
}
/** `URBAN_*` kinds that stand on the ground (battlemap.rs), as hover labels. */
const RAISED: Record<number, string> = { 6: 'bridge deck', 7: 'wall walk', 8: 'tower top' };

const COVER = ['no cover', 'half cover', 'three-quarters cover', 'total cover'];

/** Draw layers across all chunks: objects overhanging a chunk edge must not be painted over
 * by the neighbouring chunk's ground. */
const LAYERS = 5;

export class BattlemapLayer {
  readonly container = new Container();
  private readonly layers: Container[] = Array.from({ length: LAYERS }, () => new Container());
  readonly frame = new UniformGroup({
    uTime: { value: 0, type: 'f32' },
    uGrid: { value: 1, type: 'f32' },
  });
  /** The roof patterns' scale (`colormesh.frag`: their detail fades out under ~3 px). */
  private readonly roofFrame = new UniformGroup({ uPxPerSq: { value: 16, type: 'f32' } });
  stats = { chunks: 0, alpha: 0 };
  /** How many chunks have been made (or remade) so far: play's sight looks again when it grows. */
  made = 0;
  /** The active craters (the overlay's `craters`, as `TileLayer.craters`): each chunk's ground draws
   *  the nearest one's lava lake and scorched ring smooth from its edge (`ground.frag`). */
  craters: number[][] = [];
  /** The world's waterfalls (`setFalls`): each chunk draws those whose lip lies in it. */
  private falls: GenFall[] = [];
  private secretCaves: boolean;
  /** Per cave (by site): shown although `showSecretCaves` is off (play mode: found by the players). */
  private caveShown: ((site: string) => boolean) | null = null;

  private readonly chunks = new Map<string, ChunkView>();
  private readonly received = new Map<string, { x: number; y: number; chunk: PreparedChunk; epoch: number }>();
  private readonly edited = new Edited();
  /** Uploaded sprites' names and rules (`Edits.sprites`). */
  sprites: Record<string, SpriteMeta> = {};
  /** Objects just put down, drawn over their chunk until it comes back with them. */
  private readonly previews = new Map<string, { holder: Container; epoch: number }>();
  /** What is in the hand (`setGhost`): its sprite, where it is (world ft) and its scale (atlas px). */
  private ghost: { sprite: Sprite; at: [number, number]; scale: number } | null = null;
  private readonly unlisten: () => void;
  /** A chunk being built a stage per frame (its parts are drawn once off screen as they are
   * made, so their uploads and tessellation don't all land in one frame). */
  private building: Generator<void, void, void> | null = null;
  private warmTarget: RenderTexture | null = null;
  private atlas: Atlas | null = null;
  private readonly groundProgram = plainGroundProgram;
  /** What the atmosphere's shader draws over the battlemap, from the weather (`WeatherLayer.groundKind`;
   * 0: nothing) and how strongly (0-1). The chunk's own `atmosphere` (the generator's pick for its biome,
   * before the weather) is no longer drawn. */
  weatherAtmo = { kind: 0, strength: 0 };
  private readonly atmoProgram = GlProgram.from({ vertex, fragment: atmoFragment, name: 'battle-atmo' });
  private readonly colorMeshProgram = GlProgram.from({ vertex: colorMeshVertex, fragment: colorMeshFragment, name: 'battle-roofs' });
  /** Its shader programs (compiled ahead: `precompile`). */
  get programs(): GlProgram[] {
    return [this.groundProgram, this.atmoProgram, this.colorMeshProgram];
  }
  private readonly quad = new Geometry({
    attributes: {
      aPosition: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
      aUV: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
    },
    indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });

  /** `player`: the players' window (hidden hazards are left out). */
  constructor(
    private readonly geom: Geom,
    private readonly renderer: Renderer,
    readonly catalog: KindInfo[],
    private readonly player = false,
  ) {
    this.secretCaves = !player;
    this.container.addChild(...this.layers);
    // A sprite's picture arrived: chunks built without it are built again.
    this.unlisten = onLoaded((asset) => {
      for (const c of this.chunks.values()) {
        if (c.prepared && c.sprites.some((s) => s.asset === asset) && !this.received.has(c.id)) this.received.set(c.id, { x: c.x, y: c.y, chunk: c.prepared, epoch: c.epoch });
      }
    });
  }

  /** The world's waterfalls: chunks built without the ones on them are built again. */
  setFalls(falls: GenFall[]) {
    this.falls = falls;
    const ts = this.geom.domain_ft / 2 ** this.geom.max_level;
    const ids = new Map<string, string[]>();
    for (const f of falls) {
      const [x0, y0, x1, y1] = fallChunks(f, ts);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) ids.set(`${x}/${y}`, [...(ids.get(`${x}/${y}`) ?? []), f.id]);
    }
    for (const c of this.chunks.values()) {
      if ((ids.get(c.id) ?? []).sort().join(',') !== c.falls && c.prepared && !this.received.has(c.id)) this.received.set(c.id, { x: c.x, y: c.y, chunk: c.prepared, epoch: c.epoch });
    }
  }

  /** Whether the hidden caves behind waterfalls are drawn: on for the DM, off by default in the
   * players' window (play mode turns it on as one is found). */
  get showSecretCaves(): boolean {
    return this.secretCaves;
  }
  set showSecretCaves(on: boolean) {
    this.secretCaves = on;
    this.applyCaves();
  }
  /** Which caves show one by one while `showSecretCaves` is off (null: none). */
  set secretCaveShown(fn: ((site: string) => boolean) | null) {
    this.caveShown = fn;
    this.applyCaves();
  }
  private applyCaves() {
    for (const c of this.chunks.values()) {
      for (const list of [c.caves, c.cavesThrough]) if (list) for (const g of list.children) g.visible = this.caveVisible(g.label);
      if (c.caveMarks) c.caveMarks.visible = this.secretCaves;
    }
  }
  private caveVisible(site: string | null): boolean {
    // (A cave without its site is the DM's only.)
    return this.secretCaves || (!!site && !!this.caveShown?.(site));
  }

  /** The waterfalls and caves on the chunks built (for checks). */
  get fallStats(): { falls: number; caves: number; cavesShown: number; secretCaves: boolean } {
    // (Each counted once, though drawn on every chunk it spans.)
    const [falls, caves, cavesShown] = [new Set<string>(), new Set<string>(), new Set<string>()];
    for (const c of this.chunks.values()) {
      for (const id of c.falls ? c.falls.split(',') : []) falls.add(id);
      for (const g of c.caves?.children ?? []) {
        caves.add(g.label || g.uid.toString());
        if (g.visible) cavesShown.add(g.label || g.uid.toString());
      }
    }
    return { falls: falls.size, caves: caves.size, cavesShown: cavesShown.size, secretCaves: this.secretCaves };
  }

  /** Draw objects just put down (world ft) over their chunks at once, until each chunk comes
   * back from the generators with them (`epoch`: the edit that put them there). */
  preview(objects: Placed[], epoch: number) {
    const atlas = this.atlas;
    if (!atlas) return;
    const ts = this.geom.domain_ft / 2 ** this.geom.max_level;
    for (const o of objects) {
      const [cx, cy] = [Math.floor(o.x / ts), Math.floor(o.y / ts)];
      const id = `${cx}/${cy}`;
      const look = this.objectLook(o);
      if (!look) continue;
      let p = this.previews.get(id);
      if (!p) {
        const holder = new Container();
        this.layers[3].addChild(holder);
        p = { holder, epoch };
        this.previews.set(id, p);
      }
      p.epoch = Math.max(p.epoch, epoch);
      const s = new Sprite(look.texture);
      s.anchor.set(0.5);
      s.position.set(((o.x - cx * ts) / SQUARE_FT) * PX, ((o.y - cy * ts) / SQUARE_FT) * PX);
      s.rotation = look.rotation;
      s.scale.set(look.scale);
      p.holder.addChild(s);
    }
  }

  /** How an object put down by hand is drawn: its picture, turn and scale (atlas px), or null
   * while its picture isn't there. */
  private objectLook(o: Placed): { texture: Texture; rotation: number; scale: number } | null {
    const atlas = (this.atlas ??= sharedAtlas(this.renderer, this.catalog));
    if (typeof o.kind === 'string') {
      const asset = o.kind.slice(2);
      const texture = customTexture(asset);
      if (!texture) return null;
      const size = this.sprites[asset]?.size ?? 1;
      return { texture, rotation: o.rot, scale: (size * PX * o.scale) / Math.max(texture.width, texture.height) };
    }
    const texture = atlas.frames[o.kind]?.[o.variant % looks(o.kind)];
    if (!texture) return null;
    return { texture, rotation: drawnRotation(builtinKind(this.catalog, o.kind), !!o.turned, o.rot), scale: o.scale };
  }

  /** What is in the hand, drawn where it would land (world ft): one sprite over the objects,
   * reddened where it can't go (`ok` false). Null takes it away. */
  setGhost(o: Placed | null, ok = true) {
    const look = o && this.objectLook(o);
    if (!o || !look) {
      if (this.ghost) this.ghost.sprite.visible = false;
      return;
    }
    if (!this.ghost) {
      const sprite = new Sprite(look.texture);
      sprite.anchor.set(0.5);
      this.ghost = { sprite, at: [o.x, o.y], scale: 1 };
    }
    const g = this.ghost;
    g.sprite.texture = look.texture;
    g.sprite.rotation = look.rotation;
    g.sprite.tint = ok ? 0xffffff : 0xff7a6a;
    g.sprite.alpha = ok ? 0.85 : 0.75;
    g.sprite.visible = true;
    g.scale = look.scale;
    g.at = [o.x, o.y];
    // Over the tall objects (chunks built since are added under it).
    if (this.layers[3].children[this.layers[3].children.length - 1] !== g.sprite) this.layers[3].addChild(g.sprite);
  }

  private dropPreview(id: string, epoch: number) {
    const p = this.previews.get(id);
    if (p && epoch >= p.epoch) {
      p.holder.destroy({ children: true });
      this.previews.delete(id);
    }
  }

  receive(level: number, x: number, y: number, chunk: PreparedChunk, epoch: number) {
    // One made before an edit here is dropped: a new one is on its way.
    if (level === this.geom.max_level && !this.stale(x, y, epoch)) this.received.set(`${x}/${y}`, { x, y, chunk, epoch });
  }

  /** Created sites changed within `rects`: chunks there are made again (and swapped in). */
  invalidate(rects: Rect[], epoch: number) {
    this.edited.add(rects, 0, epoch);
    for (const [id, r] of this.received) if (this.stale(r.x, r.y, r.epoch)) this.received.delete(id);
  }

  private stale(x: number, y: number, epoch: number): boolean {
    const L = this.geom.max_level;
    return this.edited.staleAt(L, x, y, this.geom.domain_ft / 2 ** L, epoch);
  }

  /**
   * Pay one-time costs up front (atlas drawing + upload, shader compilation) by rendering a
   * hidden sample chunk offscreen, instead of stalling the first time a battlemap appears.
   */
  warmup() {
    this.atlas ??= sharedAtlas(this.renderer, this.catalog);
    const n = SQ * SQ;
    const nh = HS * HS;
    // ..., one object, road halo and cover, buildings (one, for the roof shader).
    const buf = new ArrayBuffer(32 + nh * 8 + n * 4 + 20 + 2 * nh + n * 2 + 4 + 7 + 3 * 8);
    const dv = new DataView(buf);
    dv.setUint32(16, 1, true); // one object
    dv.setUint32(20, 1, true); // mist, to compile the atmosphere shader
    const o = 32 + nh * 8 + n * 4;
    dv.setUint16(o, 1, true);
    dv.setFloat32(o + 16, 1, true);
    const r = o + 20 + 2 * nh + n * 2;
    dv.setUint32(r, 1, true);
    // (Its header: corners, floors, roof, tower, material, shape, weathering; a triangle after it.)
    dv.setUint8(r + 4, 3);
    dv.setFloat32(r + 11 + 8, 1, true);
    dv.setFloat32(r + 11 + 16, 1, true);
    dv.setFloat32(r + 11 + 20, 1, true);
    // (All stages at once: nothing is on screen yet.)
    const steps = this.build('warmup', 0, 0, prepareChunk(buf, 0, 0, this.catalog), 0, 0);
    while (!steps.next().done);
    const c = this.chunks.get('warmup')!;
    const target = RenderTexture.create({ width: 16, height: 16 });
    for (const p of c.parts) this.renderer.render({ container: p, target });
    target.destroy(true);
    this.chunks.delete('warmup');
    this.destroyChunk(c);
  }

  /** Every built-in kind's picture (its first variant) on one sheet, keyed by kind id. */
  thumbs(): Promise<ThumbSheet> {
    return sheetFor(this.renderer, `battle:${this.catalog.map((k) => k.name).join('|')}`, () => {
      const atlas = (this.atlas ??= sharedAtlas(this.renderer, this.catalog));
      const tiles = this.catalog.flatMap((k) => (atlas.frames[k.id]?.[0] ? [{ key: String(k.id), node: new Sprite(atlas.frames[k.id][0]) }] : []));
      return thumbSheet(this.renderer, tiles);
    });
  }

  /** Whether the chunk under a world position is built (objects there can be seen and found). */
  loadedAt(wx: number, wy: number): boolean {
    const ts = this.geom.domain_ft / 2 ** this.geom.max_level;
    return this.chunks.has(`${Math.floor(wx / ts)}/${Math.floor(wy / ts)}`);
  }

  /** Whether a world position is under a roof (a building's or a tower's square, its chunk
   * loaded): an object put down there stands under it. */
  roofAt(wx: number, wy: number): boolean {
    const ts = this.geom.domain_ft / 2 ** this.geom.max_level;
    const cx = Math.floor(wx / ts);
    const cy = Math.floor(wy / ts);
    const c = this.chunks.get(`${cx}/${cy}`);
    if (!c) return false;
    const k = Math.floor((wy - cy * ts) / SQUARE_FT) * SQ + Math.floor((wx - cx * ts) / SQUARE_FT);
    if (k < 0 || k >= SQ * SQ) return false;
    return builtSquare(c.data, c.surface, k) || (!!c.raised && c.raised[k * 2] > 0 && c.raised[k * 2 + 1] === 8);
  }

  /** The object whose footprint holds a world position (the nearest centre), if its chunk is
   * loaded: its kind (built-in id, or `s:<asset>`), centre (world ft) and look. */
  objectAt(wx: number, wy: number): ObjectHit | null {
    const ts = this.geom.domain_ft / 2 ** this.geom.max_level;
    let best: ObjectHit | null = null;
    let bestD = Infinity;
    // Footprints reach over chunk edges (the widest about 2.5 squares from a centre): the
    // neighbours' too, where the point is that near one.
    const [cx0, cy0] = [Math.floor(wx / ts), Math.floor(wy / ts)];
    const near = 2.5 * SQUARE_FT;
    const [fx, fy] = [wx - cx0 * ts, wy - cy0 * ts];
    const [xa, xb] = [fx < near ? -1 : 0, fx > ts - near ? 1 : 0];
    const [ya, yb] = [fy < near ? -1 : 0, fy > ts - near ? 1 : 0];
    for (let cy = cy0 + ya; cy <= cy0 + yb; cy++) {
      for (let cx = cx0 + xa; cx <= cx0 + xb; cx++) {
        const c = this.chunks.get(`${cx}/${cy}`);
        if (!c) continue;
        const [sx, sy] = [(wx - cx * ts) / SQUARE_FT, (wy - cy * ts) / SQUARE_FT];
        for (const o of c.objs) {
          const inf = kindRules(o.kind, this.catalog, c.sprites);
          if (!inf) continue;
          const d = Math.hypot(o.x - sx, o.y - sy);
          if (d <= Math.max(0.5, inf.radius * o.scale) && d < bestD) {
            bestD = d;
            const kind = o.kind >= SPRITE_KIND ? `s:${c.sprites[o.kind - SPRITE_KIND].asset}` : o.kind;
            best = { kind, x: cx * ts + o.x * SQUARE_FT, y: cy * ts + o.y * SQUARE_FT, variant: o.variant, rot: o.rot, scale: o.scale, turned: o.turned };
          }
        }
      }
    }
    return best;
  }

  /** The town's stone tone at a square (global), the cobbles' tint there; plain where its chunk isn't loaded. */
  stoneAt(gx: number, gy: number): ArrayLike<number> {
    const c = this.chunks.get(`${Math.floor(gx / SQ)}/${Math.floor(gy / SQ)}`);
    return (c?.uniforms.uniforms.uStone as Float32Array | undefined) ?? [1, 1, 1];
  }

  /** A square's drawn ground and the water there (ft; global square), if its chunk is loaded. */
  groundAt(gx: number, gy: number): [number, number] | null {
    const [cx, cy] = [Math.floor(gx / SQ), Math.floor(gy / SQ)];
    const c = this.chunks.get(`${cx}/${cy}`);
    if (!c) return null;
    const k = (gy - cy * SQ + 1) * HS + gx - cx * SQ + 1;
    return [c.heights[k], fromHalf(c.hdata[k * 4 + 1]) + c.base];
  }

  /**
   * Show the ground of squares (global, an inclusive box) as it will be, before the chunks are
   * made again: `at` gives a square's height from its drawn height and water, or null to leave
   * it. Chunks show a copy of their heights (the halo rings too, so seams stay shut), uploaded
   * once a frame; a chunk made again shows its own.
   */
  previewGround(box: [number, number, number, number], at: (gx: number, gy: number, h: number, water: number) => number | null) {
    const [gx0, gy0, gx1, gy1] = box;
    for (let cy = Math.floor((gy0 - 1) / SQ); cy <= Math.floor((gy1 + 1) / SQ); cy++) {
      for (let cx = Math.floor((gx0 - 1) / SQ); cx <= Math.floor((gx1 + 1) / SQ); cx++) {
        const c = this.chunks.get(`${cx}/${cy}`);
        if (!c) continue;
        const [ox, oy] = [cx * SQ - 1, cy * SQ - 1];
        const [ax, bx] = [Math.max(gx0, ox), Math.min(gx1, ox + HS - 1)];
        const [ay, by] = [Math.max(gy0, oy), Math.min(gy1, oy + HS - 1)];
        for (let gy = ay; gy <= by; gy++) {
          for (let gx = ax; gx <= bx; gx++) {
            const k = (gy - oy) * HS + gx - ox;
            const v = at(gx, gy, c.heights[k], fromHalf(c.hdata[k * 4 + 1]) + c.base);
            if (v === null || !Number.isFinite(v)) continue;
            if (!c.shown) {
              c.shown = { data: c.hdata.slice(), dirty: true };
              c.hSrc.resource = c.shown.data;
            }
            c.shown.data[k * 4] = toHalf(v - c.base);
            c.shown.dirty = true;
          }
        }
      }
    }
  }

  /** Every chunk shows its own heights again. */
  unpreviewGround() {
    for (const c of this.chunks.values()) {
      if (!c.shown) continue;
      c.shown = null;
      c.hSrc.resource = c.hdata;
      c.hSrc.update();
    }
  }

  /** Tactical info for the square at a world position, if its chunk is loaded. */
  inspect(wx: number, wy: number): SquareInfo | null {
    const ts = this.geom.domain_ft / 2 ** this.geom.max_level;
    const cx = Math.floor(wx / ts);
    const cy = Math.floor(wy / ts);
    const c = this.chunks.get(`${cx}/${cy}`);
    if (!c) return null;
    const sx = (wx - cx * ts) / SQUARE_FT;
    const sy = (wy - cy * ts) / SQUARE_FT;
    const k = Math.floor(sy) * SQ + Math.floor(sx);
    if (k < 0 || k >= SQ * SQ) return null;
    let object: SquareInfo['object'] = null;
    let best = Infinity;
    for (const o of c.objs) {
      const custom = o.kind >= SPRITE_KIND ? c.sprites[o.kind - SPRITE_KIND] : null;
      const inf = custom ? { ...custom, name: this.sprites[custom.asset]?.name || 'custom object', hazard: null } : builtinKind(this.catalog, o.kind);
      if (!inf) continue;
      const d = Math.hypot(o.x - sx, o.y - sy);
      if (d <= Math.max(0.5, inf.radius * o.scale) && d < best) {
        best = d;
        const notes = [
          inf.blocks_move ? 'blocks movement' : '',
          inf.blocks_sight ? 'blocks sight' : '',
          inf.difficult ? 'difficult terrain' : '',
          inf.height_ft >= 5 ? `${Math.round(inf.height_ft * o.scale)} ft tall` : '',
          inf.hazard ? inf.hazard.effect : '',
        ].filter(Boolean);
        object = { name: custom ? inf.name : plainName(inf.name), cover: COVER[inf.cover], notes: notes.join(' · ') };
      }
    }
    // (A hedgerow, a dry-stone wall or a fence: cover, seen over.)
    const bound = object ? null : (arenaPieceAt(c.bounds, sx * PX, sy * PX, this.player) ?? boundAt(c.bounds, sx * PX, sy * PX));
    if (bound) object = { name: bound.name, cover: COVER[bound.cover], notes: bound.notes };
    // Walls, towers and decks stand on the drawn ground: report their top.
    const lift = c.raised ? c.raised[k * 2] : 0;
    const on = c.raised ? RAISED[c.raised[k * 2 + 1]] : undefined;
    return {
      elevationFt: Math.round((c.stand ?? c.heights)[(Math.floor(sy) + 1) * HS + Math.floor(sx) + 1] - c.sea + (on ? lift : 0)),
      tier: c.tier[k],
      surface: on && lift > 0 ? on : (SURFACES[c.surface[k]] ?? 'ground'),
      object,
    };
  }

  /**
   * (Roadmap 7, 199) Play's lava lights: points (global square coordinates, x then y) on the shore of the lava
   * (surface `lava`, a crater's or drawn by hand) in the loaded chunks that touch the box (global squares), one
   * per `LAVA_BLOCK`-square block that has lava touching other ground (the lava square nearest the block's
   * shore squares' middle). Worked out once per chunk (kept while the chunk's surface array lives).
   */
  lavaShore(i0: number, j0: number, i1: number, j1: number): number[] {
    const out: number[] = [];
    for (let cy = Math.floor(j0 / SQ); cy <= Math.floor(j1 / SQ); cy++) {
      for (let cx = Math.floor(i0 / SQ); cx <= Math.floor(i1 / SQ); cx++) {
        const c = this.chunks.get(`${cx}/${cy}`);
        if (!c) continue;
        let pts = lavaShores.get(c.surface);
        if (!pts) {
          pts = chunkLavaShore(c.surface);
          lavaShores.set(c.surface, pts);
        }
        for (let k = 0; k < pts.length; k += 2) out.push(cx * SQ + pts[k], cy * SQ + pts[k + 1]);
      }
    }
    return out;
  }

  /** (Play) The loaded chunks touching the box (global squares): how many, and the newest's `n`. */
  chunksIn(i0: number, j0: number, i1: number, j1: number): [number, number] {
    const [a, b, c, d] = [Math.floor(i0 / SQ), Math.floor(j0 / SQ), Math.floor(i1 / SQ), Math.floor(j1 / SQ)];
    let [count, newest] = [0, 0];
    for (const ch of this.chunks.values()) {
      if (ch.id === 'warmup' || ch.x < a || ch.x > c || ch.y < b || ch.y > d) continue;
      count++;
      newest = Math.max(newest, ch.n);
    }
    return [count, newest];
  }

  /**
   * The surface as play mode sees it, square by square (global 5-ft squares): what blocks
   * sight and movement, difficult ground and its height; squares of chunks not in memory are
   * `UNKNOWN` (and open).
   */
  grid(): TacticalGrid {
    let [lx, ly] = [NaN, NaN];
    let last: ChunkView | null = null;
    const at = (cx: number, cy: number) => {
      if (cx !== lx || cy !== ly) {
        [lx, ly] = [cx, cy];
        last = this.chunks.get(`${cx}/${cy}`) ?? null;
      }
      return last;
    };
    return {
      flags: (i, j) => {
        const [cx, cy] = [Math.floor(i / SQ), Math.floor(j / SQ)];
        const c = at(cx, cy);
        return c ? c.flags[(j - cy * SQ) * SQ + i - cx * SQ] : UNKNOWN;
      },
      elev: (i, j) => {
        const [cx, cy] = [Math.floor(i / SQ), Math.floor(j / SQ)];
        const c = at(cx, cy);
        return c ? (c.stand ?? c.heights)[(j - cy * SQ + 1) * HS + i - cx * SQ + 1] : NaN;
      },
      wallW: () => false,
      wallN: () => false,
      bounds: null,
      noWalls: true,
      // Whole runs of a row from each chunk.
      fill: (x0, y0, w, h, flags, elev) => {
        for (let j = 0; j < h; j++) {
          const gj = y0 + j;
          const cy = Math.floor(gj / SQ);
          const ly = gj - cy * SQ;
          for (let i = 0; i < w; ) {
            const gi = x0 + i;
            const cx = Math.floor(gi / SQ);
            const lx = gi - cx * SQ;
            const run = Math.min(w - i, SQ - lx);
            const c = at(cx, cy);
            const o = j * w + i;
            if (c) {
              flags.set(c.flags.subarray(ly * SQ + lx, ly * SQ + lx + run), o);
              const r = (ly + 1) * HS + lx + 1;
              elev.set((c.stand ?? c.heights).subarray(r, r + run), o);
            } else {
              flags.fill(UNKNOWN, o, o + run);
              elev.fill(NaN, o, o + run);
            }
            i += run;
          }
        }
      },
    };
  }

  /** Play's drawbridges raised (by key, `surface#bridge:<i>:<j>`); null: all lowered (play off). */
  raisedOf: ((key: string) => boolean) | null = null;
  /** The drawbridges of chunks in memory (by their owner, the chunk holding the deck's middle): per
   * square it covers (world squares), the play flags it adds raised. */
  private readonly bridgeReg = new Map<string, { cells: number[]; owner: ChunkView }>();

  /** The drawbridge whose deck or gate square is world square (`i`, `j`), by its door key. */
  bridgeAt(i: number, j: number): string | null {
    for (const [key, b] of this.bridgeReg) for (let o = 0; o < b.cells.length; o += 3) if (b.cells[o] === i && b.cells[o + 1] === j) return key;
    return null;
  }

  /** Play's hidden hazards the players have found, by door key (`hazardKey`; the players' window). */
  foundOf: ((key: string) => boolean) | null = null;

  /** The players' window: chunks whose hidden hazards found changed are built again. */
  refreshHazards() {
    if (!this.player) return;
    for (const c of this.chunks.values()) {
      if (!c.hazards || !c.prepared || this.received.has(c.id)) continue;
      if (c.hazards.filter((k) => this.foundOf?.(k)).join(',') !== c.hazardsShown) this.received.set(c.id, { x: c.x, y: c.y, chunk: c.prepared, epoch: c.epoch });
    }
  }

  /** The DM's: the hidden hazards (`hazardKey`) in a rect of world feet, at most `n`, by their
   * squares' middles in world squares; `at` (feet): only the one there, if any. */
  hiddenHazards(x0: number, y0: number, x1: number, y1: number, n: number, at?: [number, number]): { key: string; name: string; x: number; y: number }[] {
    const out: { key: string; name: string; x: number; y: number }[] = [];
    const ts = this.geom.domain_ft / 2 ** this.geom.max_level;
    let best = Infinity;
    // (The chunks loaded: few, where a view wide enough to hold many more has none.)
    for (const c of this.chunks.values()) {
      if ((c.x + 1) * ts < x0 || c.x * ts > x1 || (c.y + 1) * ts < y0 || c.y * ts > y1) continue;
      for (const o of c.objs) {
        const inf = o.kind >= SPRITE_KIND ? null : builtinKind(this.catalog, o.kind);
        if (!inf || !dmOnlyHazard(inf.hazard?.effect)) continue;
        const [wx, wy] = [(c.x * SQ + o.x) * SQUARE_FT, (c.y * SQ + o.y) * SQUARE_FT];
        if (wx < x0 || wy < y0 || wx > x1 || wy > y1) continue;
        const [i, j] = [c.x * SQ + Math.floor(o.x), c.y * SQ + Math.floor(o.y)];
        const h = { key: hazardKey('surface', `${i}:${j}`), name: inf.name, x: i + 0.5, y: j + 0.5 };
        if (at) {
          const d = Math.hypot(wx - at[0], wy - at[1]) / SQUARE_FT;
          if (d <= Math.max(0.5, inf.radius * o.scale) && d < best) [best, out[0]] = [d, h];
        } else if (out.length < n && !out.some((e) => e.key === h.key)) out.push(h);
      }
    }
    return out;
  }

  /**
   * Play's drawbridges as their door states have them (on a door change, and when chunks come and
   * go): a raised one's deck hidden and its stub shown, and its squares' play flags in every chunk
   * it crosses changed (the moat's under its deck, a wall across its gate); lowered, as they came.
   */
  refreshBridges() {
    const up = (key: string) => !!this.raisedOf?.(key);
    for (const c of this.chunks.values()) {
      if (c.bridgeOrig) for (const [k, v] of c.bridgeOrig) c.flags[k] = v;
      c.bridgeOrig = null;
      for (const b of c.bridges ?? []) {
        const raised = up(b.key);
        b.deck.visible = !raised;
        b.stub.visible = raised;
      }
    }
    for (const [key, b] of this.bridgeReg) {
      if (!up(key)) continue;
      for (let o = 0; o < b.cells.length; o += 3) {
        if (!b.cells[o + 2]) continue;
        const [i, j] = [b.cells[o], b.cells[o + 1]];
        const [cx, cy] = [Math.floor(i / SQ), Math.floor(j / SQ)];
        const c = this.chunks.get(`${cx}/${cy}`);
        if (!c) continue;
        const k = (j - cy * SQ) * SQ + i - cx * SQ;
        c.bridgeOrig ??= new Map();
        if (!c.bridgeOrig.has(k)) c.bridgeOrig.set(k, c.flags[k]);
        c.flags[k] = c.bridgeOrig.get(k)! | b.cells[o + 2];
      }
    }
  }

  /** Whether opaque battlemap chunks cover the whole view (the map beneath need not draw). */
  covering = false;
  /** Chunks built in the last update (for the frame profile). */
  lastBuilt = 0;

  /** Chunks received and not yet built (or being built). */
  get pending(): boolean {
    return !!this.building || this.received.size > 0;
  }

  get gridShown(): boolean {
    return this.frame.uniforms.uGrid > 0;
  }

  /** Tree crowns shown, or only each tree's trunk and a faint ring where its crown spreads (the canopy toggle:
   * display only). A toggle swaps the trees' frames and hides their drop shadows in the chunks there are,
   * re-uploading their two static particle buffers once; nothing is rebuilt, and nothing runs per frame. */
  private canopyOn = true;
  get canopy(): boolean {
    return this.canopyOn;
  }
  setCanopy(on: boolean) {
    if (on === this.canopyOn) return;
    this.canopyOn = on;
    for (const ch of this.chunks.values()) if (ch.trees) swapCanopy(ch.trees, on);
  }

  /** Show the 5-ft grid (over the ground and bridge and pier decks) or not. */
  /** Roofs shown (hidden under the city, where only the streets and ground should read). */
  private roofsOn = true;
  setRoofs(on: boolean) {
    if (on === this.roofsOn) return;
    this.roofsOn = on;
    for (const ch of this.chunks.values()) {
      if (ch.roofMesh) ch.roofMesh.visible = on;
      ch.battleRoofs.visible = on;
      for (const g of ch.arena) g.visible = on;
    }
  }

  setGrid(on: boolean) {
    this.frame.uniforms.uGrid = on ? 1 : 0;
    for (const ch of this.chunks.values()) for (const g of ch.grids) g.visible = on;
  }

  /** Returns the battlemap chunks still wanted. */
  update(cam: Camera, now: number): WantTile[] {
    const ftPerPx = 1 / cam.ppf;
    const alpha = Math.min(1, Math.max(0, (FADE_START - ftPerPx) / (FADE_START - FADE_END)));
    const objectAlpha = Math.min(1, alpha / OBJECTS_OPAQUE_AT);
    this.stats.chunks = this.chunks.size;
    this.stats.alpha = alpha;
    this.frame.uniforms.uTime = now / 1000;
    this.covering = false;
    this.lastBuilt = 0;
    if (ftPerPx > REQUEST_BELOW) {
      this.container.visible = false;
      return [];
    }
    this.container.visible = alpha > 0;

    const L = this.geom.max_level;
    const ts = this.geom.domain_ft / 2 ** L;
    const [vx0, vy0, vx1, vy1] = cam.viewRect();
    const margin = 0.25 * ts;
    const nx = Math.ceil(this.geom.map_w_ft / ts);
    const ny = Math.ceil(this.geom.map_h_ft / ts);
    const x0 = Math.max(0, Math.floor((vx0 - margin) / ts));
    const y0 = Math.max(0, Math.floor((vy0 - margin) / ts));
    const x1 = Math.min(nx - 1, Math.floor((vx1 + margin) / ts));
    const y1 = Math.min(ny - 1, Math.floor((vy1 + margin) / ts));
    const want: WantTile[] = [];
    const inView = new Set<string>();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const id = `${x}/${y}`;
        inView.add(id);
        const have = this.chunks.get(id);
        if ((!have || this.stale(x, y, have.epoch)) && !this.received.has(id)) {
          const d = Math.hypot(x + 0.5 - cam.cx / ts, y + 0.5 - cam.cy / ts);
          want.push({ kind: 'battlemap', level: L, x, y, pri: L * 100 + 50 + d });
        }
      }
    }

    // Build received chunks a stage per frame: one chunk at a time, about 20 ms of setup,
    // uploads and tessellation spread over up to ten frames.
    if (!this.building) {
      for (const [id, r] of this.received) {
        this.received.delete(id);
        const have = this.chunks.get(id);
        if (inView.has(id) && (!have || this.stale(r.x, r.y, have.epoch) || r.chunk === have.prepared)) {
          this.building = this.build(id, r.x, r.y, r.chunk, r.epoch, now);
          break;
        }
      }
    }
    if (this.building) {
      this.lastBuilt = 1;
      if (this.building.next().done) this.building = null;
    }

    const pxPerSq = SQUARE_FT * cam.ppf;
    this.roofFrame.uniforms.uPxPerSq = pxPerSq;
    for (const [id, p] of this.previews) {
      const [x, y] = id.split('/').map(Number);
      const [sx, sy] = cam.worldToScreen(x * ts, y * ts);
      p.holder.position.set(sx, sy);
      p.holder.scale.set(pxPerSq / PX);
      p.holder.alpha = alpha;
    }
    if (this.ghost?.sprite.visible) {
      const g = this.ghost;
      g.sprite.position.set(...cam.worldToScreen(g.at[0], g.at[1]));
      g.sprite.scale.set((g.scale * pxPerSq) / PX);
    }
    for (const c of this.chunks.values()) {
      if (c.shown?.dirty) {
        c.shown.dirty = false;
        c.hSrc.update();
      }
      const show = inView.has(c.id);
      for (const p of c.parts) p.visible = show;
      if (!show) continue;
      // (Whole with the roofs off, and in a building's turned view, where a roof's own seams can open a pixel.)
      const cut = this.roofsOn && !cam.turn ? (c.groundGeometry ?? this.quad) : this.quad;
      if (c.ground.geometry !== cut) c.ground.geometry = cut;
      c.lastUsed = now;
      const [sx, sy] = cam.worldToScreen(c.x * ts, c.y * ts);
      // (The objects' layers, low and tall, and the walls and roofs turn opaque early in the fade, so
      // the town map's paths under the battlemap's half-faded ground never show through a pond or a
      // statue, nor its grass through a roof.)
      for (const p of c.parts) {
        p.position.set(sx, sy);
        p.scale.set(pxPerSq / PX);
        p.alpha = p === c.decks ? 1 : p === c.parts[1] || p === c.parts[2] || p === c.parts[3] ? objectAlpha : alpha;
      }
      const u = c.uniforms.uniforms;
      // (Its shader takes no heed of the mesh's alpha. Whole from the fade's start, it hid the town map's walls while
      // the battlemap's were still all but clear.)
      u.uAlpha = alpha;
      u.uPxPerSq = pxPerSq;
      if (c.atmoUniforms && c.atmo) {
        // The weather's, the same over every chunk (no edges to fade: `uEdges` all 1).
        const au = c.atmoUniforms.uniforms;
        const w = this.weatherAtmo;
        c.atmo.visible = w.kind > 0 && w.strength > 0.01;
        au.uKind = w.kind;
        au.uAlpha = alpha * Math.min(1, 0.35 + w.strength);
        (au.uEdges as Float32Array).fill(1);
      }
    }
    // Opaque chunks over the whole view hide everything drawn beneath them.
    if (alpha >= 1) {
      let all = true;
      for (let y = Math.max(0, Math.floor(vy0 / ts)); all && y <= Math.min(ny - 1, Math.floor(vy1 / ts)); y++) {
        for (let x = Math.max(0, Math.floor(vx0 / ts)); all && x <= Math.min(nx - 1, Math.floor(vx1 / ts)); x++) {
          all = this.chunks.has(`${x}/${y}`);
        }
      }
      this.covering = all;
    }
    this.evict();
    return want;
  }

  destroy() {
    this.unlisten();
    for (const p of this.previews.values()) p.holder.destroy({ children: true });
    this.previews.clear();
    this.warmTarget?.destroy(true);
    for (const c of this.chunks.values()) this.destroyChunk(c);
    this.chunks.clear();
    this.container.destroy({ children: true });
  }

  /** Draw a freshly built part once into a tiny target: its textures and buffers upload and
   * its graphics tessellate now, not in the frame that first shows it. */
  private prewarm(...parts: (Container | null)[]) {
    this.warmTarget ??= RenderTexture.create({ width: 2, height: 2 });
    for (const p of parts) if (p) this.renderer.render({ container: p, target: this.warmTarget, clear: false });
  }

  private *build(id: string, cx: number, cy: number, c: PreparedChunk, epoch: number, now: number): Generator<void, void, void> {
    this.atlas ??= sharedAtlas(this.renderer, this.catalog);
    const atlas = this.atlas;
    const { data, hdata, base, atmosphere, nObj } = c;
    const dataSrc = new BufferImageSource({ resource: c.rimmed ?? data, width: c.rimmed ? WS : SQ, height: c.rimmed ? WS : SQ, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'nearest' });
    const hSrc = new BufferImageSource({ resource: hdata, width: HS, height: HS, format: 'rgba16float', alphaMode: 'no-premultiply-alpha', scaleMode: 'linear', addressMode: 'clamp-to-edge' });
    const textures = [new Texture({ source: dataSrc }), new Texture({ source: hSrc })];
    // (Roadmap 7, 199) Drawn lava's field, bilinear (a shared blank where no lava lies near).
    const lavaSrc = c.lava ? new BufferImageSource({ resource: c.lava, width: LS, height: LS, format: 'rg8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'linear', addressMode: 'clamp-to-edge' }) : noLavaSource();
    if (c.lava) textures.push(new Texture({ source: lavaSrc }));

    const noiseOff = new Float32Array([((cx * SQ) % 512 + 512) % 512, ((cy * SQ) % 512 + 512) % 512]);
    // Flights of steps crossing the chunk (shape 8): per axis (bottom, top) and (half width,
    // start up the flight, tread, timber) in squares, for the ground's treads.
    const stairs = new Float32Array(STAIR_AXES * 8);
    let nStairs = 0;
    for (const s of c.shapes) {
      if (s.kind !== 8 || nStairs === STAIR_AXES) continue;
      const p = s.pts.map((v) => v / PX);
      // (Timber steps on a flight 8 ft wide or less: a footpath's; dressed stone on a street's.)
      stairs.set([p[0], p[1], p[2], p[3], (0.5 * s.size) / PX, p[4], p[5], s.size / PX <= 1.6 ? 1 : 0], nStairs++ * 8);
    }
    // The nearest active crater reaching the chunk: (x, y, lava radius, scorch radius) in the
    // chunk's squares, then (edge phase, 0, 0, 0); lava radius 0: none.
    const crater = new Float32Array(8);
    const cts = SQ * SQUARE_FT;
    let cBest = Infinity;
    for (const [x, y, r, rl, rs, ph] of this.craters) {
      if (rl === undefined) continue;
      const [dx, dy] = [Math.max(0, Math.abs(x - (cx + 0.5) * cts) - cts / 2), Math.max(0, Math.abs(y - (cy + 0.5) * cts) - cts / 2)];
      const gap = Math.hypot(dx, dy) - 1.3 * rs;
      if (gap < 0 && gap < cBest) {
        cBest = gap;
        crater.set([(x - cx * cts) / SQUARE_FT, (y - cy * cts) / SQUARE_FT, rl / SQUARE_FT, rs / SQUARE_FT, ph, 0, 0, 0]);
      }
    }
    const uniforms = new UniformGroup({
      uCrater: { value: crater, type: 'vec4<f32>', size: 2 },
      uBase: { value: base, type: 'f32' },
      uAlpha: { value: 1, type: 'f32' },
      uPxPerSq: { value: 16, type: 'f32' },
      uNoiseOff: { value: noiseOff, type: 'vec2<f32>' },
      uSea: { value: c.sea, type: 'f32' },
      uStairN: { value: nStairs, type: 'f32' },
      // (Gravel here, or park ground by the edge, whose neighbour's gravel the halo may hold.)
      uGravel: { value: c.surface.includes(20) || parkEdge(c.raised) ? 1 : 0, type: 'f32' },
      uStone: { value: stoneTone(c.stone), type: 'vec3<f32>' },
      // (Paving here, or a field: their edges with the ground drawn soft, a field's crisp.)
      uRim: { value: c.rimmed ? RIM : 0, type: 'i32' },
      uPaved: { value: c.surface.includes(14) || c.surface.includes(18) ? 1 : 0, type: 'f32' },
      // (Drawn lava near: its shore and scorched rock are drawn from `uLavaF`.)
      uLava: { value: c.lava ? 1 : 0, type: 'f32' },
    });
    // (Not under the roofs, which hide it: `groundCut`.)
    const groundGeometry = c.groundCut
      ? new Geometry({
          attributes: { aPosition: { buffer: c.groundCut.pos, format: 'float32x2' }, aUV: { buffer: c.groundCut.pos, format: 'float32x2' } },
          indexBuffer: c.groundCut.index,
        })
      : null;
    const ground: Mesh<Geometry, Shader> = new Mesh({
      geometry: groundGeometry ?? this.quad,
      shader: new Shader({ glProgram: c.lava || crater[2] > 0 ? lavaGroundProgram : this.groundProgram, resources: { uData: dataSrc, uHeights: hSrc, uLavaF: lavaSrc, uNoise: noiseSource(), chunk: uniforms, stairs: nStairs ? new UniformGroup({ uStairs: { value: stairs, type: 'vec4<f32>', size: STAIR_AXES * 2 } }) : noStairs(), battleFrame: this.frame, tables: groundTables } }),
    });
    ground.scale.set(SQ * PX);
    this.prewarm(ground);
    yield;

    // Objects (sorted in the worker): flat things and hazards, then shadows, then tall things.
    const objs: ChunkObject[] = [];
    let hazards: string[] | null = null;
    const shownHazards: string[] = [];
    // Uploaded sprites: a particle container each (low or tall), only where a chunk has them.
    const customs = new Map<string, ParticleContainer>();
    let waiting = false;
    // Fully static particles: the chunk moves as a whole, so nothing is re-uploaded per frame
    // (Pixi's default re-uploads every position, every frame).
    const fixed = { vertex: false, position: false, rotation: false, uvs: false, color: false };
    // (The low layer: ground marks, then the short props' shadows, then the short props, in one
    // container: a draw call each would be three a chunk, felt by the GPU process with a town in view.)
    const flat: Particle[] = [];
    const lowShadows: Particle[] = [];
    const lowProps: Particle[] = [];
    const shadows = new ParticleContainer({ texture: atlas.shadow, dynamicProperties: fixed });
    const tall = new ParticleContainer({ texture: atlas.shadow, dynamicProperties: fixed });
    // (The trees among them: the canopy toggle swaps their frames.)
    const crowns: [Particle, Texture, Texture][] = [];
    const shade: [Particle, number][] = [];
    const canopy = this.canopyOn;
    let since = performance.now();
    for (let i = 0; i < nObj; i++) {
      // (A chunk thick with props is laid out over a few frames, not in one.)
      if ((i & 127) === 127 && performance.now() - since > BUILD_SLICE_MS) {
        yield;
        since = performance.now();
      }
      const [kind, look, x, y, rot, scale] = c.objs.subarray(i * 6, i * 6 + 6);
      // The variant byte, and the turned flag above it (`battlePrep`).
      const [variant, turned] = [look & 255, look >> 8 === 1];
      const o = { kind, x, y, rot, scale };
      objs.push({ kind, variant, x, y, rot, scale, turned });
      const inf = kindRules(o.kind, this.catalog, c.sprites);
      if (!inf) continue;
      const custom = o.kind >= SPRITE_KIND ? c.sprites[o.kind - SPRITE_KIND] : null;
      const tex = custom ? customTexture(custom.asset) : atlas.frames[o.kind]?.[variant % looks(o.kind)];
      if (!tex) {
        waiting ||= !!custom;
        continue;
      }
      const hazard = 'hazard' in inf ? inf.hazard : null;
      if (this.player && dmOnlyHazard(hazard?.effect)) {
        const key = hazardKey('surface', `${cx * SQ + Math.floor(x)}:${cy * SQ + Math.floor(y)}`);
        (hazards ??= []).push(key);
        if (!this.foundOf?.(key)) continue;
        shownHazards.push(key);
      }
      const isTall = inf.height_ft >= 5;
      const rotation = custom ? o.rot : drawnRotation(inf as KindInfo, turned, o.rot);
      const standing = custom ? inf.height_ft > 0 : !hazard && isStanding(inf as KindInfo);
      const sh = standing ? dropShadowOf(inf, custom ? 0 : o.kind, !custom, o.scale, rotation, variant % looks(o.kind)) : null;
      const tree = !custom && TREE_KINDS.has(o.kind) ? atlas.trunks[o.kind] : undefined;
      if (sh) {
        // (A short prop's shadow lies under it and the props beside it, over the ground marks; a tall
        // one's falls over the short props and walls about it.)
        const p = new Particle({
          texture: atlas.shadow,
          x: o.x * PX + sh.dx,
          y: o.y * PX + sh.dy,
          anchorX: 0.5,
          anchorY: 0.5,
          scaleX: sh.sx,
          scaleY: sh.sy,
          rotation: sh.rot,
          alpha: tree && !canopy ? 0 : sh.alpha,
        });
        if (tree) shade.push([p, sh.alpha]);
        if (isTall) shadows.addParticle(p);
        else lowShadows.push(p);
      }
      // Lit sprites keep their NW highlights; logs, bones and wall segments follow their line,
      // market stalls and carts face their row's aisle.
      if (custom) {
        const key = `${custom.asset}/${isTall ? 1 : 0}`;
        let pc = customs.get(key);
        if (!pc) customs.set(key, (pc = new ParticleContainer({ texture: tex, dynamicProperties: fixed })));
        const k = (custom.radius * 2 * PX * o.scale) / Math.max(tex.width, tex.height);
        pc.addParticle(new Particle({ texture: tex, x: o.x * PX, y: o.y * PX, anchorX: 0.5, anchorY: 0.5, scaleX: k, scaleY: k, rotation: o.rot }));
        continue;
      }
      const p = new Particle({ texture: tree && !canopy ? tree : tex, x: o.x * PX, y: o.y * PX, anchorX: 0.5, anchorY: 0.5, scaleX: o.scale, scaleY: o.scale, rotation });
      if (tree) crowns.push([p, tex, tree]);
      if (isTall) tall.addParticle(p);
      else (standing ? lowProps : flat).push(p);
    }

    yield;
    const low = new ParticleContainer({ texture: atlas.shadow, dynamicProperties: fixed });
    for (const list of [flat, lowShadows, lowProps]) for (const p of list) low.addParticle(p);
    for (const layer of [low, shadows, tall]) {
      this.prewarm(layer);
      yield;
    }
    for (const pc of customs.values()) this.prewarm(pc);
    yield;
    since = performance.now();

    // Roof shadows and pitched roofs as one prebuilt mesh; battlemented roofs over it.
    let roofMesh: Mesh<Geometry, Shader> | null = null;
    let roofGeometry: Geometry | null = null;
    if (c.roofMesh) {
      const geometry = (roofGeometry = new Geometry({
        attributes: {
          aPos: { buffer: c.roofMesh.pos, format: 'float32x2' },
          aColor: { buffer: c.roofMesh.color, format: 'float32x4' },
          aRoof: { buffer: c.roofMesh.roof, format: 'float32x4' },
        },
        indexBuffer: c.roofMesh.index,
      }));
      roofMesh = new Mesh({ geometry, shader: new Shader({ glProgram: this.colorMeshProgram, resources: { roofFrame: this.roofFrame } }) });
    }
    // Daises and a court's gravel walks sit on the ground, under every prop.
    // (Copings with the decks: shown as soon as the water they edge is.)
    const daisG = new Graphics();
    const copingG = new Graphics();
    for (const s of c.shapes) {
      if (performance.now() - since > BUILD_SLICE_MS) {
        yield;
        since = performance.now();
      }
      if (s.kind === 5) drawDais(daisG, s, plazaGround(c, s, cx, cy));
      else if (s.kind === 13) drawGravelWalk(daisG, s);
      // R5 M20: a breakwater's armour, on the ground and the water by it.
      else if (s.kind === BREAKWATER) drawArmour(daisG, s);
      // (Roadmap 7: a stone quay front's coping along its face.)
      else if (s.kind === COPING) drawCoping(copingG, s);
    }
    const battleG = new Graphics();
    for (const r of c.battlements) drawBattlements(battleG, r);
    // R5 M20: a lighthouse's lamp gallery over its roof (shown with the roofs).
    for (const s of c.shapes) if (s.kind === LANTERN) drawLantern(battleG, s.pts[0], s.pts[1], (s.size / PX) * 5, PX, true);
    battleG.visible = this.roofsOn;
    // Bridges and piers, the grid over their decks (shown with the ground's), then walls with
    // their shadows; towers stand above every chunk's walls.
    const bridgeG = new Graphics();
    const gridG = new Graphics();
    // A castle's stone stairs, over every chunk's ground and under the walls and towers they pass between.
    const stairG = new Graphics();
    drawStoneStairs(stairG, gridG, c.shapes, stoneTone(c.stone));
    for (const s of c.shapes) {
      if (performance.now() - since > BUILD_SLICE_MS) {
        yield;
        since = performance.now();
      }
      if (s.kind === 2) drawDeck(bridgeG, s, bridgeGround(c, s));
      else if (s.kind === 3) drawRoadBridge(bridgeG, s, bridgeGround(c, s));
      else if (s.kind === SHIP) {
        // R5 M20: a cog moored by a pier, on the water with the decks.
        drawCog(bridgeG, s.pts[0], s.pts[1], Math.atan2(s.pts[3] - s.pts[1], s.pts[2] - s.pts[0]), (s.size / PX) * 5, PX, Math.round((s.pts[4] ?? 0) / PX));
        continue;
      }
      else if (s.kind === 6) {
        drawFord(bridgeG, s, bridgeGround(c, s));
        continue;
      } else if (s.kind === 7) {
        drawFerry(bridgeG, s, bridgeGround(c, s));
        continue;
      } else continue;
      deckGrid(gridG, s);
    }
    // (A dry ditch's sides, then the inked tops of its banks over them all.)
    for (const ink of [false, true]) for (const s of c.shapes) if (s.kind === 19) drawDitchBank(bridgeG, s, ink);
    if (performance.now() - since > BUILD_SLICE_MS) yield;
    // A drawbridge's deck lies over the walls and under its gatehouse (which covers its inner end);
    // its deck and grid, and the stub shown when play raises it, each on their own (shown by door
    // state). Chunks without one draw their structures in one piece.
    const drawbridges = c.shapes.filter((s) => s.kind === 18);
    const lowKind = (k: number) => k === 0;
    const highKind = (k: number) => k === 4 || (k >= 10 && k <= 12);
    // (Gatehouses go under the towers but over every chunk's walls (`gateG`): a curtain owned by the next
    // chunk would otherwise end on top of its gate block. The walls still learn from them which way the
    // town lies.)
    const gates = c.shapes.filter((s) => s.kind === 9);
    // Hedges, walls and fences, under the rest: in pieces, laid a few to a frame.
    const boundGs: Graphics[] = [];
    const bounds = c.shapes.filter((s) => isBound(s.kind));
    if (bounds.length) {
      since = performance.now();
      const pieces = boundPieces(bounds, cx * SQ * PX, cy * SQ * PX);
      for (let r = pieces.next(); ; r = pieces.next()) {
        if (r.done) {
          boundGs.push(...r.value);
          break;
        }
        if (performance.now() - since > BUILD_SLICE_MS) {
          yield;
          since = performance.now();
        }
      }
      yield;
    }
    const structG = drawStructures(c.shapes.filter((s) => lowKind(s.kind) || (!drawbridges.length && highKind(s.kind))), cx * SQ * PX, cy * SQ * PX, gates, (s) => plazaGround(c, s, cx, cy));
    const structHigh = drawbridges.length ? drawStructures(c.shapes.filter((s) => highKind(s.kind)), 0, 0, undefined, (s) => plazaGround(c, s, cx, cy)) : null;
    const bridges = drawbridges.map((s) => {
      drawDrawbridgeSill(structG, s);
      const deckG = new Graphics();
      drawDrawbridge(deckG, s);
      const deckGridG = new Graphics();
      deckGrid(deckGridG, s);
      deckGridG.visible = this.frame.uniforms.uGrid > 0;
      const deck = new Container();
      deck.addChild(deckG, deckGridG);
      const stub = new Graphics();
      drawRaisedDrawbridge(stub, s);
      return { key: bridgeKey(s, cx, cy), deck, stub, grid: deckGridG };
    });
    const towerG = drawStructures(c.shapes.filter((s) => s.kind === 1 || s.kind === SAILS || s.kind === BARN));
    const gateG = gates.length ? drawStructures(gates) : null;
    const arenaGs = yield* arenaPieces(c.shapes, this.player, this.renderer);
    const sandGridG = c.sands.length ? new Graphics() : null;
    for (const s of c.sands) sandGrid(sandGridG!, s, SQ * PX);
    for (const g of arenaGs) g.visible = this.roofsOn;
    // A star bastion's earth top: over the flat objects, under the low ones (its props) and its curtain (drawn over its edge).
    const bastionG = new Graphics();
    for (const s of c.shapes) if (s.kind === 20) drawBastion(bastionG, s);
    const gateGridG = new Graphics();
    // The grid on the wall walks (over the walls), the tower tops (over the towers) and the gravel
    // walks (over them, on the ground).
    const walkGridG = new Graphics();
    const topGridG = new Graphics();
    const pathGridG = new Graphics();
    for (const s of c.shapes) topGrid(s.kind === 1 ? topGridG : s.kind === 9 ? gateGridG : s.kind === 13 || s.kind === 20 ? pathGridG : walkGridG, s);
    for (const gr of [gridG, walkGridG, topGridG, pathGridG, gateGridG, ...(sandGridG ? [sandGridG] : [])]) gr.visible = this.frame.uniforms.uGrid > 0;
    for (const part of [roofMesh, bastionG, daisG, copingG, pathGridG, battleG, stairG, bridgeG, gridG, ...boundGs, structG, ...bridges.flatMap((b) => [b.deck, b.stub]), structHigh, walkGridG, gateG, gateGridG, towerG, topGridG, sandGridG, ...arenaGs]) {
      if (!part) continue;
      this.prewarm(part);
      yield;
    }
    const parts = [[ground], [low], [shadows], [tall]].map((os, i) => {
      const holder = new Container();
      holder.addChild(...os);
      for (const [key, pc] of customs) if ((i === 1 && key.endsWith('/0')) || (i === 3 && key.endsWith('/1'))) holder.addChild(pc);
      if (i === 0) holder.addChild(bastionG, daisG, pathGridG);
      if (i === 2) {
        holder.addChild(...boundGs, structG);
        for (const b of bridges) holder.addChild(b.deck);
        if (structHigh) holder.addChild(structHigh);
        for (const b of bridges) holder.addChild(b.stub);
        holder.addChild(walkGridG);
        if (roofMesh) {
          roofMesh.visible = this.roofsOn;
          holder.addChild(roofMesh);
        }
        holder.addChild(battleG);
      }
      if (i === 3) holder.addChild(...(sandGridG ? [sandGridG] : []), ...arenaGs, towerG, topGridG);
      this.layers[i].addChild(holder);
      return holder;
    });
    // Bridge and pier decks carry the road drawn on the ground: they show as soon as the
    // ground does (the rest fades in), under the shadows and walls.
    const decks = new Container();
    decks.addChild(copingG, stairG, bridgeG, gridG);
    this.layers[2].addChildAt(decks, this.layers[2].getChildIndex(parts[2]));
    parts.push(decks);
    // Waterfalls on the chunk (`fallChunks`): over every chunk's ground, under the props; one
    // spanning chunks is drawn on each, held to it (so a pool shows with only its own chunk built,
    // and never twice); the cave behind one under its sheet, for the DM (`showSecretCaves`).
    const ts = this.geom.domain_ft / 2 ** this.geom.max_level;
    const mine = this.falls.filter((f) => {
      const [x0, y0, x1, y1] = fallChunks(f, ts);
      return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1;
    });
    let caveG: Container | null = null;
    let throughG: Container | null = null;
    let markG: Graphics | null = null;
    if (mine.length) {
      const px = (wx: number, wy: number): [number, number] => [((wx - cx * ts) / SQUARE_FT) * PX, ((wy - cy * ts) / SQUARE_FT) * PX];
      const fallG = new Graphics();
      for (const f of mine) {
        const seed = Number(f.id.slice(3)) || 0;
        drawFall(fallG, ...px(f.x, f.y), f.dir[0], f.dir[1], f, PX, seed);
        if (f.cave) {
          // (On the shelf behind the sheet, where the generator cut it: under the falling water,
          // its dim shape over it, held within the sheet's width.)
          const off = (f.cave.y - f.y) * f.dir[0] - (f.cave.x - f.x) * f.dir[1];
          const scale = caveScale(f.width, off);
          const at = px(f.cave.x, f.cave.y);
          const g = new Graphics();
          drawFallCave(g, ...at, f.dir[0], f.dir[1], PX, seed, scale);
          g.label = f.cave.site ?? '';
          g.visible = this.caveVisible(f.cave.site);
          (caveG ??= new Container()).addChild(g);
          const t = new Graphics();
          drawFallCaveThrough(t, ...at, f.dir[0], f.dir[1], PX, scale);
          t.label = f.cave.site ?? '';
          t.visible = g.visible;
          (throughG ??= new Container()).addChild(t);
          // (The DM's ring: on the chunk the mouth stands on only, and not held to it.)
          if (Math.floor(f.cave.x / ts) === cx && Math.floor(f.cave.y / ts) === cy) drawCaveMark((markG ??= new Graphics()), ...at, 7 * scale + 2);
        }
      }
      // (The caves under the falls, their dim shapes and the DM's marks over them.)
      const holder = new Container();
      if (caveG) holder.addChild(caveG);
      holder.addChild(fallG);
      if (throughG) holder.addChild(throughG);
      if (mine.some((f) => fallChunks(f, ts).some((v, i) => v !== (i % 2 ? cy : cx)))) {
        // (Held to the chunk: a fall here runs on into the next one, which draws the rest.)
        const side = (ts / SQUARE_FT) * PX;
        const clip = new Graphics().rect(0, 0, side, side).fill(0xffffff);
        holder.addChild(clip);
        holder.mask = clip;
      }
      const top = new Container();
      top.addChild(holder);
      if (markG) {
        markG.visible = this.secretCaves;
        top.addChild(markG);
      }
      this.prewarm(top);
      this.layers[1].addChildAt(top, 0);
      parts.push(top);
    }
    if (gateG) {
      // (At the bottom of the towers' layer: over every chunk's walls and roofs, under every tower.)
      const holder = new Container();
      holder.addChild(gateG, gateGridG);
      this.layers[3].addChildAt(holder, 0);
      parts.push(holder);
    }
    let atmo: Mesh<Geometry, Shader> | null = null;
    let atmoUniforms: UniformGroup | null = null;
    // (Every chunk has the atmosphere's mesh: the weather says what it draws, `weatherAtmo`.)
    {
      atmoUniforms = new UniformGroup({
        uKind: { value: 0, type: 'f32' },
        uEdges: { value: new Float32Array(4), type: 'vec4<f32>' },
        uAlpha: { value: 1, type: 'f32' },
        uNoiseOff: { value: new Float32Array([((cx * SQ) % 65536 + 65536) % 65536, ((cy * SQ) % 65536 + 65536) % 65536]), type: 'vec2<f32>' },
      });
      atmo = new Mesh({
        geometry: this.quad,
        shader: new Shader({ glProgram: this.atmoProgram, resources: { atmo: atmoUniforms, uNoise: noiseSource(), battleFrame: this.frame } }),
      });
      atmo.scale.set(SQ * PX);
      const holder = new Container();
      holder.addChild(atmo);
      this.layers[4].addChild(holder);
      parts.push(holder);
    }
    // An edited chunk replaces the one it updates.
    const old = this.chunks.get(id);
    if (old) this.destroyChunk(old);
    this.chunks.set(id, {
      id,
      n: ++this.made,
      epoch,
      x: cx,
      y: cy,
      parts,
      ground,
      uniforms,
      textures,
      hSrc,
      hdata,
      base,
      shown: null,
      roofGeometry,
      groundGeometry,
      roofMesh,
      battleRoofs: battleG,
      arena: arenaGs,
      grids: [gridG, walkGridG, topGridG, pathGridG, gateGridG, ...(sandGridG ? [sandGridG] : []), ...bridges.map((b) => b.grid)],
      decks,
      atmo,
      atmoUniforms,
      atmosphere,
      falls: mine.map((f) => f.id).sort().join(','),
      hazards,
      hazardsShown: shownHazards.join(','),
      caves: caveG,
      cavesThrough: throughG,
      caveMarks: markG,
      trees: crowns.length ? { tall, shadows, crowns, shade } : null,
      lastUsed: now,
      objects: nObj,
      data,
      flags: c.flags,
      tier: c.tier,
      surface: c.surface,
      heights: c.heights,
      stand: c.stand,
      raised: c.raised,
      sea: c.sea,
      objs,
      bounds: c.shapes.filter((s) => isBound(s.kind) || s.kind === BARN || s.kind === ARENA_PIECE),
      sprites: c.sprites,
      bridges: bridges.map(({ key, deck, stub }) => ({ key, deck, stub })),
      bridgeOrig: null,
      prepared: waiting ? c : null,
    });
    this.dropPreview(id, epoch);
    const view = this.chunks.get(id)!;
    // (The canopy toggled while it was being laid out.)
    if (view.trees && canopy !== this.canopyOn) swapCanopy(view.trees, this.canopyOn);
    // (A picture that arrived while this chunk was being laid out told no one: it is built again.)
    // (Unless a newer chunk is already waiting to replace it.)
    if (waiting && (this.received.get(id)?.epoch ?? -1) <= view.epoch && c.sprites.some((s) => customReady(s.asset))) this.received.set(id, { x: view.x, y: view.y, chunk: c, epoch: view.epoch });
    for (const s of drawbridges) this.bridgeReg.set(bridgeKey(s, cx, cy), { cells: bridgeCells(s, cx, cy), owner: view });
    if (this.bridgeReg.size) this.refreshBridges();
  }

  private evict() {
    if (this.chunks.size <= CHUNK_CAP) return;
    const old = [...this.chunks.values()].filter((c) => !c.parts[0].visible).sort((a, b) => a.lastUsed - b.lastUsed);
    for (const c of old) {
      if (this.chunks.size <= CHUNK_CAP) break;
      this.chunks.delete(c.id);
      this.destroyChunk(c);
    }
  }

  private destroyChunk(c: ChunkView) {
    let gone = false;
    for (const b of c.bridges ?? []) {
      if (this.bridgeReg.get(b.key)?.owner !== c) continue;
      this.bridgeReg.delete(b.key);
      gone = true;
    }
    if (gone) this.refreshBridges();
    // Shaders go first: they hold the textures, and PixiJS warns of one destroyed while bound.
    for (const p of c.parts) freeShaders(p);
    for (const p of c.parts) p.destroy({ children: true });
    for (const t of c.textures) t.destroy(true);
    c.roofGeometry?.destroy();
    c.groundGeometry?.destroy();
  }
}

/** Destroy the shader of every mesh under `node` (each chunk builds its own). */
function freeShaders(node: Container) {
  const shader = (node as unknown as { shader?: Shader }).shader;
  if (shader) shader.destroy();
  for (const k of node.children) freeShaders(k as Container);
}

/** The sprite atlas depends only on the catalog: built once per page and reused by every
 * battlemap layer (worlds reload; `warmAtlas` draws it in the background while T0 generates). */
let atlasCache: { key: string; renderer: Renderer; build: AtlasBuild } | null = null;
/** Forget the atlas: it lives only on the GPU, so a lost context leaves it blank. */
export function dropSharedAtlas() {
  atlasCache?.build.cancel();
  atlasCache = null;
}
function atlasBuild(renderer: Renderer, catalog: KindInfo[]): AtlasBuild {
  const key = catalog.map((k) => k.name).join('|');
  if (!atlasCache || atlasCache.key !== key || atlasCache.renderer !== renderer) {
    // (A build left unfinished is held by no layer: `sharedAtlas` finishes one before handing it out.)
    if (atlasCache && !atlasCache.build.done) atlasCache.build.cancel();
    atlasCache = { key, renderer, build: sprites().startAtlas(renderer, catalog) };
  }
  return atlasCache.build;
}
/** The atlas, every frame drawn: what is still missing of a background build is drawn now. */
function sharedAtlas(renderer: Renderer, catalog: KindInfo[]): Atlas {
  const build = atlasBuild(renderer, catalog);
  build.finish();
  return build.atlas;
}
/** Starts drawing the atlas a batch per task (sprites loaded: `loadSprites`); settles once it is drawn. */
export function warmAtlas(renderer: Renderer, catalog: KindInfo[]): Promise<void> {
  return atlasBuild(renderer, catalog).ready;
}

/** Whether a park's ground (`URBAN_PARK`, `URBAN_PATH`) lies along a chunk's edge (`raised`: per square, the
 * lift and the urban kind). */
function parkEdge(raised: Uint8Array | null): boolean {
  if (!raised) return false;
  for (let i = 0; i < SQ; i++) {
    for (const k of [i, (SQ - 1) * SQ + i, i * SQ, i * SQ + SQ - 1]) {
      const u = raised[k * 2 + 1];
      if (u === 11 || u === 12) return true;
    }
  }
  return false;
}

/** Squares across a block of lava shore that shares one light (about the glow's reach, 40 ft). */
const LAVA_BLOCK = 8;
/** `SURFACES` index of lava. */
const LAVA_SURFACE = 12;
const lavaShores = new WeakMap<Uint8Array, number[]>();

/** One light point per `LAVA_BLOCK` block holding shore lava (a lava square with a non-lava 4-neighbour in the chunk). */
function chunkLavaShore(surface: Uint8Array): number[] {
  const pts: number[] = [];
  if (!surface.includes(LAVA_SURFACE)) return pts;
  const nb = SQ / LAVA_BLOCK;
  for (let by = 0; by < nb; by++) {
    for (let bx = 0; bx < nb; bx++) {
      let [n, sx, sy] = [0, 0, 0];
      for (let j = by * LAVA_BLOCK; j < (by + 1) * LAVA_BLOCK; j++) {
        for (let i = bx * LAVA_BLOCK; i < (bx + 1) * LAVA_BLOCK; i++) {
          if (surface[j * SQ + i] !== LAVA_SURFACE) continue;
          const dry = (a: number, b: number) => a >= 0 && b >= 0 && a < SQ && b < SQ && surface[b * SQ + a] !== LAVA_SURFACE;
          if (dry(i - 1, j) || dry(i + 1, j) || dry(i, j - 1) || dry(i, j + 1)) {
            n++;
            sx += i;
            sy += j;
          }
        }
      }
      if (!n) continue;
      // The shore square nearest the shore squares' middle.
      const [mx, my] = [sx / n, sy / n];
      let [best, bi, bj] = [Infinity, 0, 0];
      for (let j = by * LAVA_BLOCK; j < (by + 1) * LAVA_BLOCK; j++) {
        for (let i = bx * LAVA_BLOCK; i < (bx + 1) * LAVA_BLOCK; i++) {
          if (surface[j * SQ + i] !== LAVA_SURFACE) continue;
          const d = (i - mx) ** 2 + (j - my) ** 2;
          if (d < best) [best, bi, bj] = [d, i, j];
        }
      }
      pts.push(bi + 0.5, bj + 0.5);
    }
  }
  return pts;
}

/** The ground without its lava (`LAVA 0`): every chunk with no drawn lava and no crater near. With
 * the lava paths in, Direct3D ran the whole shader slower on every chunk (play's flights 60 -> 53
 * fps on the reference laptop), though no pixel took them. */
const { src: groundFragment, tables: groundTables } = liftTables(groundSource);
const plainGroundProgram = GlProgram.from({ vertex, fragment: groundFragment.replace(/^(#version[^\n]*\n)/, '$1#define LAVA 0\n'), name: 'battle-ground' });
/** The ground with lava: the few chunks by drawn lava or an active crater (compiled in the background
 * after the map is up, with the underground's: `MapView.warmUnder`). */
export const lavaGroundProgram = GlProgram.from({ vertex, fragment: groundFragment, name: 'battle-ground-lava' });

/** The ground's lava field where no drawn lava lies near (never sampled: `uLava` 0), shared. */
let noLava: BufferImageSource | null = null;
function noLavaSource(): BufferImageSource {
  noLava ??= new BufferImageSource({ resource: new Uint8Array(4), width: 1, height: 1, format: 'rg8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'nearest' });
  return noLava;
}

/** The chunks (x0, y0, x1, y1; `ts` ft square) a waterfall's drawing can reach: its sheet, its
 * pool, the rocks round them and its foam and mist (a bound, from its lip). */
function fallChunks(f: GenFall, ts: number): [number, number, number, number] {
  const r = sheetRun(f) + 2 * Math.max(f.width, 6) + 40 + 12 * mistScale(f);
  return [Math.floor((f.x - r) / ts), Math.floor((f.y - r) / ts), Math.floor((f.x + r) / ts), Math.floor((f.y + r) / ts)];
}

/** Props always drawn turned to their `rot` (by catalog name; also fallen logs, old bones and ruined
 * walls, by id). */
const TURNED = new Set(['rowboat', 'fishing boat', 'dock crane', 'cut stone', 'net rack', 'ballista', 'market stall', 'cart', 'tent', 'campfire', 'firewood stack', 'bedroll', 'water trough', 'bench', 'flowerbed', 'hedge', 'footbridge', 'vegetable row', 'wattle fence', 'anvil', 'water wheel', 'lychgate', 'tomb slab', 'horse', 'hitching rail', 'picket fence', 'iron railing', 'stockade', 'gate', 'water butt', 'handcart', 'hen house', 'dog kennel', 'washtub']);
/** Turned props that look the same after a half turn, by the start of the half turn (degrees) they are
 * drawn within: the turns that keep the side drawn lit within a quarter turn of the light in the NW. A hedge is
 * lit along its north side: -135° to 45°; a flowerbed on its north and west edges: -90° to 90°; a
 * footbridge toward its west end: -45° to 135°. */
const HALF_TURN = new Map([
  ['hedge', -135],
  ['flowerbed', -90],
  ['footbridge', -45],
  ['vegetable row', -135],
  ['wattle fence', -135],
  ['picket fence', -135],
  ['iron railing', -135],
  ['stockade', -135],
  ['lychgate', -135],
  ['tomb slab', -90],
  ['hitching rail', -135],
]);
/** Props drawn at their `rot` only when turned by hand (`Placed.turned`), by catalog name: those whose
 * NW-lit look still reads turned (approved in the gallery, `?gallery=1&turn=1`), and the uprights drawn straight
 * down (the notice board to the standing stone). Trees, plants, pools and hazards never turn; nor does the market
 * cross, whose cross's shadow is drawn into it. */
export const TURNABLE = new Set(['barrels', 'crates', 'headstone', 'statue on a plinth', 'haystack', 'rock pile', 'well', 'notice board', 'signpost', 'stocks', 'lamp post', 'topiary', 'garden statue', 'standing stone', 'cow', 'sheep', 'pig', 'goat', 'hens', 'scarecrow']);

/** Whether a built-in kind is drawn at its `rot`: some always, others only when turned by hand.
 * (Uploaded sprites always are.) */
export function drawnTurned(inf: KindInfo | undefined, turned: boolean): boolean {
  if (!inf) return false;
  return inf.id === 10 || inf.id === 20 || inf.id === 40 || TURNED.has(inf.name) || (turned && TURNABLE.has(inf.name));
}

/** The turn a built-in kind is drawn at (radians): none, `rot`, or `rot` folded by a half turn into its
 * `HALF_TURN` range, so the side drawn lit stays within a quarter turn of the light in the NW. (The drop
 * shadow is drawn at the same turn; play mode's footprint takes `rot` as saved, the same squares.) */
export function drawnRotation(inf: KindInfo | undefined, turned: boolean, rot: number): number {
  if (!inf || !drawnTurned(inf, turned)) return 0;
  const from = HALF_TURN.get(inf.name);
  if (from === undefined) return rot;
  const lo = (from * Math.PI) / 180;
  return ((((rot - lo) % Math.PI) + Math.PI) % Math.PI) + lo;
}
/** Sparse plants (blades or fronds with ground between them): a smaller, fainter shadow than a solid crown; and
 * things drawn smaller than their catalog footprint (a statue's plinth, a clipped topiary): a smaller one; as
 * [size, strength] factors. */
export const SPARSE = new Map([
  ['tall grass', [0.75, 0.45]],
  ['reeds', [0.75, 0.45]],
  ['palm', [0.85, 0.6]],
  ['topiary', [0.98, 0.9]],
  ['garden statue', [1.05, 0.9]],
  ['statue on a plinth', [0.8, 1]],
  ['footbridge', [1, 1.3]],
]);
/** Long things: a shadow drawn out along them, [length, width] in squares at scale 1, and how much further
 * than usual it falls. */
export const LONG_SHADOW = new Map([
  ['hedge', [1.35, 0.72, 1]],
  ['footbridge', [3.1, 0.85, 1.6]],
  ['wattle fence', [1.0, 0.36, 0.6]],
  ['picket fence', [1.0, 0.3, 0.5]],
  ['iron railing', [1.0, 0.26, 0.4]],
  ['vegetable row', [1.9, 0.7, 0.5]],
  ['horse', [1.5, 0.55, 1]],
  ['hitching rail', [2.0, 0.3, 0.6]],
  ['handcart', [1.2, 0.7, 0.6]],
  ['headstone', [0.42, 0.13, 0.5]],
  ['notice board', [1.0, 0.2, 1.5]],
  ['stocks', [0.95, 0.5, 0.6]],
  ['standing stone', [0.64, 0.28, 1.3]],
]);
/** Tall thin posts (seen straight down, only their tops show): a long thin shadow cast out to the SE from their
 * foot whatever their turn, [length, width] in squares at scale 1. */
export const POST_SHADOW = new Map([
  ['signpost', [1.2, 0.16]],
  ['lamp post', [1.3, 0.18]],
]);
/** Props that draw their own shadow into their picture, so get no drop shadow. */
export const OWN_SHADOW = new Set(['snowdrift', 'market cross', 'water wheel', 'kurgan', 'rowboat', 'fishing boat', 'dock crane', 'net rack']);
/** Things lying flat on the ground (marks, beds of low plants, water): no drop shadow, however tall the
 * catalog says they stand. */
export const GROUND_MARK = new Set(['pond', 'wildflowers', 'mushroom ring', 'old bones', 'bedroll', 'flowerbed']);

/** Whether a catalog kind stands up off the ground and so casts a drop shadow (not hazards, ground marks or
 * things that draw their own). */
export function isStanding(inf: KindInfo): boolean {
  return !inf.hazard && inf.height_ft > 0 && !GROUND_MARK.has(inf.name) && !OWN_SHADOW.has(inf.name);
}

/** A standing thing's drop shadow (`atlas.shadow`, 128 px across), in atlas px about its centre at `scale`:
 * offset to the SE and sized by its height (a stone 1 ft high casts a small faint one hard by it, a 5-ft
 * crate stack a full one), drawn out along long things, long and thin from posts. `builtin`: a
 * catalog kind (its own rules by name and id), else an uploaded sprite. */
export function dropShadowOf(inf: { name?: string; radius: number; height_ft: number }, kind: number, builtin: boolean, scale: number, rotation: number, variant?: number) {
  const h = inf.height_ft;
  const name = builtin ? (inf.name ?? '') : '';
  const [size, strength] = SPARSE.get(name) ?? [1, 1];
  const long = LONG_SHADOW.get(name);
  // (Short things: a tighter, darker blob set further out, so it shows past the prop and not only
  // under it, growing as they rise; from 5 ft, the tall things' shadow.)
  const short = h < 5;
  const grow = short ? 0.85 + 0.0375 * h : 1;
  // (No bigger than the art drawn in its frame: a single barrel is far smaller than its kind's footprint.
  // Without a look, the looks' mean.)
  const drawn = builtin ? DRAWN_R[kind] : undefined;
  const dr = !drawn?.length ? Infinity : variant !== undefined ? (drawn[variant % drawn.length] ?? Infinity) : drawn.reduce((a, b) => a + b, 0) / drawn.length;
  const r = Math.min(inf.radius * PX, dr) * scale * size * grow;
  // (From the standing part when it is off the middle, turned with the frame.)
  const foot = builtin ? (UPRIGHT_FOOT[kind] ?? 0) * scale : 0;
  const [fx, fy] = [-Math.sin(rotation) * foot, Math.cos(rotation) * foot];
  const post = POST_SHADOW.get(name);
  if (post) {
    const len = post[0] * PX * scale;
    const d = len * 0.4 * Math.SQRT1_2;
    return { dx: d, dy: d, sx: len / 128, sy: (post[1] * PX * scale) / 128, rot: Math.PI / 4, alpha: 0.5 };
  }
  const off = Math.min(1.3, 0.15 + h / 45) * PX * 0.7 * (long ? long[2] : 1) * (short ? 1.8 : 1);
  // (A small prop's shadow stays joined to it: set out no further than about its own radius.)
  const offAt = short && !long ? Math.min(off, r * 0.7) : off;
  return {
    dx: fx + offAt,
    dy: fy + offAt,
    sx: long ? (long[0] * PX * scale) / 128 : (r * 2.1) / 128,
    sy: long ? (long[1] * PX * scale) / 128 : (r * 2.1) / 128,
    rot: long ? rotation : 0,
    alpha: (short ? Math.min(0.6, 0.4 + 0.05 * h) : 0.6) * strength,
  };
}

/** R5 M20 shapes (`battlemap::ShapeKind`): a breakwater's armour, a moored cog, a lighthouse's lantern. */
const BREAKWATER = 32;
/** A chunk's build stage stops for the next frame once it has run this long (ms). */
const BUILD_SLICE_MS = 6;
const SHIP = 33;
const LANTERN = 34;
const COPING = 35;

/** A stone quay front's coping along its line (px), `size` squares across. */
function drawCoping(g: Graphics, s: Shape) {
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < s.pts.length; i += 2) pts.push([s.pts[i], s.pts[i + 1]]);
  drawQuayCoping(g, pts, (s.size / PX) * 5, Math.floor(Math.abs(s.pts[0] * 7 + s.pts[1] * 13)) % 997);
}

/** A breakwater's armour along its line (px), the band `size` squares across. */
function drawArmour(g: Graphics, s: Shape) {
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < s.pts.length; i += 2) pts.push([s.pts[i], s.pts[i + 1]]);
  drawBreakwaterArmour(g, pts, PX, (s.size / PX) * 5, Math.floor(Math.abs(s.pts[0] * 7 + s.pts[1] * 13)) % 997);
}

/** A chunk's trees with their crowns (`on`) or as trunks, their drop shadows shown or not; then their static
 * buffers are uploaded again, once (`BattlemapLayer.setCanopy`). */
function swapCanopy(t: NonNullable<ChunkView['trees']>, on: boolean) {
  for (const [p, crown, trunk] of t.crowns) p.texture = on ? crown : trunk;
  for (const [p, alpha] of t.shade) p.alpha = on ? alpha : 0;
  t.tall.update();
  if (t.shade.length) t.shadows.update();
}
