// Main-thread handle to the coordinator worker.
import type { Climate } from '../render/weather/model';
import type { PreparedChunk } from './battlePrep';
import { EDIT_FIELDS } from '../sync/ops';
import type { UnderResult } from '../ui/gazetteer';

/** Most entries of a field sent as a patch; beyond, the whole field. */
const PATCH_MAX = 2000;
import type { RoadCut, RemovedRoad, FenceCut, ChangedFences, Ask, Removal, StampAsk, StampAnswer, RowAsk, RowAnswer, CultureChange, PlanningNow, PlanningChange, PatternNow, PatternChange, SignatureNow, SignatureChange, Crossing, Plateau, Wharf, BuildingEdit, PieceEdit, BuildingFuncs, Created, DesignReply, PocketInfo, EditsPatch, DistrictLabel, TownStandin, Edits, Interior, MadeSettlement, SettlementFacts, NamedPlaces, SiteDesign, UnderCatalog, FromCoordinator, NameEntry, Parents, MembersChange, GenStats, Geom, Hit, Thing, Overlay, PlaceInfo, Rect, Remade, RemakeInput, TileMsg, ToCoordinator, TownEdit, TownPlan, TownReport, TownRequest, StreetChange, StreetPlan, StreetReport, StreetRequest, WantTile, WorldFile, GenIslet, GenFall, GreatTree } from './protocol';

export interface Ready {
  geom: Geom;
  t0Ms: number;
  overlay: Overlay;
  /** Battlemap object kinds with 5e tactical data, indexed by kind id - 1. */
  catalog: KindInfo[];
}

export interface KindInfo {
  id: number;
  name: string;
  radius: number;
  blocks_move: boolean;
  blocks_sight: boolean;
  cover: number;
  difficult: boolean;
  height_ft: number;
  hazard: { name: string; effect: string } | null;
  feature: boolean;
}

export class GenClient {
  /** `epoch`: the last edits (`setEdits`) the tile was made with. */
  onTile: (t: TileMsg, epoch: number) => void = () => {};
  onStats: (s: GenStats) => void = () => {};
  onError: (message: string) => void = (m) => console.error('[gen]', m);
  onProgress: (stage: string, frac: number) => void = () => {};
  onBattlemap: (level: number, x: number, y: number, chunk: PreparedChunk, epoch: number) => void = () => {};
  /** The battlemap object catalog, early (before T0 is done): lets the renderer warm up. */
  onCatalog: (catalog: KindInfo[]) => void = () => {};

  private worker = new Worker(new URL('./coordinator.worker.ts', import.meta.url), { type: 'module' });
  private readyResolve: ((r: Ready) => void) | null = null;
  private asks = new Map<number, (json: string) => void>();
  private nextAsk = 1;

  /** Debug: generated layouts built so far, by settlement index, per generator worker. */
  private builds: Record<number, number[]> = {};
  private owners: Record<number, number[]> = {};

  constructor() {
    if (import.meta.env.DEV) {
      const w = window as unknown as { __ws?: Record<string, unknown> };
      // `__ws.layoutBuilds()`: {settlement: [builds on worker 0, 1, ...]} (worker 0 made T0).
      (w.__ws ??= {}).layoutBuilds = () => structuredClone(this.builds);
      // `__ws.townOwners()`: {settlement: [the workers its tiles go to]}.
      w.__ws.townOwners = () => structuredClone(this.owners);
    }
    this.worker.onmessage = (e: MessageEvent<FromCoordinator>) => {
      const m = e.data;
      if (m.type === 'tile') this.onTile(m.tile, m.epoch);
      else if (m.type === 'stats') {
        this.builds = m.stats.builds ?? {};
        this.owners = m.stats.owners ?? {};
        this.onStats(m.stats);
      }
      else if (m.type === 'progress') this.onProgress(m.stage, m.frac);
      else if (m.type === 'battlemap') this.onBattlemap(m.level, m.x, m.y, m.chunk, m.epoch);
      else if (m.type === 'catalog') this.onCatalog(JSON.parse(m.catalog) as KindInfo[]);
      else if (m.type === 'ready')
        this.readyResolve?.({ geom: m.geom, t0Ms: m.t0Ms, overlay: JSON.parse(m.overlay) as Overlay, catalog: JSON.parse(m.catalog) as KindInfo[] });
      else if (m.type === 'answer') {
        this.asks.get(m.id)?.(m.json);
        this.asks.delete(m.id);
      } else if (m.type === 'error') this.onError(m.message);
    };
  }

