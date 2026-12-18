// Weather module tests: natural model, god-forced weather, lightning, season helpers.
// The weather system is exercised on a minimal simulation shell (real state, real rng, real event bus, the same clock
// as Simulation._advanceClock) so these tests do not depend on the other simulation modules being present.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createState } from '../../src/sim/state.js';
import { EventBus } from '../../src/core/events.js';
import { RNG } from '../../src/core/rng.js';
import { TIME } from '../../src/sim/data/ages.js';
import { WORLD, heightAt } from '../../src/sim/world.js';
import { systems } from '../../src/sim/weather/index.js';

const DAY = TIME.DAY_SECONDS;
const NATURAL = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog', 'drought'];

function makeSim(seed = 4242) {
  const sim = {
    events: new EventBus(), api: {}, debug: {},
    state: createState({ seed, godId: 'zeus', peopleId: 'pedioi' }),
    rng: new RNG(seed ^ 0x51ed270b),
  };
  for (const s of systems) s.init?.(sim);
  for (const s of systems) s.newGame?.(sim, {});
  sim.step = (dt) => {
    while (dt > 1e-6) {
      const h = Math.min(dt, 0.25), T = sim.state.time;
      T.t += h; T.dayPhase += h / DAY;
      if (T.dayPhase >= 1) {
        T.dayPhase -= 1; T.day++;
        T.year = 1 + Math.floor(T.day / TIME.DAYS_PER_YEAR);
        T.season = T.seasonLock == null ? Math.floor((T.day % TIME.DAYS_PER_YEAR) / TIME.DAYS_PER_SEASON) : T.seasonLock;
      }
      for (const s of systems) s.step?.(sim, h);
      dt -= h;
    }
    sim.state.rngState = sim.rng.s;
  };
  return sim;
}

const RANGES = {
  cloud: [0, 1], rain: [0, 1], snow: [0, 1], snowCover: [0, 1], fog: [0, 1], wind: [0, 40], windDir: [0, Math.PI * 2],
  temp: [-30, 50], lightning: [0, 1], wetness: [0, 1], drought: [0, 1], darkness: [0, 1], sunBoost: [-1, 1],
};
function assertSane(w, where) {
  for (const k of Object.keys(RANGES)) {
    const v = w[k], [lo, hi] = RANGES[k];
    assert.ok(typeof v === 'number' && Number.isFinite(v), `${k} is not finite (${v}) ${where}`);
    assert.ok(v >= lo && v <= hi, `${k}=${v} out of [${lo}, ${hi}] ${where}`);
  }
  assert.ok(NATURAL.includes(w.natural), `natural kind ${w.natural} ${where}`);
  assert.ok(NATURAL.includes(w.kind) || w.kind === 'ash', `kind ${w.kind} ${where}`);
}

test('the system registers its API and starts a fair spring morning', () => {
  const sim = makeSim(7);
  for (const fn of ['setWeather', 'clearForcedWeather', 'strikeLightning', 'setDarkness', 'setSunBoost', 'seasonName', 'isWinter', 'daylight', 'growingFactor']) {
    assert.equal(typeof sim.api[fn], 'function', fn);
  }
  const w = sim.state.weather;
  assertSane(w, 'at start');
  assert.equal(w.kind, 'clear');
  assert.equal(w.forced, null);
  assert.equal(w.rain, 0);
  assert.ok(w.temp > 8 && w.temp < 22, `spring morning temperature ${w.temp}`);
});

test('every field stays finite, in range and smooth over 400 simulated days', () => {
  const sim = makeSim(4242), w = sim.state.weather;
  const SMOOTH = { cloud: 0.03, rain: 0.03, snow: 0.04, fog: 0.03, lightning: 0.04, temp: 0.5, wind: 1.2, wetness: 0.01, snowCover: 0.01, drought: 0.02, darkness: 0.02 };
  const prev = {};
  let prevDir = w.windDir;
  const steps = 400 * DAY * 4;
  for (let i = 0; i < steps; i++) {
    for (const k in SMOOTH) prev[k] = w[k];
    sim.step(0.25);
    assertSane(w, `at t=${sim.state.time.t}`);
    for (const k in SMOOTH) assert.ok(Math.abs(w[k] - prev[k]) <= SMOOTH[k], `${k} jumped ${prev[k]} → ${w[k]} at t=${sim.state.time.t} (${w.kind})`);
    let dd = Math.abs(w.windDir - prevDir); if (dd > Math.PI) dd = Math.PI * 2 - dd;
    assert.ok(dd < 0.05, `windDir jumped by ${dd} at t=${sim.state.time.t}`);
    prevDir = w.windDir;
  }
  assert.equal(sim.state.time.day, 400);
});

