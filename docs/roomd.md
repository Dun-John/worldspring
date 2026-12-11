# roomd: the room server for online play

`roomd` relays play between one GM and the players of a room over WebSockets. GMs sign in (an admin
password, or Discord or Google) and own their rooms; players join by the room's invite link and a
name, with no account. It never generates
anything: each browser builds the map from the world file. The server numbers the GM's ops into one
order, keeps the room's play (the GM's last snapshot and the ops since) in SQLite so players can join
late and rooms survive a restart, and removes from what players receive everything only the GM may
see. Signed-in users also keep their worlds on it (a room plays one of them and keeps it up to date)
and their pictures (by content hash, served only to the rooms that use them).

## Running it

```
roomd create [--data DIR] [--name NAME]   # prints a room id, its GM key and its invite
roomd invite ROOM [--data DIR]            # a new invite for a room (the old one stops admitting players)
roomd set-password [--data DIR]           # stores the admin password, read from stdin
roomd serve [--listen 127.0.0.1:7782] [--data DIR] [--app DIR] [--origin URL]... [--max-per-ip N]
            [--max-picture-mb 5] [--quota-mb 500] [--max-data-mb N] [--trust-proxy] [--open-create]
```

- `--data DIR` (default `./roomd-data`): the SQLite file `roomd.sqlite` (rooms, play, accounts,
  worlds) and the pictures (`assets/<id>`).
- `--listen` defaults to localhost. Put a TLS reverse proxy in front of it (see Deployment).
- `--app DIR`: serves a built app (`app/dist`) at `/`; a page load of `/r/<room>` (an invite link)
  gets its `index.html`. HTML pages carry `Cache-Control: no-cache`, so a browser revalidates and never runs a stale
  `index.html` after an update. It may hold older generators' builds too (see Generator versions).
- `--origin URL` (repeatable): only pages from these origins may connect (requests without an
  `Origin` header, i.e. not from a browser page, are let through). A page from one of them, or from
  `ROOMD_PUBLIC_URL`, may also act as the signed-in GM.
- `--max-per-ip N` (default 64): connections one address may hold.
- `--max-picture-mb N` (default 5): the largest picture taken.
- `--quota-mb N` (default 500): what one user may keep in all: their pictures, saved worlds and their
  rooms' stored play. Past it, a new picture, world, room or a save that grows a world is refused
  (413; pictures `{error: "quota", used, quota}`); a save that shrinks a world is still taken.
- `--max-data-mb N` (default 0, no cap): the most the data folder (database and pictures) may hold,
  measured every 30 s. Past it, every new picture, world, world save and room is refused (507;
  pictures `{error: "full"}`), and a room whose owner is over quota stops saving its play (it keeps
  playing; its changes stay in memory until there is room, and are lost if the room closes first).
  A server open to anyone should set it.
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

JSON in and out. State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) need an `X-Requested-With` header (any
value) or an `Origin` that is this host's or a trusted one (`ROOMD_PUBLIC_URL`, `--origin`), else
403. No CORS headers are sent: the app is served from the same origin.

Every response (pages too) carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`,
`Referrer-Policy: same-origin`, a `Permissions-Policy` that turns off camera, microphone and location, and a
`Content-Security-Policy` (`CSP` in `lib.rs`): scripts and WebAssembly from this server only (`'unsafe-eval'`
because PixiJS builds its shader code at run time), pictures, extension panels and other rooms over
https/wss, nothing framing it from another site. `Strict-Transport-Security` (one year) is added when
`ROOMD_PUBLIC_URL` is https.

| request | answer |
|---|---|
| `GET /api/config` | `{modes: ["password"?, "oauth"?], providers: ["discord"?, "google"?], version, open_create, max_picture}` (bytes) |
| `GET /api/me` | `{user: {id, name, provider} \| null, storage?}` (`provider` is `local` for the admin); signed in, `storage: {used, quota, pictures, worlds, games}` in bytes (`games`: their rooms' play; the three add up to `used`), or null if it couldn't be read |
| `POST /api/login {password}` | `{user}` and the session cookie; 401 wrong password, 429 too many tries |
| `POST /api/logout` | 204, the session ended and the cookie cleared |
| `DELETE /api/me` | 204: the account deleted with its rooms (play, seats; connections closed), worlds, sessions and the pictures no other account uploaded; the cookie cleared |
| `GET /auth/<discord\|google>/start?next=/path` | 302 to the provider |
| `GET /auth/<provider>/callback` | 302 to `next` (a path on this site; default `/`) with the session cookie |
| `GET /api/rooms` | `{rooms: [{id, name, created, world_id, gen, hash?}]}`: the user's rooms (`gen`: the generator version of its world; `hash`: the stored play's world) |
| `POST /api/rooms {name, world_id?}` | `{room, name, invite, world_id, gen, ...pages}`: a new room the user owns (at most 100 each), playing one of the user's worlds (another's: 404); 413 when the user is over quota, 507 when the server is full |
| `DELETE /api/rooms/<id>` | 204: the room, its play and its seats deleted; its connections closed |
| `POST /api/rooms/<id>/invite` | `{invite, ...pages}`: a new invite secret; the old one admits no one new, existing seats keep working |
| `GET /api/rooms/<id>/link` | `{world_id, ...pages}`: the pages for the room's generator (Generator versions) |
| `GET /api/rooms/<id>/players` | `{players: [{id, name, created, kicked, online}]}` |
| `POST /api/rooms/<id>/kick {player}` | 204: the seat's connections closed, the seat refused from now on |

The room endpoints answer 401 without a session and 404 for a room the user doesn't own (rooms made
by `roomd create` have no owner). The invite link is `<origin><player>?room=<room id>#invite=<invite>`
(`player` from the pages; `/r/<room id>#<invite>` still opens the root build): the secret is in the
fragment, so it never reaches the server's or a proxy's logs.

