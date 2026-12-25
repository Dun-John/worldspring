// Feature labels, cartographic style: each kind has its own lettering (spaced caps for
// continents, oceans and ranges; italics for water and regions), a zoom band (a label shows
// while its feature's on-screen size is within range), rotation along the feature, and
// priority. Layout is greedy collision avoidance, highest priority first. Town districts
// arrive later (once a layout exists) and are lettered along a curved baseline.
import { Container, Graphics, RenderTexture, Text, TextStyle, type TextStyleOptions, type Renderer } from 'pixi.js';
import type { DistrictLabel, Feature, Hit, NamedPlaces } from '../gen/protocol';
import { buildingName } from '../ui/gazetteer';
import type { Camera } from './camera';

interface KindStyle {
  size: number;
  fill: string;
  spacing: number;
  upper?: boolean;
  italic?: boolean;
  bold?: boolean;
  symbol?: string;
  /** Show while the feature's extent in screen px is within [minPx, maxPx]. */
  minPx: number;
  maxPx: number;
  prio: number;
  rotate?: boolean;
  /** The symbol marks the exact spot (settlements, sites); the name trails to its right. */
  pin?: boolean;
  /** A business pin: a coloured disc with a white symbol on the spot, the name beside it. */
  badge?: { color: string; glyph: string };
  /** Cities and up: the symbol always shows (other labels keep off it), the name beside it,
   * right or left, where it fits. */
  keep?: boolean;
  /** Shown only once renamed by hand (a town's gates). */
  renamed?: boolean;
}

type BuildingHit = Extract<Hit, { kind: 'building' }>;

/** Business pins by catalog category (`worldgen::town::catalog`): disc colour, symbol, and
 * how early they show (on-screen px of a 60-ft extent) and win space. */
const PLACE: Record<string, [string, string, number, number]> = {
  'food & lodging': ['#b45309', '⌂', 30, 20],
  'faith & death': ['#6b21a8', '✝', 19, 28],
  'civic & military': ['#1e3a8a', '⚑', 15, 27],
  'arms & gear': ['#475569', '⚔', 45, 18],
  'magic & knowledge': ['#0e7490', '✦', 34, 20.5],
  'luxury & finance': ['#a16207', '◆', 45, 18],
  'crafts & transport': ['#7c4a21', '⚒', 55, 16],
  'guilds & underworld': ['#3f3f46', '♣', 55, 16],
  'entertainment & oddities': ['#be185d', '♪', 34, 20.5],
};
/** Their names' ink where the disc's colour is too light to read over roofs. */
const PLACE_INK: Record<string, string> = {
  'food & lodging': '#7c2d12',
  'faith & death': '#4c1d78',
  'magic & knowledge': '#134e5e',
  'luxury & finance': '#6b4708',
  'arms & gear': '#334155',
  'crafts & transport': '#5a3416',
  'entertainment & oddities': '#86123f',
};
const PLACE_EXTENT_FT = 60;
/** What a place is counts before its category: when it shows (as `PLACE`'s) and what it wins over. A town's
 * landmarks come first, then its temples; an inn before a baker; the everyday trades last. */
