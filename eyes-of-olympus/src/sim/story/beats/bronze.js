// CHAPTER II · THE FURROW AND THE SHRINE (Age of Bronze). All text is original to this game.
// Arcs: the rite at the first shrine, the rival's envoys, the marked child (the hero), the first chieftain.
export const BRONZE = [
  { id: 'title_1', chapter: 1, kind: 'title', icon: 'wheat', title: 'The Furrow and the Shrine',
    text: 'They have stopped following the herds. Now there are fields, and fences, and a word for "mine". Where there is a harvest there is someone to thank, or to blame.' },

  { id: 'bronze_plough', chapter: 1, kind: 'beat', icon: 'wheat', title: 'A Straight Line', days: 0.4,
    text: 'A man has tied a forked branch behind an ox, and the earth opens in a straight line behind him. Mark the day, {god}. They will never again go where the food goes. From now on the food stays where they tell it, and so must they.' },

  { id: 'bronze_shrine', chapter: 1, late: true, kind: 'omen', icon: 'temple', title: 'What the Shrine Is For',
    when: (c) => c.has('shrine') || c.chapterDays() >= 3,
    text: 'They have set a roof over the old standing stone and called it your house. Now the first priest stands inside it with empty hands and a practical question: what does the god wish to be given? The whole of their worship will grow from the answer, as a tree grows from the way it was first bent.',
    options: [
      { id: 'firstfruits', label: 'First fruits and song', hint: 'Devotion and joy rise · fields give more', tone: 'grace', lean: { shepherd: 12 }, xp: ['grace', 45],
        effect: (c) => { c.flags.rite = 'firstfruits'; c.faithFear(10, -2); c.joy(8); c.mod('rite', { farm: 1.12 }, 40); },
        result: 'A sheaf laid on the stone took root overnight and stood green by morning. So the rite is bread, and singing, and the first of everything. Their festivals will be loud ones.' },
      { id: 'blood', label: 'Blood and silence', hint: 'Dread rises sharply · Food −30 · stronger spears', tone: 'wrath', lean: { tyrant: 14 }, xp: ['wrath', 45],
        effect: (c) => { c.flags.rite = 'blood'; c.faithFear(0, 14); c.res('food', -30); c.mod('rite', { defense: 1.2, work: 1.08 }, 40); },
        result: 'The sheaf laid on the stone blackened and blew away; the goat that wandered in after it did not come out. They understood. Their rites will be held at night, and no one will sing.' },
      { id: 'nothing', label: 'Nothing. Keep what you grow.', hint: 'Food +60 · hubris grows', tone: 'quiet', lean: { absent: 12 }, xp: ['wonder', 35], silent: true,
        effect: (c) => { c.flags.rite = 'nothing'; c.res('food', 60); c.pride(8); },
        result: 'The offering sat untouched until the mice had it. The priest, a sensible man, concluded that the god wants nothing, and began to wonder aloud what, in that case, a priest is for.' },
    ] },

  { id: 'bronze_granary', chapter: 1, kind: 'beat', icon: 'wheat', title: 'More Than Enough',
    when: (c) => c.built('granary') || c.chapterDays() >= 5,
    text: 'The granary is full to the rafters, and for the first time in their history they have more than they need. Watch what they do with the surplus. It is where potters come from, and priests, and, in time, kings.' },

  { id: 'bronze_envoys', chapter: 1, late: true, kind: 'omen', icon: 'scales', title: 'Salt and Suspicion',
    when: (c) => c.rivalAlive() && c.chapterDays() >= 4,
    text: 'Envoys of {rival} have come down the cart road with salt to trade and their hands near their knives. They are looking at the fields, the fences and the shrine, and what they truly want to know is what kind of god these people keep. They will decide what kind of neighbours to be accordingly.',
    options: [
      { id: 'trade', label: 'Let the salt be traded in peace', hint: 'Friendship with {rival} · trade prospers · Food +40', tone: 'grace', lean: { shepherd: 8 }, xp: ['grace', 40],
        effect: (c) => { c.flags.rival = 'trade'; c.rivalAdjust({ attitude: 30, relation: 'peace' }); c.mod('trade', { trade: 1.3 }, 32); c.res('food', 40); },
        result: 'A mild day, a full market, a child of each people sharing a honey-cake. The envoys went home and reported that the neighbours\' god is in a good temper. The cart road will be busy.' },
      { id: 'awe', label: 'Show them whose valley this is', hint: '{rival} is cowed and resentful · dread rises at home too', tone: 'wrath', lean: { tyrant: 10 }, xp: ['wrath', 40],
        effect: (c) => { c.flags.rival = 'cowed'; c.rivalAdjust({ attitude: -25 }); const r = c.rival(); if (r) { r.strength = Math.max(0, Math.round((r.strength || 0) * 0.85)); c.bolt((r.x + c.center.x) / 2, (r.z + c.center.z) / 2, true); } c.faithFear(2, 6); },
        result: 'The bolt split an oak a spear-cast from the envoys\' mules. They left the salt where it fell and did not look back. {rival} will not trouble this valley soon. It will not forget, either.' },
      { id: 'war', label: 'Whisper war into the chieftain\'s sleep', hint: 'War with {rival} · your soldiers fight harder', tone: 'wrath', lean: { tyrant: 12 }, xp: ['wrath', 50],
        effect: (c) => { c.flags.rival = 'war'; c.rivalAdjust({ attitude: -60, relation: 'war' }); c.mod('wardream', { defense: 1.3 }, 40); c.faithFear(0, 4); },
        result: 'The chieftain dreamed of the far ridge burning and woke up pleased. The envoys were sent home without their salt and without their knives. Both peoples are sharpening bronze tonight.' },
      { id: 'silence', label: 'Give no sign', hint: 'Mortals will settle it between themselves', tone: 'quiet', lean: { absent: 8 }, xp: ['wonder', 30], silent: true,
        effect: (c) => { c.flags.rival = 'apart'; },
        result: 'Nothing fell from the sky, kind or otherwise. The two peoples haggled, cheated each other a little, and parted as mortals do: warily, and on their own account.' },
    ] },

  { id: 'bronze_potter', chapter: 1, kind: 'beat', icon: 'eye', title: 'A Picture in Clay',
    when: (c) => c.built('potter') || c.chapterDays() >= 7,
    text: (c) => 'A potter has pressed a picture into wet clay: a tall figure above a small town, one hand lowered. ' + c.byPath({
      shepherd: 'The hand is open. The children of the town are drawn running toward it.',
      tyrant: 'The hand is a fist. The town beneath it is drawn very small, and very neat.',
      absent: 'The figure is looking the other way. The potter says that is simply how the clay came out.',
      none: 'Whether the hand blesses or threatens depends on which potter you ask.' }) + ' It is the first likeness of you ever made. There will be others.',
    xp: ['wonder', 20] },

  { id: 'bronze_child', chapter: 1, late: true, kind: 'omen', icon: 'laurel', title: 'The Marked Child',
    when: (c) => c.chapterDays() >= 8 || (c.pop >= 45 && c.chapterDays() >= 4),
    onPresent: (c) => { c.chooseHero(); },
    text: 'A child of the {people} has started walking out alone to the high places: {hero}, born in the hour of a storm, with eyes the colour of the sky after rain. The midwives say {he} is yours. The other children say {he} talks to someone who is not there. {He} is looking up now. I believe {he} is looking at you.',
    options: [
      { id: 'bless', label: 'Mark the child as your own', hint: '{hero} becomes a hero of the people · devotion rises', tone: 'grace', lean: { shepherd: 10 }, xp: ['wonder', 50],
        effect: (c) => { c.flags.hero = 'blessed'; c.markHero(); c.faithFear(6, 0); },
        result: 'A circle of sunlight followed {hero} home through a clouded afternoon, and the whole town saw it. {He} will never again be only a child. Whether that is a gift, {god}, ask {him} in thirty years.' },
      { id: 'test', label: 'Let hardship temper the child first', hint: 'No mark yet · a harder, prouder hero later', tone: 'wonder', lean: { tyrant: 4, absent: 4 }, xp: ['wonder', 40],
        effect: (c) => { c.flags.hero = 'tested'; },
        result: 'You gave {him} nothing but weather. {hero} learned to climb in the rain and to come home with blood on {his} knees and say nothing of it. Something is being made there, slowly, without your fingerprints on it.' },
      { id: 'ignore', label: 'A child is a child', hint: 'The people look to themselves', tone: 'quiet', lean: { absent: 10 }, xp: ['wonder', 30], silent: true,
        effect: (c) => { c.flags.hero = 'unmarked'; c.pride(4); },
        result: 'You looked away, and {hero} went on looking up for a long while before {he} stopped. {He} will grow up clever and a little angry, like anyone who was once sure of being seen.' },
    ] },

  { id: 'bronze_chief', chapter: 1, kind: 'beat', icon: 'crown', title: 'One Voice Above the Others',
    when: (c) => (c.civ.leaderId != null && c.chapterDays() >= 6) || c.chapterDays() >= 11,
    text: 'They have a chieftain now: {king}, who speaks last at the hearth and is not interrupted. {kHe} wears a band of bronze on {khis} brow and tells them it was your idea. It was not; but notice, {god}, how useful you have already become to those who would rule.' },
];
