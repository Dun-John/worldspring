<script lang="ts">
  // The players' window: the map as the DM shares it (no DM-only things, no notes), with the
  // tokens, fog, rulers and pings of play mode. Drag and zoom freely unless the DM holds the
  // view; right-click (or Alt-click) to ping; F for full screen.
  import { onMount } from 'svelte';
  import type { WorldFile } from '../gen/protocol';
  import { MapView } from '../render/MapView';
  import { linked } from '../world/library';
  import { GEN_VERSION, readLink, sameWorld } from '../world/world';
  import { PlayController } from './controller';
  import { joinUi, refusalText } from './joinroom';
  import type { ExtRef } from './state';
  import Icon from '../ui/Icon.svelte';
  import ExtPane from './ext/ExtPane.svelte';
  import { loadManifest } from './ext/host';

  /** The dialog asking for a name (first time in a room), and what the room said if it refused. */
  let nameAsk = $state<{ value: string; resolve: (n: string | null) => void } | null>(null);
  let refusal = $state('');
  joinUi.askName = (prefill) => new Promise((resolve) => (nameAsk = { value: prefill, resolve }));
  joinUi.refused = (reason) => {
    refusal = refusalText(reason);
    status = '';
    hint = false;
  };
  function giveName(e: Event) {
    e.preventDefault();
    const a = nameAsk;
    const n = a?.value.trim();
    if (!a || !n) return;
    nameAsk = null;
    a.resolve(n);
  }

  const view = new MapView('player');
  const play = new PlayController(view, 'player');
  if (import.meta.env.DEV) Object.assign(window, { __map: view, __play: play });

  // The table extensions the GM enabled: a button for each with a panel, opening it in a pane.
  let exts = $state<ExtRef[]>([]);
  /** By manifest address: whether it has a panel (missing: not read yet). */
  let panels = $state<Record<string, boolean>>({});
  let openExt = $state<string | null>(null);
  const extOpen = $derived(exts.find((e) => e.id === openExt && panels[e.url]) ?? null);
  const withPanel = $derived(exts.filter((e) => panels[e.url]));
  function syncExts() {
    exts = play.state.exts ?? [];
    for (const e of exts) {
      if (e.url in panels) continue;
      loadManifest(e.url).then(
        (m) => (panels = { ...panels, [e.url]: !!m.panel && m.id === e.id }),
        () => (panels = { ...panels, [e.url]: false }),
      );
    }
  }
  play.extListeners.add((e) => {
    if (e.t === 'state' || (e.t === 'op' && (e.op.t === 'exts' || e.op.t === 'reset'))) syncExts();
  });
  /** An extension's notice, shown a few seconds. */
  let notice = $state('');
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  play.onNotify = (t) => {
    notice = t;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = ''), 4000);
  };
  let container: HTMLDivElement;
  let status = $state('Waiting for the DM’s window…');
  let hint = $state(true);
  /** The full-screen button shows while the pointer moves (touch screens have no F key). */
  let chrome = $state(true);
  let chromeTimer: ReturnType<typeof setTimeout> | undefined;
  function wake() {
    chrome = true;
    clearTimeout(chromeTimer);
    chromeTimer = setTimeout(() => (chrome = false), 3000);
  }
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  /** The world shown (or being drawn). */
  let shown: WorldFile | null = null;
  let queue: Promise<void> = Promise.resolve();

  /** Show a world: drawn anew if it is another one, else only its edits. */
  async function show(w: WorldFile) {
    if (shown && sameWorld(w, shown) && JSON.stringify(w.sketch ?? null) === JSON.stringify(shown.sketch ?? null)) {
      shown = w;
      view.setEdits(w.edits ?? {});
      return;
    }
    shown = w;
    status = 'Drawing the world…';
    await view.loadWorld(w);
    view.setPlaces(play.dmPlaces);
    status = '';
  }

  play.onWorld = (w) => (queue = queue.then(() => show(w)));
  play.onEdits = (w) => {
    shown = w;
    view.setEdits(w.edits ?? {});
  };

  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  }

  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'f' || e.key === 'F') fullscreen();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    wake();
    const t = setTimeout(() => (hint = false), 8000);
    (async () => {
      await view.mount(container);
      view.setPlaces(false);
      play.connect();
      // No DM window answering: show the world from the link.
      setTimeout(async () => {
        const w = (await readLink(location, linked)).world;
        // (A link from another generator is shown on this one.)
        if (!shown && w) void play.onWorld({ ...w, gen_version: GEN_VERSION });
      }, 1500);
    })();
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      clearTimeout(t);
      clearTimeout(chromeTimer);
      view.gen.dispose();
    };
  });
