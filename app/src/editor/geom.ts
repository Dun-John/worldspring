/** Small plane helpers the editor tools share (hit-tests, never generator output). */
export type Pt = [number, number];

/** Distance from (px, py) to the segment a-b; a zero-length segment gives the distance to a. */
export function segDistXY(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const [dx, dy] = [bx - ax, by - ay];
  const l = dx * dx + dy * dy;
  const t = l > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** A polygon's signed area (positive when wound clockwise on screen, y down). */
export function polyArea(p: Pt[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i];
    const [x1, y1] = p[(i + 1) % p.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

export function segDist(p: Pt, a: Pt, b: Pt): number {
  return segDistXY(p[0], p[1], a[0], a[1], b[0], b[1]);
}

/** Whether (x, y) is inside the polygon (even-odd). */
export function contains(pts: Pt[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const inside = (p: Pt, poly: Pt[]): boolean => contains(poly, p[0], p[1]);
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** An open line's points thinned (Douglas-Peucker, both ends kept) to at most `max`. */
export function simplifyOpen(pts: Pt[], max: number): Pt[] {
  if (pts.length <= 2) return pts;
  for (let tol = 1.5; ; tol *= 1.5) {
    const keep = pts.map((_, i) => i === 0 || i === pts.length - 1);
    const run = (a: number, b: number) => {
      let [best, at] = [-1, -1];
      for (let i = a + 1; i < b; i++) {
        const d = segDist(pts[i], pts[a], pts[b]);
        if (d > best) [best, at] = [d, i];
      }
      if (at < 0 || best <= tol) return;
      keep[at] = true;
      run(a, at);
      run(at, b);
    };
    run(0, pts.length - 1);
    const out = pts.filter((_, i) => keep[i]);
    if (out.length <= max) return out;
  }
}

export const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
export const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
export const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
/** A point rounded to the nearest half foot. */
export const roundHalf = (p: Pt): Pt => [Math.round(p[0] * 2) / 2, Math.round(p[1] * 2) / 2];
