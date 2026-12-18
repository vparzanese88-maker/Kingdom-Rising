// Vegetation: which species the renderer draws for a simulation tree (the Aegean mix: palms only now and then on a
// warm shore; olives, figs, oleander, pines and cypresses in their place; planes by water).
import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS } from '../../src/render/vegetation/treeModels.js';
import { renderKindFor } from '../../src/render/vegetation/trees.js';

const K = Object.fromEntries(KINDS.map((k, i) => [k, i]));
const share = (simKind, above, fert, n = 4000) => {
  const c = {};
  for (let id = 1; id <= n; id++) { const k = KINDS[renderKindFor(simKind, id, above, fert)]; c[k] = (c[k] || 0) + 1 / n; }
  return c;
};

test('palms become rare: only some on the beach, none inland', () => {
  const beach = share(K.palm, 1.5, 0.4), inland = share(K.palm, 5, 0.4);
  assert.ok(beach.palm > 0.12 && beach.palm < 0.3, `beach palms ${beach.palm}`);
  assert.equal(inland.palm || 0, 0);
  for (const k of ['olive', 'fig', 'shrub', 'cypress']) assert.ok(inland[k] > 0.08, `${k} ${inland[k]}`);
  assert.ok(inland.pine > 0.02 && inland.pine < 0.1, 'a few coastal pines');
  assert.ok(inland.olive > inland.fig && inland.olive > inland.cypress, 'olive leads the mix');
});

test('lowland oaks give way in part to planes (only on fertile ground), figs and shrubs', () => {
  const wet = share(K.oak, 20, 0.7), dry = share(K.oak, 20, 0.3), high = share(K.oak, 120, 0.7);
  assert.ok(wet.plane > 0.2 && !dry.plane, `planes ${wet.plane} / ${dry.plane}`);
  assert.ok(dry.fig > 0.05 && dry.oak > 0.5);
  assert.ok(Math.abs(high.oak - 1) < 1e-9, 'mountain oaks stay oaks');
});

test('the mapping is deterministic and keeps pines, cypresses and crystal trees', () => {
  for (let id = 1; id < 300; id++) assert.equal(renderKindFor(K.palm, id, 1, 0.5), renderKindFor(K.palm, id, 1, 0.5));
  for (const k of ['pine', 'cypress', 'crystal']) assert.ok(Math.abs(share(K[k], 10, 0.5, 500)[k] - 1) < 1e-9, k);
});

test('the low preset draws only the six simulation species (palms still mostly replaced)', () => {
  const seen = new Set();
  for (let id = 1; id < 3000; id++) for (const sk of [K.oak, K.olive, K.palm, K.pine]) seen.add(KINDS[renderKindFor(sk, id, 3, 0.7, true)]);
  for (const k of ['plane', 'fig', 'shrub']) assert.ok(!seen.has(k), k);
  let palms = 0;
  for (let id = 1; id < 3000; id++) if (renderKindFor(K.palm, id, 5, 0.5, true) === K.palm) palms++;
  assert.equal(palms, 0, 'no inland palms on low either');
});
