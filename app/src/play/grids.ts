import type { PlayController } from './controller';
import type { Interior } from '../gen/protocol';
import { drawnDoorsOf } from '../render/roomShapes';
import { SECTION_N, Sewers } from '../render/Sewers';
import { lavaShorePoints } from '../render/underField';
import type { Ruler } from './channel';
import { isUnderground, locKey, type Token } from './state';
import { BLOCKS, lavaLights, gridDistance, interiorGrid, measure, OPAQUE, rulerLabel, rulerTerrain, SOLID, UNKNOWN, type Eye, type TacticalGrid } from './vision';
import { floorOf } from '../gen/floor';
import { type Place, type Section, gather, interiorPlace, nearest, onFloor, siteOf, snap } from './place';

/** Where a building or site is entered from the surface (world ft): outside a building's
 * front door (else another door to the street, its way up, its middle); a site behind an
 * entrance at the entrance; a keep's deep dungeons at the keep's door. Null while not known
 * (asked for once). */
export function entranceOf(ctl: PlayController, id: string): [number, number] | null {
  const known = ctl.entrances.get(id);
  if (known !== undefined) return known;
  if (id.startsWith('k:')) return entranceOf(ctl, `b:${id.slice(2)}`);
  if (isUnderground(id)) {
    ctl.entrances.set(id, null);
    void ctl.view.gen.place(id).then((p) => {
      if (p) ctl.entrances.set(id, [p.x, p.y]);
    });
    return null;
  }
  const it = ctl.interiors.get(id);
  if (it === undefined) void fetchInterior(ctl, id);
  if (!it) return null;
  const level = it.entry_level;
  const lv = it.levels[level];
  const ground = interiorPlace(it, level, null);
  const door = lv.doors.find((d) => d.kind === 'front') ?? lv.doors.find((d) => d.kind === 'back' || (d.kind === 'arch' && d.rooms.includes(-1)));
  const exit = lv.furniture.find((f) => f.kind === 'exit');
  const at = door ? ground.toWorld(...outsideOf(ctl, it, level, door)) : exit ? ground.toWorld(exit.x + 0.5, exit.y + 0.5) : ground.toWorld(it.nx / 2, it.ny / 2);
  ctl.entrances.set(id, at);
  return at;
}

export async function fetchInterior(ctl: PlayController, id: string): Promise<Interior | null> {
  if (ctl.interiors.has(id)) return ctl.interiors.get(id) ?? null;
  ctl.interiors.set(id, null);
  const it = await ctl.view.gen.interior(id);
  ctl.interiors.set(id, it);
  // (Sight in other places waits for it.)
  ctl.followDirty = true;
  return it;
}

/**
 * Lava's glow as lights (Roadmap 7, 199), where darkness applies: on the surface, those near the eyes (cached per
 * chunk in the battlemap layer; the players' window gets the vision this makes, as the DM's); underground, the
 * level's painted lava (`lavaShorePoints`, kept per level).
 */
export function lavaOf(ctl: PlayController, place: Place, eyes: Eye[], dark: boolean): Eye[] {
  if (!dark || !eyes.length || place.sewers) return [];
  if (place.it) return lavaLights(lavaShorePoints(place.it, place.level), eyes);
  if (place.loc !== 'surface') return [];
  const b = ctl.view.battle;
  if (!b) return [];
  let [i0, j0, i1, j1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const e of eyes) {
    const r = e.range + 16;
    [i0, j0, i1, j1] = [Math.min(i0, e.x - r), Math.min(j0, e.y - r), Math.max(i1, e.x + r), Math.max(j1, e.y + r)];
  }
  if (!Number.isFinite(i0 + j0 + i1 + j1)) return [];
  return lavaLights(b.lavaShore(i0, j0, i1, j1), eyes);
}

/** The tactical grid of the location in view. */
export function gridOf(ctl: PlayController, place: Place | null): TacticalGrid | null {
  if (!place) return null;
  if (place.sewers) return sewerGrid(ctl, place.sewers);
  if (!place.it) return ctl.view.battle?.grid() ?? null;
  return interiorGrid(place.it, place.level, (k) => !ctl.door(place.loc, k).open, (n) => ctl.hazardFound(place.loc, n));
}

/**
 * A city's sewers as one grid of world squares: each section's sewer level from its own plan
 * (sections not loaded stop sight), without the walls the plans draw along sections' shared
 * edges where the tunnel runs on across.
 */
