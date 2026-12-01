<script lang="ts">
  // Play's Settings menu, what is set once for a table: the grid's scale and how diagonals count,
  // line of sight, the table's extensions, and the session's reset.
  import type { Measure } from '../state';
  import type { PlayController } from '../controller';
  import Icon from '../../ui/Icon.svelte';
  import ExtList from '../ext/ExtList.svelte';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
  }
  let { play, version }: Props = $props();

  const v = $derived.by(() => {
    void version;
    return { los: play.state.los, grid: { ...play.state.grid }, exts: play.state.exts ?? [] };
  });

  const MEASURES: [Measure, string][] = [
    ['chebyshev', 'Diagonals count 1'],
    ['alternating', 'Diagonals 1, then 2'],
    ['euclidean', 'Straight line'],
    ['manhattan', 'Across + along'],
  ];
  let confirmReset = $state(false);

  const value = (e: Event) => Number((e.target as HTMLInputElement).value) || 0;
  const checked = (e: Event) => (e.target as HTMLInputElement).checked;
</script>

<section>
  <div class="ws-label">Grid</div>
  <div class="ws-row">
    <label class="ws-field">1 square =<input class="ws-input num" type="number" min="0.1" step="0.5" value={v.grid.scale} onchange={(e) => value(e) > 0 && play.setGrid({ scale: value(e) })} /></label>
    <label class="ws-field">Unit<input class="ws-input num" value={v.grid.unit} onchange={(e) => play.setGrid({ unit: (e.target as HTMLInputElement).value.trim() })} /></label>
    <label class="ws-field ws-grow">Diagonals
      <select class="ws-input" value={v.grid.measure} onchange={(e) => play.setGrid({ measure: (e.target as HTMLSelectElement).value as Measure })}>
        {#each MEASURES as [m, label] (m)}<option value={m}>{label}</option>{/each}
      </select>
    </label>
  </div>
</section>

<section>
  <label class="ws-switchrow"><Icon name="eye" size={16} /><span class="ws-grow">Line of sight<span class="sub">Players see what their tokens see, in every location</span></span><input type="checkbox" class="ws-switch" checked={v.los} onchange={(e) => play.dispatch({ t: 'settings', los: checked(e) })} /></label>
</section>

<ExtList {play} exts={v.exts} />

<section>
  <div class="ws-label">Session</div>
  <div class="ws-row">
    {#if confirmReset}
      <button class="ws-btn danger" onclick={() => ((confirmReset = false), play.resetSession())}>Clear every token, shape, fog and explored hex?</button>
      <button class="ws-btn quiet" onclick={() => (confirmReset = false)}>Cancel</button>
    {:else}
      <button class="ws-btn" onclick={() => (confirmReset = true)} title="Remove every token, shape, fog and explored hex for this world">Reset the session…</button>
    {/if}
  </div>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 6px;
    border-top: 1px solid var(--line-faint);
    padding-top: 8px;
  }
  section:first-child {
    border-top: none;
    padding-top: 0;
  }
  .ws-switchrow .sub {
    display: block;
    font-size: 11px;
    color: var(--ink-3);
    line-height: 1.25;
  }
  .num {
    width: 60px;
  }
</style>
