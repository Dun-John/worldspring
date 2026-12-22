import type { PlayController } from './controller';
import { PlayChannel } from './channel';
import { fallCaveFound, isUnderground, locKey, newId, roleOf, type Token } from './state';
import { type Place, type ShownToken, interiorPlace, nearestFloor, onFloor, snap } from './place';
import { PING_DM, PING_PLAYER, aim, shapeHas } from './defs';
import * as grids from './grids';
import * as hidden from './hidden';
import * as hexfog from './hexfog';

export function down(ctl: PlayController, x: number, y: number, e: PointerEvent): boolean {
  const place = ctl.place;
  if (!place) return false;
  const [gx, gy] = place.toGrid(x, y);
  // Alt-click or middle button: a ping (the players' window too, with the right button).
  if ((e.button === 0 && e.altKey) || e.button === 1 || (ctl.role === 'player' && e.button === 2)) {
    ctl.press = { kind: 'ping', x: gx, y: gy };
    return true;
  }
  // (Ping armed: the press is the map's, so it can still pan or pinch; a tap pings, in `tap`. Before any grab of a token.)
  if (ctl.pingArmed) return false;
  if (ctl.role === 'player' && ctl.measureArmed && e.button === 0) return startMeasure(ctl, place, gx, gy);
  if (ctl.role === 'player') return e.button === 0 && pressOwn(ctl, x, y, gx, gy, e);
  if (!ctl.on) return false;
  if (e.button === 2) return rightClick(ctl, place, gx, gy, x, y, e);
  if (e.button !== 0) return false;
  // (The second press of a double-click keeps hold of what the first let go; any other forgets it.)
  const let0 = ctl.letGo;
  const second = !!let0 && !let0.twice && performance.now() - let0.t < 600 && Math.hypot(e.clientX - let0.x, e.clientY - let0.y) < (e.pointerType === 'mouse' ? 6 : 30);
  if (second) let0.twice = true;
  else ctl.letGo = null;
  // A PC's pin (zoomed out), or a party's: its PCs.
  const pin = ctl.tool === 'select' || ctl.tool === 'token' ? ctl.layer.pinAt(x, y) : null;
  if (pin) return pressPin(ctl, pin.ids, pin.entrance, gx, gy, x, y, e);
  // The Tokens tool picks up a token it is pressed on (as Select does); open ground places one.
  const pick = ctl.tool === 'token' ? tokenAt(ctl, x, y) : null;
  switch (pick ? 'select' : ctl.tool) {
    case 'select': {
      // A token first (one may stand by a door), then a door.
      const hit = pick ?? tokenAt(ctl, x, y);
      if (hit) {
        const id = hit.t.id;
        // Shift-click: add to or take from the selection.
        if (e.shiftKey) {
          if (ctl.selection.has(id)) ctl.selection.delete(id);
          else ctl.selection.add(id);
          ctl.press = { kind: 'none', x: gx, y: gy };
          ctl.onChange();
          return true;
        }
        // (Already selected, with no menu open: a click opens the menu; the first click only selects.
        // The menu shut by this very press, a press outside it, counts as open: that click only closes it.)
        const noMenu = !ctl.menuCam && performance.now() - ctl.menuShut > 100;
        const again = ctl.selection.has(id) && noMenu ? { id, cx: e.clientX, cy: e.clientY, moved: false } : undefined;
        if (!ctl.selection.has(id)) {
          ctl.selection.clear();
          ctl.selection.add(id);
        }
        // Drag every selected token in view together.
        const group = ctl.tokensInView()
          .filter((s) => ctl.selection.has(s.t.id) && s.where !== 'entrance')
          .map((s) => {
            const [wx, wy] = s.place.toWorld(s.t.x, s.t.y);
            return { id: s.t.id, dx: wx - x, dy: wy - y, from: [s.t.x, s.t.y] as [number, number] };
          });
        ctl.dragging.clear();
        for (const g of group) ctl.dragging.add(g.id);
        ctl.press = { kind: 'token', x: gx, y: gy, group, again };
        if (e.pointerType !== 'mouse') startHold(ctl, id, e, group);
        ctl.onChange();
        return true;
      }
      if (e.pointerType !== 'mouse') startCtxHold(ctl, place, gx, gy, x, y, e);
      const door = grids.doorAt(ctl, place, gx, gy);
      if (door) {
        const d = door.sec.it.levels[door.sec.level].doors[door.k];
        ctl.press = { kind: 'door', x: gx, y: gy, door: { k: door.k, loc: door.sec.doorLoc, lock: d.lock ?? 0, secret: d.kind === 'secret' } };
        return true;
      }
      // (On the surface: a castle's drawbridge, its deck or its gate.)
      const bridge = place.loc === 'surface' ? ctl.view.battle?.bridgeAt(Math.floor(gx), Math.floor(gy)) : null;
      if (bridge) {
        ctl.press = { kind: 'door', x: gx, y: gy, door: { k: -1, loc: 'surface', lock: 0, secret: false, bridge } };
        return true;
      }
      // Shift-drag on open ground: a selection box.
      if (e.shiftKey) {
        ctl.press = { kind: 'box', x: gx, y: gy, wx: x, wy: y };
        ctl.box = [x, y, x, y];
        return true;
      }
      if (ctl.selection.size) {
        ctl.letGo = { ids: [...ctl.selection], x: e.clientX, y: e.clientY, t: performance.now(), twice: false };
        ctl.select(null);
      }
      return false;
    }
    case 'token':
      ctl.press = { kind: 'place', x: gx, y: gy };
      return true;
    case 'measure': {
      return startMeasure(ctl, place, gx, gy);
    }
    case 'shape':
      ctl.draftShape = { id: newId(), loc: place.loc, kind: ctl.shapeKind, x: Math.round(gx), y: Math.round(gy), dx: 0, dy: 0, color: ctl.shapeColor };
      ctl.press = { kind: 'shape', x: gx, y: gy };
      return true;
    case 'hex': {
      // (The overland hexes: on the surface only.)
      if (place.loc !== 'surface') return false;
      ctl.hexStroke = { reveal: ctl.hexReveal !== e.shiftKey, keys: new Set() };
      ctl.press = { kind: 'hex', x: gx, y: gy, wx: x, wy: y };
      hexfog.paintHexes(ctl, x, y, x, y);
      return true;
    }
    case 'fog': {
      const reveal = ctl.fogReveal !== e.shiftKey;
      hexfog.fogOnAtStroke(ctl, place.loc);
      if (ctl.fogRooms && (place.it || place.sewers)) {
        hexfog.fogRoom(ctl, place, gx, gy, reveal);
        ctl.onToolUsed('fog');
        return true;
      }
      ctl.press = { kind: 'fog', x: gx, y: gy, pts: [gx, gy] };
      ctl.dispatch({ t: 'fog', loc: place.loc, reveal, pts: [gx, gy], r: ctl.fogRadius });
      return true;
    }
  }
}

