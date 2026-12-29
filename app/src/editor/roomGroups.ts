// Room kinds in groups, for the menus that choose one (a building's and a site's lists are over
// 150 names long). A kind not listed here shows under Other.

const BY_GROUP: [string, string[]][] = [
  ['Bedrooms', [
    'bedroom', 'guest room', "owner's quarters", 'chamber', 'master bedroom', "lord's chamber", 'bedchamber', 'solar', 'guest chamber', "servants' quarters", 'great chamber', 'dorter', 'dormitory',
    'bunk room', 'best chamber', "innkeeper's quarters", "keeper's room", "monk's cell", 'boudoir', 'dressing room', 'nursery', "servants' bedroom", 'wardrobe', 'bathroom', 'baths', 'infirmary',
    "smiths' quarters", "captain's quarters", "guildmaster's quarters",
  ]],
  ['Living & dining', [
    'main room', 'hearth room', 'living room', 'common room', 'taproom', 'snug', 'private dining room', 'dining room', 'mess hall', 'refectory', 'banqueting hall', 'parlor', 'salon', 'drawing room', 'morning room', 'music room',
    'smoking room', 'sitting room', 'conservatory', 'billiard room', "servants' hall", 'yurt', 'felt hall', 'felt common room', 'guild hall',
  ]],
  ['Kitchens & stores', [
    'kitchen', 'scullery', 'pantry', 'buttery', "butler's pantry", 'larder', 'storeroom', 'loft storage', 'keg cellar', 'wine cellar', 'cellar', 'box room', 'wick store', 'oil store', 'loot store', 'tool store', 'powder store',
    'coal store', 'ore store', 'ore bins', 'cook pit', 'refuse pit', 'well room', 'cistern', 'mushroom farm', "smugglers' cache",
  ]],
  ['Halls of state', [
    'great hall', 'throne room', 'ballroom', 'audience chamber', 'council chamber', 'courtroom', 'long gallery', "minstrels' gallery", 'gallery', 'trophy hall', 'masterpiece gallery', 'auditorium', 'backstage', 'arena floor', 'stands',
    'pillared hall', 'pillared gallery', 'ancestor hall', 'guardian hall',
  ]],
  ['Work & trade', [
    'shop', 'workshop', 'forge', 'great forge', 'furnace room', 'quench room', 'brewhouse', 'brewery', 'warehouse floor', 'office', "foreman's office", 'counting house', 'meeting room', 'sample room', 'job-board room', 'meal floor',
    'stone floor', 'bin floor', 'dust floor', 'threshing floor', 'hay mow', 'hayloft', 'stables', 'tack room', 'lamp room', 'lamp gallery', 'watch room', 'winch room', 'pump room', 'golem workshop',
  ]],
  ['Study & magic', ['study', 'library', 'reading room', 'archive', 'scriptorium', 'map room', 'laboratory', 'observatory', 'summoning circle', 'scrying room', 'specimen vault', 'menagerie', 'warded vault']],
  ['Worship', [
    'nave', 'sanctuary', 'sanctum', 'chapel', 'side chapel', 'royal chapel', 'oratory', 'shrine', 'vestry', 'robing room', 'chapter house', 'cloister walk', 'garth', 'felt sanctuary', 'bell loft', 'belfry stair', 'belfry', 'narthex',
    'processional way', "priests' cells", 'ritual pool', 'ritual chamber', 'reliquary', 'chapel of rest', 'sunken chapel', 'fire sanctum', 'brazier hall', 'offering pit', 'sacrifice pit', "shaman's hut", "rat-priest's den",
  ]],
  ['Tombs', [
    'crypt', 'ossuary', 'tomb chamber', 'burial hall', 'tomb', 'embalming room', 'sealed tomb', 'false tomb', 'catacomb gallery', 'catacomb passage', 'bone chapel', 'bone pit', 'charnel pit', 'skull gallery', 'burial niches',
    'crypt of the old lords',
  ]],
  ['Guards & defence', [
    'guardroom', 'guard room', 'guard post', 'armory', 'barrack room', 'barracks', 'drowned barracks', 'garrison', "officers' quarters", 'battlements', 'wall walk', 'tower room', 'tower top', 'tower cellar', 'gate passage', 'gatehouse',
    'broken gatehouse', 'gate hall', 'lookout',
  ]],
  ['Prisons', [
    'cell', 'holding cell', 'solitary cell', 'cell row', 'cell block', 'cell corridor', 'prison block', 'prison', 'dungeon', 'oubliette', 'pit room', 'holding pen', 'beast pen', 'torture chamber', 'interrogation room', "warden's office",
  ]],
  ['Treasure & secrets', ['vault', 'old vault', 'secret vault', "fence's vault", 'strongroom', 'treasury', 'treasure nook', 'boss chamber', 'heart of the maze', 'trapped end', 'hidden entry', 'hidden stair', "thieves' stair"]],
  ['Halls & passages', [
    'hall', 'entry hall', 'entrance hall', 'foyer', 'antechamber', 'corridor', 'passage', 'landing', 'stair hall', 'stair foot', 'screens passage', 'mural passage', 'arcade', 'tunnel', 'crossing', 'junction', 'ring corridor', 'maze gate',
    'maze passage', 'open to below', 'floor',
  ]],
  ['Yards & roofs', ['courtyard', 'keep yard', 'inn yard', 'dirt yard', 'yard gallery', 'roof', 'roof terrace']],
  ['Caves', [
    'cavern', 'grotto', 'ledge', 'crystal grotto', 'crystal shelf', 'crystal cavern', 'geode', 'fungus grotto', 'fungus forest', 'spore grotto', 'mycelium hall', 'pool chamber', 'bat roost', 'ice shelf', 'ice cavern', 'frozen pool',
    'icicle gallery', 'side pocket', 'chasm hall', 'cave-in', 'island',
  ]],
  ['Lava', ['basalt shelf', 'basalt hall', 'lava tube', 'tube gallery', 'obsidian gallery', 'lava cavern', 'scorched grotto', 'vent chamber']],
  ['Water & drains', ['flooded stair', 'flooded passage', 'flooded hall', 'flooded gallery', 'flooded cavern', 'sump', 'drain chamber', 'culvert', 'overflow chamber']],
  ['Mines', ['haulage way', 'drift', 'stope', 'collapsed stope', 'ore chamber', 'shaft head', 'adit', 'lift landing', 'winze']],
  ['Lairs', ['lair', 'den', 'nest', 'nest chamber', 'gnawing chamber', 'warren mouth', 'crawlway', 'wolf pen', 'rat warren', 'ratfolk burrow', 'giant rat pen', 'ratfolk nest']],
];

const GROUP_OF = new Map(BY_GROUP.flatMap(([g, kinds]) => kinds.map((k) => [k, g] as const)));

/** `kinds` in their groups (those with any), each in order of the name shown. */
export function groupRooms(kinds: string[], name: (kind: string) => string): { label: string; kinds: string[] }[] {
  const by = new Map<string, string[]>();
  for (const k of kinds) {
    const g = GROUP_OF.get(k) ?? 'Other';
    by.set(g, [...(by.get(g) ?? []), k]);
  }
  return [...BY_GROUP.map(([g]) => g), 'Other'].flatMap((label) => {
    const list = by.get(label);
    return list ? [{ label, kinds: list.sort((a, b) => name(a).localeCompare(name(b))) }] : [];
  });
}
