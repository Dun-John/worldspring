<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { BenchResult } from './dev/bench';
  import { runUrlBench } from './dev/urlBench';
  import type { Conflict, Created, Edits, Feature, NamedPlaces, NameEntry, Note, Npc, Overlay, Plateau, Plot, StreetRequest, Stroke, TownRequest, WorldFile, WorldParams, GenIslet, Thing, Water } from './gen/protocol';
  import { townUnderlay, underlay } from './editor/trace/underlay.svelte';
  import { tracer } from './editor/trace/tracer.svelte';
  import { BUILD_FT_PER_PX, reachOf, type ReachKind } from './editor/reach';
  import { Sketcher, drawsLand, scaleStrokes, type ToolSettings } from './editor/sketcher';
  import ShortcutsHelp from './ui/shell/ShortcutsHelp.svelte';
  import AccountDialog from './ui/shell/AccountDialog.svelte';
  import { buildKeymap } from './ui/shell/keymap';
  import { createKeyHandler, focusKind } from './ui/shell/shortcuts';
  import { laidAside, layoutAt, restoreHosts, restoreLaid, restorePinned, upgradeEdits } from './editor/reanchor';
  import { getImage, loadSession, putImage } from './play/session';
  import { hasSession, parseLoc } from './play/state';
  import { SketchPreview } from './editor/sketchPreview';
  import { MapView, type HudState, type InteriorState, type PointerTool } from './render/MapView';
  import { SECTION_FT } from './render/Sewers';
  import { HEX_KEY, hexGrid, type Hex } from './render/hex';
  import TopBar from './ui/shell/TopBar.svelte';
  import MainMenu from './ui/shell/MainMenu.svelte';
  import SectionBar from './ui/shell/SectionBar.svelte';
  import Dock from './ui/shell/Dock.svelte';
  import MapControls from './ui/shell/MapControls.svelte';
  import GenerateTab from './ui/world/GenerateTab.svelte';
  import LibraryTab from './ui/world/LibraryTab.svelte';
  import { WorldDraft } from './ui/world/draft.svelte';
  import Icon from './ui/Icon.svelte';
  import Readout from './ui/shell/Readout.svelte';
  import DevStats from './ui/shell/DevStats.svelte';
  import { SECTIONS, shell, store, stored, tapped, type Ask, type NotesTab, type Remake, type Section } from './ui/shell/layout.svelte';
  import EditStrip from './ui/shell/EditStrip.svelte';
  import PlayToolbar from './ui/shell/PlayToolbar.svelte';
  import PlayBar, { type PlayMenu } from './ui/shell/PlayBar.svelte';
  import { GROUPS, TOOL, toolOf, type ToolKey } from './ui/shell/editTools';
  import Confirm from './ui/shell/Confirm.svelte';
  import { UndoHistory } from './ui/shell/history.svelte';
  import { typingNow } from './ui/typed';
  import FloorSelector from './ui/FloorSelector.svelte';
  import MovesMenu from './ui/MovesMenu.svelte';
  import type { Move } from './render/InteriorLayer';
  import InfoPanel from './ui/InfoPanel.svelte';
  import NoteCard from './ui/NoteCard.svelte';
  import NoteList from './ui/NoteList.svelte';
  import PlacePanel, { placePicked, type SiteChoice } from './ui/PlacePanel.svelte';
  import ScatterPanel from './ui/ScatterPanel.svelte';
  import PlaceBar from './ui/PlaceBar.svelte';
  import BuildPanel from './ui/BuildPanel.svelte';
  import GroundPanel from './ui/GroundPanel.svelte';
  import { type TownMode } from './editor/town';
  import { type StreetPick } from './editor/streets';
  import { linkTools } from './editor/tools/links.svelte';
