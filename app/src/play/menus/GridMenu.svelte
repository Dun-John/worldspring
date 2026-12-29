<script lang="ts">
  // Play's Grid menu, set once for a table: the battlemap grid's scale and how diagonals count, then
  // the hexes: shown on the map, the ones the players see (off, the grid, a crawl of the explored
  // ones), the ring of six, how many are explored, and the hex grid's settings (the world's).
  // (Exploring hexes, and revealing or hiding them all, is Fog's Hexes brush.)
  import type { HexMode, Measure } from '../state';
  import type { PlayController } from '../controller';
  import type { Hex } from '../../render/hex';
  import HexSettings from '../../ui/HexSettings.svelte';
  import { radios } from '../../ui/roving';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
    /** The battlemap grid shown on the map (the same switch as Layers). */
    grid: boolean;
    onGrid: (on: boolean) => void;
    /** The hex grid: shown on the map or not (the same switch as Layers), the world's settings. */
    hexes: { on: boolean; grid: Hex; set: boolean };
    onHexes: (on: boolean) => void;
    onHexGrid: (grid: Hex | null) => void;
  }
  let { play, version, grid, onGrid, hexes, onHexes, onHexGrid }: Props = $props();

  const v = $derived.by(() => {
    void version;
    return {
      grid: { ...play.state.grid },
      hexMode: play.state.hexMode,
      hexRing: play.state.hexRing,
      hexSeen: play.state.hexSeen.length,
      hexAll: play.state.hexAll,
    };
  });

  const MEASURES: [Measure, string][] = [
    ['chebyshev', 'Count as 1'],
    ['alternating', '1, then 2'],
    ['euclidean', 'Straight line'],
    ['manhattan', 'Across + along'],
  ];
  const HEX_MODES: [HexMode, string, string][] = [
    ['off', 'None', 'The players see no hexes'],
    ['grid', 'Every hex', 'The players see the whole hex grid'],
    ['crawl', 'Explored', 'The players see only the hexes they have explored (a hex crawl); the rest is washed over'],
  ];
  const explored = $derived(v.hexAll ? (v.hexSeen ? `Every hex explored but ${v.hexSeen} hidden again` : 'Every hex explored') : `${v.hexSeen} ${v.hexSeen === 1 ? 'hex' : 'hexes'} explored`);

  const value = (e: Event) => Number((e.target as HTMLInputElement).value) || 0;
  const checked = (e: Event) => (e.target as HTMLInputElement).checked;
</script>

<div class="ws-opts">
  <div class="ws-opt-head">Battlemap grid</div>
  <label class="ws-opt">
    <span class="ws-opt-text"><span>Show grid</span><span class="ws-opt-sub">Shows when zoomed in</span></span>
    <input type="checkbox" class="ws-switch" checked={grid} onchange={(e) => onGrid(checked(e))} />
  </label>
  <div class="ws-opt">
    <span class="ws-opt-text">One square is</span>
    <input class="ws-input num" type="number" min="0.1" step="0.5" aria-label="Distance across one square" value={v.grid.scale} onchange={(e) => value(e) > 0 && play.setGrid({ scale: value(e) })} />
    <input class="ws-input unit" size="3" aria-label="Unit" value={v.grid.unit} onchange={(e) => play.setGrid({ unit: (e.target as HTMLInputElement).value.trim() })} />
  </div>
  <div class="ws-opt">
    <span class="ws-opt-text">Diagonals</span>
    <select class="ws-input" aria-label="How diagonals count" value={v.grid.measure} onchange={(e) => play.setGrid({ measure: (e.target as HTMLSelectElement).value as Measure })}>
      {#each MEASURES as [m, label] (m)}<option value={m}>{label}</option>{/each}
    </select>
  </div>
  <div class="ws-opt-head">Hexes</div>
  <label class="ws-opt">
    <span class="ws-opt-text">Hexes on my map</span>
    <input type="checkbox" class="ws-switch" checked={hexes.on} onchange={(e) => onHexes(checked(e))} />
  </label>
  <div class="ws-opt">
    <span class="ws-opt-text"><span>Players see</span>{#if v.hexMode === 'crawl'}<span class="ws-opt-sub">Only the hexes they have explored</span>{/if}</span>
    <div class="ws-seg" role="radiogroup" use:radios={{ hold: true }} aria-label="The hexes the players see">
      {#each HEX_MODES as [m, label, title] (m)}<button role="radio" aria-checked={v.hexMode === m} class:on={v.hexMode === m} {title} onclick={() => play.setHexMode(m)}>{label}</button>{/each}
    </div>
  </div>
  {#if v.hexMode === 'crawl'}
    <label class="ws-opt" title="A PC entering a hex explores the hexes round it too">
      <span class="ws-opt-text"><span>Party reveals the ring of six</span><span class="ws-opt-sub">PCs explore the hex they enter</span></span>
      <input type="checkbox" class="ws-switch" checked={v.hexRing} onchange={(e) => play.setHexRing(checked(e))} />
    </label>
    <div class="ws-opt">
      <span class="ws-opt-text" title={explored}><span>{explored}</span><span class="ws-opt-sub">Fog's Hexes brush explores them, or reveals or hides them all</span></span>
    </div>
  {/if}
  <HexSettings {hexes} {onHexGrid} />
</div>

<style>
  .num {
    width: 64px;
  }
  .ws-opt > .unit.ws-input {
    width: 3.5em;
    padding: 0 2px;
    color: var(--ink-2);
    background: transparent;
    border-color: transparent;
  }
  .ws-opt > .unit.ws-input:hover,
  .ws-opt > .unit.ws-input:focus {
    border-color: var(--line-field);
    background: var(--field);
  }
</style>
