// A Victorian house's pieces (`hub::villa`'s rooms): drawn from straight above at their real size (a square
// is 5 ft), so none needs a `LIFE` factor: an armchair, an upright piano with its stool, a billiard table, a
// washstand, a long-case clock and a kitchen dresser.
import type { Graphics } from 'pixi.js';
import type { InteriorItem } from '../../gen/protocol';
import { BRASS, DARK_WOOD, INK, LINE, LINEN, type Light, OUT, WOOD, board, castShadow, frame, quad, shade } from './common';
import { PLUSH } from './home';

/** The corners of a grid rect as points, for a shadow. */
const corners = (r: number[]) => [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]];

/** A padded block from above: the cloth's shade with its lit face shifted toward the light. */
function pad(g: Graphics, r: number[], c: readonly number[], light: Light, round = 0.06) {
  g.roundRect(r[0], r[1], r[2] - r[0], r[3] - r[1], round).fill(c[0]).stroke({ width: LINE, color: INK });
  const e = Math.min(0.03, (r[2] - r[0]) / 6, (r[3] - r[1]) / 6);
  g.roundRect(r[0] + e + light[0] * e * 0.5, r[1] + e + light[1] * e * 0.5, r[2] - r[0] - 2 * e, r[3] - r[1] - 2 * e, Math.max(0.01, round - e)).fill(c[1]);
}

/** Armchair (2.5 ft square, half a square): a wing-backed easy chair, its back and rolled arms round a
 * deep seat cushion; turned to its wall where it stands against one, else to the room's middle. */
export function armchair(g: Graphics, f: InteriorItem, light: Light, v: number, _rnd: () => number, back: [number, number]) {
  const { rect } = frame(f, back);
  const len = Math.max(f.w, f.h);
  const c = PLUSH[v % PLUSH.length];
  const [u0, u1] = [len / 2 - 0.26, len / 2 + 0.26];
  const [s0, s1] = [0.22, 0.74];
  castShadow(g, corners(rect(u0, s0, u1, s1)), light, 0.18);
  // The back along the wall, the arms down its sides, the seat between.
  pad(g, rect(u0, s0, u1, s0 + 0.14), c, light, 0.05);
  pad(g, rect(u0, s0 + 0.06, u0 + 0.11, s1), c, light, 0.05);
  pad(g, rect(u1 - 0.11, s0 + 0.06, u1, s1), c, light, 0.05);
  pad(g, rect(u0 + 0.11, s0 + 0.14, u1 - 0.11, s1 - 0.02), c.map((x) => shade(x, 1.06)), light, 0.04);
  // Button tufting on the back, the cushion's piping.
  for (const k of [0.3, 0.5, 0.7]) {
    const r = rect(u0 + (u1 - u0) * k - 0.012, s0 + 0.06, u0 + (u1 - u0) * k + 0.012, s0 + 0.085);
    g.circle((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, 0.012).fill(c[0]);
  }
  const seat = rect(u0 + 0.14, s0 + 0.17, u1 - 0.14, s1 - 0.05);
  g.roundRect(seat[0], seat[1], seat[2] - seat[0], seat[3] - seat[1], 0.03).stroke({ width: 0.014, color: c[0], alpha: 0.8 });
}

/** Upright piano against its wall (5 ft along it, 2 ft deep): the case's lid in black, rosewood, walnut
 * or mahogany with brass candle sconces at its ends, the keyboard's lid open on ivory keys and black
 * sharps along the front, the round piano stool before it. */
export function piano(g: Graphics, f: InteriorItem, light: Light, v: number, rnd: () => number, back: [number, number]) {
  const { along, len, at, rect } = frame(f, back);
  const tone = [
    [0x161416, 0x262226, 0x3a343a],
    [0x3a1a14, 0x5a2a1e, 0x7a3e2e],
    [0x4e3220, 0x74503a, 0x906a4a],
    [0x4a1e16, 0x6e2e20, 0x8e4632],
  ][v % 4];
  const W = Math.min(1.0, len - 0.16);
  const [u0, u1] = [len / 2 - W / 2, len / 2 + W / 2];
  const body = rect(u0, 0.08, u1, 0.42);
  castShadow(g, corners(body), light, 0.5);
  const top = board(g, body, tone, light, rnd, along, 0.04, 1);
  // The top's moulding and a runner of cloth with a vase on it.
  g.rect(top[0] + 0.03, top[1] + 0.03, top[2] - top[0] - 0.06, top[3] - top[1] - 0.06).stroke({ width: 0.012, color: tone[2], alpha: 0.7 });
  const run = rect(u0 + W * 0.25, 0.13, u1 - W * 0.25, 0.32);
  g.poly(quad(run, rnd, 0.004)).fill(0x7a2a2a).stroke({ width: 0.012, color: INK });
  g.circle(...at(len / 2, 0.22), 0.045).fill(0x4f72a8).stroke({ width: 0.014, color: INK });
  g.circle(...at(len / 2, 0.22), 0.02).fill(0x2e4a7a);
  for (const u of [u0 + 0.06, u1 - 0.06]) g.circle(...at(u, 0.38), 0.022).fill(BRASS).stroke({ width: 0.01, color: INK });
  // The keyboard: the fallboard open, the naturals, the sharps in their twos and threes.
  const kb = rect(u0 + 0.05, 0.42, u1 - 0.05, 0.54);
  g.poly(quad(kb, rnd, 0.002)).fill(LINEN[2]).stroke({ width: 0.014, color: INK });
  const n = 26;
  for (let i = 1; i < n; i++) {
    const u = u0 + 0.05 + ((W - 0.1) * i) / n;
    g.moveTo(...at(u, 0.42)).lineTo(...at(u, 0.54));
  }
  g.stroke({ width: 0.006, color: 0x8a8070 });
  for (let i = 1; i < n; i++) {
    if ([0, 3].includes(i % 7)) continue;
    const u = u0 + 0.05 + ((W - 0.1) * i) / n;
    const r = rect(u - 0.009, 0.42, u + 0.009, 0.49);
    g.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]).fill(0x161416);
  }
  g.poly(quad(rect(u0 + 0.03, 0.405, u1 - 0.03, 0.425), rnd, 0.002)).fill(tone[0]);
  // The stool: a round buttoned seat on its column.
  const [sx, sy] = at(len / 2, 0.75);
  castShadow(g, [sx - 0.15, sy - 0.15, sx + 0.15, sy - 0.15, sx + 0.15, sy + 0.15, sx - 0.15, sy + 0.15], light, 0.18);
  g.circle(sx, sy, 0.15).fill(tone[1]).stroke({ width: OUT, color: INK });
  g.circle(sx, sy, 0.12).fill(0x7a2a2a).stroke({ width: 0.012, color: INK });
  g.circle(sx + light[0] * 0.02, sy + light[1] * 0.02, 0.09).fill(0x9a3a34);
  g.circle(sx, sy, 0.014).fill(0x5a1a1a);
}

