// Geometry on a location's grid of squares: what the characters can see (rays cast square
// by square, stopped by walls, closed doors, rock, buildings and tall objects, and hidden by
// higher ground), lit squares in the dark, ruler paths and shapes.
import { floorOf, sheer, sightFt, STEP_FT, type Floor } from '../gen/floor';
import { OPEN_BELOW, ROOF_SLOPE, type Interior } from '../gen/protocol';
import type { GridSettings, Shape } from './state';

/** Square flags. */
export const OPAQUE = 1;
export const BLOCKS = 2;
export const DIFFICULT = 4;
/** No floor: rock round an underground site, outside a building. */
export const SOLID = 8;
/** Not loaded (the surface away from the battlemap chunks in memory). */
export const UNKNOWN = 16;

/** A location's grid as play mode needs it. */
export interface TacticalGrid {
  flags(i: number, j: number): number;
  /** Ground height (ft) for seeing over hills and ledges; NaN where flat (inside). */
  elev(i: number, j: number): number;
  /** A wall (or closed door) on the west edge of square (i, j), i.e. the line x = i. */
  wallW(i: number, j: number): boolean;
  /** ... on its north edge (the line y = j). */
  wallN(i: number, j: number): boolean;
  /** Bars on the west / north edge of square (i, j): a shut portcullis, which stops a step but not the eye. */
  barW?(i: number, j: number): boolean;
  barN?(i: number, j: number): boolean;
  /** x0, y0, x1, y1 (squares; exclusive), or null where unbounded. */
  bounds: [number, number, number, number] | null;
  /** Fill a window's flags and heights at once (faster than square by square), if it can. */
  fill?(x0: number, y0: number, w: number, h: number, flags: Uint8Array, elev: Float32Array): void;
  /** No walls on square edges anywhere (the surface): skip asking. */
  noWalls?: boolean;
}

/** Hidden hazards (traps, sinkholes: their rules say "hidden") are for the DM's eyes only, until
 * the DM shows one (`hazardKey`). */
export const dmOnlyHazard = (rules: string | null | undefined) => !!rules && rules.startsWith('hidden');

/** Underground terrain that blocks movement (deep water, chasms) and what one walks on over it. */
const GAPS = new Set(['water_deep', 'chasm']);
const SPANS = new Set(['rope_bridge', 'stone_bridge', 'stepping_stone']);

/**
 * A level of a building or site: rooms, walls, and doors that are shut (`closed`, by index
 * into the level's doors; secret doors are shut until opened; a shut portcullis stops a step, not the eye).
 */
