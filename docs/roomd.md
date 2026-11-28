# roomd: the room server for online play

`roomd` relays play between one GM and the players of a room over WebSockets. GMs sign in (an admin
password, or Discord or Google) and own their rooms; players join by the room's invite link and a
name, with no account. It never generates
anything: each browser builds the map from the world file. The server numbers the GM's ops into one
order, keeps the room's play (the GM's last snapshot and the ops since) in SQLite so players can join
late and rooms survive a restart, and removes from what players receive everything only the GM may
see.

## Running it

```
roomd create [--data DIR] [--name NAME]   # prints a room id, its GM key and its invite
roomd invite ROOM [--data DIR]            # a new invite for a room (the old one stops admitting players)
roomd set-password [--data DIR]           # stores the admin password, read from stdin
roomd serve [--listen 127.0.0.1:7782] [--data DIR] [--app DIR] [--origin URL]... [--max-per-ip N] [--trust-proxy] [--open-create]
```

- `--data DIR` (default `./roomd-data`): the SQLite file `roomd.sqlite` (rooms, play, accounts).
- `--listen` defaults to localhost. Put a TLS reverse proxy in front of it (see Deployment).
- `--app DIR`: serves a built app (`app/dist`) at `/`; a page load of `/r/<room>` (an invite link)
  gets its `index.html`.
- `--origin URL` (repeatable): only pages from these origins may connect (requests without an
  `Origin` header, i.e. not from a browser page, are let through). A page from one of them, or from
  `ROOMD_PUBLIC_URL`, may also act as the signed-in GM.
- `--max-per-ip N` (default 64): connections one address may hold.
- `--trust-proxy`: the client's address is taken from `CF-Connecting-IP` (else the last
  `X-Forwarded-For` entry), for the per-address limits behind a proxy or tunnel. Only with a proxy
  in front: otherwise clients can name any address.
- `--open-create`: **for development only.** `POST /api/rooms` without a session makes an ownerless
  room for anyone who asks (10 an hour per address) and returns `{"room", "gm_key", "invite"}`.

Room ids are 128 random bits; GM keys, invite secrets and session and seat tokens 256, all URL-safe
base64; only their SHA-256 is stored. Ctrl-C stops the server after every room has written what it
holds. Rooms made by `roomd create` have no owner: their GM authenticates with the GM key.

The app connects with `?room=ws://host:7782/r/<room id>`.

### Environment

| variable | |
|---|---|
| `ROOMD_PUBLIC_URL` | where browsers reach the server, e.g. `https://rooms.example.org` (no trailing `/`). The base of the sign-in redirects, and the origin allowed to act with the session cookie. Required for Discord and Google. |
| `ROOMD_ADMIN_PASSWORD` | stored (hashed) as the admin password on start when none is stored yet; `roomd set-password` replaces it. |
| `ROOMD_DISCORD_CLIENT_ID`, `ROOMD_DISCORD_CLIENT_SECRET` | both set: sign-in with Discord is on. |
| `ROOMD_GOOGLE_CLIENT_ID`, `ROOMD_GOOGLE_CLIENT_SECRET` | both set: sign-in with Google is on. |
| `ROOMD_<DISCORD\|GOOGLE>_AUTH_URL`, `_TOKEN_URL`, `_USER_URL` | replace a provider's endpoints (a test provider). |

## Accounts

Two ways for a GM to sign in; both may be on:

- **Admin password** (self-hosting): one local admin user. The password is stored as an argon2id
  hash (`roomd set-password`, or `ROOMD_ADMIN_PASSWORD` on first start). Logins are limited to 10
  tries per address in 15 minutes (a good one clears the count).
- **Discord or Google** (OAuth 2 authorization code with `state` and PKCE S256; Google through its
  OpenID Connect endpoints and userinfo, Discord through `/users/@me`; scopes `identify` and
  `openid profile`). No password is stored; a user is its provider and the provider's id for it,
  with the display name it gives. The `state` is kept on the server for 10 minutes and in a
  `roomd_oauth` cookie: a callback whose `state` is unknown, expired, for another provider, or not
  the browser's own is refused (400).

