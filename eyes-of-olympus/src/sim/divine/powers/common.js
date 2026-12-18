// DIVINE powers — small helpers shared by the handler files. PURE JS.
import { heightAt } from '../../world.js';
import { BUILDING_BY_ID } from '../../data/buildings.js';
import { fin } from '../env.js';

export const live = (b) => b.status !== 'ruin';
export const mine = (p) => p.alive && p.civId === 0;
export const ok = { ok: true };
export const no = (reason) => ({ ok: false, reason });
export const isHouse = (b) => { const d = BUILDING_BY_ID[b.type]; return !!d && d.cat === 'house'; };
export const onLand = (c, x = c.x, z = c.z) => heightAt(c.st.world, x, z) > c.st.world.seaLevel + 0.3;

/** Is the place within the lands the god's people use? */
export function nearCiv(c, x = c.x, z = c.z, extra = 350) {
  const civ = c.st.civ;
  return civ.alive && Math.hypot(x - civ.center.x, z - civ.center.z) < fin(civ.radius, 60) + extra;
}
/** Living people of the god's own civilization, counted directly (for civ-wide measures). */
export function census(c) {
  const P = c.st.people; let pop = 0, hungry = 0, sick = 0;
  for (let i = 0; i < P.length; i++) { const p = P[i]; if (!p.alive || p.civId !== 0) continue; pop++; if (p.hunger > 70) hungry++; if (p.sick > 0) sick++; }
  return { pop, hungry, sick };
}
/** Start a live entry in civ.mods (never shortens one that already runs longer). Returns true if it was not active before. */
export function setMod(c, key, mod, seconds) {
  const mods = c.st.civ.mods, t = c.st.time.t, cur = mods[key];
  const fresh = !cur || (cur.until !== undefined && cur.until < t);
  mods[key] = { ...mod, until: Math.max(fresh ? 0 : fin(cur.until), t + seconds) };
  return fresh;
}
/** Bless every standing building of the god's people (optionally only those passing `filter`) until t + seconds. */
export function blessAll(c, seconds, filter) {
  const B = c.st.buildings, until = c.st.time.t + seconds; let n = 0;
  for (let i = 0; i < B.length; i++) { const b = B[i]; if (b.civId !== 0 || b.status === 'ruin' || (filter && !filter(b))) continue; if (fin(b.blessedUntil) < until) b.blessedUntil = until; n++; }
  return n;
}
