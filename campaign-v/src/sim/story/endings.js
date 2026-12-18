// ENDINGS — every one of them is a win for the god. A run ends when
//   · the Titan falls and the city stands        → apotheosis (shepherd) · dread_throne (tyrant) · free_city (absent)
//   · the god sided with the Titan               → titan_pact (the city spared, in thrall) · titanomachy (the city unmade)
//   · the civilization is extinct                → kataklysm (by the god's hand / the world ended) · lost_people (neglect, misfortune)
// endRun() freezes the epilogue (assembled from flags, path, rival fate, hero fate, deed counters, alignment) and the
// statistics of the run into state.story.epilogue, appends ONE record to state.god.chronicle and emits
// 'story:ending' {endingId, ending}. All text is original to this game.
import { AGES } from '../data/ages.js';
import { PEOPLE_BY_ID } from '../data/peoples.js';
import { num, DAY } from './context.js';
import { leadingPath, PATH_INFO } from './path.js';
import { youngMult } from '../divine/god.js';
import { heroDeath } from './beats/deeds.js';
import { standingOf } from './titan.js';

export const ENDINGS = {
  apotheosis: { id: 'apotheosis', title: 'Apotheosis', subtitle: 'The Golden Eternity', tone: 'grace', icon: 'sun', survives: true,
    fate: 'Endures in a golden age', kicker: 'The Titan has fallen · your people endure for ever', xp: ['grace', 1500] },
  dread_throne: { id: 'dread_throne', title: 'The Dread Throne', subtitle: 'They Live Because You Allow It', tone: 'wrath', icon: 'crown', survives: true,
    fate: 'Endures in dread', kicker: 'The Titan has fallen · your people endure, and obey', xp: ['wrath', 1500] },
  free_city: { id: 'free_city', title: 'The Free City', subtitle: 'A People Who Need No Gods', tone: 'wonder', icon: 'crystal', survives: true,
    fate: 'Endures, and walks on alone', kicker: 'The Titan has fallen · your people have outgrown the sky', xp: ['wonder', 1500] },
  titan_pact: { id: 'titan_pact', title: 'The Pact of Stone', subtitle: 'The Two Thrones', tone: 'wonder', icon: 'titan', survives: true,
    fate: 'Lives on beneath god and Titan', kicker: 'You sided with the elder power · the city kneels to you both', xp: ['wonder', 1500] },
  titanomachy: { id: 'titanomachy', title: 'Titanomachy', subtitle: 'The Elder Dawn', tone: 'wrath', icon: 'titan', survives: false,
    fate: 'Unmade by god and Titan together', kicker: 'You sided with the elder power · the world is as it was before names', xp: ['wrath', 1500] },
  kataklysm: { id: 'kataklysm', title: 'Kataklysm', subtitle: 'The World Unmade', tone: 'wrath', icon: 'bolt', survives: false,
    fate: 'Destroyed by their own god', kicker: 'You ended it on purpose · that, too, is a god\'s victory', xp: ['wrath', 1200] },
  lost_people: { id: 'lost_people', title: 'The Lost People', subtitle: 'A Count That Ended', tone: 'quiet', icon: 'laurel', survives: false,
    fate: 'Perished', kicker: 'You let them fall · that, too, is a god\'s victory', xp: ['wonder', 1200] },
};
export const ENDING_IDS = Object.keys(ENDINGS);
const SURVIVAL_BY_PATH = { shepherd: 'apotheosis', tyrant: 'dread_throne', absent: 'free_city' };
const SURVIVES = { apotheosis: true, dread_throne: true, free_city: true };

/**
 * How much of the city came through the Titan's trial, measured against the city it woke to (story.titan.wakePop /
 * wakeStand): 'whole' · 'scarred' (less than 70% of its people or its standing buildings left) · 'pyrrhic' (less than
 * 30%). The survival endings read it, so a golden age is never declared over a razed city.
 */
