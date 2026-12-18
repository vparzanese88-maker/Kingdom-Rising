// TIPS — short, optional counsel offered at the moment it becomes useful. A tip never blocks and never forces an
// action; each is shown once per god (remembered in state.story.flags['tip_<id>'] for this civilization and in
// state.god.seenTips so it is not repeated for the god's next people). Emits 'tip' {id, title, text}.
// Key names are the default bindings (src/core/input.js). All text is original to this game.
import { num } from './context.js';

const TIP_GAP = 35; // sim seconds between two tips
const SCULPT = ['raise', 'lower', 'smooth'];

export const TIPS = [
  { id: 'welcome', title: 'Yours to watch', when: (c) => c.t >= 6,
    text: 'This people is yours to watch, help, test or end. No deed is a wrong one: everything you do teaches you, and makes you stronger.' },
  { id: 'camera', title: 'Your gaze', when: (c) => c.t >= 18,
    text: 'Move your gaze with {key:panForward} {key:panLeft} {key:panBack} {key:panRight}, turn it with {key:rotateLeft} and {key:rotateRight}, and lean closer with the mouse wheel. {key:godseye} lifts you to the god\'s-eye view.' },
  { id: 'powers', title: 'Your powers', when: (c) => c.t >= 40 && c.run.casts === 0,
    text: 'Your powers wait on the bar below. Press {key:slot1} to {key:slot10} or click one, then click the world to use it. {key:cancel} puts a power away; {key:codex} opens the whole codex.' },
  { id: 'no_limits', title: 'Without limit', when: (c) => c.run.casts >= 1,
    text: 'No power of yours has a cost, a cooldown or a limit. Use them as often and as freely as you please.' },
  { id: 'prayers', title: 'A prayer', when: (c) => c.run.prayers >= 1,
    text: 'A mortal is praying. Answer by using a fitting power near them (rain for rain, healing for the sick), or let it pass unanswered. {key:panelPrayers} lists every prayer.' },
  { id: 'deeds_xp', title: 'Deeds', when: (c) => c.t >= 60 && num(c.god.xp && c.god.xp.grace) + num(c.god.xp && c.god.xp.wrath) + num(c.god.xp && c.god.xp.wonder) > 0,
    text: 'Every deed, kind or cruel, earns experience: Grace for mercy, Wrath for ruin, Wonder for marvels. Only you grow stronger; mortals simply live.' },
  // the god's hand in the city: Divine Plans (B) once the first minutes are past or the people run short of roofs,
  // then the Council (K) once there is something to lean on
  { id: 'build', title: 'Divine Plans', when: (c) => c.t >= 90 || (c.t >= 45 && c.housingShort()),
    text: '{key:buildPalette} opens Divine Plans: mark out a building and they raise it. Hold {key:placeRaise} as you click to raise it at once.' },
  { id: 'council', title: 'The Council', when: (c) => !!c.flags.tip_build && (c.t >= 180 || (c.t >= 150 && c.housingShort())),
    text: '{key:panelCouncil} opens the Council: lean on what they build next (food, homes, faith, defence…), or leave them be.' },
  { id: 'omens', title: 'Omens', when: (c) => c.run.omens >= 1,
    text: 'An omen is a question only you can answer. Each answer changes this people for good. So does leaving it unanswered until its time runs out: a year for most, a day or two for the urgent ones.' },
  { id: 'form_controls', title: 'In borrowed shape', when: (c) => !!c.god.form,
    text: 'In animal form: {key:panForward} {key:panLeft} {key:panBack} {key:panRight} to move, {key:sprint} to hurry, {key:formUp} to climb or take wing, {key:formAction} for the creature\'s own special act. {key:descend} returns you to the sky.' },
  { id: 'sculpt', title: 'Shaping the land', when: (c) => c.t >= 120 && c.castsAny(SCULPT) === 0,
    text: 'Raise Land, Sink Land and Level Ground reshape the earth for as long as you hold the mouse button. {key:brushSmaller} and {key:brushLarger} change the size of your hand.' },
  { id: 'speed', title: 'Time', when: (c) => c.t >= 180,
    text: 'Time is yours as well. {key:pause} pauses the world; {key:slower} and {key:faster} slow it or hurry it, up to sixteen times.' },
  { id: 'inspect', title: 'Looking closer', when: (c) => c.t >= 240,
    text: 'Click any mortal, building or beast to learn about it. {key:panelCiv} opens the account of the whole civilization.' },
  { id: 'descend', title: 'Walking among them', when: (c) => c.t >= 300 && c.run.descents === 0,
    text: 'Press {key:descend} to descend into the world as your sacred animal and walk, fly or swim among your people. Press {key:descend} again to rise.' },
  { id: 'chronicle', title: 'The Chronicle', when: (c) => c.story.journal.length >= 3,
    text: 'Everything the chronicler tells you is kept in the Chronicle ({key:panelChronicle}), with your answers and the name your deeds are earning you.' },
  { id: 'save', title: 'Keeping the world', when: (c) => c.day >= 1,
    text: '{key:quickSave} saves in a moment and {key:quickLoad} restores it. The pause menu ({key:cancel}) keeps several numbered slots, and the world is also saved for you every few minutes.' },
  { id: 'levelup', title: 'You have grown', when: (c) => c.level >= 2,
    text: 'New powers arrive as you rise in level, and each level grants a point to spend on a lasting Aspect in the god panel ({key:panelGod}).' },
  { id: 'meters', title: 'A people\'s heart', when: (c) => c.day >= 2,
    text: 'Five meters read a people\'s heart: Devotion, Dread, Hubris, Joy and Health. Devotion, Dread and Hubris decide what you are to them: a beloved god, a feared god and a forgotten god each come to a different ending. Joy and Health are the city\'s own good fortune.' },
  { id: 'mastery', title: 'Mastery', when: (c) => { const ps = c.god.powers; if (!ps) return false; for (const k in ps) if (num(ps[k] && ps[k].uses) >= 5) return true; return false; },
    text: 'Powers deepen with use. Each rank of mastery widens a power\'s reach and strength.' },
  { id: 'fire_spreads', title: 'Fire', when: (c) => c.castsAny(['fire', 'scorch', 'firestorm']) >= 1,
    text: 'Fire spreads as it pleases through forest, field and roof. Gentle Rain puts it out.' },
  { id: 'sickness', title: 'Sickness', when: (c) => c.sick >= 3,
    text: 'Sickness is spreading among your people. Healing Light cures everyone it touches.' },
  { id: 'hunger', title: 'Hunger', when: (c) => c.pop >= 8 && c.food <= 1 && c.day >= 1,
    text: 'The stores are empty. Bountiful Harvest or Gift of Herds will feed them; or hunger will thin them. Either is yours to choose.' },
  { id: 'monster', title: 'Monsters', when: (c) => c.run.wildSeen >= 1,
    text: 'A monster has come out of the wild. Your soldiers will fight it; so can your bolts, your own creatures, or you in person.' },
  { id: 'path', title: 'Your name among them', when: (c) => !!c.path,
    text: 'The chronicler has begun to call you by a name. Your path follows your deeds and changes whenever you do. See the Chronicle ({key:panelChronicle}).' },
  { id: 'destroy', title: 'Ruin is also a path', when: (c) => c.run.slain >= 1,
    text: 'If this people ends, by your hand or by misfortune, you lose nothing: you keep every level and power and simply go on to another people.' },
  { id: 'creatures', title: 'Creatures of legend', when: (c) => c.t >= 420 && c.run.summoned === 0 && !!(c.god.unlocked && c.god.unlocked.summon_dryad),
    text: 'You can call creatures of legend into the world. When you summon one, choose its temper: guard your people, roam free, or ravage.' },
  { id: 'creature_orders', title: 'Commanding creatures', when: (c) => c.run.summoned >= 1,
    text: 'Click one of your creatures to send it somewhere or change its temper. Banish returns any creature to myth.' },
  { id: 'map', title: 'The whole land', when: (c) => c.day >= 2,
    text: '{key:panelMap} opens the map of the whole land. Click it to carry your gaze there.' },
  { id: 'ages', title: 'The ages', when: (c) => c.day >= 3 || num(c.civ.ageProgress) >= 0.5,
    text: 'A people climbs through six ages as it grows in numbers, knowledge and great works. You may hurry them, help them or hold them back.' },
  { id: 'new_age', title: 'A new age', when: (c) => c.chapter >= 1,
    text: 'Each new age brings new buildings, a new way to travel and a new chapter of the Chronicle.' },
  { id: 'rivals', title: 'Other peoples', when: (c) => c.day >= 4 && c.rivalAlive(),
    text: 'Other peoples share this world. They may trade, raid, ally or make war with yours, and your powers reach them too.' },
  { id: 'hud_hide', title: 'Simply watching', when: (c) => c.day >= 4,
    text: 'Press {key:toggleHud} to hide the interface and simply watch your world.' },
  { id: 'weather', title: 'Weather', when: (c) => c.level >= 4,
    text: 'The weather obeys you. Storm, fog, snow and clear skies you call hold for a few days, longer as your mastery grows, and then the season takes the sky back. Call them again whenever you like.' },
  { id: 'possess', title: 'Wearing a creature', when: (c) => c.level >= 6,
    text: 'You can enter a creature of legend and wear it like a garment: choose Possess Creature, then click one.' },
  { id: 'hero', title: 'Heroes', when: (c) => c.level >= 8,
    text: 'Anoint a Hero pours a spark of you into one mortal. Heroes lead, fight and inspire, and the chronicler will follow their story.' },
  { id: 'world_end', title: 'The last power', when: (c) => c.level >= 10,
    text: 'Unmake the World ends this civilization for ever. It is an ending like any other: afterwards you will be offered a new people.' },
  // offered when a power that can end a young people at a stroke (data/powers.js danger 'city') is first taken in hand
  // or first used (sim.api.warnPower, the story tracker): before the click if the UI reports the arming
  { id: 'city_killer', title: 'A killing stroke', when: () => false,
    text: 'One stroke of this can end a young people. Its ring shows its reach (the Trident\'s wound runs in from the nearest shore). Aim with care.' },
  // offered by the creature module through sim.api.showTip when a guard monster slips its leash (never by its own clock)
  { id: 'creature_turned', title: 'A leash slipped', when: () => false,
    text: 'Monsters set to guard may turn. Command it back to heel, banish it, or take the Shepherd of Monsters aspect.' },
  { id: 'titan', title: 'The Titan', when: (c) => c.titanAwake(),
    text: 'The Titan can be fought with every power you own, by your creatures and by the city\'s defenders. Or you may let it win.' },
];
export const TIP_BY_ID = Object.fromEntries(TIPS.map((t) => [t.id, t]));

