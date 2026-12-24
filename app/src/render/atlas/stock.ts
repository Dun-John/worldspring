import { Graphics } from 'pixi.js';
import { FT, INK, blob, oval, shade } from './common';
import { LINE } from '../pen';
import { band, beastOutline } from './square';
import { inked } from './street';

// 0.68: a farm's stock besides the cattle market's cows and sheep (`square.ts`), from straight above, noses toward +x.

type Prof = [number, number][];
const SIDES = [-1, 1] as const;

/** Pig (about 4.5 ft): a long round barrel, flop ears over the eyes, a flat pink snout, a curl of tail; pink (v0), pink
 * with black spots (v1), black with a white saddle (v2), ginger (v3). */
export function pig(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const [dark, mid, light] = [
    [0xc08878, 0xdea896, 0xf2c8b6],
    [0xc08c7a, 0xdcaa94, 0xf0c8b2],
    [0x24201e, 0x383230, 0x5a5250],
    [0x8a4a22, 0xb06a36, 0xcc8a54],
  ][v];
  const snout = v === 2 ? 0x6a5854 : 0xe8a090;
  const prof: Prof = [
    [-2.05, 0], [-1.98, 0.4], [-1.7, 0.74], [-1.1, 0.9], [-0.3, 0.94], [0.45, 0.86], [0.95, 0.7], [1.3, 0.58], [1.65, 0.44], [1.95, 0.3], [2.15, 0.26], [2.2, 0],
  ];
  const tilt = [0.1, -0.12, 0.08, -0.06][v];
  const bend = (x: number) => (x > 0.8 ? tilt * (x - 0.8) * (x - 0.8) : 0);
  const at = (x: number, y: number): [number, number] => [x * FT, (y + bend(x)) * FT];
  const t = v % 2 ? 1 : -1;
  inked(g, () => g.moveTo(...at(-1.95, 0)).quadraticCurveTo(...at(-2.45, t * 0.05), ...at(-2.3, t * 0.3)).quadraticCurveTo(...at(-2.1, t * 0.35), ...at(-2.25, t * 0.08)), 1.6, mid);
  g.poly(beastOutline(prof, 1, 0, 0, bend)).fill(dark).stroke({ width: LINE + 0.6, color: INK, join: 'round' });
  g.poly(beastOutline(prof, 0.9, 0.02, -0.05, bend)).fill(mid);
  if (v === 1) for (const [x, y, s] of [[-1.2, 0.35, 0.34], [-0.3, -0.4, 0.3], [0.4, 0.3, 0.24], [-1.5, -0.4, 0.2]]) g.poly(blob(x * FT, y * FT, s * FT, 9, 0.4, rnd)).fill(0x3a302c);
  if (v === 2) g.poly(band(prof, 0.1, 0.75, bend, rnd)).fill(0xe8dcd0);
  g.poly(oval(-0.9 * FT, -0.38 * FT, 0.85 * FT, 0.26 * FT, 0, 14)).fill({ color: light, alpha: 0.75 });
  g.moveTo(...at(-1.7, 0)).lineTo(...at(0.7, 0)).stroke({ width: 1.2, color: shade(dark, 0.85), alpha: 0.45 });
  g.poly(oval(...at(2.08, 0), 0.13 * FT, 0.26 * FT, 0, 10)).fill(snout).stroke({ width: 1.2, color: INK });
  for (const sy of SIDES) g.poly([...at(1.12, sy * 0.2), ...at(1.05, sy * 0.66), ...at(1.6, sy * 0.52)]).fill(shade(mid, 0.93)).stroke({ width: 1.3, color: INK, join: 'round' });
}

/** Goat (about 4 ft): lean, a ridge of hair down its back, ears out sideways, horns swept back from the poll, a beard;
 * white (v0), brown with a black stripe (v1), black and white (v2), grey (v3). */
