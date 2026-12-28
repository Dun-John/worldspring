// Roof geometry shared by the battlemap's roofs (`battlePrep.ts`) and the roof QA script
// (`scripts/roofgeom.mjs`): footprints as convex parts, a roof's frame, where its domes go.
import earcut from 'earcut';

/** The way a polygon's longest edge runs (unit). */
export function longestDir(pts: number[]): [number, number] {
  const m = pts.length / 2;
  let [ux, uy, best] = [1, 0, 0];
  for (let i = 0; i < m; i++) {
    const dx = pts[((i + 1) % m) * 2] - pts[i * 2];
    const dy = pts[((i + 1) % m) * 2 + 1] - pts[i * 2 + 1];
    const l = Math.hypot(dx, dy);
    if (l > best) [ux, uy, best] = [dx / l, dy / l, l];
  }
  return [ux, uy];
}

export function signedArea(pts: number[]): number {
  let a = 0;
  const m = pts.length / 2;
  for (let i = 0; i < m; i++) a += pts[i * 2] * pts[((i + 1) % m) * 2 + 1] - pts[((i + 1) % m) * 2] * pts[i * 2 + 1];
  return a / 2;
}

/** Whether a polygon turns one way only (corners straight within about a degree allowed). */
export function isConvex(pts: number[]): boolean {
  const m = pts.length / 2;
  let sign = 0;
  for (let i = 0; i < m; i++) {
    const [ax, ay] = [pts[i * 2], pts[i * 2 + 1]];
    const [bx, by] = [pts[((i + 1) % m) * 2], pts[((i + 1) % m) * 2 + 1]];
    const [qx, qy] = [pts[((i + 2) % m) * 2], pts[((i + 2) % m) * 2 + 1]];
    const c = (bx - ax) * (qy - by) - (by - ay) * (qx - bx);
    if (Math.abs(c) <= STRAIGHT * Math.hypot(bx - ax, by - ay) * Math.hypot(qx - bx, qy - by)) continue;
    if (sign && Math.sign(c) !== sign) return false;
    sign = Math.sign(c);
  }
  return true;
}

/** A simple polygon as convex parts (Hertel–Mehlhorn: its triangles, merged across shared
 * edges while the union stays convex). */
export function convexParts(pts: number[]): number[][] {
  if (isConvex(pts)) return [pts];
  const tri = earcut(pts);
  const ccw = signedArea(pts) > 0;
  const at = (ids: number[]) => ids.flatMap((k) => [pts[k * 2], pts[k * 2 + 1]]);
  // Every part turned the polygon's way, so a shared edge runs opposite ways in the two.
  let parts: number[][] = [];
  for (let t = 0; t < tri.length; t += 3) {
    const ids = [tri[t], tri[t + 1], tri[t + 2]];
    if (signedArea(at(ids)) > 0 !== ccw) ids.reverse();
    parts.push(ids);
  }
  const merge = (a: number[], b: number[]): number[] | null => {
    for (let i = 0; i < a.length; i++) {
      const [p, q] = [a[i], a[(i + 1) % a.length]];
      const j = b.indexOf(q);
      if (j < 0 || b[(j + 1) % b.length] !== p) continue;
      const out: number[] = [];
      for (let k = 0; k < a.length; k++) out.push(a[(i + 1 + k) % a.length]);
      for (let k = 2; k < b.length; k++) out.push(b[(j + k) % b.length]);
      return isConvex(at(out)) ? out : null;
    }
    return null;
  };
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < parts.length && !merged; i++) {
      for (let j = i + 1; j < parts.length && !merged; j++) {
        const u = merge(parts[i], parts[j]);
        if (u) {
          parts[i] = u;
          parts.splice(j, 1);
          merged = true;
        }
      }
    }
  }
  return parts.map(at);
}

/** A convex footprint's frame: its ridge's way (unit; `dir`, else along its longest edge), centroid,
 * extent along the ridge about the centroid, the ridge's line through the middle of its width (a point
 * on it level with the centroid) and its half width. */
