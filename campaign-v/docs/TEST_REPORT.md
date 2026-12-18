# Eyes of Olympus — Test Report

This report describes how Eyes of Olympus was tested, what the tests cover, what was measured, what the reviews and
the final audits found, and what is still open. Every number in it comes from a recorded test run, measurement script
or review report made during development, from 16 December 2026 to the early hours of 17 December 2026. All times are
UTC.

The final numbers are in the block in section 1. Where a table shows results from an **earlier run**, it says so.

Contents:

1. [Summary and release verdict](#1-summary-and-release-verdict)
2. [Test environment](#2-test-environment)
3. [How to run the tests](#3-how-to-run-the-tests)
4. [Unit tests](#4-unit-tests)
5. [End-to-end scenarios](#5-end-to-end-scenarios)
6. [Design brief compliance](#6-design-brief-compliance)
7. [Performance](#7-performance)
8. [Campaign and balance measurements](#8-campaign-and-balance-measurements)
9. [Review process](#9-review-process)
10. [Known issues and limitations](#10-known-issues-and-limitations)
11. [Screenshots](#11-screenshots)

---

## 1. Summary and release verdict

<!-- FINAL-RESULTS -->
> **Final results** (16–17 December 2026, UTC)
>
> | | Result | Date | Notes |
> |---|---|---|---|
> | **Update after release (fix wave 9 and the art upgrade)** | | 2026-12-17 | from player reports: section 9.6 |
> | Unit tests on the update (`npm test`) | **1356 / 1356 pass** | 2026-12-17 15:30 | full suite on the final source of the update (about 172 s) |
> | `offline-dist` against the rebuilt `dist/` (`--dist`) | **pass, 7 assertions** | 2026-12-17 15:33 | `dist/` of commit fc6d7b2 (3,075,619 bytes) over `file://`, network blocked |
> | `performance` on the update | **pass, 8 assertions** | 2026-12-17 15:39 | low 159 / 174 calls, 476k / 490k triangles; medium 235 / 272 calls, 1.08M / 1.15M triangles (run alone) |
> | `forms`, `creatures` on the update | **pass**: `forms` 134 assertions, `creatures` 129 assertions | 2026-12-17 16:00 | run together, 2 browsers, on the final source of the update |
> | Unit tests (`npm test`) | **1229 / 1229 pass** | 2026-12-17 | full suite after render wave 8 and fix waves 7–8 (about 128 s) |
> | Unit tests after the follow-camera repair | **1234 / 1234 pass** | 2026-12-17 | full suite on the release source (commit c07af5a, 124 files, about 106 s); this is the final unit result |
> | End-to-end (merged groups, `--jobs 1`) | **19 / 20 pass, 1174 assertions** | 2026-12-16 18:01 → 2026-12-17 02:29 | `soak` inconclusive (below). `powers-all` ran as two slices, A (39 powers, 146 assertions) and B (39 powers, 150 assertions), together all 78 powers. A 15-power spot check after render wave 8 added 60 more passing assertions |
> | Re-runs after fix waves 7–8 | **all pass** | 2026-12-16 22:35 → 2026-12-17 02:05 | 12 scenarios plus a 15-power `powers-all` spot check (section 5) |
> | `forms` after the follow-camera repair | **pass, 134 assertions** | 2026-12-17 02:40 | group r3-forms, 707 s, on the release source |
> | `performance` (final) | **pass, 8 assertions** | 2026-12-17 02:28 | src of the release (after render wave 8 and the follow camera): low 163 / 178 calls, 442k / 452k triangles, 0.73 fps; medium 229 / 253 calls, 1.00M / 1.07M triangles, 0.39 fps |
> | `offline-dist` against the committed `dist/` (`--dist`) | **pass, 7 assertions** (dist of commit c07af5a) | 2026-12-17 02:29 | the final rebuilt `dist/` (2,990,334 bytes) over `file://`, network blocked; the earlier pass against the `dist/` of 930f0d4 was at 2026-12-16 19:19 |
> | `dist/` rebuilt from the final `src/` | **yes**, commit c07af5a | 2026-12-17 02:28 | the last `src/` change was committed at 02:06 (08ff533); c07af5a rebuilt `dist/` after it |
> | Soak, 10 real minutes, alone | **inconclusive (machine speed)** | 2026-12-16 22:15 | stability checks pass (no page errors, no non-finite values, memory levels off: heap 226 → 240 MB, geometries flat at 300 from minute 8, DOM about 1030). The action-rate floor (40 actions in 10 min) was missed with 33, at about 1 fps |
> | Final audit: brief matrix (committed build, before fix waves 7–8) | 29 met, 9 partly met, 0 not met (of 38) | 2026-12-16 20:38 | section 6 has the status after fix waves 7–8 |
> | Final audit: new-player playthrough | 7 findings (1 major, 2 minor, 4 polish); matrix 15 met, 5 partly met | 2026-12-16 20:38 | all 7 addressed in fix waves 7 and 8 (section 9.4 says which wave, and what stays partly fixed) |
<!-- /FINAL-RESULTS -->

**Release verdict.** Eyes of Olympus meets its design brief, with known limits that are stated plainly in
section 10. Every gameplay rule of the brief has unit tests on the real simulation, and 19 of the 20 browser
scenarios pass with real mouse and keyboard input and a scripted gamepad. The twentieth, `soak`, passed every
stability check but could not do enough actions in ten minutes on this machine, so it is reported as inconclusive,
not as a pass. Two independent final audits played the committed build over `file://`. They found no requirement
unmet and some only partly met (9 of 38 in one audit, 5 of 20 in the other), and filed 15 findings. Every finding
with a code cause was fixed in fix waves 7 and 8 and re-checked by a separate verifier (one, the god's weather below
4 fps, only partly: section 10), and the affected scenarios were re-run green, except that `weather`, `creatures`,
`hud-panels` and `forms` were last run before render wave 8's weather easing and the follow camera (section 5).

What stays only partly met:

- **Hyper-realistic art.** Wide views read well (soft palette, mist, a vivid sea, animated firelight), but close-ups
  are stylized and simple, not photoreal.
- **The later game in real play.** The later ages, the observatories, the survival endings and the Titan were not
  reached in a short real-play session on software WebGL. They are covered by unit tests on the real simulation, by
  e2e fixtures and by long headless campaigns (section 8).

Release conditions, all owned by the lead: `dist/` rebuilt from the final `src/` and committed (done, c07af5a),
`offline-dist --dist` passing against that build (done, 02:29), and the last unit run and the `forms` re-run after
the follow-camera repair (the two pending rows in the block above).

---

## 2. Test environment

| Item | Value |
|---|---|
| Machine | Linux container, 4 CPU cores, 15 GB RAM, no GPU |
| Node.js | v22.23.5 |
| Browser | Headless Chromium from Playwright 1.63.0 |
| WebGL | SwiftShader software rasteriser (`--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`) |
| Libraries | three.js 0.170.0, esbuild 0.24.0 |
| Bundle under test | `src/` bundled in memory by the e2e runner and by `tools/shot.mjs` (neither writes `dist/`); `offline-dist` and the two final audits used the committed `index.html` + `dist/` over `file://` |
| Machine load | Shared with agents building and testing in parallel. Load averages from 7 to 39 on 4 cores were recorded during development; the final groups ran with at most two browsers at once |

**What this means for frame rate.** SwiftShader draws every pixel on the CPU. The final runs saw **0.39–1.33 fps**:

- `performance`: 0.73 fps at low (about 1.4 s a frame), 0.39 fps at medium (about 2.5 s a frame).
- `sim-progress`: 0.85 fps at 16×.
- `soak` (alone): 0.85–1.33 fps.
- The final audits: 0.2–1.4 fps.

Frame times measured here say nothing about a real GPU. Only these are meaningful:

- draw calls and triangles per frame (`renderer.info`, `engine.stats`)
- simulation step times measured in Node (they are also inflated by the load)
- pass/fail behaviour

Below about 4 fps the simulation runs slower than real time by design: `src/core/loop.js` caps one frame at 0.25 s
of game time (`MAX_REAL_FRAME`), so a slow frame never makes the world jump. At 1 fps and 16× the audits saw about
1.5 sim-seconds per real second. The god's animal form and the drawn weather are exempt: they follow the real frame
time (fix wave 8, section 9.5).

Because frames were so slow, the harness waits on conditions and frames, never on sleeps. All final groups ran with
`--jobs 1`.

---

## 3. How to run the tests

```
npm test                                         # all unit tests (node --test "tests/unit/*.test.js")
node --test "tests/unit/divine-*.test.js"        # one area, by file prefix
npm run test:e2e                                 # all 20 e2e scenarios against the current src/
node tests/e2e/run.mjs --only boot-title,weather # some scenarios
node tests/e2e/run.mjs --dist --only offline-dist  # the BUILT game (index.html + dist/) over file://, network blocked
node tests/e2e/run.mjs --jobs 1 --out <dir>/<group> --only <list>   # how the final groups were run
E2E_POWERS=lightning,storm,... node tests/e2e/run.mjs --only powers-all   # a slice of powers-all
node tests/e2e/run.mjs --only soak --merge       # re-run the soak alone and fold it into report.json
```

Unit tests need only Node 18 or later. End-to-end tests also need Playwright and its Chromium. Results go to
`tests/e2e/output/report.json` (or the `--out` folder), with one `<scenario>/result.json` per scenario and
screenshots beside them. `docs/TESTING.md` has every option, the helpers, and how to read a failure.

The final groups were merged into one table with the project skill's merge script
(`.claude/skills/browser-game-e2e-testing/scripts/merge-e2e.py`): the newest run of a scenario wins, and the slices of
a split scenario are kept apart so their coverage can be checked.

On a GPU machine, `soak` and `performance` should be run on their own. Both are marked `exclusive`, so the runner
already schedules them after the other scenarios.

---

## 4. Unit tests

The unit tests run in plain Node with no browser. They cover the deterministic simulation and the pure parts of the
UI, audio and render code. Simulation tests use `sim.rng` with fixed seeds and never touch the DOM, `Date.now` or
`Math.random`. Many of them run the **real full simulation** (every module), not stubs. The suite also includes the
long-run tests: the monkey-god soak, the chaos god, 150 unattended days, and the story-real-* campaign endings.

### 4.1 Suites by area

These counts are of tests registered per file in the working tree at the end of fix wave 8 (17 December, about
02:30). They were taken by importing each file with `node:test` replaced by a counting stub, so the tests themselves
did not run. Total: **1234 tests in 124 files**; the final full run on the release source passed all 1234 (the
five above the earlier 1229 are the follow-camera repair's tests). Helper files (`*-kit.js`, `story-helpers.js`) hold no tests.

| Area (prefix) | Files | Tests | What it covers |
|---|---|---|---|
| `divine` | 11 | 440 | The power matrix: each of the 78 powers is castable on a real city, takes 20 casts in one step, and changes magnitude with mastery rank (234 tests). The 18 aspects. XP and levels, pacing, hazards, the chaos god, the monkey-god soak, fix-list regressions |
| `beasts` | 8 | 156 | All 17 creatures on the real sim (spawn, orders, hurt, die, leave). The 13 animal forms (movement, act, ascend, save mid-stride). Possession. Hydra and cyclops natures. Rampage shares. The Titan |
| `story` | 13 | 88 | Campaign data and the beat engine. Omens, silence and the Absent path. Tips once per god. All endings on the real sim (`story-real-*`). Epilogues. Save/load mid-omen. Card backlog |
| `civ` | 10 | 82 | Founding, terrain and world generation determinism, growth through the ages, ops on `sim.api`, placement, Divine Plans and the Council (`civ-will`), roads, town plan, save/load continuity |
| `fix7` | 15 | 75 | Fix waves 7 and 8 (section 9.5): world ids and sealed fallen worlds, the founding slot, imports from before a fall, focus return, the descent spot, steady inspect buttons, Continue/Load on the first paint, F9 after a new people, forms in real time at low fps, forced-weather onset, far tree crowns, night light pools, the god never engulfing the camera, the narrow surge, crown headroom, real-time weather easing, flames and firelight, follow-camera sight lines through drawn trees, rocks and crags |
| `living` | 11 | 65 | Faith and fear, prayers, sickness, strife, rivals, raids, caravans, fauna, death and the "held in stone" state, step budget, determinism |
| `core`, `uicore` | 9 | 65 | RNG, clock, serialize/load round trips. Save slots, import validation, storage fallback. Settings and URL overrides. Sim clock under slow frames. Picking and casting. Titan and spring cross-module gaps |
| `audio` | 4 | 43 | Music theory, composer, mix, voice ledger, synthesis recipes for every power, creature, impact and UI sound, safe no-op without AudioContext |
| `hud` | 6 | 39 | Icons for every power, tooltips with no timers or limits, the age checklist, captions, the HUD fit planner at large interface and text sizes, death-cause wording |
| `controller`, `camera`, `game`, `menus`, `save` | 7 | 30 | Quick load confirmation, plan-tool rules, camera clearance of buildings and trees, unsaved-progress tracking, the death written to the world's slots, packed localStorage saves |
| `weather` | 1 | 18 | 400 days finite and in range, kinds by season, forced and permanent weather, drought, ash, snow out of season, natural and divine lightning, determinism, save/load continuity |
| `engine`, `terrain`, `vegetation`, `structures`, `beings`, `creatures`, `fx`, `avatar` | 27 | 109 | Pure render helpers: materials, atmosphere, terrain meshes, tree and building models and LODs, shadow hulls, roads and bridges, people, fauna and creature LODs, bolt paths, decals, the Tartarus chasm, avatar LOD and framing |
| `fixwave3`, `fix5` | 2 | 24 | Cross-module regression tests from fix waves 3a and 5: Tartarus pit and roads, walls and mortals over sunk ground, hearth durability, the ruinous-strike question, bridges and the walk grid, held peoples |

Largest single files: `divine-matrix` 259, `divine-powers` 83, `beasts-real` 71, `divine-hazards` 35,
`beasts-forms` 28.

### 4.2 History of the full-suite count

| Time | Full suite | Source |
|---|---|---|
| 16 Dec 04:54 | 33 pass | core foundation tests only |
| 06:55 | 843 pass | first full-suite run in the logs once the modules were built |
| 08:44 | 906 pass, 3 fail (timing and guard tests under load) | sim integration |
| 09:43 | 919/919; a later run 920 of 921 | civ/living/weather integration |
| 11:59 | 932/932 | sim cross-area requests and balance |
| 13:46 | 987/987 and 988/988 | fix wave 1 (powers, story text, visible god) |
| 14:26 | 989/989 | build-and-manage feature |
| 14:45 | 1018 of 1024 (failures in civ files being edited at the same time) | fix wave 2a |
| 15:26 | 1062 of 1064 (harpy and Veil of Mist tests near their edge) | fix waves 2b and 2c |
| 15:56 | **1077/1077** (167 s) | fix wave 3a; both failures fixed at their causes |
| 17:03–17:07 | **1132/1132** (194–452 s depending on load) | fix wave 4 and render wave 3 |
| 18:36 | **1152/1152** | fix wave 5 |
| 19:09 | **1159/1159** | render polish (wave 6) |
| 20:39–21:08 | 1170 of 1171, then 1175 of 1176 | fix wave 7 (shell), mid-wave: the one failure was the old `menus-fate` test that still expected a fall to leave the player's other slots alone; fix wave 7 seals every save of a fallen world on purpose, and the test was rewritten to the new rule |
| 21:22 | **1193/1193** | fix wave 7 (render) |
| 21:34–21:54 | **1202/1202** | fix wave 8 (shell), and the fix wave 7 verifier |
| 22:42 | **1205/1205** | fix wave 7 render repair |
| 23:32–23:57 | **1214/1214**, then **1219/1219** | render wave 8 and its verifier |
| 17 Dec 00:44 | **1226/1226** | follow camera clears crags, rocks and standing stones |
| 01:08 | **1229/1229** (128 s) | render wave 8 repair: the final full run before the last follow-camera repair |

The failures along the way came from four sources: wall-clock budget tests under load (made robust at 11:59),
RNG-edge tests whose stream changed when another module changed, files being edited at the same time, and one test
whose rule the game changed on purpose (fix wave 7, above). None was left failing. Fix wave 4 widened one test's
sampling window (`divine-matrix` scorched_earth, from 12 s to 20 s) because at 12 s the rank values were within ember
noise. Its measured ranks are 42/90/129/220 at 20 s. No other threshold was loosened.

---

## 5. End-to-end scenarios

Each scenario plays the real game in headless Chromium with real mouse and keyboard input. A scenario fails on any
console error or page exception unless it declares otherwise.

The final results are a merge of the final groups (`--jobs 1`). The newest run of each scenario wins. The groups and
the code they ran on:

| Group | When (UTC) | Code |
|---|---|---|
| `sim` | 16 Dec 18:01–18:46 | after fix wave 5 and the render polish, before the committed release `dist/` |
| `looks-perf` | 16 Dec 18:38–19:12 | the same |
| `offline` | 16 Dec 19:17–19:19 | the committed `dist/` of commit 930f0d4, over `file://`, network blocked (superseded by `r3-offline`) |
| `powers-a`, `powers-b` | 16 Dec 19:14–20:08, 20:23–20:58 | the release candidate, before fix wave 7 landed in `src/` |
| `soak2` | 16 Dec 22:05–22:15 | after fix wave 7, alone on the machine |
| `r2-shell`, `r2-life` | 16 Dec 22:35–23:20 | after fix wave 7 and fix wave 8 (shell) |
| `r3-looks` | 17 Dec about 01:34–02:05 | after render wave 8 (the group's report shows 01:52, the start of the last run merged into it) |
| `r3-perf` | 17 Dec 02:24–02:28 | the release `src/` (after render wave 8 and the follow camera), alone until `r3-offline` and `r3-forms` started at 02:28 |
| `r3-offline` | 17 Dec 02:28–02:29 | **the committed `dist/` of commit c07af5a**, over `file://`, network blocked |

| # | Scenario | What it checks | Result | Assertions | Time | Group | Key data |
|---|---|---|---|---|---|---|---|
| 1 | `boot-title` | Zero console errors. Only `index.html`, `dist/game.js` and `dist/game.css` requested (no outside origin, no web fonts). Title, menu and focus. How to Play and Credits fit, with the three.js MIT notice | pass | 32 | 75 s | r2-shell | requests: exactly those 3 files |
| 2 | `new-god-flow` | Real clicks from title through god, people and seed into play, for Zeus, Poseidon, Athena and Hades. 12 gods, 4 peoples, 6 numbered slots. HUD, 10-slot hotbar, signature power, run tied to a slot, exit and Continue | pass | 115 | 349 s | r2-shell | |
| 3 | `hud-panels` | God, civ, codex and chronicle panels by click and key. Closing, codex search and arming, aspects, prayers, minimap, tooltips, inspect for every subject kind, every pause and settings screen. 1024×640 and 1920×1080. No bad text or overflow | pass | 175 | 908 s | r2-life | note: the docked settings panel has no HUD button (reached through the pause menu) |
| 4 | `sim-progress` | 16× in the real frame loop, then 20 simulated days. Days, seasons, years, births, buildings, survival, no non-finite numbers | pass | 15 | 563 s | sim | 3.95 sim-s per frame at 0.85 fps. Day 20: pop 16 → 30, 18 buildings + 5 sites, Age II, 3 omens answered |
| 5a | `powers-all` slice A | Locked power refused with a toast. Then 39 powers armed and cast with a real click on a sensible target, world-enders through their confirmation. Per power: accepted, no error, effect recorded | pass | 146 | 3233 s | powers-a | 35 of 39 made an effect object; picture changed only: lower; nothing detected: snow, reap, petrify |
| 5b | `powers-all` slice B | The other 39 powers, the same checks | pass | 150 | 2085 s | powers-b | 30 of 39 made an effect object; picture changed only: rain, fog, raise, smooth, ore_gift, forest, possess; nothing detected: banish, metamorph |
| 6 | `sculpt-terrain` | Raise, Sink and Level with the held mouse. Heights, `heightVersion`, mesh follows the sim, stops on release, brush keys | pass | 28 | 255 s | sim | raise 4.79 → 18.74 m, sink back to 6.8 m. Level roughness 9.12 → 0.24 and range 58.3 → 1.8 m |
| 7 | `weather` | Rain, storm, snow and clear from the hotbar. State changes at once and settles physically, HUD names it, picture differs by more than 2× noise, lightning in storm | pass | 27 | 233 s | r2-life | noise 6.16. Rain 16.96, storm 17.78, snow 83.42 mean difference |
| 8 | `forms` | All 13 forms: descend through the form picker, follow camera, W/Shift/Space movement, act with E, ascend with F | pass | 134 | 728 s | r2-life | every form descended, moved, acted and ascended (eagle moved 394 m) |
| 9 | `creatures` | All 17 creature types appear, finite, with a rig. Centaur selected by click, ordered by right-click, stance changed, possessed and steered. Minotaur banished. No rig left drawn after every creature is banished | pass | 129 | 620 s | r2-life | 17/17 types |
| 10 | `story` | Omen pauses time and is answered with a number key. An ending reads as a win. "Shepherd a new people" keeps level, powers and chronicle | pass | 34 | 105 s | r3-looks | omen `stone_winter` ("The First Winter") |
| 11 | `civ-death` | Firestorm, plague, quake and meteor on the city, then the god strikes the survivors. `civ:died` byGod, Kataklysm, victory badge, no "game over" wording, a new people | pass | 19 | 74 s | r3-looks | 0 of 16 alive. Ending "Kataklysm — A god's victory" |
| 12 | `ages` | `setAge(0…5)`: more buildings and types per age, HUD medal follows, picture changes, draw calls per age | pass | 53 | 436 s | sim | 8 → 169 buildings, 4 → 41 types, pop 16 → 705 |
| 13 | `save-load` | Slot 1, Slot 2 and quick at three moments. Each load equals its save: time, seed, god, XP, people, buildings, resources, creatures, weather, sea level, hotbar, terrain checksum, first person's position. Continue after reload | pass | 18 | 220 s | r2-shell | Continue appeared 4.5 s after reload (13.3 s in the earlier run) |
| 14 | `settings-accessibility` | High contrast, dyslexia font, reduce motion and flashing, colour vision modes, text and interface size, captions, a rebinding. All persist over a reload | pass | 35 | 269 s | r2-shell | |
| 15 | `gamepad` | Scripted standard pad: pan, turn, hotbar, cast, cancel, descend and ascend, body movement, pause | pass | 15 | 197 s | r2-shell | Playwright cannot emulate a pad, so `getGamepads()` is replaced |
| 16 | `no-limits` | No cooldown, mana, charge, recharge, energy or stamina wording in UI or state. 30 Thunderbolts in one burst through the sim. 30 real clicks on 30 frames | pass | 8 | 720 s | sim | limit words: none. 30/30 sim casts in 54.9 ms. 30/30 click casts, power stays armed |
| 17 | `offline-dist` | Only with `--dist`. Built game over `file://` with every non-file request aborted: title, no outside requests, no errors, run starts, save and load work | pass | 7 | 84 s | r3-offline | against the committed `dist/` of commit c07af5a (2,990,334 bytes); also passed against 930f0d4 at 19:19 |
| 18 | `looks` | Twelve quality-high beauty shots (title, day, dusk, night, storm, city, observatory, hydra, manifest god, eagle, world's end, ending). Each must be a real picture | pass | 19 | 911 s | r3-looks | |
| 19 | `performance` | Age-of-Wonders city at low and medium for 30 frames: draw calls, triangles, frame time, engine CPU, `sim.step` at 8×. Fails only above 2× the call budget | pass | 8 | 288 s | r3-perf | low 163 / 178 calls, 442k / 452k triangles, 0.73 fps; medium 229 / 253, 1.00M / 1.07M, 0.39 fps (section 7.1) |
| 20 | `soak` | 10 real minutes at 8× with random valid actions. No page error, non-finite number or bad text. Heap, DOM, geometries and textures must level off. At least 4 actions a minute | **inconclusive (fail)** | 7 | 642 s | soak2 | 33 actions in 10 min (needs more than 40) at 0.85–1.33 fps. Heap 226 → 240 MB, DOM 826 → about 1030, geometries flat at 300 from minute 8, textures flat at 170 from minute 7 |

**Totals:** 19 of 20 scenarios pass, with **1174 assertions** (both `powers-all` slices counted). `soak` is
inconclusive: it is counted as not passing.

**`powers-all` coverage.** Slices A and B list disjoint sets of 39 powers each, so together they cast all 78. After
render wave 8 a third, partial run in `r3-looks` cast 15 powers again (lightning, rain, storm, snow, tornado, wave,
raise, heal, harvest, tartarus, fire, hearth, firestorm, summon_dragon, sig_zeus): **60 assertions, pass**. It is a
re-check of the powers whose drawing changed, not a replacement of the slices. In it, 11 of 15 made an effect object,
4 changed the picture only (rain, snow, raise, harvest) and none showed nothing. "Nothing detected" in the slices
means the cast was accepted with no error but the scenario's detectors (effect objects, a picture difference) saw no
change within its short window: snow is checked in `weather`, reap by the unit tests `divine-matrix` and
`divine-powers` (people die), petrify and metamorph by unit tests on the real sim (`living-held`, `divine-fixlist`),
and banish by `creatures`.

**Re-runs after fix waves 7 and 8.** These scenarios were re-run on the fixed code and all pass: `boot-title` 32,
`new-god-flow` 115, `save-load` 18, `settings-accessibility` 35, `gamepad` 15, `hud-panels` 175, `weather` 27,
`forms` 134, `creatures` 129, `story` 34, `civ-death` 19 (r2 groups); after render wave 8, `looks` 19, `story` 34,
`civ-death` 19 and the 15-power spot check (r3-looks). Not re-run after fix waves 7–8: `ages`, `sim-progress`,
`sculpt-terrain`, `no-limits` and the two `powers-all` slices (their areas were not touched by those waves except
for the drawing, which the spot check covers). Run before render wave 8's weather easing (`src/render/easing.js`,
22:53 to 00:07) and the follow-camera work, and not re-run after them: `weather` (22:54), `creatures`, `hud-panels`
and `forms` (a `forms` re-run was in progress, section 1). On the release code: `performance` (r3-perf, 02:28)
and `offline-dist` against the committed `dist/` of c07af5a (r3-offline, 02:29), both pass.

**Earlier run, for comparison.** The first merged run (finished 16 Dec 15:10, before the perf passes and fix waves
3a–8) also had 19 of 20 passing, with 1136 assertions. Its soak managed only 5 actions in 10 minutes at 0.1–0.26 fps,
and `performance` measured low 166 calls / 1.14M triangles, medium 311 / 2.39M.

**Game bugs found by the e2e scenarios** (most failures met along the way were timing races at 0.1 fps in the tests
themselves: panels still sliding in, toasts fading on a wall clock, a save probe taken after an asynchronous write):

- Works floating over the Tartarus pit. Fixed in render wave 3; in fix wave 5 the pit stops above the sea.
- The form HUD saying "You walk among them" while flying. Fixed in wave 2b.
- The stale committed `dist/` (it threw on boot). Fixed: rebuilt and committed at 19:17 (commit 930f0d4), and
  `offline-dist --dist` passed against it.
- The inspect panel's stance buttons moving under the cursor while `creatures` clicked them. Fixed in fix wave 8 (U1).

---

## 6. Design brief compliance

One row per item of the design brief. "Audit" is the verdict of the two independent final audits (section 9.4), which
played the **committed build** over `file://` with real input on 16 December (about 19:20–20:38), before fix waves 7
and 8. "Now" is the status after fix waves 7 and 8. "Unit" means a test in `tests/unit/` (file :: test name,
shortened), "E2E" a scenario from section 5. Where the two audits differed, both verdicts are shown.

**Summary:** of 34 rows, **27 met**, **4 met in tests but not (fully) seen in real play** (the later game: transform,
the survival endings, the later ages, the observatories), and **3 partly met** (art, materials, sound not judged by
ear). Nothing is unmet.

| Brief item | Audit | Now | Evidence |
|---|---|---|---|
| **Browser game, real-time 3D on canvas** | met | **Met** | `index.html` runs straight from `file://`; three.js WebGL on one canvas; zoom, tilt and pan by wheel and right-drag (audit). E2E `boot-title`, `new-god-flow` |
| **Offline only** | met | **Met** | 17 audit sessions on the committed build: 0 non-file requests. E2E `boot-title`: only the 3 local files requested. E2E `offline-dist` (pass, committed `dist/` of 930f0d4). `dist/game.js` holds no fetch, XHR or WebSocket |
| **English** | met | **Met** | All UI, menus, chronicle, omens, tips and endings (audit). The text review lens read every user-facing string (section 9.1) |
| **Free, no purchases** | met | **Met** | No shop or purchase UI; Credits say "Free to play"; MIT `LICENSE` |
| **Original assets only** | met | **Met** | `THIRD_PARTY.md`: no third-party art, audio, fonts or text; `dist/` has only `game.js` and `game.css`. Only three.js (MIT) is bundled; its notice is checked in Credits by E2E `boot-title` |
| **Delivery: full project and test report** | partly (the report was a draft) | **Met** | `src/`, `tests/`, `docs/` (this report, `PLAYER_GUIDE.md`, `ARCHITECTURE.md`, `TESTING.md`, `STORY.md`), `build.mjs`, `README.md`. The draft's stale claims (a crashing `dist/`, blank results) are gone |
| **A Greek god watching a civilization, like SimCity** | met | **Met** | 12 Olympian gods, 4 peoples, a god's-eye view over a self-running village (audit). E2E `new-god-flow` |
| **Hybrid city builder; RPG only for the god** | met | **Met** | Divine Plans, raise or ordain, the Council; god level, three XP tracks, skill points, Aspects, mastery ranks; mortals do not level. Unit `civ-will` (13), `divine-god` |
| **Art: hyper-realistic, soft dark yet vibrant tones** | partly (both) | **Partly met** | Wide views have a soft palette with mist and a vivid sea (audit). Fix waves 7–8 replaced the flat far-tree hexagons with leafy crowns, the flat night disc with soft multiplicative light pools, the cone flames with animated flames and firelight, and the spiky trident surge with water (section 9.5). **Close-ups stay stylized and simple, not photoreal** |
| **Detailed materials and animation** | partly | **Partly met** | Animated people at work, eagle flight, lightning arcs, craters, fire; animated hearth, brazier and torch flames with firelight (render wave 8). Close-up models and materials are simple |
| **Ancient history setting** | met | **Met** | Greek peoples and names, hide shelters to marble, the Road of Ages (audit) |
| **Open world** | met | **Met** | A 3072 m island, 3 rival settlements, 85 fauna, a minimap; free camera and flight (audit) |
| **Living population; the civilization moves on its own** | met (both) | **Met** | At 16× with no input: pop 19 → 21, buildings 8 → 10, prayers, a centaur incursion, an omen (audit). Unit `civ-growth` :: "a camp left alone for 24 days grows, builds, learns"; `living-world` :: "150 days unattended". Unattended 300-day soaks reach Aether (section 8.1) |
| **The world is shaped by and reacts to the god** | met | **Met** | Raise Land made an island; after Keraunos the survivors moved and named the god "The Tyrant" (audit). Unit `living-faith` (mercy raises faith, wrath terrifies), `story-engine` :: "reactive beats answer to what the god does" |
| **Branching story** | met (both) | **Met** | Omens "The Naming" and "The First Winter" with three answers, each with its own chronicle text (audits). E2E `story`, `sim-progress` (3 omens answered). Unit `story-*` (88) |
| **The god is life-size above the world** | met | **Met** | A colossal translucent god in the default view (audit). Unit `avatar-framing`, `avatar-lod`; fix wave 7 keeps the god from engulfing the camera (`godAvatar.js framedPlacement`, the god's-eye arm). E2E `looks` (manifest god) |
| **Descend as an animal** | met (both) | **Met** | Eagle and horse forms in play (audits). 13 forms: E2E `forms` (13/13 descend, move, act, ascend), `gamepad`. Unit `beasts-forms-real`, `fix7-shell8-forms` (forms move in real time at low fps), `fix7-shell-descent` (the body lands clear of buildings and the hearth) |
| **Summon creatures** | met (both) | **Met** | Dryad and Pegasus summoned, ordered and listed (audits). E2E `creatures` 17/17. Unit `beasts-real` (71), `divine-powers` summon tests (14) |
| **Control weather** | met (both) | **Met** | Gentle Rain and Clear Skies changed the weather (audits). The brief audit saw no rainfall within 15 s at about 1 fps; fix wave 8 makes the god's weather show within a few sim-seconds and the drawn weather follow the sim in real time (unit `fix7-shell8-weather`, `fix7-render8`). E2E `weather`. Below about 4 fps the sim itself runs slower than real time (section 10) |
| **Transform** | partly (metamorph and possess locked at the levels reached) | **Met in tests; not seen in real play** | Animal forms seen in play. Unit `divine-fixlist` :: "one Metamorphosis 'restore' gives back everyone shaped nearby", `living-held` (7), `beasts-forms` possession tests. E2E `creatures` (possess and steer); `powers-all` casts metamorph and petrify without error |
| **Shoot elements like lightning** | met / partly (not aimed at people) | **Met** | Thunderbolt killed people and ruined a shelter; Keraunos crater; Kindle Flame fires (brief audit). Unit `divine-matrix`, `divine-hazards` (35), `fx-boltpath`. E2E `powers-all`, `civ-death` |
| **Freedom to do anything** | partly (powers are level-gated) | **Met** | Help, harm, build, sculpt and summon are open from level 1; killing your own people asks once, with "Don't ask again". Later powers unlock with level, as the brief's "gains powers by deeds" asks |
| **Victory: keep the civilization alive, or destroy it; both a win** | partly (survival endings not reached in play) | **Met in tests; destroy path seen in real play** | Both audits reached Kataklysm, headed "A god's victory". Survival endings: unit `story-real-paths` (Apotheosis, Dread Throne), `story-real-absent` (Free City), `story-real-titan`, `story-endings` :: "every ending can be reached … exactly once"; headless campaigns (section 8.4) |
| **Core actions: build & manage, watch, destroy, help, heal, create, morph** | met (both) | **Met** | All seen in play (audits). E2E `hud-panels`, `civ-death`, `powers-all`, `sculpt-terrain`. Unit `civ-will`, `living-prayers` :: "a gift of food near the petitioner answers it" |
| **Progression: stone shelters to a magical capital, unlocking travel** | partly (age II+ not reached in play) | **Met in tests; not seen in real play** | E2E `ages`: 8 buildings / 4 types / pop 16 at Age I up to 169 / 41 / 705 at Age VI, the picture changing each age. Unit `civ-world` :: "debug.setAge builds a plausible, populated city for every age". Attended headless campaigns reach Aether on days 153–171 (section 8.1). Travel buildings (sky docks, aether gates) in the Age of Aether |
| **References: ancient observatories, mythological creatures** | partly (observatories not seen built) | **Creatures met; observatories met in tests, not seen in real play** | 17 creatures (E2E `creatures`). The observatory line (Circle of Sighting Stones, Gnomon Tower, the Great Observatory) is in the age data and was built by the AI on attended seeds (section 8.1); E2E `looks` has an observatory beauty shot from a fixture |
| **The god gains XP and powers by deeds, good or destructive** | met (both) | **Met** | Wrath, Grace and Wonder XP rose with deeds; level-ups with new gifts (audits). Unit `divine-pacing` :: "a destroyer and a kind god earn comparably", `divine-fix4`. Section 8.2 |
| **Tips, but full player control** | met (both) | **Met** | Tip cards with "No more tips"; nothing forced (audits). Tips step aside while an ending card is up (after the audit). Unit `story-engine` :: "tips are shown once per god, never twice" |
| **Prayers can be answered** | partly (newplayer: the session was lost before an answer) | **Met** | A prayer tooltip names the powers that answer it (audit). Unit `living-prayers`, `living-newplayer` :: "every power named as an answer to a prayer answers it". E2E `hud-panels` (prayers panel) |
| **Failure permanent for the civilization only; the god moves to a new one** | met / partly (newplayer: loading the founding save in Slot 1 brought the people back and reset the god) | **Met** | Fixed in fix wave 7: a fallen people is sealed into **every** save of its world (founding slot, own slots, autosave, quick save), the world id goes on a fallen-world list, and the Load screen shows "They have fallen"; fix wave 8: F9 after "Shepherd a new people" no longer loads the ended world. Unit `fix7-shell-fate` (5), `fix7-shell-seal` (5, including imports of a file saved before the fall), `fix7-shell8-saves`, `menus-fate`. E2E `civ-death`, `story`, `save-load`, `new-god-flow` re-run green |
| **Detailed HUD** | met (both) | **Met** | Top bar, meters, minimap, prayers, creatures, god plate, hotbar, context strips, inspect (audits). E2E `hud-panels` (175 assertions at 1024×640 and 1920×1080). Unit `hud-*` (39) |
| **Multiple save slots** | met / partly (the pause menu named the wrong slot) | **Met** | Autosave, Quick, Slots 1–6, Export, Delete, Import (audits). The pause menu's slot line follows the slot in use (fix wave 7). E2E `save-load`: three slots with full state equality. Unit `uicore-save`, `save-import-pack` |
| **Orchestral fantasy sound** | met | **Partly met (output measured, not listened to)** | A synthesized orchestra (strings, horns, brass, flute, aulos, choir, lyre, harp, timpani), one theme across six age palettes, a sound for every power, creature and UI action, no audio files. The audit measured a running AudioContext with output RMS 0.02–0.04. Unit `audio-*` (43). Nobody has judged it by ear |
| **No timed power limits; XP for destruction or good; tone of ultimate power** | met (all) | **Met** | 5 extra Thunderbolts about 300 ms apart all fired (audit). E2E `no-limits`: no limit words, 30/30 sim casts, 30/30 click casts. Unit `divine-matrix` :: "no power … carries a cooldown, charge, mana, energy or cost". The Titan's 25% gate on banish and possess is a stated, non-timed rule (section 10) |

---

## 7. Performance

### 7.1 Budgets and measurements

Budgets for a city view, whole frame including shadow and post passes (`docs/ARCHITECTURE.md` §6.1):

| Tier | Draw calls | Triangles |
|---|---|---|
| low | 250 | 0.5 M |
| medium | 450 | 1.5 M |
| high | 700 | 3 M |

**E2E `performance`** (group looks-perf, 16 Dec 19:12, after both perf passes and render wave 3, before render wave
8). Age-of-Wonders city: 146 buildings, 508 people, 12,231 trees. The final re-run after render wave 8 is below.

| Tier | Draw calls avg / max | Triangles avg / max | Frame (SwiftShader) | Engine CPU | `sim.step` at 8× avg / max | Heap |
|---|---|---|---|---|---|---|
| low | 149 / 156 | 439k / 452k | 2603 ms | 30.8 ms | 1.75 / 28.4 ms | 254 MB |
| medium | 227 / 258 | 928k / 988k | 2589 ms | 24.2 ms | 0.68 / 31.1 ms | 320 MB |

**Earlier run** (12:39, before both perf passes), for comparison: low 166 / 181 calls, 1.14M / 1.34M triangles;
medium 311 / 338 calls, 2.39M / 2.60M triangles. The triangle counts are now inside budget at both tiers.

**After render wave 8** (render agent's measurement and its verifier's, headless Chromium from `src/`, seed 7, Age 4
city, 10 frames a view, avg / max):

| View | Calls (low) | Triangles (low) | Calls (medium) | Triangles (medium) |
|---|---|---|---|---|
| city | 174 / 185 | 445,736 / 458,034 | 255 / 272 | 1,006,887 / 1,064,782 |
| high divine view (1400 m) | 184 / 195 | 428,001 / 440,154 | 262 / 273 | 1,071,288 / 1,111,874 |
| wide (2600 m) | 174 / 184 | 417,338 / 428,668 | 251 / 263 | 1,031,641 / 1,076,639 |

The verifier's own re-measurement matched within a few thousand triangles (low city 173 / 186 calls, 443,524 /
457,853 triangles). A forest world (Drymioi, seed 3) peaked at 446,874 at low, and low at night from 1400 m at
439k. Before render wave 8 the high divine view at low peaked at **500,424**, just over budget: the new far tree
crowns (fix wave 7) had used up the headroom. Render wave 8 gave low 18-triangle crowns that thin with distance, and
stopped animated crops, sails and flags casting into the far shadow cascade. At its worst measured frame low now keeps about 42k
triangles (8%) of headroom, and medium about 0.39M.

**Final e2e `performance`** (group r3-perf, 17 Dec 02:24–02:28, alone until its last half minute, on the release
`src/` after render wave 8 and the follow camera; the scenario's own late-city view, 30 frames):

| Tier | Draw calls avg / max | Triangles avg / max | Frame (SwiftShader) | Engine CPU | `sim.step` at 8× avg |
|---|---|---|---|---|---|
| low | 163 / 178 | 442,081 / 452,422 | 1367 ms (0.73 fps) | 18.5 ms | 0.81 ms |
| medium | 229 / 253 | 1,004,373 / 1,072,137 | 2535 ms (0.39 fps) | 17.9 ms | 0.66 ms |

### 7.2 History: the two perf passes

The views were measured with `shot-long.mjs`: seed 7, time 0.42, fixed cameras, age 3 close plus age 4 close, street,
wide and island. "Forced" is one frame with every shadow cascade forced to redraw, the worst case. Each cell is
**calls / triangles**.

- Column A is the original render code on the sim of that time.
- Column B is after the shadow and LOD pass (16 Dec 15:52).
- Column C is after the god-avatar, people, fauna and creature LOD pass (17:02).

| Tier | View | A: original (forced) | B: after perf pass (forced) | C: after LOD pass (forced) | Budget |
|---|---|---|---|---|---|
| low | age 3 close | 218 / 1099k | 167 / 555k | **148 / 416k** | 250 / 500k |
| low | age 4 close | 234 / 1780k | 180 / 660k | 153 / 520k | |
| low | street | 272 / 1414k | 230 / 766k | 175 / 551k | |
| low | wide | 170 / 1166k | 138 / 574k | **129 / 427k** | |
| low | island | 201 / 1427k | 168 / 702k | 159 / 550k | |
| medium | age 3 close | 473 / 3056k | 323 / 1260k | **300 / 1051k** | 450 / 1.5M |
| medium | age 4 close | 482 / 3651k | 331 / 1517k | **303 / 1204k** | |
| medium | street | 506 / 2826k | 394 / 1530k | **359 / 1212k** | |
| medium | wide | 444 / 2754k | 284 / 1199k | **275 / 1028k** | |
| medium | island | 467 / 2999k | 280 / 1411k | **270 / 1210k** | |
| high | age 3 close | 518 / 4224k | 377 / 2336k | **350 / 2048k** | 700 / 3M |
| high | age 4 close | 519 / 4970k | 385 / 2672k | **356 / 2373k** | |
| high | street | 537 / 4037k | 435 / 2713k | **396 / 2404k** | |
| high | wide | 500 / 4854k | 345 / 2470k | **338 / 2256k** | |
| high | island | 490 / 3778k | 323 / 2038k | **314 / 1783k** | |

Bold means inside both budgets. At that point low was still over budget in three forced views (520–551k) and in the
creature showcase (573–596k). The later work in sections 7.1 and 9 (far building LOD, tree crowns, shadow gating)
brought the measured low city views to 417–458k.

**What did it:**

- **Shadow passes:** forced-frame shadow triangles fell from 0.49–0.99M to 0.09–0.20M at low, 1.8–2.6M to
  0.48–0.66M at medium, and 2.3–3.4M to 0.94–1.31M at high. The changes were one depth proxy per city,
  "block hull" shadows, per-cascade culling, and slope-gated terrain shadows.
- **The god avatar:** from 21 calls to 12. Triangles fell from 154k to 38k at low, 222k to 82k at medium, and 306k to
  117k at high. The avatar has single-pass materials and a far level, with the near level used only when the god
  fills more than 55% of the view height.
- **People:** a fourth "distant" level, lighter mid geometry at low, and per-cascade culling. People at street view
  fell from 115k to 26k at low, 175k to 105k at medium, and 285k to 159k at high.
- **Trees** (fix wave 7 and render wave 8): far crowns of 24 triangles (18 at low) with a 12-triangle shadow crown,
  thinned with distance at low.

Run-to-run variation is about ±50–100k triangles at the same view; the sim was being edited between measurement runs.

### 7.3 Auto quality

`auto` (the default setting) picks `low` on a software rasteriser and `high` otherwise. It probes frame times once and
settles a step up or down. Dynamic resolution then scales the render target between 0.55 and 1 toward a 22 ms frame,
and drops a tier if it stays slow at the floor.

**Measured** (perf pass, SwiftShader, no quality parameter, with three test browsers running): it started on low
with auto on. After 90 frames it was still on low, with resolution scale and pixel ratio 0.8, at about 10 fps,
107 calls and 271k triangles. `?quality=` in the URL wins only until the player picks a quality in Settings, and a
`settings:changed` event for quality switches the tier at once (render wave 3, confirmed by the re-check). A quality
round trip low → medium → low on one page gave no errors (render wave 8 verifier).

The probe-up path to `high` on a real GPU was not exercised, because there is no GPU here.

### 7.4 Simulation step times

All of these were measured under machine load, so they are upper bounds.

| Measurement | Result | Source |
|---|---|---|
| Organic city, pop 633, CPU time per step | avg 1.76 ms, p99 8.14 ms, max 15.05 ms (2 of 1440 steps over 12 ms) | civ integration, 09:24 |
| City of 795 | avg 1.83 ms, max 13.3 ms | civ integration, 09:24 |
| After splitting the council tick and staggering civ timers, pop 630 / 795: worst step as the per-step minimum of 4 runs | CPU 9.7 / 9.2 ms. Wall clock 8.5 / 14.3 ms (the 14.3 ms step used 7.0 ms CPU) | sim balance, 11:59 |
| Average step after the split | 1.6–2.1 ms | sim balance, 11:59 |
| `sim.step` at 8× in the browser (E2E `performance`, 19:12) | low avg 1.75 ms, max 28.4 ms. Medium avg 0.68 ms, max 31.1 ms (earlier run: 6.68 / 83.5 and 5.62 / 71.9 ms) | e2e result |
| Unit budget tests | `living-world` :: "the living world averages well under 0.6 ms a step with 600 citizens". `story-engine` :: "the story step is cheap". `civ-world` step-time test (made robust to load at 11:59) | unit tests |

The "worst step under 12 ms" target is met when judged by the per-step minimum over repeated runs. Single samples
under load still exceed it. The council's plan half can still take about 8 ms on its own.

---

## 8. Campaign and balance measurements

Everything here was run headless in Node on the real full simulation, with scripted god policies.

### 8.1 Age pacing

Targets (fix wave 2b): Bronze day 10–20, Iron 40–55, Marble 75–95, Wonders 110–135, Aether 150–180 when attended.
Unattended cities are slower but must never stall.

**Attended, final tuning** (fix wave 2b, 15:26, 200 days). Day each age was reached:

| Seed | People | Bronze | Iron | Marble | Wonders | Aether |
|---|---|---|---|---|---|---|
| 7 | pedioi | 17 | 51 | 85 | 122 | 169 |
| 23 | thalassioi | 14 | 43 | 81 | 119 | 158 |
| 42 | drymioi | 19 | 49 | 90 | 129 | 169 |
| 99 | aithrioi | 21 | 53 | 94 | 132 | 171 |
| 5 | thalassioi | 14 | 42 | 79 | 115 | 153 |

All inside the windows except seed 99's Bronze (day 21, one day late).

**Unattended** (same tuning, 300 days):

- Aether on day 192, 222, 207 and 219 (seeds 7, 23, 3, 9).
- Each comes after the attended day on the same seed.
- All four end in **free_city**.

Before the "patience" population gate (fix wave 2b), an unattended city stalled in the Age of Wonders and free_city
never came. That was a major campaign finding.

**Re-check at commit 5d7317c** (16:11):

- Absent Hermes (seed 9): Age IV on day 151, Aether on day 224, Titan wakes on day 238, free_city on day 242.
- Absent Demeter (seed 3): Aether on day 202, free_city on day 224.

The original run of the absent Hermes god had stalled for good in Age IV.

**Earlier tuning, for history.** At 09:24 the attended Aether came on days 153–174. The unattended runs never
reached Aether, because it needs 460 people. At 11:59 the attended Aether came on days 169–197, and two of six
unattended seeds reached Aether on their own.

### 8.2 XP pacing

| Measurement | Result | Source |
|---|---|---|
| Kind god, time to level 5 at 1× | 9.3, 10.7 and 9.9 minutes (seeds 7, 11, 3) | sim integration, 09:00 |
| Wrath god / mixed god, time to level 5 | 1.4 and 6.9 min / 2.6 and 5.6 min | sim integration |
| Seed 7 over 240 minutes | all unlocks by about 214 min. Titan ending at 223.5 min. Level 27 at 226 min | sim integration |
| One Keraunos on a day-1 tribe | 412 XP, 12 of 16 killed (powers review) → 248 XP, level 1→3 (re-check) → **about 124 XP, level 2** (fix wave 4) | review, re-check, fix wave 4 |
| Kind god, first days | level 3 by day 6 with 317 XP (was 216) after the new prosperity XP | fix wave 4 |
| Destroyer vs kind god | within one level of each other, both level 4 or higher at 12 minutes (unit `divine-pacing`) | unit test |
| Harvest spam, 120 casts | 490 XP → 137–142 XP (diminishing over full stores) | fix wave 2a, re-check |
| Form-action spam, 60 s | raven 681 → 48 XP, eagle 381 → 51, lion 345 → 22 | re-check |
| Raise and lower the same ground, 60 s | about 600 → 10 XP | re-check |
| Level cap | kind Poseidon: level 26 at the end of civilization 1, level 30 on about day 25–27 of civilization 2 (was level 30 by day 69 of civilization 1). After the cap a "renown" track keeps granting skill points (11 times in that run). Accepted as designed in fix wave 4 | re-check, fix wave 4 |
| Ending XP | scaled by the life it closes: `endingWeight = 0.05 + days/25 + age×0.16`, so a hamlet ended in its first hour pays about a twentieth. Unit `story-endings` :: "an ending rewards by the weight of the life it closes" | fix wave 4 |

### 8.3 The Titan finale

The original review found three problems:

- The Titan levelled the capital whatever the god did.
- An unfought Titan camped for 24 days (the population fell to 19).
- A per-day damage cap limited the god (a "timed limit", major).

Current behaviour:

| God behaviour | Result | Source |
|---|---|---|
| Ten different powers in rounds | Titan 100% → 0% (fallen) in 18 sim seconds | re-check A (#37) |
| Capital at age 5, "defend", a different power every 1 s | fell after 1.00 day, ending apotheosis. City 703 → 686 people, 166 → 158 standing buildings | re-check B |
| Slay policy | falls after 1.6 days. Never nearer than about 1087 m. Pop 703 → 707, 173/172 standing | re-check A (#3) |
| Repeated bolts | held about 1.1 km out, falls after 9.5–9.6 days, city untouched | fix wave 2a, re-check A |
| Answers "defend" and does nothing | turns back after 5.4 days with 108/172 standing. Ending shaded "scarred" ("Endures, scarred, in your light"; "four in every ten of its roofs are rubble") | re-check A (#2) |

The Titan cannot be beaten by a handful of blows. Unit `core-gaps` tests check five things:

- It hardens against one kind of blow repeated.
- A god who varies the attack wears it down faster.
- Heavy blows stagger it.
- Banish and possess take it once it is worn to 25%.
- Killing it ends the trial and is rewarded once.

`beasts-creatures` :: "a Titan stayed by the god … stops breaking things".

### 8.4 Endings reached

The seven endings are apotheosis, dread_throne, free_city, titan_pact ("The Pact of Stone"), titanomachy
("The Elder Dawn"), kataklysm and lost_people. A people held in stone and let go ends as kataklysm with the fate
"was left in stone by its god".

| Where | Endings reached |
|---|---|
| Unit, real sim (`story-real-*`) | Apotheosis, Dread Throne, Free City, both Titan-side endings ("Titanomachy, the Two Thrones" and "Titanomachy, the Elder Dawn" in the test names), Kataklysm (world-ender and bolts), Lost People. One chronicle record each, no scolding text |
| Campaign review runs (7 runs, 260–300 days) | kind Zeus and Poseidon: two apotheosis each. Chaotic Hades: 60 peoples, 58 kataklysm + 2 lost_people, god level 30. Tyrant, absent and mixed runs: no ending inside the window (before the stall fix) |
| Re-check runs at 5d7317c | kind Poseidon: four apotheosis endings, about 50–60 days each, shading matching the ruins. Absent Hermes and Demeter: free_city. Chaotic Hades: 57 civilizations, 0 errors |
| Soaks | attended 270-day soaks (11:59): free_city on all 6 seeds. Unattended (15:26): free_city on all 4 seeds |
| E2E | `civ-death`: Kataklysm. `story`: a win screen through `endRun`, then a new people |

**Not reached in a natural campaign:** dread_throne, titan_pact and titanomachy. The scripted tyrant kept its city
below Age V. These endings are covered only by the `story-real-*` unit tests.

### 8.5 Determinism and save/load identity

| Check | Result |
|---|---|
| Chaos soak (`EOO_SOAK=full`), 4 seeds × 300 days, each run twice | about 6300–6400 casts, 460–520 descents, 520–590 possessions, 41–55 omen answers and 9–13 save/loads per seed. No errors, no non-finite values, deterministic on all 4 seeds |
| Campaign review: invariant scan every sim day over all 7 long runs | nothing found. `serialize()` equal right after `load()` every time |
| Mid-run save/load continuing identically | first reported broken (civ caches). Fixed in fix waves 2a and 3a (`fixwave3` :: "a save is a cache boundary for the civ core too"). Re-check: natural play for 2 days, volcano, possess, wake, meteor, Divine Plans and council, wolves, Aphrodite peace, petrify and a raging cyclops all continue identically |
| Save/load with plans, a road plan, weights and a demolition in hand | identical for 240 s (re-check B) |
| City save/load, 30 days | identical on seeds 7, 23 (with god acts) and 42 (fix wave 2b) |
| Terrain round trip | 0 height cells and 0 fertility cells differ after reload (11:59; earlier 132 cells differed by up to 0.0099 m from quantisation). Unit `core-crossfix` :: "the reloaded world is bit-identical" |
| World generation | deterministic on seeds 1, 2, 3, 5, 7, 11, 23, 42, 99 and 1234 |
| Raider boats after load | max jump 0.8 m in both runs (was about 100 m) |
| Unit | `civ-founding` :: "the full game (every module) is deterministic too". `divine-soak` :: "the same seed and the same monkey give the same world, saves and loads included". `divine-chaos`, `living-world`, `story-engine` determinism tests. `fix5` pit and bridge save/load continuity |
| E2E `save-load` | the loaded world equals the saved one on every listed field for Slot 1, Slot 2 and quick. A node probe found 0 terrain cells different in 4 seed/age cases |

**Caveat:** in the browser, the same camera view varied by about ±50–100k triangles between render measurement runs.
The render reports put this down to the sim being edited between runs and to real-time stepping. It was not
investigated as a determinism problem.

---

## 9. Review process

### 9.1 Lenses

After integration, six "playtester" agents each reviewed the game through one lens. They reported verified findings,
each with evidence, a repro and suspected files, and fixed nothing themselves.

| Lens | How it played | Findings | Blocker | Major | Minor | Polish |
|---|---|---|---|---|---|---|
| `powers` | all 78 powers cast on a grown city (seed 7, day 45), each followed for 120 s against a no-cast control | 15 | – | 4 | 8 | 3 |
| `campaign` | 7 long headless campaigns (260–300 days) under kind, absent, tyrant, mixed and chaotic gods, plus Titan, cyclops, determinism and XP probes | 14 | – | 6 | 5 | 3 |
| `stability` | `npm test`, e2e save-load, settings and performance runs, save import and storage edge cases | 8 | – | 2 | 4 | 2 |
| `text` | every user-facing string in data, story, HUD and menus, plus four long runs read for wording | 23 | – | 2 | 14 | 7 |
| `brief` | each line of the design brief checked with evidence | 8 | 1 | 3 | 3 | 1 |
| `newplayer` | two full sessions in headless Chromium using only real mouse and keyboard input, reading every screenshot | 15 | – | 1 | 9 | 5 |
| **Total** | | **83** | **1** | **18** | **43** | **21** |

By area: content-text 27, sim-god 24, ui 15, sim-civ 10, shell-audio 4, render-life 2, render-world 1.

Before and alongside the review, there were other checks:

- integration reports per area (shell, UI, sim-god, sim-civ, render-world, render-life, e2e)
- two art passes
- the orchestrator's own visual notes (the houses read as modern blocks, the ground as a lawn, gold confetti, fog
  whiting out the view, and others), which went into the art and render waves

### 9.2 Fix waves

Findings were grouped into fix lists by owner and fixed in waves. Each fix was reproduced first, then fixed in the
owning files, with a unit test where possible.

| Wave | Content | Outcome reported by the fixers |
|---|---|---|
| 1 (13:46) | god powers and story text (37 findings); the visible colossal god | 31 fixed, 5 partial (the remaining parts were in other owners' files), 1 won't-fix. Suite 987–988/988 |
| Build and manage (14:26) | Divine Plans, road tool, Council, building verbs (brief major) | new feature. Suite 989/989 |
| 2a (14:45) | campaign flow (Titan, threats, endings, chronicle, rivals, save/load) and shell (exit path, import, packed saves, omen after load, permanent fall) | 14 fixed + 2 partial (campaign); all fixed (shell) |
| 2b (15:26) | civ pacing and organic streets; HUD, controller and camera | 11 fixed, organic streets partial (needed a render change, made later); 8 HUD items fixed |
| 2c (15:26) | new-player findings in powers and story; the player guide | all 8 addressed, 2 of them partly (the rest was in other owners' files, done in 3a) |
| Perf (15:52) | shadow proxies, culling, far LODs | frames 30–50% lighter |
| 3a (15:56) | all cross-agent gaps outside the renderer, failing tests, architecture doc | suite 1077/1077 |
| Render 3 (17:07) | 9 render items (speckles, light shaft, floating works, danger cursor, alleys and bridges, quality rule, effects for forge, herd, wolves and banish, soak geometry, dawn ground) and the avatar and people LOD | 8 fixed, 1 not reproduced (the soak leak). LOD: 6 of 7 items fixed, 1 partial (low tier) |
| 4 (17:03) | re-check regressions and leftovers (sim and HUD) | all items fixed or accepted. Suite 1132/1132 |
| 5 (17:41) | Tartarus pit stops above the sea, avenue bridges up to 120 m and the walk grid, HUD held peoples, council siting avoids god roads, architecture doc | all fixed. Suite 1152/1152 |
| 6, render polish (19:09) | beings drawn on bridge decks, the Tartarus glow and smoke inside the pit's lip, the release `dist/` rebuilt and committed (930f0d4, 19:17) | suite 1159/1159; `offline-dist --dist` pass |
| Final audits (20:38) | two independent audits of the committed build (section 9.4) | 15 findings |
| 7 (21:12 shell, 22:42 render) | the audits' findings: sealed fallen worlds, slot label, focus, descent spot; far tree crowns, night light pools, the god never engulfing the camera, the trident surge (section 9.5) | all 8 items fixed, each re-checked by a verifier, gaps repaired. Suite 1205/1205 |
| 8 (21:54 shell, 17 Dec 01:08 render, camera after) | audit leftovers and e2e triage: steady inspect buttons, Continue/Load on first paint, F9 after a new people, forms in real time, forced-weather onset; low-tier crown headroom, real-time weather easing, animated flames and firelight; follow camera clear of crags, rocks, stones and trees (section 9.5) | all fixed, one partly (forced weather below 4 fps, section 10). Suite 1229/1229 |

### 9.3 Adversarial re-verification

At commit 5d7317c (about 16:11), two verifier agents re-ran every earlier finding against the current code. They
used headless real-sim scripts and six browser runs, read every screenshot, and hunted for regressions.

| Group | Checked | Fixed | Partly fixed | Still broken | Could not check |
|---|---|---|---|---|---|
| A: sim-god, sim-civ, content-text | 61 | 52 | 7 | 2 | – |
| B: ui, shell-audio, render, brief | 28 recorded verdicts (the verifier's summary counts 32 items: 27 / 3 / 1 / 1) | 24 | 2 | 1 | 1 |
| **Total** | **89** | **76** | **9** | **3** | **1** |

**Still broken at the re-check:**

- #24: one early mass-kill levels the god faster than helping.
- #53: the event log is dominated by a few repeated lines.
- The committed `dist/` was stale (the scaffold build; it threw on boot).

**Partly fixed:**

- #8 level cap
- #19 lion-form fear
- #25 petrify undo
- #26 Whirlpool and Bounty feedback
- #30 hearth and ring contrast
- #31 sculpt damage not credited
- #34 Pedioi founding site
- the Titan's 25% gate
- interface size 150%

**Could not check:** the form camera behind a tree. Render files were being edited at the time, and the eagle was
"not worse".

**Regressions found:** 9 (1 major, 4 minor, 4 polish).

- Major: petrifying a young village ended the civilization for good as "The Lost People".
- Minor: roads through buildings, including the Great Hearth; the level-up banner swallowing clicks; interface size
  and text size cancelling each other; wild-visitor log spam.
- Polish: duplicate roads stacking; plans kept for a dead civilization; "turned him" for a war-band; an absent god
  credited with a choice in the epilogue.

**After the re-check (fix wave 4, plus render wave 3 for #30's ring):**

| Item | Status reported by the fixers |
|---|---|
| Petrify kills the village (major regression), #25 | fixed: a village wholly shaped is **held**, not dead, and can be restored. An omen asks the god. A year of silence lets it go. 7 tests in `living-held` |
| #24 early mass-kill levelling | fixed: one Bolt of Zeus about 124 XP, level 2. Kind god level 3 by day 6. `divine-fix4` |
| #53 repeated log lines, wild-visitor spam | fixed: variants and spacing. Most repeated line in a 260-day run fell from 45 to at most 16 |
| #19 lion fear | fixed: fear 80 → 42.7 with 0 terrified on seed 7 day 3 |
| #26 Whirlpool feedback | fixed (log line). The numbers were already fine |
| #31 sculpt damage | fixed: counted as the god's deed |
| #34 founding site | fixed: seed 42 founds 71 m from the river (was 251 m) |
| #30 hearth, ring contrast | hearth has 600 hp and survives a rank-I bolt (`fixwave3`). The danger ring turns red, with a path and an edge marker, and is stronger in the follow view (render wave 3) |
| #8 level cap | accepted: renown continues past the cap |
| Roads through buildings, duplicate roads, dead-civ plans | fixed in `will.js` and the controller. `civ-fix4`, `controller-plans` |
| Banner swallowing clicks | fixed: click-through, with a Dismiss button. `hud-fit` |
| Interface size and text size | fixed: a new fit planner sheds detail first. At 150% interface + 140% text the scale is 0.8 / 0.825 / 0.975 at 1280×720 / 1366×768 / 1920×1080 (was 0.55 at 1366×768). `hud-fit` |
| Pronoun, absent-god epilogue | fixed. `divine-fix4`, `story-fix4` |
| Titan 25% gate | kept: a stated, non-timed design rule |
| Stale `dist/` | fixed: rebuilt and committed at 19:17 (930f0d4); `offline-dist --dist` passed against it |

The fix-wave-4 items were checked by their fixers with repro scripts, browser runs and new unit tests. They did not
have their own adversarial re-check; the two final audits (section 9.4) then played the whole build afresh, and none of
their 15 findings concerned a fix-wave-4 item.

### 9.4 Final audits of the committed build

Two independent auditor agents played the committed release build (`index.html` + `dist/` of commit 930f0d4) over
`file://` in Playwright Chromium on 16 December (about 19:20–20:38), using only real mouse and keyboard input
(`page.evaluate` only to read state), and read every screenshot. Neither had worked on the game.

| Audit | How it played | Matrix | Findings |
|---|---|---|---|
| Brief compliance | 17 sessions, each line of the brief checked with evidence: menus, the HUD and panels, Thunderbolt, Gentle Rain, Raise Land, Kindle Flame, a Dryad, Divine Plans, the eagle, 16× unattended growth, the omen "The Naming", Keraunos to the Kataklysm ending, a new people, saves, settings, credits, the audio output level | 38 rows: 29 met, 9 partly met, 0 not met | 8: 1 major (this report was still a draft), 3 minor, 4 polish |
| New player | Two sessions as a first-time player: How to Play, Poseidon and the Thalassioi, Low quality, harvest, rain, healing, Divine Plans, the Council, the horse form, a Pegasus, the First Winter omen, saves to slots 2 and 3, Trident Strike to the Kataklysm ending, a new people, the god and chronicle panels | 20 rows: 15 met, 5 partly met | 7: 1 major, 2 minor, 4 polish |

Both audits found **no console or page errors**, and **zero non-file requests**. The brief audit found the committed
`dist/` working, contrary to the draft of this report at the time.

| Finding | Severity | Fixed in |
|---|---|---|
| A fallen people came back by loading the founding save in Slot 1, and the god fell back to level 1 | major | fix wave 7 (S1) |
| The test report was an unfinished draft with stale claims | major | this report |
| The pause menu said "Keeping to slot 1" after saving to another slot | minor | fix wave 7 (S2) |
| Night hearth and blessing light: a flat tan disc hiding the ground | minor | fix wave 7 (R2) |
| Close-up art stylized and low-poly, not hyper-realistic | minor | partly: fix waves 7–8 (crowns, light, flames, surge); remains (section 10) |
| The later ages, observatories, survival endings and the Titan not reachable in real play | minor | not a code fault; covered by tests (section 10) |
| Animal forms covered far less ground than their speed at low frame rates | minor | fix wave 8 (U4) |
| The horse form landed on the hearth, fire through its body | polish | fix wave 7 (S4) |
| Distant trees drawn as flat hexagon cards | polish | fix wave 7 (R1), render wave 8 (H1) |
| Trident Strike's surge: jagged blue triangles and a white blob | polish | fix wave 7 (R4 and its repair) |
| Large translucent patches over land or sea (the god's robe around the camera) | polish (both audits) | fix wave 7 (R3 and its repair) |
| Gentle Rain showed no rainfall for 15 s | polish | fix wave 8 (U5, H2); partly below 4 fps (section 10) |
| Continue and Load appeared on the title seconds after it showed | polish | fix wave 8 (U2) |
| After a new people, F9 went back to the ended world | polish | fix wave 8 (U3) |
| An uncommitted documentation change in the release tree | polish | committed by the lead |

### 9.5 Fix waves 7 and 8

The audit findings and the e2e triage were grouped by owner. Each fixer reproduced the item first, fixed it in its own
files and added unit tests (`tests/unit/fix7-*.test.js`, 15 files, 75 tests). A separate verifier then re-checked every
item against the diff, in the browser and with the full unit suite; items it found partly fixed or broken went back to
a repair step.

**Fix wave 7, shell** (saves, menus, focus, forms):

| Item | What changed | Verifier |
|---|---|---|
| S1 fallen worlds | Every founded world gets a stable world id. A fallen people is sealed into every save of that world (the founding slot, the player's own slots, the autosave and the quick save), with the god's growth; the id goes on a fallen-world list in the browser, so a save from before the fall (an exported file, a failed write) is neither imported nor loaded. The Load screen shows "They have fallen" | partly, then repaired: old saves without an id get the same legacy id at every load; the god's later growth is sealed again on every save and before leaving the world; a Titanomachy save reads as fallen |
| S2 slot label | The pause menu's "Keeping to slot N" follows the slot in use | fixed |
| S3 focus | A screen, panel or dialog opened with the pointer hands focus back to the world when it closes (`src/ui/services/focus.js`), so a clicked HUD button never keeps Tab, Space or Enter from the game | fixed |
| S4 descent spot | A walking form lands on open ground: dry, not steep, 4 m clear of every building and 9 m of the great hearth, out of harmful hazards | fixed (16 m from the hearth in the audit's repro) |

**Fix wave 7, render:**

| Item | What changed | Verifier |
|---|---|---|
| R1 far tree crowns | A lumpy 24-triangle crown with a leaf-card rim and a trunk spike replaces the 12-triangle hexagon card; shadows keep a 12-triangle crown | fixed (low then peaked at 500.4k, just over the 500k budget: handed to render wave 8) |
| R2 night light | Blessing and hearth glows are multiplicative light pools (`STYLE.LIGHT`) that brighten the ground under them, tapering to nothing at the rim | fixed; the repair made the harvest aura visible again by day |
| R3 the god around the camera | `framedPlacement` never stands the full-height god on the lens; in the god's-eye view the figure melts away before the reach of its arm | broken at first (the god's-eye arm still covered the view), then repaired |
| R4 trident surge | One water level per row of the wave mesh, a tongue in plan, smooth normals; a narrow surge is a swell of water with a foam lip, and the blow is staged once | partly, then repaired |

**Fix wave 8, shell:** U1 the inspect panel's buttons stay put (the rows that come and go sit below them); U2
Continue and Load are on the title from its first paint (the slot list is read before the UI is built); U3 F9 after
"Shepherd a new people" does not load the ended world (a toast says there is no quick save of this people yet), and
Continue prefers the newest save of a living world; U4 the god's body moves in real time at low fps (the frame's real
length walked in slices of at most 0.1 s, capped at 2 s); U5 the god's weather shows within a few sim-seconds
(`FORCED_ONSET`; natural fronts stay slow). The verifier found all five fixed, with no regressions. The lead also
hid tips behind ending cards and made the quick-save toast name the key actually bound.

**Render wave 8:** H1 low-tier crown headroom (18-triangle crowns at low, thinned with distance, and no animated
crops, sails or flags in the far shadow cascade; section 7.1); H2 the drawn weather eases on the real frame time
(`src/render/easing.js`), so rain and cloud follow the sim at 1 fps (the verifier measured sim 0.405 against drawn
0.381 at 15 s); H3 animated flames (hearths, braziers, torches, the watchtower and lighthouse fires) with embers and
night firelight replace the cone flames, and the night grade keeps a fire orange. Verifier: H1 and H3 fixed, H2
partly: the render half is done, but below 4 fps the sim itself runs at a quarter of real time (section 10).

**Follow camera** (after render wave 8): the camera behind a descended body tests its line of sight against the
drawn rocks, resource crags and standing stones as they are drawn (not their plots), and dodges round, over or under
them. The same for drawn trees was the last repair, still landing when this report was written (section 1).

Re-runs: after fix waves 7 and 8 the r2 groups re-ran the shell, HUD, weather, forms, creatures, story and
civ-death scenarios, all pass; after render wave 8, `looks`, `story`, `civ-death` and a 15-power spot check pass,
and on the release code `performance` and `offline-dist` (against the rebuilt `dist/`) pass. `weather`, `creatures`, `hud-panels` and `forms`
were not re-run after render wave 8's weather easing and the follow-camera work (section 5).

---

### 9.6 Fix wave 9 and the art upgrade (after release)

After the first release, players reported five things. Each became its own workstream with its own files; most items
had a reproduction, a fix with unit tests that fail on the old code, and an independent verifier. The verifiers for
the last round (art, and the second walls and camera rounds) could not run because the helper agents reached their
usage limit, so the lead checked those items alone: the full unit suite, the e2e runs in section 1, and screenshots.

| Report | Cause found | What changed | Checked by |
|---|---|---|---|
| Descended forms stutter, the camera behind them is wrong | the follow camera eased on the sim step, not the frame; its orbit offset grew without bound; wing beats ran on sim time; the near plane cut into rocks and leaves | per-frame follow with a latched basis, orbit kept within half a turn, wing phase on real time, obstacle guard, near plane kept clear (a small eased lens step), a landing flare for birds | verifier (screen jitter 2.35 → 0.27 px rms in the open, no cuts over 3 m, 0 off-screen frames), `forms` e2e, unit `fix9-form-*`; the lead re-tuned the near-plane step after it broke two jump tests (section 10) |
| A volcano in the sea wrecks the map | a 55 m needle spire grown from the sea floor; far terrain shaded as under water; ash darkness over the whole map for minutes; a lava decal on the water | a cone that grows from the sea floor into an island; matched far terrain; shorter ash, local to the vent; steam and splash in the sea, no lava decal on water | two verifier rounds, `sculpt-terrain` and `weather` e2e, unit `fix9-volcano-*` (26 tests) |
| People walk through stone walls; tower tops float | the sim's wall was a thin line on a coarse grid, apart from the drawn wall; gates differed between sim and render; tower tops were seated on the wrong height | a solid wall band shared by sim and render (gates, breaches, ruins), ways round to the gates, war bands batter a breach, towers seated on the curtain; wild animals stop at walls too (the lead, after the verifier found them walking through) | render verifier ok (`looks` e2e, 19 checks); sim repair 1353 / 1353 unit; unit `fix9-walls-*` |
| A golden band across the view after an age-up | the age-up sweep decal drew over the scene with no depth test, from any camera | drawn over the scene only while the view looks down on the land | the lead (code path); cause confirmed by the walls render verifier |
| Form and Titan art looks blocky | segmented box legs, an additive rim shell, low segment counts, a box-headed Titan | continuous skinned legs, a fur rim inside the material, a dissolve reveal for changes, more detail when close; a sculpted stone Titan with lava seams, smoother monsters with a close-up LOD | the lead: screenshots at Low and High, `performance` (within budget), `forms` and `creatures` e2e; not by an independent verifier |

### 9.7 The itch.io build

The game was prepared for itch.io, which shows an HTML game in an iframe served from another site. A new checker,
`tools/check-itch.mjs`, plays the upload ZIP that way. It found one real problem before any fix: over the menus
and the HUD panels, the mouse wheel scrolled the itch.io page behind the game by 1600 px (6 of 25 checks failed; the
keys and the world view were fine). `src/core/embed.js` and an `overscroll-behavior` rule fixed it. Two checks were
added so the fix cannot take the wheel away from the game (the wheel still zooms the world and scrolls a long panel).

| Check (2026-12-17) | Result |
|---|---|
| `npm run check:itch` on `release/eyes-of-olympus-html5.zip` | **27 / 27 pass**: boot in a cross-site frame; no page scrolling from wheel or keys on the title, the New God screen and in play; keys reach the game after a click; wheel zoom and panel scrolling kept; save and load in the frame (IndexedDB); 1920 × 1080 and 960 × 540 frames filled with nothing cut off; no outside requests; no page errors |
| Unit tests | **1366 / 1366 pass** (new: `embed-guard`, `itch-package`, 10 tests) |
| `offline-dist --dist` on the rebuilt `dist/` | **pass, 7 assertions** |

Not checked: the real itch.io site (it cannot be reached from the test machine), touch devices (the game has no
touch controls; leave "Mobile friendly" off), and browsers other than Chromium.

**Store pictures (key art and a title screenshot).**
- Taking the title-screen picture with a real save found an interface bug. The Continue button's line (god ·
  people · age · year) was cut off at the button's edge, mid-word ("Year ´").
- It now shows two lines, god · people, then age · year. Each line ends in an ellipsis only if a name is very
  long.
- The same rule changes the pause menu's Save and Exit lines; read at Low, they are fine.

| Check (2026-12-17, after the Continue fix) | Result |
|---|---|
| Unit tests | **1366 / 1366 pass** |
| `npm run check:itch` on the rebuilt ZIP | **27 / 27 pass** |
| `offline-dist --dist` | **pass, 7 assertions** |
| `boot-title`, `save-load` | **pass** (32 and 18 assertions) |

## 10. Known issues and limitations

**Not verified, or verified only in part:**

1. **The soak is inconclusive on this machine.** At 0.85–1.33 fps it did 33 actions in 10 minutes, against the
   more than 40 it requires. Every stability check passed: no page errors, no non-finite numbers, no bad text; heap
   226 → 240 MB, geometries flat at 300 from minute 8, textures flat at 170, DOM about 1030 nodes. An earlier soak
   (18:50, slower machine) did 14 actions with the same verdict. Long-session memory on a real GPU is therefore not
   verified: run `node tests/e2e/run.mjs --only soak --merge` there.
2. **Real-GPU frame rate is not measured.** Every frame time in this report is from SwiftShader. The "60 fps on a
   mid-range laptop GPU" target for high and the auto-quality probe up to high are untested.
3. **The later game was not reached in real play.** In a short session on software WebGL (about 1.5 sim-seconds per
   real second) the audits could not reach Age II or later, the observatories, the survival endings, the Titan,
   Metamorphosis or Possess (they unlock at levels 4 and 6). All of these are covered by unit tests on the real
   simulation, e2e fixtures (`ages`, `looks`, `creatures`) and long headless campaigns (section 8).
4. **Audio was measured, not listened to.** The audit found the AudioContext running with output RMS 0.02–0.04.
   Nobody has judged the music and effects by ear.
5. **Some re-runs are owned by the lead** (section 1): the final full unit run and `forms` after the follow-camera
   repair. `weather`, `creatures` and `hud-panels` were last run before render wave 8's weather easing and the
   follow camera (section 5).
6. **Sim step spikes.** The < 12 ms worst-step target is met only by the per-step minimum over repeated runs
   (CPU 9.7 / 9.2 ms). Single samples under load exceed it (up to 15 ms in Node, 28–31 ms at 8× in the browser). It
   was never measured on a quiet machine.

5b. **Fix wave 9 residuals** (section 9.6):
   - The art upgrade and the second walls and camera rounds were checked by the lead only; their independent
     verifiers did not run.
   - Volcano: a fish shoal can be left in 0.4 m of water by a late lava flow; while the vent is still under the sea a
     thin orange ring shows on the water; near the world's rim the vent moves up to 144 m from where it was aimed; the
     minimap shades all land a little differently (hill shading); a strong eruption about doubles the sim step cost.
   - Camera: in the obstacle scenarios the body is still hidden for about 13 s in total (the checkpoint before the
     polish had 11.9 s); the near plane can come to 0.1 m with a far plane of 30 km.
   - Walls: small crossings at the build front of a wall under construction; after a wall moves, a work can sit at a
     gate mouth. An aqueduct's planned overlay shows as a translucent slab over the city.

**Known limits of the game:**

7. **Close-ups are stylized, not photoreal** (the forms and the Titan are smoother since the art upgrade, section 9.6). The brief asks for hyper-realistic art. Wide views meet the soft, dark
   yet vibrant palette; up close, figures, buildings and ground are simple.
8. **Below about 4 fps the world runs slower than real time**, by design (`src/core/loop.js` `MAX_REAL_FRAME` 0.25 s).
   The god's body and the drawn weather keep real time, but the sim's weather does not, so at 1 fps Gentle Rain
   reaches visible rain only after several seconds (0.15 at about 9 s).
9. **The low tier has little triangle headroom.** Its worst measured frame is 458k of 500k (about 8%); medium peaks at
   1.11M of 1.5M. The creature showcase was last measured before the later LOD work (573–596k at low then) and was not
   re-measured. Run-to-run variation is ±50–100k triangles.
10. **The fallen-world list lives in the browser.** A save exported before a people fell is refused on import in
    the same browser (unit `fix7-shell-seal`), but imported into another browser or after the site data is cleared
    it would load the people alive. This was not checked in an e2e run.
11. **The docked settings panel has no HUD button.** Settings are reached through the pause menu.
12. **The Titan refuses banish and possess above 25% strength.** A stated rule with a clear reason, not a timer.
13. **The level cap is reached in the second civilization** (about day 25–27). After that, progress continues
    through renown.
14. **Natural headless campaigns did not reach dread_throne, titan_pact or titanomachy.** Only the unit tests on the
    real sim reach them.
15. **Pacing outliers and design numbers:**
    - Seed 99 reached Bronze on day 21, one day past its window.
    - The age requirements were retuned to hold the pacing windows (section 8.1).
16. **Observations reported but not followed up:** hubris above the Wonders-age ceiling (96–100 against 86); the
    cyclops looks flat up close; faint sparse motes in one street shot. Two transient failures were seen once, while
    render files were mid-edit, and never reproduced: a `weather` storm-vs-rain difference under its floor, and a
    shader compile error in `roads.js`.
17. **Platform limits:**
    - There is no touch input.
    - Gamepad support was tested only with a scripted pad.
    - Saves live in the browser (IndexedDB, then localStorage, then memory). Export and import move them between
      browsers.

---

## 11. Screenshots

All pictures were taken in the game at 1280 × 720, on the High or Medium setting. The gallery with captions is
[`docs/screenshots/README.md`](screenshots/README.md). They were taken before fix waves 7 and 8, so far trees, night
light and fires look a little different in the current build.

| File | Shows |
|---|---|
| [`city.jpg`](screenshots/city.jpg) | A walled Age-of-Iron city on its river bend, with Zeus standing over it |
| [`street.jpg`](screenshots/street.jpg) | A street from just above the rooftops: houses, storage jars, olive groves, people at work |
| [`coast.jpg`](screenshots/coast.jpg) | The whole island: city, river, beaches, shallows and the mountain |
| [`storm.jpg`](screenshots/storm.jpg) | Rain sweeping across the city under a darkened sky |
| [`night.jpg`](screenshots/night.jpg) | Lamps in the windows and torches along the streets |
| [`creature.jpg`](screenshots/creature.jpg) | A summoned cyclops wading along the shore outside the walls |
| [`lightning.jpg`](screenshots/lightning.jpg) | Zeus hurls a bolt into the city and two houses catch fire |
| [`dawn.jpg`](screenshots/dawn.jpg) | Morning mist over the walls and the temple at sunrise |
| [`build-palette.jpg`](screenshots/build-palette.jpg) | Divine Plans: ordain a building or raise it by divine will |
| [`council.jpg`](screenshots/council.jpg) | The Council: set what the city cares about most |
| [`god-visible.jpg`](screenshots/god-visible.jpg) | Hephaestus, colossal above the first hearth of a new people, with the full HUD |
| [`form.jpg`](screenshots/form.jpg) | Zeus as an eagle, gliding over the island |

The e2e runs also write screenshots to `tests/e2e/output/<scenario>/`, which is git-ignored. Examples are the six age
views in `ages/`, the twelve beauty shots in `looks/`, and every power cast in `powers-all/`.
