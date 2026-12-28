// Roof meshes, run in the generator workers (`battlePrep.ts`): pitched, domed and flat roofs
// tessellated into one vertex-coloured mesh.
import earcut from 'earcut';
import { ARENA_SAND_RGB, arenaWallRgb, FELT, roofRgb, ROOF_MATERIAL_RGB, STANDS_RGB, TIER, YURT_FELT } from './protocol';
import { domeSpots, frame, isConvex, rangesRoof, ridgeEnds, roofParts, roundOutline as roundEaves, signedArea, straighten, unionEdges } from './roofGeom';
import type { ColorMesh, Roof } from './battlePrep';
import { PX } from '../render/scale';
import { INK, FT } from '../render/pen';
import { shade as shadeHex } from './color';
import { flatDetails, frontDetails, lantern, pitchedDetails } from './roofDetails';

export { PX };

// Roof tints: terracotta, slate, thatch, weathered shingle, moss.
export const ROOF_TINTS = [0x995742, 0x5c6470, 0xa88b5c, 0x7a6656, 0x7f7b54];
export const ROOF_INK = INK;
/** Ink weights (chunk px): round a roof between the big props' (stalls, carts: 0.055 sq), a little over the
 * sprites' `LINE` inside it (0.032); never thinner on screen than at 29 px a square (`colormesh.vert`),
 * as the mipmapped sprites' ink. */
const INK_OUT = 0.055 * PX;
const INK_LINE = 0.032 * PX;


/** Keep the part of a polygon where (p - o)·n <= 0. */
function clipHalf(pts: number[], ox: number, oy: number, nx: number, ny: number): number[] {
  const out: number[] = [];
  const m = pts.length / 2;
  for (let i = 0; i < m; i++) {
    const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[((i + 1) % m) * 2], pts[((i + 1) % m) * 2 + 1]];
    const da = (ax - ox) * nx + (ay - oy) * ny;
    const db = (bx - ox) * nx + (by - oy) * ny;
    if (da <= 0) out.push(ax, ay);
    if (da <= 0 !== db <= 0) {
      const t = da / (da - db);
      out.push(ax + (bx - ax) * t, ay + (by - ay) * t);
    }
  }
  return out;
}

/** Chunk pixels per foot. */
/** The roof pattern code of soot round a smithy's chimney (`colormesh.frag`; materials are 0-11). */
export const SOOT = 12;

/** Triangles with a per-vertex straight-alpha colour; roof faces carry their material's pattern
 * (`colormesh.frag`), everything else (lines, outlines, shadows) is plain. */
export class MeshBuilder {
  pos: number[] = [];
  color: number[] = [];
  roof: number[] = [];
  index: number[] = [];
  /** The roof drawn now: its material (`ROOF_MATERIALS` id), its pattern code (material + 16 ×
   * weathering 0-15) and an offset along its courses (ft) so neighbours' tiles don't line up. */
  mat = 3;
  code = -1;
  seed = 0;

  /** A vertex (its index): u (ft) is weighted by d, divided back in the shader, so a face converging on
   * an apex (d 0 there) has its courses' u run along the rays to it. */
  vert(x: number, y: number, c: number, a: number, u = 0, v = 0, code = -1, d = 1): number {
    this.pos.push(x, y);
    this.color.push(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, a);
    this.roof.push(u * d, v, code, d);
    return this.pos.length / 2 - 1;
  }

  /** A convex roof face (a fan from its first corner) in the current pattern; per corner u along the
   * courses and v up the slope from the eave (ft), and d (see `vert`). */
  face(pts: number[], uvd: number[], c: number, a = 1, code = this.code) {
    const v0 = this.pos.length / 2;
    const m = pts.length / 2;
    for (let i = 0; i < m; i++) this.vert(pts[i * 2], pts[i * 2 + 1], c, a, uvd[i * 3], uvd[i * 3 + 1], code, uvd[i * 3 + 2]);
    for (let i = 1; i + 1 < m; i++) this.index.push(v0, v0 + i, v0 + i + 1);
  }

  /** Any simple polygon in the current pattern, its u and v from `uv` (ft). */
  patch(pts: number[], uv: (x: number, y: number) => [number, number], c: number, a = 1) {
    const tri = earcut(pts);
    if (!tri.length) return;
    const v0 = this.pos.length / 2;
    for (let i = 0; i < pts.length; i += 2) this.vert(pts[i], pts[i + 1], c, a, ...uv(pts[i], pts[i + 1]), this.code);
    for (const t of tri) this.index.push(v0 + t);
  }

  tri(a: number, b: number, c: number) {
    this.index.push(a, b, c);
  }

  poly(pts: number[], c: number, a = 1) {
    const tri = earcut(pts);
    if (!tri.length) return;
    const v0 = this.pos.length / 2;
    for (let i = 0; i < pts.length; i += 2) this.vert(pts[i], pts[i + 1], c, a);
    for (const t of tri) this.index.push(v0 + t);
  }

  /** A butt-capped line `w` wide, extended by `ext` past each end: its vertices on the middle, the
   * unit normal and side in `roof` (code -2 - w/2; the side ±2 for ink, kept at least as wide as at 29 px
   * a square), widened in `colormesh.vert` to at least a screen pixel plus one to antialias its sides
   * (`colormesh.frag`). */
  line(ax: number, ay: number, bx: number, by: number, w: number, c: number, a: number, ext = 0) {
    const l = Math.hypot(bx - ax, by - ay);
    if (l < 1e-6) return;
    const [ux, uy] = [(bx - ax) / l, (by - ay) / l];
    const [sx, sy, ex, ey] = [ax - ux * ext, ay - uy * ext, bx + ux * ext, by + uy * ext];
    const v0 = this.pos.length / 2;
    const code = -2 - w / 2;
    const ink = c === ROOF_INK ? 2 : 1;
    for (const [x, y, k] of [
      [sx, sy, ink],
      [ex, ey, ink],
      [ex, ey, -ink],
      [sx, sy, -ink],
    ]) {
      this.pos.push(x, y);
      this.color.push(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, a);
      this.roof.push(-uy, ux, code, k);
    }
    this.index.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
  }

  /** A closed outline (square joins). */
  outline(pts: number[], w: number, c: number, a = 1) {
    const m = pts.length / 2;
    for (let i = 0; i < m; i++) this.line(pts[i * 2], pts[i * 2 + 1], pts[((i + 1) % m) * 2], pts[((i + 1) % m) * 2 + 1], w, c, a, w / 2);
  }

  /** A shape's ink, laid under it: the shape itself, its corners moved out by `w` in `colormesh.vert`, and at least a
   * screen pixel (a thinner rim breaks into dots). */
  ink(pts: number[], w: number) {
    const tri = earcut(pts);
    const m = pts.length / 2;
    const sg = signedArea(pts) > 0 ? 1 : -1;
    const out = (i: number, j: number): [number, number] => {
      const [ex, ey] = [pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]];
      const l = Math.hypot(ex, ey) || 1;
      return [(sg * ey) / l, (-sg * ex) / l];
    };
    const v0 = this.pos.length / 2;
    for (let i = 0; i < m; i++) {
      const [ax, ay] = out((i + m - 1) % m, i);
      const [bx, by] = out(i, (i + 1) % m);
      const k = Math.max(0.35, 1 + ax * bx + ay * by);
      this.vert(pts[i * 2], pts[i * 2 + 1], ROOF_INK, 1);
      this.roof.splice(-4, 4, (ax + bx) / k, (ay + by) / k, -1.25, w);
    }
    for (const t of tri) this.index.push(v0 + t);
  }

  build(): ColorMesh {
    return { pos: new Float32Array(this.pos), color: new Float32Array(this.color), roof: new Float32Array(this.roof), index: new Uint32Array(this.index) };
  }
}

/** Pitched, domed and flat roofs, each face patterned in its material (`colormesh.frag`), ridges,
 * hips and an inked eave; drop shadows of every roof (battlemented ones included) first. `span`: a chunk's
 * side (px): a roof over its edge is in each chunk it reaches, its shadow and its awning only in its own (`owned`). `shadows` false:
 * without the shadows they cast on the ground and what stands on a flat one (`interior/terrace.ts`). */
export function roofMesh(roofs: Roof[], span = 0, shadows = true): ColorMesh {
  const g = new MeshBuilder();
  for (const roof of roofs) {
    if (!shadows || !owned(roof, span)) continue;
    const off = PX * (0.25 + 0.3 * roof.floors);
    const round = roundOutline(roof);
    // (A coaching inn's gatehouse roof standing proud of its eaves casts its shadow with the building's, one shade.)
    const bay = roof.battlements || roof.pts.length < 6 ? null : gateBay(roof);
    for (const pts of courtRanges(roof) ?? [round ?? roof.pts]) {
      g.poly(
        (bay?.roofed ? withGate(pts, bay) : pts).map((v) => v + off),
        0x000000,
        0.28,
      );
    }
  }
  for (const roof of roofs) {
    if (roof.battlements || roof.pts.length < 6) continue;
    const base = roof.tint >= 0 && roof.tint < ROOF_TINTS.length && roof.shade === 2 ? ROOF_TINTS[roof.tint] : (ROOF_MATERIAL_RGB[roof.material] === undefined ? ROOF_TINTS[3] : roofRgb(roof.material, roof.shade));
    // (A generated roof a touch lighter or darker than its neighbour in the same colour.)
    const tint = roof.tint >= 0 || roof.shape === FLAT ? base : shadeHex(base, 0.955 + 0.09 * ((((roof.idx * 1597334677) >>> 0) % 1024) / 1023));
    g.mat = roof.barrel ? BARREL : roof.material === 12 ? 1 : roof.material < ROOF_MATERIAL_RGB.length ? roof.material : 3; // (stone: slate's pattern)
    g.code = g.mat + 16 * Math.min(15, roof.wear >> 4);
    g.seed = (((roof.idx * 2654435761) >>> 0) % 509) * 0.73;
    // (Ranges, halls and wings of a domed roof behind parapets, as flat ones.)
    const flat = roof.shape === FLAT || (roof.shape === DOME && !roof.cone);
    // A palace round its court: a hipped (or flat) range along each side, the court open to the sky.
    const ranges = courtRanges(roof);
    if (ranges) {
      // (Pitched: a range along each side, each as deep as the court leaves it, under one roof with
      // valleys at the court's corners, not four mitred hips whose ridges miss where sides differ.)
      if (flat) for (const part of ranges) flatRoof(g, part, tint);
      else {
        // (A side with next to no depth, a court reaching the eaves, has no range of its own.)
        const sides = sideRanges(roof.pts, roof.parts.find((p) => p.kind === COURT)!.pts).filter((r) => r.length > 0);
        if (sides.length) rangesMesh(g, sides, tint, false);
        else for (const part of ranges) flatRoof(g, part, tint);
      }
      g.outline(roof.pts, INK_OUT, ROOF_INK);
      g.outline(roof.parts.find((p) => p.kind === COURT)!.pts, INK_OUT, ROOF_INK);
      const church = roof.parts.find((p) => p.kind === CHURCH);
      if (church && church.pts.length === 8) churchRoof(g, church.pts, tint);
      // (A coaching inn round its yard: its gatehouse over the carriage arch on the street front.)
      archMouth(g, roof, tint, flat);
      continue;
    }
    // An arena: its stands stepping down to the sand, open to the sky.
    const sand = roof.parts.find((p) => p.kind === SAND);
    if (sand) {
      arenaRing(g, roof.pts, sand.pts, STANDS_RGB[sand.top] ?? tint, sand.top, roof.parts.filter((p) => p.kind === ARENA_GATE).map((p) => p.pts), tint, roof.parts.find((p) => p.kind === ARENA_DOOR)?.pts);
      continue;
    }
    // (A city's town hall on its arcade: the piers along its front, the roof's eave over them.)
    // (A coaching inn's carriage arch is no arcade: a roofed passage under the range's own roof, `archMouth`.)
    if (!roof.parts.some((p) => p.kind === RANGE)) arcadePiers(g, roof);
    // A city's town hall's belfry (`town::belfry`): the hall hipped (or flat), the tower over its
    // corner (`belfryTop`).
    const belfry = roof.parts.find((p) => p.kind === SQUARE_TOWER);
    const hall = roof.parts.find((p) => p.kind === BODY);
    if (belfry && hall && belfry.pts.length === 8) {
      if (flat) flatRoof(g, hall.pts, tint);
      else {
        const hp = roofParts(hall.pts).map((p) => p.pts);
        for (const part of hp) hipRoof(g, part, tint);
        if (hp.length > 1) for (const part of hp) g.outline(part, INK_LINE, ROOF_INK);
      }
      g.outline(hall.pts, INK_OUT, ROOF_INK);
      belfryTop(g, belfry.pts);
      continue;
    }
    // A temple of pieces: the nave's ridge along its body to the apse, the apse a half cone, the
    // transept hipped across it (a big one's crossing under a squat tower's spire, or a dome).
    if (roof.parts.some((p) => p.kind === APSE)) {
      templeRoof(g, roof, tint);
      g.outline(roof.pts, INK_OUT, ROOF_INK);
      continue;
    }
    // A manor: its main range hipped along it, its cross wing over the family end hipped across it
    // (a cross gable), drawn over the range's end and inked round (both flat behind parapets in the
    // dry lands).
    const range = roof.parts.find((p) => p.kind === MAIN_RANGE);
    const wing = roof.parts.find((p) => p.kind === CROSS_WING);
    if (range && wing && !roof.cone && roof.shape === DOME) {
      domeRoof(g, roof.pts, tint);
      g.outline(roof.pts, INK_OUT, ROOF_INK);
      continue;
    }
    if (range && wing) {
      if (flat) {
        flatRoof(g, range.pts, tint);
        flatRoof(g, wing.pts, tint);
        g.outline(wing.pts, INK_LINE, ROOF_INK);
      } else crossGable(g, roof.pts, range.pts, wing.pts, tint, roof.shape === GABLE);
      g.outline(roof.pts, INK_OUT, ROOF_INK);
      continue;
    }
    if (!roof.cone && roof.shape === DOME) {
      domeRoof(g, roof.pts, tint);
      if (shadows) flatDetails(g, roof, roof.material === 11 ? tint : PLASTER);
      g.outline(roof.pts, INK_OUT, ROOF_INK);
      continue;
    }
    // (R5 towns, 114: a steppe home's low felt or turf roof, no parapet.)
    if (!roof.cone && roof.shape === FLAT && (roof.material === HIDE || roof.material === TURF)) {
      const parts = roofParts(roof.pts).map((p) => p.pts);
      for (const part of parts) lowRoof(g, part, tint, roof.material === TURF);
      if (roof.smoke) smoke(g, parts[0], 0.28);
      if (parts.length > 1) for (const part of parts) g.outline(part, INK_LINE, ROOF_INK);
      g.outline(roof.pts, INK_OUT, ROOF_INK);
      continue;
    }
    if (!roof.cone && flat) {
      flatRoof(g, roof.pts, tint);
      if (roof.smoke) smoke(g, roof.pts, clearSpot(roof), 0x6e5a46);
      if (shadows) flatDetails(g, roof, tint);
      g.outline(roof.pts, INK_OUT, ROOF_INK);
      if (owned(roof, span)) frontDetails(g, roof);
      continue;
    }
    // (Roadmap 7, 163: an L, a U or a court, `town::wings`: each range hipped or gabled, the roof the
    // highest of them, valleys where they meet.)
    const wings = roof.parts.filter((p) => p.kind === RANGE).map((p) => p.pts);
    if (wings.length > 1 && !roof.cone && (roof.shape === HIP || roof.shape === GABLE)) {
      rangesMesh(g, wings, tint, roof.shape === GABLE);
      if (roof.smoke) smoke(g, wings[0], 0.28);
      else pitchedDetails(g, { ...roof, floors: 1 }, wings[0], tint);
      // (Inked round the ranges, not the footprint: a court's gateway range runs on over its arch.)
      for (const [ax, ay, bx, by] of unionEdges(wings)) g.line(ax, ay, bx, by, INK_OUT, ROOF_INK, 1, INK_OUT / 2);
      archMouth(g, roof, tint, false);
      lantern(g, roof, wings[0]);
      if (owned(roof, span)) frontDetails(g, roof);
      continue;
    }
    const round = roof.cone ? null : roundOutline(roof);
    if (round) {
      // (Felt whatever the material, unless tinted by hand.)
      // (R5 towns, 115: a yurt its own felts; a felt hall's or a shrine's as they were.)
      const hand = roof.tint >= 0 && roof.tint < ROOF_TINTS.length && roof.shade === 2;
      const yurt = !hand && roof.yurt;
      const felts = yurt ? YURT_FELT : FELT;
      // (R5 towns, 114: a felt hall, temple or inn, its ring wider than any yurt's, a yurt's roof scaled up.)
      const hall = !hand && !yurt && ringRadius(round) > HALL_RING;
      const felt = hand ? tint : hall ? HALL_FELT[roof.shade] ?? HALL_FELT[0] : felts[roof.shade] ?? felts[0];
      if (hall) hallRoof(g, round, felt);
      else roundRoof(g, round, felt, yurt ? FELT_BAND[roof.shade] ?? null : null, yurt && (roof.shade === 7 || roof.shade === 5));
      if (roof.smoke) smoke(g, round, 0.5);
      g.outline(round, INK_OUT, ROOF_INK);
      yurtDoor(g, round, felt);
      continue;
    }
    // Footprints drawn by hand may be concave: a roof on each convex part, valleys between.
    const parts = roofParts(roof.pts).map((p) => p.pts);
    for (const part of parts) {
      if (roof.cone || roof.shape === CONE) coneRoof(g, part, tint);
      else if (roof.shape === GABLE) gableRoof(g, part, tint);
      else hipRoof(g, part, tint);
    }
    if (roof.smoke) smoke(g, parts[0], roof.cone || roof.shape === CONE ? 0.5 : 0.28);
    if (parts.length > 1) for (const part of parts) g.outline(part, INK_LINE, ROOF_INK);
    g.outline(roof.pts, INK_OUT, ROOF_INK);
    if (parts.length === 1 && !roof.cone) {
      pitchedDetails(g, roof, parts[0], tint);
      if (roof.shape === HIP || roof.shape === GABLE) lantern(g, roof, parts[0]);
    }
    if (!roof.cone && owned(roof, span)) frontDetails(g, roof);
  }
  return g.build();
}

