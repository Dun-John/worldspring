<script lang="ts">
  // The "Online game" card of the Play panel: sign in to the site that serves this app, host the world
  // in a room, and hand out the invite link. Shows only on a site that serves rooms.
  import { onMount } from 'svelte';
  import Icon from '../ui/Icon.svelte';
  import { createRoom, deleteAccount, deleteRoom, kickSeat, listRooms, listSeats, login, logout, online, probeOnline, roomLink, spaceError, rotateInvite, signInUrl, type RoomInfo, type RoomPages, type SeatInfo } from '../online/online.svelte';
  import { bindWorld, hooks, linked, openRoom, refreshLinked, refreshServerWorlds, server } from '../online/worlds.svelte';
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

  let password = $state('');
  let rooms = $state<RoomInfo[]>([]);
  let seats = $state<SeatInfo[]>([]);
  let busy = $state(false);
  let error = $state('');
  let note = $state('');
  /** A step that waits for a yes: delete a room, a new invite, remove a player, delete the account. */
  let ask = $state<{ kind: 'delete' | 'rotate' | 'kick' | 'account'; id: string; label: string } | null>(null);
  /** The invite secrets this browser knows (the server keeps only their hash). */
  let invites = $state<Record<string, string>>({});

  /** Where each room's pages are (its generator's build), as the server says. */
  let pages = $state<Record<string, RoomPages>>({});
  const warn = $derived(hosting && pages[hosting] && !pages[hosting].served ? pages[hosting] : null);

  const keyOf = (room: string) => `worldspring-invite:${room}`;
  const known = (room: string) => invites[room] ?? null;
  function remember(room: string, secret: string) {
    invites[room] = secret;
    try {
      localStorage.setItem(keyOf(room), secret);
    } catch {
      /* no storage */
    }
  }
  function recall(room: string) {
    try {
      const s = localStorage.getItem(keyOf(room));
      if (s) invites[room] = s;
    } catch {
      /* no storage */
    }
  }
  function forget(room: string) {
    delete invites[room];
    try {
      localStorage.removeItem(keyOf(room));
    } catch {
      /* no storage */
    }
  }

  function fail(e: unknown) {
    const s = (e as { status?: number }).status;
    error = spaceError(s) ?? (s === 401 ? 'The password is not right, or you were signed out.' : s === 429 ? 'Too many tries. Wait a few minutes.' : 'That did not work. Try again.');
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

  async function refreshRooms() {
    try {
      rooms = await listRooms();
    } catch {
      rooms = [];
    }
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
    void probeOnline().then(() => online.user && refreshRooms());
    const t = setInterval(() => void refreshSeats(), 6000);
    return () => clearInterval(t);
  });
  let was: { room: string; world: string | null } | null = null;
  $effect(() => {
    // While a bound room plays it keeps its world on the server in step: this tab doesn't save it. After
    // the room, the library's copy is brought up to date.
    const room = hosting;
    if (room) {
      const w = rooms.find((r) => r.id === room)?.world_id ?? null;
      was = { room, world: w };
      server.room = w ? room : null;
      if (!pages[room]) void roomLink(room).then((l) => (pages[room] = l)).catch(() => {});
    } else if (was) {
      const w = was.world;
      was = null;
      server.room = null;
      if (w) void refreshLinked(w);
    }
  });
  $effect(() => {
    // (A player coming or going: the list is asked again.)
    void [hosting, live.size];
    if (hosting) void refreshSeats();
    else seats = [];
  });

  const signIn = () => run(async () => {
    await login(password);
    password = '';
    await refreshRooms();
  });
  const signOut = () => run(async () => {
    play.leaveRoom();
    await logout();
    rooms = [];
  });
  const host = () => run(async () => {
    const cur = hooks.current();
    if (!cur) return;
    // (A room of yours already holding this world is opened, not made twice.)
    const l = server.link;
    const have = l && linked(cur) ? rooms.find((x) => x.world_id === l.id) : rooms.find((x) => !x.world_id && x.hash === play.worldKey);
    if (have) return void (await open(have));
    const world = await bindWorld(`World ${cur.seed}`);
    const r = await createRoom(`World ${cur.seed}`, world);
    remember(r.room, r.invite);
    pages[r.room] = r;
    await refreshRooms();
    await refreshServerWorlds();
    if (r.gm !== import.meta.env.BASE_URL) return void (await open(rooms.find((x) => x.id === r.room) ?? { id: r.room, name: '', created: 0 }));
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
    pages[room] ??= await roomLink(room);
    const link = inviteLink(room, secret, pages[room].player);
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
      if (a.kind === 'delete') {
        if (hosting === a.id) play.leaveRoom();
        await deleteRoom(a.id);
        forget(a.id);
        await refreshRooms();
      } else if (a.kind === 'account') {
        play.leaveRoom();
        await deleteAccount();
        for (const r of rooms) forget(r.id);
        rooms = [];
        server.link = null;
        server.list = [];
        note = 'Your account and everything it kept on this server are deleted.';
      } else if (a.kind === 'rotate') {
        remember(a.id, await rotateInvite(a.id));
        note = 'New invite link made. Copy it to share.';
      } else {
        await kickSeat(hosting ?? '', a.id);
        await refreshSeats();
      }
    });
  }
  const roomName = (id: string) => rooms.find((r) => r.id === id)?.name ?? 'this room';
