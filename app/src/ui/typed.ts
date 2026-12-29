// Text typed in a form's field: saved when the field loses focus, and before that once typing
// pauses, so a page closed or reloaded with the field still focused keeps it. One stretch of typing
// (until the field is left) is one undo step (`typingNow`, which the history merges by). What is
// typed and not saved yet is also saved before the form shows another entry or goes away, since the
// browser says nothing of a field left that way.

type Field = HTMLInputElement | HTMLTextAreaElement;

interface Text {
  /** The text as kept. */
  value: string;
  /** Keep what is typed; `was`: the text before this stretch. It must hold on its own to the entry
   * it is about: it can run once another one shows. */
  save: (value: string, was: string) => void;
}

/** Typing must pause this long to be saved. */
const PAUSE_MS = 1000;
/** Typing without a pause is saved this often. */
const LONGEST_MS = 10_000;

/** What is typed and not saved yet (one field has the focus at a time). */
let pending: { el: Field; since: number; save: () => void } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

/** The stretch of typing being saved, while its save runs. */
let stretch: object | null = null;
export const typingNow = (): object | null => stretch;

/** Save what is typed and not saved yet. */
export function flushTyped() {
  const p = pending;
  dropTyped();
  p?.save();
}

/** Forget it (its entry is deleted). */
export function dropTyped() {
  pending = null;
  if (timer) clearTimeout(timer);
  timer = null;
}

// (On leaving the page: capturing, before the app stores what is not stored yet on the same event.)
window.addEventListener('pagehide', flushTyped, true);
document.addEventListener('visibilitychange', () => document.hidden && flushTyped(), true);

/** A field's text, shown and saved (in place of `value` and its handlers). While it is typed in,
 * the text kept never replaces the text shown: a save that trims it would move the caret. */
export function typed(el: Field, text: Text) {
  let now = text;
  /** This stretch of typing: its undo step, the text before it, the text last saved. */
  let typing: { step: object; was: string; saved: string | null } | null = null;
  /** Its own save is running: the change it makes comes back at once. */
  let own = false;
  /** Text as saved may come back trimmed, or a list set in order. */
  const plain = (s: string) => s.toLowerCase().split(/[\s,]+/).filter(Boolean).sort().join(' ');
  const show = () => {
    if (el.value !== now.value) el.value = now.value;
  };
  const keep = (value: string) => {
    typing ??= { step: {}, was: now.value, saved: null };
    const { step, was } = typing;
    const { save } = now;
    typing.saved = value;
    return () => {
      stretch = step;
      own = true;
      setTimeout(() => (own = false), 0);
      try {
        save(value, was);
      } finally {
        stretch = null;
      }
    };
  };
  const input = () => {
    if (pending && pending.el !== el) flushTyped();
    const since = pending?.since ?? Date.now();
    pending = { el, since, save: keep(el.value) };
    if (timer) clearTimeout(timer);
    timer = null;
    // (Emptied, perhaps to write it anew: saved only once the field is left, as an empty note is deleted.)
    if (!el.value.trim()) return;
    timer = setTimeout(flushTyped, Math.max(0, Math.min(PAUSE_MS, since + LONGEST_MS - Date.now())));
  };
  const change = () => {
    if (pending?.el === el) flushTyped();
    // (Saved at a pause already: not again, over what changed it since.)
    else if (typing?.saved !== el.value) keep(el.value)();
    typing = null;
    // (Once the entry has it: trimmed, or the old name where none was left.)
    queueMicrotask(() => typing || show());
  };
  const blur = () => {
    if (typing) change();
  };
  show();
  el.addEventListener('input', input);
  el.addEventListener('change', change);
  el.addEventListener('blur', blur);
  return {
    update(next: Text) {
      const other = next.value !== now.value;
      now = next;
      if (!other) return;
      // (Changed by another since it was last saved here, with nothing typed after: that is shown, so the
      // next key adds to it instead of putting the old text back.)
      if (typing && !own && pending?.el !== el && plain(next.value) !== plain(typing.saved ?? '')) typing = null;
      if (!typing) show();
    },
    destroy() {
      el.removeEventListener('input', input);
      el.removeEventListener('change', change);
      el.removeEventListener('blur', blur);
      // (After the panel is gone: what changes the world must not run while it is taken down.)
      if (pending?.el === el) queueMicrotask(flushTyped);
    },
  };
}
