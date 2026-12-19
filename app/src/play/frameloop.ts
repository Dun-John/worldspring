import type { PlayController } from './controller';
import { followed, revealsNew, settingsOf, sightOf, sightSquares, type Token } from './state';
import { computeVision, showNiches, type Eye } from './vision';
import { type Place, eyesOf, seesOrLights } from './place';
import * as grids from './grids';
import * as hidden from './hidden';
import * as scenes from './scenes';

export function frame(ctl: PlayController, now: number) {
  if (ctl.pings.length) ctl.pings = ctl.pings.filter((p) => now - p.t < 1700);
  if (ctl.menuCam) {
    const cam = ctl.view.cam;
    const [cx, cy, zoom] = ctl.menuCam;
    if (cam.cx !== cx || cam.cy !== cy || cam.zoom !== zoom) ctl.closeTokenMenu();
  }
  const place = ctl.place;
  const loc = place?.loc ?? '';
  if (ctl.role === 'dm') {
    if (loc !== ctl.lastLoc) {
      ctl.lastLoc = loc;
      // The selected tokens come along; any others are let go.
      const carried = ctl.prevPlace && place ? grids.carry(ctl, ctl.prevPlace, place) : 0;
      if (!carried) ctl.selection.clear();
      // (The place left keeps its vision with the others, if they still look there.)
      const v = ctl.vision;
      if (v && v.loc !== loc && othersSee(ctl, v.loc, loc)) {
        ctl.otherVisions.set(v.loc, { sig: ctl.visionSig, vision: v });
        ctl.vision = null;
      }
      ctl.visionDirty = ctl.followDirty = true;
      ctl.channel.send({ t: 'scene', scene: ctl.scene });
      ctl.onChange();
    }
    if (ctl.view.places !== ctl.sentPlaces) {
      ctl.sentPlaces = ctl.view.places;
      ctl.channel.send({ t: 'places', on: ctl.view.places });
    }
    if (ctl.on && (ctl.follow || ctl.lock) && now - ctl.camAt > 50) {
      ctl.camAt = now;
      ctl.sendCamera();
    }
    try {
      updateVision(ctl, now, place);
      updateFollowVision(ctl, now, place);
    } catch (err) {
      // (Not the render loop's end: said once, and the next frame goes on.)
      if (!ctl.visionFailed) console.error('vision failed', err);
      ctl.visionFailed = true;
    }
    // Where the sewers come up to the street, round the view (they are gone once left).
    if (place?.sewers && now - ctl.sewerExitsAt > 500) {
      ctl.sewerExitsAt = now;
      ctl.sewerExits = grids.exitsOfSewers(ctl, place.sewers);
    }
    ctl.prevPlace = place;
  } else {
    // Following: not there yet (the world or the building still loading): try again now and then.
    const a = ctl.followTarget ? ctl.aim : null;
    if (a && !a.ready && !ctl.going && now - ctl.aimTried > 400) {
      ctl.aimTried = now;
      scenes.aimAt(ctl);
    }
    scenes.followCamera(ctl);
    // (The window's bar: Find and Ping depend on the place shown, the seat and the DM's hold.)
    const b = ctl.barSig;
    const hold = ctl.camTarget ? (ctl.camTarget.lock ? 'lock' : 'follow') : '';
    const seat = ctl.channel.seat ?? null;
    const target = ctl.followTarget ?? null;
    if (b[0] !== loc || b[1] !== seat || b[2] !== hold || b[3] !== target) {
      [b[0], b[1], b[2], b[3]] = [loc, seat, hold, target];
      ctl.onChange();
    }
    const labels = ctl.view.labels;
    if (labels && labels.conceal !== ctl.concealFn) labels.conceal = ctl.concealFn;
  }
  hidden.syncSecretCaves(ctl);
  scenes.releaseHeldScene(ctl);
  ctl.layer.update(now);
  // (After the tokens are placed for this frame, so the button sits where they are drawn.)
  if (ctl.role === 'dm') updateAnchor(ctl, now);
}

/** DM: the "⋯" button's place, sent when it changes. Worked out again only when a token moved
 * on screen or the canvas did (every frame with a selection, this must cost next to nothing). */
