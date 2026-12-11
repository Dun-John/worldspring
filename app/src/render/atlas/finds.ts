// Biome dressing, art batch 2a (proposed 2026-12-11, for the user's approval in `?gallery=1&items=finds2a` before
// the generator places them): the rare finds of the forests, rainforest, jungle, grassland and savanna.
// Gallery ids in `PROPOSED_FINDS` until they have kinds of their own.
import { Graphics } from 'pixi.js';
import { INK, blob, oval, shade } from './common';
import { FT, LINE, OUT } from '../pen';
import { drawLimbs, leaf, lit, tuft } from './plants';
import { featherFrond } from './dressing';
import { STONE, stone } from './stones';
import { footGrass } from './street';
import { around, smooth, water } from './water';

type Rnd = () => number;
const TAU = Math.PI * 2;
/** Ground shadows: a dark earth tone, never black. */
const SHADE = 0x2a2416;
/** Bleached bone: dark, mid, light. */
const BONE = [0xb4a888, 0xdcd3ba, 0xf4efe0];

/** Batch 2a's drawings as gallery-only kinds: `like` is the catalog kind whose info the gallery copies (a
 * flat thing copies the boulder with no height, so it casts no drop shadow), `biome` its row. */
export const PROPOSED_FINDS: readonly { id: number; name: string; like: number; radius: number; height: number; biome: string }[] = [
  { id: 911, name: 'fairy ring', like: 12, radius: 1.4, height: 0, biome: 'temperate forest' },
  { id: 912, name: 'hollow giant oak', like: 1, radius: 3.7, height: 60, biome: 'temperate forest' },
  { id: 913, name: "hunter's hide", like: 12, radius: 0.72, height: 5, biome: 'temperate forest' },
  { id: 914, name: 'mossy nurse log', like: 12, radius: 3, height: 0, biome: 'rainforest' },
  { id: 915, name: 'mossy boulder', like: 12, radius: 1.1, height: 7, biome: 'rainforest' },
  { id: 916, name: 'stone idol head', like: 12, radius: 1.3, height: 0, biome: 'jungle' },
  { id: 917, name: 'corpse flower', like: 12, radius: 0.48, height: 0, biome: 'jungle' },
  { id: 918, name: 'rabbit warren', like: 12, radius: 1.5, height: 0, biome: 'grassland' },
  { id: 919, name: 'ancient oak', like: 1, radius: 4.4, height: 70, biome: 'grassland' },
  { id: 922, name: 'termite mound', like: 12, radius: 0.85, height: 9, biome: 'savanna' },
  { id: 923, name: 'watering hole', like: 12, radius: 2.5, height: 0, biome: 'savanna' },
  { id: 924, name: 'beast skeleton', like: 12, radius: 1.8, height: 0, biome: 'savanna' },
];

/** How far apart two angles are (0 to pi). */
const adiff = (a: number, b: number) => Math.abs(((((a - b) % TAU) + TAU * 1.5) % TAU) - Math.PI);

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

/** Leafy lobes in the round `canopy()` manner (ink rim, dark base, a mid tone toward the light, a light spot
 * and flecks); lobes facing away from the light a little darker, so the crown reads as a dome. */
function crown(g: Graphics, parts: number[][], colors: readonly number[], rnd: Rnd, flecks: number, R: number) {
  const [dark, mid, light] = colors;
  for (const [x, y, rr] of parts) g.circle(x, y, rr + OUT).fill(INK);
  for (const [x, y, rr] of parts) g.circle(x, y, rr).fill(dark);
  for (const [x, y, rr] of parts) g.circle(x - rr * 0.18, y - rr * 0.18, rr * 0.78).fill(shade(mid, 1 + 0.1 * lit(Math.atan2(y, x)) * Math.min(1, Math.hypot(x, y) / R)));
  for (const [x, y, rr] of parts) g.circle(x - rr * 0.34, y - rr * 0.34, rr * 0.42).fill({ color: light, alpha: 0.9 });
  for (let i = 0; i < flecks; i++) {
    const [x, y, rr] = parts[Math.floor(rnd() * parts.length)];
    const [a, d] = [rnd() * TAU, rr * 0.6 * rnd()];
    g.circle(x + Math.cos(a) * d - rr * 0.15, y + Math.sin(a) * d - rr * 0.15, rr * 0.11).fill({ color: shade(light, 1.2), alpha: 0.7 });
  }
}

// --- Temperate forest -------------------------------------------------------------------------------------

/** Fairy ring: a ring 11 ft across of small pale caps in clusters on a band of lusher, darker grass, the grass
 * inside paler; the caps in cream, tan, white or buff by look; look 2's ring broken on one side. */
export function fairyRing(g: Graphics, r: number, rnd: Rnd, v: number) {
  const [body, top] = [
    [0xd6c8a6, 0xf0e8d4],
    [0xb89a70, 0xdcc49a],
    [0xdcd6c8, 0xf8f6ee],
    [0xc2a87e, 0xe4d0a6],
  ][v];
  const R = r * 0.74;
  const ph = rnd() * TAU;
  g.circle(0, 0, R * 0.84).fill({ color: 0xd8cc80, alpha: 0.1 });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU + rnd() * 0.2;
    const d = R * (0.96 + 0.1 * rnd());
    g.circle(Math.cos(a) * d, Math.sin(a) * d, r * (0.1 + 0.06 * rnd())).fill({ color: 0x24401a, alpha: 0.13 });
  }
  const n = 10 + Math.floor(rnd() * 3);
  const caps: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = ph + ((i + (rnd() - 0.5) * 0.5) / n) * TAU;
    if (v === 2 && adiff(a, ph) < 0.9) continue;
    const k = 1 + Math.floor(rnd() * 3);
    for (let j = 0; j < k; j++) {
      const d = R * (0.95 + 0.12 * (rnd() - 0.5));
      const b = a + (rnd() - 0.5) * 0.12;
      caps.push([Math.cos(b) * d, Math.sin(b) * d, FT * (0.32 + 0.22 * rnd())]);
    }
  }
  caps.sort((p, q) => p[2] - q[2]);
  for (const [x, y, s] of caps) g.circle(x + s * 0.35, y + s * 0.4, s * 1.1).fill({ color: SHADE, alpha: 0.2 });
  for (const [x, y, s] of caps) {
    g.circle(x, y, s).fill(body).stroke({ width: LINE, color: INK });
    g.circle(x - s * 0.22, y - s * 0.22, s * 0.58).fill(top);
    g.circle(x, y, s * 0.16).fill(shade(body, 0.8));
  }
}

/** Hollow giant oak: an old broadleaf 37 ft across, its crown split by a V from the middle out to one side,
 * the V floored with pale dead wood and litter; at its point the big broken trunk top, splintered round a dark
 * hollow, and bare dead limbs, grey with age, reaching out along the V; the crown in old, dark oak greens. */
