// Launch complex at the Cape and the flight itself: countdown, liftoff, max-Q, staging,
// booster return and landing, fairing separation, orbit, trans-lunar injection.
import * as THREE from 'three';
import { G0, DEST, CARGO } from './data.js';
import { buildRocket, makePlume, analyze } from './rocket.js';
import { Particles } from './fx.js';
import { noiseTex, canvasTex, rng } from './tex.js';

const LZ = new THREE.Vector3(-420, 0, 1500);   // landing zone, south-west of the pad
const MOUNT = 8;                                // launch mount height (m)

export function buildLaunchSite(renderer) {
  const scene = new THREE.Scene();
  const r = rng(39);

  // ---------- Sky ----------
  const skyU = { alt: { value: 0 }, sunDir: { value: new THREE.Vector3(0.6, 0.35, -0.4).normalize() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform float alt; uniform vec3 sunDir; varying vec3 vD;
      void main(){
        float k = smoothstep(0.0, 60000.0, alt);
        float y = vD.y;
        vec3 zen = mix(vec3(0.16,0.36,0.78), vec3(0.0,0.0,0.01), k);
        vec3 hor = mix(vec3(0.72,0.82,0.94), vec3(0.18,0.32,0.62), k);
        float hb = mix(0.0, -0.12 - k*0.1, k);
        vec3 c = mix(hor, zen, smoothstep(hb, 0.5, y));
        c = mix(c, vec3(0.05,0.07,0.1) * (1.0-k), smoothstep(hb, hb - 0.15, y));
        float s = max(dot(vD, sunDir), 0.0);
        c += vec3(1.0,0.9,0.7) * (pow(s, 600.0) * 4.0 + pow(s, 12.0) * 0.25 * (1.0-k*0.7));
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);
  // stars, faded in with altitude
  const starG = new THREE.BufferGeometry(); const sp = [];
  for (let i = 0; i < 2500; i++) { const v = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize().multiplyScalar(5e5); sp.push(v.x, v.y, v.z); }
  starG.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const starM = new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
  const stars = new THREE.Points(starG, starM); stars.frustumCulled = false; scene.add(stars);

  // Reflections from a sky-coloured environment
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envS = new THREE.Scene(); const envSky = sky.clone(); envSky.scale.setScalar(100); envS.add(envSky);
  scene.environment = pmrem.fromScene(envS, 0.04).texture;

  const sun = new THREE.DirectionalLight(0xfff2de, 3.2);
  sun.position.copy(skyU.sunDir.value).multiplyScalar(400); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 1200 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbcd6ff, 0x4a5530, 1.1); scene.add(hemi);

  // ---------- Ground ----------
  const grassT = noiseTex(256, '#5f6b3c', 40, 11, 900); grassT.repeat.set(400, 400);
  const land = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.MeshStandardMaterial({ color: 0xa7b08a, map: grassT, roughness: 1 }));
  land.rotation.x = -Math.PI / 2; land.position.set(-30000 + 2200, 0, 0); land.receiveShadow = true; scene.add(land);
  const farLand = new THREE.Mesh(new THREE.PlaneGeometry(1.2e6, 1.2e6), new THREE.MeshStandardMaterial({ color: 0x4e5a35, roughness: 1 }));
  farLand.rotation.x = -Math.PI / 2; farLand.position.set(-6e5 + 2200, -3, 0); scene.add(farLand);
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(1.2e6, 1.2e6), new THREE.MeshStandardMaterial({ color: 0x0f3550, roughness: 0.12, metalness: 0.1 }));
  ocean.rotation.x = -Math.PI / 2; ocean.position.set(6e5 + 2200, -0.5, 0); scene.add(ocean);
  const beach = new THREE.Mesh(new THREE.PlaneGeometry(80, 60000), new THREE.MeshStandardMaterial({ color: 0xd9c79c, roughness: 1 }));
  beach.rotation.x = -Math.PI / 2; beach.position.set(2200, 0.05, 0); scene.add(beach);

  const concreteT = noiseTex(256, '#9b9b96', 22, 5, 300); concreteT.repeat.set(10, 10);
  const concrete = new THREE.MeshStandardMaterial({ color: 0xd8d6cf, map: concreteT, roughness: 0.9 });
  const pad = new THREE.Mesh(new THREE.CircleGeometry(110, 48), concrete); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.06; pad.receiveShadow = true; scene.add(pad);
  const road = (x, z, w, l, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshStandardMaterial({ color: 0x55534e, roughness: 0.95 })); m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, 0.04, z); m.receiveShadow = true; scene.add(m); };
  road(-1500, 0, 40, 2900, Math.PI / 2); road(-210, 750, 14, 1500, 0.27);

  // Flame trench and launch mount
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.9 });
  const steelM = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.5, metalness: 0.7 });
  const redM = new THREE.MeshStandardMaterial({ color: 0x9c2f22, roughness: 0.7, metalness: 0.3 });
  const trench = new THREE.Mesh(new THREE.BoxGeometry(14, 0.3, 120), dark); trench.position.set(0, 0.1, 40); scene.add(trench);
  const mount = new THREE.Group(); scene.add(mount);
  for (const [x, z] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) { const c = new THREE.Mesh(new THREE.BoxGeometry(2.5, MOUNT, 2.5), concrete); c.position.set(x, MOUNT / 2, z); c.castShadow = true; mount.add(c); }
  const table = new THREE.Mesh(new THREE.BoxGeometry(16, 1.2, 16), steelM); table.position.y = MOUNT - 0.6; table.castShadow = true; mount.add(table);

  // Lattice tower (rebuilt to suit each rocket)
  const tower = new THREE.Group(); scene.add(tower);
  const buildTower = (h, R) => {
    tower.clear();
    const x0 = -(R + 7);
    const W = 8, lvl = 6, levels = Math.ceil(h / lvl);
    const beam = new THREE.BoxGeometry(0.5, lvl, 0.5), cross = new THREE.BoxGeometry(0.25, Math.hypot(W, lvl), 0.25), flat = new THREE.BoxGeometry(W, 0.35, 0.35);
    const inst = (geo, n) => { const m = new THREE.InstancedMesh(geo, redM, n); m.castShadow = true; tower.add(m); return m; };
    const posts = inst(beam, levels * 4), xs = inst(cross, levels * 4), fl = inst(flat, levels * 4);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
    let a = 0, b = 0, c = 0;
    for (let i = 0; i < levels; i++) {
      const y = i * lvl + lvl / 2;
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { P.set(x0 + dx * W / 2, y + MOUNT, dz * W / 2); M.compose(P, Q.identity(), S1); posts.setMatrixAt(a++, M); }
      const ang = Math.atan2(W, lvl) * (i % 2 ? 1 : -1);
      for (const [rx, ry, px, pz] of [[0, 0, 0, -1], [0, 0, 0, 1], [0, Math.PI / 2, -1, 0], [0, Math.PI / 2, 1, 0]]) {
        Q.setFromEuler(new THREE.Euler(0, ry, ang)); P.set(x0 + px * W / 2, y + MOUNT, pz * W / 2); M.compose(P, Q, S1); xs.setMatrixAt(b++, M);
        Q.setFromEuler(new THREE.Euler(0, ry, 0)); P.set(x0 + px * W / 2, i * lvl + MOUNT, pz * W / 2); M.compose(P, Q, S1); fl.setMatrixAt(c++, M);
      }
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(W + 1, 1, W + 1), redM); top.position.set(x0, levels * lvl + MOUNT, 0); tower.add(top);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(R + 5, 2.6, 2.4), new THREE.MeshStandardMaterial({ color: 0xcfd3d8, roughness: 0.5, metalness: 0.4 }));
    arm.position.set(x0 + (R + 5) / 2 + W / 2 - 1, MOUNT + h * 0.82, 0); arm.castShadow = true; tower.add(arm);
    tower.userData.arm = arm;
  };
  // Lightning masts with wires
  const mastM = new THREE.MeshStandardMaterial({ color: 0xc8c8c8, roughness: 0.6, metalness: 0.5 });
  const masts = [[-70, -70], [70, -70], [-70, 70], [70, 70]].map(([x, z]) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.2, 140, 8), mastM); m.position.set(x, 70, z); m.castShadow = true; scene.add(m); return new THREE.Vector3(x, 140, z); });
  const wireM = new THREE.LineBasicMaterial({ color: 0x333333 });
  for (let i = 0; i < 4; i++) {
    const a = masts[i], b = masts[(i + 1) % 4]; const pts = [];
    for (let k = 0; k <= 16; k++) { const t = k / 16; pts.push(new THREE.Vector3().lerpVectors(a, b, t).add(new THREE.Vector3(0, -Math.sin(t * Math.PI) * 18, 0))); }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireM));
  }
  // Water tower
  const wt = new THREE.Group(); wt.position.set(-150, 0, -110); scene.add(wt);
  const tank = new THREE.Mesh(new THREE.SphereGeometry(11, 24, 16), new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.5 })); tank.position.y = 58; tank.castShadow = true; wt.add(tank);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const l = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 52, 6), mastM); l.position.set(Math.cos(a) * 8, 26, Math.sin(a) * 8); wt.add(l); }
  // Big assembly building and a few buildings
  const vabT = canvasTex(512, 512, (g) => { g.fillStyle = '#d9d9d2'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#c6c6be'; for (let x = 0; x < 512; x += 16) g.fillRect(x, 0, 2, 512); for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#fff' : '#b22234'; g.fillRect(40, 60 + i * 10, 150, 10); } g.fillStyle = '#3c3b6e'; g.fillRect(40, 60, 64, 70); g.fillStyle = '#1b3f8b'; g.font = 'bold 90px Arial'; g.fillText('SFL', 280, 150); });
  const vab = new THREE.Mesh(new THREE.BoxGeometry(220, 160, 160), new THREE.MeshStandardMaterial({ map: vabT, roughness: 0.8 })); vab.position.set(-3200, 80, -900); vab.castShadow = true; scene.add(vab);
  for (let i = 0; i < 8; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(30 + r() * 60, 8 + r() * 20, 30 + r() * 50), new THREE.MeshStandardMaterial({ color: 0xbcbcb4, roughness: 0.9 })); b.position.set(-2600 + r() * 1400, b.geometry.parameters.height / 2, -400 + r() * 1300); scene.add(b); }
  // Landing zone
  const lzT = canvasTex(512, 512, (g) => { g.fillStyle = '#b9b7b0'; g.fillRect(0, 0, 512, 512); g.strokeStyle = '#f2f2f2'; g.lineWidth = 18; g.beginPath(); g.arc(256, 256, 200, 0, 7); g.stroke(); g.lineWidth = 30; g.beginPath(); g.moveTo(140, 140); g.lineTo(372, 372); g.moveTo(372, 140); g.lineTo(140, 372); g.stroke(); });
  const lz = new THREE.Mesh(new THREE.CircleGeometry(45, 40), new THREE.MeshStandardMaterial({ map: lzT, roughness: 0.9 })); lz.rotation.x = -Math.PI / 2; lz.position.copy(LZ).setY(0.07); lz.receiveShadow = true; scene.add(lz);
  // Clouds
  const cloudT = canvasTex(128, 128, (g) => { for (let i = 0; i < 18; i++) { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30); gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.save(); g.translate(30 + Math.random() * 68, 40 + Math.random() * 48); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill(); g.restore(); } });
  for (let i = 0; i < 70; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudT, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
    const a = r() * Math.PI * 2, d = 3000 + r() * 40000; s.position.set(Math.cos(a) * d, 1800 + r() * 2500, Math.sin(a) * d); s.scale.set(2500 + r() * 3000, 900 + r() * 700, 1); scene.add(s);
  }

  const smoke = new Particles(scene, 2400, false);
  const fire = new Particles(scene, 900, true);

  // ---------- Rocket on the pad ----------
  let rocket = null, design = null, an = null;
  const placeRocket = (d) => {
    if (rocket) scene.remove(rocket);
    design = JSON.parse(JSON.stringify(d)); an = analyze(design);
    rocket = buildRocket(design);
    const u = rocket.userData;
    rocket.position.set(0, MOUNT + u.eng1.userData.len, 0);
    scene.add(rocket);
    buildTower(u.height + 6, u.R);
    return rocket;
  };

  // ---------- Cameras ----------
  const cam = new THREE.PerspectiveCamera(40, 1, 0.5, 2e6);
  const orbit = { yaw: 0.9, pitch: 0.12, dist: 0 };
  let flight = null;

  const site = {
    scene, camera: cam, LZ, smoke, fire,
    get rocket() { return rocket; },
    get flight() { return flight; },
    setDesign(d) { if (!flight) placeRocket(d); },
    orbit,
    startFlight(opts) { flight = new Flight(site, design, an, opts); return flight; },
    endFlight() { flight?.resolve(); flight = null; if (design) placeRocket(design); },
    update(dt, aspect, viewH) {
      cam.aspect = aspect; cam.updateProjectionMatrix();
      const pp = Math.max(1, viewH) / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
      smoke.setScale(pp); fire.setScale(pp);
      if (flight) flight.update(dt);
      else if (rocket) {
        // Builder preview: slow orbit around the rocket on the pad
        const h = rocket.userData.height;
        if (!orbit.drag) orbit.yaw += dt * 0.08;
        const dist = orbit.dist || h * 1.9 + 30;
        const tgt = new THREE.Vector3(0, MOUNT + h * 0.45, 0);
        cam.fov = 40;
        cam.position.set(Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * dist, tgt.y + Math.sin(orbit.pitch) * dist, Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * dist);
        cam.lookAt(tgt);
      }
      const alt = Math.max(0, cam.position.y);
      skyU.alt.value = alt; starM.opacity = THREE.MathUtils.smoothstep(alt, 20000, 70000);
      sky.position.copy(cam.position); sky.scale.setScalar(1e5); stars.position.copy(cam.position);
      hemi.intensity = 1.1 * (1 - 0.6 * THREE.MathUtils.smoothstep(alt, 10000, 80000));
      const focus = flight ? flight.focus : new THREE.Vector3();
      sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(skyU.sunDir.value, 500);
      smoke.update(dt * (flight ? flight.warp : 1)); fire.update(dt * (flight ? flight.warp : 1));
    },
  };
  return site;
}

