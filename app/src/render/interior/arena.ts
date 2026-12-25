// An arena's raised floor inside (`interior::arena`): drawn on the floor, under what stands on it; and its pieces as the
// battlemap shows them from above, drawn by the same code on the same grid.
import { Container, Graphics, Sprite, type Renderer } from 'pixi.js';
import { castShadow, type Light } from '../furniture/common';
import { ITEM_PX, ItemAtlas } from '../itemAtlas';
import { arenaPiece, ARENA_PIECE, TIER, type ArenaPiece, type InteriorItem, type InteriorLevel } from '../../gen/protocol';
import { insetParts, type Pt } from '../roomGeom';
import { PX } from '../scale';
import { sprites } from '../spriteCode';
import { hash2, INK, itemVariant } from './look';
import { looksOf } from '../furniture';

/** An arena's platform, 5 ft up: planks on a stone face, its south and east sides in shade, its shadow on the sand. */
export function platformTop(g: Graphics, f: InteriorItem, light: Light) {
  const { x, y, w, h } = f;
  castShadow(g, [x, y, x + w, y, x + w, y + h, x, y + h], light, 0.6);
  g.rect(x, y, w, h).fill(0x7f776a);
  g.rect(x + 0.09, y + 0.07, w - 0.2, h - 0.22).fill(0xb79a6c);
  for (let j = 0; j < h; j++) for (const v of [0.33, 0.67, 1]) if (j + v < h - 0.1) g.moveTo(x + 0.09, y + j + v).lineTo(x + w - 0.11, y + j + v);
  g.stroke({ width: 0.02, color: INK, alpha: 0.45 });
  for (let i = 1; i < w; i++) g.moveTo(x + i, y + 0.07).lineTo(x + i, y + h - 0.15);
  for (let j = 1; j < h; j++) g.moveTo(x + 0.09, y + j).lineTo(x + w - 0.11, y + j);
  g.stroke({ width: 0.03, color: 0x000000, alpha: 0.3 });
  g.rect(x + 0.09, y + 0.07, w - 0.2, h - 0.22).stroke({ width: 0.025, color: INK, alpha: 0.7 });
  g.rect(x, y, w, h).stroke({ width: 0.09, color: INK });
}

/** The steps between the rows of an arena's stands: a line a square out from the sand, and another beyond it (as
 * `roofMesh.arenaRing` has them from above). */
export function tierLines(g: Graphics, lv: InteriorLevel, nx: number, ny: number, parts: Pt[][] | null) {
  const kind = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= ny || lv.cells[j * nx + i] < 0 ? '' : lv.rooms[lv.cells[j * nx + i]].kind);
  const row = (i: number, j: number) => {
    for (let r = 1; r < 3; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) if (kind(i + di, j + dj) === 'arena floor') return r;
    return 3;
  };
  const inside = (p: Pt) => !parts || insetParts(p, parts) > 0;
  let any = false;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      if (kind(i, j) !== 'stands') continue;
      const r = row(i, j);
      for (const [a, b, p, q] of [[i + 1, j, [i + 1, j], [i + 1, j + 1]], [i, j + 1, [i, j + 1], [i + 1, j + 1]]] as [number, number, Pt, Pt][]) {
        if (kind(a, b) !== 'stands' || row(a, b) === r || !inside(p) || !inside(q)) continue;
        g.moveTo(...p).lineTo(...q);
        any = true;
      }
    }
  }
  if (any) g.stroke({ width: TIER[0], color: 0x000000, alpha: TIER[1], cap: 'square' });
}

/** An arena's flood: shallow water, or deep. */
export function waterPatch(g: Graphics, { x, y, w, h }: { x: number; y: number; w: number; h: number }, deep: boolean) {
  g.rect(x, y, w, h).fill(deep ? { color: 0x1b4a78, alpha: 0.92 } : { color: 0x6fb8b0, alpha: 0.55 });
  const [s, a, b, len] = deep ? [3, 0.4, 0.3, 0.3] : [1, 0.5, 0.25, 0.25];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const [px, py] = [x + i + 0.2 + hash2(x + i, y + j, s) * a, y + j + b + hash2(x + i, y + j, s + 1) * a];
      g.moveTo(px, py).lineTo(px + len, py);
    }
  }
  g.stroke({ width: 0.03, color: deep ? 0x4f8ab8 : 0xe4f6f2, alpha: deep ? 0.5 : 0.6 });
}

const BACK: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** New looks drawn into the atlas a frame, at most. */
const PER_FRAME = 3;

/** An arena's pieces on a chunk (`ShapeKind::ArenaPiece`), those it draws (`size` 1): on the arena's own grid, as its
 * interior draws them and from the same atlas, a few new looks a frame. The players' window has no hidden trapdoors. */
