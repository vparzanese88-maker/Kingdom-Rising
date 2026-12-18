// CHAPTER IV · THE MEASURE OF HEAVEN (Age of Marble). All text is original to this game.
// Arcs: the ruler's hubris, the observatory that measures heaven, the first tremor under the sacred mountain.
export const MARBLE = [
  { id: 'title_3', chapter: 3, kind: 'title', icon: 'temple', title: 'The Measure of Heaven',
    text: 'Colonnades, a theatre, an academy, a great observatory of dressed stone. They have discovered proportion, and argument, and the dangerous idea that anything which can be measured can be understood.' },

  { id: 'marble_polis', chapter: 3, kind: 'beat', icon: 'temple', title: 'A City That Knows It Is One', days: 0.5,
    text: (c) => '{city} has a council, a calendar, a law cut in marble where anyone may read it. ' + c.byPath({
      shepherd: 'The first line of the law thanks you. They meant it; I watched them carve it.',
      tyrant: 'The first line of the law is your name, and the penalty for speaking it lightly.',
      absent: 'I have read the law twice, {god}. You are not mentioned in it.',
      none: 'They are very proud of it, and for once the pride is earned.' }) },

  { id: 'marble_theatre', chapter: 3, kind: 'beat', icon: 'mask', title: 'The God on the Stage',
    when: (c) => c.built('amphitheater') || c.chapterDays() >= 3,
    text: (c) => 'In the new theatre an actor in a gilded mask has played you before ten thousand people. ' + c.byPath({
      shepherd: 'It was a story of rescue. At the moment the god leaned down, the whole hillside stood up and wept, and the actor forgot his next line.',
      tyrant: 'It was a tragedy. When the masked god raised a hand, mothers covered their children\'s eyes, though it was only an actor on a crane.',
      absent: 'It was a comedy. The god slept through the entire play while mortals solved their own troubles, and the hillside roared with laughter. I thought you should know.',
      none: 'The playwright could not decide whether you were kind or terrible, and so wrote you as both. The critics found it unconvincing. I found it accurate.' }),
    xp: ['wonder', 40] },

  { id: 'marble_king', chapter: 3, kind: 'omen', icon: 'crown', title: 'A Hand\'s Breadth Taller',
    when: (c) => c.chapterDays() >= 5 || (c.hubris >= 45 && c.chapterDays() >= 2),
    text: '{Monarch} {king} has had {khis} own statue raised in the forecourt of your great temple. It is very fine. It is also, by the sculptor\'s careful measure, one hand\'s breadth taller than yours. The priests have noticed. The people have noticed. {king} is waiting, with great interest, to learn whether you have.',
    options: [
      { id: 'humble', label: 'Send a dream that humbles gently', hint: 'Hubris falls · devotion rises · the ruler lives, wiser', tone: 'grace', lean: { shepherd: 10 }, xp: ['grace', 110],
        effect: (c) => { c.flags.king = 'humbled'; c.pride(-18); c.faithFear(7, 0); },
        result: '{king} dreamed {khe} stood in the forecourt at the height of {khis} statue, and saw from there how small the city was, and how wide the dark around it, and whose hand was cupped about the light. In the morning {khe} had the statue cut down by a head. {kHe} rules more quietly now, and better.' },
      { id: 'smite', label: 'Break the statue, and the one it flatters', hint: 'The ruler dies by your hand · hubris broken · great dread', tone: 'wrath', lean: { tyrant: 14 }, xp: ['wrath', 130],
        effect: (c) => {
          c.flags.king = 'smitten';
          const t = c.building('great_temple') || c.building('temple'), ctr = c.center;
          c.bolt(t ? t.x : ctr.x, t ? t.z + 12 : ctr.z, true);
          const l = c.king(); if (l) { c.bolt(l.x, l.z, true); c.kill(l, 'lightning', true); }       // the ruler the omen named
          c.pride(-28); c.faithFear(-2, 18);
          c.flags.kingName = undefined; c.flags.kingSex = undefined; c.flags.kingId = undefined;
        },
        result: 'One bolt for the marble and one for the flesh. They swept up both together. The heir was crowned within the week, kneeling, and has given orders that no likeness of any mortal is to be made in {city} again, at any size.' },
      { id: 'allow', label: 'Let the statue stand', hint: 'Hubris soars · the city works with a will', tone: 'quiet', lean: { absent: 12 }, xp: ['wonder', 90], silent: true,
        effect: (c) => { c.flags.king = 'crowned'; c.pride(16); c.joy(5); c.mod('pride', { work: 1.12 }, 0); },
        result: 'Nothing happened. A week passed, and then a year, and the statue stood, and the sky did not fall. {king} had made a wager about the nature of gods and, as far as the city can tell, {khe} has won it.' },
    ] },

  { id: 'marble_colonies', chapter: 3, kind: 'beat', icon: 'wave', title: 'Daughter Cities',
    when: (c) => c.built('shipyard') || c.chapterDays() >= 7,
    text: (c) => 'Triremes have carried the surplus of {city} to the far isles: younger sons, restless daughters, a jar of earth from home. ' + (c.flags.rival === 'destroyed' ? 'They sail past the bare hill where {rival} stood and no one on deck looks at it.'
      : c.flags.rival === 'ally' ? 'Ships of {rival} sail beside them under the league\'s one banner.'
      : c.flags.rival === 'vassal' ? 'The oars are pulled, for the most part, by men of {rival}.'
      : 'Wherever they land they set up a stone first, and only then decide what it is an altar to.') },

  { id: 'marble_observatory', chapter: 3, late: true, kind: 'omen', icon: 'star', title: 'The Measure of Heaven',
    when: (c) => c.has('observatory') || c.has('great_observatory') || c.chapterDays() >= 8,
    text: (c) => 'The astronomers of the great stone observatory have finished their tables of sun, moon and wandering stars. Now they ask the council for something more: leave to turn their sighting-stones on the god. They have kept a record of every bolt, every blessing, every unseasonable rain since the first hearth was lit, and they believe there is a pattern in it. '
      + (c.flags.voice === 'philosopher' ? 'The school of {voice} is behind this. ' : c.flags.voice === 'oracle' ? 'The Oracle has been asked, and has said only: "Look, then." ' : '')
      + 'They want to predict you, {god}.',
    options: [
      { id: 'reveal', label: 'Let them find a true pattern', hint: 'Knowledge +300 · you learn Whisper of the Muse', tone: 'wonder', lean: { shepherd: 6, absent: 4 }, xp: ['wonder', 150],
        effect: (c) => { c.flags.obs = 'revealed'; c.res('knowledge', 300); c.faithFear(5, 0); c.unlockPower('inspire'); },
        result: 'For one night you moved the stars a finger\'s breadth into a figure a clever child could read, and the astronomers read it. They understand a little of you now. It has made them love you more, which surprised them. To be shown something is not the same as taking it.' },
      { id: 'blind', label: 'Veil the sky until they forget the question', hint: 'A season of fog · hubris falls · dread rises', tone: 'wrath', lean: { tyrant: 10 }, xp: ['wrath', 120],
        effect: (c) => { c.flags.obs = 'blinded'; c.weather('fog', 3); c.pride(-12); c.faithFear(0, 9); c.res('knowledge', -80); },
        result: 'Mist rose from the plain and did not lift for a season. The sighting-stones pointed at nothing. When at last the stars came back, three of them were in the wrong places, and the astronomers took the hint and burned the last chapter of their tables.' },
      { id: 'shatter', label: 'Crack the great dial', hint: 'The observatory is broken · hubris shattered · great dread', tone: 'wrath', lean: { tyrant: 14 }, xp: ['wrath', 140],
        effect: (c) => { c.flags.obs = 'shattered'; const o = c.building('observatory') || c.building('great_observatory'); if (o) { c.bolt(o.x, o.z, true); c.damageBuilding(o, 0.7); } c.pride(-22); c.faithFear(-2, 14); },
        result: 'The great dial split from rim to rim at the stroke of noon, along the exact line of its own shadow. They have not repaired it. Guides show it to visitors as the place where {city} learned the difference between measuring the sky and measuring its owner.' },
      { id: 'let', label: 'Let them measure. Be measurable.', hint: 'Knowledge +180 · hubris soars', tone: 'quiet', lean: { absent: 14 }, xp: ['wonder', 120], silent: true,
        effect: (c) => { c.flags.obs = 'measured'; c.res('knowledge', 180); c.pride(16); c.mod('measure', { knowledge: 1.2 }, 0); },
        result: 'They measured, and you let them, and the tables came out clean. A god who can be predicted is a kind of weather. They have begun planning their festivals by the tables instead of the temple, and the harvests are no worse for it.' },
    ] },

  { id: 'marble_academy', chapter: 3, kind: 'beat', icon: 'scroll', title: 'What the Academy Teaches',
    when: (c) => c.built('academy') || c.chapterDays() >= 9,
    text: (c) => (c.flags.voice === 'oracle' ? 'In the Academy they study the collected sayings of the Oracle, nine hundred riddles in good hexameters, and argue over what you meant. I could tell them that you often meant nothing in particular. I will not.'
      : c.flags.voice === 'cult' ? 'In the Academy they teach geometry aloud and everything else in whispers, with one student posted at the door to watch for the Veiled Ones.'
      : c.flags.voice === 'philosopher' ? 'In the Academy the heirs of {voice} now teach that the world is made of number, that the soul is made of breath, and that the gods, if any, are made of habit. The classes are crowded.'
      : 'In the Academy an old teacher draws a circle in the sand and asks his students who made it perfect. Half of them answer "the god". Half answer "the compass". He marks them both correct, which satisfies no one.'),
    xp: ['wonder', 40] },

  { id: 'marble_tremor', chapter: 3, kind: 'beat', icon: 'mountain', title: 'The Mountain Hums', days: 10,
    text: 'A herdsman on the sacred mountain swears the ground hummed under his feet for an hour, low, like a man humming in his sleep. No one believes him. But it has put the old people in mind of the oldest story they own, older than your name: that something was laid under that mountain before there were gods to lay it, and that the mountain is not a mountain but a lid.',
    effect: (c) => { const p = c.state.world.peak || { x: 0, z: 0 }; c.hazard('quake', p.x, p.z, { r: 160, dur: 18, power: 0.25, source: 'titan' }); c.flags.tremors = 1; } },
];
