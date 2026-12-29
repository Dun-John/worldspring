<script lang="ts" module>
  import { STREET_PATTERNS, type Edits, type PatternNow, type PlanningNow, type SignatureNow } from '../gen/protocol';
  import type { Change } from '../sync/mapd';

  /** One change asked on a settlement's card: its culture (0 north … 4 steppe), and for a village
   * or town added by hand its tier, its economy or its name. */
  export type SettleAsk = { culture?: number; planning?: number | 'auto'; pattern?: string; signature?: string; tier?: 'village' | 'town'; lives_by?: string; name?: string };
  /** A change worked out but not made: the edits it makes and what it sets aside (by field), or
   * why it can't be made, or that it changes nothing. */
  export type SettlePlan = { edits: Edits; change: Change; set_aside: number; by: Record<string, number>; count: number } | { error: string } | { unchanged: true };

  /** One of the world's own settlements, or one made by a pin, as its pin would have it (with the
   * change waiting for a remake, if any): tier, its economy (a pin kind, '' from its land),
   * capital, whether a port or fishing village may stand there, and the change waiting in words. */
  export type SettleOwn = { tier: string; livesBy: string; capital: boolean; portOk: boolean; fishingOk: boolean; waiting: string | null; byPin: boolean; changed: { tier: boolean; livesBy: boolean; capital: boolean } | null };
  /** A change to one of those: it waits for a remake. */
  export type WaitAsk = { tier?: 'village' | 'town' | 'city' | 'metropolis'; lives_by?: string; capital?: boolean };

  /** The cultures, as the card names them (`town::culture::NAMES`). */
  export const CULTURES = ['North', 'West', 'South', 'Dry', 'Steppe'];
</script>

