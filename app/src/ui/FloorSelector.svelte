<script lang="ts">
  import { kbd, shell } from './shell/layout.svelte';
  // Inside a building (or underground): the floor picker, above the map controls: levels top
  // first with short labels, the one in view named, and the way out. Where height is short (a phone, a
  // low window) it is one row along the bottom, between the scale bar and the map's buttons, lowest
  // level first. In a site underground a small ✎ opens the designer.
  import type { InteriorState } from '../render/MapView';
  import Icon from './Icon.svelte';
  import { radios } from './roving';

  interface Props {
    state: InteriorState;
    onLevel: (i: number) => void;
    onExit: () => void;
    /** Open the designer on this site (underground sites only). */
    onDesign?: () => void;
    /** The site was designed by hand. */
    designed?: boolean;
  }
  let { state: at, onLevel, onExit, onDesign, designed = false }: Props = $props();

  const row = $derived(shell.phone || shell.low);
  const order = $derived.by(() => {
    const up = at.levels.map((l, i) => ({ ...l, i }));
    return row ? up : up.reverse();
  });
  // Its height as a row, for what stands above it (the toasts).
  let height = $state(0);
  $effect(() => {
    document.documentElement.style.setProperty('--floors-h', row ? `${height}px` : '0px');
    return () => void document.documentElement.style.setProperty('--floors-h', '0px');
  });
  // (More levels than the row shows: the one in view is scrolled to.)
  let list = $state<HTMLElement>();
  $effect(() => {
    void [at.level, at.id, row];
    const on = list?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!on || !list) return;
    list.scrollLeft = on.offsetLeft - (list.clientWidth - on.offsetWidth) / 2;
  });
  // Underground sites (`u:` ids) number their levels by depth.
  const under = $derived(/^[uwky]:/.test(at.id));
  const label = (z: number) => (under ? (z === 0 ? '0' : `${z}`) : z < 0 ? `B${-z > 1 ? -z : ''}` : z === 0 ? 'G' : `${z}`);
  const current = $derived(at.levels[at.level]);
</script>

<aside class="floors" class:row data-over-map bind:offsetHeight={height} aria-label={under ? 'Levels underground' : 'Floors'}>
  <div class="head">
    <div class="name" title={at.name}>{at.name}</div>
    <div class="ws-muted level" title={at.id.startsWith('w:') ? 'The sewers run on wherever you look; tap a ladder, grate or shaft for the ways on' : undefined}>{current?.name ?? ''}</div>
    {#if current?.way}<div class="ws-muted level" title="The way to {current.way.replace(/^(up|down) to /, '')} on this level">{current.way}</div>{/if}
  </div>
  <div class="levels" bind:this={list} role="radiogroup" use:radios={{ hold: true }} aria-label="Level">
    {#each order as l (l.i)}
      <button role="radio" aria-checked={l.i === at.level} class:on={l.i === at.level} onclick={() => onLevel(l.i)} title="{l.name} ({l.i > at.level ? ']' : '['})">{label(l.z)}</button>
    {/each}
  </div>
  <div class="actions">
    {#if onDesign}<button class="ws-icon-btn" onclick={onDesign} title={designed ? 'Change the design' : at.id.startsWith('b:') ? 'Design this building' : 'Design this site'} aria-label="Design this site"><Icon name="pencil" size={16} /></button>{/if}
    <button class="ws-btn leave" onclick={onExit} title="{under ? 'Back to the surface' : 'Leave the building'}{kbd(' (Esc)')}"><Icon name="leave" size={16} /><span class="word">Leave</span></button>
  </div>
</aside>

<style>
  .floors {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    width: 140px;
    padding: 6px;
    background: var(--panel-bg);
    border: 1px solid var(--panel-line);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    color: var(--ink);
    font: 12px/1.3 var(--font);
  }
  .name {
    font-weight: bold;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .level {
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .levels {
    display: flex;
    flex-direction: column;
    gap: 2px;
    /* (Short enough for the dock over them to fold and unfold.) */
    max-height: min(40vh, 100dvh - 720px);
    position: relative;
    overflow-y: auto;
  }
  .levels button {
    min-height: var(--tap);
    font: bold 13px var(--font);
    color: var(--ink);
    background: var(--btn);
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .levels button:hover {
    background: var(--btn-hover);
  }
  .levels button.on {
    background: var(--accent);
    color: var(--accent-ink);
    border-color: var(--line);
  }
  .actions {
    display: flex;
    gap: 4px;
  }
  .leave {
    flex: 1;
    padding: 0 6px;
  }
  .levels button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -4px;
  }
  .floors.row {
    position: absolute;
    /* (Over Play's tool bar, as wide as the map's middle.) */
    bottom: calc(var(--tools-h, 0px) + min(var(--tools-h, 0px), 6px));
    /* (Beside the lowest of the map's buttons, 36px wide.) */
    right: 44px;
    box-sizing: border-box;
    flex-direction: row;
    align-items: center;
    gap: 6px;
    width: max-content;
    max-width: calc(100vw - var(--dock-w, 0px) - var(--readout-w, 0px) - 76px);
    padding: 4px;
  }
  .row .head {
    flex: 0 100 auto;
    min-width: 0;
    max-width: 130px;
    padding-left: 4px;
  }
  .row .levels {
    flex: 0 1 auto;
    min-width: calc(var(--tap) + 12px);
    flex-direction: row;
    max-height: none;
    overflow: auto hidden;
    scrollbar-width: none;
  }
  .row .levels button {
    flex: none;
    min-width: calc(var(--tap) + 4px);
  }
  .row .actions {
    flex: none;
  }
  :global([data-layout='phone']) .floors {
    /* (Beside 44px buttons.) */
    right: 52px;
    max-width: calc(100vw - var(--readout-w, 0px) - 76px);
  }
  :global([data-layout='phone']) .levels button {
    min-width: 40px;
  }
  /* (Over the strip that opens a place's or a note's card, beside the turn buttons.) */
  :global([data-layout='phone']:has([data-chip])) .floors {
    bottom: 48px;
    right: 118px;
    max-width: calc(100vw - 134px);
  }
  :global([data-layout='phone']) .head,
  :global([data-layout='phone']) .word {
    display: none;
  }
</style>