export function survivalShade(c) {
  const T = c.story.titan, st = c.state;
  const pop0 = num(T.wakePop), stand0 = num(T.wakeStand);
  const popShare = pop0 > 0 ? c.pop / pop0 : 1, standShare = stand0 > 0 ? standingOf(st) / stand0 : 1;
  const worst = Math.min(popShare, standShare);
  return worst < 0.3 ? 'pyrrhic' : worst < 0.7 ? 'scarred' : 'whole';
}
/** The survival endings as they read over a city the Titan all but unmade (shade 'pyrrhic'). */
const PYRRHIC = {
  apotheosis: { subtitle: 'The Embers Kept', fate: 'Endures, a remnant among the ruins', kicker: 'The Titan has fallen · a remnant of your people endures' },
  dread_throne: { subtitle: 'A Throne of Rubble', fate: 'Endures in dread, among the ruins', kicker: 'The Titan has fallen · what is left of your people endures, and obeys' },
  free_city: { subtitle: 'Free, and Very Few', fate: 'Endures, a remnant walking alone', kicker: 'The Titan has fallen · the few who are left walk on alone' },
};
/** …and over a city that came through it scarred (shade 'scarred'): the same ending, its cost admitted. */
const SCARRED = {
  apotheosis: { fate: 'Endures, scarred, in your light', kicker: 'The Titan is gone · your people endure, and rebuild' },
  dread_throne: { fate: 'Endures in dread, and rebuilds', kicker: 'The Titan is gone · your people endure, rebuild, and obey' },
  free_city: { fate: 'Endures, scarred, and walks on alone', kicker: 'The Titan is gone · your people rebuild with their own hands' },
};
/**
 * What the god's hand actually did to a people it ended (story.endingHand, set when the run ends), so the Kataklysm
 * says what happened and never claims a purpose one accidental first cast does not show:
 *   'world'       a world-ending power (Unmake the World, the Deluge): ended on purpose, and the world with them
 *   'stroke'      a single killing stroke (one cast, whatever its hazards went on to do)
 *   'few'         two or three killing strokes, all within a day of the first
 *   'deliberate'  stroke after stroke, over time
 */
export function kataklysmHand(c) {
  if (c.flags.worldEnded) return 'world';
  const n = num(c.run.killCasts), first = c.story.marks.kill;
  if (n === 1) return 'stroke';
  if (n <= 0) return 'deliberate'; // no killing stroke on record (ended by other means of the god's): the long account
  const last = num(c.story.marks.lastKill, c.t);
  if (n <= 3 && first !== undefined && last - first <= DAY) return 'few';
  return 'deliberate';
}
const KATAKLYSM_HAND = {
  world: {},
  deliberate: { subtitle: 'A People Unmade', kicker: 'By your hand, stroke after stroke · that, too, is a god\'s victory' },
  few: { subtitle: 'A People Unmade', fate: 'Ended by their own god in a few strokes', kicker: 'A few strokes of your hand ended them · that, too, is a god\'s victory' },
  stroke: { subtitle: 'A People Unmade', fate: 'Ended at a single stroke by their own god', kicker: 'One stroke of your hand ended them · that, too, is a god\'s victory' },
};
/** "The Titan has fallen" is said only of a Titan that fell; one that went back under its mountain is "gone". */
const kickerFor = (c, e) => (c.story.titan && c.story.titan.weary && /^The Titan has fallen/.test(e.kicker) ? { ...e, kicker: e.kicker.replace(/^The Titan has fallen/, 'The Titan is gone') } : e);
/** The ending record as it reads for this run (the scarred or pyrrhic variant of a survival ending, else the ending itself). */
export function endingFor(c, id) {
  const e = ENDINGS[id];
  if (e && id === 'kataklysm') { const v = KATAKLYSM_HAND[c.story.endingHand || kataklysmHand(c)]; return v ? { ...e, ...v } : e; }
  if (!e || !SURVIVES[id]) return e;
  const shade = c.story.endingShade;
  return kickerFor(c, shade === 'pyrrhic' ? { ...e, ...PYRRHIC[id] } : shade === 'scarred' ? { ...e, ...SCARRED[id] } : e);
}

