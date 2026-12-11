// Biome dressing, art batch 1 (proposed 2026-12-11, for the user's approval in `?gallery=1` before the generator
// places them): six more looks of tall grass (`tallGrass` looks 4-27, four each) and four more trees (birch, tree
// fern, fir, baobab; gallery ids in `PROPOSED`, atlas.ts, until they have kinds of their own).
import { Graphics } from 'pixi.js';
import { INK, blob, oval, shade } from './common';
import { LINE, OUT } from '../pen';
import { bareLimbs, boughs, canopy, drawLimbs, lit, whorl } from './plants';

type Rnd = () => number;

/** A feathery frond from (x0, y0) out along `a`, `len` long: a bowed spine (`bend`) with many short leaflet
 * strokes swept toward the tip, longest a little before the middle; all in a dark tone of its own green first,
 * then the green, so the frond has one soft outline, and a lighter midrib. */
export function featherFrond(g: Graphics, x0: number, y0: number, a: number, len: number, w: number, bend: number, color: number, rnd: Rnd, steps = 14, lw = 2.4) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const p1 = [x0 + c * len * 0.5 - s * len * bend, y0 + s * len * 0.5 + c * len * bend];
  const p2 = [x0 + c * len, y0 + s * len];
  const at = (t: number) => {
    const u = 1 - t;
    const x = u * u * x0 + 2 * u * t * p1[0] + t * t * p2[0];
    const y = u * u * y0 + 2 * u * t * p1[1] + t * t * p2[1];
    const dx = 2 * u * (p1[0] - x0) + 2 * t * (p2[0] - p1[0]);
    const dy = 2 * u * (p1[1] - y0) + 2 * t * (p2[1] - p1[1]);
    const m = Math.hypot(dx, dy) || 1;
    return [x, y, dx / m, dy / m];
  };
  const leaves: number[][] = [];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const [x, y, tx, ty] = at(t);
    const ll = w * Math.sin(Math.PI * Math.pow(t, 0.8)) * (0.85 + 0.3 * rnd());
    for (const side of [1, -1]) {
      const dx = -ty * side * 0.85 + tx * 0.5;
      const dy = tx * side * 0.85 + ty * 0.5;
      leaves.push([x, y, x + dx * ll, y + dy * ll]);
    }
  }
  for (const [width, col] of [
    [lw + 2, shade(color, 0.45)],
    [lw, color],
  ]) {
    g.moveTo(x0, y0).quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]);
    for (const [x, y, x2, y2] of leaves) g.moveTo(x, y).lineTo(x2, y2);
    g.stroke({ width, color: col, cap: 'round', join: 'round' });
  }
  g.moveTo(x0, y0).quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]).stroke({ width: 1.2, color: shade(color, 1.35) });
}

/** A fern's fiddlehead from above: a small curled bud, its coil drawn in. */
function fiddlehead(g: Graphics, x: number, y: number, s: number, color: number) {
  g.circle(x, y, s).fill(color).stroke({ width: 1.2, color: INK });
  g.moveTo(x + s * 0.55, y).arc(x, y, s * 0.55, 0, Math.PI * 1.5).stroke({ width: 1, color: shade(color, 0.55), cap: 'round' });
}

/** Grass tufts as tall grass draws them (a fountain of blades, a lighter inner tuft nearer the light), in
 * `tones` (dark, mid, light); `spiky` sharper and more ragged. Returns each tuft's centre, size and tips. */
function tufts(g: Graphics, r: number, rnd: Rnd, tones: readonly number[], spiky: boolean): [number, number, number, [number, number][]][] {
  const n = 2 + Math.floor(rnd() * 2);
  const ph = rnd() * Math.PI * 2;
  const out: [number, number, number, [number, number][]][] = [];
  for (let i = 0; i < n; i++) {
    const a = ph + (i / n) * Math.PI * 2;
    const x = Math.cos(a) * r * 0.3;
    const y = Math.sin(a) * r * 0.3;
    const rr = r * (0.58 + 0.1 * rnd());
    const tips = boughs(spiky ? 18 : 14, rnd).map(([t, k]): [number, number] => [t, k * (spiky ? 0.45 + 0.55 * rnd() : 0.6 + 0.4 * rnd())]);
    const inner = spiky ? 0.3 : 0.4;
    whorl(g, x, y, rr, tips, inner);
    g.fill(tones[0]).stroke({ width: 1.5, color: shade(tones[0], 0.45), join: 'round' });
    whorl(g, x - rr * 0.08, y - rr * 0.08, rr * 0.7, tips, inner);
    g.fill(tones[1]);
    whorl(g, x - rr * 0.14, y - rr * 0.14, rr * 0.38, boughs(10, rnd), inner + 0.05);
    g.fill(tones[2]);
    out.push([x, y, rr, tips]);
  }
  return out;
}

