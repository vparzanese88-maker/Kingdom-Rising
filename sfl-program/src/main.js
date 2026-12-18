// SFL Program: main loop, modes (title, briefing, walking, sitting at the desk), rendering.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { S, tick, save, load, hasSave, reset, changed, news, milestone, money, dateStr, earn, spend, toast } from './state.js';
import { CARGO, HOURS_PER_SEC, DEST } from './data.js';
import { cargoCost } from './rocket.js';
import { buildCenter, floorAt } from './center.js';
import { buildLaunchSite } from './launch.js';
import { buildMoon } from './moon.js';
import { buildDesk, objective } from './desk.js';
import { pose } from './people.js';
import * as A from './audio.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const center = buildCenter(renderer);
const site = buildLaunchSite(renderer);
const moon = buildMoon(renderer);
site.moonInfo = () => moon.descentInfo;
center.setMoonImage(moon.texImage);

const cam = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 300);
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(center.scene, cam);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.5, 0.82);
composer.addPass(renderPass); composer.addPass(bloom); composer.addPass(new OutputPass());
const feedRT = new THREE.WebGLRenderTarget(768, 432);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });

/* ---------------- Player ---------------- */
const player = { x: 0, z: 16, y: floorAt(0, 16) + 1.65, yaw: 0, pitch: 0, bob: 0 };
const START = { x: 0, z: 16 };
const keys = {};
let mode = 'title';           // title | brief | walk | sitting | desk | standing
let locked = false;

const ps = center.playerStation;
const SEAT = { pos: new THREE.Vector3(ps.x, ps.floor + 1.2, ps.z + 1.05), look: new THREE.Vector3(ps.x, ps.floor + 1.12, ps.z - 0.3) };
const CHAIR = new THREE.Vector3(ps.x, ps.floor, ps.z + 1.15);

