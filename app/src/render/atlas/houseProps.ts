// What stands by houses' walls and in their gardens (ids 118-127, `battle::kinds::HOUSE`): straight down
// from above, at true size (a foot `FT`), drawn along x with the front toward +y and the wall behind (-y).
import { Graphics } from 'pixi.js';
import { FT, INK, IRON, WOOD, blob, oval, shade } from './common';
import { LINE, OUT } from '../pen';
import { STONE, moss } from './stones';
import { bevel } from './yard';
import { flower5 } from './garden';

const WATER = [0x1e4a5c, 0x3a7f8a, 0x6ab0a8];
const SOIL = [0x3a2a1c, 0x54402a];

/** A ring of staves seen from above: the outer edge inked, stave joints round it, two hoops, the inside
 * (radius `inner`) left for what the vessel holds. */
function staves(g: Graphics, x: number, y: number, R: number, inner: number, n = 16) {
  g.circle(x, y, R).fill(WOOD[1]).stroke({ width: OUT, color: INK });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    g.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner).lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R);
  }
  g.stroke({ width: 1, color: WOOD[0], alpha: 0.8 });
  g.circle(x, y, R - 1.5).stroke({ width: 1.6, color: IRON[1] });
  g.moveTo(x - R + 1.5, y).arc(x, y, R - 1.5, Math.PI, Math.PI * 1.5).stroke({ width: 1.2, color: IRON[3], alpha: 0.8 });
  g.circle(x, y, inner).stroke({ width: LINE, color: INK });
}

/** Water seen in a vessel: dark under the NW rim, a ripple and a glint. */
function water(g: Graphics, x: number, y: number, r: number) {
  g.circle(x, y, r).fill(WATER[1]);
  g.moveTo(x - r, y).arc(x, y, r, Math.PI, Math.PI * 1.5).stroke({ width: r * 0.3, color: WATER[0], alpha: 0.7 });
  g.moveTo(x - r * 0.2, y + r * 0.25).quadraticCurveTo(x + r * 0.1, y + r * 0.05, x + r * 0.45, y + r * 0.25).stroke({ width: 1.2, color: WATER[2], cap: 'round' });
  g.poly(oval(x + r * 0.25, y - r * 0.3, r * 0.18, r * 0.1, -0.4, 10)).fill({ color: 0xe6f4ec, alpha: 0.75 });
}

/** Water butt, 3 ft across: a lidded barrel (v0); open, rain water in it (v1); open under a downpipe from
 * the gutter on the wall behind (v2); a square stone cistern (v3). */
export function waterButt(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const R = 1.5 * FT;
  if (v === 3) {
    const h = 1.4 * FT;
    bevel(g, -h, -h, h, h, 0.35 * FT, STONE[0], OUT);
    g.rect(-h + 0.4 * FT, -h + 0.4 * FT, 2 * h - 0.8 * FT, 2 * h - 0.8 * FT).fill(WATER[1]).stroke({ width: LINE, color: INK });
    g.rect(-h + 0.4 * FT, -h + 0.4 * FT, 2 * h - 0.8 * FT, 0.25 * FT).fill({ color: WATER[0], alpha: 0.7 });
    moss(g, -h * 0.7, h * 0.75, 0.35 * FT, rnd);
    return;
  }
  staves(g, 0, 0, R, R * 0.8);
  if (v === 0) {
    // The lid in two boards, a handle across them.
    g.circle(0, 0, R * 0.8).fill(WOOD[2]).stroke({ width: LINE, color: INK });
    g.moveTo(-R * 0.78, 0).lineTo(R * 0.78, 0).stroke({ width: 1.2, color: WOOD[0] });
    g.rect(-R * 0.35, -R * 0.08, R * 0.7, R * 0.16).fill(WOOD[1]).stroke({ width: 1.2, color: INK });
    return;
  }
  water(g, 0, 0, R * 0.78);
  if (v === 2) {
    // The downpipe's elbow over the water from the wall.
    g.rect(-0.22 * FT, -R - 0.3 * FT, 0.44 * FT, R * 0.9).fill(IRON[1]).stroke({ width: LINE, color: INK });
    g.rect(-0.12 * FT, -R - 0.3 * FT, 0.12 * FT, R * 0.9).fill(IRON[3]);
  }
}

