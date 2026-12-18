// CHAPTER I · THE FIRST FIRE (Age of Stone). All text is original to this game.
// The chronicler speaks to the god. Arcs opened here: the first prayer, the naming of the god, the far fire (the rival).
export const STONE = [
  { id: 'title_0', chapter: 0, kind: 'title', icon: 'fire', title: 'The First Fire',
    text: 'Before the count of years there is only this: a fire, a few dozen frightened faces around it, and a sky that has just noticed them.' },

  { id: 'stone_arrival', chapter: 0, kind: 'beat', icon: 'eye', title: 'The Watcher and the Watched', days: 0.12,
    text: 'They do not know your name yet, {god}. A few dozen souls, one fire they are afraid to let die, and a sky they have only begun to question. I am old, and I have kept the count of many peoples; I will keep the count of this one. You need only watch. Or not only watch.' },

  { id: 'stone_first_prayer', chapter: 0, late: true, kind: 'beat', icon: 'hands', title: 'The First Prayer',
    when: (c) => c.run.prayers >= 1,
    text: 'Someone has spoken upward. It is not eloquent: a need, a name for the sky, a silence afterward to see what happens. It is the first prayer ever said in this valley, and it is addressed to whoever is listening. That would be you.',
    xp: ['grace', 10] },

  { id: 'stone_winter', chapter: 0, kind: 'omen', icon: 'snow', title: 'The First Winter',
    when: (c) => (c.season === 3 && c.runDays() >= 2) || c.chapterDays() >= 6,
    text: 'Snow has closed the high paths and the storage pits are half empty. An old woman, Meliteia, has walked out alone to the standing stone. She is not begging. She asks the sky one plain question, the way one asks a neighbour: will the children see the spring?',
    options: [
      { id: 'feed', label: 'Fill the pits in the night', hint: 'Food +120 · devotion rises', tone: 'grace', lean: { shepherd: 10 }, xp: ['grace', 30],
        effect: (c) => { c.res('food', 120); c.faithFear(8, 0); c.joy(6); },
        result: 'At dawn the pits were full of barley no one had threshed. Meliteia said nothing to the others. She only went back to the stone and set down a bowl of the best of it, and that was the first offering.' },
      { id: 'harden', label: 'Send a hard sign: the idle shall not eat', hint: 'Dread rises · they toil through the cold', tone: 'wrath', lean: { tyrant: 10 }, xp: ['wrath', 30],
        effect: (c) => { c.faithFear(0, 12); c.mod('winter', { work: 1.25 }, 6); c.res('food', 40); },
        result: 'The wind took the roof from the laziest hearth and no other. They understood. All that winter they hunted in the dark and mended by firelight, and nobody asked the sky a plain question again.' },
      { id: 'silence', label: 'Let winter be their teacher', hint: 'Knowledge +40 · they learn to rely on themselves', tone: 'quiet', lean: { absent: 10 }, xp: ['wonder', 20], silent: true,
        effect: (c) => { c.res('knowledge', 40); c.pride(6); },
        result: 'No answer came. They buried two before the thaw. In spring Meliteia showed the young ones how to dig the pits deeper and line them with clay, and told them: count on your hands, not on the sky.' },
    ] },

  { id: 'stone_naming', chapter: 0, kind: 'omen', icon: 'star', title: 'The Naming',
    when: (c) => (c.run.prayers >= 2 && c.chapterDays() >= 3) || c.chapterDays() >= 9,
    text: 'They have decided the sky has an owner, and tonight around the great hearth they are arguing over what to call you. The hunters want a name like a thrown spear. The mothers want a name a child can say when it is afraid. And one boy, poking the fire, says the sky has never asked for a name at all.',
    options: [
      { id: 'mercy', label: 'Let the mothers\' name carry', hint: 'Devotion rises · more children', tone: 'grace', lean: { shepherd: 12 }, xp: ['grace', 30],
        effect: (c) => { c.flags.name = 'mercy'; c.faithFear(10, -3); c.mod('named', { births: 1.2 }, 16); },
        result: 'A log split and flared just as the eldest mother spoke, and that settled it. Your first name among them means, as near as I can render it, the One Who Leans Down.' },
      { id: 'thunder', label: 'Let the hunters\' name carry', hint: 'Dread rises · braver spears', tone: 'wrath', lean: { tyrant: 12 }, xp: ['wrath', 30],
        effect: (c) => { c.flags.name = 'thunder'; c.faithFear(2, 10); c.mod('named', { defense: 1.25 }, 16); },
        result: 'Thunder walked once around the valley though the sky was clear. The hunters grinned; the children were carried indoors. Your first name among them means the One Who Is Not Argued With.' },
      { id: 'none', label: 'Let the boy be right', hint: 'Knowledge +30 · hubris takes root', tone: 'quiet', lean: { absent: 12 }, xp: ['wonder', 25], silent: true,
        effect: (c) => { c.flags.name = 'none'; c.res('knowledge', 30); c.pride(8); },
        result: 'The fire burned as fires burn. The argument died for lack of a sign, and the boy grew up to be the first of them who looked at the stars and counted instead of bowing.' },
    ] },

  { id: 'stone_circle', chapter: 0, kind: 'beat', icon: 'stones', title: 'Nine Stones',
    when: (c) => c.built('stone_circle') || c.chapterDays() >= 10,
    text: 'They have dragged nine stones into a ring and marked where the sun stands on the longest day. They believe they are measuring the year. They are, of course, measuring you; and so far you have kept every appointment.',
    xp: ['wonder', 20], effect: (c) => { c.res('knowledge', 15); } },

  { id: 'stone_far_fire', chapter: 0, late: true, kind: 'beat', icon: 'fire', title: 'The Far Fire',
    when: (c) => c.runDays() >= 5 && c.rivalAlive(),
    text: 'Smoke on the far ridge that is not theirs. Another fire, another people: they are called {rival}. Tonight your mortals learned that they are not alone in the world, and slept badly. Nothing makes a people so quickly as the sight of another.',
    effect: (c) => { c.flags.rivalSeen = true; } },

  { id: 'stone_elder', chapter: 0, kind: 'beat', icon: 'laurel', title: 'Facing the Sunrise', days: 7,
    when: (c) => c.did('stone_winter') && (c.run.died + c.run.slain >= 1 || c.chapterDays() >= 11),
    text: (c) => 'Old Meliteia is dead, she who asked about the spring. They buried her facing the sunrise with a flint and a handful of barley, in case there is somewhere to go. ' + c.byPath({
      shepherd: 'They are certain there is. You have given them reason.',
      tyrant: 'They hope there is, and they hope it is far from you.',
      absent: 'They are not certain. They packed the barley anyway. People are like that.',
      none: 'They are beginning to hope there is.' }) },
];
