# Eyes of Olympus — Testing

There are two layers of tests:

- **Unit tests** (`tests/unit/`). These run in plain Node with no browser. They cover the deterministic simulation
  and the pure parts of the UI, audio and render code.
- **End-to-end tests** (`tests/e2e/`). These play the real game in headless Chromium the way a player would: real
  clicks, real keys, real frames, screenshots.

Neither layer writes to `dist/`. The e2e runner bundles the current `src/` in memory, in the same way as
`tools/shot.mjs`.

## Unit tests

```
npm test                                         # every unit test (node --test "tests/unit/*.test.js")
node --test "tests/unit/divine-*.test.js"        # one area, by file prefix
node --test tests/unit/story-endings.test.js     # one file
```

Files are named `<area>-<topic>.test.js`. The areas are:

| prefix | area |
|---|---|
| `civ` | civilization core |
| `living` | living world |
| `weather` | weather |
| `divine` | divine powers and god progression |
| `beasts` | creatures and forms |
| `story` | story |
| `core`, `uicore`, `hud` | UI and input |
| `audio` | audio |
| `engine`, `terrain`, `vegetation`, `structures`, `beings`, `fx`, `avatar` | render modules, testing their pure helpers |

Shared helpers live next to the tests: `beasts-kit.js` and `story-helpers.js`.

Simulation tests must stay deterministic. Any randomness comes from `sim.rng` with a fixed seed. A test never
touches the DOM, `window`, `Date.now` or `Math.random`.

## End-to-end tests

```
npm run test:e2e                                   # every scenario against the current src/ (about 1.5-3 h on a busy 4-core machine)
node tests/e2e/run.mjs --only boot-title,weather   # some scenarios
node tests/e2e/run.mjs --skip soak,looks           # everything except these
node tests/e2e/run.mjs --list                      # scenario names and one-line descriptions
node tests/e2e/run.mjs --quality medium            # force one render tier for every scenario
node tests/e2e/run.mjs --headed                    # watch it in a visible browser window
node tests/e2e/run.mjs --out /tmp/e2e-run          # where screenshots and report.json go (default tests/e2e/output, git-ignored)
node tests/e2e/run.mjs --dist                      # test the BUILT game (index.html + dist/) over file:// with the network blocked
node tests/e2e/run.mjs --dist /path/to/release     # ... a build somewhere else (the folder holds index.html and dist/)
node tests/e2e/run.mjs --jobs 1                    # scenarios run in this many browsers at once (default 2, max 4)
node tests/e2e/run.mjs --soak-minutes 2            # shorter soak (default 10 real minutes)
node tests/e2e/run.mjs --timeout-scale 2           # double every scenario timeout on a slow or crowded machine
node tests/e2e/run.mjs --only story --merge        # re-run some scenarios and fold them into the existing report.json
```

You need Node 18 or later, `esbuild` from `devDependencies`, and Playwright with its Chromium. The runner tries
`require('playwright')` first, then `/opt/node-tools/node_modules/playwright`. Chromium renders with SwiftShader
(software WebGL), which is slow but faithful. Expect 0.2 to 5 frames per second.

### How a run works

- `tests/e2e/run.mjs` bundles `src/` in memory using `buildOptions` from `build.mjs`. If the build fails, it retries
  six times over two minutes, in case someone is in the middle of an edit. It then serves the bundle with
  `startServer` from `tools/serve.mjs` on a random port.
- Each scenario gets a fresh browser, context and page, so storage starts clean.
- Console errors and uncaught page exceptions are captured. Any of them fails the scenario unless the scenario
  declares `allowErrors`. Chromium's software-GL chatter is ignored.
- Every scenario has its own timeout. A failing, throwing or hanging scenario is recorded and the others carry on.
  When a scenario fails, a `failure.png` is taken.
- Scenarios marked `exclusive` run alone after the others, so their timings are not disturbed by a parallel browser.
  These are `performance` and `soak`.
- Results:
  - a summary table on stdout
  - `<out>/<scenario>/result.json` for each scenario. With `--merge`, `report.json` is rebuilt from the newest
    result of every scenario, so groups can run in separate processes and failed scenarios can be re-run alone.
  - screenshots in `<out>/<scenario>/*.png`
  - `<out>/report.json`, which holds for every scenario: `name, about, status (pass|fail|skip), durationMs,
    assertions, failures[], errors[], screenshots[], notes[], data{}`. `data` carries the measurements, such as
    performance numbers, per-power results and the population timeline.
- The exit code is 1 if any scenario failed, 2 for bad arguments, and 3 if the bundle never built.

### Writing a scenario

A scenario is a file `tests/e2e/scenarios/<name>.mjs` whose default export is
`{ name, about, timeout?, quality?, exclusive?, distOnly?, allowErrors?, viewport?, run(t) }`.

`t` is created in `tests/e2e/lib/context.mjs`:

| helper | what it does |
|---|---|
| `t.boot(params)`, `t.reload()` | open the game with URL parameters and wait until it renders |
| `t.ev(fn, arg)` | `page.evaluate`, run code in the page |
| `t.until(fn, arg, {timeout, label})`, `t.untilSoft(...)` | wait for a condition in the page; `untilSoft` returns false instead of throwing |
| `t.frames(n)` | wait for n more rendered frames |
| `t.click(selector or {text, within, tag})` | a real mouse click, pressed once the target has stopped moving (panels slide in); fails if the target is hidden, off-screen, covered or never settles |
| `t.key(code)`, `t.holdKey(code, frames)` | keyboard |
| `t.lookAt(x, z)`, `t.aim(x, z)`, `t.clickWorld(x, z)`, `t.hoverNear(x, z)` | point the camera, the mouse or a click at a world position |
| `t.shot(name, {clip})` | screenshot, returns the PNG buffer |
| `t.check(cond, msg, detail)` | soft assertion |
| `t.assert(cond, msg, detail)` | hard assertion: stops the scenario |
| `t.equal(actual, expected, msg)` | deep-equality assertion |
| `t.noErrorsSince(t.errorMark())` | check that a step raised no errors |
| `t.note(text)`, `t.data(key, value)` | free text and measurements for the report |
| `t.skip(reason)` | end the scenario as skipped |

Other helpers:

- **In the page** (`tests/e2e/lib/inpage.mjs`, available as `window.__e2e` before the game boots):
  - `target(kind)` for sensible places to aim, where kind is `city | edge | land | far | shore | sea | person | creature`
  - `summary()`
  - `heightAt`, `terrainProbe`, `meshHeightsAt`
  - `nonFinite()`
  - `badText()`, which finds "undefined", "NaN" and "[object Object]" in the UI
  - `overflow()`, which finds UI elements outside the viewport
  - `limitWords()`
  - `uiState()`
  - `installFakeGamepad()`, a scripted standard-mapping pad
- **Shared play routines** (`tests/e2e/lib/play.mjs`): `startPlay`, `answerOmen`, `deferOmen`, `unlockAll`, `fxProbe`.
- **Image checks** (`tests/e2e/lib/png.mjs`): `decodePng`, `statsPng` and `diffPng`, which use `node:zlib` only.
  These tell a real picture from a blank one and measure how much a picture changed.

Rules of thumb:

- Wait on conditions and frames, not on sleeps.
- Use `quality=low` unless the scenario judges looks.
- Use `nostory=1` unless the scenario is about the story, so omen dialogs do not cover the view.
- Use `noautosave=1` so autosaves do not interfere.

### The scenarios

