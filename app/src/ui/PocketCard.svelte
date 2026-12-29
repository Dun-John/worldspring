<script lang="ts">
  // Edit › Rooms, down in a city's sewers: the "Sewer pocket" card for the section under the view: what lies in the
  // rock between the runs (kind, hidden door, a deep site below with its floors and theme), reroll, go to it.
  import type { PocketTools } from '../editor/tools/pockets.svelte';
  import { sentence } from './gazetteer';

  interface Props {
    pk: PocketTools;
    /** Only the title (the panel is folded down). */
    peek?: boolean;
    /** To the ways across (stairs and passages), if they can be put down here. */
    onLinks?: () => void;
  }

  let { pk, peek = false, onLinks }: Props = $props();
  const info = $derived(pk.info);
  const kind = $derived(info ? info.kinds.find((k) => k.key === info.kind) : undefined);
  const mine = $derived(info?.edit?.kind ?? 'auto');
  const themeName = (t: string) => t.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
</script>

<section class="card">
  <div class="ws-label">Sewer pocket</div>
  {#if !info}
    <div class="ws-hint">{pk.error || 'Looking…'}</div>
  {:else if !peek}
    <label class="ws-field">
      Kind
      <select class="ws-input" value={mine} onchange={(e) => pk.setKind(e.currentTarget.value)}>
        <option value="auto">Auto{!info.edit || info.edit.kind === 'auto' ? (info.kind === 'none' ? ' (none)' : ` (${info.name})`) : ''}</option>
        <option value="none">None</option>
        {#each info.kinds as k (k.key)}<option value={k.key}>{k.name.replace(/^./, (c) => c.toUpperCase())}</option>{/each}
      </select>
    </label>
    {#if info.kind !== 'none'}
      <label class="switch"><span class="ws-grow">Hidden</span><input type="checkbox" class="ws-switch" checked={!!info.hidden} onchange={(e) => pk.setHidden(e.currentTarget.checked)} title="A secret door in the tunnel wall, found by Perception" /></label>
      <label class="switch" class:off={!kind?.deep}>
        <span class="ws-grow">Deep site</span>
        <input type="checkbox" class="ws-switch" disabled={!kind?.deep} checked={!!info.deep} onchange={(e) => pk.setDeep(e.currentTarget.checked)} title={kind?.deep ? 'Stairs down to floors of their own' : 'This kind has no floors below'} />
      </label>
      {#if info.deep}
        <div class="ws-row">
          <label class="ws-field ws-grow">
            Floors
            <select class="ws-input" value={String(info.floors ?? 2)} onchange={(e) => pk.setFloors(+e.currentTarget.value)}>
              {#each [2, 3, 4] as n (n)}<option value={String(n)}>{n}</option>{/each}
            </select>
          </label>
          <label class="ws-field ws-grow">
            Theme
            <select class="ws-input" value={info.theme ?? ''} onchange={(e) => pk.setTheme(e.currentTarget.value)}>
              {#each kind?.themes ?? [] as t (t)}<option value={t}>{themeName(t)}</option>{/each}
            </select>
          </label>
        </div>
      {/if}
      <div class="ws-row wrap">
        <button class="ws-btn" onclick={() => pk.reroll()} title="Draw its shape and props anew">Reroll</button>
        <button class="ws-btn" onclick={() => pk.goTo()} disabled={!info.box} title="Centre the view on it">Go to pocket</button>
        {#if info.y}<button class="ws-btn" onclick={() => void pk.openDeep()} title="Go down into it: Rooms then designs it like any site">Open deep site</button>{/if}
      </div>
    {/if}
    {#each info.problems as p, i (i)}<div class="problem">! {sentence(p)}</div>{/each}
    <div class="ws-row wrap">
      {#if info.source === 'edited'}<button class="ws-btn quiet" onclick={() => pk.clear()} title="Puts back what the generator made here">As generated</button>{/if}
      {#if onLinks}<button class="ws-btn quiet" onclick={onLinks} title="Stairs, ladders and passages to another level or place below ground">Stairs &amp; passages</button>{/if}
    </div>
  {/if}
</section>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius);
    background: var(--sunk);
    font: 13px/1.4 var(--font);
    color: var(--ink);
  }
  .wrap {
    flex-wrap: wrap;
  }
  .switch {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    cursor: pointer;
  }
  .switch.off {
    opacity: 0.6;
    cursor: default;
  }
  .problem {
    color: var(--warn);
    font-size: 12px;
  }
</style>
