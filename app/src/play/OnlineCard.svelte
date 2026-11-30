<script lang="ts">
  // The "Online game" block of Play's Players tab: host the world in a room, hand out the invite link,
  // and see who is seated. Signing in and the account are in the Account dialog (☰ › Account); the
  // other games (open, delete) are in World › Library. Shows only on a site that serves rooms.
  import { onMount, untrack } from 'svelte';
  import Icon from '../ui/Icon.svelte';
  import { shell } from '../ui/shell/layout.svelte';
  import { createRoom, kickSeat, listSeats, online, probeOnline, rotateInvite, spaceError, type RoomInfo, type SeatInfo } from '../online/online.svelte';
  import { known, recall, refreshRooms, remember, roomPages, rooms, sessionLost, setPages } from '../online/rooms.svelte';
  import { bindWorld, hooks, linked, openRoom, refreshServerWorlds, server } from '../online/worlds.svelte';
  import { inviteLink } from './joinroom';
  import type { PlayController } from './controller';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
  }
  let { play, version }: Props = $props();

  const hosting = $derived((void version, play.hosting));
  const live = $derived((void version, new Set(play.seatsOnline().map((s) => s.id))));

  let seats = $state<SeatInfo[]>([]);
  let busy = $state(false);
  let error = $state('');
  let note = $state('');
  /** A step that waits for a yes: a new invite, remove a player. */
  let ask = $state<{ kind: 'rotate' | 'kick'; id: string; label: string } | null>(null);

  const warn = $derived(hosting && rooms.pages[hosting] && !rooms.pages[hosting].served ? rooms.pages[hosting] : null);

  function fail(e: unknown) {
    const s = (e as { status?: number }).status;
    // (The session is gone: the card says so where it offers to sign in again.)
    if (s === 401) return void sessionLost();
    error = spaceError(s) ?? (s === 429 ? 'You have as many games or worlds as this server allows. Delete ones you no longer need.' : 'That did not work. Try again.');
  }
  async function run(f: () => Promise<void>) {
    busy = true;
    error = '';
    note = '';
    try {
      await f();
    } catch (e) {
      fail(e);
    }
    busy = false;
  }

  async function refreshSeats() {
    if (!hosting) return;
    try {
      seats = (await listSeats(hosting)).filter((s) => !s.kicked);
    } catch {
      /* the next poll tries again */
    }
  }

  onMount(() => {
    // (Whether this site serves rooms, and who is signed in: asked once per page.)
    void probeOnline();
    const t = setInterval(() => void refreshSeats(), 6000);
    return () => clearInterval(t);
  });
  $effect(() => {
    // (Signed in, here or in the Account dialog: the games are asked for.)
    if (online.user) void refreshRooms();
  });
  $effect(() => {
    // (Where the hosted room's pages are, for its invite link and the map-version warning, and the
    // invite this browser keeps for it.)
    const room = hosting;
    if (room) untrack(() => (recall(room), void roomPages(room).catch(() => {})));
  });
  $effect(() => {
    // (A player coming or going: the list is asked again.)
    void [hosting, live.size];
    if (hosting) void refreshSeats();
    else seats = [];
  });

  const host = () => run(async () => {
    const cur = hooks.current();
    if (!cur) return;
    // (A room of yours already holding this world is opened, not made twice.)
    const l = server.link;
    const have = l && linked(cur) ? rooms.list.find((x) => x.world_id === l.id) : rooms.list.find((x) => !x.world_id && x.hash === play.worldKey);
    if (have) return void (await open(have));
    const world = await bindWorld(`World ${cur.seed}`);
    const r = await createRoom(`World ${cur.seed}`, world);
    remember(r.room, r.invite);
    setPages(r.room, r);
    await refreshRooms();
    await refreshServerWorlds();
    if (r.gm !== import.meta.env.BASE_URL) return void (await open(rooms.list.find((x) => x.id === r.room) ?? { id: r.room, name: '', created: 0 }));
    play.host(r.room);
  });
  async function open(r: RoomInfo) {
    recall(r.id);
    const err = await openRoom(r.id, play);
    if (err) error = err;
  }
  const copy = (room: string) => run(async () => {
    let secret = known(room);
    if (!secret) {
      secret = await rotateInvite(room);
      remember(room, secret);
    }
    const link = inviteLink(room, secret, (await roomPages(room)).player);
    try {
      await navigator.clipboard.writeText(link);
      note = 'Invite link copied.';
    } catch {
      note = link;
    }
  });
  async function confirmed() {
    const a = ask;
    ask = null;
    if (!a) return;
    await run(async () => {
      if (a.kind === 'rotate') {
        remember(a.id, await rotateInvite(a.id));
        note = 'New invite link made. Copy it to share.';
      } else {
        await kickSeat(hosting ?? '', a.id);
        await refreshSeats();
      }
    });
  }
  const roomName = (id: string) => rooms.list.find((r) => r.id === id)?.name ?? 'this room';
