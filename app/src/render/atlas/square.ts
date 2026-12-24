import { Graphics } from 'pixi.js';
import { FT, INK, IRON, WOOD, blob, oval, shade } from './common';
import { LINE, OUT } from '../pen';
import { bevel } from './yard';
import { blockTop, domeTop, footGrass, handBox, inked, rod } from './street';
import { GREY_WOOD } from './stable';
import { basketOf, netHeap } from './harbour';
import { lit } from './plants';

// 0.67 main squares: their landmarks (gallows, well-house) and the new square kinds' props (a cattle market's
// cows and sheep, a fish market's gutting tables and nets, a parade ground's flagpole, a cloth market's tables).

const ROPE = 0xc8b07a;
const STRAW = [0xd8b860, 0xb0903e];
const STONE3 = [0x6e675c, 0x9a9182, 0xc4baa6];
const SHADOW = 0x1a120a;

/** Straw strewn over (x, y) in a patch `w` by `h` px. */
function straw(g: Graphics, x: number, y: number, w: number, h: number, n: number, rnd: () => number) {
  for (let i = 0; i < n; i++) {
    const [sx, sy, a] = [x + (rnd() - 0.5) * w, y + (rnd() - 0.5) * h, (rnd() - 0.5) * 2];
    const l = 3 + rnd() * 3;
    g.moveTo(sx, sy).lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l).stroke({ width: 1.2, color: STRAW[i % 3 ? 0 : 1], cap: 'round' });
  }
}

/** A fish from above at (x, y), its head toward angle `a`, `len` px from its middle to its snout: a tail fin,
 * the body in `tone`, a dark back, a pale lit flank, an eye. Opened (`gutted`): its belly split, red inside. */
function fish(g: Graphics, x: number, y: number, len: number, a: number, tone: number, gutted = false) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = (u: number, k: number): [number, number] => [x + c * u - s * k, y + s * u + c * k];
  g.poly([...at(-len * 0.9, 0), ...at(-len * 1.45, len * 0.32), ...at(-len * 1.35, -len * 0.3)]).fill(shade(tone, 0.8)).stroke({ width: 1, color: INK, join: 'round' });
  const w = gutted ? 0.42 : 0.32;
  g.poly([...at(-len, 0), ...at(-len * 0.4, len * w), ...at(len * 0.5, len * w * 0.9), ...at(len, 0), ...at(len * 0.5, -len * w * 0.9), ...at(-len * 0.4, -len * w)])
    .fill(tone)
    .stroke({ width: 1.2, color: INK, join: 'round' });
  if (gutted) {
    g.poly([...at(-len * 0.55, 0), ...at(-len * 0.1, len * 0.2), ...at(len * 0.45, len * 0.12), ...at(len * 0.6, 0), ...at(len * 0.45, -len * 0.12), ...at(-len * 0.1, -len * 0.2)]).fill(0xc85a52).stroke({ width: 1, color: shade(0xc85a52, 0.55) });
    g.moveTo(...at(-len * 0.45, 0)).lineTo(...at(len * 0.5, 0)).stroke({ width: 1, color: 0xf0c8b8, alpha: 0.8 });
  } else {
    g.poly([...at(-len * 0.5, -len * 0.08), ...at(len * 0.6, -len * 0.06), ...at(len * 0.85, 0), ...at(len * 0.5, -len * 0.26), ...at(-len * 0.4, -len * 0.3)]).fill(shade(tone, 0.55));
    g.moveTo(...at(-len * 0.3, len * 0.16)).lineTo(...at(len * 0.5, len * 0.12)).stroke({ width: 1, color: 0xe6f0ee, alpha: 0.8 });
  }
  g.circle(...at(len * 0.66, -len * 0.06), 1).fill(INK);
}

/** A tub from above at (x, y), radius `R`: staves round a rim, an iron hoop, `fill` inside (water, guts,
 * brine). */
function tub(g: Graphics, x: number, y: number, R: number, fill: number) {
  g.circle(x, y, R).fill(WOOD[0]).stroke({ width: LINE, color: INK });
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    g.moveTo(x + Math.cos(a) * R * 0.74, y + Math.sin(a) * R * 0.74).lineTo(x + Math.cos(a) * R * 0.98, y + Math.sin(a) * R * 0.98);
  }
  g.stroke({ width: 1, color: shade(WOOD[0], 0.7) });
  g.moveTo(x - R * 0.87, y).arc(x, y, R * 0.87, Math.PI, Math.PI * 1.6).stroke({ width: 1.6, color: WOOD[2], alpha: 0.6 });
  g.circle(x, y, R * 0.87).stroke({ width: 1.6, color: IRON[1] });
  g.circle(x, y, R * 0.72).fill(fill).stroke({ width: 1.2, color: INK });
}

