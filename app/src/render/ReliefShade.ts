// The relief's light over the map tiles: cast shadows and darkened hollows, multiplied over them.
// The loaded tiles' heights are drawn into one coarse grid of ground round the view, and the
// shadows marched over that, so they run on across tiles and across levels of detail. The grid is
// pinned to the world and reaches past the view: panning slides it, and it is worked out again
// only when the view nears its edge, the zoom has changed or tiles have come in.
import { Container, Geometry, GlProgram, Mesh, RenderTexture, Shader, Sprite, Texture, UniformGroup, type Renderer } from 'pixi.js';
import type { Camera } from './camera';
import type { HeightTile } from './TileLayer';
import heightFragment from './shaders/reliefheight.frag?raw';
import shadeFragment from './shaders/reliefshade.frag?raw';
import vertex from './shaders/terrain.vert?raw';

/** Screen (CSS) px per texel of the grid. */
const TEXEL_PX = 2.5;
/** The grid past the view on each side (px): the longest shadow (16 steps, ~36 texels) and room to pan. */
const SHADOW_PX = 36 * TEXEL_PX;
const PAN_PX = 100;
/** Zoom steps the grid is kept for (octaves). */
const ZOOM_STEP = 1 / 12;
/** While the view zooms or tiles come in, the light there is stays this long (ms) if it still covers the view
 * and is within `KEEP_ZOOM` octaves: worked out on every such frame it cost the zoom its frame rate. */
const KEEP_MS = 120;
const KEEP_ZOOM = 1 / 3;
/** The sun's height: how far its rays drop per foot of ground. */
const SUN_DROP = 0.62;

const heightProgram = GlProgram.from({ vertex, fragment: heightFragment, name: 'relief-height' });
const shadeProgram = GlProgram.from({ vertex, fragment: shadeFragment, name: 'relief-shade' });

/** Its shader programs (compiled ahead: `precompile`). */
export const reliefPrograms = () => [heightProgram, shadeProgram];

/** How much of the light shows at `ft` ft a screen px: gone as the battlemap starts to fade in (from 0.62), as the ground's
 * patches are (`toned` in terrain.frag). Both maps draw there, the dearest frames of all. */
export function reliefFade(ft: number): number {
  const t = Math.min(1, Math.max(0, (ft - 0.62) / (1.2 - 0.62)));
  return t * t * (3 - 2 * t);
}

interface Slot {
  mesh: Mesh<Geometry, Shader>;
  uniforms: UniformGroup;
  end: Float32Array;
}

export class ReliefShade {
  readonly container = new Container();
  private readonly sprite = new Sprite();
  private readonly heightScene = new Container();
  private readonly slots: Slot[] = [];
  private heights: RenderTexture | null = null;
  private shade: RenderTexture | null = null;
  private readonly shadeMesh: Mesh<Geometry, Shader>;
  private readonly size = new Float32Array(2);
  private readonly shadeUniforms: UniformGroup;
  /** The grid: its corner (ft), ft per texel, the zoom step and the tiles (`version`) it is of. */
  private at = { x: 0, y: 0, texel: 0, zoom: NaN, version: -1 };
  /** When it was drawn (ms). */
  private drawn = 0;
  /** Heights can be drawn to (float render targets), else no shade at all. */
  private readonly able: boolean;

