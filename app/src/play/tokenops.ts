import type { PlayController } from './controller';
import { serverPut } from '../world/assets';
import { hasImage, localImage, putImage } from './session';
import { locKey, newId, parseLoc, roleOf, type Token, type TokenKind, type TokenRole } from './state';
import { nearestFloor, snap } from './place';
import { ROLE_COLORS, ROLE_NAMES, LIGHT_COLOR, fileTitle } from './defs';
import * as grids from './grids';
import * as pointer from './pointer';

/** A new token at a world point (or the middle of the view), 1×1, named and coloured after
 * its role, and selected (its menu stays shut); `as`: a character with this name and picture
 * (an NPC from the notebook) rather than the token being drafted. */
export function addToken(ctl: PlayController, wx?: number, wy?: number, as?: { name: string; image?: string; role?: TokenRole; hidden?: boolean; npc?: string }): Token | null {
  const place = ctl.place;
  if (!place) return null;
  const [gx, gy] = place.toGrid(wx ?? ctl.view.cam.cx, wy ?? ctl.view.cam.cy);
  const d = as ? { kind: 'character' as TokenKind, role: as.role ?? ('npc' as TokenRole) } : ctl.draft;
  const light = d.kind === 'light';
  const name = as?.name.trim() || (light ? 'Light' : ROLE_NAMES[d.role]);
  // (A role's name is always numbered, "PC 1" on: a name given is bare until it repeats.)
  const t: Token = { id: newId(), loc: place.loc, x: 0, y: 0, name: numbered(ctl, name, [], !as?.name.trim()), kind: d.kind, size: 1, color: light ? LIGHT_COLOR : ROLE_COLORS[d.role] };
  if (as?.image) t.image = as.image;
  if (as?.hidden) t.hidden = true;
  if (as?.npc) t.npc = as.npc;
  if (d.kind === 'light') t.light = 4;
  else {
    t.role = d.role;
    if (d.role === 'pc') t.vision = true;
    if (d.role === 'creature') t.hidden = true;
  }
  [t.x, t.y] = snap(gx, gy, t.size);
  ctl.dispatch({ t: 'token', token: t });
  ctl.select(t.id);
  return t;
}

/** `base` numbered after the highest number the tokens named so carry (a bare `base` is 1;
 * removed ones leave gaps, never a repeat); bare when none is (unless `always`). */
export function numbered(ctl: PlayController, base: string, taken: Token[] = [], always = false): string {
  let top = 0;
  for (const t of [...Object.values(ctl.state.tokens), ...taken]) {
    if (t.name === base) top = Math.max(top, 1);
    else if (t.name.startsWith(`${base} `)) {
      const n = Number(t.name.slice(base.length + 1));
      if (Number.isInteger(n) && n > 0) top = Math.max(top, n);
    }
  }
  return top || always ? `${base} ${top + 1}` : base;
}

export function updateToken(ctl: PlayController, id: string, patch: Partial<Token>) {
  const t = ctl.state.tokens[id];
  if (!t) return;
  const next = { ...t, ...patch };
  // A new role: becoming a PC turns vision on, leaving PC turns it off.
  if (patch.role && next.kind === 'character' && patch.role !== roleOf(t)) next.vision = patch.role === 'pc' ? true : undefined;
  if (next.kind === 'light') delete next.role;
  if (patch.size) [next.x, next.y] = snap(next.x, next.y, next.size);
  ctl.dispatch({ t: 'token', token: next });
}

export function removeToken(ctl: PlayController, id: string) {
  ctl.dispatch({ t: 'untoken', id });
}

/** The token's name without its number, numbered after the others (and `extra`). */
export function copyName(ctl: PlayController, name: string, extra: Token[]): string {
  return numbered(ctl, name.replace(/ \d+$/, ''), extra);
}

/** The selected tokens in view, as copies (new ids, nothing placed yet). */
export function selectedHere(ctl: PlayController): Token[] {
  return ctl.tokensInView().filter((s) => s.where === 'here' && ctl.selection.has(s.t.id)).map((s) => s.t);
}