/** Flower tub, a half barrel 2 1/2 ft across: red geraniums (v0); yellow marigolds (v1); kitchen herbs
 * (v2); a square planked box of white daisies (v3). */
export function flowerTub(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const R = 1.25 * FT;
  const inner = R * 0.78;
  if (v === 3) {
    const h = 1.15 * FT;
    bevel(g, -h, -h, h, h, 0.2 * FT, WOOD, OUT);
    g.rect(-h + 0.25 * FT, -h + 0.25 * FT, 2 * h - 0.5 * FT, 2 * h - 0.5 * FT).fill(SOIL[0]);
  } else {
    staves(g, 0, 0, R, inner, 14);
    g.circle(0, 0, inner).fill(SOIL[0]);
  }
  const leaf = v === 2 ? 0x4e7a34 : 0x3e6a2a;
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * inner * 0.55;
    g.circle(Math.cos(a) * d, Math.sin(a) * d, inner * 0.32).fill(leaf).stroke({ width: 1, color: shade(leaf, 0.6) });
  }
  if (v === 2) {
    for (let i = 0; i < 12; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * inner * 0.7;
      g.circle(Math.cos(a) * d, Math.sin(a) * d, 1.5).fill(0x8ab05a);
    }
    return;
  }
  const [petal, eye] = v === 0 ? [0xd23a2a, 0xf0d060] : v === 1 ? [0xf0b020, 0x8a4a10] : [0xf4f0e6, 0xe8c030];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd() * 0.6;
    const d = inner * (0.3 + 0.3 * rnd());
    flower5(g, Math.cos(a) * d, Math.sin(a) * d, 0.32 * FT, petal, eye, rnd() * 6);
  }
}

/** Handcart, 6 ft over its shafts (toward +x) and 3 1/2 ft across its wheels: an open planked box on two
 * wheels; empty (v0), with grain sacks (v1), cut logs (v2), turnips (v3). */
