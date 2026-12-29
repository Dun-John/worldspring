<script lang="ts" module>
  import type { Created, PinKind } from '../gen/protocol';
  import type { PinTier } from '../editor/sketcher';
  import type { Way } from '../editor/tools/beneath';

  /** What was chosen last, kept when the panel is closed and opened again (and `touched`: the user
   * has chosen, so a tile looks chosen; else none does; `group`: the tiles shown). */
  const memory = $state({ pick: 'dungeon', touched: false, group: 'Settlements' });
  /** Whether a kind has been picked (else its tiles must show). */
  export const placePicked = () => memory.touched;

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
  export type SiteChoice = Pick<Created, 'kind' | 'under' | 'size' | 'levels' | 'theme' | 'structure' | 'castle_type'> & { name?: string; settlement?: SettlementChoice };
</script>

<script lang="ts">
  // Edit › Places: what to put on the map (a settlement, a way underground with its size, depth
  // and theme, or a site on the surface), one group of tiles at a time: choosing a tile waits for a
  // click on the map (Place on map does again). A
  // settlement is a pin in the sketch: the world is remade round it, so its tiles say so, and
  // they wait while a session is played.
  import { untrack } from 'svelte';
  import { THEMES, type CastleType, type SiteSize } from '../gen/protocol';
  import { CASTLE_KINDS, RUIN_UNDER } from '../editor/works';
  import { PIN_KINDS } from '../editor/sketcher';
  import Icon from './Icon.svelte';
  import { radios } from './roving';
  import UnderOptions from './UnderOptions.svelte';
  import MoreFold from './shell/MoreFold.svelte';
  import { shell, tapped } from './shell/layout.svelte';
  import type { IconName } from './icons';

  interface Props {
    /** Waiting for the click on the map. */
    armed: boolean;
    /** Only the chosen site and Place on map (the panel is folded down). */
    peek?: boolean;
    /** Wait for the click on the map (`stay`: an option changed meanwhile, so a phone's sheet stays where it is). */
    onPlace: (c: SiteChoice, label: string, stay: boolean) => void;
    onCancel: () => void;
    /** Open the sketch, where many settlements can be drawn at once. */
    onTowns?: () => void;
    /** A session is being played: no world is remade meanwhile. */
    playing?: boolean;
    /** How long the world took to make last time (s). */
    seconds?: number | null;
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

  let { armed, peek = false, onPlace, onCancel, onTowns, playing = false, seconds = null, way = $bindable('stairs'), added = null, onTakeBack, onDone }: Props = $props();

  const GROUPS = ['Settlements', 'Underground', 'On the surface'] as const;
  type Group = (typeof GROUPS)[number];

  const STAIR_LOOK = 'On open ground, a stair down with nothing built above it';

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
    { key: 'ruin', label: 'Ruin', icon: 'ruin', kind: 'ruin', group: 'On the surface', look: 'Broken walls with a way down, or a whole castle in ruins' },
    { key: 'tower', label: 'Wizard’s tower', icon: 'tower', kind: 'tower', group: 'On the surface', look: 'A lone tower, its rooms floor by floor' },
    { key: 'camp', label: 'Camp', icon: 'tent', kind: 'camp', group: 'On the surface', look: 'Tents round a fire' },
    { key: 'waystation', label: 'Roadside inn', icon: 'mug', kind: 'waystation', group: 'On the surface', look: 'An inn by the road' },
    { key: 'hag_hut', label: 'Hag’s hut', icon: 'home', kind: 'hag_hut', group: 'On the surface', look: 'A witch’s hovel in its clearing' },
    { key: 'druid_grove', label: 'Druid’s grove', icon: 'tree', kind: 'druid_grove', group: 'On the surface', look: 'A stone circle, a great oak or a druid’s lodge' },
    { key: 'hideout', label: 'Bandit hideout', icon: 'tent', kind: 'hideout', group: 'On the surface', look: 'A stockade camp, a cave lair or a burnt farm' },
    { key: 'mausoleum', label: 'Mausoleum', icon: 'tomb', kind: 'mausoleum', group: 'On the surface', look: 'A tomb over its crypt or catacombs' },
    { key: 'monastery', label: 'Monastery', icon: 'building', kind: 'monastery', group: 'On the surface', look: 'An abbey, a mountain chapel or a priory' },
    { key: 'hermitage', label: 'Hermit’s house', icon: 'home', kind: 'hermitage', group: 'On the surface', look: 'A lone cottage, cell or hut' },
  ];

  let pick = $state(memory.pick);
  /** A ruin: a castle's (of this kind), else a small one; and what lies beneath. */
  let castle = $state(false);
  let castleType = $state<CastleType>('spire');
  let ruinUnder = $state('dungeon');
  let size = $state<SiteSize | ''>('');
  let levels = $state(0);
  let theme = $state('');
  let name = $state('');
  let livesBy = $state<PinKind | ''>('');
  let wards = $state('');

  const choice = $derived(CHOICES.find((c) => c.key === pick)!);
  /** The kind of site underground, if any. */
  const beneathRuin = $derived(castle && ruinUnder === 'none' ? 'dungeon' : ruinUnder);
  const underKind = $derived(pick === 'ruin' ? (beneathRuin === 'none' ? null : beneathRuin) : choice.kind === 'entrance' ? choice.under! : ['cave', 'mine', 'lava_tube'].includes(pick) ? pick : null);
  /** It can go beneath a building too (a click on one puts it there). */
  const beneath = $derived(choice.group === 'Underground');
  const themes = $derived(underKind ? THEMES[underKind] : []);
  const tier = $derived(choice.tier);
  /** A village or town goes in at once; a city or metropolis remakes the world. */
  const instant = $derived(tier === 'village' || tier === 'town');
  /** A shore needs the remake (a pin in World › Sketch): these are shown, but off, for a village or town. */
  const needsShore = (k: string) => instant && (k === 'port' || k === 'fishing');
  const remakes = $derived(seconds ? `Remakes the world round it (about ${seconds} s)` : 'Remakes the world round it');

  /** What a castle of the type chosen is, put down in one click. */
  const castleAbout = $derived.by(() => {
    const t = CASTLE_KINDS.find((k) => k.key === castleType);
    return t?.placed ?? t?.about;
  });

  /** What is placed, in words. */
  const what = $derived(pick === 'ruin' && castle ? 'ruined castle' : choice.label.toLowerCase());

  /** Waiting for the click, the banner over the map says so and has Cancel; a phone's sheet all the way up hides that banner, so its foot does. */
  const covered = $derived(shell.phone && shell.snap === 'full');

  function choose(key: string) {
    pick = key;
    memory.pick = key;
    memory.touched = true;
    theme = '';
    // (A click on the map places it, whatever the tile; a remake waits till the session ends.)
    if (!(tier && !instant && playing)) place();
  }

  // (A kind or option picked while armed: what is armed follows, so the click makes what the
  // panel says.)
  let armedAs: string | undefined;
  $effect(() => {
    const now = JSON.stringify([pick, castle, castleType, ruinUnder, size, levels, theme, name, livesBy, wards]);
    untrack(() => {
      if (armedAs !== undefined && now !== armedAs && armed) {
        if (tier && playing && !instant) onCancel();
        else place(true);
      }
      armedAs = now;
    });
  });

  function place(stay = false) {
    if (tier) {
      if (playing && !instant) return;
      const lb = instant && (livesBy === 'port' || livesBy === 'fishing') ? '' : livesBy;
      const c: SiteChoice = { kind: 'settlement', settlement: { tier, livesBy: lb, capital: false, wards: instant || tier === 'village' ? '' : wards } };
      if (name.trim()) c.name = name.trim();
      onPlace(c, choice.label.toLowerCase(), stay);
      return;
    }
    const c: SiteChoice = pick === 'ruin' && castle ? { kind: 'castle', structure: 'ruin', castle_type: castleType } : { kind: choice.kind };
    if (pick === 'ruin') c.under = beneathRuin;
    else if (choice.under) c.under = choice.under;
    if (underKind) {
      if (size) c.size = size;
      if (levels) c.levels = levels;
      if (theme && themes.includes(theme)) c.theme = theme;
    }
    if (name.trim()) c.name = name.trim();
    onPlace(c, what, stay);
  }
