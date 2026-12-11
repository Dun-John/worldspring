<script lang="ts">
  import { kbd } from './layout.svelte';
  // The turn inside a building or site, as one capsule: a quarter anticlockwise, the compass, a
  // quarter clockwise. The compass's needle points where north is on the screen; pressed, it turns
  // the plan north up, or, once turned any way, puts the map back as it lies. In the map controls
  // (`map`) and in the players' window's bar (`bar`).
  import Icon from '../Icon.svelte';

  interface Props {
    northUp: boolean;
    quarter: number;
    /** The view's turn (radians, clockwise: `Camera.turn`): where the needle points. */
    angle: number;
    setNorthUp: (on: boolean) => void;
    /** Turn by quarters (0: back to the map as it lies). */
    turn: (d: number) => void;
    variant?: 'map' | 'bar';
    /** Bigger, for fingers. */
    big?: boolean;
  }
  let { northUp, quarter, angle, setNorthUp, turn, variant = 'map', big = false }: Props = $props();

  const turned = $derived(northUp || !!quarter);
  const tip = $derived(turned ? 'Back to the map as it lies (Shift+N)' : 'Turn the plan north up (Shift+N)');
  // (Unwound, so a step from 270° to 0° turns a quarter rather than back round.)
  let unwound = 0;
  const shown = $derived.by(() => {
    const deg = (angle * 180) / Math.PI;
    unwound += ((((deg - unwound) % 360) + 540) % 360) - 180;
    return unwound;
  });
</script>

<div class="turn {variant}" class:big role="group" aria-label="Turn the plan">
  <button class="step" onclick={() => turn(-1)} aria-label="Turn anticlockwise" title={`Turn a quarter anticlockwise${kbd(' (Shift+←)')}`}><Icon name="rotate-ccw" size={15} /></button>
  <button class="compass" class:on={turned} onclick={() => (turned ? turn(0) : setNorthUp(true))} aria-label={tip} aria-pressed={turned} title={tip}>
    <svg viewBox="0 0 24 24" width={big ? 26 : 22} height={big ? 26 : 22} aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.45" />
      <g class="needle" style:transform="rotate({shown}deg)">
        <path d="M12 3.5 15 12H9Z" class="n" />
        <path d="M9 12h6l-3 8.5Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
      </g>
    </svg>
  </button>
  <button class="step" onclick={() => turn(1)} aria-label="Turn clockwise" title={`Turn a quarter clockwise${kbd(' (Shift+→)')}`}><Icon name="rotate-cw" size={15} /></button>
</div>

<style>
  .turn {
    display: flex;
    align-items: stretch;
    height: 36px;
  }
  .turn.map {
    background: var(--paper-solid);
    border: 1px solid var(--line);
    border-radius: 999px;
    box-shadow: var(--shadow);
    overflow: hidden;
  }
  .turn.big {
    height: 44px;
  }
  .turn.bar {
    height: 44px;
    padding-right: 2px;
    margin-right: 2px;
    border-right: 1px solid var(--panel-line);
  }
  button {
    display: grid;
    place-items: center;
    padding: 0;
    color: var(--ink);
    background: transparent;
    border: 0;
    cursor: pointer;
  }
  .step {
    width: 28px;
    opacity: 0.6;
  }
  .big .step,
  .bar .step {
    width: 32px;
  }
  .step:hover,
  .step:focus-visible {
    opacity: 1;
  }
  .compass {
    width: 36px;
    border-radius: 999px;
  }
  .big .compass,
  .bar .compass {
    width: 44px;
  }
  .map button:hover {
    background: var(--btn-hover);
  }
  .bar button {
    border-radius: 6px;
  }
  .bar button:hover {
    background: var(--btn-hover);
  }
  .compass.on {
    color: var(--accent-ink);
    background: var(--accent);
  }
  .compass.on:hover {
    background: var(--accent);
    filter: brightness(1.08);
  }
  button:focus-visible {
    outline: 2px solid var(--line);
    outline-offset: -2px;
  }
  .needle {
    transform-origin: 12px 12px;
    transition: transform 0.25s ease;
  }
  .n {
    fill: currentColor;
  }
  @media (prefers-reduced-motion: reduce) {
    .needle {
      transition: none;
    }
  }
</style>