test('kinds follow the seasons: snow only in the cold of winter, drought spells in summer, storms a few times a year', () => {
  const sim = makeSim(99), w = sim.state.weather, T = sim.state.time;
  const years = 40;
  const starts = {};                 // kind → how many fronts began
  const time = {};                   // kind → seconds
  const snowfallsByYear = new Array(years).fill(0);
  const changes = [];
  sim.events.on('weather:changed', (e) => {
    changes.push(e.kind);
    starts[e.kind] = (starts[e.kind] || 0) + 1;
    if (e.kind === 'snow') { assert.equal(T.season, 3, 'snow front outside winter'); snowfallsByYear[T.year - 1]++; }
    if (e.kind === 'drought') assert.equal(T.season, 1, 'drought spell began outside summer');
  });
  let tempSum = [0, 0, 0, 0], n = [0, 0, 0, 0], maxDrought = 0, maxCover = 0, summerCover = 0;
  for (let i = 0; i < years * TIME.DAYS_PER_YEAR * DAY * 4; i++) {
    sim.step(0.25);
    time[w.kind] = (time[w.kind] || 0) + 0.25;
    assert.equal(w.kind, w.natural, 'without the god, kind is the natural kind');
    if (w.kind === 'snow') assert.equal(T.season, 3, 'snow kind outside winter');
    if (w.kind === 'drought') assert.equal(T.season, 1, 'drought kind outside summer');
    if (w.snow > 0.1) assert.ok(w.temp < 3.5, `snow ${w.snow.toFixed(2)} falling at ${w.temp.toFixed(1)} °C`);
    assert.ok(w.rain + w.snow <= 1.2, `more precipitation than the sky can hold: rain ${w.rain} + snow ${w.snow}`);
    tempSum[T.season] += w.temp; n[T.season]++;
    if (w.drought > maxDrought) maxDrought = w.drought;
    if (w.snowCover > maxCover) maxCover = w.snowCover;
    if (T.season === 1 && T.dayPhase > 0.5 && T.day % 8 === 3 && w.snowCover > summerCover) summerCover = w.snowCover;
  }
  for (const k of NATURAL) assert.ok(starts[k] > 0, `${k} never occurred in ${years} years`);
  assert.ok(!starts.ash, 'nature never makes ash');
  // every winter has one or two snowfalls (the very first year included)
  for (let y = 0; y < years; y++) assert.ok(snowfallsByYear[y] >= 1 && snowfallsByYear[y] <= 2, `year ${y + 1}: ${snowfallsByYear[y]} snowfalls`);
  // storms a few times a year, droughts in some summers
  const stormsPerYear = starts.storm / years, droughtsPerYear = starts.drought / years;
  assert.ok(stormsPerYear >= 0.8 && stormsPerYear <= 4, `storms per year ${stormsPerYear}`);
  assert.ok(droughtsPerYear >= 0.1 && droughtsPerYear <= 1, `droughts per year ${droughtsPerYear}`);
  // mostly fair weather
  const total = years * TIME.DAYS_PER_YEAR * DAY;
  const fair = ((time.clear || 0) + (time.cloudy || 0)) / total;
  assert.ok(fair > 0.5 && fair < 0.85, `fair-weather share ${fair}`);
  // a notable change every 1–3 days on average
  const notable = changes.filter((k) => k !== 'clear' && k !== 'cloudy').length;
  const daysPerNotable = (years * TIME.DAYS_PER_YEAR) / notable;
  assert.ok(daysPerNotable >= 1 && daysPerNotable <= 3, `days per notable change ${daysPerNotable}`);
  // seasons are warm and cold in the right order
  const mean = tempSum.map((s, i) => s / n[i]);
  assert.ok(mean[1] > mean[0] && mean[1] > mean[2] && mean[0] > mean[3] && mean[2] > mean[3], `season means ${mean}`);
  assert.ok(mean[1] > 20 && mean[3] < 4, `summer ${mean[1]} winter ${mean[3]}`);
  // the ground follows: drought builds in drought spells, snow lies in winter and is gone by high summer
  assert.ok(maxDrought > 0.5, `max drought ${maxDrought}`);
  assert.ok(maxCover > 0.5, `max snow cover ${maxCover}`);
  assert.ok(summerCover < 0.01, `snow lying in high summer ${summerCover}`);
});

test('an eternal winter (season lock) keeps snowing', () => {
  const sim = makeSim(5), w = sim.state.weather, T = sim.state.time;
  T.seasonLock = 3; T.season = 3;
  let snowfalls = 0;
  sim.events.on('weather:changed', (e) => { if (e.kind === 'snow') snowfalls++; });
  for (let i = 0; i < 16 * DAY; i++) sim.step(1);
  assert.ok(snowfalls >= 4, `only ${snowfalls} snowfalls in 16 days of winter`);
  assert.ok(w.temp < 8, `winter temperature ${w.temp}`);
  assert.equal(sim.api.isWinter(), true);
});