// ── the long-form epilogue ──────────────────────────────────────────────────────────────────────
/** How the Titan left the world: 'unmade' (banished at a word) · 'weary' (it turned back) · 'slain'. */
const titanEnd = (c) => { const T = c.story.titan; return T.unmade ? 'unmade' : T.weary ? 'weary' : 'slain'; };
const MAIN = {
  apotheosis: (c) => (titanEnd(c) === 'unmade' ? 'The Titan is gone. You spoke one word and the mountain closed over it like water over a stone, and already there are wildflowers on the scar. {city} stands. '
    : titanEnd(c) === 'weary' ? ((c.story.endingShade || survivalShade(c)) === 'whole'
      ? 'The Titan came as far as the walls, found them kept, and went back under its mountain to sleep another age. Already there are wildflowers in its footprints. {city} stands. '
      : 'The Titan broke what it would of {city}, and then, as if it had made its point, went back under its mountain to sleep another age. There are wildflowers in its footprints already, and in the rubble. {city} stands. ')
    : 'The Titan lies along the plain like a second range of hills, and already there are wildflowers in the folds of it. {city} stands. ')
    + (c.flags.titan === 'defend' ? 'When the elder power rose you set yourself between it and them, and they saw you do it, and that sight will outlast marble. ' : 'When the elder power rose, they found that you had not left them, and that knowledge will outlast marble. ')
    + 'What follows has no more chapters, {god}, only seasons: harvest after harvest, lamp after lamp lit first for you, a people who are not afraid of the dark because they know by long experience who is in it. Mortals have a word for a tale that ends this way. Gods, I think, simply call it keeping a promise.',
  dread_throne: (c) => (titanEnd(c) === 'unmade' ? 'The Titan is gone, dismissed at a word like a servant, and {city} is alive, and no one in it is under any illusion as to why. They watched two terrible things meet over their roofs, and the more terrible one did not even raise its voice. '
    : titanEnd(c) === 'weary' ? 'The Titan has gone back under its mountain, and {city} is alive, and no one in it is under any illusion as to why. An elder of the old dark looked at what rules here and thought better of it. '
    : 'The Titan is dead, and {city} is alive, and no one in it is under any illusion as to why. They watched two terrible things contend for them and the more terrible one won. ')
    + 'So the city endures: straight streets, full granaries, quiet evenings, and every head bowed at the hour you appointed. They will last a thousand years, because you will not permit them to do otherwise. It is not love. It was never going to be love. But they are alive to dread you, {god}, every one of them, and their children after; and there are many gods who cannot say so much.',
  free_city: (c) => (titanEnd(c) === 'unmade' ? 'The Titan never reached the third wall. You sent it back under the mountain with a single word, the first you had spent on {city} in a long age, and then the sky was quiet again. {city} stands, on walls that mortal hands raised with no one watching. '
    : titanEnd(c) === 'weary' ? 'The Titan broke against the third wall and turned back, worn down by ' + (c.flags.lastNight === 'theirs' ? 'the white fire of the Aetherion' : 'crystal, geometry and stubbornness') + ', and the hands on the levers were mortal hands. {city} stands, and it knows exactly who saved it. '
    : c.story.titan.byGod ? 'The Titan fell at the third wall. The last blow was yours, the first you had struck for {city} in a long age; but the wall it broke against was raised by mortal hands with no one watching. {city} stands. '
    : 'The Titan fell at the third wall, brought down by ' + (c.flags.lastNight === 'theirs' ? 'the white fire of the Aetherion' : 'crystal, geometry and stubbornness') + ', and the hands on the levers were mortal hands. {city} stands, and it knows exactly who saved it. ')
    + 'They still keep your temple. They sweep it; they bring visitors. But when a child there asks who made the world safe, the answer given is "we did", and it is ' + (titanEnd(c) === 'unmade' || c.story.titan.byGod ? 'very nearly true' : 'true') + '. You watched a few dozen frightened creatures round a fire become a people who can face the elder dark alone. Whether you freed them or merely left them, {god}, the result is the same marvel. They do not need you. I have never seen a god given a finer compliment.',
  titan_pact: () => 'There are two thrones over {city} now. One is in the sky, where it always was. The other is the sacred mountain itself, where the Titan sits with its chin on its fist and watches the lamps come on in the evening, patient as geology. '
    + 'The people live. They plant, marry, and do not look up. They have learned the last lesson a people can learn, which is that the powers of the world may make common cause against them at any hour, for no reason they will ever be told. You have an elder of the old dark for a hound, {god}, and a city for its dish. None of your kind has ever held so much. I record it as a victory. It is certainly not anything else.',
  titanomachy: () => 'Where {city} stood there is a field of fused crystal, and it is already sinking under the grass. The Titan went through the capital like a tide through a sandcastle, and you went with it. '
    + 'The old stories say your kind took the world from its kind. Today, between you, the two of you gave it back: no walls, no lamps, no names, only wind and tall weather, the way it was in the first morning. The Titan has lain down in the ruins to sleep. It trusts you. I am the last mortal thing in this country, {god}, and I am only ink. A god may make the world, and a god may unmake it. You have now done both, and there is no one left to say which was the greater work.',
  kataklysm: (c) => {
    const hand = c.story.endingHand || kataklysmHand(c);
    if (hand === 'stroke' || hand === 'few') {
      return (hand === 'stroke' ? 'It took a single stroke. ' : 'It took a few strokes, close together. ')
        + (c.age === 0 ? 'The {people} were few, and new, and had built close together around one fire, and when the ground had stopped moving they were not there. '
          : 'The {people} had come a long way under your eye, and they did not see the end coming, and when it was over they were not there. ')
        + 'Whether you meant it, or only wished to see what your hand could do, I cannot say, and I will not guess. '
        + 'I will say this plainly, because you should hear it from someone: the world was yours, and so was this. Mortals learn what a thing can do by trying it; so, it seems, do gods. You know now what your hand can do, and the next people will live under a god who knows it. It is finished.';
    }
    return (hand === 'world' ? 'You unmade it. Sky, sea and earth turned on them together at your word, and the count of the {people} stops in the middle of a line. '
      : 'One by one, and then all together, you put them out, as a hand goes round a house at night pinching the lamps. The count of the {people} ends here, and it ends by your choice. ')
      + 'I will not pretend to you that it was not magnificent. Nor will I pretend they were not afraid. But I have kept many counts, and I say this plainly, because you should hear it from someone: the world was yours. Building it up and breaking it down are the same right. They lived because you were watching, and they ended because you decided, and between those two facts lies everything a god is. It is finished. It was yours to finish.';
  },
  lost_people: (c) => 'The last fire of the {people} has gone out. ' + (c.flags.fellToTitan ? 'They stood against the Titan as long as flesh can, and it was not long enough. '
    : c.story.marks.famine !== undefined && c.story.marks.famineOver === undefined ? 'It was hunger in the end: the oldest enemy, and the quietest. '
    : c.story.marks.plague !== undefined && c.story.marks.plagueOver === undefined ? 'It was the sickness in the end, passing from hand to hand until there were no more hands. '
    : 'No single blow did it. Peoples seldom die of one thing; they die of an accumulation, the way a year does. ')
    + 'For them this is for ever, and I will not make it smaller than it is. But hear me, {god}, for I have sat beside this before: it is not a judgement on you. The world is wide and old and does not always bend, even to its gods. You are not lessened. You carry everything you learned among them, and every power, and somewhere under this same sky another small fire has just been lit by people who do not yet know your name. When you are ready, they are waiting.',
};

