// Biome dressing, art batch 2b (2026-12-11): the rare finds of the hot and cold deserts, tundra, alpine, swamp,
// blight, volcanic and ice biomes (kinds 176-186, `battlemap::finds`); the oasis still proposed, a gallery id in
// `PROPOSED_FINDS_2B` (`?gallery=1&items=finds2b`).
import { Graphics } from 'pixi.js';
import { INK, blob, oval, shade } from './common';
import { FT, LINE, OUT } from '../pen';
import { leaf, lit, tuft } from './plants';
import { STONE, stone } from './stones';
import { around, smooth, water } from './water';

type Rnd = () => number;
const TAU = Math.PI * 2;
/** Ground shadows: a dark earth tone, never black. */
const SHADE = 0x2a2416;
/** Bleached bone: dark, mid, light. */
const BONE = [0xb4a888, 0xdcd3ba, 0xf4efe0];
/** Thin ink inside a drawing (the style rule's floor). */
const THIN = 0.018 * 64;

/** Batch 2b's drawings still awaiting placement, as gallery-only kinds: `like` is the catalog kind whose info the
 * gallery copies (the boulder; height 0 casts no drop shadow), `biome` its row. (The placed finds are kinds
 * 176-186.) */
export const PROPOSED_FINDS_2B: readonly { id: number; name: string; like: number; radius: number; height: number; biome: string }[] = [
  { id: 925, name: 'oasis', like: 12, radius: 2.5, height: 0, biome: 'hot desert' },
];

/** A soft shadow on the ground under `pts`: the shape six times, shrinking about its middle, each faint. */
function soft(g: Graphics, pts: number[], alpha = 0.2, color = SHADE) {
  let [cx, cy] = [0, 0];
  for (let i = 0; i < pts.length; i += 2) [cx, cy] = [cx + pts[i], cy + pts[i + 1]];
  [cx, cy] = [cx / (pts.length / 2), cy / (pts.length / 2)];
  for (let i = 0; i < 6; i++) {
    const k = 1 - i * 0.05;
    g.poly(pts.map((p, j) => (j % 2 ? cy + (p - cy) * k : cx + (p - cx) * k))).fill({ color, alpha: alpha / 3 });
  }
}

/** Points and point lists turned by `rot` about the middle. */
function turner(rot: number) {
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  const at = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
  const P = (pts: number[]) => pts.map((_, i) => (i % 2 ? at(pts[i - 1], pts[i])[1] : at(pts[i], pts[i + 1])[0]));
  return { at, P };
}

/** A curve from (x0, y0) by (cx, cy) to (x1, y1) stroked thrice: ink, `tone`, and a thin lit line along its NW
 * side. */
function limb(g: Graphics, pts: number[], w: number, tones: readonly number[], ink = LINE) {
  const [x0, y0, cx, cy, x1, y1] = pts;
  g.moveTo(x0, y0).quadraticCurveTo(cx, cy, x1, y1).stroke({ width: w + ink * 2, color: INK, cap: 'round' });
  g.moveTo(x0, y0).quadraticCurveTo(cx, cy, x1, y1).stroke({ width: w, color: tones[1], cap: 'round' });
  const o = w * 0.2;
  g.moveTo(x0 - o, y0 - o).quadraticCurveTo(cx - o, cy - o, x1 - o, y1 - o).stroke({ width: Math.max(1.2, w * 0.32), color: tones[2], cap: 'round' });
}

// --- Hot desert -------------------------------------------------------------------------------------------

const GRASS = [0x4e7a32, 0x6a9640, 0x8cb456];
const REED = [0x5e7e3a, 0x7a9a48, 0x9cb85e];

/** Oasis, about 24 ft: a clear spring pool 15 ft across in a ring of damp grass, reeds standing in its edge and
 * a few cattails; look 1 long, look 2 with rocks at the spring, look 3 with the spring bubbling up. */
export function oasis(g: Graphics, r: number, rnd: Rnd, v: number) {
  const [p1, p2] = [rnd() * TAU, rnd() * TAU];
  const el = v === 1 ? 0.16 : 0.06;
  const R0 = r * (v === 3 ? 0.52 : 0.58);
  const R = (a: number) => R0 * (1 + el * Math.cos(2 * (a - p1)) + 0.07 * Math.sin(3 * a + p2));
  const Rg = (a: number) => Math.min(r * 0.95, (R(a) + r * 0.26) * (1 + 0.05 * Math.sin(7 * a + p2) + 0.04 * Math.sin(11 * a + p1)));
  // Damp sand darkening toward the grass, then the grass ring, lusher at the water.
  soft(g, around(48, (a) => Math.min(r, Rg(a) * 1.06)), 0.24, 0x6a5a30);
  smooth(g, around(48, Rg));
  g.fill(GRASS[1]).stroke({ width: LINE, color: 0x34461e, join: 'round' });
  smooth(g, around(48, (a) => Rg(a) * 0.9));
  g.fill({ color: GRASS[0], alpha: 0.55 });
  // The grass lit toward the NW: a lighter band on that side.
  for (let i = 0; i < 18; i++) {
    const a = p1 + (i / 18) * TAU;
    const k = lit(a);
    if (k < 0.1) continue;
    const d = (Rg(a) + R(a)) / 2;
    g.poly(oval(Math.cos(a) * d, Math.sin(a) * d, r * 0.1, r * 0.05, a + Math.PI / 2, 10)).fill({ color: GRASS[2], alpha: 0.35 * k });
  }
  // Wet sand at the waterline, then the water.
  smooth(g, around(48, (a) => R(a) * 1.07));
  g.fill(0x8e7a4e);
  water(g, R, rnd);
  g.poly(around(64, R)).stroke({ width: 2, color: 0x24465a, join: 'round' });
  if (v === 3) {
    // The spring: rings welling up off the middle.
    const [sx, sy] = [Math.cos(p2) * R0 * 0.3, Math.sin(p2) * R0 * 0.3];
    for (const k of [0.07, 0.13, 0.2]) g.poly(oval(sx, sy, r * k, r * k * 0.9, 0, 18)).stroke({ width: 1.4, color: 0xa8d8d0, alpha: 0.8 - k * 2 });
    g.circle(sx, sy, r * 0.03).fill({ color: 0xd8f0ec, alpha: 0.8 });
  }
  if (v === 2) {
    for (let i = 0; i < 4; i++) {
      const a = p2 + i * 0.42;
      stone(g, Math.cos(a) * R(a) * 1.02, Math.sin(a) * R(a) * 1.02, r * (0.06 + 0.04 * rnd()), STONE[2], rnd);
    }
  }
  // Reeds standing in the edge, in clumps, with cattail heads; grass tufts in the ring.
  const clumps = 4 + (v % 2);
  for (let i = 0; i < clumps; i++) {
    const a = p1 + ((i + 0.3 * rnd()) / clumps) * TAU + 0.6;
    if (v === 2 && adiff(a, p2 + 0.6) < 0.7) continue;
    const d = R(a) * 0.97;
    const [x, y] = [Math.cos(a) * d, Math.sin(a) * d];
    tuft(g, x, y, 9, r * 0.17, r * 0.022, REED, rnd);
    for (let j = 0; j < 2; j++) {
      const b = a + (rnd() - 0.5) * 1.6;
      const L = r * (0.1 + 0.05 * rnd());
      const [tx, ty] = [x + Math.cos(b) * L, y + Math.sin(b) * L];
      g.moveTo(x, y).lineTo(tx, ty).stroke({ width: 1.3, color: 0x4a5a2a });
      g.poly(oval(tx, ty, r * 0.03, r * 0.012, b, 10)).fill(0x6a4428).stroke({ width: 1, color: INK });
    }
  }
  for (let i = 0; i < 9; i++) {
    const a = rnd() * TAU;
    const d = R(a) + (Rg(a) - R(a)) * (0.4 + 0.4 * rnd());
    tuft(g, Math.cos(a) * d, Math.sin(a) * d, 6, r * 0.08, r * 0.016, GRASS, rnd);
  }
}

/** How far apart two angles are (0 to pi). */
const adiff = (a: number, b: number) => Math.abs(((((a - b) % TAU) + TAU * 1.5) % TAU) - Math.PI);

const SAND = [0xb89a62, 0xd4b67c, 0xe8d29a];

/** A sand drift piled against something: a lobed mound, lit on its NW. */
function drift(g: Graphics, x: number, y: number, rx: number, ry: number, rot: number, rnd: Rnd) {
  const pts = oval(x, y, rx, ry, rot, 14).map((p) => p + (rnd() - 0.5) * Math.min(rx, ry) * 0.25);
  smooth(g, pts);
  g.fill(SAND[1]).stroke({ width: THIN, color: 0x9a7e50, alpha: 0.35, join: 'round' });
  smooth(g, oval(x - rx * 0.18, y - ry * 0.2, rx * 0.62, ry * 0.55, rot, 12));
  g.fill({ color: SAND[2], alpha: 0.8 });
}

/** Giant ribcage, about 26 ft: a spine half sunk in the sand, the huge ribs arching out of it both sides and
 * curving back, their shadows to the SE, sand drifted against them; look 1 with ribs snapped short, look 2
 * the skull's dome still showing at the front, look 3 older and darker. */