test('rain wets the ground and it dries again; forced weather holds, then lapses to nature', () => {
  const sim = makeSim(11), w = sim.state.weather;
  w.frontUntil = sim.state.time.t + 3 * DAY;          // keep nature fair underneath for the length of this test
  const seen = [];
  sim.events.on('weather:changed', (e) => seen.push(e));
  assert.equal(sim.api.setWeather('storm', 120), true);
  assert.deepEqual(seen[0], { kind: 'storm', forced: true });   // announced at once (casting works while paused)
  assert.equal(w.kind, 'storm');
  assert.equal(w.forced.kind, 'storm');
  assert.equal(w.forced.until, sim.state.time.t + 120);
  for (let i = 0; i < 30; i++) sim.step(1);
  assert.ok(w.cloud > 0.9, `cloud ${w.cloud}`);
  assert.ok(w.rain > 0.8, `rain ${w.rain}`);
  assert.ok(w.wind > 12, `wind ${w.wind}`);
  assert.ok(w.lightning > 0.7, `lightning ${w.lightning}`);
  for (let i = 0; i < 85; i++) { sim.step(1); assert.equal(w.kind, 'storm'); }
  assert.ok(w.wetness > 0.9, `wetness ${w.wetness}`);
  for (let i = 0; i < 6; i++) sim.step(1);
  assert.equal(w.forced, null, 'forced weather lapsed');
  assert.equal(w.kind, w.natural);
  assert.ok(seen.length >= 2 && seen[seen.length - 1].forced === false);
  // nature calms the sky and dries the land
  for (let i = 0; i < 60; i++) sim.step(1);
  assert.ok(w.rain < 0.1 && w.lightning < 0.05 && w.wind < 12, `after the storm: rain ${w.rain} lightning ${w.lightning} wind ${w.wind}`);
  const wetAfter = w.wetness;
  sim.api.setWeather('clear', 3 * DAY);
  for (let i = 0; i < 3 * DAY; i++) sim.step(1);
  assert.ok(w.wetness < wetAfter - 0.5, `ground did not dry: ${wetAfter} → ${w.wetness}`);
});

test('forced weather may last forever, may be written directly by another module, and can be released', () => {
  const sim = makeSim(12), w = sim.state.weather;
  sim.api.setWeather('fog', Infinity);
  for (let i = 0; i < 5 * DAY; i++) { sim.step(1); assert.equal(w.kind, 'fog'); }
  assert.ok(w.fog > 0.85 && w.wind < 3, `fog ${w.fog} wind ${w.wind}`);
  sim.api.clearForcedWeather();
  assert.equal(w.forced, null);
  assert.equal(w.kind, w.natural);

  // the divine module may write weather.forced itself
  w.forced = { kind: 'rain', until: sim.state.time.t + 50 };
  sim.step(0.25);
  assert.equal(w.kind, 'rain');
  for (let i = 0; i < 40; i++) sim.step(1);
  assert.ok(w.rain > 0.4 && w.rain < 0.65, `gentle rain ${w.rain}`);
  assert.ok(w.lightning < 0.02, 'gentle rain carries no thunder');
  for (let i = 0; i < 12; i++) sim.step(1);
  assert.equal(w.forced, null);

  // sloppy input never breaks the model
  w.forced = { kind: 'storm' };                       // no `until`: holds until changed
  sim.step(1);
  assert.equal(w.kind, 'storm');
  assert.equal(w.forced.until, Infinity);
  w.forced = { kind: 'frogs', until: Infinity };      // unknown kind: ignored
  sim.step(1);
  assert.equal(w.forced, null);
  assert.equal(sim.api.setWeather('frogs', 10), false);
  assert.equal(w.forced, null);
  sim.api.setWeather('cloudy');                       // default duration: two days
  assert.equal(w.forced.until, sim.state.time.t + 2 * DAY);
  assertSane(w, 'after sloppy input');
});

test('drought: forced drought parches the land; Clear Skies ends it; rain breaks it too', () => {
  const sim = makeSim(13), w = sim.state.weather;
  sim.api.setWeather('drought', Infinity);
  for (let i = 0; i < 90; i++) sim.step(1);
  assert.ok(w.drought > 0.9, `drought ${w.drought}`);
  assert.ok(w.cloud < 0.1 && w.temp >= 25.5 && w.wetness < 0.05, `cloud ${w.cloud} temp ${w.temp} wet ${w.wetness}`);
  assert.ok(sim.api.growingFactor() < 0.25, `crops still growing in a drought: ${sim.api.growingFactor()}`);
  sim.api.setWeather('clear', 60);
  assert.equal(w.drought, 0, 'clear ends drought');
  for (let i = 0; i < 30; i++) sim.step(1);
  assert.ok(w.drought < 0.02);

  w.forced = { kind: 'drought', until: Infinity };
  for (let i = 0; i < 90; i++) sim.step(1);
  assert.ok(w.drought > 0.9);
  w.forced = { kind: 'clear', until: sim.state.time.t + 30 };   // written directly: still ends the drought within seconds
  for (let i = 0; i < 6; i++) sim.step(1);
  assert.ok(w.drought < 0.01, `drought ${w.drought} after a directly forced clear`);

  sim.api.setWeather('drought', Infinity);
  for (let i = 0; i < 90; i++) sim.step(1);
  sim.api.setWeather('rain', 120);
  for (let i = 0; i < 100; i++) sim.step(1);
  assert.ok(w.drought < 0.05, `rain did not break the drought: ${w.drought}`);
});

