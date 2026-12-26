import { Graphics } from 'pixi.js';
import { FT, INK, WOOD, blob, oval, shade } from './common';
import { LINE } from '../pen';
import { band, beastOutline } from './square';
import { inked } from './street';

// 0.68: a farm's stock besides the cattle market's cows and sheep (`square.ts`), from straight above, noses toward +x;
// and the scarecrow that keeps the birds off the crops.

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

/** Scarecrow (5 ft across the arms), facing +x: an old coat on a crossbar, straw at the cuffs and the hem, a hat over
 * a sacking face; a blue coat and straw hat (v0), a red coat and brown felt hat (v1), a green coat and a bare sack
 * head tied with string (v2), a brown coat and grey hat, a crow perched on its arm (v3). */
export function scarecrow(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const coat = [0x4e6a8a, 0xa04a38, 0x5e7a42, 0x86643e][v];
  const patch = [0xc89a4a, 0x5a6e80, 0xb8643a, 0xa8a068][v];
  const [straw, sack] = [0xe2c25e, 0xd6b987];
  // The crossbar's ends past the hands, and straw out of the cuffs and from under the coat.
  inked(g, () => g.moveTo(0, -2.55 * FT).lineTo(0, 2.55 * FT), 0.2 * FT, WOOD[2]);
  const tufts = () => {
    for (const s of SIDES) for (const d of [-0.34, -0.12, 0.12, 0.34]) g.moveTo(d * 0.5 * FT, s * 1.85 * FT).lineTo(d * 1.3 * FT, s * (2.42 - Math.abs(d) * 0.5) * FT);
    for (const y of [-0.5, 0.1, 0.55]) g.moveTo(-0.5 * FT, y * FT).lineTo((-1.02 - rnd() * 0.12) * FT, y * 1.3 * FT);
  };
  inked(g, tufts, 1.7, straw);
  // The coat: a sleeve down each arm, wider at the cuff, the back's hem ragged.
  const w = () => (rnd() - 0.5) * 0.12;
  const pts: [number, number][] = [
    [0.36, -1.98], [0.34, -1.1], [0.62, -0.62], [0.68, 0], [0.62, 0.62], [0.34, 1.1], [0.36, 1.98], [-0.4 + w(), 2.0], [-0.42, 1.1],
    [-0.88 + w(), 0.76], [-0.68, 0.45], [-0.96 + w(), 0.16], [-0.74, -0.14], [-0.94 + w(), -0.44], [-0.8, -0.78], [-0.42, -1.1], [-0.4 + w(), -2.0],
  ];
  g.poly(pts.flatMap(([x, y]) => [x * FT, y * FT])).fill(coat).stroke({ width: LINE + 0.4, color: INK, join: 'round' });
  for (const s of SIDES) g.moveTo(-0.24 * FT, s * 0.95 * FT).lineTo(-0.2 * FT, s * 1.85 * FT);
  g.stroke({ width: 2.4, color: shade(coat, 0.75), cap: 'round' });
  // A patch on one sleeve.
  const t = v % 2 ? -1 : 1;
  g.rect(-0.2 * FT, (t * 1.45 - 0.22) * FT, 0.42 * FT, 0.44 * FT).fill(patch).stroke({ width: 1, color: INK });
  if (v === 2) {
    // The sack's gathered top, its string and a seam.
    g.poly(blob(0.08 * FT, 0, 0.62 * FT, 11, 0.12, rnd)).fill(sack).stroke({ width: LINE, color: INK, join: 'round' });
    g.poly(oval(-0.06 * FT, -0.12 * FT, 0.32 * FT, 0.26 * FT, 0, 10)).fill(shade(sack, 1.12));
    for (let i = 0; i < 6; i++) g.moveTo(0.08 * FT, 0).lineTo((0.08 + Math.cos(i * 1.05) * 0.42) * FT, Math.sin(i * 1.05) * 0.42 * FT);
    g.stroke({ width: 1.1, color: shade(sack, 0.68), cap: 'round' });
    g.circle(0.08 * FT, 0, 0.14 * FT).fill(0x9a5a34).stroke({ width: 1, color: INK });
  } else {
    // The hat: a floppy brim, its band and the crown, dented.
    const hat = [0xd8b254, 0x7a5434, 0, 0x7c7660][v];
    const band = [0xa8432e, 0x3e2c20, 0, 0x4a3a34][v];
    g.poly(blob(0.1 * FT, 0, 0.86 * FT, 11, 0.2, rnd)).fill(hat).stroke({ width: LINE + 0.4, color: INK, join: 'round' });
    if (v === 0) {
      for (let i = 0; i < 14; i++) g.moveTo((0.1 + Math.cos(i * 0.449) * 0.5) * FT, Math.sin(i * 0.449) * 0.5 * FT).lineTo((0.1 + Math.cos(i * 0.449) * 0.7) * FT, Math.sin(i * 0.449) * 0.7 * FT);
      g.stroke({ width: 1.1, color: shade(hat, 0.75) });
    }
    g.poly(oval(0.1 * FT, 0, 0.52 * FT, 0.44 * FT, 0, 14)).fill(band).stroke({ width: 1.2, color: INK });
    g.poly(oval(0.09 * FT, 0, 0.43 * FT, 0.35 * FT, 0, 14)).fill(shade(hat, 1.12));
    // (Pinched at the front.)
    for (const s of SIDES) g.moveTo(0.42 * FT, s * 0.06 * FT).quadraticCurveTo(0.2 * FT, s * 0.08 * FT, 0.02 * FT, s * 0.2 * FT);
    g.stroke({ width: 1.4, color: shade(hat, 0.7), cap: 'round' });
  }
  if (v === 3) {
    // The crow, looking back at the hat.
    const y = 1.55 * FT;
    g.poly([-0.1 * FT, y + 0.3 * FT, -0.22 * FT, y + 0.85 * FT, 0.22 * FT, y + 0.85 * FT, 0.1 * FT, y + 0.3 * FT]).fill(0x26262e).stroke({ width: 1, color: INK, join: 'round' });
    g.poly(oval(0, y, 0.27 * FT, 0.45 * FT, 0, 12)).fill(0x34343e).stroke({ width: 1.2, color: INK });
    g.poly(oval(-0.08 * FT, y + 0.02 * FT, 0.08 * FT, 0.3 * FT, 0, 8)).fill(0x5c6076);
    g.poly([-0.09 * FT, y - 0.62 * FT, 0, y - 0.9 * FT, 0.09 * FT, y - 0.62 * FT]).fill(0x8a8478).stroke({ width: 0.9, color: INK });
    g.circle(0, y - 0.48 * FT, 0.2 * FT).fill(0x34343e).stroke({ width: 1, color: INK });
  }
}