/** A press on a pin: its PCs selected (shift: added, or taken away if all were) and, unless
 * they are all inside somewhere, dragged with the rest of the selection in view (formation
 * kept; `drop` lands each). Held with a finger or pen: their menu, at the pin. */
export function pressPin(ctl: PlayController, ids: string[], inside: boolean, gx: number, gy: number, x: number, y: number, e: PointerEvent): boolean {
  const all = ids.every((id) => ctl.selection.has(id));
  if (e.shiftKey) {
    for (const id of ids) {
      if (all) ctl.selection.delete(id);
      else ctl.selection.add(id);
    }
    ctl.press = { kind: 'none', x: gx, y: gy };
    ctl.onChange();
    return true;
  }
  if (!all) {
    ctl.selection.clear();
    for (const id of ids) ctl.selection.add(id);
  }
  const group = inside
    ? []
    : ctl.tokensInView()
        .filter((s) => ctl.selection.has(s.t.id) && s.where !== 'entrance')
        .map((s) => {
          const [wx, wy] = s.place.toWorld(s.t.x, s.t.y);
          return { id: s.t.id, dx: wx - x, dy: wy - y, from: [s.t.x, s.t.y] as [number, number] };
        });
  ctl.dragging.clear();
  for (const g of group) ctl.dragging.add(g.id);
  ctl.press = group.length ? { kind: 'token', x: gx, y: gy, group, pin: true, fold: { cx: e.clientX, cy: e.clientY, on: false } } : { kind: 'none', x: gx, y: gy };
  if (e.pointerType !== 'mouse') startHold(ctl, ids[0], e, group);
  ctl.onChange();
  return true;
}

/** Touch or pen pressed on a token (the press just set): its menu after half a second held still. */
export function startHold(ctl: PlayController, id: string, e: PointerEvent, group: { id: string }[]) {
  endHold(ctl);
  const press = ctl.press;
  if (!press) return;
  const at = group.flatMap((g) => {
    const t = ctl.state.tokens[g.id];
    return t ? [{ id: g.id, x: t.x, y: t.y }] : [];
  });
  const cam = ctl.view.cam;
  ctl.hold = { timer: setTimeout(() => holdDone(ctl), 500), press, id, x: e.clientX, y: e.clientY, cam: [cam.cx, cam.cy, cam.zoom], at };
}

