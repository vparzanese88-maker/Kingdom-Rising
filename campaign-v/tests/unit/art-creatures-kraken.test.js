// Art package B (the kraken): wet red-brown/purple flesh with a pale flat underside, rows of suckers bound to the
// arm chains, sunken eyes in fleshy lids; the same bones and slots, a modest triangle cost at every tier.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RigBuilder } from '../../src/render/creatures/builder.js';
import { RIGS } from '../../src/render/creatures/registry.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';

function build(detail) {
  const rb = new RigBuilder(detail), balls = [];
  const ball = rb.ball.bind(rb);
  rb.ball = (slot, c, r, bone, o = {}) => { balls.push({ slot, c, r, bone, fixed: !!o.fixed }); return ball(slot, c, r, bone, o); };
  RIGS.kraken.build(rb, CREATURE_BY_ID.kraken);
  const p = rb.finish();
  return { rb, balls, p };
}

test('kraken: same slots and bones as before, triangles within the per-tier envelope', () => {
  const lo = build(0.7), hi = build(1);
  assert.deepEqual(hi.p.slots || Object.keys(RIGS.kraken.materials), ['hide', 'eye', 'pupil', 'foam']);
  assert.equal(hi.rb.bones.length, 67);
  assert.equal(lo.rb.bones.length, 67);
  assert.deepEqual(hi.rb.bones.map((b) => b.name), lo.rb.bones.map((b) => b.name));
  // high gains 5-8k over the old 6.8k body; low stays well under the 10k hero cap so a hero sculpt can still add detail
  assert.ok(hi.p.tris > 11000 && hi.p.tris < 15000, `high ${hi.p.tris}`);
  assert.ok(lo.p.tris < 8500, `low ${lo.p.tris}`);
});

test('kraken: suckers along every arm, on the underside, skinned to that arm\'s chain', () => {
  const { balls } = build(1);
  const suckers = balls.filter((b) => b.fixed && Array.isArray(b.bone) && /^t\d_\d$/.test(b.bone[0]));
  const arms = new Set(suckers.map((b) => b.bone[0].split('_')[0]));
  assert.equal(arms.size, 8, 'every arm has suckers');
  assert.ok(suckers.length >= 60, `${suckers.length} suckers`);
  for (const s of suckers) assert.equal(s.bone[0].split('_')[0], s.bone[1].split('_')[0], 'both bones on one arm');
  // none below the coarse detail (the coarse sculpt stays cheap)
  assert.equal(build(0.5).balls.filter((b) => b.fixed).length, 0);
});

test('kraken: wet flesh, not a glossy toy: hide roughness and the rim/warm opt-ins', () => {
  const m = RIGS.kraken.materials.hide;
  assert.ok(m.rough >= 0.4 && m.rough <= 0.55, `rough ${m.rough}`);
  assert.ok(m.rim && m.warm);
});
