// What stands on ordinary roofs (0.68 cities): chimneys, dormers, a guildhall's lantern, a shop's awning or a big
// house's balcony over the street, and on flat ones what the interior's roof level holds.
// Drawn into the roof mesh (`roofMesh.ts`), so nothing more to draw; each roof's own by its place (`Roof.idx`).
import type { Roof } from './battlePrep';
import type { MeshBuilder } from './roofMesh';
import { shade as shadeHex } from './color';
import { frame, signedArea } from './roofGeom';
import { AWNING_RGB, RUG_RGB } from './protocol';
import { PX } from '../render/scale';
import { INK, FT } from '../render/pen';

const LINE = 0.032 * PX;
/** Roof materials (`ROOF_MATERIALS`): thatch has a clay-lined stone stack and no dormers; lead and copper are halls'. */
const [THATCH, SLATE, CLAY, SHINGLE, GLAZED, PLANK] = [0, 1, 2, 3, 7, 10];
const HIP = 0;
const GABLE = 1;
/** Chimney stone, brick, limewash. */
const STACKS = [0x8f877a, 0x9a5a48, 0xc9bda3];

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

/** The stairs' block (x, y, w, h) as drawn on a roof `outline` (both in grid units): its corners (x0, y0, x1, y1), `from`
 * in from its squares, a side by the parapet drawn in until `clear` lies between them. */
export function stairBox(outline: number[], [x, y, w, h]: readonly number[], from: number, clear: number): [number, number, number, number] {
  const n = outline.length / 2;
  const on = (px: number, py: number) => {
    let c = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay, bx, by] = [outline[i * 2], outline[i * 2 + 1], outline[j * 2], outline[j * 2 + 1]];
      if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) c = !c;
    }
    return c;
  };
  const inset = (at: (d: number) => [number, number]) => {
    let d = from;
    while (d < 0.4 && !on(...at(d - clear))) d += 0.05;
    return d;
  };
  const [mx, my] = [x + w / 2, y + h / 2];
  return [x + inset((d) => [x + d, my]), y + inset((d) => [mx, y + d]), x + w - inset((d) => [x + w - d, my]), y + h - inset((d) => [mx, y + h - d])];
}

/** How far (x, y) a box (x0, y0, x1, y1) on a roof `outline` moves in to stand `clear` inside its edges (the parapet), all in grid units. */
export function offParapet(outline: number[], box: readonly number[], clear: number): [number, number] {
  const n = outline.length / 2;
  const sg = signedArea(outline) > 0 ? 1 : -1;
  let [mx, my] = [0, 0];
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [ax, ay] = [outline[i * 2], outline[i * 2 + 1]];
      const [ex, ey] = [outline[j * 2] - ax, outline[j * 2 + 1] - ay];
      const l = Math.hypot(ex, ey);
      if (l < 1e-6) continue;
      let need = 0;
      for (const k of [0, 1, 2, 3]) {
        const [px, py] = [box[k % 2 ? 2 : 0] + mx - ax, box[k > 1 ? 3 : 1] + my - ay];
        const [t, d] = [(px * ex + py * ey) / l, (sg * (py * ex - px * ey)) / l];
        if (t >= 0 && t <= l && d > -0.6) need = Math.max(need, clear - d);
      }
      mx -= (sg * ey * need) / l;
      my += (sg * ex * need) / l;
    }
  }
  return [mx, my];
}

/** The parapet's width and a hand's breadth (squares): what stands on a roof keeps clear of it. */
export const PARAPET = 0.27;

/** Where a thing on a roof `outline` is drawn: its box, moved in off the parapet. */
export function onRoof(outline: number[], f: { x: number; y: number; w: number; h: number }): [number, number] {
  // (An awning or a rug reaches its squares' edges, a smaller thing stands in from them.)
  const d = f.w > 1 && f.h > 1 ? 0.03 : 0.12;
  const [mx, my] = offParapet(outline, [f.x + d, f.y + d, f.x + f.w - d, f.y + f.h - d], PARAPET);
  return [f.x + mx, f.y + my];
}

