// Places named by hand that the overlay doesn't carry, as features for search and the gazetteer.
import type { Edits, Feature, NamedPlaces } from '../gen/protocol';
import { lookOf } from '../editor/water';
import { plateauLabels, waterLabels } from '../render/MapView';

/** Roads someone named, crossings and wharves (their names as generated, as features carry; a
 * road framed on its line: its box; a crossing on its middle), plateaus someone named and water
 * drawn by hand (`seaLevel`: the world's, ft). */
export function namedFeatureList(named: NamedPlaces | null, edits: Edits, seaLevel: number): Feature[] {
  return [
    ...(named?.roads ?? []).map(({ id, generated, bbox: [x0, y0, x1, y1] }) => ({ id, kind: 'road', name: generated, x: (x0 + x1) / 2, y: (y0 + y1) / 2, angle: 0, extent_ft: Math.max(x1 - x0, y1 - y0, 300) / 1.4, detail: 'road' })),
    ...(named?.crossings ?? []).map((c) => ({ id: c.id, kind: 'crossing', name: c.generated, x: c.x, y: c.y, angle: 0, extent_ft: Math.max(c.length_ft, 200), detail: c.generated })),
    ...(named?.wharves ?? []).map((c) => ({ id: c.id, kind: 'wharf', name: c.generated, x: c.x, y: c.y, angle: 0, extent_ft: Math.max(c.length_ft, 200), detail: c.generated })),
    // (Plateaus someone named: only those have a name.)
    ...plateauLabels(edits).map((f) => ({ ...f, name: f.detail === 'islet' ? 'Islet' : 'Plateau' })),
    // (Water drawn by hand: every outline, named or not, as its kind.)
    ...Object.entries(edits.waters ?? {}).map(([id, w]) => {
      const k = lookOf(w, seaLevel).kind;
      return { ...waterLabels({ waters: { [id]: w }, renames: { [id]: k } }, seaLevel)[0], name: k.charAt(0).toUpperCase() + k.slice(1) };
    }),
  ];
}