export function giantRibcage(g: Graphics, r: number, rnd: Rnd, v: number) {
  const b = v === 3 ? [0xa09070, 0xc4b690, 0xe0d4b2] : BONE;
  const { at, P } = turner(rnd() * TAU);
  const bend = (rnd() - 0.5) * r * 0.14;
  const spine = (x: number) => bend * Math.sin(((x / r + 0.9) / 1.6) * Math.PI);
  soft(g, P(oval(0, 0, r * 0.85, r * 0.62, 0, 20)), 0.1, 0x6a5430);
  // Sand mounded along the spine.
  for (let x = -r * 0.85; x < r * 0.7; x += r * 0.18) drift(g, ...at(x, spine(x) + r * 0.04), r * 0.16, r * 0.11, 0, rnd);
  const ribs = 5;
  const list: { pts: number[]; w: number }[] = [];
  for (let i = 0; i < ribs; i++) {
    const x = -r * 0.42 + (r * 0.92 * i) / (ribs - 1);
    const len = r * (0.46 + 0.22 * Math.sin((Math.PI * (i + 0.8)) / (ribs + 0.6)));
    for (const k of [-1, 1]) {
      let L = len;
      if (v === 1 && rnd() < 0.4) L *= 0.45 + 0.2 * rnd();
      const pts = P([x, spine(x), x - L * 0.08, spine(x) + k * L * 0.8, x - L * 0.42, spine(x) + k * L * 1.02]);
      list.push({ pts, w: r * 0.07 * (0.9 + 0.2 * rnd()) });
    }
  }
  // The arches' shadows, cast to the SE.
  for (const { pts, w } of list) {
    const o = r * 0.07;
    g.moveTo(pts[0] + o * 0.3, pts[1] + o * 0.3).quadraticCurveTo(pts[2] + o, pts[3] + o, pts[4] + o * 0.2, pts[5] + o * 0.2);
    g.stroke({ width: w * 1.3, color: SHADE, alpha: 0.28, cap: 'round' });
  }
  for (const { pts, w } of list) limb(g, pts, w, b, LINE * 1.3);
  // Sand drifted against the ribs' feet, burying their tips.
  for (const { pts, w } of list) {
    const [x, y] = [pts[4], pts[5]];
    drift(g, x - w * 0.4, y - w * 0.4, w * (1.6 + rnd()), w * (1.1 + 0.5 * rnd()), rnd() * TAU, rnd);
  }
  // A dune drifted over one flank, burying the ribs' middles there.
  const side = rnd() < 0.5 ? -1 : 1;
  for (let i = 0; i < 3; i++) {
    const x = -r * 0.35 + i * r * 0.3 + (rnd() - 0.5) * r * 0.1;
    drift(g, ...at(x, spine(x) + side * r * (0.38 + 0.08 * rnd())), r * (0.17 + 0.05 * rnd()), r * 0.1, 0.3 * side, rnd);
  }
  // The spine: vertebrae showing through the sand, some buried.
  for (let x = -r * 0.8; x < r * 0.62; x += r * 0.1) {
    if (rnd() < 0.22) continue;
    const sz = r * (x < -r * 0.5 ? 0.045 : 0.07);
    const [vx, vy] = at(x, spine(x));
    g.poly(P(oval(x, spine(x), sz * 0.7, sz, 0, 10))).fill(b[1]).stroke({ width: LINE, color: INK, join: 'round' });
    g.circle(vx - sz * 0.15, vy - sz * 0.15, sz * 0.35).fill(b[2]);
  }
  if (v === 2) {
    // The skull's dome, mostly sunk, an eye socket showing.
    const [sx, sy] = at(r * 0.78, spine(r * 0.62));
    drift(g, sx + r * 0.04, sy + r * 0.04, r * 0.2, r * 0.17, 0, rnd);
    g.poly(blob(sx, sy, r * 0.13, 12, 0.12, rnd)).fill(b[0]).stroke({ width: LINE * 1.3, color: INK, join: 'round' });
    g.circle(sx - r * 0.02, sy - r * 0.02, r * 0.09).fill(b[1]);
    g.circle(sx - r * 0.04, sy - r * 0.04, r * 0.045).fill(b[2]);
    g.poly(P(oval(r * 0.84, spine(r * 0.62) + r * 0.08, r * 0.035, r * 0.025, 0, 10))).fill(0x3a3226).stroke({ width: THIN, color: INK });
  }
}

const ROCK = [
  [0x8a4a2c, 0xae6a42, 0xc88a5c, 0xe0b080],
  [0x7e5034, 0xa47250, 0xc49470, 0xdcb894],
  [0x96583a, 0xba7a52, 0xd29c70, 0xe8c296],
  [0x7a4630, 0x9c6446, 0xbc8460, 0xd8a882],
];

/** Sandstone hoodoo, 6-12 ft: a rock pillar seen from straight above, its flared foot in banded rings of
 * red-brown stone stepping in to a pale hard cap, sand round the foot; look 1 two pillars, look 2 a capless
 * spire of more bands, look 3 with its fallen cap beside it. */
export function hoodoo(g: Graphics, r: number, rnd: Rnd, v: number) {
  const e = ROCK[v];
  const cap = [0x8e8270, 0xb8ab92, 0xd8ccb2, 0xece2ca];
  const pillar = (x: number, y: number, s: number, bands: number, capped: boolean) => {
    // The shadow, long to the SE (a tall thing), then the foot: an angular rock outline, and its strata as
    // rings each smaller and stepped further NW (the pillar rising), cream and rust in turn, lit on the NW.
    const base = blob(x, y, s, 10, 0.32, rnd);
    const step = s * 0.07;
    soft(g, base.map((p) => p + s * 0.22), 0.4);
    g.poly(base).fill(e[0]).stroke({ width: OUT, color: INK, join: 'round' });
    const tones = [e[2], e[1], e[3], e[1], e[2], e[0]];
    for (let i = 1; i <= bands; i++) {
      const k = 1 - (i / (bands + 1)) * (capped ? 0.55 : 0.78);
      const o = -step * i;
      const ring = base.map((p, j) => (j % 2 ? y : x) + (p - (j % 2 ? y : x)) * k + o + (rnd() - 0.5) * s * 0.05);
      g.poly(ring).fill(tones[(i - 1 + v) % tones.length]).stroke({ width: THIN, color: e[0], join: 'round' });
      // The ring's SE face in shade: the part of the band below the next step.
      const inner = ring.map((p, j) => (j % 2 ? y + o : x + o) + (p - (j % 2 ? y + o : x + o)) * 0.9 - step * 0.6);
      g.poly(inner).fill({ color: shade(tones[(i - 1 + v) % tones.length], 1.08), alpha: 0.9 });
    }
    if (capped) {
      // The hard caprock, overhanging: pale, wider than the ring under it, its edge chipped.
      const o = -step * (bands + 1.5);
      const top = blob(x + o, y + o, s * 0.5, 9, 0.3, rnd);
      g.poly(top.map((p) => p + s * 0.12)).fill({ color: SHADE, alpha: 0.4 });
      g.poly(top).fill(cap[0]).stroke({ width: LINE * 1.2, color: INK, join: 'round' });
      g.poly(top.map((p, j) => (j % 2 ? y + o : x + o) + (p - (j % 2 ? y + o : x + o)) * 0.8 - s * 0.05)).fill(cap[1]);
      g.poly(blob(x + o - s * 0.14, y + o - s * 0.14, s * 0.16, 6, 0.3, rnd)).fill({ color: cap[2], alpha: 0.9 });
      g.moveTo(x + o - s * 0.1, y + o + s * 0.05).lineTo(x + o + s * 0.08, y + o + s * 0.02).lineTo(x + o + s * 0.2, y + o + s * 0.14);
      g.stroke({ width: THIN, color: cap[0], cap: 'round', join: 'round' });
    } else {
      const o = -step * (bands + 1);
      g.poly(blob(x + o, y + o, s * 0.14, 6, 0.3, rnd)).fill(e[3]).stroke({ width: LINE, color: INK, join: 'round' });
    }
  };
  // Sand drifted round the foot.
  for (let i = 0; i < 5; i++) {
    const a = rnd() * TAU;
    drift(g, Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, r * 0.22, r * 0.12, a + Math.PI / 2, rnd);
  }
  if (v === 1) {
    pillar(-r * 0.32, -r * 0.22, r * 0.5, 3, true);
    pillar(r * 0.36, r * 0.3, r * 0.4, 2, true);
  } else if (v === 2) {
    pillar(0, 0, r * 0.75, 5, false);
  } else {
    pillar(-r * 0.08, -r * 0.06, r * 0.72, 3, true);
  }
  if (v === 3) {
    // The fallen cap, split, off to one side.
    const a = rnd() * TAU;
    const [x, y] = [Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62];
    stone(g, x, y, r * 0.2, cap, rnd, 9);
    stone(g, x + r * 0.18, y + r * 0.08, r * 0.1, cap, rnd);
  }
}

/** A tapering curved band from (x0, y0) by (cx, cy) to (x1, y1), half as wide as `h0` at its root and `h1` at
 * its end, as points. */
function taper(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, h0: number, h1: number, n = 8): number[] {
  const left: number[] = [];
  const right: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const x = u * u * x0 + 2 * u * t * cx + t * t * x1;
    const y = u * u * y0 + 2 * u * t * cy + t * t * y1;
    let [dx, dy] = [2 * u * (cx - x0) + 2 * t * (x1 - cx), 2 * u * (cy - y0) + 2 * t * (y1 - cy)];
    const l = Math.hypot(dx, dy) || 1;
    [dx, dy] = [dx / l, dy / l];
    const h = h0 + (h1 - h0) * t;
    left.push(x - dy * h, y + dx * h);
    right.unshift(x + dy * h, y - dx * h);
  }
  return left.concat(right);
}

