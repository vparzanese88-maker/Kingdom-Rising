// Dwellings read as the houses of their age (low courtyard houses until the Marble age, varied per seed), and the
// palisade never stands in the sea. (Pure geometry: no WebGL needed.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, heightAt } from '../../src/sim/world.js';
import { getModel, variantCount } from '../../src/render/structures/models/index.js';
import { buildCustomModel } from '../../src/render/structures/walls.js';

function top(model) {
  let ymax = -Infinity, tris = 0; const mats = new Set();
  for (const g of model.groups) for (const p of g.parts) {
    const a = p.geo.attributes.position.array; tris += a.length / 9; mats.add(p.mat);
    for (let i = 1; i < a.length; i += 3) ymax = Math.max(ymax, a[i]);
  }
  return { ymax, tris, mats };
}

test('houses come in several variants, and Bronze and Iron houses stay low', () => {
  for (const [type, maxTop, minV] of [['shelter', 4, 5], ['roundhouse', 5.5, 6], ['stonehouse', 7, 6], ['domus', 9, 6], ['insula', 13, 6]]) {
    assert.ok(variantCount(type) >= minV, `${type}: ${variantCount(type)} variants`);
    const seen = new Set();
    for (let v = 0; v < variantCount(type); v++) {
      const m = top(getModel(type, v, 0));
      assert.ok(m.ymax <= maxTop, `${type} v${v} rises to ${m.ymax.toFixed(1)} m`);
      seen.add(m.tris);
    }
    assert.ok(seen.size >= variantCount(type) - 1, `${type}: variants differ`);
  }
  // courtyard houses of the Iron age: rendered walls on a stone footing under fired tiles
  const iron = top(getModel('stonehouse', 0, 0));
  assert.ok(iron.mats.has('tiles') && iron.mats.has('rough') && (iron.mats.has('mud') || iron.mats.has('plaster')));
});

test('the palisade leaves out stakes and rails wherever the ground is under the sea', () => {
  const world = generateWorld(7), sea = world.seaLevel;
  // find a centre whose ring crosses the shore
  let best = null;
  for (let x = -900; x <= 900 && !best; x += 60) for (let z = -900; z <= 900 && !best; z += 60) {
    let wet = 0, dry = 0;
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, h = heightAt(world, x + Math.sin(a) * 90, z + Math.cos(a) * 90); if (h < sea) wet++; else dry++; }
    if (wet >= 4 && dry >= 8) best = { x, z };
  }
  assert.ok(best, 'a coastal ring exists on this world');
  const b = { id: 1, type: 'palisade', x: best.x, z: best.z, seed: 3, data: { radius: 90 } };
  const m = buildCustomModel('ring', world, b, { type: 'palisade', radius: 90, progress: 1, ruin: false, soot: 0, gates: [0], seed: 3, accent: null });
  let n = 0, wetV = 0;
  for (const g of m.groups) for (const p of g.parts) {
    if (p.mat !== 'wood') continue;
    const a = p.geo.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) { n++; if (heightAt(world, best.x + a[i], best.z + a[i + 2]) < sea - 0.25) wetV++; }
  }
  assert.ok(n > 1000, 'the palisade stands on the dry part');
  assert.ok(wetV / n < 0.004, `stakes or rails in the water: ${wetV} of ${n} vertices`);
});
