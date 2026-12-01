// The play tools: each one's icon, words, key and one-line hint (the tool bar, its options card,
// the keymap and the shortcuts overlay read this). `hex` has no button of its own: it is Fog's
// Hexes brush (the Fog button is lit for it).
import type { IconName } from '../ui/icons';
import type { Tool } from './controller';

export interface PlayToolInfo {
  key: Tool;
  icon: IconName;
  /** What it does (its tooltip, the shortcuts overlay). */
  label: string;
  /** The tool bar's word. */
  short: string;
  kbd: string;
  /** How to use it: shown under the tool until it has been used once, then in its tooltip only. */
  hint: string;
  /** The hint on a touch screen, where it differs. */
  touch?: string;
}

export const PLAY_TOOLS: PlayToolInfo[] = [
  {
    key: 'select',
    icon: 'pointer',
    label: 'Select and move tokens, open doors',
    short: 'Select',
    kbd: 'V',
    hint: 'Drag tokens; click a door to open it. Shift-click or shift-drag selects several; Alt-click pings.',
    touch: 'Drag tokens; tap a door to open it.',
  },
  { key: 'token', icon: 'token', label: 'Place tokens', short: 'Token', kbd: 'T', hint: 'Click the map to place one. Drop a token on a building to put it inside.', touch: 'Tap the map to place one; drop it on a building to go inside.' },
  { key: 'measure', icon: 'ruler', label: 'Measure', short: 'Measure', kbd: 'M', hint: 'Drag to measure; the players see it too.' },
  { key: 'shape', icon: 'shapes', label: 'Shapes', short: 'Shapes', kbd: 'S', hint: 'Drag from a corner of the grid. Right-click a shape to take it away.', touch: 'Drag from a corner of the grid.' },
  { key: 'fog', icon: 'cloud', label: 'Fog of war brush', short: 'Fog', kbd: 'F', hint: 'Drag to reveal or hide. Shift-drag does the opposite.', touch: 'Drag to reveal or hide.' },
  { key: 'hex', icon: 'hex', label: 'Fog: the hex brush (hex crawl)', short: 'Hexes', kbd: 'H', hint: 'Click or drag over hexes. Shift-drag does the opposite.', touch: 'Tap or drag over hexes.' },
];

/** The tool bar's buttons (the hex brush is Fog's). */
export const PLAY_BAR_TOOLS = PLAY_TOOLS.filter((t) => t.key !== 'hex');

export const PLAY_TOOL = Object.fromEntries(PLAY_TOOLS.map((t) => [t.key, t])) as Record<Tool, PlayToolInfo>;

/** The key a play tool's "used" mark is kept under (Edit has a Select of its own). */
export type PlayHintKey = `play.${Tool}`;
