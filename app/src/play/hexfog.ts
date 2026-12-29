import type { PlayController } from './controller';
import type { Feature } from '../gen/protocol';
import { hexAt, hexKey, hexRing, parseHexKey, type HexSeen } from '../render/hex';
import { FOG_N, revealed, settingsOf, sightOf, type LocSettings, roleOf, type Token } from './state';
import { bitAt } from './vision';
import { AREA_KINDS, POI_KINDS, type Place } from './place';
import { HEX_STROKE_MAX } from './defs';
import * as grids from './grids';

/** Every hex on the map explored, or none. */
export function hexAll(ctl: PlayController, reveal: boolean) {
  const { hexAll, hexSeen } = ctl.state;
  const seen = [...hexSeen];
  ctl.dispatch({ t: 'hexset', all: reveal });
  if (reveal || (!hexAll && !seen.length)) return;
  ctl.onUndoable('Hexes hidden', () => {
    if (hexAll) {
      ctl.dispatch({ t: 'hexset', all: true });
      if (seen.length) ctl.dispatch({ t: 'hexes', reveal: [], hide: seen });
    } else ctl.dispatch({ t: 'hexes', reveal: seen, hide: [] });
  });
}

/** The hexes as the play state has them now: drawn anew (and the players' labels asked again). */
export function hexesChanged(ctl: PlayController) {
  ctl.hexHides.clear();
  showHexes(ctl);
}

/** The view's hexes: the players' lines and crawl as the DM sets them (play on), the DM's
 * hatch over what the players haven't explored (with the stroke under way), and the DM's
 * lines while the players have them. */
export function showHexes(ctl: PlayController) {
  const crawl = ctl.on && ctl.state.hexMode === 'crawl';
  const base = ctl.hexSeen;
  const st = ctl.hexStroke;
  const shown: HexSeen = !st
    ? base
    : {
        all: base.all,
        explored: (k) => (st.keys.has(k) ? st.reveal : base.explored(k)),
        *marks() {
          yield* base.marks();
          yield* st.keys;
        },
      };
  ctl.hexShown = shown;
  const lines = ctl.on && ctl.state.hexMode !== 'off';
  if (ctl.role === 'player') {
    ctl.view.setHexGrid(ctl.view.hexGrid, lines);
    ctl.view.setHexCrawl(crawl ? 1 : 0, shown);
  } else {
    ctl.view.setHexPlay(lines);
    ctl.view.setHexCrawl(crawl ? 2 : 0, shown);
  }
}

/** Players' window, crawling: whether a world point (ft) is in a hex not explored. */
export function unexplored(ctl: PlayController, x: number, y: number): boolean {
  if (!ctl.on || ctl.state.hexMode !== 'crawl') return false;
  const [c, r] = hexAt(ctl.hexFrame, x, y);
  return !ctl.hexShown.explored(hexKey(c, r));
}

/** PCs on the surface moved or came there (DM, crawling): the hexes they stand in are
 * explored, and those they went through since the last (`path`), with the six round each if
 * the DM said so (one op). */
export function partyExplores(ctl: PlayController, ts: Token[], path = true) {
  const s = ctl.state;
  if (ctl.role !== 'dm' || s.hexMode !== 'crawl') return;
  const f = ctl.hexFrame;
  const add = new Set<string>();
  const passed = new Set<string>();
  const take = (x: number, y: number) => {
    const [c, r] = hexAt(f, x, y);
    if (passed.has(hexKey(c, r))) return;
    passed.add(hexKey(c, r));
    for (const [a, b] of [[c, r], ...(s.hexRing ? hexRing(f, c, r) : [])]) if (!ctl.hexSeen.explored(hexKey(a, b))) add.add(hexKey(a, b));
  };
  for (const t of ts) {
    if (t.loc !== 'surface' || t.kind !== 'character' || t.hidden || roleOf(t) !== 'pc') {
      ctl.trail.delete(t.id);
      continue;
    }
    const [x1, y1] = [t.x * 5, t.y * 5];
    const from = path ? ctl.trail.get(t.id) : undefined;
    ctl.trail.set(t.id, [x1, y1]);
    if (!from) take(x1, y1);
    else {
      // (As the hex brush: a few points a hex along the way.)
      const n = Math.min(4096, Math.max(1, Math.ceil(Math.hypot(x1 - from[0], y1 - from[1]) / (f.s / 4))));
      for (let k = 0; k <= n; k++) take(from[0] + ((x1 - from[0]) * k) / n, from[1] + ((y1 - from[1]) * k) / n);
    }
  }
  if (add.size) ctl.dispatch({ t: 'hexes', reveal: [...add], hide: [] });
}

