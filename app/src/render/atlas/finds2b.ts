// Biome dressing, art batch 2b (2026-12-11): the rare finds of the hot and cold deserts, tundra, alpine, swamp,
// blight, volcanic and ice biomes, proposed as gallery-only kinds (`PROPOSED_FINDS_2B`, `?gallery=1&items=finds2b`).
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

/** Batch 2b's drawings awaiting approval, as gallery-only kinds: `like` is the catalog kind whose info the gallery
 * copies (the boulder; height 0 casts no drop shadow), `biome` its row. */
export const PROPOSED_FINDS_2B: readonly { id: number; name: string; like: number; radius: number; height: number; biome: string }[] = [
  { id: 925, name: 'oasis', like: 12, radius: 2.5, height: 0, biome: 'hot desert' },
  { id: 926, name: 'giant ribcage', like: 12, radius: 2.6, height: 0, biome: 'hot desert' },
  { id: 927, name: 'sandstone hoodoo', like: 12, radius: 0.95, height: 12, biome: 'hot desert' },
  { id: 928, name: 'desert shrub', like: 12, radius: 0.4, height: 0, biome: 'hot desert' },
  { id: 929, name: 'antler pile', like: 12, radius: 0.55, height: 0, biome: 'cold desert, tundra' },
  { id: 930, name: 'frozen pool', like: 12, radius: 1.8, height: 0, biome: 'cold desert, tundra' },
  { id: 931, name: 'prayer-flag cairn', like: 12, radius: 1.35, height: 0, biome: 'alpine' },
  { id: 932, name: 'avalanche debris', like: 12, radius: 2.6, height: 0, biome: 'alpine' },
  { id: 933, name: 'lily-pad raft', like: 12, radius: 0.8, height: 0, biome: 'swamp' },
  { id: 934, name: 'drowned statue', like: 12, radius: 1.05, height: 0, biome: 'swamp' },
  { id: 935, name: "hag's stilt hut", like: 12, radius: 1.8, height: 0, biome: 'swamp' },
  { id: 936, name: 'warped stones', like: 12, radius: 1.35, height: 0, biome: 'blight' },
  { id: 937, name: 'petrified tree', like: 12, radius: 2.5, height: 0, biome: 'volcanic, ashland' },
  { id: 938, name: 'chest in the ice', like: 12, radius: 0.8, height: 0, biome: 'ice' },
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

/** Desert shrub, 3-5 ft: a scrubby grey-green bush, bare twigs splaying from the root through sparse leafy
 * clumps; look 3 with a few yellow flowers. */
export function desertShrub(g: Graphics, r: number, rnd: Rnd, v: number) {
  const greens = [
    [0x6e7a5a, 0x96a07a, 0xbcc49c],
    [0x74805e, 0x9ca682, 0xc0c8a2],
    [0x6a7664, 0x929c88, 0xb8c0ac],
    [0x727c58, 0x9aa47a, 0xbec69a],
  ][v];
  const R = r * 0.84;
  soft(g, blob(R * 0.12, R * 0.14, R * 0.8, 10, 0.3, rnd), 0.2);
  // Twigs.
  const n = 6 + Math.floor(rnd() * 3);
  const tips: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd() * 0.6;
    const L = R * (0.7 + 0.3 * rnd());
    const [x, y] = [Math.cos(a) * L, Math.sin(a) * L];
    tips.push([x, y]);
    g.moveTo(0, 0).quadraticCurveTo(Math.cos(a + 0.3) * L * 0.5, Math.sin(a + 0.3) * L * 0.5, x, y).stroke({ width: Math.max(1.6, R * 0.06), color: 0x5a4632, cap: 'round' });
    g.moveTo(x * 0.6, y * 0.6).lineTo(x * 0.6 + Math.cos(a - 0.8) * L * 0.3, y * 0.6 + Math.sin(a - 0.8) * L * 0.3).stroke({ width: 1.1, color: 0x4a3a2a, cap: 'round' });
  }
  // Leafy clumps, sparse: on about half the twigs and the middle.
  // Small leaves in sparse sprigs along the twigs, the twigs showing between them.
  const clumps: number[][] = [];
  for (const [tx, ty] of tips) for (const t of [0.4, 0.65, 0.88]) if (rnd() < 0.8) clumps.push([tx * t + (rnd() - 0.5) * R * 0.1, ty * t + (rnd() - 0.5) * R * 0.1, R * (0.09 + 0.04 * rnd())]);
  for (const [x, y, s] of clumps) g.poly(blob(x, y, s, 6, 0.45, rnd)).fill(shade(greens[1], 1 + 0.1 * lit(Math.atan2(y, x)))).stroke({ width: 1, color: shade(greens[0], 0.6), join: 'round' });
  for (const [x, y, s] of clumps) g.circle(x - s * 0.25, y - s * 0.25, s * 0.4).fill({ color: greens[2], alpha: 0.8 });
  if (v === 3) for (let i = 0; i < 5; i++) {
    const [x, y, s] = clumps[i % clumps.length];
    g.circle(x + (rnd() - 0.5) * s, y + (rnd() - 0.5) * s, Math.max(1.6, R * 0.06)).fill(0xd8b040).stroke({ width: 1, color: INK });
  }
}