export function interiorGrid(it: Interior, li: number, closed: (door: number) => boolean, found?: (item: number) => boolean): TacticalGrid {
  const lv = it.levels[li];
  const { nx, ny } = it;
  const flags = new Uint8Array(nx * ny);
  // (A hall's height left open is seen across and down into, not walked; a roof's slopes are
  // neither.)
  for (let k = 0; k < nx * ny; k++) {
    const kind = lv.cells[k] < 0 ? null : lv.rooms[lv.cells[k]].kind;
    if (kind === null || kind === ROOF_SLOPE) flags[k] = SOLID | OPAQUE | BLOCKS;
    else if (kind === OPEN_BELOW) flags[k] = BLOCKS;
  }
  // (Deep water and chasms block movement, not sight, unless a rope bridge or stepping stones lie over
  // them: `kit::blocked_squares`. Spans never clear anything else.)
  const gap = new Uint8Array(nx * ny);
  lv.furniture.forEach((f, n) => {
    const terrain = f.blocks_move && GAPS.has(f.kind);
    let v = 0;
    if (f.blocks_move && !terrain) v |= BLOCKS;
    if (terrain) for (let j = f.y; j < f.y + f.h && j < ny; j++) for (let i = f.x; i < f.x + f.w && i < nx; i++) gap[j * nx + i] = 1;
    if (f.blocks_move && f.height_ft >= 6) v |= OPAQUE;
    // (A hidden trap is no difficult terrain, whatever its height, until the players have found it
    // (`found`): the ruler counts these in both windows.)
    if (!f.blocks_move && !(f.hazard && dmOnlyHazard(f.hazard) && !found?.(n)) && (f.height_ft >= 1 || f.hazard)) v |= DIFFICULT;
    for (let j = f.y; j < f.y + f.h && j < ny; j++) for (let i = f.x; i < f.x + f.w && i < nx; i++) flags[j * nx + i] |= v;
  });
  for (const f of lv.furniture) if (SPANS.has(f.kind)) for (let j = f.y; j < f.y + f.h && j < ny; j++) for (let i = f.x; i < f.x + f.w && i < nx; i++) gap[j * nx + i] = 0;
  for (let k = 0; k < gap.length; k++) if (gap[k]) flags[k] |= BLOCKS;
  // Raised floors (`gen/floor.ts`): ramps and the tops of steps are difficult; sight follows the heights (a ledge
  // hides what lies behind its lip from below, dead ground under it from above), a step's rise hiding nothing.
  const fl = floorOf(lv, nx, ny);
  const seenFt = fl ? new Float32Array(nx * ny) : null;
  if (fl && seenFt) {
    for (let k = 0; k < nx * ny; k++) {
      if (lv.cells[k] < 0) continue;
      seenFt[k] = sightFt(fl, lv, k);
      const [i, j] = [k % nx, Math.floor(k / nx)];
      const step = (q: number) => lv.cells[q] >= 0 && (lv.natural || lv.cells[q] === lv.cells[k]) && fl.ft[k] - fl.ft[q] > 0 && fl.ft[k] - fl.ft[q] <= STEP_FT;
      if (fl.ramp[k] || (i > 0 && step(k - 1)) || (i + 1 < nx && step(k + 1)) || (j > 0 && step(k - nx)) || (j + 1 < ny && step(k + nx))) flags[k] |= DIFFICULT;
    }
  }
  const elevAt = (i: number, j: number) => (seenFt && i >= 0 && j >= 0 && i < nx && j < ny ? seenFt[j * nx + i] : NaN);
  // (A round tower's winding stair: its treads difficult, as a stair block's.)
  for (const f of lv.furniture) if (f.kind === 'winder' && f.x < nx && f.y < ny) flags[f.y * nx + f.x] |= DIFFICULT;
  if (lv.has_stairs && !/^[uwk]:/.test(it.id)) {
    const [sx, sy, sw, sh] = it.stairs;
    for (let j = sy; j < sy + sh; j++) for (let i = sx; i < sx + sw; i++) if (i < nx && j < ny) flags[j * nx + i] |= DIFFICULT;
  }
  const wv = new Uint8Array((nx + 1) * ny);
  const wh = new Uint8Array(nx * (ny + 1));
  // (Shut portcullises: bars on the edge, 1 in `wv`/`wh` is a wall, 2 bars.)
  const line = (a: [number, number], b: [number, number], v = 1) => {
    if (a[0] === b[0]) {
      const x = Math.round(a[0]);
      for (let j = Math.round(Math.min(a[1], b[1])); j < Math.round(Math.max(a[1], b[1])); j++) if (j >= 0 && j < ny && x >= 0 && x <= nx) wv[j * (nx + 1) + x] ||= v;
    } else {
      const y = Math.round(a[1]);
      for (let i = Math.round(Math.min(a[0], b[0])); i < Math.round(Math.max(a[0], b[0])); i++) if (i >= 0 && i < nx && y >= 0 && y <= ny) wh[y * nx + i] ||= v;
    }
  };
  // (Railings over an open hall don't stop the eye; its open height stops a step.)
  // (A town hall's open arcade: open between its piers, which stand on the squares' corners.)
  for (const w of lv.walls) if (!w.rail && !w.arcade) line(w.a, w.b);
  // (A coaching inn's carriage arch never shut; a shut portcullis is bars, seen through.)
  lv.doors.forEach((d, k) => d.kind !== 'arch' && closed(k) && line(d.a, d.b, d.kind === 'portcullis' ? 2 : 1));
  // The street outside a carriage arch or an open arcade (a strip `APRON` squares deep in front of it, off the
  // floor): open ground, walked onto and seen across (a token put there is out in the street).
  const R = APRON;
  const [ex, ey] = [nx + 2 * R, ny + 2 * R];
  const apron = new Uint8Array(ex * ey);
  const floor = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && lv.cells[j * nx + i] >= 0;
  const open = (a: [number, number], b: [number, number]) => {
    const vert = a[0] === b[0];
    const [p, q0, q1] = vert ? [Math.round(a[0]), Math.round(Math.min(a[1], b[1])), Math.round(Math.max(a[1], b[1]))] : [Math.round(a[1]), Math.round(Math.min(a[0], b[0])), Math.round(Math.max(a[0], b[0]))];
    for (let q = q0; q < q1; q++) {
      // (The square across the edge that is off the floor.)
      const [i0, j0, i1, j1] = vert ? [p - 1, q, p, q] : [q, p - 1, q, p];
      const out0 = !floor(i0, j0);
      const [oi, oj] = out0 ? [i0, j0] : !floor(i1, j1) ? [i1, j1] : [NaN, NaN];
      if (Number.isNaN(oi)) continue;
      // (A strip APRON squares deep straight out from the opening, so it can't lie over the house
      // across a narrow alley.)
      const [ni, nj] = vert ? [out0 ? -1 : 1, 0] : [0, out0 ? -1 : 1];
      for (let k = 0; k < R; k++) {
        const [i, j] = [oi + ni * k, oj + nj * k];
        if (i >= -R && j >= -R && i < nx + R && j < ny + R && !floor(i, j)) apron[(j + R) * ex + i + R] = 1;
      }
    }
  };
  for (const d of lv.doors) if (d.kind === 'arch') open(d.a, d.b);
  for (const w of lv.walls) if (w.arcade) open(w.a, w.b);
  const aproned = apron.some((v) => v === 1);
  const at = (i: number, j: number) => {
    if (i >= -R && j >= -R && i < nx + R && j < ny + R && apron[(j + R) * ex + i + R]) return 0;
    return i < 0 || j < 0 || i >= nx || j >= ny ? SOLID | OPAQUE | BLOCKS : flags[j * nx + i];
  };
  return {
    flags: at,
    elev: elevAt,
    fill: (x0, y0, w, h, out, elev) => {
      elev.fill(NaN);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out[j * w + i] = at(x0 + i, y0 + j);
      if (seenFt) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) elev[j * w + i] = elevAt(x0 + i, y0 + j);
    },
    wallW: (i, j) => i >= 0 && i <= nx && j >= 0 && j < ny && wv[j * (nx + 1) + i] === 1,
    wallN: (i, j) => i >= 0 && i < nx && j >= 0 && j <= ny && wh[j * nx + i] === 1,
    barW: (i, j) => i >= 0 && i <= nx && j >= 0 && j < ny && wv[j * (nx + 1) + i] === 2,
    barN: (i, j) => i >= 0 && i < nx && j >= 0 && j <= ny && wh[j * nx + i] === 2,
    bounds: aproned ? [-R, -R, nx + R, ny + R] : [0, 0, nx, ny],
  };
}

