// Procedural painterly sprite atlas for battlemap objects (top-down, light from the NW):
// layered fills with a darker ink outline and NW highlights, in the spirit of hand-painted
// battlemap assets. Drawn once into one mipmapped texture (frames padded apart so no mip level
// blends two of them) so objects render as instanced particles.
// Frames are addressed by kind id and variant, so generated art can replace them later.
import { PX, MIP_LEVELS, PAD } from '../scale';
import { Texture, Graphics, type Renderer, Container, Rectangle, RenderTexture, Matrix } from 'pixi.js';
import { ballista, shotStones } from '../fortProps';
import type { KindInfo } from '../../gen/client';
import { acacia, brambles, cactus, canopy, jungleTree, conifer, deadTree, mushroomRing, palm, reeds, strokes, tallGrass, trunkOnly, wildflowers } from './plants';
import { baobab, birch, fir, treeFern } from './dressing';
import { ancientOak, beastSkeleton, corpseFlower, fairyRing, hollowOak, hunterHide, idolHead, mossBoulder, nurseLog, termiteMound, warren, wateringHole } from './finds';
import { antlerPile, avalancheDebris, desertShrub, drownedStatue, frozenChest, giantRibcage, hoodoo, lilyRaft, oasis, petrifiedTree, prayerCairn, warpedStones } from './finds2b';
import { bones, fallenLog, stump } from './wood';
import { boulderStone, cutStone, rockPile, scree, smallRocks } from './stones';
import { barrels, cart, crates, haystack, headstone, marketStall, statue, well } from './yard';
import { INK, rng } from './common';
import { bedroll, campfire, firewood, tents } from './camp';
import { lampPost, marketCross, noticeBoard, signpost, stocks, waterTrough } from './street';
import { fountain, pond } from './water';
import { bench, flowerbed, fruitTree, hedge, topiary, waterWheel } from './garden';
import { bandstand, footbridge, gardenStatue, gazebo } from './structures';
import { basaltPillar, bog, iceSpire, lava, obsidian, quicksand, sinkhole, snowdrift, steamVent, thinIce } from './hazards';
import { beehive, gate, ironRailing, picketFence, stockade, vegRow, wattleFence } from './farm';
import { anvil, cairn, kurgan, lychgate, standingStone, tombSlab, yew } from './graves';
import { hitchingRail, horse } from './stable';
import { bollard, buoy, dockCrane, fishingBoat, netRack, rowboat } from './harbour';
import { birdbath, chickenCoop, flowerTub, gardenUrn, handcart, kennel, refuseHeap, sundial, washTub, waterButt } from './houseProps';
import { clothTable, cow, fishNets, flagpole, gallows, guttingTable, sheep, wellHouse } from './square';
import { goat, hens, pig, scarecrow } from './stock';
import { DRAWN_R, HALF_RES_R, TREE_KINDS, looks, type Atlas } from '../atlas';

/** Atlas width: wide enough that the height stays within 4096 too (many phones' largest texture). */
const ATLAS_W = 4096;

type Draw = (g: Graphics, r: number, rnd: () => number, v: number) => void;