// --- Cold desert and tundra -------------------------------------------------------------------------------

const ANTLER = [
  [0x8a7454, 0xc8b48e, 0xeadcbc],
  [0x806a4e, 0xbca784, 0xe2d2b2],
  [0x8e7856, 0xceba94, 0xeee2c4],
  [0x84704f, 0xc2ae88, 0xe6d8b8],
];

/** Antler pile, 4-6 ft: shed antlers heaped crosswise, each a curved beam with its tines (a palmate moose
 * antler among them on looks 1 and 3). */
export function antlerPile(g: Graphics, r: number, rnd: Rnd, v: number) {
  const e = ANTLER[v];
  const R = r * 0.84;
  soft(g, blob(R * 0.1, R * 0.12, R * 0.7, 12, 0.25, rnd), 0.2);
  const n = 4 + (v % 2) + Math.floor(rnd() * 2);
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU;
    const d = R * 0.22 * Math.sqrt(rnd());
    const [cx, cy] = [Math.cos(a) * d, Math.sin(a) * d];
    const rot = rnd() * TAU;
    const { at } = turner(rot);
    const L = R * (1.05 + 0.25 * rnd());
    const w = R * 0.1;
    const pt = (t: number): [number, number] => {
      const [x, y] = at(-L * 0.5 + L * t, L * 0.28 * Math.sin(t * Math.PI));
      return [cx + x, cy + y];
    };
    const tone = (k: number) => [e[0], shade(e[1], k), shade(e[2], k)];
    const k = 0.92 + 0.16 * rnd();
    if (v % 2 === 1 && i === n - 1) {
      // A palmate antler: a broad paddle off a short beam, its edge fingered.
      const [x0, y0] = pt(0);
      const [x1, y1] = pt(0.75);
      limb(g, [x0, y0, ...pt(0.3), ...pt(0.45)], w * 1.2, tone(k));
      const pad: number[] = [];
      const m = 9;
      for (let j = 0; j < m; j++) {
        const b = rot + (j / m) * TAU;
        const rr = L * (j % 2 ? 0.22 : 0.3) * (j < m / 2 ? 1 : 0.7);
        pad.push(x1 + Math.cos(b) * rr * 0.9, y1 + Math.sin(b) * rr * 0.6);
      }
      smooth(g, pad);
      g.fill(tone(k)[1]).stroke({ width: LINE, color: INK, join: 'round' });
      g.circle(x1 - L * 0.06, y1 - L * 0.06, L * 0.1).fill({ color: tone(k)[2], alpha: 0.8 });
      continue;
    }
    // The beam, then tines off its outer side.
    limb(g, [...pt(0), ...pt(0.5), ...pt(1)], w, tone(k));
    g.circle(...pt(0), w * 0.9).fill(e[0]).stroke({ width: LINE, color: INK });
    for (const t of [0.25, 0.5, 0.75]) {
      if (rnd() < 0.15) continue;
      const [x, y] = pt(t);
      const [nx, ny] = at(0.2 + (rnd() - 0.5) * 0.4, 1);
      const tl = L * (0.26 + 0.12 * rnd());
      // A tine: tapering to a point, bowed forward along the beam.
      const [fx, fy] = at(1, 0);
      const [tx, ty] = [x + nx * tl + fx * tl * 0.25, y + ny * tl + fy * tl * 0.25];
      const [mx, my] = [x + nx * tl * 0.55, y + ny * tl * 0.55];
      const hw = w * 0.42;
      g.moveTo(x - fx * hw, y - fy * hw).quadraticCurveTo(mx - fx * hw * 0.8, my - fy * hw * 0.8, tx, ty).quadraticCurveTo(mx + fx * hw * 0.8, my + fy * hw * 0.8, x + fx * hw, y + fy * hw).closePath();
      g.fill(tone(k)[1]).stroke({ width: LINE * 0.8, color: INK, join: 'round' });
      g.moveTo(mx - fx * hw * 0.3, my - fy * hw * 0.3).lineTo(tx, ty).stroke({ width: 1.2, color: tone(k)[2], cap: 'round' });
    }
  }
}

