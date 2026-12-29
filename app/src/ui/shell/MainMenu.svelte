<script lang="ts">
  // The ☰ menu: a new world, the saved ones (World › Library), downloading this one, resetting a play session (while one is on), the account (on a site that serves rooms), the
  // keyboard shortcuts, the tool hints, the Discord and
  // the look and the performance stats. Everything else lives in the sections.
  import { onMount } from 'svelte';
  import type { WorldFile } from '../../gen/protocol';
  import { online, probeOnline } from '../../online/online.svelte';
  import Icon from '../Icon.svelte';
  import { theme, type ThemePref } from '../theme.svelte';
  import { shell } from './layout.svelte';
  import { radios } from '../roving';

  interface Props {
    world: WorldFile;
    onNewWorld: () => void;
    /** World › Library: saving this world, and opening another. */
    onWorlds: () => void;
    /** Download this world's file. */
    onDownload: () => void;
    /** Clear the play session's tokens, shapes, fog and explored hexes (null: no session on). */
    onResetSession: (() => void) | null;
    onClose: () => void;
  }
  let { world, onNewWorld, onWorlds, onDownload, onResetSession, onClose }: Props = $props();
  /** Reset the session asks once more before it clears. */
  let confirmReset = $state(false);

  const size = $derived(`${(world.params.width_mi ?? 1200).toLocaleString()} × ${(world.params.height_mi ?? 900).toLocaleString()} mi`);
  const touchOnly = typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches;

  // (Whether this site serves rooms, and who is signed in: asked once per page; the Online rows show
  // once the answer is in.)
  onMount(() => void probeOnline());

  const LOOKS: [ThemePref, string, string][] = [
    ['light', 'Parchment', 'Light parchment panels'],
    ['dark', 'Dark', 'Dark leather panels'],
    ['auto', 'Device', "Follow this device's light or dark setting"],
  ];

  function act(fn: () => void) {
    onClose();
    fn();
  }
</script>

<div class="scrim" role="presentation" onclick={onClose}></div>
<div class="menu ws-panel" role="menu" aria-label="Menu">
  <div class="head">
    <div class="brand">Worldspring</div>
    <div class="ws-muted">Seed {world.seed} · {size}</div>
  </div>
    <div class="blk">This world</div>
    <button role="menuitem" onclick={() => act(onNewWorld)}><Icon name="globe" /> New world<span class="sub">seed and settings</span></button>
    <button role="menuitem" onclick={() => act(onWorlds)}><Icon name="folder" /> Open or save worlds…</button>
    <button role="menuitem" onclick={() => act(onDownload)}><Icon name="download" /> Download this world</button>
    {#if onResetSession}
      {#if confirmReset}
        <div class="confirm" role="alertdialog">
          <span>Clear every token, shape, fog and explored hex?</span>
          <div class="btns">
            <button class="ws-btn danger" onclick={() => act(onResetSession)}>Clear</button>
            <button class="ws-btn" onclick={() => (confirmReset = false)}>Cancel</button>
          </div>
        </div>
      {:else}
        <button role="menuitem" class="danger" onclick={() => (confirmReset = true)} title="Clear every token, shape, fog and explored hex for this world"><Icon name="rotate-cw" /> Clear the session…</button>
      {/if}
    {/if}
    {#if online.config}
      <div class="blk">Online</div>
      <button role="menuitem" onclick={() => act(() => (shell.account = true))}><Icon name="user" /> Account<span class="sub cut">{online.user ? `signed in as ${online.user.name}` : 'sign in to host online'}</span></button>
    {/if}
    <div class="blk">Help</div>
    {#if !touchOnly}<button role="menuitem" onclick={() => act(() => (shell.help = true))}><Icon name="keyboard" /> Keyboard shortcuts<kbd class="ws-kbd">?</kbd></button>{/if}
    <button role="menuitem" onclick={() => act(() => shell.hintsAgain())}><Icon name="eye" /> Show tool hints again</button>
    <a role="menuitem" href="https://discord.gg/8ZS4nHWWVv" target="_blank" rel="noopener" onclick={onClose}><Icon name="chat" /> Discord community<span class="sub">help, ideas, bugs</span></a>
    <div class="blk">Display</div>
    <div class="look">
      <Icon name="moon" /> Look
      <div class="ws-seg" role="radiogroup" use:radios aria-label="Look">
        {#each LOOKS as [v, label, tip] (v)}
          <button role="radio" aria-checked={theme.pref === v} class:on={theme.pref === v} title={tip} onclick={() => theme.set(v)}>{label}</button>
        {/each}
      </div>
    </div>
    <label class="row">
      <Icon name="activity" /> Performance stats
      <input type="checkbox" class="ws-switch" checked={shell.stats} onchange={(e) => shell.setStats(e.currentTarget.checked)} />
    </label>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: var(--z-menu);
  }
  .menu {
    position: absolute;
    z-index: var(--z-menu);
    top: calc(var(--tap) + 12px);
    left: 0;
    width: 280px;
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 1px;
    box-shadow: var(--shadow-lg);
    background: var(--paper-solid);
  }
  .menu button.danger:not(.ws-btn) {
    color: var(--danger);
  }
  .head {
    padding: 4px 8px 8px;
    border-bottom: 1px solid var(--line-faint);
    margin-bottom: 4px;
  }
  .brand {
    font-weight: bold;
    font-size: 16px;
    letter-spacing: 0.04em;
  }
  .menu > button:not(.ws-btn),
  .menu > a,
  .row,
  .look {
    all: unset;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: calc(var(--tap) + 4px);
    padding: 3px 8px;
    border-radius: var(--radius-sm);
    cursor: pointer;
    color: var(--ink);
  }
  .menu > button:not(.ws-btn):hover,
  .menu > a:hover,
  .row:hover,
  .menu > button:not(.ws-btn):focus-visible,
  .menu > a:focus-visible {
    background: var(--btn-hover);
  }
  .sub {
    margin-left: auto;
    font-size: 11px;
    color: var(--ink-3);
  }
  .cut {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  kbd,
  .row input {
    margin-left: auto;
  }
  .look {
    cursor: default;
  }
  .look .ws-seg {
    flex: 1;
    margin-left: 6px;
    font-size: 12px;
  }
  .look .ws-seg > button {
    flex: auto;
    padding: 0 5px;
  }
  .confirm {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px 8px;
    font-size: 12px;
  }
  .confirm .btns {
    display: flex;
    gap: 6px;
  }
  .blk {
    padding: 8px 8px 2px;
    font-size: 11px;
    font-weight: bold;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--ink-3);
  }
</style>