export function hollowOak(g: Graphics, r: number, rnd: Rnd, v: number) {
  const colors = [
    [0x2c4220, 0x46602a, 0x6e8a3a],
    [0x30461f, 0x4e682c, 0x7a9442],
    [0x384420, 0x5a6a2a, 0x8a9644],
    [0x2a4026, 0x425e34, 0x68884a],
  ][v];
  const gap = rnd() * TAU;
  const gw = 0.42 + 0.08 * (v % 2) + 0.06 * rnd();
  const [gc, gs] = [Math.cos(gap), Math.sin(gap)];
  // The V's point, a little behind the middle; the split opens from it out to the rim.
  const tc = [-gc * r * 0.06, -gs * r * 0.06];
  /** The angle of (x, y) seen from the V's point, from the split's line. */
  const off = (x: number, y: number) => adiff(Math.atan2(y - tc[1], x - tc[0]), gap);
  soft(g, blob(r * 0.06, r * 0.08, r * 0.9, 18, 0.1, rnd), 0.22);
  const parts: number[][] = [];
  const outer = 12;
  for (let i = 0; i < outer; i++) {
    const a = gap + ((i + 0.5 + (rnd() - 0.5) * 0.4) / outer) * TAU;
    const [x, y, rr] = [Math.cos(a) * r * (0.55 + 0.05 * rnd()), Math.sin(a) * r * (0.55 + 0.05 * rnd()), r * (0.3 + 0.06 * rnd())];
    if (off(x, y) < gw + rr / (r * 0.6)) continue;
    parts.push([x, y, rr]);
  }
  for (let i = 0; i < 6; i++) {
    const a = gap + ((i + 0.5) / 6) * TAU + (rnd() - 0.5) * 0.3;
    const [x, y, rr] = [Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3, r * (0.26 + 0.04 * rnd())];
    if (off(x, y) < gw + rr / (r * 0.3)) continue;
    parts.push([x, y, rr]);
  }
  // The V's floor: pale, dead wood and litter under the crown's edges and the limbs, its far end rounded off.
  const vee = [tc[0], tc[1]];
  for (let k = -4; k <= 4; k++) {
    const a = gap + (k / 4) * (gw + 0.16);
    const d = r * (0.8 - 0.1 * (k / 4) ** 2 + 0.04 * rnd());
    vee.push(Math.cos(a) * d, Math.sin(a) * d);
  }
  const deadWood = [0x6a6254, 0x9e9480, 0xc8bea6];
  smooth(g, vee);
  g.fill(deadWood[1]).stroke({ width: LINE, color: deadWood[0], join: 'round' });
  smooth(g, vee.map((p, i) => (i % 2 ? tc[1] + (p - tc[1]) * 0.8 : tc[0] + (p - tc[0]) * 0.8) - r * 0.025));
  g.fill({ color: deadWood[2], alpha: 0.75 });
  for (let i = 0; i < 14; i++) {
    const a = gap + (rnd() - 0.5) * 1.6 * gw;
    const d = r * (0.25 + 0.55 * rnd());
    const t = rnd() * TAU;
    const [x, y] = [tc[0] + Math.cos(a) * d, tc[1] + Math.sin(a) * d];
    g.moveTo(x, y).lineTo(x + Math.cos(t) * r * 0.06, y + Math.sin(t) * r * 0.06);
  }
  g.stroke({ width: LINE * 0.75, color: deadWood[0], cap: 'round' });
  crown(g, parts, colors, rnd, 22, r);
  // The dead limbs: grey, forked, out along the V from the trunk top.
  const bark = [0x4a3a2a, 0x76604a, 0xa08a6c];
  const dead = [0x5e564c, 0x928878, 0xc4baa8];
  const segs: number[][] = [];
  const limbs = 2 + (v === 3 ? 1 : 0);
  for (let i = 0; i < limbs; i++) {
    let a = gap + (i - (limbs - 1) / 2) * gw * 0.7 + (rnd() - 0.5) * 0.15;
    let [x, y] = [tc[0] + Math.cos(a) * r * 0.2, tc[1] + Math.sin(a) * r * 0.2];
    let [len, w] = [r * 0.22, r * 0.05];
    for (let k = 0; k < 3; k++) {
      const [x2, y2] = [x + Math.cos(a) * len, y + Math.sin(a) * len];
      segs.push([x, y, x2, y2, w]);
      if (k > 0) segs.push([x2, y2, x2 + Math.cos(a + 0.7) * len * 0.5, y2 + Math.sin(a + 0.7) * len * 0.5, w * 0.5]);
      [x, y] = [x2, y2];
      a += (rnd() - 0.5) * 0.4;
      [len, w] = [len * 0.72, w * 0.65];
    }
  }
  drawLimbs(g, segs, dead, 2.5);
  // The trunk's broken top: a big ring of bark, splintered all round, round the dark hollow.
  const ts = r * 0.25;
  const rim: number[] = [];
  const nr = 22;
  const ph = rnd() * TAU;
  for (let i = 0; i < nr; i++) {
    const a = ph + (i / nr) * TAU;
    const d = ts * (i % 2 ? 0.86 + 0.1 * rnd() : 1 + 0.18 * rnd());
    rim.push(tc[0] + Math.cos(a) * d, tc[1] + Math.sin(a) * d);
  }
  g.poly(rim).fill(bark[1]).stroke({ width: OUT, color: INK, join: 'round' });
  g.poly(blob(tc[0] - ts * 0.12, tc[1] - ts * 0.12, ts * 0.74, 12, 0.2, rnd)).fill(bark[2]);
  const hole = blob(tc[0] + ts * 0.06, tc[1] + ts * 0.06, ts * 0.58, 11, 0.3, rnd);
  g.poly(hole).fill(0x1a120c).stroke({ width: LINE, color: INK, join: 'round' });
  g.poly(blob(tc[0] + ts * 0.16, tc[1] + ts * 0.16, ts * 0.32, 8, 0.3, rnd)).fill({ color: 0x3a2a1a, alpha: 0.9 });
  for (let i = 0; i < 7; i++) {
    const a = ph + (i / 7) * TAU + rnd() * 0.4;
    g.moveTo(tc[0] + Math.cos(a) * ts * 0.62, tc[1] + Math.sin(a) * ts * 0.62).lineTo(tc[0] + Math.cos(a) * ts * 0.95, tc[1] + Math.sin(a) * ts * 0.95);
  }
  g.stroke({ width: LINE * 0.75, color: bark[0], cap: 'round' });
}

/** A brush clump: a few twigs and leaves, green and brown. */
function brush(g: Graphics, x: number, y: number, s: number, rnd: Rnd, tones: readonly number[]) {
  for (let i = 0; i < 2; i++) {
    const a = rnd() * TAU;
    g.moveTo(x, y).lineTo(x + Math.cos(a) * s * 1.2, y + Math.sin(a) * s * 1.2).stroke({ width: LINE * 0.8, color: 0x4a3626, cap: 'round' });
  }
  for (let i = 0; i < 5; i++) {
    const a = rnd() * TAU;
    leaf(g, x, y, a, s * (0.7 + 0.4 * rnd()), s * 0.32, shade(tones[Math.floor(rnd() * tones.length)], 1 + 0.15 * lit(a)), 0.35, (rnd() - 0.5) * 0.3);
  }
}

/** Hunter's hide, about 7 ft: a low blind of bent poles with a hide stretched over it, stitched along its
 * seams, the poles' ends crossed above its top, brush piled round its foot and on it, a dark way in; look 2
 * a longer, lower dome thatched over with brush. */
export function hunterHide(g: Graphics, r: number, rnd: Rnd, v: number) {
  const hide = [0x9a7450, 0x84664a, 0xb08a5e, 0x7e6c52][v];
  const greens = v === 1 ? [0x8a6a3a, 0x6e7a3a, 0xa0803e] : [0x4e6e2e, 0x6a8a3a, 0x7e6a3a];
  const rot = rnd() * TAU;
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  const at = (u: number, w: number): [number, number] => [u * c - w * s, u * s + w * c];
  soft(g, oval(r * 0.08, r * 0.1, r * 0.8, r * 0.7, rot, 18), 0.22);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rnd() * 0.4;
    brush(g, Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.62, r * 0.2, rnd, greens);
  }
  // A dome: the hide over bent poles, its seams curving to the top, a way in on one side.
  const [rx, ry] = v === 2 ? [r * 0.66, r * 0.4] : [r * 0.56, r * 0.48];
  const body = oval(0, 0, rx, ry, rot, 20);
  g.poly(body).fill(shade(hide, 0.86)).stroke({ width: OUT, color: INK, join: 'round' });
  g.poly(oval(-r * 0.06, -r * 0.06, rx * 0.8, ry * 0.8, rot, 18)).fill(hide);
  g.poly(oval(-r * 0.15, -r * 0.15, rx * 0.36, ry * 0.36, rot, 14)).fill({ color: shade(hide, 1.18), alpha: 0.9 });
  const door = rot + Math.PI * (0.3 + 0.4 * rnd());
  const [dc, ds] = [Math.cos(door), Math.sin(door)];
  g.poly([dc * rx * 0.55 - ds * r * 0.14, ds * ry * 0.55 + dc * r * 0.14, dc * rx * 1.04 - ds * r * 0.2, ds * ry * 1.04 + dc * r * 0.2, dc * rx * 1.04 + ds * r * 0.2, ds * ry * 1.04 - dc * r * 0.2, dc * rx * 0.55 + ds * r * 0.14, ds * ry * 0.55 - dc * r * 0.14])
    .fill(0x2a2018)
    .stroke({ width: LINE, color: INK, join: 'round' });
  for (let i = 0; i < 4; i++) {
    const a = rot + (i / 4) * TAU + 0.4;
    g.moveTo(Math.cos(a) * rx * 0.95, Math.sin(a) * ry * 0.95).quadraticCurveTo(Math.cos(a + 0.5) * rx * 0.45, Math.sin(a + 0.5) * ry * 0.45, 0, 0);
  }
  g.stroke({ width: LINE * 0.75, color: shade(hide, 0.6), cap: 'round' });
  // The poles' ends crossed above the top.
  for (let i = 0; i < 4; i++) {
    const a = rot + (i / 4) * TAU + (rnd() - 0.5) * 0.3;
    const [x, y] = [Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2];
    g.moveTo(-x * 0.2, -y * 0.2).lineTo(x, y).stroke({ width: r * 0.05 + 2.5, color: INK, cap: 'round' });
    g.moveTo(-x * 0.2, -y * 0.2).lineTo(x, y).stroke({ width: r * 0.05, color: 0x8a6a44, cap: 'round' });
  }
  g.circle(0, 0, r * 0.05).fill(0x5a4430).stroke({ width: LINE * 0.8, color: INK });
  for (let i = 0; i < [2, 2, 6, 4][v]; i++) {
    const a = rnd() * TAU;
    const d = v === 2 ? 0.3 + 0.4 * rnd() : 0.55;
    brush(g, Math.cos(a) * rx * d, Math.sin(a) * ry * d, r * 0.15, rnd, greens);
  }
}

