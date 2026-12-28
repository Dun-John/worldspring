// What has just opened in a panel, brought into view: a block scrolled to, a ⋯ menu put where
// there is room for it.
import { shell } from './shell/layout.svelte';

/** An action: scroll the block just opened into view, no further than needed. */
export function reveal(el: HTMLElement) {
  requestAnimationFrame(() => el.isConnected && el.scrollIntoView({ block: 'nearest' }));
}

/** A `<details>`' summary clicked: what it opened is scrolled to. */
export function revealFold(e: Event) {
  const fold = (e.currentTarget as HTMLElement).parentElement as HTMLDetailsElement;
  // (Opened by the click once its handlers have run.)
  requestAnimationFrame(() => fold.open && fold.scrollIntoView({ block: 'nearest' }));
}

/** An action: a menu beside its button (the element before it), under it, or over it where there is
 * no room under. Fixed on the screen, so no scrolling list or panel cuts it off; `away` shuts it
 * once the list scrolls from under it. */
export function dropMenu(el: HTMLElement, away: () => void) {
  const button = el.previousElementSibling as HTMLElement;
  const place = () => {
    const r = button.getBoundingClientRect();
    // (A phone's sheet ends at the tab bar.)
    const floor = shell.phone ? (button.closest('aside')?.getBoundingClientRect().bottom ?? innerHeight) : innerHeight;
    const up = r.bottom + el.offsetHeight + 8 > floor && r.top > el.offsetHeight + 8;
    Object.assign(el.style, {
      position: 'fixed',
      left: 'auto',
      right: `${document.documentElement.clientWidth - r.right}px`,
      top: up ? 'auto' : `${r.bottom}px`,
      bottom: up ? `${innerHeight - r.top}px` : 'auto',
    });
  };
  const scrolled = (e: Event) => {
    if (!(e.target as Node).contains(button)) return;
    if (el.contains(document.activeElement)) button.focus({ preventScroll: true });
    away();
  };
  place();
  addEventListener('scroll', scrolled, true);
  addEventListener('resize', place);
  return {
    destroy() {
      removeEventListener('scroll', scrolled, true);
      removeEventListener('resize', place);
    },
  };
}
