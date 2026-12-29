// Battlemap chunk preparation, run in the generator workers: decode the payload, build the
// GPU-ready texture arrays, sort the objects and tessellate the pitched roofs into one
// vertex-coloured mesh, so the main thread only creates GPU objects (no parsing, no
// Graphics tessellation in a frame).
import { groundCut, type GroundCut } from './groundCut';
import { PX, roofMesh, SAND } from './roofMesh';
export { PX, ROOF_INK } from './roofMesh';
import { BLOCKS, DIFFICULT, OPAQUE } from '../play/vision';
import { ARENA_PIECE, arenaPiece } from './protocol';

export const SQ = 128;
export const HS = SQ + 2;

export interface Roof {
  pts: number[];
  floors: number;
  /** A flat walkable roof with a crenellated parapet (keeps, towers). */
  battlements: boolean;
  /** Corner-tower side (px) of a keep's battlements; 0 for none. */
  tower: number;
  /** A castle's keep with no pieces: how its top is drawn (as a piece's `top`); else 0. */
  top: number;
  /** Sloping up from every side to the middle (round towers). */
  cone: boolean;
  /** Index into `ROOF_TINTS` chosen by hand; -1: picked. */
  tint: number;
  /** Its material and shape (`ROOF_MATERIALS`, `ROOF_SHAPES` ids: `town::roof`), smoke-darkened
   * (smithies, kilns), weathering 0-255. */
  material: number;
  shape: number;
  smoke: boolean;
  /** (0.68 cities) What else it shows (`town::roof::mark`: 1 an awning, 2 a balcony, 3 a lantern on its
   * ridge), and the side of its footprint + 1 the first two hang over (0 none). */
  mark?: number;
  front?: number;
  wear: number;
  /** Colour variant 0-4 of the material (`ROOF_SHADES`); a yurt's felt 0-7 (`YURT_FELT`). */
  shade: number;
  /** R5 towns (115): a steppe home's yurt (the material byte's high bit, `battlemap::look_bytes`). */
  yurt: boolean;
  /** (0.68 cities) Clay tile in half-round rows down the slope (the south's and the dry lands'), not scales. */
  barrel?: boolean;
  /** A hash of where it stands. */
  idx: number;
  /** A keep's pieces (`battlemap::part_code`: 0 body, 1 round tower, 2 square tower, 3
   * forebuilding, 4 wing), how each is topped (0 open battlements, 1 a lead roof, 2 slate:
   * `town::keep_tops`), px; a palace's or a monastery's court (5, `COURT_PART`: its corners each by the
   * footprint's in the same place) and a monastery's church (9, `CHURCH_PART`); a manor's main range and
   * cross wing (7, 6); a temple's body, transept and apse (0, 4, 8: `APSE_PART`); empty for any other
   * building. */
  parts: { kind: number; top: number; pts: number[] }[];
  /** What stands on a flat one walked on. */
  plan?: RoofPlan;
}

/** (0.68 cities) What stands on a flat roof, as its interior's roof level has it (`interior::roof_plan`):
 * its grid's corner (px) and the way grid x runs (y turned right of it), then its things in squares, the
 * stairs first: `what` 0 their hatch, 1 their house (`v`: its door's square | side << 1), then `ROOF_ITEMS`
 * from 2. */
export interface RoofPlan {
  o: [number, number];
  u: [number, number];
  items: { what: number; x: number; y: number; w: number; h: number; v: number }[];
}

/** `battle::ROOF_PLAN_PART`. */
const ROOF_PLAN = 15;

/** A roof plan from its packed points (`battlemap::roof_plan_points`). */
function roofPlan(p: number[]): RoofPlan {
  const items: RoofPlan['items'] = [];
  for (let k = 4; k < p.length; k += 2) items.push({ x: p[k] & 255, y: p[k] >> 8, what: p[k + 1] & 15, w: (p[k + 1] >> 4) & 15, h: (p[k + 1] >> 8) & 15, v: p[k + 1] >> 12 });
  return { o: [p[0] * PX, p[1] * PX], u: [p[2], p[3]], items };
}

/** A roof's own number from its first corner on the map (squares). */
export const roofIdx = (x: number, y: number) => Math.imul(Math.round(x * 4), 73856093) ^ Math.imul(Math.round(y * 4), 19349663);

/** A roof's style byte (0 hip, 1 battlements, 2 cone | (tint + 1) << 2 | mark << 5: `town::roof::roof_byte`) and its
 * look (material | front << 4, shape | 0x10 smoke | shade << 5, weathering: `look_bytes`) read out. */
export function roofLook(style: number, mat: number, shape: number, wear: number) {
  const material = mat & 15;
  return { battlements: (style & 3) === 1, cone: (style & 3) === 2, tint: ((style >> 2) & 7) - 1, material, shape: shape & 15, smoke: (shape & 0x10) !== 0, mark: style >> 5, front: (mat >> 4) & 7, shade: shape >> 5, yurt: (mat & 0x80) !== 0 && !(material === 2 && (shape & 15) !== 5), barrel: (mat & 0x80) !== 0 && material === 2 && (shape & 15) !== 5, wear };
}

