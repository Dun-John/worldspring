import type { PlayController } from './controller';
import { PlayChannel, type From, type Msg } from './channel';
import { getAsset, keepAsset, MAX_PICTURE_BYTES, setPictureSource } from '../world/assets';
import { getImage, putImage } from './session';
import { normalize, type Op, roleOf, type Token } from './state';
import { snap } from './place';
import { PING_DM, PING_PLAYER, sameButXY } from './defs';
import * as hexfog from './hexfog';
import * as scenes from './scenes';
import * as worldsync from './worldsync';
import * as persist from './persist';

/** Say hello to the DM's window (it answers with everything). */
export function connect(ctl: PlayController) {
  // (A socket opening and the window starting both ask: once.)
  // (A socket not yet joined drops what is sent: that is no hello made, and none counts for the dedupe.)
  if (!ctl.channel.open) return;
  const now = performance.now();
  if (ctl.channel.remote && now - ctl.lastHello < 1500) return;
  ctl.lastHello = now;
  ctl.channel.send({ t: 'hello' });
}

/** DM: a seat's windows come and go (from `hello`, `alive` and `bye` in the room's envelopes). */
export function seen(ctl: PlayController, from: From, m: Msg) {
  const id = from.player!;
  let s = ctl.seats.get(id);
  if (!s) ctl.seats.set(id, (s = { name: from.name ?? '', peers: new Set() }));
  if (from.name) s.name = from.name;
  if (m.t === 'bye') s.peers.delete(from.peer);
  else if (m.t === 'hello' || m.t === 'alive') s.peers.add(from.peer);
}

/** DM: drop the players' windows over a socket not heard from for a while (no goodbye came). */
export function dropQuiet(ctl: PlayController) {
  const now = performance.now();
  let dropped = false;
  for (const [peer, t] of ctl.peers) {
    if (peer !== 'local' && now - t > 35_000) {
      dropped = ctl.peers.delete(peer) || dropped;
      for (const s of ctl.seats.values()) s.peers.delete(peer);
    }
  }
  if (dropped) ctl.onChange();
}

export function pictureAsker(ctl: PlayController) {
  const ask = (id: string) =>
    new Promise<Blob | null>((resolve) => {
      const waiting = ctl.asked.get(id);
      const done = async (data: string | null) => {
        try {
          resolve(data ? await (await fetch(data)).blob() : null);
        } catch {
          resolve(null);
        }
      };
      if (waiting) waiting.push((d) => void done(d));
      else {
        ctl.asked.set(id, [(d) => void done(d)]);
        ctl.channel.send({ t: 'picture?', id });
        setTimeout(() => answered(ctl, id, null), 20_000);
      }
    });
  setPictureSource(async (id) => {
    const blob = await ask(id);
    if (blob) await putImage(blob, id).catch(() => {});
    return blob;
  }, async (id) => {
    const blob = await ask(id);
    if (blob) await keepAsset(id, blob);
    return blob;
  });
}

export function answered(ctl: PlayController, id: string, data: string | null) {
  const w = ctl.asked.get(id);
  if (!w) return;
  ctl.asked.delete(id);
  for (const f of w) f(data);
}

/** DM: whether players may have this picture: a token's that is not hidden, or one the players' world
 * file refers to. */
export function mayShowPicture(ctl: PlayController, id: string): boolean {
  if (Object.values(ctl.state.tokens).some((t) => !t.hidden && t.image === id)) return true;
  if (!ctl.world) return false;
  if (ctl.worldText?.[0] !== ctl.world) ctl.worldText = [ctl.world, JSON.stringify(ctl.world)];
  return ctl.worldText[1].includes(JSON.stringify(id));
}

/** DM: a picture a players' window asks for (a token's, or a world asset). */
export async function sendPicture(ctl: PlayController, id: string, to?: string) {
  let blob: Blob | null = null;
  try {
    blob = id.startsWith('img-') ? await getImage(id) : ((await getAsset(id))?.blob ?? null);
  } catch {
    blob = null;
  }
  let data: string | null = null;
  if (blob && blob.size <= MAX_PICTURE_BYTES) {
    data = await new Promise<string | null>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob!);
    });
  }
  ctl.channel.send({ t: 'picture', id, data, ...(to ? { to } : {}) });
}

