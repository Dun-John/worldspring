// Sprite gallery (`?gallery=1`): every piece of art the map draws, labelled, to choose what to
// redraw. `&kinds=15,16` shows only those battlemap kinds (and no furniture or props), `&sq=96` draws
// them at that many px a square (default 48), `&ground=948c80` on that colour with their shadows as the battlemap casts
// them. `&items=bed,chair` shows only those furniture and props
// (each in both orientations; no battlemap objects; `&looks=1` every look of each; `&floor=wood` on boards; `&nolabels=1` unlabelled, for blind crops), `&sq=` then sizing their squares (default 44). Battlemap objects come from the atlas (all variants); building furniture and
// underground props are drawn by InteriorLayer exactly as in the app, one per little room. `&turn=1` shows how
// things look turned by hand instead: battlemap props that may turn (`TURNABLE`, and the other candidates) at four
// turns on grass with their shadows, and furniture and props with a back at each of their four sides. Last, a
// palace's forecourt as the battlemap draws it (garden wall, gate piers, open gates, gravel walks; `&items=forecourt`
// alone, at `&sq=` px a square, default 64); town walls by culture group (`&items=townwalls` alone, default 16, `&ruins=1`
// every panel ruined); the countryside's hedgerows, dry-stone walls, fences and windmill sails
// (`&items=countryside`, or with `&kinds=62` or `63`, at `&sq=`, default 32); and a temple's pieces in each god's look (`&items=temple` alone,
// default 56). `&items=civic` shows the guild and civic pieces and the stable stall; `&items=crates` the crates. `&items=terrain` (alone, at
// `&sq=` px a square, default 34) shows underground terrain as the floor shader paints it: a room each of shallow
// water, deep water, a chasm and a rubble slope, a pool crossed by a rope bridge and stepping stones, and a chasm
// bridged, in a dungeon's flagstones and again in a cave. `&items=dungeon4` (alone, default 48) shows the dungeon set as the DM
// sees it in play: portcullises down and raised, locks shut and open, keys in three colours, collapsed walls.
// `&items=cemetery` (alone; `&panels=`, `&sq=`) shows the cemetery props and a cemetery per culture group.
// `&items=flatroofs` (alone; `&sq=`, default 24) shows dry-culture flat roofs as the battlemap's roof mesh draws them.
// `&items=harbour` (alone; `&sq=`, default 48) shows the harbour batch: boats, bollards, cranes, net racks and buoys on
// water or a quay, then the vector pieces (breakwater armour, a cog, a lighthouse's lantern) close up and in a harbour.
// `&items=falls` (alone; `&sq=`, default 16) shows waterfalls on the battlemap, small and big, with and without the
// hidden cave, then the map's marks at a few widths.
// `&items=breakwaters` and `&items=piers` (alone; `&sq=`, default 48) show the breakwater armour and the timber
// piers, bridges and quays (`dev/galleryTimber.ts`).
// `&items=fences` (alone; `&sq=`, default 48) shows the fence and wall pieces in runs with a gate, and today's hedge,
// wattle and dry-stone wall beside them.
// `&scale=1` draws every battlemap kind at exactly `&sq=` px a square (default 44, never shrunk to fit a cell) on a faint
// 5-ft grid with a 2-ft body disc beside it, and a body disc on a free floor square of each furniture and prop room.
// `&panels=streets` (alone) shows the street's drain grate and sewer manhole at true size with the cart, barrels,
// crates, lamp post and a body disc, on cobbles and on plain ground. `&panels=plaza` (alone; `&sq=`, default 32; `&set=2` the planter, cross and mound) shows a
// square's fountain and dais at three radii on six grounds. `scripts/galleryshot.mjs` screenshots the lot.
// The page sets `window.__galleryReady` when it has drawn, and `window.__galleryKinds` (the catalog's ids).
import { Application, Container, Geometry, GlProgram, Graphics, Mesh, Shader, Sprite, Text, UniformGroup, type TextStyleOptions } from 'pixi.js';
import init, { battlemap_catalog_json, under_catalog_json } from '../gen/pkg/worldgen_wasm.js';
import type { Shape } from '../gen/battlePrep';
import type { KindInfo } from '../gen/client';
import type { Interior, InteriorItem, UnderCatalog } from '../gen/protocol';
import type { DoorState } from '../play/state';
import { BATTLE_GROUPS, ITEM_GROUPS, looks as insideLooks } from '../editor/itemGroups';
import { looks, PX, TREE_KINDS, UPRIGHT_FOOT, VARIANTS, type Atlas } from '../render/atlas';
import { PROPOSED_FINDS } from '../render/atlas/finds';
import { PROPOSED_FINDS_2B } from '../render/atlas/finds2b';
import { buildAtlas } from '../render/atlas/build';
import { loadSprites } from '../render/spriteCode';
import { drawnTurned, dropShadowOf, isStanding, LONG_SHADOW, OWN_SHADOW, SPARSE, TURNABLE } from '../render/BattlemapLayer';
import { drawBastion, drawForecourtGate, drawGardenWalls, drawGate, drawGatePier, drawGravelWalk, drawWalls, drawWallTower, topGrid } from '../render/walls';
import { drawDais, drawStructures } from '../render/battlemap/structures';
import { groundColour, STONE_TONES, type PlazaGround } from '../render/battlemap/plaza';
import { drawBounds, drawSails, DRY_WALL, FENCE, HEDGE, SAILS } from '../render/countryside';
import { GOD_NAMES, ORIENTED } from '../render/furniture';
import { hearth as drawHearth } from '../render/furniture/home';
import { lifeSize } from '../render/furniture/lifesize';
import { rng } from '../render/atlas';
import { drawBreakwaterArmour, drawCog, drawLantern } from '../render/harbourShapes';
import { caveScale, caveSpot, drawCaveMark, drawFall, drawFallCaveBy, drawFallCaveThrough, drawFallMark, poolRadius, sheetRun } from '../render/fallShapes';
import { breakwaters, piers } from './galleryTimber';
import { flatRoofs } from './galleryRoofs';
import { wonders } from './galleryWonders';
import { BACKED, InteriorLayer, ON_WALL } from '../render/InteriorLayer';
import { thumbSheet, type ThumbTile } from '../render/thumbs';
import groundFragment from '../render/shaders/ground.frag?raw';
import terrainVertex from '../render/shaders/terrain.vert?raw';

/** Building furniture (`interior::item_info`), with a typical size in squares. */
const FURNITURE: [string, number, number][] = [
  ['bed', 1, 2], ['bed', 2, 2], ['cot', 1, 2], ['chest', 1, 1], ['wardrobe', 1, 1], ['sideboard', 2, 1], ['shelf', 2, 1], ['bookcase', 2, 1],
  ['barrel', 1, 1], ['keg_rack', 2, 1], ['crate', 1, 1], ['crate', 2, 2], ['table', 1, 1], ['table', 2, 1], ['long_table', 3, 1], ['desk', 2, 1],
  ['display', 2, 1], ['chair', 1, 1], ['bench', 2, 1], ['pew', 3, 1], ['pew', 2, 1], ['couch', 2, 1], ['armchair', 1, 1], ['piano', 2, 1], ['billiard_table', 3, 2], ['washstand', 1, 1], ['long_clock', 1, 1], ['dresser', 2, 1], ['booth_table', 1, 1], ['booth_seat', 1, 1],
  ['bar', 3, 1], ['counter', 2, 1], ['hearth', 2, 1], ['oven', 1, 1], ['forge', 2, 2], ['anvil', 1, 1], ['vat', 2, 2],
  ['cauldron', 1, 1], ['workbench', 2, 1], ['alchemy_bench', 2, 1], ['weapon_rack', 1, 1], ['weapon_rack', 2, 1], ['rack', 1, 2], ['cage', 2, 2], ['cage', 1, 1],
  ['altar', 2, 1], ['statue', 1, 1], ['pillar', 1, 1], ['sarcophagus', 1, 2], ['bell', 2, 2], ['throne', 1, 1], ['rug', 2, 3], ['rug', 2, 2], ['rug', 2, 1],
  ['bath', 1, 2], ['bath', 2, 2], ['bucket', 1, 1], ['water_jar', 1, 1], ['planter', 1, 1], ['planter', 2, 1], ['washing_line', 3, 1], ['awning', 3, 2], ['roof_dome', 4, 4], ['trapdoor', 1, 1], ['winch', 1, 1], ['millstones', 2, 2], ['spur_wheel', 2, 2], ['telescope', 2, 2], ['barricade', 2, 1],
  ['stage', 3, 2], ['spiral_stair', 1, 1], ['spiral_stair', 2, 2], ['link_down', 1, 1], ['lighthouse_lamp', 1, 1], ['lighthouse_lamp', 2, 2],
  ['throne_dais', 4, 2], ['throne_dais', 3, 2], ['low_dais', 3, 2], ['chair_of_office', 1, 1], ['high_table', 4, 1], ['carpet_runner', 1, 5], ['carpet_runner', 2, 4],
  ['tapestry', 3, 1], ['tapestry', 2, 1], ['wall_banner', 1, 1], ['standing_banner', 1, 1], ['font', 1, 1], ['cloister_well', 2, 2],
  ['dance_floor', 5, 5], ['dance_floor', 4, 3], ['harpsichord', 1, 2], ['musicians_corner', 2, 2], ['refreshment_table', 3, 1], ['refreshment_table', 2, 1],
  ['garden_path', 1, 4], ['garden_path', 3, 2],
  ['god_statue', 1, 1], ['god_statue', 2, 1], ['candle_stand', 1, 1], ['carved_screen', 1, 1], ['carved_screen', 2, 1], ['carved_screen', 3, 1], ['screen_gate', 1, 1], ['screen_gate', 2, 1], ['side_altar', 1, 1], ['side_altar', 2, 1],
  ['yurt_hearth', 2, 2], ['yurt_hearth', 1, 1], ['yurt_pallet', 2, 1], ['painted_chest', 1, 1], ['floor_cushion', 1, 1],
  ['strongbox', 1, 1], ['counting_desk', 2, 1], ['job_board', 2, 1], ['stable_stall', 1, 2], ['hay', 1, 1], ['guild_arms', 1, 1], ['guild_arms', 2, 1], ['council_table', 4, 2], ['council_table', 6, 2],
];

/** Named sets for `&items=`: the guild and civic batch. */
const SETS: Record<string, string[]> = {
  civic: ['strongbox', 'counting_desk', 'job_board', 'stable_stall', 'guild_arms', 'council_table'],
  // (Roadmap 7 P8: the lighthouse's tower top and its lamp room's lamp and stair.)
  lighthouse: ['lighthouse', 'lighthouse_lamp'],
  // (Roadmap 7 P8: the yard's crates and the furniture crate, redrawn with bolder ink.)
  crates: ['crates', 'crate'],
};

/** Underground props (`under::item` and the ways in and out), with their sizes in squares. */
const UNDER: [string, number, number][] = [
  ['exit', 1, 1], ['up', 1, 1], ['down', 1, 1], ['tunnel', 1, 1], ['trapdoor', 1, 1], ['ladder', 1, 1], ['grate_ladder', 1, 1], ['outfall', 1, 1], ['pipe', 1, 1],
  ['trap', 1, 1], ['cave_in', 1, 1], ['pit', 2, 2], ['well', 1, 1], ['stalagmite', 1, 1], ['rock_column', 1, 1], ['boulder', 2, 2],
  ['crystal', 1, 1], ['fungus', 1, 1], ['mushroom', 1, 1], ['mushroom', 2, 2], ['toadstool', 1, 1], ['shelf_fungus', 1, 1], ['mycelium', 1, 1], ['web', 1, 1], ['cobweb', 1, 1], ['guano', 2, 2], ['moss', 1, 1],
  ['obsidian', 1, 1], ['basalt', 1, 1], ['vent', 1, 1], ['sulfur', 1, 1], ['scorched', 1, 2], ['glass_pool', 2, 2],
  ['bones', 1, 1], ['skeleton', 1, 2], ['skulls', 1, 1], ['campfire', 1, 1], ['rubble', 1, 1], ['debris', 1, 1], ['rat_nest', 1, 1], ['nest', 1, 1], ['ice', 1, 1], ['ice_sheet', 2, 2],
  ['timber', 1, 1], ['rail', 1, 1], ['ore_cart', 1, 1], ['ore_vein', 1, 1], ['tools', 1, 1], ['lantern', 1, 1], ['winch', 1, 1],
  ['powder', 1, 1], ['bedroll', 1, 2], ['cot', 1, 2], ['urn', 1, 1], ['brazier', 1, 1], ['candles', 1, 1], ['sarcophagus', 1, 2],
  ['effigy', 1, 2], ['coffin', 1, 2], ['niche', 1, 1], ['offering', 1, 1], ['chains', 1, 1], ['sconce', 1, 1], ['banner', 1, 1],
  ['iron_maiden', 1, 1], ['stocks', 2, 1], ['cage', 2, 2], ['rack', 1, 2], ['weapon_rack', 1, 1], ['chest', 1, 1], ['hoard', 1, 1],
  ['dais', 3, 2], ['fountain', 2, 2], ['statue', 1, 1], ['pillar', 1, 1], ['sacks', 1, 1], ['bookshelf', 1, 2], ['rug', 2, 3],
  ['table', 1, 2], ['crate', 1, 1], ['barrel', 1, 1], ['altar', 2, 1], ['glyph', 2, 2], ['collapsed_wall', 2, 1],
  ['throne', 1, 1], ['chair_of_office', 1, 1], ['steps', 1, 1], ['climb_ladder', 1, 1], ['wall_stub', 3, 1], ['wall_stub', 2, 1], ['fallen_column', 3, 1],
  ['arcane_workbench', 2, 1], ['arcane_focus', 1, 1], ['bone_mound', 2, 2], ['totem', 1, 1], ['scaffold', 3, 2], ['cracked_floor', 1, 1], ['flooded_pit', 1, 1], ['spiked_pit', 3, 2], ['spiked_pit', 2, 2], ['sand_hatch', 1, 1], ['post', 1, 1], ['post', 3, 1],
];

const LABEL: TextStyleOptions = { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0x2a2219 };
const HEAD: TextStyleOptions = { fontFamily: 'Georgia, serif', fontSize: 22, fill: 0x1d1a14, fontWeight: 'bold' };
/** Screen px per 5-ft square for furniture and props. */
const ITEM_SQ = 44;
const SLOT = 4;

/** One room per item in a grid of `cols` (each `size` squares, rock between them); an item may give the
 * side its back is against (0-3), its label and its look. Items too big for a room follow in rows of
 * their own, in rooms big enough for the biggest of them. */
function sampler(id: string, fn: string, items: [string, number, number, number?, string?, number?][], cols: number, size = SLOT): { it: Interior; spots: [string, number, number][]; discs: [number, number][] } {
  const fits = (w: number, h: number) => w <= size && h <= size;
  const small = items.filter(([, w, h]) => fits(w, h)).length;
  const big = Math.max(size, ...items.filter(([, w, h]) => !fits(w, h)).map(([, w, h]) => Math.max(w, h) + 1));
  const bigCols = Math.max(1, Math.floor((cols * (size + 1)) / (big + 1)));
  const rows = Math.ceil(small / cols);
  const bigRows = Math.ceil((items.length - small) / bigCols);
  const [nx, ny] = [Math.max(cols * (size + 1), bigCols * (big + 1)) + 1, rows * (size + 1) + bigRows * (big + 1) + 1];
  const cells = new Array<number>(nx * ny).fill(-1);
  const furniture: InteriorItem[] = [];
  const rooms: Interior['levels'][number]['rooms'] = [];
  const spots: [string, number, number][] = [];
  const discs: [number, number][] = [];
  let [ks, kb] = [0, 0];
  items.forEach(([kind, w, h, back, label, variant], k) => {
    // Its room: the next in the grid, or past the grid in the big rooms' rows.
    const room = fits(w, h) ? size : big;
    const n = fits(w, h) ? ks++ : kb++;
    const per = fits(w, h) ? cols : bigCols;
    const [x0, y0] = [1 + (n % per) * (room + 1), 1 + (fits(w, h) ? 0 : rows * (size + 1)) + Math.floor(n / per) * (room + 1)];
    for (let j = 0; j < room; j++) for (let i = 0; i < room; i++) cells[(y0 + j) * nx + x0 + i] = k;
    rooms.push({ kind: ' ', squares: room * room, raise_ft: 0, center: [x0 + room / 2, y0 + room / 2] });
    // Against the room's top wall, centred (props on a wall find the rock behind them).
    const x = x0 + Math.floor((room - w) / 2);
    // With a side set: in the middle of the room, so only the side makes it face.
    const y = back === undefined ? y0 : y0 + Math.floor((room - h) / 2);
    furniture.push({ kind, name: kind, x, y, w, h, cover: 0, blocks_move: false, height_ft: 3, ...(back === undefined ? {} : { back }), ...(variant === undefined ? {} : { variant }) });
    // A free floor square for the body disc (`&scale=1`): the last the piece doesn't cover, from the room's far corner.
    free: for (let j = room - 1; j >= 0; j--) for (let i = room - 1; i >= 0; i--) {
      const [sx, sy] = [x0 + i, y0 + j];
      if (sx >= x && sx < x + w && sy >= y && sy < y + h) continue;
      discs.push([sx + 0.5, sy + 0.5]);
      break free;
    }
    spots.push([label ?? (w === 1 && h === 1 && kind === 'table' ? 'table (round)' : `${kind.replace(/_/g, ' ')}${w * h > 1 ? ` ${w}×${h}` : ''}`), x0, y0 + room]);
  });
  // (`&floor=wood`: rooms above ground, so their floors are boards, not flags.)
  const z = new URLSearchParams(location.search).get('floor') === 'wood' ? 0 : -1;
  const level = { z, name: '', elevation_ft: 0, cells, rooms, walls: [], doors: [], windows: [], furniture, roof: false, has_stairs: false, natural: false };
  return { it: { id, settlement: 0, building: 0, name: null, function: fn, origin: [0, 0], axis: [1, 0], across: [0, 1], nx, ny, levels: [level], entry_level: 0, stairs: [0, 0, 0, 0] }, spots, discs };
}

