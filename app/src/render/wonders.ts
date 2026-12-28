// A great-tree city's tree (0.68 cities, P7), drawn in code on the battlemap in the atlas props' cartoon look: strictly
// from above, few broad shapes, three close matte tones lit from the north-west, bold ink. Hundreds of feet across, so a
// vector drawing like the bridges, never an atlas sprite. Everything is in battlemap px (`FT` a foot).
//
//   drawTreeFoot(g, x, y, r, seed, roots)  the trunk and its roots, reaching about `r` px
//   drawTreeShade(g, x, y, r, seed)     its shade on the ground and the roofs
//   drawTreeCrown(g, x, y, r, seed)     its crown, for town zoom (it fades out toward street zoom)
import type { Graphics } from 'pixi.js';
import { blob, oval, rng, shade } from './atlas/common';
import { lit } from './atlas/plants';
import { smooth } from './atlas/water';
import { FT, INK } from './pen';

type P = [number, number];
type Rnd = () => number;
const TAU = Math.PI * 2;
/** Ink round the biggest shapes, and round their parts (px). */
const EDGE = 0.75 * FT;
const FINE = 0.4 * FT;
const SHADE = 0x2a2416;

const BARK = [0x54402c, 0x7a5f42, 0x9c7f5a, 0xbca07a];
const MOSS = [0x5e7a38, 0x7e9a48];
const LEAF = [0x2f4a22, 0x4d6e2d, 0x7a9a3c];

