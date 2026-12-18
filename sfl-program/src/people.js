// People built from simple shapes, with a pose system: sit/type, walk, stand, talk, cheer, point.
import * as THREE from 'three';

const cache = {};
function m(color, rough = 0.75, metal = 0) {
  const k = color + ':' + rough + ':' + metal;
  return cache[k] || (cache[k] = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
}
const G = {};
function geo(k, make) { return G[k] || (G[k] = make()); }

const SKINS = [0xf1c7a5, 0xe0ac87, 0xc68a62, 0x9c6644, 0x6e4630, 0xf6d2b8];
const HAIRS = [0x1d1410, 0x3b2516, 0x6b4426, 0xa77b48, 0xd9c08a, 0x8a8a8a, 0x101010];
const SHIRTS = [0xffffff, 0xdfe7f2, 0x8fb4d9, 0x2f4d73, 0xc8c2b4, 0x4d6b52, 0x6e2f3a, 0x30343b, 0xe9e4d4];
const PANTS = [0x23262c, 0x2f3846, 0x4a4036, 0x3a3a3a, 0x1c2230];

export function randomLook(rng = Math.random) {
  const pick = (a) => a[Math.floor(rng() * a.length)];
  return { skin: pick(SKINS), hair: pick(HAIRS), shirt: pick(SHIRTS), pants: pick(PANTS), long: rng() < 0.45, bald: rng() < 0.1, glasses: rng() < 0.3, headset: rng() < 0.7, tie: rng() < 0.25, h: 0.94 + rng() * 0.12 };
}

function limb(r1, r2, len, mat) {
  const pivot = new THREE.Group();
  const mesh = new THREE.Mesh(geo('limb' + r1 + r2 + len, () => {
    const g = new THREE.CapsuleGeometry((r1 + r2) / 2, len - (r1 + r2), 4, 10); g.translate(0, -len / 2, 0); return g;
  }), mat);
  mesh.castShadow = true;
  pivot.add(mesh);
  return pivot;
}

export function makePerson(look = randomLook()) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const skin = m(look.skin, 0.6), shirt = m(look.shirt, 0.85), pants = m(look.pants, 0.9), hair = m(look.hair, 0.9), shoe = m(0x141414, 0.5);

  const hips = new THREE.Group(); hips.position.y = 0.95; body.add(hips);
  const pelvis = new THREE.Mesh(geo('pelvis', () => new THREE.CapsuleGeometry(0.15, 0.12, 4, 10).rotateZ(Math.PI / 2)), pants);
  pelvis.castShadow = true; hips.add(pelvis);
  const spine = new THREE.Group(); spine.position.y = 0.05; hips.add(spine);
  const torso = new THREE.Mesh(geo('torso', () => { const g = new THREE.CapsuleGeometry(0.17, 0.36, 4, 12); g.scale(1.08, 1, 0.68); g.translate(0, 0.27, 0); return g; }), shirt);
  torso.castShadow = true; spine.add(torso);
  if (look.tie) {
    const tie = new THREE.Mesh(geo('tie', () => new THREE.BoxGeometry(0.06, 0.34, 0.02)), m(0x7a1d24, 0.6));
    tie.position.set(0, 0.36, 0.125); spine.add(tie);
  }
  const neck = new THREE.Mesh(geo('neck', () => new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8)), skin); neck.position.y = 0.6; spine.add(neck);
  const head = new THREE.Group(); head.position.y = 0.66; spine.add(head);
  const skull = new THREE.Mesh(geo('skull', () => { const g = new THREE.SphereGeometry(0.115, 18, 14); g.scale(0.92, 1.12, 1); g.translate(0, 0.11, 0); return g; }), skin);
  skull.castShadow = true; head.add(skull);
  const nose = new THREE.Mesh(geo('nose', () => new THREE.ConeGeometry(0.02, 0.05, 6).rotateX(Math.PI / 2)), skin); nose.position.set(0, 0.1, 0.11); head.add(nose);
  const eyeM = m(0x111111, 0.3);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(geo('eye', () => new THREE.SphereGeometry(0.014, 6, 6)), eyeM); e.position.set(s * 0.04, 0.13, 0.1); head.add(e); }
  if (!look.bald) {
    const cap = new THREE.Mesh(geo('hair', () => { const g = new THREE.SphereGeometry(0.123, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55); g.scale(0.95, 1.1, 1.05); g.translate(0, 0.125, -0.01); return g; }), hair);
    head.add(cap);
    if (look.long) {
      const back = new THREE.Mesh(geo('hairlong', () => { const g = new THREE.CapsuleGeometry(0.1, 0.16, 4, 10); g.scale(1.15, 1, 0.6); g.translate(0, 0.02, -0.07); return g; }), hair);
      head.add(back);
    }
  }
  if (look.glasses) {
    const gm = m(0x1a1a1a, 0.4, 0.5);
    const gl = new THREE.Mesh(geo('glasses', () => new THREE.TorusGeometry(0.025, 0.004, 4, 12)), gm);
    for (const s of [-1, 1]) { const g2 = gl.clone(); g2.position.set(s * 0.042, 0.13, 0.112); head.add(g2); }
  }
  if (look.headset) {
    const hm = m(0x202226, 0.5, 0.3);
    const band = new THREE.Mesh(geo('band', () => new THREE.TorusGeometry(0.125, 0.008, 4, 16, Math.PI)), hm); band.position.y = 0.12; head.add(band);
    const ear = new THREE.Mesh(geo('ear', () => new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10).rotateZ(Math.PI / 2)), hm); ear.position.set(-0.12, 0.11, 0); head.add(ear);
    const mic = new THREE.Mesh(geo('mic', () => new THREE.CylinderGeometry(0.004, 0.004, 0.13, 4).rotateX(Math.PI / 2.4)), hm); mic.position.set(-0.1, 0.06, 0.07); mic.rotation.y = 0.5; head.add(mic);
  }

  const arms = [], legs = [];
  for (const s of [-1, 1]) {
    const sh = limb(0.055, 0.05, 0.3, shirt); sh.position.set(s * 0.22, 0.5, 0); spine.add(sh);
    const fore = limb(0.045, 0.04, 0.27, shirt); fore.position.y = -0.3; sh.add(fore);
    const hand = new THREE.Mesh(geo('hand', () => new THREE.SphereGeometry(0.045, 8, 6).scale(0.8, 1.1, 0.6)), skin); hand.position.y = -0.29; fore.add(hand);
    arms.push({ sh, fore });
    const th = limb(0.08, 0.065, 0.45, pants); th.position.set(s * 0.1, -0.02, 0); hips.add(th);
    const sn = limb(0.06, 0.05, 0.45, pants); sn.position.y = -0.45; th.add(sn);
    const foot = new THREE.Mesh(geo('foot', () => new THREE.BoxGeometry(0.1, 0.07, 0.24).translate(0, -0.02, 0.05)), shoe); foot.position.y = -0.45; sn.add(foot);
    legs.push({ th, sn });
  }
  root.scale.setScalar(look.h);
  root.userData = { body, hips, spine, head, arms, legs, pose: 'stand', t: Math.random() * 10, speed: 1 + Math.random() * 0.4, look };
  return root;
}