/** Frozen pool, 15-20 ft: pale blue ice deeper toward the middle under a snowy rim, white cracks running from a
 * break with their shadowed sides; look 1 with a hole broken through, look 2 snow blown over the ice, look 3
 * frozen reeds standing in the edge. */
export function frozenPool(g: Graphics, r: number, rnd: Rnd, v: number) {
  const [p1, p2] = [rnd() * TAU, rnd() * TAU];
  const R = (a: number) => r * 0.66 * (1 + 0.12 * Math.cos(2 * (a - p1)) + 0.06 * Math.sin(3 * a + p2));
  const Rs = (a: number) => (R(a) + r * 0.2) * (1 + 0.06 * Math.sin(5 * a + p2) + 0.04 * Math.sin(9 * a + p1));
  // The snowy rim: drifted snow, blue-grey on its SE (away from the light), soft-edged.
  soft(g, around(48, (a) => Rs(a) * 1.06), 0.12, 0x46586a);
  smooth(g, around(48, Rs));
  g.fill(0xdde6ec).stroke({ width: LINE, color: 0x6a7e8e, join: 'round' });
  smooth(g, around(48, (a) => Rs(a) * 0.95).map((p) => p - r * 0.03));
  g.fill(0xf2f6f8);
  // The ice.
  const ice = around(64, R);
  g.poly(ice).fill(0x9ac8da);
  g.poly(around(48, (a) => R(a) * 0.7).map((p) => p + r * 0.03)).fill({ color: 0x6aa4c0, alpha: 0.5 });
  g.poly(around(36, (a) => R(a) * 0.38).map((p) => p + r * 0.05)).fill({ color: 0x4e88a8, alpha: 0.4 });
  // The rim's shadow on the ice along its NW, and a pale sheen streak.
  const cres: number[] = [];
  const [a0, a1] = [Math.PI * 0.62, Math.PI * 1.88];
  for (let i = 0; i <= 20; i++) {
    const a = a0 + ((a1 - a0) * i) / 20;
    cres.push(Math.cos(a) * R(a), Math.sin(a) * R(a));
  }
  for (let i = 20; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / 20;
    const k = R(a) - r * 0.09 * Math.sin(((a - a0) / (a1 - a0)) * Math.PI);
    cres.push(Math.cos(a) * k, Math.sin(a) * k);
  }
  g.poly(cres).fill({ color: 0x5a8aa8, alpha: 0.35 });
  g.moveTo(-r * 0.3, r * 0.05).quadraticCurveTo(-r * 0.05, -r * 0.18, r * 0.25, -r * 0.2).stroke({ width: r * 0.05, color: 0xe6f4fa, alpha: 0.5, cap: 'round' });
  // Cracks from a break: branching lines, a dark shadow side under a white line.
  const [bx, by] = [Math.cos(p2) * r * 0.18, Math.sin(p2) * r * 0.18];
  const cracks: number[][] = [];
  const arms = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * TAU + rnd() * 0.6;
    let [x, y] = [bx, by];
    const line = [x, y];
    const steps = 3 + Math.floor(rnd() * 2);
    for (let s = 0; s < steps; s++) {
      const b = a + (rnd() - 0.5) * 0.7;
      x += Math.cos(b) * r * 0.14;
      y += Math.sin(b) * r * 0.14;
      if (Math.hypot(x, y) > R(Math.atan2(y, x)) * 0.97) break;
      line.push(x, y);
      if (rnd() < 0.4) {
        const c = b + (rnd() < 0.5 ? 1 : -1) * (0.6 + 0.5 * rnd());
        cracks.push([x, y, x + Math.cos(c) * r * 0.1, y + Math.sin(c) * r * 0.1]);
      }
    }
    cracks.push(line);
  }
  // A ring crack round the break.
  const ring: number[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = p1 + (i / 10) * TAU * 0.8;
    ring.push(bx + Math.cos(a) * r * 0.12 * (0.9 + 0.2 * rnd()), by + Math.sin(a) * r * 0.12 * (0.9 + 0.2 * rnd()));
  }
  cracks.push(ring);
  for (const [w, color, o, alpha] of [
    [2.4, 0x3e6e8a, 1, 0.6],
    [1.6, 0xf6fbff, 0, 0.95],
  ]) {
    for (const c of cracks) {
      g.moveTo(c[0] + o, c[1] + o);
      for (let i = 2; i < c.length; i += 2) g.lineTo(c[i] + o, c[i + 1] + o);
    }
    g.stroke({ width: w, color, alpha, cap: 'round', join: 'round' });
  }
  if (v === 1) {
    // A hole through to dark water at the break, floes tilted round it.
    const hole = blob(bx, by, r * 0.1, 9, 0.3, rnd);
    g.poly(hole).fill(0x1e3e52).stroke({ width: LINE, color: 0x2e4e62, join: 'round' });
    for (let i = 0; i < 4; i++) {
      const a = rnd() * TAU;
      const fl = blob(bx + Math.cos(a) * r * 0.15, by + Math.sin(a) * r * 0.15, r * 0.05, 6, 0.3, rnd);
      g.poly(fl).fill(0xc4e2ee).stroke({ width: 1.4, color: 0x4e7e98, join: 'round' });
    }
  }
  if (v === 2) {
    for (let i = 0; i < 4; i++) {
      const a = p1 + Math.PI + (rnd() - 0.5) * 1.6;
      const d = R(a) * (0.55 + 0.3 * rnd());
      smooth(g, oval(Math.cos(a) * d, Math.sin(a) * d, r * (0.12 + 0.06 * rnd()), r * 0.05, a + Math.PI / 2 + 0.3, 10));
      g.fill({ color: 0xf2f6f8, alpha: 0.9 });
    }
  }
  g.poly(ice).stroke({ width: 2, color: 0x4e7e98, join: 'round' });
  if (v === 3) {
    for (let i = 0; i < 3; i++) {
      const a = p2 + 1.2 + i * 0.9;
      const [x, y] = [Math.cos(a) * R(a) * 0.95, Math.sin(a) * R(a) * 0.95];
      // Frozen reed stems: short straw strokes splaying from the clump, rimed.
      for (let j = 0; j < 7; j++) {
        const b = rnd() * TAU;
        const l = r * (0.06 + 0.08 * rnd());
        g.moveTo(x, y).lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l);
      }
      g.stroke({ width: 1.8, color: 0x8a7a4a, cap: 'round' });
      g.circle(x, y, r * 0.025).fill(0x6a5a36);
      for (let j = 0; j < 4; j++) g.circle(x + (rnd() - 0.5) * r * 0.16, y + (rnd() - 0.5) * r * 0.16, r * 0.015).fill(0xf6fbff);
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

const THATCH = [
  [0x4e4628, 0x6e6438, 0x908450],
  [0x544a2c, 0x76683c, 0x988a56],
  [0x484a2c, 0x666a3c, 0x868a54],
  [0x56442a, 0x7a603a, 0x9e8252],
];
const PLANK = [0x4a3422, 0x6a4c32, 0x8a6a48];

/** Hag's stilt hut, 12-16 ft: from straight above, a shaggy round thatched roof with a smoking hole over a ring
 * of plank deck, the stilts' tops at the deck's edge, a plank walk going off one side; look 1 with skulls on
 * the stilt tops, look 2 a cauldron on the deck, look 3 a crooked patched roof. */
export function stiltHut(g: Graphics, r: number, rnd: Rnd, v: number) {
  const e = THATCH[v];
  const a0 = rnd() * TAU;
  const Rd = r * 0.62;
  const Rr = r * 0.47;
  // The plank walk, off toward `a0` to the frame's edge, then the deck's shadow on the water.
  const { at, P } = turner(a0);
  soft(g, blob(r * 0.12, r * 0.14, Rd * 1.08, 16, 0.08, rnd), 0.3, 0x14201a);
  const walk = P([Rd * 0.8, -FT * 0.9, r * 0.98, -FT * 0.75, r * 0.98, FT * 0.85, Rd * 0.8, FT * 0.9]);
  g.poly(walk.map((p) => p + r * 0.05)).fill({ color: 0x14201a, alpha: 0.25 });
  g.poly(walk).fill(PLANK[1]).stroke({ width: LINE, color: INK, join: 'round' });
  for (let x = Rd * 0.85; x < r * 0.97; x += FT * 0.75) {
    const q = P([x, -FT * 0.9, x, FT * 0.9]);
    g.moveTo(q[0], q[1]).lineTo(q[2], q[3]);
  }
  g.stroke({ width: THIN, color: INK, alpha: 0.8 });
  for (const k of [-1, 1]) g.circle(...at(r * 0.92, k * FT * 1.05), FT * 0.28).fill(PLANK[0]).stroke({ width: THIN, color: INK });
  // The deck ring: planks laid radially, alternate tones, lit on the NW.
  g.circle(0, 0, Rd + OUT).fill(INK);
  const planks = 28;
  for (let i = 0; i < planks; i++) {
    const [b0, b1] = [(i / planks) * TAU, ((i + 1) / planks) * TAU];
    const L = Rd * (0.97 + 0.03 * rnd());
    const tone = shade(PLANK[1 + (i % 2)], 0.86 + 0.08 * lit((b0 + b1) / 2) + 0.06 * rnd());
    g.poly([Math.cos(b0) * Rr * 0.9, Math.sin(b0) * Rr * 0.9, Math.cos(b0) * L, Math.sin(b0) * L, Math.cos(b1) * L, Math.sin(b1) * L, Math.cos(b1) * Rr * 0.9, Math.sin(b1) * Rr * 0.9]).fill(tone);
    g.moveTo(Math.cos(b0) * Rr, Math.sin(b0) * Rr).lineTo(Math.cos(b0) * L, Math.sin(b0) * L);
  }
  g.stroke({ width: THIN, color: PLANK[0], alpha: 0.9 });
  // The stilts' tops at the deck's edge.
  const stilts = 8;
  for (let i = 0; i < stilts; i++) {
    const b = a0 + ((i + 0.5) / stilts) * TAU;
    const [x, y] = [Math.cos(b) * Rd * 1.02, Math.sin(b) * Rd * 1.02];
    g.circle(x, y, FT * 0.32).fill(0x5a4430).stroke({ width: LINE * 0.8, color: INK });
    g.circle(x - FT * 0.08, y - FT * 0.08, FT * 0.14).fill(0x8a6e4e);
    if (v === 1 && i % 3 === 0) {
      g.circle(x, y, FT * 0.3).fill(BONE[1]).stroke({ width: THIN, color: INK });
      for (const k of [-1, 1]) g.circle(x + k * FT * 0.1, y + FT * 0.04, FT * 0.07).fill(0x3a3226);
    }
  }
  if (v === 2) {
    // A cauldron on the deck by the door.
    const [x, y] = at(Rd * 0.6, -Rd * 0.42);
    g.circle(x, y, FT * 0.75).fill(0x2a2a2a).stroke({ width: LINE, color: INK });
    g.circle(x, y, FT * 0.55).fill(0x4e6a2a);
    g.circle(x - FT * 0.15, y - FT * 0.15, FT * 0.18).fill({ color: 0x8aa84a, alpha: 0.8 });
  }
  // The roof: shaggy thatch, its edge ragged, strokes running in toward the smoke hole, lit on the NW.
  const ragged: number[] = [];
  const m = 44;
  const lop = v === 3 ? 0.08 : 0;
  for (let i = 0; i < m; i++) {
    const b = (i / m) * TAU;
    const k = (i % 2 ? 1.04 : 0.95) * (1 + (rnd() - 0.5) * 0.06) * (1 + lop * Math.cos(b - a0 - 2));
    ragged.push(Math.cos(b) * Rr * k, Math.sin(b) * Rr * k);
  }
  g.poly(ragged.map((p) => p + r * 0.06)).fill({ color: SHADE, alpha: 0.35 });
  g.poly(ragged).fill(e[0]).stroke({ width: OUT, color: INK, join: 'round' });
  g.poly(ragged.map((p) => p * 0.88 - Rr * 0.05)).fill(e[1]);
  g.circle(-Rr * 0.3, -Rr * 0.3, Rr * 0.38).fill({ color: e[2], alpha: 0.55 });
  const [hx, hy] = [Rr * 0.12, -Rr * 0.08];
  for (let i = 0; i < 60; i++) {
    const b = rnd() * TAU;
    const d0 = Rr * (0.3 + 0.6 * rnd());
    const d1 = d0 + Rr * (0.12 + 0.1 * rnd());
    g.moveTo(hx + Math.cos(b) * d0, hy + Math.sin(b) * d0).lineTo(Math.cos(b) * Math.min(d1, Rr * 0.95), Math.sin(b) * Math.min(d1, Rr * 0.95));
  }
  g.stroke({ width: 1.2, color: e[0], alpha: 0.7, cap: 'round' });
  for (let i = 0; i < 30; i++) {
    const b = rnd() * TAU;
    const d0 = Rr * (0.3 + 0.55 * rnd());
    g.moveTo(Math.cos(b) * d0, Math.sin(b) * d0).lineTo(Math.cos(b) * (d0 + Rr * 0.1), Math.sin(b) * (d0 + Rr * 0.1));
  }
  g.stroke({ width: 1.1, color: e[2], alpha: 0.6, cap: 'round' });
  if (v === 3) for (let i = 0; i < 3; i++) {
    const b = rnd() * TAU;
    const d = Rr * (0.4 + 0.3 * rnd());
    g.poly(blob(Math.cos(b) * d, Math.sin(b) * d, Rr * 0.14, 7, 0.3, rnd)).fill(MOSS[1]).stroke({ width: THIN, color: INK });
  }
  // Moss tufts on the roof; the smoke hole and a curl of smoke drifting SE.
  for (let i = 0; i < 4; i++) {
    const b = rnd() * TAU;
    g.circle(Math.cos(b) * Rr * 0.7, Math.sin(b) * Rr * 0.7, Rr * 0.07).fill({ color: MOSS[i % 3], alpha: 0.8 });
  }
  g.circle(hx, hy, Rr * 0.22).fill(e[0]).stroke({ width: LINE, color: INK });
  g.circle(hx, hy, Rr * 0.14).fill(0x1a1410);
  for (let i = 0; i < 4; i++) g.circle(hx + Rr * (0.1 + i * 0.16), hy + Rr * (0.06 + i * 0.14), Rr * (0.1 + i * 0.05)).fill({ color: 0xb8b4a8, alpha: 0.4 - i * 0.08 });
}

// --- Blight -----------------------------------------------------------------------------------------------

const WARP = [
  [0x4a4252, 0x6e6478, 0x948aa0],
  [0x4a4a44, 0x706e64, 0x969286],
  [0x464850, 0x6a6c74, 0x90929a],
  [0x504444, 0x766666, 0x9a8a88],
];

/** Warped stones, 10-15 ft: standing stones bent and leaning unnaturally, seen from above as their crooked
 * lengths ending in their tops, each with a long dark shadow, a sickly tint on the ground between them; look 3
 * with one fallen. */
export function warpedStones(g: Graphics, r: number, rnd: Rnd, v: number) {
  const e = WARP[v];
  const ph = rnd() * TAU;
  // The sickly ground.
  g.poly(blob(0, 0, r * 0.7, 14, 0.3, rnd)).fill({ color: 0x8a9a3a, alpha: 0.22 });
  g.poly(blob(r * 0.05, 0, r * 0.42, 12, 0.35, rnd)).fill({ color: 0x6a4a6a, alpha: 0.2 });
  for (let i = 0; i < 6; i++) {
    const a = rnd() * TAU;
    const d = r * 0.55 * rnd();
    g.poly(blob(Math.cos(a) * d, Math.sin(a) * d, r * 0.06, 7, 0.4, rnd)).fill({ color: 0x9aa848, alpha: 0.3 });
  }
  const n = 4 + (v % 2);
  // Each stone a slab, its top a bowed hook, leaning off its foot and twisted as it rises: seen from above, the
  // slab swept from its foot to its top, the top lit.
  const stones: { x: number; y: number; rot: number; lean: number; len: number; th: number; bend: number; twist: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = ph + ((i + (rnd() - 0.5) * 0.5) / n) * TAU;
    const d = r * (0.46 + 0.1 * rnd());
    stones.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, rot: a + Math.PI / 2 + (rnd() - 0.5) * 0.8, lean: a + Math.PI + (rnd() - 0.5) * 2, len: r * (0.4 + 0.1 * rnd()), th: r * (0.13 + 0.03 * rnd()), bend: (rnd() < 0.5 ? -1 : 1) * (0.25 + 0.2 * rnd()), twist: (rnd() - 0.5) * 1.2 });
  }
  /** The slab's outline at (x, y) turned `rot`: a bowed, tapering hook, `k` its size. */
  const slab = (st: (typeof stones)[0], x: number, y: number, rot: number, k: number) => {
    const [c, sn] = [Math.cos(rot), Math.sin(rot)];
    const top: number[] = [];
    const bot: number[] = [];
    for (let j = 0; j <= 8; j++) {
      const t = j / 8 - 0.5;
      const along = t * st.len * k;
      const bow = st.bend * st.len * k * (0.25 - t * t) * 2 + st.bend * st.len * k * t * t * t * 2;
      const hw = (st.th * k * (1 - 0.55 * Math.abs(t * 2) ** 1.5)) / 2;
      top.push(x + c * along - sn * (bow - hw), y + sn * along + c * (bow - hw));
      bot.unshift(x + c * along - sn * (bow + hw), y + sn * along + c * (bow + hw));
    }
    return top.concat(bot);
  };
  const STEPS = 5;
  const sweep = (st: (typeof stones)[0]) => {
    const out: number[][] = [];
    const lean = r * 0.2;
    for (let j = 0; j <= STEPS; j++) {
      const t = j / STEPS;
      out.push(slab(st, st.x + Math.cos(st.lean) * lean * t, st.y + Math.sin(st.lean) * lean * t, st.rot + st.twist * t, 1 - 0.2 * t));
    }
    return out;
  };
  // Shadows: long, curving, to the SE, off the foot.
  for (const st of stones) {
    const [ex, ey] = [st.x + r * 0.42, st.y + r * 0.42];
    const bow = st.bend * r * 0.3;
    g.moveTo(st.x, st.y).quadraticCurveTo(st.x + r * 0.21 + bow, st.y + r * 0.21 - bow, ex, ey).stroke({ width: st.len * 0.45, color: 0x1a1420, alpha: 0.32, cap: 'round' });
    g.moveTo(st.x, st.y).quadraticCurveTo(st.x + r * 0.21 + bow, st.y + r * 0.21 - bow, ex - r * 0.06, ey - r * 0.06).stroke({ width: st.len * 0.7, color: 0x1a1420, alpha: 0.12, cap: 'round' });
  }
  stones.sort((p, q) => p.y - q.y);
  for (const st of stones) {
    const sw = sweep(st);
    for (const q of sw) g.poly(q).stroke({ width: OUT * 1.6, color: INK, join: 'round' });
    for (const q of sw) g.poly(q).fill(e[0]);
    const top = sw[STEPS];
    g.poly(top).fill(e[1]).stroke({ width: LINE, color: INK, join: 'round' });
    let [cx, cy] = [0, 0];
    for (let j = 0; j < top.length; j += 2) [cx, cy] = [cx + top[j], cy + top[j + 1]];
    [cx, cy] = [cx / (top.length / 2), cy / (top.length / 2)];
    g.poly(top.map((p, j) => (j % 2 ? cy : cx) + (p - (j % 2 ? cy : cx)) * 0.62 - st.th * 0.12)).fill(e[2]);
    // A sickly lichen blotch on the top.
    g.poly(blob(cx + st.th * 0.2, cy + st.th * 0.1, st.th * 0.22, 6, 0.4, rnd)).fill({ color: 0x8a9a44, alpha: 0.8 });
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
