<script lang="ts">
  // Edit › Rooms: tools for the map (rooms, corridors, rock, doors, props, the way down; in a
  // building rooms, wall lines, walls taken away, doors, furniture, the stairs), the room chosen
  // (what it is, its name, a raised floor, the boss chamber, props), its levels (folded away), and,
  // pinned at the bottom, what is wrong with the site (how many, and the list over it), undo, redo and Save (only once
  // nothing breaks the rules a site keeps). Props are chosen in the item picker: a building's furniture
  // and indoor props or a site's props, in groups, and the pictures uploaded in Objects. A
  // building's storeys are added or taken away here too (the building follows on Save), and its
  // levels below ground.
  import { plainName } from '../render/plainNames';
  import type { SpriteMeta, UnderCatalog } from '../gen/protocol';
  import type { HeldView } from '../editor/placing';
  import type { DesignMode, DesignSettings, SiteDesigner } from '../editor/site/designer';
  import { BOSS } from '../editor/site/designer';
  import { cellarsOf, SPANS, TERRAIN } from '../editor/site/model';
  import { groupRooms } from '../editor/roomGroups';
  import { INSIDE_GROUPS, itemGroup, looks, turnsInside } from '../editor/itemGroups';
  import { HOUSES, houseOf, lookName } from '../render/furniture';
  import { InteriorLayer, lockColor } from '../render/InteriorLayer';
  import { APSE_N, CAVERN, CHAMFERED, isApse, OCTAGON, ROUND } from '../render/roomShapes';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';
  import InHand from './InHand.svelte';
  import ItemPicker, { type PickItem } from './ItemPicker.svelte';
  import { remember, remembered, shell, tapped } from './shell/layout.svelte';
  import { sentence } from './gazetteer';
  import { radios } from './roving';

  interface Props {
    designer: SiteDesigner;
    /** Bumped on every change to the draft (the designer is not reactive). */
    version: number;
    settings: DesignSettings;
    catalog: UnderCatalog | null;
    name: string;
    renames: Record<string, string>;
    /** A design of this site is saved (it can go back to the generated one). */
    saved: boolean;
    /** Uploaded pictures (asset id → name and rules), and a picture's URL. */
    sprites: Record<string, SpriteMeta>;
    picture: (asset: string) => Promise<string | null>;
    /** Only the tools and Save (the panel is folded down). */
    peek?: boolean;
    onRename: (id: string, name: string) => void;
    onSave: () => void;
    onReset: () => void;
    onProblem: (level: number, at?: [number, number]) => void;
    /** The piece picked up, if any. */
    held: HeldView;
    /** To the ways across (paired exits between levels and places below ground), if they can be put down here. */
    onLinks?: () => void;
  }

  let { designer, version, settings = $bindable(), catalog, name, renames, saved, sprites, picture, peek = false, onRename, onSave, onReset, onProblem, held, onLinks }: Props = $props();

  const LANDING: { key: DesignMode; label: string; icon: IconName; kbd: string; hint: string } = { key: 'landing', label: 'Stair landing', icon: 'target', kbd: 'Y', hint: 'Click a floor square on this level: the stairs come out there (underground, the way up sits there too). Click it again to leave it to the generator.' };
  const TOOLS: { key: DesignMode; label: string; icon: IconName; kbd: string; hint: string }[] = [
    { key: 'select', label: 'Choose', icon: 'pointer', kbd: 'V', hint: 'Click a room to choose it.' },
    { key: 'room', label: 'Room', icon: 'room', kbd: 'R', hint: 'Paint squares into the room chosen, else into a new room of the kind below.' },
    { key: 'rect', label: 'Rectangle', icon: 'square', kbd: 'X', hint: 'Drag out a new room of the kind below.' },
    { key: 'corridor', label: 'Corridor', icon: 'corridor', kbd: 'H', hint: 'Paint the level’s passages.' },
    { key: 'rock', label: 'Rock', icon: 'rock', kbd: 'K', hint: 'Fill squares back with rock (props on them go too).' },
    { key: 'door', label: 'Door', icon: 'door', kbd: 'O', hint: 'Click a wall between two rooms: a door, again a secret door, again none. With Portcullis chosen below, an iron grate (shut, it stops a step but not the eye), again none. With a lock colour chosen below, a door with that lock; again, unlocked. Put its key down from Props › Locks & keys.' },
    { key: 'terrain', label: 'Terrain', icon: 'waves', kbd: 'A', hint: 'Drag out a rectangle of what is chosen below on bare floor. Bridges and stepping stones go over water and chasms; Clear leaves bare floor. Deep water and chasms block the way until a bridge or stones cross them.' },
    { key: 'prop', label: 'Props', icon: 'chest', kbd: 'F or Q', hint: 'Click to put the prop down. Click a prop to pick it up (even with another chosen), click again to put it down. T turns the prop pointed at, else what is in your hand, and Look by the turn buttons picks its look; Del deletes it, Esc empties the hand. On a touch screen, tap to move it, then ✓.' },
    { key: 'stairs', label: 'Way down', icon: 'stairs', kbd: 'W', hint: 'Click a square for this level’s way down; the way up below follows.' },
    LANDING,
  ];
  // A building's: walls are where rooms meet; its floors follow its storeys.
  const BUILDING_TOOLS: typeof TOOLS = [
    { key: 'select', label: 'Choose', icon: 'pointer', kbd: 'V', hint: 'Click a room to choose it.' },
    { key: 'room', label: 'Room', icon: 'room', kbd: 'R', hint: 'Paint squares into the room chosen, else into a new room of the kind below.' },
    { key: 'rect', label: 'Rectangle', icon: 'square', kbd: 'X', hint: 'Drag out a new room of the kind below, inside the walls.' },
    { key: 'wall', label: 'Wall', icon: 'wall', kbd: 'L', hint: 'Draw a line along the grid across a room (or click by a grid line): the wall runs on to the room’s walls and splits it in two.' },
    { key: 'merge', label: 'Delete a wall', icon: 'eraser', kbd: 'E', hint: 'Click a wall between two rooms: they become one.' },
    { key: 'door', label: 'Door', icon: 'door', kbd: 'O', hint: 'Click a wall between two rooms: a door, again a secret door, again none (with Portcullis chosen below, an iron grate, again none). With a lock colour chosen below, a door with that lock between two rooms. In an outside wall of the ground floor: a back door, again the front door, again none.' },
    { key: 'prop', label: 'Furniture', icon: 'chest', kbd: 'F or Q', hint: 'Click to put the piece down (furniture, a prop or one of your pictures). Click a piece to pick it up (even with another chosen), click again to put it down. T turns the piece pointed at, else what is in your hand, and Look by the turn buttons picks its look; Del deletes it, Esc empties the hand. On a touch screen, tap to move it, then ✓.' },
    { key: 'stairs', label: 'Stairs', icon: 'stairs', kbd: 'W', hint: 'Drag out the stair block (1 to 3 squares each way): the same squares on every floor it reaches. Furniture there goes.' },
    LANDING,
  ];
  // The door tool's locks (colours as `Door::lock` and a key's look) and the terrain tool's choices.
  const LOCKS = Array.from({ length: 31 }, (_, i) => i + 1);
  const TERRAINS: [string, string][][] = [
    [['water_shallow', 'Shallow water'], ['water_deep', 'Deep water'], ['chasm', 'Chasm'], ['rubble_slope', 'Rubble slope'], ['lava', 'Lava']],
    [['rope_bridge', 'Rope bridge'], ['stone_bridge', 'Stone bridge'], ['stepping_stone', 'Stepping stones'], ['', 'Clear']],
  ];
  const cap = (k: string) => k.charAt(0).toUpperCase() + k.slice(1);

  // The designer as it is now (read again on every change: `version`).
  const now = $derived.by(() => {
    void version;
    const d = designer;
    return { draft: d.draft, level: d.level, selected: d.selected, problems: d.problems, dirty: d.dirty, canUndo: d.canUndo, canRedo: d.canRedo, storeys: d.storeys, storeysChanged: d.storeysChanged, cellars: d.draft ? cellarsOf(d.draft) : 0 };
  });
  const draft = $derived(now.draft);
  const building = $derived(draft?.kind === 'building');
  const tools = $derived(building ? BUILDING_TOOLS : TOOLS);
  const level = $derived(now.level);
  const lv = $derived(draft?.levels[level] ?? null);
  const room = $derived(now.selected !== null && lv ? (lv.rooms[now.selected] ?? null) : null);
  const roomId = $derived(now.selected !== null ? `r:${designer.id}:${level}:${now.selected}` : '');
  const theme = $derived(building ? null : (catalog?.themes.find((t) => t.key === draft?.theme) ?? null));
  const own = $derived(theme?.rooms ?? []);
  const allRooms = $derived((building ? catalog?.building.rooms : catalog?.rooms) ?? []);
  const others = $derived(allRooms.filter((k) => !own.includes(k)));
  const problems = $derived(now.problems);
  const blocking = $derived(problems.filter((p) => p.blocking).length);
  /** The room kinds to choose from: this site's own first, then the rest in groups. */
  const roomName = (k: string) => cap(plainName(k));
  const roomGroups = $derived([...(own.length ? [{ label: 'This site’s', kinds: own }] : []), ...groupRooms(others, roomName)]);
  // The list of problems over Save: as this viewer left it, but opened when the first one that
  // keeps the design from being saved comes.
  let listed = $state(remembered('design.problems', true));
  let hadBlocking = false;
  $effect(() => {
    if (blocking > 0 && !hadBlocking) listed = true;
    hadBlocking = blocking > 0;
  });
  function toggleProblems() {
    if (peek) {
      // (Folded down to the tools: unfolded to show them.)
      if (shell.phone) shell.snap = 'half';
      else shell.collapsed = false;
      listed = true;
    } else listed = !listed;
    remember('design.problems', listed);
  }
  const tool = $derived(tools.find((t) => t.key === settings.mode));
  // A room's shapes (an apse goes away from its doors; Turn moves it round).
  const SHAPES = [
    { code: 0, label: 'Square corners' },
    { code: ROUND, label: 'Round' },
    { code: OCTAGON, label: 'Octagonal' },
    { code: APSE_N, label: 'With an apse' },
    { code: CHAMFERED, label: 'Corners cut' },
    { code: CAVERN, label: 'Cavern breaking in' },
  ];
  // The picker: a building's furniture and indoor props, or a site's props; then your pictures.
  type Piece = { kind: string; name: string; cover: number; blocks: boolean; height_ft: number; hazard: string | null; w: number; h: number };
  const pieces = $derived.by((): Piece[] => {
    if (!building) return catalog?.props ?? [];
    const all = [...(catalog?.building.furniture.map((f) => ({ ...f, hazard: null })) ?? []), ...(catalog?.building.props ?? [])];
    return all.filter((p, i) => all.findIndex((q) => q.kind === p.kind) === i);
  });
  const SHORT_COVER = ['', '½ cover', '¾ cover', 'total cover'];
  const rules = (blocks: boolean, cover: number, height: number) => [blocks ? 'blocks movement' : 'passable', SHORT_COVER[cover] ?? '', `${+height.toFixed(1)} ft`].filter(Boolean).join(' · ');
  const squares = (w: number, h: number) => `${w}×${h} square${w * h === 1 ? '' : 's'}`;
  const items = $derived<PickItem[]>([
    ...pieces.map((p): PickItem => {
      const n = looks(p.kind, !building);
      return {
        id: p.kind,
        name: cap(p.name),
        group: itemGroup(p.kind),
        thumb: p.kind,
        key: p.kind,
        size: squares(p.w, p.h),
        rules: rules(p.blocks, p.cover, p.height_ft),
        note: `${n > 1 ? `${n} looks` : 'One look'} · ${turnsInside(p.kind, !building, p.w, p.h) ? 'can be turned' : 'same any way round'}`,
        hazard: p.hazard,
      };
    }),
    ...Object.entries(sprites).map(([asset, m]): PickItem => {
      const n = Math.max(1, Math.min(6, Math.ceil(m.size || 1)));
      return { id: `s:${asset}`, name: m.name || 'Your picture', group: 'Yours', asset, size: squares(n, n), rules: rules(m.blocks_move, m.cover, m.height_ft), note: 'Your picture · can be turned' };
    }),
  ]);
  // The chosen piece, as the "in hand" row names it.
  const chosenName = $derived(settings.prop.startsWith('s:') ? sprites[settings.prop.slice(2)]?.name || 'Your picture' : cap(pieces.find((p) => p.kind === settings.prop)?.name ?? settings.prop));
  const thumbs = () => InteriorLayer.sheet(!building, pieces.map(({ kind, w, h }) => ({ kind, w, h })));
  let sure = $state<'' | 'level' | 'reset' | 'room' | 'storey' | 'cellar'>('');

  /** Ask twice before something that can't be put back in one click. */
  function twice(what: typeof sure, act: () => void) {
    if (sure === what) {
      sure = '';
      act();
    } else {
      sure = what;
      setTimeout(() => sure === what && (sure = ''), 3000);
    }
  }

  function pickProp(id: number | string) {
    const kind = String(id);
    const p = pieces.find((x) => x.kind === kind);
    const n = kind.startsWith('s:') ? Math.max(1, Math.min(6, Math.ceil(sprites[kind.slice(2)]?.size || 1))) : 1;
    settings = { ...settings, mode: 'prop', prop: kind, pw: p?.w ?? n, ph: p?.h ?? n, back: null, variant: kind === 'key' ? 1 : null };
    // (A phone's sheet goes down to its tools: the map shows where it goes.)
    if (shell.phone) shell.snap = 'peek';
  }

  // The Look menu: the held piece's, else the chosen one's (a picture has one look).
  const lookKind = $derived(held ? (held.kind ?? '') : settings.prop);
  const lookCount = $derived(lookKind && !lookKind.startsWith('s:') ? looks(lookKind, !building) : 1);
  const lookNow = $derived(held ? (held.variant ?? null) : settings.variant);
  const banner = $derived(building && (lookKind === 'wall_banner' || lookKind === 'standing_banner'));
  const ownLook = $derived(banner ? `This building’s house (${HOUSES[houseOf(designer.id)].name.toLowerCase()})` : 'Its own (by where it is)');

  const saveWhy = $derived(blocking ? 'Fix the problems marked ✕ first' : !now.dirty ? 'Nothing new to save' : 'Save the design (Ctrl+S)');
