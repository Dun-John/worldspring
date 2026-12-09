// Uploaded pictures (custom sprites, portraits), by content hash: kept in this browser
// (IndexedDB) and, when mapd is running, on its disk too, so agents and other browsers on this
// machine see them. The world file refers to them by id only.
import type { Edits } from '../gen/protocol';
import { online } from '../online/online.svelte';
import { seatHeader } from '../play/joinroom';
import { mapdHttp } from '../sync/mapd';
import { tx } from './library';

export interface Asset {
  blob: Blob;
  name: string;
}

/** A content hash (hex): SHA-256 where the page may use it, else a 64-bit FNV-style hash. */
export async function hashOf(bytes: ArrayBuffer): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return [...d.subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const b = new Uint8Array(bytes);
  let h1 = 0x811c9dc5;
  let h2 = 0x9747b28c;
  for (let i = 0; i < b.length; i++) {
    h1 = Math.imul(h1 ^ b[i], 0x01000193);
    h2 = Math.imul(h2 ^ b[i], 0x5bd1e995) ^ (h2 >>> 13);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/** Largest picture taken in (bytes): a bigger one can exhaust a tab's memory as it is decoded. */
export const MAX_PICTURE_BYTES = 20 * 1024 * 1024;
/** Longest side (px) a picture is kept at. */
const MAX_PICTURE_SIDE = 2048;

/** Longest side (px) of a token picture. */
export const TOKEN_PICTURE_SIDE = 512;
/** A picture this small that is already WebP is kept as it is (bytes). */
const KEEP_BYTES = 150 * 1024;

export async function looksLikeSvg(blob: Blob): Promise<boolean> {
  const head = (await blob.slice(0, 512).text()).trimStart();
  return head.startsWith('<svg') || head.startsWith('<?xml');
}

/** An SVG drawn through an image element (the room server takes only bitmaps) to WebP, its longest side
 * `side`: its own size, else its viewBox, else `side`. Null when that can't be done (no DOM, bad SVG). */
async function rasteriseSvg(blob: Blob, side: number): Promise<Blob | null> {
  if (typeof Image === 'undefined' || typeof document === 'undefined') return null;
  const url = URL.createObjectURL(blob.type === 'image/svg+xml' ? blob : new Blob([blob], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (!(w > 0 && h > 0)) {
      // No intrinsic size: the viewBox, else a square.
      const vb = /viewBox\s*=\s*["']\s*[-\d.eE]+[\s,]+[-\d.eE]+[\s,]+([\d.eE]+)[\s,]+([\d.eE]+)/.exec(await blob.text());
      w = vb ? Number(vb[1]) : side;
      h = vb ? Number(vb[2]) : side;
      if (!(w > 0 && h > 0)) w = h = side;
    }
    const k = side / Math.max(w, h);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob | null>((res) => c.toBlob(res, 'image/webp', 0.9));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A picture fit to keep: refused over `MAX_PICTURE_BYTES`, drawn down to `side` if larger, and
 * re-encoded as WebP (alpha kept) when that is smaller. GIFs are only drawn down when over `side`.
 * An SVG is rasterised to WebP (so it can reach the account); if that fails it is kept as it is, as is
 * any other picture the browser can't decode. */
export async function fitPicture(blob: Blob, side = MAX_PICTURE_SIDE): Promise<Blob> {
  if (blob.size > MAX_PICTURE_BYTES) throw new Error(`That picture is too big (${Math.round(MAX_PICTURE_BYTES / 1048576)} MB at most)`);
  if (blob.type === 'image/svg+xml') return (await rasteriseSvg(blob, side)) ?? blob;
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(blob);
  } catch {
    // An SVG with no type, or one the browser can't decode as a bitmap.
    if (await looksLikeSvg(blob)) return (await rasteriseSvg(blob, side)) ?? blob;
    return blob;
  }
  try {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
    if (typeof OffscreenCanvas === 'undefined') return blob;
    const gif = blob.type === 'image/gif';
    if (k >= 1 && (gif || (blob.type === 'image/webp' && blob.size <= KEEP_BYTES))) return blob;
    const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const out = await c.convertToBlob({ type: 'image/webp', quality: k < 1 ? 0.9 : 0.85 });
    // (An unscaled picture is only swapped for a smaller one.)
    return k >= 1 && out.size >= blob.size ? blob : out;
  } finally {
    bmp.close();
  }
}

const memo = new Map<string, Promise<Asset | null>>();

/** Keep a picture (`fitPicture`); returns its id. */
export async function putAsset(picture: Blob, name = ''): Promise<string> {
  const blob = await fitPicture(picture);
  const id = await hashOf(await blob.arrayBuffer());
  await tx('readwrite', (s) => s.put({ blob, name } satisfies Asset, id), 'assets');
  memo.set(id, Promise.resolve({ blob, name }));
  void upload(id, blob);
  return id;
}

// Pictures on the room server (roomd), when signed in to it: uploaded as they are made, fetched when
// missing (the GM with its sign-in and the room it hosts; a player with its seat).
/** The room this window hosts, for the server to know the GM may see its pictures. */
let hostedRoom: string | null = null;
export const setHostedRoom = (room: string | null) => void (hostedRoom = room);
const SERVER_ID = /^[0-9a-f]{32}$/;
const sent = new Set<string>();
/** Failure reasons already shown (each once, so a quota error isn't hidden behind an earlier size one). */
const told = new Set<string>();
function headers(): Record<string, string> {
  const seat = seatHeader();
  return seat ? { 'X-Seat': seat } : hostedRoom ? { 'X-Room': hostedRoom } : {};
}
/** Keep a picture on the server (SVGs and odd ids stay in the browser and travel by `picture?`).
 * True: it is there (or on its way). */
export async function serverPut(id: string, blob: Blob): Promise<boolean> {
  if (!online.user || !SERVER_ID.test(id) || /svg/.test(blob.type)) return false;
  if (sent.has(id)) return true;
  sent.add(id);
  // (Sent anyway, a body past the server's limit is cut off mid-upload: the browser sees only a network error.)
  const max = online.config?.max_picture;
  if (max && blob.size > max) {
    if (!told.has('size')) {
      told.add('size');
      online.notice = 'A picture is too big to keep in your account. Players will ask you for it instead.';
    }
    return false;
  }
  try {
    const r = await fetch(`${location.origin}/api/assets/${id}`, { method: 'PUT', credentials: 'same-origin', headers: { 'X-Requested-With': 'roomd' }, body: blob });
    if (r.ok) return true;
    // Too big, no room left or a refused type won't change by asking again; anything else may.
    if (r.status !== 413 && r.status !== 415) sent.delete(id);
    const e = (await r.json().catch(() => null)) as { error?: string } | null;
    // The server's body limit answers in plain text before its own size check runs.
    const why = e?.error ?? (r.status === 413 ? 'size' : undefined);
    if (r.status === 415 || !told.has(why ?? '')) {
      told.add(why ?? '');
      online.notice = why === 'quota' ? 'Your account’s space is full. Players will ask you for your pictures instead.' : why === 'full' ? 'The server is out of space for now. Players will ask you for your pictures instead.' : why === 'size' ? 'A picture is too big to keep in your account. Players will ask you for it instead.' : why === 'type' ? '' : 'A picture could not be kept in your account. Players will ask you for it instead.';
    }
  } catch {
    sent.delete(id);
  }
  return false;
}
/** Put the pictures these ids name on the server (those this browser has). */
export async function serverShare(ids: Iterable<string>) {
  for (const id of ids) {
    if (!SERVER_ID.test(id) || sent.has(id)) continue;
    const a = await getAsset(id);
    if (a) await serverPut(id, a.blob);
  }
}
/** Put these token pictures (`img-a-` ids, read by `get` from this browser's session store) on the
 * server, skipping those `known` to be there; returns the ids now known to be there. */
export async function serverShareImages(ids: Iterable<string>, known: Set<string>, get: (id: string) => Promise<Blob | null>): Promise<string[]> {
  const there: string[] = [];
  for (const id of new Set(ids)) {
    if (!id.startsWith('img-a-') || !SERVER_ID.test(id.slice(6))) continue;
    if (known.has(id)) {
      there.push(id);
      continue;
    }
    const blob = await get(id);
    if (blob && (await serverPut(id.slice(6), blob))) there.push(id);
  }
  return there;
}
/** A picture from the server, or null (absent, or not for this window to see). */
export async function serverGet(id: string): Promise<Blob | null> {
  if (!(online.config || seatHeader()) || !SERVER_ID.test(id)) return null;
  try {
    const r = await fetch(`${location.origin}/api/assets/${id}`, { credentials: 'same-origin', headers: headers() });
    return r.ok ? await r.blob() : null;
  } catch {
    return null;
  }
}

/** Where this browser can ask for pictures it lacks (a players' window in an online room asks the DM). */
type Fetcher = (id: string) => Promise<Blob | null>;
let imageSource: Fetcher | null = null;
let assetSource: Fetcher | null = null;
export function setPictureSource(image: Fetcher, asset: Fetcher) {
  imageSource = image;
  assetSource = asset;
}
/** A session picture this browser lacks: from the server (`img-a-<id>` ones), else asked of the DM. */
export async function remoteImage(id: string): Promise<Blob | null> {
  const a = id.startsWith('img-a-') ? await serverGet(id.slice(6)) : null;
  return a ?? (await imageSource?.(id)) ?? null;
}

/** A picture by id: from this browser, else from mapd (then kept here). */
export function getAsset(id: string): Promise<Asset | null> {
  let p = memo.get(id);
  if (!p) {
    p = (async () => {
      try {
        const local = (await tx('readonly', (s) => s.get(id), 'assets')) as Asset | undefined;
        if (local) return local;
      } catch {
        // No IndexedDB (private mode): mapd may still have it.
      }
      const served = await serverGet(id);
      if (served) {
        const a: Asset = { blob: served, name: '' };
        await tx('readwrite', (s) => s.put(a, id), 'assets').catch(() => {});
        return a;
      }
      const base = mapdHttp();
      if (!base) {
        const b = assetSource ? await assetSource(id) : null;
        return b ? { blob: b, name: '' } : null;
      }
      try {
        const r = await fetch(`${base}/assets/${id}`);
        if (!r.ok) return null;
        const a: Asset = { blob: await r.blob(), name: '' };
        await tx('readwrite', (s) => s.put(a, id), 'assets').catch(() => {});
        return a;
      } catch {
        return null;
      }
    })();
    memo.set(id, p);
    // A miss is tried again next time (mapd may start later).
    void p.then((a) => a ?? memo.delete(id));
  }
  return p;
}

/** Give mapd the pictures these ids name that it lacks (from this browser). */
export async function shareAssets(ids: Iterable<string>) {
  const base = mapdHttp();
  if (!base) return;
  for (const id of ids) {
    try {
      if ((await fetch(`${base}/assets/${id}`, { method: 'HEAD' })).ok) continue;
      const a = await getAsset(id);
      if (a) await upload(id, a.blob);
    } catch {
      return;
    }
  }
}

async function upload(id: string, blob: Blob) {
  void serverPut(id, blob);
  const base = mapdHttp();
  if (!base) return;
  try {
    await fetch(`${base}/assets/${id}`, { method: 'PUT', body: blob });
  } catch {
    // mapd not running: the picture stays in this browser; shareAssets sends it later.
  }
}

const urls = new Map<string, Promise<string | null>>();

/** An object URL for a picture (made once per id), or null if it can't be found. */
export function assetUrl(id: string): Promise<string | null> {
  let p = urls.get(id);
  if (!p) {
    p = getAsset(id).then((a) => (a ? URL.createObjectURL(a.blob) : null));
    urls.set(id, p);
    void p.then((u) => u ?? urls.delete(id));
  }
  return p;
}

/** Keep a picture under the id a world file gives it (pictures bundled in an imported file). */
export async function keepAsset(id: string, blob: Blob, name = '') {
  if (!/^[0-9a-f]{16,64}$/.test(id)) return;
  await tx('readwrite', (s) => s.put({ blob, name } satisfies Asset, id), 'assets').catch(() => {});
  memo.set(id, Promise.resolve({ blob, name }));
  void upload(id, blob);
}

/** The pictures a world's edits refer to (NPC portraits, uploaded sprites and those placed). */
export function assetIds(e: Edits | undefined): string[] {
  const placed = Object.values(e?.objects ?? {}).flatMap((o) => (typeof o.kind === 'string' && o.kind.startsWith('s:') ? [o.kind.slice(2)] : []));
  return [...new Set([...Object.values(e?.npcs ?? {}).flatMap((n) => (n.portrait ? [n.portrait] : [])), ...Object.keys(e?.sprites ?? {}), ...placed])];
}

/** Pictures as data URLs by id, for a world file that carries its own. */
export async function bundleAssets(ids: string[]): Promise<Record<string, { name: string; data: string }>> {
  const out: Record<string, { name: string; data: string }> = {};
  for (const id of ids) {
    const a = await getAsset(id);
    if (!a) continue;
    const data = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(a.blob);
    });
    out[id] = { name: a.name, data };
  }
  return out;
}

/** Keep the pictures a world file carries (`bundleAssets`). */
export async function unbundleAssets(bundle: unknown) {
  if (!bundle || typeof bundle !== 'object') return;
  for (const [id, v] of Object.entries(bundle as Record<string, { name?: string; data?: string }>)) {
    // (Base64 is 4/3 the size of the picture.)
    if (typeof v?.data !== 'string' || !v.data.startsWith('data:image/') || v.data.length > (MAX_PICTURE_BYTES * 4) / 3 + 100) continue;
    try {
      await keepAsset(id, await (await fetch(v.data)).blob(), v.name ?? '');
    } catch {
      // A broken picture: the rest still load.
    }
  }
}
