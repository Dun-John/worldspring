// What stands on ordinary roofs (0.68 cities): chimneys, dormers, a guildhall's lantern, a shop's awning or a big
// house's balcony over the street, and on flat ones a hatch, and an awning or pots.
// Drawn into the roof mesh (`roofMesh.ts`), so nothing more to draw; each roof's own by its place (`Roof.idx`).
import type { Roof } from './battlePrep';
import type { MeshBuilder } from './roofMesh';
import { shade as shadeHex } from './color';
import { frame, signedArea } from './roofGeom';
import { PX } from '../render/scale';
import { INK, FT } from '../render/pen';

const LINE = 0.032 * PX;
/** Roof materials (`ROOF_MATERIALS`): thatch has a clay-lined stone stack and no dormers; lead and copper are halls'. */
const [THATCH, SLATE, CLAY, SHINGLE, GLAZED, PLANK] = [0, 1, 2, 3, 7, 10];
const HIP = 0;
const GABLE = 1;
/** Chimney stone, brick, limewash. */
const STACKS = [0x8f877a, 0x9a5a48, 0xc9bda3];
/** Awning cloths and rugs. */
const CLOTHS = [0xb5523f, 0x3f7a86, 0xc79a45, 0x6f8a4e, 0x8a5f8c];

type Fr = ReturnType<typeof frame>;
/** A place on a roof: `t` along its ridge, `s` across it (px). */
const on = (f: Fr, t: number, s: number): [number, number] => [f.rx + f.ux * t - f.uy * s, f.ry + f.uy * t + f.ux * s];

