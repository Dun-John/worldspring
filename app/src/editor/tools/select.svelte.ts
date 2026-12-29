// Edit › Build › Select: click what is on the map. A town, place, district or building opens its own
// card, as a click outside Edit does; anything else is listed here (the top one open, with Delete
// where a delete exists and Change opening the tool that made it). Or drag a box (Shift:
// a lasso) to list what is inside, counted by kind, and delete all that can be. Each delete is
// one undo step (`withoutThings` puts the existing deletes together). App keeps `syncTool()`.
import type { BuildingEdit, Created, Edits, Thing } from '../../gen/protocol';
import type { Pt } from '../build';
import { KIND_WORDS, SelectTool, countOf, fenceIds, inArea, keyOf, ringOf, roadIds, underFirst, withCutOver, withFence, withoutThings } from '../select';
import { sentence, type BuildingHit } from '../../ui/gazetteer';

/** What the Select tool needs from the app. */
export interface SelectApp {
  readonly view: import('../../render/MapView').MapView;
  readonly edits: Edits;
  readonly build: import('./build.svelte').BuildTools;
  nameOf(id: string): string;
  /** A settlement's or place's card opened (false: it is not on the map). */
  showFeature(id: string): boolean;
  toast(text: string, undo?: () => void, more?: Pick<import('../../ui/Toasts.svelte').Toast, 'action' | 'sticky' | 'ms'>): number;
  applyEdits(next: Edits, change: import('../../sync/mapd').Change, author: string, opts?: { record?: boolean; send?: boolean; quiet?: boolean }): void;
  go(to: import('../../ui/shell/layout.svelte').Section | null, tab?: string): void;
  /** The settlements and places a thing can join (by layout index; `place`: a place made by pushing buildings out). */
  townChoices(): TownChoice[];
  /** Open an Edit tool; Change opened one (its Done goes
   * back to Select); `t`'s town opened in Streets with `t` chosen; `t`'s info card. */
  openTool?(key: import('../../ui/shell/editTools').ToolKey): boolean;
  changedFrom?(): void;
  openTown?(t: Thing): void;
  info?(t: Thing): void;
  /** Whether `t` has a card `info` can show (only what has none of its own opened by the click). */
  hasInfo?(t: Thing): boolean;
  /** `t`'s own card opened (false: it has none to show); shut; whether it is the one open. */
  openCard(t: Thing): Promise<boolean>;
  closeCard(): void;
  cardOn(t: Thing): boolean;
  /** What the card that is open is of, whoever opened it (null: none). */
  cardThing(): Thing | null;
  /** The town or place whose label is at `p`, or (`far`: too far out to pick single things) that is there. */
  placeAt(p: Pt, far: boolean): Promise<Thing | null>;
  /** Whether a settlement's card has a Delete (one added to the world by hand). */
  deletesFromCard(id: string): boolean;
  /** A sewer pocket's card (Rooms, with the view on it). */
  editPocket?(t: Thing): void;
}

/** What `gen.reach` says of a thing: the towns within `OFFER_FT` of it (layout, gap ft) and why a generated building may not leave its town. */
export interface Reach {
  towns: [number, number][];
  push: string | null;
}

export interface TownChoice {
  id: string;
  name: string;
  layout: number;
  place: boolean;
}

/** Towns whose edge is this close to a thing (ft) are offered when it joins (`gen.reach` measures it). */
const OFFER_FT = 800;

/** A click asks `pick` this far round it (screen px), but never over `MAX_PICK_FT`. */
const PICK_PX = 8;
const MAX_PICK_FT = 60;
/** Kinds with a card of their own (the place card): opened by a click, so not repeated in Select's. */
const CARDS = new Set<Thing['kind']>(['settlement', 'site', 'district', 'building', 'drawn_building', 'castle', 'wall']);
/** The widest area asked over (ft from its middle to its corners). */
const MAX_AREA_FT = 6000;

