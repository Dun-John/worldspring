// The battlemap's ground with the parts no one sees left out: a hole under each roof, so the ground's
// shader (the dearest on the map) isn't run for what the roof then covers.
import earcut, { deviation } from 'earcut';
import type { ColorMesh, Roof } from './battlePrep';
import { convexParts, isConvex, signedArea } from './roofGeom';
import { courtRanges, PX, SOOT } from './roofMesh';

/** A chunk's ground, its corners at 0..1. */
export interface GroundCut {
  pos: Float32Array;
  index: Uint32Array;
}

/** Samples a square's side, for what the roofs cover. */
const PER_SQ = 4;
const STEP = PX / PER_SQ;
const FT = PX / 5;
/** A hole starts this far in from the eaves (px), and the roof must cover all of it and half that round it. */
const INSET = FT;
/** Holes smaller than this (px²) aren't worth their triangles. */
const LEAST = 4 * PX * PX;
/** Roof triangles under this (twice their px²) are passed over: a hole short of one is a hole not made, no more. */
const SPECK = 0.1 * PX * PX;
/** Holes keep this far from the chunk's sides (px): the neighbour's ground meets them whole. */
const EDGE = 4;

/** Each run of samples within `pts` (even-odd): (row, first, last + 1), on an `n` × `n` grid, until `f` says false.
 * Whether it never did. */
function runs(pts: ArrayLike<number>, n: number, f: (row: number, a: number, b: number) => boolean): boolean {
  const m = pts.length / 2;
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 0; i < m; i++) {
    lo = Math.min(lo, pts[i * 2 + 1]);
    hi = Math.max(hi, pts[i * 2 + 1]);
  }
  const at: number[] = [];
  for (let row = Math.max(0, Math.ceil(lo / STEP - 0.5)); row < n && (row + 0.5) * STEP <= hi; row++) {
    const y = (row + 0.5) * STEP;
    at.length = 0;
    for (let i = 0, j = m - 1; i < m; j = i++) {
      const [ay, by] = [pts[j * 2 + 1], pts[i * 2 + 1]];
      if (ay > y === by > y) continue;
      at.push(pts[j * 2] + ((y - ay) / (by - ay)) * (pts[i * 2] - pts[j * 2]));
    }
    // (Two crossings but for a bent outline.)
    if (at.length > 2) at.sort((p, q) => p - q);
    else if (at[0] > at[1]) at.reverse();
    for (let k = 0; k + 1 < at.length; k += 2) {
      const a = Math.max(0, Math.ceil(at[k] / STEP - 0.5));
      const b = Math.min(n, Math.ceil(at[k + 1] / STEP - 0.5));
      if (a < b && !f(row, a, b)) return false;
    }
  }
  return true;
}

/** Marks the samples in a triangle (thousands a chunk, so without `runs`' lists; the smallest left out: they lie on
 * larger ones). */
function mark(grid: Uint8Array, n: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
  if (Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) < SPECK) return;
  let t = 0;
  if (by < ay) (t = ax), (ax = bx), (bx = t), (t = ay), (ay = by), (by = t);
  if (cy < ay) (t = ax), (ax = cx), (cx = t), (t = ay), (ay = cy), (cy = t);
  if (cy < by) (t = bx), (bx = cx), (cx = t), (t = by), (by = cy), (cy = t);
  const last = Math.min(n - 1, Math.ceil(cy / STEP - 0.5) - 1);
  const long = (cx - ax) / (cy - ay);
  const upper = (bx - ax) / (by - ay);
  const lower = (cx - bx) / (cy - by);
  for (let row = Math.max(0, Math.ceil(ay / STEP - 0.5)); row <= last; row++) {
    const y = (row + 0.5) * STEP;
    const p = ax + (y - ay) * long;
    const q = y < by ? ax + (y - ay) * upper : bx + (y - by) * lower;
    const from = row * n + Math.max(0, Math.ceil((p < q ? p : q) / STEP - 0.5));
    const to = row * n + Math.min(n, Math.ceil((p < q ? q : p) / STEP - 0.5));
    for (let k = from; k < to; k++) grid[k] = 1;
  }
}