export function* arenaPieces(shapes: { kind: number; size: number; pts: number[] }[], player: boolean, renderer: Renderer): Generator<void, Container[], void> {
  const mine = shapes.filter((s) => s.kind === ARENA_PIECE && s.size > 0).map((s) => arenaPiece(s.pts, PX)).filter((p) => !(player && p.kind === 'sand_hatch'));
  const out: Container[] = [];
  if (!mine.length) return out;
  const atlas = ItemAtlas.for(renderer);
  const flat = (p: ArenaPiece) => p.kind === 'platform' || p.kind.startsWith('water_');
  // (One grid to a container: two arenas never share one. Water and platforms under what stands on them.)
  for (const at of new Set(mine.map((p) => p.at.join()))) {
    const own = mine.filter((p) => p.at.join() === at);
    const c = new Container();
    c.position.set(...own[0].at);
    c.rotation = Math.atan2(own[0].axis[1], own[0].axis[0]);
    c.scale.set(PX);
    // (The light from the screen's NW, to 45 degrees, as `InteriorLayer`'s.)
    const turn = Math.round((-0.75 * Math.PI - c.rotation) / (Math.PI / 4));
    const light: [number, number] = [Math.cos((turn * Math.PI) / 4), Math.sin((turn * Math.PI) / 4)];
    const item = (p: ArenaPiece): InteriorItem => ({ kind: p.kind, name: p.kind, x: p.x, y: p.y, w: p.w, h: p.h, cover: p.cover, blocks_move: (p.rules & 1) > 0, height_ft: p.height_ft });
    const g = new Graphics();
    for (const p of own.filter((p) => p.kind.startsWith('water_'))) waterPatch(g, p, p.kind === 'water_deep');
    for (const p of own.filter((p) => p.kind === 'platform')) platformTop(g, item(p), light);
    c.addChild(g);
    let fresh = 0;
    for (const p of own) {
      if (flat(p)) continue;
      const f = item(p);
      const back = BACK[p.back] ?? [0, -1];
      const look = itemVariant(f.x, f.y, looksOf(f.kind));
      const frame = atlas.get(`arena:${p.kind}:${p.w}x${p.h}:${look}:${((turn % 8) + 8) % 8}:${p.back}`, (ig) => {
        fresh++;
        if (!sprites().drawFurniture(ig, f, light, look, back)) sprites().drawUnderProp(ig, f, light, look, back);
      }, [f.x, f.y]);
      if (fresh >= PER_FRAME) {
        atlas.flush();
        fresh = 0;
        yield;
      }
      if (!frame) continue;
      const s = new Sprite(frame.texture);
      s.position.set(f.x + frame.x, f.y + frame.y);
      s.scale.set(1 / ITEM_PX);
      c.addChild(s);
    }
    atlas.flush();
    out.push(c);
  }
  return out;
}

/** The 5-ft grid over an arena's sand on a chunk (`side` its width, px), square with the ground's round it: `sand` its outline. */
export function sandGrid(g: Graphics, sand: number[], side: number) {
  for (const across of [0, 1]) {
    for (let v = 0; v <= side; v += PX) {
      const cuts: number[] = [];
      for (let i = 0; i < sand.length; i += 2) {
        const j = (i + 2) % sand.length;
        const [p, q] = [sand[i + across], sand[j + across]];
        if (p > v !== q > v) cuts.push(sand[i + 1 - across] + ((sand[j + 1 - across] - sand[i + 1 - across]) * (v - p)) / (q - p));
      }
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const [a, b] = [Math.max(0, cuts[i]), Math.min(side, cuts[i + 1])];
        if (a >= b) continue;
        if (across) g.moveTo(a, v).lineTo(b, v);
        else g.moveTo(v, a).lineTo(v, b);
      }
    }
  }
  g.stroke({ width: 1, color: INK, alpha: 0.28, pixelLine: true });
}

/** The piece of an arena's open sand under a point (chunk px), for the readout. */
export function arenaPieceAt(shapes: { kind: number; pts: number[] }[], x: number, y: number, player: boolean): { name: string; cover: number; notes: string } | null {
  let on: ArenaPiece | null = null;
  for (const s of shapes) {
    if (s.kind !== ARENA_PIECE) continue;
    const p = arenaPiece(s.pts, PX);
    if (player && p.kind === 'sand_hatch') continue;
    const [dx, dy] = [(x - p.at[0]) / PX, (y - p.at[1]) / PX];
    const [gx, gy] = [dx * p.axis[0] + dy * p.axis[1], dy * p.axis[0] - dx * p.axis[1]];
    // (What stands on a platform before the platform.)
    if (gx >= p.x && gy >= p.y && gx < p.x + p.w && gy < p.y + p.h && (!on || on.kind === 'platform')) on = p;
  }
  if (!on) return null;
  const notes = [on.rules & 1 ? 'blocks movement' : '', on.rules & 2 ? 'blocks sight' : '', on.rules & 4 ? 'difficult terrain' : '', on.kind === 'platform' ? '5 ft up' : on.height_ft >= 5 ? `${on.height_ft} ft tall` : ''];
  return { name: on.kind.replace(/_/g, ' '), cover: on.cover, notes: notes.filter(Boolean).join(' · ') };
}
