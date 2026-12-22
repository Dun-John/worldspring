<script lang="ts">
  // Build › Castle and Wall: an outline (a rectangle or a polygon), then the side its gate is in
  // (more gates, its keep's shape and its moat while changing it); a wall, a line of corners (a
  // ring if closed), gates on the corners clicked twice.
  import type { CastleType, KeepShape, Moat } from '../../gen/protocol';
  import type { WorksSettings } from '../../editor/works';
  import Icon from '../Icon.svelte';
  import ToolPanel from './ToolPanel.svelte';

  const TYPES: { key: CastleType | 'plain'; label: string; about: string }[] = [
    { key: 'plain', label: 'Plain castle', about: 'A curtain wall, a keep and ranges of buildings.' },
    { key: 'spire', label: 'Spire castle', about: 'Crowded gothic towers. Best on a crag.' },
    { key: 'ridge', label: 'Ridge castle', about: 'A great tower behind a tower house. Best long and narrow.' },
    { key: 'twin', label: 'Twin-tower stronghold', about: 'Two huge towers and the hall between them, on the side away from the gate.' },
    { key: 'face', label: 'Cliff-face hold', about: 'Its hall stands in the back wall. Draw it against a cliff.' },
    { key: 'water', label: 'Water castle', about: 'A round great tower inside a wide wet moat.' },
    { key: 'ringed', label: 'Great ringed fortress', about: 'A ring within a ring, their gates out of line. Best 400 ft across or more.' },
    { key: 'abbey', label: 'Fortified abbey', about: 'A great temple and its cloister in a light wall. Best 300 ft across or more.' },
    { key: 'patched', label: 'Old, patched castle', about: 'Mismatched towers, a roofless range and a fallen corner.' },
  ];
  const KEEP_SHAPES: { key: KeepShape | 'auto'; label: string; title: string }[] = [
    { key: 'auto', label: 'Any keep', title: 'A keep of the castle’s own kind (now and then a shell keep on a mound)' },
    { key: 'square', label: 'Square', title: 'A keep of square towers and halls' },
    { key: 'round', label: 'Round', title: 'A round great tower' },
    { key: 'drawn', label: 'Drawn', title: 'The keep as drawn' },
  ];
  const MOATS: { key: Moat | 'auto'; label: string; title: string }[] = [
    { key: 'auto', label: 'Any moat', title: 'A moat or none, as the castle’s age and ground have it' },
    { key: 'none', label: 'No moat', title: 'No moat' },
    { key: 'dry', label: 'Dry', title: 'A dry ditch round the walls' },
    { key: 'wet', label: 'Wet', title: 'A moat of water round the walls' },
  ];

  interface Props {
    mode: 'castle' | 'wall';
    works: WorksSettings;
    /** The castle or wall being changed (its name), else drawing new ones. */
    worksEditing: string | null;
    /** The view is over a town laid out by hand. */
    handTown?: boolean;
    onWorksSave: () => void;
    onDone: () => void;
    near: boolean;
    peek?: boolean;
    onZoomIn: () => void;
    /** Castle & walls is one tool, a switch between the two. */
    onMode?: (m: 'castle' | 'wall') => void;
  }

  let { mode, works = $bindable(), worksEditing, handTown = false, onWorksSave, onDone, near, peek = false, onZoomIn, onMode }: Props = $props();
</script>

