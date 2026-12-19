// What an upgrade or a remake did, said in a line for its notice.
import type { Carried } from '../play/carry';
import { GEN_VERSION, versionLabel } from './world';

/** An upgrade `settleVersion` settled, said once the world is made (`generate`): the generator
 * it was made with, the one since that makes towns and sites anew (null: none), whether that
 * generator keeps a play session for it, and how to open it as it was made (null: the site
 * keeps no build of it). */
export type Upgrade = { from: number; anew: number | null; played: boolean; made: (() => void) | null };

/** What an upgrade did, said in a line (`aside`: changes kept on places no longer on the map). */
export function upgradeSaid(u: Upgrade, aside: number): string {
  const play = u.played ? ` Play starts afresh: version ${versionLabel(u.from)} keeps its session.` : '';
  if (!u.anew) return `Upgraded from version ${versionLabel(u.from)}: check that your changes still sit where they should.${play}`;
  const changes = aside
    ? ` ${aside} ${aside === 1 ? 'change' : 'changes'} made on them ${aside === 1 ? 'is' : 'are'} set aside (Notes › Gazetteer › Set aside); names and notes on coasts, rivers, ranges and forests, and objects, ground and crossings, stay where they were.`
    : '';
  return `Upgraded to version ${versionLabel(GEN_VERSION)}: every town and site came out anew.${changes}${play}`;
}

/** What a remake left of the play session, said in a line (empty when it all came along). */
export function playSaid(c: Carried | null): string {
  if (!c || (!c.out && !c.forgot)) return '';
  const tokens = c.out ? `${c.out} ${c.out === 1 ? 'token waits' : 'tokens wait'} outside ${c.out === 1 ? 'a place' : 'places'} that came out differently` : '';
  const places = c.forgot ? `fog and doors found in ${c.forgot} ${c.forgot === 1 ? 'place' : 'places'} start afresh${tokens ? '' : `: ${c.forgot === 1 ? 'it' : 'they'} came out differently`}` : '';
  return `Play: ${[tokens, places].filter(Boolean).join('; ')}.`;
}