/** `pts` scaled by `k` about (x, y) and moved by (dx, dy). */
const inset = (pts: number[], x: number, y: number, k: number, dx: number, dy: number) => pts.map((p, j) => (j % 2 ? y + (p - y) * k + dy : x + (p - x) * k + dx));

/** Dead twigs: bare grey wood, dark, mid, light. */
const DEADWOOD = [0x6a665e, 0x9c988e, 0xc8c4b8];

/** Desert shrub, 7-9 ft: a sprawling find-sized desert plant on a drift of sand piled against its SE, a few
 * dead grey twigs poking out of it. Looks 0 and 2 a creosote bush, a clump of lumpy grey-green lobes, look 2 in
 * yellow flower; look 1 a cluster of ribbed barrel cacti, one in pink flower; look 3 a sprawl of prickly-pear
 * pads with their purple fruit. */
export function desertShrub(g: Graphics, r: number, rnd: Rnd, v: number) {
  const R = r * 0.84;
  const a0 = rnd() * TAU;
  drift(g, R * 0.3, R * 0.34, R * 0.6, R * 0.36, Math.PI / 4 + (rnd() - 0.5) * 0.5, rnd);
  soft(g, blob(R * 0.12, R * 0.14, R * 0.74, 12, 0.25, rnd), 0.35);
  // Dead twigs, bare and grey, reaching out past the green.
  for (let i = 0; i < 3 + (v % 2); i++) {
    const a = a0 + (i / (3 + (v % 2))) * TAU + (rnd() - 0.5) * 0.8;
    const L = R * (0.86 + 0.12 * rnd());
    const [x, y] = [Math.cos(a) * L, Math.sin(a) * L];
    const [mx, my] = [Math.cos(a + 0.22) * L * 0.62, Math.sin(a + 0.22) * L * 0.62];
    limb(g, [Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3, mx, my, x, y], 2.2, DEADWOOD, 1.3);
    const b = a + (rnd() < 0.5 ? -1 : 1) * 0.7;
    limb(g, [mx, my, mx + Math.cos(b) * R * 0.1, my + Math.sin(b) * R * 0.1, mx + Math.cos(b) * R * 0.2, my + Math.sin(b) * R * 0.2], 1.6, DEADWOOD, 1.2);
  }
  if (v === 0 || v === 2) {
    // Creosote: lumpy lobes, one inked outline round them all, each lobe dark with its mid tone set NW.
    const e = v === 0 ? [0x56644a, 0x8a9872, 0xb8c49c] : [0x5c6248, 0x929876, 0xbec2a0];
    const lobes: number[][] = [];
    const k = 6 + (v === 2 ? 1 : 0);
    for (let i = 0; i < k; i++) {
      const a = a0 + 0.4 + ((i + (rnd() - 0.5) * 0.5) / k) * TAU;
      const d = R * (0.36 + 0.12 * rnd());
      lobes.push([Math.cos(a) * d, Math.sin(a) * d, R * (0.24 + 0.08 * rnd())]);
    }
    lobes.sort((p, q) => q[0] + q[1] - (p[0] + p[1]));
    lobes.push([-R * 0.04, -R * 0.04, R * 0.36]);
    const polys = lobes.map(([x, y, s]) => blob(x, y, s, 10, 0.22, rnd));
    for (const p of polys) g.poly(p).stroke({ width: OUT * 2, color: INK, join: 'round' });
    lobes.forEach(([x, y, s], i) => {
      g.poly(polys[i]).fill(e[0]);
      g.poly(inset(polys[i], x, y, 0.84, -s * 0.12, -s * 0.12)).fill(e[1]);
      g.poly(blob(x - s * 0.32, y - s * 0.32, s * 0.38, 7, 0.35, rnd)).fill(e[2]);
      for (let j = 0; j < 3; j++) g.circle(x + (rnd() - 0.6) * s * 1.1, y + (rnd() - 0.6) * s * 1.1, Math.max(1.4, s * 0.09)).fill(e[2]);
    });
    if (v === 2) for (let i = 0; i < 7; i++) {
      const [x, y, s] = lobes[i % lobes.length];
      g.circle(x + (rnd() - 0.5) * s, y + (rnd() - 0.5) * s, Math.max(1.8, R * 0.045)).fill(0xd8b440).stroke({ width: 1, color: INK });
    }
    return;
  }
  const e = [0x4a6448, 0x7a946c, 0xa8c094];
  if (v === 1) {
    // Barrel cacti: round heads, ribs running from the crown, spines along them.
    const heads: number[][] = [[R * 0.06, R * 0.02, R * 0.38]];
    for (let i = 0; i < 5; i++) {
      const a = a0 + (i / 5) * TAU + (rnd() - 0.5) * 0.5;
      const s = R * (0.17 + 0.1 * rnd());
      const d = R * 0.38 + s * 0.85;
      heads.push([Math.cos(a) * d, Math.sin(a) * d, s]);
    }
    heads.sort((p, q) => p[2] - q[2]);
    for (const [x, y, s] of heads) g.circle(x, y, s).stroke({ width: OUT * 2, color: INK });
    heads.forEach(([x, y, s], i) => {
      g.circle(x, y, s).fill(e[0]);
      g.circle(x - s * 0.1, y - s * 0.1, s * 0.86).fill(e[1]);
      g.poly(blob(x - s * 0.34, y - s * 0.34, s * 0.36, 8, 0.2, rnd)).fill(e[2]);
      const ribs = 10;
      for (let j = 0; j < ribs; j++) {
        const b = (j / ribs) * TAU;
        g.moveTo(x + Math.cos(b) * s * 0.18, y + Math.sin(b) * s * 0.18).lineTo(x + Math.cos(b) * s * 0.92, y + Math.sin(b) * s * 0.92);
      }
      g.stroke({ width: THIN, color: shade(e[0], 0.75) });
      for (let j = 0; j < ribs; j++) {
        const b = (j / ribs) * TAU + 0.05;
        g.circle(x + Math.cos(b) * s * 0.62, y + Math.sin(b) * s * 0.62, Math.max(1, s * 0.05)).fill(0xeee6c8);
      }
      if (i === heads.length - 1 || i === 1) {
        // Flowers round the crown: one small pink accent.
        for (let j = 0; j < 5; j++) {
          const b = (j / 5) * TAU;
          g.circle(x + Math.cos(b) * s * 0.2, y + Math.sin(b) * s * 0.2, Math.max(1.8, s * 0.13)).fill(0xc85a7a).stroke({ width: 1, color: INK });
        }
        g.circle(x, y, Math.max(1.4, s * 0.09)).fill(0xe8c050);
      } else g.circle(x, y, Math.max(1.4, s * 0.1)).fill(0xd8cc9c).stroke({ width: 1, color: INK });
    });
    return;
  }
  // Prickly pear: flat oval pads lying in a sprawl, spine-dotted, purple fruit on their rims.
  const pads: number[][] = [];
  for (let i = 0; i < 7; i++) {
    const a = a0 + (i / 7) * TAU * 1.1 + (rnd() - 0.5) * 0.4;
    const d = i === 0 ? 0 : R * (0.3 + 0.24 * rnd());
    pads.push([Math.cos(a) * d, Math.sin(a) * d, R * (0.24 + 0.05 * rnd()), a + (rnd() - 0.5) * 0.8]);
  }
  pads.sort((p, q) => q[0] + q[1] - (p[0] + p[1]));
  const polys = pads.map(([x, y, s, a]) => oval(x, y, s, s * 0.66, a, 16));
  for (const p of polys) g.poly(p).stroke({ width: OUT * 2, color: INK, join: 'round' });
  pads.forEach(([x, y, s, a], i) => {
    g.poly(polys[i]).fill(e[0]).stroke({ width: THIN, color: INK, join: 'round' });
    g.poly(inset(polys[i], x, y, 0.86, -s * 0.08, -s * 0.08)).fill(e[1]);
    g.poly(oval(x - s * 0.25, y - s * 0.22, s * 0.42, s * 0.24, a, 10)).fill(e[2]);
    for (let j = 0; j < 6; j++) {
      const [u, w] = [(rnd() - 0.5) * 1.3 * s, (rnd() - 0.5) * 0.8 * s];
      g.circle(x + u * Math.cos(a) - w * Math.sin(a), y + u * Math.sin(a) + w * Math.cos(a), 1.3).fill(0xf0ead0);
    }
    if (i % 2 === 0) {
      const b = a + (rnd() - 0.5) * 0.6 + (i % 4 ? 0 : Math.PI);
      g.ellipse(x + Math.cos(b) * s * 0.95, y + Math.sin(b) * s * 0.95, s * 0.17, s * 0.14).fill(0x8a3a62).stroke({ width: LINE, color: INK });
    }
  });
}

// --- Cold desert and tundra -------------------------------------------------------------------------------

const ANTLER = [
  [0x9c8e70, 0xdcd2b8, 0xf6f0e0],
  [0x948668, 0xd6cab0, 0xf2eada],
  [0xa09072, 0xe0d6bc, 0xf8f2e4],
  [0x98886a, 0xd8ceb2, 0xf4ecdc],
];

/** Antler pile, about 7 ft: shed antlers heaped crosswise, bleached pale, each a curved beam with its tines, every
 * part inked; one broad moose paddle among them (two on looks 1 and 3). */