/** Touch or pen pressed on open ground, a door or a shape: after half a second held still (the
 * camera too), the right-button action there. The press is spent if it did something. */
export function startCtxHold(ctl: PlayController, place: Place, gx: number, gy: number, wx: number, wy: number, e: PointerEvent) {
  endHold(ctl);
  const cam = ctl.view.cam;
  const at = [cam.cx, cam.cy, cam.zoom];
  const stop = () => endHold(ctl);
  const timer = setTimeout(() => {
    endHold(ctl);
    if (!ctl.on || !ctl.press || ctl.place !== place) return;
    if (Math.abs(cam.cx - at[0]) * cam.ppf > 1 || Math.abs(cam.cy - at[1]) * cam.ppf > 1 || Math.abs(cam.zoom - at[2]) > 0.0072) return;
    if (rightClick(ctl, place, gx, gy, wx, wy, e) && ctl.press) ctl.press = { kind: 'none', x: gx, y: gy };
  }, 500);
  window.addEventListener('pointerup', stop, { once: true });
  window.addEventListener('pointercancel', stop, { once: true });
  ctl.ctxHold = { timer, stop, x: e.clientX, y: e.clientY };
}

/** The hold is let go of (the press moved, ended or was cancelled). */
export function endHold(ctl: PlayController) {
  if (ctl.ctxHold) {
    clearTimeout(ctl.ctxHold.timer);
    window.removeEventListener('pointerup', ctl.ctxHold.stop);
    window.removeEventListener('pointercancel', ctl.ctxHold.stop);
    ctl.ctxHold = null;
  }
  if (!ctl.hold) return;
  clearTimeout(ctl.hold.timer);
  ctl.hold = null;
}

/** Held long enough: the press is spent (its `up` does nothing) and the menu opens. (A second
 * finger panning or pinching the map meanwhile leaves it a drag; a zoom still easing out by a
 * hair doesn't.) */
export function holdDone(ctl: PlayController) {
  const h = ctl.hold;
  ctl.hold = null;
  const p = ctl.press;
  if (!h || !p || p !== h.press || !ctl.on) return;
  const cam = ctl.view.cam;
  // (Moved by more than a pixel on screen, or zoomed by more than half a percent.)
  if (Math.abs(cam.cx - h.cam[0]) * cam.ppf > 1 || Math.abs(cam.cy - h.cam[1]) * cam.ppf > 1 || Math.abs(cam.zoom - h.cam[2]) > 0.0072) return;
  // (The tokens don't follow the finger while it is held: any that moved anyway go back, for the players too.)
  for (const s of h.at) {
    const t = ctl.state.tokens[s.id];
    if (!t || (t.x === s.x && t.y === s.y)) continue;
    t.x = s.x;
    t.y = s.y;
    ctl.channel.send({ t: 'op', op: { t: 'token', token: { ...t } } });
  }
  ctl.dragging.clear();
  ctl.press = { kind: 'none', x: p.x, y: p.y };
  ctl.visionDirty = true;
  ctl.openTokenMenu({ id: h.id, x: h.x, y: h.y });
}

/** Players' window: whether it can move a token: over a room, one the DM gave its seat; in this
 * browser (the local window, no seat), any PC. Never a hidden one. */
export function canMove(ctl: PlayController, t: Token): boolean {
  if (ctl.role !== 'player' || t.hidden) return false;
  const seat = ctl.channel.seat;
  if (seat) return t.owner === seat;
  return ctl.channel instanceof PlayChannel && t.kind === 'character' && roleOf(t) === 'pc';
}

/** Players' window: a press on a token it may move picks it up (it moves as the DM's do). */
export function pressOwn(ctl: PlayController, x: number, y: number, gx: number, gy: number, e: PointerEvent): boolean {
  // (No grab without a live link: a kicked seat's window has none.)
  const hit = ctl.channel.open ? tokenAt(ctl, x, y) : null;
  if (!hit || hit.where !== 'here' || !canMove(ctl, hit.t)) return false;
  const [wx, wy] = hit.place.toWorld(hit.t.x, hit.t.y);
  ctl.selection.clear();
  ctl.selection.add(hit.t.id);
  ctl.dragging.clear();
  ctl.dragging.add(hit.t.id);
  ctl.owned = { ...hit.t };
  // (Its pin, zoomed out: folds when dragged, as the DM's do.)
  const fold = ctl.layer.isPin(hit.t.id) ? { cx: e.clientX, cy: e.clientY, on: false } : undefined;
  ctl.press = { kind: 'token', x: gx, y: gy, group: [{ id: hit.t.id, dx: wx - x, dy: wy - y }], fold };
  ctl.onChange();
  return true;
}

