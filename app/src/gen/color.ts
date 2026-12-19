// Colour arithmetic on 0xRRGGBB numbers. Dependency-free: the workers (gen/) and the renderer share it.

/** Blend a toward b by t (0..1), each channel rounded. */
export function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Scale each channel by f, rounded and clamped to 0..255. */
export function shade(c: number, f: number): number {
  const ch = (s: number) => Math.min(255, Math.max(0, Math.round(((c >> s) & 255) * f)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
