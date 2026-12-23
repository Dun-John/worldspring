// The map ground's hashes and noise (`terrain.frag`), worked out once: the same values its `hash21` and `pnoise`
// would give, read from textures instead of made by every pixel (1-3 ms a frame at town zooms on the reference
// laptop).
import { BufferImageSource } from 'pixi.js';

const f = Math.fround;
/** `hash21` of terrain.frag, in 32-bit floats as there. */
function hash21(x: number, y: number): number {
  let px = f(f(x) * f(123.34));
  let py = f(f(y) * f(456.21));
  px = f(px - Math.floor(px));
  py = f(py - Math.floor(py));
  const d = f(f(px * f(px + f(45.32))) + f(py * f(py + f(45.32))));
  const v = f(f(px + d) * f(py + d));
  return f(v - Math.floor(v));
}

/** `pnoise`'s lattice for one period: a byte a cell, blended by the sampler. */
function lattice(period: number): BufferImageSource {
  const data = new Uint8Array(period * period);
  for (let y = 0, k = 0; y < period; y++) for (let x = 0; x < period; x++, k++) data[k] = Math.round(hash21(x, y) * 255);
  return new BufferImageSource({ resource: data, width: period, height: period, format: 'r8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'linear', addressMode: 'repeat' });
}

/** Cells of the marks' lattice before it repeats (`per` in terrain.frag). */
const MARK_CELLS = 128;
/** Per cell of the marks' lattice: when it drops out between octaves, how far in a patch it is, the mark's `hash22`. */
function marks(): BufferImageSource {
  const n = MARK_CELLS;
  const data = new Float32Array(n * n * 4);
  const patches = n / 8;
  const at = (x: number, y: number) => hash21(x % patches, y % patches);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0, k = 0; y < n; y++) {
    for (let x = 0; x < n; x++, k += 4) {
      const [px, py] = [(x + 0.5) / 8, (y + 0.5) / 8];
      const [ix, iy] = [Math.floor(px), Math.floor(py)];
      const [fx, fy] = [ease(px - ix), ease(py - iy)];
      const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
      const foot = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
      const a = hash21(x, y);
      const turn = f(a * 17);
      data[k] = hash21(f(x + f(13.1)), f(y + f(13.1)));
      data[k + 1] = top + (foot - top) * fy;
      data[k + 2] = a;
      data[k + 3] = hash21(f(x + turn), f(y + turn));
    }
  }
  return new BufferImageSource({ resource: data, width: n, height: n, format: 'rgba32float', alphaMode: 'no-premultiply-alpha', scaleMode: 'nearest', addressMode: 'repeat' });
}

/** The textures by their names in the shader. */
export const groundTables = () => ({ uBroad: lattice(64), uMid: lattice(256), uFine: lattice(1024), uMarks: marks() });