/** G1: seed-head grass (steppe, savanna): olive tufts with long stalks laid outward, each with a gold seed head. */
function seedHeads(g: Graphics, r: number, rnd: Rnd, v: number) {
  const tones = [
    [0x7a8a3c, 0x98a64a, 0xb8bc60],
    [0x86883a, 0xa4a448, 0xc4c060],
    [0x6e8640, 0x8ea24e, 0xb0bc66],
    [0x8e8a3c, 0xaaa44a, 0xcabe62],
  ][v];
  const gold = [0xd2a845, 0xd8b452, 0xc89c40, 0xdcb85a][v];
  for (const [x, y, rr] of tufts(g, r, rnd, tones, false)) {
    const out = Math.atan2(y, x);
    for (let j = 0; j < 3; j++) {
      const a = out + (j - 1) * 0.75 + (rnd() - 0.5) * 0.4;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const l = rr * (0.95 + 0.15 * rnd());
      g.moveTo(x, y).lineTo(x + c * l, y + s * l).stroke({ width: 2.6, color: shade(tones[0], 0.45), cap: 'round' });
      g.moveTo(x, y).lineTo(x + c * l, y + s * l).stroke({ width: 1.2, color: 0xc4b06a, cap: 'round' });
      const [hx, hy] = [x + c * l * 0.78, y + s * l * 0.78];
      g.poly(oval(hx, hy, r * 0.22, r * 0.085, a)).fill(gold).stroke({ width: LINE * 0.8, color: INK });
      g.poly(oval(hx - r * 0.03, hy - r * 0.03, r * 0.13, r * 0.032, a)).fill({ color: shade(gold, 1.25), alpha: 0.9 });
    }
  }
}

/** One fern frond from (x0, y0) out along `a`: an arching spine with a pale midrib and short pinnae stroked
 * along both sides (separated, so the edge is notched), tapering to a pointed, paler tip. */
function fernFrond(g: Graphics, x0: number, y0: number, a: number, len: number, bend: number, color: number, rnd: Rnd) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const p1 = [x0 + c * len * 0.5 - s * len * bend, y0 + s * len * 0.5 + c * len * bend];
  const p2 = [x0 + c * len - s * len * bend * 0.9, y0 + s * len + c * len * bend * 0.9];
  const steps = 8;
  const pin: [number, number, number, number, number][] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 0.6);
    const u = 1 - t;
    const x = u * u * x0 + 2 * u * t * p1[0] + t * t * p2[0];
    const y = u * u * y0 + 2 * u * t * p1[1] + t * t * p2[1];
    const dx = 2 * u * (p1[0] - x0) + 2 * t * (p2[0] - p1[0]);
    const dy = 2 * u * (p1[1] - y0) + 2 * t * (p2[1] - p1[1]);
    const m = Math.hypot(dx, dy) || 1;
    const [tx, ty] = [dx / m, dy / m];
    const ll = len * 0.27 * Math.min(1, 0.5 + t * 1.3) * (1 - t * 0.8) * (0.9 + 0.2 * rnd());
    for (const side of [1, -1]) pin.push([x, y, x + (-ty * side * 0.95 + tx * 0.45) * ll, y + (tx * side * 0.95 + ty * 0.45) * ll, t]);
  }
  const spine = () => g.moveTo(x0, y0).quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]);
  spine();
  for (const [x, y, x2, y2] of pin) g.moveTo(x, y).lineTo(x2, y2);
  g.stroke({ width: 4.2, color: shade(color, 0.4), cap: 'round', join: 'round' });
  for (const pale of [false, true]) {
    spine();
    for (const [x, y, x2, y2, t] of pin) if (pale === t > 0.6) g.moveTo(x, y).lineTo(x2, y2);
    g.stroke({ width: 2.4, color: pale ? shade(color, 1.28) : color, cap: 'round', join: 'round' });
  }
  spine();
  g.stroke({ width: 1.3, color: shade(color, 1.5), cap: 'round' });
}