export function handcart(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const [x0, x1, w] = [-3 * FT, 0.6 * FT, 1.25 * FT];
  // The shafts and their cross handle.
  for (const s of [-1, 1]) g.rect(x1 - 0.2 * FT, s * w * 0.75 - 0.12 * FT, 2.55 * FT, 0.24 * FT).fill(WOOD[2]).stroke({ width: LINE, color: INK });
  g.rect(x1 + 2.1 * FT, -w * 0.8, 0.24 * FT, w * 1.6).fill(WOOD[2]).stroke({ width: LINE, color: INK });
  // Wheels: their rims seen edge on beside the box, an axle under it.
  for (const s of [-1, 1]) {
    g.roundRect(-1.6 * FT, s * (w + 0.22 * FT) - 0.17 * FT, 1.9 * FT, 0.34 * FT, 2).fill(WOOD[0]).stroke({ width: LINE, color: INK });
    g.rect(-1.5 * FT, s * (w + 0.22 * FT) - 0.06 * FT, 1.7 * FT, 0.12 * FT).fill(IRON[2]);
  }
  bevel(g, x0, -w, x1, w, 0.22 * FT, WOOD, OUT);
  g.rect(x0 + 0.22 * FT, -w + 0.22 * FT, x1 - x0 - 0.44 * FT, 2 * w - 0.44 * FT).fill(shade(WOOD[1], 0.85));
  for (const f of [-0.33, 0.33]) g.moveTo(x0 + 0.22 * FT, f * w).lineTo(x1 - 0.22 * FT, f * w);
  g.stroke({ width: 1, color: WOOD[0], alpha: 0.8 });
  const mid = (x0 + x1) / 2;
  if (v === 1) {
    for (const [dx, dy] of [[-0.7, -0.3], [0.6, 0.25], [-0.1, 0.45]]) {
      const [sx, sy] = [mid + dx * FT, dy * FT];
      g.poly(blob(sx, sy, 0.75 * FT, 9, 0.15, rnd)).fill(0xc8b080).stroke({ width: LINE, color: INK });
      g.circle(sx - 0.15 * FT, sy - 0.15 * FT, 0.3 * FT).fill(0xe0cca0);
    }
  } else if (v === 2) {
    for (let i = 0; i < 4; i++) {
      const y = -w + 0.45 * FT + i * 0.6 * FT;
      g.roundRect(x0 + 0.35 * FT, y - 0.27 * FT, x1 - x0 - 0.7 * FT, 0.54 * FT, 0.27 * FT).fill(0x7a5a3a).stroke({ width: LINE, color: INK });
      g.circle(x1 - 0.55 * FT, y, 0.2 * FT).fill(0xd8b080).stroke({ width: 1, color: shade(0xd8b080, 0.6) });
    }
  } else if (v === 3) {
    for (let i = 0; i < 9; i++) {
      const [tx, ty] = [x0 + 0.6 * FT + rnd() * (x1 - x0 - 1.2 * FT), (rnd() - 0.5) * (2 * w - 0.8 * FT)];
      g.circle(tx, ty, 0.3 * FT).fill(0xe6dccc).stroke({ width: 1, color: INK });
      g.circle(tx - 0.05 * FT, ty - 0.05 * FT, 0.17 * FT).fill(0x9a4a8a);
      g.moveTo(tx, ty).lineTo(tx + 0.3 * FT, ty - 0.3 * FT).stroke({ width: 1.6, color: 0x4e7a34, cap: 'round' });
    }
  }
}

/** A hen from above, 1 ft long: a plump oval body, its tail up behind, a red comb at the head. */
function hen(g: Graphics, x: number, y: number, a: number, brown: boolean) {
  const body = brown ? 0xa8643a : 0xf0ece0;
  g.poly(oval(x, y, 0.5 * FT, 0.32 * FT, a, 12)).fill(body).stroke({ width: 1.2, color: INK });
  const [c, s] = [Math.cos(a), Math.sin(a)];
  g.circle(x + c * 0.45 * FT, y + s * 0.45 * FT, 0.16 * FT).fill(body).stroke({ width: 1, color: INK });
  g.circle(x + c * 0.5 * FT, y + s * 0.5 * FT, 0.06 * FT).fill(0xc8302a);
  g.poly(oval(x - c * 0.1 * FT, y - s * 0.1 * FT, 0.25 * FT, 0.15 * FT, a, 8)).fill(shade(body, 0.85));
}

/** Hen house, 5 ft by 4: a gabled shingle roof, its ridge along x, a ramp down from its pop hole to the
 * front, hens about it (v0, v2); a round wattle coop under a thatched cone (v1, v3). */