/* ================= The flight ================= */
export const fmtT = (t) => {
  const s = Math.floor(Math.abs(t)), p2 = (n) => String(n).padStart(2, '0');
  const pre = t < 0 ? 'T−' : 'T+';
  if (s >= 86400) return pre + Math.floor(s / 86400) + 'd ' + p2(Math.floor(s / 3600) % 24) + ':' + p2(Math.floor(s / 60) % 60);
  if (s >= 3600) return pre + Math.floor(s / 3600) + ':' + p2(Math.floor(s / 60) % 60) + ':' + p2(s % 60);
  return pre + p2(Math.floor(s / 60)) + ':' + p2(s % 60);
};

class Flight {
  constructor(site, design, an, opts) {
    this.site = site; this.d = design; this.an = an; this.opts = opts;
    this.rocket = site.rocket; this.u = this.rocket.userData;
    this.t = -10; this.warp = 1; this.phase = 'count'; this.view = 'auto'; this.cam = 'pad';
    this.events = []; this.log('Final countdown. Go for launch.');
    this.focus = new THREE.Vector3();
    const s1 = an.s1, s2 = an.s2;
    const e1 = s1.engine;
    this.used1 = (s1.prop * (design.s1.reuse ? 0.89 : 1)) * 1000;
    this.mdot1 = (s1.n * e1.thrustSL * 1000) / (e1.ispSL * G0);
    this.mdot2 = (s2.n * s2.engine.thrustVac * 1000) / (s2.engine.ispVac * G0);
    this.tB2 = s2.prop * 1000 / this.mdot2;
    this.st = { x: 0, h: 0, vx: 0, vh: 0, m: s1.m0 * 1000, burned: 0 };
    this.maxQ = 0; this.maxQdone = false;
    this.alt = 0; this.vel = 0;
    // Fate of this flight, decided at the start
    const R = Math.random;
    this.fail = null;
    if (R() < an.pFail) {
      const which = R();
      this.fail = which < 0.55 ? { stage: 1, at: 25 + R() * 80 } : which < 0.85 || design.dest !== 'surf' ? { stage: 2, at: 0.2 + R() * 0.6 } : { stage: 3 };
    }
    if (opts.forceFail) this.fail = { stage: 1, at: 30 };
    this.boosterLands = design.s1.reuse && R() < an.pLand;
    this.landerOK = !(this.fail && this.fail.stage === 3);
    this.booster = null; this.s2 = null; this.fair = null;
    this.status = 'Countdown';
    this.plume1 = this.addPlume(this.u.s1, this.u.eng1, this.u.R, 1);
    this.plume2 = null;
    this.shake = 0;
  }
  log(text) { this.events.unshift({ t: this.t, text }); if (this.events.length > 30) this.events.pop(); }
  addPlume(group, eng, R, kind) {
    const len = R * (kind === 1 ? 9 : 6);
    const p = makePlume(R * 0.75, len); p.position.y = -eng.userData.len; group.add(p); p.visible = false; return p;
  }
  setWarp(w) { this.warp = w; }