/**
 * A structure drawn as a vector (`battlemap::VectorShape`): points flattened and scaled by `PX`. A wall,
 * a tower and a gate carry their style after their flags (`town::wallstyle::WallStyle::code`: group,
 * tower shape, material, merlons, stone, outline, gatehouse; `render/walls.ts` `styleOf`); a gate and
 * its towers the gatehouse's form as built beside it, a gate then its side and a bent way's exit
 * (`town::gatehouse::House`; `render/walls.ts` `gateForm`). A wall's flags point is `[flags, side]`: side 1
 * where the outside (of the town, or of the castle) is left of its first point to its second, -1 right,
 * 0 unknown (`town::wallside`). Kind 20 is a star wall's bastion (`battlemap::ShapeKind::Bastion`): its
 * outline (flank's foot, flank's tip, point, tip, foot, the corner it replaced), then `[style, 0]`;
 * `size` its walls' width.
 */
export interface Shape {
  kind: number;
  size: number;
  pts: number[];
}

export interface ColorMesh {
  pos: Float32Array;
  color: Float32Array;
  /** Per vertex: the roof pattern's coordinates and code (`MeshBuilder.face`): u × d, v, code, d. */
  roof: Float32Array;
  index: Uint32Array;
}

/** What play mode needs to know of an object kind (`battlemap::KindInfo`). */
export interface KindTactics {
  /** Built-in kinds' catalog id and name. */
  id?: number;
  name?: string;
  height_ft: number;
  radius: number;
  blocks_sight: boolean;
  blocks_move: boolean;
  difficult: boolean;
}

/** Packed object kinds from here up are the chunk's uploaded sprites (`battlemap::SPRITE_KIND`). */
export const SPRITE_KIND = 1000;

/** An uploaded sprite a chunk uses: its asset id and tactical rules. */
export interface ChunkSprite extends KindTactics {
  asset: string;
  cover: number;
}

/** A built-in kind's entry in the object catalog by id: `kinds[id - 1]` for the first ones, else
 * looked up (later kinds take ids from ranges with gaps between them, `battlemap::MORE`). */
export function builtinKind<T extends { id?: number }>(kinds: T[], id: number): T | undefined {
  const k = kinds[id - 1];
  return k?.id === id ? k : kinds.find((i) => i.id === id);
}

/** The rules of an object kind: built-in (`builtinKind`) or one of the chunk's sprites. */
export function kindRules<T extends KindTactics>(kind: number, kinds: T[], sprites: ChunkSprite[]): T | ChunkSprite | undefined {
  return kind >= SPRITE_KIND ? sprites[kind - SPRITE_KIND] : builtinKind(kinds, kind);
}

export interface PreparedChunk {
  /** Per square: play mode's flags (`play/vision`: what blocks sight and movement, difficult
   * ground), worked out here rather than when sight is first worked out. */
  flags: Uint8Array;
  nObj: number;
  atmosphere: number;
  sea: number;
  /** Whose paving the chunk's cobbles are (`battlemap::Chunk::stone`: settlement index + 1 in the low 24
   * bits, its culture + 1 in the high 8; 0 none). */
  stone: number;
  /** Height offset subtracted before the half-float encoding. */
  base: number;
  /** Ground data texture (surface, edges, tier, building id) and heights texture (half floats). */
  data: Uint8Array;
  /** `data` with the ground of the squares round the chunk (`RIM` deep, `battle::Chunk::rim`), for the
   * ground's texture; null where the chunk's own edge stands in for it. */
  rimmed: Uint8Array | null;
  hdata: Uint16Array;
  heights: Float32Array;
  /** `heights` as one stands on them, on a castle's stone stairs (`standing`; null: the same). */
  stand: Float32Array | null;
  tier: Int16Array;
  surface: Uint8Array;
  raised: Uint8Array | null;
  /** Objects sorted for drawing (short first, then by y): kind, variant, x, y, rot, scale. */
  objs: Float32Array;
  /** Drop shadows of every roof, then the pitched roofs. */
  roofMesh: ColorMesh | null;
  /** The ground without what those roofs hide (`groundCut`); null: all of it. */
  groundCut: GroundCut | null;
  /** Flat battlemented roofs (few; drawn as Graphics over the mesh). */
  battlements: Roof[];
  /** The outlines (px) of the arenas' sands on it: open ground, the grid over them. */
  sands: number[][];
  shapes: Shape[];
  /** Uploaded sprites (object kinds `SPRITE_KIND` + index). */
  sprites: ChunkSprite[];
  /** (Roadmap 7, 199) Drawn lava's field on the `LS`² grid (the chunk and a `LAVA_HALO`-square ring):
   * per square (shore, scorched rock's edge), a quarter foot a step, 128 at 0; null: no lava near. */
  lava: Uint8Array | null;
}

/** The lava field's ring round the chunk (squares, `battle::LAVA_HALO`) and its grid's side. */
export const LAVA_HALO = 5;
export const LS = SQ + 2 * LAVA_HALO;

