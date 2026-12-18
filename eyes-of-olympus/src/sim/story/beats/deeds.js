// REACTIVE BEATS — the chronicler notices what the god DOES. Each fires once per civilization, in any age,
// from counters and marks kept by tracker.js (never directly from events, so saves and loads lose nothing).
// All text is original to this game.
import { CREATURE_BY_ID } from '../../data/creatures.js';
import { FORMS } from '../../data/forms.js';
import { num } from '../context.js';

const SCULPT = ['raise', 'lower', 'smooth'];
const CATACLYSMS = ['quake', 'meteor', 'volcano', 'wave', 'flood', 'tornado', 'firestorm', 'judgement', 'tartarus', 'sig_poseidon', 'sig_zeus'];
const CHANGES = ['metamorph', 'petrify'];
const FIRES = ['fire', 'scorch'];

const heldNow = (c) => { const L = c.state.living; return !!(c.civ.alive && L && L.deaths && L.deaths.held); };
const heldStone = (c) => { const L = c.state.living; return !!(L && L.deaths && L.deaths.heldStone); };

export const DEEDS = [
  // every mortal of the people in another shape (living/death.js holds them): the god decides what becomes of them.
  // It is asked again if they are given back and all changed again (tracker.js, 'civ:held'); it is withdrawn if they
  // are woken some other way.
  { id: 'deed_held', chapter: null, kind: 'omen', icon: 'mask', title: 'Held, Not Dead', urgent: true,
    when: heldNow, stale: (c) => !heldNow(c),
    text: (c) => (heldStone(c)
      ? 'There is no one left in {city} who can move. They stand where your gaze found them: a woman with a water jar, a boy halfway through a jump, an old man with his mouth open on a word. They are not dead, {god}. Stone is patient, and they are waiting inside it. I have stopped the count. Tell me whether to begin it again.'
      : 'There is no one left in {city} in the shape they were born to. The hearths are tended by no one; there are beasts in the doorways and trees in the lanes that were people yesterday. They are not dead, {god}, only changed, and changed things can be changed back. I have stopped the count. Tell me whether to begin it again.'),
    options: [
      { id: 'restore', label: 'Give them back their shape', hint: 'All of them wake · they will not forget who woke them', tone: 'grace', lean: { shepherd: 6 }, xp: ['grace', 40],
        effect: (c) => {
          const api = c.sim.api, t = c.t;
          for (const p of c.state.people) {
            if (!p.alive || p.civId !== 0 || !p.shape) continue;
            if (api.transformPerson) api.transformPerson(p, null); else p.shape = null;
            if (!p.shape) { p.urge = { kind: 'pray', until: t + 20 }; p.faith = Math.min(100, num(p.faith, 30) + 15); }
          }
        },
        result: 'You spoke their names, and the stone remembered it had been skin. They woke mid-step and mid-word and finished both, and then they saw the moss on their shoulders and understood how long they had stood. No one in {city} will ever again doubt that the world can be undone, or by whom.' },
      { id: 'release', label: 'Let them go', hint: 'The tale of the {people} ends here, by your word', tone: 'wrath', lean: { tyrant: 6 }, xp: ['wrath', 40],
        effect: (c) => { if (c.sim.api.letShapedGo) c.sim.api.letShapedGo({ byGod: true }); },
        result: 'You turned away, and the waiting ended. They will stand there now through rain and summer, softening a little every century, a city of statues with no sculptor. Travellers will make up stories about them. None of the stories will be as strange as the truth.' },
      { id: 'years', label: 'Leave them to the years', hint: 'Silence lets them go', tone: 'quiet', lean: { absent: 4 }, xp: ['wonder', 20], silent: true,
        effect: (c) => { if (c.sim.api.letShapedGo) c.sim.api.letShapedGo({ byGod: c.castsAny(CHANGES) > 0, silent: true }); },
        result: 'No word came, and after a while the waiting stopped being waiting and became only standing. Moss took them, and then ivy. The count is closed.' },
    ] },

  // answered at once: the god is standing among them
  { id: 'deed_recognised', chapter: null, kind: 'omen', icon: 'eye', title: 'The Stranger Among Them', urgent: true, timeoutDays: 1,
    when: (c) => { const f = c.god.form; return !!f && c.since('descent') > 15 && c.near(f.x, f.z, 38) >= 3; },
    // the shape she saw is remembered, so the omen still names it when it is read after the god has risen (or taken another)
    onPresent: (c) => { const f = c.god.form; if (f) c.flags.strangerForm = { kind: f.kind || 'form', type: f.type }; },
    text: 'You are walking among them as {a:stranger}, and they see {a:stranger}: all but one. A small girl has been watching you far too long. She has noticed that the dogs will not bark at you, and that you cast your shadow a little late. Now she is tugging her mother\'s sleeve and pointing, and she is using your name.',
    options: [
      { id: 'reveal', label: 'Let her see what you are', hint: 'Devotion rises · you learn another shape', tone: 'grace', lean: { shepherd: 6 }, xp: ['wonder', 60],
        effect: (c) => { c.flags.recognised = 'revealed'; c.faithFear(8, 0); for (const f of FORMS) if (c.unlockForm(f.id)) break; },
        result: 'For one heartbeat you let the animal shape go thin as smoke with the light behind it. The girl laughed out loud. Her mother saw nothing; but that child will be a priestess, and she will describe this afternoon to crowds for seventy years without altering a word.' },
      { id: 'frighten', label: 'Show her why one does not point at gods', hint: 'Dread rises · the tale spreads', tone: 'wrath', lean: { tyrant: 6 }, xp: ['wrath', 60],
        effect: (c) => { c.flags.recognised = 'frightened'; c.faithFear(0, 9); },
        result: 'You turned your head and let her see, for an instant, how much of you there is. She did not scream. She went white and silent and has not pointed at anything since. By nightfall every door in the quarter was barred against stray animals.' },
      { id: 'slip', label: 'Be only an animal', hint: 'A riddle for the scholars · Knowledge +25', tone: 'quiet', lean: { absent: 4 }, xp: ['wonder', 40], silent: true,
        effect: (c) => { c.flags.recognised = 'slipped'; c.res('knowledge', 25); },
        result: 'You scratched an ear, yawned, and wandered off, entirely beast. The mother scolded the girl for telling tales. The girl knows what she saw. She will spend her life trying to prove it, and that is how natural philosophy gets started.' },
    ] },

  { id: 'deed_first_bolt', chapter: null, kind: 'deed', icon: 'bolt', title: 'The First Bolt',
    when: (c) => c.story.marks.bolt !== undefined,
    text: 'You have thrown your first thunderbolt over this people, and they felt it in their teeth. Understand what you did, {god}. Until this hour the sky was weather. From this hour it is a temperament.' },

  { id: 'deed_first_answer', chapter: null, kind: 'deed', icon: 'hands', title: 'Asked and Answered',
    when: (c) => c.run.answered >= 1,
    text: 'Someone asked, and you answered, and they know it. Look at the one who prayed, running from hearth to hearth to tell it. By nightfall every one of them will have thought of something to ask for. That is the nature of the thing you have just begun.',
    xp: ['grace', 15] },

  { id: 'deed_first_kill', chapter: null, kind: 'deed', icon: 'skull', title: 'A Name in the Count',
    when: (c) => c.run.slain >= 1,
    text: 'A mortal of your own people is dead by your hand: the first. I have written the name in the count; I write them all. I do not judge, {god}. Chroniclers who judge are not asked back. I only note that they will never again look at the sky without doing a small sum in their heads.' },

  { id: 'deed_first_heal', chapter: null, kind: 'deed', icon: 'hands', title: 'The Mending Light',
    when: (c) => c.casts('heal') >= 1,
    text: 'A light came down, and where it touched, the fever broke and the bone knit. They are standing in a ring around the healed, touching the new skin as if it were hot. They did not know the world could be repaired. They thought things only wore out.' },

  { id: 'deed_rain', chapter: null, kind: 'deed', icon: 'wave', title: 'Rain on Request',
    when: (c) => c.casts('rain') >= 1,
    text: 'You have called the rain, and it came like a dog to its name. They are standing in it with their mouths open. From this day, {god}, every drought will be your decision and every flood your mood. Weather was simpler for everyone when it was nobody\'s fault.' },

  { id: 'deed_shaped', chapter: null, kind: 'deed', icon: 'mountain', title: 'The Land Keeps the Mark',
    when: (c) => c.castsAny(SCULPT) >= 3,
    text: 'You pressed your thumb into the world and it kept the print. Where there was a slope there is a shelf; where there was a shore there is a harbour. They will draw their maps around what you did today, and within three generations they will swear it was always so.',
    xp: ['wonder', 15] },

  { id: 'deed_fire', chapter: null, kind: 'deed', icon: 'fire', title: 'Fire from Your Hand',
    when: (c) => c.castsAny(FIRES) >= 1,
    text: 'You have kindled a flame with your own hand and watched which way it ran. Fire is the one gift that needs no worshipper: it will go on by itself, eating whatever it is given, until something stops it. I mention this only because you are the something.' },

  { id: 'deed_creature', chapter: null, kind: 'deed', icon: 'serpent', title: 'A Thing out of Story',
    when: (c) => c.run.summoned >= 1,
    text: (c) => { const d = CREATURE_BY_ID[c.flags.firstCreature]; return 'You have set ' + (d ? 'the ' + d.name : 'a creature of legend') + ' loose in the waking world. Until today such things lived only in what grandmothers told by the fire. The grandmothers, I may say, are being insufferable about it.'; },
    xp: ['wonder', 15] },

  { id: 'deed_wild', chapter: null, kind: 'deed', icon: 'serpent', title: 'Something from the Old Dark',
    when: (c) => c.run.wildSeen >= 1,
    text: 'A monster has come down out of the wild places: not one of yours. The world was old before you took it up, {god}, and not everything in it asks your leave. Your mortals are looking from the beast to the sky and back again. They are waiting to see whether you consider this your business.' },

  { id: 'deed_monster_slain', chapter: null, kind: 'deed', icon: 'sword', title: 'The Monster-Slayers',
    when: (c) => c.run.monstersSlain >= 1,
    text: (c) => 'The monster is dead. They have hung its hide on the gate. ' + c.byPath({
      shepherd: 'The song they are making about it gives you the first verse and themselves the rest, which seems to me a fair division.',
      tyrant: 'They are careful, in the telling, to say it was your will. They are not certain it was. They are careful anyway.',
      absent: 'The song they are making about it has nine verses and you are in none of them.',
      none: 'By tomorrow there will be a song, and by next year the beast will have grown two more heads in it.' }) },

  { id: 'deed_anointed', chapter: null, kind: 'deed', icon: 'laurel', title: 'A Spark in Mortal Clay',
    when: (c) => c.story.marks.anointed !== undefined,
    text: (c) => 'You have poured a spark of yourself into ' + (c.flags.anointedName || 'a mortal') + ', and it took. Watch that one. They will lift what cannot be lifted and walk where others run away, and all of it will be credited to you, until the day they begin to wonder whether the strength was ever yours at all.',
    xp: ['wonder', 20] },

  { id: 'deed_temple', chapter: null, kind: 'deed', icon: 'temple', title: 'A House with Your Name on It',
    when: (c) => c.built('temple') || c.built('great_temple'),
    text: (c) => 'They have finished a temple to you: dressed stone, a roof no rain will find a way through, your sign over the door. ' + c.byPath({
      shepherd: 'It is the only building in the city that is never locked.',
      tyrant: 'It is the only building in the city where no one raises their voice.',
      absent: 'It is the finest building in the city, and on most days the emptiest.',
      none: 'They are waiting to learn what sort of god will live in it.' }),
    xp: ['grace', 25] },

  { id: 'deed_monument', chapter: null, kind: 'deed', icon: 'stones', title: 'The Sign in the Stone',
    when: (c) => c.casts('monument') >= 1,
    text: 'A monolith stands where there was none, and your sign is cut in it deeper than any chisel goes. They walk around it with their hands out, not quite touching. Shrines are things mortals say about gods. This is a thing a god has said about itself.' },

  { id: 'deed_manifest', chapter: null, kind: 'deed', icon: 'eye', title: 'Epiphany',
    when: (c) => c.casts('manifest') >= 1,
    text: (c) => 'You let them see you: all of you, standing in the sky with the clouds about your knees. ' + c.byPath({
      shepherd: 'The whole city came out of doors and simply looked, the way children look at a parent come home.',
      tyrant: 'The whole city went down on its face and did not rise until you were gone, and for some time after.',
      absent: 'They looked up, astonished. Most of them, {god}, had privately concluded you were a figure of speech.',
      none: 'No one who saw it will ever describe it the same way twice, and all of them will be right.' }) },

  { id: 'deed_changed', chapter: null, kind: 'deed', icon: 'mask', title: 'Changed',
    when: (c) => c.castsAny(CHANGES) >= 1,
    text: 'You have changed a mortal\'s shape as a potter changes his mind. What stands there now was someone this morning: it had a name, a debt or two, a favourite bowl. Their family is circling it, calling the name softly, in case some part still answers to it.' },

  { id: 'deed_resurrect', chapter: null, kind: 'deed', icon: 'sun', title: 'Home from the Funeral',
    when: (c) => c.casts('resurrect') >= 1,
    text: 'The dead have sat up. One of them walked home from his own funeral and asked what was for supper. His widow, who is no longer one, has not yet let go of his arm. You have taken back the one thing mortals believed was final, {god}. They will ask for it again. They will ask every single time.',
    xp: ['grace', 30] },

  { id: 'deed_plague_sent', chapter: null, kind: 'deed', icon: 'skull', title: 'The Sickness You Sent',
    when: (c) => c.casts('plague') >= 1,
    text: 'You have breathed a sickness into them. It passes from hand to hand, from mother to child, along exactly the paths that love takes. I say so without reproach. But you should know what road your gift is travelling.' },

  { id: 'deed_plague_over', chapter: null, kind: 'deed', icon: 'hands', title: 'After the Sickness',
    when: (c) => c.story.marks.plagueOver !== undefined && !c.flags.plagueYear,
    text: (c) => (c.flags.plagueCuredByGod ? 'The sickness is gone from the city, and they know who lifted it. The healers have hung your sign over the door of every sickroom. A people nursed back from the edge by their god will forgive that god a great deal, {god}. Remember that you have it in store.'
      : 'The sickness has burned itself out. They came through it without you: by boiled water, by shut doors, by the stubbornness of nurses. They buried their dead and counted the living, and in the counting there was a new, hard kind of pride.'),
    effect: (c) => { if (!c.flags.plagueCuredByGod) c.pride(4); } },

  { id: 'deed_famine_over', chapter: null, kind: 'deed', icon: 'wheat', title: 'The Hungry Season',
    when: (c) => c.story.marks.famineOver !== undefined,
    text: (c) => 'The stores were empty, and now they are not. ' + (c.castsAny(['harvest', 'herd', 'sea_bounty', 'fertile']) > 0 ? 'They know whose hand refilled them. Hunger makes very exact theologians.'
      : 'They got through it on roots, on rationing, and on one another. Nobody starves that way twice without learning to build a bigger granary.') },

  { id: 'deed_cataclysm', chapter: null, kind: 'deed', icon: 'mountain', title: 'The Day the World Moved',
    when: (c) => c.castsAny(CATACLYSMS) >= 1,
    text: 'That was no common bolt and no passing shower. You reached for one of the great ruinous powers, and the land itself got out of your way. They will date things from today: before it, and after. Whatever else you are to this people, {god}, you are now also the largest event in their history.' },

  { id: 'deed_massacre', chapter: null, kind: 'deed', icon: 'skull', title: 'The Long Column',
    when: (c) => c.run.slain >= 25,
    text: 'The column of names in my count that end "by the god\'s hand" has reached the foot of the page, and I have had to begin another. I keep the count exactly. It is the one courtesy I can do them.',
    effect: (c) => { c.lean('tyrant', 6); } },

  { id: 'deed_answers', chapter: null, kind: 'deed', icon: 'hands', title: 'The God Who Answers',
    when: (c) => c.run.answered >= 10,
    text: 'Ten prayers answered, and I have stopped counting the ones that were only thought. They have a saying now, when a thing is certain: "sure as asking". You have made yourself part of their grammar, {god}.',
    xp: ['grace', 40], effect: (c) => { c.lean('shepherd', 6); } },

  { id: 'deed_unanswered', chapter: null, kind: 'deed', icon: 'eye', title: 'Unanswered',
    when: (c) => c.run.ignored >= 8,
    text: 'Eight prayers have gone up and come down again unanswered. I note it without complaint; a god has other things to look at. But mortals are quick learners. A door knocked on eight times in vain is, to them, a wall.',
    effect: (c) => { c.lean('absent', 4); } },

  { id: 'deed_quiet', chapter: null, kind: 'deed', icon: 'star', title: 'The Quiet Sky',
    when: (c) => c.runDays() >= 8 && c.quietDays() >= 6,
    text: 'Six days, and not a sign from you: no bolt, no blessing, not so much as a convenient cloud. They are managing. That is what I wished to tell you, {god}. They are managing rather well.',
    effect: (c) => { c.lean('absent', 6); } },

  { id: 'deed_golden', chapter: null, kind: 'deed', icon: 'sun', title: 'The Golden Year',
    when: (c) => c.casts('golden_age') >= 1,
    text: 'You have given them a golden year: no sickness, no failed crop, every hand skilled. Enjoy their joy, {god}. But know that for a thousand years to come, every ordinary year will be measured against this one and found a little wanting.',
    xp: ['grace', 60] },

  { id: 'deed_possess', chapter: null, kind: 'deed', icon: 'mask', title: 'Wearing the Monster',
    when: (c) => c.casts('possess') >= 1 || (!!c.god.form && c.god.form.kind === 'creature'),
    text: 'You have put on a creature like a coat and walked about in it. The beast did not mind; beasts are used to being driven by things they do not understand. Mind the doorways, {god}. You are larger in there than you are used to.' },

  { id: 'deed_ascendant', chapter: null, kind: 'deed', icon: 'star', title: 'A Heavier Hand',
    // once in the god's life: the people among whom it crossed the line (a god who arrives already heavy is not told again)
    when: (c) => c.level >= 10 && num(c.story.startLevel, 1) < 10,
    text: 'I have watched you learn this world, {god}, deed by deed, kindness and ruin alike. You are not the god who first looked down at that one small fire. Your hand is heavier now. When you so much as shift your weight, the tide tables are wrong for a week.' },

  { id: 'deed_rival_gone', chapter: null, kind: 'deed', icon: 'sword', title: 'The Hill Where {rival} Stood',
    when: (c) => !!c.flags.rivalName && !c.rivalAlive() && !c.flags.rivalByOmen,
    effect: (c) => { c.flags.rival = 'destroyed'; },
    text: (c) => '{rival} is gone. ' + (c.run.slainFoes >= 5 ? 'You did not leave it to the armies. Your own hand came down on their roofs, and there is nothing on that ridge now that casts a shadow.' : 'Its fires are out, its walls are down, and the crows have the rest.')
      + ' Your people have no rival left in the world. A people with no rival, {god}, has only itself to measure against; and, of course, you.' },

  // the marked child dies before the story is done with them (battle, fever, hunger, a stray bolt): say so,
  // so the arc does not simply stop and the epilogue does not pretend they grew old
  { id: 'deed_hero_fallen', chapter: null, kind: 'deed', icon: 'laurel', title: 'The Song Made in a Hurry',
    when: (c) => !!c.flags.heroName && !!c.flags.heroDead && !c.flags.heroEnd && c.flags.heroFate !== 'struck' && c.flags.heroFate !== 'fallen'
      && (c.did('bronze_child') || c.story.marks.anointed !== undefined),
    effect: (c) => { c.flags.heroLost = c.flags.heroDead; },
    text: (c) => {
      const h = c.hero(), age = h && typeof h.age === 'number' ? Math.floor(h.age) : null;
      const who = c.did('bronze_child')
        ? (c.flags.hero === 'blessed' ? 'the child you marked as your own' : 'the child born in the hour of a storm, who once looked up at you')
        : 'the mortal who carried your spark';
      return '{hero} is dead: ' + who + '. {He} ' + heroDeath(c.flags.heroDead) + (age != null && age < 60 ? ', at ' + age : '')
        + '. There was no song made yet, so the {people} made one in a hurry, and it is not a good song, and they sing it anyway. Whatever you meant {him} for, {god}, it must be meant for someone else now.';
    } },
];

/** How the hero died, in a few words, from the cause of death. */
export function heroDeath(cause) {
  const k = String(cause || '');
  if (k === 'struck' || k === 'lightning') return 'died by your own hand';
  if (k === 'battle') return 'fell in the fighting';
  if (/plague|sick|fever|miasma/.test(k)) return 'was taken by the fever';
  if (/hunger|starv|famine/.test(k)) return 'starved in the lean months';
  if (/beast|maul|wolf|monster/.test(k)) return 'was killed by a beast';
  if (/drown|wave|flood|sea|whirl/.test(k)) return 'was taken by the water';
  if (/fire|burn|lava/.test(k)) return 'died in the fire';
  if (/quake|ruin|crush|rock/.test(k)) return 'was crushed when the earth moved';
  if (/age|old/.test(k)) return 'died old';
  return 'died before {his} time';
}