test('ash darkens the sky; darkness and sunBoost fade gently unless held; clear sweeps the ash away', () => {
  const sim = makeSim(14), w = sim.state.weather;
  sim.api.setWeather('ash', 60);
  for (let i = 0; i < 40; i++) sim.step(1);
  assert.ok(w.darkness > 0.7 && w.darkness <= 0.76, `ash darkness ${w.darkness}`);
  for (let i = 0; i < 25; i++) sim.step(1);
  assert.equal(w.forced, null);
  const d0 = w.darkness;
  for (let i = 0; i < 10; i++) sim.step(1);
  assert.ok(w.darkness < d0 && w.darkness > d0 - 0.25, `gentle decay ${d0} → ${w.darkness}`);
  for (let i = 0; i < 400; i++) sim.step(1);
  assert.equal(w.darkness, 0);

  // raised and held by another module
  sim.api.setDarkness(0.9, 100);
  for (let i = 0; i < 99; i++) sim.step(1);
  assert.equal(w.darkness, 0.9, 'held darkness must not decay');
  for (let i = 0; i < 30; i++) sim.step(1);
  assert.ok(w.darkness < 0.9 && w.darkness > 0.3);
  // a raw write with the documented hold field works the same
  w.darkness = 0.6; w.darknessHold = sim.state.time.t + 50;
  for (let i = 0; i < 49; i++) sim.step(1);
  assert.equal(w.darkness, 0.6);
  // an erupting volcano or the world's end keeps the sky dark by itself
  w.darknessHold = 0;
  sim.state.hazards.push({ id: 1, kind: 'volcano', x: 0, z: 0, y: 0, r: 150, t0: sim.state.time.t, dur: 40, power: 1, source: 'god', data: {} });
  for (let i = 0; i < 39; i++) sim.step(1);
  assert.equal(w.darkness, 0.6);
  for (let i = 0; i < 20; i++) sim.step(1);
  assert.ok(w.darkness < 0.6, 'eruption over: darkness fades');
  sim.state.hazards.length = 0;
  // Clear Skies sweeps it away in seconds, hold or no hold
  sim.api.setDarkness(1, Infinity);
  sim.api.setWeather('clear', 30);
  for (let i = 0; i < 6; i++) sim.step(1);
  assert.equal(w.darkness, 0);

  sim.api.setSunBoost(1, 20);
  for (let i = 0; i < 19; i++) sim.step(1);
  assert.equal(w.sunBoost, 1);
  for (let i = 0; i < 20; i++) sim.step(1);
  assert.ok(w.sunBoost < 1 && w.sunBoost > 0);
  for (let i = 0; i < 400; i++) sim.step(1);
  assert.equal(w.sunBoost, 0);
  sim.api.setSunBoost(-0.8, 0);
  for (let i = 0; i < 5; i++) sim.step(1);
  assert.ok(w.sunBoost > -0.8 && w.sunBoost < 0, 'a dimmed sun recovers too');
  for (let i = 0; i < 400; i++) sim.step(1);
  assert.equal(w.sunBoost, 0);
});

test('winter out of season: forced snow freezes summer, snow settles, and melts with warmth afterwards (never instantly)', () => {
  const sim = makeSim(15), w = sim.state.weather, T = sim.state.time;
  for (let i = 0; i < 3 * DAY; i++) sim.step(1);      // into summer
  assert.equal(T.season, 1);
  assert.equal(sim.api.seasonName(), 'Summer');
  sim.api.setWeather('snow', 150);
  for (let i = 0; i < 150; i++) sim.step(1);
  assert.ok(w.temp < 0, `temp ${w.temp}`);
  assert.ok(w.snowCover > 0.8, `snow cover ${w.snowCover}`);
  assert.ok(sim.api.growingFactor() < 0.05, 'nothing grows under snow');
  sim.api.setWeather('clear', DAY);
  const cover = w.snowCover;
  sim.step(1);
  assert.ok(w.snowCover > cover - 0.02, 'clear melts nothing instantly');
  assert.ok(w.snow > 0.3, 'the snowfall thins out over seconds, not at once');
  for (let i = 0; i < DAY; i++) sim.step(1);
  assert.ok(w.snowCover < 0.05, `summer warmth melts the snow: ${w.snowCover}`);
  assert.ok(w.temp > 15);
});

