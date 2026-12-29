<script lang="ts">
  // A town card's Districts tab: each district shown on the map, renamed, its label hidden; and a
  // new one, which Edit › Streets asks for a part of the town and a name. A town laid out by hand
  // lists the districts its blocks were put in.
  import type { PlanNow } from './TownLayout.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    town: PlanNow;
    /** District names by id (renames) and the ids whose labels are hidden. */
    names: Record<string, string>;
    hiddenIds: string[];
    onRename: (id: string, name: string) => void;
    onHide: (id: string, hide: boolean) => void;
    /** Show a district: on the map, or with Streets open its first patch picked. */
    onShow: (id: string, patch?: number) => void;
    /** Pick a block of a town laid out by hand, in Streets. */
    onBlock: (block: number) => void;
    onNew: () => void;
  }
  let { town, names, hiddenIds, onRename, onHide, onShow, onBlock, onNew }: Props = $props();

  const list = $derived((town.plan?.districts ?? []).filter((d) => d.patches.length > 0));
  /** By hand: each district with its blocks. */
  const byBlock = $derived.by(() => {
    const m = new Map<string, number[]>();
    for (const b of town.streets?.blocks ?? []) if (b.district) m.set(b.district, [...(m.get(b.district) ?? []), b.id]);
    return [...m].sort(([a], [b]) => a.localeCompare(b));
  });
  let renaming = $state<string | null>(null);
  let renameTo = $state('');
  const nameOf = (d: { id: string; name: string }) => names[d.id] ?? d.name;
  function save() {
    if (renaming !== null) onRename(renaming, renameTo.trim().slice(0, 80));
    renaming = null;
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Enter') save();
    else if (e.key === 'Escape') {
      e.preventDefault();
      renaming = null;
    }
  }
</script>

{#if town.plan}
  {#each list as d (d.id)}
    {@const off = hiddenIds.includes(d.id)}
    <div class="dist">
      {#if renaming === d.id}
        <!-- svelte-ignore a11y_autofocus -->
        <input class="ws-input ws-grow" type="text" maxlength="80" bind:value={renameTo} aria-label="District name" onkeydown={key} autofocus />
        <button class="ws-btn" onclick={save}>Save</button>
      {:else}
        <button class="ws-btn quiet ws-grow name" class:dim={off} title="Show it on the map" onclick={() => onShow(d.id, d.patches[0])}><span class="cut">{nameOf(d) || 'Unnamed'}<span class="ws-muted">{' · '}{d.kind}</span></span></button>
        <button class="ws-icon-btn" aria-label="Rename {nameOf(d)}" title="Rename" onclick={() => ((renaming = d.id), (renameTo = nameOf(d)))}><Icon name="pencil" size={16} /></button>
        <button class="ws-icon-btn" aria-label="{off ? 'Show' : 'Hide'} the name of {nameOf(d)} on the map" title={off ? 'Show its name on the map' : 'Hide its name from the map'} onclick={() => onHide(d.id, !off)}><Icon name={off ? 'eye-off' : 'eye'} size={16} /></button>
      {/if}
    </div>
  {:else}
    <div class="ws-muted">It has no districts.</div>
  {/each}
  {#if list.length}<button class="ws-btn new" disabled={town.busy} onclick={onNew} title="Opens Streets: click the area it takes, then name it"><Icon name="plus" size={16} /> New district</button>{/if}
{:else if town.streets}
  {#each byBlock as [d, blocks] (d)}
    <div class="dist"><button class="ws-btn quiet ws-grow name" title="Pick its first block in Streets" onclick={() => onBlock(blocks[0])}><span class="cut">{names[d] ?? d}<span class="ws-muted">{' · '}{blocks.length} {blocks.length === 1 ? 'block' : 'blocks'}</span></span></button></div>
  {:else}
    <div class="ws-muted">It has no districts yet.</div>
  {/each}
  <div class="ws-muted">To make or change one, open Streets and pick a block (the ground between streets).</div>
{:else}
  <div class="ws-muted" role="status">{town.note}</div>
{/if}

<style>
  .dist {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .name {
    justify-content: flex-start;
    padding: 0 4px;
    text-align: left;
  }
  .cut {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dim {
    opacity: 0.55;
  }
  .new {
    align-self: flex-start;
  }
</style>