/** f32 → IEEE half bits (round to nearest). */
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
export function toHalf(v: number): number {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  const e = ((x >>> 23) & 0xff) - 127 + 15;
  let m = x & 0x7fffff;
  if (e <= 0) {
    if (e < -10) return sign;
    m = (m | 0x800000) >>> (1 - e);
    return sign | ((m + 0x1000) >>> 13);
  }
  if (e >= 31) return sign | 0x7c00;
  const h = sign | (e << 10) | (m >>> 13);
  return m & 0x1000 ? h + 1 : h;
}

/** IEEE half bits → number. */
export function fromHalf(h: number): number {
  const e = (h >> 10) & 31;
  const m = h & 1023;
  const v = e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15);
  return h & 0x8000 ? -v : v;
}

/** Decode a `battlemap::pack` payload (`kinds[kind - 1]`: the object catalog). */
export function prepareChunk(buf: ArrayBuffer, cx: number, cy: number, kinds: KindTactics[]): PreparedChunk {
  const n = SQ * SQ;
  const nh = HS * HS;
  const dv = new DataView(buf);
  const nObj = dv.getUint32(16, true);
  const atmosphere = dv.getUint32(20, true);
  const sea = dv.getFloat32(24, true);
  const stone = dv.getUint32(28, true);
  const heights = new Float32Array(buf, 32, nh);
  const tier = new Int16Array(buf, 32 + nh * 4, n);
  const surface = new Uint8Array(buf, 32 + nh * 4 + n * 2, n);
  const edges = new Uint8Array(buf, 32 + nh * 4 + n * 3, n);
  const water = new Float32Array(buf, 32 + nh * 4 + n * 4, nh);
  const objOffset = 32 + nh * 8 + n * 4;

  let min = Infinity;
  let max = -Infinity;
  for (let k = 0; k < nh; k++) {
    if (heights[k] < min) min = heights[k];
    if (heights[k] > max) max = heights[k];
  }
  const base = (min + max) / 2;
  // Road halo → filtered channels: b = road coverage (`Chunk::road_cover`: ramped across the
  // roads' edges, so the filtered 0.5 contour follows the road's line), a = kind × coverage
  // (0 earth, 0.5 cobbles, 1 bridge deck), so kind = a / b is the mean over nearby road squares.
  const roadH = new Uint8Array(buf, objOffset + nObj * 20, nh);
  const roadCover = new Uint8Array(buf, objOffset + nObj * 20 + nh, nh);
  const building = new Uint16Array(buf.slice(objOffset + nObj * 20 + 2 * nh, objOffset + nObj * 20 + 2 * nh + n * 2));
  const roofs: Roof[] = [];
  const shapes: Shape[] = [];
  const sprites: ChunkSprite[] = [];
  let raised: Uint8Array | null = null;
  // v63 countryside: field squares' furrows (`battlemap::Chunk::field`), if the chunk has fields.
  let field: Uint8Array | null = null;
  let crop: Uint8Array | null = null;
  let lava: Uint8Array | null = null;
  let rim: Uint8Array | null = null;
  {
    let o = objOffset + nObj * 20 + 2 * nh + n * 2;
    const count = dv.getUint32(o, true);
    o += 4;
    for (let b = 0; b < count; b++) {
      const m = dv.getUint8(o);
      const floors = dv.getUint8(o + 1);
      // Style 0 hip, 1 battlements, 2 cone | (tint + 1) << 2 | mark << 5 (`battlemap::roof_byte`).
      const roof = dv.getUint8(o + 2);
      // (255: a keep of pieces, listed after its outline; else the corner towers' side, a castle's
      // keep with no pieces its top in the high two bits.)
      const towerByte = dv.getUint8(o + 3);
      const tower = towerByte === 255 ? 0 : (towerByte & 63) * PX;
      const top = towerByte === 255 ? 0 : towerByte >> 6;
      // Material | front << 4, shape | 0x10 smoke | shade << 5, weathering (`battlemap::look_bytes`).
      const matByte = dv.getUint8(o + 4);
      const shapeByte = dv.getUint8(o + 5);
      const wear = dv.getUint8(o + 6);
      o += 7;
      const pts: number[] = [];
      // (Its first corner on the map, in quarter squares: the same in every chunk it is in,
      // and whatever else is built or taken away round it.)
      const at = m ? roofIdx(cx * SQ + dv.getFloat32(o, true), cy * SQ + dv.getFloat32(o + 4, true)) : b;
      for (let v = 0; v < m; v++) {
        pts.push(dv.getFloat32(o, true) * PX, dv.getFloat32(o + 4, true) * PX);
        o += 8;
      }
      const parts: Roof['parts'] = [];
      let plan: RoofPlan | undefined;
      if (towerByte === 255) {
        const np = dv.getUint8(o);
        o += 1;
        for (let q = 0; q < np; q++) {
          const [code, n] = [dv.getUint8(o), dv.getUint8(o + 1)];
          o += 2;
          if (code === ROOF_PLAN) {
            plan = roofPlan(Array.from({ length: n * 2 }, (_, v) => dv.getFloat32(o + v * 4, true)));
            o += n * 8;
            continue;
          }
          const pp: number[] = [];
          for (let v = 0; v < n; v++) {
            pp.push(dv.getFloat32(o, true) * PX, dv.getFloat32(o + 4, true) * PX);
            o += 8;
          }
          parts.push({ kind: code & 15, top: code >> 4, pts: pp });
        }
      }
      roofs.push({ pts, floors, tower, top, ...roofLook(roof, matByte, shapeByte, wear), idx: at, parts, plan });
    }
    // Walls, towers and decks, drawn as vectors (see `battlemap::pack`).
    const nShapes = o + 4 <= buf.byteLength ? dv.getUint32(o, true) : 0;
    o += 4;
    for (let k = 0; k < nShapes; k++) {
      const kind = dv.getUint8(o);
      const m = dv.getUint8(o + 1);
      const size = dv.getFloat32(o + 4, true) * PX;
      o += 8;
      const pts: number[] = [];
      for (let v = 0; v < m; v++) {
        pts.push(dv.getFloat32(o, true) * PX, dv.getFloat32(o + 4, true) * PX);
        o += 8;
      }
      shapes.push({ kind, size, pts });
    }
    if (o + n * 2 <= buf.byteLength) raised = new Uint8Array(buf.slice(o, o + n * 2));
    o += n * 2;
    const nField = o + 4 <= buf.byteLength ? dv.getUint32(o, true) : 0;
    o += 4;
    if ((nField === n || nField === 2 * n) && o + nField <= buf.byteLength) field = new Uint8Array(buf.slice(o, o + n));
    // (0.68: and what grows on each, `battle::Chunk::crop`.)
    if (field && nField === 2 * n) crop = new Uint8Array(buf.slice(o + n, o + 2 * n));
    if (nField <= 2 * n) o += nField;
    // (Roadmap 7, 199) Drawn lava's field (`battlemap::Chunk::lava_field`), if lava lies near.
    const nLava = o + 4 <= buf.byteLength ? dv.getUint32(o, true) : 0;
    o += 4;
    if (nLava === LS * LS && o + nLava * 2 <= buf.byteLength) lava = new Uint8Array(buf.slice(o, o + nLava * 2));
    o += nLava * 2;
    // Uploaded sprites (see `battlemap::pack`).
    const nSprites = o + 4 <= buf.byteLength ? dv.getUint32(o, true) : 0;
    o += 4;
    for (let k = 0; k < nSprites; k++) {
      const len = dv.getUint8(o);
      const cover = dv.getUint8(o + 1);
      const flags = dv.getUint8(o + 2);
      const radius = dv.getFloat32(o + 4, true);
      const height_ft = dv.getFloat32(o + 8, true);
      const asset = String.fromCharCode(...new Uint8Array(buf, o + 12, len));
      o += 12 + len;
      sprites.push({ asset, cover, radius, height_ft, blocks_move: !!(flags & 1), blocks_sight: !!(flags & 2), difficult: !!(flags & 4) });
    }
    // The ground round the chunk (`battle::Chunk::rim`), if it is sent.
    if (buf.byteLength - o === WS * WS - n) rim = new Uint8Array(buf, o, WS * WS - n);
  }
  // Dry squares beside water take its level, held just under their own ground: the shore then runs smoothly
  // between the squares' middles, not round their sides.
  const level = Float32Array.from(water);
  for (let k = 0; k < nh; k++) {
    if (water[k] > heights[k]) continue;
    const [x, y] = [k % HS, Math.floor(k / HS)];
    let best = -Infinity;
    for (let d = 0; d < 9; d++) {
      const [nx, ny] = [x + (d % 3) - 1, y + Math.floor(d / 3) - 1];
      if (nx < 0 || ny < 0 || nx >= HS || ny >= HS) continue;
      const q = ny * HS + nx;
      if (water[q] > heights[q] && water[q] > best) best = water[q];
    }
    if (best > -Infinity) level[k] = Math.max(Math.min(best, heights[k] - 0.6), heights[k] - 2);
  }
  const hdata = new Uint16Array(nh * 4);
  for (let k = 0; k < nh; k++) {
    hdata[k * 4] = toHalf(heights[k] - base);
    hdata[k * 4 + 1] = toHalf(Math.max(level[k], base - 60000) - base);
    const r = roadH[k];
    const cover = roadCover[k] / 255;
    // (A square beside the road takes the kind of the road beside it.)
    const kindOf = (r: number) => (r & 0x80 ? 1 : (r & 0x7f) === 1 ? 0.5 : 0);
    let kind = kindOf(r);
    // (Beside no road, a town's cobbled street: the coverage's low bit, `road_cover.rs`.)
    if (!r && roadCover[k] & 1) kind = 0.5;
    else if (!r && cover > 0) {
      const hs = HS;
      const [x, y] = [k % hs, Math.floor(k / hs)];
      for (let d = 0; d < 8 && kind === 0; d++) {
        const [nx, ny] = [x + [1, -1, 0, 0, 1, 1, -1, -1][d], y + [0, 0, 1, -1, 1, -1, 1, -1][d]];
        if (nx >= 0 && ny >= 0 && nx < hs && ny < hs && roadH[ny * hs + nx]) kind = kindOf(roadH[ny * hs + nx]);
      }
    }
    hdata[k * 4 + 2] = toHalf(cover);
    hdata[k * 4 + 3] = toHalf(kind * cover);
  }
  const data = new Uint8Array(n * 4);
  const shown = groundUnder(surface, raised, stairSquares(shapes));
  const wide = rim ? widened(shown, rim) : null;
  const paveEdge = pavingEdges(shown, wide);
  // A swamp's own water and the open natural ground round it (`battle::SWAMP_WATER` in the field
  // byte, which the generator sets from its halo, so both sides of a chunk edge agree; never a
  // river's or lake's water: those meet it along a line), so the murky tint reaches the shore the
  // heights draw: marked 255 in the 4th byte, which there holds no furrows (`builtSquare`) and a
  // building's id never takes (the shader can't tell a roof from the ground `groundUnder` shows).
  const swamp = new Uint8Array(n);
  if (field) for (let k = 0; k < n; k++) swamp[k] = field[k] === 1 && surface[k] <= 11 && !building[k] ? 255 : 0;
  for (let k = 0; k < n; k++) {
    // (A field's crop above its surface: `ground.frag` dataAt.)
    data[k * 4] = shown[k] | (crop && shown[k] === FIELD ? crop[k] << 5 : 0);
    // (Bit 64: a plaza or market square, `URBAN_PLAZA`, whose cobbles the ground lays in fans;
    // bit 128: by the paving's edge, see `pavingEdges`; bit 8: small closed relief drawn soft, the
    // edges' bit 128 (`battlemap::soft_relief`), in place of their slope-edge-south bit, which
    // nothing reads from here; bit 4: a cliff's scree, the edges' bit 64 (`battlemap::cliff`), in place
    // of their slope-edge-east bit.)
    data[k * 4 + 1] = (edges[k] & 0x33) | (edges[k] & 64 ? 4 : 0) | (edges[k] & 128 ? 8 : 0) | (raised && raised[k * 2 + 1] === 3 ? 64 : 0) | paveEdge[k];
    data[k * 4 + 2] = tier[k] & 255;
    // Building id (1..254, wrapping) for per-building roof colour and wall edges; on a field's square
    // (never a building's) its furrows (v63 countryside, `town::fields::square_byte`).
    // (A swamp's water and its shore: 255, see `swamp`.)
    data[k * 4 + 3] = building[k] ? 1 + ((building[k] - 1) % 254) : field && surface[k] === FIELD ? field[k] : swamp[k];
  }

  // (The squares round the chunk: as its own nearest, but for their ground.)
  let rimmed: Uint8Array | null = null;
  if (wide) {
    rimmed = new Uint8Array(WS * WS * 4);
    const own = (v: number) => Math.min(SQ - 1, Math.max(0, v - RIM));
    for (let y = 0, q = 0; y < WS; y++) {
      for (let x = 0; x < WS; x++, q++) {
        const k = own(y) * SQ + own(x);
        for (let c = 0; c < 4; c++) rimmed[q * 4 + c] = data[k * 4 + c];
        if (wide[q] !== shown[k]) rimmed[q * 4] = wide[q];
      }
    }
  }

  // Objects: short things first, then by y (canopies overlap downward).
  const order: number[] = [];
  for (let i = 0; i < nObj; i++) order.push(i);
  const yAt = new Float32Array(nObj);
  const tall = new Float64Array(nObj);
  for (let i = 0; i < nObj; i++) {
    yAt[i] = dv.getFloat32(objOffset + i * 20 + 8, true);
    tall[i] = kindRules(dv.getUint16(objOffset + i * 20, true), kinds, sprites)?.height_ft ?? 0;
  }
  order.sort((a, b) => tall[a] - tall[b] || yAt[a] - yAt[b]);
  const objs = new Float32Array(nObj * 6);
  order.forEach((i, j) => {
    const o = objOffset + i * 20;
    objs[j * 6] = dv.getUint16(o, true);
    // Variant, and the turned flag above it (`pack`'s 4th byte): readers take `variant % looks(kind)`,
    // which holds because every count of looks (4, 16) divides 256; `>> 8` is the flag.
    objs[j * 6 + 1] = dv.getUint8(o + 2) | (dv.getUint8(o + 3) << 8);
    objs[j * 6 + 2] = dv.getFloat32(o + 4, true);
    objs[j * 6 + 3] = dv.getFloat32(o + 8, true);
    objs[j * 6 + 4] = dv.getFloat32(o + 12, true);
    objs[j * 6 + 5] = dv.getFloat32(o + 16, true);
  });

  const roofed = roofs.length ? roofMesh(roofs, SQ * PX) : null;
  return {
    flags: arenaFlags(tacticalFlags(data, surface, raised, objs, kinds, sprites), shapes),
    nObj,
    atmosphere,
    sea,
    stone,
    base,
    data,
    rimmed,
    hdata,
    heights: heights.slice(),
    stand: standing(heights, raised),
    tier: tier.slice(),
    surface: surface.slice(),
    raised,
    objs,
    roofMesh: roofed,
    groundCut: groundCut(roofs, roofed, SQ * PX),
    battlements: roofs.filter((r) => r.battlements),
    sands: roofs.flatMap((r) => r.parts.filter((p) => p.kind === SAND && !r.battlements).map((p) => p.pts)),
    shapes,
    sprites,
    lava,
  };
}

