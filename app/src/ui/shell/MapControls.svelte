<script lang="ts">
  // Bottom right, beside the dock: inside a building or site its floor picker, then the map's
  // own controls: zoom, the whole map, and Layers, one switch a row (the battlemap grid, place names,
  // sea lanes, the overland hex grid, the weather…). The hex grid's settings (the world's, changed as
  // edits) and the weather's (while playing the session's) open as a page of their own in the popup. On phones,
  // where there is no keyboard: undo and Layers (pinch zooms).
  import type { Snippet } from 'svelte';
  import Icon from '../Icon.svelte';
  import TurnControl from './TurnControl.svelte';
  import { mac } from './shortcuts';
  import { remember, remembered, shell } from './layout.svelte';
  import type { Hex } from '../../render/hex';
  import HexSettings from '../HexSettings.svelte';
  import WeatherControls from '../WeatherControls.svelte';
  import { weatherStore, type WeatherSettings } from '../../render/weather/store.svelte';
  import { tick } from 'svelte';

  interface Props {
    grid: boolean;
    /** Tree crowns on battlemaps (off: trunks only). */
    canopy: boolean;
    onCanopy: (on: boolean) => void;
    places: boolean;
    seaLanes: boolean;
    /** Zoomed in far enough for the grid to show. */
    battlemap: boolean;
    canUndo: boolean;
    undoLabel: string | null;
    /** Redo too, on wide screens. */
    canRedo?: boolean;
    redoLabel?: string | null;
    onRedo?: () => void;
    onGrid: (on: boolean) => void;
    onPlaces: (on: boolean) => void;
    onSeaLanes: (on: boolean) => void;
    /** The hex grid: shown here or not, the world's settings, and whether they were ever set. */
    hexes: { on: boolean; grid: Hex; set: boolean };
    onHexes: (on: boolean) => void;
    /** The world's hex grid changed (null: back to the default). */
    onHexGrid: (grid: Hex | null) => void;
    /** The weather as set: a session's while one is `live` (whichever section is open), else your own. */
    weather: { live: boolean; settings: WeatherSettings; set: (change: Partial<WeatherSettings>) => void };
    onZoom: (d: number) => void;
    onWhole: () => void;
    onUndo: () => void;
    floors?: Snippet;
    /** Inside a building or site: the view turned so its plan stands north up, and by quarters
     * (`turn(0)`: back to the map as it lies). */
    north?: { on: boolean; set: (on: boolean) => void; quarter: number; angle: number; turn: (d: number) => void };
    /** Inside: the markers of notes put down at points (the DM's). */
    roomNotes?: { on: boolean; set: (on: boolean) => void };
  }
  let { grid, canopy, onCanopy, places, seaLanes, hexes, weather, battlemap, canUndo, undoLabel, canRedo = false, redoLabel = null, onRedo, onGrid, onPlaces, onSeaLanes, onHexes, onHexGrid, onZoom, onWhole, onUndo, floors, north, roomNotes }: Props = $props();

  const ctrl = mac ? '⌘' : 'Ctrl+';
  const layers = $derived(shell.menu === 'layers');
  const playing = $derived(shell.section === 'play');

  /** The settings page open in the popup, in place of its rows. */
  let page = $state<'hex' | 'weather' | null>(null);
  $effect(() => {
    if (!layers) page = null;
  });
  let pop = $state<HTMLElement>();
  /** Open a settings page, or go back to the rows: the keyboard goes along. */
  async function turnTo(to: 'hex' | 'weather' | null) {
    const from = page;
    page = to;
    await tick();
    pop?.querySelector<HTMLElement>(to ? '[data-back]' : `[data-settings=${from}]`)?.focus();
  }

  // Switched on again, the weather is as it last was: set by hand, or random (a session's and your own apart).
  const byHand = $derived(weather.live ? 'weather.byHand.play' : 'weather.byHand');
  const mode = $derived(weather.settings.mode);
  $effect(() => {
    if (mode !== 'off') remember(byHand, mode === 'manual');
  });
  const weatherOn = (on: boolean) => weather.set({ mode: !on ? 'off' : remembered(byHand, false) ? 'manual' : 'random' });

  // Its height, for what hangs down the right side above it (Play's menus).
  let height = $state(0);
  $effect(() => {
    document.documentElement.style.setProperty('--controls-h', `${height}px`);
  });
</script>