/** A trestle table's top along x, (x0, y0) to (x1, y1), in `tones`: planks along it, lit on the north. */
function tableTop(g: Graphics, x0: number, y0: number, x1: number, y1: number, tones: readonly number[], rnd: () => number) {
  const out = blockTop(g, x0, y0, x1, y1, tones, rnd, OUT);
  const n = 3;
  for (let i = 1; i < n; i++) {
    const y = y0 + ((y1 - y0) * i) / n + (rnd() - 0.5);
    g.moveTo(x0 + 2, y).lineTo(x1 - 2, y + (rnd() - 0.5));
  }
  g.stroke({ width: 1.2, color: shade(tones[0], 0.85), alpha: 0.8 });
  for (let k = 0; k < 4; k++) {
    const [x, y] = [x0 + (0.1 + rnd() * 0.7) * (x1 - x0), y0 + (0.15 + rnd() * 0.7) * (y1 - y0)];
    g.moveTo(x, y).lineTo(x + (0.6 + rnd() * 0.8) * FT, y + (rnd() - 0.5));
  }
  g.stroke({ width: 1, color: shade(tones[0], 1.1), alpha: 0.55, cap: 'round' });
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Gallows

/** Gallows, straight down: a raised timber platform about 9 ft square on its own drop, steps up its south
 * side; over it a beam on two posts, its shadow falling SE across the boards, a noose hanging from it over a
 * trapdoor (v0); a pillory platform, a pillory's board on its post at the middle, straw and rotten fruit (v1);
 * a weathered grey double gallows, two nooses over one long trap, its lever by the post (v2); a headsman's
 * scaffold draped in black, the block on straw, the axe laid by it, a basket (v3). */
export function gallows(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const tones = v === 2 ? GREY_WOOD : WOOD;
  const P = 4.3 * FT;
  // The steps: three treads up the south side, the lowest furthest out.
  for (let k = 2; k >= 0; k--) {
    const y0 = P - 0.1 * FT + k * 0.45 * FT;
    blockTop(g, -1.3 * FT, y0, 1.3 * FT, y0 + 0.5 * FT, tones.map((c) => shade(c, 1 - k * 0.07)), rnd, LINE);
  }
  for (const sx of [-1, 1]) g.moveTo(sx * 1.3 * FT, P).lineTo(sx * 1.3 * FT, P + 1.4 * FT).stroke({ width: 0.22 * FT, color: shade(tones[0], 0.9), cap: 'round' });
  // The platform: a box, its boards along x.
  const d = 0.32 * FT;
  bevel(g, -P, -P, P, P, d, v === 3 ? [0x2a2622, 0x3a3430, 0x4e4842] : tones, OUT);
  if (v === 3) {
    // Black cloth over the platform's edges, hanging in folds.
    for (let x = -P + 0.5 * FT; x < P; x += 0.9 * FT) {
      g.moveTo(x, -P + 1).lineTo(x + 2, -P + d).moveTo(x, P - 1).lineTo(x + 2, P - d);
      g.moveTo(-P + 1, x).lineTo(-P + d, x + 2).moveTo(P - 1, x).lineTo(P - d, x + 2);
    }
    g.stroke({ width: 1.2, color: 0x6a625a, alpha: 0.7 });
  }
  const [i0, i1] = [-P + d, P - d];
  g.rect(i0, i0, i1 - i0, i1 - i0).fill(tones[1]);
  const bw = 0.62 * FT;
  for (let y = i0 + bw; y < i1 - 2; y += bw) {
    const j = i0 + (0.2 + rnd() * 0.6) * (i1 - i0);
    g.moveTo(i0 + 1, y).lineTo(i1 - 1, y + (rnd() - 0.5));
    g.moveTo(j, y - bw + 1).lineTo(j, y - 1);
  }
  g.stroke({ width: 1.1, color: shade(tones[0], 0.85), alpha: 0.85 });
  for (let k = 0; k < 6; k++) {
    const [x, y] = [i0 + rnd() * (i1 - i0 - 1.2 * FT), i0 + rnd() * (i1 - i0)];
    g.moveTo(x, y).lineTo(x + (0.5 + rnd()) * FT, y);
  }
  g.stroke({ width: 1, color: tones[2], alpha: 0.6, cap: 'round' });
  g.rect(i0, i0, i1 - i0, i1 - i0).stroke({ width: LINE * 0.8, color: shade(tones[0], 0.7) });

  if (v === 1) {
    straw(g, 0, 0.9 * FT, 4.6 * FT, 2.2 * FT, 22, rnd);
    // Splats of thrown fruit.
    const fruit = [0xa8382e, 0x8a9a3a, 0x7a5030, 0xc8642e];
    for (let i = 0; i < 5; i++) {
      const [x, y] = [(rnd() - 0.5) * 5 * FT, (0.6 + rnd() * 2) * FT];
      g.poly(blob(x, y, 2.6 + rnd() * 2, 8, 0.6, rnd)).fill({ color: fruit[i % 4], alpha: 0.85 });
    }
    // The pillory: its post, the board on it split along its middle, head and wrist holes.
    blockTop(g, -0.3 * FT, -1.0 * FT, 0.3 * FT, -0.4 * FT, tones, rnd);
    const hw = 1.9 * FT;
    const t = 0.42 * FT;
    g.poly([-hw + 6, t + 7, hw + 6, t + 7, hw + 6, -t + 7, -hw + 6, -t + 7].map((p, i) => p + (i % 2 ? -0.4 * FT : 0))).fill({ color: SHADOW, alpha: 0.28 });
    for (const [y0, y1] of [
      [-t, 0],
      [0, t],
    ])
      blockTop(g, -hw, y0 - 0.4 * FT, hw, y1 - 0.4 * FT, tones, rnd, LINE * 0.75);
    for (const [x, s] of [
      [-0.85, 0.15],
      [0, 0.25],
      [0.85, 0.15],
    ]) {
      g.ellipse(x * FT, -0.4 * FT, s * FT, Math.min(s * FT * 0.75, t * 0.85)).fill(0x1e140c);
      g.moveTo(x * FT - s * FT, -0.4 * FT).quadraticCurveTo(x * FT, -0.4 * FT - s * FT * 1.2, x * FT + s * FT, -0.4 * FT).stroke({ width: 1.1, color: INK });
      g.moveTo(x * FT - s * FT, -0.4 * FT).quadraticCurveTo(x * FT, -0.4 * FT + s * FT * 1.2, x * FT + s * FT, -0.4 * FT).stroke({ width: 1.1, color: INK });
    }
    g.poly(handBox(-hw, -t - 0.4 * FT, hw, t - 0.4 * FT, rnd, 0.6)).stroke({ width: OUT * 0.8, color: INK, join: 'round' });
    g.rect(hw - 6, -t - 0.4 * FT - 1, 3.4, t * 2 + 2).fill(IRON[1]).stroke({ width: 1.1, color: INK });
    return;
  }
  if (v === 3) {
    // The block on straw, the axe laid beside it, a basket.
    straw(g, -0.3 * FT, 0.4 * FT, 3.6 * FT, 2.4 * FT, 26, rnd);
    const blockTones = [0x5c3b22, 0x7e5432, 0xa87a4c];
    blockTop(g, -1.4 * FT, -0.2 * FT, 0.8 * FT, 0.9 * FT, blockTones, rnd, OUT * 0.8);
    g.poly([-0.6 * FT, -0.2 * FT, -0.1 * FT, -0.2 * FT, -0.2 * FT, 0.9 * FT, -0.5 * FT, 0.9 * FT]).fill({ color: 0x2a1a10, alpha: 0.55 });
    for (const k of [0.25, 0.5]) g.circle(0.35 * FT, 0.35 * FT, k * FT).stroke({ width: 1, color: blockTones[0], alpha: 0.7 });
    // The axe: a long haft, the broad head at its end.
    inked(g, () => g.moveTo(-1.2 * FT, 2.4 * FT).lineTo(2.2 * FT, 1.6 * FT), 0.18 * FT, 0x9a7448);
    g.poly([2.0 * FT, 1.3 * FT, 2.9 * FT, 0.9 * FT, 3.2 * FT, 1.6 * FT, 2.9 * FT, 2.3 * FT, 2.2 * FT, 2.0 * FT]).fill(IRON[2]).stroke({ width: LINE, color: INK, join: 'round' });
    g.moveTo(2.95 * FT, 1.0 * FT).lineTo(3.15 * FT, 2.1 * FT).stroke({ width: 1.4, color: IRON[3], cap: 'round' });
    // A wicker basket at the corner, straw in it.
    const [kx, ky, kR] = [2.6 * FT, -2.5 * FT, 0.7 * FT];
    g.circle(kx, ky, kR).fill(0xb08a52).stroke({ width: LINE, color: INK });
    g.circle(kx, ky, kR * 0.78).fill(0x5a4630);
    straw(g, kx, ky, kR, kR, 8, rnd);
    return;
  }
  // The trap: one leaf under a single noose, two under a double gallows' beam.
  const by = -0.9 * FT;
  const nooses = v === 2 ? [-1.5 * FT, 1.5 * FT] : [0];
  const [tx0, tx1] = v === 2 ? [-2.6 * FT, 2.6 * FT] : [-1.2 * FT, 1.2 * FT];
  const [ty0, ty1] = [by - 0.5 * FT, by + 2.2 * FT];
  g.rect(tx0, ty0, tx1 - tx0, ty1 - ty0).fill(shade(tones[1], 0.88)).stroke({ width: LINE, color: INK });
  g.moveTo((tx0 + tx1) / 2, ty0).lineTo((tx0 + tx1) / 2, ty1).stroke({ width: LINE, color: INK });
  for (const x of [tx0 + 0.5 * FT, tx1 - 0.5 * FT]) for (const y of [ty0 + 0.5 * FT, ty1 - 0.5 * FT]) g.rect(x - 0.35 * FT, y - 2, 0.7 * FT, 4).fill(IRON[1]).stroke({ width: 1, color: INK });
  // The beam on its two posts, 14 ft up: its shadow across the boards first.
  const X = (v === 2 ? 3.6 : 3.2) * FT;
  const off = 1.1 * FT;
  g.poly([-X + off, by - 0.42 * FT + off, Math.min(X + off, i1), by - 0.42 * FT + off, Math.min(X + off, i1), by + 0.42 * FT + off, -X + off, by + 0.42 * FT + off]).fill({ color: SHADOW, alpha: 0.26 });
  for (const sx of [-1, 1]) blockTop(g, sx * X - 0.55 * FT, by - 0.55 * FT, sx * X + 0.55 * FT, by + 0.55 * FT, tones, rnd, OUT * 0.8);
  if (v === 2) {
    // The trap's lever by the east post.
    rod(g, [X - 0.2 * FT, by + 1.2 * FT], [X - 1.0 * FT, by + 2.6 * FT], 2.2, IRON[2]);
    g.circle(X - 1.0 * FT, by + 2.6 * FT, 2.4).fill(WOOD[2]).stroke({ width: 1, color: INK });
  }
  const bh = 0.42 * FT;
  blockTop(g, -X - 0.7 * FT, by - bh, X + 0.7 * FT, by + bh, tones, rnd, OUT * 0.8);
  g.moveTo(-X - 0.4 * FT, by - bh * 0.3).lineTo(X + 0.4 * FT, by - bh * 0.3).stroke({ width: 1, color: shade(tones[0], 0.9), alpha: 0.6 });
  // Braces from the posts up to the beam, lying along it from above: their ends showing past it.
  for (const sx of [-1, 1]) g.moveTo(sx * (X - 1.4 * FT), by + 0.32 * FT).lineTo(sx * (X - 0.4 * FT), by + 0.32 * FT).stroke({ width: 2, color: shade(tones[0], 0.9), cap: 'round' });
  // The nooses: a turn of rope round the beam, the rope hanging, its loop just south of it.
  for (const x of nooses) {
    inked(g, () => g.moveTo(x - 3, by - bh).lineTo(x + 3, by + bh), 2.4, ROPE);
    inked(g, () => g.moveTo(x, by + bh).lineTo(x + 0.1 * FT, by + 0.9 * FT), 2.2, ROPE);
    inked(g, () => g.ellipse(x + 0.12 * FT, by + 1.35 * FT, 0.36 * FT, 0.45 * FT), 2.4, ROPE);
    for (let k = 0; k < 3; k++) g.moveTo(x - 2, by + 0.75 * FT + k * 2.2).lineTo(x + 0.1 * FT + 2.5, by + 0.75 * FT + k * 2.2);
    g.stroke({ width: 1, color: shade(ROPE, 0.6) });
  }
}

// ---------------------------------------------------------------------------------------------------------
// Well-house

/** Well-house, straight down: a stone apron of flags, the well's broad curb round it, a gabled roof along x
 * over the well on its posts (the north plane lit, the south in shade), the windlass's crank out past the east
 * gable, a bucket on the curb; red tiles (v0), weathered shingles and a trough by it (v1), thatch (v2), slate
 * with a gilt vane on the ridge and flowers in pots (v3). */
export function wellHouse(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  // The apron: flagstones in rough rows, an octagon.
  const A = 4.3 * FT;
  const oct: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    oct.push(Math.cos(a) * A * 1.04 + (rnd() - 0.5) * 2, Math.sin(a) * A * 1.04 + (rnd() - 0.5) * 2);
  }
  g.poly(oct).fill(STONE3[0]).stroke({ width: OUT, color: INK, join: 'round' });
  g.poly(oct.map((p) => p * 0.93)).fill(STONE3[1]);
  // (Joints kept inside the octagon's inscribed circle.)
  const J = A * 0.9;
  const span = (y: number) => Math.sqrt(Math.max(0, J * J - y * y));
  for (let y = -J + 0.6 * FT; y < J; y += 1.15 * FT) {
    const w = span(y);
    if (w > 4) g.moveTo(-w, y).lineTo(w, y + (rnd() - 0.5) * 2);
    const w2 = Math.min(w, span(y + 1.15 * FT));
    for (let x = -w2 + rnd() * FT; x < w2 - 3; x += (1.1 + rnd() * 0.7) * FT) g.moveTo(x, y).lineTo(x + (rnd() - 0.5) * 2, y + 1.15 * FT);
  }
  g.stroke({ width: 1, color: shade(STONE3[0], 0.85), alpha: 0.75 });
  for (let k = 0; k < 10; k++) {
    const a = rnd() * Math.PI * 2;
    const d = A * (0.6 + rnd() * 0.3);
    g.poly(oval(Math.cos(a) * d, Math.sin(a) * d, 0.35 * FT, 0.22 * FT, rnd() * 3, 8)).fill({ color: STONE3[2], alpha: 0.35 + 0.3 * lit(a) });
  }
  // The curb: a ring of dressed stones.
  const C = 2.8 * FT;
  g.circle(0, 0, C).fill(STONE3[0]).stroke({ width: OUT, color: INK });
  for (let i = 0; i < 14; i++) {
    const [a0, a1] = [(i / 14) * Math.PI * 2 + 0.04, ((i + 1) / 14) * Math.PI * 2 - 0.04];
    const pts: number[] = [];
    for (let k = 0; k <= 3; k++) pts.push(Math.cos(a0 + ((a1 - a0) * k) / 3) * C * 0.95, Math.sin(a0 + ((a1 - a0) * k) / 3) * C * 0.95);
    for (let k = 3; k >= 0; k--) pts.push(Math.cos(a0 + ((a1 - a0) * k) / 3) * C * 0.7, Math.sin(a0 + ((a1 - a0) * k) / 3) * C * 0.7);
    g.poly(pts).fill(shade(STONE3[1], 0.9 + 0.08 * rnd() + 0.14 * lit((a0 + a1) / 2)));
  }
  g.circle(0, 0, C * 0.68).fill(0x1a2830).stroke({ width: 1.8, color: INK });
  if (v === 1) {
    // A trough on the west side, against the apron's edge.
    const [x0, x1, y0, y1] = [-4.3 * FT, -3.1 * FT, -1.6 * FT, 1.6 * FT];
    blockTop(g, x0, y0, x1, y1, WOOD, rnd, LINE);
    g.rect(x0 + 3, y0 + 3, x1 - x0 - 6, y1 - y0 - 6).fill(0x3e6e78).stroke({ width: 1, color: INK });
    g.moveTo(x0 + 5, y0 + 6).lineTo(x0 + 5, y1 - 8).stroke({ width: 1.4, color: 0xa8d0d0, alpha: 0.6 });
  }
  if (v === 3) {
    for (const [x, y] of [
      [-3.2, 2.6],
      [3.0, -2.8],
    ]) {
      g.circle(x * FT, y * FT, 0.5 * FT).fill(0xa85a3a).stroke({ width: LINE, color: INK });
      g.circle(x * FT, y * FT, 0.38 * FT).fill(0x4a3424);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + rnd();
        g.circle(x * FT + Math.cos(a) * 0.2 * FT, y * FT + Math.sin(a) * 0.2 * FT, 0.16 * FT).fill(k % 2 ? 0x5a8a3a : [0xd84a5a, 0xe8c040][k % 4 ? 0 : 1]).stroke({ width: 0.8, color: INK });
      }
    }
  }
  // The bucket on the curb's south side, its rope going up under the roof.
  const [bx, bY, bR] = [1.0 * FT, 2.45 * FT, 0.55 * FT];
  g.circle(bx, bY, bR).fill(WOOD[1]).stroke({ width: LINE, color: INK });
  g.circle(bx, bY, bR * 0.78).stroke({ width: 1.6, color: IRON[1] });
  g.circle(bx, bY, bR * 0.62).fill(0x2e5a66);
  inked(g, () => g.moveTo(bx - bR * 0.9, bY).quadraticCurveTo(bx, bY - bR * 1.2, bx + bR * 0.9, bY), 1.4, IRON[2]);
  // The crank: out past the east gable, an iron handle on its arm.
  const R = 3.3 * FT;
  const H = 1.95 * FT;
  rod(g, [R - 2, 0.2 * FT], [R + 0.7 * FT, 0.2 * FT], 2.6, IRON[2]);
  rod(g, [R + 0.7 * FT, 0.2 * FT], [R + 0.7 * FT, 1.1 * FT], 2.6, IRON[2]);
  g.circle(R + 0.7 * FT, 1.1 * FT, 2.4).fill(WOOD[2]).stroke({ width: 1, color: INK });
  // The roof's shadow falling SE onto the curb and apron.
  g.rect(-R + 0.7 * FT, -H + 0.7 * FT, R * 2, H * 2).fill({ color: SHADOW, alpha: 0.22 });
  // The roof: two planes along the ridge, bargeboards at the gables, its covering by look.
  const roof = [
    [0x7a3a2a, 0xa85a3e, 0xc8764e],
    [0x6a6458, 0x948c7c, 0xb4ac98],
    [0x8a6a2e, 0xb8963e, 0xd8b65a],
    [0x3e444c, 0x5a626c, 0x7e8892],
  ][v];
  g.rect(-R, -H, R * 2, H * 2).fill(roof[0]).stroke({ width: OUT, color: INK, join: 'round' });
  g.rect(-R, -H, R * 2, H).fill(roof[2]);
  g.rect(-R, 0, R * 2, H).fill(roof[1]);
  if (v === 2) {
    // Thatch: combed strokes down each plane, a thick rolled ridge.
    for (let i = 0; i < 46; i++) {
      const x = -R + 2 + rnd() * (R * 2 - 4);
      const s = i % 2 ? -1 : 1;
      g.moveTo(x, s * 3).lineTo(x + (rnd() - 0.5) * 3, s * (H - 2)).stroke({ width: 1, color: shade(roof[s < 0 ? 2 : 1], 0.72), alpha: 0.8 });
    }
    for (const s of [-1, 1]) {
      g.moveTo(-R, s * H).lineTo(R, s * H);
      for (let x = -R; x < R; x += 4) g.moveTo(x, s * H).lineTo(x + 1, s * (H - 3));
    }
    g.stroke({ width: 1.2, color: shade(roof[0], 0.8) });
    g.roundRect(-R - 2, -0.35 * FT, R * 2 + 4, 0.7 * FT, 0.3 * FT).fill(shade(roof[1], 0.9)).stroke({ width: LINE, color: INK });
  } else {
    // Courses parallel to the ridge, staggered joints; tiles scalloped, slates squared.
    const rows = v === 3 ? 4 : 3;
    for (const s of [-1, 1]) {
      for (let k = 1; k < rows; k++) {
        const y = (s * H * k) / rows;
        g.moveTo(-R + 1, y).lineTo(R - 1, y);
        const w = (v === 0 ? 0.55 : 0.7) * FT;
        for (let x = -R + (k % 2 ? w / 2 : 0); x < R - 2; x += w) g.moveTo(x, y).lineTo(x, y + (s * H) / rows - s);
      }
      g.stroke({ width: 1, color: shade(roof[0], v === 1 ? 0.8 : 0.7), alpha: 0.85 });
    }
    if (v === 1) for (let i = 0; i < 6; i++) g.poly(blob(-R + rnd() * R * 2, (rnd() - 0.5) * H * 1.6, 0.25 * FT, 7, 0.4, rnd)).fill({ color: 0x6a7a3a, alpha: 0.6 });
    g.rect(-R, -0.22 * FT, R * 2, 0.44 * FT).fill(shade(roof[0], 0.85)).stroke({ width: LINE, color: INK });
    g.moveTo(-R + 2, -0.12 * FT).lineTo(R - 2, -0.12 * FT).stroke({ width: 1.1, color: roof[2], alpha: 0.8 });
  }
  for (const sx of [-1, 1]) g.moveTo(sx * R, -H).lineTo(sx * R, H).stroke({ width: 0.24 * FT, color: shade(WOOD[1], v === 1 ? 0.8 : 1), cap: 'round' });
  g.rect(-R, -H, R * 2, H * 2).stroke({ width: OUT, color: INK, join: 'round' });
  if (v === 3) {
    // A gilt vane on the ridge: its arrow and the letters' cross.
    const gold = [0x8a6a1e, 0xc8a040, 0xf0d070];
    domeTop(g, 0, 0, 0.26 * FT, gold, rnd);
    rod(g, [-1.1 * FT, -0.5 * FT], [1.1 * FT, 0.5 * FT], 1.6, gold[1]);
    g.poly([1.1 * FT, 0.5 * FT, 0.7 * FT, 0.6 * FT, 0.85 * FT, 0.25 * FT]).fill(gold[2]).stroke({ width: 1, color: INK });
    g.poly([-1.1 * FT, -0.5 * FT, -1.35 * FT, -0.85 * FT, -0.8 * FT, -0.62 * FT, -1.4 * FT, -0.3 * FT]).fill(gold[1]).stroke({ width: 1, color: INK });
  }
}

