import type { PlayController } from './controller';
import type { Feature } from '../gen/protocol';
import { Sewers } from '../render/Sewers';
import { fallCaveFound, fallCaveKey, hazardKey, locKey } from './state';
import { dmOnlyHazard } from './vision';
import type { HiddenItem, Place, Section } from './place';
import { PING_DM } from './defs';
import * as grids from './grids';

/** The secret sites' features (`Feature.secret`, with their `site`). */
export function secretSites(ctl: PlayController): Feature[] {
  const o = ctl.view.overlay;
  if (ctl.secretOf !== o) [ctl.secretOf, ctl.secrets] = [o, (o?.features ?? []).filter((f) => f.secret && f.site)];
  return ctl.secrets;
}

/** Whether this window shows the secret site `f` (the DM's always; the players' once found). */
export function secretShown(ctl: PlayController, f: Feature): boolean {
  return ctl.role === 'dm' || (!!f.site && fallCaveFound(ctl.state, f.site));
}

/** Whether site `id` (`u:<layout>:0`) is a secret one the players don't know yet. */
export function secretSite(ctl: PlayController, id: string): boolean {
  // (Players: no site at all before the world's features are here to tell.)
  if (ctl.role === 'player' && !ctl.view.overlay) return id.startsWith('u:');
  return ctl.secretSites().some((f) => f.site === id && !fallCaveFound(ctl.state, id));
}

/** DM, on the surface: the secret sites in view (nearest the middle first, at most `n`), with
 * whether the players know them (the play panel's Reveal buttons). */
export function secretSitesInView(ctl: PlayController, n = 4): { site: string; name: string; found: boolean }[] {
  if (ctl.role !== 'dm' || ctl.place?.it || ctl.place?.sewers) return [];
  const cam = ctl.view.cam;
  const [x0, y0, x1, y1] = cam.viewRect();
  return ctl.secretSites()
    .filter((f) => f.site && f.x >= x0 && f.x <= x1 && f.y >= y0 && f.y <= y1)
    .sort((a, b) => Math.hypot(a.x - cam.cx, a.y - cam.cy) - Math.hypot(b.x - cam.cx, b.y - cam.cy))
    .slice(0, n)
    .map((f) => ({ site: f.site!, name: f.name, found: fallCaveFound(ctl.state, f.site!) }));
}

/** DM: everything the players don't know about here, for the Vision menu's Hidden items: the
 * hidden tokens (and those in `keep`, shown since) and secret doors of this place and, on the
 * surface, the secret caves in view (at most `n` tokens and caves; none while the view is wider
 * than a region: `cavesFar`). `found` is whether the players have it (a token: shown). */
export function hiddenInView(ctl: PlayController, n = 8, keep?: ReadonlySet<string>): { items: HiddenItem[]; cavesFar: boolean } {
  const items: HiddenItem[] = [];
  const place = ctl.place;
  if (ctl.role !== 'dm' || !place) return { items, cavesFar: false };
  let tokens = 0;
  for (const t of Object.values(ctl.state.tokens)) {
    if (t.loc === place.loc && (t.hidden || keep?.has(t.id)) && tokens++ < n) items.push({ kind: 'token', id: t.id, name: t.name || 'Unnamed token', found: !t.hidden });
  }
  const it = place.it && !place.sewers ? place.it : null;
  const lv = it?.levels[place.level];
  const room = (ri: number) => (ri < 0 ? 'outside' : lv?.rooms[ri] ? (place.layer?.roomName(place.level, ri) ?? lv.rooms[ri].kind).trim() : '');
  const named: Record<string, number> = {};
  (lv?.doors ?? []).forEach((d, k) => {
    if (d.kind !== 'secret') return;
    const [a, b] = (d.rooms ?? []).map(room);
    let name = a && b ? `${a[0].toUpperCase()}${a.slice(1)} – ${b}` : `Secret door ${k + 1}`;
    named[name] = (named[name] ?? 0) + 1;
    if (named[name] > 1) name += ` (${named[name]})`;
    items.push({ kind: 'door', id: String(k), name, found: !!ctl.door(place.loc, k).found });
  });
  const cavesFar = !it && !place.sewers && 1 / ctl.view.cam.ppf > 150;
  for (const h of hazardsInView(ctl, place, n, !cavesFar)) items.push({ kind: 'hazard', id: h.key, name: h.name, found: !!ctl.state.doors[h.key]?.found, at: [h.x, h.y] });
  if (!cavesFar) for (const c of ctl.secretSitesInView(n)) items.push({ kind: 'cave', id: c.site, name: c.name, found: c.found });
  return { items, cavesFar };
}

