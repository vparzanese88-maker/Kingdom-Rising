// THE MONKEY GOD — a seeded chaos player for soak tests on the REAL simulation (not a test file itself).
// It casts random powers at random places with random options, descends into random forms and steers them, possesses
// creatures, gives creatures random orders, buys aspects, answers omens at random (or lets them lapse), and saves and
// reloads the whole world at random moments. When its people are gone it walks on to a new civilization, carrying the
// god over exactly as game.nextCivilization does. Everything it does is driven by its own RNG, so a seed replays.
import { Simulation } from '../../src/sim/sim.js';
import { RNG } from '../../src/core/rng.js';
import { POWERS, ASPECTS } from '../../src/sim/data/powers.js';
import { FORMS } from '../../src/sim/data/forms.js';
import { TIME } from '../../src/sim/data/ages.js';

export const DAY = TIME.DAY_SECONDS;
const ORDERS = [{ stance: 'guard' }, { stance: 'roam' }, { stance: 'ravage' }, { stance: 'follow' }, { stance: 'sulk' }, { type: 'dance' }, null, {}];
const OPTS = { shape: ['beast', 'tree', 'stone', 'restore'], stance: ['guard', 'roam', 'ravage', 'follow'], variant: ['heal', 'burn', 'spring', 'summer', 'autumn', 'winter', 'release', 'ore', 'metal', 'crystal', 'aether', 'stone', 'marble'] };
/** Fields where Infinity is the documented value ("for ever"): hazard and modifier durations, endless resource veins. */
const ENDLESS = /\.(dur|until|amount|expires|lockUntil)$/;

/** Every non-finite number in the state (NaN anywhere; ±Infinity outside the documented fields). */
export function nonFinite(st) {
  const bad = [];
  const walk = (v, path, depth) => {
    if (bad.length > 8 || depth > 8 || v == null) return;
    if (typeof v === 'number') { if (v !== v) bad.push(path + '=NaN'); else if (!Number.isFinite(v) && !ENDLESS.test(path)) bad.push(path + '=' + v); return; }
    if (typeof v !== 'object') return;
    if (ArrayBuffer.isView(v)) { for (let i = 0; i < v.length; i++) if (!Number.isFinite(v[i])) { bad.push(`${path}[${i}]=${v[i]}`); break; } return; }
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) walk(v[i], `${path}[${i}]`, depth + 1); return; }
    for (const k in v) walk(v[k], path + '.' + k, depth + 1);
  };
  walk(st, 'state', 0);
  return bad;
}

/**
 * Run the monkey god. Returns a summary (deterministic for a given seed) plus counters.
 * o: { seed, days, saveEvery: [min,max] days, onDay(sim, day) }
 */
export function monkey(o) {
  const rng = new RNG(o.seed * 7919 + 13);
  let sim = new Simulation();
  sim.newGame({ seed: o.seed, godId: rng.pick(['zeus', 'poseidon', 'hades', 'demeter', 'ares', 'athena', 'artemis', 'hephaestus']), peopleId: 'pedioi' });
  const tally = { casts: 0, refused: 0, descents: 0, possessions: 0, orders: 0, answers: 0, saves: 0, civs: 1, endings: [], aspects: 0, errors: [], maxHazards: 0, maxCreatures: 0, nonFinite: [] };
  const hook = (s) => {
    s.events.on('story:ending', (e) => tally.endings.push(e.endingId));
  };
  hook(sim);
  const ce = console.error, cw = console.warn;
  console.error = (...a) => tally.errors.push(a.map(String).join(' ').slice(0, 300));
  console.warn = (...a) => tally.errors.push('warn: ' + a.map(String).join(' ').slice(0, 300));
  try {
    let next = 1, nextSave = rng.range(o.saveEvery[0], o.saveEvery[1]) * DAY, day = 0, ended = -1, elapsed = 0;
    const total = o.days * DAY;
    while (elapsed < total) {
      const st = sim.state;
      if (st.time.t >= next) {
        next = st.time.t + rng.range(1, 5);
        act(sim, rng, tally, elapsed > total - 3 * DAY);
      }
      if (st.god.form) sim.stepForm(1 / 30, { moveX: rng.range(-1, 1), moveZ: rng.range(-1, 1), sprint: rng.chance(0.3), up: rng.chance(0.2), down: rng.chance(0.1), action: rng.chance(0.03), yaw: rng.chance(0.5) ? rng.range(-4, 4) : undefined });
      sim.step(0.25);
      elapsed += 0.25;
      if (st.hazards.length > tally.maxHazards) tally.maxHazards = st.hazards.length;
      if (st.creatures.length > tally.maxCreatures) tally.maxCreatures = st.creatures.length;
      // the people are gone and the tale is told: the god walks on to a new civilization (game.nextCivilization)
      if (st.story.ending && ended < 0) ended = elapsed;
      if (ended >= 0 && elapsed - ended > DAY * 0.5) {
        if (st.god.form) sim.ascend();
        const god = JSON.parse(JSON.stringify(st.god));
        sim.newGame({ seed: o.seed * 31 + tally.civs, godId: god.id, peopleId: rng.pick(['pedioi', 'thalassioi', 'drymioi', 'aithrioi']), god });
        tally.civs++; ended = -1; next = 1;   // (the new world's clock starts again at zero)
      }
      // save and reload the whole world, as a player loading a slot would
      if (elapsed >= nextSave) {
        nextSave = elapsed + rng.range(o.saveEvery[0], o.saveEvery[1]) * DAY;
        const text = JSON.stringify(sim.serialize());
        sim = new Simulation(); sim.load(JSON.parse(text)); hook(sim);
        tally.saves++;
      }
      if (Math.floor(elapsed / DAY) > day) {
        day = Math.floor(elapsed / DAY);
        const bad = nonFinite(sim.state);
        if (bad.length) tally.nonFinite.push(`day ${day}: ${bad.slice(0, 4).join(', ')}`);
        if (o.onDay) o.onDay(sim, day);
      }
    }
  } finally { console.error = ce; console.warn = cw; }
  const st = sim.state, g = st.god;
  let hsum = 0; for (let i = 0; i < st.world.height.length; i += 7) hsum += st.world.height[i];
  tally.summary = JSON.stringify({
    t: Math.round(st.time.t), civs: tally.civs, endings: tally.endings, level: g.level, xp: [g.xp.grace, g.xp.wrath, g.xp.wonder].map((v) => Math.round(v * 100) / 100),
    pop: st.people.filter((p) => p.alive && p.civId === 0).length, people: st.people.length, buildings: st.buildings.length, creatures: st.creatures.length,
    hazards: st.hazards.map((h) => h.kind).sort().join(), age: st.civ.age, alive: st.civ.alive, chronicle: g.chronicle.length, aspects: g.aspects,
    hsum: Math.round(hsum * 10) / 10, sea: Math.round(st.world.seaLevel * 1000) / 1000, story: [st.story.chapter, st.story.path, st.story.ending],
  });
  return tally;
}