import { pocketTools } from './editor/tools/pockets.svelte';
  import LinkPanel from './ui/LinkPanel.svelte';
  import { buildTools } from './editor/tools/build.svelte';
  import { groundTools } from './editor/tools/ground.svelte';
  import { objectTools } from './editor/tools/objects.svelte';
  import { streetTools } from './editor/tools/streets.svelte';
  import { selectTools } from './editor/tools/select.svelte';
  import { placeTools } from './editor/tools/places.svelte';
  import { pendingTools } from './editor/tools/pending.svelte';
  import { designTools } from './editor/tools/design.svelte';
  import { notesTools } from './editor/tools/notes.svelte';
  import SelectPanel from './ui/SelectPanel.svelte';
  import { type BuildSettings } from './editor/build';
  import { shore } from './editor/water';
  import { namedFeatureList } from './ui/namedFeatures';
  import { kindWidth } from './editor/paths';
  import type { BuildMode } from './ui/BuildPanel.svelte';
  import type { Here } from './ui/Notebook.svelte';
  import { blankNpc, blankPlot, joinNotes, newNoteId } from './ui/notes';
  import { playSaid, upgradeSaid, type Upgrade } from './world/said';
  import { lazy } from './ui/lazy.svelte';
  import { assetIds, assetUrl, getAsset, shareAssets, unbundleAssets } from './world/assets';
  import Search from './ui/Search.svelte';
  import Toasts from './ui/Toasts.svelte';
  import { ToastList } from './ui/toastList.svelte';
  import { lowMemory } from './ui/support';
  import { MapdSync, markSynced, syncedStamp, type Change } from './sync/mapd';
  import { carrySession, sessionLayouts, type Carried } from './play/carry';
  import { PlayController, snap as snapToken, type Tool as PlayTool } from './play/controller';
  import { WeatherDriver, weatherStore } from './render/weather/store.svelte';
  import TokenMenu from './play/TokenMenu.svelte';
  import PicturePicker, { type PictureItem } from './play/PicturePicker.svelte';
  import { describe, tidy, type Step } from './sync/history';
  import { applyOps, changedKeys, diffEdits, EDIT_FIELDS, keepPlaces, type EditOp } from './sync/ops';
  import { breadcrumbs, frameSize, hitName, kindLabel, listedName, removedKind, setAside, settlementAt, SETTLEMENT_KINDS, SITE_KINDS, unnamed, plainly, zoomFor, type BuildingHit, type Crumb, type CrumbSites, type Selection } from './ui/gazetteer';
  import { DEFAULT_PARAMS, download, editsKey, editsStamp, GEN_VERSION, linkFor, newWorld, readLink, sameSketch, sameWorld, shareHash, UNVERSIONED_EDITS_GEN, versionLabel, worldKey } from './world/world';
  import { online, probeOnline } from './online/online.svelte';
  import { hooks as serverHooks, openRoom, pageLeaving } from './online/worlds.svelte';
  import { recall, syncHosted } from './online/rooms.svelte';
  import * as worlds from './online/worlds.svelte';
  import { openedOver, savesToAccount, trackWorld } from './online/saveStatus.svelte';
  import { attachTable } from './online/tableSync.svelte';
  import * as assetsMod from './world/assets';
  import { buildUrl, keptVersions, ownHash, PINNED, renumberedSince, reshapedSince } from './world/versions';
  import { asideCount, asideList, asideWhat, forgetAside } from './world/setaside';
  import type { VersionChoice } from './ui/shell/VersionAsk.svelte';
  import AppAsks, { type OpenAskState, type OpenChoice, type RestoreAskState, type Source, type VersionAskState } from './ui/shell/AppAsks.svelte';
  import { backup, keepLinked, linked, loadEdits, restore, restorePlan, saveEdits, saveWorld, takeRestored, type Backup } from './world/library';
  import { changeList } from './world/changes';
  import { noteChanges, noteExported, unexported } from './world/exported';

  // Panels loaded the first time they open (each its own chunk, out of the first download).
  const Panels = {
    sketch: lazy(() => import('./editor/SketchPanel.svelte')),
    town: lazy(() => import('./ui/TownPanel.svelte')),
    design: lazy(() => import('./ui/DesignPanel.svelte')),
    pocket: lazy(() => import('./ui/PocketCard.svelte')),
    gazetteer: lazy(() => import('./ui/Gazetteer.svelte')),
    notebook: lazy(() => import('./ui/Notebook.svelte')),
    play: lazy(() => import('./play/PlayMenus.svelte')),
    playOptions: lazy(() => import('./play/ToolOptions.svelte')),
  };

  const params = new URLSearchParams(location.search);
  // (Its keys come from the shortcuts below.)
  const view = new MapView('dm', { keys: false });
  if (import.meta.env.DEV) (window as unknown as { __map: MapView }).__map = view;
  let container: HTMLDivElement;
  // Raw: a new HUD state arrives ten times a second; only the readout and the stats read all
  // of it, the rest the few values below (which change far less often).
  let hud = $state.raw<HudState | null>(null);
  const ready = $derived(hud !== null);
  const progress = $derived(hud?.progress ?? null);
  const status = $derived(hud?.status ?? '');
  /** Close enough to draw buildings. */
  const near = $derived((hud?.ftPerPx ?? 99) < BUILD_FT_PER_PX);
  const battlemapTier = $derived(hud?.tier === 'Battlemap');
  let bench = $state<BenchResult | null>(null);
  let benchRunning = $state(false);
  let busy = $state(false);
  // Raw: the world file is never changed in place (every edit makes new objects), so a big world's
  // edits are passed about by reference, never copied whole.
  // (The world the address names is read once the page is up: `start`.)
  let world = $state.raw<WorldFile>(newWorld(1));
  // Raw: features are renamed in place (by the labels), and read fresh on every render.
  let overlay = $state.raw<Overlay | null>(null);
  let selection = $state.raw<Selection | null>(null);
  /** A room's or point note's card open (`r:`/`m:` id; the DM's, inside), and where it is. */
  let noteSel = $state<string | null>(null);
  let notePath = $state<{ site: string; level: string; room: string | null } | null>(null);
  let inside = $state<InteriorState | null>(null);
  /** Inside a building or site: the view turned so its plan stands north up (this session only). */
  // Point notes' markers inside (Layers › Room notes; this browser's choice).
  let roomNotesOn = $state(stored('ui.roomNotes') !== '0');
  function setRoomNotes(on: boolean) {
    roomNotesOn = on;
    view.setRoomNotes(on);
    store('ui.roomNotes', on ? '1' : '0');
  }
  let northUp = $state(false);
  /** Quarter turns of the plan, clockwise (`MapView.quarter`). */
  let quarter = $state(0);
  /** The view's turn (`Camera.turn`), for the compass's needle. */
  let turnAngle = $state(0);
  function setNorthUp(on: boolean) {
    northUp = view.northUp = on;
  }
  /** Turn by `d` quarters (0: back to the map as it lies). */
  function turnQuarter(d: number) {
    if (!d) setNorthUp(false);
    quarter = view.quarter = d ? (quarter + d + 4) % 4 : 0;
  }
  // (Out of the building or site, or into another, the view puts its turn back by itself.)
  view.onTurn = () => {
    northUp = view.northUp;
    quarter = view.quarter;
    turnAngle = view.cam.turn;
  };
  let places = $state(stored('map.places') !== '0');
  let seaLanes = $state(stored('map.seaLanes') !== '0');
  let hexesOn = $state(stored('map.hexes') === '1');

  /** Business pins on or off, as this viewer left them (on at first). */
  function setPlaces(on: boolean) {
    places = on;
    store('map.places', on ? '1' : '0');
  }

  /** Sea lanes on or off, as this viewer left them (on at first). */
  function setSeaLanes(on: boolean) {
    seaLanes = on;
    store('map.seaLanes', on ? '1' : '0');
  }

  /** The hex grid on or off, as this viewer left it (off at first). */
  function setHexes(on: boolean) {
    hexesOn = on;
    store('map.hexes', on ? '1' : '0');
  }

  /** The world's hex grid set anew (null: back to the default), an undoable change. */
  function setHexGrid(grid: Hex | null) {
    const rest = { ...(edits.hexes ?? {}) };
    if (grid) rest[HEX_KEY] = grid;
    else delete rest[HEX_KEY];
    applyEdits({ ...edits, hexes: rest }, { tool: 'set_hex_grid' }, 'user');
  }
  let moves = $state<{ list: Move[]; x: number; y: number } | null>(null);

  // Play mode (local table): tokens, fog, measuring, and a window for the players.
  const play = new PlayController(view, 'dm');
  // The weather over the map: the GM's play session's while playing (sent to the players' windows),
  // else as set here (Layers › Weather). The readout follows what is shown.
  const weatherDriver = new WeatherDriver((x, y) => view.gen.climate(x, y), () => view.worldSeed);
  weatherStore.onRoll = () => weatherDriver.roll();
  // (Asked for every frame, inside and underground too, where it isn't drawn: the readout and the
  // players' windows keep up with what is set there.)
  view.weatherAt = (cx, cy) => {
    const w = playOn ? play.weatherNow(cx, cy, weatherDriver) : weatherDriver.tick(weatherStore.settings, cx, cy);
    const was = weatherStore.shown;
    if (!w !== !was || (w && was && (w.kind !== was.kind || Math.abs(w.strength - was.strength) > 0.02))) weatherStore.shown = w;
    if (weatherStore.climate !== weatherDriver.climateHere) weatherStore.climate = weatherDriver.climateHere;
    return w;
  };
  if (import.meta.env.DEV) (window as unknown as { __play: PlayController }).__play = play;
  let playOn = $state(false);
  // (Another window took this table over: play stops here.)
  play.onTableLost = () => {
    stopPlay();
    toast('Another window took over this table.');
  };
  let playVersion = $state(0);
  play.onChange = () => playVersion++;
  play.onToolUsed = (t) => shell.markUsed(`play.${t}`);
  // (The table of a world in the account goes there too.)
  attachTable(play);
  /** The play tool in hand; the players' window open (Players' dot); seats online (Online's dot). */
  const playToolNow = $derived((void playVersion, play.tool));
  const playersOpen = $derived((void playVersion, play.players));
  const playersSeated = $derived((void playVersion, play.seatsOnline().length > 0));
  /** The online game this tab hosts (null: none). */
  const hostingRoom = $derived((void playVersion, play.hosting));
  /** A play tool picked (its button, its key, Fog's brush switch): its options show over the tool bar. */
  function pickPlayTool(t: PlayTool) {
    play.setTool(t);
  }
  // While a room bound to a server world is hosted the room keeps that world: this tab doesn't save it.
  $effect(() => {
    void playVersion;
    syncHosted(play.hosting);
  });
  play.onError = (t) => toast(t);
  play.onNotify = (t) => toast(t);
  play.onFogOn = (undo) => toast('Fog of war is on here now', undo);
  play.onUndoable = (t, undo) => toast(t, undo);
  // (A save waiting its turn goes out when the page is hidden or closed.)
  addEventListener('pagehide', () => play.flushNow());
  addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && play.flushNow());
  /** The token menu (a right press on a token) and the picture picker, while open. */
  let tokenMenu = $state<{ ids: string[]; x: number; y: number; box: [number, number, number, number] } | null>(null);
  let picker = $state<{ ids: string[]; items: PictureItem[]; current: string | null } | null>(null);
  play.onTokenMenu = (m) => (tokenMenu = m);
  play.onPickPicture = (ids) => openPicker(ids);
  /** The selected tokens' box on screen while the "⋯" button opening their menu is shown beside them. */
  let tokenAnchor = $state<[number, number, number, number] | null>(null);
  play.onTokenAnchor = (b) => (tokenAnchor = b);
  /** How many tokens are selected (the button's label). */
  const selCount = $derived.by(() => {
    void playVersion;
    return play.selection.size;
  });

  /** The picture picker for these tokens: the world's NPC portraits and uploaded sprites, and
   * the pictures already on tokens in this session. */
  function openPicker(ids: string[]) {
    closeTokenMenu();
    const items: PictureItem[] = [];
    const assets = new Set<string>();
    const fromAsset = (asset: string, label: string, group: string) => {
      if (assets.has(asset)) return;
      assets.add(asset);
      items.push({ key: `a:${asset}`, label, group, load: async () => (await getAsset(asset))?.blob ?? null });
    };
    for (const n of Object.values(npcs).sort((a, b) => a.name.localeCompare(b.name))) if (n.portrait) fromAsset(n.portrait, n.name, 'People in your notebook');
    for (const [asset, m] of Object.entries(edits.sprites ?? {})) fromAsset(asset, m.name, 'Uploaded pictures');
    const inPlay = new Map<string, string>();
    for (const t of Object.values(play.state.tokens)) if (t.image && !inPlay.has(t.image) && !assets.has(t.image.replace(/^img-a-/, ''))) inPlay.set(t.image, t.name);
    for (const [img, name] of inPlay) items.push({ key: `i:${img}`, label: name, group: 'On tokens in play', load: () => getImage(img) });
    const image = ids.length === 1 ? play.state.tokens[ids[0]]?.image : undefined;
    const current = !image ? null : image.startsWith('img-a-') ? `a:${image.slice(6)}` : `i:${image}`;
    picker = { ids, items, current };
  }

  /** The picker's choice: a picture of the world's (copied into the session once), one in
   * play, a file, or none. */
  async function pickPicture(choice: { key: string } | { file: File } | null) {
    const ids = picker?.ids ?? [];
    picker = null;
    if (!choice) return play.setTokensImage(ids, null);
    let image: string | null;
    if ('file' in choice) {
      try {
        image = await putImage(choice.file);
      } catch (e) {
        return play.onError(e instanceof Error ? e.message : String(e));
      }
    } else if (choice.key.startsWith('a:')) {
      const asset = choice.key.slice(2);
      image = await play.assetImage(asset, async () => (await getAsset(asset))?.blob ?? null);
    } else image = choice.key.slice(2);
    if (image) play.setTokensImage(ids, image);
  }

  function closeTokenMenu() {
    play.closeTokenMenu();
    tokenMenu = null;
  }

  /** Picture files dropped on the map while playing: tokens (or a token's picture). */
  function mapDragOver(e: DragEvent) {
    if (!e.dataTransfer?.types.includes('Files')) return;
    // (Never let the browser open the file instead of the page.)
    e.preventDefault();
    e.dataTransfer.dropEffect = playOn || sketchOn || townOn ? 'copy' : 'none';
  }
  function mapDrop(e: DragEvent) {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    const files = [...e.dataTransfer.files];
    // The sketch tab takes a picture to trace from (kept for the session only).
    if ((sketchOn || townOn) && !playOn) {
      const f = files.find((f) => f.type.startsWith('image/'));
      if (f) void (sketchOn ? underlay : townUnderlay).load(f);
      return;
    }
    if (!playOn) return;
    if (!files.some((f) => f.type.startsWith('image/'))) return;
    const r = container.getBoundingClientRect();
    void play.dropImages(files, ...view.cam.screenToWorld(e.clientX - r.left, e.clientY - r.top));
  }

  // A file dropped anywhere but the map is never opened by the browser (only the map makes tokens).
  $effect(() => {
    const stop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      if ((e.target as HTMLElement | null)?.closest?.('input[type=file]')) return;
      e.preventDefault();
    };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  });

  /** A play session: tokens, fog and doors are live (here and in the players' window) whatever
   * panel is open, until Stop playing. */
  let starting = false;
  async function startPlay(steal = false): Promise<void> {
    if (playOn || starting) return;
    starting = true;
    // (One GM window per world: a second one would overwrite this one's saved session.)
    const got = await play.claimTable(steal).finally(() => (starting = false));
    if (!got) {
      if (shell.section === 'play') shell.section = null;
      toast('This table is open in another window.', undefined, { sticky: true, action: { label: 'Take over here', run: () => void startPlay(true) } });
      return;
    }
    if (playOn) return;
    playOn = true;
    // (The place card over the map is shut: a click on a place opens it again.)
    selection = null;
    play.setOn(true);
    // (Whether this site serves rooms: the play bar's Online button waits for the answer.)
    void probeOnline();
    syncTool();
  }

  /** Play's "Zoom in": to where the grid shows, about the middle of the view. */
  function zoomToPlay() {
    view.flyTo({ cx: view.cam.cx, cy: view.cam.cy, zoom: clampZoom(Math.max(view.cam.zoom, 3)) }, 2);
  }

  // Going into a building while playing puts its card away (it would stay open over the map after Esc):
  // once, on the way in, so what is picked inside still shows.
  let wentIn = $derived(!!inside && shell.section === 'play');
  $effect(() => {
    if (wentIn) untrack(() => (selection = null));
  });
  /** Play's place card opened up by its Details button (folded again for the next place). */
  let cardOpen = $state(false);
  $effect(() => {
    void selectedId;
    cardOpen = false;
  });

  function stopPlay() {
    if (!playOn) return;
    playOn = false;
    play.setOn(false);
    play.releaseTable();
    tokenAnchor = null;
    if (shell.section === 'play') shell.section = null;
    // (The next session starts with no menu open.)
    shell.playMenu = null;
    syncTool();
  }
  const edits = $derived<Edits>(world.edits ?? {});
  const renames = $derived(edits.renames ?? {});
  const notes = $derived(edits.notes ?? {});
  const npcs = $derived(edits.npcs ?? {});
  const plots = $derived(edits.plots ?? {});
  // (The world's own: those added by hand at once are created sites, after them.)
  const settlements = $derived(overlay ? overlay.features.filter((f) => SETTLEMENT_KINDS.includes(f.kind) && !f.id.startsWith('c:')) : []);
  // Layout indices: settlements, then points of interest (same order as T0), then created sites.
  const sites = $derived(overlay ? overlay.features.filter((f) => SITE_KINDS.includes(f.kind) && !f.id.startsWith('c:')) : []);
  /** The layout index of the first created site, as the generator counts it. */
  const firstCreated = $derived(overlay?.first_created ?? settlements.length + sites.length);
  const featureById = $derived(new Map((overlay?.features ?? []).map((f) => [f.id, f])));
  // The settlement each site stands in (site layout → settlement layout), worked out by the
  // generator from T0, for the overlay it was asked about: a new overlay (sites created, moved or
  // deleted, or another world) has none until its own answer comes, so indices never go stale.
  // The same answer says which town each thing drawn by hand belongs to (a town or a place made by
  // hand too: a layout index past the settlements), the generated buildings pushed out into a place,
  // and the size of each settlement and place with its members.
  type ParentsFor = { overlay: Overlay; of: Map<number, number>; pushed: Map<string, number>; sizes: Map<string, { kind: string; extent: number; people: number }> };
  let parentsFor = $state.raw<ParentsFor | null>(null);
  const parentOf = $derived(parentsFor && parentsFor.overlay === overlay ? parentsFor.of : new Map<number, number>());
  /** The place each pushed-out generated building (`b:<layout>:<id>`) now belongs to (layout index). */
  const pushedTo = $derived(parentsFor && parentsFor.overlay === overlay ? parentsFor.pushed : new Map<string, number>());
  const sizeOf = $derived(parentsFor && parentsFor.overlay === overlay ? parentsFor.sizes : new Map<string, { kind: string; extent: number; people: number }>());
  /** The things in each town, or sites in each settlement (layout indices, ascending). */
  const sitesOf = $derived.by(() => {
    const m = new Map<number, number[]>();
    for (const [li, si] of parentOf) m.set(si, [...(m.get(si) ?? []), li]);
    return m;
  });
  // (Asked again when what decides it changes: sites, what is drawn, towns' streets and members.)
  const parentsKey = $derived([overlay, edits.created, edits.members, edits.buildings, edits.towns, edits.streets] as const);
  let parentsAsk = 0;
  $effect(() => {
    const o = overlay;
    void parentsKey.map(() => 0);
    if (!o) return;
    const [n, base] = [settlements.length, sites.length];
    const ask = ++parentsAsk;
    void view.gen.parents().then((p) => {
      if (overlay !== o || !p || ask !== parentsAsk) return;
      // (Counted differently, the indices would name the wrong places: none is better.)
      const agree = p.n === n && p.base === base;
      if (!agree) console.warn(`[places] the generator counts ${p.n} settlements and ${p.base} sites, the map ${n} and ${base}: sites are not listed under settlements`);
      const of = new Map<number, number>(agree ? p.pairs : []);
      const pushed = new Map<string, number>();
      if (agree) {
        for (const [li, town] of p.owners ?? []) of.set(li, town);
        for (const [place, , ids] of p.pushed ?? []) for (const id of ids) pushed.set(id, place);
      }
      const sizes = new Map((agree ? (p.sizes ?? []) : []).map(([id, kind, extent, people]) => [id, { kind, extent, people }] as const));
      parentsFor = { overlay: o, of, pushed, sizes };
    });
  });
  // Search and breadcrumbs leave hidden features out (a new object per edit: names change in place).
  const shown = $derived.by<Overlay | null>(() => {
    const hidden = new Set(placeHidden);
    // (A settlement's size class and people as its members make them.)
    const sized = (f: Feature): Feature => {
      const s = sizeOf.get(f.id);
      return s ? { ...f, kind: s.kind, extent_ft: s.extent, detail: f.detail?.replace(/pop\. [\d,]+/, `pop. ${s.people.toLocaleString('en-US')}`) } : f;
    };
    return overlay ? { ...overlay, features: overlay.features.filter((f) => !hidden.has(f.id)).map(sized) } : null;
  });
  // Roads someone named and crossings put down by hand, as places for search and the gazetteer
  // (asked again whenever names, hidden places or crossings change).
  let named = $state.raw<NamedPlaces | null>(null);
  let namedAsk = 0;
  // (A road's rename or hiding is asked for by the map, which letters it and hands the answer on: `view.onNamed`.
  // Here only a crossing's name, a crossing put down or taken away, and a new overlay.)
  const namedKey = $derived(JSON.stringify([Object.entries(renames).filter(([k]) => k.startsWith('v:') || k.startsWith('q:')), (edits.hidden ?? []).filter((h) => h.startsWith('v:') || h.startsWith('q:')), edits.crossings, edits.wharves]));
  $effect(() => {
    const o = overlay;
    void namedKey;
    if (!o) return;
    const n = ++namedAsk;
    void view.gen.named().then((r) => {
      if (overlay === o && n === namedAsk) named = r;
    });
  });
  // (Their names as generated, as features carry; a road framed on its line: its box; a crossing
  // on its middle.)
  const namedFeatures = $derived<Feature[]>(namedFeatureList(named, edits, view?.geom?.sea_level_ft ?? 0));
  const searchOverlay = $derived.by<Overlay | null>(() => {
    const hidden = new Set(edits.hidden ?? []);
    return shown && namedFeatures.length ? { ...shown, features: [...shown.features, ...namedFeatures.filter((f) => !hidden.has(f.id)).map((f) => ({ ...f, name: renames[f.id] ?? f.name }))] } : shown;
  });
  /** A named road's stretches by any of their ids (renamed or hidden together), else the id. */
  const stretchesOf = (id: string): string[] => (id.startsWith('rd:') ? named?.roads.find((r) => r.ids.includes(id))?.ids : undefined) ?? [id];
  // The sites the breadcrumbs may name (those shown), each with the settlement it stands in, and the
  // site whose inside is open (a building or way underground of a site's layout).
  const crumbSites = $derived.by<CrumbSites | null>(() => {
    if (!shown) return null;
    void parentOf;
    const ids = new Set(shown.features.map((f) => f.id));
    const list = shown.features.filter((f) => SITE_KINDS.includes(f.kind));
    const townOfSite = (f: Feature) => {
      const t = layoutFeature(townOf(layoutIndexOf(f.id)));
      return t && ids.has(t.id) ? t : null;
    };
    const m = inside ? /^[bdtukwy]:(\d+):/.exec(inside.id) : null;
    const at = m && Number(m[1]) >= settlements.length ? layoutFeature(Number(m[1])) : null;
    return { list, townOf: townOfSite, inside: at && ids.has(at.id) ? at : null, insideOther: !!inside && !at, version: {} };
  });
  const crumbs = $derived<Crumb[]>(shown && hud ? breadcrumbs(shown, hud.center.x, hud.center.y, hud.ftPerPx, crumbSites ?? undefined) : []);

  // Live link to mapd (agents), undo history and notices.
  const sync = new MapdSync();
  const undoHistory = new UndoHistory();
  const toastList = new ToastList();
  const toasts = $derived(toastList.list);
  const toast: typeof toastList.push = (text, ...rest) => toastList.push(tapped(text), ...rest);
  const dismiss = toastList.dismiss;

  /** A city's names with the sewer pockets set by hand among its underground places (read off the edits: no section is laid out). */
  function withPockets(scope: number | string, names: NameEntry[] | null): NameEntry[] | null {
    if (!names || typeof scope !== 'number') return names;
    const mine = Object.entries(edits.pockets ?? {}).filter(([id]) => id.startsWith(`w:${scope}:`));
    if (!mine.length) return names;
    const extra = mine.map(([id, e]): NameEntry => {
      const [, , sx, sy] = id.split(':').map(Number);
      const what = e.kind === 'none' ? 'No pocket' : e.kind === 'auto' ? 'Sewer pocket' : e.kind.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
      return { id, kind: 'underground', name: `${what} (sewers)`, generated: `${what} (sewers)`, x_ft: (sx + 0.5) * SECTION_FT, y_ft: (sy + 0.5) * SECTION_FT };
    });
    return [...names.filter((n) => !mine.some(([id]) => id === n.id)), ...extra];
  }

  /** A place's name where it is known without asking the generators (else null). */
  function knownName(id: string): string | null {
    if (removedKind(id)) return listedName(id, renames, () => unnamed(id));
    const listed = (l?: { id: string; name: string }[]) => l?.find((g) => g.id === id)?.name;
    // (The place chosen, by its name then: an undo's words come after the name is back.)
    return (renames[id] ?? listed(overlay?.features) ?? edits.created?.find((c) => c.id === id)?.name ?? (here?.id === id ? here.name : undefined) ?? named?.roads.find((r) => r.ids.includes(id))?.name ?? listed(named?.crossings) ?? listed(named?.wharves)) || null;
  }
  /** A place's name for a notice, else what it is: never its id. */
  function nameOf(id: string): string {
    return knownName(id) ?? plainly(id, edits.created?.find((c) => c.id === id)?.kind);
  }

  /**
   * The world's edits changed (here, by an agent, or by undo): apply them to the map, keep the
   * share link, tell mapd (unless it told us), and note it in the history.
   */
  function applyEdits(next: Edits, change: Change, author: string, opts: { record?: boolean; send?: boolean; quiet?: boolean } = {}) {
    const before = edits;
    next = tidy(next);
    const ops = diffEdits(before, next);
    if (!ops.length) return;
    editCount++;
    // (What changed made plain: the undo step and the saved copy must clone.)
    next = plainChanges(next, ops);
    world = { ...world, edits: next };
    view.setEdits(next, true, changedKeys(ops));
    play.setEdits(world);
    Sel.refresh();
    overlay = view.overlay;
    const sel = selection;
    if (sel?.kind === 'feature' && sel.feature.id.startsWith('c:') && !overlay?.features.some((f) => f.id === sel.feature.id)) selection = null;
    // (A created site changed or moved, by an undo too: its card says what and where it is now. A settlement's
    // detail waits for its people: `onOverlay`.)
    else if (sel?.kind === 'feature' && sel.feature.id.startsWith('c:')) {
      const was = sel.feature;
      const now = overlay?.features.find((f) => f.id === was.id);
      if (now && (now.x !== was.x || now.y !== was.y || now.kind !== was.kind || now.name !== was.name || (now.detail !== was.detail && !SETTLEMENT_KINDS.includes(was.kind)))) selection = { kind: 'feature', feature: now };
    }
    // (A created site's building, deleted or undone: its card goes with it.)
    if (sel?.kind === 'building') {
      const k = Number(sel.hit.id.split(':')[1]) - firstCreated;
      const made = edits.created?.[k];
      if (k >= 0 && (!made || made.removed)) selection = null;
      // (A castle's keep in ruins or whole again with it.)
      else if (made?.kind === 'castle' && ops.some((o) => o.field === 'created'))
        void P.below.queryPast(sel.hit.x, sel.hit.y).then((h) => {
          if (h?.kind === 'building' && h.id === sel.hit.id && selection === sel) selection = { kind: 'building', hit: h };
        });
    }
    saveUrl();
    const typing = typingNow();
    const step: Step = { label: describe(change, author, nameOf), author, ops, inverse: opts.record === false ? [] : diffEdits(next, before), ...(typing ? { typing } : {}) };
    // (More of one stretch of typing: the same step, nothing said again.)
    const more = opts.record !== false && undoHistory.extend(step);
    changed(more ? 0 : 1);
    // (The tool's first change puts its one-line hint away.)
    if (author === 'user' && editTool) shell.markUsed(editTool);
    if (opts.send !== false) sync.ops(ops, change);
    if (more) return;
    if (opts.record === false) {
      if (!opts.quiet) toast(step.label);
      return;
    }
    undoHistory.push(step);
    toast(step.label, () => undo(step));
  }

  /** `next` with the values `ops` set made plain data (a value from a component may be a state
   * proxy); the ops carry the same values. A field with ops is never the one in the edits now
   * (the same object is the same field), so it was made for this change and takes the plain
   * values in place: no copy of a field of tens of thousands of objects for a brush stroke. */
  function plainChanges(next: Edits, ops: EditOp[]): Edits {
    const out = { ...next } as Record<string, unknown>;
    for (const op of ops) {
      if (op.op !== 'set' || EDIT_FIELDS[op.field] === 'set') continue;
      const v = $state.snapshot(op.value);
      op.value = v;
      const field = out[op.field];
      if (Array.isArray(field)) {
        const i = field.findIndex((x, k) => ((x as { id?: string })?.id ?? `c:${k}`) === op.key);
        if (i >= 0) field[i] = v;
      } else (field as Record<string, unknown>)[op.key] = v;
    }
    return out as Edits;
  }

  /** The edits with `ops` applied (entries they can't apply to are left alone). */
  function withOps(ops: EditOp[]): Edits {
    return applyOps(edits, ops, (_, err) => console.warn('[edits]', err)).edits;
  }

  function undo(step?: Step) {
    const s = undoHistory.takeUndo(step);
    if (s?.undo) {
      s.undo();
      toast(`Undid: ${s.label}`);
    } else if (s) applyEdits(withOps(s.inverse), { tool: 'undo', label: `Undid: ${s.label}` }, 'user', { record: false });
    // (Past the history, the settlement last added: always asked, since it remakes the world.)
    else if (!step && P.added) P.takeBack(true);
  }

  function redo() {
    const s = undoHistory.takeRedo();
    if (s?.redo) {
      s.redo();
      toast(`Redid: ${s.label}`);
    } else if (s) applyEdits(withOps(s.ops), { tool: 'redo', label: `Redid: ${s.label}` }, 'user', { record: false });
  }

  /** mapd keeps this tab's changes on its disk (`sync.keeps`), as last heard. */
  let syncKeeps = $state(false);
  sync.onWorld = (w, mine) => {
    syncKeeps = sync.keeps;
    // (A copy of the world as it was before a remake, answered late, is not this one's.)
    if (!sameWorld(w, world) || !sameSketch(w.sketch, world.sketch)) return true;
    if (busy) return false;
    const theirs = w.edits ?? {};
    // The first copy after opening the world with the edits this browser kept: when they are
    // not what this mapd (and its store) was last known to have saved (changes only this browser
    // has), or mapd's copy lacks something they hold (a fresh store, a world remade there), the
    // user picks between them and mapd's copy (taken later, `askKept`); else mapd's copy wins,
    // one step that Undo takes back.
    const k = keptCheck?.key === editsKey(world) ? keptCheck : null;
    keptCheck = null;
    if (k && sync.where && diffEdits(k.edits, keepPlaces(k.edits, theirs)).length) {
      const synced = syncedStamp(sync.where, k.key) === editsStamp(k.edits);
      const lacks = diffEdits(k.edits, theirs).some((o) => o.op === 'unset');
      if (!synced || lacks) {
        void askKept(k.edits, theirs);
        return false;
      }
    }
    // mapd's copy of this world keeps the edits made while the app was away; what was changed
    // here meanwhile goes on top (and to mapd). (When that is what the app has, as after a
    // remake whose changes went on while mapd took the world, only mapd needs them.)
    const change: Change = { tool: 'sync', label: 'Kept the changes made here meanwhile' };
    if (!diffEdits(edits, tidy(mine.length ? applyOps(theirs, mine).edits : theirs)).length) {
      if (mine.length) sync.ops(mine, change);
    } else {
      applyEdits(theirs, { tool: 'sync', label: 'Synced changes made elsewhere' }, 'mapd', { record: !!k, send: false });
      if (mine.length) applyEdits(withOps(mine), change, 'user', { record: false });
    }
    // A world opened with its own edits, none kept here: mapd's copy, if other, is asked about.
    const c = openCheck;
    openCheck = null;
    if (c && diffEdits(edits, keepPlaces(edits, c.theirs)).length) void offerOpened(c);
    noteInStep();
    return true;
  };

  /** The edits a world was just opened with, kept in this browser (`key`: their `editsKey`),
   * until mapd's copy of it comes (`sync.onWorld`). */
  let keptCheck: { key: string; edits: Edits } | null = null;

  /** mapd has the edits shown: noted, so that the next time this world opens with them kept
   * here, mapd's copy (if other) is taken as newer without asking. */
  function noteInStep() {
    if (sync.inStep && sync.where) markSynced(sync.where, editsKey(world), editsStamp(world.edits));
  }

  /** mapd's copy (`theirs`) of a world opened with edits only this browser has (`mine`): asked
   * which to keep. Mine replace mapd's copy; mapd's (or none) replace mine, one step that Undo
   * takes back. */
  async function askKept(mine: Edits, theirs: Edits) {
    busy = true;
    asked = [];
    const pick = await pickEdits('mapd', world, theirs, mine).finally(() => (busy = false));
    const meanwhile = asked;
    asked = null;
    if (pick?.replaced) {
      applyEdits(pick.edits, { tool: 'sync', label: changeList(pick.edits).length ? 'Took live sync’s changes over this browser’s' : 'Opened the world without changes' }, 'user', { send: false });
      // (mapd's copy again, with agents' changes that came meanwhile; none: mapd's goes too.)
      if (changeList(pick.edits).length) sync.resync();
      else sync.open(world, true);
      return;
    }
    sync.open(world, true);
    // Changes agents made while the user chose go on top of the edits kept (and back to mapd
    // once it has taken them).
    for (const a of meanwhile) applyEdits(withOps(a.ops), a.change, a.author);
  }
  /** Changes from mapd that came while `askKept` asked (null: not asking). */
  let asked: { ops: EditOp[]; change: Change; author: string }[] | null = null;
  sync.onKept = () => noteInStep();
  sync.onOps = (ops, change, author) => {
    if (asked) asked.push({ ops, change, author });
    else if (!busy) applyEdits(withOps(ops), change, author, { send: false });
  };
  sync.onFocus = (x, y, size) => flyToSize(x, y, size);
  sync.onRemade = (w, gone) => takeRemade(w, gone);
  sync.onRender = async (x, y, size, inside) => {
    if (!inside) return view.capture(x, y, size);
    // (A building or site's level as the agent asked for it; the map goes back as it was.)
    const was = view.interior ? { id: view.interior.interior.id, level: view.interior.currentLevel } : null;
    if (was?.id === inside.id) view.setInteriorLevel(inside.level);
    else if (!(await view.enterBuilding(inside.id, { level: inside.level }))) throw new Error(`${inside.id} has no inside to show`);
    try {
      return await view.capture(x, y, size);
    } finally {
      if (!was) view.exitBuilding();
      else if (was.id === inside.id) view.setInteriorLevel(was.level);
      else await view.enterBuilding(was.id, { level: was.level });
    }
  };
  // Another tab may have its own world open: live sync follows one world at a time.
  let followNotice = 0;
  sync.onFollow = (following) => {
    syncKeeps = sync.keeps;
    // (Changes mapd sent back: what it was last known to have no longer says it has the edits kept.)
    if (!following && sync.unsent && sync.where) markSynced(sync.where, editsKey(world), null);
    if (followNotice) dismiss(followNotice);
    followNotice = following
      ? 0
      : toast('Live sync is following another tab’s world: changes here stay in this browser', undefined, {
          sticky: true,
          action: { label: 'Follow this tab', run: () => sync.follow() },
        });
  };
  let saveNotice = 0;
  sync.onSaveError = (problem) => {
    const had = saveNotice !== 0;
    if (saveNotice) dismiss(saveNotice);
    saveNotice = 0;
    if (problem === 'save') saveNotice = toast('Live sync could not save to disk: it keeps the changes and tries again', undefined, { sticky: true });
    else if (problem === 'switch') toast('Live sync can’t switch to this world until the open one is saved');
    else if (had) toast('Live sync saved the changes it was keeping');
  };
  sync.onStatus = (on) => {
    syncKeeps = sync.keeps;
    if (!on) toast('Live sync off: changes stay in this browser');
    // Agents see the portraits this browser keeps.
    else void shareAssets(assetIds(edits));
  };

  /** Keep the world's edits in this browser once a burst of changes settles (a big world's edits
   * take a while to store), and the world in the address bar (its edits too while they are short;
   * a big sketch only by name, the world kept in this browser) once changes pause and the map is
   * still: a new address costs a frame (the browser updating the tab, ~12-20 ms late), which
   * while panning took the edit bench's 1% lows from ~46 to ~35 fps. Both at once when the page
   * is hidden or closed. */
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let linkTimer: ReturnType<typeof setTimeout> | null = null;
  const LINK_IDLE_MS = 2000;
  const LINK_STILL_MS = 300;
  function saveUrl() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 300);
    if (linkTimer) clearTimeout(linkTimer);
    linkTimer = setTimeout(linkWhenStill, LINK_IDLE_MS);
  }
  function linkWhenStill() {
    if (view.stillMs() >= LINK_STILL_MS) writeLink();
    else linkTimer = setTimeout(linkWhenStill, 250);
  }
  /** A store or a link still to be written. */
  const savePending = () => saveTimer !== null || linkTimer !== null;
  /** What the address keeps of the page's query when it is rewritten: a bench run, and which
   * mapd to reach (`?mapd=0` none: a reload must not reach the default one). */
  const keptSearch = (() => {
    const q = new URLSearchParams();
    if (params.has('bench')) q.set('bench', params.get('bench') || '1');
    if (params.has('mapd')) q.set('mapd', params.get('mapd') ?? '');
    if (params.has('room')) q.set('room', params.get('room') ?? '');
    const t = q.toString();
    return t ? `?${t}` : '';
  })();
  /** The address bar's newest link (an older one finishing later is dropped). */
  let linkSeq = 0;
  function writeLink(): Promise<void> {
    if (linkTimer) clearTimeout(linkTimer);
    linkTimer = null;
    const w = world;
    const seq = ++linkSeq;
    return linkFor(w, keepLinked)
      .then((link) => {
        if (seq !== linkSeq) return;
        if (link.edits) ownLink(editsStamp(w.edits));
        history.replaceState(null, '', location.pathname + keptSearch + link.hash);
      })
      .catch((e) => console.warn('[link]', e));
  }
  function saveNow(): Promise<void> {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    noteInStep();
    return saveEdits(editsKey(world), world.edits ?? {});
  }
  /** The link and the store now. */
  function flushSave(): Promise<void> {
    writeLink();
    return saveNow();
  }

  // The edits this tab's own address carried (by `editsStamp`), kept for the tab's life: a link
  // made a moment before the page went may not have caught up with the edits stored, and a
  // reload must not take it for a link bringing edits of its own.
  const OWN_LINKS = 'ws-own-links';
  function ownLinks(): string[] {
    try {
      const v = JSON.parse(sessionStorage.getItem(OWN_LINKS) ?? '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }
  function ownLink(stamp: string) {
    try {
      sessionStorage.setItem(OWN_LINKS, JSON.stringify([...ownLinks().filter((s) => s !== stamp), stamp].slice(-30)));
    } catch {
      // (No storage: a reload may ask.)
    }
  }

  // Everything made lives in this browser only (unless mapd keeps it on disk): once enough has
  // changed since the world was last downloaded, the user is reminded to download it, once a
  // page and world.
  const REMIND_CHANGES = 30;
  const REMIND_AFTER_MS = 30 * 60 * 1000;
  const reminded = new Set<string>();
  /** Changes to this world since it was last downloaded (the Library shows them). */
  let unexportedCount = $state(0);
  function changed(count = 1) {
    const key = editsKey(world);
    const u = noteChanges(key, count);
    unexportedCount = u.n;
    // (Started over, or all of it undone: nothing to keep.)
    if (!changeList(world.edits).length) return;
    if (sync.keeps || benchRunning || savesToAccount() || reminded.has(key) || (u.n < REMIND_CHANGES && Date.now() - u.since < REMIND_AFTER_MS)) return;
    reminded.add(key);
    toast('Your changes to this world are kept only in this browser: download the world file to keep a copy', undefined, { sticky: true, action: { label: 'Download', run: () => void downloadWorld() } });
  }

  /** Download the open world (with its pictures): its changes are then kept outside the browser. */
  async function downloadWorld() {
    const w = world;
    await download(w, `world-${w.seed}`);
    noteExported(editsKey(w));
    reminded.delete(editsKey(w));
    if (w === world) unexportedCount = 0;
  }

  /** Copy a link that opens this world in any browser (the address bar may only name it). */
  async function copyLink() {
    const w = world;
    const link = shareHash(w);
    const url = link.then(({ hash }) => `${location.origin}${location.pathname}${hash}`);
    try {
      // (Handed the link to come while the click still counts: some browsers refuse a copy made later.)
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': url.then((u) => new Blob([u], { type: 'text/plain' })) })]);
      else await navigator.clipboard.writeText(await url);
    } catch {
      return void toast('The link could not be copied');
    }
    const { edits: carried } = await link;
    const edited = !!w.edits && Object.keys(w.edits).length > 0;
    toast(
      !edited
        ? 'Link copied'
        : carried
          ? `Link copied, with your changes${assetIds(w.edits).length ? ' (pictures go only in the world file)' : ''}`
          : 'Link copied, without your changes (too many for a link): send the world file for those',
    );
  }

  /** Download a backup of everything this browser keeps (every world, its changes and pictures). */
  async function backupLibrary() {
    await flushSave();
    const blob = await backup({ id: `open-${Date.now().toString(36)}`, name: `Seed ${world.seed} (open at backup)`, file: $state.snapshot(world) as WorldFile, savedAt: Date.now() });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `worldspring-library-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    if (blob.size > 480 * 1024 * 1024) return void toast('This backup is too big to restore in one go: download the worlds you care about one by one too', undefined, { sticky: true });
    noteExported(null);
    reminded.clear();
    unexportedCount = 0;
  }

  /** A backup being restored, asked about first (its edits for worlds this browser has others for). */
  let restoreAsk = $state<RestoreAskState | null>(null);

  /** Restore a backup (from Library); false if cancelled. */
  async function restoreLibrary(b: Backup): Promise<boolean> {
    if (busy) return false;
    await flushSave();
    const plan = await restorePlan(b);
    const c = await new Promise<'keep' | 'replace' | 'cancel'>((choose) => (restoreAsk = { plan, choose }));
    restoreAsk = null;
    if (c === 'cancel') return false;
    const taken = await restore(b, c === 'replace', unbundleAssets);
    // The world open now, if its changes came from the backup: shown (Undo brings back those it had).
    if (taken.includes(editsKey(world))) {
      const e = (await loadEdits(editsKey(world))) ?? {};
      applyEdits(keepPlaces(edits, e), { tool: 'restore', label: 'Restored this world’s changes from the backup' }, 'user');
    }
    toast(`Restored the backup: ${plan.worlds} saved ${plan.worlds === 1 ? 'world' : 'worlds'} added, changes to ${taken.length} ${taken.length === 1 ? 'world' : 'worlds'} taken`);
    return true;
  }

  /** The edits this browser keeps for `w` (by generator version; see `editsKey`). */
  async function storedEdits(w: WorldFile): Promise<Edits | null> {
    return (await loadEdits(editsKey(w))) ?? (w.gen_version === UNVERSIONED_EDITS_GEN ? await loadEdits(worldKey(w)) : null);
  }

  /** A world from another generator asked about (`VersionAsk`), until answered. */
  let versionAsk = $state<VersionAskState | null>(null);
  /** A world has been shown (so a question can be cancelled back to it). */
  let worldShown = false;
  /** An older generator's build sent this world here to be upgraded (`?upgrade`): no question. */
  let upgradeSent = params.has('upgrade');
  /** The note an older generator's build shows was hidden. */
  let pinnedClosed = $state(false);

  /**
   * A world made with another generator than this build's: sent to the build for its version
   * (the newer one, or the one it was made with if the user asks), or upgraded to this one. Null
   * when the page is going elsewhere or the user cancelled.
   */
  async function settleVersion(w: WorldFile, from: Source | null): Promise<WorldFile | null> {
    // (Its edits are kept where that build looks for them: what an opened world brings is asked
    // about here, over those this browser keeps for that version.)
    const goTo = async (gen: number | null, search = '') => {
      let e = w.edits ?? {};
      if (from) {
        const pick = await pickEdits(from, w, e, (await storedEdits(w)) ?? {});
        if (!pick) return null;
        e = pick.edits;
        if (pick.replaced || Object.keys(e).length) await saveEdits(editsKey(w), e);
      } else if (Object.keys(e).length) await saveEdits(editsKey(w), e);
      const { edits: _, ...bare } = w;
      location.href = await buildUrl(Object.keys(e).length ? { ...bare, edits: e } : bare, gen, search);
      return null;
    };
    if (w.gen_version > GEN_VERSION) return goTo(null);
    const edits = w.edits ?? (await storedEdits(w));
    const edited = !!edits && Object.keys(edits).length > 0;
    // (A play session its generator keeps for it, by that generator's hash: upgraded, play starts
    // afresh, so it is a reason to ask too.)
    const own = await ownHash(w);
    const played = !!own && hasSession(await loadSession(own));
    const anew = renumberedSince(w.gen_version);
    const reshaped = reshapedSince(w.gen_version);
    const kept = (await keptVersions()).includes(w.gen_version);
    // Development (bumped often), the newest build sent an upgrade, or nothing to lose: upgrade.
    const sent = upgradeSent;
    upgradeSent = false;
    if (!import.meta.env.DEV && !sent && (edited || played)) {
      for (;;) {
        const c = await new Promise<VersionChoice>((choose) => (versionAsk = { from: w.gen_version, kept, edited, played, anew, reshaped, canCancel: worldShown, choose }));
        versionAsk = null;
        if (c === 'cancel') return null;
        if (c === 'made') return goTo(w.gen_version);
        if (c === 'upgrade') break;
        await download({ ...w, ...(edits ? { edits } : {}) }, `world-${w.seed}-v${w.gen_version}`);
      }
    }
    // (Said once the world is made: `generate`.)
    const laid = new Set<string>();
    upgrading = { from: w.gen_version, anew, reshaped, played, laid, made: kept ? () => void goTo(w.gen_version) : null };
    // What was made on towns and sites a generator since makes anew is set aside (the version it
    // was made with keeps its own, as made).
    const settle = (e: Edits) => {
      const next = anew ? (upgradeEdits(e, w.gen_version)?.edits ?? e) : e;
      const before = laidAside(e);
      for (const k of laidAside(next)) if (!before.includes(k)) laid.add(k);
      return next;
    };
    // Upgraded: edits it brings, else those already made on this generator, else its own. (An
    // opened world brings its own, or none: asked about once it is upgraded.)
    const up = { ...w, gen_version: GEN_VERSION };
    if (from) {
      // (Those this browser kept on that version are offered as its own, if none here.)
      upgradedMine = w.edits ? null : edits && settle(edits);
      return w.edits ? { ...up, edits: settle(w.edits) } : up;
    }
    // (None made there, or all taken away again: those made on its own version come.)
    const stored = w.edits ? null : await storedEdits(up);
    const already = stored && Object.keys(stored).length ? stored : null;
    const mine = w.edits ? settle(w.edits) : (already ?? (edits && settle(edits)));
    if (already) {
      upgrading = null;
      toast(`Opened the changes already made to this world on version ${versionLabel(GEN_VERSION)} (version ${versionLabel(w.gen_version)} keeps its own)`);
    }
    return mine && Object.keys(mine).length ? { ...up, edits: mine } : up;
  }

  /** What the world's changes keep on places no longer on the map, by place (Gazetteer). */
  const asideGroups = $derived(asideList(edits));

  let upgrading: Upgrade | null = null;
  /** The notice of the last upgrade (its toast id), while it shows. */
  let upgradeToast: number | null = null;

  /** In an older generator's build: open this world in the newest, upgraded. */
  async function upgradeToNewest() {
    if (linkTimer) clearTimeout(linkTimer);
    linkTimer = null;
    await saveNow();
    location.href = await buildUrl(world, null, '?upgrade=1');
  }

  /** Where a world being opened came from: it brings its own edits, or none, and the user is
   * asked before they replace those this browser has for it. */
  /** The question `pickEdits` asks, until answered (`sync`: mine are mapd's copy). */
  let openAsk = $state<OpenAskState | null>(null);
  /** An older version's edits this browser kept for a world opened and upgraded (`settleVersion`). */
  let upgradedMine: Edits | null = null;
  /** A world opened with its own edits where this browser had none: mapd's copy, when it comes,
   * is checked against them (`offerOpened`). */
  let openCheck: { from: Source; theirs: Edits } | null = null;

  /** mapd's copy of a world just opened differs from the edits it brought: asked which to keep. */
  async function offerOpened(c: { from: Source; theirs: Edits }) {
    const pick = await pickEdits(c.from, world, c.theirs, edits, true);
    if (!pick?.replaced) return;
    openedOver(world);
    const what = c.from === 'link' ? 'link' : c.from === 'library' ? 'saved world' : 'file';
    applyEdits(keepPlaces(edits, pick.edits), { tool: 'open_edits', label: changeList(pick.edits).length ? `Opened the changes the ${what} brought` : 'Opened the world without changes' }, 'user');
  }

  /**
   * The edits an opened world `w` brings (`theirs`) against those this browser has for it
   * (`mine`): taken if they are the same or there are none here, else the user picks (never
   * merged). `replaced`: mine gave way. Null if cancelled.
   */
  async function pickEdits(from: Source, w: WorldFile, theirs: Edits, mine: Edits, sync = false): Promise<{ edits: Edits; replaced: boolean } | null> {
    if (!Object.keys(mine).length) return { edits: theirs, replaced: false };
    // (The same, but for sites removed here keeping their places.)
    if (!diffEdits(mine, keepPlaces(mine, theirs)).length) return { edits: mine, replaced: false };
    for (;;) {
      const c = await new Promise<OpenChoice>((choose) => (openAsk = { from, sync, mine: changeList(mine), theirs: changeList(theirs), canCancel: worldShown && from !== 'mapd', choose }));
      openAsk = null;
      if (c === 'cancel') return null;
      if (c === 'mine') return { edits: mine, replaced: false };
      if (c === 'theirs') return { edits: theirs, replaced: true };
      if (c === 'clean') return { edits: {}, replaced: true };
      // (Mine kept as a file first; then asked again.)
      const base = worldShown && sameWorld(w, world) ? world : w;
      const { edits: _, ...bare } = base;
      await download({ ...bare, edits: mine }, `world-${w.seed}-mine`);
    }
  }

  /** `w` with the sketch being drawn (or else the world's), stretched from the map size it was
   * drawn at to `w`'s. */
  function withSketch(w: WorldFile): WorldFile {
    const [src, from] = sketchOn ? [$state.snapshot(sketcher.strokes), sketchSize] : [$state.snapshot(world.sketch?.strokes ?? []), mapSize(world.params)];
    const to = mapSize(w.params);
    const strokes = scaleStrokes(src, to[0] / from[0], to[1] / from[1]);
    const { sketch: _, ...rest } = w;
    return strokes.length ? { ...rest, sketch: { strokes } } : rest;
  }

  /** What generating `w` would do to the changes made on the world shown (asked about first): remake
   * this world round them (`regen`: its sketch redrawn), or make another world and leave them with
   * this one (`newworld`: a new seed or settings, asked about for a play session too); null when
   * there are none, or nothing moves. */
  function remakeOf(w: WorldFile): Remake | null {
    const edited = Object.keys(edits).length > 0;
    if (!worldShown || (!edited && !play.hasSession)) return null;
    if (!sameWorld(w, world)) return 'newworld';
    // (A world made with another generator: its own question was asked, `settleVersion`.)
    if (world.gen_version !== w.gen_version) return null;
    // (A play session alone comes along unasked: what it couldn't bring is said after.)
    return edited && !sameSketch(w.sketch, world.sketch) ? 'regen' : null;
  }

  /** A remade world's edits with their keys moved to the places they were made on, and how many
   * moved with them, were set aside, or were set aside with a place taken away on purpose
   * (`t0::remap::follow`). */
  type Followed = { edits: Edits; kept: number; parked: number; removed: number };

  /** A settlement taken away on purpose by a remake: its feature id, its name and its layout
   * number in the world shown. */
  type Gone = { id: string; name: string; li: number };

  /** Worlds made (or remade) here: names looked up for one world are asked again for the next. */
  let worldsMade = $state(0);

  /** How long the last world took to generate (s), as the Generate button says. */
  let genSeconds = $state<number | null>(Number(stored('ui.genSeconds')) || null);

  /** What the last remake did with the changes (null: nothing moved), for a caller that says so
   * itself (`generate`'s `quiet`). */
  let lastFollowed: Followed | null = null;
  /** What the last remake did with the play session (null: none came along, or the world's own
   * came back as it was). */
  let lastCarried: Carried | null = null;
  /** How many changes the last remake made itself (`editCount`): 1 when the changes moved. */
  let remapCount = 0;

  /** How `generate` makes a world (each false or null when left out; `gone`: the settlements a
   * redrawn sketch takes away on purpose, whose changes are set aside, never handed to a
   * neighbour; `upgrade`: one settled before a question, said once the world is made; `remade`:
   * mapd remade it (an agent's sketch change): mapd's copy of its edits, which followed their
   * places there as they do here, is the one kept; `exact`: the world shown with the sketch and
   * edits given, the account's copy merged here: made anew round them, the edits not moved). */
  type GenerateOptions = { keepSketch?: boolean; from?: Source | null; confirmed?: boolean; quiet?: boolean; gone?: Gone[]; upgrade?: Upgrade | null; remade?: boolean; exact?: boolean; name?: string };

  /**
   * Generate `w`. `keepSketch`: with the sketch being drawn (or else the world's), stretched
   * from the map size it was drawn at to `w`'s (a file opened or imported brings its own).
   * Remaking the world shown round its changes, or leaving them for another world, is asked
   * about first unless `confirmed`. `quiet`: no notice of what the changes did or what the sketch
   * can't follow (the caller says so: `lastFollowed`). False if it wasn't generated (asked,
   * cancelled, busy, or it couldn't be made).
   */
  async function generate(w: WorldFile, o: GenerateOptions = {}): Promise<boolean> {
    const { keepSketch = false, from = null, confirmed = false, quiet = false, gone = [] } = o;
    if (busy) return false;
    lastFollowed = null;
    lastCarried = null;
    remapCount = 0;
    upgrading = null;
    if (w.gen_version !== GEN_VERSION) {
      busy = true;
      const settled = await settleVersion(w, from).finally(() => (busy = false));
      if (!settled) return false;
      w = settled;
    }
    // (Settled before a question asked here: carried to the answer.)
    const upgrade = (upgrading as Upgrade | null) ?? o.upgrade ?? null;
    upgrading = null;
    const asked = w;
    if (keepSketch) w = withSketch(w);
    const remake = from || confirmed ? null : remakeOf(w);
    if (remake) {
      ask(remake, () => void generate(asked, { ...o, confirmed: true, upgrade }));
      return false;
    }
    // (Generated from sketch mode, the sketch carried: the trace picture stays with it; see below.)
    const fromSketch = sketchOn && keepSketch;
    if (sketchOn) leaveSketch();
    // (Opened from the Library, it stays there.)
    if (shell.tabs.world !== 'library') shell.tabs.world = 'generate';
    // (The world being left keeps its last changes.)
    if (savePending()) flushSave();
    busy = true;
    // (A check left from an earlier open is not this one's.)
    keptCheck = null;
    // The world shown regenerated (or redrawn) keeps its edits; another has those this browser
    // kept for it. A world opened (a file, a saved world, a link) brings its own edits, or none:
    // where they differ from those, the user picks.
    // (A world just upgraded is never the one shown: it brings the edits made on its version.)
    // (Exact: taken as another world is, with the edits it brings and no question.)
    const shown = !o.exact && !upgrade && worldShown && sameWorld(w, world) && world.gen_version === w.gen_version;
    const redrawn = shown && !sameSketch(w.sketch, world.sketch);
    const before = overlay;
    // (Not opened: the edits an upgrade carried over, else those kept.)
    let mine = shown ? (world.edits ?? {}) : from ? ((await storedEdits(w)) ?? {}) : (w.edits ?? (await storedEdits(w)) ?? {});
    const keptHere = !shown && (!!from || !w.edits);
    if (from && !Object.keys(mine).length && upgradedMine) mine = upgradedMine;
    upgradedMine = null;
    let kept = mine;
    let replaced = false;
    openCheck = null;
    if (from) {
      const pick = await pickEdits(from, w, w.edits ?? {}, mine);
      if (!pick) {
        // (Kept as it was; agents' changes that came meanwhile were set aside: asked for again.)
        busy = false;
        sync.retake();
        sync.resync();
        return false;
      }
      ({ edits: kept, replaced } = pick);
      // (Sites made here keep their places, removed: the ids after them are indices.)
      if (replaced) kept = keepPlaces(mine, kept);
      if (!Object.keys(mine).length && Object.keys(kept).length) openCheck = { from, theirs: kept };
      // (Its edits over those this browser had: the account's copy of it no longer stands for them.)
      if (diffEdits(mine, kept).length) openedOver(w);
    }
    // Another world, while a game is hosted here: the game is left first. (Its link would carry
    // this world to the server, which keeps what the GM sends as the game's world.)
    if (play.hosting && !sameWorld(w, world)) {
      play.leaveRoom();
      toast('Stopped hosting: that game plays the world you left. Host it again from World › Library.', undefined, { ms: 10000 });
    }
    // Edits restored from a backup replace mapd's copy of the world too (asked for then).
    const restored = !shown && takeRestored(editsKey(w)) && kept === mine;
    // (Another world's history can't be undone here, nor this one's from before it was redrawn:
    // its steps name places by their old numbers.)
    if (!shown || redrawn) undoHistory.clear();
    const { edits: _, ...bare } = w;
    world = Object.keys(kept).length ? { ...bare, edits: kept } : bare;
    // (A trace picture belongs to the world it was laid over: another world opened or made drops it.)
    if (!shown && !fromSketch && !o.exact) {
      underlay.remove();
      townUnderlay.remove();
      tracer.dropPicture();
    }
    unexportedCount = unexported(editsKey(world))?.n ?? 0;
    selection = null;
    saveUrl();
    // Redrawn: names and notes follow features that moved, and changes inside places follow
    // those laid out alike (when the edits kept are the ones made on the world shown); the
    // generators have them so before anything is made.
    let moved: Followed | null = null;
    const following = redrawn && kept === mine && !!before;
    // The play session follows too, its places by the same map (the world as it was keeps its
    // own); taken out while the world shown can still be read.
    const carry = following ? await play.carryOut((li) => layoutAt(before!, kept, li)) : null;
    const played = carry ? sessionLayouts(carry.state) : [];
    let carried: Carried | null = null;
    // The world's own places changes (or play) are made on, as generated here (their
    // fingerprints), so that only those laid out the same in the remade world keep them.
    const was = following ? ((await view.gen.remakePrints(kept, played)) ?? []) : [];
    // (`t0::remap`, in the generator remaking the world: what it has of the world before is its
    // places as shown, `before`, and `was`.)
    const follow = async (): Promise<Edits | null> => {
      const { features, first_created, layout_ids } = before!;
      const r = await view.gen.follow({ edits: kept, before: { features, first_created, layout_ids }, was, gone, played });
      if (!r || 'error' in r) console.error('[remake] the changes could not follow their places:', r);
      const remade = r && !('error' in r) ? r : null;
      if (carry) carried = carrySession(carry, (li) => remade?.targets[played.indexOf(li)] ?? null);
      const f = remade?.followed;
      if (!f) return null;
      moved = { edits: applyOps(kept, f.ops).edits, kept: f.kept, parked: f.parked, removed: f.removed };
      return moved.edits;
    };
    // Upgraded across a generator that makes towns and sites anew: towns laid out by hand come back
    // where they were laid (`restoreLaid`), the ways down in buildings made by hand are in them again (`restoreHosts`), and those drawn in the sketch take
    // back what was made on them (they stand where drawn in both).
    let pinned: Edits | null = null;
    const repin = async (o: Overlay): Promise<Edits | null> => {
      const drawn = restorePinned(kept, o.features, w.sketch?.strokes ?? [])?.edits ?? null;
      const laid = restoreLaid(drawn ?? kept, o, upgrade!.laid)?.edits ?? drawn;
      return (pinned = (await restoreHosts(laid ?? kept, o, async (x, y) => (await view.gen.pick(x, y, 0)).find((t) => t.kind === 'building')?.id ?? null))?.edits ?? laid);
    };
    const started = performance.now();
    try {
      // (The view applies the world's edits: names, created sites, hidden labels.)
      await view.loadWorld(world, following ? follow : upgrade?.anew ? repin : undefined);
      overlay = view.overlay;
      // (The edits came with the world, before its generators had them: ask the fences again.)
      Q.askChangedFences();
      // (Edits the user chose over those kept replace mapd's copy too; so do those carried over
      // to the world remade, over any copy kept of it from before.)
      const replacing = !o.remade && (replaced || restored || following);
      // (Edits this browser kept, shown as they were: checked against mapd's copy when it comes.)
      keptCheck = keptHere && !replacing && !o.remade && !openCheck && kept === mine && Object.keys(kept).length ? { key: editsKey(world), edits: kept } : null;
      sync.open(world, replacing);
      const how = await play.setWorld(world, view.geom!.world_hash, carried);
      lastCarried = how === 'carried' ? carried : null;
      worldShown = true;
      worldsMade++;
      // (Take back belongs to the world it was offered in: another world, or this one drawn
      // otherwise, drops it.)
      if (P.added && !P.isAddedWorld(P.added)) P.clearAdded();
      // (So do settlement changes waiting for a remake of another world.)
      if (Q.waiting && Q.waiting.key !== Q.waitKey(world)) Q.waiting = null;
      genSeconds = Math.max(1, Math.round((performance.now() - started) / 1000));
      store('ui.genSeconds', String(genSeconds));
    } catch (e) {
      // Nothing is written for a world that wasn't made: the address and the store keep the one
      // before, so a reload goes back to it.
      console.error('[generate]', e);
      if (saveTimer) clearTimeout(saveTimer);
      if (linkTimer) clearTimeout(linkTimer);
      saveTimer = linkTimer = null;
      toast('This world could not be opened: reload the page to go back', undefined, { sticky: true });
      return false;
    } finally {
      busy = false;
    }
    // (mapd's copy may have come while the world was loading.)
    sync.retake();
    if (replaced) {
      // One step, so Undo brings back the changes this browser had; not when the sketch was
      // redrawn: those name places by the other sketch's numbers.
      const label = o.name ? `Opened “${o.name}”${changeList(kept).length ? ' with its changes' : ', without changes'}` : changeList(kept).length ? `Opened the changes the ${from === 'link' ? 'link' : from === 'library' ? 'saved world' : 'file'} brought` : 'Opened the world without changes';
      if (redrawn) toast(label);
      else {
        const step: Step = { label, author: 'user', ops: diffEdits(mine, kept), inverse: diffEdits(kept, mine) };
        undoHistory.push(step);
        toast(label, () => undo(step));
      }
    } else if (o.name) toast(`Opened “${o.name}”`);
    if (redrawn) changed();
    const m = moved as Followed | null;
    if (m) {
      const changes = (k: number) => `${k} ${k === 1 ? 'change' : 'changes'}`;
      const label = m.parked
        ? `${m.kept ? `Kept ${changes(m.kept)} with the remade world; ` : ''}${changes(m.parked)} set aside: their places came out differently`
        : `Kept ${changes(m.kept)} with the remade world`;
      // (Only what moved: changes made here while the world was generating stay.)
      const n = editCount;
      applyEdits(applyOps(edits, diffEdits(kept, m.edits)).edits, { tool: 'reanchor', label }, 'user', { record: false, quiet });
      remapCount = editCount - n;
      lastFollowed = m;
    }
    const p = pinned as Edits | null;
    if (p) applyEdits(applyOps(edits, diffEdits(kept, p)).edits, { tool: 'upgrade', label: 'Upgraded' }, 'user', { record: false, quiet: true });
    // (Said when something of the user's came along, or play stays behind; the last world's
    // notice goes.)
    if (upgradeToast !== null) dismiss(upgradeToast);
    upgradeToast = null;
    // (Where the land changed it is said of a world with nothing made on it too, for a while.)
    if (upgrade && (Object.keys(kept).length || upgrade.played || upgrade.reshaped)) upgradeToast = toast(upgradeSaid(upgrade, asideCount(edits), Object.keys(kept).length > 0), undefined, { ...(Object.keys(kept).length || upgrade.played ? { sticky: true } : { ms: 15_000 }), ...(upgrade.made ? { action: { label: `Open as version ${versionLabel(upgrade.from)} made it`, run: upgrade.made } } : {}) });
    const said = playSaid(lastCarried);
    if (said && !quiet) toast(said, undefined, { ms: 12_000 });
    const n = overlay?.conflicts?.length ?? 0;
    if (w.sketch && n && !quiet) toast(`The world follows your sketch, with ${n} ${n === 1 ? 'exception' : 'exceptions'}: see Sketch`);
    return true;
  }

  // Sketch mode: draw over the map, see a quick preview of the world it makes, generate it.
  // The preview follows the World and Biomes settings as edited (`draft`), and the sketch
  // stretches when the map's size changes.
  const sketcher = new Sketcher();
  // The sketch tools' settings (the sketcher keeps one set for its whole life and follows these).
  let sketchSettings = $state<ToolSettings>(structuredClone(sketcher.settings));
  $effect(() => {
    sketcher.settings = $state.snapshot(sketchSettings) as ToolSettings;
  });
  // A pin takes the name typed for it, then the box clears.
  $effect(() => {
    void sketchVersion;
    if (sketcher.settings.name !== sketchSettings.name) sketchSettings.name = sketcher.settings.name;
  });
  if (import.meta.env.DEV) (window as unknown as { __sketcher: Sketcher }).__sketcher = sketcher;
  let draft = $state<{ seed: number; params: WorldParams } | null>(null);
  // The World panel's settings, kept here while the panel is shut; edits reach the sketch
  // preview through onDraft (the call itself depends on nothing here).
  const worldDraft = new WorldDraft();
  $effect(() => worldDraft.follow(world));
  $effect(() => {
    const s = worldDraft.seed >>> 0;
    const params = $state.snapshot(worldDraft.p) as WorldParams;
    untrack(() => onDraft(s, params));
  });
  /** Map size (mi) of a world's parameters. */
  const mapSize = (p: Partial<WorldParams>): [number, number] => [p.width_mi ?? DEFAULT_PARAMS.width_mi, p.height_mi ?? DEFAULT_PARAMS.height_mi];
  /** The map size (mi) the strokes being drawn are at. */
  let sketchSize: [number, number] = [DEFAULT_PARAMS.width_mi, DEFAULT_PARAMS.height_mi];

  /** The world the settings panel describes (not generated yet), without sketch or edits. */
  function draftWorld(): WorldFile {
    const { edits: _, sketch: __, ...rest } = world;
    // (From the panel's draft itself: `draft` follows it only once effects run, after the
    // handler that changed it, e.g. Random setting a seed and generating at once.)
    return { ...rest, seed: worldDraft.seed >>> 0, params: $state.snapshot(worldDraft.p) as WorldParams };
  }

  function onDraft(seed: number, params: WorldParams) {
    draft = { seed, params };
    if (!sketchOn) return;
    fitSketch();
    requestPreview();
  }

  /** Stretch the strokes to the settings' map size, if it changed. */
  function fitSketch() {
    const [w, h] = mapSize(draft?.params ?? world.params);
    if (w === sketchSize[0] && h === sketchSize[1]) return;
    const [ow, oh] = sketchSize;
    sketchSize = [w, h];
    view.sketchLayer?.setMapSize(w * 5280, h * 5280);
    underlay.setMap(w * 5280, h * 5280);
    // The view stretches with the drawing (it stays where it was on screen); a bigger map
    // can be zoomed out to as a whole.
    const [sx, sy] = [w / ow, h / oh];
    view.cam.minZoom = Math.min(view.cam.minZoom, view.cam.fitZoom(w * 5280, h * 5280, 0.5));
    view.cam.set({ cx: view.cam.cx * sx, cy: view.cam.cy * sy, zoom: Math.max(view.cam.minZoom, view.cam.zoom - Math.log2(Math.sqrt(sx * sy))) });
    sketcher.rescale(w / ow, h / oh);
  }
  let sketchOn = $state(false);
  let sketchVersion = $state(0);
  let sketchConflicts = $state<Conflict[]>([]);
  let previewStatus = $state('');
  let showPreview = $state(true);
  const preview = new SketchPreview({
    live: () => sketchOn,
    worldJson: () => {
      const strokes = $state.snapshot(sketcher.strokes);
      const base = draftWorld();
      return JSON.stringify(strokes.length ? { ...base, sketch: { strokes } } : base);
    },
    status: (text) => (previewStatus = text),
    shown: (r) => {
      view.sketchLayer?.setPreview(r.rgba, r.w, r.h);
      sketchConflicts = r.conflicts;
    },
  });
  // The sketch as it stands (being drawn, or the world's), for the settings panel.
  const sketchStrokes = $derived<Stroke[]>(sketchOn ? (void sketchVersion, sketcher.strokes) : (world.sketch?.strokes ?? []));

  function enterSketch() {
    if (busy || playOn) return;
    // (With the settlement changes waiting for a remake: generating the sketch makes them.)
    sketcher.load(Q.waitingSketch());
    sketchSize = mapSize(world.params);
    const layer = view.enterSketch(sketcher);
    if (!layer) return;
    underlay.setMap(sketchSize[0] * 5280, sketchSize[1] * 5280);
    underlay.adjust = false;
    layer.showPreview = showPreview;
    sketcher.onDraw = () => layer.invalidate();
    sketcher.onChange = () => {
      sketchVersion++;
      layer.invalidate();
      requestPreview();
    };
    selection = null;
    sketchConflicts = overlay?.conflicts ?? [];
    sketchOn = true;
    // Settings changed but not generated yet: the sketch takes their map size now.
    fitSketch();
    requestPreview(0);
  }

  /** Leave sketch mode; `apply`: generate the world the sketch and settings describe. */
  /** A world mapd remade (an agent changed the sketch and regenerated it), not loaded yet. */
  let remadeWaiting: { w: WorldFile; gone: Gone[] } | null = null;
  let remadeNotice = 0;

  /**
   * mapd remade the world shown: it is loaded as a remake made here is (its changes following
   * their places, the play session carried). Strokes not generated, a site's design not saved or
   * a session being played are asked about first; else it loads at once.
   */
  function takeRemade(w: WorldFile, gone: Gone[]) {
    remadeWaiting = { w, gone };
    if (remadeNotice) dismiss(remadeNotice);
    remadeNotice = 0;
    // (While a world is being made: once it is.)
    if (busy) return void setTimeout(() => remadeWaiting?.w === w && takeRemade(w, gone), 500);
    const drops = [sketchDirty() ? 'drops the sketch strokes not generated yet' : '', D.designer?.dirty ? 'drops this site’s unsaved design' : ''].filter(Boolean);
    if (drops.length) shell.ask = { kind: 'remade', proceed: () => void loadRemade(), drops: drops.join(' and ') };
    else void loadRemade();
  }

  /** Not loaded now: a notice keeps it at hand (changes made here meanwhile stay in this browser). */
  function remadeLater() {
    if (!remadeWaiting) return;
    remadeNotice = toast('An agent remade this world: changes here stay in this browser until it is loaded', undefined, { sticky: true, action: { label: 'Load it', run: () => void loadRemade() } });
  }

  async function loadRemade() {
    const r = remadeWaiting;
    if (!r || busy) return;
    remadeWaiting = null;
    if (remadeNotice) dismiss(remadeNotice);
    remadeNotice = 0;
    if (sketchOn) leaveSketch();
    if (D.designer) D.closeDesigner();
    const wasPlaying = playOn;
    stopPlay();
    // (The remade world, round the edits shown: they follow their places as they did in mapd,
    // whose copy is then taken.)
    const { edits: _, ...bare } = r.w;
    if (!(await generate(bare, { confirmed: true, quiet: true, gone: r.gone, remade: true }))) return;
    if (wasPlaying) void startPlay();
    const m = lastFollowed as Followed | null;
    const count = (n: number) => `${n} ${n === 1 ? 'change' : 'changes'}`;
    const said = playSaid(lastCarried);
    toast(`An agent remade the world.${m?.kept ? ` Kept ${count(m.kept)} with it.` : ''}${m?.parked ? ` ${count(m.parked)} set aside: their places came out differently.` : ''}${said ? ` ${said}` : ''}`);
  }

  function exitSketch(apply: boolean) {
    if (apply) void generate(draftWorld(), { keepSketch: true });
    else leaveSketch();
  }

  /** The sketch being drawn differs from the world's (strokes not generated yet). */
  function sketchDirty(): boolean {
    return sketchOn && JSON.stringify($state.snapshot(sketcher.strokes)) !== JSON.stringify(Q.waitingSketch());
  }

  function leaveSketch() {
    view.exitSketch();
    sketchOn = false;
    tracer.release();
    preview.stop();
  }

  /** A quick preview of the world the current strokes make, soon (later strokes win). */
  function requestPreview(delay = 250) {
    preview.request(delay);
  }

  function setShowPreview(on: boolean) {
    showPreview = on;
    if (view.sketchLayer) {
      view.sketchLayer.showPreview = on;
      view.sketchLayer.invalidate();
    }
  }

  function settlementName(index: number): string {
    const n = settlements.length;
    const f = index < n ? settlements[index] : sites[index - n];
    if (f) return renames[f.id] ?? f.name;
    const c = index >= firstCreated ? edits.created?.[index - firstCreated] : undefined;
    return c ? (renames[c.id] ?? c.name) : 'a settlement';
  }

  /** Rename a place; an empty name goes back to the generated one. A building drawn by hand
   * keeps its name in its entry (its label and the building itself show it). */
  function rename(id: string, name: string) {
    const drawn = drawnBuilding(id);
    if (drawn && name) {
      const all = { ...renames };
      delete all[drawn.id];
      delete all[`b:${layoutIndexOf(drawn.id)}:0`];
      const created = (edits.created ?? []).map((x) => (x.id === drawn.id ? { ...x, name } : x));
      return applyEdits({ ...edits, renames: all, created }, { tool: 'update_building', id: drawn.id, name }, 'user');
    }
    const all = { ...renames };
    for (const k of stretchesOf(id)) {
      if (name) all[k] = name;
      else delete all[k];
    }
    applyEdits({ ...edits, renames: all }, { tool: 'rename_feature', id, name }, 'user');
  }

  // What is open: one section's panel at a time (the shell's state), each on its tab.
  const placeOn = $derived(shell.section === 'edit' && shell.tabs.edit === 'sites');
  const scatterOn = $derived(shell.section === 'edit' && shell.tabs.edit === 'scatter');
  const buildOn = $derived(shell.section === 'edit' && shell.tabs.edit === 'build');
  const townOn = $derived(shell.section === 'edit' && shell.tabs.edit === 'town');
  const groundOn = $derived(shell.section === 'edit' && shell.tabs.edit === 'ground');
  /** Sites underground can be designed, but not while playing. */
  const canDesign = $derived(!!inside && /^[uby]:/.test(inside.id) && !playOn);
  /** Objects inside: where Rooms would take the user, if anywhere. */
  /** Down in a city's sewers: Rooms shows the section's pocket card (no rooms to design here). */
  const canPocket = $derived(!!inside && inside.id.startsWith('w:') && !playOn);
  const scatterInside = $derived<'building' | 'site' | 'other' | null>(!inside ? null : !canDesign ? 'other' : inside.id.startsWith('b:') ? 'building' : 'site');

  /** From Objects inside a building or site: Rooms, on its Furniture (Props) tool. */
  function furnishHere() {
    D.designSettings = { ...D.designSettings, mode: 'prop' };
    go('edit', 'design');
  }

  /** "Pick on map" (where an NPC is), waiting for its click. */
  let pickTool: PointerTool | null = null;

  /** The map's pointer goes to the first of: a place being picked, a site being placed, the
   * designer, the Build or Scatter tool, play's tools while a session runs. */
  function syncTool() {
    const buildTool = B.tool();
    const selTool = B.buildArmed && B.buildMode === 'select' ? Sel.arm() : null;
    if (!selTool && Sel.tool) Sel.disarm();
    const town = townOn && townUnderlay.adjust && townUnderlay.visible ? T.townTraceTool : T.streetPlan ? T.streetTool : T.townTool;
    view.tool = pickTool ?? P.placeTool ?? D.designer ?? (L.linkOn ? L.linkTool : null) ?? selTool ?? buildTool ?? town ?? G.groundArmed ?? S.scatterArmed?.tool ?? (playOn ? play : null);
  }

  /** Open a section (on a tab), or with null shut the panel. New sketch strokes or a site's
   * unsaved design that would be dropped are asked about first. */
  function go(to: Section | null, tab?: string) {
    const t = to && to !== 'play' ? (tab ?? shell.tabs[to]) : tab;
    if (busy && (to === 'edit' || to === 'play')) return to === 'play' ? toast('The map is still being made') : undefined;
    if (to === 'edit' && t === 'design' && !D.designer && !canDesign && !canPocket && !L.canLink && !L.linkOn) return toast(playOn ? 'Stop playing to design a site' : 'Go into a building, or down into a dungeon, cave or mine, to design it');
    const keepSketch = to === 'world';
    const keepDesign = to === 'edit' && t === 'design';
    if (sketchOn && !keepSketch && sketchDirty()) return ask('sketch', () => go(to, tab));
    if (D.designer?.dirty && !keepDesign) return ask('design', () => go(to, tab));
    if (sketchOn && !keepSketch) leaveSketch();
    if (D.designer && !keepDesign) D.closeDesigner();
    const editTab = to === 'edit' ? t : null;
    // (Moving on from Places puts its "Added X" line away.)
    if (editTab !== 'sites') P.clearPlaced();
    if (editTab !== 'scatter') S.disarmScatter();
    if (editTab !== 'build') B.disarmBuild();
    if (editTab !== 'town') T.disarmTown();
    if (editTab !== 'ground') G.disarmGround();
    if (editTab !== 'sites') P.disarmPlace();
    if (editTab !== 'design') L.disarmLinks();
    // (Where no rooms can be designed, Rooms puts ways across down.)
    else if (!D.designer && !canDesign && !canPocket) L.linkOn = true;
    pickTool = null;
    if (to && to !== shell.section) {
      shell.collapsed = false;
      shell.card = false;
      shell.snap = shell.phone && to === 'edit' ? 'peek' : 'half';
    }
    // (Places with nothing picked: a phone's sheet comes up to its tiles.)
    if (shell.phone && editTab === 'sites' && !placePicked()) shell.snap = 'half';
    shell.section = to;
    // (Play has menus, not tabs: `go('play', 'online')` opens Play on its Online menu.)
    if (to === 'play') {
      if (t) shell.playMenu = t as PlayMenu;
    } else if (to && t) (shell.tabs as Record<string, string>)[to] = t;
    if (editTab === 'scatter') S.armScatter();
    if (editTab === 'build') B.armBuild();
    if (editTab === 'town') T.armTown();
    if (editTab === 'ground') G.armGround();
    if (editTab === 'design' && !D.designer && !L.linkOn && !canPocket) void D.openDesigner();
    if (editTab === 'design' && L.linkOn) L.armLinks();
    if (to === 'world' && t === 'sketch' && !sketchOn) enterSketch();
    if (to === 'play') void startPlay();
    syncTool();
  }

  /** A section's button or key: open it, or shut it if it is open (a folded dock unfolds). */
  function toggle(s: Section) {
    if (shell.section === s && shell.collapsed) shell.collapsed = false;
    else if (s === 'edit' && shell.section !== 'edit') openTool('select');
    else go(shell.section === s ? null : s);
  }

  /** open an Edit tool, its panel (`go`) then its mode or part; false if it didn't
   * open, or waits on a question (answered, it carries on to the tool). Opening Edit lands on
   * Select. A tool opened by Select's Change goes back to Select on Done (`select.svelte.ts`). */
  function openTool(key: ToolKey): boolean {
    const t = TOOL[key];
    if (busy) return false;
    backToSelect = false;
    if (toolsOff[key]) return (toast(toolsOff[key]!), false);
    const there = shell.section === 'edit' && shell.tabs.edit === t.tab;
    if (t.links !== undefined && there) {
      // Rooms ⇄ its stairs and passages: the designer's unsaved rooms are asked about first.
      if (t.links && !L.linkOn) L.openLinks();
      else if (!t.links && L.linkOn && canDesign) L.closeLinks();
      return shell.tabs.edit === 'design' && L.linkOn === t.links;
    }
    // (Stairs from elsewhere: Rooms opens on them, not the designer.)
    if (t.links && !there) L.linkOn = true;
    const asked = shell.ask;
    go('edit', t.tab);
    if (shell.section !== 'edit' || shell.tabs.edit !== t.tab) {
      if (t.links) L.disarmLinks();
      const a = shell.ask;
      if (a && a !== asked) shell.ask = { ...a, proceed: () => (a.proceed(), void openTool(key)) };
      return false;
    }
    T.townPart = t.part ?? 'streets';
    Sel.purpose = t.purpose ?? 'all';
    if (t.mode && B.buildMode !== t.mode && !(key === 'works' && B.buildMode === 'wall')) B.setBuildMode(t.mode);
    syncTool();
    return true;
  }

  /** the tool open came from Select's Change, so its Done goes back to Select. */
  let backToSelect = false;
  /** A Build tool's Done (or a plot's Remove): back to Select if Change opened it. */
  function doneBack() {
    if (!backToSelect) return;
    backToSelect = false;
    openTool('select');
  }

  /** A district or street's town chosen and opened in Streets, with it chosen there once the
   * town's plan is read. */
  function openTown(t: Pick<Thing, 'kind' | 'id' | 'town' | 'bbox'>) {
    const id = t.kind === 'settlement' ? t.id : t.town;
    const f = id ? overlay?.features.find((g) => g.id === id) : undefined;
    if (!f) return void toast('Its town is not on the map');
    const m = t.id ? /^(?:d|ts|tr):(\d+):/.exec(t.id) : null;
    const li = m ? Number(m[1]) : layoutIndexOf(f.id);
    void choose({ kind: 'feature', feature: f }, false);
    shell.card = false;
    if (!openTool('streets')) return;
    if (t.kind !== 'settlement') {
      const [x0, y0, x1, y1] = t.bbox;
      T.focusOn(li, [(x0 + x1) / 2, (y0 + y1) / 2], t.kind === 'district' ? (t.id ?? undefined) : undefined);
    }
  }

  /** Whether a district's town can be opened in Streets, for the district's card. */
  function districtStreets(li: number) {
    const f = layoutFeature(li);
    return f && T.streetsCard(f)?.ok ? { ok: true, why: 'Change it on the map, in Edit › Streets' } : null;
  }

  /** What a town's card shows on Layout and Districts, and does with it. */
  function townCard(f: Feature) {
    const town = T.planCard(f);
    return {
      layout: {
        town,
        onChange: (req: TownRequest, what: string) => void T.townChange(req, what),
        onStreets: () => T.openStreets(f),
        onWalls: () => T.openStreets(f, 'walls'),
        onLayOut: () => void T.layOutByHand(f),
        onBack: () => (T.streetBackAsk = true),
      },
      districts: {
        town,
        names: renames,
        hiddenIds: edits.hidden ?? [],
        onRename: rename,
        onHide: N.setHidden,
        // (With Streets open its first patch is picked there, to change; else its own card shows.)
        onShow: (id: string, patch?: number) => {
          if (!townOn || T.townPart !== 'streets' || patch === undefined) return void showPlace(id);
          T.townPatch = patch;
          T.townCorner = null;
          shell.card = false;
        },
        onBlock: (b: number) => T.pickBlock(f, b),
        onNew: () => T.askDistrict(f),
      },
    };
  }

  /** Streets' Settings: its town's card on Layout (the panel put away where they don't fit together). */
  function townSettings() {
    const f = layoutFeature(T.townIndex);
    if (!f) return;
    T.setCardTab(f.id, 'layout');
    void choose({ kind: 'feature', feature: f }, false);
    if (shell.phone) [shell.card, shell.snap] = [true, 'half'];
    else if (shell.short) go(null);
  }

  /** The building or district `id` at its place `p`. A building can stand where a district is named:
   * then the district is told by its place alone (its kind not known: a plain district). */
  async function hitOf(id: string, p: { x: number; y: number; name?: string | null }, size_ft = 1500) {
    const hit = await view.gen.query(p.x, p.y);
    if (hit && hit.kind !== 'settlement' && hit.id === id) return hit;
    // (A way down beneath a building answers at its middle.)
    if (!id.startsWith('d:')) return id.startsWith('b:') ? P.below.hitOf(id) : null;
    return { kind: 'district' as const, id, settlement: Number(id.split(':')[1]), name: p.name ?? '', district_kind: 'residential', x: p.x, y: p.y, size_ft };
  }

  /** The card a click outside Edit gives for `t`, opened (false: it has none). */
  async function thingCard(t: Thing): Promise<boolean> {
    const seq = ++selectSeq;
    const f = t.id ? overlay?.features.find((g) => g.id === t.id) : undefined;
    let s: Selection | null = null;
    if (f) {
      const hit = await drawnHit(f.id);
      s = hit ? { kind: 'building', hit } : { kind: 'feature', feature: f };
    } else if (t.id) {
      const [x0, y0, x1, y1] = t.bbox;
      const p = (/^[bd]:/.test(t.id) && (await view.gen.place(t.id))) || { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
      const hit = await hitOf(t.id, { name: t.name, ...p }, Math.max(x1 - x0, y1 - y0));
      if (hit) s = hit.kind === 'building' ? { kind: 'building', hit } : { kind: 'district', hit };
    }
    // (Something else chosen meanwhile wins.)
    if (seq !== selectSeq) return true;
    if (!s) return false;
    selection = s;
    if (shell.phone) shell.card = true;
    return true;
  }

  /** The card's X: its place let go, in Select too. */
  function closeCard() {
    selection = null;
    if (Sel.tool && Sel.purpose === 'all') Sel.clear();
  }

  /** The card's Edit from Select: the building tool opened first, and its Done goes back to Select. */
  function editFromSelect<T extends object>(actions: T): T {
    const edit = (actions as { onEdit?: () => void }).onEdit;
    if (!edit || !Sel.tool) return actions;
    return {
      ...actions,
      onEdit: () => {
        shell.card = false;
        B.setBuildMode('building');
        edit();
        backToSelect = true;
      },
    };
  }

  /** Ask before work would be dropped (or a world remade); `proceed` carries on once it is dealt
   * with. The sketch's question says what generating it would do to the changes made, so it is
   * the only one asked. */
  function ask(kind: Ask['kind'], proceed: () => void, generate = true) {
    const remake = kind === 'sketch' && generate ? remakeOf(withSketch(draftWorld())) : null;
    shell.ask = { kind, proceed, generate, remake };
  }

  /** The answer to the question asked: `keep` (as it was), `drop`, `commit` (generate or save),
   * `save` (keep a copy of this world in the Library, then generate). */
  async function answer(choice: 'keep' | 'drop' | 'commit' | 'save') {
    const a = shell.ask;
    shell.ask = null;
    if (a?.kind === 'remade') return choice === 'commit' ? a.proceed() : remadeLater();
    if (!a || choice === 'keep') return;
    if (choice === 'save') {
      const name = `World ${world.seed}`;
      await saveWorld(name, $state.snapshot(world) as WorldFile);
      toast(`Saved “${name}” with its changes in the Library`);
    }
    if (a.kind === 'regen' || a.kind === 'newworld') return a.proceed();
    if (a.kind === 'sketch') {
      // Generating keeps the sketch (as the world's), then carries on.
      if (choice === 'drop') leaveSketch();
      else if (!(await generate(draftWorld(), { keepSketch: true, confirmed: true }))) return;
    } else {
      if (choice === 'commit') await D.saveDesign();
      D.closeDesigner();
    }
    a.proceed();
  }

  // Screenshot and check scripts open panels and sessions through this.
  if (import.meta.env.DEV) Object.assign(window, { __ui: { shell, go, toggle, openTool, editTool: () => editTool, scatter: () => S.scatter, startPlay, stopPlay, undo, redo, edits: () => edits, applyEdits, select: (s: Selection) => choose(s, true), openNotebook: (t: NotesTab, id: string | null, reveal?: boolean) => openNotebook(t, id, reveal), leaveSite: () => leaveSite(), buildMode: (m: BuildMode) => B.setBuildMode(m), sel: () => Sel, links: () => L, editWorks: (id: string) => B.editWorks(id), editGenerated: (h: BuildingHit) => B.editGenerated(h), saveGenerated: () => B.saveGenerated(), setBuild: (o: Partial<BuildSettings>) => Object.assign(B.build, o), generatedActions: (h: BuildingHit) => B.generatedActions(h), toastsNow: () => toasts.map((t) => t.text), town: () => ({ index: T.townIndex, plan: T.townPlan, patch: T.townPatch, corner: T.townCorner, busy: T.townBusy, note: T.townNote }), townCorner: (v: number | null) => ((T.townCorner = v), (T.townPatch = null), v !== null && T.showTownCorner(v)), townMode: (m: TownMode) => (T.townMode = m), townChange: (r: TownRequest) => T.townChange(r, 'test'), streets: () => ({ plan: T.streetPlan, pick: T.streetPick, tool: T.streetTool, drawn: T.streetDrawn }), streetChange: (r: StreetRequest) => T.streetChange(r, 'test'), streetChanges: (rs: StreetRequest[]) => T.streetChanges(rs, 'test'), townTrace: () => townUnderlay, streetPick: (p: StreetPick | null) => (T.streetPick = p), townPick: (x: number, y: number) => T.townPick(x, y), generate: (w: WorldFile, o?: GenerateOptions) => generate(w, o), world: () => $state.snapshot(world), overlay: () => overlay, answer: (c: 'keep' | 'drop' | 'commit' | 'save') => answer(c), addSettlement: (c: SiteChoice, x: number, y: number) => P.addSettlement(c, x, y), createSettlement: (c: SiteChoice, x: number, y: number) => P.createSettlement(c, x, y), deleteCreated: (id: string) => (P.createdActions(id) as { onDelete?: () => void }).onDelete?.(), takeBack: () => P.takeBack(), toasts: () => toasts.map((t) => t.text), sketcher: () => sketcher, state: () => ({ busy, playOn, sketchOn, designer: !!D.designer, tool: view.tool?.constructor?.name ?? (view.tool ? 'tool' : null) }), placer: () => S.placer(), design: () => D.designSettings, designer: () => D.designer, held: () => S.held, worldScreen: (x: number, y: number) => devScreen(x, y), gridScreen: (gx: number, gy: number) => (view.interior ? devScreen(...view.interior.toWorld(gx, gy)) : null) } });
  /** A world point in client px (the dev hook's, for scripts that click on the map). */
  function devScreen(x: number, y: number): [number, number] {
    const [sx, sy] = view.cam.worldToPage(x, y);
    const b = container.getBoundingClientRect();
    return [b.left + sx, b.top + sy];
  }

  /** Leave sketch mode (new strokes asked about first); World shows Generate. */
  function stopSketch() {
    if (sketchDirty()) return ask('sketch', stopSketch);
    if (sketchOn) leaveSketch();
    shell.tabs.world = 'generate';
  }

  /** World › Library, opened up. */
  function showLibrary() {
    go('world', 'library');
    shell.collapsed = false;
    if (shell.phone && shell.snap === 'peek') shell.snap = 'half';
  }

  /** Open a world (saved or from a file); new sketch strokes are asked about first. */
  function openWorld(w: WorldFile, from: Source, name?: string) {
    if (sketchDirty()) return ask('sketch', () => void generate(w, { from, name }), false);
    void generate(w, { from, name });
  }

  // The room server's worlds (World › Library, hosting) read and open this tab's world through these.
  serverHooks.current = () => $state.snapshot(world);
  serverHooks.open = async (w) => {
    // (A page just opened is still making its first map: the room's world waits for it.)
    for (let i = 0; busy && i < 1200; i++) await new Promise((r) => setTimeout(r, 100));
    return generate(w, { from: 'library' });
  };
  serverHooks.setEdits = (e) => applyEdits(keepPlaces(edits, e), { tool: 'server', label: 'Merged changes saved in your account' }, 'user');
  serverHooks.redraw = async (w) => {
    for (let i = 0; busy && i < 1200; i++) await new Promise((r) => setTimeout(r, 100));
    const ok = await generate(w, { exact: true, confirmed: true, quiet: true });
    if (ok) toast('Redrawn with the sketch saved in your account');
    return ok;
  };
  serverHooks.flush = async () => {
    await Promise.all([writeLink(), saveNow()]);
  };
  // A world in the account saves itself there a few seconds after each change (saveStatus).
  $effect(() => trackWorld(world, busy));
  if (import.meta.env.DEV) Object.assign(window, { __srv: { worlds, assets: assetsMod, online } });
  // A page reloaded into the right build to host a room (`?open=<room>`): that room's world is opened and the room hosted.
  // (Every page asks once whether this site serves rooms and who is signed in: the save chip and a world
  // in the account saving itself wait for the answer.)
  onMount(() => {
    void probeOnline();
    const room = new URLSearchParams(location.search).get('open');
    if (!room) return;
    history.replaceState(history.state, '', location.pathname + location.hash);
    void probeOnline().then(async () => {
      if (!online.user) return;
      await hostRoom(room, true);
    });
  });
  /** A game is being opened to host (`hostRoom`): another waits. */
  let hostBusy = $state(false);
  /** Host one of your online games: its world opened (`arrived`: this page was reloaded into its
   * build for it), play on, and Play's Online menu open. */
  async function hostRoom(id: string, arrived = false) {
    if (hostBusy) return;
    hostBusy = true;
    let away = false;
    try {
      // (Another game hosted here is left first: its link must not carry the next world.)
      if (play.hosting && play.hosting !== id) play.leaveRoom();
      // (An invite link this browser keeps for it shows as "Copy invite link".)
      recall(id);
      const err = await openRoom(id, play, arrived);
      if (err) return void toast(err);
      // (Not hosted yet: the page is going to the build the game was made with, and comes back here.)
      away = pageLeaving();
      if (play.hosting === id) go('play', 'online');
    } finally {
      // (Still busy while the page goes; let go after a while in case it stays.)
      if (away) setTimeout(() => (hostBusy = false), 10000);
      else hostBusy = false;
    }
  }

  /** Phones: the sheet shows the selected place's card (no panel open, or asked for). */
  const cardSheet = $derived(shell.phone && !!selection && (!shell.section || shell.card));
  const noteSheet = $derived(shell.phone && !!noteSel && !selection && (!shell.section || shell.card));
  // A new place chosen on a phone comes up as a strip (name and actions) over the map.
  $effect(() => {
    if (selectedId === null) shell.card = false;
    else if (untrack(() => shell.phone && !shell.section)) shell.snap = 'peek';
  });

  /** A press on the map: menus shut, the search box lets go, and on a phone the sheet drops to
   * its strip so the map is free to work on. */
  function mapTouched() {
    shell.menu = null;
    const el = document.activeElement as HTMLElement | null;
    if (focusKind(el) === 'text') el!.blur();
    if (shell.phone && shell.snap !== 'peek' && (shell.section || selection)) shell.snap = 'peek';
  }

  /** Back to the surface (the design guard first). */
  function leaveSite() {
    if (D.designer?.dirty) return ask('design', leaveSite);
    view.exitBuilding();
  }

  // Build: while its tab is open, the map's pointer draws buildings (or redraws the one being
  // changed); its tools, menus and changes are in `editor/tools/build.svelte.ts`.
  const B = buildTools({
    view,
    get edits() {
      return edits;
    },
    get renames() {
      return renames;
    },
    get firstCreated() {
      return firstCreated;
    },
    get buildOn() {
      return buildOn;
    },
    get selection() {
      return selection;
    },
    set selection(s) {
      selection = s;
    },
    toast,
    dismissToast: dismiss,
    applyEdits,
    syncTool,
    go,
    drawnBuilding,
    drawnBuildingId,
    queryPast: (x, y) => P.below.queryPast(x, y),
    fitDesign: (bid, floors) => D.fitDesign(bid, floors),
  });

  /** A town or place of the map as Select lists it. */
  function featureThing(f: Feature): Thing {
    const h = f.extent_ft / 2;
    return { kind: SETTLEMENT_KINDS.includes(f.kind) ? 'settlement' : 'site', id: f.id, name: renames[f.id] ?? f.name, town: null, removable: f.id.startsWith('c:'), bbox: [f.x - h, f.y - h, f.x + h, f.y + h] };
  }

  const Sel = selectTools({
    view,
    get edits() {
      return edits;
    },
    build: B,
    nameOf,
    showFeature: (id) => {
      const f = overlay?.features.find((g) => g.id === id);
      if (f) selection = { kind: 'feature', feature: f };
      return !!f;
    },
    toast,
    applyEdits,
    go,
    openTool: (k: ToolKey) => openTool(k),
    changedFrom: () => (backToSelect = true),
    openTown,
    info: (t: Thing) => void thingCard(t),
    hasInfo: (t: Thing) => !!t.id && !!overlay?.features.some((f) => f.id === t.id),
    openCard: thingCard,
    closeCard: () => (selectSeq++, (selection = null)),
    cardOn: (t: Thing) => !!t.id && samePlace(selectedId ?? undefined, t.id),
    placeAt: async (p, far) => {
      if (view.interior) return null;
      let f = view.labels?.hit(...view.cam.worldToScreen(p[0], p[1])) ?? null;
      if (f && !SETTLEMENT_KINDS.includes(f.kind) && layoutIndexOf(f.id) < 0) f = null;
      if (!f && far && overlay) {
        const hit = await view.gen.query(p[0], p[1]);
        if (hit?.kind === 'settlement') f = settlementAt(overlay, hit.x, hit.y);
      }
      return f && featureThing(f);
    },
    cardThing: () => {
      const s = selection;
      if (!s) return null;
      if (s.kind === 'feature') return featureThing(s.feature);
      const h = s.hit.size_ft / 2;
      return { kind: s.kind, id: s.hit.id, name: renames[s.hit.id] ?? s.hit.name ?? null, town: null, removable: false, bbox: [s.hit.x - h, s.hit.y - h, s.hit.x + h, s.hit.y + h] };
    },
    deletesFromCard: (id: string) => !!P.unsettleAction(id),
    editPocket: (t: Thing) => {
      const b = t.bbox;
      view.flyTo({ cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, zoom: view.cam.zoom });
      go('edit', 'design');
    },
    townChoices: () =>
      (overlay?.features ?? [])
        .filter((f) => SETTLEMENT_KINDS.includes(f.kind))
        .map((f) => ({ id: f.id, name: renames[f.id] ?? f.name, layout: layoutIndexOf(f.id), place: layoutIndexOf(f.id) >= firstCreated }))
        .filter((t) => t.layout >= 0),
  });

  /** The building drawn by hand behind an id: its created id, or its building id (`b:<layout>:0`). */
  function drawnBuilding(id: string): Created | null {
    const all = edits.created ?? [];
    const m = /^b:(\d+):0$/.exec(id);
    const c = m ? all[Number(m[1]) - firstCreated] : all.find((x) => x.id === id);
    return c && c.kind === 'building' && !c.removed ? c : null;
  }

  /** A building drawn by hand (`c:<n>`) as a building id (`b:<layout>:0`: its inside's). */
  function drawnBuildingId(cid: string): string {
    const k = (edits.created ?? []).findIndex((x) => x.id === cid);
    return `b:${firstCreated + k}:0`;
  }

  /** A building drawn by hand is one place with two ids: its created id (`c:<n>`: its note and
   * hidden mark are kept under it) and its building id (`b:<layout>:0`: its inside's). Either id
   * gives both; removed ones too (a note keeps one key through a delete and its undo). */
  function drawnPair(id: string): { c: string; b: string; li: number; entry: Created } | null {
    const all = edits.created ?? [];
    const m = /^b:(\d+):0$/.exec(id);
    const k = m ? Number(m[1]) - firstCreated : id.startsWith('c:') ? all.findIndex((x) => x.id === id) : -1;
    const entry = k >= 0 ? all[k] : undefined;
    return entry?.kind === 'building' ? { c: entry.id, b: `b:${firstCreated + k}:0`, li: firstCreated + k, entry } : null;
  }
  /** The id a place's note and hidden mark are kept under. */
  const placeKey = (id: string) => drawnPair(id)?.c ?? id;
  /** Whether two place ids name the same place. */
  const samePlace = (a?: string, b?: string) => !!a && !!b && (a === b || placeKey(a) === placeKey(b));

  /** The notes as shown, one per place: a note kept under a building drawn by hand's building
   * id (as its map card wrote it before) is shown under its created id. The same object when
   * there is none. */
  const placeNotes = $derived.by(() => {
    let out: Record<string, Note> | null = null;
    for (const [k, n] of Object.entries(notes)) {
      if (!/^b:\d+:0$/.test(k)) continue;
      const c = placeKey(k);
      if (c === k) continue;
      out ??= { ...notes };
      delete out[k];
      out[c] = joinNotes(out[c], n);
    }
    return out ?? notes;
  });
  /** The hidden ids as shown: a building drawn by hand's building id as its created id. */
  const placeHidden = $derived.by(() => {
    const all = edits.hidden ?? [];
    return all.some((h) => /^b:\d+:0$/.test(h) && placeKey(h) !== h) ? [...new Set(all.map(placeKey))].sort() : all;
  });

  // Edit › Streets: the town in view laid out anew by hand; its tools, state and changes are in
  // `editor/tools/streets.svelte.ts`.
  const T = streetTools({
    view,
    get edits() {
      return edits;
    },
    get renames() {
      return renames;
    },
    get firstCreated() {
      return firstCreated;
    },
    get hud() {
      return hud;
    },
    get overlay() {
      return overlay;
    },
    get world() {
      return world;
    },
    get settlements() {
      return settlements;
    },
    get townOn() {
      return townOn;
    },
    get selection() {
      return selection;
    },
    applyEdits,
    toast,
    go,
    syncTool,
    layoutFeature,
    layoutIndexOf,
    flyToSize,
    choose,
  });

  // Edit › Rooms: the site designer (open, shut, save, reset, start over); in
  // `editor/tools/design.svelte.ts`.
  const D = designTools({
    view,
    get edits() {
      return edits;
    },
    get inside() {
      return inside;
    },
    get selection() {
      return selection;
    },
    set selection(v) {
      selection = v;
    },
    build: B,
    get objects() {
      return S;
    },
    get links() {
      return L;
    },
    toast,
    applyEdits,
    syncTool,
    drawnBuilding,
    framePlan,
    flyToSize,
  });

  // The pocket under the view, in the sewers' Rooms (`editor/tools/pockets.svelte.ts`).
  const PK = pocketTools({
    view,
    get edits() {
      return edits;
    },
    go,
    applyEdits,
  });
  // (Asked again when the view crosses into another section, or the pockets are edited, by hand or by an agent.)
  const pocketKey = $derived(canPocket && shell.section === 'edit' && shell.tabs.edit === 'design' && hud ? `${Math.floor(hud.center.x / SECTION_FT)},${Math.floor(hud.center.y / SECTION_FT)}` : '');
  $effect(() => {
    void edits.pockets;
    if (pocketKey) void PK.refresh();
  });

  const L = linkTools({
    view,
    get edits() {
      return edits;
    },
    get renames() {
      return renames;
    },
    get inside() {
      return inside;
    },
    get playOn() {
      return playOn;
    },
    get designer() {
      return D.designer;
    },
    ask: (kind, proceed) => ask(kind, proceed),
    closeDesigner: () => D.closeDesigner(),
    go,
    syncTool,
    chipAt: (x, y, text) => S.chipAt(x, y, text),
    placeInfo,
    settlementName,
    toast,
    applyEdits,
  });

  // Edit › Objects: its tools, ghost, ring and chip are in `editor/tools/objects.svelte.ts`.
  const S = objectTools({
    view,
    get edits() {
      return edits;
    },
    get designSettings() {
      return D.designSettings;
    },
    get designer() {
      return D.designer;
    },
    get scatterOn() {
      return scatterOn;
    },
    get container() {
      return container;
    },
    applyEdits,
    toast,
  });

  // Edit › Ground: its brush and changes are in `editor/tools/ground.svelte.ts`.
  const G = groundTools({
    view,
    objects: S,
    get container() {
      return container;
    },
    get edits() {
      return edits;
    },
    get hud() {
      return hud;
    },
    applyEdits,
    toast,
  });

  /** What the open tool needs the map to be (its Zoom in banner, where Zoom in flies, the cursor). */
  const reachKind = $derived<ReachKind>(groundOn ? (G.ground.mode === 'hill' || G.ground.mode === 'select' ? 'hill' : 'ground') : 'build');
  function reachNow() {
    return reachOf(reachKind, view.geom ?? { domain_ft: 1, max_level: 0 }, view.app.renderer.resolution);
  }
  shell.reachWhere = () => reachNow().where;
  function zoomToReach() {
    const c = hud?.cursor ?? view.cam;
    const cx = 'cx' in c ? c.cx : c.x;
    const cy = 'cx' in c ? c.cy : c.y;
    view.flyTo({ cx, cy, zoom: clampZoom(Math.max(view.cam.zoom, reachNow().zoom)) });
  }
  /** The open Edit tool can't act yet (the map is too far out): the pointer says so over the map. */
  const outOfReach = $derived((buildOn && B.buildMode !== 'select' && !near) || (groundOn && !inside && !G.groundNear));
  $effect(() => {
    container?.classList.toggle('ws-noreach', outOfReach);
  });

  // the Edit tool open, worked out from the panels (`ui/shell/editTools.ts`); the
  // tool row follows it to its group.
  const editTool = $derived<ToolKey | null>(
    shell.section === 'edit' ? toolOf({ tab: shell.tabs.edit, buildMode: B.buildMode, townPart: T.townPart, selectPurpose: Sel.purpose, linkOn: L.linkOn }) : null,
  );
  /** Edit's header: the tool open, or the group looked at while its own is another. */
  const editTitle = $derived.by(() => {
    if (!editTool || editTool === 'select') return 'Edit';
    const { group, label } = TOOL[editTool];
    return group === shell.group ? label : (GROUPS.find((g) => g.key === shell.group)?.label ?? label);
  });
  shell.toolNow = () => editTool;
  $effect(() => {
    const g = editTool && TOOL[editTool].group;
    if (g) shell.group = g;
  });
  /** a town (not a village) at the middle of the map, or chosen, for Town wall. */
  const townInView = $derived.by(() => {
    if (shell.section !== 'edit') return true;
    if (selection?.kind === 'feature' && view.hasTown(layoutIndexOf(selection.feature.id))) return true;
    const c = hud?.center;
    return !!c && view.townAt(c.x, c.y) >= 0;
  });
  /** the tools that can't be used here, with why. */
  const toolsOff = $derived<Partial<Record<ToolKey, string>>>({
    ...(!canDesign && !canPocket && !D.designer ? { rooms: playOn ? 'Stop playing to design a site' : 'Go into a building, or down into a dungeon, cave or mine, to design its rooms' } : {}),
    ...(!townInView ? { townwall: 'Go to a town, city or metropolis to change its wall' } : {}),
    ...(!L.canLink && !L.linkOn ? { stairs: playOn ? 'Stop playing to put stairs and passages down' : 'Go down into a site, or a building’s cellar, to join it to another level or place' } : {}),
  });

  /** Changes made to the edits (`applyEdits`), counted: whether any came in meanwhile. */
  let editCount = 0;

  // Edit › Places: sites and settlements put on the map, Take back, a created site's actions.
  const P = placeTools({
    view,
    get container() {
      return container;
    },
    get edits() {
      return edits;
    },
    get world() {
      return world;
    },
    get renames() {
      return renames;
    },
    get overlay() {
      return overlay;
    },
    get selection() {
      return selection;
    },
    set selection(v) {
      selection = v;
    },
    get settlements() {
      return settlements;
    },
    get worldShown() {
      return worldShown;
    },
    get playOn() {
      return playOn;
    },
    get busy() {
      return busy;
    },
    get designer() {
      return D.designer;
    },
    play,
    get placeHidden() {
      return placeHidden;
    },
    get editCount() {
      return editCount;
    },
    get remapCount() {
      return remapCount;
    },
    get lastFollowed() {
      return lastFollowed;
    },
    get lastCarried() {
      return lastCarried;
    },
    get ring() {
      return S.ring;
    },
    set ring(v) {
      S.ring = v;
    },
    toast,
    dismiss,
    applyEdits,
    syncTool,
    ask,
    generate,
    remakeOf,
    playSaid,
    select,
    sketchDirty,
    drawnBuilding,
    layoutIndexOf,
    setHidden: (id, hide) => N.setHidden(id, hide),
    editBuilding: (id) => B.editBuilding(id),
    editWorks: (id) => B.editWorks(id),
    moveSettlement: (id, x, y) => Q.moveSettlement(id, x, y),
    askInWay: (what, count) => B.askInWay(what, count),
    waitAgain: (list) => (Q.waiting = { key: Q.waitKey(world), list }),
  });

  // Settlement changes waiting for a remake, the settlement card's changes, and what the
  // Gazetteer brings back.
  const Q = pendingTools({
    view,
    get edits() {
      return edits;
    },
    get world() {
      return world;
    },
    get renames() {
      return renames;
    },
    get overlay() {
      return overlay;
    },
    get selection() {
      return selection;
    },
    set selection(v) {
      selection = v;
    },
    get worldShown() {
      return worldShown;
    },
    get playOn() {
      return playOn;
    },
    get busy() {
      return busy;
    },
    get genSeconds() {
      return genSeconds;
    },
    get designer() {
      return D.designer;
    },
    get asideGroups() {
      return asideGroups;
    },
    get editCount() {
      return editCount;
    },
    get remapCount() {
      return remapCount;
    },
    get lastFollowed() {
      return lastFollowed;
    },
    get lastCarried() {
      return lastCarried;
    },
    undoHistory,
    places: P,
    toast,
    undo,
    applyEdits,
    ask,
    generate,
    remakeOf,
    playSaid,
    sketchDirty,
    nameOf,
    layoutIndexOf,
    go,
    flyToSize,
  });

  // The notebook: NPCs and plot points (the user's and agents').
  let notebookFocus = $state<{ tab: NotesTab; id: string | null; seq: number; reveal?: boolean }>({ tab: 'npcs', id: null, seq: 0 });

  /** Open a Notes tab on a place, an NPC or a plot (`reveal`: the place's row in the Gazetteer's
   * list, opened, rather than its page). */
  function openNotebook(tab: NotesTab, id: string | null, reveal = false) {
    notebookFocus = { tab, id, seq: notebookFocus.seq + 1, reveal };
    go('notes', tab);
    // (Asked to show something: Notes, already open, unfolds, and on phones the card gives way.)
    if (id) {
      shell.collapsed = false;
      shell.card = false;
      if (shell.snap === 'peek') shell.snap = 'half';
    }
  }

  /** What a place opens onto in the Gazetteer: a settlement's or site's layout (its index), the
   * floors of a building drawn by hand (its building id; a ruin has none), else nothing. */
  function gazetteerScope(id: string): number | string | null {
    const c = drawnBuilding(id);
    if (c) return c.structure === 'ruin' ? null : drawnBuildingId(c.id);
    const li = layoutIndexOf(id);
    return li >= 0 ? li : null;
  }

  /** The sites standing in a settlement (by its id), hidden ones too. */
  function placesIn(id: string): Feature[] {
    const li = layoutIndexOf(id);
    if (li < 0 || !isTown(li)) return [];
    return (sitesOf.get(li) ?? []).map(layoutFeature).filter((f): f is Feature => !!f);
  }

  // What the Gazetteer's lists inside layouts and buildings come from: when any of it changes,
  // the lists it holds are asked for again.
  // (The same array while its parts are the same: renames, notes and the like change none.)
  let namesParts: unknown[] = [];
  const namesVersion = $derived.by(() => {
    const parts = [overlay, edits.towns, edits.buildings, edits.designs];
    if (parts.some((p, i) => p !== namesParts[i])) namesParts = parts;
    return namesParts;
  });

  /** The place in view for the notebook: the building or site we are in, else the selection. */
  const here = $derived.by<Here | null>(() => {
    if (inside) return { id: inside.id, name: inside.name, level: inside.level };
    const s = selection;
    if (!s) return null;
    return s.kind === 'feature' ? { id: s.feature.id, name: renames[s.feature.id] ?? s.feature.name } : { id: s.hit.id, name: hitName(s.hit, renames) };
  });

  /** A settlement's or site's layout index (else -1): what is in its buildings counts as there. */
  function layoutIndexOf(id: string): number {
    // (A village or town added by hand is among `settlements` too, as a feature: its layout is
    // its created one.)
    const made = id.startsWith('c:') ? (edits.created ?? []).findIndex((x) => x.id === id) : -1;
    if (made >= 0) return firstCreated + made;
    const n = settlements.length;
    const i = settlements.findIndex((f) => f.id === id);
    if (i >= 0) return i;
    const k = sites.findIndex((f) => f.id === id);
    if (k >= 0) return n + k;
    const c = (edits.created ?? []).findIndex((x) => x.id === id);
    return c >= 0 ? firstCreated + c : -1;
  }

  /** The site underground of one of the world's own places in the wild (a ruin's, a ruined castle's), for its card. */
  let wildDown = $state.raw<{ id: string; site: string } | null>(null);
  $effect(() => {
    const f = selection?.kind === 'feature' ? selection.feature : null;
    if (!f || f.id.startsWith('c:') || !SITE_KINDS.includes(f.kind)) return;
    const li = untrack(() => layoutIndexOf(f.id));
    if (li < 0) return;
    const site = `u:${li}:0`;
    void view.gen.place(site).then((p) => p && selection?.kind === 'feature' && selection.feature.id === f.id && (wildDown = { id: f.id, site }));
  });

  /** The feature of a settlement's or site's layout index (null if none, or deleted). */
  function layoutFeature(li: number): Feature | null {
    const n = settlements.length;
    if (li < 0) return null;
    if (li < n) return settlements[li];
    if (li < n + sites.length) return sites[li - n];
    const c = li >= firstCreated ? edits.created?.[li - firstCreated] : undefined;
    return (c && featureById.get(c.id)) ?? null;
  }

  /** A layout's place as `{id, name}` (as renamed), or null. */
  function layoutRef(li: number): { id: string; name: string } | null {
    const f = layoutFeature(li);
    return f && { id: f.id, name: renames[f.id] ?? f.name };
  }

  /** The settlement a layout is, or the one its site stands in (layout index), else -1. */
  function townOf(li: number): number {
    return li < settlements.length ? li : (parentOf.get(li) ?? -1);
  }

  /** Whether layout `li` is a town for what stands in it: a settlement, or a town or place made by hand with things in it. */
  const isTown = (li: number) => li < settlements.length || (sitesOf.get(li)?.length ?? 0) > 0 || layoutFeature(li)?.id.startsWith('c:') === true && SETTLEMENT_KINDS.includes(layoutFeature(li)!.kind);

  /** Where something in a layout is, by name: the settlement it is or stands in, else its site. */
  function whereName(li: number): string {
    const t = townOf(li);
    return settlementName(t >= 0 ? t : li);
  }

  /** The settlement a site (by id) stands in, by name; null for anything else. */
  function inTown(id: string): string | null {
    const li = layoutIndexOf(id);
    return li >= settlements.length ? (layoutRef(townOf(li))?.name ?? null) : null;
  }

  /** What a site is, in a few words (a building drawn by hand: what it is for). */
  function siteWhat(f: Feature): string {
    const func = f.kind === 'building' ? edits.created?.find((c) => c.id === f.id)?.func : undefined;
    return func ? func.replace(/_/g, ' ') : kindLabel(f.kind);
  }

  /** Whether an NPC's location or a plot's anchor is at place `id` (as `worldgen::agent::at_place`):
   * the place itself, or a level or room of it (a room of a level too); for a settlement's or site's
   * id, anything in its layout (`b d t u k w:<layout>:` ids, their levels and rooms); for a
   * settlement, the same for each site in it, the sites' own ids included. */
  function atPlace(id: string): (at: string | undefined) => boolean {
    // (A building drawn by hand is one place under both its ids: its layout is the building.)
    const pair = drawnPair(id);
    const ids = new Set([id, ...(pair && !pair.entry.removed ? [pair.c, pair.b] : [])]);
    const layouts = new Set<number>();
    const li = pair && !pair.entry.removed ? pair.li : layoutIndexOf(id);
    if (li >= 0) {
      layouts.add(li);
      for (const c of isTown(li) ? (sitesOf.get(li) ?? []) : []) {
        layouts.add(c);
        const f = layoutFeature(c);
        if (f) ids.add(f.id);
      }
    }
    return (a) => {
      if (!a) return false;
      const room = /^r:(.+):(\d+):\d+$/.exec(a) ?? /^l:(.+):(\d+)$/.exec(a);
      const at = room ? room[1] : a;
      if (ids.has(a) || ids.has(at) || (room && a.startsWith('r:') && ids.has(`l:${room[1]}:${room[2]}`))) return true;
      const m = /^[bdtukwy]:(\d+)(?::|$)/.exec(at);
      return !!m && layouts.has(Number(m[1]));
    };
  }

  /** The sites standing in the selected settlement (not those hidden), for its card. */
  const placesHere = $derived.by(() => {
    if (selection?.kind !== 'feature') return [];
    const li = layoutIndexOf(selection.feature.id);
    if (li < 0 || !isTown(li)) return [];
    const hidden = new Set(placeHidden);
    return (sitesOf.get(li) ?? [])
      .map(layoutFeature)
      .filter((f): f is Feature => !!f && !hidden.has(f.id))
      .map((f) => ({ id: f.id, name: renames[f.id] ?? f.name, kind: f.kind, what: siteWhat(f) }));
  });

  /** The place selected, by id: its card shown anew after a change is still the same place's. */
  const selectedId = $derived(selection ? (selection.kind === 'feature' ? selection.feature.id : selection.hit.id) : null);
  const npcsHere = $derived.by<[string, Npc][]>(() => {
    if (!selectedId) return [];
    const at = atPlace(selectedId);
    return Object.entries(npcs).filter(([, n]) => at(n.location?.id));
  });
  const plotsHere = $derived.by<[string, Plot][]>(() => {
    if (!selectedId) return [];
    const at = atPlace(selectedId);
    return Object.entries(plots).filter(([, p]) => p.anchors.some((a) => at(a)));
  });

  /** The world's own islets (listed in Docks & islets). */
  let genIslets = $state<GenIslet[]>([]);
  $effect(() => {
    void (edits.hidden?.length, edits.buildings);
    if (buildOn && B.buildMode === 'harbour') void view.gen.islets().then((l) => (genIslets = l));
  });
  /** The islets as the list shows them (`ui/IsletList.svelte`, in Docks & islets). */
  const isletRows = $derived(genIslets.map((i) => ({ id: i.id, x: i.x, y: i.y, r: i.r, river: i.river, removed: (edits.hidden ?? []).includes(i.id), tower: !!i.tower })));
  /** An islet of the world's taken away (its watchtower with it) or brought back: a hidden mark. */
  function setIslet(id: string, removed: boolean) {
    const gi = genIslets.find((i) => i.id === id);
    const hidden = new Set(edits.hidden ?? []);
    if (removed) hidden.add(id);
    else hidden.delete(id);
    const buildings = { ...(edits.buildings ?? {}) };
    if (removed && gi?.tower) buildings[gi.tower.id] = { at: [gi.tower.x, gi.tower.y], removed: true };
    applyEdits({ ...edits, hidden: [...hidden].sort(), buildings }, { tool: 'hide_feature', id, hidden: removed }, 'user');
  }

  /** Show a place: a map feature is selected (and framed); a building or district is found
   * where it stands and selected; anything else (levels, rooms) is gone to. */
  async function showPlace(id: string) {
    const f = overlay?.features.find((g) => g.id === id) ?? namedFeatures.find((g) => g.id === id);
    if (f) {
      if (view.interior) view.exitBuilding();
      return select({ kind: 'feature', feature: f });
    }
    if (/^[bd]:/.test(id)) {
      const p = await view.gen.place(id);
      const hit = p ? await hitOf(id, p) : null;
      if (hit) {
        if (view.interior) view.exitBuilding();
        return select(hit.kind === 'building' ? { kind: 'building', hit } : { kind: 'district', hit });
      }
    }
    await goTo(id);
  }

  /** Go to a play token: start play, its location and floor, the camera on it, selected. */
  async function showToken(id: string) {
    const t = play.state.tokens[id];
    if (!t) return;
    await startPlay();
    if (!playOn) return;
    // (Nothing selected, so moving to a new location doesn't carry the old selection along.)
    play.select(null);
    let at: [number, number] | null = null;
    const sewer = /^w:(\d+)$/.exec(t.loc);
    if (t.loc === 'surface') {
      if (view.interior) view.exitBuilding();
    } else if (sewer) {
      const [sx, sy] = [Math.floor((t.x * 5) / SECTION_FT), Math.floor((t.y * 5) / SECTION_FT)];
      if (await view.enterBuilding(`w:${sewer[1]}:${sx}:${sy}`)) at = [t.x * 5, t.y * 5];
      else toast("Couldn't open the sewers there");
    } else {
      const { interior, level } = parseLoc(t.loc);
      if (interior && interior !== view.interior?.interior.id) {
        // (From the surface, so a place that isn't loaded can't leave us stuck in another interior.)
        if (view.interior) view.exitBuilding();
        let ok = false;
        try {
          ok = await view.enterBuilding(interior, { level });
        } catch {}
        if (!ok) {
          const p = await view.gen.place(interior).catch(() => null);
          // (Where the place stands on the surface, if known: the token can be moved out to it.)
          const move = p && (() => {
            const [x, y] = snapToken(p.x / 5, p.y / 5, t.size);
            play.dispatch({ t: 'token', token: { ...t, loc: 'surface', x, y } });
          });
          toast("Couldn't open that place", undefined, move ? { action: { label: 'Move to the surface', run: move }, ms: 12000 } : {});
          if (p) {
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            flyToSize(p.x, p.y, 50);
          }
          return;
        }
      }
      if (view.interior && interior === view.interior.interior.id) {
        if (view.interior.currentLevel !== level) view.setInteriorLevel(level);
        at = view.interior.toWorld(t.x, t.y);
      }
    }
    if (t.loc === 'surface') at = [t.x * 5, t.y * 5];
    if (!at) return;
    // (A frame first: moving to a new location lets go of the selection there.)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    play.select(id);
    flyToSize(at[0], at[1], 50);
  }

  /** A new NPC or plot point at the selected place, opened in the notebook. */
  function addHere(tab: 'npcs' | 'plots') {
    const at = here;
    if (!at) return;
    const id = newNoteId(tab === 'npcs' ? 'n' : 'p');
    if (tab === 'npcs') N.saveNpc(id, { ...blankNpc(), location: { id: at.id, ...(at.level !== undefined ? { level: at.level } : {}) } }, 'create_npc');
    else N.savePlot(id, { ...blankPlot(), anchors: [at.id] }, 'create_plot');
    openNotebook(tab, id);
  }

  /** Where an NPC stands in the building or site in view (world ft), if they are on its level. */
  function npcInView(id: string): [number, number] | null {
    const n = npcs[id];
    const it = view.interior;
    const l = n?.location;
    if (!it || !l || !samePlace(l.id, it.interior.id)) return null;
    const level = l.level ?? it.interior.entry_level;
    if (level !== it.currentLevel) return null;
    return it.toWorld(...it.npcSpot({ id, name: n.name, level, at: l.x !== undefined && l.y !== undefined ? [l.x, l.y] : undefined }));
  }

  /** `placeInfo` for the world shown: a new one each time a world is made (or remade), so what
   * keeps names it looked up asks again. */
  const resolvePlace = $derived.by(() => (void worldsMade, (id: string) => placeInfo(id)));

  /** A place's name and position: map features from the overlay (as renamed), the rest
   * (buildings, districts, ways underground) from the generators. */
  async function placeInfo(id: string) {
    const f = overlay?.features.find((g) => g.id === id);
    if (f) return { id, name: renames[id] ?? f.name, generated: f.name, x: f.x, y: f.y };
    const p = await view.gen.place(id);
    return p && { ...p, name: renames[id] ?? p.generated ?? p.name };
  }

  /** Go to a place, or to an NPC: into the building or site they are in, on their level. */
  async function goTo(id: string) {
    if (D.designer?.dirty) return ask('design', () => void goTo(id));
    const n = npcs[id];
    let place = n ? n.location : { id };
    if (!place) return;
    if (setAside(place.id)) return toast('That place was set aside when the world was remade or upgraded: it is no longer on the map');
    if (removedKind(place.id)) return toast(`${nameOf(place.id)} ${place.id.startsWith('was:') ? 'came out anew when the world was upgraded' : 'was deleted'}: it is no longer on the map`);
    // (At a building drawn by hand's created id: into it, as at its building id.)
    const pair = drawnPair(place.id);
    if (pair && place.id === pair.c && !pair.entry.removed && pair.entry.structure !== 'ruin') place = { ...place, id: pair.b };
    // A point note (`m:<site>:<level>:<id>`): into the site, on its level, at the point.
    if (place.id.startsWith('m:')) return N.goNote(place.id);
    // A site's level or room (`l:<site>:<level>`, `r:<site>:<level>:<room>`): into the site, on that level.
    const room = /^l:(.+):(\d+)$/.exec(place.id) ?? /^r:(.+):(\d+):\d+$/.exec(place.id);
    if (room) {
      const [site, lv] = [room[1], Number(room[2])];
      if (view.interior?.interior.id === site || (await view.enterBuilding(site))) view.setInteriorLevel(lv);
      if (place.id.startsWith('r:')) {
        const p = await view.gen.place(place.id);
        if (p) flyToSize(p.x, p.y, 120);
      }
      return;
    }
    if (/^(?:[btuwk]|fb):/.test(place.id)) {
      const lv = place.level;
      if (view.interior?.interior.id === place.id) {
        if (lv !== undefined) view.setInteriorLevel(lv);
      } else if (!(await view.enterBuilding(place.id, lv !== undefined ? { level: lv } : undefined))) {
        const p = await view.gen.place(place.id);
        if (p) flyToSize(p.x, p.y, 300);
        return;
      }
      const at = n ? npcInView(id) : null;
      if (at) flyToSize(at[0], at[1], 120);
      return;
    }
    if (place.x !== undefined && place.y !== undefined) return flyToSize(place.x, place.y, 400);
    const f = overlay?.features.find((g) => g.id === place.id);
    if (f) return flyToSize(f.x, f.y, frameSize(f));
    const p = await view.gen.place(place.id);
    if (p) flyToSize(p.x, p.y, /^d:/.test(place.id) ? 1500 : 300);
  }

  /** Go to a name in the Gazetteer: a map feature is selected (and framed); the rest as `goTo`. */
  async function goName(id: string) {
    if (D.designer?.dirty) return ask('design', () => void goName(id));
    const f = overlay?.features.find((g) => g.id === id) ?? namedFeatures.find((g) => g.id === id);
    if (f) {
      if (view.interior) view.exitBuilding();
      return select({ kind: 'feature', feature: f });
    }
    if (/^m:/.test(id)) return N.goNote(id);
    if (view.interior && !/^[lr]:/.test(id) && view.interior.interior.id !== id) view.exitBuilding();
    await goTo(id);
  }

  /** A search pick under ground (`underTarget`): into the site on its level, a room outlined. */
  async function goUnder(id: string) {
    view.markRoom(id.startsWith('r:') ? id : null);
    await goName(id);
    // (Kept only if the site opened: a room of one that could not be entered is not marked.)
    const here = view.interior?.interior.id ?? '';
    const sewer = /^w:\d+/.exec(here)?.[0];
    view.markRoom(id.startsWith('r:') && (id.startsWith(`r:${here}:`) || (!!sewer && id.startsWith(`r:${sewer}:`))) ? id : null);
  }

  /** The named place nearest a point (within 3 mi; not seas or land masses). */
  function nearestNamed(x: number, y: number): string | null {
    let best: string | null = null;
    let bestD = 3 * 5280;
    for (const g of overlay?.features ?? []) {
      if (['ocean', 'sea', 'continent', 'island'].includes(g.kind)) continue;
      const d = Math.hypot(g.x - x, g.y - y);
      if (d < bestD) [best, bestD] = [g.id, d];
    }
    return best;
  }

  /** Click on the map to put an NPC there: inside the building or site in view, else at the
   * building, district or settlement under the click (else the nearest named place). */
  function pickPlace(id: string) {
    const done = () => {
      if (pickTool !== tool) return;
      pickTool = null;
      syncTool();
    };
    const tool: PointerTool = {
      down: () => true,
      move: () => {},
      hover: () => {},
      cancel: done,
      up: (x, y) => {
        done();
        void (async () => {
          const n = npcs[id];
          if (!n) return;
          let location: Npc['location'] | null = null;
          const it = view.interior;
          if (it?.inspect(x, y)) location = { id: it.interior.id, level: it.currentLevel, x, y };
          else {
            const hit = await view.gen.query(x, y);
            const town = hit?.kind === 'settlement' && overlay ? settlementAt(overlay, hit.x, hit.y)?.id : null;
            const at = hit?.kind === 'building' || hit?.kind === 'district' ? hit.id : (town ?? nearestNamed(x, y));
            if (at) location = { id: at, x, y };
          }
          if (!location) return toast('Nothing named there: pick a building, a settlement, or near a site');
          N.saveNpc(id, { ...$state.snapshot(n), location }, 'place_npc');
        })();
      },
    };
    pickTool = tool;
    if (shell.phone) shell.snap = 'peek';
    syncTool();
    toast(`${shell.phone ? 'Tap' : 'Click'} on the map where ${npcs[id]?.name ?? 'they'} can be found`);
  }

  const N = notesTools({
    view,
    get edits() {
      return edits;
    },
    get notes() {
      return notes;
    },
    get placeNotes() {
      return placeNotes;
    },
    get renames() {
      return renames;
    },
    get here() {
      return here;
    },
    get worldsMade() {
      return worldsMade;
    },
    get resolvePlace() {
      return resolvePlace;
    },
    get notebookFocus() {
      return notebookFocus;
    },
    get selection() {
      return selection;
    },
    set selection(v) {
      selection = v;
    },
    get moves() {
      return moves;
    },
    set moves(v) {
      moves = v;
    },
    get noteSel() {
      return noteSel;
    },
    set noteSel(v) {
      noteSel = v;
    },
    get notePath() {
      return notePath;
    },
    set notePath(v) {
      notePath = v;
    },
    get pickTool() {
      return pickTool;
    },
    set pickTool(v) {
      pickTool = v;
    },
    toast,
    applyEdits,
    syncTool,
    drawnPair,
    stretchesOf,
    settlementName,
    placeInfo,
    knownName,
    nameOf,
    goName,
    flyToSize,
  });

  /** An NPC into play as a token: where they stand inside, else the middle of the view. */
  async function dropToken(id: string) {
    const n = npcs[id];
    if (!n) return;
    const at = npcInView(id);
    const picture = n.portrait ? ((await getAsset(n.portrait))?.blob ?? null) : null;
    const r = await play.dropNpc(id, n.name, picture, ...(at ?? []));
    if (!r) return void toast('There is nowhere to put a token here');
    if (r.again) return void toast(r.here ? `${n.name} already has a token here` : `${n.name} already has a token, in another place`);
    const t = r.t;
    toast(`${n.name} is on the map${at ? '' : ', in the middle of the view,'} hidden from players`, undefined, { action: { label: 'Show to players', run: () => play.updateToken(t.id, { hidden: undefined }) } });
  }

  const clampZoom = (z: number) => Math.max(view.cam.minZoom, Math.min(view.cam.maxZoom, z));

  /** Fly to frame `size` ft round a point in the part of the map the UI leaves open (beside the
   * place card and the dock, above a phone's sheet and tab bar), at `minPpf` px per ft or closer. */
  function flyToSize(x: number, y: number, size: number, minPpf = 0) {
    const { W, H, left, top, w, h } = freeMap();
    const zoom = clampZoom(Math.max(zoomFor(size, w, h), minPpf > 0 ? Math.log2(minPpf) : -Infinity));
    const ppf = 2 ** zoom;
    view.flyTo({ cx: x + (W / 2 - (left + w / 2)) / ppf, cy: y + (H / 2 - (top + h / 2)) / ppf, zoom });
  }

  /** The part of the map the UI leaves open (screen px); `beside`: beside the map's buttons and the floors too. */
  function freeMap(beside = false) {
    const [W, H] = [view.cam.width, view.cam.height];
    const css = getComputedStyle(document.documentElement);
    const px = (name: string) => parseFloat(css.getPropertyValue(name)) || 0;
    const left = !shell.phone && selection ? 324 : 0;
    let right = px('--dock-w');
    const top = px('--top-h') + 12;
    let bottom = px('--sheet-h') + px('--tabbar-h');
    if (beside) {
      const controls = document.querySelector('[data-map-controls]')?.getBoundingClientRect();
      if (controls) right = Math.max(right, W - controls.left + 8);
      // (A row along the bottom where height is short, else in the buttons' column.)
      const floors = document.querySelector('.floors.row')?.getBoundingClientRect();
      if (floors) bottom = Math.max(bottom, H - floors.top + 8);
    }
    const [w, h] = [Math.max(160, W - left - right), Math.max(160, H - top - bottom)];
    return { W, H, left, top, w, h };
  }

  /** The plan in view centred in the open part of the map, zoomed out if it does not fit there (but
   * its squares are never made too small to work on: a wide site is then centred only). */
  function framePlan() {
    const layer = view.interior;
    if (!layer) return;
    const it = layer.interior;
    // (Measured as it lies on the screen: the view may be turned.)
    const [cos, sin] = [Math.cos(view.cam.turn), Math.sin(view.cam.turn)];
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    it.levels[layer.currentLevel].cells.forEach((c, k) => {
      if (c < 0) return;
      const [i, j] = [k % it.nx, Math.floor(k / it.nx)];
      for (const [x, y] of [layer.toWorld(i, j), layer.toWorld(i + 1, j), layer.toWorld(i, j + 1), layer.toWorld(i + 1, j + 1)].map(([a, b]) => [a * cos - b * sin, a * sin + b * cos])) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    });
    if (x0 > x1) return;
    const { W, H, left, top, w, h } = freeMap(true);
    const fit = Math.log2(Math.min((w - 24) / (x1 - x0), (h - 24) / (y1 - y0)));
    const least = Math.log2(PLAN_SQUARE_PX / 5);
    const zoom = clampZoom(Math.min(view.cam.zoom, Math.max(fit, least)));
    const ppf = 2 ** zoom;
    const [x, y] = [(x0 + x1) / 2 + (W / 2 - (left + w / 2)) / ppf, (y0 + y1) / 2 + (H / 2 - (top + h / 2)) / ppf];
    framed = { cx: x * cos + y * sin, cy: y * cos - x * sin, zoom, w, h };
    view.flyTo({ cx: framed.cx, cy: framed.cy, zoom });
  }
  /** The plan framed anew once the panel or the window has taken more of the map, unless the map was moved since. */
  $effect(() => {
    void [shell.snap, shell.collapsed, shell.phone, shell.low, shell.card];
    if (!D.designer) return void (framed = null);
    let timer = 0;
    const again = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const [f, c] = [framed, view.cam];
        if (!f || Math.abs(c.zoom - f.zoom) > 0.01 || Math.hypot(c.cx - f.cx, c.cy - f.cy) * c.ppf > 4) return;
        const { w, h } = freeMap(true);
        if (w < f.w || h < f.h) framePlan();
      }, 400);
    };
    again();
    window.addEventListener('resize', again);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', again);
    };
  });
  /** Where the plan was last framed, and the room it had (px). */
  let framed: { cx: number; cy: number; zoom: number; w: number; h: number } | null = null;
  /** A plan's square (5 ft) is kept this wide when the plan is framed (px). */
  const PLAN_SQUARE_PX = 16;

  function flyToSelection(s: Selection) {
    if (s.kind === 'feature') flyToSize(s.feature.x, s.feature.y, frameSize(s.feature));
    else if (s.kind === 'district') flyToSize(s.hit.x, s.hit.y, Math.max(600, s.hit.size_ft * 1.3));
    else flyToSize(s.hit.x, s.hit.y, Math.max(120, s.hit.size_ft * 6));
  }

  /** A building drawn by hand's building on the map (its card is the building's), else null
   * (removed, or not answered: its feature's card stays). */
  async function drawnHit(id: string): Promise<BuildingHit | null> {
    const p = drawnPair(id);
    if (!p || p.entry.removed) return null;
    const hit = await view.gen.query(p.entry.x, p.entry.y);
    if (hit?.kind === 'building' && hit.id !== p.b && P.below.hostOf(hit.id) === p.b) return P.below.hitOf(p.b);
    return hit?.kind === 'building' && hit.id === p.b ? hit : null;
  }

  /** Counts choices of a place, so an answer that comes late never overrides a newer one. */
  let selectSeq = 0;

  /** Select a place (`fly`: and frame it). A building drawn by hand shows its building's card,
   * whichever way it was opened. */
  async function choose(s: Selection, fly: boolean) {
    const seq = ++selectSeq;
    if (s.kind === 'feature' && drawnPair(s.feature.id)) {
      const was = selection;
      const hit = await drawnHit(s.feature.id);
      // (Something else chosen meanwhile wins.)
      if (seq !== selectSeq || selection !== was) return;
      if (hit) s = { kind: 'building', hit };
    }
    selection = s;
    if (fly) flyToSelection(s);
  }

  function select(s: Selection) {
    void choose(s, true);
  }

  async function pick(x: number, y: number, sx: number, sy: number) {
    if (townOn && T.townPicking) {
      T.townPicking = false;
      const f = layoutFeature(view.townAt(x, y));
      if (f) void choose({ kind: 'feature', feature: f }, false);
      else toast('No town there');
      return;
    }
    if (townOn && T.townTool) return T.townPick(x, y);
    view.markRoom(null);
    const seq = ++selectSeq;
    const f = view.labels?.hit(sx, sy);
    const shop = f?.kind === 'place' ? view.labels?.placeHit(f.id) : null;
    if (shop) {
      selection = { kind: 'building', hit: shop };
      return;
    }
    if (f?.kind === 'district') {
      const kind = (f.detail ?? '').replace(/ district$/, '');
      selection = { kind: 'district', hit: { kind: 'district', id: f.id, settlement: Number(f.id.split(':')[1]), name: f.name, district_kind: kind, x: f.x, y: f.y, size_ft: f.extent_ft * 0.7 } };
      return;
    }
    if (f) {
      // (The mark of a way down in a building's cellar stands on the building: it was clicked,
      // and its card lists the site.)
      const over = P.below.hostOf(f.id);
      const under = over ? await P.below.hitOf(over) : null;
      if (seq !== selectSeq) return;
      if (under) return void (selection = { kind: 'building', hit: under });
      return void choose({ kind: 'feature', feature: f }, false);
    }
    const hit = await P.below.queryPast(x, y);
    if (seq !== selectSeq) return;
    // (A way down put there by hand, in the open: its own card, as from its label.)
    const site = hit?.kind === 'building' ? P.below.siteOf(hit.id) : null;
    const made = site && overlay?.features.find((g) => g.id === site);
    if (made) selection = { kind: 'feature', feature: made };
    else if (hit?.kind === 'building') selection = { kind: 'building', hit };
    else if (hit?.kind === 'district') selection = { kind: 'district', hit };
    else if (hit?.kind === 'settlement' && overlay) {
      const feature = settlementAt(overlay, hit.x, hit.y);
      selection = feature ? { kind: 'feature', feature } : null;
    } else selection = null;
  }

  /** Undo and redo go to the designer's history while it is open, then the sketch's (which has
   * no redo), then the world's edits. */
  function undoAny() {
    S.scatterArmed?.tool.putBack();
    if (D.designer) D.designer.undo();
    else if (sketchOn) sketcher.undo();
    else undo();
  }

  function redoAny() {
    S.scatterArmed?.tool.putBack();
    if (D.designer) D.designer.redo();
    else if (!sketchOn) redo();
  }

  // Undo and redo as the buttons show them (following the designer's, the sketch's or the
  // world's history).
  const canUndo = $derived((void D.designVersion, void sketchVersion, void undoHistory.version, D.designer ? D.designer.canUndo : sketchOn ? sketcher.canUndo : undoHistory.canUndo || !!P.added));
  const canRedo = $derived((void D.designVersion, void undoHistory.version, D.designer ? D.designer.canRedo : !sketchOn && undoHistory.canRedo));
  const undoLabel = $derived(D.designer || sketchOn ? null : (undoHistory.undoLabel ?? (P.added ? `added ${P.added.name}` : null)));
  const redoLabel = $derived(D.designer || sketchOn ? null : undoHistory.redoLabel);

  /** The battlemap grid, shown or not (kept by the map across worlds). */
  let gridOn = $state(true);
  function setGrid(on: boolean) {
    gridOn = on;
    view.setGrid(on);
  }

  /** Tree crowns on battlemaps, or only their trunks (display only, kept across worlds). */
  let canopyOn = $state(true);
  function setCanopy(on: boolean) {
    canopyOn = on;
    view.setCanopy(on);
  }

  /** A zoom button: a step in or out, about the middle of the view. */
  function zoomStep(d: number) {
    view.flyTo({ cx: view.cam.cx, cy: view.cam.cy, zoom: clampZoom(view.cam.zoom + d) }, 2);
  }

  /** Out to the whole map (out of the building or site first, the design guard asking). */
  function wholeMap() {
    if (D.designer?.dirty) return ask('design', wholeMap);
    if (view.interior) view.exitBuilding();
    view.fitWorld();
  }

  // Every keyboard shortcut (the table in keymap.ts), and what Escape steps back from.
  const keymap = buildKeymap({
    section: () => shell.section,
    editTab: () => shell.tabs.edit,
    playOn: () => playOn,
    sketching: () => sketchOn,
    designing: () => !!D.designer,
    linksToggle: () => {
      if (L.linkOn ? !canDesign : !L.canLink) return false;
      if (L.linkOn) L.closeLinks();
      else L.openLinks();
      return true;
    },
    linking: () => L.linkOn && !!L.linkPicked,
    linkRemove: () => L.linkPicked && L.removeLink(L.linkPicked),
    inside: () => !!view.interior,
    building: () => !!B.buildArmed,
    tokensSelected: () => play.selection.size > 0,
    toggle,
    focusSearch: () => {
      const el = document.getElementById('map-search') as HTMLInputElement | null;
      el?.focus();
      el?.select();
    },
    help: () => (shell.help = !shell.help),
    stats: () => shell.setStats(!shell.stats),
    wholeMap,
    grid: () => setGrid(!gridOn),
    canopy: () => setCanopy(!canopyOn),
    places: () => view.setPlaces(!view.places),
    seaLanes: () => view.setSeaLanes(!view.seaLanes),
    hexes: () => view.setHexes(!view.hexesOn),
    zoom: (dz) => view.zoomBy(dz),
    pan: (dx, dy) => view.panBy(dx, dy),
    level: (d) => view.levelBy(d),
    // (As the compass: back to the map as it lies once turned any way, else north up.)
    northUp: () => (northUp || quarter ? turnQuarter(0) : setNorthUp(true)),
    turn: (d) => turnQuarter(d),
    undo: undoAny,
    redo: redoAny,
    generate: () => (sketchOn ? exitSketch(true) : void generate(draftWorld(), { keepSketch: true })),
    saveDesign: () => {
      if (D.designBlocked) toast('Fix the problems marked ✕ before saving');
      else if (!D.designer?.dirty) toast('Nothing new to save');
      else D.saveDesign();
    },
    sketchTool: (t) => (sketchSettings.tool = t),
    scatterMode: (m) => {
      S.scatter.mode = m;
      if (m === 'place' && S.scatter.kinds.length > 1) S.scatter.kinds = [S.scatter.kinds[0]];
    },
    placing: S.placer,
    buildCross: () => B.keyCross(),
    buildHarbour: () => B.keyHarbour(),
    buildRoad: () => B.keyRoad(),
    buildFence: () => B.keyFence(),
    buildWorks: (m) => B.setBuildMode(m),
    buildShape: (k) => B.keyShape(k),
    buildQuick: (m) => B.setBuildMode(m),
    buildFinish: () => B.finish(),
    buildBack: () => B.back(),
    editTool: () => editTool,
    openTool,
    selectDelete: () => Sel.removeOpen(),
    designMode: (m) => {
      // (Rock and corridors are underground; wall lines and taking walls away, in buildings.)
      const inBuilding = D.designer?.building ?? false;
      if (inBuilding ? m === 'corridor' || m === 'rock' || m === 'terrain' : m === 'wall' || m === 'merge') return;
      D.designSettings = { ...D.designSettings, mode: m };
    },
    townMode: (m) => {
      T.townMode = m;
      T.townMerging = false;
      T.townTool?.reset();
      T.streetTool?.reset();
    },
    // (Not while the trace underlay is being adjusted: Backspace/Delete would take a street away.)
    townHand: () => !!T.streetPlan && !(townUnderlay.adjust && townUnderlay.visible),
    townStreetFinish: () => (T.streetTool && T.streetDrawn ? (T.streetTool.finish(T.townMode === 'area'), true) : false),
    townStreetBack: () => !!T.streetTool?.back(),
    townStreetDelete: () => T.deletePicked(),
    townBrush: (d) => (T.townSize = Math.max(0.25, Math.min(4, T.townSize * (d > 0 ? 1.15 : 1 / 1.15)))),
    groundMode: (m) => (G.ground.mode = m),
    groundBrush: (d) => G.groundArmed?.size(d),
    groundRemove: () => !!G.groundArmed?.remove(),
    playTool: (t) => pickPlayTool(t),
    removeTokens: () => play.removeSelected(),
    newToken: () => play.newTokenAtPointer(),
    duplicateTokens: () => play.duplicateSelected(),
    copyTokens: () => play.copySelected(),
    pasteTokens: () => play.pasteAtPointer(),
    escape: [
      () => (shell.help ? ((shell.help = false), true) : false),
      () => (shell.account ? ((shell.account = false), true) : false),
      () => (shell.menu || moves ? ((shell.menu = null), (moves = null), true) : false),
      () => (picker ? ((picker = null), true) : tokenMenu ? (closeTokenMenu(), true) : false),
      () => (shell.ask ? (void answer('keep'), true) : false),
      () => {
        const el = document.activeElement as HTMLElement | null;
        if (focusKind(el) !== 'text') return false;
        el!.blur();
        return true;
      },
      () => (shell.section === 'play' && shell.playMenu ? ((shell.playMenu = null), true) : false),
      () => (playOn ? play.escape() : false),
      () => !!S.placer()?.escape(),
      () => !!G.groundArmed?.escape(),
      () => (Sel.tool ? Sel.escape() : false),
      ...B.escapes,
      () => !!T.townTool?.reset(),
      () => !!T.streetTool?.reset(),
      () => (T.streetBackAsk ? ((T.streetBackAsk = false), true) : false),
      () => (townOn && T.streetPick ? ((T.streetPick = null), true) : false),
      () => (sketchOn && tracer.picking ? ((tracer.picking = null), true) : false),
      () => (sketchOn && underlay.adjust ? ((underlay.adjust = false), true) : false),
      () => (townOn && townUnderlay.adjust ? ((townUnderlay.adjust = false), true) : false),
      () => (T.townMerging ? ((T.townMerging = false), true) : false),
      () => (T.newDistrict ? ((T.newDistrict = false), true) : false),
      () => (townOn && (T.townPatch !== null || T.townCorner !== null) ? ((T.townPatch = null), (T.townCorner = null), true) : false),
      () => (P.placeArmed ? (P.disarmPlace(), true) : false),
      () => (pickTool ? ((pickTool = null), syncTool(), true) : false),
      () => (L.linkOn && (L.linkFirst || L.linkPicked) ? ((L.linkFirst = L.linkPicked = null), true) : false),
      () => (D.designer ? (openTool('select'), true) : false),
      () => (shell.phone && shell.card ? ((shell.card = false), true) : false),
      () => (noteSel ? (N.closeNote(), true) : false),
      // (With nothing in progress, back to Select before leaving the building.)
      () => (editTool && editTool !== 'select' ? (openTool('select'), true) : false),
      () => (view.interior ? (leaveSite(), true) : false),
      () => (selection ? ((selection = null), true) : false),
    ],
  });

  async function startBench() {
    if (benchRunning) return;
    benchRunning = true;
    bench = null;
    try {
      const { runBench } = await import('./dev/bench');
      bench = await runBench(view, undefined, $state.snapshot(world) as WorldFile);
    } finally {
      benchRunning = false;
    }
  }

  onMount(() => {
    view.onHud = (s) => (hud = s);
    // Underground sites take the name of the place they open from (`u:<layout>:<entrance>`,
    // sewer sections `w:<layout>:<sx>:<sy>`), unless renamed; the sewers by the network's name
    // (`w:<layout>`) once it has one.
    view.onInterior = (s) => {
      const net = s && !renames[s.id] && /^w:(\d+):/.exec(s.id);
      const netName = net ? renames[`w:${net[1]}`] : undefined;
      inside = s && netName ? { ...s, name: netName } : s && /^[uwky]:/.test(s.id) && !renames[s.id] ? { ...s, name: `${settlementName(Number(s.id.split(':')[1]))} · ${s.name}` } : s;
      // Out of the site being designed: the designer shuts.
      if (D.designer && s?.id !== D.designer.id) D.closeDesigner();
      else if (D.designer) D.designer.levelShown();
      // In or out of a building: Objects' hand is put back (it can't be put down in there) and
      // its ghost, chip and ring follow; Ground's ring too.
      if (S.scatterArmed) {
        if (s) S.scatterArmed.tool.putBack();
        S.scatterArmed.tool.refresh();
      }
      G.groundArmed?.refresh();
    };
    view.onPick = (x, y, sx, sy) => void pick(x, y, sx, sy);
    view.onPlaces = (on) => setPlaces(on);
    view.onNamed = (r) => {
      if (overlay) named = r;
    };
    view.setPlaces(places);
    view.onSeaLanes = (on) => setSeaLanes(on);
    view.setSeaLanes(seaLanes);
    view.onHexes = (on) => setHexes(on);
    view.setHexes(hexesOn);
    view.onMoves = (list, x, y) => (moves = list.length ? { list, x, y } : null);
    view.onNote = (id) => N.openNote(id);
    view.onRoom = (id) => {
      if (!playOn) N.openNote(id);
    };
    view.setRoomNotes(roomNotesOn);
    view.onOverlay = (o) => {
      overlay = o;
      // (The card of a village or town just added: its people are counted after it is on the map.)
      const s = selection?.kind === 'feature' && selection.feature.id.startsWith('c:') ? selection.feature : null;
      const f = s && o?.features.find((g) => g.id === s.id);
      if (f && f.detail !== s.detail) selection = { kind: 'feature', feature: f };
    };
    const onKey = createKeyHandler(() => keymap, () => shell.help || shell.account || !!shell.ask || !!versionAsk || !!openAsk || !!restoreAsk);
    window.addEventListener('keydown', onKey);
    // Changes not yet stored are stored before the page goes.
    const flush = () => savePending() && flushSave();
    const hidden = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hidden);
    if (lowMemory()) toast('This device has little memory: big cities may close the tab');
    (async () => {
      await view.mount(container);
      // The world the address names (a link may name one kept in another browser).
      const link = await readLink(location, linked);
      if (link.missing) toast('This link names a world kept in another browser’s library: download it there and open the file here', undefined, { sticky: true });
      let w = link.world ?? newWorld(1);
      // (This tab's own address, made before the edits stored caught up: those are taken.)
      const own = !!w.edits && ownLinks().includes(editsStamp(w.edits));
      if (own) w = { gen_version: w.gen_version, seed: w.seed, params: w.params, ...(w.sketch ? { sketch: w.sketch } : {}) };
      // (?bench=city: the acceptance world, whatever the address names.)
      const city = params.get('bench') === 'city' ? await (await import('./dev/bench')).cityWorld() : null;
      if (city) w = city;
      else if (params.get('bench') === 'city') toast('The acceptance world is served by the dev server only');
      await generate(w, { from: w.edits ? 'link' : null });
      await runUrlBench(params, city, {
        view,
        play,
        startPlay: async () => {
          await startPlay();
          go('play');
        },
        edits: () => edits,
        applyEdit: (e) => applyEdits(e, { tool: 'sync', label: 'Bench edit' }, 'user', { record: false, send: false }),
        toast: (text) => toast(text),
        setBench: (r) => (bench = r),
        setRunning: (on) => (benchRunning = on),
        startBench: () => void startBench(),
      });
    })();
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hidden);
      sync.dispose();
      view.gen.dispose();
    };
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="map" bind:this={container} onpointerdowncapture={mapTouched} ondragover={mapDragOver} ondrop={mapDrop}></div>

{#snippet askBar()}
  {#if shell.ask}<Confirm ask={shell.ask} blocked={D.designBlocked} seconds={genSeconds} onKeep={() => void answer('keep')} onDrop={() => void answer('drop')} onCommit={() => void answer('commit')} onSave={() => void answer('save')} />{/if}
{/snippet}

{#snippet floorPicker()}
  {#if inside}
    <FloorSelector
      state={inside}
      onLevel={(i) => view.setInteriorLevel(i)}
      onExit={leaveSite}
      onDesign={canDesign && !D.designer ? () => go('edit', 'design') : undefined}
      designed={!!edits.designs?.[inside.id]}
    />
  {/if}
{/snippet}

{#if ready}
  <TopBar
    {crumbs}
    onFly={(c) => flyToSize(c.x, c.y, c.size)}
    working={busy ? (progress !== null ? `${status} ${Math.round(progress * 100)}%` : status) : null}
    menuOpen={shell.menu === 'main'}
    onMenu={() => (shell.menu = shell.menu === 'main' ? null : 'main')}
    onLibrary={showLibrary}
  >
    {#snippet search()}
      {#if overlay}
        <Search
          overlay={searchOverlay ?? overlay}
          {renames}
          searchBuildings={(q, rect) => view.gen.searchBuildings(q, rect)}
          viewRect={() => view.cam.viewRect()}
          {whereName}
          {inTown}
          drawnOf={(id) => drawnBuilding(id)?.id ?? null}
          onSelect={select}
          {npcs}
          {plots}
          notes={placeNotes}
          resolve={resolvePlace}
          onNpc={(id) => openNotebook('npcs', id)}
          onPlot={(id) => openNotebook('plots', id)}
          onNote={(id) => void showPlace(id)}
          tokens={() => play.state.tokens}
          onToken={(id) => void showToken(id)}
          levelNames={(id) => view.gen.interior(id).then((it) => it?.levels.map((l) => l.name) ?? null)}
          searchUnder={(q, f) => view.gen.searchUnder(q, f)}
          onUnder={(id) => void goUnder(id)}
          onType={() => view.markRoom(null)}
        />
      {/if}
    {/snippet}
    {#snippet menu()}
      <MainMenu
        {world}
        onNewWorld={() => go('world', 'generate')}
        onWorlds={showLibrary}
        onDownload={() => void downloadWorld()}
        onResetSession={playOn ? () => play.resetSession() : null}
        onClose={() => (shell.menu = null)}
      />
    {/snippet}
  </TopBar>
  <SectionBar playing={playOn} onSection={toggle} />
  {#if progress !== null}<div class="progress" style:width="{Math.round(progress * 100)}%"></div>{/if}

  {#if noteSheet && noteSel}
    <Dock waiting={Q.waitBar} title={noteSel.startsWith('m:') ? 'Note' : 'Room'} icon="note" onClose={N.closeNote} back={shell.section ? { label: SECTIONS.find((s) => s.key === shell.section)?.label ?? 'panel', go: () => (shell.card = false) } : undefined}>
      {#snippet children(peek)}
        {#if noteSel}{@render noteCard(noteSel, true, peek)}{/if}
      {/snippet}
    </Dock>
  {:else if cardSheet && selection}
    <Dock
      waiting={Q.waitBar}
      title="Place"
      icon="pin"
      bare
      onClose={closeCard}
    >
      {#snippet children(peek)}
        {#if selection}{@render placeCard(selection, true, peek)}{/if}
      {/snippet}
    </Dock>
  {:else if shell.section === 'world'}
    <Dock
      waiting={Q.waitBar}
      title="World"
      icon="globe"
      tabs={[
        {
          key: 'generate',
          label: 'Settings',
          icon: 'globe',
          badge: worldDraft.changed(world) && !busy ? { text: '↻', title: 'Settings changed: not generated yet' } : undefined,
          hint: 'Seed and settings. New settings make a different world; each world keeps its own changes.',
        },
        {
          key: 'sketch',
          label: 'Sketch',
          icon: 'sketch',
          dot: sketchOn,
          title: sketchOn ? 'Sketching' : 'Draw coastlines, ranges, rivers, biomes, towns and roads',
          hint: 'Draw the continent: coasts, mountains, rivers, biomes, towns and roads. Generate remakes this world to fit.',
        },
        { key: 'library', label: 'Library', icon: 'folder', hint: 'Save, open, download and share your worlds.' },
      ]}
      tab={shell.tabs.world}
      onTab={(k) => go('world', k)}
      onClose={() => go(null)}
      ask={shell.ask ? askBar : undefined}
    >
      {#snippet children(peek)}
        {#if shell.tabs.world === 'sketch' && sketchOn}
          {@const SketchPanel = Panels.sketch.c}
          {#if SketchPanel}<SketchPanel
            {sketcher}
            bind:settings={sketchSettings}
            version={sketchVersion}
            conflicts={sketchConflicts}
            {previewStatus}
            {showPreview}
            {busy}
            {peek}
            onPreview={setShowPreview}
            onConflict={(c) => flyToSize(c.x, c.y, 60 * 5280)}
            onGenerate={() => exitSketch(true)}
            onStop={stopSketch}
          />{/if}
        {:else if !peek}
          {#if shell.tabs.world === 'generate'}
            <GenerateTab
              draft={worldDraft}
              {world}
              {busy}
              {status}
              {progress}
              sketching={sketchOn}
              strokes={sketchStrokes.length}
              sketchLand={drawsLand(sketchStrokes)}
              paintedBiomes={sketchStrokes.filter((s) => s.tool === 'biome').length}
              pins={sketchStrokes.filter((s) => s.tool === 'pin').length}
              roads={sketchStrokes.filter((s) => s.tool === 'road' && s.kind !== 'none').length}
              seconds={genSeconds}
              onGenerate={() => void generate(draftWorld(), { keepSketch: true })}
            />
          {:else if shell.tabs.world === 'sketch'}
            {#if playOn}
              <div class="empty">
                <p>Sketching redraws the world, so it waits until the session ends.</p>
                <button class="ws-btn" onclick={stopPlay}><Icon name="stop" size={14} /> Stop playing</button>
              </div>
            {:else}
              <div class="empty">
                <p>Draw coastlines, mountain ranges, rivers, biomes and settlements over the map, then generate the world they describe.</p>
                <button class="ws-btn primary" onclick={enterSketch} disabled={busy}><Icon name="sketch" size={16} /> Start sketching</button>
              </div>
            {/if}
          {:else}
            <LibraryTab {world} {busy} unexported={unexportedCount} keeps={syncKeeps} onOpen={openWorld} onDownload={() => void downloadWorld()} onCopyLink={() => void copyLink()} onBackup={backupLibrary} onRestore={restoreLibrary} onStartOver={D.startOver} hosting={hostingRoom} onHost={(id) => void hostRoom(id)} {hostBusy} onStopHosting={() => play.leaveRoom()} onSay={(t) => void toast(t)} />
          {/if}
        {/if}
      {/snippet}
    </Dock>
  {:else if shell.section === 'edit'}
    <!-- (Select in the header, the groups and tools in place of tabs.) -->
    {#snippet selectButton()}
      <button class="ws-btn quiet select" class:on={editTool === 'select'} aria-pressed={editTool === 'select'} onclick={() => openTool('select')} title="{TOOL.select.label} (A): {TOOL.select.hint}">
        <Icon name="pointer" size={16} />Select{#if !shell.phone}<kbd class="ws-kbd">A</kbd>{/if}
      </button>
    {/snippet}
    {#snippet editStrip(peek: boolean)}
      <EditStrip tool={editTool} {peek} off={toolsOff} onTool={(t) => void openTool(t)} started={editTool === 'rooms' && (!!D.designer || canDesign || canPocket)} />
    {/snippet}
    <Dock
      waiting={Q.waitBar}
      title={editTitle}
      icon="pencil"
      strip={editStrip}
      actions={selectButton}
      onClose={() => go(null)}
      ask={shell.ask ? askBar : undefined}
    >
      {#snippet children(peek)}
        {#if placeOn}
          <PlacePanel
            armed={P.placeArmed}
            {peek}
            onPlace={(c, label, stay) => P.armPlace(c, label, null, stay)}
            onCancel={P.disarmPlace}
            onTowns={() => go('world', 'sketch')}
            playing={playOn}
            seconds={genSeconds}
            bind:way={P.placeWay}
            added={P.added && !P.added.changes && P.added !== P.addedDone ? (P.added.id ? `Added ${renames[P.added.id] ?? P.added.name}.` : 'The pin placed no settlement.') : P.placedName ? `Added ${P.placedName}.` : null}
            onTakeBack={P.added && !P.added.changes && P.added !== P.addedDone ? () => P.takeBack() : undefined}
            onDone={() => (P.clearPlaced(), (P.addedDone = P.added))}
          />
        {:else if buildOn}
          <BuildPanel
            bind:settings={B.build}
            funcs={B.buildFuncs}
            editing={B.buildEditing ? (B.genEditing?.name ?? drawnBuilding(B.buildEditing)?.name ?? null) : null}
            mode={B.buildMode}
            bind:works={B.works}
            worksEditing={B.worksSite(B.worksEditing)?.name ?? null}
            handTown={!!T.streetPlan}
            onWorksSave={B.saveWorks}
            bind:stamp={B.stampSet}
            bind:row={B.rowSet}
            bind:lasso={B.lassoSet}
            quick={B.quick}
            onPlace={B.quickPlace}
            onDrop={B.quickDrop}
            bind:cross={B.cross}
            crossEditing={B.crossEditing ? (edits.crossings?.[B.crossEditing]?.kind ?? null) : null}
            {near}
            {peek}
            onSave={B.saveBuilding}
            onDone={() => (B.done(), doneBack())}
            plotEditing={B.plotEditing ? B.plotName : null}
            onPlotRemove={() => (B.removePlot(), doneBack())}
            islets={isletRows}
            onIslet={setIslet}
            onGoIslet={(x, y) => view.flyTo({ cx: x, cy: y, zoom: clampZoom(Math.max(view.cam.zoom, 3)) })}
            onMode={B.setBuildMode}
            onCrossSave={B.saveCrossing}
            onCrossRemove={B.removeCrossing}
            bind:water={B.water}
            bind:lava={B.lava}
            waterPicked={B.waterPicked && edits.waters?.[B.waterPicked] ? B.waterInfo(edits.waters[B.waterPicked], edits.renames?.[B.waterPicked] ?? '') : null}
            onWaterChange={B.changeWater}
            onWaterRemove={B.removeWater}
            bind:road={B.road}
            roadPicked={B.roadPicked && edits.paths?.[B.roadPicked] ? { kind: edits.paths[B.roadPicked].type, width: edits.paths[B.roadPicked].width ?? kindWidth(edits.paths[B.roadPicked].type), name: edits.paths[B.roadPicked].name ?? '' } : null}
            onRoadChange={B.changeRoad}
            onRoadRemove={B.removeRoad}
            onHarbourRemove={B.removeWharf}
            bind:fence={B.fences.fence}
            bind:harbour={B.harbour}
            harbourPicked={B.harbourPicked}
            onZoomIn={zoomToReach}
          >
            {#snippet select()}<SelectPanel sel={Sel} {peek} purpose={Sel.purpose} />{/snippet}
          </BuildPanel>
        {:else if townOn}
          {@const TownPanel = Panels.town.c}
          {#if TownPanel}<TownPanel
            plan={T.townPlan}
            name={T.townName}
            note={T.townNote}
            mode={T.townMode}
            bind:size={T.townSize}
            selected={T.townSelected}
            corner={T.townCornerPicked}
            merging={T.townMerging}
            busy={T.townBusy}
            near={T.townNear}
            wallWhy={T.townWallWhy}
            {peek}
            onMode={(m) => ((T.townMode = m), (T.townMerging = false), T.townTool?.reset(), T.streetTool?.reset())}
            streets={T.streetPlan}
            streetPick={T.streetPick}
            streetDrawn={T.streetDrawn}
            bind:streetClass={T.streetClass}
            bind:streetOpen={T.streetOpen}
            bind:wallSpacing={T.wallSpacing}
            bind:wallName={T.wallName}
            onStreets={(reqs, what) => void T.streetChanges(reqs, what)}
            onStreet={(req, what) => void T.streetChange(req, what)}
            onStreetFinish={(closed) => T.streetTool?.finish(closed)}
            onStreetBack={() => T.streetTool?.back()}
            onStreetPick={(p) => (T.streetPick = p)}
            onChange={(req, what) => void T.townChange(req, what)}
            onMerge={() => (T.townMerging = !T.townMerging)}
            onZoomIn={T.townZoomIn}
            picking={T.townPicking}
            onChangeTown={() => (T.townPicking = !T.townPicking)}
            names={renames}
            newDistrict={T.newDistrict}
            onNewDistrict={(on) => (T.newDistrict = on)}
            onSettings={townSettings}
            part={T.townPart}
          />{/if}
        {:else if groundOn}
          <GroundPanel
            bind:settings={G.ground}
            selected={G.groundChosen}
            sea={view.geom?.sea_level_ft ?? 0}
            near={G.groundNear}
            inside={!!inside}
            {peek}
            onPlateau={(id, p) => G.groundArmed?.change(id, p)}
            onRemove={() => G.groundArmed?.remove()}
            onZoomIn={zoomToReach}
          />
        {:else if scatterOn}
          <ScatterPanel
            {peek}
              bind:settings={S.scatter}
              catalog={view.battle?.catalog ?? []}
              sprites={edits.sprites ?? {}}
              placed={S.placedSprites}
              thumbs={() => view.battle?.thumbs()}
              picture={assetUrl}
              onUpload={S.uploadSprite}
              onSprite={S.saveSprite}
              inside={scatterInside}
              onRooms={furnishHere}
              held={S.held}
              onTurn={(d) => S.scatterArmed?.tool.turn(d, false)}
              onAuto={() => S.scatterArmed?.tool.turnReset()}
              onEmpty={() => S.scatterArmed?.tool.escape() || (S.scatter.kinds = [])}
              onSize={(d) => S.scatterArmed?.tool.size(d)}
            />
        {:else if shell.tabs.edit === 'design' && L.linkOn}
          <LinkPanel
            {peek}
            here={inside ? `${inside.name} · ${inside.levels[inside.level]?.name ?? ''}` : ''}
            first={L.linkFirst ? L.endName(L.linkFirst.level) : null}
            bind:way={L.linkWay}
            bind:name={L.linkName}
            links={L.linksHere}
            picked={L.linkPicked}
            note={L.linkNote}
            onPick={(id) => ((L.linkPicked = id), (L.linkFirst = null))}
            onChange={L.changeLink}
            onRemove={L.removeLink}
            onDrop={() => (L.linkFirst = null)}
            onRooms={canDesign || canPocket ? L.closeLinks : undefined}
          />
        {:else if canPocket && shell.tabs.edit === 'design'}
          {@const PocketCard = Panels.pocket.c}
          {#if PocketCard}<PocketCard pk={PK} {peek} onLinks={L.canLink ? L.openLinks : undefined} />{/if}
        {:else if D.designer}
          {@const DesignPanel = Panels.design.c}
          {#if DesignPanel}<DesignPanel
            {peek}
              designer={D.designer}
              version={D.designVersion}
              bind:settings={D.designSettings}
              catalog={D.underCatalog}
              name={inside?.name ?? 'the site'}
              {renames}
              saved={!!edits.designs?.[D.designer.id]}
              sprites={edits.sprites ?? {}}
              picture={assetUrl}
              onRename={rename}
              onSave={D.saveDesign}
              onReset={D.resetDesign}
              onProblem={D.showProblem}
              held={S.held}
              onLinks={L.canLink ? L.openLinks : undefined}
            />{/if}
        {:else if shell.tabs.edit === 'design' && !peek}
          <div class="empty"><p>Opening the designer…</p></div>
        {/if}
      {/snippet}
    </Dock>
  {:else if shell.section === 'notes'}
    <Dock
      waiting={Q.waitBar}
      title="Notes"
      icon="book"
      tabs={[
        { key: 'npcs', label: `NPCs (${Object.keys(npcs).length})`, icon: 'user', hint: 'Who they are, where they are, how they feel about the players.' },
        { key: 'plots', label: `Plots (${Object.keys(plots).length})`, icon: 'scroll', hint: 'Plot points tied to places and NPCs.' },
        { key: 'notes', label: `Notes (${Object.keys(placeNotes).length})`, icon: 'note', hint: 'Every note: on places, on rooms and at points in them. Find them by tag.' },
        { key: 'gazetteer', label: 'Gazetteer', icon: 'tag', hint: 'Every name in the world: rename it, hide a place from the map, write notes only you see.' },
      ]}
      tab={notebookFocus.tab}
      onTab={(k) => openNotebook(k as NotesTab, null)}
      onClose={() => go(null)}
      ask={shell.ask ? askBar : undefined}
    >
      {#snippet children(peek)}
        {#if peek}
          <!-- (Folded down: the tabs alone.) -->
        {:else if notebookFocus.tab === 'notes'}
          <NoteList rows={N.noteRows} onOpen={(id) => void N.goNote(id)} />
        {:else if notebookFocus.tab === 'gazetteer'}
          {@const Gazetteer = Panels.gazetteer.c}
          {#if overlay && Gazetteer}
            <Gazetteer
              features={namedFeatures.length ? [...overlay.features, ...namedFeatures] : overlay.features}
              {renames}
              hidden={placeHidden}
              notes={placeNotes}
              noteKey={placeKey}
              {here}
              focus={notebookFocus}
              scopeOf={gazetteerScope}
              {placesIn}
              buildingOf={(id) => (drawnBuilding(id) ? drawnBuildingId(id) : null)}
              townIn={(id) => {
                const li = layoutIndexOf(id);
                return li >= settlements.length ? layoutRef(townOf(li)) : null;
              }}
              what={siteWhat}
              version={namesVersion}
              list={async (scope) => withPockets(scope, await view.gen.names(scope))}
              resolve={resolvePlace}
              onRename={rename}
              onHide={N.setHidden}
              onNote={(id, note, name) => N.setNote(id, note, name)}
              onGo={(id) => void goName(id)}
              onShow={(id) => void showPlace(id)}
              aside={asideGroups}
              asideWhat={(x) => asideWhat(x, edits)}
              onForget={(entries, label) => applyEdits(forgetAside(edits, entries), { tool: 'forget_aside', label }, 'user')}
              removed={Q.removedMade}
              onRestoreRemoved={(id) => void Q.restoreSettlement(id)}
              removedRoads={Q.removedRoads}
              onBringBack={(id) => void Q.bringBackRoad(id)}
              changedFences={Q.changedFences}
              onBringBackFences={(key) => void Q.bringBackFences(key)}
              removedAt={(n) => {
                const c = edits.created?.find((x) => x.removed && x.aside === n);
                return c ? (renames[c.id] ?? c.name) : null;
              }}
            />
          {/if}
        {:else}
          {@const Notebook = Panels.notebook.c}
          {#if Notebook}<Notebook
            {npcs}
            {plots}
            {renames}
            {here}
            {samePlace}
            focus={notebookFocus}
            playing={playOn}
            resolve={resolvePlace}
            levelName={(id, l) => (inside?.id === id ? (inside.levels[l]?.name ?? null) : null)}
            onNpc={N.saveNpc}
            onPlot={N.savePlot}
            onGo={(id) => void goTo(id)}
            onPick={pickPlace}
            onToken={(id) => void dropToken(id)}
            onError={(t) => toast(t)}
            onFocus={openNotebook}
          />{/if}
        {/if}
      {/snippet}
    </Dock>
  {:else if shell.section === 'play'}
    <PlayToolbar tool={playToolNow} onTool={pickPlayTool}>
      {#snippet options()}
        {@const ToolOptions = Panels.playOptions.c}
        {#if ToolOptions}<ToolOptions {play} version={playVersion} onTool={pickPlayTool} close={battlemapTier} onZoomIn={zoomToPlay} />{/if}
      {/snippet}
    </PlayToolbar>
    <PlayBar
      menu={shell.playMenu}
      onMenu={(m) => (shell.playMenu = m)}
      {playersOpen}
      online={!!online.config}
      seated={playersSeated}
      onStop={stopPlay}
      waiting={Q.waitBar}
      ask={shell.ask ? askBar : undefined}
    >
      {@const PlayMenus = Panels.play.c}
      {#if PlayMenus}<PlayMenus {play} version={playVersion} menu={shell.playMenu} grid={gridOn} onGrid={setGrid} hexes={{ on: hexesOn, grid: hexGrid(edits), set: !!edits.hexes?.[HEX_KEY] }} onHexes={(on) => view.setHexes(on)} onHexGrid={setHexGrid} onGo={(id) => void showToken(id)} />{/if}
    </PlayBar>
  {:else if shell.ask}
    <div class="asking">{@render askBar()}</div>
  {:else if Q.waitBar}
    <!-- (No panel open: the changes waiting for a remake keep their bar, over the map.) -->
    <div class="waitbar ws-panel" role="status">
      <span>{Q.waitBar.n} {Q.waitBar.n === 1 ? 'change waits' : 'changes wait'} for a remake</span>
      <button class="ws-btn primary" disabled={Q.waitBar.busy} onclick={Q.waitBar.run} title={Q.waitBar.title}><Icon name="rotate-cw" size={16} /> Remake the world</button>
    </div>
  {/if}

  {#if noteSel && !selection && !shell.phone}{@render noteCard(noteSel, false, shell.short && !!shell.section)}{/if}
  {#if shell.phone && noteSel && shell.section && !shell.card}
    <button class="chip" data-chip onclick={() => ((shell.card = true), (shell.snap = 'half'))}><Icon name="note" size={16} /><span>{notePath?.room ?? 'Note'}</span><Icon name="chevron-up" size={16} /></button>
  {/if}
  {#snippet noteCard(id: string, docked: boolean, peek: boolean)}
    <NoteCard
      {id}
      {docked}
      {peek}
      path={notePath}
      note={notes[id]}
      points={N.pointsInRoom}
      onSave={N.saveNote}
      onRename={id.startsWith('r:') ? (name) => rename(id, name) : undefined}
      onAddPoint={id.startsWith('r:') ? () => N.pickNotePoint() : undefined}
      onMove={id.startsWith('m:') ? () => N.pickNotePoint(id) : undefined}
      onDelete={id.startsWith('m:') ? () => (N.saveNote(id, null, 'delete_note'), N.closeNote()) : undefined}
      onOpen={N.openNote}
      onGo={() => void N.goNote(id)}
      onClose={N.closeNote}
    />
  {/snippet}
  {#if selection && !shell.phone}
    <!-- (Short landscape screens fold the card down while a panel is open; Play folds it until Details.) -->
    {@render placeCard(selection, false, (shell.short && !!shell.section) || (shell.section === 'play' && !cardOpen))}
  {/if}
  {#if shell.phone && selection && shell.section && !shell.card}
    <button class="chip" data-chip onclick={() => ((shell.card = true), (shell.snap = 'half'))}><Icon name="pin" size={16} /><span>{here?.name ?? 'Selected place'}</span><Icon name="chevron-up" size={16} /></button>
  {/if}

  {#snippet placeCard(sel: Selection, docked: boolean, peek: boolean)}
    <InfoPanel
      {docked}
      {peek}
      back={docked && shell.section ? { label: SECTIONS.find((s) => s.key === shell.section)?.label ?? 'panel', go: () => (shell.card = false) } : undefined}
      play={shell.section === 'play' || (playOn && shell.section !== 'edit')}
      onMore={shell.section === 'play' && !(shell.short && !!shell.section) ? () => (docked ? (shell.snap = 'half') : (cardOpen = true)) : undefined}
      selection={sel}
      {renames}
      notes={placeNotes}
      noteKey={placeKey}
      {settlementName}
      whereOf={(li, id) => {
        // (A generated building pushed out is in its place, not its town.)
        const place = id ? pushedTo.get(id) : undefined;
        return place !== undefined ? { town: layoutRef(place), site: null } : { town: layoutRef(townOf(li)), site: li >= settlements.length ? layoutRef(li) : null };
      }}
      parent={sel.kind === 'feature' && layoutIndexOf(sel.feature.id) >= settlements.length ? layoutRef(townOf(layoutIndexOf(sel.feature.id))) : null}
      drawn={sel.kind === 'building' && !!drawnBuilding(sel.hit.id)}
      inside={sel.kind === 'building' && inside?.id === sel.hit.id}
      {placesHere}
      onList={sel.kind === 'feature' ? () => openNotebook('gazetteer', sel.feature.id, true) : undefined}
      onShow={(id) => void showPlace(id)}
      onRename={rename}
      onNote={(id, note) => N.setNote(id, note)}
      {npcsHere}
      {plotsHere}
      onOpen={openNotebook}
      onAdd={addHere}
      onDown={sel.kind === 'feature' && wildDown?.id === sel.feature.id ? () => void view.enterBuilding(wildDown!.site) : undefined}
      {...editFromSelect(sel.kind === 'feature' && sel.feature.id.startsWith('c:')
        ? P.createdActions(sel.feature.id)
        : sel.kind === 'building' && drawnBuilding(sel.hit.id)
          ? P.createdActions(sel.hit.id)
          : sel.kind === 'building' && B.generatedBuilding(sel.hit.id)
            ? B.generatedActions(sel.hit)
            : sel.kind === 'feature' && SETTLEMENT_KINDS.includes(sel.feature.kind)
              ? { hidden: placeHidden.includes(sel.feature.id), onHide: (hide: boolean) => N.setHidden(sel.feature.id, hide) }
              : {})}
      onUnsettle={sel.kind === 'feature' ? P.unsettleAction(sel.feature.id) : undefined}
      settle={sel.kind === 'feature' ? Q.settleCard(sel.feature) : null}
      below={P.below.belowCard(sel, shell.section !== 'play')}
      tab={sel.kind === 'feature' ? T.cardTab(sel.feature.id) : undefined}
      onTab={(t) => {
        if (sel.kind === 'feature') T.setCardTab(sel.feature.id, t);
        // (Tapped on a phone's strip: the sheet comes up to show it.)
        if (docked && shell.snap === 'peek') shell.snap = 'half';
      }}
      town={sel.kind === 'feature' && T.streetsCard(sel.feature)?.ok ? townCard(sel.feature) : null}
      wantPlan={T.wantPlan}
      knownFor={sel.kind === 'feature' ? Q.knownFor(sel.feature.id) : null}
      roof={sel.kind === 'district' ? (edits.roofs?.[sel.hit.id] ?? null) : null}
      onRoof={sel.kind === 'district' ? (m) => Q.setRoofs(sel.hit.id, m) : undefined}
      streets={sel.kind === 'feature' ? T.streetsCard(sel.feature) : sel.kind === 'district' ? districtStreets(sel.hit.settlement) : undefined}
      onStreets={sel.kind === 'feature'
        ? () => T.openStreets(sel.feature)
        : sel.kind === 'district'
          ? () => openTown({ kind: 'district', id: sel.hit.id, town: layoutFeature(sel.hit.settlement)?.id ?? null, bbox: [sel.hit.x, sel.hit.y, sel.hit.x, sel.hit.y] })
          : undefined}
      onFly={() => selection && flyToSelection(selection)}
      onClose={closeCard}
      onEnter={async () => {
        if (selection?.kind !== 'building') return false;
        view.lastWay = { at: [selection.hit.x, selection.hit.y], kind: 'enter', t: performance.now() };
        return view.enterBuilding(selection.hit.id);
      }}
    />
  {/snippet}

  <MapControls
    grid={gridOn}
    canopy={canopyOn}
    onCanopy={setCanopy}
    {places}
    battlemap={battlemapTier}
    {canUndo}
    {undoLabel}
    {canRedo}
    {redoLabel}
    onRedo={redoAny}
    onGrid={setGrid}
    onPlaces={(on) => view.setPlaces(on)}
    {seaLanes}
    onSeaLanes={(on) => view.setSeaLanes(on)}
    hexes={{ on: hexesOn, grid: hexGrid(edits), set: !!edits.hexes?.[HEX_KEY] }}
    onHexes={(on) => view.setHexes(on)}
    onHexGrid={setHexGrid}
    weather={playOn ? { live: true, settings: (void playVersion, play.weatherSettings), set: (c) => play.setWeather(c) } : { live: false, settings: weatherStore.settings, set: (c) => weatherStore.set(c) }}
    onZoom={zoomStep}
    onWhole={wholeMap}
    onUndo={undoAny}
    floors={inside ? floorPicker : undefined}
    north={inside && !inside.id.startsWith('w:') ? { on: northUp, set: setNorthUp, quarter, angle: turnAngle, turn: turnQuarter } : undefined}
    roomNotes={inside ? { on: roomNotesOn, set: setRoomNotes } : undefined}
  />
  <!-- (A phone's sheet all the way up reaches the banner's place: the sheet's foot says it then.) -->
  {#if P.placeArmed && !(shell.phone && shell.snap === 'full' && shell.sheetTop < Infinity)}
    <div class="banner" role="status">
      <Icon name="pin" size={16} />
      <!-- (What the pointer is on takes the instruction's place: two lines at most.) -->
      <span class="say">
        {#if P.placeNote}{P.placeNote}
        {:else}{tapped('Click')} the map {P.placeMove ? `where ${P.placeLabel} goes` : `to place the ${P.placeLabel}${P.placeBelow ? ', or a building to put it beneath' : ''}`}{/if}
      </span>
      <button class="ws-btn" onclick={P.disarmPlace}>Cancel</button>
    </div>
  {/if}
  {#if (scatterOn || groundOn || P.placeArmed) && S.ring}<div class="ring" style="left: {S.ring.x - S.ring.r}px; top: {S.ring.y - S.ring.r}px; width: {S.ring.r * 2}px; height: {S.ring.r * 2}px" class:erase={scatterOn && S.scatter.mode === 'erase'}></div>{/if}
  {#if (scatterOn || groundOn || D.designer) && S.chip}<div class="hand-chip" style="left: {S.chip.x}px; top: {S.chip.y}px">{S.chip.text}</div>{/if}
  {#if S.placeBar && S.placeBarAt}
    {@const p = S.placer()}
    {#if p}
      <PlaceBar
        at={S.placeBarAt}
        holding={S.placeBar.holding}
        turns={S.placeBar.turns}
        quarter={p === D.designer}
        onTurn={(d) => p.turn(d, false)}
        onAuto={() => p.turnReset()}
        onPut={() => p.confirm()}
        onCancel={() => p.escape()}
        onRemove={() => p.remove()}
      />
    {/if}
  {/if}
  {#if hud}
    <Readout {hud} inside={!!inside} play={shell.section === 'play'} />
    {#if shell.stats}<DevStats {hud} {bench} {benchRunning} onBench={startBench} onClose={() => shell.setStats(false)} />{/if}
  {/if}
  <Toasts {toasts} onDismiss={dismiss} />
  {#if shell.help}<ShortcutsHelp list={keymap} onClose={() => (shell.help = false)} />{/if}
  {#if shell.account}<AccountDialog onLeave={() => play.leaveRoom()} onClose={() => (shell.account = false)} />{/if}
  <AppAsks {versionAsk} {openAsk} {restoreAsk} {featureById} {genSeconds} {P} {T} {B} />
  {#if PINNED && !pinnedClosed}
    <div class="pinned ws-panel" role="status">
      <span>Worldspring as it was at generator version {versionLabel(GEN_VERSION)}, kept for the worlds made with it.</span>
      <button class="ws-btn primary" onclick={() => void upgradeToNewest()}>Open in the newest</button>
      <button class="ws-icon-btn" onclick={() => (pinnedClosed = true)} aria-label="Hide" title="Hide"><Icon name="x" size={16} /></button>
    </div>
  {/if}
  {#if moves && inside}
    <MovesMenu
      moves={moves.list}
      x={moves.x}
      y={moves.y}
      onMove={(m) => {
        if (m.kind === 'room') N.openNote(m.id);
        else if (m.kind === 'note') N.putNote(m.site, m.level, m.grid, undefined, view.interiorAt(m.at[0], m.at[1])?.roomNameAt(m.at[0], m.at[1]));
        else void view.move(m);
        moves = null;
      }}
      onClose={() => (moves = null)}
    />
  {/if}
  {#if tokenMenu && playOn}
    <TokenMenu {play} version={playVersion} ids={tokenMenu.ids} box={tokenMenu.box} onPicture={(ids) => openPicker(ids)} onClose={closeTokenMenu} />
  {/if}
  {#if tokenAnchor && playOn && !tokenMenu}
    {@const label = selCount > 1 ? `Menu for ${selCount} tokens` : 'Token menu'}
    <button
      class="ws-icon-btn token-more"
      style:left="clamp(4px, {tokenAnchor[2] + 4}px, calc(100vw - max(var(--tap), 32px) - 4px))"
      style:top="clamp(4px, {tokenAnchor[1] - 8}px, calc(100dvh - max(var(--tap), 32px) - 4px))"
      aria-label={label}
      title={label}
      onpointerdown={(e) => e.stopPropagation()}
      onclick={() => play.openTokenMenu()}><Icon name="more" size={20} /></button>
  {/if}
  {#if picker}
    <PicturePicker items={picker.items} current={picker.current} onPick={(key) => void pickPicture({ key })} onFile={(file) => void pickPicture({ file })} onNone={() => void pickPicture(null)} onClose={() => (picker = null)} />
  {/if}
{/if}

<style>
  .token-more {
    position: fixed;
    z-index: var(--z-card);
    /* (A comfortable target: never under 32px, the phone's 44px there.) */
    width: max(var(--tap), 32px);
    height: max(var(--tap), 32px);
    border-radius: 50%;
    border: 1px solid var(--line);
    background: var(--paper-solid);
    box-shadow: var(--shadow);
  }
  .token-more:hover {
    background: var(--btn-hover);
  }
  .ring {
    position: fixed;
    z-index: var(--z-ring);
    pointer-events: none;
    border: 2px solid rgba(58, 50, 42, 0.85);
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgba(245, 236, 214, 0.7);
  }
  .hand-chip {
    position: fixed;
    z-index: var(--z-ring);
    pointer-events: none;
    padding: 1px 6px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    font: 11px/1.4 var(--font);
    white-space: nowrap;
    box-shadow: var(--shadow);
  }
  .ring.erase {
    border-color: rgba(163, 58, 42, 0.9);
    border-style: dashed;
  }
  .map {
    position: fixed;
    inset: 0;
  }
  .progress {
    position: fixed;
    z-index: var(--z-progress);
    top: 0;
    left: 0;
    height: 3px;
    background: var(--gold);
    transition: width 0.2s;
    pointer-events: none;
  }
  .banner {
    position: fixed;
    z-index: var(--z-chip);
    top: calc(12px + var(--top-h, 44px) + 8px);
    /* (In the middle of the map left of the Edit panel: --dock-w, 0 without one and on phones.) */
    left: calc((100vw - var(--dock-w, 0px)) / 2);
    transform: translateX(-50%);
    box-sizing: border-box;
    width: max-content;
    max-width: calc(100vw - var(--dock-w, 0px) - 16px);
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 4px 4px 12px;
    font: 13px/1.35 var(--font);
    color: var(--accent-ink);
    background: var(--accent);
    border-radius: 18px;
    box-shadow: var(--shadow-lg);
  }
  .banner :global(svg),
  .banner button {
    flex: none;
  }
  .banner .say {
    min-width: 0;
    text-wrap: balance;
  }
  .chip {
    position: fixed;
    z-index: var(--z-chip);
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(var(--tabbar-h, 0px) + var(--sheet-h, 0px) + 8px);
    max-width: calc(100vw - 120px);
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 12px;
    font: bold 13px var(--font);
    color: var(--ink);
    background: var(--paper-solid);
    border: 1px solid var(--line);
    border-radius: 999px;
    box-shadow: var(--shadow-lg);
    cursor: pointer;
  }
  .chip span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pinned {
    position: fixed;
    /* (Over Play's tool bar while it shows: --tools-h, plus a 6px gap.) */
    bottom: calc(12px + env(safe-area-inset-bottom) + var(--tools-h, 0px) + min(var(--tools-h, 0px), 6px));
    left: 50%;
    transform: translateX(-50%);
    z-index: var(--z-chip);
    display: flex;
    align-items: center;
    gap: 8px;
    width: max-content;
    max-width: calc(100vw - 32px);
    padding: 6px 6px 6px 12px;
    font-size: 13px;
  }
  .waitbar {
    position: fixed;
    top: calc(12px + var(--bar-h, 44px) + 8px);
    left: 50%;
    transform: translateX(-50%);
    z-index: var(--z-menu);
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 6px 6px 12px;
    max-width: calc(100vw - 24px);
    box-sizing: border-box;
    font-size: 12px;
  }
  .asking {
    position: fixed;
    top: calc(12px + var(--bar-h, 44px) + 8px);
    right: 12px;
    z-index: var(--z-menu);
    width: min(340px, calc(100vw - 24px));
  }
  /* Select in Edit's header, lit while it is the tool. */
  .select {
    gap: 4px;
  }
  .select.on {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .select .ws-kbd {
    margin-left: 2px;
  }
  .empty {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    color: var(--ink-2);
  }
  .empty p {
    margin: 0;
  }
</style>
