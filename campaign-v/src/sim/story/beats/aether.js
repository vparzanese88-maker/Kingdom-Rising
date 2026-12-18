// CHAPTER VI · WHAT SLEEPS BENEATH (Age of Aether) and the FINALE. All text is original to this game.
// Arcs: the magical capital, the Aetherion (citadel) that gathers the world's aether, the waking of the Titan
// beneath the sacred mountain, its march on the capital, and the god's last choices. Endings live in endings.js.
import { wakeTitan, spareCity } from '../titan.js';
import { DAY } from '../context.js';

const titanDays = (c) => (c.t - c.story.titan.wakeT) / DAY;

export const AETHER = [
  { id: 'title_5', chapter: 5, kind: 'title', icon: 'crystal', title: 'What Sleeps Beneath',
    text: 'Crystal spires drink the starlight. Sanctums float. Gates fold a week\'s journey into one step. They have built the capital their first fire dreamed of, and something very old has felt the warmth of it through the rock.' },

  { id: 'aether_capital', chapter: 5, kind: 'beat', icon: 'crystal', title: 'The Magical Capital', days: 0.5,
    text: (c) => 'So here it is, {god}: the city at the end of the count. I remember when these people were afraid of the dark. Now their streets are lit by captive starlight and their children ride to school on the wind. ' + c.byPath({
      shepherd: 'And still, every dawn, the first lamp lit in every house is lit for you.',
      tyrant: 'And still, every dusk, they check that the temple lamps are burning before they dare to light their own.',
      absent: 'And there is a temple still. It is very well kept. It is on the list of things visitors are shown.',
      none: 'Whatever you are to them, you have been it for a very long time.' }) },

  { id: 'aether_gates', chapter: 5, kind: 'beat', icon: 'star', title: 'Folded Distance',
    when: (c) => c.built('aether_gate') || c.built('sky_dock') || c.chapterDays() >= 2,
    text: 'They step through a ring of crystal and are elsewhere. Sky-ships with sails like dragonfly wings cross in an afternoon the sea their ancestors feared. There is nowhere left in the world, {god}, that they cannot go. There is only one direction they have not yet tried, and they have begun to look up.' },

  { id: 'aether_mages', chapter: 5, kind: 'beat', icon: 'bolt', title: 'A Little of Everything You Do',
    when: (c) => c.built('arcane_academy') || c.chapterDays() >= 3.5,
    text: (c) => 'The mages of the Arcane Academy can call a small rain. They can close a wound. Yesterday one of them threw a spark between two brass rods and the whole lecture hall applauded. ' + (c.flags.aether === 'gift' ? 'She dedicated it to you, and meant it.'
      : c.flags.aether === 'forbidden' ? 'She did it behind locked doors, and they applauded with their fingertips.'
      : 'She called it "the domestication of lightning". I thought you would want to know the phrase.') + ' There is now very little that you do which they cannot do a little of.',
    xp: ['wonder', 70] },

  { id: 'aether_citadel', chapter: 5, kind: 'omen', icon: 'tower', title: 'The Aetherion', urgent: true,
    when: (c) => c.has('citadel') || c.chapterDays() >= 5,
    text: 'At the heart of the capital they are raising a citadel of crystal: the Aetherion, a spire to gather all the aether of the world into one place. The architects call it a lighthouse for the gods. The mages, more honestly, call it a ladder. The foundations go very deep. And under the sacred mountain, {god}, in the hour the first stone was laid, something turned over in its sleep.',
    options: [
      { id: 'bless', label: 'Lay the capstone yourself', hint: 'The Aetherion is finished at once. Whatever it wakes, wakes.', tone: 'grace', lean: { shepherd: 8 }, xp: ['wonder', 220],
        effect: (c) => { c.flags.citadel = 'blessed'; const b = c.building('citadel'); if (b) c.completeBuilding(b); c.faithFear(8, 0); c.res('aether', 30); },
        result: 'A single shaft of noon came down and stood upon the scaffolding, and when it lifted the spire was whole, seamless, humming. They wept in the streets. They have built their ladder and you have steadied it with your own hand. The mountain has gone very quiet. I do not like the quiet.' },
      { id: 'forbid', label: 'Forbid the last stone', hint: 'The work is thrown down · dread rises · hubris falls. They will build again.', tone: 'wrath', lean: { tyrant: 10 }, xp: ['wrath', 200],
        effect: (c) => { c.flags.citadel = 'forbidden'; const b = c.building('citadel'); if (b) { c.bolt(b.x, b.z, true); c.damageBuilding(b, 0.5); } c.pride(-15); c.faithFear(-2, 12); },
        result: 'The scaffolding burned for three days with a white fire that water would not touch. They cleared the ash and bowed toward the mountain. Then, {god}, with their heads still bowed, the masons began again, at night, one stone at a time. You have delayed the hour. You have not cancelled it.' },
      { id: 'watch', label: 'Let them build their ladder', hint: 'The city labours with a will · hubris soars', tone: 'quiet', lean: { absent: 12 }, xp: ['wonder', 180], silent: true,
        effect: (c) => { c.flags.citadel = 'watched'; c.pride(12); c.mod('aetherion', { work: 1.15 }, 0); },
        result: 'You gave no sign, and they needed none. The Aetherion climbs a hand\'s breadth every day, by their own craft, on their own schedule. They have stopped asking whether it is permitted. It is the most beautiful thing they have ever made, and they made it alone.' },
    ] },

  { id: 'aether_stirring', chapter: 5, kind: 'beat', icon: 'mountain', title: 'The Birds Have Left the Mountain', after: 'aether_citadel',
    when: (c) => c.daysSince('ans_aether_citadel') >= 0.75,
    text: 'The birds have left the sacred mountain. The springs on its flanks run hot, and yesterday a shepherd\'s dog stood at the foot of the north face and howled until its voice gave out. The pulse the astronomers found is no longer one beat in nine days. I counted it myself this morning. It is a little slower than my own heart.',
    effect: (c) => { const p = c.state.world.peak || { x: 0, z: 0 }; c.hazard('quake', p.x, p.z, { r: 300, dur: 30, power: 0.5, source: 'titan' }); c.flags.tremors = 3; c.faithFear(0, 4); } },

  { id: 'aether_dream', chapter: 5, kind: 'beat', icon: 'eye', title: 'One Dream, Dreamed by All', after: 'aether_stirring',
    when: (c) => c.daysSince('ans_aether_citadel') >= 1.5,
    text: 'Every sleeper in {city} had the same dream last night. I have collected nine hundred accounts and they do not differ: a hand, broad as a hillside, lying palm-down in the dark, and one finger beginning to lift. Before your kind there was another kind, {god}. You know what your elders did with them, and where. The mortals have built their lighthouse on the lid.' },

  // ── the finale ────────────────────────────────────────────────────────────────────────────────
  { id: 'titan_wakes', chapter: 5, kind: 'omen', icon: 'titan', title: 'The Titan Wakes', urgent: true, timeoutDays: 3,
    // the Aetherion is finished (or the god laid its capstone) and the mountain has given its warnings;
    // or the final age has simply run long enough that the lid can no longer hold
    when: (c) => c.story.titan.state === 'asleep' && (c.flags.forceTitan
      || (c.did('aether_stirring') && c.daysSince('ans_aether_citadel') >= 2 && (c.built('citadel') || c.flags.citadel === 'blessed'))
      || (c.did('aether_citadel') && c.chapterDays() >= 14)
      || c.chapterDays() >= 20),
    onPresent: (c) => { wakeTitan(c); },
    text: 'The sacred mountain has opened like an eye. What stands up out of it is fifty men tall, the colour of cooled slag, and older than your name: one of the elder powers, chained there before the first god drew breath. It does not hate the city. It simply remembers a world with no cities in it, and no gods either, and it has begun to walk toward the light of the Aetherion to put things back. Every face in {city} is turned to the sky. What are you, {god}, now that it matters?',
    options: [
      { id: 'defend', label: 'Stand before your people', hint: 'Devotion surges · the city fights with your strength in it', tone: 'grace', lean: { shepherd: 14 }, xp: ['grace', 250],
        effect: (c) => { c.flags.titan = 'defend'; c.faithFear(15, -8); c.mod('stand', { defense: 1.6, work: 1.15 }, 0); c.damageCreature(c.titan(), 0.08); },
        result: 'You set yourself in the sky between the mountain and the walls, where every mortal eye could find you, and the whole city took one breath together. They will fight now. People who know they are watched over can do astonishing things.' },
      { id: 'bind', label: 'Break it to your will', hint: 'The Titan is wounded and slowed · the city learns what its god is', tone: 'wrath', lean: { tyrant: 14 }, xp: ['wrath', 250],
        when: (c) => c.path === 'tyrant' || c.fear >= 45,
        effect: (c) => { c.flags.titan = 'bind'; c.damageCreature(c.titan(), 0.3); c.faithFear(0, 15); c.mod('stand', { defense: 1.3 }, 0); },
        result: 'You struck it as it rose: not to save the city but because nothing walks this world unbidden while you rule it. The Titan staggered and one of its chains held. The mortals watched two powers quarrel over them the way mice watch hawks, and understood exactly which of the two they belonged to.' },
      { id: 'aside', label: 'This trial is theirs. Stand aside.', hint: 'The city trusts its own machines · hubris soars', tone: 'quiet', lean: { absent: 14 }, xp: ['wonder', 250], silent: true,
        effect: (c) => { c.flags.titan = 'aside'; c.pride(12); c.mod('stand', { defense: 1.35, knowledge: 1.2 }, 0); },
        result: 'The sky stayed empty. For an hour they waited for you; then someone in the Aetherion threw a lever, and the walls of the city began to glow. They have crystal, and geometry, and nowhere else to go. We shall see what a people can do who expect no help.' },
      { id: 'join', label: 'Stand with the Titan', hint: 'You turn on the city. There is an ending down this road, too.', tone: 'wrath', lean: { tyrant: 10, absent: 6 }, xp: ['wrath', 250],
        effect: (c) => { c.flags.titan = 'join'; c.flags.sided = true; const cr = c.titan(); if (cr && cr.alive) cr.hp = cr.maxHp; c.faithFear(-30, 30); c.mod('stand', { defense: 0.7 }, 0); },
        result: 'You went and stood at the Titan\'s shoulder, and the elder thing turned its head and knew you, and did not strike. In the city, every prayer stopped in the middle of a word. I have kept this chronicle a long time, {god}. I did not expect to write this line. I will write it faithfully.' },
    ] },

  { id: 'titan_march', chapter: 5, kind: 'finale', icon: 'titan', title: 'The March', urgent: true, after: 'titan_wakes',
    when: (c) => c.titanAwake() && (c.titanDistance() < 900 || titanDays(c) >= 1),
    text: (c) => 'It is walking. Each step is a small earthquake; forests lie down in its wake like combed hair. ' + (c.flags.sided ? 'You walk beside it. Behind the two of you the world is already becoming what it was before there were names.'
      : 'Every power you have ever used on this world you may use on that, {god}. Nothing of yours tires and nothing runs dry. Or you may watch. It is, as it has always been, entirely up to you.') },

  { id: 'titan_last_night', chapter: 5, kind: 'omen', icon: 'titan', title: 'The Last Night', urgent: true, after: 'titan_wakes', timeoutDays: 2,
    when: (c) => c.titanAwake() && !c.flags.sided && (c.titanDistance() < 380 || titanDays(c) >= 2.5),
    text: 'The Titan has reached the outer fields. Tomorrow it will be at the walls. Tonight no one in {city} is asleep: the soldiers are on the ramparts, the mages are in the Aetherion, the old are in the temples and the children are being told stories in very steady voices. They have done everything a people can do. There is one night left, and one more thing that could be given them.',
    options: [
      { id: 'fire', label: 'Lend them your fire', hint: 'Every defender fights like a hero · the Titan is wounded', tone: 'grace', lean: { shepherd: 12 }, xp: ['grace', 220],
        effect: (c) => { c.flags.lastNight = 'fire'; c.mod('lastnight', { defense: 2, work: 1.2, speed: 1.15 }, 6); c.faithFear(12, -10); c.damageCreature(c.titan(), 0.15); },
        result: 'A light walked along the ramparts just before dawn, touching each spearpoint, and where it passed the fear went out of them like a held breath. They are ready. I have seen many last nights, {god}. This is the first where I have heard singing.' },
      { id: 'price', label: 'First they kneel. All of them.', hint: 'The Titan is gravely wounded · hubris is broken · great dread', tone: 'wrath', lean: { tyrant: 12 }, xp: ['wrath', 220],
        effect: (c) => { c.flags.lastNight = 'price'; c.pride(-30); c.faithFear(0, 20); c.damageCreature(c.titan(), 0.25); c.mod('lastnight', { defense: 1.4 }, 6); },
        result: 'You let them hear the price, and the whole city went down on its knees in the dark: council, mages, monarch and all. Then you turned and broke one of the Titan\'s hands. They will live, most likely. They will never again mistake survival for freedom.' },
      { id: 'theirs', label: 'The Aetherion is theirs. Let it speak.', hint: 'Aether −20 · the citadel\'s beam wounds the Titan · hubris soars', tone: 'quiet', lean: { absent: 14 }, xp: ['wonder', 220], silent: true,
        effect: (c) => { c.flags.lastNight = 'theirs'; c.res('aether', -20); c.pride(18); c.damageCreature(c.titan(), 0.2); c.mod('lastnight', { defense: 1.6 }, 6); },
        result: 'No light came from heaven. One came from the Aetherion instead: every crystal in the city emptied itself up the spire at once and a white line stood between the citadel and the Titan\'s chest for the space of nine heartbeats. It is still coming. But it is limping now, and they did that themselves.' },
    ] },

  { id: 'titan_parley', chapter: 5, kind: 'omen', icon: 'titan', title: 'The City Kneels', urgent: true, after: 'titan_wakes', timeoutDays: 2,
    when: (c) => c.titanAwake() && !!c.flags.sided && (c.titanDistance() < 300 || titanDays(c) >= 2.5 || (c.story.titan.wakePop > 0 && c.pop < c.story.titan.wakePop * 0.6)),
    text: 'The outer wall is down. The Titan stands in the breach with the dust of it on its shoulders, and you stand with the Titan. And now the gates of the inner city have opened, and the people are coming out: not to fight. They walk in silence, and they kneel in the rubble, every one of them, to the god who turned on them and the thing that god brought. They are offering the only thing they have left, which is themselves.',
    options: [
      { id: 'mercy', label: 'Stay the Titan\'s hand. Let them live beneath two thrones.', hint: 'The city survives in thrall · the Titan becomes yours · an ending', tone: 'wonder', lean: { tyrant: 8 }, xp: ['wonder', 300],
        effect: (c) => { c.flags.parley = 'mercy'; c.faithFear(0, 20); c.pride(-40); spareCity(c); },
        result: 'You laid one hand on the Titan\'s arm, and it lowered its fist as slowly as a sunset. So be it. The city will live.' },
      { id: 'none', label: 'No mercy. Finish it.', hint: 'The city is to be unmade · an ending', tone: 'wrath', lean: { tyrant: 16 }, xp: ['wrath', 300], silent: true,
        effect: (c) => { c.flags.parley = 'none'; c.flags.noMercy = true; c.mark('noMercy'); c.mod('stand', { defense: 0.4 }, 0); c.faithFear(-20, 20); },
        result: 'You said nothing, and the Titan understood you perfectly. The kneeling did not last long.' },
      { id: 'betray', label: 'Turn on the Titan, now, while its back is to you', hint: 'The Titan is gravely wounded · you stand with the city after all', tone: 'grace', lean: { shepherd: 8 }, xp: ['grace', 300],
        effect: (c) => { c.flags.parley = 'betray'; c.flags.sided = false; c.flags.betrayedTitan = true; c.damageCreature(c.titan(), 0.35); c.faithFear(15, -5); c.mod('stand', { defense: 1.5 }, 0); },
        result: 'You struck it from behind with everything you had, and the kneeling city saw its god change sides twice in one day. They are on their feet. I cannot tell you what they think of you, {god}. I can tell you that they are fighting.' },
    ] },
];