/** Whether a chunk `span` px across is the one that draws a roof's shadow: the middle of its main part lies in it (in
 * all four round a corner, its shadow lay four deep, over the roofs of the chunks drawn before). */
function owned(roof: Roof, span: number): boolean {
  if (!span || roof.pts.every((v) => v >= 0 && v < span)) return true;
  const p = mainPart(roof.pts);
  const mid = (o: number) => p.reduce((a, v, i) => (i % 2 === o ? a + v : a), 0) / (p.length / 2);
  return [mid(0), mid(1)].every((v) => v >= 0 && v < span);
}

/** The biggest convex part of an L's (or the like's) footprint: where its hatch and awning go. */
function mainPart(pts: number[]): number[] {
  return roofParts(pts).map((p) => p.pts).reduce((a, b) => (Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a));
}

/** Roof shapes (`town::roof::Shape`). */
const HIP = 0;
const GABLE = 1;
const CONE = 2;
const DOME = 3;
const FLAT = 4;
/** Clay tile laid in barrel rows (`Roof.barrel`): a pattern of its own (`colormesh.frag`). */
const BARREL = 13;
/** Roof materials (`ROOF_MATERIALS`): turf, hide (felt). */
const TURF = 4;
const HIDE = 9;
const ROUND = 5;

/** A palace's court among its pieces (`battlemap::COURT_PART`); a manor's cross wing and main range
 * (`battlemap::CROSS_WING_PART`, `MAIN_RANGE_PART`). */
const COURT = 5;
const CROSS_WING = 6;
const MAIN_RANGE = 7;
/** A range of an L, a U or a court (`battlemap::RANGE_PART`). */
const RANGE = 11;
/** An arena's sand inside its stands (`battlemap::SAND_PART`), and a roofed passage through them (`ARENA_GATE_PART`). */
export const SAND = 12;
const ARENA_GATE = 13;
/** Its street door (`ARENA_DOOR_PART`): the ends of its opening. */
const ARENA_DOOR = 14;
/** A temple's pieces (`town::temple`): its body (nave and choir), its transept, its apse
 * (`battlemap::APSE_PART`). */
const BODY = 0;
/** The convex hull of points (anticlockwise in screen axes; monotone chain). */
function hull(p: [number, number][]): [number, number][] {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [];
  for (const q of s) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: [number, number][] = [];
  for (const q of s.reverse()) {
    while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

/** A town hall's belfry (`battlemap::part_code`: a square tower). */

const SQUARE_TOWER = 2;
/** A city's arcaded town hall's open front, or a coaching inn's carriage arch's mouth
 * (`battlemap::ARCADE_PART`): its corners along the front, then a square in. */
const ARCADE = 10;

/** The piers of a town hall's open arcade along its front (`ARCADE`), stone, 2 squares apart from end to
 * end, standing out past the eave drawn over them, the shade of the arcade between them. */
function arcadePiers(g: MeshBuilder, roof: Roof) {
  const front = roof.parts.find((p) => p.kind === ARCADE);
  if (!front || front.pts.length !== 8) return;
  const [ax, ay, bx, by, cx, cy] = front.pts;
  const len = Math.hypot(bx - ax, by - ay);
  if (len < PX) return;
  const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
  // (Out: away from the square in.)
  let [nx, ny] = [-uy, ux];
  if (nx * (cx - bx) + ny * (cy - by) > 0) [nx, ny] = [-nx, -ny];
  const shade = PX * 0.32;
  g.line(ax + nx * shade * 0.5, ay + ny * shade * 0.5, bx + nx * shade * 0.5, by + ny * shade * 0.5, shade, 0x000000, 0.28);
  const n = Math.max(1, Math.round(len / (2 * PX)));
  const r = PX * 0.24;
  for (let k = 0; k <= n; k++) {
    const t = (len * k) / n;
    const [px, py] = [ax + ux * t + nx * r * 0.6, ay + uy * t + ny * r * 0.6];
    const sq = [px - ux * r - nx * r, py - uy * r - ny * r, px + ux * r - nx * r, py + uy * r - ny * r, px + ux * r + nx * r, py + uy * r + ny * r, px - ux * r + nx * r, py - uy * r + ny * r];
    g.poly(
      sq.map((v) => v + PX * 0.12),
      0x000000,
      0.3,
    );
    g.poly(sq, 0xb4ad9e);
    g.outline(sq, INK_LINE, ROOF_INK);
  }
}

/** A town hall's belfry (`SQUARE_TOWER`, its four corners) over the hall's roof: its long shadow
 * (two storeys over the hall and a steep spire's point beyond), the top of its stone walls, a steep
 * spire of verdigris copper, the open bell lantern on top (stone posts, the dark between them, the
 * bell gilt). */
function belfryTop(g: MeshBuilder, pts: number[]) {
  let [cx, cy] = [0, 0];
  for (let i = 0; i < 8; i += 2) [cx, cy] = [cx + pts[i] / 4, cy + pts[i + 1] / 4];
  const off = PX * 2.2;
  const sq: [number, number][] = [];
  for (let i = 0; i < 8; i += 2) sq.push([pts[i], pts[i + 1]], [pts[i] + off, pts[i + 1] + off]);
  sq.push([cx + PX * 4.2, cy + PX * 4.2]);
  g.poly(hull(sq).flat(), 0x000000, 0.32);
  // (Its walls' top, stone, round the spire's eaves.)
  g.poly(pts, 0xb3aa98);
  g.outline(pts, INK_OUT, ROOF_INK);
  const at = (f: number) => pts.map((v, i) => (i % 2 ? cy : cx) + (v - (i % 2 ? cy : cx)) * f);
  const spire = at(0.86);
  // The spire's faces: the lit one pale, the far ones deep (a steep pitch), courses and hips.
  const tint = 0x6a9282;
  const ccw = signedArea(spire) > 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay, bx, by] = [spire[i * 2], spire[i * 2 + 1], spire[((i + 1) % 4) * 2], spire[((i + 1) % 4) * 2 + 1]];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    let [nx, ny] = [(by - ay) / l, -(bx - ax) / l];
    if (!ccw) [nx, ny] = [-nx, -ny];
    const lit = (-(nx + ny) / Math.SQRT2 + 1) / 2;
    g.poly([ax, ay, bx, by, cx, cy], shadeHex(tint, 0.86 + 0.28 * lit));
    for (let k = 1; k < 4; k++) {
      const t = k / 4;
      g.line(ax + (cx - ax) * t, ay + (cy - ay) * t, bx + (cx - bx) * t, by + (cy - by) * t, INK_LINE, shadeHex(tint, 0.72), 0.8);
    }
  }
  for (let i = 0; i < 8; i += 2) g.line(spire[i], spire[i + 1], cx, cy, INK_LINE, ROOF_INK, 1);
  g.outline(spire, INK_OUT, ROOF_INK);
  // The open lantern on top: a stone post at each corner, the dark of its arches between, the bell.
  const lant = at(0.3);
  g.poly(lant.map((v) => v + PX * 0.18), 0x000000, 0.3);
  g.poly(lant, 0x2a2622);
  // (A post: corner P, a third of the way to each corner beside it.)
  const post = (i: number) => {
    const [px, py, qx, qy, rx, ry] = [lant[i], lant[i + 1], lant[(i + 2) % 8], lant[(i + 3) % 8], lant[(i + 6) % 8], lant[(i + 7) % 8]];
    const r = 0.3;
    const [dx, dy, ex, ey] = [(qx - px) * r, (qy - py) * r, (rx - px) * r, (ry - py) * r];
    return [px, py, px + dx, py + dy, px + dx + ex, py + dy + ey, px + ex, py + ey];
  };
  for (let i = 0; i < 8; i += 2) {
    const p = post(i);
    g.poly(p, 0xd6cbb2);
    g.outline(p, INK_LINE, ROOF_INK);
  }
  const br = Math.hypot(lant[2] - lant[0], lant[3] - lant[1]) * 0.22;
  const bell: number[] = [];
  for (let k = 0; k < 10; k++) bell.push(cx + br * Math.cos((k * Math.PI) / 5), cy + br * Math.sin((k * Math.PI) / 5));
  g.poly(bell, 0xc9a13e);
  g.outline(bell, INK_LINE, ROOF_INK);
  g.outline(lant, INK_LINE, ROOF_INK);
}

/** A coaching inn's gate passage (`ARCADE`: its front along the street, then a square in) in its frame: `p(t, d)`
 * t along the street front from its first corner (px), d out to the street (the yard's side negative); `len` the
 * lane's width; `depth` the passage's, from the street eave to the yard's (0: not measured); `roofed` where its
 * gatehouse roof is drawn (a pitched roof and a depth). */
interface GateBay {
  p: (t: number, d: number) => [number, number];
  len: number;
  depth: number;
  ux: number;
  uy: number;
  nx: number;
  ny: number;
  roofed: boolean;
  /** Where the yard's ground lies past the yard's mouth: the court, else none (outside the ranges). */
  court: number[] | null;
  arms: number[][];
}