{#snippet settings(to: 'hex' | 'weather', label: string)}
  <button class="ws-icon-btn" data-settings={to} onclick={() => turnTo(to)} aria-label={label} title={label}><Icon name="sliders" size={16} /></button>
{/snippet}

<div class="controls" data-over-map class:phone={shell.phone} data-map-controls bind:clientHeight={height}>
  {#if floors}{@render floors()}{/if}
  {#if north}
    <TurnControl northUp={north.on} quarter={north.quarter} angle={north.angle} setNorthUp={north.set} turn={north.turn} big={shell.phone} />
  {/if}
  {#if shell.section === 'play'}
    <!-- (Play has no undo of its own: the world's undo would only confuse a session.) -->
  {:else if !shell.phone}
    <div class="stack">
      <button class="ctl" onclick={onUndo} disabled={!canUndo} aria-label="Undo" title={undoLabel ? `Undo: ${undoLabel} (${ctrl}Z)` : `Undo (${ctrl}Z)`}><Icon name="undo" /></button>
      <button class="ctl" onclick={onRedo} disabled={!canRedo} aria-label="Redo" title={redoLabel ? `Redo: ${redoLabel} (${ctrl}Y)` : `Redo (${ctrl}Y)`}><Icon name="redo" /></button>
    </div>
  {:else if shell.phone && canUndo}
    <button class="ctl" onclick={onUndo} aria-label="Undo" title={undoLabel ? `Undo: ${undoLabel}` : 'Undo'}><Icon name="undo" /></button>
  {/if}
  <div class="layers-wrap">
    {#if layers}
      <div class="scrim" role="presentation" onclick={() => (shell.menu = null)}></div>
      <div class="place">
        <div class="pop ws-panel" role="dialog" aria-label="Layers" bind:this={pop}>
          {#if page}
            <div class="page-head">
              <button class="ws-btn quiet back" data-back onclick={() => turnTo(null)}><Icon name="chevron-left" size={16} /> Layers</button>
              <b>{page === 'hex' ? 'Hex grid' : 'Weather'}</b>
            </div>
            <div class="page">
              {#if page === 'hex'}
                <HexSettings {hexes} {onHexGrid} fold={false} />
                {#if playing}<button class="ws-link" onclick={() => ((shell.playMenu = 'grid'), (shell.menu = null))}>What the players see</button>{/if}
              {:else}
                {#if weather.live}<span class="ws-muted">The players see this weather too.</span>{/if}
                <WeatherControls settings={weather.settings} onChange={weather.set} onRoll={() => weatherStore.onRoll()} shown={weatherStore.shown} climate={weatherStore.climate} />
              {/if}
            </div>
          {:else}
            <label class="row">
              <Icon name="grid" />
              <span class="text">Battlemap grid<span class="ws-muted">{battlemap ? 'The 5-ft squares' : 'Zoom in to see it'}</span></span>
              <kbd class="ws-kbd">G</kbd>
              <input type="checkbox" class="ws-switch" checked={grid} onchange={(e) => onGrid(e.currentTarget.checked)} />
            </label>
            <label class="row">
              <Icon name="tree" />
              <span class="text">Tree canopy<span class="ws-muted">Off: trunks only, to see under the trees</span></span>
              <kbd class="ws-kbd">Shift+C</kbd>
              <input type="checkbox" class="ws-switch" checked={canopy} onchange={(e) => onCanopy(e.currentTarget.checked)} />
            </label>
            <label class="row">
              <Icon name="pin" />
              <span class="text">Place names<span class="ws-muted">Inns, shops, temples in town</span></span>
              <kbd class="ws-kbd">P</kbd>
              <input type="checkbox" class="ws-switch" checked={places} onchange={(e) => onPlaces(e.currentTarget.checked)} />
            </label>
            {#if roomNotes}
              <label class="row">
                <Icon name="note" />
                <span class="text">Room notes<span class="ws-muted">Notes at points inside, only you see them</span></span>
                <input type="checkbox" class="ws-switch" checked={roomNotes.on} onchange={(e) => roomNotes.set(e.currentTarget.checked)} />
              </label>
            {/if}
            <label class="row">
              <Icon name="ferry" />
              <span class="text">Sea lanes<span class="ws-muted">Shipping between ports</span></span>
              <kbd class="ws-kbd">Shift+L</kbd>
              <input type="checkbox" class="ws-switch" checked={seaLanes} onchange={(e) => onSeaLanes(e.currentTarget.checked)} />
            </label>
            <div class="row">
              <label class="main" for="layer-hex">
                <Icon name="hex" />
                <span class="text">Hex grid<span class="ws-muted">{hexes.grid.size_mi} mi hexes, for overland travel</span></span>
                <kbd class="ws-kbd">Shift+H</kbd>
              </label>
              {@render settings('hex', 'Hex grid settings')}
              <input id="layer-hex" type="checkbox" class="ws-switch" checked={hexes.on} onchange={(e) => onHexes(e.currentTarget.checked)} />
            </div>
            <div class="row">
              <label class="main" for="layer-weather">
                <Icon name="cloud" />
                <span class="text">Weather<span class="ws-muted">{mode === 'off' ? 'Clear skies' : mode === 'manual' ? 'Set by hand' : 'Random, to fit the place'}{weather.live ? ' · the players see it too' : ''}</span></span>
              </label>
              {@render settings('weather', 'Weather settings')}
              <input id="layer-weather" type="checkbox" class="ws-switch" checked={mode !== 'off'} onchange={(e) => weatherOn(e.currentTarget.checked)} />
            </div>
          {/if}
        </div>
      </div>
    {/if}
    <button class="ctl" class:on={layers} onclick={() => (shell.menu = layers ? null : 'layers')} aria-label="Layers" aria-expanded={layers} title="Layers: grid, tree canopy, place names, sea lanes, hexes, weather"><Icon name="layers" /></button>
  </div>
  {#if !shell.phone}
    <div class="stack">
      <button class="ctl" onclick={() => onZoom(1)} aria-label="Zoom in" title="Zoom in (+)"><Icon name="plus" /></button>
      <button class="ctl" onclick={() => onZoom(-1)} aria-label="Zoom out" title="Zoom out (−)"><Icon name="minus" /></button>
    </div>
    <button class="ctl" onclick={onWhole} aria-label="Whole map" title="Whole map (Home)"><Icon name="expand" /></button>
  {/if}
</div>

<style>
  .controls {
    position: fixed;
    z-index: var(--z-hud);
    /* (At the right edge, under the dock, which ends above them; beside it on a window too short for both.) */
    right: 12px;
    bottom: 12px;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
  }
  /* The Layers popup over the readout (the scale bar sits beside it on phones). */
  .controls:has(.pop) {
    z-index: calc(var(--z-hud) + 1);
  }
  .ctl {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    padding: 0;
    color: var(--ink);
    background: var(--paper-solid);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    cursor: pointer;
  }
  .ctl:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .ctl:hover:not(:disabled) {
    background: var(--btn-hover);
  }
  .ctl.on {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .stack {
    display: flex;
    flex-direction: column;
    box-shadow: var(--shadow);
    border-radius: var(--radius);
  }
  .stack .ctl {
    box-shadow: none;
  }
  .stack .ctl:first-child {
    border-radius: var(--radius) var(--radius) 0 0;
    border-bottom-color: var(--line-faint);
  }
  .stack .ctl:last-child {
    border-radius: 0 0 var(--radius) var(--radius);
    border-top: none;
  }
  .layers-wrap {
    position: relative;
  }
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 0;
  }
  .pop {
    position: absolute;
    right: calc(100% + 8px);
    bottom: 0;
    z-index: 1;
    width: 270px;
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    background: var(--paper-solid);
    box-shadow: var(--shadow-lg);
    max-height: calc(100dvh - 130px);
    overflow-y: auto;
  }
  /* (Where it goes on a phone; elsewhere the popup hangs beside its button.) */
  .place {
    display: contents;
  }
  /* (The way back stays in view while a long page scrolls.) */
  .page-head {
    position: sticky;
    top: 0;
    z-index: 1;
    margin-top: -6px;
    padding-top: 6px;
    background: var(--paper-solid);
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .back {
    padding-left: 2px;
  }
  .page {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 2px 6px 6px;
  }
  .page > .ws-link {
    align-self: flex-start;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: calc(var(--tap) + 6px);
    padding: 2px 6px;
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .row:hover {
    background: var(--btn-hover);
  }
  /* (A row with settings: its words work the switch, their button stands before it.) */
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
  }
  .text {
    flex: 1;
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }
  .text .ws-muted {
    font-size: 11px;
  }

  :global([data-short]) .controls:not(.phone) {
    right: calc(var(--dock-w, 0px) + 12px);
  }
  .phone {
    right: 8px;
    bottom: calc(var(--tabbar-h, 0px) + var(--sheet-h, 0px) + 10px);
  }
  .phone .ctl {
    width: 44px;
    height: 44px;
  }
  /* Phones: over an open sheet, from under the top bar to the tab bar. The popup ends by its button
     while it fits above the sheet, and runs down over the sheet as far as it needs when it doesn't
     (the spacer after it, as tall as the sheet, gives way first). */
  .controls.phone:has(.pop) {
    z-index: var(--z-chip);
  }
  .phone .place {
    position: fixed;
    z-index: 1;
    top: calc(var(--top-h, 60px) + 12px);
    right: 60px;
    bottom: calc(var(--tabbar-h, 0px) + 10px);
    width: min(270px, calc(100vw - 80px));
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    pointer-events: none;
  }
  .phone .place::after {
    content: '';
    flex: 0 100000 var(--sheet-h, 0px);
  }
  .phone .pop {
    position: relative;
    right: auto;
    bottom: auto;
    flex: 0 1 auto;
    width: auto;
    min-height: 0;
    max-height: none;
    pointer-events: auto;
  }
</style>