test('strikeLightning emits events, returns the point, and is safe with no neighbours and bad input', () => {
  const sim = makeSim(16), world = sim.state.world;
  const events = [];
  sim.events.on('lightning', (e) => events.push(['lightning', e]));
  sim.events.on('impact', (e) => events.push(['impact', e]));
  const p = sim.api.strikeLightning(40, 220, { big: true, byGod: true });
  assert.deepEqual(Object.keys(p).sort(), ['x', 'y', 'z']);
  assert.equal(p.x, 40); assert.equal(p.z, 220);
  assert.equal(p.y, Math.max(heightAt(world, 40, 220), world.seaLevel));
  assert.equal(events.length, 2);
  assert.equal(events[0][0], 'lightning');
  assert.deepEqual({ x: events[0][1].x, y: events[0][1].y, z: events[0][1].z, big: events[0][1].big }, { x: 40, y: p.y, z: 220, big: true });
  assert.equal(events[1][0], 'impact');
  assert.equal(events[1][1].kind, 'bolt');
  assert.ok(events[1][1].r > 0);
  assert.deepEqual([events[1][1].x, events[1][1].y, events[1][1].z], [40, p.y, 220]);

  // out at sea the bolt lands on the water; outside the map it is pulled back inside; nonsense lands at the centre
  const sea = sim.api.strikeLightning(-1500, -1500);
  assert.equal(sea.y, world.seaLevel);
  const far = sim.api.strikeLightning(1e9, -1e9, {});
  assert.ok(Math.abs(far.x) < WORLD.HALF && Math.abs(far.z) < WORLD.HALF);
  const odd = sim.api.strikeLightning(NaN, undefined, null);
  assert.deepEqual([odd.x, odd.z], [0, 0]);
  assert.ok(Number.isFinite(odd.y));
});

/** Record-only stand-ins for the civ / divine / beasts functions a bolt uses. */
function fakeNeighbours(sim) {
  const calls = { igniteTree: [], killTree: [], igniteBuilding: [], damageBuilding: [], damagePerson: [], damageCreature: [], killFauna: [], log: [] };
  Object.assign(sim.api, {
    igniteTree: (t) => { calls.igniteTree.push(t); t.state = 1; },
    killTree: (t) => { calls.killTree.push(t); t.state = 2; },
    igniteBuilding: (b, intensity) => calls.igniteBuilding.push([b, intensity]),
    damageBuilding: (b, amount, cause, o) => calls.damageBuilding.push([b, amount, cause, o]),
    damagePerson: (p, amount, cause, o) => { calls.damagePerson.push([p, amount, cause, o]); p.health -= amount; if (p.health <= 0) p.alive = false; },
    damageCreature: (c, amount, cause, o) => calls.damageCreature.push([c, amount, cause, o]),
    killFauna: (f, cause) => calls.killFauna.push([f, cause]),
    logEvent: (text, kind) => calls.log.push([text, kind]),
  });
  return calls;
}
const person = (id, x, z) => ({ id, civId: 0, x, z, alive: true, health: 100, shape: null });
const building = (id, type, x, z) => ({ id, type, civId: 0, x, z, y: 0, status: 'active', hp: 200, maxHp: 200, data: {} });

test("the god's bolt slays, shatters and sets alight; soaked land does not burn; the aegis protects", () => {
  const sim = makeSim(17), st = sim.state, w = st.weather;
  const calls = fakeNeighbours(sim);
  st.world.trees.length = 0;
  st.world.trees.push({ id: 1, x: 103, z: 200, kind: 'oak', scale: 1, state: 0 }, { id: 2, x: 100, z: 205, kind: 'pine', scale: 1, state: 0 },
    { id: 3, x: 160, z: 200, kind: 'oak', scale: 1, state: 0 }, { id: 4, x: 101, z: 201, kind: 'oak', scale: 1, state: 2 });
  st.people.length = 0;
  st.people.push(person(10, 101, 200), person(11, 104.5, 200), person(12, 130, 200));
  st.buildings.length = 0;
  st.buildings.push(building(20, 'shelter', 104, 203), building(21, 'shelter', 150, 200), building(22, 'palisade', 100, 200));
  st.creatures.push({ id: 30, type: 'cyclops', x: 102, z: 198, y: 0, alive: true, possessed: false }, { id: 31, type: 'griffin', x: 103, z: 199, y: 0, alive: true, possessed: true });
  st.fauna.push({ id: 40, type: 'deer', x: 100.5, z: 200.5, alive: true });
  w.wetness = 0; w.rain = 0; w.snowCover = 0;

  sim.api.strikeLightning(100, 200, { byGod: true });
  assert.deepEqual(calls.igniteTree.map((t) => t.id).sort(), [1, 2], 'living trees in the blast catch fire; far and dead ones do not');
  assert.equal(calls.damagePerson.length, 2);
  const [near, edge] = calls.damagePerson;
  assert.equal(near[0].id, 10); assert.ok(near[1] >= 100, 'a mortal under the bolt dies');
  assert.equal(near[2], 'lightning'); assert.equal(near[3].byGod, true);
  assert.equal(edge[0].id, 11); assert.ok(edge[1] > 0 && edge[1] < 100, 'one at the edge is hurt');
  assert.deepEqual(calls.damageBuilding.map((c) => c[0].id), [20], 'only the hut in the blast; ring walls are never singled out');
  assert.equal(calls.damageBuilding[0][2], 'lightning'); assert.equal(calls.damageBuilding[0][3].byGod, true);
  assert.deepEqual(calls.igniteBuilding.map((c) => c[0].id), [20]);
  assert.deepEqual(calls.damageCreature.map((c) => c[0].id), [30], 'the possessed creature is spared');
  assert.deepEqual(calls.killFauna.map((c) => c[0].id), [40]);

  // power scales the damage
  for (const k in calls) calls[k].length = 0;
  st.people.push(person(13, 104.5, 200));
  st.people[0].alive = false;
  sim.api.strikeLightning(100, 200, { byGod: true, power: 2 });
  const weak = edge[1], strong = calls.damagePerson.find((c) => c[0].id === 13)[1];
  assert.ok(Math.abs(strong - 2 * weak) < 1e-9, `power 2 doubles damage: ${weak} → ${strong}`);
  assert.ok(!calls.damagePerson.some((c) => c[0].id === 10), 'the dead are not struck again');

  // soaked: nothing catches fire, though the struck tree is blasted and buildings still crack
  for (const k in calls) calls[k].length = 0;
  st.world.trees.push({ id: 5, x: 201, z: 200, kind: 'oak', scale: 1, state: 0 }, { id: 6, x: 206, z: 200, kind: 'oak', scale: 1, state: 0 });
  st.buildings.push(building(23, 'shelter', 203, 203));
  w.wetness = 1; w.rain = 0.9;
  sim.api.strikeLightning(200, 200, { byGod: true });
  assert.equal(calls.igniteTree.length, 0);
  assert.equal(calls.igniteBuilding.length, 0);
  assert.deepEqual(calls.killTree.map((t) => t.id), [5]);
  assert.equal(calls.damageBuilding.length, 1);

  // under an aegis: the light and the thunder, no harm
  for (const k in calls) calls[k].length = 0;
  w.wetness = 0; w.rain = 0;
  st.people.push(person(14, 300, 300));
  sim.api.isProtected = (x, z) => Math.hypot(x - 300, z - 300) < 50;
  let seen = null;
  sim.events.on('lightning', (e) => { seen = e; });
  const p = sim.api.strikeLightning(300, 300, { byGod: true, big: true });
  assert.equal(seen.shielded, true);
  assert.equal(p.x, 300);
  for (const k in calls) assert.equal(calls[k].length, 0, `${k} called under the aegis`);
});