/** Put copies of `src` down with their centre at (cx, cy) squares; they become the selection. */
export function putCopies(ctl: PlayController, src: Token[], cx: number, cy: number, loc: string) {
  if (!src.length) return;
  const mx = src.reduce((a, t) => a + t.x, 0) / src.length;
  const my = src.reduce((a, t) => a + t.y, 0) / src.length;
  const made: Token[] = [];
  for (const t of src) {
    const [x, y] = snap(cx + t.x - mx, cy + t.y - my, t.size);
    made.push({ ...t, id: newId(), loc, x, y, name: copyName(ctl, t.name, made), owner: undefined });
  }
  ctl.selection.clear();
  for (const t of made) {
    ctl.dispatch({ t: 'token', token: t });
    ctl.selection.add(t.id);
  }
  ctl.onChange();
}

/** N: a new token (the draft) at the pointer, or the middle of the view. */
export function newTokenAtPointer(ctl: PlayController) {
  if (ctl.role !== 'dm' || !ctl.on) return;
  if (ctl.pointer) ctl.addToken(...ctl.pointer);
  else ctl.addToken();
}

/** Ctrl+D: the selection again, beside itself (the next free squares to the right). */
export function duplicateSelected(ctl: PlayController) {
  const src = selectedHere(ctl);
  const place = ctl.place;
  if (!place || !src.length) return;
  const taken = new Set(Object.values(ctl.state.tokens).filter((t) => t.loc === place.loc && !t.hidden).map((t) => `${Math.floor(t.x)},${Math.floor(t.y)}`));
  const w = Math.max(...src.map((t) => t.x + t.size / 2)) - Math.min(...src.map((t) => t.x - t.size / 2));
  const mx = src.reduce((a, t) => a + t.x, 0) / src.length;
  const my = src.reduce((a, t) => a + t.y, 0) / src.length;
  // Step right until none of the copies lands on a taken square.
  let dx = Math.max(1, Math.ceil(w));
  for (let k = 0; k < 60; k++, dx++) {
    if (src.every((t) => !taken.has(`${Math.floor(snap(t.x + dx, t.y, t.size)[0])},${Math.floor(t.y)}`))) break;
  }
  putCopies(ctl, src, mx + dx, my, place.loc);
}

/** Ctrl+C: remember the selected tokens in view. */
export function copySelected(ctl: PlayController) {
  const src = selectedHere(ctl);
  if (src.length) ctl.clip = src.map((t) => ({ ...t }));
}

/** Ctrl+V: the copied tokens at the pointer, in the location in view. */
export function pasteAtPointer(ctl: PlayController) {
  const place = ctl.place;
  if (ctl.role !== 'dm' || !ctl.on || !place || !ctl.clip.length) return;
  const [gx, gy] = place.toGrid(...(ctl.pointer ?? [ctl.view.cam.cx, ctl.view.cam.cy]));
  putCopies(ctl, ctl.clip, gx, gy, place.loc);
}

/** Remove every selected token. */
export function removeSelected(ctl: PlayController) {
  const gone = [...ctl.selection].flatMap((id) => ctl.state.tokens[id] ?? []);
  for (const t of gone) ctl.dispatch({ t: 'untoken', id: t.id });
  if (gone.length) ctl.onUndoable(gone.length === 1 ? 'Token removed' : `${gone.length} tokens removed`, () => gone.forEach((token) => ctl.dispatch({ t: 'token', token })));
}

/** An NPC from the notebook (`npc`) as a token here, hidden from the players (with their
 * portrait); null when there is no place to put one. `again`: they already had one, now
 * selected (and shown, if it is here) instead of a second. */
export async function dropNpc(ctl: PlayController, npc: string, name: string, portrait: Blob | null, wx?: number, wy?: number): Promise<{ t: Token; again: boolean; here: boolean } | null> {
  const place = ctl.place;
  if (!place) return null;
  const had = Object.values(ctl.state.tokens).find((t) => t.npc === npc);
  if (had) {
    const here = had.loc === place.loc;
    if (here) {
      ctl.select(had.id);
      const [cx, cy] = place.toWorld(had.x, had.y);
      ctl.view.flyTo({ cx, cy, zoom: ctl.view.cam.zoom });
    }
    return { t: had, again: true, here };
  }
  const image = portrait ? await putImage(portrait).catch(() => undefined) : undefined;
  if (image) ctl.layer.imageChanged(image);
  const t = ctl.addToken(wx, wy, { name, image, hidden: true, npc });
  return t && { t, again: false, here: true };
}

