// The battlemap atlas's tables and its frames' shape, apart from its drawing code (`atlas/build.ts`, loaded
// with the other sprites' drawing code: render/sprites.ts).
import { PX } from './scale';
import type { Texture } from 'pixi.js';
import { FT } from './pen';
export { rng, shade, blob, oval } from './atlas/common';

/** Atlas resolution: pixels per 5-ft square. */
export { PX };
/** Looks per kind. Must divide 256: `battlePrep` packs the turned flag above an object's variant byte. */
export const VARIANTS = 4;
/** Kinds with more looks than that (by id; also dividing 256): the market stall, four awnings by four goods. */
const LOOKS: Record<number, number> = { 36: 16, 155: 3 };
/** How many looks a kind has: an object's variant picks `variant % looks(kind)`. */
export const looks = (id: number): number => LOOKS[id] ?? VARIANTS;

export interface Atlas {
  /** frames[kindId][variant] */
  frames: Texture[][];
  /** Soft round shadow blob (unit radius = half the frame). */
  shadow: Texture;
  /** trunks[kindId]: a tree with its crown hidden (the canopy toggle), the same size as its frames. */
  trunks: Texture[];
}

/** The trees, by kind id: what the canopy toggle strips to their trunks (`trunkOnly`). */
export const TREE_KINDS: ReadonlySet<number> = new Set([1, 2, 3, 4, 5, 6, 7, 62, 102, 907, 908, 909, 910]);

/** Biome dressing art batch 1, proposed (gallery ids until the generator has kinds for them; the gallery shows
 * each beside `like`, the look it relates to): the tall grass's new looks (drawn as tall grass looks 4-27, four
 * each) and four trees. */
export const PROPOSED: readonly { id: number; name: string; like: number; radius: number; height: number }[] = [
  { id: 901, name: 'G1 seed-head grass', like: 17, radius: 0.6, height: 3 },
  { id: 902, name: 'G2 fern clump', like: 17, radius: 0.6, height: 2 },
  { id: 903, name: 'G3 sedge tussock', like: 17, radius: 0.6, height: 2 },
  { id: 904, name: 'G4 heather', like: 17, radius: 0.6, height: 1.5 },
  { id: 905, name: 'G5 dry bunchgrass', like: 17, radius: 0.6, height: 2 },
  { id: 906, name: 'G6 snow-tipped grass', like: 17, radius: 0.6, height: 2 },
  { id: 909, name: 'T3 fir', like: 2, radius: 0.9, height: 50 },
  { id: 907, name: 'T1 birch', like: 1, radius: 1.6, height: 40 },
  { id: 908, name: 'T2 tree fern', like: 3, radius: 1.2, height: 15 },
  { id: 910, name: 'T4 baobab', like: 5, radius: 3, height: 45 },
];

/** Where the standing part of a thing stands in its frame when it is off the middle: px below the centre (above
 * when negative), by kind id, before the frame is turned (its drop shadow falls from there: `BattlemapLayer`).
 * The headstone stands at the head of its grave; the rest stand at the centre. */
export const UPRIGHT_FOOT: Record<number, number> = { 39: -1.35 * FT };

/** Each frame's drawn size: about half its art's width and height averaged, atlas px at scale 1, by kind id and
 * look (filled by `buildAtlas`). A small prop's drop shadow is sized to it, not to its placement radius
 * (`dropShadowOf`). */
export const DRAWN_R: number[][] = [];
