import type { PlayController } from './controller';
import { SECTION_N } from '../render/Sewers';
import type { CameraMsg, Scene } from './channel';
import { followed, parseLoc, type Op, roleOf, type Token } from './state';

/** Players: go into the site held back once it may be entered (the features arrived and it is no
 * secret one, or the DM revealed it), if the DM is still there and the view still follows the DM. */
export function releaseHeldScene(ctl: PlayController) {
  const sc = ctl.heldScene;
  if (!sc || sc.interior === null || ctl.secretSite(sc.interior)) return;
  ctl.heldScene = null;
  if (sc === ctl.dmScene && !ctl.followTarget) void applyScene(ctl, sc);
}

/** Go where the DM is: out to the surface, or into the same building or site and level. */
export async function applyScene(ctl: PlayController, sc: Scene) {
  ctl.sceneApplied = sc;
  const seq = ++ctl.sceneSeq;
  const v = ctl.view;
  if (!v.geom) return;
  const cur = v.interior?.interior.id ?? null;
  if (sc.interior === null) {
    if (cur) v.exitBuilding();
    return;
  }
  // (Not into a secret site the players don't know yet: they wait on the surface, until it is
  // found or, before the world's features are here, until they are: `releaseHeldScene`.)
  ctl.heldScene = null;
  if (ctl.role === 'player' && ctl.secretSite(sc.interior)) {
    ctl.heldScene = sc;
    if (cur) v.exitBuilding();
    return;
  }
  if (cur !== sc.interior) {
    // Following the DM's camera: no framing flight of its own (nor down into the sewers).
    const ok = await v.enterBuilding(sc.interior, ctl.camTarget || ctl.followTarget ? { level: sc.level } : undefined, undefined, true);
    if (!ok || seq !== ctl.sceneSeq) return;
  }
  if (v.interior && v.interior.currentLevel !== sc.level) v.setInteriorLevel(sc.level);
}

/** Players' window: follow a token or the party (the first time: go there, about 40 px a
 * square for a token, the party's box fitted). */
export function followTo(ctl: PlayController, target: string) {
  ctl.camTarget = null;
  ctl.view.locked = false;
  ctl.view.zoomOnly = true;
  if (ctl.followTarget === target && ctl.aim) return;
  ctl.followTarget = target;
  ctl.aim = null;
  refollow(ctl);
}

/** Players' window: stop following (the view is the players' own again). */
export function unfollow(ctl: PlayController) {
  if (!ctl.followTarget) return;
  ctl.followTarget = null;
  ctl.aim = null;
  ctl.followedIds.clear();
  ctl.view.zoomOnly = false;
  // (A building being entered for the token: the DM's scene comes after it.)
  ctl.sceneSeq++;
}

/** Whether an op moves, shows, hides or removes what the players' view follows. */
export function touchesFollow(ctl: PlayController, op: Op): boolean {
  const target = ctl.followTarget;
  if (!target) return false;
  if (op.t === 'reset') return true;
  if (op.t !== 'token' && op.t !== 'untoken') return false;
  const id = op.t === 'token' ? op.token.id : op.id;
  if (target !== 'party') return id === target;
  const pc = (t: Token | undefined) => !!t && t.kind === 'character' && roleOf(t) === 'pc';
  return pc(ctl.state.tokens[id]) || (op.t === 'token' && pc(op.token));
}

/** Players' window: what it follows changed (or the mode did): where to aim the view. A
 * hidden or gone target isn't followed: the view stays where it is. */
export function refollow(ctl: PlayController) {
  const target = ctl.followTarget;
  if (!target) return;
  const f = followed(ctl.state, target, ctl.dmScene?.loc ?? 'surface');
  ctl.followedIds.clear();
  if (!f) return;
  for (const id of f.ids) ctl.followedIds.add(id);
  const cam = ctl.view.cam;
  const a = ctl.aim;
  if (!a) {
    ctl.aim = { loc: f.loc, ids: f.ids, cx: cam.cx, cy: cam.cy, zoom: target === 'party' ? null : Math.log2(40 / 5), fit: target === 'party', first: true, ready: false };
  } else {
    [a.loc, a.ids, a.ready] = [f.loc, f.ids, false];
  }
  aimAt(ctl);
}

/** Players' window: aim at the followed tokens once their location is in view (going there
 * first: building and level, site, sewers, or the surface). */
