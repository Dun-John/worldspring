// A roof terrace's roof (0.68 cities): the battlemap's own (`gen/roofMesh`), drawn under the roof level, so its plaster,
// parapet and domes are those seen from outside. What stands on it is the level's furniture.
import { Geometry, GlProgram, Matrix, Mesh, Shader, UniformGroup } from 'pixi.js';
import { roofIdx, roofLook, type Roof } from '../../gen/battlePrep';
import { domeSpots } from '../../gen/roofGeom';
import { roofMesh } from '../../gen/roofMesh';
import { ROOF_SHAPES, TERRACE, type Interior, type InteriorItem, type InteriorLevel } from '../../gen/protocol';
import { FT } from '../pen';
import { PX, SQUARE_FT } from '../scale';
import colorMeshFragment from '../shaders/colormesh.frag?raw';
import colorMeshVertex from '../shaders/colormesh.vert?raw';

const [DOME, FLAT] = [ROOF_SHAPES.indexOf('dome'), ROOF_SHAPES.indexOf('flat')];

/** The walls on a roof level: its stair house's (and any drawn there by hand), those on the building's edge too, where
 * the roof's own parapet stands for the rest. */
export function terraceWalls(lv: InteriorLevel, nx: number): InteriorLevel['walls'] {
  const out = lv.walls.filter((w) => !w.exterior && !w.rail);
  const room = (i: number, j: number) => (i < 0 || j < 0 || i >= nx ? -1 : (lv.cells[j * nx + i] ?? -1));
  lv.cells.forEach((r, k) => {
    if (r < 0 || lv.rooms[r].kind === TERRACE) return;
    const [i, j] = [k % nx, Math.floor(k / nx)];
    const add = (a: [number, number], b: [number, number]) => out.push({ a, b, exterior: false });
    if (room(i, j - 1) < 0) add([i, j], [i + 1, j]);
    if (room(i, j + 1) < 0) add([i, j + 1], [i + 1, j + 1]);
    if (room(i - 1, j) < 0) add([i, j], [i, j + 1]);
    if (room(i + 1, j) < 0) add([i + 1, j], [i + 1, j + 1]);
  });
  return out;
}

export interface TerraceRoof {
  mesh: Mesh<Geometry, Shader>;
  uniforms: UniformGroup;
  /** Whether a dome of the level's furniture is the roof's own, drawn with it. */
  own: (f: InteriorItem) => boolean;
  /** The domes on it, their drums (x, y, r, grid units). */
  domes: number[][];
  free: () => void;
}

/** The roof under level `lv`, in the plan's grid; null where the interior has none. */
export function terraceRoof(it: Interior, lv: InteriorLevel, pxPerSq: number): TerraceRoof | null {
  if (!it.roof || it.roof.outline.length < 3) return null;
  const { axis: u, across: v, origin } = it;
  // (Laid out as on the map, not turned to the grid: its light comes from the map's north-west.)
  const pts = it.roof.outline.flatMap(([x, y]) => [(u[0] * x + v[0] * y) * PX, (u[1] * x + v[1] * y) * PX]);
  const look = roofLook(it.roof.style, ...it.roof.look);
  const domes = lv.furniture.filter((f) => f.kind === 'roof_dome');
  const mid = (f: InteriorItem) => [f.x + f.w / 2, f.y + f.h / 2];
  const spots = look.shape === DOME ? domeSpots(pts, FT).map(([x, y, r]) => [(x * u[0] + y * u[1]) / PX, (x * v[0] + y * v[1]) / PX, r / PX]) : [];
  const near = (f: InteriorItem) => spots.some(([x, y]) => Math.hypot(mid(f)[0] - x, mid(f)[1] - y) < 1.5);
  // (A dome moved or taken away by hand: a flat roof, the level's own domes on it.)
  const asBuilt = domes.length === spots.length && domes.every(near);
  const roof: Roof = {
    ...look,
    shape: look.shape === DOME && !asBuilt ? FLAT : look.shape,
    pts,
    floors: Math.max(1, it.levels.filter((l) => l.z >= 0).length - 1),
    tower: 0,
    top: 0,
    idx: roofIdx(origin[0] / SQUARE_FT + pts[0] / PX, origin[1] / SQUARE_FT + pts[1] / PX),
    parts: [],
    // (What stands on it, for its chimney to keep clear of.)
    plan: { o: [0, 0], u, items: [...lv.furniture.filter((f) => f.kind !== 'roof_dome'), { x: it.stairs[0], y: it.stairs[1], w: it.stairs[2], h: it.stairs[3] }].map(({ x, y, w, h }) => ({ what: 0, x, y, w, h, v: 0 })) },
  };
  // (Its shadow on the ground is the map's.)
  const built = roofMesh([roof], 0, false);
  const geometry = new Geometry({
    attributes: {
      aPos: { buffer: built.pos, format: 'float32x2' },
      aColor: { buffer: built.color, format: 'float32x4' },
      aRoof: { buffer: built.roof, format: 'float32x4' },
    },
    indexBuffer: built.index,
  });
  const uniforms = new UniformGroup({ uPxPerSq: { value: pxPerSq, type: 'f32' } });
  const shader = new Shader({ glProgram: GlProgram.from({ vertex: colorMeshVertex, fragment: colorMeshFragment, name: 'battle-roofs' }), resources: { roofFrame: uniforms } });
  const mesh = new Mesh({ geometry, shader });
  mesh.setFromMatrix(new Matrix(u[0] / PX, v[0] / PX, u[1] / PX, v[1] / PX, 0, 0));
  return {
    mesh,
    uniforms,
    domes: asBuilt ? spots : domes.map((f) => [...mid(f), Math.min(f.w, f.h) / 2]),
    own: (f) => f.kind === 'roof_dome' && asBuilt,
    free: () => {
      shader.destroy();
      geometry.destroy();
    },
  };
}