/** A washing line `L` squares long, by look `v`: its cloths folded over it (where along it, how long, how far across, colour),
 * its posts at `POST` from either end. */
export const POST = 0.22;
const CLOTHS = [0xe9dfc8, 0x5f82a6, 0xc47a62];
export function washing(L: number, v: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const wide = [0.8, 0.55, 0.95];
  for (let t = POST + 0.18, k = v; ; k++) {
    const w = wide[k % 3];
    if (t + w > L - POST - 0.1) return out;
    out.push([t, w, 0.5 + 0.08 * (k % 2), CLOTHS[(k + (v >> 1)) % 3]]);
    t += w + 0.18;
  }
}

/** Water jars standing together in a square, by look: each one's middle, radius and clay. */
export const JARS: [number, number, number, number][][] = [
  [[0.36, 0.37, 0.21, 0xb8734f], [0.7, 0.5, 0.17, 0xc98b62], [0.43, 0.74, 0.14, 0x9c5f45]],
  [[0.38, 0.42, 0.22, 0xc98b62], [0.68, 0.68, 0.16, 0xb8734f]],
];
/** The leafy clumps of a planter's square: each one's middle off the square's, its size and green. */
export const LEAVES: [number, number, number, number][] = [[-0.09, 0.07, 0.19, 0x4f7a3a], [0.1, 0.05, 0.17, 0x6b9648], [-0.01, -0.09, 0.15, 0x86ad58]];

/** The stair down through a flat roof, straight from above: its treads across a well (x0, y0, x1, y1), the top one at the far end of
 * its long side (as `InteriorLayer`'s stairs climb), each lower one deeper in shade: [x0, y0, x1, y1, colour]. */
const TREADS = [0xd0a56c, 0xb58c5a, 0x977148, 0x765638, 0x543c29, 0x33241b];
export function treads([x0, y0, x1, y1]: readonly number[]): [number, number, number, number, number][] {
  const n = TREADS.length;
  const along = x1 - x0 >= y1 - y0;
  return TREADS.map((c, k) => {
    const [a, b] = [1 - (k + 1) / n, 1 - k / n];
    return along ? [x0 + (x1 - x0) * a, y0, x0 + (x1 - x0) * b, y1, c] : [x0, y0 + (y1 - y0) * a, x1, y0 + (y1 - y0) * b, c];
  });
}

/** A rug's woven pattern by look, `L` by `W` squares: pieces of its border's (1), its motif's (2) and its ground's (0) dye, each a
 * convex outline (along it, across it). Diamonds down the middle; a medallion; bands at the ends; stripes across. */
export function rugPattern(L: number, W: number, v: number): { dye: 0 | 1 | 2; pts: [number, number][] }[] {
  const out: { dye: 0 | 1 | 2; pts: [number, number][] }[] = [];
  const m = W / 2;
  const diamond = (t: number, a: number, b: number, dye: 0 | 1 | 2) => out.push({ dye, pts: [[t - a, m], [t, m - b], [t + a, m], [t, m + b]] });
  const band = (t: number, w: number, dye: 0 | 1 | 2) => out.push({ dye, pts: [[t, 0.24], [t + w, 0.24], [t + w, W - 0.24], [t, W - 0.24]] });
  const k = v % 4;
  if (k === 0) {
    const n = Math.max(1, Math.round(L * 0.9));
    const a = Math.min(0.32, (L - 0.7) / n / 2.2);
    for (let i = 0; i < n; i++) diamond(0.35 + ((L - 0.7) * (i + 0.5)) / n, a, Math.min(a * 1.2, W * 0.26), 2);
  } else if (k === 1) {
    const [a, b] = [Math.min(L * 0.3, W * 0.62), W * 0.29];
    diamond(L / 2, a, b, 2);
    diamond(L / 2, a * 0.6, b * 0.6, 1);
    diamond(L / 2, a * 0.25, b * 0.25, 2);
  } else if (k === 2) {
    for (const t of [L * 0.17, L * 0.83 - 0.1]) band(t, 0.1, 2);
    for (const t of [L * 0.17 + 0.18, L * 0.83 - 0.28]) band(t, 0.1, 1);
    diamond(L / 2, Math.min(0.34, L * 0.16), W * 0.22, 2);
  } else {
    const n = Math.max(2, Math.round(L * 1.4));
    for (let i = 0; i < n; i++) band(0.24 + ((L - 0.48) * (i + 0.5)) / n - 0.07, 0.14, i % 2 ? 1 : 2);
  }
  return out;
}