  update(dtReal) {
    const site = this.site;
    let dt = dtReal * this.warp;
    if (this.phase === 'coast' || this.phase === 'transfer') { this.updateTransfer(dtReal); this.camera(dtReal); return; }
    if (this.phase === 'descent') { const di = this.site.moonInfo?.(); if (di) { this.alt = di.alt || 0; this.vel = di.v || 0; } this.t += dtReal; }
    if (this.phase === 'done' || this.phase === 'failed' || this.phase === 'descent') {
      if (this.booster && !this.booster.done) this.updateBooster(dt);
      if (this.fair) for (const f of this.fair) { f.m.position.addScaledVector(f.v, dt); f.m.rotation.z += f.w * dt; }
      this.camera(dtReal); return;
    }
    const steps = Math.max(1, Math.ceil(dt / 0.05));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this.step(h);
    this.camera(dtReal);
    void site;
  }

  step(dt) {
    const prevT = this.t;
    this.t += dt;
    const t = this.t, u = this.u, st = this.st, site = this.site;
    if (t < 0) {
      if (prevT < -3 && t >= -3) { this.plume1.visible = true; this.log('Engine ignition sequence start.'); this.opts.onSound?.('ignite'); }
      if (t > -3) this.steam(dt, 0.5);
      this.status = 'Countdown ' + fmtT(t);
      return;
    }
    if (this.phase === 'count') { this.phase = 'ascent'; this.log('LIFTOFF! The ' + (this.d.dest === 'leo' ? 'test flight' : 'mission') + ' has cleared the tower.'); this.opts.onEvent?.('liftoff'); }

    if (this.phase === 'ascent') {
      const e = this.an.s1.engine;
      const k = Math.min(1, st.h / 30000);
      const thrust = this.an.s1.n * (e.thrustSL + (e.thrustVac - e.thrustSL) * k) * 1000;
      const isp = e.ispSL + (e.ispVac - e.ispSL) * k;
      const mdot = thrust / (isp * G0);
      const v = Math.hypot(st.vx, st.vh);
      // pitch: vertical, a small kick at 10 s, then follow the velocity (gravity turn)
      let ang; // from vertical
      if (t < 10) ang = 0; else if (t < 20) ang = (t - 10) / 10 * 0.07; else ang = Math.max(Math.atan2(st.vx, st.vh), 0.07 + (t - 20) * 0.0016);
      ang = Math.min(ang, 1.25);
      const a = thrust / st.m;
      st.vx += Math.sin(ang) * a * dt; st.vh += (Math.cos(ang) * a - 9.81) * dt;
      st.x += st.vx * dt; st.h = Math.max(0, st.h + st.vh * dt);
      st.m -= mdot * dt; st.burned += mdot * dt;
      st.ang = ang;
      const rho = 1.225 * Math.exp(-st.h / 8500), q = 0.5 * rho * v * v;
      if (q > this.maxQ) this.maxQ = q; else if (!this.maxQdone && this.maxQ > 10000 && st.h > 5000) { this.maxQdone = true; this.log('Max-Q: peak aerodynamic pressure, ' + (this.maxQ / 1000).toFixed(0) + ' kPa.'); }
      this.alt = st.h; this.vel = v;
      this.rocket.position.set(st.x, MOUNT + u.eng1.userData.len + st.h, 0);
      this.rocket.rotation.z = -ang;
      this.plume1.visible = true;
      const thin = 1 + Math.min(4, st.h / 12000);
      this.plume1.scale.set(thin, 1 + Math.min(2.5, st.h / 20000), thin);
      if (t < 12) this.steam(dt, 1);
      if (st.h < 30000) this.trail(dt, this.rocket.position, -ang, u.R);
      this.status = 'Ascent ' + fmtT(t);
      if (this.fail && this.fail.stage === 1 && t > this.fail.at) return this.explode(this.rocket.position.clone(), 'Anomaly! Stage 1 engine failure. Vehicle lost.');
      if (st.burned >= this.used1) this.separate();
    } else if (this.phase === 's2') {
      this.updateS2(dt);
    }
    if (this.booster) this.updateBooster(dt);
    if (this.fair) for (const f of this.fair) { f.m.position.addScaledVector(f.v, dt); f.m.rotation.z += f.w * dt; f.v.y -= 9.81 * dt; }
    void site;
  }