const titanGone = (c) => (titanEnd(c) === 'unmade' ? 'You spoke one word and the Titan was gone under the mountain. '
  : titanEnd(c) === 'weary' ? 'The Titan has gone back under its mountain. ' : 'The Titan lies along the plain like a second range of hills. ');
const MAIN_PYRRHIC = {
  apotheosis: (c) => titanGone(c) + 'Of {city} there is little left standing: a temple door, a few roofs, the line of a street under the rubble, and the {people} who lived, sitting in the ash and counting one another. '
    + (c.flags.titan === 'defend' ? 'When the elder power rose you set yourself between it and them, and they saw you do it. ' : 'When the elder power rose, they found that you had not left them. ')
    + 'There will be no golden age this year, {god}, nor the next. But every fire they light in the ruins they light first for you, and the children born in tents will be told who stood in the sky when the mountain walked. A people is not its walls. It is a promise kept, and this one you have kept, if only just.',
  dread_throne: (c) => titanGone(c) + 'What is left of {city} is alive, and very small, and no one in it is under any illusion as to why. '
    + 'They are clearing the rubble in straight lines, and every head is bowed at the hour you appointed. There are not many heads. You rule a ruin now, {god}, and the few who live in it fear you more than they ever feared the mountain. Whether that is a throne or only a habit, the next age will tell.',
  free_city: (c) => titanGone(c) + 'Most of {city} went with it. The few who are left walked out of the rubble on their own feet and have begun, with no one watching, to clear a single street. '
    + 'They do not look up for help; they never learned to. Whether that is freedom or only stubbornness, {god}, it is what remains of them, and it is still standing.',
};
const TENTHS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** What the trial cost a city that came through it scarred. */
function costLine(c) {
  const T = c.story.titan, stand0 = num(T.wakeStand), pop0 = num(T.wakePop);
  const lost = stand0 > 0 ? Math.round(10 * Math.max(0, 1 - standingOf(c.state) / stand0)) : 0;
  const dead = Math.max(0, Math.round(pop0 - c.pop));
  const bits = [];
  if (lost >= 1) bits.push(TENTHS[Math.min(10, lost)] + ' in every ten of its roofs ' + (lost === 1 ? 'is' : 'are') + ' rubble');
  if (dead >= 1) bits.push('the {people} are ' + dead + ' fewer than on the morning the mountain opened');
  if (!bits.length) return '';
  return 'It did not come cheaply: ' + joinList(bits) + '. They are rebuilding already.';
}

