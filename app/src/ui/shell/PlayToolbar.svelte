<script lang="ts">
  // Play's tool bar, bottom centre of the map (on a phone across the screen over the tab bar),
  // with the tool in hand's options in a card over it. Each tool's tooltip says what it does, its
  // key and how to use it. The hex brush has no button: it is Fog's (the Fog button is lit for it).
  import type { Snippet } from 'svelte';
  import Icon from '../Icon.svelte';
  import { PLAY_BAR_TOOLS } from '../../play/tools';
  import type { Tool } from '../../play/controller';
  import { shell } from './layout.svelte';

  interface Props {
    /** The tool in hand. */
    tool: Tool;
    onTool: (t: Tool) => void;
    /** The tool's options card (it shows nothing when the tool has none). */
    options?: Snippet;
  }
  let { tool, onTool, options }: Props = $props();

  const lit = (k: Tool) => tool === k || (k === 'fog' && tool === 'hex');

  // Room it takes at the bottom: on a phone the map's controls and readout sit over it (as over a
  // sheet's strip), or over the play menu's sheet while one covers it; on wide screens only the
  // toasts move up. (This alone sets --sheet-h and sheetTop in Play.)
  let h = $state(0);
  let el: HTMLElement | undefined = $state();
  /** Phones: a play menu's sheet covers the bar (its options card hidden meanwhile). */
  const sheet = $derived(shell.phone && shell.playSheet.h > 0 ? shell.playSheet : null);
  $effect(() => {
    const root = document.documentElement.style;
    root.setProperty('--sheet-h', shell.phone ? `${sheet ? sheet.h : h}px` : '0px');
    root.setProperty('--tools-h', shell.phone ? '0px' : `${h}px`);
    const measure = () => (shell.sheetTop = sheet ? sheet.top : shell.phone && el ? el.getBoundingClientRect().top : Infinity);
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      root.setProperty('--sheet-h', '0px');
      root.setProperty('--tools-h', '0px');
      shell.sheetTop = Infinity;
    };
  });
</script>

<div class="playtools" class:phone={shell.phone} bind:clientHeight={h} bind:this={el}>
  {#if options && !sheet}{@render options()}{/if}
  <div class="bar ws-seg" role="toolbar" aria-label="Play tools">
    {#each PLAY_BAR_TOOLS as t (t.key)}
      <button class:on={lit(t.key)} aria-pressed={lit(t.key)} title="{t.label} ({t.kbd}{t.key === 'fog' ? ', hex brush H' : ''}): {t.hint}" aria-label={t.label} onclick={() => onTool(t.key)}>
        <Icon name={t.icon} size={18} /><span>{t.short}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .playtools {
    position: fixed;
    z-index: var(--z-dock);
    left: 50%;
    bottom: 12px;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: max-content;
    max-width: calc(100vw - 24px);
    pointer-events: none;
  }
  .playtools > :global(*) {
    pointer-events: auto;
  }
  .bar {
    background: var(--paper-solid);
    box-shadow: var(--shadow-lg);
    border-radius: var(--radius);
  }
  .bar > button {
    flex-direction: column;
    gap: 1px;
    min-width: 62px;
    padding: 4px 8px;
    font-size: 11px;
    line-height: 1.2;
    text-align: center;
  }

  /* Phones: across the screen over the tab bar. */
  .playtools.phone {
    left: 0;
    right: 0;
    bottom: var(--tabbar-h, 0px);
    transform: none;
    width: auto;
    max-width: none;
    padding-top: 6px;
  }
  .phone .bar {
    align-self: stretch;
    border-radius: 12px 12px 0 0;
    border-left: none;
    border-right: none;
    border-bottom: none;
  }
  .phone .bar > button {
    min-width: 0;
    padding: 4px 2px;
  }
</style>