const DRAW: Record<number, Draw> = {
  1: (g, r, rnd, v) => canopy(g, r, rnd, [[0x2f4a22, 0x4d6e2d, 0x7a9a3c], [0x34502a, 0x557a32, 0x88a846], [0x3a4a20, 0x62702c, 0x9aa24a], [0x2c4426, 0x46683a, 0x6f9450]][v], 7),
  2: conifer,
  3: palm,
  4: (g, r, rnd, v) => jungleTree(g, r, rnd, [[0x1e421d, 0x33642a, 0x578e39], [0x1e4423, 0x326632, 0x558f42], [0x26481c, 0x3e6c27, 0x679438], [0x1a3b1d, 0x2c5a2a, 0x4b8038]][v]),
  5: (g, r, rnd, v) => acacia(g, r, rnd, [[0x4e5428, 0x768440, 0xa0a866], [0x545428, 0x7e8642, 0xa6aa6a], [0x4a5830, 0x708a48, 0x98ae6c], [0x5a5628, 0x868444, 0xaca868]][v], v),
  6: deadTree,
  7: (g, r, rnd) => {
    canopy(g, r, rnd, [0x3e5e44, 0x5f8058, 0x8aaa78], 8);
    strokes(g, r * 0.9, rnd, 14, r * 0.35, [0x9ab888, 0x6a8a5a], 1.5);
  },
  8: (g, r, rnd, v) => canopy(g, r, rnd, [[0x3f5f2a, 0x5f7f35, 0x86a048], [0x44602e, 0x66843a, 0x8ea650], [0x4a5a2a, 0x6e7a34, 0x98a04a], [0x385a30, 0x587c40, 0x7ea058]][v], 5),
  9: (g, r, rnd) => {
    canopy(g, r, rnd, [0x2e4a22, 0x46642c, 0x6a8a3c], 11);
    strokes(g, r, rnd, 10, r * 0.25, [0x3a2e20], 1.5);
  },
  10: fallenLog,
  11: stump,
  12: boulderStone,
  // Town props.
  33: barrels,
  34: crates,
  35: cart,
  36: marketStall,
  37: well,
  39: headstone,
  40: (g, r, rnd, v) => {
    // Ruined wall segment: a run of fitted stones along x, broken ends, moss.
    const len = r * 1.75;
    const t = r * 0.95;
    const stones = 4 + (v % 3);
    for (let i = 0; i < stones; i++) {
      const x0 = -len / 2 + (len * i) / stones;
      const sw = len / stones - 1.5;
      const jitter = (rnd() - 0.5) * 3;
      const tone = [0x8e877a, 0x9a9384, 0x807a6e][Math.floor(rnd() * 3)];
      g.rect(x0, -t / 2 + jitter, sw, t).fill(tone).stroke({ width: 2, color: INK });
      g.rect(x0 + 2, -t / 2 + jitter + 2, sw - 4, t * 0.25).fill({ color: 0xb8b0a0, alpha: 0.6 });
    }
    for (let i = 0; i < 3; i++) g.circle((rnd() - 0.5) * len, t / 2 + 2 + rnd() * 4, 2 + rnd() * 3).fill(0x7e776a).stroke({ width: 1, color: INK });
    if (rnd() < 0.6) g.circle((rnd() - 0.5) * len * 0.6, (rnd() - 0.5) * t * 0.5, t * 0.3).fill({ color: 0x5a7a3a, alpha: 0.6 });
  },
  41: statue,
  42: tents,
  43: campfire,
  44: firewood,
  45: bedroll,
  // Squares and streets.
  46: waterTrough,
  47: noticeBoard,
  48: signpost,
  49: stocks,
  50: lampPost,
  51: marketCross,
  // Parks and gardens.
  52: fountain,
  53: pond,
  54: bench,
  55: flowerbed,
  56: hedge,
  57: topiary,
  58: gazebo,
  59: bandstand,
  60: gardenStatue,
  61: footbridge,
  // v63 countryside: an orchard's fruit tree and a water mill's wheel.
  62: fruitTree,
  63: (g, r) => waterWheel(g, r),
  38: haystack,
  13: smallRocks,
  14: rockPile,
  15: reeds,
  16: cactus,
  17: tallGrass,
  18: wildflowers,
  19: mushroomRing,
  20: bones,
  21: snowdrift,
  22: iceSpire,
  23: basaltPillar,
  24: obsidian,
  25: brambles,
  26: bog,
  27: quicksand,
  28: thinIce,
  29: lava,
  30: steamVent,
  31: scree,
  32: sinkhole,
  // v63 castles: a kitchen garden and a smithy's yard.
  75: vegRow,
  76: wattleFence,
  77: beehive,
  78: anvil,
  // Roadmap 5 cemeteries.
  100: cairn,
  101: standingStone,
  102: yew,
  103: lychgate,
  104: kurgan,
  105: tombSlab,
  // Roadmap 5 steppe towns' horse parks.
  106: horse,
  107: hitchingRail,
  // Roadmap 5 star walls' bastions (`fortProps.ts`).
  108: ballista,
  109: shotStones,
  // 0.67 main squares: landmarks, and the cattle, fish, cloth and parade squares' props (`square.ts`).
  110: gallows,
  111: wellHouse,
  112: cow,
  113: sheep,
  114: guttingTable,
  115: fishNets,
  116: flagpole,
  117: clothTable,
  // Houses' dressing: by their walls and in their gardens (`houseProps.ts`).
  118: waterButt,
  119: flowerTub,
  120: handcart,
  121: chickenCoop,
  122: kennel,
  123: gardenUrn,
  124: sundial,
  125: birdbath,
  126: refuseHeap,
  127: washTub,
  // 0.68: farms' stock and the scarecrow (`stock.ts`).
  128: pig,
  129: goat,
  130: hens,
  131: scarecrow,
  // 0.68 cities: a quarry's blocks (`stones.ts`).
  132: cutStone,
  // Roadmap 5 harbours (M20).
  140: rowboat,
  141: fishingBoat,
  142: bollard,
  143: dockCrane,
  144: netRack,
  145: buoy,
  // Roadmap 6 fences and walls (`town::fence`), five-foot pieces along x.
  150: picketFence,
  151: ironRailing,
  152: stockade,
  155: gate,
  // Biome dressing (its grasses are the tall grass's looks 8-31): birch, tree fern, fir, baobab.
  160: birch,
  161: treeFern,
  162: fir,
  163: baobab,
  // Its rare finds (`battlemap::finds`).
  164: fairyRing,
  165: hunterHide,
  166: nurseLog,
  167: mossBoulder,
  168: idolHead,
  169: corpseFlower,
  170: warren,
  171: ancientOak,
  172: termiteMound,
  173: wateringHole,
  174: beastSkeleton,
  175: hollowOak,
  176: giantRibcage,
  177: hoodoo,
  178: desertShrub,
  179: antlerPile,
  180: prayerCairn,
  181: avalancheDebris,
  182: lilyRaft,
  183: drownedStatue,
  184: warpedStones,
  185: petrifiedTree,
  186: frozenChest,
  187: oasis,
};