export function aimAt(ctl: PlayController) {
  const a = ctl.aim;
  const here = ctl.place;
  if (!a || !here) return;
  if (here.loc !== a.loc) {
    void goTo(ctl, a.loc);
    return;
  }
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const id of a.ids) {
    const t = ctl.state.tokens[id];
    if (!t || t.loc !== a.loc || t.hidden) continue;
    const [wx, wy] = here.toWorld(t.x, t.y);
    const r = Math.max(0.5, t.size) * 2.5;
    [x0, y0, x1, y1] = [Math.min(x0, wx - r), Math.min(y0, wy - r), Math.max(x1, wx + r), Math.max(y1, wy + r)];
  }
  if (x0 > x1) return;
  [a.cx, a.cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  if (a.fit) {
    // The party's box with about six squares round it, never closer than ~48 px a square;
    // after the first fit only zoomed out when they no longer fit (the players' zoom stays).
    const m = 2 * 6 * 5;
    const fit = Math.min(ctl.view.cam.fitZoom(x1 - x0 + m, y1 - y0 + m, 1), Math.log2(48 / 5));
    a.zoom = a.first || fit < ctl.view.cam.zoom - 0.01 ? fit : a.zoom;
  }
  a.first = false;
  a.ready = true;
}

/** Players' window, following: go to a location (its scene), then aim. */
export async function goTo(ctl: PlayController, loc: string) {
  if (ctl.going === loc) return;
  ctl.going = loc;
  try {
    const sc = await sceneOf(ctl, loc);
    if (sc && ctl.aim?.loc === loc) await applyScene(ctl, sc);
  } finally {
    if (ctl.going === loc) ctl.going = null;
  }
  if (ctl.aim?.loc === loc && ctl.place?.loc === loc) aimAt(ctl);
}

/** The scene that shows a location (the sewers: the section under `near`, else the followed token). */
export async function sceneOf(ctl: PlayController, loc: string, near?: Token): Promise<Scene | null> {
  if (loc === 'surface') return { interior: null, level: 0 };
  if (loc.startsWith('w:') && !loc.includes('@')) {
    const t = near ?? ctl.aim?.ids.map((id) => ctl.state.tokens[id]).find((t) => t?.loc === loc);
    if (!t) return null;
    const id = `${loc}:${Math.floor(t.x / SECTION_N)}:${Math.floor(t.y / SECTION_N)}`;
    const it = await ctl.view.gen.interior(id);
    return it ? { interior: id, level: it.entry_level } : null;
  }
  const { interior, level } = parseLoc(loc);
  return interior ? { interior, level } : null;
}

export function zoomFor(ctl: PlayController, c: CameraMsg): number {
  const cam = ctl.view.cam;
  return Math.log2(Math.min(cam.width / Math.max(1e-6, c.w), cam.height / Math.max(1e-6, c.h)));
}

export function jumpCamera(ctl: PlayController, c: CameraMsg) {
  ctl.view.cam.set({ cx: c.cx, cy: c.cy, zoom: zoomFor(ctl, c) });
}

export function flyCamera(ctl: PlayController, c: CameraMsg) {
  ctl.view.flyTo({ cx: c.cx, cy: c.cy, zoom: zoomFor(ctl, c) });
}

/** Ease toward the DM's view, or the followed tokens (a jump if it is far). */
export function followCamera(ctl: PlayController) {
  const a = ctl.followTarget ? ctl.aim : null;
  const c = a ? (a.ready ? a : null) : ctl.camTarget;
  if (!c) return;
  const cam = ctl.view.cam;
  const zoom = a ? (a.zoom ?? cam.zoom) : zoomFor(ctl, c as CameraMsg);
  // (Zoomed in or out to the aim: from then on the players' zoom is theirs.)
  if (a && a.zoom !== null && Math.abs(zoom - cam.zoom) < 0.002) a.zoom = null;
  const span = cam.width / cam.ppf;
  if (Math.abs(zoom - cam.zoom) > 3 || Math.hypot(c.cx - cam.cx, c.cy - cam.cy) > span * 3) {
    cam.set({ cx: c.cx, cy: c.cy, zoom });
    return;
  }
  // Close enough: settle exactly (a camera that never stops moving holds back detail).
  if (Math.abs(zoom - cam.zoom) < 0.002 && Math.hypot(c.cx - cam.cx, c.cy - cam.cy) * cam.ppf < 0.5) {
    if (cam.cx !== c.cx || cam.cy !== c.cy || cam.zoom !== zoom) cam.set({ cx: c.cx, cy: c.cy, zoom });
    return;
  }
  const k = 0.25;
  cam.set({ cx: cam.cx + (c.cx - cam.cx) * k, cy: cam.cy + (c.cy - cam.cy) * k, zoom: cam.zoom + (zoom - cam.zoom) * k });
}

