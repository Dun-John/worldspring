// Gallery scenes for the great-tree city (`&items=wonders` alone; `&sq=`, default 10): the tree in a made-up piece of town,
// its houses drawn by the battlemap's roof mesh, with its crown (town zoom) and without. `&wonder=0` or `1` shows one alone.
import { Container, Geometry, GlProgram, Graphics, Mesh, Shader, Text, UniformGroup, type TextStyleOptions } from 'pixi.js';
import type { Roof } from '../gen/battlePrep';
import { roofMesh } from '../gen/roofMesh';
import { rng } from '../render/atlas';
import { FT } from '../render/pen';
import { PX } from '../render/scale';
import colorMeshFragment from '../render/shaders/colormesh.frag?raw';
import colorMeshVertex from '../render/shaders/colormesh.vert?raw';
import { drawTreeCrown, drawTreeFoot, drawTreeShade, type TreeRoot } from '../render/wonders';

type P = [number, number];
const LABEL: TextStyleOptions = { fontFamily: 'Georgia, serif', fontSize: 15, fill: 0x2a2219 };
const YARD = 0xa79c7c;
const STREET = 0xc8bfa8;

/** Do two boxes (flat x, y) overlap? (Separating axes.) */
function meets(a: number[], b: number[]): boolean {
  for (const q of [a, b]) {
    for (let i = 0; i < 4; i += 2) {
      const [nx, ny] = [-(q[i + 3] - q[i + 1]), q[i + 2] - q[i]];
      const span = (r: number[]) => {
        const d = [0, 2, 4, 6].map((k) => r[k] * nx + r[k + 1] * ny);
        return [Math.min(...d), Math.max(...d)];
      };
      const [[a0, a1], [b0, b1]] = [span(a), span(b)];
      if (a1 <= b0 + 1e-6 || b1 <= a0 + 1e-6) return false;
    }
  }
  return true;
}

class Town {
  streets: { pts: P[]; w: number }[] = [];
  boxes: number[][] = [];
  roofs: Roof[] = [];
  constructor(
    private rnd: () => number,
    private palette: [number, number][],
    private free: (x: number, y: number) => boolean,
  ) {}
  street(pts: P[], w: number) {
    this.streets.push({ pts, w });
  }
  /** Houses down both sides of every street, wherever they fit (ft). */
  build() {
    for (const { pts, w } of this.streets) for (const side of [-1, 1]) this.row(pts, w, side);
  }
  private onStreet(x: number, y: number): boolean {
    return this.streets.some(({ pts, w }) =>
      pts.slice(1).some((b, i) => {
        const a = pts[i];
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) < w / 2 - 0.5;
      }),
    );
  }
  add(box: number[], look: Partial<Roof> = {}) {
    const [m, s] = this.palette[Math.floor(this.rnd() * this.rnd() * this.palette.length)];
    this.boxes.push(box);
    this.roofs.push({ pts: box.map((p) => p * FT), floors: 2, battlements: false, tower: 0, top: 0, cone: false, tint: -1, material: m, shape: this.rnd() < 0.45 ? 0 : 1, smoke: false, shade: s, yurt: false, wear: 40 + Math.floor(this.rnd() * 90), idx: Math.floor(this.rnd() * 1e6), parts: [], ...look });
  }
  private row(pts: P[], w: number, side: number) {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const u: P = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const v: P = [-u[1] * side, u[0] * side];
      for (let d = 2; d < l - 14; ) {
        const [wide, deep] = [19 + this.rnd() * 15, 24 + this.rnd() * 12];
        const at = (s: number, o: number): P => [a[0] + u[0] * s + v[0] * (w / 2 + o), a[1] + u[1] * s + v[1] * (w / 2 + o)];
        let laid = false;
        for (const k of [1, 0.75, 0.55]) {
          const [ww, dd] = [Math.min(wide * (k < 1 ? 0.85 : 1), l - d - 1), Math.max(15, deep * k)];
          if (ww < 13) break;
          const c = [at(d, 1), at(d + ww, 1), at(d + ww, dd), at(d, dd)];
          const box = c.flat();
          const probes: P[] = [...c, at(d + ww / 2, 1), at(d + ww / 2, dd), at(d, dd / 2), at(d + ww, dd / 2), at(d + ww / 2, dd / 2)];
          if (probes.some(([x, y]) => !this.free(x, y) || this.onStreet(x, y)) || this.boxes.some((q) => meets(q, box))) continue;
          this.add(box);
          d += ww + (this.rnd() < 0.25 ? 5 : 0.4);
          laid = true;
          break;
        }
        if (!laid) d += 6;
      }
    }
  }
  ground(g: Graphics) {
    for (const [extra, color] of [[2.4, 0x8f8568], [0, STREET]]) {
      for (const { pts, w } of this.streets) {
        g.moveTo(pts[0][0] * FT, pts[0][1] * FT);
        for (const p of pts.slice(1)) g.lineTo(p[0] * FT, p[1] * FT);
        g.stroke({ width: (w + extra) * FT, color, cap: 'round', join: 'round' });
      }
    }
  }
}