/** `pts` with every side moved in by `d`; null where a side is lost to it. */
function inset(pts: number[], d: number): number[] | null {
  const m = pts.length / 2;
  const sg = signedArea(pts) > 0 ? 1 : -1;
  const sides: [number, number, number, number][] = [];
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const [ex, ey] = [pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]];
    const l = Math.hypot(ex, ey);
    if (l < 1e-3) return null;
    sides.push([pts[i * 2] - ((sg * ey) / l) * d, pts[i * 2 + 1] + ((sg * ex) / l) * d, ex / l, ey / l]);
  }
  const out: number[] = [];
  for (let i = 0; i < m; i++) {
    const [ax, ay, ux, uy] = sides[(i + m - 1) % m];
    const [bx, by, vx, vy] = sides[i];
    const k = ux * vy - uy * vx;
    // (Two sides all but in line: the corner moved straight in.)
    if (Math.abs(k) < 0.02) {
      if (ux * vx + uy * vy < 0) return null;
      out.push(bx, by);
      continue;
    }
    const t = ((bx - ax) * vy - (by - ay) * vx) / k;
    out.push(ax + ux * t, ay + uy * t);
  }
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    if ((out[j * 2] - out[i * 2]) * sides[i][2] + (out[j * 2 + 1] - out[i * 2 + 1]) * sides[i][3] <= 0) return null;
  }
  return out;
}

/** A convex polygon's part between `lo` and `hi` on both axes. */
function clipped(pts: number[], lo: number, hi: number): number[] {
  let p = pts;
  for (const [axis, side, at] of [[0, 1, lo], [0, -1, hi], [1, 1, lo], [1, -1, hi]]) {
    const out: number[] = [];
    const m = p.length / 2;
    for (let i = 0, j = m - 1; i < m; j = i++) {
      const [da, db] = [side * (p[j * 2 + axis] - at), side * (p[i * 2 + axis] - at)];
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push(p[j * 2] + t * (p[i * 2] - p[j * 2]), p[j * 2 + 1] + t * (p[i * 2 + 1] - p[j * 2 + 1]));
      }
      if (db >= 0) out.push(p[i * 2], p[i * 2 + 1]);
    }
    p = out;
  }
  return p;
}

/** The ground of a chunk `span` px a side with a hole wherever `mesh`, its roofs as drawn, hides it: each roof's
 * outline (or its ranges round a court, or its convex pieces) a foot in from the eaves, if opaque roof covers
 * all of it. A court, an arena's sand, a ruin or an open passage so keeps its ground. Null: nothing to leave out. */
export function groundCut(roofs: Roof[], mesh: ColorMesh | null, span: number): GroundCut | null {
  if (!mesh) return null;
  const n = Math.round(span / STEP);
  // 1: under opaque roof; 2: in a hole already.
  const grid = new Uint8Array(n * n);
  const { pos, color, roof: look, index } = mesh;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const code = look[a * 4 + 2];
    // (Not shadows, lines, or the soot round a chimney, which fades out.)
    if (color[a * 4 + 3] < 1 || code < -1.5 || (code >= 0 && (Math.round(code) & 15) === SOOT)) continue;
    if (color[b * 4 + 3] < 1 || color[c * 4 + 3] < 1) continue;
    mark(grid, n, pos[a * 2], pos[a * 2 + 1], pos[b * 2], pos[b * 2 + 1], pos[c * 2], pos[c * 2 + 1]);
  }
  const rings: number[] = [0, 0, span, 0, span, span, 0, span];
  const holes: number[] = [];
  const cut = (pts: number[]): boolean => {
    // (Each a hair more or less than the last: earcut drops the middle corners of a row of houses' fronts
    // if they lie in one line, which leaves seams.)
    const hair = 0.13 * ((holes.length * 5) % 16);
    let [near, hole] = [inset(pts, INSET / 2), inset(pts, INSET + hair)];
    if (!near || !hole) return false;
    if (hole.some((v) => v < EDGE || v > span - EDGE)) {
      if (!isConvex(pts)) return false;
      [near, hole] = [clipped(near, 0, span), clipped(hole, EDGE + hair, span - EDGE - hair)];
    }
    if (hole.length < 6 || Math.abs(signedArea(hole)) < LEAST) return false;
    const covered = (row: number, a: number, b: number) => {
      for (let k = row * n + a; k < row * n + b; k++) if (grid[k] !== 1) return false;
      return true;
    };
    if (!runs(near, n, covered)) return false;
    runs(hole, n, (row, a, b) => !!grid.fill(2, row * n + a, row * n + b));
    holes.push(rings.length / 2);
    for (const v of hole) rings.push(v);
    return true;
  };
  for (const roof of roofs) {
    if (roof.battlements || roof.pts.length < 6 || cut(roof.pts)) continue;
    const pieces = courtRanges(roof) ?? (isConvex(roof.pts) ? [] : convexParts(roof.pts));
    for (const p of pieces) if (p.length >= 6) cut(p);
  }
  if (!holes.length) return null;
  const out = earcut(rings, holes);
  // (Never a ground with a piece missing: whole if the triangles don't add up.)
  if (deviation(rings, holes, 2, out) > 1e-6) return null;
  return { pos: Float32Array.from(rings, (v) => v / span), index: Uint32Array.from(out) };
}