/** A roll of this roof's own, 0 to 1. */
function roll(roof: Roof, k: number): number {
  let h = Math.imul(roof.idx ^ (k * 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function box(f: Fr, t: number, s: number, a: number, b: number, off = 0): number[] {
  return [on(f, t - a, s - b), on(f, t + a, s - b), on(f, t + a, s + b), on(f, t - a, s + b)].flat().map((v) => v + off);
}

/** A box's ink (`MeshBuilder.ink`: two triangles, where `outline` takes eight). */
function inked(g: MeshBuilder, f: Fr, t: number, s: number, a: number, b: number) {
  g.ink(box(f, t, s, a, b), LINE * 0.6);
}

/** A stack `a` by `b` (half sides, ft) with `pots` flues in a row, its shadow down the roof. */
function chimney(g: MeshBuilder, f: Fr, t: number, s: number, a: number, b: number, pots: number, rgb: number) {
  const [A, B] = [a * FT, b * FT];
  const [near, far] = [box(f, t, s, A, B), box(f, t, s, A, B, 1.7 * FT)];
  g.poly(far, 0x000000, 0.26);
  inked(g, f, t, s, A, B);
  g.poly(near, shadeHex(rgb, 1.12));
  for (let i = 0; i < pots; i++) {
    const at = t + ((i + 0.5) / pots - 0.5) * 2 * (A - 0.3 * FT);
    g.poly(box(f, at, s, 0.65 * FT, 0.65 * FT), 0x1e1a16);
  }
}

/** A gabled dormer on the slope to side `sg`, `w` half wide: its little ridge runs level out from the slope, its two
 * cheeks' roofs meeting the slope in valleys. */
function dormer(g: MeshBuilder, f: Fr, t: number, sg: number, w: number, tint: number) {
  const s1 = Math.min(f.halfW * 0.86, f.halfW - 0.8 * FT);
  const s0 = Math.max(f.halfW * 0.3, s1 - 7 * FT);
  const v = Math.min(s0 + w, s1 - 0.8 * FT);
  const p = (dt: number, s: number) => on(f, t + dt, sg * s);
  const shadow = [...p(-w, v), ...p(w, v), ...p(w, s1), ...p(-w, s1)].map((x) => x + 1.1 * FT);
  g.poly(shadow, 0x000000, 0.24);
  // (Its ink under it, as `inked`.)
  g.ink([...p(-w, v), ...p(0, s0), ...p(w, v), ...p(w, s1), ...p(-w, s1)], LINE);
  for (const side of [-1, 1]) {
    // (Facing along the ridge, `side`.)
    const lit = (-(side * (f.ux + f.uy)) / Math.SQRT2 + 1) / 2;
    const pts = [...p(side * w, s1), ...p(0, s1), ...p(0, s0), ...p(side * w, v)];
    const uvd = [0, 0, 1, 0, w / FT, 1, (s1 - s0) / FT, w / FT, 1, (s1 - v) / FT, 0, 1];
    for (let i = 0; i < 4; i++) uvd[i * 3] += g.seed;
    // (One cheek always lighter than the other, and than the slope: at 45 degrees to the light too.)
    g.face(pts, uvd, shadeHex(tint, 0.9 + 0.3 * lit + (lit > 0.5 || (lit === 0.5 && side > 0) ? 0.1 : -0.1)));
  }
  const [ax, ay, bx, by] = [...p(0, s0), ...p(0, s1)];
  g.line(ax, ay, bx, by, LINE, INK, 0.7);
}

/** Which slope of its ridge (`dormer`'s `sg`) comes down to its street front (`Roof.front`); 0 neither: a gable end does. */
function streetSlope(f: Fr, roof: Roof): number {
  if (!roof.front) return 0;
  const n = roof.pts.length / 2;
  const [i, j] = [roof.front - 1, roof.front % n];
  const [ax, ay, bx, by] = [roof.pts[i * 2], roof.pts[i * 2 + 1], roof.pts[j * 2], roof.pts[j * 2 + 1]];
  if (Math.abs((bx - ax) * f.ux + (by - ay) * f.uy) < 0.85 * Math.hypot(bx - ax, by - ay)) return 0;
  return ((ax + bx) / 2 - f.rx) * -f.uy + ((ay + by) / 2 - f.ry) * f.ux > 0 ? 1 : -1;
}

/** A pitched house's chimneys and dormers (`pts`: its roof's, or its main range's). */
export function pitchedDetails(g: MeshBuilder, roof: Roof, pts: number[], tint: number) {
  if (roof.smoke || ![THATCH, SLATE, CLAY, SHINGLE, GLAZED, PLANK].includes(roof.material) || (roof.shape !== HIP && roof.shape !== GABLE) || pts.length !== 8) return;
  const f = frame(pts);
  const [long, half] = [(f.hi - f.lo) / FT, f.halfW / FT];
  if (half < 7 || long < 16) return;
  // (Along the ridge itself: a hip's stops short of its ends.)
  const end = roof.shape === HIP ? f.halfW : 2 * FT;
  const [lo, hi] = [f.lo + end, f.hi - end];
  const big = long * half * 2 > 1400;
  // (Down the slope over its street, never toward the house next door: none on a gable to the street.)
  const side = roof.mark === 4 && roof.material !== THATCH && roof.material !== PLANK && half >= 9.5 ? streetSlope(f, roof) : 0;
  const dormers = side !== 0;
  if (roll(roof, 1) < 0.85 && !(roof.mark === 3 && hi - lo < 22 * FT)) {
    const rgb = roof.material === THATCH || roll(roof, 2) < 0.55 ? STACKS[0] : roll(roof, 3) < 0.75 ? STACKS[1] : STACKS[2];
    const first = roll(roof, 4) < 0.5;
    // (On the slope away from the dormers.)
    const s = dormers ? -side * 0.22 * f.halfW : (roll(roof, 5) - 0.5) * 0.5 * f.halfW;
    // (By an end, a third along, or amid it.)
    // (Under a lantern on the ridge's middle, by an end, or none where the ridge is short.)
    const along = roof.mark === 3 ? 0.05 : [0.05, 0.05, 0.35, 0.5][Math.floor(roll(roof, 10) * 4)];
    const at = (first: boolean) => (hi > lo ? (first ? lo + along * (hi - lo) : hi - along * (hi - lo)) : (lo + hi) / 2);
    chimney(g, f, at(first), s, big ? 2.3 : 1.8, 1.45, big ? 2 : 1, rgb);
    if (big && along < 0.4 && hi - lo > 22 * FT && roll(roof, 6) < 0.6) {
      chimney(g, f, at(!first), dormers ? s : -s, 1.8, 1.45, 1, rgb);
    }
  }
  if (!dormers) return;
  // (One, off the middle as often as not, or a row of two or three; clear of the hips.)
  const w = Math.min(3, half * 0.24) * FT;
  const room = roof.shape === HIP ? [f.lo + 0.9 * f.halfW + w, f.hi - 0.9 * f.halfW - w] : [f.lo + 3 * FT + w, f.hi - 3 * FT - w];
  if (room[1] < room[0]) return;
  const n = Math.min(1 + Math.floor((room[1] - room[0]) / (4 * w)), roll(roof, 7) < 0.45 ? 1 : roll(roof, 9) < 0.6 ? 2 : 3);
  const one = [0.5, 0.2, 0.8][Math.floor(roll(roof, 8) * 3)];
  for (let i = 0; i < n; i++) dormer(g, f, room[0] + (room[1] - room[0]) * (n === 1 ? one : i / (n - 1)), side, w, tint);
}

/** Whether every corner of `box` lies on a roof `pts`, `clear` px in from its sides. */
function holds(pts: number[], box: number[], clear: number): boolean {
  const n = pts.length / 2;
  for (let k = 0; k < box.length; k += 2) {
    const [x, y] = [box[k], box[k + 1]];
    let c = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) c = !c;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
      if (Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y) < clear) return false;
    }
    if (!c) return false;
  }
  return true;
}