/** Surface 17: under a building. */
const UNDER_BUILDING = 17;
/** Whether a square's 4th data byte is a building's id: not a field's furrows (surface 18) nor a
 * swamp's water mark (natural ground and water, surfaces 0-11; a building's square is a roof, 17). */
export function builtSquare(data: Uint8Array, surface: Uint8Array, k: number): boolean {
  return data[k * 4 + 3] !== 0 && surface[k] !== FIELD && surface[k] > 11;
}

/** Surface 18: a field (v63 countryside: its squares' 4th data byte is its furrows, not a building). */
export const FIELD = 18;

/** How deep the ground round a chunk is known (`battle::RIM`), and the side of the grid with it. */
export const RIM = 2;
export const WS = SQ + 2 * RIM;

/** The drawn surfaces with those round the chunk (`battle::Chunk::rim`, 255: the chunk's nearest square's), `WS`². */
function widened(shown: Uint8Array, rim: Uint8Array): Uint8Array {
  const out = new Uint8Array(WS * WS);
  const own = (v: number) => Math.min(SQ - 1, Math.max(0, v - RIM));
  let r = 0;
  for (let y = 0, q = 0; y < WS; y++) {
    for (let x = 0; x < WS; x++, q++) {
      const inside = x >= RIM && y >= RIM && x < SQ + RIM && y < SQ + RIM;
      const s = inside ? 255 : rim[r++];
      out[q] = s === 255 ? shown[own(y) * SQ + own(x)] : s;
    }
  }
  return out;
}

