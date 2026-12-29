<script lang="ts">
  import { untrack } from 'svelte';
  // World › Sketch: the tools in one strip (all that shows when the panel is folded down),
  // the chosen tool's options, the preview, what the world can't follow, and Generate.
  import type { Conflict, RoadKind, SiteKind, VolcanoActivity, VolcanoKind } from '../gen/protocol';
  import { PAINT_BIOMES } from '../world/world';
  import Icon from '../ui/Icon.svelte';
  import { MI } from './units';
  import type { IconName } from '../ui/icons';
  import { underlay } from './trace/underlay.svelte';
  import { KIND_LABEL, tracer } from './trace/tracer.svelte';
  import { TRACE_KINDS, type TraceKind } from './trace/types';
  import { PIN_KINDS, type EditTool, type PinTier, type Sketcher, type ToolSettings } from './sketcher';
  import { radios } from '../ui/roving';

  interface Props {
    sketcher: Sketcher;
    /** The tool settings (App's copy, which the sketcher follows; shortcuts change it too). */
    settings: ToolSettings;
    /** Bumped when the strokes change. */
    version: number;
    conflicts: Conflict[];
    previewStatus: string;
    showPreview: boolean;
    busy: boolean;
    /** Only the tool strip (the panel is folded down). */
    peek?: boolean;
    onPreview: (on: boolean) => void;
    onConflict: (c: Conflict) => void;
    onGenerate: () => void;
    /** Leave sketch mode (new strokes are asked about). */
    onStop: () => void;
  }
  let { sketcher, settings = $bindable(), version, conflicts, previewStatus, showPreview, busy, peek = false, onPreview, onConflict, onGenerate, onStop }: Props = $props();

  const count = $derived((void version, sketcher.strokes.length));
  /** A sketch holds at most this many points (`world.rs` `SKETCH_POINTS`). */
  const POINTS = 200_000;
  const points = $derived((void version, sketcher.strokes.reduce((n, s) => n + s.pts.length, 0)));
  const canUndo = $derived((void version, sketcher.canUndo));
  let clearing = $state(false);
  async function pickImage(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (f) await underlay.load(f);
  }
  const FOREST_BIOMES = PAINT_BIOMES.filter(([id]) => ['temperate_forest', 'temperate_rainforest', 'taiga', 'jungle', 'swamp', 'blighted_woods'].includes(id));
  const rgb = (c: [number, number, number]) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  // A new picture starts with no picks; a change to the picks, controls or the picture's place re-traces (debounced).
  $effect(() => {
    void underlay.image;
    untrack(() => tracer.syncImage());
  });
  $effect(() => {
    void [JSON.stringify(tracer.picks), JSON.stringify(tracer.params), underlay.image, underlay.xf.cx, underlay.xf.cy, underlay.xf.ftPerPx, underlay.xf.rot];
    untrack(() => tracer.schedule());
  });
  $effect(() => () => {
    tracer.picking = null;
    tracer.discard();
  });
  function pick(k: TraceKind) {
    underlay.adjust = false;
    tracer.picking = tracer.picking === k ? null : k;
  }
  function accept() {
    sketcher.addStrokes(tracer.take());
  }
  const anyShown = $derived((void tracer.version, tracer.shownStrokes().length > 0));
  const anyPick = $derived(TRACE_KINDS.some((k) => tracer.picks[k]));
  // Minimum size (px²): a log scale from 10 to 50000 (0 at the far left).
  const MIN_SIZE_MAX = 50_000;
  const sliderToSize = (v: number) => (v <= 0 ? 0 : Number((10 * (MIN_SIZE_MAX / 10) ** v).toPrecision(2)));
  const sizeToSlider = (n: number) => (n <= 0 ? 0 : Math.min(1, Math.log(Math.max(10, n) / 10) / Math.log(MIN_SIZE_MAX / 10)));
  const mi = (ft: number) => Math.round((ft / MI) * 100) / 100;

  const TOOLS: [EditTool, IconName, string, string, string][] = [
    ['coast', 'coast', 'Coastline', 'C', 'Draw round a landmass: it becomes land, and undrawn map is sea.'],
    ['land', 'land', 'Land', 'L', 'Brush on land: islands, peninsulas, land bridges.'],
    ['sea', 'waves', 'Sea', 'S', 'Brush on sea: bays, straits, inland seas.'],
    ['range', 'mountain', 'Range', 'R', 'Draw along a mountain ridge.'],
    ['massif', 'massif', 'Massif', 'M', 'Draw round a mountain mass: it rises from its edge to high ground in its middle.'],
    ['elevation', 'plateau', 'Elevation', 'H', 'Draw round land to raise it (a plateau) or lower it (a basin). Rivers keep their courses.'],
    ['river', 'river', 'River', 'W', 'Draw from the source to the sea, a lake or another river: it runs the way you draw it.'],
    ['lake', 'lake', 'Lake', 'K', 'Draw round a lake. It drains from its lowest shore, or into a river drawn out of it.'],
    ['biome', 'leaf', 'Biome', 'B', 'Paint a biome over the land.'],
    ['volcano', 'volcano', 'Volcano', 'V', 'Click to place a volcano. The Volcanoes setting adds more: set it to None for only yours.'],
    ['pin', 'castle', 'Settlement', 'T', 'Settlement pin: planned before the world is made; changes remake it. Click to place one of the chosen size. Edit › Places adds one without opening the sketch; a settlement’s card changes one.'],
    ['site', 'ruin', 'Planned site', 'D', 'Click to plan a ruin, tower, camp, inn, cave, mine or way underground. Planned sites stay through new settings. For one right away, with its size, levels and theme, use Edit › Places.'],
    ['region', 'tag', 'Name', 'N', 'Type a name, then click what it names: a region, mountains, a lake, an island or a sea (names in one region share it out). Or draw round a region of your own. To rename something already on the map, click it, then its name.'],
    ['road', 'road', 'Road', 'O', 'Draw a road along its way: it follows your line, round water, and joins the settlements at its ends and beside it. No road: draw across the planned roads you don’t want. To have only the roads you draw, set Roads to Only drawn in World › Generate.'],
    ['erase', 'eraser', 'Erase', 'E', 'Click a stroke or settlement to delete it.'],
  ];
  const SITES: [SiteKind, string][] = [
    ['ruin', 'Ruin'],
    ['tower', 'Tower'],
    ['camp', 'Camp'],
    ['waystation', 'Inn'],
    ['cave', 'Cave'],
    ['mine', 'Mine'],
    ['lava_tube', 'Lava tube'],
    ['entrance', 'Way down'],
  ];
  /** What lies beneath a ruin (built sites) or a way down (any site). */
  const UNDER: [string, string][] = [
    ['dungeon', 'Dungeon'],
    ['crypt', 'Crypt'],
    ['catacombs', 'Catacombs'],
    ['cave', 'Caves'],
    ['mine', 'Mine'],
    ['lava_tube', 'Lava tubes'],
  ];
  /** What a name names (`world.rs` `REGION_KINDS`); an outline of a region kind is that region. */
  const REGION_KINDS: [string, string][] = [
    ['', 'Whatever is there'],
    ['plains', 'Plains'],
    ['forest', 'Forest'],
    ['jungle', 'Jungle'],
    ['taiga', 'Taiga'],
    ['desert', 'Desert'],
    ['swamp', 'Swamp'],
    ['tundra', 'Tundra'],
    ['glacier', 'Glacier'],
    ['blight', 'Blighted woods'],
    ['ashlands', 'Ashlands'],
    ['region', 'Region'],
    ['range', 'Mountains'],
    ['lake', 'Lake'],
    ['river', 'River'],
    ['island', 'Island'],
    ['continent', 'Continent'],
    ['bay', 'Bay'],
    ['sea', 'Sea'],
    ['ocean', 'Ocean'],
  ];
  const ROADS: [RoadKind, string][] = [
    ['kings_road', "King's road"],
    ['road', 'Road'],
    ['track', 'Track'],
    ['none', 'No road'],
  ];
  const TIERS: [PinTier, string][] = [
    ['village', 'Village'],
    ['town', 'Town'],
    ['city', 'City'],
    ['metropolis', 'Metropolis'],
  ];
  const VOLCANOES: [VolcanoKind, string][] = [
    ['strato', 'Cone'],
    ['shield', 'Shield'],
    ['cinder', 'Cinder'],
    ['caldera', 'Caldera'],
  ];
  const ACTIVITY: [VolcanoActivity, string][] = [
    ['active', 'Active'],
    ['dormant', 'Dormant'],
    ['extinct', 'Extinct'],
  ];
  const tool = $derived(TOOLS.find((t) => t[0] === settings.tool)!);
  const brushKey = $derived(['coast', 'lake', 'volcano', 'pin', 'site', 'region', 'road', 'erase'].includes(settings.tool) ? null : settings.tool);
  const brushLabel = $derived(({ river: 'Valley', range: 'Width', massif: 'Foothills', elevation: 'Edge' } as Record<string, string>)[settings.tool] ?? 'Brush');
  const hasEdges = $derived(['coast', 'land', 'sea', 'biome', 'elevation'].includes(settings.tool));
  const hasStrength = $derived(['range', 'massif', 'river', 'volcano'].includes(settings.tool));
  const strength = $derived.by(() => {
    const [a, b, c] = settings.tool === 'river' ? ['Stream', 'River', 'Great river'] : settings.tool === 'volcano' ? ['Small', 'Middling', 'Great'] : ['Hills', 'Mountains', 'High peaks'];
    return settings.strength < 0.35 ? a : settings.strength < 0.75 ? b : c;
  });
  const NAMED: Record<string, string> = {
    pin: 'Settlement name',
    lake: 'Lake name',
    volcano: 'Volcano name',
    coast: 'Landmass name',
    land: 'Land name',
    sea: 'Sea name',
    range: 'Range name',
    massif: 'Mountains name',
    river: 'River name',
    biome: 'Region name',
    site: 'Site name',
    road: 'Road name',
  };
  const feet = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString()} ft`;

  function clear() {
    if (!clearing) {
      clearing = true;
      setTimeout(() => (clearing = false), 3000);
      return;
    }
    clearing = false;
    sketcher.clear();
  }
</script>

<div class="sketch">
  <div class="ws-strip" role="radiogroup" use:radios aria-label="Sketch tools">
    {#each TOOLS as [id, icon, label, key] (id)}
      <button role="radio" aria-checked={settings.tool === id} title="{label} ({key})" aria-label={label} onclick={() => (settings.tool = id)}><Icon name={icon} size={18} /></button>
    {/each}
  </div>
  {#if !peek}
    <div class="what"><b>{tool[2]}</b> <span class="ws-hint">{tool[4]}</span></div>

    {#if settings.tool === 'elevation'}
      <label class="ws-slider">
        <span>Raise by</span>
        <output>{feet(settings.delta)}</output>
        <input type="range" min="-3000" max="5000" step="100" bind:value={settings.delta} />
      </label>
    {/if}
    {#if brushKey && !(settings.tool === 'biome' && settings.fill)}
      <label class="ws-slider">
        <span>{brushLabel}</span>
        <output>{settings.radiusMi[brushKey]} mi</output>
        <input type="range" min={settings.tool === 'river' ? 1 : 2} max={settings.tool === 'river' ? 8 : settings.tool === 'massif' || settings.tool === 'elevation' ? 40 : 80} step="1" bind:value={settings.radiusMi[brushKey]} />
      </label>
    {/if}
    {#if hasStrength}
      <label class="ws-slider">
        <span>{settings.tool === 'river' || settings.tool === 'volcano' ? 'Size' : 'Height'}</span>
        <output>{strength}</output>
        <input type="range" min="0.1" max="1" step="0.05" bind:value={settings.strength} />
      </label>
    {/if}
    {#if settings.tool === 'volcano'}
      <div class="ws-seg" role="radiogroup" use:radios aria-label="Kind of volcano">
        {#each VOLCANOES as [k, label] (k)}<button class:on={settings.volcano === k} role="radio" aria-checked={settings.volcano === k} onclick={() => (settings.volcano = k)}>{label}</button>{/each}
      </div>
      <div class="ws-seg" role="radiogroup" use:radios aria-label="Activity">
        {#each ACTIVITY as [a, label] (a)}<button class:on={settings.activity === a} role="radio" aria-checked={settings.activity === a} onclick={() => (settings.activity = a)}>{label}</button>{/each}
      </div>
    {/if}
    {#if settings.tool === 'lake'}
      <div class="ws-field">
        Water level
        <div class="ws-seg" role="radiogroup" use:radios aria-label="Water level">
          <button class:on={settings.level === null} role="radio" aria-checked={settings.level === null} onclick={() => (settings.level = null)}>Natural</button>
          <button class:on={settings.level !== null} role="radio" aria-checked={settings.level !== null} onclick={() => (settings.level ??= 500)}>Set</button>
        </div>
      </div>
      {#if settings.level !== null}
        <label class="ws-field">
          Feet above sea level
          <input class="ws-input" type="number" step="50" bind:value={settings.level} />
        </label>
      {/if}
      <label class="ws-switchrow"><span class="grow">Salt lake (no outflow)</span><input type="checkbox" class="ws-switch" bind:checked={settings.salt} /></label>
    {/if}
    {#if settings.tool === 'biome'}
      <label class="ws-field">
        Biome
        <select class="ws-input" bind:value={settings.biome}>
          {#each PAINT_BIOMES as [id, label] (id)}<option value={id}>{label}</option>{/each}
        </select>
      </label>
      <div class="ws-seg" role="radiogroup" use:radios aria-label="How it paints">
        <button class:on={!settings.fill} role="radio" aria-checked={!settings.fill} onclick={() => (settings.fill = false)}>Brush</button>
        <button class:on={settings.fill} role="radio" aria-checked={settings.fill} onclick={() => (settings.fill = true)}>Fill outline</button>
      </div>
    {/if}
    {#if hasEdges}
      <div class="ws-field">
        Edges
        <div class="ws-seg" role="radiogroup" use:radios aria-label="Edges">
          <button class:on={!settings.hard} role="radio" aria-checked={!settings.hard} onclick={() => (settings.hard = false)}>Natural</button>
          <button class:on={settings.hard} role="radio" aria-checked={settings.hard} onclick={() => (settings.hard = true)}>Exact</button>
        </div>
      </div>
    {/if}
    {#if settings.tool === 'pin'}
      <div class="ws-seg" role="radiogroup" use:radios aria-label="Settlement size">
        {#each TIERS as [t, label] (t)}<button class:on={settings.tier === t} role="radio" aria-checked={settings.tier === t} onclick={() => (settings.tier = t)}>{label}</button>{/each}
      </div>
      <label class="ws-field">
        Economy
        <select class="ws-input" bind:value={settings.pinKind}>
          {#each PIN_KINDS as [k, label] (k)}<option value={k}>{label}</option>{/each}
        </select>
      </label>
      <label class="ws-switchrow"><span class="grow">The realm's capital</span><input type="checkbox" class="ws-switch" bind:checked={settings.capital} /></label>
      <input class="ws-input" placeholder="District names, central first (optional)" bind:value={settings.wards} aria-label="District names, separated by commas" />
    {/if}
    {#if settings.tool === 'site'}
      <label class="ws-field">
        Kind
        <select class="ws-input" bind:value={settings.site}>
          {#each SITES as [k, label] (k)}<option value={k}>{label}</option>{/each}
        </select>
      </label>
      {#if settings.site === 'ruin' || settings.site === 'entrance'}
        <label class="ws-field">
          Beneath
          <select class="ws-input" bind:value={settings.under}>
            <option value="">{settings.site === 'ruin' ? 'Dungeon or crypt' : 'Dungeon'}</option>
            {#each UNDER.slice(0, settings.site === 'ruin' ? 3 : UNDER.length) as [k, label] (k)}<option value={k}>{label}</option>{/each}
          </select>
        </label>
      {/if}
    {/if}
    {#if settings.tool === 'region'}
      <input class="ws-input" placeholder="Name" bind:value={settings.name} aria-label="Name" />
      <div class="ws-seg" role="radiogroup" use:radios aria-label="How it names">
        <button class:on={!settings.regionOutline} role="radio" aria-checked={!settings.regionOutline} onclick={() => (settings.regionOutline = false)}>Click</button>
        <button class:on={settings.regionOutline} role="radio" aria-checked={settings.regionOutline} onclick={() => (settings.regionOutline = true)}>Draw round</button>
      </div>
      <label class="ws-field">
        {settings.regionOutline ? 'A region of' : 'Names'}
        <select class="ws-input" bind:value={settings.regionKind}>
          {#each REGION_KINDS as [k, label] (k)}<option value={k}>{k === '' && settings.regionOutline ? 'Its land' : label}</option>{/each}
        </select>
      </label>
    {/if}
    {#if settings.tool === 'road'}
      <div class="ws-seg" role="radiogroup" use:radios aria-label="Kind of road">
        {#each ROADS as [k, label] (k)}<button class:on={settings.road === k} role="radio" aria-checked={settings.road === k} onclick={() => (settings.road = k)}>{label}</button>{/each}
      </div>
    {/if}
    {#if NAMED[settings.tool] && !(settings.tool === 'road' && settings.road === 'none')}
      <input class="ws-input" placeholder="Name (optional)" bind:value={settings.name} aria-label={NAMED[settings.tool]} />
    {/if}

    <div class="ws-row bar">
      <button class="ws-icon-btn" onclick={() => sketcher.undo()} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" /></button>
      <button class="ws-btn" class:danger={clearing} onclick={clear} disabled={count === 0}>{clearing ? 'Clear all?' : 'Clear'}</button>
      <button class="ws-icon-btn" aria-pressed={showPreview} onclick={() => onPreview(!showPreview)} title={showPreview ? 'Hide the preview' : 'Show the preview'} aria-label="Preview"><Icon name={showPreview ? 'eye' : 'eye-off'} /></button>
      <span class="ws-muted grow">{count} {count === 1 ? 'stroke' : 'strokes'}{#if points > POINTS * 0.75}<span class:over={points > POINTS}> · {points.toLocaleString()} of {POINTS.toLocaleString()} points</span>{/if}</span>
    </div>
    <div class="ws-muted">{previewStatus}</div>

    {#if conflicts.length}
      <details class="ws-group conflicts">
        <summary>Can't follow exactly ({conflicts.length})</summary>
        <div class="ws-group-body">
          {#each conflicts as c, i (i)}
            <button class="conflict" onclick={() => onConflict(c)}>{c.message}</button>
          {/each}
        </div>
      </details>
    {/if}
  {/if}

  {#if !peek}
    <details class="ws-group trace" open={!!underlay.image}>
      <summary>Trace image</summary>
      <div class="ws-group-body">
        <div class="ws-row">
          <label class="ws-btn grow filebtn">{underlay.image ? 'Replace…' : 'Choose a picture…'}<input type="file" accept="image/*" hidden onchange={pickImage} /></label>
          {#if underlay.image}<button class="ws-btn" onclick={() => underlay.remove()}>Delete</button>{/if}
        </div>
        {#if !underlay.image}
          <div class="ws-muted">Or drop a picture on the map. It lies under the sketch to trace from, for this session only: it is never saved or shared.</div>
        {:else}
          <label class="ws-slider"><span>Opacity</span><output>{Math.round(underlay.opacity * 100)}%</output><input type="range" min="0.05" max="1" step="0.05" bind:value={underlay.opacity} /></label>
          <div class="ws-row">
            <button class="ws-btn" onclick={() => underlay.fit()}>Fit to map</button>
            <button class="ws-btn" aria-pressed={underlay.adjust} class:primary={underlay.adjust} onclick={() => ((underlay.adjust = !underlay.adjust), underlay.adjust && (tracer.picking = null))} title="Drag the picture to move it; a corner to scale; the round handle to turn (Esc leaves)">Adjust</button>
            <button class="ws-icon-btn" aria-pressed={underlay.shown} onclick={() => (underlay.shown = !underlay.shown)} title={underlay.shown ? 'Hide the picture' : 'Show the picture'} aria-label="Show the picture"><Icon name={underlay.shown ? 'eye' : 'eye-off'} /></button>
          </div>
          <div class="nums">
            <label class="ws-field">Centre east (mi)<input class="ws-input" type="number" step="0.5" value={mi(underlay.xf.cx)} onchange={(e) => (underlay.xf.cx = e.currentTarget.valueAsNumber * MI || 0)} /></label>
            <label class="ws-field">Centre south (mi)<input class="ws-input" type="number" step="0.5" value={mi(underlay.xf.cy)} onchange={(e) => (underlay.xf.cy = e.currentTarget.valueAsNumber * MI || 0)} /></label>
            <label class="ws-field">Across (mi)<input class="ws-input" type="number" step="1" min="0.01" value={mi(underlay.widthMi * MI)} onchange={(e) => (underlay.widthMi = e.currentTarget.valueAsNumber)} /></label>
            <label class="ws-field">Turn (°)<input class="ws-input" type="number" step="1" value={Math.round(underlay.xf.rot * 10) / 10} onchange={(e) => (underlay.xf.rot = e.currentTarget.valueAsNumber || 0)} /></label>
          </div>
          <div class="trace-kinds">
            <div class="ws-muted">Pick a colour for what to trace (land is whatever isn’t water), then check the dashed preview.</div>
            {#each TRACE_KINDS as k (k)}
              {@const pk = tracer.picks[k]}
              <details class="kind">
                <summary>
                  <span class="sw" style:background={pk ? rgb(pk) : 'transparent'} class:none={!pk}></span>
                  <span class="kn">{KIND_LABEL[k]}</span>
                  <button class="ws-icon-btn" aria-pressed={tracer.show[k]} onclick={(e) => (e.preventDefault(), (tracer.show[k] = !tracer.show[k]), tracer.version++)} title={tracer.show[k] ? 'Hide in the preview' : 'Show in the preview'} aria-label="Show {KIND_LABEL[k]} in the preview"><Icon name={tracer.show[k] ? 'eye' : 'eye-off'} /></button>
                </summary>
                <div class="kbody">
                  <div class="ws-row">
                    <button class="ws-btn grow" class:primary={tracer.picking === k} onclick={() => pick(k)}>{tracer.picking === k ? 'Click the picture…' : pk ? 'Pick again' : 'Pick colour'}</button>
                    {#if pk}<button class="ws-btn" onclick={() => tracer.clearPick(k)}>Clear</button>{/if}
                  </div>
                  {#if k === 'forest'}
                    <label class="ws-field">Biome<select class="ws-input" bind:value={tracer.biome} onchange={() => tracer.version++}>{#each FOREST_BIOMES as [id, label] (id)}<option value={id}>{label}</option>{/each}</select></label>
                  {/if}
                  <label class="ws-slider"><span>Tolerance</span><output>{Math.round(tracer.params[k].threshold * 100)}%</output><input type="range" min="0" max="1" step="0.01" bind:value={tracer.params[k].threshold} /></label>
                  <label class="ws-slider"><span>Smoothing</span><output>{Math.round(tracer.params[k].smooth * 100)}%</output><input type="range" min="0" max="1" step="0.01" bind:value={tracer.params[k].smooth} /></label>
                  <label class="ws-slider"><span>Minimum size</span><output>{tracer.params[k].minSize}</output><input type="range" min="0" max="1" step="0.005" value={sizeToSlider(tracer.params[k].minSize)} oninput={(e) => (tracer.params[k].minSize = sliderToSize(e.currentTarget.valueAsNumber))} /></label>
                  <button class="ws-btn" onclick={() => tracer.reset(k)} title="Puts these sliders back to their starting values">Defaults</button>
                </div>
              </details>
            {/each}
            <div class="ws-muted status">{#if tracer.picking}Click the picture to pick the {KIND_LABEL[tracer.picking].toLowerCase()} colour (Esc cancels).{:else if tracer.busy}Tracing…{:else if tracer.error}{tracer.error}{:else if tracer.result}{tracer.summary} ({Math.round(tracer.result.ms)} ms){:else if tracer.accepted}{tracer.accepted}{:else}Nothing traced yet.{/if}</div>
            <div class="ws-row">
              <button class="ws-btn primary grow" disabled={!anyShown || tracer.busy || !underlay.visible} onclick={accept} title="Add the shown strokes to the sketch (one undo step)">Accept</button>
              {#if tracer.result || tracer.busy || !anyPick}
                <button class="ws-btn" disabled={!tracer.result} onclick={() => tracer.discard()}>Discard</button>
              {:else}
                <button class="ws-btn" onclick={() => tracer.schedule()} title="Trace the picture again with these picks and controls">Trace again</button>
              {/if}
            </div>
          </div>
        {/if}
      </div>
    </details>
  {/if}

  <div class="foot">
    {#if !peek}<button class="ws-btn" onclick={onStop} title="Leave sketch mode (new strokes are asked about first)">Stop sketching</button>{/if}
    <button class="ws-btn primary grow" onclick={onGenerate} disabled={busy}>Generate from sketch</button>
  </div>
  {#if !peek}<div class="ws-muted note">Uses the Generate settings (the sketch stretches with the map's size). Your changes are kept; those on towns and sites that come out differently are set aside.</div>{/if}
</div>

<style>
  .sketch {
    display: flex;
    flex-direction: column;
    gap: 8px;
    color: var(--ink);
    font: 13px/1.4 var(--font);
  }
  .what {
    line-height: 1.35;
  }
  .bar {
    border-top: 1px solid var(--line-faint);
    padding-top: 6px;
  }
  .grow {
    flex: 1;
  }
  .over {
    color: var(--danger);
  }
  .conflicts > summary {
    color: var(--danger);
  }
  .conflict {
    text-align: left;
    font: 12px var(--font);
    color: var(--ink);
    background: var(--tint);
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    padding: 4px 6px;
    cursor: pointer;
  }
  .foot {
    display: flex;
    gap: 6px;
  }
  .nums {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .nums :global(.ws-field),
  .nums :global(.ws-input) {
    min-width: 0;
    width: 100%;
    box-sizing: border-box;
  }
  .filebtn {
    cursor: pointer;
    text-align: center;
  }
  .note {
    margin-top: -4px;
  }
  .trace-kinds {
    display: flex;
    flex-direction: column;
    gap: 6px;
    border-top: 1px solid var(--line-faint);
    padding-top: 6px;
  }
  .kind > summary {
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
  }
  .kn {
    flex: 1;
  }
  .sw {
    width: 18px;
    height: 18px;
    border-radius: 4px;
    border: 1px solid var(--line-soft);
  }
  .sw.none {
    background: repeating-linear-gradient(45deg, transparent 0 3px, var(--line-faint) 3px 4px);
  }
  .kbody {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px 0 4px 26px;
  }
  .status {
    min-height: 1.4em;
  }
</style>