/** A faint 5-ft grid over the box `hw` x `hh` either side of (`cx`, `cy`), its squares centred on that point (`s` px a square). */
function fiveFootGrid(g: Graphics, cx: number, cy: number, hw: number, hh: number, s: number) {
  for (let x = cx - (Math.floor((hw - s / 2) / s) + 0.5) * s; x < cx + hw; x += s) if (x > cx - hw) g.moveTo(x, cy - hh).lineTo(x, cy + hh);
  for (let y = cy - (Math.floor((hh - s / 2) / s) + 0.5) * s; y < cy + hh; y += s) if (y > cy - hh) g.moveTo(cx - hw, y).lineTo(cx + hw, y);
  g.stroke({ width: 1, color: 0x000000, alpha: 0.12 });
}

/** A human's size from above, for scale: a flat disc 2 ft across (0.4 square) with a thin ink outline. */
function bodyDisc(g: Graphics, x: number, y: number, sq: number) {
  g.circle(x, y, 0.2 * sq).fill(0xe9dfc4).stroke({ width: 1, color: 0x1d1a14 });
}

/** The dungeon set (`&items=dungeon4`): pairs of rooms with a door between them as the DM sees them in play
 * (portcullis down, raised, locked; locked doors shut and unlocked), keys in three colours, and collapsed walls
 * of each size against a wall. Returns the level, the doors' states and the labels' spots. */
function dungeonSet(): { it: Interior; states: DoorState[]; spots: [string, number, number][] } {
  type Pair = [string, string, number, DoorState, boolean];
  // (Label, door kind, lock colour, its state, the rooms one above the other.)
  const pairs: Pair[] = [
    ['portcullis down', 'portcullis', 0, {}, false],
    ['portcullis raised', 'portcullis', 0, { open: true }, false],
    ['portcullis, red lock', 'portcullis', 1, {}, false],
    ['portcullis, blue lock off', 'portcullis', 5, { unlocked: true }, false],
    ['door, yellow lock', 'door', 3, {}, false],
    ['door, green lock off', 'door', 4, { unlocked: true }, false],
    ['portcullis down (N-S)', 'portcullis', 0, {}, true],
    ['portcullis raised (N-S)', 'portcullis', 0, { open: true }, true],
    ['door, purple lock (N-S)', 'door', 6, {}, true],
    ['door, white lock off (N-S)', 'door', 7, { unlocked: true }, true],
  ];
  const item = (kind: string, x: number, y: number, w: number, h: number, extra: Partial<InteriorItem> = {}): InteriorItem => ({ kind, name: kind, x, y, w, h, cover: 0, blocks_move: false, height_ft: 0, ...extra });
  // (Room size, its piece, label.)
  const singles: [number, InteriorItem, string][] = [
    [3, item('key', 1, 1, 1, 1, { variant: 1 }), 'key, red'],
    [3, item('key', 1, 1, 1, 1, { variant: 5 }), 'key, blue'],
    [3, item('key', 1, 1, 1, 1, { variant: 3 }), 'key, yellow'],
    [4, item('collapsed_wall', 1, 0, 1, 1), 'collapsed wall 1×1'],
    [4, item('collapsed_wall', 1, 0, 2, 1), 'collapsed wall 2×1'],
    [4, item('collapsed_wall', 1, 0, 2, 2), 'collapsed wall 2×2'],
    [4, item('collapsed_wall', 0, 1, 1, 2, { back: 3 }), 'collapsed wall 1×2 (west)'],
    [4, item('collapsed_wall', 1, 2, 2, 2, { back: 2 }), 'collapsed wall 2×2 (south)'],
  ];
  const [nx, ny] = [43, 18];
  const cells = new Array<number>(nx * ny).fill(-1);
  const rooms: Interior['levels'][number]['rooms'] = [];
  const walls: Interior['levels'][number]['walls'] = [];
  const doors: Interior['levels'][number]['doors'] = [];
  const furniture: InteriorItem[] = [];
  const states: DoorState[] = [];
  const spots: [string, number, number][] = [];
  const room = (x0: number, y0: number, w: number, h: number) => {
    const k = rooms.length;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cells[(y0 + j) * nx + x0 + i] = k;
    rooms.push({ kind: ' ', squares: w * h, raise_ft: 0, center: [x0 + w / 2, y0 + h / 2] });
    return k;
  };
  pairs.forEach(([label, kind, lock, st, vertical], n) => {
    // Six pairs side by side (7 squares each) in the first row, the rest under them (4 squares each).
    const [x0, y0] = vertical ? [1 + (n - 6) * 4, 5] : [1 + n * 7, 1];
    const [w, h] = [3, 3];
    const a = room(x0, y0, w, h);
    const b = vertical ? room(x0, y0 + 3, w, h) : room(x0 + 3, y0, w, h);
    if (vertical) {
      walls.push({ a: [x0, y0 + 3], b: [x0 + 1, y0 + 3], exterior: false }, { a: [x0 + 2, y0 + 3], b: [x0 + 3, y0 + 3], exterior: false });
      doors.push({ a: [x0 + 1, y0 + 3], b: [x0 + 2, y0 + 3], kind, rooms: [a, b], ...(lock ? { lock } : {}) });
    } else {
      walls.push({ a: [x0 + 3, y0], b: [x0 + 3, y0 + 1], exterior: false }, { a: [x0 + 3, y0 + 2], b: [x0 + 3, y0 + 3], exterior: false });
      doors.push({ a: [x0 + 3, y0 + 1], b: [x0 + 3, y0 + 2], kind, rooms: [a, b], ...(lock ? { lock } : {}) });
    }
    states.push(st);
    spots.push([label, x0, vertical ? y0 + 6 : y0 + 3]);
  });
  singles.forEach(([size, f, label], n) => {
    // Keys beside the upright pairs, collapsed walls in a row under them.
    const [x, y] = n < 3 ? [17 + n * 4, 6] : [1 + (n - 3) * 5, 13];
    room(x, y, size, size);
    furniture.push({ ...f, x: f.x + x, y: f.y + y });
    spots.push([label, x, y + size]);
  });
  const level = { z: -1, name: '', elevation_ft: 0, cells, rooms, walls, doors, windows: [], furniture, roof: false, has_stairs: false, natural: false };
  return { it: { id: 'u:dungeon-set', settlement: 0, building: 0, name: null, function: 'dungeon', origin: [0, 0], axis: [1, 0], across: [0, 1], nx, ny, levels: [level], entry_level: 0, stairs: [0, 0, 0, 0] }, states, spots };
}

/** Underground terrain (`&items=terrain`): a room each (7 x 6, the terrain against its top wall) of shallow
 * water, deep water, a chasm and a rubble slope; then a pool (deep in shallow) crossed by a rope bridge and
 * stepping stones, and a chasm with a rope bridge over it. `fn`: 'dungeon' (flagstones, square) or 'cave'. */
function terrainRooms(fn: 'dungeon' | 'cave'): Interior {
  const item = (kind: string, x: number, y: number, w: number, h: number): InteriorItem => ({ kind, name: kind, x, y, w, h, cover: 0, blocks_move: false, height_ft: 0 });
  const rooms: [number, number, InteriorItem[]][] = [
    [7, 6, [item('water_shallow', 1, 0, 5, 3)]],
    [7, 6, [item('water_deep', 1, 0, 5, 3)]],
    [7, 6, [item('chasm', 1, 0, 5, 3)]],
    [7, 6, [item('rubble_slope', 1, 0, 5, 3)]],
    [9, 7, [item('water_shallow', 0, 1, 9, 5), item('water_deep', 1, 2, 7, 3), item('rope_bridge', 0, 3, 9, 1), item('stepping_stone', 6, 1, 1, 1), item('stepping_stone', 6, 2, 1, 1), item('stepping_stone', 7, 4, 1, 1), item('stepping_stone', 6, 5, 1, 1)]],
    [7, 7, [item('chasm', 0, 2, 7, 3), item('rope_bridge', 3, 1, 1, 5)]],
    [7, 7, [item('chasm', 0, 2, 7, 3), item('stone_bridge', 0, 3, 7, 1)]],
    [7, 7, [item('chasm', 2, 0, 3, 7), item('stone_bridge', 3, 0, 1, 7)]],
  ];
  // Two rows: the four kinds, then the crossings.
  const rows = [rooms.slice(0, 4), rooms.slice(4)];
  const nx = Math.max(...rows.map((r) => r.reduce((a, [w]) => a + w + 1, 1)));
  const heights = rows.map((r) => Math.max(...r.map(([, h]) => h)));
  const ny = heights.reduce((a, h) => a + h + 1, 1);
  const cells = new Array<number>(nx * ny).fill(-1);
  const furniture: InteriorItem[] = [];
  const list: Interior['levels'][number]['rooms'] = [];
  let y0 = 1;
  rows.forEach((row, r) => {
    let x0 = 1;
    for (const [w, h, items] of row) {
      const k = list.length;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cells[(y0 + j) * nx + x0 + i] = k;
      list.push({ kind: ' ', squares: w * h, raise_ft: 0, center: [x0 + w / 2, y0 + h / 2] });
      for (const f of items) furniture.push({ ...f, x: f.x + x0, y: f.y + y0 });
      x0 += w + 1;
    }
    y0 += heights[r] + 1;
  });
  const level = { z: -1, name: '', elevation_ft: 0, cells, rooms: list, walls: [], doors: [], windows: [], furniture, roof: false, has_stairs: false, natural: fn === 'cave' };
  return { id: `u:terrain-${fn}`, settlement: 0, building: 0, name: null, function: fn, origin: [0, 0], axis: [1, 0], across: [0, 1], nx, ny, levels: [level], entry_level: 0, stairs: [0, 0, 0, 0] };
}