  /** (Re)initialize with a world file. Resolves once T0 exists in every generator worker. */
  init(world: WorldFile): Promise<Ready> {
    const cores = navigator.hardwareConcurrency || 4;
    const workers = Math.max(1, Math.min(6, cores - 2));
    return new Promise((resolve, reject) => {
      this.readyResolve = resolve;
      try {
        this.send({ type: 'init', world, workers });
      } catch (e) {
        // (Never sent, a world that can't be copied to the workers: they keep the one shown.)
        this.readyResolve = null;
        reject(e);
        return;
      }
      this.sentFields = null;
    });
  }

  /** The building or settlement at a world position, if any. */
  query(x: number, y: number): Promise<Hit | null> {
    return this.ask({ op: 'query', x, y }).then((j) => JSON.parse(j) as Hit | null);
  }

  /** The climate at a world point, for the weather (null before the world is made). */
  climate(x: number, y: number): Promise<Climate | null> {
    return this.ask({ op: 'climate', x, y }).then((j) => JSON.parse(j) as Climate | null);
  }

  /** Everything within `radiusFt` of a world point, topmost first, then nearest. */
  pick(x: number, y: number, radiusFt: number): Promise<Thing[]> {
    return this.ask({ op: 'pick', x, y, radius: radiusFt }).then((j) => (JSON.parse(j) as Thing[] | null) ?? []);
  }

  /** Districts and named buildings matching a search string (the first call builds every settlement). */
  searchBuildings(q: string, rect?: [number, number, number, number]): Promise<Extract<Hit, { kind: 'building' | 'district' }>[]> {
    return this.ask({ op: 'search', q, rect }).then((j) => JSON.parse(j) as Extract<Hit, { kind: 'building' | 'district' }>[]);
  }

  /** Districts and businesses inside a rectangle (x0, y0, x1, y1 ft). */
  inView(rect: [number, number, number, number]): Promise<Extract<Hit, { kind: 'building' | 'district' }>[]> {
    // (None while the world is being made again.)
    return this.ask({ op: 'inview', rect }).then((j) => (JSON.parse(j) as Extract<Hit, { kind: 'building' | 'district' }>[] | null) ?? []);
  }

  /** An interior by building or tower id, or null if it can't be entered. */
  interior(id: string): Promise<Interior | null> {
    return this.ask({ op: 'interior', id }).then((j) => JSON.parse(j) as Interior | null);
  }

  /** A place by any id (feature, building, district, site): its name and where it is. */
  place(id: string): Promise<PlaceInfo | null> {
    return this.ask({ op: 'place', id }).then((j) => JSON.parse(j) as PlaceInfo | null);
  }

  /** What can be renamed in a layout (by index) or in a building or site (by id); null if the
   * generator could not answer. */
  names(scope: number | string): Promise<NameEntry[] | null> {
    return this.ask({ op: 'names', scope: String(scope) }).then((j) => JSON.parse(j) as NameEntry[] | null);
  }

  /** The sites standing in settlements, as layout indices; null if the generator could not answer. */
  parents(): Promise<Parents | null> {
    return this.ask({ op: 'parents' }).then((j) => JSON.parse(j) as Parents | null);
  }

  /** Town layout `town`'s members changed by hand: the edits to make (see `MembersChange`); null if the generator could not answer. */
  members(town: number, add: string[], remove: string[]): Promise<MembersChange | null> {
    return this.ask({ op: 'members', town, add: JSON.stringify(add), remove: JSON.stringify(remove) }).then((j) => JSON.parse(j) as MembersChange | null);
  }

  /** The towns each thing (`c:<n>`, `b:<layout>:<id>`) could join, within `within` ft of their edge, nearest first, and why a generated building may not leave its town; null if the generator could not answer. */
  reach(ids: string[], within: number): Promise<Record<string, { towns: [number, number][]; push: string | null }> | null> {
    return this.ask({ op: 'reach', ids: JSON.stringify(ids), within }).then((j) => JSON.parse(j));
  }