A sign-in starts a session: a random token in the cookie `roomd_session` (HttpOnly, SameSite=Lax,
Path=/, Secure unless `ROOMD_PUBLIC_URL` is plain http on localhost), its hash in the database. It
lasts 30 days from its last use (`GET /api/me` renews the cookie too).

### Endpoints

JSON in and out. State-changing requests (`POST`, `DELETE`) need an `X-Requested-With` header (any
value) or an `Origin` that is this host's or a trusted one (`ROOMD_PUBLIC_URL`, `--origin`), else
403. No CORS headers are sent: the app is served from the same origin.

| request | answer |
|---|---|
| `GET /api/config` | `{modes: ["password"?, "oauth"?], providers: ["discord"?, "google"?], version, open_create}` |
| `GET /api/me` | `{user: {id, name, provider} \| null}` (`provider` is `local` for the admin) |
| `POST /api/login {password}` | `{user}` and the session cookie; 401 wrong password, 429 too many tries |
| `POST /api/logout` | 204, the session ended and the cookie cleared |
| `GET /auth/<discord\|google>/start?next=/path` | 302 to the provider |
| `GET /auth/<provider>/callback` | 302 to `next` (a path on this site; default `/`) with the session cookie |
| `GET /api/rooms` | `{rooms: [{id, name, created}]}`: the user's rooms |
| `POST /api/rooms {name}` | `{room, name, invite}`: a new room the user owns (at most 100 each) |
| `DELETE /api/rooms/<id>` | 204: the room, its play and its seats deleted; its connections closed |
| `POST /api/rooms/<id>/invite` | `{invite}`: a new invite secret; the old one admits no one new, existing seats keep working |
| `GET /api/rooms/<id>/players` | `{players: [{id, name, created, kicked, online}]}` |
| `POST /api/rooms/<id>/kick {player}` | 204: the seat's connections closed, the seat refused from now on |

The room endpoints answer 401 without a session and 404 for a room the user doesn't own (rooms made
by `roomd create` have no owner). The invite link is `<app>/r/<room id>#<invite>`: the secret is in
the fragment, so it never reaches the server's or a proxy's logs.

### Deployment

- Run it behind TLS: a reverse proxy (Caddy, nginx) or a Cloudflare Tunnel (no open ports at home;
  it carries WebSockets). Listen on localhost, set `ROOMD_PUBLIC_URL` to the public `https://` URL,
  and pass `--trust-proxy` so the per-address limits see the real clients.
- **Discord:** in the Developer Portal make an application, then under OAuth2 add the redirect
  `<ROOMD_PUBLIC_URL>/auth/discord/callback`, and copy the client id and secret into
  `ROOMD_DISCORD_CLIENT_ID` and `ROOMD_DISCORD_CLIENT_SECRET`.
- **Google:** in the Google Cloud console make an OAuth client (type: web application) with the
  authorized redirect URI `<ROOMD_PUBLIC_URL>/auth/google/callback` (the OAuth consent screen needs
  only the `openid` and `profile` scopes), and copy its id and secret into `ROOMD_GOOGLE_CLIENT_ID`
  and `ROOMD_GOOGLE_CLIENT_SECRET`.
- Self-hosting for a group: the admin password alone is enough.
- Back up the data folder (one SQLite file in WAL mode: copy it with `sqlite3 roomd.sqlite .backup`).

## Wire format

One WebSocket per window at `/r/<room>` (unknown rooms: 404). Each text frame is one JSON envelope:

```
{ "from": "dm" | "player" | "server", "peer": "<name>", "m": <message>, "seq"?: <number> }
```

`m` is the app's play message (`app/src/play/channel.ts` `Msg`; ops are `app/src/play/state.ts`
`Op`). Byte arrays inside travel as `{ "$u8": "<base64>" }` and are passed on untouched. Frames are
at most 32 MB; a player's at most 64 KB.

- **`from` is set by the server.** Whatever a client puts there is ignored: a connection is a player
  (once joined) until it authenticates as the GM.
- **`peer`**: the name the client gives in its first frame (1–64 of `A-Z a-z 0-9 _ - .`), made unique
  in the room by a `~2`, `~3`… suffix when another connection has it (an invalid name is replaced by a
  random one). It stays the connection's name for its lifetime. Messages from the server itself carry
  the peer `roomd`.
