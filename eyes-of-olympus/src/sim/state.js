// THE GAME STATE — single source of truth, plain serialisable data (typed arrays allowed inside world).
// Everything on screen is derived from this object. Renderers read it, the simulation mutates it.
// PURE JS: no DOM, no three.js.
//
// Only the simulation agents (src/sim/**) may add fields here. If you add one, document it in the typedef.
import { generateWorld } from './world.js';
import { GOD_BY_ID } from './data/gods.js';
import { POWERS, STARTING_POWERS } from './data/powers.js';
import { TIME } from './data/ages.js';

export const STATE_VERSION = 1;

/**
 * @typedef {Object} GameState
 * @property {number} version
 * @property {number} seed
 * @property {number} nextId            monotonically increasing id source (use newId(state))
 * @property {number} rngState          state of the simulation RNG (see sim.rng)
 * @property {TimeState} time
 * @property {import('./world.js').World} world
 * @property {WeatherState} weather
 * @property {Civ} civ                  the player's chosen civilization (civId 0)
 * @property {Person[]} people          every living (and recently dead) mortal, all civs
 * @property {Building[]} buildings     all buildings, all civs (b.civId)
 * @property {Road[]} roads
 * @property {Creature[]} creatures     mythological creatures
 * @property {Fauna[]} fauna            ordinary animals
 * @property {Rival[]} rivals           other mortal settlements (civId ≥ 1)
 * @property {Hazard[]} hazards         active area effects: fires, storms, blessings, plagues …
 * @property {Boat[]} boats             boats and ships of the mortals (rendered by structures)
 * @property {Prayer[]} prayers
 * @property {GodState} god             the player's god — persists from civilization to civilization
 * @property {StoryState} story
 * @property {Array<{day:number,year:number,text:string,kind:string}>} log   rolling event log (newest last, capped)
 * @property {Object} [living]          the living world's own persistent store (herds, pens, parties on the road, threat director,
 *            prayer and faith timers, death tally) — created on demand and described in src/sim/living/util.js; nobody else writes it.
 *            Saved fields of note: said[] (the last 40 chronicle lines told from the text banks, so fresh() avoids repeats);
 *            director.monsters[] {type, ids[], until} (creatures the threats director loosed on the city and the sim time they
 *            are sated and turn to 'roam'); director.riots / riotT (the riots the city remembers, each fading with a 30-day
 *            half-life from riotT, the sim time of the last: a weary city riots less often, more mildly, and its hubris grows
 *            back slowly; see riotWeariness in living/util.js); faith.mockN (mocking lines in a row of a proud city: they slow down as it grows);
 *            sick.strain {until, mix, lethal, deaths, pop0, cap, …} (the running plague strain; it burns out once deaths reach
 *            pop0 × cap: 0.1 in the Age of Bronze, 0.3 from Iron on). deaths.held / heldStone / heldT (every mortal of the people in
 *            another shape, mostly stone, since: held, not dead; living/death.js).
 *            The living world also sets civ.flags.hubris (0..3 tier), neglectShrines, priestsDrift, festivalUntil, placate, exodus.
 *            The divine module sets civ.flags.crisisFamine / crisisPlague / crisisFire / crisisSiege (sim time the crisis was noticed, 0 = none)
 *            and the matching …Help markers (1 once the god did a good deed during it), and person.lost = true on a corpse that is gone for
 *            good (swallowed by the pit or taken through the gate of the underworld: it cannot be resurrected).
 * @property {{strikes:Object[], nextPack:number, witT:number, assist:Object|null, wilds?:boolean, wildT?:number, tipTurned?:boolean,
 *            springLog?:Array<{x:number,z:number,t:number}>}} [beasts]
 *            the creature module's own store (missiles in flight, pack ids, witness timer, wild-visitor director: wilds = false switches it
 *            off, wildT = sim time of the next visit; tipTurned only when no story is running; springLog = where and when a struck spring
 *            was last told in the chronicle, at most one line per 30 days within 260 m) — created on demand; see src/sim/beasts/registry.js.
 *
 * @typedef {Object} TimeState
 * @property {number} t         simulated seconds since the run began
 * @property {number} day       whole days elapsed (0-based)
 * @property {number} dayPhase  0..1 (0 midnight · 0.25 sunrise · 0.5 noon · 0.75 sunset)
 * @property {number} year      1-based
 * @property {number} season    0 spring · 1 summer · 2 autumn · 3 winter
 * @property {number|null} seasonLock  if set (Demeter), season is forced to this value
 *
 * @typedef {Object} WeatherState   Global weather. Renderers and audio read these every frame.
 * @property {'clear'|'cloudy'|'rain'|'storm'|'snow'|'fog'|'drought'|'ash'} kind
 * @property {number} cloud     0..1 cloud cover
 * @property {number} rain      0..1 precipitation intensity (rain)
 * @property {number} snow      0..1 snowfall intensity; snowCover: 0..1 ground snow
 * @property {number} snowCover
 * @property {number} fog       0..1
 * @property {number} wind      m/s;  windDir: radians
 * @property {number} windDir
 * @property {number} temp      °C
 * @property {number} lightning 0..1 rate of ambient lightning
 * @property {number} wetness   0..1 ground wetness (dries out);  drought: 0..1
 * @property {number} drought
 * @property {number} darkness  0..1 extra sky darkening (ash, world's end, eclipse)
 * @property {number} sunBoost  −1..1 (Apollo: drive night into day / dim the sun)
 * @property {number} [divineDark]  @property {number} [divineSun]   the divine module's own share of darkness / sunBoost (it eases its
 *            hazards' ash and sunlight in and out through these, so another writer of the two fields is never fought); src/sim/divine/index.js
 * @property {{kind:string, until:number}|null} forced   god-imposed weather and the sim time it lapses (Infinity = until changed)
 * @property {string} natural   the weather module's planner (src/sim/weather/model.js): the natural front now in the sky
 * @property {number} frontT0  @property {number} frontUntil   sim times the natural front began / will end
 * @property {number} frontVar  0..1 severity of this front   @property {string} nextKind  the front that will follow (a forecast)
 * @property {number} windBase  prevailing wind direction of this front (rad)   @property {number} seasonTemp  eased seasonal mean (°C)
 * @property {number} seasonSeen  the season the planner last saw   @property {number} snowfalls  snow fronts so far this winter
 * @property {number} boltIn  seconds to the next natural lightning strike
 * @property {number} darknessHold  @property {number} sunBoostHold   sim time until which darkness / sunBoost are held (0 = not held)
 *
 * @typedef {Object} Civ
 * @property {number} id  0 for the player's civilization
 * @property {string} name  @property {string} peopleId
 * @property {number} age   index into AGES
 * @property {number} ageProgress 0..1 toward the next age
 * @property {boolean} alive
 * @property {{x:number,z:number}} center  @property {number} radius  current settled radius (m)
 * @property {{food:number,wood:number,stone:number,metal:number,marble:number,knowledge:number,aether:number}} res
 * @property {number} storage   food storage capacity
 * @property {{pop:number,adults:number,children:number,housing:number,faith:number,fear:number,hubris:number,
 *             happiness:number,health:number,soldiers:number,defense:number,foodPerDay:number,births:number,deaths:number,
 *             peakPop:number, sick:number}} stats        faith/fear/hubris/happiness/health are 0..100 averages
 * @property {number} travel    travel tier unlocked (0..5, usually = age)
 * @property {number|null} leaderId
 * @property {boolean} atWar
 * @property {Object<string,number>} flags   misc sim flags. Civ core: axis (rad, street-grid bearing) · day (last day processed) · cq (citadel
 *            precinct quadrant) · hadLeader · threat (hostile people/creatures in sight of the town) · noCoast (day until which no shore
 *            site is sought) · ageDay (day the current age began) · outposts (isles settled) · outpostDay ·
 *            foodBias (1..2.5: how many more fields and farmers the council plans for, learned from the food trend) · foodY (yesterday's
 *            food store, for that trend) · famineTradeDay (last day stored goods were traded for grain) · newcomers / newcomerDay
 *            (settlers drawn by the city's renown, waiting to arrive together, and the day the last group came) ·
 *            cad1 / cadF / cadC / cad2 / cadG (seconds into the civ core's 1 s, fire, council, 3 s and grid cadences; they start
 *            staggered so the heavy ones fall on different steps) · cadA (seconds left until the council hands out homes and
 *            work, one second after it plans; absent in older saves, which are re-staggered on load) and
 *            fAcc / fT / fRate (food produced in the open window, its age in seconds, and the rolling food rate per day) — the
 *            civ core's timing, copied at the end of every civ step and read back after a load so a loaded run keeps its rhythm.
 *            plan (the town plan, townplan.js: {v, rows, alleyU, alleyV, pu, pv}, or {rigid: true, …} for a town from before
 *            organic streets; saved so the streets stay where they were whatever the god does to the ground) ·
 *            readyDay (the day everything the next age asks for but the crowd was first in place; absent otherwise) ·
 *            popNeed (the crowd the next age asks for today: eases after a wait, civ/ages.js popNeed; the HUD shows it) ·
 *            treeBurn ({tree id: sim time it burns out}, so a forest fire continues identically after a load) ·
 *            noRoute ([building id]: outlying works no road could be found to; not tried again) ·
 *            sunkRoads ({street key: ground height it sank from}: street pieces taken up because the ground fell from under
 *            them (civ/ground.js); not laid again until the ground there returns within 2 m of that height).
 * @property {Object<string,CivMod>} mods    named multipliers contributed by any system; the civ core multiplies all live entries.
 *            e.g. civ.mods.golden = {work:1.5, health:2, until: t+960};  civ.mods.fear = {work:0.8}.  Entries with until < time.t are dropped.
 *            Keys understood by the civ core: work (all production & building), farm, births, speed (walking), health (disease resistance,
 *            healing), defense, faithDecay, knowledge, trade, hunger (food consumption).
 * @property {number} foundedDay
 *
 * @typedef {Object} CivMod  @property {number} [until] sim time when it lapses (omit = until removed) — plus any multiplier keys
 *
 * @typedef {Object} Boat @property {number} id @property {number} civId @property {'raft'|'fishing'|'galley'|'trireme'|'skyship'} kind
 * @property {number} x @property {number} z @property {number} y @property {number} heading @property {number} speed
 * @property {number} [safeUntil]  sim time until which sea monsters leave it alone (set by the dolphin form's "guide")
 *            Civ core bookkeeping (private): home (building id it sails from) · ph, until, tx, tz, dx, dz, a (its current leg).
 *
 * @typedef {Object} Person
 * @property {number} id  @property {number} civId (0 player civ, ≥1 rivals/raiders)
 * @property {number} x  @property {number} z   position (y is terrain height; renderer samples it)
 * @property {number} heading  radians, 0 = +Z, increasing toward +X (use Math.atan2(dx, dz))
 * @property {number} speed    current speed m/s (drives walk cycle)
 * @property {'m'|'f'} sex  @property {number} age  in years (children < 14). The civ core ages its people a year per sim day until 16,
 *            then a year every three days; old age takes them from the late fifties on.
 * @property {string} role   child | idle | forager | farmer | herder | fisher | hunter | woodcutter | miner | builder |
 *                           crafter | priest | scholar | soldier | trader | mage | leader | raider
 * @property {string} task   sim FSM state (free-form; for the inspect panel, e.g. "carrying stone to the granary")
 * @property {'idle'|'walk'|'run'|'work'|'carry'|'pray'|'fight'|'sit'|'sleep'|'cheer'|'cower'|'mourn'|'dead'} anim  ← what the renderer shows
 * @property {number} health 0..100  @property {number} hunger 0..100 (100 = starving)
 * @property {number} faith 0..100   @property {number} fear 0..100
 * @property {number|null} homeId  @property {number|null} workId
 * @property {number} tx  @property {number} tz   current movement target
 * @property {{kind:string,amount:number}|null} carry
 * @property {number} sick 0 = healthy, >0 = severity   @property {number} burning seconds of fire left (0 = not burning)
 * @property {boolean} hero   @property {string} name
 * @property {{skin:number,hair:number,cloth:number,height:number,build:number}} look  indices into renderer palettes; height/build ≈ 0.9..1.1
 * @property {{kind:'pray'|'cheer'|'cower'|'flee'|'mourn'|'riot'|'muster'|'gather', until:number, x?:number, z?:number}|null} urge
 *            An overriding impulse set by ANY system (faith, threats, powers). The civ core's person FSM obeys it until time.t > until
 *            (flee: run away from x,z · pray/cheer/mourn/gather: go to x,z if given, then play that anim · cower: stay put · muster: soldiers rally at x,z).
 * @property {null|'beast'|'tree'|'stone'} shape   metamorphosis: transformed mortals are inert (stone/tree) or wander (beast)
 * @property {number} [shapedT]   sim time the shape was taken (living/census.js holds the shaped as part of the people for a while)
 * @property {boolean} alive  @property {number} deadT  sim time of death (corpses linger ~2 days, enabling Resurrect)
 * @property {string} [cause] cause of death
 *            Civ core bookkeeping on people of civ 0 (private to src/sim/civ, saved with the person): act, ph, until, end, dur, an, ref, t0
 *            (the activity in hand) · load, lk, keep, trek (goods gathered, not yet stored) · spouse (person id) · out (outpost isle + 1)
 *            · stuck, bd, av, fail (steering) · bv (the way round by a bridge: [near end x, z, far end x, z, phase 1|2, the target x, z it
 *            was chosen for], nav.js) · vt, vt2, uk, fk (timers and keys).
 * @property {number} [fallD]  divine: metres the ground has dropped from under this mortal in the present heave, since
 *            [fallT] (sim time of the last stroke; a pause of a second starts a new count). 3 m wounds, 7 m kills (divine/env.js).
 * @property {boolean} [lost]  the body was swallowed (Tartarus): it leaves no corpse to mourn or raise
 * @property {number} [immune]  living world: sim time until which the mortal cannot catch the sickness again
 * @property {boolean} [sickGod]  living world: the sickness was sent by the god (a death from it counts as the god's)
 * @property {number} [party]  living world: id of the travelling party (raid, caravan, exodus) this mortal marches with
 * @property {number} [town]   living world: rival id whose townsman this is
 *
 * @typedef {Object} Building
 * @property {number} id  @property {string} type (BUILDINGS id)  @property {number} civId
 * @property {number} x  @property {number} z  @property {number} y  ground height when placed  @property {number} rot radians
 * @property {number} progress  0..1 construction  @property {number} hp  @property {number} maxHp
 * @property {'site'|'active'|'burning'|'ruin'} status   @property {number} fire 0..1 intensity when burning
 * @property {number} seed   per-building random for visual variation
 * @property {number} blessedUntil  sim time
 * @property {Object} data   type-specific (ring walls: {radius}; linear: {x2,z2}; farms: {growth 0..1, stock food awaiting the reapers}; etc.)
 *            Civ core: need {res: amount still to deliver}, total, p0 (construction sites) · up (1 = being rebuilt in place as its
 *            upgrade; still lived in) · ruinT (sim time it fell) · raw (1: fell before it ever stood; cleared within a minute) · shift (m of ground movement lately) · out (outpost isle + 1; 99 = exhibit)
 *            · show (1 = debug showcase piece: no part in the town's life) · sunk (ring walls and the aqueduct: metres their
 *            line's ground has sunk under the god's hand; at 4 m the work falls, civ/ground.js).
 *            Data flag `fireproof` (data/buildings.js, the Great Hearth): never set alight and never worn by flames.
 * @property {boolean} [floating]  rendered levitating (aether age)
 *
 * @typedef {Object} Road  @property {number} id @property {number} ax @property {number} az @property {number} bx @property {number} bz @property {number} tier 0 path · 1 cart road · 2 paved
 *            (straight segments; the civ core also keeps k, its own key for the segment: `s…` street pieces of the town plan,
 *            `r<building id>:<i>` routed roads out to outlying works (ending in 'p' for the straight trodden paths of the Age of
 *            Stone), none on the god's roads, which carry g = 1 · main = 1 on the avenues · alley = 1 on earth lanes that are
 *            never paved · bridge = 1 on an avenue's span over water (≤ 48 m within one block edge, or a river of up to 120 m the town lives on
 *            both sides of: plan.js avenueSpans; the walk grid and the mortals' steering treat its deck as dry ground, nav.js) · sunk (metres
 *            the ground has dropped from under it; at 3 m it is taken up, civ/ground.js))
 *
 * @typedef {Object} Creature
 * @property {number} id  @property {string} type (CREATURES id)
 * @property {number} x @property {number} y @property {number} z  (y is absolute world height — fliers are above ground)
 * @property {number} heading  @property {number} speed
 * @property {'guard'|'roam'|'ravage'|'follow'} stance
 * @property {'god'|'wild'|'titan'|'rival'} owner
 * @property {number} hp  @property {number} maxHp  @property {number} scale  size multiplier (1 = catalogue height)
 * @property {'idle'|'walk'|'run'|'fly'|'swim'|'attack'|'roar'|'cast'|'die'|'sleep'} anim
 * @property {{kind:'person'|'building'|'creature'|'fauna'|'point', id?:number, x?:number, z?:number}|null} target
 * @property {{x:number,z:number}|null} order   god-given move order
 * @property {number} homeX @property {number} homeZ
 * @property {boolean} possessed  @property {boolean} alive  @property {number} deadT  @property {number} bornT
 * @property {Object} data   owned by src/sim/beasts (records pushed with data {} are filled in on their first step). Read-only for others:
 *            air (flier is airborne) · bank, pitch (rad, flier attitude) · pack (flock/herd id, 0 = none) · power (damage multiplier)
 *            · heads (hydra neck count, grows) · mode ('idle'|'fight'|'flee'|'go'|'escort'|'patrol'|'wander'|'march'|'detour'|'duty'|'work'|'rest')
 *            · frozen (true = no AI until commanded) · grow (rebirth growth in progress) · rebirths (phoenix) · turned (slipped its leash)
 *            · chase {id, best, t0} (progress on a mortal it is running down) · shun [{id, until}] (mortals that outran it, let be).
 *            · the Titan of the finale (beasts/elder.js): phase (1..3), girdHp (stone armour left), staggerUntil,
 *            hab {kind: share of maxHp} (what it has hardened against), godT (the god's last blow), taken {kind: hp}.
 *            May be SET by a spawner through spawnCreature's o.data: marchX, marchZ (a ravager's destination), frozen,
 *            trial (the story's Titan: it endures, see elder.js).
 *
 * @typedef {Object} Fauna
 * @property {number} id @property {string} type (FAUNA id) @property {number} x @property {number} z @property {number} y
 * @property {number} heading @property {number} speed @property {'idle'|'walk'|'run'|'graze'|'attack'|'fly'|'dead'} anim
 * @property {number} hp @property {number} herd  herd id  @property {boolean} alive  @property {number} deadT
 * @property {number|null} penId  building id if domesticated
 * @property {number} [ox] @property {number} [oz]  living world: offset inside the herd (gulls: orbit radius, angle)
 * @property {number} [nt] @property {number} [bt]  living world: next-think time, born time   @property {string} [cause] cause of death
 *
 * @typedef {Object} Rival
 * @property {number} id (≥1) @property {string} name @property {number} x @property {number} z
 * @property {number} pop @property {number} strength @property {number} age
 * @property {number} attitude  −100 hostile .. +100 friendly toward the player's civ
 * @property {'peace'|'war'|'ally'|'vassal'|'destroyed'} relation
 * @property {boolean} alive
 * @property {Object} [ai]  living world: temper, timers, build queue, cached route (src/sim/living/rivals.js). Its mortals carry
 *            civId = rival.id (townsfolk also p.town = rival.id; anyone on the road p.party = party id). civId 90 = brigands,
 *            99 = exiles who have abandoned the player's city — both are driven by the living world, not by the civ core.
 *
 * @typedef {Object} Hazard     An area effect living in the world for a while. (kinds are listed in src/sim/divine/hazards.js)
 * @property {number} id @property {string} kind @property {number} x @property {number} z @property {number} y
 * @property {number} r   radius (m)  @property {number} t0 sim time created  @property {number} dur seconds (Infinity allowed)
 * @property {number} power 0..1+ intensity  @property {'god'|'world'|'creature'|'titan'} source
 * @property {Object} data   per-kind fields (the table HAZARD_KINDS in src/sim/divine/hazards.js) plus, on any kind: powerId (the power
 *            it came from), doom (true on world-enders: neither Aegis nor Mercy holds against it), tk (tick accumulator)
 *
 * @typedef {Object} Prayer
 * @property {number} id @property {string} kind  rain | heal | food | protect | fire | sign | mercy | victory | child | calm
 * @property {number} x @property {number} z @property {number|null} personId
 * @property {number} t0 @property {number} expires  sim times
 * @property {string} text  what they ask, in their words
 * @property {boolean} answered
 * @property {string} [sub]  finer kind (e.g. rain_fire: rain to put out a fire), set by the living world
 * @property {string} [name]  the petitioner's name (the answer names them even if they have died since)
 *
 * @typedef {Object} GodState
 * @property {string} id  GODS id
 * @property {number} level  @property {{grace:number,wrath:number,wonder:number}} xp   lifetime XP per track
 * @property {number} skillPoints  @property {Object<string,number>} aspects  aspectId → rank
 * @property {number} [renown]  marks of renown past the level cap (each one skill point and a title: data/powers.js renownTitle)
 * @property {Object<string,{uses:number,rank:number}>} powers  per-power mastery
 * @property {Object<string,boolean>} unlocked  powerId → known   @property {Object<string,boolean>} forms  formId → known
 * @property {string[]} hotbar  10 power ids ('' = empty)
 * @property {number} alignment  −100 (wrath) .. +100 (grace), rolling
 * @property {Object<string,number>} deeds  lifetime counters: healed, slain, saved, razed, raised, shaped, summoned, prayersAnswered, prayersIgnored, boltsThrown …
 * @property {Array<{name:string,people:string,fate:string,age:number,years:number,ending:string,endingTitle?:string,peopleId?:string,peakPop?:number,path?:string,seed?:number}>} chronicle
 *            (one record per civilization, written by the story when its tale ends; path = the god's path then, seed = that world's seed)
 * @property {Object<string,boolean>} [seenTips]  tip ids this god has been offered (the story never repeats one, even for a new people)
 * @property {GodForm|null} form   non-null while descended as an animal / possessing a creature
 * @property {boolean} manifest   true while the avatar is visible to mortals
 * @property {{x:number,z:number,t:number,powerId:string}|null} lastCast  for the avatar's gestures
 *
 * @typedef {Object} GodForm
 * @property {'animal'|'creature'} kind @property {string} type  FORMS id or CREATURES id @property {number|null} creatureId
 * @property {number} x @property {number} y @property {number} z @property {number} heading @property {number} pitch
 * @property {number} vx @property {number} vy @property {number} vz
 * @property {'idle'|'walk'|'run'|'fly'|'glide'|'swim'|'attack'|'act'} anim
 * @property {boolean} grounded  @property {number} actT  sim/real time of last action (for animation)
 * @property {number} roll  bank angle (rad)  @property {number} speed  ground/air speed m/s  @property {boolean} swim  afloat  @property {boolean} leap  dolphin clear of the water
 * @property {number} actLeft  real seconds of the action animation still to play  @property {string} actId  FORMS action id (or 'creature')  @property {'act'|'attack'} actAnim
 * @property {number} charge  real seconds of the bull's rush left   (held, t0, sigT: controller/reaction bookkeeping of src/sim/beasts/forms.js)
 *            A form is moved only by sim.stepForm(rdt, {moveX, moveZ, sprint, up, down, action, yaw}); with no stick input and the act
 *            pressed, a grounded or swimming body turns to face yaw (the player's view) before it acts.
 *
 * @typedef {Object} StoryState
 * @property {Object<string,any>} flags      (the divine module sets worldEnded: the power id that ended the world, and worldEndedT: sim time)
 * @property {Object<string,string>} done    beatId → chosen optionId ('' if no choice)
 * @property {string[]} queue                beat ids waiting to be shown
 * @property {string|null} path              shepherd | tyrant | absent | null (undetermined)
 * @property {number} chapter
 * @property {string|null} ending            ending id once the run has ended
 * @property {Array<{day:number,year:number,title:string,text:string,kind:string,chapter?:number,beatId?:string|null,choice?:Object}>} journal
 *  Story-owned extensions (created and upgraded by ensureStory in src/sim/story/context.js):
 * @property {{shepherd:number,tyrant:number,absent:number}} scores   leanings added by omen answers
 * @property {{shepherd:number,tyrant:number,absent:number}} lean     total leanings (choices + deeds + hearts), recomputed each story tick
 * @property {Object<string,number>} run   per-run counters: casts, good, bad, slain, died, slainFoes, prayers, answered, ignored, summoned,
 *            descents, monstersSlain, omens, silences, choices, wildSeen, heroes, killCasts (separate casts that slew any of the
 *            people), deed_<type> (deeds by type) and cast {powerId: n}.
 *            Passive deeds (an animal form merely seen, a creature sighted) are not counted as good or bad.
 * @property {Object<string,number>} marks   key → sim time of its first occurrence
 * @property {Object<string,number>} asked   beatId → sim time the omen was put to the god (it falls silent after its timeoutDays)
 * @property {{state:'asleep'|'awake'|'fallen'|'spared', id:number|null, wakeT:number, wakePop:number, abstract:boolean,
 *            slain?:boolean, byGod?:boolean, unmade?:boolean, weary?:boolean, fallT?:number, wakeStand?:number, wakeHousing?:number,
 *            homeX?:number, homeZ?:number, cityT?:number|null, leaveT?:number|null}} titan   the finale (src/sim/story/titan.js)
 * @property {'whole'|'scarred'|'pyrrhic'|null} [endingShade]  how much of the city came through the Titan (survival endings)
 * @property {'world'|'stroke'|'few'|'deliberate'|null} [endingHand]  what the god's hand did to a people it ended (Kataklysm wording)
 * @property {number} [align0]   the god's alignment when this people began (the path weighs only what changes after)
 * @property {number} [pathT]    sim time the path last changed (it holds at least a day once named)
 * @property {number} [startLevel]   the god's level when it came to this people
 * @property {number} [lastWordT]    sim time the chronicler last told anything (beat, omen, answer, interlude)
 * @property {{n:number, last:Object<string,number>, count:Object<string,number>, pop:number}} [interlude]   story/interludes.js
 * @property {number} nextTick @property {number} nextBeatT @property {number} nextTipT @property {number} chapterT   story clocks (sim time)
 * @property {{cause:string, byGod:boolean, t:number}|null} death   set once the civilization is extinct
 * @property {boolean} chronicled  @property {number|null} endT  sim time the run ended
 * @property {string|null} pathLock   debug only: a forced path
 * @property {{paragraphs:string[], stats:Object[]}} [epilogue]   written when the run ends
 */

