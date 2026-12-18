# Eyes of Olympus

A real-time 3D god game for the browser. You are a god of ancient Greece, colossal above the clouds, watching a
living civilization rise from stone shelters to a magical capital. They live on their own. You shape their world:
build it up, heal it, bless it, morph the land, summon creatures, call the weather, walk among them as an animal,
or tear it all down. Keeping your people alive through the ages is a victory; so is ending them on purpose.
Your powers have no cooldowns, no mana and no charges.

Everything you see and hear is made by the game's own code: the game ships no image, model or sound files (the
screenshots below are only documentation), and it never touches the network. The only third-party code is three.js
(MIT licence, credited in the game).

## What is in it

- **12 Olympian gods** (each with a signature power) and **4 peoples** to watch over, on a generated 3 km island
  with rival cities, fauna and seasons.
- **78 powers** with no cooldowns, mana or charges: weather, lightning and fire, quakes, floods and meteors, healing
  and harvests, raising and sinking land, curses, blessings, metamorphosis, and a few that end the world. Powers and
  their mastery grow with your level, which you earn by kindness, wrath or wonder.
- **13 animal forms** to walk, fly or swim among your people, and **17 mythological creatures** to summon, order,
  possess or banish.
- **Build and manage**: ordain buildings or raise them by divine will (Divine Plans), lay roads, and steer the
  Council's priorities, while the city also grows on its own.
- **Six ages**, from hide shelters in the Age of Stone to an aether capital, a branching campaign of omens and a
  Titan at the end, and **seven endings**. Keeping your people alive is a victory, and so is ending them. A fallen
  people stays fallen in every save of its world; your god carries its level, powers and chronicle to a new people.
- A detailed HUD, a codex, eight save slots with export and import, a synthesized orchestral score, rebindable keys,
  gamepad support and accessibility settings (text and interface size, high contrast, dyslexia-friendly font,
  colour-vision modes, reduced motion and flashing, captions).

## Screenshots

| | |
|---|---|
| ![The city from above, with Zeus standing over it](docs/screenshots/city.jpg) | ![Zeus hurls lightning into the city](docs/screenshots/lightning.jpg) |
| ![A street of the city](docs/screenshots/street.jpg) | ![Night falls over the city](docs/screenshots/night.jpg) |

More pictures (storm, dawn, the coast, a creature, an animal form, Divine Plans and the Council) are in the
**[screenshot gallery](docs/screenshots/README.md)**.

## Playing

1. Open `index.html` in a recent desktop browser (Chrome, Edge, Firefox or Safari with WebGL 2). A double-click on
   the file is enough: no install, no server, no internet connection.
2. Choose **New God**: pick one of the twelve gods, a people to watch over, and a world seed (or leave it empty).
3. Sound starts after your first click or key press.

See the **[Player Guide](docs/PLAYER_GUIDE.md)** for controls, powers, building, the ages, the story and every ending.

Saves live in your browser (slots Auto, Quick and 1 to 6). Use **Export** on the Save/Load screen to keep a save as
a file, and **Import** to bring it back, on this or another computer.

### Controls (all keys can be changed in Settings → Controls)

| | |
|---|---|
| Move the view | `W` `A` `S` `D` or arrow keys (edge panning can be switched on in Settings → Controls) |
| Turn / tilt the view | `Q` `E`, or drag with the right mouse button |
| Zoom | mouse wheel (zooms toward the cursor), `Page Up` / `Page Down` |
| God's-eye view | `V` |
| Choose a power | `1` … `0` (the hotbar), `Tab` for the full codex |
| Use the power | left click (hold for powers that flow, such as raising land) |
| Put the power away | right click or `Esc` |
| Brush size | `[` and `]` |
| Select a person, building or creature | left click with no power chosen; right click to order your creature |
| Descend as an animal / ascend | `F`; then `W` `A` `S` `D` to move, `Shift` to run, `Space` up or jump, `X` down or dive, `E` the animal's own act |
| Time | `Space` pause, `,` slower, `.` faster (1× to 16×) |
| Save | `F5` quick save, `F9` quick load, `Esc` for the menu |
| Panels | `G` god, `C` civilization, `J` chronicle, `M` map, `P` prayers, `H` hide the HUD |
| Build and manage | `B` Divine Plans (hold `Shift` to raise at once, `R` to turn), `K` the Council |

