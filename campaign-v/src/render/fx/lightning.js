// FX · lightning bolts. Each bolt is a set of camera-facing ribbons (main channel + branches) with an HDR core and a
// soft glow; the bloom pass does the rest. A strike plays in real time: a dim stepped LEADER races down, the RETURN
// STROKE blazes along the whole channel, a few RE-STRIKES flicker, then the channel fades. Bolts are pooled; when the
// pool is exhausted the oldest bolt is recycled, so a "storm of a hundred bolts" costs a fixed amount.
import * as THREE from 'three';
import { buildBolt, createBoltData, BOLT_MAX_POINTS } from './boltpath.js';
import { rnd, rr, GLSL_OUTPUT, premultiplied } from './common.js';

const POOL = 28;

const VERT = /* glsl */`
attribute vec3 aTan;
attribute vec4 aMisc; // side (±1), relative width, t along the channel, kind (0 main · 1 branch)
uniform float uWidth;
uniform float uPixel;  // world metres per pixel at 1 m
varying float vX;
varying float vT;
varying float vKind;
varying float vCore;
varying float vDim;
void main() {
  vec3 toCam = cameraPosition - position;
  float dist = length(toCam);
  vec3 side = cross(aTan, toCam);
  float sl = length(side);
  side = sl > 1e-5 ? side / sl : vec3(1.0, 0.0, 0.0);
  float want = aMisc.y * uWidth;                    // half-width of the glow in metres
  float minW = dist * uPixel * 2.2;                 // never thinner than ~2 px each side
  float w = max(want, minW);
  vX = aMisc.x;
  vT = aMisc.z;
  vKind = aMisc.w;
  // the white-hot core stays a few pixels wide however close the bolt passes (a fixed share of the glow made a bolt
  // seen from the city height a thick white hose)
  vCore = clamp(dist * uPixel * 1.6 / w, 0.05, 0.6);
  vDim = clamp(want / minW, 0.3, 1.0);              // sub-pixel twigs carry less light
  gl_Position = projectionMatrix * viewMatrix * vec4(position + side * (aMisc.x * w), 1.0);
}
`;
const FRAG = /* glsl */`
uniform float uReveal;
uniform float uMain;
uniform float uBranch;
uniform vec3 uCore;
uniform vec3 uGlow;
varying float vX;
varying float vT;
varying float vKind;
varying float vCore;
varying float vDim;
void main() {
  if (vT > uReveal) discard;
  float x = abs(vX);
  float I = mix(uMain, uBranch, vKind) * vDim;
  float core = 1.0 - smoothstep(vCore * 0.45, vCore, x);
  // a steep halo: with a gentle falloff the HDR glow saturated across the whole ribbon and the channel read as a flat band
  float glow = pow(max(1.0 - x, 0.0), 4.0);
  float tip = uReveal < 0.999 ? smoothstep(uReveal - 0.05, uReveal, vT) * 3.0 : 0.0;   // the leader's burning head
  vec3 c = (uCore * core + uGlow * glow) * I * (1.0 + tip);
  if (max(c.r, max(c.g, c.b)) < 0.004) discard;
  gl_FragColor = vec4(c, 0.0);
  ${GLSL_OUTPUT}
}
`;

/** Colour styles: [core rgb, glow rgb] in linear HDR. */
const STYLES = [
  [[26, 30, 42], [1.5, 2.3, 5.2]],     // 0 heaven's fire: white-blue
  [[30, 26, 44], [3.0, 1.6, 6.0]],     // 1 judgement: white-violet
  [[44, 16, 9], [5.5, 0.7, 0.35]],     // 2 the tearing light of the world's end: red-white
  [[34, 30, 18], [5.0, 3.2, 0.8]],     // 3 golden (blessing bolts, level-up)
];

/**
 * @param parent THREE.Group
 * @param onStrike (bolt) => void — called once per bolt when the return stroke lands (flash, sparks, scorch …)
 */