### Worlds

A signed-in user's world files, owner only (another user's world is a 404). Each has a `revision`
that every stored change raises by one. A world file is a JSON object with an integer
`gen_version` (else 400), at most 16 MB (a bare 413); 500 worlds per user. A new world or a save that grows one is refused with
413 `{error: "quota"}` past the user's quota and 507 when the server is full (`--quota-mb`, `--max-data-mb`).

| request | answer |
|---|---|
| `GET /api/worlds` | `{worlds: [{id, name, gen, updated, revision}]}`, the last changed first |
| `GET /api/worlds/<id>` | `{id, name, gen, updated, revision, file}` |
| `POST /api/worlds {name, file}` | `{id, revision: 1}` |
| `PUT /api/worlds/<id> {file, base_revision}` | `{revision}`; 409 `{revision, file}` (the current ones, nothing stored) when `base_revision` is not the current revision: the client merges its changes into `file` (the edits travel as `EditOp`s, `app/src/sync/ops.ts`) and puts again over `revision`; 409 `{error: "hosted"}` (nothing stored) while a room of the user's bound to it is played: a GM or an owner is in it, or its world is still to be written |
| `PATCH /api/worlds/<id> {name}` | 204 |
| `DELETE /api/worlds/<id>` | 204; its rooms keep their play, bound to no world |

A room bound to a world keeps it up to date: when the room writes (about once a second) a GM
`snapshot` or `edits` whose world differs from the stored file, the world gets that file (as the GM
sent it, unfiltered) as a new revision, and the room its `gen_version`. So while a GM plays a bound
room, the app doesn't put the world itself, and a put from elsewhere (another tab, another device)
gets 409 `{error: "hosted"}`: the room's next write would put the GM's file over it. The app stops
autosaving that world then ("A game is keeping this world"). The room plays whatever world its GM
sends: open the bound one.

### Pictures

Custom sprites, NPC portraits and token pictures, stored once by content: the id is the lowercase
hex of the first 16 bytes of the picture's SHA-256 (as `app/src/world/assets.ts` makes them; its
64-bit fallback ids are refused). Files are kept at `<data>/assets/<id>`.

| request | answer |
|---|---|
| `PUT /api/assets/<id>` (signed in; the body is the picture's bytes) | `{id, size, used, quota}` (bytes). 400 `{error: "id"\|"hash"}` (not a SHA-256 id, or not these bytes'), 415 `{error: "type"}` (not a PNG, JPEG, WebP or GIF by its first bytes), 413 `{error: "size"}` (over `--max-picture-mb`) or `{error: "quota", used, quota}`, 507 `{error: "full"}` (`--max-data-mb`) |
| `GET`, `HEAD /api/assets/<id>` | the picture, or 404 to whoever may not see it |

A user's quota counts each distinct picture they uploaded once (with their worlds and rooms' play); one already stored (by anyone) is
not stored again, but uploading it counts it for that user too (its bytes must still be sent: an
upload proves the uploader has the picture). A picture is served to:

- its uploaders (by session);
- the GM of a room (session of the room's owner, and `X-Room: <room id>`) whose world or tokens
  refer to it;
- a seated player (`X-Seat: <room id>.<seat id>.<seat token>`, from the `joined` answer; players
  have no cookie) of a room whose world or tokens *as players receive them* refer to it.

A room refers to a picture when its stored world's edits do (`sprites` keys, objects placed as
`s:<id>`, and for the GM NPC portraits; `assetIds` in the app) or a token's `image` is
`img-a-<id>` (or the id itself), not hidden for players. The live room is asked when it runs (so
a picture just put on a token is served at once), else its stored play is read. Answers carry the
sniffed `Content-Type`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox` and
`Cache-Control: private, max-age=31536000, immutable`.

Token pictures in a hosted room are pictures like these: the app stores them under
`img-a-<asset id>` (the prefix it already uses for pictures copied from the world's) and uploads
the bytes as that asset, so players fetch them from the server.

### Generator versions

A player's browser must run the generator the room's world was made with, or its map differs. A
room's `gen` is its world's `gen_version`; the pages for it (`pages` above) are
`{gen, latest, gm, player, served}`:

- `latest`: the generator the root build of `--app` is for, read on each request from
  `<app>/versions.json` (`{latest, kept}`, as `scripts/publish.mjs` writes it), else `<app>/gen.json`
  (`{gen}`); null without either (or without `--app`).
- `gen` equal to `latest`, or either unknown: `gm` `/`, `player` `/player.html`.
- Otherwise the build kept for it, when `<app>/v<gen>/player.html` exists: `gm` `/v<gen>/`, `player`
  `/v<gen>/player.html`. When it doesn't, the root pages with `served: false` (the app should warn
  that the map may not match).

A self-hoster lays out `--app` as the published site is laid out, with every build's base set for
where it is served from (`WS_BASE`, and `VITE_SITE_ROOT=/` so each finds the root):

```
app/                      the newest build (WS_BASE=/), with versions.json {"latest": 66, "kept": [65, 66]}
app/v65/                  generator 0.65's build (from that version's source, WS_BASE=/v65/)
app/v66/                  optional: the newest again under its version
```

The GitHub Pages site's builds are built for `/worldspring/…` and can't be copied as they are.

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
- Docker image, compose file, backups, hardening and upgrades: [selfhost.md](selfhost.md).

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
connections are closed, the GM is sent a `bye` for each (with `player`), its tokens lose their
`owner` (see `claim`), and the seat's token no longer works. Rotating the invite doesn't touch seats.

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
room; otherwise the GM's snapshot wins as before. A GM window whose link dropped and came back first takes
from it what players did meanwhile: a token's `x`, `y` or `owner` that the room changed since the link went
(and the window didn't) is taken onto the window's play before its snapshot goes out. For another world the GM's replaces the room's
(with a console warning). The app holds its own first snapshot until the `stored` message is handled.
A refused key is removed from the browser's storage. Several GM connections may be open at once (they don't hear
each other). When a GM authenticates, the players are sent `{ "t": "dm" }` (from `dm`); when it goes,
they are told nothing.

### From the GM

| message | what the server does |
|---|---|
| `snapshot` | becomes the room's snapshot (the op log starts again; its world the bound world's); sent to players filtered, with `seq` |
| `op` | numbered (`seq`), logged, sent to players filtered |
| `edits` | replaces the snapshot's world (and the bound world's); sent to players filtered |
| `scene`, `camera`, `vision` | stored in the snapshot's field of that name; forwarded. A `vision` is also kept in the snapshot's `visions` object by its location (`vision.loc`; the last 24), so a late joiner gets each location's; `vision: null` with a `loc` drops that location's, without one all of them |
| `mode`, `places` | their `on` stored as the snapshot's `on` / `places`; forwarded |
| `ping`, `ruler`, `dm`, `bye` | forwarded to players |
| `ext` | ephemeral extension message, to everyone else in the room (GMs and players); `data` at most 16384 chars of JSON, else dropped |
| `picture` | to the player whose peer is its `to` field, if it has one; else to every player |
| anything else | dropped |

### From a player

From a joined connection only `hello`, `alive`, `bye`, `ping`, `ruler`, `picture?`, `ext`, `claim`, `release` and a
token move or token `meta` (below) are accepted, each rebuilt from the fields its kind has (`ping`: `loc`, `x`, `y`; `ruler`: `ruler`; `picture?`: `id`).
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

- `op` `{ "t": "meta", "ext", "value", "token" }`: an extension's data on a token (`value` null deletes it; at
  most 16384 chars of JSON). Taken only for a token the seat owns and that is not hidden (the move checks, and
  the same 30 a second), and only these four fields are kept. Numbered, logged, sent and acked exactly like a
  move; a refusal is dropped and counted, its `ack` carrying the stored token. A `meta` without `token` (the
  room's or a shape's) and `exts` are refused.
- `claim` `{ "t": "claim", "token" }`: the seat takes a player character. Taken only when the token exists, is not
  hidden, has `pc` set (the GM marks claimable PCs) and has no `owner` or already this seat's. The room's token
  with `owner` set to the seat goes on as a `token` op: numbered, logged, sent to the GM (from `player`, with
  `player` and `name`, as a move) and to every player connection, the claimer's too (as an op from `dm`). The
  claimer is then answered `{ "t": "claimed", "ok": true, "token" }` (from `server`), or, refused (dropped and
  counted, nothing logged), `{ "t": "claimed", "ok": false, "token", "reason" }` with the reason `unknown`,
  `hidden`, `notpc`, `taken` (another seat has it; two claims at once: the first wins) or `busy` (claims and
  releases count against the 30 moves a second). A seat may hold several tokens. The GM gives and takes tokens
  as before (a `token` op with another `owner`, or none). A kicked seat's tokens are given back as its `release`
  would: each goes on without `owner` as a `token` op (to the GM from `player` with the seat's `player`).
- `release` `{ "t": "release", "token" }`: the seat gives back a token it owns (any, not only a PC): the token
  without `owner` goes on as for `claim`, answered with `{ "t": "released", "ok", "token", "reason"? }` (reasons
  as above, and `notyours`).
- `ext` `{ "t": "ext", "ext", "data" }`: ephemeral, never stored; `ext` a string, `data` at most 16384 chars of
  JSON, at most 10 a second per connection (extra dropped and counted). Sent to everyone else in the room
  (GMs and players) in the player's envelope, as a ping. See [extensions.md](extensions.md).
- `hello`: the server answers that player itself with the stored snapshot (filtered) and then every
  logged op since (filtered, in order, with their `seq`), so a player can join while the GM is away.
  A token hidden *now* leaves no trace in it: its earlier `token` ops (name, old positions) are
  dropped, and one `untoken` is sent only if the snapshot as players see it had the token. One shown
  again after hiding arrives as a plain token, so the catch-up ends with the shown state.
  The hello is also passed to the GM (the app's GM window doesn't answer it with a snapshot: that would go
  to every player).
- `alive`, `bye`, `picture?`: to the GM only.
- `ping`, `ruler`: to everyone else in the room (the GM and the other players).
- A player whose connection ends without a `bye` is announced to the GM with a `bye` in its name.

### Extension data

GM ops `meta` (token, shape or, with neither, room) and `exts` are numbered and logged like other ops; the room
tracks a token's `meta` so owner checks and catch-up stay right. Players receive `meta` with `token` only
while they hold that token (a hidden token's `meta` never reaches them, live or in catch-up; a token's `meta`
travels inside the token object in snapshots and `token` ops, which are filtered as before). `meta` with
`shape`, room `meta` and `exts` go to every player: extensions keep GM-only data out of room meta.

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
- **Shapes and doors** have no hidden state: every shape and door state is sent (the doors' also
  hold which secret sites and hidden hazards the players were shown: `#fall`, `#h<id>` keys).
