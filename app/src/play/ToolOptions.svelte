<script lang="ts">
  // The options of the play tool in hand, a card over the tool bar (its how-to line until it has
  // been used once, and its warnings). Fog has two brushes: Area (tool `fog`) and Hexes (`hex`).
  // (Tokens are edited in their menu at the token.)
  import type { ShapeKind, TokenRole } from './state';
  import { SHAPE_COLORS, type PlayController, type Tool } from './controller';
  import { formatDistance } from './vision';
  import { PLAY_TOOL } from './tools';
  import { shell } from '../ui/shell/layout.svelte';

  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
    /** Pick a tool (Fog's brush switch), the way the tool bar does. */
    onTool: (t: Tool) => void;
  }
  let { play, version, onTool }: Props = $props();

  const v = $derived.by(() => {
    void version;
    const loc = play.place?.loc ?? 'surface';
    return {
      tool: play.tool,
      settings: play.settingsHere(),
      grid: { ...play.state.grid },
      inside: !!play.view.interior,
      shapes: Object.values(play.state.shapes).filter((s) => s.loc === loc).length,
      draft: { ...play.draft },
      shapeKind: play.shapeKind,
      shapeColor: play.shapeColor,
      fogReveal: play.fogReveal,
      fogRadius: play.fogRadius,
      fogRooms: play.fogRooms,
      hexMode: play.state.hexMode,
      hexReveal: play.hexReveal,
    };
  });
  /** The tool's how-to line, while it has not been used yet (after that it is the tool's tooltip). */
  const hint = $derived(shell.isUsed(`play.${v.tool}`) ? null : ((touch && PLAY_TOOL[v.tool].touch) || PLAY_TOOL[v.tool].hint));

  const ROLES: [TokenRole | 'light', string][] = [
    ['pc', 'PC'],
    ['npc', 'NPC'],
    ['creature', 'Creature'],
    ['object', 'Object'],
    ['light', 'Light'],
  ];
  /** The role a new token has (Light is a kind of its own). */
  const draftRole = (d: typeof play.draft): TokenRole | 'light' => (d.kind === 'light' ? 'light' : d.role);
  /** New tokens' role: their name and colour follow it (a light keeps the role last chosen). */
  function setDraftRole(r: TokenRole | 'light') {
    play.draft = r === 'light' ? { kind: 'light', role: play.draft.role } : { kind: 'character', role: r };
    play.onChange();
  }
  const SHAPES: [ShapeKind, string][] = [
    ['circle', 'Circle'],
    ['rect', 'Rectangle'],
    ['line', 'Line'],
    ['cone', 'Cone'],
  ];
  const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

  function setShape(kind: ShapeKind | null, color: number | null) {
    if (kind) play.shapeKind = kind;
    if (color !== null) play.shapeColor = color;
    play.onChange();
  }

  function setFog(patch: { reveal?: boolean; radius?: number; rooms?: boolean }) {
    if (patch.reveal !== undefined) play.fogReveal = patch.reveal;
    if (patch.radius !== undefined) play.fogRadius = patch.radius;
    if (patch.rooms !== undefined) play.fogRooms = patch.rooms;
    play.onChange();
  }

  function setHexBrush(reveal: boolean) {
    play.hexReveal = reveal;
    play.onChange();
  }

  const value = (e: Event) => Number((e.target as HTMLInputElement).value) || 0;
</script>