<script lang="ts">
  // A settlement card's own settings, on two of its tabs. Overview: culture, what it is known for,
  // its size and economy, the capital; Layout: how planned its streets are and their pattern.
  // Culture, streets and what it is known for change at once, as does everything on a village or
  // town added by hand; the others' size, economy and capital go through their pin and wait for a
  // remake (the bar makes them all at once). A line says what a change sets aside before it is made;
  // it is asked only when something would be.
  import { PIN_KINDS } from '../editor/sketcher';
  import { tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { radios } from './roving';

  interface Props {
    /** The tab shown (what is asked on one waits there while the other is looked at). */
    part: 'overview' | 'layout' | null;
    /** Added by hand at once (`c:`): tier, living and name change here too. */
    made: boolean;
    /** Its tier (`village` … `metropolis`). */
    tier: string;
    /** What it lives by: a `PIN_KINDS` key (added by hand), else the words (the world's own). */
    livesBy: string | null;
    capital: boolean;
    /** Its culture now (null: not known yet). */
    culture: number | null;
    /** How planned its streets are (a town or city of the world's own; null: not one, or not known yet). */
    planning?: PlanningNow | null;
    /** Its street pattern (null: as for `planning`). */
    pattern?: PatternNow | null;
    /** What it is known for, and could be (null: as for `planning`). */
    signature?: SignatureNow | null;
    plan: (ask: SettleAsk) => Promise<SettlePlan>;
    apply: (p: Extract<SettlePlan, { edits: Edits }>) => void;
    /** The world's own or pin-made: as its pin would have it (null: not known yet). */
    own?: SettleOwn | null;
    /** Change its pin (waits for a remake): an error in words, else null. */
    wait?: (ask: WaitAsk) => Promise<string | null>;
    /** Drop the change waiting. */
    onCancel?: () => void;
    /** Out: the tab a change waits for Apply on, for its mark. */
    waitingOn?: 'overview' | 'layout' | null;
  }
  let { part, made, tier, livesBy, capital, culture, planning = null, pattern = null, signature = null, plan, apply, own = null, wait, onCancel, waitingOn = $bindable(null) }: Props = $props();

  type Key = 'culture' | 'signature' | 'economy' | 'size' | 'planning' | 'pattern' | 'pin';
  /** A change worked out that sets something aside, waiting for Apply under its control (raw: its
   * edits are the world's, plain data to clone and save). */
  let pending = $state.raw<{ part: 'overview' | 'layout'; key: Key; what: string; p: Extract<SettlePlan, { edits: Edits }> } | null>(null);
  let note = $state<{ key: Key; text: string } | null>(null);
  /** What was chosen in a control, shown there while it is worked out, waits for Apply or is being
   * made (until the town as it is now says the same). */
  let asked = $state.raw<{ key: Key; value: string | number } | null>(null);
  let making = $state.raw<{ key: Key; from: string } | null>(null);
  $effect(() => {
    waitingOn = pending?.part ?? null;
  });
  let busy = $state(false);
  /** The planning slider while it is moved: changed once it rests or is let go, as its keys and drags come many to a change. */
  let dragging = $state<number | null>(null);
  let rest: ReturnType<typeof setTimeout> | undefined;
  const REST_MS = 600;
  function slid(to: number) {
    dragging = to;
    clearTimeout(rest);
    rest = setTimeout(rested, REST_MS);
  }
  function rested() {
    clearTimeout(rest);
    const to = dragging;
    if (to === null || !planning) return;
    // (The last change is still being worked out: this one follows it.)
    if (busy) return void (rest = setTimeout(rested, REST_MS));
    dragging = null;
    if (to !== chosen<string | number>('planning', Math.round(planning.value * 100))) void change('planning', to, { planning: to }, `Will lay its streets out anew, ${to < 30 ? 'grown over time' : to < 70 ? 'planned in part' : 'planned throughout'} (${to}%).`);
  }
  $effect(() => () => clearTimeout(rest));

  /** Inland livings (a village or town added by hand stands away from the shore). */
  const INLAND = PIN_KINDS.filter(([k]) => k && k !== 'port' && k !== 'fishing') as [string, string][];
  const livingWord = (k: string | null) => (k ? (PIN_KINDS.find(([x]) => x === k)?.[1] ?? k.replace(/_/g, ' ')) : 'from its land');
  /** Each pattern in a line, shown for the one chosen. */
  const PATTERN_LOOK: Record<string, string> = {
    grid: 'Straight streets in blocks, turned to the chief road.',
    rings: 'Ring streets round the middle, with lanes between them.',
    radial: 'Main streets fanning out from the market square.',
    linear: 'One long high street with back lanes.',
    castrum: 'A square town on two streets that cross in the middle.',
    culdesac: 'Few through streets; the rest are lanes ending in courts.',
  };
  const patternName = (p: string) => (p === 'culdesac' ? 'Cul-de-sac' : cap(p));
  /** The generated economy in words ("river town"), from its description ("river town metropolis"). */
  const landWord = $derived((livesBy ?? '').replace(/\s*\b(village|town|city|metropolis)( \(.*\))?$/, '').trim());
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  /** What a change sets aside, in words ("4 building changes and its streets re-planned"). */
  function asideWords(by: Record<string, number>): string {
    const parts = (
      [
        ['buildings', 'building change', 'building changes'],
        ['towns', 'its streets re-planned', 'its streets re-planned'],
        ['designs', 'designed interior', 'designed interiors'],
        ['renames', 'name inside it', 'names inside it'],
        ['notes', 'note inside it', 'notes inside it'],
        ['hidden', 'hidden label', 'hidden labels'],
        ['npcs', 'NPC’s place inside it', 'NPCs’ places inside it'],
        ['plots', 'plot point’s place inside it', 'plot points’ places inside it'],
      ] as [string, string, string][]
    )
      .filter(([f]) => (by[f] ?? 0) > 0)
      .map(([f, one, many]) => (one.startsWith('its') ? one : `${by[f]} ${by[f] === 1 ? one : many}`));
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? '');
  }

  /** A setting as it is now, to tell when a change has come through. */
  const stamp = (k: Key) => JSON.stringify(k === 'culture' ? culture : k === 'signature' ? signature : k === 'economy' ? livesBy : k === 'size' ? tier : k === 'planning' ? planning : pattern);
  /** What a control shows: what was chosen in it, else `now`. */
  const chosen = <T extends string | number>(k: Key, now: T): T => (asked?.key === k ? (asked.value as T) : now);
  $effect(() => {
    if (making && stamp(making.key) !== making.from) asked = making = null;
  });
  const drop = () => (pending = asked = making = null);
  const an = (words: string) => `${/^[aeiou]/i.test(words) ? 'an' : 'a'} ${words}`;

  function make(key: Key, p: Extract<SettlePlan, { edits: Edits }>) {
    pending = null;
    making = { key, from: stamp(key) };
    apply(p);
    // (Refused after all, or the map doesn't answer: the control goes back to how things are.)
    const mine = asked;
    setTimeout(() => asked === mine && (asked = making = null), 4000);
  }

  /** Work `ask` out (`value` chosen in the control `key`); made at once unless it sets something
   * aside (then asked under the control: `how` says what it will do). */
  async function change(key: Key, value: string | number, ask: SettleAsk, how: string) {
    if (busy) return;
    const on = key === 'planning' || key === 'pattern' ? 'layout' : 'overview';
    pending = making = null;
    note = null;
    asked = { key, value };
    busy = true;
    // (Shown first, so that going back to the old value is a change too.)
    await tick();
    const p = await plan(ask);
    busy = false;
    if ('error' in p) {
      note = { key, text: p.error };
      return drop();
    }
    if ('unchanged' in p) return drop();
    if (p.set_aside > 0) pending = { part: on, key, what: `${how} Its name, notes, NPCs and plots stay. This will be set aside (in Notes › Gazetteer): ${asideWords(p.by)}.`, p };
    else make(key, p);
  }

  /** The question comes into view under its control. */
  const reveal = (el: HTMLElement) => el.scrollIntoView({ block: 'nearest' });

  /** A change waiting for a remake: its pin changed, or why not. */
  async function waitFor(ask: WaitAsk) {
    if (busy || !wait) return;
    note = null;
    busy = true;
    const e = await wait(ask);
    busy = false;
    if (e) note = { key: 'pin', text: e };
  }

  const TIERS = ['village', 'town', 'city', 'metropolis'] as const;
  /** Why a living can't be had here (null: it can). */
  const notHere = (k: string) => (k === 'port' && own && !own.portOk ? 'needs a shore' : k === 'fishing' && own && !own.fishingOk ? 'needs a shore or river' : null);