export function createLightning(parent, onStrike) {
  const group = new THREE.Group();
  group.name = 'fx-lightning';
  parent.add(group);
  const data = createBoltData();
  const bolts = [];
  const uPixel = { value: 0.001 };
  let reduce = false;

  function make() {
    const nV = BOLT_MAX_POINTS * 2;
    const pos = new Float32Array(nV * 3), tan = new Float32Array(nV * 3), misc = new Float32Array(nV * 4);
    const idx = new Uint16Array(BOLT_MAX_POINTS * 6);
    const geo = new THREE.BufferGeometry();
    const aPos = new THREE.BufferAttribute(pos, 3), aTan = new THREE.BufferAttribute(tan, 3), aMisc = new THREE.BufferAttribute(misc, 4), aIdx = new THREE.BufferAttribute(idx, 1);
    for (const a of [aPos, aTan, aMisc, aIdx]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', aPos); geo.setAttribute('aTan', aTan); geo.setAttribute('aMisc', aMisc); geo.setIndex(aIdx);
    const u = {
      uWidth: { value: 1 }, uPixel, uReveal: { value: 0 }, uMain: { value: 0 }, uBranch: { value: 0 },
      uCore: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() },
    };
    const mat = premultiplied(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, side: THREE.DoubleSide }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 34; mesh.visible = false;
    group.add(mesh);
    return {
      mesh, geo, mat, u, pos, tan, misc, idx, aPos, aTan, aMisc, aIdx,
      active: false, t: 0, tLeader: 0.1, tEnd: 0.6, re: new Float32Array(5), nRe: 0, struck: false,
      big: false, style: 0, silent: false, cosmetic: false, natural: false, sx: 0, sy: 0, sz: 0, x: 0, y: 0, z: 0, power: 1, main: 0,
      // a point two thirds of the way down the main channel — where forks of a forked bolt split off
      fx: 0, fy: 0, fz: 0,
    };
  }
  for (let i = 0; i < POOL; i++) bolts.push(make());

  function fill(b) {
    const { pts, t, width, kind, strands, nStrands } = data;
    let v = 0, ii = 0;
    for (let s = 0; s < nStrands; s++) {
      const first = strands[s * 2], cnt = strands[s * 2 + 1];
      for (let k = 0; k < cnt; k++) {
        const i = first + k, a = (k > 0 ? i - 1 : i) * 3, c = (k < cnt - 1 ? i + 1 : i) * 3;
        let tx = pts[c] - pts[a], ty = pts[c + 1] - pts[a + 1], tz = pts[c + 2] - pts[a + 2];
        const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
        for (let sd = -1; sd <= 1; sd += 2) {
          b.pos[v * 3] = pts[i * 3]; b.pos[v * 3 + 1] = pts[i * 3 + 1]; b.pos[v * 3 + 2] = pts[i * 3 + 2];
          b.tan[v * 3] = tx; b.tan[v * 3 + 1] = ty; b.tan[v * 3 + 2] = tz;
          b.misc[v * 4] = sd; b.misc[v * 4 + 1] = width[i]; b.misc[v * 4 + 2] = t[i]; b.misc[v * 4 + 3] = kind[i];
          v++;
        }
        if (k < cnt - 1) { const q = v - 2; b.idx[ii++] = q; b.idx[ii++] = q + 1; b.idx[ii++] = q + 2; b.idx[ii++] = q + 1; b.idx[ii++] = q + 3; b.idx[ii++] = q + 2; }
      }
    }
    b.aPos.needsUpdate = b.aTan.needsUpdate = b.aMisc.needsUpdate = b.aIdx.needsUpdate = true;
    b.geo.setDrawRange(0, ii);
  }

  const api = {
    group, bolts,
    /**
     * Throw a bolt from S to E.
     * @param o {big?: boolean, style?: 0|1|2|3, width?: number (m, glow half-width), power?: 0..1, silent?: boolean (no impact callback),
     *           cosmetic?: boolean (impact without screen flash / shake), natural?: boolean (weather's bolt: leaves no mark), quick?: boolean}
     * @returns the bolt (its fx/fy/fz is a fork point on the main channel)
     */
    strike(sx, sy, sz, ex, ey, ez, o) {
      if (!(sx === sx && sy === sy && sz === sz && ex === ex && ey === ey && ez === ez)) return null;
      let b = null, oldest = null;
      for (const c of bolts) { if (!c.active) { b = c; break; } if (!oldest || c.t > oldest.t) oldest = c; }
      if (!b) b = oldest;
      const big = !!(o && o.big);
      buildBolt(data, sx, sy, sz, ex, ey, ez, { big }, rnd);
      fill(b);
      const fi = Math.floor((big ? 128 : 64) * rr(0.45, 0.7)) * 3;
      b.fx = data.pts[fi]; b.fy = data.pts[fi + 1]; b.fz = data.pts[fi + 2];
      b.active = true; b.t = 0; b.struck = false; b.big = big; b.style = (o && o.style) || 0; b.silent = !!(o && o.silent); b.cosmetic = !!(o && o.cosmetic); b.natural = !!(o && o.natural);
      b.power = o && o.power !== undefined ? o.power : 1;
      b.sx = sx; b.sy = sy; b.sz = sz; b.x = ex; b.y = ey; b.z = ez;
      b.tLeader = (o && o.quick) ? 0.03 : big ? rr(0.16, 0.22) : rr(0.07, 0.12);
      b.nRe = reduce ? 0 : big ? 4 : 1 + Math.floor(rnd() * 3);
      let rt = b.tLeader;
      for (let i = 0; i < b.nRe; i++) { rt += rr(0.05, big ? 0.14 : 0.1); b.re[i] = rt; }
      b.tEnd = rt + (big ? 0.75 : 0.32) + (reduce ? 0.25 : 0);
      const st = STYLES[b.style] || STYLES[0];
      b.u.uCore.value.set(st[0][0], st[0][1], st[0][2]);
      b.u.uGlow.value.set(st[1][0], st[1][1], st[1][2]);
      // glow half-width: the bloom pass spreads the halo, so the ribbon itself stays slim; at 15 m a big bolt seen from
      // the city height was a flat white band thirty metres wide instead of a jagged channel
      b.u.uWidth.value = (o && o.width) || (big ? 7.5 : 2.8) * Math.max(0.6, Math.min(2.5, data.length / 600));
      b.u.uReveal.value = 0; b.u.uMain.value = 0; b.u.uBranch.value = 0;
      b.mesh.visible = true;
      return b;
    },
    /** Advance all bolts. camera: PerspectiveCamera, viewH: drawing-buffer height in px. */
    update(rdt, camera, viewH, reduceFlashing) {
      reduce = !!reduceFlashing;
      uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(200, viewH);
      for (let i = 0; i < bolts.length; i++) {
        const b = bolts[i];
        if (!b.active) continue;
        b.t += rdt;
        const t = b.t;
        if (t >= b.tEnd) { b.active = false; b.mesh.visible = false; b.main = 0; continue; }
        let main, branch, reveal;
        if (t < b.tLeader) {
          reveal = Math.pow(t / b.tLeader, 0.8);
          main = branch = 0.16 + 0.1 * rnd();
        } else {
          reveal = 1;
          const dt = t - b.tLeader;
          if (reduce) { main = Math.exp(-dt / 0.22) * 0.75; branch = main * 0.5; }
          else {
            main = Math.exp(-dt / 0.06);
            for (let k = 0; k < b.nRe; k++) if (t >= b.re[k]) main += (0.9 - k * 0.12) * Math.exp(-(t - b.re[k]) / 0.045);
            main = Math.min(1.25, main) + 0.1 * Math.max(0, 1 - dt / (b.tEnd - b.tLeader));
            branch = Math.exp(-dt / 0.05) * 0.85 + 0.03;
          }
          if (!b.struck) { b.struck = true; if (!b.silent && onStrike) onStrike(b); }
        }
        b.main = main * b.power;
        b.u.uReveal.value = reveal;
        b.u.uMain.value = main * b.power;
        b.u.uBranch.value = branch * b.power;
      }
    },
    /** Drop every bolt at once (state replaced). */
    clear() { for (const b of bolts) { b.active = false; b.mesh.visible = false; b.main = 0; } },
    /** One material for shader pre-warming. */
    material() { return bolts[0].mat; },
    dispose() { for (const b of bolts) { b.geo.dispose(); b.mat.dispose(); } group.removeFromParent(); },
  };
  return api;
}