/** `raised`'s code of a street's squares (`URBAN_STREET`). */
const STREET = 1;

/** The halo heights as one stands on them: a castle's stone stair at its treads, over the ground drawn there or cut into
 * it (`stair_lift`: a quarter foot each from 80). Null: the ground's own everywhere. */
function standing(heights: Float32Array, raised: Uint8Array | null): Float32Array | null {
  let out: Float32Array | null = null;
  for (let k = 0; raised && k < SQ * SQ; k++) {
    if (raised[k * 2 + 1] !== STREET || !raised[k * 2]) continue;
    out ??= heights.slice();
    out[(Math.floor(k / SQ) + 1) * HS + (k % SQ) + 1] += (raised[k * 2] - 80) / 4;
  }
  return out;
}

/** A part of a castle's built stone stair (`ShapeKind::StoneStair`, `battlemap/stone_stairs.rs`). */
export const STONE_STAIR = 38;

/** A `STONE_STAIR` shape read, in chunk px (`drop` squares: `[left, right]` by its lower end, then its upper). */
export function stairPart(s: Shape) {
  const q = s.pts;
  const ends = Math.round(q[1] / PX);
  const line: [number, number][] = [];
  for (let i = 8; i + 1 < q.length; i += 2) line.push([q[i], q[i + 1]]);
  return {
    treads: Math.round(q[0] / PX),
    first: (ends & 1) !== 0,
    last: (ends & 2) !== 0,
    worn: (ends & 4) !== 0,
    half: s.size / 2,
    wall: q[2],
    drawn: q[3] > 0,
    drop: [[q[4] / PX, q[5] / PX], [q[6] / PX, q[7] / PX]],
    line,
  };
}

