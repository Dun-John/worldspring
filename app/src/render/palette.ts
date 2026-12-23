// The continent palette (`terrain.frag` PALETTE) for the hex wash and the sketch preview, and the
// woods' area tint at region and continent zoom (`uForestTint`).

type Rgb = [number, number, number];

/** The biome palette by biome id (`terrain.frag` PALETTE). */
export const BIOME_RGB: Rgb[] = [
  [0.54, 0.63, 0.66], [0.62, 0.72, 0.74], [0.95, 0.95, 0.93], [0.78, 0.8, 0.68], [0.74, 0.71, 0.64], [0.45, 0.54, 0.38], [0.5, 0.6, 0.37],
  [0.42, 0.55, 0.35], [0.7, 0.76, 0.53], [0.78, 0.77, 0.58], [0.84, 0.79, 0.66], [0.9, 0.82, 0.63], [0.79, 0.76, 0.52], [0.36, 0.52, 0.29],
  [0.49, 0.59, 0.5], [0.53, 0.48, 0.45], [0.93, 0.91, 0.86], [0.6, 0.57, 0.58], [0.6, 0.56, 0.51],
];

/** Biome names in id order (`BIOME_RGB`). */
export const BIOME_NAMES = ['ocean', 'lake', 'ice', 'tundra', 'alpine', 'taiga', 'temperate_forest', 'temperate_rainforest', 'grassland', 'steppe', 'cold_desert', 'hot_desert', 'savanna', 'jungle', 'swamp', 'volcanic', 'salt_flat', 'blighted_woods', 'ashlands'];

/** Peak strength of the woods' area tint (multiplied off the colour at region and continent zoom). */
export const FOREST_TINT = 0.15;
