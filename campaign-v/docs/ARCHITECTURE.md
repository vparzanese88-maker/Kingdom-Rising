# Eyes of Olympus — Architecture

A real-time 3D god game for the browser (WebGL 2 canvas via three.js, bundled; runs fully offline from `index.html`).
You are a Greek god — colossal, in the sky — watching a living civilization grow from stone shelters to a magical
capital. It lives on its own; you shape its world with unlimited power, and gain experience from every deed.

This document is the contract between modules. **Read it before touching code.** It describes the code as it is;
when you change a contract (an event, a `sim.api` function, a URL switch, the save format), change this file too.

## 1. Ground rules

- **Original assets only.** Every texture, model, icon, sound and line of text is generated in code or written for this
  game. No downloaded art/audio, no CDN, no web fonts, **no network access at runtime**. three.js (MIT) is the only
  third-party runtime code and is bundled into `dist/game.js`.
- **No timed limits on powers.** No cooldowns, mana, charges, energy or "wait" timers on any divine power — ever.
  Progression decides which powers are *known* and how strong they are; nothing limits how often they are used.
  (Mastery pips in the UI show progress toward the next rank; they are not charges.)
- **The world acts on its own and reacts to the god.** The simulation never waits for the player.
- **Simulation is pure.** `src/sim/**` and `src/core/rng.js|events.js` must not touch `window`, `document`, three.js or
  `Math.random()` (use `sim.rng`). They run in node for tests and are deterministic for a seed (a save/load mid-run
  continues identically). `Date.now()` is not used inside the sim.
- **State is the single source of truth** (`src/sim/state.js`). Renderers/UI/audio *read* state and *listen* to events;
  only the sim mutates state (UI acts through `sim.*` verbs and `game.*` methods). The one UI-owned field is
  `state.god.hotbar` (the HUD edits it).
- **Own your files.** Each module has an owner (§9.1, §9.4, §9.5). Do not edit files you do not own; if you need
  something from another module, use its documented API, and note any gap in your report. `src/game.js`, `src/main.js`,
  `build.mjs`, `index.html`, `tools/*`, `src/sim/sim.js`, `src/sim/systems.js`, `src/core/events.js|rng.js|loop.js` and
  `src/sim/data/*` are integration files: change them only if truly necessary, minimally, and say so in your report.
- Plain modern JavaScript (ES2020 modules), no TypeScript, no frameworks, no new npm dependencies.
- Do not `git commit`; the orchestrator commits.

## 2. Layout

```
index.html                 page shell (canvas#game-canvas, div#ui-root, boot screen)
build.mjs                  esbuild → dist/game.js (IIFE, so file:// works) + dist/game.css;  --outdir DIR for a copy
tools/serve.mjs            static server (npm start);  tools/shot.mjs  headless screenshot / scripted play
src/main.js  src/game.js   boot (reads the URL query) + Game class (frame loop, run lifecycle, save/load glue)
src/core/                  events.js (EventBus) · rng.js (RNG, noise) · loop.js (sim clock, load checks; pure)
                           settings.js · save.js · input.js (keyboard, mouse, gamepad) · worldId.js (world identity)
src/sim/                   PURE simulation
  state.js                 GameState typedefs + createState(), STATE_VERSION          ← the schema
  world.js                 heightfield: generateWorld, heightAt, sculpt, raycastTerrain …
  sim.js  systems.js       Simulation shell, system registry, serialize()/load()
  data/                    design tables: ages, peoples, gods, forms, creatures, buildings, powers (+aspects)
  civ/                     mortals: worldgen dressing, people, buildings, town plan, roads, boats, economy, ages, the god's
                           will (will.js), ground that gives way (ground.js), ops (sim.api)
  living/                  fauna, sickness, rivals + raids, faith/fear, prayers, threats director, civ death
  weather/                 natural weather by season, god-forced weather, lightning, daylight/season queries
  divine/                  the god: XP/levels/renown/aspects/mastery, castPower + power handlers, hazards engine, footprint
  beasts/                  mythological creature AI, orders, animal forms, possession
  story/                   campaign: branching beats, omens, path, endings, tips, the Titan finale
src/render/                three.js
  engine.js (+ atmosphere, sky, clouds, lighting, post, cameraRig, materials, textures, quality, shared, util)
  terrain.js water.js vegetation.js weatherfx.js       natural world (created by engine.js)
  structures.js            buildings, walls, roads, boats, resource nodes, rival towns
  beings.js                people, fauna, the god's animal form
  creatures.js             mythological creatures
  godAvatar.js             the colossal god: in the upper-left corner of the divine view (stature follows the zoom), full height beyond the focus when the horizon shows
  fx.js                    power / hazard / prayer visual effects
src/ui/                    DOM interface: ui.js (core services), menus/, services/, hud/, story/, icons.js
src/game/                  controller.js (+ cameraControl, powerCasting, formControl, picking): camera, casting,
                           selection, descent
src/audio/                 audio.js: procedural orchestral score + synthesized SFX (WebAudio); sfxmap.js (pure data)
src/dev/fixtures.js        window.__fixtures — schema-true test entities (§9.6)
tests/unit/*.test.js       node --test                    tests/e2e/   Playwright (browser), see docs/TESTING.md
```

## 3. Coordinates, units, time

- Metres. Origin at map centre, **+X east, +Z south, +Y up**. Map is `WORLD.SIZE = 3072` m square
  (`x,z ∈ [-1536, 1536]`), heightfield `385×385` vertices, 8 m cells. Sea level = `state.world.seaLevel` (0 normally).
- Headings are radians with `heading = Math.atan2(dx, dz)` (0 faces +Z). A three.js object faces its heading with
  `obj.rotation.y = heading` when the model's forward is +Z. **Model all beings facing +Z.**
- Mortals are ~1.7 m tall. Building footprints (`w`,`d`,`h`) are in `data/buildings.js`.
- Time: `TIME.DAY_SECONDS = 120` sim-seconds per day at 1×; 2 days per season; 8 days per year (`data/ages.js`).
  `state.time.dayPhase`: 0 midnight · 0.25 sunrise · 0.5 noon · 0.75 sunset (sunrise moves with the season; ask
  `sim.api.daylight()`). Speeds `TIME.SPEEDS = [0, 1, 2, 4, 8, 16]` (0 = pause).
- `sim.step(dt)` takes sim-seconds (`MAX_STEP = 0.25`). The frame loop feeds it through a debt account
  (`core/loop.js createSimClock`): real time × speed, in steps of ≤ 0.25 s inside a 28 ms budget; debt beyond one
  slow frame is forgiven, so a slow machine slows the world down instead of spiralling.
  The god's descended body moves in **real** time via `sim.stepForm(rdt, input)` regardless of game speed and frame
  rate: `src/game/formControl.js` walks the frame's whole real length (`game.realDt`, capped at `FORM_MAX_DT` = 2 s) in
  slices of ≤ 0.1 s (`FORM_SLICE`; stepForm itself clamps to 0.1 s and sub-steps the terrain checks).
  Everything drawn round the body runs on that same real clock (fix 9): the follow focus sits on the body (no eased
  lag that changes with the frame length), the drawn animal body (`render/beings/forms.js`) and a possessed creature
  (`render/creatures.js`: mesh placed where the body is, rig animated at real dt, never at up to 3× at 4×–16×) follow
  it exactly, and a possessed creature's act animation is held while `f.actLeft` (real seconds) runs. One yaw smoother
  only: formControl's `followAngle` (an exact first-order follower, rate `CAM_RATE` by stick direction) gives the
  camera heading, the rig takes it as is (`followOpts.smoothed`). The movement basis is latched from the camera when
  the stick goes on, turns by > `LATCH_TURN` or the player orbits (`rig.followOrbit()`), so W+D is an arc, not a
  spiral (the steering no longer reads a camera that is chasing the heading). The act aimed by the view while
  standing turns the body to the view and `rig.rebaseYaw(d)` moves the orbit offset into the heading (no double turn).
  Orbiting while the stick is held does not feed back into the view: a re-latch on an orbit change turns the heading
  toward the view and the same `rebaseYaw` takes that part out of the orbit offset, so the view turns once at the
  input rate and the body ends square in it (`rig.followYaw()` is the target heading + orbit, not the eased yaw).
  The orbit offset is kept within ±π (`rotate`/`rebaseYaw` wrap it, the eased orbit moved by the same whole turns), and
  formControl matches the body's turn against it the short way (an offset past `ORBIT_EITHER` 2.8 rad may be met
  either way round): unwrapped, a W press after more than half a turn of dragging turned the view by 144°, and a
  whole-turn drag stopped sideways steering from swinging the camera in behind (`fix9-form-orbit.test.js`). While
  steering sideways the orbit is also spent as the body turns once the view would run more than `VIEW_OFF_MAX` (90°)
  off its heading: after a 216° drag, A/D left the view 145° off the body (seen from the front); now 92°.
  A flier's touchdown (the sim sets it from its skimming height onto the ground in one step, ~0.9 m) is eased out in
  the drawn body over ~0.2 s (`DROP_*` in `beings/forms.js` and `creatures.js`), on smooth frames only.
  `followTarget` also gives `mid`, the body's middle height (a possessed creature's half height, the drawn form's
  `formHeight()/2`, else size × a per-rig factor), which the camera's sight tests use as a second point.
- The picture's time of day (`engine.env.dayPhase`) eases toward `state.time.dayPhase` (never faster than one
  visual day per 28 real seconds, so 16× does not strobe), or is pinned by `?time=` / Settings → lock time of day.

## 4. The Game object (`src/game.js`)