/** How far the street outside a carriage arch or an open arcade is open in a building's grid
 * (squares). */
export const APRON = 2;

/** Squares set in a window of a location's grid. */
export interface Bitmap {
  x0: number;
  y0: number;
  w: number;
  h: number;
  bits: Uint8Array;
}

export const bitAt = (b: Bitmap, i: number, j: number) => {
  const [x, y] = [i - b.x0, j - b.y0];
  return x >= 0 && y >= 0 && x < b.w && y < b.h && b.bits[y * b.w + x] > 0;
};

/** Someone or something that sees or lights: centre (squares), eye height (ft), reach (squares). */
export interface Eye {
  x: number;
  y: number;
  /** Eye or flame height above the ground (ft). */
  above: number;
  range: number;
  /** A token's size (squares a side): in the dark it still sees the squares it stands on. */
  size?: number;
}


/** A window of the grid copied into flat arrays (rays read these, not the grid). */
interface Local {
  x0: number;
  y0: number;
  w: number;
  h: number;
  flags: Uint8Array;
  elev: Float32Array;
  /** Walls on the line x = i (row j): (w + 1) x h; on the line y = j: w x (h + 1). */
  wv: Uint8Array;
  wh: Uint8Array;
}

function local(grid: TacticalGrid, x0: number, y0: number, w: number, h: number): Local {
  const L: Local = { x0, y0, w, h, flags: new Uint8Array(w * h), elev: new Float32Array(w * h), wv: new Uint8Array((w + 1) * h), wh: new Uint8Array(w * (h + 1)) };
  if (grid.fill) {
    grid.fill(x0, y0, w, h, L.flags, L.elev);
  } else {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        L.flags[j * w + i] = grid.flags(x0 + i, y0 + j);
        L.elev[j * w + i] = grid.elev(x0 + i, y0 + j);
      }
    }
  }
  if (grid.noWalls) return L;
  for (let j = 0; j < h; j++) for (let i = 0; i <= w; i++) L.wv[j * (w + 1) + i] = grid.wallW(x0 + i, y0 + j) ? 1 : 0;
  for (let j = 0; j <= h; j++) for (let i = 0; i < w; i++) L.wh[j * w + i] = grid.wallN(x0 + i, y0 + j) ? 1 : 0;
  return L;
}

