// Words used by the HUD: labels, explanations and small phrase builders, kept apart from the widgets. Owner: hud.
import { POWER_BY_ID, MASTERY_USES } from '../../sim/data/powers.js';
import { DOMAINS, GOD_BY_ID } from '../../sim/data/gods.js';
import { CREATURE_BY_ID } from '../../sim/data/creatures.js';
import { esc, roman, titleCase, num } from './util.js';
import { icon } from '../icons.js';
import { withArticle } from '../../sim/story/grammar.js';

export const DOMAIN_BY_ID = Object.fromEntries(DOMAINS.map((d) => [d.id, d]));
export const TRACKS = [
  { id: 'grace', name: 'Grace', blurb: 'Mercy, healing and answered prayers.' },
  { id: 'wrath', name: 'Wrath', blurb: 'Ruin, terror and death dealt from above.' },
  { id: 'wonder', name: 'Wonder', blurb: 'Shaping the world, creatures and marvels.' },
];
export const TRACK_NAME = { grace: 'Grace', wrath: 'Wrath', wonder: 'Wonder' };

export const METERS = [
  { id: 'faith', name: 'Devotion', tip: 'How deeply your people believe in you. Devout mortals pray, build shrines and temples, and take heart from your signs. It fades when you are silent.' },
  { id: 'fear', name: 'Dread', tip: 'How much your people fear you. The fearful obey and flee your wrath, but work badly, sicken and may abandon the city.' },
  { id: 'hubris', name: 'Hubris', tip: 'The pride of a people who think they no longer need a god. It grows with wealth and wonders, saps devotion, and invites disaster.' },
  { id: 'happiness', name: 'Joy', tip: 'Contentment of the city: food, homes, festivals and safety. Happy people have children and work with a will.' },
  { id: 'health', name: 'Health', tip: 'Freedom from hunger, wounds and plague. Low health means sickness spreads and the old and young die.' },
];

export const RES_TIP = {
  food: 'Food feeds everyone, every day. Stores above the storage limit spoil.',
  wood: 'Timber for shelters, boats and scaffolds.',
  stone: 'Fieldstone and cut blocks for walls, circles and temples.',
  metal: 'Copper, tin and iron, smelted for tools and arms.',
  marble: 'Fine white stone for the works of a great city.',
  knowledge: 'What the people have learned. Knowledge carries them into the next age.',
  aether: 'The bright upper air, drawn down by mages. It builds the magical capital.',
};

export const WEATHER_NAME = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', storm: 'Storm', snow: 'Snow', fog: 'Fog', drought: 'Drought', ash: 'Ashfall' };
export const SEASON_NAME = ['Spring', 'Summer', 'Autumn', 'Winter'];