// ---------------------------------------------------------------------------------------------------------
// Cattle

/** A beast seen from above, nose toward +x, its outline from a half-width profile (ft along it, ft across). */
export function beastOutline(prof: [number, number][], k: number, dx: number, dy: number, bend: (x: number) => number): number[] {
  const pts: number[] = [];
  for (const [x, w] of prof) pts.push((x * k + dx) * FT, (-w * k + dy + bend(x * k + dx)) * FT);
  for (let i = prof.length - 2; i > 0; i--) pts.push((prof[i][0] * k + dx) * FT, (prof[i][1] * k + dy + bend(prof[i][0] * k + dx)) * FT);
  return pts;
}

/** The part of a profile's outline between `a` and `b` ft along it, for a coat's patch across the back. */
export function band(prof: [number, number][], a: number, b: number, bend: (x: number) => number, rnd: () => number): number[] {
  const w = (x: number) => {
    for (let i = 1; i < prof.length; i++)
      if (prof[i][0] >= x) {
        const [x0, w0] = prof[i - 1];
        const [x1, w1] = prof[i];
        return w0 + ((w1 - w0) * (x - x0)) / (x1 - x0);
      }
    return 0;
  };
  const top: number[] = [];
  const bot: number[] = [];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    top.push(x * FT, (-w(x) * 0.97 + bend(x)) * FT);
    bot.push(x * FT, (w(x) * 0.97 + bend(x)) * FT);
  }
  // Wavy ends across the back.
  const end = (x: number, s: number): number[] => {
    const pts: number[] = [];
    for (let k = 1; k < 4; k++) pts.push((x + (rnd() - 0.5) * 0.7) * FT, s * (w(x) * (1 - k / 2)) * FT + bend(x) * FT);
    return pts;
  };
  const out = [...top, ...end(b, -1)];
  for (let i = bot.length - 2; i >= 0; i -= 2) out.push(bot[i], bot[i + 1]);
  out.push(...end(a, 1));
  return out;
}