export function frame(pts: number[], dir?: [number, number]) {
  const m = pts.length / 2;
  let [cx, cy] = [0, 0];
  for (let i = 0; i < m; i++) [cx, cy] = [cx + pts[i * 2] / m, cy + pts[i * 2 + 1] / m];
  const [ux, uy] = dir ?? longestDir(pts);
  let [lo, hi, plo, phi] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < m; i++) {
    const a = (pts[i * 2] - cx) * ux + (pts[i * 2 + 1] - cy) * uy;
    const b = -(pts[i * 2] - cx) * uy + (pts[i * 2 + 1] - cy) * ux;
    [lo, hi, plo, phi] = [Math.min(lo, a), Math.max(hi, a), Math.min(plo, b), Math.max(phi, b)];
  }
  const mid = (plo + phi) / 2;
  return { cx, cy, ux, uy, lo, hi, halfW: (phi - plo) / 2, rx: cx - uy * mid, ry: cy + ux * mid };
}

/** A corner that turns less than this (the sine of its turn) counts as straight. */
const STRAIGHT = 0.02;

/** A footprint without its straight corners (left where a wall was split, or by rounding), which
 * would each send a hip up to the ridge, or split a roof that is all of a piece. */
export function straighten(pts: number[]): number[] {
  let out = pts;
  for (let again = true; again && out.length > 6; ) {
    again = false;
    const m = out.length / 2;
    for (let i = 0; i < m; i++) {
      const [ax, ay] = [out[((i + m - 1) % m) * 2], out[((i + m - 1) % m) * 2 + 1]];
      const [bx, by] = [out[i * 2], out[i * 2 + 1]];
      const [qx, qy] = [out[((i + 1) % m) * 2], out[((i + 1) % m) * 2 + 1]];
      const [l0, l1] = [Math.hypot(bx - ax, by - ay), Math.hypot(qx - bx, qy - by)];
      const c = (bx - ax) * (qy - by) - (by - ay) * (qx - bx);
      if (l0 < 1e-6 || l1 < 1e-6 || (Math.abs(c) <= STRAIGHT * l0 * l1 && (bx - ax) * (qx - bx) + (by - ay) * (qy - by) > 0)) {
        out = out.slice(0, i * 2).concat(out.slice(i * 2 + 2));
        again = true;
        break;
      }
    }
  }
  return out;
}

/** A footprint's roof parts (convex), each roofed apart: one if it is convex but for straight corners. */
export function roofParts(pts: number[]): { pts: number[] }[] {
  return convexParts(straighten(pts)).map((p) => ({ pts: p }));
}

/** A hip roof's ridge ends on a convex part (`frame`'s ridge shortened by its half width at each end;
 * `open`: its far end along the ridge run on by that much past the eave instead, into the roof it
 * meets, valleys from that end's corners), and which end each corner's hip runs to. */
export function ridgeEnds(pts: number[], dir?: [number, number], open = 0) {
  const f = frame(pts, dir);
  const r0 = f.lo + f.halfW;
  const r1 = Math.max(r0, f.hi - f.halfW);
  const r2 = open > 0 ? f.hi + open : r1;
  const ends = [f.rx + f.ux * r0, f.ry + f.uy * r0, f.rx + f.ux * r2, f.ry + f.uy * r2];
  // (Each corner's hip runs to the nearer end of the ridge.)
  const end = (i: number) => ((pts[i * 2] - f.cx) * f.ux + (pts[i * 2 + 1] - f.cy) * f.uy < (r0 + r1) / 2 ? 0 : 2);
  if (open > 0 || (clearance(pts, ends[0], ends[1]) >= 0.5 * f.halfW && clearance(pts, ends[2], ends[3]) >= 0.5 * f.halfW)) return { ends, end, halfW: f.halfW };
  // A footprint far from its frame's rectangle (a triangle, a skewed end), whose ridge would end near
  // or past its eaves: the ridge through its widest middle as far as the roof stays near as high (a
  // point on a triangle: hips to its middle).
  const [wx, wy, wc] = widest(pts);
  const reach = (s: number) => {
    let [a, b] = [0, f.hi - f.lo];
    for (let k = 0; k < 24; k++) {
      const t = (a + b) / 2;
      if (clearance(pts, wx + s * f.ux * t, wy + s * f.uy * t) >= 0.9 * wc) a = t;
      else b = t;
    }
    return a;
  };
  const [t0, t1] = [reach(-1), reach(1)];
  const mid = (t1 - t0) / 2;
  return {
    ends: [wx - f.ux * t0, wy - f.uy * t0, wx + f.ux * t1, wy + f.uy * t1],
    end: (i: number) => ((pts[i * 2] - wx) * f.ux + (pts[i * 2 + 1] - wy) * f.uy < mid ? 0 : 2),
    halfW: f.halfW,
  };
}