function voiceLine(c) {
  const v = c.flags.voice;
  if (v === 'oracle') return 'The Oracle you seated spoke for you to the end: nine hundred riddles, and they are still arguing over the last one.';
  if (v === 'cult') return 'The Veiled Ones you raised kept your temple to the end, and kept everyone else out of it.';
  if (v === 'philosopher') return c.story.silenced && c.story.silenced.iron_voice
    ? 'The school of {voice}, who was left to the scholars when no god claimed her voice, taught to the end that a prophecy needs no god to be true.'
    : 'The school of {voice}, whom you sent to the scholars, taught to the end that a prophecy needs no god to be true.';
  return '';
}
function rivalLine(c) {
  if (!c.flags.rivalName) return '';
  let r = c.flags.rival;
  // the world may have moved on since the omen: say what is true now
  const live = c.rival();
  if (!live || live.alive === false || live.relation === 'destroyed') r = 'destroyed';
  else if (live.relation === 'war' && r !== 'war') r = 'turned';
  else if ((r === 'ally' && live.relation !== 'ally') || (r === 'vassal' && live.relation !== 'vassal')) r = 'apart';
  if (r === 'turned') return 'Whatever was sworn with {rival} did not hold; the two cities ended the age at war, and neither has forgotten why.';
  if (r === 'destroyed') return 'Of {rival} there is a bare hill, and a habit, among shepherds, of grazing elsewhere.';
  if (r === 'ally') return '{rival}, bound to them by the oath you witnessed, stood with them to the last, and the two names are now said as one.';
  if (r === 'vassal') return '{rival}, which you gave them as a prize, paid its tribute to the end, and kept what it truly thought in its poems.';
  if (r === 'war') return 'The war with {rival} that began in a dream was never ended, only interrupted.';
  if (r === 'trade' || r === 'peace') return 'With {rival} they traded salt and rumours to the end, and never quite trusted each other, and never came to blows.';
  return '{rival}, their neighbours across the ridge, were left to find their own fate, and I keep no count of it.';
}
export function heroLine(c) {
  const f = c.flags;
  if (!f.heroName) return '';
  if (f.heroEnd === 'stars') return '{hero} is seven stars over the mountain, and sailors steer by them.';
  if (f.heroEnd === 'dynasty') return 'The blood of {hero} held the throne to the last, expecting favours.';
  if (f.heroEnd === 'mortal') return '{hero} lies under a plain stone that says a mortal life sufficed.';
  if (f.heroFate === 'struck') return '{hero}, whom you struck down at the tree line, is remembered with bread left in secret.';
  if (f.heroFate === 'fallen') return '{hero}, who died alone on the mountain, is remembered as the price of an unanswered look.';
  if (f.heroFate === 'champion') return '{hero} was your champion in every war, and never asked a wage.';
  if (f.heroFate === 'usurper') return '{hero}, to whom you whispered of crowns, took one, and held it hard.';
  if (f.heroFate === 'selfmade') return '{hero} climbed without you, came down alive, and laughed when asked which god had helped.';
  const h = c.hero();
  if (f.heroDead || f.heroLost || (h && !h.alive)) {
    const how = heroDeath(f.heroLost || f.heroDead || h.cause);
    return f.hero === 'blessed' ? '{hero}, the child you marked, ' + how + ', and they still sing the hurried song made for {him}.'
      : '{hero}, the child who once looked up at you, ' + how + ', and is remembered by a few.';
  }
  // the run's length decides what can honestly be said of a child who is still alive
  const years = Math.max(0, num(c.year) - num(f.heroYear, 0));
  const long = c.runDays() >= 60 && (f.heroYear === undefined || years >= 6);
  if (f.hero === 'blessed') return long ? '{hero}, the child you marked, wore that mark for a lifetime.' : '{hero}, the child you marked, still wears the mark, and the rest of the tale is {his} own.';
  return long ? '{hero}, the child who once looked up at you, grew old among them.' : '{hero}, the child who once looked up at you, is still looking.';
}
function deedsLine(c) {
  const r = c.run, parts = [];
  const years = Math.max(1, c.year);
  parts.push('In ' + (years === 1 ? 'a single year' : years + ' years') + ' of my count');
  const bits = [];
  if (r.answered > 0 || r.ignored > 0) bits.push('you answered ' + plural(r.answered, 'prayer') + ' and let ' + (r.ignored === 0 ? 'none' : r.ignored) + ' fall unanswered');
  if (r.slain > 0) bits.push(plural(r.slain, 'of your own people', 'of your own people') + ' died by your hand');
  if (r.summoned > 0) bits.push('you loosed ' + plural(r.summoned, 'creature') + ' of legend upon the world');
  if (r.silences > 0) bits.push('you met ' + plural(r.silences, 'omen') + ' with silence');
  if (r.descents > 0) bits.push('you walked among them ' + (r.descents === 1 ? 'once' : r.descents + ' times') + ' in a borrowed shape');
  if (!bits.length) bits.push('you watched, and for the most part only watched');
  return parts[0] + ' ' + joinList(bits) + '.';
}
function natureLine(c, path, endingId) {
  const a = num(c.god.alignment);
  // a god who unmade them is not remembered by the gentle name, whatever they called it before
  if (endingId === 'kataklysm' && path === 'shepherd') return 'They had called you the Shepherd, until the end. ' + (a < -35 ? 'Your hand, at the last, was a heavy one.' : 'No one was left to choose another word.');
  const lean = a > 35 ? 'Your hand, on balance, was a gentle one.' : a < -35 ? 'Your hand, on balance, was a heavy one.' : 'Your hand was neither gentle nor heavy for long; you were, as gods go, hard to predict.';
  const p = !path ? 'They never did settle on a word for you; there was not the time.'
    : path === 'shepherd' ? 'They knew you as the Shepherd.' : path === 'tyrant' ? 'They knew you as the Tyrant.' : 'They knew you, when they thought of you, as the Absent.';
  return p + ' ' + lean;
}
const FAREWELL = {
  apotheosis: 'I shall stay on here a while, if I may. It is pleasant to chronicle a happiness. But there are other fires, {god}, and you were never one to watch only one.',
  dread_throne: 'My count of this people will go on for ever now, one obedient year after another. If that should ever bore you, there are other peoples, and they have not yet learned to be afraid.',
  free_city: 'They no longer require a chronicler either; they keep their own records now, and keep them well. So I am free to follow you. There are other fires.',
  titan_pact: 'I will keep writing. Someone must. But there are other peoples under this sky, {god}, should you wish to try what else you might be.',
  titanomachy: 'I close this book. There are other worlds, and other small fires in them. When you are ready, I will sharpen a new pen.',
  kataklysm: 'I close this book. There are other worlds, and people in them who have not yet met you. When you are ready, I will sharpen a new pen.',
  lost_people: 'I close this book gently. When you are ready, I will open a new one, and we will learn their names together.',
};
/** Farewells over a city that came through scarred. */
const FAREWELL_SCARRED = {
  apotheosis: 'I shall stay on here a while, if I may, and help them rebuild. There is happiness still to chronicle, a little further off than it was. But there are other fires, {god}, and you were never one to watch only one.',
};
/** Farewells over a city the Titan all but unmade (no "happiness" over the ash). */
const FAREWELL_PYRRHIC = {
  apotheosis: 'I shall stay on here a while, if I may, and help them count the living. It is no golden age. But it is a beginning, {god}, and there are other fires besides.',
  dread_throne: 'My count of this people will go on, one obedient year after another, until there are enough of them again to be afraid in crowds.',
  free_city: 'There are too few of them to need a chronicler, and they will not ask for one. So I am free to follow you. There are other fires.',
};
function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
function joinList(a) { return a.length <= 1 ? a.join('') : a.slice(0, -1).join('; ') + '; and ' + a[a.length - 1]; }

