// Biome dressing, art batch 2a (proposed 2026-12-11, for the user's approval in `?gallery=1&items=finds2a` before
// the generator places them): the rare finds of the forests, rainforest, jungle, grassland, steppe and savanna.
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
  { id: 920, name: 'stone baba', like: 12, radius: 0.34, height: 5, biome: 'steppe' },
  { id: 921, name: 'horse skull', like: 12, radius: 0.26, height: 0, biome: 'steppe' },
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

/** Hollow giant oak: an old broadleaf 37 ft across, its crown parted on one side by a split where its broken,
 * hollow trunk top shows (bark round a dark hole) and bare dead limbs, grey with age, reach out over the
 * leaves; the crown in old, dark oak greens. */
export function hollowOak(g: Graphics, r: number, rnd: Rnd, v: number) {
  const colors = [
    [0x2c4220, 0x46602a, 0x6e8a3a],
    [0x30461f, 0x4e682c, 0x7a9442],
    [0x384420, 0x5a6a2a, 0x8a9644],
    [0x2a4026, 0x425e34, 0x68884a],
  ][v];
  const gap = rnd() * TAU;
  const gw = 0.62 + 0.14 * (v % 2) + 0.1 * rnd();
  soft(g, blob(r * 0.06, r * 0.08, r * 0.9, 18, 0.1, rnd), 0.22);
  const parts: number[][] = [];
  const outer = 10;
  for (let i = 0; i < outer; i++) {
    const a = gap + ((i + 0.5 + (rnd() - 0.5) * 0.4) / outer) * TAU;
    if (adiff(a, gap) < gw) continue;
    parts.push([Math.cos(a) * r * (0.52 + 0.05 * rnd()), Math.sin(a) * r * (0.52 + 0.05 * rnd()), r * (0.33 + 0.06 * rnd())]);
  }
  for (let i = 0; i < 5; i++) {
    const a = gap + ((i + 0.5) / 5) * TAU + (rnd() - 0.5) * 0.4;
    if (adiff(a, gap) < 1.5) continue;
    parts.push([Math.cos(a) * r * 0.26, Math.sin(a) * r * 0.26, r * (0.3 + 0.05 * rnd())]);
  }
  crown(g, parts, colors, rnd, 22, r);
  // The dead limbs: grey, forked, out through the split from the trunk top.
  const tc = [Math.cos(gap) * r * 0.24, Math.sin(gap) * r * 0.24];
  const bark = [0x4a3a2a, 0x76604a, 0xa08a6c];
  const dead = [0x5e564c, 0x928878, 0xc4baa8];
  const segs: number[][] = [];
  const limbs = 2 + (v === 3 ? 2 : 1);
  for (let i = 0; i < limbs; i++) {
    let a = gap + (i - (limbs - 1) / 2) * (gw * 0.8) + (rnd() - 0.5) * 0.2;
    let [x, y] = tc;
    let [len, w] = [r * 0.24, r * 0.05];
    for (let k = 0; k < 3; k++) {
      const [x2, y2] = [x + Math.cos(a) * len, y + Math.sin(a) * len];
      segs.push([x, y, x2, y2, w]);
      if (k > 0) segs.push([x2, y2, x2 + Math.cos(a + 0.7) * len * 0.5, y2 + Math.sin(a + 0.7) * len * 0.5, w * 0.5]);
      [x, y] = [x2, y2];
      a += (rnd() - 0.5) * 0.6;
      [len, w] = [len * 0.72, w * 0.65];
    }
  }
  drawLimbs(g, segs, dead, 2.5);
  // The trunk's broken top, gnarled, and the dark hollow in it.
  const ts = r * 0.17;
  g.poly(blob(tc[0], tc[1], ts, 11, 0.3, rnd)).fill(bark[1]).stroke({ width: OUT, color: INK, join: 'round' });
  g.poly(blob(tc[0] - ts * 0.15, tc[1] - ts * 0.15, ts * 0.72, 9, 0.25, rnd)).fill(bark[2]);
  const hole = blob(tc[0] + ts * 0.08, tc[1] + ts * 0.08, ts * 0.5, 9, 0.35, rnd);
  g.poly(hole).fill(0x1e1610).stroke({ width: LINE, color: INK, join: 'round' });
  g.poly(blob(tc[0] + ts * 0.2, tc[1] + ts * 0.2, ts * 0.26, 7, 0.3, rnd)).fill({ color: 0x3a2a1a, alpha: 0.9 });
  for (let i = 0; i < 4; i++) {
    const a = rnd() * TAU;
    g.moveTo(tc[0] + Math.cos(a) * ts * 0.58, tc[1] + Math.sin(a) * ts * 0.58).lineTo(tc[0] + Math.cos(a) * ts * 0.92, tc[1] + Math.sin(a) * ts * 0.92);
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
 * a lean-to under a ridge pole. */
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
  if (v === 2) {
    // A lean-to: the hide from a ridge pole down to the ground on one side.
    const [W, H] = [r * 0.62, r * 0.46];
    const quad = [...at(-W, -H), ...at(W, -H), ...at(W * 0.92, H), ...at(-W * 0.92, H)];
    g.poly(quad).fill(hide).stroke({ width: OUT, color: INK, join: 'round' });
    g.poly([...at(-W, -H), ...at(W, -H), ...at(W * 0.96, -H * 0.2), ...at(-W * 0.96, -H * 0.2)]).fill({ color: shade(hide, 1.15), alpha: 0.9 });
    for (const u of [-0.35, 0.3]) g.moveTo(...at(W * u, -H)).lineTo(...at(W * u * 0.94, H));
    g.stroke({ width: LINE * 0.75, color: shade(hide, 0.6), cap: 'round' });
    g.moveTo(...at(-W * 1.18, -H)).lineTo(...at(W * 1.18, -H)).stroke({ width: r * 0.09 + 3, color: INK, cap: 'round' });
    g.moveTo(...at(-W * 1.18, -H)).lineTo(...at(W * 1.18, -H)).stroke({ width: r * 0.09, color: 0x7a5a3a, cap: 'round' });
    g.moveTo(...at(-W * 1.1, -H - r * 0.02)).lineTo(...at(W * 1.1, -H - r * 0.02)).stroke({ width: r * 0.03, color: 0xa88458, cap: 'round' });
    for (let i = 0; i < 3; i++) brush(g, ...at(W * (rnd() - 0.5) * 1.2, H * (rnd() - 0.2)), r * 0.16, rnd, greens);
    return;
  }
  // A dome: the hide over bent poles, its seams curving to the top, a way in on one side.
  const [rx, ry] = [r * 0.56, r * 0.48];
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
  for (let i = 0; i < (v === 3 ? 4 : 2); i++) {
    const a = rnd() * TAU;
    brush(g, Math.cos(a) * rx * 0.55, Math.sin(a) * ry * 0.55, r * 0.15, rnd, greens);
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

/** Rabbit warren, about 15 ft: low mounds of dug earth, each with a burrow mouth and a fan of loose spoil
 * before it, worn runs between them through cropped grass, droppings. */
export function warren(g: Graphics, r: number, rnd: Rnd, v: number) {
  const earth = [
    [0x7a5a3a, 0x9a7650, 0xbc9a6a],
    [0x6e5a40, 0x8e7a56, 0xb09c74],
    [0x84603c, 0xa47e54, 0xc8a270],
    [0x6a5236, 0x8a6e4a, 0xae9068],
  ][v];
  soft(g, blob(0, 0, r * 0.9, 14, 0.25, rnd), 0.3, 0x5a4a2c);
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
  g.stroke({ width: r * 0.05, color: earth[1], alpha: 0.45, cap: 'round' });
  for (const [x, y, s, a] of mounds) {
    const [hx, hy] = [x + Math.cos(a) * s * 0.7, y + Math.sin(a) * s * 0.7];
    // The spoil: loose earth fanned out from the mouth.
    soft(g, oval(x + Math.cos(a) * s * 1.1, y + Math.sin(a) * s * 1.1, s * 0.62, s * 0.5, a, 14), 0.9, earth[2]);
    const m = blob(x, y, s, 11, 0.22, rnd);
    soft(g, m.map((p, i) => p + (i % 2 ? s * 0.18 : s * 0.12)), 0.25);
    smooth(g, m);
    g.fill(earth[0]).stroke({ width: LINE, color: INK, alpha: 0.3, join: 'round' });
    smooth(g, m.map((p, i) => (i % 2 ? y : x) + (p - (i % 2 ? y : x)) * 0.8 - s * 0.1));
    g.fill(earth[1]);
    smooth(g, m.map((p, i) => (i % 2 ? y : x) + (p - (i % 2 ? y : x)) * 0.4 - s * 0.3));
    g.fill({ color: earth[2], alpha: 0.7 });
    g.poly(oval(hx, hy, s * 0.34, s * 0.26, a, 12)).fill(0x1e160e).stroke({ width: LINE, color: INK, join: 'round' });
    if (rnd() < 0.6) footGrass(g, x + Math.cos(a + Math.PI) * s * 0.7, y + Math.sin(a + Math.PI) * s * 0.7, s * 0.35, rnd);
  }
  for (let i = 0; i < 4; i++) {
    const a = rnd() * TAU;
    const d = r * 0.7 * Math.sqrt(rnd());
    for (let j = 0; j < 4; j++) g.circle(Math.cos(a) * d + (rnd() - 0.5) * r * 0.06, Math.sin(a) * d + (rnd() - 0.5) * r * 0.06, 1.3).fill(0x3a2e1e);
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

// --- Steppe -------------------------------------------------------------------------------------------------

/** Stone baba, a squat carved figure about 3 ft across, strictly from above: rounded shoulders, the head with
 * a carved cap (a brim ring and a knob), plaits cut down its back, the rim of the bowl it holds before its
 * belly; lichen on the stone. */
export function stoneBaba(g: Graphics, r: number, rnd: Rnd, v: number) {
  const t = STONE[[0, 2, 1, 3][v]];
  const R = r * 0.95;
  const rot = rnd() * TAU;
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  const at = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
  soft(g, oval(R * 0.12, R * 0.15, R * 0.95, R * 0.75, rot, 16), 0.28);
  // The bowl's rim, in front (+y) of the belly.
  const [bx, by] = at(0, R * 0.52);
  g.poly(oval(bx, by, R * 0.36, R * 0.24, rot, 14)).fill(t[1]).stroke({ width: LINE, color: INK, join: 'round' });
  g.poly(oval(bx + R * 0.02, by + R * 0.02, R * 0.24, R * 0.14, rot, 12)).fill(t[0]);
  // Shoulders.
  const sh = oval(0, -R * 0.02, R * 0.9, R * 0.55, rot, 22);
  g.poly(sh).fill(t[0]).stroke({ width: OUT, color: INK, join: 'round' });
  g.poly(oval(-R * 0.07, -R * 0.09, R * 0.78, R * 0.44, rot, 20)).fill(t[1]);
  // Plaits down the back (-y).
  for (const k of [-1, 1]) {
    const [x0, y0] = at(k * R * 0.14, -R * 0.3);
    const [x1, y1] = at(k * R * 0.17, -R * 0.52);
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: R * 0.11, color: t[0], cap: 'round' });
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: R * 0.05, color: t[2], cap: 'round' });
  }
  // The head and its cap.
  g.circle(0, 0, R * 0.42).fill(t[0]).stroke({ width: LINE, color: INK });
  g.circle(-R * 0.04, -R * 0.04, R * 0.34).fill(t[2]);
  g.circle(0, 0, R * 0.24).stroke({ width: LINE * 0.75, color: INK, alpha: 0.85 });
  g.circle(-R * 0.03, -R * 0.03, R * 0.1).fill(t[3]).stroke({ width: LINE * 0.75, color: INK });
  // Lichen.
  for (let i = 0; i < 4; i++) {
    const [x, y] = at((rnd() - 0.5) * R * 1.3, (rnd() - 0.5) * R * 0.7);
    g.circle(x, y, R * (0.05 + 0.04 * rnd())).fill({ color: [0xc8b45a, 0x9aa070, 0xd8d4b8][i % 3], alpha: 0.8 });
  }
}

/** Horse skull, about 2 ft, bleached, from above: the rounded braincase, the eye rims standing out at its
 * sides, the long tapering muzzle, the nostrils' notch and the front teeth at its tip; look 1 the lower jaw
 * beside it, look 2 grass through an eye, look 3 weathered yellower. */
export function horseSkull(g: Graphics, r: number, rnd: Rnd, v: number) {
  const b = v === 3 ? [0xa8986e, 0xd0c49e, 0xeae0c0] : BONE;
  const L = r * 0.92;
  const rot = rnd() * TAU;
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  const P = (pts: number[]) => pts.map((_, i) => (i % 2 ? pts[i - 1] * s + pts[i] * c : pts[i] * c - pts[i + 1] * s));
  soft(g, P(oval(L * 0.06, L * 0.1, L, L * 0.45, 0, 14)), 0.3);
  if (v === 1) {
    const jaw = P([L * 0.95, L * 0.3, -L * 0.2, L * 0.5, -L * 0.35, L * 0.85, -L * 0.25, L * 0.92, -L * 0.1, L * 0.6, L * 0.95, L * 0.38]);
    g.poly(jaw).fill(b[1]).stroke({ width: LINE, color: INK, join: 'round' });
  }
  // The outline: the round braincase at the back, the eye rims flaring out at its sides, the long muzzle.
  const skull = P([-L, 0, -L * 0.92, -L * 0.22, -L * 0.68, -L * 0.3, -L * 0.42, -L * 0.46, -L * 0.22, -L * 0.44, -L * 0.1, -L * 0.24, L * 0.5, -L * 0.15, L * 0.95, -L * 0.1, L, 0, L * 0.95, L * 0.1, L * 0.5, L * 0.15, -L * 0.1, L * 0.24, -L * 0.22, L * 0.44, -L * 0.42, L * 0.46, -L * 0.68, L * 0.3, -L * 0.92, L * 0.22]);
  smooth(g, skull);
  g.fill(b[0]).stroke({ width: LINE, color: INK, join: 'round' });
  smooth(g, skull.map((p) => p * 0.84 - L * 0.04));
  g.fill(b[1]);
  g.poly(P(oval(-L * 0.68, -L * 0.06, L * 0.2, L * 0.13, 0, 10))).fill(b[2]);
  // Eye sockets in the rims, the nasal seam, the nostrils' notch, the front teeth.
  for (const k of [-1, 1]) g.poly(P(oval(-L * 0.32, k * L * 0.34, L * 0.1, L * 0.07, 0, 10))).fill(0x3a3226).stroke({ width: 1.2, color: INK });
  g.moveTo(...(P([-L * 0.15, 0]) as [number, number])).lineTo(...(P([L * 0.6, 0]) as [number, number])).stroke({ width: 1.2, color: b[0] });
  g.poly(P([L * 0.62, -L * 0.03, L * 0.78, -L * 0.08, L * 0.78, L * 0.08, L * 0.62, L * 0.03])).fill(0x5a4e3a);
  for (const k of [-0.05, 0.05]) g.moveTo(...(P([L * 0.88, k * L]) as [number, number])).lineTo(...(P([L * 0.98, k * L]) as [number, number]));
  g.stroke({ width: 1, color: b[0] });
  if (v === 2) {
    const [x, y] = P([-L * 0.22, L * 0.36]);
    footGrass(g, x, y, L * 0.28, rnd);
  }
}

// --- Savanna ------------------------------------------------------------------------------------------------

/** Termite mound, about 8 ft across and as tall, from above: a lumpy red-earth base stepping up to a few
 * chimneys, each a stack of rounded tiers to a vent at its tip, runnels down its sides; look 3 a low dome
 * with many small vents, look 2 paler earth. */
export function termiteMound(g: Graphics, r: number, rnd: Rnd, v: number) {
  const e = v === 2 ? [0x7e6048, 0xa8886a, 0xc8ae8a, 0xe2d0b0] : [0x7e4228, 0xa8623c, 0xc8865a, 0xe2b07e];
  const R = r * 0.9;
  // The base: a lumpy heap of rounded lumps, one ink edge round them all.
  const base: number[][] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rnd() * 0.5;
    const s = R * (0.3 + 0.12 * rnd());
    base.push([Math.cos(a) * (R - s) * (0.8 + 0.2 * rnd()), Math.sin(a) * (R - s) * (0.8 + 0.2 * rnd()), s]);
  }
  base.push([0, 0, R * 0.55]);
  soft(g, blob(R * 0.16, R * 0.2, R * 1.02, 14, 0.15, rnd), 0.32);
  for (const [x, y, s] of base) g.circle(x, y, s + OUT).fill(INK);
  for (const [x, y, s] of base) g.circle(x, y, s).fill(e[0]);
  for (const [x, y, s] of base) g.circle(x - s * 0.2, y - s * 0.22, s * 0.78).fill(shade(e[1], 1 + 0.08 * lit(Math.atan2(y, x))));
  // Chimneys: stacks of rounded tiers, each smaller, a crescent of shade on the SE of each, a vent at the tip.
  const spires: number[][] = [];
  const k = v === 3 ? 5 : 2 + (v % 2) + Math.floor(rnd() * 2);
  for (let i = 0; i < k; i++) {
    const a = rnd() * TAU;
    const d = i === 0 ? R * 0.06 : R * (0.32 + 0.2 * rnd());
    spires.push([Math.cos(a) * d, Math.sin(a) * d, v === 3 ? R * (0.16 + 0.05 * rnd()) : i === 0 ? R * 0.5 : R * (0.24 + 0.08 * rnd())]);
  }
  spires.sort((p, q) => p[2] - q[2]);
  for (const [x, y, s] of spires) {
    const tiers = v === 3 ? 1 : 3;
    for (let t = 0; t < tiers; t++) {
      const sz = s * (1 - t * 0.3);
      const [cx, cy] = [x - s * 0.05 * t, y - s * 0.05 * t];
      const p = blob(cx, cy, sz, 10, 0.18, rnd);
      if (t === 0) g.poly(p).fill(e[0]).stroke({ width: LINE, color: INK, join: 'round' });
      else g.poly(p).fill({ color: e[0], alpha: 0.5 });
      g.poly(p.map((q, i) => (i % 2 ? cy : cx) + (q - (i % 2 ? cy : cx)) * 0.82 - sz * 0.12)).fill(e[1]);
      g.poly(p.map((q, i) => (i % 2 ? cy : cx) + (q - (i % 2 ? cy : cx)) * 0.42 - sz * 0.34)).fill({ color: e[2], alpha: 0.9 });
    }
    const top = s * (tiers === 3 ? 0.4 : 1);
    g.circle(x - s * 0.1, y - s * 0.1, Math.max(1.8, top * 0.3)).fill(0x2a160c).stroke({ width: LINE * 0.75, color: INK });
  }
  for (let i = 0; i < 4; i++) {
    const a = rnd() * TAU;
    tuft(g, Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86, 6, R * 0.2, R * 0.05, [0xb0a050, 0x988a44, 0xc8b868], rnd);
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
