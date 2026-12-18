// EXPERIENCE PACING on the REAL simulation, from a fresh game: an active god (one deed every few seconds, the way a
// player clicks) reaches level 5 in roughly ten to fifteen minutes of play, and destruction and kindness earn comparably. (The long view, level 30 within one long campaign or two civilizations, was measured with the same
// policy over four hours of play; see the integration report. It is too slow for the unit suite.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { POWERS, xpForLevel, LEVEL_CAP } from '../../src/sim/data/powers.js';
import { RNG } from '../../src/core/rng.js';

const ANSWER = { rain: 'rain', heal: 'heal', food: 'harvest', fire: 'hearth', protect: 'summon_centaur', victory: 'summon_centaur', child: 'fertility', calm: 'rainbow', mercy: 'heal', sign: 'rainbow' };
const GENTLE = new Set(['lower', 'metamorph', 'sig_hades', 'banish', 'fog']);

/** Play `minutes` of 1x time with an active god of the given temper. Returns the minute each level was reached. */
function play(temper, seed, minutes) {
  const sim = new Simulation();
  sim.newGame({ seed, godId: 'zeus', peopleId: 'pedioi' });
  const st = sim.state, rng = new RNG(seed * 31 + 5), reached = { 1: 0 };
  sim.events.on('god:levelup', (e) => { reached[e.level] = st.time.t / 60; });
  const want = temper === 'kind' ? ['grace', 'wonder'] : ['wrath'];
  let next = 2;
  for (let s = 0; s < minutes * 60; s += 0.25) {
    if (st.time.t >= next) {
      next = st.time.t + rng.range(3, 9);
      const c = st.civ.center;
      let id = null, target = { x: c.x + rng.range(-80, 80), z: c.z + rng.range(-80, 80) };
      const pr = temper === 'kind' && st.prayers.length && rng.chance(0.6) ? rng.pick(st.prayers) : null;
      if (pr && ANSWER[pr.kind] && sim.canCast(ANSWER[pr.kind]).ok) { id = ANSWER[pr.kind]; target = { x: pr.x, z: pr.z }; }
      if (!id) {
        const pool = POWERS.filter((p) => want.includes(p.align) && sim.canCast(p.id).ok && p.target !== 'unit' && p.mode !== 'channel'
          && !['world_end', 'deluge', 'judgement', 'manifest'].includes(p.id) && !(p.god && p.god !== 'zeus') && !(temper === 'kind' && GENTLE.has(p.id)));
        id = rng.pick(pool).id;
      }
      sim.castPower(id, target, temper === 'kind' ? { stance: 'guard', shape: 'restore' } : {});
    }
    sim.step(0.25);
  }
  return { reached, level: st.god.level, alive: st.civ.alive };
}

test('the curve: level 30 is the cap, and every power is learned on the way there', () => {
  assert.equal(LEVEL_CAP, 30);
  const top = Math.max(...POWERS.map((p) => p.level));
  assert.ok(top <= LEVEL_CAP, `the last power comes at level ${top}`);
  for (let n = 2; n <= LEVEL_CAP; n++) assert.ok(xpForLevel(n) > xpForLevel(n - 1));
});

test('a kind, active god reaches level 5 in roughly ten to fifteen minutes', () => {
  const r = play('kind', 7, 15);
  assert.ok(r.reached[5] !== undefined, `level ${r.level} after fifteen minutes`);
  assert.ok(r.reached[5] >= 6, `level 5 came at ${r.reached[5].toFixed(1)} min: too fast to mean anything`);
  assert.ok(r.alive, 'and the people live');
});

// Destruction and kindness pay comparably: neither temper out-levels the other by more than a level in twelve minutes
// (a destroyer who wipes a day-old tribe in the first minute is paid for it, but not more than days of tending; fix
// wave 4 #24), and both are well on their way.
test('a destroyer and a kind god earn comparably', () => {
  for (const seed of [11, 7]) {
    const kind = play('kind', seed, 12), wrath = play('wrath', seed, 12);
    assert.ok(Math.abs(wrath.level - kind.level) <= 1, `seed ${seed}: wrath reached ${wrath.level}, kindness ${kind.level}`);
    assert.ok(wrath.level >= 4 && kind.level >= 4, `seed ${seed}: wrath ${wrath.level}, kindness ${kind.level} in twelve minutes`);
  }
});
