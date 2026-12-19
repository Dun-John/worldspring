import type { WorldFile } from '../gen/protocol';
import type { Role } from './channel';
import type { Op, Shape, Token } from './state';

export type Tool = 'select' | 'token' | 'measure' | 'shape' | 'fog' | 'hex';

/** DM: each token's place and owner as the room had them (see `roomMerge`). */
export type RoomBase = Map<string, { x: number; y: number; loc: string; owner: string }>;

/** Pings: the DM's orange, the players' blue. */
export const PING_DM = 0xf97316;

export const PING_PLAYER = 0x38bdf8;

/** A hex paint stroke is sent once it holds this many hexes (and goes on as another). */
export const HEX_STROKE_MAX = 4000;

/** A role's colour, a new token's (changed in its menu afterwards). */
export const ROLE_COLORS = { pc: 0x2f5d8a, npc: 0x3f7a3a, creature: 0x8b2e2e, object: 0x7a5a2a } as const;

/** A role's name, a new token's (numbered after the others so named). */
export const ROLE_NAMES = { pc: 'PC', npc: 'NPC', creature: 'Creature', object: 'Object' } as const;

/** A new light's colour. */
export const LIGHT_COLOR = 0xc2a14a;

export const TOKEN_COLORS = [0x8b2e2e, 0x2f5d8a, 0x3f7a3a, 0x7a5a2a, 0x6b3f7a, 0x2a6b6b, 0xc2a14a, 0x4a4a4a, 0xd8d1c2];

export const SHAPE_COLORS = [0xf97316, 0x3b82f6, 0x22c55e, 0xa855f7, 0xeab308];

/** What a table extension's host hears of play in this window (`PlayController.extListeners`). */
export type ExtEvent =
  /** An op applied here (the window's own, the GM's, or a player's the room let through). */
  | { t: 'op'; op: Op }
  /** The whole state replaced (a snapshot, another world, the room's play). */
  | { t: 'state' }
  /** An extension's message from another window. */
  | { t: 'msg'; ext: string; data: unknown; from: { role: Role; player?: string; name?: string } };

/** A shape aimed at a grid point: whole squares (a rectangle to the nearest corner). */
export function aim(s: Shape, gx: number, gy: number): Shape {
  const [dx, dy] = [gx - s.x, gy - s.y];
  if (s.kind === 'rect') return { ...s, dx: Math.round(dx) || 1, dy: Math.round(dy) || 1 };
  const d = Math.hypot(dx, dy);
  const len = Math.max(1, Math.round(d));
  const [ux, uy] = d > 1e-6 ? [dx / d, dy / d] : [1, 0];
  return { ...s, dx: ux * len, dy: uy * len };
}

/** Whether a grid point is on a shape (for right-click removal). */
export function shapeHas(s: Shape, gx: number, gy: number): boolean {
  const [vx, vy] = [gx - s.x, gy - s.y];
  const len = Math.hypot(s.dx, s.dy);
  if (Math.hypot(vx, vy) < 0.7) return true;
  switch (s.kind) {
    case 'circle':
      return vx * vx + vy * vy <= len * len;
    case 'rect':
      return vx * Math.sign(s.dx) >= 0 && vy * Math.sign(s.dy) >= 0 && Math.abs(vx) <= Math.abs(s.dx) && Math.abs(vy) <= Math.abs(s.dy);
    case 'line':
    case 'cone': {
      const along = (vx * s.dx + vy * s.dy) / len;
      const across = Math.abs(vx * s.dy - vy * s.dx) / len;
      return along > 0 && along <= len && across <= (s.kind === 'cone' ? along / 2 : 0.5);
    }
  }
}

/** The world as the players' window gets it: without the DM's notes, NPCs and plots. */
export function forPlayers(w: WorldFile): WorldFile {
  if (!w.edits) return w;
  const { notes: _, npcs: __, plots: ___, ...edits } = w.edits;
  return { ...w, edits };
}

/** A token's name from a picture's file name: no extension, `_` and `-` as spaces, the first
 * letter capitalised. */
export function fileTitle(file: string): string {
  const s = file.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : 'Token';
}

/** Whether two copies of a token differ in nothing but x/y. */
export function sameButXY(a: Token, b: Token): boolean {
  const ra = a as unknown as Record<string, unknown>;
  const rb = b as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(ra), ...Object.keys(rb)])) {
    if (k !== 'x' && k !== 'y' && JSON.stringify(ra[k]) !== JSON.stringify(rb[k])) return false;
  }
  return true;
}
