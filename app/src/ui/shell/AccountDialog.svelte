<script lang="ts">
  // The account on the site that serves this app (☰ › Account, Play's "Sign in to host online", the
  // Library's "You were signed out"): sign in with a provider or the password, sign out, delete the
  // account; how much space the account takes, and what is kept where (the account, this browser).
  import { onMount, tick } from 'svelte';
  import Icon from '../Icon.svelte';
  import { deleteAccount, login, logout, online, probeOnline, refreshStorage, signInUrl, spaceError } from '../../online/online.svelte';
  import { refreshRooms, sessionLost, signedOut } from '../../online/rooms.svelte';

  interface Props {
    /** Leave the room this tab hosts, if any (before signing out or deleting the account). */
    onLeave: () => void;
    onClose: () => void;
  }
  let { onLeave, onClose }: Props = $props();

  let password = $state('');
  let busy = $state(false);
  let error = $state('');
  let note = $state('');
  /** Deleting the account waits for a yes. */
  let asking = $state(false);
  let box: HTMLDivElement | undefined = $state();

  onMount(() => {
    // (What had the focus gets it back when the dialog closes, if it is still on the page.)
    const before = document.activeElement as HTMLElement | null;
    // (The space taken is asked for again: saves since the page opened changed it.)
    void probeOnline()
      .then(refreshStorage)
      .then((r) => r === 'lost' && sessionLost())
      .then(tick)
      .then(() => {
        if (!box) return;
        const first = box.querySelector<HTMLElement>('input[type=password]') ?? box.querySelector<HTMLElement>('a.ws-btn') ?? box.querySelector<HTMLElement>('header button');
        first?.focus();
      });
    return () => {
      if (before?.isConnected) before.focus();
    };
  });

  /** Bytes as "12.3 MB" (the server counts in MiB: its 500 MB is 500 × 2²⁰). */
  function bytes(b: number): string {
    const mb = b / 1048576;
    if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
    if (b > 0 && mb < 0.1) return `${Math.max(1, Math.round(b / 1024))} KB`;
    return `${mb >= 100 ? Math.round(mb) : Number(mb.toFixed(1))} MB`;
  }
  const storage = $derived(online.storage);
  const share = $derived(storage && storage.quota > 0 ? Math.min(1, storage.used / storage.quota) : 0);

  const providerName = (p: string) => (p === 'discord' ? 'Discord' : p === 'google' ? 'Google' : p);

  function fail(e: unknown) {
    const s = (e as { status?: number }).status;
    error = spaceError(s) ?? (s === 401 ? 'The password is not right, or you were signed out.' : s === 429 ? 'Too many tries. Wait a few minutes.' : 'That did not work. Try again.');
  }
  async function run(f: () => Promise<void>) {
    busy = true;
    error = '';
    note = '';
    try {
      await f();
    } catch (e) {
      fail(e);
    }
    busy = false;
  }

  const signIn = () => run(async () => {
    await login(password);
    password = '';
    // (The games are asked for by those that show them, once someone is signed in.)
    onClose();
  });
  const signOut = () => run(async () => {
    onLeave();
    await logout();
    signedOut();
  });
  const remove = () => {
    asking = false;
    void run(async () => {
      onLeave();
      // (The games' invite links this browser keeps are let go with the account: the list must be known.)
      await refreshRooms();
      await deleteAccount();
      signedOut(true);
      note = 'Your account and everything in it are deleted.';
    });
  };
</script>