export function chickenCoop(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  if (v % 2 === 1) {
    const R = 1.9 * FT;
    g.circle(0, -0.2 * FT, R).fill(0xc8a050).stroke({ width: OUT, color: INK });
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      g.moveTo(Math.cos(a) * R * 0.15, -0.2 * FT + Math.sin(a) * R * 0.15).lineTo(Math.cos(a) * R * 0.96, -0.2 * FT + Math.sin(a) * R * 0.96);
    }
    g.stroke({ width: 1, color: 0x8a6a2a, alpha: 0.7 });
    g.moveTo(-R, -0.2 * FT).arc(0, -0.2 * FT, R, Math.PI, Math.PI * 1.5).stroke({ width: R * 0.2, color: 0xe8c878, alpha: 0.55 });
    g.circle(0, -0.2 * FT, 0.25 * FT).fill(0x8a6a2a).stroke({ width: 1, color: INK });
    if (v === 3) hen(g, 1.1 * FT, 1.5 * FT, 0.4, true);
    return;
  }
  const [hx, y0, y1] = [2.5 * FT, -2 * FT, 0.9 * FT];
  // The ramp first, under the eave.
  g.rect(-0.35 * FT, y1 - 0.2 * FT, 0.7 * FT, 1 * FT).fill(WOOD[2]).stroke({ width: LINE, color: INK });
  for (let i = 1; i < 4; i++) g.moveTo(-0.35 * FT, y1 + i * 0.22 * FT).lineTo(0.35 * FT, y1 + i * 0.22 * FT);
  g.stroke({ width: 1, color: WOOD[0] });
  const mid = (y0 + y1) / 2;
  const shingle = [0x5a4a3a, 0x7a6450, 0x9a8468];
  g.rect(-hx, y0, 2 * hx, mid - y0).fill(shingle[2]).stroke({ width: OUT, color: INK });
  g.rect(-hx, mid, 2 * hx, y1 - mid).fill(shingle[1]).stroke({ width: OUT, color: INK });
  for (const [a, b] of [[y0, mid], [mid, y1]]) {
    for (let y = a + 0.4 * FT; y < b - 0.1 * FT; y += 0.4 * FT) g.moveTo(-hx + 1, y).lineTo(hx - 1, y);
  }
  g.stroke({ width: 1, color: shingle[0], alpha: 0.7 });
  g.moveTo(-hx, mid).lineTo(hx, mid).stroke({ width: 2.2, color: shingle[0] });
  hen(g, 1.5 * FT, 1.4 * FT, 2.6 + rnd() * 0.4, v === 2);
  if (v === 0) hen(g, -1.7 * FT, 1.2 * FT, 0.3, true);
}

/** Dog kennel, 3 ft by 4, its door toward +y: a gabled board roof, its ridge front to back; a dog asleep
 * in front of it (v0), lying out on its side (v1), a bowl by it (v2), a chain to a ring (v3). */
export function kennel(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const [hw, y0, y1] = [1.3 * FT, -2 * FT, 0.9 * FT];
  g.rect(-hw, y0, hw, y1 - y0).fill(WOOD[2]).stroke({ width: OUT, color: INK });
  g.rect(0, y0, hw, y1 - y0).fill(WOOD[1]).stroke({ width: OUT, color: INK });
  for (let y = y0 + 0.5 * FT; y < y1; y += 0.5 * FT) g.moveTo(-hw + 1, y).lineTo(hw - 1, y);
  g.stroke({ width: 1, color: WOOD[0], alpha: 0.7 });
  g.moveTo(0, y0).lineTo(0, y1).stroke({ width: 2.2, color: WOOD[0] });
  const coat = [0x8a5a2a, 0x3a3028, 0xc8a878, 0x6a6058][Math.floor(rnd() * 4)];
  if (v === 0) {
    // Curled nose to tail, a round of fur, ears, the tail round its nose.
    g.circle(0.2 * FT, 1.45 * FT, 0.62 * FT).fill(coat).stroke({ width: LINE, color: INK });
    g.circle(0.5 * FT, 1.3 * FT, 0.28 * FT).fill(shade(coat, 1.12)).stroke({ width: 1, color: INK });
    g.moveTo(-0.3 * FT, 1.7 * FT).quadraticCurveTo(0.1 * FT, 2.05 * FT, 0.6 * FT, 1.75 * FT).stroke({ width: 3, color: shade(coat, 0.8), cap: 'round' });
  } else if (v === 1) {
    g.poly(oval(-0.1 * FT, 1.45 * FT, 1.05 * FT, 0.45 * FT, 0.1, 14)).fill(coat).stroke({ width: LINE, color: INK });
    g.circle(1.0 * FT, 1.55 * FT, 0.35 * FT).fill(coat).stroke({ width: LINE, color: INK });
    g.moveTo(-1.1 * FT, 1.35 * FT).lineTo(-1.6 * FT, 1.1 * FT).stroke({ width: 3, color: shade(coat, 0.8), cap: 'round' });
  } else if (v === 2) {
    g.circle(0.9 * FT, 1.4 * FT, 0.42 * FT).fill(IRON[2]).stroke({ width: LINE, color: INK });
    g.circle(0.9 * FT, 1.4 * FT, 0.28 * FT).fill(WATER[1]);
    g.poly(oval(-0.7 * FT, 1.5 * FT, 0.35 * FT, 0.12 * FT, 0.5, 8)).fill(0xece4d0).stroke({ width: 1, color: INK });
  } else {
    g.circle(-hw - 0.15 * FT, 0.3 * FT, 0.14 * FT).stroke({ width: 1.6, color: IRON[2] });
    const pts: number[] = [];
    for (let i = 0; i <= 8; i++) pts.push(-hw - 0.15 * FT + i * 0.22 * FT, 0.3 * FT + Math.sin(i * 1.1) * 0.12 * FT + i * 0.13 * FT);
    g.poly(pts, false).stroke({ width: 1.6, color: IRON[1] });
  }
}

