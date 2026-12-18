// LIVING WORLD — SICKNESS: a contagious disease. `person.sick` is the severity (0 healthy · ~1 ill · ≥2 grave).
// It passes between mortals who stand close (worse in a crowded, hungry, wet city), is slowed by wells, healers,
// aqueducts and by civ.mods `health`, and ends in recovery (with a spell of immunity: `person.immune`) or in death
// through killPerson(p, 'plague').
//
// sim.api:  infectPerson(p, severity?, {byGod?, force?}) → bool      curePerson(p) → bool
// Exported for the threats director: startOutbreak(sim, n, severity, x?, z?, virulence?)
import { living, peopleGrid, DAY, clamp, num } from './util.js';
import { killPerson, civMod } from './compat.js';
import { census } from './census.js';

const PASS = 2;                 // seconds between two looks at the same patient
const CONTAGION_R = 7;          // metres
const IMMUNITY = DAY * 5;       // seconds a survivor cannot fall ill again

/** 0 (no care at all) .. ~1.5 (wells, healers and running water for everyone). */
function careLevel(k) { return clamp(k.healthFx / (k.pop * 0.12 + 8), 0, 1.5); }

function godPlagueAt(sim, p) {
  const st = sim.state, f = living(st).faith;
  if (f.plagueDeedT !== undefined && st.time.t - f.plagueDeedT < 3) return true;
  const H = st.hazards;
  for (let i = 0; i < H.length; i++) { const h = H[i]; if (h.kind === 'miasma' && h.source === 'god') { const dx = h.x - p.x, dz = h.z - p.z; if (dx * dx + dz * dz < h.r * h.r) return true; } }
  return false;
}

/**
 * Is the god's people sheltered from sickness (a civ.mods entry with `sickness: 0`, e.g. the Golden Age)? Only the
 * god's own plague, or a forced infection, takes hold then.
 */
export function sheltered(st, p) { return !!p && p.civId === 0 && civMod(st, 'sickness') <= 0; }

function infectPerson(sim, p, severity = 1, opts) {
  if (!p || !p.alive || p.shape) return false;
  const t = sim.state.time.t;
  if (!(opts && opts.force) && num(p.immune) > t) return false;
  const byGod = !!(opts && opts.byGod !== undefined ? opts.byGod : godPlagueAt(sim, p));
  if (!(opts && opts.force) && !byGod && sheltered(sim.state, p)) return false;
  const s = clamp(num(severity, 1), 0.1, 3);
  if (!(p.sick > 0)) p.sickGod = byGod;
  p.sick = Math.max(num(p.sick), s);
  return true;
}

function curePerson(sim, p) {
  if (!p || !p.alive) return false;
  const was = p.sick > 0;
  p.sick = 0; p.sickGod = false;
  if (was) p.immune = sim.state.time.t + IMMUNITY * 0.8;
  return was;
}

/**
 * Seed a natural outbreak: up to n people around one unlucky household. Returns how many fell ill.
 * `virulence` (0..1, the age's threat) makes it a true plague strain for a few days: while it lasts the sick also
 * infect people they merely pass in the street or at the well (not only those within arm's reach), and the fever
 * is harder to throw off. A strain burns itself out once it has taken its share of the city — one in ten in the
 * Age of Bronze, three in ten from the Age of Iron on: a young town is shaken by it, never wiped out.
 */
export function startOutbreak(sim, n, severity = 1, x, z, virulence = 0) {
  const st = sim.state, rng = sim.rng, S = living(st).sick;
  if (virulence > 0) {
    let pop = 0;
    for (const p of st.people) if (p.alive && p.civId === 0) pop++;
    S.strain = { until: st.time.t + DAY * (3 + 3 * virulence), mix: 0.4 + 1.7 * virulence * virulence, lethal: 0.04 + 0.14 * virulence, deaths: 0, pop0: pop,
      cap: clamp(0.1 + (virulence - 0.3), 0.1, 0.3) };
  }
  const pool = st.people.filter((p) => p.alive && p.civId === 0 && !p.shape && !(p.sick > 0) && num(p.immune) <= st.time.t);
  if (!pool.length) return 0;
  const first = x === undefined ? rng.pick(pool) : pool.reduce((a, b) => ((a.x - x) ** 2 + (a.z - z) ** 2 < (b.x - x) ** 2 + (b.z - z) ** 2 ? a : b));
  pool.sort((a, b) => ((a.x - first.x) ** 2 + (a.z - first.z) ** 2) - ((b.x - first.x) ** 2 + (b.z - first.z) ** 2));
  let made = 0;
  for (let i = 0; i < pool.length && made < n; i++) if (infectPerson(sim, pool[i], severity * rng.range(0.7, 1.3), { byGod: false })) made++;
  return made;
}

/** The strain has taken its share: it stops spreading and the fever breaks in everyone it still holds. */
function burnOut(st, strain) {
  strain.mix = 0; strain.lethal = -0.25;
  const P = st.people;
  for (let i = 0; i < P.length; i++) { const q = P[i]; if (q.alive && q.civId === 0 && q.sick > 0.9) q.sick = 0.9; }
}