/** The gatehouse roof's reach past the eaves (street, yard) and past the lane's sides. */
const GATE_OUT = 2.5 * FT;
const GATE_IN = 1.75 * FT;
const GATE_SIDE = 0.6 * FT;

/** A coaching inn's gate passage (`GateBay`): round its yard (a court) or an L/U of ranges; null for any other
 * roof. Its depth measured by three chords along the lane (its two sides a touch in, and its middle) through
 * the range it crosses, which must all enter at the street eave and leave together 2 to 8 squares in. */
function gateBay(roof: Roof): GateBay | null {
  const front = roof.parts.find((p) => p.kind === ARCADE);
  if (!front || front.pts.length !== 8 || roof.cone) return null;
  const courtPart = roof.parts.find((p) => p.kind === COURT);
  const flat = roof.shape === FLAT || (roof.shape === DOME && !roof.cone);
  let arms: number[][];
  if (courtPart && roof.pts.length === 8 && courtPart.pts.length === 8) arms = sideRanges(roof.pts, courtPart.pts);
  else {
    arms = roof.parts.filter((p) => p.kind === RANGE).map((p) => p.pts);
    if (arms.length < 2 || (roof.shape !== HIP && roof.shape !== GABLE)) return null;
  }
  const [ax, ay, bx, by, cx, cy] = front.pts;
  const len = Math.hypot(bx - ax, by - ay);
  if (len < PX) return null;
  const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
  // (Out: away from the square in.)
  let [nx, ny] = [-uy, ux];
  if (nx * (cx - bx) + ny * (cy - by) > 0) [nx, ny] = [-nx, -ny];
  const p = (t: number, d: number): [number, number] => [ax + ux * t + nx * d, ay + uy * t + ny * d];
  let depth = 0;
  let best: number[] | null = null;
  for (const arm of arms) {
    if (arm.length !== 8) continue;
    let [cxm, cym] = [0, 0];
    for (let i = 0; i < 4; i++) [cxm, cym] = [cxm + arm[i * 2] / 4, cym + arm[i * 2 + 1] / 4];
    let [lo, hi, ok] = [Infinity, 0, true];
    for (const t of [0.12 * PX, len / 2, len - 0.12 * PX]) {
      const [mx, my] = p(t, -0.02 * PX);
      const [t0, t1] = chord(arm, mx, my, -nx, -ny, cxm, cym, 12 * PX);
      if (!(t1 > t0) || t0 > 0.1 * PX || t1 >= 11.9 * PX) {
        ok = false;
        break;
      }
      lo = Math.min(lo, t1);
      hi = Math.max(hi, t1);
    }
    if (!ok || hi - lo > 0.6 * PX || lo < 2 * PX || lo > 8 * PX) continue;
    if (!best || lo < depth) [best, depth] = [arm, lo];
  }
  return { p, len, depth: best ? depth : 0, ux, uy, nx, ny, roofed: !!best && !flat, court: courtPart?.pts ?? null, arms };
}

/** A footprint's (or a range's) outline with the gatehouse roof's ends run out past it where its eave holds the
 * lane's mouth: the street's (and the yard's, on a court's range), so its shadow is cast with the building's. */
function withGate(pts: number[], bay: GateBay): number[] {
  const { p, len, depth } = bay;
  let out = notch(pts, p(-GATE_SIDE, 0), p(len + GATE_SIDE, 0), p(-GATE_SIDE, GATE_OUT), p(len + GATE_SIDE, GATE_OUT));
  out = notch(out, p(-GATE_SIDE, -depth), p(len + GATE_SIDE, -depth), p(-GATE_SIDE, -depth - GATE_IN), p(len + GATE_SIDE, -depth - GATE_IN));
  return out;
}

/** `pts` with the box a0-a1 (on one of its edges) to b0-b1 (out past it) added: its four corners put into that edge
 * in its own order; `pts` as it was if no edge holds both a0 and a1. */
function notch(pts: number[], a0: [number, number], a1: [number, number], b0: [number, number], b1: [number, number]): number[] {
  const m = pts.length / 2;
  const tol = 0.15 * PX;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const [ex, ey] = [pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]];
    const el = Math.hypot(ex, ey);
    if (el < 1e-6) continue;
    const at = (q: [number, number]) => [((q[0] - pts[i * 2]) * ex + (q[1] - pts[i * 2 + 1]) * ey) / el, Math.abs((q[0] - pts[i * 2]) * ey - (q[1] - pts[i * 2 + 1]) * ex) / el];
    const [[s0, o0], [s1, o1]] = [at(a0), at(a1)];
    if (o0 > tol || o1 > tol || Math.min(s0, s1) < -tol || Math.max(s0, s1) > el + tol) continue;
    const ins = s0 < s1 ? [...a0, ...b0, ...b1, ...a1] : [...a1, ...b1, ...b0, ...a0];
    return [...pts.slice(0, j * 2 || m * 2), ...ins, ...pts.slice(j * 2 || m * 2)];
  }
  return pts;
}

/** `poly` kept inside the convex polygon `conv`. */
function clipTo(poly: number[], conv: number[]): number[] {
  const m = conv.length / 2;
  let [cx, cy] = [0, 0];
  for (let i = 0; i < m; i++) [cx, cy] = [cx + conv[i * 2] / m, cy + conv[i * 2 + 1] / m];
  let out = poly;
  for (let i = 0; i < m && out.length >= 6; i++) {
    const [ax, ay, bx, by] = [conv[i * 2], conv[i * 2 + 1], conv[((i + 1) % m) * 2], conv[((i + 1) % m) * 2 + 1]];
    let [nx, ny] = [-(by - ay), bx - ax];
    if ((cx - ax) * nx + (cy - ay) * ny > 0) [nx, ny] = [-nx, -ny];
    out = clipHalf(out, ax, ay, nx, ny);
  }
  return out;
}

