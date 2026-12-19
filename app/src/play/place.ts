import type { Interior } from '../gen/protocol';
import type { InteriorLayer } from '../render/InteriorLayer';
import { Sewers } from '../render/Sewers';
import { locKey, parseLoc, sightSquares, type Token } from './state';
import { BLOCKS, OPAQUE, SOLID, type Eye, type TacticalGrid } from './vision';

/** A location's grid on the map: squares to world ft and back. */
export interface Place {
  loc: string;
  toWorld(gx: number, gy: number): [number, number];
  toGrid(wx: number, wy: number): [number, number];
  /** The grid's x axis on screen (radians). */
  rotation: number;
  /** The building or site and level (null on the surface); `layer` when it is the one open. */
  it: Interior | null;
  level: number;
  layer: InteriorLayer | null;
  /** A city's sewers: one place in world squares across its sections. */
  sewers?: Sewers;
}

/** A thing the players don't see (or saw only since the Vision menu opened), for its Hidden
 * items: a token (`id` its id), a secret door of this level (`id` its index), a secret cave
 * (`id` its site) or a hidden hazard (`id` its `hazardKey`, `at` its middle in squares). `found`:
 * the players see it. */
export interface HiddenItem {
  kind: 'token' | 'cave' | 'door' | 'hazard';
  id: string;
  name: string;
  found: boolean;
  at?: [number, number];
}

/** The section of a building, site or the sewers under a square: its plan and level, where
 * its grid starts in the place's, and the location its doors' states are kept under. */
export interface Section {
  it: Interior;
  level: number;
  ox: number;
  oy: number;
  doorLoc: string;
}

export const SURFACE: Place = {
  loc: 'surface',
  toWorld: (gx, gy) => [gx * 5, gy * 5],
  toGrid: (wx, wy) => [wx / 5, wy / 5],
  rotation: 0,
  it: null,
  level: 0,
  layer: null,
};

/** A level of a building or site as a place (its grid laid on the world). */
export function interiorPlace(it: Interior, level: number, layer: InteriorLayer | null): Place {
  const [ox, oy] = it.origin;
  const [ax, ay] = it.axis;
  const [bx, by] = it.across;
  return {
    loc: locKey(it.id, level),
    toWorld: (gx, gy) => [ox + (ax * gx + bx * gy) * 5, oy + (ay * gx + by * gy) * 5],
    toGrid: (wx, wy) => [((wx - ox) * ax + (wy - oy) * ay) / 5, ((wx - ox) * bx + (wy - oy) * by) / 5],
    rotation: Math.atan2(ay, ax),
    it,
    level,
    layer,
  };
}

/** The floor square nearest a grid point on a level (its centre), or null if none. */
export function nearestFloor(it: Interior, level: number, gx: number, gy: number): [number, number] | null {
  const cells = it.levels[level]?.cells;
  if (!cells) return null;
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let k = 0; k < cells.length; k++) {
    if (cells[k] < 0) continue;
    const [i, j] = [k % it.nx, Math.floor(k / it.nx)];
    const d = (i + 0.5 - gx) ** 2 + (j + 0.5 - gy) ** 2;
    if (d < bestD) [best, bestD] = [[i + 0.5, j + 0.5], d];
  }
  return best;
}

/** Whether a grid point is on a level's floor. */
export function onFloor(it: Interior, level: number, gx: number, gy: number): boolean {
  const [i, j] = [Math.floor(gx), Math.floor(gy)];
  return i >= 0 && j >= 0 && i < it.nx && j < it.ny && (it.levels[level]?.cells[j * it.nx + i] ?? -1) >= 0;
}

/** Feature kinds that are places of interest (their labels are pins like businesses'). */
export const POI_KINDS = new Set(['waystation', 'ruin', 'tower', 'cave', 'mine', 'lava_tube', 'camp', 'entrance', 'building', 'place', 'hag_hut', 'druid_grove', 'hideout', 'mausoleum', 'monastery', 'hermitage']);