  constructor(
    private readonly renderer: Renderer,
    private readonly geometry: Geometry,
  ) {
    const gl = (renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
    this.able = !!gl?.getExtension('EXT_color_buffer_float');
    this.sprite.blendMode = 'multiply';
    this.container.addChild(this.sprite);
    this.container.visible = false;
    this.shadeUniforms = new UniformGroup({
      uSize: { value: this.size, type: 'vec2<f32>' },
      uTexelFt: { value: 1, type: 'f32' },
      uSun: { value: 1, type: 'f32' },
      uShadow: { value: 0, type: 'f32' },
      uHollow: { value: 0, type: 'f32' },
    });
    this.shadeMesh = new Mesh({ geometry, shader: new Shader({ glProgram: shadeProgram, resources: { uHeight: Texture.EMPTY.source, shadeUniforms: this.shadeUniforms } }) });
  }

  /** `alpha` 0 where the tiles aren't seen; `tilesIn` the loaded tiles touching a rect (ft),
   * coarsest first; `version` changes with them. */
  update(cam: Camera, alpha: number, version: number, tilesIn: (r: [number, number, number, number]) => HeightTile[]) {
    this.container.visible = this.able && alpha > 0;
    if (!this.container.visible) return;
    const zoom = Math.round(cam.zoom / ZOOM_STEP) * ZOOM_STEP;
    const texel = TEXEL_PX / 2 ** zoom;
    const [vx0, vy0, vx1, vy1] = cam.viewRect();
    // (Room for shadows on every side: hollows look all round.)
    const pad = (SHADOW_PX / TEXEL_PX) * texel;
    // The grid's size keeps to the window's (steps of 64 texels), not the zoom's.
    const cells = (px: number) => Math.ceil(((px * 2 ** (ZOOM_STEP / 2)) / TEXEL_PX + (2 * (SHADOW_PX + PAN_PX)) / TEXEL_PX) / 64) * 64;
    const [w, h] = [cells(cam.width), cells(cam.height)];
    const a = this.at;
    const covers = this.shade?.width === w && this.shade.height === h && a.x <= vx0 - pad && a.y <= vy0 - pad && a.x + w * a.texel >= vx1 + pad && a.y + h * a.texel >= vy1 + pad;
    const now = performance.now();
    const keep = covers && a.version >= 0 && Math.abs(a.zoom - zoom) <= KEEP_ZOOM && now - this.drawn < KEEP_MS;
    if (!keep && (!covers || a.zoom !== zoom || a.version !== version)) {
      this.drawn = now;
      // (Its corner a whole number of texels from the world's: the same ground, the same light.)
      const x = Math.round((cam.cx - (w * texel) / 2) / texel) * texel;
      const y = Math.round((cam.cy - (h * texel) / 2) / texel) * texel;
      this.at = { x, y, texel, zoom, version };
      this.draw(w, h, tilesIn([x, y, x + w * texel, y + h * texel]));
    }
    const [sx, sy] = cam.worldToScreen(this.at.x, this.at.y);
    this.sprite.position.set(sx, sy);
    this.sprite.scale.set(this.at.texel * cam.ppf);
    this.sprite.alpha = alpha;
  }

  /** What was drawn is gone (a lost GPU context): work it out again. */
  reset() {
    this.at.version = -1;
  }

  private draw(w: number, h: number, tiles: HeightTile[]) {
    if (!this.heights || !this.shade || this.shade.width !== w || this.shade.height !== h) {
      const [oldHeights, old] = [this.heights, this.shade];
      const make = (format: 'rg16float' | 'rgba8unorm') => RenderTexture.create({ width: w, height: h, resolution: 1, format, scaleMode: 'linear', antialias: false });
      this.heights = make('rg16float');
      this.shade = make('rgba8unorm');
      this.sprite.texture = this.shade;
      this.shadeMesh.shader!.resources.uHeight = this.heights.source;
      // (Once nothing holds them: PixiJS warns of a bound texture destroyed.)
      oldHeights?.destroy(true);
      old?.destroy(true);
      this.size.set([w, h]);
      this.shadeMesh.scale.set(w, h);
    }
    const { x, y, texel, zoom } = this.at;
    // Heights over the tile's own in the middle, so half floats keep them to a foot or so.
    const [mx, my] = [x + (w * texel) / 2, y + (h * texel) / 2];
    const mid = tiles.filter((t) => t.x <= mx && t.y <= my && t.x + t.size >= mx && t.y + t.size >= my).pop();
    const ref = mid?.base ?? 0;
    tiles.forEach((t, i) => {
      const s = (this.slots[i] ??= this.slot());
      s.mesh.visible = true;
      s.mesh.shader!.resources.uTex = t.source;
      s.uniforms.uniforms.uRise = t.base - ref;
      s.end.set(t.end);
      s.mesh.position.set((t.x - x) / texel, (t.y - y) / texel);
      s.mesh.scale.set(t.size / texel);
    });
    for (let i = tiles.length; i < this.slots.length; i++) this.slots[i].mesh.visible = false;
    this.renderer.render({ container: this.heightScene, target: this.heights, clear: true, clearColor: [0, 0, 0, 0] });
    // (Not held on to: a tile's texture goes with it.)
    for (const s of this.slots) s.mesh.shader!.resources.uTex = Texture.EMPTY.source;

    const ftPerPx = 1 / 2 ** zoom;
    // As the hillshade's: ground is flatter the farther out, so its relief is stretched.
    const stretch = Math.min(25, Math.max(1, (ftPerPx / 2) ** 0.35));
    const u = this.shadeUniforms.uniforms;
    u.uTexelFt = texel;
    u.uSun = SUN_DROP / stretch;
    u.uShadow = 0.7;
    u.uHollow = 0.38;
    this.renderer.render({ container: this.shadeMesh, target: this.shade, clear: true });
  }

  private slot(): Slot {
    const end = new Float32Array(2);
    const uniforms = new UniformGroup({ uRise: { value: 0, type: 'f32' }, uMapEnd: { value: end, type: 'vec2<f32>' } });
    const mesh = new Mesh({ geometry: this.geometry, shader: new Shader({ glProgram: heightProgram, resources: { uTex: Texture.EMPTY.source, heightUniforms: uniforms } }) });
    this.heightScene.addChild(mesh);
    return { mesh, uniforms, end };
  }

  destroy() {
    // (The geometry is the tile layer's.)
    for (const s of this.slots) s.mesh.shader?.destroy();
    this.heightScene.destroy({ children: true });
    this.shadeMesh.shader?.destroy();
    this.shadeMesh.destroy();
    this.container.destroy({ children: true });
    this.heights?.destroy(true);
    this.shade?.destroy(true);
  }
}