/** G2: fern clumps (forest and rainforest floor): a few long, arching, pointed fronds radiating from one
 * centre, each with a midrib and notched sides, a curled fiddlehead at the heart; cooler and lighter than the
 * broadleaf shrubs. */
function fernClump(g: Graphics, r: number, rnd: Rnd, v: number) {
  const green = [0x5c9664, 0x64a06a, 0x56946c, 0x6aa266][v];
  const m = 6 + (v % 2);
  const fp = rnd() * Math.PI * 2;
  const bend = (rnd() < 0.5 ? -1 : 1) * 0.3;
  const fr: [number, number][] = [];
  for (let i = 0; i < m; i++) fr.push([fp + ((i + (rnd() - 0.5) * 0.35) / m) * Math.PI * 2, r * (0.82 + 0.16 * rnd())]);
  // The far (SE) fronds first, so the lit NW ones lie over them.
  fr.sort((p, q) => Math.cos(q[0]) + Math.sin(q[0]) - (Math.cos(p[0]) + Math.sin(p[0])));
  for (const [a, len] of fr) fernFrond(g, 0, 0, a, len, bend, shade(green, 0.88 + 0.22 * lit(a)), rnd);
  g.circle(0, 0, r * 0.1).fill(0x5a4026).stroke({ width: 1.2, color: INK });
  fiddlehead(g, -r * 0.02, -r * 0.02, r * 0.1, shade(green, 1.35));
}

/** G3: sedge and rush tussocks (swamp edges, tundra): dense round tussocks of fine blades arching out from a
 * dark heart, a few rush stems with brown tips. */
function sedge(g: Graphics, r: number, rnd: Rnd, v: number) {
  const tones = [
    [0x38584a, 0x4c7058, 0x70987a],
    [0x3e5a46, 0x547660, 0x7ca084],
    [0x4c5a44, 0x66744e, 0x8c9a68],
    [0x38604c, 0x4c7a5e, 0x70a484],
  ][v];
  const n = 1 + Math.floor(rnd() * 2);
  const ph = rnd() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a0 = ph + (i / n) * Math.PI * 2;
    const [x, y] = n === 1 ? [0, 0] : [Math.cos(a0) * r * 0.32, Math.sin(a0) * r * 0.32];
    const rr = r * (n === 1 ? 0.85 : 0.6);
    g.poly(blob(x, y, rr * 0.5, 9, 0.2, rnd)).fill(shade(tones[0], 0.8)).stroke({ width: LINE, color: INK, join: 'round' });
    // Blades in three layers: long dark ones out to the rim, then mid, then short light ones nearer the light.
    for (let layer = 0; layer < 3; layer++) {
      const m = [22, 16, 10][layer];
      const len = rr * [0.95, 0.7, 0.45][layer];
      const off = -rr * 0.06 * layer;
      const blades: number[][] = [];
      for (let j = 0; j < m; j++) {
        const a = (j / m) * Math.PI * 2 + rnd() * 0.3;
        const l = len * (0.75 + 0.25 * rnd());
        const sx = x + off + Math.cos(a) * rr * 0.12;
        const sy = y + off + Math.sin(a) * rr * 0.12;
        blades.push([sx, sy, x + off + Math.cos(a + 0.12) * l, y + off + Math.sin(a + 0.12) * l, a]);
      }
      if (layer === 0) for (const [sx, sy, ex, ey] of blades) g.moveTo(sx, sy).lineTo(ex, ey).stroke({ width: 3.4, color: shade(tones[0], 0.45), cap: 'round' });
      for (const [sx, sy, ex, ey, a] of blades) g.moveTo(sx, sy).lineTo(ex, ey).stroke({ width: [1.8, 1.7, 1.6][layer], color: shade(tones[layer], 1 + 0.15 * lit(a)), cap: 'round' });
    }
    // Rush stems: dark, upright, a brown tip each.
    for (let j = 0; j < 3; j++) {
      const a = rnd() * Math.PI * 2;
      const d = rr * (0.3 + 0.35 * rnd());
      const [tx, ty] = [x + Math.cos(a) * d, y + Math.sin(a) * d];
      g.moveTo(x, y).lineTo(tx, ty).stroke({ width: 2.4, color: INK, cap: 'round' });
      g.moveTo(x, y).lineTo(tx, ty).stroke({ width: 1.1, color: 0x4a5a2a, cap: 'round' });
      g.circle(tx, ty, r * 0.045).fill(0x6a4a2a).stroke({ width: 1, color: INK });
    }
  }
}

