// A people's end is final: when the civilization dies (or its tale ends) the ended world is written at once into the
// run's slot, the autosave and any quick save of the same run, so Continue / F9 cannot bring the dead back. And
// leaving for the title (pause menu, ending card) saves first, or asks when autosave is off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../../src/core/events.js';
import { createSaveStore } from '../../src/core/save.js';
import { Simulation } from '../../src/sim/sim.js';
import { createFateKeeper, runKey } from '../../src/ui/menus/fate.js';
import { createExitToTitle } from '../../src/ui/menus/leave.js';

function makeGame({ seed = 31, autosave = true, params = {}, slot = 2 } = {}) {
  const events = new EventBus();
  const sim = new Simulation(events);
  sim.newGame({ seed, godId: 'zeus', peopleId: 'pedioi' });
  const settings = { autosave, get: (k) => (k === 'autosave' ? settings.autosave : undefined) };
  const game = {
    events, sim, params, settings, mode: 'play', slot, toasts: [], exited: 0,
    get state() { return sim.state; },
    ui: { toast: (t, k) => game.toasts.push([t, k]) },
    saveToSlot(s) { return game.save.write(s, { meta: { slot: s, savedAt: Date.now() + (game._tick = (game._tick || 0) + 1), civName: sim.state.civ.name, alive: sim.state.civ.alive, ending: sim.state.story.ending }, snap: JSON.parse(JSON.stringify(sim.serialize())) }); },
    exitToMenu() { game.exited++; game.mode = 'menu'; },
  };
  const w = console.warn; console.warn = () => {};
  game.save = createSaveStore(game);
  game._restoreWarn = () => { console.warn = w; };
  return game;
}

/** Another run's save, to put in a slot that must not be touched. */
function otherRunRecord() {
  const g = makeGame({ seed: 77 });
  g._restoreWarn();
  return { meta: { savedAt: 1, civName: g.state.civ.name }, snap: JSON.parse(JSON.stringify(g.sim.serialize())) };
}

function killEveryone(game) {
  const api = game.sim.api;
  for (let i = 0; i < 8; i++) game.sim.step(0.25);   // (the founders settle in first)
  for (const p of [...game.state.people]) if (p.civId === 0 && p.alive !== false && !p.dead) api.killPerson(p, 'smite', { byGod: true });
  for (let i = 0; i < 60 && !game.state.story.ending; i++) game.sim.step(0.25);
}

const aliveIn = async (game, slot) => { const r = await game.save.read(slot); return r ? r.snap.rest.civ.alive : undefined; };
const endingIn = async (game, slot) => { const r = await game.save.read(slot); return r ? r.snap.rest.story.ending : undefined; };

test('runKey tells runs apart by seed, god, people and city', () => {
  const a = makeGame({ seed: 5 }), b = makeGame({ seed: 6 });
  a._restoreWarn(); b._restoreWarn();
  const ka = runKey(JSON.parse(JSON.stringify(a.sim.serialize())));
  assert.ok(ka && ka.startsWith('5|zeus|pedioi|'));
  assert.equal(runKey({ world: a.state.world, rest: a.state }), ka, 'a live state and its snapshot agree');
  assert.notEqual(runKey(JSON.parse(JSON.stringify(b.sim.serialize()))), ka);
  assert.equal(runKey(null), null);
});

test('the death of the people is sealed into every save of this world (its slot, other slots of it, the autosave, the quick save); other worlds are kept', async () => {
  const game = makeGame({ slot: 2 });
  try {
    const fate = createFateKeeper(game, game.ui);
    for (let i = 0; i < 20; i++) game.sim.step(0.25);
    await game.saveToSlot('quick');
    await game.saveToSlot('auto');
    await game.saveToSlot(2);
    await game.saveToSlot(3);                      // the player's own extra save of this world: sealed too (fix wave 7)
    await game.save.write(4, otherRunRecord());     // another world entirely
    assert.equal(await aliveIn(game, 'quick'), true);
    let died = 0; game.events.on('civ:died', () => died++);
    killEveryone(game);
    assert.equal(died, 1, 'the civilization died');
    assert.ok(game.state.story.ending, 'and its tale ended');
    assert.ok(fate.pending(), 'the end is being written');
    await fate.pending();
    for (const slot of [2, 'auto', 'quick']) {
      assert.equal(await aliveIn(game, slot), false, `${slot} holds the fallen people`);
      assert.equal(await endingIn(game, slot), game.state.story.ending, `${slot} holds the ending`);
    }
    assert.equal(await aliveIn(game, 3), false, 'another slot holding this world cannot call the people back');
    assert.equal((await game.save.read(4)).snap.world.seed, 77, 'another run is never touched');
    assert.deepEqual(fate.slotsFor(), ['Slot 2', 'the autosave']);
  } finally { game._restoreWarn(); }
});