/** Assemble the epilogue paragraphs for an ending from the state as it is now. */
export function composeEpilogue(c, endingId) {
  const path = c.flags.endingPath || leadingPath(c);
  const out = [];
  const shade = SURVIVES[endingId] ? (c.story.endingShade || survivalShade(c)) : 'whole';
  const main = shade === 'pyrrhic' && MAIN_PYRRHIC[endingId] ? MAIN_PYRRHIC[endingId](c) : MAIN[endingId] ? MAIN[endingId](c) : '';
  out.push(c.fmt(main));
  const mid = [shade === 'scarred' ? costLine(c) : '', voiceLine(c), rivalLine(c), heroLine(c)].filter(Boolean).join(' ');
  if (mid) out.push(c.fmt(mid));
  out.push(c.fmt(deedsLine(c) + ' ' + natureLine(c, knownPath(c, path, endingId), endingId)));
  out.push(c.fmt((shade === 'pyrrhic' && FAREWELL_PYRRHIC[endingId]) || (shade === 'scarred' && FAREWELL_SCARRED[endingId]) || FAREWELL[endingId] || ''));
  return out.filter(Boolean);
}

/** The path the people actually spoke (null: they never settled on a word for the god). */
function knownPath(c, path, endingId) {
  if (!path) return null;
  return c.story.path || SURVIVAL_BY_PATH[path] === endingId ? path : null;
}

