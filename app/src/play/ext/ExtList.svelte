<script lang="ts">
  // The play panel's Extensions (the GM's): those enabled for the table (open, remove), one added by
  // its manifest's address (read and checked first), and the built-in ones offered with one click.
  import Icon from '../../ui/Icon.svelte';
  import type { PlayController } from '../controller';
  import type { ExtRef } from '../state';
  import { BUILTINS, loadManifest, refOf } from './host';

  interface Props {
    play: PlayController;
    exts: ExtRef[];
    open: string | null;
    onOpen: (id: string | null) => void;
  }
  let { play, exts, open, onOpen }: Props = $props();

  let url = $state('');
  let error = $state('');
  let busy = $state(false);

  async function add(from: string) {
    error = '';
    busy = true;
    try {
      const m = await loadManifest(from.trim());
      if (exts.some((e) => e.id === m.id && e.url !== from.trim())) throw new Error(`Another extension already has the id ${m.id}.`);
      play.setExts([...exts.filter((e) => e.id !== m.id), refOf(from.trim(), m)]);
      url = '';
      if (m.panel) onOpen(m.id);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  function remove(id: string) {
    if (open === id) onOpen(null);
    play.setExts(exts.filter((e) => e.id !== id));
  }

  const offered = $derived(BUILTINS.filter((b) => !exts.some((e) => e.url === b.url)));
</script>

<section>
  <div class="ws-label">Extensions</div>
  {#each exts as e (e.id)}
    <div class="ws-row ext">
      {#if e.icon}<img src={e.icon} alt="" width="16" height="16" />{:else}<Icon name="puzzle" size={16} />{/if}
      <span class="ws-grow name" title={e.url}>{e.name}</span>
      <button class="ws-btn" aria-pressed={open === e.id} onclick={() => onOpen(open === e.id ? null : e.id)}>{open === e.id ? 'Close' : 'Open'}</button>
      <button class="ws-icon-btn" onclick={() => remove(e.id)} aria-label="Remove {e.name}" title="Remove it from the table (its data stays)"><Icon name="trash" size={16} /></button>
    </div>
  {/each}
  {#each offered as b (b.url)}
    <button class="ws-btn" disabled={busy} onclick={() => add(b.url)}><Icon name="plus" size={16} /> {b.name}</button>
  {/each}
  <form class="ws-row" onsubmit={(ev) => (ev.preventDefault(), url.trim() && add(url))}>
    <input class="ws-input ws-grow" type="url" placeholder="https://…/manifest.json" bind:value={url} aria-label="An extension's manifest address" />
    <button class="ws-btn" type="submit" disabled={busy || !url.trim()}>Add</button>
  </form>
  {#if error}<div class="ws-hint warn" role="alert">{error}</div>{/if}
  <div class="ws-hint">Extensions run in a sandbox beside the map; the players get those with a panel too.</div>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 6px;
    border-top: 1px solid var(--line-faint);
    padding-top: 8px;
  }
  .ext {
    align-items: center;
    gap: 6px;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .warn {
    color: #8b2e2e;
  }
</style>