/** Players' window: a grab in progress ends and the token goes back (the link is gone: the seat was kicked or the server is away). */
export function cancelOwn(ctl: PlayController): boolean {
  if (ctl.role !== 'player' || !ctl.owned || ctl.channel.open) return false;
  const t = ctl.state.tokens[ctl.owned.id];
  if (t) [t.x, t.y] = [ctl.owned.x, ctl.owned.y];
  ctl.owned = null;
  ctl.press = null;
  ctl.dragging.clear();
  ctl.visionDirty = true;
  ctl.onChange();
  return true;
}

/** A tap or click the map kept as its own: with a ping armed, a ping there (then disarmed). */
export function tap(ctl: PlayController, x: number, y: number, e: PointerEvent): boolean {
  const place = ctl.place;
  if (!ctl.pingArmed || e.button !== 0 || !place) return false;
  const [gx, gy] = place.toGrid(x, y);
  ping(ctl, place.loc, gx, gy);
  ctl.armPing(false);
  return true;
}

export function startMeasure(ctl: PlayController, place: Place, gx: number, gy: number): boolean {
  // Zoomed out (squares a few pixels wide or less), a straight line between points.
  const free = 5 * ctl.view.cam.ppf < 4;
  const sq: [number, number] = free ? [gx, gy] : [Math.floor(gx), Math.floor(gy)];
  if (ctl.rulerTimer) clearTimeout(ctl.rulerTimer);
  ctl.peerRuler = false;
  ctl.ruler = { loc: place.loc, a: sq, b: sq, free };
  ctl.press = { kind: 'measure', x: gx, y: gy };
  sendRuler(ctl, true);
  return true;
}

/** Players' window: arm the ruler for the presses that follow (false: off). */
export function armMeasure(ctl: PlayController, on: boolean) {
  if (ctl.measureArmed === on) return;
  ctl.measureArmed = on;
  if (on) ctl.pingArmed = false;
  ctl.onChange();
}

/** Players' window: arm a ping for the next tap or click (false: disarm). */
export function armPing(ctl: PlayController, on: boolean) {
  if (ctl.pingArmed === on) return;
  ctl.pingArmed = on;
  if (on) ctl.measureArmed = false;
  ctl.onChange();
}

export function move(ctl: PlayController, x: number, y: number, e: PointerEvent) {
  const place = ctl.place;
  const p = ctl.press;
  if (ctl.hold && Math.hypot(e.clientX - ctl.hold.x, e.clientY - ctl.hold.y) > 8) endHold(ctl);
  if (ctl.ctxHold && Math.hypot(e.clientX - ctl.ctxHold.x, e.clientY - ctl.ctxHold.y) > 8) endHold(ctl);
  if (p?.again && Math.hypot(e.clientX - p.again.cx, e.clientY - p.again.cy) > 6) p.again.moved = true;
  if (!place || !p) return;
  if (cancelOwn(ctl)) return;
  const [gx, gy] = place.toGrid(x, y);
  if (p.kind === 'token' && p.group) {
    // (Held still for the menu: the tokens stay put until the finger moves away.)
    if (ctl.hold) return;
    // A pin stays put through a click's wobble; dragged further it folds: its PCs move up to the
    // disc's middle (each pin's by the same step, so nothing jumps on screen).
    const f = p.fold;
    if (f && !f.on) {
      if (Math.hypot(e.clientX - f.cx, e.clientY - f.cy) <= 6) return;
      f.on = true;
      const lift = ctl.layer.pinLift();
      for (const g of p.group) if (ctl.layer.isPin(g.id)) g.dy -= lift;
    }
    // Live, for the DM (each in its own grid); the players see them move a few times a second.
    const now = performance.now();
    const send = now - ctl.lastDragSend > 120;
    if (send) ctl.lastDragSend = now;
    for (const g of p.group) {
      const t = ctl.state.tokens[g.id];
      const tp = t && ctl.placeOf(t.loc);
      if (!t || !tp) continue;
      [t.x, t.y] = tp.toGrid(x + g.dx, y + g.dy);
      if (send) ctl.channel.send({ t: 'op', op: { t: 'token', token: { ...t } } });
    }
    ctl.visionDirty = true;
  } else if (p.kind === 'box') {
    ctl.box = [p.wx!, p.wy!, x, y];
  } else if (p.kind === 'measure' && ctl.ruler) {
    const b: [number, number] = ctl.ruler.free ? [gx, gy] : [Math.floor(gx), Math.floor(gy)];
    if (b[0] !== ctl.ruler.b[0] || b[1] !== ctl.ruler.b[1]) {
      ctl.ruler = { ...ctl.ruler, b };
      sendRuler(ctl, false);
    }
  } else if (p.kind === 'shape' && ctl.draftShape) {
    ctl.draftShape = aim(ctl.draftShape, gx, gy);
  } else if (p.kind === 'hex') {
    hexfog.paintHexes(ctl, p.wx!, p.wy!, x, y);
    [p.wx, p.wy] = [x, y];
  } else if (p.kind === 'fog') {
    const pts = p.pts!;
    const [lx, ly] = [pts[pts.length - 2], pts[pts.length - 1]];
    const step = Math.max(0.5, ctl.fogRadius / 2);
    const d = Math.hypot(gx - lx, gy - ly);
    if (d < step) return;
    const add: number[] = [];
    for (let k = 1; k <= Math.ceil(d / step); k++) {
      const f = Math.min(1, (k * step) / d);
      add.push(lx + (gx - lx) * f, ly + (gy - ly) * f);
    }
    pts.push(...add);
    ctl.dispatch({ t: 'fog', loc: place.loc, reveal: ctl.fogReveal !== e.shiftKey, pts: add, r: ctl.fogRadius });
    ctl.brush = { x: gx, y: gy, r: ctl.fogRadius, reveal: ctl.fogReveal !== e.shiftKey };
  }
}

