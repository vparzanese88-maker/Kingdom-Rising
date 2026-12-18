# Putting Eyes of Olympus on itch.io

Everything itch.io needs is in [`release/itch/`](../release/itch) and [`release/`](../release):

| File | What it is for |
|---|---|
| `release/eyes-of-olympus-html5.zip` | **The game.** Upload this one file. `index.html` is at the top of the ZIP, as itch.io requires; 3 files, about 1.1 MB zipped (3.2 MB unpacked). |
| `release/itch/cover-stylized-630x500.png` | **The cover image** (itch.io's recommended 630 × 500): the painted key art with the title. |
| `release/itch/cover-630x500.png` | A plainer cover, if you prefer one: a real screenshot with the title over it. |
| `release/itch/screenshots/01-key-art.jpg` | **Key art**, 1920 × 1080: a painting made from an in-game picture of Zeus over his city, with the title. Upload it first, so it leads the page. |
| `release/itch/screenshots/02-title-screen.png` | The title screen with its full menu (Continue, New God, Load, Settings, How to Play, Credits), 1280 × 720. |
| `release/itch/screenshots/03-city.jpg` … `10-coast.jpg` | Eight gameplay screenshots, 1280 × 720, all taken in the game. |

## 1. Make (or re-make) the ZIP

After any change to the game:

```bash
npm run package:itch
```

That builds `dist/` and writes `release/eyes-of-olympus-html5.zip`. It refuses to write the ZIP if anything
breaks itch.io's rules: `index.html` not at the top of the ZIP, a file name whose upper/lower case differs from what
`index.html` asks for (itch.io's server is case-sensitive), more than 100 files, a path over 80 characters, a file
over 200 MB, more than 500 MB in all, or a build older than the source code.

Then play the ZIP the way itch.io will show it:

```bash
npm run check:itch
```

This unpacks the ZIP onto a local server under a sub-folder, the way itch.io hosts it. It then shows the game in
an iframe on a second, itch-like page with a header and a long description, using the frame settings itch.io gives
its games. It checks, in a headless browser:

- the game boots;
- the mouse wheel and the keys never scroll the itch.io page behind the game, while the wheel still zooms the world
  and scrolls long panels;
- the keys work after a click into the game;
- a run starts, and saving and loading work in the embedded frame;
- the picture follows the frame's size (itch.io's fullscreen button, a smaller embed) with nothing cut off;
- nothing is requested from anywhere else, and every file is found.

It ends with `27 / 27 checks pass` and leaves screenshots of each step in a report folder.

## 2. Create the project on itch.io

On itch.io: **Dashboard → Create new project**, then fill in:

| Field | Set it to |
|---|---|
| Title | `Eyes of Olympus` |
| Project URL | `https://<your-name>.itch.io/eyes-of-olympus` |
| Short description or tagline | `Watch over a living Greek civilization as a god: bless it, test it, walk among it as an animal, or end it.` |
| Classification | **Games** |
| Kind of project | **HTML** (you'll play it in the browser) |
| Release status | **Released** |
| Pricing | **No payments**, or **$0 or donate** if you want to accept tips (the game is free) |
| Uploads | **Upload files** → `release/eyes-of-olympus-html5.zip`, then tick **This file will be played in the browser** |

### Embed options (they appear once the ZIP is marked as played in the browser)

| Option | Set it to | Why |
|---|---|---|
| Embed in page | **Embed in page** (not "Click to launch in fullscreen") | the game runs in the page; players can still go fullscreen |
| Viewport dimensions | **1280 × 720** | the size the interface is laid out for; it also fits 960 × 540 if you want a smaller frame (checked) |
| Mobile friendly | **off** | the game needs a keyboard and mouse, or a gamepad; it has no touch controls |
| Automatically start on page load | **off** | the game is a large 3D page: let players press *Run game* when they are ready |
| Fullscreen button | **on** | the game follows any frame size, so fullscreen fills the screen |
| Enable scrollbars | **off** | the game never needs them, and they would steal a few pixels from the picture |
| SharedArrayBuffer support | **off** | not used |

### Details

| Field | Set it to |
|---|---|
| Description | the text in section 4 below |
| Genre | **Simulation** (or Strategy) |
| Tags (up to 10) | `god-game`, `city-builder`, `greek-mythology`, `mythology`, `3d`, `simulation`, `sandbox`, `singleplayer`, `real-time`, `atmospheric` |
| AI generation disclosure | itch.io asks whether a project uses generative AI. This game, including its code, its procedurally drawn graphics, its synthesized music and its text, was made with an AI assistant (Claude), so answer **yes** and tick each kind of content itch.io lists |
| Inputs | Keyboard, Mouse, Xbox controller (or "Gamepad (any)") |
| Accessibility | Configurable controls, Subtitles, High-contrast, Color-blind friendly |
| Languages | English |
| Cover image | `release/itch/cover-stylized-630x500.png` (or the plainer `cover-630x500.png`) |
| Screenshots | the ten files in `release/itch/screenshots/`, in their numbered order: the key art, the title screen, then the gameplay |
| Visibility & access | **Draft** first; switch to **Public** after the test in section 3 |

Press **Save & view page**.

## 3. Test the draft page before going public

On the draft page, press **Run game**, then:

1. Wait for the title (a few seconds on a normal computer) and start a **New God**.
2. Click into the world and turn the mouse wheel: the view zooms and the itch.io page stays put.
3. Press the **fullscreen** button at the bottom right of the frame. The game fills the screen; `Esc` leaves
   fullscreen first and opens the game's menu on a second press.
4. Press `F5` to quick save, reload the page, press *Run game* again, and load the save from the menu.

If all of that works, set the project to **Public**.

## 4. Page description (copy and paste)

> **You are a god of ancient Greece.** Colossal above the clouds, you watch a living civilization rise from hide
> shelters to a shining capital. They live on their own: they farm, build, pray, quarrel and grow. You shape their
> world.
>
> **Bless it or break it.** 78 powers with no cooldowns, no mana and no charges: rain and harvests, healing and
> blessings, lightning and fire, quakes, floods and meteors, raising and sinking the land, and a few that end the
> world.
>
> **Walk among them.** Descend as one of 13 animals (an eagle, a wolf, a horse, a dolphin, a lion…) and run,
> fly or swim through the island your people live on.
>
> **Summon the myths.** 17 creatures, from the cyclops and the minotaur to the hydra, the kraken and the dragon, to
> summon, order, possess or banish.
>
> **Six ages, seven endings.** Choose one of 12 Olympians and one of 4 peoples. Guide them through the ages, a
> branching story of omens, and the Titan at the end. Keeping your people alive is a victory, and so is ending them
> on purpose.
>
> **Controls:** `W` `A` `S` `D` or the arrow keys move the view; `Q` `E` or the right mouse button turn it; the
> wheel zooms. `1` to `0` choose a power and a left click uses it. `F` descends as an animal. `Space` pauses time.
> `F5` saves, and `Esc` opens the menu. A gamepad works too, and every key can be changed in Settings.
>
> Everything in the game is made by its own code: no image, model or sound files. It runs in any recent desktop
> Chrome, Edge, Firefox or Safari with WebGL 2. Your saves stay in your browser; export them from the Load menu
> to keep a copy.

## 5. Notes for players and for updates

- **Browser and device.** A desktop browser with WebGL 2. The game picks its graphics quality itself (Settings
  changes it). Phones and tablets are not supported: there are no touch controls.
- **Saves.** Saves are kept by the browser, for itch.io's game site. A browser in strict privacy mode, or Safari
  after a long time without a visit, may clear them. The game then keeps playing with saves in memory. The Load
  menu exports and imports save files.
- **Updating the game.** Run `npm run package:itch` and `npm run check:itch`. Then, on the project's Edit page,
  replace the uploaded ZIP with the new one (or upload it with itch.io's command-line tool,
  `butler push release/eyes-of-olympus-html5.zip <your-name>/eyes-of-olympus:html5`). Saves are kept by the
  browser per site, not per upload, so they normally survive an update. Players can export first to be safe.
- **Remaking the pictures** (need Pillow; the key art also needs numpy):
  - `python3 tools/itch-cover.py [screenshot.jpg]` makes the plain cover.
  - `python3 tools/itch-keyart.py [--src screenshot.jpg] [--font Cinzel-Bold.ttf]` paints the key art and the
    stylized cover from a real screenshot: flat oil-paint strokes, ink edges, a warm grade, canvas grain, a gold
    Greek-key border and the title.
  - The title on the key art is set in **Cinzel** by Natanael Gama, under the SIL Open Font License 1.1. Download it
    from fonts.google.com and pass it with `--font`. Without it, the script falls back to Liberation Serif. The
    game itself uses no font files.
  - The title screen shot comes from a real save. `node tools/shot.mjs` runs the game with Zeus on seed 20240917,
    advances 2170 s to summer of Year 3, sets the weather to clear, saves, and returns to the title.
