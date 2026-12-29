// What the edits hold on a place, where a layout stands, and an upgraded world's edits set
// aside. A world remade from a changed sketch moves its edits with their places in the generator
// (`crates/worldgen/src/remap.rs`: `follow_json`), not here.
import type { Created, Edits, Feature, LinkEdit, Npc, Overlay, Plot, Stroke } from '../gen/protocol';
import { middleOf } from './tools/beneath';
import { LAYOUT_ID_FIELDS, PARKED_LAYOUT } from '../sync/ops';
import { holdsRadius, SETTLEMENT_KINDS, SITE_KINDS, WAS_ID } from '../ui/gazetteer';

/** Every id `edits` hold where a place is named (`LAYOUT_ID_FIELDS`: keys, a set's ids, where NPCs
 * are, plot points' places; a town's bare layout number as `t:<n>`, which no other id is). */
function eachId(edits: Edits, f: (id: string) => void) {
  for (const [field, where] of Object.entries(LAYOUT_ID_FIELDS)) {
    const v = (edits as Record<string, unknown>)[field];
    if (!v) continue;
    if (where === 'keys' || where === 'towns') for (const k of Object.keys(v)) f(where === 'towns' ? `t:${k}` : k);
    else if (where === 'townPrefixed') for (const k of Object.keys(v)) { const h = townHead(k); if (h) f(`t:${h[0]}`); }
    else if (where === 'handWharves') for (const k of Object.keys(v)) { const h = handWharf(k); if (h) f(`t:${h[0]}`); }
    else if (where === 'values') for (const k of v as string[]) f(k);
    else if (where === 'members')
      for (const [k, m] of Object.entries(v as Record<string, { add?: string[]; remove?: string[] }>)) {
        f(`t:${k}`);
        for (const id of [...(m.add ?? []), ...(m.remove ?? [])]) f(id);
      }
    else if (where === 'created') for (const c of v as Created[]) c.in_building && f(c.in_building);
    else if (where === 'npcs') for (const n of Object.values(v as Record<string, Npc>)) n.location && f(n.location.id);
    else if (where === 'links') for (const l of Object.values(v as Record<string, LinkEdit>)) {
      f(l.a.level);
      f(l.b.level);
    }
    else for (const p of Object.values(v as Record<string, Plot>)) for (const k of p.anchors ?? []) f(k);
  }
}

/** A hand town record key's layout number and what follows it (`<n>` or `<n>/…`), else none
 * (`lanes/…`). */
function townHead(key: string): [string, string] | undefined {
  const i = key.indexOf('/');
  const head = i < 0 ? key : key.slice(0, i);
  return /^\d+$/.test(head) ? [head, i < 0 ? '' : key.slice(i)] : undefined;
}

/** A hand town's wharf key's layout number and what follows it (`q:h<n>-<k>`), else none. */
function handWharf(key: string): [string, string] | undefined {
  const m = /^q:h(\d+)(-.*)$/.exec(key);
  return m ? [m[1], m[2]] : undefined;
}

/** `edits` with every id `rename` changes changed (bare town keys in `towns` as `bare`), and how
 * many entries changed. */