export function up(ctl: PlayController, x: number, y: number, e?: PointerEvent) {
  const place = ctl.place;
  const p = ctl.press;
  ctl.press = null;
  endHold(ctl);
  if (!place || !p) return;
  if (cancelOwn(ctl)) return;
  const [gx, gy] = place.toGrid(x, y);
  const still = Math.hypot(gx - p.x, gy - p.y) < 0.6;
  // (A press that does nothing, a drag with the Tokens tool, isn't a use.)
  if (p.kind !== 'ping' && p.kind !== 'none' && (p.kind !== 'place' || still)) ctl.onToolUsed(p.kind === 'token' || p.kind === 'door' || p.kind === 'box' ? 'select' : p.kind === 'place' ? 'token' : p.kind);
  switch (p.kind) {
    case 'ping':
      if (still) ping(ctl, place.loc, gx, gy);
      break;
    case 'door':
      if (still && p.door?.bridge) {
        // A drawbridge: raised (stored shut) or lowered (no state, or open).
        const st = ctl.state.doors[p.door.bridge] ?? {};
        ctl.dispatch({ t: 'door', key: p.door.bridge, state: { ...st, open: st.open === false } });
      } else if (still && p.door) {
        const st = ctl.door(p.door.loc, p.door.k);
        const key = `${p.door.loc}#${p.door.k}`;
        if (p.door.lock && !st.unlocked && !st.open) {
          // A locked door: the first click unlocks it (still shut), the next opens it. A secret one
          // is found first (right button).
          if (!p.door.secret || st.found) ctl.dispatch({ t: 'door', key, state: { ...st, unlocked: true } });
        } else ctl.dispatch({ t: 'door', key, state: { ...st, open: !st.open, found: st.found || !st.open } });
      }
      break;
    case 'token': {
      ctl.dragging.clear();
      const landed: string[] = [];
      for (const g of p.group ?? []) {
        const t = ctl.state.tokens[g.id];
        if (t) drop(ctl, t, place, !!p.pin);
        if (t && p.pin && !place.it && !place.sewers) landed.push(t.id);
      }
      if (landed.length) void clearOfBuildings(ctl, landed);
      // A click (no drag) on a token that was already selected: its menu, at the token.
      const a = p.again;
      if (a && !a.moved && still && (!e || Math.hypot(e.clientX - a.cx, e.clientY - a.cy) <= 6)) ctl.openTokenMenu({ id: a.id, x: a.cx, y: a.cy });
      break;
    }
    case 'box': {
      // Every token drawn inside it joins the selection.
      const [x0, y0, x1, y1] = ctl.box ?? [0, 0, 0, 0];
      ctl.box = null;
      for (const s of ctl.tokensInView()) {
        const [wx, wy] = s.at ?? s.place.toWorld(s.t.x, s.t.y);
        if (wx >= Math.min(x0, x1) && wx <= Math.max(x0, x1) && wy >= Math.min(y0, y1) && wy <= Math.max(y0, y1)) ctl.selection.add(s.t.id);
      }
      ctl.onChange();
      break;
    }
    case 'none':
      break;
    case 'place':
      if (still) ctl.addToken(...place.toWorld(gx, gy));
      break;
    case 'measure':
      // The ruler stays a moment, for the table to read (its last end sent, past the throttle).
      if (ctl.ruler) sendRuler(ctl, true);
      if (ctl.rulerTimer) clearTimeout(ctl.rulerTimer);
      ctl.rulerTimer = setTimeout(() => {
        ctl.ruler = null;
        sendRuler(ctl, true);
      }, 4000);
      break;
    case 'shape': {
      const d = ctl.draftShape;
      ctl.draftShape = null;
      if (d && Math.hypot(d.dx, d.dy) >= 1) ctl.dispatch({ t: 'shape', shape: d });
      break;
    }
    case 'fog':
      break;
    case 'hex':
      hexfog.endHexStroke(ctl);
      break;
  }
}