/** The chunk's squares under castles' stone stairs and their walls (null: none here). */
function stairSquares(shapes: Shape[]): Uint8Array | null {
  let out: Uint8Array | null = null;
  for (const s of shapes) {
    if (s.kind !== STONE_STAIR) continue;
    out ??= new Uint8Array(SQ * SQ);
    const { line, half, wall } = stairPart(s);
    const r = (half + wall) / PX;
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, ay, bx, by] = [...line[i], ...line[i + 1]].map((v) => v / PX);
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
      for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r)); y <= Math.min(SQ - 1, Math.max(ay, by) + r); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r)); x <= Math.min(SQ - 1, Math.max(ax, bx) + r); x++) {
          const [dx, dy] = [x + 0.5 - ax, y + 0.5 - ay];
          const t = dx * ux + dy * uy;
          if (t >= 0 && t <= len && Math.abs(dy * ux - dx * uy) <= r) out[y * SQ + x] = 1;
        }
      }
    }
  }
  return out;
}

/** Grounds as bits (`pavingEdges`): cobbles and dressed stone, the natural ones, a field, `Surface` 21. */
const PAVED = (1 << 14) | (1 << 19);
const WILD = 0x3ff | (1 << 13);
const FURROWS = 1 << 18;
const GRAVEL = 1 << 21;