function treat(sim, p, el, care, healthMod, crowd, wet, grid, scratch, strain) {
  const st = sim.state, rng = sim.rng, t = st.time.t;
  // the body fights back: care, a healer close by, youth and a full belly all help — and some are simply born hardy
  let resist = 0.55 + care * 0.55;
  if (strain) resist += (((p.id * 2654435761) >>> 0) / 4294967296 - 0.5) * 0.4 - strain.lethal;
  if (p.age < 6 || p.age > 58) resist -= 0.22;
  if (num(p.hunger) > 70) resist -= 0.2;
  if (num(p.health, 100) < 40) resist -= 0.1;
  resist = clamp(resist * healthMod, 0.05, 3);
  // severity drifts: it climbs for the weak, falls for the strong, with a good deal of luck either way
  p.sick = num(p.sick) + ((0.5 - resist) * 0.02 + rng.gauss() * 0.006) * el;
  // a high fever eats health
  if (p.sick > 1) {
    p.health = num(p.health, 100) - (p.sick - 1) * (0.5 / Math.max(0.3, resist)) * el;
    if (p.health <= 0 || p.sick >= 3) {
      killPerson(sim, p, 'plague', { byGod: !!p.sickGod });
      if (!p.alive) { if (strain && p.civId === 0 && ++strain.deaths >= strain.pop0 * num(strain.cap, 0.3) && strain.mix > 0) burnOut(st, strain); return; }
      p.health = Math.max(num(p.health), 4); p.sick = Math.min(p.sick, 2.4);      // spared by a higher power
    }
  }
  if (p.sick <= 0.04) { p.sick = 0; p.sickGod = false; p.immune = t + IMMUNITY; return; }
  // contagion
  if (p.sick < 0.3) return;
  if (strain && strain.mix > 0 && p.civId === 0) {
    // the strain travels with the daily round: anyone in the city may be the next
    const P = st.people;
    if (rng.next() < (strain.mix * el / DAY) * crowd * wet * (1.25 - Math.min(1.1, care) * 0.6) / Math.max(0.5, healthMod)) {
      const q = P[Math.floor(rng.next() * P.length)];
      if (q && q !== p && q.alive && q.civId === 0 && !q.shape && !(q.sick > 0) && !(num(q.immune) > t) && (p.sickGod || !sheltered(st, q))) { q.sick = rng.range(0.5, 1); q.sickGod = !!p.sickGod; }
    }
  }
  scratch.length = 0;
  grid.query(p.x, p.z, CONTAGION_R, scratch);
  if (scratch.length < 2) return;
  const base = 0.006 * Math.min(2, p.sick) * crowd * wet * el / Math.max(0.5, healthMod) * (1.25 - Math.min(1.1, care) * 0.6);
  for (let i = 0; i < scratch.length; i++) {
    const q = scratch[i];
    if (q === p || q.sick > 0 || q.shape || num(q.immune) > t || (!p.sickGod && sheltered(st, q))) continue;
    if (rng.next() < base) { q.sick = rng.range(0.35, 0.9); q.sickGod = !!p.sickGod; }
  }
}

export const sicknessSystem = {
  id: 'living-sickness',
  init(sim) {
    sim.api.infectPerson = (p, severity, opts) => infectPerson(sim, p, severity, opts);
    sim.api.curePerson = (p) => curePerson(sim, p);
  },
  newGame(sim) { living(sim.state); },
  afterLoad(sim) { living(sim.state); },
  step(sim, dt) {
    const st = sim.state, S = living(st).sick, P = st.people, n = P.length;
    if (!n) return;
    // a rolling cursor visits everyone once per PASS seconds; only the sick cost anything
    S.acc += (n * dt) / PASS;
    let visits = Math.floor(S.acc);
    if (visits <= 0) return;
    S.acc -= visits;
    if (visits > n) visits = n;
    let k = null, care = 0, healthMod = 1, crowd = 1, wet = 1, grid = null;
    if (S.strain && S.strain.until <= st.time.t) S.strain = null;
    const strain = S.strain || null;
    const scratch = sicknessSystem._scratch;
    for (let v = 0; v < visits; v++) {
      if (S.cursor >= P.length) S.cursor = 0;
      const p = P[S.cursor++];
      if (!p || !p.alive || !(p.sick > 0)) { if (p && p.sick !== 0 && !(p.sick > 0)) p.sick = 0; continue; }
      if (!k) {
        k = census(sim); care = careLevel(k); healthMod = clamp(civMod(st, 'health'), 0.2, 4);
        crowd = 1 + clamp((k.pop - k.housing) / Math.max(10, k.pop), 0, 1) * 0.8 + (k.hunger > 60 ? 0.3 : 0);
        wet = 1 + clamp(num(st.weather.wetness), 0, 1) * 0.25 + (st.time.season === 3 ? 0.2 : 0);
        grid = peopleGrid(sim);
      }
      treat(sim, p, PASS, care, healthMod, crowd, wet, grid, scratch, p.civId === 0 ? strain : null);
    }
  },
  _scratch: [],
};
