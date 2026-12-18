// Living world · a people turned wholly to stone (or into other shapes) is HELD, not dead: it waits for the god to give it
// back its shape or to let it go (fix wave 4: a petrified young village was declared dead and could never be restored).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { census, staleCensus, HELD_DAYS } from '../../src/sim/living/census.js';

const DAY = 120;
function petrified(seed = 510) {
  const s = new Simulation(); s.newGame({ seed, godId: 'hades', peopleId: 'pedioi' }); s.debug.unlockAll();
  for (let i = 0; i < 8; i++) s.step(0.25);
  const c = s.state.civ.center, ev = { died: [], held: [], ending: null };
  s.events.on('civ:died', (e) => ev.died.push(e)); s.events.on('civ:held', (e) => ev.held.push(e)); s.events.on('story:ending', (e) => { ev.ending = e.endingId; });
  assert.equal(s.castPower('petrify', { x: c.x, z: c.z }).ok, true);
  for (let i = 0; i < 80; i++) s.step(0.25);
  return { s, c, ev, mine: () => s.state.people.filter((p) => p.alive && p.civId === 0) };
}

test('a village wholly turned to stone is held, not dead, and the god is asked what becomes of it', () => {
  const { s, ev, mine } = petrified();
  assert.ok(mine().length > 0 && mine().every((p) => p.shape === 'stone'), 'everyone is stone');
  assert.equal(s.state.civ.alive, true, 'the civilization lives on, held in stone');
  assert.equal(ev.died.length, 0);
  assert.equal(ev.held.length, 1); assert.equal(ev.held[0].held, true); assert.equal(ev.held[0].stone, true);
  assert.equal(s.api.civSummary().fate, 'held in stone');
  assert.equal(s.api.civSummary().held, true);
  const pend = s.api.storyPending().map((v) => v.id);
  assert.ok(pend.includes('deed_held'), 'the omen is put to the god');
  assert.equal(s.api.storyBeat('deed_held').title, 'Held, Not Dead');
  assert.match(s.api.storyBeat('deed_held').text, /no one left in .* who can move/);
  // held for as long as it takes (well past the generous count of the shaped, and past a silence of half a year)
  for (let i = 0; i < 4 * DAY * 3; i++) s.step(0.25);
  assert.equal(s.state.civ.alive, true);
});

test('Metamorphosis restore brings a held people back: the civilization goes on, and the omen is withdrawn', () => {
  const { s, c, ev, mine } = petrified();
  const withdrawn = []; s.events.on('story:withdrawn', (e) => withdrawn.push(e.beatId));
  s.castPower('metamorph', { x: c.x, z: c.z }, { shape: 'restore' });
  for (let i = 0; i < 40; i++) s.step(0.25);
  assert.equal(mine().filter((p) => p.shape).length, 0);
  assert.equal(s.state.civ.alive, true);
  assert.equal(ev.died.length, 0); assert.equal(ev.ending, null);
  assert.equal(ev.held.at(-1).held, false, 'civ:held {held:false} when they walk again');
  assert.deepEqual(s.api.storyPending().map((v) => v.id), []);
  assert.deepEqual(withdrawn, ['deed_held']);
  assert.equal(s.state.story.done.deed_held, undefined, 'the question can be put again if they are ever all changed again');
});

test('given back by the omen, then all turned to stone again: the question is put again', () => {
  const { s, c, mine } = petrified();
  assert.equal(s.api.choose('deed_held', 'restore'), true);
  for (let i = 0; i < 40; i++) s.step(0.25);
  assert.equal(s.state.story.done.deed_held, 'restore');
  s.castPower('petrify', { x: c.x, z: c.z });
  for (let i = 0; i < 400; i++) s.step(0.25);
  assert.ok(mine().every((p) => p.shape === 'stone'));
  assert.equal(s.state.civ.alive, true);
  assert.ok(s.api.storyPending().some((v) => v.id === 'deed_held'), 'asked again');
});

test('answering the omen: give them back, or let them go (the god ends them: kataklysm, cause stone)', () => {
  {
    const { s, ev, mine } = petrified();
    assert.equal(s.api.choose('deed_held', 'restore'), true);
    for (let i = 0; i < 40; i++) s.step(0.25);
    assert.equal(mine().filter((p) => p.shape).length, 0);
    assert.equal(s.state.civ.alive, true); assert.equal(ev.died.length, 0);
  }
  {
    const { s, ev } = petrified();
    assert.equal(s.api.choose('deed_held', 'release'), true);
    for (let i = 0; i < 40; i++) s.step(0.25);
    assert.equal(s.state.civ.alive, false);
    assert.deepEqual(ev.died, [{ cause: 'stone', byGod: true }]);
    assert.equal(ev.ending, 'kataklysm');
    assert.equal(s.api.civSummary().fate, 'was left in stone by its god');
  }
});

test('a year of silence lets a held people go (no soft-lock for an absent god); not before', () => {
  const { s, ev } = petrified();
  for (let i = 0; i < 4 * DAY * 7; i++) s.step(0.25);
  assert.equal(s.state.civ.alive, true, 'still held after seven days');
  for (let i = 0; i < 4 * DAY * 2; i++) s.step(0.25);
  assert.equal(s.state.civ.alive, false);
  assert.equal(ev.died[0].cause, 'stone');
  assert.equal(s.state.story.silenced.deed_held, 1);
});

test('letShapedGo refuses while any of them still walks in their own shape', () => {
  const s = new Simulation(); s.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  for (let i = 0; i < 8; i++) s.step(0.25);
  const r = s.api.letShapedGo();
  assert.equal(r.ok, false); assert.ok(r.reason);
  assert.equal(s.state.civ.alive, true);
});

test('the census counts the recently shaped as held (a half-changed remnant is not given up), then lets them go', () => {
  const s = new Simulation(); s.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  for (let i = 0; i < 8; i++) s.step(0.25);
  const ps = s.state.people.filter((p) => p.alive && p.civId === 0);
  for (const p of ps.slice(0, 5)) s.api.transformPerson(p, 'tree');
  staleCensus(s);
  let k = census(s);
  assert.equal(k.inert, 5); assert.equal(k.held, 5); assert.equal(k.stone, 0);
  assert.equal(k.pop, ps.length - 5);
  for (const p of ps.slice(0, 5)) p.shapedT = s.state.time.t - HELD_DAYS * DAY - 1;
  staleCensus(s);
  k = census(s);
  assert.equal(k.inert, 5); assert.equal(k.held, 0, 'after HELD_DAYS they no longer count toward hope');
});
