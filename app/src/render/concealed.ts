// What the players' window draws of a sewer section: the places only reached through hidden doors they haven't found
// are left as plain rock (the passage behind the door, and the rooms past it). Drawing only: play itself (sight, steps,
// doors) goes by the section's true plan.
import type { Interior, InteriorLevel } from '../gen/protocol';
import { LINE_ROOM } from './hiddenWays';
import { doorSquares } from './roomGeom';

export interface Concealed {
  /** The section as the players see it: the plan itself while nothing is hidden. */
  shown: Interior;
  /** The squares left as rock (1); null for none. */
  hidden: Uint8Array | null;
}

/** Edges that stop a step: bit 1 a square's west, 2 its north; and the hidden doors among them. */
interface Edges {
  shut: Uint8Array;
  secret: { door: number; at: number; bit: number }[];
}
const edgesOf = new WeakMap<InteriorLevel, Edges>();
const made = new WeakMap<Interior, Concealed & { key: string }>();

function edges(lv: InteriorLevel, nx: number, ny: number): Edges {
  let out = edgesOf.get(lv);
  if (out) return out;
  const shut = new Uint8Array(nx * ny);
  const mark = (x: number, y: number, bit: number) => {
    if (x < nx && y < ny) shut[y * nx + x] |= bit;
  };
  for (const { a, b } of lv.walls) {
    const [x0, y0, x1, y1] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    if (x0 === x1) for (let y = y0; y < y1; y++) mark(x0, y, 1);
    else for (let x = x0; x < x1; x++) mark(x, y0, 2);
  }
  const secret = lv.doors.flatMap((d, door) => {
    if (d.kind !== 'secret') return [];
    const [, [x, y]] = doorSquares(d);
    return [{ door, at: y * nx + x, bit: d.a[0] === d.b[0] ? 1 : 2 }];
  });
  // (Any other door is a way through, whatever wall it is set in.)
  for (const d of lv.doors) {
    const [, [x, y]] = doorSquares(d);
    if (x < nx && y < ny) shut[y * nx + x] &= ~(d.a[0] === d.b[0] ? 1 : 2);
  }
  edgesOf.set(lv, (out = { shut, secret }));
  return out;
}

/** The squares reached on foot from `from`. */
function reached(lv: InteriorLevel, nx: number, ny: number, shut: Uint8Array, from: number[]): Uint8Array {
  const seen = new Uint8Array(nx * ny);
  const todo = from.filter((k) => lv.cells[k] >= 0);
  for (const k of todo) seen[k] = 1;
  const step = (k: number) => {
    if (lv.cells[k] < 0 || seen[k]) return;
    seen[k] = 1;
    todo.push(k);
  };
  for (let n = 0; n < todo.length; n++) {
    const k = todo[n];
    const i = k % nx;
    if (i > 0 && !(shut[k] & 1)) step(k - 1);
    if (k >= nx && !(shut[k] & 2)) step(k - nx);
    if (i + 1 < nx && !(shut[k + 1] & 1)) step(k + 1);
    if (k + nx < nx * ny && !(shut[k + nx] & 2)) step(k + nx);
  }
  return seen;
}

/** Section `it` as the players see it: `found` says whether they know hidden door `k`, `party` the squares their
 * characters stand on (what they stand in is shown, and stays so: `entered`, squares by section). */
export function concealed(it: Interior, found: (k: number) => boolean, party: [number, number][], entered: Map<string, Set<number>>): Concealed {
  const level = it.entry_level;
  const lv = it.levels[level];
  const { nx, ny } = it;
  const whole: Concealed = { shown: it, hidden: null };
  if (!lv?.doors.some((d) => d.kind === 'secret')) return whole;
  const e = edges(lv, nx, ny);
  const unfound = e.secret.filter((s) => !found(s.door));
  if (!unfound.length) return whole;
  const shut = e.shut.slice();
  for (const s of unfound) shut[s.at] |= s.bit;
  const known = entered.get(it.id) ?? new Set<number>();
  let from = [...known];
  for (let k = 0; k < nx * ny; k++) if (lv.rooms[lv.cells[k]]?.kind === LINE_ROOM) from.push(k);
  let now = reached(lv, nx, ny, shut, from);
  // Characters in a place the found doors don't lead to (down a cellar's ladder, up from a deeper site): they know it.
  const stands = party.map(([x, y]) => [Math.floor(x), Math.floor(y)]).filter(([i, j]) => i >= 0 && j >= 0 && i < nx && j < ny).map(([i, j]) => j * nx + i);
  const inside = stands.filter((k) => lv.cells[k] >= 0 && !now[k]);
  if (inside.length) {
    const round = reached(lv, nx, ny, shut, inside);
    for (let k = 0; k < nx * ny; k++) if (round[k]) known.add(k);
    entered.set(it.id, known);
    from = [...from, ...known];
    now = reached(lv, nx, ny, shut, from);
  }
  const key = unfound.map((s) => s.door).join() + '|' + [...known].join();
  const hit = made.get(it);
  if (hit?.key === key) return hit;
  // (Only what the hidden doors cut off: a place cut off for another reason stays.)
  const all = reached(lv, nx, ny, e.shut, from);
  const hidden = all.map((v, k) => (v && !now[k] ? 1 : 0));
  const out = hidden.includes(1) ? { key, hidden, shown: { ...it, levels: it.levels.map((l, li) => (li === level ? without(l, hidden, nx, ny) : l)) } } : { key, ...whole };
  made.set(it, out);
  return out;
}

/** Level `lv` with its `hidden` squares rock. Rooms and doors keep their places in the lists (they go by index). */
function without(lv: InteriorLevel, hidden: Uint8Array, nx: number, ny: number): InteriorLevel {
  const gone = (x: number, y: number) => x >= 0 && y >= 0 && x < nx && y < ny && hidden[y * nx + x] === 1;
  const cells = lv.cells.map((r, k) => (hidden[k] ? -1 : r));
  const left = new Set(cells);
  return {
    ...lv,
    cells,
    rooms: lv.rooms.map((r, ri) => (left.has(ri) ? r : { ...r, shape: undefined })),
    walls: lv.walls.flatMap((w) => {
      const n = Math.round(Math.abs(w.b[0] - w.a[0]) + Math.abs(w.b[1] - w.a[1]));
      const [dx, dy] = [Math.sign(w.b[0] - w.a[0]), Math.sign(w.b[1] - w.a[1])];
      const parts = Array.from({ length: n }, (_, t) => ({ ...w, a: [w.a[0] + dx * t, w.a[1] + dy * t] as [number, number], b: [w.a[0] + dx * (t + 1), w.a[1] + dy * (t + 1)] as [number, number] }));
      const kept = parts.filter((p) => !doorSquares(p).some(([x, y]) => gone(x, y)));
      return kept.length === n ? [w] : kept;
    }),
    // (An arch is drawn as nothing at all.)
    doors: lv.doors.map((d) => (doorSquares(d).some(([x, y]) => gone(x, y)) ? { ...d, kind: 'arch', lock: undefined } : d)),
    furniture: lv.furniture.filter((f) => !gone(f.x, f.y)),
    links: lv.links?.filter((l) => !gone(l.x, l.y)),
  };
}