/** The part of a polygon where (x, y)·n <= c (`town::geom::clip_plain`). */
function keep(pts: number[], nx: number, ny: number, c: number): number[] {
  const out: number[] = [];
  const m = pts.length / 2;
  for (let i = 0; i < m; i++) {
    const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[((i + 1) % m) * 2], pts[((i + 1) % m) * 2 + 1]];
    const [da, db] = [ax * nx + ay * ny - c, bx * nx + by * ny - c];
    if (da <= 0) out.push(ax, ay);
    if (da <= 0 !== db <= 0) {
      const t = da / (da - db);
      out.push(ax + (bx - ax) * t, ay + (by - ay) * t);
    }
  }
  return out;
}

/** How far a point is from a polygon's nearest side, negative outside it. */
function clearance(pts: number[], x: number, y: number): number {
  const m = pts.length / 2;
  let [d, inside] = [Infinity, false];
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const [ex, ey] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / Math.max(ex * ex + ey * ey, 1e-12)));
    const [dx, dy] = [x - ax - ex * t, y - ay - ey * t];
    d = Math.min(d, Math.sqrt(dx * dx + dy * dy));
  }
  return inside ? d : -d;
}

const STEPS = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, 1, -1, -1, 1, -1, -1];

/** The middle of the biggest circle in a polygon (the nearest such to its corners' mean): x, y and
 * its radius. A coarse grid over it, then steps that halve (`town::roof::widest`). */
function widest(pts: number[]): [number, number, number] {
  const m = pts.length / 2;
  let [cx, cy, x0, y0, x1, y1] = [0, 0, Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m; i++) {
    const [x, y] = [pts[i * 2], pts[i * 2 + 1]];
    [cx, cy] = [cx + x / m, cy + y / m];
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  const size = Math.max(x1 - x0, y1 - y0);
  const score = (x: number, y: number) => clearance(pts, x, y) - 0.02 * Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
  let [bx, by, bs] = [cx, cy, score(cx, cy)];
  for (let i = 0; i <= 8; i++) {
    for (let j = 0; j <= 8; j++) {
      const [x, y] = [x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * j) / 8];
      const s = score(x, y);
      if (s > bs) [bx, by, bs] = [x, y, s];
    }
  }
  let step = size / 16;
  for (let it = 0; it < 200 && step > size * 1e-4; it++) {
    let moved = false;
    for (let k = 0; k < 16; k += 2) {
      const [x, y] = [bx + STEPS[k] * step, by + STEPS[k + 1] * step];
      const s = score(x, y);
      if (s > bs) [bx, by, bs, moved] = [x, y, s, true];
    }
    if (!moved) step /= 2;
  }
  return [bx, by, clearance(pts, bx, by)];
}

/** Where a domed roof's domes stand, each (x, y, its drum's radius), all inside the footprint with a
 * foot of roof round them (`ft`: px per ft): one over its widest middle, two along a long one (if
 * each half holds one near as big); none if it can't hold a dome 5 ft across (`town::roof::domes`). */
export function domeSpots(pts: number[], ft: number): [number, number, number][] {
  const { ux, uy, lo, hi, halfW, rx, ry } = frame(pts);
  const len = hi - lo;
  const size = (w: number, c: number) => Math.min(0.448 * w, c - ft);
  const [x, y, c] = widest(pts);
  let out: [number, number, number][] = [[x, y, size(Math.min(len, 2 * halfW), c)]];
  if (len > 1.75 * 2 * halfW) {
    const k = (rx + ux * (lo + hi) * 0.5) * ux + (ry + uy * (lo + hi) * 0.5) * uy;
    const [a, b] = [keep(pts, ux, uy, k), keep(pts, -ux, -uy, -k)];
    if (a.length >= 6 && b.length >= 6) {
      const [ax, ay, ac] = widest(a);
      const [bx, by, bc] = widest(b);
      const two = Math.min(size(Math.min(len * 0.5, 2 * halfW), ac), size(Math.min(len * 0.5, 2 * halfW), bc));
      if (two >= 0.7 * out[0][2]) out = [[ax, ay, two], [bx, by, two]];
    }
  }
  return out[0][2] >= 2.5 * ft ? out : [];
}

