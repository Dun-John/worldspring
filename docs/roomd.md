# roomd: the room server for online play

`roomd` relays play between one GM and the players of a room over WebSockets. It never generates
anything: each browser builds the map from the world file. The server numbers the GM's ops into one
order, keeps the room's play (the GM's last snapshot and the ops since) in SQLite so players can join
late and rooms survive a restart, and removes from what players receive everything only the GM may
see.

## Running it

```
roomd create [--data DIR]          # prints a room id and its GM key
roomd serve [--listen 127.0.0.1:7782] [--data DIR] [--open-create] [--app DIR] [--origin URL]... [--max-per-ip N]
```

- `--data DIR` (default `./roomd-data`): the SQLite file `roomd.sqlite` (rooms, snapshots, op logs).
- `--listen` defaults to localhost. Put a TLS reverse proxy in front of it to serve `wss://`.
- `--open-create`: `POST /api/rooms` makes a room for anyone who asks (10 an hour per address) and
  returns `{"room": "<id>", "gm_key": "<key>"}`. Off by default (it is replaced by accounts later).
- `--app DIR`: serves a built app (`app/dist`) at `/`.
- `--origin URL` (repeatable): only pages from these origins may connect (requests without an
  `Origin` header, i.e. not from a browser page, are let through).
- `--max-per-ip N` (default 64): connections one address may hold.

Room ids are 128 random bits and GM keys 256, both URL-safe base64; only a SHA-256 of the key is
stored. Ctrl-C stops the server after every room has written what it holds.

The app connects with `?room=ws://host:7782/r/<room id>`.

## Wire format

One WebSocket per window at `/r/<room>` (unknown rooms: 404). Each text frame is one JSON envelope:

```
{ "from": "dm" | "player" | "server", "peer": "<name>", "m": <message>, "seq"?: <number> }
```

`m` is the app's play message (`app/src/play/channel.ts` `Msg`; ops are `app/src/play/state.ts`
`Op`). Byte arrays inside travel as `{ "$u8": "<base64>" }` and are passed on untouched. Frames are
at most 32 MB; a player's at most 64 KB.

- **`from` is set by the server.** Whatever a client puts there is ignored: a connection is a player
  until it authenticates as the GM.
- **`peer`**: the name the client gives in its first frame (1–64 of `A-Z a-z 0-9 _ - .`), made unique
  in the room by a `~2`, `~3`… suffix when another connection has it (an invalid name is replaced by a
  random one). It stays the connection's name for its lifetime. Messages from the server itself carry
  the peer `roomd`.
- **`seq`**: on `op` messages, the op's number in the room (rising; players may see gaps where an op
  was not for them). On `snapshot` messages, the number of the last op before it: ops with a lower or
  equal `seq` are already in it.

## Roles

A connection becomes the GM by sending `{ "t": "auth", "key": "<gm key>" }` (as `m`). The server
answers it with `{ "from": "server", "peer": "roomd", "m": { "t": "auth", "ok": true|false } }`.
Five wrong keys close the connection.
When the room holds play (a stored snapshot), the answer is `{ "t": "auth", "ok": true, "stored": true }`
and is followed, to that GM only, by `{ "t": "stored", "world", "state", "ops": [...], "hash"?, ...the
snapshot's other fields }` (unfiltered: the snapshot and the ops since, not yet applied). A GM window
whose own session for the same world (`hash`, which the app puts in its snapshots) is empty adopts it
and saves it locally instead of pushing its own state, so a fresh browser profile cannot wipe the
room; otherwise the GM's snapshot wins as before. For another world the GM's replaces the room's
(with a console warning). The app holds its own first snapshot until the `stored` message is handled.
A refused key is removed from the browser's storage. Several GM connections may be open at once (they don't hear
each other). When a GM authenticates, the players are sent `{ "t": "dm" }` (from `dm`); when it goes,
they are told nothing.

### From the GM