/** A flat roof lived on: its stair's hatch, and on some a striped awning, or pots along the parapet (a big one both).
 * `pts` its main part, whose skewed corners may lie off the roof: what won't fit there goes to another, or nowhere. */
export function flatDetails(g: MeshBuilder, roof: Roof, pts: number[], tint: number) {
  if (pts.length !== 8 || roll(roof, 1) >= 0.75) return;
  const f = frame(pts);
  const [long, half] = [(f.hi - f.lo) / FT, f.halfW / FT];
  if (half < 7.5 || long < 16) return;
  const mid = (f.lo + f.hi) / 2;
  const [T, S] = [(f.hi - f.lo) / 2 - 2 * FT, f.halfW - 2 * FT];
  const [ra, rb] = [roll(roof, 2) < 0.5 ? 1 : -1, roll(roof, 3) < 0.5 ? 1 : -1];
  const fits = (b: number[]) => holds(roof.pts, b, 1.5 * FT);
  const hatchAt = ([a, b]: number[]) => box(f, mid + a * (T - 2.4 * FT), b * (S - 2 * FT), 2.2 * FT, 1.7 * FT);
  const spot = [[ra, rb], [-ra, rb], [ra, -rb], [-ra, -rb]].find((k) => fits(hatchAt(k)));
  if (!spot) return;
  const [ka, kb] = spot;
  const hatch = hatchAt(spot);
  g.poly(hatch.map((v) => v + 1.2 * FT), 0x000000, 0.26);
  inked(g, f, mid + ka * (T - 2.4 * FT), kb * (S - 2 * FT), 2.2 * FT, 1.7 * FT);
  g.poly(hatch, shadeHex(tint, 1.16));
  g.poly(box(f, mid + ka * (T - 2.4 * FT), kb * (S - 2 * FT), 1.5 * FT, 1.05 * FT), 0x5a4030);
  const lived = roll(roof, 4);
  const big = long * half * 2 > 1500;
  if (!big && lived >= 0.55) return;
  if (big || lived < 0.2) {
    for (let i = 0; i < 3; i++) {
      const [pt, ps] = [mid + ka * (T - FT), -kb * (S - (1 + 2.1 * i) * FT)];
      if (!fits(box(f, pt, ps, 0.65 * FT, 0.65 * FT))) continue;
      inked(g, f, pt, ps, 0.65 * FT, 0.65 * FT);
      g.poly(box(f, pt, ps, 0.65 * FT, 0.65 * FT), i % 2 ? 0x7d9a4c : 0xa8603f);
    }
    if (!big) return;
  }
  const cloth = CLOTHS[Math.floor(roll(roof, 5) * CLOTHS.length)];
  const [a, b] = [Math.min((3 + 3 * roll(roof, 6)) * FT, T * 0.42), Math.min((2.8 + 1.4 * roll(roof, 7)) * FT, S * 0.45)];
  const [ct, cs] = [mid - ka * (T - a - 0.4 * FT), -kb * (S - b - 0.4 * FT)];
  const sheet = box(f, ct, cs, a, b);
  if (!fits(sheet)) return;
  g.poly(sheet.map((v) => v + 1.5 * FT), 0x000000, 0.24);
  inked(g, f, ct, cs, a, b);
  for (let i = 0; i < 6; i++) g.poly(box(f, ct - a + ((i + 0.5) * a) / 3, cs, a / 6, b), i % 2 ? 0xe9dcc0 : cloth);
}

