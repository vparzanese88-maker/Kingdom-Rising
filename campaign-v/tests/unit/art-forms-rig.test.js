// Art package A (the god's animal forms): the divine rim lives in each channel's own (cloned) material, not in an
// additive shell; every form stays within its per-tier triangle budget and draw count; the body keeps its height.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FORMS } from '../../src/sim/data/forms.js';
import { createQuadForm } from '../../src/render/beings/formQuad.js';
import { createBirdForm } from '../../src/render/beings/formBird.js';
import { createSerpentForm, createDolphinForm } from '../../src/render/beings/formSwim.js';
import { Rig, heroTier, AURA_REST } from '../../src/render/beings/rig.js';
import { mat } from '../../src/render/util.js';

const MK = { quadruped: createQuadForm, bird: createBirdForm, serpent: createSerpentForm, dolphin: createDolphinForm };
const TIERS = ['low', 'medium', 'high'];
// main-channel triangle budgets per tier (no shell any more): quadruped, bird, peacock, serpent, dolphin
const BUDGET = { quadruped: [9000, 16000, 28000], bird: [9000, 12000, 15000], peacock: [12000, 15000, 18000], serpent: [8000, 14000, 24000], dolphin: [5000, 8000, 8000] };
const eng = (q) => ({ quality: { name: q } });
const meshesOf = (rig) => { const out = []; rig.object.traverse((o) => { if (o.isMesh) out.push(o); }); return out; };

test('no form draws an additive, un-tone-mapped rim shell: one lit mesh per channel, at most 4 draws', () => {
  for (const def of FORMS) {
    const rig = MK[def.rig](eng('low'), def, '#ffe9a8');
    const ms = meshesOf(rig);
    assert.ok(ms.length >= 1 && ms.length <= 4, `${def.id}: ${ms.length} draws`);
    for (const m of ms) {
      assert.ok(m.isSkinnedMesh, `${def.id}: skinned`);
      assert.ok(!m.material.isShaderMaterial, `${def.id}: no shader shell`);
      assert.notEqual(m.material.blending, THREE.AdditiveBlending, `${def.id}: not additive`);
      assert.notEqual(m.material.toneMapped, false, `${def.id}: tone-mapped`);
      assert.ok(m.material.isMeshStandardMaterial, `${def.id}: a lit PBR material`);
    }
    // geometry is drawn once: no two meshes share a geometry (the shell used to)
    assert.equal(new Set(ms.map((m) => m.geometry)).size, ms.length, def.id);
    rig.dispose();
  }
});

test('every form material is a per-rig clone (never the shared library instance) and is disposed with the rig', () => {
  const lib = mat(null, 'fur', { color: 0x6b6a68, vertexColors: true, repeat: [2.5, 2.5] });
  for (const def of FORMS) {
    const a = MK[def.rig](eng('low'), def, '#ffe9a8'), b = MK[def.rig](eng('low'), def, '#ffe9a8');
    const ma = meshesOf(a).map((m) => m.material), mb = meshesOf(b).map((m) => m.material);
    for (const m of ma) {
      assert.ok(m.userData.eooForm, `${def.id}: marked as a form clone`);
      assert.ok(!mb.includes(m), `${def.id}: two rigs never share a material`);
      assert.notEqual(m, lib);
    }
    let disposed = 0;
    for (const m of ma) m.addEventListener('dispose', () => { disposed++; });
    a.dispose(); b.dispose();
    assert.equal(disposed, ma.length, `${def.id}: every clone disposed`);
  }
  // the library's own cached instance is left alone
  assert.ok(!lib.userData.eooForm && lib.onBeforeCompile.toString().indexOf('eooRevealN') < 0);
});

