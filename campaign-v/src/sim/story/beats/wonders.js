// CHAPTER V · THE BRIGHT NOON (Age of Wonders). All text is original to this game.
// Arcs: the discovery of aether and the first small magics, the lean years, the hero's ending,
// the heartbeat under the mountain.
export const WONDERS = [
  { id: 'title_4', chapter: 4, kind: 'title', icon: 'sun', title: 'The Bright Noon',
    text: 'A metropolis. A library that holds every book, a bronze giant astride the harbour, a lamp that outshines the moon. They stand at the top of what mortals can do with their hands. Naturally, they have begun to look for something else to use.' },

  { id: 'wonders_noon', chapter: 4, kind: 'beat', icon: 'sun', title: 'No Shadows at Noon', days: 0.5,
    text: 'I have kept the count of many peoples, {god}, and few came this far. Look at them: aqueducts, sky-lifts, fleets beyond numbering. It is noon in {city}, when a thing casts no shadow and it is easy to believe it never will.' },

  { id: 'wonders_aether', chapter: 4, late: true, kind: 'omen', icon: 'crystal', title: 'The Singing Stone',
    when: (c) => c.aether > 0 || c.has('aether_well') || c.chapterDays() >= 3,
    text: 'Miners under the eastern ridge have broken into a seam of crystal that is warm to the hand and rings when it is spoken to. The scholars call it aether. A miner\'s child picked up a splinter of it, wished for light, and lit a lamp without fire. The council has sealed the shaft and sent to the temple, to the academy and to the palace, asking each the same thing: what is this, and whose?',
    options: [
      { id: 'gift', label: 'It is my gift. Teach them its use.', hint: 'Aether +30 · devotion rises · magic is worship', tone: 'grace', lean: { shepherd: 12 }, xp: ['grace', 160],
        effect: (c) => { c.flags.aether = 'gift'; c.res('aether', 30); c.faithFear(9, 0); c.mod('aether', { knowledge: 1.15 }, 0); },
        result: 'Every crystal in the shaft sang one note, your note, and the priests knew it. So aether is holy in {city}: cut with prayers, set in temple lamps, taught by priestesses. Their magic will always begin with your name. That is a great deal of power to leave in grateful hands.' },
      { id: 'forbid', label: 'It is not for mortal hands', hint: 'Dread rises · hubris falls · aether is taken in secret', tone: 'wrath', lean: { tyrant: 12 }, xp: ['wrath', 160],
        effect: (c) => { c.flags.aether = 'forbidden'; c.faithFear(0, 13); c.pride(-10); c.res('aether', 8); c.mod('aether', { knowledge: 0.92, work: 1.06 }, 0); },
        result: 'The shaft fell in on itself and the child\'s lamp went out. The law now names aether among the forbidden things. And so, {god}, it is mined at night, sold in cellars and studied by exactly the kind of mortal who is not frightened of you. You may come to regret the secrecy more than the stone.' },
      { id: 'theirs', label: 'They found it. It is theirs.', hint: 'Aether +15 · Knowledge +220 · hubris soars', tone: 'quiet', lean: { absent: 14 }, xp: ['wonder', 140], silent: true,
        effect: (c) => { c.flags.aether = 'theirs'; c.res('aether', 15); c.res('knowledge', 220); c.pride(15); c.mod('aether', { knowledge: 1.25 }, 0); },
        result: 'No sign came, and the academy took the silence for a deed of gift. Within a year they had a grammar of the stone: which cut gives light, which gives heat, which lifts a weight. They did not thank anyone. There was, as far as they could tell, no one to thank.' },
    ] },

  { id: 'wonders_magics', chapter: 4, late: true, kind: 'beat', icon: 'crystal', title: 'Small Magics', after: 'wonders_aether',
    when: (c) => c.daysSince('ans_wonders_aether') >= 2,
    text: (c) => 'It is in the streets now. A weaver\'s daughter warms her mother\'s hands with a word. A ferryman lights his way across the harbour with a pebble on a string. ' + (c.flags.aether === 'gift' ? 'Each of them murmurs your name first, the way one knocks before entering.'
      : c.flags.aether === 'forbidden' ? 'Each of them looks over a shoulder first. Fear has never yet stopped a mortal from wanting warm hands.'
      : 'None of them murmurs anything first. It simply works, like a lever.') + ' Small magics, {god}. Kitchen magics. That is how it always starts.',
    xp: ['wonder', 50] },

  { id: 'wonders_lean', chapter: 4, kind: 'omen', icon: 'wheat', title: 'The Lean Years',
    when: (c) => c.chapterDays() >= 6 || (c.story.marks.famine !== undefined && c.chapterDays() >= 2),
    text: 'Three harvests running have come in thin. Nothing has gone wrong; the city has simply grown larger than its fields. Bread is weighed out by the council\'s clerks, the grain fleet is late, and there are more mouths in {city} than its clerks can count, not one of which has ever been truly hungry. They are learning now. Hungry cities do desperate things.',
    options: [
      { id: 'bounty', label: 'Open the hand of the earth', hint: 'Food +400 · a blessed harvest · devotion rises', tone: 'grace', lean: { shepherd: 12 }, xp: ['grace', 170],
        effect: (c) => { c.flags.lean = 'bounty'; c.res('food', 400); const ctr = c.center; c.hazard('blessing', ctr.x, ctr.z, { r: 260, dur: 240, power: 1, source: 'god', data: { type: 'harvest' } }); c.faithFear(10, -3); c.joy(8); },
        result: 'Wheat came up through the paving of the grain market. The fields stood gold in a single night, and the fleet came in on a wind that blew for it alone. Nobody in {city} needed the miracle explained to them. They have named the month after you.' },
      { id: 'tithe', label: 'The temples eat first', hint: 'Food +150 · the poor go short · dread rises · order holds', tone: 'wrath', lean: { tyrant: 12 }, xp: ['wrath', 170],
        effect: (c) => { c.flags.lean = 'tithe'; c.res('food', 150); c.faithFear(-3, 13); c.joy(-8); c.mod('lean', { hunger: 0.8, work: 1.06 }, 24); },
        result: 'You sent the priests a sign and the priests sent the soldiers. The temple granaries are full, the bread lines are orderly, and anyone who complains is asked, gently, whether they are questioning the god. There has been no riot. There has been no laughter either.' },
      { id: 'ration', label: 'They have councils. Let them count.', hint: 'Knowledge +160 · better farming from now on · hubris grows', tone: 'quiet', lean: { absent: 12 }, xp: ['wonder', 150], silent: true,
        effect: (c) => { c.flags.lean = 'ration'; c.res('knowledge', 160); c.pride(10); c.mod('agronomy', { farm: 1.2 }, 0); },
        result: 'The council sat for nine days. What came out was ugly and it worked: rations by household, fallow fields put to beans, a canal dug by people with nothing else to eat for. They came through thinner, and convinced that arithmetic feeds more children than incense does.' },
    ] },

  { id: 'wonders_colossus', chapter: 4, kind: 'beat', icon: 'eye', title: 'The Bronze Likeness',
    when: (c) => c.built('colossus_statue') || c.built('lighthouse') || c.chapterDays() >= 8,
    text: (c) => (c.built('colossus_statue')
      ? 'They have cast a figure in bronze, twenty men tall, to stand over the harbour mouth. '
      : 'They dream of a bronze giant, twenty men tall, to stand where every traveller must pass beneath it. The sculptors have already made the wax model, and argued over it. ') + c.byPath({
      shepherd: 'It is you, as they imagine you: one hand lowered, palm up, so that ships pass beneath your fingers on their way home.',
      tyrant: 'It is you, as they imagine you. They cast the face looking out to sea, so that no one in the city need feel its eyes.',
      absent: 'It is not you. It is a mortal, nobody in particular, holding up a lamp. The dedication reads: "We lit this ourselves."',
      none: 'The sculptors quarrelled over the face for a year and in the end left it smooth. It could be anyone. It could be you.' }),
    xp: ['wonder', 50] },

  { id: 'wonders_rival', chapter: 4, kind: 'beat', icon: 'scales', title: 'The Other City', days: 5,
    when: (c) => !!c.flags.rivalName,
    text: (c) => (c.flags.rival === 'destroyed' || !c.rivalAlive() ? 'Grass has covered the hill where {rival} stood. Shepherds will not graze it. The children of {city} are taught that it was always a hill, and one or two of them, the clever ones, have started asking why a hill should have a name.'
      : c.flags.rival === 'ally' ? '{rival} and {city} keep one calendar now and marry across the old boundary as a matter of course. I had to search the archives to learn which of them was once the enemy. It is the best thing I can say of any peace.'
      : c.flags.rival === 'vassal' ? '{rival} still sends its tribute, on time and to the grain. Its poets, I am told, are the finest in the world just now. Defeated peoples often turn to verse; it is where they keep what was taken.'
      : c.flags.rival === 'war' ? 'The war with {rival} has outlived everyone who began it. Boys in both cities are born into it like a trade. No one remembers the herdsman at the boundary stones, only that there is a debt, and that it is the other side\'s.'
      : '{rival} has grown tall on the far ridge, a city of its own with its own noon. The two peoples trade, envy, imitate and outbid one another, which among mortals passes for friendship.') },

  { id: 'wonders_hero_end', chapter: 4, late: true, kind: 'omen', icon: 'laurel', title: 'The Last Request of {hero}',
    when: (c) => !!c.flags.heroFate && c.flags.heroFate !== 'struck' && c.flags.heroFate !== 'fallen' && !c.flags.heroDead && c.chapterDays() >= 4,
    text: (c) => '{hero} is old. ' + (c.flags.heroFate === 'champion' ? 'Your champion has carried your name through a lifetime of other people\'s wars and has never once asked a wage.'
      : c.flags.heroFate === 'usurper' ? 'The hero-tyrant has ruled {city} with the spear you put in {his} mind, and the city is strong, and silent, and tired.'
      : 'The hero who climbed without you has spent a lifetime teaching that mortals may.')
      + ' Now {he} has had {him}self carried up to the tree line where it began, and dismissed the bearers, and is looking at the sky one more time. {He} wants to know how the story ends. Even the proud ones want that.',
    options: [
      { id: 'stars', label: 'Set the hero among the stars', hint: 'A new constellation · devotion rises · a monument is raised', tone: 'grace', lean: { shepherd: 10 }, xp: ['wonder', 180],
        effect: (c) => { c.flags.heroEnd = 'stars'; c.faithFear(10, -2); c.monument(); c.flags.heroDead = 'taken up'; const h = c.hero(); if (h && h.alive) c.kill(h, 'taken up among the stars', false); },
        result: 'They found the litter empty and the grass unbent. That night there were seven new stars over the mountain in the shape of someone throwing a spear. Sailors steer by {hero} now. It is as much as a god can do for a mortal, and more than most ever get.' },
      { id: 'dynasty', label: 'Let the hero\'s blood rule after', hint: 'A hero-dynasty · stronger defence · hubris and dread', tone: 'wrath', lean: { tyrant: 8 }, xp: ['wrath', 150],
        effect: (c) => { c.flags.heroEnd = 'dynasty'; c.pride(8); c.faithFear(0, 6); c.mod('dynasty', { defense: 1.2 }, 0); },
        result: 'An eagle dropped a crown of laurel at the feet of {hero}\'s eldest grandchild, in front of the whole council, and that was that. The line of {hero} will hold the city for as long as there is one. Blood remembers favours, {god}. It also learns to expect them.' },
      { id: 'mortal', label: 'Let a mortal end be enough', hint: 'Knowledge +100 · the people honour their own', tone: 'quiet', lean: { absent: 8 }, xp: ['wonder', 140], silent: true,
        effect: (c) => { c.flags.heroEnd = 'mortal'; c.res('knowledge', 100); c.pride(6); },
        result: '{hero} waited until the stars came out, the ordinary ones, and nodded as if that were the answer, and died before morning. The city buried {him} under a plain stone. It reads, in full: "{hero}. Mortal. It sufficed."' },
    ] },

  { id: 'wonders_hero_shrine', chapter: 4, kind: 'beat', icon: 'laurel', title: 'Bread at the Tree Line', days: 4,
    when: (c) => c.flags.heroFate === 'struck' || c.flags.heroFate === 'fallen' || !!c.flags.heroLost,
    text: (c) => (c.flags.heroFate === 'struck' ? 'They still leave bread at the tree line where {hero} was struck down, though the law forbids it and no one now living saw it happen. No one admits to it. The bread is always fresh.'
      : c.flags.heroLost && c.flags.heroFate !== 'fallen' ? 'They still leave bread at the tree line where {hero} used to climb as a child, and sing the hurried song that was made for {him}. It has not improved with age. They would not change a word.'
      : 'They still leave bread at the tree line where {hero} died alone. Mothers bring their children there and tell them: this is what courage is, and this is what it costs, and that up there is who was not watching.') },

  { id: 'wonders_heartbeat', chapter: 4, kind: 'beat', icon: 'mountain', title: 'One Beat in Nine Days',
    when: (c) => (c.built('great_observatory') && c.chapterDays() >= 5) || c.chapterDays() >= 10,
    text: 'The Great Observatory has turned one of its instruments downward. They did it to study earthquakes. What they found, under the sacred mountain, is a pulse: one slow beat every nine days, regular as a drum. The astronomers have agreed not to publish it. They have also agreed, I notice, to move their families to the far side of the city.',
    effect: (c) => { const p = c.state.world.peak || { x: 0, z: 0 }; c.hazard('quake', p.x, p.z, { r: 220, dur: 24, power: 0.35, source: 'titan' }); c.flags.tremors = 2; } },
];