export function arrived(ctl: PlayController, m: Msg, from: From) {
  if (ctl.role === 'dm' || m.t === 'picture') {
    void receive(ctl, m, from);
    return;
  }
  ctl.inbox = ctl.inbox.then(() => receive(ctl, m, from)).catch((e) => console.error('play message', m.t, e));
}

/** DM: a local players' window's move of a token, as an op on the DM's copy, or null when it
 * isn't allowed (not a visible PC, or anything but x/y changed). */
export function localMove(ctl: PlayController, was: Token, t: Token): Op | null {
  if (!t || typeof t !== 'object' || was.hidden || was.kind !== 'character' || roleOf(was) !== 'pc') return null;
  if (typeof t.x !== 'number' || typeof t.y !== 'number' || !Number.isFinite(t.x) || !Number.isFinite(t.y)) return null;
  if (!sameButXY(was, t)) return null;
  const [x, y] = snap(t.x, t.y, was.size);
  return { t: 'token', token: { ...was, x, y } };
}

/** Local players' window: whether a DM's op only echoes a move of a token it is moving, or
 * dropped a moment ago (nothing but x/y differs): it waits, so the token doesn't jump back. */
export function localEcho(ctl: PlayController, t: Token): boolean {
  if (!(ctl.channel instanceof PlayChannel)) return false;
  const d = ctl.droppedAt;
  const held = ctl.owned?.id === t.id || (!!d && d.id === t.id && performance.now() - d.at < 400);
  const mine = ctl.state.tokens[t.id];
  return held && !!mine && sameButXY(mine, t);
}

/** Local players' window: the DM changed the token being dragged (hidden, edited, moved
 * elsewhere): the drag keeps its x/y, or ends when the token left the place or was hidden. */
export function keepDrag(ctl: PlayController, before: Token | undefined) {
  const t = ctl.owned && ctl.state.tokens[ctl.owned.id];
  if (!t || !before || before.id !== t.id) return;
  if (t.hidden || t.loc !== before.loc) {
    ctl.owned = null;
    ctl.press = null;
    ctl.dragging.clear();
    ctl.onChange();
  } else [t.x, t.y] = [before.x, before.y];
}

