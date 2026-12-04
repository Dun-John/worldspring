// Sea lanes between ports (the overlay's `sea_lanes`): a thin hand-inked dashed route over the
// sea, in the map's sepia road ink with a hairline pale halo, one mesh built once per world. Shown
// at every overland zoom (gone as the battlemap fades in, and inside interiors); bolder and longer-dashed
// at the whole map so the routes read from afar, busier lanes a little bolder (by trade, `f`).
import { Container, Geometry, GlProgram, Mesh, Shader, UniformGroup } from 'pixi.js';
import type { SeaLane } from '../gen/protocol';
import type { Camera } from './camera';
import fragment from './shaders/sealane.frag?raw';
import vertex from './shaders/sealane.vert?raw';

/** Dash ink: the roads' dark sepia (`BridgeMarks`' INK, 0x5c3824), a shade darker for the sea. */
const INK = [0.3, 0.19, 0.12];
/** The hairline halo round the dashes: pale parchment, so they hold on dark deep water. */
const HALO = [0.93, 0.89, 0.78];
/** The ink's strength. */
const STRENGTH = 0.88;
/** Line width and dash period (px on screen) follow the zoom: `NEAR` from tile level `FAR_NEAR`
 * (region zoom) in, `FAR` at `FAR_FROM` (the whole map) and out, eased between; screen-bounded. */
const FAR_FROM = 4.5;
const FAR_NEAR = 8;
const WIDTH_FAR = 2.25;
const WIDTH_NEAR = 1.35;
const PERIOD_FAR = 13;
const PERIOD_NEAR = 8;
/** The dash's share of the period. */
const DUTY = 0.55;
/** Port ends fade out over this many feet (the lane ends at the waterline, where the harbour's quays
 * and the town plan start; invisible from afar). Ferries' legs keep their ends (they hand over at L10). */
const END_FADE_FT = 900;
/** Dev (`?lanestyle=duty,near,far`: dash share, periods px near and far), for trying looks. */
const STYLE = ((): [number, number, number] => {
  const v = !import.meta.env.DEV || typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('lanestyle');
  const n = (v ?? '').split(',').map(Number);
  const ok = n.length === 3 && n[0] > 0.1 && n[0] < 0.95 && n[1] >= 3 && n[1] <= 40 && n[2] >= 3 && n[2] <= 60;
  return ok ? [n[0], n[1], n[2]] : [DUTY, PERIOD_NEAR, PERIOD_FAR];
})();
/** Width by trade: x`FLOW_MIN` for the quietest lane to x`FLOW_MAX` for the world's busiest (by sqrt). */
const FLOW_MIN = 0.85;
const FLOW_MAX = 1.25;
/** Mitres are cut at this factor (a sharp turn's outer corner). */
const MITRE_MAX = 2.5;

let shared: GlProgram | null = null;
/** The lanes' shader program (one for every layer; compiled ahead: `precompile`). */
export function seaLaneProgram(): GlProgram {
  return (shared ??= GlProgram.from({ vertex, fragment, name: 'sea-lane' }));
}

export class SeaLanes {
  readonly container = new Container();
  private readonly uniforms = new UniformGroup({
    uPpf: { value: 1, type: 'f32' },
    uAlpha: { value: 0, type: 'f32' },
    uPeriodPx: { value: STYLE[1], type: 'f32' },
    uDuty: { value: STYLE[0], type: 'f32' },
    uEndFt: { value: 0, type: 'f32' },
    uWidth: { value: 1, type: 'f32' },
    uInk: { value: new Float32Array(INK), type: 'vec3<f32>' },
    uHalo: { value: new Float32Array(HALO), type: 'vec3<f32>' },
  });
  private mesh: Mesh<Geometry, Shader> | null = null;
  /** Where the vertices are measured from (ft): f32 keeps its precision near it. */
  private ox = 0;
  private oy = 0;
  private readonly ferries: boolean;
  /** Segments drawn (lines of the overlay with two points or more). */
  segments = 0;
  /** Shown by the viewer's choice (Layers). */
  on = true;
  /** The strength last drawn at (0: hidden). */
  alpha = 0;

  /** `ferries`: draw only the ferries' water legs (class 3); otherwise only the other lanes. */
  constructor(lanes: SeaLane[], origin: [number, number], ferries = false) {
    this.ferries = ferries;
    [this.ox, this.oy] = origin;
    this.build(lanes);
    this.uniforms.uniforms.uEndFt = ferries ? 0 : END_FADE_FT;
  }

