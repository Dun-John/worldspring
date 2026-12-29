<script lang="ts">
  import { kbd } from '../ui/shell/layout.svelte';
  // A token's menu at the token, the one place a token is edited: the DM opens it with a click on
  // a token already selected, a right press on a token, a long press (touch or pen), or the "⋯"
  // button beside the selection. Role and colour on top, then a list of rows (name, size, light
  // radius, hidden, whether the players see through its eyes, the players' view following it,
  // floor, step across, claimable by players, its player), then icon buttons: picture, duplicate, remove. Several
  // tokens: their role, size, light, vision, hide or show, duplicate and remove. Kept inside the window (scrolling on
  // a short screen); Escape, a press elsewhere or the map moving closes it.
  import { DEFAULT_SIGHT_FT, MAX_SIGHT_FT, roleOf, SIZES, type Token, type TokenRole } from './state';
  import { TOKEN_COLORS, type PlayController } from './controller';
  import Icon from '../ui/Icon.svelte';
  import { WAY_ICONS } from '../ui/icons';
  import { listSeats, type SeatInfo } from '../online/online.svelte';
  import { radios } from '../ui/roving';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state changes. */
    version: number;
    ids: string[];
    /** The token's box on screen [left, top, right, bottom]: the menu goes beside it. */
    box: [number, number, number, number];
    onPicture: (ids: string[]) => void;
    onClose: () => void;
  }
  let { play, version, ids, box, onPicture, onClose }: Props = $props();

  const ROLES: [TokenRole | 'light', string][] = [
    ['pc', 'PC'],
    ['npc', 'NPC'],
    ['creature', 'Creature'],
    ['object', 'Object'],
    ['light', 'Light'],
  ];
  const sizeLabel = (n: number) => (n === 0.5 ? '½ square' : `${n}×${n}`);

  const tokens = $derived.by<Token[]>(() => {
    void version;
    return ids.map((id) => play.state.tokens[id]).filter((t): t is Token => !!t);
  });
  const one = $derived(tokens.length === 1 ? tokens[0] : null);
  /** The role all of them have (null: they differ). */
  const role = $derived.by<TokenRole | 'light' | null>(() => {
    const rs = new Set(tokens.map((t) => (t.kind === 'light' ? 'light' : roleOf(t))));
    return rs.size === 1 ? [...rs][0] : null;
  });
  const anyShown = $derived(tokens.some((t) => !t.hidden));
  /** The paired exit the one token stands on, if any: it can step across. */
  const across = $derived.by(() => {
    void version;
    return one ? play.linkOf(one.id) : null;
  });
  /** Every seat of the room (from the server: the ones not heard from this session too). */
  let stored = $state<SeatInfo[]>([]);
  $effect(() => {
    const room = play.hosting;
    if (!room) return;
    let live = true;
    listSeats(room)
      .then((l) => live && (stored = l))
      .catch(() => {});
    return () => (live = false);
  });
  const seats = $derived.by(() => {
    void version;
    const heard = play.seatList();
    const out = stored.filter((p) => !p.kicked).map((p) => ({ id: p.id, name: p.name, online: p.online || !!heard.find((h) => h.id === p.id)?.online }));
    for (const h of heard) if (!out.some((o) => o.id === h.id)) out.push(h);
    return out;
  });
  const following = $derived.by(() => {
    void version;
    return play.followTarget;
  });
  /** The one token's building floors (more than one: it can be moved between them). */
  const levels = $derived.by(() => {
    void version;
    return one ? play.levelsOf(one) : [];
  });
  const grid = $derived.by(() => {
    void version;
    return { ...play.state.grid };
  });
  const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

  $effect(() => {
    if (!tokens.length) onClose();
  });

  let el = $state<HTMLDivElement>();
  let w = $state(0);
  let h = $state(0);
  let vw = $state(innerWidth);
  let vh = $state(innerHeight);
  // Beside the token: to its right, or its left when there is no room; kept inside the window
  // (12 px off the edges; it is never taller than the window: it scrolls instead).
  const left = $derived.by(() => {
    const right = box[2] + 8;
    return Math.max(12, Math.min(right + w + 12 <= vw ? right : box[0] - 8 - w, vw - w - 12));
  });
  const top = $derived(Math.max(12, Math.min(box[1], vh - h - 12)));

  // A touch that opened it lifts after it appears: it takes no presses for a moment.
  let ready = $state(false);
  $effect(() => {
    const timer = setTimeout(() => (ready = true), 300);
    return () => clearTimeout(timer);
  });
  /** Until it is ready, a press on the menu does nothing (not to a control, nor to the map under it). */
  function swallow(e: Event) {
    if (ready) return;
    e.preventDefault();
    e.stopPropagation();
  }

  const checked = (e: Event) => (e.target as HTMLInputElement).checked;
  const value = (e: Event) => Number((e.target as HTMLInputElement).value) || 0;
  /** The Light field once changed (not as typed: the shown value is rounded, and would snap under the caret). */
  function setLight(ts: Token[], e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.validity.badInput || input.value.trim() === '') return;
    for (const t of ts) play.updateToken(t.id, { light: value(e) / grid.scale || undefined });
  }
  /** Close, first letting a field being edited commit (blur fires its change). */
  function close() {
    if (el?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    onClose();
  }
  const lightShown = (t: Token) => Math.round((t.light ?? 0) * grid.scale * 10) / 10;
  /** Several tokens: what they share (null: they differ). */
  const common = <T,>(ts: Token[], f: (t: Token) => T): T | null => (ts.length && ts.every((t) => f(t) === f(ts[0])) ? f(ts[0]) : null);
  const chars = $derived(tokens.filter((t) => t.kind === 'character'));
  const groupSize = $derived(common(chars, (t) => t.size));
  const groupLight = $derived(common(tokens, lightShown));
  const groupVision = $derived(common(chars, (t) => !!t.vision));
  const indeterminate = (node: HTMLInputElement, on: boolean) => {
    node.indeterminate = on;
    return { update: (v: boolean) => (node.indeterminate = v) };
  };

  /** A token's sight in the grid's unit (kept in ft, 5 to a square, as `sightSquares` reads it). */
  const sightShown = (t: Token) => Math.round((Math.min(MAX_SIGHT_FT, t.sight ?? DEFAULT_SIGHT_FT) / 5) * grid.scale * 10) / 10;
  /** The Sight field once changed (not as typed, so a half-typed number never applies); empty or
   * not a number puts the old value back. Up to 60 squares; the default kept as none. */
  function setSight(t: Token, e: Event) {
    const input = e.target as HTMLInputElement;
    const v = input.valueAsNumber;
    if (input.value.trim() === '' || !Number.isFinite(v) || v < 0) {
      input.value = String(sightShown(t));
      return;
    }
    const ft = Math.min(MAX_SIGHT_FT, Math.round((v / grid.scale) * 5 * 1000) / 1000);
    input.value = String(Math.round((ft / 5) * grid.scale * 10) / 10);
    play.updateToken(t.id, { sight: ft === DEFAULT_SIGHT_FT ? undefined : ft });
  }

  function setRole(r: TokenRole | 'light') {
    for (const t of tokens) play.setTokenRole(t.id, r);
  }
  function groupSizeSet(e: Event) {
    const size = Number((e.target as HTMLSelectElement).value) || 1;
    for (const t of chars) play.updateToken(t.id, { size });
  }
  function setVisionAll(vision: boolean) {
    for (const t of chars) play.updateToken(t.id, { vision });
  }
  function hideAll(hidden: boolean) {
    for (const t of tokens) play.updateToken(t.id, { hidden });
  }
  function duplicate() {
    play.duplicateSelected();
    close();
  }
  function remove() {
    play.removeSelected();
    close();
  }
  function outside(e: PointerEvent) {
    if (ready && el && !el.contains(e.target as Node)) close();
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }
</script>

<svelte:window onpointerdowncapture={outside} bind:innerWidth={vw} bind:innerHeight={vh} />

<div class="menu ws-panel" onpointerdowncapture={swallow} onpointerupcapture={swallow} onclickcapture={swallow} style:left="{left}px" style:top="{top}px" role="menu" tabindex="-1" bind:this={el} bind:clientWidth={w} bind:clientHeight={h}>
  {#if !one}
    <b class="count">{tokens.length} tokens</b>
  {/if}
  <div class="ws-seg tight" role="radiogroup" use:radios={{ hold: true }} aria-label="Role">
    {#each ROLES as [k, label] (k)}<button class:on={role === k} role="radio" aria-checked={role === k} onclick={() => setRole(k)}>{label}</button>{/each}
  </div>
  {#if one}
    {@const t = one}
    {#if t.kind === 'character'}
      <div class="swatches" role="radiogroup" use:radios={{ hold: true }} aria-label="Colour">
        {#each TOKEN_COLORS as c, i (c)}
          <button class="sw" class:on={t.color === c} style:background={hex(c)} role="radio" aria-checked={t.color === c} aria-label="Colour {i + 1}" onclick={() => play.updateToken(t.id, { color: c })}></button>
        {/each}
      </div>
    {/if}
    <div class="ws-opts">
      <div class="ws-opt">
        <span class="ws-opt-text short">Name</span>
        <input class="ws-input ws-grow name" value={t.name} oninput={(e) => play.updateToken(t.id, { name: (e.target as HTMLInputElement).value })} onkeydown={key} aria-label="Name" />
      </div>
      {#if t.kind === 'character'}
        <div class="ws-opt">
          <span class="ws-opt-text">Size</span>
          <select class="ws-input" value={t.size} onchange={(e) => play.updateToken(t.id, { size: Number((e.target as HTMLSelectElement).value) || 1 })} aria-label="Size">
            {#each SIZES as n (n)}<option value={n}>{sizeLabel(n)}</option>{/each}
          </select>
        </div>
      {/if}
      <div class="ws-opt" title="How far its light reaches (lights the dark)">
        <span class="ws-opt-text">Light radius</span>
        <input class="ws-input num" type="number" min="0" step={grid.scale} value={lightShown(t)} onchange={(e) => setLight([t], e)} aria-label="Light radius ({grid.unit})" />
        <span class="unit">{grid.unit}</span>
      </div>
      <label class="ws-opt">
        <span class="ws-opt-text"><span>Hidden</span><span class="ws-opt-sub">Only you see it</span></span>
        <input type="checkbox" class="ws-switch" checked={!!t.hidden} onchange={(e) => play.updateToken(t.id, { hidden: checked(e) })} />
      </label>
      {#if t.kind === 'character'}
        <label class="ws-opt" title="What it can see, the players see (its sight lifts their fog)">
          <span class="ws-opt-text">Players see through its eyes</span>
          <input type="checkbox" class="ws-switch" checked={!!t.vision} onchange={(e) => play.updateToken(t.id, { vision: checked(e) })} />
        </label>
        {#if t.vision}
          <div class="ws-opt" title="How far it sees: the reach of its line of sight or radius vision">
            <span class="ws-opt-text">Sight</span>
            <input class="ws-input num" type="number" min="0" max={60 * grid.scale} step={grid.scale} value={sightShown(t)} onchange={(e) => setSight(t, e)} aria-label="Sight ({grid.unit})" />
            <span class="unit">{grid.unit}</span>
          </div>
        {/if}
        <label class="ws-opt" title="The players' window goes where it is and keeps it in the middle">
          <span class="ws-opt-text">Players’ view follows</span>
          <input type="checkbox" class="ws-switch" checked={following === t.id} onchange={(e) => play.setFollowTarget(checked(e) ? t.id : null)} />
        </label>
      {/if}
      {#if levels.length > 1}
        <div class="ws-opt" title="Move it to another floor of this building">
          <span class="ws-opt-text">Floor</span>
          <select class="ws-input" aria-label="Floor" value={Number(t.loc.slice(t.loc.lastIndexOf('@') + 1))} onchange={(e) => play.tokenToLevel(t.id, Number((e.target as HTMLSelectElement).value) || 0)}>
            {#each levels as l (l.i)}<option value={l.i}>{l.name}</option>{/each}
          </select>
        </div>
      {/if}
      {#if across}
        {@const a = across}
        <div class="ws-opt" title="Move it to the other end, and your view with it">
          <span class="ws-opt-text"><span>Step across</span><span class="ws-opt-sub">{a.label}</span></span>
          <button class="ws-btn" role="menuitem" onclick={() => (void play.stepAcross(t.id), close())}><Icon name={WAY_ICONS[a.way] ?? 'link'} size={16} /> Go</button>
        </div>
      {/if}
      {#if t.kind === 'character' && play.inRoom && !t.hidden}
        <label class="ws-opt" title="A player may take it from their window, if no one has it">
          <span class="ws-opt-text">Player character (claimable)</span>
          <input type="checkbox" class="ws-switch" checked={!!t.pc} onchange={(e) => play.updateToken(t.id, { pc: checked(e) || undefined })} />
        </label>
      {/if}
      {#if t.kind === 'character' && play.inRoom}
        <div class="ws-opt" title="The player who can move this token">
          <span class="ws-opt-text">Player</span>
          <select class="ws-input" value={t.owner ?? ''} onchange={(e) => play.updateToken(t.id, { owner: (e.target as HTMLSelectElement).value || undefined })} aria-label="Player">
            <option value="">Nobody</option>
            {#each seats as s (s.id)}<option value={s.id}>{s.name || 'Player'}{s.online ? '' : ' (away)'}</option>{/each}
            {#if t.owner && !seats.some((s) => s.id === t.owner)}<option value={t.owner}>Player</option>{/if}
          </select>
        </div>
      {/if}
    </div>
  {:else}
    <div class="ws-opts">
      <label class="ws-opt">
        <span class="ws-opt-text"><span>Hidden</span><span class="ws-opt-sub">Only you see them</span></span>
        <input type="checkbox" class="ws-switch" checked={!anyShown} onchange={(e) => hideAll(checked(e))} />
      </label>
      {#if chars.length}
        <div class="ws-opt">
          <span class="ws-opt-text">Size</span>
          <select class="ws-input" value={groupSize ?? ''} onchange={(e) => groupSizeSet(e)} aria-label="Size">
            {#if groupSize === null}<option value="" disabled>Mixed</option>{/if}
            {#each SIZES as n (n)}<option value={n}>{sizeLabel(n)}</option>{/each}
          </select>
        </div>
      {/if}
      <div class="ws-opt" title="How far their light reaches (lights the dark)">
        <span class="ws-opt-text">Light radius</span>
        <input class="ws-input num" type="number" min="0" step={grid.scale} value={groupLight ?? ''} placeholder={groupLight === null ? 'Mixed' : ''} onchange={(e) => setLight(tokens, e)} aria-label="Light radius ({grid.unit})" />
        <span class="unit">{grid.unit}</span>
      </div>
      {#if chars.length}
        <label class="ws-opt" title="What they can see, the players see (their sight lifts the fog)">
          <span class="ws-opt-text">Players see through their eyes</span>
          <input type="checkbox" class="ws-switch" checked={groupVision === true} use:indeterminate={groupVision === null} onchange={(e) => setVisionAll(checked(e))} />
        </label>
      {/if}
    </div>
    <div class="ws-hint">Drag one to move them all; they come along into buildings, up and down floors, and back out.</div>
  {/if}
  <div class="actions">
    {#if one?.kind === 'character'}
      {@const t = one}
      <button class="ws-icon-btn" role="menuitem" title="Picture…" aria-label="Picture" onclick={() => onPicture([t.id])}><Icon name="image" size={18} /></button>
      {#if t.image}<button class="ws-btn quiet" role="menuitem" onclick={() => void play.setTokenImage(t.id, null)}>No picture</button>{/if}
    {/if}
    <span class="ws-grow"></span>
    <button class="ws-icon-btn" role="menuitem" title={`Duplicate${kbd(' (Ctrl+D)')}`} aria-label="Duplicate" onclick={duplicate}><Icon name="copy" size={18} /></button>
    <button class="ws-icon-btn bad" role="menuitem" title={one ? 'Delete (Del)' : `Delete ${tokens.length} tokens (Del)`} aria-label={one ? 'Delete' : `Delete ${tokens.length} tokens`} onclick={remove}><Icon name="trash" size={18} /></button>
  </div>
</div>

<style>
  .tight > button {
    padding: 0 2px;
    font-size: 12px;
  }
  .menu {
    position: fixed;
    z-index: var(--z-menu);
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 10px;
    width: 296px;
    max-width: calc(100vw - 24px);
    max-height: calc(100dvh - 24px);
    overflow-y: auto;
    overscroll-behavior: contain;
    box-sizing: border-box;
    outline: none;
  }
  .menu > * {
    flex-shrink: 0;
  }
  .short {
    flex: none;
  }
  .name {
    font-weight: bold;
  }
  .num {
    width: 64px;
  }
  .unit {
    flex: none;
    color: var(--ink-2);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 4px;
    padding-top: 6px;
    border-top: 1px solid var(--line-faint);
  }
  .bad {
    color: var(--danger);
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
  .count {
    font-weight: bold;
  }
</style>
