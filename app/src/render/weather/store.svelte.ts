// The weather as set here: off, a kind by hand, or random for the place (kept in this browser,
// `map.weather`), and the driver that makes it the weather shown at the view: by hand, as set; at
// random, from the climate at the view's middle (asked of the generator when the view moves to
// another region) drifting step by step (`model::next`). While playing, the play session's
// weather is shown instead (`PlayState.weather`, the GM's).

import { KINDS, PACE_MIN, regionOf, next, type Climate, type Pace, type Weather, type WeatherKind, type WeatherMode } from './model';

export interface WeatherSettings {
  mode: WeatherMode;
  /** The kind set by hand. */
  kind: WeatherKind;
  /** How heavy (0-1): by hand, as set; at random, scales the drawn strength (0.7: as drawn). */
  strength: number;
  pace: Pace;
}

export const DEFAULT_WEATHER: WeatherSettings = { mode: 'random', kind: 'rain', strength: 0.7, pace: 'normal' };

/** Settings read from anything stored or sent: unknown values fall back to the defaults. */
export function cleanSettings(raw: unknown): WeatherSettings {
  const r = (raw ?? {}) as Partial<WeatherSettings>;
  return {
    mode: r.mode === 'manual' || r.mode === 'off' ? r.mode : 'random',
    kind: KINDS.includes(r.kind as WeatherKind) ? (r.kind as WeatherKind) : DEFAULT_WEATHER.kind,
    strength: typeof r.strength === 'number' && Number.isFinite(r.strength) ? Math.min(1, Math.max(0.05, r.strength)) : DEFAULT_WEATHER.strength,
    pace: r.pace === 'slow' || r.pace === 'fast' ? r.pace : 'normal',
  };
}

const KEY = 'map.weather';

function read(): WeatherSettings {
  try {
    return cleanSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_WEATHER };
  }
}

class WeatherStore {
  settings = $state<WeatherSettings>(read());
  /** The weather shown now and the climate it was drawn for (for the readout). Raw: the map sets
   * them from every frame, and a deep `$state` would hand back a new proxy each time (never the
   * object set, so every frame would count as a change). */
  shown = $state.raw<Weather | null>(null);
  climate = $state.raw<Climate | null>(null);
  /** Draws the next random weather now (the app's driver). */
  onRoll: () => void = () => {};

  set(change: Partial<WeatherSettings>) {
    this.settings = cleanSettings({ ...this.settings, ...change });
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      // Private mode: not remembered.
    }
  }
}

export const weatherStore = new WeatherStore();

/** Asks the climate at a point (`GenClient.climate`). */
export type AskClimate = (x: number, y: number) => Promise<Climate | null>;

/** Asked again after no answer to use, and after one that never came (ms). */
const ASK_AGAIN_MS = 1000;
const ASK_LOST_MS = 15_000;

/**
 * Makes settings the weather shown at the view. `tick` is cheap (called every frame): it asks for
 * the climate only when the view's region changes, and draws the next weather only when a step
 * of the pace has passed (or `roll`).
 */
export class WeatherDriver {
  /** The region the climate is of. */
  private region: [number, number] | null = null;
  /** When the climate was last asked for, and which ask is waited for (0: none). */
  private askedAt = -Infinity;
  private asking = 0;
  private asks = 0;
  private climate: Climate | null = null;
  private current: { kind: WeatherKind; strength: number } | null = null;
  private step = -1;
  private nonce = 0;
  private seedAt = -1;

  constructor(
    private readonly ask: AskClimate,
    private readonly seed: () => number,
  ) {}

  /** The climate the weather was last drawn for. */
  get climateHere(): Climate | null {
    return this.climate;
  }

  /** Draw the next weather now. */
  roll() {
    this.nonce++;
  }

  /** A new world: forget the place. */
  reset() {
    [this.region, this.climate, this.current, this.step] = [null, null, null, -1];
    // (An answer about the world before is not this one's.)
    [this.asking, this.askedAt] = [0, -Infinity];
  }

  tick(s: WeatherSettings, cx: number, cy: number, now = Date.now()): Weather | null {
    if (s.mode === 'off') return null;
    // (Another world: its own climate and weather.)
    if (this.seed() !== this.seedAt) {
      this.reset();
      this.seedAt = this.seed();
    }
    const region = regionOf(cx, cy);
    const since = now - this.askedAt;
    // (The region counts as known only once its climate has come: there is none to give while the
    // world is being made, and an answer can fail or never come. Then it is asked again.)
    if ((!this.region || region[0] !== this.region[0] || region[1] !== this.region[1]) && (this.asking ? since > ASK_LOST_MS : since > ASK_AGAIN_MS || since < 0)) {
      const n = (this.asking = ++this.asks);
      this.askedAt = now;
      void this.ask(cx, cy)
        .catch(() => null)
        .then((c) => {
          if (this.asking !== n) return;
          this.asking = 0;
          if (!c) return;
          // (Another region's weather drifts on from the weather here: no jump to a new kind
          // unless the step draws one.)
          [this.region, this.climate, this.step] = [region, c, -1];
          this.askedAt = -Infinity;
        });
    }
    const wind = this.climate?.wind ?? [1, 0];
    if (s.mode === 'manual') return { kind: s.kind, strength: s.strength, wind };
    const c = this.climate;
    if (!c || !this.region) return this.current ? { ...this.current, wind } : null;
    const step = Math.floor(now / (PACE_MIN[s.pace] * 60_000)) + this.nonce;
    if (step !== this.step) {
      this.current = next(this.current?.kind ?? null, c, this.seed(), this.region, step);
      this.step = step;
    }
    return { kind: this.current!.kind, strength: Math.min(1, (this.current!.strength * s.strength) / 0.7), wind };
  }
}