  separate() {
    const u = this.u, st = this.st;
    this.log('MECO: main engine cut-off. Stage separation confirmed.');
    this.opts.onSound?.('sep');
    // Booster
    const world = new THREE.Vector3(); u.s1.getWorldPosition(world);
    const bq = this.rocket.quaternion.clone();
    this.rocket.remove(u.s1); this.site.scene.add(u.s1); u.s1.position.copy(world); u.s1.quaternion.copy(bq);
    this.plume1.visible = false;
    this.booster = { g: u.s1, t: 0, x0: st.x, h0: st.h, vx: st.vx, vh: st.vh, landed: false, land: this.d.s1.reuse };
    // Upper stage continues
    this.s2t = 0; this.phase = 's2';
    this.sepX = st.x; this.sepH = st.h; this.sepV = Math.hypot(st.vx, st.vh);
    const s2w = new THREE.Vector3(); u.s2.getWorldPosition(s2w);
    this.plume2 = this.addPlume(u.s2, u.eng2, u.R * 0.7, 2); this.plume2.position.y = 2.2 - u.eng2.userData.len;
    this.s2x = st.x; this.s2h = st.h;
    if (this.d.s1.reuse) this.log('Booster flipping for boostback burn. Heading home to Landing Zone 1.');
  }

  updateS2(dt) {
    this.s2t += dt;
    const u = this.u, an = this.an, p = Math.min(1, this.s2t / this.tB2);
    if (this.s2t > 3 && !this.plume2.visible && p < 1) { this.plume2.visible = true; this.log('Second stage engine ignition.'); }
    const m0 = an.s2.m0 * 1000, mNow = m0 - this.mdot2 * Math.min(this.s2t, this.tB2);
    const dvNow = an.s2.isp * G0 * Math.log(m0 / mNow);
    const vOrb = 7800;
    // telemetry: speed builds with the rocket equation, altitude settles into a 200 km parking orbit
    const leoShare = Math.min(1, (vOrb - this.sepV) / Math.max(1, an.s2.dv));
    this.vel = this.sepV + Math.min(dvNow, an.s2.dv * leoShare);
    const pp = Math.min(1, dvNow / Math.max(1, an.s2.dv * leoShare));
    this.alt = this.sepH + (200000 - this.sepH) * (1 - Math.pow(1 - pp, 2));
    this.s2x += this.vel * dt * 0.98;
    const ang = 1.25 + 0.3 * pp;
    this.rocket.position.set(this.s2x, this.alt, 0);
    this.rocket.rotation.z = -ang;
    if (this.plume2.visible) { const s = 1 + pp * 3; this.plume2.scale.set(s * 2, 1 + pp * 2, s * 2); }
    if (!this.fair && this.alt > 110000) {
      this.log('Fairing separation. Payload exposed to space.');
      const f = u.fairing, halves = f.userData.halves;
      this.fair = halves.map((hm, i) => {
        const w = new THREE.Vector3(); hm.getWorldPosition(w); const q = new THREE.Quaternion(); hm.getWorldQuaternion(q);
        f.remove(hm); this.site.scene.add(hm); hm.position.copy(w); hm.quaternion.copy(q);
        return { m: hm, v: new THREE.Vector3(this.vel * 0.98 * Math.sin(ang) - 20, 0, i ? 12 : -12), w: i ? 0.3 : -0.3 };
      });
    }
    if (this.fail && this.fail.stage === 2 && pp > this.fail.at) return this.explode(this.rocket.position.clone(), 'Anomaly! Second stage lost pressure and broke up. Payload lost.', true);
    this.status = 'Second stage ' + fmtT(this.t);
    if (pp >= 1 || this.s2t >= this.tB2) this.orbit();
  }

