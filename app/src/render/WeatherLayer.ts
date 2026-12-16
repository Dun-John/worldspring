// The weather over the map (`weather/model.ts`): drawn in screen space over the land and its
// labels, under the play marks and tools. A tint for the sky's light, two drifting sheets of mist
// (fog, sand, ash, haze), falling, blown or rising particles (rain, snow, dust, ash, embers,
// fireflies, leaves) moved by the wind, and a thunderstorm's lightning. A change of weather fades
// the old out and the new in. Particles only where the map is near (a region, a town, a
// battlemap); far out, only the tint and the mist. On the battlemap its atmosphere shader draws the
// weather on the ground (`ground`, `BattlemapLayer.weatherAtmo`) and takes over the particles it
// draws. Off (nothing drawn, nothing done per frame) with no weather, inside buildings and underground.

import { Container, Geometry, GlProgram, Mesh, Particle, ParticleContainer, Shader, Sprite, Texture, UniformGroup } from 'pixi.js';
import skyFragment from './shaders/weather.frag?raw';
import skyVertex from './shaders/weather.vert?raw';
import type { Weather, WeatherKind } from './weather/model';

type Part = 'rain' | 'snow' | 'dust' | 'ash' | 'ember' | 'firefly' | 'leaf';

interface Look {
  /** The light: a colour over everything and how much (at full strength). */
  tint: number;
  tintA: number;
  /** The mist: its colour and how thick. */
  fog: number;
  fogA: number;
  part: Part | null;
  /** Particles at full strength on a 1920x1080 screen, and their speed (px/s). */
  count: number;
  speed: number;
  /** Blown along (sideways) rather than falling. */
  blown?: boolean;
  /** Rising (embers) rather than falling. */
  rise?: boolean;
  lightning?: boolean;
  /** What the battlemap's atmosphere shader draws for it (`atmosphere.frag`: 1 mist, 2 fog,
   * 3 fireflies, 4 snowfall, 5 blowing sand, 6 embers, 7 heat haze, 8 falling leaves, 9 drizzle; 0
   * none), and how much of the screen's particles it takes over where the battlemap shows (1: all). */
  ground: number;
  carried: number;
}

const LOOK: Record<WeatherKind, Look> = {
  clear: { tint: 0xffffff, tintA: 0, fog: 0xffffff, fogA: 0, part: null, count: 0, speed: 0, ground: 0, carried: 0 },
  overcast: { tint: 0x46505a, tintA: 0.2, fog: 0xc8cdd2, fogA: 0.12, part: null, count: 0, speed: 0, ground: 0, carried: 0 },
  mist: { tint: 0xc8d0d4, tintA: 0.08, fog: 0xe4e8ea, fogA: 0.5, part: null, count: 0, speed: 0, ground: 1, carried: 1 },
  drizzle: { tint: 0x46505a, tintA: 0.16, fog: 0xc8cdd2, fogA: 0.12, part: 'rain', count: 220, speed: 650, ground: 9, carried: 1 },
  rain: { tint: 0x3c4650, tintA: 0.24, fog: 0xbcc4ca, fogA: 0.14, part: 'rain', count: 480, speed: 1000, ground: 9, carried: 0.5 },
  storm: { tint: 0x262c34, tintA: 0.38, fog: 0xa8b0b8, fogA: 0.18, part: 'rain', count: 620, speed: 1350, lightning: true, ground: 9, carried: 0.4 },
  snow: { tint: 0xe8eef4, tintA: 0.08, fog: 0xf0f4f8, fogA: 0.12, part: 'snow', count: 320, speed: 70, ground: 4, carried: 1 },
  blizzard: { tint: 0xdde6ee, tintA: 0.26, fog: 0xf4f7fa, fogA: 0.5, part: 'snow', count: 420, speed: 420, blown: true, ground: 4, carried: 0.5 },
  sandstorm: { tint: 0xc09858, tintA: 0.3, fog: 0xd2aa6a, fogA: 0.55, part: 'dust', count: 420, speed: 560, blown: true, ground: 5, carried: 0.5 },
  duststorm: { tint: 0xa08c70, tintA: 0.22, fog: 0xb8a284, fogA: 0.38, part: 'dust', count: 300, speed: 400, blown: true, ground: 5, carried: 0.6 },
  ashfall: { tint: 0x4a4446, tintA: 0.26, fog: 0x6a6266, fogA: 0.22, part: 'ash', count: 280, speed: 55, ground: 0, carried: 0 },
  haze: { tint: 0xffe2a8, tintA: 0.07, fog: 0xfff2d8, fogA: 0.16, part: null, count: 0, speed: 0, ground: 7, carried: 1 },
  blightmist: { tint: 0x55663f, tintA: 0.2, fog: 0x8c9a6e, fogA: 0.48, part: null, count: 0, speed: 0, ground: 2, carried: 1 },
  embers: { tint: 0x5a2a18, tintA: 0.1, fog: 0x6a5048, fogA: 0.12, part: 'ember', count: 150, speed: 45, rise: true, ground: 6, carried: 1 },
  fireflies: { tint: 0x1c2a30, tintA: 0.14, fog: 0xc8d4c0, fogA: 0.1, part: 'firefly', count: 70, speed: 14, ground: 3, carried: 1 },
  leaves: { tint: 0xffffff, tintA: 0, fog: 0xffffff, fogA: 0, part: 'leaf', count: 90, speed: 55, ground: 8, carried: 1 },
};

