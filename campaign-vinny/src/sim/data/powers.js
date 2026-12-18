// Every divine power. There are NO cooldowns, charges, mana or timers on any power: a god acts whenever they wish.
// Progression only decides WHICH powers are known (god level) and how strong they are (mastery from use + aspects).
//
// Fields
//   domain   sky | sea | earth | life | death | fire | beasts | form   (see gods.js DOMAINS)
//   target   'point'  click a place in the world
//            'unit'   click a mortal / creature / building (falls back to nearest within a few metres)
//            'none'   global: fires immediately, no targeting
//   mode     'instant' one cast per click · 'channel' applies continuously while the button is held (opts.dt)
//   radius   base area of effect in metres (0 = single target / global)
//   level    god level at which the power unlocks (signatures: 1, only for that god)
//   align    which XP track the deed feeds: grace | wrath | wonder
//   god      (signatures only) id of the owning god
//   creature (summons only) id of the creature summoned
//   danger   'city': one cast at a young village can end its people (measured: a rank-I cast on the hearth of a
//            starting camp leaves few or none). The UI may read it (and sim.api.powerFootprint) to show the danger before
//            the click; the story explains it once (tip 'city_killer'). It never limits the power.
import { CREATURE_BY_ID } from './creatures.js';
const P = (id, name, domain, target, mode, radius, level, align, desc, extra = {}) => ({ id, name, domain, target, mode, radius, level, align, desc, ...extra });