export const STANCES = [
  { id: 'guard', name: 'Guard', tip: 'Protects mortals and the city; fights what threatens them.' },
  { id: 'roam', name: 'Roam', tip: 'Wanders as its nature leads; ignores mortals unless provoked.' },
  { id: 'ravage', name: 'Ravage', tip: 'Falls upon mortals, herds and buildings.' },
];
/** An order only a creature already in the world can be given (the sim's fourth stance). */
export const FOLLOW_STANCE = { id: 'follow', name: 'Follow', tip: 'Escorts you while you walk the world in a body; otherwise it keeps the post you last gave it and defends it.' };
export const STANCE_NAME = { guard: 'Guarding', roam: 'Roaming', ravage: 'Ravaging', follow: 'Following' };
/** Powers that bring creatures into the world and so take a stance (opts.stance in the sim). */
export const STANCE_POWERS = { sig_ares: true, shades: true, sig_hades: true };
export const takesStance = (id) => !!id && (id.startsWith('summon_') || !!STANCE_POWERS[id]);
export const SHAPES = {
  metamorph: [
    { id: 'beast', name: 'Beast', tip: 'Mortals in the circle become wandering beasts.' },
    { id: 'tree', name: 'Tree', tip: 'Mortals in the circle take root as trees.' },
    { id: 'stone', name: 'Stone', tip: 'Mortals in the circle turn to standing stones.' },
    { id: 'restore', name: 'Restore', tip: 'Give the transformed their own shapes back.' },
  ],
  sig_hades: [
    { id: 'host', name: 'Host', tip: 'The dead walk out and serve as your host.' },
    { id: 'harvest', name: 'Harvest', tip: 'The living nearby are called down below.' },
  ],
};
// Every choice below is one the simulation acts on (src/sim/divine/powers). `alt` lists other spellings of the
// same choice that the controller may use for it; `icon` names the artwork when it differs from the id; `minAge`
// is the age index before which mortals can make nothing of the gift (it is still given, and waits for them).
export const VARIANTS = {
  sig_demeter: [
    { id: 'spring', name: 'Spring', tip: 'Endless spring: mild days, swelling fields and many births.' },
    { id: 'summer', name: 'Summer', tip: 'High summer held fast: long light, quick hands, racing fields, and no rain unless you send it.' },
    { id: 'autumn', name: 'Autumn', tip: 'A harvest month that does not end: every field comes ripe and the barns fill.' },
    { id: 'winter', name: 'Winter', tip: 'Winter without end: snow, dead fields, hunger and silence.' },
    { id: 'release', name: 'Release', tip: 'Let the seasons turn again as they will.' },
  ],
  sig_apollo: [
    { id: 'heal', name: 'Heal', tip: 'The low sun heals and ripens.' },
    { id: 'burn', name: 'Burn', tip: 'The low sun scorches everything beneath it.' },
  ],
  ore_gift: [
    { id: 'stone', name: 'Stone', tip: 'Seed the ground with good building stone.' },
    { id: 'ore', alt: ['metal'], icon: 'metal', name: 'Ore', minAge: 1, tip: 'Seed the ground with veins of copper, tin and iron.' },
    { id: 'marble', name: 'Marble', minAge: 3, tip: 'Seed the ground with white marble.' },
    { id: 'crystal', alt: ['aether'], icon: 'aether', name: 'Crystal', minAge: 4, tip: 'Seed the ground with aether crystal, which mages draw the upper air from.' },
  ],
};
/**
 * The choices to offer for a power right now. `allowed` is the controller's own list of ids for the power (or
 * null): each choice takes whichever of its spellings the controller knows, so the click always reaches the sim.
 * A gift the people's age cannot yet use carries `early`, a line saying so (the god may give it all the same).
 */
export function variantChoices(powerId, allowed, age, ageName) {
  const list = VARIANTS[powerId];
  if (!list) return null;
  return list.map((v) => {
    const ids = [v.id].concat(v.alt || []);
    const id = Array.isArray(allowed) ? (ids.find((k) => allowed.includes(k)) || v.id) : v.id;
    const early = Number.isFinite(v.minAge) && num(age) < v.minAge ? `It will lie unworked until the ${ageName ? ageName(v.minAge) : 'age ' + (v.minAge + 1)}.` : '';
    return { id, ids, icon: v.icon || v.id, name: v.name, tip: v.tip, early };
  });
}
const SEASON_CHOICE = ['spring', 'summer', 'autumn', 'winter'];
/** Which of Turn of the Seasons' choices is in force (from state.time.seasonLock). */
export function seasonChoice(lock) { return lock === null || lock === undefined ? 'release' : SEASON_CHOICE[lock] || null; }

export const ROLE_NAME = {
  child: 'Child', idle: 'At leisure', forager: 'Forager', farmer: 'Farmer', herder: 'Herder', fisher: 'Fisher', hunter: 'Hunter', woodcutter: 'Woodcutter',
  miner: 'Miner', builder: 'Builder', crafter: 'Crafter', priest: 'Priest', scholar: 'Scholar', soldier: 'Soldier', trader: 'Trader', mage: 'Mage', leader: 'Leader', raider: 'Raider',
};
export const CAT_NAME = { house: 'Homes', food: 'Food', industry: 'Industry', faith: 'Faith', knowledge: 'Knowledge', defense: 'Defence', civic: 'Civic', travel: 'Travel', wonder: 'Wonders', aether: 'Aether', divine: 'Divine works' };
export const STATUS_NAME = { site: 'Under construction', active: 'In use', burning: 'Burning', ruin: 'In ruins' };
export const RELATION_NAME = { peace: 'At peace', war: 'At war', ally: 'Allied', vassal: 'Vassal', destroyed: 'Destroyed' };
export const OWNER_NAME = { god: 'Yours', wild: 'Wild', titan: 'Spawn of the Titan', rival: 'Serves a rival' };
export const FX_NAME = { faith: 'Devotion', knowledge: 'Knowledge per day', happiness: 'Joy', health: 'Health', defense: 'Defence', storage: 'Food storage', travel: 'Travel' };
export const PRAYER_NAME = { rain: 'A prayer for rain', heal: 'A prayer for healing', food: 'A prayer for food', protect: 'A prayer for protection', fire: 'A prayer for warmth', sign: 'A prayer for a sign', mercy: 'A plea for mercy', victory: 'A prayer for victory', child: 'A prayer for a child', calm: 'A prayer for calm' };

