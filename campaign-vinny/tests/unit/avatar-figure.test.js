// The colossal god: the sculpting kernel (SDF → mesh), the twelve figures, and the avatar's frame loop run headless
// against a stub engine (three.js needs no GL context to build geometry, pose bones or fill uniforms).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Sculpt, polygonise, axis, skinFromSculpt, pruneMesh } from '../../src/render/avatar/sdf.js';
import { sculptHelm, buildHelm } from '../../src/render/avatar/regalia.js';
import { HEAD_C } from '../../src/render/avatar/anatomy.js';
import { makeBuild, jointLayout } from '../../src/render/avatar/anatomy.js';
import { Rig } from '../../src/render/avatar/rig.js';
import { buildFigure } from '../../src/render/avatar/figure.js';
import { createAnimator, GESTURE_KINDS, ARM_POSES } from '../../src/render/avatar/animation.js';
import { DESIGNS } from '../../src/render/avatar/designs.js';
import { createGodAvatar, GOD_HEIGHT } from '../../src/render/godAvatar.js';
import { GODS, DOMAINS } from '../../src/sim/data/gods.js';
import { POWERS } from '../../src/sim/data/powers.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';

const finite = (arr) => { for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) return false; return true; };

test('sdf: a sculpted ball evaluates as a distance field and polygonises to a closed, outward-facing sphere', () => {
  const S = new Sculpt(['root']);
  S.ell([0, 1, 0], [0.5, 0.5, 0.5], { bone: 'root' });
  S.freeze();
  assert.ok(Math.abs(S.eval(0, 1, 0) + 0.5) < 0.02, 'centre is half a metre inside');
  assert.ok(Math.abs(S.eval(0.54, 1, 0) - 0.04) < 0.01, 'just outside');
  const xs = axis(-0.7, 0.7, 0.07), ys = axis(0.3, 1.7, 0.07);
  const m = polygonise((x, y, z) => S.eval(x, y, z), xs, ys, xs);
  assert.ok(m.vertexCount > 200 && m.indices.length % 3 === 0);
  const edges = new Map();
  for (let t = 0; t < m.indices.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = m.indices[t + e], b = m.indices[t + (e + 1) % 3], key = a < b ? a + ':' + b : b + ':' + a;
    edges.set(key, (edges.get(key) || 0) + 1);
  }
  for (const n of edges.values()) assert.equal(n, 2, 'every edge is shared by exactly two triangles');
  for (let v = 0; v < m.vertexCount; v++) {
    const x = m.positions[v * 3], y = m.positions[v * 3 + 1] - 1, z = m.positions[v * 3 + 2], r = Math.hypot(x, y, z);
    assert.ok(Math.abs(r - 0.5) < 0.004, `vertex on the surface (r = ${r})`);
    assert.ok((m.normals[v * 3] * x + m.normals[v * 3 + 1] * y + m.normals[v * 3 + 2] * z) / r > 0.98, 'normal points outward');
  }
  // triangles wind counter-clockwise seen from outside
  const i0 = m.indices[0] * 3, i1 = m.indices[1] * 3, i2 = m.indices[2] * 3, P = m.positions;
  const ux = P[i1] - P[i0], uy = P[i1 + 1] - P[i0 + 1], uz = P[i1 + 2] - P[i0 + 2], vx = P[i2] - P[i0], vy = P[i2 + 1] - P[i0 + 1], vz = P[i2 + 2] - P[i0 + 2];
  assert.ok((uy * vz - uz * vy) * P[i0] + (uz * vx - ux * vz) * (P[i0 + 1] - 1) + (ux * vy - uy * vx) * P[i0 + 2] > 0);
  const sk = skinFromSculpt(S, m.positions);
  assert.equal(sk.skinIndex[0], 0);
  assert.ok(Math.abs(sk.skinWeight[0] + sk.skinWeight[1] + sk.skinWeight[2] + sk.skinWeight[3] - 1) < 1e-4);
});