/** The hex stroke takes in the hexes from the last point to (x, y) (world ft). */
export function paintHexes(ctl: PlayController, x0: number, y0: number, x1: number, y1: number) {
  const st = ctl.hexStroke;
  if (!st) return;
  const f = ctl.hexFrame;
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (f.s / 4)));
  let keys = st.keys;
  for (let k = 0; k <= n; k++) {
    const [c, r] = hexAt(f, x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n);
    keys.add(hexKey(c, r));
    // (A long stroke goes as several ops, none too big.)
    if (keys.size >= HEX_STROKE_MAX) {
      endHexStroke(ctl);
      ctl.hexStroke = { reveal: st.reveal, keys: (keys = new Set()) };
    }
  }
  showHexes(ctl);
}

/** The stroke ended: one op for the hexes it changed. */
export function endHexStroke(ctl: PlayController) {
  const st = ctl.hexStroke;
  ctl.hexStroke = null;
  if (!st) return;
  const keys = [...st.keys].filter((k) => parseHexKey(k) && ctl.hexSeen.explored(k) !== st.reveal);
  if (keys.length) ctl.dispatch(st.reveal ? { t: 'hexes', reveal: keys, hide: [] } : { t: 'hexes', reveal: [], hide: keys });
  else showHexes(ctl);
}

/**
 * Players' window: labels of businesses and places of interest show only while the DM shows
 * place pins, and then only where the players can see (in sight with line of sight on; else
 * revealed under fog; else anywhere). A site reached from inside a building never: its mark would
 * give it away on the roof.
 */
export function conceal(ctl: PlayController, f: Feature, path?: [number, number][], area = false): boolean {
  if (f.secret && !ctl.secretShown(f)) return true;
  if (ctl.view.isBeneath(f.id)) return true;
  if (ctl.on && ctl.state.hexMode === 'crawl' && hexHidden(ctl, f, path, area)) return true;
  if (!POI_KINDS.has(f.kind) && !f.id.startsWith('c:')) return false;
  if (!ctl.dmPlaces) return true;
  if (!ctl.on) return false;
  const surface = settingsOf(ctl.state, 'surface');
  const sight = sightOf(surface);
  if (!sight && !surface.fog) return false;
  // A building's pin is at its middle, which sight never reaches (walls stop it): any
  // square of the building or just round it will do.
  const size = ctl.view.labels?.placeHit(f.id)?.size_ft ?? 20;
  const r = Math.min(8, Math.max(1, size / 10 + 1));
  const [ci, cj] = [f.x / 5, f.y / 5];
  const surfaceVision = ctl.visionOf('surface');
  const known = (i: number, j: number) => (sight ? !!surfaceVision && bitAt(surfaceVision, i, j) : revealed(ctl.state, 'surface', i, j));
  for (let j = Math.floor(cj - r); j <= Math.floor(cj + r); j++) {
    for (let i = Math.floor(ci - r); i <= Math.floor(ci + r); i++) {
      if ((i + 0.5 - ci) ** 2 + (j + 0.5 - cj) ** 2 <= r * r && known(i, j)) return false;
    }
  }
  return true;
}

/** Players' window, crawling: a label reaching into a hex not explored: its anchor's hex, or
 * for a curved label points along its line, for an area's (a region, a range, a sea) points
 * across its extent. Kept per feature until the hexes change. */
export function hexHidden(ctl: PlayController, f: Feature, path?: [number, number][], area = false): boolean {
  let hide = ctl.hexHides.get(f.id);
  if (hide === undefined) {
    const fr = ctl.hexFrame;
    const out = (x: number, y: number) => {
      const [c, r] = hexAt(fr, x, y);
      return !ctl.hexShown.explored(hexKey(c, r));
    };
    hide = out(f.x, f.y);
    if (!hide && path && path.length > 1) {
      // (Evenly along the line, by length.)
      let len = 0;
      for (let k = 1; k < path.length; k++) len += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]);
      // (Every third of a hex, so a lone hex the line crosses is caught; asked once per change.)
      const n = Math.min(240, Math.max(4, Math.ceil(len / (fr.s / 3))));
      let [k, done] = [1, 0];
      for (let i = 0; i <= n && !hide; i++) {
        const want = (len * i) / n;
        for (;;) {
          const seg = Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]);
          if (done + seg >= want || k === path.length - 1) {
            const t = seg > 0 ? Math.min(1, (want - done) / seg) : 0;
            hide = out(path[k - 1][0] + (path[k][0] - path[k - 1][0]) * t, path[k - 1][1] + (path[k][1] - path[k - 1][1]) * t);
            break;
          }
          done += seg;
          k++;
        }
      }
    } else if (!hide && area && AREA_KINDS.has(f.kind) && f.extent_ft > fr.s * 0.3) {
      // (A lattice along its direction and a little across it, every third of a hex.)
      const [ux, uy] = [Math.cos(f.angle), Math.sin(f.angle)];
      const e = f.extent_ft;
      const na = Math.min(40, Math.max(4, Math.ceil(e / (fr.s / 3))));
      const nb = Math.min(12, Math.max(2, Math.ceil((0.4 * e) / (fr.s / 3))));
      for (let i = 0; i <= na && !hide; i++) {
        const a = i / na - 0.5;
        for (let j = 0; j <= nb && !hide; j++) {
          const b = (j / nb - 0.5) * 0.4;
          hide = out(f.x + (ux * a - uy * b) * e, f.y + (uy * a + ux * b) * e);
        }
      }
    }
    ctl.hexHides.set(f.id, hide);
  }
  return hide;
}

