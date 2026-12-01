<script lang="ts">
  // World › Library: where this world's changes are kept (this browser, the account), this world
  // (save it, download it), the worlds saved in this browser, those in the account with their games
  // (host one, delete it), opening a world file, backing the whole library up (and restoring it),
  // and, folded away, starting this world over.
  import { onMount } from 'svelte';
  import type { WorldFile } from '../../gen/protocol';
  import { unbundleAssets } from '../../world/assets';
  import { changeList } from '../../world/changes';
  import { deleteWorld, isBackup, listWorlds, saveWorld, type Backup, type SavedWorld } from '../../world/library';
  import { download, sameWorld, validate } from '../../world/world';
  import { deleteRoom, online, probeOnline, spaceError, type RoomInfo } from '../../online/online.svelte';
  import { forget, refreshRooms, rooms, sessionLost } from '../../online/rooms.svelte';
  import { account, saveToAccount } from '../../online/saveStatus.svelte';
  import { deleteServerWorld, linked, openFromServer, refreshServerWorlds, renameServerWorld, server } from '../../online/worlds.svelte';
  import Icon from '../Icon.svelte';
  import SaveStatus from '../SaveStatus.svelte';
  import { shell } from '../shell/layout.svelte';

  /** Largest world file read (the heaviest test world is about 6 MB, plus its pictures). */
  const MAX_IMPORT_BYTES = 200 * 1024 * 1024;
  /** Largest backup read (every world and picture this browser keeps): read whole, it must stay
   * under the longest string a browser holds (~512 MB). */
  const MAX_BACKUP_BYTES = 480 * 1024 * 1024;

  interface Props {
    world: WorldFile;
    busy: boolean;
    /** Changes to this world since it was last downloaded. */
    unexported: number;
    /** Live sync keeps this world's changes on disk too. */
    keeps: boolean;
    /** Open a world (saved, or from a file). */
    onOpen: (w: WorldFile, from: 'file' | 'library') => void;
    /** Download this world's file. */
    onDownload: () => void;
    /** Copy a link that opens this world anywhere. */
    onCopyLink: () => void;
    /** Download a backup of everything this browser keeps. */
    onBackup: () => Promise<void>;
    /** Restore a backup (asked about first); false if cancelled. */
    onRestore: (b: Backup) => Promise<boolean>;
    /** Clear every change made to this world: back to the world as generated. */
    onStartOver: () => void;
    /** The game this tab hosts now (null: none). */
    hosting: string | null;
    /** Open a game's world and host it. */
    onHost: (roomId: string) => void;
    /** A game is being opened to host: hosting, opening and deleting games wait. */
    hostBusy: boolean;
    /** Leave the game this tab hosts (before it is deleted). */
    onStopHosting: () => void;
  }
  let { world, busy, unexported, keeps, onOpen, onDownload, onCopyLink, onBackup, onRestore, onStartOver, hosting, onHost, hostBusy, onStopHosting }: Props = $props();

  // (Reassigned whole, never changed in place: plain objects, so a world opened from here can go
  // to the generators and into storage as it is.)
  let saved = $state.raw<SavedWorld[]>([]);
  let naming = $state(false);
  let saveName = $state('');
  let menu = $state<string | null>(null);
  let confirmDelete = $state<string | null>(null);
  let importError = $state('');
  let fileInput: HTMLInputElement | undefined = $state();
  let backupInput: HTMLInputElement | undefined = $state();
  let backingUp = $state(false);
  let backupError = $state('');

  onMount(async () => (saved = await listWorlds()));

  // Worlds kept in the account (on the room server), and the games hosted from them, when signed in.
  void probeOnline();
  $effect(() => {
    if (online.user) {
      void refreshServerWorlds();
      void refreshRooms();
    }
  });
  /** Each server world's game (the first of yours bound to it), by world id. */
  const gameOf = $derived.by(() => {
    const m = new Map<string, RoomInfo>();
    for (const r of rooms.list) if (r.world_id && !m.has(r.world_id)) m.set(r.world_id, r);
    return m;
  });
  /** The server's list of your worlds has come (since signing in); until then a game bound to a world not in it waits. */
  const listed = $derived(!!online.user && server.listed === online.user.id);
  /** A game is bound to a world the server's list doesn't hold. */
  const orphan = (r: RoomInfo) => listed && !!r.world_id && !server.list.some((w) => w.id === r.world_id);
  /** Your games not shown with a world: those with none (never bound, or the world was deleted: the
   * server lets go of it then), a world's games after its first, and those whose world isn't listed. */
  const loose = $derived(rooms.list.filter((r) => !r.world_id || gameOf.get(r.world_id) !== r || orphan(r)));
  /** The lower list holds a world's extra game. */
  const looseExtra = $derived(loose.some((r) => r.world_id));
  /** A server world's name (for "another game of …"). */
  const worldName = (id: string) => server.list.find((w) => w.id === id)?.name ?? 'a saved world';
  /** The menu and confirm key of a game (world ids never start so). */
  const gameKey = (id: string) => `room:${id}`;
  /** Naming the world to save to the account: asked from the status at the top, or from the account's list. */
  let serverNaming = $state<'top' | 'list' | null>(null);
  let serverName = $state('');
  let renaming = $state<{ id: string; name: string } | null>(null);
  let serverBusy = $state(false);
  let serverNote = $state('');
  /** The note is about saving from the status at the top (shown there). */
  let noteTop = $state(false);
  const here = $derived(linked(world) ? server.link : null);
  /** Run a step on the server; `gone` is said when what it was about is no longer there. */
  async function serverDo(f: () => Promise<string | void>, gone = 'That world is no longer in your account.', top = false) {
    serverBusy = true;
    serverNote = '';
    noteTop = top;
    try {
      serverNote = (await f()) || '';
    } catch (e) {
      const s = (e as { status?: number }).status;
      if (s === 401) sessionLost();
      serverNote = spaceError(s) ?? (s === 401 ? '' : s === 404 ? gone : 'That did not work. Try again.');
    }
    serverBusy = false;
  }
  const saveNew = () =>
    serverDo(async () => {
      const failed = await saveToAccount(serverName.trim() || `World ${world.seed}`);
      if (failed) return failed;
      serverName = '';
      serverNaming = null;
      return 'Saved to your account: from now on every change goes there by itself.';
    }, undefined, serverNaming === 'top');
  const openServer = (id: string) => serverDo(async () => void (await openFromServer(id)));
  const rename = () =>
    serverDo(async () => {
      const r = renaming;
      renaming = null;
      if (r?.name.trim()) await renameServerWorld(r.id, r.name.trim());
    });
  const removeServer = (id: string) =>
    serverDo(async () => {
      confirmDelete = null;
      menu = null;
      await deleteServerWorld(id);
      // (Its game may stay behind: then it is listed with the games without a saved world.)
      await refreshRooms();
    });
  /** Delete one of your games (left first when this tab hosts it); its world stays. */
  const removeGame = (id: string) =>
    serverDo(async () => {
      confirmDelete = null;
      menu = null;
      if (hosting === id) onStopHosting();
      try {
        await deleteRoom(id);
        forget(id);
      } catch (e) {
        // (Already gone from the server: its invite goes too.)
        if ((e as { status?: number }).status === 404) forget(id);
        throw e;
      } finally {
        await refreshRooms();
      }
    }, 'That game is no longer in your account.');
  /** Open a game's world and host it. */
  function host(id: string) {
    menu = null;
    confirmDelete = null;
    onHost(id);
  }

  // Starting over clears everything made in this world: asked for in words, not a click.
  const CONFIRM_WORD = 'delete';
  let startingOver = $state(false);
  let confirmText = $state('');
  const confirmed = $derived(confirmText.trim().toLowerCase() === CONFIRM_WORD);
  /** Each copy's sketch as JSON, written once per listing: a copy saved before a remake isn't the world open now. */
  const sketchOf = (f: WorldFile) => (f.sketch?.strokes?.length ? JSON.stringify(f.sketch) : '');
  const savedSketches = $derived(new Map(saved.map((w) => [w.id, sketchOf(w.file)])));
  const sketchShown = $derived(sketchOf(world));
  /** What starting over would clear, counted. */
  const changes = $derived(changeList(world.edits));

  async function save() {
    await saveWorld(saveName.trim() || `World ${world.seed}`, $state.snapshot(world));
    saveName = '';
    naming = false;
    saved = await listWorlds();
  }

  async function remove(id: string) {
    await deleteWorld(id);
    confirmDelete = null;
    menu = null;
    saved = await listWorlds();
  }

  async function importFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      importError = '';
      if (file.size > MAX_IMPORT_BYTES) throw new Error(`That file is too big for a world (${MAX_IMPORT_BYTES / 1048576} MB at most)`);
      const json = JSON.parse(await file.text());
      // (A backup of the library opened here is restored.)
      if (isBackup(json)) return void (await restoreFrom(json));
      const w = validate(json);
      // Pictures it carries (NPC portraits) are kept in this browser first.
      await unbundleAssets(json.assets);
      onOpen(w, 'file');
    } catch (err) {
      importError = String((err as Error).message ?? err);
    }
  }

  async function makeBackup() {
    backingUp = true;
    backupError = '';
    try {
      await onBackup();
    } catch (err) {
      backupError = `The backup could not be made: ${String((err as Error).message ?? err)}`;
    } finally {
      backingUp = false;
    }
  }

  async function readBackup(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      backupError = '';
      if (file.size > MAX_BACKUP_BYTES) throw new Error(`That file is too big (${MAX_BACKUP_BYTES / 1048576} MB at most)`);
      const json = JSON.parse(await file.text());
      if (!isBackup(json)) throw new Error('That is not a backup of the library (a world file opens with “Open a file”)');
      await restoreFrom(json);
    } catch (err) {
      backupError = String((err as Error).message ?? err);
    }
  }

  async function restoreFrom(b: Backup) {
    if (await onRestore(b)) saved = await listWorlds();
  }

  function startOver() {
    if (!confirmed) return;
    onStartOver();
    startingOver = false;
    confirmText = '';
  }

  const date = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const size = $derived(`${(world.params.width_mi ?? 1200).toLocaleString()} × ${(world.params.height_mi ?? 900).toLocaleString()} mi`);
