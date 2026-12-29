// Roadmap 7 P8: a round tower's winding stair up the inside of its wall (`interior/winder.rs`). Its
// squares are `winder` items in climbing order (clockwise on screen) and, over the run below, the
// floor's `stair_well`. Drawn as a curved flight hugging the wall (item 194): a band of the round
// wall's width in from it, wedge treads evenly spaced by angle in the floor's own stone or boards (each a
// little its own tone, darker at the foot and paler up), lit from the upper left (each step's shade on the
// one below where it stands to the light, its nosing lit where it faces it), a light rail along the open
// inner side and a bold cream arrow up the flight; it covers each of the run's squares (a token stands on
// them), the 5-ft grid going on over it. The square where the stair reaches the floor above (the
// level link, the same square on both floors) is a landing, the plain floor; on the floor above it has an
// arrow down. The well over the run below is a dark opening in the floor: a pale lip, the floor's shade
// in it, the run's treads going down into the dark step by step, railed where it opens onto the floor.
import type { Graphics } from 'pixi.js';
import type { Interior, InteriorLevel } from '../../gen/protocol';
import { floorColor, hash2, INK } from './look';
import { LINE, OUT } from '../pen';
import { PX } from '../scale';
import { shade } from '../../gen/color';

/** The floor's middle and half width (grid units): the box round the ground floor's squares, as the
 * generator finds it (`winder::frame`). */
export function winderFrame(it: Interior): { cx: number; cy: number; r: number } | null {
  const lv = it.levels[it.entry_level] ?? it.levels[0];
  if (!lv) return null;
  let [i0, i1, j0, j1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let k = 0; k < lv.cells.length; k++) {
    if (lv.cells[k] < 0) continue;
    const [i, j] = [k % it.nx, Math.floor(k / it.nx)];
    [i0, i1, j0, j1] = [Math.min(i0, i), Math.max(i1, i), Math.min(j0, j), Math.max(j1, j)];
  }
  if (i0 > i1) return null;
  return { cx: (i0 + i1 + 1) / 2, cy: (j0 + j1 + 1) / 2, r: (i1 - i0 + 1 + (j1 - j0 + 1)) / 4 };
}

const NOSE = 0xf4e8cc;
const RAIL = 0xa9834f;
const WELL = 0x120d0a;
/** The grid's alpha over the steps: a little under the floor's own (0.35, but each line stroked by both its
 * squares: 0.58 as seen); down a well a pale one, black being lost there. */
const [GRID, GRID_WELL] = [0.58, 0.24];
/** The pale edge either side of the grid's lines over the steps: it tells them from the risers' own lines. */
const GRID_EDGE = 0.3;
/** The straight stairs' arrow (`InteriorLayer.drawStairs`): its cream and its width. */
const ARROW = 0xf2e6c8;
const ARROW_W = 0.09;

type Sq = [number, number];
const key = (q: Sq) => `${q[0]},${q[1]}`;
const near = (a: Sq, b: Sq) => Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1;

/** A level's winding stair runs: its `winder` squares as laid, in climbing order, one run per
 * stretch of squares each beside the last (a keep's towers each have their own). */
export function winderRuns(lv: InteriorLevel | undefined): Sq[][] {
  const runs: Sq[][] = [];
  for (const f of lv?.furniture ?? []) {
    if (f.kind !== 'winder') continue;
    const q: Sq = [f.x, f.y];
    const last = runs[runs.length - 1];
    if (last && near(last[last.length - 1], q)) last.push(q);
    else runs.push([q]);
  }
  return runs;
}

/** Where level `li`'s winding stairs change level: `up` the top of each run whose square the floor
 * above's stair goes on from, `down` the foot of each run that comes up from the floor below (keys
 * `x,y`). A token there goes up or down; the square is the same on both floors. */