</script>

<div class="map" bind:this={container}></div>
{#if nameAsk}
  <form class="ask" onsubmit={giveName}>
    <label for="player-name">Your name at the table</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input id="player-name" class="ws-input" maxlength="32" autocomplete="nickname" autofocus bind:value={nameAsk.value} />
    <button class="ws-btn primary" type="submit" disabled={!nameAsk.value.trim()}>Join</button>
  </form>
{:else if refusal}
  <div class="status refusal" role="alert">{refusal}</div>
{:else if status}
  <div class="status">{status}</div>
{/if}
{#if hint}
  <div class="hint">{touch ? 'Tap ⛶ for full screen' : 'Right-click to ping · F: full screen'}</div>
{/if}
{#if withPanel.length}
  <div class="exts" role="toolbar" aria-label="Extensions">
    {#each withPanel as e (e.id)}
      <button class="ws-btn" aria-pressed={openExt === e.id} onclick={() => (openExt = openExt === e.id ? null : e.id)} title={e.name}>
        {#if e.icon}<img src={e.icon} alt="" width="16" height="16" />{:else}<Icon name="puzzle" size={16} />{/if}<span>{e.name}</span>
      </button>
    {/each}
  </div>
{/if}
{#if extOpen}
  <div class="extpane"><ExtPane {play} ext={extOpen} onClose={() => (openExt = null)} /></div>
{/if}
{#if notice}<div class="notice" role="status">{notice}</div>{/if}
{#if chrome}
  <button class="full" onclick={fullscreen} aria-label="Full screen" title="Full screen (F)">⛶</button>
{/if}

<style>
  .map {
    position: fixed;
    inset: 0;
  }
  .status,
  .hint {
    position: fixed;
    left: 50%;
    transform: translateX(-50%);
    background: rgba(243, 236, 216, 0.94);
    border: 1px solid #3a322a;
    border-radius: 4px;
    padding: 6px 12px;
    color: #2b241d;
    font: 15px/1.4 Georgia, 'Times New Roman', serif;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
  }
  .status {
    top: 40%;
  }
  .refusal {
    max-width: min(420px, 90vw);
    text-align: center;
  }
  .ask {
    position: fixed;
    top: 36%;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(320px, 90vw);
    padding: 14px;
    background: rgba(243, 236, 216, 0.97);
    border: 1px solid #3a322a;
    border-radius: 6px;
    color: #2b241d;
    font: 15px/1.4 Georgia, 'Times New Roman', serif;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
  }
  .full {
    position: fixed;
    top: max(12px, env(safe-area-inset-top));
    right: 12px;
    width: 44px;
    height: 44px;
    font-size: 22px;
    line-height: 1;
    color: #2b241d;
    background: rgba(243, 236, 216, 0.94);
    border: 1px solid #3a322a;
    border-radius: 6px;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
    cursor: pointer;
  }
  .exts {
    position: fixed;
    top: max(12px, env(safe-area-inset-top));
    left: 12px;
    right: 68px;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .exts .ws-btn {
    gap: 4px;
    background: rgba(243, 236, 216, 0.94);
  }
  .extpane {
    position: fixed;
    top: calc(max(12px, env(safe-area-inset-top)) + 44px);
    left: 12px;
    width: min(340px, calc(100vw - 24px));
    max-height: calc(100vh - 80px);
    overflow: auto;
    padding: 8px;
    background: rgba(243, 236, 216, 0.97);
    border: 1px solid #3a322a;
    border-radius: 6px;
    color: #2b241d;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
  }
  .notice {
    position: fixed;
    left: 50%;
    bottom: 56px;
    transform: translateX(-50%);
    max-width: min(420px, 90vw);
    padding: 6px 12px;
    background: rgba(43, 36, 29, 0.92);
    color: #f3ecd8;
    border-radius: 4px;
    font: 13px/1.4 system-ui, sans-serif;
  }
  .hint {
    bottom: 16px;
    font-size: 13px;
    opacity: 0.85;
  }
</style>