/** Cow, standing, seen from straight above, its nose toward +x (about 9 ft with the tail): square hips with
 * the hook bones showing, a deep barrel, a short thick neck, a broad head with a pale muzzle, ears out
 * sideways under the horns, the tail with its tuft hanging behind; black and white in patches (v0), red (v1),
 * a shaggy dun with long horns (v2), brown with a white face (v3). */
export function cow(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const coat = [
    [0x1e1c1a, 0x2e2c2a, 0x4a4844],
    [0x6a2e16, 0x94462a, 0xb86a44],
    [0x8a6a3e, 0xb48e56, 0xd4b47a],
    [0x5a2e1a, 0x7e4428, 0xa06440],
  ][v];
  const prof: [number, number][] = [
    [-4.2, 0], [-4.1, 0.62], [-3.85, 1.2], [-3.4, 1.48], [-2.6, 1.42], [-1.5, 1.56], [-0.3, 1.62], [0.8, 1.48],
    [1.6, 1.22], [2.2, 0.92], [2.65, 0.76], [3.0, 0.72], [3.35, 0.7], [3.9, 0.6], [4.35, 0.56], [4.62, 0.42], [4.72, 0],
  ];
  const tilt = [0.06, -0.05, 0.04, -0.07][v];
  const bend = (x: number) => (x > 1.8 ? tilt * (x - 1.8) * (x - 1.8) : 0);
  const at = (x: number, y: number): [number, number] => [x * FT, (y + bend(x)) * FT];
  // The tail, hanging behind, its tuft.
  const ts = v % 2 ? 1 : -1;
  inked(g, () => g.moveTo(...at(-4.0, 0)).quadraticCurveTo(...at(-4.6, ts * 0.1), ...at(-4.95, ts * 0.42)), 1.8, coat[1]);
  g.poly(oval(...at(-5.05, ts * 0.5), 0.26 * FT, 0.16 * FT, ts * 0.8, 9)).fill(v === 0 ? 0xe8e2d4 : shade(coat[0], 0.8)).stroke({ width: 1, color: INK });
  // Ears, out sideways from the poll, under the horns.
  for (const sy of [-1, 1]) {
    const [ex, ey] = at(2.85, sy * 0.62);
    g.poly(oval(ex - 0.1 * FT, ey + sy * 0.38 * FT, 0.22 * FT, 0.42 * FT, sy * 0.35, 10)).fill(coat[1]).stroke({ width: LINE, color: INK });
    g.poly(oval(ex - 0.1 * FT, ey + sy * 0.42 * FT, 0.1 * FT, 0.26 * FT, sy * 0.35, 8)).fill(0xc89080);
  }
  const body = beastOutline(prof, 1, 0, 0, bend);
  g.poly(body).fill(coat[0]).stroke({ width: OUT, color: INK, join: 'round' });
  g.poly(beastOutline(prof, 0.92, 0.04, -0.06, bend)).fill(coat[1]);
  // White patches (v0), a white face (v3).
  const white = 0xece6d8;
  if (v === 0) {
    // Big irregular patches, kept inside the outline.
    for (const [x, y, s] of [
      [-2.6, 0.45, 0.85],
      [-0.4, -0.55, 0.8],
      [0.9, 0.6, 0.6],
      [-1.4, 0.9, 0.45],
      [-3.7, -0.4, 0.35],
    ])
      g.poly(blob(x * FT, y * FT, s * FT, 11, 0.45, rnd)).fill(white);
    g.poly(band(prof, 3.0, 4.2, bend, rnd)).fill(white);
  }
  if (v === 3) g.poly(band(prof, 2.95, 4.7, bend, rnd)).fill(white);
  // Lit toward the NW: sunlit along the north flank and haunch.
  g.poly(oval(-3.0 * FT, -0.55 * FT, 0.9 * FT, 0.42 * FT, -0.1, 14)).fill({ color: v === 0 ? 0xffffff : coat[2], alpha: v === 0 ? 0.12 : 0.7 });
  g.poly(oval(-0.4 * FT, -0.75 * FT, 1.4 * FT, 0.36 * FT, 0, 14)).fill({ color: v === 0 ? 0xffffff : coat[2], alpha: v === 0 ? 0.12 : 0.55 });
  if (v === 2) {
    // Shaggy: tufts of long hair over the back and a fringe over the brow.
    for (let i = 0; i < 26; i++) {
      const x = -3.9 + rnd() * 6.4;
      const y = (rnd() - 0.5) * 2.2;
      g.moveTo(...at(x, y)).quadraticCurveTo(...at(x - 0.2, y + 0.18), ...at(x - 0.45, y + 0.05 + (rnd() - 0.5) * 0.3));
    }
    g.stroke({ width: 1.3, color: shade(coat[0], 0.85), alpha: 0.8, cap: 'round' });
    g.poly(blob(...at(3.25, 0), 0.42 * FT, 9, 0.5, rnd)).fill(coat[2]).stroke({ width: 1, color: shade(coat[0], 0.8) });
  }
  // The spine, hook and pin bones: a ridge and four knobs on the hips.
  g.moveTo(...at(-4.0, 0)).lineTo(...at(1.2, 0)).stroke({ width: 1.4, color: shade(coat[0], v === 0 ? 2.2 : 0.75), alpha: 0.5 });
  for (const [x, y] of [
    [-3.35, 1.25],
    [-3.35, -1.25],
    [-4.0, 0.45],
    [-4.0, -0.45],
  ])
    g.circle(...at(x, y), 0.13 * FT).fill({ color: v === 0 ? 0xffffff : coat[2], alpha: 0.6 });
  // Muzzle: a pale broad snout, two nostrils; eyes at the head's sides.
  g.poly(oval(...at(4.45, 0), 0.32 * FT, 0.5 * FT, 0, 12)).fill(v === 0 ? 0x5a4e4a : 0xd8a898).stroke({ width: 1.2, color: INK });
  for (const sy of [-1, 1]) g.circle(...at(4.62, sy * 0.2), 1.3).fill(INK);
  for (const sy of [-1, 1]) g.circle(...at(3.6, sy * 0.62), 1.6).fill(INK);
  // Horns: from the poll out to each side, curving forward to pale tips.
  const reach = v === 2 ? 2.1 : v === 1 ? 1.15 : 1.35;
  for (const sy of [-1, 1]) {
    const [h0, h1, h2] = [at(2.95, sy * 0.5), at(2.85, sy * (reach * 0.72)), at(3.35, sy * reach)];
    for (const [w, c] of [
      [5.2, INK],
      [3.0, 0xd8ccb0],
    ] as const) {
      g.moveTo(...h0).quadraticCurveTo(...h1, ...h2).stroke({ width: w, color: c, cap: 'round' });
    }
    g.circle(...h2, 1.3).fill(0x4a4236);
  }
  // The poll between the horns.
  g.poly(oval(...at(2.98, 0), 0.2 * FT, 0.48 * FT, 0, 10)).fill(v === 3 ? white : shade(coat[1], 1.06));
}