export function antlerPile(g: Graphics, r: number, rnd: Rnd, v: number) {
  const e = ANTLER[v];
  const R = r * 0.86;
  soft(g, blob(R * 0.1, R * 0.12, R * 0.62, 12, 0.25, rnd), 0.22);
  const n = 4 + (v === 2 ? 1 : 0);
  const paddles = new Set(v % 2 ? [0, 2] : [1]);
  const ph = rnd() * TAU;
  for (let i = 0; i < n; i++) {
    const a = ph + i * 2.4;
    // Each laid across the heap's middle, its beam's bow near the centre, its tines all ways out.
    const d = R * (0.04 + 0.12 * rnd());
    const rot = a + (rnd() - 0.5) * 0.8;
    const { at } = turner(rot);
    const L = R * (paddles.has(i) ? 1.3 : 1.36 + 0.14 * rnd());
    const [mx, my] = at(0, L * (paddles.has(i) ? 0.12 : 0.2));
    const [cx, cy] = [Math.cos(a) * d - mx, Math.sin(a) * d - my];
    const w = R * 0.15;
    const k = 0.94 + 0.1 * rnd();
    const tn = [e[0], shade(e[1], k), shade(e[2], Math.min(1, k + 0.04))];
    const W = (x: number, y: number): [number, number] => {
      const [p, q] = at(x, y);
      return [cx + p, cy + q];
    };
    const shapes: number[][] = [];
    const lights: number[][] = [];
    if (paddles.has(i)) {
      // A moose antler: a short beam into a broad palm, its outer edge fingered into blunt points.
      shapes.push(taper(...W(-L * 0.5, 0), ...W(-L * 0.32, L * 0.08), ...W(-L * 0.14, L * 0.06), w * 0.62, w * 0.5));
      const palm: number[] = [];
      const [px, py, rx, ry] = [L * 0.06, L * 0.08, L * 0.42, L * 0.36];
      palm.push(...W(-L * 0.18, -L * 0.02));
      const m = 13;
      for (let j = 0; j <= m; j++) {
        const t = Math.PI * (1.05 - (j / m) * 1.1);
        const kk = j % 2 ? 0.74 : 1 + 0.08 * rnd();
        palm.push(...W(px + Math.cos(t) * rx * kk, py + Math.sin(t) * ry * kk));
      }
      palm.push(...W(px + rx * 0.7, py - ry * 0.25), ...W(px, py - ry * 0.3));
      shapes.push(palm);
      lights.push(inset(palm, ...W(px, py), 0.6, -L * 0.05, -L * 0.05));
      g.poly(palm.map((p) => p + R * 0.05)).fill({ color: SHADE, alpha: 0.25 });
    } else {
      // A beam, its burr at the root, and three or four tines off its outer side, bowed forward.
      const bez = (t: number): [number, number] => {
        const u = 1 - t;
        return W(-L * 0.5 * u * u + L * 0.5 * t * t, 2 * u * t * L * 0.5);
      };
      shapes.push(taper(...W(-L * 0.5, 0), ...W(0, L * 0.5), ...W(L * 0.5, 0), w * 0.55, w * 0.32));
      for (const t of v === 2 ? [0.18, 0.42, 0.66, 0.86] : [0.22, 0.5, 0.78]) {
        if (t > 0.3 && rnd() < 0.15) continue;
        const [x, y] = bez(t);
        const tl = L * (0.26 + 0.14 * rnd()) * (t > 0.8 ? 0.8 : 1);
        const [nx, ny] = at(0.25 + (rnd() - 0.5) * 0.3, 1);
        const [fx, fy] = at(1, 0);
        const tip: [number, number] = [x + nx * tl + fx * tl * 0.3, y + ny * tl + fy * tl * 0.3];
        shapes.push(taper(x, y, x + nx * tl * 0.6, y + ny * tl * 0.6, ...tip, w * 0.36, w * 0.06, 6));
        lights.push([x + nx * tl * 0.3 - 1, y + ny * tl * 0.3 - 1, tip[0] - 1, tip[1] - 1]);
      }
      const [sx, sy] = bez(0.04);
      shapes.push(oval(sx, sy, w * 0.7, w * 0.6, rot, 10));
      lights.unshift([...bez(0.12), ...bez(0.5), ...bez(0.88)].map((p) => p - w * 0.18));
    }
    for (const s of shapes) g.poly(s).stroke({ width: LINE * 2, color: INK, join: 'round' });
    for (const s of shapes) g.poly(s).fill(tn[1]);
    for (const l of lights) {
      if (l.length === 4) g.moveTo(l[0], l[1]).lineTo(l[2], l[3]).stroke({ width: 1.4, color: tn[2], cap: 'round' });
      else if (l.length === 6) g.moveTo(l[0], l[1]).quadraticCurveTo(l[2], l[3], l[4], l[5]).stroke({ width: Math.max(1.4, w * 0.3), color: tn[2], cap: 'round' });
      else g.poly(l).fill(tn[2]);
    }
    // The burr: a darker knobbed ring at the beam's root.
    if (!paddles.has(i)) {
      const [sx, sy] = W(-L * 0.47, L * 0.02);
      g.circle(sx, sy, w * 0.32).fill(tn[0]);
    }
  }
}

// --- Alpine -----------------------------------------------------------------------------------------------

/** Prayer flags' cloth: blue, white, red, green, yellow, muted. */
const FLAGS = [0x4a6a9a, 0xe4ded0, 0xa84a3a, 0x5a8a4a, 0xd0a840];
const GREY = [
  [0x625e58, 0x8c8780, 0xb6b0a6, 0xd6d0c4],
  [0x5e6066, 0x88898e, 0xb0b2b4, 0xd2d4d4],
  [0x66604e, 0x908a74, 0xb8b29a, 0xd8d2bc],
  [0x5c5a56, 0x86837c, 0xaeaaa0, 0xd0ccc0],
];

/** Prayer-flag cairn, 10-15 ft with its flags: a stacked stone cairn with a pole, strings of small cloth flags
 * in the five colours running from it to stakes; look 2 with flat carved stones laid round it, look 3 a tall
 * banner on the pole. */
export function prayerCairn(g: Graphics, r: number, rnd: Rnd, v: number) {
  const st = GREY[v];
  const R = r * 0.94;
  const n = 3 + (v % 3) + (v === 0 ? 1 : 0);
  const ph = rnd() * TAU;
  const stakes: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = ph + ((i + (rnd() - 0.5) * 0.4) / n) * TAU;
    const d = R * (0.82 + 0.14 * rnd());
    stakes.push([Math.cos(a) * d, Math.sin(a) * d]);
  }
  const top: [number, number] = [-r * 0.05, -r * 0.05];
  // The strings' shadows on the ground, faint, to the SE.
  for (const [x, y] of stakes) g.moveTo(top[0] + r * 0.12, top[1] + r * 0.12).lineTo(x + 2, y + 2);
  g.stroke({ width: 2.2, color: SHADE, alpha: 0.16 });
  soft(g, blob(r * 0.06, r * 0.07, r * 0.36, 12, 0.2, rnd), 0.34);
  // The cairn: a ring of stones, a smaller ring on them stepped NW, a capstone.
  if (v === 2) for (let i = 0; i < 6; i++) {
    const a = ph + 0.5 + (i / 6) * TAU;
    const [x, y] = [Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42];
    g.poly(oval(x, y, r * 0.09, r * 0.06, a, 10)).fill(st[2]).stroke({ width: LINE, color: INK });
    g.moveTo(x - r * 0.04, y).lineTo(x + r * 0.04, y).moveTo(x - r * 0.02, y - r * 0.025).lineTo(x + r * 0.03, y + r * 0.02).stroke({ width: THIN, color: st[0] });
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd() * 0.4;
    stone(g, Math.cos(a) * r * 0.26, Math.sin(a) * r * 0.26, r * (0.12 + 0.03 * rnd()), st, rnd);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + rnd() * 0.5;
    stone(g, -r * 0.03 + Math.cos(a) * r * 0.13, -r * 0.03 + Math.sin(a) * r * 0.13, r * (0.1 + 0.02 * rnd()), st, rnd);
  }
  stone(g, top[0], top[1], r * 0.1, st, rnd);
  // The strings and their flags, each flag a small cloth across the string, lit as it faces.
  for (let s = 0; s < stakes.length; s++) {
    const [x, y] = stakes[s];
    const L = Math.hypot(x - top[0], y - top[1]);
    const [ux, uy] = [(x - top[0]) / L, (y - top[1]) / L];
    const sag = (s % 2 ? 1 : -1) * L * 0.06;
    const pt = (t: number): [number, number] => [top[0] + (x - top[0]) * t - uy * sag * Math.sin(t * Math.PI), top[1] + (y - top[1]) * t + ux * sag * Math.sin(t * Math.PI)];
    g.moveTo(...pt(0));
    for (let t = 0.1; t <= 1.001; t += 0.1) g.lineTo(...pt(t));
    g.stroke({ width: 1.2, color: 0x3a3226 });
    const fl = Math.max(4, Math.floor(L / (FT * 1.2)));
    for (let i = 1; i < fl; i++) {
      const t = 0.12 + (0.82 * i) / fl;
      const [fx, fy] = pt(t);
      const [w, h] = [FT * 0.5, FT * 0.8];
      const flap = (rnd() - 0.5) * 0.5;
      const q = [fx - ux * w, fy - uy * w, fx + ux * w, fy + uy * w, fx + ux * w - uy * h + ux * h * flap, fy + uy * w + ux * h + uy * h * flap, fx - ux * w - uy * h + ux * h * flap, fy - uy * w + ux * h + uy * h * flap];
      g.poly(q).fill(FLAGS[(i + s) % 5]).stroke({ width: 1, color: INK, join: 'round' });
    }
    // The stake.
    g.circle(x, y, FT * 0.3).fill(0x6a5236).stroke({ width: LINE * 0.8, color: INK });
  }
  // The pole's top.
  g.circle(top[0], top[1], FT * 0.28).fill(0x7a5e3e).stroke({ width: LINE * 0.8, color: INK });
  if (v === 3) {
    const a = ph + Math.PI / n;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const b = [top[0], top[1], top[0] + c * r * 0.35, top[1] + s * r * 0.35, top[0] + c * r * 0.33 - s * r * 0.1, top[1] + s * r * 0.33 + c * r * 0.1, top[0] - s * r * 0.1, top[1] + c * r * 0.1];
    g.poly(b.map((p) => p + 3)).fill({ color: SHADE, alpha: 0.2 });
    g.poly(b).fill(0xa84a3a).stroke({ width: LINE * 0.8, color: INK, join: 'round' });
    g.moveTo(top[0] + c * r * 0.12, top[1] + s * r * 0.12).lineTo(top[0] + c * r * 0.12 - s * r * 0.1, top[1] + s * r * 0.12 + c * r * 0.1).stroke({ width: 1.4, color: 0xd0a840 });
  }
}

