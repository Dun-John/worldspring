<script lang="ts">
  // Play's Vision menu: this place's fog, what the players see by under it (line of sight, a radius
  // round each character, or only what is revealed), darkness and the fog's look (all kept per place),
  // whether the players see rooms' names (every building and site: the whole session),
  // and the hidden items here (tokens, secret doors, caves in view), to show to the players or hide again.
  import type { HiddenItem, PlayController } from '../controller';
  import { FOG_COLORS, type Sight } from '../state';
  import Icon from '../../ui/Icon.svelte';
  import { radios } from '../../ui/roving';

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
    return { settings: play.settingsHere(), place: play.placeName === 'The surface' ? 'Outdoors' : play.placeName, roomNames: play.roomNames };
  });
  const hidden = $derived.by(() => {
    void version;
    void camTick;
    const h = play.hiddenInView(8, new Set(kept));
    return { ...h, count: h.items.filter((i) => !i.found).length };
  });

  const KIND = { token: 'Token', door: 'Secret door', cave: 'Cave', hazard: 'Hidden hazard' } as const;
  function toggle(h: HiddenItem) {
    if (h.kind === 'token') {
      if (!kept.includes(h.id)) kept = [...kept, h.id];
      play.updateToken(h.id, { hidden: h.found });
    } else if (h.kind === 'door') play.revealDoor(Number(h.id), !h.found);
    else if (h.kind === 'hazard') play.revealHazard(h.id, !h.found);
    else play.revealSecret(h.id, !h.found);
  }

  const checked = (e: Event) => (e.target as HTMLInputElement).checked;
  const SIGHT_OPTS: { key: Sight; label: string; sub: string }[] = [
    { key: 'los', label: 'Line of sight', sub: 'Each character sees its sight range; walls block it' },
    { key: 'radius', label: 'Radius', sub: "Everything within each character's sight range, through walls" },
    { key: 'none', label: 'Manual', sub: 'Only what you reveal with the Fog brush' },
  ];
  const sightSub = $derived(SIGHT_OPTS.find((o) => o.key === v.settings.sight)?.sub ?? '');
  // (Darkness works with line of sight: under fog, only while the players see by it; without fog,
  // it alone has them see by line of sight in the dark. It never changes what they see by.)
  const darkShown = $derived(!v.settings.fog || v.settings.sight === 'los');
</script>

<div class="ws-opts">
  <div class="ws-opt-head">This place: {v.place}</div>
  <label class="ws-opt" title="Players see only what is revealed or seen here">
    <span class="ws-opt-text"><span>Fog of war</span><span class="ws-opt-sub">Players see only what is revealed or seen</span></span>
    <input type="checkbox" class="ws-switch" checked={v.settings.fog} onchange={(e) => play.setSettingsHere({ fog: checked(e) })} />
  </label>
  {#if v.settings.fog}
    <div class="ws-opt choice">
      <span class="ws-opt-text"><span>Players see</span></span>
      <div class="ws-seg tight" role="radiogroup" use:radios={{ hold: true }} aria-label="Players see">
        {#each SIGHT_OPTS as o (o.key)}
          <button class:on={v.settings.sight === o.key} role="radio" aria-checked={v.settings.sight === o.key} title={o.sub} onclick={() => play.setSettingsHere({ sight: o.key })}>{o.label}</button>
        {/each}
      </div>
      <span class="ws-opt-sub">{sightSub}</span>
    </div>
  {/if}
  {#if darkShown}
    <label class="ws-opt" title="Characters see only what light reaches (by line of sight)">
      <span class="ws-opt-text"
        ><span>Darkness</span><span class="ws-opt-sub">{v.settings.fog ? 'Only what light reaches is seen' : 'Characters see by line of sight, only what light reaches'}</span></span
      >
      <input type="checkbox" class="ws-switch" checked={v.settings.dark} onchange={(e) => play.setSettingsHere({ dark: checked(e) })} />
    </label>
  {/if}
  {#if v.settings.fog}
    <div class="ws-opt" title="How the fog shows to the players here: a colour, or the map blurred so its rough layout shows">
      <span class="ws-opt-text"><span>Fog look</span></span>
      <div class="ws-seg" role="radiogroup" use:radios={{ hold: true }} aria-label="Fog look">
        {#each FOG_COLORS as c (c.color)}
          <button class="swatch" role="radio" aria-checked={v.settings.look === c.color} title={c.name} aria-label={c.name} onclick={() => play.setSettingsHere({ look: c.color })}>
            <span style:background={`#${c.color.toString(16).padStart(6, '0')}`}></span>
          </button>
        {/each}
        <button role="radio" aria-checked={v.settings.look === 'blur'} title="The map blurred: its rough layout shows, no detail" onclick={() => play.setSettingsHere({ look: 'blur' })}>Blur</button>
      </div>
    </div>
  {/if}
  <div class="ws-opt-head">Every place</div>
  <label class="ws-opt" title="Players see the names of rooms, in every building and site (the whole session)">
    <span class="ws-opt-text"><span>Room names</span><span class="ws-opt-sub">Players see the names of rooms</span></span>
    <input type="checkbox" class="ws-switch" checked={v.roomNames} onchange={(e) => play.setRoomNames(checked(e))} />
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
  .choice > .ws-opt-sub {
    white-space: normal;
  }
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