| message | what the server does |
|---|---|
| `snapshot` | becomes the room's snapshot (the op log starts again); sent to players filtered, with `seq` |
| `op` | numbered (`seq`), logged, sent to players filtered |
| `edits` | replaces the snapshot's world; sent to players filtered |
| `scene`, `camera`, `vision` | stored in the snapshot's field of that name; forwarded |
| `mode`, `places` | their `on` stored as the snapshot's `on` / `places`; forwarded |
| `ping`, `ruler`, `dm`, `bye` | forwarded to players |
| `picture` | to the player whose peer is its `to` field, if it has one; else to every player |
| anything else | dropped |

### From a player

Only `hello`, `alive`, `bye`, `ping`, `ruler` and `picture?` are accepted, each rebuilt from the
fields its kind has (`ping`: `loc`, `x`, `y`; `ruler`: `ruler`; `picture?`: `id`). Anything else
(`op`, `snapshot`, `edits`, a wrong key…) is dropped and counted.

- `hello`: the server answers that player itself with the stored snapshot (filtered) and then every
  logged op since (filtered, in order, with their `seq`), so a player can join while the GM is away.
  A token hidden *now* leaves no trace in it: its earlier `token` ops (name, old positions) are
  dropped, and one `untoken` is sent only if the snapshot as players see it had the token. One shown
  again after hiding arrives as a plain token, so the catch-up ends with the shown state.
  The hello is also passed to the GM.
- `alive`, `bye`, `picture?`: to the GM only.
- `ping`, `ruler`: to everyone else in the room (the GM and the other players).
- A player whose connection ends without a `bye` is announced to the GM with a `bye` in its name.

### Compaction

When the op log passes 2000 ops or 16 MB, the GM is sent `{ "t": "hello" }` from peer `roomd` (again
after 30 s if no snapshot came), and answers with a fresh snapshot, which resets the log.

## What players never receive

All filtering is in `crates/roomd/src/filter.rs`:

- The world's `edits.notes`, `edits.npcs` and `edits.plots` (in snapshots, `edits` and catch-up),
  as the app's own players' window drops them.
- Hidden tokens (`hidden` truthy): left out of a snapshot's `state.tokens`. A `token` op for a hidden
  token reaches players as `{ "t": "untoken", "id" }` if they held it, or not at all; a token shown
  again arrives as a plain `token` op; an `untoken` reaches them only if they held it. A `reset`
  clears what they hold.

### Known leaks

Not hidden from a player who reads the socket or runs the generator:

- **Anything generated** (secret doors not yet found, secret sites' ways in, generated traps and
  hidden hazards): the world file is all a player's browser needs to build the map, so it can be
  computed from it. The fix, if it matters, is secrets the GM places, kept out of the players' world.
- **Hazard and sprite rules in the edits** (`edits.sprites`, placed objects, site designs): sent as
  they are, since the players' map is built from them.
- **The ids in `edits.hidden`** (names the GM hid): the players' map needs them to leave those out.
- **Vision**: the bitmap players get is computed by the GM's window without hidden tokens' light and sight
  (so is what it reveals in the fog). The GM's own view still counts them.
- **`camera.target`** can name a hidden token's id (not its place: players don't hold it).
- **Shapes and doors** have no hidden state: every shape and door state is sent.
- **Pictures**: the GM's window answers `picture?` only for ids of tokens not hidden and ids that appear in the
  players' world file; both can still be fetched by a player who names the id.

## Storage

One SQLite file in WAL mode: `rooms` (id, key hash, created, next seq), `snapshots` (per room: seq,
world, state, the other fields), `ops` (room, seq, op). A room loads on its first connection and is
put away after a minute with nobody in it. Writes are batched: about once a second, or at once after
256 ops, never a sync per op. Each room is one task that handles its messages one at a time, so
every player sees the same order.

## Limits

32 connections per room, 64 per address (`--max-per-ip`), 32 MB per frame (64 KB from a player),
8192 messages queued per connection (a connection that falls further behind is closed).