export function winderLinks(it: Interior, li: number): { up: Set<string>; down: Set<string> } {
  const on = (l: number) => new Set((it.levels[l]?.furniture ?? []).filter((f) => f.kind === 'winder').map((f) => `${f.x},${f.y}`));
  const [above, below] = [on(li + 1), on(li - 1)];
  const up = new Set<string>();
  const down = new Set<string>();
  for (const run of winderRuns(it.levels[li])) {
    const [first, top] = [run[0], run[run.length - 1]];
    if (run.length >= 2 && above.has(key(top))) up.add(key(top));
    if (below.has(key(first))) down.add(key(first));
  }
  return { up, down };
}

type Circle = { cx: number; cy: number; r: number };
/** The flight's width in from the wall (grid units: a square is 5 ft) and its ink widths in grid units. */
const WIDE = 0.92;
/** A tread's depth. */
const TREAD = 0.34;
const [OUT_SQ, LINE_SQ] = [OUT / PX, LINE / PX];

/** The circle (middle, wall's inner face) each square of the interior's winding stairs winds round: the
 * floor's frame where the squares lie in its band, else one fitted to that tower's squares (a round
 * tower inside a bigger building). */
function towerCircles(it: Interior): Map<string, Circle> {
  const sq = new Map<string, Sq>();
  for (const lv of it.levels) for (const f of lv.furniture) if (f.kind === 'winder' || f.kind === 'stair_well') sq.set(`${f.x},${f.y}`, [f.x, f.y]);
  const out = new Map<string, Circle>();
  const frame = winderFrame(it);
  const seen = new Set<string>();
  for (const [k0, q0] of sq) {
    if (seen.has(k0)) continue;
    // (One tower's squares: those beside each other, on any level.)
    const group: Sq[] = [];
    const todo = [q0];
    seen.add(k0);
    while (todo.length) {
      const q = todo.pop()!;
      group.push(q);
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const k = `${q[0] + di},${q[1] + dj}`;
          const n = sq.get(k);
          if (n && !seen.has(k)) {
            seen.add(k);
            todo.push(n);
          }
        }
    }
    const pts = group.map((q) => [q[0] + 0.5, q[1] + 0.5]);
    let c: Circle | null = null;
    if (frame && pts.every(([x, y]) => Math.hypot(x - frame.cx, y - frame.cy) >= frame.r - 1 - 1e-6 && Math.hypot(x - frame.cx, y - frame.cy) <= frame.r + 0.75)) c = frame;
    else if (pts.length >= 3) c = fitCircle(pts);
    c ??= frame;
    if (c) for (const q of group) out.set(key(q), c);
  }
  return out;
}

/** The round box a tower's stair squares lie in: a circle through their middles (least squares, Kasa),
 * its middle snapped to the half square (a box's), its radius out to the wall (the band is the squares
 * within a square of it, `winder::ring_of`). */
function fitCircle(pts: number[][]): Circle | null {
  const [mx, my] = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  let [suu, svv, suv, suuu, svvv, suvv, svuu] = [0, 0, 0, 0, 0, 0, 0];
  for (const [x, y] of pts) {
    const [u, v] = [x - mx, y - my];
    [suu, svv, suv] = [suu + u * u, svv + v * v, suv + u * v];
    [suuu, svvv, suvv, svuu] = [suuu + u * u * u, svvv + v * v * v, suvv + u * v * v, svuu + v * u * u];
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-9) return null;
  const [bu, bv] = [0.5 * (suuu + suvv), 0.5 * (svvv + svuu)];
  const [cx, cy] = [Math.round(((bu * svv - bv * suv) / det + mx) * 2) / 2, Math.round(((bv * suu - bu * suv) / det + my) * 2) / 2];
  const far = Math.max(...pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy)));
  return { cx, cy, r: Math.ceil(far * 2 - 1e-6) / 2 };
}

/** A run's flight round circle `c`: its squares' angles (climbing, unwrapped), the whole band `lo..hi`,
 * the treads' `cuts` (from the foot's edge to the top's), short of a landing at either end. */
