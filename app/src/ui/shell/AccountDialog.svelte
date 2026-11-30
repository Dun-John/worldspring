<script lang="ts">
  // The account on the site that serves this app (☰ › Account, Play's "Sign in to host online", the
  // Library's "You were signed out"): sign in with a provider or the password, sign out, delete the
  // account.
  import { onMount, tick } from 'svelte';
  import Icon from '../Icon.svelte';
  import { deleteAccount, login, logout, online, probeOnline, signInUrl, spaceError } from '../../online/online.svelte';
  import { refreshRooms, signedOut } from '../../online/rooms.svelte';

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
    void probeOnline().then(tick).then(() => {
      if (!box) return;
      const first = box.querySelector<HTMLElement>('input[type=password]') ?? box.querySelector<HTMLElement>('a.ws-btn') ?? box.querySelector<HTMLElement>('header button');
      first?.focus();
    });
    return () => {
      if (before?.isConnected) before.focus();
    };
  });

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
      note = 'Your account and everything it kept on this server are deleted.';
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
    <p class="ws-hint">An account on this server keeps worlds here and hosts games for players on other screens.</p>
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
    {#if asking}
      <div class="ask" role="alertdialog" aria-label="Delete account">
        <span>Delete your account on this server? Your games, their players' seats, your saved worlds and your pictures here are deleted, and you are signed out. This can't be undone. Worlds saved in this browser stay.</span>
        <div class="ws-row">
          <button class="ws-btn danger" onclick={remove}>Delete account</button>
          <button class="ws-btn quiet" onclick={() => (asking = false)}>Cancel</button>
        </div>
      </div>
    {:else}
      <button class="ws-btn quiet danger" onclick={() => (asking = true)} disabled={busy}>Delete account</button>
    {/if}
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
  a.ws-btn {
    text-decoration: none;
    display: inline-flex;
    justify-content: center;
  }
</style>
