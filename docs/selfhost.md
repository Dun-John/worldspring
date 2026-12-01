# Self-hosting online play

Run your own room server (`roomd`) so you can host tabletop sessions for your group: you sign in as the
GM, make rooms, and send players an invite link. Players need no account. It suits a home server, a
small VPS or a Raspberry Pi-class machine; a handful of rooms needs very little. The reference for
flags, endpoints and the wire format is [roomd.md](roomd.md).

Everything stays on your server: worlds, play state and pictures. The map itself is generated in each
browser, so the server does no heavy work.

## Quick start (Docker Compose)

A prebuilt image of `roomd` (with the app) is published to the GitHub Container Registry, so there is
no source build. Get `compose.yaml`, `compose.prebuilt.yaml` and `.env.example` (clone the repository or
download the three files), then:

```
git clone https://github.com/Dun-John/worldspring && cd worldspring
cp .env.example .env          # set ROOMD_ADMIN_PASSWORD and ROOMD_PUBLIC_URL
docker compose -f compose.yaml -f compose.prebuilt.yaml up -d
```

The image is `ghcr.io/dun-john/worldspring-roomd`. It follows `latest`; to pin a release, set
`WORLDSPRING_TAG=v66.1` in `.env` or the environment. The image holds only the newest generator's
build (see "Upgrading, and older builds" below).

To build from source instead, leave out the second file; the first build compiles the generator and the
server and takes 15 minutes or more:

```
docker compose up -d --build
```

The server listens on `127.0.0.1:7782` only; put TLS in front of it (below) and open your `ROOMD_PUBLIC_URL`.
Sign in with the admin password, make a room and copy its invite link.

Data lives in the `roomd-data` volume (mounted at `/data` in the container). The container runs as a
non-root user with a read-only filesystem and no extra capabilities.

## Without Docker

```
npm --prefix app ci
npm run build                                  # needs Rust with the wasm32 target and wasm-bindgen-cli
cargo build --release -p roomd
ROOMD_ADMIN_PASSWORD=... ROOMD_PUBLIC_URL=https://rooms.example.org \
  target/release/roomd serve --data /var/lib/roomd --app app/dist --trust-proxy
```

`wasm-bindgen-cli` must be the version of the `wasm-bindgen` crate in `Cargo.lock`. Run it under a
dedicated unprivileged user, e.g. as a systemd service with `ProtectSystem=strict` and
`ReadWritePaths=/var/lib/roomd`.

## Signing in

- **Admin password**: one local admin account. Enough for a group. Set `ROOMD_ADMIN_PASSWORD` before the
  first start, or run `roomd set-password` later. Failed logins are rate-limited.
- **Discord**: create an application in the Discord Developer Portal; under OAuth2 add the redirect
  `<ROOMD_PUBLIC_URL>/auth/discord/callback`; put the client id and secret in
  `ROOMD_DISCORD_CLIENT_ID` and `ROOMD_DISCORD_CLIENT_SECRET`.
- **Google**: in the Google Cloud console create an OAuth client of type web application with the
  authorized redirect URI `<ROOMD_PUBLIC_URL>/auth/google/callback`; put its id and secret in
  `ROOMD_GOOGLE_CLIENT_ID` and `ROOMD_GOOGLE_CLIENT_SECRET`. The consent screen needs only the `openid` and
  `profile` scopes.

Both providers need `ROOMD_PUBLIC_URL` to be the exact public `https://` address. Any combination may be on.

## Putting it online

Players reach the server over HTTPS and WebSockets; roomd itself speaks plain HTTP, so something must
terminate TLS. Either way, keep `--trust-proxy` on (compose does) so per-address limits see the real
client, and never expose roomd's port directly when it is on.

- **Cloudflare Tunnel (recommended).** No open ports, no home IP in DNS. Create a tunnel in the
  Cloudflare dashboard with a public hostname pointing at `http://roomd:7782` (or
  `http://127.0.0.1:7782` for the plain binary), then uncomment the `cloudflared` service in
  `compose.yaml`, put the token in `.env` as `TUNNEL_TOKEN`, and remove the `ports:` entry from `roomd`.
  In a git checkout you can leave `compose.yaml` as it is and put these changes in a `compose.override.yaml`
  next to it, which Compose merges in, so later pulls don't conflict: there the `cloudflared` service, and
  `ports: !reset []` under `roomd` to drop its port.
