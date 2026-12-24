// An arena's raised floor inside (`interior::arena`): drawn on the floor, under what stands on it.
import type { Graphics } from 'pixi.js';
import type { InteriorItem } from '../../gen/protocol';
import { INK } from './look';

/** An arena's platform, 5 ft up: planks on a stone face, its south and east sides in shade. */
export function platformTop(g: Graphics, f: InteriorItem) {
  const { x, y, w, h } = f;
  g.rect(x + 0.1, y + 0.1, w, h).fill({ color: 0x000000, alpha: 0.28 });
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