export function sewerGrid(ctl: PlayController, sewers: Sewers): TacticalGrid {
  const N = SECTION_N;
  // The section of the square asked last (most questions are about the same one).
  let [lx, ly] = [NaN, NaN];
  let last: TacticalGrid | null | undefined;
  const section = (i: number, j: number): TacticalGrid | null | undefined => {
    const [sx, sy] = [Math.floor(i / N), Math.floor(j / N)];
    if (sx !== lx || sy !== ly) [lx, ly, last] = [sx, sy, sectionGrid(ctl, sewers, sx, sy)];
    return last;
  };
  const flags = (i: number, j: number) => {
    const g = section(i, j);
    return g === undefined ? UNKNOWN : g === null ? SOLID | OPAQUE | BLOCKS : g.flags(i - lx * N, j - ly * N);
  };
  const floor = (i: number, j: number) => !(flags(i, j) & (SOLID | UNKNOWN));
  return {
    flags,
    elev: () => NaN,
    wallW: (i, j) => {
      if (((i % N) + N) % N === 0) return !(floor(i - 1, j) && floor(i, j));
      const g = section(i, j);
      return !!g && g.wallW(i - lx * N, j - ly * N);
    },
    wallN: (i, j) => {
      if (((j % N) + N) % N === 0) return !(floor(i, j - 1) && floor(i, j));
      const g = section(i, j);
      return !!g && g.wallN(i - lx * N, j - ly * N);
    },
    bounds: null,
    // Whole runs of a row from each section.
    fill: (x0, y0, w, h, out, elev) => {
      elev.fill(NaN);
      const row = new Uint8Array(N);
      const dummy = new Float32Array(N);
      for (let j = 0; j < h; j++) {
        const gj = y0 + j;
        for (let i = 0; i < w; ) {
          const gi = x0 + i;
          const sx = Math.floor(gi / N);
          const run = Math.min(w - i, N - (gi - sx * N));
          const g = sectionGrid(ctl, sewers, sx, Math.floor(gj / N));
          const o = j * w + i;
          if (g === undefined) out.fill(UNKNOWN, o, o + run);
          else if (g === null) out.fill(SOLID | OPAQUE | BLOCKS, o, o + run);
          else {
            g.fill!(gi - sx * N, gj - Math.floor(gj / N) * N, run, 1, row, dummy);
            out.set(row.subarray(0, run), o);
          }
          i += run;
        }
      }
    },
  };
}

/** A sewer section's grid (kept while its plan and the doors stay the same); null where no
 * sewers run, undefined while not loaded. */
export function sectionGrid(ctl: PlayController, sewers: Sewers, sx: number, sy: number): TacticalGrid | null | undefined {
  const it = sewers.interiorAt(sx, sy);
  if (!it) return it;
  const loc = locKey(it.id, it.entry_level);
  const doors = ctl.doorChanges.get(loc) ?? 0;
  const have = ctl.sewerGrids.get(it.id);
  if (have && have.it === it && have.doors === doors) return have.grid;
  const grid = interiorGrid(it, it.entry_level, (k) => !ctl.door(loc, k).open, (n) => ctl.hazardFound(loc, n));
  ctl.sewerGrids.set(it.id, { it, grid, doors });
  if (ctl.sewerGrids.size > 128) ctl.sewerGrids.delete(ctl.sewerGrids.keys().next().value!);
  return grid;
}

/** The building, site or sewer section under a square of a place. */
export function sectionAt(ctl: PlayController, place: Place, gx: number, gy: number): Section | null {
  if (place.sewers) {
    const layer = place.sewers.layerAt(...place.toWorld(gx, gy));
    if (!layer) return null;
    const it = layer.interior;
    return { it, level: it.entry_level, ox: Math.round(it.origin[0] / 5), oy: Math.round(it.origin[1] / 5), doorLoc: locKey(it.id, it.entry_level) };
  }
  return place.it ? { it: place.it, level: place.level, ox: 0, oy: 0, doorLoc: place.loc } : null;
}

export function measureRuler(ctl: PlayController, r: Ruler) {
  return measure(r.a, r.b, ctl.state.grid);
}

/** What the ruler reads: the distance, and (where the ground is known at both ends and it
 * rises or falls a square or more) a short line for that. */
export function rulerText(ctl: PlayController, r: Ruler): string {
  const g = ctl.state.grid;
  const place = ctl.place;
  const here = place?.loc === r.loc ? place : null;
  // Zoomed out: straight-line distance, heights from the map's terrain at the two points.
  const height = (p: [number, number]) => (!here ? null : r.free ? (here.it || here.sewers ? null : ctl.view.tiles?.heightAt(...here.toWorld(p[0], p[1])) ?? null) : ctl.elevationAt(here, p[0], p[1]));
  const [za, zb] = [height(r.a), height(r.b)];
  const [dx, dy] = [r.b[0] - r.a[0], r.b[1] - r.a[1]];
  const dist = r.free ? Math.hypot(dx, dy) : gridDistance(dx, dy, g.measure);
  const label = rulerLabel(dist, za === null || zb === null ? null : zb - za, g);
  const crossed = here && !r.free ? rulerCrossed(ctl, here, r) : '';
  return crossed ? `${label}\n${crossed}` : label;
}

