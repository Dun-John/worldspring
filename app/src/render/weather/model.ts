// The map's weather: its kinds, the weather a place's climate makes likely (`likely`), and random
// weather that drifts from one kind to the likely next (`next`), each step from the world's seed,
// the region of the view and the step's number (the same everywhere it is asked). Looks only:
// nothing here changes sight or going.

/** The climate at a point (`worldgen::gazetteer::climate_json`). */
export interface Climate {
  biome: string;
  temp_c: number;
  precip_mm: number;
  elevation_ft: number;
  lat: number;
  /** The way the prevailing wind blows (unit; +x east, +y south). */
  wind: [number, number];
  coast: boolean;
  volcanic: boolean;
}

export const KINDS = ['clear', 'overcast', 'mist', 'drizzle', 'rain', 'storm', 'snow', 'blizzard', 'sandstorm', 'duststorm', 'ashfall', 'haze', 'blightmist', 'embers', 'fireflies', 'leaves'] as const;
export type WeatherKind = (typeof KINDS)[number];

export const LABEL: Record<WeatherKind, string> = {
  clear: 'Clear',
  overcast: 'Overcast',
  mist: 'Mist',
  drizzle: 'Drizzle',
  rain: 'Rain',
  storm: 'Thunderstorm',
  snow: 'Snow',
  blizzard: 'Blizzard',
  sandstorm: 'Sandstorm',
  duststorm: 'Dust storm',
  ashfall: 'Ashfall',
  haze: 'Heat haze',
  blightmist: 'Blight mist',
  embers: 'Drifting embers',
  fireflies: 'Fireflies',
  leaves: 'Falling leaves',
};

/** Weather set by hand or drifting: off, one kind as chosen, or random for the place. */
export type WeatherMode = 'off' | 'manual' | 'random';
/** About how long random weather holds before it moves on (minutes). */
export const PACE_MIN = { slow: 12, normal: 6, fast: 3 } as const;
export type Pace = keyof typeof PACE_MIN;

/** What the map draws: a kind and how heavy (0-1), and the wind (unit). */
export interface Weather {
  kind: WeatherKind;
  strength: number;
  wind: [number, number];
}

type W = Partial<Record<WeatherKind, number>>;

/** Each biome's weather over a year, before its climate shapes it. */
const BIOME: Record<string, W> = {
  ocean: { clear: 4, overcast: 4, mist: 2, drizzle: 2, rain: 3, storm: 1.5 },
  lake: { clear: 4, overcast: 3, mist: 3, drizzle: 2, rain: 2, storm: 1 },
  ice: { clear: 3, overcast: 3, snow: 4, blizzard: 3, mist: 1 },
  tundra: { clear: 3, overcast: 4, snow: 4, blizzard: 2, mist: 2, drizzle: 1 },
  alpine: { clear: 4, overcast: 3, mist: 3, snow: 4, blizzard: 2, rain: 1 },
  taiga: { clear: 3, overcast: 4, mist: 3, snow: 4, drizzle: 2, rain: 1 },
  temperate_forest: { clear: 4, overcast: 4, mist: 2, drizzle: 3, rain: 3, storm: 1, snow: 1, leaves: 2.5 },
  temperate_rainforest: { clear: 2, overcast: 4, mist: 4, drizzle: 4, rain: 4, storm: 1 },
  grassland: { clear: 6, overcast: 3, drizzle: 1.5, rain: 2, storm: 1.5, snow: 0.5 },
  steppe: { clear: 6, overcast: 2, duststorm: 1.5, rain: 1, storm: 1, snow: 1 },
  cold_desert: { clear: 7, overcast: 2, duststorm: 2, snow: 1 },
  hot_desert: { clear: 8, haze: 4, sandstorm: 2, overcast: 0.5 },
  savanna: { clear: 6, haze: 2, overcast: 2, rain: 2, storm: 2, duststorm: 0.5 },
  jungle: { clear: 2, overcast: 3, mist: 3, drizzle: 2, rain: 5, storm: 3 },
  swamp: { clear: 2, overcast: 4, mist: 5, drizzle: 3, rain: 3, storm: 1, fireflies: 3 },
  volcanic: { clear: 2, overcast: 3, ashfall: 3, embers: 4, haze: 1.5, rain: 1 },
  salt_flat: { clear: 8, haze: 4, sandstorm: 1.5 },
  blight: { overcast: 4, blightmist: 5, mist: 2, drizzle: 2, clear: 1 },
  ashland: { overcast: 3, ashfall: 4, embers: 1.5, clear: 2, haze: 1 },
};

const WET: WeatherKind[] = ['drizzle', 'rain', 'storm'];
const FROZEN: WeatherKind[] = ['snow', 'blizzard'];