{#if hint || v.tool === 'token' || v.tool === 'shape' || v.tool === 'fog' || v.tool === 'hex'}
  <div class="opts ws-panel" class:fog={v.tool === 'fog' || v.tool === 'hex'} role="group" aria-label="{PLAY_TOOL[v.tool === 'hex' ? 'fog' : v.tool].short} options">
    {#if hint}<div class="ws-hint">{hint}</div>{/if}

    {#if v.tool === 'token'}
      <div class="ws-opts">
        <div class="ws-opt">
          <span class="ws-opt-text">New token</span>
          <div class="ws-seg tight" role="radiogroup" aria-label="New token's role">
            {#each ROLES as [k, label] (k)}<button class:on={draftRole(v.draft) === k} role="radio" aria-checked={draftRole(v.draft) === k} onclick={() => setDraftRole(k)}>{label}</button>{/each}
          </div>
        </div>
      </div>
    {:else if v.tool === 'shape'}
      <div class="line">
        <div class="ws-seg grow">
          {#each SHAPES as [s, label] (s)}<button class:on={v.shapeKind === s} onclick={() => setShape(s, null)}>{label}</button>{/each}
        </div>
      </div>
      <div class="line">
        <div class="swatches ws-grow">
          {#each SHAPE_COLORS as c (c)}
            <button class="sw" class:on={v.shapeColor === c} style:background={hex(c)} aria-label="Colour" onclick={() => setShape(null, c)}></button>
          {/each}
        </div>
        <button class="ws-btn" onclick={() => play.clearShapes()} disabled={!v.shapes}>Clear ({v.shapes})</button>
      </div>
    {:else if v.tool === 'fog' || v.tool === 'hex'}
      <div class="ws-opts">
        <div class="ws-opt">
          <span class="ws-opt-text">Brush</span>
          <div class="ws-seg" role="radiogroup" aria-label="Fog brush">
            <button role="radio" aria-checked={v.tool === 'fog'} class:on={v.tool === 'fog'} onclick={() => onTool('fog')} title="Reveal or hide any area ({PLAY_TOOL.fog.kbd})">Area</button>
            <button role="radio" aria-checked={v.tool === 'hex'} class:on={v.tool === 'hex'} onclick={() => onTool('hex')} title="Explore hexes, for a hex crawl ({PLAY_TOOL.hex.kbd})">Hexes</button>
          </div>
        </div>
        <div class="ws-opt">
          <span class="ws-opt-text">Paint</span>
          {#if v.tool === 'fog'}
            <div class="ws-seg" role="group" aria-label="What the brush does">
              <button aria-pressed={v.fogReveal} class:on={v.fogReveal} onclick={() => setFog({ reveal: true })}>Reveal</button>
              <button aria-pressed={!v.fogReveal} class:on={!v.fogReveal} onclick={() => setFog({ reveal: false })}>Hide</button>
              {#if v.inside}<button aria-pressed={v.fogRooms} class:on={v.fogRooms} onclick={() => setFog({ rooms: !v.fogRooms })} title="Click a room to reveal or hide all of it">Whole rooms</button>{/if}
            </div>
          {:else}
            <div class="ws-seg" role="radiogroup" aria-label="What the brush does" title="What the brush does">
              <button role="radio" aria-checked={v.hexReveal} class:on={v.hexReveal} onclick={() => setHexBrush(true)}>Reveal</button>
              <button role="radio" aria-checked={!v.hexReveal} class:on={!v.hexReveal} onclick={() => setHexBrush(false)}>Hide</button>
            </div>
          {/if}
        </div>
        {#if v.tool === 'fog'}
          {#if !(v.inside && v.fogRooms)}
            <label class="ws-opt size">
              <span class="ws-opt-text">Size</span>
              <input type="range" min="1" max="12" value={v.fogRadius} oninput={(e) => setFog({ radius: value(e) })} />
              <output>{formatDistance(v.fogRadius, v.grid)}</output>
            </label>
          {/if}
          <div class="ws-opt">
            <span class="ws-opt-text">Everything</span>
            {#if v.inside}<button class="ws-btn" onclick={() => play.fogAll(true)}>Reveal all</button>{/if}
            <button class="ws-btn" onclick={() => play.fogAll(false)} title="Hide everything here again, including what the characters have seen">Hide all</button>
          </div>
          {#if !v.settings.fog}
            <div class="ws-opt warn">
              <span class="ws-opt-text">Fog is off for this place: the players see everything.</span>
              <button class="ws-btn" onclick={() => play.setSettingsHere({ fog: true })}>Turn it on</button>
            </div>
          {/if}
          <div class="more"><button class="ws-link" onclick={() => (shell.playMenu = 'vision')} title="Fog, dark and line of sight, and the hidden caves in view">Vision settings</button></div>
        {:else}
          {#if v.inside}<div class="ws-hint warn">Hexes are explored on the surface map.</div>{/if}
          {#if v.hexMode !== 'crawl'}
            <div class="ws-opt">
              <span class="ws-opt-text">Players see {v.hexMode === 'off' ? 'no hexes' : 'every hex'}.</span>
              <button class="ws-btn" onclick={() => (shell.playMenu = 'grid')} title="The hexes the players see, and the explored hexes (the Grid menu)">Change</button>
            </div>
          {/if}
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .opts {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: max-content;
    max-width: min(92vw, 640px);
    margin: 0 auto;
    padding: 8px 10px;
  }
  /* Fog's card keeps one width for both brushes, so the Area | Hexes switch stays put. */
  .opts.fog {
    width: 30rem;
  }
  /* The card's rows, a little denser than a menu's. */
  .opts .ws-opt {
    min-height: calc(var(--tap) + 4px);
    padding: 2px 0;
  }
  .size > .ws-opt-text {
    flex: none;
    width: 5rem;
  }
  .more {
    padding-top: 4px;
  }
  :global([data-layout='phone']) .opts {
    max-width: calc(100vw - 16px);
  }
  /* A row of options, wrapping when it doesn't fit. */
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .line > .ws-seg > button {
    padding: 0 10px;
  }
  .grow {
    flex: 1 1 auto;
  }
  .tight > button {
    font-size: 12px;
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .sw {
    width: 22px;
    height: 22px;
    padding: 0;
    border-radius: 50%;
    border: 2px solid var(--paper-solid);
    box-shadow: 0 0 0 1px var(--line);
    cursor: pointer;
  }
  .sw.on {
    box-shadow: 0 0 0 2px #38bdf8;
  }
</style>