canvas.addEventListener('click', () => { A.initAudio(); if (mode === 'walk' && !locked) canvas.requestPointerLock?.(); });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; });
addEventListener('mousemove', (e) => {
  if (!locked || mode !== 'walk') return;
  if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
  player.yaw -= e.movementX * 0.0022; player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * 0.0022, -1.4, 1.4);
});
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (mode === 'brief' && (e.code === 'Space' || e.code === 'Enter')) { nextLine(); e.preventDefault(); }
  if (mode === 'walk' && e.code === 'KeyE') interact();
  if (mode === 'desk') {
    if (e.code === 'Escape') { if (moon.placing) moon.cancelPlacing(); else standUp(); }
    if (e.code === 'KeyR') moon.rotatePlacing();
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

function movePlayer(dt) {
  const sp = (keys.ShiftLeft ? 5.5 : 3.2) * dt;
  let fx = 0, fz = 0;
  if (keys.KeyW || keys.ArrowUp) fz -= 1; if (keys.KeyS || keys.ArrowDown) fz += 1;
  if (keys.KeyA || keys.ArrowLeft) fx -= 1; if (keys.KeyD || keys.ArrowRight) fx += 1;
  const len = Math.hypot(fx, fz);
  if (len) {
    fx /= len; fz /= len;
    const c = Math.cos(player.yaw), s = Math.sin(player.yaw);
    player.x += (fx * c + fz * s) * sp; player.z += (-fx * s + fz * c) * sp;
    player.bob += dt * (keys.ShiftLeft ? 11 : 8);
  }
  const R = 0.32;
  for (const [x0, x1, z0, z1] of center.colliders) {
    if (player.x > x0 - R && player.x < x1 + R && player.z > z0 - R && player.z < z1 + R) {
      const dl = player.x - (x0 - R), dr = (x1 + R) - player.x, dn = player.z - (z0 - R), df = (z1 + R) - player.z;
      const m = Math.min(dl, dr, dn, df);
      if (m === dl) player.x = x0 - R; else if (m === dr) player.x = x1 + R; else if (m === dn) player.z = z0 - R; else player.z = z1 + R;
    }
  }
  const fy = floorAt(player.x, player.z) + 1.65 + (len ? Math.sin(player.bob) * 0.03 : 0);
  player.y += (fy - player.y) * Math.min(1, dt * 10);
}
function applyWalkCam() {
  cam.position.set(player.x, player.y, player.z);
  cam.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
}

/* ---------------- Director and briefing ---------------- */
const dir = center.director;
const DIR = { walkTo: null, face: null, act: 'stand' };
const LINES = [
  { t: 'Welcome to Mission Control. I\'m Director James Whitfield. We\'re glad you said yes.' },
  { t: 'Congress has funded the Search for Life program. SFL for short. Our question is simple to ask and very hard to answer: are we alone?' },
  { t: 'Before we search Mars and beyond, we need a foothold. A permanent base on the Moon that can make its own air, water and rocket fuel.', act: 'point' },
  { t: 'You will design our rockets. Every kilogram counts. The rocket equation is merciless, so check your delta-v before you fly.' },
  { t: 'Start with a mapping satellite in lunar orbit. We need to see the terrain, where the sunlight falls, and where the water ice is hiding.', act: 'point' },
  { t: 'Then send robots, solar power and habitats, and have the robots build the base before anyone goes to live there.' },
  { t: 'Every success brings in sponsors and money. Every failure costs us. Spend it wisely.' },
  { t: 'Your station is in the third row, marked with a green light. Take a seat and log in. Good luck.', act: 'point2' },
];
let line = -1, lineTimer = 0, briefT = 0;
function startBrief() {
  mode = 'brief'; briefT = 0; line = -1;
  player.x = START.x; player.z = START.z; player.y = floorAt(0, START.z) + 1.65; player.yaw = 0; player.pitch = -0.05;
  dir.position.set(0, floorAt(0, 8), 8); DIR.walkTo = new THREE.Vector3(0.2, 0, 13.4);
  $('#hud').hidden = false; $('#objective').hidden = true; $('#topStats').hidden = true; $('#skipBrief').hidden = false; $('#cross').hidden = true;
}
function nextLine() {
  if (mode !== 'brief' || DIR.walkTo) return;
  line++;
  if (line >= LINES.length) return endBrief();
  const L = LINES[line];
  DIR.act = L.act || 'talk';
  $('#subs').hidden = false; $('#subsWho').textContent = 'DIRECTOR WHITFIELD'; $('#subsText').textContent = L.t;
  lineTimer = 0;
  const my = line;
  A.say(L.t, () => { if (line === my && mode === 'brief') setTimeout(() => { if (line === my) nextLine(); }, 450); });
}
function endBrief() {
  A.stopSpeech();
  S.briefed = true; save();
  $('#subs').hidden = true; $('#skipBrief').hidden = true;
  DIR.walkTo = new THREE.Vector3(0, 0, -13); DIR.act = 'stand';
  toWalk();
  toast2('Find your station: third row, green light. Click to look around, WASD to walk.');
}
$('#skipBrief').onclick = () => endBrief();
$('#subs').style.pointerEvents = 'auto';
$('#subs').onclick = () => nextLine();

function updateDirector(dt) {
  if (DIR.walkTo) {
    const dx = DIR.walkTo.x - dir.position.x, dz = DIR.walkTo.z - dir.position.z, d = Math.hypot(dx, dz);
    if (d < 0.15) { DIR.walkTo = null; if (mode !== 'brief') DIR.face = Math.PI; else { DIR.face = Math.atan2(player.x - dir.position.x, player.z - dir.position.z); setTimeout(nextLine, 250); } }
    else {
      const sp = Math.min(d, 1.4 * dt);
      dir.position.x += dx / d * sp; dir.position.z += dz / d * sp;
      dir.rotation.y = Math.atan2(dx, dz);
      pose(dir, 'walk', dt);
    }
  } else {
    let face = DIR.face ?? 0;
    if (mode === 'brief') face = (DIR.act === 'point' || DIR.act === 'point2') && lineTimer > 0.6 && lineTimer < 4 ? (DIR.act === 'point' ? Math.PI : Math.atan2(ps.x - dir.position.x, ps.z - dir.position.z)) : Math.atan2(player.x - dir.position.x, player.z - dir.position.z);
    let df = face - dir.rotation.y; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2;
    dir.rotation.y += df * Math.min(1, dt * 4);
    const act = mode === 'brief' ? ((DIR.act === 'point' || DIR.act === 'point2') && lineTimer > 0.6 && lineTimer < 4 ? 'point' : 'talk') : (center.cheer > 0 ? 'cheer' : DIR.act === 'talk' ? 'talk' : 'stand');
    pose(dir, act, dt, { talk: 0.8 });
  }
  dir.position.y += (floorAt(dir.position.x, dir.position.z) - dir.position.y) * Math.min(1, dt * 8);
}

/* ---------------- Interaction, sitting ---------------- */
let anim = null;
function interact() {
  const dChair = Math.hypot(player.x - CHAIR.x, player.z - CHAIR.z);
  if (dChair < 1.9) return sitDown();
  const dDir = Math.hypot(player.x - dir.position.x, player.z - dir.position.z);
  if (dDir < 2.6 && !DIR.walkTo) {
    const o = objective(moon); DIR.act = 'talk';
    toast2('Director Whitfield: "' + o + '"');
    A.say(o, () => { DIR.act = 'stand'; });
  }
}
function sitDown() {
  mode = 'sitting'; document.exitPointerLock?.();
  const q0 = cam.quaternion.clone(), p0 = cam.position.clone();
  const m = new THREE.Matrix4().lookAt(SEAT.pos, SEAT.look, new THREE.Vector3(0, 1, 0));
  const q1 = new THREE.Quaternion().setFromRotationMatrix(m);
  anim = { t: 0, dur: 1.1, p0, q0, p1: SEAT.pos.clone(), q1, done: () => { mode = 'desk'; $('#hud').hidden = true; $('#desk').classList.add('show'); desk.open(); A.click(); } };
  ps.chair.rotation.y = 0;
}
function standUp() {
  $('#desk').classList.remove('show'); moon.cancelPlacing();
  mode = 'standing';
  player.x = ps.x; player.z = ps.z + 2.0; player.yaw = 0; player.pitch = -0.1; player.y = floorAt(player.x, player.z) + 1.65;
  const p1 = new THREE.Vector3(player.x, player.y, player.z);
  const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));
  anim = { t: 0, dur: 0.9, p0: cam.position.clone(), q0: cam.quaternion.clone(), p1, q1, done: () => toWalk() };
  // restore the seat camera immediately so the transition starts from the chair
  cam.position.copy(SEAT.pos); cam.lookAt(SEAT.look); anim.p0.copy(cam.position); anim.q0.copy(cam.quaternion);
}
function toWalk() {
  mode = 'walk';
  $('#hud').hidden = false; $('#objective').hidden = false; $('#topStats').hidden = false; $('#cross').hidden = false;
}
const toast2 = (t) => toast(t);