/** The statistics of the run shown on the ending screen. */
export function runStats(c) {
  const r = c.run, st = c.state, stats = st.civ.stats || {}, xp = st.god.xp || {};
  const path = c.flags.endingPath || leadingPath(c);
  return [
    { label: 'Years watched', value: String(Math.max(1, c.year)) },
    { label: 'Age reached', value: AGES[c.age].name },
    { label: 'Most souls alive', value: String(Math.max(num(stats.peakPop), c.pop)) },
    { label: 'Known as', value: knownAs(c, knownPath(c, path, c.story.ending), c.story.ending) },
    { label: 'Prayers answered', value: String(r.answered) },
    { label: 'Prayers unanswered', value: String(r.ignored) },
    { label: 'Slain by your hand', value: String(r.slain) },
    { label: 'Powers used', value: String(r.casts) },
    { label: 'Creatures loosed', value: String(r.summoned) },
    { label: 'Omens answered', value: r.choices + ' · ' + r.silences + ' in silence' },
    { label: 'Descents in animal form', value: String(r.descents) },
    { label: 'God level', value: String(c.level) },
    { label: 'Grace · Wrath · Wonder', value: Math.round(num(xp.grace)) + ' · ' + Math.round(num(xp.wrath)) + ' · ' + Math.round(num(xp.wonder)) },
  ];
}

function knownAs(c, path, endingId) {
  const name = PATH_INFO[path || 'none'].name;
  return endingId === 'kataklysm' && path === 'shepherd' ? name + ', until the end' : name;
}

/** What 'story:ending' carries and sim.api.storyEnding() returns (null while the run is live). */
export function endingView(c) {
  const story = c.story, e = endingFor(c, story.ending);
  if (!e) return null;
  const ep = story.epilogue || { paragraphs: composeEpilogue(c, e.id), stats: runStats(c) };
  return {
    id: e.id, title: e.title, subtitle: e.subtitle, tone: e.tone, icon: e.icon, survives: e.survives, fate: e.fate,
    // the Titan need not have died for the city to be standing at the end
    kicker: titanEnd(c) === 'slain' ? e.kicker : e.kicker.replace('The Titan has fallen', titanEnd(c) === 'unmade' ? 'The Titan is unmade' : 'The Titan has turned back'),
    path: c.flags.endingPath || leadingPath(c), epilogue: ep.paragraphs, stats: ep.stats,
    civName: c.cityName, peopleName: c.peopleName,
    /** something is left to watch: living mortals of this people, or at least a world that was not unmade */
    canWatch: e.survives || !c.flags.worldEnded,
    chronicle: (c.god.chronicle || []).slice(),
  };
}

/** One record per civilization in the god's own history (state.god.chronicle persists from run to run). */
function pushChronicle(c, e) {
  const story = c.story, st = c.state, god = st.god;
  if (story.chronicled) return;
  story.chronicled = true;
  if (!Array.isArray(god.chronicle)) god.chronicle = [];
  let sum = null;
  const api = c.sim.api;
  if (api.civSummary) { try { sum = api.civSummary(); } catch (err) { sum = null; } }
  const people = PEOPLE_BY_ID[st.civ.peopleId];
  const rec = {
    name: (sum && typeof sum.name === 'string' && sum.name) || st.civ.name || (people ? 'The ' + people.name : 'A nameless people'),
    people: (sum && typeof sum.people === 'string' && sum.people) || (people ? people.name : String(st.civ.peopleId || '')),
    fate: e.fate,
    age: num(sum && sum.age, c.age),
    years: Math.max(1, num(sum && sum.years, c.year)),
    ending: e.id,
    // extras (beyond the typedef) for the Chronicle panel
    endingTitle: e.subtitle && e.title === 'Titanomachy' ? e.title + ': ' + e.subtitle : e.title,
    peopleId: st.civ.peopleId, peakPop: Math.max(num(sum && sum.peakPop), num(st.civ.stats && st.civ.stats.peakPop), c.pop),
    path: c.flags.endingPath, seed: st.seed,
  };
  // if another module already wrote this civilization's record (same run), complete it instead of duplicating it
  const last = god.chronicle[god.chronicle.length - 1];
  if (last && !last.ending && (last.seed === st.seed || (last.name === rec.name && last.seed === undefined))) Object.assign(last, rec);
  else god.chronicle.push(rec);
}

