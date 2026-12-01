<script lang="ts">
  // Play's Players menu: what the players' view does (free, following, locked), the players'
  // window for a second screen, and the online game.
  import type { PlayController } from '../controller';
  import Icon from '../../ui/Icon.svelte';
  import OnlineCard from '../OnlineCard.svelte';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
  }
  let { play, version }: Props = $props();

  const v = $derived.by(() => {
    void version;
    return {
      players: play.players,
      follow: play.follow,
      lock: play.lock,
      target: play.followTarget,
      following: play.followedToken?.name ?? null,
    };
  });
</script>

<section>
  <div class="ws-label">What the players see</div>
  <div class="ws-seg tight" role="radiogroup" aria-label="The players' view">
    <button class:on={!v.follow && !v.lock && !v.target} onclick={() => play.setFollow(false, false)} title="Players move their own view">Free</button>
    <button class:on={v.follow && !v.lock} onclick={() => play.setFollow(true, false)} title="Their view goes where you look">Follow me</button>
    <button class:on={v.target === 'party'} onclick={() => play.setFollowTarget('party')} title="Their view goes where the PCs are and keeps them all in sight">Follow party</button>
    <button class:on={v.lock} onclick={() => play.setFollow(true, true)} title="Their view goes where you look, and they can't move it"><Icon name="lock" size={14} /> Locked</button>
  </div>
  {#if v.following !== null}
    <div class="ws-row following">
      <Icon name="eye" size={16} /><span class="ws-grow">Following <b>{v.following || 'a token'}</b></span>
      <button class="ws-btn quiet" onclick={() => play.setFollowTarget(null)} title="Their view follows yours again">Stop</button>
    </div>
  {/if}
  <button class="ws-btn" onclick={() => play.sendCamera(true)} title="Bring the players' view to yours, once"><Icon name="eye" size={16} /> Show my view</button>
</section>

<section>
  <div class="ws-label">Second screen</div>
  <div class="ws-row">
    <button class="ws-btn ws-grow" onclick={() => play.openPlayerWindow()} title="A window for a second screen or a projector: it shows only what the players may see"><Icon name="monitor" size={16} /> Open the players’ window</button>
    {#if v.players}<span class="open"><i></i> Open</span>{/if}
  </div>
</section>

<OnlineCard {play} {version} />

<style>
  .tight > button {
    padding: 0 2px;
    font-size: 12px;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 6px;
    border-top: 1px solid var(--line-faint);
    padding-top: 8px;
  }
  section:first-child {
    border-top: none;
    padding-top: 0;
  }
  .following {
    align-items: center;
    gap: 6px;
    font-size: 13px;
    color: var(--ink-2);
  }
  .open {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    color: var(--ink-2);
  }
  .open i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #3d8a4a;
  }
</style>