export function newId(state) { return state.nextId++; }

/** A fresh god profile (level 1). */
export function createGod(godId) {
  const def = GOD_BY_ID[godId] || GOD_BY_ID.zeus;
  const unlocked = {};
  for (const id of STARTING_POWERS) unlocked[id] = true;
  unlocked[def.signature] = true;
  const powers = {};
  for (const p of POWERS) powers[p.id] = { uses: 0, rank: 1 };
  return {
    id: def.id, level: 1, xp: { grace: 0, wrath: 0, wonder: 0 }, skillPoints: 0, renown: 0, aspects: {},
    powers, unlocked, forms: { [def.sacredForm]: true }, hotbar: def.hotbar.slice(0, 10),
    alignment: 0, deeds: {}, chronicle: [], form: null, manifest: false, lastCast: null,
  };
}

/**
 * Create the state for a new civilization run.
 * @param {{seed:number, godId:string, peopleId:string, god?:GodState}} opts  pass `god` to carry a god profile into a new civilization
 * @returns {GameState}
 */
export function createState(opts) {
  const seed = (opts.seed >>> 0) || 1;
  const god = opts.god ? opts.god : createGod(opts.godId);
  god.form = null; god.manifest = false; god.lastCast = null;
  return {
    version: STATE_VERSION, seed, nextId: 1, rngState: seed,
    time: { t: 0, day: 0, dayPhase: TIME.START_PHASE, year: 1, season: 0, seasonLock: null },
    world: generateWorld(seed),
    weather: { kind: 'clear', cloud: 0.25, rain: 0, snow: 0, snowCover: 0, fog: 0, wind: 3, windDir: 0.6, temp: 18, lightning: 0, wetness: 0, drought: 0, darkness: 0, sunBoost: 0, forced: null },
    civ: {
      id: 0, name: '', peopleId: opts.peopleId || 'pedioi', age: 0, ageProgress: 0, alive: true,
      center: { x: 0, z: 0 }, radius: 40,
      res: { food: 0, wood: 0, stone: 0, metal: 0, marble: 0, knowledge: 0, aether: 0 }, storage: 100,
      stats: { pop: 0, adults: 0, children: 0, housing: 0, faith: 30, fear: 5, hubris: 0, happiness: 60, health: 80, soldiers: 0, defense: 0, foodPerDay: 0, births: 0, deaths: 0, peakPop: 0, sick: 0 },
      travel: 0, leaderId: null, atWar: false, flags: {}, mods: {}, foundedDay: 0,
    },
    people: [], buildings: [], roads: [], boats: [], creatures: [], fauna: [], rivals: [], hazards: [], prayers: [],
    god,
    story: { flags: {}, done: {}, queue: [], path: null, chapter: 0, ending: null, journal: [] },
    log: [],
  };
}