test('the rim and the dissolve are compiled into the lit shader and share one uniform set per rig', () => {
  const rig = new Rig([{ name: 'root', parent: -1, pos: [0, 0, 0] }], { aura: '#ffe9a8' });
  const g = new THREE.SphereGeometry(1, 8, 6);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(g.attributes.position.count * 4), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
  const glow = rig.add(g, mat(null, 'fur', { color: 0xffffff }), true), plain = rig.add(g.clone(), mat(null, 'fur', { color: 0xffffff }), false);
  const compile = (m) => {
    const lib = m.isMeshDepthMaterial ? THREE.ShaderLib.depth : THREE.ShaderLib.physical;
    const shader = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    m.onBeforeCompile(shader);
    return shader;
  };
  const s = compile(glow.material);
  assert.equal(glow.material.defines.EOO_AURA, '', 'glow channel carries the rim');
  assert.equal(plain.material.defines.EOO_AURA, undefined, 'a non-glow channel has none');
  assert.ok(/totalEmissiveRadiance \+= uAuraColor/.test(s.fragmentShader), 'the rim adds to the emissive radiance (tone-mapped with the rest)');
  assert.ok(/if \(eooN > uReveal\) discard;/.test(s.fragmentShader) && s.fragmentShader.includes('#ifdef EOO_REVEAL'), 'the dissolve discards, behind EOO_REVEAL');
  assert.ok(s.fragmentShader.includes('#include <lights_fragment_begin>'), 'still a lit shader');
  assert.ok(s.vertexShader.includes('vEooBind = position;'), 'the dissolve reads the bind pose (stable under animation)');
  for (const k of ['uReveal', 'uFlash', 'uAuraGain', 'uAuraColor']) assert.equal(s.uniforms[k], rig.fx[k], k + ' is the rig\'s shared uniform');
  assert.equal(compile(plain.material).uniforms.uReveal, rig.fx.uReveal);
  assert.equal(rig.fx.uAuraGain.value, AURA_REST);
  // the shadow dissolves with the body while it forms, and costs nothing once it is whole
  assert.equal(glow.customDepthMaterial, rig.depth);
  const d = compile(rig.depth);
  assert.ok(/discard/.test(d.fragmentShader) && d.uniforms.uReveal === rig.fx.uReveal);
  const v0 = glow.material.version;
  rig.setRevealing(false);
  assert.equal(glow.material.defines.EOO_REVEAL, undefined);
  assert.equal(glow.customDepthMaterial, undefined, 'default depth material once whole (undefined, never null)');
  assert.ok(glow.material.version > v0, 'recompiled once');
  const v1 = glow.material.version;
  rig.setRevealing(false);
  assert.equal(glow.material.version, v1, 'no recompile when nothing changes');
  rig.setRevealing(true);
  assert.equal(glow.material.defines.EOO_REVEAL, '');
  assert.equal(glow.customDepthMaterial, rig.depth);
  rig.dispose();
});

test('per-tier triangle budgets of the forms (main channels) and the body height the camera reads, at every tier', () => {
  assert.deepEqual(['low', 'medium', 'high', 'ultra'].map((q) => heroTier(eng(q))), [0, 1, 2, 2]);
  for (const def of FORMS) {
    const kind = def.id === 'peacock' ? 'peacock' : def.rig === 'bird' ? 'bird' : def.rig;
    let h0 = null;
    const tris = TIERS.map((q, i) => {
      const rig = MK[def.rig](eng(q), def, '#ffe9a8');
      const n = meshesOf(rig).reduce((s, m) => s + m.geometry.index.count / 3, 0);
      assert.ok(n <= BUDGET[kind][i], `${def.id} ${q}: ${n} tris > ${BUDGET[kind][i]}`);
      if (h0 === null) h0 = rig.height;
      assert.ok(Math.abs(rig.height - h0) <= 0.02 * h0, `${def.id} ${q}: height ${rig.height} vs ${h0}`);
      rig.dispose();
      return n;
    });
    assert.ok(tris[2] >= tris[0], `${def.id}: High is at least as detailed as Low`);
  }
});