export const POWERS = [
  // ── Sky ──
  P('lightning', 'Thunderbolt', 'sky', 'point', 'instant', 12, 1, 'wrath', 'Hurl a bolt from heaven. Slays, shatters and sets alight.'),
  P('rain', 'Gentle Rain', 'sky', 'none', 'instant', 0, 1, 'grace', 'Call rain over the whole land: crops drink, fires die, wells fill.'),
  P('clear', 'Clear Skies', 'sky', 'none', 'instant', 0, 1, 'grace', 'Sweep the heavens clean. Ends storms, fog, snow and drought.'),
  P('fog', 'Veil of Mist', 'sky', 'none', 'instant', 0, 3, 'wonder', 'Shroud the land in fog. War-bands lose their way and turn for home, even from the streets they were sacking; shepherds lose their flocks too.'),
  P('storm', 'Tempest', 'sky', 'none', 'instant', 0, 4, 'wrath', 'A thunderstorm over the whole land: gales, floods of rain, and bolts that fall where they will.'),
  P('rainbow', 'Bow of Iris', 'sky', 'point', 'instant', 120, 5, 'grace', 'Set a rainbow over a place: joy, fertility and devotion for all beneath it.'),
  P('snow', 'Breath of Boreas', 'sky', 'none', 'instant', 0, 6, 'wrath', 'Winter out of season. Fields freeze, the hungry starve, the sea stills.'),
  P('tornado', 'Whirlwind', 'sky', 'point', 'instant', 30, 8, 'wrath', 'A funnel of wind that wanders, tearing up trees, roofs and mortals.'),
  P('judgement', 'Storm of Judgement', 'sky', 'point', 'instant', 220, 20, 'wrath', 'A hundred thunderbolts fall in one breath. Nothing beneath is left standing.', { danger: 'city' }),

  // ── Sea ──
  P('sea_bounty', 'Bounty of the Deep', 'sea', 'point', 'instant', 150, 2, 'grace', 'Shoals crowd the shore: fishers’ nets come up full, and near a city silver fish leap onto the beaches to feed the hungry.'),
  P('spring', 'Sacred Spring', 'sea', 'point', 'instant', 60, 3, 'grace', 'Sweet water breaks from the rock. The land around greens; the sick who drink are eased.'),
  P('wave', 'Great Wave', 'sea', 'point', 'instant', 140, 7, 'wrath', 'The sea rears up and rushes inland toward the place you choose.', { danger: 'city' }),
  P('whirlpool', 'Maw of the Deep', 'sea', 'point', 'instant', 90, 9, 'wrath', 'A whirlpool opens in the sea. Ships, swimmers and sea-beasts are dragged under, and its surge batters the low shore, its houses and the folk upon it.'),
  P('flood', 'Rising Tide', 'sea', 'none', 'instant', 0, 12, 'wrath', 'The sea climbs the land for a season, then withdraws.'),
  P('deluge', 'The Great Deluge', 'sea', 'none', 'instant', 0, 25, 'wrath', 'The sea rises and does not stop. Only the highest peaks will remember the world.', { ultimate: true, worldEnder: true }),

  // ── Earth ──
  P('raise', 'Raise Land', 'earth', 'point', 'channel', 40, 1, 'wonder', 'Hold to lift the earth: hills, ridges, causeways, new islands.'),
  P('lower', 'Sink Land', 'earth', 'point', 'channel', 40, 1, 'wonder', 'Hold to press the earth down: valleys, harbours, lakes, moats.'),
  P('smooth', 'Level Ground', 'earth', 'point', 'channel', 40, 1, 'wonder', 'Hold to smooth the land flat — fine ground for mortals to build on.'),
  P('fertile', 'Fertile Earth', 'earth', 'point', 'instant', 90, 2, 'grace', 'Black soil, deep and rich, wherever you touch.'),
  P('ore_gift', 'Veins of the Earth', 'earth', 'point', 'instant', 20, 5, 'wonder', 'Seed the rock with stone, ore, marble — or, in a later age, crystal.'),
  P('quake', 'Earthshaker', 'earth', 'point', 'instant', 160, 6, 'wrath', 'The ground heaves. Walls crack, towers fall, cliffs slide.'),
  P('meteor', 'Fallen Star', 'earth', 'point', 'instant', 70, 10, 'wrath', 'Pull a star from the sky. It leaves a crater — and star-metal for whoever survives.', { danger: 'city' }),
  P('volcano', 'Forge of Typhon', 'earth', 'point', 'instant', 180, 15, 'wrath', 'A mountain of fire is born. Ash darkens the sun; lava runs to the sea.', { danger: 'city' }),

  // ── Life ──
  P('heal', 'Healing Light', 'life', 'point', 'instant', 60, 1, 'grace', 'Mend wounds, cure sickness and lift fear from everyone it touches.'),
  P('harvest', 'Bountiful Harvest', 'life', 'point', 'instant', 100, 1, 'grace', 'Fields ripen at once and stores fill with grain.'),
  P('forest', 'Sacred Grove', 'life', 'point', 'channel', 50, 2, 'wonder', 'Hold to raise a forest from bare ground.'),
  P('fertility', 'Blessing of the Hearth', 'life', 'point', 'instant', 90, 4, 'grace', 'Homes beneath your hand will soon be loud with children.'),
  P('inspire', 'Whisper of the Muse', 'life', 'point', 'instant', 90, 5, 'grace', 'Scholars, crafters and poets are seized by ideas.'),
  P('hero', 'Anoint a Hero', 'life', 'unit', 'instant', 0, 8, 'wonder', 'Pour a spark of yourself into one mortal. They will do great deeds — in your name, or their own.'),
  P('resurrect', 'Breath of Life', 'life', 'point', 'instant', 70, 12, 'grace', 'Call the newly dead back to their bodies, and give back their own shape to mortals turned to stone, tree or beast.'),
  P('golden_age', 'Golden Age', 'life', 'none', 'instant', 0, 20, 'grace', 'For a year no sickness takes hold (save one you send yourself), no crop fails and every hand is skilled.', { ultimate: true }),

  // ── Underworld ──
  P('terror', 'Dread of Phobos', 'death', 'point', 'instant', 80, 2, 'wrath', 'Blind panic. Mortals and beasts flee the place you touch.'),
  P('curse', 'Withering Curse', 'death', 'point', 'instant', 100, 3, 'wrath', 'Crops blacken, trees die, the soil turns sour. Those caught in it waste and sicken, and many flee; the famine that follows does the killing.'),
  P('plague', 'Miasma', 'death', 'point', 'instant', 60, 4, 'wrath', 'A creeping sickness that passes from mortal to mortal.', { danger: 'city' }),
  P('reap', 'Touch of Thanatos', 'death', 'point', 'instant', 18, 6, 'wrath', 'Quiet, certain death for every living thing in a small circle.'),
  P('shades', 'Host of Shades', 'death', 'point', 'instant', 40, 10, 'wrath', 'The unquiet dead rise and fall upon the living.', { creature: 'shade', stance: 'ravage' , danger: 'city' }),
  P('tartarus', 'Gate of Tartarus', 'death', 'point', 'instant', 130, 22, 'wrath', 'The earth opens to the pit. Whatever stands there falls forever.', { ultimate: true , danger: 'city' }),

  // ── Fire ──
  P('fire', 'Kindle Flame', 'fire', 'point', 'instant', 14, 1, 'wrath', 'Set forest, field or roof alight. Fire spreads as it pleases. Rain slows it; your own rain puts it out.'),
  P('hearth', 'Sacred Hearth', 'fire', 'point', 'instant', 100, 2, 'grace', 'Bless every hearth and forge nearby: warmth in winter, tireless craft.'),
  P('forge', 'Divine Forge', 'fire', 'point', 'instant', 90, 3, 'wonder', 'Finish every building under construction in an instant and fill the stores with worked metal.'),
  P('fury', 'Fury of War', 'fire', 'point', 'instant', 100, 5, 'wrath', 'Soldiers become terrible: fearless, tireless, merciless.'),
  P('scorch', 'Glare of Helios', 'fire', 'point', 'channel', 26, 7, 'wrath', 'Hold to sweep a beam of sunfire across the land.'),
  P('firestorm', 'Rain of Fire', 'fire', 'point', 'instant', 150, 9, 'wrath', 'Burning stones fall like hail. Rain slows the burning; your own rain puts it out.'),

  // ── Beasts ──
  P('herd', 'Gift of Herds', 'beasts', 'point', 'instant', 30, 1, 'grace', 'Deer, goats, sheep or cattle appear, as suits the land. Hunters and herders rejoice.'),
  P('wolves', 'Loose the Wolves', 'beasts', 'point', 'instant', 30, 2, 'wrath', 'A pack of great grey wolves comes down from the hills, falls on the people and their folds, and slinks home when it is sated.'),
  P('banish', 'Banish', 'beasts', 'unit', 'instant', 0, 1, 'wonder', 'Unmake a creature you summoned — or any monster — and return it to myth. The Titan is held by the mountain until it is broken to a quarter of its strength.'),
  // summons: one power per creature; ids are `summon_<creatureId>`. opts.stance = 'guard' | 'roam' | 'ravage'.
  P('summon_dryad', 'Summon Dryad', 'beasts', 'point', 'instant', 0, 1, 'wonder', 'Wake a spirit of the grove.', { creature: 'dryad' }),
  P('summon_pegasus', 'Summon Pegasus', 'beasts', 'point', 'instant', 0, 2, 'wonder', 'Call down the winged horse.', { creature: 'pegasus' }),
  P('summon_centaur', 'Summon Centaur', 'beasts', 'point', 'instant', 0, 3, 'wonder', 'Call a centaur archer from the high meadows.', { creature: 'centaur' }),
  P('summon_harpy', 'Summon Harpies', 'beasts', 'point', 'instant', 0, 3, 'wonder', 'Loose a flock of snatchers.', { creature: 'harpy' }),
  P('summon_minotaur', 'Summon Minotaur', 'beasts', 'point', 'instant', 0, 5, 'wonder', 'Set the bull-headed one upon the world.', { creature: 'minotaur' }),
  P('summon_gryphon', 'Summon Gryphon', 'beasts', 'point', 'instant', 0, 6, 'wonder', 'Call the sleepless guardian.', { creature: 'gryphon' }),
  P('summon_cyclops', 'Summon Cyclops', 'beasts', 'point', 'instant', 0, 8, 'wonder', 'Wake a one-eyed giant.', { creature: 'cyclops' }),
  P('summon_cerberus', 'Summon Cerberus', 'beasts', 'point', 'instant', 0, 9, 'wonder', 'Whistle up the hound of the underworld.', { creature: 'cerberus' }),
  P('summon_chimera', 'Summon Chimera', 'beasts', 'point', 'instant', 0, 10, 'wonder', 'Birth the fire-breathing three-in-one.', { creature: 'chimera' }),
  P('summon_phoenix', 'Summon Phoenix', 'beasts', 'point', 'instant', 0, 11, 'wonder', 'Kindle the undying bird.', { creature: 'phoenix' }),
  P('summon_hydra', 'Summon Hydra', 'beasts', 'point', 'instant', 0, 13, 'wonder', 'Raise the many-headed serpent from the marsh.', { creature: 'hydra' }),
  P('summon_colossus', 'Summon Bronze Colossus', 'beasts', 'point', 'instant', 0, 14, 'wonder', 'Cast and wake a walking giant of bronze.', { creature: 'colossus' }),
  P('summon_kraken', 'Summon Kraken', 'beasts', 'point', 'instant', 0, 16, 'wonder', 'Call the deep up to the surface. (Cast on the sea.)', { creature: 'kraken' }),
  P('summon_dragon', 'Summon Drakon', 'beasts', 'point', 'instant', 0, 18, 'wonder', 'Hatch the sleepless serpent of the sky.', { creature: 'dragon' }),

  // ── Form ──
  P('manifest', 'Epiphany', 'form', 'none', 'instant', 0, 3, 'wonder', 'Let mortals see you as you are, towering over their world. The devout adore; the faithless tremble.'),
  P('metamorph', 'Metamorphosis', 'form', 'point', 'instant', 10, 4, 'wonder', 'Change mortals into beasts, trees or stone — or change them back, everyone shaped in a wide circle at once. (opts.shape: beast | tree | stone | restore)'),
  P('monument', 'Divine Monument', 'form', 'point', 'instant', 0, 5, 'wonder', 'Raise a towering monolith bearing your sign.'),
  P('possess', 'Possess Creature', 'form', 'unit', 'instant', 0, 6, 'wonder', 'Enter a creature and wear it like a garment.'),
  P('petrify', 'Gorgon’s Gaze', 'form', 'point', 'instant', 45, 8, 'wrath', 'Everything living in the circle turns to stone.'),
  P('world_end', 'Unmake the World', 'form', 'none', 'instant', 0, 10, 'wrath', 'Sky, sea and earth turn on the mortals all at once. There is no taking this back.', { ultimate: true, worldEnder: true }),

  // ── Signatures (one per god, known from the first moment) ──
  P('sig_zeus', 'Keraunos, the Master Bolt', 'sky', 'point', 'instant', 70, 1, 'wrath', 'The bolt that ended the Titans. A crater where a hill was: everyone in the ring is slain, and a young village struck by it will not survive.', { god: 'zeus', signature: true, danger: 'city' }),
  P('sig_hera', 'The Queen’s Decree', 'life', 'none', 'instant', 0, 1, 'grace', 'Every quarrel ends, every oath binds, every hearth is blessed. Hubris is forgotten.', { god: 'hera', signature: true }),
  P('sig_poseidon', 'Trident Strike', 'sea', 'point', 'instant', 90, 1, 'wrath', 'Strike the ground: it quakes where you strike, the earth splits from the nearest shore to that place, and the sea comes hunting along the wound. Deadly to anyone on the wound or near the strike: aimed at a young village, it drowns half of it at a stroke.', { god: 'poseidon', signature: true, danger: 'city' }),
  P('sig_demeter', 'Turn of the Seasons', 'life', 'none', 'instant', 0, 1, 'wonder', 'Command the season itself: endless spring for the grateful — or winter without end. Choose the season to hold, or release the year to turn again; cast with no season chosen and the wheel turns one step.', { god: 'demeter', signature: true }),
  P('sig_athena', 'The Aegis', 'form', 'point', 'instant', 260, 1, 'grace', 'A shining dome over the city. Nothing — beast, army, fire or other gods’ whim — may harm what lies within.', { god: 'athena', signature: true }),
  P('sig_apollo', 'Chariot of the Sun', 'fire', 'point', 'instant', 120, 1, 'wonder', 'Bring the sun low over one place: at your word it heals and ripens, or it burns. Also drives night into day.', { god: 'apollo', signature: true }),
  P('sig_artemis', 'The Wild Hunt', 'beasts', 'point', 'instant', 180, 1, 'wrath', 'A spectral hunt sweeps the land with hounds and silver arrows. Monsters, raiders and the impious are its quarry.', { god: 'artemis', signature: true }),
  P('sig_ares', 'Sown Men', 'fire', 'point', 'instant', 40, 1, 'wrath', 'Sow dragon’s teeth: armed warriors climb out of the furrow and fight for whoever you favour.', { god: 'ares', signature: true, creature: 'spartos' }),
  P('sig_aphrodite', 'Charis', 'life', 'point', 'instant', 220, 1, 'grace', 'All beneath your hand are overcome with love. Weapons drop, feuds end, war-bands lay down their spears and go home, and the next spring is full of births.', { god: 'aphrodite', signature: true }),
  P('sig_hephaestus', 'Masterwork', 'fire', 'point', 'instant', 140, 1, 'wonder', 'Every building in reach is finished, repaired and raised to the finest form its age knows — and a bronze sentinel is left on guard.', { god: 'hephaestus', signature: true, creature: 'colossus' }),
  P('sig_hermes', 'Winged Sandals', 'form', 'none', 'instant', 0, 1, 'grace', 'For a season every mortal moves and works as if the wind carried them; trade brings riches from nowhere.', { god: 'hermes', signature: true }),
  P('sig_hades', 'Gates of the Underworld', 'death', 'point', 'instant', 110, 1, 'wonder', 'Open the way below. The dead walk out as your host — or the living are called down. (opts.shape: host | harvest)', { god: 'hades', signature: true, creature: 'shade', stance: 'guard' }),
];
export const POWER_BY_ID = Object.fromEntries(POWERS.map((p) => [p.id, p]));
/**
 * The stance a summoning power gives its creatures when the player has not picked one: the power's own `stance`
 * (Host of Shades: ravage; Gates of the Underworld: guard), else the summoned creature's temper. undefined for powers
 * that summon nothing. A UI should send this unless the player explicitly chose a stance.
 */
