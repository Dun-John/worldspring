<script lang="ts" module>
  import type { IconName } from '../icons';

  export interface DockTab {
    key: string;
    label: string;
    icon?: IconName;
    /** A mark on the tab (sketching, a session live). */
    dot?: boolean;
    disabled?: boolean;
    title?: string;
    kbd?: string;
    /** What the tab is for, one line under the strip while it is open. */
    hint?: string;
    /** A mark after the label (↻: settings changed, not generated yet), with its own tooltip. */
    badge?: { text: string; title: string };
  }
</script>

<script lang="ts">
  // The open section's panel: on the right under the section tabs (it folds down to its header
  // and tool strip), or on a phone a sheet over the tab bar, dragged between its tool strip
  // (peek), half the screen and all of it. The body is told when only the strip shows.
  import type { Snippet } from 'svelte';
  import Icon from '../Icon.svelte';
  import { tabs as tabKeys } from '../roving';
  import { shell, type Snap } from './layout.svelte';

  interface Props {
    title: string;
    icon: IconName;
    tabs?: DockTab[];
    tab?: string;
    onTab?: (key: string) => void;
    onClose: () => void;
    /** Phones: the place card over a panel goes back to it ("Back to Edit"). */
    back?: { label: string; go: () => void };
    /** Buttons in the header (Stop playing). */
    actions?: Snippet;
    /** A question before work would be dropped, shown over the body. */
    ask?: Snippet;
    /** Settlement changes waiting for a remake: how many, and the one button that makes them. */
    waiting?: { n: number; run: () => void; busy?: boolean; title?: string } | null;
    /** Over the tabs, or in place of them (Edit's groups and tools, Play's tools), told when only the
     * strip shows: a folded dock with a strip shows it alone. */
    strip?: Snippet<[boolean]>;
    /** Phones: no header: the body has its own (the place card's), which the sheet is dragged by too
     * (`data-sheet-drag`), and scrolls itself. */
    bare?: boolean;
    children: Snippet<[boolean]>;
  }
  let { title, icon, tabs, tab, onTab, onClose, back, actions, ask, waiting = null, strip, bare = false, children }: Props = $props();

  const peek = $derived(shell.phone ? shell.snap === 'peek' : shell.collapsed);
  /** The tab strip shows: the body is the tab's panel. */
  const tabbed = $derived(!!tabs?.length && !(strip && peek));

  // Room the dock takes, for what is anchored beside it (the right edge on wide screens, the
  // bottom on phones; the sheet's height is read once it settles).
  let sheetH = $state(0);
  $effect(() => {
    const root = document.documentElement.style;
    if (shell.phone) {
      root.setProperty('--dock-w', '0px');
      root.setProperty('--sheet-h', `${sheetH}px`);
    } else {
      root.setProperty('--dock-w', shell.short ? '312px' : '352px');
      root.setProperty('--sheet-h', '0px');
    }
    return () => {
      root.setProperty('--dock-w', '0px');
      root.setProperty('--sheet-h', '0px');
    };
  });

  // Its edges, for the place bar (kept beside it, never under it).
  let el: HTMLElement | undefined = $state();
  $effect(() => {
    void [sheetH, shell.snap, shell.collapsed, shell.phone, shell.short];
    const measure = () => {
      const r = el?.getBoundingClientRect();
      shell.sheetTop = r && shell.phone ? r.top : Infinity;
      shell.dockLeft = r && !shell.phone ? r.left : Infinity;
    };
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      shell.sheetTop = shell.dockLeft = Infinity;
    };
  });

  // Phones: drag the handle (or the header) to change how far the sheet is up.
  const ORDER: Snap[] = ['peek', 'half', 'full'];
  let drag: { y: number; dy: number; id: number; handle: boolean } | null = $state(null);
  function down(e: PointerEvent) {
    if (!shell.phone || (e.target as HTMLElement).closest('button:not(.handle), input, select')) return;
    // (Where it was pressed: the capture below makes every later event the header's.)
    drag = { y: e.clientY, dy: 0, id: e.pointerId, handle: !!(e.target as HTMLElement).closest('.handle') };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  const bodyDown = (e: PointerEvent) => bare && (e.target as HTMLElement).closest('[data-sheet-drag]') && down(e);
  function move(e: PointerEvent) {
    if (drag && e.pointerId === drag.id) drag.dy = e.clientY - drag.y;
  }
  const step = () => (shell.snap = ORDER[(ORDER.indexOf(shell.snap) + 1) % ORDER.length]);
  function up(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const { dy, handle } = drag;
    drag = null;
    const i = ORDER.indexOf(shell.snap);
    // A tap on the handle steps the sheet up (from full, back to peek); a drag goes its way.
    if (Math.abs(dy) < 8) {
      if (handle) step();
      return;
    }
    const steps = Math.abs(dy) > 220 ? 2 : 1;
    shell.snap = ORDER[Math.max(0, Math.min(2, i + (dy < 0 ? steps : -steps)))];
  }
</script>

<aside
  class="dock"
  class:peek
  class:phone={shell.phone}
  class:bare
  data-snap={shell.snap}
  aria-label={title}
  bind:clientHeight={sheetH}
  bind:this={el}
  style:--handle-pad={bare ? '10px 0 6px' : '8px 0 2px'}
  style:transform={drag && shell.phone ? `translateY(${Math.max(-120, drag.dy)}px)` : undefined}
>
  <div class="top" role="presentation" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={() => (drag = null)}>
    {#if shell.phone}<!-- (Pressed by a key: a pointer's tap is the drag's, `up`.) --><button class="handle" onclick={(e) => e.detail === 0 && step()} aria-label="Show more or less of the panel"><span></span></button>{/if}
    {#if !bare}<header>
      {#if back}<button class="ws-btn quiet back" onclick={back.go} title="Back to {back.label}"><Icon name="chevron-left" size={16} />{back.label}</button>{/if}
      <Icon name={icon} />
      <b class="title wrap">{title}</b>
      {#if actions}{@render actions()}{/if}
      {#if !shell.phone}
        <button class="ws-icon-btn" onclick={() => (shell.collapsed = !shell.collapsed)} aria-label={peek ? 'Unfold' : 'Fold'} title={peek ? 'Unfold the panel' : 'Fold the panel down to its tools'}>
          <Icon name={peek ? 'chevron-down' : 'chevron-up'} />
        </button>
      {/if}
      <button class="ws-icon-btn" onclick={onClose} aria-label="Close {title}" title="Close"><Icon name="x" /></button>
    </header>{/if}
    {#if strip}{@render strip(peek)}{/if}
    {#if tabs?.length && tabbed}
      <div class="ws-strip pad" role="tablist" aria-label={title} use:tabKeys>
        {#each tabs as t (t.key)}
          <button
            role="tab"
            id="dock-tab-{t.key}"
            aria-controls="dock-tabpanel"
            aria-selected={tab === t.key}
            class:on={tab === t.key}
            disabled={t.disabled && tab !== t.key}
            title={t.title ?? (t.kbd ? `${t.label} (${t.kbd})` : t.label)}
            onclick={() => onTab?.(t.key)}
          >
            {#if t.icon}<Icon name={t.icon} size={16} />{/if}
            <span>{t.label}{#if t.badge}<span class="badge" title={t.badge.title}> {t.badge.text}</span>{/if}{#if t.dot}<i class="dot"></i>{/if}</span>
          </button>
        {/each}
      </div>
      {@const hint = tabs.find((t) => t.key === tab)?.hint}
      {#if hint && !peek}<div class="ws-hint sub">{hint}</div>{/if}
    {/if}
    {#if waiting && waiting.n > 0}
      <div class="waiting" role="status">
        <span>{waiting.n} {waiting.n === 1 ? 'change waits' : 'changes wait'} for a remake</span>
        <button class="ws-btn primary" disabled={waiting.busy} onclick={waiting.run} title={waiting.title}><Icon name="rotate-cw" size={16} /> Remake the world</button>
      </div>
    {/if}
  </div>
  {#if ask}<div class="ask">{@render ask()}</div>{/if}
  <div class="body" role={tabbed ? 'tabpanel' : 'presentation'} id={tabbed ? 'dock-tabpanel' : undefined} aria-labelledby={tabbed ? `dock-tab-${tab}` : undefined} onpointerdown={bodyDown} onpointermove={move} onpointerup={up} onpointercancel={() => (drag = null)}>
    {@render children(peek)}
  </div>
</aside>

<style>
  .dock {
    position: fixed;
    z-index: var(--z-dock);
    top: calc(12px + var(--bar-h, 44px) + 8px);
    right: 12px;
    width: 340px;
    /* (It ends above the map's buttons, which keep to the right edge as in Play.) */
    max-height: max(240px, calc(100dvh - 12px - var(--bar-h, 44px) - 8px - var(--controls-h, 0px) - 24px));
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    background: var(--panel-bg);
    border: 1px solid var(--panel-line);
    border-radius: var(--radius);
    box-shadow: var(--shadow-lg);
    color: var(--ink);
    font: 13px/1.45 var(--font);
  }
  .top {
    flex: none;
    border-bottom: 1px solid var(--line-faint);
  }
  header {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 6px 4px 10px;
  }
  .waiting {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 6px 6px 10px;
    font-size: 12px;
  }
  .waiting span {
    flex: 1;
    min-width: 0;
  }
  .title {
    flex: 1;
    min-width: 0;
    font-size: 15px;
    letter-spacing: 0.02em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .title.wrap {
    overflow: visible;
    text-overflow: clip;
    white-space: normal;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  .badge {
    color: var(--accent);
    font-weight: bold;
  }
  .sub {
    padding: 2px 10px 6px;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--gold);
  }
  .ask {
    flex: none;
    padding: 8px 8px 0;
  }
  .body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 10px;
    overscroll-behavior: contain;
  }
  /* A low window: it runs to the bottom, and the map's buttons stand beside it, folded or not
     (so they never jump, nor lie under it). */
  :global([data-low]) .dock:not(.phone) {
    max-height: calc(100dvh - 12px - var(--bar-h, 44px) - 8px - 12px);
  }
  :global(:root[data-low]:not([data-layout='phone']) [data-map-controls]) {
    right: calc(var(--dock-w, 0px) + 12px);
  }
  :global([data-short]) .dock:not(.phone) {
    width: 300px;
    max-height: calc(100dvh - 12px - var(--bar-h, 44px) - 8px - 12px);
  }
  /* A panel with its own foot (Places) scrolls inside, above it. */
  .body:has(> :global(.sites)) {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 0;
  }
  .bare .top {
    border-bottom: none;
  }
  .bare .body {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 0;
  }
  .dock.peek .body:empty,
  .dock.peek .body:has(> :global(.ws-folded)) {
    display: none;
  }

  /* Phones: a sheet over the tab bar. */
  .dock.phone {
    top: auto;
    left: 0;
    right: 0;
    bottom: var(--tabbar-h, 0px);
    width: auto;
    border-radius: 12px 12px 0 0;
    border-left: none;
    border-right: none;
    border-bottom: none;
    transition: transform 0.08s;
  }
  .dock.phone[data-snap='half'] {
    height: 50dvh;
    max-height: none;
  }
  .dock.phone[data-snap='full'] {
    height: calc(100dvh - var(--tabbar-h, 0px) - var(--top-h, 60px) - 12px);
    max-height: none;
  }
  .dock.phone[data-snap='peek'] {
    max-height: 40dvh;
  }
  .phone .top {
    touch-action: none;
  }
  .handle {
    display: flex;
    justify-content: center;
    width: 100%;
    padding: var(--handle-pad, 12px 0 8px);
    border: none;
    background: none;
    cursor: grab;
  }
  .handle span {
    width: 40px;
    height: 4px;
    border-radius: 2px;
    background: var(--line-soft);
  }
  .phone header {
    padding-top: 0;
  }
  .back {
    padding: 0 6px 0 2px;
    font-size: 12px;
  }
</style>