// --- Rainforest ---------------------------------------------------------------------------------------------

/** Moss: dark edge, a muted green, a lighter top toward the light. */
const MOSS = [0x2e4420, 0x4e6a2c, 0x6c883a, 0x8ea452];

/** A moss cushion of round lumps (x, y, size), one soft dark edge round them all, lit toward the NW. */
function mossLumps(g: Graphics, lumps: number[][], rnd: Rnd) {
  for (const [x, y, k] of lumps) g.circle(x, y, k + 1.8).fill(MOSS[0]);
  for (const [x, y, k] of lumps) g.circle(x, y, k).fill(MOSS[1]);
  for (const [x, y, k] of lumps) g.circle(x - k * 0.22, y - k * 0.26, k * 0.62).fill(MOSS[2]);
  for (const [x, y, k] of lumps) if (rnd() < 0.45) g.circle(x - k * 0.38, y - k * 0.42, k * 0.22).fill({ color: MOSS[3], alpha: 0.75 });
}

/** Mossy nurse log, about 28 ft: a huge fallen trunk thick with moss, its torn-up root plate at one end and a
 * broken, splintered (or rotten, hollow) end at the other, ferns, saplings and shelf fungi growing on it. */
export function nurseLog(g: Graphics, r: number, rnd: Rnd, v: number) {
  const bark = [
    [0x4a3424, 0x6e5034, 0x94704c],
    [0x463a2a, 0x6a5a40, 0x8e7c5a],
    [0x4e3628, 0x76563c, 0x9a7a58],
    [0x3e3224, 0x625238, 0x86744e],
  ][v];
  const x0 = -r * 0.66;
  const x1 = r * 0.84;
  const w = r * 0.2;
  const bend = (rnd() - 0.5) * w * 0.8;
  const mid = (t: number) => bend * Math.sin(Math.PI * t);
  const top: number[] = [];
  const bot: number[] = [];
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const h = w * (1.05 - 0.2 * t);
    top.push(x, mid(t) - h + (rnd() - 0.5) * w * 0.12);
    bot.push(x, mid(t) + h + (rnd() - 0.5) * w * 0.12);
  }
  const outline = [...top];
  // The far end: splintered (looks 0, 2) or a rotten hollow mouth (1, 3).
  const [ex, ey] = [x1, mid(1)];
  const h1 = w * 0.85;
  if (v % 2 === 0) for (let k = 1; k < 6; k++) outline.push(ex + (k % 2 ? w * (0.25 + 0.35 * rnd()) : 0), ey - h1 + (2 * h1 * k) / 6);
  for (let i = bot.length - 2; i >= 0; i -= 2) outline.push(bot[i], bot[i + 1]);
  soft(g, outline.map((p, i) => p + (i % 2 ? w * 0.35 : w * 0.2)), 0.25);
  g.poly(outline).fill(bark[0]).stroke({ width: OUT, color: INK, join: 'round' });
  const back: number[] = [];
  for (let i = bot.length - 2; i >= 0; i -= 2) back.push(bot[i], bot[i + 1] - w * 0.35);
  const inner = [...top.map((p, i) => (i % 2 ? p + w * 0.06 : p)), ...back];
  g.poly(inner).fill(bark[1]);
  if (v % 2 === 1) {
    g.poly(oval(ex - w * 0.05, ey, w * 0.3, h1 * 0.78, 0, 14)).fill(0x3a2a1c).stroke({ width: LINE, color: INK });
    g.poly(oval(ex - w * 0.18, ey + w * 0.05, w * 0.16, h1 * 0.55, 0, 12)).fill(0x1e160e);
  }
  // Bark ridges along the trunk.
  for (let i = 0; i < 9; i++) {
    const x = x0 + (x1 - x0) * (0.1 + 0.8 * rnd());
    const t = (x - x0) / (x1 - x0);
    const y = mid(t) + (rnd() - 0.5) * w * 1.2;
    g.moveTo(x, y).lineTo(x + w * (0.6 + 0.6 * rnd()), y + (rnd() - 0.5) * 2);
  }
  g.stroke({ width: LINE * 0.75, color: bark[0], cap: 'round' });
  // The root plate: a wall of earth and torn roots standing across the near end, its pit before it.
  const px = x0 - w * 0.25;
  g.poly(blob(px - w * 0.7, mid(0) + w * 0.2, w * 0.75, 10, 0.3, rnd)).fill({ color: 0x3a2e1e, alpha: 0.35 });
  const roots: number[][] = [];
  for (let i = 0; i < 9; i++) {
    const a = Math.PI + (rnd() - 0.5) * 2.6;
    const [sx, sy] = [px, mid(0) + (rnd() - 0.5) * w * 2.6];
    roots.push([sx, sy, sx + Math.cos(a) * w * (0.5 + 0.5 * rnd()), sy + Math.sin(a) * w * (0.5 + 0.5 * rnd()), w * (0.08 + 0.06 * rnd())]);
  }
  drawLimbs(g, roots, [0x3e2e20, 0x5e4630, 0x846a4a], 2);
  const plate = oval(px, mid(0), w * 0.42, w * 1.7, 0, 18);
  g.poly(plate).fill(0x5a4630).stroke({ width: OUT, color: INK, join: 'round' });
  g.poly(oval(px - w * 0.08, mid(0) - w * 0.1, w * 0.26, w * 1.4, 0, 16)).fill(0x76603e);
  for (let i = 0; i < 6; i++) g.circle(px + (rnd() - 0.5) * w * 0.5, mid(0) + (rnd() - 0.5) * w * 2.6, w * 0.07).fill(0x3a2c1e);
  // Moss over the top, draping its sides, lighter toward the light.
  const lumps: number[][] = [];
  for (let i = 0; i < 18; i++) {
    const t = 0.03 + 0.9 * rnd();
    lumps.push([x0 + (x1 - x0) * t, mid(t) + (rnd() - 0.6) * w * 1.1, w * (0.4 + 0.3 * rnd())]);
  }
  mossLumps(g, lumps, rnd);
  // Shelf fungi on its shaded side.
  for (let i = 0; i < 4; i++) {
    const t = 0.15 + 0.7 * rnd();
    const [x, y] = [x0 + (x1 - x0) * t, mid(t) + w * 0.95];
    g.moveTo(x - w * 0.2, y).arc(x, y, w * 0.2, Math.PI, 0, true).closePath().fill(0xd8b878).stroke({ width: LINE * 0.8, color: INK });
    g.moveTo(x - w * 0.12, y + w * 0.04).arc(x, y + w * 0.04, w * 0.12, Math.PI, 0, true).stroke({ width: 1, color: 0xa08048 });
  }
  // Ferns in rosettes and saplings rooted in the log.
  const spots = [0.22 + 0.1 * rnd(), 0.5 + 0.1 * rnd(), 0.76 + 0.08 * rnd()];
  for (let k = 0; k < spots.length; k++) {
    const t = spots[k];
    const [x, y] = [x0 + (x1 - x0) * t, mid(t) + (rnd() - 0.5) * w * 0.4];
    if ((k + v) % 3 === 1) {
      const s = w * (0.55 + 0.25 * rnd());
      const parts: number[][] = [];
      const ph = rnd() * TAU;
      for (let i = 0; i < 5; i++) {
        const a = ph + ((i + (rnd() - 0.5) * 0.4) / 5) * TAU;
        parts.push([x + Math.cos(a) * s * 0.5, y + Math.sin(a) * s * 0.5, s * (0.36 + 0.1 * rnd())]);
      }
      parts.push([x, y, s * 0.4]);
      crown(g, parts, [0x34582a, 0x4e7a34, 0x74a04a], rnd, 4, s);
    } else {
      const m = 5 + Math.floor(rnd() * 2);
      const ph = rnd() * TAU;
      for (let i = 0; i < m; i++) featherFrond(g, x, y, ph + (i / m) * TAU, w * (1 + 0.3 * rnd()), w * 0.3, (rnd() - 0.5) * 0.3, 0x5e9a3a, rnd, 9, 1.8);
    }
  }
}