/** Billiard table (a 9 ft by 4.5 ft bed in its rails, about 2 squares by 1): mahogany rails with diamond
 * sights, green baize, six pockets with their leather nets, the balls in play and a cue laid across. */
export function billiardTable(g: Graphics, f: InteriorItem, light: Light, v: number, rnd: () => number) {
  const { along, len, at, rect } = frame(f);
  const wid = along ? f.h : f.w;
  const [L, W] = [Math.min(2.1, len - 0.3), Math.min(1.15, wid - 0.3)];
  const [u0, s0] = [(len - L) / 2, (wid - W) / 2];
  const outer = rect(u0, s0, u0 + L, s0 + W);
  castShadow(g, corners(outer), light, 0.3);
  const rail = [[0x3a1a12, 0x5e2c1e, 0x7a4030], DARK_WOOD, [0x4a2a1a, 0x6e4430, 0x8a5c44], [0x2a1a14, 0x46302a, 0x5e443a]][v % 4];
  board(g, outer, rail, light, rnd, along, 0.04, 1);
  const r = 0.14;
  const bed = rect(u0 + r, s0 + r, u0 + L - r, s0 + W - r);
  const baize = v % 4 === 3 ? [0x1e4a5a, 0x2a6474] : [0x1e5a2e, 0x2a7a3e];
  g.rect(bed[0] - 0.035, bed[1] - 0.035, bed[2] - bed[0] + 0.07, bed[3] - bed[1] + 0.07).fill(shade(baize[0], 0.85));
  g.poly(quad(bed, rnd, 0.002)).fill(baize[1]).stroke({ width: 0.014, color: INK });
  // The sights along the rails.
  for (let i = 1; i < 8; i++) {
    if (i === 4) continue;
    g.circle(...at(u0 + (L * i) / 8, s0 + r / 2), 0.012).fill(LINEN[2]);
    g.circle(...at(u0 + (L * i) / 8, s0 + W - r / 2), 0.012).fill(LINEN[2]);
  }
  for (const k of [1, 2, 3]) {
    g.circle(...at(u0 + r / 2, s0 + (W * k) / 4), 0.012).fill(LINEN[2]);
    g.circle(...at(u0 + L - r / 2, s0 + (W * k) / 4), 0.012).fill(LINEN[2]);
  }
  // Pockets: the four corners and the middle of each long side.
  for (const [u, s] of [
    [u0 + r, s0 + r],
    [u0 + L - r, s0 + r],
    [u0 + r, s0 + W - r],
    [u0 + L - r, s0 + W - r],
    [u0 + L / 2, s0 + r - 0.02],
    [u0 + L / 2, s0 + W - r + 0.02],
  ])
    g.circle(...at(u, s), 0.055).fill(0x0e0c0a).stroke({ width: 0.012, color: 0x3a2a1a });
  // The baulk line and the D at one end, the spots.
  const bu = u0 + r + (L - 2 * r) * 0.2;
  g.moveTo(...at(bu, s0 + r)).lineTo(...at(bu, s0 + W - r)).stroke({ width: 0.008, color: 0xe8f0e0, alpha: 0.6 });
  const [dx, dy] = at(bu, s0 + W / 2);
  const dr = (W - 2 * r) * 0.18;
  const a0 = along ? Math.PI / 2 : Math.PI;
  g.arc(dx, dy, dr, a0, a0 + Math.PI).stroke({ width: 0.008, color: 0xe8f0e0, alpha: 0.6 });
  // Balls in play (2 inches across: drawn a touch large to read), the cue.
  const balls = [0xf4eee0, 0xf0d040, 0xc82a20, 0x2a2a2a, 0x2a5ab0, 0x6a3a8a];
  for (let i = 0; i < balls.length; i++) {
    const [bx, by] = at(u0 + r + 0.1 + (L - 2 * r - 0.2) * rnd(), s0 + r + 0.08 + (W - 2 * r - 0.16) * rnd());
    g.circle(bx, by, 0.028).fill(balls[i]).stroke({ width: 0.008, color: INK });
    g.circle(bx + light[0] * 0.01, by + light[1] * 0.01, 0.008).fill({ color: 0xffffff, alpha: 0.6 });
  }
  const [ca, cb] = [at(u0 + L * 0.18, s0 + W * 0.78), at(u0 + L * 0.86, s0 + W * 0.3)];
  g.moveTo(...ca).lineTo(...cb).stroke({ width: 0.026, color: 0x2a1a10, cap: 'round' });
  g.moveTo(...ca).lineTo(...cb).stroke({ width: 0.014, color: 0xc8a46a, cap: 'round' });
  g.circle(...cb, 0.01).fill(0x4f72a8);
}