/** 128 for each square with both paving (cobbles 14, dressed stone 19) and natural ground (0-9, 13,
 * 18), or a field (18) and other natural ground (v63 countryside: the field's crisp edge), or two natural grounds, among the
 * 3 x 3 round it (from `wide` past the chunk's sides, else clamped there, as `ground.frag`'s `dataAt`), else 0.
 * Every lookup `ground.frag`'s soft paving edge depends on lies within a square of the pixel's own,
 * so off these squares that block changes nothing and the shader skips it (it is a good part of
 * the ground's GPU time in towns). */
function pavingEdges(shown: Uint8Array, wide: Uint8Array | null): Uint8Array {
  const out = new Uint8Array(SQ * SQ);
  const [src, w, off] = wide ? [wide, WS, RIM] : [shown, SQ, 0];
  // (The grounds round each square as bits: along its row, then the three rows together.)
  const rows = new Int32Array(src.length);
  for (let k = 0; k < src.length; k++) {
    const x = k % w;
    rows[k] = (1 << src[k]) | (x > 0 ? 1 << src[k - 1] : 0) | (x < w - 1 ? 1 << src[k + 1] : 0);
  }
  for (let y = 0; y < SQ; y++) {
    for (let x = 0; x < SQ; x++) {
      const k = (y + off) * w + x + off;
      const m = rows[k] | (k >= w ? rows[k - w] : 0) | (k + w < rows.length ? rows[k + w] : 0);
      const kinds = m & (WILD | GRAVEL);
      if ((m & PAVED && m & (WILD | FURROWS)) || (m & FURROWS && m & WILD) || kinds & (kinds - 1)) out[y * SQ + x] = 128;
    }
  }
  return out;
}

/**
 * The surfaces the ground is drawn with: a square under a building, a wall, a tower or a castle's stone stair shows the
 * ground of the nearest square that isn't (roofs, walls and towers are drawn as vectors on their
 * outlines, so the squares one doesn't quite cover — round a tower, along a slanted wall, either
 * side of a curtain — show the ground round them, not a plate or a fringe of stone). Play and hover
 * keep the squares' own surfaces.
 */
function groundUnder(surface: Uint8Array, raised: Uint8Array | null, stairs: Uint8Array | null): Uint8Array {
  const out = surface.slice();
  // (`raised`: lift and urban code per square; 7 a wall, 8 a tower.)
  const under = (k: number) => !!stairs?.[k] || surface[k] === UNDER_BUILDING || (!!raised && raised[k * 2] > 0 && (raised[k * 2 + 1] === 7 || raised[k * 2 + 1] === 8));
  const seen = new Uint8Array(SQ * SQ);
  let open = 0;
  for (let k = 0; k < SQ * SQ; k++) if (!under(k)) (seen[k] = 1), open++;
  if (open === SQ * SQ) return out;
  // Breadth first from the open ground beside them, a step at a time (a square takes its first-reached
  // neighbour's: west, east, north, south in that order).
  let frontier: number[] = [];
  for (let k = 0; k < SQ * SQ; k++) {
    const x = k % SQ;
    if (seen[k] && ((x > 0 && !seen[k - 1]) || (x < SQ - 1 && !seen[k + 1]) || (k >= SQ && !seen[k - SQ]) || (k < SQ * (SQ - 1) && !seen[k + SQ]))) frontier.push(k);
  }
  while (frontier.length) {
    const next: number[] = [];
    const take = (q: number, k: number) => {
      if (seen[q]) return;
      seen[q] = 1;
      out[q] = out[k];
      next.push(q);
    };
    for (const k of frontier) {
      const x = k % SQ;
      if (x > 0) take(k - 1, k);
      if (x < SQ - 1) take(k + 1, k);
      if (k >= SQ) take(k - SQ, k);
      if (k < SQ * (SQ - 1)) take(k + SQ, k);
    }
    frontier = next;
  }
  // (A chunk all under one building keeps the building's.)
  return out;
}

/** Long things laid along their turn (by catalog name): the rectangle that blocks, [half length, half
 * width] in squares at scale 1 (a hedge a section a square long, as runs are set five feet apart). */
const LONG_FOOTPRINT = new Map([
  ['hedge', [0.49, 0.29]],
  // v63 castles: a kitchen garden's rows and wattle fence.
  ['vegetable row', [0.98, 0.3]],
  ['wattle fence', [0.49, 0.12]],
  // Roadmap 6 R6 fences (`town::fence::KINDS`): pieces end to end, five feet apart.
  ['picket fence', [0.49, 0.1]],
  ['iron railing', [0.49, 0.1]],
  ['stockade', [0.49, 0.22]],
  ['gate', [0.49, 0.1]],
]);

/**
 * Per square: what blocks sight and movement and what is difficult ground (`play/vision`
 * flags): buildings, curtain walls and towers; water and lava underfoot; objects (trunks and
 * rocks where they stand, not a tree's whole canopy; brush and hazards over their spread).
 */