- **Pictures**: the GM's window answers `picture?` only for ids of tokens not hidden and ids that appear in the
  players' world file, as the server serves its stored pictures (Pictures above). A picture is shown to a
  player as long as the room refers to it: a token's picture is no secret once the token is shown.

## Storage

One SQLite file in WAL mode: `rooms` (id, key hash, created, next seq, owner, name, invite hash),
`snapshots` (per room: seq, world, state, the other fields), `ops` (room, seq, op), `users` (id,
provider, subject, name, created), `sessions` (token hash, user, expires), `players` (seat id, room,
name, token hash, created, kicked), `settings` (the admin password's hash), `worlds` (id, owner,
name, gen, file, revision, updated), `assets` (id, size, media type, created) and `asset_owners`
(picture, user); rooms also have `world_id` and `gen`. Pictures are files in `<data>/assets/`. Changes to it only add
tables and columns, so an older data folder opens as it is (its rooms have no invite until `roomd
invite`). A room loads on its first connection and is
put away after a minute with nobody in it. Writes are batched: about once a second, or at once after
256 ops, never a sync per op. Each room is one task that handles its messages one at a time, so
every player sees the same order.

## Limits

32 connections and 256 seats per room, 100 rooms and 500 worlds per user, 16 MB per world file,
pictures of 5 MB (`--max-picture-mb`), 500 MB in all per user (`--quota-mb`: pictures, worlds, play), the data folder's cap (`--max-data-mb`), 64 connections per address (`--max-per-ip`), 32 MB per frame (64 KB from a player),
8192 messages queued per connection (a connection that falls further behind is closed).
