<script lang="ts">
  // Play's Table tab: the options of the tool in hand (its how-to line until it has been used
  // once) and this location's fog and dark. (Tokens are edited in their menu at the token.)
  import type { HexMode, ShapeKind, TokenRole } from '../state';
  import { SHAPE_COLORS, type PlayController } from '../controller';
  import { formatDistance } from '../vision';
  import { PLAY_TOOL } from '../tools';
  import Icon from '../../ui/Icon.svelte';
  import { shell } from '../../ui/shell/layout.svelte';

  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
  }
  let { play, version }: Props = $props();

  const v = $derived.by(() => {
    void version;
    const loc = play.place?.loc ?? 'surface';
    return {
      tool: play.tool,
      settings: play.settingsHere(),
      grid: { ...play.state.grid },
      inside: !!play.view.interior,
      place: play.placeName,
      shapes: Object.values(play.state.shapes).filter((s) => s.loc === loc).length,
      caves: play.secretSitesInView(),
      draft: { ...play.draft },
      shapeKind: play.shapeKind,
      shapeColor: play.shapeColor,
      fogReveal: play.fogReveal,
      fogRadius: play.fogRadius,
      fogRooms: play.fogRooms,
      hexMode: play.state.hexMode,
      hexRing: play.state.hexRing,
      hexSeen: play.state.hexSeen.length,
      hexAll: play.state.hexAll,
      hexReveal: play.hexReveal,
    };
  });
  /** The tool's how-to line, while it has not been used yet (after that it is the tool's tooltip). */
  const hint = $derived(shell.isUsed(`play.${v.tool}`) ? null : ((touch && PLAY_TOOL[v.tool].touch) || PLAY_TOOL[v.tool].hint));

  const HEX_MODES: [HexMode, string, string][] = [
    ['off', 'Off', 'The players see no hexes'],
    ['grid', 'Grid', 'The players see the hex grid'],
    ['crawl', 'Crawl', 'The players see only the hexes they have explored; the rest is washed over'],
  ];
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
  const checked = (e: Event) => (e.target as HTMLInputElement).checked;
</script>