A gamepad works too, on its own: the left stick moves (or walks the animal), the right stick turns and tilts, the
triggers zoom. `A` uses the chosen power at the ring in the centre of the view (or selects what is under it), `B`
cancels and, pressed again, opens the menu, `X` orders your creature, `Y` descends and ascends, the bumpers step
through the hotbar, the d-pad changes speed and brush size, `Start` pauses time and `Back` opens the codex.
Menus are driven with the d-pad or left stick, `A` and `B`.

## Developing

Requirements: Node.js 18 or newer. `npm install` fetches the two development dependencies (esbuild and three).

```
npm install
node build.mjs                       # bundle src/ → dist/game.js + dist/game.css (minified; what index.html loads)
node build.mjs --dev                 # unminified, with source maps
node build.mjs --watch               # rebuild on every change
node build.mjs --outdir ../release   # a complete playable copy elsewhere: ../release/index.html + ../release/dist/
npm start                            # static server on http://127.0.0.1:8080 (add `-- --live` to bundle src/ per request)
```

`dist/` is committed so that the game runs from a plain checkout by double-click; rebuild it before committing
changes to `src/`.

### Tests

```
npm test                                   # every unit test (Node only, no browser)
node --test "tests/unit/audio-*.test.js"   # one area, by file prefix
npm run test:e2e                           # end-to-end scenarios in headless Chromium (see docs/TESTING.md)
```

To look at the game from a script, `tools/shot.mjs` bundles the current `src/` in memory (it never writes `dist/`),
opens it in headless Chromium and runs a list of actions:

```
node tools/shot.mjs --url "?autostart=1&god=zeus&seed=7&quality=high&nohud=1" --frames 20 --out /tmp/shot.png
node tools/shot.mjs --url "?autostart=1&quality=low&mute=1" --key 1 --click 640,360 --frames 5 --eval "game.state.god.xp"
```

Useful URL parameters: `autostart=1` (skip the menus) · `god=` · `people=` · `seed=` · `speed=` ·
`quality=low|medium|high|ultra` · `mute=1` · `noautosave=1` · `nohud=1` · `time=0..1` (lock the time of day).
In the page, `window.__game` is the running game and `window.__fixtures` places test content
(see `src/dev/fixtures.js`).

### Where things are

- `src/game.js`: the game object and frame loop; `src/core/`: events, settings, saves, input, loop helpers.
- `src/sim/`: the deterministic simulation (no DOM, no `Math.random`; all randomness from `sim.rng`).
- `src/render/`: three.js rendering; `src/audio/`: the synthesized score and effects; `src/ui/`: HUD, menus, story.
- `src/game/`: the controller (camera, picking, power casting, animal forms).
- `docs/ARCHITECTURE.md` (module contracts), `docs/STORY.md`, `docs/TESTING.md`.

## Documentation

- **[Player Guide](docs/PLAYER_GUIDE.md)**: controls, every power, form, creature and building, the ages, the story and
  the endings. It is generated from the game's own data with `npm run guide`.
- **[Test Report](docs/TEST_REPORT.md)**: what was tested and measured, the brief-compliance matrix, performance, the
  reviews and audits, and the known issues.
- **[Architecture](docs/ARCHITECTURE.md)**: module contracts, events, the save format, quality tiers and budgets, and
  who owns what.
- **[Testing](docs/TESTING.md)**: how to run and read the unit and end-to-end tests.
- **[Story](docs/STORY.md)**: the campaign, omens and endings.
- **[Screenshot gallery](docs/screenshots/README.md)**.
- **[Putting it on itch.io](docs/ITCH.md)**: the ready-made upload (`release/eyes-of-olympus-html5.zip`, made with
  `npm run package:itch` and checked in an itch-like embed with `npm run check:itch`), the cover, the screenshots, the
  page settings and a description to paste.

## Status

Version 1.0, feature-complete. On the final runs (16–17 December 2026) the full unit suite passed (1234 of 1234 on the release source) and
19 of the 20 browser scenarios passed; the 10-minute soak passed its stability checks but was inconclusive because
the test machine (software WebGL, about 1 fps) could not perform enough actions. Two independent audits of the
release build found every requirement of the brief met or partly met. Known limits, stated in full in the
[test report](docs/TEST_REPORT.md#10-known-issues-and-limitations): close-ups are stylized rather than photoreal;
frame rate on a real GPU, long-session memory and listening quality of the audio were not measured here; below
about 4 fps the world runs slower than real time; there is no touch input.