</script>

<div class="lib">
  <section class="card">
    <SaveStatus onSave={() => (serverNaming = 'top')} />
    {#if serverNaming === 'top'}{@render nameForAccount()}{/if}
    {#if serverNote && noteTop}<div class="ws-muted">{serverNote}</div>{/if}
  </section>
  {#snippet nameForAccount()}
    <div class="ws-row">
      <!-- svelte-ignore a11y_autofocus -->
      <input class="ws-input grow" placeholder="Name this world" bind:value={serverName} autofocus onkeydown={(e) => (e.key === 'Enter' ? saveNew() : e.key === 'Escape' && (serverNaming = null))} />
      <button class="ws-btn primary" onclick={saveNew} disabled={serverBusy}>Save</button>
    </div>
  {/snippet}

  <section class="card">
    <div class="ws-label">This world</div>
    <div class="title">Seed {world.seed} <span class="ws-muted">· {size}</span></div>
    <div class="ws-muted">{changes.length ? `Your changes: ${changes.join(', ')}.` : 'No changes yet.'}</div>
    {#if unexported > 0 && !keeps && !account.here}
      <div class="unexported">Kept only in this browser: {unexported} {unexported === 1 ? 'change' : 'changes'} since you last downloaded this world.</div>
    {/if}
    {#if naming}
      <div class="ws-row">
        <!-- svelte-ignore a11y_autofocus -->
        <input class="ws-input grow" placeholder="Name this world" bind:value={saveName} autofocus onkeydown={(e) => (e.key === 'Enter' ? save() : e.key === 'Escape' && (naming = false))} />
        <button class="ws-btn primary" onclick={save}>Save</button>
      </div>
    {:else}
      <div class="ws-row">
        <button class="ws-btn grow" onclick={() => (naming = true)}><Icon name="save" size={16} /> Save in this browser</button>
        <button class="ws-btn grow" class:primary={unexported > 0 && !keeps} onclick={onDownload} title="A .world.json file with your changes and pictures"><Icon name="download" size={16} /> Download file</button>
      </div>
      <button class="ws-btn quiet block" onclick={onCopyLink} title="A link that opens this world in any browser, with your changes while they are few"><Icon name="link" size={16} /> Copy link</button>
    {/if}
  </section>

  <section>
    <div class="ws-label">Saved in this browser</div>
    <ul class="list">
      {#each saved as w (w.id)}
        {@const open = sameWorld(w.file, world) && savedSketches.get(w.id) === sketchShown}
        <li class:open>
          <button class="item" onclick={() => onOpen(w.file, 'library')} disabled={busy} title="Open {w.name}">
            <span class="name">{w.name}</span>
            <span class="ws-muted">{open ? 'open now' : date(w.savedAt)}</span>
          </button>
          <button class="ws-icon-btn" onclick={() => ((menu = menu === w.id ? null : w.id), (confirmDelete = null))} aria-label="More for {w.name}" aria-expanded={menu === w.id}><Icon name="more" /></button>
          {#if menu === w.id}
            <div class="menu ws-panel" role="menu">
              <button class="ws-btn quiet" role="menuitem" onclick={() => ((menu = null), download(w.file, w.name))}><Icon name="download" size={16} /> Download</button>
              {#if confirmDelete === w.id}
                <button class="ws-btn danger" role="menuitem" onclick={() => remove(w.id)}><Icon name="trash" size={16} /> Delete for good?</button>
              {:else}
                <button class="ws-btn quiet" role="menuitem" onclick={() => (confirmDelete = w.id)}><Icon name="trash" size={16} /> Delete</button>
              {/if}
            </div>
          {/if}
        </li>
      {:else}
        <li class="ws-muted empty">No saved worlds yet. Save this one to come back to it.</li>
      {/each}
    </ul>
    <button class="ws-btn block" onclick={() => fileInput?.click()} disabled={busy}><Icon name="folder" size={16} /> Open a file…</button>
    <input bind:this={fileInput} type="file" accept=".json,application/json" hidden onchange={importFile} />
    {#if importError}<div class="error">{importError}</div>{/if}
  </section>

  {#if online.user}
    <section>
      <div class="ws-label">In your account</div>
      <ul class="list">
        {#each server.list as w (w.id)}
          {@const game = gameOf.get(w.id)}
          <li class:open={here?.id === w.id}>
            {#if renaming?.id === w.id}
              <!-- svelte-ignore a11y_autofocus -->
              <input class="ws-input grow" bind:value={renaming.name} autofocus aria-label="New name" onkeydown={(e) => (e.key === 'Enter' ? rename() : e.key === 'Escape' && (renaming = null))} />
              <button class="ws-btn primary" onclick={rename}>Rename</button>
            {:else}
              <button class="item" onclick={() => openServer(w.id)} disabled={busy || serverBusy} title="Open {w.name}">
                <span class="name">{w.name}</span>
                <span class="ws-muted">{here?.id === w.id ? 'open now' : date(w.updated * (w.updated < 1e12 ? 1000 : 1))}</span>
              </button>
              {#if game}
                {#if hosting === game.id}
                  <span class="tag" title="This tab hosts this world's game">hosting now</span>
                {:else}
                  <span class="tag" title="This world has a game: {game.name}">game</span>
                  <button class="ws-btn host" onclick={() => host(game.id)} disabled={busy || serverBusy || hostBusy} title="Open this world and host its game">Host</button>
                {/if}
              {/if}
              <button class="ws-icon-btn" onclick={() => ((menu = menu === w.id ? null : w.id), (confirmDelete = null))} aria-label="More for {w.name}" aria-expanded={menu === w.id}><Icon name="more" /></button>
              {#if menu === w.id}
                <div class="menu ws-panel" role="menu">
                  <button class="ws-btn quiet" role="menuitem" onclick={() => ((menu = null), (renaming = { id: w.id, name: w.name }))}><Icon name="pencil" size={16} /> Rename</button>
                  {#if confirmDelete === w.id}
                    <button class="ws-btn danger" role="menuitem" onclick={() => removeServer(w.id)}><Icon name="trash" size={16} /> Delete for good?</button>
                  {:else}
                    <button class="ws-btn quiet" role="menuitem" onclick={() => (confirmDelete = w.id)}><Icon name="trash" size={16} /> Delete</button>
                  {/if}
                  {#if game}
                    {#if confirmDelete === gameKey(game.id)}
                      <button class="ws-btn danger" role="menuitem" onclick={() => removeGame(game.id)} disabled={serverBusy || hostBusy}><Icon name="trash" size={16} /> Delete the game for good?</button>
                    {:else}
                      <button class="ws-btn quiet" role="menuitem" onclick={() => (confirmDelete = gameKey(game.id))} disabled={hostBusy}><Icon name="trash" size={16} /> Delete its game</button>
                    {/if}
                  {/if}
                </div>
              {/if}
            {/if}
          </li>
        {:else}
          <li class="ws-muted empty">{server.listFailed ? "Couldn't load the worlds in your account." : 'Nothing in your account yet.'}</li>
        {/each}
      </ul>
      {#if serverNaming === 'list'}
        {@render nameForAccount()}
      {:else}
        <button class="ws-btn block" onclick={() => (serverNaming = 'list')} disabled={serverBusy} title={here ? 'Save a copy of this world to your account under another name: the copy is the one saved from then on' : 'Keep this world in your account too: from then on every change goes there by itself'}><Icon name="cloud-up" size={16} /> {here ? 'Save as a new world' : 'Save to account'}</button>
      {/if}
      {#if loose.length}
        <div class="ws-label">{looseExtra ? 'Other games' : 'Games without a saved world'}</div>
        <ul class="list">
          {#each loose as r (r.id)}
            {@const sure = confirmDelete === gameKey(r.id)}
            <li class:open={hosting === r.id}>
              {#if sure}
                <span class="item still"><span class="name" title={r.name}>{r.name}</span></span>
                <button class="ws-btn danger host" onclick={() => removeGame(r.id)} disabled={serverBusy || hostBusy}>Delete for good?</button>
                <button class="ws-btn quiet host" onclick={() => (confirmDelete = null)}>Cancel</button>
              {:else}
                <span class="item still">
                  <span class="name" title={r.name}>{r.name}</span>
                  {#if r.world_id && orphan(r)}<span class="ws-muted cut">its world wasn't found in your account</span>
                  {:else if r.world_id}<span class="ws-muted cut">another game of {worldName(r.world_id)}</span>{/if}
                </span>
                {#if hosting === r.id}
                  <span class="tag" title="This tab hosts this game">hosting now</span>
                {:else}
                  <button class="ws-btn host" onclick={() => host(r.id)} disabled={busy || serverBusy || hostBusy} title={r.world_id ? 'Open this game’s world and host it' : 'Host the world open now in this game'}>Open</button>
                {/if}
                <button class="ws-icon-btn" onclick={() => ((menu = null), (confirmDelete = gameKey(r.id)))} disabled={busy || serverBusy || hostBusy} aria-label="Delete {r.name}"><Icon name="trash" /></button>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
      {#if serverNote && !noteTop}<div class="ws-muted">{serverNote}</div>{/if}
    </section>
  {:else if online.config && online.lost}
    <section>
      <div class="ws-label">In your account</div>
      <div class="ws-row">
        <span class="ws-muted grow">You were signed out.</span>
        <button class="ws-btn primary" onclick={() => (shell.account = true)}><Icon name="user" size={16} /> Sign in</button>
      </div>
    </section>
  {/if}

  <section>
    <div class="ws-label">Everything in this browser</div>
    <div class="ws-muted">This browser keeps every world you open, with its changes, play and pictures, saved as you go: clearing its site data loses what is only here. A backup keeps them all in one file.</div>
    <div class="ws-row">
      <button class="ws-btn grow" onclick={makeBackup} disabled={busy || backingUp} title="Every world, its changes and pictures, in one file"><Icon name="download" size={16} /> {backingUp ? 'Backing up…' : 'Back up all'}</button>
      <button class="ws-btn grow" onclick={() => backupInput?.click()} disabled={busy} title="Bring back the worlds, changes and pictures of a backup"><Icon name="upload" size={16} /> Restore…</button>
    </div>
    <input bind:this={backupInput} type="file" accept=".json,application/json" hidden onchange={readBackup} />
    {#if backupError}<div class="error">{backupError}</div>{/if}
  </section>

  <details class="ws-group danger-zone">
    <summary>Danger zone</summary>
    <div class="ws-group-body">
      {#if !startingOver}
        <button class="ws-btn danger" onclick={() => (startingOver = true)} disabled={busy || !changes.length} title={changes.length ? 'Clear every change made to this world' : 'Nothing has been changed in this world'}>Start over…</button>
        <div class="ws-muted">Clears every change made to this world; the seed, settings and sketch stay.</div>
      {:else}
        <div class="confirm">
          <div>
            <strong>Start over with seed {world.seed}?</strong> Every change made to this world goes: {changes.join(', ')}.
            The world itself (seed, settings, sketch) stays. Download it first to keep a copy.
          </div>
          <label class="ws-field">
            <span>Type <b>{CONFIRM_WORD}</b> to confirm</span>
            <!-- svelte-ignore a11y_autofocus -->
            <input class="ws-input" bind:value={confirmText} autocomplete="off" spellcheck="false" autofocus onkeydown={(e) => (e.key === 'Enter' ? startOver() : e.key === 'Escape' && (startingOver = false))} />
          </label>
          <div class="ws-row end">
            <button class="ws-btn" onclick={() => ((startingOver = false), (confirmText = ''))}>Cancel</button>
            <button class="ws-btn danger" onclick={startOver} disabled={!confirmed}>Clear everything</button>
          </div>
        </div>
      {/if}
    </div>
  </details>
</div>

<style>
  .lib {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .card {
    padding: 8px 10px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius);
    background: var(--sunk);
  }
  .title {
    font-weight: bold;
    font-size: 15px;
  }
  .grow {
    flex: 1;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 260px;
    overflow-y: auto;
  }
  .list li {
    position: relative;
    display: flex;
    align-items: center;
    gap: 2px;
    border-radius: var(--radius-sm);
  }
  .list li.open {
    background: color-mix(in srgb, var(--btn-on) 35%, transparent);
  }
  .item {
    all: unset;
    box-sizing: border-box;
    flex: 1;
    min-width: 0;
    min-height: var(--tap);
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 2px 6px;
    cursor: pointer;
    border-radius: var(--radius-sm);
  }
  .item:hover {
    background: var(--btn-hover);
  }
  .item .name {
    font-weight: bold;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cut {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* A game's name: not a button. */
  .item.still {
    cursor: default;
  }
  .item.still:hover {
    background: none;
  }
  /* A world's game, or the one hosted now: a small muted pill that doesn't shrink. */
  .tag {
    flex: none;
    padding: 0 6px;
    font-size: 11px;
    line-height: 16px;
    color: var(--ink-3);
    border: 1px solid var(--line-soft);
    border-radius: 999px;
    white-space: nowrap;
  }
  .ws-btn.host {
    flex: none;
    padding: 0 8px;
  }
  .list li > .ws-icon-btn {
    flex: none;
  }
  .menu {
    position: absolute;
    right: 0;
    top: 100%;
    z-index: 2;
    display: flex;
    flex-direction: column;
    padding: 4px;
    gap: 2px;
    min-width: 180px;
  }
  .menu .ws-btn {
    justify-content: flex-start;
  }
  .empty {
    padding: 6px 2px;
    font-style: italic;
  }
  .error {
    color: var(--danger);
    font-size: 12px;
  }
  .unexported {
    color: var(--warn);
    font-size: 12px;
  }
  .danger-zone > summary {
    color: var(--danger);
  }
  .confirm {
    border: 1px solid var(--danger);
    border-radius: var(--radius-sm);
    padding: 6px 8px;
    background: color-mix(in srgb, var(--danger) 7%, transparent);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .end {
    justify-content: flex-end;
  }
</style>
