<script lang="ts">
  // The players' window: the map as the DM shares it (no DM-only things, no notes), with the
  // tokens, fog, rulers and pings of play mode. Drag and zoom freely unless the DM holds the
  // view. One bar in the top-right corner, shown while the pointer moves: My character (an online
  // seat: claim a PC the GM flagged, or give one back), Find my token (an online seat with a token), Ping (the next tap or click; right-click or Alt-click ping too),
  // the GM's extensions with a panel, the tree canopy (C: off shows trunks only), and full screen (F). Inside a building or site, the turn
  // of this window's view only (Shift+N north up, Shift+←/→ a quarter; nothing is sent).
  import { flushSync, onDestroy, onMount, untrack } from 'svelte';
  import type { WorldFile } from '../gen/protocol';
  import { MapView, type InteriorState } from '../render/MapView';
  import { linked } from '../world/library';
  import { GEN_VERSION, readLink, sameWorld } from '../world/world';
  import { PlayController } from './controller';
  import { joinUi, pickDone, pickPending, refusalText } from './joinroom';
  import type { ExtRef, Token } from './state';
  import { getImage } from './session';
  import Icon from '../ui/Icon.svelte';
  import TurnControl from '../ui/shell/TurnControl.svelte';
  import ExtPane from './ext/ExtPane.svelte';
  import { hasOverlay, hasPanel } from './ext/host';

  /** The dialog asking for a name (first time in a room), and what the room said if it refused. */
  let nameAsk = $state<{ value: string; resolve: (n: string | null) => void } | null>(null);
  let refusal = $state('');
  joinUi.askName = (prefill) => new Promise((resolve) => (nameAsk = { value: prefill, resolve }));
  joinUi.refused = (reason) => {
    refusal = refusalText(reason);
    status = '';
    hint = false;
  };
  function giveName(e: Event) {
    e.preventDefault();
    const a = nameAsk;
    const n = a?.value.trim();
    if (!a || !n) return;
    nameAsk = null;
    a.resolve(n);
  }

  const view = new MapView('player');
  const play = new PlayController(view, 'player');
  if (import.meta.env.DEV) Object.assign(window, { __map: view, __play: play });

  /** Inside a building or site (not the sewers): the turn is offered, this window's own. */
  let inside = $state(false);
  /** In any building, site or the sewers: Leave is offered (unless the GM holds the view). */
  let inPlace = $state(false);
  /** The building, site or sewers in view (its floors for the bar's Up and Down). */
  let placeNow = $state<InteriorState | null>(null);
  const floorName = (z: number, under: boolean) => (under ? `${z}` : z < 0 ? `B${-z > 1 ? -z : ''}` : z === 0 ? 'G' : `${z}`);
  view.onInterior = (s) => {
    inside = !!s && !s.id.startsWith('w:');
    inPlace = !!s;
    placeNow = s;
    version++;
    // (Leave pressed while it was still opening.)
    if (s && play.takeLeave()) queueMicrotask(() => play.leavePlace());
  };
  let northUp = $state(false);
  let quarter = $state(0);
  let turnAngle = $state(0);
  function setNorthUp(on: boolean) {
    northUp = view.northUp = on;
  }
  /** Turn by `d` quarters (0: back to the map as it lies). */
  function turnQuarter(d: number) {
    if (!d) setNorthUp(false);
    quarter = view.quarter = d ? (quarter + d + 4) % 4 : 0;
  }
  // (Out of the building or site, or into another, the view puts its turn back by itself.)
  view.onTurn = () => {
    northUp = view.northUp;
    quarter = view.quarter;
    turnAngle = view.cam.turn;
  };

  /** Bumped whenever the controller says something changed (the bar reads it again). */
  let version = $state(0);
  /** The room's link is down (the socket tries again). */
  const linkDown = $derived((void version, play.linkStatus === 'down'));
  play.onChange = () => {
    version++;
    // (A new seat, once the tokens are in: asked for a PC, unless the GM has given it one already.)
    // (The GM gave this seat a PC meanwhile: nothing left to ask.)
    if (pick?.first && play.ownTokens().length) closePick();
    if (!pickAsked && play.snapshots > 0 && play.seat && pickPending()) {
      pickAsked = true;
      if (play.ownTokens().length) pickDone();
      else pick = { first: true };
    }
  };

  /** The PC picker: on joining (`first`), or from the bar's My character. */
  let pick = $state<{ first: boolean } | null>(null);
  let pickAsked = false;
  /** The picker's last word from the server (a refusal), and the token asked for meanwhile. */
  let pickMsg = $state('');
  let asking = $state<string | null>(null);
  const REASONS: Record<string, string> = {
    taken: 'Another player took that one.',
    notpc: 'The GM no longer offers that one.',
    hidden: 'The GM no longer offers that one.',
    unknown: 'That character is gone.',
    notyours: 'That one isn’t yours.',
    busy: 'Too fast: try again.',
  };
  /** The PCs offered: the free ones and this seat's own (another's are not listed). */
  const choices = $derived.by(() => {
    void version;
    return { list: play.pcChoices().filter((c) => c.free || c.mine), any: play.pcChoices().length > 0, seated: !!play.seat };
  });
  play.onClaimed = (m) => {
    if (asking === m.token) asking = null;
    if (!m.ok) pickMsg = REASONS[m.reason ?? ''] ?? 'The server refused it.';
    else if (m.t === 'claimed' && pick?.first) closePick();
  };
  let askTimer: ReturnType<typeof setTimeout> | undefined;
  function choose(id: string, take: boolean) {
    pickMsg = '';
    asking = id;
    play.claimToken(id, take);
    // (A send dropped on a dead socket gets no answer: the buttons come back.)
    clearTimeout(askTimer);
    askTimer = setTimeout(() => {
      if (asking !== id) return;
      asking = null;
      pickMsg = 'No answer: try again.';
    }, 6000);
  }
  function closePick() {
    clearTimeout(askTimer);
    pickDone();
    pick = null;
    pickMsg = '';
    asking = null;
  }
  /** Token pictures for the picker, by picture id (missing: none, or not yet). */
  let pics = $state<Record<string, string>>({});
  const picAsked = new Set<string>();
  let gone = false;
  $effect(() => {
    for (const { t } of choices.list) {
      const id = t.image;
      if (!id || picAsked.has(id)) continue;
      picAsked.add(id);
      void getImage(id).then((b) => {
        // (Not there yet: asked again after a while.)
        if (!b) return void setTimeout(() => picAsked.delete(id), 15_000);
        if (gone) return;
        pics = { ...pics, [id]: URL.createObjectURL(b) };
      });
    }
  });
  onDestroy(() => {
    gone = true;
    for (const u of Object.values(untrack(() => pics))) URL.revokeObjectURL(u);
  });
  /** Key hints are for keyboards: none in titles on a touch screen. */
  const keyHint = (s: string) => (touch ? '' : s);
  const hex = (t: Token) => `#${(t.color & 0xffffff).toString(16).padStart(6, '0')}`;
  /** What the bar shows: Find's state (hidden at 'none'), whether a ping is armed, whether the DM locked the view (no pings then). */
  const tools = $derived.by(() => {
    void version;
    return { find: play.findState, armed: play.pingArmed && !view.locked, measuring: play.measureArmed && !view.locked, locked: view.locked, held: play.held };
  });
  const findTip = $derived(tools.find === 'held' ? 'The GM holds the view' : tools.find === 'elsewhere' ? 'Find my token (it is on another floor or place: go there)' : 'Find my token');
  const pingTip = $derived(tools.locked ? 'The GM holds the view' : tools.armed ? `Tap the map to ping${keyHint(' (Esc cancels)')}` : 'Ping (then tap the map)');
  const rulerTip = $derived(tools.locked ? 'The GM holds the view' : tools.measuring ? `Drag on the map to measure${keyHint(' (Esc cancels)')}` : 'Measure (then drag on the map)');
  /** Full screen is offered only where the browser has it. */
  const canFull = typeof document !== 'undefined' && !!document.fullscreenEnabled;
  /** The window is in full screen. */
  let isFull = $state(false);
  /** Tree crowns on battlemaps, or only their trunks (this window's view only; C). */
  let canopy = $state(true);
  function setCanopy(on: boolean) {
    canopy = on;
    view.setCanopy(on);
  }
  /** Keyboard focus is in the bar (it stays shown; a click's focus doesn't count). */
  let focusIn = $state(false);
  let barEl: HTMLDivElement;

  // The table extensions the GM enabled: a button for each with a panel, opening it in a pane.
  let exts = $state<ExtRef[]>([]);
  /** By manifest address: whether it has a panel (missing: not read yet). */
  let panels = $state<Record<string, boolean>>({});
  let openExt = $state<string | null>(null);
  const extOpen = $derived(exts.find((e) => e.id === openExt && panels[e.url]) ?? null);
  const withPanel = $derived(exts.filter((e) => panels[e.url]));
  /** By manifest address: whether it draws over the map (then it runs, its pane folded, even when not
   * open, so the GM's throws show on this screen). */
  let overlays = $state<Record<string, boolean>>({});
  const live = $derived(withPanel.filter((e) => e.id === openExt || overlays[e.url]));
  function syncExts() {
    exts = play.state.exts ?? [];
    // (A manifest that could not be read is asked again on the next change.)
    for (const e of exts) {
      if (e.url in panels) continue;
      void hasPanel(e).then((has) => has !== null && (panels = { ...panels, [e.url]: has }));
      void hasOverlay(e).then((has) => has !== null && (overlays = { ...overlays, [e.url]: has }));
    }
  }
  play.extListeners.add((e) => {
    if (e.t === 'state' || (e.t === 'op' && (e.op.t === 'exts' || e.op.t === 'reset'))) syncExts();
  });
  /** An extension's notice, shown a few seconds. */
  let notice = $state('');
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  play.onNotify = (t) => {
    notice = t;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = ''), 4000);
  };
  let container: HTMLDivElement;
  let status = $state('Waiting for the DM’s window…');
  let hint = $state(true);
  /** The bar shows while the pointer moves or presses (a tap on the map wakes it on a touch screen) and on Tab. */
  let chrome = $state(true);
  let chromeTimer: ReturnType<typeof setTimeout> | undefined;
  function wake() {
    chrome = true;
    clearTimeout(chromeTimer);
    chromeTimer = setTimeout(() => (chrome = false), 3000);
  }
  /** The bar also stays while the hint shows, a ping is armed, an extension's pane is open or the keyboard is in it. */
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const showBar = $derived(chrome || hint || (touch && inPlace) || tools.armed || tools.measuring || !!extOpen || focusIn);
  /** The world shown (or being drawn). */
  let shown: WorldFile | null = null;
  let queue: Promise<void> = Promise.resolve();

  /** Show a world: drawn anew if it is another one, else only its edits. */
  async function show(w: WorldFile) {
    if (shown && sameWorld(w, shown) && JSON.stringify(w.sketch ?? null) === JSON.stringify(shown.sketch ?? null)) {
      shown = w;
      view.setEdits(w.edits ?? {});
      return;
    }
    shown = w;
    status = 'Drawing the world…';
    await view.loadWorld(w);
    view.setPlaces(play.dmPlaces);
    status = '';
  }

  play.onWorld = (w) => (queue = queue.then(() => show(w)));
  play.onEdits = (w) => {
    shown = w;
    view.setEdits(w.edits ?? {});
  };

  function fullscreen() {
    if (!canFull) return;
    // (The browser may refuse: nothing to do then.)
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  }

  /** A press outside the bar takes the keyboard's focus out of it (the map's canvas doesn't take focus), so the bar can fade again. */
  function pressed(e: PointerEvent) {
    wake();
    const a = document.activeElement;
    if (a instanceof HTMLElement && barEl?.contains(a) && !barEl.contains(e.target as Node | null)) a.blur();
  }

  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      // (Not while typing a name.)
      if ((e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]')) return;
      // (Tab brings the bar back before the browser moves the focus.)
      if (e.key === 'Tab') {
        wake();
        flushSync();
      } else if (inside && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'N' || e.key === 'n' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        if (e.key === 'ArrowLeft') turnQuarter(-1);
        else if (e.key === 'ArrowRight') turnQuarter(1);
        else if (northUp || quarter) turnQuarter(0);
        else setNorthUp(true);
        // (Not a pan as well.)
        e.preventDefault();
        e.stopImmediatePropagation();
      } else if (e.key === 'f' || e.key === 'F') fullscreen();
      else if ((e.key === 'c' || e.key === 'C') && !e.ctrlKey && !e.metaKey && !e.altKey) setCanopy(!canopy);
      else if (e.key === 'Escape' && (play.pingArmed || play.measureArmed)) {
        play.armPing(false);
        play.armMeasure(false);
        // (Only the ping or ruler is cancelled: the map doesn't leave the building as well.)
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    const onFull = () => (isFull = !!document.fullscreenElement);
    // (Capture: before the map's own keys on the window.)
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('fullscreenchange', onFull);
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', pressed);
    wake();
    const t = setTimeout(() => (hint = false), 8000);
    (async () => {
      await view.mount(container);
      view.setPlaces(false);
      play.connect();
      // No DM window answering: show the world from the link.
      setTimeout(async () => {
        const w = (await readLink(location, linked)).world;
        // (A link from another generator is shown on this one.)
        if (!shown && w) void play.onWorld({ ...w, gen_version: GEN_VERSION });
      }, 1500);
    })();
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('fullscreenchange', onFull);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', pressed);
      clearTimeout(t);
      clearTimeout(chromeTimer);
      view.gen.dispose();
    };
  });