  orbit() {
    this.plume2.visible = false;
    this.log('SECO: orbit achieved, 200 km above Earth at 7.8 km/s.');
    this.opts.onEvent?.('orbit');
    if (this.d.dest === 'leo') { this.finish(true, 'Test flight complete: the stage is in a stable orbit.'); return; }
    this.phase = 'coast'; this.coastT = 0; this.transferP = 0;
    this.status = 'Parking orbit';
  }

  updateTransfer(dt) {
    // Game-time transfer to the Moon, shown on the trajectory display
    if (this.booster && !this.booster.done) this.updateBooster(dt * this.warp);
    if (this.phase === 'coast') {
      this.coastT += dt; this.t += dt * 600;
      this.status = 'Coasting in parking orbit';
      if (this.coastT > 4) { this.phase = 'transfer'; this.log('Trans-lunar injection burn: +3,150 m/s. Leaving Earth orbit for the Moon.'); this.opts.onEvent?.('tli'); }
      return;
    }
    const days = DEST[this.d.dest].days;
    this.transferP = Math.min(1, this.transferP + dt * (this.opts.daysPerSec || 1) / days);
    this.t += dt * (this.opts.daysPerSec || 1) * 86400;
    this.alt = 200000 + 384000000 * Math.min(1, this.transferP / 0.85); this.vel = 10900 - 9900 * Math.min(1, this.transferP / 0.6);
    this.status = 'Trans-lunar coast, day ' + (this.transferP * days).toFixed(1) + ' of ' + days;
    if (this.transferP > 0.2 && !this.midcourse) { this.midcourse = true; this.log('Mid-course correction burn: 4 m/s. Right on target.'); }
    if (this.transferP >= 1) {
      this.log('Lunar orbit insertion burn complete: 850 m/s. Captured by the Moon\'s gravity.');
      const sats = Object.keys(this.d.cargo).filter((k) => CARGO[k].dest === 'llo' && this.d.cargo[k]);
      if (sats.length) this.log('Satellites deployed: ' + sats.map((k) => this.d.cargo[k] + ' × ' + CARGO[k].name).join(', ') + '.');
      this.opts.onEvent?.('loi');
      if (this.d.dest === 'surf') { this.phase = 'descent'; this.status = 'Powered descent'; this.log('Lander separated. Powered descent to the surface.'); this.opts.onEvent?.('descent'); }
      else this.finish(true, 'In lunar orbit. Satellites are working.');
    }
  }