/** Sheep from above, nose toward +x (about 4 ft): a fleece of curly lumps, lit on the north-west, the head
 * out front with ears to the sides; white with a black face (v0), white with a pale face (v1), a black sheep
 * (v2), a ram with curled horns (v3). */
export function sheep(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const wool = [
    [0xb8b0a0, 0xe0d8c8, 0xf6f0e2],
    [0xb4aa96, 0xdcd2bc, 0xf2ead6],
    [0x2e2a26, 0x46403a, 0x645c54],
    [0xaca490, 0xd6ccb4, 0xeee4cc],
  ][v];
  const face = [0x2a2622, 0xd8c8b0, 0x2a2622, 0xc8b89c][v];
  const [cx, rx, ry] = [-0.35 * FT, 1.65 * FT, 1.15 * FT];
  const tilt = [0.12, -0.1, 0.05, -0.08][v];
  const [hx, hy] = [1.6 * FT, tilt * 4 * FT];
  // Ears, then the head (under the fleece's front edge).
  for (const sy of [-1, 1]) g.poly(oval(hx - 0.2 * FT, hy + sy * 0.42 * FT, 0.12 * FT, 0.3 * FT, sy * 0.5, 8)).fill(face).stroke({ width: 1, color: INK });
  g.poly(oval(hx, hy, 0.62 * FT, 0.34 * FT, tilt, 12)).fill(face).stroke({ width: LINE, color: INK });
  g.poly(oval(hx - 0.1 * FT, hy - 0.1 * FT, 0.3 * FT, 0.12 * FT, tilt, 8)).fill({ color: 0xffffff, alpha: 0.18 });
  for (const sy of [-1, 1]) g.circle(hx + 0.05 * FT, hy + sy * 0.24 * FT, 1.1).fill(v === 0 || v === 2 ? 0xd8c8a8 : INK);
  if (v === 3) {
    // The ram's horns: a curl each side of the poll.
    for (const sy of [-1, 1]) {
      const [x, y] = [hx - 0.45 * FT, hy + sy * 0.42 * FT];
      for (const [w, c] of [
        [4.8, INK],
        [2.8, 0xc8b890],
      ] as const) {
        g.moveTo(x + 0.2 * FT, y - sy * 0.18 * FT).arc(x, y, 0.32 * FT, -sy * Math.PI * 0.4, sy * Math.PI * 1.1, sy < 0);
        g.stroke({ width: w, color: c, cap: 'round' });
      }
    }
  }
  // The fleece: a lumpy outline of curls.
  const n = 22;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const bump = 1 + 0.07 * Math.abs(Math.sin(i * 1.7)) + (rnd() - 0.5) * 0.06;
    out.push(cx + Math.cos(a) * rx * bump, Math.sin(a) * ry * bump);
    const am = ((i + 0.5) / n) * Math.PI * 2;
    out.push(cx + Math.cos(am) * rx * 0.94, Math.sin(am) * ry * 0.94);
  }
  g.poly(out).fill(wool[0]).stroke({ width: LINE, color: INK, join: 'round' });
  g.poly(out.map((p, i) => (i % 2 ? p * 0.86 - 0.08 * FT : cx + (p - cx) * 0.86 - 0.06 * FT))).fill(wool[1]);
  g.poly(oval(cx - 0.4 * FT, -0.4 * FT, 0.8 * FT, 0.45 * FT, -0.2, 12)).fill({ color: wool[2], alpha: 0.8 });
  // Curls over it.
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * 0.78;
    const [x, y] = [cx + Math.cos(a) * rx * d, Math.sin(a) * ry * d];
    g.moveTo(x + 2, y).arc(x, y, 2 + rnd() * 1.2, 0, Math.PI * (1 + rnd() * 0.6));
  }
  g.stroke({ width: 1, color: shade(wool[0], v === 2 ? 0.7 : 0.85), alpha: 0.9, cap: 'round' });
  if (v === 1) g.circle(cx - 0.6 * FT, 0.2 * FT, 0.18 * FT).fill({ color: 0x3a6aa8, alpha: 0.7 });
}

// ---------------------------------------------------------------------------------------------------------
// Fish market

/** Gutting table, along x: a heavy wet board on trestles, its north edge lit; fish laid on it and one split
 * open, a knife, guts, a tub of offal by it (v0); eels and a big cod, a basket of fish (v1); a salmon cut into
 * steaks with a cleaver, a bucket of water (v2); scrubbed down, salt heaped and a cask of salted herring (v3). */