function renamed(edits: Edits, rename: (id: string, bare?: boolean) => string): { edits: Edits; n: number } {
  let n = 0;
  const to = (id: string, bare = false) => {
    const r = rename(id, bare);
    if (r !== id) n++;
    return r;
  };
  const rekeyed = <T>(r: Record<string, T>, bare = false) => Object.fromEntries(Object.entries(r).map(([k, v]) => [to(k, bare), v]));
  const out: Edits = { ...edits };
  if (edits.renames) out.renames = rekeyed(edits.renames);
  if (edits.notes) out.notes = rekeyed(edits.notes);
  if (edits.hidden) out.hidden = [...new Set(edits.hidden.map((k) => to(k)))].sort();
  if (edits.designs) out.designs = rekeyed(edits.designs);
  if (edits.pockets) out.pockets = rekeyed(edits.pockets);
  if (edits.buildings) out.buildings = rekeyed(edits.buildings);
  if (edits.towns) out.towns = rekeyed(edits.towns, true);
  if (edits.cultures) out.cultures = rekeyed(edits.cultures, true);
  if (edits.planning) out.planning = rekeyed(edits.planning, true);
  if (edits.patterns) out.patterns = rekeyed(edits.patterns, true);
  if (edits.signatures) out.signatures = rekeyed(edits.signatures, true);
  if (edits.roofs) out.roofs = rekeyed(edits.roofs);
  if (edits.members)
    out.members = Object.fromEntries(
      Object.entries(edits.members).map(([k, m]) => {
        const ids = (l?: string[]) => l && [...new Set(l.map((id) => to(id)))].sort();
        return [to(k, true), { ...m, ...(m.add && { add: ids(m.add) }), ...(m.remove && { remove: ids(m.remove) }) }];
      }),
    );
  if (edits.streets)
    out.streets = Object.fromEntries(
      Object.entries(edits.streets).map(([k, v]) => {
        const h = townHead(k);
        return [h ? to(h[0], true) + h[1] : k, v];
      }),
    );
  if (edits.wharves)
    out.wharves = Object.fromEntries(
      Object.entries(edits.wharves).map(([k, v]) => {
        const h = handWharf(k);
        return [h ? `q:h${to(h[0], true)}${h[1]}` : k, v];
      }),
    );
  if (edits.npcs)
    out.npcs = Object.fromEntries(
      Object.entries(edits.npcs).map(([k, v]) => {
        const id = v.location && to(v.location.id);
        return [k, v.location && id !== v.location.id ? { ...v, location: { ...v.location, id: id! } } : v];
      }),
    );
  if (edits.plots)
    out.plots = Object.fromEntries(
      Object.entries(edits.plots).map(([k, p]) => {
        const anchors = (p.anchors ?? []).map((a) => to(a));
        return [k, anchors.some((x, i) => x !== p.anchors[i]) ? { ...p, anchors } : p];
      }),
    );
  if (edits.created?.some((c) => c.in_building)) out.created = edits.created.map((c) => (c.in_building ? { ...c, in_building: to(c.in_building) } : c));
  if (edits.links)
    out.links = Object.fromEntries(
      Object.entries(edits.links).map(([k, l]) => {
        const [a, b] = [to(l.a.level), to(l.b.level)];
        return [k, a !== l.a.level || b !== l.b.level ? { ...l, a: { ...l.a, level: a }, b: { ...l.b, level: b } } : l];
      }),
    );
  return { edits: out, n };
}

/** What `edits` hold on settlement `id` (layout `li`, -1 for none): on its id, or on a layout-local
 * id in its layout (its buildings, districts, towers, ways down, levels and rooms; its streets
 * re-planned). Not the sites standing in it: they stay. */
export interface MadeOn {
  notes: number;
  names: number;
  npcs: number;
  plots: number;
  designs: number;
  buildings: number;
  towns: number;
  hidden: number;
  renamed: boolean;
}

export function madeOn(edits: Edits, id: string, li: number): MadeOn {
  const on = (k: string) => k === id || (li >= 0 && Number(LOCAL_ID.exec(k)?.[2] ?? -1) === li);
  const keys = (r?: object) => Object.keys(r ?? {});
  return {
    notes: keys(edits.notes).filter(on).length,
    names: keys(edits.renames).filter((k) => k !== id && on(k)).length,
    renamed: !!edits.renames?.[id],
    hidden: (edits.hidden ?? []).filter(on).length,
    npcs: Object.values(edits.npcs ?? {}).filter((n) => n.location && on(n.location.id)).length,
    plots: Object.values(edits.plots ?? {}).filter((p) => (p.anchors ?? []).some(on)).length,
    designs: keys(edits.designs).filter(on).length,
    buildings: keys(edits.buildings).filter(on).length,
    towns: li >= 0 && edits.towns?.[String(li)] ? 1 : 0,
  };
}

/** The prep worth asking about (not the place's own name or hidden mark). */
export const madeCount = (m: MadeOn) => m.notes + m.names + m.npcs + m.plots + m.designs + m.buildings + m.towns;

/** A world's layouts as the app counts them: the settlements, then the world's own sites (their
 * features, in the generator's order), then the created ones from `first` (`t0::remap` counts
 * them so too). */
export function layoutsOf(o: Overlay): { list: Feature[]; first: number } {
  const own = (f: Feature) => !f.id.startsWith('c:');
  const settlements = o.features.filter((f) => SETTLEMENT_KINDS.includes(f.kind) && own(f));
  const sites = o.features.filter((f) => SITE_KINDS.includes(f.kind) && own(f));
  return { list: [...settlements, ...sites], first: o.first_created ?? settlements.length + sites.length };
}

/** A layout-local id: the part before its layout number, the number, and what follows it. */
const LOCAL_ID = /^((?:[lrm]:)?[bdtukwy]:)(\d+)((?::.*)?)$/;

