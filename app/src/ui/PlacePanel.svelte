<script lang="ts" module>
  import { plainName } from '../render/plainNames';
  import type { Created, PinKind } from '../gen/protocol';
  import type { PinTier } from '../editor/sketcher';
  import type { Way } from '../editor/tools/beneath';

  /** What was chosen last, kept when the panel is closed and opened again (and `touched`: the user
   * has chosen, so a tile looks chosen; else none does). */
  const memory = $state({ pick: 'dungeon', touched: false });

  /** A settlement to pin (the world is remade round it): its tier and the pin's options. */
  export interface SettlementChoice {
    tier: PinTier;
    livesBy: PinKind | '';
    capital: boolean;
    /** District names, comma-separated, central first. */
    wards: string;
  }

  /** What to put on the map: a created site's kind and options (no id, place or name yet), or a
   * settlement (kind `settlement`). */
  export type SiteChoice = Pick<Created, 'kind' | 'under' | 'size' | 'levels' | 'theme'> & { name?: string; settlement?: SettlementChoice };
</script>

<script lang="ts">
  // Edit › Places: what to put on the map (a settlement, a way underground with its size, depth
  // and theme, or a site on the surface), then Place on map waits for a click there. A
  // settlement is a pin in the sketch: the world is remade round it, so its tiles say so, and
  // they wait while a session is played.
  import { untrack } from 'svelte';
  import { SITE_SIZES, THEMES, type SiteSize } from '../gen/protocol';
  import { PIN_KINDS } from '../editor/sketcher';
  import Icon from './Icon.svelte';
  import MoreFold from './shell/MoreFold.svelte';
  import type { IconName } from './icons';

  interface Props {
    /** Waiting for the click on the map. */
    armed: boolean;
    /** Only the chosen site and Place on map (the panel is folded down). */
    peek?: boolean;
    onPlace: (c: SiteChoice, label: string) => void;
    onCancel: () => void;
    /** Open the sketch, where many settlements can be drawn at once. */
    onTowns?: () => void;
    /** A session is being played: no world is remade meanwhile. */
    playing?: boolean;
    /** How long the world took to make last time (s). */
    seconds?: number | null;
    /** What the pointer is over while placing (why a settlement cannot go there). */
    note?: string | null;
    /** The way down to a site put beneath a building. */
    way?: Way;
    /** What was last added here (a settlement, or a pin that placed none), which Take back takes
     * away again. */
    added?: string | null;
    /** Take the one last added away again (a settlement whose remake made it). */
    onTakeBack?: () => void;
    /** The strip after a placement is done with. */
    onDone?: () => void;
  }

  let { armed, peek = false, onPlace, onCancel, onTowns, playing = false, seconds = null, note = null, way = $bindable('stairs'), added = null, onTakeBack, onDone }: Props = $props();

  type Group = 'Settlements' | 'Underground' | 'On the surface';

  const STAIR_LOOK = 'A stair down into the underground; nothing is built above it';

  /** The choices: what each makes (`Created` kind, and what lies beneath). */
  const CHOICES: { key: string; label: string; icon: IconName; kind: string; under?: string; tier?: PinTier; group: Group; look: string }[] = [
    { key: 'village', label: 'Village', icon: 'home', kind: 'settlement', tier: 'village', group: 'Settlements', look: 'A few dozen to a few hundred souls. Added at once' },
    { key: 'town', label: 'Town', icon: 'building', kind: 'settlement', tier: 'town', group: 'Settlements', look: 'Hundreds to a few thousand. Added at once' },
    { key: 'city', label: 'City', icon: 'castle', kind: 'settlement', tier: 'city', group: 'Settlements', look: 'Thousands, walled, with sewers below' },
    { key: 'metropolis', label: 'Metropolis', icon: 'wards', kind: 'settlement', tier: 'metropolis', group: 'Settlements', look: 'Tens of thousands: a great city' },
    { key: 'dungeon', label: 'Dungeon', icon: 'stairs', kind: 'entrance', under: 'dungeon', group: 'Underground', look: STAIR_LOOK },
    { key: 'crypt', label: 'Crypt', icon: 'skull', kind: 'entrance', under: 'crypt', group: 'Underground', look: STAIR_LOOK },
    { key: 'catacombs', label: 'Catacombs', icon: 'skull', kind: 'entrance', under: 'catacombs', group: 'Underground', look: STAIR_LOOK },
    { key: 'cave', label: 'Cave', icon: 'cave', kind: 'cave', group: 'Underground', look: 'A cave mouth' },
    { key: 'mine', label: 'Mine', icon: 'pick', kind: 'mine', group: 'Underground', look: 'A timbered entrance with a miners’ shed' },
    { key: 'lava_tube', label: 'Lava tube', icon: 'flame', kind: 'lava_tube', group: 'Underground', look: 'A skylight into the tube' },
    { key: 'ruin', label: 'Ruin', icon: 'ruin', kind: 'ruin', group: 'On the surface', look: 'Broken walls over a stair down' },
    { key: 'tower', label: 'Tower', icon: 'tower', kind: 'tower', group: 'On the surface', look: 'A wizard’s tower' },
    { key: 'camp', label: 'Camp', icon: 'tent', kind: 'camp', group: 'On the surface', look: 'Tents round a fire' },
    { key: 'waystation', label: 'Roadside inn', icon: 'mug', kind: 'waystation', group: 'On the surface', look: 'An inn by the road' },
    { key: 'hag_hut', label: 'Hag’s hut', icon: 'home', kind: 'hag_hut', group: 'On the surface', look: 'A witch’s hovel in its clearing' },
    { key: 'druid_grove', label: 'Druid’s grove', icon: 'tree', kind: 'druid_grove', group: 'On the surface', look: 'A stone circle, a great oak or a druid’s lodge' },
    { key: 'hideout', label: 'Bandit hideout', icon: 'tent', kind: 'hideout', group: 'On the surface', look: 'A stockade camp, a cave lair or a burnt farm' },
    { key: 'mausoleum', label: 'Mausoleum', icon: 'tomb', kind: 'mausoleum', group: 'On the surface', look: 'A tomb over its crypt or catacombs' },
    { key: 'monastery', label: 'Monastery', icon: 'building', kind: 'monastery', group: 'On the surface', look: 'An abbey, a mountain chapel or a priory' },
    { key: 'hermitage', label: 'Hermit’s house', icon: 'home', kind: 'hermitage', group: 'On the surface', look: 'A lone cottage, cell or hut' },
  ];
  const RUIN_UNDER = ['dungeon', 'crypt', 'catacombs'];

  let pick = $state(memory.pick);
  let ruinUnder = $state('dungeon');
  let size = $state<SiteSize | ''>('');
  let levels = $state(0);
  let theme = $state('');
  let name = $state('');
  let livesBy = $state<PinKind | ''>('');
  let wards = $state('');

  const choice = $derived(CHOICES.find((c) => c.key === pick)!);
  /** The kind of site underground, if any. */
  const underKind = $derived(pick === 'ruin' ? ruinUnder : choice.kind === 'entrance' ? choice.under! : ['cave', 'mine', 'lava_tube'].includes(pick) ? pick : null);
  /** It can go beneath a building too (a click on one puts it there). */
  const beneath = $derived(choice.group === 'Underground');
  const themes = $derived(underKind ? THEMES[underKind] : []);
  const tier = $derived(choice.tier);
  /** A village or town goes in at once; a city or metropolis remakes the world. */
  const instant = $derived(tier === 'village' || tier === 'town');
  /** A shore needs the remake (a pin in World › Sketch): these are shown, but off, for a village or town. */
  const needsShore = (k: string) => instant && (k === 'port' || k === 'fishing');
  const remakes = $derived(seconds ? `Remakes the world round it (about ${seconds} s)` : 'Remakes the world round it');

  const label = (key: string) => plainName(key).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

  function choose(key: string) {
    pick = key;
    memory.pick = key;
    memory.touched = true;
    theme = '';
  }

  // (A kind or option picked while armed: what is armed follows, so the click makes what the
  // panel says.)
  let armedAs: string | undefined;
  $effect(() => {
    const now = JSON.stringify([pick, ruinUnder, size, levels, theme, name, livesBy, wards]);
    untrack(() => {
      if (armedAs !== undefined && now !== armedAs && armed) {
        if (tier && playing && !instant) onCancel();
        else place();
      }
      armedAs = now;
    });
  });

  function place() {
    if (tier) {
      if (playing && !instant) return;
      const lb = instant && (livesBy === 'port' || livesBy === 'fishing') ? '' : livesBy;
      const c: SiteChoice = { kind: 'settlement', settlement: { tier, livesBy: lb, capital: false, wards: instant || tier === 'village' ? '' : wards } };
      if (name.trim()) c.name = name.trim();
      onPlace(c, choice.label.toLowerCase());
      return;
    }
    const c: SiteChoice = { kind: choice.kind };
    if (pick === 'ruin') c.under = ruinUnder;
    else if (choice.under) c.under = choice.under;
    if (underKind) {
      if (size) c.size = size;
      if (levels) c.levels = levels;
      if (theme && themes.includes(theme)) c.theme = theme;
    }
    if (name.trim()) c.name = name.trim();
    onPlace(c, choice.label.toLowerCase());
  }