export async function receive(ctl: PlayController, m: Msg, from: From) {
  if (m.t === 'ack') {
    // (The room, or for a local window the DM, refused this end's move of a token: it holds this one.)
    if (m.token && (ctl.role === 'dm' ? from.peer !== 'local' : from.role === 'dm')) {
      ctl.applyOp({ t: 'token', token: m.token });
      if (ctl.role === 'dm') {
        ctl.state.changed = Date.now();
        persist.scheduleSave(ctl);
      } else ctl.onNotify('Can’t move there');
      ctl.onChange();
    }
    return;
  }
  if (ctl.role === 'dm') {
    if (from.player) seen(ctl, from, m);
    if (m.t === 'op' && from.player && typeof from.seq === 'number' && m.op.t === 'meta' && typeof m.op.token === 'string') {
      // (A player's extension data on its token, as the room checked it.)
      ctl.applyOp(m.op);
      ctl.state.changed = Date.now();
      persist.scheduleSave(ctl);
      ctl.onChange();
      return;
    }
    if (m.t === 'ext') {
      extHeard(ctl, m, from);
      return;
    }
    if (m.t === 'op' && from.player && typeof from.seq === 'number' && m.op.t === 'token') {
      // (A player's move of the token it was given, as the room checked and numbered it.)
      ctl.applyOp(m.op);
      ctl.state.changed = Date.now();
      hexfog.partyExplores(ctl, [m.op.token]);
      persist.scheduleSave(ctl);
      ctl.onChange();
      return;
    }
    if (m.t === 'op' && m.op.t === 'token' && from.role === 'player' && from.peer === 'local' && !from.player) {
      // (The local players' window moved a PC: only its x/y are taken, onto the DM's own copy.)
      const was = ctl.state.tokens[m.op.token?.id];
      const op = was && localMove(ctl, was, m.op.token);
      if (op) ctl.dispatch(op);
      else if (was) ctl.links?.sendLocal({ t: 'ack', id: was.id, token: { ...was } });
      return;
    }
    if (m.t === 'hello' && from.peer === 'roomd') {
      // (The room's server wants a fresh snapshot to compact its log with: it is no player.)
      persist.snapshot(ctl, true);
    } else if (m.t === 'hello' || (m.t === 'alive' && !ctl.peers.has(from.peer))) {
      ctl.peers.set(from.peer, performance.now());
      // (Over a room the server answers a player's hello itself, from its snapshot and log: a
      // snapshot from here would go to every player. A local window has only this one.)
      if (from.peer === 'local') persist.snapshot(ctl);
      ctl.onChange();
    } else if (m.t === 'alive') {
      ctl.peers.set(from.peer, performance.now());
    } else if (m.t === 'bye') {
      ctl.peers.delete(from.peer);
      ctl.onChange();
    } else if (m.t === 'ping') {
      ctl.pings.push({ loc: m.loc, x: m.x, y: m.y, t: performance.now(), color: PING_PLAYER });
    } else if (m.t === 'ruler') {
      // (A player's ruler: shown here; a clear from the player takes down only that one.)
      if (m.ruler) {
        ctl.ruler = m.ruler;
        ctl.peerRuler = true;
      } else if (ctl.peerRuler) {
        ctl.ruler = null;
        ctl.peerRuler = false;
      }
      ctl.onChange();
    } else if (m.t === 'picture?' && typeof m.id === 'string') {
      if (from.peer === 'local' || mayShowPicture(ctl, m.id)) void sendPicture(ctl, m.id, from.peer === 'local' ? undefined : from.peer);
    }
    return;
  }
  switch (m.t) {
    case 'snapshot': {
      // (Over a room: what is in the snapshot needs no op's replay.)
      ctl.snapSeq = from.seq ?? -1;
      const before = persist.fogKeys(ctl);
      await ctl.onWorld(m.world);
      // (Another world's labels: asked again in its hexes.)
      ctl.hexHides.clear();
      ctl.state = normalize(m.state);
      ctl.layer.fogChanged([...before, ...persist.fogKeys(ctl)]);
      ctl.vision = m.vision;
      ctl.visions.clear();
      for (const v of Object.values(m.visions ?? {})) ctl.visions.set(v.loc, v);
      if (m.vision) ctl.visions.set(m.vision.loc, m.vision);
      ctl.setOn(m.on);
      ctl.setDmPlaces(m.places);
      ctl.dmScene = m.scene;
      ctl.snapshots++;
      // (The tokens are all new: the window's bar is drawn again.)
      ctl.onChange();
      if (m.camera?.target) {
        scenes.followTo(ctl, m.camera.target);
        break;
      }
      scenes.unfollow(ctl);
      ctl.camTarget = m.camera && (m.camera.follow || m.camera.lock) ? m.camera : null;
      ctl.view.locked = !!ctl.camTarget?.lock;
      // (Locked: no ping stays armed for when it is let go.)
      if (ctl.view.locked) (ctl.armPing(false), ctl.armMeasure(false));
      if (m.camera) scenes.jumpCamera(ctl, m.camera);
      await scenes.applyScene(ctl, m.scene);
      break;
    }
    case 'edits':
      worldsync.forgetRedesigned(ctl, m.world);
      ctl.onEdits(m.world);
      // (The hex grid may have changed: labels are placed in their hexes again.)
      hexfog.hexesChanged(ctl);
      break;
    case 'op': {
      if (from.seq !== undefined && from.seq <= ctl.snapSeq) break;
      if (ctl.role === 'player' && m.op.t === 'token' && localEcho(ctl, m.op.token)) break;
      const touches = scenes.touchesFollow(ctl, m.op);
      const bar = ctl.role === 'player' && ctl.touchesBar(m.op);
      const dragged = ctl.role === 'player' && m.op.t === 'token' && ctl.owned?.id === m.op.token.id ? { ...ctl.state.tokens[m.op.token.id] } : undefined;
      ctl.applyOp(m.op);
      if (dragged) keepDrag(ctl, dragged);
      if (touches) scenes.refollow(ctl);
      if (bar) ctl.onChange();
      break;
    }
    case 'scene':
      // (Following a token: the DM's scene waits until the view follows the DM again.)
      ctl.dmScene = m.scene;
      if (!ctl.followTarget) await scenes.applyScene(ctl, m.scene);
      break;
    case 'camera':
      if (m.camera.target) {
        scenes.followTo(ctl, m.camera.target);
        break;
      }
      if (ctl.followTarget) {
        scenes.unfollow(ctl);
        if (ctl.dmScene) await scenes.applyScene(ctl, ctl.dmScene);
      }
      const wasHeld = !!ctl.camTarget;
      ctl.camTarget = m.camera.follow || m.camera.lock ? m.camera : null;
      ctl.view.locked = m.camera.lock;
      if (m.camera.lock) ctl.armPing(false);
      if (!ctl.camTarget) scenes.flyCamera(ctl, m.camera);
      // (Held: wherever the player went, the DM's place comes with the view; once, not on every pan.)
      else if (ctl.dmScene && (!wasHeld || ctl.sceneApplied !== ctl.dmScene)) await scenes.applyScene(ctl, ctl.dmScene);
      if (wasHeld !== !!ctl.camTarget) ctl.onChange();
      break;
    case 'ping':
      ctl.pings.push({ loc: m.loc, x: m.x, y: m.y, t: performance.now(), color: from.role === 'player' ? PING_PLAYER : PING_DM });
      break;
    case 'ruler':
      ctl.ruler = m.ruler;
      break;
    case 'vision':
      ctl.vision = m.vision;
      // (None in a location: that one's dropped; with no location, all.)
      if (!m.vision && m.loc) ctl.visions.delete(m.loc);
      else if (!m.vision) ctl.visions.clear();
      else {
        ctl.visions.delete(m.vision.loc);
        ctl.visions.set(m.vision.loc, m.vision);
        // (Only the last few locations are kept.)
        if (ctl.visions.size > 24) ctl.visions.delete(ctl.visions.keys().next().value!);
      }
      break;
    case 'mode':
      ctl.setOn(m.on);
      // (Play stopped: the view is the players' own again, not held frozen.)
      if (!m.on && ctl.role === 'player') {
        const was = ctl.held;
        ctl.camTarget = null;
        ctl.view.locked = false;
        scenes.unfollow(ctl);
        if (was) ctl.onChange();
      }
      break;
    case 'places':
      ctl.setDmPlaces(m.on);
      break;
    case 'dm':
      ctl.connect();
      break;
    case 'picture':
      answered(ctl, m.id, m.data);
      break;
    case 'ext':
      extHeard(ctl, m, from);
      break;
    case 'claimed':
    case 'released':
      ctl.onClaimed(m);
      ctl.onChange();
      break;
    case 'bye':
      break;
  }
}

// ---------------------------------------------------------------------------------------
// Table extensions (`ext/host.ts`): the GM enables them (`state.exts`); each keeps its data under
// its id on tokens, shapes and the room (`meta` ops) and sends messages in passing (`ext`).

export function extHeard(ctl: PlayController, m: Extract<Msg, { t: 'ext' }>, from: From) {
  if (typeof m.ext !== 'string') return;
  ctl.extEmit({ t: 'msg', ext: m.ext, data: m.data, from: { role: from.role, ...(from.player ? { player: from.player, name: from.name } : {}) } });
}
