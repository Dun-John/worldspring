import type { PlayController } from './controller';
import { layoutOfId } from '../editor/reanchor';
import { linkSites, type WorldFile } from '../gen/protocol';
import { settle, type Carried, type Carry } from './carry';
import { forgetRehosted } from './rehosted';
import { loadSession, saveSession } from './session';
import { hasSession, parseLoc } from './state';
import { gather, interiorPlace, nearest, snap } from './place';
import { forPlayers } from './defs';
import * as grids from './grids';
import * as hexfog from './hexfog';
import * as roomsync from './roomsync';
import * as persist from './persist';

/**
 * The session taken out before the world shown is remade (null: there is none), while its
 * buildings and sites can still be read: a copy, and for each token inside one, or in the
 * sewers, the surface square it would wait on if its place came out differently: outside the
 * nearest way out, else where it stands, else where its place stands (`fallback`, by layout).
 * The world as it was keeps its session as it is.
 */
export async function carryOut(ctl: PlayController, fallback: (li: number) => [number, number] | null): Promise<Carry | null> {
  if (!hasSession(ctl.state)) return null;
  persist.flushSave(ctl);
  const state = structuredClone(ctl.state);
  const tokens = Object.values(state.tokens);
  const taken = new Set(tokens.filter((t) => t.loc === 'surface').map((t) => `${Math.floor(t.x)},${Math.floor(t.y)}`));
  const outside: Record<string, [number, number]> = {};
  for (const t of tokens) {
    if (t.loc === 'surface') continue;
    let at: [number, number] | null;
    const { interior, level } = parseLoc(t.loc);
    // (The sewer level is in world squares already.)
    if (!interior) at = [t.x * 5, t.y * 5];
    else {
      const it = await grids.fetchInterior(ctl, interior);
      const here = it ? interiorPlace(it, level, null).toWorld(t.x, t.y) : null;
      at = (it && here && nearest(grids.exitsOf(ctl, interiorPlace(it, it.entry_level, null)), here)) ?? here;
    }
    at ??= fallback(layoutOfId(t.loc) ?? -1) ?? [ctl.view.cam.cx, ctl.view.cam.cy];
    const [sq] = gather(null, [Math.floor(at[0] / 5), Math.floor(at[1] / 5)], 1, taken);
    taken.add(`${sq[0]},${sq[1]}`);
    outside[t.id] = snap(sq[0] + 0.5, sq[1] + 0.5, t.size);
  }
  return { state, from: ctl.worldHash, outside };
}

/**
 * A world was loaded (DM): its saved session comes back, or the one `carried` from the world it
 * was remade from (`settle`: kept at once, so a reload has it); the player window follows.
 * Which opened: its own, the one carried, or its own come back as it was.
 */
export async function setWorld(ctl: PlayController, world: WorldFile, hash: string, carried: Carried | null = null): Promise<'own' | 'carried' | 'back'> {
  ctl.world = forPlayers(world);
  let how: 'own' | 'carried' | 'back' = 'own';
  let mine = true;
  if (hash !== ctl.worldHash) {
    persist.flushSave(ctl);
    // (Play on: the table lock moves to the new world, or play stops if another window has it.)
    const locked = ctl.lockHash !== '';
    ctl.releaseTable();
    const before = persist.fogKeys(ctl);
    // (The hash and the state change together, after both awaits: a save in between keeps the old world's.)
    mine = !locked || (await ctl.claimTable(false, hash));
    const stored = await loadSession(hash);
    ctl.worldHash = hash;
    if (carried) ({ state: ctl.state, how } = settle(carried, stored, hash));
    else ctl.state = stored;
    const room = roomsync.takeRoomState(ctl, hash);
    if (room) {
      ctl.state = room;
      void saveSession(hash, room);
    }
    if (how === 'carried') void saveSession(hash, ctl.state);
    ctl.interiors.clear();
    ctl.places.clear();
    ctl.layer.fogChanged([...before, ...persist.fogKeys(ctl)]);
    ctl.selection.clear();
    ctl.vision = null;
    ctl.otherVisions.clear();
    ctl.trail.clear();
    ctl.ruler = null;
    ctl.visionDirty = true;
    ctl.bridgesChanged();
    // The buildings tokens stand in, for the DM's markers.
    for (const t of Object.values(ctl.state.tokens)) {
      const id = parseLoc(t.loc).interior;
      if (id) void grids.fetchInterior(ctl, id);
    }
    hexfog.hexesChanged(ctl);
    if (how === 'carried') ctl.onTable();
    ctl.onTableWorld();
  }
  persist.snapshot(ctl);
  ctl.onChange();
  if (!mine) ctl.onTableLost();
  return how;
}