/**
 * How much of an ending's reward the god receives: the weight of the civilization's life. A people who lived through
 * the ages and met the Titan give the whole of it; a hamlet ended within the hour gives a quarter (so that ending a
 * civilization is always a win, but wiping out a camp of shelters in a minute is not the fastest road to level 30).
 */
export function endingWeight(c) {
  // a people of a day or two weighs little (one early blow must not out-level a god who has tended it for days);
  // a month of tending, or a few ages, weighs in full
  return Math.max(0.05, Math.min(1, 0.05 + Math.max(0, num(c.runDays())) / 25 + Math.max(0, num(c.age)) * 0.16));
}

/** Conclude the run. Returns true if this call ended it. `engine` is the BeatEngine (for the journal). */
export function endRun(c, engine, endingId) {
  const story = c.story, e = ENDINGS[endingId];
  if (!e || story.ending) return false;
  c.flags.endingPath = leadingPath(c);
  story.ending = e.id;
  story.endT = c.t;
  // a survival ending reads the city as it really is (a razed capital is not declared a golden age)
  story.endingShade = SURVIVES[e.id] ? survivalShade(c) : null;
  // a people the god ended: what the god's hand actually did, over time (a single first stroke is not 'on purpose')
  story.endingHand = e.id === 'kataklysm' ? kataklysmHand(c) : null;
  story.queue.length = 0;
  story.asked = {};
  // (the young-god boost that speeds a new god's first levels is not applied to the reward for ending a run)
  const boost = c.sim.api && c.sim.api.awardXp ? youngMult(num(c.god.level, 1)) : 1;   // (the divine module applies it; the fallback does not)
  c.xp(e.xp[0], Math.round(e.xp[1] * endingWeight(c) / boost), 'ending');
  // the epilogue and its statistics are written after the reward, so 'God level' is the level the god ends on
  story.epilogue = { paragraphs: composeEpilogue(c, e.id), stats: runStats(c) };
  const shown = endingFor(c, e.id);
  engine.journal('ending', shown.title + ' · ' + shown.subtitle, story.epilogue.paragraphs[0] || '', null);
  pushChronicle(c, shown);
  c.log('The tale of ' + c.cityName + ' is told: ' + e.title + '.', 'story');
  c.sim.events.emit('story:ending', { endingId: e.id, ending: endingView(c) });
  return true;
}

/** Once per story tick: has the run reached an ending? */
export function checkEndings(c, engine) {
  const story = c.story, f = c.flags, T = story.titan;
  if (story.ending) return;
  const death = story.death;
  if (death) {
    if (c.t - num(death.t, c.t) < 4) return; // a breath, so the last blows land before the curtain
    if (f.sided && T.state !== 'asleep') { endRun(c, engine, 'titanomachy'); return; }
    if (T.state === 'awake' && !death.byGod) f.fellToTitan = true;
    endRun(c, engine, death.byGod || f.worldEnded ? 'kataklysm' : 'lost_people');
    return;
  }
  if (f.worldEnded) {
    c.mark('worldEnded');
    if (c.since('worldEnded') > DAY * 1.5) endRun(c, engine, 'kataklysm');
    return;
  }
  if (T.state === 'spared') { c.mark('spared'); if (c.since('spared') >= 6) endRun(c, engine, 'titan_pact'); return; }
  if (T.state === 'fallen') { if (c.t - num(T.fallT, c.t) >= 6) endRun(c, engine, SURVIVAL_BY_PATH[leadingPath(c)] || 'apotheosis'); return; }
  // the god refused the city's surrender: if the Titan has had its way for long enough, the city is counted unmade
  if (f.sided && f.noMercy && c.daysSince('noMercy') >= 10) endRun(c, engine, 'titanomachy');
}