export function guttingTable(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const tones = [0x4e3e2e, 0x6e5a44, 0x8a7458];
  const [X, Y] = [2.6 * FT, 1.05 * FT];
  // Wet ground under it: a dark stain spreading south.
  g.poly(oval(0.2 * FT, 0.5 * FT, 3.1 * FT, 1.5 * FT, 0, 14)).fill({ color: 0x2a3438, alpha: 0.16 });
  tableTop(g, -X, -Y, X, Y, v === 3 ? [0x7a6a52, 0x9a8a6e, 0xbcae92] : tones, rnd);
  // Wet sheen on the board.
  g.poly(oval(-0.5 * FT, -0.3 * FT, 1.4 * FT, 0.3 * FT, 0.05, 12)).fill({ color: 0xc8e0e0, alpha: v === 3 ? 0.08 : 0.22 });
  const knife = (x: number, y: number, a: number, cleaver = false) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const p = (u: number, k: number) => [x + c * u - s * k, y + s * u + c * k];
    g.poly([...p(-0.5 * FT, -0.08 * FT), ...p(0, -0.08 * FT), ...p(0, 0.08 * FT), ...p(-0.5 * FT, 0.08 * FT)]).fill(WOOD[0]).stroke({ width: 1, color: INK });
    const bw = cleaver ? 0.32 * FT : 0.11 * FT;
    g.poly([...p(0, -0.06 * FT), ...p(0.7 * FT, -0.06 * FT), ...p(cleaver ? 0.75 * FT : 0.85 * FT, cleaver ? bw : 0), ...p(0, bw)]).fill(IRON[3]).stroke({ width: 1, color: INK, join: 'round' });
  };
  const guts = (x: number, y: number) => {
    g.poly(blob(x, y, 0.3 * FT, 8, 0.5, rnd)).fill(0xa83a3a).stroke({ width: 1, color: shade(0xa83a3a, 0.5) });
    g.circle(x - 2, y - 1, 0.12 * FT).fill(0xd88a6a);
    g.circle(x + 2.5, y + 1.5, 0.08 * FT).fill(0x6a8a4a);
  };
  if (v === 0) {
    for (let i = 0; i < 4; i++) fish(g, (-2.0 + i * 0.62) * FT, -0.15 * FT + (i % 2) * 0.25 * FT, 0.42 * FT, Math.PI / 2 + (rnd() - 0.5) * 0.3, [0x9aaab2, 0xb0b6a4, 0x8e9ea8][i % 3]);
    fish(g, 0.9 * FT, 0.1 * FT, 0.6 * FT, 0.1, 0x9aa8a8, true);
    guts(1.9 * FT, 0.45 * FT);
    knife(1.0 * FT, -0.65 * FT, -0.2);
    tub(g, 2.0 * FT, 1.95 * FT, 0.68 * FT, 0x7a3a34);
    g.circle(1.8 * FT, 1.85 * FT, 0.18 * FT).fill(0xb85050);
  } else if (v === 1) {
    fish(g, -0.6 * FT, 0, 1.1 * FT, -0.05, 0x8a8a6a);
    for (const [y, s] of [
      [-0.55, 1],
      [0.5, -1],
    ]) {
      for (const [w, c] of [
        [4.2, 0x1e2416],
        [2.6, 0x5a5e34],
      ] as const) {
        g.moveTo(1.0 * FT, y * FT).quadraticCurveTo(1.5 * FT, (y - s * 0.35) * FT, 2.0 * FT, y * FT).quadraticCurveTo(2.3 * FT, (y + s * 0.3) * FT, 2.4 * FT, (y + s * 0.05) * FT);
        g.stroke({ width: w, color: c, cap: 'round' });
      }
    }
    knife(-2.2 * FT, -0.6 * FT, 0.15);
    guts(-2.0 * FT, 0.4 * FT);
    basketOf(g, -1.9 * FT, 2.0 * FT, 0.72 * FT, 'fish', rnd);
  } else if (v === 2) {
    // A salmon, its tail end whole, its front cut into steaks.
    const salmon = 0xb0a4a0;
    fish(g, -0.9 * FT, 0, 0.75 * FT, Math.PI, salmon);
    for (let i = 0; i < 4; i++) {
      const x = (0.3 + i * 0.45) * FT;
      g.poly(oval(x, (i % 2 ? 0.08 : -0.06) * FT, 0.17 * FT, 0.36 * FT, 0.1, 10)).fill(0xe8906a).stroke({ width: 1.1, color: INK });
      g.poly(oval(x, (i % 2 ? 0.08 : -0.06) * FT, 0.06 * FT, 0.2 * FT, 0.1, 8)).fill(0xf4c0a0);
      g.circle(x, (i % 2 ? 0.08 : -0.06) * FT, 1).fill(0xf0f0e8);
    }
    knife(0.8 * FT, -0.7 * FT, 0.05, true);
    guts(-2.1 * FT, -0.55 * FT);
    tub(g, -2.0 * FT, 1.9 * FT, 0.62 * FT, 0x3e6e78);
  } else {
    // Salt heaped on the scrubbed board, a scoop in it; a cask of herring in brine by the table.
    const salt = blob(-0.9 * FT, -0.05 * FT, 0.8 * FT, 11, 0.25, rnd);
    g.poly(salt).fill(0xe0dcd2).stroke({ width: LINE, color: INK });
    g.poly(blob(-1.05 * FT, -0.2 * FT, 0.45 * FT, 9, 0.3, rnd)).fill(0xf8f6f0);
    for (let k = 0; k < 8; k++) g.circle((-2.2 + rnd() * 3) * FT, (rnd() - 0.5) * 1.6 * FT, 0.6).fill(0xf0ece4);
    inked(g, () => g.moveTo(-0.6 * FT, 0.1 * FT).lineTo(0.5 * FT, 0.4 * FT), 1.8, WOOD[2]);
    for (let i = 0; i < 3; i++) fish(g, (1.0 + i * 0.5) * FT, (i % 2 ? 0.15 : -0.1) * FT, 0.36 * FT, Math.PI / 2 + 0.2, 0xc8b48a, true);
    tub(g, 2.0 * FT, 1.95 * FT, 0.68 * FT, 0x6a7a74);
    for (let i = 0; i < 4; i++) fish(g, 2.0 * FT + (i % 2 ? 0.18 : -0.18) * FT, 1.95 * FT + (i < 2 ? -0.16 : 0.16) * FT, 0.22 * FT, (i * Math.PI) / 2 + 0.3, 0xa8b0a8);
  }
}

/** Fish nets, drying: a net hung over a pole on two X-trestles, sagging to both sides, cork floats on its
 * edges, another heaped on the ground (v0); a green net over the pole and a basket of floats (v1); two nets on
 * three short poles, one heap (v2); a net spread out flat on the ground being mended, a stool and a coil of
 * twine (v3). */
