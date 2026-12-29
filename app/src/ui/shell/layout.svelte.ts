// What the map's window has open, and the layout the screen calls for. UI state only: the
// world's modes (playing, sketching, designing, tools armed) stay in App. Phones in portrait get
// a bottom sheet and a tab bar; everything else (short landscape phones too) a dock on the right.
import { EDIT_TOOLS, type GroupKey, type ToolKey } from './editTools';
import { PLAY_TOOLS, type PlayHintKey } from '../../play/tools';
import type { PlayMenu } from './PlayBar.svelte';

export type Section = 'world' | 'edit' | 'notes' | 'play';
export type WorldTab = 'generate' | 'sketch' | 'library';
export type EditTab = 'sites' | 'build' | 'town' | 'ground' | 'scatter' | 'design';
export type NotesTab = 'npcs' | 'plots' | 'notes' | 'gazetteer';
export type Tabs = { world: WorldTab; edit: EditTab; notes: NotesTab };
/** A tool whose one-line hint shows until it has been used: Edit's, and play's. */
export type HintKey = ToolKey | PlayHintKey;
const HINT_KEYS: HintKey[] = [...EDIT_TOOLS.map((t) => t.key), ...PLAY_TOOLS.map((t): PlayHintKey => `play.${t.key}`)];
/** How far a phone's sheet is up: its tool strip only, half the screen, or all of it. */
export type Snap = 'peek' | 'half' | 'full';

export const SECTIONS: { key: Section; label: string; icon: 'globe' | 'pencil' | 'book' | 'pawn'; kbd: string }[] = [
  { key: 'world', label: 'World', icon: 'globe', kbd: '1' },
  { key: 'edit', label: 'Edit', icon: 'pencil', kbd: '2' },
  { key: 'notes', label: 'Notes', icon: 'book', kbd: '3' },
  { key: 'play', label: 'Play', icon: 'pawn', kbd: '4' },
];

/** What generating would do to the changes made on the world shown: remake this world round
 * them (`regen`: its sketch redrawn), or make another world and leave them with this one
 * (`newworld`: a new seed or settings). */
export type Remake = 'regen' | 'newworld';

/** A question before work would be dropped or moved: new sketch strokes, a site's unsaved
 * design, a world about to be remade round its changes (or left for another), or one an agent
 * remade through mapd, to load (`remade`). `proceed`
 * carries on once it is answered; `generate`: the sketch can be generated, `remake`: what that
 * would do to the changes made. */
export interface Ask {
  kind: 'sketch' | 'design' | 'remade' | Remake;
  proceed: () => void;
  generate?: boolean;
  remake?: Remake | null;
  /** `remade` (an agent remade the world): what loading it would drop, said in a line. */
  drops?: string;
}

const PHONE ='(max-width: 720px) and (min-height: 501px)';
const SHORT = '(max-height: 500px)';
/** A window too low for the dock to end above the map's buttons: it runs down beside them. */
const LOW = '(max-height: 820px)';
const TOUCH = '(pointer: coarse)';

/** A setting this viewer's browser keeps (null when unset or unreadable). */
export function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Keep a setting in this viewer's browser. */
export function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode: the choice just isn't remembered.
  }
}

/** A benchmark run shows the developer stats; otherwise as this viewer left them (off at first). */
const bench = typeof location !== 'undefined' && new URLSearchParams(location.search).has('bench');