  landed(ok) {
    if (ok) this.finish(true, 'Touchdown! The lander is safe on the Moon.');
    else { this.log('Lander lost on descent: altimeter fault. It hit the surface at 40 m/s.'); this.finish(false, 'The lander crashed on the Moon.'); }
  }

  updateBooster(dt) {
    const b = this.booster; if (!b || b.done) return;
    b.t += dt;
    const g = b.g;
    if (!b.land) { // expendable: falls into the ocean
      b.vh -= 9.81 * dt; b.x0 += b.vx * dt; b.h0 += b.vh * dt;
      g.position.set(b.x0, b.h0, 0); g.rotation.z += dt * 0.2;
      if (b.h0 < 0) { b.done = true; this.site.scene.remove(g); }
      return;
    }
    const T = 330;                 // seconds from separation to the start of the landing burn
    const u = Math.min(1, b.t / T);
    const P0 = new THREE.Vector3(b.x0, b.h0, 0);
    const P1 = new THREE.Vector3(b.x0 + b.vx * 50, b.h0 + b.vh * 60, 0);
    const P2 = new THREE.Vector3(LZ.x + 2000, b.h0 * 1.2, LZ.z * 0.7);
    const P3 = new THREE.Vector3(LZ.x, 2500, LZ.z);
    const s = u, is = 1 - s;
    const pos = new THREE.Vector3().addScaledVector(P0, is * is * is).addScaledVector(P1, 3 * is * is * s).addScaledVector(P2, 3 * is * s * s).addScaledVector(P3, s * s * s);
    let burn = false;
    if (b.t < 10) { g.rotation.z += dt * 0.25; this.status2 = 'Booster flip'; }
    else if (b.t < 55) { burn = true; this.status2 = 'Boostback burn'; if (!b.bb) { b.bb = true; this.log('Boostback burn: reversing the booster toward the Cape.'); } g.rotation.z += (1.4 - g.rotation.z) * dt * 0.5; }
    else if (u < 0.72) { this.status2 = 'Coasting, grid fins deployed'; g.rotation.z += (0 - g.rotation.z) * dt * 0.08; for (const f of this.u.fins) f.rotation.z = -0.9; }
    else if (u < 0.82) { burn = true; this.status2 = 'Entry burn'; if (!b.eb) { b.eb = true; this.log('Entry burn: slowing the booster before it hits thick air.'); } g.rotation.z *= 0.95; }
    else this.status2 = 'Falling through the atmosphere';
    if (u >= 1) {
      // landing burn: last 2.5 km, decelerating to a gentle touchdown
      b.lt = (b.lt || 0) + dt;
      const k = Math.min(1, b.lt / 34);
      const hh = 2500 * Math.pow(1 - k, 2.2);
      pos.set(LZ.x, hh, LZ.z); burn = hh > 0.5;
      g.rotation.z *= 0.9;
      this.status2 = 'Landing burn';
      if (!b.lb) { b.lb = true; this.log('Landing burn start.'); }
      if (hh < 700 && !b.legs) { b.legs = true; this.log('Landing legs deployed.'); }
      if (hh < 120) this.dust(dt, LZ);
      if (k >= 1) {
        b.done = true;
        if (this.boosterLands) {
          this.log('The booster has landed! It will fly again.'); this.status2 = 'Landed at LZ-1';
          this.opts.onEvent?.('boosterLanded');
        } else {
          this.log('Booster landing failed: a leg collapsed and it tipped over.'); this.status2 = 'Lost on landing';
          this.boom(new THREE.Vector3(LZ.x, 15, LZ.z), 0.7); g.visible = false; this.opts.onEvent?.('boosterLost');
        }
        burn = false;
      }
    }
    if (b.legs) for (const l of this.u.legs) l.rotation.z += (-2.5 - l.rotation.z) * Math.min(1, dt * 3);
    g.position.copy(pos).add(new THREE.Vector3(0, this.u.eng1.userData.len, 0));
    this.plume1.visible = burn;
    if (burn) this.plume1.scale.set(1.4, 0.6, 1.4);
    if (!b.done) this.trail(dt * 0.4, g.position, g.rotation.z, this.u.R);
    b.pos = g.position;
  }