  /** Where a site of `kind` can be created near (x, y), and a name for it; null if the
   * generator could not answer. `inside`: in a building there (only its name is wanted). */
  spot(kind: string, under: string | undefined, id: string, x: number, y: number, inside = false): Promise<{ x: number; y: number; name: string } | { error: string } | null> {
    return this.ask({ op: 'spot', kind, under, id, x, y, inside }).then((j) => JSON.parse(j));
  }

  /** Why building `id`'s hand design has no room for one more way down; null if it has. */
  wayRoom(id: string): Promise<string | null> {
    return this.ask({ op: 'wayroom', id }).then((j) => JSON.parse(j) as string | null);
  }

  /** Whether a building drawn by hand can stand there (`id`: its created id), its point and a
   * name for it; null if the generator could not answer. */
  buildingSpot(poly: [number, number][], func: string | undefined, id: string): Promise<{ x: number; y: number; name: string } | { error: string; short?: string } | null> {
    return this.ask({ op: 'building', poly, func, id }).then((j) => JSON.parse(j));
  }

  /** A building of a kind set down at (x, y): fronting the nearest street (`facing` degrees: exactly there if clear), its spot,
   * name and the generated buildings it would take away (`clear`); or why not. */
  stamp(q: StampAsk): Promise<StampAnswer | { error: string } | null> {
    return this.ask({ op: 'stamp', input: JSON.stringify(q) }).then((j) => JSON.parse(j));
  }

  /** A row of buildings along a path: its lots (with names), the removals, the slots refused; or why not. */
  row(q: RowAsk): Promise<RowAnswer | { error: string } | null> {
    return this.ask({ op: 'row', input: JSON.stringify(q) }).then((j) => JSON.parse(j));
  }

  /** Whether an outline can be a plot: its middle and the world's own buildings under it, or why not (`over`: the plot it meets). */
  parcelCheck(poly: [number, number][]): Promise<{ x: number; y: number; removed?: Removal[] } | { error: string; over?: [number, number][] } | null> {
    return this.ask({ op: 'parcel', input: JSON.stringify({ poly }) }).then((j) => JSON.parse(j));
  }

  /** Shop lots along a bridge (`rows` ft; lane the least between the rows: the width may leave more), or why not. */
  bridgeLots(crossing: Crossing, rows: { depth: number; frontage: number; lane?: number; vary?: boolean; id?: string } | null): Promise<{ lots: { poly: [number, number][]; func: string; floors: number }[] } | { error: string } | null> {
    return this.ask({ op: 'bridgelots', input: JSON.stringify({ crossing, rows }) }).then((j) => JSON.parse(j));
  }

  /** The created sites with the shops on crossing `id` laid out again on its new ends and width
   * (`old`: it as it was), as the generator does for agents; the whole list. */
  followBridge(id: string, crossing: Crossing, old: Crossing | undefined, created: Created[]): Promise<{ created: Created[] } | { error: string } | null> {
    return this.ask({ op: 'bridgelots', input: JSON.stringify({ crossing, follow: { id, old, created } }) }).then((j) => JSON.parse(j));
  }

  /** The world's own islets (rock in rivers and off coasts), with the watchtower on each. */
  islets(): Promise<GenIslet[]> {
    return this.ask({ op: 'islets' }).then((j) => JSON.parse(j));
  }

  /** The great trees cities are known for. */
  greatTrees(): Promise<GreatTree[]> {
    return this.ask({ op: 'greatTrees' }).then((j) => JSON.parse(j));
  }

  /** The world's waterfalls (the lip, drop, width, and the hidden cave behind some). */
  falls(): Promise<GenFall[]> {
    return this.ask({ op: 'falls' }).then((j) => JSON.parse(j));
  }

  /** A hand islet round a point: its plateau and the water it stands in, or why not. */
  islet(key: string, x: number, y: number, radius: number, rise: number): Promise<{ plateau: Plateau; water: { kind: string; id: string | null; name: string | null; depth_ft: number } } | { error: string } | null> {
    return this.ask({ op: 'islet', key, x, y, radius, rise }).then((j) => JSON.parse(j));
  }