/** What stands on a flat roof walked on (`Roof.plan`), each thing where the interior's roof level has it: the hatch or
 * the house its stairs come up in, jars, planters, a bench, sacks, an awning, a rug, washing on its line. */
export function flatDetails(g: MeshBuilder, roof: Roof, tint: number) {
  if (!roof.plan) return;
  const { o, u, items } = roof.plan;
  const at = (i: number, j: number): [number, number] => [o[0] + (u[0] * i - u[1] * j) * PX, o[1] + (u[1] * i + u[0] * j) * PX];
  const quad = (x0: number, y0: number, x1: number, y1: number, off = 0) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)].flat().map((v) => v + off * PX);
  const blob = (x: number, y: number, r: number, n: number, off = 0) => Array.from({ length: n }, (_, k) => at(x + r * Math.cos((k * 2 * Math.PI) / n + 0.4), y + r * Math.sin((k * 2 * Math.PI) / n + 0.4))).flat().map((v) => v + off * PX);
  const outline: number[] = [];
  for (let k = 0; k < roof.pts.length; k += 2) {
    const [dx, dy] = [(roof.pts[k] - o[0]) / PX, (roof.pts[k + 1] - o[1]) / PX];
    outline.push(dx * u[0] + dy * u[1], dy * u[0] - dx * u[1]);
  }
  const shadow = (pts: number[], a = 0.26) => g.poly(pts, 0x000000, a);
  const inkedPoly = (pts: number[], rgb: number) => {
    g.ink(pts, LINE * 0.6);
    g.poly(pts, rgb);
  };
  /** Bands `d` squares deep inside a box's four sides, each by how it faces the light (1 toward it, -1 away). */
  const sides = (c: number[], d: number, dye: (lit: number) => [number, number] | null) => {
    const [mx, my] = [(c[0] + c[4]) / 2, (c[1] + c[5]) / 2];
    for (let k = 0; k < 4; k++) {
      const q = (k + 1) % 4;
      const [ex, ey] = [(c[k * 2] + c[q * 2]) / 2 - mx, (c[k * 2 + 1] + c[q * 2 + 1]) / 2 - my];
      const l = Math.hypot(ex, ey);
      const rgb = dye(-(ex + ey) / (l * Math.SQRT2));
      if (!rgb) continue;
      // (Mitred: in along the two sides it runs between.)
      const m = Math.hypot(c[q * 2] - c[k * 2], c[q * 2 + 1] - c[k * 2 + 1]);
      const [tx, ty] = [((c[q * 2] - c[k * 2]) / m) * d * PX, ((c[q * 2 + 1] - c[k * 2 + 1]) / m) * d * PX];
      const [nx, ny] = [(-ex / l) * d * PX, (-ey / l) * d * PX];
      g.poly([c[k * 2], c[k * 2 + 1], c[q * 2], c[q * 2 + 1], c[q * 2] - tx + nx, c[q * 2 + 1] - ty + ny, c[k * 2] + tx + nx, c[k * 2 + 1] + ty + ny], rgb[0], rgb[1]);
    }
  };
  /** A plaster kerb `d` squares wide inside a box, its sides lit and shaded as the parapet's. */
  const kerb = ([x0, y0, x1, y1]: number[], d: number) => {
    const c = quad(x0, y0, x1, y1);
    g.ink(c, LINE * 0.7);
    sides(c, d, (lit) => [shadeHex(tint, lit > 0.3 ? 1.3 : lit < -0.3 ? 0.84 : 1.12), 1]);
  };
  for (const { what, v, w, h, ...at0 } of items) {
    // (Off the parapet; the stairs have their own way, `stairBox`.)
    const [x, y] = what < 2 ? [at0.x, at0.y] : onRoof(outline, { ...at0, w, h });
    const along = w >= h;
    /** `t` along its long side, `s` across it (squares). */
    const strip = (t0: number, t1: number, s0: number, s1: number, off = 0) => (along ? quad(x + t0, y + s0, x + t1, y + s1, off) : quad(x + s0, y + t0, x + s1, y + t1, off));
    const [L, W] = along ? [w, h] : [h, w];
    if (what === 0) {
      // (Its stair seen down the well, in a kerb of plaster.)
      const [x0, y0, x1, y1] = stairBox(outline, [x, y, w, h], 0.08, 0.26);
      kerb([x0, y0, x1, y1], 0.12);
      const well = [x0 + 0.12, y0 + 0.12, x1 - 0.12, y1 - 0.12];
      for (const [a, b, c, d, rgb] of treads(well)) g.poly(quad(a, b, c, d), rgb);
      for (const [a, b, c, d] of treads(well).slice(0, -1)) g.poly(along ? quad(a, b, a + 0.035, d) : quad(a, b, c, b + 0.035), 0x241a12, 0.75);
      g.outline(quad(well[0], well[1], well[2], well[3]), LINE * 0.5, INK);
    } else if (what === 1) {
      // The stair house, as seen from above: a little hipped roof of clay, the dark of its doorway under the eave, a step out from it.
      const [x0, y0, x1, y1] = stairBox(outline, [x, y, w, h], 0.02, 0);
      const [i, j] = v & 1 ? (along ? [x + 1, y] : [x, y + 1]) : [x, y];
      const side = v >> 1;
      /** A strip along the door's side of the house, from `d0` to `d1` out of it. */
      const by = (a: number, b: number, d0: number, d1: number) => (side === 0 ? quad(i + a, y0 - d1, i + b, y0 - d0) : side === 1 ? quad(x1 + d0, j + a, x1 + d1, j + b) : side === 2 ? quad(i + a, y1 + d0, i + b, y1 + d1) : quad(x0 - d1, j + a, x0 - d0, j + b));
      inkedPoly(by(0.14, 0.86, 0, 0.36), shadeHex(tint, 1.16));
      shadow(quad(x0, y0, x1, y1, 0.42), 0.36);
      g.poly(by(0.2, 0.8, 0, 0.13), 0x3b2a20);
      const c = quad(x0, y0, x1, y1);
      g.ink(c, LINE);
      const half = (along ? y1 - y0 : x1 - x0) / 2;
      const [r0, r1] = along ? [at(x0 + half, y0 + half), at(x1 - half, y0 + half)] : [at(x0 + half, y0 + half), at(x0 + half, y1 - half)];
      const ends = along ? [r0, r1, r1, r0] : [r0, r0, r1, r1];
      for (let k = 0; k < 4; k++) {
        const q = (k + 1) % 4;
        const [e, f] = [ends[k], ends[q]];
        const [nx, ny] = [(c[k * 2] + c[q * 2]) / 2 - (c[0] + c[4]) / 2, (c[k * 2 + 1] + c[q * 2 + 1]) / 2 - (c[1] + c[5]) / 2];
        const lit = -(nx + ny) / (Math.hypot(nx, ny) * Math.SQRT2);
        g.poly([c[k * 2], c[k * 2 + 1], c[q * 2], c[q * 2 + 1], ...f, ...(e === f ? [] : e)], shadeHex(0xb27a5a, 1 + 0.17 * lit));
      }
      for (let k = 0; k < 4; k++) g.line(c[k * 2], c[k * 2 + 1], ends[k][0], ends[k][1], LINE * 0.45, 0x5e3a2a, 1);
      g.line(r0[0], r0[1], r1[0], r1[1], LINE * 0.7, 0x5e3a2a, 1);
    } else if (what === 2) {
      const jars = JARS[v % 2];
      shadow(blob(x + 0.52, y + 0.52, 0.34, 6, 0.08), 0.2);
      for (const [dx, dy, r, rgb] of jars) {
        inkedPoly(blob(x + dx, y + dy, r, 7), rgb);
        g.poly(blob(x + dx, y + dy, r * 0.44, 5), 0x2e1f18);
      }
    } else if (what === 3) {
      shadow(strip(0.12, L - 0.12, 0.12, W - 0.12, 0.1));
      inkedPoly(strip(0.12, L - 0.12, 0.12, W - 0.12), v % 2 ? 0xa87252 : 0x9a7448);
      g.poly(strip(0.2, L - 0.2, 0.2, W - 0.2), 0x5e432e);
      for (const [dx, dy, r, rgb] of LEAVES) inkedPoly(blob(x + w / 2 + dx, y + h / 2 + dy, r, 6), rgb);
      if (v % 4 >= 2) g.poly(blob(x + w / 2, y + h / 2, 0.1, 4), [0xb04a36, 0xd0b048, 0xe8dcc4][v % 3]);
    } else if (what === 4) {
      // (Its legs' ends out from under the seat, the seat of two planks, the back one lit.)
      shadow(strip(0.06, L - 0.06, 0.32, 0.68, 0.12));
      for (const t of [0.16, L - 0.26]) g.poly(strip(t, t + 0.1, 0.25, 0.75), 0x5a4030);
      inkedPoly(strip(0.06, L - 0.06, 0.32, 0.68), 0x5a3d2b);
      // (Two planks, a gap between, a batten at each end.)
      g.poly(strip(0.09, L - 0.09, 0.34, 0.485), 0xc0935c);
      g.poly(strip(0.09, L - 0.09, 0.52, 0.66), 0xa67c4e);
    } else if (what === 5) {
      // (Three, as `grainSacks` has them, each tied in the middle.)
      shadow(blob(x + 0.5, y + 0.5, 0.42, 5, 0.12), 0.2);
      const oval = (cx: number, cy: number, a: number, b: number, n: number, off = 0) => Array.from({ length: n }, (_, k) => (k * 2 * Math.PI) / n).flatMap((q) => at(cx + a * Math.cos(q) * 0.955 - b * Math.sin(q) * 0.295, cy + a * Math.cos(q) * 0.295 + b * Math.sin(q) * 0.955)).map((q) => q + off * PX);
      // (Two standing, one on its side, its neck at its end.)
      for (const [dx, dy, a, b, nx, ny, rgb] of [[0.31, 0.33, 0.22, 0.2, 0.02, 0.03, 0xbf9a5e], [0.71, 0.37, 0.21, 0.19, -0.02, 0.03, 0xae8a52], [0.43, 0.71, 0.29, 0.18, 0.25, 0.08, 0xc9a66b]]) {
        inkedPoly(oval(x + dx, y + dy, a, b, 7), rgb);
        g.poly(oval(x + dx, y + dy, a * 0.62, b * 0.6, 5, -0.03), shadeHex(rgb, 1.12));
        g.poly(blob(x + dx + nx, y + dy + ny, 0.065, 4), 0x6a4526);
      }
    } else if (what === 6) {
      const [ground, border, motif] = RUG_RGB[v % RUG_RGB.length];
      const p = ([t, q]: [number, number]) => (along ? at(x + t, y + q) : at(x + q, y + t));
      // (Its fringes, its border, its weave.)
      for (const t of [0, L - 0.12]) for (let k = 0; k < 6; k++) g.poly(strip(t, t + 0.12, 0.16 + (k * (W - 0.32)) / 6, 0.16 + ((k + 0.6) * (W - 0.32)) / 6), 0xe8dcc0);
      inkedPoly(strip(0.12, L - 0.12, 0.12, W - 0.12), border);
      g.poly(strip(0.22, L - 0.22, 0.22, W - 0.22), ground);
      for (const { dye, pts } of rugPattern(L, W, v)) g.poly(pts.map(p).flat(), [ground, border, motif][dye]);
    } else if (what === 7) {
      // (The line, its washing hung over it.)
      const cloths = washing(L, v);
      const p = (t: number, q: number) => (along ? at(x + t, y + 0.5 + q) : at(x + 0.5 + q, y + t));
      /** A cloth from `q0` to `q1` across the line, its long edges bellied. */
      const cloth = (t: number, wide: number, q0: number, q1: number) => [p(t, q0), p(t + wide * 0.4, q0 * 0.88), p(t + wide, q0), p(t + wide, q1), p(t + wide * 0.6, q1 * 0.88), p(t, q1)].flat();
      for (const [t, wide, long] of cloths) shadow(cloth(t, wide, -long / 2, long / 2).map((q) => q + 0.24 * PX), 0.24);
      g.poly(strip(POST, L - POST, 0.475, 0.525), INK);
      for (const [t, wide, long, rgb] of cloths) {
        // (Folded over the line, straight from above: one side of it in the light, one out of it.)
        inkedPoly(cloth(t, wide, -long / 2, long / 2), rgb);
        g.poly(cloth(t, wide, 0, long / 2), shadeHex(rgb, 0.8));
      }
      for (const t of [POST, L - POST]) inkedPoly(strip(t - 0.08, t + 0.08, 0.42, 0.58), 0x7a5638);
    } else if (what === 8) {
      shadow(strip(0.08, L - 0.08, 0.12, W - 0.12, 0.34), 0.28);
      // (Its poles, out at its corners.)
      for (const t of [0.07, L - 0.07]) for (const q of [0.11, W - 0.11]) inkedPoly(strip(t - 0.06, t + 0.06, q - 0.06, q + 0.06), 0x5a3f2d);
      const n = 2 * L - 1;
      const step = (L - 0.16) / n;
      const p = (t: number, q: number) => (along ? at(x + t, y + q) : at(x + q, y + t));
      // (Its two long edges scalloped, a stripe to each scallop.)
      const edge = (q: number, m: number) => Array.from({ length: 2 * n + 1 }, (_, k) => p(0.08 + (k * step) / 2, k % 2 ? m : q));
      g.ink([...edge(0.14, 0.05), ...edge(W - 0.14, W - 0.05).reverse()].flat(), LINE * 0.6);
      for (let k = 0; k < n; k++) {
        const [t0, t1, m] = [0.08 + k * step, 0.08 + (k + 1) * step, 0.08 + (k + 0.5) * step];
        g.poly([p(t0, 0.14), p(m, 0.05), p(t1, 0.14), p(t1, W - 0.14), p(m, W - 0.05), p(t0, W - 0.14)].flat(), k % 2 ? 0xe9dcc0 : AWNING_RGB[v % AWNING_RGB.length]);
      }
    }
  }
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
    for (let k = 0; k < m; k += 2) g.poly(quad(t0 + (k * w) / m, t0 + ((k + 1) * w) / m, 0, deep), AWNING_RGB[Math.floor(roll(roof, 23) * AWNING_RGB.length)]);
    // (Its valance, hanging in its own shade.)
    g.poly(quad(t0, t0 + w, deep - 0.6 * FT, deep), 0x000000, 0.18);
  } else {
    // (Its rail, then its boards inside.)
    g.poly(quad(t0, t0 + w, 0, deep), 0x8d6a48);
    g.poly(quad(t0 + 0.45 * FT, t0 + w - 0.45 * FT, 0, deep - 0.45 * FT), 0xb58e63);
    for (let k = 1, m = Math.round(w / (2.4 * FT)); k < m; k++) g.poly(quad(t0 + (k * w) / m - 0.08 * FT, t0 + (k * w) / m + 0.08 * FT, 0, deep - 0.45 * FT), 0x8d6a48);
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