/** Labels naming an area or a line (a region, a range, water, a river): hidden from players crawling
 * where any part of them reaches into a hex not explored. */
export const AREA_KINDS = new Set(['continent', 'ocean', 'sea', 'range', 'bay', 'lake', 'island', 'salt_flat', 'plains', 'desert', 'forest', 'jungle', 'glacier', 'swamp', 'taiga', 'river']);

/** The eyes the players see by: characters with vision, each as far as its own sight. */
export const eyesOf = (toks: Token[]): Eye[] => toks.filter((t) => t.kind === 'character' && t.vision).map((t) => ({ x: t.x, y: t.y, above: 5, range: sightSquares(t), size: t.size }));

/** Tokens a vision is worked out from: characters with sight, and lights. */
export const seesOrLights = (t: Token) => (t.kind === 'character' && t.vision) || (t.light ?? 0) > 0;

/** A token drawn in the view: in the location in view, outside a building one is inside
 * (`outside`, draggable in), or inside a building while the view is outside (`inside`, the
 * DM's faint marker, draggable out), or a PC inside a building or underground as a pin at its
 * way in on the surface (`entrance`, at `at` world ft, or where it stands in the sewers; not
 * dragged). */
export interface ShownToken {
  t: Token;
  place: Place;
  where: 'here' | 'outside' | 'inside' | 'entrance';
  at?: [number, number];
}

/** A token's centre snapped to the grid for its size (half-square tokens to a square's middle). */
export function snap(x: number, y: number, size: number): [number, number] {
  const n = Math.max(1, Math.round(size));
  return [Math.round(x - n / 2) + n / 2, Math.round(y - n / 2) + n / 2];
}

/** Which building, site or city's sewers a location is in (the street for the surface). */
export function siteOf(loc: string): string {
  if (loc === 'surface') return loc;
  const sewer = /^w:(\d+)/.exec(loc);
  if (sewer) return `w:${sewer[1]}`;
  return parseLoc(loc).interior ?? loc;
}

/** The point nearest `p` (null if none). */
export function nearest(pts: [number, number][], p: [number, number]): [number, number] | null {
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (const q of pts) {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bestD) [best, bestD] = [q, d];
  }
  return best;
}

/**
 * `n` free squares round a square, nearest first: walkable (no rock, wall mass or blocking
 * object; walls and shut doors not passed through), not `taken`. Where there aren't enough,
 * the start square again.
 */
export function gather(grid: TacticalGrid | null, start: [number, number], n: number, taken: Set<string>): [number, number][] {
  const out: [number, number][] = [];
  const ok = (i: number, j: number) => !grid || !(grid.flags(i, j) & (SOLID | OPAQUE | BLOCKS));
  const seen = new Set<string>([`${start[0]},${start[1]}`]);
  const queue: [number, number][] = [start];
  for (let q = 0; q < queue.length && out.length < n && q < 4000; q++) {
    const [i, j] = queue[q];
    if (ok(i, j) && !taken.has(`${i},${j}`)) out.push([i, j]);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [a, b] = [i + di, j + dj];
      const key = `${a},${b}`;
      if (seen.has(key)) continue;
      // Not through a wall or a shut door.
      if (grid && (di === 1 ? grid.wallW(a, j) : di === -1 ? grid.wallW(i, j) : dj === 1 ? grid.wallN(i, b) : grid.wallN(i, j))) continue;
      // (Nor through a shut portcullis.)
      if (grid?.barW && (di === 1 ? grid.barW(a, j) : di === -1 ? grid.barW(i, j) : dj === 1 ? grid.barN!(i, b) : grid.barN!(i, j))) continue;
      seen.add(key);
      // Through rock and walls no further (but a start on rock may step off it).
      if (!ok(a, b) && ok(i, j)) continue;
      queue.push([a, b]);
    }
  }
  while (out.length < n) out.push(start);
  return out;
}
