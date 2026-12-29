// Edit › Rooms, down in a city's sewers: the pocket in the rock of the section under the view (`Edits.pockets`,
// `under::pockets`): kind, hidden, deep site (floors, theme), reroll, go to it, open its deep site. Each change is one
// `applyEdits` step (undo, redo, mapd); a change of kind, depth, floors or theme drops the deep site's saved design.
import type { Edits, PocketEdit, PocketInfo } from '../../gen/protocol';
import { sentence } from '../../ui/gazetteer';

/** What the pocket card needs from the app. */
export interface PocketHost {
  readonly view: import('../../render/MapView').MapView;
  readonly edits: Edits;
  go(to: import('../../ui/shell/layout.svelte').Section | null, tab?: string): void;
  applyEdits(next: Edits, change: import('../../sync/mapd').Change, author: string, opts?: { record?: boolean; send?: boolean; quiet?: boolean }): void;
}

type Info = Exclude<PocketInfo, { error: string }>;

export function pocketTools(host: PocketHost) {
  let info = $state.raw<Info | null>(null);
  let error = $state('');
  let seq = 0;

  /** The section under the middle of the view, if the view is in a city's sewers. */
  function sectionId(): string | null {
    const sw = host.view.sewers;
    if (!sw) return null;
    return sw.id(Math.floor(host.view.cam.cx / 480), Math.floor(host.view.cam.cy / 480));
  }

  async function refresh() {
    const id = sectionId();
    const s = ++seq;
    if (!id) {
      info = null;
      return;
    }
    const got = await host.view.gen.pocket(id);
    if (s !== seq) return;
    if ('error' in got) {
      info = null;
      error = sentence(got.error);
    } else {
      info = got;
      error = '';
    }
  }

  const yOf = (id: string) => 'y:' + id.slice(2);

  /** Set fields of the section's pocket edit (`undefined` removes one); "auto" with nothing else removes the edit. */
  function set(patch: Partial<PocketEdit>, what = 'set_sewer_pocket') {
    if (!info) return;
    const id = info.id;
    const e = host.edits;
    const cur: PocketEdit = { ...(e.pockets?.[id] ?? { kind: 'auto' }), ...patch };
    for (const k of Object.keys(cur) as (keyof PocketEdit)[]) if (cur[k] === undefined) delete cur[k];
    const pockets = { ...(e.pockets ?? {}) };
    if (cur.kind === 'auto' && Object.keys(cur).length === 1) delete pockets[id];
    else pockets[id] = cur;
    let next: Edits = { ...e, pockets };
    // (The deep site's own rooms belong to the pocket it was made for.)
    const shape = ['kind', 'deep', 'floors', 'theme'].some((k) => k in patch);
    if (shape && e.designs?.[yOf(id)]) {
      const designs = { ...e.designs };
      delete designs[yOf(id)];
      next = { ...next, designs };
    }
    host.applyEdits(next, { tool: what, id }, 'user');
  }

  return {
    get info() {
      return info;
    },
    get error() {
      return error;
    },
    sectionId,
    refresh,
    /** A kind: its own deep themes and depth are left to the kind (hand fields that don't fit are dropped). */
    setKind(kind: string) {
      const k = info?.kinds.find((x) => x.key === kind);
      set({ kind, theme: undefined, deep: k && !k.deep ? undefined : host.edits.pockets?.[info!.id]?.deep });
    },
    setDeep(deep: boolean) {
      set({ deep, floors: deep ? (info?.floors ?? 2) : undefined, theme: deep ? (info?.theme ?? undefined) : undefined });
    },
    setFloors: (floors: number) => set({ floors }),
    setTheme: (theme: string) => set({ theme }),
    setHidden: (hidden: boolean) => set({ hidden }),
    reroll() {
      if (info) set({ seed: (host.edits.pockets?.[info.id]?.seed ?? 0) + 1 });
    },
    /** Back to what the roll gave. */
    clear() {
      if (!info || !host.edits.pockets?.[info.id]) return;
      const pockets = { ...host.edits.pockets };
      delete pockets[info.id];
      const designs = { ...(host.edits.designs ?? {}) };
      delete designs[yOf(info.id)];
      host.applyEdits({ ...host.edits, pockets, designs }, { tool: 'clear_sewer_pocket', id: info.id }, 'user');
    },
    /** The view centred on the pocket's squares. */
    goTo() {
      const b = info?.box;
      if (b) host.view.flyTo({ cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, zoom: host.view.cam.zoom });
    },
    /** Down into the deep site (the designer then edits it like any site). */
    async openDeep() {
      const y = info?.y;
      if (!y) return;
      if (await host.view.enterBuilding(y)) setTimeout(() => host.go('edit', 'design'), 0);
    },
  };
}

export type PocketTools = ReturnType<typeof pocketTools>;
