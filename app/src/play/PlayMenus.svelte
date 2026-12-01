<script lang="ts">
  // Play's menus in the play bar's slot: Players (their view, the players' window, the online
  // game), This place (its fog and dark, hidden caves), Settings (grid, line of sight, extensions,
  // reset) and the table's extensions with a panel (the open one's pane; with several, their names
  // over it to switch). The extension's pane stays mounted, unseen, while another menu is open or
  // the slot is shut, so its page isn't loaded again.
  import type { PlayController } from './controller';
  import type { PlayMenu } from '../ui/shell/PlayBar.svelte';
  import Icon from '../ui/Icon.svelte';
  import ExtPane from './ext/ExtPane.svelte';
  import { hasPanel } from './ext/host';
  import PlayersMenu from './menus/PlayersMenu.svelte';
  import PlaceMenu from './menus/PlaceMenu.svelte';
  import SettingsMenu from './menus/SettingsMenu.svelte';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
    menu: PlayMenu | null;
    onClose: () => void;
    /** The table's extensions with a panel (the play bar's Extensions button); `settled` once
     * every manifest has been read (or failed to be), so an empty list before then isn't final. */
    onExts: (exts: { id: string; name: string }[], settled: boolean) => void;
  }
  let { play, version, menu, onClose, onExts }: Props = $props();

  const exts = $derived((void version, play.state.exts ?? []));
  /** By manifest address: whether the extension has a panel (missing: not read yet). */
  let panels = $state<Record<string, boolean>>({});
  /** Manifest addresses asked at least once (read or not). */
  let answered = $state<Record<string, true>>({});
  $effect(() => {
    // (A manifest that could not be read is asked for again when the menu changes.)
    void menu;
    for (const e of exts) {
      if (e.url in panels) continue;
      void hasPanel(e).then((has) => {
        if (has !== null) panels = { ...panels, [e.url]: has };
        if (!answered[e.url]) answered = { ...answered, [e.url]: true };
      });
    }
  });
  const withPanel = $derived(exts.filter((e) => panels[e.url]));
  const settled = $derived(exts.every((e) => answered[e.url]));
  $effect(() => onExts(withPanel.map((e) => ({ id: e.id, name: e.name })), settled));
  /** The table extension open (its pane, kept unseen behind the other menus). */
  let openExt = $state<string | null>(null);
  const extOpen = $derived(withPanel.find((e) => e.id === openExt) ?? null);
  $effect(() => {
    // (Removed from the table: adding it again doesn't open it by itself.)
    if (openExt && !exts.some((e) => e.id === openExt)) openExt = null;
  });
  $effect(() => {
    // (The Extensions menu opens on the one last open, else the first.)
    if (menu === 'ext' && !extOpen && withPanel.length) openExt = withPanel[0].id;
  });
</script>

<div class="menus">
  {#if menu === 'ext' && withPanel.length > 1}
    <div class="ws-seg exts" role="tablist" aria-label="Extensions">
      {#each withPanel as e (e.id)}
        <button role="tab" aria-selected={openExt === e.id} class:on={openExt === e.id} onclick={() => (openExt = e.id)} title={e.name}>
          {#if e.icon}<img src={e.icon} alt="" width="16" height="16" />{:else}<Icon name="puzzle" size={16} />{/if}<span>{e.name}</span>
        </button>
      {/each}
    </div>
  {/if}
  {#if extOpen}<ExtPane {play} ext={extOpen} hidden={menu !== 'ext'} onClose={() => ((openExt = null), menu === 'ext' && onClose())} />{/if}
  {#if menu === 'players'}
    <PlayersMenu {play} {version} />
  {:else if menu === 'place'}
    <PlaceMenu {play} {version} />
  {:else if menu === 'settings'}
    <SettingsMenu {play} {version} />
  {/if}
</div>

<style>
  .menus {
    display: flex;
    flex-direction: column;
    gap: 8px;
    color: var(--ink);
    font: 13px/1.4 var(--font);
  }
  .exts span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