// Apply a pose for this frame. phase: walk cycle; talk: 0..1 voice level
export function pose(p, kind, dt, extra = {}) {
  const u = p.userData; u.t += dt * u.speed;
  const t = u.t;
  const [L, R] = u.arms, [LL, RL] = u.legs;
  const reset = () => {
    u.hips.position.y = 0.95; u.hips.rotation.set(0, 0, 0); u.spine.rotation.set(0, 0, 0); u.head.rotation.set(0, 0, 0);
    for (const a of u.arms) { a.sh.rotation.set(0, 0, 0); a.fore.rotation.set(0, 0, 0); }
    for (const l of u.legs) { l.th.rotation.set(0, 0, 0); l.sn.rotation.set(0, 0, 0); }
  };
  reset();
  if (kind === 'sit' || kind === 'type' || kind === 'cheerSit') {
    u.hips.position.y = 0.52;
    for (const l of u.legs) { l.th.rotation.x = -1.5; l.sn.rotation.x = 1.45; }
    LL.th.rotation.z = 0.06; RL.th.rotation.z = -0.06;
    u.spine.rotation.x = 0.12;
    if (kind === 'type') {
      const look = Math.sin(t * 0.3) * 0.25 + (Math.sin(t * 0.07) > 0.8 ? 0.6 : 0);
      u.head.rotation.y = look; u.head.rotation.x = 0.1;
      for (const [i, a] of u.arms.entries()) {
        a.sh.rotation.x = -0.75; a.sh.rotation.z = i ? -0.12 : 0.12;
        a.fore.rotation.x = -0.9 + Math.max(0, Math.sin(t * 9 + i * 2)) * 0.12 * (Math.sin(t * 0.5) > -0.3 ? 1 : 0);
      }
    } else if (kind === 'cheerSit') {
      u.hips.position.y = 0.52 + Math.abs(Math.sin(t * 6)) * 0.05;
      for (const [i, a] of u.arms.entries()) { a.sh.rotation.x = -2.9; a.sh.rotation.z = (i ? -1 : 1) * 0.35; a.fore.rotation.x = -0.3 + Math.sin(t * 8 + i) * 0.2; }
    } else {
      for (const a of u.arms) { a.sh.rotation.x = -0.3; a.fore.rotation.x = -1.0; }
    }
  } else if (kind === 'walk') {
    const ph = (extra.phase ?? t * 4.2);
    const s = Math.sin(ph);
    LL.th.rotation.x = s * 0.5; RL.th.rotation.x = -s * 0.5;
    LL.sn.rotation.x = Math.max(0, -Math.cos(ph)) * 0.7; RL.sn.rotation.x = Math.max(0, Math.cos(ph)) * 0.7;
    L.sh.rotation.x = -s * 0.4; R.sh.rotation.x = s * 0.4;
    L.fore.rotation.x = -0.3; R.fore.rotation.x = -0.3;
    if (extra.carry) { R.sh.rotation.x = -0.5; R.fore.rotation.x = -1.2; }
    u.hips.position.y = 0.95 + Math.abs(Math.cos(ph)) * 0.03;
  } else if (kind === 'talk') {
    const v = extra.talk ?? 0.5;
    u.head.rotation.x = Math.sin(t * 2.3) * 0.05 * v; u.head.rotation.y = Math.sin(t * 0.9) * 0.15;
    R.sh.rotation.x = -0.5 - Math.sin(t * 2.1) * 0.25 * v; R.sh.rotation.z = -0.25; R.fore.rotation.x = -0.9 - Math.sin(t * 3) * 0.3 * v;
    L.sh.rotation.x = -0.15 - Math.max(0, Math.sin(t * 1.3)) * 0.4 * v; L.fore.rotation.x = -0.5;
    u.spine.rotation.y = Math.sin(t * 0.8) * 0.06;
  } else if (kind === 'point') {
    R.sh.rotation.x = -1.45; R.sh.rotation.z = -0.15; R.fore.rotation.x = -0.1;
    L.fore.rotation.x = -0.2;
  } else if (kind === 'cheer') {
    u.hips.position.y = 0.95 + Math.abs(Math.sin(t * 7)) * 0.08;
    for (const [i, a] of u.arms.entries()) { a.sh.rotation.x = -2.9; a.sh.rotation.z = (i ? -1 : 1) * 0.4; a.fore.rotation.x = Math.sin(t * 9 + i) * 0.25; }
  } else if (kind === 'clap') {
    for (const [i, a] of u.arms.entries()) { a.sh.rotation.x = -1.1; a.sh.rotation.z = (i ? 1 : -1) * (0.45 + Math.sin(t * 16) * 0.12); a.fore.rotation.x = -0.6; }
  } else {
    // idle stand: breathe, glance around
    u.spine.rotation.x = Math.sin(t * 1.5) * 0.01;
    u.head.rotation.y = Math.sin(t * 0.4) * 0.3;
    L.sh.rotation.z = 0.06; R.sh.rotation.z = -0.06; L.fore.rotation.x = -0.15; R.fore.rotation.x = -0.15;
  }
}