/** A round roof's eaves (`town::roof::Shape::Round`) on a convex footprint of one piece: the footprint
 * itself, a ring of `town::roof::ROUND_SIDES` as generated (`town::round_off`); a footprint drawn by
 * hand, or a lot too small for a ring, roofed round over all of it (never walls out past the eaves). */
export function roundOutline(pts: number[]): number[] {
  return pts;
}

/** (Roadmap 7, 163) A plane of a range's roof: its eave through (ax, ay) along (ex, ey), (nx, ny) its
 * inward normal; its height over a point is the point's distance in from the eave (`d`). */
interface Slope {
  ax: number;
  ay: number;
  ex: number;
  ey: number;
  nx: number;
  ny: number;
}
const d = (s: Slope, x: number, y: number) => (x - s.ax) * s.nx + (y - s.ay) * s.ny;
/** A range's slopes (hipped: one per side; gabled: its two long sides') and its sides' (its outline). */
function slopesOf(pts: number[], gable: boolean): { sides: Slope[]; roof: Slope[] } {
  const m = pts.length / 2;
  const ccw = signedArea(pts) > 0;
  const sides: Slope[] = [];
  for (let i = 0; i < m; i++) {
    const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[((i + 1) % m) * 2], pts[((i + 1) % m) * 2 + 1]];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    const [ex, ey] = [(bx - ax) / l, (by - ay) / l];
    sides.push({ ax, ay, ex, ey, nx: ccw ? -ey : ey, ny: ccw ? ex : -ex });
  }
  if (!gable) return { sides, roof: sides };
  const [ux, uy] = longestDir(pts);
  return { sides, roof: sides.filter((s) => Math.abs(s.ex * ux + s.ey * uy) > 0.7) };
}
/** A range's roof height over a point (its slopes' least; -Infinity off it). */
function heightOf(r: { sides: Slope[]; roof: Slope[] }, x: number, y: number): number {
  // (Run some hundred thousand times a city chunk: no lists made.)
  for (const s of r.sides) if (d(s, x, y) < -1e-6) return -Infinity;
  let h = Infinity;
  for (const s of r.roof) h = Math.min(h, d(s, x, y));
  return h;
}
/** Keep the part of a convex polygon where d(a) - d(b) - c <= 0 (`b` null: -d(a) - c <= 0). */
function clipBy(pts: number[], a: Slope, b: Slope | null, c: number): number[] {
  const [nx, ny] = b ? [a.nx - b.nx, a.ny - b.ny] : [-a.nx, -a.ny];
  const k = b ? a.ax * a.nx + a.ay * a.ny - (b.ax * b.nx + b.ay * b.ny) : -(a.ax * a.nx + a.ay * a.ny);
  if (Math.abs(nx) + Math.abs(ny) < 1e-9) return k + c >= 0 ? pts : [];
  return keep(pts, nx, ny, k + c);
}
const SLIVER = 1e-3;
/** The parts of convex `pts` not inside range `r` where it stands higher than slope `s` (each convex). */
function notUnder(pts: number[], r: { sides: Slope[]; roof: Slope[] }, s: Slope): number[][] {
  // (The region under it: inside its sides and each of its slopes above s. Cut away one condition at a
  // time: what lies outside it is kept, what lies inside goes on to the next.)
  const out: number[][] = [];
  const conds: [(p: number[]) => number[], (p: number[]) => number[]][] = [
    ...r.sides.map((q): [(p: number[]) => number[], (p: number[]) => number[]] => [(p) => keep(p, q.nx, q.ny, q.ax * q.nx + q.ay * q.ny), (p) => clipBy(p, q, null, 0)]),
    ...r.roof.map((w): [(p: number[]) => number[], (p: number[]) => number[]] => [(p) => clipBy(p, w, s, SLIVER), (p) => clipBy(p, s, w, -SLIVER)]),
  ];
  let rest = pts;
  for (const [outside, inside] of conds) {
    const o = outside(rest);
    if (o.length >= 6 && Math.abs(signedArea(o)) > 1e-4) out.push(o);
    rest = inside(rest);
    if (rest.length < 6 || Math.abs(signedArea(rest)) <= 1e-4) return out;
  }
  return out;
}

/** (Roadmap 7, 163) The roof over the ranges of an L, a U or a court (`town::wings::arms`, each convex and
 * overlapping the next where they meet): each range hipped (`gable`: gabled along its length), the roof
 * the highest of them over every point, so their slopes meet in valleys at inner corners and hips at outer
 * ones. Its faces (each convex, on one slope of one range: `eave` that slope's eave, `ccw` its range's
 * winding) and its lines (ridges, hips and valleys where the roof's slope changes; `valley` when it dips). */