{#if hint}<div class="ws-hint">{hint}</div>{/if}

{#if v.tool === 'select'}
  {#if v.caves.length}
    <section>
      <div class="ws-label">Hidden caves in view</div>
      {#each v.caves as c (c.site)}
        <div class="ws-row">
          <span class="ws-grow">{c.name}</span>
          <button class="ws-btn" aria-pressed={c.found} title={c.found ? 'Hide it from the players again' : 'Show its mouth and its way in to the players (or right-click the mouth)'} onclick={() => play.revealSecret(c.site, !c.found)}>{c.found ? 'Hide' : 'Reveal'}</button>
        </div>
      {/each}
    </section>
  {/if}
{:else if v.tool === 'token'}
  <section>
    <div class="ws-label">New token</div>
    <div class="ws-seg tight" role="radiogroup" aria-label="New token's role">
      {#each ROLES as [k, label] (k)}<button class:on={draftRole(v.draft) === k} role="radio" aria-checked={draftRole(v.draft) === k} onclick={() => setDraftRole(k)}>{label}</button>{/each}
    </div>
  </section>
{:else if v.tool === 'shape'}
  <section>
    <div class="ws-seg">
      {#each SHAPES as [s, label] (s)}<button class:on={v.shapeKind === s} onclick={() => setShape(s, null)}>{label}</button>{/each}
    </div>
    <div class="ws-row">
      <div class="swatches ws-grow">
        {#each SHAPE_COLORS as c (c)}
          <button class="sw" class:on={v.shapeColor === c} style:background={hex(c)} aria-label="Colour" onclick={() => setShape(null, c)}></button>
        {/each}
      </div>
      <button class="ws-btn" onclick={() => play.clearShapes()} disabled={!v.shapes}>Clear ({v.shapes})</button>
    </div>
  </section>
{:else if v.tool === 'fog'}
  <section>
    <div class="ws-seg">
      <button class:on={v.fogReveal} onclick={() => setFog({ reveal: true })}>Reveal</button>
      <button class:on={!v.fogReveal} onclick={() => setFog({ reveal: false })}>Hide</button>
      {#if v.inside}<button class:on={v.fogRooms} onclick={() => setFog({ rooms: !v.fogRooms })} title="Click a room to reveal or hide all of it">Whole rooms</button>{/if}
    </div>
    {#if !(v.inside && v.fogRooms)}
      <label class="ws-slider"><span>Brush</span><output>{formatDistance(v.fogRadius, v.grid)}</output><input type="range" min="1" max="12" value={v.fogRadius} oninput={(e) => setFog({ radius: value(e) })} /></label>
    {/if}
    <div class="ws-row">
      {#if v.inside}<button class="ws-btn ws-grow" onclick={() => play.fogAll(true)}>Reveal all</button>{/if}
      <button class="ws-btn ws-grow" onclick={() => play.fogAll(false)} title="Hide everything here again, including what the characters have seen">Hide all</button>
    </div>
    {#if !v.settings.fog}<div class="ws-hint warn">Fog is off here: the players see everything.</div>{/if}
  </section>
{:else if v.tool === 'hex'}
  <section>
    <div class="ws-label">Players see</div>
    <div class="ws-seg" role="radiogroup" aria-label="The hexes the players see">
      {#each HEX_MODES as [m, label, title] (m)}<button class:on={v.hexMode === m} {title} onclick={() => play.setHexMode(m)}>{label}</button>{/each}
    </div>
    {#if v.hexMode === 'crawl'}
      <label class="ws-switchrow" title="A PC entering a hex explores the hexes round it too"><span class="ws-grow">Party reveals the ring of six</span><input type="checkbox" class="ws-switch" checked={v.hexRing} onchange={(e) => play.setHexRing(checked(e))} /></label>
    {/if}
    <div class="ws-label">Brush</div>
    <div class="ws-seg">
      <button class:on={v.hexReveal} onclick={() => setHexBrush(true)}>Reveal</button>
      <button class:on={!v.hexReveal} onclick={() => setHexBrush(false)}>Hide</button>
    </div>
    <div class="ws-row">
      <button class="ws-btn ws-grow" onclick={() => play.hexAll(true)} disabled={v.hexAll && !v.hexSeen}>Reveal all</button>
      <button class="ws-btn ws-grow" onclick={() => play.hexAll(false)} disabled={!v.hexAll && !v.hexSeen}>Hide all</button>
    </div>
    {#if v.inside}<div class="ws-hint warn">Hexes are explored on the surface map.</div>{/if}
    {#if v.hexMode === 'crawl'}
      <div class="ws-hint">{v.hexAll ? (v.hexSeen ? `Every hex explored but ${v.hexSeen} hidden again.` : 'Every hex explored.') : `${v.hexSeen} ${v.hexSeen === 1 ? 'hex' : 'hexes'} explored.`} PCs explore the hex they enter.</div>
    {:else}
      <div class="ws-hint warn">The players see {v.hexMode === 'off' ? 'no hexes' : 'every hex'}: Crawl shows them only the explored ones.</div>
    {/if}
  </section>
{/if}

<section>
  <div class="ws-label here" title="Fog, dark, tokens and doors are kept per location">This location<span class="place"> · {v.place}</span></div>
  <div class="ws-row pair">
    <label class="ws-switchrow ws-grow" title="Players see only what is revealed or seen here"><Icon name="cloud" size={16} /><span class="ws-grow">Fog of war</span><input type="checkbox" class="ws-switch" checked={v.settings.fog} onchange={(e) => play.setSettingsHere({ fog: checked(e) })} /></label>
    <label class="ws-switchrow ws-grow" title="Characters see only what light reaches"><Icon name="moon" size={16} /><span class="ws-grow">Dark</span><input type="checkbox" class="ws-switch" checked={v.settings.dark} onchange={(e) => play.setSettingsHere({ dark: checked(e) })} /></label>
  </div>
</section>

<style>
  .tight > button {
    padding: 0 2px;
    font-size: 12px;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 6px;
    border-top: 1px solid var(--line-faint);
    padding-top: 8px;
  }
  section:first-child,
  .ws-hint + section {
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
  .pair {
    gap: 14px;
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
  .warn {
    color: #8b2e2e;
  }
</style>