/** A stone pedestal's square cap, `h` its half side. */
function pedestal(g: Graphics, h: number, tones: readonly number[]) {
  bevel(g, -h, -h, h, h, 0.22 * FT, tones, OUT);
}

/** Garden urn on a 2 ft pedestal: its rim and the bowl's soil from above; trailing ivy (v0), pink
 * flowers (v1), a clipped box ball (v2), dry and empty but for leaves (v3). */
export function gardenUrn(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  pedestal(g, 1.0 * FT, STONE[1]);
  const R = 0.8 * FT;
  g.circle(0, 0, R).fill(STONE[1][2]).stroke({ width: LINE, color: INK });
  g.moveTo(-R, 0).arc(0, 0, R, Math.PI, Math.PI * 1.5).stroke({ width: 2, color: shade(STONE[1][2], 1.15) });
  g.circle(0, 0, R * 0.75).fill(SOIL[0]).stroke({ width: 1, color: INK });
  if (v === 0) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd();
      const [ex, ey] = [Math.cos(a) * R * 1.15, Math.sin(a) * R * 1.15];
      g.moveTo(0, 0).quadraticCurveTo(ex * 0.5 + (rnd() - 0.5) * 6, ey * 0.5, ex, ey).stroke({ width: 1.4, color: 0x2e4a24 });
      g.circle(ex, ey, 2.2).fill(0x46682e);
    }
    g.circle(0, 0, R * 0.45).fill(0x3e6a2a);
  } else if (v === 1) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + rnd();
      flower5(g, Math.cos(a) * R * 0.38, Math.sin(a) * R * 0.38, 0.26 * FT, 0xe890b0, 0xf0e080, rnd() * 6);
    }
  } else if (v === 2) {
    g.circle(0, 0, R * 0.7 + 1.5).fill(INK);
    g.circle(0, 0, R * 0.7).fill(0x2e4a24);
    g.circle(-R * 0.15, -R * 0.15, R * 0.45).fill(0x46682e);
  } else {
    for (let i = 0; i < 4; i++) g.poly(oval((rnd() - 0.5) * R, (rnd() - 0.5) * R, 2.6, 1.4, rnd() * 3, 8)).fill(0xa86a2a);
  }
}

/** Sundial on a 2 ft pedestal: a bronze plate with its hour marks and the gnomon's blade toward the north
 * (-y in the frame), its shadow across the plate; round stone (v0), square (v1), eight-sided (v2), mossy (v3). */
