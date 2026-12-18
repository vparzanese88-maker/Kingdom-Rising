// Civ core · the six ages. Events emitted: 'age:advanced' {age, def}
import { AGES, FINAL_AGE } from '../data/ages.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { lists } from './ctx.js';
import { logEvent } from './core.js';

/** Does the city have a completed building of this type — or of a later step of its upgrade chain? */
export function hasBuilt(sim, type) {
  const L = lists(sim);
  let t = type, guard = 0;
  while (t && guard++ < 8) {
    const a = L.byType.get(t);
    if (a) for (const b of a) if (b.progress >= 1 && b.status !== 'ruin' && !b.data.out) return true;
    t = BUILDING_BY_ID[t] ? BUILDING_BY_ID[t].upTo : null;
  }
  return false;
}
/**
 * A city that has everything else the next age asks for — the lore, the aether, every great work — but not the crowd
 * waits PATIENCE_GRACE days, then the number of people the age asks for eases by PATIENCE_RATE of it a day, down to
 * PATIENCE_FLOOR of it: the ages come more slowly to a small, ageing city left to itself, but they come. A city the god
 * helps meets its numbers long before (its later ages wait on lore), so this rarely touches it.
 * civ.flags.readyDay (saved) is the day everything but the crowd was first in place in this age; civ.flags.popNeed is the
 * crowd the age asks for today (the HUD shows it).
 */
export const PATIENCE_GRACE = 10, PATIENCE_RATE = 0.0125, PATIENCE_FLOOR = 0.5;
export function popNeed(req, readyDay, day) {
  if (!req || !req.pop) return 0;
  if (!Number.isFinite(readyDay)) return req.pop;
  const ease = Math.max(PATIENCE_FLOOR, 1 - Math.max(0, day - readyDay - PATIENCE_GRACE) * PATIENCE_RATE);
  return Math.ceil(req.pop * ease);
}
/** Progress 0..1 toward the next age, and whether every requirement is met. */
export function ageStatus(sim) {
  const civ = sim.state.civ, def = AGES[civ.age], req = def && def.requires;
  if (!req) return { progress: 1, ready: false, missing: [] };
  const parts = [], missing = [];
  let rest = Math.min(1, civ.res.knowledge / req.knowledge) >= 1;
  parts.push(Math.min(1, civ.res.knowledge / req.knowledge));
  if (req.aether) { const v = Math.min(1, civ.res.aether / req.aether); parts.push(v); if (v < 1) rest = false; }
  for (const t of req.buildings || []) { const ok = hasBuilt(sim, t); parts.push(ok ? 1 : 0); if (!ok) { missing.push(t); rest = false; } }
  const F = civ.flags, day = sim.state.time.day;
  if (!rest) delete F.readyDay; else if (!Number.isFinite(F.readyDay)) F.readyDay = day;
  const need = popNeed(req, F.readyDay, day);
  F.popNeed = need;
  parts.unshift(Math.min(1, civ.stats.pop / need));
  let sum = 0; for (const v of parts) sum += v;
  return { progress: sum / parts.length, ready: parts.every((v) => v >= 1), missing, popNeed: need };
}
export function setAgeIndex(sim, n, quiet) {
  const civ = sim.state.civ;
  civ.age = Math.max(0, Math.min(FINAL_AGE, n | 0));
  civ.travel = Math.max(civ.travel || 0, civ.age);
  civ.ageProgress = 0;
  civ.flags.ageDay = sim.state.time.day;
  delete civ.flags.readyDay; delete civ.flags.popNeed;
  if (!quiet) {
    const def = AGES[civ.age];
    logEvent(sim, `${civ.name} enters the ${def.name}. ${def.travelDesc}`, 'story', civ.center.x, civ.center.z);
    sim.events.emit('age:advanced', { age: civ.age, def });
  }
}
/** Once per sim second. */
export function stepAges(sim) {
  const civ = sim.state.civ;
  if (!civ.alive || civ.age >= FINAL_AGE) { civ.ageProgress = civ.age >= FINAL_AGE ? 1 : civ.ageProgress; return; }
  const s = ageStatus(sim);
  civ.ageProgress = s.progress;
  if (s.ready) setAgeIndex(sim, civ.age + 1, false);
}