/**
 * Cast rays from `e` across the window, setting (to 1) every square seen in `out` (the same
 * window). Squares not loaded stop sight (nothing is known of them), as does the window's edge.
 */
function cast(L: Local, e: Eye, out: Uint8Array) {
  const { w, h, flags, elev, wv, wh } = L;
  const ox = e.x - L.x0;
  const oy = e.y - L.y0;
  const R = e.range;
  const oi = Math.floor(ox);
  const oj = Math.floor(oy);
  if (oi < 0 || oj < 0 || oi >= w || oj >= h) return;
  out[oj * w + oi] = 1;
  const g0 = elev[oj * w + oi];
  const eye = Number.isNaN(g0) ? NaN : g0 + e.above;
  // Enough rays that neighbours at the far end are under a square apart.
  const n = Math.max(240, Math.ceil(2 * Math.PI * R * 1.6));
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI * 2;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let i = oi;
    let j = oj;
    const sx = dx > 0 ? 1 : -1;
    const sy = dy > 0 ? 1 : -1;
    const ddx = Math.abs(1 / dx);
    const ddy = Math.abs(1 / dy);
    let tx = Math.abs(dx) < 1e-12 ? Infinity : (dx > 0 ? i + 1 - ox : ox - i) * ddx;
    let ty = Math.abs(dy) < 1e-12 ? Infinity : (dy > 0 ? j + 1 - oy : oy - j) * ddy;
    let horizon = -Infinity;
    for (;;) {
      let t: number;
      if (tx < ty) {
        t = tx;
        if (wv[j * (w + 1) + (sx > 0 ? i + 1 : i)]) break;
        i += sx;
        tx += ddx;
      } else {
        t = ty;
        if (wh[(sy > 0 ? j + 1 : j) * w + i]) break;
        j += sy;
        ty += ddy;
      }
      if (t > R || i < 0 || j < 0 || i >= w || j >= h) break;
      const q = j * w + i;
      const f = flags[q];
      if (f & UNKNOWN) break;
      let seen = true;
      if (!Number.isNaN(eye)) {
        // Higher ground between hides what lies lower behind it (the tangent to the horizon).
        const hq = elev[q];
        if (!Number.isNaN(hq)) {
          const s = (hq - eye) / (t + 0.5);
          seen = s >= horizon - 0.04;
          if (s > horizon) horizon = s;
        }
      }
      if (seen) out[q] = 1;
      if (f & (OPAQUE | SOLID)) break;
    }
  }
}

/** A burial niche is cut into the rock behind a wall, and rock is never seen (sight stops at the wall): a niche
 * on a seen floor square shows the rock square it is cut into, so it can be seen from the corridor. */
export function showNiches(lv: Interior['levels'][number], nx: number, ny: number, b: Bitmap) {
  const at = (i: number, j: number) => (i >= b.x0 && j >= b.y0 && i < b.x0 + b.w && j < b.y0 + b.h ? (j - b.y0) * b.w + (i - b.x0) : -1);
  for (const f of lv.furniture) {
    if (f.kind !== 'niche' || !b.bits[at(f.x, f.y)]) continue;
    const dirs = f.back !== undefined ? [[[0, -1], [1, 0], [0, 1], [-1, 0]][f.back]] : [[0, -1], [-1, 0], [1, 0], [0, 1]];
    for (const [dx, dy] of dirs) {
      const [i, j] = [f.x + dx, f.y + dy];
      if (i >= 0 && j >= 0 && i < nx && j < ny && lv.cells[j * nx + i] >= 0) continue;
      const k = at(i, j);
      if (k >= 0) b.bits[k] = 1;
      break;
    }
  }
}