/** G4: heather (hills, alpine, cold desert): two or three low rounded mounds, purple-brown, with flower
 * specks on their lit sides. */
function heather(g: Graphics, r: number, rnd: Rnd, v: number) {
  // Olive-brown foliage under a bloom (out of bloom, russet, in v1).
  const [dark, bloom, flower] = [
    [0x4a4632, 0x845a74, 0xb88aa6],
    [0x4a4232, 0x86664a, 0xa88a66],
    [0x4c4834, 0x8e6078, 0xc292ac],
    [0x464232, 0x765a6c, 0xa08292],
  ][v];
  const n = 2 + Math.floor(rnd() * 2);
  const ph = rnd() * Math.PI * 2;
  const mounds: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = ph + ((i + (rnd() - 0.5) * 0.3) / n) * Math.PI * 2;
    const d = r * (0.34 + 0.1 * rnd());
    mounds.push([Math.cos(a) * d, Math.sin(a) * d, r * (0.36 + 0.1 * rnd())]);
  }
  mounds.sort((p, q) => q[0] + q[1] - (p[0] + p[1]));
  for (const [x, y, rr] of mounds) {
    // A low lumpy mound: small lobes outlined together, foliage, then the bloom over its lit side.
    const lobes: number[][] = [[x, y, rr * 0.55]];
    const lp = rnd() * Math.PI * 2;
    for (let j = 0; j < 6; j++) {
      const a = lp + (j / 6) * Math.PI * 2 + rnd() * 0.4;
      lobes.push([x + Math.cos(a) * rr * 0.5, y + Math.sin(a) * rr * 0.5, rr * (0.4 + 0.12 * rnd())]);
    }
    for (const [lx, ly, lr] of lobes) g.circle(lx, ly, lr + LINE).fill(INK);
    for (const [lx, ly, lr] of lobes) g.circle(lx, ly, lr).fill(dark);
    for (const [lx, ly, lr] of lobes) g.circle(lx - lr * 0.15, ly - lr * 0.15, lr * 0.72).fill(shade(dark, 1.3));
    // Bloom on the lobes facing the light only.
    for (const [lx, ly, lr] of lobes) if (lx + ly - 2 * (x + y) <= rr * 0.1) g.circle(lx - lr * 0.25, ly - lr * 0.25, lr * 0.5).fill(bloom);
    for (let j = 0; j < 10; j++) {
      const a = Math.PI * 1.25 + (rnd() - 0.5) * 2.8;
      const d = rr * 0.7 * Math.sqrt(rnd());
      g.circle(x - rr * 0.15 + Math.cos(a) * d, y - rr * 0.15 + Math.sin(a) * d, r * (0.035 + 0.02 * rnd())).fill(shade(flower, 0.95 + 0.2 * rnd()));
    }
  }
}

/** G5: dry bunchgrass (hot desert, ashland): ragged pale straw tufts and a few bare seed stalks. */
function bunchgrass(g: Graphics, r: number, rnd: Rnd, v: number) {
  const tones = [
    [0x9a8650, 0xbca66a, 0xdacb8e],
    [0xa08a56, 0xc2ac72, 0xe0d098],
    [0x8e8452, 0xb0a46c, 0xd0c68e],
    [0xa69060, 0xc8b07a, 0xe6d6a2],
  ][v];
  for (const [x, y, rr] of tufts(g, r * 0.95, rnd, tones, true)) {
    for (let j = 0; j < 2; j++) {
      const a = rnd() * Math.PI * 2;
      const l = rr * (0.85 + 0.2 * rnd());
      const [ex, ey] = [x + Math.cos(a) * l, y + Math.sin(a) * l];
      g.moveTo(x, y).lineTo(ex, ey).stroke({ width: 2.4, color: shade(tones[0], 0.45), cap: 'round' });
      g.moveTo(x, y).lineTo(ex, ey).stroke({ width: 1, color: tones[2], cap: 'round' });
    }
  }
}

/** G6: snow-tipped grass (tundra, taiga clearings): frosty grey-green tufts with snow lying on their tips and
 * a little in each heart. */
