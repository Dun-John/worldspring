// The keyboard in a set of buttons, one stop for Tab: a radio group's (one of many: `use:radios`)
// and a tab list's (`use:tabs`). The arrows, Home and End move between the buttons. And a menu's
// keys (`use:menu`). The buttons carry their own roles and states (`role="radio"` with
// `aria-checked`, `role="tab"` with `aria-selected`); a toggle that stands alone keeps `aria-pressed`.

const inUse = (b: HTMLButtonElement) => !b.disabled;

function roving(group: HTMLElement, item: string, chosen: string, vertical: boolean, follow: boolean) {
  const all = () => [...group.querySelectorAll<HTMLButtonElement>(item)].filter((b) => b.closest('[role=radiogroup], [role=tablist]') === group);
  /** A button chosen by the keyboard may be disabled while its change is made: the focus comes back then. */
  let back = false;
  /** Tab stops at the one chosen, else (none, or it is disabled) at the first. */
  const sync = () => {
    const list = all();
    const focused = list.find((b) => b === document.activeElement && inUse(b));
    const stop = focused ?? list.find((b) => b.getAttribute(chosen) === 'true' && inUse(b)) ?? list.find(inUse);
    for (const b of list) {
      const t = b === stop ? 0 : -1;
      if (b.tabIndex !== t || !b.hasAttribute('tabindex')) b.tabIndex = t;
    }
    if (!back || focused) return;
    if (document.activeElement && document.activeElement !== document.body && !list.includes(document.activeElement as HTMLButtonElement)) back = false;
    else if (stop) stop.focus({ preventScroll: true });
  };
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const list = all().filter(inUse);
    const i = list.indexOf((e.target as HTMLElement).closest<HTMLButtonElement>(item)!);
    if (i < 0) return;
    const step = e.key === 'ArrowRight' || (vertical && e.key === 'ArrowDown') ? 1 : e.key === 'ArrowLeft' || (vertical && e.key === 'ArrowUp') ? -1 : 0;
    const to = step ? (i + step + list.length) % list.length : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : -1;
    if (to < 0) return;
    // (Not the map's, which pans by the arrows.)
    e.preventDefault();
    e.stopPropagation();
    list[to].focus();
    if (follow && list[to].getAttribute(chosen) !== 'true') list[to].click();
    sync();
  };
  const out = (e: FocusEvent) => {
    if (!(e.target as HTMLButtonElement).disabled && !group.contains(e.relatedTarget as Node | null)) back = false;
    // (Left: Tab comes back to the one chosen. Once the focus is where it goes.)
    queueMicrotask(sync);
  };
  const click = (e: MouseEvent) => {
    // (By a key or `click()`, not the pointer.)
    back = e.detail === 0;
  };
  const seen = new MutationObserver(sync);
  seen.observe(group, { subtree: true, childList: true, attributeFilter: [chosen, 'disabled'] });
  group.addEventListener('keydown', key);
  group.addEventListener('click', click);
  group.addEventListener('focusin', sync);
  group.addEventListener('focusout', out);
  sync();
  return {
    destroy() {
      seen.disconnect();
      group.removeEventListener('keydown', key);
      group.removeEventListener('click', click);
      group.removeEventListener('focusin', sync);
      group.removeEventListener('focusout', out);
    },
  };
}

/** One of many, on the `role="radiogroup"`. `hold`: the arrows only move, and Space or Enter
 * chooses, for a choice that changes the world or what players see at once. */
export const radios = (group: HTMLElement, opts: { hold?: boolean } = {}) => roving(group, '[role=radio]', 'aria-checked', true, !opts.hold);

/** Tabs, on the `role="tablist"`: the arrows open them. */
export const tabs = (group: HTMLElement) => roving(group, '[role=tab]', 'aria-selected', false, true);

/** A menu that opens under its button, on the `role="menu"`: its first row takes the focus, the
 * arrows move it, and Escape shuts the menu (`shut`), the focus back on the button. A focus or
 * click elsewhere shuts it too. */
export function menu(el: HTMLElement, shut: () => void) {
  const opener = () => el.parentElement?.querySelector<HTMLElement>('[aria-haspopup=menu][aria-expanded=true]') ?? null;
  const rows = () => [...el.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)')];
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      const button = opener();
      shut();
      button?.focus();
      return;
    }
    // (Nor do the sideways ones pan the map under it.)
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const list = rows();
    const i = list.indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : null;
    if (to === null || !list.length) return;
    e.preventDefault();
    e.stopPropagation();
    list[(to + list.length) % list.length].focus();
  };
  const elsewhere = (e: Event) => {
    const t = e.target as Node;
    if (!el.contains(t) && !opener()?.contains(t)) shut();
  };
  el.addEventListener('keydown', key);
  document.addEventListener('focusin', elsewhere);
  document.addEventListener('pointerdown', elsewhere, true);
  rows()[0]?.focus({ preventScroll: true });
  return {
    destroy() {
      el.removeEventListener('keydown', key);
      document.removeEventListener('focusin', elsewhere);
      document.removeEventListener('pointerdown', elsewhere, true);
    },
  };
}
