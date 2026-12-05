# Table extensions

A table extension is a small web page that sits beside the map during play: an initiative tracker, a
dice tray, a condition list, a timer. It runs in a sandboxed frame and talks to Worldspring through a
script, `ext-sdk.js`, which reads the table (tokens, shapes, the scene), keeps the extension's own data
on tokens, shapes and the room, and sends short messages to the other windows at the table.

Extensions work at a local table (the GM's window and the players' window in one browser) and over a
room (see [roomd.md](roomd.md)). The GM enables them; every player at the table gets the same list.

## The manifest

An extension is described by a JSON file:

```json
{
  "id": "initiative",
  "name": "Initiative",
  "version": "1.0.0",
  "description": "Turn order for the table.",
  "icon": "icon.svg",
  "panel": { "url": "index.html", "height": 380 }
}
```

- `id` (required): lower case letters, digits, `.`, `_` and `-`, starting with a letter or digit, at most
  64 characters. The extension's data is kept under this id.
- `name` (required): shown in the panel and on the players' buttons.
- `version`: free text.
- `description`: one or two sentences.
- `icon`: a small picture (SVG or PNG), relative to the manifest.
- `panel`: the page shown in the pane. `url` is relative to the manifest; `height` in pixels (default
  360, at most 800). An extension without a panel can be enabled but shows nothing.
- `overlay` (optional, with a panel): `{ "url": "overlay.html" }`, a second page laid over the whole
  map, under the app's own controls, for as long as the panel is open. It is transparent (leave its
  `color-scheme` unset, or the browser paints it opaque) and never takes a click: the map works through
  it. It stays hidden until the panel calls `overlay(true)`, and fades out on `overlay(false)`. The
  overlay talks only to its panel (`peer`); the panel does everything else.

Addresses must be `https://` (or `http://localhost` / `http://127.0.0.1` while developing one), or on
the manifest's own site.

## Enabling one

In Play, the panel's **Extensions** section lists those enabled for the table, each with Open and
Remove. Paste a manifest's address and press Add: the manifest is read and checked first, and an error
says what is wrong with it. The two built-in ones, the Initiative tracker and Dice, are offered with one click.

Opening an extension shows its pane under the play tools (in the sheet on a phone). The players'
window shows a button for each enabled extension with a panel, which opens the same pane there.
Removing an extension takes it off every window at the table; the data it kept stays until the session
is reset.

## The SDK

Load the script from the Worldspring site the table runs on (or keep a copy next to your page):

```html
<script src="https://dun-john.github.io/worldspring/ext-sdk.js"></script>
```

It defines `window.Worldspring`. Every call returns a promise that fails with an `Error` if Worldspring
refuses it or does not answer within 10 seconds.

| Call | Gives |
| --- | --- |
| `ready()` | `{ ext, role: 'gm' \| 'player', player: { id, name } \| null, online, theme: 'light' \| 'dark' }`. Call it first: events start after it. `player` is the seat over a room (null for the GM or at a local table); `theme` is the app's look in this window. |
| `tokens.list()` | The tokens this window has. |
| `tokens.get(id)` | One of them, or null. |
| `tokens.update(id, patch)` | The GM: any of `name`, `loc`, `x`, `y`, `size`, `color`, `kind`, `role`, `image`, `hidden`, `owner`, `vision`, `sight` (ft, 0 to 300), `light` (null clears an optional one). A player: `x` and `y` of its own token only. |
| `tokens.setMeta(id, value)` | This extension's data on a token (null deletes it). The GM: any token; a player: its own token. |
| `shapes.list()` | The shapes drawn on the map. |
| `shapes.setMeta(id, value)` | This extension's data on a shape (the GM). |
| `room.getMeta()` | This extension's data for the room, or null. |
| `room.setMeta(value)` | Set it (the GM). |
| `scene()` | `{ loc, name }`: the location this window shows. |
| `broadcast(data)` | A message to every other window at the table. |
| `notify(text)` | A short notice in this window. |
| `peer(data)` | A message to the extension's other page in this window: from the panel to its overlay, or back (at most 16 KB). The only call an overlay may make. |
| `overlay(on)` | Show (true) or hide (false) the overlay over the map. |
| `on(event, cb)`, `off(event, cb)` | Events, below. |

A token is `{ id, loc, x, y, name, kind, role, size, color, hidden?, owner?, vision?, sight?, light?, image?,
meta }`, positions in squares of its location's grid, `sight` in ft (5 to a square, whatever the grid's unit;
missing: 30), `meta` this extension's value (other extensions'
data is never shown). A shape is `{ id, loc, kind, x, y, dx, dy, color, meta }`.

Events:

- `tokens`: the token list, after any token changes (a few times a second at most during a drag).
- `shapes`: the shape list.
- `meta`: `{ token?, shape?, value }`, this extension's data changed (neither `token` nor `shape`: the
  room's).