export function sundial(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const R = 0.95 * FT;
  if (v === 1) pedestal(g, R, STONE[1]);
  else if (v === 2) {
    const pts: number[] = [];
    for (let i = 0; i < 8; i++) pts.push(Math.cos(((i + 0.5) / 8) * Math.PI * 2) * R * 1.05, Math.sin(((i + 0.5) / 8) * Math.PI * 2) * R * 1.05);
    g.poly(pts).fill(STONE[1][1]).stroke({ width: OUT, color: INK });
  } else g.circle(0, 0, R).fill(STONE[v === 3 ? 2 : 1][1]).stroke({ width: OUT, color: INK });
  const P = R * 0.68;
  g.circle(0, 0, P).fill(0xa8823a).stroke({ width: LINE, color: INK });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.moveTo(Math.cos(a) * P * 0.72, Math.sin(a) * P * 0.72).lineTo(Math.cos(a) * P * 0.92, Math.sin(a) * P * 0.92);
  }
  g.stroke({ width: 1, color: 0x5a4018 });
  const sun = 0.6 + rnd() * 0.8;
  g.moveTo(0, 0).lineTo(Math.cos(sun) * P * 0.85, Math.sin(sun) * P * 0.85).stroke({ width: 2.4, color: 0x3a2a10, alpha: 0.55, cap: 'round' });
  g.moveTo(0, P * 0.15).lineTo(0, -P * 0.85).stroke({ width: 2, color: 0x6a4a18, cap: 'round' });
  g.moveTo(0.6, P * 0.15).lineTo(0.6, -P * 0.85).stroke({ width: 0.8, color: 0xe0c070 });
  if (v === 3) moss(g, -R * 0.6, R * 0.55, 0.3 * FT, rnd);
}

/** Birdbath on a 2 ft pedestal: a shallow stone basin of water; a sparrow on its rim (v0), plain (v1),
 * leaves afloat (v2), scalloped like a shell (v3). */
export function birdbath(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const R = 1.05 * FT;
  if (v === 3) {
    const pts: number[] = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const k = 1 - 0.07 * Math.abs(Math.sin(a * 5));
      pts.push(Math.cos(a) * R * k, Math.sin(a) * R * k);
    }
    g.poly(pts).fill(STONE[1][2]).stroke({ width: OUT, color: INK });
  } else g.circle(0, 0, R).fill(STONE[1][2]).stroke({ width: OUT, color: INK });
  g.moveTo(-R, 0).arc(0, 0, R, Math.PI, Math.PI * 1.5).stroke({ width: 2, color: shade(STONE[1][2], 1.15) });
  water(g, 0, 0, R * 0.72);
  if (v === 0) {
    const [bx, by] = [R * 0.62, -R * 0.55];
    g.poly(oval(bx, by, 0.28 * FT, 0.16 * FT, 2.4, 10)).fill(0x8a6a4a).stroke({ width: 1, color: INK });
    g.circle(bx - 0.2 * FT, by + 0.14 * FT, 0.1 * FT).fill(0x6a4a2a).stroke({ width: 0.8, color: INK });
  } else if (v === 2) {
    for (let i = 0; i < 3; i++) g.poly(oval((rnd() - 0.5) * R * 0.8, (rnd() - 0.5) * R * 0.8, 3, 1.6, rnd() * 3, 8)).fill(0xb87a2a);
  }
}

/** Refuse heap, about 4 ft across: ash and muck with broken boards, cabbage leaves, a bone, potsherds;
 * a rat at it on one look (v3). */
