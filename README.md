# Worldspring

A whole fantasy world for your tabletop game, from the continent down to the battlemap. It's free and runs in
your browser.

**[Open Worldspring](https://dun-john.github.io/worldspring/)** · [worldspr.ing](https://worldspr.ing/) ·
[Play online](https://play.worldspr.ing/) · [Discord](https://discord.gg/8ZS4nHWWVv)

![Zooming from the whole continent down to a city, a street battlemap, a guild hall's rooms, the sewers and a cave in play mode, with each edit sketched on the map](docs/media/zoom.webp)

Worldspring makes a world from one number, its seed, and you zoom through it like a web map. At the top are the
continent's coasts, mountain ranges, rivers and roads. Further in are its cities, with walls, wards, markets and
named districts. At the bottom every street is a battlemap on a 5-foot grid, every building has its rooms and
furniture, and below ground there are cellars, sewers, dungeons, caves and mines. Your browser works
the world out as you look at it, and the same seed always gives the same world.

## Make it yours

You can change anything the generator makes, from the shape of the continent to the furniture in a room.

### Sketch the continent

Draw coastlines, mountain ranges, rivers, lakes, volcanoes and towns, and name the regions. The world re-forms
around your sketch.

| Generated | Yours |
|---|---|
| ![A generated stretch of coast and plain](docs/media/pair-sketch-a.webp) | ![The same land re-formed around a sketched lake, mountain range and volcano](docs/media/pair-sketch-b.webp) |

### Towns and castles

Add a village, town or city anywhere and pick its street pattern (grid, rings, radial, linear, castrum or cul-de-sac), or lay the
streets out by hand. Raise a castle and town walls.

| Generated | Yours |
|---|---|
| ![A generated city with winding streets](docs/media/pair-towns-a.webp) | ![The same city re-planned on a grid of streets](docs/media/pair-towns-b.webp) |

### Buildings, roads and water

Draw buildings and roads on the battlemap, paint lakes, moats and lava, and put a bridge, ford or ferry across a
river. Here a new keep gets a moat, and the road crosses it on a bridge.

| Generated | Yours |
|---|---|
| ![A generated green by a street](docs/media/pair-roads-a.webp) | ![The same green with a keep, a moat round it and a bridge over the water](docs/media/pair-roads-b.webp) |

### Rooms and dungeons

Go inside and change it room by room: walls, doors, stairs and furniture. Here a bunk room becomes a parlour.
You can also add a dungeon, cave or mine of your own.

| Generated | Yours |
|---|---|
| ![A generated bunk room in a guild hall](docs/media/pair-rooms-a.webp) | ![The same room walled off as a parlour with a hearth, a table and chairs](docs/media/pair-rooms-b.webp) |

## Run your game on it

Play mode puts tokens, fog of war, line of sight, lights and doors on the same map. A second players' window, on a
TV or another screen, shows only what the party has seen. Extensions such as an initiative tracker or a dice tray
sit beside the map ([docs/extensions.md](docs/extensions.md)).

To play with people on their own screens, host the game at [play.worldspr.ing](https://play.worldspr.ing/). You
sign in with Discord or Google, and your players join by link and type a name.

## Questions

**Is it free?**
Yes. The app and online play are both free. If you'd like to, you can leave a tip on
[Ko-fi](https://ko-fi.com/dunjohn).

**Do I need an account?**
No. You need one only to keep your worlds on a server or to host a game online, and then you sign in at
play.worldspr.ing with Discord or Google.

**Does it use AI?**
No. It uses procedural generation, like Minecraft: rules and math turn a seed into terrain, towns and rooms.

**Where are my worlds saved?**
If you don't sign in, only in your browser on that device, and clearing the browser's site data deletes them.
Download the ones you want to keep from World › Library. If you sign in at play.worldspr.ing, your worlds stay
on your account.

**Can I use the maps I make?**
Yes. What you make is yours to use for anything, selling included. Credit is welcome but not required.

**Which game systems does it work with?**
Any. Play mode has no game rules built in.

**Does it work on phones and tablets?**
Yes, in any current browser with WebGL2 (Chrome, Edge, Firefox or Safari). Very large cities can be heavy on
phones with little memory.

**Will my world change when Worldspring updates?**
No. Every version of the generator stays on the site. When you open a world made with an older one, you choose
whether to open it as it was made or upgrade it to the newest.

**What does the online server keep?**
Your account id and display name, the worlds you save to your account, the games you host and what happens in
them, the pictures you upload, and each player's chosen name. It doesn't store email or IP addresses. The
[privacy page](https://play.worldspr.ing/privacy.html) has the details.

## How to use it

[The guide](docs/guide.md) covers moving around the map, the keyboard shortcuts, every Edit tool, and saving,
backing up and sharing worlds. In the app, **?** lists the shortcuts.

## Community

Show your worlds, ask for help, suggest ideas and report bugs on the
[Worldspring Discord](https://discord.gg/8ZS4nHWWVv). For a bug, the seed and where it happened help a lot. The
☰ menu in the app links there too.

## Running it yourself

The generator is Rust compiled to WebAssembly, and the app is TypeScript, Svelte 5 and PixiJS (WebGL2).

You need Rust (stable, with `rustup target add wasm32-unknown-unknown`), `wasm-bindgen-cli` at the version in
`Cargo.lock` (`cargo install wasm-bindgen-cli --version 0.2.129`) and Node 22 or later.

```sh
npm --prefix app install
npm run wasm     # build the generator into app/src/gen/pkg
npm run dev      # http://localhost:5173 (?seed=N picks a world)
```

`cargo test --release -p worldgen` runs the tests and `npm run check` type-checks the app. On a Windows network
share (a UNC path or a mapped drive) the dev server polls for changed files, since watching them fails there;
`WS_POLL=1` turns polling on elsewhere, such as a share mounted on Linux or macOS.

To host the app and online play on your own server, see [docs/selfhost.md](docs/selfhost.md).

`npm run mapd` starts a local agent server with MCP tools for AI assistants ([docs/AGENT.md](docs/AGENT.md)). It
runs only on your own computer and isn't part of the website.

## Inspiration

Two map makers inspired Worldspring. Go and try them:

- [Watabou's Procgen Arcana](https://watabou.github.io/): cities, villages, dungeons and more, each made from a
  seed in the browser in an ink-on-parchment style. Worldspring's towns owe a lot to them.
- [Canvas of Kings](https://store.steampowered.com/app/2498570/Canvas_of_Kings/) by Hannes Breuer: hand-drawn
  maps where you draw the paths and plots and the details fill themselves in.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md). You may read, run, self-host and modify Worldspring for noncommercial
use, such as personal games, clubs and non-profits. You may not sell it or run it as a paid service.

Third-party code keeps its own notices in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