export function fishNets(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const NETS = [0x8a6e4a, 0x6e7a52, 0x5e4a36, 0xb8a27a];
  const CORK = 0xd6b27a;
  const color = NETS[v];
  if (v === 3) {
    // Spread flat on the ground: an irregular sheet, its mesh a diamond lattice, a torn hole.
    const [X, Y] = [3.6 * FT, 2.6 * FT];
    const sheet = handBox(-X, -Y, X, Y, rnd, 6);
    g.poly(sheet).fill({ color, alpha: 0.5 }).stroke({ width: LINE, color: shade(color, 0.45), join: 'round' });
    for (let x = -X - Y * 2; x < X; x += 0.55 * FT) {
      const [ax, bx] = [Math.max(x, -X + 3), Math.min(x + Y * 2, X - 3)];
      if (bx <= ax) continue;
      for (const d of [-1, 1]) g.moveTo(ax, d * (ax - x - Y)).lineTo(bx, d * (bx - x - Y));
    }
    g.stroke({ width: 1, color: shade(color, 0.6), alpha: 0.85 });
    g.poly(blob(0.6 * FT, 0.3 * FT, 0.55 * FT, 9, 0.5, rnd)).fill({ color: 0x7e6a4a, alpha: 0.5 }).stroke({ width: 1.2, color: shade(color, 0.45) });
    for (let x = -X + 0.4 * FT; x < X; x += 0.9 * FT) for (const y of [-Y + 2, Y - 2]) g.circle(x, y + (rnd() - 0.5) * 4, 0.16 * FT).fill(CORK).stroke({ width: 1.1, color: INK });
    // The mender's stool, a coil of twine and the netting needle.
    domeTop(g, 2.0 * FT, -0.9 * FT, 0.55 * FT, WOOD, rnd);
    g.circle(1.4 * FT, 1.1 * FT, 0.32 * FT).fill(ROPE).stroke({ width: LINE, color: INK });
    g.circle(1.4 * FT, 1.1 * FT, 0.18 * FT).stroke({ width: 1, color: shade(ROPE, 0.6) });
    g.poly([0.2 * FT, 0.9 * FT, 0.95 * FT, 0.75 * FT, 1.0 * FT, 0.85 * FT, 0.25 * FT, 1.02 * FT]).fill(WOOD[2]).stroke({ width: 1, color: INK });
    return;
  }
  const poles: [number, number][] = v === 2 ? [[-3.4, 0], [0, 0], [3.4, 0]] : [[-2.8, 0], [2.8, 0]];
  if (v === 0 || v === 2) netHeap(g, (v === 2 ? 0.2 : -1.9) * FT, 2.7 * FT, 1.05 * FT, NETS[v === 2 ? 3 : 2], rnd);
  if (v === 1) basketOf(g, 2.2 * FT, 2.7 * FT, 0.75 * FT, 'floats', rnd);
  // X-trestles: each two legs crossing, splayed north and south.
  for (const [px] of poles) {
    for (const s of [-1, 1]) rod(g, [(px - s * 0.3) * FT, -1.7 * FT], [(px + s * 0.3) * FT, 1.7 * FT], 0.22 * FT, WOOD[1]);
  }
  // The pole across their tops.
  const [p0, p1] = [poles[0][0] - 0.4, poles[poles.length - 1][0] + 0.4];
  inked(g, () => g.moveTo(p0 * FT, 0).lineTo(p1 * FT, 0), 0.3 * FT, WOOD[2]);
  // The nets: each sags from the pole to a wavy edge either side, floats along it.
  const spans: [number, number, number][] = v === 2 ? [[-3.2, -0.2, NETS[0]], [0.2, 3.2, NETS[1]]] : [[-2.5, 2.5, color]];
  for (const [a, b, c] of spans) {
    const edge = (sy: number): number[] => {
      const pts: number[] = [];
      const n = Math.max(4, Math.round((b - a) * 1.6));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push((a + (b - a) * t) * FT + (rnd() - 0.5) * 3, sy * (1.25 + Math.sin(Math.PI * t) * 0.35 + (rnd() - 0.5) * 0.4) * FT);
      }
      return pts;
    };
    const north = edge(-1);
    const south = edge(1);
    const half = (e: number[]) => [a * FT - 2, 0, ...e, b * FT + 2, 0];
    g.poly(half(north)).fill(shade(c, 1.1));
    g.poly(half(south)).fill(shade(c, 0.8));
    const lim = 1.3 * FT;
    for (let x = a * FT - lim * 2; x < b * FT; x += 0.7 * FT) {
      const [ax, bx] = [Math.max(x, a * FT + 3), Math.min(x + lim * 2, b * FT - 3)];
      if (bx <= ax) continue;
      for (const d of [-1, 1]) g.moveTo(ax, d * (ax - x - lim) * 0.95).lineTo(bx, d * (bx - x - lim) * 0.95);
    }
    g.stroke({ width: 1, color: shade(c, 0.55), alpha: 0.65, cap: 'round' });
    for (const e of [north, south]) for (let i = 2; i < e.length / 2 - 1; i += 2) g.moveTo(e[i * 2] + (rnd() - 0.5) * 5, 0).lineTo(e[i * 2], e[i * 2 + 1] * 0.85);
    g.stroke({ width: 2, color: shade(c, 0.5), alpha: 0.65, cap: 'round' });
    g.moveTo(a * FT, 0).lineTo(b * FT, 0).stroke({ width: 0.28 * FT, color: shade(c, 1.3), cap: 'round' });
    for (const e of [north, south]) {
      g.moveTo(a * FT - 2, 0);
      for (let i = 0; i < e.length; i += 2) g.lineTo(e[i], e[i + 1]);
      g.lineTo(b * FT + 2, 0).stroke({ width: LINE, color: shade(c, 0.42), join: 'round', cap: 'round' });
    }
    for (const e of [north, south]) for (let i = 1; i < e.length / 2 - 1; i += 2) g.circle(e[i * 2], e[i * 2 + 1] * 0.95, 0.17 * FT).fill(CORK).stroke({ width: 1.1, color: INK });
  }
  // The trestles' crossings over the net.
  for (const [px] of poles) {
    g.circle(px * FT, 0, 0.26 * FT).fill(WOOD[1]).stroke({ width: LINE, color: INK });
    g.circle(px * FT - 1, -1, 0.13 * FT).fill(WOOD[2]);
  }
}

// ---------------------------------------------------------------------------------------------------------
// Parade ground

/** Flagpole, straight down: the pole's top (a gilt ball) over its base, the flag streaming east from it in the
 * wind; a red banner with a gold roundel on a stone plinth (v0); blue with a white
 * cross on a round stepped base (v1); a long green swallowtail on a timber mast with guy ropes to pegs (v2);
 * quartered yellow and black on a plinth with an iron collar (v3). */
export function flagpole(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  // The base.
  if (v === 0 || v === 3) {
    blockTop(g, -0.9 * FT, -0.9 * FT, 0.9 * FT, 0.9 * FT, STONE3, rnd, OUT);
    blockTop(g, -0.55 * FT, -0.55 * FT, 0.55 * FT, 0.55 * FT, STONE3.map((c) => shade(c, 1.06)), rnd, LINE);
  } else if (v === 1) {
    for (const [R, f] of [
      [1.3, 0.9],
      [0.95, 1],
      [0.6, 1.08],
    ] as const)
      domeTop(g, 0, 0, R * FT, STONE3.map((c) => shade(c, f)), rnd, LINE, 16);
  } else {
    // Guy ropes to three pegs.
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.6;
      const [x, y] = [Math.cos(a) * 3.0 * FT, Math.sin(a) * 3.0 * FT];
      inked(g, () => g.moveTo(0, 0).lineTo(x, y), 1, ROPE);
      g.rect(x - 2.2, y - 2.2, 4.4, 4.4).fill(WOOD[1]).stroke({ width: 1, color: INK });
      footGrass(g, x + 2, y + 2, 0.3 * FT, rnd);
    }
  }
  // The flag: a strip of cloth from the pole, rippling, its near half lit.
  const L = (v === 2 ? 4.4 : 3.7) * FT;
  const W = (v === 2 ? 0.5 : 0.85) * FT;
  const top: number[] = [];
  const bot: number[] = [];
  const n = 10;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const wave = Math.sin(t * Math.PI * 2.2 + 0.4) * 0.22 * FT * t;
    const w = v === 2 ? W * (1 - t * 0.35) : W;
    top.push(0.15 * FT + t * L, -w / 2 + wave - 0.3 * FT);
    bot.push(0.15 * FT + t * L, w / 2 + wave - 0.3 * FT);
  }
  // (A swallowtail's notch cut into its fly end.)
  const back: number[] = [];
  for (let i = bot.length - 2; i >= 0; i -= 2) back.push(bot[i], bot[i + 1]);
  const notch = v === 2 ? [top[n * 2] - 0.5 * FT, (top[n * 2 + 1] + bot[n * 2 + 1]) / 2] : [];
  const outline = [...top, ...notch, ...back];
  const cloth = [0xa8322a, 0x2e5a9a, 0x3a7a3a, 0xd8b03a][v];
  g.poly(outline).fill(cloth);
  // The device on it.
  const mid = (t: number): [number, number] => {
    const i = Math.round(t * n) * 2;
    return [top[i], (top[i + 1] + bot[i + 1]) / 2];
  };
  if (v === 0) {
    const [x, y] = mid(0.4);
    g.circle(x, y, 0.28 * FT).fill(0xe0b040).stroke({ width: 1, color: 0x7a5a18 });
    g.circle(x, y, 0.12 * FT).fill(0xa8322a);
  } else if (v === 1) {
    const [x, yy] = mid(0.3);
    for (let i = 0; i < n; i++) {
      const j = i * 2;
      const ym = (top[j + 1] + bot[j + 1]) / 2;
      const ym2 = (top[j + 3] + bot[j + 3]) / 2;
      g.moveTo(top[j], ym).lineTo(top[j + 2], ym2);
    }
    g.stroke({ width: 0.2 * FT, color: 0xf0ece0 });
    g.moveTo(x, yy - W / 2 + 1).lineTo(x, yy + W / 2 - 1).stroke({ width: 0.2 * FT, color: 0xf0ece0 });
  } else if (v === 3) {
    // Quartered: the hoist's north half and the fly's south half black.
    for (let i = 0; i < n; i++) {
      const j = i * 2;
      const [ym, ym2] = [(top[j + 1] + bot[j + 1]) / 2, (top[j + 3] + bot[j + 3]) / 2];
      const edge = i < n / 2 ? top : bot;
      g.poly([edge[j], edge[j + 1], edge[j + 2], edge[j + 3], edge[j + 2], ym2, edge[j], ym]).fill(0x2a2622);
    }
  }
  // Ripple folds and the lit near half.
  for (let i = 2; i < n; i += 3) g.moveTo(top[i * 2], top[i * 2 + 1] + 1).lineTo(top[i * 2] + 2, (top[i * 2 + 1] + bot[i * 2 + 1]) / 2 + 3);
  g.stroke({ width: 1.4, color: shade(cloth, 0.6), alpha: 0.6, cap: 'round' });
  g.poly([top[0], top[1], top[8], top[9], top[8], top[9] + W * 0.3, top[0], top[1] + W * 0.3]).fill({ color: 0xffffff, alpha: 0.16 });
  g.poly(outline).stroke({ width: LINE, color: INK, join: 'round' });
  // The halyard down the pole, the pole's top: a gilt ball, or a plain cap on the mast.
  inked(g, () => g.moveTo(0.1 * FT, -0.2 * FT).lineTo(0.5 * FT, 0.5 * FT), 0.8, ROPE);
  if (v === 3) g.circle(0, 0, 0.36 * FT).stroke({ width: 2.2, color: IRON[1] });
  domeTop(g, 0, 0, (v === 2 ? 0.32 : 0.26) * FT, v === 2 ? WOOD : [0x8a6a1e, 0xc8a040, 0xf0d070], rnd);
}