export function refuseHeap(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  g.poly(blob(0, 0, 1.8 * FT, 13, 0.25, rnd)).fill(0x5a4a3a).stroke({ width: OUT, color: INK, join: 'round' });
  g.poly(blob(-0.3 * FT, -0.3 * FT, 1.1 * FT, 10, 0.3, rnd)).fill(0x6e5e4a);
  for (let i = 0; i < 2; i++) {
    const [x, y, a] = [(rnd() - 0.5) * 2 * FT, (rnd() - 0.5) * 2 * FT, rnd() * Math.PI];
    const [c, s] = [Math.cos(a) * 0.9 * FT, Math.sin(a) * 0.9 * FT];
    g.moveTo(x - c, y - s).lineTo(x + c, y + s).stroke({ width: 0.3 * FT, color: WOOD[1], cap: 'butt' });
  }
  for (let i = 0; i < 4; i++) g.poly(oval((rnd() - 0.5) * 2.2 * FT, (rnd() - 0.5) * 2.2 * FT, 0.3 * FT, 0.2 * FT, rnd() * 3, 9)).fill(0x7a9a4a).stroke({ width: 1, color: INK });
  for (let i = 0; i < 3; i++) g.poly(blob((rnd() - 0.5) * 2 * FT, (rnd() - 0.5) * 2 * FT, 0.18 * FT, 5, 0.3, rnd)).fill(0xb86a3a).stroke({ width: 1, color: INK });
  const [bx, by] = [(rnd() - 0.5) * 1.6 * FT, (rnd() - 0.5) * 1.6 * FT];
  g.moveTo(bx - 0.35 * FT, by).lineTo(bx + 0.35 * FT, by).stroke({ width: 2.4, color: 0xece4d0, cap: 'round' });
  if (v === 3) {
    const [rx, ry] = [1.5 * FT, 1.0 * FT];
    g.poly(oval(rx, ry, 0.35 * FT, 0.18 * FT, -0.5, 10)).fill(0x6a6058).stroke({ width: 1, color: INK });
    g.moveTo(rx - 0.3 * FT, ry + 0.18 * FT).quadraticCurveTo(rx - 0.6 * FT, ry + 0.5 * FT, rx - 0.9 * FT, ry + 0.4 * FT).stroke({ width: 1.2, color: 0xc89a8a, cap: 'round' });
  }
}

/** Washtub, 2 1/2 ft across, soapy water in it and a ribbed washboard in it against the side; a pile of
 * folded linen by it (v1), shirts soaking (v2), a long tin bath (v3). */
export function washTub(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  if (v === 3) {
    g.poly(oval(0, 0, 2.0 * FT, 1.1 * FT, 0, 20)).fill(IRON[2]).stroke({ width: OUT, color: INK });
    g.poly(oval(0, 0, 1.75 * FT, 0.88 * FT, 0, 20)).fill(0xb8d4d8).stroke({ width: LINE, color: INK });
  } else {
    staves(g, -0.3 * FT, 0, 1.25 * FT, 1.0 * FT, 14);
    g.circle(-0.3 * FT, 0, 1.0 * FT).fill(0xb8d4d8);
  }
  const cx = v === 3 ? 0 : -0.3 * FT;
  for (let i = 0; i < 7; i++) g.circle(cx + (rnd() - 0.5) * 1.4 * FT, (rnd() - 0.5) * 1.0 * FT, 1.5 + rnd() * 2).fill({ color: 0xf8fcfc, alpha: 0.9 });
  if (v === 2) {
    g.poly(blob(cx + 0.2 * FT, 0.1 * FT, 0.55 * FT, 8, 0.3, rnd)).fill(0xe8e0d0).stroke({ width: 1, color: INK });
    g.poly(blob(cx - 0.35 * FT, -0.25 * FT, 0.4 * FT, 7, 0.3, rnd)).fill(0x8aa0c0).stroke({ width: 1, color: INK });
  }
  if (v !== 3) {
    // The washboard leaning in on the wall side.
    g.rect(cx - 0.55 * FT, -1.4 * FT, 1.1 * FT, 0.9 * FT).fill(WOOD[2]).stroke({ width: LINE, color: INK });
    for (let i = 1; i < 5; i++) g.moveTo(cx - 0.45 * FT, -1.4 * FT + i * 0.18 * FT).lineTo(cx + 0.45 * FT, -1.4 * FT + i * 0.18 * FT);
    g.stroke({ width: 1, color: WOOD[0] });
  }
  if (v === 1) {
    for (let i = 0; i < 3; i++) g.rect(0.95 * FT, -0.5 * FT + i * 0.08 * FT, 0.85 * FT, 0.9 * FT).fill(shade(0xf0ece0, 1 - i * 0.05)).stroke({ width: 1, color: INK });
  }
}