export function goat(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const [dark, mid, light] = [
    [0xb8b0a0, 0xdcd4c4, 0xf4eee2],
    [0x6e4a2c, 0x96683e, 0xb88a5a],
    [0x1e1c1c, 0x34302e, 0x56504c],
    [0x5e5a56, 0x85807a, 0xa8a29a],
  ][v];
  const prof: Prof = [
    [-1.85, 0], [-1.8, 0.36], [-1.5, 0.58], [-0.9, 0.62], [-0.2, 0.66], [0.4, 0.54], [0.8, 0.36], [1.15, 0.27], [1.45, 0.29], [1.8, 0.23], [2.12, 0.15], [2.2, 0],
  ];
  const tilt = [0.14, -0.1, 0.1, -0.14][v];
  const bend = (x: number) => (x > 0.4 ? tilt * (x - 0.4) * (x - 0.4) : 0);
  const at = (x: number, y: number): [number, number] => [x * FT, (y + bend(x)) * FT];
  g.poly([...at(-1.75, -0.14), ...at(-2.2, 0.08), ...at(-1.75, 0.16)]).fill(dark).stroke({ width: 1.2, color: INK, join: 'round' });
  for (const sy of SIDES) g.poly(oval(...at(1.3, sy * 0.48), 0.12 * FT, 0.27 * FT, sy * 0.35, 9)).fill(mid).stroke({ width: 1.2, color: INK });
  g.poly(beastOutline(prof, 1, 0, 0, bend)).fill(dark).stroke({ width: LINE + 0.4, color: INK, join: 'round' });
  g.poly(beastOutline(prof, 0.88, 0.02, -0.04, bend)).fill(mid);
  if (v === 2) g.poly(band(prof, -1.0, 0.0, bend, rnd)).fill(0xe8e0d2);
  g.poly(oval(-0.8 * FT, -0.27 * FT, 0.8 * FT, 0.18 * FT, 0, 12)).fill({ color: light, alpha: 0.75 });
  for (let i = 0; i < 9; i++) {
    const x = -1.6 + i * 0.25;
    g.moveTo(...at(x, -0.05)).lineTo(...at(x - 0.18, 0.1));
  }
  g.stroke({ width: 1.5, color: v === 1 ? 0x2a1c12 : shade(dark, 0.8), alpha: 0.85, cap: 'round' });
  for (const sy of SIDES) g.circle(...at(1.62, sy * 0.22), 1.1).fill(INK);
  for (const [w, c] of [
    [4.4, INK],
    [2.4, 0xbcae90],
  ] as const) {
    for (const sy of SIDES) g.moveTo(...at(1.42, sy * 0.12)).quadraticCurveTo(...at(0.95, sy * 0.2), ...at(0.62, sy * 0.46));
    g.stroke({ width: w, color: c, cap: 'round' });
  }
}

/** Hens pecking about (a patch about 6 ft across): four or five, each its own colour and way, a red comb and a fan of
 * tail, a cock with a dark green tail among them, grain on the ground. */
export function hens(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  for (let i = 0; i < 16; i++) g.circle((rnd() - 0.5) * 5 * FT, (rnd() - 0.5) * 5 * FT, 0.9).fill({ color: 0xe0c070, alpha: 0.8 });
  const coats = [0xb06a34, 0xe8e0d0, 0x8a4a26, 0x3a3230, 0xc89a5a];
  const n = 4 + (v & 1);
  const turn = rnd() * 6.28;
  for (let k = 0; k < n; k++) {
    const a = turn + (k / n) * Math.PI * 2 + (rnd() - 0.5) * 0.6;
    const d = (1.35 + 0.75 * rnd()) * FT;
    const [x, y, face] = [Math.cos(a) * d, Math.sin(a) * d, rnd() * Math.PI * 2];
    const cock = k === 0;
    const s = (cock ? 0.78 : 0.62) * FT;
    const [c, si] = [Math.cos(face), Math.sin(face)];
    const at = (u: number, w: number): [number, number] => [x + (c * u - si * w) * s, y + (si * u + c * w) * s];
    const coat = cock ? 0x9a4420 : coats[(k + v) % coats.length];
    g.poly(oval(x + 1.5, y + 2, s * 0.95, s * 0.7, face, 10)).fill({ color: 0x000000, alpha: 0.16 });
    // The tail's fan.
    g.poly([...at(-0.55, -0.22), ...at(-1.45, -0.5), ...at(-1.6, 0), ...at(-1.45, 0.5), ...at(-0.55, 0.22)]).fill(cock ? 0x24483a : shade(coat, 0.75)).stroke({ width: 1.2, color: INK, join: 'round' });
    g.poly(oval(x, y, s * 0.88, s * 0.58, face, 12)).fill(coat).stroke({ width: 1.5, color: INK });
    for (const sy of SIDES) g.poly(oval(...at(-0.12, sy * 0.34), s * 0.5, s * 0.17, face, 8)).fill(shade(coat, 0.84));
    g.poly(oval(...at(0.05, -0.1), s * 0.32, s * 0.14, face, 8)).fill({ color: 0xffffff, alpha: 0.22 });
    // Head, beak, comb.
    g.poly([...at(1.12, -0.12), ...at(1.42, 0), ...at(1.12, 0.12)]).fill(0xe0a83a).stroke({ width: 0.9, color: INK });
    g.circle(...at(0.92, 0), s * 0.29).fill(shade(coat, 1.1)).stroke({ width: 1.2, color: INK });
    g.moveTo(...at(0.68, 0)).lineTo(...at(1.12, 0)).stroke({ width: cock ? 3 : 2.1, color: 0xc4302a, cap: 'round' });
  }
}
