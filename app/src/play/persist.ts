import type { PlayController } from './controller';
import type { Msg } from './channel';
import { loadSession, saveSession } from './session';

export function snapshot(ctl: PlayController, remoteOnly = false) {
  if (ctl.role !== 'dm' || !ctl.world) return;
  const cam = ctl.view.cam;
  const [x0, y0, x1, y1] = cam.viewRect();
  ctl.sentPlaces = ctl.view.places;
  const send = (m: Msg) => ctl.channel.send(m, remoteOnly);
  send({
    t: 'snapshot',
    world: ctl.world,
    state: ctl.state,
    scene: ctl.scene,
    camera: { cx: cam.cx, cy: cam.cy, w: x1 - x0, h: y1 - y0, follow: ctl.follow, lock: ctl.lock, target: ctl.followTarget },
    vision: ctl.vision,
    visions: Object.fromEntries([...[...ctl.otherVisions].map(([loc, o]) => [loc, o.vision] as const), ...(ctl.vision ? [[ctl.vision.loc, ctl.vision] as const] : [])]),
    on: ctl.on,
    places: ctl.view.places,
    hash: ctl.worldHash || undefined,
  });
}

export function fogKeys(ctl: PlayController): string[] {
  return Object.entries(ctl.state.fog).flatMap(([loc, chunks]) => Object.keys(chunks).map((k) => `${loc}|${k}`));
}

export function scheduleSave(ctl: PlayController) {
  if (ctl.role !== 'dm' || !ctl.worldHash) return;
  if (ctl.saveTimer) clearTimeout(ctl.saveTimer);
  ctl.saveTimer = setTimeout(() => flushSave(ctl), 700);
  ctl.onTable();
}

export function flushSave(ctl: PlayController): Promise<void> {
  if (!ctl.saveTimer) return Promise.resolve();
  clearTimeout(ctl.saveTimer);
  ctl.saveTimer = null;
  return saveSession(ctl.worldHash, ctl.state).then((err) => {
    if (err && !ctl.saveWarned) {
      ctl.saveWarned = true;
      ctl.notify(`This session isn't being saved: ${err}`);
    }
  });
}

/** DM: take this world's table lock (one GM window per world; `steal`: from the window holding it). False if another has it. */
export async function claimTable(ctl: PlayController, steal = false, hash = ctl.worldHash): Promise<boolean> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (ctl.role !== 'dm' || !hash || !locks) return true;
  if (ctl.lockHash === hash) return true;
  ctl.releaseTable();
  // (A stolen-from window says so on this channel once its save has landed.)
  const bc = steal && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('worldspring-gm-saved:' + hash) : null;
  const saved = bc ? new Promise<void>((r) => (bc.onmessage = () => r())) : null;
  const got = await new Promise<boolean>((res) => {
    let held = false;
    locks
      .request('worldspring-gm:' + hash, steal ? { steal: true } : { ifAvailable: true }, (lock) => {
        if (!lock) return void res(false);
        held = true;
        ctl.lockHash = hash;
        res(true);
        return new Promise<void>((rel) => (ctl.lockRelease = rel));
      })
      .catch(() => {
        // (Stolen: what this window had is saved, then it stands down.)
        if (!held || ctl.lockHash !== hash) return;
        ctl.lockHash = '';
        ctl.lockRelease = null;
        void flushSave(ctl).then(() => {
          if (typeof BroadcastChannel === 'undefined') return;
          const out = new BroadcastChannel('worldspring-gm-saved:' + hash);
          out.postMessage(1);
          out.close();
        });
        ctl.onTableLost();
      });
  });
  // (The window that had it saves as it stands down: the table is read after.)
  if (got && steal) {
    await Promise.race([saved, new Promise((r) => setTimeout(r, 1500))]);
    bc?.close();
    if (ctl.worldHash === hash) ctl.replaceTable(await loadSession(hash));
  }
  bc?.close(); // (closing twice is harmless)
  return got;
}

/** DM: let the table lock go (play stopped, or another world). */
export function releaseTable(ctl: PlayController) {
  ctl.lockRelease?.();
  ctl.lockRelease = null;
  ctl.lockHash = '';
}

/** Save now if a save is waiting (the page is going away or hidden). */
export function flushNow(ctl: PlayController) {
  flushSave(ctl);
}

// ---------------------------------------------------------------------------------------
// Pointer input (the map hands it over first while play mode is on).

/** Wipe the table (tokens, fog, doors, hexes, shapes); Undo puts the whole state back as it was
 * (the players' windows and the room take it as a snapshot). */
export function resetSession(ctl: PlayController) {
  const was = structuredClone(ctl.state);
  ctl.dispatch({ t: 'reset' });
  ctl.onUndoable('Session cleared', () => {
    if (ctl.role !== 'dm' || !ctl.worldHash) return;
    const names = JSON.stringify(ctl.state.roomNames ?? null) !== JSON.stringify(was.roomNames ?? null);
    ctl.replaceTable(structuredClone(was));
    if (names && ctl.view.interiorStyle.player) ctl.view.redrawInterior();
  });
}