const PLACE_RANK: [RegExp, number, number][] = [
  [/^(town hall|castle|palace)$/i, 4, 50],
  [/^(temple|monastery)$/i, 7, 39],
  [/^(arcane academy|library|arena|bards' college|theater)$/i, 15, 29],
  [/^(gatehouse|courthouse|prison|customs house|harbor master|lighthouse|barracks|observatory)$/i, 13, 28],
  [/^inn$/i, 15, 24],
  [/^(tavern|fine dining)$/i, 22, 22],
  [/^(blacksmith|general store|jeweler|bank & moneychanger)$/i, 38, 19],
];
/** Ordinary pins (inns, shops) keep a distance from each other until close, so they come a few at a time;
 * at this priority and up a pin always may. */
const LANDMARK_PRIO = 27;
/** From this priority a business pin shows its disc alone where its name has no room. */
const DISC_ALONE_PRIO = 27;

/** From how close (px per ft) a settlement's own name is gone: it would lie across its streets, whose
 * districts and squares are named by then (the breadcrumbs still say it). */
const AMID_PPF: Record<string, number> = { metropolis: 0.15, city: 0.15, town: 0.2, village: 0.4 };

/** Land whose name slides toward the view, by up to this share of its extent, when its middle is off it. */
const SLIDES = /^(range|forest|jungle|taiga|desert|swamp|plains|tundra|glacier|blight|ashlands|region)$/;
const SLIDE_SHARE = 0.35;
/** How far above its own priority a name already on the map is placed. */
const STAY_PRIO = 8;
/** The steepest a river's or a lake's name slants (radians): steeper is slow to read. */
const MAX_SLANT = 0.61;

const INK = '#3b2f25';
const WATER = '#1f4a68';
const LAND = '#333a1c';

/** Land upright, water in italics: side by side on dark ground their inks alone don't tell them apart. */
const REGION: KindStyle = { size: 14, fill: LAND, spacing: 3, minPx: 90, maxPx: 16000, prio: 40, rotate: true };

/** Half the width of a named road's line on screen (px), for lettering it beside the line. */
const ROAD_HALF_PX = 2;

const STYLES: Record<string, KindStyle> = {
  continent: { size: 28, fill: INK, spacing: 12, upper: true, bold: true, minPx: 300, maxPx: 4000, prio: 100, rotate: true },
  ocean: { size: 20, fill: WATER, spacing: 9, upper: true, italic: true, minPx: 200, maxPx: 1e9, prio: 95 },
  sea: { size: 16, fill: WATER, spacing: 6, upper: true, italic: true, minPx: 120, maxPx: 3000, prio: 85 },
  range: { size: 13, fill: '#5a4330', spacing: 5, upper: true, minPx: 70, maxPx: 4500, prio: 75, rotate: true },
  volcano: { size: 11, fill: '#8a2a1a', spacing: 0, symbol: '▲', minPx: 18, maxPx: 1e9, prio: 70 },
  peak: { size: 12, fill: INK, spacing: 0, symbol: '▲', minPx: 45, maxPx: 1e9, prio: 60 },
  bay: { size: 13, fill: WATER, spacing: 2, italic: true, minPx: 50, maxPx: 4000, prio: 58 },
  lake: { size: 12, fill: WATER, spacing: 1, italic: true, minPx: 28, maxPx: 4000, prio: 55, rotate: true },
  salt_lake: { size: 12, fill: WATER, spacing: 1, italic: true, minPx: 28, maxPx: 4000, prio: 54, rotate: true },
  salt_flat: { size: 11, fill: '#6b5b45', spacing: 1, italic: true, minPx: 28, maxPx: 4000, prio: 50 },
  island: { size: 12, fill: INK, spacing: 1, minPx: 24, maxPx: 4000, prio: 52 },
  pass: { size: 12, fill: INK, spacing: 0, symbol: '≍', minPx: 40, maxPx: 1e9, prio: 35 },
  waterfall: { size: 11, fill: WATER, spacing: 0, italic: true, symbol: '≋', minPx: 60, maxPx: 1e9, prio: 33 },
  river: { size: 13, fill: WATER, spacing: 1, italic: true, minPx: 300, maxPx: 1e9, prio: 30, rotate: true },
  road: { size: 10, fill: '#6b3a24', spacing: 1, italic: true, minPx: 220, maxPx: 1e9, prio: 29, rotate: true },
  /** A wall someone named, along its line (Roadmap 6 P7). */
  wall_line: { size: 11, fill: '#3e4c5e', spacing: 3, upper: true, minPx: 160, maxPx: 1e9, prio: 31, rotate: true },
  metropolis: { size: 16, fill: INK, spacing: 3, upper: true, bold: true, symbol: '◉', minPx: 16, maxPx: 1e9, prio: 98, pin: true, keep: true },
  city: { size: 14, fill: INK, spacing: 2, upper: true, bold: true, symbol: '●', minPx: 18, maxPx: 1e9, prio: 90, pin: true, keep: true },
  town: { bold: true, size: 14, fill: INK, spacing: 1, symbol: '●', minPx: 36, maxPx: 1e9, prio: 72, pin: true },
  village: { size: 12, fill: INK, spacing: 0, symbol: '•', minPx: 48, maxPx: 1e9, prio: 45, pin: true },
  waystation: { size: 12, fill: '#5a4330', spacing: 0, italic: true, symbol: '⌂', minPx: 60, maxPx: 1e9, prio: 32, pin: true },
  ruin: { size: 12, fill: '#452416', spacing: 0, italic: true, symbol: '✕', minPx: 60, maxPx: 1e9, prio: 31, pin: true },
  tower: { size: 12, fill: '#4b3a6b', spacing: 0, italic: true, symbol: '♜', minPx: 60, maxPx: 1e9, prio: 34, pin: true },
  cave: { size: 12, fill: '#4a4038', spacing: 0, italic: true, symbol: '◗', minPx: 60, maxPx: 1e9, prio: 30, pin: true },
  mine: { size: 12, fill: '#4a4038', spacing: 0, italic: true, symbol: '⚒', minPx: 60, maxPx: 1e9, prio: 30, pin: true },
  lava_tube: { size: 12, fill: '#7a3418', spacing: 0, italic: true, symbol: '◗', minPx: 60, maxPx: 1e9, prio: 30, pin: true },
  hag_hut: { size: 12, fill: '#3f5236', spacing: 0, italic: true, symbol: '⌂', minPx: 60, maxPx: 1e9, prio: 30, pin: true },
  druid_grove: { size: 12, fill: '#2f5a2a', spacing: 0, italic: true, symbol: '❦', minPx: 60, maxPx: 1e9, prio: 30, pin: true },
  hideout: { size: 12, fill: '#6a3a28', spacing: 0, italic: true, symbol: '⚔', minPx: 60, maxPx: 1e9, prio: 30, pin: true },
  mausoleum: { size: 12, fill: '#4a4652', spacing: 0, italic: true, symbol: '✝', minPx: 60, maxPx: 1e9, prio: 30, pin: true },
  monastery: { size: 12, fill: '#3d3020', spacing: 0, italic: true, symbol: '⛪', minPx: 60, maxPx: 1e9, prio: 30, pin: true },
  hermitage: { size: 12, fill: '#4f5a3a', spacing: 0, italic: true, symbol: '⌂', minPx: 60, maxPx: 1e9, prio: 30, pin: true },
  entrance: { size: 12, fill: '#4a4038', spacing: 0, italic: true, symbol: '▼', minPx: 60, maxPx: 1e9, prio: 30, pin: true },
  camp: { size: 12, fill: '#5a4330', spacing: 0, italic: true, symbol: '▲', minPx: 60, maxPx: 1e9, prio: 30, pin: true },
  building: { size: 12, fill: '#5a4330', spacing: 0, italic: true, symbol: '■', minPx: 60, maxPx: 6000, prio: 29, pin: true },
  /** A plot drawn by hand, named: across its middle, as a district's name. */
  plot: { size: 11, fill: '#6b3f2a', spacing: 2, upper: true, minPx: 60, maxPx: 4000, prio: 26 },
  forest: REGION,
  jungle: REGION,
  taiga: REGION,
  desert: { ...REGION, fill: '#6b5231' },
  swamp: { ...REGION, minPx: 40 },
  plains: { ...REGION, fill: '#5d5a2e' },
  tundra: { ...REGION, fill: '#56574a' },
  glacier: { ...REGION, fill: '#4f6470' },
  blight: { ...REGION, fill: '#4e4452' },
  ashlands: { ...REGION, fill: '#4f4c48' },
  region: { ...REGION, fill: '#4e4038' },
  district: { bold: true, size: 14, fill: '#4a2414', spacing: 2, upper: true, minPx: 160, maxPx: 3200, prio: 38 },
  plateau: { size: 11, fill: '#5a4330', spacing: 1, italic: true, minPx: 60, maxPx: 6000, prio: 22 },
};

/** A town's squares, parks, cemeteries and gates (`town::places`): as districts, smaller, nearer. */
const TOWN_PLACE: Record<string, KindStyle> = {
  square: { size: 14, fill: '#4a2a1a', spacing: 0, italic: true, bold: true, minPx: 40, maxPx: 2400, prio: 45 },
  park: { size: 12, fill: '#2f4a1e', spacing: 0, italic: true, minPx: 110, maxPx: 2400, prio: 34 },
  cemetery: { size: 12, fill: '#2f4a1e', spacing: 0, italic: true, minPx: 110, maxPx: 2400, prio: 33 },
  gate: { size: 11, fill: '#5a4330', spacing: 1, italic: true, minPx: 110, maxPx: 2400, prio: 22, renamed: true },
};

/** A curved label's halo (px), round each letter. */
const STROKE_W = 3;

const FONT = ['Palatino Linotype', 'Book Antiqua', 'Palatino', 'Georgia', 'serif'];

type Box = [number, number, number, number];

/** Placed label boxes (screen px) in a coarse grid, so testing a new label against them looks
 * only at its neighbours (hundreds of labels at town zoom with Places on). */
class Boxes {
  private readonly cells = new Map<number, Box[]>();
  private static readonly CELL = 96;

  private each(b: Box, fn: (list: Box[] | undefined, key: number) => boolean | void): boolean {
    const c = Boxes.CELL;
    const [i0, j0, i1, j1] = [Math.floor(b[0] / c), Math.floor(b[1] / c), Math.floor(b[2] / c), Math.floor(b[3] / c)];
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const key = (j + 512) * 2048 + (i + 512);
        if (fn(this.cells.get(key), key)) return true;
      }
    }
    return false;
  }

  /** Whether the box overlaps one already placed. */
  hits(b: Box): boolean {
    return this.each(b, (list) => !!list && list.some((o) => o[0] < b[2] && b[0] < o[2] && o[1] < b[3] && b[1] < o[3]));
  }

  add(b: Box) {
    this.each(b, (list, key) => {
      if (list) list.push(b);
      else this.cells.set(key, [b]);
    });
  }
}

/** One `TextStyle` for all labels set alike: Pixi keeps one texture per text and style object, so the same
 * letter in another ward's name is drawn and uploaded once (an upload can hold a frame 30-110 ms). */
const sharedStyles = new Map<string, TextStyle>();
function shared(opts: TextStyleOptions): TextStyle {
  const key = JSON.stringify(opts);
  let st = sharedStyles.get(key);
  if (!st) sharedStyles.set(key, (st = new TextStyle(opts)));
  return st;
}

/** A business pin's disc radius (px). */
const BADGE_R = 8;

interface Placed {
  f: Feature;
  /** The generated name (renames can be undone). */
  orig: string;
  style: KindStyle;
  text: Container | null;
  /** Half the text's size (px), measured once: measuring text is not free. */
  half?: [number, number];
  /** Curved labels: the baseline (world ft) and one text per letter, placed along it. */
  path?: [number, number][];
  glyphs?: Container | null;
  /** Baseline length (ft). */
  pathLen?: number;
  /** A named road's line: lettered upright whichever way it runs, each letter turned to the
   * road over its own width (not to the line's every bend). */
  road?: boolean;
  /** A road's line reversed, and arc lengths along both (made when first needed). */
  rpath?: [number, number][];
  cum?: number[];
  rcum?: number[];
  /** Letter widths (px), measured once: measuring text is not free. */
  glyphW?: number[];
  /** Letter positions (world ft) and angles from the last layout, for panning. */
  at?: [number, number, number][];
  /** `keep` styles: the symbol on its own (the name in `text`), and the name's offset from
   * the spot (px) in the last layout. */
  dot?: Text | null;
  /** Index of the side the name is on (0 right, 1 left, 2 below, 3 above). */
  side?: number;
  ox?: number;
  oy?: number;
}