/** DM: the hidden hazards (`dmOnlyHazard`) of this place in view (`surface`: none on the
 * surface), at most `n`. */
export function hazardsInView(ctl: PlayController, place: Place, n: number, surface: boolean): { key: string; name: string; x: number; y: number }[] {
  const [x0, y0, x1, y1] = ctl.view.cam.viewRect();
  if (!place.it && !place.sewers) return surface ? (ctl.view.battle?.hiddenHazards(x0, y0, x1, y1, n) ?? []) : [];
  const out: { key: string; name: string; x: number; y: number }[] = [];
  const secs: Section[] = [];
  if (place.sewers) {
    // (The sewers: the loaded sections in view, while few are.)
    const [[sx0, sy0], [sx1, sy1]] = [Sewers.sectionOf(x0, y0), Sewers.sectionOf(x1, y1)];
    if ((sx1 - sx0 + 1) * (sy1 - sy0 + 1) <= 16) {
      for (let sy = sy0; sy <= sy1; sy++) {
        for (let sx = sx0; sx <= sx1; sx++) {
          const it = place.sewers.interiorAt(sx, sy);
          if (it) secs.push({ it, level: it.entry_level, ox: Math.round(it.origin[0] / 5), oy: Math.round(it.origin[1] / 5), doorLoc: locKey(it.id, it.entry_level) });
        }
      }
    }
  } else if (place.it) secs.push({ it: place.it, level: place.level, ox: 0, oy: 0, doorLoc: place.loc });
  for (const sec of secs) {
    sec.it.levels[sec.level]?.furniture.forEach((f, k) => {
      if (out.length >= n || !dmOnlyHazard(f.hazard)) return;
      const [x, y] = [sec.ox + f.x + f.w / 2, sec.oy + f.y + f.h / 2];
      const [wx, wy] = place.toWorld(x, y);
      if (wx < x0 || wx > x1 || wy < y0 || wy > y1) return;
      out.push({ key: hazardKey(sec.doorLoc, k), name: f.name || f.kind, x, y });
    });
  }
  return out;
}

/** DM: the hidden hazard under a point of `place` (grid squares; `wx`, `wy` world feet), if any. */
export function hazardAt(ctl: PlayController, place: Place, gx: number, gy: number, wx: number, wy: number): string | null {
  if (!place.it && !place.sewers) return ctl.view.battle?.hiddenHazards(wx - 10, wy - 10, wx + 10, wy + 10, 1, [wx, wy])[0]?.key ?? null;
  const sec = grids.sectionAt(ctl, place, gx, gy);
  const [x, y] = sec ? [gx - sec.ox, gy - sec.oy] : [0, 0];
  const k = sec?.it.levels[sec.level]?.furniture.findIndex((f) => dmOnlyHazard(f.hazard) && x >= f.x && y >= f.y && x < f.x + f.w && y < f.y + f.h) ?? -1;
  return sec && k >= 0 ? hazardKey(sec.doorLoc, k) : null;
}

/** DM: fly the map to a hidden item of `hiddenInView` and mark it with a ping on this window
 * only (the players' aren't sent it). */
