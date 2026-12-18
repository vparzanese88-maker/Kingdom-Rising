// The fx hazard registry covers every canonical kind of ARCHITECTURE 9.3, and the particle presets are sane.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HAZARD_FX, GENERIC_HAZARD_FX } from '../../src/render/fx/hazards.js';
import { P } from '../../src/render/fx/presets.js';
import { C } from '../../src/render/fx/atlas.js';

const CANON = ['fire', 'lava', 'tornado', 'meteor', 'firestorm', 'wave', 'whirlpool', 'flood', 'quake', 'volcano', 'miasma', 'blessing', 'curse', 'terror', 'petrify', 'chasm',
  'aegis', 'spring', 'hunt', 'gate', 'sunbeam', 'sunray', 'judgement', 'worldend', 'deluge'];

test('every canonical hazard kind has a renderer with the full lifecycle', () => {
  for (const kind of CANON) {
    const fx = HAZARD_FX[kind];
    assert.ok(fx, `no renderer for ${kind}`);
    for (const fn of ['create', 'update', 'end']) assert.equal(typeof fx[fn], 'function', `${kind}.${fn}`);
    for (const opt of ['onHit', 'onLightning']) assert.ok(fx[opt] === undefined || typeof fx[opt] === 'function', `${kind}.${opt}`);
  }
  assert.deepEqual(Object.keys(HAZARD_FX).sort(), [...CANON].sort());
});

test('unknown kinds fall back to the generic ring renderer', () => {
  assert.equal(HAZARD_FX.somethingNew, undefined);
  for (const fn of ['create', 'update', 'end']) assert.equal(typeof GENERIC_HAZARD_FX[fn], 'function');
});

test('the renderer table agrees with the simulation’s own hazard table when it is present', async () => {
  let sim;
  try { sim = await import('../../src/sim/divine/index.js'); } catch { return; }       // neighbour missing: nothing to compare
  if (!Array.isArray(sim.HAZARD_KINDS)) return;
  for (const k of sim.HAZARD_KINDS) assert.ok(HAZARD_FX[k.kind], `sim kind ${k.kind} has no fx renderer`);
});

test('particle presets hold finite numbers and point at real atlas cells', () => {
  const cells = new Set(Object.values(C));
  const walk = (v, path) => {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), `${path} is not finite`);
    else if (v && typeof v === 'object') for (const key of Object.keys(v)) walk(v[key], `${path}.${key}`);
  };
  for (const name of Object.keys(P)) {
    const p = P[name];
    walk(p, name);
    assert.ok(p.layer === 0 || p.layer === 1, `${name}.layer`);
    const used = p.cells || [p.cell];
    for (const c of used) assert.ok(cells.has(c), `${name} uses atlas cell ${c}`);
  }
});
