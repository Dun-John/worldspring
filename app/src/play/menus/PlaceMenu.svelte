<script lang="ts">
  // Play's This place menu: this location's fog and dark (kept per location), and the hidden caves
  // in view, to show to the players or hide again.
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
    return { settings: play.settingsHere(), place: play.placeName, caves: play.secretSitesInView() };
  });

  const checked = (e: Event) => (e.target as HTMLInputElement).checked;
</script>

<section>
  <div class="ws-label here" title="Fog, dark, tokens and doors are kept per location">This location<span class="place"> · {v.place}</span></div>
  <label class="ws-switchrow" title="Players see only what is revealed or seen here"><Icon name="cloud" size={16} /><span class="ws-grow">Fog of war</span><input type="checkbox" class="ws-switch" checked={v.settings.fog} onchange={(e) => play.setSettingsHere({ fog: checked(e) })} /></label>
  <label class="ws-switchrow" title="Characters see only what light reaches"><Icon name="moon" size={16} /><span class="ws-grow">Dark</span><input type="checkbox" class="ws-switch" checked={v.settings.dark} onchange={(e) => play.setSettingsHere({ dark: checked(e) })} /></label>
</section>

<section>
  <div class="ws-label">Hidden caves in view</div>
  {#each v.caves as c (c.site)}
    <div class="ws-row">
      <span class="ws-grow">{c.name}</span>
      <button class="ws-btn" aria-pressed={c.found} title={c.found ? 'Hide it from the players again' : 'Show its mouth and its way in to the players (or right-click the mouth)'} onclick={() => play.revealSecret(c.site, !c.found)}>{c.found ? 'Hide' : 'Reveal'}</button>
    </div>
  {:else}
    <div class="ws-hint">None in view. Caves the players haven't found show here when the map is over them.</div>
  {/each}
</section>

<style>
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
  .here {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .place {
    text-transform: none;
    letter-spacing: 0;
    font-style: italic;
  }
</style>