export async function setTokenImage(ctl: PlayController, id: string, file: File | null) {
  if (!file) return ctl.updateToken(id, { image: undefined });
  let image: string;
  try {
    image = await putImage(file);
  } catch (e) {
    return ctl.onError(e instanceof Error ? e.message : String(e));
  }
  ctl.layer.imageChanged(image);
  ctl.updateToken(id, { image });
}

/** A token's role (the menu's and the editor's control): Light is a kind of its own. */
export function setTokenRole(ctl: PlayController, id: string, r: TokenRole | 'light') {
  const t = ctl.state.tokens[id];
  if (!t) return;
  if (r === 'light') ctl.updateToken(id, { kind: 'light', light: t.light || 4 });
  else ctl.updateToken(id, { kind: 'character', role: r, light: t.kind === 'light' ? undefined : t.light });
}

/** These tokens' picture: one stored in this session (by id), or none. */
export function setTokensImage(ctl: PlayController, ids: string[], image: string | null) {
  if (image) {
    ctl.layer.imageChanged(image);
    // (Kept on the server too, if it was stored here before sign-in; `serverPut` sends each once.)
    if (image.startsWith('img-a-')) void localImage(image).then((b) => b && serverPut(image.slice(6), b));
  }
  for (const id of ids) ctl.updateToken(id, { image: image ?? undefined });
}

/** A picture of the world's (an NPC portrait, an uploaded sprite) as a session picture:
 * copied into the session's store once, as `img-a-<asset>`; null if it could not be. */
