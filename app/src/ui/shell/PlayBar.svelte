<script lang="ts" module>
  /** Play's menus: the players (their view, second screen), fog (this place's fog and dark, line of
   * sight, hidden items), the weather, the grid (scale, diagonals, hexes), the table's extensions, and online
   * (account, hosting, seats). */
  export type PlayMenu = 'players' | 'vision' | 'weather' | 'grid' | 'ext' | 'online';
</script>

<script lang="ts">
  // Play's bar, top right under the section tabs (on a phone a row under the search box): a button
  // per menu and Stop playing. The menu picked opens in one slot under it (on a phone a sheet from
  // the bottom) and stays until its button is pressed again, its close button, Escape or another
  // menu. The slot's content stays mounted while it is shut (an extension's page isn't loaded again).
  import type { Snippet } from 'svelte';
  import Icon from '../Icon.svelte';
  import type { IconName } from '../icons';
  import { kbd, shell } from './layout.svelte';

  interface Props {
    menu: PlayMenu | null;
    onMenu: (m: PlayMenu | null) => void;
    /** The players' window is open (the Players button's dot). */
    playersOpen: boolean;
    /** The Online button (false: this site serves no rooms), and whether seats are connected (its dot). */
    online: boolean;
    seated: boolean;
    onStop: () => void;
    /** A question before work would be dropped. */
    ask?: Snippet;
    /** Settlement changes waiting for a remake: how many, and the one button that makes them. */
    waiting?: { n: number; run: () => void; busy?: boolean; title?: string } | null;
    /** The menus (told which is open; all of it kept while the slot is shut). */
    children: Snippet;
  }
  let { menu, onMenu, playersOpen, online, seated, onStop, ask, waiting = null, children }: Props = $props();

  const buttons = $derived<{ key: PlayMenu; icon: IconName; label: string; short: string; title: string; dot?: boolean }[]>([
    {
      key: 'players',
      icon: 'users',
      label: 'Players',
      short: 'Players',
      title: playersOpen ? "What the players see, their window (it is open)" : "What the players see, their window",
      dot: playersOpen,
    },
    { key: 'vision', icon: 'eye', label: 'Vision', short: 'Vision', title: "This place's fog and darkness, line of sight, hidden items in view" },
    { key: 'weather', icon: 'cloud', label: 'Weather', short: 'Weather', title: 'The weather on the map: by hand, or random for the place; the players see it' },
    { key: 'grid', icon: 'grid', label: 'Grid', short: 'Grid', title: "The grid's scale and diagonals, the hexes: shown, the players' view, their settings" },
    { key: 'ext', icon: 'puzzle', label: 'Extensions', short: 'Extensions', title: "The table's extensions" },
    ...(online
      ? [{ key: 'online' as const, icon: 'link' as const, label: 'Online', short: 'Online', title: seated ? 'Your account, hosting this world, the seated players (players are connected)' : 'Your account, hosting this world, the seated players', dot: seated }]
      : []),
  ]);
  const open = $derived(buttons.find((b) => b.key === menu) ?? null);

  // Wide screens: the open menu's left edge, for what floats beside it (the place bar).
  let slot: HTMLElement | undefined = $state();
  $effect(() => {
    void [open, shell.phone, shell.short];
    const measure = () => (shell.dockLeft = open && !shell.phone && slot ? slot.getBoundingClientRect().left : Infinity);
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      shell.dockLeft = Infinity;
    };
  });
  // Phones: the open menu's sheet, for PlayToolbar (which sets --sheet-h and sheetTop from it, so
  // the map's controls and readout sit over the sheet).
  let slotH = $state(0);
  $effect(() => {
    void slotH;
    const on = !!open && shell.phone;
    const measure = () => {
      const r = on && slot ? slot.getBoundingClientRect() : null;
      shell.playSheet = r && r.height > 0 ? { h: r.height, top: r.top } : { h: 0, top: Infinity };
    };
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      shell.playSheet = { h: 0, top: Infinity };
    };
  });
</script>