/** The world's edits changed (DM): the player window takes them too. */
export function setEdits(ctl: PlayController, world: WorldFile) {
  ctl.world = forPlayers(world);
  forgetRedesigned(ctl, world);
  forgetReshaped(ctl, world);
  // To the players' window, if one is open: once a burst of changes settles (a big world's
  // edits take a while to send).
  if (!ctl.players && !ctl.channel.remote) return;
  if (ctl.editsTimer) clearTimeout(ctl.editsTimer);
  ctl.editsTimer = setTimeout(() => {
    ctl.editsTimer = null;
    if ((ctl.players || ctl.channel.remote) && ctl.world) ctl.channel.send({ t: 'edits', world: ctl.world });
  }, 250);
}

/** Ground shaped by hand since the last edits (rare in play): buildings' floors may have moved
 * with it, so every interior is fetched again. */
export function forgetReshaped(ctl: PlayController, world: WorldFile) {
  const now: [unknown, unknown, unknown] = [world.edits?.ground, world.edits?.plateaus, world.edits?.waters];
  const seen = ctl.groundSeen;
  ctl.groundSeen = now;
  if (seen.every((v, k) => v === now[k])) return;
  if (seen.every((v, k) => JSON.stringify(v ?? {}) === JSON.stringify(now[k] ?? {}))) return;
  ctl.interiors.clear();
  ctl.entrances.clear();
  for (const loc of [...ctl.places.keys()]) if (parseLoc(loc).interior) ctl.places.delete(loc);
  ctl.placeCache = null;
  ctl.visionDirty = true;
}

/** Sites designed anew since the last edits: their walls and levels are fetched again (and the
 * sites at the ends of paired exits put down or taken away). */
export function forgetRedesigned(ctl: PlayController, world: WorldFile) {
  if (forgetRehosted(ctl, world, ctl.interiors, ctl.entrances, ctl.places)) [ctl.placeCache, ctl.visionDirty] = [null, true];
  const links = world.edits?.links;
  for (const id of linkSites(ctl.linksSeen, links)) {
    ctl.interiors.delete(id);
    for (const loc of [...ctl.places.keys()]) if (parseLoc(loc).interior === id) ctl.places.delete(loc);
    [ctl.placeCache, ctl.visionDirty] = [null, true];
  }
  ctl.linksSeen = links;
  const now = world.edits?.designs ?? {};
  for (const id of new Set([...Object.keys(ctl.designsSeen), ...Object.keys(now)])) {
    // (The same design object is the same design; one received anew is compared as JSON.)
    const was = ctl.designsSeen[id];
    if (was && was.ref === now[id]) continue;
    const json = now[id] ? JSON.stringify(now[id]) : '';
    if (was?.json === json || (!was && !json)) {
      if (was) was.ref = now[id];
      continue;
    }
    if (json) ctl.designsSeen[id] = { ref: now[id], json };
    else delete ctl.designsSeen[id];
    ctl.interiors.delete(id);
    ctl.entrances.delete(id);
    for (const loc of [...ctl.places.keys()]) if (parseLoc(loc).interior === id) ctl.places.delete(loc);
    ctl.placeCache = null;
    ctl.visionDirty = true;
  }
}
