<script lang="ts">
  // The options of the play tool in hand, a compact bar over the tool bar: what a drag does on the
  // left (modes), one-shot commands and links on the right (actions, after a thin divider), the
  // tool's how-to line over it until the tool has been used once. On a narrow screen it wraps (the
  // divider is clipped when the actions start a line). Fog has two brushes: Area (tool `fog`) and
  // Hexes (`hex`). (Tokens are edited in their menu at the token.)
  import type { ShapeKind, TokenRole } from './state';
  import { SHAPE_COLORS, type PlayController, type Tool } from './controller';
  import { formatDistance } from './vision';
  import { PLAY_TOOL } from './tools';
  import { shell } from '../ui/shell/layout.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { IconName } from '../ui/icons';
  import { radios } from '../ui/roving';

  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
    /** Pick a tool (Fog's brush switch), the way the tool bar does. */
    onTool: (t: Tool) => void;
    /** The view is close enough for the grid and to-scale play. */
    close: boolean;
    /** Zoom the camera in to that level. */
    onZoomIn: () => void;
  }
  let { play, version, onTool, close, onZoomIn }: Props = $props();

  const v = $derived.by(() => {
    void version;
    const loc = play.place?.loc ?? 'surface';
    const inside = !!play.view.interior;
    return {
      tool: play.tool,
      settings: play.settingsHere(),
      grid: { ...play.state.grid },
      inside,
      /** The overland hexes are explored on the surface map only. */
      surface: loc === 'surface' && !inside,
      shapes: Object.values(play.state.shapes).filter((s) => s.loc === loc).length,
      draft: { ...play.draft },
      shapeKind: play.shapeKind,
      shapeColor: play.shapeColor,
      fogReveal: play.fogReveal,
      fogRadius: play.fogRadius,
      fogRooms: play.fogRooms,
      hexMode: play.state.hexMode,
      hexReveal: play.hexReveal,
      hexSeen: play.state.hexSeen.length,
      hexAll: play.state.hexAll,
    };
  });
  /** The tool's how-to line, while it has not been used yet (after that it is the tool's tooltip). */
  const hint = $derived(shell.isUsed(`play.${v.tool}`) ? null : (touch && PLAY_TOOL[v.tool].touch) || PLAY_TOOL[v.tool].hint);
  const fog = $derived(v.tool === 'fog' || v.tool === 'hex');
  /** Tools work at every zoom; only the battle grid needs the view close (a hex crawl is played zoomed out).
   * The fog brush paints grid squares, too small to see from far out (the Hexes brush is for that). */
  const zoom = $derived(!close && (v.tool === 'token' || v.tool === 'measure' || v.tool === 'shape' || v.tool === 'fog'));
  /** The bar has something in it (Select has its hint only). */
  const bar = $derived(zoom || fog || v.tool === 'token' || v.tool === 'shape');

  const ROLES: [TokenRole | 'light', string, string][] = [
    ['pc', 'PC', 'New tokens are player characters'],
    ['npc', 'NPC', 'New tokens are non-player characters'],
    ['creature', 'Creature', 'New tokens are creatures'],
    ['object', 'Object', 'New tokens are objects'],
    ['light', 'Light', 'New tokens are lights'],
  ];
  /** The role a new token has (Light is a kind of its own). */
  const draftRole = (d: typeof play.draft): TokenRole | 'light' => (d.kind === 'light' ? 'light' : d.role);
  /** New tokens' role: their name and colour follow it (a light keeps the role last chosen). */
  function setDraftRole(r: TokenRole | 'light') {
    play.draft = r === 'light' ? { kind: 'light', role: play.draft.role } : { kind: 'character', role: r };
    play.onChange();
  }
  const SHAPES: [ShapeKind, IconName, string][] = [
    ['circle', 'circle', 'Circle'],
    ['rect', 'square', 'Rectangle'],
    ['line', 'line', 'Line'],
    ['cone', 'cone', 'Cone'],
  ];
  /** The swatches' names, in `SHAPE_COLORS`' order. */
  const COLOR_NAMES = ['Orange', 'Blue', 'Green', 'Purple', 'Yellow'];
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
  /** What the brush paints (Area's or Hexes'). */
  const paintReveal = $derived(v.tool === 'hex' ? v.hexReveal : v.fogReveal);
  const setPaint = (reveal: boolean) => (v.tool === 'hex' ? setHexBrush(reveal) : setFog({ reveal }));

  const value = (e: Event) => Number((e.target as HTMLInputElement).value) || 0;
