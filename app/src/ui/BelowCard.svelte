<script lang="ts">
  // On a building's card: the sites underground reached from its cellar (go down, stairs or a
  // trapdoor, take away) and Add below, with the kinds it can take or why it takes none.
  import { BELOW_KINDS, type Below } from '../editor/tools/beneath';
  import { kindIcon } from './gazetteer';
  import Icon from './Icon.svelte';

  let { host, self, gone, refused, sites, check, onAdd, onDown, onWay, onRemove, play = false }: Below & { play?: boolean } = $props();

  let adding = $state(false);
  /** Why nothing can go beneath it (undefined: not asked yet). */
  let why = $state<string | null | undefined>(undefined);
  let busy = $state(false);
  /** The site whose Remove was pressed once. */
  let sure = $state<string | null>(null);

  $effect(() => {
    void host;
    adding = false;
    why = undefined;
    sure = null;
  });

  const label = (k: string) => k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  /** One of each kind in a building. */
  const free = $derived(BELOW_KINDS.filter((k) => !sites.some((s) => s.under === k)));

  async function open() {
    adding = !adding;
    if (!adding) return;
    const asked = host;
    why = undefined;
    const w = await check();
    if (asked === host) why = w;
  }

  async function add(k: string) {
    busy = true;
    try {
      await onAdd(k);
      adding = false;
    } finally {
      busy = false;
    }
  }
</script>

<div class="below">
  <div class="line">
    <span class="ws-label grow">{gone ? 'Its building is gone' : 'Below this building'}</span>
    {#if !play && !gone && free.length}<button class="ws-chip" disabled={!!refused} aria-expanded={adding} onclick={open} title={refused ?? 'A site underground, reached from its cellar'}><Icon name={adding ? 'x' : 'plus'} size={12} /> {adding ? 'Cancel' : 'Add below'}</button>{/if}
  </div>
  {#if refused && !play && !gone}<div class="muted">{refused}</div>{/if}
  {#if adding && !play && !gone && !refused}
    {#if why === undefined}
      <div class="muted">Looking at its cellar…</div>
    {:else if why}
      <div class="muted" role="status">{why}</div>
    {:else}
      <div class="kinds">
        {#each free as k (k)}<button class="ws-chip" disabled={busy} onclick={() => add(k)}><Icon name={kindIcon(k)} size={12} /> {label(k)}</button>{/each}
      </div>
    {/if}
  {/if}
  {#each sites as s (s.id)}
    <div class="site">
      <div class="line">
        <Icon name={kindIcon(s.under)} size={14} />
        <span class="grow name"><b>{s.name}</b> <span class="muted">{label(s.under)}</span></span>
        {#if s.id !== self}<button class="ws-btn" onclick={() => onDown(s.id)} title="Into {s.name}"><Icon name="stairs" size={16} /> Go down</button>{/if}
      </div>
      {#if !play}
        <div class="line">
          {#if gone}
            <span class="grow"></span>
          {:else}
            <div class="ws-seg grow" role="group" aria-label="Way down to {s.name}">
              <button aria-pressed={s.way === 'stairs'} onclick={() => s.way !== 'stairs' && onWay(s.id, 'stairs')}>Stairs</button>
              <button aria-pressed={s.way === 'trapdoor'} onclick={() => s.way !== 'trapdoor' && onWay(s.id, 'trapdoor')}>Trapdoor</button>
            </div>
          {/if}
          <button class="ws-btn" class:quiet={sure !== s.id} class:danger={sure === s.id} onclick={() => (sure === s.id ? ((sure = null), onRemove(s.id)) : (sure = s.id))} onblur={() => (sure = null)} title="Take it away (Undo brings it back)"
            ><Icon name="trash" size={16} /> {sure === s.id ? 'Remove it?' : 'Remove'}</button
          >
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  .below,
  .site {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .below {
    padding-top: 6px;
    border-top: 1px solid var(--line-faint);
  }
  .line {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .kinds {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .name {
    overflow-wrap: anywhere;
  }
  .muted {
    color: var(--ink-3);
    font-size: 12px;
  }
</style>