/** The most squares across a vision bitmap. */
const MAX_VISION = 2048;

/** What the eyes see together; in the dark, only the squares `lights` reach. With `radius`: every
 * square whose middle is within (about) an eye's range, through walls and in the dark (`lights` unused). */
export function computeVision(grid: TacticalGrid, eyes: Eye[], lights: Eye[], dark: boolean, near?: [number, number], radius = false): Bitmap {
  // (Never a bitmap from an unbounded box: eyes far apart keep only those near `near`, or the
  // first, and the box is cut to the cap round it.)
  const ref = near ?? (eyes.length ? [eyes[0].x, eyes[0].y] : [0, 0]);
  const reach = (e: Eye) => Math.max(Math.abs(e.x - ref[0]), Math.abs(e.y - ref[1]));
  const wide = (es: Eye[]) => {
    let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const e of es) [a, b, c, d] = [Math.min(a, e.x - e.range), Math.min(b, e.y - e.range), Math.max(c, e.x + e.range), Math.max(d, e.y + e.range)];
    return (c - a) * (d - b) > MAX_VISION * MAX_VISION || !Number.isFinite(c - a);
  };
  if (wide(eyes)) eyes = eyes.filter((e) => Number.isFinite(e.x) && Number.isFinite(e.y) && reach(e) <= MAX_VISION / 2);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const e of eyes) {
    x0 = Math.min(x0, Math.floor(e.x - e.range));
    y0 = Math.min(y0, Math.floor(e.y - e.range));
    // (The eye's own square too, at a range under one square.)
    x1 = Math.max(x1, Math.ceil(e.x + e.range), Math.floor(e.x) + 1);
    y1 = Math.max(y1, Math.ceil(e.y + e.range), Math.floor(e.y) + 1);
  }
  const b = grid.bounds;
  if (b) [x0, y0, x1, y1] = [Math.max(x0, b[0]), Math.max(y0, b[1]), Math.min(x1, b[2]), Math.min(y1, b[3])];
  if (eyes.length && (x1 - x0) * (y1 - y0) > MAX_VISION * MAX_VISION) {
    const m = MAX_VISION / 2;
    [x0, y0, x1, y1] = [Math.max(x0, Math.floor(ref[0] - m)), Math.max(y0, Math.floor(ref[1] - m)), Math.min(x1, Math.ceil(ref[0] + m)), Math.min(y1, Math.ceil(ref[1] + m))];
  }
  if (!eyes.length || x1 <= x0 || y1 <= y0) return { x0: 0, y0: 0, w: 0, h: 0, bits: new Uint8Array(0) };
  const [w, h] = [x1 - x0, y1 - y0];
  const bits = new Uint8Array(w * h);
  if (radius) {
    for (const e of eyes) {
      // (r² + r: a round disc, no lone square sticking out at each end of its axes.)
      const R2 = e.range * e.range + e.range;
      const [oi, oj] = [Math.floor(e.x), Math.floor(e.y)];
      for (let j = Math.max(y0, Math.floor(e.y - e.range)); j < Math.min(y1, Math.ceil(e.y + e.range)); j++) {
        const dy = j + 0.5 - e.y;
        for (let i = Math.max(x0, Math.floor(e.x - e.range)); i < Math.min(x1, Math.ceil(e.x + e.range)); i++) {
          const dx = i + 0.5 - e.x;
          if (dx * dx + dy * dy <= R2) bits[(j - y0) * w + (i - x0)] = 1;
        }
      }
      // (Its own square always, which the loops miss at range 0.)
      if (oi >= x0 && oi < x1 && oj >= y0 && oj < y1) bits[(oj - y0) * w + (oi - x0)] = 1;
    }
    return { x0, y0, w, h, bits };
  }
  const L = local(grid, x0, y0, w, h);
  let lit: Uint8Array | null = null;
  if (dark) {
    lit = new Uint8Array(w * h);
    for (const l of lights) cast(L, l, lit);
  }
  const seen = new Uint8Array(w * h);
  for (const e of eyes) {
    seen.fill(0);
    cast(L, e, seen);
    for (let k = 0; k < w * h; k++) if (seen[k] && (!lit || lit[k])) bits[k] = 1;
    // (In the dark, the squares it stands on all the same: a character is never lost under the fog.)
    if (lit) {
      const r = (e.size ?? 1) / 2;
      const [i0, j0] = [Math.min(Math.floor(e.x), Math.floor(e.x - r + 1e-6)), Math.min(Math.floor(e.y), Math.floor(e.y - r + 1e-6))];
      const [i1, j1] = [Math.max(i0 + 1, Math.ceil(e.x + r - 1e-6)), Math.max(j0 + 1, Math.ceil(e.y + r - 1e-6))];
      for (let j = Math.max(j0, y0); j < Math.min(j1, y1); j++) for (let i = Math.max(i0, x0); i < Math.min(i1, x1); i++) bits[(j - y0) * w + (i - x0)] = 1;
    }
  }
  return { x0, y0, w, h, bits };
}