/** Avalanche debris, 20-30 ft: a tongue of snow fanning out downhill, heaped with jumbled snow blocks, rocks
 * and broken branches; look 2 rockier, look 3 with a snapped trunk in it. */
export function avalancheDebris(g: Graphics, r: number, rnd: Rnd, v: number) {
  const { at, P } = turner(rnd() * TAU);
  // The tongue: narrow at its head (-x), fanning to a lobed toe (+x).
  const tongue: number[] = [];
  const m = 28;
  for (let i = 0; i < m; i++) {
    const t = (i / m) * TAU;
    const x = Math.cos(t);
    const wid = 0.32 + 0.38 * (x + 1) * 0.5;
    const lobe = x > 0.2 ? 1 + 0.12 * Math.sin(t * 7 + 1) : 1;
    tongue.push(x * r * 0.88 * lobe, Math.sin(t) * r * wid * lobe * (0.94 + 0.12 * rnd()));
  }
  const T = P(tongue);
  soft(g, T.map((p) => p + r * 0.03), 0.16, 0x46586a);
  smooth(g, T);
  g.fill(0xd2dce4).stroke({ width: OUT * 0.8, color: 0x56687a, join: 'round' });
  smooth(g, T.map((p) => p * 0.9 - r * 0.02));
  g.fill(0xe8eef2);
  // Furrows down the tongue.
  for (let i = 0; i < 5; i++) {
    const y = (i / 4 - 0.5) * r * 0.5;
    const pts = P([-r * 0.6, y * 0.5, r * 0.1, y * 1.1, r * 0.7, y * 1.5]);
    g.moveTo(pts[0], pts[1]).quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]).stroke({ width: 1.4, color: 0xa8b8c6, alpha: 0.6 });
  }
  // The jumble, sorted back to front: snow blocks (lit faces), rocks, branches.
  type Bit = { x: number; y: number; s: number; kind: number };
  const bits: Bit[] = [];
  const rocky = v === 2 ? 0.35 : 0.14;
  for (let i = 0; i < 56; i++) {
    const x = -0.75 + 1.55 * Math.sqrt(rnd());
    const wid = 0.32 + 0.38 * (x + 1) * 0.5;
    const y = (rnd() * 2 - 1) * wid * 0.85;
    const roll = rnd();
    bits.push({ x: x * r * 0.88, y: y * r, s: r * (0.06 + 0.08 * rnd() * (0.6 + x * 0.4)), kind: roll < rocky ? 1 : roll < rocky + 0.14 ? 2 : 0 });
  }
  bits.sort((p, q) => p.y + p.x * 0.3 - q.y - q.x * 0.3);
  const SNOW = [0xb4c4d2, 0xdfe7ee, 0xf8fbfc];
  for (const bt of bits) {
    const [x, y] = at(bt.x, bt.y);
    if (bt.kind === 1) {
      stone(g, x, y, bt.s * 0.9, GREY[v], rnd, 7);
      g.circle(x - bt.s * 0.25, y - bt.s * 0.35, bt.s * 0.3).fill({ color: 0xf2f6f8, alpha: 0.85 });
    } else if (bt.kind === 2) {
      const a = rnd() * TAU;
      const L = bt.s * 2.4;
      limb(g, [x - Math.cos(a) * L, y - Math.sin(a) * L, x, y + L * 0.1, x + Math.cos(a) * L, y + Math.sin(a) * L], Math.max(2, bt.s * 0.28), [0x3e2c1e, 0x6a4e34, 0x8e6e4e]);
      const [tx, ty] = [x + Math.cos(a + 0.5) * L * 0.6, y + Math.sin(a + 0.5) * L * 0.6];
      g.moveTo(x, y).lineTo(tx, ty).stroke({ width: 1.4, color: 0x4a3626, cap: 'round' });
      if (rnd() < 0.6) for (let j = 0; j < 4; j++) leaf(g, tx, ty, a + 0.5 + (j - 1.5) * 0.7, bt.s * 0.7, bt.s * 0.14, 0x3e5a3e);
    } else {
      // A snow block: a rough four-sided chunk, its top face lit, its SE face blue.
      const rot = rnd() * TAU;
      const blk = oval(x, y, bt.s, bt.s * (0.65 + 0.3 * rnd()), rot, 5).map((p) => p + (rnd() - 0.5) * bt.s * 0.3);
      g.poly(blk.map((p) => p + bt.s * 0.25)).fill({ color: 0x46586a, alpha: 0.22 });
      g.poly(blk).fill(SNOW[0]).stroke({ width: THIN, color: 0x4a5e70, join: 'round' });
      g.poly(blk.map((p, j) => (j % 2 ? y : x) + (p - (j % 2 ? y : x)) * 0.78 - bt.s * 0.12)).fill(SNOW[1]);
      g.circle(x - bt.s * 0.35, y - bt.s * 0.35, bt.s * 0.22).fill({ color: SNOW[2], alpha: 0.9 });
    }
  }
  if (v === 3) {
    // A snapped fir trunk lying across the toe, its splintered end and a few dead boughs.
    const pts = P([-r * 0.1, -r * 0.4, r * 0.25, -r * 0.05, r * 0.55, r * 0.42]);
    limb(g, pts, r * 0.07, [0x3e2a1e, 0x6a4a32, 0x94704e], LINE * 1.2);
    for (let i = 0; i < 4; i++) {
      const s = [-r * 0.1 + (i / 4) * r * 0.62, -r * 0.4 + (i / 4) * r * 0.78];
      const [bx, by] = at(s[0], s[1]);
      const a = Math.atan2(pts[5] - pts[1], pts[4] - pts[0]) + (i % 2 ? 1 : -1) * 1.2;
      g.moveTo(bx, by).lineTo(bx + Math.cos(a) * r * 0.12, by + Math.sin(a) * r * 0.12).stroke({ width: 1.6, color: 0x4a3626, cap: 'round' });
    }
    for (let i = 0; i < 4; i++) g.moveTo(pts[0], pts[1]).lineTo(pts[0] + (rnd() - 0.5) * r * 0.1, pts[1] + (rnd() - 0.5) * r * 0.1);
    g.stroke({ width: 1.4, color: 0xc8a878, cap: 'round' });
  }
}

// --- Swamp ------------------------------------------------------------------------------------------------

const PAD = [
  [0x2e5228, 0x4a7a36, 0x6e9e4c],
  [0x34562a, 0x527e3a, 0x76a450],
  [0x2a4e2e, 0x467640, 0x6a9a58],
  [0x3a5828, 0x5a8236, 0x80a64a],
];

/** A lily pad at (x, y): a disc with its notch toward `a`, veins from its stem, lit on the NW. */
function lilyPad(g: Graphics, x: number, y: number, s: number, a: number, e: readonly number[], rim = false) {
  const pts: number[] = [x, y];
  for (let i = 0; i <= 20; i++) {
    const b = a + 0.22 + (i / 20) * (TAU - 0.44);
    pts.push(x + Math.cos(b) * s, y + Math.sin(b) * s);
  }
  g.poly(pts.map((p) => p + s * 0.12)).fill({ color: 0x14241a, alpha: 0.25 });
  g.poly(pts).fill(e[0]).stroke({ width: LINE * 0.8, color: INK, join: 'round' });
  g.poly(pts.map((p, i) => (i % 2 ? y : x) + (p - (i % 2 ? y : x)) * 0.86 - s * 0.06)).fill(e[1]);
  g.circle(x - s * 0.35, y - s * 0.35, s * 0.32).fill({ color: e[2], alpha: 0.6 });
  if (rim) g.poly(pts.slice(2)).stroke({ width: s * 0.14, color: e[2], alpha: 0.8 });
  for (let i = 0; i < 5; i++) {
    const b = a + Math.PI + (i - 2) * 0.9;
    g.moveTo(x, y).lineTo(x + Math.cos(b) * s * 0.75, y + Math.sin(b) * s * 0.75);
  }
  g.stroke({ width: 1, color: e[0], alpha: 0.7 });
}

