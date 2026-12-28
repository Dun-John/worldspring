// What the item pickers (`ui/ItemPicker.svelte`) sort things into, and what the renderers can do with
// each kind: turn it, give it another look. Battlemap objects by catalog id; building furniture and
// underground props by kind. A kind not listed here goes in "Other" (the gallery names any), so
// nothing ever drops out of a picker.
import { looksOf, ORIENTED, UNDER_DRAWN, VARIED } from '../render/furniture';
import { BACKED, ON_WALL, SCATTERED, sharedKind } from '../render/InteriorLayer';

/** Battlemap objects by group (catalog ids), in the order the picker shows them. */
export const BATTLE_GROUPS: [string, number[]][] = [
  ['Trees', [1, 2, 162, 160, 3, 4, 5, 163, 161, 6, 7, 171, 175]],
  ['Plants', [8, 9, 10, 11, 15, 16, 17, 18, 19]],
  ['Rocks', [12, 13, 14, 132, 20, 21, 22, 23, 24]],
  ['Hazards', [25, 26, 27, 28, 29, 30, 31, 32]],
  ['Props', [33, 34, 35, 38, 131, 40, 41]],
  ['Camp', [42, 43, 44, 45]],
  // Biome dressing: the wild's rare finds
  ['Finds', [164, 165, 166, 167, 168, 169, 170, 172, 173, 174, 176, 177, 178, 179, 180, 181, 182, 183, 184, 185, 186, 187]],
  ['Squares & streets', [36, 37, 46, 47, 48, 49, 50, 51]],
  ['Park & garden', [52, 53, 54, 55, 56, 57, 58, 59, 60, 61]],
  // v63 castles
  ['Kitchen garden & smithy', [75, 76, 77, 78]],
  // Roadmap 6 fences: the line tool's picket, railing, stockade and gate leaf (a piece or two by hand too)
  ['Fences', [150, 151, 152, 155]],
  // Roadmap 5 cemeteries
  ['Cemetery', [39, 100, 101, 102, 103, 104, 105]],
  // Roadmap 5 steppe towns' horse parks (the trough, haystack and cart stay in their own groups)
  ['Horses', [106, 107]],
];

/** The groups of furniture and props inside, in the order the picker shows them. */
export const INSIDE_GROUPS = [
  'Beds & seating', 'Tables & counters', 'Storage', 'Kitchen & craft', 'Great hall', 'Guild & civic', 'Stables, yard & roof', 'Worship & tombs', 'Light & fire', 'Prison & grim',
  'Cave & nature', 'Mine & works', 'Remains & clutter', 'Traps & hazards', 'Locks & keys', 'Terrain', 'Ways & fixtures',
];

const BY_GROUP: Record<string, string[]> = {
  'Beds & seating': ['bed', 'cot', 'bedroll', 'yurt_pallet', 'floor_cushion', 'bench', 'pew', 'chair', 'couch', 'armchair', 'booth_seat', 'throne', 'dais', 'stage'],
  'Tables & counters': ['table', 'long_table', 'desk', 'booth_table', 'bar', 'counter', 'display', 'sideboard', 'billiard_table'],
  Storage: ['chest', 'painted_chest', 'wardrobe', 'shelf', 'bookcase', 'bookshelf', 'dresser', 'washstand', 'long_clock', 'barrel', 'keg_rack', 'crate', 'sacks', 'weapon_rack', 'hoard', 'powder'],
  'Kitchen & craft': ['hearth', 'yurt_hearth', 'oven', 'forge', 'anvil', 'workbench', 'cauldron', 'alchemy_bench', 'vat', 'bucket', 'bath', 'piano', 'telescope', 'arcane_workbench'],
  'Great hall': [
    'throne_dais', 'low_dais', 'chair_of_office', 'high_table', 'carpet_runner', 'tapestry', 'wall_banner', 'standing_banner', 'font', 'cloister_well',
    'dance_floor', 'harpsichord', 'musicians_corner', 'refreshment_table', 'garden_path',
  ],
  'Guild & civic': ['council_table', 'counting_desk', 'strongbox', 'job_board', 'guild_arms'],
  'Stables, yard & roof': ['ballista', 'stable_stall', 'hay', 'water_jar', 'planter', 'washing_line', 'awning', 'roof_dome'],
  'Worship & tombs': ['altar', 'side_altar', 'god_statue', 'candle_stand', 'carved_screen', 'screen_gate', 'statue', 'sarcophagus', 'urn', 'coffin', 'effigy', 'niche', 'offering', 'glyph', 'bell', 'fountain', 'totem', 'arcane_focus'],
  'Light & fire': ['brazier', 'candles', 'sconce', 'lantern', 'campfire'],
  'Prison & grim': ['cage', 'chains', 'iron_maiden', 'stocks', 'rack'],
  'Cave & nature': ['stalagmite', 'rock_column', 'boulder', 'crystal', 'fungus', 'mushroom', 'toadstool', 'shelf_fungus', 'mycelium', 'web', 'guano', 'moss', 'nest', 'ice', 'ice_sheet', 'basalt', 'obsidian', 'sulfur', 'glass_pool'],
  'Mine & works': ['timber', 'rail', 'ore_cart', 'ore_vein', 'tools', 'winch', 'post'],
  'Remains & clutter': ['bones', 'skeleton', 'skulls', 'rubble', 'collapsed_wall', 'debris', 'cobweb', 'banner', 'rug', 'rat_nest', 'scorched', 'wall_stub', 'fallen_column', 'bone_mound'],
  'Traps & hazards': ['trap', 'pit', 'cave_in', 'vent', 'lava', 'cracked_floor', 'flooded_pit', 'spiked_pit', 'sand_hatch'],
  'Locks & keys': ['key'],
  Terrain: ['water_shallow', 'water_deep', 'chasm', 'rubble_slope', 'rope_bridge', 'stone_bridge', 'stepping_stone'],
  'Ways & fixtures': ['exit', 'up', 'down', 'tunnel', 'ladder', 'pipe', 'well', 'trapdoor', 'spiral_stair', 'link_down', 'pillar', 'barricade', 'steps', 'climb_ladder', 'platform', 'balcony', 'scaffold'],
};

/** Kind (building furniture or underground prop) → its group in the pickers. */
export const ITEM_GROUPS: Record<string, string> = Object.fromEntries(Object.entries(BY_GROUP).flatMap(([g, kinds]) => kinds.map((k) => [k, g])));

/** A kind's group inside ("Other" for one not listed). */
export const itemGroup = (kind: string): string => ITEM_GROUPS[kind] ?? 'Other';

/** Whether a piece inside can be turned to look different: one with a back or a wall side, or
 * one not square (a quarter turn swaps its width and depth). */
export function turnsInside(kind: string, underground: boolean, w = 1, h = 1): boolean {
  if (w !== h) return true;
  const shared = sharedKind(kind, underground);
  return shared ? ORIENTED.has(shared) : ON_WALL.has(kind) || BACKED.has(kind);
}

/** How many looks a piece inside has to choose from (as `InteriorLayer.itemKey` reads them). */
export function looks(kind: string, underground: boolean): number {
  if (kind === 'key') return looksOf(kind);
  const shared = sharedKind(kind, underground);
  if (shared) return VARIED.has(shared) ? looksOf(shared) : 1;
  return SCATTERED.has(kind) || UNDER_DRAWN.has(kind) ? 4 : 1;
}