export function defaultStance(id) {
  const d = POWER_BY_ID[id];
  if (!d) return undefined;
  if (d.stance) return d.stance;
  const cr = d.creature ? CREATURE_BY_ID[d.creature] : null;
  return cr ? cr.temper || 'guard' : undefined;
}
/** Powers known at god level 1 regardless of god (plus that god's signature and sacred form). */
export const STARTING_POWERS = POWERS.filter((p) => p.level <= 1 && !p.signature).map((p) => p.id);

// XP → level. Level cap 30. xpForLevel(n) = total XP needed to REACH level n.
export const LEVEL_CAP = 30;
export function xpForLevel(n) { return n <= 1 ? 0 : Math.round(60 * Math.pow(n - 1, 1.9)); }
// RENOWN — beyond level 30 the god keeps growing: every RENOWN_XP of further experience is a mark of renown, which
// brings one more skill point (there are more aspect ranks than levels: a god who walks with many peoples can master
// them all) and a title the chronicle uses. Nothing here limits a power; it only adds.
export const RENOWN_XP = 3000;
export const RENOWN_TITLES = ['the Renowned', 'Twice-Sung', 'Thrice-Sung', 'Keeper of Many Fires', 'Elder of Olympus',
  'Pillar of Heaven', 'Whose Name Outlasts Cities', 'the Undying Name'];