/** Room in the frame beyond the footprint (squares, by kind id) for things drawn bigger than their catalog radius
 * (tall things drawn from a high angle; the standing stone, whose top is longer than its footprint is wide; the
 * deciduous tree's and thicket's lobes, a little past their radius; the cow's horns and tail; the flagpole's
 * flag in the wind). */
const ROOM: Record<number, number> = { 128: 0.6, 129: 0.62, 130: 0.7, 131: 0.62, 121: 0.7, 127: 0.45, 112: 1.0, 116: 0.9, 1: 1.44, 171: 4.5, 9: 1.24, 106: 1.1, 155: 0.85, 142: 0.4, 107: 1.06, 100: 1.9, 101: 0.45, 103: 1.45, 105: 0.84, 62: 1.16, 56: 0.68 };

/** Kinds whose footprint radius was cut to fit the top-down drawing (v66): the drawing keeps its old reference
 * radius (squares), so it is still the same size on screen. */
const DRAW_R: Record<number, number> = { 41: 0.9, 60: 0.7, 49: 0.75, 57: 0.55, 50: 0.5, 48: 0.55 };

const frameR = (info: KindInfo) => Math.max(info.radius, DRAW_R[info.id] ?? 0, ROOM[info.id] ?? 0);

/** Whether a kind's frames are drawn at half resolution (`HALF_RES_R`). */
const halfRes = (info: KindInfo) => frameR(info) > HALF_RES_R;

export function frameRadiusPx(info: KindInfo): number {
  // Radius in px at scale 1 plus room for outlines (even when drawn at half resolution, so it halves exactly).
  const r = Math.ceil(frameR(info) * PX + 6);
  return halfRes(info) ? r + (r & 1) : r;
}