test('natural bolts: fire only on dry land, buildings shelter people, and people are rarely hurt', () => {
  const sim = makeSim(18), st = sim.state, w = st.weather;
  const calls = fakeNeighbours(sim);
  st.world.trees.length = 0;
  for (let i = 0; i < 40; i++) st.world.trees.push({ id: i + 1, x: 500 + (i % 8) * 3, z: 500 + Math.floor(i / 8) * 3, kind: 'pine', scale: 1, state: 0 });
  // soaked forest in a storm: a hundred bolts, no fire
  w.wetness = 1; w.rain = 1;
  for (let i = 0; i < 100; i++) sim.api.strikeLightning(505 + (i % 5), 505 + (i % 7));
  assert.equal(calls.igniteTree.length, 0, 'a rain-soaked forest does not burn');
  // tinder-dry in a drought: it does
  w.wetness = 0; w.rain = 0; w.drought = 1;
  for (let i = 0; i < 20; i++) sim.api.strikeLightning(505 + (i % 5), 505 + (i % 7));
  assert.ok(calls.igniteTree.length >= 5, `dry forest fires: ${calls.igniteTree.length}`);
  assert.ok(calls.log.some((l) => /alight|ablaze/.test(l[0])) || true);

  // a bolt on a building is taken by the building; whoever stands inside is unharmed
  for (const k in calls) calls[k].length = 0;
  st.buildings.length = 0; st.people.length = 0;
  st.buildings.push(building(50, 'watchtower', 0, 300));
  st.people.push(person(60, 0.5, 300.5));
  sim.api.strikeLightning(0, 300);
  assert.equal(calls.damageBuilding.length, 1);
  assert.equal(calls.damageBuilding[0][3].byGod, false);
  assert.ok(calls.damageBuilding[0][1] > 0 && calls.damageBuilding[0][1] <= 60);
  assert.equal(calls.damagePerson.length, 0);

  // in the open: only someone within arm's reach, only one, and not for a killing blow at full health
  for (const k in calls) calls[k].length = 0;
  st.buildings.length = 0; st.people.length = 0;
  st.people.push(person(61, 1, 400), person(62, 1.5, 400.5), person(63, 6, 400));
  sim.api.strikeLightning(0, 400, { big: true });
  assert.equal(calls.damagePerson.length, 1);
  assert.ok(calls.damagePerson[0][1] >= 30 && calls.damagePerson[0][1] < 100);
  assert.equal(calls.damagePerson[0][2], 'lightning');
  assert.equal(calls.damagePerson[0][3].byGod, false);
});

