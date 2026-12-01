<script lang="ts">
  // Play's Players menu: what the players' view does (free, following, locked), showing them your
  // view once, and the players' window for a second screen. (The online game is the Online menu.)
  import type { PlayController } from '../controller';
  import Icon from '../../ui/Icon.svelte';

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

<div class="ws-opts">
  <div class="ws-opt choice">
    <span class="ws-opt-text">What they see</span>
    <div class="ws-seg tight" role="radiogroup" aria-label="The players' view">
      <button class:on={!v.follow && !v.lock && !v.target} onclick={() => play.setFollow(false, false)} title="Players move their own view">Free</button>
      <button class:on={v.follow && !v.lock} onclick={() => play.setFollow(true, false)} title="Their view goes where you look">Follow me</button>
      <button class:on={v.target === 'party'} onclick={() => play.setFollowTarget('party')} title="Their view goes where the PCs are and keeps them all in sight">Follow party</button>
      <button class:on={v.lock} onclick={() => play.setFollow(true, true)} title="Their view goes where you look, and they can't move it"><Icon name="lock" size={14} /> Locked</button>
    </div>
  </div>
  {#if v.following !== null}
    <div class="ws-opt">
      <span class="ws-opt-text"><span>Following <b>{v.following || 'a token'}</b></span></span>
      <button class="ws-btn" onclick={() => play.setFollowTarget(null)} title="Their view follows yours again">Stop</button>
    </div>
  {/if}
  <div class="ws-opt">
    <span class="ws-opt-text"><span>Show them my view</span><span class="ws-opt-sub">Moves their view to yours, once</span></span>
    <button class="ws-btn" onclick={() => play.sendCamera(true)} title="Bring the players' view to yours, once">Show</button>
  </div>
  <div class="ws-opt">
    <span class="ws-opt-text"><span>Players' window</span><span class="ws-opt-sub">{#if v.players}<i class="dot"></i> Open{:else}For a second screen{/if}</span></span>
    <button class="ws-btn" onclick={() => play.openPlayerWindow()} title="A window for a second screen or a projector: it shows only what the players may see">Open</button>
  </div>
</div>

<style>
  .tight > button {
    padding: 0 2px;
    font-size: 12px;
  }
  .dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #3d8a4a;
  }
</style>
