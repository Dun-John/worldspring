// A world's edits counted in words ("3 names, 1 site placed"), for the Library and the
// questions asked before edits are replaced.
import type { Edits } from '../gen/protocol';

export function changeList(e: Edits | undefined): string[] {
  e ??= {};
  const n = (v: object | undefined) => (v ? Object.keys(v).length : 0);
  const created = (e.created ?? []).filter((c) => !c.removed);
  // (A place taken away, or made anew by an upgrade, keeps its name as the label of what was made
  // on it: not a name given.)
  const gone = (k: string) => k.startsWith('gone:') || k.startsWith('was:');
  const removed = new Set(Object.keys(e.renames ?? {}).filter(gone));
  return (
    [
      [n(e.renames) - removed.size, 'name', 'names'],
      [removed.size, 'place no longer on the map (its notes kept)', 'places no longer on the map (their notes kept)'],
      [n(e.notes), 'note', 'notes'],
      [e.hidden?.length ?? 0, 'hidden place', 'hidden places'],
      [created.filter((c) => c.kind === 'building').length, 'building drawn', 'buildings drawn'],
      [created.filter((c) => c.kind !== 'building').length, 'site placed', 'sites placed'],
      [n(e.designs), 'site designed', 'sites designed'],
      [n(e.npcs), 'NPC', 'NPCs'],
      [n(e.plots), 'plot point', 'plot points'],
      [n(e.objects) + n(e.cleared), 'object put down or cleared', 'objects put down or cleared'],
      [n(e.sprites), 'uploaded sprite', 'uploaded sprites'],
      [n(e.crossings), 'crossing', 'crossings'],
      [n(e.buildings), 'building changed', 'buildings changed'],
      [n(e.towns), 'town re-planned', 'towns re-planned'],
      [n(e.cultures), 'settlement in another culture', 'settlements in another culture'],
      [n(e.planning), 'town planned otherwise', 'towns planned otherwise'],
      [n(e.patterns), 'town on another street pattern', 'towns on another street pattern'],
      [n(e.roofs), 'district’s roofs chosen', 'districts’ roofs chosen'],
      [n(e.signatures), 'town known for something else', 'towns known for something else'],
      [n(e.ground), 'patch of ground shaped', 'patches of ground shaped'],
      [n(e.plateaus), 'plateau', 'plateaus'],
      [n(e.waters), 'water drawn', 'waters drawn'],
      [n(e.wharves), 'quay, pier or breakwater', 'quays, piers and breakwaters'],
      [n(e.paths), 'road drawn', 'roads drawn'],
      [new Set(Object.keys(e.streets ?? {}).map((k) => k.split('/')[0])).size, 'town’s streets laid by hand', 'towns’ streets laid by hand'],
      [n(e.members), 'town’s members set', 'towns’ members set'],
      [e.removed_roads?.length ?? 0, 'road taken away', 'roads taken away'],
      [n(e.fences) + n(e.fence_gaps), 'fence drawn or cut', 'fences drawn or cut'],
      [n(e.links), 'stair or passage', 'stairs and passages'],
      [n(e.pockets), 'sewer pocket changed', 'sewer pockets changed'],
      [n(e.hexes), 'hex grid set up', 'hex grids set up'],
    ] as [number, string, string][]
  )
    .filter(([k]) => k > 0)
    .map(([k, one, many]) => `${k} ${k === 1 ? one : many}`);
}