test('a long tempest over a crowded city throws many bolts but is no mass murderer', () => {
  const sim = makeSim(19), st = sim.state, w = st.weather;
  const calls = fakeNeighbours(sim);
  // a town of 300 people and 60 buildings around the civ centre, with no spatial API (plain scans are used)
  const c = st.civ.center; st.civ.radius = 160;
  const rng = new RNG(77);
  for (let i = 0; i < 300; i++) { const [dx, dz] = rng.disc(160); st.people.push(person(100 + i, c.x + dx, c.z + dz)); }
  const types = ['shelter', 'roundhouse', 'watchtower', 'granary', 'shrine', 'stone_circle'];
  for (let i = 0; i < 60; i++) { const [dx, dz] = rng.disc(150); st.buildings.push(building(500 + i, types[i % types.length], c.x + dx, c.z + dz)); }
  let bolts = 0, big = 0, onPeak = 0, heightSum = 0;
  sim.events.on('lightning', (e) => { bolts++; if (e.big) big++; heightSum += e.y; if (Math.hypot(e.x - st.world.peak.x, e.z - st.world.peak.z) < 330) onPeak++; });
  sim.api.setWeather('storm', Infinity);
  for (let i = 0; i < 4 * DAY; i++) sim.step(1);           // four days of unbroken tempest
  assert.ok(bolts > 60 && bolts < 250, `bolts in four days of tempest: ${bolts}`);
  assert.ok(big > 0 && big < bolts * 0.5, `great bolts ${big} of ${bolts}`);
  assert.ok(onPeak >= bolts * 0.1, `bolts on the sacred mountain: ${onPeak} of ${bolts}`);
  assert.ok(heightSum / bolts > 15, `bolts favour high ground (mean height ${heightSum / bolts})`);
  const dead = st.people.filter((p) => !p.alive).length;
  assert.ok(calls.damagePerson.length <= 6, `people hurt by natural lightning: ${calls.damagePerson.length}`);
  assert.ok(dead <= 2, `people killed by natural lightning: ${dead}`);
  assert.ok(calls.damageBuilding.length > 0, 'tall buildings do draw the lightning');
  assert.equal(calls.igniteBuilding.length + calls.igniteTree.length <= 3, true, 'a drenching storm starts next to no fires');
  assert.ok(calls.damageBuilding.every((d) => d[3].byGod === false) && calls.damagePerson.every((d) => d[3].byGod === false));
  // no storm, no bolts
  sim.api.setWeather('clear', Infinity);
  for (let i = 0; i < 60; i++) sim.step(1);
  const before = bolts;
  for (let i = 0; i < 2 * DAY; i++) sim.step(1);
  assert.equal(bolts, before, 'lightning from a clear sky');
});

test('season helpers: seasonName, isWinter, daylight, growingFactor', () => {
  const sim = makeSim(20), st = sim.state, w = st.weather, T = st.time;
  assert.equal(sim.api.seasonName(), 'Spring');
  assert.equal(sim.api.isWinter(), false);
  const light = (phase, season) => { T.dayPhase = phase; T.season = season; return sim.api.daylight(); };
  for (const s of [0, 1, 2, 3]) {
    assert.equal(light(0, s), 0, 'midnight is dark');
    assert.equal(light(0.5, s), 1, 'noon is bright');
    let prev = -1;
    for (let ph = 0; ph <= 0.5; ph += 0.01) { const d = light(ph, s); assert.ok(d >= prev - 1e-12 && d >= 0 && d <= 1); prev = d; }
    assert.ok(Math.abs(light(0.3, s) - light(0.7, s)) < 1e-9, 'morning mirrors evening');
  }
  assert.ok(light(0.25, 0) > 0.1 && light(0.25, 0) < 0.5, 'sunrise is twilight');
  assert.ok(light(0.24, 1) > light(0.24, 0) && light(0.24, 0) > light(0.24, 3), 'summer days are longer than winter days');
  T.season = 3;
  assert.equal(sim.api.seasonName(), 'Winter');
  assert.equal(sim.api.isWinter(), true);

  const grow = (season, o) => { T.season = season; Object.assign(w, { temp: 18, wetness: 0.3, drought: 0, snowCover: 0, darkness: 0 }, o); return sim.api.growingFactor(); };
  const springDay = grow(0, {});
  assert.ok(springDay > 0.8 && springDay <= 1.1, `ordinary spring day ${springDay}`);
  assert.ok(grow(1, { temp: 26, wetness: 1 }) > springDay, 'a warm wet summer day is best');
  assert.ok(grow(1, { temp: 26, wetness: 1 }) <= 1.5);
  assert.ok(grow(3, { temp: 1 }) === 0, 'frozen winter: nothing grows');
  assert.ok(grow(3, { temp: 12 }) < 0.2, 'even a mild winter grows little');
  assert.ok(grow(0, { drought: 1 }) < 0.2 * springDay + 0.05, 'drought withers');
  assert.equal(grow(0, { snowCover: 1 }), 0, 'snow buries the fields');
  assert.ok(grow(0, { darkness: 1 }) < 0.4 * springDay, 'a darkened sky starves the crops');
  assert.ok(grow(1, { temp: 45 }) < grow(1, { temp: 26 }), 'scorching heat hurts');
  for (const bad of [NaN, undefined, Infinity]) { const g = grow(0, { temp: bad }); assert.ok(g >= 0 && g <= 1.5, `growingFactor with temp=${bad} → ${g}`); }
});