/* ---------------- Flights ---------------- */
function onLaunch(design, a) {
  spend(a.cost.total);
  S.launches++;
  site.setDesign(design);   // the flight flies exactly what is on the builder now
  const f = site.startFlight({
    daysPerSec: 1,
    onEvent: flightEvent, onEnd: flightEnd,
    onSound: (s) => { if (s === 'boom') A.boom(mode === 'desk' && desk.tab === 'launch' ? 1 : 0.4); if (s === 'sep') A.beep(520, 0.2, 0.06); },
  });
  f.cost = a; f.refund = a.refund;
  S.flight = f;
  news('Launch! ' + (DEST[design.dest].short) + ' mission lifting off from LC-39. Cost ' + money(a.cost.total) + '.');
  save();
}
function cheer(sec = 4) { center.cheer = sec; A.cheer(sec); }
function flightEvent(ev) {
  const f = site.flight; if (!f) return;
  if (ev === 'liftoff') cheer(3);
  if (ev === 'orbit') { milestone('orbit'); cheer(3); }
  if (ev === 'loi') {
    for (const k of ['mapper', 'relay']) if (f.d.cargo[k]) { S.orbit[k] += f.d.cargo[k]; }
    if (f.d.cargo.mapper) { milestone('mapper'); news('First images from the Lunar Mapper! Moon Ops is open: pick a base site.', 'good'); }
    if (f.d.cargo.relay) news('Lunar Relay satellite on station. Robots at the pole can now be commanded.', 'good');
    cheer(4); changed(); save();
  }
  if (ev === 'descent') moon.descend((ok) => f.landed(ok), f.landerOK);
  if (ev === 'boosterLanded') { S.boosterLandings++; earn(f.refund); milestone('landing'); news('Booster landed at LZ-1! Recovered hardware worth ' + money(f.refund) + '.', 'good'); cheer(3); save(); }
  if (ev === 'boosterLost') news('The booster was lost on landing.', 'bad');
}
function flightEnd(f) {
  if (f.ok) {
    if (f.d.dest === 'surf') {
      const got = [];
      for (const k in f.d.cargo) {
        if (CARGO[k].dest !== 'surf' || !f.d.cargo[k]) continue;
        if (k === 'rover') S.moon.rovers = (S.moon.rovers || 0) + f.d.cargo[k];
        else S.moon.cargo[k] = (S.moon.cargo[k] || 0) + f.d.cargo[k];
        got.push(f.d.cargo[k] + ' × ' + CARGO[k].name);
      }
      milestone('touchdown');
      f.summary = got.length ? 'Delivered: ' + got.join(', ') + '. Open Moon Ops to put it to work.' : 'The lander is down safely.';
      cheer(5);
    } else if (f.d.dest === 'llo') f.summary = 'Satellites in lunar orbit: ' + (S.orbit.mapper + S.orbit.relay) + '.';
    else f.summary = 'Good data from the test flight.';
  } else {
    S.fails++; S.rep = Math.max(0, S.rep - 6);
    let t = 'Reputation fell by 6.';
    if (f.d.insure) { const c = cargoCost(f.d.cargo); earn(c); t += ' Insurance paid out ' + money(c) + ' for the cargo.'; }
    f.summary = t;
    news('Mission failed. ' + t, 'bad');
  }
  changed(); save();
}
function onFlightClosed() { site.endFlight(); S.flight = null; changed(); save(); }