/** The roofs as the battlemap draws them. */
function roofs(list: Roof[], sq: number): Mesh<Geometry, Shader> {
  const c = roofMesh(list);
  const geometry = new Geometry({
    attributes: { aPos: { buffer: c.pos, format: 'float32x2' }, aColor: { buffer: c.color, format: 'float32x4' }, aRoof: { buffer: c.roof, format: 'float32x4' } },
    indexBuffer: c.index,
  });
  const frame = new UniformGroup({ uPxPerSq: { value: sq, type: 'f32' } });
  return new Mesh({ geometry, shader: new Shader({ glProgram: GlProgram.from({ vertex: colorMeshVertex, fragment: colorMeshFragment, name: 'gallery-roofs' }), resources: { roofFrame: frame } }) });
}

const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n: number): P[] =>
  Array.from({ length: n + 1 }, (_, i): P => [cx + Math.cos(a0 + ((a1 - a0) * i) / n) * r, cy + Math.sin(a0 + ((a1 - a0) * i) / n) * r]);
const near = (x: number, y: number, line: P[], d: (t: number) => number) => line.some(([a, b], i) => Math.hypot(x - a, y - b) < d(i / (line.length - 1)));
const [W, H] = [760, 520];

/** A curve through `pts`, `n` steps a span (Catmull-Rom). */
function curve(pts: P[], n = 8): P[] {
  const at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  const out: P[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Roots as the generator grows them (`lod::great_tree`), ft from the tree's middle. */
function sampleRoots(r: number, seed: number): TreeRoot[] {
  const rnd = rng(seed);
  const out: TreeRoot[] = [];
  const n = 8;
  const ph = rnd() * Math.PI * 2;
  const grow = (x0: number, y0: number, a0: number, len: number, w0: number, wind: number) => {
    let [px, py, a] = [x0, y0, a0];
    const pts: P[] = [[px, py]];
    const turn = rnd() < 0.5 ? -1 : 1;
    for (let i = 0; i < 5; i++) {
      px += Math.cos(a) * (len / 5);
      py += Math.sin(a) * (len / 5);
      pts.push([px, py]);
      a += turn * wind * (i % 2 ? -1 : 1) * (0.6 + 0.8 * rnd());
    }
    const line = curve(pts);
    out.push({ line, half: line.map((_, i) => i / (line.length - 1)).map((t) => w0 * (1 - t) * (1 - t * 0.35) + 0.5) });
    return line;
  };
  for (let i = 0; i < n; i++) {
    const a = ph + ((i + (rnd() - 0.5) * 0.4) / n) * Math.PI * 2;
    const len = r * (0.62 + 0.24 * rnd());
    const w0 = r * (0.05 + 0.022 * rnd());
    const main = grow(Math.cos(a) * r * 0.1, Math.sin(a) * r * 0.1, a, len, w0, 0.42);
    // A fork or two off it.
    for (const at of [0.42, 0.66]) {
      if (rnd() < 0.25) continue;
      const k = Math.floor(main.length * at);
      const [p, q] = [main[k - 1], main[k + 1]];
      const da = Math.atan2(q[1] - p[1], q[0] - p[0]) + (rnd() < 0.5 ? -1 : 1) * (0.5 + 0.35 * rnd());
      grow(main[k][0], main[k][1], da, len * (0.3 + 0.12 * rnd()), w0 * (1 - at) * 0.72, 0.35);
    }
  }
  return out;
}

/** Each scene fills its layers in order: the ground, the roofs, what stands over them. */
const SCENES: { name: string; draw: (c: Container, sq: number) => void }[] = [
  ...[true, false].map((crown) => ({
    name: crown ? 'Great tree, town zoom: the crown over the quarter' : 'Great tree, street zoom: the crown gone, its shade left; trunk about 90 ft across, houses among the roots',
    draw: (c: Container, sq: number) => {
      const [cx, cy, R] = [380, 262, 235];
      const own = sampleRoots(R, 11);
      const roots = own.map(({ line, half }) => ({ line: line.map(([a, b]): P => [a + cx, b + cy]), w: (t: number) => half[Math.round(t * (half.length - 1))] }));
      const t = new Town(rng(5), [[3, 0], [3, 1], [3, 2], [0, 1], [4, 0]], (x, y) => Math.hypot(x - cx, y - cy) > 62 && !roots.some((r) => near(x, y, r.line, (k) => r.w(k) + 1.5)));
      t.street(arc(cx, cy, 88, 0, Math.PI * 2, 26), 14);
      t.street(arc(cx, cy, 168, 0, Math.PI * 2, 34), 16);
      t.street(arc(cx, cy, 250, 0, Math.PI * 2, 40), 14);
      for (const a of [0.15, 1.75, 3.3, 4.9]) t.street([[cx + Math.cos(a) * 88, cy + Math.sin(a) * 88], [cx + Math.cos(a + 0.06) * 250, cy + Math.sin(a + 0.06) * 250], [cx + Math.cos(a) * 520, cy + Math.sin(a) * 520]], 18);
      for (const a of [0.7, 2.5, 4.1, 5.7]) t.street([[cx + Math.cos(a) * 250, cy + Math.sin(a) * 250], [cx + Math.cos(a) * 520, cy + Math.sin(a) * 520]], 14);
      t.build();
      const [g, over] = [new Graphics(), new Graphics()];
      t.ground(g);
      drawTreeFoot(g, cx * FT, cy * FT, R * FT, 11, own);
      drawTreeShade(over, cx * FT, cy * FT, 225 * FT, 11);
      if (crown) drawTreeCrown(over, cx * FT, cy * FT, 225 * FT, 11);
      c.addChild(g, roofs(t.roofs, sq), over);
    },
  })),
];

/** Draws the scenes from `y0` down, two a row where they fit; returns the y below them. */
export function wonders(root: Container, y0: number, width: number, nolabels: boolean, sq: number, pick: number | null): number {
  const k = sq / PX;
  const [w, h] = [W * FT * k, H * FT * k];
  const cols = Math.max(1, Math.floor((width - 16) / (w + 16)));
  const list = pick === null ? SCENES : [SCENES[pick]];
  list.forEach((s, i) => {
    const c = new Container();
    c.position.set(16 + (i % cols) * (w + 16), y0 + Math.floor(i / cols) * (h + 40));
    const inner = new Container();
    inner.scale.set(k);
    inner.addChild(new Graphics().rect(0, 0, W * FT, H * FT).fill(YARD));
    s.draw(inner, sq);
    const mask = new Graphics().rect(0, 0, w, h).fill(0xffffff);
    c.addChild(inner, mask);
    inner.mask = mask;
    if (!nolabels) {
      const t = new Text({ text: s.name, style: LABEL });
      t.position.set(2, h + 6);
      c.addChild(t);
    }
    root.addChild(c);
  });
  return y0 + Math.ceil(list.length / cols) * (h + 40);
}
