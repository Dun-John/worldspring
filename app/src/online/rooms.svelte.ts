// The signed-in user's games on the room server, as the app (not one panel) keeps them: which one
// this tab hosts, and what that means for the world's copy on the server.
import { roomLink } from './online.svelte';
import { refreshLinked, server } from './worlds.svelte';

let was: { room: string; world: string | null } | null = null;

/**
 * The room this tab hosts now (null: none). While a room bound to a server world plays, the room
 * keeps that world in step and this tab doesn't save it (`server.room`); once the room is left, the
 * library's copy is brought up to date. Called whenever play changes: it acts only when the room does.
 */
export function syncHosted(room: string | null) {
  if (room === (was?.room ?? null)) return;
  const left = was;
  was = room ? { room, world: null } : null;
  server.room = null;
  if (left?.world) void refreshLinked(left.world);
  if (!room) return;
  const now = was!;
  roomLink(room).then(
    (l) => {
      if (was !== now) return;
      now.world = l.world_id;
      server.room = l.world_id ? room : null;
    },
    () => {},
  );
}
