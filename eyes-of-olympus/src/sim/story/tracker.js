// DEED TRACKER — turns the event stream into per-run counters and first-time marks stored in state.story
// (run, marks, flags), so every beat trigger is a pure predicate over serialisable state: nothing is lost
// across a save/load, and nothing depends on having "seen" an event.
import { num, DAY } from './context.js';
import { POWER_BY_ID } from '../data/powers.js';
import { showTip } from './tips.js';

const BOLTS = { lightning: 1, sig_zeus: 1, judgement: 1 };
/** A power that can end a young people at a single stroke (data/powers.js `danger: 'city'`, or a world-ender). */
export const isCityKiller = (id) => { const d = POWER_BY_ID[id]; return !!d && (d.danger === 'city' || !!d.worldEnder); };

/** Subscribe once (the event bus outlives runs). `getCtx` returns the shared StoryCtx or null when no run exists. */
export function installTracker(sim, getCtx) {
  const on = (type, fn) => sim.events.on(type, (payload) => {
    const c = getCtx();
    if (!c || !payload) return;
    fn(c, payload);
  });

  on('power:cast', (c, e) => {
    const id = e.powerId; if (typeof id !== 'string') return;
    const run = c.run;
    run.casts++;
    run.cast[id] = num(run.cast[id]) + 1;
    c.story.marks.lastCast = c.t;
    if (BOLTS[id]) c.mark('bolt');
    // the first city-killing stroke is explained at once if no UI reported the arming (sim.api.warnPower) before it
    if (isCityKiller(id) && !c.story.ending) showTip(c, 'city_killer');
  });

  on('deed', (c, e) => {
    const run = c.run;
    // Only what the god DID counts toward the tale. Being merely seen in a beast's skin (passive, reported every few
    // seconds) and mortals catching sight of a creature are not deeds; nor does a deed that is neither kind nor cruel
    // (good unset) weigh on either side.
    if (e.passive || (e.type === 'creature' && e.what === 'sight')) return;
    if (e.good === true) run.good++; else if (e.good === false) run.bad++;
    if (typeof e.type === 'string') {
      const k = 'deed_' + e.type;
      run[k] = num(run[k]) + Math.max(1, num(e.amount, 1));
    }
  });

  on('person:died', (c, e) => {
    const p = e.p; if (!p) return;
    const run = c.run;
    if (num(p.civId) === 0) {
      if (e.byGod) {
        run.slain++; c.mark('kill');
        // a separate killing stroke: a cast since the last death by the god's hand (hazards it left keep counting to it)
        if (num(c.flags.killCastN, -1) !== run.casts) { c.flags.killCastN = run.casts; run.killCasts = num(run.killCasts) + 1; }
        c.story.marks.lastKill = c.t;
      } else run.died++;
      if (p.id === c.flags.heroId && !c.flags.heroDead) c.flags.heroDead = e.byGod ? 'struck' : (e.cause || 'fate');
    } else if (e.byGod) run.slainFoes++;
  });

  on('prayer:new', (c) => { c.run.prayers++; c.mark('prayer'); });
  on('prayer:answered', (c, e) => { if (e && e.prayer && e.prayer.dread) return; c.run.answered++; c.mark('answered'); });
  on('prayer:expired', (c) => { c.run.ignored++; });

  on('creature:spawned', (c, e) => {
    const cr = e.c; if (!cr) return;
    if (cr.owner === 'god') { c.run.summoned++; if (c.mark('summon')) c.flags.firstCreature = cr.type; }
    // only a wild thing that comes to ravage is a 'monster'; a dryad in the grove or a pegasus on the crags is a wonder
    else if (cr.owner === 'wild') { if (cr.stance === 'ravage') { c.run.wildSeen++; c.mark('wild'); } else c.mark('wildWonder'); }
  });
  on('creature:died', (c, e) => {
    const cr = e.c; if (!cr) return;
    if (cr.type === 'titan' || cr.id === c.story.titan.id) { c.story.titan.slain = true; if (e.byGod) c.story.titan.byGod = true; }
    else if (cr.owner !== 'god') c.run.monstersSlain++;
  });
  // sent back under the mountain at a word (the Banish power, from any entry point) rather than killed
  on('creature:banished', (c, e) => {
    const cr = e.c, T = c.story.titan; if (!cr) return;
    if ((cr.type === 'titan' || cr.id === T.id) && !T.weary && !T.slain) T.unmade = true;
  });

  on('form:changed', (c, e) => { if (e.form) { c.run.descents++; c.mark('descent'); c.flags.lastForm = e.form.type; c.flags.lastFormKind = e.form.kind || 'form'; } });

  // a people wholly in other shapes again (after the god once gave them back theirs): the held omen may be asked again
  on('civ:held', (c, e) => { if (e && e.held && c.story.queue.indexOf('deed_held') < 0) delete c.story.done.deed_held; });

  on('civ:died', (c, e) => {
    if (!c.story.death) c.story.death = { cause: typeof e.cause === 'string' ? e.cause : 'unknown', byGod: !!e.byGod, t: c.t };
  });
}

/** State-polled observations that have no event: famine, plague years, the long quiet. Runs once per story tick. */
export function pollTracker(c) {
  const f = c.flags, pop = c.pop;
  // famine: the stores stand empty while there are mouths to feed
  if (pop >= 8) {
    if (c.food <= 1) { if (f.famineT == null) f.famineT = c.t; if (c.t - f.famineT > DAY * 0.75) c.mark('famine'); }
    else if (c.food > pop * 0.6) {
      if (c.story.marks.famine !== undefined && c.story.marks.famineOver === undefined) c.story.marks.famineOver = c.t;
      f.famineT = null;
    }
  }
  // plague: many sick at once; over when the sickness has left the city
  const sick = c.sick;
  if (sick >= Math.max(5, pop * 0.12)) { if (c.mark('plague')) f.plagueHeals = c.castsAny(HEALING); }
  else if (sick === 0 && c.story.marks.plague !== undefined && c.story.marks.plagueOver === undefined) {
    c.story.marks.plagueOver = c.t;
    f.plagueCuredByGod = c.castsAny(HEALING) > num(f.plagueHeals) || c.chose('iron_plague') === 'cure';
  }
  // a mortal anointed by the god's own hand (the 'hero' power): find who it was
  if (c.casts('hero') > num(f.heroCastsSeen)) {
    f.heroCastsSeen = c.casts('hero');
    const ps = c.state.people || [];
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      if (!p || !p.alive || !p.hero || num(p.civId) !== 0 || p.id === f.heroId || p.id === f.anointedId) continue;
      f.anointedId = p.id; f.anointedName = p.name || 'a mortal';
      c.run.heroes++; c.mark('anointed');
      if (!f.heroName) c.adoptHero(p);
      break;
    }
  }
  // the civilization died without an event reaching us (load of an old save, a neighbour that only sets the flag)
  if (!c.alive && !c.story.death) {
    const run = c.run, total = run.slain + run.died;
    c.story.death = { cause: 'unknown', byGod: !!f.worldEnded || (run.slain >= 5 && run.slain >= total * 0.5), t: c.t };
  }
}
const HEALING = ['heal', 'spring', 'sig_apollo', 'golden_age'];
