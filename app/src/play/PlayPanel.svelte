<script lang="ts">
  // Play (local table), the DM's side, under the dock's tool row: the Table tab (the tool in
  // hand, this location, the table's extensions and the open one's pane), the Players tab (their
  // view, the players' window, the online game) and the Setup tab (grid, line of sight,
  // extensions, reset). Folded down, the dock shows the tool row alone.
  import type { PlayController } from './controller';
  import type { PlayTab } from '../ui/shell/layout.svelte';
  import Icon from '../ui/Icon.svelte';
  import ExtPane from './ext/ExtPane.svelte';
  import { hasPanel } from './ext/host';
  import TableTab from './panel/TableTab.svelte';
  import PlayersTab from './panel/PlayersTab.svelte';
  import SetupTab from './panel/SetupTab.svelte';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
    tab: PlayTab;
    /** Only the tools (the panel is folded down). */
    peek?: boolean;
  }
  let { play, version, tab, peek = false }: Props = $props();

  const exts = $derived((void version, play.state.exts ?? []));
  /** By manifest address: whether the extension has a panel (missing: not read yet). */
  let panels = $state<Record<string, boolean>>({});
  $effect(() => {
    // (A manifest that could not be read is asked for again when the tab changes.)
    void tab;
    for (const e of exts) {
      if (e.url in panels) continue;
      void hasPanel(e).then((has) => has !== null && (panels = { ...panels, [e.url]: has }));
    }
  });
  const withPanel = $derived(exts.filter((e) => panels[e.url]));
  /** The table extension open (its pane on the Table tab; kept, unseen, on the other tabs and while
   * the panel is folded down, so its page isn't loaded again). */
  let openExt = $state<string | null>(null);
  const extOpen = $derived(withPanel.find((e) => e.id === openExt) ?? null);
  $effect(() => {
    // (Removed from the table: adding it again doesn't open it by itself.)
    if (openExt && !exts.some((e) => e.id === openExt)) openExt = null;
  });
</script>

<div class="play" class:ws-folded={peek}>
  {#if !peek && tab === 'table' && withPanel.length}
    <div class="exts" role="toolbar" aria-label="Extensions">
      {#each withPanel as e (e.id)}
        <button class="ws-btn" aria-pressed={openExt === e.id} onclick={() => (openExt = openExt === e.id ? null : e.id)} title={openExt === e.id ? `Close ${e.name}` : `Open ${e.name}`}>
          {#if e.icon}<img src={e.icon} alt="" width="16" height="16" />{:else}<Icon name="puzzle" size={16} />{/if}<span>{e.name}</span>
        </button>
      {/each}
    </div>
  {/if}
  {#if extOpen}<ExtPane {play} ext={extOpen} hidden={peek || tab !== 'table'} onClose={() => (openExt = null)} />{/if}
  {#if !peek}
    <div class="tab">
      {#if tab === 'table'}
        <TableTab {play} {version} />
      {:else if tab === 'players'}
        <PlayersTab {play} {version} />
      {:else}
        <SetupTab {play} {version} />
      {/if}
    </div>
  {/if}
</div>

<style>
  .play,
  .tab {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .play {
    color: var(--ink);
    font: 13px/1.4 var(--font);
  }
  .exts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .exts span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 14ch;
  }
</style>
