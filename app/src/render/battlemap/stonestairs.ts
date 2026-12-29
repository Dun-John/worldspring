import type { Graphics } from 'pixi.js';
import { type Shape, STONE_STAIR, stairPart } from '../../gen/battlePrep';
import { PX } from '../atlas';
import { deckGrid, rngAt } from '../bridges';
import { INK, LINE, OUT } from '../pen';
import { lit } from '../walls/base';
import { mix, mul, stoneRamp, type Ramp } from './plaza';

type P = [number, number];
type Part = ReturnType<typeof stairPart>;

/** A broad stair (15 ft and up): newel blocks at its landings too. */
const BROAD = 2.9 * PX;
/** Bare rock (as `ground.frag`'s cliffs). */
const ROCK = 0x73695c;

/** The line `pts` moved `d` px to its left, its turns mitred (as `stonestair::offset`). */
function offset(pts: P[], d: number): P[] {
  const way = (k: number): P => {
    const [a, b] = [pts[k], pts[k + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  return pts.map((p, k) => {
    const [a, b] = [way(Math.max(k, 1) - 1), way(Math.min(k, pts.length - 2))];
    const n = [-(a[1] + b[1]), a[0] + b[0]];
    const f = d / Math.max(0.5, 0.5 * (n[0] * n[0] + n[1] * n[1]));
    return [p[0] + n[0] * f, p[1] + n[1] * f];
  });
}

const band = (a: P[], b: P[]) => [...a.flat(), ...[...b].reverse().flat()];
const path = (g: Graphics, pts: P[]) => pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));

/** The ground beside a part: its shadow on the side away from the light, and where the stair stands over the ground the
 * face of its side, in courses, broader the higher it stands. */
function sides(g: Graphics, p: Part, st: Ramp) {
  const out = p.half + p.wall;
  const [a, b] = [p.line[0], p.line[p.line.length - 1]];
  const [nx, ny] = [-(b[1] - a[1]), b[0] - a[0]];
  for (const side of [0, 1]) {
    const s = side ? -1 : 1;
    const l = lit(nx * s, ny * s);
    const [d0, d1] = [Math.max(0, p.drop[0][side]), Math.max(0, p.drop[1][side])];
    // (Its foot out from the wall: 1 ft for each 6 it stands.)
    const foot = (d: number) => Math.min(0.5, d / 6) * PX;
    const taper = (extra0: number, extra1: number): P[] => {
      const [near, far] = [offset(p.line, s * (out + extra0)), offset(p.line, s * (out + extra1))];
      return p.line.map((_, k) => (k * 2 < p.line.length - 1 ? near[k] : far[k]));
    };
    const edge = taper(0, 0);
    if (l < 0.25) {
      const cast = (d: number) => foot(d) + (0.14 + Math.min(0.6, 0.3 * d)) * PX * Math.min(1, 0.6 - l * 0.6);
      for (const [f, alpha] of [[1, 0.13], [0.6, 0.15]]) g.poly(band(edge, taper(cast(d0) * f, cast(d1) * f))).fill({ color: 0x000000, alpha });
    }
    if (Math.max(d0, d1) < 0.2) continue;
    const base = taper(foot(d0), foot(d1));
    g.poly(band(edge, base)).fill(l > 0.25 ? st.mid : l > -0.25 ? mix(st.mid, st.dark, 0.5) : st.dark);
    // One course's joint along it, then its foot.
    path(g, taper(foot(d0) * 0.5, foot(d1) * 0.5));
    g.stroke({ width: LINE * 0.8, color: st.joint, alpha: 0.8 });
    path(g, base);
    g.stroke({ width: LINE, color: INK, alpha: 0.9, join: 'round' });
  }
}

/** A flight: treads the whole width, each with a lit nose under an ink line at its front and the shade of the next one
 * at its back; broad ones laid in blocks. */
function flight(g: Graphics, p: Part, st: Ramp, rnd: () => number) {
  const [a, b] = [p.line[0], p.line[p.line.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const at = (t: number, o: number): P => [a[0] + ux * t - uy * o, a[1] + uy * t + ux * o];
  const quad = (t0: number, t1: number, o0 = -p.half, o1 = p.half) => [...at(t0, o0), ...at(t1, o0), ...at(t1, o1), ...at(t0, o1)];
  const d = len / p.treads;
  // (How the front of a step meets the light: a flight climbing away from it has its fronts lit, one climbing toward
  // it throws each step's shade on the one below.)
  const front = lit(-ux, -uy);
  for (let i = 0; i < p.treads; i++) g.poly(quad(i * d, (i + 1) * d)).fill(mix(mix(st.mid, st.light, 0.45 + (0.35 * i) / p.treads), rnd() < 0.5 ? st.mid : st.sun, rnd() * 0.14));
  for (let i = 0; i < p.treads; i++) g.poly(quad((i + 0.72) * d, (i + 1) * d));
  g.fill({ color: st.dark, alpha: 0.62 - 0.27 * front });
  for (let i = 0; i < p.treads; i++) g.poly(quad(i * d, (i + 0.2) * d));
  g.fill({ color: st.sun, alpha: 0.75 + 0.2 * front });
  const blocks = Math.round((2 * p.half) / (1.5 * PX));
  if (blocks > 1) {
    const w = (2 * p.half) / blocks;
    for (let i = 0; i < p.treads; i++) {
      for (let k = 1; k < blocks + (i & 1); k++) {
        const o = -p.half + (k - (i & 1) * 0.5) * w + (rnd() - 0.5) * 0.16 * w;
        g.moveTo(...at((i + 0.02) * d, o)).lineTo(...at((i + 0.72) * d, o));
      }
    }
    g.stroke({ width: LINE * 0.7, color: st.joint, alpha: 0.75 });
  }
  for (let i = 0; i <= p.treads; i++) g.moveTo(...at(i * d, -p.half)).lineTo(...at(i * d, p.half));
  g.stroke({ width: LINE, color: INK, alpha: 0.88 });
}

/** Steps cut in the rock (`stonestair::hewn`): bare treads as even as a flight's, their ends ragged where the rock was left,
 * turning with the climb. */
function hewn(g: Graphics, p: Part, st: Ramp, rnd: () => number) {
  const [left, right] = [offset(p.line, p.half), offset(p.line, -p.half)];
  const cum = [0];
  for (let i = 1; i < p.line.length; i++) cum.push(cum[i - 1] + Math.hypot(p.line[i][0] - p.line[i - 1][0], p.line[i][1] - p.line[i - 1][1]));
  const n = p.treads;
  // A point `t` treads up and `o` across (0 the left side, 1 the right).
  const at = (t: number, o: number): P => {
    const s = (Math.min(n, Math.max(0, t)) / n) * cum[cum.length - 1];
    let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    const on = (e: P[], k: 0 | 1) => e[i - 1][k] + (e[i][k] - e[i - 1][k]) * f;
    return [on(left, 0) + (on(right, 0) - on(left, 0)) * o, on(left, 1) + (on(right, 1) - on(left, 1)) * o];
  };
  // How far in from the climb's sides each tread was cut.
  const most = Math.min(0.09, (0.22 * PX) / p.half);
  const ends = Array.from({ length: n }, () => [most * rnd(), 1 - most * rnd()]);
  const tread = (i: number, t0: number, t1: number, [a, b] = ends[i]) => g.poly([...at(i + t0, a), ...at(i + t1, a), ...at(i + t1, b), ...at(i + t0, b)]);
  const [a, b] = [p.line[0], p.line[p.line.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const front = lit((a[0] - b[0]) / len, (a[1] - b[1]) / len);
  for (let i = 0; i < n; i++) tread(i, 0, 1, [0, 1]);
  g.fill(mix(st.dark, st.mid, 0.25));
  for (let i = 0; i < n; i++) {
    tread(i, 0, 1);
    g.fill(mix(st.mid, rnd() < 0.5 ? st.dark : st.light, rnd() * 0.32));
  }
  for (let i = 0; i < n; i++) tread(i, 0.7, 1);
  g.fill({ color: st.dark, alpha: 0.65 - 0.25 * front });
  for (let i = 0; i < n; i++) tread(i, 0, 0.2);
  g.fill({ color: st.light, alpha: 0.7 + 0.2 * front });
  // (Worn pale where feet go.)
  for (let i = 0; i < n; i++) tread(i, 0.05, 0.62, [0.3 + 0.08 * rnd(), 0.62 + 0.08 * rnd()]);
  g.fill({ color: st.sun, alpha: 0.2 });
  for (let i = 0; i < n; i++) {
    if (rnd() > 0.55) continue;
    const o = 0.12 + 0.76 * rnd();
    g.moveTo(...at(i + 0.04, o)).lineTo(...at(i + 0.4, o + 0.03 * (rnd() - 0.5))).lineTo(...at(i + 0.95, o + 0.08 * (rnd() - 0.5)));
  }
  g.stroke({ width: LINE * 0.7, color: st.joint, alpha: 0.8 });
  for (let i = 0; i <= n; i++) {
    const [o0, o1] = ends[Math.min(i, n - 1)];
    g.moveTo(...at(i, o0)).lineTo(...at(i, o1));
  }
  g.stroke({ width: LINE, color: INK, alpha: 0.8 });
  for (const side of [0, 1]) {
    for (let i = 0; i < n; i++) (i ? g.lineTo(...at(i, ends[i][side])) : g.moveTo(...at(0, ends[0][side]))).lineTo(...at(i + 1, ends[i][side]));
    g.stroke({ width: LINE, color: INK, alpha: 0.8, join: 'round' });
  }
}

/** A landing: broad flags in courses across it. */
function landing(g: Graphics, p: Part, st: Ramp, rnd: () => number) {
  g.poly(band(offset(p.line, p.half), offset(p.line, -p.half))).fill(mix(st.light, st.sun, 0.25));
  const rows = Math.max(1, Math.round((2 * p.half) / PX));
  for (let k = 1; k < rows; k++) path(g, offset(p.line, -p.half + (2 * p.half * k) / rows));
  // The joints across the courses, about a square apart, staggered.
  for (let i = 0; i + 1 < p.line.length; i++) {
    const [a, b] = [p.line[i], p.line[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const n = Math.max(1, Math.round(len / (1.1 * PX)));
    for (let r = 0; r < rows; r++) {
      const [o0, o1] = [-p.half + (2 * p.half * r) / rows, -p.half + (2 * p.half * (r + 1)) / rows];
      for (let k = 0; k <= n; k++) {
        const t = ((k + (r & 1 ? 0.5 : 0) + (rnd() - 0.5) * 0.15) * len) / n;
        if (t < 0.1 * PX || t > len - 0.1 * PX || (p.line.length > 2 && (i ? t < p.half * 0.6 : t > len - p.half * 0.6))) continue;
        g.moveTo(a[0] + ux * t - uy * o0, a[1] + uy * t + ux * o0).lineTo(a[0] + ux * t - uy * o1, a[1] + uy * t + ux * o1);
      }
    }
  }
  g.stroke({ width: LINE * 0.7, color: st.joint, alpha: 0.7 });
}

/** The low walls either side: a coping of flat stones, lit along the edge toward the light, inked; the wall on the light's
 * side shades the treads by it. */
function walls(g: Graphics, p: Part, st: Ramp, rnd: () => number) {
  const [a, b] = [p.line[0], p.line[p.line.length - 1]];
  const [nx, ny] = [-(b[1] - a[1]), b[0] - a[0]];
  for (const s of [1, -1]) {
    const l = lit(nx * s, ny * s);
    const [inner, outer] = [offset(p.line, s * p.half), offset(p.line, s * (p.half + p.wall))];
    if (l > 0.2) g.poly(band(inner, offset(p.line, s * (p.half - 0.9 * p.wall * l)))).fill({ color: 0x000000, alpha: 0.2 });
    g.poly(band(inner, outer)).fill(mix(st.light, st.sun, 0.55 + 0.3 * l));
    // Joints between its stones.
    for (let i = 0; i + 1 < p.line.length; i++) {
      const len = Math.hypot(outer[i + 1][0] - outer[i][0], outer[i + 1][1] - outer[i][1]);
      const n = Math.max(1, Math.round(len / (0.75 * PX)));
      for (let k = i || p.first ? 1 : 0; k < n; k++) {
        const t = Math.min(0.97, Math.max(0.03, (k + (k ? (rnd() - 0.5) * 0.2 : 0)) / n));
        g.moveTo(inner[i][0] + (inner[i + 1][0] - inner[i][0]) * t, inner[i][1] + (inner[i + 1][1] - inner[i][1]) * t);
        g.lineTo(outer[i][0] + (outer[i + 1][0] - outer[i][0]) * t, outer[i][1] + (outer[i + 1][1] - outer[i][1]) * t);
      }
    }
    g.stroke({ width: LINE * 0.8, color: st.joint, alpha: 0.9 });
    path(g, offset(p.line, s * (p.half + p.wall * (l > 0 ? 0.8 : 0.2))));
    g.stroke({ width: 0.16 * p.wall, color: st.sun, alpha: 0.8 });
    path(g, inner);
    g.stroke({ width: LINE, color: INK, alpha: 0.9, join: 'round' });
    path(g, outer);
    g.stroke({ width: p.wall > 0.18 * PX ? OUT : LINE * 1.3, color: INK, join: 'round' });
  }
}

/** What a ruined castle's flight has lost, over it: a tread in five or so broken away part of its width, a stretch of a side wall fallen. */
function broken(g: Graphics, p: Part, st: Ramp, rnd: () => number) {
  const [a, b] = [p.line[0], p.line[p.line.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const at = (t: number, o: number): P => [a[0] + ux * t - uy * o, a[1] + uy * t + ux * o];
  const d = len / p.treads;
  // Rubble from `t0` to `t1` up and `o0` to `o1` across: a hollow with a ragged edge, stones lying in it.
  const rubble = (t0: number, t1: number, o0: number, o1: number, stones: number) => {
    const j = (v: number) => (rnd() - 0.5) * v;
    const [w, h] = [o1 - o0, t1 - t0];
    const edge = [[0, 0], [0, 0.35], [0, 0.7], [0, 1], [0.5, 1], [1, 1], [1, 0.6], [1, 0.3], [1, 0], [0.5, 0]];
    const pts = edge.flatMap(([x, y]) => at(t0 + y * h + j(0.12) * h, o0 + x * w + j(0.2) * Math.min(w, 0.5 * PX)));
    g.poly(pts).fill(mix(st.dark, 0x000000, 0.2)).stroke({ width: LINE, color: INK, alpha: 0.85, join: 'round' });
    for (let i = 0; i < stones; i++) {
      const c = at(t0 + (0.15 + 0.7 * rnd()) * h, o0 + (0.15 + 0.7 * rnd()) * w);
      const r = (0.045 + 0.05 * rnd()) * PX;
      const turn = rnd() * 6;
      const stone = [0, 1, 2, 3, 4].flatMap((k) => [c[0] + r * Math.cos(turn + k * 1.257) * (0.8 + 0.3 * rnd()), c[1] + r * Math.sin(turn + k * 1.257)]);
      g.poly(stone).fill(rnd() < 0.5 ? st.mid : st.light).stroke({ width: LINE * 0.8, color: INK, alpha: 0.8, join: 'round' });
    }
  };
  for (let i = 1; i + 1 < p.treads; i++) {
    if (rnd() > 0.22) continue;
    const w = (0.25 + 0.35 * rnd()) * 2 * p.half;
    const o = rnd() < 0.5 ? -p.half : p.half - w;
    rubble((i + 0.05) * d, (i + 0.95) * d, o, o + w, 2 + Math.round((2 * w) / PX));
  }
  if (len < 1.5 * PX) return;
  const [t, s, long] = [(0.2 + 0.4 * rnd()) * len, rnd() < 0.5 ? 1 : -1, (0.6 + 0.5 * rnd()) * PX];
  const o = [s * (p.half - 0.03 * PX), s * (p.half + p.wall + 0.05 * PX)].sort((x, y) => x - y);
  rubble(t, Math.min(0.92 * len, t + long), o[0], o[1], 7);
}

/** The square blocks the walls end in, and those at a broad stair's landings. */
function blocks(g: Graphics, p: Part, st: Ramp) {
  const n = p.line.length;
  const mid = p.half + 0.5 * p.wall;
  const r = Math.max(0.8 * p.wall, 0.13 * PX);
  const put = (at: P, to: P, t: number) => {
    const l = Math.hypot(to[0] - at[0], to[1] - at[1]) || 1;
    const [ux, uy] = [(to[0] - at[0]) / l, (to[1] - at[1]) / l];
    for (const s of [1, -1]) {
      const c: P = [at[0] + ux * t - uy * mid * s, at[1] + uy * t + ux * mid * s];
      const box = (k: number, o = 0) => [[-k, -k], [k, -k], [k, k], [-k, k]].flatMap(([x, y]) => [c[0] + ux * x - uy * y + o, c[1] + uy * x + ux * y + o]);
      g.poly(box(r, 0.1 * PX)).fill({ color: 0x000000, alpha: 0.22 });
      g.poly(box(r)).fill(st.light).stroke({ width: OUT, color: INK, join: 'round' });
      g.poly(box(0.58 * r)).fill(st.sun).stroke({ width: LINE * 0.8, color: st.joint });
    }
  };
  if (p.first) put(p.line[0], p.line[1], r);
  if (p.last) put(p.line[n - 1], p.line[n - 2], r);
  if (!p.first && !p.last && p.treads === 0 && n === 2 && 2 * p.half >= BROAD) {
    put(p.line[0], p.line[1], 0.5 * Math.hypot(p.line[1][0] - p.line[0][0], p.line[1][1] - p.line[0][1]));
  }
}

/**
 * Castles' built stone stairs (`ShapeKind::StoneStair`, a flight or a landing each): cut treads between low coped walls
 * (those with none cut in the rock),
 * those of `shapes` this chunk draws, whole; the 5-ft grid over the landings in `grid`.
 */
export function drawStoneStairs(g: Graphics, grid: Graphics, shapes: Shape[], tone: ArrayLike<number>) {
  const all = shapes.filter((s) => s.kind === STONE_STAIR).map(stairPart).filter((p) => p.drawn);
  if (!all.length) return;
  const st = stoneRamp(tone);
  const rock = Object.fromEntries(Object.entries(st).map(([k, c]) => [k, mix(c, ROCK, 0.12)])) as Ramp;
  for (const p of all) if (!p.wall) hewn(g, p, rock, rngAt(p.line[0][0], p.line[0][1]));
  const parts = all.filter((p) => p.wall);
  const ramp = { ...st, dark: mul(st.dark, 0.95) };
  for (const p of parts) sides(g, p, ramp);
  for (const p of parts) {
    const rnd = rngAt(p.line[0][0] * 0.7 + p.line[1][0], p.line[0][1] * 0.7 + p.line[1][1]);
    if (p.treads) flight(g, p, ramp, rnd);
    else landing(g, p, ramp, rnd);
    walls(g, p, ramp, rnd);
    if (p.worn && p.treads) broken(g, p, ramp, rnd);
    // (The treads are the finer lines: no grid across them, as on a street's steps.)
    for (let i = 0; !p.treads && i + 1 < p.line.length; i++) deckGrid(grid, { kind: 3, size: 2 * p.half, pts: [...p.line[i], ...p.line[i + 1]] });
    // (The first step up from the ground.)
    for (const [end, on] of [[0, p.first], [p.line.length - 1, p.last]] as const) {
      if (!on) continue;
      const [l, r] = [offset(p.line, p.half)[end], offset(p.line, -p.half)[end]];
      g.moveTo(...l).lineTo(...r).stroke({ width: LINE, color: INK, alpha: 0.88 });
    }
  }
  for (const p of parts) blocks(g, p, ramp);
}