/**
 * A dragged token lands where it is dropped. Inside a building: on this level's floor it is
 * in, off it (from any floor) out on the street. Outside: on a building it goes in, onto the
 * ground floor (the DM sees a marker of it on the roof); a marker dragged off its building's
 * floor comes out (or into the building it lands on).
 */
export function drop(ctl: PlayController, t: Token, here: Place, pinned = false) {
  if (ctl.role === 'player') {
    // (A player's token stays where it is: it lands on its square, and the room says if that is allowed.)
    const [x, y] = snap(t.x, t.y, t.size);
    t.x = x;
    t.y = y;
    ctl.visionDirty = true;
    ctl.channel.send({ t: 'op', op: { t: 'token', token: { ...t } } });
    ctl.owned = null;
    ctl.droppedAt = { id: t.id, at: performance.now() };
    return;
  }
  const tp = ctl.placeOf(t.loc) ?? here;
  const [wx, wy] = tp.toWorld(t.x, t.y);
  const it = here.it;
  const out = () => {
    const [x, y] = snap(wx / 5, wy / 5, t.size);
    const outside: Token = { ...t, loc: 'surface', x, y };
    ctl.dispatch({ t: 'token', token: outside });
    return outside;
  };
  // A pin (zoomed out) lands on the ground where it is dropped.
  if (pinned && !it && !here.sewers) {
    out();
    return;
  }
  if (it && !isUnderground(it.id)) {
    const [gx, gy] = here.toGrid(wx, wy);
    if (onFloor(it, here.level, gx, gy)) {
      const [x, y] = snap(gx, gy, t.size);
      ctl.dispatch({ t: 'token', token: { ...t, loc: here.loc, x, y } });
    } else {
      out();
    }
    return;
  }
  if (!it && !here.sewers && tp.it && !isUnderground(tp.it.id)) {
    const [gx, gy] = tp.toGrid(wx, wy);
    if (onFloor(tp.it, tp.level, gx, gy)) {
      const [x, y] = snap(gx, gy, t.size);
      ctl.dispatch({ t: 'token', token: { ...t, x, y } });
    } else {
      void enterAt(ctl, out(), wx, wy);
    }
    return;
  }
  const [x, y] = snap(t.x, t.y, t.size);
  const landed = { ...t, x, y };
  ctl.dispatch({ t: 'token', token: landed });
  if (!it && !here.sewers && t.loc === 'surface') void enterAt(ctl, landed, wx, wy);
}

/**
 * Pins dropped on the surface land on open ground: any that came to rest inside a building's
 * footprint move straight out from its middle to the nearest square outside every building
 * (at most 40 squares), the others of the group by the same step so the formation holds.
 */
export async function clearOfBuildings(ctl: PlayController, ids: string[]) {
  const inBuilding = async (x: number, y: number) => {
    const h = await ctl.view.gen.query(x, y);
    return h?.kind === 'building' ? h : null;
  };
  // The step out from (x, y), in squares; null if none within 40 squares.
  const stepOut = async (x: number, y: number, hit: { x: number; y: number }): Promise<[number, number] | null> => {
    let [dx, dy] = [x - hit.x, y - hit.y];
    const len = Math.hypot(dx, dy) || 1;
    [dx, dy] = dx === 0 && dy === 0 ? [1, 0] : [dx / len, dy / len];
    for (let k = 1; k <= 40; k++) {
      if (!(await inBuilding(x + dx * 5 * k, y + dy * 5 * k))) return [dx * k, dy * k];
    }
    return null;
  };
  const at = ids.map((id) => ctl.state.tokens[id]).filter((t): t is Token => !!t && t.loc === 'surface');
  let group: [number, number] = [0, 0];
  for (const t of at) {
    const h = await inBuilding(t.x * 5, t.y * 5);
    if (h) {
      group = (await stepOut(t.x * 5, t.y * 5, h)) ?? group;
      break;
    }
  }
  for (const t of at) {
    let [dx, dy] = group;
    let h = await inBuilding((t.x + dx) * 5, (t.y + dy) * 5);
    if (h) {
      const s = await stepOut((t.x + dx) * 5, (t.y + dy) * 5, h);
      if (s) [dx, dy] = [dx + s[0], dy + s[1]];
    }
    if (!dx && !dy) continue;
    const now = ctl.state.tokens[t.id];
    // Moved again (or removed) meanwhile: leave it.
    if (!now || now.loc !== 'surface' || now.x !== t.x || now.y !== t.y) continue;
    const [x, y] = snap(t.x + dx, t.y + dy, t.size);
    ctl.dispatch({ t: 'token', token: { ...now, x, y } });
  }
}