/** A water lily flower seen from above: two rings of pointed petals and a yellow heart. */
function lily(g: Graphics, x: number, y: number, s: number, rnd: Rnd, pink: boolean) {
  const [o, i] = pink ? [0xd88aa0, 0xf0c0cc] : [0xd8d4c4, 0xf6f2e6];
  const ph = rnd() * TAU;
  g.circle(x, y, s * 1.02).fill({ color: SHADE, alpha: 0.2 });
  for (let k = 0; k < 8; k++) {
    const a = ph + (k / 8) * TAU;
    g.poly(oval(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.45, s * 0.2, a, 10)).fill(o).stroke({ width: 1, color: shade(o, 0.55) });
  }
  for (let k = 0; k < 6; k++) {
    const a = ph + 0.3 + (k / 6) * TAU;
    g.poly(oval(x + Math.cos(a) * s * 0.32, y + Math.sin(a) * s * 0.32, s * 0.3, s * 0.15, a, 10)).fill(i).stroke({ width: 1, color: shade(o, 0.7) });
  }
  g.circle(x, y, s * 0.18).fill(0xd8b040).stroke({ width: 1, color: shade(0xd8b040, 0.5) });
}

/** Lily-pad raft, 5-10 ft: a cluster of notched round pads on the water, overlapping, with a flower or two
 * (pink on looks 1 and 3); look 2 with a few great rimmed pads. */
export function lilyRaft(g: Graphics, r: number, rnd: Rnd, v: number) {
  const e = PAD[v];
  const R = r * 0.86;
  const pads: number[][] = [];
  const n = v === 2 ? 5 : 9;
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU;
    const s = v === 2 ? FT * (1.1 + 0.5 * rnd()) : FT * (0.55 + 0.5 * rnd());
    const d = (R - s) * Math.sqrt(rnd());
    pads.push([Math.cos(a) * d, Math.sin(a) * d, s, rnd() * TAU]);
  }
  pads.sort((p, q) => p[2] - q[2]);
  // Faint dark water round them, then the pads, the biggest first.
  for (const [x, y, s, a] of pads.reverse()) lilyPad(g, x, y, s, a, e, v === 2 && s > FT * 1.2);
  const flowers = 1 + (v % 2) + Math.floor(rnd() * 2);
  for (let i = 0; i < flowers; i++) {
    const [x, y, s] = pads[Math.floor(rnd() * pads.length)];
    lily(g, x + (rnd() - 0.5) * s * 0.6, y + (rnd() - 0.5) * s * 0.6, FT * 0.5, rnd, v % 2 === 1);
  }
  if (v === 0) {
    // A closed bud.
    const [x, y] = [pads[1][0] + pads[1][2] * 0.6, pads[1][1]];
    g.poly(oval(x, y, FT * 0.2, FT * 0.12, 0.6, 10)).fill(0xc89098).stroke({ width: 1, color: INK });
  }
}

const MOSS = [0x3e5a2a, 0x5a7a34, 0x7e9a48];

/** Drowned statue, 8-12 ft: a stone figure lying on its back in shallow murky water, its head, shoulders and
 * folded arms above the surface, the rest showing dim beneath, ripples lapping round, moss on it; look 0
 * crowned, look 1 a knight with a sword, look 2 sunk to the shoulders with the head broken off, look 3 hooded. */
export function drownedStatue(g: Graphics, r: number, rnd: Rnd, v: number) {
  const st = STONE[v === 3 ? 1 : v === 2 ? 2 : 0].slice(1);
  const { at, P } = turner(rnd() * TAU);
  const [p1, p2] = [rnd() * TAU, rnd() * TAU];
  const W = (a: number) => r * 0.84 * (1 + 0.06 * Math.sin(3 * a + p1) + 0.05 * Math.sin(5 * a + p2));
  water(g, W, rnd, true);
  g.poly(around(64, W)).fill({ color: 0x7e8c5c, alpha: 0.4 });
  smooth(g, around(40, W));
  g.stroke({ width: 1.6, color: 0x2e3a26, alpha: 0.7 });
  // The figure along x, head at +x, about 8 ft long. Parts: [x, y, rx, ry, depth] (depth 1 under water).
  const L = r * 0.9;
  const under = v === 2 ? -L * 0.05 : -L * 0.38;
  const parts: number[][] = [
    [-L * 0.55, -L * 0.1, L * 0.28, L * 0.08],
    [-L * 0.55, L * 0.1, L * 0.28, L * 0.08],
    [-L * 0.15, 0, L * 0.3, L * 0.2],
    [L * 0.25, 0, L * 0.18, L * 0.27],
  ];
  const fig = (pts: number[], tones: readonly number[], dim: boolean) => {
    g.poly(P(pts)).fill(dim ? { color: tones[0], alpha: 0.45 } : tones[1]).stroke({ width: LINE, color: INK, alpha: dim ? 0.3 : 1, join: 'round' });
  };
  // The sunk parts first, dim under the water.
  for (const [x, y, rx, ry] of parts) if (x < under) fig(oval(x, y, rx, ry, 0, 14), st, true);
  // The shadow of the parts above water, and their ripples.
  for (const [x, y, rx, ry] of parts) {
    if (x < under) continue;
    g.poly(P(oval(x + L * 0.04, y + L * 0.04, rx * 1.08, ry * 1.08, 0, 14))).fill({ color: 0x14201a, alpha: 0.3 });
    g.poly(P(oval(x, y, rx * 1.25, ry * 1.3, 0, 18))).stroke({ width: 1.4, color: 0xa8c4a8, alpha: 0.55 });
    g.poly(P(oval(x, y, rx * 1.5, ry * 1.6, 0, 18))).stroke({ width: 1.2, color: 0x8aa88a, alpha: 0.3 });
  }
  for (const [x, y, rx, ry] of parts) {
    if (x < under) continue;
    fig(oval(x, y, rx, ry, 0, 14), st, false);
    g.poly(P(oval(x - rx * 0.15, y - ry * 0.15, rx * 0.7, ry * 0.65, 0, 12))).fill({ color: st[2], alpha: 0.8 });
  }
  // Arms folded on the chest (or holding the sword).
  if (v !== 2) {
    for (const k of [-1, 1]) {
      const pts = P([L * 0.15, k * L * 0.26, -L * 0.05, k * L * 0.22, -L * 0.12, k * L * 0.04]);
      g.moveTo(pts[0], pts[1]).quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]).stroke({ width: L * 0.1 + LINE * 2, color: INK, cap: 'round' });
      g.moveTo(pts[0], pts[1]).quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]).stroke({ width: L * 0.1, color: st[1], cap: 'round' });
    }
    if (v === 1) {
      const s = P([-L * 0.75, 0, L * 0.1, 0]);
      g.moveTo(s[0], s[1]).lineTo(s[2], s[3]).stroke({ width: L * 0.06 + LINE * 2, color: INK, cap: 'round' });
      g.moveTo(s[0], s[1]).lineTo(s[2], s[3]).stroke({ width: L * 0.06, color: st[2], cap: 'round' });
      const gd = P([-L * 0.05, -L * 0.12, -L * 0.05, L * 0.12]);
      g.moveTo(gd[0], gd[1]).lineTo(gd[2], gd[3]).stroke({ width: L * 0.05, color: st[0], cap: 'round' });
    }
  }
  // The head: crowned, helmed, hooded; look 2's broken off and tipped beside the shoulders.
  const [hx, hy] = v === 2 ? [L * 0.62, L * 0.32] : [L * 0.6, 0];
  const hs = L * 0.17;
  g.poly(P(oval(hx + L * 0.03, hy + L * 0.03, hs * 1.25, hs * 1.15, 0, 14))).fill({ color: 0x14201a, alpha: 0.3 });
  g.poly(P(oval(hx, hy, hs * 1.6, hs * 1.6, 0, 18))).stroke({ width: 1.4, color: 0xa8c4a8, alpha: 0.55 });
  if (v === 3) {
    const hood = P(oval(hx - hs * 0.15, hy, hs * 1.4, hs * 1.25, 0, 14));
    g.poly(hood).fill(st[0]).stroke({ width: LINE, color: INK, join: 'round' });
  }
  const face = P(oval(hx, hy, hs, hs * 0.85, 0, 14));
  g.poly(face).fill(st[1]).stroke({ width: LINE, color: INK, join: 'round' });
  g.poly(P(oval(hx - hs * 0.15, hy - hs * 0.15, hs * 0.6, hs * 0.5, 0, 12))).fill({ color: st[2], alpha: 0.85 });
  // Eyes and nose, the face looking up.
  for (const k of [-1, 1]) g.circle(...at(hx + hs * 0.2, hy + k * hs * 0.35), Math.max(1.3, hs * 0.1)).fill(st[0]);
  g.circle(...at(hx + hs * 0.5, hy), Math.max(1.4, hs * 0.13)).fill(st[2]).stroke({ width: THIN, color: INK });
  if (v === 0) {
    for (let i = -2; i <= 2; i++) {
      const [x, y] = at(hx - hs * 0.95, hy + i * hs * 0.32);
      g.circle(x, y, hs * 0.18).fill(0x9a8a4a).stroke({ width: THIN, color: INK });
    }
  }
  if (v === 1) {
    const brim = P(oval(hx - hs * 0.2, hy, hs * 0.85, hs * 0.95, 0, 14));
    g.poly(brim).stroke({ width: hs * 0.2, color: st[0], alpha: 0.9 });
  }
  // Moss patches and a dark waterline stain.
  for (let i = 0; i < 4; i++) {
    const [x, y, rx] = parts[2 + (i % 2)];
    if (x < under) continue;
    g.poly(P(blob(x + (rnd() - 0.5) * rx, (rnd() - 0.5) * rx, rx * 0.25, 7, 0.4, rnd))).fill({ color: MOSS[i % 3], alpha: 0.85 });
  }
}