  private build(lanes: SeaLane[]) {
    const pos: number[] = [];
    const nrm: number[] = [];
    const info: number[] = [];
    const ends: number[] = [];
    const index: number[] = [];
    let maxFlow = 0;
    for (const lane of lanes) if ((lane.c === 3) === this.ferries) maxFlow = Math.max(maxFlow, lane.f || 0);
    for (const lane of lanes) {
      if ((lane.c === 3) !== this.ferries) continue;
      // Points, repeats dropped (a zero-length step has no direction).
      const pts: [number, number][] = [];
      for (let i = 0; i + 1 < lane.p.length; i += 2) {
        const x = lane.p[i] - this.ox;
        const y = lane.p[i + 1] - this.oy;
        const last = pts[pts.length - 1];
        if (!last || last[0] !== x || last[1] !== y) pts.push([x, y]);
      }
      if (pts.length < 2) continue;
      this.segments++;
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const w = this.ferries || !(maxFlow > 0) ? 1 : FLOW_MIN + (FLOW_MAX - FLOW_MIN) * Math.sqrt(Math.max(0, lane.f || 0) / maxFlow);
      let s = 0;
      const base = pos.length / 2;
      for (let i = 0; i < pts.length; i++) {
        const [x, y] = pts[i];
        if (i > 0) s += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
        // Normals of the steps in and out, and their mitre.
        const n0 = i > 0 ? normal(pts[i - 1], pts[i]) : null;
        const n1 = i + 1 < pts.length ? normal(pts[i], pts[i + 1]) : null;
        let [nx, ny] = n0 && n1 ? [n0[0] + n1[0], n0[1] + n1[1]] : (n0 ?? n1)!;
        const l = Math.hypot(nx, ny);
        if (l < 1e-9) [nx, ny] = n0!;
        else [nx, ny] = [nx / l, ny / l];
        const cos = n0 && n1 ? nx * n0[0] + ny * n0[1] : 1;
        const k = Math.min(MITRE_MAX, 1 / Math.max(1 / MITRE_MAX, cos));
        for (const side of [-1, 1]) {
          pos.push(x, y);
          nrm.push(nx * k * side, ny * k * side);
          info.push(side, s, w);
          // Distances (ft) to the port ends (far off where the end is a junction).
          ends.push(lane.e[0] >= 0 ? s : 1e9, lane.e[1] >= 0 ? len - s : 1e9);
        }
        if (i > 0) {
          const a = base + (i - 1) * 2;
          index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
    }
    if (!index.length) return;
    const geometry = new Geometry({
      attributes: {
        aP: { buffer: new Float32Array(pos), format: 'float32x2' },
        aN: { buffer: new Float32Array(nrm), format: 'float32x2' },
        aInfo: { buffer: new Float32Array(info), format: 'float32x3' },
        aEnd: { buffer: new Float32Array(ends), format: 'float32x2' },
      },
      indexBuffer: pos.length / 2 > 65535 ? new Uint32Array(index) : new Uint16Array(index),
    });
    const shader = new Shader({ glProgram: seaLaneProgram(), resources: { laneUniforms: this.uniforms } });
    this.mesh = new Mesh({ geometry, shader });
    this.container.addChild(this.mesh);
  }

  /** Placed for the camera, at `fade` (1 shown, 0 hidden), the view at tile `level`. */
  update(cam: Camera, fade: number, level: number) {
    this.alpha = this.on && this.mesh ? fade * STRENGTH : 0;
    this.container.visible = this.alpha > 0.002;
    if (!this.container.visible) return;
    const t = Math.min(1, Math.max(0, (FAR_NEAR - level) / (FAR_NEAR - FAR_FROM)));
    const ease = t * t * (3 - 2 * t);
    const [sx, sy] = cam.worldToScreen(this.ox, this.oy);
    this.container.position.set(sx, sy);
    this.container.scale.set(cam.ppf);
    const u = this.uniforms.uniforms;
    u.uPpf = cam.ppf;
    u.uAlpha = this.alpha;
    u.uWidth = WIDTH_NEAR + (WIDTH_FAR - WIDTH_NEAR) * ease;
    u.uPeriodPx = STYLE[1] + (STYLE[2] - STYLE[1]) * ease;
  }

  destroy() {
    this.mesh?.geometry.destroy();
    this.mesh?.shader?.destroy();
    this.container.destroy({ children: true });
    this.mesh = null;
  }
}

/** The left-hand unit normal of the step a → b. */
function normal(a: [number, number], b: [number, number]): [number, number] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  return [-dy / l, dx / l];
}

/** The ferries' water legs: full up to tile level `FERRY_HAND_OVER` (L10, where the tile layer
 * draws its own ferry line, `payload::FERRY_MIN_LEVEL`; tiles of level L are the target from view
 * level L), then crossfaded out over `FERRY_FADE` levels, which covers the tiles' arrival. */
export const FERRY_HAND_OVER = 10;
const FERRY_FADE = 0.3;
export function ferryFade(level: number): number {
  return 1 - Math.min(1, Math.max(0, (level - FERRY_HAND_OVER) / FERRY_FADE));
}