// Every counter the simulation keeps in state.god.deeds (src/sim/divine, living, beasts), in the order shown.
const DEED_NAME = {
  casts: 'Powers used', prayersAnswered: 'Prayers answered', prayersIgnored: 'Prayers left unanswered',
  healed: 'Mortals healed', cured: 'Sick cured', saved: 'Mortals saved', fed: 'Mortals fed', spared: 'Mortals spared', shielded: 'Mortals shielded',
  childrenBlessed: 'Births blessed', heroes: 'Heroes anointed', crisesAverted: 'Crises averted', droughtsBroken: 'Droughts broken',
  slain: 'Mortals slain', hostilesSlain: 'Enemies slain', raidersSlain: 'Raiders slain', monstersSlain: 'Monsters slain', reaped: 'Souls reaped', burned: 'Mortals burned',
  infected: 'Mortals stricken with plague', terrified: 'Mortals terrified', petrified: 'Mortals turned to stone', cursed: 'Curses laid', transformed: 'Mortals transformed', restored: 'Mortals given back their shape',
  razed: 'Buildings razed', shipsSunk: 'Ships sunk', boltsThrown: 'Thunderbolts thrown', starsFallen: 'Stars pulled down', volcanoes: 'Volcanoes raised', chasmsOpened: 'Chasms opened',
  shaped: 'Land shaped', raised: 'Works raised', built: 'Works built', upgraded: 'Works made greater', monuments: 'Monuments raised', springs: 'Springs struck from the rock',
  enriched: 'Soil enriched', veinsSeeded: 'Veins seeded', metalGiven: 'Star-metal given', harvested: 'Harvests blessed', herdsGiven: 'Herds given',
  treesGrown: 'Trees raised', treesBurned: 'Trees burned', treesFelled: 'Trees felled', firesLit: 'Fires kindled',
  summoned: 'Creatures summoned', banished: 'Creatures banished', possessions: 'Creatures worn', possessed: 'Creatures worn', wolvesLoosed: 'Wolf packs loosed', huntsCalled: 'Wild Hunts called',
  gatesOpened: 'Gates of the Underworld opened', resurrected: 'Dead recalled', blessed: 'Blessings given', aegisRaised: 'Aegis raised', charis: 'Graces bestowed',
  seasonsTurned: 'Seasons turned', goldenAges: 'Golden Ages granted', decrees: 'Decrees of heaven', epiphanies: 'Epiphanies', sandals: 'Errands on winged sandals',
  descents: 'Descents among mortals', agesWitnessed: 'Ages witnessed', civsLost: 'Peoples lost', worldsEnded: 'Worlds ended',
};
/** A readable label for a state.god.deeds key. */
// How a mortal died, in words (the sim stores a short cause code: a threat, a hazard kind, a power or creature id).
const DEATH_CAUSE = {
  battle: 'Fell in battle', strife: 'Killed in the strife', soldiers: 'Cut down by soldiers', exodus: 'Lost in the exodus',
  age: 'Died of old age', old_age: 'Died of old age', harm: 'Died of wounds', unknown: 'Dead',
  beast: 'Taken by a beast', predator: 'Taken by a wild beast', hunted: 'Hunted down', venom: 'Died of venom',
  plague: 'Died of the plague', sickness: 'Died of sickness', miasma: 'Choked by the miasma',
  hunger: 'Starved', starved: 'Starved', starvation: 'Starved', famine: 'Starved in the famine', cold: 'Died of the cold',
  fire: 'Burned to death', sunfire: 'Burned by the sun', lightning: 'Struck by lightning', eruption: 'Killed by the eruption', lava: 'Consumed by lava',
  drowned: 'Drowned', drowning: 'Drowned', flood: 'Drowned in the flood', wave: 'Swept away by the wave', whirlpool: 'Pulled under by the maelstrom',
  meteor: 'Crushed by a falling star', quake: 'Crushed in the earthquake', tornado: 'Taken by the whirlwind',
  curse: 'Withered by a curse', petrified: 'Turned to stone', petrify: 'Turned to stone',
  culled: 'Struck down by the gods', divine: 'Struck down by the gods', reaped: 'Reaped by the gods', tartarus: 'Swallowed by Tartarus', stone: 'Left in stone by the god', banished: 'Banished from the world',
  fall: 'Fell when the ground gave way', earthquake: 'Crushed in the earthquake', earth: 'Crushed as the ground gave way',
};
/** "Fell in battle", "Died of old age", "Taken by the Wild Hunt" … for p.cause (never the raw code). */
export function deathCause(cause) {
  if (cause === null || cause === undefined || cause === '') return 'Dead';
  const c = String(cause);
  if (DEATH_CAUSE[c]) return DEATH_CAUSE[c];
  const pw = POWER_BY_ID[c];
  if (pw) return `Struck down by ${pw.name}`;
  const cr = CREATURE_BY_ID[c];
  if (cr) return `Slain by ${cr.properName ? cr.name : withArticle(cr.name)}`;
  if (/\s/.test(c)) return 'Taken by ' + c;            // already words, e.g. 'the Wild Hunt'
  return 'Dead';
}