/** An atlas being drawn: its textures exist from the start, its pixels arrive in batches between tasks. */
export interface AtlasBuild {
  atlas: Atlas;
  /** Whether every frame is in (and `DRAWN_R` filled). */
  done: boolean;
  /** Settles once the build is done (or cancelled). */
  ready: Promise<void>;
  /** Draw every frame still missing, now. */
  finish(): void;
  /** Stop drawing in the background (the atlas is being dropped). */
  cancel(): void;
}

/** Room left in a task for one background batch of frames, ms. */
const SLICE_MS = 8;
/** Most frames in one background batch. */
const BATCH = 48;

/** Waits for the next task, letting input and frames through. */
function nextTask(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (s?.yield) return s.yield();
  return new Promise((done) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => done();
    ch.port2.postMessage(null);
  });
}

/** Draws the atlas in one go (the gallery's pages). */
export function buildAtlas(renderer: Renderer, catalog: KindInfo[]): Atlas {
  const b = startAtlas(renderer, catalog, false);
  b.finish();
  return b.atlas;
}

/** Lays the atlas out and makes its textures at once, then draws its frames into them a batch per task (with
 * `background`), so no task holds the main thread long; `finish` draws what is left at once. Frames never
 * overlap (they are PAD apart), so drawing them in batches gives the same pixels as drawing them together. */
