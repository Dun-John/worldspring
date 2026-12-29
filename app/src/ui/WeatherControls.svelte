<script lang="ts">
  // The weather's settings: off, a kind set by hand, or random for the place (with its pace and
  // "Roll now"), how heavy, and what is shown now with the climate it fits. In Layers (the weather
  // as set here) and in Play's Weather menu (the session's, sent to the players).
  import { KINDS, LABEL, climateWords, windWords, type Climate, type Pace, type Weather, type WeatherKind, type WeatherMode } from '../render/weather/model';
  import type { WeatherSettings } from '../render/weather/store.svelte';
  import { radios } from './roving';

  interface Props {
    settings: WeatherSettings;
    onChange: (change: Partial<WeatherSettings>) => void;
    onRoll: () => void;
    shown: Weather | null;
    climate: Climate | null;
  }
  let { settings, onChange, onRoll, shown, climate }: Props = $props();

  const MODES: [WeatherMode, string][] = [
    ['off', 'Off'],
    ['manual', 'By hand'],
    ['random', 'Random'],
  ];
  const PACES: [Pace, string][] = [
    ['slow', 'Slow'],
    ['normal', 'Normal'],
    ['fast', 'Fast'],
  ];
  const heaviness = (s: number) => (s < 0.35 ? 'light' : s < 0.7 ? 'moderate' : 'heavy');
</script>

<div class="weather">
  <div class="ws-seg" role="radiogroup" use:radios={{ hold: true }} aria-label="Weather">
    {#each MODES as [m, label] (m)}
      <button role="radio" aria-checked={settings.mode === m} class:on={settings.mode === m} onclick={() => onChange({ mode: m })}>{label}</button>
    {/each}
  </div>
  {#if settings.mode === 'manual'}
    <label class="row">
      <span class="text">Weather</span>
      <select class="ws-input" value={settings.kind} onchange={(e) => onChange({ kind: e.currentTarget.value as WeatherKind })}>
        {#each KINDS as k (k)}<option value={k}>{LABEL[k]}</option>{/each}
      </select>
    </label>
  {/if}
  {#if settings.mode !== 'off'}
    <label class="ws-slider"><span>{settings.mode === 'random' ? 'Heavier' : 'Strength'}</span><output>{Math.round(settings.strength * 100)}%</output><input type="range" min="0.05" max="1" step="0.05" value={settings.strength} oninput={(e) => onChange({ strength: Number(e.currentTarget.value) })} /></label>
  {/if}
  {#if settings.mode === 'random'}
    <div class="row pace">
      <span class="text">Changes</span>
      <div class="ws-seg tight" role="radiogroup" use:radios={{ hold: true }} aria-label="Pace">
        {#each PACES as [p, label] (p)}
          <button role="radio" aria-checked={settings.pace === p} class:on={settings.pace === p} onclick={() => onChange({ pace: p })} title={`About every ${p === 'slow' ? 12 : p === 'normal' ? 6 : 3} minutes`}>{label}</button>
        {/each}
      </div>
      <button class="ws-btn quiet" onclick={onRoll} title="Draw the next weather for this place now">Roll now</button>
    </div>
  {/if}
  {#if settings.mode !== 'off'}
    <p class="ws-muted readout">
      {#if shown && shown.kind !== 'clear'}{LABEL[shown.kind]}, {heaviness(shown.strength)}, wind {windWords(shown.wind)}{:else if shown}Clear skies{:else}Waiting for the map…{/if}
      {#if settings.mode === 'random' && climate}<br />Fits the place: {climateWords(climate)}{/if}
      <br /><span class="note">Only on the map outdoors; not inside buildings or underground.</span>
    </p>
  {/if}
</div>

<style>
  .weather {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .text {
    flex: 1;
  }
  /* (Whole words on the buttons: Roll now goes under them when there is no room beside.) */
  .pace {
    flex-wrap: wrap;
  }
  .pace .tight > button {
    flex: none;
    padding: 0 8px;
  }
  .pace > :last-child {
    margin-left: auto;
  }
  .readout {
    margin: 2px 0 0;
    font-size: 0.85em;
    line-height: 1.35;
  }
  .note {
    opacity: 0.8;
  }
</style>