</script>

<div class="map" bind:this={container}></div>
{#if nameAsk}
  <form class="ask" onsubmit={giveName}>
    <label for="player-name">Your name at the table</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input id="player-name" class="ws-input" maxlength="32" autocomplete="nickname" autofocus bind:value={nameAsk.value} />
    <button class="ws-btn primary" type="submit" disabled={!nameAsk.value.trim()}>Join</button>
  </form>
{:else if refusal}
  <div class="status refusal" role="alert">{refusal}</div>
{:else if pick}
  <div class="ask pick" role="dialog" aria-label={pick.first ? 'Choose your character' : 'My character'}>
    <div class="pick-head">{pick.first ? 'Choose your character' : 'My character'}</div>
    {#each choices.list as c (c.t.id)}
      <div class="pick-row">
        {#if c.t.image && pics[c.t.image]}<img class="pick-pic" src={pics[c.t.image]} alt="" />{:else}<i class="pick-pic" style:background={hex(c.t)}>{(c.t.name || '?').slice(0, 1)}</i>{/if}
        <span class="pick-name">{c.t.name || 'Player character'}</span>
        {#if c.mine}
          <button class="ws-btn" disabled={asking === c.t.id} onclick={() => choose(c.t.id, false)} title="Give it back: another player may take it">Release</button>
        {:else}
          <button class="ws-btn primary" disabled={asking === c.t.id} onclick={() => choose(c.t.id, true)}>Play</button>
        {/if}
      </div>
    {:else}
      <p class="pick-note">{choices.any ? 'Every player character is taken.' : 'The GM hasn’t marked any player characters yet.'} You can watch, and pick one later with My character in the corner.</p>
    {/each}
    {#if pickMsg}<p class="pick-note" role="alert">{pickMsg}</p>{/if}
    <button class="ws-btn" class:primary={!choices.list.length} onclick={closePick}>{pick.first ? 'Just watch' : 'Done'}</button>
  </div>
{:else if linkDown}
  <div class="status">Reconnecting…</div>
{:else if status}
  <div class="status">{status}</div>
{/if}
{#if hint}
  <div class="hint">{touch ? (canFull ? 'Ping and full screen are in the corner' : 'Ping is in the corner') : canFull ? 'Right-click to ping · F: full screen' : 'Right-click to ping'}</div>
{/if}
<div class="corner">
  <div
    class="bar"
    class:hidden={!showBar}
    role="toolbar"
    aria-label="Table tools"
    inert={!showBar}
    bind:this={barEl}
    onfocusin={(e) => (focusIn = (e.target as Element).matches(':focus-visible'))}
    onfocusout={(e) => !barEl.contains(e.relatedTarget as Node | null) && (focusIn = false)}
  >
    {#if choices.seated}
      <button aria-pressed={!!pick} onclick={() => (pick ? closePick() : ((pickMsg = ''), (pick = { first: false })))} aria-label="My character" title="My character: play a PC the GM offers, or give yours back"><Icon name="user" size={22} /></button>
    {/if}
    {#if inside}
      <TurnControl {northUp} {quarter} angle={turnAngle} {setNorthUp} turn={turnQuarter} variant="bar" />
    {/if}
    {#if placeNow && placeNow.levels.length > 1 && !tools.held}
      <button aria-disabled={placeNow.level >= placeNow.levels.length - 1} onclick={() => (placeNow && placeNow.level >= placeNow.levels.length - 1 ? play.notify('This is the top floor') : view.levelBy(1))} aria-label="Floor up" title="Up a floor"><Icon name="chevron-up" size={22} /></button>
      <span class="floor" title={placeNow.levels[placeNow.level]?.name}>{floorName(placeNow.levels[placeNow.level]?.z ?? 0, /^[uwky]:/.test(placeNow.id))}</span>
      <button aria-disabled={placeNow.level <= 0} onclick={() => (placeNow && placeNow.level <= 0 ? play.notify('This is the bottom floor') : view.levelBy(-1))} aria-label="Floor down" title="Down a floor"><Icon name="chevron-down" size={22} /></button>
    {/if}
    {#if inPlace && !tools.held}
      <button onclick={() => play.leavePlace()} aria-label="Leave" title={`Leave: back out to the map${keyHint(' (Esc)')}`}><Icon name="leave" size={22} /></button>
    {/if}
    {#if tools.find !== 'none'}
      <button aria-disabled={tools.find === 'held'} onclick={() => (tools.find === 'held' ? play.notify('The GM holds the view') : void play.findOwn())} aria-label="Find my token" title={findTip}><Icon name="target" size={22} /></button>
    {/if}
    <button aria-pressed={tools.armed} aria-disabled={tools.locked} onclick={() => (tools.locked ? play.notify('The GM holds the view') : play.armPing(!play.pingArmed))} aria-label="Ping" title={pingTip}>
      <Icon name="ping" size={22} />
    </button>
    <button aria-pressed={tools.measuring} aria-disabled={tools.locked} onclick={() => (tools.locked ? play.notify('The GM holds the view') : play.armMeasure(!play.measureArmed))} aria-label="Measure" title={rulerTip}>
      <Icon name="ruler" size={22} />
    </button>
    {#each withPanel as e (e.id)}
      <button aria-pressed={openExt === e.id} onclick={() => (openExt = openExt === e.id ? null : e.id)} aria-label={e.name} title={e.name}>
        {#if e.icon}<img src={e.icon} alt="" width="22" height="22" />{:else}<Icon name="puzzle" size={22} />{/if}
      </button>
    {/each}
    <button aria-pressed={!canopy} onclick={() => setCanopy(!canopy)} aria-label="Hide tree canopy" title={`${canopy ? 'Hide the tree canopy: trunks only, to see under the trees' : 'Show the tree canopy'}${keyHint(' (C)')}`}>
      <Icon name="tree" size={22} />
    </button>
    {#if canFull}
      <button aria-pressed={isFull} onclick={fullscreen} aria-label="Full screen" title={`${isFull ? 'Leave full screen' : 'Full screen'}${keyHint(' (F)')}`}><Icon name="expand" size={22} /></button>
    {/if}
  </div>
  {#each live as e (e.id)}
    <div class="extpane" hidden={e.id !== extOpen?.id}><ExtPane {play} ext={e} onClose={() => (openExt = null)} /></div>
  {/each}
</div>
{#if notice}<div class="notice" role="status">{notice}</div>{/if}

<style>
  .map {
    position: fixed;
    inset: 0;
  }
  .status,
  .hint {
    position: fixed;
    left: 50%;
    transform: translateX(-50%);
    background: var(--panel-bg);
    border: 1px solid var(--panel-line);
    border-radius: 4px;
    padding: 6px 12px;
    color: var(--ink);
    font: 15px/1.4 var(--font);
    box-shadow: var(--panel-edge), var(--shadow);
  }
  .status {
    top: 40%;
  }
  .refusal {
    max-width: min(420px, 90vw);
    text-align: center;
  }
  .ask {
    position: fixed;
    top: 36%;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(320px, 90vw);
    padding: 14px;
    background: var(--panel-bg);
    border: 1px solid var(--panel-line);
    border-radius: 6px;
    color: var(--ink);
    font: 15px/1.4 var(--font);
    box-shadow: var(--panel-edge), var(--shadow-lg);
  }
  .pick {
    max-height: 60dvh;
    overflow: auto;
  }
  .pick-head {
    font-weight: 600;
  }
  .pick-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .pick-pic {
    flex: none;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    object-fit: cover;
    color: #fff;
    font-style: normal;
    font-weight: 600;
  }
  .pick-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pick-note {
    margin: 0;
    font-size: 13px;
    color: var(--ink-2);
  }
  /* The bar and, under it, the open extension's pane (the corner itself lets the map have the pointer). */
  .corner {
    position: fixed;
    top: calc(12px + env(safe-area-inset-top));
    right: calc(12px + env(safe-area-inset-right));
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    max-width: calc(100vw - 24px - env(safe-area-inset-right));
    max-height: calc(100dvh - 24px - env(safe-area-inset-top));
    pointer-events: none;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 2px;
    max-width: 100%;
    padding: 2px;
    background: var(--panel-bg);
    border: 1px solid var(--panel-line);
    border-radius: 8px;
    box-shadow: var(--panel-edge), var(--shadow);
    pointer-events: auto;
    transition:
      opacity 0.3s,
      visibility 0.3s;
  }
  .bar.hidden {
    opacity: 0;
    visibility: hidden;
  }
  .bar button {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    color: var(--ink);
    background: transparent;
    border: 0;
    border-radius: 6px;
    cursor: pointer;
  }
  .bar button:hover {
    background: var(--btn-hover);
  }
  .bar button[aria-pressed='true'] {
    color: var(--accent-ink);
    background: var(--accent);
  }
  .floor {
    display: grid;
    place-items: center;
    min-width: 24px;
    color: var(--ink);
    font-weight: 600;
  }
  .bar button[aria-disabled='true'] {
    opacity: 0.4;
    background: transparent;
    cursor: default;
  }
  .bar button:focus-visible {
    outline: 2px solid var(--line);
    outline-offset: -2px;
  }
  .extpane {
    flex: 0 1 auto;
    min-height: 0;
    width: min(340px, calc(100vw - 24px));
    overflow: auto;
    pointer-events: auto;
    padding: 8px;
    background: var(--panel-bg);
    border: 1px solid var(--panel-line);
    border-radius: 6px;
    color: var(--ink);
    box-shadow: var(--panel-edge), var(--shadow-lg);
  }
  .notice {
    position: fixed;
    left: 50%;
    bottom: 56px;
    transform: translateX(-50%);
    max-width: min(420px, 90vw);
    padding: 6px 12px;
    background: var(--toast);
    color: var(--toast-ink);
    border-radius: 4px;
    font: 13px/1.4 system-ui, sans-serif;
  }
  .hint {
    bottom: 16px;
    font-size: 13px;
    opacity: 0.85;
  }
</style>
