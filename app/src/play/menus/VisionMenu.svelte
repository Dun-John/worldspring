<script lang="ts">
  // Play's Vision menu: this place's fog and dark (kept per place), line of sight (every place), and
  // the hidden caves in view, to show to the players or hide again.
  import type { PlayController } from '../controller';
  import { FOG_COLORS } from '../state';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
  }
  let { play, version }: Props = $props();

  const v = $derived.by(() => {
    void version;
    return { settings: play.settingsHere(), los: play.state.los, place: play.placeName === 'The surface' ? 'Outdoors' : play.placeName, caves: play.secretSitesInView() };
  });

  const checked = (e: Event) => (e.target as HTMLInputElement).checked;
</script>

<div class="ws-opts">
  <label class="ws-opt" title="Players see only what is revealed or seen here">
    <span class="ws-opt-text"><span>Fog of war</span><span class="ws-opt-sub">Here: {v.place}</span></span>
    <input type="checkbox" class="ws-switch" checked={v.settings.fog} onchange={(e) => play.setSettingsHere({ fog: checked(e) })} />
  </label>
  <div class="ws-opt" title="How the fog shows to the players here: a colour, or the map blurred so its rough layout shows">
    <span class="ws-opt-text"><span>Fog look</span><span class="ws-opt-sub">Here: {v.place}</span></span>
    <div class="ws-seg" role="group" aria-label="Fog look">
      {#each FOG_COLORS as c (c.color)}
        <button class="swatch" aria-pressed={(v.settings.look ?? 0) === c.color} title={c.name} aria-label={c.name} onclick={() => play.setSettingsHere({ look: c.color || undefined })}>
          <span style:background={`#${c.color.toString(16).padStart(6, '0')}`}></span>
        </button>
      {/each}
      <button aria-pressed={v.settings.look === 'blur'} title="The map blurred: its rough layout shows, no detail" onclick={() => play.setSettingsHere({ look: 'blur' })}>Blur</button>
    </div>
  </div>
  <label class="ws-opt" title="Characters see only what light reaches">
    <span class="ws-opt-text"><span>Dark</span><span class="ws-opt-sub">Here: {v.place}</span></span>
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
    <div class="ws-opt-head">Hidden caves in view</div>
    <div class="ws-hint" title="Caves the players haven't found show here when the map is over them">None in view.</div>
  {/if}
</div>

<style>
  .ws-seg > .swatch {
    padding: 0 7px;
  }
  .swatch > span {
    width: 14px;
    height: 14px;
    border-radius: 3px;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.25), 0 0 0 1px var(--line);
  }
</style>