</script>

{#if online.config}
  <section class="card">
    <div class="ws-label">Online game</div>
    {#if hosting}
      <div class="ws-row">
        <Icon name="users" size={16} /><span class="ws-grow cut">Hosting <b>{roomName(hosting)}</b></span>
        <button class="ws-btn quiet" onclick={() => play.leaveRoom()}>Stop</button>
      </div>
      <div class="ws-row">
        <button class="ws-btn ws-grow" onclick={() => void copy(hosting!)} disabled={busy}><Icon name="link" size={16} /> {known(hosting) ? 'Copy invite link' : 'Make invite link'}</button>
        <button class="ws-btn" onclick={() => (ask = { kind: 'rotate', id: hosting!, label: '' })} disabled={busy} title="The old link stops working; players already seated stay">New link</button>
      </div>
      {#if warn}<div class="ws-hint warn">This server has no copy of the map version this game was made with. Players may see a different map.</div>{/if}
      <div class="ws-label">Seated</div>
      {#each seats as s (s.id)}
        <div class="ws-row">
          <span class="dot" class:on={s.online || live.has(s.id)} title={s.online || live.has(s.id) ? 'Connected' : 'Not connected'}></span>
          <span class="ws-grow cut" title={s.name}>{s.name}</span>
          <button class="ws-btn quiet" onclick={() => (ask = { kind: 'kick', id: s.id, label: s.name })} disabled={busy} title="Remove this player">Kick</button>
        </div>
      {:else}
        <div class="ws-hint">No one has joined yet. Send them the invite link.</div>
      {/each}
    {:else if !online.user}
      {#if online.lost}<div class="ws-hint warn">You were signed out.</div>{/if}
      <button class="ws-btn primary" onclick={() => (shell.account = true)}><Icon name="user" size={16} /> Sign in to host online</button>
      <div class="ws-hint">Players on other screens can join a world you host.</div>
    {:else}
      <button class="ws-btn primary" onclick={() => void host()} disabled={busy}><Icon name="users" size={16} /> Host this world</button>
      {#if rooms.list.length}<div class="ws-hint">Your games are in World › Library.</div>{/if}
    {/if}
    {#if ask}
      <div class="ask" role="alertdialog">
        <span>
          {#if ask.kind === 'rotate'}The old invite link will stop working. Players already seated stay.
          {:else}Remove {ask.label} from the game?{/if}
        </span>
        <div class="ws-row">
          <button class="ws-btn danger" onclick={() => void confirmed()}>{ask.kind === 'rotate' ? 'Make a new link' : 'Remove'}</button>
          <button class="ws-btn quiet" onclick={() => (ask = null)}>Cancel</button>
        </div>
      </div>
    {/if}
    {#if online.notice}<div class="ws-hint warn">{online.notice}</div>{/if}
    {#if error}<div class="ws-hint warn">{error}</div>{/if}
    {#if hosting && !online.user}
      <div class="ws-row">
        <span class="ws-hint warn ws-grow">You were signed out.</span>
        <button class="ws-btn" onclick={() => (shell.account = true)}><Icon name="user" size={16} /> Sign in</button>
      </div>
    {/if}
    {#if note}<div class="ws-hint note">{note}</div>{/if}
  </section>
{/if}

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius);
    background: rgba(255, 255, 255, 0.35);
  }
  .cut {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ws-row :global(svg) {
    flex: none;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ink-3);
    opacity: 0.5;
    flex: none;
  }
  .dot.on {
    background: #3d8a4a;
    opacity: 1;
  }
  .ask {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius);
    font-size: 13px;
  }
  .note {
    word-break: break-all;
    user-select: all;
  }
</style>
