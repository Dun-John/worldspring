// Play sessions kept in this browser (IndexedDB): each world's play state (tokens, fog, doors,
// shapes, settings), keyed by the world's hash, token pictures, and what this browser knows of the
// copy an account world keeps (`TableSync`). The player window reads
// pictures from here too (same origin), so only their ids travel between windows.
import { TOKEN_PICTURE_SIDE, fitPicture, hashOf, looksLikeSvg, remoteImage, serverPut } from '../world/assets';
import { openDb } from '../world/library';
import { emptyState, normalize, type PlayState } from './state';

const DB = 'fantasy-map-play'; // pre-Worldspring name, kept so play sessions survive the rename
let db: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return (db ??= openDb(
    DB,
    2,
    (d) => {
      const names = d.objectStoreNames;
      if (!names.contains('sessions')) d.createObjectStore('sessions');
      if (!names.contains('images')) d.createObjectStore('images');
      if (!names.contains('tables')) d.createObjectStore('tables');
    },
    () => (db = null),
  ));
}

async function run<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await open();
  return new Promise((resolve, reject) => {
    const req = f(d.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

/** A world's saved play state (empty if none, or if storage is unavailable). */
export async function loadSession(world: string): Promise<PlayState> {
  try {
    const s = await run<unknown>('sessions', 'readonly', (st) => st.get(world));
    // (Sessions saved by earlier versions are brought up to date.)
    return s ? normalize(s) : emptyState();
  } catch {
    return emptyState();
  }
}

/** Null when saved, else why not. */
export async function saveSession(world: string, state: PlayState): Promise<string | null> {
  try {
    await run('sessions', 'readwrite', (st) => st.put(state, world));
    return null;
  } catch (e) {
    console.warn('[play] session not saved', e);
    return e instanceof Error ? e.message : String(e ?? 'storage unavailable');
  }
}

/** Store a token picture; returns its id: `img-a-<hash>`, content-addressed (the same id as an asset
 * of that picture, so a room server can serve it to players); an old-style random one where the
 * page can't hash. With `id` (a picture copied from the world's assets): stored under it, once. */
export async function putImage(picture: Blob, id?: string): Promise<string> {
  if (id && (await hasImage(id))) {
    const kept = id;
    void localImage(kept).then((b) => b && kept.startsWith('img-a-') && serverPut(kept.slice(6), b));
    return id;
  }
  // Only what the browser can draw is kept (HEIC, a corrupt file: refused here, with a reason).
  if (!id && !/svg/.test(picture.type)) {
    const ok = await createImageBitmap(picture).then((b) => (b.close(), true), () => looksLikeSvg(picture));
    if (!ok) throw new Error("This picture format isn't supported");
  }
  // (A copy of a world asset is kept byte for byte: the server checks that the id is the bytes' hash.)
  const blob = id ? picture : await fitPicture(picture, TOKEN_PICTURE_SIDE);
  if (!id) {
    const h = await hashOf(await blob.arrayBuffer());
    id = h.length === 32 ? `img-a-${h}` : `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
  await run('images', 'readwrite', (st) => st.put(blob, id));
  if (id.startsWith('img-a-')) void serverPut(id.slice(6), blob);
  return id;
}

export async function getImage(id: string): Promise<Blob | null> {
  try {
    const own = (await run<Blob | undefined>('images', 'readonly', (st) => st.get(id))) ?? null;
    if (own) return own;
    const got = await remoteImage(id);
    // (Kept, so it is fetched once.)
    if (got) await run('images', 'readwrite', (st) => st.put(got, id)).catch(() => {});
    return got;
  } catch {
    return null;
  }
}

/** A picture is stored under this id. */
export async function hasImage(id: string): Promise<boolean> {
  try {
    return (await run<number>('images', 'readonly', (st) => st.count(id))) > 0;
  } catch {
    return false;
  }
}

/** A picture this browser has (null: none; nothing is fetched). */
export async function localImage(id: string): Promise<Blob | null> {
  try {
    return (await run<Blob | undefined>('images', 'readonly', (st) => st.get(id))) ?? null;
  } catch {
    return null;
  }
}

/** What this browser knows of an account world's table (by the world's server id): the account
 * (user id), the revision last synced, whether changes here aren't there yet, and the pictures
 * known to be on the server. */
export interface TableSync {
  user: string;
  rev: number;
  dirty: boolean;
  pics: string[];
}

export async function loadTableSync(id: string): Promise<TableSync | null> {
  try {
    const r = await run<TableSync | undefined>('tables', 'readonly', (st) => st.get(id));
    return r && typeof r.rev === 'number' ? { ...r, pics: Array.isArray(r.pics) ? r.pics : [] } : null;
  } catch {
    return null;
  }
}

export async function saveTableSync(id: string, r: TableSync): Promise<void> {
  try {
    await run('tables', 'readwrite', (st) => st.put({ ...r, pics: [...r.pics] }, id));
  } catch (e) {
    console.warn('[play] table sync not noted', e);
  }
}