/** A token dropped on a building on the surface goes inside, if it can be entered. */
export async function enterAt(ctl: PlayController, t: Token, wx: number, wy: number) {
  const hit = await ctl.view.gen.query(wx, wy);
  if (hit?.kind !== 'building') return;
  const it = await grids.fetchInterior(ctl, hit.id);
  const now = ctl.state.tokens[t.id];
  // Moved again (or removed) meanwhile: leave it.
  if (!it || !now || now.loc !== t.loc || now.x !== t.x || now.y !== t.y) return;
  const level = it.entry_level;
  const [gx, gy] = interiorPlace(it, level, null).toGrid(wx, wy);
  const sq = onFloor(it, level, gx, gy) ? [gx, gy] : nearestFloor(it, level, gx, gy);
  if (!sq) return;
  const [x, y] = snap(sq[0], sq[1], t.size);
  ctl.dispatch({ t: 'token', token: { ...now, loc: locKey(it.id, level), x, y } });
}

/** Esc: undo the smallest thing in progress (a press, an armed ping or ruler, a half-made shape, the selection); false when none. */
export function escape(ctl: PlayController): boolean {
  if (ctl.press) {
    ctl.cancel();
    ctl.onChange();
    return true;
  }
  if (ctl.pingArmed || ctl.measureArmed) {
    ctl.armPing(false);
    ctl.armMeasure(false);
    return true;
  }
  if (ctl.ruler || ctl.draftShape) {
    if (ctl.rulerTimer) clearTimeout(ctl.rulerTimer);
    if (ctl.ruler) {
      ctl.ruler = null;
      sendRuler(ctl, true);
    }
    ctl.draftShape = null;
    ctl.onChange();
    return true;
  }
  if (ctl.selection.size) {
    ctl.selection.clear();
    ctl.onChange();
    return true;
  }
  return false;
}

export function cancel(ctl: PlayController) {
  endHold(ctl);
  // (Players' window: a drag cut short puts the token back where it stood, there and for the DM.)
  const o = ctl.role === 'player' ? ctl.owned : null;
  const back = o && ctl.state.tokens[o.id];
  if (o && back) {
    [back.x, back.y] = [o.x, o.y];
    ctl.dragging.delete(o.id);
    ctl.visionDirty = true;
    ctl.channel.send({ t: 'op', op: { t: 'token', token: { ...back } } });
    ctl.droppedAt = { id: o.id, at: performance.now() };
  }
  ctl.owned = null;
  // (The DM's drag cut short: every token back where it was pressed, saved and sent.)
  for (const g of ctl.press?.group ?? []) {
    const t = ctl.state.tokens[g.id];
    if (t && g.from && (t.x !== g.from[0] || t.y !== g.from[1])) ctl.dispatch({ t: 'token', token: { ...t, x: g.from[0], y: g.from[1] } });
  }
  if (ctl.press?.kind === 'measure') {
    if (ctl.rulerTimer) clearTimeout(ctl.rulerTimer);
    ctl.ruler = null;
    sendRuler(ctl, true);
  }
  ctl.press = null;
  ctl.dragging.clear();
  ctl.box = null;
  ctl.draftShape = null;
  if (ctl.hexStroke) {
    ctl.hexStroke = null;
    hexfog.showHexes(ctl);
  }
}

export function leave(ctl: PlayController) {
  ctl.pointer = null;
}

export function hover(ctl: PlayController, x: number, y: number) {
  ctl.pointer = [x, y];
  const place = ctl.place;
  if (!place || ctl.role !== 'dm' || !ctl.on || ctl.tool !== 'fog' || (ctl.fogRooms && (place.it || place.sewers))) {
    ctl.brush = null;
    return;
  }
  const [gx, gy] = place.toGrid(x, y);
  ctl.brush = { x: gx, y: gy, r: ctl.fogRadius, reveal: ctl.fogReveal };
}