export async function runGallery(target: HTMLElement) {
  // The map page is a fixed full-screen canvas; this one scrolls.
  document.documentElement.style.overflow = 'auto';
  document.body.style.cssText = 'background:#efe6d2;overflow:auto;height:auto;position:static';
  target.style.cssText = 'position:static;height:auto';
  await init();
  // (The interior layers below draw with it: `sprites()`.)
  await loadSprites();
  const catalog = JSON.parse(battlemap_catalog_json()) as KindInfo[];
  (window as unknown as { __galleryKinds: number[] }).__galleryKinds = catalog.map((k) => k.id);
  // Kinds the item pickers have no group for (they show under "Other"): give them one in itemGroups.ts.
  const under = JSON.parse(under_catalog_json()) as UnderCatalog;
  const inside = [...under.props, ...under.building.furniture, ...under.building.props].map((p) => p.kind).filter((k) => !ITEM_GROUPS[k]);
  const grouped = new Set(BATTLE_GROUPS.flatMap(([, kinds]) => kinds));
  const outside = catalog.filter((k) => !grouped.has(k.id)).map((k) => k.name);
  if (inside.length || outside.length) console.warn('[gallery] in no picker group:', [...new Set(inside), ...outside].join(', '));
  const app = new Application();
  const width = Math.max(1200, window.innerWidth - 20);
  await app.init({ width, height: 400, background: 0xefe6d2, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
  InteriorLayer.renderer = app.renderer;
  target.appendChild(app.canvas);
  const root = new Container();
  let y = 16;
  const head = (s: string) => {
    const t = new Text({ text: s, style: HEAD });
    t.position.set(16, y);
    root.addChild(t);
    y += 40;
  };

  // Battlemap objects: every atlas frame, all variants, at about 48 px a square.
  const query = new URLSearchParams(location.search);
  const only = query.get('kinds')?.split(',').map(Number);
  const panel = query.get('panels');
  const pick = panel === 'streets' || panel === 'plaza' ? [panel] : panel === 'hearth' ? ['hearth_panel'] : query.get('items')?.split(',').flatMap((k) => SETS[k] ?? [k]);
  const trueScale = query.has('scale');
  // `&index=1`: a small number at each cell's corner (reading order); `window.__galleryOrder` lists what each stands for.
  const indexed = query.has('index');
  // `&family=battlemap|furniture|underground`: only that family's section (names in several families show in each otherwise).
  const family = query.get('family');
  const order: string[] = [];
  (window as unknown as { __galleryOrder: string[] }).__galleryOrder = order;
  const tag = (x: number, ty: number, n: number) => {
    const t = new Text({ text: String(n), style: { ...LABEL, fontSize: 11, fill: 0xffffff } });
    t.position.set(x + 2, ty + 1);
    const bg = new Graphics().rect(x, ty, t.width + 4, t.height + 2).fill({ color: 0x000000, alpha: 0.75 });
    root.addChild(bg, t);
  };
  const sq = Number(query.get('sq')) || (trueScale ? 44 : 48);
  const groundAll = query.has('ground') ? parseInt(query.get('ground') || '948c80', 16) : null;
  if (query.has('turn')) {
    turning(app, catalog, root, head, () => y, (v) => (y = v), width, sq);
    const bg = new Graphics().rect(0, 0, width, y).fill(0xefe6d2);
    app.stage.addChild(bg, root);
    app.renderer.resize(width, y);
    (window as unknown as { __galleryReady: boolean }).__galleryReady = true;
    // The pickers' thumbnail sheets, as they come out of `thumbSheet` (one canvas each).
    const atlas = buildAtlas(app.renderer, catalog);
    const sheets: [string, ThumbTile[]][] = [
      ['Battlemap', catalog.map((k) => ({ key: String(k.id), node: new Sprite(atlas.frames[k.id][0]) }))],
      ['Building', InteriorLayer.thumbs(false, FURNITURE.map(([kind, w, h]) => ({ kind, w, h, key: `${kind}:${w}x${h}` })))],
      ['Underground', InteriorLayer.thumbs(true, UNDER.map(([kind, w, h]) => ({ kind, w, h, key: `${kind}:${w}x${h}` })))],
    ];
    for (const [name, tiles] of sheets) {
      const n = tiles.length;
      const sheet = thumbSheet(app.renderer, tiles, 64);
      const h = document.createElement('h2');
      h.textContent = `${name} thumbnails (${sheet.rects.size} of ${n} on one sheet)`;
      h.style.cssText = 'font:bold 22px Georgia,serif;margin:16px';
      sheet.canvas.style.cssText = 'margin:0 16px;background:#cfc4ad';
      target.append(h, sheet.canvas);
    }
    return;
  }
  // (`&items=` naming battlemap kinds, as the `crates` set does, shows those kinds' frames too.)
  const pickKinds = pick?.length ? catalog.filter((info) => pick.includes(info.name)).map((info) => info.id) : [];
  if ((!pick || pickKinds.length) && (!family || family === 'battlemap')) {
    head(`Battlemap objects (atlas, ${catalog.length} kinds × ${VARIANTS} variants; market stalls 16, four to a row)`);
    const atlas = buildAtlas(app.renderer, catalog);
    const shown = only ?? (pickKinds.length ? pickKinds : undefined);
    kindCells(atlas, catalog.filter((info) => !shown || shown.includes(info.id)));
  }
  // Biome finds art batch 2a (proposed), a row a biome (`&items=finds2a` alone; `&biomes=0,1` only those of the six;
  // `&grounds=7e8c4c,c8b48a` each on those grounds; `&finds=` ids). Built into one atlas with the whole catalog, to show its height.
  // Batch 2b the same under `&items=finds2b`.
  for (const [tag, PROPOSED] of [['finds2a', PROPOSED_FINDS], ['finds2b', PROPOSED_FINDS_2B]] as const) {
    if (!pick?.includes(tag)) continue;
    const byId = new Map(catalog.map((k) => [k.id, k]));
    const fake = PROPOSED.map((p): KindInfo => ({ ...byId.get(p.like)!, id: p.id, name: `${p.name} (proposed)`, radius: p.radius, height_ft: p.height }));
    const atlas = buildAtlas(app.renderer, catalog.concat(fake));
    const without = buildAtlas(app.renderer, catalog);
    const noOaks = buildAtlas(app.renderer, catalog.concat(fake.filter((k) => !TREE_KINDS.has(k.id))));
    head(`Biome finds batch ${tag.slice(5)} (proposed): the atlas is ${without.shadow.source.height} px tall, ${atlas.shadow.source.height} with them${tag === 'finds2a' ? `, ${noOaks.shadow.source.height} with all but the oaks` : ''} (limit 4096)`);
    without.shadow.source.destroy();
    noOaks.shadow.source.destroy();
    const biomes = [...new Set(PROPOSED.map((p) => p.biome))];
    const pickBiomes = query.get('biomes')?.split(',').map(Number);
    // (`&finds=913,922`: only those ids, say the small ones at a bigger `&sq=`.)
    const pickIds = query.get('finds')?.split(',').map(Number);
    const rows = biomes
      .filter((_, i) => !pickBiomes || pickBiomes.includes(i))
      .map((b) => fake.filter((k, i) => PROPOSED[i].biome === b && (!pickIds || pickIds.includes(k.id))))
      .filter((list) => list.length);
    const grounds = query.get('grounds')?.split(',').map((h) => parseInt(h, 16));
    for (const gnd of grounds ?? [groundAll]) {
      if (grounds) head(`on #${gnd!.toString(16).padStart(6, '0')}`);
      for (const list of rows) kindCells(atlas, list, gnd);
    }
  }
  /** Battlemap kinds' frames, every look (and a tree's trunk-only frame under them), in rows of cells sized to
   * the widest; moves `y` past them. */
  function kindCells(atlas: Atlas, list: KindInfo[], ground = groundAll) {
    const scale = sq / PX;
    // On the ground, every frame at full size (as on the battlemap), with the ground round it.
    const widest = Math.max(...list.map((info) => atlas.frames[info.id][0].width));
    // `&scale=1`: a cell holds the biggest frame at true size with the 2-ft body disc beside it.
    const cell = trueScale ? Math.ceil(widest * scale) + Math.ceil(0.4 * sq) + 12 : Math.max(104, Math.ceil((sq / 48) * 104), ground === null ? 0 : Math.ceil(widest * scale + 64 * scale));
    const cellW = 4 * cell + 24;
    const per = Math.max(1, Math.floor((width - 32) / cellW));
    let rowH = 0;
    list.forEach((info, k) => {
        if (k % per === 0 && k) {
          y += rowH + 30;
          rowH = 0;
        }
        const x0 = 16 + (k % per) * cellW;
        // (A tree's trunk-only frame, the canopy toggle's, in a row of its own under its looks.)
        const trunk = TREE_KINDS.has(info.id) ? atlas.trunks[info.id] : undefined;
        const rows = Math.ceil(looks(info.id) / VARIANTS) + (trunk ? 1 : 0);
        for (let v = 0; v < looks(info.id) + (trunk ? 1 : 0); v++) {
          const isTrunk = v === looks(info.id);
          const s = new Sprite(isTrunk ? trunk : atlas.frames[info.id][v]);
          if (isTrunk) {
            if (!query.has('nolabels')) {
              const t = new Text({ text: 'canopy off: trunk', style: LABEL });
              t.position.set(x0 + cell + 8, y + Math.floor(v / VARIANTS) * cell + cell / 2 - 6);
              root.addChild(t);
            }
          }
          const fit = trueScale ? scale : Math.min(scale, (cell - 4) / s.texture.width);
          const [cx, cy] = trueScale
            ? [x0 + (cell - Math.ceil(0.4 * sq) - 12) / 2 + (v % VARIANTS) * cell, y + cell / 2 + Math.floor(v / VARIANTS) * cell]
            : [x0 + cell / 2 + (v % VARIANTS) * cell, y + cell / 2 + Math.floor(v / VARIANTS) * cell];
          if (trueScale) {
            const half = (cell - Math.ceil(0.4 * sq) - 12) / 2;
            const g = new Graphics();
            if (ground !== null) g.rect(cx - half, cy - cell / 2 + 2, half * 2, cell - 4).fill(ground);
            // The 5-ft grid, a square centred on the sprite, under it.
            fiveFootGrid(g, cx, cy, half, cell / 2 - 2, sq);
            bodyDisc(g, cx + half + 6 + 0.2 * sq, cy, sq);
            root.addChild(g);
            if (ground !== null && isStanding(info) && !isTrunk) root.addChild(dropShadow(atlas, info, cx, cy, fit));
            s.scale.set(fit);
            s.anchor.set(0.5);
            s.position.set(cx, cy);
            root.addChild(s);
            continue;
          }
          if (ground !== null) {
            root.addChild(new Graphics().rect(cx - cell / 2 + 2, cy - cell / 2 + 2, cell - 4, cell - 4).fill(ground));
            if (isStanding(info) && !isTrunk) root.addChild(dropShadow(atlas, info, cx, cy, fit));
          }
          s.scale.set(fit);
          s.anchor.set(0.5);
          s.position.set(cx, cy);
          root.addChild(s);
        }
        order.push(`${info.id} ${info.name}`);
        if (indexed) tag(x0, y, order.length);
        if (!query.has('nolabels')) {
          const t = new Text({ text: `${info.id} ${info.name.replace(/_/g, ' ')} (r ${info.radius})`, style: LABEL });
          t.position.set(x0, y + rows * cell + 2);
          root.addChild(t);
        }
        rowH = Math.max(rowH, rows * cell + 2);
      });
    y += rowH + 50;
  }

  // Building furniture and underground props, drawn as in the app.
  const SQ = pick ? Number(query.get('sq')) || ITEM_SQ : ITEM_SQ;
  // `&looks=1`: every look of each chosen piece, labelled with it.
  const allLooks = query.has('looks');
  type Spot = [string, number, number, number?, string?, number?];
  const chosen = (list: [string, number, number][], underground: boolean): Spot[] =>
    pick
      ? list
          .filter(([k]) => pick.includes(k))
          .flatMap(([k, w, h]): [string, number, number][] => (w === h ? [[k, w, h]] : [[k, w, h], [k, h, w]]))
          .flatMap(([k, w, h]): Spot[] => (allLooks ? Array.from({ length: insideLooks(k, underground) }, (_, v): Spot => [k, w, h, undefined, `${k.replace(/_/g, ' ')} ${w}×${h} · ${v}`, v]) : [[k, w, h]]))
      : list;
  // Rooms big enough for the biggest piece shown.
  const slot = Math.max(SLOT, ...(pick ? FURNITURE.filter(([k]) => pick.includes(k)).map(([, w, h]) => Math.max(w, h) + 1) : []));
  const cols = Math.max(4, Math.floor((width - 32) / ((slot + 1) * SQ)));
  for (const [title, id, fn, items] of [
    ['Building furniture (item atlas)', 'b:gallery', 'house', FURNITURE],
    ['Underground props (item atlas)', 'u:gallery', 'dungeon', UNDER],
  ] as const) {
    if (only) break;
    if (family && family !== (id.startsWith('u') ? 'underground' : 'furniture')) continue;
    const list = chosen(items as unknown as [string, number, number][], id.startsWith('u'));
    if (!list.length) continue;
    head(title);
    const { it, spots, discs } = sampler(id, fn, list, cols, slot);
    const layer = new InteriorLayer(it, 0, false, false, { player: false, doors: null });
    const holder = new Container();
    holder.addChild(layer.container);
    holder.scale.set(SQ);
    holder.position.set(16, y);
    // The layer dims the map behind it: none here.
    layer.container.children[0].visible = false;
    root.addChild(holder);
    if (trueScale) {
      const g = new Graphics();
      for (const [gx, gy] of discs) bodyDisc(g, 16 + gx * SQ, y + gy * SQ, SQ);
      root.addChild(g);
    }
    if (indexed) {
      [...spots].sort((a, b) => a[2] - b[2] || a[1] - b[1]).forEach(([label, gx, gy]) => {
        order.push(label);
        tag(16 + gx * SQ, y + (gy - 0.95) * SQ, order.length);
      });
    }
    for (const [label, gx, gy] of query.has('nolabels') ? [] : spots) {
      const t = new Text({ text: label, style: { ...LABEL, fill: id.startsWith('u') ? 0xf3ead8 : 0x2a2219, fontSize: 12 } });
      t.position.set(16 + gx * SQ + 2, y + (gy - 0.95) * SQ);
      root.addChild(t);
    }
    y += it.ny * SQ + 40;
  }

  // A temple's pieces in each god's look, a row a god (`&items=temple` alone, at `&sq=` px a square).
  if (!only && (!pick || pick.includes('temple'))) {
    head("Temple pieces by the god's kind: statue, candle stand, carved screen and its gate, side altar");
    const tsq = pick ? Number(query.get('sq')) || 56 : ITEM_SQ;
    const pieces: [string, number, number][] = [['god_statue', 1, 1], ['god_statue', 2, 1], ['candle_stand', 1, 1], ['carved_screen', 2, 1], ['screen_gate', 1, 1], ['side_altar', 1, 1], ['side_altar', 2, 1]];
    const list: Spot[] = GOD_NAMES.flatMap((name, v) => pieces.map(([k, w, h]): Spot => [k, w, h, undefined, `${k.replace(/_/g, ' ')} ${w}×${h} · ${name}`, v]));
    const { it, spots } = sampler('b:temple', 'temple', list, pieces.length, 3);
    const layer = new InteriorLayer(it, 0, false, false, { player: false, doors: null });
    const holder = new Container();
    holder.addChild(layer.container);
    holder.scale.set(tsq);
    holder.position.set(16, y);
    layer.container.children[0].visible = false;
    root.addChild(holder);
    for (const [label, gx, gy] of query.has('nolabels') ? [] : spots) {
      const t = new Text({ text: label, style: { ...LABEL, fontSize: 10 } });
      t.position.set(16 + gx * tsq + 2, y + (gy - 0.95) * tsq);
      root.addChild(t);
    }
    y += it.ny * tsq + 40;
  }

  // Underground terrain as the shader paints it (`&items=terrain` alone).
  if (!only && (!pick || pick.includes('terrain'))) {
    const tsq = pick ? Number(query.get('sq')) || 34 : ITEM_SQ;
    for (const [title, fn] of [
      ['Terrain in a dungeon: shallow water, deep water, chasm, rubble slope; a pool and a chasm crossed', 'dungeon'],
      ['Terrain in a cave', 'cave'],
    ] as const) {
      head(title);
      const it = terrainRooms(fn);
      const layer = new InteriorLayer(it, 0, false, false, { player: false, doors: null });
      const holder = new Container();
      holder.addChild(layer.container);
      holder.scale.set(tsq);
      holder.position.set(16, y);
      layer.container.children[0].visible = false;
      root.addChild(holder);
      y += it.ny * tsq + 40;
    }
  }

  // The dungeon set: portcullises, locks, keys, collapsed walls (`&items=dungeon4` alone, at `&sq=` px a square).
  if (!only && (!pick || pick.includes('dungeon4'))) {
    head('Dungeon set: portcullis down and raised, locks shut and open (DM view), keys, collapsed walls');
    const dsq = pick ? Number(query.get('sq')) || 48 : ITEM_SQ;
    const { it, states, spots } = dungeonSet();
    const layer = new InteriorLayer(it, 0, false, false, { player: false, doors: (_loc, k) => states[k] ?? {} });
    const holder = new Container();
    holder.addChild(layer.container);
    holder.scale.set(dsq);
    holder.position.set(16, y);
    layer.container.children[0].visible = false;
    root.addChild(holder);
    for (const [label, gx, gy] of query.has('nolabels') ? [] : spots) {
      const t = new Text({ text: label, style: { ...LABEL, fill: 0xf3ead8, fontSize: 11 } });
      t.position.set(16 + gx * dsq + 2, y + (gy - 0.6) * dsq);
      root.addChild(t);
    }
    y += it.ny * dsq + 40;
  }

  // A palace's forecourt as the battlemap draws it (`&items=forecourt` alone).
  if (!only && (!pick || pick.includes('forecourt') || pick.includes('garden_path'))) {
    head('Forecourt: low garden wall, gate piers, open gates (iron, timber), gravel walks (battlemap)');
    y = forecourt(root, y, width, query.has('nolabels'), Number(query.get('sq')) || PX);
  }

  // Town walls by culture group (`&items=townwalls` alone; `&ruins=1` all ruined).
  if (!only && (!pick || pick.includes('townwalls'))) {
    head('Town walls by culture group: curtain, corner and wall towers, gatehouse; a ruin; a star bastion (battlemap)');
    y = townWalls(root, y, width, query.has('nolabels'), Number(query.get('sq')) || 16, query.has('ruins'), query.get('panels'), app, catalog);
  }

  // Cemeteries: their props and one laid out per culture group (`&items=cemetery` alone).
  if (!only && pick?.includes('cemetery')) {
    head('Cemeteries: their props on graveyard grass, then one per culture group (battlemap)');
    y = cemeteries(app, catalog, root, y, width, query.has('nolabels'), Number(query.get('sq')) || 0, query.get('panels'));
  }

  // The harbour batch (`&items=harbour` alone).
  if (!only && pick?.includes('harbour')) {
    head('Harbour: boats and buoys afloat, quay props on paving, then breakwater armour, a cog and a lantern (battlemap)');
    y = harbour(app, catalog, root, y, width, query.has('nolabels'), Number(query.get('sq')) || 48);
  }

  // Waterfalls (`&items=falls` alone).
  if (!only && pick?.includes('falls')) {
    head('Waterfalls: lip, sheet, plunge pool, mist and wet rocks (battlemap), the hidden cave behind some (DM only); then the map marks');
    y = fallsPanel(root, y, width, query.has('nolabels'), Number(query.get('sq')) || 16);
  }

  // Breakwater armour and timber piers, bridges and quays (`&items=breakwaters`, `&items=piers`).
  if (!only && pick?.includes('breakwaters')) {
    head('Breakwaters: big rounded stones, one foam line on the water side (battlemap)');
    y = breakwaters(root, y, width, query.has('nolabels'), Number(query.get('sq')) || 48);
  }
  if (!only && pick?.includes('piers')) {
    head('Timber piers, a road bridge, a fenced deck and a shore quay (battlemap)');
    y = piers(root, y, width, query.has('nolabels'), Number(query.get('sq')) || 48);
  }
  // The lighthouse: its tower top from above, then its levels (`&items=lighthouse`).
  if (!only && pick?.includes('lighthouse')) {
    head('Lighthouse: the tower top from above (lit, dark; 34 and 35 ft towers), then its levels as generated: its winding stair up the wall from the stair foot to the lamp room');
    y = lighthouse(root, y, width, query.has('nolabels'), Number(query.get('sq')) || 64);
  }

  // The fences and walls, with a gate in each run (`&items=fences` alone).
  if (!only && pick?.includes('fences')) {
    head('Fences: picket, iron railing, stockade, low stone wall (dry-stone), high wall (garden wall), each with a gate; hedge, wattle (battlemap)');
    y = fences(app, catalog, root, y, width, query.has('nolabels'), Number(query.get('sq')) || 48);
  }

  // Drop shadows on the small props, before and after (`&items=shadows` alone).
  if (!only && pick?.includes('shadows')) {
    head('Shadows: small props on grass, before (v65) | after (every standing prop, sized by its height); ground marks get none (battlemap)');
    y = shadowsPanel(app, catalog, root, y, width, query.has('nolabels'), Number(query.get('sq')) || 48);
  }

  // Steps on a street and a footpath, as the ground shader draws them (`&items=stairs` alone).
  if (!only && pick?.includes('stairs')) {
    head('Stairs: a street flight in dressed stone, a footpath flight in timber, close and further out (ground shader treads)');
    y = stairsPanel(root, y, width, query.has('nolabels'), Number(query.get('sq')) || 48);
  }

  // The countryside's bounds and sails (`&items=countryside`, or with the fruit tree or water wheel kinds).
  if (pick?.includes('countryside') || only?.includes(62) || only?.includes(63)) {
    head('Countryside: hedgerow, dry-stone wall, fence (two chunks side by side, cut at the line between), windmill sails');
    y = countryside(root, y, Number(query.get('sq')) || 32);
  }

  // Flat roofs as the battlemap's roof mesh draws them (`&items=flatroofs` alone; `&sq=`, default 24).
  if (pick?.includes('flatroofs')) {
    head('Flat roofs: parapet coping lit to the NW, shaded to the SE, its cast shadow, hatched patches; flat clay and whitewash');
    y = flatRoofs(root, y, width, query.has('nolabels'), Number(query.get('sq')) || 24);
  }

  // What stands on a roof terrace, as the map draws it (`&items=terraces` alone; `&sq=`, default 46).
  if (pick?.includes('terraces')) {
    head('Roof terraces: stairs and stair houses; awnings; rugs; washing; jars, planters, benches and sacks; a roof lived on');
    y = flatRoofs(root, y, width, query.has('nolabels'), Number(query.get('sq')) || 46, true);
  }

  // The great tree in a piece of town (`&items=wonders` alone; `&sq=`, default 10; `&wonder=` one of them).
  if (!only && pick?.includes('wonders')) {
    head('The great tree: with its crown, as at town zoom, and without');
    y = wonders(root, y, width, query.has('nolabels'), Number(query.get('sq')) || 10, query.has('wonder') ? Number(query.get('wonder')) : null);
  }

  // The street's drain grate and sewer manhole at true size (`&panels=streets`).
  if (pick?.includes('streets')) {
    head('Streets: drain grate, sewer manhole, cart, barrels, crates, lamp post and a 2-ft body disc, at true size on cobbles and on plain ground');
    y = streets(app, catalog, root, y, width, query.has('nolabels'), sq);
  }

  // A square's fountain and dais on six grounds (`&panels=plaza`).
  if (pick?.includes('plaza')) {
    const set2 = query.get('set') === '2';
    const set3 = query.get('set') === '3';
    head(set3
      ? 'Plaza (set 3): ruin stair (going down east, then south) and graveyard mausoleum (door on the east, then south side; inside, a 5-ft stair going down west, then north, between two coffin lids) on six grounds, the 5-ft grid and a 2-ft body disc'
      : set2
      ? 'Plaza (set 2): planter 3 / 7 ft, market cross 5 / 7 ft and mound 6 / 10 ft (radius) on six grounds, the 5-ft grid and a 2-ft body disc'
      : 'Plaza: fountain 3 / 8 / 14 ft and dais 5 / 9 / 13 ft (radius) on six grounds, the 5-ft grid and a 2-ft body disc');
    y = plaza(root, y, query.has('nolabels'), Number(query.get('sq')) || 32, set2, set3);
  }

  // The hearth's four looks, against a north and an east wall, on flags and on boards (`&panels=hearth`).
  if (pick?.includes('hearth_panel')) {
    head('Hearth looks A-D (logs, ember bed, banked, laid cold): N and E walls, flags and boards, 5-ft grid, body disc');
    y = hearthPanel(root, y, query.has('nolabels'), Number(query.get('hsq')) || 132);
    head('The same at play size, 40 px a square');
    y = hearthPanel(root, y, query.has('nolabels'), 40, true);
  }

  const bg = new Graphics().rect(0, 0, width, y).fill(0xefe6d2);
  app.stage.addChild(bg, root);
  app.renderer.resize(width, y);
  (window as unknown as { __galleryReady: boolean }).__galleryReady = true;
}

/** `&panels=hearth` (alone; `&hsq=` px a square, default 132): the hearth (2 x 1, life size as the room draws it) with
 * each of its four looks in a column, a row each for a north and an east wall on stone flags and on timber boards
 * (`small`: two rows, unlabelled). */
function hearthPanel(root: Container, y0: number, nolabels: boolean, sq: number, small = false): number {
  const fires: [number, string][] = [[0, 'A: logs and flame'], [1, 'B: ember bed'], [2, 'C: banked'], [3, 'D: laid, cold']];
  const rows: [boolean, 'N' | 'E'][] = small ? [[false, 'N'], [true, 'E']] : [[false, 'N'], [false, 'E'], [true, 'N'], [true, 'E']];
  const C = 2.5;
  let y = y0;
  rows.forEach(([timber, wall], r) => {
    fires.forEach(([fire, label], col) => {
      const g = new Graphics();
      const n = wall === 'N';
      // The room's floor (all but the wall side), the wall, the 5-ft grid, the hearth, a body disc.
      const fl = n ? [0, 0.5, C, C] : [0, 0, 2, C];
      let seed = 17 + r * 7 + col;
      const next = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % 1000 / 1000;
      g.rect(fl[0], fl[1], fl[2] - fl[0], fl[3] - fl[1]).fill(timber ? 0x8a6440 : 0x8f897d);
      if (timber) {
        for (let yy = fl[1]; yy < fl[3] - 0.01; yy += 0.25)
          for (let xx = fl[0] - next() * 0.8; xx < fl[2]; xx += 1.2) {
            const [a, b] = [Math.max(fl[0], xx), Math.min(fl[2], xx + 1.2)];
            g.rect(a + 0.008, yy + 0.008, b - a - 0.016, 0.234).fill(mulHex(0x9c7450, 0.92 + next() * 0.14));
          }
      } else {
        for (let yy = fl[1], k = 0; yy < fl[3] - 0.01; yy += 0.5, k++)
          for (let xx = fl[0] - (k % 2) * 0.35; xx < fl[2]; xx += 0.7) {
            const [a, b] = [Math.max(fl[0], xx), Math.min(fl[2], xx + 0.7)];
            g.rect(a + 0.012, yy + 0.012, b - a - 0.024, Math.min(0.5, fl[3] - yy) - 0.024).fill(mulHex(0xa8a296, 0.92 + next() * 0.12));
          }
      }
      if (n) g.rect(0, 0.3, C, 0.2).fill(0x4a443c).stroke({ width: 0.03, color: 0x1d1a14 });
      else g.rect(2, 0, 0.2, C).fill(0x4a443c).stroke({ width: 0.03, color: 0x1d1a14 });
      for (const v of n ? [0.25, 1.25, 2.25] : [1, 2]) g.moveTo(v, n ? 0.5 : 0).lineTo(v, C);
      for (const v of [0.5, 1.5, 2.5]) g.moveTo(0, v).lineTo(n ? C : 2, v);
      g.stroke({ width: 1 / sq, color: 0x000000, alpha: 0.14 });
      const f = { kind: 'hearth', name: 'hearth', x: n ? 0.25 : 1, y: 0.5, w: n ? 2 : 1, h: n ? 1 : 2, cover: 0, blocks_move: true, height_ft: 5 } as InteriorItem;
      const back: [number, number] = n ? [0, -1] : [1, 0];
      const rnd = rng(fire * 7919 + f.w * 131 + f.h * 17 + 6 * 1009 + 104);
      if (!lifeSize(g, f, back, (g2) => drawHearth(g2, f, rnd, back, fire))) drawHearth(g, f, rnd, back, fire);
      g.scale.set(sq);
      g.position.set(16 + col * (C * sq + 12), y);
      root.addChild(g);
      const d = new Graphics();
      bodyDisc(d, 16 + col * (C * sq + 12) + 0.5 * sq, y + 2.05 * sq, sq);
      root.addChild(d);
      if (!nolabels && !small) {
        const t = new Text({ text: `${label} · ${wall} wall · ${timber ? 'boards' : 'flags'}`, style: { ...LABEL, fontSize: 12 } });
        t.position.set(16 + col * (C * sq + 12) + 4, y + 2);
        root.addChild(t);
      }
    });
    y += C * sq + 14;
  });
  return y + 30;
}

/** `&panels=streets`: a strip of cobbles and one of plain ground, on the 5-ft grid, each with the street's drain grate
 * and the sewer manhole (the battlemap's own `drawStructures`), a cart, barrels, crates and a lamp post (atlas
 * kinds 35, 33, 34, 50, two looks each) and a body disc, all at `sq` px a square. */
function streets(app: Application, catalog: KindInfo[], root: Container, y0: number, width: number, nolabels: boolean, sq: number): number {
  const ids = [35, 33, 34, 50];
  const atlas = buildAtlas(app.renderer, catalog.filter((c) => ids.includes(c.id)));
  const k = sq / PX;
  type Piece = { w: number; label: string; draw: (cx: number, cy: number) => void };
  const pieces: Piece[] = [];
  const entrance = (code: number): Graphics => drawStructures([{ kind: 4, size: code * PX, pts: [0, 0, PX, 0] }]);
  for (const [label, code] of [['drain grate', 3 << 4], ['sewer manhole', 5]] as const) {
    pieces.push({
      w: 2.4 * sq,
      label,
      draw: (cx, cy) => {
        const g = entrance(code);
        g.scale.set(k);
        g.position.set(cx, cy);
        root.addChild(g);
      },
    });
  }
  pieces.push({ w: 2.4 * sq, label: 'body disc, 2 ft', draw: (cx, cy) => root.addChild(new Graphics().circle(cx, cy, 0.2 * sq).fill(0xe9dfc4).stroke({ width: 1, color: 0x1d1a14 })) });
  for (const id of ids) {
    const info = catalog.find((c) => c.id === id);
    if (!info) continue;
    for (let v = 0; v < 2; v++) {
      const tex = atlas.frames[id][v];
      pieces.push({
        w: Math.max(2.4 * sq, tex.width * k + 0.4 * sq),
        label: `${id} ${info.name.replace(/_/g, ' ')} · ${v}`,
        draw: (cx, cy) => {
          const s = new Sprite(tex);
          s.anchor.set(0.5);
          s.scale.set(k);
          s.position.set(cx, cy);
          root.addChild(s);
        },
      });
    }
  }
  const tallest = Math.max(2 * sq, ...ids.flatMap((id) => (catalog.some((c) => c.id === id) ? [atlas.frames[id][0].height * k + 0.4 * sq] : [])));
  const rowH = Math.ceil(tallest / sq) * sq;
  let y = y0;
  for (const cobbled of [true, false]) {
    // Lay the pieces left to right, wrapping into rows; the strip is as tall as the rows.
    const x0 = 16;
    const slots: { p: Piece; cx: number; cy: number }[] = [];
    let [x, r] = [x0, 0];
    for (const p of pieces) {
      if (x + p.w > width - 16 && x > x0) [x, r] = [x0, r + 1];
      slots.push({ p, cx: x + p.w / 2, cy: y + r * (rowH + 22) + rowH / 2 });
      x += p.w;
    }
    const h = (r + 1) * (rowH + 22) - 22;
    const w = Math.floor((width - 32) / sq) * sq;
    const g = new Graphics().rect(x0, y, w, h).fill(cobbled ? 0x8f897d : 0xb8a888);
    if (cobbled) {
      // Cobbles: rows of rounded stones, a little varied (a fixed pattern, nothing random).
      let n = 7;
      for (let yy = y + 3, row = 0; yy < y + h; yy += 11, row++)
        for (let xx = x0 + 3 + (row % 2) * 7; xx < x0 + w - 8; xx += 14) {
          n = (n * 1103515245 + 12345) & 0x7fffffff;
          const t = (n >> 8) % 3;
          g.roundRect(xx, yy, 12, 9, 3).fill([0xa6a094, 0x9a9488, 0xaea89c][t]).stroke({ width: 0.8, color: 0x5d574c });
        }
    }
    fiveFootGrid(g, x0 + w / 2, y + h / 2, w / 2, h / 2, sq);
    root.addChild(g);
    for (const { p, cx, cy } of slots) {
      p.draw(cx, cy);
      if (!nolabels) {
        const t = new Text({ text: p.label, style: { ...LABEL, fontSize: 11 } });
        t.position.set(cx - p.w / 2 + 2, cy + rowH / 2 + 2);
        root.addChild(t);
      }
    }
    y += h + 44;
  }
  return y;
}

/** `&panels=plaza`: rows of grounds (granite flags, honey sandstone, grass, desert sand, snow, jungle mud), each with the
 * battlemap's own `drawDais` fountain and dais at a small, middle and large radius, the town's stone tone and the
 * surfaces as `BattlemapLayer` would pass them, on the 5-ft grid with a body disc, at `sq` px a square. */
function plaza(root: Container, y0: number, nolabels: boolean, sq: number, set2 = false, set3 = false): number {
  const grounds: { label: string; foot: number; nature: number; tone: number[] }[] = [
    { label: 'granite flags (north)', foot: 14, nature: 0, tone: STONE_TONES[0] },
    { label: 'honey sandstone (south)', foot: 14, nature: 2, tone: STONE_TONES[2] },
    { label: 'grass (west)', foot: 0, nature: 0, tone: STONE_TONES[1] },
    { label: 'desert sand (dry)', foot: 3, nature: 3, tone: STONE_TONES[3] },
    { label: 'snow (north)', foot: 4, nature: 4, tone: STONE_TONES[0] },
    { label: 'jungle mud (south)', foot: 6, nature: 1, tone: STONE_TONES[2] },
  ];
  // (kind, radius in feet)
  // (`&set=2`: planter, market cross and mound.)
  const cells: [number, number][] = set2 ? [[2, 3], [2, 7], [3, 5], [3, 7], [4, 6], [4, 10]] : [[1, 3], [1, 8], [1, 14], [0, 5], [0, 9], [0, 13]];
  // (`&set=3`: kind = entrance code 16 ruin stair, 32 mausoleum, in feet the width in squares times 5.)
  if (set3) cells.splice(0, cells.length, [16, 30], [16, 30], [32, 35], [32, 35]);
  const ws = cells.map(([, ft]) => (set3 ? ft / 5 + 1 : Math.ceil(2 * (ft / 5 + 1.1))));
  const hSq = set3 ? 7 : Math.max(...ws);
  const k = sq / PX;
  let y = y0;
  grounds.forEach((gd, row) => {
    const x0 = 16;
    const w = ws.reduce((a, b) => a + b, 0) * sq;
    const h = hSq * sq;
    const base = groundColour(gd.foot, gd.tone);
    const g = new Graphics().rect(x0, y, w, h).fill(base);
    if (gd.foot === 14) {
      // Flags in staggered courses (a fixed pattern).
      let n = 11 + row;
      for (let yy = y, r = 0; yy < y + h; yy += sq * 0.5, r++)
        for (let xx = x0 - (r % 2) * sq * 0.35; xx < x0 + w; xx += sq * 0.7) {
          n = (n * 1103515245 + 12345) & 0x7fffffff;
          const t = 0.94 + ((n >> 8) % 7) * 0.02;
          const [ax, bx] = [Math.max(x0, xx), Math.min(x0 + w, xx + sq * 0.7)];
          g.rect(ax + 1, yy + 1, bx - ax - 2, Math.min(sq * 0.5, y + h - yy) - 2).fill(mulHex(base, t));
        }
    } else {
      let n = 5 + row;
      for (let i = 0; i < (w * h) / (sq * sq) * 0.8; i++) {
        n = (n * 1103515245 + 12345) & 0x7fffffff;
        const px = x0 + ((n >> 4) % 10000) / 10000 * w;
        n = (n * 1103515245 + 12345) & 0x7fffffff;
        const py = y + ((n >> 4) % 10000) / 10000 * h;
        g.circle(px, py, sq * 0.08).fill({ color: mulHex(base, (n & 1) ? 0.9 : 1.08), alpha: 0.6 });
      }
    }
    fiveFootGrid(g, x0 + w / 2, y + h / 2, w / 2, h / 2, sq);
    root.addChild(g);
    let x = x0;
    cells.forEach(([kind, ft], col) => {
      const cw = ws[col] * sq;
      const [cx, cy] = [x + cw / 2, y + h / 2];
      const a3 = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
      const a = [Math.PI / 2, Math.PI * 0.25, Math.PI, Math.PI * 1.5, 0, Math.PI * 0.75][(col + row) % 6];
      const rp = (ft / 5) * PX;
      const ground: PlazaGround = { tone: gd.tone, foot: gd.foot, nature: gd.nature, wx: (col * 997 + row * 31) * PX, wy: (row * 1301 + col * 17) * PX };
      const f = set3
        ? drawStructures([{ kind: 4, size: kind * PX, pts: [0, 0, Math.cos(a3[col]) * PX, Math.sin(a3[col]) * PX] } as Shape], 0, 0, undefined, () => ground)
        : new Graphics();
      if (!set3) drawDais(f, { kind: 5, size: kind * PX, pts: [0, 0, Math.cos(a) * rp, Math.sin(a) * rp] } as Shape, ground);
      f.scale.set(k);
      f.position.set(set3 ? cx + (kind === 32 ? -0.5 : -0.75) * sq * (a3[col] === 0 ? 1 : a3[col] === Math.PI ? -1 : 0) : cx, set3 ? cy + (kind === 32 ? 0 : 0) * sq : cy);
      root.addChild(f);
      const d = new Graphics();
      bodyDisc(d, x + sq * 0.5, y + h - sq * 0.5, sq);
      root.addChild(d);
      if (!nolabels) {
        const t = new Text({ text: set3 ? `${kind === 16 ? 'ruin stair' : 'mausoleum'}` : `${['dais', 'fountain', 'planter', 'cross', 'mound'][kind]} ${ft} ft`, style: { ...LABEL, fontSize: 11 } });
        t.position.set(x + 3, y + 2);
        root.addChild(t);
        if (!col) {
          const l = new Text({ text: gd.label, style: { ...LABEL, fontSize: 11 } });
          l.position.set(x + 3, y + 15);
          root.addChild(l);
        }
      }
      x += cw;
    });
    y += h + 14;
  });
  return y + 30;
}

const mulHex = (c: number, f: number) => {
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * f)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** The fence kinds laid in pieces and the gate (until the catalog has them: `town::fence::KINDS`, R6), with a
 * radius in squares and a height in feet; the gate has three looks. */
const FENCE_KINDS: KindInfo[] = (
  [
    [150, 'picket fence', 0.5, 3.5],
    [151, 'iron railing', 0.5, 4],
    [152, 'stockade', 0.55, 10],
    [155, 'gate', 0.5, 4],
  ] as const
).map(([id, name, radius, height_ft]) => ({ id, name, radius, blocks_move: true, blocks_sight: false, cover: 1, difficult: false, height_ft, hazard: null, feature: true }));

/** `&items=fences`: each fence kind as the battlemap draws it on grass, a gate in each run: the pieces' kinds
 * as five-foot pieces end to end (their looks in turn), the low stone wall as the dry-stone wall's vector and
 * the high wall as the garden wall's (`drawBounds`, `drawGardenWalls`); then today's hedge and wattle; then
 * a bent run of each; at `sq` px a square. */
function fences(app: Application, catalog: KindInfo[], root: Container, y0: number, width: number, nolabels: boolean, sq: number): number {
  const old = [56, 76].map((id) => catalog.find((c) => c.id === id)).filter((k): k is KindInfo => !!k);
  const kinds = [...FENCE_KINDS.map((k) => catalog.find((c) => c.id === k.id) ?? k), ...old];
  const atlas = buildAtlas(app.renderer, kinds);
  const k = sq / PX;
  const n = Math.min(12, Math.floor((width - 64) / sq));
  const [rowH, x0] = [2 * sq, 16];
  const gateAt = Math.floor(n / 2);
  let y = y0;
  const label = (s: string, yy: number) => {
    if (nolabels) return;
    const t = new Text({ text: s, style: LABEL });
    t.position.set(x0, yy);
    root.addChild(t);
  };
  const strip = (h: number) => {
    const g = new Graphics().rect(x0, y, n * sq + sq, h).fill(GRASS);
    for (let x = x0 + sq; x < x0 + n * sq + sq - 1; x += sq) g.moveTo(x, y).lineTo(x, y + h);
    for (let yy = y + sq; yy < y + h - 1; yy += sq) g.moveTo(x0, yy).lineTo(x0 + n * sq + sq, yy);
    g.stroke({ width: 1, color: 0x000000, alpha: 0.12 });
    root.addChild(g);
  };
  const piece = (id: number, v: number, x: number, yy: number, turn = 0) => {
    const s = new Sprite(atlas.frames[id][v % looks(id)]);
    s.anchor.set(0.5);
    s.scale.set(k);
    s.rotation = turn;
    s.position.set(x, yy);
    root.addChild(s);
  };
  // A vector run (atlas px about the strip's corner: one square = PX), drawn by `draw`.
  const vector = (draw: (g: Graphics) => void, yy: number) => {
    const g = new Graphics();
    draw(g);
    g.scale.set(k);
    g.position.set(x0, yy);
    root.addChild(g);
  };
  // The vector runs as the battlemap sends them (px): a dry-stone wall 3.75 ft wide, a garden wall 2 ft.
  const dry = (pts: number[][]) => (g: Graphics) => drawBounds(g, pts.map((p) => ({ kind: DRY_WALL, size: (3.75 / 5) * PX, pts: p })), 0, 0, (n + 2) * PX);
  const wall = (pts: number[][]) => (g: Graphics) => drawGardenWalls(g, pts.map((p) => ({ kind: 0, size: (2 / 5) * PX, pts: p }) as Shape));
  // Split about the gate's five feet at the middle of the strip's `gateAt`-th piece.
  const [ga, gb] = [(gateAt + 0.5) * PX, (gateAt + 1.5) * PX];
  const rows: [string, number | ((yy: number) => (g: Graphics) => void), number][] = [
    ['150 picket fence, gate look 0 (looks 0-3 in turn)', 150, 0],
    ['151 iron railing, gate look 1 (looks 0-3 in turn)', 151, 1],
    ['152 stockade, gate look 2', 152, 2],
    ['low stone wall: the dry-stone wall (vector), gate look 0', () => dry([[0.5 * PX, PX, ga, PX], [gb, PX, (n + 0.5) * PX, PX]]), 0],
    ['high wall: the garden wall (vector, raised 8 ft), gate look 1', () => wall([[0.5 * PX, PX, ga, PX], [gb, PX, (n + 0.5) * PX, PX]]), 1],
    ...old.map((info) => [`${info.id} ${info.name} (as today, looks 0-3 in turn)`, info.id, -1] as [string, number, number]),
  ];
  for (const [name, what, look] of rows) {
    strip(rowH);
    if (typeof what === 'number') {
      for (let i = 0; i < n; i++) {
        const gateHere = look >= 0 && i === gateAt;
        piece(gateHere ? 155 : what, gateHere ? look : i % 4, x0 + sq + i * sq, y + sq);
      }
    } else {
      vector(what(y), y);
      piece(155, look, x0 + sq + gateAt * sq, y + sq);
    }
    y += rowH + 2;
    label(name, y);
    y += 22;
  }
  // A bent run of each: pieces turned along a polyline (as the battlemap lays them), the walls' vectors.
  const bend = 3 * sq;
  strip(bend * 2);
  const span = (n * sq) / 5;
  for (let r = 0; r < 5; r++) {
    const pts: [number, number][] = [[x0 + r * span + 0.5 * sq, y + 0.6 * sq], [x0 + r * span + span * 0.5, y + bend * 2 - 0.6 * sq], [x0 + (r + 1) * span, y + 0.8 * sq]];
    if (r >= 3) {
      // (In atlas px about the strip's corner.)
      const q = pts.map(([px, py]) => [(px - x0) / k, (py - y) / k]);
      const segs = [[...q[0], ...q[1]], [...q[1], ...q[2]]];
      vector(r === 3 ? dry(segs) : wall(segs), y);
      continue;
    }
    const id = [150, 151, 152][r];
    for (let s = 0; s + 1 < pts.length; s++) {
      const [[ax, ay], [bx, by]] = [pts[s], pts[s + 1]];
      const len = Math.hypot(bx - ax, by - ay);
      const m = Math.max(1, Math.round(len / sq));
      for (let i = 0; i < m; i++) {
        const t = (i + 0.5) / m;
        piece(id, i, ax + (bx - ax) * t, ay + (by - ay) * t, Math.atan2(by - ay, bx - ax));
      }
    }
  }
  y += bend * 2 + 2;
  label('bent runs: picket, iron railing, stockade, low stone wall, high wall', y);
  return y + 30;
}

/** The harbour batch's kinds (until the generator has them: `battlemap::MORE`, R5 M20), with a radius in
 * squares and a height in feet. */
const HARBOUR_KINDS: KindInfo[] = (
  [
    [140, 'rowboat', 1.4, 3],
    [141, 'fishing boat', 2.4, 4],
    [142, 'bollard', 0.3, 2],
    [143, 'dock crane', 2.2, 16],
    [144, 'net rack', 1.1, 6],
    [145, 'buoy', 0.45, 1],
  ] as const
).map(([id, name, radius, height_ft]) => ({ id, name, radius, blocks_move: true, blocks_sight: false, cover: 1, difficult: false, height_ft, hazard: null, feature: true }));

const WATER = 0x5e8a8e;
const QUAY = 0xb4ab96;

/** `&items=lighthouse`: the tower's top as the battlemap draws it over its roof (`drawLantern`) on its
 * breakwater's head, lit and dark, at `sq` px a square; then a 7-by-7 tower's levels laid out as `interior`
 * lays a lighthouse's (`interior/winder.rs`, `lamp_top`): its winding stair up the inside of its wall,
 * furniture round the rest of the rim, the lamp room on the middle squares of the roof with the gallery
 * round it. */
function lighthouse(root: Container, y0: number, width: number, nolabels: boolean, sq: number): number {
  let y = y0;
  const g = new Graphics();
  root.addChild(g);
  const label = (s: string, x: number, yy: number) => {
    if (nolabels) return;
    const t = new Text({ text: s, style: LABEL });
    t.position.set(x, yy);
    root.addChild(t);
  };
  const cell = 10 * sq;
  let x = 16;
  for (const [r, lit] of [[17, true], [17.5, false], [17.5, true]] as const) {
    if (x + cell > width - 16) break;
    g.rect(x, y, cell, cell).fill(WATER);
    g.circle(x + cell / 2, y + cell / 2, (22 / 5) * sq).fill(QUAY).stroke({ width: 2, color: 0x1d1a14 });
    drawLantern(g, x + cell / 2, y + cell / 2, r, sq, lit);
    label(`${Math.round(2 * r)}-ft tower, ${lit ? 'lit' : 'dark'}`, x, y + cell + 2);
    x += cell + 16;
  }
  y += cell + 34;
  // Its levels: four 7-by-7 floors side by side (a round tower's squares, the corners out but on the roof),
  // each its own building's level, the winding stair laid as `interior/winder.rs` lays it: the ring of
  // squares within a square of the wall, half a turn a storey from beside the door (at the bottom).
  const n = 7;
  const span = [2, 1, 0, 0, 0, 1, 2];
  const round = (i: number, j: number) => i >= span[j] && i <= n - 1 - span[j];
  const turn = (dx: number, dy: number) => {
    const r = Math.abs(dx) + Math.abs(dy);
    const p = dy / r;
    return dx >= 0 ? (dy >= 0 ? p : 4 + p) : 2 - p;
  };
  const ring: number[] = [];
  for (let k = 0; k < n * n; k++) if (round(k % n, Math.floor(k / n)) && Math.hypot((k % n) + 0.5 - 3.5, Math.floor(k / n) + 0.5 - 3.5) >= 2.5 - 1e-9) ring.push(k);
  const at = (k: number): [number, number] => [(k % n) + 0.5 - 3.5, Math.floor(k / n) + 0.5 - 3.5];
  ring.sort((a, b) => turn(...at(a)) - turn(...at(b)) || a - b);
  const door = 6 * n + 3;
  const near = ring.reduce((m, k, i) => (Math.hypot(at(k)[0] - at(door)[0], at(k)[1] - at(door)[1]) < Math.hypot(at(ring[m])[0] - at(door)[0], at(ring[m])[1] - at(door)[1]) ? i : m), 0);
  const step = ring.length >> 1;
  const foot = near + 1;
  const floors = ['stair foot', 'store', 'watch room', 'lamp room'];
  const runOf = (li: number) => Array.from({ length: li + 1 < floors.length ? step + 1 : 1 }, (_, t) => ring[(foot + li * step + t) % ring.length]);
  const wellOf = (li: number) => (li === 0 ? [] : Array.from({ length: step >> 1 }, (_, t) => ring[(foot + (li - 1) * step + step - (step >> 1) + t) % ring.length]));
  const gap = 1;
  const s = Math.min(sq, (width - 32) / (floors.length * (n + gap)));
  // (One building, its four levels each shown by its own layer: the stair's landings pair up floor to floor.)
  const levels: Interior['levels'] = [];
  const it = { id: 'b:lighthouse', settlement: 0, building: 0, name: null, function: 'lighthouse', origin: [0, 0], axis: [1, 0], across: [0, 1], nx: n, ny: n, levels, entry_level: 0, stairs: [0, 0, 0, 0] } as unknown as Interior;
  floors.forEach((kind, f) => {
    const cells = new Array<number>(n * n).fill(-1);
    // (The roof: the round lamp room three squares across in the middle, the gallery round it.)
    const rooms: Interior['levels'][number]['rooms'] = kind === 'lamp room' ? [{ kind: 'lamp room', squares: 0, raise_ft: 0, center: [3.5, 3.5], shape: 1 }, { kind: 'lamp gallery', squares: 0, raise_ft: 0, center: [3.5, 3.5] }] : [{ kind: ' ', squares: 0, raise_ft: 0, center: [3.5, 3.5], shape: 1 }];
    for (let k = 0; k < n * n; k++) {
      const [i, j] = [k % n, Math.floor(k / n)];
      const r = !round(i, j) ? -1 : kind === 'lamp room' ? (Math.abs(i - 3) <= 1 && Math.abs(j - 3) <= 1 ? 0 : 1) : 0;
      if (r >= 0) {
        cells[k] = r;
        rooms[r].squares++;
      }
    }
    const furniture: InteriorItem[] = [];
    const item = (kind: string, x: number, y: number, w = 1, h = 1, blocks = false) => furniture.push({ kind, name: kind, x, y, w, h, cover: 0, blocks_move: blocks, height_ft: 3 });
    const run = runOf(f);
    const well = wellOf(f);
    for (const k of run) item('winder', k % n, Math.floor(k / n));
    for (const k of well) item('stair_well', k % n, Math.floor(k / n), 1, 1, true);
    // (Furniture against the wall where the stair isn't; the middle clear.)
    const free = ring.filter((k) => !run.includes(k) && !well.includes(k) && k !== door && cells[k] >= 0);
    if (kind === 'lamp room') item('lighthouse_lamp', 3, 3);
    else if (kind === 'watch room') {
      const [a, b] = [free[0], free[free.length - 1]];
      if (a !== undefined) item('desk', a % n, Math.floor(a / n));
      if (b !== undefined) item('barrel', b % n, Math.floor(b / n));
    } else for (const [t, k] of free.entries()) item(t % 3 === 1 ? 'barrel' : 'crate', k % n, Math.floor(k / n));
    const doors: Interior['levels'][number]['doors'] = f === 0 ? [{ a: [3, 7], b: [4, 7], kind: 'front', rooms: [0, -1], lock: 0 }] : [];
    if (kind === 'lamp room') {
      // (The lamp room's door toward the landing.)
      const [dx, dy] = [(run[0] % n) + 0.5 - 3.5, Math.floor(run[0] / n) + 0.5 - 3.5];
      const e = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 5 : 2) : dy > 0 ? 5 : 2;
      doors.push({ a: Math.abs(dx) > Math.abs(dy) ? [e, 3] : [3, e], b: Math.abs(dx) > Math.abs(dy) ? [e, 4] : [4, e], kind: 'door', rooms: [0, 1], lock: 0 } as Interior['levels'][number]['doors'][number]);
    }
    levels.push({ z: f, name: kind, elevation_ft: 0, cells, rooms, walls: [], doors, windows: [], furniture, roof: kind === 'lamp room', has_stairs: false, natural: false } as unknown as Interior['levels'][number]);
  });
  floors.forEach((kind, f) => {
    // (Peeked: no room names, no dimming round it.)
    const layer = new InteriorLayer(it, 0, true, false, { player: false, doors: null }, false, undefined, f);
    const holder = new Container();
    holder.addChild(layer.container);
    holder.scale.set(s);
    const x0 = 16 + f * (n + gap) * s;
    holder.position.set(x0, y);
    layer.container.children[0].visible = false;
    root.addChild(holder);
    label(kind === 'lamp room' ? 'roof: lamp room, gallery round it' : kind, x0, y + n * s + 6);
  });
  return y + n * s + 44;
}

/** `&items=falls`: a few falls on a river running down the panel (small and big, with and without
 * a cave) at `sq` px a square, then the map's marks on a river line at a few widths. */
function fallsPanel(root: Container, y0: number, width: number, nolabels: boolean, sq: number): number {
  const k = sq / 5;
  const label = (s: string, x: number, yy: number) => {
    if (nolabels) return;
    const t = new Text({ text: s, style: LABEL });
    t.position.set(x, yy);
    root.addChild(t);
  };
  const falls = [
    { width: 18, drop: 60, face: 8, cave: false, name: 'small: 18 ft wide, 60 ft drop' },
    { width: 23, drop: 99, face: 12, cave: true, name: '23 ft wide, 99 ft drop, cave' },
    { width: 40, drop: 678, face: 30, cave: false, name: '40 ft wide, 678 ft drop' },
    { width: 91, drop: 165, face: 20, cave: true, name: 'big: 91 ft wide, 165 ft drop, cave' },
  ];
  let x = 16;
  let y = y0;
  let rowH = 0;
  const g = new Graphics();
  root.addChild(g);
  falls.forEach((f, i) => {
    const R = poolRadius(f);
    const L = sheetRun(f);
    const [wFt, hFt] = [Math.max(f.width, 2 * R) + 50, 30 + L + 2 * R + 30];
    const [w, h] = [wFt * k, hFt * k];
    if (x + w > width - 16) {
      x = 16;
      y += rowH + 30;
      rowH = 0;
    }
    // Grass banks, the river down the middle (a little wider below the fall), the 5-ft grid.
    g.rect(x, y, w, h).fill(0x8f9d5c);
    const cx = x + w / 2;
    const lipY = y + 30 * k;
    g.rect(cx - (f.width / 2) * k, y, f.width * k, lipY - y).fill(0x4f8a90);
    g.rect(cx - (f.width / 2 + 3) * k, lipY, (f.width + 6) * k, y + h - lipY).fill(0x427c84);
    for (let gx = x + sq; gx < x + w - 1; gx += sq) g.moveTo(gx, y).lineTo(gx, y + h);
    for (let gy = y + sq; gy < y + h - 1; gy += sq) g.moveTo(x, gy).lineTo(x + w, gy);
    g.stroke({ width: 1, color: 0x000000, alpha: 0.1 });
    if (f.cave) drawFallCaveBy(g, cx, lipY, 0, 1, f, 1, sq, i);
    drawFall(g, cx, lipY, 0, 1, f, sq, i);
    if (f.cave) {
      const [a, b] = caveSpot(f, 1);
      drawFallCaveThrough(g, cx - b * k, lipY + a * k, 0, 1, sq, caveScale(f.width, b));
      drawCaveMark(g, cx - b * k, lipY + a * k, 7 * caveScale(f.width, b) + 2, sq);
    }
    label(f.name, x, y + h + 2);
    x += w + 20;
    rowH = Math.max(rowH, h);
  });
  y += rowH + 34;
  // The map marks: on a river line, at the symbol's size and as the river widens.
  const m = new Graphics();
  root.addChild(m);
  const mw = Math.min(width - 32, 760);
  m.rect(16, y, mw, 120).fill(0xd9cba0);
  m.moveTo(16, y + 60).bezierCurveTo(16 + mw * 0.3, y + 20, 16 + mw * 0.6, y + 100, 16 + mw, y + 60).stroke({ width: 3, color: 0x5d8fb0 });
  const marks: [number, number, number][] = [[0.12, 20, 10], [0.32, 22, 11], [0.55, 24, 11], [0.8, 44, 20]];
  for (const [t, wPx, lPx] of marks) {
    const mx = 16 + mw * t;
    const my = y + 60 + Math.sin(t * Math.PI * 2) * -12;
    m.moveTo(mx, my - 40).lineTo(mx, my + 40).stroke({ width: Math.max(3, wPx * 0.8), color: 0x5d8fb0 });
    drawFallMark(m, mx, my - lPx / 2, 0, 1, wPx, lPx, 1);
  }
  label('map marks: the symbol (20 px) far out, then as wide as the river', 16, y + 122);
  return y + 150;
}

/** `&items=harbour`: each harbour kind's four looks on water (boats, buoys) or quay paving (the rest), on the
 * 5-ft grid, at `sq` px a square; then the vector pieces close up; then a small harbour at a third of that. */
function harbour(app: Application, catalog: KindInfo[], root: Container, y0: number, width: number, nolabels: boolean, sq: number): number {
  const kinds = HARBOUR_KINDS.map((k) => catalog.find((c) => c.id === k.id) ?? k);
  const atlas = buildAtlas(app.renderer, kinds);
  const k = sq / PX;
  let y = y0;
  const grid = (g: Graphics, x0: number, y0: number, w: number, h: number, s: number) => {
    for (let x = x0 + s; x < x0 + w - 1; x += s) g.moveTo(x, y0).lineTo(x, y0 + h);
    for (let yy = y0 + s; yy < y0 + h - 1; yy += s) g.moveTo(x0, yy).lineTo(x0 + w, yy);
    g.stroke({ width: 1, color: 0x000000, alpha: 0.12 });
  };
  const label = (s: string, x: number, yy: number) => {
    if (nolabels) return;
    const t = new Text({ text: s, style: LABEL });
    t.position.set(x, yy);
    root.addChild(t);
  };
  let x = 16;
  let rowH = 0;
  for (const info of kinds) {
    const cell = Math.ceil((info.radius * 2 + 0.9) * sq);
    const w = cell * VARIANTS + 8;
    if (x + w > width - 16) {
      x = 16;
      y += rowH + 26;
      rowH = 0;
    }
    const afloat = info.id === 140 || info.id === 141 || info.id === 145;
    for (let v = 0; v < VARIANTS; v++) {
      const [cx, cy] = [x + v * (cell + 2) + cell / 2, y + cell / 2];
      const g = new Graphics().rect(cx - cell / 2, cy - cell / 2, cell, cell).fill(afloat ? WATER : QUAY);
      grid(g, cx - cell / 2, cy - cell / 2, cell, cell, sq);
      root.addChild(g);
      // (Round shadows only under the small quay props: a crane's or a boat's would want its own shape.)
      if (info.id === 142 && !OWN_SHADOW.has(info.name)) root.addChild(dropShadow(atlas, info, cx, cy, k));
      const s = new Sprite(atlas.frames[info.id][v]);
      s.anchor.set(0.5);
      s.scale.set(k);
      s.position.set(cx, cy);
      root.addChild(s);
    }
    label(`${info.id} ${info.name} (r ${info.radius})`, x, y + cell + 2);
    x += w + 16;
    rowH = Math.max(rowH, cell + 18);
  }
  y += rowH + 30;

  // Close up, at `sq`: armour along a bent line on water, a cog of each look, the lantern lit and dark.
  const g = new Graphics();
  root.addChild(g);
  const panel = (x0: number, w: number, h: number, color: number) => {
    g.rect(x0, y, w, h).fill(color);
    grid(g, x0, y, w, h, sq);
  };
  const bw = Math.min(width - 32, 14 * sq);
  panel(16, bw, 6 * sq, WATER);
  drawBreakwaterArmour(g, [[16 + sq, y + 4 * sq], [16 + bw * 0.45, y + 2.6 * sq], [16 + bw - sq, y + 3.4 * sq]], sq, 9, 1);
  label('breakwater armour along a polyline (9 ft)', 16, y + 6 * sq + 2);
  const lx = 16 + bw + 24;
  panel(lx, 6 * sq, 6 * sq, WATER);
  for (const [i, lit] of [[0, true], [1, false]] as const) {
    const [cx, cy] = [lx + 1.5 * sq + i * 3 * sq, y + 3 * sq];
    drawLantern(g, cx, cy, 7, sq, lit);
  }
  label('a 14-ft tower\'s top, lit and dark', lx, y + 6 * sq + 2);
  y += 6 * sq + 30;
  const cw = Math.min(width - 32, 32 * sq);
  panel(16, cw, 7 * sq, WATER);
  drawCog(g, 16 + cw * 0.27, y + 3.5 * sq, 0, 70, sq, 0);
  drawCog(g, 16 + cw * 0.73, y + 3.5 * sq, Math.PI, 60, sq, 1);
  label('cog, 70 ft, look 0 (bow east); cog, 60 ft, look 1 (bow west)', 16, y + 7 * sq + 2);
  y += 7 * sq + 30;

  // A small harbour at a third the scale: quay, a pier of bollards, a breakwater with its light, a cog moored.
  const s3 = sq / 3;
  const [W, H] = [Math.floor((width - 32) / s3), 30];
  const h = new Graphics();
  root.addChild(h);
  h.rect(16, y, W * s3, H * s3).fill(WATER);
  h.rect(16, y + 22 * s3, W * s3, 8 * s3).fill(QUAY);
  grid(h, 16, y, W * s3, H * s3, s3);
  const P = (a: number, b: number): [number, number] => [16 + a * s3, y + b * s3];
  drawBreakwaterArmour(h, [P(2, 22), P(4, 14), P(9, 7), P(17, 4)], s3, 9, 2);
  const [tx, ty] = P(17, 4);
  drawLantern(h, tx, ty, 9.5, s3);
  const [cx, cy] = P(36, 19.2);
  drawCog(h, cx, cy, 0, 72, s3, 0);
  const put = (id: number, v: number, a: number, b: number, rot = 0) => {
    const sp = new Sprite(atlas.frames[id][v]);
    sp.anchor.set(0.5);
    sp.scale.set(k / 3);
    sp.rotation = rot;
    sp.position.set(...P(a, b));
    root.addChild(sp);
  };
  for (let i = 0; i < 6; i++) put(142, i % 4 === 1 ? 1 : 0, 24 + i * 4, 22.4);
  put(143, 0, 52, 24.5, -Math.PI / 2);
  put(144, 1, 12, 26);
  put(144, 0, 12, 28.5);
  put(140, 0, 22, 19.5, 0.1);
  put(140, 3, 22.5, 17, -0.15);
  put(141, 0, 50, 18, Math.PI - 0.1);
  put(145, 0, 26, 9);
  put(145, 3, 33, 6);
  label('a harbour at a third of that: armour and the light on the mole, bollards along the quay, a crane, net racks', 16, y + H * s3 + 2);
  return y + H * s3 + 30;
}

/** Field bounds over two chunks' worth of grass (each drawn apart, its pieces cut at its edges, as the
 * battlemap draws them), then sails at two turns and two sizes; at `sq` px a square. */
function countryside(root: Container, y0: number, sq: number): number {
  const [W, H] = [14, 9];
  const shape = (kind: number, size: number, pts: number[]): Shape => ({ kind, size, pts });
  const runs: [number, number, [number, number][]][] = [
    [HEDGE, 3.5, [[1.5, 7.6], [1.5, 1.5], [20, 1.2], [20.7, 7.4]]],
    [DRY_WALL, 2.5, [[3.6, 6.2], [11.5, 4.1], [17.5, 6.4], [26.6, 5.9], [26.9, 1.4]]],
    [FENCE, 0.8, [[4, 3.4], [11, 3.0]]],
    [FENCE, 0.8, [[9.5, 8.4], [24.2, 8.1], [24.4, 3.4]]],
  ];
  // A segment cut to the chunk [0, W*PX] x [0, H*PX] (chunk px), if any of it is inside.
  const clip = (x0: number, y0: number, x1: number, y1: number): number[] | null => {
    let [t0, t1] = [0, 1];
    const [dx, dy] = [x1 - x0, y1 - y0];
    for (const [p, q] of [[-dx, x0], [dx, W * PX - x0], [-dy, y0], [dy, H * PX - y0]]) {
      if (p === 0) {
        if (q < 0) return null;
        continue;
      }
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
    return t0 < t1 ? [x0 + dx * t0, y0 + dy * t0, x0 + dx * t1, y0 + dy * t1] : null;
  };
  for (const c of [0, 1]) {
    const g = new Graphics();
    g.rect(0, 0, W * PX, H * PX).fill(GRASS);
    const shapes: Shape[] = [];
    for (const [kind, ft, pts] of runs) {
      for (let i = 0; i + 1 < pts.length; i++) {
        const seg = clip((pts[i][0] - c * W) * PX, pts[i][1] * PX, (pts[i + 1][0] - c * W) * PX, pts[i + 1][1] * PX);
        if (seg) shapes.push(shape(kind, (ft / 5) * PX, seg));
      }
    }
    drawBounds(g, shapes, c * W * PX, 0, W * PX);
    const panel = new Container();
    const mask = new Graphics().rect(-PX, -PX, (W + 2) * PX, (H + 2) * PX).fill(0xffffff);
    panel.addChild(g, mask);
    g.mask = mask;
    panel.scale.set(sq / PX);
    panel.position.set(16 + c * W * sq, y0);
    root.addChild(panel);
  }
  let y = y0 + H * sq + 30;
  // Sails over a plain roof, at two turns, full size and small (about the battlemap's farthest).
  const S = 12;
  let x = 16;
  [
    [0.3, sq * 0.4],
    [1.05, sq * 0.4],
    [0.3, sq],
    [1.05, sq],
  ].forEach(([turn, k]) => {
    const g = new Graphics();
    g.rect(0, 0, S * PX, S * PX).fill(GRASS);
    g.rect((S / 2 - 1.6) * PX, (S / 2 - 1.4) * PX, 3.2 * PX, 2.8 * PX).fill(0x8a7a62).stroke({ width: 2.9, color: 0x1d1a14 });
    drawSails(g, shape(SAILS, 5.4 * PX, [(S / 2) * PX, (S / 2 - 0.6) * PX, turn * PX, 0]));
    g.scale.set(k / PX);
    g.position.set(x, y);
    x += S * k + 16;
    root.addChild(g);
  });
  return y + S * sq + 30;
}

/** Ground colours (`ground.frag`): grass, and a plaza's paving (its cobbles). */
const GRASS = 0x668a40;
const PAVING = 0x948c80;

/** A forecourt's corner on the battlemap's ground, at `sq` px a square, drawn by `walls.ts` from shapes
 * as `battlePrep` gives them (px): two stretches of garden wall meeting at a corner, a gate between its
 * piers standing open, gravel walks 3×2 and 1×4; on grass and on paving, square to the map, turned and
 * at 45 degrees.
 * Returns the y below it. */
function forecourt(root: Container, y0: number, width: number, nolabels: boolean, sq: number): number {
  const [W, H] = [10, 8];
  const [pw, ph] = [W * sq, H * sq];
  const panels: [string, number, number, number][] = [
    ['iron gate, on grass', GRASS, 0, 0],
    ['iron gate, on paving, turned', PAVING, 0, -0.35],
    ['iron gate, on grass, at 45 degrees', GRASS, 0, Math.PI / 4],
    ['timber gate, on paving', PAVING, 1, 0],
    ['timber gate, on grass, turned', GRASS, 1, 0.35],
    ['timber gate, on paving, at 45 degrees', PAVING, 1, -Math.PI / 4],
  ];
  const per = Math.max(1, Math.floor((width - 8) / (pw + 24)));
  panels.forEach(([label, ground, style, turn], k) => {
    const [ox, oy] = [16 + (k % per) * (pw + 24), y0 + Math.floor(k / per) * (ph + 30)];
    const g = new Graphics();
    g.rect(0, 0, W * PX, H * PX).fill(ground);
    // A point (squares) of the panel, turned about its middle (the light stays in the north-west).
    const [c, sn] = [Math.cos(turn), Math.sin(turn)];
    const P = (x: number, y: number): [number, number] => [(W / 2 + (x - W / 2) * c - (y - H / 2) * sn) * PX, (H / 2 + (x - W / 2) * sn + (y - H / 2) * c) * PX];
    const shape = (kind: number, size: number, pts: number[]): Shape => ({ kind, size, pts });
    // The front wall along y 5.4 (the forecourt to the north of it), the side wall up from its corner;
    // the gate 3 squares across, as `town::palace::GATE_SQ`.
    const gap = 3;
    const [fy, pier] = [5.4, 0.7];
    const [a, b] = [3.9 + pier, 3.9 + pier + gap];
    const walls = [
      shape(10, 0.4 * PX, [...P(1.2, 0.5), ...P(1.2, fy)]),
      shape(10, 0.4 * PX, [...P(1.2, fy), ...P(a - 2 * pier, fy)]),
      shape(10, 0.4 * PX, [...P(b + 2 * pier, fy), ...P(9.6, fy)]),
    ];
    const piers = [a - pier, b + pier].map((x) => shape(11, pier * PX, [...P(x, fy), turn * PX, 0]));
    const gate = shape(12, style * PX, [...P(a, fy), ...P(b, fy), ...P((a + b) / 2, fy - 2)]);
    const walk = (x0: number, y0: number, x1: number, y1: number) => shape(13, 0, [...P(x0, y0), ...P(x1, y0), ...P(x1, y1), ...P(x0, y1)]);
    // As the battlemap layers them: walks on the ground, then the walls, the piers, the gate.
    drawGravelWalk(g, walk((a + b) / 2 - 0.5, 1.4, (a + b) / 2 + 0.5, 5.1));
    drawGravelWalk(g, walk(2, 0.8, 4.2, 2.6));
    drawGardenWalls(g, walls);
    for (const s of piers) drawGatePier(g, s);
    drawForecourtGate(g, gate);
    // (Clipped to its panel.)
    const panel = new Container();
    const clip = new Graphics().rect(0, 0, W * PX, H * PX).fill(0xffffff);
    panel.addChild(g, clip);
    g.mask = clip;
    panel.scale.set(sq / PX);
    panel.position.set(ox, oy);
    root.addChild(panel);
    if (nolabels) return;
    const t = new Text({ text: label, style: LABEL });
    t.position.set(ox, oy + ph + 4);
    root.addChild(t);
  });
  return y0 + Math.ceil(panels.length / per) * (ph + 30) + 30;
}

/** A town wall's style code (`town::wallstyle::WallStyle::code`): group, tower shape, material, merlons, stone,
 * outline, gatehouse. */
const wallStyle = (group: number, shape: number, material: number, merlons: number, stone: number, gatehouse: number) =>
  group | (shape << 3) | (material << 5) | (merlons << 7) | (stone << 10) | (gatehouse << 15);

/** Town walls by culture group (item 104), as `walls.ts` draws them from shapes as `battlePrep` gives them (px),
 * at `sq` px a square: per look a stretch of curtain turning at a corner tower, a wall tower along it and the
 * gatehouse (the town to the south, open country to the north); a ruined run; a star bastion. `ruins` draws
 * every panel ruined. Returns the y below it. */
function townWalls(root: Container, y0: number, width: number, nolabels: boolean, sq: number, ruins: boolean, picks: string | null, app: Application, catalog: KindInfo[]): number {
  // (Tower shapes: round, square, D, octagon; materials: stone, palisade, earth; merlons: broad, square,
  // swallowtail, stepped, stakes, rounded; stones: granite, limestone, sandstone, rose brick, mud brick, timber,
  // earth; gatehouses: square tower, twin drums, arched, bent, log.)
  type Panel = { label: string; group: number; mat: number; mer: number; stone: number; house: number; along: number; corner: number; ruined?: boolean; close?: boolean };
  const panels: Panel[] = [
    { label: '1 North: granite, squat round towers, broad merlons, a square gate tower', group: 0, mat: 0, mer: 0, stone: 0, house: 0, along: 0, corner: 0 },
    { label: '2 West: limestone, D towers, round corner, square crenels, twin drums', group: 1, mat: 0, mer: 1, stone: 1, house: 1, along: 2, corner: 0 },
    { label: '3 South: sandstone, square towers, octagon corner, swallowtails, arched gate', group: 2, mat: 0, mer: 2, stone: 2, house: 2, along: 1, corner: 3 },
    { label: '4 South: rose brick, the same', group: 2, mat: 0, mer: 2, stone: 3, house: 2, along: 1, corner: 3 },
    { label: '5 Dry: mud brick, square towers set close, stepped merlons, bent entrance', group: 3, mat: 0, mer: 3, stone: 4, house: 3, along: 1, corner: 1, close: true },
    { label: '6 Steppe (and poor North/West): palisade, log blockhouses, log gate', group: 4, mat: 1, mer: 4, stone: 5, house: 4, along: 1, corner: 1 },
    { label: '7 Steppe rich: rammed earth, round towers, rounded merlons', group: 4, mat: 2, mer: 5, stone: 6, house: 1, along: 0, corner: 0 },
    { label: '8 West, ruined', group: 1, mat: 0, mer: 1, stone: 1, house: 1, along: 2, corner: 0, ruined: true },
  ];
  const [W, H, wy] = [31, 12, 5];
  const [pw, ph] = [W * sq, H * sq];
  const per = Math.max(1, Math.floor((width - 16) / (pw + 16)));
  // (`&panels=7-9` or `&panels=2,8` shows only those, numbered as the labels; three to a row, the star bastion the ninth.)
  const shown = new Set<number>();
  for (const part of (picks ?? '1-9').split(',')) {
    const [a, b] = part.split('-').map(Number);
    for (let k = a; k <= (b || a); k++) shown.add(k);
  }
  const slots = [...shown].filter((k) => k >= 1 && k <= 9).sort((a, b) => a - b);
  const BH = 20;
  const starSq = shown.size < 9 ? sq : sq * 0.8;
  const rowH = (r: number) => Math.max(...slots.slice(r * per, r * per + per).map((k) => (k === 9 ? BH * starSq : ph) + 30));
  const rowY = (r: number) => Array.from({ length: r }, (_, i) => rowH(i)).reduce((a, b) => a + b, y0);
  const shape = (kind: number, size: number, pts: number[]): Shape => ({ kind, size, pts });
  const P = (x: number, y: number) => [x * PX, y * PX];
  const place = (g: Container, ox: number, oy: number, w: number, h: number, label: string, sc = sq) => {
    const panel = new Container();
    const clip = new Graphics().rect(0, 0, w * PX, h * PX).fill(0xffffff);
    panel.addChild(g, clip);
    g.mask = clip;
    panel.scale.set(sc / PX);
    panel.position.set(ox, oy);
    root.addChild(panel);
    if (nolabels) return;
    const t = new Text({ text: label, style: LABEL });
    t.position.set(ox, oy + h * sc + 4);
    root.addChild(t);
  };
  const where = (n: number): [number, number] => {
    const i = slots.indexOf(n);
    return [16 + (i % per) * (pw + 16), rowY(Math.floor(i / per))];
  };
  panels.forEach((p, k) => {
    if (!shown.has(k + 1)) return;
    const [ox, oy] = where(k + 1);
    const ruined = ruins || !!p.ruined;
    const g = new Graphics();
    g.rect(0, 0, W * PX, H * PX).fill(GRASS);
    g.rect(3 * PX, wy * PX, (W - 3) * PX, (H - wy) * PX).fill(PAVING);
    const code = (sh: number) => wallStyle(p.group, sh, p.mat, p.mer, p.stone, p.house) * PX;
    const form = (1 + p.house) * PX;
    const wallFt = p.mat === 1 ? 3 : p.mat === 2 ? 11 : 8;
    // Its towers: the corner at (3, wy), along the curtain at 11 (and 7, 15 set close), the gate's two 52 ft apart.
    const [ga, gb] = [16, 16 + 52 / 5];
    const along = p.close ? [7, 11] : p.ruined || ruins ? [11] : [10];
    const wall = (x0: number, y0w: number, x1: number, y1: number) => shape(0, wallFt * (PX / 5), [...P(x0, y0w), ...P(x1, y1), (ruined ? 4 : 0) * PX, 0, code(0), 0]);
    const stops = [3, ...along, ga];
    const walls = [wall(3, H + 1, 3, wy), ...stops.slice(0, -1).map((x, i) => wall(x, wy, stops[i + 1], wy)), wall(gb, wy, W + 1, wy)];
    const rf = ruined ? 4 : 0;
    // (A tower: its centre, flags and angle, style and gate form; a square's or octagon's sides along the wall, a D facing out, north.)
    const tower = (x: number, sh: number, r: number, flags: number, f = 0) => shape(1, r * (PX / 5), [...P(x, wy), (flags | rf | (sh === 1 ? 8 : 0)) * PX, (sh === 2 ? -Math.PI / 2 : 0) * PX, code(sh), f]);
    const towers = [tower(3, p.corner, 11, 0), ...along.map((x) => tower(x, p.along, 11, 0))];
    if (p.house === 3 || p.house === 4) towers.push(tower(ga, 1, 12, 1, form), tower(gb, 1, 12, 1, form));
    else if (p.house === 1) towers.push(tower(ga, 0, 15, 1, form), tower(gb, 0, 15, 1, form));
    const gate = shape(9, ruined ? PX : 0, [...P(ga, wy), ...P(gb, wy), code(0), form, PX, PX]);
    drawWalls(g, walls, [gate]);
    drawGate(g, gate);
    for (const t of towers) drawWallTower(g, t);
    place(g, ox, oy, W, H, p.label);
  });
  const rows = Math.ceil(slots.length / per);
  const y = rowY(rows) + 10;
  // A star bastion (West, limestone) at a corner of the town (to the south-east): f1, g1, tip, g2, f2, the corner, as
  // `town::outline::bastions` lays one at full size (flanks 26 ft from the corner and 12 ft long, the point 38 ft
  // out); on its top the props `town::wallside::bastion_props` sets out: a ballista aimed out, its shot, a crate,
  // barrels.
  if (shown.has(9)) {
    const BW = 31;
    const panel = new Container();
    const g = new Graphics();
    g.rect(0, 0, BW * PX, BH * PX).fill(GRASS);
    g.rect(14 * PX, 11 * PX, (BW - 14) * PX, (BH - 11) * PX).fill(PAVING);
    const code = wallStyle(1, 0, 0, 1, 1, 1) * PX;
    const d = 38 / 5 / Math.SQRT2;
    const ring: [number, number][] = [
      [BW + 1, 11],
      [19.2, 11],
      [19.2, 8.6],
      [14 - d, 11 - d],
      [11.6, 16.2],
      [14, 16.2],
      [14, BH + 1],
    ];
    const poly = [ring[1], ring[2], ring[3], ring[4], ring[5], [14, 11]].flatMap(([x, yy]) => P(x, yy));
    const bastion = shape(20, 0, [...poly, code, 0]);
    drawBastion(g, bastion);
    const grid = new Graphics();
    topGrid(grid, bastion);
    // (Its props as battlemap objects, between its top and its curtain, as the battlemap layers them.)
    const props = new Container();
    const more: KindInfo[] = [
      { id: 108, name: 'ballista', radius: 1.0, blocks_move: true, blocks_sight: false, cover: 1, difficult: false, height_ft: 5, hazard: null, feature: true },
      { id: 109, name: 'shot stones', radius: 0.55, blocks_move: false, blocks_sight: false, cover: 1, difficult: true, height_ft: 2, hazard: null, feature: true },
    ];
    const kinds = [...catalog, ...more.filter((m) => !catalog.some((c) => c.id === m.id))];
    const atlas = buildAtlas(app.renderer, kinds);
    const put = (id: number, v: number, x: number, y: number, rot = 0) => {
      const inf = kinds.find((k) => k.id === id)!;
      if (isStanding(inf)) props.addChild(dropShadow(atlas, inf, x * PX, y * PX, 1));
      const sp = new Sprite(atlas.frames[id][v % looks(id)]);
      sp.anchor.set(0.5);
      sp.position.set(x * PX, y * PX);
      sp.rotation = rot;
      props.addChild(sp);
    };
    put(108, 0, 14 - 2.83, 11 - 2.83, -0.75 * Math.PI);
    put(109, 0, 13.2, 8.6, 0.4);
    put(34, 1, 17.6, 9.7, 0.3);
    put(33, 2, 12.5, 14.5);
    const walls = new Graphics();
    drawWalls(walls, ring.slice(0, -1).map(([x, yy], i) => shape(0, 8 * (PX / 5), [...P(x, yy), ...P(...ring[i + 1]), (ruins ? 4 : 0) * PX, 0, code, 0])));
    panel.addChild(g, grid, props, walls);
    const [bx, by] = where(9);
    place(panel, bx, by, BW, BH, '9 West rich: a star bastion at a corner (earth top, a ramp up from the town; a ballista, shot, a crate, barrels)', starSq);
  }
  return y;
}

/** Roadmap 5 cemetery props (`battlemap::Kind` 100-105) as the gallery shows them until the generator's
 * catalog has them (its entries win once it does). */
const CEMETERY_KINDS: KindInfo[] = (
  [
    [100, 'cairn', 0.4, 4],
    [101, 'standing stone', 0.3, 8],
    [102, 'yew', 1.6, 20],
    [103, 'lychgate', 1.0, 10],
    [104, 'kurgan', 3.5, 12],
    [105, 'tomb slab', 0.5, 2],
  ] as const
).map(([id, name, radius, height_ft]) => ({ id, name, radius, blocks_move: true, blocks_sight: false, cover: 1, difficult: false, height_ft, hazard: null, feature: true }));

/** Cemeteries (`&items=cemetery` alone): each cemetery prop on the graveyard's grass, every look (yews and
 * lychgates two), then a cemetery laid out by hand per culture group (rows of headstones, paths, the group's
 * tombs and trees): North cairns and standing stones, West yews and a lychgate, South tomb slabs between tomb
 * houses (plain blocks here), Dry tomb slabs round small domed tombs, Steppe kurgans. Three panels a row at
 * `sq` px a square (default to fit the width); `&panels=2,4` or `1-3` picks them. Returns the y below it. */
function cemeteries(app: Application, catalog: KindInfo[], root: Container, y0: number, width: number, nolabels: boolean, sqArg: number, picks: string | null): number {
  const kinds = [catalog.find((k) => k.id === 39)!, ...CEMETERY_KINDS.map((k) => catalog.find((c) => c.id === k.id) ?? k)];
  const info = new Map(kinds.map((k) => [k.id, k]));
  const atlas = buildAtlas(app.renderer, kinds);
  const [W, H] = [18, 12];
  const per = 3;
  const sq = sqArg || Math.floor((width - 16 * (per + 1)) / per / W);
  const [pw, ph] = [W * sq, H * sq];
  const shown = new Set<number>();
  for (const part of (picks ?? '1-6').split(',')) {
    const [a, b] = part.split('-').map(Number);
    for (let k = a; k <= (b || a); k++) shown.add(k);
  }
  const slots = [...shown].filter((k) => k >= 1 && k <= 6).sort((a, b) => a - b);
  const GROUND = [0x62843e, 0x62843e, 0x62843e, 0x6e8a44, 0xb8a676, 0x8c9a56];
  const GRAVEL = 0xb4a888;
  // (A hash for the layouts: the same picture every load.)
  const h = (a: number, b: number) => {
    let t = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) >>> 0;
    t = Math.imul(t ^ (t >>> 13), 0x5bd1e995) >>> 0;
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
  slots.forEach((n, i) => {
    const [ox, oy] = [16 + (i % per) * (pw + 16), y0 + Math.floor(i / per) * (ph + 34)];
    const panel = new Container();
    const g = new Graphics();
    const props = new Container();
    const k = sq / PX;
    const scale = n === 1 ? Math.min(pw / (13 * PX), ph / (9.2 * PX)) : k;
    g.rect(0, 0, pw / scale, ph / scale).fill(GROUND[n - 1]);
    const put = (id: number, v: number, x: number, y: number, rot = 0, s = 1) => {
      const inf = info.get(id)!;
      const [cx, cy] = [x * PX, y * PX];
      if (isStanding(inf)) {
        const sh = dropShadow(atlas, inf, cx, cy, s);
        sh.rotation = rot;
        props.addChild(sh);
      }
      const sp = new Sprite(atlas.frames[id][v % looks(id)]);
      sp.anchor.set(0.5);
      sp.position.set(cx, cy);
      sp.rotation = rot;
      sp.scale.set(s);
      props.addChild(sp);
    };
    const labels: Text[] = [];
    const label = (s: string, x: number, y: number) => {
      if (nolabels) return;
      const t = new Text({ text: s, style: { ...LABEL, fontSize: 11 } });
      t.position.set(ox + x * PX * scale, oy + y * PX * scale);
      labels.push(t);
    };
    // (In squares: a path, a boundary wall, rows of headstones skipping what `skip` says is taken.)
    const path = (x0: number, y0p: number, x1: number, y1: number) => g.rect(x0 * PX, y0p * PX, (x1 - x0) * PX, (y1 - y0p) * PX).fill({ color: GRAVEL, alpha: 0.9 });
    const wall = (color = 0x8c867a) => g.rect(0.25 * PX, 0.25 * PX, (W - 0.5) * PX, (H - 0.5) * PX).stroke({ width: 0.7 * (PX / 5) * 2, color, alpha: 0.95 });
    const rows = (x0: number, y0r: number, x1: number, y1: number, dx: number, dy: number, id: number, skip: (x: number, y: number) => boolean, salt: number, rot = 0) => {
      for (let y = y0r, r = 0; y <= y1; y += dy, r++) {
        for (let x = x0, c = 0; x <= x1; x += dx, c++) {
          if (skip(x, y) || h(salt + r, c) < 0.12) continue;
          put(id, Math.floor(h(c, salt + r) * 4), x + (h(r, c + 7) - 0.5) * 0.15, y, rot);
        }
      }
    };
    const block = (x: number, y: number, w: number, d: number, fill: number, lit: number) => {
      g.rect((x + 0.15) * PX, (y + 0.2) * PX, w * PX, d * PX).fill({ color: 0x1d1a14, alpha: 0.25 });
      g.rect(x * PX, y * PX, w * PX, d * PX).fill(fill).stroke({ width: 0.045 * PX, color: 0x1d1a14 });
      g.rect(x * PX, y * PX, w * PX, (d / 2) * PX).fill(lit).stroke({ width: 0.045 * PX, color: 0x1d1a14 });
    };
    const dome = (x: number, y: number, s: number) => {
      g.rect((x - s / 2 + 0.15) * PX, (y - s / 2 + 0.2) * PX, s * PX, s * PX).fill({ color: 0x1d1a14, alpha: 0.25 });
      g.rect((x - s / 2) * PX, (y - s / 2) * PX, s * PX, s * PX).fill(0xd8c8a4).stroke({ width: 0.045 * PX, color: 0x1d1a14 });
      g.circle(x * PX, y * PX, s * 0.4 * PX).fill(0xe8dcc0).stroke({ width: 0.045 * PX, color: 0x1d1a14 });
      g.circle((x - s * 0.1) * PX, (y - s * 0.1) * PX, s * 0.2 * PX).fill({ color: 0xf6eedc, alpha: 0.9 });
    };
    if (n === 1) {
      // Each prop, every look: headstones and cairns, standing stones and tomb slabs, yews and lychgates.
      const line = (id: number, x0: number, y: number, step: number, count = 4, rot = 0) => {
        for (let v = 0; v < count; v++) put(id, v, x0 + v * step, y, rot);
        label(info.get(id)!.name, x0 - 0.5, y + (id === 102 || id === 103 ? 1.75 : id === 105 ? 0.55 : 0.75));
      };
      line(39, 0.9, 1.0, 1.2);
      line(100, 7.3, 1.0, 1.2);
      line(101, 0.9, 3.4, 1.2);
      line(105, 6.9, 3.4, 1.6);
      line(102, 1.8, 6.6, 3.3, 2);
      line(103, 8.2, 6.6, 2.8, 2);
    } else if (n === 2) {
      // North: a granite yard of headstones, a cairn by each family, a short row of standing stones.
      path(8.4, 0, 9.4, H);
      path(0.5, 5.6, W - 0.5, 6.4);
      wall(0x7e7c74);
      const taken = (x: number, y: number) => (x > 11.5 && y < 5.2) || (x < 4 && y > 8) || Math.hypot(x - 5.2, y - 2.2) < 0.9;
      rows(1.2, 1.2, 7.6, 4.8, 1.1, 1.5, 39, taken, 20);
      rows(10.2, 1.2, 17, 4.8, 1.1, 1.5, 39, taken, 30);
      rows(1.2, 7.4, 7.6, 11, 1.1, 1.6, 39, taken, 40);
      rows(10.2, 7.4, 17, 11, 1.1, 1.6, 39, taken, 50);
      for (const [x, y, v] of [[12.6, 1.6, 0], [15.8, 2.2, 1], [13.8, 4.2, 2], [2.4, 3.2, 3], [6.6, 1.6, 0], [11.2, 9.4, 1], [15.9, 9.6, 2]] as const) put(101, v, x, y);
      for (const [x, y, v] of [[1.4, 9.2, 0], [2.8, 10.6, 1], [1.6, 11, 2], [5.2, 2.2, 3], [12.2, 3.4, 1], [16.2, 4.4, 0], [7.0, 8.6, 2], [16.0, 7.9, 3], [10.8, 1.4, 2]] as const) put(100, v, x, y);
      label('2 North: headstones, cairns, standing stones', 0, H);
    } else if (n === 3) {
      // West: headstones in rows off a gravel walk, yews along the wall, a lychgate where the walk comes in.
      path(8.4, 0.6, 9.4, H);
      path(0.5, 5.6, W - 0.5, 6.4);
      wall(0x9a9488);
      const taken = (x: number, y: number) => (x < 3 && y < 3.2) || (x > 15 && y < 3.2) || (x < 3 && y > 9) || (x > 15 && y > 9);
      rows(1.2, 1.4, 7.6, 4.8, 1.1, 1.4, 39, taken, 60);
      rows(10.2, 1.4, 17, 4.8, 1.1, 1.4, 39, taken, 70);
      rows(1.2, 7.4, 7.6, 10.4, 1.1, 1.5, 39, taken, 80);
      rows(10.2, 7.4, 17, 10.4, 1.1, 1.5, 39, taken, 90);
      for (const [x, y, v] of [[1.7, 1.7, 0], [16.3, 1.7, 1], [1.7, 10.4, 2], [16.3, 10.4, 3]] as const) put(102, v, x, y);
      put(103, 2, 8.9, H - 1.1);
      label('3 West: headstones, yews, a lychgate', 0, H);
    } else if (n === 4) {
      // South: family tomb houses in two rows off the walk, tomb slabs in the rows between them.
      path(8.3, 0, 9.5, H);
      wall(0xb09c7c);
      for (const y of [0.8, 7.8]) {
        for (const x of [0.9, 4.6]) block(x, y, 2.6, 2.4, 0xa8603e, 0xc8805a);
        for (const x of [10.4, 14.1]) block(x, y, 2.6, 2.4, 0xa8603e, 0xc8805a);
      }
      const taken = (x: number, y: number) => Math.abs(x - 8.9) < 1;
      rows(1.2, 4.6, 16.8, 6.4, 0.9, 1.7, 105, taken, 100, -Math.PI / 2);
      label('4 South: tomb houses (blocks), tomb slabs', 0, H);
    } else if (n === 5) {
      // Dry: small domed tombs among rows of tomb slabs on bare ground.
      path(0.4, 5.5, W - 0.4, 6.5);
      wall(0xc0aa80);
      for (const [x, y] of [[3, 2.4], [14.6, 2.6], [9, 9]] as const) dome(x, y, 2.4);
      const taken = (x: number, y: number) => Math.hypot(x - 3, y - 2.4) < 2.2 || Math.hypot(x - 14.6, y - 2.6) < 2.2 || Math.hypot(x - 9, y - 9) < 2.2;
      rows(1.2, 1.3, 16.8, 4.8, 1.8, 2.3, 105, (x, y) => taken(x, y) || Math.sin(x * 12.9 + y * 7.3) > 0.5, 130, -Math.PI / 2);
      rows(1.2, 7.4, 16.8, 10.6, 1.8, 2.3, 105, (x, y) => taken(x, y) || Math.sin(x * 9.1 + y * 11.7) > 0.5, 140, -Math.PI / 2);
      label('5 Dry: domed tombs (blocks), tomb slabs', 0, H);
    } else {
      // Steppe: kurgans on the open grass, the big one kerbed, a cairn and a few stones between.
      put(104, 3, 5.0, 5.6, 0, 0.9);
      put(104, 1, 13.5, 3.6, 0, 0.6);
      put(104, 2, 14.0, 9.4, 0, 0.5);
      put(100, 2, 9.8, 10.8);
      put(101, 1, 10.2, 7.0);
      label('6 Steppe: kurgans 45, 30 and 25 ft across (scaled), a cairn, a stone', 0, H);
    }
    panel.addChild(g, props);
    const clip = new Graphics().rect(0, 0, pw / scale, ph / scale).fill(0xffffff);
    panel.addChild(clip);
    panel.mask = clip;
    panel.scale.set(scale);
    panel.position.set(ox, oy);
    root.addChild(panel, ...labels);
  });
  return y0 + Math.ceil(slots.length / per) * (ph + 34) + 10;
}

/** An object's drop shadow as the battlemap casts it (`BattlemapLayer`): a soft blob to the SE (from the foot of
 * an upright thing), smaller and fainter for sparse plants, at `fit` screen px per atlas px. */
function dropShadow(atlas: ReturnType<typeof buildAtlas>, info: KindInfo, cx: number, cy: number, fit: number): Sprite {
  const d = dropShadowOf(info, info.id, true, 1, 0);
  const sh = new Sprite(atlas.shadow);
  sh.anchor.set(0.5);
  sh.scale.set(d.sx * fit, d.sy * fit);
  sh.alpha = d.alpha;
  sh.position.set(cx + d.dx * fit, cy + d.dy * fit);
  return sh;
}

/** The drop shadow as it was before every standing prop had one (v65: from 1.5 ft, over the short props). */
function oldDropShadow(atlas: ReturnType<typeof buildAtlas>, info: KindInfo, cx: number, cy: number, fit: number): Sprite | null {
  if (info.height_ft < 1.5 || info.hazard || OWN_SHADOW.has(info.name)) return null;
  const [size, strength] = SPARSE.get(info.name) ?? [1, 1];
  const long = LONG_SHADOW.get(info.name);
  const off = Math.min(1.3, 0.15 + info.height_ft / 45) * PX * 0.7 * (long ? long[2] : 1);
  const sh = new Sprite(atlas.shadow);
  sh.anchor.set(0.5);
  if (long) sh.scale.set(((long[0] * PX) / 128) * fit, ((long[1] * PX) / 128) * fit);
  else sh.scale.set(((info.radius * PX * size * 2.1) / 128) * fit);
  sh.alpha = (info.height_ft >= 5 ? 0.6 : 0.35) * strength;
  sh.position.set(cx + off * fit, cy + ((UPRIGHT_FOOT[info.id] ?? 0) + off) * fit);
  return sh;
}

/** `&items=stairs`: flights of steps drawn by the battlemap's own `treads` (cut from `ground.frag` with
 * what it needs, over a plain slope: paving beside the street's flight, grass beside the footpath's), a
 * street flight 3 squares wide and a footpath's 1 square wide, at `sq` px a square and at a third of it. */
function stairsPanel(root: Container, y0: number, width: number, nolabels: boolean, sq: number): number {
  const cut = (from: string, to: string) => {
    const a = groundFragment.indexOf(from);
    const b = groundFragment.indexOf(to, a);
    if (a < 0 || b < 0) throw new Error(`ground.frag: no ${from}`);
    return groundFragment.slice(a, b + to.length);
  };
  const fragment = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 vUV;',
    'out vec4 finalColor;',
    'uniform float uPxPerSq;',
    'uniform vec4 uStairs[128];',
    'uniform float uStairN;',
    'uniform vec2 uSize;',
    'uniform vec4 uRect;',
    'uniform vec3 uBeside;',
    cut('const vec3 INK', ';'),
    cut('const vec3 SURF[23]', ');'),
    cut('float hash21(vec2 p) {', '\n}'),
    cut('// Roadmap 7 (177) steps', '\n}'),
    'void main() {',
    '    vec2 q = vUV * uSize;',
    '    bool on = q.x > uRect.x && q.x < uRect.z && q.y > uRect.y && q.y < uRect.w;',
    // (The slope's hillshade: a little darker downhill.)
    '    vec3 col = (on ? SURF[19] : uBeside) * (0.92 + 0.08 * (1.0 - q.y / uSize.y));',
    '    if (on) col = treads(col, q, 0.0);',
    '    vec2 f = fract(q);',
    '    vec2 g = min(f, 1.0 - f) * uPxPerSq;',
    '    col = mix(col, vec3(0.0), (1.0 - smoothstep(0.4, 1.2, min(g.x, g.y))) * 0.14 * (1.0 - gStair));',
    '    finalColor = vec4(col, 1.0);',
    '}',
  ].join('\n');
  const program = GlProgram.from({ vertex: terrainVertex, fragment, name: 'gallery-stairs' });
  const quad = new Geometry({
    attributes: {
      aPosition: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
      aUV: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
    },
    indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  // (Each: panel size in squares, the flight's half width, beside colour (`ground.frag` SURF), timber.)
  const flights: [string, number, number, number[], number][] = [
    ['street flight, 15 ft wide (stone)', 6, 1.5, [0.66, 0.62, 0.55], 0],
    ['footpath flight, 5 ft wide (timber)', 4, 0.5, [0.4, 0.54, 0.25], 1],
  ];
  let x = 16;
  let y = y0;
  let rowH = 0;
  for (const k of [sq, Math.max(12, Math.round(sq / 3))]) {
    for (const [name, wSq, half, beside, wood] of flights) {
      const hSq = 7;
      const [w, h] = [wSq * k, hSq * k];
      if (x + w > width - 16) {
        x = 16;
        y += rowH + 26;
        rowH = 0;
      }
      // Up the flight is up the panel: from its foot a square above the bottom to a square below the top.
      const cx = wSq / 2;
      const stairs = new Float32Array(128 * 4);
      stairs.set([cx, hSq - 1, cx, 1, half, 0, 0.5, wood]);
      const uniforms = new UniformGroup({
        uPxPerSq: { value: k, type: 'f32' },
        uStairs: { value: stairs, type: 'vec4<f32>', size: 128 },
        uStairN: { value: 1, type: 'f32' },
        uSize: { value: new Float32Array([wSq, hSq]), type: 'vec2<f32>' },
        uRect: { value: new Float32Array([cx - half, 1, cx + half, hSq - 1]), type: 'vec4<f32>' },
        uBeside: { value: new Float32Array(beside), type: 'vec3<f32>' },
      });
      const mesh = new Mesh({ geometry: quad, shader: new Shader({ glProgram: program, resources: { stairs: uniforms } }) });
      mesh.scale.set(w, h);
      mesh.position.set(x, y);
      root.addChild(mesh);
      if (!nolabels) {
        const t = new Text({ text: `${name}, ${k} px a square`, style: LABEL });
        t.position.set(x, y + h + 2);
        root.addChild(t);
      }
      x += Math.max(w, nolabels ? 0 : 300) + 24;
      rowH = Math.max(rowH, h + 18);
    }
  }
  return y + rowH + 40;
}

/** `&items=shadows`: the small props on grass, each before (the v65 rule: none under 1.5 ft, and the
 * shadow laid over a short prop, as the low layer was under the shadows) and after (every standing
 * thing, under it, sized by its height); then the ground marks, which get none. At `sq` px a square. */
function shadowsPanel(app: Application, catalog: KindInfo[], root: Container, y0: number, width: number, nolabels: boolean, sq: number): number {
  const names = [
    'rocks', 'stump', 'rock pile', 'fallen log', 'bush', 'barrels', 'crates', 'firewood stack', 'water trough', 'bench', 'well', 'headstone',
    'tomb slab', 'stocks', 'beehive', 'anvil', 'shot stones', 'cairn', 'hitching rail', 'wattle fence', 'snowdrift', 'cart', 'boulder',
  ];
  const marks = ['wildflowers', 'mushroom ring', 'old bones', 'bedroll', 'flowerbed'];
  const kinds = [...names, ...marks].map((n) => catalog.find((c) => c.name === n)).filter((k): k is KindInfo => !!k);
  const atlas = buildAtlas(app.renderer, kinds);
  const k = sq / PX;
  const cell = Math.ceil(2.4 * sq);
  const per = Math.max(1, Math.floor((width - 32) / (2 * cell + 24)));
  let y = y0;
  let i = 0;
  for (const info of kinds) {
    const col = i % per;
    if (col === 0 && i > 0) y += cell + 22;
    i++;
    const x = 16 + col * (2 * cell + 24);
    const g = new Graphics().rect(x, y, 2 * cell, cell).fill(GRASS);
    for (let gx = x + sq; gx < x + 2 * cell - 1; gx += sq) g.moveTo(gx, y).lineTo(gx, y + cell);
    for (let gy = y + sq; gy < y + cell - 1; gy += sq) g.moveTo(x, gy).lineTo(x + 2 * cell, gy);
    g.stroke({ width: 1, color: 0x000000, alpha: 0.12 });
    root.addChild(g);
    for (const after of [false, true]) {
      const [cx, cy] = [x + cell / 2 + (after ? cell : 0), y + cell / 2];
      const sprite = new Sprite(atlas.frames[info.id][0]);
      sprite.anchor.set(0.5);
      sprite.scale.set(k);
      sprite.position.set(cx, cy);
      const sh = after ? (isStanding(info) ? dropShadow(atlas, info, cx, cy, k) : null) : oldDropShadow(atlas, info, cx, cy, k);
      // (Before: the shadow over the short prop; after: under it.)
      if (sh && !after && info.height_ft < 5) root.addChild(sprite, sh);
      else if (sh) root.addChild(sh, sprite);
      else root.addChild(sprite);
    }
    if (!nolabels) {
      const t = new Text({ text: `${info.name} (${info.height_ft} ft): before | after`, style: LABEL });
      t.position.set(x, y + cell + 2);
      root.addChild(t);
    }
  }
  return y + cell + 40;
}

/** Trees and plants (by id), and topiary (drawn upright): never turned by hand. */
const PLANTS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 18, 19, 57, 160, 161, 162, 163, 171]);

/** `&turn=1`: battlemap props that may be turned by hand, at four turns on grass with their shadows
 * (✓: in `TURNABLE`), then furniture and props with a back, at each side (as the designer turns
 * them: a quarter turn swaps width and depth). */
function turning(app: Application, catalog: KindInfo[], root: Container, head: (s: string) => void, getY: () => number, setY: (v: number) => void, width: number, sq: number) {
  const atlas = buildAtlas(app.renderer, catalog);
  const scale = sq / PX;
  const cell = Math.max(104, Math.ceil((sq / 48) * 104));
  const cellW = 4 * cell + 24;
  const per = Math.max(1, Math.floor((width - 32) / cellW));
  // Props not drawn turned already, but for trees, plants and hazards.
  const cands = catalog.filter((k) => !k.hazard && !PLANTS.has(k.id) && !drawnTurned(k, false));
  head(`Battlemap props turned by hand: 0°, 90°, 180°, 270° (✓ turns; the rest stay as drawn)`);
  let y = getY();
  cands.forEach((info, k) => {
    if (k % per === 0 && k) y += cell + 30;
    const x0 = 16 + (k % per) * cellW;
    const tex = atlas.frames[info.id][0];
    const fit = Math.min(scale, (cell - 8) / (Math.hypot(tex.width, tex.height) || 1));
    for (let q = 0; q < 4; q++) {
      const [cx, cy] = [x0 + cell / 2 + q * cell, y + cell / 2];
      root.addChild(new Graphics().rect(cx - cell / 2 + 2, cy - cell / 2 + 2, cell - 4, cell - 4).fill(0x7f9152));
      // The shadow as the battlemap casts it: always to the SE, whatever the turn.
      if (info.height_ft >= 1.5 && !OWN_SHADOW.has(info.name)) root.addChild(dropShadow(atlas, info, cx, cy, fit));
      const s = new Sprite(tex);
      s.anchor.set(0.5);
      s.scale.set(fit);
      s.rotation = (q * Math.PI) / 2;
      s.position.set(cx, cy);
      root.addChild(s);
    }
    const t = new Text({ text: `${TURNABLE.has(info.name) ? '✓ ' : ''}${info.id} ${info.name}`, style: LABEL });
    t.position.set(x0, y + cell + 2);
    root.addChild(t);
  });
  setY(y + cell + 50);

  // Furniture and props with a back, at each of their four sides.
  // Its size with its back to the north: a long side there (a bed's head at an end).
  const sizeOf = (list: [string, number, number][], kind: string): [number, number] => {
    const all = list.filter(([k]) => k === kind);
    const [, w, h] = (kind === 'bed' ? all.find(([, w, h]) => h > w) : all.find(([, w, h]) => w >= h)) ?? all[0] ?? [kind, 1, 1];
    return kind === 'bed' || w >= h ? [w, h] : [h, w];
  };
  const sides = (kinds: string[], list: [string, number, number][]) =>
    kinds.flatMap((kind) => {
      const [w, h] = sizeOf(list, kind);
      return [0, 1, 2, 3].map((b): [string, number, number, number, string] => [kind, b % 2 ? h : w, b % 2 ? w : h, b, `${kind.replace(/_/g, ' ')} · back ${'NESW'[b]}`]);
    });
  const buildingKinds = [...ORIENTED];
  const underKinds = [...new Set(UNDER.map(([k]) => k))].filter((k) => ON_WALL.has(k) || BACKED.has(k) || ORIENTED.has(k === 'bookshelf' ? 'bookcase' : k));
  // Rooms a little smaller than the other views, two items to a row.
  const isq = 34;
  const cols = Math.max(4, Math.floor((width - 32) / ((SLOT + 1) * isq) / 4) * 4);
  for (const [title, id, fn, list] of [
    ['Building furniture with a back (N, E, S, W)', 'b:gallery', 'house', sides(buildingKinds, FURNITURE)],
    ['Underground props with a back (N, E, S, W)', 'u:gallery', 'dungeon', sides(underKinds, UNDER)],
  ] as const) {
    head(title);
    const { it, spots } = sampler(id, fn, list as [string, number, number, number, string][], cols);
    const layer = new InteriorLayer(it, 0, false, false, { player: false, doors: null });
    const holder = new Container();
    holder.addChild(layer.container);
    holder.scale.set(isq);
    holder.position.set(16, getY());
    layer.container.children[0].visible = false;
    root.addChild(holder);
    for (const [label, gx, gy] of spots) {
      const t = new Text({ text: label, style: { ...LABEL, fill: id.startsWith('u') ? 0xf3ead8 : 0x2a2219, fontSize: 11 } });
      t.position.set(16 + gx * isq + 2, getY() + (gy - 0.95) * isq);
      root.addChild(t);
    }
    setY(getY() + it.ny * isq + 40);
  }

  // What is in the hand inside (`InteriorLayer.setGhost`): a bookcase on auto facing (it finds the
  // bottom wall), where it fits, where it blocks a way, and where it can't go.
  head('Ghosts: fits, blocks a way, can’t go');
  ['ok', 'doorway', 'bad'].forEach((state, k) => {
    const { it } = sampler('b:ghost', 'house', [['chest', 1, 1]], 1);
    const layer = new InteriorLayer(it, 0, false, false, { player: false, doors: null });
    layer.setGhost({ kind: 'bookcase', name: 'bookcase', x: 2, y: 4, w: 2, h: 1, cover: 0, blocks_move: false, height_ft: 6 }, state as 'ok' | 'doorway' | 'bad');
    const holder = new Container();
    holder.addChild(layer.container);
    holder.scale.set(isq);
    holder.position.set(16 + k * (SLOT + 2) * isq, getY());
    layer.container.children[0].visible = false;
    root.addChild(holder);
  });
  setY(getY() + (SLOT + 2) * isq + 40);
}
