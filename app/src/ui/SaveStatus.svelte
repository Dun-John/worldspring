<script lang="ts">
  // Where the open world's changes are kept (saveStatus.svelte.ts): a line with its button (World ›
  // Library, Play's Online menu), or, `compact`, a small chip on the map that opens the Library. The
  // tooltip says what is kept where.
  import { account, retrySave, saveToAccount, saveWords } from '../online/saveStatus.svelte';
  import { online } from '../online/online.svelte';
  import Icon from './Icon.svelte';
  import { shell } from './shell/layout.svelte';

  interface Props {
    /** The chip: icon and a few words; clicking it calls `onOpen`. */
    compact?: boolean;
    /** One menu row (`.ws-opt`, Play's Online menu): the words left, the button right. */
    row?: boolean;
    onOpen?: () => void;
    /** "Save to account" (the first time): instead of saving under the default name. */
    onSave?: () => void;
  }
  let { compact = false, row = false, onOpen, onSave }: Props = $props();

  // ("Saved … just now" moves on.)
  let now = $state(Date.now());
  $effect(() => {
    if (account.kind !== 'saved') return;
    const t = setInterval(() => (now = Date.now()), 20000);
    return () => clearInterval(t);
  });
  const words = $derived(saveWords(account.kind, now));
  let note = $state('');
  let working = $state(false);

  async function act() {
    note = '';
    if (words.action === 'sign-in') shell.account = true;
    else if (words.action === 'retry') retrySave();
    else if (words.action === 'save') {
      if (onSave) return onSave();
      working = true;
      note = await saveToAccount();
      working = false;
    }
  }
</script>

{#if compact}
  {#if online.config}
    <button class="ws-chip save-chip" class:bad={account.kind === 'failed'} onclick={onOpen} title={`${words.text}. ${words.tip}`} aria-label={`${words.text}: open the Library`}>
      <Icon name={words.icon} size={14} /><span>{words.short}</span>
    </button>
  {/if}
{:else if row}
  <!-- (The account and where the changes are kept, in one row: signed out, one Sign in button.) -->
  <div class="ws-opt" class:warn={account.kind === 'failed'}>
    <span class="ws-opt-text" title={words.tip}>
      <span>{online.user ? online.user.name : 'Not signed in'}</span>
      <span class="ws-opt-sub">{note || (online.user ? words.text : 'This world is only in this browser')}</span>
    </span>
    {#if !online.user}
      <button class="ws-btn" onclick={() => (shell.account = true)}>Sign in</button>
    {:else if words.action === 'save' || words.action === 'retry'}
      <button class="ws-btn" onclick={act} disabled={working}>{working ? 'Saving…' : words.actionLabel}</button>
    {:else}
      <button class="ws-btn" onclick={() => (shell.account = true)}>Account</button>
    {/if}
  </div>
{:else}
  <div class="save-status" class:bad={account.kind === 'failed'}>
    <div class="ws-row">
      <span class="what" title={words.tip}><Icon name={words.icon} size={16} /><span>{words.text}</span></span>
      {#if words.action}
        <button class="ws-btn" class:primary={words.action !== 'sign-in'} onclick={act} disabled={working}>{working ? 'Saving…' : words.actionLabel}</button>
      {/if}
    </div>
    <div class="ws-muted tip">{words.tip}</div>
    {#if note}<div class="note">{note}</div>{/if}
  </div>
{/if}

<style>
  /* As tall as the breadcrumbs beside it. */
  .save-chip {
    flex: none;
    /* (The bar it sits in lets clicks through to the map.) */
    pointer-events: auto;
    min-height: 22px;
    padding: 1px 9px;
    color: var(--ink-2);
    background: rgba(243, 236, 216, 0.88);
    border-color: rgba(58, 50, 42, 0.45);
  }
  .save-chip.bad {
    color: var(--warn);
  }
  .save-status {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .what {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: bold;
  }
  .bad .what {
    color: var(--warn);
  }
  .tip {
    font-size: 12px;
  }
  .note {
    color: var(--danger);
    font-size: 12px;
  }
</style>