</script>

{#snippet kinds()}
  {#each roomGroups as g (g.label)}
    <optgroup label={g.label}>
      {#each g.kinds as k (k)}<option value={k}>{roomName(k)}</option>{/each}
    </optgroup>
  {/each}
{/snippet}

<div class="design">
  {#if !peek}<div class="site">Designing <b>{name}</b> <span class="ws-muted">· {building ? (lv?.name ?? '') : `level ${level + 1} of ${draft?.levels.length ?? 1}`}</span></div>{/if}
  <!-- (Each with its name; folded down to one row of icons, the name of the one chosen under them.) -->
  <div class="tools" class:row={peek} style:--tools={tools.length + (onLinks ? 1 : 0)}>
    <div class="set" role="radiogroup" use:radios aria-label="Design tools">
    {#each tools as t (t.key)}
      <button class="ws-icon-btn" role="radio" aria-checked={settings.mode === t.key} title="{t.label} ({t.kbd})" aria-label={t.label} onclick={() => (settings = { ...settings, mode: t.key })}><Icon name={t.icon} size={peek ? 20 : 16} />{#if !peek}<span>{t.label}</span>{/if}</button>
    {/each}
    </div>
    {#if onLinks}<button class="ws-icon-btn" title="Stairs & passages (J): stairs, ladders, passages to another level or place below ground" aria-label="Stairs & passages" onclick={onLinks}><Icon name="link" size={peek ? 20 : 16} />{#if !peek}<span>Passages</span>{/if}</button>{/if}
  </div>
  {#if peek}<div class="ws-muted">{tool?.label}</div>{/if}
  {#if settings.mode === 'prop' && (held || settings.prop)}
    <InHand
      name={held?.name ?? chosenName}
      held={!!held}
      quarter={true}
      turns={held ? held.turns : settings.pw !== settings.ph || turnsInside(settings.prop, !building, settings.pw, settings.ph)}
      turn=""
      auto={held ? held.auto : settings.back !== null}
      onTurn={(d) => designer.turn(d, false)}
      onAuto={() => designer.turnReset()}
      onEmpty={() => designer.escape()}
    >
      {#snippet look()}
        {#if lookCount > 1}
          <select
            class="ws-input look"
            aria-label="Look"
            title={banner ? 'Look: the house whose colours it flies (left to itself, every banner in this building flies the same)' : 'Look: which of its looks it has'}
            value={lookNow === null ? '' : String(Math.min(lookNow, lookCount - 1))}
            onchange={(e) => designer.setLook(e.currentTarget.value === '' ? null : Number(e.currentTarget.value))}
          >
            <!-- (A key's look is its colour, 1-7: one with none would open nothing.) -->
            {#if lookKind !== 'key'}<option value="">{ownLook}</option>{/if}
            {#each { length: lookCount } as _, v (v)}{#if lookKind !== 'key' || v > 0}<option value={String(v)}>{lookName(lookKind, v)}</option>{/if}{/each}
          </select>
        {/if}
      {/snippet}
      {#snippet size()}
        {#if held}<output>{held.size}</output>
        {:else}
          <input class="ws-input" type="number" min="1" max="6" bind:value={settings.pw} aria-label="Across" /> ×
          <input class="ws-input" type="number" min="1" max="6" bind:value={settings.ph} aria-label="Down" />
        {/if}
      {/snippet}
    </InHand>
  {/if}
  {#if !peek}
    <div><b>{tool?.label}</b> <span class="ws-hint">{tapped(tool?.hint ?? '')}</span></div>

    {#if settings.mode === 'room' || settings.mode === 'rect'}
      <label class="ws-field">
        New room
        <select class="ws-input" bind:value={settings.kind}>
          {@render kinds()}
        </select>
      </label>
    {/if}
    {#if settings.mode === 'room' || settings.mode === 'corridor' || settings.mode === 'rock'}
      <div class="ws-field">
        Brush
        <div class="ws-seg" role="radiogroup" use:radios aria-label="Brush">
          {#each [1, 2, 3] as w (w)}<button class:on={settings.width === w} role="radio" aria-checked={settings.width === w} onclick={() => (settings.width = w)}>{w} square{w > 1 ? 's' : ''}</button>{/each}
        </div>
      </div>
    {/if}
    {#if settings.mode === 'room' || settings.mode === 'rect' || settings.mode === 'corridor' || settings.mode === 'stairs' || settings.mode === 'wall'}
      <label class="switch"><span class="ws-grow">Add doors where a room would be shut off</span><input type="checkbox" class="ws-switch" bind:checked={settings.autoDoors} /></label>
    {/if}
    {#if settings.mode === 'door'}
      <div class="ws-field">
        Kind
        <div class="ws-seg" role="radiogroup" use:radios aria-label="Kind of door">
          <button class:on={!settings.portcullis} role="radio" aria-checked={!settings.portcullis} title="Doors (again: a secret door)" onclick={() => (settings.portcullis = false)}>Door</button>
          <button class:on={!!settings.portcullis} role="radio" aria-checked={!!settings.portcullis} title="An iron grate: shut, it stops a step but not the eye; in play the DM raises and lowers it" onclick={() => (settings.portcullis = true)}>Portcullis</button>
        </div>
      </div>
    {/if}
    {#if settings.mode === 'door'}
      <div class="ws-field">
        Lock
        <div class="ws-seg locks" role="radiogroup" use:radios aria-label="Lock">
          <button class:on={settings.lock === 0} role="radio" aria-checked={settings.lock === 0} title="Plain and secret doors" onclick={() => (settings.lock = 0)}>None</button>
          {#each LOCKS as c (c)}
            <button class:on={settings.lock === c} role="radio" aria-checked={settings.lock === c} title="{lookName('key', c)} lock: its key is the {lookName('key', c).toLowerCase()} one" aria-label="{lookName('key', c)} lock" onclick={() => (settings.lock = c)}>
              <span class="swatch" style:background={'#' + lockColor(c).toString(16).padStart(6, '0')}></span>
            </button>
          {/each}
        </div>
        {#if settings.lock}<span class="ws-hint">{lookName('key', settings.lock)}: {tapped('click')} a door to lock it with this colour, again to unlock it. One key of the same colour opens it.</span>{/if}
      </div>
    {/if}
    {#if settings.mode === 'terrain' && !building}
      <div class="ws-field">
        Paint
        <div class="rows" role="radiogroup" use:radios aria-label="Paint">
          {#each TERRAINS as row, r (r)}
            <div class="ws-seg" role="presentation">
              {#each row as [k, label] (k)}<button class:on={settings.terrain === k} role="radio" aria-checked={settings.terrain === k} onclick={() => (settings.terrain = k)}>{label}</button>{/each}
            </div>
          {/each}
        </div>
        {#if settings.terrain && SPANS.has(settings.terrain)}<span class="ws-hint">Lies over water or a chasm (or bare floor): walkable.</span>
        {:else if settings.terrain && TERRAIN.has(settings.terrain)}<span class="ws-hint">{settings.terrain === 'water_deep' || settings.terrain === 'chasm' ? 'Blocks movement, not sight.' : settings.terrain === 'lava' ? 'Burns whoever steps in (10d10 fire); nothing else stands on it.' : 'Walkable, difficult going.'}</span>{/if}
      </div>
    {/if}
    {#if settings.mode === 'prop'}
      <ItemPicker {items} groups={[...INSIDE_GROUPS, 'Other']} chosen={[settings.prop]} context={building ? 'building' : 'underground'} {thumbs} {picture} onPick={pickProp} />
    {/if}

    {#if room && now.selected !== null}
      {@const ri = now.selected}
      <section class="card">
        <div class="ws-label">Room chosen</div>
        <div class="ws-row">
          <label class="ws-field ws-grow">
            Kind
            <select class="ws-input" value={room.kind} onchange={(e) => designer.setRoom(ri, { kind: e.currentTarget.value })}>
              {#if !own.includes(room.kind) && !allRooms.includes(room.kind)}<option value={room.kind}>{roomName(room.kind)}</option>{/if}
              {@render kinds()}
            </select>
          </label>
          <label class="ws-field ws-grow">
            Name
            <input class="ws-input" value={renames[roomId] ?? ''} placeholder={cap(plainName(room.kind))} onchange={(e) => onRename(roomId, e.currentTarget.value.trim())} />
          </label>
        </div>
        <div class="ws-row">
          <label class="ws-field ws-grow">
            Shape
            <select class="ws-input" value={isApse(room.shape) ? APSE_N : (room.shape ?? 0)} onchange={(e) => {
                // (Shown as the room is until the change is taken: a refused one leaves it so.)
                const want = +e.currentTarget.value;
                e.currentTarget.value = String(isApse(room.shape) ? APSE_N : (room.shape ?? 0));
                designer.setShape(ri, want);
              }} title="Drawn so; play keeps to the squares, which are fitted to the shape">
              {#each SHAPES.filter((s) => !building || s.code !== CAVERN) as s (s.code)}<option value={s.code}>{s.label}</option>{/each}
            </select>
          </label>
          {#if isApse(room.shape)}<button class="ws-btn" onclick={() => designer.turnApse(ri)} title="The apse a side round">Turn the apse</button>{/if}
        </div>
        {#if !building}
          <div class="ws-field">
            Floor
            <div class="ws-seg" role="radiogroup" use:radios={{ hold: true }} aria-label="Floor">
              {#each [0, 5, 10] as f (f)}<button class:on={room.raise_ft === f} role="radio" aria-checked={room.raise_ft === f} onclick={() => designer.setRoom(ri, { raise_ft: f })}>{f ? `Raised ${f} ft` : 'Level'}</button>{/each}
            </div>
          </div>
          <label class="switch">
            <span class="ws-grow">The boss chamber</span>
            <input type="checkbox" class="ws-switch" checked={room.kind === BOSS} onchange={(e) => designer.setRoom(ri, { kind: e.currentTarget.checked ? BOSS : (own.find((k) => k !== BOSS && k !== theme?.passage) ?? 'chamber') })} />
          </label>
        {/if}
        <div class="ws-row wrap">
          <button class="ws-btn" onclick={() => designer.furnish(ri)} title={building ? 'Furniture for its kind of room, where it fits' : 'Props from its kind’s kit, where they fit'}>Furnish</button>
          <button class="ws-btn" onclick={() => designer.clearProps(ri)}>{building ? 'Clear furniture' : 'Clear props'}</button>
          {#if !building}<button class="ws-btn" class:danger={sure === 'room'} onclick={() => twice('room', () => designer.deleteRoom(ri))}>{sure === 'room' ? 'Fill it in?' : 'Fill in'}</button>{/if}
        </div>
      </section>
    {/if}

    <details class="ws-group" open={remembered('design.site', false)} ontoggle={(e) => remember('design.site', e.currentTarget.open)}>
      <summary>{building ? 'Building' : 'Site'}</summary>
      <div class="ws-group-body">
        <div class="ws-row wrap">
          {#if !building}
            <button class="ws-btn" onclick={() => designer.addLevel()} disabled={(draft?.levels.length ?? 0) >= (catalog?.max_levels ?? 6)}>Add a level below</button>
            <button class="ws-btn" class:danger={sure === 'level'} onclick={() => twice('level', () => designer.removeLevel())} disabled={(draft?.levels.length ?? 0) <= 1}>{sure === 'level' ? 'Fill it in?' : 'Fill in the deepest'}</button>
          {/if}
          <button class="ws-btn" onclick={() => designer.addDoors()}>Doors where needed</button>
        </div>
        {#if building}
          <div class="ws-hint">{now.storeys} {now.storeys === 1 ? 'storey' : 'storeys'} above ground{now.storeysChanged ? ': the building follows on Save' : ''}</div>
          <div class="ws-row wrap">
            <button class="ws-btn" onclick={() => designer.setStoreys(now.storeys + 1)} disabled={now.storeys >= (catalog?.building.max_floors ?? 8)}>Add a floor on top</button>
            <button class="ws-btn" class:danger={sure === 'storey'} onclick={() => twice('storey', () => designer.setStoreys(now.storeys - 1))} disabled={now.storeys <= 1}>{sure === 'storey' ? 'Delete it?' : 'Delete the top floor'}</button>
          </div>
          <div class="ws-hint">{now.cellars === 0 ? 'No cellar' : now.cellars === 1 ? 'A cellar' : `${now.cellars} levels below ground`}</div>
          <div class="ws-row wrap">
            <button class="ws-btn" onclick={() => designer.setCellars(now.cellars + 1)} disabled={now.cellars >= (catalog?.building.max_cellars ?? 3)}>Add a level below</button>
            <button class="ws-btn" class:danger={sure === 'cellar'} onclick={() => twice('cellar', () => designer.setCellars(now.cellars - 1))} disabled={now.cellars < 1}>{sure === 'cellar' ? 'Fill it in?' : 'Fill in the deepest'}</button>
          </div>
        {/if}
      </div>
    </details>
  {/if}

  <div class="foot">
    {#if problems.length}
      <!-- (Beside Save, so always in view however low the panel is.) -->
      {#if listed && !peek}
        <ul class="problems" id="design-problems" aria-label="Problems">
          {#each problems as p, i (i)}
            <li class:blocking={p.blocking}><button onclick={() => onProblem(p.level, p.at)} title="Show where">{p.blocking ? '✕' : '!'} {sentence(p.text)}</button></li>
          {/each}
        </ul>
      {/if}
      <button class="count" class:blocking={blocking > 0} onclick={toggleProblems} aria-expanded={listed && !peek} aria-controls={listed && !peek ? 'design-problems' : undefined}>
        <Icon name={listed && !peek ? 'chevron-down' : 'chevron-up'} size={14} />{problems.length} {problems.length === 1 ? 'problem' : 'problems'}
      </button>
    {/if}
    <button class="ws-icon-btn" onclick={() => designer.undo()} disabled={!now.canUndo} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" /></button>
    <button class="ws-icon-btn" onclick={() => designer.redo()} disabled={!now.canRedo} title="Redo (Ctrl+Y)" aria-label="Redo"><Icon name="redo" /></button>
    {#if saved && !peek}<button class="ws-btn quiet" class:danger={sure === 'reset'} onclick={() => twice('reset', onReset)} title={building ? 'Deletes the design and puts back the inside the generator made' : 'Deletes the design and puts back the site the generator made'}>{sure === 'reset' ? 'Delete the design?' : 'As generated'}</button>{/if}
    <span class="ws-grow"></span>
    <button class="ws-btn primary" onclick={onSave} disabled={!now.dirty || blocking > 0} title={saveWhy}>{blocking ? `Save (${blocking} to fix)` : 'Save'}</button>
  </div>
</div>

<style>
  .design {
    display: flex;
    flex-direction: column;
    gap: 8px;
    color: var(--ink);
    font: 13px/1.4 var(--font);
  }
  .site {
    font-size: 14px;
  }
  .wrap {
    flex-wrap: wrap;
  }
  /* (Its buttons lie in the row with the one after them.) */
  .set {
    display: contents;
  }
  .tools {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 2px;
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .look {
    max-width: 16em;
  }
  .locks {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--tap), 1fr));
    gap: 2px;
    max-width: 20em;
    border: none;
    overflow: visible;
    background: transparent;
  }
  .locks > button {
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--btn);
    min-width: var(--tap);
  }
  .locks > button:first-child {
    grid-column: 1 / -1;
  }
  .swatch {
    display: inline-block;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 1.5px solid var(--line);
  }
  .tools.row {
    grid-template-columns: repeat(var(--tools, 8), 1fr);
  }
  .tools .ws-icon-btn {
    width: auto;
    height: auto;
    min-height: var(--tap);
    flex-direction: column;
    gap: 1px;
    padding: 3px 1px;
    font-size: 11px;
    line-height: 1.15;
  }
  .switch {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    cursor: pointer;
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius);
    background: var(--sunk);
  }
  /* How many problems: a line over Save, the list over it. */
  .count {
    all: unset;
    box-sizing: border-box;
    flex: 1 0 100%;
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: var(--tap);
    font-weight: bold;
    color: var(--warn);
    cursor: pointer;
  }
  .count:focus-visible {
    outline: 2px solid var(--gold);
    outline-offset: -2px;
  }
  .count.blocking {
    color: var(--danger);
  }
  .problems {
    flex: 1 0 100%;
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: min(140px, 12dvh);
    overflow-y: auto;
  }
  .problems button {
    all: unset;
    display: block;
    padding: 2px 0;
    cursor: pointer;
    color: var(--warn);
  }
  .problems .blocking button {
    color: var(--danger);
  }
  .problems button:hover,
  .problems button:focus-visible {
    text-decoration: underline;
  }
  .foot {
    position: sticky;
    bottom: -10px;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    margin: 0 -10px -10px;
    padding: 8px 10px 10px;
    background: var(--paper-solid);
    border-top: 1px solid var(--line-faint);
  }
</style>