/** The weather a place's climate makes likely: weights by kind (summing to 1). */
export function likely(c: Climate): Record<WeatherKind, number> {
  const base = BIOME[c.biome] ?? BIOME.grassland;
  const w = Object.fromEntries(KINDS.map((k) => [k, base[k] ?? 0])) as Record<WeatherKind, number>;
  // Rain falls as snow in the cold: all of it below freezing, part of it near.
  const cold = Math.min(1, Math.max(0, (3 - c.temp_c) / 6));
  if (cold > 0) {
    const fall = (w.drizzle + w.rain) * cold;
    w.snow += fall;
    w.blizzard += w.storm * cold;
    w.drizzle *= 1 - cold;
    w.rain *= 1 - cold;
    w.storm *= 1 - cold;
  } else {
    // (Snow kept only where it is cold enough.)
    for (const k of FROZEN) w[k] *= Math.min(1, Math.max(0, (8 - c.temp_c) / 8));
  }
  // Wet places rain more, dry ones less; high ground snows.
  const wet = Math.min(2.2, Math.max(0.25, c.precip_mm / 900));
  for (const k of [...WET, ...FROZEN]) w[k] *= wet;
  if (c.elevation_ft > 6000) {
    w.snow += 1.5;
    w.mist += 1;
  }
  if (c.coast) w.mist += 1.5;
  if (c.volcanic) w.ashfall += 1.5;
  // Heat haze only in the heat (or over hot rock); fireflies and falling leaves not in a frost.
  if (!c.volcanic) w.haze *= Math.min(1, Math.max(0, (c.temp_c - 18) / 8));
  if (c.volcanic) w.embers += 1;
  w.fireflies *= Math.min(1, Math.max(0, (c.temp_c - 2) / 8));
  w.leaves *= Math.min(1, Math.max(0, (c.temp_c + 2) / 6));
  const sum = KINDS.reduce((s, k) => s + w[k], 0) || 1;
  for (const k of KINDS) w[k] /= sum;
  return w;
}

/** How readily each kind moves to another: the weather builds and clears by steps. */
const NEAR: Record<WeatherKind, WeatherKind[]> = {
  clear: ['overcast', 'haze', 'mist'],
  overcast: ['clear', 'drizzle', 'rain', 'snow', 'mist'],
  mist: ['clear', 'overcast', 'drizzle'],
  drizzle: ['overcast', 'rain', 'mist'],
  rain: ['drizzle', 'storm', 'overcast'],
  storm: ['rain'],
  snow: ['overcast', 'blizzard', 'clear'],
  blizzard: ['snow'],
  sandstorm: ['haze', 'clear'],
  duststorm: ['clear', 'overcast'],
  ashfall: ['overcast', 'clear'],
  haze: ['clear', 'sandstorm'],
  blightmist: ['overcast', 'mist'],
  embers: ['clear', 'ashfall', 'haze'],
  fireflies: ['clear', 'mist'],
  leaves: ['clear', 'overcast', 'drizzle'],
};

/** A small, fast hash (32-bit) of integers: the step's randomness. */
function mix(...xs: number[]): number {
  let h = 0x811c9dc5;
  for (const x of xs) {
    h = Math.imul(h ^ (x | 0), 0x01000193);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
  }
  return (h >>> 0) / 4294967296;
}

/** The region (20 mi cells) a world point lies in. */
export const REGION_FT = 20 * 5280;
export const regionOf = (x: number, y: number): [number, number] => [Math.floor(x / REGION_FT), Math.floor(y / REGION_FT)];

/**
 * The weather after `from` at step `step` in region `region` of world `seed`: a likely kind for the
 * place, the more likely the nearer it is to `from` (staying put likely too), and how heavy it is.
 */
export function next(from: WeatherKind | null, c: Climate, seed: number, region: [number, number], step: number): { kind: WeatherKind; strength: number } {
  const w = likely(c);
  const p = KINDS.map((k) => {
    if (!from) return w[k];
    // (Either way round: a storm builds from overcast as overcast follows a storm.)
    const near = k === from ? 3 : NEAR[from].includes(k) || NEAR[k].includes(from) ? 1.5 : 0.25;
    return w[k] * near;
  });
  const sum = p.reduce((a, b) => a + b, 0);
  let r = mix(seed, region[0], region[1], step, 1) * sum;
  let kind: WeatherKind = 'clear';
  for (let i = 0; i < KINDS.length; i++) {
    r -= p[i];
    if (r <= 0) {
      kind = KINDS[i];
      break;
    }
  }
  const heavy = kind === 'storm' || kind === 'blizzard' || kind === 'sandstorm';
  const strength = (heavy ? 0.6 : 0.3) + mix(seed, region[0], region[1], step, 2) * (heavy ? 0.4 : 0.55);
  return { kind, strength };
}

/** A climate in a few words: "temperate forest, 9 °C, wet". */
export function climateWords(c: Climate): string {
  const wet = c.precip_mm > 1400 ? 'very wet' : c.precip_mm > 800 ? 'wet' : c.precip_mm > 350 ? 'fairly dry' : 'dry';
  return `${c.biome.replace(/_/g, ' ')}, ${Math.round(c.temp_c)} °C, ${wet}`;
}

/** Where the wind comes from, in words ("from the west"). */
export function windWords(wind: [number, number]): string {
  const from = [-wind[0], -wind[1]];
  const a = (Math.atan2(from[1], from[0]) * 180) / Math.PI;
  const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return `from the ${names[((Math.round(a / 45) % 8) + 8) % 8]}`;
}