/** Below this many px per foot (a mile under about 10 px), no particles: the map is too far. */
const NEAR_PPF = 0.002;
/** How fast the shown weather moves to the asked-for strength (per second). */
const FADE_PER_S = 0.6;

/** A canvas drawn once, as a texture. */
function drawn(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement('canvas');
  [c.width, c.height] = [w, h];
  draw(c.getContext('2d')!);
  return Texture.from(c);
}

/** Soft tileable mist: blurred blobs drawn wrapping round the edges. */
function fogTexture(): Texture {
  const n = 256;
  return drawn(n, n, (g) => {
    let s = 0x2f6b9d1;
    const r = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) ^ 0x51ed27), (s >>> 0) / 4294967296);
    for (let k = 0; k < 70; k++) {
      const [x, y, rad, a] = [r() * n, r() * n, 18 + r() * 56, 0.05 + r() * 0.12];
      for (const dx of [-n, 0, n])
        for (const dy of [-n, 0, n]) {
          const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
          gr.addColorStop(0, `rgba(255,255,255,${a})`);
          gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr;
          g.fillRect(x + dx - rad, y + dy - rad, 2 * rad, 2 * rad);
        }
    }
  });
}

function soft(n: number, color: string): Texture {
  return drawn(n, n, (g) => {
    const gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    gr.addColorStop(0, color);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, n, n);
  });
}

const PART_TEX: Record<Part, () => Texture> = {
  // A streak, brightest at its foot.
  rain: () =>
    drawn(3, 28, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 28);
      gr.addColorStop(0, 'rgba(220,230,240,0)');
      gr.addColorStop(1, 'rgba(220,230,240,0.75)');
      g.fillStyle = gr;
      g.fillRect(0.5, 0, 2, 28);
    }),
  snow: () => soft(10, 'rgba(255,255,255,0.95)'),
  dust: () => soft(8, 'rgba(230,200,150,0.7)'),
  ash: () =>
    drawn(6, 4, (g) => {
      g.fillStyle = 'rgba(70,64,66,0.85)';
      g.beginPath();
      g.ellipse(3, 2, 2.6, 1.4, 0.4, 0, Math.PI * 2);
      g.fill();
    }),
  ember: () => soft(7, 'rgba(255,150,50,0.95)'),
  firefly: () => soft(9, 'rgba(250,245,140,0.95)'),
  leaf: () =>
    drawn(9, 6, (g) => {
      g.fillStyle = 'rgba(178,104,40,0.9)';
      g.beginPath();
      g.ellipse(4.5, 3, 4, 2.2, 0, 0, Math.PI * 2);
      g.fill();
    }),
};

interface Drop {
  p: Particle;
  vx: number;
  vy: number;
  /** A sway's phase and rate (rad/s). */
  ph: number;
  w: number;
}