export function findHidden(ctl: PlayController, h: HiddenItem) {
  const place = ctl.place;
  if (ctl.role !== 'dm' || !place) return;
  let at: [number, number] | null = null;
  if (h.kind === 'token') {
    const t = ctl.state.tokens[h.id];
    if (t && t.loc === place.loc) at = [t.x, t.y];
  } else if (h.kind === 'door') {
    const d = place.it?.levels[place.level]?.doors[Number(h.id)];
    if (d) at = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
  } else if (h.kind === 'hazard') {
    at = h.at ?? null;
  } else {
    const f = ctl.secretSites().find((f) => f.site === h.id);
    if (f) at = place.toGrid(f.x, f.y);
  }
  if (!at) return;
  const [cx, cy] = place.toWorld(at[0], at[1]);
  const cam = ctl.view.cam;
  // (A cave: about the Site tier, 4 ft a pixel; else about 40 px a square, as Find mine.)
  const zoom = h.kind === 'cave' ? Math.max(cam.zoom, Math.log2(1 / 4)) : 5 * cam.ppf < 8 ? Math.log2(40 / 5) : cam.zoom;
  ctl.view.flyTo({ cx, cy, zoom });
  const mark = { loc: place.loc, x: at[0], y: at[1], color: PING_DM };
  ctl.pings.push({ ...mark, t: performance.now() });
  setTimeout(() => ctl.pings.push({ ...mark, t: performance.now() }), 1200);
}

/** DM: show the secret door `k` of this place to the players, or hide it again. */
export function revealDoor(ctl: PlayController, k: number, found: boolean) {
  const place = ctl.place;
  if (ctl.role !== 'dm' || !place?.it) return;
  const st = ctl.door(place.loc, k);
  ctl.dispatch({ t: 'door', key: `${place.loc}#${k}`, state: { ...st, found, open: found ? st.open : false } });
  ctl.onChange();
}

/** DM: show the hidden hazard `key` (`hazardKey`) to the players, or hide it again. */
export function revealHazard(ctl: PlayController, key: string, found: boolean) {
  if (ctl.role !== 'dm') return;
  ctl.dispatch({ t: 'door', key, state: found ? { found } : null });
  ctl.onChange();
}

/** DM: reveal the secret site `site` to the players, or hide it again. */
export function revealSecret(ctl: PlayController, site: string, found: boolean) {
  if (ctl.role !== 'dm') return;
  const key = fallCaveKey(site);
  const st = ctl.state.doors[key] ?? {};
  ctl.dispatch({ t: 'door', key, state: found || Object.keys(st).some((k) => k !== 'found') ? { ...st, found } : null });
  ctl.onChange();
}

/** The renderer's view of the secret caves in this window: `MapView.showSecretCaves` (all or
 * none: on for the DM only) and, per cave, the hook
 * `secretCaveShown(site)` for a renderer that draws them one by one. */
export function syncSecretCaves(ctl: PlayController) {
  const v = ctl.view as unknown as { showSecretCaves?: (on: boolean) => void; secretCaveShown?: ((site: string) => boolean) | null };
  const sites = ctl.secretSites();
  // (All at once for the DM only: the players' window shows each found one by itself, and before
  // the features arrive there are none to find, which must not show them all.)
  const all = ctl.role === 'dm';
  // Handed over again only when the found ones change (the renderer re-applies it on each set).
  const found = ctl.role === 'dm' ? 'dm' : sites.filter((f) => ctl.secretShown(f)).map((f) => f.site).join(',');
  if (v.secretCaveShown !== undefined && (found !== ctl.secretFound || v.secretCaveShown === null)) {
    ctl.secretFound = found;
    v.secretCaveShown = (site: string) => ctl.role === 'dm' || fallCaveFound(ctl.state, site);
  }
  if (all !== ctl.secretCavesOn) {
    ctl.secretCavesOn = all;
    v.showSecretCaves?.(all);
  }
}
