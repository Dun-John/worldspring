<script lang="ts">
  // Play's Vision menu: this place's fog and dark (kept per place), line of sight (every place), and
  // the hidden caves in view, to show to the players or hide again.
  import type { PlayController } from '../controller';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
  }
  let { play, version }: Props = $props();

  const v = $derived.by(() => {
    void version;
    return { settings: play.settingsHere(), los: play.state.los, place: play.placeName, caves: play.secretSitesInView() };
  });

  const checked = (e: Event) => (e.target as HTMLInputElement).checked;
</script>

<div class="ws-opts">
  <label class="ws-opt" title="Players see only what is revealed or seen here">
    <span class="ws-opt-text"><span>Fog of war</span><span class="ws-opt-sub">This place: {v.place}</span></span>
    <input type="checkbox" class="ws-switch" checked={v.settings.fog} onchange={(e) => play.setSettingsHere({ fog: checked(e) })} />
  </label>
  <label class="ws-opt" title="Characters see only what light reaches">
    <span class="ws-opt-text"><span>Dark</span><span class="ws-opt-sub">This place: {v.place}</span></span>
    <input type="checkbox" class="ws-switch" checked={v.settings.dark} onchange={(e) => play.setSettingsHere({ dark: checked(e) })} />
  </label>
  <label class="ws-opt" title="Players see what their tokens see">
    <span class="ws-opt-text"><span>Line of sight</span><span class="ws-opt-sub">Every place</span></span>
    <input type="checkbox" class="ws-switch" checked={v.los} onchange={(e) => play.dispatch({ t: 'settings', los: checked(e) })} />
  </label>

  {#if v.caves.length}
    <div class="ws-opt-head">Hidden caves in view</div>
    {#each v.caves as c (c.site)}
      <div class="ws-opt">
        <span class="ws-opt-text">{c.name}</span>
        <button class="ws-btn" aria-pressed={c.found} title={c.found ? 'Hide it from the players again' : 'Show its mouth and its way in to the players (or right-click the mouth)'} onclick={() => play.revealSecret(c.site, !c.found)}>{c.found ? 'Hide' : 'Show'}</button>
      </div>
    {/each}
  {:else}
    <div class="ws-opt" title="Caves the players haven't found show here when the map is over them">
      <span class="ws-opt-text"><span>Hidden caves</span><span class="ws-opt-sub">None in view</span></span>
    </div>
  {/if}
</div>
