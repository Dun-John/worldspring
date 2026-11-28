# Worldspring

**A whole fantasy world for your tabletop game, from the continent down to the battlemap, in your browser.**

**[Open Worldspring →](https://dun-john.github.io/worldspring/)** · **[Join the Discord](https://discord.gg/8ZS4nHWWVv)**

![Zooming from the whole continent down into an inn](docs/media/zoom.gif)

Worldspring generates a world from a single number (its *seed*). Zoom like a web map: coasts, mountain ranges,
rivers and roads at the top; regions, towns and dungeons on the way down; and at the bottom, battlemaps on a
5-foot grid where every building has its rooms and furniture, every ruin has its dungeon, and every city has its
sewers. Nothing is drawn by hand and nothing is stored on a server: the world is worked out in your browser as you
look at it, the same way every time for the same seed.

It's free, needs no account, and works on a laptop, tablet or phone with a current browser.

| | |
|---|---|
| ![The whole continent](docs/media/continent.png) | ![A city with its districts](docs/media/city.png) |
| **The continent**: biomes, ranges, cliffs, rivers, waterfalls, seas, volcanoes, and the roads between towns, over bridges, fords and ferries. | **Cities** with walls, wards, markets, graveyards and named districts, streets in grids, rings or radial plans, and quays along their harbours. |
| ![A street battlemap](docs/media/battlemap.png) | ![Inside an inn](docs/media/interior.png) |
| **Battlemaps** everywhere, on a 5-ft grid. | **Inside every building**, floor by floor. |

| | |
|---|---|
| ![A dungeon under a ruin](docs/media/dungeon.png) | ![A cave of grottoes and mycelium halls](docs/media/cave.png) |
| **Dungeons** under ruins, crypts and catacombs, level by level. | **Caves** grown from the rock, with pools, ledges and grottoes. |
| ![A mine along its haulage way](docs/media/mine.png) | ![A lava tube](docs/media/lava-tube.png) |
| **Mines** along their ore veins, with a station, lift and break-ins. | **Lava tubes** under volcanic ground, with lava flows, forges and fire temples. |

## Getting around

**On the map**

- **Pan** by dragging, **zoom** with the scroll wheel, a pinch, or the **+ / −** buttons. **Home** shows the whole map.
- **Click** a place to see what it is. **Double-click** (or double-tap) a building, a ruin or a cave mouth to go
  inside, and pick the floor or level at the side. **Esc** steps back out.
- **Search** (top left, or `/`) finds towns, buildings, people and your notes by name.
- **☰** (top left) is the menu. **?** lists every keyboard shortcut. **G** toggles the battlemap grid and **P** the
  names of inns, shops and temples.
- **Ctrl+Z** undoes your last change, **Ctrl+Shift+Z** redoes it.

**The four sections** (top right, or keys **1**–**4**)

| Section | What it's for |
|---|---|
| **World** (1) | **Settings** makes a world from a seed, size and climate. **Sketch** the continent you want and the generator follows. **Library** saves, opens, backs up and shares your worlds. |
| **Edit** (2) | Change the world and make it yours. See below. |
| **Notes** (3) | Your campaign's **NPCs** and **plots**, pinned to the map, and the **Gazetteer**: every name in the world to rename (each settlement with the places that stand in it), places to hide from the map, and the notes only you see. |
| **Play** (4) | Run a session: tokens, fog of war, line of sight, lights, doors and secret doors, and a second **players' window** for a TV or another screen that shows only what the players have seen. Each world's session is kept in this browser, and comes along when the world is remade (a settlement added or taken back, the sketch redrawn). |

### What you can edit

Open **Edit**: it starts on **Select** (A). Click anything on the map to see what it is, or drag a box (Shift: a
lasso) for many; its card deletes or changes what you picked: buildings, roads, streets, lanes, paths and fences,
generated or yours, one by one or all in the box. Pick what to change (Settlements, Buildings, Roads & water, Land,
Rooms), then a tool in that group, or press the tool's letter. Each tool keeps its finer options under **More
options**. Every change can be undone, and the Gazetteer lists the roads and fences you took away, to bring back.

| Group › tool | What you can do |
|---|---|
| **Settlements › Places** (S) | Add a village, town, city or metropolis (the world is remade round it; Take back, Undo or Remove on its card takes it away again, and what was made on it is kept in Notes), or your own ruins, dungeons, crypts, catacombs, caves, mines, lava tubes, towers, camps and roadside inns, with their size, depth and theme. |
| **Settlements › Streets** (U) | Re-plan the town in view: pick its street pattern (grid, rings, radial or linear), drag its ward corners, or move them with brushes (Push, Smudge, Grow, Shrink, Soften, Even out). Give a ward another use, change its lots, merge or reroll them, or clear a ward and build your own. Or **Lay out by hand**: the town's streets become yours to draw, join, widen or delete, each block filled with houses, lots of your choosing or left open, and a street lined with houses. |
| **Settlements › Town wall** (Shift+U) | Put the walls up or down, and click a corner on the wall for a gate or a tower. |
| **Settlements › Join or leave** (Shift+J) | What you build within 300 ft of a town joins it (its people, style and shops); pick what should be part of a town, or taken out of one. Outskirts taken out become a place of their own. |
| **Buildings** | **Draw a building** (B: rectangles, polygons, round towers), set down **One building** (Q) facing the nearest street, line a street with a **Row of houses** (E, and lay a road along it if you like), **Fill an area** (L) with buildings, lots or open ground, or raise a **Castle & walls** (K, W) anywhere. |
| **Roads & water** | Draw **Roads** (V; a road over water gets a bridge), put a bridge, ford or ferry across a river bank to bank (**Crossing**, X), paint or outline **Water** (I: lakes, ponds, moats, inlets) or **Lava** (Shift+I: lava rivers and pits that glow and scorch the ground), and build **Docks & islets** (H): brush a quay along the shore, or lay piers and breakwaters. |
| **Land › Ground** (M) | Shape a battlemap's ground: raise, lower, smooth or put it back with a brush, or draw a plateau, a cliff or a pit (a castle on a cliff) and change its level later, or raise a hill up to 300 ft (a big one shows on the map too). Buildings, streets and walls stand on it; a city street climbing steeply turns to steps. |
| **Land › Fences & hedges** (F) | Draw hedgerows, clipped hedges, stone walls, rails, wattle, pickets, iron railings, stockades and high walls; put gates in them; erase a stretch of any fence, the generated ones too. |
| **Land › Props** (C) | Place objects on a battlemap one at a time (turned, picked up and moved again), brush them on, or erase them. Upload your own pictures to use as objects. Objects go outdoors (the ghost turns red where a roof would hide one); furniture, props and traps inside a building or down a site go in Rooms. |
| **Rooms** (D) | Go inside a building, dungeon, cave or mine and design it room by room: walls, doors, stairs, storeys, cellars, and furniture and props placed as on the battlemap (turned, picked up and moved again). **Stairs & passages** (J) joins a square below ground to another level or another place. |

**Sketch** (World › Sketch) works at the scale of the continent, and generating from it remakes the world to fit:
draw coastlines, land and sea, ranges, massifs, rivers, lakes, biomes, volcanoes, **towns and cities**, planned sites
and roads, and name regions. Or keep only the roads you draw.

## Your worlds stay in your browser

Everything you make (worlds, edits, notes, pictures) is kept in this browser on this device, nowhere else.

- **Back it up**: in **World › Library**, *Download file* saves the world with all its changes and pictures as one
  file. *Open a file…* brings it back, here or on another device. *Back up all* saves every world this browser
  keeps, with their changes and pictures, as one file; *Restore…* brings them all back. The app reminds you to
  download a world once you've changed a lot in it.
- **Share** a world with *Copy link* (World › Library): the link holds the world and its changes while they are few.
  For more changes, or pictures, send the file. (The address bar holds a big sketched world only by a short name
  that works in this browser.)
- Opening a world that brings its own changes (a file, a link, a saved world) over the ones you've made asks which
  to keep: yours, its own, or none. Nothing is mixed.
- Clearing this site's data in your browser settings deletes your worlds, so download the ones you care about.

## Versions

Worldspring keeps improving its generator, and a newer generator may put rivers, roads and towns in other places.
So that your worlds never change under you, every version of the generator stays on the site. When you open a world
made with an older one, you choose: **open it as it was made** (exactly as before, play session too), or **upgrade**
it to the newest (and check that your changes still sit where they should). Version 58 makes every town and site
anew: upgraded, what you made on them is set aside (Notes › Gazetteer › Set aside), and play starts afresh.

## Community

Come to the **[Worldspring Discord](https://discord.gg/8ZS4nHWWVv)** to show the worlds you've made, ask for help,
suggest ideas and report bugs (the seed and where it happened help a lot). The ☰ menu in the app links there too.

## Notes

- Worldspring needs WebGL2 (any current Chrome, Edge, Firefox or Safari). Very large cities can be heavy on phones
  with little memory.
- Game rules aren't built in: play mode works with any system.
- Worldspring also has a local agent server (MCP tools for AI assistants, see [docs/AGENT.md](docs/AGENT.md)) that
  runs only on your own computer; it isn't part of the website.

## Running it yourself

The generator is Rust compiled to WebAssembly; the app is TypeScript, Svelte 5 and PixiJS (WebGL2).

You need Rust (stable, with `rustup target add wasm32-unknown-unknown`), `wasm-bindgen-cli` at the version in
`Cargo.lock` (`cargo install wasm-bindgen-cli --version 0.2.129`) and Node 22 or later.

```sh
npm --prefix app install
npm run wasm     # build the generator into app/src/gen/pkg
npm run dev      # http://localhost:5173 (?seed=N picks a world)
```

`npm run mapd` starts the local agent server, `cargo test --release -p worldgen` runs the checks and `npm run check`
type-checks the app. On a network share (a UNC path, or a drive mapped to one) the dev server polls for changed
files instead of watching them, which fails there; `WS_POLL=1` turns polling on anywhere (a share mounted on Linux
or macOS, say).

## Inspiration

Worldspring stands on the shoulders of two wonderful map makers. Go and try them:

- **[Watabou's Procgen Arcana](https://watabou.github.io/)**: cities, villages, dungeons and more, each made from a
  seed in the browser, in a lovely ink-on-parchment style. The towns here owe a lot to them.
- **[Canvas of Kings](https://store.steampowered.com/app/2498570/Canvas_of_Kings/)** by Hannes Breuer: hand-drawn
  maps where you draw the paths and plots and the details fill themselves in.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md): free to read, run, self-host and modify for noncommercial use
(personal games, clubs, non-profits). You may not sell it or run it as a paid service. Self-hosting guide:
[docs/selfhost.md](docs/selfhost.md).

Third-party code keeps its own notices in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