  /** A stroke brushed along the shore snapped to the water's edge: each part of it along the
   * shore a shore quay's points, or why none. */
  shoreLine(stroke: [number, number][]): Promise<{ pieces: [number, number][][] } | { error: string } | null> {
    return this.ask({ op: 'shoreline', stroke: JSON.stringify(stroke) }).then((j) => JSON.parse(j));
  }

  /** The water's edge the shore brush snaps to over hint tile (i, j) (`wharf::shore_hint`):
   * pieces `[x0, y0, x1, y1]` (world ft). */
  shoreHint(i: number, j: number): Promise<[number, number, number, number][] | null> {
    return this.ask({ op: 'shorehint', i, j }).then((s) => JSON.parse(s));
  }

  /** Whether a wharf can be put down (a breakwater's lighthouse too, when asked): why not, or its lighthouse. */
  wharfCheck(wharf: Wharf, lighthouse: boolean): Promise<{ error: string } | { lighthouse?: { poly: [number, number][]; x: number; y: number; name: string } } | null> {
    return this.ask({ op: 'wharfcheck', wharf: JSON.stringify(wharf), lighthouse }).then((j) => JSON.parse(j));
  }

  /** A generated building's edit with `change` made (`{func, floors, poly, roof, tint, structure}`;
   * an empty string or `auto` goes back to as generated), or `{remove: true}`: the edit (null: as
   * generated) or why not; null if the generator could not answer. */
  buildingEdit(id: string, change: object): Promise<{ edit: BuildingEdit | null } | { piece: PieceEdit } | { error: string } | null> {
    return this.ask({ op: 'bedit', id, change: JSON.stringify(change) }).then((j) => JSON.parse(j));
  }

  /** `buildingEdit` for many buildings in one round trip: the answers in order (null: not answered). */
  buildingEdits(ids: string[], change: object): Promise<({ edit: BuildingEdit | null } | { piece: PieceEdit } | { error: string })[] | null> {
    return this.ask({ op: 'bedits', ids, change: JSON.stringify(change) }).then((j) => JSON.parse(j));
  }

  /** The world's own buildings with their middle inside a polygon (ft): ids and middles as generated. */
  buildingsIn(poly: [number, number][]): Promise<{ id: string; at: [number, number] }[]> {
    return this.ask({ op: 'bin', poly }).then((j) => JSON.parse(j) ?? []);
  }

  /** Whether a castle or wall drawn by hand can stand there: its point, a name for it and the
   * world's own buildings in its way (to take away with it); null if the generator could not answer. */
  worksSpot(site: Created): Promise<{ x: number; y: number; name: string; in_way: { id: string; at: [number, number] }[]; pts?: [number, number][] } | { error: string } | null> {
    return this.ask({ op: 'works', site }).then((j) => JSON.parse(j));
  }

  /** What a building drawn by hand can be. */
  buildingFuncs(): Promise<BuildingFuncs> {
    return this.ask({ op: 'funcs' }).then((j) => JSON.parse(j) as BuildingFuncs);
  }

  /** An underground site as a design: `design` (else the site's own), changed by `action`
   * (`{doors: level|null}`, `{furnish: {level, room, seed}}`, `{original: true}`), with the site
   * it builds and its problems. */
  design(id: string, design?: SiteDesign, action?: object): Promise<DesignReply> {
    return this.ask({ op: 'design', id, design: design && JSON.stringify(design), action: action && JSON.stringify(action) }).then(
      (j) => (JSON.parse(j) as DesignReply | null) ?? { error: 'The map could not answer: try again' },
    );
  }

  /** A sewer section's pocket (`w:<layout>:<sx>:<sy>`) with the edit card's options. */
  pocket(id: string): Promise<PocketInfo> {
    return this.ask({ op: 'pocket', id }).then((j) => JSON.parse(j) as PocketInfo);
  }

  /** What the designer offers: props, room kinds, themes. */
  underCatalog(): Promise<UnderCatalog> {
    return this.ask({ op: 'undercat' }).then((j) => JSON.parse(j) as UnderCatalog);
  }

