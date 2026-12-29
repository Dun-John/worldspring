<script lang="ts">
  // Play's Online menu: the account and where this world's changes are kept (one row, SaveStatus; signing in is the Account dialog), hosting the world in a room,
  // its invite link, and who is seated. The other games (open, delete) are in World › Library.
  // Shows only on a site that serves rooms (the play bar's Online button needs `online.config`).
  import { onMount, untrack } from 'svelte';
  import { shell } from '../../ui/shell/layout.svelte';
  import { createRoom, kickSeat, listSeats, online, probeOnline, rotateInvite, spaceError, type RoomInfo, type SeatInfo } from '../../online/online.svelte';
  import { known, recall, refreshRooms, remember, roomPages, rooms, sessionLost, setPages } from '../../online/rooms.svelte';
  import { bindWorld, hooks, linked, openRoom, refreshServerWorlds, server } from '../../online/worlds.svelte';
  import { inviteLink } from '../joinroom';
  import SaveStatus from '../../ui/SaveStatus.svelte';
  import type { PlayController } from '../controller';

  interface Props {
    play: PlayController;
    /** Bumped whenever the play state or the controller changes. */
    version: number;
  }
  let { play, version }: Props = $props();

  const hosting = $derived((void version, play.hosting));
  const live = $derived((void version, new Set(play.seatsOnline().map((s) => s.id))));
  const link = $derived((void version, play.linkStatus));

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
    // (The game takes the name the world has in the account, when it has one.)
    const name = (l && linked(cur) && l.name) || `World ${cur.seed}`;
    const world = await bindWorld(name);
    const r = await createRoom(name, world);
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
    // (Only the secret's hash is kept on the server: a browser without it makes a new one.)
    let secret = known(room);
    const fresh = !secret;
    if (!secret) {
      secret = await rotateInvite(room);
      remember(room, secret);
    }
    const url = inviteLink(room, secret, (await roomPages(room)).player);
    try {
      await navigator.clipboard.writeText(url);
      note = fresh ? 'New invite link copied; earlier links no longer work.' : 'Invite link copied.';
    } catch {
      note = fresh ? `New invite link (earlier links no longer work): ${url}` : url;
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
  <div class="ws-opts">
    <SaveStatus row />
    {#if (online.lost || hosting) && !online.user}<div class="ws-hint warn">You were signed out.</div>{/if}
    {#if hosting}
      <div class="ws-opt">
        <span class="ws-opt-text" title={roomName(hosting)}><span>Hosting <b>{roomName(hosting)}</b></span></span>
        <button class="ws-btn" onclick={() => play.leaveRoom()}>Stop</button>
      </div>
      <div class="ws-opt">
        <span class="ws-opt-text"><span>Invite link</span>{#if !known(hosting)}<span class="ws-opt-sub">None made yet</span>{/if}</span>
        <button class="ws-btn" onclick={() => void copy(hosting!)} disabled={busy} title={known(hosting) ? 'Copy the invite link' : 'Make an invite link and copy it'}>Copy</button>
        <button class="ws-btn" onclick={() => (ask = { kind: 'rotate', id: hosting!, label: '' })} disabled={busy} title="The old link stops working; players already seated stay">New link</button>
      </div>
      {#if link === 'down'}<div class="ws-hint warn">Room link lost — reconnecting…</div>
      {:else if link === 'refused'}<div class="ws-hint warn">GM key refused: this window can’t run the room. Stop, then host or open it again.</div>{/if}
      {#if warn}<div class="ws-hint warn">This server has no copy of the map version this game was made with. Players may see a different map.</div>{/if}
    {:else}
      <div class="ws-opt">
        <span class="ws-opt-text"><span>Invite players</span><span class="ws-opt-sub">{!online.user ? 'Sign in first' : 'Host this world online; players join from a link'}</span></span>
        <button class="ws-btn" onclick={() => (online.user ? void host() : (shell.account = true))} disabled={busy || !online.user} title={online.user ? undefined : 'Sign in first'}>Host</button>
      </div>
    {/if}
    {#if ask}
      <div class="ws-opt ask" role="alertdialog">
        <span class="ws-opt-text">
          {#if ask.kind === 'rotate'}The old invite link will stop working. Players already seated stay.
          {:else}Remove {ask.label} from the game?{/if}
        </span>
        <button class="ws-btn danger" onclick={() => void confirmed()}>{ask.kind === 'rotate' ? 'New link' : 'Remove'}</button>
        <button class="ws-btn" onclick={() => (ask = null)}>Cancel</button>
      </div>
    {/if}
    {#if online.notice}<div class="ws-hint warn">{online.notice}</div>{/if}
    {#if error}<div class="ws-hint warn">{error}</div>{/if}
    {#if note}<div class="ws-hint note">{note}</div>{/if}
    {#if hosting}
      <div class="ws-opt-head">Seated</div>
      {#each seats as s (s.id)}
        <div class="ws-opt">
          <span class="dot" class:on={s.online || live.has(s.id)} title={s.online || live.has(s.id) ? 'Connected' : 'Not connected'}></span>
          <span class="ws-opt-text" title={s.name}>{s.name}</span>
          <button class="ws-btn" onclick={() => (ask = { kind: 'kick', id: s.id, label: s.name })} disabled={busy} title="Remove this player">Remove</button>
        </div>
      {:else}
        <div class="ws-hint">No one has joined yet. Send them the invite link.</div>
      {/each}
    {/if}
  </div>
{/if}

<style>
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
  .ask .ws-opt-text {
    white-space: normal;
    font-size: 12px;
  }
  .note {
    word-break: break-all;
    user-select: all;
  }
</style>