/** The line under a descended body's name: how it moves among the mortals right now. */
export function formKicker(def, form, under) {
  const loco = def && def.loco;
  if (loco === 'fly') return form && form.grounded ? 'You alight among them' : 'You fly above them';
  if (loco === 'swim') return under ? 'You swim beneath them' : 'You swim among them';
  if (loco === 'slither') return 'You slither among them';
  return 'You walk among them';
}

export function deedLabel(key) { return DEED_NAME[key] || titleCase(key); }
/** Order deeds: the well-known ones first in a fixed order, then anything else alphabetically. */
export function sortedDeeds(deeds) {
  // (possessed_<creature> entries are the sim's "first time in this body" markers, not tallies)
  const keys = Object.keys(deeds || {}).filter((k) => Number.isFinite(deeds[k]) && deeds[k] >= 0.5 && !k.includes('_'));
  const order = Object.keys(DEED_NAME);
  return keys.sort((a, b) => { const ia = order.indexOf(a), ib = order.indexOf(b); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b); });
}

export function alignmentWord(a) {
  a = num(a);
  if (a >= 60) return 'Beloved';
  if (a >= 25) return 'Benevolent';
  if (a > -25) return 'Inscrutable';
  if (a > -60) return 'Fearsome';
  return 'Terrible';
}

/** How a power is used, in words. */
export function usageWords(p) {
  if (!p) return '';
  if (p.target === 'none') return 'Acts at once over the whole land';
  if (p.mode === 'channel') return 'Hold to channel over a place';
  if (p.target === 'unit') return 'Click a mortal, creature or building';
  return 'Click a place in the world';
}
/** The same in two or three words, for codex cards. */
export function usageTag(p) {
  if (!p) return '';
  if (p.target === 'none') return 'whole land';
  if (p.mode === 'channel') return 'hold and sweep';
  if (p.target === 'unit') return 'click a target';
  return 'click a place';
}
/** One-line hint for the context strip. */
export function usageHint(p) {
  if (!p) return '';
  if (p.target === 'none') return 'Click anywhere to unleash it over the whole land.';
  if (p.mode === 'channel') return 'Hold the button and sweep it across the land.';
  if (p.target === 'unit') return 'Click the one you choose.';
  if (p.creature && p.id.startsWith('summon_')) return 'Click where it should appear.';
  return 'Click the place it should fall.';
}