  /** Roads, streets and paths taken off the map (or, with `restore`, brought back), the edits left alone: what to
   * change in them and what to draw again (`dry`: only the rectangles, for ids in any state); null if the generator could not answer. */
  roadCut(ids: string[], restore = false, dry = false): Promise<RoadCut | { error: string } | null> {
    return this.ask({ op: 'roadcut', input: JSON.stringify({ ids, restore, dry }) }).then((j) => JSON.parse(j) as RoadCut | { error: string } | null);
  }

  /** What was taken off the map by hand. */
  removedRoads(): Promise<RemovedRoad[]> {
    return this.ask({ op: 'removedroads' }).then((j) => (JSON.parse(j) as RemovedRoad[] | null) ?? []);
  }

  /** Fences changed, drawn or cut, the edits left alone (`input` as `fence_change_json`: `{ids?, op, kind?, at?, fence?, gap?, dry?}`);
   * null if the generator could not answer. */
  fenceChange(input: Record<string, unknown>): Promise<FenceCut | { error: string } | null> {
    return this.ask({ op: 'fencechange', input: JSON.stringify(input) }).then((j) => JSON.parse(j) as FenceCut | { error: string } | null);
  }

  /** The towns whose fences were changed by hand. */
  changedFences(): Promise<ChangedFences[]> {
    return this.ask({ op: 'changedfences' }).then((j) => (JSON.parse(j) as ChangedFences[] | null) ?? []);
  }

  /** The overlay's bridge marks, less the stretches taken off the map. */
  bridgeMarks(): Promise<number[][]> {
    return this.ask({ op: 'bridgemarks' }).then((j) => (JSON.parse(j) as number[][] | null) ?? []);
  }

  /** A hand town's street plan, or why it has none. */
  streetPlan(layout: number): Promise<StreetPlan | { error: string }> {
    return this.ask({ op: 'streetplan', layout }).then((j) => (JSON.parse(j) as StreetPlan | { error: string } | null) ?? { error: 'The map could not answer: try again' });
  }

  /** A hand town's streets changed as asked, the edits left alone: the change to apply to the
   * edits (per key, null = remove) and its report, or why not. */
  streetChange(layout: number, request: StreetRequest): Promise<{ change: StreetChange; report: StreetReport } | { error: string }> {
    return this.ask({ op: 'streetchange', layout, request: JSON.stringify(request) }).then(
      (j) => (JSON.parse(j) as { change: StreetChange; report: StreetReport } | { error: string } | null) ?? { error: 'The map could not answer: try again' },
    );
  }

  /** A town's plan for the ward editor (patches, corners, walls), or why it has none. */
  townPlan(layout: number): Promise<TownPlan | { error: string }> {
    return this.ask({ op: 'townplan', layout }).then((j) => (JSON.parse(j) as TownPlan | { error: string } | null) ?? { error: 'The map could not answer: try again' });
  }

  /** A town changed as asked, the edits left alone: the town's edit it then has (null: as
   * generated) and what the change does, or why not. */
  townChange(layout: number, request: TownRequest): Promise<{ edit: TownEdit | null; report: TownReport } | { error: string }> {
    return this.ask({ op: 'townchange', layout, request: JSON.stringify(request) }).then(
      (j) => (JSON.parse(j) as { edit: TownEdit | null; report: TownReport } | { error: string } | null) ?? { error: 'The map could not answer: try again' },
    );
  }

  /** A settlement's named districts, for labels. */
  districts(settlement: number): Promise<DistrictLabel[]> {
    return this.ask({ op: 'districts', settlement }).then((j) => (JSON.parse(j) as DistrictLabel[] | null) ?? []);
  }

  /** A town's plan alone (wall, gates, main streets, bridges, ward patches), drawn in place of
   * its streets while its layout is still being built; null for a village or a hand-laid town.
   * Answered by a free worker (the coordinator keeps them per edit generation). */
  standin(town: number): Promise<TownStandin | null> {
    return this.ask({ op: 'standin', town }).then((j) => JSON.parse(j) as TownStandin | null);
  }

  /** The roads someone named and the crossings put down by hand (labels, search, gazetteer). */
  named(): Promise<NamedPlaces> {
    return this.ask({ op: 'named' }).then((j) => (JSON.parse(j) as NamedPlaces | null) ?? { labels: [], roads: [], crossings: [] });
  }

