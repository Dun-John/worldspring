<script lang="ts">
  // Info panel for the selected feature or building; the name renames in place. Notes are
  // edited here; the NPCs and plot points at the place open in the notebook. A settlement's card
  // holds all its settings, on tabs: Overview, Layout and Districts (a town with streets; its plan
  // is read while one of these shows) and Notes. What is drawn on the map is Edit's. Its head and
  // tabs stay put; what is under them scrolls. Playing, the facts and notes show, and all that
  // changes the place is folded under Settings.
  import { kbd, shell } from './shell/layout.svelte';
  import { ROOF_MATERIALS, ROOF_MATERIAL_RGB, type Npc, type Plot, type RoofMaterial } from '../gen/protocol';
  import { SETTLEMENT_KINDS, hitName, kindIcon, kindLabel, type Selection } from './gazetteer';
  import Icon from './Icon.svelte';
  import SettlementEdit from './SettlementEdit.svelte';
  import TownLayout from './TownLayout.svelte';
  import TownDistricts from './TownDistricts.svelte';
  import NoteEditor from './NoteEditor.svelte';
  import type { CardTab } from '../editor/tools/streets.svelte';
  import type { ComponentProps } from 'svelte';

  type Note = { text: string; tags?: string[]; at?: [number, number] };
  type Ref = { id: string; name: string };

  interface Props {
    selection: Selection;
    renames: Record<string, string>;
    /** The world's notes (lore, written by the user or agents), by id. */
    notes: Record<string, Note>;
    /** The id a place's note is kept under (a building drawn by hand: its created id). */
    noteKey?: (id: string) => string;
    /** A settlement's or site's name, by layout index. */
    settlementName: (index: number) => string;
    /** Where a layout is: the settlement it is or its site stands in, and its site (a site's
     * layout); null where there is none. */
    whereOf: (index: number, id?: string) => { town: Ref | null; site: Ref | null };
    /** A site's settlement (for a selected map feature; null: none). */
    parent?: Ref | null;
    /** The selected building was drawn by hand. */
    drawn?: boolean;
    /** The sites standing in the selected settlement. */
    placesHere?: { id: string; name: string; kind: string; what: string }[];
    /** Open the selected settlement in the Gazetteer, its places shown. */
    onList?: () => void;
    /** Select a place (and frame it). */
    onShow: (id: string) => void;
    onRename: (id: string, name: string) => void;
    /** A settlement: whether its Streets can be opened, and why not or what for. */
    streets?: { ok: boolean; why: string } | null;
    onStreets?: () => void;
    onFly: () => void;
    onClose: () => void;
    /** Go inside the selected building (resolves false if it can't be entered). */
    onEnter: () => Promise<boolean>;
    /** Set (or with null, clear) the place's notes. */
    onNote: (id: string, note: Note | null) => void;
    /** The NPCs and plot points here (in a settlement: also in its buildings and districts). */
    npcsHere: [string, Npc][];
    plotsHere: [string, Plot][];
    onOpen: (tab: 'npcs' | 'plots', id: string) => void;
    onAdd: (tab: 'npcs' | 'plots') => void;
    /** A created site: hide it from labels and search (or show it again), delete it, go down
     * into its site underground (if it has one). */
    hidden?: boolean;
    onHide?: (hide: boolean) => void;
    onDelete?: () => void;
    onDown?: () => void;
    /** A district: the roof chosen for most of its houses (null: as its culture and wealth pick), and to choose one. */
    roof?: RoofMaterial | null;
    onRoof?: (m: RoofMaterial | null) => void;
    /** A building drawn by hand: go inside it, change it in the build menu. */
    onGoIn?: () => void;
    onEdit?: () => void;
    /** One of the world's own buildings: take it away; put it back as generated (if changed). */
    onRemove?: () => void;
    onRestore?: () => void;
    /** A settlement added from Edit › Places: take it away again (the world is remade without it). */
    onUnsettle?: () => void;
    /** A settlement: its settings (culture, size, economy…), and what the card's menu does with it
     * (move it, show its pin in the sketch). */
    settle?: (Omit<ComponentProps<typeof SettlementEdit>, 'part'> & { onMove?: () => void; onSketch?: () => void }) | null;
    /** The tab a settlement's card is on. */
    tab?: CardTab;
    onTab?: (tab: CardTab) => void;
    /** A town with streets: its plan and what Layout and Districts do with it. */
    town?: { layout: ComponentProps<typeof TownLayout>; districts: ComponentProps<typeof TownDistricts> } | null;
    /** Read the town's plan while it is shown; returns what stops it. */
    wantPlan?: () => () => void;
    /** What a town or city is known for ("Canal city"). */
    knownFor?: string | null;
    /** In a phone's sheet (which has its own frame and close). */
    docked?: boolean;
    /** Only the name, what it is and the actions (the sheet is down to its strip). */
    peek?: boolean;
    /** Playing: the facts, notes and Enter / Go to, the rest folded under Settings. */
    play?: boolean;
    /** Folded down (`peek`): a Details button that opens it up (Play folds the card so the table shows). */
    onMore?: () => void;
    /** In a phone's sheet over an open panel: back to it. */
    back?: { label: string; go: () => void };
  }
  let { roof = null, onRoof, knownFor = null, selection, renames, notes, noteKey = (id: string) => id, settlementName, whereOf, parent = null, drawn = false, placesHere = [], onList, onShow, onRename, streets: streetsIn = null, onStreets: onStreetsIn, onFly, onClose, onEnter, onNote, npcsHere, plotsHere, onOpen, onAdd, hidden, onHide, onDelete, onDown, onGoIn, onEdit: onEditIn, onRemove, onRestore, onUnsettle, settle = null, tab = 'overview', onTab, town = null, wantPlan, docked = false, peek = false, play = false, onMore, back }: Props = $props();
  // (Playing shows the place, not its making: no Streets or Edit button.)
  const streets = $derived(play ? null : streetsIn);
  const onStreets = $derived(play ? undefined : onStreetsIn);
  const onEdit = $derived(play ? undefined : onEditIn);
  /** Playing: Settings unfolded. */
  let settingsOpen = $state(false);
  /** The tab a change waits for Apply on. */
  let waitingOn = $state<'overview' | 'layout' | null>(null);
  let cannot = $state(false);
  let confirmDelete = $state(false);
  /** The ⋯ menu (move, hide, delete…). */
  let more = $state(false);
  /** Places here: the first few, unless all were asked for. */
  const FEW = 8;
  let allPlaces = $state(false);
  $effect(() => {
    void id;
    allPlaces = more = confirmDelete = editing = settingsOpen = false;
  });

  async function enter() {
    cannot = !(await onEnter());
  }

  let editing = $state(false);
  let draft = $state('');

  const id = $derived(selection.kind === 'feature' ? selection.feature.id : selection.hit.id);
  const name = $derived(selection.kind === 'feature' ? (renames[selection.feature.id] ?? selection.feature.name) : hitName(selection.hit, renames));
  const note = $derived(notes[noteKey(id)]);
  /** What it is, on one line. */
  const kind = $derived(
    selection.kind === 'feature'
      ? kindLabel(selection.feature.kind)
      : selection.kind === 'district'
        ? `district${selection.hit.district_kind === 'residential' ? '' : ` · ${selection.hit.district_kind}`}`
        : `${selection.hit.function.toLowerCase()}${selection.hit.category ? ` · ${selection.hit.category}` : ''}`,
  );
  /** A settlement's size and people, from its description ("river town city, pop. 9,310, capital"). */
  const settlement = $derived.by(() => {
    if (selection.kind !== 'feature' || !SETTLEMENT_KINDS.includes(selection.feature.kind)) return null;
    const f = selection.feature;
    const lives = (f.detail ?? '').split(', pop.')[0].replace(/\s*\b(village|town|city|metropolis)( \(.*\))?$/, '').trim();
    return { size: `${f.detail?.endsWith(', capital') ? 'Capital · ' : ''}${f.kind}`, people: /pop\. ([\d,]+)/.exec(f.detail ?? '')?.[1] ?? null, lives };
  });

  // A settlement's tabs: those it has something on.
  const tabs = $derived<{ key: CardTab; label: string }[]>(
    settle
      ? [
          { key: 'overview' as const, label: 'Overview' },
          ...(streetsIn?.ok || settle.planning ? [{ key: 'layout' as const, label: 'Layout' }] : []),
          ...(streetsIn?.ok ? [{ key: 'districts' as const, label: 'Districts' }] : []),
          ...(play ? [] : [{ key: 'notes' as const, label: 'Notes' }]),
        ]
      : [],
  );
  const shown = $derived<CardTab>(tabs.some((t) => t.key === tab) ? tab : 'overview');
  const noted = $derived((note?.text ? 1 : 0) + npcsHere.length + plotsHere.length);
  // (The town's plan is read only while a tab that needs it shows.)
  const planShown = $derived(!!settle && !!streetsIn?.ok && !peek && (!play || settingsOpen) && (shown === 'layout' || shown === 'districts'));
  $effect(() => {
    if (planShown) return wantPlan?.();
  });
  /** What waits on a tab, for its dot. */
  const waits = (t: CardTab) => (waitingOn === t ? 'a change waits for Apply' : t === 'overview' && settle?.own?.waiting ? 'a change waits for a remake' : null);
  // (A phone's strip keeps the tabs in sight where it has room for them.)
  let winH = $state(0);
  const tabsShown = $derived(!!settle && !play && (!peek || (docked && winH >= 600)));
  let body = $state<HTMLElement>();
  $effect(() => {
    void [id, shown];
    body?.scrollTo(0, 0);
  });
  let strip = $state<HTMLElement>();
  function tabKey(e: KeyboardEvent) {
    const i = tabs.findIndex((t) => t.key === shown);
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const k = (to + tabs.length) % tabs.length;
    onTab?.(tabs[k].key);
    strip?.querySelectorAll<HTMLElement>('[role=tab]')[k]?.focus();
  }

  const hasMenu = $derived(!!(settle?.onMove || settle?.onSketch || onHide || onDelete || onRestore || onRemove || onUnsettle));
  let menuButton = $state<HTMLButtonElement>();
  function openMenu() {
    more = !more;
    confirmDelete = false;
    // (It hangs below the head: a phone's strip has no room for it.)
    if (more && docked && shell.snap === 'peek') shell.snap = 'half';
  }
  /** The menu opened: its first row takes the focus. */
  const focusFirst = (el: HTMLElement) => el.querySelector<HTMLElement>('[role=menuitem]')?.focus();
  function menuKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      more = false;
      menuButton?.focus();
      return;
    }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const rows = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=menuitem]')];
    rows[(rows.indexOf(document.activeElement as HTMLElement) + step + rows.length) % rows.length]?.focus();
  }
  /** Focus gone elsewhere (or a click outside): the menu shuts. */
  function menuOut(e: FocusEvent) {
    if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) more = confirmDelete = false;
  }

  const mi = (ft: number) => (ft / 5280).toFixed(1);

  /** Where a building is: its site (unless it is the building, drawn by hand), its district,
   * and its settlement (a link); else (a building drawn out of town) its own name. */
  function buildingWhere(li: number, district: string | null, districtId: string | null, id?: string) {
    const { town, site } = whereOf(li, id);
    const within = [drawn ? null : site?.name, district ? ((districtId && renames[districtId]) || district) : null].filter(Boolean).join(', ');
    return { town, within: within || (town ? '' : settlementName(li)) };
  }

  function startEdit() {
    draft = name;
    editing = true;
  }

  function commit() {
    const n = draft.trim();
    if (n && n !== name) onRename(id, n);
    editing = false;
  }

  // (By id, not the place selected: what was typed can be saved once another one is.)
  const saveNote = (to: string) => (text: string, tags: string[]) => {
    const was = notes[noteKey(to)];
    if (!text.trim() && !tags.length) {
      if (was) onNote(to, null);
    } else if (text !== (was?.text ?? '') || JSON.stringify(tags) !== JSON.stringify(was?.tags ?? [])) {
      onNote(to, { text, ...(tags.length ? { tags } : {}), ...(was?.at ? { at: was.at } : {}) });
    }
  };


  function key(e: KeyboardEvent) {
    if (e.key === 'Enter') commit();
    else if (e.key === 'Escape') editing = false;
  }
