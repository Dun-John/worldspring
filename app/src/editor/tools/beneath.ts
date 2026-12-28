// Sites underground beneath a building (a created `entrance` with `in_building` and `way`): which building a
// point is on, whether it can take one and why not, adding one, its way down changed, and the block on the
// building's card. The rules are mapd's (`tools/mod.rs`: `host_building`, `design_room`, `create_in_building`).
import type { Created, DesignReply, Edits, Interior, Overlay, SiteDesign } from '../../gen/protocol';
import { sentence, type BuildingHit, type Selection } from '../../ui/gazetteer';
import type { SiteChoice } from '../../ui/PlacePanel.svelte';
import { existingSite, underOf } from '../../world/world';

export type Way = 'stairs' | 'trapdoor';

/** What can lie beneath a building (an entrance's `under`). */
export const BELOW_KINDS = ['dungeon', 'crypt', 'catacombs', 'cave', 'mine', 'lava_tube'] as const;

/** What a choice in Places puts beneath a building clicked on (null: it only stands in the open; a ruin brings its own walls). */
export function belowKind(c: Pick<Created, 'kind' | 'under'>): string | null {
  return c.kind === 'ruin' ? null : underOf(c);
}

/** A footprint's middle (by area, as the generator's `geom::centroid`). */
export function middleOf(poly: [number, number][]): [number, number] {
  const o = poly[0];
  let [a, x, y] = [0, 0, 0];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const [px, py, qx, qy] = [p[0] - o[0], p[1] - o[1], q[0] - o[0], q[1] - o[1]];
    const f = px * qy - py * qx;
    [a, x, y] = [a + f, x + (px + qx) * f, y + (py + qy) * f];
  });
  if (Math.abs(a) < 2e-9) return [0, 1].map((k) => poly.reduce((s, p) => s + p[k], 0) / poly.length) as [number, number];
  return [o[0] + x / (3 * a), o[1] + y / (3 * a)];
}

/** `created` with the entrances in building `bid` moved to its new middle (mapd's `follow_middle`). */
export function followMiddle(created: Created[], bid: string, [x, y]: [number, number]): Created[] {
  return created.map((c) => (c.kind === 'entrance' && !c.removed && c.in_building === bid && Math.hypot(c.x - x, c.y - y) > 0.5 ? { ...c, x, y } : c));
}

/** The block on a building's card: the sites beneath it, and what can be added. */
export interface Below {
  /** The building (`b:<layout>:<n>`): the block starts afresh for another. */
  host: string;
  /** The entrance whose card this is (that card has its own Go down). */
  self: string | null;
  /** The building was taken away: its sites are left without it. */
  gone: boolean;
  /** Why it can take nothing, where that is known without asking (a ruin). */
  refused: string | null;
  sites: { id: string; name: string; under: string; way: Way }[];
  /** Why nothing can go beneath it (null: something can). */
  check: () => Promise<string | null>;
  onAdd: (under: string) => Promise<void>;
  onDown: (id: string) => void;
  onWay: (id: string, way: Way) => void;
  onRemove: (id: string) => void;
}

/** What it needs from the app (part of `PlacesHost`). */
export interface BeneathHost {
  readonly view: import('../../render/MapView').MapView;
  readonly edits: Edits;
  readonly overlay: Overlay | null;
  toast(text: string): number;
  applyEdits(next: Edits, change: import('../../sync/mapd').Change, author: string): void;
  drawnBuilding(id: string): Created | null;
  layoutIndexOf(id: string): number;
}

type Host = { id: string; name: string; at: [number, number] };

const RUINED = 'A ruined building has no cellar for a way down';

const LOST = 'The map could not answer: try again';

/** Whether a design's deepest cellar has a square free for one more way down: floor off its items, stairs and doorways
 * (`sitelinks::place_way` on a hand design); null: it has no cellar. */
function cellarRoom(d: SiteDesign, it: Interior): boolean | null {
  const cellars = it.levels.filter((l) => l.z < 0);
  if (!cellars.length) return null;
  const lv = cellars.reduce((a, b) => (b.z < a.z ? b : a));
  const taken = new Set<number>();
  const take = (x: number, y: number, w = 1, h = 1) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < it.nx && j < it.ny) taken.add(j * it.nx + i);
  };
  for (const f of lv.furniture) take(f.x, f.y, f.w, f.h);
  take(...(d.stairs ?? [0, 0, 1, 1]));
  for (const { a, b } of lv.doors) {
    const [x, y] = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
    take(x, y);
    take(x - (a[0] === b[0] ? 1 : 0), y - (a[1] === b[1] ? 1 : 0));
  }
  return lv.cells.some((c, k) => c >= 0 && !taken.has(k));
}