<div class="scrim" role="presentation" onclick={onClose}></div>
<div class="box ws-panel" bind:this={box} role="dialog" aria-modal="true" aria-labelledby="account-title">
  <header>
    <Icon name="user" />
    <b id="account-title" class="ws-grow">Account</b>
    <button class="ws-icon-btn" onclick={onClose} aria-label="Close" title="Close"><Icon name="x" size={16} /></button>
  </header>
  {#if !online.user}
    {#if online.lost}<div class="ws-hint warn">You were signed out.</div>{/if}
    <p class="ws-hint">An account keeps your worlds and hosts games for players on other screens.</p>
    {#each online.config?.providers ?? [] as p (p)}
      <a class="ws-btn" href={signInUrl(p)}><Icon name="user" size={16} /> Sign in with {providerName(p)}</a>
    {/each}
    {#if online.config?.modes.includes('password')}
      <form class="ws-row" onsubmit={(e) => (e.preventDefault(), void signIn())}>
        <input class="ws-input ws-grow" type="password" placeholder="Password" autocomplete="current-password" bind:value={password} aria-label="Password" />
        <button class="ws-btn primary" type="submit" disabled={busy || !password}>Sign in</button>
      </form>
    {/if}
  {:else}
    <div class="ws-row">
      <span class="ws-grow cut">Signed in as <b>{online.user.name}</b></span>
      <button class="ws-btn quiet" onclick={() => void signOut()} disabled={busy}>Sign out</button>
    </div>
    {#if storage}
      <section class="storage" aria-label="Storage">
        <div class="ws-row"><b class="ws-grow">Storage</b><span>{bytes(storage.used)} of {bytes(storage.quota)}</span></div>
        <div class="bar" role="meter" aria-label="Space used" aria-valuemin={0} aria-valuemax={storage.quota} aria-valuenow={storage.used} aria-valuetext="{bytes(storage.used)} of {bytes(storage.quota)}">
          <span style:width="{share * 100}%" class:full={share >= 0.9}></span>
        </div>
        <dl>
          <dt>Worlds</dt><dd>{bytes(storage.worlds)}</dd>
          <dt>Games</dt><dd>{bytes(storage.games)}</dd>
          <dt>Pictures</dt><dd>{bytes(storage.pictures)}</dd>
        </dl>
      </section>
    {/if}
    {#if asking}
      <div class="ask" role="alertdialog" aria-label="Delete account">
        <span>Delete your account? Your games, their players' seats, the worlds in your account and your pictures there are deleted, and you are signed out. This can't be undone. Worlds saved in this browser stay.</span>
        <div class="ws-row">
          <button class="ws-btn danger" onclick={remove}>Delete account</button>
          <button class="ws-btn quiet" onclick={() => (asking = false)}>Cancel</button>
        </div>
      </div>
    {:else}
      <button class="ws-btn quiet danger" onclick={() => (asking = true)} disabled={busy}>Delete account</button>
    {/if}
  {/if}
  {#if online.config}
    <section class="kept">
      <b>What's kept where</b>
      {#if online.user}
        <p><b>Your account:</b> the worlds you saved to it or host, their games, and the pictures they use (uploaded by themselves while you are signed in). A world in your account saves each change there a few seconds after you make it.</p>
        <p><b>This browser:</b> every world you open, with its changes and play, saved as you go, also offline. Clearing the browser's site data loses what is only here.</p>
      {:else}
        <p><b>Your account:</b> nothing while you are signed out. Sign in to keep worlds, games and pictures in it.</p>
        <p><b>This browser:</b> everything, for now: every world you open, with its changes, play and pictures, saved as you go. Clearing the browser's site data loses it.</p>
      {/if}
    </section>
  {/if}
  {#if online.notice}<div class="ws-hint warn">{online.notice}</div>{/if}
  {#if error}<div class="ws-hint warn">{error}</div>{/if}
  {#if note}<div class="ws-hint">{note}</div>{/if}
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: var(--z-overlay);
    background: rgba(30, 24, 18, 0.35);
  }
  .box {
    position: fixed;
    z-index: var(--z-overlay);
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(380px, calc(100vw - 32px));
    max-height: calc(100dvh - 48px);
    overflow-y: auto;
    padding: 12px 14px 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 16px;
  }
  p {
    margin: 0;
  }
  .cut {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ws-btn.quiet.danger {
    color: var(--danger);
    align-self: flex-start;
  }
  .ws-btn.quiet.danger:hover:not(:disabled) {
    background: var(--btn-hover);
  }
  .ask {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius);
    font-size: 13px;
  }
  .ask .ws-row {
    flex-wrap: wrap;
  }
  .storage,
  .kept {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 8px;
    border-top: 1px solid var(--line-faint);
    font-size: 13px;
  }
  .kept p {
    color: var(--ink-2);
  }
  /* The share of the space taken: a thin bar. */
  .bar {
    height: 6px;
    border-radius: 999px;
    background: var(--line-faint);
    overflow: hidden;
  }
  .bar > span {
    display: block;
    height: 100%;
    min-width: 2px;
    background: var(--accent);
  }
  .bar > span.full {
    background: var(--warn);
  }
  dl {
    margin: 0;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0 8px;
    color: var(--ink-2);
  }
  dd {
    margin: 0;
    text-align: right;
  }
  a.ws-btn {
    text-decoration: none;
    display: inline-flex;
    justify-content: center;
  }
</style>