export class WeatherLayer {
  readonly container = new Container({ label: 'weather', eventMode: 'none' });
  /** The tint and the two sheets of mist, drawn in one pass (`weather.frag`). */
  private readonly sky: Mesh<Geometry, Shader>;
  private readonly skyU = new UniformGroup({
    uSize: { value: new Float32Array(2), type: 'vec2<f32>' },
    uTint: { value: new Float32Array(4), type: 'vec4<f32>' },
    uMist: { value: new Float32Array(4), type: 'vec4<f32>' },
    uSheet0: { value: new Float32Array(4), type: 'vec4<f32>' },
    uSheet1: { value: new Float32Array(4), type: 'vec4<f32>' },
    uMistA: { value: new Float32Array(2), type: 'vec2<f32>' },
  });
  private readonly fogTex: Texture;
  private readonly flash = new Sprite(Texture.WHITE);
  private readonly parts = new ParticleContainer({ dynamicProperties: { position: true, rotation: true, color: true, vertex: false, uvs: false } });
  private readonly partTex = new Map<Part, Texture>();
  private drops: Drop[] = [];
  /** What is shown: its kind, how strongly (fading), and the particles' kind. */
  private kind: WeatherKind = 'clear';
  private amount = 0;
  private partKind: Part | null = null;
  private time = 0;
  private nextBolt = 8;
  private bolt = 0;
  private readonly still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    this.fogTex = fogTexture();
    this.fogTex.source.addressMode = 'repeat';
    const geometry = new Geometry({
      attributes: { aP: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' } },
      indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]),
    });
    this.sky = new Mesh({ geometry, shader: new Shader({ glProgram: skyProgram(), resources: { skyUniforms: this.skyU, uFog: this.fogTex.source } }) });
    this.container.addChild(this.sky, this.parts, this.flash);
    this.flash.alpha = 0;
    this.flash.renderable = false;
    this.container.visible = false;
  }

  /** What the battlemap's atmosphere draws now (`atmosphere.frag`'s kind; 0 none) and how strongly:
   * the weather shown, as it fades. */
  get ground(): { kind: number; strength: number } {
    return this.container.visible ? { kind: LOOK[this.kind].ground, strength: this.amount } : { kind: 0, strength: 0 };
  }

  /**
   * One frame: `dt` ms; `target` the weather asked for (null: none here); `cam` the view's centre
   * (world ft) and px per ft; `w`, `h` the screen (px); `battle` how far the battlemap shows (0-1),
   * where its atmosphere shader takes over the particles (`ground`).
   */
  update(dt: number, target: Weather | null, cam: { cx: number; cy: number; ppf: number }, w: number, h: number, battle = 0) {
    const s = dt / 1000;
    // Fade out the weather shown when another is asked for, then in the new.
    const want = target && target.kind !== 'clear' ? target : null;
    if (want && want.kind === this.kind) this.amount += Math.sign(want.strength - this.amount) * Math.min(Math.abs(want.strength - this.amount), FADE_PER_S * s);
    else this.amount = Math.max(0, this.amount - FADE_PER_S * 1.5 * s);
    if (want && want.kind !== this.kind && this.amount <= 0.01) this.kind = want.kind;
    if (this.amount <= 0.005 && !want) {
      if (this.container.visible) {
        this.container.visible = false;
        this.setParts(null, 0, w, h);
      }
      return;
    }
    this.container.visible = true;
    this.time += s;
    const look = LOOK[this.kind];
    const a = this.amount;
    const wind = target?.wind ?? [1, 0];
    [this.flash.width, this.flash.height] = [w, h];
    const u = this.skyU.uniforms;
    (u.uSize as Float32Array).set([w, h]);
    rgba(u.uTint as Float32Array, look.tint, look.tintA * a);
    rgba(u.uMist as Float32Array, look.fog, 0);
    // Mist: two sheets drifting with the wind at two speeds, held to the ground as the map pans.
    const size = this.fogTex.width;
    for (const i of [0, 1]) {
      const drift = (this.still ? 4 : i ? 22 : 12) * (look.blown ? 5 : 1);
      const x = -cam.cx * cam.ppf * (i ? 0.6 : 1) + wind[0] * drift * this.time;
      const y = -cam.cy * cam.ppf * (i ? 0.6 : 1) + wind[1] * drift * this.time + (i ? 37 : 0);
      const tile = size * (i ? 2.4 : 1.6);
      // (The tile's position kept small: f32 in the shader, and the map pans far.)
      (u[i ? 'uSheet1' : 'uSheet0'] as Float32Array).set([x - Math.floor(x / tile) * tile, y - Math.floor(y / tile) * tile, tile, tile]);
      (u.uMistA as Float32Array)[i] = look.fogA * a * (i ? 0.7 : 1);
    }
    this.skyU.update();
    // Particles, near enough (fewer where the battlemap's atmosphere draws them on the ground).
    const near = cam.ppf >= NEAR_PPF;
    const n = near && look.part ? Math.round(look.count * a * Math.min(1.6, (w * h) / (1920 * 1080)) * (this.still ? 0.4 : 1) * (1 - battle * look.carried)) : 0;
    this.setParts(near ? look.part : null, n, w, h);
    this.moveParts(s, look, wind, w, h);
    // Lightning: a flash and a flicker now and then.
    if (look.lightning && !this.still && a > 0.4) {
      this.nextBolt -= s;
      if (this.nextBolt <= 0) {
        this.bolt = 0.35;
        this.nextBolt = 5 + Math.random() * 14;
      }
    }
    this.bolt = Math.max(0, this.bolt - s);
    this.flash.alpha = this.bolt > 0 ? (this.bolt > 0.25 || (this.bolt > 0.08 && this.bolt < 0.14) ? 0.55 : 0.15) * a : 0;
    // (Not drawn between bolts: a whole screen's quad at alpha 0.)
    this.flash.renderable = this.flash.alpha > 0;
  }

  /** The particles of `part`, `n` of them, laid over the screen. */
  private setParts(part: Part | null, n: number, w: number, h: number) {
    if (part !== this.partKind) {
      this.parts.removeParticles();
      this.drops = [];
      this.partKind = part;
      if (part && !this.partTex.has(part)) this.partTex.set(part, PART_TEX[part]());
      if (part) this.parts.texture = this.partTex.get(part)!;
    }
    if (!part) return;
    const tex = this.partTex.get(part)!;
    while (this.drops.length < n) {
      const p = new Particle({ texture: tex, x: Math.random() * w, y: Math.random() * h, anchorX: 0.5, anchorY: 0.5 });
      const size = part === 'rain' ? 0.7 + Math.random() * 0.6 : 0.5 + Math.random() * 0.9;
      [p.scaleX, p.scaleY] = [size, size];
      p.alpha = 0.5 + Math.random() * 0.5;
      this.parts.addParticle(p);
      this.drops.push({ p, vx: 0, vy: 0, ph: Math.random() * Math.PI * 2, w: 0.6 + Math.random() * 1.6 });
    }
    while (this.drops.length > n) this.parts.removeParticle(this.drops.pop()!.p);
  }

  private moveParts(s: number, look: Look, wind: [number, number], w: number, h: number) {
    if (!this.drops.length) return;
    const gust = 1 + 0.25 * Math.sin(this.time * 0.7) + 0.1 * Math.sin(this.time * 2.3);
    const v = look.speed * (this.still ? 0.5 : 1);
    for (const d of this.drops) {
      const p = d.p;
      const k = p.scaleX;
      if (look.blown) {
        d.vx = wind[0] * v * gust * k;
        d.vy = (wind[1] * 0.4 + 0.15) * v * k + Math.sin(this.time * d.w + d.ph) * 30;
      } else if (look.rise) {
        // Embers: rising, wavering, carried by the wind.
        d.vx = wind[0] * v * 0.6 + Math.sin(this.time * d.w + d.ph) * 18;
        d.vy = -v * k;
      } else if (look.part === 'firefly') {
        // Fireflies: wandering, each glowing and going dark in its own time.
        d.vx = Math.sin(this.time * d.w * 0.5 + d.ph) * v;
        d.vy = Math.cos(this.time * d.w * 0.4 + d.ph * 1.7) * v;
        p.alpha = 0.25 + 0.75 * Math.max(0, Math.sin(this.time * d.w * 1.5 + d.ph * 3));
      } else if (look.part === 'rain') {
        d.vx = wind[0] * v * 0.28 * gust;
        d.vy = v * k;
      } else {
        // Snow, ash and leaves: falling slowly, swaying, carried a little by the wind.
        d.vx = wind[0] * v * 0.8 * gust + Math.sin(this.time * d.w + d.ph) * 24;
        d.vy = v * k;
      }
      p.x += d.vx * s;
      p.y += d.vy * s;
      if (look.part === 'rain') p.rotation = Math.atan2(d.vy, d.vx) - Math.PI / 2;
      else if (look.part === 'leaf') p.rotation = this.time * d.w + d.ph;
      // Round the screen's edges again.
      if (p.x < -20) p.x += w + 40;
      else if (p.x > w + 20) p.x -= w + 40;
      if (p.y > h + 30) [p.y, p.x] = [-30, Math.random() * w];
      else if (p.y < -30) [p.y, p.x] = [h + 30, Math.random() * w];
    }
    this.parts.update();
  }

  destroy() {
    this.container.destroy({ children: true });
    this.fogTex.destroy(true);
    for (const t of this.partTex.values()) t.destroy(true);
  }
}

let sharedSky: GlProgram | undefined;
function skyProgram(): GlProgram {
  return (sharedSky ??= GlProgram.from({ vertex: skyVertex, fragment: skyFragment, name: 'weather-sky' }));
}

/** `color` (0xrrggbb) and `alpha` into `out`. */
function rgba(out: Float32Array, color: number, alpha: number) {
  out[0] = ((color >> 16) & 0xff) / 255;
  out[1] = ((color >> 8) & 0xff) / 255;
  out[2] = (color & 0xff) / 255;
  out[3] = alpha;
}
