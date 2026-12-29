<script lang="ts">
  // Build › Castle and Wall: an outline (a rectangle or a polygon), then the side its gate is in
  // (more gates, its keep's shape and its moat while changing it); a wall, a line of corners (a
  // ring if closed), gates on the corners clicked twice.
  import type { CastleType, KeepShape, Moat } from '../../gen/protocol';
  import { CASTLE_KINDS, RUIN_UNDER, type WorksSettings } from '../../editor/works';
  import Icon from '../Icon.svelte';
  import { radios } from '../roving';
  import UnderOptions from '../UnderOptions.svelte';
  import ToolPanel from './ToolPanel.svelte';

  const KEEP_SHAPES: { key: KeepShape | 'auto'; label: string; title: string }[] = [
    { key: 'auto', label: 'Auto', title: 'A keep of the castle’s own kind (now and then a shell keep on a mound)' },
    { key: 'square', label: 'Square', title: 'A keep of square towers and halls' },
    { key: 'round', label: 'Round', title: 'A round great tower' },
    { key: 'drawn', label: 'Drawn', title: 'The keep as drawn' },
  ];
  const MOATS: { key: Moat | 'auto'; label: string; title: string }[] = [
    { key: 'auto', label: 'Auto', title: 'A moat or none, as the castle’s age and ground have it' },
    { key: 'none', label: 'None', title: 'No moat' },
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
    <div class="ws-seg" role="radiogroup" use:radios aria-label="Castle or wall">
      <button class:on={mode === 'castle'} role="radio" aria-checked={mode === 'castle'} onclick={() => mode !== 'castle' && onMode('castle')} title="A castle: its walls, gate, keep and yard (K)"><Icon name="castle" size={16} />Castle</button>
      <button class:on={mode === 'wall'} role="radio" aria-checked={mode === 'wall'} onclick={() => mode !== 'wall' && onMode('wall')} title="A wall standing on its own, anywhere (W)"><Icon name="wall" size={16} />Wall</button>
    </div>
  {/if}
  {#if mode === 'castle'}
    <div class="ws-field">
      Outline
      <div class="ws-seg" role="radiogroup" use:radios aria-label="Outline">
        <button class:on={works.castleShape === 'rect'} role="radio" aria-checked={works.castleShape === 'rect'} onclick={() => (works.castleShape = 'rect')} title="Rectangle (R)"><Icon name="square" size={16} />Rectangle</button>
        <button class:on={works.castleShape === 'poly'} role="radio" aria-checked={works.castleShape === 'poly'} onclick={() => (works.castleShape = 'poly')} title="Polygon (O)"><Icon name="polygon" size={16} />Polygon</button>
      </div>
    </div>
    <label class="ws-field">
      Type
      <select class="ws-input" bind:value={works.castleType}>
        {#each CASTLE_KINDS as t (t.key)}<option value={t.key}>{t.label}</option>{/each}
      </select>
    </label>
    <div class="ws-hint">{CASTLE_KINDS.find((t) => t.key === works.castleType)?.about}</div>
  {/if}
  {#snippet hint()}
    {#if mode === 'castle'}
      <div class="ws-hint">{works.castleShape === 'rect' ? 'Drag the walls from corner to corner.' : 'Click each corner; click the first again or press Enter.'}</div>
      <div class="ws-hint">Then click the side the gate is in (Enter: the side facing the road).</div>
      {#if worksEditing}<div class="ws-hint">To change its gates, click a side: it adds a gate, or deletes the one there.</div>{/if}
    {:else}
      <div class="ws-hint">Click each corner; click a corner twice to make it a gate. Double-click or press Enter to finish.</div>
      <div class="ws-hint">Roads and streets that cross it get a gate.</div>
      {#if worksEditing}<div class="ws-hint">To change its gates, click the wall: it adds a gate, or deletes the one there.</div>{/if}
      {#if handTown}<div class="ws-hint">Round this town, draw its wall in Streets › Draw › Town wall: gates open where its streets cross.</div>{/if}
    {/if}
  {/snippet}
  {#snippet more()}
    {#if mode === 'castle'}
      <label class="switch">
        <span class="ws-grow">Keep<span class="ws-muted">{' · '}the castle’s great tower in the yard</span></span>
        <input type="checkbox" class="ws-switch" bind:checked={works.keep} />
      </label>
      {#if works.keep && works.castleType === 'plain'}
        <div class="ws-field">
          Keep shape
          <div class="ws-seg" role="radiogroup" use:radios aria-label="Keep shape">
            {#each KEEP_SHAPES as k (k.key)}
              {#if k.key !== 'drawn' || works.keepShape === 'drawn'}
                <button class:on={works.keepShape === k.key} role="radio" aria-checked={works.keepShape === k.key} onclick={() => (works.keepShape = k.key)} title={k.title}>{k.label}</button>
              {/if}
            {/each}
          </div>
        </div>
      {/if}
      <div class="ws-field">
        Moat
        <div class="ws-seg" role="radiogroup" use:radios aria-label="Moat">
          {#each MOATS as m (m.key)}
            <button class:on={works.moat === m.key} role="radio" aria-checked={works.moat === m.key} onclick={() => (works.moat = m.key)} title={m.title}>{m.label}</button>
          {/each}
        </div>
      </div>
      <label class="switch">
        <span class="ws-grow">Yard buildings<span class="ws-muted">{' · '}barracks, stables, a smithy along the walls</span></span>
        <input type="checkbox" class="ws-switch" bind:checked={works.yardBuildings} />
      </label>
      <label class="switch">
        <span class="ws-grow">In ruins<span class="ws-muted">{' · '}broken walls, a way down in the yard</span></span>
        <input type="checkbox" class="ws-switch" bind:checked={works.ruin} />
      </label>
      {#if works.ruin}
        <div class="ws-field">
          Beneath
          <div class="ws-seg" role="radiogroup" use:radios aria-label="Beneath the ruins">
            {#each RUIN_UNDER as u (u.key)}<button class:on={works.under === u.key} role="radio" aria-checked={works.under === u.key} onclick={() => ((works.under = u.key), (works.theme = ''))}>{u.label}</button>{/each}
          </div>
        </div>
        <UnderOptions kind={works.under} sizeLabel="{RUIN_UNDER.find((u) => u.key === works.under)?.label ?? 'Dungeon'} size" show="size" bind:size={works.size} bind:levels={works.levels} bind:theme={works.theme} />
        <UnderOptions kind={works.under} show="depth" bind:size={works.size} bind:levels={works.levels} bind:theme={works.theme} />
      {/if}
      <label class="switch" title="A hill of its own: choose it in Edit › Ground to change or delete it">
        <span class="ws-grow">Raise a hill under it<span class="ws-muted">{' · '}round, 60–120 ft, its top flat</span></span>
        <input type="checkbox" class="ws-switch" bind:checked={works.hill} />
      </label>
    {:else}
      <label class="switch">
        <span class="ws-grow">Closed ring<span class="ws-muted">{' · '}the last corner joins the first</span></span>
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