test('sdf: pruning drops loose flakes and clipped faces, and the helms mesh as clean shells clear of the face', () => {
  const S = new Sculpt(['root']);
  S.ell([0, 1, 0], [0.5, 0.5, 0.5], { bone: 'root' });
  S.ell([0.9, 1, 0], [0.05, 0.05, 0.05], { bone: 'root' });   // a flake beside the ball
  S.freeze();
  const xs = axis(-0.7, 1.1, 0.06), ys = axis(0.3, 1.7, 0.06), zs = axis(-0.7, 0.7, 0.06);
  const m = polygonise((x, y, z) => S.eval(x, y, z), xs, ys, zs);
  const flake = (I) => { let n = 0; for (let t = 0; t < I.length; t += 3) if (m.positions[I[t] * 3] > 0.7) n++; return n; };
  assert.ok(flake(m.indices) > 0 && flake(m.indices) < 60);
  const before = m.indices.length;
  pruneMesh(m, 60);
  assert.equal(flake(m.indices), 0, 'the flake is gone');
  assert.ok(m.indices.length > before * 0.85, 'the ball is kept');
  pruneMesh(m, 1, (x, y) => y > 1);
  for (let t = 0; t < m.indices.length; t++) assert.ok(m.positions[m.indices[t] * 3 + 1] > 0.9, 'the clipped half is dropped');

  // the bronze of a helm is a centimetre thick: meshed from the solid and clipped at the hollow, nothing of it lies
  // across the head and no loose fragments remain
  for (const kind of ['athena', 'ares']) {
    const H = sculptHelm(kind, ['root', 'head']);
    assert.ok(H.solid && H.hollow);
    const bin = { parts: [], add(k, h, p) { this.parts.push(p); } };
    const rig = { i: () => 1 };
    buildHelm(bin, H, rig, { color: new THREE.Color(0.8, 0.6, 0.3), metal: 1, rough: 0.3 }, new THREE.Color(0.6, 0.1, 0.1), 1, kind);
    const part = bin.parts[0];
    let inside = 0;
    for (let t = 0; t < part.idx.length; t += 3) {
      let cx = 0, cy = 0, cz = 0;
      for (let k = 0; k < 3; k++) { const v = part.idx[t + k] * 3; cx += part.pos[v] / 3; cy += part.pos[v + 1] / 3; cz += part.pos[v + 2] / 3; }
      if (H.hollow.eval(cx, cy, cz) < -0.002) inside++;
    }
    assert.equal(inside, 0, `${kind}: no bronze across the head`);
    assert.ok(part.idx.length / 3 > 1500, `${kind}: a whole shell (${part.idx.length / 3} triangles)`);
    // the shell covers the crown: a ray straight down onto the top of the head meets bronze
    let hit = false;
    for (let t = 0; t < part.idx.length && !hit; t += 3) {
      const v = part.idx[t] * 3;
      if (Math.abs(part.pos[v] - HEAD_C[0]) < 0.012 && Math.abs(part.pos[v + 2] - HEAD_C[2] + 0.01) < 0.012 && part.pos[v + 1] > HEAD_C[1] + 0.1) hit = true;
    }
    assert.ok(hit, `${kind}: bronze over the crown`);
  }
});

test('rig: limbs can be dialled in as model-space directions on either side', () => {
  const rig = new Rig(jointLayout(makeBuild('m', 'heroic')));
  rig.fk();
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1;
    const u = new THREE.Vector3(0.3 * sx, 0.2, 0.9).normalize();
    rig.orient(rig.i('upperArm' + s), s, u, new THREE.Vector3(0, 1, 0));
    rig.touch(rig.i('foreArm' + s));
    const d = rig.mp[rig.i('foreArm' + s)].clone().sub(rig.mp[rig.i('upperArm' + s)]).normalize();
    assert.ok(d.dot(u) > 0.9999, `upper arm ${s} points where it was told`);
  }
  assert.ok(rig.i('propL') > 0 && rig.i('propR') > 0 && rig.i('nope') === -1);
});

test('every god has a design, every design names known carriages, every power domain has a gesture', () => {
  for (const g of GODS) {
    const d = DESIGNS[g.id];
    assert.ok(d, `design for ${g.id}`);
    assert.ok(ARM_POSES[d.left] && ARM_POSES[d.right], `${g.id}: arm carriages exist`);
    assert.equal(typeof d.dress, 'function');
  }
  const domains = new Set(POWERS.map((p) => p.domain));
  for (const d of DOMAINS) domains.add(d.id);
  for (const d of domains) assert.ok(GESTURE_KINDS.includes(d), `gesture for domain "${d}"`);
});