/* ---------------- Desk ---------------- */
const desk = buildDesk({ site, moon, center, onStand: standUp, onLaunch, onFlightClosed });
const viewEl = $('#view');
const ndcOf = (e) => new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
let bDrag = null;
viewEl.addEventListener('contextmenu', (e) => e.preventDefault());
viewEl.addEventListener('pointerdown', (e) => {
  if (e.target !== viewEl) return;
  A.initAudio();
  if (desk.tab === 'moon') moon.onDown(e, ndcOf(e));
  else if (desk.tab === 'build') { bDrag = { x: e.clientX, y: e.clientY }; site.orbit.drag = true; }
});
addEventListener('pointermove', (e) => {
  if (mode !== 'desk') return;
  if (desk.tab === 'moon') moon.onMove(e, ndcOf(e));
  if (bDrag) { site.orbit.yaw -= (e.clientX - bDrag.x) * 0.006; site.orbit.pitch = THREE.MathUtils.clamp(site.orbit.pitch + (e.clientY - bDrag.y) * 0.004, -0.1, 1.3); bDrag.x = e.clientX; bDrag.y = e.clientY; }
});
addEventListener('pointerup', (e) => {
  if (mode !== 'desk') return;
  if (bDrag) { bDrag = null; site.orbit.drag = false; }
  if (desk.tab === 'moon' && moon.pointer.down) {
    const r = moon.onUp(e, ndcOf(e));
    if (r?.site) { moon.selected = r.site; A.click(); }
    if (r?.error) toast2(r.error);
    if (r?.placed) { A.beep(980, 0.1, 0.06); toast2(CARGO[r.placed].name + ' marked out. Robots are on their way.'); }
  }
});
viewEl.addEventListener('wheel', (e) => {
  if (desk.tab === 'moon') moon.onWheel(e);
  else if (desk.tab === 'build') { const h = site.rocket?.userData.height || 60; site.orbit.dist = THREE.MathUtils.clamp((site.orbit.dist || h * 1.9 + 30) * (1 + Math.sign(e.deltaY) * 0.1), 20, 900); }
}, { passive: true });

/* ---------------- Title ---------------- */
if (hasSave()) $('#bCont').hidden = false;
$('#optVoice').onchange = (e) => A.setSpeech(e.target.checked);
$('#bNew').onclick = () => {
  A.initAudio();
  if (hasSave() && !confirm('Start over? Your saved program will be replaced.')) return;
  reset(); S.started = true; save();
  $('#title').hidden = true; startBrief();
};
$('#bCont').onclick = () => {
  A.initAudio(); load(); S.started = true;
  $('#title').hidden = true;
  if (!S.briefed) return startBrief();
  dir.position.set(0, 0, -13); DIR.face = Math.PI;
  player.x = ps.x + 1.5; player.z = ps.z + 2.6; player.yaw = 0.4; player.y = floorAt(player.x, player.z) + 1.65;
  toWalk();
};

