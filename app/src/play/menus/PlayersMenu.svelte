<script lang="ts">
  // Play's Players menu: the party (the PC tokens; Find centres the view on one), who is connected
  // (over a room), what the players' view does (free, following me, the party, locked) and the
  // players' window for a second screen. (The online game and kicking are the Online menu.)
  import type { PlayController } from '../controller';
  import { roleOf } from '../state';
  import Icon from '../../ui/Icon.svelte';
  import { shell } from '../../ui/shell/layout.svelte';
  import { online } from '../../online/online.svelte';
  import { radios } from '../../ui/roving';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
    /** Go to a token on another floor or place. */
    onGo: (id: string) => void;
  }
  let { play, version, onGo }: Props = $props();

  const v = $derived.by(() => {
    void version;
    return {
      players: play.players,
      follow: play.follow,
      lock: play.lock,
      target: play.followTarget,
      following: play.followedToken?.name ?? null,
      hosting: play.hosting,
      seats: play.seatList(),
      here: play.place?.loc ?? null,
      /** What the players' view does now (Free when nothing else is on). */
      mode: (play.lock ? 'lock' : play.followTarget === 'party' ? 'party' : play.follow ? 'me' : 'free') as 'free' | 'me' | 'party' | 'lock',
      /** The names of each seat's tokens (a seat with none is watching). */
      owned: Object.values(play.state.tokens).reduce((m, t) => {
        if (t.owner) m.set(t.owner, [...(m.get(t.owner) ?? []), t.name || 'a token']);
        return m;
      }, new Map<string, string[]>()),
      pcs: Object.values(play.state.tokens).filter((t) => t.kind === 'character' && roleOf(t) === 'pc'),
    };
  });

  const seatName = (id: string | undefined) => (id ? (v.seats.find((s) => s.id === id)?.name ?? null) : null);
  const hex = (c: number) => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;

  /** Centre the view on a token on the place shown (the zoom kept, unless a square is under 8 px). */
  function find(id: string) {
    const here = play.place;
    const t = play.state.tokens[id];
    if (!t) return;
    if (!here || t.loc !== here.loc) return onGo(id);
    const [cx, cy] = here.toWorld(t.x, t.y);
    const cam = play.view.cam;
    play.view.flyTo({ cx, cy, zoom: 5 * cam.ppf < 8 ? Math.log2(40 / 5) : cam.zoom });
  }
  /** What each kind of view does, shown for the one chosen. */
  const VIEW_HINT = {
    free: 'Players move their own view',
    me: 'Their view goes where you look, now and as you move',
    party: 'Their view goes where the PCs are and keeps them all in sight',
    lock: 'Their view goes where you look, and they can’t move it',
  };
</script>

<div class="ws-opts">
  <div class="ws-opt-head">Party</div>
  {#if v.pcs.length > 1}
    <div class="ws-opt">
      <span class="ws-opt-text"><span>Select the party here</span><span class="ws-opt-sub">Stairs carry the selection along</span></span>
      <button class="ws-btn" onclick={() => play.selectParty()} title="Select every player character on this floor">Select</button>
    </div>
  {/if}
  {#each v.pcs as t (t.id)}
    {@const who = seatName(t.owner)}
    <div class="ws-opt">
      <i class="pc" style:background={hex(t.color)}></i>
      <span class="ws-opt-text"><span>{t.name || 'Player character'}</span>{#if who}<span class="ws-opt-sub">{who}</span>{/if}</span>
      <button class="ws-btn" onclick={() => find(t.id)} title={t.loc === v.here ? 'Centre your view on this token' : 'Go to this token, on another floor or place'}>{t.loc === v.here ? 'Find' : 'Go to'}</button>
    </div>
  {:else}
    <div class="ws-hint">No player characters yet. Place one with the Token tool (PC).</div>
  {/each}
  {#if v.hosting}
    <div class="ws-opt-head">Connected</div>
    {#each v.seats as s (s.id)}
      <div class="ws-opt">
        <i class="pc" class:on={s.online} title={s.online ? 'Connected' : 'Not connected'}></i>
        <span class="ws-opt-text" title={s.name}><span>{s.name}</span><span class="ws-opt-sub">{v.owned.get(s.id)?.join(', ') ?? 'watching'}</span></span>
      </div>
    {:else}
      <div class="ws-hint">No one has joined yet.</div>
    {/each}
  {/if}
  <div class="ws-opt-head">What they see</div>
  <div class="ws-opt choice">
    <div class="ws-seg tight" role="radiogroup" use:radios={{ hold: true }} aria-label="The players' view">
      <button class:on={v.mode === 'free'} role="radio" aria-checked={v.mode === 'free'} onclick={() => play.setFollow(false, false)} title={VIEW_HINT.free}>Free</button>
      <button class:on={v.mode === 'me'} role="radio" aria-checked={v.mode === 'me'} onclick={() => play.setFollow(true, false)} title={VIEW_HINT.me}>Follow me</button>
      <button class:on={v.mode === 'party'} role="radio" aria-checked={v.mode === 'party'} onclick={() => play.setFollowTarget('party')} title={VIEW_HINT.party}>Follow party</button>
      <button class:on={v.mode === 'lock'} role="radio" aria-checked={v.mode === 'lock'} onclick={() => play.setFollow(true, true)} title={VIEW_HINT.lock}><Icon name="lock" size={14} /> Locked</button>
    </div>
    {#if v.mode in VIEW_HINT}<span class="ws-opt-sub">{VIEW_HINT[v.mode as keyof typeof VIEW_HINT]}</span>{/if}
  </div>
  {#if v.following !== null}
    <div class="ws-opt">
      <span class="ws-opt-text"><span>Following <b>{v.following || 'a token'}</b></span></span>
      <button class="ws-btn" onclick={() => play.setFollowTarget(null)} title="Their view follows yours again">Stop</button>
    </div>
  {/if}
  <div class="ws-opt">
    <span class="ws-opt-text"><span>Players' window</span><span class="ws-opt-sub">{#if v.players}<i class="dot"></i> Open{:else}For a second screen{/if}</span></span>
    <button class="ws-btn" onclick={() => play.openPlayerWindow()} title="A window for a second screen or a projector: it shows only what the players may see">Open</button>
  </div>
  {#if online.config}
    <div class="ws-opt">
      <span class="ws-opt-text"><span>Players on other screens</span><span class="ws-opt-sub">Invite them from Online</span></span>
      <button class="ws-btn" onclick={() => (shell.playMenu = 'online')}>Online</button>
    </div>
  {/if}
</div>

<style>
  .tight > button {
    padding: 0 2px;
    font-size: 12px;
  }
  .pc {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: #8a8a8a;
  }
  .pc.on {
    background: #3d8a4a;
  }
  .dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #3d8a4a;
  }
</style>