/** Whether a point is inside a polygon (even-odd). */
function inside(pts: number[], x: number, y: number): boolean {
  const m = pts.length / 2;
  let c = false;
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const [xi, yi, xj, yj] = [pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Gate stone (the piers), lit top and shaded rim; the gate leaves' and the sign's timber; ruts' and the
 * passage's shade (ground-toned, never black). */
const GATE_STONE = 0x948b7b;
const GATE_STONE_LIT = 0xc4baa4;
const SETT = [0x9d9483, 0x8c8474, 0xa59d8b];
const GATE_WOOD = 0x6e4b2d;
const GATE_WOOD_LIT = 0x8a6440;
const RUT = 0x3b3024;
const GATE_SHADE = 0x2b2219;

/** A coaching inn's gate passage (`gateBay`) seen from straight above, Roadmap 7, 192: the gatehouse, a gabled
 * roof across the range over the lane, its ridge along the lane from street to yard and its ends standing out
 * past both eaves (`GATE_OUT`, `GATE_IN`), a step darker than the range's roof, inked round, its shadow on the
 * lower roof beside it and soft on the lane under its ends. At the street's mouth the two stone piers either
 * side, the gate's two leaves swung back flat against the front, a band of big setts across the lane at the
 * street line and two cart ruts running in; the yard's mouth likewise (piers, setts, ruts) where the yard's
 * open ground lies. An inn sign on its bracket out from the front by the far pier. Where the passage's depth
 * can't be measured (or the roof is flat), the street's mouth alone: piers, leaves, setts and ruts. */
function archMouth(g: MeshBuilder, roof: Roof, tint: number, flat: boolean) {
  const bay = gateBay(roof);
  if (!bay) return;
  const { p, len, depth, ux, uy, nx, ny, court, arms } = bay;
  const roofed = bay.roofed && !flat;
  const box = (t0: number, t1: number, d0: number, d1: number) => [...p(t0, d0), ...p(t1, d0), ...p(t1, d1), ...p(t0, d1)];
  // (The yard's side: its ground only, the court's open sky or past the ranges.)
  const yard = (poly: number[]): number[] => {
    if (court) return clipTo(poly, court);
    const m = poly.length / 2;
    let [cx, cy] = [0, 0];
    for (let i = 0; i < m; i++) [cx, cy] = [cx + poly[i * 2] / m, cy + poly[i * 2 + 1] / m];
    return arms.some((a) => inside(a, cx, cy)) || inside(roof.pts, cx, cy) ? [] : poly;
  };
  const put = (poly: number[], c: number, a = 1, side = 1) => {
    const q = side < 0 ? yard(poly) : poly;
    if (q.length >= 6) g.poly(q, c, a);
    return q;
  };
  const ink = (poly: number[], w = INK_LINE, a = 0.85) => {
    if (poly.length >= 6) g.outline(poly, w, ROOF_INK, a);
  };
  // Each mouth: `side` 1 the street's (at d 0, out positive), -1 the yard's (at -depth, out negative).
  const mouths = depth > 0 ? [1, -1] : [1];
  const [cut, rut] = [len / 2 - 2.5 * FT, len / 2 + 2.5 * FT];
  for (const side of mouths) {
    const d0 = side > 0 ? 0 : -depth;
    const at = (d: number) => d0 + side * d;
    // Two cart ruts worn into the lane's ground from the passage out across the mouth, fading out.
    for (const t of [cut, rut]) {
      // (Under the gatehouse roof from inside the passage; else from the eave.)
      for (const [a, b, al] of [
        [roofed || side < 0 ? -0.4 : 0, 0.45, 0.2],
        [0.45, 0.95, 0.14],
        [0.95, 1.45, 0.08],
      ]) {
        put(box(t - 0.32 * FT, t + 0.32 * FT, at(a * PX), at(b * PX)), RUT, al, side);
      }
    }
    // The threshold: big setts across the lane at the eave line, in a few tones, joints inked faint.
    const n = Math.max(3, Math.round(len / (2.4 * FT)));
    for (let k = 0; k < n; k++) {
      const [t0, t1] = [(len * k) / n, (len * (k + 1)) / n];
      const q = put(box(t0 + 0.06 * FT, t1 - 0.06 * FT, at(-0.15 * FT), at(4.2 * FT)), SETT[(k * 7 + (side > 0 ? 0 : 1)) % 3], 1, side);
      ink(q, INK_LINE, 0.45);
    }
    // The piers either side of the lane, out from the wall's face: stone, a lit top, inked; their shade SE.
    for (const [t0, t1] of [
      [-2.6 * FT, 0],
      [len, len + 2.6 * FT],
    ]) {
      const pier = box(t0, t1, at(-0.4 * FT), at(2.6 * FT));
      put(
        pier.map((v) => v + 0.22 * PX),
        GATE_SHADE,
        0.22,
        side,
      );
      const q = put(pier, GATE_STONE, 1, side);
      if (q.length < 6) continue;
      const inset = box(t0 + 0.45 * FT, t1 - 0.45 * FT, at(0.05 * FT), at(2.15 * FT));
      put(inset, GATE_STONE_LIT, 1, side);
      ink(q, INK_LINE, 1);
    }
  }
  // The gate's two leaves on the street's mouth, swung back flat against the front either side, past the
  // piers (only where the front runs on that far): timber, a lit plank, inked.
  const leaf = len / 2;
  for (const [t0, t1] of [
    [-2.6 * FT - leaf, -2.6 * FT],
    [len + 2.6 * FT, len + 2.6 * FT + leaf],
  ]) {
    const [ex, ey] = p(t0 < 0 ? t0 : t1, -0.3 * FT);
    if (!inside(roof.pts, ex, ey)) continue;
    const q = box(t0, t1, 0.05 * FT, 0.75 * FT);
    g.poly(
      q.map((v) => v + 0.12 * PX),
      GATE_SHADE,
      0.2,
    );
    g.poly(q, GATE_WOOD);
    g.poly(box(t0 + 0.2 * FT, t1 - 0.2 * FT, 0.4 * FT, 0.62 * FT), GATE_WOOD_LIT);
    for (const t of [t0 + leaf / 3, t0 + (2 * leaf) / 3]) g.line(...p(t, 0.1 * FT), ...p(t, 0.7 * FT), INK_LINE * 0.7, ROOF_INK, 0.5);
    ink(q, INK_LINE, 1);
  }
  if (roofed) {
    // The gatehouse roof: one gabled piece over the lane, its ridge along it, standing out past both eaves.
    const gate = box(-GATE_SIDE, len + GATE_SIDE, GATE_OUT, -depth - GATE_IN);
    // (The lower range roof's shade beside it, on its side away from the light.)
    for (const [t, s] of [
      [-GATE_SIDE, -1],
      [len + GATE_SIDE, 1],
    ]) {
      if (s * (ux + uy) <= 0) continue;
      for (const [w, a] of [
        [0.9, 0.18],
        [1.8, 0.12],
      ]) {
        g.poly(box(t, t + s * w * FT, -0.05 * FT, -depth + 0.05 * FT), GATE_SHADE, a);
      }
    }
    gableRoof(g, gate, shadeHex(tint, 0.97), [nx, ny]);
    g.outline(gate, INK_OUT, ROOF_INK);
    // Soft shade on the lane's ground under each end (the yard's only on its ground), lane-wide, two steps.
    for (const side of mouths) {
      const e = side > 0 ? GATE_OUT : -depth - GATE_IN;
      for (const [w, a] of [
        [1.2, 0.1],
        [2.6, 0.06],
      ]) {
        put(box(-GATE_SIDE * 0.5, len + GATE_SIDE * 0.5, e, e + side * w * FT), GATE_SHADE, a, side);
      }
    }
  } else {
    // (No gatehouse: a soft shade on the lane at the street eave only.)
    for (const [w, a] of [
      [1.2, 0.1],
      [2.6, 0.06],
    ]) {
      g.poly(box(0, len, 0, w * FT), GATE_SHADE, a);
    }
  }
  // The inn's sign out over the street from one pier: an iron bracket, the board hung under it edge-on, its
  // shadow cast long (it hangs high).
  const st = ux + uy > 0 ? -1.3 * FT : len + 1.3 * FT;
  const board = box(st - 0.3 * FT, st + 0.3 * FT, 3.1 * FT, 6.1 * FT);
  g.poly(
    board.map((v) => v + 0.55 * PX),
    GATE_SHADE,
    0.16,
  );
  g.poly(board, GATE_WOOD_LIT);
  ink(board, INK_LINE, 1);
  g.line(...p(st, 2.2 * FT), ...p(st, 6.6 * FT), 0.14 * FT, 0x2e2a26, 1);
}

const WING = 4;
const APSE = 8;
/** A monastery's church (`battlemap::CHURCH_PART`): its corners from its west end along it. */
const CHURCH = 9;

/** A monastery's church over its range (`CHURCH`: corners 0 and 3 its west end): a storey higher, its
 * shadow cast long on the roofs and the garth beside it, gabled end to end under one heavy ridge (the
 * ranges are hipped below it), its slopes darker than theirs and patterned, inked round; a
 * small bell-cote on its ridge by the west end, a square of slate under a pyramid (the cross temples'
 * spire, smaller). */
function churchRoof(g: MeshBuilder, pts: number[], tint: number) {
  const deep = shadeHex(tint, 0.78);
  g.poly(pts.map((v) => v + PX * 0.6), 0x000000, 0.34);
  const [x0, y0, x1, y1, x2, y2, x3, y3] = pts;
  const el = Math.hypot(x1 - x0, y1 - y0) || 1;
  const [ex, ey] = [(x1 - x0) / el, (y1 - y0) / el];
  // (The ridge along the middle from the west gable to the east.)
  const [r0x, r0y, r1x, r1y] = [(x0 + x3) / 2, (y0 + y3) / 2, (x1 + x2) / 2, (y1 + y2) / 2];
  const ccw = signedArea(pts) > 0;
  const u0 = slope(g, [x0, y0, x1, y1, r1x, r1y, r0x, r0y], x0, y0, x1, y1, faceShade(x0, y0, x1, y1, ccw, deep));
  slope(g, [x2, y2, x3, y3, r0x, r0y, r1x, r1y], x2, y2, x3, y3, faceShade(x2, y2, x3, y3, ccw, deep), u0);
  g.line(r0x, r0y, r1x, r1y, INK_LINE, ROOF_INK, 1);
  g.outline(pts, INK_OUT, ROOF_INK);
  // The bell-cote on the ridge, its middle 1.2 squares in from the west end.
  const h = Math.hypot(x3 - x0, y3 - y0) / 2;
  const [cx, cy] = [r0x + ex * PX * 1.2, r0y + ey * PX * 1.2];
  const r = Math.min(PX * 0.6, h * 0.55);
  const [vx, vy] = [-ey, ex];
  const sq = [cx - ex * r - vx * r, cy - ey * r - vy * r, cx + ex * r - vx * r, cy + ey * r - vy * r, cx + ex * r + vx * r, cy + ey * r + vy * r, cx - ex * r + vx * r, cy - ey * r + vy * r];
  g.poly(sq.map((v) => v + PX * 0.25), 0x000000, 0.32);
  withMat(g, 1, () => coneRoof(g, sq, 0x4e5660));
  g.outline(sq, INK_OUT, ROOF_INK);
}

/** The shade of a roof face whose eave runs a-b (the face on the inside of a polygon wound `ccw`): the
 * slope facing the NW light paler. */
function faceShade(ax: number, ay: number, bx: number, by: number, ccw: boolean, tint: number): number {
  const l = Math.hypot(bx - ax, by - ay) || 1;
  // (Outward: a polygon of positive signed area has its inside to the left of a→b in these axes.)
  let [nx, ny] = [(by - ay) / l, -(bx - ax) / l];
  if (!ccw) [nx, ny] = [-nx, -ny];
  return shadeHex(tint, slopeLight(nx, ny));
}

/** How light a slope facing (nx, ny) is: the shadowed one about a quarter darker than the lit; where a ridge runs
 * along the light, both sides at one angle to it, the north-eastern a step lighter, so it still reads as a ridge. */
function slopeLight(nx: number, ny: number): number {
  const [to, across] = [-(nx + ny) / Math.SQRT2, (nx - ny) / Math.SQRT2];
  return 1 + 0.14 * to + 0.06 * across * (1 - 0.5 * Math.abs(to));
}

/** A temple's roof (`Roof.parts`: its body, transept and apse): the nave and choir under one ridge from a
 * hip at the door's end to the apse's middle, the apse a half cone about it, courses along both slopes and
 * round the apse; the transept hipped across over the body, its valleys outlined; a big one's crossing
 * under a squat tower's pyramid spire of slate. */
function templeRoof(g: MeshBuilder, roof: Roof, tint: number) {
  const body = roof.parts.find((p) => p.kind === BODY && p.pts.length === 8);
  const apse = roof.parts.find((p) => p.kind === APSE);
  const wing = roof.parts.find((p) => p.kind === WING && p.pts.length === 8);
  if (!body || !apse) {
    for (const part of roofParts(roof.pts)) hipRoof(g, part.pts, tint);
    return;
  }
  // (The body's corners: the door's end 0 and 3, the apse's end 1 and 2; its half width; the ridge from
  // over the hip to the apse's middle.)
  const [x0, y0, x1, y1, x2, y2, x3, y3] = body.pts;
  const h = Math.hypot(x3 - x0, y3 - y0) / 2;
  const el = Math.hypot(x1 - x0, y1 - y0) || 1;
  const [ex, ey] = [(x1 - x0) / el, (y1 - y0) / el];
  const [r1x, r1y] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const [r0x, r0y] = [(x0 + x3) / 2 + ex * h, (y0 + y3) / 2 + ey * h];
  const ccw = signedArea(body.pts) > 0;
  let u0 = slope(g, [x0, y0, x1, y1, r1x, r1y, r0x, r0y], x0, y0, x1, y1, faceShade(x0, y0, x1, y1, ccw, tint));
  u0 = slope(g, [x2, y2, x3, y3, r0x, r0y, r1x, r1y], x2, y2, x3, y3, faceShade(x2, y2, x3, y3, ccw, tint), u0);
  u0 = slope(g, [x3, y3, x0, y0, r0x, r0y], x3, y3, x0, y0, faceShade(x3, y3, x0, y0, ccw, tint), u0);
  ridgeLine(g, r0x, r0y, r1x, r1y, tint);
  // The apse: a half cone about the body's end (its arc: the piece's points but its first and last).
  const a = apse.pts;
  const m = a.length / 2;
  const accw = signedArea(a) > 0;
  for (let i = 1; i + 2 < m; i++) {
    const [ax, ay, bx, by] = [a[i * 2], a[i * 2 + 1], a[(i + 1) * 2], a[(i + 1) * 2 + 1]];
    u0 = fanFace(g, ax, ay, bx, by, r1x, r1y, faceShade(ax, ay, bx, by, accw, tint), u0, h);
  }
  // (Its hips every fourth point, about the middle one.)
  const mid = Math.round((m - 1) / 2);
  for (let i = 1; i + 1 < m; i++) if (Math.abs(i - mid) % 4 === 0) ridgeLine(g, a[i * 2], a[i * 2 + 1], r1x, r1y, tint, true);
  // (A domed one, no transept: the dome over the middle of its body.)
  if (!wing) {
    // (Its drum inside the body's eaves.)
    if (roof.shape === DOME) dome(g, (x0 + x1 + x2 + x3) / 4, (y0 + y1 + y2 + y3) / 4, h * 0.85, tint);
    return;
  }
  // The transept across the body, its valleys inked.
  hipRoof(g, wing.pts, tint, [-ey, ex]);
  g.outline(wing.pts, INK_LINE, ROOF_INK);
  // The crossing's tower: a square a little narrower than the body about the crossing's middle, under a
  // pyramid spire of slate.
  let [cx, cy] = [0, 0];
  for (let i = 0; i < 4; i++) [cx, cy] = [cx + wing.pts[i * 2] / 4, cy + wing.pts[i * 2 + 1] / 4];
  const [qx, qy] = [(x0 + x3) / 2, (y0 + y3) / 2];
  const along = (cx - qx) * ex + (cy - qy) * ey;
  [cx, cy] = [qx + ex * along, qy + ey * along];
  const r = h * 0.82;
  const [vx, vy] = [-ey, ex];
  if (roof.shape === DOME) {
    // (Its drum over the body's eaves into the transept's arms, but not past the transept's: within the
    // circle through the crossing's corners.)
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < 4; i++) [lo, hi] = [Math.min(lo, (wing.pts[i * 2] - cx) * ex + (wing.pts[i * 2 + 1] - cy) * ey), Math.max(hi, (wing.pts[i * 2] - cx) * ex + (wing.pts[i * 2 + 1] - cy) * ey)];
    const d = Math.min(-lo, hi);
    dome(g, cx, cy, Math.min(h * 1.05, (0.95 * Math.sqrt(h * h + d * d)) / 1.12), tint);
    return;
  }
  const sq = [cx - ex * r - vx * r, cy - ey * r - vy * r, cx + ex * r - vx * r, cy + ey * r - vy * r, cx + ex * r + vx * r, cy + ey * r + vy * r, cx - ex * r + vx * r, cy - ey * r + vy * r];
  withMat(g, 1, () => coneRoof(g, sq, 0x4e5660));
  g.outline(sq, INK_OUT, ROOF_INK);
}

/** The roof over an arena's passages by what its stands are built of (`Interior.stone`): its pattern and colour (< 0 a
 * flat one in the building's own). */
const GATE_ROOF: Record<number, [number, number]> = { 1: [3, 0x7a5f45], 2: [1, 0x7b7f82], 3: [8, -1], 4: [3, 0x86704f] };

/** Outline `r` cut to the convex outline `o`. */
function heldIn(r: number[], o: number[]): number[] {
  const out = signedArea(o) > 0 ? 1 : -1;
  for (let i = 0; i < o.length; i += 2) {
    const j = (i + 2) % o.length;
    r = clipHalf(r, o[i], o[i + 1], out * (o[j + 1] - o[i + 1]), -out * (o[j] - o[i]));
  }
  return r;
}

/** An arena from above, as one finds it inside: its outer wall, the flat deck of its stands (`deck` its colour, boarded
 * in timber (`stone` 1), flagged in stone (2)), the sand's edge square by square with the stands' shade on it, a roof
 * in `tint` over each passage and the dark of its portcullis. */
function arenaRing(g: MeshBuilder, o: number[], s: number[], deck: number, stone: number, gates: number[][], tint: number, door?: number[]) {
  g.poly(o, deck);
  g.poly(s, ARENA_SAND_RGB);
  // Boards and joints along the arena's own axes, between its wall and the sand (`along`: a line's ends by the sides it crosses).
  const a0 = Math.atan2(s[3] - s[1], s[2] - s[0]);
  const [ux, uy] = [Math.cos(a0), Math.sin(a0)];
  const [ox, oy] = [s[0], s[1]];
  const grid = (p: number[]) => p.map((_, i) => (i % 2 ? (p[i] - oy) * ux - (p[i - 1] - ox) * uy : (p[i] - ox) * ux + (p[i + 1] - oy) * uy));
  const rings = [grid(o), grid(s)];
  const lines = (across: boolean, step: number, a: number, inside: number[][]) => {
    const vs = rings[0].filter((_, i) => i % 2 === (across ? 0 : 1));
    for (let v = Math.ceil(Math.min(...vs) / step) * step; v < Math.max(...vs); v += step) {
      const cuts: number[] = [];
      for (const r of inside) {
        for (let i = 0; i < r.length; i += 2) {
          const j = (i + 2) % r.length;
          const [p, q, x, y] = across ? [r[i], r[j], r[i + 1], r[j + 1]] : [r[i + 1], r[j + 1], r[i], r[j]];
          if (p > v !== q > v) cuts.push(x + ((y - x) * (v - p)) / (q - p));
        }
      }
      cuts.sort((x, y) => x - y);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const [p, q] = across ? [[v, cuts[i]], [v, cuts[i + 1]]] : [[cuts[i], v], [cuts[i + 1], v]];
        g.line(ox + p[0] * ux - p[1] * uy, oy + p[0] * uy + p[1] * ux, ox + q[0] * ux - q[1] * uy, oy + q[0] * uy + q[1] * ux, 0.03 * PX, 0x000000, a);
      }
    }
  };
  // (The steps between the rows: a line a square out from the sand, and another beyond it, held to the wall.)
  const sgn = signedArea(s) > 0 ? 1 : -1;
  for (const d of [PX, 2 * PX]) {
    let r: number[] = [];
    for (let i = 0, n = s.length / 2; i < n; i++) {
      const [p, q, t] = [(i + n - 1) % n, i, (i + 1) % n].map((k) => [s[k * 2], s[k * 2 + 1]]);
      const [u, v] = [[q[0] - p[0], q[1] - p[1]], [t[0] - q[0], t[1] - q[1]]].map(([x, y]) => [(sgn * y) / Math.hypot(x, y), (-sgn * x) / Math.hypot(x, y)]);
      r.push(q[0] + (u[0] + v[0]) * d, q[1] + (u[1] + v[1]) * d);
    }
    r = heldIn(r, o);
    g.outline(r, TIER[0] * PX, 0x000000, TIER[1]);
  }
  // (A hair off the squares' own lines, so none runs along the sand's edge.)
  if (stone === 1) lines(false, PX / 4 + 1e-3, 0.22, rings);
  else if (stone === 2) {
    lines(false, PX / 2 + 1e-3, 0.2, rings);
    lines(true, PX + 1e-3, 0.12, rings);
  }
  // (The stands' shade, 10 ft down on the sand, along the sides toward the light.)
  const ccw = signedArea(s) > 0;
  const m = s.length / 2;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const [ax, ay, bx, by] = [s[i * 2], s[i * 2 + 1], s[j * 2], s[j * 2 + 1]];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    const [nx, ny] = [((ccw ? -1 : 1) * (by - ay)) / l, ((ccw ? 1 : -1) * (bx - ax)) / l];
    const d = 0.4 * PX * Math.max(0, nx + ny);
    if (d > 1) g.poly([ax, ay, bx, by, bx + nx * d, by + ny * d, ax + nx * d, ay + ny * d], 0x000000, 0.26);
  }
  // (The wall over the sand, as thick as it is inside; its ink no wider from afar, as `ROOF_INK`'s is.)
  const [ink, wall] = [ROOF_INK ^ 1, arenaWallRgb(stone)];
  g.outline(s, 0.28 * PX, ink);
  g.outline(s, 0.19 * PX, wall);
  for (const q of gates) {
    // (Held to the outer wall: an oval's passage is cut short at its corners.)
    const r = heldIn(q, o);
    // (The portcullis' mouth on the sand: the middle two squares.)
    const w = Math.hypot(q[2] - q[0], q[3] - q[1]);
    const [ex, ey] = [(q[2] - q[0]) / w, (q[3] - q[1]) / w];
    const [ix, iy] = [(q[0] - q[6]) / Math.hypot(q[0] - q[6], q[1] - q[7]), (q[1] - q[7]) / Math.hypot(q[0] - q[6], q[1] - q[7])];
    const [cx, cy] = [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2];
    // A roof over the passage: pitched, its ridge along the wall, but flat where the houses' are.
    const [mat, rgb] = GATE_ROOF[stone] ?? [g.mat, tint];
    if (rgb < 0) flatRoof(g, r, tint);
    else withMat(g, mat, () => gableRoof(g, r, rgb));
    g.outline(r, INK_OUT, ROOF_INK);
    // The portcullis down in its mouth: uprights across two rails, their spikes out over the sand.
    const at = (u: number, v: number): [number, number] => [cx + ex * u * PX + ix * v * PX, cy + ey * u * PX + iy * v * PX];
    const bar = (a: [number, number], b: [number, number], w: number, c: number) => g.line(a[0], a[1], b[0], b[1], w * PX, c, 1);
    g.poly([...at(-1.06, -0.16), ...at(1.06, -0.16), ...at(1.06, 0.3), ...at(-1.06, 0.3)], 0x1c1713, 0.45);
    for (const [w, c] of [[0.1, ink], [0.055, 0x6c737c]]) {
      for (let k = 0; k < 10; k++) bar(at(-0.9 + k * 0.2, -0.18), at(-0.9 + k * 0.2, 0.24), w, c);
      for (const v of [-0.08, 0.1]) bar(at(-1, v), at(1, v), w, c);
    }
    for (const u of [-1, 1]) bar(at(u, -0.18), at(u, 0.18), 0.16, ink);
  }
  // The outer wall, as thick as it is inside.
  g.outline(o, 0.45 * PX, ink);
  g.outline(o, 0.36 * PX, wall);
  // (The street door: two leaves shut in the wall, between its jambs.)
  if (door) {
    const [ax, ay, bx, by] = door;
    const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
    // (A stone step before it on the street: out from the middle of the sand.)
    const l = Math.hypot(bx - ax, by - ay) || 1;
    let [nx, ny] = [-(by - ay) / l, (bx - ax) / l];
    const n = s.length / 2;
    const mid = [0, 1].map((k) => s.reduce((t, v, i) => t + (i % 2 === k ? v / n : 0), 0));
    if ((mx - mid[0]) * nx + (my - mid[1]) * ny < 0) [nx, ny] = [-nx, -ny];
    const [ox0, oy0] = [mx + nx * 0.42 * PX, my + ny * 0.42 * PX];
    const [hx, hy] = [((bx - ax) / 2) * 1.25, ((by - ay) / 2) * 1.25];
    g.line(ox0 - hx, oy0 - hy, ox0 + hx, oy0 + hy, 0.46 * PX, ink, 1, 0.05 * PX);
    g.line(ox0 - hx, oy0 - hy, ox0 + hx, oy0 + hy, 0.37 * PX, 0xa39d90, 1);
    g.line(ax, ay, bx, by, 0.5 * PX, ink, 1, 0.08 * PX);
    for (const [px, py] of [[ax, ay], [bx, by]]) {
      g.line(px + (mx - px) * 0.08, py + (my - py) * 0.08, px + (mx - px) * 0.94, py + (my - py) * 0.94, 0.32 * PX, 0x6b4426, 1);
      for (const t of [0.35, 0.65]) g.line(px + (mx - px) * t - nx * 0.15 * PX, py + (my - py) * t - ny * 0.15 * PX, px + (mx - px) * t + nx * 0.15 * PX, py + (my - py) * t + ny * 0.15 * PX, 0.03 * PX, 0x2e1d12, 1);
    }
  }
}

