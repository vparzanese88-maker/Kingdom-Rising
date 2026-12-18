// Art package A: the transformation. The body grows out of light (a dissolve with a bright edge and a flash) instead
// of popping in as an opaque miniature, comes apart from the top when it is given up, and keeps the forms API meaning.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createForms } from '../../src/render/beings/forms.js';

function fakeGame(type, quality = 'low') {
  const handlers = {};
  return {
    engine: { quality: { name: quality } },
    events: { on: (e, f) => { (handlers[e] = handlers[e] || []).push(f); }, off: (e, f) => { handlers[e] = (handlers[e] || []).filter((x) => x !== f); }, emit: (e, d) => (handlers[e] || []).forEach((f) => f(d)) },
    handlers,
    state: { god: { id: 'zeus', form: { kind: 'animal', type, x: 10, z: 20, y: 0, heading: 0.3, speed: 0, grounded: true } }, world: { grid: 2, height: new Float32Array(4), seaLevel: -10 } },
  };
}

test('appearing() runs 0 → 1 monotonically, in ≥ 6 visible steps even at 2 fps; the body never pops in as a miniature', () => {
  for (const type of ['wolf', 'eagle', 'serpent', 'dolphin']) {
    const game = fakeGame(type), forms = createForms(game, new THREE.Group());
    forms.update(0.5);
    const a0 = forms.appearing(), kit = () => forms.object() && forms.object().parent && forms.object();
    assert.ok(kit(), type + ': drawn');
    const vals = [a0], scales = [forms.object().scale.x];
    let steps = 0;
    while (forms.appearing() < 1 && steps < 100) { forms.update(0.5); vals.push(forms.appearing()); scales.push(forms.object().scale.x); steps++; }
    assert.equal(forms.appearing(), 1, type);
    for (let i = 1; i < vals.length; i++) assert.ok(vals[i] >= vals[i - 1], type + ': monotonic');
    assert.ok(vals.filter((v) => v < 1).length >= 6, `${type}: ${vals.filter((v) => v < 1).length} steps while forming at 2 fps`);
    assert.ok(Math.min(...scales) >= 0.85 - 1e-9 && Math.max(...scales) <= 1.04, `${type}: scale ${Math.min(...scales)}..${Math.max(...scales)} (no 0.05 pop)`);
    assert.equal(forms.object().scale.x, 1);
    forms.dispose();
  }
});

test('the dissolve: revealed from the ground up with a flash that fades, switched off once whole (no shader cost after)', () => {
  const game = fakeGame('horse'), forms = createForms(game, new THREE.Group());
  forms.update(0.016);
  const mesh = forms.object().children.find((c) => c.isSkinnedMesh), m = mesh.material;
  const fx = () => {
    // the uniforms are shared by every channel: read them from the compiled-shader hook
    const lib = THREE.ShaderLib.physical, sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    m.onBeforeCompile(sh); return sh.uniforms;
  };
  const u = fx();
  assert.equal(m.defines.EOO_REVEAL, '', 'forming: the dissolve is compiled in');
  assert.ok(mesh.customDepthMaterial, 'the shadow dissolves too');
  const reveal = [u.uReveal.value], flash = [u.uFlash.value];
  for (let i = 0; i < 60 && forms.appearing() < 1; i++) { forms.update(1 / 30); reveal.push(u.uReveal.value); flash.push(u.uFlash.value); }
  assert.ok(reveal[0] < 0.1, 'starts unformed');
  for (let i = 1; i < reveal.length - 1; i++) assert.ok(reveal[i] >= reveal[i - 1] - 1e-9, 'reveal grows');
  assert.ok(Math.max(...flash) > 1.0 && flash[flash.length - 1] === 0, 'a flash that fades out');
  // the edge glows in a vivid colour (the god's hue, or gold), never plain white: a pale body reads as plaster
  const eh = u.uEdgeColor.value.getHSL({}), fh = u.uFlashColor.value.getHSL({});
  assert.ok(eh.s >= 0.7 && eh.l <= 0.7, `edge colour vivid (s ${eh.s.toFixed(2)}, l ${eh.l.toFixed(2)})`);
  assert.ok(fh.s >= 0.5, `flash tinted (s ${fh.s.toFixed(2)})`);
  assert.equal(m.defines.EOO_REVEAL, undefined, 'whole: the dissolve code is gone');
  assert.equal(mesh.customDepthMaterial, undefined);
  // the rim brightens while the form acts, and settles back
  game.state.god.form.actLeft = 1; game.state.god.form.actT = 5; game.state.god.form.actId = 'gore';
  for (let i = 0; i < 30; i++) forms.update(1 / 30);
  assert.ok(u.uAuraBoost.value > 0.2, 'acting: the rim flares');
  game.state.god.form.actLeft = 0;
  for (let i = 0; i < 90; i++) forms.update(1 / 30);
  assert.ok(u.uAuraBoost.value < 0.02, 'and settles');
  forms.dispose();
});

test('leaving: the body comes apart from the top as light, rises at most 1.5 m, keeps its size, and is disposed', () => {
  const game = fakeGame('bull'), group = new THREE.Group(), forms = createForms(game, group);
  for (let i = 0; i < 40; i++) forms.update(1 / 30);
  const body = forms.object(), y0 = body.position.y, mesh = body.children.find((c) => c.isSkinnedMesh);
  let disposed = false;
  mesh.material.addEventListener('dispose', () => { disposed = true; });
  game.state.god.form = null;
  forms.update(1 / 30);
  assert.equal(forms.object(), null);
  assert.equal(forms.appearing(), 1);
  assert.equal(mesh.material.defines.EOO_REVEAL, '', 'the dissolve is back on for the leaving body');
  let maxRise = 0;
  for (let i = 0; i < 40 && body.parent; i++) { forms.update(1 / 30); maxRise = Math.max(maxRise, body.position.y - y0); assert.equal(body.scale.x, 1); }
  assert.ok(!body.parent && disposed, 'gone and disposed after the leave');
  assert.ok(maxRise > 0.3 && maxRise <= 1.5 + 1e-9, 'rise ' + maxRise);
});

test('a quality change rebuilds the body in place at the new tier: same place and heading, same height, no new transformation', () => {
  const game = fakeGame('lion'), group = new THREE.Group(), forms = createForms(game, group);
  for (let i = 0; i < 40; i++) forms.update(1 / 30);
  const a = forms.object(), h = forms.height(), tris = (o) => { let n = 0; o.traverse((m) => { if (m.isMesh) n += m.geometry.index.count / 3; }); return n; };
  const t0 = tris(a);
  game.engine.quality.name = 'high'; game.events.emit('engine:quality', { name: 'high' });
  forms.update(1 / 30);
  const b = forms.object();
  assert.notEqual(a, b, 'a new body');
  assert.ok(!a.parent && b.parent === group);
  assert.ok(tris(b) > t0 * 1.5, `more detail at High (${t0} → ${tris(b)})`);
  assert.ok(Math.abs(b.position.x - a.position.x) < 1e-6 && Math.abs(b.rotation.y - a.rotation.y) < 0.05);
  assert.ok(Math.abs(forms.height() - h) <= 0.02 * h);
  assert.equal(forms.appearing(), 1, 'no second transformation');
  assert.equal(b.children.find((c) => c.isSkinnedMesh).material.defines.EOO_REVEAL, undefined);
  forms.dispose();
  assert.equal((game.handlers['engine:quality'] || []).length, 0, 'unsubscribed');
});