export function rangesRoof(arms: number[][], gable: boolean) {
  const rs = arms.map((p) => slopesOf(p, gable));
  // (Gabled: a range joining a longer one runs on into it only to its ridge, so the longer one's gable
  // ends stand and the join has a valley each side.)
  const dom = arms.slice();
  // (Where each such one is cut off, and which way is out.)
  const cuts: number[][] = [];
  if (gable) {
    const len = arms.map((p) => frame(p).hi - frame(p).lo);
    arms.forEach((p, i) => {
      const fi = frame(p);
      arms.forEach((q, j) => {
        if (j === i || len[j] < len[i] || (len[j] === len[i] && j > i)) return;
        const fj = frame(q);
        const [ex, ey] = [fj.ux, fj.uy];
        // (One along it, a stepped house's narrower part: whole, its ridge running into the wide part's gable.)
        if (Math.abs(fi.ux * ex + fi.uy * ey) > 0.9) return;
        let [nx, ny] = [-ey, ex];
        if ((fi.cx - fj.rx) * nx + (fi.cy - fj.ry) * ny < 0) [nx, ny] = [-nx, -ny];
        // (One running on past both its sides crosses it: whole, a wing either side.)
        if (Math.min(...p.filter((_, k) => k % 2 === 0).map((x, k) => (x - fj.rx) * nx + (p[k * 2 + 1] - fj.ry) * ny)) < -1.05 * fj.halfW) return;
        // (Only where the two overlap.)
        let o = p;
        for (const sd of rs[j].sides) o = clipBy(o, sd, null, 0);
        if (o.length < 6 || Math.abs(signedArea(o)) < 1e-3) return;
        const side: Slope = { ax: fj.rx, ay: fj.ry, ex, ey, nx, ny };
        rs[i].sides.push(side);
        dom[i] = clipBy(dom[i], side, null, 0);
      });
      for (let k = 0; k < dom[i].length; k += 2) {
        const [ax, ay, bx, by] = [dom[i][k], dom[i][k + 1], dom[i][(k + 2) % dom[i].length], dom[i][(k + 3) % dom[i].length]];
        const on = rs[i].sides.slice(p.length / 2).find((s) => Math.abs(d(s, ax, ay)) < 0.05 && Math.abs(d(s, bx, by)) < 0.05);
        if (on) cuts.push([ax, ay, bx, by, -on.nx, -on.ny]);
      }
    });
  }
  const top = (x: number, y: number) => {
    let h = -Infinity;
    for (const r of rs) h = Math.max(h, heightOf(r, x, y));
    return h;
  };
  // (The slope on top at a point, for telling a fold from a flat.)
  const topSlope = (x: number, y: number): Slope | null => {
    let [best, h] = [null as Slope | null, -Infinity];
    for (const r of rs) {
      const least = heightOf(r, x, y);
      if (least === -Infinity) continue;
      for (const s of r.roof) {
        const v = d(s, x, y);
        if (v <= least + 1e-6 && v > h + 1e-6) [best, h] = [s, v];
      }
    }
    return best;
  };
  const same = (a: Slope | null, b: Slope | null) => !!a && !!b && Math.abs(a.nx - b.nx) < 1e-4 && Math.abs(a.ny - b.ny) < 1e-4 && Math.abs(d(a, b.ax, b.ay)) < 1e-3;
  const faces: { pts: number[]; s: Slope; eave: number[]; ccw: boolean }[] = [];
  const segs: { seg: number[]; s: Slope }[] = [];
  rs.forEach((r, i) => {
    const ccw = signedArea(arms[i]) > 0;
    for (const s of r.roof) {
      // The range's own face on slope s: inside it, s the lowest of its slopes.
      let f = dom[i];
      for (const q of r.roof) if (q !== s) f = clipBy(f, s, q, 0);
      if (f.length < 6) continue;
      let pieces = [f];
      rs.forEach((o, j) => {
        if (j !== i) pieces = pieces.flatMap((p) => notUnder(p, o, s));
      });
      const k = r.sides.indexOf(s);
      const m = arms[i].length / 2;
      const eave = [arms[i][k * 2], arms[i][k * 2 + 1], arms[i][((k + 1) % m) * 2], arms[i][((k + 1) % m) * 2 + 1]];
      for (const p of pieces) faces.push({ pts: p, s, eave, ccw });
      // Its folds with its range's later slopes and every later range's, as candidates.
      rs.forEach((o, oi) => {
        if (oi < i) return;
        for (const q of o.roof) {
          if (oi === i && o.roof.indexOf(q) <= o.roof.indexOf(s)) continue;
          let g = dom[oi];
          for (const w of o.roof) if (w !== q) g = clipBy(g, q, w, 0);
          const seg = g.length >= 6 ? foldLine(f, g, s, q) : null;
          if (seg) segs.push({ seg, s });
        }
      });
    }
  });
  // Each fold where it is on top and the roof's slope changes across it, cut where it is not.
  const lines: { seg: number[]; valley: boolean }[] = [];
  const eps = 0.02 * Math.max(1, ...arms.map((p) => frame(p).halfW));
  for (const { seg, s } of segs) {
    const [x0, y0, x1, y1] = seg;
    const l = Math.hypot(x1 - x0, y1 - y0);
    if (l < 1e-3) continue;
    const [nx, ny] = [-(y1 - y0) / l, (x1 - x0) / l];
    const n = Math.max(2, Math.ceil(l / eps / 4));
    let run: number[] | null = null;
    let runValley = false;
    const flush = () => {
      const r = run;
      if (r && !lines.some((o) => Math.hypot(o.seg[0] - r[0], o.seg[1] - r[1]) + Math.hypot(o.seg[2] - r[2], o.seg[3] - r[3]) < 1e-3 || Math.hypot(o.seg[0] - r[2], o.seg[1] - r[3]) + Math.hypot(o.seg[2] - r[0], o.seg[3] - r[1]) < 1e-3)) lines.push({ seg: r, valley: runValley });
      run = null;
    };
    for (let k = 0; k < n; k++) {
      const [t0, t1] = [k / n, (k + 1) / n];
      const [mx, my] = [x0 + (x1 - x0) * (t0 + t1) * 0.5, y0 + (y1 - y0) * (t0 + t1) * 0.5];
      const h = top(mx, my);
      const own = Math.abs(d(s, mx, my) - h) < 1e-3 * eps + 1e-6;
      const fold = own && !same(topSlope(mx + nx * eps, my + ny * eps), topSlope(mx - nx * eps, my - ny * eps));
      const valley = fold && (top(mx + nx * eps, my + ny * eps) + top(mx - nx * eps, my - ny * eps)) / 2 > h + 1e-6 * eps;
      if (fold && run && runValley === valley) {
        run[2] = x0 + (x1 - x0) * t1;
        run[3] = y0 + (y1 - y0) * t1;
      } else {
        flush();
        if (fold) [run, runValley] = [[x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0, x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1], valley];
      }
    }
    flush();
  }
  return { faces, lines, top, cuts };
}
/** Where slopes s (over convex f) and q (over convex g) meet, inside both (a segment), or null. */
function foldLine(f: number[], g: number[], s: Slope, q: Slope): number[] | null {
  // (The line d(s) = d(q): through a point on it, along the direction both are level in.)
  const [ax, ay] = [s.nx - q.nx, s.ny - q.ny];
  const l2 = ax * ax + ay * ay;
  if (l2 < 1e-9) return null;
  const c = s.ax * s.nx + s.ay * s.ny - (q.ax * q.nx + q.ay * q.ny);
  const [px, py] = [(ax * c) / l2, (ay * c) / l2];
  const [ux, uy] = [-ay / Math.sqrt(l2), ax / Math.sqrt(l2)];
  let [t0, t1] = [-1e7, 1e7];
  for (const poly of [f, g]) {
    const m = poly.length / 2;
    const ccw = signedArea(poly) > 0;
    for (let i = 0; i < m; i++) {
      const [bx, by, cx, cy] = [poly[i * 2], poly[i * 2 + 1], poly[((i + 1) % m) * 2], poly[((i + 1) % m) * 2 + 1]];
      // (Inside: to the left of b→c when anticlockwise.)
      const l = (ccw ? 1 : -1) * Math.hypot(cx - bx, cy - by);
      if (Math.abs(l) < 1e-6) continue;
      const [inx, iny] = [-(cy - by) / l, (cx - bx) / l];
      const c1 = ux * inx + uy * iny;
      // (The line mostly runs along a side of both, each cut by it: rounded, neither quite parallel nor quite on it.
      // Taken for parallel, and how far off by the side's middle: else the crossing falls anywhere along it.)
      if (Math.abs(c1) < 1e-3) {
        const t = ((bx + cx) / 2 - px) * ux + ((by + cy) / 2 - py) * uy;
        if ((px + ux * t - bx) * inx + (py + uy * t - by) * iny < -0.05) return null;
        continue;
      }
      const c0 = (px - bx) * inx + (py - by) * iny;
      if (c1 > 0) t0 = Math.max(t0, -c0 / c1);
      else t1 = Math.min(t1, -c0 / c1);
    }
  }
  if (t1 - t0 < 0.05) return null;
  return [px + ux * t0, py + uy * t0, px + ux * t1, py + uy * t1];
}