</script>

{#snippet link(r: Ref)}<button class="link" onclick={() => onShow(r.id)} title="Show it on the map">{r.name}</button>{/snippet}

<!-- Move, hide, delete…: in the ⋯ menu, or (playing) under Settings. -->
{#snippet menuRows(role?: 'menuitem')}
  {#if settle?.onMove}<button class="ws-btn quiet" {role} onclick={() => ((more = false), settle.onMove?.())} title={settle.made ? 'Click the map where it goes: it keeps its name, notes, NPCs and plots; the changes made inside it are set aside' : 'Click the map where its pin goes: it waits for a remake'}><Icon name="move" size={16} /> Move</button>{/if}
  {#if settle?.onSketch}<button class="ws-btn quiet" {role} onclick={() => ((more = false), settle.onSketch?.())} title="Open World › Sketch at its pin"><Icon name="sketch" size={16} /> Show in Sketch</button>{/if}
  {#if onHide}<button class="ws-btn quiet" {role} onclick={() => ((more = false), onHide(!hidden))} title={hidden ? 'Show its label and list it in search again' : 'Hide its label and leave it out of search'}><Icon name={hidden ? 'eye' : 'eye-off'} size={16} /> {hidden ? 'Show on the map' : 'Hide from the map'}</button>{/if}
  {#if onRestore}<button class="ws-btn quiet" {role} onclick={() => ((more = false), onRestore())} title="Puts back what the generator made: what it is, storeys, roof, footprint"><Icon name="reset" size={16} /> As generated</button>{/if}
  {#if onRemove}<button class="ws-btn quiet" {role} onclick={() => ((more = false), onRemove())} title="Delete it, leaving open ground to build on (Undo brings it back)"><Icon name="trash" size={16} /> Delete</button>{/if}
  {#if onDelete}<button class="ws-btn" class:quiet={!confirmDelete} class:danger={confirmDelete} {role} onclick={() => (confirmDelete ? ((more = confirmDelete = false), onDelete()) : (confirmDelete = true))} title={settle ? 'Take it off the map (Restore it in Notes › Gazetteer › Deleted & set aside)' : 'Delete this site from the world'}><Icon name="trash" size={16} /> {confirmDelete ? (settle ? 'Delete it?' : 'Delete for good?') : 'Delete'}</button>{/if}
  {#if onUnsettle}<button class="ws-btn quiet" {role} onclick={() => ((more = false), onUnsettle())} title="Make the world again without it (a remake). What was made on it is set aside in Notes"><Icon name="trash" size={16} /> Delete</button>{/if}
{/snippet}
{#snippet tabStrip()}
  <div class="ws-strip" role="tablist" aria-label="About {name}" tabindex="-1" bind:this={strip} onkeydown={tabKey}>
    {#each tabs as t (t.key)}
      {@const waiting = waits(t.key)}
      <button role="tab" id="place-tab-{t.key}" aria-selected={shown === t.key} aria-controls="place-tabpanel" tabindex={shown === t.key ? 0 : -1} onclick={() => onTab?.(t.key)}>
        <span>{t.label}{#if t.key === 'notes' && noted}<span class="badge" title="Notes, people and plots here"> {noted}</span>{/if}{#if waiting}<i class="dot" role="img" aria-label=", {waiting}" title={waiting}></i>{/if}</span>
      </button>
    {/each}
  </div>
{/snippet}

<svelte:window bind:innerHeight={winH} />
<aside class="info" class:docked class:peek aria-label="Selected place">
  <div class="top" data-sheet-drag>
    <div class="head">
      {#if back}<button class="ws-icon-btn" onclick={back.go} aria-label="Back to {back.label}" title="Back to {back.label}"><Icon name="chevron-left" /></button>{/if}
      {#if editing}
        <!-- svelte-ignore a11y_autofocus -->
        <input class="ws-input rename" bind:value={draft} onkeydown={key} onblur={commit} autofocus aria-label="New name" />
      {:else if play}
        <b class="name still">{name}</b>
      {:else}
        <button class="name" title="Rename" aria-label="{name}: rename" onclick={startEdit}>{name}<span class="pen"><Icon name="pencil" size={14} /></span></button>
      {/if}
      {#if hasMenu && !play}
        <div class="more-wrap" onfocusout={menuOut}>
          <button bind:this={menuButton} class="ws-icon-btn" onclick={openMenu} aria-label="More" title="More" aria-haspopup="menu" aria-expanded={more}><Icon name="more" /></button>
          {#if more}
            <div class="menu ws-panel" role="menu" tabindex="-1" aria-label="More for {name}" onkeydown={menuKey} use:focusFirst>
              {@render menuRows('menuitem')}
            </div>
          {/if}
        </div>
      {/if}
      <button class="ws-icon-btn" onclick={onClose} aria-label="Close" title={`Close${kbd(' (Esc)')}`}><Icon name="x" /></button>
    </div>
    {#if settlement}
      <div class="kind">{settlement.size}{#if settlement.people}<span class="people">{settlement.people} people</span>{/if}</div>
    {:else}
      <div class="kind">{kind}</div>
    {/if}

    <div class="actions">
      <button class="ws-btn" onclick={onFly}><Icon name="target" size={16} /> Go to</button>
      {#if selection.kind === 'building'}<button class="ws-btn" onclick={enter}><Icon name="enter" size={16} /> Enter</button>{/if}
      {#if onGoIn && selection.kind === 'feature'}<button class="ws-btn" onclick={onGoIn}><Icon name="enter" size={16} /> Enter</button>{/if}
      {#if peek && onMore}<button class="ws-btn" onclick={onMore} title="What it is, who is here and your notes"><Icon name="chevron-down" size={16} /> Details</button>{/if}
      {#if streets?.ok && onStreets}<button class="ws-btn" onclick={onStreets} title={streets.why}><Icon name="wards" size={16} /> Open Streets</button>{/if}
      {#if onDown}<button class="ws-btn" onclick={onDown} title="Into the site underground"><Icon name="stairs" size={16} /> Go down</button>{/if}
      {#if onEdit}<button class="ws-btn" onclick={onEdit} title="Change what it is, its storeys and roof, or draw it again"><Icon name="pencil" size={16} /> Edit</button>{/if}
    </div>
    {#if cannot && selection.kind === 'building'}<div class="muted">There is no way in (open ground or ruins).</div>{/if}
    {#if tabsShown}{@render tabStrip()}{/if}
  </div>

  {#snippet factLines()}
    <div class="facts">
      {#if selection.kind === 'feature'}
        {@const f = selection.feature}
        {#if parent}<div>in {@render link(parent)}</div>{/if}
        {#if settlement}
          <!-- (Its settings say these where they show.) -->
          {#if (play || !settle) && settlement.lives}<div class="first">{settlement.lives}</div>{/if}
          {#if (play || !settle) && knownFor}<div>{knownFor}</div>{/if}
        {:else if f.detail}<div>{f.detail}</div>{/if}
        {#if settle?.made}<div class="muted">Added by hand</div>{/if}
        {#if settle && streets && !streets.ok && !play}<div class="muted">{streets.why}</div>{/if}
        {#if f.elev_ft !== undefined}<div>Elevation {Math.round(f.elev_ft).toLocaleString()} ft</div>{/if}
        <div class="muted">{mi(f.x)} mi E, {mi(f.y)} mi S</div>
      {:else if selection.kind === 'district'}
        {@const d = selection.hit}
        {@const town = whereOf(d.settlement).town}
        <div>in {#if town}{@render link(town)}{:else}{settlementName(d.settlement)}{/if}</div>
        <div class="muted">{mi(d.x)} mi E, {mi(d.y)} mi S</div>
      {:else}
        {@const b = selection.hit}
        {@const w = buildingWhere(b.settlement, b.district, b.district_id, b.id)}
        <div>{b.floors} {b.floors === 1 ? 'storey' : 'storeys'}{drawn ? '' : b.id.startsWith('fb:') ? ' and a hayloft' : ` · ${b.ward} area`}</div>
        <div>{b.id.startsWith('fb:') ? 'in the fields near' : 'in'} {w.within}{#if w.town}{w.within ? ', ' : ''}{@render link(w.town)}{/if}</div>
        <div class="muted">{mi(b.x)} mi E, {mi(b.y)} mi S</div>
      {/if}
    </div>
  {/snippet}
  {#snippet placeList()}
    {#if placesHere.length}
      <div class="here">
        <div class="sub">
          <span class="ws-label grow">Places here ({placesHere.length})</span>
          {#if onList}<button class="ws-chip" onclick={onList} title="Them all in the Gazetteer, with what is in each"><Icon name="tag" size={12} /> Gazetteer</button>{/if}
        </div>
        {#each allPlaces ? placesHere : placesHere.slice(0, FEW) as p (p.id)}
          <button class="item" onclick={() => onShow(p.id)} title="Show it on the map"><Icon name={kindIcon(p.kind)} size={14} /><b>{p.name}</b> <span class="muted">{p.what}</span></button>
        {/each}
        {#if !allPlaces && placesHere.length > FEW}<button class="item more" onclick={() => (allPlaces = true)}>{placesHere.length - FEW} more…</button>{/if}
      </div>
    {/if}
  {/snippet}
  {#snippet noteAndPeople()}
    <div class="note">
      {#key id}
        <NoteEditor {note} onSave={saveNote(id)} />
      {/key}
    </div>
    <div class="here">
      <div class="sub">
        <span class="ws-label grow">People &amp; plots here</span>
        <button class="ws-chip" onclick={() => onAdd('npcs')} title="A new NPC, placed here"><Icon name="plus" size={12} /> NPC</button>
        <button class="ws-chip" onclick={() => onAdd('plots')} title="A new plot point tied to this place"><Icon name="plus" size={12} /> Plot</button>
      </div>
      {#each npcsHere as [k, n] (k)}
        <button class="item" onclick={() => onOpen('npcs', k)}><Icon name="user" size={14} /><b>{n.name}</b> <span class="muted">{n.attitude.stance}{n.status ? ` · ${n.status}` : ''}</span></button>
      {/each}
      {#each plotsHere as [k, p] (k)}
        <button class="item" onclick={() => onOpen('plots', k)}><Icon name="scroll" size={14} /><b>{p.title}</b> <span class="muted">{p.status}</span></button>
      {/each}
      {#if !npcsHere.length && !plotsHere.length}<div class="muted">None yet.</div>{/if}
    </div>
  {/snippet}

  {#snippet roofRow()}
    <div class="ws-field">
      Most roofs
      <div class="roofs" role="radiogroup" aria-label="Most roofs">
        <button class="ws-chip" class:on={!roof} role="radio" aria-checked={!roof} onclick={() => onRoof?.(null)} title="As its people and wealth have it">Auto</button>
        {#each ROOF_MATERIALS as m, i (m)}
          {@const name = m.replace(/_/g, ' ')}
          <button class="swatch" class:on={roof === m} role="radio" aria-checked={roof === m} style:background={`#${ROOF_MATERIAL_RGB[i].toString(16).padStart(6, '0')}`} onclick={() => onRoof?.(m)} title={name} aria-label={name}></button>
        {/each}
      </div>
    </div>
  {/snippet}
  <!-- The tab shown. (Folded down, a change waiting for Apply waits on.) -->
  {#snippet tabPanel()}
    {#if settle}
      <div class="panel" role="tabpanel" id="place-tabpanel" aria-labelledby="place-tab-{shown}">
        {#key id}<SettlementEdit {...settle} part={shown === 'overview' || shown === 'layout' ? shown : null} bind:waitingOn />{/key}
        {#if !peek}
          {#if shown === 'overview'}{#if !play}{@render factLines()}{/if}
          {:else if shown === 'layout'}{#if town}<TownLayout {...town.layout} />{/if}
          {:else if shown === 'districts'}{#if town}{#key id}<TownDistricts {...town.districts} />{/key}{/if}
          {:else}
            {@render noteAndPeople()}
            {@render placeList()}
          {/if}
        {/if}
      </div>
    {/if}
  {/snippet}

  <div class="body" hidden={peek} bind:this={body}>
    {#if settle && !play}
      {@render tabPanel()}
    {:else if !peek}
      {@render factLines()}
      {#if !play && selection.kind === 'district' && onRoof}{@render roofRow()}{/if}
      {@render placeList()}
      {@render noteAndPeople()}
      {#if play && (settle || hasMenu || (selection.kind === 'district' && onRoof))}
        <details class="ws-group" bind:open={settingsOpen}>
          <summary>Settings</summary>
          <div class="ws-group-body">
            {#if settle}
              {@render tabStrip()}
              {@render tabPanel()}
            {/if}
            {#if selection.kind === 'district' && onRoof}{@render roofRow()}{/if}
            <div class="rows">
              <button class="ws-btn quiet" onclick={startEdit}><Icon name="pencil" size={16} /> Rename</button>
              {@render menuRows()}
            </div>
          </div>
        </details>
      {/if}
    {/if}
  </div>
</aside>

<style>
  .roofs {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    align-items: center;
  }
  .roofs .swatch {
    width: 24px;
    height: 24px;
    border: 1px solid var(--line);
    border-radius: 50%;
    cursor: pointer;
    padding: 0;
  }
  .roofs .swatch.on {
    outline: 2px solid var(--ink);
    outline-offset: 2px;
  }
  .info {
    position: fixed;
    left: 12px;
    top: calc(12px + var(--top-h, 44px) + 8px);
    width: 300px;
    box-sizing: border-box;
    max-height: calc(100dvh - 12px - var(--top-h, 44px) - 8px - var(--readout-h, 40px) - 24px);
    z-index: var(--z-card);
    background: var(--panel-bg);
    border: 1px solid var(--panel-line);
    border-radius: var(--radius);
    padding: 8px 10px 10px;
    color: var(--ink);
    font: 13px/1.45 var(--font);
    box-shadow: var(--shadow);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  /* (Only this scrolls, to the card's edges; the menu hangs out of the head over it.) */
  .body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    margin: 0 -10px -10px;
    padding: 2px 10px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .body > :global(*) {
    flex: none;
  }
  .body[hidden] {
    display: none;
  }
  .top {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .info.docked {
    position: static;
    flex: 1 1 auto;
    min-height: 0;
    width: auto;
    max-height: none;
    padding: 0 10px 10px;
    background: none;
    border: none;
    box-shadow: none;
  }
  /* (The sheet is dragged by it.) */
  .docked .top {
    touch-action: none;
  }
  .docked .menu {
    max-height: calc(50dvh - 90px);
    overflow-y: auto;
  }
  .dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: 4px;
    border-radius: 50%;
    background: var(--gold);
    vertical-align: 1px;
  }
  .head {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 6px;
  }
  .name {
    all: unset;
    flex: 1;
    font-size: 17px;
    font-weight: bold;
    line-height: 1.25;
    cursor: text;
  }
  .pen {
    display: inline-flex;
    margin-left: 6px;
    color: var(--ink-3);
    vertical-align: -1px;
  }
  .name.still {
    cursor: default;
  }
  .name:hover .pen {
    color: var(--ink);
  }
  .name:focus-visible {
    outline: 2px solid var(--gold);
    outline-offset: 1px;
    border-radius: var(--radius-sm);
  }
  .rename {
    flex: 1;
    font-weight: bold;
    font-size: 15px;
  }
  .kind {
    margin-top: -4px;
    color: var(--ink-2);
  }
  .kind::first-letter,
  .first::first-letter {
    text-transform: uppercase;
  }
  .people::before {
    content: ' · ';
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .more-wrap {
    display: flex;
  }
  .panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 4px;
  }
  .panel > .note:first-child {
    padding-top: 0;
    border-top: none;
  }
  /* (The menu hangs from the head's right edge, inside the card.) */
  .menu {
    position: absolute;
    right: 0;
    top: calc(100% + 2px);
    z-index: 3;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 4px;
    min-width: 200px;
    background: var(--paper-solid);
    box-shadow: var(--shadow-lg);
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .rows .ws-btn,
  .menu .ws-btn {
    justify-content: flex-start;
  }
  .facts {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .muted {
    color: var(--ink-3);
    font-size: 12px;
  }
  .note,
  .here {
    padding-top: 6px;
    border-top: 1px solid var(--line-faint);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .sub {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .grow {
    flex: 1;
  }
  .item {
    all: unset;
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: var(--tap);
    cursor: pointer;
    padding: 0 4px;
    border-radius: var(--radius-sm);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .item:hover,
  .item:focus-visible {
    background: var(--btn-hover);
  }
  .item.more {
    color: var(--ink-2);
    font-style: italic;
  }
  .link {
    all: unset;
    cursor: pointer;
    text-decoration: underline;
    text-decoration-color: var(--line);
    text-underline-offset: 2px;
  }
  .link:hover,
  .link:focus-visible {
    text-decoration-color: currentColor;
  }
</style>