- **`seq`**: on `op` messages, the op's number in the room (rising; players may see gaps where an op
  was not for them). On `snapshot` messages, the number of the last op before it: ops with a lower or
  equal `seq` are already in it.

## Roles

A connection's first frame says who it is. Until then (and within a minute) it is nothing: only
`join` and `auth` count, anything else is dropped.

### Players: `join`

A player sends, as `m` of its first frame, either

- `{ "t": "join", "invite": "<secret>", "name": "<name>" }` for a new seat: the room's current
  invite, and a name (control characters stripped, trimmed, at most 32 characters, not empty); or
- `{ "t": "join", "player": "<seat id>", "token": "<seat token>" }` to come back to its seat.

The server answers `{ "from": "server", "peer": "roomd", "m": { "t": "joined", "player", "name",
"token"? } }` (`token` only for a new seat: the client keeps it with the seat id; only its hash is
stored), or `{ "t": "join", "ok": false, "reason" }` and closes. Reasons: `invite` (wrong or rotated
invite), `name` (empty), `seat` (unknown seat or wrong token), `kicked`, `full` (256 seats a room),
`join` (neither form), `server`. A seat may have several connections (windows) at once.

Every message a joined player sends on carries `player` (its seat id) and `name` in the envelope
next to `peer`, so the GM can list its players from their `hello` and `bye`. A kicked seat's
connections are closed, the GM is sent a `bye` for each (with `player`), and the seat's token no
longer works. Rotating the invite doesn't touch seats.

### The GM: `auth`

A connection becomes the GM by sending `{ "t": "auth" }` (as `m`) when its `roomd_session` cookie's
user owns the room and the WebSocket request's `Origin` is `ROOMD_PUBLIC_URL` or a `--origin`
(another site's page could otherwise open the socket with the cookie), or `{ "t": "auth", "key":
"<gm key>" }` with the room's GM key (rooms from `roomd create`, scripts). The server answers it with
`{ "from": "server", "peer": "roomd", "m": { "t": "auth", "ok": true|false } }`.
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

From a joined connection only `hello`, `alive`, `bye`, `ping`, `ruler`, `picture?` and a token move (below) are
accepted, each rebuilt from the fields its kind has (`ping`: `loc`, `x`, `y`; `ruler`: `ruler`; `picture?`: `id`).
Anything else (other `op`s, `snapshot`, `edits`, a wrong key…) is dropped and counted.

- `op` `{ "t": "token", "token": { "id", "x", "y" } }`: a move of a token the GM gave that player (`owner` on the
  token is the seat's player id). The room tracks every token (hidden ones too) through the snapshot and the ops.
  Taken only when the token exists, is not hidden, is owned by that seat, `x` and `y` are finite numbers
  at most 64 squares from where it stands, and the seat sends at most 30 moves a second. The op that goes on
  is the stored token with only the new `x`, `y` (every other field of the message is ignored): numbered
  (`seq`), logged, sent to the GM (from `player`, with the seat's `player` and `name`) and to the other players
  (as an op from `dm`). Every `token` op, the GM's too, is answered to its sender with
  `{ "t": "ack", "id" }` (from `server`, no `seq`), in order with the ops the sender hears: a client counts its
  own token ops not yet acked per token and skips others' ops for that token meanwhile, so every client ends
  on the server's last token op. A refused player move is dropped and counted, and its `ack` carries the stored
  token (`token`), unless it is hidden or unknown.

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

One SQLite file in WAL mode: `rooms` (id, key hash, created, next seq, owner, name, invite hash),
`snapshots` (per room: seq, world, state, the other fields), `ops` (room, seq, op), `users` (id,
provider, subject, name, created), `sessions` (token hash, user, expires), `players` (seat id, room,
name, token hash, created, kicked), `settings` (the admin password's hash). Changes to it only add
tables and columns, so an older data folder opens as it is (its rooms have no invite until `roomd
invite`). A room loads on its first connection and is
put away after a minute with nobody in it. Writes are batched: about once a second, or at once after
256 ops, never a sync per op. Each room is one task that handles its messages one at a time, so
every player sees the same order.

## Limits

32 connections and 256 seats per room, 100 rooms per user, 64 connections per address (`--max-per-ip`), 32 MB per frame (64 KB from a player),
8192 messages queued per connection (a connection that falls further behind is closed).