</script>

{#if online.config}
  <section class="card">
    <div class="ws-label">Online game</div>
    {#if !online.user}
      {#each online.config.providers as p (p)}
        <a class="ws-btn" href={signInUrl(p)}><Icon name="user" size={16} /> Sign in with {p === 'discord' ? 'Discord' : p === 'google' ? 'Google' : p}</a>
      {/each}
      {#if online.config.modes.includes('password')}
        <form class="ws-row" onsubmit={(e) => (e.preventDefault(), void signIn())}>
          <input class="ws-input ws-grow" type="password" placeholder="Password" autocomplete="current-password" bind:value={password} aria-label="Password" />
          <button class="ws-btn primary" type="submit" disabled={busy || !password}>Sign in</button>
        </form>
      {/if}
      <div class="ws-hint">Sign in to host this world for players on other screens.</div>
    {:else}
      <div class="ws-row">
        <span class="ws-grow cut">Signed in as <b>{online.user.name}</b></span>
        <button class="ws-btn quiet" onclick={() => void signOut()} disabled={busy}>Sign out</button>
      </div>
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
        <div class="ws-label">Players</div>
        {#each seats as s (s.id)}
          <div class="ws-row">
            <span class="dot" class:on={s.online || live.has(s.id)} title={s.online || live.has(s.id) ? 'Connected' : 'Not connected'}></span>
            <span class="ws-grow cut" title={s.name}>{s.name}</span>
            <button class="ws-btn quiet" onclick={() => (ask = { kind: 'kick', id: s.id, label: s.name })} disabled={busy} title="Remove this player">Kick</button>
          </div>
        {:else}
          <div class="ws-hint">No one has joined yet. Send them the invite link.</div>
        {/each}
      {:else}
        <button class="ws-btn primary" onclick={() => void host()} disabled={busy}><Icon name="users" size={16} /> Host this world</button>
        {#if rooms.length}
          <div class="ws-label">Your games</div>
          {#each rooms as r (r.id)}
            <div class="ws-row">
              <span class="ws-grow cut" title={r.name}>{r.name}</span>
              <button class="ws-btn" onclick={() => void run(() => open(r))} disabled={busy} title="Open this game's world and host it">Open</button>
              <button class="ws-btn quiet danger" onclick={() => (ask = { kind: 'delete', id: r.id, label: r.name })} disabled={busy} aria-label="Delete {r.name}"><Icon name="trash" size={16} /></button>
            </div>
          {/each}
        {/if}
        <button class="ws-btn quiet danger" onclick={() => (ask = { kind: 'account', id: '', label: '' })} disabled={busy}>Delete account</button>
      {/if}
    {/if}
    {#if ask}
      <div class="ask" role="alertdialog">
        <span>
          {#if ask.kind === 'delete'}Delete {ask.label} and everything in it?
          {:else if ask.kind === 'rotate'}The old invite link will stop working. Players already seated stay.
          {:else if ask.kind === 'account'}Delete your account on this server? Your games, their players' seats, your saved worlds and your pictures here are deleted, and you are signed out. This can't be undone. Worlds saved in this browser stay.
          {:else}Remove {ask.label} from the game?{/if}
        </span>
        <div class="ws-row">
          <button class="ws-btn danger" onclick={() => void confirmed()}>{ask.kind === 'delete' ? 'Delete' : ask.kind === 'rotate' ? 'Make a new link' : ask.kind === 'account' ? 'Delete account' : 'Remove'}</button>
          <button class="ws-btn quiet" onclick={() => (ask = null)}>Cancel</button>
        </div>
      </div>
    {/if}
    {#if online.notice}<div class="ws-hint warn">{online.notice}</div>{/if}
    {#if error}<div class="ws-hint warn">{error}</div>{/if}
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
  .ws-btn.quiet.danger {
    color: var(--danger);
  }
  .ws-btn.quiet.danger:hover:not(:disabled) {
    background: var(--btn-hover);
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
  a.ws-btn {
    text-decoration: none;
    display: inline-flex;
    justify-content: center;
  }
</style>