/** The band along `line` from `s0` to `s1` of its half width `w(t)` (-1 left to 1 right), as a polygon. */
function band(line: P[], w: (t: number) => number, s0 = -1, s1 = 1): number[] {
  const [a, b]: [number[], number[]] = [[], []];
  const n = line.length - 1;
  line.forEach(([x, y], i) => {
    const [p, q] = [line[Math.max(0, i - 1)], line[Math.min(n, i + 1)]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const [nx, ny] = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
    const h = w(i / n);
    a.push(x + nx * h * s0, y + ny * h * s0);
    b.unshift(x + nx * h * s1, y + ny * h * s1);
  });
  return [...a, ...b];
}

/** A tapering limb along `line` in three tones, its lit side the one facing north-west. */
function limb(g: Graphics, line: P[], w: (t: number) => number, tones: readonly number[], edge = EDGE) {
  const [p, q] = [line[0], line[line.length - 1]];
  const side = lit(Math.atan2(q[0] - p[0], -(q[1] - p[1]))) > 0 ? 1 : -1;
  g.poly(band(line, w)).fill(tones[1]).stroke({ width: edge, color: INK, join: 'round' });
  g.poly(band(line, w, side * -0.95, side * -0.45)).fill({ color: tones[0], alpha: 0.75 });
  g.poly(band(line, w, side * 0.2, side * 0.7)).fill({ color: tones[2], alpha: 0.9 });
}

/** A root: its line from the trunk out and its half width along it, in ft from the tree's middle (`GreatTree.roots`). */
export type TreeRoot = { line: P[]; half: number[] };

export function drawTreeFoot(g: Graphics, x: number, y: number, r: number, seed: number, own: TreeRoot[]) {
  const roots = own.map(({ line, half }) => ({
    line: line.map(([a, b]): P => [x + a * FT, y + b * FT]),
    w: (t: number) => half[Math.max(0, Math.min(half.length - 1, Math.round(t * (half.length - 1))))] * FT,
  }));
  const rnd = rng(seed ^ 0x51ed);
  // Their shadows on the ground, then the thin forks under the great ones.
  for (const { line, w } of roots) g.poly(band(line.map(([a, b]): P => [a + 2 * FT, b + 2.4 * FT]), w)).fill({ color: SHADE, alpha: 0.28 });
  for (const { line, w } of [...roots].sort((a, b) => a.w(0) - b.w(0))) limb(g, line, w, BARK);
  // Bark lines along the great ones, and moss on their backs.
  for (const { line, w } of roots) {
    if (w(0) < r * 0.045) continue;
    for (const s of [-0.25, 0.05]) {
      const from = Math.floor(line.length * (0.05 + 0.1 * rnd()));
      const to = Math.floor(line.length * (0.45 + 0.2 * rnd()));
      const pts = band(line.slice(from, to), (t) => w((from + t * (to - from)) / line.length), s, s);
      g.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length / 2; i += 2) g.lineTo(pts[i], pts[i + 1]);
      g.stroke({ width: FINE, color: BARK[0], cap: 'round', join: 'round', alpha: 0.8 });
    }
    for (let i = 0; i < 2; i++) {
      const k = Math.floor(line.length * (0.25 + 0.45 * rnd()));
      const s = w(k / line.length);
      smooth(g, blob(line[k][0] - s * 0.2, line[k][1] - s * 0.2, s * 0.7, 9, 0.5, rnd));
      g.fill({ color: MOSS[i % 2], alpha: 0.9 });
    }
  }
  // The trunk: buttresses running out into the great roots, stepping up lighter and rounder, dark clefts between them,
  // and the leaves of its lowest boughs over the middle (what stays of the crown when it has faded).
  const T = r * 0.2;
  const great = roots.filter((q) => q.w(0) >= r * 0.045).map((q) => Math.atan2(q.line[3][1] - y, q.line[3][0] - x));
  const n = 72;
  const ph = rnd() * TAU;
  const ring = (k: number, flare: number) => {
    const pts: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const toward = Math.max(...great.map((b) => Math.cos(a - b)));
      const d = T * k * (0.84 + flare * Math.max(0, (toward - 0.8) / 0.2) + 0.035 * Math.sin(a * 11 + ph) + 0.025 * Math.sin(a * 17 + ph * 2));
      pts.push(x + Math.cos(a) * d - (1 - k) * T * 0.14, y + Math.sin(a) * d - (1 - k) * T * 0.14);
    }
    return pts;
  };
  smooth(g, ring(1, 0.3).map((p, i) => p + (i % 2 ? 3 : 2.4) * FT));
  g.fill({ color: SHADE, alpha: 0.3 });
  smooth(g, ring(1, 0.3));
  g.fill(BARK[1]).stroke({ width: EDGE, color: INK, join: 'round' });
  // (The ink where the roots leave it, painted out, so they grow from it.)
  for (const { line, w } of roots) if (w(0) >= r * 0.045) g.poly(band([[x, y], ...line.slice(0, 7)], (t) => w(0) * (0.94 - 0.1 * t))).fill(BARK[1]);
  smooth(g, ring(0.8, 0.2));
  g.fill(shade(BARK[1], 1.12));
  smooth(g, ring(0.6, 0.12));
  g.fill(BARK[2]);
  for (const a of great) {
    for (const [da, d0, d1, wide] of [[-0.16, 0.5, 1.5, 1], [0.12, 0.45, 1.7, 1], [0.39, 0.5, 0.84, 2.6]]) {
      const [c, sn] = [Math.cos(a + da), Math.sin(a + da)];
      const b = a + da * (wide > 1 ? 1 : 0.45);
      g.moveTo(x + c * T * d0, y + sn * T * d0).lineTo(x + Math.cos(b) * T * d1, y + Math.sin(b) * T * d1).stroke({ width: FINE * wide, color: BARK[0], cap: 'round', alpha: 0.9 });
    }
  }
  clumps(g, Array.from({ length: 9 }, (_, i): [number, number, number, number] => {
    const [a, d] = [ph + (i / 8) * TAU, i === 8 ? 0 : T * (0.3 + 0.1 * rnd())];
    return [x + Math.cos(a) * d, y + Math.sin(a) * d, T * (0.2 + 0.05 * rnd()), i === 8 ? 1 : 0];
  }), x, y, rnd);
}

/** Leafy masses [x, y, size, tier], low tiers first: round lobes in one ink edge a tier, lit from the north-west, small
 * leaf clusters picked out on their lit side. */