</script>

{#if hint || bar}
  <div class="opts ws-panel" class:fog role="group" aria-label="{PLAY_TOOL[v.tool === 'hex' ? 'fog' : v.tool].short} options">
    {#if hint}<div class="ws-hint" class:fit={bar}>{hint}</div>{/if}
    {#if v.tool === 'hex' && !v.surface}<div class="ws-hint warn" class:fit={bar}>Hexes are explored on the surface map.</div>{/if}

    {#if bar}
      <div class="bar">
        <div class="modes">
          {#if v.tool === 'token'}
            <div class="ws-seg roles" role="radiogroup" use:radios aria-label="New token's role">
              {#each ROLES as [k, label, title] (k)}<button class:on={draftRole(v.draft) === k} role="radio" aria-checked={draftRole(v.draft) === k} {title} onclick={() => setDraftRole(k)}>{label}</button>{/each}
            </div>
          {:else if v.tool === 'shape'}
            <div class="ws-seg" role="radiogroup" use:radios aria-label="Shape">
              {#each SHAPES as [s, icon, label] (s)}
                <button class="icon" class:on={v.shapeKind === s} role="radio" aria-checked={v.shapeKind === s} aria-label={label} title={label} onclick={() => setShape(s, null)}><Icon name={icon} size={16} /></button>
              {/each}
            </div>
            <div class="swatches" role="radiogroup" use:radios aria-label="Colour">
              {#each SHAPE_COLORS as c, i (c)}
                {@const name = COLOR_NAMES[i] ?? 'Colour'}
                <button class="sw" class:on={v.shapeColor === c} role="radio" aria-checked={v.shapeColor === c} style:background={hex(c)} aria-label={name} title={name} onclick={() => setShape(null, c)}></button>
              {/each}
            </div>
          {:else if fog}
            <div class="ws-seg" role="radiogroup" use:radios aria-label="What the brush does">
              <button role="radio" aria-checked={paintReveal} class:on={paintReveal} title="The brush reveals (shift-drag hides)" onclick={() => setPaint(true)}><Icon name="eye" size={16} />Reveal</button>
              <button role="radio" aria-checked={!paintReveal} class:on={!paintReveal} title="The brush hides (shift-drag reveals)" onclick={() => setPaint(false)}><Icon name="eye-off" size={16} />Hide</button>
            </div>
            {#if v.surface || v.tool === 'hex'}
              <div class="ws-seg" role="radiogroup" use:radios aria-label="Fog brush">
                <button role="radio" aria-checked={v.tool === 'fog'} class:on={v.tool === 'fog'} onclick={() => onTool('fog')} title="Reveal or hide any area ({PLAY_TOOL.fog.kbd})">Area</button>
                <button role="radio" aria-checked={v.tool === 'hex'} class:on={v.tool === 'hex'} onclick={() => onTool('hex')} title="Explore hexes, for a hex crawl ({PLAY_TOOL.hex.kbd})">Hexes</button>
              </div>
            {/if}
            {#if v.tool === 'fog'}
              {#if v.inside}
                <div class="ws-seg">
                  <button aria-pressed={v.fogRooms} class:on={v.fogRooms} onclick={() => setFog({ rooms: !v.fogRooms })} title="Whole rooms: click a room to reveal or hide all of it"><Icon name="room" size={16} />Rooms</button>
                </div>
              {/if}
              {#if !(v.inside && v.fogRooms)}
                <label class="size" title="Brush size">
                  <Icon name="brush" size={16} />
                  <input type="range" min="1" max="12" value={v.fogRadius} aria-label="Brush size" oninput={(e) => setFog({ radius: value(e) })} />
                  <output>{formatDistance(v.fogRadius, v.grid)}</output>
                </label>
              {/if}
            {/if}
          {/if}
        </div>

        <div class="acts">
          {#if v.tool === 'shape'}
            <button class="ws-btn" onclick={() => play.clearShapes()} disabled={!v.shapes} title="Delete every shape here"><Icon name="trash" size={16} />Clear ({v.shapes})</button>
          {/if}
          {#if zoom}
            <button class="ws-btn" onclick={onZoomIn} title="The battle grid shows when you zoom into a town or site"><Icon name="grid" size={16} />Zoom in for the battle grid</button>
          {/if}
          {#if v.tool === 'fog'}
            {#if v.inside}<button class="ws-btn" onclick={() => play.fogAll(true)} title="Reveal every square of this level">Reveal all</button>{/if}
            <button class="ws-btn" onclick={() => play.fogAll(false)} title="Hide everything here again, including what the characters have seen">Hide all</button>
          {:else if v.tool === 'hex'}
            <button class="ws-btn" onclick={() => play.hexAll(true)} disabled={v.hexAll && !v.hexSeen} title="Explore every hex on the map">Reveal all</button>
            <button class="ws-btn" onclick={() => play.hexAll(false)} disabled={!v.hexAll && !v.hexSeen} title="Hide every hex again">Hide all</button>
          {/if}
          {#if fog}
            <button class="ws-btn quiet icon" onclick={() => (shell.playMenu = 'vision')} title="Fog look and settings (Vision menu)" aria-label="Fog look and settings (Vision menu)"><Icon name="sliders" size={16} /></button>
          {/if}
          {#if v.tool === 'hex' && v.hexMode !== 'crawl'}
            <button class="ws-chip" onclick={() => (shell.playMenu = 'grid')} title="The hexes the players see, and the explored hexes (the Grid menu)">Players see {v.hexMode === 'off' ? 'no hexes' : 'every hex'} · Change</button>
          {/if}
        </div>
      </div>
    {/if}
  </div>
{/if}

<style>
  .opts {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: max-content;
    max-width: min(calc(100vw - 16px), 720px);
    margin: 0 auto;
    padding: 6px 8px;
  }
  /* Fog's card keeps one width for both brushes, so the Area | Hexes switch stays put. */
  .opts.fog {
    min-width: min(calc(100vw - 16px), 36rem);
  }
  /* The how-to line wraps to the bar's width rather than widening the card. */
  .fit {
    width: 0;
    min-width: 100%;
  }
  .warn {
    color: var(--warn);
  }

  /* Modes, then actions: one wrapping row of same-height controls. The divider is the first
   * action's; it falls outside the clip when the actions start a line. */
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    overflow: clip;
    overflow-clip-margin: 3px;
  }
  .modes,
  .acts {
    display: contents;
  }
  .acts > :first-child {
    position: relative;
  }
  .acts > :first-child::before {
    content: '';
    position: absolute;
    left: -6px;
    top: 3px;
    bottom: 3px;
    width: 1px;
    background: var(--line-soft);
    pointer-events: none;
  }
  .bar .ws-btn,
  .bar .ws-chip {
    min-height: var(--tap-sm);
    padding: 0 8px;
  }
  .bar .ws-chip {
    border-radius: var(--radius-sm);
  }
  .bar .ws-seg > button {
    min-height: calc(var(--tap-sm) - 2px);
    padding: 0 8px;
  }
  /* Role names ("Creature") get room to breathe. */
  .bar .ws-seg.roles > button {
    min-width: 3.2em;
    padding: 0 11px;
  }
  .bar .ws-btn.icon {
    min-width: var(--tap-sm);
    padding: 0;
    justify-content: center;
  }
  .bar .ws-seg > button.icon {
    min-width: calc(var(--tap-sm) - 2px);
    padding: 0;
  }
  .size {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: var(--tap-sm);
    color: var(--ink-2);
  }
  .size input {
    width: 64px;
    margin: 0;
  }
  .size output {
    min-width: 3em;
    font-size: 12px;
    white-space: nowrap;
  }

  .swatches {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: var(--tap-sm);
  }
  .sw {
    width: calc(var(--tap-sm) - 8px);
    height: calc(var(--tap-sm) - 8px);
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