export function updateAnchor(ctl: PlayController, now: number) {
  let show = false;
  if (ctl.on && ctl.selection.size) {
    const cam = ctl.view.cam;
    const c = ctl.anchorCam;
    if (cam.cx !== c[0] || cam.cy !== c[1] || cam.zoom !== c[2] || cam.turn !== c[3]) {
      c[0] = cam.cx;
      c[1] = cam.cy;
      c[2] = cam.zoom;
      c[3] = cam.turn;
      ctl.anchorMoved = now;
    }
    // (Shown once the map has settled for a moment and nothing presses on it.)
    show = now - ctl.anchorMoved >= 150 && !ctl.press && !ctl.dragging.size && !ctl.menuCam && !ctl.view.pointerDown;
  }
  let box: [number, number, number, number] | null = null;
  if (show) {
    const key = ctl.layer.drawKey;
    const rect = ctl.view.canvasRect;
    if (key === ctl.anchorKey && rect === ctl.anchorRect) return;
    ctl.anchorKey = key;
    ctl.anchorRect = rect;
    const b = ctl.layer.selectionBox(ctl.selection);
    // (Whole px: a token easing onto its square stops sending once it is there to the pixel.)
    if (b) box = [Math.round(b[0]), Math.round(b[1]), Math.round(b[2]), Math.round(b[3])];
  } else ctl.anchorKey = NaN;
  const a = ctl.anchorSent;
  if (a === box || (a && box && a[0] === box[0] && a[1] === box[1] && a[2] === box[2] && a[3] === box[3])) return;
  ctl.anchorSent = box;
  ctl.onTokenAnchor(box);
}

/** Work out what the characters see (when something that matters changed). */
export function updateVision(ctl: PlayController, now: number, place: Place | null) {
  if (!ctl.on || !place) return;
  const s = ctl.state;
  const settings = settingsOf(s, place.loc);
  const mode = sightOf(settings);
  if (!mode) {
    // (None here: the players drop this location's, and keep the others'.)
    if (ctl.vision) {
      const old = ctl.vision.loc;
      ctl.vision = null;
      ctl.channel.send({ t: 'vision', vision: null, loc: old });
    }
    return;
  }
  // On the surface, battlemap chunks arriving show more of what blocks sight (sight stops
  // where nothing is loaded; chunks dropped when zoomed out don't take sight away).
  const chunks = place.sewers ? place.sewers.loaded : place.it ? -1 : (ctl.view.battle?.stats.chunks ?? 0);
  if (chunks > ctl.visionChunks) ctl.visionDirty = true;
  ctl.visionChunks = chunks;
  if (!ctl.visionDirty || now - ctl.visionAt < (ctl.dragging.size ? 120 : 60)) return;
  ctl.visionAt = now;
  // (No grid yet: as `gridOf` gives none.)
  if (!place.it && !place.sewers && !ctl.view.battle) return;
  const radius = mode === 'radius';
  // (Hidden tokens' light and sight left out: the DM's view shows what the players get.)
  const here = Object.values(s.tokens).filter((t) => t.loc === place.loc && !t.hidden);
  const dark = settings.dark && !radius;
  const pick = here.find((t) => ctl.selection.has(t.id) && t.vision) ?? here.find((t) => t.vision);
  const toks = here.filter(seesOrLights);
  const chunkKey = place.sewers ? `s${place.sewers.loaded}.${geomId(ctl, place.sewers)}` : place.it ? `${geomId(ctl, place.it)}` : surfaceChunks(ctl, toks).join(':');
  const sig = sigOf(ctl, place.loc, mode, dark, chunkKey, toks, pick);
  // (Arrived where the other places' vision is current: that one, as it is.)
  const other = ctl.otherVisions.get(place.loc);
  if (other?.sig === sig) {
    ctl.visionDirty = false;
    ctl.otherVisions.delete(place.loc);
    ctl.vision = other.vision;
    ctl.visionSig = sig;
    ctl.channel.send({ t: 'vision', vision: ctl.vision });
    return;
  }
  const grid = ctl.gridOf(place);
  if (!grid) return;
  ctl.visionDirty = false;
  const eyes = eyesOf(here);
  const lights: Eye[] = radius ? [] : [...grids.lavaOf(ctl, place, eyes, dark), ...here.filter((t) => (t.light ?? 0) > 0).map((t) => ({ x: t.x, y: t.y, above: 5, range: t.light! }))];
  const v = computeVision(grid, eyes, lights, dark, pick ? [pick.x, pick.y] : undefined, radius);
  if (!radius && place.it && !place.sewers && v.w) showNiches(place.it.levels[place.level], place.it.nx, place.it.ny, v);
  ctl.vision = { loc: place.loc, x0: v.x0, y0: v.y0, w: v.w, h: v.h, bits: v.bits };
  ctl.visionSig = sig;
  ctl.channel.send({ t: 'vision', vision: ctl.vision });
  // What they have seen, they know: it stays clear (dimmed under fog) once out of sight.
  if (v.w && revealsNew(s, place.loc, v.x0, v.y0, v.w, v.h, v.bits)) {
    ctl.dispatch({ t: 'fogbits', loc: place.loc, reveal: true, x0: v.x0, y0: v.y0, w: v.w, h: v.h, bits: v.bits });
  }
}

