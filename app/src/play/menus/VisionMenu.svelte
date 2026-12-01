<script lang="ts">
  // Play's Vision menu: this place's fog and dark (kept per place), line of sight (every place), and
  // the hidden items here (tokens, secret doors, caves in view), to show to the players or hide again.
  import type { HiddenItem, PlayController } from '../controller';
  import { FOG_COLORS } from '../state';
  import Icon from '../../ui/Icon.svelte';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
  }
  let { play, version }: Props = $props();

  // (Folded each time the menu opens. Tokens shown from the list stay in it, to hide again, until it closes.)
  let open = $state(false);
  let kept = $state<string[]>([]);
  // The caves in view follow the camera: looked at every 250 ms while the list is open, and the
  // list made again once the camera has stopped somewhere new.
  let camTick = $state(0);
  $effect(() => {
    if (!open) return;
    const key = () => {
      const c = play.view.cam;
      return `${c.cx.toFixed(0)},${c.cy.toFixed(0)},${c.zoom.toFixed(2)}`;
    };
    let shown = key();
    let last = shown;
    const timer = setInterval(() => {
      const k = key();
      if (k === last && k !== shown) [shown, camTick] = [k, camTick + 1];
      last = k;
    }, 250);
    return () => clearInterval(timer);
  });

  const v = $derived.by(() => {
    void version;
    return { settings: play.settingsHere(), los: play.state.los, place: play.placeName === 'The surface' ? 'Outdoors' : play.placeName };
  });
  const hidden = $derived.by(() => {
    void version;
    void camTick;
    const h = play.hiddenInView(8, new Set(kept));
    return { ...h, count: h.items.filter((i) => !i.found).length };
  });

  const KIND = { token: 'Token', door: 'Secret door', cave: 'Cave' } as const;
  function toggle(h: HiddenItem) {
    if (h.kind === 'token') {
      if (!kept.includes(h.id)) kept = [...kept, h.id];
      play.updateToken(h.id, { hidden: h.found });
    } else if (h.kind === 'door') play.revealDoor(Number(h.id), !h.found);
    else play.revealSecret(h.id, !h.found);
  }

  const checked = (e: Event) => (e.target as HTMLInputElement).checked;
</script>

<div class="ws-opts">
  <div class="ws-opt-head">This place: {v.place}</div>
  <label class="ws-opt" title="Players see only what is revealed or seen here">
    <span class="ws-opt-text"><span>Fog of war</span></span>
    <input type="checkbox" class="ws-switch" checked={v.settings.fog} onchange={(e) => play.setSettingsHere({ fog: checked(e) })} />
  </label>
  <div class="ws-opt" title="How the fog shows to the players here: a colour, or the map blurred so its rough layout shows">
    <span class="ws-opt-text"><span>Fog look</span></span>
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
    <span class="ws-opt-text"><span>Darkness</span><span class="ws-opt-sub">Only what light reaches is seen</span></span>
    <input type="checkbox" class="ws-switch" checked={v.settings.dark} onchange={(e) => play.setSettingsHere({ dark: checked(e) })} />
  </label>
  <div class="ws-opt-head">Every place</div>
  <label class="ws-opt" title="Players see what their tokens see">
    <span class="ws-opt-text"><span>Line of sight</span></span>
    <input type="checkbox" class="ws-switch" checked={v.los} onchange={(e) => play.dispatch({ t: 'settings', los: checked(e) })} />
  </label>

  <details class="ws-group" bind:open>
    <summary>Hidden items{#if hidden.count}<span class="count" title="{hidden.count} hidden from the players">{hidden.count}</span>{/if}</summary>
    <div class="ws-group-body list">
      {#if open}
        {#each hidden.items as h (h.kind + h.id)}
          <div class="ws-opt">
            <button class="ws-opt-text find" title="Go to it on the map" onclick={() => play.findHidden(h)}>
              <span>{h.name}</span><span class="ws-opt-sub">{KIND[h.kind]} · {h.found ? 'Players see it' : 'Hidden from players'}</span>
            </button>
            <button class="ws-icon-btn" title={h.found ? 'Hide from players' : 'Show to players'} aria-label={h.found ? 'Hide from players' : 'Show to players'} onclick={() => toggle(h)}>
              <Icon name={h.found ? 'eye' : 'eye-off'} size={18} />
            </button>
          </div>
        {:else}
          {#if !hidden.cavesFar}<div class="ws-hint">Nothing hidden in view.</div>{/if}
        {/each}
        {#if hidden.cavesFar}<div class="ws-hint">Zoom in to list hidden caves.</div>{/if}
      {/if}
    </div>
  </details>
</div>

<style>
  .count {
    padding: 0 7px;
    font-size: 0.8em;
    font-weight: normal;
    line-height: 1.6;
    color: var(--ink);
    background: var(--chip);
    border: 1px solid var(--chip-line);
    border-radius: 999px;
  }
  .list {
    gap: 0;
  }
  .list > .ws-opt:first-child {
    border-top: none;
  }
  .find {
    min-width: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    text-align: left;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .find:hover > span:first-child {
    text-decoration: underline;
  }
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