function snowGrass(g: Graphics, r: number, rnd: Rnd, v: number) {
  const tones = [
    [0x56704e, 0x708a64, 0x90a882],
    [0x5e6e4e, 0x7a8862, 0x9aa680],
    [0x4e6a54, 0x68846a, 0x88a48a],
    [0x66704c, 0x828a60, 0xa2a87e],
  ][v];
  const snow = 0xf2f4f4;
  const rim = 0x9aa6b0;
  for (const [x, y, rr, tips] of tufts(g, r, rnd, tones, false)) {
    tips.forEach(([a, k], i) => {
      // Snow sits on the tips facing the light, and on some of the others.
      if (lit(a) < 0.1 || i % 2) return;
      const d = rr * k * 0.78;
      g.circle(x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.075).fill(snow).stroke({ width: 1, color: rim });
    });
    g.poly(blob(x - rr * 0.06, y - rr * 0.06, rr * 0.2, 7, 0.3, rnd)).fill(snow).stroke({ width: 1, color: rim });
  }
}

/** The biome dressing's grass looks, as tall grass looks 4-27: `look` 0 seed heads, 1 fern, 2 sedge, 3 heather,
 * 4 dry bunchgrass, 5 snow-tipped; `v` 0-3 within it. */
export function grassLook(g: Graphics, r: number, rnd: Rnd, look: number, v: number) {
  [seedHeads, fernClump, sedge, heather, bunchgrass, snowGrass][look % 6](g, r, rnd, v);
}

/** Leafy clusters as `canopy` draws them, at (x, y): `s` their radius. */
function cluster(g: Graphics, x: number, y: number, s: number, rnd: Rnd, colors: readonly number[], lobes: number) {
  g.save().setTransform(1, 0, 0, 1, x, y);
  canopy(g, s, rnd, colors, lobes);
  g.restore();
}

/** T1 birch: a light, airy round crown of small separate leaf clusters, the white limbs (with black marks)
 * showing in the gaps between them. */
export function birch(g: Graphics, r: number, rnd: Rnd, v: number) {
  const colors = [
    [0x4a6a2a, 0x6e9238, 0x9cbc58],
    [0x52702e, 0x7a9a3e, 0xa8c460],
    [0x5a6e28, 0x86963a, 0xb8c25a],
    [0x466c34, 0x6a9446, 0x96bc66],
  ][v];
  const limbs = bareLimbs(rnd, 5, r * 0.44, r * 0.075, 1, 0.5, 1, 0, 0.3);
  drawLimbs(g, limbs, [0x8a8478, 0xe8e4d8, 0xffffff], 2.5);
  for (const [x, y, x2, y2, w] of limbs) {
    if (w < 3 || rnd() < 0.3) continue;
    const t = 0.3 + 0.4 * rnd();
    const [mx, my] = [x + (x2 - x) * t, y + (y2 - y) * t];
    const len = Math.hypot(x2 - x, y2 - y) || 1;
    const [nx, ny] = [(-(y2 - y) / len) * w * 0.45, ((x2 - x) / len) * w * 0.45];
    g.moveTo(mx - nx, my - ny).lineTo(mx + nx, my + ny).stroke({ width: Math.max(1.4, w * 0.35), color: 0x2a2622, cap: 'round' });
  }
  // Darker bark flecks along every limb, so the white trunk stays readable on pale ground.
  for (const [x, y, x2, y2, w] of limbs) {
    const len = Math.hypot(x2 - x, y2 - y) || 1;
    const [tx, ty] = [(x2 - x) / len, (y2 - y) / len];
    const nf = Math.max(2, Math.round(len / 9));
    for (let i = 0; i < nf; i++) {
      const t = (i + 0.3 + 0.4 * rnd()) / nf;
      const o = (rnd() - 0.5) * w * 0.55;
      const [fx, fy] = [x + (x2 - x) * t - ty * o, y + (y2 - y) * t + tx * o];
      const fl = 2 + 2.5 * rnd();
      g.moveTo(fx - tx * fl * 0.3 - ty * fl * 0.5, fy - ty * fl * 0.3 + tx * fl * 0.5).lineTo(fx + tx * fl * 0.3 + ty * fl * 0.5, fy + ty * fl * 0.3 - tx * fl * 0.5).stroke({ width: 1.5, color: 0x4a4038, cap: 'round' });
    }
  }
  // The crown: a ring of clusters, lowest (SE) first, and a smaller one near the heart, gaps left between.
  const k = 5 + (v % 2);
  const ph = rnd() * Math.PI * 2;
  const parts: number[][] = [];
  for (let i = 0; i < k; i++) {
    const a = ph + ((i + (rnd() - 0.5) * 0.35) / k) * Math.PI * 2;
    const d = r * (0.46 + 0.06 * rnd());
    parts.push([Math.cos(a) * d, Math.sin(a) * d, r * (0.27 + 0.06 * rnd())]);
  }
  parts.push([(rnd() - 0.6) * r * 0.16, (rnd() - 0.6) * r * 0.16, r * 0.22]);
  parts.sort((p, q) => q[0] + q[1] - (p[0] + p[1]));
  for (const [x, y, s] of parts) cluster(g, x, y, s, rnd, colors, 5);
}