// The default key of each action named in a tip (mirrors core/input.js ACTIONS; the sim does not import the UI).
export const DEFAULT_KEYS = {
  panForward: 'W', panBack: 'S', panLeft: 'A', panRight: 'D', rotateLeft: 'Q', rotateRight: 'E', godseye: 'V',
  slot1: '1', slot10: '0', cancel: 'Esc', codex: 'Tab', brushSmaller: '[', brushLarger: ']',
  descend: 'F', sprint: 'Shift', formUp: 'Space', formAction: 'E',
  panelGod: 'G', panelCiv: 'C', panelChronicle: 'J', panelMap: 'M', panelPrayers: 'P', toggleHud: 'H',
  pause: 'Space', slower: ',', faster: '.', quickSave: 'F5', quickLoad: 'F9',
  buildPalette: 'B', panelCouncil: 'K', placeRaise: 'Shift', rotatePlacement: 'R',
};
/** Fill {key:action} tokens. labelOf(action) gives the player's binding (e.g. input.bindingLabel); only the
 *  first key of a multi-key binding is shown. Falls back to DEFAULT_KEYS. */
export function keyedTip(template, labelOf) {
  return String(template || '').replace(/\{key:(\w+)\}/g, (m, id) => {
    let l = null;
    if (labelOf) { try { l = labelOf(id); } catch (e) { l = null; } }
    if (typeof l === 'string' && l && l !== '—') return l.split(' / ')[0];
    return DEFAULT_KEYS[id] || id;
  });
}