class Shell {
  /** The section whose panel is open. */
  section = $state<Section | null>(null);
  /** Each section's tab, kept while the panel is shut (Play has menus instead). */
  tabs = $state<Tabs>({ world: 'generate', edit: 'sites', notes: 'npcs' });
  /** Play's menu open under its bar (none at the start of each session). */
  playMenu = $state<PlayMenu | null>(null);
  /** Desktop: the dock folded down to its header and tool strip. */
  collapsed = $state(false);
  snap = $state<Snap>('peek');
  /** Phones: the sheet shows the selected place's card over the open panel. */
  card = $state(false);
  menu = $state<'main' | 'layers' | null>(null);
  /** The keyboard shortcuts overlay. */
  help = $state(false);
  /** The Account dialog (signing in to the site that serves rooms). */
  account = $state(false);
  stats = $state(bench || stored('ui.stats') === '1');
  ask = $state.raw<Ask | null>(null);
  phone = $state(false);
  short = $state(false);
  low = $state(false);
  /** Worked with fingers: hints say "tap" (`tapped`). */
  touch = $state(false);
  /** Where the dock begins (px): the phone's sheet's top, and the right dock's left edge (the
   * window's edges while there is none), for what floats over the map beside it. */
  sheetTop = $state(Infinity);
  dockLeft = $state(Infinity);
  /** Phones in Play: the open menu's sheet, its height and top (px; 0 and Infinity while none is
   * open). PlayBar measures it; PlayToolbar alone turns it into `--sheet-h` and `sheetTop`. */
  playSheet = $state.raw({ h: 0, top: Infinity });
  /** the Edit group whose tools the tool row shows (the open tool's, or the last one picked). */
  group = $state<GroupKey>('settlements');
  /** How far in the open tool needs the map ("L14 or a battlemap"), for its Zoom in banner; App sets it. */
  reachWhere: () => string = () => 'a battlemap';
  /** the Edit tool open (App's, worked out from the panels), else null. */
  toolNow: () => ToolKey | null = () => null;
  /** Tools used since their hints were last shown (the rest are read from storage). */
  private used = $state<Partial<Record<HintKey, boolean>>>({});

  constructor() {
    if (typeof window === 'undefined') return;
    const phone = matchMedia(PHONE);
    const short = matchMedia(SHORT);
    const low = matchMedia(LOW);
    const touch = matchMedia(TOUCH);
    const apply = () => {
      this.phone = phone.matches;
      this.short = short.matches;
      this.low = low.matches;
      this.touch = touch.matches || this.phone;
      document.documentElement.dataset.layout = this.phone ? 'phone' : 'wide';
      if (this.short) document.documentElement.dataset.short = '';
      else delete document.documentElement.dataset.short;
      if (low.matches) document.documentElement.dataset.low = '';
      else delete document.documentElement.dataset.low;
    };
    apply();
    phone.addEventListener('change', apply);
    short.addEventListener('change', apply);
    low.addEventListener('change', apply);
    touch.addEventListener('change', apply);
  }

  /** The tool has made a change: its one-line hint is shown no more (only as its tooltip). */
  isUsed(t: HintKey): boolean {
    return this.used[t] ?? stored(`ui.used.${t}`) === '1';
  }
  markUsed(t: HintKey) {
    if (this.isUsed(t)) return;
    store(`ui.used.${t}`, '1');
    this.used = { ...this.used, [t]: true };
  }
  /** Every tool's hint shown again (the ☰ menu). */
  hintsAgain() {
    for (const k of HINT_KEYS) {
      try {
        localStorage.removeItem(`ui.used.${k}`);
      } catch {
        // (No storage: the hints come back for this visit.)
      }
    }
    this.used = Object.fromEntries(HINT_KEYS.map((k) => [k, false]));
  }

  setStats(on: boolean) {
    this.stats = on;
    if (!bench) store('ui.stats', on ? '1' : '0');
  }
}

export const shell = new Shell();

/** A key hint for a title (" (Esc)"): none on a phone, where there is no keyboard. */
export const kbd = (hint: string) => (shell.phone ? '' : hint);

/** A hint in the words for this screen: "Click" and "Double-click" are "Tap" and "Double-tap" where it is touched. */
export const tapped = (text: string): string =>
  !shell.touch
    ? text
    : text.replace(/\bclick or tap\b/gi, (m) => (m[0] === 'C' ? 'Tap' : 'tap')).replace(/\b(c)lick(s|ed|ing)?\b/gi, (_, c: string, end = '') => `${c === 'C' ? 'Tap' : 'tap'}${end === 'ed' || end === 'ing' ? 'p' : ''}${end}`);

/** Groups a panel keeps open or shut, as this viewer left them. */
export function remembered(key: string, fallback: boolean): boolean {
  const v = stored(`ui.open.${key}`);
  return v === null ? fallback : v === '1';
}

export function remember(key: string, open: boolean) {
  store(`ui.open.${key}`, open ? '1' : '0');
}

/** whether a tool's "More options" fold is open (shut at first), as this viewer left it
 * (the same key `ToolPanel` keeps). */
export function foldOpen(tool: string): boolean {
  return stored(`ws-fold:tool:${tool}`) === 'open';
}

export function setFold(tool: string, open: boolean) {
  store(`ws-fold:tool:${tool}`, open ? 'open' : 'shut');
}
