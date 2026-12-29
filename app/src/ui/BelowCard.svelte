<script lang="ts">
  // On a building's card: the sites underground reached from its cellar (go down, stairs or a
  // trapdoor, delete) and Add below, with the kinds it can take or why it takes none.
  import { untrack } from 'svelte';
  import { BELOW_KINDS, type Below } from '../editor/tools/beneath';
  import { kindIcon } from './gazetteer';
  import { radios } from './roving';
  import Icon from './Icon.svelte';

  let { host, self, at, hostName, onHost, gone, refused: ruined, askFirst, sites, check, onAdd, onDown, onWay, onRemove, play = false }: Below & { play?: boolean } = $props();

  let adding = $state(false);
  /** Why nothing can go beneath it (undefined: not asked yet). */
  let why = $state<string | null | undefined>(undefined);
  let busy = $state(false);
  /** The site whose Delete was pressed once. */
  let sure = $state<string | null>(null);

  $effect(() => {
    void host;
    adding = false;
    why = undefined;
    sure = null;
  });
  // (Asked anew as the changes made do: the keep may be put back whole.)
  $effect(() => {
    void check;
    untrack(() => askFirst && !play && !gone && void ask());
  });

  async function ask() {
    const asked = host;
    const w = await check();
    if (asked === host) why = w;
  }
  const refused = $derived(ruined ?? (askFirst && why ? why : null));

  /** The building's name, on the card of a site beneath it (null: not known, or not named). */
  let asked = $state<string | null>(null);
  $effect(() => {
    const b = host;
    asked = null;
    if (self && !at && !gone) void hostName().then((n) => b === host && (asked = n));
  });

  const label = (k: string) => k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  /** One of each kind in a building. */
  const free = $derived(BELOW_KINDS.filter((k) => !sites.some((s) => s.under === k)));

  async function open() {
    adding = !adding;
    if (!adding) return;
    why = undefined;
    await ask();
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
    {#if gone}
      <span class="grow muted">{self ? 'Its building is deleted: the way down opens on the ground.' : 'This building is deleted: what was beneath it opens on the ground.'}</span>
    {:else if self}
      <span class="grow">Beneath <button class="link" onclick={onHost} title="Show the building">{at ?? asked ?? 'a building'}</button></span>
    {:else}
      <span class="ws-label grow">Below this building</span>
    {/if}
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
      {#if !play && !(gone && s.id === self)}
        <div class="line">
          {#if gone}
            <span class="grow"></span>
          {:else}
            <div class="ws-seg grow" role="radiogroup" use:radios={{ hold: true }} aria-label="Way down to {s.name}">
              <button role="radio" aria-checked={s.way === 'stairs'} class:on={s.way === 'stairs'} onclick={() => s.way !== 'stairs' && onWay(s.id, 'stairs')}>Stairs</button>
              <button role="radio" aria-checked={s.way === 'trapdoor'} class:on={s.way === 'trapdoor'} onclick={() => s.way !== 'trapdoor' && onWay(s.id, 'trapdoor')}>Trapdoor</button>
            </div>
          {/if}
          <!-- (The site's own card has Delete already.) -->
          {#if s.id !== self}<button class="ws-btn" class:quiet={sure !== s.id} class:danger={sure === s.id} onclick={() => (sure === s.id ? ((sure = null), onRemove(s.id)) : (sure = s.id))} onblur={() => (sure = null)} title="Delete it (Undo brings it back)"
            ><Icon name="trash" size={16} /> {sure === s.id ? 'Delete it?' : 'Delete'}</button
          >{/if}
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
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-weight: 600;
    text-align: left;
    text-decoration: underline;
    cursor: pointer;
  }
  .name {
    overflow-wrap: anywhere;
  }
  .muted {
    color: var(--ink-3);
    font-size: 12px;
  }
</style>