/** The players' view goes to the DM's once (`follow` and `lock`: and keeps up with it). */
export function sendCamera(ctl: PlayController, force = false) {
  const cam = ctl.view.cam;
  const [x0, y0, x1, y1] = cam.viewRect();
  const camera: CameraMsg = { cx: cam.cx, cy: cam.cy, w: x1 - x0, h: y1 - y0, follow: ctl.follow, lock: ctl.lock, target: ctl.followTarget };
  const key = `${camera.cx.toFixed(1)},${camera.cy.toFixed(1)},${camera.w.toFixed(1)},${ctl.follow},${ctl.lock},${ctl.followTarget}`;
  if (!force && key === ctl.camKey) return;
  ctl.camKey = key;
  ctl.channel.send({ t: 'camera', camera });
}

export function setFollow(ctl: PlayController, follow: boolean, lock: boolean) {
  ctl.follow = follow || lock;
  ctl.lock = lock;
  ctl.followTarget = null;
  ctl.sendCamera(true);
  ctl.onChange();
}

/** The players' view follows a token or the party ('party') on its own (one message; their
 * window follows the token ops). Null: back to following the DM. */
export function setFollowTarget(ctl: PlayController, target: string | null) {
  if (!target) {
    ctl.setFollow(true, false);
    return;
  }
  ctl.follow = ctl.lock = false;
  ctl.followTarget = target;
  ctl.followDirty = true;
  ctl.sendCamera(true);
  ctl.onChange();
}

/** Players' window: out of the building, site or sewers open, back to the surface (not while held). */
export function leavePlace(ctl: PlayController) {
  if (ctl.held) return;
  // (An entry in flight is called off: `applyScene` and `findOwn` see another seq when it arrives.)
  ++ctl.sceneSeq;
  if (ctl.view.interior) ctl.view.exitBuilding();
  else ctl.leaveAsked = performance.now();
}

export function takeLeave(ctl: PlayController): boolean {
  const was = performance.now() - ctl.leaveAsked < 5000;
  ctl.leaveAsked = -1e9;
  return was;
}

/** Players' window: fly to the seat's next token on the place shown (the zoom kept, unless a
 * square is under 8 px: then about 40 px a square). With none there ('elsewhere': the player went
 * into a building, or onto another floor, its token didn't), first go where the next one is. */
export async function findOwn(ctl: PlayController) {
  const state = ctl.findState;
  if (state !== 'ok' && state !== 'elsewhere') return;
  const byId = (a: Token, b: Token) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  let here = ctl.place;
  if (!here) return;
  if (state === 'elsewhere') {
    const all = ctl.ownTokens().sort(byId);
    const t = all[ctl.findNext++ % all.length];
    const sc = await sceneOf(ctl, t.loc, t);
    // (Held meanwhile, or the place couldn't be opened: the GM's view or the map as it is wins.)
    if (!sc || ctl.camTarget || ctl.followTarget) return;
    await applyScene(ctl, sc);
    here = ctl.place;
    if (!here || here.loc !== t.loc) {
      // (A site not found yet is held back: nowhere to go. Else silent.)
      const secret = sc.interior !== null && ctl.secretSite(sc.interior);
      if (here && secret && !ctl.camTarget && !ctl.followTarget) ctl.notify('Your token is somewhere not yet found.');
      return;
    }
  }
  const loc = here.loc;
  const own = ctl.ownTokens().filter((t) => t.loc === loc).sort(byId);
  if (!own.length) return;
  const t = own[ctl.findNext++ % own.length];
  const [cx, cy] = here.toWorld(t.x, t.y);
  const cam = ctl.view.cam;
  ctl.view.flyTo({ cx, cy, zoom: 5 * cam.ppf < 8 ? Math.log2(40 / 5) : cam.zoom });
}

/** Player window: the DM's place pins on or off (pins show in the players' sight only). */
export function setDmPlaces(ctl: PlayController, on: boolean) {
  ctl.dmPlaces = on;
  ctl.view.setPlaces(on);
}