/** Copy what this god has already been told into the new civilization's story flags. */
export function seedTips(c) {
  const seen = c.god.seenTips;
  if (!seen || typeof seen !== 'object') return;
  for (const id in seen) if (seen[id]) c.flags['tip_' + id] = true;
}

/** Offer a tip now (if this god has not seen it). Returns true if it was emitted. */
export function showTip(c, id) {
  const tip = TIP_BY_ID[id];
  if (!tip || c.flags['tip_' + id]) return false;
  c.flags['tip_' + id] = true;
  const god = c.god;
  if (!god.seenTips || typeof god.seenTips !== 'object') god.seenTips = {};
  god.seenTips[id] = true;
  c.story.nextTipT = c.t + TIP_GAP;
  const template = c.fmt(tip.text);
  // text: with the default keys; template: with {key:action} tokens, for a UI that knows the player's bindings
  c.sim.events.emit('tip', { id: tip.id, title: tip.title, text: keyedTip(template), template });
  return true;
}

/** Once per story tick: offer at most one tip whose moment has come. */
export function updateTips(c) {
  if (c.t < c.story.nextTipT) return;
  const flags = c.flags;
  for (let i = 0; i < TIPS.length; i++) {
    const tip = TIPS[i];
    if (flags['tip_' + tip.id]) continue;
    let ok = false;
    try { ok = !!tip.when(c); } catch (e) { ok = false; }
    if (ok) { showTip(c, tip.id); return; }
  }
}
