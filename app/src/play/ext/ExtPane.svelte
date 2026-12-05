<script lang="ts">
  // An open table extension: its manifest read, its page in a sandboxed frame, and the host that
  // answers the page (`host.ts`) for as long as the pane is open. Hidden (not closed) keeps the page.
  // In Play's Extensions menu (no onClose) it has no header: its row's button in the list above opens
  // and closes it, and the frame is the manifest's height up to 16rem, so the menu needs no scrollbar.
  // In the players' window it has a header with its own close button.
  // A manifest's overlay is a second frame over the map (the page's body, under the HUD), clicks going
  // through it, faded in while the panel asks (`overlay` call); it lives as long as the panel.
  import { onDestroy } from 'svelte';
  import Icon from '../../ui/Icon.svelte';
  import type { PlayController } from '../controller';
  import type { ExtRef } from '../state';
  import { ExtHost, loadManifest, sandboxFor, type Manifest } from './host';

  interface Props {
    play: PlayController;
    ext: ExtRef;
    /** Its own close button (the players' window); none in Play's menu. */
    onClose?: () => void;
    /** Kept but not shown (the panel folded down). */
    hidden?: boolean;
  }
  let { play, ext, onClose, hidden = false }: Props = $props();

  let manifest = $state<Manifest | null>(null);
  let error = $state('');
  let host: ExtHost | null = null;

  $effect(() => {
    const url = ext.url;
    manifest = null;
    error = '';
    loadManifest(url).then(
      (m) => {
        if (ext.url !== url) return;
        if (m.id !== ext.id) error = `The manifest's id is now ${m.id}, not ${ext.id}.`;
        else if (!m.panel) error = 'This extension has no panel.';
        else manifest = m;
      },
      (e: Error) => (error = e.message),
    );
  });

  /** The frame's host, made once the frame is in the page (before its page loads). */
  function frame(el: HTMLIFrameElement, m: Manifest) {
    host?.dispose();
    let over: HTMLIFrameElement | null = null;
    if (m.overlay) {
      over = document.createElement('iframe');
      over.className = 'ws-ext-overlay';
      over.title = `${m.name} (over the map)`;
      over.tabIndex = -1;
      over.setAttribute('aria-hidden', 'true');
      over.setAttribute('sandbox', sandboxFor(m.overlay.url));
      over.setAttribute('referrerpolicy', 'no-referrer');
      over.setAttribute('allow', '');
      document.body.appendChild(over);
    }
    host = new ExtHost(play, ext, el, m.panel!.url, over, m.overlay?.url);
    if (over) over.src = m.overlay!.url;
    el.src = m.panel!.url;
    return {
      destroy() {
        host?.dispose();
        host = null;
        over?.remove();
      },
    };
  }
  onDestroy(() => host?.dispose());
</script>

<section class="ext" class:hidden class:inmenu={!onClose} aria-label={ext.name}>
  {#if onClose}
    <header>
      {#if manifest?.icon || ext.icon}<img src={manifest?.icon ?? ext.icon} alt="" width="16" height="16" />{:else}<Icon name="puzzle" size={16} />{/if}
      <b class="ws-grow">{manifest?.name ?? ext.name}</b>
      <button class="ws-icon-btn" onclick={onClose} aria-label="Close {ext.name}" title="Close"><Icon name="x" size={16} /></button>
    </header>
  {/if}
  {#if error}
    <div class="ws-hint warn">{error}</div>
  {:else if manifest}
    {#key manifest.panel!.url}
      <iframe use:frame={manifest} title={manifest.name} sandbox={sandboxFor(manifest.panel!.url)} referrerpolicy="no-referrer" allow="" style:height={onClose ? `${manifest.panel!.height}px` : `min(${manifest.panel!.height}px, 16rem)`}></iframe>
    {/key}
  {:else}
    <div class="ws-hint">Loading…</div>
  {/if}
</section>

<style>
  .ext {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-height: 0;
  }
  .inmenu {
    padding-top: 8px;
    border-top: 1px solid var(--line-faint);
  }
  .hidden {
    display: none;
  }
  header {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
  }
  iframe {
    display: block;
    width: 100%;
    max-height: 60vh;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius);
    background: var(--paper-solid);
  }
  .inmenu iframe {
    border: none;
    border-radius: 0;
  }
  .warn {
    color: var(--danger);
    font-style: normal;
  }
</style>