/** A location's tokens a vision is worked out from (`seesOrLights`, not hidden). */
export function sightTokens(ctl: PlayController, loc: string): Token[] {
  return Object.values(ctl.state.tokens).filter((t) => t.loc === loc && !t.hidden && seesOrLights(t));
}

/** A number for this interior or sewer object, new when the place is rebuilt (an edited site). */
export function geomId(ctl: PlayController, o: object | null | undefined): number {
  if (!o) return 0;
  let n = ctl.geomIds.get(o);
  if (!n) ctl.geomIds.set(o, (n = ++ctl.geomSeq));
  return n;
}

export function sigOf(ctl: PlayController, loc: string, mode: string, dark: boolean, chunkKey: string, toks: Token[], ref: Token | undefined): string {
  const eyes = toks.map((t) => `${t.x},${t.y},${t.size},${t.vision ? 1 : 0},${t.sight ?? ''},${t.light ?? 0}`).join(';');
  return `${mode}|${dark}|${ctl.doorChanges.get(loc) ?? 0}|${chunkKey}|${ref ? `${ref.x},${ref.y}` : ''}|${eyes}`;
}

/** The battlemap chunks loaded where these surface tokens see (sight with lava's reach, as
 * `lavaOf`, and light; squares): how many, and the newest's `n`. */
export function surfaceChunks(ctl: PlayController, toks: Token[]): [number, number] {
  const b = ctl.view.battle;
  if (!b) return [0, 0];
  let [i0, j0, i1, j1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const t of toks) {
    const r = Math.max(t.kind === 'character' && t.vision ? sightSquares(t) + 16 : 0, t.light ?? 0) + t.size + 1;
    [i0, j0, i1, j1] = [Math.min(i0, t.x - r), Math.min(j0, t.y - r), Math.max(i1, t.x + r), Math.max(j1, t.y + r)];
  }
  return Number.isFinite(i0 + j0 + i1 + j1) ? b.chunksIn(i0, j0, i1, j1) : [0, 0];
}

/** DM: whether the players' view still needs `loc`'s vision with the DM in `here` (as
 * `updateFollowVision` picks them). */
export function othersSee(ctl: PlayController, loc: string, here: string): boolean {
  if (loc.startsWith('w:') || !sightOf(settingsOf(ctl.state, loc))) return false;
  if (followed(ctl.state, ctl.followTarget ?? 'party', here)?.loc === loc) return true;
  return Object.values(ctl.state.tokens).some((t) => t.loc === loc && t.kind === 'character' && t.vision && !t.hidden);
}

/**
 * What the characters see in other locations than the DM's: where the players' view follows a
 * token or the party, and where characters with sight stand (the party split, or the DM looking
 * elsewhere). Worked out again when their tokens, doors or settings changed, or more of the
 * surface's battlemap came in, as `updateVision` does, so the players' window has it. Where a
 * grid can't be built here (the sewers, the surface with no battlemap), the last stays.
 */