<div class="playbar" class:phone={shell.phone}>
  <div class="row ws-panel" role="toolbar" aria-label="Play">
    {#each buttons as b (b.key)}
      <button class="ws-btn quiet" aria-pressed={menu === b.key} title={menu === b.key ? `Close ${b.label}` : b.title} onclick={() => onMenu(menu === b.key ? null : b.key)}>
        <Icon name={b.icon} size={16} /><span class="word">{shell.phone ? b.short : b.label}</span>{#if b.dot}<i class="dot"></i>{/if}
      </button>
    {/each}
    <button class="ws-btn quiet" onclick={onStop} title="End the session: tokens and fog leave the players' window"><Icon name="stop" size={16} /><span class="word">{shell.phone ? 'Stop' : 'Stop playing'}</span></button>
  </div>
  {#if waiting && waiting.n > 0}
    <div class="waiting ws-panel" role="status">
      <span>{waiting.n} {waiting.n === 1 ? 'change waits' : 'changes wait'} for a remake</span>
      <button class="ws-btn primary" disabled={waiting.busy} onclick={waiting.run} title={waiting.title}><Icon name="rotate-cw" size={16} /> Remake the world</button>
    </div>
  {/if}
  {#if ask}<div class="ask">{@render ask()}</div>{/if}
  <section class="slot ws-panel" class:shut={!open} aria-label={open?.label ?? 'Play menu'} bind:this={slot} bind:offsetHeight={slotH}>
    <header>
      {#if open}<Icon name={open.icon} size={16} /><b>{open.label}</b>{/if}
      <button class="ws-icon-btn" onclick={() => onMenu(null)} aria-label="Close {open?.label ?? 'the menu'}" title={`Close${kbd(' (Esc)')}`}><Icon name="x" /></button>
    </header>
    <div class="body">{@render children()}</div>
  </section>
</div>

<style>
  .playbar {
    position: fixed;
    z-index: calc(var(--z-dock) + 1);
    top: calc(12px + var(--bar-h, 44px) + 8px);
    right: 12px;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    --menu-w: 352px;
    /* (Down to the map's controls, never over them.) */
    max-height: calc(100dvh - 12px - var(--bar-h, 44px) - 8px - var(--controls-h, 0px) - 24px);
    pointer-events: none;
  }
  .playbar > * {
    pointer-events: auto;
  }
  :global([data-short]) .playbar:not(.phone) {
    --menu-w: 312px;
  }
  .row {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 2px;
    width: max-content;
    max-width: calc(100vw - 24px);
    padding: 3px;
    background: var(--paper-solid);
    box-shadow: var(--shadow-lg);
  }
  .row > button {
    position: relative;
    gap: 5px;
    padding: 0 8px;
    white-space: nowrap;
  }
  /* (Over the quiet button's hover too, which a tap leaves behind on a phone.) */
  .row > button[aria-pressed='true'],
  .row > button[aria-pressed='true']:hover:not(:disabled) {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .word {
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 14ch;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--gold);
  }
  .waiting {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    width: var(--menu-w);
    max-width: calc(100vw - 24px);
    padding: 4px 4px 4px 10px;
    font-size: 12px;
  }
  .waiting span {
    flex: 1;
    min-width: 0;
  }
  .ask {
    flex: none;
    width: var(--menu-w);
    max-width: calc(100vw - 24px);
  }
  .slot {
    flex: 0 1 auto;
    min-height: 0;
    width: var(--menu-w);
    max-width: calc(100vw - 24px);
    display: flex;
    flex-direction: column;
    background: var(--paper-solid);
    box-shadow: var(--shadow-lg);
  }
  .slot.shut {
    display: none;
  }
  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 4px 4px 10px;
    border-bottom: 1px solid var(--line-faint);
  }
  header b {
    flex: 1;
    min-width: 0;
    font-size: 14px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 10px;
  }

  /* Phones: a row under the search box; a menu is a sheet rising from the bottom over the tools. */
  .playbar.phone {
    top: calc(max(8px, env(safe-area-inset-top)) + var(--top-h, 60px) + 8px);
    left: 8px;
    right: 8px;
    max-height: none;
    align-items: stretch;
    --menu-w: auto;
  }
  .phone .row {
    width: auto;
    max-width: none;
    flex-wrap: nowrap;
    justify-content: stretch;
  }
  .phone .row > button {
    flex: 1 1 0;
    min-width: 0;
    flex-direction: column;
    gap: 1px;
    padding: 2px 1px;
    font-size: 10px;
    line-height: 1.2;
    text-align: center;
  }
  .phone .row > button .dot {
    position: absolute;
    top: 4px;
    right: 6px;
  }
  .phone .word {
    max-width: 100%;
  }
  .phone .slot {
    position: fixed;
    left: 0;
    right: 0;
    bottom: var(--tabbar-h, 0px);
    max-width: none;
    max-height: 55dvh;
    border-radius: 12px 12px 0 0;
    border-left: none;
    border-right: none;
    border-bottom: none;
  }
</style>
