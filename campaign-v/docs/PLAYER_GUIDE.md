# Eyes of Olympus: Player Guide

You are a god of ancient Greece, as tall as the mountains, watching a small people try to live. They gather, build,
pray, quarrel and grow on their own, from hide shelters to a magical capital of crystal and light. You can help
them, test them, ignore them or end them. Nothing you do has a cost, a cooldown or a charge, and there is no wrong
way to play: keeping a people alive through the six ages is a victory, and so is ending them on purpose.

This guide covers everything from the first click to the last ending. The tables are generated from the game's own
data, so names and numbers match what you see in play. Key names are the defaults; you can change any of them in
**Settings → Controls**, and the in-game How to Play screen always shows your current keys.

## Contents

1. [Getting started](#getting-started)
2. [The title menu and saving](#the-title-menu-and-saving)
3. [Choosing a god and a people](#choosing-a-god-and-a-people)
4. [Camera and controls](#camera-and-controls)
5. [A tour of the screen](#a-tour-of-the-screen)
6. [Your powers](#your-powers)
7. [Experience, levels and growth](#experience-levels-and-growth)
8. [Animal forms: walking among them](#animal-forms-walking-among-them)
9. [Creatures of legend](#creatures-of-legend)
10. [Weather](#weather)
11. [Reshaping the land](#reshaping-the-land)
12. [Divine Plans and the Council](#divine-plans-and-the-council)
13. [The six ages](#the-six-ages)
14. [Prayers and the life of the city](#prayers-and-the-life-of-the-city)
15. [The story, omens and choices](#the-story-omens-and-choices)
16. [The Titan](#the-titan)
17. [Endings](#endings)
18. [When a people falls](#when-a-people-falls)
19. [Settings and accessibility](#settings-and-accessibility)
20. [Performance](#performance)
21. [FAQ](#faq)

## Getting started

1. **Open `index.html`.** A double-click on the file is enough: there is nothing to install, no server and no
   internet connection. Use a recent desktop browser with WebGL 2 (Chrome, Edge, Firefox or Safari).
2. The page runs the prebuilt game in the `dist/` folder next to it (`dist/game.js` and `dist/game.css`).
   Keep `index.html` and `dist/` together if you copy the game somewhere. The `dist/` build is refreshed for
   every release, so a fresh copy of the release folder is always complete.
3. Sound starts after your first click or key press (browsers do not let a page make sound before that; a gamepad
   button counts too).
4. Choose **New God**, pick a god, a people and (if you like) a world seed, and the world rises.

The game never touches the network. Everything you see and hear is made by the game's own code while it runs.

## The title menu and saving

The title screen floats over a living world. Its buttons:

| Button | What it does |
|---|---|
| **Continue** | Loads your most recent save (shown with its god, city, age and year). Only appears once a save exists. |
| **New God** | Starts a new run in three steps: the god, the people, the world (see below). |
| **Load** | Opens the save slots. Only appears once a save exists. |
| **Settings** | Graphics, audio, controls, accessibility and gameplay options. |
| **How to Play** | The core ideas in brief, and every control with your current keys. |
| **Credits** | Who made what. The only third-party code is three.js (MIT licence). |

In play, `Esc` (when nothing else is open) brings up the **pause menu**: Resume, Save, Load, Settings,
How to Play and Exit to Title. Time stops while it is open.

### The 8 save slots

There are 8 slots: **Autosave**, **Quick save**, **Slot 1**, **Slot 2**, **Slot 3**, **Slot 4**, **Slot 5** and **Slot 6**.

| Slot | How it is filled |
|---|---|
| **Autosave** | Written every 3 real minutes of play, when you exit to the title, and (as a last attempt) when the page is closed, as long as **Settings → Gameplay → Autosave** is on (it is by default). |
| **Quick save** | `F5` saves here in a moment; `F9` loads it back (you are asked first if that would throw away unsaved progress). |
| **Slot 1** to **Slot 6** | Your own slots. Each new run is kept in the numbered slot you pick when you found the world (the first free one is chosen for you); the autosave also writes to it. Use **Save** in the pause menu to keep a copy in any slot. |

Each slot card shows the god and level, the city, the people, the age, the year, the number of souls and their
fate. From the Save/Load screen you can also **Export** a slot to a `.json` file in your downloads and **Import** a
file back (into a chosen slot, or the first free one), on this computer or another. Overwriting or deleting a slot
always asks first.

Saves live inside your browser (IndexedDB, falling back to localStorage). If the browser refuses both, for example in
some private windows, the game keeps the save in memory for this session only and tells you so: export it before you
close the tab. Saves belong to the browser you play in; use Export and Import to move them.

## Choosing a god and a people

**New God** has three steps: *Who are you?* (the god), *Whom will you watch over?* (the people) and *Where does it
begin?* (the world seed and the save slot). The seed is optional: any word or number will do, the same seed always
raises the same land, and **Cast lots** rolls a random one.

### The twelve gods

Every god can learn every power except the other gods' signatures. What differs is the **signature power** (known
from the first moment and only theirs), the **sacred animal** (the one form known from the start), the **domains**
in which their experience comes faster (the multiplier applies to experience earned with powers of that domain),
and the ten powers on their starting hotbar.

| God | Faster experience in | Signature power | Sacred animal | Starting hotbar (keys 1 to 0) |
|---|---|---|---|---|
| **Zeus**, Cloud-Gatherer, King of Heaven | Sky ×1.5 | Keraunos, the Master Bolt | Eagle | Thunderbolt · Gentle Rain · Clear Skies · Keraunos, the Master Bolt · Healing Light · Bountiful Harvest · Raise Land · Sink Land · Kindle Flame · Gift of Herds |
| **Hera**, Queen of the Gods | Life ×1.3, Form ×1.3 | The Queen’s Decree | Peacock | Healing Light · Bountiful Harvest · The Queen’s Decree · Gentle Rain · Clear Skies · Thunderbolt · Raise Land · Sink Land · Kindle Flame · Gift of Herds |
| **Poseidon**, Earth-Shaker, Lord of the Deep | Sea ×1.5, Earth ×1.2 | Trident Strike | Horse | Raise Land · Sink Land · Level Ground · Trident Strike · Gentle Rain · Clear Skies · Thunderbolt · Healing Light · Bountiful Harvest · Gift of Herds |
| **Demeter**, Bringer of Seasons | Life ×1.5, Earth ×1.2 | Turn of the Seasons | Serpent | Bountiful Harvest · Healing Light · Gentle Rain · Turn of the Seasons · Clear Skies · Raise Land · Sink Land · Level Ground · Gift of Herds · Thunderbolt |
| **Athena**, Grey-Eyed, Shield of Cities | Form ×1.4, Life ×1.2 | The Aegis | Owl | Healing Light · The Aegis · Bountiful Harvest · Thunderbolt · Gentle Rain · Clear Skies · Raise Land · Sink Land · Level Ground · Gift of Herds |
| **Apollo**, Far-Shooter, Lord of Light | Life ×1.3, Fire ×1.3 | Chariot of the Sun | Raven | Healing Light · Chariot of the Sun · Kindle Flame · Bountiful Harvest · Clear Skies · Gentle Rain · Thunderbolt · Raise Land · Sink Land · Gift of Herds |
| **Artemis**, Mistress of Beasts | Beasts ×1.5, Life ×1.1 | The Wild Hunt | Stag | Gift of Herds · The Wild Hunt · Healing Light · Thunderbolt · Gentle Rain · Clear Skies · Raise Land · Sink Land · Bountiful Harvest · Kindle Flame |
| **Ares**, Bane of Mortals | Fire ×1.3, Underworld ×1.3 | Sown Men | Boar | Kindle Flame · Thunderbolt · Sown Men · Healing Light · Bountiful Harvest · Gentle Rain · Clear Skies · Raise Land · Sink Land · Gift of Herds |
| **Aphrodite**, Foam-Born | Life ×1.4, Sea ×1.2 | Charis | Swan | Healing Light · Bountiful Harvest · Charis · Gentle Rain · Clear Skies · Thunderbolt · Raise Land · Sink Land · Kindle Flame · Gift of Herds |
| **Hephaestus**, The Lame Smith | Fire ×1.5, Earth ×1.2 | Masterwork | Bull | Kindle Flame · Masterwork · Raise Land · Sink Land · Level Ground · Healing Light · Bountiful Harvest · Thunderbolt · Gentle Rain · Clear Skies |
| **Hermes**, Wayfinder, Thief of Cattle | Form ×1.4, Beasts ×1.2 | Winged Sandals | Wolf | Gift of Herds · Winged Sandals · Healing Light · Bountiful Harvest · Thunderbolt · Gentle Rain · Clear Skies · Raise Land · Sink Land · Kindle Flame |
| **Hades**, The Unseen, Host of Many | Underworld ×1.5, Earth ×1.2 | Gates of the Underworld | Lion | Thunderbolt · Gates of the Underworld · Kindle Flame · Healing Light · Bountiful Harvest · Raise Land · Sink Land · Level Ground · Gentle Rain · Clear Skies |

The signature powers in full:

| God | Signature | Aim | Reach | Feeds | What it does |
|---|---|---|---|---|---|
| Zeus | **Keraunos, the Master Bolt** | a place | 70 m | Wrath | The bolt that ended the Titans. A crater where a hill was: everyone in the ring is slain, and a young village struck by it will not survive. |
| Hera | **The Queen’s Decree** | the whole land | — | Grace | Every quarrel ends, every oath binds, every hearth is blessed. Hubris is forgotten. |
| Poseidon | **Trident Strike** | a place | 90 m | Wrath | Strike the ground: it quakes where you strike, the earth splits from the nearest shore to that place, and the sea comes hunting along the wound. Deadly to anyone on the wound or near the strike: aimed at a young village, it drowns half of it at a stroke. |
| Demeter | **Turn of the Seasons** | the whole land | — | Wonder | Command the season itself: endless spring for the grateful — or winter without end. Choose the season to hold, or release the year to turn again; cast with no season chosen and the wheel turns one step. |
| Athena | **The Aegis** | a place | 260 m | Grace | A shining dome over the city. Nothing — beast, army, fire or other gods’ whim — may harm what lies within. |
| Apollo | **Chariot of the Sun** | a place | 120 m | Wonder | Bring the sun low over one place: at your word it heals and ripens, or it burns. Also drives night into day. |
| Artemis | **The Wild Hunt** | a place | 180 m | Wrath | A spectral hunt sweeps the land with hounds and silver arrows. Monsters, raiders and the impious are its quarry. |
| Ares | **Sown Men** | a place | 40 m | Wrath | Sow dragon’s teeth: armed warriors climb out of the furrow and fight for whoever you favour. |
| Aphrodite | **Charis** | a place | 220 m | Grace | All beneath your hand are overcome with love. Weapons drop, feuds end, war-bands lay down their spears and go home, and the next spring is full of births. |
| Hephaestus | **Masterwork** | a place | 140 m | Wonder | Every building in reach is finished, repaired and raised to the finest form its age knows — and a bronze sentinel is left on guard. |
| Hermes | **Winged Sandals** | the whole land | — | Grace | For a season every mortal moves and works as if the wind carried them; trade brings riches from nowhere. |
| Hades | **Gates of the Underworld** | a place | 110 m | Wonder | Open the way below. The dead walk out as your host — or the living are called down. |

### The four peoples

Every people begins with hide shelters around a single fire. Their homeland and nature shape the early game.

| People | Homeland | Nature | About them |
|---|---|---|---|
| **Aithrioi**, The Sky-Watchers | High stone terraces. They make their first hearth on high ground. Stone lies close to hand and the sky is near; good soil is a walk away. | +35% Learning, +20% Quarrying, −10% Births | Hill-folk who count the stars from high stone terraces. Quick to learn, slow to multiply. |
| **Thalassioi**, Children of the Tide | A sheltered shore. They make their first hearth beside the sea. Nets and rafts come early; so do storms, and whatever the tide brings. | +50% Fishing, +30% Travel and trade, +10% Woodcutting | Fishers and wanderers of the shoreline. The sea feeds them, and the sea may take them. |
| **Drymioi**, Folk of the Deep Wood | The deep oak wood. They make their first hearth under old trees. Timber and game are plentiful; open fields must be won from the wood. | +40% Woodcutting, +40% Hunting, +15% Health | Hunters and woodwrights under old oaks. Hardy and wary, close to beasts and spirits. |
| **Pedioi**, People of the Golden Plain | The broad river plain. They make their first hearth on open farmland by the river. Easy to feed, easy to reach, and hard to defend. | +40% Farming, +25% Births, −10% Learning | Farmers of the broad river plain. Many hands, full granaries, and a great deal to lose. |

## Camera and controls

### Mouse

| Mouse | What it does |
|---|---|
| Left click | Use the armed power, place the building or road in hand, or select a mortal, creature, beast or building |
| Hold left button | Keep a flowing power going (raise land, grow forest, sunfire) |
| Right drag | Rotate and tilt the view; look around in animal form |
| Right click | Put the armed power or the building in hand away, or send a selected creature (ground: go there; enemy: attack) |
| Middle drag | Slide the view across the land |
| Mouse wheel | Zoom between the heavens and the rooftops |
| Alt + wheel | Turn the building in hand |

`Ctrl` + wheel turns the building in hand too. The wheel zooms toward the point under the cursor. **Settings → Controls** has *Invert zoom*, *Camera speed* and
*Pan at screen edges* (off by default).

### Keyboard

Every action has room for two keys. Some keys mean one thing in the sky and another in an animal body; the third
column says where a key applies when it matters.

**Camera & movement**

| Action | Keys | Where |
|---|---|---|
| Pan forward / Move forward | `W` or `↑` |  |
| Pan back / Move back | `S` or `↓` |  |
| Pan left / Move left | `A` or `←` |  |
| Pan right / Move right | `D` or `→` |  |
| Rotate camera left | `Q` | in the sky |
| Rotate camera right | `E` | in the sky |
| Zoom in | `Page Up` |  |
| Zoom out | `Page Down` |  |
| God’s-eye view | `V` | in the sky |

**Powers**

| Action | Keys | Where |
|---|---|---|
| Hotbar powers 1 to 10 | `1` `2` `3` `4` `5` `6` `7` `8` `9` `0` (or the number pad) |  |
| Power codex | `Tab` |  |
| Smaller brush | `[` |  |
| Larger brush | `]` |  |
| Cancel power / close / pause menu | `Esc` |  |

**Animal form**

| Action | Keys | Where |
|---|---|---|
| Descend as an animal / Ascend | `F` |  |
| Sprint | `Shift` or `Right Shift` | in an animal body |
| Climb / flap / jump | `Space` | in an animal body |
| Dive / move down | `Ctrl` or `X` | in an animal body |
| Form action | `E` | in an animal body |

**Panels**

| Action | Keys | Where |
|---|---|---|
| God panel | `G` |  |
| Civilization panel | `C` |  |
| Chronicle | `J` |  |
| Map | `M` |  |
| Prayers | `P` |  |
| Hide / show the HUD | `H` |  |

**Building & council**

| Action | Keys | Where |
|---|---|---|
| Divine Plans (build) | `B` | in the sky |
| Council | `K` |  |
| Turn the building being placed | `R` | in the sky |
| Hold: raise by divine will instead of ordaining | `Shift` or `Right Shift` | in the sky |

**Time & saving**

| Action | Keys | Where |
|---|---|---|
| Pause / resume time | `Space` | in the sky |
| Slower | `,` or `−` |  |
| Faster | `.` or `=` |  |
| Quick save | `F5` |  |
| Quick load | `F9` |  |

`Space` pauses time while you are in the sky and climbs, flaps or jumps in a body. `Shift` held
raises a building by divine will while you place one, and sprints in a body. In the sky `E` turns the camera; in a
body it is the animal's own act.

With a power armed, `Esc` puts it away. With nothing armed, it closes, in order: the building or road in your hand
(the first end of a road, then the tool), the enlarged map, open panels, your selection, and finally opens the pause
menu.

### Gamepad

A standard gamepad works on its own, menus included (d-pad or left stick to move, `A` to choose, `B` to go back).
The **left stick** pans the view (or moves your animal), the **right stick** turns and tilts, and the **triggers**
(`LT`/`RT`) zoom; these keep their roles. While the pad is in use, a reticle marks the centre of the view: that is
where powers land and what `A` selects. The buttons, by default:

| Button | Action |
|---|---|
| `A` | Cast / select (in a body: climb, flap, jump) |
| `B` | Cancel / back (in a body: dive) |
| `X` | Order the selected creature (in a body: form action) |
| `Y` | Descend as an animal / Ascend |
| `LB` | Previous power |
| `RB` | Next power |
| `Back` | Power codex |
| `Start` | Pause / resume time |
| `Left stick` (press) | Sprint |
| `Right stick` (press) | God’s-eye view (in a body: cast the armed power) |
| `D-pad up` | Faster |
| `D-pad down` | Slower |
| `D-pad left` | Smaller brush |
| `D-pad right` | Larger brush |

With a building in hand, `A` places it, `X` switches between ordaining and raising, the d-pad left and right turn it
and `B` puts it away. Every button except the triggers can be rebound in **Settings → Controls → Gamepad**; the
Divine Plans, Council, map, prayers and other panels can be given any free button there.

## A tour of the screen

`H` hides the whole interface and brings it back, for when you only want to watch. Hover over
almost anything for a tooltip.

**Top bar, left: the city and its age.** The city's name and an age medal with its numeral. The bar under it fills
toward the next age; hover to see the checklist of what the next age asks for, and click to open the Civilization
panel.

**Top bar, middle: stores and mood.** The seven stores (Food, Wood, Stone, Metal, Marble, Knowledge, Aether) with an arrow
showing whether each is rising or falling, then the people and their housing. Hover a store for its daily change;
the food tooltip warns when the stores are full (more food spoils) or nearly empty. Below are five meters, each out
of 100:

| Meter | What it tells you |
|---|---|
| **Devotion** | How deeply your people believe in you. Devout mortals pray, build shrines and temples, and take heart from your signs. It fades when you are silent. |
| **Dread** | How much your people fear you. The fearful obey and flee your wrath, but work badly, sicken and may abandon the city. |
| **Hubris** | The pride of a people who think they no longer need a god. It grows with wealth and wonders, saps devotion, and invites disaster. |
| **Joy** | Contentment of the city: food, homes, festivals and safety. Happy people have children and work with a will. |
| **Health** | Freedom from hunger, wounds and plague. Low health means sickness spreads and the old and young die. |

**Top bar, right: time and panels.** A dial for the time of day, the date (Divine Year and season) and the weather
(hover for temperature, wind, cloud, drought and snow, and whether this weather is your doing). Then the pause button,
the speeds 1×, 2×, 4×, 8×, 16×, and buttons for the panels:
God (`G`), Civilization (`C`), Codex (`Tab`), Divine Plans (`B`), Council (`K`), Chronicle (`J`), Prayers (`P`), Map (`M`), and the Menu.

A day lasts 120 seconds at 1× (two real minutes); there are 2 days to a season and 8 days
to a year (Spring, Summer, Autumn, Winter). This is your own count of years: mortals keep theirs, and a long mortal life
spans some twenty of yours.

**Left column.** The **inspect panel** for whatever you have selected (a mortal, a building, a creature, an animal or
a rival town), with a button to follow it with the camera, and below it the **event feed**: what the world is doing.
Click an entry that has a place to fly there.

**Right column.** The **minimap** (click or drag on it to move the view; `M` enlarges it), the **prayers** list and
the **creature list** (every creature of legend abroad, yours first; click a row to select it and fly to it). On the
map, markers differ by shape as well as colour: guard ▲, roam ●, ravage ◆, prayer ✦, rival town ◇.

**Bottom left: the god plate.** Your god, level and the three experience tracks. Click it, or press `G`, for the
God panel (see [Experience, levels and growth](#experience-levels-and-growth)).

**Bottom centre: the hotbar.** Ten power slots (`1` to `0`), the **Descend** button with its form picker, and the
**Codex** button. Drag powers from the codex onto the bar to arrange it. When a power is armed, a **context strip**
appears above the bar: the brush size for flowing powers, the stance for summons, the shape or variant for powers
that have one, and a button to put the power away.

**Panels.** The **Codex** (`Tab`) lists every power by domain, searchable, plus the bestiary of creatures; click a
power to arm it, drag it onto the hotbar, or use its **+** button to put it in a slot. The **Civilization** panel (`C`) is the people at a glance: the road through the six ages, what
they have built, what they do all day, and their neighbours. The **Chronicle** (`J`) holds the story so far.
**Divine Plans** (`B`) and the **Council** (`K`) are described [below](#divine-plans-and-the-council).

**Floating feedback.** Experience numbers rise from your deeds; level-ups, new powers and new forms get a banner;
occasional tips appear in a small box (they can be switched off); story narration appears as cards at the bottom
centre and age title cards announce each new age.

## Your powers

**There are no cooldowns, no mana, no charges and no waiting.** Every power you know can be used as often as you
like, whenever you like. Levels decide which powers you know; use and aspects decide how strong they are.

### Using a power

1. Arm it: press its hotbar key, click it on the hotbar, or click it in the codex (`Tab`).
2. Aim and use it. Powers come in three kinds of aim:
   - **A place**: click the land or sea. A ring shows the reach.
   - **One being**: click a mortal, creature or building (it falls back to the nearest within a few metres).
   - **The whole land**: these act the moment you choose them; there is nothing to aim.
3. Most powers act **once per click**. A few **flow while you hold** the button: Raise Land, Sink Land, Level Ground,
   Sacred Grove and Glare of Helios. `[` and `]` change the size of your hand for these (from ×0.4 to ×3).
   If holding is awkward, turn off **Settings → Accessibility → Hold to channel**: then one click starts the flow
   and another stops it.
4. Right click or `Esc` puts the power away.

Some powers ask one more question in the context strip before you use them:

| Power | Choices |
|---|---|
| Metamorphosis | **Beast**: Mortals in the circle become wandering beasts.<br>**Tree**: Mortals in the circle take root as trees.<br>**Stone**: Mortals in the circle turn to standing stones.<br>**Restore**: Give the transformed their own shapes back. |
| Gates of the Underworld | **Host**: The dead walk out and serve as your host.<br>**Harvest**: The living nearby are called down below. |
| Turn of the Seasons | **Spring**: Endless spring: mild days, swelling fields and many births.<br>**Summer**: High summer held fast: long light, quick hands, racing fields, and no rain unless you send it.<br>**Autumn**: A harvest month that does not end: every field comes ripe and the barns fill.<br>**Winter**: Winter without end: snow, dead fields, hunger and silence.<br>**Release**: Let the seasons turn again as they will. |
| Chariot of the Sun | **Heal**: The low sun heals and ripens.<br>**Burn**: The low sun scorches everything beneath it. |
| Veins of the Earth | **Stone**: Seed the ground with good building stone.<br>**Ore**: Seed the ground with veins of copper, tin and iron. Useful from the Age of Bronze.<br>**Marble**: Seed the ground with white marble. Useful from the Age of Marble.<br>**Crystal**: Seed the ground with aether crystal, which mages draw the upper air from. Useful from the Age of Wonders. |
| Every summon | The stance of the creature: **Guard**, **Roam** or **Ravage** (see [Creatures of legend](#creatures-of-legend)). |

Turn of the Seasons cast with no season chosen turns the wheel one step.

### The powers by domain

*Level* is the god level at which a power becomes known. *Reach* is the base radius; it grows with mastery and some
aspects. *Feeds* is the experience track the deed earns. Summoning powers are listed under
[Creatures of legend](#creatures-of-legend); signatures are listed with [the gods](#the-twelve-gods).

#### Sky

| Power | Level | Aim | Use | Reach | Feeds | What it does |
|---|---|---|---|---|---|---|
| **Thunderbolt** | 1 | a place | click | 12 m | Wrath | Hurl a bolt from heaven. Slays, shatters and sets alight. |
| **Gentle Rain** | 1 | the whole land | at once | — | Grace | Call rain over the whole land: crops drink, fires die, wells fill. |
| **Clear Skies** | 1 | the whole land | at once | — | Grace | Sweep the heavens clean. Ends storms, fog, snow and drought. |
| **Veil of Mist** | 3 | the whole land | at once | — | Wonder | Shroud the land in fog. War-bands lose their way and turn for home, even from the streets they were sacking; shepherds lose their flocks too. |
| **Tempest** | 4 | the whole land | at once | — | Wrath | A thunderstorm over the whole land: gales, floods of rain, and bolts that fall where they will. |
| **Bow of Iris** | 5 | a place | click | 120 m | Grace | Set a rainbow over a place: joy, fertility and devotion for all beneath it. |
| **Breath of Boreas** | 6 | the whole land | at once | — | Wrath | Winter out of season. Fields freeze, the hungry starve, the sea stills. |
| **Whirlwind** | 8 | a place | click | 30 m | Wrath | A funnel of wind that wanders, tearing up trees, roofs and mortals. |
| **Storm of Judgement** | 20 | a place | click | 220 m | Wrath | A hundred thunderbolts fall in one breath. Nothing beneath is left standing. |

#### Sea

| Power | Level | Aim | Use | Reach | Feeds | What it does |
|---|---|---|---|---|---|---|
| **Bounty of the Deep** | 2 | a place | click | 150 m | Grace | Shoals crowd the shore: fishers’ nets come up full, and near a city silver fish leap onto the beaches to feed the hungry. |
| **Sacred Spring** | 3 | a place | click | 60 m | Grace | Sweet water breaks from the rock. The land around greens; the sick who drink are eased. |
| **Great Wave** | 7 | a place | click | 140 m | Wrath | The sea rears up and rushes inland toward the place you choose. |
| **Maw of the Deep** | 9 | a place | click | 90 m | Wrath | A whirlpool opens in the sea. Ships, swimmers and sea-beasts are dragged under, and its surge batters the low shore, its houses and the folk upon it. |
| **Rising Tide** | 12 | the whole land | at once | — | Wrath | The sea climbs the land for a season, then withdraws. |
| **The Great Deluge** (ends the world) | 25 | the whole land | at once | — | Wrath | The sea rises and does not stop. Only the highest peaks will remember the world. |

#### Earth

| Power | Level | Aim | Use | Reach | Feeds | What it does |
|---|---|---|---|---|---|---|
| **Raise Land** | 1 | a place | hold | 40 m | Wonder | Hold to lift the earth: hills, ridges, causeways, new islands. |
| **Sink Land** | 1 | a place | hold | 40 m | Wonder | Hold to press the earth down: valleys, harbours, lakes, moats. |
| **Level Ground** | 1 | a place | hold | 40 m | Wonder | Hold to smooth the land flat — fine ground for mortals to build on. |
| **Fertile Earth** | 2 | a place | click | 90 m | Grace | Black soil, deep and rich, wherever you touch. |
| **Veins of the Earth** | 5 | a place | click | 20 m | Wonder | Seed the rock with stone, ore, marble — or, in a later age, crystal. |
| **Earthshaker** | 6 | a place | click | 160 m | Wrath | The ground heaves. Walls crack, towers fall, cliffs slide. |
| **Fallen Star** | 10 | a place | click | 70 m | Wrath | Pull a star from the sky. It leaves a crater — and star-metal for whoever survives. |
| **Forge of Typhon** | 15 | a place | click | 180 m | Wrath | A mountain of fire is born. Ash darkens the sun; lava runs to the sea. |

#### Life

| Power | Level | Aim | Use | Reach | Feeds | What it does |
|---|---|---|---|---|---|---|
| **Healing Light** | 1 | a place | click | 60 m | Grace | Mend wounds, cure sickness and lift fear from everyone it touches. |
| **Bountiful Harvest** | 1 | a place | click | 100 m | Grace | Fields ripen at once and stores fill with grain. |
| **Sacred Grove** | 2 | a place | hold | 50 m | Wonder | Hold to raise a forest from bare ground. |
| **Blessing of the Hearth** | 4 | a place | click | 90 m | Grace | Homes beneath your hand will soon be loud with children. |
| **Whisper of the Muse** | 5 | a place | click | 90 m | Grace | Scholars, crafters and poets are seized by ideas. |
| **Anoint a Hero** | 8 | one being | click | — | Wonder | Pour a spark of yourself into one mortal. They will do great deeds — in your name, or their own. |
| **Breath of Life** | 12 | a place | click | 70 m | Grace | Call the newly dead back to their bodies, and give back their own shape to mortals turned to stone, tree or beast. |
| **Golden Age** (ultimate) | 20 | the whole land | at once | — | Grace | For a year no sickness takes hold (save one you send yourself), no crop fails and every hand is skilled. |

#### Underworld

| Power | Level | Aim | Use | Reach | Feeds | What it does |
|---|---|---|---|---|---|---|
| **Dread of Phobos** | 2 | a place | click | 80 m | Wrath | Blind panic. Mortals and beasts flee the place you touch. |
| **Withering Curse** | 3 | a place | click | 100 m | Wrath | Crops blacken, trees die, the soil turns sour. Those caught in it waste and sicken, and many flee; the famine that follows does the killing. |
| **Miasma** | 4 | a place | click | 60 m | Wrath | A creeping sickness that passes from mortal to mortal. |
| **Touch of Thanatos** | 6 | a place | click | 18 m | Wrath | Quiet, certain death for every living thing in a small circle. |
| **Host of Shades** | 10 | a place | click | 40 m | Wrath | The unquiet dead rise and fall upon the living. |
| **Gate of Tartarus** (ultimate) | 22 | a place | click | 130 m | Wrath | The earth opens to the pit. Whatever stands there falls forever. |

#### Fire

| Power | Level | Aim | Use | Reach | Feeds | What it does |
|---|---|---|---|---|---|---|
| **Kindle Flame** | 1 | a place | click | 14 m | Wrath | Set forest, field or roof alight. Fire spreads as it pleases. Rain slows it; your own rain puts it out. |
| **Sacred Hearth** | 2 | a place | click | 100 m | Grace | Bless every hearth and forge nearby: warmth in winter, tireless craft. |
| **Divine Forge** | 3 | a place | click | 90 m | Wonder | Finish every building under construction in an instant and fill the stores with worked metal. |
| **Fury of War** | 5 | a place | click | 100 m | Wrath | Soldiers become terrible: fearless, tireless, merciless. |
| **Glare of Helios** | 7 | a place | hold | 26 m | Wrath | Hold to sweep a beam of sunfire across the land. |
| **Rain of Fire** | 9 | a place | click | 150 m | Wrath | Burning stones fall like hail. Rain slows the burning; your own rain puts it out. |

#### Beasts

| Power | Level | Aim | Use | Reach | Feeds | What it does |
|---|---|---|---|---|---|---|
| **Gift of Herds** | 1 | a place | click | 30 m | Grace | Deer, goats, sheep or cattle appear, as suits the land. Hunters and herders rejoice. |
| **Banish** | 1 | one being | click | — | Wonder | Unmake a creature you summoned — or any monster — and return it to myth. The Titan is held by the mountain until it is broken to a quarter of its strength. |
| **Loose the Wolves** | 2 | a place | click | 30 m | Wrath | A pack of great grey wolves comes down from the hills, falls on the people and their folds, and slinks home when it is sated. |

Summoning powers also belong to this domain: 14 of them, one per creature.

#### Form

| Power | Level | Aim | Use | Reach | Feeds | What it does |
|---|---|---|---|---|---|---|
| **Epiphany** | 3 | the whole land | at once | — | Wonder | Let mortals see you as you are, towering over their world. The devout adore; the faithless tremble. |
| **Metamorphosis** | 4 | a place | click | 10 m | Wonder | Change mortals into beasts, trees or stone — or change them back, everyone shaped in a wide circle at once. |
| **Divine Monument** | 5 | a place | click | — | Wonder | Raise a towering monolith bearing your sign. |
| **Possess Creature** | 6 | one being | click | — | Wonder | Enter a creature and wear it like a garment. |
| **Gorgon’s Gaze** | 8 | a place | click | 45 m | Wrath | Everything living in the circle turns to stone. |
| **Unmake the World** (ends the world) | 10 | the whole land | at once | — | Wrath | Sky, sea and earth turn on the mortals all at once. There is no taking this back. |

**The Great Deluge** (level 25) and **Unmake the World** (level 10) end the world: the people are gone for good, and the run ends with the Kataklysm ending (a win).
The game says so plainly in the tooltip before you use them.

## Experience, levels and growth

Only the god grows. Mortals have only what they build and what you leave them.

### Three tracks

| Track | Earned by |
|---|---|
| **Grace** | Mercy, healing and answered prayers. |
| **Wrath** | Ruin, terror and death dealt from above. |
| **Wonder** | Shaping the world, creatures and marvels. |

Every deed, gentle or terrible, earns experience on one of the three tracks, and each power's *Feeds* column says
which. Experience comes from **what a deed actually changes in the world**, not from the click: a healing that heals
no one earns nothing. Answered prayers, finished works, omens answered, ages reached and endings all pay too.

**Your level comes from the total of all three tracks**, so you can rise by any road: a merciful god, a terrible
one and a builder all reach the same powers. The tracks matter for how the world sees you (they pull your
alignment toward mercy or wrath) and for the story.

Experience is multiplied by:

- your god's **domain affinity** when the deed is done with a power of that domain (for example Zeus ×1.5 with sky powers);
- the **young god** boost: ×2.5 at level 1, easing to ×1 at level 6, so the first unlocks arrive within minutes (it never applies to killing, or to the reward for an ending);
- the aspects Mythmaker (all experience), Reaper (deaths you cause) and The God Who Answers (answered prayers).

### Levels (cap 30)

The total experience needed to reach level *n* is 60 × (*n* − 1)^1.9, rounded. Each level brings one **skill point**
and whatever powers and forms that level opens. Your god's signature power and sacred animal are known from the start
whatever the level.

| Level | Total XP | New powers | New animal forms |
|---|---|---|---|
| 1 | 0 | Thunderbolt, Gentle Rain, Clear Skies, Raise Land, Sink Land, Level Ground, Healing Light, Bountiful Harvest, Kindle Flame, Gift of Herds, Banish, Summon Dryad | — |
| 2 | 60 | Bounty of the Deep, Fertile Earth, Sacred Grove, Dread of Phobos, Sacred Hearth, Loose the Wolves, Summon Pegasus | Eagle, Wolf, Stag |
| 3 | 224 | Veil of Mist, Sacred Spring, Withering Curse, Divine Forge, Summon Centaur, Summon Harpies, Epiphany | Owl, Raven, Horse, Serpent |
| 4 | 484 | Tempest, Blessing of the Hearth, Miasma, Metamorphosis | Swan, Peacock, Boar |
| 5 | 836 | Bow of Iris, Veins of the Earth, Whisper of the Muse, Fury of War, Summon Minotaur, Divine Monument | Bull, Dolphin |
| 6 | 1,277 | Breath of Boreas, Earthshaker, Touch of Thanatos, Summon Gryphon, Possess Creature | Lion |
| 7 | 1,806 | Great Wave, Glare of Helios | — |
| 8 | 2,420 | Whirlwind, Anoint a Hero, Summon Cyclops, Gorgon’s Gaze | — |
| 9 | 3,119 | Maw of the Deep, Rain of Fire, Summon Cerberus | — |
| 10 | 3,901 | Fallen Star, Host of Shades, Summon Chimera, Unmake the World | — |
| 11 | 4,766 | Summon Phoenix | — |
| 12 | 5,712 | Rising Tide, Breath of Life | — |
| 13 | 6,739 | Summon Hydra | — |
| 14 | 7,846 | Summon Bronze Colossus | — |
| 15 | 9,032 | Forge of Typhon | — |
| 16 | 10,297 | Summon Kraken | — |
| 17 | 11,641 | — | — |
| 18 | 13,062 | Summon Drakon | — |
| 19 | 14,560 | — | — |
| 20 | 16,136 | Storm of Judgement, Golden Age | — |
| 21 | 17,787 | — | — |
| 22 | 19,515 | Gate of Tartarus | — |
| 23 | 21,318 | — | — |
| 24 | 23,197 | — | — |
| 25 | 25,151 | The Great Deluge | — |
| 26 | 27,179 | — | — |
| 27 | 29,282 | — | — |
| 28 | 31,459 | — | — |
| 29 | 33,709 | — | — |
| 30 | 36,034 | — | — |

**Beyond level 30** you keep growing in *renown*: every further 3,000 experience is a mark of renown, which
brings one more skill point (while there are aspect ranks left to buy) and a title the chronicle uses:
*the Renowned*, *Twice-Sung*, *Thrice-Sung*, *Keeper of Many Fires*, *Elder of Olympus*, *Pillar of Heaven*, *Whose Name Outlasts Cities*, *the Undying Name*, and after that "Renowned *n* times over".

### Mastery

Each power ranks up with use. Mastery is progress, not a charge: the pips you see under a power only count toward
its next rank.

| Rank | Reached after | Reach and strength |
|---|---|---|
| 1 | from the first use | +0% |
| 2 | 5 uses | +15% |
| 3 | 20 uses | +30% |
| 4 | 60 uses | +45% |
| 5 | 150 uses | +60% |

### Aspects

Skill points buy **aspects**, lasting talents, in the God panel (`G`). The panel also shows your deeds, your animal
forms (click a known one to descend as it) and the chronicle of the peoples you have watched over.

| Tree | Aspect | Ranks | Effect |
|---|---|---|---|
| Grace | **Gentle Hand** | 3 | Healing, harvest and blessing powers reach 20% further per rank. |
| Grace | **The God Who Answers** | 3 | Answered prayers grant +30% experience and devotion per rank. |
| Grace | **Evergreen** | 3 | Forests you raise grow faster and the land you bless stays fertile longer. |
| Grace | **Shepherd of Monsters** | 3 | Creatures set to guard are 25% hardier per rank and never turn on mortals. |
| Grace | **Mercy** | 1 | Mortals at the point of death in a blessed area are spared. |
| Grace | **Beloved** | 3 | Devotion fades more slowly, and temples rise faster. |
| Wrath | **Forked Lightning** | 3 | Thunderbolts leap to one more target per rank. |
| Wrath | **Dread Aspect** | 3 | Fear makes mortals obedient: frightened workers toil 10% harder per rank instead of fleeing. |
| Wrath | **Scorched Earth** | 3 | Fire you kindle spreads faster and burns hotter. |
| Wrath | **Aftershock** | 3 | Earthquakes, meteors and waves strike 20% wider per rank. |
| Wrath | **Reaper** | 3 | Every death you cause yields 25% more experience per rank. |
| Wrath | **Terrible Beauty** | 1 | When you manifest, even the faithless kneel. |
| Wonder | **World-Shaper** | 3 | Sculpt the land 30% faster and wider per rank. |
| Wonder | **Menagerie** | 3 | Summoned creatures are 20% larger and stronger per rank. |
| Wonder | **Many Forms** | 1 | Every animal form is yours at once. |
| Wonder | **Swift Descent** | 3 | Animal forms are 20% faster per rank. |
| Wonder | **Divine Architect** | 3 | Monuments radiate more devotion; forge and masterwork reach further. |
| Wonder | **Mythmaker** | 3 | All experience gains +8% per rank. |

## Animal forms: walking among them

Press `F` (or the **Descend** button) to leave the sky and walk, fly or swim the world as an animal, at the
place under the cursor (or the centre of the view). Press `F` again to ascend whenever you wish. `F`
takes the form you used last, or your sacred animal; to choose another, open the picker on the Descend button or click
a known form in the God panel.

In a body: `W` `A` `S` `D` move (relative to the camera), `Shift` runs, `Space` climbs, flaps or jumps, `X` or `Ctrl`
descends or dives, `E` is the animal's own act, and a right drag looks around. Your body moves in real time whatever
the game speed. Your powers still work: arm one and click as usual.

Fliers arrive in the air above the spot; the dolphin goes to the nearest deep water; walkers land on the nearest clear
ground. Mortals who notice you react as the table says, and once in a while one of them recognises what you are.

| Form | Level | Moves | Speed / run (m/s) | Mortals feel | Its act (E) | Sacred to |
|---|---|---|---|---|---|---|
| **Eagle** | 2 | flies | 16 / 34 | awe (devotion rises) | **Screech**: A cry from heaven: mortals look up in awe; beasts scatter. | Zeus |
| **Owl** | 3 | flies | 10 / 20 | awe (devotion rises) | **Whisper Wisdom**: Scholars nearby are struck by insight. | Athena |
| **Raven** | 3 | flies | 12 / 24 | nothing in particular | **Omen**: Mortals read your flight as prophecy: devotion or dread, as their hearts lean. | Apollo |
| **Swan** | 4 | flies | 11 / 22 | awe (devotion rises) | **Grace**: Calms quarrels and fear among those who see you. | Aphrodite |
| **Peacock** | 4 | walks | 4 / 9 | awe (devotion rises) | **Hundred Eyes**: Fan your train: all nearby are transfixed and their loyalty renewed. | Hera |
| **Wolf** | 2 | walks | 7 / 16 | fear (dread rises) | **Savage**: Tear at a mortal or beast in front of you. | Hermes |
| **Stag** | 2 | walks | 8 / 18 | awe (devotion rises) | **Verdant Step**: Flowers and saplings spring where you stand; the land grows fertile. | Artemis |
| **Bull** | 5 | walks | 6 / 14 | awe (devotion rises) | **Charge**: Smash through walls, mortals and monsters alike. | Hephaestus |
| **Horse** | 3 | walks | 9 / 22 | awe (devotion rises) | **Strike the Earth**: Rear and strike: a spring bursts from the ground. | Poseidon |
| **Lion** | 6 | walks | 7 / 17 | fear (dread rises) | **Roar**: All nearby flee in terror. | Hades |
| **Boar** | 4 | walks | 6 / 15 | fear (dread rises) | **Gore**: Gore whatever stands in front of you and trample crops. | Ares |
| **Serpent** | 3 | slithers | 5 / 10 | nothing in particular | **Venom or Cure**: Bite a mortal: the faithful are healed, the faithless sicken. | Demeter |
| **Dolphin** | 5 | swims | 10 / 20 | awe (devotion rises) | **Guide the Fleet**: Fishers and ships near you are blessed with safe passage and full nets. | — |

Every god knows their sacred animal from the start; the others open at the level shown. The aspect **Many Forms**
gives you every form at once, and **Swift Descent** makes them faster.

**Possess Creature** (level 6) lets you enter a creature of legend and wear it the same way; `F` leaves it.

## Creatures of legend

Summoning powers call a creature of myth into the world where you click. Before you click, the context strip lets you
choose its **stance**; if you choose nothing, it takes the default shown below.

| Stance | Meaning |
|---|---|
| **Guard** | Protects mortals and the city; fights what threatens them. |
| **Roam** | Wanders as its nature leads; ignores mortals unless provoked. |
| **Ravage** | Falls upon mortals, herds and buildings. |
| **Follow** | Escorts you while you walk the world in a body; otherwise it keeps the post you last gave it and defends it. Only for a creature already in the world. |

| Creature | Summon at level | Default stance | Height | Health | Damage | Moves | Notes |
|---|---|---|---|---|---|---|---|
| **Dryad** | 1 | Guard | 2.2 m | 80 | 4 | walk | A spirit of the grove. Regrows forests, heals the land and soothes mortals. |
| **Pegasus** | 2 | Guard | 2 m | 160 | 14 | fly | The winged horse. Springs rise where its hooves strike; its presence lifts every heart. |
| **Centaur** | 3 | Roam | 2.6 m | 220 | 22 | walk | Archer of the high meadows. Teaches hunters, or raids herds. |
| **Harpy Flock** | 3 | Ravage | 1.6 m | 70 | 10 | fly | Snatchers. They foul granaries and carry off the unwary. Comes as a flock of 5. |
| **Minotaur** | 5 | Ravage | 4.2 m | 520 | 45 | walk | Bull-headed terror. Breaks doors, walls and soldiers. |
| **Gryphon** | 6 | Guard | 2.6 m | 380 | 38 | fly | Lion and eagle in one. A sleepless guardian of treasure and temples. |
| **Cyclops** | 8 | Roam | 11 m | 1,400 | 90 | walk | One-eyed giant. Hurls boulders; builds walls for those he likes. |
| **Cerberus** | 9 | Guard | 3.4 m | 900 | 70 | walk | The three-headed hound. Nothing passes it — in either direction. |
| **Chimera** | 10 | Ravage | 3 m | 800 | 65 | walk | Lion, goat and serpent; breathes fire across fields and roofs. |
| **Phoenix** | 11 | Guard | 3 m | 600 | 40 | fly | The undying bird. Burns what it must; ashes it leaves grow twice as green. Reborn when slain. |
| **Hydra** | 13 | Ravage | 9 m | 2,400 | 110 | walk | Many-headed swamp serpent. Its breath is plague; its heads regrow. |
| **Bronze Colossus** | 14 | Guard | 26 m | 5,000 | 220 | walk | A walking bronze guardian, furnace-hearted. Circles the city and crushes its enemies. |
| **Kraken** | 16 | Ravage | 30 m | 4,000 | 180 | swim | The deep made flesh. Drags fleets under and tears harbours apart. Must be cast on the sea. |
| **Drakon** | 18 | Ravage | 9 m | 3,200 | 160 | fly | Sleepless serpent of the sky. Its fire leaves only glass. |

**Giving orders.** Click one of your creatures (or its row in the creature list) to select it. The inspect panel then
offers the four stances, a switch to **order them together** (every creature of that kind that serves you), and
**Possess** and **Banish**. With a creature selected, right click the ground to send it there, or right click an enemy
to set it on them (`X` on a gamepad).

**Leashes slip.** A creature whose nature is to ravage may turn on mortals even when set to guard. Command it back,
banish it, or take the aspect **Shepherd of Monsters**, under which guards never turn on mortals.

**Banish** (level 1) returns any creature you summoned, or any monster, to myth.

Some creatures cannot be summoned from the codex:

| Creature | How it appears | Health | About |
|---|---|---|---|
| **Shade** | Host of Shades and Gates of the Underworld (Hades) | 60 | A dead mortal called back without its heart. |
| **Earthborn** | Sown Men (Ares) | 180 | A warrior sprung from sown dragon teeth. |
| **Titan** | The finale (see [The Titan](#the-titan)) | 60,000 | One of the elder powers, chained beneath the mountain since before the gods. It remembers. It hardens against any blow it has taken over and over (vary the attack), girds itself in stone at two thirds and one third of its strength, and will not be banished or possessed until it is broken to a quarter. |

Wild monsters also come out of the wild on their own. Your soldiers will fight them; so can your powers, your own
creatures, or you in person.

## Weather

The sky has weather of its own, following the seasons: clear, cloudy, rain, storm, snow, fog, drought; and ash falls after an eruption. You can overrule it:

| Power | Level | Effect |
|---|---|---|
| **Gentle Rain** | 1 | Call rain over the whole land: crops drink, fires die, wells fill. |
| **Clear Skies** | 1 | Sweep the heavens clean. Ends storms, fog, snow and drought. |
| **Veil of Mist** | 3 | Shroud the land in fog. War-bands lose their way and turn for home, even from the streets they were sacking; shepherds lose their flocks too. |
| **Tempest** | 4 | A thunderstorm over the whole land: gales, floods of rain, and bolts that fall where they will. |
| **Bow of Iris** | 5 | Set a rainbow over a place: joy, fertility and devotion for all beneath it. |
| **Breath of Boreas** | 6 | Winter out of season. Fields freeze, the hungry starve, the sea stills. |

Weather you call holds for a few days, longer as your mastery of that power grows, and then the season takes the sky
back; call it again whenever you like. The weather tooltip in the top bar tells you when the weather is your doing.

Demeter's **Turn of the Seasons** goes further: it holds a season (spring, summer, autumn or winter) until you
release it. Apollo's **Chariot of the Sun** drives night into day.

Rain matters: it waters the crops and slows fire, and your own rain puts fire out. Drought, snow and storms all bite
into the harvest.

## Reshaping the land

The land is yours to sculpt, from the first minute.

| Power | Level | Use | Reach | Effect |
|---|---|---|---|---|
| **Raise Land** | 1 | hold | 40 m | Hold to lift the earth: hills, ridges, causeways, new islands. |
| **Sink Land** | 1 | hold | 40 m | Hold to press the earth down: valleys, harbours, lakes, moats. |
| **Level Ground** | 1 | hold | 40 m | Hold to smooth the land flat — fine ground for mortals to build on. |
| **Sacred Grove** | 2 | hold | 50 m | Hold to raise a forest from bare ground. |
| **Fertile Earth** | 2 | click | 90 m | Black soil, deep and rich, wherever you touch. |
| **Sacred Spring** | 3 | click | 60 m | Sweet water breaks from the rock. The land around greens; the sick who drink are eased. |
| **Veins of the Earth** | 5 | click | 20 m | Seed the rock with stone, ore, marble — or, in a later age, crystal. |
| **Earthshaker** | 6 | click | 160 m | The ground heaves. Walls crack, towers fall, cliffs slide. |
| **Fallen Star** | 10 | click | 70 m | Pull a star from the sky. It leaves a crater — and star-metal for whoever survives. |
| **Forge of Typhon** | 15 | click | 180 m | A mountain of fire is born. Ash darkens the sun; lava runs to the sea. |

- Hold the button to keep shaping; `[` and `]` set the size of your hand (×0.4 to ×3).
- Sink land below the sea to make harbours, lakes and moats; raise it out of the sea to make causeways and islands.
- Level Ground makes fine building land. The city levels its own building sites too.
- Veins of the Earth seeds stone from the start, ore from the Age of Bronze, marble from the Age of Marble and crystal from the Age of Wonders. You may give a gift early; it simply lies unworked until they can use it.
- The aspect **World-Shaper** makes sculpting faster and wider; **Aftershock** widens earthquakes, falling stars and waves.

## Divine Plans and the Council

The city runs itself: its council of elders decides what to build and who works where. You may take a hand in that as
much or as little as you like. **A god who never opens these panels leaves the city exactly as it would have been.**
None of it costs you anything or has a cooldown; the city pays for what it is asked to build.

### Divine Plans (`B`)

The palette lists every building of the current age and earlier, grouped by kind, with its cost, size and what it
does; later buildings are shown locked with the age that brings them. Click one to take it in your hand: a ghost
shows where it would stand (green where it can, red where it cannot, gold when raising), with the reason in the strip
at the bottom of the screen. Then choose how it comes to be:

- **Ordain** (a sacred plan): the city builds it before anything else, with its own builders and its own stores, and
  waits for materials like any site. The people grumble a little (devotion dips, dread rises) if they are hungry or
  sleeping without roofs and you ask for something that is not food or homes; they take pride in a building of faith.
  When they finish it you earn Wonder experience.
- **Raise by divine will** (choose it in the palette, or hold `Shift` while you click): it stands complete at once, at no
  cost to the city. A Wonder deed: bigger works earn more, and each further work raised on the same day earns a little
  less (never nothing).

A new building faces the hearth until you turn it: `R`, or `Alt`/`Ctrl` + wheel in 15° steps. Left click places it and keeps
the tool in hand for the next one; right click or `Esc` puts it away.

Where a building may stand:

- within the people's reach: 260 paces from the hearth at the least, and more as the town grows (the town's radius + 200, + 40 per age);
- not in water, not on ground that is too steep, not over another building, a ruin or a resource;
- fields and folds of the city make way; uneven ground under the footprint is levelled;
- buildings that need a place say so: shore buildings need open water beside them, the woodcutter needs woods close by, quarries and mines need their vein (stone, ore, marble or crystal), fields need good soil;
- ring walls (Palisade, City Wall, Great Wall) always stand round the city centre, and a city has one: raise it to the next wall instead;
- buildings with a limit (for example one Agora) say so in the palette.

**Roads.** **Lay a road** in the palette, then click where it begins and where it ends; each click carries on from the
last, and ends join any road within 10 paces. A road is 6 to 700 paces long, cannot cross open water or
climb too steeply, and must stay within reach of the city. **Ordained**, the builders lay it a stretch of
16 paces at a time, paying 1 wood a stretch in the Age of Stone and 2 stone after; it is a trodden path in the Age of Stone,
a cart road in the Age of Bronze and the Age of Iron, and a paved road from the Age of Marble. **Raised**, it is paved at once.

### Acting on a single building

Select any building of your people (left click, with no power armed). The inspect panel offers:

| Verb | What happens |
|---|---|
| **Demolish** | The citizens tear it down over a while, and four tenths of its cost go back to the stores. You can spare it until the last stone is gone. An unfinished site is **abandoned** instead (what was brought to it is returned), and a ruin is **cleared**. The Great Hearth cannot be put out. |
| **Upgrade now** | By divine will it becomes its next form at once (a Hide Shelter becomes a Roundhouse, and so on), at no cost to the city. A Wonder deed. The next form must belong to an age the people have reached. |
| **Prioritise repair** | It is mended before anything else. A ruin is rebuilt; an unfinished site is hurried. |
| **Bless** | Pours your best known blessing for that kind of building on it and its neighbours (the first of the list that you know): homes: Blessing of the Hearth, else Sacred Hearth, else Healing Light; food: Bountiful Harvest, else Fertile Earth, else Healing Light; industry: Sacred Hearth, else Whisper of the Muse, else Healing Light; knowledge: Whisper of the Muse, else Healing Light; faith: Bow of Iris, else Healing Light; civic: Whisper of the Muse, else Healing Light; wonders: Bow of Iris, else Healing Light; defence: Healing Light; travel: Bounty of the Deep, else Healing Light; aether: Whisper of the Muse, else Healing Light. |

### The Council (`K`)

The Council panel shows what the council wants most right now (and how many it has against how many it wants), the
works you have ordained and what they are still waiting for, buildings being torn down, and seven sliders: your
emphasis on each of the council's concerns, from 0% to 300%. **100% is the council's own judgement.** Higher
means they want more of it, and sooner; lower means less, and later. They still keep themselves fed and housed.

| Concern | Covers |
|---|---|
| **Food** | Fields, folds, fishers and granaries; more hands sent to the harvest. |
| **Housing** | More homes than the people strictly need, built sooner. |
| **Faith** | Standing stones, shrines, temples and their priests. |
| **Defence** | Palisades and walls, watchtowers, barracks; a larger watch. |
| **Knowledge** | Sighting stones, gnomon towers, observatories, academies, libraries. |
| **Trade and craft** | Workshops, quarries, mines, the agora, harbours, ships and gates. |
| **Beauty and comfort** | Wells, healers, theatres, statues, aqueducts, gardens and great works. |

**Leave them be** hands everything back to the council: your emphases are set aside (and kept for later) and nothing
you ordained jumps the queue. Ordaining or raising anything, or moving a slider, takes up your hand again.

## The six ages

A people climbs through six ages as it grows in numbers, knowledge and great works. Each age brings new buildings, a
new way to travel and a new chapter of the story. Hover the age medal in the top bar to see what is still missing.

| Age | Travel | People | Knowledge | Buildings needed | Other |
|---|---|---|---|---|---|
| I. **Age of Stone** | Footpaths | 28 | 100 | Circle of Sighting Stones | — |
| II. **Age of Bronze** | Cart roads & river rafts | 80 | 320 | Shrine, Granary, Potter’s Kiln | — |
| III. **Age of Iron** | Galleys | 170 | 1,100 | Temple, Gnomon Tower, Agora | — |
| IV. **Age of Marble** | Paved highways & triremes | 300 | 2,800 | Great Temple, Stone Observatory, Academy | — |
| V. **Age of Wonders** | Grand fleets & sky-lifts | 460 | 6,500 | Great Observatory, Great Library | 40 aether |
| VI. **Age of Aether** | Aether gates & sky-ships | — | — | the final age | — |

The figures are what a people must have to **leave** that age for the next. A later form of a building counts for the
one it grew from. A small city left to itself is not stuck for ever: once everything except the number of people is in
place, the crowd an age asks for starts to shrink after 10 days, by 1.25% a day, down to 50% of the figure.

- **Age of Stone.** Hide shelters and fieldstone hearths. Fire is new; the sky is full of questions. *Mortals walk worn trails between hearth and forage.*
- **Age of Bronze.** Roundhouses, tilled fields and the first shrines. Clay, copper and the plough. *Ox-carts on packed roads; rafts hug the shore.*
- **Age of Iron.** Walls of stone, a market, a harbour. Gnomon towers measure the turning year. *Oared galleys cross open water: fishing fleets, trade and raids.*
- **Age of Marble.** A true polis: colonnades, theatre, academy, and a great stone observatory. *Paved roads bind the land; triremes found colonies on far isles.*
- **Age of Wonders.** A metropolis of libraries, colossi and a lighthouse that outshines the moon. *Great fleets and counterweighted sky-lifts climb the mountains.*
- **Age of Aether.** The magical capital. Crystal spires drink starlight; sanctums float; gates fold distance. *Gates fold the world; sky-ships sail the upper air.*

### Buildings by age

*Labour* is builder-seconds of work. *Provides* lists homes, jobs, production per worker per day and lasting effects.
*Grows into* is the building's next form: the city rebuilds it so once that form's age has come, and **Upgrade now** does it at once.

<details><summary><b>I. Age of Stone</b> (6 buildings)</summary>

| Building | Kind | Cost | Labour | Provides | Needs | Limit | Grows into |
|---|---|---|---|---|---|---|---|
| **Hide Shelter** | Homes | 6 wood | 40 | homes for 4 | — | — | → Roundhouse |
| **Great Hearth** | Civic | 4 wood, 2 stone | 20 | Joy +4 | — | 1 | — |
| **Forager's Lean-to** | Food | 5 wood | 30 | 4 foragers; 5 food per worker | — | — | — |
| **Storage Pit** | Civic | 3 wood, 4 stone | 30 | stores 150 food | — | — | → Granary |
| **Standing Stone** | Faith | 8 stone | 60 | Devotion +2 | — | — | → Shrine |
| **Circle of Sighting Stones** | Knowledge | 30 stone, 6 wood | 240 | 2 scholars; 4 knowledge per worker; Devotion +1 | — | 1 | → Gnomon Tower |

</details>

<details><summary><b>II. Age of Bronze</b> (12 buildings)</summary>

| Building | Kind | Cost | Labour | Provides | Needs | Limit | Grows into |
|---|---|---|---|---|---|---|---|
| **Roundhouse** | Homes | 10 wood, 6 stone | 70 | homes for 6 | — | — | → Stone House |
| **Tilled Field** | Food | 6 wood | 60 | 4 farmers; 9 food per worker | good soil | — | — |
| **Herder’s Fold** | Food | 10 wood | 50 | 2 herders; 7 food per worker | — | — | — |
| **Fisher’s Hut** | Food | 10 wood | 50 | 3 fishers; 8 food per worker | shore | — | → Harbour |
| **Woodcutter’s Yard** | Industry | 6 wood, 2 stone | 50 | 3 woodcutters; 6 wood per worker | woods | — | — |
| **Stone Quarry** | Industry | 10 wood | 80 | 4 miners; 5 stone per worker | stone | — | — |
| **Granary** | Civic | 14 wood, 12 stone | 110 | stores 500 food | — | — | — |
| **Potter’s Kiln** | Industry | 8 wood, 10 stone | 90 | 2 crafters; 2 knowledge per worker; Joy +2 | — | — | → Smithy |
| **Shrine** | Faith | 20 stone, 8 wood | 140 | 1 priest; Devotion +5 | — | — | → Temple |
| **Palisade** | Defence | 60 wood | 300 | Defence +20 | — | 1 | → City Wall |
| **Watchtower** | Defence | 16 wood, 6 stone | 90 | 1 soldier; Defence +6 | — | — | — |
| **Well** | Civic | 12 stone | 60 | Health +3 | — | — | — |

</details>

<details><summary><b>III. Age of Iron</b> (10 buildings)</summary>

| Building | Kind | Cost | Labour | Provides | Needs | Limit | Grows into |
|---|---|---|---|---|---|---|---|
| **Stone House** | Homes | 18 stone, 10 wood | 110 | homes for 9 | — | — | → Villa |
| **Smithy** | Industry | 20 stone, 12 wood | 130 | 3 crafters; 2 metal + 1 knowledge per worker | — | — | — |
| **Mine** | Industry | 24 wood, 8 stone | 150 | 5 miners; 3 metal per worker | ore vein | — | — |
| **Agora** | Civic | 40 stone, 30 wood | 260 | 6 traders; Joy +8; stores 300 food | — | 1 | — |
| **Barracks** | Defence | 30 stone, 20 wood, 10 metal | 200 | 12 soldiers; Defence +25 | — | — | — |
| **City Wall** | Defence | 160 stone, 20 wood | 700 | Defence +60 | — | 1 | → Great Wall |
| **Harbour** | Travel | 50 wood, 30 stone | 300 | 8 fishers; 10 food per worker; trade and travel | shore | 2 | → Shipyard |
| **Temple** | Faith | 70 stone, 20 wood, 6 metal | 380 | 3 priests; Devotion +12; Joy +3 | — | — | → Great Temple |
| **Gnomon Tower** | Knowledge | 80 stone, 14 wood, 4 metal | 420 | 4 scholars; 6 knowledge per worker | — | 2 | → Stone Observatory |
| **House of Healing** | Civic | 30 stone, 16 wood | 180 | 2 priests; Health +12 | — | — | — |

</details>

<details><summary><b>IV. Age of Marble</b> (11 buildings)</summary>

| Building | Kind | Cost | Labour | Provides | Needs | Limit | Grows into |
|---|---|---|---|---|---|---|---|
| **Villa** | Homes | 30 stone, 12 wood, 8 marble | 170 | homes for 12 | — | — | → Insula |
| **Great Temple** | Faith | 140 marble, 100 stone, 20 metal | 900 | 6 priests; Devotion +30; Joy +8 | — | 2 | — |
| **Theatre** | Civic | 160 stone, 40 marble | 700 | Joy +20; +3 knowledge a day | — | 1 | — |
| **Academy** | Knowledge | 90 stone, 40 marble, 20 wood | 600 | 8 scholars; 8 knowledge per worker | — | 2 | — |
| **Aqueduct** | Civic | 200 stone | 800 | Health +18; Joy +6 | — | 1 | — |
| **Marble Quarry** | Industry | 30 wood, 10 metal | 220 | 5 miners; 4 marble per worker | marble | — | — |
| **Stoa** | Civic | 60 stone, 30 marble | 320 | Joy +6; stores 300 food | — | — | — |
| **Stone Observatory** | Knowledge | 220 stone, 60 marble, 20 metal | 1100 | 8 scholars; 12 knowledge per worker; Devotion +3 | — | 1 | → Great Observatory |
| **Shipyard** | Travel | 120 wood, 50 stone, 20 metal | 520 | 10 traders; 6 food per worker; trade and travel | shore | 1 | — |
| **Hero’s Statue** | Civic | 20 marble, 6 metal | 160 | Joy +3; Devotion +1 | — | — | — |
| **Great Wall** | Defence | 320 stone, 40 marble | 1200 | Defence +140 | — | 1 | — |

</details>

<details><summary><b>V. Age of Wonders</b> (8 buildings)</summary>

| Building | Kind | Cost | Labour | Provides | Needs | Limit | Grows into |
|---|---|---|---|---|---|---|---|
| **Insula** | Homes | 50 stone, 30 wood, 10 marble | 240 | homes for 22 | — | — | → Aether Manor |
| **Great Library** | Knowledge | 200 marble, 150 stone, 60 wood | 1300 | 12 scholars; 14 knowledge per worker | — | 1 | — |
| **Colossus** | Wonders | 220 metal, 80 marble, 80 stone | 1500 | Devotion +20; Joy +15; Defence +20 | shore | 1 | — |
| **Pharos** | Wonders | 160 marble, 220 stone, 40 metal | 1500 | trade and travel; Joy +8 | shore | 1 | — |
| **Great Observatory** | Knowledge | 400 stone, 200 marble, 80 metal | 2200 | 14 scholars; 18 knowledge per worker; Devotion +4 | — | 1 | — |
| **Hippodrome** | Civic | 260 stone, 60 marble, 80 wood | 1200 | Joy +30 | — | 1 | — |
| **Palace** | Civic | 220 marble, 200 stone, 60 metal, 60 wood | 1600 | Joy +6; Defence +30 | — | 1 | — |
| **Aether Well** | Aether | 80 stone, 60 metal, 40 marble | 600 | 4 mages; 3 aether per worker | crystal vein | — | — |

</details>

<details><summary><b>VI. Age of Aether</b> (8 buildings)</summary>

| Building | Kind | Cost | Labour | Provides | Needs | Limit | Grows into |
|---|---|---|---|---|---|---|---|
| **Aether Manor** | Homes | 60 marble, 10 aether, 20 metal | 300 | homes for 30 | — | — | — |
| **Aether Spire** | Aether | 200 marble, 60 aether, 80 metal | 1400 | 4 mages; 10 knowledge + 2 aether per worker; Defence +40 | — | — | — |
| **Floating Sanctum** | Faith | 260 marble, 120 aether | 1800 | 6 priests; Devotion +45; Joy +12 | — | 2 | — |
| **Sky Dock** | Travel | 200 wood, 120 metal, 80 aether | 1500 | 8 traders; trade and travel; Joy +8 | — | 1 | — |
| **Aether Gate** | Travel | 120 marble, 100 aether, 60 metal | 1200 | trade and travel | — | 3 | — |
| **Crystal Garden** | Civic | 40 aether, 40 marble | 500 | Joy +14; Health +10 | — | — | — |
| **Arcane Academy** | Knowledge | 240 marble, 100 aether, 60 metal | 1700 | 12 mages; 22 knowledge per worker | — | 1 | — |
| **The Aetherion** | Wonders | 600 marble, 400 aether, 300 metal, 400 stone | 5000 | Devotion +30; Joy +30; Defence +200 | — | 1 | — |

</details>

**The Aetherion** is the crown of the magical capital, and its completion wakes what sleeps under the mountain.

## Prayers and the life of the city

Mortals pray for things they really need. Up to 8 prayers can be open at once; they appear in the prayers list
(`P` folds it) and on the map. A prayer is **answered** when a fitting deed lands near the person praying (or
anywhere, for deeds that cover the whole land) before it expires: rain for rain, healing for the sick, a harvest or a
herd for hunger, and so on. Answered prayers earn experience and devotion. Ignored prayers expire, costing a little
devotion and feeding hubris; a prayer whose need went away by itself expires with no penalty. You never have to answer.

The kinds of prayer: a prayer for rain, a prayer for healing, a prayer for food, a prayer for protection, a prayer for warmth, a prayer for a sign, a plea for mercy, a prayer for victory, a prayer for a child, a prayer for calm.

The city lives on its own: people are born, work, fall sick, grow old and die; the council builds; the stores rise and
fall. **Other peoples share the world**: they may trade, raid, ally or make war with yours, and your powers reach them
too. Fire spreads through forest, field and roof as it pleases. Sickness passes from hand to hand. None of it waits for
you, and all of it reacts to you: kindness breeds devotion, terror breeds dread, and both change how the people live.

## The story, omens and choices

A chronicler tells the tale of your people in six chapters, one per age:

1. **Age of Stone**: The First Fire
2. **Age of Bronze**: The Furrow and the Shrine
3. **Age of Iron**: Walls and Oaths
4. **Age of Marble**: The Measure of Heaven
5. **Age of Wonders**: The Bright Noon
6. **Age of Aether**: What Sleeps Beneath

Each chapter opens with a title card. Narration cards appear at the bottom of the screen as things happen, and when the
chronicle has been quiet for a while the chronicler writes a short interlude about how the city is doing. Many of your
own deeds are noticed too: the first bolt, the first healing, the first descent, a plague, a famine, a monster slain.

### Omens

An **omen** is a question only you can answer, with two to four answers, each with a short hint of what it will do.
The world pauses while the omen is open (unless you turn off **Settings → Gameplay → Pause for omens**). Click an
answer or press 1 to 9. **Decide later** (or `Esc`) closes it unanswered: an "omen awaits" seal stays above the
hotbar, and the Chronicle lists it with the days left. Once you answer, the card turns over and tells you what came of
it.

If you never answer, **silence answers for you** with the omen's quiet option: after 8 days (one year) for most omens,
after 1 to 3 days for the urgent ones (the finale and a few others). Silence is a real answer: it shapes the story like
any other.

Every answer has real effects: stores, devotion, dread and hubris, the weather, buildings damaged or finished, the
rival's mood, the fate of a hero, or a power or form unlocked. Many omens follow threads through several chapters: a
rival city, a child marked by the gods, a voice in the temple, a king who grows too proud.

<details><summary>The omens, by chapter (titles only, no outcomes)</summary>

| Chapter | Omen | Answers (the last in italics is what silence chooses) |
|---|---|---|
| Age of Stone | The First Winter | Fill the pits in the night / Send a hard sign: the idle shall not eat / *Let winter be their teacher* |
| Age of Stone | The Naming | Let the mothers' name carry / Let the hunters' name carry / *Let the boy be right* |
| Age of Bronze | What the Shrine Is For | First fruits and song / Blood and silence / *Nothing. Keep what you grow.* |
| Age of Bronze | Salt and Suspicion | Let the salt be traded in peace / Show them whose valley this is / Whisper war into the chieftain's sleep / *Give no sign* |
| Age of Bronze | The Marked Child | Mark the child as your own / Let hardship temper the child first / *A child is a child* |
| Age of Iron | The Voice in the Temple | It is mine. Seat her on the tripod. / It is mine. Let her speak only of what I punish. / *It is her own. Send her to the scholars.* |
| Age of Iron | The Matter of the rival | Bind the two cities by oath / Give your spears the gate / Leave no hearth lit / *Let mortals settle mortal quarrels* |
| Age of Iron | The Trial of the hero | Guide the spear / *Let the hero stand alone* / Whisper that crowns are taken, not given / Strike the proud one down |
| Age of Iron | The Coughing Year | Lift it from them / Close your hand on the sick quarter / *Let their healers learn* |
| Age of Marble | A Hand's Breadth Taller | Send a dream that humbles gently / Break the statue, and the one it flatters / *Let the statue stand* |
| Age of Marble | The Measure of Heaven | Let them find a true pattern / Veil the sky until they forget the question / Crack the great dial / *Let them measure. Be measurable.* |
| Age of Wonders | The Singing Stone | It is my gift. Teach them its use. / It is not for mortal hands / *They found it. It is theirs.* |
| Age of Wonders | The Lean Years | Open the hand of the earth / The temples eat first / *They have councils. Let them count.* |
| Age of Wonders | The Last Request of the hero | Set the hero among the stars / Let the hero's blood rule after / *Let a mortal end be enough* |
| Age of Aether | The Aetherion | Lay the capstone yourself / Forbid the last stone / *Let them build their ladder* |
| Age of Aether | The Titan Wakes | Stand before your people / Break it to your will / *This trial is theirs. Stand aside.* / Stand with the Titan |
| Age of Aether | The Last Night | Lend them your fire / First they kneel. All of them. / *The Aetherion is theirs. Let it speak.* |
| Age of Aether | The City Kneels | Stay the Titan's hand. Let them live beneath two thrones. / *No mercy. Finish it.* / Turn on the Titan, now, while its back is to you |
| any | Held, Not Dead | Give them back their shape / Let them go / *Leave them to the years* |
| any | The Stranger Among Them | Let her see what you are / Show her why one does not point at gods / *Be only an animal* |

</details>

### What the people call you

From your deeds and answers the chronicler works out what kind of god you are to this people. It changes whenever you
do, and it changes the wording of later chapters, the choices of the finale and the ending.

| Path | The people know you as | In the chronicler's words |
|---|---|---|
| **The Shepherd** | beloved | They speak your name the way they speak of bread and of morning. You answer, and so they ask; you mend, and so they trust. A people held in an open hand. |
| **The Tyrant** | dreaded | They speak your name quietly, and never after dark. Their obedience is perfect, their roofs are low, and their children learn early where not to look. A people held in a closed fist. |
| **The Absent** | outgrown | They speak your name less each year. They have learned to count, to store, to mend their own. Whether you set them free or merely let them go, they are walking on without you. |
| **Unwritten** | unknown | They do not yet know what kind of god you are. Neither, I think, do you. Every deed is a line in an account that is still short. |

Mercy, answered prayers, healing and devotion lead toward the Shepherd; harsh answers, slaughter, cataclysms and
dread toward the Tyrant; silence, ignored prayers, long quiet and the people's hubris toward the Absent. The
Chronicle (`J`) shows the chapter, your path in words with the three leanings, pending omens, the journal by chapter,
the peoples you watched before and every tip given so far.

## The Titan

In the Age of Aether the sacred mountain wakes. When the Aetherion is finished (or you laid its capstone yourself) and
the mountain has given its warnings, or simply once the final age has run long enough, a Titan stands up out of the
mountain: 90 metres tall, older than the gods, walking toward the light of the capital. This is the finale.

**The Titan Wakes** asks what you are, now that it matters:

- *Stand before your people*: Devotion surges · the city fights with your strength in it.
- *Break it to your will*: The Titan is wounded and slowed · the city learns what its god is. (Offered only when the people call you the Tyrant, or their Dread is 45 or more.)
- *This trial is theirs. Stand aside*: The city trusts its own machines · hubris soars. This is what silence chooses.
- *Stand with the Titan*: You turn on the city. There is an ending down this road, too.

If you stand with the city or stand aside, **The Last Night** comes as it nears the walls:

- *Lend them your fire*: Every defender fights like a hero · the Titan is wounded.
- *First they kneel. All of them*: The Titan is gravely wounded · hubris is broken · great dread.
- *The Aetherion is theirs. Let it speak*: Aether −20 · the citadel's beam wounds the Titan · hubris soars. This is what silence chooses.

If you side with the Titan, **The City Kneels** asks what becomes of the city:

- *Stay the Titan's hand. Let them live beneath two thrones*: The city survives in thrall · the Titan becomes yours · an ending.
- *No mercy. Finish it*: The city is to be unmade · an ending. This is what silence chooses.
- *Turn on the Titan, now, while its back is to you*: The Titan is gravely wounded · you stand with the city after all.

### Fighting it

The Titan is hard whatever your level, but never through time: every blow lands at once, as often as you like. What makes it hard:

- **Great strength**: 60,000 health, and no single blow cuts much deeper than 1.5% of it.
- **Elder hide**: it hardens against any kind of harm that keeps hurting it (bolts, fire, earth, sea, wind, death, the pit, beasts) and forgets as other harm lands. **Vary your attacks**: a god who mixes powers wears it down several times faster than one who repeats one. Thunderbolts and the Gate of Tartarus are resisted outright as well.
- **Stone armour**: at two thirds and at one third of its strength it girds itself in stone worth 6% of its strength, which must be broken before its flesh is touched again. In its last third it hurls mountains twice as often.
- **Staggered**: a heavy blow (at least 1.5% of its strength) makes it reel for 5 seconds, holding its ground and hurling nothing. A god who keeps striking keeps it from the walls.
- **The word**: Banish and Possess are refused until it is worn down to 25% of its strength; the refusal tells you where it stands.

Your creatures and the city's own defenders fight it too. It does not destroy the whole city: it brings down at most
12% of the standing buildings in a day and 40% in all, then, having made its point, walks back to its mountain.
It also turns back after 3 days in the city with no one fighting it, after 24 days of stalemate, or (from the 4th day) once
the defenders have worn it below 60% of its strength while you have not struck it for a while. While you keep fighting it, it fights on
to the end. If you sided with it, these limits are lifted: that ruin is your will (it gives up only after 40 days).

However the Titan leaves the world, felled, banished or turned back, the trial is over and the tale goes on to its ending.

## Endings

**Every ending is a victory.** Saving your people is a win; so is ending them on purpose; so is letting them fall.
A people's end is a finished work, never a punishment.

| Ending | Reached when | Reward | The people |
|---|---|---|---|
| **Apotheosis**: The Golden Eternity | The Titan is gone and your people endure, and they know you as the **Shepherd**. | 1,500 Grace | endure |
| **The Dread Throne**: They Live Because You Allow It | The Titan is gone and your people endure, and they know you as the **Tyrant**. | 1,500 Wrath | endure |
| **The Free City**: A People Who Need No Gods | The Titan is gone and your people endure, and they know you as the **Absent**. | 1,500 Wonder | endure |
| **The Pact of Stone**: The Two Thrones | You sided with the Titan and stayed its hand: the city lives on beneath two thrones. | 1,500 Wonder | endure |
| **Titanomachy**: The Elder Dawn | You sided with the Titan and the city was unmade. | 1,500 Wrath | are gone |
| **Kataklysm**: The World Unmade | You ended your people yourself, or used a power that ends the world. | 1,200 Wrath | are gone |
| **The Lost People**: A Count That Ended | Your people died of anything else: famine, plague, monsters, the Titan. | 1,200 Wonder | are gone |

The reward is weighted by the life it closes: from a twentieth to the whole of it, as 0.05 + days lived ÷ 25 + age × 0.16.
A people that lived about a month (24 days) gives all of it; a camp of shelters ended at once gives
5%, and one that lasted a week in the Age of Stone 33%. Ending a people is always worth something, but it is not the fastest road to level 30.

The three survival endings are told over the city as it really is. If fewer than 70% of the people or of the standing
buildings came through the Titan's trial, the epilogue counts the cost; below 30% it is a remnant among ruins, with
its own titles: *Apotheosis: The Embers Kept*, *The Dread Throne: A Throne of Rubble*, *The Free City: Free, and Very Few*.

The ending screen shows an epilogue written from your run (your path, the name the people gave you, the rival, the
hero, the king, the Titan), the run's statistics, and your chronicle of peoples. Then you choose:

- **Shepherd a new people**: pick one of the four peoples; you keep every level and power.
- **Keep watching over them** (or **Walk the silent world** when they are gone, unless the world itself was unmade).
- **Return to the title**: the world is saved first (or, with autosave off, you are asked).

## When a people falls

When the last of your people dies, by your hand or by misfortune, the run reaches its ending (Kataklysm, The Lost
People, or Titanomachy if you sided with the Titan) and **the loss is permanent**. The moment it happens the ended world is written into the run's own numbered
slot, into the autosave (when autosave is on, or when it holds this same run) and into the quick save (when it holds
this same run), so Continue and `F9` cannot bring them back. Saves you made yourself in other numbered slots are yours
and are left alone; the ending card tells you where the end was written.

**You are not lessened.** Your god moves on to a new people with everything it has become: level, experience on all
three tracks, skill points and aspects, every power and its mastery, every animal form, renown, deeds and the
chronicle of the peoples you have watched over. Choose **Shepherd a new people** on the ending screen, pick one of the
four peoples, and a new world rises (with a new seed) in the same save slot. Only the body you were wearing is left
behind.

## Settings and accessibility

Settings are reached from the title screen or the pause menu, and are kept in your browser. **Reset all settings**
(Gameplay tab) returns everything, key bindings included, to the defaults; saved worlds are not touched.

**Graphics**

| Setting | What it does | Default |
|---|---|---|
| **Quality** | Auto, Low, Medium, High, Ultra. Auto measures your machine and settles on the best level that stays smooth (see [Performance](#performance)). | Auto |
| **Miniature focus** | A soft tilt-shift blur at the edges of the god’s-eye view, as if the world were a model on your table. | on |
| **Hold the light** | Freeze the visible time of day where it is now. The calendar and the mortals carry on regardless. | off |
| **Show frame rate** | A small frames-per-second counter in the corner. | off |
| **Interface size** | Scales every panel, button and label. (80% to 150%) | 100% |

**Audio**

| Setting | What it does | Default |
|---|---|---|
| **Master volume** | (0% to 100%) | 80% |
| **Music** | The orchestral score. (0% to 100%) | 70% |
| **Effects** | Thunder, powers, creatures, the works of mortals. (0% to 100%) | 80% |
| **Ambience** | Wind, sea, rain, birds and the murmur of the city. (0% to 100%) | 70% |
| **Mute everything** | Silence all sound without losing your volume settings. | off |
| **Sound captions** | Describe important sounds in a line of text at the foot of the screen. | off |

**Controls**

| Setting | What it does | Default |
|---|---|---|
| **Camera speed** | How fast the view pans and turns. (×0.4 to ×2.5) | ×1 |
| **Pan at screen edges** | Move the view when the pointer touches the edge of the window. | off |
| **Invert zoom** | Reverse the direction of the mouse wheel. | off |

Below these, every keyboard action can be given up to two keys (choose a key, press its replacement; `Esc` cancels,
`Backspace` clears; a key taken from another action is named), and every gamepad button can be rebound. Each list
has its own reset button.

**Accessibility**

| Setting | What it does | Default |
|---|---|---|
| **Text size** | Enlarge text without enlarging the panels around it. (90% to 140%) | 100% |
| **High contrast** | Solid panels, brighter rules and stronger text. | off |
| **Dyslexia-friendly type** | A plainer typeface with more generous letter and line spacing. | off |
| **Reduce flashing** | Soften lightning, impacts and other sudden flashes of light. | off |
| **Reduce motion** | Remove interface animation and camera shake. | off |
| **Hold to channel** | On: hold the button to keep shaping land or sweeping a beam. Off: click once to begin and once more to stop. | on |
| **Colour vision** | Standard, Protan, Deutan or Tritan: adjusts the good / bad / warning colours. Icons and words always accompany colour. | Standard |

**Gameplay**

| Setting | What it does | Default |
|---|---|---|
| **Offer tips** | Occasional suggestions. They never take control away from you. | on |
| **Pause for omens** | Stop time while a story moment or omen is awaiting your decision. | on |
| **Ask before a ruinous strike** | Once a session, ask before a power that would likely destroy your own people. It never stops you. | on |
| **Autosave** | Keep a rolling autosave every few minutes and when you leave for the title screen. | on |

Other help for different needs: the whole game can be played with a keyboard alone (once focus is inside a menu or
panel, `Tab` walks its controls and `Space` or `Enter` presses the focused one) or with a gamepad alone; any key can be moved; time can be paused or
slowed at any moment and powers still work while it is paused; omens wait for you; and `H` clears the screen.

## Performance

The game draws a living island with weather, water, thousands of trees and a whole city, so it asks a fair amount of
the graphics card. The quality tiers:

|  | **Low** | **Medium** | **High** | **Ultra** |
|---|---|---|---|---|
| Resolution (max pixel ratio) | ×1 | ×1.25 | ×1.5 | ×2 |
| Anti-aliasing | FXAA | 4× MSAA | 4× MSAA | 4× MSAA |
| Shadows | 1024 px, 2 cascades | 1536 px, 3 cascades | 2048 px, 3 cascades | 4096 px, 4 cascades |
| Clouds | flat | volumetric (8 steps) | volumetric (14 steps) | volumetric (22 steps) |
| Post effects | none | bloom | bloom, half-res ambient occlusion, god rays | bloom, full-res ambient occlusion, god rays |
| Textures | half size | full size | full size | full size |
| Trees / grass / particles | 0.45 / 0 / 0.4 | 0.75 / 0.5 / 0.7 | 1 / 1 / 1 | 1.25 / 1.5 / 1.5 |
| Water | flat | waves | waves, reflections | waves, reflections |
| View distance | 2,200 m | 3,200 m | 4,500 m | 6,000 m |

**Auto** (the default) starts at High (or Low if the browser is drawing without a graphics card), watches the
frame times for a few seconds once the world has warmed up, and settles once: an average frame slower than
30 ms drops straight to Low, slower than 19 ms steps one tier down. After that it adjusts the
render resolution between 55% and 100% to aim for about 22 ms a frame, and drops a tier if even the lowest
resolution stays too slow. It never flips back and forth during play.

Tips:

- If the game stutters, choose **Low** or **Medium** yourself; Low is meant to stay usable on integrated graphics.
- Turn on **Show frame rate** (Graphics) to see what a change does.
- Make sure the browser uses your graphics card (hardware acceleration on), and close other heavy tabs.
- **Miniature focus** off saves a little.
- At high game speeds (8× and 16×) the simulation does more work per second. On a slow machine the world simply runs
  slower than asked rather than freezing; drop to a lower speed if the picture suffers.
- A large **Interface size** or **Text size** is safe on a small window: the HUD first hides a few extras (such as the
  calendar and city name), then shrinks as a whole rather than pushing a control off the screen.

## FAQ

**Do any powers have cooldowns, mana or charges?**
No. None, ever. Levels decide what you know; use and aspects decide how strong it is.

**Can I lose?**
No. Every ending is a win, including the ones where your people die. A people's end is final, but your god goes on
with everything it has learned.

**My people died. Can I load an older save?**
Not the autosave, quick save or the run's own slot: the end is written into them at once. A copy you saved yourself in
another numbered slot is still there. But you lose nothing by going on: your levels, powers and forms carry over.

**Why can't I use another god's signature power?**
Signatures belong to their god alone. Every other power can be learned by any god.

**A power is greyed out with a lock.**
It opens at a higher level. The tooltip says which; the [levels table](#levels-cap-30) lists them all.

**My people are stuck in an age.**
Hover the age medal in the top bar for the checklist. Usually they lack a building (ordain or raise it from Divine
Plans), knowledge (Whisper of the Muse and buildings of learning help) or people (food, homes and Blessing of the
Hearth help). If only the crowd is missing, the requirement eases after 10 days.

**The people grumble when I ordain something.**
They are hungry or short of homes and you asked for something else. Ordain food or homes first, raise the building by
divine will instead (it costs them nothing), or ignore it: grumbling is mild.

**I set a monster to guard and it attacked my people.**
Ravaging creatures can slip the leash. Give the order again, banish it, or take the Shepherd of Monsters aspect.

**Where are my saves, and can I move them?**
In your browser's storage. Use Export on the Save/Load screen to get a file, and Import on any other browser or
computer.

**Does the game need the internet?**
No. It never touches the network.

**There is no sound.**
Click or press a key once: browsers start sound only after that. Then check **Mute everything** and the volumes in
Settings → Audio.

**I pressed `H` and everything vanished.**
That hides the interface. Press `H` again.

**I changed my keys and forgot them.**
Settings → Controls → Reset keys to defaults. The How to Play screen always shows your current keys.
