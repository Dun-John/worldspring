<script lang="ts">
  // Play's Weather menu: the session's weather over the surface, set by hand or random for the
  // place the GM looks at, sent to the players' windows (looks only: sight and going are unchanged).
  import type { PlayController } from '../controller';
  import WeatherControls from '../../ui/WeatherControls.svelte';
  import { weatherStore } from '../../render/weather/store.svelte';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
  }
  let { play, version }: Props = $props();

  const settings = $derived.by(() => {
    void version;
    return play.weatherSettings;
  });
</script>

<div class="ws-opts">
  <div class="ws-opt-head">Weather on the map, the players see it too</div>
  <WeatherControls {settings} onChange={(c) => play.setWeather(c)} onRoll={() => weatherStore.onRoll()} shown={weatherStore.shown} climate={weatherStore.climate} />
</div>