test('with autosave off, a stranger\'s autosave is kept but this run\'s quick save is still overwritten', async () => {
  const game = makeGame({ slot: null, autosave: false });
  try {
    const fate = createFateKeeper(game, game.ui);
    await game.save.write('auto', otherRunRecord());
    await game.saveToSlot('quick');
    killEveryone(game);
    await fate.pending();
    assert.equal((await game.save.read('auto')).snap.world.seed, 77);
    assert.equal(await aliveIn(game, 'quick'), false);
    assert.deepEqual(fate.slotsFor(), []);
    // the same, but the autosave belongs to this run: it may not bring them back either
    const g2 = makeGame({ slot: null, autosave: false, seed: 32 });
    const f2 = createFateKeeper(g2, g2.ui);
    await g2.saveToSlot('auto');
    killEveryone(g2);
    await f2.pending();
    assert.equal(await aliveIn(g2, 'auto'), false);
  } finally { game._restoreWarn(); }
});

test('nothing is written for ?noautosave, or for the backdrop world behind the title', async () => {
  for (const opts of [{ params: { noautosave: '1' } }, { mode: 'menu' }]) {
    const game = makeGame({ slot: 2, ...opts });
    try {
      if (opts.mode) game.mode = opts.mode;
      const fate = createFateKeeper(game, game.ui);
      killEveryone(game);
      await Promise.resolve();
      assert.equal(fate.pending(), null);
      assert.deepEqual(await game.save.list(), []);
    } finally { game._restoreWarn(); }
  }
});

test('leaving for the title saves first; the end being written is finished before the title', async () => {
  const game = makeGame({ slot: 2 });
  try {
    const fate = createFateKeeper(game, game.ui);
    const order = [];
    const menus = { autosave: async () => { order.push('autosave'); await game.saveToSlot('auto'); await game.saveToSlot(game.slot); return true; } };
    const exit = createExitToTitle(game, { modal: async () => { throw new Error('no question when autosave is on'); } }, menus, fate);
    killEveryone(game);
    fate.pending().then(() => order.push('fate'));
    let committed = 0;
    assert.equal(await exit({ onCommit: () => committed++ }), true);
    assert.deepEqual(order, ['fate', 'autosave']);
    assert.equal(game.exited, 1); assert.equal(game.mode, 'menu'); assert.equal(committed, 1);
    assert.equal(await endingIn(game, 2), game.state.story.ending, 'the ending (and its experience) is in the slot Continue loads');
    assert.equal(await exit(), false, 'only from a run');
  } finally { game._restoreWarn(); }
});

test('with autosave off the player is asked: Stay keeps the run, Exit without saving writes nothing, Save and exit saves', async () => {
  for (const [answer, left, saved] of [['cancel', false, false], [undefined, false, false], ['discard', true, false], ['save', true, true]]) {
    const game = makeGame({ slot: 3, autosave: false });
    try {
      let asked = 0, autosaved = 0;
      const exit = createExitToTitle(game, { modal: async (spec) => { asked++; assert.ok(spec.options.some((o) => o.id === 'discard')); return answer; } }, { autosave: async () => { autosaved++; return true; } }, null);
      assert.equal(await exit(), left, String(answer));
      assert.equal(asked, 1);
      assert.equal(game.mode, left ? 'menu' : 'play');
      assert.equal(autosaved, saved ? 1 : 0);
    } finally { game._restoreWarn(); }
  }
});
