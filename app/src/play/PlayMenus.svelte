<script lang="ts">
  // Play's menus in the play bar's slot: Players (their view, the players' window), Vision (this
  // place's fog and dark, line of sight, hidden items), Grid (scale, diagonals, hexes and their settings), Extensions
  // (the table's extensions, the open one's pane under them) and Online (account, hosting, seats).
  // The extension's pane stays mounted, unseen, while another menu is open or the slot is shut, so
  // its page isn't loaded again. One that draws over the map runs unseen even when not opened, so
  // the players' throws show here.
  import type { PlayController } from './controller';
  import type { Hex } from '../render/hex';
  import type { PlayMenu } from '../ui/shell/PlayBar.svelte';
  import ExtList from './ext/ExtList.svelte';
  import ExtPane from './ext/ExtPane.svelte';
  import { hasOverlay, hasPanel } from './ext/host';
  import PlayersMenu from './menus/PlayersMenu.svelte';
  import VisionMenu from './menus/VisionMenu.svelte';
  import WeatherMenu from './menus/WeatherMenu.svelte';
  import GridMenu from './menus/GridMenu.svelte';
  import OnlineMenu from './menus/OnlineMenu.svelte';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
    menu: PlayMenu | null;
    /** The battlemap grid shown or not (the same switch as Layers). */
    grid: boolean;
    onGrid: (on: boolean) => void;
    /** The hex grid (shown or not, the world's settings): the same as Layers has. */
    hexes: { on: boolean; grid: Hex; set: boolean };
    onHexes: (on: boolean) => void;
    onHexGrid: (grid: Hex | null) => void;
    /** Go to a token (its place and floor, the view on it). */
    onGo: (id: string) => void;
  }
  let { play, version, menu, grid, onGrid, hexes, onHexes, onHexGrid, onGo }: Props = $props();

  const exts = $derived((void version, play.state.exts ?? []));
  /** By manifest address: whether the extension has a panel (missing: not read yet). */
  let panels = $state<Record<string, boolean>>({});
  /** By manifest address: whether it draws over the map. */
  let overlays = $state<Record<string, boolean>>({});
  $effect(() => {
    // (A manifest that could not be read is asked for again when the menu changes.)
    void menu;
    for (const e of exts) {
      if (e.url in panels) continue;
      void hasPanel(e).then((has) => {
        if (has !== null) panels = { ...panels, [e.url]: has };
      });
      void hasOverlay(e).then((has) => {
        if (has !== null) overlays = { ...overlays, [e.url]: has };
      });
    }
  });
  /** The table extension open (its pane, kept unseen behind the other menus). */
  let openExt = $state<string | null>(null);
  const extOpen = $derived(exts.find((e) => e.id === openExt && panels[e.url]) ?? null);
  /** The panes kept: the open one and every one drawing over the map. */
  const live = $derived(exts.filter((e) => panels[e.url] && (e.id === openExt || overlays[e.url])));
  $effect(() => {
    // (Removed from the table: adding it again doesn't open it by itself.)
    if (openExt && !exts.some((e) => e.id === openExt)) openExt = null;
  });
</script>

<div class="menus">
  {#if menu === 'ext'}<ExtList {play} {exts} {panels} open={extOpen?.id ?? null} onOpen={(id) => (openExt = id)} />{/if}
  {#each live as e (e.id)}<ExtPane {play} ext={e} hidden={menu !== 'ext' || e.id !== extOpen?.id} />{/each}
  {#if menu === 'players'}
    <PlayersMenu {play} {version} {onGo} />
  {:else if menu === 'vision'}
    <VisionMenu {play} {version} />
  {:else if menu === 'weather'}
    <WeatherMenu {play} {version} />
  {:else if menu === 'grid'}
    <GridMenu {play} {version} {grid} {onGrid} {hexes} {onHexes} {onHexGrid} />
  {:else if menu === 'online'}
    <OnlineMenu {play} {version} />
  {/if}
</div>

<style>
  .menus {
    display: flex;
    flex-direction: column;
    gap: 10px;
    color: var(--ink);
    font: 13px/1.4 var(--font);
  }
</style>
