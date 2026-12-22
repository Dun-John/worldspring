// The ways off a sewer tunnel. A tunnel's floor follows its line, often aslant to the grid, so a door on its square's
// edge would stand out into the tunnel (or back from it) with the passage open beside it. Here the tunnel's own wall
// runs on across the passage's mouth, rock behind it, and the door lies in that wall, a way cut through to it (none
// drawn through for a hidden door: the wall is whole). Drawing only: play goes by the squares and their edges.
import type { InteriorLevel } from '../gen/protocol';
import { doorSquares, type Pt } from './roomGeom';

/** The room whose floor follows the lines (`InteriorLevel.paths`). */
export const LINE_ROOM = 'sewer tunnel';
/** The rock left between a tunnel and the passage behind its wall (squares). */
export const TUNNEL_WALL = 0.5;

/** How far a point is past a line's reach (below 0 inside), and the unit step from the line out to it. */
export function offLine([x0, y0, x1, y1, r]: number[], px: number, py: number): [number, number, number] {
  const [dx, dy] = [x1 - x0, y1 - y0];
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / Math.max(dx * dx + dy * dy, 1e-9)));
  const [ex, ey] = [px - x0 - t * dx, py - y0 - t * dy];
  const e = Math.max(Math.hypot(ex, ey), 1e-9);
  return [e - r, ex / e, ey / e];
}

/** The room behind a door in a tunnel's wall and its square by the door; null for any other door. */
function behind(lv: InteriorLevel, d: InteriorLevel['doors'][number], nx: number, ny: number): { room: number; at: Pt } | null {
  if (!lv.paths?.length) return null;
  const room = (p: Pt) => (p[0] >= 0 && p[1] >= 0 && p[0] < nx && p[1] < ny ? lv.cells[p[1] * nx + p[0]] : -1);
  const [p, q] = doorSquares(d);
  const [rp, rq] = [room(p), room(q)];
  if (rp < 0 || rq < 0) return null;
  const [tp, tq] = [lv.rooms[rp].kind === LINE_ROOM, lv.rooms[rq].kind === LINE_ROOM];
  return tp === tq ? null : tp ? { room: rq, at: q } : { room: rp, at: p };
}

/** The rooms behind the doors in the tunnels' walls. */
export function roomsOffTunnels(lv: InteriorLevel, nx: number, ny: number): Set<number> {
  const out = new Set<number>();
  for (const d of lv.doors) {
    const b = behind(lv, d, nx, ny);
    if (b) out.add(b.room);
  }
  return out;
}

/** A door as it lies in its tunnel's wall, and the way through that wall (`threshold`: its sides are 1-2 and 3-0);
 * null for a door elsewhere. */
export function tunnelDoor(lv: InteriorLevel, d: InteriorLevel['doors'][number], nx: number, ny: number): { a: Pt; b: Pt; threshold: Pt[] } | null {
  const b = behind(lv, d, nx, ny);
  if (!b) return null;
  // Out from the nearest tunnel to the passage's square, into the middle of the rock between them.
  const from: Pt = [b.at[0] + 0.5, b.at[1] + 0.5];
  const near = lv.paths!.reduce<[number, number, number] | null>((best, l) => {
    const o = offLine(l, from[0], from[1]);
    return !best || o[0] < best[0] ? o : best;
  }, null)!;
  const [off, ux, uy] = near;
  const on = (v: number, t: number): Pt => [from[0] + ux * (v - off) - uy * t, from[1] + uy * (v - off) + ux * t];
  const half = 0.45;
  const deep = TUNNEL_WALL + 0.1;
  return { a: on(TUNNEL_WALL / 2, -half), b: on(TUNNEL_WALL / 2, half), threshold: [on(-0.04, half), on(-0.04, -half), on(deep, -half), on(deep, half)] };
}