/** A palace round its court: the ranges along its sides, each between a side of its footprint and
 * the court's side by it (null for any other roof). */
export function courtRanges(roof: Roof): number[][] | null {
  const court = roof.parts.find((p) => p.kind === COURT);
  if (!court || roof.pts.length !== 8 || court.pts.length !== 8) return null;
  const [o, c] = [roof.pts, court.pts];
  return [0, 1, 2, 3].map((i) => {
    const j = (i + 1) % 4;
    return [o[i * 2], o[i * 2 + 1], o[j * 2], o[j * 2 + 1], c[j * 2], c[j * 2 + 1], c[i * 2], c[i * 2 + 1]];
  });
}

/** A court's ranges as rectangles (`rangesRoof`'s arms): along each side of outline `o`, in to the
 * court's side `c` across from it (its mean depth), overlapping the next at the corners; empty where
 * that depth is next to none. Both four-cornered, corner by corner (`courtRanges`). */
function sideRanges(o: number[], c: number[]): number[][] {
  const m = o.length / 2;
  return [...Array(m).keys()].map((i) => {
    const j = (i + 1) % m;
    const [ax, ay, bx, by] = [o[i * 2], o[i * 2 + 1], o[j * 2], o[j * 2 + 1]];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    let [nx, ny] = [-(by - ay) / l, (bx - ax) / l];
    const into = (x: number, y: number) => (x - ax) * nx + (y - ay) * ny;
    const depth0 = (into(c[i * 2], c[i * 2 + 1]) + into(c[j * 2], c[j * 2 + 1])) / 2;
    if (depth0 < 0) [nx, ny] = [-nx, -ny];
    const depth = Math.abs(depth0);
    if (depth < 0.05 * PX) return [];
    return [ax, ay, bx, by, bx + nx * depth, by + ny * depth, ax + nx * depth, ay + ny * depth];
  });
}

/** Sloping up from every side to the middle: each face shaded by how it faces the NW light and
 * patterned in rings, hips to the apex and a finial. */
function coneRoof(g: MeshBuilder, pts: number[], tint: number) {
  const m = pts.length / 2;
  let [cx, cy] = [0, 0];
  for (let i = 0; i < m; i++) [cx, cy] = [cx + pts[i * 2] / m, cy + pts[i * 2 + 1] / m];
  const ccw = signedArea(pts) > 0;
  // (Its rise: the mean distance in from the eaves, so the rings are level all round.)
  let rise = 0;
  for (let i = 0; i < m; i++) {
    const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[((i + 1) % m) * 2], pts[((i + 1) % m) * 2 + 1]];
    rise += Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / (Math.hypot(bx - ax, by - ay) || 1) / m;
  }
  let u0 = g.seed;
  for (let i = 0; i < m; i++) {
    const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[((i + 1) % m) * 2], pts[((i + 1) % m) * 2 + 1]];
    u0 = fanFace(g, ax, ay, bx, by, cx, cy, faceShade(ax, ay, bx, by, ccw, tint), u0, rise);
  }
  const every = m > 12 ? 2 : 1;
  for (let i = 0; i < m; i += every) ridgeLine(g, cx, cy, pts[i * 2], pts[i * 2 + 1], tint, true);
  const r = PX * 0.12;
  const finial: number[] = [];
  for (let k = 0; k < 8; k++) finial.push(cx + r * Math.cos((k * Math.PI) / 4), cy + r * Math.sin((k * Math.PI) / 4));
  g.poly(finial, ROOF_INK);
}

/** A roof face whose eave runs a→b, in the current pattern: u along the eave from `u0` (ft), v up the
 * slope away from it. Returns u0 past its eave (the next face's along the same roof). */
function slope(g: MeshBuilder, poly: number[], ax: number, ay: number, bx: number, by: number, c: number, u0 = g.seed): number {
  const l = Math.hypot(bx - ax, by - ay);
  if (l < 1e-6) return u0;
  const [ex, ey] = [(bx - ax) / l, (by - ay) / l];
  const m = poly.length / 2;
  let [mx, my] = [0, 0];
  for (let i = 0; i < m; i++) [mx, my] = [mx + poly[i * 2] / m, my + poly[i * 2 + 1] / m];
  let [nx, ny] = [-ey, ex];
  if ((mx - ax) * nx + (my - ay) * ny < 0) [nx, ny] = [-nx, -ny];
  const uvd: number[] = [];
  for (let i = 0; i < m; i++) {
    const [dx, dy] = [poly[i * 2] - ax, poly[i * 2 + 1] - ay];
    uvd.push(u0 + (dx * ex + dy * ey) / FT, (dx * nx + dy * ny) / FT, 1);
  }
  g.face(poly, uvd, c);
  return u0 + l / FT;
}

/** A face from eave a→b up to an apex c (cones, apses), in the current pattern: its courses in rings
 * level all round (v up to `rise` px at the apex), u along the eave from `u0` converging on the apex.
 * Returns u0 past its eave. */
function fanFace(g: MeshBuilder, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, c: number, u0: number, rise: number): number {
  const l = Math.hypot(bx - ax, by - ay) / FT;
  g.face([ax, ay, bx, by, cx, cy], [u0, 0, 1, u0 + l, 0, 1, 0, rise / FT, 0], c);
  return u0 + l;
}

/** A ridge (or a hip) from a to b in the roof's material, one interior ink stroke (`INK_LINE`): thatch's
 * under a rounded capping roll (lit side, shaded side, inked both edges), clay's and glazed tile's down a
 * band of ridge tiles, lead's and copper's beside a lit roll, turf's soft. */
function ridgeLine(g: MeshBuilder, ax: number, ay: number, bx: number, by: number, tint: number, hip = false) {
  const m = g.mat;
  const l = Math.hypot(bx - ax, by - ay);
  if (l < 1e-6) return;
  // (Unit normal towards the NW light.)
  let [nx, ny] = [-(by - ay) / l, (bx - ax) / l];
  if (nx + ny > 0) [nx, ny] = [-nx, -ny];
  const band = (w: number, f: number, off: number) => g.line(ax + nx * off, ay + ny * off, bx + nx * off, by + ny * off, w, shadeHex(tint, f), 1, hip ? 0 : w / 3);
  if (m === 0) {
    // (A hip's roll inked on its shaded side only, so it doesn't read as a double line.)
    const w = (hip ? 0.9 : 1.3) * FT;
    band(w, 0.9, 0);
    band(w * 0.5, 1.08, w * 0.2);
    for (const k of hip ? [-0.5] : [0.5, -0.5]) g.line(ax + nx * w * k, ay + ny * w * k, bx + nx * w * k, by + ny * w * k, INK_LINE, ROOF_INK, 1, hip ? 0 : w / 3);
    return;
  }
  if (m === 2 || m === 7 || m === BARREL) band((hip ? 0.35 : 0.5) * FT, 0.92, 0);
  else if (m === 5 || m === 6) band(0.22 * FT, 1.14, 0.12 * FT);
  g.line(ax, ay, bx, by, INK_LINE, ROOF_INK, m === 4 ? 0.5 : 1);
}

/** A manor's main range and its cross wing (`interior::cross_wing_of`: its outline cut across) under
 * one roof: a wing wider than the range hipped across it, the range's ridge run on into the wing's
 * slope with a valley either side; else (or if either piece is not convex) one roof over the whole
 * outline (`gable`: a gable roof), so no hips cross at the cut. */