/** Mossy boulder, about 11 ft: a big stone under a thick cap of moss, lighter toward the light, ferns at its
 * shaded foot, pebbles; pale lichen where the stone shows. */
export function mossBoulder(g: Graphics, r: number, rnd: Rnd, v: number) {
  const s = r * 0.84;
  soft(g, blob(r * 0.1, r * 0.12, s * 1.02, 12, 0.2, rnd), 0.25);
  stone(g, 0, 0, s, STONE[v], rnd, 11);
  for (let i = 0; i < 5; i++) {
    const a = rnd() * TAU;
    g.circle(Math.cos(a) * s * 0.6, Math.sin(a) * s * 0.6, s * 0.05).fill({ color: 0xd8d8b0, alpha: 0.7 });
  }
  const lumps: number[][] = [];
  const cover = 0.5 + 0.1 * (v % 2);
  for (let i = 0; i < 10; i++) {
    const a = rnd() * TAU;
    const d = s * cover * Math.sqrt(rnd());
    lumps.push([-s * 0.1 + Math.cos(a) * d, -s * 0.14 + Math.sin(a) * d, s * (0.22 + 0.14 * rnd())]);
  }
  mossLumps(g, lumps, rnd);
  // Moss trailing down the stone's side in a few tongues.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * 0.25 + (rnd() - 0.5) * 2.4;
    const [x, y] = [Math.cos(a) * s * 0.62, Math.sin(a) * s * 0.62];
    g.circle(x, y, s * 0.09 + 1.5).fill(MOSS[0]);
    g.circle(x, y, s * 0.09).fill(MOSS[1]);
  }
  const ph = Math.PI * 0.25 + (rnd() - 0.5) * 0.8;
  const [fx, fy] = [Math.cos(ph) * s * 0.92, Math.sin(ph) * s * 0.92];
  for (let i = 0; i < 4 + (v % 2); i++) featherFrond(g, fx, fy, ph + (i - 2) * 0.55, s * 0.38, s * 0.11, (rnd() - 0.5) * 0.3, 0x5e9a3a, rnd, 9, 1.8);
  for (let i = 0; i < 3; i++) {
    const a = ph + 1.2 + rnd() * 1.5;
    stone(g, Math.cos(a) * s * 1.02, Math.sin(a) * s * 1.02, s * (0.07 + 0.04 * rnd()), STONE[v], rnd, 6);
  }
}

// --- Jungle -------------------------------------------------------------------------------------------------

/** A vine across a thing: a dark green stem in a wavy line from (x0, y0) to (x1, y1), its leaves along it. */
function vine(g: Graphics, x0: number, y0: number, x1: number, y1: number, wob: number, s: number, rnd: Rnd) {
  const pts: number[] = [];
  const n = 8;
  const [nx, ny] = [-(y1 - y0), x1 - x0];
  const len = Math.hypot(nx, ny) || 1;
  const ph = rnd() * TAU;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const o = Math.sin(t * Math.PI * 2.2 + ph) * wob;
    pts.push(x0 + (x1 - x0) * t + (nx / len) * o, y0 + (y1 - y0) * t + (ny / len) * o);
  }
  for (const [width, color] of [
    [s * 0.15 + 2.2, INK],
    [s * 0.15, 0x3e5a24],
  ] as const) {
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.stroke({ width, color, cap: 'round', join: 'round' });
  }
  for (let i = 1; i < n; i++) {
    const [x, y] = [pts[i * 2], pts[i * 2 + 1]];
    const a = Math.atan2(y1 - y0, x1 - x0) + (i % 2 ? 1 : -1) * (0.9 + 0.4 * rnd());
    if (i % 2 === 0 && rnd() < 0.5) continue;
    leaf(g, x, y, a, s * (0.75 + 0.3 * rnd()), s * 0.4, shade([0x4e7a2e, 0x5e8a36, 0x46702a][i % 3], 1 + 0.15 * lit(a)), 0.35, (rnd() - 0.5) * 0.3);
  }
}

/** Overgrown stone idol head, about 12 ft: a carved giant face lying face up (brow band, heavy-lidded eyes, a
 * broad nose, thick lips, ear spools at its sides), weathered grey-green with moss in its hollows, vines across
 * it; look 1 half sunk in earth, look 2 cracked with a chunk broken off, look 3 darker and mossier. */