export function updateFollowVision(ctl: PlayController, now: number, place: Place | null) {
  if (!ctl.on || !place) return;
  const b = ctl.view.battle;
  const made = b?.made ?? 0;
  if (!ctl.followDirty && !(ctl.followSurface && (made !== ctl.followMade || b !== ctl.followBattle))) return;
  if (now - ctl.followVisionAt < 120) return;
  ctl.followVisionAt = now;
  const s = ctl.state;
  if (!ctl.followDirty && b === ctl.followBattle) {
    // (Only battlemap chunks came or went: looked at again if a new one is where the surface's
    // characters see; those panned past elsewhere, or dropped, change nothing.)
    ctl.followMade = made;
    if (surfaceChunks(ctl, sightTokens(ctl, 'surface'))[1] <= ctl.followNewest) return;
  }
  if (b !== ctl.followBattle) ctl.followNewest = 0;
  ctl.followMade = made;
  ctl.followBattle = b;
  ctl.followDirty = ctl.followSurface = false;
  const locs = new Set<string>();
  const f = followed(s, ctl.followTarget ?? 'party', place.loc);
  if (f) locs.add(f.loc);
  for (const t of Object.values(s.tokens)) if (t.kind === 'character' && t.vision && !t.hidden) locs.add(t.loc);
  locs.delete(place.loc);
  // (A location dropped: the players lose its sight too, unless it is the one `updateVision` covers.)
  const drop = (loc: string) => {
    ctl.otherVisions.delete(loc);
    if (loc !== place.loc) ctl.channel.send({ t: 'vision', vision: null, loc });
  };
  for (const loc of [...ctl.otherVisions.keys()]) if (!locs.has(loc)) drop(loc);
  for (const loc of locs) {
    // (Sight off there: what was sent stays in their window, unused; sent again once it is back on.)
    const settings = settingsOf(s, loc);
    const mode = sightOf(settings);
    if (!mode || loc.startsWith('w:')) {
      if (ctl.otherVisions.has(loc)) drop(loc);
      continue;
    }
    // (An interior still being fetched: looked at again once it is in, `fetchInterior`.)
    const tp = ctl.placeOf(loc);
    if (!tp) continue;
    const surface = loc === 'surface';
    const here = sightTokens(ctl, loc);
    let chunkKey = String(geomId(ctl, tp.sewers ?? tp.it));
    if (surface) {
      ctl.followSurface = true;
      const [n, newest] = surfaceChunks(ctl, here);
      if (!n) continue;
      ctl.followNewest = newest;
      chunkKey = `${n}:${newest}`;
    }
    const radius = mode === 'radius';
    const dark = settings.dark && !radius;
    const sig = sigOf(ctl, loc, mode, dark, chunkKey, here, here.find((t) => t.kind === 'character' && t.vision));
    if (ctl.otherVisions.get(loc)?.sig === sig) continue;
    const grid = ctl.gridOf(tp);
    if (!grid) continue;
    const eyes = eyesOf(here);
    const lights: Eye[] = radius ? [] : [...grids.lavaOf(ctl, tp, eyes, dark), ...here.filter((t) => (t.light ?? 0) > 0).map((t) => ({ x: t.x, y: t.y, above: 5, range: t.light! }))];
    const v = computeVision(grid, eyes, lights, dark, undefined, radius);
    if (!radius && tp.it && v.w) showNiches(tp.it.levels[tp.level], tp.it.nx, tp.it.ny, v);
    const vision = { loc, x0: v.x0, y0: v.y0, w: v.w, h: v.h, bits: v.bits };
    ctl.otherVisions.set(loc, { sig, vision });
    ctl.channel.send({ t: 'vision', vision });
    if (v.w && revealsNew(s, loc, v.x0, v.y0, v.w, v.h, v.bits)) {
      ctl.dispatch({ t: 'fogbits', loc, reveal: true, x0: v.x0, y0: v.y0, w: v.w, h: v.h, bits: v.bits });
    }
  }
}