function crossGable(g: MeshBuilder, pts: number[], range: number[], wing: number[], tint: number, gable: boolean) {
  // (The cut: the range's side whose corners are both the wing's; the ridge runs square to it.)
  const m = range.length / 2;
  const tol = 0.05 * PX;
  const on = (x: number, y: number) => wing.some((_, k) => k % 2 === 0 && Math.abs(wing[k] - x) < tol && Math.abs(wing[k + 1] - y) < tol);
  let cut = -1;
  for (let i = 0; i < m && cut < 0; i++) if (on(range[i * 2], range[i * 2 + 1]) && on(range[((i + 1) % m) * 2], range[((i + 1) % m) * 2 + 1])) cut = i;
  const [a, b] = [straighten(range), straighten(wing)];
  if (cut >= 0 && isConvex(a) && isConvex(b)) {
    const j = (cut + 1) % m;
    const [sx, sy] = [range[j * 2] - range[cut * 2], range[j * 2 + 1] - range[cut * 2 + 1]];
    const sl = Math.hypot(sx, sy) || 1;
    const [ux, uy] = [-sy / sl, sx / sl];
    // (Its ridge along u pointing at the wing, so the open end is the frame's far one.)
    let [cx, cy] = [0, 0];
    for (let i = 0; i < m; i++) [cx, cy] = [cx + range[i * 2] / m, cy + range[i * 2 + 1] / m];
    const dir: [number, number] = (range[cut * 2] - cx) * ux + (range[cut * 2 + 1] - cy) * uy > 0 ? [ux, uy] : [-ux, -uy];
    const rf = frame(a, dir);
    const wf = frame(b, [-dir[1], dir[0]]);
    // (The range's ridge stands as high as its half width: it runs into the wing's slope if the wing is
    // as deep as the range is wide, and the wing's ridge across it is a ridge, not a point. A wing cut
    // from the range's own outline is neither: one roof over both.)
    if (wf.halfW >= rf.halfW * 0.98 && wf.hi - wf.lo > 2.1 * wf.halfW) {
      hipRoof(g, b, tint, [-dir[1], dir[0]]);
      hipRoof(g, a, tint, dir, rf.halfW);
      return;
    }
  }
  for (const part of roofParts(pts)) (gable ? gableRoof : hipRoof)(g, part.pts, tint);
}

/** (Roadmap 7, 163) The ranges of an L, a U or a court under one roof (`rangesRoof`): each face shaded
 * by how its eave faces the light, its courses along the eave (in line across ranges sharing an eave
 * line), ridges and hips in the material, valleys inked; where a gable's end stands over a lower range, its
 * edge inked and its shade on the roof below. */
function rangesMesh(g: MeshBuilder, arms: number[][], tint: number, gable: boolean) {
  const { faces, lines, top, cuts } = rangesRoof(arms, gable);
  /** The stretch of a line a-b along which the roof on its inner side stands `step` px over the one on its outer
   * (`ox`, `oy`), if any. */
  const stands = (ax: number, ay: number, bx: number, by: number, ox: number, oy: number, step: number) => {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / (0.5 * FT));
    const over = [...Array(n).keys()].map((k) => {
      const [x, y] = [ax + ((bx - ax) * (k + 0.5)) / n, ay + ((by - ay) * (k + 0.5)) / n];
      const low = top(x + ox * 0.1 * FT, y + oy * 0.1 * FT);
      return low > -Infinity && top(x - ox * 0.1 * FT, y - oy * 0.1 * FT) - low > step;
    });
    const [k0, k1] = [over.indexOf(true) / n, (over.lastIndexOf(true) + 1) / n];
    return k0 < 0 ? null : [ax + (bx - ax) * k0, ay + (by - ay) * k0, ax + (bx - ax) * k1, ay + (by - ay) * k1];
  };
  for (const f of faces) {
    const [px, py, qx, qy] = f.eave;
    const uvd: number[] = [];
    for (let i = 0; i < f.pts.length; i += 2) {
      const [x, y] = [f.pts[i], f.pts[i + 1]];
      uvd.push(g.seed + (x * f.s.ex + y * f.s.ey) / FT, ((x - f.s.ax) * f.s.nx + (y - f.s.ay) * f.s.ny) / FT, 1);
    }
    g.face(f.pts, uvd, faceShade(px, py, qx, qy, f.ccw, tint));
  }
  if (gable) {
    for (const p of arms) {
      const { ux, uy, cx, cy } = frame(p);
      for (let i = 0; i < p.length; i += 2) {
        const [ax, ay, bx, by] = [p[i], p[i + 1], p[(i + 2) % p.length], p[(i + 3) % p.length]];
        const l = Math.hypot(bx - ax, by - ay);
        const [ex, ey] = [(bx - ax) / (l || 1), (by - ay) / (l || 1)];
        if (l < FT || Math.abs(ex * ux + ey * uy) > 0.7) continue;
        // (Out from the range.)
        const [ox, oy] = (ax - cx) * -ey + (ay - cy) * ex > 0 ? [-ey, ex] : [ey, -ex];
        const s = stands(ax, ay, bx, by, ox, oy, 0.8 * FT);
        if (!s) continue;
        const w = 1.6 * FT;
        if (ox + oy > 0) g.poly([...s, s[2] + ox * w, s[3] + oy * w, s[0] + ox * w, s[1] + oy * w], 0x000000, 0.24);
        g.line(s[0], s[1], s[2], s[3], INK_OUT, ROOF_INK, 1);
      }
    }
  }
  // (A wing as tall as the range it runs into, cut off at that one's ridge: the ridge there too.)
  for (const [ax, ay, bx, by, ox, oy] of cuts) {
    const s = stands(ax, ay, bx, by, ox, oy, 0.05 * FT);
    if (s) ridgeLine(g, s[0], s[1], s[2], s[3], tint);
  }
  for (const { seg, valley } of lines) {
    const [ax, ay, bx, by] = seg;
    if (valley) g.line(ax, ay, bx, by, INK_LINE, ROOF_INK, 1);
    else ridgeLine(g, ax, ay, bx, by, tint, Math.abs(top(ax, ay) - top(bx, by)) > 0.05 * FT);
  }
}

/** A hip roof on a convex footprint: a face up from each eave to the ridge (shaded by how it faces the
 * NW light, patterned in its material), ridge and hips; its ridge along `dir` (unit) if given, else along
 * the longest edge. */
function hipRoof(g: MeshBuilder, pts: number[], tint: number, dir?: [number, number], open = 0) {
  const m = pts.length / 2;
  const { ends, end } = ridgeEnds(pts, dir, open);
  const ccw = signedArea(pts) > 0;
  let u0 = g.seed;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const [px, py, qx, qy] = [pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]];
    const [ei, ej] = [end(i), end(j)];
    // (An open end's eave has no face: the slopes either side run on over it into the other roof.)
    if (open > 0 && ei === 2 && ej === 2) {
      u0 += Math.hypot(qx - px, qy - py) / FT;
      continue;
    }
    const face = ei === ej ? [px, py, qx, qy, ends[ei], ends[ei + 1]] : [px, py, qx, qy, ends[ej], ends[ej + 1], ends[ei], ends[ei + 1]];
    u0 = slope(g, face, px, py, qx, qy, faceShade(px, py, qx, qy, ccw, tint), u0);
  }
  ridgeLine(g, ends[0], ends[1], ends[2], ends[3], tint);
  for (let i = 0; i < m; i++) ridgeLine(g, ends[end(i)], ends[end(i) + 1], pts[i * 2], pts[i * 2 + 1], tint, true);
}

/** Where a line through o along u (unit) crosses a convex polygon about its centroid c: (t0, t1) along
 * it (t0 >= t1 if it misses). */
function chord(pts: number[], ox: number, oy: number, ux: number, uy: number, cx: number, cy: number, reach: number): [number, number] {
  const m = pts.length / 2;
  let [t0, t1] = [-reach, reach];
  for (let i = 0; i < m && t0 < t1; i++) {
    const [ax, ay] = [pts[i * 2], pts[i * 2 + 1]];
    const [ex, ey] = [pts[((i + 1) % m) * 2] - ax, pts[((i + 1) % m) * 2 + 1] - ay];
    // Inward normal: towards the centroid.
    let [inx, iny] = [-ey, ex];
    if ((cx - ax) * inx + (cy - ay) * iny < 0) [inx, iny] = [-inx, -iny];
    const c0 = (ox - ax) * inx + (oy - ay) * iny;
    const c1 = ux * inx + uy * iny;
    if (Math.abs(c1) < 1e-9) {
      if (c0 < 0) t1 = t0;
    } else if (c1 > 0) t0 = Math.max(t0, -c0 / c1);
    else t1 = Math.min(t1, -c0 / c1);
  }
  return [t0, t1];
}

/** A gable roof on a convex footprint: two slopes from the eaves along it up to a ridge from end to end,
 * shaded by how each faces the NW light and patterned; the gable ends inked, a pale verge inside each. */
function gableRoof(g: MeshBuilder, pts: number[], tint: number, dir?: [number, number]) {
  const { cx, cy, ux, uy, lo, hi, halfW, rx, ry } = frame(pts, dir);
  const [nx, ny] = [-uy, ux];
  // (A lot that narrows by nearly half has no gable at its thin end: hipped to a short ridge.)
  if (!dir) {
    const across = (t: number) => {
      const [a, b] = chord(pts, rx + ux * t, ry + uy * t, nx, ny, cx, cy, 4 * halfW + hi - lo);
      return Math.max(0, b - a);
    };
    const [a, b] = [across(lo + 0.12 * (hi - lo)), across(hi - 0.12 * (hi - lo))];
    if (Math.min(a, b) < 0.55 * Math.max(a, b)) return hipRoof(g, pts, tint);
  }
  for (const sg of [1, -1]) {
    const half = clipHalf(pts, rx, ry, -sg * nx, -sg * ny);
    if (half.length < 6) continue;
    const uvd: number[] = [];
    for (let i = 0; i < half.length; i += 2) {
      const [dx, dy] = [half[i] - rx, half[i + 1] - ry];
      uvd.push(g.seed + (dx * ux + dy * uy) / FT, (halfW - sg * (dx * nx + dy * ny)) / FT, 1);
    }
    g.face(half, uvd, shadeHex(tint, slopeLight(sg * nx, sg * ny)));
  }
  const [t0, t1] = chord(pts, rx, ry, ux, uy, cx, cy, hi - lo + 1);
  if (t1 > t0) ridgeLine(g, rx + ux * t0, ry + uy * t0, rx + ux * t1, ry + uy * t1, tint);
  // The gable ends (edges across the ridge): a pale verge just inside, then ink.
  const m = pts.length / 2;
  for (let i = 0; i < m; i++) {
    const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[((i + 1) % m) * 2], pts[((i + 1) % m) * 2 + 1]];
    const l = Math.hypot(bx - ax, by - ay);
    if (l < 1e-6 || Math.abs((bx - ax) * ux + (by - ay) * uy) > 0.6 * l) continue;
    let [ix, iy] = [-(by - ay) / l, (bx - ax) / l];
    if ((cx - ax) * ix + (cy - ay) * iy < 0) [ix, iy] = [-ix, -iy];
    const d = 0.2 * FT;
    g.line(ax + ix * d, ay + iy * d, bx + ix * d, by + iy * d, 0.3 * FT, shadeHex(tint, 1.18), 0.9);
    g.line(ax, ay, bx, by, INK_OUT, ROOF_INK, 1);
  }
}

/** A simple polygon moved in by w on every side (mitred corners, capped); null if it turns inside out. */
function inset(pts: number[], w: number): number[] | null {
  const m = pts.length / 2;
  const sg = signedArea(pts) > 0 ? 1 : -1;
  const nrm = (i: number): [number, number] => {
    const j = (i + 1) % m;
    const [ex, ey] = [pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]];
    const l = Math.hypot(ex, ey) || 1;
    return [(-sg * ey) / l, (sg * ex) / l];
  };
  const out: number[] = [];
  for (let i = 0; i < m; i++) {
    const [ax, ay] = nrm((i + m - 1) % m);
    const [bx, by] = nrm(i);
    const k = Math.max(0.35, 1 + ax * bx + ay * by);
    out.push(pts[i * 2] + (w * (ax + bx)) / k, pts[i * 2 + 1] + (w * (ay + by)) / k);
  }
  const a = signedArea(out);
  return a * sg > 0.15 * Math.abs(signedArea(pts)) ? out : null;
}

/** A flat roof behind a parapet: the parapet's coping round it (a band inked on both edges, lit on the
 * sides facing the NW light and shaded on the SE ones), the roof's field inside (patterned, a few soft
 * hatched patches: `colormesh.frag`), the shadow the NW parapet casts on it towards the SE and the lit
 * inner face of the far side, and a small water spout (two on a long side) out through the parapet on
 * its lee side. What stands on it is drawn after (`flatDetails`). */
