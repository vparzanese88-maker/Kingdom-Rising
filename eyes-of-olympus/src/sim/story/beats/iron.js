// CHAPTER III · WALLS AND OATHS (Age of Iron). All text is original to this game.
// Arcs: the voice in the temple (oracle / cult of dread / the first philosopher), the rival's fate,
// the coughing year (plague), the trial of the hero.
export const IRON = [
  { id: 'title_2', chapter: 2, kind: 'title', icon: 'tower', title: 'Walls and Oaths',
    text: 'Iron is cheap and it takes an edge. They wall the town, they found a market, they swear oaths in your name and break them in their own. They have become a city, with everything that word excuses.' },

  { id: 'iron_walls', chapter: 2, kind: 'beat', icon: 'tower', title: 'An Inside and an Outside',
    when: (c) => c.has('stone_wall') || c.built('palisade') || c.chapterDays() >= 2,
    text: 'Walls, {god}. A wall says two things at once: that there is an inside worth keeping, and an outside that wants it. They sleep more soundly behind the stone. They also dream, for the first time, of what lies beyond it.' },

  { id: 'iron_voice', chapter: 2, late: true, kind: 'omen', icon: 'serpent', title: 'The Voice in the Temple',
    when: (c) => c.has('temple') || c.chapterDays() >= 4,
    onPresent: (c) => { if (!c.flags.voiceName) c.flags.voiceName = c.makeName('f'); },
    text: 'A girl who sweeps the temple steps, {voice}, has begun to speak in her sleep. What she says comes true more often than chance allows, and she does not remember saying it. The priests have locked the doors and are arguing in whispers. They need to know whose voice it is; and you, {god}, are the only one who can tell them.',
    options: [
      { id: 'oracle', label: 'It is mine. Seat her on the tripod.', hint: 'Founds the Oracle · devotion endures · Knowledge +60', tone: 'grace', lean: { shepherd: 12 }, xp: ['grace', 70],
        effect: (c) => { c.flags.voice = 'oracle'; c.faithFear(10, 0); c.res('knowledge', 60); c.mod('oracle', { faithDecay: 0.6, knowledge: 1.08 }, 0); },
        result: 'Laurel smoke, a three-legged seat, a line of pilgrims down the hill. {voice} speaks your mind in riddles, and whole cities will plan their wars and weddings around a sweeping-girl\'s breath. You have a mouth in the world now.' },
      { id: 'dread', label: 'It is mine. Let her speak only of what I punish.', hint: 'Founds the Cult of Dread · fear rises · obedient toil', tone: 'wrath', lean: { tyrant: 14 }, xp: ['wrath', 70],
        effect: (c) => { c.flags.voice = 'cult'; c.faithFear(0, 15); c.mod('cult', { work: 1.12, births: 0.95 }, 0); },
        result: 'They veiled her in black and carried her through the streets at night, and where she pointed, doors were marked. The Veiled Ones keep your temple now. Offerings have tripled. Laughter near the temple has stopped.' },
      { id: 'doubt', label: 'It is her own. Send her to the scholars.', hint: 'The first philosopher · Knowledge +140 · hubris grows', tone: 'quiet', lean: { absent: 14 }, xp: ['wonder', 60], silent: true,
        effect: (c) => { c.flags.voice = 'philosopher'; c.res('knowledge', 140); c.pride(10); c.mod('school', { knowledge: 1.2 }, 0); },
        result: 'No sign came, so the priests let her go. {voice} learned letters, and then she asked the question that will outlive this city: if a prophecy comes true whether or not a god speaks it, what, exactly, is the god for? She has students already.' },
    ] },

  { id: 'iron_harbor', chapter: 2, kind: 'beat', icon: 'wave', title: 'The Far Side of the Sea',
    when: (c) => c.built('harbor') || c.chapterDays() >= 6,
    text: 'Oared galleys slide out of the new harbour and come back weeks later with tin, amber and stories. They have learned that the sea has a far side. They have not yet asked whose sea it is; give them time.' },

  { id: 'iron_rival', chapter: 2, late: true, kind: 'omen', icon: 'sword', title: 'The Matter of {rival}',
    when: (c) => c.rivalAlive() && c.chapterDays() >= 5,
    text: (c) => {
      const f = c.flags.rival;
      const lead = f === 'trade' ? 'Two generations of salt and weddings have bound the cities close, and now {rival} asks for more: a sworn league, one calendar, one wall against the raiders of the coast.'
        : f === 'war' ? 'The war you whispered has ground on for a generation. Now your spears stand under the gate of {rival}, the defenders are eating their mules, and the captains look to the sky for the word.'
        : f === 'cowed' ? '{rival} has not forgotten the bolt that split the oak. They have built an altar to a god of their own, and their young men have begun to cross the boundary stones at night.'
        : 'A herdsman of {city} lies dead at the boundary stones with a knife of {rival} make in his back. Both cities have armed. Neither wants to be the one that looked afraid.';
      return lead + ' Whatever is decided now will be the shape of this land for an age.';
    },
    options: [
      { id: 'alliance', label: 'Bind the two cities by oath', hint: '{rival} becomes an ally · trade flourishes', tone: 'grace', lean: { shepherd: 10 }, xp: ['grace', 80],
        effect: (c) => { c.flags.rival = 'ally'; c.rivalAdjust({ attitude: 45, relation: 'ally' }); c.mod('league', { trade: 1.35, defense: 1.15 }, 0); c.faithFear(5, -3); },
        result: 'An eagle settled on the boundary stone and stayed while both kings swore. The league holds to this day. Children in each city are taught the other\'s songs, and no longer remember that they were ever told to be afraid.' },
      { id: 'conquer', label: 'Give your spears the gate', hint: '{rival} becomes a vassal · Metal +80 · dread rises', tone: 'wrath', lean: { tyrant: 12 }, xp: ['wrath', 90],
        effect: (c) => { c.flags.rival = 'vassal'; const r = c.rival(); c.rivalAdjust({ attitude: -30, pop: r ? -Math.round((r.pop || 0) * 0.25) : 0, relation: 'vassal' }); c.res('metal', 80); c.res('food', 80); c.faithFear(0, 6); c.pride(6); },
        result: 'The gate fell inward as if pushed by a hand, which it was. {rival} pays tribute now: iron, grain, and one festival a year at which their king kisses your threshold. He does it with his eyes open.' },
      { id: 'annihilate', label: 'Leave no hearth lit', hint: '{rival} is destroyed utterly · great dread', tone: 'wrath', lean: { tyrant: 22 }, xp: ['wrath', 160],
        when: (c) => c.path === 'tyrant' || c.flags.rival === 'war' || c.flags.rival === 'cowed',
        effect: (c) => { c.flags.rival = 'destroyed'; c.flags.rivalByOmen = true; c.rivalAdjust({ relation: 'destroyed' }); c.res('metal', 120); c.faithFear(-4, 18); },
        result: 'It took one night. I will not set down the particulars. There is a hill now where {rival} stood, and salt in its fields, and your own people came home very quiet. They had asked for victory. They had not known what the word could hold.' },
      { id: 'apart', label: 'Let mortals settle mortal quarrels', hint: 'The outcome is theirs · hubris grows', tone: 'quiet', lean: { absent: 10 }, xp: ['wonder', 60], silent: true,
        effect: (c) => {
          const r = c.rival(), strong = (c.civ.stats.soldiers || 0) * 3 + (c.civ.stats.defense || 0) >= (r ? r.strength || 0 : 0);
          if (c.flags.rival === 'trade') { c.flags.rival = 'ally'; c.rivalAdjust({ attitude: 20, relation: 'ally' }); }
          else if (strong) { c.flags.rival = 'peace'; c.rivalAdjust({ attitude: 10, relation: 'peace' }); }
          else { c.flags.rival = 'war'; c.rivalAdjust({ attitude: -20, relation: 'war' }); }
          c.pride(8);
        },
        result: (c) => (c.flags.rival === 'ally' ? 'With no word from heaven they swore the league anyway, on their own honour, and found that it held.'
          : c.flags.rival === 'peace' ? 'With no word from heaven the captains counted spears, found the sums even, and went home. A treaty was cut in stone. Your name is not on it.'
          : 'With no word from heaven, it came to blood. The war is theirs, and so will be whatever ends it.') },
    ] },

  { id: 'iron_gnomon', chapter: 2, kind: 'beat', icon: 'stones', title: 'A Tower to Cast a Shadow',
    when: (c) => c.built('gnomon_tower') || c.chapterDays() >= 8,
    text: 'They have raised a tower whose only purpose is to cast a shadow, and every noon a scribe marks where it falls. Year after year the sky keeps its appointments to the finger\'s breadth. Be wary of that, {god}. What never fails need not be begged; reliability is where doubt begins.',
    xp: ['wonder', 30] },

  { id: 'iron_hero', chapter: 2, late: true, kind: 'omen', icon: 'laurel', title: 'The Trial of {hero}',
    when: (c) => !!c.flags.heroName && c.heroLives() && c.chapterDays() >= 3 && (c.did('bronze_child') || c.story.marks.anointed !== undefined),
    text: (c) => (c.flags.hero === 'blessed' ? 'The child you marked is grown, and the whole city knows whose {he} is.'
      : c.flags.hero === 'tested' ? 'The child you left to the weather is grown: lean, scarred, and beholden to no one.'
      : c.flags.hero === 'unmarked' ? 'The child you turned from is grown, and has made a name without your help.'
      : 'The mortal you anointed has become the talk of every hearth.')
      + ' Now a beast has come down from the sacred mountain, something with too many teeth that the hunters will not name, and {hero} has taken a spear and gone up alone to meet it. At the tree line {he} has stopped, and looked at the sky, and waited. It is the last time {he} will ask.',
    options: [
      { id: 'aid', label: 'Guide the spear', hint: '{hero} triumphs in your name · devotion rises', tone: 'grace', lean: { shepherd: 10 }, xp: ['grace', 90],
        effect: (c) => { c.flags.heroFate = 'champion'; c.markHero(); c.faithFear(9, -4); c.mod('champion', { defense: 1.2 }, 0); },
        result: 'The cast was impossible and it went home anyway. {hero} carried the head down through the streets and laid it on your altar, and told everyone who would listen whose throw it had truly been. You have a champion, and the champion knows it.' },
      { id: 'alone', label: 'Let the hero stand alone', hint: 'Life or death by {his} own strength', tone: 'quiet', lean: { absent: 8 }, xp: ['wonder', 80], silent: true,
        effect: (c) => {
          if (c.sim.rng.chance(c.flags.hero === 'tested' ? 0.8 : 0.6)) { c.flags.heroFate = 'selfmade'; c.markHero(); c.pride(10); c.mod('champion', { defense: 1.15 }, 0); }
          else { c.flags.heroFate = 'fallen'; c.killHero('the beast of the mountain', false); c.faithFear(-6, 4); }
        },
        result: (c) => (c.flags.heroFate === 'selfmade'
          ? '{hero} waited a long minute for a sign, shrugged, and went up. {He} came down at dusk, bloody and alive, dragging the thing by its tail. When they asked which god had helped, {he} laughed. They are still repeating that laugh.'
          : '{hero} waited a long minute for a sign, and went up anyway. They found {him} three days later, the beast dead under {him}, neither one breathing. The city mourns a hero. It has also begun, quietly, to ask where you were.') },
      { id: 'corrupt', label: 'Whisper that crowns are taken, not given', hint: '{hero} seizes the city · dread rises · iron rule', tone: 'wrath', lean: { tyrant: 12 }, xp: ['wrath', 90],
        effect: (c) => {
          c.flags.heroFate = 'usurper'; c.markHero();
          const h = c.hero(), old = c.king();
          if (h && h.alive) { if (old && old !== h) c.kill(old, 'the spear of ' + (h.name || 'the hero'), false); c.crown(h); }
          else { c.flags.kingName = c.flags.heroName; c.flags.kingSex = c.flags.heroSex; c.flags.kingId = undefined; }
          c.faithFear(0, 10); c.mod('champion', { defense: 1.3, work: 1.1 }, 0); },
        result: '{hero} killed the beast, and then, with the same spear and before the blood was dry, walked into the council hall. The old chieftain did not survive the conversation. The city has a hero on its throne now. Heroes make hard rulers, and you knew that.' },
      { id: 'strike', label: 'Strike the proud one down', hint: '{hero} dies by your hand · great dread', tone: 'wrath', lean: { tyrant: 12 }, xp: ['wrath', 100],
        effect: (c) => { const h = c.hero(); if (h) c.bolt(h.x, h.z, true); c.flags.heroFate = 'struck'; c.killHero('lightning', true); c.faithFear(-3, 14); c.pride(-8); },
        result: 'The bolt came out of a clear sky. There was not enough of {hero} left to bury, so they buried the spear. No one in {city} will ever again stand at the tree line and look up as though they were owed an answer.' },
    ] },

  { id: 'iron_plague', chapter: 2, kind: 'omen', icon: 'skull', title: 'The Coughing Year',
    when: (c) => c.chapterDays() >= 9 || (c.sick >= 6 && c.chapterDays() >= 2),
    onPresent: (c) => { c.infect(Math.max(4, Math.round(c.pop * 0.08)), 2); c.flags.plagueYear = true; },
    text: 'A galley came in from the south with half her oars shipped and a fever aboard. Now the cough is in the lower town. The House of Healing is full, the healers are frightened, and they are burning sweet wood in the streets because they do not know what else to do. They are also praying, {god}. All of them. Even the ones who had stopped.',
    options: [
      { id: 'cure', label: 'Lift it from them', hint: 'Every sick mortal is healed · great devotion', tone: 'grace', lean: { shepherd: 12 }, xp: ['grace', 110],
        effect: (c) => { c.flags.plague = 'cured'; c.cureAll(); c.faithFear(12, -5); c.joy(8); },
        result: 'A clean wind came up the streets at dawn and the coughing stopped, house by house, like lamps being put out. They carried the fever-beds into the square and burned them and danced round the fire. The healers took the credit for a week. Then they gave it back.' },
      { id: 'cull', label: 'Close your hand on the sick quarter', hint: 'The sick die at once · the plague ends · great dread', tone: 'wrath', lean: { tyrant: 14 }, xp: ['wrath', 110],
        effect: (c) => { c.flags.plague = 'culled'; c.flags.culled = c.cullSick(40); c.faithFear(-4, 16); },
        result: 'By morning the lower town was silent. No more coughing; no more anything. The plague is ended, as a fire is ended when there is nothing left to burn, and the living wash their hands a great deal and do not meet one another\'s eyes.' },
      { id: 'healers', label: 'Let their healers learn', hint: 'The sickness runs its course · Knowledge +120 · lasting medicine', tone: 'quiet', lean: { absent: 12 }, xp: ['wonder', 90], silent: true,
        effect: (c) => { c.flags.plague = 'endured'; c.res('knowledge', 120); c.mod('medicine', { health: 1.35 }, 0); c.pride(8); },
        result: 'It took the whole winter and a tenth of the lower town. But the healers kept notes: who drank from which well, who nursed whom, who lived. By spring they had the beginning of an art that owes nothing to prayer, and they know it.' },
    ] },
];