</script>

{#snippet later(on: boolean | undefined)}{#if on}<span class="pend" title="Changed: it waits for a remake of the world">pending</span>{/if}{/snippet}

<!-- Under the control `key`: why its change can't be made, or what it will do and set aside. -->
{#snippet after(key: Key)}
  {#if note?.key === key}<div class="note bad" role="alert" use:reveal>{note.text}</div>{/if}
  {#if pending?.key === key}
    {@const q = pending}
    <div class="note" role="status" use:reveal>
      <span>{q.what}</span>
      <span class="btns">
        <button class="ws-btn quiet" onclick={drop}>Cancel</button>
        <button class="ws-btn primary" onclick={() => make(key, q.p)}>Apply</button>
      </span>
    </div>
  {/if}
{/snippet}

{#if part === 'overview'}
  <div class="settle">
    <label class="row">
      <span class="key">Culture</span>
      <select
        class="ws-input"
        value={chosen('culture', culture ?? -1)}
        disabled={culture === null || busy}
        onchange={(e) => {
          const to = Number(e.currentTarget.value);
          void change('culture', to, { culture: to }, `Will lay the ${tier} out anew in the ${CULTURES[to]} culture.`);
        }}
      >
        {#if culture === null}<option value={-1}>…</option>{/if}
        {#each CULTURES as c, i (c)}<option value={i}>{c}</option>{/each}
      </select>
    </label>
    {@render after('culture')}
    {#if signature}
      <label class="row">
        <span class="key">Known for</span>
        <select
          class="ws-input"
          value={chosen('signature', signature.set ?? 'auto')}
          disabled={busy}
          onchange={(e) => {
            const to = e.currentTarget.value;
            const label = signature.can.find((s) => s.name === to)?.label;
            void change('signature', to, { signature: to }, to === 'auto' ? `Will lay the ${tier} out anew as it was generated.` : to === 'none' ? `Will lay the ${tier} out anew, known for nothing in particular.` : `Will lay the ${tier} out anew as ${an((label ?? to).toLowerCase())}.`);
          }}
        >
          <option value="auto">Auto ({signature.own?.label ?? 'nothing in particular'})</option>
          <option value="none">Nothing in particular</option>
          {#each signature.can as s (s.name)}<option value={s.name}>{s.label}</option>{/each}
        </select>
      </label>
      <div class="ws-hint">What the town is built round, of what its land allows.</div>
      {@render after('signature')}
    {/if}
    {#if made}
      <label class="row">
        <span class="key">Economy</span>
        <select
          class="ws-input"
          value={chosen('economy', livesBy ?? '')}
          disabled={busy}
          onchange={(e) => {
            const to = e.currentTarget.value;
            void change('economy', to, { lives_by: to }, `Will lay the ${tier} out anew, with ${livingWord(to).toLowerCase()} for its economy.`);
          }}
        >
          {#if !livesBy}<option value="">From its land</option>{/if}
          {#each INLAND as [k, label] (k)}<option value={k}>{label}</option>{/each}
        </select>
      </label>
      {@render after('economy')}
      <div class="row">
        <span class="key">Size</span>
        <div class="ws-seg ws-grow" role="radiogroup" use:radios={{ hold: true }} aria-label="Size">
          {#each ['village', 'town'] as t (t)}
            <button role="radio" aria-checked={chosen('size', tier) === t} class:on={chosen('size', tier) === t} disabled={busy} onclick={() => (tier === t ? drop() : void change('size', t, { tier: t as 'village' | 'town' }, `Will lay it out anew as a ${t}.`))}>{cap(t)}</button>
          {/each}
        </div>
      </div>
      {@render after('size')}
    {:else if own}
      <!-- (These three are its pin's: the world is remade with them.) -->
      <div class="later" role="group" aria-label="Changed by a remake of the world">
        <div class="ws-label">Changed by a remake</div>
        <label class="row">
          <span class="key">Economy{@render later(own.changed?.livesBy)}</span>
          <select
            class="ws-input"
            value={own.livesBy}
            disabled={busy}
            onchange={(e) => {
              const to = e.currentTarget.value;
              e.currentTarget.value = own.livesBy;
              void waitFor({ lives_by: to });
            }}
          >
            {#each PIN_KINDS as [k, label] (k)}
              {@const why = notHere(k)}
              <option value={k} disabled={!!why}>{label}{why ? ` (${why})` : !k && landWord && !own.livesBy ? ` (${landWord})` : ''}</option>
            {/each}
          </select>
        </label>
        <div class="row stack">
          <span class="key">Size{@render later(own.changed?.tier)}</span>
          <div class="ws-seg four" role="radiogroup" use:radios={{ hold: true }} aria-label="Size">
            {#each TIERS as t (t)}
              <button role="radio" aria-checked={own.tier === t} class:on={own.tier === t} disabled={busy} onclick={() => own.tier !== t && void waitFor({ tier: t })}>{cap(t)}</button>
            {/each}
          </div>
        </div>
        <label class="row">
          <span class="ws-grow">The realm’s capital{@render later(own.changed?.capital)}</span>
          <input
            type="checkbox"
            class="ws-switch"
            checked={own.capital}
            disabled={busy}
            onchange={(e) => {
              const to = e.currentTarget.checked;
              e.currentTarget.checked = own.capital;
              void waitFor({ capital: to });
            }}
          />
        </label>
        {@render after('pin')}
        {#if own.waiting}
          <div class="row note-row" role="status">
            <span class="ws-grow">Waits for a remake: {own.waiting}</span>
            {#if onCancel}<button class="ws-btn quiet" onclick={onCancel} title="Cancel this change: it stays as it is">Cancel</button>{/if}
          </div>
        {/if}
      </div>
    {:else}
      <div class="row"><span class="key">Economy</span><span>{cap(landWord || 'from its land')}</span></div>
      <div class="row"><span class="key">Size</span><span>{cap(tier)}</span></div>
      <div class="row"><span class="key">Capital</span><span>{capital ? 'The realm’s capital' : 'No'}</span></div>
    {/if}
  </div>
{:else if part === 'layout' && planning}
  {@const v = Math.round(planning.value * 100)}
  {@const askedPlan = chosen<string | number>('planning', v)}
  {@const shownPlan = dragging ?? (typeof askedPlan === 'number' ? askedPlan : v)}
  <div class="settle">
    <div class="ws-field">
      <div class="row">
        <span class="ws-grow" id="planned-label">How planned the streets are</span>
        {#if planning.set}<button class="ws-btn quiet" disabled={busy} title="Puts back how planned the generator made them" onclick={() => void change('planning', 'auto', { planning: 'auto' }, 'Will plan its streets as they were generated.')}><Icon name="reset" size={14} /> As generated</button>{/if}
      </div>
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        aria-labelledby="planned-label"
        aria-valuetext="{shownPlan}% planned"
        value={shownPlan}
        oninput={(e) => slid(Number(e.currentTarget.value))}
        onpointerup={rested}
        ontouchend={rested}
        onblur={rested}
      />
      <div class="ends" aria-hidden="true"><span>Grown over time</span><span>Planned in blocks</span></div>
    </div>
    {@render after('planning')}
    {#if pattern}
      <label class="row">
        <span class="key">Pattern</span>
        <select
          class="ws-input"
          aria-label="Street pattern"
          value={chosen('pattern', pattern.set ?? 'auto')}
          disabled={busy}
          onchange={(e) => {
            const to = e.currentTarget.value;
            void change('pattern', to, { pattern: to }, to === 'auto' ? 'Will lay its streets out anew in the pattern its land picks.' : `Will lay its streets out anew in the ${patternName(to).toLowerCase()} pattern.`);
          }}
        >
          <option value="auto">{pattern.auto ? `Auto (${patternName(pattern.pattern).toLowerCase()})` : 'Auto'}</option>
          {#each STREET_PATTERNS as p (p)}<option value={p}>{patternName(p)}</option>{/each}
        </select>
      </label>
      {@const look = PATTERN_LOOK[String(chosen('pattern', pattern.set ?? 'auto'))] ?? (pattern.auto ? PATTERN_LOOK[pattern.pattern] : undefined)}
      {#if look}<div class="ws-hint">{look}</div>{/if}
      {@render after('pattern')}
    {/if}
  </div>
{/if}

<style>
  .settle,
  .later {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: var(--tap);
  }
  .key {
    flex: none;
    min-width: 64px;
    color: var(--ink-2);
  }
  .row select {
    flex: 1;
    min-width: 0;
  }
  .later {
    margin-top: 4px;
    padding-top: 8px;
    border-top: 1px solid var(--line-faint);
  }
  .ends {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    color: var(--ink-3);
  }
  .note-row {
    padding-left: 8px;
    border-radius: var(--radius-sm);
    background: var(--btn-hover);
    font-size: 12px;
  }
  .pend {
    margin-left: 6px;
    padding: 0 6px;
    border-radius: 8px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 11px;
    text-transform: none;
    letter-spacing: 0;
  }
  .note {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 8px;
    border-radius: var(--radius-sm);
    background: var(--btn-hover);
    font-size: 12px;
  }
  .note.bad {
    color: var(--danger, var(--ink));
  }
  .stack {
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
  }
  .stack .key {
    flex: none;
  }
  .four {
    width: 100%;
    flex: none;
    min-width: 0;
  }
  .four button {
    flex: 1;
    min-width: 0;
    padding: 0 4px;
    font-size: 12px;
  }
  .btns {
    flex-wrap: wrap;
    display: flex;
    justify-content: flex-end;
    gap: 4px;
  }
</style>
