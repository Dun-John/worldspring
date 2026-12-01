// The look: parchment (light), the candle-lit tome (dark), or whichever the device prefers. The
// choice is kept in this browser (`ui.theme`), so the players' window opened from here follows it;
// the entry pages' inline script sets it before the first paint, and this module keeps it current.
export type ThemePref = 'auto' | 'light' | 'dark';

const KEY = 'ui.theme';
const DARK = '(prefers-color-scheme: dark)';

function read(): ThemePref {
  let v: string | null = null;
  try {
    v = localStorage.getItem(KEY);
  } catch {
    // Unreadable storage: follow the device.
  }
  return v === 'light' || v === 'dark' ? v : 'auto';
}

class Theme {
  pref = $state<ThemePref>(read());
  /** The device asks for dark (followed while the choice is 'auto'). */
  deviceDark = $state(typeof matchMedia !== 'undefined' && matchMedia(DARK).matches);
  /** The look in force. */
  get dark() {
    return this.pref === 'dark' || (this.pref === 'auto' && this.deviceDark);
  }

  set(pref: ThemePref) {
    this.pref = pref;
    try {
      localStorage.setItem(KEY, pref);
    } catch {
      // Private mode: the choice just isn't remembered.
    }
    this.apply();
  }

  apply() {
    if (typeof document !== 'undefined') document.documentElement.dataset.theme = this.dark ? 'dark' : 'light';
  }
}

export const theme = new Theme();

if (typeof window !== 'undefined') {
  theme.apply();
  matchMedia(DARK).addEventListener('change', (e) => {
    theme.deviceDark = e.matches;
    theme.apply();
  });
  // Another window of this site (the players', or the DM's) changed the look.
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    theme.pref = read();
    theme.apply();
  });
}