  steam(dt, k) {
    const sm = this.site.smoke;
    for (let i = 0; i < 25 * k * dt * 6; i++) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      sm.emit((Math.random() - 0.5) * 10, 2, 50 + Math.random() * 60 * dir * 0.2, (Math.random() - 0.5) * 30, 4 + Math.random() * 10, 30 + Math.random() * 40, { size: 12, grow: 22, life: 6 + Math.random() * 5, alpha: 0.6, drag: 0.4, color: [0.93, 0.93, 0.92] });
      sm.emit((Math.random() - 0.5) * 6, 2, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 70, 3 + Math.random() * 6, (Math.random() - 0.5) * 70, { size: 10, grow: 18, life: 5 + Math.random() * 4, alpha: 0.5, drag: 0.6, color: [0.9, 0.9, 0.9] });
    }
  }
  trail(dt, pos, rz, R) {
    const n = Math.ceil(dt * 30);
    for (let i = 0; i < n; i++) {
      const back = new THREE.Vector3(Math.sin(rz), -Math.cos(rz), 0).multiplyScalar(R * 6 + Math.random() * R * 6);
      this.site.smoke.emit(pos.x + back.x, pos.y + back.y, pos.z + (Math.random() - 0.5) * R, (Math.random() - 0.5) * 5, -5, (Math.random() - 0.5) * 5, { size: R * 2.5, grow: R * 2.2, life: 8, alpha: 0.35, drag: 0.1, color: [0.85, 0.85, 0.86] });
    }
  }
  dust(dt, at) {
    for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28; this.site.smoke.emit(at.x + Math.cos(a) * 5, 1, at.z + Math.sin(a) * 5, Math.cos(a) * 40, 3, Math.sin(a) * 40, { size: 6, grow: 10, life: 4, alpha: 0.4, drag: 0.8, color: [0.8, 0.8, 0.78] }); }
  }
  boom(at, scale = 1) {
    for (let i = 0; i < 200 * scale; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(30 + Math.random() * 90 * scale);
      this.site.fire.emit(at.x, at.y, at.z, v.x, v.y, v.z, { size: 14 * scale, grow: 30 * scale, life: 1.5 + Math.random() * 1.5, alpha: 0.9, drag: 1.5, color: [1, 0.55 + Math.random() * 0.3, 0.2] });
      this.site.smoke.emit(at.x, at.y, at.z, v.x * 0.6, v.y * 0.6, v.z * 0.6, { size: 18 * scale, grow: 26 * scale, life: 6 + Math.random() * 4, alpha: 0.6, drag: 0.8, color: [0.2, 0.2, 0.2] });
    }
    this.shake = 1.5;
    this.opts.onSound?.('boom');
  }
  explode(at, text, quiet) {
    this.log(text);
    this.boom(at, quiet ? 0.6 : 1.2);
    this.rocket.visible = false;
    this.finish(false, text);
  }
  // Settle a booster still in the air when the player leaves the flight
  resolve() {
    const b = this.booster;
    if (b && b.land && !b.done) { b.done = true; this.opts.onEvent?.(this.boosterLands ? 'boosterLanded' : 'boosterLost'); }
  }
  finish(ok, text) {
    this.phase = ok ? 'done' : 'failed';
    this.ok = ok; this.result = text;
    this.status = ok ? 'Mission success' : 'Mission failed';
    this.opts.onEnd?.(this);
  }

  // ---------- Cameras ----------
  pickCam() {
    if (this.view !== 'auto') return this.view;
    const t = this.t, b = this.booster;
    if (this.phase === 'failed') return this.lastCam || 'pad';
    if (t < 14) return 'pad';
    if (this.phase === 'ascent') return this.alt < 9000 ? 'track' : 'chase';
    if (b && b.land && !b.done) return b.t < 12 ? 'chase' : (b.lb ? 'lz' : 'booster');
    if (b && b.land && b.done && (this.realT - (b.doneT ??= this.realT)) < 8) return 'lz';
    return 's2';
  }
  camera(dt) {
    this.realT = (this.realT || 0) + dt;
    const cam = this.site.camera, which = this.pickCam(); this.lastCam = which;
    const rp = this.rocket.position, R = this.u.R;
    const s2pos = new THREE.Vector3(); this.u.s2.getWorldPosition(s2pos);
    let target = rp.clone(), fov = 40;
    if (which === 'pad') {
      cam.position.set(310, 22, 430);
      target.set(rp.x, Math.max(MOUNT + this.u.height * 0.4, rp.y + this.u.height * 0.3), 0);
      fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan((this.u.height * 1.6) / cam.position.distanceTo(target))), 6, 40);
    } else if (which === 'track') {
      cam.position.set(-1800, 6, 3600);
      target.copy(rp).add(new THREE.Vector3(0, this.u.height * 0.3, 0));
      fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan((this.u.height * 2.2 + rp.y * 0.05) / cam.position.distanceTo(target))), 1.5, 40);
    } else if (which === 'chase') {
      const base = this.phase === 'ascent' ? rp : s2pos;
      cam.position.copy(base).add(new THREE.Vector3(-R * 18, -R * 12, R * 30));
      target.copy(base);
      fov = 45;
    } else if (which === 'booster' && this.booster) {
      const bp = this.booster.g.position;
      cam.position.copy(bp).add(new THREE.Vector3(-R * 20, R * 6, R * 26));
      target.copy(bp); fov = 45;
    } else if (which === 'lz' && this.booster) {
      const bp = this.booster.g.position;
      cam.position.set(LZ.x - 260, 12, LZ.z + 380);
      target.copy(bp).add(new THREE.Vector3(0, this.u.L1 * 0.5, 0));
      fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan((this.u.L1 * 2 + bp.y * 0.6) / cam.position.distanceTo(target))), 3, 40);
    } else {
      cam.position.copy(s2pos).add(new THREE.Vector3(-R * 10, R * 4, R * 16));
      target.copy(s2pos).add(new THREE.Vector3(R * 2, 0, 0)); fov = 50;
    }
    if (this.shake > 0) { this.shake -= dt; cam.position.add(new THREE.Vector3((Math.random() - 0.5) * this.shake * 3, (Math.random() - 0.5) * this.shake * 3, 0)); }
    if (this.phase === 'ascent' && this.t < 20 && which === 'pad') { const s = 0.4 * Math.max(0, 1 - this.t / 20); cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; }
    cam.fov = fov; cam.updateProjectionMatrix();
    cam.lookAt(target);
    this.focus.copy(which === 'lz' || which === 'booster' ? (this.booster?.g.position || rp) : which === 's2' || which === 'chase' ? s2pos : rp);
    this.focus.y = 0;
  }
}