`window.__game` (for tests). Fields: `events, settings, save, sim, input, engine, structures, beings, creatures,
godAvatar, fx, audio, ui, controller, placementView`, `state` (getter → `sim.state`), `mode` (`'menu'|'play'`), `paused`, `speed`,
`slot` (numbered slot the run belongs to, or null), `params` (URL query, normalised), `ready`, `frameCount`, `fps`,
`realDt` (real seconds of the last frame, unclamped),
`hidden` (tab hidden: the loop is stopped), `errors` (`{system: {count, first}}`), `lastLoadError`
(`{slot, reason: 'damaged'|'newer'|'fallen', message}` of the last failed load, else null), `lockedTime` (the `?time=` phase or
null), `noHud` (`?nohud=1`).
Methods: `startNewRun({godId, peopleId, seed?, slot?, god?})` (gives the world a stable `state.worldId`, §10),
`nextCivilization({peopleId?, seed?})` (same god, new people, new world; first `ui.menus.fate.depart()` seals the world
left behind, then it writes the autosave and the run's slot at once), `saveToSlot(slot, name?)` → Promise<meta>
(= `snapshotRecord(slot, name)` → `{meta, snap, …}` taken at once, then `storeRecord(slot, rec)` on the save queue
`queueSave(fn)`: writes land in the order asked),
`loadFromSlot(slot)` → Promise<bool> (never throws; on failure the running world is untouched and `lastLoadError` says
why — the caller shows the message; a save of a fallen world from before the fall is refused with reason
`'fallen'`; a world from before world ids is given the deterministic id `legacyWorldId(runKey)`, `src/core/worldId.js`), `hasUnsavedProgress()` (in play, the world changed since it was last saved, loaded
or begun: more than 10 sim-seconds or any act of the god; `src/game/progress.js` — a load asks first when true), `exitToMenu()`, `setPaused(b)`, `togglePause()`, `setSpeed(mult)`,
`debugAdvance(simSeconds)`.

In `'menu'` mode a backdrop run keeps simulating at 1× behind the title screen (HUD hidden, cinematic camera, the
story UI silent). `startNewRun`/`loadFromSlot` switch to `'play'` and reset speed to 1×.

Each subsystem is created by a factory `createX(game)` and returns an object with `update(rdt, simDt)`
(`rdt` = real seconds this frame (clamped to 0.1), `simDt` = simulated seconds this frame, 0 when paused). Order per
frame: `sim (clock) → input → controller → placementView → structures → beings → creatures → godAvatar → fx → audio → ui →
engine.render`. Each update runs in its own guard: an exception is logged once per subsystem and counted
(`game:error`), and the frame goes on. The loop stops while the tab is hidden; autosave writes `'auto'` every 180 real
seconds of play unless Settings → Autosave is off or `?noautosave=1`.

Every renderer **must** handle `'state:replaced'` (new game or load: `game.state` is a brand-new object — drop
everything and rebuild from state) and must reconcile by entity `id` each frame or via events — never assume it saw
the event that created something.

### URL parameters (debug / tests / screenshots)
Normalised once by `normalizeParams()` in `game.js`. Flags accept `=1/true/yes/on` (or no value); `=0/false/no/off`
turns them off.

| param | effect |
|---|---|
| `autostart` | skip the title screen and start a run (`god`, `people`, `seed`, `speed` apply) |
| `god=` `people=` `seed=` | god id, people id, world seed (also used for the menu's backdrop world) |
| `speed=` | game speed after autostart (nearest of 1, 2, 4, 8, 16) |
| `quality=low\|medium\|high\|ultra` | render tier for this session (overrides Settings, not stored, until a quality is chosen in Settings: from then on the setting rules) |
| `mute` | silence for this session |
| `noautosave` | never write the autosave (tests) |
| `nohud` | no overlays while playing: HUD, story narration and omens (they resolve by silence), toasts, captions, fps; menus still work |
| `nostory` | the story UI stays silent (omens resolve by silence) |
| `time=` | pin the picture's time of day: a day phase `0..1` (wraps) or `midnight, night, dawn, sunrise, morning, noon, day, afternoon, dusk, sunset, evening`. Visual only — the sim clock runs on. Invalid values are ignored with a console warning. |

### Debug helpers the sim provides (`sim.debug.*`) — used by tests and by render work to see content
`fastForward(days)`, `setAge(n)` (instantly grow a plausible city of age n), `showcaseBuildings(x,z)` (one of every
building type in a grid), `showcaseCreatures(x,z)`, `showcaseFauna(x,z)`, `setLevel(n)`, `unlockAll()`,
`grantResources(n)`, `spawnThreat(kind)` (raid, plague, wildfire, famine, beasts, strife, quake, monster, drought,
winter, storm, war), `civReport()`, and `story.{trigger(beatId), setPath(path), endRun(endingId), wakeTitan(), ids(),
tip(id), endings}`.

## 5. Simulation API (`game.sim`)

`state` · `rng` · `events` · `api` (cross-module functions, §9.2) · `debug`. `newGame({seed, godId, peopleId, god?})`.
Verbs (all synchronous, all work while paused):
- `castPower(powerId, target, opts)` → `{ok, reason?, note?}`. `target = {x, z, y?, entity?: {kind, id}}`. `note`: a cast that
  touched no one says so in words (e.g. 'No one here needed healing'); the HUD shows it as a short float where it fell.
  `opts = {dt?, phase?: 'start'|'hold'|'end', shape?, stance?, variant?, scale?}`. Channel powers (raise, lower, smooth,
  forest, scorch) are called every frame while held with `opts.dt = rdt` and `phase: 'end'` on release; one mastery use
  and one `'power:cast'` per stroke.
- `canCast(powerId, target?)` → `{ok, reason?}` (reason is a short human sentence, e.g. "Unlocks at level 6").
- `descend(formId, x, z)` / `possess(creatureId)` → `{ok, form?, reason?}`, `ascend()` → `{ok, reason?}`,
  `stepForm(rdt, input)` with `input = {moveX, moveZ, sprint, up, down, action, yaw}` (moveX/moveZ world-space −1..1),
  `formAction()` → `{ok, action?, reason?}`.
- `commandCreature(id, order)` → `{ok, reason?}` with `order = {x, z} | {stance} | {attack: {kind, id}}` (god-owned only).
- `buyAspect(aspectId)` → `{ok, rank?, reason?}`, `choose(beatId, optionId)` → bool.
- `serialize()` / `load(snapshot)` (§10).

### Events (`game.events`, shared with the sim)
`EventBus` in `core/events.js`: `on(type, fn) → off`, `once`, `off`, `emit`; a listener for `'*'` sees every event.
Payloads are plain objects, emitted synchronously. A throwing listener is caught and logged, but listeners must not
rely on that. `p`, `b`, `c`, `f`, `h` are the state objects themselves. "Consumed by" lists the main listeners.

**Simulation → everyone**

| event | payload | emitted when | consumed by |
|---|---|---|---|
| `state:replaced` | `{state, reason:'new'\|'load'}` | new game / load | every renderer, audio, ui, controller, divine |
| `time:newDay` / `time:newSeason` / `time:newYear` | `{day}` / `{season}` / `{year}` | clock rolls over | — |
| `world:heightChanged` | `{x0,z0,x1,z1, byGod?}` (no rect = whole world) | terrain sculpted (`world.heightVersion` bumped); `byGod: true` when the god's own power moved it (divine `E.sculpt`): the homes it cracks or topples are then the god's deed (`building:ruined` byGod, a `ruin` deed) | terrain, vegetation, structures, fx, minimap, civ, audio |
| `world:fertilityChanged` | `{x0,z0,x1,z1}` | fertility painted (blessings, blight, a dryad's withering) | terrain |
| `world:treesChanged` | `{}` | trees changed in bulk (`world.treeVersion` bumped) | vegetation, terrain, minimap, audio |
| `world:nodesChanged` | `{}` | resource nodes added / used up | — (structures reconcile by id) |
| `world:seaLevel` | `{level}` | sea level changes (flood, deluge) | terrain, vegetation, structures, minimap, civ |
| `roads:changed` / `boats:changed` | `{}` | road network / fleet rebuilt (also when roads are taken up over sunk ground, civ/ground.js) | — (structures reconcile) |
| `building:added` / `building:changed` / `building:removed` | `{b}` | placed / status, progress, fire, upgrade / deleted | audio, vegetation (ground cover), fx |
| `building:ordained` / `building:raised` | `{b}` / `{b, upgrade?}` | the god ordains a sacred plan / raises a work (or upgrades it) by divine will (civ/will.js) | HUD, placement ghost (column of light) |
| `building:ruined` | `{b, cause, byGod}` | a building falls to ruin (any cause; civ/buildings.js `ruinBuilding`) | — |
| `building:planDone` / `building:condemned` / `building:razed` | `{b}` | the city finishes an ordained work / starts tearing a building down at the god's word / has torn it down | — |
| `road:ordained` / `road:laid` | `{plan}` / `{plan?, ids, len, raise}` | the god draws a road (builders pave it) / a god's road is complete (raised: at once) | — |
| `council:weights` | `{weights: {food, housing, faith, defence, knowledge, trade, beauty}, leave}` | the god's emphasis on the council changes, or "Leave them be" | HUD council panel |
| `person:spawned` / `person:revived` | `{p}` | born or arrived / raised from death | — |
| `person:died` | `{p, cause, byGod}` | a mortal dies | audio, fx, divine, living, story |
| `person:left` | `{p, reason}` | a foreign mortal or exile leaves `state.people` | civ |
| `creature:spawned` | `{c}` | a creature appears | audio, fx, HUD bestiary, story |
| `creature:died` | `{c, cause?, byGod?}` | a creature dies (leaves a corpse) | audio, fx, HUD, story |
| `creature:banished` / `creature:removed` | `{c}` / `{c, reason}` | sent away at once / spliced out (reason e.g. `'departed'`: a wild visitor walked off the map after its stay, `data.stayUntil` / `data.departT`, beasts/wilds.js) | story |
| `creature:attack` | `{c, kind, x, y, z, tx, ty, tz, flight}` | a creature strikes (breath, boulder, bite …) | — |
| `creature:roar` / `creature:order` / `creature:reborn` | `{c}` / `{c, order}` / `{c, from}` | | — |
| `fauna:died` | `{f, cause}` | an animal dies | — |
| `boat:sunk` | `{boat, by}` | a boat is sunk (`by`: the creature or hazard, or null; the pit of Tartarus sends null) | — |
| `hazard:added` / `hazard:removed` | `{h}` | area effect begins / ends | audio (onset sound; god-sourced onsets wait for the cast sound) |
| `power:cast` | `{powerId, x, y, z, radius, rank, opts, note}` | every successful cast (channel: once per stroke); `note` as castPower's, else null | audio, fx, god avatar, story, HUD (the note) |
| `lightning` | `{x, y, z, big, byGod?, shielded?}` | any bolt (god, weather, story) | engine (flash), audio, captions |
| `impact` | `{kind, x, y, z, r, minor?, byGod?}` | something hits the ground (below) | camera shake, audio, captions, fx |
| `weather:changed` | `{kind, forced}` | the effective weather kind changes | audio, captions |
| `deed` | `{type, x, z, r, amount, powerId, good, answers[], form?, action?, passive?}` | the god did something to mortals (the god's city works: `create` raised, `build` ordained, `decree` ordained against the people's needs, `good: null`) | living (faith, prayers, rivals), divine, story |
| `god:xp` | `{track, amount, reason, x?, z?}` | XP gained | HUD floats, audio |
| `god:levelup` | `{level}` | level reached | HUD banner, audio, captions, god avatar |
| `god:renown` | `{renown, title, point}` | past level 30, every 3000 XP (`RENOWN_XP`): a mark of renown (`point`: one more skill point, while aspects remain to buy; a title, `renownTitle(n)`; also logged) | HUD (a toast; the god plate shows the renown and title) |
| `god:unlock` | `{powerId}` \| `{formId}` | a power or form becomes known | HUD banner + hotbar, audio |
| `god:mastery` / `god:aspect` | `{powerId, rank}` / `{aspectId, rank}` | a power ranks up / an aspect is bought | audio |
| `god:manifest` | `{manifest}` | the god shows or hides the avatar | — |
| `form:changed` | `{form}` (null on ascend) | descend / possess / ascend | audio, hotbar, captions, god avatar, living, story |
| `form:action` | `{form, action, x, z, n}` | the descended form's special act | — |
| `prayer:new` | `{prayer}` | | HUD prayers, audio, captions, story |
| `prayer:answered` / `prayer:expired` | `{prayer, deed}` / `{prayer, lapsed}` | answered (deed null = epiphany) / lapsed | HUD, audio, story |
| `age:advanced` | `{age, def}` | civilization enters a new age | audio, captions, divine (HUD banner only without story UI) |
| `civ:festival` / `civ:exodus` | `{x, z}` / `{count, x, z, byGod}` | | living |
| `civ:died` | `{cause, byGod}` | the player's civilization is extinct (once). `cause: 'stone'`: a people held in other shapes that the god let go (or a year's silence did) | audio, story, living, HUD |
| `civ:held` | `{held, count, stone}` | every mortal of the people is in another shape (held, not dead: living/death.js), or (`held: false`) some walk again | story (omen `deed_held`) |
| `threat:omen` / `threat:strike` | `{kind, at}` / `{kind, x, z}` | the threats director warns / strikes | audio |
| `story:beat` | `{beat}` (view, see `storyBeat`) | a beat is presented (`kind 'title'` = age card; with `options` = omen; id `'interlude'` = the chronicler's interlude after a long quiet, story/interludes.js) | story UI, audio |
| `story:choice` | `{beatId, optionId, silent, title, label, result, tone}` | an omen was answered (silent: by timeout; recorded in `state.story.silenced[beatId]`) | story UI |
| `story:withdrawn` | `{beatId}` | an omen whose question went away (its beat's `stale(c)`) is taken back unanswered (e.g. a held people woken by a cast) | story UI (close the card if it is open) |
| `story:path` | `{path, prev}` | the people's word for the god changes | story UI |
| `story:titan` | `{phase:'wake'\|'fall'\|'spared', x, z, id}` | the finale | audio |
| `story:ending` | `{endingId, ending}` | run concluded | story UI, audio |
| `log` | `{text, kind, x?, z?}` | noteworthy happening (`kind`: good, bad, info, divine, story) | HUD event feed |
| `tip` | `{id, title, text}` | contextual tip (once per god; also `sim.api.showTip(id)`) | HUD tip box (story UI as fallback) |

`impact.kind`: `meteor, bolt, boulder, wave, quake, fall` (a large creature falls), `splash, steam, firestone,
landslide, forge, furrow, judgement, masterbolt, metamorph, monument, petrify, reap, summon, trident, veins, worldend,
banish`, and the **minor** kinds `step` (a giant's footfall, every stride), `charge`, `arrow`, which carry
`minor: true`. Listeners that announce impacts (HUD, captions) ignore minor ones; audio plays quiet designs for them.

**Game shell, engine, UI, settings, save**

| event | payload | emitted by |
|---|---|---|
| `game:ready` · `game:mode` · `game:paused` · `game:speed` | `{}` · `{mode, reason?, camera?}` · `{paused}` · `{speed}` | game.js |
| `game:visibility` · `game:error` | `{hidden}` · `{system, error, count}` | game.js |
| `save:written` · `save:error` · `save:removed` · `save:imported` | `{slot, meta}` · `{slot, message, reason?}` · `{slot}` · `{slot, meta}` | game.js, core/save.js |
| `settings:changed` | `{key, value}` (only on a real change) | core/settings.js |
| `engine:quality` · `engine:resize` · `engine:contextlost` · `engine:contextrestored` | `{name}` · `{width, height, pixelRatio}` · `{}` · `{}` | render/engine.js |
| `ui:powerSelected` · `ui:selection` | `{powerId}` · `{kind, id}`∣null | controller (HUD as fallback) |
| `ui:pick` · `ui:order` | `{kind, id, x, y, z}` · `{x, z, kind:'move'\|'attack', creatureId, target?}` | controller |
| `ui:brush` · `ui:stance` · `ui:shape` · `ui:variant` | `{scale}` · `{stance, creatureId}` · `{shape}` · `{variant}` | controller |
| `ui:hotkey` · `ui:camera` | `{action}` · `{mode}` | controller |
| `ui:placement` · `ui:placed` · `ui:buildingAction` | `{active, kind, type, raise}` · `{kind, type?, raise, ok, id?, reason?, x, z}` · `{action, id, result}` | controller (game/placement.js) |
| `ui:hotbarChanged` | `{hotbar}` | HUD hotbar |
| `ui:modal` · `ui:screen` · `ui:panel` · `ui:hud` | `{open}` · `{id, open}` · `{name, open}` · `{hidden}` | ui services |
| `audio:caption` | `{text}` (in brackets, also when muted) | audio |

Modules may add events; list them in a comment at the top of the emitting file and in these tables.

## 6. Render engine contract (`game.engine`, `src/render/engine.js`)

```
renderer, scene, camera                         three.js objects (camera far plane covers the whole world)
groups: { world, structures, beings, fx }       THREE.Group roots — add your objects to the right one
sun                                             the first cascade's DirectionalLight (sun by day, moon by night)
env: { sunDir, sunColor, sunIntensity (the KEY light), moonDir, trueSunDir, keyIsMoon, night, daylight, dayPhase
       (visual), sunrise, exposure, skyColor, groundColor, ambient, fogColor, fogSunColor, windDir:Vector2, windSpeed,
       time /*real seconds*/, wetness, snow, cloud, rain, fog, storm, darkness, flash, seaLevel }
materials                                       procedural PBR library: get(name, opts?) → shared material, tex(name)
cameraRig: { mode:'divine'|'follow'|'godseye'|'cinematic', focus:{x,y,z}, yaw, pitch, dist,
             pan(dx,dz), rotate(dYaw,dPitch), zoom(factor), flyTo({x,z,dist?,yaw?,pitch?}, seconds) (x, z required;
             0 s = jump), follow(getTarget|null, opts), shake(amount, seconds), settle(), update(rdt) }
             follow camera of a body (target with heading): the line body → lens is tested against trees and the
             rocks render/vegetation/rocks.js scatters AS DRAWN (voxel maps of the very models, `shapeProfile`:
             a tree is the species trees.js `renderKindFor` draws — many sim palms are olives, figs, shrubs — with
             trees.js's size jitter, turn and lean, bark and leaves apart; a rock its drawn shape with its tilt;
             keep the copied LEAN / rock SHAPES and seeds in step with trees.js / rocks.js), building boxes (a
             standing stone as its slab, not its 3 × 3 m plot) and the resource nodes (stone/ore/marble crags etc.,
             a solid voxel map of the very model render/structures/nodes.js draws, `nodeProfile`; rocks and nodes
             are filled solid, the air reaching in from above and the sides so overhangs stay open) (`sightBlock`).
             A body held all round by a crown (a bird deep in it), in a cleft or inside a drawn rock leaves that
             stretch out. All of it runs on the frame's real length (`game.realDt`, ≤ 2 s), so 1 fps looks like
             60 fps sampled once a second. Two points are tested: the focus and, on a body taller than its middle by
             > 0.25 m, its middle (`t.mid`; a cut there counts like one on the focus line: a dodge looks for another
             side; with the head itself in the obstacle — the focus line cut within `HEAD_IN` of its length at the
             focus, a centaur's head in a low crown — the middle's line decides, except at a few fps). Blocked → it pulls in in front of the obstacle, eased in distance (`PULL_K`, at most `PULL_V`
             m/s; `PULL_K_HID`/`PULL_V_HID` while the body is really hidden), never in one frame, and a look-ahead
             (lens and body each shifted by their velocity × `LOOK_AHEAD`) starts that before the line is cut; it
             drifts back out after `OUT_HOLD` s clear. If that would leave it nearer than 1.2 m + 18 % of the
             distance (a moving body faster than `RUN_V` gets ≥ 1.4 × its size), it swings round / rises over it /
             drops under a crown (`findDodge` → `aimDodge`: searched round the predicted pose, a target held
             `DODGE_HOLD` s and changed no sooner than `SWITCH_MIN` s, looked for again after `RETARGET` s cut or
             `RETARGET_SOON` s foreseen, eased back behind the body once that view has been clear `BACK_CLEAR` s) on
             a critically damped spring (`springTo`, `DODGE_W`, its step capped at `SWING_V` m/s at the lens and its
             speed changing by at most `SWING_A` m/s², ×`SWING_A_HID` while the body is hidden). A
             body hidden longer than `HIDE_MAX` s makes both hurry (`HURRY`×); hidden is judged at the lens as drawn
             (`lensHid`). There is no cut: the lens's offset from its unobstructed pose moves at most `LENS_V` m/s
             (or 4 × distance; the offset of last frame turned with the view, so a drag does not make the lens lag
             and catch up), so no frame jumps. A look-ahead pull-in that would hide the body now is not taken, and a
             pulled-in lens that hides the body while the unpulled line is clear backs out at `PULL_K_HID`. It pulls
             in in front of an obstacle at once while that leaves 1.2 m + 9 % of the distance; a deeper dive waits
             (`keepFor`: the lens holds its distance) until the dodge search has found no other side (`dodgeFailed`;
             a dodge pose inside an obstacle counts as blind, `sightOut`), and is never nearer a running body than
             `RUN_NEAR` m. The lens never stands inside a crown, trunk, rock, node or building (`guardLens` →
             `pointInside`, the drawn shapes as above): it is moved along its line to the focus to the nearest clear
             spot — the side the body is seen from, else in front when it was in front or is pulling in, else behind
             while a dodge is sought (a lens it could not move in front is a reason to dodge) — no nearer than
             `GUARD_MIN` m to a running body (`GUARD_MIN_STILL` to a slower one) and by at most `GUARD_V` m/s beyond
             the body's own step (`GUARD_HOP` m once the body has been hidden `HOLD_HOP` s; `GUARD_CUT` m at 46 fps,
             `GUARD_CUT_V` m/s on shorter frames, once hidden `HOLD_LONG` s): a side out of that reach is approached
             by that much a frame, and with none the lens stops short on the obstacle's face where this frame's eased
             move meets it (where the body is seen from there, or where the way on would pass through the obstacle).
             A side out of reach is flown to at `GUARD_CHASE_V` m/s (the faster hop only where that step would stand inside); and on short frames the
             lens pose `GUARD_AHEAD` s ahead (its own velocity: a swing, a drag of the view) is tested too, so a pose
             about to enter an obstacle pulls in in front of it beforehand (`guardAhead`, where the body is seen from
             there). The near plane is kept clear as well (`nearClear`: brought in to `NEAR_MIN` m until its centre,
             corners and edge midpoints are out of every obstacle, the lens stepping ≤ `NEAR_STEP` m off the face,
             eased, where even that is cut). At 144 Hz no frame moves the lens 1 m beyond the body's step (it hopped 2.4–6 m in 7 ms before). Left:
             a lens that got behind the hamlet's outcrop with the body against its far face passes through the rock
             at that speed (28 frames over the 16 stop-and-go runs of `fix9-form-orbit.test.js`, 120 before) rather
             than cut. The one exception: at a few fps (each frame a still) a standing body right against an obstacle
             with no side clear is dived to (≤ `DIVE_STILL` m) and the lens may graze what it stands in. Close to a
             tall body the lens looks lower; a tall body's head deep in a crown keeps the camera out. The focus
             follows the body exactly (`follow1` for its height, a velocity lead `TRAIL` s from the smoothed
             real-time velocity); the dodge and the player's orbit are view offsets on top of formControl's camera
             heading, so the steering never feeds back into the camera.
             `followYaw()` (target heading + orbit), `followOrbit()`, `rebaseYaw(d)`, `sightAt(x,y,z)` serve
             formControl and tests. Shape profiles of every node kind and the rock cells are built ahead on idle
             callbacks (`prewarm`; a 40 ms `setTimeout` slice where `requestIdleCallback` is missing), so the first
             look at a crag costs no frame. Pure helpers exported for tests.
screenToRay(clientX, clientY) → {origin, dir}    pickGround(clientX, clientY) → {x,y,z,water,dist} | null
worldToScreen(x,y,z) → {x, y, visible}          flash(intensity, color?) (honours reduce-flashing)
setupMaterial(material, opts?)                  patch in cascaded shadows, cloud shadows, fog/aerial perspective
setQuality('auto'|'low'|'medium'|'high'|'ultra'), quality (the active preset object), stats {drawCalls, triangles,
frameMs, fps, cpuMs, programs, geometries, textures, resolutionScale}
terrain, water, vegetation, weatherfx           the natural-world modules (each {update, onStateReplaced, dispose})
shadowCullers                                   [] of {cull(lo, hi, cascade)}: called between the cascades' shadow renders
                                                (lighting.js) so a module can hide what that cascade cannot show (terrain,
                                                vegetation, people and fauna register one; remove yours on dispose)
render(rdt, simDt)
```
Shadows: meshes that should cast/receive set `castShadow/receiveShadow`. Use `InstancedMesh` for anything numerous.
All render modules get materials through `src/render/util.js` `mat(engine, name, opts)` and pass materials they build
themselves through `setup(engine, material)` once (an unpatched lit material is 2-4× too bright).

**Fog and atmosphere** (`atmosphere.js` → shared uniforms, applied by `setupMaterial` and the sky): exponential height
fog (density at sea level, height falloff) plus a thin uniform aerial haze, tinted toward the sun. Fog *weather* is a
ground fog with a ~50 m scale height: dense on shores and in valleys, thin above them, so from the divine view the city
stays readable as silhouettes while low ground and the distance vanish; at eye level it closes the view to a few
hundred metres. Mist wisps (`weatherfx/mist.js`) pool in hollows; a mist collar rings the summit (`clouds.js`).

### 6.1 Quality tiers and budgets
`src/render/quality.js` `QUALITY_PRESETS` (knobs read by every render module; `engine:quality` asks them to rebuild):

| tier | pixel ratio | MSAA | shadows | clouds | post | textures | trees / grass / particles |
|---|---|---|---|---|---|---|---|
| `low` | 1 | 0 (FXAA) | 1024², 2 cascades | flat | none | half size | 0.45 / 0 / 0.4 |
| `medium` | 1.25 | 4 | 1536², 3 | 8 steps | bloom | full | 0.75 / 0.5 / 0.7 |
| `high` | 1.5 | 4 | 2048², 3 | 14 steps | bloom, half-res AO, god rays | full | 1 / 1 / 1 |
| `ultra` | 2 | 4 | 4096², 4 | 22 steps | bloom, full-res AO, god rays | full | 1.25 / 1.5 / 1.5 |

**Which tier rules:** `?quality=` wins only while `settings.isOverridden('quality')` is true; once the player picks a quality in
Settings (`settings.set` clears the override) the setting rules for the rest of the session (engine.js `wantedQuality`).
`auto` (the default setting) picks `low` on a software rasteriser and `high` otherwise, probes frame times once and
settles a step up or down; dynamic resolution then scales the render target between 0.55 and 1 toward a 22 ms frame
and drops a tier if it stays slow at the floor. `devicePixelRatio` is capped at 2.

Budgets (a city view, whole frame including shadow and post passes):

| | draw calls | triangles | |
|---|---|---|---|
| `low` | 250 | 0.5 M | must stay usable on integrated graphics |
| `medium` | 450 | 1.5 M | |
| `high` | 700 | 3 M | 60 fps on a mid-range laptop GPU |

Other budgets: one `sim.step` for a city of 600 under 2 ms (`civ-world` unit test); `game.ui.update` under 1.5 ms
with ~700 people; audio about 10% of one core (32 kHz context except at `ultra`). Per-frame update paths must not
allocate.

## 7. Controller / UI / input contracts

`game.controller`: `selectedPower` (id∣null), `selectPower(id∣null)`, `selection` (`{kind,id}`∣null), `select(sel)`,
`selectedEntity()`, `hover` (ground hit under the cursor ∣ null), `summonStance`, `summonStanceChosen` (false until the
player picks a stance: until then each summon takes its creature's own temper, `defaultStance(id)` in data/powers.js, so
the Host of Shades ravages), `powerShape`, `powerVariant` (Turn of the Seasons with no season picked sends none: the sim
turns the wheel one step per cast),
`brushScale`, `setBrushScale(v)`, `setStance(s)`, `descend(formId?)` (at the cursor's ground, else the camera focus; a
walking form is set down on the nearest open ground — dry, not steep, 4 m clear of every building and 9 m of the great
hearth, out of harmful hazards: `descentSpot` in `src/game/formControl.js`), `ascend()`, `possessSelected()`,
`banishSelected()`, `orderSelected(…)`, `toggleGodsEye()`, `hotbarSlot(i)`, `quickSave()`, `quickLoad()`, `cancel()`,
`shapeChoices(powerId)`, `variantChoices(powerId)`, `isChannelling()`, `confirmLoseProgress(slot, title)` → Promise<bool> (asks
before a load discards unsaved progress; F9 and `ui.menus.loadSlot` during play use it; F9 first waits for
`ui.menus.fate.settle()`, so it cannot load the world from before a people's end while the end is being written, nor
set back the god of a fallen world; F9 acts on the world in play: a quick save that holds ANOTHER world whose tale is
over — the fallen world left behind by "Shepherd a new people" until the new people is quick-saved — is not loaded, and a
toast says there is no quick save of this people yet, `core/worldId.js quickSaveElsewhere`; the Load screen still opens it;
toasts that name the quick-save key use its first binding, F5 when it is unbound: `quickSaveKeyOf`),
`update(rdt)`. It converts input into camera motion, casts, selection and form control. Esc ladder: building or road in
hand (the road's first end, then the tool) → armed power → the enlarged map shrinks → open panels → selection → pause menu.

**The one question before a ruinous strike** (`src/game/powerCasting.js`): the first time in a session that a power with
`danger: 'city'` is about to fall where `sim.api.powerFootprint(id, x, z).lethal` is true, a dialog says "This will likely
destroy your people. Strike anyway?" with how many of the people stand in its reach, Strike / Stay my hand and a "Don't
ask again" box (stored as the setting `askBeforeRuin = false`). Struck once, it is not asked again that session. It is a
question, never a block: no delay, cost or cooldown follows, the power stays armed, and the strike lands where it was
aimed when the dialog opened. World-enders keep their own confirmation.

The Divine Plans tool (`src/game/placement.js`) is `game.controller.placement`: `active`, `kind` (`'building'|'road'`),
`type`, `rot` (heading; a new building faces the hearth until turned), `raiseToggle` (the HUD toggle), `raise`
(toggle or `placeRaise` held), `x, y, z, valid` (a point is under the cursor), `w, d, h, ring`, `ok, reason` (the
verdict of `sim.api.canPlace` / `canLayRoad`, rechecked at most ten times a second), `road {ax, az}|null, bx, bz, len`,
`seq` (bumps on every change), `begin(type)`, `beginRoad()`, `end()`, `cancelStep()`, `rotate(steps, fine?)`,
`setRaise(on)`. A left click (pad A) places — ordain, or raise when `raise` — and keeps the tool in hand; right-click
or Esc puts it away; R (Alt/Ctrl + wheel: 15° steps, the wheel then does not zoom) turns it; with the pad, X toggles
raise and the d-pad turns. Controller shortcuts: `beginPlacement(type)`, `beginRoad()`, `endPlacement()`, and on the
selected building `demolishSelected()`, `spareSelected()`, `upgradeSelected()`, `repairSelected()`, `blessSelected()`
(casts the god's best known blessing for it: homes Blessing of the Hearth, food Bountiful Harvest, workshops Sacred
Hearth, learning Whisper of the Muse, faith Bow of Iris, else Healing Light), `blessChoice(b)`. The ghost is drawn by
`src/render/placement.js` (`game.placementView`): a translucent box of the building's size and height with draped
footprint outlines, green / red (gold when raising), a front arrow, the road as a ribbon, a ring wall as a circle, the
edge of the people's reach, and a column of light on `building:raised`. The verdict is the city's own (no road through a
building, no building on the god's roads, no second road over the same ground); on the god's side the tool adds only
that a road cannot begin inside a building (`buildingAt`, `src/game/planRules.js`: red before the first click), and
once the people have fallen the road tool, Demolish, Spare and Repair say no one is left (`PEOPLE_GONE`) instead of
calling the city; the inspector disables those buttons with that note, and the council panel says the council is no more.

`game.ui` (ui-core, `src/ui/ui.js`): `el`, `layers {hud, panels, modal, screen}`, `screens`, `menus`, `hud`, `story`,
`update(rdt)`, `toast(text, kind?)` (kinds: info, good, bad, warn, divine, story),
`modal({title, html|text, options:[{id,label,desc?,danger?,primary?,cancel?}], pause?, wide?, onFinish?(id, dialogEl)}) → Promise<id>`
(`onFinish` runs just before the dialog leaves, to read inputs placed in `html`),
`confirm({title, text|html, yes?, no?, danger?}) → Promise<bool>`, `showScreen({id, title, html, buttons, onButton})`,
`registerPanel(name, {title, icon?, side?, wide?, render(el), update?(el), onOpen?, onClose?})`, `openPanel`,
`closePanel`, `closePanels`, `togglePanel`, `isPanelOpen`, `hasPanel`, `tooltip(el, htmlOrFn)`, `isPointerOverUI()`,
`isModalOpen()` (a dialog, a full-screen menu or a pad-button capture owns the input), `flyTo(x, z, dist?)`,
`caption(text)`, `hudHidden`, `setHudHidden(b)`, `captureKeys(fn|null)` (key rebinding), `capturePad(fn|null)`
(gamepad rebinding: fresh button presses go to `fn(buttonIndex)`), `openPauseMenu()`.
Focus (`src/ui/services/focus.js`): a screen, panel or dialog opened from the keyboard (or gamepad) hands focus back to
the control that opened it when it closes; one opened with the pointer hands it back to the world (a menu screen still
open underneath keeps it inside), so a clicked HUD button never keeps Tab / Space / Enter from the game.
The pause menu's Save button names the slot the world keeps to ("Keeping to slot N", `ui/menus/pause.js`) and follows
`game.slot` while the menu is open (recomputed on `ui:screen` and after `save:written`), so saving into another slot
from the Save screen shows at once.

- `ui.hud` (`src/ui/hud`): `update(rdt)`, `setVisible(b)`, `toggle/open/isOpen/has(name)`, `armPower(id)`,
  `showsTips: true`, `bannerBusy()` (a level-up / unlock banner is up), `fitInfo()` → `{fit, compact, tight}`. The HUD
  honours the chosen interface / text size as far as the window allows, and never pushes a control off screen
  (`src/ui/hud/fit.js`, `planFit`): it first collapses detail — top bar (`data-compact` 1–4): meter names, trends and
  bars into tooltips, then a stacked bar (stores in a two-row strip, speeds beside the calendar dial), then Hubris /
  Joy / Health into one "+3" chip (Devotion and Dread stay); bottom row (`data-tight` 1–2): the god plate keeps its
  sigil, name and level line and drops the rest, the hotbar steps aside for it (`--eoh-bottom-shift`), smaller slots —
  and only then shrinks as a whole (`--eoh-fit` on `#ui-root`, the largest fit that fits, steps of 0.025, never below
  0.5); the last resorts (the city's name, `data-compact` 5; the plate's name, `data-tight` 3) come only below a fit of
  0.8. `data-shed` on the HUD lists the steps taken (`c1 … c5 t1 … t3`). The level-up / unlock banner never takes a
  click meant for the world: only its small Dismiss button catches the pointer (hovering it holds the banner), and the
  banner turns almost transparent while the cursor passes over it. While the HUD is up it shows the frame rate in its top bar
  (ui-core's corner counter is hidden; both use `fpsLabel` from hud/topbar.js: whole numbers, one decimal below 10 fps).
  Tips are shown with the player's own key bindings (`keyedTip`); a long tip scrolls inside the tip box (never cut).
  What the HUD tells about the god's powers and the people:
  - power tooltips and codex cards of a `danger: 'city'` power carry the line "Can end a young people at a stroke."
    (`DANGER_LINE`, hud/text.js); a world-ender has its own stronger line;
  - a prayer's tooltip names the powers that answer it ("Answered by …", `sim.api.prayerAnswers(prayer, 6)`: known ones
    first, the rest marked "not yet yours");
  - the `note` of a cast ('No one here needed healing') rises as a short float where it fell;
  - past level 30 the god plate reads "Level 30 · Renown N", its bar fills toward the next mark, the epithet gives way to
    the renown title, and `god:renown` raises a toast; the god panel says the same;
  - the age checklist (top bar tooltip, civilization panel) asks for the crowd the sim asks for today
    (`civ.flags.popNeed`, the patience gate of civ/ages.js) and says when it was eased from the age's full number;
  - a people held wholly in other shapes (`civ:held`, `civSummary().held`) is not dead: the top bar's people line adds "held
    in stone" / "held in other shapes" (`.eoh-civ-held`) and the civilization panel says they wait for the god's word; a
    fallen people's panel gives its fate (`civSummary().fate`, e.g. an end in stone, `civ:died` cause `'stone'`: "was left
    in stone by its god"; `deathCause('stone')`). The inspector's god buttons and the council panel's wants and works in hand
    ask `councilView().alive` (the inspector at most once a second, and at once when `civ.alive` changes);
  - nothing a player clicks in the inspect panel moves under the cursor (`hud/inspect.js`): in every view the rows that come
    and go (status chips, "Hunting", "Posted at", the works a site needs, the razing) sit below the buttons and links,
    every row above them stays shown for the whole selection (a person's task line keeps its height when empty), and the
    button that comes and goes most (Repair) is last in its row;
  - the calendar is the god's own count ("Divine Year N · Season"; a year is 8 days): mortals keep their own years (a long
    life spans some twenty divine years) and the tooltip says so; no text compares the two.
- `ui.story` (`src/ui/story`): `update()`, `isOpen()`, `openOmen(beatId?)`, `openEnding()`, `openChronicle()`,
  `narrationVisible()`, `titleVisible()`, `clear()`. Narration cards sit top centre under the top bar (`.eos-top`, moved
  down clear of toasts and the HUD's banner strip), one at a time. They never take a click meant for the world: only
  their Dismiss button catches the pointer (hovering it holds the card), and a card turns almost transparent while the
  cursor passes over it, so a power can be aimed through it. While an ending card is up, story counsel and HUD tips
  step aside (`story.css`: hidden under `.eoo-screen[data-screen="story-ending"]`); they come back if the player keeps
  watching the world. Taking a city-killing power in hand (`ui:powerSelected`) is
  reported to `sim.api.warnPower`, which offers the `city_killer` tip once, before the click. When the world
  outruns the reader (16×, a fast-forward) at most two wait, older ones go straight to the Chronicle
  (`state.story.journal`), and a card whose moment is long past leaves after a glance (`story/backlog.js`). A narration
  card waits while the HUD shows a level-up / unlock banner; a banner raised while a narration card is up shrinks to a
  strip under the top bar. Age title cards and HUD banners take turns: a banner waits (up to 15 s) while a title card
  is up, and a title card waits (up to 12 s) while a banner is up.
- Icons: `icon(name, size?)` from `src/ui/icons.js` returns SVG markup (prefixes `power:`, `domain:`, `res:`,
  `meter:`, `god:`, `form:`, `creature:`, `weather:`, `prayer:`, `track:`, `stance:`, `shape:`, `variant:`, `ui:`).

`game.input`: `isDown(action)`, `wasPressed(action)`, `axis(name)`, `mouse {x,y,dx,dy,wheel,wheelMod,buttons,…}`
(`wheelMod`: modifiers held while the wheel turned, 1 Alt · 2 Ctrl · 4 Shift), `pad`,
`device` (`'mouse'|'gamepad'`), `bindings`, `rebind(action, code, index)`, `resetBindings()`, `keyLabel`,
`bindingLabel(action)`, `padBindings`, `rebindPad(button, action|null)`, `resetPadBindings()`, `PAD_ACTIONS`,
`padButtonLabel(i)`, `padLabel(action)`, `update()`. Input is blocked while typing or while `ui.isModalOpen()`. Key
and pad bindings persist as diffs in `settings.keybindings` / `settings.padBindings` (Settings → Controls).
Building & council actions: `buildPalette` (B, the Divine Plans panel), `panelCouncil` (K), `rotatePlacement` (R),
`placeRaise` (Shift held; context `divine`, so it shares Shift with `sprint` in a body).

`game.settings`: `get(key)`, `set(key, value)` (persists in localStorage `eoo.settings`, emits `settings:changed`),
`reset(keys?)`, `data`, `defaults`, `schema`. Keys: quality, tiltShift, lockTimeOfDay, showFps, master/music/sfx/
ambienceVolume, mute, captions, uiScale, textSize, highContrast, colorblind, reduceFlashing, reduceMotion,
dyslexicFont, holdToChannel, edgePan, invertZoom, cameraSpeed, keybindings, padBindings, showTips, autosave,
autoPauseOmens, askBeforeRuin (ask once a session before a ruinous strike; Settings → Gameplay).

`game.save`: async `list()`, `read(slot)`, `status(slot)`, `write(slot, {meta, snap})`, `remove(slot)`,
`exportSlot(slot)`, `importFile(file, slot?)`; `check(snap)` → `{ok, reason?, message?}`; `sealWorld(id)`, `isSealed(id)`, `sealedWorlds()` (the fallen-world list); `backend()`, `SLOTS`,
`PLAYER_SLOTS`, `slotLabel(slot)` (§10); sync `peek()` (the slot list as last read, kept up to date by write / remove;
null before the first `list()`) and `sealedNow()` (the fallen-world list).

The title screen (`ui/menus/title.js`) draws Continue and Load from its first paint when saves exist: `Game.init` reads
the slot list before the UI is built (`readSlotsBeforeTitle`, at most 1.5 s behind the boot screen; skipped with
`?autostart`) and the title's first pass uses `save.peek()`, then refreshes. Continue opens `continueChoice(metas,
sealed)` (`core/worldId.js`): the newest save of a living world before a newer one of a fallen or sealed world.

`ui.menus` also has `exitToTitle({onCommit?})` (the one way back to the title, used by Pause → Exit to Title and the
ending card's "Return to the title": saves the autosave and the run's slot first, or asks when Settings → Autosave is
off) and `fate` (`src/ui/menus/fate.js`): on `civ:died` / `story:ending` during play the ended world is snapshotted at
once and written through the save queue. A **fallen** people (`civ.alive` false, or an ending that does not survive)
is sealed into **every** save of that world — the founding slot, the player's own numbered slots, the autosave and the
quick save — so no save can bring them back alive or hold the god below what the god carries on; the run's slot and
the autosave (autosave on) take it whatever they held. The world's id also goes on the store's fallen-world list
(`save.sealWorld`, localStorage `eoo.fallen`), so a save of it from before the fall that the seal could not reach (an
exported file, a failed write) is neither imported (`importFile`) nor loaded (`Game.loadFromSlot`, reason `'fallen'`).
A tale whose people survive is written into the run's slot, the autosave (on, or holding this world) and the quick
save of this world; the player's other slots are left alone.
"This world" = the same `worldId` (saves from before world ids: same seed, god, people and city; such a world gets the
same `legacy-…` id at every load). While a fallen world is in play the god's growth is sealed into all its saves again
whenever one of them is written (`save:written`), and before the world is left: `fate.settle()` (from
`menus.loadSlot`, F9, `exitToTitle` — even "Exit without saving" — and `pagehide`) and `fate.depart()` (from
`nextCivilization`); `settle()` also waits for a seal in progress. A fallen world loaded from a sealed save reopens its
ending card. `?noautosave` writes nothing. The ending card's note is `fate.endingNote(view)`; the Load screen reads a
fallen people's slot (dead, an ending they do not survive, or a world on the fallen list) as "They have fallen". A loaded
world with an omen pending reopens it after a breath (auto-pause on).

`game.audio`: `update(rdt, simDt)`, `resume()` (first gesture; a gamepad counts), `play(sfxId, {x?, z?, volume?, size?})`
→ bool. Ids: `power:<id>`, `beast:<id>`, `thunder`, `thunder:big`, `impact:<kind>` (meteor, bolt, boulder, wave, fall,
step, charge, arrow, generic), `prayer:*`, `xp`, `unlock`, `omen`, `death`, `build:*`, `form:*`, `weather:storm`, `ui:*`.

## 8. Dev workflow

```
npm run build                 # bundle → dist/   (dist is committed so index.html works by double-click)
node build.mjs --outdir DIR   # a self-contained copy (DIR/index.html + DIR/dist/) — never ./dist or the project root
npm test                      # node unit tests (docs/TESTING.md)
npm start                     # static server on :8080  (add `-- --live` to rebuild from src on each load)
node tools/shot.mjs --url "?autostart=1&god=zeus&seed=7&quality=high&nohud=1&time=noon" --frames 20 --out /abs/path/shot.png
```
`tools/shot.mjs` bundles the *current* `src/` in memory (never writes `dist/`), so several people can use it at once.
It prints page errors; see the header of the file for scripted actions (`--eval`, `--advance`, `--key`, `--click`).
Headless Chromium renders with software WebGL — slow but faithful. Look at your screenshots; iterate until it looks right.

## 9. Cross-module contracts

Call every function of another module defensively (`sim.api.x?.(…)`, `engine.materials?.get`) and degrade gracefully
when it is not there.

### 9.1 Owners (sim)
| folder | owner | contents |
|---|---|---|
| `src/sim/civ/` (+ `world.js` generation) | **civ core** | worldgen dressing (trees, nodes), founding, people FSM, buildings, roads, boats, economy, council AI, ages, ops, `sim.debug.setAge/showcaseBuildings/fastForward/grantResources/civReport` |
| `src/sim/living/` | **living world** | fauna, sickness, rivals + raids, faith/fear/hubris, prayers, threats director, civilization death, `sim.debug.spawnThreat/showcaseFauna` |
| `src/sim/weather/` | **weather** | natural weather by season, god-forced weather, natural lightning, daylight / season queries |
| `src/sim/divine/` | **divine** | god XP/levels/aspects/mastery, `castPower` + all power handlers, hazards engine, `sim.debug.setLevel/unlockAll` |
| `src/sim/beasts/` | **beasts** | mythological creature AI, `spawnCreature`, orders, animal forms + possession controller, `sim.debug.showcaseCreatures` |
| `src/sim/story/` (+ `src/ui/story/`) | **story** | campaign beats, omens, path, endings, tips, the Titan, Chronicle panel, `sim.debug.story` |

### 9.2 `sim.api` — the function registry (each owner attaches its functions in its system `init(sim)`)
All take plain values and return plain values. `p`,`b`,`c`,`f`,`h` are the state objects themselves (not ids).

**civ core** (`civ/ops.js`)
```
spawnPerson({x, z, civId?, age?, sex?, role?, ...}) → Person|null (null: the city has no room)   killPerson(p, cause, {byGod?})
roomForNewborn() → bool (would a child of the city be given a home now)   learnRate() → 0..1 (diminishing returns of study)
damagePerson(p, amount, cause, {byGod?})   healPerson(p, amount)   transformPerson(p, shape|null)   // 'beast'|'tree'|'stone'|null
revivePerson(p) → bool                     releasePerson(p)          // a living mortal leaves the city's books (exile)
spawnBuilding(type, x, z, {civId?, complete?, rot?, data?}) → Building|null      (no placement checks)
damageBuilding(b, amount, cause, {byGod?})   igniteBuilding(b, intensity?)   extinguishBuilding(b)
destroyBuilding(b, cause, {byGod?, remove?})   // → ruin; a ruin (or remove) is cleared
repairBuilding(b, amount?)   completeBuilding(b)   upgradeBuilding(b) → bool
addResource(kind, amount) → new total (negative spends, clamped at 0)
peopleInRadius(x, z, r, filter?, includeDead?) → Person[]     buildingsInRadius(x, z, r, filter?) → Building[]
nearestPerson(x, z, maxR, filter?, includeDead?) → Person|null   nearestBuilding(x, z, maxR, filter?) → Building|null
treesInRadius(x, z, r) → Tree[]   addTree(kind, x, z, scale?) → Tree   removeTree(t)   igniteTree(t)   killTree(t)
growTrees(x, z, r, n, kind?) → number added        addNode(kind, x, z, amount, r?) → ResourceNode
getById(kind, id) → entity|null   // 'person'|'building'|'creature'|'fauna'|'rival'|'hazard'|'prayer'|'boat'|'tree'|'node'
logEvent(text, kind, x?, z?)      // pushes to state.log (cap 200) and emits 'log'
isHostileToCiv(entity) → bool     // raiders (civId≥1 at war), ravaging creatures, predators
// the god's hand in the city (civ/will.js) — never a cooldown or a cost to the god:
canPlace(type, x?, z?, rot?) → {ok, reason?, x, z, rot, ring?, soft?, range?}   // without x,z: only the age / limits
ordainBuilding(type, x, z, rot) → {ok, reason?, id?}   // a site the council builds first, with the city's hands and stores
raiseBuilding(type, x, z, rot) → {ok, reason?, id?}    // complete at once, free; a Wonder deed (XP), 'impact' monument
canLayRoad(ax, az, bx, bz, {snap?}) → {ok, reason?, ax, az, bx, bz, len}   snapRoad(x, z, r?) → {x, z, snapped}
                                  // refused through any building (fields and ring walls let it pass) or over a stretch a god's
                                  // road (laid or ordained) already covers; canPlace refuses the god's roads' line in turn
                                  // (the city's own streets re-route themselves round what it builds)
layRoad(ax, az, bx, bz, {raise?, snap?}) → {ok, reason?, id?, segments?}   // ordained: builders pave 16 m stretches
setCouncilWeights({food?, housing?, faith?, defence?, knowledge?, trade?, beauty?, leave?}) → {ok, weights, leave}  // 0..3, 1 = their own judgement
setLeaveBe(on) → {ok, leave}      councilView() → {alive, leave, weights, wants[], plans[], roads[], razing[], reach, centre}
                                  // a people that is gone: no wants, plans or roads; council, demolish, upgrade and repair refused
buildCatalog() → [{id, name, cat, age, w, d, h, cost, desc, …, count, emphasis, ok, reason}]   buildReach() → metres
demolish(b) → {ok, reason?, mode: 'razing'|'abandoned'|'cleared'}   cancelDemolish(b) → {ok, reason?}
upgradeInfo(b) → {ok, reason?, def?}   upgradeNow(b) → {ok, reason?, type?}   // to the next form at once, by divine will
prioritiseRepair(b) → {ok, reason?, mode: 'repair'|'rebuild'|'hurry'}
// ground that gives way under the long works (civ/ground.js), asked by the divine E.sculpt around every stroke that can lower:
groundSnapshot(x, z, r) → snapshot|null   // the ground under every road and wall line the circle reaches, before the land moves
groundSettle(snap) → {roads, walls: [b]}  // after: roads whose ground sank 3 m are taken up; walls (ring, aqueduct) whose
                                          // line sank 4 m are returned for the caller to ruin (and credit)
```
**Ground that gives way.** Ordinary buildings ride the ground (a heave of more than a few metres topples them,
`onHeightChanged`). Roads and wall lines stand on many points at once, so the god's land-shaping measures them before
and after each stroke: what sank is added up on the work (`road.sunk`, `b.data.sunk`). A road over sunk ground is taken
up (`roads:changed`); a street piece of the town plan is not laid again until its ground comes back within 2 m of where
it sank from (`civ.flags.sunkRoads`); a route out to an outlying work is dropped whole and found again round the pit. A
wall whose line sank is ruined by the god's hand (credited). Mortals whose ground drops 3 m within one heave are wounded,
7 m kills them (`cause: 'fall'`, or `'tartarus'` with the body lost when the Gate of Tartarus opened it); ground lowered
slowly is ridden down. The Great Hearth (`campfire`, 600 hp, `fireproof`) is never set alight nor worn by flames: one
rank-I Thunderbolt scorches it (about 480 hp) but does not bring it down.
**Bridges.** The town plan's streets keep off the water except on the avenues: a run of water within one block edge of at
most 48 m is bridged, and (fix wave 5, `plan.js avenueSpans`) the first river out from the plaza along each half-avenue is
bridged when it is at most `AVENUE_BRIDGE` (120 m) wide, its near bank lies within `BRIDGE_REACH` (24 m) of the built town
and the town has buildings beyond it: every avenue edge from the plaza to the far bank is laid, the stretches over the water
with `bridge: 1` (render draws a stone bridge for them). A pure function of the saved plan, the buildings and the ground,
so a loaded town (or one from an older save, whose plan is never relaid) finds the same bridges. The walk grid
(`nav.js seedGrid`) treats every bridge road's cells as dry walkable ground at its deck, and the mortals' steering
(`stepMove`, `onBridge`) walks a deck dry at the road's pace; a mortal about to wade a river toward a dry target goes round
by a bridge (`p.bv`) when that way is at most twice the direct one plus 100 m and its near bank can be walked to.
**Ring walls stop the feet** (fix 9, `civ/walls.js`, pure). The sim rebuilds each ring wall station by station exactly as
`render/structures/walls.js` draws it, and as thick as it is drawn. **Gates** (`gateAngles(b, roads)`, the one function
both use — the renderer re-exports it): a wall keeps the gates it was laid out with in `b.data.gates` (`fixGates` when it is
begun, moved out or raised to a new kind; a wall from an older save gets them computed on its first road sync), so the
gates and the stations the renderer starts from `gates[0]` stay put while it stands. `civ/roads.js gateRoads` bends every
piece of the town's routes out to the works that crosses a wall to the nearest gate (three pieces keyed `<key>@<gate>r<R>.0|1|2`: to the mouth
on its side, through the gate, on from the far mouth; `routesFromState` reads them back as the one stretch); a crossing
more than `GATE_MERGE` (40 m) from every gate gets a gate of its own, kept (slid along the wall a metre at a time, at most
20 m, until no work stands in its way: `clearGate`, `walls.js inApron`). A side street of the town plan (keys `s…`) makes no
gate: it is cut at the wall's faces (`<key>@cutr<R>.0|2`); an avenue (`main`) gets a gate where it meets the wall and is
bent through it like a route, so no main avenue ends at blank wall: one that stops within `gateDepth` of the line
without crossing it (`avenueEndsAt`/`avenueStub`: no avenue piece goes on from that end; a side street there does not
count) gets a gate at its end and is led from its other end through the gate to the far mouth, and one that stops between
the far mouth and the line once through is ended at the mouth. `will.js snapRoad` offers none of the ends a wall made. A road someone else laid only merges with a gate
whose towers it would run into. No gate at all: four on the cardinal axes; then no stretch longer than a quarter turn
without one. **The model** (`wallRings(st)`, cached per state and tick against a signature of the walls, their stored gates,
every road (`roadsSig`: each road's ends, id and kind, in order), the sea level and `world.heightVersion`, and rebuilt at once when a section breaks or closes mid-tick): the
build front of a site (progress quantised to 1/16), the hash of a ruin, the shore (no wall in the water), open breaches,
each segment's drawn height at both ends (`ha`/`hb`: a stretch is climbed where what is drawn is under `LOW` 1.2 m, along a
ramp too; a palisade's height is its tallest stake with its 0.55 m point, `stakeTop`, so its build front stops a walker
from 0.15 of its height), and its solid band `R - bi … R + bo` (`FOOT`: the curtain with its batter, a gate's bastions or towers and open
leaves as far along the wall as they reach, the wall towers at the renderer's stations) widened by a body (`BODY` 0.35 m).
A standing gate is open only in its passage between the leaves (`ring.pass`). `solidDepth(ring, x, z)` says how deep a
point is in the masonry; `firstCut` looks along a way (samples every 0.4 m inside the band, the band 0.12 m thicker than
the guard holds it to); `wallBlocks` is the last guard on every step (from inside the masonry only a step out is
allowed), and `slideStep` turns a step that would graze a tower's corner along it. Every walker asks
`wallWay(st, e, hold, gx, gz, size)` for its next goal — `stepMove` (citizens), `moveToward` (foreign mortals), the party
anchors (`advanceParty`), the creatures on foot (`beasts/ai.js walkTo`): straight on when the way is clear; else to the mouth
of the cheapest opening on its own side (`R ± off`, clear of everything drawn), sideways onto the line of the opening and
straight through it to the far mouth, then on (`hold.wv = [ring id, mode 1|2, angle, side, gx, gz]`, saved with the
walker); round the outside on the circle `ro` when both ends are outside (mode 3: as far round as a straight step clears
the band, straight out first when close under it); inside, in to the circle `ri` (nothing stands inside it) and round it
when a tower or a gate's flank is in the way. A goal in the masonry (a formation slot, a spot at the wall) is reached at
the face on the walker's own side (`way.end`: arrived there). `clearMasonry(st)` (each tick, before the people move) steps
anyone standing where a wall now stands (it rose round a sleeper) out to the nearer face. Giants over 1.5 × the wall's
height step over, spectral creatures slip through, fliers and swimmers are not stopped. **Breaches:**
`b.data.breaches = [{a, w, hp, o}]` (saved; none in old saves) — a blow on a ring wall at a known point (a raider's, or a
creature's via `setWallHit` around its attack, read by `hurtBuilding`) wears that section (`BREACH`: 25 / 20 / 15 % of the
wall's hit points, half-width 3.5 / 5 / 6.5 m); at 0 it is open (`o: 1`) until mended whole (`wallMend`, from the menders'
repair labour and `repairBuilding`; full hit points, an upgrade, an extension or a rebuild clear them). The wall's own hit
points take the same blows, so enough breaches bring the whole ring down. A war band whose way to the hearth is cut more
than 40 m from an opening batters a section from its outer face (`raids.js planAssault/batter`, `party.data.breach`) and
goes in by the breach; a ravager with prey behind the wall breaks it the same way unless an opening is at hand (or it may
break no more, when it turns away); creatures strike a ring from its face (`faceOffset`). Wall work (`ringSpot`) is done
from the face on the worker's own side. **Nothing stands on a wall** (`onWallLine(w, x, z, hd)`: a footprint's
half-diagonal against the masonry band `wallReach(type)` — curtain, batter, gate bastions, towers — plus a lane of
`WALL_CLEAR` 2.5 m): `siteOk` and the god's `canPlace` reject a site there, reckoned with the reserved footprint and the
reach of the greatest wall this one may be raised to in place, and in front of a gate (out to `gateDepth`); watchtowers
are sited just outside that (`findEdge`); a building is not raised to a larger form onto a wall (`council.js wallInWay`,
the god's `upgradeInfo` too). `plan.js wallLine(sim, type, minR, wall)` → `{R, great}` (`wallRadiusFor` is its R; a
raised wall keeps at least its line) moves a new line in (leaving a work outside, never within 10 m of the houses) or out
(by up to 96 m), each metre weighed against the build work it would leave on the line or in front of the gates the wall
would have at that radius (`onWallLine(…, 'gates')`; `WALL_WORK_M`: a watchtower 30 m, a theatre 233 m); `clearRing`
(after every wall begun, raised, extended or ordained) pulls down what still stands on it or before its gates, fields
always. A great work (`GREAT_WORK`, 1000 points of build work: a theatre, a hippodrome) is never pulled down for the
council's wall: when the best line within 96 m would, the wall goes round it (the cheapest line up to `GREAT_REACH` 160 m
out that leaves every great work standing), and only when there is none does the extension or the raising wait, looked at
again the next day (`civ.flags.wallWait`, saved).
**The council's siting** (`siteOk`, behind every `findSite`) keeps off the god's roads, laid (`g: 1`) or ordained
(`civ.will.roads`), as `canPlace` holds the god to the city's buildings; an untouched city (no `civ.will`) is unchanged.
The council's emphases scale what it wants and how urgently (`civ/emphasis.js`: each building type serves one of the
seven concerns); all at 1 — or "Leave them be" — and the council plans exactly as it does untouched. Nothing in
`civ/will.js` runs until the god uses it (`state.civ.will` is created lazily), so an untouched city is bit-identical.
The civ core **only drives people with `civId === 0`**. People of other civs (raiders, envoys) are driven by the living
world. Citizens obey `p.urge` (flee, cower, muster, riot, gather, pray, mourn). Production/behaviour multipliers come
from `civ.mods` and per-building `b.blessedUntil` (+50% output while blessed). Buildings under an `aegis` hazard or with
`sim.api.isProtected(x,z)` true take no damage.

**living world**
```
spawnFauna(type, x, z, n?, {herd?, penId?}) → Fauna[]     killFauna(f, cause)     faunaInRadius(x, z, r, filter?) → Fauna[]
infectPerson(p, severity?, {byGod?, force?}) → bool       curePerson(p) → bool
rivalById(id) → Rival|null     adjustRival(id, {attitude?, pop?, relation?}) → Rival|null
adjustFaith(area|null, dFaith, dFear) → number touched    // area {x,z,r} or null = every citizen of civ 0
civSummary() → {name, people, age, ageName, years, peakPop, fate, alive, held, stone, cause, byGod, deaths, deathsByGod}
                                                    //   held: every mortal in another shape (fate 'held in stone' / 'held in
                                                    //   other shapes'); stone: held mostly in stone
letShapedGo({byGod?=true, silent?}) → {ok, reason?}   // a people HELD wholly in other shapes (census pop 0, all shaped) is
                                                    //   not dead: it waits until restored, or until the god lets it go
                                                    //   (story omen 'deed_held'; a year's silence lets it go). Shaped
                                                    //   mortals also keep a remnant's hope for census.HELD_DAYS (24 days)
prayerAnswers(prayer|kind, max?) → [{powerId, known}]   // the powers that plainly answer a prayer (PRAYER_POWERS, living/prayers.js),
                                                        //   known ones first, other gods' signatures left out (default max 6)
swayRaids(x, z, r|null, {kind: 'love'|'mist', byGod?}) → bands touched  // the god's spell on war-bands (Charis, Veil of Mist):
                                                        //   love breaks a band at its next look; a mist the god laid turns it within
                                                        //   4 s of wandering in the fog (on the march or in the streets); paid when it turns
```

**weather**
```
setWeather(kind, seconds|Infinity) → bool   // 'clear'|'cloudy'|'rain'|'storm'|'snow'|'fog'|'drought'|'ash'; 'clear' also ends drought
                                            // the god's weather is seen within a few sim-seconds (FORCED_ONSET: rain > 0.25 in ~3 s,
                                            // a god's snow in ~6 s); natural fronts build slowly (weather/profiles.js)
clearForcedWeather()
strikeLightning(x, z, {big?, byGod?, power?}) → {x,y,z}   // the one place a bolt lands: 'lightning' + 'impact', then damage
setDarkness(level, holdSeconds?)   setSunBoost(level −1..1, holdSeconds?)
daylight() → 0..1   isWinter() → bool   seasonName() → 'Spring'|…   growingFactor() → 0..1.5
```

**divine**
```
castPower / canCast (via sim.castPower, sim.canCast)    buyAspect(aspectId)
awardXp(track, amount, reason, x?, z?) → XP granted     powerRadius(powerId) → metres
powerInfo(powerId) → {unlocked, reason, rank, uses, nextRankAt, radius, magnitude}
spawnHazard(kind, x, z, {r?, dur?, power?, source?, data?}) → Hazard|null   // source 'god' (default) | 'world' | 'creature' | 'titan';
removeHazard(id) → bool                                                     //   only 'god' earns XP or blame
isProtected(x, z) → bool (inside an aegis)    isBlessedGround(x, z) → bool    mercyApplies(p) → bool (Mercy aspect shields p)
powerFootprint(powerId, x, z) → {powerId, x, z, r, danger, worldEnder, global, path, people, total, share, buildings, lethal} | null
   // the honest read a UI shows before the click (divine/footprint.js): the ring, the Trident's wound from the nearest shore
   // (path {ax, az, bx, bz, w}), how many of the god's people and buildings stand in it, and `lethal` (a 'city' power whose
   // reach holds half the people or at least 8 of them). It never limits or delays a power.
```
Power data (`data/powers.js`) carries `danger: 'city'` on the powers one cast of which can end a young people (Storm of
Judgement, Great Wave, Fallen Star, Forge of Typhon, Miasma, Host of Shades, Gate of Tartarus, Keraunos, Trident Strike);
`defaultStance(id)` gives a summon's own temper. Past level 30 the god earns renown (`RENOWN_XP`, `renownForXp`,
`renownTitle`; `state.god.renown`).

**beasts**
```
spawnCreature(type, x, z, {owner?, stance?, scale?, data?, count?, hpMult?, silent?}) → Creature|null (packs: the first)
killCreature(c, cause, {byGod?})   damageCreature(c, amount, cause, {byGod?, by?}) → damage dealt   banishCreature(c) → bool
creaturesInRadius(x, z, r, filter?) → Creature[]     commandCreature(id, order) → {ok, reason?}   setWildCreatures(on)
setCreatureStance(c|id, stance) → {ok, reason?}   // the sim's own stance change (any owner, not a possessed body)
creatureRefuses(c, 'banish'|'possess') → reason|null   // the Titan of the finale refuses the god's word until worn to 25%
// beasts/rampage.js: a monster loosed by the world (owner 'wild' or 'rival') or the Titan brings down at most a share of
// the city's standing buildings a day (creature data.raze {day, base, n, total, base0}); data.unbound (set by the story
// when the god stands with the Titan) lifts the bound. The god's own creatures, a worn body and every power are unbound.
// beasts/wilds.js: benign creatures of legend wander into the far country, stay a while (data.stayUntil) and leave
// (data.departT, 'creature:removed' {reason: 'departed'}). A pack (data.pack) is one sight to the mortals: its members
// share the wait between sightings.
descend / possess / ascend / stepForm / formAction   (via the sim verbs, §5)
```

**story**
```
choose(beatId, optionId) → bool          showTip(id) → bool   // offer a tip from story/tips.js once per god (e.g. 'creature_turned')
warnPower(powerId) → bool                // a city-killing power taken in hand: the 'city_killer' tip, once, before the click
storyBeat(beatId) → view|null            // {id, kind, icon, chapter, numeral, ageName, chapterTitle, title, text, day, year, path, options[], …}
storyPending() → view[]   storyPath() → {path, name, short, blurb, lean}   storyChapter() → {index, numeral, ageName, title}
storyEnding() → null | {id, title, subtitle, tone, icon, kicker, survives, fate, path, epilogue[], stats[], civName, peopleName, canWatch, chronicle[]}
```
Story hazards default to `source: 'world'`. Ending XP is scaled by how long the run lasted:
`endingWeight = clamp(0.05 + runDays / 25 + age × 0.16, 0.05, 1)`, and the young-god boost is not applied to it, so a
one-minute wipe does not jump a new god several levels. Nor do kills or razings get the young-god boost (divine/god.js
`award`: `kill` / `ruin`). Helping is paid in kind: the divine **prosperity watch** (divine/index.js `watchProsperity`)
gives once a sim day `prosperityXp(born, built)` grace XP (6 + 4 per new mortal above the best count + 2 per new roof,
at most 30; the young-god boost applies) when the god did a good deed in the last 2 days and no harmful one
(`civ.flags.graceT` / `harmT` / `prosperDay` / `prosperPop` / `prosperRoofs`). A day-1 Bolt of Zeus on a tribe of 16
gives about 120 XP (level 2); five days of tending give about 220 (level 2–3).
Omens may carry `stale(c)`: while queued, a true answer withdraws the omen unanswered (`story:withdrawn`). The held
people's omen `deed_held` (beats/deeds.js) offers *Give them back their shape* (restores every shaped citizen),
*Let them go* (`letShapedGo`, by the god) and, as the silence after a year, *Leave them to the years*. The `creature_turned` tip ("A leash slipped") is offered by the
beasts module through `showTip` the first time a guarding creature turns.

### 9.3 Hazard kinds (`state.hazards[].kind`) — canonical list
Common fields: `x, z, y, r, t0, dur, power, source, data`. Progress = `(time.t − t0) / dur`. Divine owns the logic,
fx renders each kind (and must render unknown kinds with a generic glowing ring), audio gives each an onset sound.

| kind | meaning · `data` |
|---|---|
| `fire` | ground/forest fire patch; `r` grows and shrinks · `{}` |
| `lava` | flowing lava patch (moves downhill) · `{vx, vz}` |
| `tornado` | wandering funnel · `{vx, vz}` |
| `meteor` | falling star then impact · `{phase:'fall'|'impact', fallTime, fromX, fromY, fromZ}` |
| `firestorm` | burning stones raining on the area · `{}` |
| `wave` | wall of water travelling inland · `{fromX, fromZ, dirX, dirZ, travelled, length, height}` |
| `whirlpool` | maelstrom on the sea · `{}` |
| `flood` | sea level rising then receding (drives `world.seaLevel`) · `{peak, base}` |
| `quake` | ground shaking · `{shake?}` (`shake`: a giant's stride: frightens and fells trees, spares buildings) |
| `volcano` | eruption; cone grows · `{height, target, plan, sub, cratered}`. The mountain grows toward a `plan` fixed at the cast (`world.volcanoPlan`, saved with the hazard; a save without one plans where it stands): `world.sculpt(…, 'volcano', share, plan)` lifts the finished profile (`volcanoProfile`: a concave cone with a caldera, mean flank slope ≤ 0.75, summit under `MAX_HEIGHT − 20`) out of the ground as a whole and only ever raises. In the sea it first builds a lava shield just under the water whose flank runs down to the lowest sea bed round it, so an island with a beach rises; on land the cone stands on the lowest ground within 2 r, so a volcano woken on a volcano (the power stays armed) makes one bigger mountain, never a flat-topped tower. `sub` = the vent is still under the sea: no lava flows (the fx boil steam instead). It fells the trees under the rock and leaves fertility 0 on it. Each tick only the ground that rose is settled: `world.sculpt` 'volcano' loops over the ring where the grown profile stands above the lowest ground under the brush and returns the rect of the cells it actually raised (null when none), so the settle, the blight and the civ core's walk-grid rebuild grow with the mountain instead of covering its whole reach every 0.5 s. `E.settle(x, z, r, true)` (bare: no soil grant), then `E.rehomeSeaLife` moves fish nodes to 3–32 m deep water and swimmers to water deep enough for them (else they die in the eruption); only the volcano calls it (the brushes leave sea life alone). `init` records `{x, z, r = cone radius, rs}` in `world.volcanoes` (newest `MAX_VOLCANOES` 24, saved with the world) for the minimap. The forced ash lasts `dur + ASH_TAIL` (30 s). No sculpt raises ground on the rim of the world above `world.rimCap` (`RIM.DEPTH` 60 m under the sea at the edge, climbing at 0.9 from `RIM.BAND` 40 m in; ground already higher is left alone): outside the world the field texture repeats the rim row, so land there drew a strip without water to the horizon over a skirt hanging to the abyss. A volcano cast by the rim moves in only a little (`volcanoSite(x, z, ring)`: so the vent keeps `VOLCANO_SITE.KEEP` 1.3·ring from the rim's band, by at most `MOST` 0.5·ring in all, well inside the ring the player aimed with; moving it far enough for a full-size island put it 276 m away, on the home island's coast), then `volcanoPlan` shrinks the whole mountain (height and width together, by bisection) until, squeezed at most `SQUEEZE` 1.4 on the side facing the rim (`sx/sz`), it sinks `RIM.DEPTH` under the sea before the band. A cast in the very corner of the sea gives a small islet |
| `miasma` | plague cloud · `{}` |
| `blessing` | benevolent aura · `{type:'heal'|'harvest'|'hearth'|'rainbow'|'fertility'|'inspire'|'fury'|'charis'|'fertile'|'bounty'}` |
| `curse` | blight · `{}` |
| `terror` | panic · `{}` |
| `petrify` | gorgon flash · `{}` |
| `chasm` | pit of Tartarus · `{open:0..1, depth, dug, plan}`: swallows what stands in it (people lost, buildings ruined, boats over it sunk: `boat:sunk`); its digging goes through `E.sculpt`, so roads and wall lines it crosses are taken up / fall and mortals on its lip fall (§9.2 civ, ground). The sea is one surface over the whole map, so the pit is carved to a `plan` fixed at its first stroke (`world.sculpt(…, 'plan', fraction, plan)`, a flat `[vertex, metres]` list): never below `seaLevel + PIT_FLOOR` (4 m), ground already under the sea left alone, and where that leaves it shallow (a low river town) the torn ground heaves into a broken lip (up to `LIP_MAX` 28 m) rising from a glowing floor, so it still gapes 20 m+ deep from its rim. It closes to 12% of the plan (a chasm dug by an older save without a plan keeps the old brush) |
| `aegis` | protective dome · `{}` |
| `spring` | sacred spring (long-lived) · `{}` |
| `hunt` | the Wild Hunt sweeping round · `{angle}` |
| `gate` | gate of the underworld · `{shape:'host'|'harvest'}` |
| `sunbeam` | Apollo's lowered sun · `{variant:'heal'|'burn'}` |
| `sunray` | Helios' glare (channelled beam; re-positioned every frame while held) · `{}` |
| `judgement` | storm of a hundred bolts · `{}` |
| `worldend` | apocalypse in progress · `{powerId, phase:0..1}` |
| `deluge` | the endless rising sea · `{}` |

### 9.4 Render module wiring
- `engine.js` creates `createTerrain / createWater / createVegetation / createWeatherFx (game, engine)` from their own
  files (each returns `{update(rdt, simDt), onStateReplaced(), dispose()}` and sets `engine.terrain` etc.); those files
  have separate owners and never edit `engine.js`.
- `src/render/util.js`: `mat(engine, name, opts)` (library material with fallback), `setup(engine, material)`,
  `groundY(game,x,z)`, `surfaceY(game,x,z)`.
- Render owners: `engine.js, atmosphere, sky, clouds, lighting, post, cameraRig, materials, textures, quality, shared` →
  **engine**; `terrain.js, water.js` (+ `terrain/`, `water/`) → **terrain+sea**; `vegetation.js, weatherfx.js`
  (+ `vegetation/`, `weatherfx/`) → **vegetation**; `structures.js` (+ `structures/`) → **structures**; `beings.js`
  (+ `beings/`) → **people, fauna, animal forms**; `creatures.js` (+ `creatures/`) → **creatures**; `godAvatar.js`
  (+ `avatar/`) → **god avatar**; `fx.js` (+ `fx/`) → **fx**.
- `game.godAvatar.headPosition()` / `.handPosition()` → `{x,y,z}` (where bolts leave the god's hand), `gesture(kind, hold?)`,
  `info()` → `{godId, ready, triangles, x, y, z, heading, presence, scale, framed, seen}` (`scale`: stature as a fraction of
  the full 420 m; `framed`: standing in the corner of a downward divine view; `seen`: visibility after fades, cursor, zoom).
- `game.structures.getBuildingObject(id)`, `game.creatures.getObject(id) / getAnchor(id) / pick(origin, dir)`,
  `game.beings.getFormObject() / formHeight()`.
- **Targeting cursor** (`render/fx/cursor.js`): the ring under the pointer takes the power's domain colour and turns red for
  a `danger: 'city'` power or a world-ender, brighter and quicker where `sim.api.powerFootprint(id, x, z).lethal` (asked a
  few times a second, never every frame); the Trident's wound is drawn as a band from `footprint.path` (the nearest shore)
  to the strike; when the reach is wider than the view and its rim is off screen, an **edge** marker of view size with
  outward chevrons says the reach runs on past the frame. Read only: it never limits or delays a cast.
- **Structures**: the stone bridges under roads with `bridge: 1` (or any road over water) are one mesh named
  `structures:bridges` (deck, parapets, piers with cutwaters; `structures.stats().bridgeMeshes`). `structures/groundRef.js`
  keeps the heightfield as the world was first seen, so works over ground the god tore away (sunk more than `GONE_SINK`
  10 m, or below the sea where it was dry) are hidden instead of hanging over the pit, while shores and rivers that were
  always low keep their harbours and bridges.
- **Ring walls are seated** (`structures/walls.js`, fix 9): one merged mesh per material (Kit lod 0, every tier, the
  shadow pass and every distance; no impostor or far variant), so a piece placed once is placed everywhere. Every piece
  above a tower or gate body stands on the top under it, inside its edge (only a thin cap or cornice overhangs, by
  0.4 m at most): the round tower's lathe profile is written in the tower's own heights, its merlons on the corbelled
  cap (`capY`) inside the n-gon; the timber fighting-top of the City Wall rests on a stone corbel course flaring out to
  its width; merlon lines and windows are set from the tapered top and face (`faceAt`). Bodies are grounded by their
  footprint (`footY`: 3 m down at the centre and 1.2 m under the lowest of 3 × 3 ground samples, the tapered faces
  kept, `body()`); gate posts, leaves, the monumental arch and its columns reach the lowest ground under them. On a
  sloping stretch the parapet merlons stand on the walk under their lower end and the Great Wall's kerb and string
  course are beams from station to station. Checked by `tests/unit/fix9-walls-render-towers.test.js` (Kit traced in
  world space on tilted planes to 33°: no gap, no overhang, no foot in the air).
  **The openings are drawn as the sim walks them** (`fix9-walls-render-gaps.test.js`): each stretch is cut at the edge
  of every raised gate's opening (gHalf, the sim's `gateHalf`), so curtain and palisade stakes run right up to it on
  both sides and never into it (no hole beside a bastion, no stake in a passage, also when no station falls in an
  opening); an unraised gate's stretches are open from its stations on, as in the sim. Open breaches
  (`ringInput(b, roads)`: the sim's `gateAngles` and `openBreaches`, and the signature `syncCustom` rebuilds on) take
  the wall at their stations to the ground and ramp up either side like the sim's `ha/hb`, with low rubble (< `LOW`) in
  the gap. A ruin keeps hash-chosen broken tower stumps (no tops, lower than the tower) where it stands at the station
  and both neighbours. Round the ring the curtain is ≥ `LOW` high exactly where `standsAt` is true.
- **Beings on bridges** (`beings/decks.js`): one `deckLookup(game)` per game, shared by people and fauna, maps the raised
  stretches of every bridge deck (heights from `structures/roads.js deckProfile`, so they match the drawn deck) to 1 m
  cells; where the ground is under water and a deck is higher, walkers and beasts are drawn standing on the deck. It
  rebuilds at once when roads, world or sea level change and at most every 250 ms during a sculpting stroke.
- **The pit of Tartarus** (`fx/hazards_water.js`): its glow decal (`CHASM_DECAL_R` 0.6 r) and its smoke, cinders and
  crumbling chunks all start inside the lip crest (`CHASM_LIP_R` 0.58 r), so the raised lip reads as torn grey rock.
- **A volcano in the sea** (`fx/hazards_fire.js`): `dryRadius(F, x, z, maxR)` measures the land round the vent (8 rays, 8 m
  steps; 0 when the vent is wet). Decals drape on max(ground, sea), so the molten-rock decal is never wider than 0.92 of
  it and fades out under 6 m; while the vent is under the sea the eruption is a steam column with splashes and light ash
  (no fountains, fireballs, bombs or lava), and a young island steams where it meets the water. Neither the eruption's end
  nor a lava flow ending in the sea leaves a scorch on the water (a flow steams instead). The cast itself (`fx/casts.js`)
  splashes and throws a burst of white steam on water, and a dust burst only on land.
- **The sea outside the world** (`water/material.js wSeaBed`): the one place the water reads the field; outside the
  world (beyond the rim texel centres) the sea bed is kept at least `WATER_RIM_DEPTH` (12 m) under the sea, so land on the rim of an
  older save never opens a strip without water to the horizon.
- **Terrain LOD on steep coasts** (`terrain/chunks.js selectLod(cam, detail, sea)`): the water and the shading read the
  full-resolution field, so a coarse mesh of a cliff rising out of the sea drew land where they say sea; a chunk whose
  steepest rise (`ch.steep`) is over 1.1 and that crosses the sea level keeps one finer level, like a chunk with > 150 m
  of relief.
- **Minimap volcanic rock** (`ui/hud/minimap.js`): `volcanoMask(world, out)` marks the cells of the volcanoes in
  `world.volcanoes` (1 out to 1.05 of the cone radius, fading to 0 by 1.25), and `basaltShare(e, f, v)` paints the
  barren ground (fertility ~0) above the beach there dark basalt instead of dry ochre, with `hillShade(dx, dz, 1.15)` so
  its lit flank does not wash to cream. Away from a volcano the map is painted exactly as before (natural barren
  highlands stay ochre fading into grey rock); the first fix tinted every steep or barren cell and recoloured 13% of the
  land with no volcano at all.
- **The god avatar's levels** (`godAvatar.js` `LOD`): per quality tier a FAR sculpt (built first; the god shows as soon as it
  is done) and a NEAR one (sculpted on demand), drawn once the figure stands taller than `NEAR_FRAC` 0.55 of the view and
  `NEAR_PX` 520 device pixels (dropped again below 80% of both); `info().level` (0 FAR, 1 NEAR) and `info().triangles`;
  `forceLevel(i|null)` pins a level for look checks. Its materials are single-pass (plus the depth pre-pass that keeps the
  translucent figure from showing its own insides).
- **Where the framed god stands** (`godAvatar.js` `framedPlacement`, pure and unit-tested): feet on the ground where the
  ray through (`FRAME.X`, `FRAME.FOOT`) meets it, stature bringing the head to `FRAME.TOP`; a high camera brings the
  full-height god nearer along the head ray, but never nearer than the depth at which its full height just fills the
  corner (feet depth / wanted stature). A shallow look from high up (camera lower over the land than the god is tall)
  keeps the full-height god on the feet ray instead: it used to stand on the lens, and the view then looked out through
  its translucent robe (the pale "patches" over land or sea while a power was armed).
- **The god's-eye view** (`godAvatar.js` `EYE_CLEAR`): with the camera in the head the figure melts away within
  `EYE_CLEAR.START`–`END` (300–420 m × stature) of view depth, past the whole reach of its arm (hand ≤ ≈ 270 m from the
  eye), and is not drawn at all once the camera sits in the head. The casting arm is still held out along the gaze (bolts
  leave its hand at the lower right of the view), but the arm itself no longer lies over a quarter of the frame as a
  flat translucent sheet (the pinkish-white patch over the bay with Raise Land held, the pale-blue shapes with
  Thunderbolt armed).
- **Far tree crowns** (`vegetation/treeModels.js buildFarCrown`, `trees.js`): beyond `crownStart` each tree is a 24-triangle
  crown — a solid, lumpy, vertex-shaded cap (part flag 0.5), a skirt of 7 leaf-card quads whose outer edge sits on the
  leaf atlas tile border (so the rim breaks into leaf tips, alpha-tested), and a trunk spike that reaches below the
  ground. Shadow maps keep the 12-triangle `buildFarShadow` crown (`far3.shadow`, a second InstancedMesh on the same
  instances). At `low` the crown is 18 triangles (`FAR_CROWN_SEG_LOW` 5 leaf quads, rim radii alternated so it never reads
  as a regular polygon) and far crowns thin with distance (`trees.js` `CROWN_THIN.low` [650 m, 1600 m, keep 0.5]: the
  same per-tree hash as the far thinning drops trees smoothly, each kept crown grows by `crownGrow` (1/√share, ≤ 1.4) so
  the canopy cover holds, and a dropped tree shrinks away over `CROWN_FADE` instead of popping). The `low` frame's peak
  came from its far shadow cascade (refreshed every third frame): there the material pools' animated casting parts
  (crops, sails, flags) no longer cast (`structures.js` → `instancing.js gatePoolShadows`, the walls' rule). Perf
  scenario (Age 4, seed 7, avg / max per frame) at `low`: city 173 calls / 443 k (449 k) triangles, divine view at
  1400 m 179 / 416 k (422 k), 2600 m 167 / 405 k (411 k); a forest world (drymioi, seed 3) peaks at 438 k; `medium`
  unchanged: 254 / 1.01 M (1.06 M), 262 / 1.07 M (1.11 M), 247 / 1.02 M (1.08 M).
- **Drawn weather in real time** (`render/easing.js`): the engine's drawn weather (`easeWeather`) and `weatherfx.js`'s
  rain/snow/cloud levels ease with `easeDt(rdt, game.realDt)` — the real frame time capped at `EASE_MAX_DT` 2 s — not the
  0.1 s-clamped render dt, so at a few fps the sky and rain keep up with the sim instead of trailing it by tens of
  seconds (particle motion still uses the clamped dt). Below 4 fps the sim itself runs slower than real time
  (`core/loop.js` caps a frame at 0.25 s), and the drawn weather follows the sim.
- **Fires** (`structures/kit.js` `k.flame(x, y, z, size, kind)`, `FLAME` HEARTH 0 · BRAZIER 1 · TORCH 2): a model records
  flame points instead of modelling cone flames (the Great Hearth campfire, braziers, torches in figures' hands, the
  watchtower's signal fire, the lighthouse lamp); the built model carries them as `fires`. `structures.fires(out, max, cx,
  cy, cz, reach)` gives the world flames of standing buildings (`[x, y, z, size, kind, seed]`, nearest kept).
  `fx/hearths.js` draws them all in one instanced additive mesh `fx-hearths` (10 triangles a flame: main tongue, two side
  licks, a white-hot core and a halo; camera-facing, wind-bent, fBm noise flicker, deep red → orange → yellow → white),
  throws embers (and smoke from the hearth) and by night adds a flickering warm light from the shared fx light pool
  (`firelight(kind, size)`; none at `low`) and, for hearths, a `STYLE.LIGHT` ground pool (the only night glow at `low`).
  The campfire's logs and stones carry a glowing ember bed and log ends. Pools only for hearths in view within
  `POOL_REACH` (full to 420 m, gone at 620 m). The flame's gain is divided by the night exposure (`flameGain`) and the
  grade's moonlight colour drain gives way above a luminance of ~0.2-0.5 (`post.js`), so a fire at night stays orange
  with a yellow-white heart instead of burning out pale peach. Flames and decals draw in one pass
  (`forceSinglePass`, not three.js's back-then-front pair for a transparent double-sided material). Cost per frame:
  1 call for every flame (10 triangles each), + 1 call / 1.5 k triangles per hearth pool at night (≤ `MAX_POOLS` 3).
- **Night light pools** (`fx/decals.js` `STYLE.LIGHT`, `MULTIPLY_STYLES`): blended out = dst · (1 + rgb), a Gaussian pool
  tapered to exactly 0 at the rim (`lightPoolFalloff`), so it brightens and tints the ground it lies on instead of
  painting a disc over it. Blessings use it for their glow (`fx/hazards_spirit.js`): by night it shrinks to a hearth
  (`blessGlowRadius`, 18–48 m), its gain rises as the ground darkens (`blessGlowGain`: 2.2 ga by day, a warm wash on
  sunlit ground; 5.5 ga at night) and the blessing's point lights dim (`blessLightScale`).
- **The great wave** (`fx/meshes.js` `waveSurface`, pure): one water level per row (the surface under its centre line;
  banks higher than that hide the body through the depth test instead of lifting vertices into spikes), a tongue in
  plan (the flanks close on an ellipse), a dome across, rows packed on the crest (`waveRowV`), smooth grid normals and a
  noise-eroded foam rim. Drawn height `waveDrawHeight` ≤ 0.6 × half-width (Trident Strike's narrow surge is a swell, not a
  wall); spray / churn / foam size `waveSpraySize` is capped, `P.SPRAY` is a ground puff (it swells up from the surface),
  and the splashes at the strike and where the crest lands are sized to a crest, not to the wave's whole reach.
  A narrow surge (`waveNarrow(hw)`: 1 up to 60 m half-width, 0 from 120 m; Trident Strike's is ≈ 45 m) is water with a
  foam lip, not a white drum: drawn at most 0.5 × half-width tall, its front runs out twice as far (≈ 25° face), its
  cross-section meets the ground at a slant, its foam terms are thin bands, and ripple normals, swirls of colour and sky
  light show on the body. Its landing splash and the foam it leaves are smaller, the strike's own dust burst is lighter,
  and the blow is staged once (`fx/casts.js`): the sim's `'trident'` impact (sent before the trench is cut, so its
  height tells land from sea) splashes only a strike on the sea, and the `'quake'` impact of the quake it starts (same
  place, same moment) throws no burst of its own. Through the default impact the two threw reach-sized spray and dust
  puffs 50–70 m across that hid the struck hearth under one pale cloud, and the cast splashed every land strike because
  the flooded trench made the struck place wet. The hearth now shows through within moments. The Tidal Wave (140 m)
  keeps its breaking wall.
- **Crowds** (`beings/people.js`): four levels — near (full rig), mid (one-piece limbs; a lighter mid geometry at `low`), far
  (body + head) and dot (the far figure at half its triangles, for crowds a few pixels tall); `people.stats` /
  `fauna.stats` `{total, near, mid?, far, dot, culled, ms}`. Fauna have a distant silhouette (a fifth of the far one). Only
  near and mid figures cast shadows, and only into cascades fine enough to show them (their `engine.shadowCullers`).
- **Animal forms** (`beings/forms.js`, `formQuad.js`, `formBird.js`, `formSwim.js`, `rig.js`): one `Rig` per form, with
  no additive shell. Every material is a per-rig clone (`fxMaterial`; `userData.eooForm`) whose shader carries the rim
  aura (fresnel, dimmed at night, `uAuraBoost` while acting), the appear/leave dissolve (`uReveal` over a bind-pose
  gradient plus noise, with a glowing edge and the same discard in a custom depth material so the shadow dissolves
  too) and the change flash, both in the god's hue made vivid (gold for a colourless aura; never plain white,
  which read as plaster). Optional sheen, clearcoat or iridescence per surface. `kit.setRevealing(false)` drops the
  dissolve define once the form is whole. The hero mesh is tiered by `heroTier(engine)` (low 0, medium 1, high/ultra 2;
  `HERO_SEG` in `quadBuild.js`), and `forms.js` rebuilds the form in place on `'engine:quality'`. The quadruped hero is
  one continuous skinned body: the legs are one loft each, blended into the trunk; the head is two sheets split at
  the lip line (upper on `head`, lower on `jaw`) with a mouth bag; normals are welded across the seams. Fauna
  (`skinned` off or detail < 2) take the old path unchanged. Birds append two fold bones (`FOLD0`) for the
  folded-wing shell that shrinks away as the wings open. Bone names and slot order are unchanged.
- **Creatures** (`creatures.js`): the largest on screen are drawn in full; far ones in one merged material without shadows,
  and those under `COARSE_PX` (60 px; every far creature at `low`) swap to a coarser sculpt of the same rig.
  A **hero sculpt** (detail × `HERO_K`, built in idle time, at most `HERO_MAX` triangles per tier for the titan and the
  kraken) replaces the near geometry of the possessed body, the titan, and the nearest creature over `HERO_PX`
  (360 px); same bones, slots and materials (`sameRig`), so the swap is geometry only. Creature material kinds add
  `lava` (`creatures/materials.js lavaPatch`: emissive from the vertex heat, flowing with the shared `lavaTime`; far
  draws fold it like `glow`); opt-in flags `envSpec` (damps the environment specular: `Scene.environment` ignores
  `envMapIntensity`), `rim` and `warm` (a rim fading at night via `creatureNight`, a wrapped warm shadow side).
  `RigBuilder` opt-ins: `sizeSeg` (more segments for big tubes and balls) and the `plates()` options `grid`,
  `smoothTop`, `dome`, `merge`, `gapFn`, `edgeSlot`, `uvJitter` (the Titan's smooth rock slabs over its magma body);
  the default `plates()` output is byte-identical (golden test in `art-creatures-titan`).
  A cycle whose rate changes (the wing beat of the fliers quickens in a climb) is integrated per pose from `A.dt`
  (`creatures/anim.js cyclePh(A, key, hz)`, the phase kept on `A`), never drawn as `sin(A.t × rate(…))`: that jumped
  by `A.t × Δrate` beats whenever the rate moved (fix 9: pegasus, gryphon, dragon, harpy, phoenix).

### 9.5 UI wiring
- **ui-core** owns `src/core/settings.js|save.js|input.js|worldId.js|embed.js`, `src/game/*`, `src/ui/ui.js`, `src/ui/styles.css`
  (design tokens `--eoo-*` are fixed), `src/ui/menus/`, `src/ui/services/`.
- **hud** owns `src/ui/hud/**` and `src/ui/icons.js`. `ui.js` calls `createHud(game, ui)`. Panels it registers:
  `god`, `civ`, `codex`, `build` (Divine Plans, key B), `council` (key K); `map` and `prayers` are HUD widgets, as is
  the placing strip (what is in hand, Ordain / Raise, why it cannot stand there). The building inspector carries the
  god's buttons: Demolish / Spare it, Upgrade now, Prioritise repair, Bless, and what an unfinished site still needs.
- **story** owns `src/ui/story/**`; it plugs in with `ui.registerPanel('chronicle', …)` / `ui.screens` / `ui.modal`.
- **audio** owns `src/audio/**`.

### 9.6 Dev fixtures (`window.__fixtures`, `src/dev/fixtures.js`)
Schema-true entities pushed straight into state, independent of the sim systems — use them to look at your work:
`hamlet(x,z)`, `crowd(n,x,z,r)`, `showcaseBuildings(x,z,{variants})`, `showcaseWalls(x,z)`, `showcaseCreatures(x,z)`,
`showcaseFauna(x,z)`, `showcaseTrees(x,z)`, `form(type,x,z)`, `person/building/creature/fauna/hazard(...)`, `flatten(x,z,r)`.
Example: `node tools/shot.mjs --url "?autostart=1&seed=7&nohud=1" --eval "__fixtures.hamlet(0,200)" --eval "game.engine.cameraRig.flyTo({x:0,z:200,dist:120,pitch:0.4},0)" --frames 5 --out /tmp/…/a.png`

## 10. Saves

**Slots:** `'auto'` (autosave), `'quick'` (F5 / F9), and `1 … 6`. A record is `{meta, snap}`.
- `meta` (written by `Game.saveToSlot`): `{slot, name, savedAt, godId, level, civName, peopleId, age, year, day, pop,
  alive, ending, camera: {x, z, yaw, pitch, dist}|null, home, worldId}`. `home` is the numbered slot the run belongs to, so
  loading the autosave or quick save keeps saving to that slot. `worldId` (also `state.worldId` in the snapshot's `rest`,
  set by `Game.startNewRun`, never read by the simulation) names the world across all its saves, so the fate keeper
  (§7, `ui.menus.fate`) can seal every save of a fallen people; null for saves from before it (an import reads it from the snapshot).
  `src/core/worldId.js` holds the identity helpers (`runKey`, `worldIdOf`, `legacyWorldId`, `effectiveWorldId`, `hasFallen`,
  `metaFallen`, `continueChoice` for the title's Continue, `quickSaveElsewhere` for F9); the save store keeps the list of fallen world ids (`sealWorld(id)`, `isSealed(id)`, `sealedWorlds()`).
- `snap` (`Simulation.serialize()`): `{v: STATE_VERSION, world, rest}`. `world` holds the seed, `seaLevel`, `peak`,
  `isles`, `nodes`, the land's edit counters `heightVersion` / `treeVersion` (sculpted noise is seeded by
  `heightVersion`, so a loaded run must keep counting from the same number), the height and fertility cells that differ from `generateWorld(seed)` (`heightExact` /
  `fertilityExact`: base64 runs of exact float32 values, so a reloaded world is bit-identical; saves from before this
  hold quantised `heightDelta` / `fertilityDelta`, 1/50 m and 1/200, and still load), the packed trees and
  any extra world fields; `rest` is every other top-level state table (`time, civ, people, buildings, roads, boats,
  creatures, fauna, rivals, hazards, prayers, god, story, log, living, beasts, rngState, …`) as JSON. The god's hand in
  the city lives in `civ.will = {weights, leave, plans: [building id], roads: [road plan {id, ax, az, bx, bz, len,
  done, work, tier, wait, ids}], raisedDay, raisedN, grumbleDay, prideDay}` (absent until first used); building fields
  `data.ordained`, `data.raised`, `data.raze` (0..1 torn down), `data.repairFirst`; god roads carry `g: 1`. `±Infinity` is
  stored as `'__inf'` / `'__ninf'`. `load()` regenerates the world from the seed, applies the deltas, restores the RNG
  and emits `state:replaced {reason:'load'}`.
- **A save is a cache boundary.** After `serialize()` has taken its snapshot it calls every system's optional
  `onSave(sim)` hook, where a system drops its runtime caches (spatial grids, cached read-models, anything rebuilt on
  demand and never saved). The run that was saved then continues exactly as a copy loaded from the snapshot (which
  starts with no caches). A runtime cache must therefore be either rebuilt from state on demand with the same result
  whenever it is rebuilt, or dropped in `onSave`; anything that changes what the simulation decides (timers, queues,
  orders of iteration) belongs in state. (Living world: `living/util.js flushCtx`. Civ core: `onSave` drops `sim._civ` and
  rebuilds it exactly as a load does — walk grid and its job in flight, tree index, id indices, road routes, occupancy and
  fire crews; the id indices are only updated incrementally while they hold every entity, else rebuilt on demand.)
- **State written by the fix waves** (typedefs in `src/sim/state.js`): `civ.flags.plan` (the organic town plan
  `{v, rows, alleyU, alleyV, pu, pv}`, or a rigid one for towns from older saves), `readyDay` / `popNeed` (the patience
  gate of the next age), `treeBurn` ({tree id: burn-out time}), `noRoute` ([building id]), `sunkRoads` ({street key:
  height}); roads `alley` / `bridge` / `sunk` and keys `s…` (street pieces), `r<id>:<i>` (routes; `…p` the trodden paths
  of the Age of Stone); building `data.sunk` (wall lines); people `fallD` / `fallT` (a heave in progress), `lost` and `bv`
  (the way round by a bridge); hazard `chasm` `data.plan`; `living.deaths.held` / `heldStone` / `heldT` (a people held in
  other shapes); `god.renown`; creature `data.raze`, `data.unbound`, `data.stayUntil`, `data.departT`; story `run.killCasts`,
  `endingShade`, `endingHand`, `align0`, `pathT`, `interlude {n, last, pop}`, `lastWordT`.
- Storage backends, tried in order for every operation: IndexedDB (database `eoo-saves`, stores `meta` and `snap`),
  localStorage (`eoo.save.<slot>.meta` / `.snap`; the snapshot is packed by `packText` in `core/save.js`, LZW over
  UTF-8 at 15 bits a character, about a fifth of the JSON, so eight late-game saves fit; unpacked records from before
  still read), memory (the player is warned, and told when the cause is full storage). A write that fails on one backend
  falls through to the next and never deletes the older copy.
- Before a load replaces the world, `core/loop.js isSnapshotLoadable(snap, STATE_VERSION)` rejects damaged snapshots
  and snapshots from a newer version (`lastLoadError.reason` `'damaged'` / `'newer'`), and `Game.loadFromSlot` refuses
  a living save of a world on the fallen-world list (`'fallen'`); a load that throws half-way puts the old world back.
- Export file (Save/Load menu): `eyes-of-olympus-<god>-<city>-year-<n>.json` =
  `{format: 'eyes-of-olympus-save', version: 1, exportedAt, meta, snap}`; import first checks the snapshot with
  `isSnapshotLoadable` (a newer-version or damaged file is refused with its own sentence and takes no slot; so is a
  file holding a fallen people from before their fall, by its world id or, without one, its legacy id), fills the
  slot card's facts from the snapshot itself, and writes it to the given or first free numbered slot.

## Embedding and the itch.io build

The game runs inside other pages' iframes (itch.io, a claude.ai artifact). `src/core/embed.js` (installed first in
`main.js`) lets a wheel turn or a page-scrolling key through only where a box of the game can still scroll that way,
so nothing scrolls the page around the frame; `overscroll-behavior` on the page and on every box of `#ui-root` stops a
panel that reaches its end from passing the scroll on. The world view's own wheel zoom (`core/input.js`) is unchanged.
`tools/package-itch.mjs` (`npm run package:itch`) writes the upload, `release/eyes-of-olympus-html5.zip`, after
checking itch.io's rules; `tools/check-itch.mjs` (`npm run check:itch`) plays that ZIP in an itch-like cross-site
iframe. Unit tests: `embed-guard`, `itch-package`. Upload steps and page settings: `docs/ITCH.md`.