type Flight = { th: number[]; lo: number; hi: number; cuts: number[] };
function flight(run: Sq[], c: Circle, down: boolean, up: boolean): Flight {
  const th: number[] = [];
  for (const [i, j] of run) {
    const a = Math.atan2(j + 0.5 - c.cy, i + 0.5 - c.cx);
    const p = th[th.length - 1];
    th.push(p === undefined ? a : p + Math.atan2(Math.sin(a - p), Math.cos(a - p)));
  }
  const d = half(c);
  const n = run.length;
  const [lo, hi] = [th[0] - d, th[n - 1] + d];
  if (n < 2) return { th, lo, hi, cuts: [] };
  // (Two squares with a landing at each end: the steps from the middle of one to the other's, not a lone
  // tread between them.)
  const e = n === 2 && down && up ? 0 : d;
  const [t0, t1] = [down ? th[0] + e : lo, up ? th[n - 1] - e : hi];
  if (t1 - t0 < 1e-3) return { th, lo, hi, cuts: [] };
  // (Each about as deep in a wide tower as in a narrow one, down the flight's middle.)
  const m = Math.max(2, Math.round(((t1 - t0) * (c.r - WIDE / 2)) / TREAD));
  return { th, lo, hi, cuts: Array.from({ length: m + 1 }, (_, k) => t0 + ((t1 - t0) * k) / m) };
}

/** Half a square's angle round the flight's middle line. */
const half = (c: Circle) => 0.5 / Math.max(1, c.r - WIDE / 2);
const at = (c: Circle, r: number, a: number): Sq => [c.cx + r * Math.cos(a), c.cy + r * Math.sin(a)];

/** The band between radii r0 < r1 from angle a0 to a1, as a polygon. */
function sector(c: Circle, r0: number, r1: number, a0: number, a1: number): number[] {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 0.05));
  const pts: number[] = [];
  for (let k = 0; k <= n; k++) pts.push(...at(c, r1, a0 + ((a1 - a0) * k) / n));
  for (let k = n; k >= 0; k--) pts.push(...at(c, r0, a0 + ((a1 - a0) * k) / n));
  return pts;
}

/** An arc at radius r from a0 to a1 traced into the path. */
function arc(g: Graphics, c: Circle, r: number, a0: number, a1: number) {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 0.05));
  const p = at(c, r, a0);
  g.moveTo(p[0], p[1]);
  for (let k = 1; k <= n; k++) {
    const q = at(c, r, a0 + ((a1 - a0) * k) / n);
    g.lineTo(q[0], q[1]);
  }
}

/** A curved arrow along radius r from angle a0 to a1 (its open head there), as the straight stairs' in
 * colour and weight, on an ink edge so it stands out on pale steps too. */
function arcArrow(g: Graphics, c: Circle, r: number, a0: number, a1: number) {
  const s = Math.sign(a1 - a0) || 1;
  const tip = at(c, r, a1);
  // (The head square to the arc a little short of its tip, so it doesn't lean off the curve.)
  const m = a1 - (s * 0.12) / r;
  const [tx, ty] = [-Math.sin(m) * s, Math.cos(m) * s];
  const [bx, by] = [tip[0] - tx * 0.25, tip[1] - ty * 0.25];
  for (const [width, color, alpha] of [[ARROW_W + 0.07, INK, 0.7], [ARROW_W, ARROW, 1]]) {
    arc(g, c, r, a0, a1);
    g.moveTo(bx - ty * 0.18, by + tx * 0.18).lineTo(tip[0], tip[1]).lineTo(bx + ty * 0.18, by - tx * 0.18);
    g.stroke({ width, color, alpha, cap: 'round', join: 'round' });
  }
}