  /** Underground sites matching a search (`filters`: kinds, levels_min/max, rect, near, radius_ft, limit). */
  searchUnder(q: string, filters: object): Promise<UnderResult> {
    // (None while the world is being made again; an error, `{error}`, as none.)
    return this.ask({ op: 'under', q, filters: JSON.stringify(filters) }).then((j) => {
      const r = JSON.parse(j) as Partial<UnderResult> | null;
      return { items: r?.items ?? [], found: r?.found ?? 0, truncated: !!r?.truncated };
    });
  }

  /** The villages and towns added by hand, as the generator has them now (after every edit
   * sent before); null if it could not answer. */
  made(): Promise<MadeSettlement[] | null> {
    return this.ask({ op: 'made' }).then((j) => JSON.parse(j) as MadeSettlement[] | null);
  }

  /** One of the world's own settlements as its sketch pin would take it: its layout, the pin that
   * made it (stroke index), tier now and as placed, what it lives by (a pin kind), name, the pin's
   * spot, capital, and whether a port or fishing village may stand there; null if no answer. */
  settlementFacts(id: string): Promise<SettlementFacts | { error: string } | null> {
    return this.ask({ op: 'settlefacts', id }).then((j) => JSON.parse(j));
  }

  /** Whether a village or town (`kind`; `id`: its created id) can be added at (x, y), with the
   * name, culture and living it would have; null if the generator could not answer. */
  settlementSpot(kind: string, id: string, x: number, y: number): Promise<{ x: number; y: number; name: string; culture: number; lives_by: string } | { error: string } | null> {
    return this.ask({ op: 'madespot', kind, id, x, y }).then((j) => JSON.parse(j));
  }

  /** `edits` with the edits made in each village or town added by hand that they remove, move or
   * lay out anew (from `old`, the created sites before) set aside, as the generator would. */
  setAside(old: Created[], edits: Edits): Promise<{ edits: Edits; moved: number; by: Record<string, number> } | { error: string } | null> {
    return this.ask({ op: 'setaside', old: JSON.stringify(old), edits: JSON.stringify(edits) }).then((j) => JSON.parse(j));
  }

  /** `edits` with settlement `layout` laid out in `culture` (0 north, 1 west, 2 south, 3 dry,
   * 4 steppe) and the edits keyed to its layout set aside (`set_aside`, by field `set_aside_by`), to
   * show before it is applied (as one change, through `applyEdits`); `unchanged` when it is in that
   * culture already. Without `culture`: `{from}`, the culture it is laid out in now. */
  setCulture(layout: number, culture: number | undefined, edits: Edits): Promise<CultureChange | { error: string } | null> {
    return this.ask({ op: 'setculture', layout, culture, edits: JSON.stringify(edits) }).then((j) => JSON.parse(j));
  }

  /** What the world's own town or city `layout` is known for (`SignatureNow`), or with `to` (a name, `none` or
   * `auto`) the `edits` that make it so (`SignatureChange`). */
  setSignature(layout: number, to: string | undefined, edits: Edits): Promise<SignatureNow | SignatureChange | { error: string } | null> {
    return this.ask({ op: 'setsignature', layout, to, edits: JSON.stringify(edits) }).then((j) => JSON.parse(j));
  }

  /** The street pattern of the world's own town or city `layout` now (`PatternNow`), or with `pattern`
   * (one of `STREET_PATTERNS`) or `auto` the `edits` that give it so (`PatternChange`). */
  setPatterns(layout: number, pattern: string | undefined, auto: boolean, edits: Edits): Promise<PatternNow | PatternChange | { error: string } | null> {
    return this.ask({ op: 'setpatterns', layout, pattern, auto, edits: JSON.stringify(edits) }).then((j) => JSON.parse(j));
  }

  /** How planned the streets of the world's own town or city `layout` are now (`PlanningNow`), or
   * with `planning` (0-1) or `auto` (as rolled) the `edits` that plan it so, with what that sets
   * aside, to apply as one change (`unchanged` when it is so already). */
  setPlanning(layout: number, planning: number | undefined, auto: boolean, edits: Edits): Promise<PlanningNow | PlanningChange | { error: string } | null> {
    return this.ask({ op: 'setplanning', layout, planning, auto, edits: JSON.stringify(edits) }).then((j) => JSON.parse(j));
  }