function clumps(g: Graphics, masses: [number, number, number, number][], x: number, y: number, rnd: Rnd) {
  const top = Math.max(...masses.map((m) => m[3]));
  for (let up = 0; up <= top; up++) {
    const here = masses.filter((m) => m[3] === up);
    const lobes = here.map(([mx, my, s]) => {
      const list: [number, number, number][] = [[mx, my, s * 0.7]];
      const p = rnd() * TAU;
      const n = 7 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const a = p + ((i + (rnd() - 0.5) * 0.4) / n) * TAU;
        list.push([mx + Math.cos(a) * s * 0.72, my + Math.sin(a) * s * 0.72, s * (0.22 + 0.13 * rnd())]);
      }
      return list;
    });
    const all = lobes.flat();
    const k = 0.94 + up * 0.055;
    for (const [a, b, s] of all) g.circle(a + 2.6 * FT, b + 3.4 * FT, s).fill({ color: 0x16240f, alpha: 0.16 });
    for (const [a, b, s] of all) g.circle(a, b, s + EDGE).fill(INK);
    for (const [a, b, s] of all) g.circle(a, b, s).fill(shade(LEAF[0], k));
    lobes.forEach((list, i) => {
      const [mx, my, s] = here[i];
      const tone = shade(LEAF[1], k * (0.95 + 0.1 * rnd()) * (1 + 0.08 * lit(Math.atan2(my - y, mx - x))));
      for (const [a, b, q] of list) g.circle(a - q * 0.14, b - q * 0.14, q * 0.86).fill(tone);
      // Clusters of leaves: small, close, more of them toward the light.
      for (let j = 0; j < 16; j++) {
        const [a, d] = [Math.PI * 1.25 + (rnd() - 0.5) * 3.4, s * (0.1 + 0.68 * rnd())];
        const q = s * (0.05 + 0.06 * rnd());
        const [px, py] = [mx + Math.cos(a) * d, my + Math.sin(a) * d];
        const c = { color: shade(LEAF[2], k), alpha: 0.75 };
        g.circle(px, py, q).fill(c);
        g.circle(px + q * 1.1, py + q * 0.3, q * 0.75).fill(c);
        g.circle(px + q * 0.2, py + q * 1.05, q * 0.7).fill(c);
      }
      for (let j = 0; j < 5; j++) {
        const [a, d] = [Math.PI * 0.25 + (rnd() - 0.5) * 2, s * (0.3 + 0.35 * rnd())];
        g.circle(mx + Math.cos(a) * d, my + Math.sin(a) * d, s * (0.05 + 0.05 * rnd())).fill({ color: shade(LEAF[0], k), alpha: 0.7 });
      }
    });
  }
}

/** The great tree's shade on the ground and roofs under it: a wide pool with light falling through. */
export function drawTreeShade(g: Graphics, x: number, y: number, r: number, seed: number) {
  const rnd = rng(seed ^ 0x9d);
  smooth(g, blob(x + 6 * FT, y + 8 * FT, r, 22, 0.14, rnd));
  g.fill({ color: 0x24351c, alpha: 0.22 });
  for (let i = 0; i < 70; i++) {
    const [a, d] = [rnd() * TAU, r * 0.92 * Math.sqrt(rnd())];
    g.poly(oval(x + Math.cos(a) * d, y + Math.sin(a) * d, (3 + 5 * rnd()) * FT, (2 + 3 * rnd()) * FT, rnd() * TAU, 10)).fill({ color: 0xfff2c0, alpha: 0.13 });
  }
}

export function drawTreeCrown(g: Graphics, x: number, y: number, r: number, seed: number) {
  const rnd = rng(seed ^ 0x77a1);
  const ph = rnd() * TAU;
  // Boughs: many masses in rings, low ones first, so the crown rises to its middle.
  const masses: [number, number, number, number][] = [];
  for (const [n, d, s, up] of [[24, 0.86, 0.125, 0], [19, 0.68, 0.13, 1], [14, 0.5, 0.135, 2], [9, 0.32, 0.14, 3], [5, 0.15, 0.13, 4], [1, 0, 0.12, 5]]) {
    for (let i = 0; i < n; i++) {
      const a = ph + up * 0.7 + ((i + (rnd() - 0.5) * 0.6) / n) * TAU;
      const dd = r * d * (0.92 + 0.16 * rnd());
      masses.push([x + Math.cos(a) * dd, y + Math.sin(a) * dd, r * s * (0.8 + 0.4 * rnd()), up]);
    }
  }
  clumps(g, masses, x, y, rnd);
}