test('all twelve gods sculpt into sound skinned geometry within the triangle budget', () => {
  const seen = new Set();
  for (const god of GODS) {
    const fig = buildFigure({}, god, 1.5);
    assert.ok(fig.triangles > 25000 && fig.triangles < 100000, `${god.id}: ${fig.triangles} triangles`);
    const bones = fig.rig.bones.length;
    let meshes = 0;
    fig.group.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      meshes++;
      const g = o.geometry, pos = g.attributes.position.array, sw = g.attributes.skinWeight.array, si = g.attributes.skinIndex.array;
      assert.ok(finite(pos) && finite(g.attributes.normal.array) && finite(g.attributes.color.array) && finite(g.attributes.aAux.array), `${god.id}/${o.name}: finite vertex data`);
      for (let v = 0; v < pos.length / 3; v += 7) {
        const w = sw[v * 4] + sw[v * 4 + 1] + sw[v * 4 + 2] + sw[v * 4 + 3];
        assert.ok(Math.abs(w - 1) < 0.02, `${god.id}/${o.name}: skin weights sum to one (${w})`);
        for (let k = 0; k < 4; k++) assert.ok(si[v * 4 + k] < bones);
      }
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i += 97) assert.ok(idx[i] < pos.length / 3);
      if (o.name.includes('cloth') || o.name.includes('skin')) {
        // faces are wound the way their normals point (two-sided cloth is lit by its winding)
        let agree = 0, total = 0;
        const nr = g.attributes.normal.array;
        for (let t = 0; t + 2 < idx.length; t += 3 * 5) {
          const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
          const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
          if ((uy * vz - uz * vy) * nr[a] + (uz * vx - ux * vz) * nr[a + 1] + (ux * vy - uy * vx) * nr[a + 2] > 0) agree++;
          total++;
        }
        assert.ok(agree / total > 0.95, `${god.id}/${o.name}: winding agrees with normals (${(agree / total).toFixed(3)})`);
      }
      g.computeBoundingBox();
      assert.ok(g.boundingBox.min.y > -1.3 && g.boundingBox.max.y < 2.7 && g.boundingBox.max.x < 1.4, `${god.id}/${o.name}: within human-scale bounds`);
    });
    assert.ok(meshes >= 8, `${god.id}: colour and depth passes for each material`);
    // the figures must not be one mannequin in twelve costumes
    const sig = [fig.triangles, fig.design.left, fig.design.hair, fig.design.beard, fig.build.sw].join('|');
    assert.ok(!seen.has(sig), `${god.id} is distinct`);
    seen.add(sig);
    // the animator poses the rig without ever producing a NaN, through every gesture
    const anim = createAnimator(fig.rig, fig.design);
    const c = { look: new THREE.Vector3(0.3, -0.4, 0.85).normalize(), aim: new THREE.Vector3(-0.2, -0.3, 0.93).normalize(), armed: true, armedSky: true, hero: false, alignment: -0.6, radiance: 0.5, calm: 0 };
    for (const kind of GESTURE_KINDS) {
      anim.gesture(kind, kind === 'earth');
      for (let i = 0; i < 24; i++) anim.update(1 / 20, c);
    }
    for (const b of fig.rig.bones) assert.ok(Number.isFinite(b.quaternion.x + b.quaternion.y + b.quaternion.z + b.quaternion.w + b.position.x + b.position.y + b.position.z), `${god.id}: bone ${b.name} finite`);
    assert.ok(anim.handModel.y > 0.3 && anim.handModel.y < 2.6 && Math.abs(anim.headModel.y - 1.69) < 0.12);
    fig.dispose();
  }
});