{#snippet changing()}Changing <b>{worksEditing}</b>{/snippet}

<ToolPanel title={mode === 'castle' ? 'Castle' : 'Wall'} {near} {peek} zoomText="draw" {onZoomIn} changing={worksEditing ? changing : undefined} {onDone}>
  {#if onMode && !worksEditing}
    <div class="ws-seg" role="radiogroup" aria-label="Castle or wall">
      <button class:on={mode === 'castle'} role="radio" aria-checked={mode === 'castle'} onclick={() => mode !== 'castle' && onMode('castle')} title="A castle: its walls, gate, keep and yard (K)"><Icon name="castle" size={16} />Castle</button>
      <button class:on={mode === 'wall'} role="radio" aria-checked={mode === 'wall'} onclick={() => mode !== 'wall' && onMode('wall')} title="A wall standing on its own, anywhere (W)"><Icon name="wall" size={16} />Wall</button>
    </div>
  {/if}
  {#if mode === 'castle'}
    <div class="ws-seg" role="radiogroup" aria-label="Outline">
      <button class:on={works.castleShape === 'rect'} aria-pressed={works.castleShape === 'rect'} onclick={() => (works.castleShape = 'rect')} title="Rectangle (R)"><Icon name="square" size={16} />Rectangle</button>
      <button class:on={works.castleShape === 'poly'} aria-pressed={works.castleShape === 'poly'} onclick={() => (works.castleShape = 'poly')} title="Polygon (O)"><Icon name="polygon" size={16} />Polygon</button>
    </div>
    <label class="ws-field">
      Type
      <select class="ws-input" bind:value={works.castleType}>
        {#each TYPES as t (t.key)}<option value={t.key}>{t.label}</option>{/each}
      </select>
    </label>
    <div class="ws-hint">{TYPES.find((t) => t.key === works.castleType)?.about}</div>
  {/if}
  {#snippet hint()}
    <div class="ws-hint">
      {#if mode === 'castle'}
        {worksEditing ? 'Click a side to add a gate in its middle (on a gate: take it away), or draw the walls again. ' : ''}{works.castleShape === 'rect'
          ? 'Drag the walls from corner to corner'
          : 'Click each corner; click the first again or press Enter'}, then click the side the gate is in (Enter: the side facing the road). 80 to 1,500 ft across.
      {:else}
        {#if handTown}Round this town, draw its wall in Streets › Draw › Town wall: gates open where its streets cross.<br />{/if}
        {worksEditing ? 'Click the wall to add a gate there (on a gate: take it away), or draw it again. ' : ''}Click each corner; click a corner twice to make it a gate.
        Double-click or press Enter to finish. Roads and streets that cross it get a gate. Up to 3,000 ft.
      {/if}
    </div>
  {/snippet}
  {#snippet more()}
    {#if mode === 'castle'}
      <label class="switch">
        <span class="ws-grow">Keep<span class="ws-muted"> · the castle’s great tower in the yard</span></span>
        <input type="checkbox" class="ws-switch" bind:checked={works.keep} />
      </label>
      {#if works.keep && works.castleType === 'plain'}
        <div class="ws-seg" role="radiogroup" aria-label="Keep shape">
          {#each KEEP_SHAPES as k (k.key)}
            {#if k.key !== 'drawn' || works.keepShape === 'drawn'}
              <button class:on={works.keepShape === k.key} aria-pressed={works.keepShape === k.key} onclick={() => (works.keepShape = k.key)} title={k.title}>{k.label}</button>
            {/if}
          {/each}
        </div>
      {/if}
      <div class="ws-seg" role="radiogroup" aria-label="Moat">
        {#each MOATS as m (m.key)}
          <button class:on={works.moat === m.key} aria-pressed={works.moat === m.key} onclick={() => (works.moat = m.key)} title={m.title}>{m.label}</button>
        {/each}
      </div>
      <label class="switch">
        <span class="ws-grow">Yard buildings<span class="ws-muted"> · barracks, stables, a smithy along the walls</span></span>
        <input type="checkbox" class="ws-switch" bind:checked={works.yardBuildings} />
      </label>
      <label class="switch">
        <span class="ws-grow">In ruins<span class="ws-muted"> · broken walls, roofless</span></span>
        <input type="checkbox" class="ws-switch" bind:checked={works.ruin} />
      </label>
      <label class="switch" title="A hill of its own: choose it in Edit › Ground to change it or take it away">
        <span class="ws-grow">Raise a hill under it<span class="ws-muted"> · round, 60–120 ft, its top flat</span></span>
        <input type="checkbox" class="ws-switch" bind:checked={works.hill} />
      </label>
    {:else}
      <label class="switch">
        <span class="ws-grow">Closed ring<span class="ws-muted"> · the last corner joins the first</span></span>
        <input type="checkbox" class="ws-switch" bind:checked={works.closed} />
      </label>
    {/if}
    <label class="ws-field">
      Name
      <input class="ws-input" bind:value={works.name} placeholder={worksEditing ? '' : 'Named for the place if left empty'} />
    </label>
  {/snippet}
  {#snippet always()}
    <!-- (Save stays out of the fold.) -->
    {#if worksEditing && !peek}<button class="ws-btn primary block" onclick={onWorksSave}>Save changes</button>{/if}
  {/snippet}
</ToolPanel>