// --- Blight -----------------------------------------------------------------------------------------------

const WARP = [
  [0x3a3640, 0x6a6672, 0xaaa6b0],
  [0x3a3a36, 0x6a685e, 0xaaa89a],
  [0x363840, 0x66687a, 0xa6a8b6],
  [0x403636, 0x706464, 0xaea29e],
];
/** Pale lichen on the stones' tops: mid, light, and a yellow-green blotch. */
const LICHEN = [0xa4a694, 0xcacbb6, 0x9ea468];

/** Warped stones, 14-17 ft: three to five tall standing stones twisted and leaning outward, seen from above as
 * their pale lichened tops at the ends of their bent, faceted lengths (the faces turned NW lit), each with a
 * long curved shadow to the SE, a sigil cracked into the ground between them glowing a sickly green-violet. */
export function warpedStones(g: Graphics, r: number, rnd: Rnd, v: number) {
  const e = WARP[v];
  const ph = rnd() * TAU;
  const n = [4, 3, 5, 4][v];
  const stones: { x: number; y: number; w: number; rings: number[][] }[] = [];
  for (let i = 0; i < n; i++) {
    const a = ph + ((i + (rnd() - 0.5) * 0.4) / n) * TAU;
    const d = r * (n === 3 ? 0.27 : n === 5 ? 0.36 : 0.32) * (0.94 + 0.12 * rnd());
    const [x, y] = [Math.cos(a) * d, Math.sin(a) * d];
    const [w, t] = [r * (n === 5 ? 0.34 : 0.4) * (0.92 + 0.16 * rnd()), r * (0.18 + 0.03 * rnd())];
    const rot = a + Math.PI / 2 + (rnd() - 0.5) * 0.6;
    const la = a + (rnd() - 0.5) * 1.4;
    const lean = r * (0.24 + 0.08 * rnd());
    const bend = (rnd() < 0.5 ? -1 : 1) * r * (0.04 + 0.04 * rnd());
    const twist = (rnd() < 0.5 ? -1 : 1) * (0.4 + 0.4 * rnd());
    // The slab's section: a rough six-sided outline.
    const sec = [-0.5, -0.25, -0.34, -0.5, 0.4, -0.5, 0.5, -0.08, 0.38, 0.5, -0.42, 0.5].map((q, j) => q * (j % 2 ? t : w) * (0.92 + 0.16 * rnd()));
    const rings: number[][] = [];
    for (const [f, s, k] of [[0, 0, 1], [0.5, 1, 0.88], [1, 0.35, 0.72]]) {
      const [ox, oy] = [x + Math.cos(la) * lean * f - Math.sin(la) * bend * s, y + Math.sin(la) * lean * f + Math.cos(la) * bend * s];
      const [c, sn] = [Math.cos(rot + twist * f), Math.sin(rot + twist * f)];
      rings.push(sec.map((_, j) => (j % 2 ? oy + (sec[j - 1] * sn + sec[j] * c) * k : ox + (sec[j] * c - sec[j + 1] * sn) * k)));
    }
    stones.push({ x, y, w, rings });
  }
  const area = (p: number[]) => {
    let A = 0;
    for (let j = 0; j < p.length; j += 2) {
      const k = (j + 2) % p.length;
      A += p[j] * p[k + 1] - p[k] * p[j + 1];
    }
    return A;
  };
  // Long curved shadows to the SE off each stone.
  for (const st of stones) {
    const top = st.rings[2];
    let [tx, ty] = [0, 0];
    for (let j = 0; j < top.length; j += 2) [tx, ty] = [tx + top[j] / 6, ty + top[j + 1] / 6];
    const [ex, ey] = [tx + r * 0.2, ty + r * 0.24];
    const sh = taper(st.x, st.y, (st.x + ex) / 2 + r * 0.08, (st.y + ey) / 2 - r * 0.05, ex, ey, st.w * 0.42, st.w * 0.24, 10);
    g.poly(sh).fill({ color: 0x0e0a12, alpha: 0.5 });
  }
  // The sigil between them: a ragged ring crack with a rune in it and cracks running out to the stones' feet.
  const lines: number[][] = [];
  const ring: number[] = [];
  const sr = r * 0.17;
  for (let i = 0; i < 14; i++) {
    const a = ph + (i / 14) * TAU;
    const k = sr * (0.88 + 0.24 * rnd());
    ring.push(Math.cos(a) * k, Math.sin(a) * k);
  }
  ring.push(ring[0], ring[1]);
  lines.push(ring);
  const rune: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = ph + 0.5 + (i * 3 * TAU) / 7;
    rune.push(Math.cos(a) * sr * 0.7, Math.sin(a) * sr * 0.7);
  }
  lines.push(rune, [0, -sr * 0.25, 0, sr * 0.35]);
  for (const st of stones) {
    const a = Math.atan2(st.y, st.x);
    const [mx, my] = [Math.cos(a + 0.2) * sr * 1.6, Math.sin(a + 0.2) * sr * 1.6];
    lines.push([Math.cos(a) * sr, Math.sin(a) * sr, mx, my, st.x * 0.82, st.y * 0.82]);
  }
  g.poly(ring).fill({ color: 0x4a2e5a, alpha: 0.45 });
  for (const [w, color] of [
    [4.4, INK],
    [2.8, 0x8a4ab4],
    [1.2, 0xb8e45a],
  ] as const) {
    for (const c of lines) {
      g.moveTo(c[0], c[1]);
      for (let i = 2; i < c.length; i += 2) g.lineTo(c[i], c[i + 1]);
    }
    g.stroke({ width: w, color, cap: 'round', join: 'round' });
  }
  // The stones, back to front: the faces their lean turns up, then the lichened top.
  stones.sort((p, q) => p.x + p.y - (q.x + q.y));
  for (const st of stones) {
    const faces: { pts: number[]; tone: number }[] = [];
    const A = area(st.rings[0]);
    for (let k = 0; k < 2; k++) {
      const [lo, hi] = [st.rings[k], st.rings[k + 1]];
      for (let j = 0; j < lo.length; j += 2) {
        const i2 = (j + 2) % lo.length;
        const q = [lo[j], lo[j + 1], lo[i2], lo[i2 + 1], hi[i2], hi[i2 + 1], hi[j], hi[j + 1]];
        if (area(q) * A >= 0) continue;
        // The face's outward normal, from the foot's edge: lit when it faces NW.
        const nrm = Math.atan2(-(lo[i2] - lo[j]) * Math.sign(A), (lo[i2 + 1] - lo[j + 1]) * Math.sign(A));
        const l = lit(nrm);
        faces.push({ pts: q, tone: l > 0.35 ? e[2] : l < -0.35 ? e[0] : e[1] });
      }
    }
    const top = st.rings[2];
    for (const f of faces) g.poly(f.pts).stroke({ width: OUT * 2, color: INK, join: 'round' });
    g.poly(top).stroke({ width: OUT * 2, color: INK, join: 'round' });
    for (const f of faces) g.poly(f.pts).fill(f.tone).stroke({ width: THIN, color: INK, join: 'round' });
    let [cx, cy] = [0, 0];
    for (let j = 0; j < top.length; j += 2) [cx, cy] = [cx + top[j] / 6, cy + top[j + 1] / 6];
    g.poly(top).fill(LICHEN[0]).stroke({ width: LINE, color: INK, join: 'round' });
    g.poly(inset(top, cx, cy, 0.72, -r * 0.012, -r * 0.012)).fill(LICHEN[1]);
    g.poly(blob(cx + r * 0.03, cy + r * 0.01, r * 0.045, 7, 0.4, rnd)).fill(LICHEN[2]);
    g.circle(cx - r * 0.05, cy + r * 0.02, r * 0.02).fill(LICHEN[2]);
  }
}

// --- Volcanic and ashland ---------------------------------------------------------------------------------

const PETRI = [
  [0x5e5852, 0x8e877c, 0xb8b0a2, 0xa8683e],
  [0x5a5450, 0x88827a, 0xb2aca2, 0x9c5a34],
  [0x625c54, 0x948c80, 0xbeb6a6, 0xb07444],
  [0x585250, 0x847c76, 0xaea69c, 0x945432],
];

/** Petrified tree, 15-25 ft: a fallen trunk turned to stone, banded grey and rust along its length, cracked
 * across into segments with gaps between, the root plate's stubs at its foot, chips scattered; look 2 with a
 * broken branch stub, look 3 shorter, its crown end shattered into pieces. */
