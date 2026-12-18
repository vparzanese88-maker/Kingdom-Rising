// Read-only summaries of the civilization derived from state (never mutates it). Shared by the top bar,
// the civilization panel and the inspect panel. Owner: hud.
import { AGES } from '../../sim/data/ages.js';
import { BUILDING_BY_ID } from '../../sim/data/buildings.js';
import { num, clamp } from './util.js';

/** True when a building of `type` satisfies a requirement for `reqId` (the same type, or a later upgrade of it). */
function satisfies(type, reqId) {
  let cur = reqId;
  for (let i = 0; i < 8 && cur; i++) {
    if (cur === type) return true;
    const def = BUILDING_BY_ID[cur];
    cur = def ? def.upTo : null;
  }
  return false;
}

/**
 * What the next age asks for and how far the people are.
 * @returns {{final:boolean, cur:object, next:object|null, items:Array<{label:string, have:number, need:number, ok:boolean, kind:string}>, frac:number}}
 */
export function ageChecklist(state) {
  const civ = state.civ;
  const age = clamp(num(civ.age) | 0, 0, AGES.length - 1);
  const cur = AGES[age], next = AGES[age + 1] || null;
  const req = cur.requires;
  if (!req || !next) return { final: true, cur, next: null, items: [], frac: 1 };
  const items = [];
  if (req.pop) {
    // the crowd the age asks for TODAY: a city that has everything else waits a while, then the number eases
    // (civ/ages.js popNeed, kept in civ.flags.popNeed), so the checklist matches the gate the sim applies
    const have = num(civ.stats && civ.stats.pop), flagged = num(civ.flags && civ.flags.popNeed);
    const need = flagged > 0 ? Math.min(req.pop, flagged) : req.pop;
    items.push({ kind: 'pop', label: 'People', have, need, ok: have >= need, eased: need < req.pop, full: req.pop });
  }
  if (req.knowledge) { const have = Math.floor(num(civ.res && civ.res.knowledge)); items.push({ kind: 'knowledge', label: 'Knowledge', have, need: req.knowledge, ok: have >= req.knowledge }); }
  if (req.aether) { const have = Math.floor(num(civ.res && civ.res.aether)); items.push({ kind: 'aether', label: 'Aether', have, need: req.aether, ok: have >= req.aether }); }
  for (const id of req.buildings || []) {
    let done = false, started = 0;
    const list = state.buildings || [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.civId !== 0 || !satisfies(b.type, id)) continue;
      if (b.status !== 'site' && b.status !== 'ruin' && num(b.progress, 1) >= 1) { done = true; break; }
      if (b.status === 'site') started = Math.max(started, num(b.progress));
    }
    const def = BUILDING_BY_ID[id];
    items.push({ kind: 'building', label: def ? def.name : id, have: done ? 1 : started, need: 1, ok: done, building: id });
  }
  let sum = 0;
  for (const it of items) sum += clamp(it.have / Math.max(1e-6, it.need), 0, 1);
  const own = items.length ? sum / items.length : 0;
  // the sim's own figure wins when it reports one; ours fills in while the civ systems are silent
  const frac = Number.isFinite(civ.ageProgress) && civ.ageProgress > 0 ? clamp(civ.ageProgress, 0, 1) : own;
  return { final: false, cur, next, items, frac };
}

/** Count the player's standing buildings by category and by type. */
export function buildingCounts(state) {
  const byCat = {}, byType = {};
  let total = 0, sites = 0, ruins = 0;
  const list = state.buildings || [];
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.civId !== 0) continue;
    if (b.status === 'ruin' || b.type === 'ruin') { ruins++; continue; }
    if (b.status === 'site') { sites++; continue; }
    const def = BUILDING_BY_ID[b.type];
    const cat = def ? def.cat : 'civic';
    byCat[cat] = (byCat[cat] || 0) + 1;
    byType[b.type] = (byType[b.type] || 0) + 1;
    total++;
  }
  return { byCat, byType, total, sites, ruins };
}

/** Count the player's living people by role. */
export function roleCounts(state) {
  const out = {};
  let total = 0;
  const list = state.people || [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.civId !== 0 || !p.alive) continue;
    out[p.role] = (out[p.role] || 0) + 1;
    total++;
  }
  return { byRole: out, total };
}

/** Words for the time of day. */
export function dayPhaseWord(phase) {
  const p = ((num(phase) % 1) + 1) % 1;
  if (p < 0.2) return 'Night';
  if (p < 0.3) return 'Dawn';
  if (p < 0.45) return 'Morning';
  if (p < 0.55) return 'Midday';
  if (p < 0.7) return 'Afternoon';
  if (p < 0.8) return 'Dusk';
  return 'Night';
}