/** The 5-ft grid's lines where they cross the band from angle a to b, over what covers the floor's own. */
function gridOver(g: Graphics, c: Circle, a: number, b: number, color: number, alpha: number, width = 0.04) {
  const [r0, r1] = [c.r - WIDE, c.r];
  const turn = Math.PI * 2;
  let any = false;
  for (const vertical of [true, false]) {
    const [m, n] = vertical ? [c.cx, c.cy] : [c.cy, c.cx];
    for (let line = Math.ceil(m - r1); line <= m + r1; line++) {
      const d = line - m;
      if (Math.abs(d) > r1 - 1e-3) continue;
      // (Where the line crosses the band's two circles and its two ends, off the middle.)
      const cuts: number[] = [];
      for (const r of [r0, r1]) if (r > Math.abs(d)) cuts.push(Math.sqrt(r * r - d * d), -Math.sqrt(r * r - d * d));
      for (const e of [a, b]) {
        const [along, across] = vertical ? [Math.sin(e), Math.cos(e)] : [Math.cos(e), Math.sin(e)];
        if (Math.abs(across) > 1e-6 && d / across > 0) cuts.push((d / across) * along);
      }
      cuts.sort((x, y) => x - y);
      for (let k = 0; k + 1 < cuts.length; k++) {
        const [p, q] = [cuts[k], cuts[k + 1]];
        if (q - p < 1e-3) continue;
        const mid = (p + q) / 2;
        const rr = Math.hypot(d, mid);
        const t = vertical ? Math.atan2(mid, d) : Math.atan2(d, mid);
        if (rr < r0 || rr > r1 || (((t - a) % turn) + turn) % turn > b - a) continue;
        if (vertical) g.moveTo(line, n + p).lineTo(line, n + q);
        else g.moveTo(n + p, line).lineTo(n + q, line);
        any = true;
      }
    }
  }
  if (any) g.stroke({ width, color, alpha });
}

/** What colour a run's steps are: its floor's own stone or boards. */
function stepsOf(lv: InteriorLevel, nx: number, run: Sq[]): number {
  const room = lv.rooms[lv.cells[run[0][1] * nx + run[0][0]]];
  const color = room ? floorColor(room.kind, lv.z, lv.natural) : -1;
  return color < 0 ? 0x9d978c : color;
}

/** Toward the light (the screen's upper left) in the interior's grid axes. */
function lightOf(it: Interior): Sq {
  const l = -Math.SQRT1_2;
  return [l * (it.axis[0] + it.axis[1]), l * (it.across[0] + it.across[1])];
}

/** The tread `t` of the way up (0 deepest, 1 the top) down a well: the steps' own colour in a dim warm
 * light, always darker than a wall, going into the dark. */
function deep(color: number, t: number): number {
  const mix = (k: number, warm: number) => {
    const [dark, lit] = [(WELL >> k) & 255, Math.min(255, ((color >> k) & 255) * 0.47 * warm)];
    return Math.round(dark + (lit - dark) * t);
  };
  return (mix(16, 1.06) << 16) | (mix(8, 0.9) << 8) | mix(0, 0.72);
}

/** Flight `f`'s treads between angles a and b (all if not given), the one `t` of the way up toned `tone(t)`, lit
 * from `light`: a soft line at each riser (the grid's is the darker and wider), the step's shade on the one below
 * and its lit nosing, each as wide as it is turned from or to the light. */
function treads(g: Graphics, c: Circle, f: Flight, light: Sq, tone: (t: number) => number, dim: number, a = -Infinity, b = Infinity) {
  const [r0, r1] = [c.r - WIDE, c.r];
  const m = f.cuts.length - 1;
  const rm = c.r - WIDE / 2;
  for (let k = 0; k < m; k++) {
    const [u, v] = [Math.max(a, f.cuts[k]), Math.min(b, f.cuts[k + 1])];
    if (v - u <= 1e-6) continue;
    const own = 0.96 + 0.08 * hash2(k, c.cx + c.r, c.cy);
    g.poly(sector(c, r0, r1, u, v)).fill(shade(tone((k + 0.5) / m), own));
  }
  const risers = f.cuts.slice(1, m).filter((t) => t > a + 1e-6 && t < b - 1e-6);
  if (!risers.length) return;
  // (How far the way up at angle t runs toward the light, -1 to 1.)
  const toLight = (t: number) => -Math.sin(t) * light[0] + Math.cos(t) * light[1];
  const strips = (width: (s: number) => number, color: number, alpha: number) => {
    for (const t of risers) {
      const w = width(toLight(t)) / rm;
      const [u, v] = [Math.max(a, Math.min(t, t + w)), Math.min(b, Math.max(t, t + w))];
      g.poly([...at(c, r0, u), ...at(c, r1, u), ...at(c, r1, v), ...at(c, r0, v)]);
    }
    g.fill({ color, alpha });
  };
  strips((s) => -0.035 - 0.09 * Math.max(0, s), 0x000000, 0.13);
  strips((s) => 0.03 + 0.025 * Math.max(0, -s), NOSE, 0.22 * dim);
  for (const t of risers) g.moveTo(...at(c, r0, t)).lineTo(...at(c, r1, t));
  g.stroke({ width: 0.02, color: 0x000000, alpha: 0.16 });
}