export function selectTools(host: SelectApp) {
  /** What a click found (topmost first), or what an area holds. */
  let things = $state.raw<Thing[]>([]);
  /** The one open in the card (a click's list). */
  let open = $state(0);
  /** Where the click was, and how far round it was asked. */
  let at = $state<{ p: Pt; r: number; far: boolean; mark: Thing | null } | null>(null);
  /** A thing whose own card could not be shown (`keyOf`): Select's shows it. */
  let plain = $state<string | null>(null);
  /** The area dragged. */
  let area = $state<Pt[] | null>(null);
  /** A drag draws a lasso (else a box). */
  let lasso = $state(false);
  let busy = $state(false);
  /** One plain line on what the last Join or Leave did not do. */
  let notice = $state('');
  /** Towns to choose from for a Join (when several are in reach). */
  let choosing = $state.raw<{ list: Thing[]; options: TownChoice[] } | null>(null);
  /** What the generator says each chosen thing could join and whether it may leave its town (by id). */
  let reach = $state.raw<Record<string, Reach>>({});
  let reachSeq = 0;
  let changing = 0;
  let armed: SelectTool | null = null;
  let seq = 0;
  /** plain Select, or Join or leave a town (only what can join listed: the panel's part, 8b-1b). */
  let purpose = $state<'all' | 'members'>('all');

  const ftPerPx = () => 1 / host.view.cam.ppf;

  /** Ask which towns each chosen thing that can be part of one could join (Join's offers, Leave's reasons). */
  function loadReach(found: Thing[]) {
    const ids = found.filter((t) => t.id && (t.id.startsWith('c:') || t.id.startsWith('b:')) && (t.kind === 'building' || t.kind === 'drawn_building' || t.kind === 'castle' || t.kind === 'plot' || t.kind === 'wall')).map((t) => t.id as string).slice(0, 300);
    const s = ++reachSeq;
    if (!ids.length) return void (reach = {});
    void host.view.gen.reach(ids, OFFER_FT).then((r) => {
      if (s === reachSeq) reach = r ?? {};
    });
  }

  function arm(): SelectTool {
    armed ??= new SelectTool({
      ftPerPx,
      clicked: (p) => void click(p),
      drawn: (poly) => void drag(poly),
      shown: () => (area ? shown.slice(0, 300) : shown[open] ? [shown[open]] : []).map((t) => t.bbox),
      area: () => area,
      lasso: () => lasso,
    });
    return armed;
  }

  const unique = (list: Thing[]) => {
    const seen = new Set<string>();
    return list.filter((t) => !seen.has(keyOf(t)) && !!seen.add(keyOf(t)));
  };

  /** The pocket whose squares hold a point, in the sewers' section there (none above ground). */
  async function pocketAt(p: Pt): Promise<Thing[]> {
    const sw = host.view.sewers;
    if (!sw) return [];
    const [sx, sy] = [Math.floor(p[0] / 480), Math.floor(p[1] / 480)];
    const info = await host.view.gen.pocket(sw.id(sx, sy));
    if ('error' in info || info.kind === 'none' || !info.box || !info.placed) return [];
    const b = info.box;
    if (p[0] < b[0] || p[0] > b[2] || p[1] < b[1] || p[1] > b[3]) return [];
    return [{ kind: 'pocket', id: info.id, name: info.name ?? null, town: null, removable: false, bbox: b }];
  }

  /** Whether `t` is shown in its own card, not Select's. (Join or leave a town lists all in its own.) */
  const carded = (t: Thing) => purpose === 'all' && CARDS.has(t.kind) && keyOf(t) !== plain;

  /** The open thing's own card shown, or (it has none) the last one shut. */
  async function showCard() {
    if (purpose !== 'all') return;
    const t = area ? undefined : shown[open];
    if (!t || !carded(t)) return host.closeCard();
    if (await host.openCard(t)) return;
    if (area || shown[open] !== t) return;
    plain = keyOf(t);
    host.closeCard();
  }

  /** `found` with the place whose label was clicked first. */
  const withMark = (found: Thing[], mark: Thing | null) => (mark ? [found.find((t) => t.id === mark.id) ?? mark, ...found.filter((t) => t.id !== mark.id)] : found);

  async function click(p: Pt) {
    const r = PICK_PX * ftPerPx();
    const far = r > MAX_PICK_FT;
    const s = ++seq;
    const mark = purpose === 'all' ? await host.placeAt(p, far) : null;
    if (s !== seq) return;
    if (far && !mark) return void host.toast('Zoom in to select');
    // (Down in a city's sewers, a click on a pocket's rooms names it first: Edit pocket opens its card.)
    const pocket = far ? [] : await pocketAt(p);
    const found = withMark(far ? [] : [...pocket, ...underFirst(unique(await host.view.gen.pick(p[0], p[1], r)), p, r)], mark);
    if (s !== seq) return;
    notice = '';
    choosing = null;
    plain = null;
    area = null;
    at = { p, r, far, mark };
    things = found;
    open = 0;
    loadReach(found);
    void showCard();
  }

  async function drag(poly: Pt[]) {
    const ring = ringOf(poly);
    if (ring.r > MAX_AREA_FT) return host.toast('Zoom in to choose over a smaller area');
    const s = ++seq;
    area = poly;
    at = null;
    const found = inArea(unique(await host.view.gen.pick(ring.at[0], ring.at[1], ring.r)), poly);
    if (s !== seq) return;
    notice = '';
    choosing = null;
    things = found;
    open = 0;
    loadReach(found);
    void showCard();
  }

  /** The edits changed (here, by undo, by an agent): what is listed is asked for again. */
  function refresh() {
    if (!armed) return;
    if (at) {
      const { p, r, far, mark } = at;
      const key = shown[open] ? keyOf(shown[open]) : null;
      const s = ++seq;
      void (far ? Promise.resolve([]) : host.view.gen.pick(p[0], p[1], r)).then((found) => {
        if (s !== seq) return;
        // (A place clicked by its label stays while its card does.)
        things = withMark(underFirst(unique(found), p, r), mark && host.cardOn(mark) ? mark : null);
        const k = shown.findIndex((t) => keyOf(t) === key);
        // (The one open is gone, and what lay under it has a card of its own that is not open: nothing is chosen.)
        if (k < 0 && shown[0] && carded(shown[0])) return void clear();
        open = Math.max(0, k);
        loadReach(things);
      });
    } else if (area) {
      const poly = area;
      const ring = ringOf(poly);
      const s = ++seq;
      void host.view.gen.pick(ring.at[0], ring.at[1], ring.r).then((found) => {
        if (s !== seq) return;
        things = inArea(unique(found), poly);
        loadReach(things);
      });
    }
  }

  /** Nothing chosen any more (true if something was). */
  function clear(): boolean {
    const had = !!at || !!area || things.length > 0;
    seq++;
    reachSeq++;
    reach = {};
    things = [];
    plain = null;
    at = null;
    area = null;
    open = 0;
    notice = '';
    choosing = null;
    return had;
  }

  /** Escape: nothing chosen any more, its card shut with it. */
  function escape(): boolean {
    const had = clear();
    if (had && purpose === 'all') host.closeCard();
    return had;
  }

  /** The change's words for the history: a lone thing's as its own tool says it. */
  function changeOf(list: Thing[]): import('../../sync/mapd').Change {
    if (list.length > 1) return { tool: 'delete_selected', count: list.length, ids: list.map((t) => t.id) };
    const t = list[0];
    const id = t.id as string;
    if (/^(rd|mt|tr|pp):/.test(id)) return { tool: 'remove_roads', ids: [id] };
    if (/^(fr|fh|f|fg):/.test(id)) return { tool: 'remove_fences', ids: [id] };
    switch (t.kind) {
      case 'building':
        return { tool: 'remove_buildings', removed: [id], count: 1, name: t.name ?? 'a building' };
      case 'drawn_road':
        return { tool: 'remove_paths', ids: [id] };
      case 'water':
        return { tool: 'delete_water', ids: [id] };
      case 'crossing':
        return { tool: 'remove_crossings', ids: [id], kind: host.edits.crossings?.[id]?.kind };
      case 'street':
      case 'lane':
        if (id.startsWith('ts:')) return { tool: 'remove_town_street', id };
        return { tool: 'delete_feature', id };
      case 'harbour':
        return { tool: 'remove_wharves', ids: [id], kind: host.edits.wharves?.[id]?.kind };
      default:
        return { tool: 'delete_feature', id };
    }
  }

  /** Take `list` away (those that can be), as one undo step. */
  /** Why Del does not take `t` away. */
  function whyNot(t: Thing): string {
    const name = t.name ?? `That ${KIND_WORDS[t.kind][0]}`;
    if (t.kind === 'settlement' && t.id && host.deletesFromCard(t.id)) return `${name} is deleted from the ⋯ menu of its card: the world is made again without it`;
    if (t.kind === 'settlement' || t.kind === 'site') return `${name} came with the world and can’t be deleted: hide its name from the ⋯ menu of its card`;
    if (t.kind === 'district') return `${name} is a part of its town and can’t be deleted: in Streets its areas can go to another district`;
    return `${name} can’t be deleted`;
  }

  /** Delete with only a card open (opened before Select was): what it shows is taken away, or why not. */
  async function removeCarded(c: Thing) {
    const [x0, y0, x1, y1] = c.bbox;
    const found = await host.view.gen.pick((x0 + x1) / 2, (y0 + y1) / 2, Math.min(MAX_PICK_FT, PICK_PX * ftPerPx()));
    if (!host.cardOn(c)) return;
    const t = found.find((f) => f.id && host.cardOn(f)) ?? c;
    if (!t.removable || !t.id) return host.toast(whyNot(t));
    await remove([t]);
  }

  async function remove(list: Thing[]) {
    const can = list.filter((t) => t.removable && t.id);
    if (!can.length || busy) return;
    busy = true;
    try {
      const gen: Record<string, BuildingEdit> = {};
      const ids = can.filter((t) => t.kind === 'building').map((t) => t.id as string);
      const answers = ids.length ? ((await host.view.gen.buildingEdits(ids, { remove: true })) ?? []) : [];
      answers.forEach((r, k) => {
        if (r && 'edit' in r && r.edit) gen[ids[k]] = r.edit;
      });
      // Roads, streets and paths: the generator says what comes off (and the towns' streets that lead there).
      const rids = roadIds(can);
      const cut = rids.length ? await host.view.gen.roadCut(rids) : null;
      if (cut && 'error' in cut) return void host.toast(sentence(cut.error));
      const cutOk = !!cut && cut.done.length > 0;
      const done = new Set(cut && cutOk ? cut.done : []);
      // Fences, hedges and walls (and gaps cut in them), by the same kind of answer.
      const fids = fenceIds(can);
      const fcut = fids.length ? await host.view.gen.fenceChange({ ids: fids, op: 'remove' }) : null;
      if (fcut && 'error' in fcut) return void host.toast(sentence(fcut.error));
      const fenceOk = !!fcut && fcut.done.length > 0;
      const fdone = new Set(fcut && fenceOk ? fcut.done : []);
      const kept = can.filter((t) => (t.kind !== 'building' || t.id! in gen) && (!rids.includes(t.id!) || done.has(t.id!)) && (!fids.includes(t.id!) || fdone.has(t.id!)));
      if (!kept.length) return void host.toast([...(cut?.refused ?? []), ...(fcut?.refused ?? [])].length ? `Not deleted: ${[...(cut?.refused ?? []), ...(fcut?.refused ?? [])].map((r) => r.why).join('; ')}` : 'The map could not answer: try again');
      const before = host.edits;
      // (The cut goes in first: its town edits come from `before` and hold only the removals; the street
      // removals of `withoutThings` are then made on top of them.)
      let { next, towns } = withoutThings(before, kept, gen);
      if (cut && cutOk) next = withCutOver(before, next, cut);
      if (fcut && fenceOk) next = withFence(next, fcut);
      if (towns) {
        const r = await host.view.gen.setAside($state.snapshot(before.created ?? []) as Created[], $state.snapshot(next) as Edits);
        if (r && !('error' in r)) next = r.edits;
      }
      if (host.edits !== before) return void host.toast('The map changed meanwhile: try again');
      if (cut && cutOk) for (const k of Object.keys(cut.towns)) host.view.hintTown(k, cut.towns[k], cut.rects);
      const change = changeOf(kept);
      if (cut && cutOk && cut.also.length) change.also = cut.also.length;
      if (list.length > 1 && fids.length) change.fences = fids.length;
      host.applyEdits(next, change, 'user');
      // What was taken away is no longer listed (or outlined on the map).
      const gone = new Set<string>([...kept.map((t) => t.id as string), ...(cut && cutOk ? [...cut.done, ...cut.also] : [])]);
      const refusedAll = [...(cut?.refused ?? []), ...(fcut?.refused ?? [])];
      things = things.filter((t) => !t.id || !gone.has(t.id));
      open = Math.min(open, Math.max(0, shown.length - 1));
      notice = refusedAll.length ? `Not deleted (${refusedAll.length}): ${refusedAll.map((r) => r.why).filter((w, i, a) => a.indexOf(w) === i).join('; ')}` : '';
      if (notice) host.toast(notice);
      // (A click's thing deleted: its card goes, and what lay under it is not chosen in its place
      // unless this card can show it.)
      if (!area && purpose === 'all') {
        host.closeCard();
        if (shown[open] && carded(shown[open])) clear();
      }
    } finally {
      busy = false;
    }
  }

  /** The tool that made `t` opened, with it chosen where that tool can choose one (Its
   * Done comes back here). */
  async function change(t: Thing) {
    if (host.openTool) {
      const id = t.id;
      switch (t.kind) {
        case 'plot':
          if (id) host.build.editPlot(id);
          return void host.changedFrom?.();
        case 'district':
        case 'street':
          return void host.openTown?.(t);
        case 'settlement':
        case 'site':
          if (!host.openTool('places')) return;
          if (id) host.showFeature(id);
          return;
      }
      const p = change0(t);
      host.changedFrom?.();
      return p;
    }
    return change0(t);
  }

  async function change0(t: Thing) {
    const B = host.build;
    const id = t.id;
    switch (t.kind) {
      case 'drawn_building':
        B.setBuildMode('building');
        if (id) B.editBuilding(id);
        return;
      case 'castle':
      case 'wall':
        if (id) B.editWorks(id);
        return;
      case 'plot':
        return B.setBuildMode('lasso');
      case 'building': {
        B.setBuildMode('building');
        const [x0, y0, x1, y1] = t.bbox;
        const token = ++changing;
        const hit = await host.view.gen.query((x0 + x1) / 2, (y0 + y1) / 2);
        // (Still wanted: nothing else asked for meanwhile, and Build still on Building.)
        if (token === changing && B.buildMode === 'building' && hit?.kind === 'building' && hit.id === id) void B.editGenerated(hit as BuildingHit);
        return;
      }
      case 'fence':
      case 'drawn_fence':
        B.setBuildMode('fence');
        B.fences.fence = { ...B.fences.fence, mode: 'gate' };
        return;
      case 'drawn_road':
        B.setBuildMode('road');
        B.roadPicked = id;
        return;
      case 'water':
        B.setBuildMode(id && host.edits.waters?.[id]?.kind === 'lava' ? 'lava' : 'water');
        B.waterPicked = id;
        return;
      case 'crossing':
        B.setBuildMode('crossing');
        if (id) B.pickCrossing(id);
        return;
      case 'harbour':
        B.setBuildMode('harbour');
        B.harbourPicked = id;
        return;
      case 'settlement':
      case 'site':
        host.go('edit', 'sites');
        if (id) host.showFeature(id);
        return;
      case 'district':
      case 'street':
        return host.go('edit', 'town');
    }
  }

  /** Whether `t` has a tool to change it in. */
  const changeable = (t: Thing) => !['road', 'lane', 'path', 'fence', 'drawn_fence', 'fence_gap', 'entrance', 'tower', 'pocket'].includes(t.kind);
  /** Whether `t` is a fence or hedge the card can give another kind or a gate (not a gap, not where it is not removable). */
  const fenced = (t: Thing) => (t.kind === 'fence' || t.kind === 'drawn_fence') && t.removable && !!t.id;
  /** Whether `t`'s kind can be changed (a generated garden wall keeps its own). */
  const kindable = (t: Thing) => fenced(t) && t.fence !== 'garden_wall';
  /** The fence `t` made another kind. */
  const setKind = (t: Thing, kind: import('../../gen/protocol').FenceKind) => (t.id ? host.build.fences.change([t.id], kind).then((out) => {
    if (out?.done.length) things = things.filter((x) => x.id !== t.id);
  }) : undefined);

  /** Join or leave a town lists only what can be part of one. */
  const shown = $derived(purpose === 'members' ? things.filter((t) => memberable(t)) : things);

  /** What an area holds, counted by kind (in pick's order). */
  const counts = $derived.by(() => {
    if (!area) return [];
    const by = new Map<Thing['kind'], { n: number; can: number }>();
    for (const t of shown) {
      const c = by.get(t.kind) ?? { n: 0, can: 0 };
      c.n++;
      if (t.removable && t.id) c.can++;
      by.set(t.kind, c);
    }
    return [...by].map(([kind, c]) => ({ kind, n: c.n, can: c.can, words: countOf(kind, c.n) }));
  });

  /** What can be part of a town: things drawn by hand (not a town or place itself) and generated buildings (`b:`). */
  const drawn = (t: Thing) => !!t.id && ['drawn_building', 'castle', 'plot', 'wall'].includes(t.kind) && t.id.startsWith('c:');
  /** A generated building is only moved between places and its town (it can be pushed out of its own). */
  const generated = (t: Thing) => !!t.id && t.kind === 'building' && t.id.startsWith('b:');
  const memberable = (t: Thing) => drawn(t) || generated(t);
  const inTown = (t: Thing) => (t.town && t.town !== t.id ? host.townChoices().find((c) => c.id === t.town) : undefined);
  /** The towns `t` could join: those within reach, nearest first, but the one it is in; generated buildings only move to places or back. */
  function options(t: Thing): TownChoice[] {
    const r = t.id ? reach[t.id] : undefined;
    if (!r) return [];
    const all = host.townChoices();
    return r.towns.map(([layout]) => all.find((c) => c.layout === layout)).filter((c): c is TownChoice => !!c && c.id !== t.town);
  }
  /** Whether Join is on offer for `t`: it has a town in reach it is not in. */
  const joinable = (t: Thing) => memberable(t) && options(t).length > 0 && (drawn(t) || !!inTown(t)?.place);
  /** Why `t` cannot leave its town, if it cannot (a generated building the generator would refuse). */
  const leaveBlock = (t: Thing): string | null => (generated(t) && !inTown(t)?.place ? (t.id ? reach[t.id]?.push ?? null : null) : null);
  /** Whether `t` is in a town now (so it can leave it): a drawn thing in one, a generated building in its own (pushed out) or out in a place (back). */
  const leavable = (t: Thing) => memberable(t) && !!inTown(t);

  /** The card's line on whose part a thing is: "Part of X · within N ft", "· by hand", or "Not part of a town"; null where it does not apply. */
  function partOf(t: Thing): string | null {
    if (!memberable(t)) return null;
    if (!t.town || t.town === t.id) return 'Not part of a town';
    const name = host.nameOf(t.town);
    if (t.why === 'hand') return `Part of ${name} · by hand`;
    if (t.why === 'gap' && t.gap_ft !== undefined) {
      const ft = Math.round(t.gap_ft).toLocaleString('en-US');
      return t.gap_ft < 1 ? `Part of ${name}` : `Part of ${name} · ${ft} ft from its edge or from a member`;
    }
    return `Part of ${name}`;
  }


  /** Make `town`'s members `add`ed or `remove`d (ids), as one undo step; says plainly what was not done. */
  async function setMembers(town: TownChoice | { layout: number; name: string }, ids: string[], join: boolean, note = '') {
    if (!ids.length || busy) return;
    busy = true;
    notice = note;
    choosing = null;
    try {
      const before = host.edits;
      const r = await host.view.gen.members(town.layout, join ? ids : [], join ? [] : ids);
      if (!r) return void (notice = 'The map could not answer: try again');
      if ('error' in r) return void (notice = sentence(r.error));
      const members = { ...(before.members ?? {}) };
      for (const [k, v] of Object.entries(r.members)) {
        if (!v.add?.length && !v.remove?.length) delete members[k];
        else members[k] = v;
      }
      const done = ids.length - r.refused.length;
      if (r.refused.length) notice = (note ? `${note}. ` : '') + (r.refused.length === 1 ? r.refused[0].why : `${r.refused.length} left as they were: ${r.refused[0].why}`);
      if (host.edits !== before) return void (notice = 'The map changed meanwhile: try again');
      if (done <= 0 || (!Object.keys(r.members).length && !r.created.length)) return;
      const next: Edits = { ...before, members, created: r.created.length ? [...(before.created ?? []), ...(r.created as Created[])] : before.created };
      if (!Object.keys(members).length) delete next.members;
      host.applyEdits(next, { tool: 'set_town_members', join, count: done, town: town.name, ids }, 'user');
    } finally {
      busy = false;
    }
  }

  /** Put `list` (those that can) into a town: the nearest, or one of those in reach picked from a short list. */
  function join(list: Thing[], pick?: TownChoice) {
    const can = list.filter(joinable);
    if (!can.length || busy) return;
    if (!pick) {
      const opts = options(can[0]);
      if (opts.length > 1) return void (choosing = { list: can, options: opts });
      pick = opts[0];
    }
    const to = pick;
    const ids = can.filter((t) => t.town !== to.id).map((t) => t.id as string);
    void setMembers(to, ids, true);
  }

  /** Take `list` (those in a town) out of it: those of the first one's town, or a lone place for a generated building. */
  function leave(list: Thing[]) {
    const can = list.filter((t) => leavable(t) && !leaveBlock(t));
    if (!can.length || busy) return;
    const town = can[0].town!;
    const same = can.filter((t) => t.town === town);
    const c = host.townChoices().find((x) => x.id === town)!;
    const note = same.length < can.length ? `Only those in ${c.name} left now: ${can.length - same.length} more are in other towns` : '';
    void setMembers(c, same.map((t) => t.id as string), false, note);
  }

  return {
    arm,
    memberable,
    joinable,
    leavable,
    leaveBlock,
    partOf,
    join,
    leave,
    get notice() {
      return notice;
    },
    get choosing() {
      return choosing;
    },
    cancelChoice() {
      choosing = null;
    },
    get tool() {
      return armed;
    },
    get purpose() {
      return purpose;
    },
    set purpose(v) {
      if (v !== purpose) clear();
      purpose = v;
    },
    disarm() {
      clear();
      armed = null;
    },
    get things() {
      return shown;
    },
    get open() {
      return open;
    },
    set open(v) {
      open = v;
      void showCard();
    },
    carded,
    get area() {
      return area;
    },
    get lasso() {
      return lasso;
    },
    set lasso(v) {
      lasso = v;
    },
    get busy() {
      return busy;
    },
    get counts() {
      return counts;
    },
    refresh,
    clear,
    escape,
    remove,
    /** The thing open in a click's card taken away, or why it can't be said (false: Select is not at work). */
    removeOpen(): boolean {
      if (!armed) return false;
      const say = (text: string) => (host.toast(text), true);
      if (area) return say(shown.length ? 'Use the panel’s Delete for what is in the area' : 'Nothing is selected to delete');
      const t = shown[open];
      // (Only what is in sight: its own card may be shut, or on another place.)
      if (!t || (carded(t) && !host.cardOn(t))) {
        const c = host.cardThing();
        if (c) return void removeCarded(c), true;
        return say('Nothing is selected to delete: click it on the map first');
      }
      if (!t.removable || !t.id) return say(whyNot(t));
      void remove([t]);
      return true;
    },
    change,
    changeable,
    fenced,
    kindable,
    setKind,
    /** The area's things of one kind taken away (those that can be), as one step (Select's per-kind Delete). */
    removeKind: (kind: Thing['kind']) => void remove(shown.filter((t) => t.kind === kind)),
    /** The card's extra links (Select's Info and Change). */
    get links() {
      return { info: host.info, hasInfo: host.hasInfo, editPocket: host.editPocket };
    },
    townName: (t: Thing) => (t.town && t.town !== t.id ? host.nameOf(t.town) : null),
  };
}

export type SelectTools = ReturnType<typeof selectTools>;