/* ---------------- Loop ---------------- */
const clock = new THREE.Clock();
let T = 0, crewCheck = 0, feedFlip = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta()); T += dt;
  const f = site.flight;
  const viewing = mode === 'desk' ? desk.tab : 'room';

  // Game clock rate
  let hps = HOURS_PER_SEC;
  if (f && ['count', 'ascent', 's2'].includes(f.phase)) hps = f.warp / 3600;
  else if (f && ['coast', 'transfer'].includes(f.phase)) hps = 24;
  else if (f && f.phase === 'descent') hps = 0.02;
  if (mode === 'title' || mode === 'brief') hps = 0;
  tick(dt * hps / HOURS_PER_SEC);
  const dh = dt * hps;

  // Mode updates
  if (mode === 'walk') { movePlayer(dt); applyWalkCam(); }
  else if (mode === 'brief') {
    briefT += dt; lineTimer += dt;
    const head = dir.position.clone().add(new THREE.Vector3(0, 1.62, 0));
    cam.position.set(player.x, player.y, player.z);
    const m = new THREE.Matrix4().lookAt(cam.position, head, new THREE.Vector3(0, 1, 0));
    cam.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(m), Math.min(1, dt * 3));
  } else if (mode === 'title') {
    const a = T * 0.04;
    cam.position.set(Math.sin(a) * 14, 7 + Math.sin(a * 0.7), 13 + Math.cos(a) * 2.5);
    cam.lookAt(0, 4, -18);
  } else if (anim) {
    anim.t += dt; const k = Math.min(1, anim.t / anim.dur), e = k * k * (3 - 2 * k);
    cam.position.lerpVectors(anim.p0, anim.p1, e); cam.quaternion.slerpQuaternions(anim.q0, anim.q1, e);
    if (k >= 1) { const d = anim.done; anim = null; d(); }
  }
  updateDirector(dt);

  // Worlds
  if (mode !== 'desk' || viewing === 'program') center.update(dt, T, mode === 'walk' ? player : null);
  if (f || viewing === 'build' || viewing === 'launch') site.update(dt, innerWidth / innerHeight, innerHeight);
  moon.inputActive = mode === 'desk' && viewing === 'moon';
  if (S.site || viewing === 'moon' || (f && f.phase === 'descent')) moon.update(dt, dh, innerWidth / innerHeight);
  if (mode === 'desk') desk.refresh();

  // Crew-ready check
  crewCheck += dt;
  if (crewCheck > 1 && S.site) { crewCheck = 0; if (!S.milestones.crew && moon.checklist().every((c) => c.ok)) { milestone('crew'); cheer(6); } }

  // Sound
  A.setRoom(mode !== 'title' && mode !== 'desk', dt);
  let lvl = 0;
  if (f) {
    if (f.phase === 'count' && f.t > -3) lvl = 0.6;
    else if (f.phase === 'ascent') lvl = 1 - Math.min(0.85, f.alt / 50000);
    else if (f.phase === 's2') lvl = 0.12;
    if (f.booster && f.booster.lb && !f.booster.done) lvl = Math.max(lvl, 0.6);
  }
  const watching = mode === 'desk' && (viewing === 'launch' || viewing === 'build');
  A.setRocket(watching ? lvl : lvl * 0.25, watching ? 0 : 0.85, dt);

  // HUD
  if (mode === 'walk' || mode === 'brief') {
    $('#objText').textContent = objective(moon);
    $('#topStats').innerHTML = dateStr(S.hours) + '<br>' + money(S.money);
    $('#lockHint').hidden = mode !== 'walk' || locked;
    const near = mode === 'walk' && Math.hypot(player.x - CHAIR.x, player.z - CHAIR.z) < 1.9;
    const nearDir = mode === 'walk' && !near && Math.hypot(player.x - dir.position.x, player.z - dir.position.z) < 2.6;
    $('#prompt').hidden = !(near || nearDir);
    $('#prompt').textContent = near ? 'Press E to sit at your station' : 'Press E to talk to Director Whitfield';
  }

  // Live feed of the launch on the big screen
  if (f && mode !== 'desk' && (feedFlip = (feedFlip + 1) % 2) === 0) {
    site.update(0, 16 / 9, 432);
    renderer.setRenderTarget(feedRT); renderer.render(site.scene, site.camera); renderer.setRenderTarget(null);
    center.setCenterFeed(feedRT.texture);
  } else if (!f) center.setCenterFeed(null);

  // Render
  let scene = center.scene, camera = cam, strength = 0.55;
  if (mode === 'desk') {
    if (viewing === 'build' || viewing === 'launch') { scene = site.scene; camera = site.camera; strength = 0.35; }
    if (viewing === 'moon' || (viewing === 'launch' && f && (f.phase === 'descent' || moon.descending))) { scene = moon.scene; camera = moon.camera; strength = 0.3; }
    if (viewing === 'program') { scene = center.scene; camera = cam; }
  }
  renderPass.scene = scene; renderPass.camera = camera; bloom.strength = strength;
  composer.render();
}
frame();
setTimeout(() => { $('#fade').style.opacity = 0; }, 300);
window.__sfl = { S, site, moon, center, desk, player, get mode() { return mode; }, sitNow() { anim = null; mode = 'desk'; cam.position.copy(SEAT.pos); cam.lookAt(SEAT.look); $('#hud').hidden = true; $('#desk').classList.add('show'); desk.open(); } };