function flatRoof(g: MeshBuilder, pts: number[], tint: number) {
  const m = pts.length / 2;
  const { ux, uy, halfW } = frame(pts);
  const w = Math.min(1.2 * FT, halfW * 0.3);
  const [ox, oy] = [pts[0], pts[1]];
  const uv = (x: number, y: number): [number, number] => [g.seed + ((x - ox) * ux + (y - oy) * uy) / FT, (-(x - ox) * uy + (y - oy) * ux) / FT];
  const inner = inset(pts, w);
  if (!inner) {
    g.patch(pts, uv, shadeHex(tint, 1.02));
    return;
  }
  // The coping in three tones: lit on the sides facing the NW light, shaded on the SE ones.
  const osg = signedArea(pts) > 0 ? 1 : -1;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    const out = (osg * (by - ay) - osg * (bx - ax)) / l / Math.SQRT2;
    g.poly([ax, ay, bx, by, inner[j * 2], inner[j * 2 + 1], inner[i * 2], inner[i * 2 + 1]], shadeHex(tint, out < -0.3 ? 1.28 : out > 0.3 ? 0.86 : 1.1));
  }
  g.patch(inner, uv, shadeHex(tint, 1.0));
  const sg = signedArea(inner) > 0 ? 1 : -1;
  for (let i = 0; i < m; i++) {
    const [ax, ay, bx, by] = [inner[i * 2], inner[i * 2 + 1], inner[((i + 1) % m) * 2], inner[((i + 1) % m) * 2 + 1]];
    const l = Math.hypot(bx - ax, by - ay);
    if (l < 1e-6) continue;
    // (Out towards the parapet.)
    const [onx, ony] = [(sg * (by - ay)) / l, (-sg * (bx - ax)) / l];
    const nw = -(onx + ony) / Math.SQRT2;
    if (nw > 0.25) {
      const d = w * 1.7 * nw;
      g.poly([ax, ay, bx, by, bx - onx * d, by - ony * d, ax - onx * d, ay - ony * d], 0x000000, 0.3);
    } else if (nw < -0.25) {
      const d = w * 0.3;
      g.poly([ax, ay, bx, by, bx - onx * d, by - ony * d, ax - onx * d, ay - ony * d], shadeHex(tint, 1.22), 0.6);
    }
  }
  g.outline(inner, INK_LINE, ROOF_INK);
  g.outline(pts, INK_OUT, ROOF_INK);
  // Water spouts through the lee (S, E) parapet's longest side.
  let [best, bi] = [0, -1];
  for (let i = 0; i < m; i++) {
    const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[((i + 1) % m) * 2], pts[((i + 1) % m) * 2 + 1]];
    const l = Math.hypot(bx - ax, by - ay);
    if (l > best && l > 1.5 * PX && (osg * (by - ay) - osg * (bx - ax)) / l > 0.6) [best, bi] = [l, i];
  }
  if (bi < 0) return;
  const [ax, ay, bx, by] = [pts[bi * 2], pts[bi * 2 + 1], pts[((bi + 1) % m) * 2], pts[((bi + 1) % m) * 2 + 1]];
  const [ex, ey] = [(bx - ax) / best, (by - ay) / best];
  const [onx, ony] = [osg * ey, -osg * ex];
  const n = best > 10 * PX ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const t = (best * (k + 1)) / (n + 1);
    const [px, py] = [ax + ex * t, ay + ey * t];
    const [hw, i0, o1] = [0.14 * FT, w, 0.5 * FT];
    const q = [px - ex * hw - onx * i0, py - ey * hw - ony * i0, px + ex * hw - onx * i0, py + ey * hw - ony * i0, px + ex * hw + onx * o1, py + ey * hw + ony * o1, px - ex * hw + onx * o1, py - ey * hw + ony * o1];
    g.poly(q.map((v) => v + 0.2 * FT), 0x000000, 0.25);
    g.poly(q, 0x8b6b4a);
    g.outline(q, INK_LINE, ROOF_INK);
  }
}

/** A circle as a polygon. */
function circle(cx: number, cy: number, r: number, n: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < n; k++) out.push(cx + r * Math.cos((2 * Math.PI * k) / n), cy + r * Math.sin((2 * Math.PI * k) / n));
  return out;
}

/** The plaster of a dome's drum and the flat roof round it (whitewash keeps its own). */
const PLASTER = 0xb4a68b;

/** A dome of radius r about (cx, cy) on its drum: its shadow on the roof round it, the drum's ring and a
 * lip on it, the dome in sixteen gores rising to a crown pulled towards the NW light (so it stands up off
 * the roof), each gore in one of three flat tones by the way it faces (lit NW, shaded SE), a lit cap at
 * the crown, ribs between gores up to a finial and two courses of tiles round it, inked round; a
 * whitewashed one smooth, in three round steps. */
function dome(g: MeshBuilder, cx: number, cy: number, r: number, tint: number) {
  const n = 28;
  const white = g.mat === 11;
  g.poly(circle(cx + r * 0.3, cy + r * 0.3, r * 1.08, n), 0x000000, 0.32);
  const drum = circle(cx, cy, r * 1.14, n);
  g.poly(drum, white ? shadeHex(tint, 0.94) : PLASTER);
  g.outline(drum, INK_LINE, ROOF_INK);
  g.outline(circle(cx, cy, r * 1.07, n), 0.012 * PX, shadeHex(white ? tint : PLASTER, 0.8), 0.8);
  // (Seen from straight above: its crown on the middle, only the light off it.)
  const nw = -Math.SQRT1_2;
  const [ax, ay] = [cx, cy];
  if (white) {
    // (Limewash, smooth: flat round steps of light, a crescent of shade left at the south-east.)
    for (const [f, k] of [[1, 0.86], [0.87, 0.98], [0.56, 1.07]]) {
      const d = nw * r * (1 - f) * 0.8;
      g.poly(circle(cx + d, cy + d, r * f, 24), shadeHex(tint, k));
    }
    g.outline(circle(cx, cy, r, 24), INK_OUT, ROOF_INK);
    g.poly(circle(ax, ay, Math.max(2, r * 0.09), 8), ROOF_INK);
    g.poly(circle(ax - r * 0.015, ay - r * 0.015, Math.max(1, r * 0.05), 8), 0xb8963e);
    return;
  }
  // (Round steps of light, each moved toward the north-west: in flat gores it reads as a parasol.)
  const gores = 16;
  const rim = (k: number): [number, number] => [cx + r * Math.cos((2 * Math.PI * k) / gores), cy + r * Math.sin((2 * Math.PI * k) / gores)];
  for (const [f, k] of [[1, 0.84], [0.9, 0.95], [0.68, 1.05], [0.36, 1.15]]) {
    const d = nw * r * (1 - f) * 0.8;
    g.poly(circle(cx + d, cy + d, r * f, 24), shadeHex(tint, k));
  }
  // (Courses of tiles round it, each ring nearer the crown as it rises.)
  const rib = shadeHex(tint, 0.7);
  for (const f of [0.72, 0.44]) {
    const [ox, oy] = [cx + (ax - cx) * (1 - f), cy + (ay - cy) * (1 - f)];
    g.outline(circle(ox, oy, r * f, n), 0.016 * PX, rib, 0.75);
  }
  for (let k = 0; k < gores; k++) {
    const [p] = [rim(k)];
    g.line(p[0] + (ax - p[0]) * 0.03, p[1] + (ay - p[1]) * 0.03, ax + (p[0] - ax) * 0.12, ay + (p[1] - ay) * 0.12, (k % 2 ? 0.012 : 0.02) * PX, rib, 0.85);
  }
  g.outline(circle(cx, cy, r, n), INK_OUT, ROOF_INK);
  g.poly(circle(ax, ay, Math.max(2, r * 0.09), 8), ROOF_INK);
  g.poly(circle(ax - r * 0.015, ay - r * 0.015, Math.max(1, r * 0.05), 8), 0xb8963e);
}

/** A domed roof: a flat roof behind its parapet round the drum, one dome over its widest middle (two
 * along a long one; none if it is too small for one), inside the footprint (`domeSpots`). */
function domeRoof(g: MeshBuilder, pts: number[], tint: number) {
  const code = g.code;
  const white = g.mat === 11;
  // (The flat roof round it plaster: flat clay's pattern, or whitewash's.)
  g.code = (white ? 11 : 8) + (code & ~15);
  flatRoof(g, pts, white ? tint : PLASTER);
  g.code = code;
  // (The drum's radius each: the dome's is a little less.)
  for (const [x, y, r] of domeSpots(pts, FT)) dome(g, x, y, r / 1.12, tint);
}

/** A round roof's eaves (`ROUND`, of one convex piece: `roundOutline`); else null. */
function roundOutline(roof: Roof): number[] | null {
  if (roof.shape !== ROUND || roof.cone || roof.battlements || roof.parts.length || !isConvex(roof.pts)) return null;
  return roundEaves(roof.pts);
}

/** A round roof's felt band (R5 towns, 115: `FELT_BAND`, by `Roof.shade`): none, or its colour. */
const FELT_BAND: (number | null)[] = [null, null, null, null, null, null, 0xa63e2c, null];

/** A low round roof (a yurt's, whatever its material: felt over the poles): a wedge per side in three
 * flat tones lit from the NW (shaded SE), faint seams along every other pole, two rope bands round it,
 * the crown's wooden ring with its cross over the smoke hole; unpatterned. */
function roundRoof(g: MeshBuilder, ring: number[], felt: number, band: number | null = null, sooty = false) {
  const n = ring.length / 2;
  let [cx, cy] = [0, 0];
  for (let i = 0; i < n; i++) [cx, cy] = [cx + ring[i * 2] / n, cy + ring[i * 2 + 1] / n];
  let r = 0;
  for (let i = 0; i < n; i++) r += Math.hypot(ring[i * 2] - cx, ring[i * 2 + 1] - cy) / n;
  for (let i = 0; i < n; i++) {
    const [ax, ay, bx, by] = [ring[i * 2], ring[i * 2 + 1], ring[((i + 1) % n) * 2], ring[((i + 1) % n) * 2 + 1]];
    const [mx, my] = [(ax + bx) / 2 - cx, (ay + by) / 2 - cy];
    const t = -(mx + my) / (Math.hypot(mx, my) || 1) / Math.SQRT2;
    const c = shadeHex(felt, t > 0.2 ? 1.08 : t > -0.55 ? 0.98 : 0.84);
    g.tri(g.vert(ax, ay, c, 1), g.vert(bx, by, c, 1), g.vert(cx, cy, c, 1));
  }
  const rc = Math.max(r * 0.2, 0.9 * FT);
  const at = (i: number, f: number): [number, number] => [cx + (ring[(i % n) * 2] - cx) * f, cy + (ring[(i % n) * 2 + 1] - cy) * f];
  // (Seams down every other pole, faint: a darker felt.)
  const seam = shadeHex(felt, 0.86);
  for (let i = 0; i < n; i += 2) {
    const [ax, ay] = at(i, rc / r + 0.02);
    const [bx, by] = at(i, 0.97);
    g.line(ax, ay, bx, by, 0.02 * PX, seam, 1);
  }
  // (R5 towns, 115: a coloured band of felt between the ropes on some; soot round the crown on a
  // smoke-browned or old one.)
  if (band !== null) {
    for (let i = 0; i < n; i++) {
      const [a0, a1, b0, b1] = [at(i, 0.56), at(i + 1, 0.56), at(i + 1, 0.76), at(i, 0.76)];
      g.poly([...a0, ...a1, ...b0, ...b1], band);
    }
  }
  if (sooty) {
    g.poly(circle(cx, cy, rc * 2.6, 16), shadeHex(felt, 0.72));
    g.poly(circle(cx, cy, rc * 1.8, 16), shadeHex(felt, 0.55));
  }
  // (Two girth ropes, dark hemp, following the sides.)
  for (const f of [0.52, 0.8]) {
    const band: number[] = [];
    for (let i = 0; i < n; i++) band.push(...at(i, f));
    g.outline(band, 0.06 * PX, 0x4a3d31);
  }
  // The crown: a wooden ring, the smoke hole dark inside it, crossed by two bars.
  const wood = 0x8a6a48;
  g.poly(circle(cx, cy, rc, 16), wood);
  g.poly(circle(cx, cy, rc * 0.7, 16), 0x2e2822);
  const s = rc * 0.78;
  g.line(cx - s, cy, cx + s, cy, 0.03 * PX, wood, 1);
  g.line(cx, cy - s, cx, cy + s, 0.03 * PX, wood, 1);
  g.outline(circle(cx, cy, rc, 16), INK_LINE, ROOF_INK);
}

/** A low, nearly flat roof of felt or turf over a convex footprint (a steppe home's: R5 towns, 114): the felt
 * (turf) patterned whole, a soft rolled edge lit on its NW sides and shaded on its SE ones, a faint hump along
 * the ridge; felt held down by ropes across it weighted with stones at the eaves, turf tufted with grass;
 * a small smoke hole with its flap. */
