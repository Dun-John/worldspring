<script lang="ts">
  // The frame every Build tool's panel shares: what is being changed (Done, Remove), the tool's
  // strip, "Zoom in" while too far out, what the tool is mostly used for (`main`), its other options (a
  // "More options" fold, shut at first and as last left for this tool, the hint last in it; the hint
  // alone when there are none), what finishes a change (`finish`), and the place / start-over line.
  import type { Snippet } from 'svelte';
  import Icon from '../Icon.svelte';
  import { shell } from '../shell/layout.svelte';
  import QuickLine from './QuickLine.svelte';
  import type { QuickInfo } from '../BuildPanel.svelte';

  interface Props {
    /** The tool's name: its fold is remembered under it. */
    title: string;
    near: boolean;
    /** Only the strip (the panel is folded down). */
    peek?: boolean;
    /** What the tool does once close enough (the "Zoom in" line: "Zoom in closer to {zoomText}."; not while something is being changed: its options work from anywhere). */
    zoomText?: string;
    /** Too far out, it does nothing (the others still work, only less easily). */
    refuses?: boolean;
    onZoomIn: () => void;
    /** What is being changed (the line's words), else nothing is. */
    changing?: Snippet;
    onRemove?: () => void;
    onDone?: () => void;
    /** The tool's strip (shown folded down too). */
    children?: Snippet;
    /** Under the zoom line, folded down too. */
    always?: Snippet;
    hint?: Snippet;
    /** The hint while folded down. */
    peekHint?: Snippet;
    /** The options changed most, always in view. */
    main?: Snippet;
    more?: Snippet;
    /** Under the fold: what takes the change (Save changes). */
    finish?: Snippet;
    /** A start-over line (`startExtra` before its button). */
    startOver?: boolean;
    startExtra?: Snippet;
    onDrop?: () => void;
    quick?: QuickInfo;
    /** The place line's button, else none. */
    place?: string;
    onPlace?: () => void;
  }

  let { title, near, peek = false, zoomText = 'draw', refuses = false, onZoomIn, changing, onRemove, onDone, children, always, hint, peekHint, main, more, finish, startOver = false, startExtra, onDrop, quick, place, onPlace }: Props = $props();

  const key = $derived(`ws-fold:tool:${shell.toolNow() ?? title}`);
  function readOpen(k: string): boolean {
    try {
      const v = localStorage.getItem(k);
      return v === 'open';
    } catch {
      return false;
    }
  }
  let open = $derived(readOpen(key));
  function toggled(e: Event & { currentTarget: HTMLDetailsElement }) {
    open = e.currentTarget.open;
    try {
      localStorage.setItem(key, open ? 'open' : 'shut');
    } catch {
      // (No storage: it stays as it is for this visit.)
    }
  }
</script>

{#if changing}
  <div class="editing">
    <span class="ws-grow">{@render changing()}</span>
    {#if onRemove}<button class="ws-btn" onclick={onRemove} title="Delete it"><Icon name="trash" size={16} /> Delete</button>{/if}
    <button class="ws-btn" onclick={onDone}>Done</button>
  </div>
{/if}
{@render children?.()}
{#if !near && !changing}
  <div class="zoom">
    <span class="ws-grow">{refuses ? `Zoom in closer to ${zoomText}.` : `It is easier to ${zoomText} closer in.`}</span>
    <button class="ws-btn" onclick={onZoomIn}><Icon name="plus" size={16} /> Zoom in</button>
  </div>
{/if}
{@render always?.()}
{#if peek}
  {@render peekHint?.()}
  <!-- (Place stays in reach with the sheet down.) -->
  {#if place && quick && onPlace}<QuickLine {quick} action={place} {onPlace} />{/if}
{:else}
  {@render main?.()}
  {#if more}
    <details class="more" {open} ontoggle={toggled}>
      <summary>More options</summary>
      {@render more()}
      {@render hint?.()}
    </details>
  {:else}
    {@render hint?.()}
  {/if}
  {@render finish?.()}
  {#if startOver}
    <div class="ws-seg">
      {@render startExtra?.()}
      <button onclick={onDrop} disabled={!quick?.can && !quick?.text}>Start over</button>
    </div>
  {/if}
  {#if place && quick && onPlace}<QuickLine {quick} action={place} {onPlace} />{/if}
{/if}

<style>
  .editing,
  .zoom {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 4px 4px 8px;
    border-radius: var(--radius-sm);
    background: var(--tint);
  }
  .more {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .more > summary {
    cursor: pointer;
    font-size: 12px;
    color: var(--ink-2);
  }
</style>