export function idolHead(g: Graphics, r: number, rnd: Rnd, v: number) {
  const tones = v === 3 ? [0x4e5448, 0x6e7464, 0x939886] : [0x5e625a, 0x878a7c, 0xaeb09e];
  const rot = (rnd() - 0.5) * 0.5;
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  const at = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
  const P = (pts: number[]) => pts.map((_, i) => (i % 2 ? at(pts[i - 1], pts[i])[1] : at(pts[i], pts[i + 1])[0]));
  const [hx, hy] = [r * 0.6, r * 0.78];
  soft(g, oval(r * 0.08, r * 0.1, hx * 1.08, hy * 1.04, rot, 20), 0.25);
  // Ear spools out at the sides, under the head.
  for (const side of [-1, 1]) {
    const [ex, ey] = at(side * hx * 0.98, -hy * 0.05);
    g.circle(ex, ey, r * 0.15).fill(tones[0]).stroke({ width: OUT, color: INK });
    g.circle(ex - r * 0.02, ey - r * 0.02, r * 0.11).fill(tones[1]);
    g.circle(ex, ey, r * 0.05).fill(shade(tones[0], 0.7)).stroke({ width: LINE * 0.75, color: INK });
  }
  const head = P(oval(0, r * 0.04, hx, hy, 0, 28));
  g.poly(head).fill(tones[0]).stroke({ width: OUT, color: INK, join: 'round' });
  g.poly(P(oval(-r * 0.05, -r * 0.02, hx * 0.9, hy * 0.9, 0, 26))).fill(tones[1]);
  g.poly(P(oval(-r * 0.16, -r * 0.18, hx * 0.42, hy * 0.38, 0, 18))).fill({ color: tones[2], alpha: 0.55 });
  // The brow band: a raised headdress band across the forehead, cut into blocks.
  const band = P([-hx * 0.86, -hy * 0.5, -hx * 0.5, -hy * 0.82, hx * 0.5, -hy * 0.82, hx * 0.86, -hy * 0.5, hx * 0.7, -hy * 0.36, -hx * 0.7, -hy * 0.36]);
  g.poly(band).fill(shade(tones[1], 1.06)).stroke({ width: LINE, color: INK, join: 'round' });
  for (let i = -2; i <= 2; i++) g.moveTo(...at(i * hx * 0.28, -hy * 0.38)).lineTo(...at(i * hx * 0.3, -hy * 0.76));
  g.stroke({ width: LINE * 0.75, color: INK, alpha: 0.8 });
  // Heavy-lidded eyes: almond hollows, the lid's edge, a shadow under the brow.
  for (const side of [-1, 1]) {
    const [ex, ey] = [side * hx * 0.38, -hy * 0.14];
    g.poly(P(oval(ex, ey, hx * 0.26, hy * 0.11, 0, 16))).fill(shade(tones[0], 0.85)).stroke({ width: LINE, color: INK, join: 'round' });
    g.poly(P(oval(ex + r * 0.01, ey + hy * 0.03, hx * 0.2, hy * 0.06, 0, 14))).fill(tones[2]);
    g.moveTo(...at(ex - hx * 0.22, ey + hy * 0.01)).quadraticCurveTo(...at(ex, ey + hy * 0.08), ...at(ex + hx * 0.22, ey + hy * 0.01)).stroke({ width: LINE * 0.75, color: INK });
  }
  // A broad nose with flared nostrils.
  const nose = P([0, -hy * 0.12, -hx * 0.1, hy * 0.12, -hx * 0.24, hy * 0.24, -hx * 0.16, hy * 0.32, hx * 0.16, hy * 0.32, hx * 0.24, hy * 0.24, hx * 0.1, hy * 0.12]);
  g.poly(nose).fill(tones[1]).stroke({ width: LINE, color: INK, join: 'round' });
  g.poly(P([-hx * 0.02, -hy * 0.06, -hx * 0.09, hy * 0.14, -hx * 0.18, hy * 0.24, -hx * 0.04, hy * 0.24])).fill({ color: tones[2], alpha: 0.8 });
  for (const side of [-1, 1]) g.poly(P(oval(side * hx * 0.12, hy * 0.27, hx * 0.06, hy * 0.03, 0, 10))).fill(0x2e3028);
  // Thick lips, a little parted.
  const [my, mw] = [hy * 0.5, hx * 0.42];
  g.poly(P(oval(0, my - hy * 0.04, mw, hy * 0.07, 0, 18))).fill(tones[1]).stroke({ width: LINE, color: INK, join: 'round' });
  g.poly(P(oval(0, my + hy * 0.07, mw * 0.85, hy * 0.07, 0, 18))).fill(shade(tones[1], 0.94)).stroke({ width: LINE, color: INK, join: 'round' });
  g.moveTo(...at(-mw * 0.8, my + hy * 0.015)).quadraticCurveTo(...at(0, my + hy * 0.05), ...at(mw * 0.8, my + hy * 0.015)).stroke({ width: LINE, color: 0x2e3028 });
  // Moss in the hollows and on the cheeks.
  for (let i = 0; i < (v === 3 ? 9 : 5); i++) {
    const [x, y] = at((rnd() - 0.5) * hx * 1.5, (rnd() - 0.3) * hy * 1.4);
    const k = r * (0.05 + 0.05 * rnd());
    g.circle(x, y, k + 1.2).fill({ color: 0x2e4a1c, alpha: 0.8 });
    g.circle(x - k * 0.2, y - k * 0.2, k).fill({ color: 0x6a8a38, alpha: 0.9 });
  }
  if (v === 2) {
    // A crack down the face, a chunk off the chin's corner.
    const chunk = P([hx * 0.45, hy * 0.55, hx * 0.62, hy * 0.38, hx * 0.72, hy * 0.62, hx * 0.5, hy * 0.86]);
    g.poly(chunk).fill(tones[0]).stroke({ width: LINE, color: INK, join: 'round' });
    g.moveTo(...at(-hx * 0.1, -hy * 0.95)).lineTo(...at(hx * 0.05, -hy * 0.5)).lineTo(...at(-hx * 0.02, -hy * 0.2)).lineTo(...at(hx * 0.12, hy * 0.1)).stroke({ width: LINE, color: INK, join: 'round' });
    const [cx, cy] = at(hx * 0.95, hy * 0.78);
    stone(g, cx, cy, r * 0.12, STONE[0], rnd, 6);
  }
  if (v === 1) {
    // Half sunk: earth heaped over the lower side, grass on it.
    const mound = P([-hx * 1.15, hy * 0.42, -hx * 0.6, hy * 0.2, 0, hy * 0.3, hx * 0.6, hy * 0.16, hx * 1.15, hy * 0.36, hx * 1.1, hy * 1.02, -hx * 1.1, hy * 1.02]);
    smooth(g, mound);
    g.fill(0x6a5636);
    smooth(g, mound);
    g.stroke({ width: LINE, color: 0x3e3020 });
    smooth(g, P([-hx, hy * 0.5, -hx * 0.5, hy * 0.34, 0, hy * 0.44, hx * 0.6, hy * 0.32, hx, hy * 0.5, hx * 0.8, hy * 0.7, -hx * 0.8, hy * 0.7]));
    g.fill({ color: 0x86704a, alpha: 0.8 });
    for (let i = 0; i < 5; i++) footGrass(g, ...at((rnd() - 0.5) * hx * 1.8, hy * (0.45 + 0.4 * rnd())), r * 0.1, rnd);
  }
  vine(g, ...at(-hx * 1.05, -hy * 0.7), ...at(hx * 0.7, hy * 0.95), r * 0.05, r * 0.11, rnd);
  if (v === 3) vine(g, ...at(hx * 1.05, -hy * 0.4), ...at(hx * 0.15, hy * 0.05), r * 0.03, r * 0.09, rnd);
}

/** Giant corpse flower (rafflesia), about 4 ft: five thick brick-red petals warted in cream round a deep cup
 * with a dark mouth, lying on the forest floor; a brown bud beside some (looks 1, 3), look 2 going over. */
export function corpseFlower(g: Graphics, r: number, rnd: Rnd, v: number) {
  const red = [0xa0402e, 0x9a3a30, 0x84483a, 0xa84a30][v];
  const R = r * 0.92;
  const ph = rnd() * TAU;
  if (v % 2 === 1) {
    const a = ph + Math.PI / 5;
    const [bx, by] = [Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86];
    g.moveTo(0, 0).lineTo(bx, by).stroke({ width: LINE * 1.6 + 2, color: INK, cap: 'round' });
    g.moveTo(0, 0).lineTo(bx, by).stroke({ width: LINE * 1.6, color: 0x6a4a30, cap: 'round' });
    g.circle(bx, by, R * 0.2).fill(0x5e3e2a).stroke({ width: LINE, color: INK });
    for (let i = 0; i < 3; i++) {
      const b = (i / 3) * TAU + 0.4;
      g.moveTo(bx, by).arc(bx, by, R * 0.15, b, b + 1.6).stroke({ width: 1.2, color: 0x3a261a });
    }
    g.circle(bx - R * 0.05, by - R * 0.05, R * 0.07).fill(0x84603e);
  }
  soft(g, blob(R * 0.08, R * 0.1, R * 1.02, 10, 0.1, rnd), 0.25);
  const petals: number[][] = [];
  for (let i = 0; i < 5; i++) {
    const a = ph + (i / 5) * TAU;
    petals.push([Math.cos(a) * R * 0.52, Math.sin(a) * R * 0.52, a]);
  }
  for (const [x, y, a] of petals) g.poly(oval(x, y, R * 0.46, R * 0.4, a, 16)).fill(INK).stroke({ width: OUT, color: INK, join: 'round' });
  for (const [x, y, a] of petals) {
    g.poly(oval(x, y, R * 0.46, R * 0.4, a, 16)).fill(shade(red, 0.82));
    g.poly(oval(x - R * 0.05, y - R * 0.05, R * 0.36, R * 0.31, a, 14)).fill(shade(red, (v === 2 ? 0.9 : 1) * (1 + 0.1 * lit(a))));
  }
  for (const [x, y, a] of petals) {
    for (let k = 0; k < 9; k++) {
      const b = rnd() * TAU;
      const d = Math.sqrt(rnd());
      const wx = x + Math.cos(a) * Math.cos(b) * R * 0.32 * d - Math.sin(a) * Math.sin(b) * R * 0.27 * d;
      const wy = y + Math.sin(a) * Math.cos(b) * R * 0.32 * d + Math.cos(a) * Math.sin(b) * R * 0.27 * d;
      g.circle(wx, wy, R * (0.035 + 0.03 * rnd())).fill(v === 2 ? 0xc8b49a : 0xe8dac4);
    }
  }
  // Going over: the petals' tips browned.
  if (v === 2) for (const [x, y, a] of petals) g.circle(x + Math.cos(a) * R * 0.25, y + Math.sin(a) * R * 0.25, R * 0.14).fill({ color: 0x3e2a1e, alpha: 0.55 });
  // The cup: a raised rim, warted, round a dark mouth with pale spikes in it.
  g.circle(0, 0, R * 0.38).fill(shade(red, 0.72)).stroke({ width: LINE, color: INK });
  g.circle(-R * 0.03, -R * 0.03, R * 0.32).fill(shade(red, 1.05));
  for (let k = 0; k < 10; k++) {
    const b = (k / 10) * TAU;
    g.circle(Math.cos(b) * R * 0.3, Math.sin(b) * R * 0.3, R * 0.03).fill(0xe8dac4);
  }
  g.circle(R * 0.02, R * 0.02, R * 0.21).fill(0x2a1410).stroke({ width: LINE * 0.75, color: INK });
  for (let k = 0; k < 7; k++) {
    const b = rnd() * TAU;
    g.circle(R * 0.02 + Math.cos(b) * R * 0.1 * rnd(), R * 0.02 + Math.sin(b) * R * 0.1 * rnd(), R * 0.025).fill(0xb89a86);
  }
}