/** Squares between two squares, the way the ruler counts them. */
export function gridDistance(dx: number, dy: number, m: GridSettings['measure']): number {
  const [a, b] = [Math.abs(dx), Math.abs(dy)];
  switch (m) {
    case 'chebyshev':
      return Math.max(a, b);
    case 'alternating':
      return Math.max(a, b) + Math.floor(Math.min(a, b) / 2);
    case 'euclidean':
      return Math.hypot(a, b);
    case 'manhattan':
      return a + b;
  }
}

/** Units that become a larger one over long distances (feet and yards to miles, metres to
 * kilometres): how many make one. */
const LONG: Record<string, [number, string]> = { ft: [5280, 'mi'], feet: [5280, 'mi'], foot: [5280, 'mi'], yd: [1760, 'mi'], yds: [1760, 'mi'], m: [1000, 'km'], meters: [1000, 'km'], metres: [1000, 'km'] };

/** A distance in the grid's unit, for labels ("30 ft", "4.5 m"), in miles or kilometres from
 * one of those up ("12.4 mi", "3 km"). */
export function formatDistance(squares: number, g: GridSettings): string {
  let v = squares * g.scale;
  let unit = g.unit;
  const long = LONG[unit.toLowerCase()];
  if (long && v >= long[0]) [v, unit] = [v / long[0], long[1]];
  const shown = v >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
  return `${shown.toLocaleString()}${unit ? ` ${unit}` : ''}`;
}

/**
 * A ruler's reading: the distance across the grid (`dist`, squares) and, where the ground
 * at both ends is known, the rise from start to end (`rise`, ft; a square is 5 ft): one line,
 * the distance; a second, short one for the rise ("↑ 10 ft") when it is a square or more.
 */
export function rulerLabel(dist: number, rise: number | null, g: GridSettings): string {
  const across = formatDistance(dist, g);
  const up = rise === null ? 0 : Math.abs(rise) / 5;
  if (up < 1) return across;
  return `${across}\n${rise! > 0 ? '↑' : '↓'} ${formatDistance(up, g)}`;
}

/**
 * What a ruler crosses inside a site ("show, don't count": its distance stays plain, the DM applies their system):
 * the sheer rises climbed along its squares (summed, ft) and the difficult squares entered (ramps, steps, rubble,
 * shallow water: DIFFICULT). `floor` (the level's heights) is null where it is flat. Empty where it crosses neither.
 */