</script>

<div class="sites">
  {#if !(peek && armed)}
  <div class="scroll">
  {#if added && !armed}
    <div class="towns added">
      <Icon name="check" size={16} />
      <span class="ws-grow">{added}</span>
      {#if onTakeBack}<button class="ws-btn quiet" onclick={onTakeBack} disabled={playing} title={playing ? 'Stop playing to remake the world' : 'Make the world again without it'}>Delete</button>{/if}
      <button class="ws-btn" onclick={() => place()} title="Place another {what}">Place another</button>
      {#if onDone}<button class="ws-btn quiet" onclick={onDone}>Done</button>{/if}
    </div>
  {/if}
  {#if peek && tier && !armed}
    <!-- Phones, folded: the chosen settlement's options beside Place. -->
    <div class="ws-seg" role="radiogroup" use:radios={{ hold: true }} aria-label="Settlement size">
      {#each CHOICES.filter((c) => c.tier) as c (c.key)}<button class:on={pick === c.key} role="radio" aria-checked={pick === c.key} onclick={() => choose(c.key)}>{c.label}{#if c.tier !== 'village' && c.tier !== 'town'}<span class="remade" aria-label="(remakes the world)">↻</span>{/if}</button>{/each}
    </div>
    <select class="ws-input" bind:value={livesBy} aria-label="Economy">
      {#each PIN_KINDS as [k, label] (k)}<option value={k} disabled={needsShore(k)}>{label === 'From its land' ? 'Economy: from its land' : label}{needsShore(k) ? ' (on a shore: needs a remake)' : ''}</option>{/each}
    </select>
  {/if}
  {#if !peek}
    <div class="ws-seg" role="radiogroup" use:radios aria-label="Kinds of place">
      {#each GROUPS as g (g)}<button class:on={memory.group === g} role="radio" aria-checked={memory.group === g} onclick={() => (memory.group = g)}>{g}</button>{/each}
    </div>
    <div class="kinds" role="radiogroup" use:radios={{ hold: true }} aria-label={memory.group}>
      {#each CHOICES.filter((c) => c.group === memory.group) as c (c.key)}
        <button
          class="tile"
          class:on={memory.touched && pick === c.key}
          role="radio"
          aria-checked={memory.touched && pick === c.key}
          title={c.tier && !(c.tier === 'village' || c.tier === 'town') ? (playing ? 'Stop playing to remake the world' : remakes) : undefined}
          onclick={() => choose(c.key)}
          ><Icon name={c.icon} size={20} /><span>{c.label}{#if c.tier && c.tier !== 'village' && c.tier !== 'town'}<span class="remade" aria-label="(remakes the world)">↻</span>{/if}</span></button
        >
      {/each}
    </div>
    {#if memory.group === 'Underground'}<div class="ws-hint">{tapped('Click open ground, or a building to put it beneath.')}</div>{/if}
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
    {#snippet nameField()}
    <label class="ws-field">
      Name
      <input class="ws-input" bind:value={name} placeholder="Named for you if left empty" />
    </label>
    {/snippet}
    {#snippet kindOptions()}
      {#if pick === 'ruin'}
        <div class="ws-seg" role="radiogroup" use:radios aria-label="What ruin">
          <button class:on={!castle} role="radio" aria-checked={!castle} onclick={() => (castle = false)}>Small ruin</button>
          <button class:on={castle} role="radio" aria-checked={castle} onclick={() => (castle = true)}>Ruined castle</button>
        </div>
        {#if castle}
          <label class="ws-field">
            Type
            <select class="ws-input" bind:value={castleType}>
              {#each CASTLE_KINDS.filter((t) => t.key !== 'plain') as t (t.key)}<option value={t.key}>{t.label}</option>{/each}
            </select>
          </label>
          <div class="ws-hint">{castleAbout}</div>
        {/if}
        <div class="ws-field">
          Beneath
          <div class="ws-seg" role="radiogroup" use:radios aria-label="Beneath the ruin">
            <!-- (A ruined castle always has something.) -->
            {#each castle ? RUIN_UNDER : [{ key: 'none', label: 'Nothing' }, ...RUIN_UNDER] as u (u.key)}<button class:on={beneathRuin === u.key} role="radio" aria-checked={beneathRuin === u.key} onclick={() => ((ruinUnder = u.key), (theme = ''))}>{u.label}</button>{/each}
          </div>
        </div>
      {/if}
      {#if underKind}
        <UnderOptions kind={underKind} sizeLabel={pick === 'ruin' ? `${RUIN_UNDER.find((u) => u.key === underKind)?.label} size` : 'Size'} show="size" bind:size bind:levels bind:theme />
      {/if}
    {/snippet}
    <!-- (The chosen kind's options, with its own tiles; what is placed is said at the foot all the same.) -->
    {#if memory.touched && choice.group === memory.group}
    <div class="ws-hint">{choice.look}</div>
    <!-- (The kind and its size show; economy, district names, levels and the name fold.) -->
    {@render kindOptions()}
    <MoreFold tool="places">
      {@render economy()}
      {#if beneath}
        <div class="ws-field">
          Way down, under a building
          <div class="ws-seg" role="radiogroup" use:radios aria-label="Way down, under a building">
            <button class:on={way === 'stairs'} role="radio" aria-checked={way === 'stairs'} onclick={() => (way = 'stairs')}>Stairs</button>
            <button class:on={way === 'trapdoor'} role="radio" aria-checked={way === 'trapdoor'} onclick={() => (way = 'trapdoor')}>Trapdoor</button>
          </div>
        </div>
      {/if}
      {#if underKind}<UnderOptions kind={underKind} show="depth" bind:size bind:levels bind:theme />{/if}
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
  {/if}
  </div>
  {/if}
  {#if !armed || covered}
  <div class="foot">
  {#if armed}
    <div class="armed">
      <span class="ws-grow">Placing the {what}</span>
      <button class="ws-btn primary" onclick={() => (shell.snap = 'peek')}>Show the map</button>
      <button class="ws-btn" onclick={() => ((memory.touched = false), onCancel())}>Cancel</button>
    </div>
  {:else if peek && !memory.touched}
    <button class="ws-btn block" onclick={() => ((shell.collapsed = false), (shell.snap = 'half'))}><Icon name="chevron-up" size={16} /> Pick what to place</button>
  {:else}
    <button class="ws-btn block" class:primary={memory.touched} onclick={() => place()} disabled={!memory.touched || (!!tier && !instant && playing)} title={tier && !instant && playing ? 'Stop playing to remake the world' : !memory.touched ? 'Pick a type above first' : undefined}
      ><Icon name="pin" size={16} /> Place {peek ? `a ${what}` : 'on map'}</button
    >
    {#if !memory.touched}<div class="ws-muted why">{tapped('Pick a kind above, then click the map.')}</div>{/if}
  {/if}
  </div>
  {/if}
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
  }
</style>
