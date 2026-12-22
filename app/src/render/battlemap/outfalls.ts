// A sewer's mouth in a bank (`under::outfalls`), seen from above: a stone headwall with splayed wings, the dark
// opening under its arch (open, barred by a hinged grate, or the end of a wide pipe), and what runs out of it.
// Drawn by `structures.ts` `drawEntrance` in atlas pixels (`PX` a square) through its `at(a, b)` frame: `a` out
// of the bank from the water's edge, `b` along it.
import type { Graphics } from 'pixi.js';
import { PX } from '../scale';
import { INK } from '../pen';

type At = (a: number, b: number) => [number, number];

const STONE = [0x7c766a, 0x9e988c, 0xb8b2a4];
const IRON = [0x4a4540, 0x6a655e, 0x8a847a];
const DARK = 0x15130f;
/** The light, upper left, as the furniture has it. */
const L: [number, number] = [-Math.SQRT1_2, -Math.SQRT1_2];

/** `style` 0 an open culvert, 1 a grated one, 2 a pipe; 3-5 the same over dry ground (a dry moat). */
export function drawOutfall(g: Graphics, at: At, style: number, rnd: () => number) {
  const look = style % 3;
  const dry = style >= 3;
  const pts = (...ab: number[]) => {
    const out: number[] = [];
    for (let i = 0; i < ab.length; i += 2) out.push(...at(ab[i], ab[i + 1]));
    return out;
  };
  // Half the opening's width: 5 ft of culvert, 4 ft of pipe.
  const hw = look === 2 ? 0.36 : 0.5;
  // The runoff: nested tongues, each shorter and narrower, fading out over the water or the ditch's floor.
  const reach = dry ? 1.9 : 2.3;
  const tongue = (len: number, w: number, spread: number) => {
    const n = 9;
    const [l, r]: number[][] = [[], []];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      // Widening as it goes, rounding off at its end.
      const half = (w + spread * t) * Math.sqrt(Math.max(0, 1 - t ** 5)) + (k && k < n ? (rnd() - 0.5) * 0.07 : 0);
      const bend = dry ? Math.sin(t * 3 + reach) * 0.12 * t : 0;
      l.push(...at(0.02 + t * len, bend - half));
      r.unshift(...at(0.02 + t * len, bend + half));
    }
    return [...l, ...r];
  };
  const wash = dry ? 0x5b5138 : 0x74745a;
  for (const [k, a] of [[1, 0.2], [0.72, 0.24], [0.46, 0.28]]) g.poly(tongue(reach * k, hw * 0.8, dry ? 0.12 * k : 0.5 * k)).fill({ color: wash, alpha: a });
  if (dry) g.poly(tongue(reach * 0.8, hw * 0.34, -0.06)).fill({ color: 0x7d8a72, alpha: 0.6 });
  // Flow lines down its middle, and foam where it meets the water.
  for (const b of [-0.45, 0.05, 0.5]) {
    const s = 0.3 + rnd() * 0.25;
    g.moveTo(...at(s, b * hw)).quadraticCurveTo(...at(s + 0.35, b * hw * 1.3), ...at(s + 0.6 + rnd() * 0.4, b * hw * (dry ? 1 : 1.9)));
  }
  g.stroke({ width: 0.03 * PX, color: 0xd5dccb, alpha: dry ? 0.4 : 0.6, cap: 'round' });
  if (!dry) {
    for (let k = 0; k < 7; k++) g.circle(...at(0.3 + rnd() * 0.25, (rnd() * 2 - 1) * hw), (0.035 + rnd() * 0.035) * PX);
    g.fill({ color: 0xeef2e8, alpha: 0.7 });
  }

  // The headwall's shadow, away from the light.
  const W = hw + 0.42;
  const wall = [-0.36, -W, 0.0, -W, 0.0, W, -0.36, W];
  const wing = (s: number) => pts(-0.2, s * (W - 0.04), -0.2, s * (W + 0.16), 0.42, s * (W + 0.36), 0.42, s * (W + 0.18), 0.0, s * (hw + 0.12), 0.0, s * (W - 0.04));
  const shadow = (poly: number[], d: number) => g.poly(poly.map((v, i) => v - L[i % 2] * d * PX)).fill({ color: 0x000000, alpha: 0.24 });
  shadow(pts(...wall), 0.12);
  for (const s of [-1, 1]) shadow(wing(s), 0.08);

  // The dark under the arch, just out from the wall.
  g.poly(pts(-0.05, -hw, 0.16, -hw * 0.94, 0.16, hw * 0.94, -0.05, hw)).fill(DARK);

  for (const s of [-1, 1]) {
    g.poly(wing(s)).fill(STONE[s < 0 ? 1 : 0]).stroke({ width: 0.03 * PX, color: INK, join: 'round' });
    // Its joints.
    for (const a of [0.08, 0.26]) g.moveTo(...at(a, s * (W + 0.02 + a * 0.3))).lineTo(...at(a, s * (W + 0.18 + a * 0.32)));
    g.stroke({ width: 0.016 * PX, color: INK, alpha: 0.5 });
  }
  // The headwall's top: dressed stones, the keystone over the middle lit.
  const n = 7;
  for (let k = 0; k < n; k++) {
    const [b0, b1] = [-W + (2 * W * k) / n, -W + (2 * W * (k + 1)) / n];
    const mid = k === (n - 1) / 2;
    g.poly(pts(-0.36, b0, mid ? 0.05 : 0, b0, mid ? 0.05 : 0, b1, -0.36, b1)).fill(STONE[mid ? 2 : rnd() < 0.5 ? 1 : 2]).stroke({ width: 0.016 * PX, color: INK, alpha: 0.6 });
  }
  g.poly(pts(...wall)).stroke({ width: 0.04 * PX, color: INK, join: 'round' });

  if (look === 1) {
    // The grate: a rail across the mouth, its bars' tops, a hinge at one side.
    g.poly(pts(0.13, -hw, 0.2, -hw, 0.2, hw, 0.13, hw)).fill(IRON[0]).stroke({ width: 0.02 * PX, color: INK });
    for (let k = 0; k < 7; k++) {
      const p = at(0.165, -hw + (2 * hw * (k + 0.5)) / 7);
      g.circle(...p, 0.05 * PX).fill(IRON[1]).stroke({ width: 0.016 * PX, color: INK });
      g.circle(p[0] + L[0] * 0.015 * PX, p[1] + L[1] * 0.015 * PX, 0.018 * PX).fill(IRON[2]);
    }
    g.circle(...at(0.165, hw + 0.02), 0.07 * PX).fill(IRON[1]).stroke({ width: 0.02 * PX, color: INK });
  } else if (look === 2) {
    // The pipe: its round back out of the wall, bolted collars, the lip and the dark in its end.
    const P = 0.62;
    shadow(pts(0, -hw, P, -hw, P, hw, 0, hw), 0.12);
    g.poly(pts(0, -hw, P, -hw, P, hw, 0, hw)).fill(IRON[1]).stroke({ width: 0.035 * PX, color: INK, join: 'round' });
    // (Rounded: lit along the side toward the light, dark along the other.)
    const [ox, oy] = at(0, 0);
    const [bx, by] = at(0, 1);
    const lit = Math.sign((bx - ox) * L[0] + (by - oy) * L[1]) || 1;
    g.poly(pts(0.02, lit * hw * 0.35, P, lit * hw * 0.35, P, lit * hw * 0.75, 0.02, lit * hw * 0.75)).fill({ color: IRON[2], alpha: 0.9 });
    g.poly(pts(0.02, -lit * hw * 0.55, P, -lit * hw * 0.55, P, -lit * hw * 0.95, 0.02, -lit * hw * 0.95)).fill({ color: IRON[0], alpha: 0.9 });
    for (const a of [0.1, P - 0.06]) g.poly(pts(a - 0.05, -hw - 0.05, a + 0.05, -hw - 0.05, a + 0.05, hw + 0.05, a - 0.05, hw + 0.05)).fill(IRON[1]).stroke({ width: 0.025 * PX, color: INK, join: 'round' });
    g.poly(pts(P, -hw * 0.82, P + 0.09, -hw * 0.6, P + 0.09, hw * 0.6, P, hw * 0.82)).fill(DARK);
  }
}
