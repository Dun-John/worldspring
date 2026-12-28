<script lang="ts" module>
  import type { StreetPlan, TownPlan, TownRequest } from '../gen/protocol';

  /** A town's plan as its card shows it: the ward editor's or, laid out by hand, its street graph;
   * until it is read (or when it can't be), why. */
  export interface PlanNow {
    plan: TownPlan | null;
    streets: StreetPlan | null;
    note: string;
    /** A change is being made. */
    busy: boolean;
  }
</script>

<script lang="ts">
  // A town card's Layout tab, under how planned its streets are: its walls (on or off, how many
  // gates and towers), laying its streets out by hand or going back, and putting changes made in
  // Edit › Streets back as generated. The drawing itself is in Edit (`TownPanel`).
  import Icon from './Icon.svelte';

  interface Props {
    town: PlanNow;
    onChange: (req: TownRequest, what: string) => void;
    /** Open Edit › Town wall on it. */
    onWalls: () => void;
    onLayOut: () => void;
    /** Back to the generated streets (asked first). */
    onBack: () => void;
  }
  let { town, onChange, onWalls, onLayOut, onBack }: Props = $props();

  const plan = $derived(town.plan);
  const streets = $derived(town.streets);
  // (As the generator built them, when the plan says: gate towers apart.)
  const gates = $derived(plan?.walls.gates ?? plan?.corners.filter((c) => c.gate).length ?? 0);
  const towers = $derived(plan ? (plan.walls.towers ?? plan.corners.filter((c) => c.wall && !c.tower_removed).length + (plan.walls.by_hand?.towers_added.length ?? 0)) : 0);
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
</script>

<div class="part">
  <div class="ws-label">Walls</div>
  {#if plan}
    <label class="ws-switchrow">
      <span class="ws-grow">Town walls<span class="ws-muted"> · {plan.walls.built ? `${plural(gates, 'gate')}, ${plural(towers, 'tower')}` : 'none'}</span></span>
      <input type="checkbox" class="ws-switch" checked={plan.walls.built} disabled={town.busy} onchange={(e) => onChange({ walls: e.currentTarget.checked }, 'walls')} />
    </label>
    {#if plan.walls.built}<button class="ws-btn" onclick={onWalls}><Icon name="tower" size={16} /> Edit gates and towers</button>{/if}
  {:else if streets}
    <div class="ws-muted">{streets.walls.length ? `${plural(streets.walls.length, 'wall')} drawn by hand` : 'None drawn'}</div>
    <button class="ws-btn" onclick={onWalls}><Icon name="wall" size={16} /> {streets.walls.length ? 'Edit walls' : 'Draw a wall'}</button>
  {:else}
    <div class="ws-muted" role="status">{town.note}</div>
  {/if}
</div>
{#if plan || streets}
  <div class="part">
    <div class="ws-label">Streets by hand</div>
    {#if streets}
      <div class="ws-muted">Laid out by hand: {plural(streets.streets.length, 'street')}, {plural(streets.blocks.length, 'block')}</div>
      <button class="ws-btn" disabled={town.busy} onclick={onBack} title="Its streets as generated again"><Icon name="reset" size={16} /> Back to generated</button>
    {:else}
      <div class="ws-muted">Draw, split and move its streets one by one.</div>
      <button class="ws-btn" disabled={town.busy} onclick={onLayOut} title="Its streets as they are now, to change by hand"><Icon name="road" size={16} /> Lay out by hand</button>
    {/if}
  </div>
{/if}
{#if plan?.set_aside.length}<div class="aside">Set aside since the world changed: {plan.set_aside.join('; ')}.</div>{/if}
{#if plan?.edited}
  <details class="ws-group">
    <summary>Reset changes</summary>
    <div class="ws-group-body">
      <div class="resets">
        <button class="ws-btn" disabled={town.busy} onclick={() => onChange({ reset: 'corners' }, 'corners')} title="Corners as generated">Corners</button>
        <button class="ws-btn" disabled={town.busy} onclick={() => onChange({ reset: 'patches' }, 'wards')} title="Wards as generated">Wards</button>
        {#if plan.corners.some((c) => c.square_generated !== undefined)}<button class="ws-btn" disabled={town.busy} onclick={() => onChange({ reset: 'squares' }, 'squares')} title="Squares as generated">Squares</button>{/if}
        <button class="ws-btn" disabled={town.busy} onclick={() => onChange({ reset: 'all' }, 'all')} title="All as generated"><Icon name="reset" size={16} /> Everything</button>
      </div>
    </div>
  </details>
{/if}

<style>
  .part {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--line-faint);
  }
  .part .ws-switchrow {
    align-self: stretch;
    min-height: var(--tap);
  }
  .part:first-child {
    padding-top: 0;
    border-top: none;
  }
  .resets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .aside {
    color: var(--warn);
    font-size: 12px;
  }
</style>