  /** `edits` with the deleted village or town `id` restored where it was (if its spot is still
   * free) and what was set aside when it was deleted brought back where it fits (`back`). */
  restoreMade(id: string, edits: Edits): Promise<{ edits: Edits; back: number } | { error: string } | null> {
    return this.ask({ op: 'restoremade', id, edits: JSON.stringify(edits) }).then((j) => JSON.parse(j));
  }

  /** The fingerprints of the world's own layouts a remake must find alike to keep what is made on
   * them (those `edits` name and `played`), as `[layout, print]`; null if the generator could
   * not answer. */
  remakePrints(edits: Edits, played: number[]): Promise<[number, number][] | null> {
    return this.ask({ op: 'remakeprints', edits: JSON.stringify(edits), played }).then((j) => JSON.parse(j));
  }

  /** The edits made on the world before following their places into this one, remade from a
   * changed sketch (`t0::remap::follow_into`); null if the generator could not answer. */
  follow(input: RemakeInput): Promise<Remade | { error: string } | null> {
    return this.ask({ op: 'follow', input: JSON.stringify(input) }).then((j) => JSON.parse(j));
  }

  private ask(ask: Ask): Promise<string> {
    const id = this.nextAsk++;
    return new Promise((resolve) => {
      this.asks.set(id, resolve);
      this.send({ type: 'ask', id, ask });
    });
  }

  /** Live edits for every generator; created sites changed within `rects`, so what was made
   * there is made again (results from then on carry `epoch`). */
  /** `hint`: the edits these follow and the keys each field's changes touch since (from their
   * ops); used for a field when the workers have that field as it was, so it isn't searched. */
  /** `groundRects`: where the ground was shaped (the three finest levels' tiles draw it; `groundLevels`, by
   * rect, the coarsest level that does, where a big hill does on coarser ones too). */
  setEdits(edits: Edits, rects: Rect[], epoch: number, battleRects: Rect[] = [], hint?: { prev: Edits; changed: Record<string, string[]> }, groundRects: Rect[] = [], allRects: Rect[] = [], groundLevels: number[] = []) {
    // Only the fields that changed (edits are never changed in place: a field that is the same
    // object is unchanged); of a keyed field, only the entries that changed, unless most did.
    const fields: Record<string, string> = {};
    const patches: Record<string, EditsPatch> = {};
    const now = edits as Record<string, unknown>;
    const was = this.sentFields;
    for (const [f, shape] of Object.entries(EDIT_FIELDS)) {
      if (was && was[f] === now[f]) continue;
      const [a, b] = [was?.[f], now[f] ?? (shape === 'map' ? {} : [])] as [Record<string, unknown> | undefined, Record<string, unknown>];
      if (shape === 'map' && a) {
        const set: Record<string, unknown> = {};
        const unset: string[] = [];
        let n = 0;
        const keys = hint && a === (hint.prev as Record<string, unknown>)[f] ? (hint.changed[f] ?? []) : null;
        if (keys) {
          for (const k of keys) if (n++ < PATCH_MAX) (k in b ? (set[k] = b[k]) : unset.push(k));
        } else {
          for (const k in b) if (a[k] !== b[k] && n++ < PATCH_MAX) set[k] = b[k];
          for (const k in a) if (!(k in b) && n++ < PATCH_MAX) unset.push(k);
        }
        if (n < PATCH_MAX) {
          patches[f] = { set, unset };
          continue;
        }
      }
      fields[f] = JSON.stringify(b);
    }
    this.sentFields = { ...now };
    this.send({ type: 'edits', fields, patches, rects, epoch, battleRects, groundRects, allRects, groundLevels });
  }
  /** The edits' fields as last sent (by reference). */
  private sentFields: Record<string, unknown> | null = null;

  want(tiles: WantTile[]) {
    this.send({ type: 'want', tiles });
  }

  dispose() {
    this.worker.terminate();
  }

  private send(m: ToCoordinator) {
    this.worker.postMessage(m);
  }
}