/** Washstand against its wall (3 ft along it, 1.5 ft deep): a marble top on its wooden stand, a splash-
 * back along the wall, the china basin with its jug in it, a towel over the rail at one end. */
export function washstand(g: Graphics, f: InteriorItem, light: Light, v: number, rnd: () => number, back: [number, number]) {
  const { along, len, at, rect } = frame(f, back);
  const W = Math.min(0.62, len - 0.2);
  const [u0, u1] = [len / 2 - W / 2, len / 2 + W / 2];
  const top = rect(u0, 0.1, u1, 0.42);
  castShadow(g, corners(top), light, 0.4);
  board(g, top, WOOD, light, rnd, along, 0.03, 0);
  const marble = rect(u0 + 0.03, 0.14, u1 - 0.03, 0.4);
  g.poly(quad(marble, rnd, 0.003)).fill(0xe4e0d8).stroke({ width: 0.014, color: INK });
  for (let i = 0; i < 3; i++) {
    const [a, b] = [at(u0 + 0.05 + rnd() * W * 0.6, 0.16 + rnd() * 0.2), at(u0 + 0.1 + rnd() * W * 0.7, 0.16 + rnd() * 0.2)];
    g.moveTo(...a).lineTo(...b);
  }
  g.stroke({ width: 0.006, color: 0xa8a49c, alpha: 0.8 });
  g.poly(quad(rect(u0, 0.06, u1, 0.12), rnd, 0.002)).fill(WOOD[0]).stroke({ width: LINE, color: INK });
  // The basin and the jug standing in it.
  const china = [0xf2eee6, 0xdce8f0, 0xf0e4e0, 0xe8f0e4][v % 4];
  const [bx, by] = at(len / 2, 0.27);
  g.circle(bx, by, 0.11).fill(china).stroke({ width: LINE, color: INK });
  g.circle(bx, by, 0.085).fill(shade(china, 0.9));
  g.circle(bx + 0.02, by - 0.01, 0.05).fill(china).stroke({ width: 0.012, color: INK });
  g.circle(bx + 0.02, by - 0.01, 0.032).fill(0x9ab8c8);
  g.circle(bx + 0.02 + light[0] * 0.015, by - 0.01 + light[1] * 0.015, 0.01).fill({ color: 0xffffff, alpha: 0.6 });
  g.circle(bx - 0.13, by, 0.015).fill(china);
  // A towel over its rail at the end.
  const towel = rect(u1 - 0.02, 0.16, u1 + 0.05, 0.38);
  g.poly(quad(towel, rnd, 0.003)).fill(LINEN[2]).stroke({ width: 0.012, color: INK });
  g.moveTo(...at(u1 + 0.015, 0.2)).lineTo(...at(u1 + 0.015, 0.34)).stroke({ width: 0.008, color: 0xb5523a });
}

