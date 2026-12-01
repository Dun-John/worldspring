<script lang="ts">
  // Play's Vision menu: this place's fog and dark (kept per place), line of sight (every place), and
  // the hidden items here (tokens, secret doors, caves in view), to show to the players or hide again.
  import type { PlayController } from '../controller';
  import { FOG_COLORS } from '../state';
  import Icon from '../../ui/Icon.svelte';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
  }
  let { play, version }: Props = $props();

  const v = $derived.by(() => {
    void version;
    return { settings: play.settingsHere(), los: play.state.los, place: play.placeName === 'The surface' ? 'Outdoors' : play.placeName, hidden: play.hiddenInView() };
  });

  // (Folded each time the menu opens.)
  let open = $state(false);
  const KIND = { token: 'Token', door: 'Secret door', cave: 'Cave' } as const;
  const TIP = {
    token: ['Hide the token from the players again', 'Show the token to the players'],
    door: ['Hide the door from the players again', 'Show the door to the players: it can then be opened'],
    cave: ['Hide it from the players again', 'Show its mouth and its way in to the players (or right-click the mouth)'],
  } as const;
  function toggle(h: { kind: 'token' | 'door' | 'cave'; id: string; found: boolean }) {
    if (h.kind === 'token') play.updateToken(h.id, { hidden: false });
    else if (h.kind === 'door') play.revealDoor(Number(h.id), !h.found);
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

  <button class="ws-opt-head fold" aria-expanded={open} onclick={() => (open = !open)}>
    <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} />
    <span>Hidden items{v.hidden.length ? ` · ${v.hidden.length}` : ''}</span>
  </button>
  {#if open}
    {#each v.hidden as h (h.kind + h.id)}
      <div class="ws-opt">
        <span class="ws-opt-text"><span>{h.name}</span><span class="ws-opt-sub">{KIND[h.kind]}</span></span>
        <button class="ws-btn" aria-pressed={h.found} title={TIP[h.kind][h.found ? 0 : 1]} onclick={() => toggle(h)}>{h.found ? 'Hide' : 'Show'}</button>
      </div>
    {:else}
      <div class="ws-hint">Nothing hidden in view.</div>
    {/each}
  {/if}
</div>

<style>
  .fold {
    display: flex;
    align-items: center;
    gap: 4px;
    width: 100%;
    background: none;
    border: 0;
    cursor: pointer;
    text-align: left;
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