test('the avatar stands in the corner of the divine view, scales with the zoom, gestures on casts, and stands beyond the focus when the horizon shows', () => {
  const events = new EventBus();
  const sim = new Simulation(events);
  sim.newGame({ seed: 77, godId: 'athena', peopleId: 'pedioi' });
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  // the controller's default divine pose for a new run
  const rig = { mode: 'divine', focus: { x: 0, y: 20, z: 200 }, yaw: 0.6, pitch: 0.72, dist: 340 };
  const place = () => {
    const cp = Math.cos(rig.pitch), f = rig.focus;
    camera.position.set(f.x + Math.sin(rig.yaw) * cp * rig.dist, f.y + Math.sin(rig.pitch) * rig.dist, f.z + Math.cos(rig.yaw) * cp * rig.dist);
    camera.lookAt(f.x, f.y, f.z); camera.updateMatrixWorld(true);
  };
  const ndc = (p) => new THREE.Vector3(p.x, p.y, p.z).project(camera);
  const scene = new THREE.Scene();
  const env = { sunDir: new THREE.Vector3(0.4, 0.8, 0.3).normalize(), sunColor: new THREE.Color(1, 0.95, 0.9), sunIntensity: 3, fogColor: new THREE.Color(0.6, 0.7, 0.8), skyColor: new THREE.Color(0.4, 0.5, 0.7), windDir: new THREE.Vector2(1, 0), windSpeed: 4, night: 0 };
  const game = {
    get state() { return sim.state; }, events, mode: 'play',
    engine: { scene, camera, cameraRig: rig, env, quality: { name: 'low' } },
    controller: { hover: { x: 40, y: 10, z: 260 }, selectedPower: null, isChannelling: () => false },
  };
  const av = createGodAvatar(game);
  assert.equal(typeof av.headPosition, 'function');
  assert.equal(typeof av.handPosition, 'function');
  place();
  for (let i = 0; i < 60; i++) av.update(1 / 30, 1 / 30);
  let info = av.info();
  assert.equal(info.ready, true);
  assert.equal(info.godId, 'athena');
  // FRAMED: the head is inside the default view, in its upper-left corner, and the figure keeps out of the middle
  assert.equal(info.framed, true);
  let h = av.headPosition(), hd = av.handPosition();
  assert.ok(Number.isFinite(h.x + h.y + h.z + hd.x + hd.y + hd.z));
  let hs = ndc(h), fs = ndc(info);
  assert.ok(hs.z < 1 && hs.x > -0.95 && hs.x < -0.3 && hs.y > 0.45 && hs.y < 0.82, `head on screen at ${hs.x.toFixed(2)}, ${hs.y.toFixed(2)}`);
  assert.ok(fs.y > -0.1 && fs.x < -0.3, `feet on the far side, left (${fs.x.toFixed(2)}, ${fs.y.toFixed(2)})`);
  assert.ok(info.scale > 0.12 && info.scale < 0.6, `stature ${info.scale} of full height over a town`);
  assert.ok(Math.abs((h.y - info.y) / (GOD_HEIGHT * info.scale) - 0.92) < 0.1, 'head-to-feet follows the stature');
  const toCam = Math.hypot(camera.position.x - rig.focus.x, camera.position.z - rig.focus.z);
  assert.ok(Math.hypot(info.x - camera.position.x, info.z - camera.position.z) > toCam, 'not between the camera and the focus');
  assert.ok(info.presence > 0.99 && info.seen > 0.9);
  // it has turned to face the focus
  for (let i = 0; i < 120; i++) av.update(1 / 30, 1 / 30);
  info = av.info();
  let face = Math.atan2(rig.focus.x - info.x, rig.focus.z - info.z);
  assert.ok(Math.abs(Math.atan2(Math.sin(face - info.heading), Math.cos(face - info.heading))) < 0.15, 'faces the focus');

  // a cast raises the casting hand, and the gesture stays inside the view
  const restY = av.handPosition().y, restScale = info.scale;
  let top = restY;
  events.emit('power:cast', { powerId: 'lightning', x: 40, y: 10, z: 260 });
  for (let i = 0; i < 12; i++) {
    av.update(1 / 30, 1 / 30);
    top = Math.max(top, av.handPosition().y);
    const p = ndc(av.handPosition());
    assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1, `the casting hand stays in view (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
  }
  assert.ok(top > restY + 60 * restScale, `the hand rose ${top - restY} m for the hurl`);
  for (let i = 0; i < 90; i++) av.update(1 / 30, 1 / 30);
  assert.ok(Math.abs(av.handPosition().y - restY) < 25 * restScale, 'and came home again');

  // armed: the hand reaches toward the hover point
  game.controller.selectedPower = 'rain';
  for (let i = 0; i < 60; i++) av.update(1 / 30, 1 / 30);
  const hp = av.handPosition(), sh = av.headPosition();
  const toHover = new THREE.Vector3(40 - sh.x, 0, 260 - sh.z).normalize(), reach = new THREE.Vector3(hp.x - sh.x, 0, hp.z - sh.z);
  assert.ok(reach.dot(toHover) > 60 * restScale, 'the casting hand is held out toward the hover point');
  game.controller.selectedPower = null;

  // the cursor over the figure thins it; away again, it returns
  const under = new THREE.Vector3(-0.6, 0.45, 0.5).unproject(camera).sub(camera.position).normalize();
  const t = (rig.focus.y - camera.position.y) / under.y;
  game.controller.hover = { x: camera.position.x + under.x * t, y: rig.focus.y, z: camera.position.z + under.z * t };
  for (let i = 0; i < 40; i++) av.update(1 / 30, 1 / 30);
  assert.ok(av.info().seen < 0.45, `thinned under the cursor (${av.info().seen})`);
  game.controller.hover = { x: 40, y: 10, z: 260 };
  for (let i = 0; i < 40; i++) av.update(1 / 30, 1 / 30);
  assert.ok(av.info().seen > 0.9);

  // zoomed far out the god reaches its full height, still framed in the corner
  rig.dist = 1500; place();
  for (let i = 0; i < 90; i++) av.update(1 / 30, 1 / 30);
  info = av.info(); h = av.headPosition(); hs = ndc(h);
  assert.ok(info.framed && info.scale > 0.97, `full height when zoomed out (${info.scale})`);
  assert.ok(hs.x > -0.95 && hs.x < -0.25 && hs.y > 0.45 && hs.y < 0.85, `head on screen at ${hs.x.toFixed(2)}, ${hs.y.toFixed(2)}`);
  // close to the ground the god leaves the view to the mortals
  rig.dist = 40; place();
  for (let i = 0; i < 90; i++) av.update(1 / 30, 1 / 30);
  assert.ok(av.info().seen < 0.05, 'gone when the camera is down among the mortals');

  // into the god's eyes: it rises to full height and steps back beyond the focus; out again, back to the corner
  rig.dist = 340; place();
  for (let i = 0; i < 90; i++) av.update(1 / 30, 1 / 30);
  rig.mode = 'godseye';
  for (let i = 0; i < 120; i++) av.update(1 / 30, 1 / 30);
  info = av.info();
  assert.ok(info.scale > 0.95 && Math.hypot(info.x - rig.focus.x, info.z - rig.focus.z) > 600, `god's-eye from full height, far back (${info.scale})`);
  rig.mode = 'divine';
  for (let i = 0; i < 150; i++) av.update(1 / 30, 1 / 30);
  info = av.info(); hs = ndc(av.headPosition());
  assert.ok(info.framed && info.scale < 0.6 && hs.x < -0.3 && hs.y > 0.45 && info.seen > 0.9, 'back in the corner');

  // a low camera that shows the horizon: full height, beyond the focus
  rig.dist = 900; rig.pitch = 0.3; place();
  for (let i = 0; i < 150; i++) av.update(1 / 30, 1 / 30);
  info = av.info();
  assert.equal(info.framed, false);
  assert.ok(info.scale > 0.97 && info.presence > 0.9);
  const beyond = Math.hypot(info.x - rig.focus.x, info.z - rig.focus.z);
  assert.ok(beyond > 650 && beyond < 2500, `stands ${beyond} m past the focus`);
  assert.ok(Math.hypot(info.x - camera.position.x, info.z - camera.position.z) > Math.hypot(camera.position.x - rig.focus.x, camera.position.z - rig.focus.z) + 400, 'on the far side of the focus');
  h = av.headPosition();
  assert.ok(h.y - info.y > GOD_HEIGHT * 0.86 && h.y - info.y < GOD_HEIGHT * 1.02, `head ${h.y - info.y} m above the feet`);
  rig.pitch = 0.72; rig.dist = 340; place();

  // presence states and events never throw or poison the uniforms
  sim.state.god.manifest = true;
  events.emit('god:levelup', { level: 2 });
  for (let i = 0; i < 30; i++) av.update(1 / 30, 1 / 30);
  sim.state.god.manifest = false; sim.state.god.form = { kind: 'animal', formId: 'eagle' };
  events.emit('form:changed', { form: sim.state.god.form });
  rig.mode = 'godseye';
  for (let i = 0; i < 30; i++) av.update(1 / 30, 1 / 30);
  rig.mode = 'divine'; sim.state.god.form = null;
  scene.traverse((o) => {
    const u = o.material && o.material.uniforms;
    if (u) for (const k in u) { const v = u[k].value; if (typeof v === 'number') assert.ok(Number.isFinite(v), k); else if (v && v.isVector3) assert.ok(Number.isFinite(v.x + v.y + v.z), k); }
  });

  // a far jump of the view: the god dissolves and gathers again in the corner of the new view
  rig.focus.x = -900; rig.focus.z = -700; rig.yaw = 2.4; place();
  for (let i = 0; i < 150; i++) av.update(1 / 30, 1 / 30);
  info = av.info(); hs = ndc(av.headPosition());
  assert.ok(info.framed && info.presence > 0.9 && hs.x > -0.95 && hs.x < -0.3 && hs.y > 0.45 && hs.y < 0.82, `gathered in the new view (${hs.x.toFixed(2)}, ${hs.y.toFixed(2)})`);
  assert.ok(Math.hypot(info.x, info.z) < 1536 + 640, 'still over the world or the sea about it');

  // another god takes the throne
  sim.newGame({ seed: 78, godId: 'hades', peopleId: 'pedioi' });
  events.emit('state:replaced', {});
  for (let i = 0; i < 40; i++) av.update(1 / 30, 1 / 30);
  assert.equal(av.info().godId, 'hades');
  av.gesture('death');
  for (let i = 0; i < 20; i++) av.update(1 / 30, 1 / 30);
  assert.ok(Number.isFinite(av.handPosition().y));
});