// --- Grassland ----------------------------------------------------------------------------------------------

/** Rabbit warren, about 15 ft: low, flat heaps of dug earth, each with a burrow mouth (a dark hole in a
 * darker, trodden rim) and a fan of loose spoil before it scored with claw scratches, worn runs between
 * them, grass tufts round the heaps, droppings. */
export function warren(g: Graphics, r: number, rnd: Rnd, v: number) {
  const earth = [
    [0x5e4630, 0x76593c, 0x8c6e4c],
    [0x584834, 0x705e44, 0x867456],
    [0x644a30, 0x7e5e3e, 0x967250],
    [0x54422e, 0x6c563c, 0x826a4c],
  ][v];
  soft(g, blob(0, 0, r * 0.9, 14, 0.25, rnd), 0.12, 0x5a4a2c);
  const k = 3 + (v % 3);
  const mounds: number[][] = [];
  const ph = rnd() * TAU;
  for (let i = 0; i < k; i++) {
    const a = ph + (i / k) * TAU + (rnd() - 0.5) * 0.5;
    const d = i === 0 ? r * 0.08 : r * (0.45 + 0.12 * rnd());
    mounds.push([Math.cos(a) * d, Math.sin(a) * d, r * (0.24 + 0.08 * rnd()), rnd() * TAU]);
  }
  // Runs between the holes.
  for (let i = 1; i < k; i++) {
    const [x, y] = mounds[i];
    const [x2, y2] = mounds[(i % (k - 1)) + 1];
    g.moveTo(x, y).quadraticCurveTo((x + x2) / 2 + (rnd() - 0.5) * r * 0.2, (y + y2) / 2 + (rnd() - 0.5) * r * 0.2, x2, y2);
    g.moveTo(0, 0).lineTo(x, y);
  }
  g.stroke({ width: r * 0.05, color: earth[1], alpha: 0.4, cap: 'round' });
  for (const [x, y, s, a] of mounds) {
    const [hx, hy] = [x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55];
    // The spoil: loose earth fanned out from the mouth, scored with claw marks.
    const [fx, fy] = [x + Math.cos(a) * s * 1.1, y + Math.sin(a) * s * 1.1];
    soft(g, oval(fx, fy, s * 0.66, s * 0.5, a, 14), 0.75, earth[2]);
    // The heap: a low, flat patch of churned earth, a soft darker edge, clods on it; no rim of light.
    const m = blob(x, y, s * 1.05, 13, 0.4, rnd);
    smooth(g, m);
    g.fill(earth[1]).stroke({ width: 2.5, color: earth[0], alpha: 0.8, join: 'round' });
    for (let j = 0; j < 7; j++) {
      const [t, d] = [rnd() * TAU, s * 0.75 * Math.sqrt(rnd())];
      g.circle(x + Math.cos(t) * d, y + Math.sin(t) * d, s * (0.05 + 0.04 * rnd())).fill(j % 2 ? earth[0] : earth[2]);
    }
    for (let j = 0; j < 4; j++) {
      const t = a + (rnd() - 0.5) * 1.2;
      const d = s * (0.95 + 0.45 * rnd());
      const [cx, cy] = [x + Math.cos(t) * d, y + Math.sin(t) * d];
      const [ux, uy] = [Math.cos(t) * s * 0.12, Math.sin(t) * s * 0.12];
      for (const o of [-1, 1]) g.moveTo(cx - ux - uy * o * 0.3, cy - uy + ux * o * 0.3).lineTo(cx + ux - uy * o * 0.3, cy + uy + ux * o * 0.3);
    }
    g.stroke({ width: 1, color: shade(earth[0], 0.7), alpha: 0.8, cap: 'round' });
    // The burrow: a darker trodden rim round a deep hole.
    g.poly(oval(hx, hy, s * 0.46, s * 0.36, a, 12)).fill(shade(earth[0], 0.62));
    g.poly(oval(hx, hy, s * 0.32, s * 0.24, a, 12)).fill(0x140e08).stroke({ width: LINE, color: INK, join: 'round' });
    for (let j = 0; j < 2 + Math.floor(rnd() * 2); j++) {
      const t = a + Math.PI + (rnd() - 0.5) * 2.4;
      footGrass(g, x + Math.cos(t) * s * 1.05, y + Math.sin(t) * s * 1.05, s * (0.28 + 0.12 * rnd()), rnd);
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = rnd() * TAU;
    const d = r * 0.7 * Math.sqrt(rnd());
    for (let j = 0; j < 4; j++) g.circle(Math.cos(a) * d + (rnd() - 0.5) * r * 0.06, Math.sin(a) * d + (rnd() - 0.5) * r * 0.06, 1.3).fill(0x2a2014);
  }
}

/** Lone ancient oak, about 44 ft: a vast, full, healthy crown in two rings of round lobes and a heart, fresh
 * greens, lighter toward the light; no gaps (the hollow oak is the old, broken one). */
export function ancientOak(g: Graphics, r: number, rnd: Rnd, v: number) {
  const colors = [
    [0x2f4a22, 0x4d6e2d, 0x7a9a3c],
    [0x34502a, 0x557a32, 0x88a846],
    [0x3a4c20, 0x5e742c, 0x92a648],
    [0x2c4626, 0x4a6c38, 0x76984e],
  ][v];
  soft(g, blob(r * 0.06, r * 0.08, r * 0.92, 20, 0.08, rnd), 0.22);
  const parts: number[][] = [];
  const outer = 13 + (v % 2);
  const ph = rnd() * TAU;
  for (let i = 0; i < outer; i++) {
    const a = ph + ((i + (rnd() - 0.5) * 0.4) / outer) * TAU;
    const d = r * (0.64 + 0.04 * rnd());
    parts.push([Math.cos(a) * d, Math.sin(a) * d, r * (0.24 + 0.05 * rnd())]);
  }
  for (let i = 0; i < 7; i++) {
    const a = ph + ((i + 0.5 + (rnd() - 0.5) * 0.4) / 7) * TAU;
    const d = r * (0.36 + 0.04 * rnd());
    parts.push([Math.cos(a) * d, Math.sin(a) * d, r * (0.25 + 0.05 * rnd())]);
  }
  parts.push([-r * 0.04, -r * 0.04, r * 0.27]);
  crown(g, parts, colors, rnd, 40, r);
}

// --- Savanna ------------------------------------------------------------------------------------------------

/** Termite mound, about 8 ft across and 9 ft tall, from above: a lumpy red-earth skirt stepping up to a tall
 * knobbly core, several chimney spires and ridges rising off it, each tier lighter toward its top and a
 * knob with a vent at its tip; darker runnels streak down the sides, small vents pock the core; each look
 * its own red earth. */
export function termiteMound(g: Graphics, r: number, rnd: Rnd, v: number) {
  const e = [
    [0x74341f, 0x9c4e2e, 0xbe6e48, 0xd8926a],
    [0x7e4228, 0xa8623c, 0xc8865a, 0xe2a87a],
    [0x6a2c1c, 0x92442a, 0xb46244, 0xd08664],
    [0x7a3a22, 0xa25834, 0xc27a50, 0xdc9c72],
  ][v];
  const R = r * 0.8;
  /** Lumps (x, y, size) as one heap: ink edge round them all, dark base, a mid top toward the light. */
  const heap = (lumps: number[][], k: number) => {
    for (const [x, y, s] of lumps) g.circle(x, y, s + LINE).fill(INK);
    for (const [x, y, s] of lumps) g.circle(x, y, s).fill(e[k]);
    for (const [x, y, s] of lumps) g.circle(x - s * 0.2, y - s * 0.22, s * 0.78).fill(shade(e[k + 1], 1 + 0.08 * lit(Math.atan2(y, x))));
  };
  // The skirt: a ring of low lumps.
  const base: number[][] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + rnd() * 0.5;
    const s = R * (0.26 + 0.1 * rnd());
    base.push([Math.cos(a) * (R - s) * (0.82 + 0.18 * rnd()), Math.sin(a) * (R - s) * (0.82 + 0.18 * rnd()), s]);
  }
  base.push([0, 0, R * 0.6]);
  soft(g, blob(R * 0.2, R * 0.26, R * 1.02, 14, 0.15, rnd), 0.34);
  heap(base, 0);
  // Runnels: darker streaks from the core down over the skirt.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rnd() * 0.5;
    const [d0, d1] = [R * 0.3, R * (0.7 + 0.2 * rnd())];
    const b = a + (rnd() - 0.5) * 0.3;
    g.moveTo(Math.cos(a) * d0, Math.sin(a) * d0).quadraticCurveTo(Math.cos(b) * (d0 + d1) * 0.5, Math.sin(b) * (d0 + d1) * 0.5, Math.cos(a) * d1, Math.sin(a) * d1);
  }
  g.stroke({ width: Math.max(1.6, R * 0.035), color: e[0], cap: 'round', alpha: 0.85 });
  // The core: a lumpy cone in two tiers, the upper smaller and lighter, shifted NW (its height).
  for (let t = 0; t < 2; t++) {
    const sz = R * (0.5 - t * 0.16);
    const [cx, cy] = [-R * 0.05 * t, -R * 0.06 * t];
    const lumps: number[][] = [[cx, cy, sz * 0.7]];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + rnd() * 0.6;
      lumps.push([cx + Math.cos(a) * sz * 0.45, cy + Math.sin(a) * sz * 0.45, sz * (0.38 + 0.12 * rnd())]);
    }
    heap(lumps, t);
  }
  // Chimney spires and ridges off the core: a ridge up to each, then a knobbly column to a knob with a vent,
  // each casting a short shadow to the SE.
  const spires: number[][] = [];
  const k = 3 + (v % 2) + Math.floor(rnd() * 2);
  const ph = rnd() * TAU;
  for (let i = 0; i < k; i++) {
    const a = ph + ((i + (rnd() - 0.5) * 0.4) / k) * TAU;
    const d = R * (0.3 + 0.16 * rnd());
    spires.push([Math.cos(a) * d - R * 0.08, Math.sin(a) * d - R * 0.1, R * (0.12 + 0.05 * rnd())]);
  }
  spires.push([-R * 0.12, -R * 0.15, R * 0.16]);
  spires.sort((p, q) => q[1] + q[0] - p[1] - p[0]);
  for (const [x, y, s] of spires) {
    g.moveTo(-R * 0.08, -R * 0.1).lineTo(x, y).stroke({ width: s * 1.1 + LINE * 2, color: INK, cap: 'round' });
    g.moveTo(-R * 0.08, -R * 0.1).lineTo(x, y).stroke({ width: s * 1.1, color: e[1], cap: 'round' });
    g.moveTo(-R * 0.08 - s * 0.15, -R * 0.1 - s * 0.18).lineTo(x - s * 0.15, y - s * 0.18).stroke({ width: s * 0.35, color: e[2], cap: 'round' });
  }
  for (const [x, y, s] of spires) g.poly(blob(x + s * 0.7, y + s * 0.85, s * 1.05, 9, 0.2, rnd)).fill({ color: SHADE, alpha: 0.3 });
  for (const [x, y, s] of spires) {
    // Two knobbly tiers, the upper smaller, lighter and stepped to the NW; a small vent near the tip.
    const p = blob(x, y, s, 9, 0.35, rnd);
    g.poly(p).fill(e[0]).stroke({ width: LINE, color: INK, join: 'round' });
    g.poly(p.map((q, i) => (i % 2 ? y : x) + (q - (i % 2 ? y : x)) * 0.85 - s * 0.1)).fill(e[1]);
    const [ux, uy] = [x - s * 0.3, y - s * 0.36];
    const top = blob(ux, uy, s * 0.6, 8, 0.35, rnd);
    g.poly(top).fill(e[1]).stroke({ width: LINE * 0.8, color: INK, join: 'round' });
    g.poly(top.map((q, i) => (i % 2 ? uy : ux) + (q - (i % 2 ? uy : ux)) * 0.8 - s * 0.08)).fill(e[2]);
    g.circle(ux - s * 0.08, uy - s * 0.06, Math.max(1.4, s * 0.12)).fill(0x24120a);
  }
  // Small vents pocking the core and skirt.
  for (let i = 0; i < 8; i++) {
    const a = rnd() * TAU;
    const d = R * (0.2 + 0.55 * rnd());
    g.circle(Math.cos(a) * d, Math.sin(a) * d, Math.max(1.4, R * 0.035)).fill(0x2a140c);
  }
  for (let i = 0; i < 4; i++) {
    const a = rnd() * TAU;
    tuft(g, Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95, 6, R * 0.22, R * 0.05, [0xb0a050, 0x988a44, 0xc8b868], rnd);
  }
}