/** Mastery, radius and lock information for a power, from the divine sim when available, else from state + tables. */
export function powerStatus(game, id) {
  const p = POWER_BY_ID[id];
  const st = game.state;
  const god = st && st.god;
  const out = { known: false, reason: '', rank: 1, uses: 0, nextRankAt: null, radius: p ? p.radius : 0, foreign: false };
  if (!p || !god) return out;
  out.foreign = !!(p.signature && p.god !== god.id);
  let info = null;
  try { info = game.sim && game.sim.api && game.sim.api.powerInfo ? game.sim.api.powerInfo(id) : null; } catch { info = null; }
  const mine = (god.powers && god.powers[id]) || { uses: 0, rank: 1 };
  out.rank = num(info && info.rank, num(mine.rank, 1)) || 1;
  out.uses = num(info && info.uses, num(mine.uses, 0));
  out.nextRankAt = info && info.nextRankAt !== undefined ? info.nextRankAt : (out.rank < MASTERY_USES.length ? MASTERY_USES[out.rank] : null);
  if (info && Number.isFinite(info.radius)) out.radius = info.radius;
  else {
    let r = null;
    try { r = game.sim && game.sim.api && game.sim.api.powerRadius ? game.sim.api.powerRadius(id) : null; } catch { r = null; }
    out.radius = Number.isFinite(r) ? r : p.radius * (1 + 0.15 * (out.rank - 1));
  }
  let can = null;
  try { can = game.sim && game.sim.canCast ? game.sim.canCast(id) : null; } catch { can = null; }
  out.known = info && typeof info.unlocked === 'boolean' ? info.unlocked : can ? !!can.ok : !!(god.unlocked && god.unlocked[id]);
  if (!out.known) {
    out.reason = (info && info.reason) || (can && can.reason) || '';
    if (!out.reason || out.reason === 'unavailable') out.reason = out.foreign ? `Signature of ${GOD_BY_ID[p.god] ? GOD_BY_ID[p.god].name : 'another god'}` : `Unlocks at level ${p.level}`;
  }
  return out;
}

/** The danger line of a power that can end a young people at a stroke (data/powers.js `danger: 'city'`). */
export const DANGER_LINE = 'Can end a young people at a stroke.';

/** The rich tooltip of a power (hotbar slots, codex cards). */
export function powerTooltip(game, id, opts = {}) {
  const p = POWER_BY_ID[id];
  if (!p) return '';
  const s = powerStatus(game, id);
  const d = DOMAIN_BY_ID[p.domain] || { name: titleCase(p.domain), color: '#d8b45a' };
  const lines = [];
  lines.push(`<div class="eoh-tt-desc">${esc(p.desc.replace(/\s*\(opts\.[^)]*\)/, ''))}</div>`);
  lines.push(`<div class="eoh-tt-row"><span>Use</span><b>${esc(usageWords(p))}</b></div>`);
  if (s.radius > 0) lines.push(`<div class="eoh-tt-row"><span>Reach</span><b>${Math.round(s.radius)} m radius</b></div>`);
  const next = s.nextRankAt !== null && s.nextRankAt !== undefined && Number.isFinite(s.nextRankAt) ? `${Math.min(s.uses, s.nextRankAt)} / ${s.nextRankAt} uses to rank ${roman(s.rank + 1)}` : 'fully mastered';
  lines.push(`<div class="eoh-tt-row"><span>Mastery</span><b>Rank ${roman(s.rank)} · ${next}</b></div>`);
  lines.push(`<div class="eoh-tt-row"><span>Deed</span><b class="eoh-track-${p.align}">${icon('track:' + p.align, 14)} feeds ${TRACK_NAME[p.align] || titleCase(p.align)}</b></div>`);
  if (p.worldEnder) lines.push('<div class="eoh-tt-warn">' + icon('ui:warning', 14) + ' Ends the world. There is no taking this back.</div>');
  else if (p.danger === 'city') lines.push(`<div class="eoh-tt-danger">${icon('ui:warning', 14)} ${esc(DANGER_LINE)}</div>`);
  else if (p.ultimate) lines.push('<div class="eoh-tt-note">An ultimate power.</div>');
  if (!s.known) lines.push(`<div class="eoh-tt-warn">${icon('ui:lock', 14)} ${esc(s.reason)}</div>`);
  if (opts.hint) lines.push(`<div class="eoh-tt-hint">${opts.hint}</div>`);
  return `<div class="eoh-tt eoh-tt-power" style="--dc:${d.color}"><div class="eoh-tt-title">${esc(p.name)}</div><div class="eoh-tt-sub">${icon('domain:' + p.domain, 14)} ${esc(d.name)}${p.signature ? ' · Signature' : ''}</div>${lines.join('')}</div>`;
}