/** T2 tree fern: many long feathery fronds radiating from a fibrous brown heart, finer than the palm's, a few
 * young ones and fiddleheads curled in the middle. */
export function treeFern(g: Graphics, r: number, rnd: Rnd, v: number) {
  const green = [0x4e8a3a, 0x568e3c, 0x46803e, 0x5e8a36][v];
  const n = 11 + Math.floor(rnd() * 3);
  const ph = rnd() * Math.PI * 2;
  const bend = (rnd() < 0.5 ? -1 : 1) * 0.12;
  const dead = v === 3 ? Math.floor(rnd() * n) : -1;
  for (let i = 0; i < n; i++) {
    const a = ph + ((i + (rnd() - 0.5) * 0.35) / n) * Math.PI * 2;
    const c = i === dead ? 0x8a7040 : shade(green, 0.82 + 0.25 * lit(a));
    featherFrond(g, 0, 0, a, r * (0.86 + 0.1 * rnd()), r * 0.16, bend * (0.6 + 0.8 * rnd()), c, rnd, 16, 2);
  }
  for (let i = 0; i < 5; i++) {
    const a = ph + ((i + 0.5) / 5) * Math.PI * 2 + (rnd() - 0.5) * 0.4;
    featherFrond(g, 0, 0, a, r * (0.45 + 0.1 * rnd()), r * 0.12, bend, shade(green, 1.12 + 0.2 * lit(a)), rnd, 10, 1.8);
  }
  g.poly(blob(0, 0, r * 0.13, 9, 0.3, rnd)).fill(0x5a4028).stroke({ width: LINE, color: INK, join: 'round' });
  g.poly(blob(-r * 0.03, -r * 0.03, r * 0.07, 7, 0.3, rnd)).fill(0x7a5a38);
  for (let i = 0; i < 3; i++) {
    const a = ph + i * 2.1 + rnd() * 0.5;
    fiddlehead(g, Math.cos(a) * r * 0.08, Math.sin(a) * r * 0.08, r * 0.045, shade(green, 1.35));
  }
}

/** T3 fir: a second conifer, a narrow spire set apart from the spruce by its shape: five starry tiers of few,
 * long, pointed bough tips with deep notches, each tier's points between the ones below and casting a dark
 * band on the tier under it, so it reads as stacked layers to a sharp top; a shade more blue-grey. */
export function fir(g: Graphics, r: number, rnd: Rnd, v: number) {
  const tones = [
    [0x172a2a, 0x203a38, 0x2c4c46, 0x3b6052, 0x4e7660],
    [0x182c28, 0x223c34, 0x2e4e40, 0x3d624c, 0x50785a],
    [0x162a2e, 0x1f3a3c, 0x2a4c4a, 0x395f58, 0x4b7466],
    [0x1a2c2a, 0x243c36, 0x304e42, 0x40624e, 0x52785c],
  ][v];
  const layers: [number, number, number][] = [
    [0.8, 9, 0.52],
    [0.63, 8, 0.52],
    [0.47, 7, 0.54],
    [0.32, 6, 0.56],
    [0.18, 5, 0.55],
  ];
  let ph = rnd() * Math.PI * 2;
  layers.forEach(([k, n, inner], l) => {
    const off = -l * r * 0.04;
    const tips: [number, number][] = [];
    for (let i = 0; i < n; i++) tips.push([ph + ((i + (rnd() - 0.5) * 0.25) / n) * Math.PI * 2, 0.9 + 0.1 * rnd()]);
    // The next tier's points fall between these.
    ph += Math.PI / n;
    if (l > 0) {
      whorl(g, off + r * 0.035, off + r * 0.035, r * k * 1.04, tips, inner);
      g.fill({ color: 0x0c1614, alpha: 0.45 });
    }
    whorl(g, off, off, r * k, tips, inner);
    g.fill(tones[l]);
    if (l === 0) g.stroke({ width: OUT, color: INK, join: 'round' });
    else g.stroke({ width: 1.4, color: shade(tones[l - 1], 0.6), join: 'round' });
    const h = r * k * 0.07;
    whorl(g, off - h, off - h, r * k * 0.78, tips, inner);
    g.fill({ color: shade(tones[l], 1.2), alpha: 0.5 });
  });
  // The leader: a sharp little four-pointed tip.
  const [tx, ty] = [-r * 0.17, -r * 0.17];
  whorl(g, tx, ty, r * 0.07, [0, 1, 2, 3].map((i): [number, number] => [ph + (i * Math.PI) / 2, 1]), 0.35);
  g.fill(shade(tones[4], 1.3));
}