function act(sim, rng, tally, late) {
  const st = sim.state, c = st.civ.center, g = st.god;
  const roll = rng.next();
  // a monkey, not a butcher: while its people are few it mostly plays far from them, so that cities live long enough to grow
  const few = st.people.filter((p) => p.alive && p.civId === 0).length < 60;
  const place = () => (rng.chance(few ? 0.2 : 0.7) ? { x: c.x + rng.range(-250, 250), z: c.z + rng.range(-250, 250) } : { x: rng.range(-1400, 1400), z: rng.range(-1400, 1400) });
  if (g.skillPoints > 0 && rng.chance(0.3)) { const a = rng.pick(ASPECTS); if (sim.api.buyAspect(a.id).ok) tally.aspects++; }
  if (roll < 0.62) {
    const pool = late ? POWERS : POWERS.filter((p) => p.id !== 'world_end' && p.id !== 'deluge' && p.id !== 'judgement');
    // mostly what the god knows (as a player would click), now and then something not yet learned
    const known = pool.filter((q) => sim.canCast(q.id).ok);
    const p = rng.pick(known.length && rng.chance(0.85) ? known : pool), target = place();
    if (p.target === 'unit' || rng.chance(0.1)) {
      const list = rng.chance(0.5) ? st.people : st.creatures;
      if (list.length) { const e = list[rng.int(0, list.length - 1)]; target.entity = { kind: list === st.people ? 'person' : 'creature', id: e.id }; target.x = e.x; target.z = e.z; }
    }
    const opts = { shape: rng.pick(OPTS.shape), stance: rng.pick(OPTS.stance), variant: rng.pick(OPTS.variant) };
    let r;
    if (p.mode === 'channel') {
      const n = rng.int(2, 20);
      r = sim.castPower(p.id, target, { ...opts, phase: 'start', dt: 0.05 });
      for (let i = 1; i < n; i++) sim.castPower(p.id, { x: target.x + i, z: target.z }, { ...opts, phase: 'hold', dt: 0.05 });
      sim.castPower(p.id, target, { phase: 'end' });
    } else r = sim.castPower(p.id, target, opts);
    if (typeof r.ok !== 'boolean' || (!r.ok && typeof r.reason !== 'string')) throw new Error(`castPower(${p.id}) answered ${JSON.stringify(r)}`);
    if (r.ok) tally.casts++; else tally.refused++;
  } else if (roll < 0.72) {
    if (g.form) sim.ascend();
    else { const f = rng.pick(FORMS), at = place(); if (sim.descend(f.id, at.x, at.z).ok) tally.descents++; }
  } else if (roll < 0.77) {
    const live = st.creatures.filter((v) => v.alive);
    if (live.length) { if (g.form) sim.ascend(); if (sim.possess(rng.pick(live).id).ok) tally.possessions++; }
  } else if (roll < 0.85) {
    const live = st.creatures.filter((v) => v.alive);
    const order = rng.chance(0.5) ? { x: c.x + rng.range(-300, 300), z: c.z + rng.range(-300, 300) } : rng.pick(ORDERS);
    const r = sim.commandCreature(live.length && rng.chance(0.9) ? rng.pick(live).id : 987654321, order);
    if (typeof r.ok !== 'boolean' || (!r.ok && typeof r.reason !== 'string')) throw new Error(`commandCreature answered ${JSON.stringify(r)}`);
    tally.orders++;
  } else {
    // omens: answered at random, or left to lapse into silence
    for (const v of sim.api.storyPending()) if (v.options.length && rng.chance(0.5)) { if (sim.choose(v.id, rng.pick(v.options).id)) tally.answers++; }
  }
}