/** The shade a wall or a floor's edge throws across the band from angle a to b, from its circle at radius `r`
 * inward (`dir` -1) or outward (1): `least` wide, and to `most` where it stands to the light. */
function edgeShade(g: Graphics, c: Circle, light: Sq, r: number, dir: 1 | -1, a: number, b: number, least: number, most: number, alpha: number) {
  const n = Math.max(2, Math.ceil((b - a) / 0.05));
  const [edge, far]: [number[], number[]] = [[], []];
  for (let k = 0; k <= n; k++) {
    const t = a + ((b - a) * k) / n;
    const s = Math.max(0, -dir * (Math.cos(t) * light[0] + Math.sin(t) * light[1]));
    edge.push(...at(c, r, t));
    far.unshift(...at(c, r + dir * (least + (most - least) * s), t));
  }
  g.poly([...edge, ...far]).fill({ color: 0x000000, alpha });
}

/** A rail along the inner edge from a0 to a1, a post at each end; `across`: and over the band at a0. */
function rail(g: Graphics, c: Circle, a0: number, a1: number, across = false) {
  if (a1 - a0 <= 1e-3) return;
  const r = c.r - WIDE + 0.035;
  for (const [width, color] of [[0.085, INK], [0.045, RAIL]]) {
    if (across) g.moveTo(...at(c, c.r, a0)).lineTo(...at(c, r, a0));
    arc(g, c, r, a0, a1);
    g.stroke({ width, color, cap: 'round', join: 'round' });
  }
  for (const a of [a0, a1]) g.circle(...at(c, r, a), 0.055);
  g.fill(RAIL).stroke({ width: LINE_SQ, color: INK });
}

