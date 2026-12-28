<script lang="ts">
  import { kbd } from './shell/layout.svelte';
  // Info panel for the selected feature or building; the name renames in place. Notes are
  // edited here; the NPCs and plot points at the place open in the notebook.
  import { ROOF_MATERIALS, ROOF_MATERIAL_RGB, type Npc, type Plot, type RoofMaterial } from '../gen/protocol';
  import { hitName, kindIcon, kindLabel, type Selection } from './gazetteer';
  import Icon from './Icon.svelte';
  import BelowCard from './BelowCard.svelte';
  import SettlementEdit from './SettlementEdit.svelte';
  import NoteEditor from './NoteEditor.svelte';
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
    /** A settlement: its Settlement block (culture; tier, living, name and move for one added by
     * hand). */
    settle?: ComponentProps<typeof SettlementEdit> | null;
    /** A building: the sites underground beneath it, and adding one. */
    below?: ComponentProps<typeof BelowCard> | null;
    /** What a town or city is known for ("Canal city"). */
    knownFor?: string | null;
    /** In a phone's sheet (which has its own frame and close). */
    docked?: boolean;
    /** Only the name, what it is and the actions (the sheet is down to its strip). */
    peek?: boolean;
    /** Playing: the facts, notes and Enter / Go to only (no world-building controls). */
    play?: boolean;
    /** Folded down (`peek`): a Details button that opens it up (Play folds the card so the table shows). */
    onMore?: () => void;
  }
  let { below = null, roof = null, onRoof, knownFor = null, selection, renames, notes, noteKey = (id: string) => id, settlementName, whereOf, parent = null, drawn = false, placesHere = [], onList, onShow, onRename, streets: streetsIn = null, onStreets: onStreetsIn, onFly, onClose, onEnter, onNote, npcsHere, plotsHere, onOpen, onAdd, hidden, onHide, onDelete, onDown, onGoIn, onEdit: onEditIn, onRemove, onRestore, onUnsettle: onUnsettleIn, settle: settleIn = null, docked = false, peek = false, play = false, onMore }: Props = $props();
  // (Playing shows the place, not its making: no Streets, Edit or Settlement block.)
  const streets = $derived(play ? null : streetsIn);
  const onStreets = $derived(play ? undefined : onStreetsIn);
  const onEdit = $derived(play ? undefined : onEditIn);
  const onUnsettle = $derived(play ? undefined : onUnsettleIn);
  const settle = $derived(play ? null : settleIn);
  let cannot = $state(false);
  let confirmDelete = $state(false);
  /** The ⋯ menu (hide, delete). */
  let more = $state(false);
  /** Places here: the first few, unless all were asked for. */
  const FEW = 8;
  let allPlaces = $state(false);
  $effect(() => {
    void id;
    allPlaces = false;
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

  function saveNote(text: string, tags: string[]) {
    if (!text.trim() && !tags.length) {
      if (note) onNote(id, null);
    } else if (text !== (note?.text ?? '') || JSON.stringify(tags) !== JSON.stringify(note?.tags ?? [])) {
      onNote(id, { text, ...(tags.length ? { tags } : {}), ...(note?.at ? { at: note.at } : {}) });
    }
  }


  function key(e: KeyboardEvent) {
    if (e.key === 'Enter') commit();
    else if (e.key === 'Escape') editing = false;
  }
</script>

{#snippet link(r: Ref)}<button class="link" onclick={() => onShow(r.id)} title="Show it on the map">{r.name}</button>{/snippet}

<aside class="info" class:docked aria-label="Selected place">
  <div class="head">
    {#if editing}
      <!-- svelte-ignore a11y_autofocus -->
      <input class="ws-input rename" bind:value={draft} onkeydown={key} onblur={commit} autofocus aria-label="New name" />
    {:else}
      <button class="name" title="Rename" onclick={startEdit}>{name}<span class="pen"><Icon name="pencil" size={13} /><span class="word">Rename</span></span></button>
    {/if}
    {#if !docked}<button class="ws-icon-btn" onclick={onClose} aria-label="Close" title={`Close${kbd(' (Esc)')}`}><Icon name="x" /></button>{/if}
  </div>
  <div class="kind">{kind}</div>

  <div class="actions">
    <button class="ws-btn" onclick={onFly}><Icon name="target" size={16} /> Go to</button>
    {#if selection.kind === 'building'}<button class="ws-btn" onclick={enter}><Icon name="enter" size={16} /> Enter</button>{/if}
    {#if onGoIn && selection.kind === 'feature'}<button class="ws-btn" onclick={onGoIn}><Icon name="enter" size={16} /> Enter</button>{/if}
    {#if peek && onMore}<button class="ws-btn" onclick={onMore} title="What it is, who is here and your notes"><Icon name="chevron-down" size={16} /> Details</button>{/if}
    {#if streets && onStreets}<button class="ws-btn" onclick={onStreets} disabled={!streets.ok} title={streets.why}><Icon name="wards" size={16} /> Streets</button>{#if !streets.ok}<span class="muted why">{streets.why}</span>{/if}{/if}
    {#if onDown}<button class="ws-btn" onclick={onDown} title="Into the site underground"><Icon name="stairs" size={16} /> Go down</button>{/if}
    {#if onEdit}<button class="ws-btn" onclick={onEdit} title="Change what it is, its storeys and roof, or draw it again"><Icon name="pencil" size={16} /> Edit</button>{/if}
    {#if settle}
      <button class="ws-btn" onclick={startEdit} title="Change its name"><Icon name="pencil" size={16} /> Rename</button>
      {#if onHide}<button class="ws-btn" onclick={() => onHide(!hidden)} title={hidden ? 'Show its label and list it in search again' : 'Hide its label and leave it out of search'}><Icon name={hidden ? 'eye' : 'eye-off'} size={16} /> {hidden ? 'Show' : 'Hide'}</button>{/if}
      {#if onDelete}<button class="ws-btn" class:danger={confirmDelete} onclick={() => (confirmDelete ? onDelete() : (confirmDelete = true))} onblur={() => (confirmDelete = false)} title="Take it off the map (Notes › Gazetteer › Deleted & set aside restores it)"><Icon name="trash" size={16} /> {confirmDelete ? 'Delete it?' : 'Delete'}</button>{/if}
      {#if onUnsettle}<button class="ws-btn" onclick={onUnsettle} title="Make the world again without it (a remake). What was made on it is set aside in Notes"><Icon name="trash" size={16} /> Delete</button>{/if}
    {:else}
      <div class="more-wrap">
        <button class="ws-icon-btn" onclick={() => ((more = !more), (confirmDelete = false))} aria-label="More" aria-expanded={more}><Icon name="more" /></button>
        {#if more}
          <div class="menu ws-panel" role="menu">
            <button class="ws-btn quiet" role="menuitem" onclick={() => ((more = false), startEdit())} title="Change its name"><Icon name="pencil" size={16} /> Rename</button>
            {#if onHide}<button class="ws-btn quiet" role="menuitem" onclick={() => ((more = false), onHide(!hidden))} title={hidden ? 'Show its label and list it in search again' : 'Hide its label and leave it out of search'}><Icon name={hidden ? 'eye' : 'eye-off'} size={16} /> {hidden ? 'Show on the map' : 'Hide from the map'}</button>{/if}
            {#if onDelete}<button class="ws-btn" class:quiet={!confirmDelete} class:danger={confirmDelete} role="menuitem" onclick={() => (confirmDelete ? onDelete() : (confirmDelete = true))} title={settle ? 'Take it off the map (Notes › Gazetteer › Set aside restores it)' : 'Remove this site from the world'}><Icon name="trash" size={16} /> {confirmDelete ? (settle ? 'Delete it?' : 'Delete for good?') : 'Delete'}</button>{/if}
            {#if onRestore}<button class="ws-btn quiet" role="menuitem" onclick={() => ((more = false), onRestore())} title="Undo every change made to it: what it is, storeys, roof, footprint"><Icon name="reset" size={16} /> As generated</button>{/if}
            {#if onRemove}<button class="ws-btn quiet" role="menuitem" onclick={() => ((more = false), onRemove())} title="Take it away, leaving open ground to build on (Undo brings it back)"><Icon name="trash" size={16} /> Remove</button>{/if}
            {#if onUnsettle}<button class="ws-btn quiet" role="menuitem" onclick={() => ((more = false), onUnsettle())} title="Make the world again without it (a remake). What was made on it is set aside in Notes"><Icon name="trash" size={16} /> Delete</button>{/if}
          </div>
        {/if}
      </div>
    {/if}
  </div>
  {#if cannot && selection.kind === 'building'}<div class="muted">There is no way in (open ground or ruins).</div>{/if}

  {#if !peek}
    <div class="facts">
      {#if selection.kind === 'feature'}
        {@const f = selection.feature}
        {#if parent}<div>in {@render link(parent)}</div>{/if}
        {#if knownFor}<div>{knownFor}</div>{/if}
        {#if f.detail}<div>{f.detail}</div>{/if}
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
        <div>{b.floors} {b.floors === 1 ? 'storey' : 'storeys'}{drawn ? '' : b.id.startsWith('fb:') ? ' and a hayloft' : ` · ${b.ward} ward`}</div>
        <div>{b.id.startsWith('fb:') ? 'in the fields near' : 'in'} {w.within}{#if w.town}{w.within ? ', ' : ''}{@render link(w.town)}{/if}</div>
        <div class="muted">{mi(b.x)} mi E, {mi(b.y)} mi S</div>
      {/if}
    </div>
    {#if settle}<SettlementEdit {...settle} />{/if}
    {#if selection.kind === 'district' && onRoof}
      <div class="ws-field">
        Most roofs
        <div class="roofs" role="radiogroup" aria-label="Most roofs">
          <button class="ws-chip" class:on={!roof} role="radio" aria-checked={!roof} onclick={() => onRoof(null)} title="As its people and wealth have it">Auto</button>
          {#each ROOF_MATERIALS as m, i (m)}
            {@const name = m.replace(/_/g, ' ')}
            <button class="swatch" class:on={roof === m} role="radio" aria-checked={roof === m} style:background={`#${ROOF_MATERIAL_RGB[i].toString(16).padStart(6, '0')}`} onclick={() => onRoof(m)} title={name} aria-label={name}></button>
          {/each}
        </div>
      </div>
    {/if}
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
    {#if below}<BelowCard {...below} {play} />{/if}
    <div class="note">
      <NoteEditor {note} onSave={saveNote} />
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
  {/if}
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
    overflow-y: auto;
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
  .info.docked {
    position: static;
    width: auto;
    max-height: none;
    overflow: visible;
    padding: 0;
    background: none;
    border: none;
    box-shadow: none;
  }
  .head {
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
    align-items: center;
    gap: 4px;
    font-size: 12px;
    font-weight: normal;
    margin-left: 6px;
    color: var(--ink-3);
    opacity: 0;
    vertical-align: 1px;
  }
  .name:hover .pen,
  .name:focus-visible .pen {
    opacity: 1;
  }
  @media (hover: none) {
    .pen {
      opacity: 0.7;
    }
  }
  .rename {
    flex: 1;
    font-weight: bold;
    font-size: 15px;
  }
  .kind {
    margin-top: -4px;
    font-style: italic;
    color: var(--ink-2);
    text-transform: capitalize;
  }
  /* (The menu hangs from the row's right edge, inside the card, however many buttons come first.) */
  .actions {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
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