export function rulerCrossed(ctl: PlayController, here: Place, r: Ruler): string {
  if (!here.sewers && !(here.it && isUnderground(here.it.id))) return '';
  const key = `${r.loc}|${here.level}|${r.a}|${r.b}`;
  if (ctl.crossedMemo.key !== key) {
    const grid = ctl.gridOf(here);
    const lv = here.it?.levels[here.level];
    const floor = here.it && lv ? floorOf(lv, here.it.nx, here.it.ny) : null;
    ctl.crossedMemo = { key, text: grid ? rulerTerrain(measure(r.a, r.b, ctl.state.grid).squares, grid, floor) : '' };
  }
  return ctl.crossedMemo.text;
}

/** The height (ft above the sea) of the ground or floor under a square of the place in view:
 * terrain, a wall walk, a building's or site's floor; null where it isn't loaded or there
 * is no floor. */
export function elevationAt(ctl: PlayController, place: Place, i: number, j: number): number | null {
  const [wx, wy] = place.toWorld(i + 0.5, j + 0.5);
  if (place.sewers) return place.sewers.layerAt(wx, wy)?.inspect(wx, wy)?.elevationFt ?? null;
  if (place.it) return place.layer?.inspect(wx, wy)?.elevationFt ?? null;
  return ctl.view.battle?.inspect(wx, wy)?.elevationFt ?? null;
}

/**
 * The DM went from one place to another: the selected tokens that were there come along.
 * Through a way (a door, stairs, a grate, a trapdoor, an entrance clicked on the map) they
 * gather round where it comes out; up or down a floor of the same building (the levels
 * list) each keeps its spot; otherwise they gather at the nearest way in or out. Returns how
 * many came.
 */
export function carry(ctl: PlayController, from: Place, to: Place): number {
  const now = performance.now();
  const way = ctl.view.lastWay && now - ctl.view.lastWay.t < 4000 ? ctl.view.lastWay : null;
  // (A way taken by a double-click: its first press let the selection go.)
  const let0 = ctl.letGo;
  ctl.letGo = null;
  const chosen = !ctl.selection.size && way && let0?.twice && way.t - let0.t < 2000 ? new Set(let0.ids) : ctl.selection;
  const going = [...chosen].map((id) => ctl.state.tokens[id]).filter((t): t is Token => !!t && t.loc === from.loc);
  if (!going.length) return 0;
  const same = siteOf(from.loc) === siteOf(to.loc);
  const grid = ctl.gridOf(to);
  const taken = new Set(Object.values(ctl.state.tokens).filter((t) => t.loc === to.loc && !chosen.has(t.id)).map((t) => `${Math.floor(t.x)},${Math.floor(t.y)}`));
  const place = (t: Token, sq: [number, number]) => {
    const [x, y] = snap(sq[0] + 0.5, sq[1] + 0.5, t.size);
    ctl.dispatch({ t: 'token', token: { ...t, loc: to.loc, x, y } });
  };
  if (same && !way) {
    for (const t of going) {
      const [gx, gy] = to.toGrid(...from.toWorld(t.x, t.y));
      const [sq] = gather(grid, [Math.floor(gx), Math.floor(gy)], 1, taken);
      taken.add(`${sq[0]},${sq[1]}`);
      place(t, sq);
    }
  } else {
    let at: [number, number];
    if (way?.kind === 'site' && ctl.view.lastArrival && now - ctl.view.lastArrival.t < 4000) at = ctl.view.lastArrival.at;
    // (Down into the sewers: by the way in nearest the one taken; an outfall's mouth is out past its tunnel's end.)
    else if (way && to.sewers && from.loc === 'surface') at = nearest(exitsOfSewers(ctl, to.sewers, way.at), way.at) ?? way.at;
    else if (way && (same || !to.it)) at = way.at;
    else if (!to.it && !to.sewers) at = nearest(exitsOf(ctl, from), way?.at ?? [ctl.view.cam.cx, ctl.view.cam.cy]) ?? [ctl.view.cam.cx, ctl.view.cam.cy];
    else at = nearest(entriesOf(ctl, to), way?.at ?? [ctl.view.cam.cx, ctl.view.cam.cy]) ?? way?.at ?? [ctl.view.cam.cx, ctl.view.cam.cy];
    const [gx, gy] = to.toGrid(...at);
    gather(grid, [Math.floor(gx), Math.floor(gy)], going.length, taken).forEach((sq, k) => place(going[k], sq));
  }
  ctl.selection.clear();
  for (const t of going) ctl.selection.add(t.id);
  ctl.onChange();
  return going.length;
}

