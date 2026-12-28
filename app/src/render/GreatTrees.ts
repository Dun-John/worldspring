// The great trees cities are known for (`lod::great_tree`), over the map and the battlemap and under tokens and labels:
// from a town's zoom its crown over the quarter, fading out toward street zoom to show the trunk, its roots and the
// houses among them, in its shade. Each is drawn once, in idle time after the world loads (no hitch when it comes in
// view): the crown baked into a texture (thousands of leaves), the rest kept as shapes, sharp at any zoom.
import { Container, Graphics, RenderTexture, Sprite, type Renderer } from 'pixi.js';
import type { Camera } from './camera';
import type { GreatTree } from '../gen/protocol';
import { FT } from './pen';
import { drawTreeCrown, drawTreeFoot, drawTreeShade } from './wonders';

/** Shown from this many ft per px in, whole a little nearer. */
const FAR = [26, 16];
/** The crown fades out between these (ft per px), as the battlemap comes in (`BattlemapLayer`'s FADE_START, FADE_END). */
const CROWN = [0.62, 0.42];
/** The crown's texture (px a side), and how far past its radius it reaches (boughs, ink). */
const TEX = 1024;
const ROOM = 1.16;

const ramp = ([a, b]: number[], v: number) => Math.min(1, Math.max(0, (a - v) / (a - b)));

interface Drawn {
  root: Container;
  foot: Container;
  crown: Sprite;
}

export class GreatTrees {
  readonly container = new Container();
  private trees: GreatTree[] = [];
  private drawn = new Map<number, Drawn>();
  /** The canopy toggle: its crown shown, or only its trunk and roots. */
  canopy = true;

  constructor(private readonly renderer: Renderer) {
    this.container.visible = false;
  }

  set(trees: GreatTree[]) {
    this.clear();
    this.trees = trees;
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200));
    trees.forEach((t, i) =>
      idle(() => {
        if (this.trees !== trees || this.drawn.has(i)) return;
        const d = this.draw(t);
        d.root.visible = false;
        this.drawn.set(i, d);
      }),
    );
  }

  /** Drawn for the camera; `show`: false where the map isn't (inside a building, underground). */
  update(cam: Camera, show: boolean) {
    const ftpx = 1 / cam.ppf;
    const near = ramp(FAR, ftpx);
    const [x0, y0, x1, y1] = cam.viewRect();
    let any = false;
    this.trees.forEach((t, i) => {
      const e = t.crown * ROOM + 20;
      const here = show && near > 0 && t.x + e > x0 && t.x - e < x1 && t.y + e > y0 && t.y - e < y1;
      let d = this.drawn.get(i);
      if (here && !d) this.drawn.set(i, (d = this.draw(t)));
      if (!d) return;
      d.root.visible = here;
      if (!here) return;
      any = true;
      const [sx, sy] = cam.worldToScreen(t.x, t.y);
      d.root.position.set(sx, sy);
      d.root.scale.set(cam.ppf / FT);
      d.root.alpha = near;
      d.crown.alpha = this.canopy ? 1 - ramp(CROWN, ftpx) : 0;
      d.crown.visible = d.crown.alpha > 0.01;
      // (Under a whole crown nothing of the rest shows.)
      d.foot.visible = d.crown.alpha < 0.99;
    });
    this.container.visible = any;
  }

  private draw(t: GreatTree): Drawn {
    const foot = new Container();
    const [g, shade] = [new Graphics(), new Graphics()];
    drawTreeFoot(g, 0, 0, t.reach * FT, t.seed, t.roots);
    drawTreeShade(shade, 0, 0, t.crown * FT, t.seed);
    foot.addChild(g, shade);
    const half = t.crown * ROOM * FT;
    const leaves = new Graphics();
    drawTreeCrown(leaves, 0, 0, t.crown * FT, t.seed);
    const k = TEX / (2 * half);
    leaves.scale.set(k);
    leaves.position.set(TEX / 2, TEX / 2);
    const holder = new Container({ children: [leaves] });
    const texture = RenderTexture.create({ width: TEX, height: TEX, antialias: true, autoGenerateMipmaps: true });
    this.renderer.render({ container: holder, target: texture, clear: true, clearColor: [0, 0, 0, 0] });
    texture.source.updateMipmaps();
    holder.destroy({ children: true });
    const crown = new Sprite({ texture, anchor: 0.5 });
    crown.scale.set(1 / k);
    const root = new Container({ children: [foot, crown] });
    this.container.addChild(root);
    return { root, foot, crown };
  }

  /** The tree whose trunk or root is at (x, y) (world ft), if any. */
  at(x: number, y: number): 'trunk' | 'root' | null {
    for (const t of this.trees) {
      const [px, py] = [x - t.x, y - t.y];
      const off = Math.hypot(px, py);
      if (off > t.reach + 10) continue;
      if (off < t.trunk + 1) return 'trunk';
      for (const r of t.roots) if (r.line.some(([a, b], i) => Math.hypot(px - a, py - b) < r.half[i] + 1)) return 'root';
    }
    return null;
  }

  private clear() {
    for (const d of this.drawn.values()) {
      const tex = d.crown.texture;
      d.root.destroy({ children: true });
      tex.destroy(true);
    }
    this.drawn.clear();
  }

  destroy() {
    this.clear();
    this.trees = [];
    this.container.destroy({ children: true });
  }
}