/** The layout numbers `edits` name places in (below `PARKED_LAYOUT`), ascending. */
function layoutsIn(edits: Edits): number[] {
  const out = new Set<number>();
  eachId(edits, (id) => {
    const m = LOCAL_ID.exec(id);
    if (m && Number(m[2]) < PARKED_LAYOUT) out.add(Number(m[2]));
  });
  return [...out].sort((a, b) => a - b);
}

/** A layout-local id's layout number (null: the surface, or no such id). */
export function layoutOfId(id: string): number | null {
  const m = LOCAL_ID.exec(id);
  return m ? Number(m[2]) : null;
}

/** A layout-local id with its layout number replaced. */
export function withLayout(id: string, li: number): string {
  const m = LOCAL_ID.exec(id)!;
  return `${m[1]}${li}${m[3]}`;
}

/** Where a layout's place stands in a world (world ft): its feature, or a created one's entry
 * (`edits.created`); null if there is none. */
export function layoutAt(o: Overlay, edits: Edits, li: number): [number, number] | null {
  const l = layoutsOf(o);
  const f = li < l.first ? l.list[li] : edits.created?.[li - l.first];
  return f ? [f.x, f.y] : null;
}

/** A settlement's or site's feature id, as the generator makes them (`kind:hash`). */
const PLACE_ID = /^([a-z_]{2,}):[0-9a-f]+b*$/;
const madeAnew = (id: string) => {
  const m = PLACE_ID.exec(id);
  return !!m && (SETTLEMENT_KINDS.includes(m[1]) || SITE_KINDS.includes(m[1]));
};

/**
 * Edits made with generator `from`, for a world upgraded past a generator that makes every town
 * and site anew (`crossesRenumber`): every layout-local id set aside at `PARKED_LAYOUT` and up (a
 * number for each layout: its buildings, rooms and dungeons are others now), and every
 * settlement's and site's feature id at `was:<from>:<id>` (its id may name another place now):
 * names, notes, hidden marks, where NPCs are, plot points' places. Natural features, created
 * places (`c:`), roads and regions keep theirs, and so does everything kept by world position.
 * How many entries were set aside; null if none.
 */
export function upgradeEdits(edits: Edits, from: number): { edits: Edits; n: number } | null {
  let next = PARKED_LAYOUT;
  eachId(edits, (id) => {
    const m = LOCAL_ID.exec(id);
    if (m && Number(m[2]) >= PARKED_LAYOUT) next = Math.max(next, Number(m[2]) + 1);
  });
  const to = new Map(layoutsIn(edits).map((li) => [li, next++]));
  const r = renamed(edits, (id, bare) => {
    const m = bare ? /^()(\d+)()$/.exec(id) : LOCAL_ID.exec(id);
    const t = m ? to.get(Number(m[2])) : undefined;
    if (t !== undefined) return `${m![1]}${t}${m![3]}`;
    return !bare && madeAnew(id) ? `was:${from}:${id}` : id;
  });
  return r.n ? r : null;
}

/** What a town laid out by hand needs clear round it to come back (ft), past its own reach and its neighbour's. */
const LAID_GAP = 1_000;

/** A set-aside town laid out by hand, known by its number and centre. */
const laidKey = (key: string, v: unknown) => `${key}@${(v as { origin?: unknown }).origin}`;
const laidHeads = (e: Edits) => Object.entries(e.streets ?? {}).filter(([k]) => /^\d+$/.test(k) && Number(k) >= PARKED_LAYOUT);

/** The towns laid out by hand that `e` keeps set aside (`laidKey`). */
export const laidAside = (e: Edits): string[] => laidHeads(e).map(([k, v]) => laidKey(k, v));

/** After an upgrade (`upgradeEdits`), the towns laid out by hand it set aside (`laid`: not one deleted before) come back where they were laid, with all that was made in
 * them: each is laid from its records alone. One on a settlement made by hand takes the number its layout has now; one on
 * a settlement of the old world's, which is gone, is the new world's settlement standing on its ground, if one does
 * (under that one's name), or with open ground there a settlement made by hand (its old name isn't kept in its
 * records). With anything else in the way it stays set aside. How many entries changed; null if none. */