export async function assetImage(ctl: PlayController, asset: string, load: () => Promise<Blob | null>): Promise<string | null> {
  const id = `img-a-${asset}`;
  if (await hasImage(id)) {
    void localImage(id).then((b) => b && serverPut(asset, b));
    return id;
  }
  try {
    const blob = await load();
    if (!blob) throw new Error('That picture is no longer in this world');
    return await putImage(blob, id);
  } catch (e) {
    ctl.onError(e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** Picture files dropped on the map (world ft): on a token, the first is its picture; else
 * each is a new token (in a row, a square apart), its role the draft's (Light: NPC), named
 * after its file. */
export async function dropImages(ctl: PlayController, files: File[], wx: number, wy: number) {
  const place = ctl.place;
  if (ctl.role !== 'dm' || !ctl.on || !place) return;
  files = files.filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;
  const hit = pointer.tokenAt(ctl, wx, wy);
  if (hit) return ctl.setTokenImage(hit.t.id, files[0]);
  const role: TokenRole = ctl.draft.kind === 'light' ? 'npc' : ctl.draft.role;
  const [gx, gy] = place.toGrid(wx, wy);
  const made: string[] = [];
  for (const [i, f] of files.entries()) {
    let image: string;
    try {
      image = await putImage(f);
    } catch (e) {
      ctl.onError(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    ctl.layer.imageChanged(image);
    const [x, y] = place.toWorld(gx + i, gy);
    const t = ctl.addToken(x, y, { name: fileTitle(f.name), image, role });
    if (t) made.push(t.id);
  }
  if (made.length > 1) {
    ctl.selection.clear();
    for (const id of made) ctl.selection.add(id);
    ctl.onChange();
  }
}

/** Move a token in a building to another of its levels (onto the floor nearest where it
 * stands; stairs line up between floors). */
export function tokenToLevel(ctl: PlayController, id: string, level: number) {
  const t = ctl.state.tokens[id];
  const name = t ? parseLoc(t.loc).interior : null;
  const it = name ? ctl.interiors.get(name) : null;
  if (!t || !it) return ctl.notify("That place isn't loaded, so the token can't change floor.");
  // (Where the stairs come out, when set by hand: the level's landing.)
  const landing = it.levels[level]?.landing;
  const sq = landing ? nearestFloor(it, level, landing[0] + 0.5, landing[1] + 0.5) : nearestFloor(it, level, t.x, t.y);
  if (!sq) return ctl.notify('No floor to stand on there.');
  const [x, y] = snap(sq[0], sq[1], t.size);
  ctl.dispatch({ t: 'token', token: { ...t, loc: locKey(it.id, level), x, y } });
}

/** The paired exit (one put down by hand) under a token in the place in view, if any: its label
 * and where it comes out (the far site, its level and square). */
export function linkOf(ctl: PlayController, id: string): { label: string; way: string; to: string; level: number; x: number; y: number } | null {
  const t = ctl.state.tokens[id];
  const here = ctl.place;
  if (!t || !here || t.loc !== here.loc) return null;
  // (Any square the token covers.)
  const r = Math.max(0.5, t.size) / 2 - 0.01;
  for (let j = Math.floor(t.y - r); j <= Math.floor(t.y + r); j++) {
    for (let i = Math.floor(t.x - r); i <= Math.floor(t.x + r); i++) {
      const sec = grids.sectionAt(ctl, here, i + 0.5, j + 0.5);
      if (!sec) continue;
      const k = sec.it.levels[sec.level]?.links?.find((k) => k.far && k.x === i - sec.ox && k.y === j - sec.oy);
      if (!k?.far) continue;
      const layer = here.sewers?.layerAt(...here.toWorld(i + 0.5, j + 0.5)) ?? here.layer;
      const to = k.to === sec.it.id ? (layer?.levelName(k.far.level) ?? sec.it.levels[k.far.level]?.name ?? 'another level') : k.far.name;
      return { label: layer ? layer.linkText(k) : `${k.far.label || k.far.way} to ${to}`, way: k.far.way, to: k.to, level: k.far.level, x: k.far.x, y: k.far.y };
    }
  }
  return null;
}

/** Step a token across the paired exit it stands on to the far end (a city's sewers: in the
 * network's world squares); the DM's view goes along (and the players' window, following). */
export async function stepAcross(ctl: PlayController, id: string) {
  const l = ctl.linkOf(id);
  const here = ctl.place;
  const was = ctl.state.tokens[id];
  if (!l || !here || !was) return ctl.notify('This token is not on a paired exit.');
  const at = here.toWorld(was.x, was.y);
  const it = await grids.fetchInterior(ctl, l.to);
  const t = ctl.state.tokens[id];
  if (!t) return;
  if (!it || !it.levels[l.level]) return ctl.notify("The place on the other side couldn't be opened.");
  const sewer = l.to.startsWith('w:') && l.level === it.entry_level;
  const loc = sewer ? `w:${l.to.split(':')[1]}` : locKey(it.id, l.level);
  const [ox, oy] = sewer ? [Math.round(it.origin[0] / 5), Math.round(it.origin[1] / 5)] : [0, 0];
  const [x, y] = snap(ox + l.x + 0.5, oy + l.y + 0.5, t.size);
  ctl.dispatch({ t: 'token', token: { ...t, loc, x, y } });
  await ctl.view.move({ kind: 'site', label: l.label, to: l.to, from: '', at, far: { level: l.level, x: l.x, y: l.y } });
}

/** Players' window over a room: the PCs the GM flagged (`pc`) that it can see, and the seat's own
 * tokens (so it can always give one back), with who has each (`mine`: this seat's; `free`: a PC
 * nobody has), sorted by name. */
export function pcChoices(ctl: PlayController): { t: Token; mine: boolean; free: boolean }[] {
  const seat = ctl.channel.seat;
  if (!seat) return [];
  return Object.values(ctl.state.tokens)
    .filter((t) => (t.pc || t.owner === seat) && !t.hidden)
    .map((t) => ({ t, mine: t.owner === seat, free: !!t.pc && !t.owner }))
    .sort((a, b) => a.t.name.localeCompare(b.t.name) || (a.t.id < b.t.id ? -1 : 1));
}

/** Players' window over a room: ask the server for a PC (`claim`) or give one back (`release`);
 * the owner change comes back as the room's op, the answer through `onClaimed`. */
export function claimToken(ctl: PlayController, id: string, take: boolean) {
  ctl.channel.send(take ? { t: 'claim', token: id } : { t: 'release', token: id });
}
