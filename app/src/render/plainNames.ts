/** Plain words shown for kinds whose keys are obscure: the keys themselves are in saved worlds and stay. */
const PLAIN: Record<string, string> = {
  oubliette: 'forgotten cell',
  ossuary: 'bone vault',
  'charnel pit': 'bone pit',
  'bone midden': 'bone heap',
  narthex: 'temple entrance',
  undercroft: 'lower vault',
  adit: 'mine entrance',
  stope: 'mined-out chamber',
  'collapsed stope': 'collapsed chamber',
  winze: 'inner shaft',
  'haulage way': 'cart tunnel',
  drift: 'side tunnel',
  buttery: 'ale store',
  kurgan: 'burial mound',
};

/** What a room, theme or object kind is called on screen. */
export const plainName = (kind: string): string => PLAIN[kind] ?? kind;