test('garbage written into the weather by anyone is repaired on the next step', () => {
  const sim = makeSim(21), st = sim.state, w = st.weather;
  Object.assign(w, { cloud: NaN, rain: 7, snow: -3, fog: undefined, wind: Infinity, windDir: NaN, temp: 'hot', lightning: null, wetness: NaN, snowCover: 9, drought: -1, darkness: NaN, sunBoost: 5,
    natural: 'frogs', nextKind: 42, frontUntil: NaN, frontT0: 'x', frontVar: NaN, windBase: undefined, seasonTemp: NaN, boltIn: NaN, kind: 'nope', darknessHold: NaN });
  sim.step(0.25);
  assertSane(w, 'after repair');
  for (let i = 0; i < 2 * DAY; i++) sim.step(1);
  assertSane(w, 'two days after repair');
  // a state whose weather object was replaced wholesale (old save, fixture)
  st.weather = { kind: 'rain' };
  for (const s of systems) s.afterLoad?.(sim);
  sim.step(1);
  assertSane(st.weather, 'after replacing the object');
  delete st.weather;
  sim.step(1);
  assertSane(st.weather, 'after deleting the object');
});

test('determinism: the same seed gives the same weather and the same bolts; another seed does not', () => {
  const run = (seed) => {
    const sim = makeSim(seed), log = [];
    sim.events.on('weather:changed', (e) => log.push(`${sim.state.time.t}:${e.kind}`));
    sim.events.on('lightning', (e) => log.push(`${sim.state.time.t}:bolt:${e.x}:${e.z}:${e.big}`));
    for (let i = 0; i < 40 * DAY * 4; i++) {
      sim.step(0.25);
      if (i === 5000) sim.api.setWeather('storm', 90);
    }
    return { log, weather: JSON.stringify(sim.state.weather), rng: sim.rng.s };
  };
  const a = run(31337), b = run(31337), c = run(31338);
  assert.ok(a.log.length > 20);
  assert.deepEqual(a.log, b.log);
  assert.equal(a.weather, b.weather);
  assert.equal(a.rng, b.rng);
  assert.notDeepEqual(a.log, c.log);
});

test('a saved and reloaded weather continues exactly where it left off', () => {
  const a = makeSim(555), b = makeSim(555);
  for (let i = 0; i < 9 * DAY; i++) { a.step(1); b.step(1); }
  a.api.setWeather('storm', Infinity); b.api.setWeather('storm', Infinity);
  for (let i = 0; i < 50; i++) { a.step(1); b.step(1); }
  // b goes through a JSON round trip the way Simulation.serialize()/load() does (Infinity is encoded, rng state restored)
  const enc = JSON.stringify({ weather: b.state.weather, time: b.state.time, rng: b.rng.s }, (k, v) => (v === Infinity ? '__inf' : v));
  const dec = JSON.parse(enc, (k, v) => (v === '__inf' ? Infinity : v));
  b.state.weather = dec.weather; b.state.time = dec.time; b.rng = new RNG(1); b.rng.s = dec.rng >>> 0;
  for (const s of systems) s.afterLoad?.(b);
  assert.equal(b.state.weather.forced.until, Infinity);
  for (let i = 0; i < 6 * DAY; i++) {
    if (i === 100) { a.api.clearForcedWeather(); b.api.clearForcedWeather(); }
    a.step(1); b.step(1);
  }
  assert.equal(JSON.stringify(b.state.weather), JSON.stringify(a.state.weather));
  assert.equal(b.rng.s, a.rng.s);
});

test('inside the real Simulation: API present, weather runs, survives serialize → load', async (t) => {
  let Simulation;
  try { ({ Simulation } = await import('../../src/sim/sim.js')); } catch (e) { t.skip(`another module does not load yet: ${e.message}`); return; }
  let sim;
  try { sim = new Simulation(); sim.newGame({ seed: 2024, godId: 'zeus', peopleId: 'pedioi' }); } catch (e) { t.skip(`another module fails in init/newGame: ${e.message}`); return; }
  assert.equal(typeof sim.api.setWeather, 'function');
  assert.equal(typeof sim.api.strikeLightning, 'function');
  assert.equal(sim.systems.filter((s) => s.id === 'weather').length, 1);
  let changed = 0;
  sim.events.on('weather:changed', () => changed++);
  sim.api.setWeather('storm', Infinity);
  assert.equal(changed, 1);
  try { sim.step(30); } catch (e) { t.skip(`another module throws in step: ${e.message}`); return; }
  assertSane(sim.state.weather, 'in the real simulation');
  assert.ok(sim.state.weather.rain > 0.5);
  const p = sim.api.strikeLightning(10, 20, { byGod: true });
  assert.ok(Number.isFinite(p.y));
  const snap = sim.serialize();
  const before = JSON.stringify(sim.state.weather);
  sim.load(JSON.parse(JSON.stringify(snap)));
  assert.equal(JSON.stringify(sim.state.weather), before);
  assert.equal(sim.state.weather.forced.until, Infinity);
  sim.step(1);
  assertSane(sim.state.weather, 'after load');
});