function tacticalFlags(data: Uint8Array, surface: Uint8Array, raised: Uint8Array | null, objs: Float32Array, kinds: KindTactics[], sprites: ChunkSprite[]): Uint8Array {
  const f = new Uint8Array(SQ * SQ);
  for (let k = 0; k < SQ * SQ; k++) {
    let v = 0;
    if (data[k * 4 + 1] & 16 || (surface[k] >= 10 && surface[k] <= 12)) v |= DIFFICULT;
    if (builtSquare(data, surface, k) || (raised && raised[k * 2] > 0 && (raised[k * 2 + 1] === 7 || raised[k * 2 + 1] === 8))) v |= OPAQUE | BLOCKS;
    f[k] = v;
  }
  for (let o = 0; o < objs.length; o += 6) {
    const inf = kindRules(objs[o], kinds, sprites);
    if (!inf) continue;
    const v = (inf.blocks_sight ? OPAQUE : 0) | (inf.blocks_move ? BLOCKS : 0) | (inf.difficult ? DIFFICULT : 0);
    if (!v) continue;
    const [x, y, scale] = [objs[o + 2], objs[o + 3], objs[o + 5]];
    const long = objs[o] < SPRITE_KIND && inf.name !== undefined ? LONG_FOOTPRINT.get(inf.name) : undefined;
    if (long) {
      // Every square the piece is drawn across (points over its rectangle a tenth of a square apart), so
      // pieces set end to end block an unbroken line, slanted too.
      const [c, s] = [Math.cos(objs[o + 4]), Math.sin(objs[o + 4])];
      const [hl, hw] = [long[0] * scale, long[1] * scale];
      for (let u = -hl; u <= hl + 1e-6; u += Math.min(0.1, hl)) {
        for (let w = -hw; w <= hw + 1e-6; w += Math.min(0.1, hw)) {
          const [i, j] = [Math.floor(x + c * u - s * w), Math.floor(y + s * u + c * w)];
          if (i >= 0 && j >= 0 && i < SQ && j < SQ) f[j * SQ + i] |= v;
        }
      }
      continue;
    }
    const reach = Math.max(0.5, inf.radius * scale * (v & (OPAQUE | BLOCKS) ? 0.5 : 0.8));
    for (let j = Math.max(0, Math.floor(y - reach)); j <= Math.min(SQ - 1, Math.floor(y + reach)); j++) {
      for (let i = Math.max(0, Math.floor(x - reach)); i <= Math.min(SQ - 1, Math.floor(x + reach)); i++) {
        if ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 <= reach * reach) f[j * SQ + i] |= v;
      }
    }
  }
  return f;
}

/** An arena's pieces on its open sand, their rules put on the squares they cover (each unit of a piece the square its
 * middle is on, and every square whose middle it covers). */
function arenaFlags(f: Uint8Array, shapes: PreparedChunk['shapes']): Uint8Array {
  for (const s of shapes) {
    if (s.kind !== ARENA_PIECE) continue;
    const p = arenaPiece(s.pts, PX);
    const v = (p.rules & 2 ? OPAQUE : 0) | (p.rules & 1 ? BLOCKS : 0) | (p.rules & 4 ? DIFFICULT : 0);
    if (!(p.rules & 8) || !v) continue;
    const [ox, oy, ux, uy] = [p.at[0] / PX, p.at[1] / PX, p.axis[0], p.axis[1]];
    const mark = (i: number, j: number) => {
      if (i >= 0 && j >= 0 && i < SQ && j < SQ) f[j * SQ + i] |= v;
    };
    for (let y = p.y; y < p.y + p.h; y++) {
      for (let x = p.x; x < p.x + p.w; x++) {
        const [i, j] = [Math.floor(ox + ux * (x + 0.5) - uy * (y + 0.5)), Math.floor(oy + uy * (x + 0.5) + ux * (y + 0.5))];
        mark(i, j);
        for (let b = j - 1; b <= j + 1; b++) {
          for (let a = i - 1; a <= i + 1; a++) {
            const [dx, dy] = [a + 0.5 - ox, b + 0.5 - oy];
            const [gx, gy] = [dx * ux + dy * uy - x, dy * ux - dx * uy - y];
            if (gx >= 0 && gy >= 0 && gx < 1 && gy < 1) mark(a, b);
          }
        }
      }
    }
  }
  return f;
}

/** The typed-array buffers of a prepared chunk (to transfer it between threads). */
export function chunkTransfer(c: PreparedChunk): Transferable[] {
  const t: Transferable[] = [c.flags.buffer, c.data.buffer, c.hdata.buffer, c.heights.buffer, c.tier.buffer, c.surface.buffer, c.objs.buffer];
  if (c.raised) t.push(c.raised.buffer);
  if (c.stand) t.push(c.stand.buffer);
  if (c.rimmed) t.push(c.rimmed.buffer);
  if (c.lava) t.push(c.lava.buffer);
  if (c.roofMesh) t.push(c.roofMesh.pos.buffer, c.roofMesh.color.buffer, c.roofMesh.roof.buffer, c.roofMesh.index.buffer);
  if (c.groundCut) t.push(c.groundCut.pos.buffer, c.groundCut.index.buffer);
  return t;
}
