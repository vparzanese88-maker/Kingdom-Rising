# The Story of Eyes of Olympus

A map of the campaign: chapters, beats, branches, the finale and the endings. Owner: **story**
(`src/sim/story/**` is the narrative simulation, `src/ui/story/**` its interface, `tests/unit/story-*.test.js` its tests).

All story text is written for this game. Every ending is a win for the god: a civilization that dies is a finished
work, never a punishment, and the god (level, powers, forms, chronicle) goes on to the next people.

## 1. Shape

- **Six chapters, one per age** (`state.story.chapter` follows `civ.age`). Each opens with a title card (`title_0` … `title_5`).
- **84 beats**: 6 title cards, 47 chapter beats (19 of them *omens* with 2–4 answers) and 31 reactive *deeds* (20 omens and 65 answers in all).
- A beat fires once per civilization (`story.done[id]`). One beat is presented per story tick (1 sim-second), with breathing
  room between them (55 s after a beat, 70 s after an omen, 25 s after an answer); `urgent` beats skip the pacing.
- An **omen** waits in `story.queue` (one at a time). The dialog pauses the world. An omen left unanswered for
  **8 days (one year)**, or its own `timeoutDays` (1–3 for the urgent ones), is answered by silence with its default
  option; that counts toward the ABSENT path. The silent result says how long it waited (`silenceLead`: "A full year
  passed…" only for a year). Answers the silence made are remembered (`story.silenced[beatId]`), so an epilogue never
  credits the god with them (the philosopher of *The Voice in the Temple* left to the scholars "when no god claimed her
  voice", not "whom you sent").
- An omen whose question has gone away (its beat's `stale(c)` is true) is **withdrawn** unanswered (`story:withdrawn`)
  and may be asked again.
- Beats that carry an arc (most omens, the first prayer, the rival's first fire, the hero) are marked `late` and can
  still be told in a later chapter, so the arcs hold together when a people races through an age; the rest belong to
  their age and are simply skipped.

## 2. The three paths

`story.path` is `null` ("Unwritten") until there is enough evidence, then `shepherd`, `tyrant` or `absent`, recomputed
every tick with hysteresis from `story.lean`. Once named, a path holds for at least a day (`PATH_DWELL`, `story.pathT`)
so first impressions do not flicker, unless the lean swings by a landslide (twice the old, and well clear of it). The
god's alignment counts only as it has changed since this people began (`story.align0`): a new people does not inherit
the dread or the love the god earned among the last one. The Chronicle's lean bars start faint, so a first deed does
not read as a settled reputation.

| Path | The people know the god as | Fed by |
|---|---|---|
| **Shepherd** | beloved | merciful answers, prayers answered, healing and bounty, high faith, benevolent alignment |
| **Tyrant** | dreaded | harsh answers, mortals slain, cataclysms, high fear, wrathful alignment |
| **Absent** | outgrown | silence, omens left to time, prayers ignored, long quiet stretches, high hubris |

Every answer carries a lean (10–22 points), an XP award on one of the god's tracks and a real mechanical effect:
resources, faith/fear/hubris, timed civ modifiers (`civ.mods['story_*']`), weather and hazards, buildings damaged or
completed, the rival's attitude, the hero's fate, or an unlocked power or form. The path changes later text (most
beats have per-path wording), the options of the finale and the ending.

## 3. Chapters

Omens are marked **(O)**; the answer silence gives is in *italics*.

### I. Age of Stone — The First Fire
The Watcher and the Watched · The First Prayer · **(O) The First Winter** (fill the pits / the idle shall not eat /
*let winter teach*) · **(O) The Naming** (a name of mercy / of thunder / *no name*; sets `flags.name`) · Nine Stones ·
The Far Fire (first sight of the rival) · Facing the Sunrise.

### II. Age of Bronze — The Furrow and the Shrine
A Straight Line · **(O) What the Shrine Is For** (first fruits / blood / *nothing*; `flags.rite`) · More Than Enough ·
**(O) Salt and Suspicion** (trade / awe / war / *silence*; `flags.rival`, rival attitude) · A Picture in Clay ·
**(O) The Marked Child** (bless / test / *ignore*; chooses the future hero, `flags.hero`, `flags.heroId`) ·
One Voice Above the Others (the first chief, later the king).

### III. Age of Iron — Walls and Oaths
An Inside and an Outside · **(O) The Voice in the Temple** (oracle / cult of dread / *philosopher*; `flags.voice`
shapes temple beats to the end) · The Far Side of the Sea · **(O) The Matter of the rival** (alliance / conquer /
annihilate / *live apart*) · A Tower to Cast a Shadow · **(O) The Trial of the hero** (aid / *alone* / corrupt /
strike down; `flags.heroFate`: champion, selfmade, usurper, struck) · **(O) The Coughing Year** (cure / cull /
*leave it to the healers*; `flags.plague`).

### IV. Age of Marble — The Measure of Heaven
A City That Knows It Is One · The God on the Stage · **(O) A Hand's Breadth Taller** (humble the king / smite /
*allow the crown*; `flags.king`, hubris) · Daughter Cities · **(O) The Measure of Heaven** (reveal yourself to the
astronomers / blind them / shatter the observatory / *let them measure*; `flags.obs`) · What the Academy Teaches ·
The Mountain Hums (first foreshadowing: `flags.tremors`).

### V. Age of Wonders — The Bright Noon
No Shadows at Noon · **(O) The Singing Stone** (give the aether / forbid it / *it is theirs*; `flags.aether`) ·
Small Magics · **(O) The Lean Years** (bounty / tithe / *ration*) · The Bronze Likeness · The Other City (the rival's
fate told) · **(O) The Last Request of the hero** (set among the stars / a dynasty / *a mortal end*; `flags.heroEnd`) ·
Bread at the Tree Line · One Beat in Nine Days (second foreshadowing).

### VI. Age of Aether — What Sleeps Beneath
The Magical Capital · Folded Distance · A Little of Everything You Do · **(O) The Aetherion** (bless the citadel /
forbid it / *watch*; `flags.citadel`) · The Birds Have Left the Mountain · One Dream, Dreamed by All · then the finale.

### Interludes
When the chronicle has been silent for a week (`INTERLUDE_DAYS`, `src/sim/story/interludes.js`) — no beat, omen, deed
or title card — the chronicler writes an **interlude** (`story:beat` with id `interlude`, journalled like any beat): what
holds the city back from the next age (the buildings it still lacks), a rival ahead of it or at war, a city thinned or
grown since the last word, a long peace, the people's faith, or plain life. The topic least lately told comes first and
each has several wordings. They are never chosen and never block anything. A chapter still opens with its title card
before any deed or interlude (`scan` waits for `title_<chapter>`).

### Deeds (any chapter, each once)
**(O) Held in Stone / Held in Other Shapes** (`deed_held`, urgent): every mortal of the people is in another shape
(Gorgon's Gaze, Metamorphosis, a dryad's curse). They are not dead: `living/death.js` holds them (`civ:held`, civSummary
fate 'held in stone'), however long it takes. *Give them back their shape* (all wake; grace), *Let them go* (the
civilization ends by the god's word: `civ:died {cause: 'stone', byGod: true}`, Kataklysm), or, as a year's silence,
*Leave them to the years* (it ends; the god's only if the god changed them). Woken by a cast instead, the omen is
withdrawn; changed again later, it is asked again.
First bolt, first prayer answered, first mortal slain, first healing, rain on request, land reshaped, fire, a creature
summoned, a wild monster, monster slain by mortals, a hero anointed, first temple, a monument, first descent,
**(O) The Stranger Among Them** (a descended god is recognised: reveal / frighten / *slip away*; the shape she saw is
remembered in `flags.strangerForm`, so the omen still names it, with the right article, if it is read after the god has
changed shape), a form changed,
a possession, a resurrection, **the marked child fallen** (the hero dies before the story is done with them:
the song made in a hurry, and the epilogue mourns them), a plague sent, a plague survived, a famine survived, a cataclysm, a massacre, the god
who answers, the god who does not, the quiet sky, the golden year, a level gained, the rival's hill empty.

## 4. The finale: the Titan

Building or blessing the Aetherion (or simply living long enough in the Age of Aether) wakes the Titan beneath
`world.peak`: `sim.api.spawnCreature('titan', x, z, {owner: 'titan', stance: 'ravage', data: {trial: true}})`, an earthquake,
ash weather and the event `story:titan {phase: 'wake'}`.

The Titan of the finale is hard, whatever the god's power, but never through time: no cap per day, no waiting, no
power that tires or runs dry (`src/sim/beasts/elder.js`). Every blow lands at once; what makes it hard is:
- **Great strength**: 60 000 health, and a single blow tells ever less past 1.5% of it (a soft cap per blow, not per day).
- **Elder hide**: it hardens against the kind of harm that keeps hurting it (bolts, fire, earth, sea, wind, death, the
  pit, beasts) and forgets it as other harm lands; thunderbolts and the pit of Tartarus are also resisted outright.
  A god who varies the attack wears it down several times faster than one who repeats a single power.
- **Phases**: at two thirds and one third it girds itself in stone, armour worth 6% of its strength that must be broken
  before its flesh is touched again (the crossing blow stops at the line); in its last third it hurls mountains twice as often.
- **Staggered**: a heavy blow of the god's (≥ 1.5% of its strength) makes it reel for 5 s: it holds its ground and hurls
  nothing while it reels, so a god who keeps striking keeps it from the walls and saves the city.
- **Its share**: a monster of the world breaks a share of a city, not the city (`src/sim/beasts/rampage.js`): the Titan
  brings down at most 12% of the standing buildings in a day and 40% in all, a wild monster 5% a day and 15% in all
  (then, glutted, it turns back to the wilds). Siding with the Titan lifts the bound (that ruin is the god's will).
- **The word**: Banish and possession are refused while its strength is above a quarter; the refusal and its codex entry
  say so and give its current strength ("Break it to 25% (it stands at 77%)").
Measured on the seed-7 capital (scratchpad titan probes): a varied barrage of ten powers fells it in about 90 casts, the
Master Bolt alone in about 190; with no god it turns back after about 11 days, the city badly hurt.

**(O) The Titan Wakes** — defend the city / bind the Titan to your will / *stand aside* / **side with the Titan**.

- Defend, bind or stand aside: **The March**, then **(O) The Last Night** (lend your fire / name your price /
  *let it be theirs*). The trial ends when the Titan falls, or turns back to its mountain: after 24 days of stalemate;
  after three days in the city with no god fighting it (it has made its point); once it has broken its share of the
  city (glutted); or (from the fourth day) once the city's defenders have worn it below 60% of its strength while the
  god has not struck it for half a day. A god who is fighting it fights on to the end. Turned back, it walks home
  (`creature.data.leave`) and the mountain closes over it when it gets there (or after four days on the road): the
  trial ends weary. (Siding with it changes all of this: it then gives up only after 40 days.)
- Side with the Titan (`flags.sided`): **(O) The City Kneels** — spare them under two thrones / no mercy / betray the Titan.

If no creature system is present the trial resolves by itself after three days, so the campaign cannot deadlock.

## 5. Endings

`state.story.ending` is set once, `story:ending {endingId, ending}` is emitted, XP is awarded and exactly one record
is appended to `state.god.chronicle`.

Every ending is a win and pays its reward (1500 XP for the Titan endings, 1200 for Kataklysm and for the Lost People),
weighted by the life it closes: `0.05 + days lived / 25 + age × 0.16`, between a twentieth and the whole of it
(`endingWeight` in `src/sim/story/endings.js`). A capital of the last age, or any people that lived a month, gives
all of it; a camp of shelters ended within its first hour gives a twentieth (a day-old tribe about a tenth), and the young-god boost that speeds a new
god's first levels is not applied to it. Ending a people is always worth something, but it is not the fastest road to
level 30.

| Id | Title | Reached when |
|---|---|---|
| `apotheosis` | **Apotheosis** — The Golden Eternity | the Titan falls and the path is Shepherd |
| `dread_throne` | **The Dread Throne** — They Live Because You Allow It | the Titan falls and the path is Tyrant |
| `free_city` | **The Free City** — A People Who Need No Gods | the Titan falls and the path is Absent |
| `titan_pact` | **The Pact of Stone** — The Two Thrones | the god sided with the Titan and spared the city |
| `titanomachy` | **Titanomachy** — The Elder Dawn | the god sided with the Titan and the city ended |
| `kataklysm` | **Kataklysm** — A People Unmade / The World Unmade | `civ:died {byGod: true}`, or a world-ending power (`story.flags.worldEnded`) |
| `lost_people` | **The Lost People** — A Count That Ended | the people died of anything else (famine, plague, monsters, the Titan) |

A survival ending (Apotheosis, the Dread Throne, the Free City) is told over the city as it is: its **shade**
(`story.endingShade`, `survivalShade` in `endings.js`) compares the living and the standing buildings with the city the
Titan found. Above 70% of both it reads as written; below that the epilogue counts the cost (*scarred*); below 30% it
is **pyrrhic**: The Embers Kept, A Throne of Rubble, Free and Very Few — a remnant among the ruins, never a golden age.
The rival, the hero and the god's name in the epilogue are read from the world at the end (the rival destroyed, at war
or apart; the hero alive, dead or still young), and a path the people never had the time to settle on is left unnamed.

**Kataklysm is told by what the god's hand did over time** (`kataklysmHand` in `endings.js`, kept in
`story.endingHand`), never as "on purpose" after one stroke. The tracker counts **killing strokes**
(`story.run.killCasts`: casts after which at least one of the god's people died by the god's hand; one cast and the
hazards it leaves count once) and the time of the last (`marks.lastKill`):

| Hand | When | Subtitle · kicker |
|---|---|---|
| `stroke` | one killing stroke | A People Unmade · "One stroke of your hand ended them" (the epilogue: "Whether you meant it, or only wished to see what your hand could do, I cannot say") |
| `few` | two or three, all within a day of the first | A People Unmade · "A few strokes of your hand ended them" |
| `deliberate` | more, or spread over time (or no stroke on record) | A People Unmade · "By your hand, stroke after stroke" |
| `world` | a world-ending power | The World Unmade · the original "on purpose" wording |

The ending screen shows an epilogue assembled from the run (path, the name the people gave the god, the rite, the
voice in the temple, the rival, the hero, the king, the observatory, the plague, the Titan), the statistics of the run
and the god's chronicle of peoples, then three ways on: **shepherd a new people** (pick one of the four;
`game.nextCivilization({peopleId})`), **keep watching** this world, or **return to the title**.

## 6. Counsel (tips)

39 one-line tips (`src/sim/story/tips.js`; one of them, `creature_turned`, is offered by the creature module through
`sim.api.showTip` when a guard monster slips its leash), each shown once per god (`god.seenTips`, mirrored in
`story.flags.tip_<id>`), emitted as `tip {id, title, text, template}` (`template` keeps `{key:action}` tokens for a UI that knows the
player's bindings: `keyedTip(template, input.bindingLabel)`; `text` has the default keys) no more often than every 35 s, and listed again in the
Chronicle panel under "Counsel given". They teach the controls and systems at the moment they first matter. Tip text
stays under about 140 characters (the HUD tip box shows four lines). Among them:
- `build`: **Divine Plans** (`B`, Shift to raise at once), after a minute and a half, or from 45 s if the people lack
  homes (`c.housingShort()`); `council`: the **Council** (`K`), after the build tip, from 180 s, or 150 s if homes run short.
- `city_killer` ("A killing stroke"): shown the first time the player arms or casts a power that can end a young people
  (`danger: 'city'` in `src/sim/data/powers.js`, or a world-ender), through `sim.api.warnPower(powerId)` (the story UI
  calls it on `ui:powerSelected`) and the tracker on `power:cast`. A warning before the stroke, never a limit.

## 7. Interface

- **Omen dialog**: pauses and opens by itself (setting `autoPauseOmens`), keys 1–9 answer, "Decide later" leaves the
  "An omen awaits" seal above the hotbar. After an answer the card turns over and tells what came of it.
- **Banners** narrate beats without a choice; **title cards** announce each age with its new way to travel. Banners
  sit at the top centre (`.eos-top`, under any HUD toast or banner there) and never take a click meant for the world:
  the card lets the pointer through (`pointer-events: none`), turns see-through while the cursor is over it, and only
  its Dismiss button is clickable (hovering it holds the card).
- **Chronicle panel** (`J`): chapter, path in words with the three leanings, pending omens, the journal by chapter,
  the peoples watched before, the counsel given.
- **Ending screen** with the people picker.

## 8. For other modules

- `sim.api.choose(beatId, optionId)` (also `sim.choose`), `storyBeat(id)`, `storyPending()`, `storyPath()`,
  `storyChapter()`, `storyEnding()`, `showTip(id)`, `warnPower(powerId)` (the one-time killing-stroke tip).
- From other modules the story reads: `sim.api.powerFootprint(powerId, x, z)` (divine: the reach of a cast, the people and
  buildings inside it, the Trident's wound path, `lethal`), `sim.api.prayerAnswers(prayer)` (living: the powers that
  answer a prayer, known ones first), and the `note` on `power:cast` (a gift that touched no one says so).
- Text tokens: `{god} {city} {people} {hero} {rival} {king} {voice} {form} {aform} {stranger} {age}`, pronouns, and
  `{a:key}` / `{A:key}` for any token with its article ("an owl", "a horse", "an agora"; `src/sim/story/grammar.js`).
- Events: `story:beat {beat}`, `story:choice {beatId, optionId, silent, title, label, result, tone}`,
  `story:path {path, prev}`, `story:titan {phase, x, z, id}`, `story:ending {endingId, ending}`, `tip {id, title, text}`.
- Debug: `sim.debug.story = {trigger(beatId), setPath(path), endRun(endingId), wakeTitan(), ids(), tip(id), endings}`.
- URL: `?nostory=1` silences the story UI (omens then resolve by silence).
