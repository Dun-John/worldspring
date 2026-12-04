// Temporary: the three candidate continent palettes (Desk item 2), picked with `?pal=a|b|c`
// (none: the current look). A: greener land, deeper woods. B: A and an area tint on the woods out
// at region and continent zoom (`uForestTint`). C: B, the biome jitter, a blue-green cast and a
// thin outline round the woods. The jitter (`JIT`, `uBioJit`: the biome read moved along a smooth
// noise when zoomed out, so the T0 cells don't show as stair-stepped edges) is C's by default and
// can be set on any variant with `&jit=1` or `&jit=0`. Removed, with the `PAL` and `JIT` branches
// in `terrain.frag`, once one is chosen.
// Shader cost per land pixel at far zoom: A none; B one multiply; jitter two value noises (~40
// ALU), a dependent texelFetch in place of the plain one (a second where it lands on water) and a
// uniform branch; C the tint, the jitter, an fwidth and ~4 ops.

type Rgb = [number, number, number];

const q = typeof location === 'undefined' ? '' : (new URLSearchParams(location.search).get('pal') ?? '').toLowerCase();
/** 0 current, 1 A, 2 B, 3 C. */
export const PAL = q === 'a' ? 1 : q === 'b' ? 2 : q === 'c' ? 3 : 0;

const j = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('jit');
/** The biome jitter: C's, or as `&jit=` says. */
export const JIT = PAL > 0 && (j === null ? PAL === 3 : j === '1');

/** The terrain shader with the variant's `PAL` and `JIT` defines. */
export const withPal = (frag: string) => frag.replace(/^(#version[^\n]*\n)/, `$1#define PAL ${PAL}\n#define JIT ${JIT ? 1 : 0}\n`);

/** The jitter noise's frequency, per T0 cell. */
export const JIT_FREQ = 0.8;

/** The biome palette by biome id (`terrain.frag` PALETTE), for the hex wash and the sketch preview. */
export const BIOME_RGB: Rgb[] = PAL
  ? [
      [0.54, 0.63, 0.66], [0.62, 0.72, 0.74], [0.95, 0.95, 0.93], [0.78, 0.8, 0.68], [0.74, 0.71, 0.64], [0.44, 0.55, 0.42], [0.5, 0.62, 0.4],
      [0.4, 0.57, 0.41], [0.74, 0.8, 0.58], [0.8, 0.8, 0.62], [0.84, 0.79, 0.66], [0.91, 0.83, 0.63], [0.82, 0.8, 0.55], [0.34, 0.54, 0.32],
      [0.6, 0.68, 0.57], [0.53, 0.48, 0.45], [0.93, 0.91, 0.86], [0.6, 0.57, 0.58], [0.6, 0.56, 0.51],
    ]
  : [
      [0.54, 0.63, 0.66], [0.62, 0.72, 0.74], [0.95, 0.95, 0.93], [0.8, 0.79, 0.7], [0.74, 0.71, 0.64], [0.64, 0.69, 0.57], [0.68, 0.74, 0.54],
      [0.58, 0.68, 0.52], [0.82, 0.82, 0.63], [0.85, 0.81, 0.64], [0.84, 0.79, 0.66], [0.91, 0.83, 0.63], [0.86, 0.81, 0.59], [0.52, 0.65, 0.45],
      [0.66, 0.71, 0.6], [0.53, 0.48, 0.45], [0.93, 0.91, 0.86], [0.6, 0.57, 0.58], [0.6, 0.56, 0.51],
    ];

/** Biome names in id order (`BIOME_RGB`). */
export const BIOME_NAMES = ['ocean', 'lake', 'ice', 'tundra', 'alpine', 'taiga', 'temperate_forest', 'temperate_rainforest', 'grassland', 'steppe', 'cold_desert', 'hot_desert', 'savanna', 'jungle', 'swamp', 'volcanic', 'salt_flat', 'blighted_woods', 'ashlands'];

/** Peak strength of B's and C's wood tint (multiplied off the colour at region and continent zoom). */
export const FOREST_TINT = 0.15;
