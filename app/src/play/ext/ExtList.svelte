<script lang="ts">
  // Play's Extensions menu, as rows: those enabled for the table (open the one with a panel, remove),
  // the built-in ones offered with one click, and one added by its manifest's address (read and
  // checked first). The open one's pane shows under the list (PlayMenus).
  import Icon from '../../ui/Icon.svelte';
  import type { PlayController } from '../controller';
  import type { ExtRef } from '../state';
  import { BUILTINS, loadManifest, refOf } from './host';

  interface Props {
    play: PlayController;
    exts: ExtRef[];
    /** By manifest address: whether the extension has a panel (missing: not read yet). */
    panels: Record<string, boolean>;
    /** The extension whose pane is open (null: none). */
    open: string | null;
    onOpen: (id: string | null) => void;
  }
  let { play, exts, panels, open, onOpen }: Props = $props();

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
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  function remove(id: string) {
    play.setExts(exts.filter((e) => e.id !== id));
  }

  const offered = $derived(BUILTINS.filter((b) => !exts.some((e) => e.url === b.url)));
</script>

<div class="ws-opts">
  {#each exts as e (e.id)}
    <div class="ws-opt">
      {#if e.icon}<img src={e.icon} alt="" width="16" height="16" />{:else}<Icon name="puzzle" size={16} />{/if}
      <span class="ws-opt-text" title={e.url}>{e.name}</span>
      {#if panels[e.url]}<button class="ws-btn" aria-pressed={open === e.id} onclick={() => onOpen(open === e.id ? null : e.id)} title={open === e.id ? 'Close its panel' : 'Open its panel'}>{open === e.id ? 'Close' : 'Open'}</button>{/if}
      <button class="ws-btn" onclick={() => remove(e.id)} title="Remove it from the table (its data stays)">Remove</button>
    </div>
  {:else}
    <div class="ws-hint">Extensions add panels and tools beside the map, here and in the players' windows. Add one below.</div>
  {/each}
  {#each offered as b (b.url)}
    <div class="ws-opt">
      <Icon name="puzzle" size={16} />
      <span class="ws-opt-text"><span>{b.name}</span><span class="ws-opt-sub">Built in</span></span>
      <button class="ws-btn" disabled={busy} onclick={() => add(b.url)}>Add</button>
    </div>
  {/each}
  <form class="ws-opt choice" onsubmit={(ev) => (ev.preventDefault(), url.trim() && add(url))}>
    <label class="ws-opt-text" for="ext-url">Add from an address</label>
    <div class="ws-row">
      <input id="ext-url" class="ws-input ws-grow" type="url" placeholder="https://…/manifest.json" bind:value={url} title="An extension's manifest address" />
      <button class="ws-btn" type="submit" disabled={busy || !url.trim()}>Add</button>
    </div>
  </form>
  {#if error}<div class="ws-hint warn" role="alert">{error}</div>{/if}
</div>

<style>
  .ws-opt > :global(svg),
  .ws-opt > img {
    flex: none;
  }
</style>
