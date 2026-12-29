<script lang="ts">
  // The overland hex grid's settings (a fold, or bare on Layers' own page for them): size, tops, line, opacity, colour, numbers and the
  // offset. They are the world's, so they change as edits (Layers, Play's Grid menu).
  import { HEX_OFFSET_MI, HEX_OPACITY, HEX_SIZE_MI, HEX_WIDTH_PX, type Hex } from '../render/hex';
  import { radios } from './roving';

  interface Props {
    /** The world's hex grid, and whether it was ever set. */
    hexes: { grid: Hex; set: boolean };
    /** The world's hex grid changed (null: back to the default). */
    onHexGrid: (grid: Hex | null) => void;
    /** Folded away under their name, else shown as they are. */
    fold?: boolean;
  }
  let { hexes, onHexGrid, fold = true }: Props = $props();

  let hexOpen = $state(false);
  /** A slider's value while it is dragged (changed in the edits when let go: one undo step). */
  let live = $state<Partial<Hex>>({});
  const hg = $derived({ ...hexes.grid, ...live });
  function commit(patch: Partial<Hex>) {
    live = {};
    const next = { ...hexes.grid, ...patch };
    if (Object.keys(patch).some((k) => next[k as keyof Hex] !== hexes.grid[k as keyof Hex])) onHexGrid(next);
  }
  /** A number field's value, or the old one when it doesn't read as one. */
  function num(el: HTMLInputElement, old: number, lo: number, hi: number): number {
    const v = Number(el.value);
    const out = Number.isFinite(v) && el.value.trim() !== '' ? Math.min(hi, Math.max(lo, Math.round(v * 100) / 100)) : old;
    el.value = String(out);
    return out;
  }
</script>

{#snippet body()}
  <div class="two">
    <label class="ws-field"
      >Size (mi across)
      <input class="ws-input" type="number" min={HEX_SIZE_MI[0]} max={HEX_SIZE_MI[1]} step="0.5" value={hg.size_mi} onchange={(e) => commit({ size_mi: num(e.currentTarget, hg.size_mi, HEX_SIZE_MI[0], HEX_SIZE_MI[1]) })} />
    </label>
    <label class="ws-field colour">
      Colour
      <input type="color" value={hg.color} onchange={(e) => commit({ color: e.currentTarget.value })} />
    </label>
  </div>
  <label class="slider">
    <span>Opacity</span><output>{Math.round(hg.opacity * 100)}%</output>
    <input type="range" min={HEX_OPACITY[0]} max={HEX_OPACITY[1]} step="0.05" value={hg.opacity} oninput={(e) => (live = { ...live, opacity: Number(e.currentTarget.value) })} onchange={(e) => commit({ opacity: Number(e.currentTarget.value) })} />
  </label>
  <div class="two">
    <div class="ws-field">
      Tops
      <div class="ws-seg" role="radiogroup" use:radios={{ hold: true }} aria-label="Tops">
        <button role="radio" aria-checked={hg.flat} onclick={() => commit({ flat: true })}>Flat</button>
        <button role="radio" aria-checked={!hg.flat} onclick={() => commit({ flat: false })}>Pointy</button>
      </div>
    </div>
    <label class="ws-field">
      Hex numbers
      <input type="checkbox" class="ws-switch" checked={hg.numbers} onchange={(e) => commit({ numbers: e.currentTarget.checked })} />
    </label>
  </div>
  <label class="slider">
    <span>Line width</span><output>{hg.width} px</output>
    <input type="range" min={HEX_WIDTH_PX[0]} max={HEX_WIDTH_PX[1]} step="0.5" value={hg.width} oninput={(e) => (live = { ...live, width: Number(e.currentTarget.value) })} onchange={(e) => commit({ width: Number(e.currentTarget.value) })} />
  </label>
  <div class="two">
    <label class="ws-field"
      >Move right (mi)
      <input class="ws-input" type="number" min={-HEX_OFFSET_MI} max={HEX_OFFSET_MI} step="0.1" value={hg.ox_mi} onchange={(e) => commit({ ox_mi: num(e.currentTarget, hg.ox_mi, -HEX_OFFSET_MI, HEX_OFFSET_MI) })} />
    </label>
    <label class="ws-field"
      >Move down (mi)
      <input class="ws-input" type="number" min={-HEX_OFFSET_MI} max={HEX_OFFSET_MI} step="0.1" value={hg.oy_mi} onchange={(e) => commit({ oy_mi: num(e.currentTarget, hg.oy_mi, -HEX_OFFSET_MI, HEX_OFFSET_MI) })} />
    </label>
  </div>
  <span class="ws-muted">Numbers show once hexes are big enough on screen. The grid is saved with the world; changing it keeps the hexes explored in play by number.</span>
  <button class="ws-btn quiet" disabled={!hexes.set} onclick={() => onHexGrid(null)} title="Puts the size, look and offset back to their starting values">Defaults</button>
{/snippet}

{#if fold}
  <details class="ws-group" bind:open={hexOpen}>
    <summary>Hex grid settings</summary>
    <div class="ws-group-body">{@render body()}</div>
  </details>
{:else}
  <div class="bare">{@render body()}</div>
{/if}

<style>
  .bare {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    align-items: end;
  }
  .two .ws-input {
    width: 100%;
  }
  .colour input {
    width: 100%;
    height: calc(var(--tap) - 2px);
    padding: 3px;
    background: var(--field);
    box-shadow: inset 0 0 0 1px var(--panel-line);
    border: 1px solid var(--line-field);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .slider {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    font-size: 12px;
    color: var(--ink-2);
  }
  .slider output {
    font: 11px var(--mono);
  }
  .slider input {
    grid-column: 1 / 3;
    width: 100%;
    margin: 0;
  }
</style>