</script>

<div class="sites">
  <div class="scroll">
  {#if added && !armed}
    <div class="towns added">
      <Icon name="check" size={16} />
      <span class="ws-grow">{added}</span>
      {#if onTakeBack}<button class="ws-btn quiet" onclick={onTakeBack} disabled={playing} title={playing ? 'Stop playing to remake the world' : 'Make the world again without it'}>Take back</button>{/if}
      <button class="ws-btn" onclick={place} title="Place another {choice.label.toLowerCase()}">Place another</button>
      {#if onDone}<button class="ws-btn quiet" onclick={onDone}>Done</button>{/if}
    </div>
  {/if}
  {#if peek && tier && !armed}
    <!-- Phones, folded: the chosen settlement's options beside Place. -->
    <div class="ws-seg" role="radiogroup" aria-label="Settlement size">
      {#each CHOICES.filter((c) => c.tier) as c (c.key)}<button class:on={pick === c.key} onclick={() => choose(c.key)}>{c.label}{#if c.tier !== 'village' && c.tier !== 'town'}<span class="remade" aria-label="(remakes the world)">↻</span>{/if}</button>{/each}
    </div>
    <select class="ws-input" bind:value={livesBy} aria-label="Economy">
      {#each PIN_KINDS as [k, label] (k)}<option value={k} disabled={needsShore(k)}>{label === 'From its land' ? 'Economy: from its land' : label}{needsShore(k) ? ' (on a shore: needs a remake)' : ''}</option>{/each}
    </select>
  {/if}
  {#if !peek}
    {#each ['Settlements', 'Underground', 'On the surface'] as group (group)}
      <div class="ws-label">{group}</div>
      <div class="kinds">
        {#each CHOICES.filter((c) => c.group === group) as c (c.key)}
          <button
            class="tile"
            class:on={memory.touched && pick === c.key}
            aria-pressed={memory.touched && pick === c.key}
            title={c.tier && !(c.tier === 'village' || c.tier === 'town') ? (playing ? 'Stop playing to remake the world' : remakes) : undefined}
            onclick={() => choose(c.key)}
            ><Icon name={c.icon} size={20} /><span>{c.label}{#if c.tier && c.tier !== 'village' && c.tier !== 'town'}<span class="remade" aria-label="(remakes the world)">↻</span>{/if}</span></button
          >
        {/each}
      </div>
      {#if group === 'Settlements'}
        <div class="ws-hint">Village and town are added at once. City and metropolis (↻) remake the world round them.{#if tier && !instant} Port and fishing need a shore, so a village or town cannot have them.{/if}</div>
      {/if}
    {/each}
    {#if memory.touched}
      <div class="ws-hint">{choice.look}</div>
    {/if}
    {#snippet economy()}
    {#if tier}
      <label class="ws-field">
        Economy
        <select class="ws-input" bind:value={livesBy}>
          {#each PIN_KINDS as [k, label] (k)}<option value={k} disabled={needsShore(k)}>{label}{needsShore(k) ? ' (on a shore: needs a remake)' : ''}</option>{/each}
        </select>
      </label>
      {#if tier !== 'village' && !instant}
        <input class="ws-input" placeholder="District names, central first (optional)" bind:value={wards} aria-label="District names, separated by commas" />
      {/if}
    {/if}
    {/snippet}
    {#snippet levelsRow()}
      <div class="ws-row">
        <div class="ws-field ws-grow">
          Levels
          <div class="stepper">
            <button class="ws-icon-btn" onclick={() => (levels = Math.max(0, levels - 1))} disabled={levels === 0} aria-label="Fewer levels"><Icon name="minus" size={16} /></button>
            <span>{levels || 'Any'}</span>
            <button class="ws-icon-btn" onclick={() => (levels = Math.min(6, levels + 1))} disabled={levels === 6} aria-label="More levels"><Icon name="plus" size={16} /></button>
          </div>
        </div>
        {#if themes.length > 1}
          <label class="ws-field ws-grow">
            Theme
            <select class="ws-input" bind:value={theme}>
              <option value="">Any</option>
              {#each themes as t (t)}<option value={t}>{label(t)}</option>{/each}
            </select>
          </label>
        {/if}
      </div>
    {/snippet}
    {#snippet nameField()}
    <label class="ws-field">
      Name
      <input class="ws-input" bind:value={name} placeholder="Named for you if left empty" />
    </label>
    {/snippet}
    {#snippet kindOptions()}
      {#if pick === 'ruin'}
        <div class="ws-field">
          Beneath
          <div class="ws-seg">
            {#each RUIN_UNDER as u (u)}<button class:on={ruinUnder === u} onclick={() => ((ruinUnder = u), (theme = ''))}>{label(u)}</button>{/each}
          </div>
        </div>
      {/if}
      {#if underKind}
        <div class="ws-field">
          Size
          <div class="ws-seg">
            <button class:on={size === ''} onclick={() => (size = '')}>Any</button>
            {#each SITE_SIZES as s (s)}<button class:on={size === s} onclick={() => (size = s)}>{label(s)}</button>{/each}
          </div>
        </div>
      {/if}
      {#if beneath}
        <details class="under">
          <summary>Under a building: stairs or trapdoor</summary>
          <div class="ws-seg" role="group" aria-label="Way down, in a building">
            <button aria-pressed={way === 'stairs'} onclick={() => (way = 'stairs')}>Stairs</button>
            <button aria-pressed={way === 'trapdoor'} onclick={() => (way = 'trapdoor')}>Trapdoor</button>
          </div>
        </details>
      {/if}
    {/snippet}
    <!-- (The kind and its size show; economy, district names, levels and the name fold.) -->
    {@render kindOptions()}
    <MoreFold tool="places">
      {@render economy()}
      {#if underKind}{@render levelsRow()}{/if}
      {@render nameField()}
    </MoreFold>
    {#if tier && instant}
      <div class="towns">
        <Icon name="check" size={16} />
        <span class="ws-grow">Added at once: nothing else moves.{onTowns ? ' Several at once: World › Sketch.' : ''}</span>
        {#if onTowns}<button class="ws-btn" onclick={onTowns}>Sketch</button>{/if}
      </div>
    {:else if tier}
      <div class="towns">
        <Icon name="reset" size={16} />
        <span class="ws-grow">{playing ? 'Stop playing to remake the world.' : `${remakes}: towns and roads near it may move.`}{onTowns ? ' Several at once: World › Sketch.' : ''}</span>
        {#if onTowns}<button class="ws-btn" onclick={onTowns}>Sketch</button>{/if}
      </div>
    {/if}
  {/if}
  </div>
  <div class="foot">
  {#if armed}
    <div class="armed">
      <!-- (Beneath a building, the banner over the map says what the pointer is on.) -->
      <span class="ws-grow">{(beneath ? null : note) ?? `Click on the map to place the ${choice.label.toLowerCase()}`}</span>
      <button class="ws-btn" onclick={() => ((memory.touched = false), onCancel())}>Cancel</button>
    </div>
  {:else}
    <button class="ws-btn block" class:primary={memory.touched} onclick={place} disabled={!memory.touched || (!!tier && !instant && playing)} title={tier && !instant && playing ? 'Stop playing to remake the world' : !memory.touched ? 'Pick a type above first' : undefined}
      ><Icon name="pin" size={16} /> Place {peek ? `a ${choice.label.toLowerCase()}` : 'on map'}</button
    >
    {#if !memory.touched}<div class="ws-muted why">Pick a kind above first, then click the map.</div>{/if}
  {/if}
  </div>
</div>

<style>
  .sites {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    color: var(--ink);
    font: 13px/1.4 var(--font);
  }
  .kinds {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: 4px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 6px 2px 4px;
    font: 12px var(--font);
    color: var(--ink);
    background: var(--btn);
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .tile:hover {
    background: var(--btn-hover);
  }
  .tile.on {
    background: var(--accent);
    border-color: var(--line);
    color: var(--accent-ink);
  }
  .scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 10px 10px 28px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .scroll > :global(*) {
    flex: none;
  }
  .under summary {
    cursor: pointer;
    color: var(--ink-2);
    font-size: 12px;
  }
  .under .ws-seg {
    margin-top: 4px;
  }
  .foot {
    flex: none;
    display: flex;
    flex-direction: column;
    padding: 8px 10px;
    border-top: 1px solid var(--line-faint);
    background: var(--paper-solid);
  }
  .foot :global(button.block:disabled) {
    opacity: 1;
    color: var(--ink-2);
    border-style: dashed;
  }
  .why {
    padding-top: 4px;
    text-align: center;
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 4px;
    border: 1px solid var(--line-field);
    border-radius: var(--radius-sm);
    background: var(--field);
  }
  .stepper span {
    flex: 1;
    text-align: center;
    color: var(--ink);
    font-size: 13px;
  }
  .towns {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--ink-2);
    font-size: 12px;
  }
  .towns.added {
    flex-wrap: wrap;
  }
  .remade {
    margin-left: 3px;
    color: var(--ink-2);
  }
  .tile.on .remade {
    color: inherit;
  }
  .armed {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: var(--radius-sm);
    background: var(--tint);
    font-style: italic;
  }
</style>