/** Long-case clock against its wall (1.5 ft along it, 1 ft deep: the hood's top from above): the hood's
 * moulded cornice with its three brass finials, the swan-neck pediment's scrolls. */
export function longClock(g: Graphics, f: InteriorItem, light: Light, v: number, rnd: () => number, back: [number, number]) {
  const { along, len, at, rect } = frame(f, back);
  const tone = [DARK_WOOD, WOOD, [0x4a1e16, 0x6e2e20, 0x8e4632], [0x3a2a1a, 0x5a4430, 0x74583e]][v % 4];
  const [u0, u1] = [len / 2 - 0.17, len / 2 + 0.17];
  const hood = rect(u0, 0.03, u1, 0.24);
  castShadow(g, corners(hood), light, 1.4);
  board(g, hood, tone, light, rnd, along, 0.03, 1);
  g.poly(quad(rect(u0 + 0.04, 0.06, u1 - 0.04, 0.2), rnd, 0.002)).stroke({ width: 0.01, color: tone[2], alpha: 0.8 });
  for (const u of [u0 + 0.04, len / 2, u1 - 0.04]) {
    const [x, y] = at(u, 0.15);
    g.circle(x, y, 0.024).fill(BRASS).stroke({ width: 0.01, color: INK });
    g.circle(x + light[0] * 0.008, y + light[1] * 0.008, 0.009).fill(0xf0d488);
  }
  for (const k of [-1, 1]) {
    const [a, b] = [at(len / 2 + k * 0.03, 0.12), at(len / 2 + k * 0.12, 0.1)];
    g.moveTo(...a).quadraticCurveTo(...at(len / 2 + k * 0.08, 0.06), ...b).stroke({ width: 0.012, color: tone[0] });
  }
}

/** Kitchen dresser against its wall (6 ft along it, 1.5 ft deep): its plain scrubbed top, the plate rack
 * rising along the wall with the plates' rims standing in it and jugs hung under its shelf, a bowl and a
 * crock on the top. */
export function dresser(g: Graphics, f: InteriorItem, light: Light, v: number, rnd: () => number, back: [number, number]) {
  const { along, len, at, rect } = frame(f, back);
  const W = Math.min(1.25, len - 0.14);
  const [u0, u1] = [len / 2 - W / 2, len / 2 + W / 2];
  const base = rect(u0, 0.06, u1, 0.38);
  castShadow(g, corners(base), light, 0.9);
  const top = board(g, base, [0x9a8060, 0xc8b08a, 0xdcc8a4], light, rnd, along, 0.04, 2);
  void top;
  // The rack against the wall: its top board, the plates' rims standing along it.
  const rack = rect(u0 + 0.02, 0.06, u1 - 0.02, 0.17);
  g.poly(quad(rack, rnd, 0.003)).fill(WOOD[1]).stroke({ width: LINE, color: INK });
  const china = [0x4f72a8, 0xf0e8d4, 0x6a8a3a, 0xb5523a][v % 4];
  const n = Math.max(4, Math.round(W / 0.12));
  for (let i = 0; i < n; i++) {
    const u = u0 + 0.06 + ((W - 0.12) * (i + 0.5)) / n;
    const [a, b] = [at(u - 0.045, 0.12), at(u + 0.045, 0.12)];
    g.moveTo(...a).lineTo(...b).stroke({ width: 0.03, color: INK, cap: 'round' });
    g.moveTo(...a).lineTo(...b).stroke({ width: 0.018, color: i % 2 ? china : LINEN[2], cap: 'round' });
  }
  // On the top: a mixing bowl and a stoneware crock.
  const [bx, by] = at(u0 + W * 0.3, 0.28);
  g.circle(bx, by, 0.075).fill(0xd8c8a0).stroke({ width: LINE, color: INK });
  g.circle(bx, by, 0.055).fill(0xe8dcbc);
  const [cx, cy] = at(u0 + W * 0.72, 0.27);
  g.circle(cx, cy, 0.065).fill(0x8a7a62).stroke({ width: LINE, color: INK });
  g.circle(cx, cy, 0.045).fill(0x6a5a46);
  g.circle(cx + light[0] * 0.02, cy + light[1] * 0.02, 0.014).fill({ color: 0xffffff, alpha: 0.35 });
}
