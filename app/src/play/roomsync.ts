import type { PlayController } from './controller';
import { SocketLink, type LinkStatus, type StoredMsg } from './channel';
import { serverPut, setHostedRoom } from '../world/assets';
import { getImage, putImage, saveSession } from './session';
import { apply, hasSession, normalize, parseLoc, type PlayState, type Token } from './state';
import type { RoomBase } from './defs';
import * as grids from './grids';
import * as hexfog from './hexfog';
import * as persist from './persist';

/** DM: play over this room (the signed-in GM: the server knows the cookie). */
export function host(ctl: PlayController, room: string) {
  if (!ctl.links) return;
  ctl.leaveRoom();
  ctl.hosting = room;
  setHostedRoom(room);
  void shareImages(ctl);
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ctl.roomLink = new SocketLink('dm', `${proto}://${location.host}/r/${room}`, true);
  ctl.links.add(ctl.roomLink);
  ctl.onChange();
}

/** DM, hosting a room: the token pictures go to the server (those from before pictures were
 * content-addressed are re-made under `img-a-<hash>` first), so players get them from there. */
export async function shareImages(ctl: PlayController) {
  for (const t of Object.values(ctl.state.tokens)) {
    const id = t.image;
    if (!id) continue;
    const blob = await getImage(id).catch(() => null);
    if (!blob) continue;
    if (id.startsWith('img-a-')) {
      void serverPut(id.slice(6), blob);
      continue;
    }
    const made = await putImage(blob).catch(() => id);
    if (made === id) continue;
    ctl.layer.imageChanged(made);
    ctl.updateToken(t.id, { image: made });
  }
}

/** DM: stop playing over the room (its players are left to the server's). */
export function leaveRoom(ctl: PlayController) {
  if (ctl.links && ctl.roomLink) ctl.links.remove(ctl.roomLink);
  ctl.roomLink = null;
  ctl.roomBase = null;
  ctl.linkStatus = ctl.channel.status;
  ctl.hosting = null;
  setHostedRoom(null);
  ctl.seats.clear();
  for (const k of [...ctl.peers.keys()]) if (k !== 'local') ctl.peers.delete(k);
  ctl.onChange();
}

export function roomStored(ctl: PlayController, m: StoredMsg) {
  const base = ctl.roomBase;
  ctl.roomBase = null;
  if (base && ctl.worldHash && m.hash === ctl.worldHash && hasSession(ctl.state)) return roomMerge(ctl, m, base);
  ctl.roomHeld = m;
  // (A world already loaded and an empty session: the room's play comes back now.)
  if (!ctl.worldHash) return;
  const room = takeRoomState(ctl, ctl.worldHash);
  if (!room) return;
  takeState(ctl, room);
  ctl.onChange();
}

export function linkChanged(ctl: PlayController, s: LinkStatus, unacked: string[] = []) {
  const was = ctl.linkStatus;
  ctl.linkStatus = s;
  if (ctl.role === 'dm') {
    if (s === 'down' && was === 'open') {
      const skip = new Set(unacked);
      ctl.roomBase = new Map(Object.values(ctl.state.tokens).filter((t) => !skip.has(t.id)).map((t) => [t.id, { x: t.x, y: t.y, loc: t.loc, owner: t.owner ?? '' }]));
      const now = performance.now();
      if (now - ctl.lostToastAt > 10000) {
        ctl.lostToastAt = now;
        ctl.lostShown = true;
        ctl.onNotify('Room link lost — reconnecting');
      }
    } else if (s === 'open' && was === 'down') {
      if (ctl.lostShown) ctl.onNotify('Room link back');
      ctl.lostShown = false;
    }
    else if (s === 'refused') {
      ctl.roomBase = null;
      ctl.onNotify('GM key refused: the room is closed to this window');
    }
  }
  if (s !== was) ctl.onChange();
}

/**
 * DM, reconnecting with play of its own: what players did in the room while the link was down (moves,
 * claims, releases, a kick's give-back) is taken onto this window's tokens before its snapshot replaces
 * the room's. A token's place (`x`, `y` and `loc` together, a floor by stairs too) or `owner` that the
 * room changed since `base` is taken unless this window changed the same thing meanwhile (the GM's wins); tokens deleted here or
 * made since stay as they are here. By value against `base`, not by `seq`: the GM never hears its own
 * ops' numbers.
 */
export function roomMerge(ctl: PlayController, m: StoredMsg, base: RoomBase) {
  const room = normalize(m.state);
  for (const op of m.ops) apply(room, op);
  const moved: Token[] = [];
  for (const r of Object.values(room.tokens)) {
    const t = ctl.state.tokens[r.id];
    const b = base.get(r.id);
    if (!t || !b) continue;
    const next: Token = { ...t };
    if ((r.x !== b.x || r.y !== b.y || r.loc !== b.loc) && t.x === b.x && t.y === b.y && t.loc === b.loc) [next.x, next.y, next.loc] = [r.x, r.y, r.loc];
    const ro = r.owner ?? '';
    if (ro !== b.owner && (t.owner ?? '') === b.owner) {
      if (ro) next.owner = ro;
      else delete next.owner;
    }
    if (next.x === t.x && next.y === t.y && next.loc === t.loc && next.owner === t.owner) continue;
    ctl.applyOp({ t: 'token', token: next });
    moved.push(next);
  }
  if (!moved.length) return;
  ctl.state.changed = Date.now();
  hexfog.partyExplores(ctl, moved);
  persist.scheduleSave(ctl);
  ctl.onChange();
}

/** The play state replaced (kept here too): the room's, or the account's copy of the table. */
export function takeState(ctl: PlayController, state: PlayState) {
  const before = persist.fogKeys(ctl);
  ctl.state = state;
  void saveSession(ctl.worldHash, state);
  ctl.layer.fogChanged([...before, ...persist.fogKeys(ctl)]);
  ctl.selection.clear();
  ctl.vision = null;
  ctl.trail.clear();
  ctl.visionDirty = true;
  for (const t of Object.values(ctl.state.tokens)) {
    const id = parseLoc(t.loc).interior;
    if (id) void grids.fetchInterior(ctl, id);
  }
  hexfog.hexesChanged(ctl);
}

/** DM: this world's table as the account keeps it (changed on another device), in place of this one. */
export function replaceTable(ctl: PlayController, state: PlayState) {
  if (ctl.role !== 'dm' || !ctl.worldHash) return;
  if (ctl.saveTimer) clearTimeout(ctl.saveTimer);
  ctl.saveTimer = null;
  takeState(ctl, state);
  ctl.ruler = null;
  ctl.bridgesChanged();
  const ft = ctl.followTarget;
  if (ft && ft !== 'party' && !ctl.state.tokens[ft]) ctl.setFollowTarget(null);
  // (The players' window takes it whole.)
  persist.snapshot(ctl);
  ctl.onChange();
}

/**
 * The room's own play for this world, if this window has none of its own (a fresh browser must not
 * wipe the room by pushing an empty snapshot): the stored snapshot with its ops applied. A room of
 * another world is replaced by this one (as before), with a warning. Taken once.
 */
export function takeRoomState(ctl: PlayController, hash: string): PlayState | null {
  const m = ctl.roomHeld;
  if (!m) return null;
  if (m.hash !== undefined && m.hash !== hash) {
    ctl.roomHeld = null;
    console.warn('[room] the room holds play for another world; this world replaces it');
    return null;
  }
  if (m.hash === undefined) return null;
  ctl.roomHeld = null;
  if (hasSession(ctl.state)) return null;
  const state = normalize(m.state);
  for (const op of m.ops) apply(state, op);
  return state;
}