| scenario | what it covers |
|---|---|
| `boot-title` | The page loads with zero console errors and requests nothing but `index.html`, `dist/game.js` and `dist/game.css` (no outside origin, no web fonts). The title screen is shown with its name and menu, and keyboard focus is on New God. The backdrop world simulates. How to Play and Credits open, fit the viewport, show real text, and carry the three.js MIT notice. |
| `new-god-flow` | Real clicks from the title through god, people and seed to play, for Zeus, Poseidon, Athena and Hades. Checks the detail panes, 12 gods, 4 peoples and 6 save slots. In play: the HUD and god plate are up, the hotbar has 10 slots, the signature power works from the start, the camera is divine, and the run is tied to a slot. No bad text or overflow at any step. Exit to Title through the pause menu. Continue appears on the title. |
| `hud-panels` | The god, civilization, codex and chronicle panels open by top-bar click and by key, and close by button, Esc and ✕. Two panels can be open at once without overlapping. Codex filters, search, arming and slot assignment. Taking an aspect. Prayers (P), minimap (M), HUD (H). The form picker. Tooltips. The inspect panel for every kind of subject. Context strips. The docked settings panel. Every pause-menu screen and settings tab. Window sizes 1024×640 and 1920×1080. Throughout, no "undefined", "NaN" or "[object Object]", and nothing out of the viewport. |
| `sim-progress` | The 16× button. The real frame loop at 16× (checks sim-seconds per frame), then the remainder of 20 simulated days in half-day slices with frames rendered between them. Days, seasons and years advance, the population changes, children are born, buildings are built, and the tribe survives. No non-finite numbers, HUD clean. |
| `powers-all` | A level-1 god is refused a locked power, with a toast saying when it unlocks. Then every one of the 78 powers is armed through the controller and cast with a real click on a sensible target. Global powers fire on arming; world-enders go through their confirmation dialog. For each power: the cast is accepted (`power:cast`), there is no page error, and the visible effect is recorded (fx objects, hazards, creature rigs, picture change). There are power-specific truths: weather kind, creature spawned and drawn, banished, hero made, manifest, possession. To check one fix without the whole hour, set `E2E_POWERS=hero,quake` (and `--out` somewhere else, so the partial result does not replace the full one); such a run notes that it is partial. |
| `sculpt-terrain` | Poseidon's Raise, Sink and Level keys channel with the held mouse button. Heights under the cursor change, `heightVersion` bumps, the drawn terrain mesh follows the simulated height, the picture changes, and the land stops moving on release. Level Ground reduces roughness and range. The `[` and `]` keys change the brush. |
| `weather` | Rain, storm, snow and clear are cast from the hotbar by key. Each changes the weather state at once, reaches its expected physical state after settling (rain under cloud, gale and lightning, snow lying on frozen ground, empty sky), and is named on the HUD. The picture differs from the previous weather by more than twice the frame-to-frame noise. Lightning falls in the storm. |
| `forms` | For each of the 13 forms: descend through the HUD form picker with a real click, the follow camera, movement with W, Shift and Space, the form's act with E (`form:action`), ascend with F, and the divine camera returns. |
| `creatures` | Every creature type: 14 are summoned with their summon power armed through the controller and a click on land (sea for the kraken); shades, earthborn and the Titan come through `sim.api.spawnCreature`. Each must appear, be finite and get a rig. A centaur is selected by clicking it, ordered by right-clicking the ground and walks there, and its stance is changed in the inspect panel. It is possessed through the inspect panel's Possess button, steered with W and left with F. A minotaur is banished with the Banish button. Once every creature is banished, no creature rig may be left drawn. |
| `story` | An omen is presented with `sim.debug.story.trigger`. Time pauses, the dialog is clean, and pressing 2 answers it (`story:choice`). An ending through `sim.debug.story.endRun`: the ending screen reads as a win and offers a new people. "Shepherd a new people" and a people card start a new world where the god keeps level, powers and the chronicle record. The Chronicle panel (J) remembers the old people. |
| `civ-death` | Firestorm, plague, quake and meteor on the city, then every survivor struck down by the god. `civ:died` with `byGod`, ending Kataklysm, `civ.alive` false, and an ending screen with the victory badge and no "game over" wording. A new people is chosen and the god continues with everything. |
| `ages` | `sim.debug.setAge(0…5)`. Each age has more buildings and new kinds of building, the HUD age medal follows, and the city photographed from the same camera at quality medium looks different each time. Draw calls are recorded per age. |
| `save-load` | Save to Slot 1 and Slot 2 through the pause menu's Save screen, and to the quick slot with F5, at three different moments. Then the world is changed a lot. Load Slot 1 and Slot 2 through the Load screen, and quick with F9. Each loaded world must equal the saved one: time, seed, god, level, XP, people, buildings, resources, creatures, weather, sea level, hotbar, terrain checksum and the first person's position. Reload the page; Continue on the title loads the latest save. |
| `settings-accessibility` | High contrast, dyslexia-friendly type, reduce motion and reduce flashing are switched by clicking their labels. Colour vision (protan, deutan, tritan, standard), text size and interface size are set by keyboard on the sliders, and captions are toggled. Each must change its setting and the `eoo-*` classes or CSS variables on the UI root; high contrast must change the picture. "Hide / show the HUD" is rebound to K in Controls. Everything persists over a reload and is applied at boot. K hides the HUD in play, and the HUD still fits with large text. |
| `gamepad` | Playwright cannot emulate a gamepad, so `navigator.getGamepads()` is replaced by a scripted standard pad before boot; the game's polling and mapping run unchanged. Checks: left stick pans, right stick turns, the bumpers walk the hotbar, A casts at the reticle, B cancels, Y descends and ascends, the left stick moves the body, Start pauses and resumes. |
| `no-limits` | The title, How to Play, HUD, codex (with card tooltips), god panel and hotbar tooltips are scanned for cooldown, mana, charges, recharge, energy and stamina wording. `state.god` and every `powerInfo` are scanned for such fields. 30 Thunderbolts through `sim.castPower` inside one second must all be accepted. 30 real clicks on 30 consecutive frames must give 30 casts, with the power staying armed and no "wait" toast. |
| `offline-dist` | Only with `--dist`. The built game is opened over `file://` with every non-file request aborted. The title must appear, nothing may be requested from outside, there must be no errors, a run must start through the menus, and save and load must work. It also warns when `dist/` is older than `src/`. |
| `looks` | Twelve quality-high beauty shots for the report: title, divine view by day with the HUD, dusk, night, storm, city close, observatory, a hydra, the manifest god avatar, the eagle form, the end of the world, and the ending screen. Each must be a real picture (contrast, not black, not white). |
| `performance` | A city in the Age of Wonders at quality low and medium, over 30 frames. Recorded: draw calls and triangles for the whole frame (`renderer.info`, shadow and post passes included) and for the scene pass (`engine.stats`), average frame time, engine CPU time, and the average time of one `sim.step` at 8×. It fails only if the average draw calls exceed 2× the budget (low 250, medium 450). |
| `soak` | 10 real minutes (`--soak-minutes`) at 8× with a fixed-seed stream of random valid actions: casting powers with clicks, animal walks, panels, selecting by click, camera keys and speed changes. Omens are answered and endings are followed into a new people. Fails on any page error, non-finite number, or bad text. Memory must level off: JS heap (`performance.memory`), DOM nodes, and GPU geometries and textures are sampled every minute and compared against the level after warm-up. |

### Reading a failure

Start with the first failure in the table. Then open `<out>/report.json`. Each scenario's `failures` list says which
check failed, with the values seen, and `errors` holds the page errors with their stacks. The screenshots in
`<out>/<scenario>/` show the state at each step, and `failure.png` shows the moment it stopped. Most checks print
the expected and actual values, so a failure can usually be traced to its module without re-running.