// ---------------------------------------------------------------------------------------
// The player window's side.

/** Reveal every square of the level in view (inside only), or forget all that is known
 * here. */
export function fogAll(ctl: PlayController, reveal: boolean) {
  const place = ctl.place;
  if (!place) return;
  if (!reveal) {
    const loc = place.loc;
    // (The known squares kept, to give back.)
    const known = Object.entries(ctl.state.fog[loc] ?? {}).map(([k, c]) => [k, c.map((v) => (v ? 1 : 0))] as const);
    ctl.dispatch({ t: 'fogreset', loc });
    if (!known.length) return;
    ctl.onUndoable('Fog is back here', () => {
      for (const [k, bits] of known) {
        const [cx, cy] = k.split(',').map(Number);
        ctl.dispatch({ t: 'fogbits', loc, reveal: true, x0: cx * FOG_N, y0: cy * FOG_N, w: FOG_N, h: FOG_N, bits });
      }
    });
    return;
  }
  // (In the sewers, the section in the middle of the view.)
  const sec = grids.sectionAt(ctl, place, ...place.toGrid(ctl.view.cam.cx, ctl.view.cam.cy));
  if (!sec) return;
  const { nx, ny } = sec.it;
  ctl.dispatch({ t: 'fogbits', loc: place.loc, reveal, x0: sec.ox, y0: sec.oy, w: nx, h: ny, bits: new Uint8Array(nx * ny).fill(1) });
}

/** Reveal or hide the room under a point, with its walls (in the sewers, within its section). */
export function fogRoom(ctl: PlayController, place: Place, gx: number, gy: number, reveal: boolean) {
  const sec = grids.sectionAt(ctl, place, gx, gy);
  if (!sec) return;
  const { it, ox, oy } = sec;
  const lv = it.levels[sec.level];
  const { nx, ny } = it;
  const [i, j] = [Math.floor(gx) - ox, Math.floor(gy) - oy];
  if (i < 0 || j < 0 || i >= nx || j >= ny) return;
  const room = lv.cells[j * nx + i];
  if (room < 0) return;
  // (A building's with a ring of squares round its grid: its walls as drawn can stand beyond it.)
  const m = place.it ? 1 : 0;
  const [w, h] = [nx + 2 * m, ny + 2 * m];
  const cell = (a: number, b: number) => (a >= 0 && b >= 0 && a < nx && b < ny ? lv.cells[b * nx + a] : -1);
  const bits = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) {
    const [a, b] = [(k % w) - m, Math.floor(k / w) - m];
    if (cell(a, b) === room) {
      bits[k] = 1;
      continue;
    }
    if (cell(a, b) >= 0 || !reveal) continue;
    // Rock or outside next to the room: its wall.
    for (let dy = -1; dy <= 1 && !bits[k]; dy++) for (let dx = -1; dx <= 1; dx++) if (cell(a + dx, b + dy) === room) bits[k] = 1;
  }
  ctl.dispatch({ t: 'fogbits', loc: place.loc, reveal, x0: ox - m, y0: oy - m, w, h, bits });
}

// ---------------------------------------------------------------------------------------
// Taking tokens along.

/** A fog brush stroke where fog is off turns it on there (as the Vision switch does), with a
 * notice that takes it back (`onFogOn`). */
export function fogOnAtStroke(ctl: PlayController, loc: string) {
  if (settingsOf(ctl.state, loc).fog) return;
  setSettingsAt(ctl, loc, { fog: true });
  ctl.onFogOn(() => setSettingsAt(ctl, loc, { fog: false }));
}

/** Every field is kept (a look or sight the same as the default too, so a later default can't
 * change what the GM chose). */
export function setSettingsAt(ctl: PlayController, loc: string, patch: Partial<LocSettings>) {
  const settings: LocSettings = { ...settingsOf(ctl.state, loc), ...patch };
  ctl.dispatch({ t: 'loc', loc, settings });
}
