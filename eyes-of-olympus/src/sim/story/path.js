// THE THREE PATHS — who the god is becoming in the eyes of the chronicler, recomputed continuously from
// choices (story.scores), deeds (story.run counters) and the people's own hearts (civ.stats).
//   shepherd  beloved: devotion, answered prayers, grace
//   tyrant    dreaded: fear, deaths by the god's hand, wrath
//   absent    outgrown: hubris, unanswered prayers, silence
// story.path stays null until there is enough evidence, then follows the leading score with a little
// hysteresis so it does not flicker, and holds at least a day once named (story.pathT: when it last changed)
// unless the lean has swung by a landslide.
// The god's alignment counts only as it has changed since this people began (story.align0).
// Emits 'story:path' {path, prev} when it changes.
import { num, PATHS, DAY } from './context.js';

const HYSTERESIS = 6;
const EVIDENCE_NEEDED = 14;
/** Once named, the path holds for at least this long (sim seconds) before the people find another word: no
 *  'The Tyrant' and then 'The Shepherd' a minute apart while the first impressions settle. */
export const PATH_DWELL = DAY;

export const PATH_INFO = {
  shepherd: { name: 'The Shepherd', short: 'beloved',
    blurb: 'They speak your name the way they speak of bread and of morning. You answer, and so they ask; you mend, and so they trust. A people held in an open hand.' },
  tyrant: { name: 'The Tyrant', short: 'dreaded',
    blurb: 'They speak your name quietly, and never after dark. Their obedience is perfect, their roofs are low, and their children learn early where not to look. A people held in a closed fist.' },
  absent: { name: 'The Absent', short: 'outgrown',
    blurb: 'They speak your name less each year. They have learned to count, to store, to mend their own. Whether you set them free or merely let them go, they are walking on without you.' },
  none: { name: 'Unwritten', short: 'unknown',
    blurb: 'They do not yet know what kind of god you are. Neither, I think, do you. Every deed is a line in an account that is still short.' },
};

/** Recompute story.lean and story.path. Returns true if the path changed. */
export function updatePath(c) {
  const story = c.story, run = story.run, sc = story.scores, lean = story.lean;
  // the god's alignment as THIS people has seen it change: a new people does not inherit the dread (or the love) the
  // god earned among the last ones; they "do not know your name yet" (story.align0: the alignment when they began)
  const align = num(c.god.alignment) - num(story.align0);
  const quietDays = c.quietDays();

  lean.shepherd = num(sc.shepherd) + c.faith * 0.5 + Math.max(0, align) * 0.3
    + Math.min(30, run.answered * 2.5) + Math.min(20, run.good * 0.4);
  lean.tyrant = num(sc.tyrant) + c.fear * 0.7 + Math.max(0, -align) * 0.3
    + Math.min(35, run.slain * 1.2) + Math.min(20, run.bad * 0.4);
  lean.absent = num(sc.absent) + c.hubris * 0.7 + Math.min(30, run.ignored * 2)
    + Math.min(24, run.silences * 6) + Math.min(25, Math.max(0, quietDays - 2) * 2.5);

  let next = story.path;
  if (story.pathLock && PATHS.includes(story.pathLock)) next = story.pathLock;
  else {
    if (evidenceOf(c) >= EVIDENCE_NEEDED) {
      let best = PATHS[0];
      for (const p of PATHS) if (lean[p] > lean[best]) best = p;
      // a landslide (the new lean at least twice the old, and well clear of it) is heard at once, dwell or no dwell
      const landslide = !!next && lean[best] >= 2 * lean[next] && lean[best] > lean[next] + HYSTERESIS * 3;
      const settled = landslide || story.pathT == null || c.t - num(story.pathT) >= PATH_DWELL;
      if (!next || (settled && best !== next && lean[best] > lean[next] + HYSTERESIS)) next = best;
    }
  }
  if (next !== story.path) {
    const prev = story.path;
    story.path = next;
    story.pathT = c.t;
    c.sim.events.emit('story:path', { path: next, prev });
    return true;
  }
  return false;
}

/** How much the chronicler has seen of the god: choices, answered and ignored prayers, deeds and days. */
export function evidenceOf(c) {
  const sc = c.story.scores, run = c.story.run;
  return Math.abs(num(sc.shepherd)) + Math.abs(num(sc.tyrant)) + Math.abs(num(sc.absent))
    + num(run.answered) * 2 + num(run.slain) + num(run.ignored) + num(run.casts) * 0.5 + c.runDays() * 1.5;
}

/**
 * The path used when one must be named (endings): the current path, or the leading score once there is enough
 * evidence for one; null when the people never had the time to settle on a word for the god.
 */
export function leadingPath(c) {
  if (c.story.path) return c.story.path;
  if (evidenceOf(c) < EVIDENCE_NEEDED) return null;
  const lean = c.story.lean; let best = PATHS[0];
  for (const p of PATHS) if (num(lean[p]) > num(lean[best])) best = p;
  return best;
}
