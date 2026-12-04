// Temporary: the three candidate continent palettes (Desk item 2), picked with `?pal=a|b|c`
// (none: the current look). A: greener land, deeper woods. B: A and an area tint on the woods out
// at region and continent zoom (`uForestTint`), with the biome read jittered there (`uBioJit`) so
// the T0 cells don't show as stair-stepped edges. C: B and a blue-green cast with a thin outline
// round the woods. Removed, with the `PAL` branches in `terrain.frag`, once one is chosen.
// Shader cost per land pixel at far zoom: A none; B one multiply for the tint, two value noises
// (~40 ALU) and a texelFetch moved (not added) for the jitter; C B's plus an fwidth and ~3 ops.

type Rgb = [number, number, number];

const q = typeof location === 'undefined' ? '' : (new URLSearchParams(location.search).get('pal') ?? '').toLowerCase();
/** 0 current, 1 A, 2 B, 3 C. */
export const PAL = q === 'a' ? 1 : q === 'b' ? 2 : q === 'c' ? 3 : 0;

/** The terrain shader with the variant's `PAL` define. */
export const withPal = (frag: string) => frag.replace(/^(#version[^\n]*\n)/, `$1#define PAL ${PAL}\n`);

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