/** Level `li`'s winding stairs, if it has any: each flight up, its landings, and the well over the run below. */
export function drawWinders(g: Graphics, it: Interior, li: number) {
  const lv: InteriorLevel | undefined = it.levels[li];
  if (!lv) return;
  const wells: Sq[] = lv.furniture.filter((f) => f.kind === 'stair_well').map((f) => [f.x, f.y]);
  const runs = winderRuns(lv);
  if (!runs.length && !wells.length) return;
  const circles = towerCircles(it);
  const { up, down } = winderLinks(it, li);
  const light = lightOf(it);

  // The well: an opening over the upper part of the run below, its treads going down into the dark.
  if (wells.length) {
    const left = new Set(wells.map(key));
    const links = winderLinks(it, li - 1);
    for (const run of winderRuns(it.levels[li - 1])) {
      const ks = run.map((q, k) => (left.has(key(q)) ? k : -1)).filter((k) => k >= 0);
      const c = circles.get(key(run[0]));
      if (!ks.length || !c) continue;
      for (const k of ks) left.delete(key(run[k]));
      const n = run.length;
      const isUp = n >= 2 && links.up.has(key(run[n - 1]));
      const f = flight(run, c, links.down.has(key(run[0])), isUp);
      const d = half(c);
      const a = Math.min(...ks.map((k) => f.th[k])) - d;
      const b = isUp && f.cuts.length ? f.cuts[f.cuts.length - 1] : Math.max(...ks.map((k) => f.th[k])) + d;
      const band = sector(c, c.r - WIDE, c.r, a, b);
      // (The floor's cut edge round it, a pale lip.)
      g.poly(band).stroke({ width: OUT_SQ + 0.14, color: shade(stepsOf(lv, it.nx, run), 1.22), join: 'miter' });
      g.poly(band).fill(WELL);
      // (From the dark at its low end up to the landing: by what shows of the run, not all of it.)
      const [f0, f1] = [f.cuts[0] ?? a, f.cuts[f.cuts.length - 1] ?? b];
      const low = (a - f0) / Math.max(1e-6, f1 - f0);
      const steps = stepsOf(it.levels[li - 1], it.nx, run);
      treads(g, c, f, light, (t) => deep(steps, Math.max(0, (t - low) / (1 - low))), 0.6, a, b);
      // (The floor's shade falling in from the edge to the light: from the open side, or from under the wall.)
      edgeShade(g, c, light, c.r - WIDE, 1, a, b, 0.09, 0.36, 0.34);
      edgeShade(g, c, light, c.r, -1, a, b, 0.06, 0.36, 0.34);
      // (The grid pale here: its own black wouldn't show on the dark.)
      gridOver(g, c, a, b, NOSE, GRID_WELL);
      g.poly(band).stroke({ width: OUT_SQ * 1.4, color: INK, join: 'miter' });
      // (Railed along the open inner side and across its low end; open toward the landing.)
      rail(g, c, a, b, true);
    }
    // (Any well square not over a run below: a dark square.)
    for (const s of left) {
      const [i, j] = s.split(',').map(Number);
      g.rect(i, j, 1, 1).fill(WELL).stroke({ width: OUT_SQ, color: INK, alpha: 0.7 });
    }
  }

  for (const run of runs) {
    const c = circles.get(key(run[0]));
    if (!c) continue;
    const n = run.length;
    const isDown = down.has(key(run[0]));
    const isUp = n >= 2 && up.has(key(run[n - 1]));
    const f = flight(run, c, isDown, isUp);
    const d = half(c);
    const rm = c.r - WIDE / 2;
    // (The arrows a little in from the middle: a many-sided tower's flat walls cut into the band.)
    const ra = c.r - WIDE + 0.38;
    if (f.cuts.length) {
      const [t0, t1] = [f.cuts[0], f.cuts[f.cuts.length - 1]];
      const [r0, r1] = [c.r - WIDE, c.r];
      // (Its shade on the floor along the open side, away from the light.)
      edgeShade(g, c, light, r0, -1, t0, t1, 0.08, 0.26, 0.2);
      const steps = stepsOf(lv, it.nx, run);
      treads(g, c, f, light, (t) => shade(steps, 0.84 + 0.28 * t), 1);
      // (The wall's shade on the steps, and the 5-ft grid over them, as the floor's own is covered.)
      edgeShade(g, c, light, r1, -1, t0, t1, 0.1, 0.34, 0.16);
      gridOver(g, c, t0, t1, NOSE, GRID_EDGE, 0.12);
      gridOver(g, c, t0, t1, 0x000000, GRID, 0.05);
      // (The flight's edge, as bold across its foot and its top as along the open side: the floor starts there.)
      g.moveTo(...at(c, r1, t0)).lineTo(...at(c, r0, t0));
      arc(g, c, r0, t0, t1);
      g.lineTo(...at(c, r1, t1)).stroke({ width: OUT_SQ, color: INK, join: 'miter' });
      // (The rail on the open side, from a tread up from the foot where the run starts on this floor.)
      rail(g, c, isDown ? t0 : t0 + Math.min(0.5 / rm, (t1 - t0) * 0.25), t1);
      // A curved arrow up the flight's middle.
      const span = Math.min((t1 - t0) * 0.6, 2.4 / rm);
      const mid = (t0 + t1) / 2;
      arcArrow(g, c, ra, mid - span / 2, mid + span / 2);
    }
    // (Where it comes up from the floor below: an arrow from the landing down onto the well's first steps.)
    // (From the steps' foot where they start at its middle.)
    if (isDown) arcArrow(g, c, ra, f.th[0] + d * (n === 2 && isUp ? -0.3 : 0.35), f.th[0] - d * (wells.length ? 2 : n === 2 && isUp ? 1.45 : 0.8));
  }
}