export function restoreLaid(edits: Edits, o: Overlay, laid: ReadonlySet<string>): { edits: Edits; n: number } | null {
  const first = o.first_created;
  if (first === undefined) return null;
  const made = [...(edits.created ?? [])];
  const to = new Map<number, number>();
  const heads = laidHeads(edits).filter(([k, v]) => laid.has(laidKey(k, v)));
  for (const [key, v] of heads.sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const { origin: at, extent = 0, reach = extent, culture } = v as { origin?: [number, number]; extent?: number; reach?: number; culture?: number };
    if (!at) continue;
    let li = -1;
    const k = made.findIndex((c) => !c.removed && Math.hypot(c.x - at[0], c.y - at[1]) < 1);
    if (k >= 0) li = first + k;
    else {
      // (Not what the user put by it: that stood there before.)
      const by = o.features.filter((f) => !f.id.startsWith('c:') && (SETTLEMENT_KINDS.includes(f.kind) || SITE_KINDS.includes(f.kind)) && Math.hypot(f.x - at[0], f.y - at[1]) < reach + (SETTLEMENT_KINDS.includes(f.kind) ? holdsRadius(f) : 0) + LAID_GAP);
      if (by.length === 1 && SETTLEMENT_KINDS.includes(by[0].kind) && Math.hypot(by[0].x - at[0], by[0].y - at[1]) < Math.max(extent, 500)) li = layoutsOf(o).list.indexOf(by[0]);
      else if (!by.length) {
        li = first + made.length;
        const next = made.reduce((n, c) => Math.max(n, Number(/^c:(\d+)$/.exec(c.id)?.[1] ?? -1) + 1), made.length);
        made.push({ id: `c:${next}`, kind: 'town', x: at[0], y: at[1], name: 'Hand-laid Town', ...(culture !== undefined ? { culture } : {}) });
      }
    }
    if (li >= 0 && !edits.streets![String(li)] && ![...to.values()].includes(li)) to.set(Number(key), li);
  }
  if (!to.size) return null;
  const r = renamed({ ...edits, created: made }, (id, bare) => {
    const m = bare ? /^()(\d+)()$/.exec(id) : LOCAL_ID.exec(id);
    const t = m ? to.get(Number(m[2])) : undefined;
    return t === undefined ? id : `${m![1]}${t}${m![3]}`;
  });
  return r.n ? r : null;
}

/** After an upgrade (`upgradeEdits`), the ways down made in buildings drawn by hand, or in those of a site or settlement
 * put down by hand (a castle's, an inn's), are in them again: those stand where they did, under the number their layout has
 * now (`Created.x`, `y` of such an entrance is its building's middle). `at`: the building (`b:<layout>:<n>`) that the new
 * world has at a point, null for none. One in a building of the world's own is left aside: another may stand there now. How
 * many entries changed; null if none. */
export async function restoreHosts(edits: Edits, o: Overlay, at: (x: number, y: number) => Promise<string | null>): Promise<{ edits: Edits; n: number } | null> {
  const first = o.first_created;
  if (first === undefined) return null;
  const all = edits.created ?? [];
  let n = 0;
  const rehost = async (c: Created): Promise<Created> => {
    if (!c.in_building || (layoutOfId(c.in_building) ?? 0) < PARKED_LAYOUT) return c;
    let [best, off] = [-1, 5];
    all.forEach((b, k) => {
      if (b.kind !== 'building' || b.removed || !b.poly?.length) return;
      const m = middleOf(b.poly);
      const d = Math.min(Math.hypot(m[0] - c.x, m[1] - c.y), Math.hypot(b.x - c.x, b.y - c.y));
      if (d < off) [best, off] = [k, d];
    });
    const host = best >= 0 ? `b:${first + best}:0` : await at(c.x, c.y);
    if (!host || (layoutOfId(host) ?? 0) < first) return c;
    n++;
    return { ...c, in_building: host };
  };
  const created = await Promise.all(all.map(rehost));
  return n ? { edits: { ...edits, created }, n } : null;
}

/** How far a settlement or site drawn in the sketch may stand from where it was drawn (ft). */
const PIN_REACH = 5280;

/** After an upgrade (`upgradeEdits`), the settlements and sites drawn in the sketch (`strokes`'
 * pins and sites) take back what was made on them: they stand where they were drawn in both
 * generators, so an id of one that the upgraded world has again (`after`, within a mile of a pin
 * or site drawn) is the same place. How many entries came back; null if none. */
export function restorePinned(edits: Edits, after: Feature[], strokes: Stroke[]): { edits: Edits; n: number } | null {
  const drawn = strokes.filter((s) => (s.tool === 'pin' || s.tool === 'site') && s.pts.length).map((s) => s.pts[0]);
  if (!drawn.length) return null;
  const at = new Map(after.map((f) => [f.id, f]));
  const r = renamed(edits, (id, bare) => {
    const m = bare ? null : WAS_ID.exec(id);
    const f = m && at.get(m[2]);
    return f && drawn.some(([x, y]) => Math.hypot(f.x - x, f.y - y) <= PIN_REACH) ? m![2] : id;
  });
  return r.n ? r : null;
}