function lowRoof(g: MeshBuilder, pts: number[], tint: number, turf: boolean) {
  const m = pts.length / 2;
  const { cx, cy, ux, uy, lo, hi, halfW, rx, ry } = frame(pts);
  const [ox, oy] = [pts[0], pts[1]];
  const uv = (x: number, y: number): [number, number] => [g.seed + ((x - ox) * ux + (y - oy) * uy) / FT, (-(x - ox) * uy + (y - oy) * ux) / FT];
  const w = Math.min(0.8 * FT, halfW * 0.28);
  const inner = inset(pts, w);
  g.patch(pts, uv, tint);
  if (inner) {
    const osg = signedArea(pts) > 0 ? 1 : -1;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]];
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const out = (osg * (by - ay) - osg * (bx - ax)) / l / Math.SQRT2;
      g.poly([ax, ay, bx, by, inner[j * 2], inner[j * 2 + 1], inner[i * 2], inner[i * 2 + 1]], shadeHex(tint, out < -0.3 ? 1.12 : out > 0.3 ? 0.8 : 0.94), 0.85);
    }
    // (The hump: the half toward the SE a shade darker.)
    const [nx, ny] = [-uy, ux];
    const lit = nx + ny < 0 ? 1 : -1;
    const [t0, t1] = [lo + w, hi - w];
    if (t1 > t0 && halfW > 2 * w) {
      const side = (s: number) => [rx + ux * t0 + nx * s, ry + uy * t0 + ny * s, rx + ux * t1 + nx * s, ry + uy * t1 + ny * s];
      const [a, b] = [side(0), side(-lit * (halfW - w))];
      g.poly([a[0], a[1], a[2], a[3], b[2], b[3], b[0], b[1]], 0x000000, 0.08);
      g.line(a[0], a[1], a[2], a[3], 0.03 * PX, shadeHex(tint, 0.82), 0.7);
    }
  }
  if (turf) {
    // (Grass tufts over it, a few bare patches.)
    let seed = (Math.round(cx * 3.1) * 73856093) ^ (Math.round(cy * 1.7) * 19349663);
    const rnd = () => {
      seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0;
      return ((seed ^ (seed >>> 13)) >>> 0) / 4294967296;
    };
    const k = Math.min(14, Math.max(3, Math.round(((hi - lo) * halfW) / (12 * FT * FT))));
    for (let q = 0; q < k; q++) {
      const [a, b] = [lo + w + rnd() * Math.max(0, hi - lo - 2 * w), (rnd() * 2 - 1) * Math.max(0, halfW - w * 1.5)];
      const [x, y] = [rx + ux * a - uy * b, ry + uy * a + ux * b];
      const h = (0.5 + rnd() * 0.4) * FT;
      for (const dx of [-0.7, 0, 0.7]) g.line(x + dx * h * 0.25, y, x + dx * h * 0.7, y - h * (dx === 0 ? 1.1 : 0.8), 0.03 * PX, q % 2 ? 0x6f7f42 : 0x5d6e38, 1);
    }
  } else {
    // (Ropes across the felt, a stone weighting each end.)
    const [nx, ny] = [-uy, ux];
    const len = hi - lo;
    const count = len > 22 * FT ? 3 : len > 11 * FT ? 2 : 1;
    for (let q = 0; q < count; q++) {
      const t = lo + (len * (q + 1)) / (count + 1);
      const [px, py] = [rx + ux * t, ry + uy * t];
      const [c0, c1] = chord(pts, px, py, nx, ny, cx, cy, halfW * 4);
      if (c1 - c0 < 2 * FT) continue;
      const [ax, ay, bx, by] = [px + nx * (c0 + 0.3 * FT), py + ny * (c0 + 0.3 * FT), px + nx * (c1 - 0.3 * FT), py + ny * (c1 - 0.3 * FT)];
      g.line(ax, ay, bx, by, 0.06 * PX, 0x4a3d31, 1);
      for (const [sx, sy] of [
        [ax, ay],
        [bx, by],
      ]) {
        g.poly(circle(sx + 0.15 * FT, sy + 0.15 * FT, 0.55 * FT, 8), 0x000000, 0.25);
        g.poly(circle(sx, sy, 0.55 * FT, 8), 0x8f877a);
        g.outline(circle(sx, sy, 0.55 * FT, 8), INK_LINE, ROOF_INK);
      }
    }
  }
  // (A small smoke hole a little off the middle, its flap.)
  if (halfW > 3 * FT) {
    const [sx, sy] = [rx + ux * (lo + (hi - lo) * 0.42), ry + uy * (lo + (hi - lo) * 0.42)];
    const s = 0.8 * FT;
    const sq = [sx - ux * s + uy * s, sy - uy * s - ux * s, sx + ux * s + uy * s, sy + uy * s - ux * s, sx + ux * s - uy * s, sy + uy * s + ux * s, sx - ux * s - uy * s, sy - uy * s + ux * s];
    g.poly(sq, 0x2e2822);
    g.outline(sq, INK_LINE, ROOF_INK);
    g.poly([sq[0], sq[1], sq[2], sq[3], sx + uy * s * 0.2, sy - ux * s * 0.2], shadeHex(tint, 0.85));
  }
}

/** A round roof's middle radius. */
function ringRadius(ring: number[]): number {
  const n = ring.length / 2;
  let [cx, cy, r] = [0, 0, 0];
  for (let i = 0; i < n; i++) [cx, cy] = [cx + ring[i * 2] / n, cy + ring[i * 2 + 1] / n];
  for (let i = 0; i < n; i++) r += Math.hypot(ring[i * 2] - cx, ring[i * 2 + 1] - cy) / n;
  return r;
}

/** Past this radius a round felt roof is a felt hall's (yurts are 7-12 ft across the middle; halls 15-35). */
const HALL_RING = 13 * FT;
/** A felt hall's felt (`Roof.shade` 0-4): the yurts' cream, off-white, warm cream, banded cream, dusty grey. */
const HALL_FELT = [YURT_FELT[0], YURT_FELT[1], YURT_FELT[3], YURT_FELT[6], YURT_FELT[4]];

/** A felt hall's roof (a temple's, a town hall's, an inn's: R5 towns, 114): a yurt's scaled up. Felt in wide
 * panels round it, lit from the NW; every roof pole showing through as a line from the crown to the eaves; a
 * darker felt skirt at the eaves with a madder band, tied down by ropes; two girth ropes; the crown a big
 * wooden ring with its spokes over the smoke hole, a felt flap folded half over it, soot round it. */
function hallRoof(g: MeshBuilder, ring: number[], felt: number) {
  const n = ring.length / 2;
  let [cx, cy] = [0, 0];
  for (let i = 0; i < n; i++) [cx, cy] = [cx + ring[i * 2] / n, cy + ring[i * 2 + 1] / n];
  const r = ringRadius(ring);
  const per = Math.max(1, Math.round(n / 12));
  for (let i = 0; i < n; i++) {
    const [ax, ay, bx, by] = [ring[i * 2], ring[i * 2 + 1], ring[((i + 1) % n) * 2], ring[((i + 1) % n) * 2 + 1]];
    const [mx, my] = [(ax + bx) / 2 - cx, (ay + by) / 2 - cy];
    const t = -(mx + my) / (Math.hypot(mx, my) || 1) / Math.SQRT2;
    const panel = Math.floor(i / per) % 2 ? 0.93 : 1;
    const c = shadeHex(felt, (t > 0.2 ? 1.08 : t > -0.55 ? 0.98 : 0.84) * panel);
    g.tri(g.vert(ax, ay, c, 1), g.vert(bx, by, c, 1), g.vert(cx, cy, c, 1));
  }
  const rc = Math.max(r * 0.17, 2.2 * FT);
  const at = (i: number, f: number): [number, number] => [cx + (ring[(i % n) * 2] - cx) * f, cy + (ring[(i % n) * 2 + 1] - cy) * f];
  const ringAt = (f: number) => {
    const out: number[] = [];
    for (let i = 0; i < n; i++) out.push(...at(i, f));
    return out;
  };
  // (The skirt of darker felt at the eaves, a madder band along it.)
  for (let i = 0; i < n; i++) {
    g.poly([...at(i, 0.84), ...at(i + 1, 0.84), ...at(i + 1, 1), ...at(i, 1)], shadeHex(felt, 0.82));
    g.poly([...at(i, 0.88), ...at(i + 1, 0.88), ...at(i + 1, 0.94), ...at(i, 0.94)], 0x9a3d2c);
  }
  // (The poles under the felt, each a line from the crown to the eaves; seams between the panels darker.)
  const pole = shadeHex(felt, 0.72);
  for (let i = 0; i < n; i++) {
    const [ax, ay] = at(i, rc / r + 0.03);
    const [bx, by] = at(i, 0.84);
    g.line(ax, ay, bx, by, (i % per ? 0.035 : 0.06) * PX, i % per ? pole : shadeHex(felt, 0.6), 1);
  }
  // (Ropes down over the skirt at every panel's seam, and two girth ropes.)
  for (let i = 0; i < n; i += per) {
    const [ax, ay] = at(i, 0.8);
    const [bx, by] = at(i, 1.0);
    g.line(ax, ay, bx, by, 0.07 * PX, 0x4a3d31, 1);
  }
  for (const f of [0.44, 0.7, 0.84]) g.outline(ringAt(f), (f === 0.84 ? 0.05 : 0.08) * PX, 0x4a3d31);
  // The crown: soot round it, the wooden ring, its spokes over the dark smoke hole, a felt flap half over it.
  g.poly(circle(cx, cy, rc * 1.7, 20), shadeHex(felt, 0.78));
  const wood = 0x8a6a48;
  g.poly(circle(cx, cy, rc, 20), wood);
  g.poly(circle(cx, cy, rc * 0.74, 20), 0x2e2822);
  for (let k = 0; k < 8; k++) {
    const t = (k / 8) * Math.PI;
    const [dx, dy] = [Math.cos(t) * rc * 0.8, Math.sin(t) * rc * 0.8];
    g.line(cx - dx, cy - dy, cx + dx, cy + dy, 0.04 * PX, wood, 1);
  }
  const flap: number[] = [];
  for (let k = 0; k <= 10; k++) {
    const t = Math.PI * 0.25 + (k / 10) * Math.PI;
    flap.push(cx + Math.cos(t) * rc * 0.98, cy + Math.sin(t) * rc * 0.98);
  }
  g.poly(flap, shadeHex(felt, 0.9));
  g.outline(flap, INK_LINE, ROOF_INK);
  g.outline(circle(cx, cy, rc, 20), INK_OUT, ROOF_INK);
}

/** A yurt's door on the ring's first side (`town::round_off` turns the ring so that side faces the nearest
 * lane or the camp's middle): a small painted panel under a felt hood, through the rim, inked; drawn over
 * the eaves' ink. */
function yurtDoor(g: MeshBuilder, ring: number[], felt: number) {
  const n = ring.length / 2;
  let [cx, cy] = [0, 0];
  for (let i = 0; i < n; i++) [cx, cy] = [cx + ring[i * 2] / n, cy + ring[i * 2 + 1] / n];
  const [ex, ey] = [(ring[0] + ring[2]) / 2, (ring[1] + ring[3]) / 2];
  const l = Math.hypot(ex - cx, ey - cy) || 1;
  // (Outward, and along the rim.)
  const [ox, oy] = [(ex - cx) / l, (ey - cy) / l];
  const [tx, ty] = [-oy, ox];
  // (R5 towns: a felt hall's door, on a ring past a yurt's 15 ft, the bigger with it: double at 35 ft.)
  // (R5 towns, 114: a felt hall's grows faster, as wide as a cart at 40 ft across, with a painted frame.)
  const hall = l > HALL_RING;
  const k = hall ? Math.min(2.6, 1.3 + (l - HALL_RING) / (9 * FT)) : 1 + Math.max(0, l - 15 * FT) / (20 * FT);
  const [w, out, ins] = [1.6 * FT * k, 1.1 * FT * k, 1.4 * FT * k];
  const at = (a: number, b: number) => [ex + tx * a + ox * b, ey + ty * a + oy * b];
  const hood = [...at(-w, -ins), ...at(w, -ins), ...at(w, out), ...at(-w, out)];
  if (hall) g.poly([...at(-w, -ins + 0.6 * FT), ...at(w + 0.6 * FT, -ins + 0.6 * FT), ...at(w + 0.6 * FT, out + 0.6 * FT), ...at(-w, out + 0.6 * FT)], 0x000000, 0.25);
  g.poly(hood, shadeHex(felt, 0.9));
  if (hall) g.poly([...at(-w * 0.72, -ins * 0.3), ...at(w * 0.72, -ins * 0.3), ...at(w * 0.72, out), ...at(-w * 0.72, out)], 0xc49a3a);
  g.poly([...at(-w * 0.6, -ins * 0.2), ...at(w * 0.6, -ins * 0.2), ...at(w * 0.6, out), ...at(-w * 0.6, out)], 0x8a4a32);
  if (hall) g.line(...(at(0, -ins * 0.2) as [number, number]), ...(at(0, out) as [number, number]), 0.04 * PX, 0x4a2a1a, 1);
  g.outline(hood, hall ? INK_OUT : INK_LINE, ROOF_INK);
}

/** Where along a flat roof's middle its chimney stands: clear of what else is on it (`Roof.plan`), if it can. */
function clearSpot(roof: Roof): number {
  const spots = [0.2, 0.8, 0.35, 0.65, 0.5];
  const plan = roof.plan;
  if (!plan) return spots[0];
  const { ux, uy, lo, hi, rx, ry } = frame(roof.pts);
  const free = (at: number) => {
    const t = lo + (hi - lo) * at;
    const [dx, dy] = [(rx + ux * t - plan.o[0]) / PX, (ry + uy * t - plan.o[1]) / PX];
    const [x, y] = [dx * plan.u[0] + dy * plan.u[1], dy * plan.u[0] - dx * plan.u[1]];
    return plan.items.every((f) => x < f.x - 0.35 || x > f.x + f.w + 0.35 || y < f.y - 0.35 || y > f.y + f.h + 0.35);
  };
  return spots.find(free) ?? spots[0];
}

/** A smithy's (kiln's, still's) chimney on its ridge `at` of the way along, and the soot round it. */
function smoke(g: MeshBuilder, pts: number[], at: number, soot0 = 0x221e1b) {
  const { ux, uy, lo, hi, halfW, rx, ry } = frame(pts);
  const t = lo + (hi - lo) * at;
  const [x, y] = [rx + ux * t, ry + uy * t];
  const r = Math.min(4.5 * FT, halfW * 1.2 + FT);
  const [sx, sy] = [x + 0.5 * FT, y + 0.5 * FT];
  const soot = circle(sx, sy, r, 12);
  const uvd: number[] = [];
  for (let i = 0; i < soot.length; i += 2) uvd.push((soot[i] - sx) / r, (soot[i + 1] - sy) / r, 1);
  g.face(soot, uvd, soot0, 1, SOOT);
  const sq = (h: number, dx = 0) => [x - ux * h + uy * h + dx, y - uy * h - ux * h + dx, x + ux * h + uy * h + dx, y + uy * h - ux * h + dx, x + ux * h - uy * h + dx, y + uy * h + ux * h + dx, x - ux * h - uy * h + dx, y - uy * h + ux * h + dx];
  g.poly(sq(0.9 * FT, 0.6 * FT), 0x000000, 0.3);
  g.poly(sq(0.9 * FT), 0x8f877a);
  g.outline(sq(0.9 * FT), INK_LINE, ROOF_INK);
  g.poly(sq(0.45 * FT), 0x1e1a16);
}

/** Draw with another material's pattern (a slate spire on a tiled temple). */
function withMat(g: MeshBuilder, mat: number, f: () => void) {
  const [m, c] = [g.mat, g.code];
  [g.mat, g.code] = [mat, mat + (c >= 0 ? c & ~15 : 0)];
  f();
  [g.mat, g.code] = [m, c];
}