- **Caddy.** On a machine with ports 80 and 443 reachable:
  ```
  rooms.example.org {
      reverse_proxy 127.0.0.1:7782
  }
  ```
  Caddy gets and renews the certificate and proxies WebSockets without further settings.

## Hardening a home server

- Keep the container non-root and read-only (as shipped); don't mount the Docker socket or your files.
- Put the host on its own VLAN or firewall zone with no access to the rest of your network; allow it
  outbound web access only (sign-in providers, updates).
- roomd itself needs to reach the internet only for Discord or Google sign-in. With the admin password
  alone it can sit on an `internal: true` Docker network shared only with `cloudflared` (which also joins
  a second, ordinary network to reach Cloudflare), so it has no route to your LAN or out. With Discord or
  Google it can stay there too: add a small forward proxy (tinyproxy, Squid) on both networks that allows
  only HTTPS to `discord.com`, `oauth2.googleapis.com` and `openidconnect.googleapis.com`, and give roomd
  `HTTPS_PROXY=http://<proxy>:<port>`; those are the only hosts it calls.
- Open to anyone, cap the space: `--quota-mb` is each user's share (pictures, worlds and play) and
  `--max-data-mb` the most the whole data folder may hold; set it well under the disk's free space.
- With a tunnel, close all inbound ports on the router.
- If you protect anything with Cloudflare Access, protect only admin paths; players must reach
  `/r/...`, `/player.html`, `/assets/...` and the WebSocket without logging in.
- Use a long admin password, or sign in with Discord or Google only (leave `ROOMD_ADMIN_PASSWORD` unset).
- Update regularly. With the prebuilt image:
  `docker compose -f compose.yaml -f compose.prebuilt.yaml pull && docker compose -f compose.yaml -f compose.prebuilt.yaml up -d`.
  From source: `git pull && docker compose up -d --build`. Let a tool such as Watchtower or your
  distribution's unattended upgrades handle the base system.

## Backups

The data is one SQLite file (`roomd.sqlite`, WAL mode) and the `assets/` folder of pictures. Either stop
the server and copy the whole data folder, or back up while running:

```
docker run --rm -v worldspring_roomd-data:/data -v "$PWD/backup":/backup alpine sh -c \
  'apk add -q sqlite && sqlite3 /data/roomd.sqlite ".backup /backup/roomd.sqlite" && cp -r /data/assets /backup/'
```

(The volume name is `<project>_roomd-data`; check with `docker volume ls`.) For a plain install:
`sqlite3 /var/lib/roomd/roomd.sqlite ".backup /backup/roomd.sqlite"` and copy `assets/`.

Nightly offsite copy with [restic](https://restic.net) to Cloudflare R2 or Backblaze B2:

```
export RESTIC_REPOSITORY=s3:https://<account>.r2.cloudflarestorage.com/<bucket>
export AWS_ACCESS_KEY_ID=...  AWS_SECRET_ACCESS_KEY=...  RESTIC_PASSWORD=...
restic backup /backup && restic forget --keep-daily 7 --keep-weekly 8 --prune
```

Run it from cron after the backup step. Test a restore now and then.

## Upgrading, and older builds for pinned rooms

A room's map is only the same in every browser if they run the generator the world was made with. When
a new release changes the generator, a world made with an older one needs that older build. roomd looks
in the folder given by `--app`: the newest build at the top, older ones in `v<gen>/` folders, with a
`versions.json` (`{"latest": 66, "kept": [65, 66]}`); see "Generator versions" in [roomd.md](roomd.md).
Rooms on an older generator are sent to their `v<gen>/` build; without one the app warns that the map
may differ.

To keep an old build when upgrading, build the previous release's source with `WS_BASE=/v<gen>/` and
`VITE_SITE_ROOT=/`, and copy it into the folder. With the Docker image, mount your own folder over
`/app` (a read-only bind mount) that holds the newest build plus the `v<gen>/` folders. The data volume
needs no migration: the database upgrades itself on start.

## Known limit

Secrets in a generated map (hidden doors, trap locations and the like) are derived from the world's seed.
The server hides what the GM has marked hidden from the players' messages, but a player who gets the
world file, or anyone who can run the generator on the same seed, can work those out. Treat it as a
table-top trust model, not protection against a determined cheater.