/** (Roadmap 7, 163) The outline of the union of convex `parts` (each overlapping the next where they
 * meet: an L's, a U's or a court's ranges), as segments [ax, ay, bx, by]: each part's edges cut where
 * the others' cross them, kept where one side is under a part and the other open, so no line runs
 * across the roof where ranges join (nor across a court's gateway range). */
export function unionEdges(parts: number[][]): number[][] {
  const inside = (p: number[], x: number, y: number) => {
    const m = p.length / 2;
    const s = signedArea(p) > 0 ? 1 : -1;
    for (let i = 0; i < m; i++) {
      const [ax, ay, bx, by] = [p[i * 2], p[i * 2 + 1], p[((i + 1) % m) * 2], p[((i + 1) % m) * 2 + 1]];
      if (s * ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) <= 0) return false;
    }
    return true;
  };
  const covered = (x: number, y: number) => parts.some((p) => inside(p, x, y));
  const out: number[][] = [];
  for (const p of parts) {
    const m = p.length / 2;
    for (let i = 0; i < m; i++) {
      const [ax, ay, bx, by] = [p[i * 2], p[i * 2 + 1], p[((i + 1) % m) * 2], p[((i + 1) % m) * 2 + 1]];
      const [ex, ey] = [bx - ax, by - ay];
      const l = Math.hypot(ex, ey);
      if (l < 1e-6) continue;
      // (Where the other parts' edges cross this one.)
      const ts = [0, 1];
      for (const q of parts) {
        if (q === p) continue;
        const k = q.length / 2;
        for (let j = 0; j < k; j++) {
          const [cx, cy, dx, dy] = [q[j * 2], q[j * 2 + 1], q[((j + 1) % k) * 2], q[((j + 1) % k) * 2 + 1]];
          const [fx, fy] = [dx - cx, dy - cy];
          const den = ex * fy - ey * fx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((cx - ax) * fy - (cy - ay) * fx) / den;
          const s = ((cx - ax) * ey - (cy - ay) * ex) / den;
          if (t > 1e-6 && t < 1 - 1e-6 && s > -1e-6 && s < 1 + 1e-6) ts.push(t);
        }
      }
      ts.sort((a, b) => a - b);
      const eps = Math.min(0.05 * l, 0.5);
      const [nx, ny] = [-ey / l, ex / l];
      let run: number[] | null = null;
      for (let k = 0; k + 1 < ts.length; k++) {
        if (ts[k + 1] - ts[k] < 1e-6) continue;
        const t = (ts[k] + ts[k + 1]) / 2;
        const [mx, my] = [ax + ex * t, ay + ey * t];
        const edge = covered(mx + nx * eps, my + ny * eps) !== covered(mx - nx * eps, my - ny * eps);
        if (edge && run) [run[2], run[3]] = [ax + ex * ts[k + 1], ay + ey * ts[k + 1]];
        else if (edge) run = [ax + ex * ts[k], ay + ey * ts[k], ax + ex * ts[k + 1], ay + ey * ts[k + 1]];
        else if (run) {
          out.push(run);
          run = null;
        }
      }
      if (run) out.push(run);
    }
  }
  // (Two parts sharing a stretch of eave: drawn once.)
  const same = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]) + Math.hypot(a[2] - b[2], a[3] - b[3]) < 1e-3 || Math.hypot(a[0] - b[2], a[1] - b[3]) + Math.hypot(a[2] - b[0], a[3] - b[1]) < 1e-3;
  return out.filter((s, i) => !out.slice(0, i).some((o) => same(o, s)));
}