/** Watering hole, about 25 ft: brown-green water in a basin of wet mud, a broad trodden rim pocked with hoof
 * prints (look 1 the round pads of something huge too), game trails leading off; look 2 shrunk in the dry
 * season, cracked mud where the water was. */
export function wateringHole(g: Graphics, r: number, rnd: Rnd, v: number) {
  const [p1, p2] = [rnd() * TAU, rnd() * TAU];
  const R0 = r * (v === 2 ? 0.42 : 0.56);
  const R = (a: number) => R0 * (1 + 0.1 * Math.sin(2 * a + p1) + 0.06 * Math.sin(3 * a + p2));
  const Rm = (a: number) => r * 0.7 * (1 + 0.08 * Math.sin(2 * a + p1) + 0.05 * Math.sin(3 * a + p2 + 1));
  // Game trails off toward the edge.
  for (let i = 0; i < 3; i++) {
    const a = p1 + (i / 3) * TAU + (rnd() - 0.5);
    g.moveTo(Math.cos(a) * Rm(a), Math.sin(a) * Rm(a)).quadraticCurveTo(Math.cos(a + 0.15) * r * 0.82, Math.sin(a + 0.15) * r * 0.82, Math.cos(a + 0.1) * r * 0.96, Math.sin(a + 0.1) * r * 0.96);
    g.stroke({ width: r * 0.12, color: 0x6a5636, alpha: 0.2, cap: 'round' });
  }
  soft(g, around(40, (a) => Rm(a) * 1.12), 0.3, 0x5a4a2c);
  smooth(g, around(40, Rm));
  g.fill(0x8a7450);
  smooth(g, around(40, Rm));
  g.stroke({ width: 1.4, color: 0x4a3e26, alpha: 0.6 });
  smooth(g, around(40, (a) => (v === 2 ? R0 * 1.55 : R(a) * 1.12)));
  g.fill(0x6a5636);
  if (v === 2) {
    // The dry bed: cracked mud plates.
    for (let i = 0; i < 14; i++) {
      const a = rnd() * TAU;
      const d = R0 * (1.05 + 0.45 * rnd());
      const [x, y] = [Math.cos(a) * d, Math.sin(a) * d];
      g.moveTo(x, y).lineTo(x + (rnd() - 0.5) * r * 0.14, y + (rnd() - 0.5) * r * 0.14).lineTo(x + (rnd() - 0.5) * r * 0.2, y + (rnd() - 0.5) * r * 0.2);
    }
    g.stroke({ width: 1.2, color: 0x3e3020, cap: 'round', join: 'round' });
  }
  water(g, R, rnd, true);
  g.poly(around(64, R)).fill({ color: 0x6a5a34, alpha: 0.3 });
  g.poly(around(64, R)).stroke({ width: 2, color: 0x2e3a26, join: 'round' });
  // Hoof prints in the mud, heading in to drink: cloven pairs, and the great round pads on look 1.
  const print = (x: number, y: number, a: number, s: number) => {
    const [c, sn] = [Math.cos(a), Math.sin(a)];
    for (const k of [-1, 1]) g.poly(oval(x - sn * k * s * 0.3, y + c * k * s * 0.3, s * 0.6, s * 0.26, a + k * 0.15, 8)).fill({ color: 0x33271a, alpha: 0.85 });
  };
  for (let i = 0; i < 40; i++) {
    const a = rnd() * TAU;
    const d = R(a) * 1.08 + (Rm(a) - R(a) * 1.08) * rnd();
    if (v === 2 && d < R0 * 1.6) continue;
    print(Math.cos(a) * d, Math.sin(a) * d, a + Math.PI + (rnd() - 0.5) * 0.8, FT * (0.3 + 0.15 * rnd()));
  }
  if (v === 1) {
    for (let i = 0; i < 7; i++) {
      const a = p2 + i * 0.25;
      const d = R(a) * 1.15 + (i % 2) * r * 0.06;
      const [x, y] = [Math.cos(a) * d, Math.sin(a) * d];
      g.circle(x, y, FT * 0.8).fill({ color: 0x3a2c1a, alpha: 0.5 });
      g.circle(x - FT * 0.12, y - FT * 0.12, FT * 0.62).fill({ color: 0x5a4830, alpha: 0.6 });
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = rnd() * TAU;
    tuft(g, Math.cos(a) * Rm(a) * 1.04, Math.sin(a) * Rm(a) * 1.04, 6, r * 0.07, r * 0.018, [0xb0a050, 0x988a44, 0xc8b868], rnd);
  }
}

/** A bone from (x0, y0) to (x1, y1), `w` thick, knobbed at both ends. */
function longBone(g: Graphics, x0: number, y0: number, x1: number, y1: number, w: number, b: readonly number[]) {
  const ends = [
    [x0, y0],
    [x1, y1],
  ];
  g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: w + LINE * 2, color: INK, cap: 'round' });
  for (const [x, y] of ends) g.circle(x, y, w * 0.85 + LINE).fill(INK);
  g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: w, color: b[1], cap: 'round' });
  for (const [x, y] of ends) g.circle(x, y, w * 0.85).fill(b[1]);
  for (const [x, y] of ends) g.circle(x - w * 0.2, y - w * 0.2, w * 0.4).fill(b[2]);
}

