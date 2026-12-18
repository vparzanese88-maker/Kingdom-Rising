// The god avatar keeps its head in view at every divine tilt: between the steep views (it stands in the corner of the
// frame) and the horizon views (full height beyond the focus) lies a band of mid tilts (pitch ≈ 0.3-0.48, the storm
// and lightning framings) where a god standing beyond the focus showed only its legs in the mist.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGodAvatar, GOD_HEIGHT } from '../../src/render/godAvatar.js';
import { heightAt } from '../../src/sim/world.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';

test('the god stays in view (head inside the frame) at mid tilts, fresh or sticky, in fair weather and in storm', () => {
  const events = new EventBus();
  const sim = new Simulation(events);
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const c = sim.state.civ.center;
  const rig = { mode: 'divine', focus: { x: c.x, y: 0, z: c.z }, yaw: 0.6, pitch: 0.72, dist: 340 };
  const place = () => {
    rig.focus.y = Math.max(heightAt(sim.state.world, rig.focus.x, rig.focus.z), 0);
    const cp = Math.cos(rig.pitch), f = rig.focus;
    camera.position.set(f.x + Math.sin(rig.yaw) * cp * rig.dist, f.y + Math.sin(rig.pitch) * rig.dist, f.z + Math.cos(rig.yaw) * cp * rig.dist);
    camera.lookAt(f.x, f.y, f.z); camera.updateMatrixWorld(true);
  };
  const env = { sunDir: new THREE.Vector3(0.4, 0.8, 0.3).normalize(), sunColor: new THREE.Color(1, 0.95, 0.9), sunIntensity: 3, fogColor: new THREE.Color(0.6, 0.7, 0.8), skyColor: new THREE.Color(0.4, 0.5, 0.7), windDir: new THREE.Vector2(1, 0), windSpeed: 4, night: 0, fog: 0, storm: 0 };
  const game = {
    get state() { return sim.state; }, events, mode: 'play',
    engine: { scene: new THREE.Scene(), camera, cameraRig: rig, env, quality: { name: 'low' } },
    controller: { hover: null, selectedPower: null, isChannelling: () => false },
  };
  const av = createGodAvatar(game);
  const look = (pitch, dist, fresh) => {
    rig.pitch = pitch; rig.dist = dist; place();
    if (fresh) events.emit('game:mode', {});          // a cut to this view (nothing carried over from the last pose)
    for (let i = 0; i < 150; i++) av.update(1 / 30, 1 / 30);
    const info = av.info(), h = av.headPosition();
    return { info, head: new THREE.Vector3(h.x, h.y, h.z).project(camera) };
  };
  const inView = (r, what) => {
    assert.ok(r.info.ready, 'sculpted');
    assert.ok(r.head.z < 1 && Math.abs(r.head.x) < 0.98 && r.head.y < 0.95 && r.head.y > -0.2, `${what}: head on screen (${r.head.x.toFixed(2)}, ${r.head.y.toFixed(2)})`);
    assert.ok(r.info.seen > 0.9, `${what}: seen ${r.info.seen}`);
  };
  look(0.72, 340, true);
  // the storm and lightning framings of the review (pitch 0.42, 170-200 m), and a mid tilt a little lower
  for (const [p, d] of [[0.42, 200], [0.42, 170], [0.38, 300], [0.45, 250]]) {
    inView(look(p, d, true), `cut to pitch ${p} dist ${d}`);
    inView(look(0.72, 340, false), 'back to the default');
    inView(look(p, d, false), `tilted to pitch ${p} dist ${d}`);
  }
  // storm weather does not hide it
  env.fog = 0.6; env.storm = 1;
  inView(look(0.42, 200, true), 'storm');
  env.fog = 0; env.storm = 0;
  // where the horizon has room for the whole god it still stands full height beyond the focus
  const r = look(0.3, 900, true);
  assert.equal(r.info.framed, false);
  assert.ok(r.info.scale > 0.97);
  inView(r, 'horizon view');
  const h = av.headPosition();
  assert.ok(h.y - r.info.y > GOD_HEIGHT * 0.86, 'full height');
  // down among the mortals the corner god still leaves the view to them
  assert.ok(look(0.32, 50, true).info.seen < 0.05, 'street level: gone');
});