/** Right button: a token's menu, a secret door or hidden hazard found (or not), a shape taken away. */
export function rightClick(ctl: PlayController, place: Place, gx: number, gy: number, wx: number, wy: number, e: PointerEvent): boolean {
  // (A party's pin, or several tokens' pin inside a building: the menu is for those tokens.)
  const pin = ctl.layer.pinAt(wx, wy);
  if (pin && pin.ids.length > 1) {
    if (!pin.ids.every((id) => ctl.selection.has(id))) {
      ctl.selection.clear();
      for (const id of pin.ids) ctl.selection.add(id);
      ctl.onChange();
    }
    ctl.openTokenMenu({ id: pin.ids[0], x: e.clientX, y: e.clientY });
    return true;
  }
  const hit = tokenAt(ctl, wx, wy);
  if (hit) {
    // On a token of the selection: the menu is for all of them; else just this one.
    if (!ctl.selection.has(hit.t.id)) ctl.select(hit.t.id);
    ctl.openTokenMenu({ id: hit.t.id, x: e.clientX, y: e.clientY });
    return true;
  }
  const door = grids.doorAt(ctl, place, gx, gy);
  const dd = door ? door.sec.it.levels[door.sec.level].doors[door.k] : null;
  if (door && dd?.lock) {
    // An unlocked, shut door locks again (a secret one once found; right click again hides it).
    const st = ctl.door(door.sec.doorLoc, door.k);
    if (st.unlocked && !st.open && (dd.kind !== 'secret' || st.found)) {
      ctl.dispatch({ t: 'door', key: `${door.sec.doorLoc}#${door.k}`, state: { ...st, unlocked: false } });
      return true;
    }
  }
  // On the surface by a secret site's mouth: the players learn of it (or forget it again).
  if (!place.it && !place.sewers) {
    const near = ctl.secretSites().find((f) => Math.hypot(f.x - wx, f.y - wy) <= 20);
    if (near?.site) {
      ctl.revealSecret(near.site, !fallCaveFound(ctl.state, near.site));
      return true;
    }
  }
  if (door && dd?.kind === 'secret') {
    const st = ctl.door(door.sec.doorLoc, door.k);
    ctl.dispatch({ t: 'door', key: `${door.sec.doorLoc}#${door.k}`, state: { ...st, found: !st.found, open: st.found ? false : st.open } });
    return true;
  }
  // On a hidden hazard (a trap, a sinkhole): the players see it (or not again).
  const hazard = hidden.hazardAt(ctl, place, gx, gy, wx, wy);
  if (hazard) {
    ctl.revealHazard(hazard, !ctl.state.doors[hazard]?.found);
    return true;
  }
  const shape = Object.values(ctl.state.shapes)
    .filter((s) => s.loc === place.loc)
    .reverse()
    .find((s) => shapeHas(s, gx, gy));
  if (shape) {
    ctl.dispatch({ t: 'unshape', id: shape.id });
    return true;
  }
  return false;
}

export function ping(ctl: PlayController, loc: string, x: number, y: number) {
  ctl.pings.push({ loc, x, y, t: performance.now(), color: ctl.role === 'dm' ? PING_DM : PING_PLAYER });
  ctl.channel.send({ t: 'ping', loc, x, y });
}

export function sendRuler(ctl: PlayController, force: boolean) {
  const now = performance.now();
  if (!force && now - ctl.lastRulerSend < 60) return;
  ctl.lastRulerSend = now;
  ctl.channel.send({ t: 'ruler', ruler: ctl.ruler });
}

/** The token under a world point that can be picked up: here, outside the building in
 * view, or (the DM's markers on the street) inside a building. */
export function tokenAt(ctl: PlayController, wx: number, wy: number): ShownToken | null {
  // A PC's pin zoomed out: by its size on screen.
  const pin = ctl.layer.pinAt(wx, wy);
  if (pin?.ids.length === 1) {
    const s = ctl.tokensInView().find((s) => s.t.id === pin.ids[0]);
    if (s) return s;
  }
  let best: ShownToken | null = null;
  let bestD = Infinity;
  for (const s of ctl.tokensInView()) {
    const [gx, gy] = s.place.toGrid(wx, wy);
    const d = Math.hypot(s.t.x - gx, s.t.y - gy);
    // Here first, at the same distance (then those outside, then markers of those inside).
    const rank = d + (s.where === 'here' ? 0 : s.where === 'outside' ? 0.01 : 0.02);
    if (d <= Math.max(0.5, s.t.size / 2) && rank < bestD) [best, bestD] = [s, rank];
  }
  return best;
}