/** Furniture that is a way to the surface: stairs and ladders up, a sewer's mouth in a bank. */
const WAYS_OUT = new Set(['exit', 'outfall']);

/** Ways in from the street to a place (world ft): its ways up to the surface and its front
 * and back doors (inside them). */
export function entriesOf(ctl: PlayController, to: Place): [number, number][] {
  if (to.sewers) return exitsOfSewers(ctl, to.sewers);
  const it = to.it;
  if (!it) return [];
  const lv = it.levels[to.level];
  const out: [number, number][] = lv.furniture.filter((f) => WAYS_OUT.has(f.kind)).map((f) => to.toWorld(f.x + 0.5, f.y + 0.5));
  for (const d of lv.doors) {
    // (An arch to the outside: a carriage arch, not a gap a cave-in broke between rooms underground.)
    if (d.kind !== 'front' && d.kind !== 'back' && !(d.kind === 'arch' && d.rooms.includes(-1))) continue;
    const [ox, oy] = outsideOf(ctl, it, to.level, d);
    const [mx, my] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
    out.push(to.toWorld(mx * 2 - ox, my * 2 - oy));
  }
  return out;
}

/** Ways out to the street from a place (world ft): its ways up and the street outside its
 * front and back doors. */
export function exitsOf(ctl: PlayController, from: Place): [number, number][] {
  if (from.sewers) return ctl.sewerExits;
  const it = from.it;
  if (!it) return [];
  // Whichever floor the DM left from, the ways out are on the ground floor.
  const level = it.entry_level;
  const lv = it.levels[level];
  const ground = interiorPlace(it, level, null);
  const out: [number, number][] = lv.furniture.filter((f) => WAYS_OUT.has(f.kind)).map((f) => ground.toWorld(f.x + 0.5, f.y + 0.5));
  for (const d of lv.doors) if (d.kind === 'front' || d.kind === 'back' || (d.kind === 'arch' && d.rooms.includes(-1))) out.push(ground.toWorld(...outsideOf(ctl, it, level, d)));
  return out;
}

/** The sewers' ways up to the street in the sections round a point (world ft): the view's middle, unless given. */
export function exitsOfSewers(ctl: PlayController, sewers: Sewers, round: [number, number] = [ctl.view.cam.cx, ctl.view.cam.cy]): [number, number][] {
  const out: [number, number][] = [];
  const [cx, cy] = round;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const layer = sewers.layerAt(cx + dx * 480, cy + dy * 480);
      if (!layer) continue;
      const it = layer.interior;
      for (const f of it.levels[it.entry_level].furniture) if (WAYS_OUT.has(f.kind)) out.push(layer.toWorld(f.x + 0.5, f.y + 0.5));
    }
  }
  return out;
}

/** The middle of the square outside a door in a building's outer wall (grid units). */
export function outsideOf(ctl: PlayController, it: Interior, level: number, d: Interior['levels'][number]['doors'][number]): [number, number] {
  const [mx, my] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
  const [nx, ny] = d.a[0] === d.b[0] ? [1, 0] : [0, 1];
  const s = onFloor(it, level, mx + nx * 0.5, my + ny * 0.5) ? -1 : 1;
  return [mx + nx * 0.5 * s, my + ny * 0.5 * s];
}

// ---------------------------------------------------------------------------------------
// Every frame.

/** The door near a grid point (inside): its square edge's middle, or the door as drawn (on a
 * curved or slanted wall); and the section it is in. */
export function doorAt(ctl: PlayController, place: Place, gx: number, gy: number): { k: number; sec: Section } | null {
  const sec = sectionAt(ctl, place, gx, gy);
  if (!sec) return null;
  const doors = sec.it.levels[sec.level]?.doors ?? [];
  const drawn = sec.it.levels[sec.level] ? drawnDoorsOf(sec.it, sec.level) : null;
  const [x, y] = [gx - sec.ox, gy - sec.oy];
  // (From a point to a segment.)
  const toSeg = (a: [number, number], b: [number, number]) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / Math.max(dx * dx + dy * dy, 1e-9)));
    return Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y);
  };
  let best = -1;
  let bestD = 0.5;
  doors.forEach((d, k) => {
    const m = drawn?.[k];
    const dist = Math.min(Math.hypot((d.a[0] + d.b[0]) / 2 - x, (d.a[1] + d.b[1]) / 2 - y), m?.moved ? toSeg(m.a, m.b) : Infinity);
    if (dist < bestD) [best, bestD] = [k, dist];
  });
  return best >= 0 ? { k: best, sec } : null;
}