- `message`: `{ data, from: { role: 'dm' | 'player', player?, name? } }`, another window's broadcast.
- `scene`: `{ loc, name }`, this window moved to another location.
- `peer`: data from the extension's other page in this window (`peer` above).
- `theme`: `'light'` or `'dark'`, the app's look in this window changed (match it to blend in; `ready()`
  gives it first).

A short example, a counter the GM keeps and everyone sees:

```html
<button id="b">0</button>
<script src="https://dun-john.github.io/worldspring/ext-sdk.js"></script>
<script>
  const W = Worldspring;
  const b = document.getElementById('b');
  const show = (v) => (b.textContent = String(v ?? 0));
  W.on('meta', (m) => { if (!m.token && !m.shape) show(m.value); });
  W.ready().then(async (me) => {
    show(await W.room.getMeta());
    b.disabled = me.role !== 'gm';
    b.onclick = async () => W.room.setMeta(((await W.room.getMeta()) ?? 0) + 1);
  });
</script>
```

The sample in `app/public/extensions/initiative/` is a fuller one. `app/public/extensions/dice/` is a
bigger one: 3D dice thrown over the map (three.js and cannon-es loaded as classic scripts from its own
folder, since a built-in page has no origin of its own and module scripts would need CORS). Its panel holds
the controls, the physics and the sound; its overlay (`overlay.html`) only draws, from what the panel sends
it by `peer`: `{ t: 'tray' }`, `{ t: 'dice' }` and each frame `{ t: 'pose' }`; it answers `{ t: 'hello', w,
h }` with its size when it loads or resizes. Opened alone, or with no overlay answering within 8 seconds, the panel
draws the tray itself, and goes back over the map when the overlay's hello comes late (it asks again
every 2 seconds). The roller's window sends
`{ t: 'roll', id, who, spec, seed, throw }` as it throws (`throw`: the tray and each die's start: position,
turn, velocity, spin) and `{ t: 'result', id, faces, total }` once the dice lie flat. The other windows play
the same throw and turn any die that landed otherwise onto the roller's face, so all show the same total.
An extension with an overlay runs in every window from the start, its panel kept unseen until opened, so
the others' throws show over the map even where no one opened Dice. The overlay looks straight down
without perspective, lit from the NW so the dice's shadows fall SE like the map's.
`DiceSound.spectrum(kind)` renders one hit (`'table'`, `'die'` or `'wall'`) offline and measures it.
Its page opened alone with `?autotest` throws 50 handfuls of 32 mixed dice without drawing, in turn into a pane's
tray and over-the-map trays for a phone, a laptop, a desktop and a 4K screen, and reports any die not lying
flat or outside the tray (`window.diceTest(rolls, dice)` does the same); `window.diceAudio` counts the sounds played. `?roll=4d6kh3+2` rolls a formula on load (`window.diceRoll` too),
and `&pause=0.4` freezes the throw that many seconds in, for a picture of the dice in the air.

## Data rules

- An extension reads and writes only its own data (under its `id`) on tokens, shapes and the room.
- A value is anything JSON can hold, at most 16 KB (16384 characters of JSON). Setting null deletes it.
- Data is saved with the session and sent like the rest of play. Room data and shape data are seen by
  every player: keep anything only the GM should know out of them (on a hidden token, or in the GM's own
  page). A token's data reaches a player only while that token is shown to them. Even a hidden token's id in
  room data tells players it exists: the sample keeps each initiative number, and whose turn it is, on the
  token itself, and only the round in the room.
- A player's extension sees what that player's window has: never a hidden token, nor the GM's notes.
- Messages (`broadcast`) are not kept: only the windows open now get them. At most 16 KB each and 10 a
  second; more are refused. Changes are limited to 20 a second.
- Over a room the server checks a player's changes (its own token, the size limits) and puts back what it
  refuses.

## The sandbox

The panel runs in `<iframe sandbox="allow-scripts allow-forms allow-popups">`. A page on another site also
gets `allow-same-origin`, so it keeps its own storage; a page served from the Worldspring site itself does
not, so it cannot reach the app's storage. The frame has no camera, microphone or other device access,
cannot navigate the app, and reaches the table only through the SDK's calls. It can fetch from the
network as any page can, so enable only extensions you trust with what the table shows.

## Hosting one

Any static host serving `https://` works (GitHub Pages, Netlify, Cloudflare Pages, a plain web server):
put the manifest, the page and its files in one folder and give the GM the manifest's address. The page
itself needs nothing special; the manifest is read by the app with `fetch`, so its host must allow that
(`Access-Control-Allow-Origin: *`, which the hosts above send for static files by default). While
writing one, serve the folder on `http://localhost` and add that address.