/** What hangs over a building's street front (`Roof.front`): a shop's striped awning, a big house's balcony. */
export function frontDetails(g: MeshBuilder, roof: Roof) {
  if (!roof.front || (roof.mark !== 1 && roof.mark !== 2)) return;
  const n = roof.pts.length / 2;
  const [i, j] = [roof.front - 1, roof.front % n];
  const [ax, ay, bx, by] = [roof.pts[i * 2], roof.pts[i * 2 + 1], roof.pts[j * 2], roof.pts[j * 2 + 1]];
  const long = Math.hypot(bx - ax, by - ay) || 1;
  const [ex, ey] = [(bx - ax) / long, (by - ay) / long];
  const out = signedArea(roof.pts) > 0 ? 1 : -1;
  const [ox, oy] = [ey * out, -ex * out];
  /** `t` along the front, `d` out from it (px). */
  const quad = (t0: number, t1: number, d0: number, d1: number, off = 0) => [t0, d0, t1, d0, t1, d1, t0, d1].reduce<number[]>((p, _, k, q) => (k % 2 ? p : [...p, ax + ex * q[k] + ox * q[k + 1] + off, ay + ey * q[k] + oy * q[k + 1] + off]), []);
  const awning = roof.mark === 1;
  const w = awning ? Math.min(long - 2 * FT, Math.max(9 * FT, long * (0.4 + 0.25 * roll(roof, 21)))) : Math.min(long - 3 * FT, (10 + 4 * roll(roof, 21)) * FT);
  const t0 = (long - w) * (awning ? 0.25 + 0.5 * roll(roof, 22) : 0.5);
  const deep = (awning ? 4 : 3) * FT;
  g.poly(quad(t0, t0 + w, 0, deep, 1.3 * FT), 0x000000, 0.24);
  g.ink(quad(t0, t0 + w, 0, deep), LINE);
  if (awning) {
    const m = Math.max(5, Math.round(w / (2 * FT)) | 1);
    g.poly(quad(t0, t0 + w, 0, deep), 0xe9dcc0);
    for (let k = 0; k < m; k += 2) g.poly(quad(t0 + (k * w) / m, t0 + ((k + 1) * w) / m, 0, deep), CLOTHS[Math.floor(roll(roof, 23) * CLOTHS.length)]);
    // (Its valance, hanging in its own shade.)
    g.poly(quad(t0, t0 + w, deep - 0.6 * FT, deep), 0x000000, 0.18);
  } else {
    // (Its rail, then its boards inside.)
    g.poly(quad(t0, t0 + w, 0, deep), 0x8d6a48);
    g.poly(quad(t0 + 0.45 * FT, t0 + w - 0.45 * FT, 0, deep - 0.45 * FT), 0xb58e63);
  }
}

/** A guildhall's, a bank's or a library's lantern: a little square cupola on the middle of its ridge, in verdigris
 * or lead, a gilt finial at its peak. */
export function lantern(g: MeshBuilder, roof: Roof, pts: number[]) {
  if (roof.mark !== 3 || pts.length !== 8) return;
  const f = frame(pts);
  const a = Math.min(4 * FT, f.halfW * 0.34);
  const t = (f.lo + f.hi) / 2;
  g.poly(box(f, t, 0, a, a, 2.6 * FT), 0x000000, 0.28);
  inked(g, f, t, 0, a, a);
  g.poly(box(f, t, 0, a, a), 0xd9cdb0);
  const r = a - 0.7 * FT;
  inked(g, f, t, 0, r, r);
  const rgb = roll(roof, 31) < 0.6 ? 0x5f9c86 : 0x8c97a3;
  const c = box(f, t, 0, r, r);
  const [cx, cy] = on(f, t, 0);
  for (let k = 0; k < 4; k++) {
    const [px, py, qx, qy] = [c[k * 2], c[k * 2 + 1], c[((k + 1) % 4) * 2], c[((k + 1) % 4) * 2 + 1]];
    const [mx, my] = [(px + qx) / 2 - cx, (py + qy) / 2 - cy];
    g.poly([px, py, qx, qy, cx, cy], shadeHex(rgb, 1 - (0.24 * (mx + my)) / (Math.hypot(mx, my) || 1)));
  }
  inked(g, f, t, 0, 0.6 * FT, 0.6 * FT);
  g.poly(box(f, t, 0, 0.6 * FT, 0.6 * FT), 0xe0b64a);
}