/** `way`: the way down last chosen (Places or a card), which a site added from a card takes. */
export function beneathTools(host: BeneathHost, way: { get: () => Way; set: (w: Way) => void }) {
  const gen = () => host.view.gen;
  const created = () => host.edits.created ?? [];
  const live = (id: string) => created().find((c) => c.id === id && !c.removed && c.kind === 'entrance');
  /** The live entrances in building `bid`. */
  const inside = (bid: string) => created().filter((c) => c.kind === 'entrance' && !c.removed && c.in_building === bid);

  /** The building (`b:` id) a world point is on, whatever way underground is marked over it. */
  async function buildingAt(x: number, y: number): Promise<string | null> {
    const t = (await gen().pick(x, y, 0)).find((t) => t.id && (t.kind === 'building' || t.kind === 'drawn_building'));
    if (!t?.id) return null;
    return t.id.startsWith('c:') ? `b:${host.layoutIndexOf(t.id)}:0` : t.id;
  }

  /** The building an entrance is in, by its created id or its site's (`u:<layout>:0`); null for any other. */
  function hostOf(id: string): string | null {
    const m = /^u:(\d+):/.exec(id);
    const list = created();
    // (The created sites' layouts follow on from the first one's.)
    const c = m ? (list.length ? list[Number(m[1]) - host.layoutIndexOf(list[0].id)] : undefined) : live(id);
    return c?.kind === 'entrance' && !c.removed ? (c.in_building ?? null) : null;
  }

  /** Building `bid` as the map gives it when clicked. An entrance beneath it is marked at its middle and answers there first,
   * so it is asked for past that mark (12 ft); null when it is too small for that, or gone. */
  async function hitOf(bid: string): Promise<BuildingHit | null> {
    const p = await gen().place(bid);
    if (!p) return null;
    for (const r of [0, 12.2, 14, 18, 26, 40])
      for (let k = 0; k < (r ? 16 : 1); k++) {
        const hit = await gen().query(p.x + r * Math.cos((k * Math.PI) / 8), p.y + r * Math.sin((k * Math.PI) / 8));
        if (hit?.kind === 'building' && hit.id === bid) return hit;
      }
    return null;
  }

  /** What is at a world point, a building rather than the way down marked at its middle. */
  async function queryPast(x: number, y: number) {
    const hit = await gen().query(x, y);
    const over = hit?.kind === 'building' ? hostOf(hit.id) : null;
    return over ? ((await hitOf(over)) ?? hit) : hit;
  }

  /** Whether building `bid` can take a way down: it, or why not. */
  async function canHost(bid: string): Promise<Host | { error: string }> {
    const p = await gen().place(bid);
    if (!p) return { error: 'That building is no longer there' };
    // (An unnamed one goes by its trade or kind, in small letters: "the tenement".)
    const name = !p.name ? 'This building' : /^[a-z]/.test(p.name) ? `the ${p.name}` : p.name;
    const ruined = /^ruined/i.test(p.name ?? '');
    const no = (why: string) => ({ error: ruined ? RUINED : `${name} ${why}` });
    const drawn = host.drawnBuilding(bid);
    const ruin = (drawn?.structure ?? host.edits.buildings?.[bid]?.structure) === 'ruin';
    if (ruin) return no('is a ruin: it has no cellar for a way down');
    // (With a design of its own, the building as generated says whether it can have a cellar at all.)
    const designed = !!host.edits.designs?.[bid];
    let it: Interior | null;
    if (designed) {
      const r = await gen().design(bid, undefined, { original: true });
      it = 'error' in r ? null : r.interior;
    } else it = await gen().interior(bid);
    if (!it) return no('is a ruin or an open yard: it has no cellar for a way down');
    if (!it.levels.some((l) => l.z < 0)) {
      if (drawn?.on) return no('stands on a deck over the water: it has no cellar');
      if (/tomb|mausoleum/i.test(it.function)) return no('is a tomb: it has no cellar for another way down');
      if (/watchtower|lighthouse|keeper|oil store/i.test(it.function)) return no('stands on bare rock: it has no cellar');
      return no(it.levels.length === 1 ? 'is one round room, as a yurt is: it has no cellar' : 'has no cellar for a way down');
    }
    if (designed) {
      const r: DesignReply = await gen().design(bid);
      // (One that no longer fits is set aside already: the generated cellar has room.)
      if (!('error' in r) && !r.set_aside && !r.problems.some((q) => q.blocking)) {
        const room = cellarRoom(r.design, r.interior);
        if (room === null) return no('has rooms drawn by hand with no cellar level: add one in Rooms, then try again');
        if (!room) return no('has rooms drawn by hand with no free square in the cellar: clear one in Rooms, then try again');
      }
    }
    return { id: bid, name, at: [p.x, p.y] };
  }

  /** The site of this kind already beneath building `bid`: one per kind in a building. */
  const already = (bid: string, under: string) => inside(bid).find((c) => underOf(c) === under);

  /** A name for a site beneath `h`, as the generator names one there. (It names an entrance only where one may stand in the
   * open: a dungeon's, crypt's or catacombs' name comes with the land check, which looks at no buildings; a cave's, mine's or
   * lava tube's from the nearest open spot found.) */
  async function nameFor(under: string, id: string, h: Host): Promise<string> {
    if (['dungeon', 'crypt', 'catacombs'].includes(under)) {
      const r = await gen().spot('settlement', under, id, ...h.at);
      if (r && !('error' in r)) return r.name;
    } else
      for (const d of [60, 140, 260])
        for (let k = 0; k < 6; k++) {
          const r = await gen().spot('entrance', under, id, h.at[0] + d * Math.cos((k * Math.PI) / 3), h.at[1] + d * Math.sin((k * Math.PI) / 3));
          if (r && !('error' in r)) return r.name;
        }
    return `Beneath ${h.name}`;
  }

  /** Put `c` beneath building `bid`: the new site and the building's name, else null (said why). */
  async function addBelow(c: SiteChoice, bid: string, way: Way): Promise<{ site: Created; at: string } | null> {
    const under = belowKind(c);
    if (!under) return null;
    const taken = (name: string) => {
      const old = already(bid, under);
      if (old) host.toast(`${old.name} is already beneath ${name}: a building has one ${under.replace(/_/g, ' ')} at most`);
      return !!old;
    };
    const h = await canHost(bid);
    if ('error' in h) return (host.toast(sentence(h.error)), null);
    if (taken(h.name)) return null;
    const name = c.name ?? (await nameFor(under, `c:${created().length}`, h));
    // (Numbered as it is added, and looked for again: another may have come in meanwhile.)
    if (taken(h.name)) return null;
    const { size, levels, theme } = c;
    const site: Created = { id: `c:${created().length}`, kind: 'entrance', under, ...(size && { size }), ...(levels && { levels }), ...(theme && { theme }), in_building: bid, way, x: h.at[0], y: h.at[1], name };
    if (existingSite(host.edits, site, h.at)) return null;
    host.applyEdits({ ...host.edits, created: [...created(), site] }, { tool: 'create_feature', id: site.id, kind: under.replace(/_/g, ' '), name }, 'user');
    return { site, at: h.name };
  }

  /** An entry of `created` changed. */
  const changed = (id: string, to: Partial<Created>, tool: string) =>
    host.applyEdits({ ...host.edits, created: created().map((c) => (c.id === id ? { ...c, ...to } : c)) }, { tool, id }, 'user');

  /** The block for the building selected, or the building an entrance selected is in; null for anything else. `changes`: false while playing
   * (what is there, nothing to add). */
  function belowCard(sel: Selection, changes: boolean): Below | null {
    const id = sel.kind === 'feature' ? sel.feature.id : sel.kind === 'building' ? sel.hit.id : '';
    const bid = /^b:\d+:\d+$/.test(id) ? id : hostOf(id);
    if (!bid) return null;
    const sites = inside(bid).map((c) => ({ id: c.id, name: host.edits.renames?.[c.id] ?? c.name, under: underOf(c) ?? 'dungeon', way: c.way === 'trapdoor' ? ('trapdoor' as const) : ('stairs' as const) }));
    if (!changes && !sites.length) return null;
    // (The created site whose layout the building is: a building drawn by hand, or a site's.)
    const list = created();
    const own = list.length ? list[Number(bid.split(':')[1]) - host.layoutIndexOf(list[0].id)] : undefined;
    const gone = !!own?.removed || !!host.edits.buildings?.[bid]?.removed;
    const structure = own && host.drawnBuilding(bid) ? own.structure : host.edits.buildings?.[bid]?.structure;
    const ruin = structure === 'ruin' || (sel.kind === 'building' && sel.hit.id === bid && /^ruined/i.test(sel.hit.function));
    return {
      host: bid,
      self: sel.kind === 'feature' && live(id) ? id : null,
      gone,
      refused: ruin ? RUINED : null,
      sites,
      check: async () => {
        const h = await canHost(bid);
        return 'error' in h ? sentence(h.error) : null;
      },
      onAdd: async (under) => void (await addBelow({ kind: 'entrance', under }, bid, way.get())),
      onDown: (cid) => {
        const li = host.layoutIndexOf(cid);
        if (li >= 0) void host.view.enterBuilding(`u:${li}:0`);
      },
      onWay: (cid, w) => {
        way.set(w);
        if (live(cid)) changed(cid, { way: w }, 'update_feature');
      },
      onRemove: (cid) => live(cid) && changed(cid, { removed: true }, 'delete_feature'),
    };
  }

  /** What the pointer is over, in words, while a site of kind `under` is being placed (null: open ground). */
  async function said(under: string, label: string, x: number, y: number, seen: Map<string, string>): Promise<string | null> {
    const bid = await buildingAt(x, y);
    if (!bid) return null;
    let s = seen.get(bid);
    if (s === undefined) {
      const h = await canHost(bid);
      const old = already(bid, under);
      s = 'error' in h ? sentence(h.error) : old ? `${old.name} is already beneath ${h.name}` : `Click to put the ${label} beneath ${h.name}`;
      seen.set(bid, s);
    }
    return s;
  }

  return { buildingAt, hostOf, hitOf, queryPast, addBelow, belowCard, said };
}