export function rulerTerrain(squares: [number, number][], grid: TacticalGrid, floor: Floor | null): string {
  let [climb, hard] = [0, 0];
  for (let s = 1; s < squares.length; s++) {
    const [i, j] = squares[s];
    if (grid.flags(i, j) & DIFFICULT) hard++;
    const [pi, pj] = squares[s - 1];
    if (floor && i >= 0 && j >= 0 && pi >= 0 && pj >= 0 && i < floor.nx && pi < floor.nx && j < floor.ny && pj < floor.ny) climb += Math.max(0, sheer(floor, pj * floor.nx + pi, j * floor.nx + i));
  }
  return [climb > 0 ? `climb ${climb} ft` : '', hard > 0 ? `${hard} difficult square${hard === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
}

/** A ruler from square `a` to square `b`: the squares crossed and the distance (squares). */
export function measure(a: [number, number], b: [number, number], g: GridSettings): { squares: [number, number][]; dist: number } {
  const [dx, dy] = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
  // The squares along the line (Bresenham), between whole squares (a free end can be fractional: the walk would never meet it).
  const squares: [number, number][] = [];
  let [x, y] = [Math.floor(a[0]), Math.floor(a[1])];
  const [bx, by] = [Math.floor(b[0]), Math.floor(b[1])];
  const [ix, iy] = [Math.abs(bx - x), Math.abs(by - y)];
  const [sx, sy] = [Math.sign(bx - x), Math.sign(by - y)];
  let err = ix - iy;
  for (let n = ix + iy + 2; n > 0; n--) {
    squares.push([x, y]);
    if (x === bx && y === by) break;
    const e2 = 2 * err;
    if (e2 > -iy) {
      err -= iy;
      x += sx;
    }
    if (e2 < ix) {
      err += ix;
      y += sy;
    }
  }
  return { squares, dist: gridDistance(dx, dy, g.measure) };
}

/** A shape's outline (squares, relative to its origin): a polygon, or a polyline for lines. */
export function shapeOutline(s: Shape): number[] {
  const len = Math.hypot(s.dx, s.dy);
  switch (s.kind) {
    case 'circle': {
      const pts: number[] = [];
      for (let k = 0; k < 64; k++) pts.push(Math.cos((k / 64) * Math.PI * 2) * len, Math.sin((k / 64) * Math.PI * 2) * len);
      return pts;
    }
    case 'rect':
      return [0, 0, s.dx, 0, s.dx, s.dy, 0, s.dy];
    case 'line':
      return [0, 0, s.dx, s.dy];
    case 'cone': {
      // As wide as it is long at its far end, with a rounded front.
      if (len < 1e-6) return [];
      const a = Math.atan2(s.dy, s.dx);
      const half = Math.atan(0.5);
      const pts = [0, 0];
      for (let k = 0; k <= 16; k++) {
        const t = a - half + (2 * half * k) / 16;
        pts.push(Math.cos(t) * len, Math.sin(t) * len);
      }
      return pts;
    }
  }
}

/** A shape's size, for its label ("20 ft radius", "15 × 10 ft", "30 ft"). */
export function shapeLabel(s: Shape, g: GridSettings): string {
  const len = Math.hypot(s.dx, s.dy);
  if (s.kind === 'circle') return `${formatDistance(len, g)} radius`;
  if (s.kind === 'rect') return `${formatDistance(Math.abs(s.dx), g)} × ${formatDistance(Math.abs(s.dy), g)}`;
  return formatDistance(len, g);
}

/** Lava's glow (Roadmap 7, 199): bright about 20 ft and dim to 40 ft from the lava's edge. Vision has one reach per light: the dim one. */
export const LAVA_BRIGHT_FT = 20;
export const LAVA_DIM_FT = 40;
/** Reach of a light on a lava shore (squares). */
export const LAVA_LIGHT_RANGE = LAVA_DIM_FT / 5;
/** Most lava lights taken into one vision update (the nearest to the eyes). */
export const MAX_LAVA_LIGHTS = 48;

/**
 * The lights lava gives: from `shore` (points on the lava's shore, global squares: `BattlemapLayer.lavaShore`),
 * those within reach of `eyes` (their sight plus the glow), the nearest `MAX_LAVA_LIGHTS`. Lava doesn't block sight.
 */
export function lavaLights(shore: number[], eyes: Eye[]): Eye[] {
  const found: { d: number; e: Eye }[] = [];
  for (let k = 0; k < shore.length; k += 2) {
    // (How far beyond the nearest eye's sight.)
    let d = Infinity;
    for (const e of eyes) d = Math.min(d, Math.max(Math.abs(shore[k] - e.x), Math.abs(shore[k + 1] - e.y)) - e.range);
    if (d <= LAVA_LIGHT_RANGE) found.push({ d, e: { x: shore[k], y: shore[k + 1], above: 2, range: LAVA_LIGHT_RANGE } });
  }
  found.sort((a, b) => a.d - b.d);
  return found.slice(0, MAX_LAVA_LIGHTS).map((f) => f.e);
}