/** Marks of renown earned with a lifetime XP total (0 below the level cap). */
export function renownForXp(total) { const over = total - xpForLevel(LEVEL_CAP); return over > 0 ? Math.floor(over / RENOWN_XP) : 0; }
/** The title of a mark of renown (1..): the named ones, then 'Renowned N times'. */
export function renownTitle(n) { return n < 1 ? '' : n <= RENOWN_TITLES.length ? RENOWN_TITLES[n - 1] : `Renowned ${n} times over`; }
// Mastery: each power gains ranks from use. rank r (1..5) needs MASTERY_USES[r-1] casts. Each rank: +15% radius/magnitude.
export const MASTERY_USES = [0, 5, 20, 60, 150];

// Aspects — passive talents bought with skill points (1 point per level). Each has up to `max` ranks.
// The effects are implemented in the divine sim (src/sim/divine/). tree: grace | wrath | wonder.
export const ASPECTS = [
  { id: 'gentle_hand', tree: 'grace', name: 'Gentle Hand', max: 3, desc: 'Healing, harvest and blessing powers reach 20% further per rank.' },
  { id: 'answering_god', tree: 'grace', name: 'The God Who Answers', max: 3, desc: 'Answered prayers grant +30% experience and devotion per rank.' },
  { id: 'evergreen', tree: 'grace', name: 'Evergreen', max: 3, desc: 'Forests you raise grow faster and the land you bless stays fertile longer.' },
  { id: 'shepherd', tree: 'grace', name: 'Shepherd of Monsters', max: 3, desc: 'Creatures set to guard are 25% hardier per rank and never turn on mortals.' },
  { id: 'mercy', tree: 'grace', name: 'Mercy', max: 1, desc: 'Mortals at the point of death in a blessed area are spared.' },
  { id: 'beloved', tree: 'grace', name: 'Beloved', max: 3, desc: 'Devotion fades more slowly, and temples rise faster.' },

  { id: 'forked_lightning', tree: 'wrath', name: 'Forked Lightning', max: 3, desc: 'Thunderbolts leap to one more target per rank.' },
  { id: 'dread_aspect', tree: 'wrath', name: 'Dread Aspect', max: 3, desc: 'Fear makes mortals obedient: frightened workers toil 10% harder per rank instead of fleeing.' },
  { id: 'scorched_earth', tree: 'wrath', name: 'Scorched Earth', max: 3, desc: 'Fire you kindle spreads faster and burns hotter.' },
  { id: 'aftershock', tree: 'wrath', name: 'Aftershock', max: 3, desc: 'Earthquakes, meteors and waves strike 20% wider per rank.' },
  { id: 'reaper', tree: 'wrath', name: 'Reaper', max: 3, desc: 'Every death you cause yields 25% more experience per rank.' },
  { id: 'terrible_beauty', tree: 'wrath', name: 'Terrible Beauty', max: 1, desc: 'When you manifest, even the faithless kneel.' },

  { id: 'world_shaper', tree: 'wonder', name: 'World-Shaper', max: 3, desc: 'Sculpt the land 30% faster and wider per rank.' },
  { id: 'menagerie', tree: 'wonder', name: 'Menagerie', max: 3, desc: 'Summoned creatures are 20% larger and stronger per rank.' },
  { id: 'many_forms', tree: 'wonder', name: 'Many Forms', max: 1, desc: 'Every animal form is yours at once.' },
  { id: 'swift_descent', tree: 'wonder', name: 'Swift Descent', max: 3, desc: 'Animal forms are 20% faster per rank.' },
  { id: 'architect', tree: 'wonder', name: 'Divine Architect', max: 3, desc: 'Monuments radiate more devotion; forge and masterwork reach further.' },
  { id: 'mythmaker', tree: 'wonder', name: 'Mythmaker', max: 3, desc: 'All experience gains +8% per rank.' },
];
export const ASPECT_BY_ID = Object.fromEntries(ASPECTS.map((a) => [a.id, a]));