export function petrifiedTree(g: Graphics, r: number, rnd: Rnd, v: number) {
  const e = PETRI[v];
  const { at, P } = turner(rnd() * TAU);
  const L = r * (v === 3 ? 0.72 : 0.86);
  const w = r * 0.13;
  soft(g, P(oval(L * 0.02, w * 0.6, L * 1.05, w * 1.6, 0, 20)), 0.26);
  // The root plate at -x: stubby stone roots splaying, under the trunk.
  for (let i = 0; i < 5; i++) {
    const a = Math.PI + (i / 4 - 0.5) * 2.4;
    const l = r * (0.1 + 0.06 * rnd());
    limb(g, P([-L, 0, -L + Math.cos(a) * l * 0.5, Math.sin(a) * l * 0.7, -L + Math.cos(a) * l, Math.sin(a) * l * 1.3]), w * 0.6, e, LINE);
  }
  g.poly(P(oval(-L, 0, w * 0.75, w * 1.45, 0, 16))).fill(e[0]).stroke({ width: LINE, color: INK });
  g.poly(P(oval(-L - w * 0.05, -w * 0.1, w * 0.55, w * 1.2, 0, 14))).fill(e[1]);
  // Segments along the trunk, a gap between each, tapering toward the top, each a little out of line, their
  // ends broken: grey stone, its lit NW side paler, rust blotches, the bark's grain in wavy lines.
  const segs = 5 + (v % 2);
  let x = -L + w * 0.3;
  for (let i = 0; i < segs; i++) {
    const len = ((L * 1.8) / segs) * (0.75 + 0.5 * rnd());
    const x1 = Math.min(L, x + len);
    const wi = w * (1 - 0.3 * ((x + L) / (2 * L)));
    const wo = w * (1 - 0.3 * ((x1 + L) / (2 * L)));
    const off = (rnd() - 0.5) * w * 0.3;
    const tilt = (rnd() - 0.5) * 0.1;
    const yAt = (t: number, k: number) => off + tilt * len * t + k * (wi + (wo - wi) * t);
    const jag = () => (rnd() - 0.5) * w * 0.3;
    const out: number[] = [];
    for (let j = 0; j <= 6; j++) out.push(x + (j / 6) * (x1 - x), yAt(j / 6, -1));
    out.push(x1 + jag(), yAt(1, -0.3), x1 + jag(), yAt(1, 0.3));
    for (let j = 6; j >= 0; j--) out.push(x + (j / 6) * (x1 - x), yAt(j / 6, 1));
    out.push(x + jag(), yAt(0, 0.3), x + jag(), yAt(0, -0.3));
    const body = P(out);
    g.poly(body).fill(e[1]).stroke({ width: OUT * 0.8, color: INK, join: 'round' });
    // The lit side and the shaded side.
    const strip = (k0: number, k1: number) => {
      const q: number[] = [];
      for (let j = 0; j <= 6; j++) q.push(x + 1 + (j / 6) * (x1 - x - 2), yAt(j / 6, k0));
      for (let j = 6; j >= 0; j--) q.push(x + 1 + (j / 6) * (x1 - x - 2), yAt(j / 6, k1));
      return P(q);
    };
    g.poly(strip(-0.85, -0.25)).fill({ color: e[2], alpha: 0.9 });
    g.poly(strip(0.55, 0.9)).fill({ color: e[0], alpha: 0.45 });
    // Rust blotches.
    for (let j = 0; j < 2; j++) {
      const t = 0.2 + 0.6 * rnd();
      g.poly(P(blob(x + t * (x1 - x), yAt(t, (rnd() - 0.4) * 0.8), w * (0.25 + 0.15 * rnd()), 7, 0.4, rnd))).fill({ color: e[3], alpha: 0.75 });
    }
    // Grain: wavy lines along the trunk.
    for (const k of [-0.5, 0.05, 0.5]) {
      const q: number[] = [];
      for (let j = 0; j <= 8; j++) q.push(x + 2 + (j / 8) * (x1 - x - 4), yAt(j / 8, k) + Math.sin(j * 1.7 + k * 5) * w * 0.06);
      const pq = P(q);
      g.moveTo(pq[0], pq[1]);
      for (let j = 2; j < pq.length; j += 2) g.lineTo(pq[j], pq[j + 1]);
    }
    g.stroke({ width: THIN, color: e[0], alpha: 0.6, join: 'round' });
    // The rings of the broken end facing the gap.
    if (i < segs - 1 && x1 < L) g.poly(P(oval(x1 - w * 0.06, yAt(1, 0), w * 0.12, wo * 0.7, 0, 10))).stroke({ width: 1, color: e[0], alpha: 0.7 });
    if (i === segs - 1 && v === 3) for (let j = 0; j < 4; j++) stone(g, ...at(x1 + r * (0.06 + 0.12 * rnd()), (rnd() - 0.5) * w * 2), r * (0.04 + 0.03 * rnd()), [e[0], e[1], e[2], e[3]], rnd, 6);
    x = x1 + r * (0.03 + 0.03 * rnd());
    if (x >= L) break;
  }
  if (v === 2) {
    const b = P([L * 0.1, -w * 0.7, L * 0.2, -w * 2.2, L * 0.38, -w * 2.8]);
    limb(g, b, w * 0.4, e, LINE);
  }
  // Chips scattered round it.
  for (let i = 0; i < 6; i++) {
    const [px, py] = at(-L + rnd() * L * 2, (rnd() < 0.5 ? -1 : 1) * w * (1.4 + rnd() * 1.4));
    g.poly(blob(px, py, r * 0.025, 5, 0.4, rnd)).fill(e[rnd() < 0.5 ? 1 : 3]).stroke({ width: 1, color: INK });
  }
}

// --- Ice --------------------------------------------------------------------------------------------------

/** A treasure chest in the ice: a chest seen from above (its domed lid's planks, iron bands, the lock) frozen
 * under a translucent blue ice slab with facet lines, frost and snow drifted at its edges; look 1 iron-bound
 * dark wood, look 2 coins frozen round it, look 3 tipped askew. */
export function frozenChest(g: Graphics, r: number, rnd: Rnd, v: number) {
  const R = r * 0.9;
  const slab = blob(0, 0, R * 0.92, 9, 0.22, rnd);
  soft(g, slab.map((p) => p + R * 0.08), 0.18, 0x46586a);
  // Under the ice: dark water-blue, then the chest.
  g.poly(slab).fill(0x7eaec2);
  const { at, P } = turner((rnd() - 0.5) * 0.5 + (v === 3 ? 0.7 : 0));
  const [cw, ch] = [FT * 1.5, FT * 1.0];
  const wood = v === 1 ? [0x4a3424, 0x6e4e34, 0x8e6c4a] : [0x6a4224, 0x9a6232, 0xc08a4c];
  g.poly(P([-cw, -ch, cw, -ch, cw, ch, -cw, ch])).fill(wood[0]).stroke({ width: LINE, color: INK, join: 'round' });
  for (let i = 0; i < 4; i++) {
    const y0 = -ch + (i / 4) * ch * 2;
    g.poly(P([-cw * 0.94, y0 + 1, cw * 0.94, y0 + 1, cw * 0.94, y0 + ch * 0.5 - 1, -cw * 0.94, y0 + ch * 0.5 - 1])).fill(i === 1 ? wood[2] : wood[1]);
  }
  for (const x of [-cw * 0.62, cw * 0.62]) g.poly(P([x - FT * 0.14, -ch, x + FT * 0.14, -ch, x + FT * 0.14, ch, x - FT * 0.14, ch])).fill(0x5a5a5e).stroke({ width: THIN, color: INK });
  g.poly(P([-FT * 0.2, ch * 0.55, FT * 0.2, ch * 0.55, FT * 0.2, ch, -FT * 0.2, ch])).fill(0xb89a48).stroke({ width: THIN, color: INK });
  if (v === 2) for (let i = 0; i < 9; i++) {
    const a = rnd() * TAU;
    const d = FT * (1.9 + 0.8 * rnd());
    g.circle(Math.cos(a) * d * 0.9, Math.sin(a) * d * 0.7, FT * 0.13).fill(0xd8b040).stroke({ width: 1, color: 0x6a5020 });
  }
  // The ice over it: pale and translucent, a lit NW face, facets, frost.
  g.poly(slab).fill({ color: 0xc8e6f0, alpha: 0.3 });
  g.poly(slab.map((p) => p * 0.8 - R * 0.06)).fill({ color: 0xe0f2f8, alpha: 0.3 });
  for (let i = 0; i < slab.length; i += 4) g.moveTo(slab[i] * 0.9, slab[i + 1] * 0.9).lineTo(slab[i] * 0.35 + R * 0.05, slab[i + 1] * 0.35 + R * 0.05);
  g.stroke({ width: 1.2, color: 0xf4fbff, alpha: 0.7 });
  g.moveTo(-R * 0.55, -R * 0.1).lineTo(-R * 0.1, -R * 0.55).stroke({ width: R * 0.07, color: 0xffffff, alpha: 0.45, cap: 'round' });
  g.poly(slab).stroke({ width: OUT * 0.8, color: 0x3e6e88, join: 'round' });
  for (let i = 0; i < 14; i++) {
    const a = rnd() * TAU;
    const d = R * (0.3 + 0.55 * rnd());
    g.circle(Math.cos(a) * d, Math.sin(a) * d, Math.max(1.2, R * 0.02)).fill({ color: 0xffffff, alpha: 0.75 });
  }
  // Snow drifted against the slab's edges.
  for (let i = 0; i < 3; i++) {
    const k = 2 * Math.floor(rnd() * (slab.length / 2));
    const [x, y] = [slab[k], slab[k + 1]];
    const a = Math.atan2(y, x);
    smooth(g, oval(x * 0.96, y * 0.96, R * 0.2, R * 0.07, a + Math.PI / 2, 10));
    g.fill({ color: 0xf2f6f8, alpha: 0.85 });
  }
}