export function startAtlas(renderer: Renderer, catalog: KindInfo[], background = true): AtlasBuild {
  // Each frame's drawing, in order (a tree's trunk frame reads its first look's `DRAWN_R`).
  const jobs: (() => Graphics)[] = [];
  // (`size` is a frame's logical size, `px` its size in the atlas: half that for `halfRes` kinds.)
  const placements: { id: number; v: number; x: number; y: number; size: number; px: number }[] = [];
  let x = 0;
  let y = 0;
  let rowH = 0;
  // Frames start on the PAD grid with at least PAD empty pixels after them.
  const step = (size: number) => Math.ceil(size / PAD) * PAD + PAD;
  const place = (size: number) => {
    if (x + step(size) > ATLAS_W) {
      x = 0;
      y += rowH;
      rowH = 0;
    }
    const at = { x, y };
    x += step(size);
    rowH = Math.max(rowH, step(size));
    return at;
  };
  // Biggest frames first, so each row's frames are about one height (the atlas stays within 4096 px).
  // The big ones are drawn scaled by a half (strokes and all, so their lines keep their weight on the map).
  const res = (info: KindInfo) => (halfRes(info) ? 0.5 : 1);
  const bySize = [...catalog].sort((a, b) => frameRadiusPx(b) * res(b) - frameRadiusPx(a) * res(a));
  // Each tree with its crown hidden too (the canopy toggle): a frame the size of its others, the ring where
  // its first look's crown spreads. Beside its looks, so that it shares their rows (last of all, after the
  // small frames, they stood the atlas 40 px past 4096).
  const trunkAt: { id: number; x: number; y: number; size: number; px: number }[] = [];
  for (const info of bySize) {
    const rpx = frameRadiusPx(info);
    const size = rpx * 2;
    const s = res(info);
    const draw = DRAW[info.id] ?? DRAW[12];
    const r = (DRAW_R[info.id] ?? info.radius) * PX;
    for (let v = 0; v < looks(info.id); v++) {
      const at = place(size * s);
      jobs.push(() => {
        const g = new Graphics();
        g.position.set(at.x + rpx * s, at.y + rpx * s);
        g.scale.set(s);
        draw(g, r, rng(info.id * 131 + v * 17 + 7), v);
        const b = g.getLocalBounds();
        (DRAWN_R[info.id] ??= [])[v] = Math.max(1, (b.maxX - b.minX + b.maxY - b.minY) / 4 - 1);
        if (import.meta.env.DEV) {
          // Art past the frame is cut off flat (and could bleed into the next frame's mips).
          const over = Math.max(-b.minX, b.maxX, -b.minY, b.maxY) - rpx;
          if (over > 0.5) console.warn(`[atlas] ${info.id} ${info.name} v${v}: ${over.toFixed(1)} px past its frame`);
        }
        return g;
      });
      placements.push({ id: info.id, v, x: at.x, y: at.y, size, px: size * s });
    }
    if (!TREE_KINDS.has(info.id)) continue;
    const at = place(size * s);
    jobs.push(() => {
      const g = new Graphics();
      g.position.set(at.x + rpx * s, at.y + rpx * s);
      g.scale.set(s);
      const ring = Math.min(rpx - 4, DRAWN_R[info.id]?.[0] ?? info.radius * PX);
      trunkOnly(g, (DRAW_R[info.id] ?? info.radius) * PX, ring, rng(info.id * 131 + 977), info.id);
      return g;
    });
    trunkAt.push({ id: info.id, x: at.x, y: at.y, size, px: size * s });
  }
  // Shadow blob: stacked translucent discs approximate a soft falloff.
  const shadowAt = place(128);
  jobs.push(() => {
    const sg = new Graphics();
    sg.position.set(shadowAt.x + 64, shadowAt.y + 64);
    for (let i = 0; i < 12; i++) sg.circle(0, 0, 62 - i * 4).fill({ color: 0x000000, alpha: 0.09 });
    return sg;
  });

  const height = y + rowH;
  // (As `generateTexture` made it: resolution 1, the renderer's antialiasing, mipmapped once at the end.)
  const rt = RenderTexture.create({
    width: ATLAS_W,
    height,
    resolution: 1,
    antialias: renderer.view.antialias,
    autoGenerateMipmaps: true,
    mipLevelCount: MIP_LEVELS,
  });
  // A half-resolution frame's texture keeps its logical size (`orig`: what sprites and particles size their quads
  // by), so it is stretched back over the same area as a full one.
  const tex = (p: { x: number; y: number; size: number; px: number }) =>
    new Texture({ source: rt.source, frame: new Rectangle(p.x, p.y, p.px, p.px), orig: new Rectangle(0, 0, p.size, p.size) });
  const frames: Texture[][] = [];
  for (const p of placements) (frames[p.id] ??= [])[p.v] = tex(p);
  const shadow = new Texture({ source: rt.source, frame: new Rectangle(shadowAt.x, shadowAt.y, 128, 128) });
  const trunks: Texture[] = [];
  for (const p of trunkAt) trunks[p.id] = tex(p);
  if (import.meta.env.DEV && height > 4096) console.warn(`[atlas] ${height} px tall: past 4096`);

  let next = 0;
  let cancelled = false;
  let settle!: () => void;
  const build: AtlasBuild = {
    atlas: { frames, shadow, trunks },
    done: false,
    ready: new Promise<void>((r) => (settle = r)),
    finish: () => {
      while (!build.done && !cancelled) batch(Infinity, Infinity);
    },
    cancel: () => {
      cancelled = true;
      settle();
    },
  };
  // Draws frames until `deadline` (ms) or `most` of them, renders them in and frees them.
  const batch = (deadline: number, most: number) => {
    const root = new Container();
    do root.addChild(jobs[next++]());
    while (next < jobs.length && root.children.length < most && performance.now() < deadline);
    // (The first batch clears the new texture to transparent; later ones draw over it.)
    renderer.render({ container: root, target: rt, clear: next === root.children.length, clearColor: [0, 0, 0, 0], transform: new Matrix() });
    root.destroy({ children: true });
    if (next === jobs.length) {
      rt.source.updateMipmaps();
      build.done = true;
      settle();
    }
  };
  if (background)
    void (async () => {
      while (!build.done && !cancelled) {
        await nextTask();
        if (!build.done && !cancelled) batch(performance.now() + SLICE_MS, BATCH);
      }
    })();
  return build;
}
