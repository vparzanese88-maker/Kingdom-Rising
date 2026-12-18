// INTERLUDES — the chronicler is never silent for long. The campaign's beats are gated by age and its deed beats fire
// once per people, so a city that stalls in an age, or a long quiet reign, could go a season of seasons without a
// word. When nothing has been told for INTERLUDE_DAYS, the chronicler writes an interlude: a short, repeatable entry on
// whatever is truest of the city now — what still holds it back from the next age (with what it lacks, as a tip), how
// its neighbours fare against it, a long peace, a city grown or thinned, how it keeps (or forgets) its god, or simply
// its seasons. Topics rotate (the one said least lately goes first) and each has several wordings.
//
// story.interlude = {n, last: {topic: n at which it was last told}, pop}   story.lastWordT: sim time of the last word
// (beat, omen, answer or interlude: engine.js keeps it). Emits 'story:beat' with an ordinary view (kind 'beat', no
// options) whose id is 'interlude'. Deterministic: no randomness at all. All text is original to this game.
import { AGES } from '../data/ages.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { num, DAY } from './context.js';
import { withArticle } from './grammar.js';

export const INTERLUDE_DAYS = 7;

/** What the city still lacks for its next age, in words ('an agora', '12 more souls'). */
export function lacking(c) {
  const req = AGES[c.age] && AGES[c.age].requires;
  if (!req) return [];
  const out = [], st = c.state;
  if (c.pop < req.pop) out.push((req.pop - c.pop) + ' more souls');
  if (num(st.civ.res && st.civ.res.knowledge) < req.knowledge) out.push('more learning (' + Math.floor(num(st.civ.res.knowledge)) + ' of ' + req.knowledge + ')');
  if (req.aether && num(st.civ.res && st.civ.res.aether) < req.aether) out.push('aether in their stores');
  for (const t of req.buildings || []) if (!c.built(t)) { const d = BUILDING_BY_ID[t]; out.push(withArticle(d ? d.name.toLowerCase() : t.replace(/_/g, ' '))); }
  return out;
}
function list(a) { return a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
const pick = (arr, n) => arr[n % arr.length];

/** The topics, in order of precedence when none has been told yet. Each: {when(c, I) → data|null, text(c, data, n)}. */
const TOPICS = {
  stalled: {
    icon: 'scroll', title: 'What Holds Them',
    when: (c) => {
      if (c.age >= AGES.length - 1 || c.chapterDays() < 12) return null;
      const miss = lacking(c);
      return miss.length ? { miss, years: Math.max(1, Math.round(c.chapterDays() / 8)) } : null;
    },
    text: (c, d, n) => pick([
      'The {people} have kept the {age} for ' + (d.years === 1 ? 'a year' : d.years + ' years') + ' now, and it has begun to fit them like an old cloak. The next age is there for the taking. What they still lack for it: ' + list(d.miss) + '.',
      'In the agora they argue about why the city does not grow greater, and blame the weather, the council and each other. The truth is plainer, {god}: ' + list(d.miss) + ', and they would be ready for what comes after the {age}.',
      'I have written "as last year" at the head of three pages running. If you would see them climb, {god}, here is the ladder: ' + list(d.miss) + '. If you would not, they are content enough where they are.',
    ], n) },
  rivals: {
    icon: 'sword', title: 'Beyond the Ridge',
    when: (c) => {
      const R = (c.state.rivals || []).filter((r) => r && r.alive !== false && r.relation !== 'destroyed');
      if (!R.length) return null;
      let ahead = null;
      for (const r of R) if (num(r.age) > c.age || num(r.pop) > c.pop * 1.25) { if (!ahead || num(r.pop) > num(ahead.pop)) ahead = r; }
      if (ahead) return { r: ahead, ahead: true };
      const war = R.find((r) => r.relation === 'war');
      return { r: war || R[0], ahead: false, war: !!war };
    },
    text: (c, d, n) => {
      const name = d.r.name || 'the town beyond the ridge';
      if (d.ahead) return pick([
        'Travellers come back from ' + name + ' with stories of streets wider than any here, and the young of {city} listen with their chins in their hands. A city that sees its neighbour outgrow it either learns from the sight, or sulks. I am waiting to find out which.',
        name + ' has grown past them' + (num(d.r.age) > c.age ? ', and keeps the ' + AGES[Math.min(AGES.length - 1, num(d.r.age))].name + ' already' : '') + '. In {city} the old men say it is all show. The young men go and look, and come back quiet.',
      ], n);
      if (d.war) return pick([
        'The war with ' + name + ' is a thing of raids and rumours now: a burned barn, a missing herd, a watchfire on the ridge that no one admits to lighting. It has gone on long enough that children play at it.',
        'No peace has been made with ' + name + ', and none is sought. The walls of {city} are higher this year, and the songs are angrier.',
      ], n);
      return pick([
        'Mule trains came down from ' + name + ' this season with salt and gossip, and went home with oil and worse gossip. Neighbours, {god}, are mostly a matter of who owes whom for what.',
        'A marriage was made between a house of {city} and a house of ' + name + ', and both cities pretend to be pleased. At the wedding the two sides kept to their own ends of the tables, and the dancing settled it.',
      ], n);
    } },
  peace: {
    icon: 'laurel', title: 'A Quiet Season',
    when: (c) => {
      const D = c.state.living && c.state.living.director, last = D && D.last;
      let latest = -1e9;
      if (last) for (const k in last) latest = Math.max(latest, num(last[k], -1e9));
      const quiet = c.day - (latest > -1e9 ? latest : 0);
      return quiet >= 10 ? { days: Math.round(quiet) } : null;
    },
    text: (c, d, n) => pick([
      'Nothing has gone wrong in {city} for ' + d.days + ' days: no fire, no fever, no raiders on the ridge. The old are suspicious of it. The young have never known anything else and are getting bored, which is the surest sign of a peace there is.',
      'A long peace. The granary keepers are fat, the soldiers are mending roofs, and the loudest quarrel of the season was over a goat. I set it down because peace is the thing chronicles never record, and it ought to be recorded.',
      'Another season without calamity. Mothers in {city} have started naming children for the weather. It is all fair weather.',
    ], n) },
  grown: {
    icon: 'hands', title: 'More of Them',
    when: (c, I) => (num(I.pop) > 0 && c.pop >= num(I.pop) * 1.15 && c.pop - num(I.pop) >= 6 ? { from: num(I.pop) } : null),
    text: (c, d, n) => pick([
      'There are ' + c.pop + ' of the {people} now, where not long ago there were ' + d.from + '. New roofs go up faster than the streets can be named, and half of them are called "the new street".',
      'The midwives of {city} have not slept a full night this year. ' + c.pop + ' souls, and the count is still climbing. Someone will have to build them all houses, {god}, and it will not be the midwives.',
    ], n) },
  thinned: {
    icon: 'skull', title: 'Fewer at the Table',
    when: (c, I) => (num(I.pop) > 0 && c.pop <= num(I.pop) * 0.85 && num(I.pop) - c.pop >= 4 ? { from: num(I.pop) } : null),
    text: (c, d, n) => pick([
      'There were ' + d.from + ' of the {people} when I last wrote of them, and there are ' + c.pop + ' now. Every house has an empty place at the table, and they leave it set.',
      'The count is shorter this season: ' + c.pop + ' living, of ' + d.from + '. They have stopped asking why. They ask, instead, whose fields need hands, and send their children there.',
    ], n) },
  faith: {
    icon: 'temple', title: 'At the Altar',
    when: () => ({}),
    text: (c, d, n) => c.byPath({
      shepherd: pick(['The altar fires of {city} are never let out now. Mothers lift their newborn to the sky the way one shows a gift to the giver.', 'They thank you for small things: a fair wind, a mended pot, a fever that broke at dawn. It costs them nothing and pleases them enormously, which is the best kind of worship.'], n),
      tyrant: pick(['The offerings are heavier this year, and given in silence. No one in {city} says your name in jest any more; not even the drunks.', 'Your priests have taken to counting who is late to the rites. The city has taken to never being late.'], n),
      absent: pick(['Your temple in {city} is swept every morning by a priest who no longer expects anything. He sweeps it beautifully.', 'They speak of you now the way they speak of their grandfathers: fondly, in the past tense, at festivals.'], n),
      none: pick(['They argue about you in the wine shops: kind or cruel, near or far. No one wins. Everyone buys another round.', 'A shrine-keeper in {city} has made a living telling travellers what kind of god you are. He changes the story depending on the traveller.'], n),
    }) },
  life: {
    icon: 'sun', title: 'The Turning Year',
    when: () => ({}),
    text: (c, d, n) => pick([
      'Harvest, and the whole of {city} smells of crushed grapes and wet straw. A child fell in a vat and was fished out purple and delighted. That was the news of the week.',
      'Winter rains. The streets of {city} are rivers, the roofs are drums, and every hearth has a story going round it. Most of the stories, {god}, are about you, and most of them are wrong.',
      'Spring, and the {people} are out in the fields before light. Someone is always singing on the terraces; nobody knows the whole song.',
      'The longest day of the year. They light fires on the hills and jump over them for luck, and only two people were singed, which counts as a good year.',
      'A potter in {city} has invented a new glaze, blue as deep water, and is unbearable about it. Everyone has bought a cup.',
    ], n) },
};
const ORDER = ['stalled', 'rivals', 'thinned', 'grown', 'peace', 'faith', 'life'];

/** Choose the topic and text for the next interlude (or null). Exported for tests. */
export function composeInterlude(c) {
  const story = c.story, I = story.interlude || (story.interlude = { n: 0, last: {}, pop: 0 });
  let best = null, bestAt = Infinity, data = null;
  for (const id of ORDER) {
    const T = TOPICS[id];
    let d = null;
    try { d = T.when(c, I); } catch (e) { d = null; }
    if (!d) continue;
    const at = num(I.last[id], -1);   // never told: -1 (first in ORDER wins ties)
    if (at < bestAt) { best = id; bestAt = at; data = d; }
  }
  if (!best) return null;
  const T = TOPICS[best], told = num(I.count && I.count[best], 0);
  return { topic: best, icon: T.icon, title: T.title, text: T.text(c, data, told) };
}

/** Once per story tick (when the engine had nothing to say): write an interlude if the chronicle has been quiet. */
export function updateInterludes(c, engine) {
  const story = c.story;
  if (story.ending || !c.alive) return null;
  if (story.lastWordT === undefined || story.lastWordT === null) { story.lastWordT = c.t; return null; }
  const I0 = story.interlude || (story.interlude = { n: 0, last: {}, pop: 0 });
  if (!(num(I0.pop) > 0)) I0.pop = c.pop;
  if (c.t - num(story.lastWordT, c.t) < INTERLUDE_DAYS * DAY) return null;
  const card = 'title_' + story.chapter;
  if (engine.byId[card] && !c.did(card)) return null;   // the chapter opens with its title card
  const it = composeInterlude(c);
  if (!it) return null;
  const I = story.interlude;
  I.n = num(I.n) + 1;
  I.last[it.topic] = I.n;
  if (!I.count || typeof I.count !== 'object') I.count = {};
  I.count[it.topic] = num(I.count[it.topic]) + 1;
  I.pop = c.pop;
  const beat = { id: 'interlude', kind: 'beat', icon: it.icon, title: it.title, text: it.text };
  const v = engine.view(beat);
  engine.journal('beat', v.title, v.text, beat);
  story.lastWordT = c.t;
  c.sim.events.emit('story:beat', { beat: v });
  return v;
}