/** Point and tangent angle at arc length `s` along a polyline. */
function along(path: [number, number][], s: number): [number, number, number] {
  for (let k = 1; k < path.length; k++) {
    const [ax, ay] = path[k - 1];
    const [bx, by] = path[k];
    const l = Math.hypot(bx - ax, by - ay);
    if (s <= l || k === path.length - 1) {
      const t = l > 0 ? Math.min(1, Math.max(0, s / l)) : 0;
      return [ax + (bx - ax) * t, ay + (by - ay) * t, Math.atan2(by - ay, bx - ax)];
    }
    s -= l;
  }
  return [path[0][0], path[0][1], 0];
}

/** Arc length at each point of a polyline. */
function cumulative(path: [number, number][]): number[] {
  const out = [0];
  for (let k = 1; k < path.length; k++) out.push(out[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
  return out;
}

/** `along` for long lines: the segment found by bisecting `cum` (from `cumulative`). */
function alongCum(path: [number, number][], cum: number[], s: number): [number, number, number] {
  let [lo, hi] = [1, path.length - 1];
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (cum[m] < s) lo = m + 1;
    else hi = m;
  }
  const [[ax, ay], [bx, by]] = [path[lo - 1], path[lo]];
  const l = cum[lo] - cum[lo - 1];
  const t = l > 0 ? Math.min(1, Math.max(0, (s - cum[lo - 1]) / l)) : 0;
  return [ax + (bx - ax) * t, ay + (by - ay) * t, Math.atan2(by - ay, bx - ax)];
}

const pathLength = (path: [number, number][]) => path.slice(1).reduce((acc, p, k) => acc + Math.hypot(p[0] - path[k][0], p[1] - path[k][1]), 0);

export class Labels {
  readonly container = new Container();
  /** The map's width and height (ft), if its seas' names are to keep inside it. */
  bounds: [number, number] | null = null;
  private readonly frame = new Graphics();
  /** The view the border was last drawn for. */
  private framed = [NaN, 0, 0, 0, 0, 0];
  private readonly items: Placed[];
  /** Items by integer zoom whose band (extent on screen within [minPx, maxPx]) reaches it,
   * in priority order: a layout only visits the labels that could show. */
  private readonly byZoom = new Map<number, Placed[]>();
  /** The parks and cemeteries among them (`nearPlace`). */
  private greens: Placed[] = [];
  /** Items with a visible label. */
  private shown = new Set<Placed>();
  private lastLayout = -1;
  private lastZoom = NaN;
  /** Labels are still to be lettered: once the view has been still a moment, the next layout comes soon, one name
   * in each (a street's forty names took 6 s at one each 150 ms). While it moves, its frames are not to spare. */
  private pending = false;
  private view = [NaN, NaN, NaN];
  private stillSince = 0;
  private settling = false;
  /** Business pins: shown or not, and their buildings by id (for clicks). */
  private placesOn = false;
  /** Labels lettered in the last layout (for the frame profile). */
  lastCreated = 0;
  /** Lettering every label a layout shows at once (`prewarm`). */
  private unlimited = false;
  private readonly placeHits = new Map<string, BuildingHit>();
  /** Feature ids hidden by edits. */
  private hidden = new Set<string>();
  /** Labels kept from view besides (the players' window: places they can't see); asked at
   * every layout. */
  conceal: ((f: Feature, path: [number, number][] | undefined, area: boolean) => boolean) | null = null;

  /** Where the app's bars and buttons cover the map (screen px): no name goes under them. */
  covers: (() => Box[]) | null = null;

  constructor(features: Feature[]) {
    this.items = features
      .filter((f) => STYLES[f.kind])
      .map((f) => ({ f, orig: f.name, style: STYLES[f.kind], text: null }));
    this.sort();
    this.container.addChild(this.frame);
  }

  private sort() {
    this.items.sort((a, b) => b.style.prio - a.style.prio || b.f.extent_ft - a.f.extent_ft);
    this.byZoom.clear();
    this.greens = this.items.filter((o) => o.f.kind === 'town_place' && !o.f.id.startsWith('d:') && !!o.path && (o.f.detail === 'park' || o.f.detail === 'cemetery'));
    for (const it of this.items) {
      const e = it.f.extent_ft;
      if (!(e > 0)) continue;
      const z0 = Math.max(-16, Math.floor(Math.log2(it.style.minPx / e)));
      const z1 = Math.min(8, Math.floor(Math.log2(it.style.maxPx / e)));
      for (let z = z0; z <= z1; z++) {
        let list = this.byZoom.get(z);
        if (!list) this.byZoom.set(z, (list = []));
        list.push(it);
      }
    }
  }

  /** Add a settlement's districts (names from `renames` where edited). */
  addDistricts(list: DistrictLabel[], renames: Record<string, string>) {
    for (const d of list) {
      if (this.items.some((it) => it.f.id === d.id) || d.path.length < 2) continue;
      const mid = d.path[Math.floor(d.path.length / 2)];
      const place = TOWN_PLACE[d.kind];
      const kind = place ? 'town_place' : 'district';
      const f: Feature = { id: d.id, kind, name: renames[d.id] ?? d.name, x: mid[0], y: mid[1], angle: 0, extent_ft: pathLength(d.path) / 0.7, detail: place ? d.kind : `${d.kind} district` };
      this.items.push({ f, orig: d.name, style: place ?? STYLES.district, text: null, path: d.path, glyphs: null });
    }
    this.sort();
    this.lastZoom = NaN;
  }

  /** The roads someone named (stretches named alike joined end to end), lettered along their
   * lines in the road style, once each at the middle: these replace the ones before. */
  setRoads(list: NamedPlaces['labels'], walls: NonNullable<NamedPlaces['walls']> = []) {
    for (let k = this.items.length - 1; k >= 0; k--) {
      if (!this.items[k].road) continue;
      this.unletter(this.items[k]);
      this.items.splice(k, 1);
    }
    for (const r of list) {
      if (r.pts.length < 2) continue;
      const len = pathLength(r.pts);
      const [x, y] = along(r.pts, len / 2);
      const f: Feature = { id: r.id, kind: 'road', name: r.name, x, y, angle: 0, extent_ft: len, detail: 'road' };
      this.items.push({ f, orig: r.name, style: STYLES.road, text: null, path: r.pts, pathLen: len, glyphs: null, road: true });
    }
    // (Named walls the same way, in their own style: lettered along the line as a road is.)
    for (const w of walls) {
      if (w.pts.length < 2) continue;
      const len = pathLength(w.pts);
      const [x, y] = along(w.pts, len / 2);
      const f: Feature = { id: `wl:${w.id}`, kind: 'wall_line', name: w.name, x, y, angle: 0, extent_ft: len, detail: 'wall' };
      this.items.push({ f, orig: w.name, style: STYLES.wall_line, text: null, path: w.pts, pathLen: len, glyphs: null, road: true });
    }
    this.sort();
    this.lastZoom = NaN;
  }

  /** Add businesses as pins (names from `renames` where edited); already known ones are kept. */
  addPlaces(hits: BuildingHit[], renames: Record<string, string>) {
    let added = 0;
    for (const h of hits) {
      if (this.placeHits.has(h.id) || !h.category) continue;
      // (A cemetery's tombs are seen as roofs, not pinned: a pin and a name would hide them.)
      if (/^tomb\b/i.test(h.function ?? '')) continue;
      // (Nor a lone castle's towers.)
      if (/^castle tower$/i.test(h.function ?? '')) continue;
      const [color, glyph, minPx0, prio0] = PLACE[h.category] ?? ['#57534e', '●', 45, 16];
      const [, minPx, prio] = PLACE_RANK.find(([re]) => re.test(h.function ?? '')) ?? [null, minPx0, prio0];
      this.placeHits.set(h.id, h);
      // (A lone round tower, an islet's watchtower or a breakwater's lighthouse, is about a pin across at
      // street zoom: a watchtower's pin stands at the east foot of its plan mark (drawn 1.2 times its size,
      // `payload.rs`), on its islet; a lighthouse's hit is already shifted out past its breakwater head, `gazetteer.rs`.)
      const beside = /^watchtower$/i.test(h.function ?? '') ? h.size_ft * 0.6 + 10 : 0;
      const f: Feature = { id: h.id, kind: 'place', name: buildingName(h, renames), x: h.x + beside, y: h.y, angle: 0, extent_ft: PLACE_EXTENT_FT, detail: h.function };
      // Bigger buildings win ties within a category.
      const style: KindStyle = { size: 12, fill: PLACE_INK[h.category] ?? color, spacing: 0, minPx, maxPx: 1e9, prio: prio + Math.min(0.9, h.size_ft / 400), pin: true, badge: { color, glyph } };
      this.items.push({ f, orig: buildingName(h, {}), style, text: null });
      added++;
    }
    if (added) {
      this.sort();
      this.lastZoom = NaN;
    }
  }

  /** Labels kept from view while inside a building or site (entrances in a building: `MapView.inBuilding`). */
  private inside: Set<string> | null = null;

  /** The open interior's name: its own mark on the map gone while in it. */
  private insideName: string | null = null;
  /** In a site underground, the land over it not drawn: nor are its names. (Sewers keep the districts' over them.) */
  private buried = false;

  /** Inside a building or site: the labels in `ids` are hidden (null: none, outside). */
  setInside(ids: Set<string> | null, name: string | null = null, buried = false) {
    if (ids === this.inside && name === this.insideName && buried === this.buried) return;
    this.buried = buried;
    this.inside = ids;
    this.insideName = name;
    this.lastZoom = NaN;
  }

  /** Show or hide the business pins. */
  setPlaces(on: boolean) {
    if (on === this.placesOn) return;
    this.placesOn = on;
    this.lastZoom = NaN;
  }

  /** The building behind a business pin. */
  placeHit(id: string): BuildingHit | null {
    return this.placeHits.get(id) ?? null;
  }

  /** How far right of the spot a pinned label's centre sits (its symbol on the spot). */
  private pinOffset(it: Placed): number {
    if (it.style.keep) return it.ox ?? 0;
    const hw = it.half?.[0] ?? 0;
    // (A business pin is laid out about its disc.)
    return it.style.badge ? 0 : hw - it.style.size * 0.4;
  }

  /** How far (px) a label stands off its spot beyond the pin's: a secret cave's name below the
   * mouth and the DM's ring round it (up to 9 ft across), a waterfall's right of its mark. */
  private standOff(it: Placed, ppf: number): [number, number] {
    const [hw, hh] = it.half ?? [0, 0];
    if (it.f.secret) return [0, hh + 8 + Math.min(160, 11 * ppf)];
    if (it.f.kind === 'waterfall') return [hw + 14 + Math.min(80, 8 * ppf), 0];
    return [0, 0];
  }

  update(cam: Camera, now: number) {
    const moved = Math.abs(cam.zoom - this.lastZoom) > 0.01;
    // Full layout on zoom changes and periodically while panning; otherwise just translate.
    this.drawFrame(cam);
    if (cam.cx !== this.view[0] || cam.cy !== this.view[1] || cam.zoom !== this.view[2]) {
      this.view = [cam.cx, cam.cy, cam.zoom];
      this.stillSince = now;
    }
    this.settling = this.pending && now - this.stillSince > 300;
    if (moved || now - this.lastLayout > (this.settling ? 30 : 150)) {
      this.layout(cam);
      this.lastLayout = now;
      this.lastZoom = cam.zoom;
    } else {
      for (const it of this.shown) {
        if (it.glyphs?.visible && it.at) {
          const n = it.at.length;
          it.glyphs.children.forEach((g, k) => {
            const [sx, sy] = cam.worldToScreen(it.at![k % n][0], it.at![k % n][1]);
            g.position.set(sx, sy);
          });
        }
        if (it.text?.visible || it.dot?.visible) {
          const [sx, sy] = cam.worldToScreen(it.f.x, it.f.y);
          const ox = it.style.pin ? this.pinOffset(it) : 0;
          const cont = (it.style.prio >= 100 || it.f.kind === 'ocean' || it.f.kind === 'sea' || SLIDES.test(it.f.kind)) && !it.style.keep;
          const [so, sd] = it.style.keep ? [0, 0] : this.standOff(it, cam.ppf);
          it.text?.position.set(sx + ox + so + (cont ? (it.ox ?? 0) : 0), sy + sd + (it.style.keep || cont ? (it.oy ?? 0) : 0));
          it.dot?.position.set(sx, sy);
        }
      }
    }
  }

  /** The map sheet's border: a thin ink line at its edge and a bolder one round it. */
  private drawFrame(cam: Camera) {
    const view = [cam.cx, cam.cy, cam.zoom, cam.turn ?? 0, cam.width, cam.height];
    if (view.every((v, i) => v === this.framed[i])) return;
    this.framed = view;
    const g = this.frame;
    g.clear();
    if (!this.bounds) return;
    const [w, h] = this.bounds;
    // (None once the sheet is far bigger than the view.)
    if (Math.max(w, h) * cam.ppf > 12 * Math.max(cam.width, cam.height)) return;
    const pts = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => cam.worldToScreen(x, y));
    const ring = (by: number) =>
      pts.flatMap(([x, y], i): number[] => {
        // (Each corner out along both its sides.)
        const a = pts[(i + 1) % 4];
        const b = pts[(i + 3) % 4];
        const out = (q: number[]) => {
          const l = Math.hypot(x - q[0], y - q[1]) || 1;
          return [((x - q[0]) / l) * by, ((y - q[1]) / l) * by];
        };
        const [p, r] = [out(a), out(b)];
        return [x + p[0] + r[0], y + p[1] + r[1]];
      });
    g.poly(ring(4)).stroke({ width: 8, color: 0xd9ccab });
    g.poly(ring(0)).stroke({ width: 1, color: 0x2b241c });
    g.poly(ring(5)).stroke({ width: 1, color: 0x2b241c });
    g.poly(ring(9)).stroke({ width: 2.5, color: 0x2b241c });
  }

  /**
   * The labels a view shows, lettered and their text drawn and uploaded now (rendered once into a
   * scratch target), before the map shows there: lettered as the map flies, each new label's text
   * waited on Chrome's GPU process (30-310 ms frames as the first map showed). Returns the ms taken.
   */
  prewarm(cam: Camera, renderer: Renderer): number {
    const t = performance.now();
    this.unlimited = true;
    try {
      this.layout(cam);
    } finally {
      this.unlimited = false;
    }
    this.lastLayout = t;
    this.lastZoom = cam.zoom;
    const target = RenderTexture.create({ width: 4, height: 4 });
    renderer.render({ container: this.container, target });
    target.destroy(true);
    return performance.now() - t;
  }

  private layout(cam: Camera) {
    const boxes = new Boxes();
    // (No name under the bars and buttons over the map; the view turned, they lie elsewhere on it.)
    if (!cam.turn) for (const b of this.covers?.() ?? []) boxes.add(b);
    // Rasterizing text is slow; spread new labels over several layouts to avoid hitches.
    let created = 0;
    this.lastCreated = 0;
    // New labels cost ~10 ms each to letter and measure on this laptop: at least one per
    // layout, more only while the layout is under ~4 ms.
    const start = performance.now();
    this.pending = false;
    const mayCreate = () => {
      const may = this.unlimited || created === 0 || (!this.settling && performance.now() - start < 4);
      if (!may) this.pending = true;
      return may;
    };
    const pad = 4;
    const margin = 40;
    // Thousands of features: the zoom band first (cheap), the screen test only within it.
    const ppf = cam.ppf;
    // (Among a settlement's streets its own name would lie over them.)
    const amid = (f: { kind: string }) => ppf >= (AMID_PPF[f.kind] ?? Infinity);
    const shown = new Set<Placed>();
    const band = this.buried ? [] : (this.byZoom.get(Math.floor(cam.zoom)) ?? []);
    const onScreen = (sx: number, sy: number) => sx > -margin && sy > -margin && sx < cam.width + margin && sy < cam.height + margin;
    // Cities and up first: their symbols always show, and every other label keeps off them
    // (but the continent's name, which shows over them rather than not at all).
    const dots = new Boxes();
    const dotAt: [number, number][] = [];
    for (const it of band) {
      const { f, style } = it;
      if (!style.keep || amid(f) || this.hidden.has(f.id) || this.conceal?.(f, it.path, false) || this.inside?.has(f.id)) continue;
      const px = f.extent_ft * ppf;
      if (px < style.minPx || px > style.maxPx) continue;
      const [sx, sy] = cam.worldToScreen(f.x, f.y);
      if (!onScreen(sx, sy)) continue;
      const dot = it.dot ?? this.createDot(it);
      dot.position.set(sx, sy);
      dot.visible = true;
      const r = style.size * 0.4;
      dots.add([sx - r, sy - r, sx + r, sy + r]);
      dotAt.push([sx, sy]);
      shown.add(it);
    }
    // (A name on the map stays while there is room: one shown last time goes ahead of a newcomer little above
    // it, so zooming in doesn't drop a name and bring it back.)
    const rank = (it: Placed) => it.style.prio + (it.style.badge || it.path ? 0.95 : STAY_PRIO);
    // (The band is in priority order already: those few are merged into it, thousands of others not sorted anew.)
    const stay = band.filter((it) => this.shown.has(it)).sort((a, b) => rank(b) - rank(a));
    const order: Placed[] = [];
    let next = 0;
    for (const it of band) {
      while (next < stay.length && rank(stay[next]) >= it.style.prio) order.push(stay[next++]);
      if (!this.shown.has(it)) order.push(it);
    }
    while (next < stay.length) order.push(stay[next++]);
    const apart: [number, number][] = [];
    const gap = Math.max(0, 170 - 210 * ppf);
    for (const it of order) {
      const { f, style } = it;
      if ((style.badge && !this.placesOn) || this.hidden.has(f.id) || this.conceal?.(f, it.path, !style.keep) || this.inside?.has(f.id) || (this.insideName !== null && style.pin && !style.keep && f.name === this.insideName)) continue;
      if (style.keep) {
        // The name right of the symbol, or else left, below or above it, or none.
        let placed = false;
        const [px0, py0] = cam.worldToScreen(f.x, f.y);
        if (shown.has(it) && px0 >= 0 && py0 >= 0 && px0 <= cam.width && py0 <= cam.height && (it.text || mayCreate())) {
          if (!it.text) created++;
          this.lastCreated = created;
          const text = it.text ?? this.create(it);
          const [hw, hh] = (it.half ??= [text.width / 2, text.height / 2]);
          const [sx, sy] = cam.worldToScreen(f.x, f.y);
          const r = style.size * 0.4;
          const [dx, dy] = [r + pad + hw, r + pad + hh];
          // Keeps the side it had (right, left, below, above) until that collides, so a name
          // doesn't jump about while the map pans; a name that was off starts at the right again.
          const sides = [[dx, 0], [-dx, 0], [0, dy], [0, -dy]];
          const first = it.side ?? 0;
          for (let k = 0; k < 4; k++) {
            const side = k === 0 ? first : k - 1 < first ? k - 1 : k;
            const [ox, oy] = sides[side];
            const box: Box = [sx + ox - hw - pad, sy + oy - hh - pad, sx + ox + hw + pad, sy + oy + hh + pad];
            if (boxes.hits(box) || dots.hits(box)) continue;
            boxes.add(box);
            it.side = side;
            it.ox = ox;
            it.oy = oy;
            text.position.set(sx + ox, sy + oy);
            placed = true;
            break;
          }
        }
        if (!placed) it.side = 0;
        if (it.text && it.text.visible !== placed) it.text.visible = placed;
        continue;
      }
      if (it.path) {
        if (this.layoutCurved(it, cam, boxes, margin, pad, mayCreate)) created++;
        this.lastCreated = created;
        if (it.glyphs?.visible) shown.add(it);
        continue;
      }
      const px = f.extent_ft * ppf;
      // (A secret cave's name only at site zoom and closer, by its mouth.)
      let show = !amid(f) && px >= style.minPx && px <= style.maxPx && (!f.secret || ppf >= 1 / 20);
      let sx = 0;
      let sy = 0;
      if (show) {
        [sx, sy] = cam.worldToScreen(f.x, f.y);
        if (SLIDES.test(f.kind) && !cam.turn) {
          // (By its rough size until lettered. A range's name only along the range.)
          const [hw, hh] = it.half ?? [40 + 5 * f.name.length, style.size];
          const [c, s] = [Math.abs(Math.cos(f.angle)), Math.abs(Math.sin(f.angle))];
          const [mx, my] = [hw * c + hh * s + 2 * pad, hw * s + hh * c + 2 * pad];
          let dx = Math.max(0, mx - sx) + Math.min(0, cam.width - mx - sx);
          let dy = Math.max(0, my - sy) + Math.min(0, cam.height - my - sy);
          if (f.kind === 'range') {
            const [ux, uy] = [Math.cos(f.angle), Math.sin(f.angle)];
            const t = Math.abs(ux) > Math.abs(uy) ? dx / ux : dy / uy;
            [dx, dy] = [ux * t, uy * t];
          }
          if (Math.hypot(dx, dy) > SLIDE_SHARE * px) dx = dy = 0;
          it.ox = dx;
          it.oy = dy;
          sx += dx;
          sy += dy;
        }
        show = sx > -margin && sy > -margin && sx < cam.width + margin && sy < cam.height + margin;
      }
      // (A pin that can't stand here is not lettered first to find out.)
      const plain = !!style.badge && style.prio < LANDMARK_PRIO;
      if (show && style.badge) {
        const r = BADGE_R + pad;
        const disc: Box = [sx - r, sy - r, sx + r, sy + r];
        if ((plain && gap > 0 && apart.some(([x, y]) => Math.hypot((x - sx) / 1.6, y - sy) < gap)) || boxes.hits(disc) || dots.hits(disc)) show = false;
      }
      if (show && !it.text && !mayCreate()) show = false;
      if (show) {
        if (!it.text) created++;
        this.lastCreated = created;
        const text = it.text ?? this.create(it);
        if (style.badge) {
          show = this.placeBadge(it, text, sx, sy, boxes, dots, pad, cam.turn ? null : cam);
          if (show) {
            if (plain) apart.push([sx, sy]);
            text.position.set(sx, sy);
            text.rotation = -(cam.turn ?? 0);
            shown.add(it);
          }
          if (text.visible !== show) text.visible = show;
          continue;
        }
        let angle = style.rotate ? f.angle : 0;
        if (!cam.turn && /^(river|lake|salt_lake)$/.test(f.kind)) {
          angle = Math.atan(Math.tan(angle));
          angle = Math.max(-MAX_SLANT, Math.min(MAX_SLANT, angle));
        }
        const [hw, hh] = (it.half ??= [text.width / 2, text.height / 2]);
        const c = Math.abs(Math.cos(angle));
        const s = Math.abs(Math.sin(angle));
        const ex = hw * c + hh * s + pad;
        const ey = hw * s + hh * c + pad;
        // Pinned labels grow rightwards from the symbol centred on the spot.
        const [so, sd] = this.standOff(it, ppf);
        const ox = (style.pin ? this.pinOffset(it) : 0) + so;
        sy += sd;
        // A sea's name stays on the map: slid in from its edge.
        if (this.bounds && !it.path && (f.kind === 'ocean' || f.kind === 'sea')) {
          const [x0, y0] = cam.worldToScreen(0, 0);
          const [x1, y1] = cam.worldToScreen(this.bounds[0], this.bounds[1]);
          if (!cam.turn && x1 - x0 > 2 * ex && y1 - y0 > 2 * ey) {
            it.ox = Math.min(0, x1 - 12 - ex - sx) + Math.max(0, x0 + 12 + ex - sx);
            it.oy = Math.min(0, y1 - 12 - ey - sy) + Math.max(0, y0 + 12 + ey - sy);
            sx += it.ox;
            sy += it.oy;
          } else it.ox = it.oy = 0;
        }
        let box: [number, number, number, number] = [sx + ox - ex, sy - ey, sx + ox + ex, sy + ey];
        // The continent's name slides (along its own direction, then across) to the spot that
        // covers the fewest cities' dots and the room their names need.
        if (style.prio >= 100 && dotAt.length) {
          const cost = (b: Box) => {
            let n = 0;
            for (const [dx, dy] of dotAt) if (b[0] < dx + 90 && dx - 90 < b[2] && b[1] < dy + 18 && dy - 18 < b[3]) n++;
            return n;
          };
          let best = cost(box);
          let bx = 0;
          let by = 0;
          const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
          for (let i = 0; i < 25 && best > 0; i++) {
            const along = ((i % 5) - 2) * 90;
            const across = (Math.floor(i / 5) - 2) * 45;
            const mx = ux * along - uy * across;
            const my = uy * along + ux * across;
            const b: Box = [box[0] + mx, box[1] + my, box[2] + mx, box[3] + my];
            if (b[0] < 0 || b[1] < 0 || b[2] > cam.width || b[3] > cam.height) continue;
            const c = cost(b) + (Math.abs(along) + Math.abs(across)) / 4000;
            if (c < best) {
              best = c;
              bx = mx;
              by = my;
            }
          }
          it.ox = bx;
          it.oy = by;
          box = [box[0] + bx, box[1] + by, box[2] + bx, box[3] + by];
        }
        // (Land's and water's names whole or not at all, never cut by the view's edge.)
        const cut = !cam.turn && !style.pin && style.prio < 85 && (box[0] < 0 || box[1] < 0 || box[2] > cam.width || box[3] > cam.height);
        show = !cut && !boxes.hits(box) && (style.prio >= 100 || !dots.hits(box));
        // A range's name along the range, where its middle is taken by a city or runs off the view.
        if (!show && f.kind === 'range') {
          const [ux, uy] = [Math.cos(f.angle) * px, Math.sin(f.angle) * px];
          for (const t of [0.12, -0.12, 0.24, -0.24]) {
            const b: Box = [box[0] + ux * t, box[1] + uy * t, box[2] + ux * t, box[3] + uy * t];
            if (!cam.turn && (b[0] < 0 || b[1] < 0 || b[2] > cam.width || b[3] > cam.height)) continue;
            if (boxes.hits(b) || dots.hits(b)) continue;
            box = b;
            it.ox = (cam.turn ? 0 : (it.ox ?? 0)) + ux * t;
            it.oy = (cam.turn ? 0 : (it.oy ?? 0)) + uy * t;
            sx += ux * t;
            sy += uy * t;
            show = true;
            break;
          }
        }
        if (show) {
          boxes.add(box);
          text.position.set(sx + ox + (style.prio >= 100 ? (it.ox ?? 0) : 0), sy + (style.prio >= 100 ? (it.oy ?? 0) : 0));
          // Level, or along its feature as the view is turned, read the right way up (else a half turn more).
          const turn = cam.turn ?? 0;
          const flip = Math.cos(angle + turn) < -1e-6 || (Math.abs(Math.cos(angle + turn)) <= 1e-6 && Math.sin(angle + turn) < 0);
          text.rotation = style.rotate ? (flip ? angle + Math.PI : angle) : -turn;
        }
      }
      if (it.text && it.text.visible !== show) it.text.visible = show;
      if (show) shown.add(it);
    }
    // Labels out of this zoom's band.
    for (const it of this.shown) {
      if (shown.has(it)) continue;
      if (it.text) it.text.visible = false;
      if (it.dot) it.dot.visible = false;
      if (it.glyphs) it.glyphs.visible = false;
    }
    this.shown = shown;
  }

  /** A business pin's name right of its disc, or else left of it, clear of the other labels (the side it
   * had first, so it doesn't jump); a hall's, temple's or inn's disc alone rather than nothing. */
  private placeBadge(it: Placed, box: Container, sx: number, sy: number, boxes: Boxes, dots: Boxes, pad: number, view: { width: number; height: number } | null): boolean {
    const name = box.children[2] as Text;
    const named = it.f.name !== it.f.detail;
    // (Measured once.)
    const [w2, h2] = (it.half ??= [name.width / 2, name.height / 2]);
    const hh = Math.max(BADGE_R, h2) + pad;
    const r = BADGE_R + pad;
    const first = it.side ?? 0;
    // (No name is cut by the view's edge: a pin there has it on the other side, or its disc alone.)
    const cut = (b: Box) => !!view && (b[0] < 0 || b[2] > view.width);
    let alone = it.style.prio >= DISC_ALONE_PRIO || !named;
    // (A landmark's also above or below: 3, 4.)
    const all = it.style.prio >= LANDMARK_PRIO ? [0, 1, 3, 4] : [0, 1];
    const [half, tall] = [w2 + pad, 2 * h2 - 4];
    for (const side of named ? [first, ...all.filter((k) => k !== first), 2] : [2]) {
      if (side === 2 && !alone) break;
      const long = side < 2 ? 3 + 2 * w2 : 0;
      const b: Box = side > 2
        ? [sx - half, sy - r - (side === 3 ? tall : 0), sx + half, sy + r + (side === 4 ? tall : 0)]
        : [sx - r - (side === 1 ? long : 0), sy - (long ? hh : r), sx + r + (side === 0 ? long : 0), sy + (long ? hh : r)];
      if (side !== 2 && cut(b)) {
        alone = true;
        continue;
      }
      if (boxes.hits(b) || dots.hits(b)) continue;
      boxes.add(b);
      if (side !== 2) it.side = side;
      name.visible = side !== 2;
      name.anchor.x = side > 2 ? 0.5 : side === 1 ? 1 : 0;
      name.position.set(side > 2 ? 0 : (side === 1 ? -1 : 1) * (BADGE_R + 3), side > 2 ? (side === 3 ? -1 : 1) * (BADGE_R + tall / 2) : 0);
      return true;
    }
    return false;
  }

  /** Letter a curved label along its baseline, centred; hidden if it doesn't fit or collides.
   * Returns whether its letters were created now. */
  private layoutCurved(it: Placed, cam: Camera, boxes: Boxes, margin: number, pad: number, mayCreate: () => boolean): boolean {
    const { f, style } = it;
    const path = it.path!;
    const px = f.extent_ft * cam.ppf;
    const [sx, sy] = cam.worldToScreen(f.x, f.y);
    const reach = px;
    const near = sx > -reach - margin && sy > -reach - margin && sx < cam.width + reach + margin && sy < cam.height + reach + margin;
    let show = near && px >= style.minPx && px <= style.maxPx && !(style.renamed && f.name === it.orig) && (!!it.glyphs || mayCreate());
    let created = false;
    if (show && !it.glyphs) {
      it.glyphs = this.createGlyphs(it);
      it.glyphW = (it.glyphs.children as Text[]).slice(it.glyphs.children.length / 2).map((g) => g.width);
      // (The letters as close as in one text: each letter's own outline and slant padding taken off.)
      if (it.glyphW.length > 1) {
        // (A road's spacing too, set close along its line; the rest keep theirs, and a clear gap between words.)
        const text = style.upper ? f.name.toUpperCase() : f.name;
        const whole = this.letter(text, it.road ? style : { ...style, spacing: 0 });
        const n = it.glyphW.length;
        const excess = (it.glyphW.reduce((a, b) => a + b, 0) + (it.road ? style.spacing * (n - 1) : 0) - whole.width) / n;
        whole.destroy();
        const gap = it.road ? 1 : 0.4 * style.size;
        if (excess > 0) it.glyphW = it.glyphW.map((w, k) => Math.max([...text][k] === ' ' ? gap : 1, w - excess));
      }
      created = true;
    }
    if (show && it.glyphs) {
      // (The box holds the letters, then the halos behind them, one each.)
      const glyphs = (it.glyphs.children as Text[]).slice(0, it.glyphW!.length);
      const widths = it.glyphW!;
      let total = widths.reduce((a, b) => a + b, 0) + style.spacing * (glyphs.length - 1);
      const lenPx = (it.pathLen ??= pathLength(path)) * cam.ppf;
      // (A name a little long for its line set tight: letters closer by their halo, no spacing.)
      let tight = 0;
      let spacing = style.spacing;
      if (total > lenPx * 1.1) {
        tight = it.road ? STROKE_W : 0;
        spacing = 0;
        total -= glyphs.length * tight + style.spacing * (glyphs.length - 1);
      }
      const [p0, p1] = [path[0], path[path.length - 1]];
      // (A district's name set level where its line is steep, one word under the other; a square's where
      // it is longer than the square.)
      const steep = f.kind === 'district' && !cam.turn && Math.abs(p1[1] - p0[1]) > Math.abs(p1[0] - p0[0]);
      const wide = !steep && !cam.turn && f.kind === 'town_place' && f.detail === 'square' && total > lenPx * 1.1;
      const brk = steep ? [...f.name].lastIndexOf(' ') : -1;
      const run = (from: number, to: number) => widths.slice(from, to).reduce((x, y) => x + y, 0) + style.spacing * Math.max(0, to - from - 1);
      const lines: [number, number][] = brk > 0 ? [[0, brk], [brk + 1, widths.length]] : [[0, widths.length]];
      const broad = Math.max(...lines.map(([x, y]) => run(x, y)));
      if (steep ? broad > lenPx * 0.8 : wide ? total > lenPx * 2.2 : total > lenPx * 1.1) show = false;
      else {
        // A road's name at its middle, else slid along it (either way, a few name lengths) to
        // the first place on screen clear of other labels; lettered the way that reads upright.
        const mid = (lenPx - total) / 2;
        const starts = [mid];
        if (it.road) {
          const step = total + 6 * style.size;
          for (let k = 1; k <= 8; k++) for (const s of [mid - k * step, mid + k * step]) if (s >= 0 && s <= lenPx - total) starts.push(s);
        }
        // A town's names slide along their line too, to be whole on screen; a square's or a park's
        // also goes above or below it, clear of the pins round it.
        else for (const t of [0.3, 0.7, 0.1, 0.9]) if (!steep && lenPx > total * 1.2) starts.push(t * (lenPx - total));
        if (steep) for (const t of [0.35, 0.65, 0.2, 0.8]) starts.push(t * lenPx - total / 2);
        const lifts = f.kind === 'town_place' && !f.id.startsWith('d:') ? [0, 1.8, -1.8, 3.6, -3.6] : [0];
        const half = style.size / cam.ppf;
        const r = style.size * 0.6 + pad;
        show = false;
        for (const [s0, lift] of lifts.flatMap((l) => starts.map((s): [number, number] => [s, l]))) {
          let [p, s] = [path, s0];
          if (it.road) {
            const cum = (it.cum ??= cumulative(path));
            // (Left to right as it shows on the screen, the view turned or not.)
            const [ax, ay] = alongCum(path, cum, s / cam.ppf);
            const [bx, by] = alongCum(path, cum, (s + total) / cam.ppf);
            if (cam.worldToPage(bx, by)[0] < cam.worldToPage(ax, ay)[0]) [p, s] = [(it.rpath ??= [...path].reverse()), lenPx - total - s0];
          }
          const pos = it.road ? (d: number) => alongCum(p, p === path ? it.cum! : (it.rcum ??= cumulative(p)), d) : (d: number) => along(p, d);
          const at: [number, number, number][] = [];
          // (Each letter's own box: a slanting name's whole frame would keep off much that it misses.)
          const gb: Box[] = [];
          // (Off this spot at the first letter that is cut or lies on another label.)
          let clear = true;
          const put = (lx: number, ly: number, a: number) => {
            at.push([lx, ly, a]);
            const [gx, gy] = cam.worldToScreen(lx, ly);
            const b: Box = [gx - r, gy - r, gx + r, gy + r];
            gb.push(b);
            clear = (!!it.road || !!cam.turn || (b[0] >= 0 && b[1] >= 0 && b[2] <= cam.width && b[3] <= cam.height)) && !boxes.hits(b);
          };
          if (steep || wide) {
            // (A name longer than the line stands at its middle.)
            const mid = steep ? (s0 + total / 2) / lenPx : 0.5;
            const [cx, cy] = along(path, (mid * lenPx) / cam.ppf);
            for (let k = 0; k < glyphs.length && clear; k++) {
              const n = Math.max(0, lines.findIndex(([x, y]) => k >= x && k <= y));
              const [x0, y0] = lines[n];
              const dx = -run(x0, y0) / 2 + run(x0, k) + (k > x0 ? style.spacing : 0) + widths[k] / 2;
              const dy = (n - (lines.length - 1) / 2) * style.size * 1.15 + lift * style.size;
              put(cx + dx / cam.ppf, cy + dy / cam.ppf, 0);
            }
          } else for (let k = 0; k < glyphs.length && clear; k++) {
            const sk = (s + (widths[k] - tight) / 2) / cam.ppf;
            const [wx, wy, a] = pos(sk);
            if (it.road) {
              let [lx, ly] = [wx, wy];
              const [x0, y0] = pos(Math.max(0, sk - half));
              const [x1, y1] = pos(sk + half);
              const ang = Math.atan2(y1 - y0, x1 - x0);
              // Beside the road, on the side above the reading direction: the road's half-width and half a letter's height out.
              const off = (ROAD_HALF_PX + 0.5 * style.size) / cam.ppf;
              lx += Math.sin(ang) * off;
              ly -= Math.cos(ang) * off;
              put(lx, ly, ang);
            } else put(wx, wy + (lift * style.size) / cam.ppf, a);
            s += widths[k] - tight + spacing;
          }
          if (!clear) continue;
          if (it.road && gb.every((b) => b[2] < 0 || b[3] < 0 || b[0] > cam.width || b[1] > cam.height)) continue;
          // (A park quarter's name is lettered as a park's, its kind "park": a district by its id, `d:`.)
          if ((f.kind === 'district' || f.id.startsWith('d:')) && this.nearPlace(gb, cam, style.size)) continue;
          show = true;
          for (const b of gb) boxes.add(b);
          it.at = at;
          const all = it.glyphs.children as Text[];
          all.forEach((g, k) => {
            const j = k % at.length;
            const [gx, gy] = cam.worldToScreen(at[j][0], at[j][1]);
            g.position.set(gx, gy);
            g.rotation = at[j][2];
          });
          break;
        }
      }
    }
    if (it.glyphs) it.glyphs.visible = show;
    return created;
  }

  /** Whether a park's or a cemetery's name (lettered later, being of lower priority) would sit on or
   * beside these letters of a district's: the district's then gives way, so one place has one name
   * (a horse park filling its quarter, say). */
  private nearPlace(gb: Box[], cam: Camera, size: number): boolean {
    const r = 1.5 * size;
    for (const o of this.greens) {
      const line = o.path!;
      const px = o.f.extent_ft * cam.ppf;
      if (px < o.style.minPx || px > o.style.maxPx) continue;
      const len = (o.pathLen ??= pathLength(line));
      // (Or anywhere over the place itself: a park's name runs along a short line through its middle, so
      // within one and a half of its extents of that, or 250 ft: a horse park is 300-400 ft across.)
      const [mx, my] = cam.worldToScreen(...(along(line, len / 2).slice(0, 2) as [number, number]));
      const reach = Math.max(1.5 * px, 250 * cam.ppf) + r;
      if (gb.some((b) => Math.hypot((b[0] + b[2]) / 2 - mx, (b[1] + b[3]) / 2 - my) < reach)) return true;
      for (let k = 0; k <= 4; k++) {
        const [wx, wy] = along(line, (len * k) / 4);
        const [x, y] = cam.worldToScreen(wx, wy);
        if (gb.some((b) => x > b[0] - r && y > b[1] - r && x < b[2] + r && y < b[3] + r)) return true;
      }
    }
    return false;
  }

  private createGlyphs(it: Placed): Container {
    const { f, style } = it;
    const label = style.upper ? f.name.toUpperCase() : f.name;
    const box = new Container();
    const opts = {
      fontFamily: FONT,
      fontSize: style.size,
      fill: style.fill,
      fontStyle: style.italic ? ('italic' as const) : ('normal' as const),
      fontWeight: style.bold ? ('bold' as const) : ('normal' as const),
    };
    const stroke = { color: '#efe6cf', width: STROKE_W, join: 'round' as const };
    // Each letter in full ink with every letter's halo behind all of them (a halo drawn with its own
    // letter ate its neighbour's edge, so the thin ink went pale).
    const ink = shared(opts);
    const halo = shared({ ...opts, fill: '#efe6cf', stroke });
    box.sortableChildren = true;
    for (const [st, z] of [[ink, 1], [halo, 0]] as const) {
      for (const ch of label) {
        const t = new Text({ text: ch, style: st, anchor: 0.5, resolution: 2 });
        t.zIndex = z;
        box.addChild(t);
      }
    }
    this.container.addChild(box);
    return box;
  }

  private create(it: Placed): Container {
    const { f, style } = it;
    if (style.badge) return this.createBadge(it);
    let label = style.upper ? f.name.toUpperCase() : f.name;
    // (An ocean's name on two lines, so it has room between the coast and the map's edge.)
    if (f.kind === 'ocean') {
      const at = label.lastIndexOf(' ');
      if (at > 4) label = `${label.slice(0, at)}\n${label.slice(at + 1)}`;
    }
    if (style.symbol && !style.keep) label = `${style.symbol} ${label}`;
    const text = this.letter(label, style);
    it.text = text;
    this.container.addChild(text);
    return text;
  }

  /** A `keep` style's symbol, on its own. */
  private createDot(it: Placed): Text {
    const dot = this.letter(it.style.symbol ?? '●', { ...it.style, spacing: 0 });
    it.dot = dot;
    this.container.addChild(dot);
    return dot;
  }

  private letter(label: string, style: KindStyle): Text {
    return new Text({
      text: label,
      style: shared({
        fontFamily: FONT,
        fontSize: style.size,
        align: 'center',
        fill: style.fill,
        letterSpacing: style.spacing,
        fontStyle: style.italic ? 'italic' : 'normal',
        fontWeight: style.bold ? 'bold' : 'normal',
        stroke: { color: '#efe6cf', width: 3, join: 'round' },
      }),
      anchor: 0.5,
      resolution: 2,
    });
  }

  /** A business pin: a disc with its symbol, the name to its right (or where `placeBadge` puts it);
   * laid out about the disc's centre. */
  private createBadge(it: Placed): Container {
    const { f, style } = it;
    const badge = style.badge!;
    const name = new Text({
      text: f.name,
      style: shared({ fontFamily: FONT, fontSize: style.size, fill: style.fill, fontWeight: style.prio >= 21 ? 'bold' : 'normal', stroke: { color: '#f4ecd8', width: 4, join: 'round' } }),
      anchor: { x: 0, y: 0.5 },
      resolution: 2,
    });
    // (A place with no name of its own is its disc alone: "Graveyard" beside each cross says nothing.)
    name.visible = f.name !== f.detail;
    const box = new Container();
    const disc = new Graphics();
    disc.circle(1, 1.2, BADGE_R).fill({ color: 0x000000, alpha: 0.28 });
    disc.circle(0, 0, BADGE_R).fill(badge.color).stroke({ width: 1.5, color: 0xffffff });
    const glyph = new Text({ text: badge.glyph, style: shared({ fontFamily: ['Segoe UI Symbol', ...FONT], fontSize: BADGE_R * 1.25, fill: '#ffffff' }), anchor: 0.5, resolution: 2 });
    glyph.position.set(0, 0.5);
    name.position.set(BADGE_R + 3, 0);
    box.addChild(disc, glyph, name);
    it.text = box;
    this.container.addChild(box);
    return box;
  }

  /** The feature whose visible label is under a screen point. */
  hit(sx: number, sy: number): Feature | null {
    for (const it of this.shown) {
      for (const shown of [it.text?.visible ? it.text : it.glyphs?.visible ? it.glyphs : null, it.dot?.visible ? it.dot : null]) {
        if (!shown) continue;
        const b = shown.getBounds();
        if (sx >= b.minX && sx <= b.maxX && sy >= b.minY && sy <= b.maxY) return it.f;
      }
    }
    return null;
  }

  /** Rename a feature (or a business), or give it back its own name (`null`): its label is
   * re-lettered at the next layout. */
  rename(id: string, name: string | null) {
    for (const it of this.items) {
      if (it.f.id !== id) continue;
      it.f.name = name ?? it.orig;
      this.unletter(it);
    }
    this.lastZoom = NaN;
  }

  /** Hide the labels of these features (edits), showing any others hidden before. */
  setHidden(ids: Set<string>) {
    this.hidden = ids;
    this.lastZoom = NaN;
  }

  /** Replace the labels of created sites (`c:` ids) with these. */
  setCreated(features: Feature[]) {
    this.replaceAll('c:', features);
  }

  /** The plateaus someone named (`h:`), at their middles: these replace the ones before. */
  setPlateaus(features: Feature[]) {
    this.replaceAll('h:', features);
  }

  /** The water drawn by hand someone named (`e:`), at its middles: these replace the ones before. */
  setWaters(features: Feature[]) {
    this.replaceAll('e:', features);
  }

  private replaceAll(prefix: string, features: Feature[]) {
    for (let k = this.items.length - 1; k >= 0; k--) {
      const it = this.items[k];
      if (!it.f.id.startsWith(prefix)) continue;
      this.unletter(it);
      this.items.splice(k, 1);
    }
    // (A plot without a name has no label.)
    for (const f of features) if (STYLES[f.kind] && (f.kind !== 'plot' || f.name.trim())) this.items.push({ f, orig: f.name, style: STYLES[f.kind], text: null });
    this.sort();
    this.lastZoom = NaN;
  }

  /** Drop a town's district labels and business pins (it was laid out anew: asked for again). */
  forgetTown(layout: number) {
    const mine = (id: string) => [`d:${layout}:`, `b:${layout}:`, `sq:${layout}:`, `gt:${layout}:`].some((p) => id.startsWith(p));
    let n = 0;
    for (let k = this.items.length - 1; k >= 0; k--) {
      const it = this.items[k];
      if (!mine(it.f.id) || (it.f.kind !== 'district' && it.f.kind !== 'town_place' && !this.placeHits.has(it.f.id))) continue;
      this.unletter(it);
      this.items.splice(k, 1);
      n++;
    }
    for (const id of [...this.placeHits.keys()]) if (mine(id)) this.placeHits.delete(id);
    if (n) {
      this.sort();
      this.lastZoom = NaN;
    }
  }

  /** Drop the business pins of these buildings (changed or taken away: asked for again). One
   * place's all, when `ids` is a prefix (`b:<layout>:`) given as a string. */
  forgetPlaces(ids: Iterable<string> | string) {
    const gone = new Set(typeof ids === 'string' ? [...this.placeHits.keys()].filter((id) => id.startsWith(ids)) : ids);
    let n = 0;
    for (let k = this.items.length - 1; k >= 0; k--) {
      const it = this.items[k];
      if (!gone.has(it.f.id) || !this.placeHits.has(it.f.id)) continue;
      this.unletter(it);
      this.items.splice(k, 1);
      n++;
    }
    for (const id of gone) this.placeHits.delete(id);
    if (n) {
      this.sort();
      this.lastZoom = NaN;
    }
  }

  private unletter(it: Placed) {
    it.text?.destroy();
    it.text = null;
    it.half = undefined;
    it.dot?.destroy();
    it.dot = null;
    it.glyphs?.destroy({ children: true });
    it.glyphs = null;
    this.shown.delete(it);
  }

  destroy() {
    this.container.destroy({ children: true });
  }
}