/** T4 baobab: a broad, flat-topped, sparse crown: small leaf clusters at the ends of stubby, thick limbs that
 * fan out from the huge trunk, which the crown hides from above (a darker central mass, lighter clusters toward the
 * rim); the dry-season look (v3) sparser, with bare limbs showing. */
export function baobab(g: Graphics, r: number, rnd: Rnd, v: number) {
  const colors = [
    [0x5e5e2a, 0x8a8a3e, 0xb6b25e],
    [0x645f28, 0x928c3c, 0xbeb55e],
    [0x585c2c, 0x828842, 0xb0b262],
    [0x6a6428, 0x989038, 0xc4b65a],
  ][v];
  const bark = [0x5e524a, 0x948476, 0xbcae9e];
  const tr = r * 0.27;
  const limbs = bareLimbs(rnd, 6 + Math.floor(rnd() * 2), r * 0.4, r * 0.13, 1, 0.45, 1, 0.3, 0.2);
  // From above the crown hides the trunk: the limbs show only toward the rim, over them a darker central mass.
  drawLimbs(g, limbs, bark, 3);
  // (The heart a little darker than the rim, so the rim's separate clusters stand out round it.)
  const dark = colors.map((c) => shade(c, 0.78));
  const hub = v === 3 ? 0.2 : 0.3;
  if (v === 3) {
    // Dry season: the trunk's top is a small mass under the limb hub, mostly covered by a few bare-ish clusters.
    g.poly(blob(0, 0, tr * 0.6, 10, 0.18, rnd)).fill(bark[1]).stroke({ width: OUT, color: INK, join: 'round' });
    g.poly(blob(-tr * 0.08, -tr * 0.08, tr * 0.4, 9, 0.25, rnd)).fill(bark[2]);
  }
  const a0 = rnd() * Math.PI * 2;
  const core = v === 3 ? 3 : 5;
  for (let i = 0; i < core; i++) {
    const a = a0 + (i / core) * Math.PI * 2;
    cluster(g, Math.cos(a) * r * hub, Math.sin(a) * r * hub, r * (v === 3 ? 0.17 : 0.24), rnd, dark, 5);
  }
  if (v !== 3) cluster(g, 0, 0, r * 0.3, rnd, dark, 5);
  // Leaf clusters at the limbs' ends (the ends no other limb starts from), kept inside the crown's flat round.
  const starts = new Set(limbs.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`));
  const ends = limbs.filter(([, , x2, y2]) => !starts.has(`${x2.toFixed(2)},${y2.toFixed(2)}`));
  const parts: number[][] = [];
  for (const [x, y, x2, y2] of ends) {
    if (v === 3 && rnd() < 0.4) continue;
    const d = Math.hypot(x2, y2) || 1;
    const k = Math.min(1, (r * 0.62) / d);
    parts.push([x2 * k, y2 * k, r * (0.19 + 0.06 * rnd())]);
    // A smaller cluster partway along, so the crown reads as one broad flat spread with gaps in it.
    if (v !== 3 && rnd() < 0.7) parts.push([(x + x2) * 0.5, (y + y2) * 0.5, r * (0.14 + 0.04 * rnd())]);
  }
  parts.sort((p, q) => q[0] + q[1] - (p[0] + p[1]));
  for (const [x, y, s] of parts) cluster(g, x, y, s, rnd, colors, 5);
}