// ---------------------------------------------------------------------------------------------------------
// Cloth market

/** A bolt of cloth lying along x at (x, y): a roll `w` px each side of its middle, `h` across, its dye lit
 * along the north, the edge of its outer turn across it near one end. */
function bolt(g: Graphics, x: number, y: number, w: number, h: number, dye: number, stripe: number | null) {
  g.roundRect(x - w, y - h, w * 2, h * 2, h * 0.9).fill(dye).stroke({ width: 1.5, color: INK });
  if (stripe !== null) for (let k = -2; k <= 2; k++) g.moveTo(x - w + h * 0.6, y + (k * h) / 3).lineTo(x + w - h * 0.6, y + (k * h) / 3).stroke({ width: 1, color: stripe, alpha: 0.85 });
  g.roundRect(x - w * 0.9, y - h * 0.7, w * 1.8, h * 0.55, h * 0.3).fill({ color: shade(dye, 1.3), alpha: 0.6 });
  g.moveTo(x + w * 0.62, y - h * 0.92).lineTo(x + w * 0.62, y + h * 0.92).stroke({ width: 1, color: shade(dye, 0.6) });
}

/** Cloth bolt table, along x: a trestle table under a cloth, bolts of cloth laid across it in a row and
 * stacked, a length unrolled over its front edge, the ell-stick and shears; bright dyes (v0), undyed wool and
 * linen, folded lengths in a pile (v1), striped silks and a brocade (v2), a length measured out across the
 * table with chalk marks, few bolts (v3). */
export function clothTable(g: Graphics, r: number, rnd: () => number, v: number) {
  void r;
  const [X, Y] = [2.6 * FT, 1.15 * FT];
  tableTop(g, -X, -Y, X, Y, [0x7a5a36, 0xa07c50, 0xc8a070], rnd);
  const dyes = [
    [0xb5523a, 0xd1a24c, 0x3f7f7a, 0x7a4a6a, 0x4f72a8, 0x6a8a3a],
    [0xe8dcc0, 0xcfc2a2, 0xa89c84, 0x8a8070, 0xf0e8d4, 0xbcae90],
    [0x8a2a4a, 0x2a6a6a, 0xc89a2a, 0x4a3a7a, 0xd86a5a, 0x3a5a2a],
    [0xb5523a, 0x4f72a8, 0xe8dcc0, 0x6a8a3a, 0x7a4a6a, 0xd1a24c],
  ][v];
  // A length unrolled over the front (south) edge, falling in folds.
  const drape = dyes[v === 3 ? 1 : 0];
  const [dx0, dx1] = v === 3 ? [-2.3 * FT, 2.3 * FT] : [-0.7 * FT, 0.6 * FT];
  const dy0 = v === 3 ? -0.45 * FT : 0.1 * FT;
  g.poly([dx0, dy0, dx1, dy0, dx1 + 3, Y + 0.55 * FT, (dx0 + dx1) / 2, Y + 0.45 * FT, dx0 - 2, Y + 0.6 * FT]).fill(drape).stroke({ width: 1.6, color: INK, join: 'round' });
  for (const f of [0.2, 0.4, 0.6, 0.8]) {
    const x = dx0 + (dx1 - dx0) * f;
    g.moveTo(x, Y).lineTo(x + (f - 0.5) * 4, Y + 0.5 * FT);
  }
  g.stroke({ width: 1.2, color: shade(drape, 0.68) });
  g.moveTo(dx0 + 2, Y).lineTo(dx1 - 2, Y).stroke({ width: 1.4, color: shade(drape, 0.62) });
  g.poly([dx0, dy0, dx1, dy0, dx1, dy0 + 4, dx0, dy0 + 4]).fill({ color: 0xfff1cf, alpha: 0.3 });
  if (v === 3) {
    // Chalk marks along the measured length, the ell-stick laid along it.
    for (let k = 0; k < 5; k++) g.moveTo((-2.0 + k * 0.9) * FT, dy0 + 3).lineTo((-2.0 + k * 0.9) * FT, dy0 + 0.35 * FT);
    g.stroke({ width: 1.2, color: 0xf8f4ec, alpha: 0.9 });
  }
  const stripe = v === 2 ? 0xf0dca0 : null;
  const [bw, bh] = [0.95 * FT, 0.27 * FT];
  if (v !== 3) {
    // Bolts across the back half, stacked two high at one end.
    const row: [number, number][] = [
      [-1.55, -0.72],
      [-1.55, -0.2],
      [1.35, -0.72],
      [1.35, -0.2],
      [1.35, 0.32],
    ];
    row.forEach(([x, y], i) => bolt(g, x * FT, y * FT, bw, bh, dyes[(i + 1) % dyes.length], i % 2 && stripe !== null ? stripe : i === 3 ? stripe : null));
    bolt(g, -1.45 * FT, -0.48 * FT, bw, bh, dyes[4], null);
    if (v === 1) {
      // Folded lengths in a pile.
      for (let k = 0; k < 3; k++) blockTop(g, (-2.3 + k * 0.08) * FT, (0.2 - k * 0.08) * FT, (-1.0 + k * 0.08) * FT, (0.95 - k * 0.08) * FT, [shade(dyes[k + 1], 0.8), dyes[k + 1], shade(dyes[k + 1], 1.12)], rnd, 1.2);
    }
    if (v === 2) {
      // A brocade length folded on the table, a gold pattern in rows.
      g.rect(-0.2 * FT, -0.95 * FT, 1.0 * FT, 0.8 * FT).fill(0x4a1e3a).stroke({ width: 1.3, color: INK });
      for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) g.circle((0.0 + i * 0.3) * FT, (-0.75 + k * 0.38) * FT, 1.6).fill(0xd8b040);
    }
  } else {
    bolt(g, -1.6 * FT, 0.7 * FT, bw * 0.8, bh, dyes[0], null);
    bolt(g, 1.6 * FT, 0.7 * FT, bw * 0.8, bh, dyes[3], null);
  }
  // The ell-stick and the shears.
  inked(g, () => g.moveTo(-2.2 * FT, -0.95 * FT).lineTo(0.9 * FT, -0.95 * FT), 0.14 * FT, 0xd8b880);
  for (let k = 1; k < 6; k++) g.moveTo((-2.2 + k * 0.52) * FT, -1.02 * FT).lineTo((-2.2 + k * 0.52) * FT, -0.88 * FT);
  g.stroke({ width: 1, color: 0x5a4020 });
  const [sx, sy] = [0.5 * FT, 0.55 * FT];
  for (const s of [-1, 1]) {
    inked(g, () => g.moveTo(sx, sy).lineTo(sx + 0.75 * FT, sy + s * 0.12 * FT), 1.8, IRON[3]);
    inked(g, () => g.circle(sx - 0.25 * FT, sy + s * 0.14 * FT, 0.13 * FT), 1.4, IRON[2]);
  }
  g.circle(sx, sy, 1.4).fill(IRON[0]);
}
