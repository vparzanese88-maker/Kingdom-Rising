// Beasts · fix wave 4: wild visitors' arrivals are told in turn and not every time; the lion's roar, held, does not
// terrify a city to the bone (its fright fades with repetition like every animal act).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { WORDS, WORDS_GAP_DAYS, arrivalWords } from '../../src/sim/beasts/wilds.js';
import { TIME } from '../../src/sim/data/ages.js';

const DAY = TIME.DAY_SECONDS;

test('every wild visitor has several arrival lines, told in turn, and the same kind is not told again for a while', () => {
  for (const k in WORDS) assert.ok(WORDS[k].length >= 4, k);
  const bs = {};
  const a = arrivalWords(bs, 'centaur', 1000);
  assert.equal(a, WORDS.centaur[0]);
  assert.equal(arrivalWords(bs, 'centaur', 1000 + DAY * 3), '', 'a band arriving again soon goes untold');
  assert.equal(arrivalWords(bs, 'dryad', 1000 + DAY * 3), WORDS.dryad[0], 'another kind is told');
  const b = arrivalWords(bs, 'centaur', 1000 + DAY * (WORDS_GAP_DAYS + 1));
  assert.equal(b, WORDS.centaur[1], 'and the next time with the next line');
  assert.equal(arrivalWords(bs, 'nothing', 0), '');
});

test('a long unattended run does not fill the log with the same arrival lines', () => {
  const s = new Simulation(); s.newGame({ seed: 9, godId: 'hermes', peopleId: 'aithrioi' });
  const all = new Set(Object.values(WORDS).flat()), seen = new Map();
  s.events.on('log', (e) => { if (all.has(e.text)) seen.set(e.text, (seen.get(e.text) || 0) + 1); });
  for (let i = 0; i < 60 * DAY * 2; i++) s.step(0.5);
  for (const [line, n] of seen) assert.ok(n <= 2, `${n}× ${line}`);
});

test('holding the lion\'s roar over the city for a minute: a fright, not a terror (and fewer than one in ten terrified)', () => {
  const s = new Simulation(); s.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  s.debug.fastForward(3); s.debug.setLevel(10); s.debug.unlockAll();
  const st = s.state, c = st.civ.center;
  const mine = () => st.people.filter((p) => p.alive && p.civId === 0);
  const avg = () => mine().reduce((a, p) => a + p.fear, 0) / mine().length;
  const pop0 = mine().length;
  s.descend('lion', c.x, c.z);
  for (let i = 0; i < 1800; i++) { s.stepForm(1 / 30, { action: true }); if (i % 8 === 0) s.step(0.25); }
  const fear = avg(), terrified = mine().filter((p) => p.fear > 75).length;
  assert.ok(fear < 60, `average fear ${fear.toFixed(1)}`);
  assert.ok(terrified <= Math.max(1, pop0 * 0.1), `${terrified} terrified of ${pop0}`);
});