/** Great beast skeleton, about 18 ft, settled in the grass: a curved spine of vertebrae from tail to neck,
 * the ribcage spread both sides, the pelvis, scattered leg bones and the big skull (tusked, looks 0 and 3;
 * horned, look 1; long-snouted, look 2); grass growing through. */
export function beastSkeleton(g: Graphics, r: number, rnd: Rnd, v: number) {
  const b = v === 3 ? [0xa8986e, 0xd0c49e, 0xeae0c0] : BONE;
  const rot = rnd() * TAU;
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  const at = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
  const P = (pts: number[]) => pts.map((_, i) => (i % 2 ? at(pts[i - 1], pts[i])[1] : at(pts[i], pts[i + 1])[0]));
  const bend = (rnd() - 0.5) * r * 0.16;
  const spine = (x: number) => bend * Math.sin(((x / r + 0.85) / 1.3) * Math.PI);
  soft(g, P(oval(-r * 0.02, r * 0.04, r * 0.55, r * 0.42, 0, 18)), 0.16);
  g.poly(P(oval(-r * 0.05, 0, r * 0.62, r * 0.48, 0, 18))).fill({ color: 0xd8c880, alpha: 0.18 });
  // Scattered leg bones.
  for (let i = 0; i < 3; i++) {
    const [x, y] = [(rnd() - 0.6) * r * 1.1, (rnd() < 0.5 ? -1 : 1) * r * (0.55 + 0.2 * rnd())];
    const a = rnd() * TAU;
    const L = r * (0.16 + 0.08 * rnd());
    longBone(g, ...at(x - Math.cos(a) * L, y - Math.sin(a) * L), ...at(x + Math.cos(a) * L, y + Math.sin(a) * L), r * 0.045, b);
  }
  // The ribs, both sides, curving back toward the tail.
  const ribs = 8;
  for (const pass of [0, 1, 2]) {
    for (let i = 0; i < ribs; i++) {
      const x = -r * 0.2 + (r * 0.56 * i) / (ribs - 1);
      const len = r * (0.3 + 0.16 * Math.sin((Math.PI * (i + 1)) / (ribs + 1)));
      for (const k of [-1, 1]) {
        if (v === 2 && k === 1 && i % 3 === 0) continue;
        const pts = P([x, spine(x), x - len * 0.05, spine(x) + k * len * 0.75, x - len * 0.38, spine(x) + k * len * 1.02]);
        g.moveTo(pts[0], pts[1]).quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
        g.stroke(pass === 0 ? { width: r * 0.032 + LINE * 2, color: INK, cap: 'round' } : pass === 1 ? { width: r * 0.032, color: b[1], cap: 'round' } : { width: Math.max(1.2, r * 0.01), color: b[2], cap: 'round' });
      }
    }
  }
  // Grass through the ribcage.
  for (let i = 0; i < 4; i++) footGrass(g, ...at(-r * 0.15 + rnd() * r * 0.5, (rnd() - 0.5) * r * 0.6), r * 0.07, rnd);
  // The pelvis: two broad flared wings over the spine, lit toward the NW.
  for (const k of [-1, 1]) {
    const px = -r * 0.42;
    const w = P([px + r * 0.06, spine(px) + k * r * 0.03, px - r * 0.02, spine(px) + k * r * 0.2, px - r * 0.12, spine(px) + k * r * 0.26, px - r * 0.12, spine(px) + k * r * 0.12, px - r * 0.08, spine(px) + k * r * 0.03]);
    smooth(g, w);
    g.fill(b[1]).stroke({ width: LINE, color: INK, join: 'round' });
    g.circle(...at(px - r * 0.05, spine(px) + k * r * 0.15), r * 0.03).fill(b[2]);
  }
  // The spine: vertebrae from the tail's tip to the neck.
  for (let x = -r * 0.88; x < r * 0.5; x += r * 0.065) {
    const sz = r * (x < -r * 0.45 ? 0.022 + 0.03 * ((x / r + 0.88) / 0.43) : 0.05);
    const [vx, vy] = at(x, spine(x));
    g.poly(P(oval(x, spine(x), sz * 0.7, sz, 0, 10))).fill(b[1]).stroke({ width: LINE, color: INK, join: 'round' });
    g.circle(vx - sz * 0.15, vy - sz * 0.15, sz * 0.35).fill(b[2]);
  }
  // The skull.
  const sx = r * 0.56;
  const q = r * 1.35;
  const sy = spine(r * 0.5);
  if (v === 1) {
    for (const k of [-1, 1]) {
      const horn = P([sx - q * 0.02, sy + k * q * 0.1, sx - q * 0.06, sy + k * q * 0.32, sx + q * 0.1, sy + k * q * 0.46, sx + q * 0.04, sy + k * q * 0.3, sx + q * 0.06, sy + k * q * 0.1]);
      smooth(g, horn);
      g.fill(0x5e5244).stroke({ width: LINE, color: INK, join: 'round' });
    }
  }
  if (v === 0 || v === 3) {
    for (const k of [-1, 1]) {
      const t = P([sx + q * 0.06, sy + k * q * 0.08, sx + q * 0.24, sy + k * q * 0.22, sx + q * 0.31, sy + k * q * 0.05]);
      g.moveTo(t[0], t[1]).quadraticCurveTo(t[2], t[3], t[4], t[5]).stroke({ width: q * 0.055 + LINE * 2, color: INK, cap: 'round' });
      g.moveTo(t[0], t[1]).quadraticCurveTo(t[2], t[3], t[4], t[5]).stroke({ width: q * 0.055, color: 0xece2c6, cap: 'round' });
    }
  }
  const snout = v === 2 ? 0.22 : 0.16;
  const skull = P([sx - q * 0.14, sy, sx - q * 0.1, sy - q * 0.15, sx + q * 0.06, sy - q * 0.16, sx + q * (0.06 + snout), sy - q * 0.06, sx + q * (0.06 + snout), sy + q * 0.06, sx + q * 0.06, sy + q * 0.16, sx - q * 0.1, sy + q * 0.15]);
  for (const k of [-1, 1]) g.poly(P(oval(sx + q * 0.03, sy + k * q * 0.15, q * 0.055, q * 0.035, 0, 10))).fill(0x3a3226).stroke({ width: LINE * 0.75, color: INK });
  smooth(g, skull);
  g.fill(b[0]).stroke({ width: LINE, color: INK, join: 'round' });
  g.poly(P(oval(sx - q * 0.02, sy - q * 0.02, q * 0.11, q * 0.1, 0, 12))).fill(b[1]);
  g.poly(P(oval(sx - q * 0.05, sy - q * 0.05, q * 0.05, q * 0.04, 0, 10))).fill(b[2]);
  g.poly(P(oval(sx + q * (0.02 + snout), sy, q * 0.03, q * 0.04, 0, 8))).fill(0x4a3e30);
}
