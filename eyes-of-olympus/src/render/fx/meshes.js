// FX · the handful of bespoke meshes that particles cannot fake: the tornado funnel, the great wave, the aegis dome,
// the rainbow, the gate of the underworld and volumetric cones of light. Each kind is pooled (acquire / release), all
// are procedural and shaded by small dedicated shaders.
import * as THREE from 'three';
import { mat as libMat } from '../util.js';
import { GLSL_NOISE, GLSL_OUTPUT, GLSL_FOG, FOG_PARS, premultiplied } from './common.js';

const pools = new Map();
/** Take a mesh object of `kind` from its pool, or build one. */
export function acquireMesh(F, kind) {
  let list = pools.get(kind);
  if (!list) { list = []; pools.set(kind, list); }
  let m = list.pop();
  if (!m) m = BUILDERS[kind](F);
  m.kind = kind;
  m.object.visible = true;
  if (!m.object.parent) F.root.add(m.object);
  return m;
}
export function releaseMesh(m) {
  if (!m) return;
  m.object.visible = false;
  pools.get(m.kind).push(m);
}
/** Free every pooled mesh (module disposal). */
export function disposeMeshes() {
  for (const list of pools.values()) for (const m of list) {
    m.object.removeFromParent();
    m.object.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.isShaderMaterial) o.material.dispose(); });
  }
  pools.clear();
}

const fxMaterial = (o) => premultiplied(new THREE.ShaderMaterial({ side: THREE.DoubleSide, ...o }));

// ───────────────────────────────────────────── cone of light ─────────────────────────────────────────────
function buildCone(F) {
  const geo = new THREE.CylinderGeometry(0.07, 1, 1, 48, 6, true);
  geo.translate(0, 0.5, 0);
  const u = { uColor: { value: new THREE.Vector3(1, 0.9, 0.6) }, uAlpha: { value: 1 }, uTime: F.ps.shared.uTime };
  const mesh = new THREE.Mesh(geo, fxMaterial({
    uniforms: u,
    vertexShader: /* glsl */`
      varying vec2 vUv; varying float vFace;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 n = mat3(modelMatrix) * normal;
        vFace = abs(dot(normalize(vec3(n.x, 0.0, n.z)), normalize(cameraPosition - wp.xyz)));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uAlpha; uniform float uTime;
      varying vec2 vUv; varying float vFace;
      ${GLSL_NOISE}
      void main() {
        float a = vUv.x * 6.2832;
        float rays = fxFbm(vec2(cos(a), sin(a)) * 3.0 + vec2(uTime * 0.05, vUv.y * 0.6 - uTime * 0.04));
        float fine = fxNoise(vec2(vUv.x * 90.0, uTime * 0.2));
        float I = pow(vFace, 1.5) * (0.3 + 0.9 * rays) * (0.8 + 0.2 * fine);
        I *= mix(0.55, 1.25, vUv.y) * smoothstep(0.0, 0.05, vUv.y) ;
        vec3 c = uColor * I * uAlpha;
        if (max(c.r, max(c.g, c.b)) < 0.003) discard;
        gl_FragColor = vec4(c, 0.0);
        ${GLSL_OUTPUT}
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 28;
  return {
    object: mesh, u,
    /** apex above (x, y + height, z), base radius r on the ground */
    set(x, y, z, r, height, cr, cg, cb, alpha) { mesh.position.set(x, y, z); mesh.scale.set(r, height, r); u.uColor.value.set(cr, cg, cb); u.uAlpha.value = alpha; },
  };
}

// ───────────────────────────────────────────── tornado funnel ─────────────────────────────────────────────
function buildFunnel(F) {
  const SEG = 30, RING = 34;
  const nv = (SEG + 1) * (RING + 1);
  const aH = new Float32Array(nv), aAng = new Float32Array(nv), pos = new Float32Array(nv * 3);
  const idx = [];
  for (let j = 0; j <= RING; j++) for (let i = 0; i <= SEG; i++) {
    const k = j * (SEG + 1) + i;
    aH[k] = j / RING; aAng[k] = (i / SEG) * Math.PI * 2;
    if (j < RING && i < SEG) { const a = k, b = k + 1, c = k + SEG + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aH', new THREE.BufferAttribute(aH, 1));
  geo.setAttribute('aAng', new THREE.BufferAttribute(aAng, 1));
  geo.setIndex(idx);
  const u = {
    ...F.fog.uniforms,
    uBase: { value: new THREE.Vector3() }, uHeight: { value: 240 }, uRadius: { value: 30 }, uLean: { value: new THREE.Vector2() },
    uTime: F.ps.shared.uTime, uLight: F.ps.shared.uLight, uSun: F.ps.shared.uSun, uAlpha: { value: 1 },
  };
  const mesh = new THREE.Mesh(geo, fxMaterial({
    uniforms: u,
    vertexShader: F.fog.vertex(/* glsl */`
      attribute float aH; attribute float aAng;
      uniform vec3 uBase; uniform float uHeight; uniform float uRadius; uniform vec2 uLean; uniform float uTime; uniform vec3 uSun;
      varying float vH; varying float vAng; varying float vFace; varying float vLit;
      ${FOG_PARS}
      void main() {
        float h = aH;
        float rad = uRadius * (0.16 + 0.5 * h + 1.9 * pow(h, 3.0));
        rad *= 1.0 + 0.10 * sin(h * 11.0 - uTime * 4.0 + aAng * 2.0) + 0.06 * sin(h * 23.0 + uTime * 6.0 - aAng * 3.0);
        vec2 c = uLean * (h * h) + vec2(sin(h * 3.6 + uTime * 1.1), cos(h * 2.9 + uTime * 0.8)) * uRadius * 0.9 * h * (1.0 - 0.3 * h);
        vec3 p = uBase + vec3(c.x + cos(aAng) * rad, h * uHeight, c.y + sin(aAng) * rad);
        vec3 n = normalize(vec3(cos(aAng), -0.3, sin(aAng)));
        vFace = abs(dot(n, normalize(cameraPosition - p)));
        vLit = 0.62 + 0.38 * dot(n, uSun);
        vH = h; vAng = aAng;
        vFog = eooFogTerm(p);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`),
    fragmentShader: /* glsl */`
      uniform float uTime; uniform vec3 uLight; uniform float uAlpha;
      varying float vH; varying float vAng; varying float vFace; varying float vLit; varying vec4 vFog;
      ${GLSL_NOISE}
      void main() {
        float a = vAng - uTime * (3.6 - 2.2 * vH) + vH * 5.0;
        vec2 q = vec2(cos(a), sin(a)) * 2.4 + vec2(vH * 2.0, vH * 7.0 - uTime * 1.3);
        float n = fxFbm(q);
        // torn streaks wound round the wall, not regular stripes
        float bands = fxFbm(vec2(cos(a), sin(a)) * 5.0 + vec2(0.0, vH * 26.0 - uTime * 2.2));
        float dens = (0.45 + 0.55 * n) * (0.8 + 0.2 * bands);
        float alpha = dens * pow(vFace, 0.75) * (1.0 - smoothstep(0.72, 1.0, vH)) * smoothstep(0.0, 0.03, vH);
        alpha = clamp(alpha * 2.1, 0.0, 0.97) * uAlpha;
        vec3 dust = mix(vec3(0.13, 0.11, 0.09), vec3(0.34, 0.29, 0.24), n * (0.5 + 0.5 * bands));
        vec3 cloud = mix(vec3(0.1, 0.105, 0.12), vec3(0.3, 0.31, 0.34), n);
        vec3 col = mix(dust, cloud, smoothstep(0.25, 0.85, vH)) * uLight * vLit;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col * alpha, alpha);
        ${GLSL_FOG}
        ${GLSL_OUTPUT}
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 27;
  return { object: mesh, u };
}

// ───────────────────────────────────────────── the great wave ─────────────────────────────────────────────
// A rounded body of water rather than a sheet draped over the land: seen from above it is a tongue (the flanks close
// in on an ellipse, no swept-back horns), across it is a dome, and it carries one water level per row (the ground on
// its centre line): banks and trench walls higher than that hide it through the depth test instead of lifting single
// vertices into blue spikes. Normals come from the grid (smooth shading); the flanks, back and toe dissolve into foam
// through noise, so no polygon edge shows. Rows are spread so that more of them fall on the crest.
export const W_COLS = 36, W_ROWS = 18;
/** v (0 back … 0.6 crest top … 1 toe) of row j: rows are packed around the crest (0.45–0.85) for a round profile. */
export function waveRowV(j) {
  const t = j / W_ROWS;
  return t + 0.1 * Math.sin(Math.PI * 2 * (t - 0.12)) * (t * (1 - t) * 4);
}
/**
 * How much of a narrow surge (Trident Strike's, along its wound) a wave of half-width hw (m) is: 1 up to 60 m, 0 from
 * 120 m (the Tidal Wave, a breaking wall). The mesh and its shader both follow it. Exported for tests.
 */
export function waveNarrow(hw) { const t = Math.min(1, Math.max(0, (hw - 60) / 60)); return 1 - t * t * (3 - 2 * t); }
/**
 * Fill the wave grid. pos / nrm: Float32Array((W_COLS+1)·(W_ROWS+1)·3). Crest line through (cx,cz), travelling along
 * the unit (dx,dz), half-width hw, crest height H; sy(x, z) → the land or sea surface height. Pure, allocation-free;
 * exported for tests. Returns the highest vertex above its row's water level (m).
 * A narrow surge (waveNarrow) is a long low swell rather than a wall: its front runs out twice as far (a face of
 * about 25°, not 45°) and its cross-section is a soft mound that meets the ground at a slant (the ellipse of the wide
 * wave stands up vertically at the flanks: on a body 90 m wide that read as the wall of a white drum).
 */
export function waveSurface(pos, nrm, cx, cz, dx, dz, hw, H, sy) {
  const px = -dz, pz = dx, NC = W_COLS + 1, nar = waveNarrow(hw), toeK = 1 + 1.1 * nar, ex = 0.8 + 1.6 * nar;
  let top = 0, k = 0;
  for (let j = 0; j <= W_ROWS; j++) {
    const v = waveRowV(j);
    let along, hgt;
    if (v <= 0.6) { const s = v / 0.6; along = -H * 3.2 * (1 - s); hgt = s * s * (3 - 2 * s); }
    else { const s = (v - 0.6) / 0.4; along = H * toeK * (0.85 * Math.pow(s, 1.5) + 0.32 * Math.sin(Math.PI * s) * (1 - s)); hgt = 1 - Math.pow(s, 1.3 - 0.3 * nar); }
    // the water level of this row: the surface under its centre line
    const level = sy(cx + dx * along, cz + dz * along);
    for (let i = 0; i <= W_COLS; i++) {
      const uu = (i / W_COLS) * 2 - 1, au = Math.abs(uu), e = Math.sqrt(Math.max(0, 1 - au * au));
      // plan: the row's reach shrinks toward the flanks on an ellipse and the crest bows back a little
      const lag = along * (0.25 + 0.75 * e) - H * 0.7 * au * au;
      const x = cx + px * uu * hw + dx * lag, z = cz + pz * uu * hw + dz * lag;
      const g = sy(x, z), base = g < level + 1.5 ? g : level + 1.5;
      const rise = hgt * H * Math.pow(e, ex);
      pos[k++] = x; pos[k++] = base + rise + 0.15; pos[k++] = z;
      if (rise > top) top = rise;
    }
  }
  // smooth normals from the grid (central differences, one-sided at the rim)
  for (let j = 0; j <= W_ROWS; j++) for (let i = 0; i <= W_COLS; i++) {
    const i0 = i > 0 ? i - 1 : i, i1 = i < W_COLS ? i + 1 : i, j0 = j > 0 ? j - 1 : j, j1 = j < W_ROWS ? j + 1 : j;
    const a = (j * NC + i1) * 3, b = (j * NC + i0) * 3, c = (j1 * NC + i) * 3, d = (j0 * NC + i) * 3;
    const ux = pos[a] - pos[b], uy = pos[a + 1] - pos[b + 1], uz = pos[a + 2] - pos[b + 2];
    const vx = pos[c] - pos[d], vy = pos[c + 1] - pos[d + 1], vz = pos[c + 2] - pos[d + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1, o = (j * NC + i) * 3;
    nrm[o] = nx / l; nrm[o + 1] = ny / l; nrm[o + 2] = nz / l;
  }
  return top;
}
function buildWave(F) {
  const nv = (W_COLS + 1) * (W_ROWS + 1);
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = [];
  for (let j = 0; j <= W_ROWS; j++) for (let i = 0; i <= W_COLS; i++) {
    const k = j * (W_COLS + 1) + i;
    uv[k * 2] = (i / W_COLS) * 2 - 1; uv[k * 2 + 1] = waveRowV(j);
    if (j < W_ROWS && i < W_COLS) { const a = k, b = k + 1, c = k + W_COLS + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  }
  const geo = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos, 3); pa.setUsage(THREE.DynamicDrawUsage);
  const na = new THREE.BufferAttribute(nrm, 3); na.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pa);
  geo.setAttribute('normal', na);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const u = { ...F.fog.uniforms, uTime: F.ps.shared.uTime, uLight: F.ps.shared.uLight, uAlpha: { value: 1 }, uSun: F.ps.shared.uSun, uWidth: { value: 100 } };
  const mesh = new THREE.Mesh(geo, fxMaterial({
    uniforms: u,
    vertexShader: F.fog.vertex(/* glsl */`
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      ${FOG_PARS}
      void main() { vUv = uv; vW = position; vN = normal; vFog = eooFogTerm(position); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`),
    fragmentShader: /* glsl */`
      uniform float uTime; uniform vec3 uLight; uniform float uAlpha; uniform vec3 uSun; uniform float uWidth;
      varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec4 vFog;
      ${GLSL_NOISE}
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        vec3 n = normalize(vN);
        if (dot(n, V) < 0.0) n = -n;
        float v = vUv.y, x = vUv.x * uWidth, au = abs(vUv.x);
        // a narrow surge (Trident Strike's, ~45 m half-width) is water with a foam lip, not a wall of white: every
        // foam term narrows and weakens with it (at the Tidal Wave's 140 m they are as they were)
        float nar = 1.0 - smoothstep(60.0, 120.0, uWidth);
        float crest = smoothstep(mix(0.38, 0.53, nar), 0.6, v) * (1.0 - smoothstep(0.62, mix(0.8, 0.68, nar), v));
        float face = smoothstep(0.6, 0.72, v);
        float f = fxFbm(vec2(x * 0.11, v * 7.0 - uTime * 1.6));
        float f2 = fxFbm(vec2(x * 0.45 + 3.0, v * 16.0 - uTime * 3.0));
        // (narrow: a broken lip of white along the crest, torn by the noise, not a solid arc)
        float foam = smoothstep(mix(0.42, 0.5, nar), 0.85, crest * mix(1.25, 0.7, nar) + f * mix(0.75, 1.25, nar) - mix(0.3, 0.58, nar));
        foam += face * smoothstep(0.55, 0.95, f2 + (v - 0.6) * 1.1) * mix(0.85, 0.3, nar);   // streaks tearing down the face
        foam += smoothstep(mix(0.9, 0.95, nar), 1.0, v) * (0.6 + 0.4 * f2) * mix(1.0, 0.65, nar);   // churn at the toe
        foam += smoothstep(0.3, 0.0, v) * smoothstep(0.45, 0.75, f) * mix(0.5, 0.15, nar);   // lace on the back slope
        // the rim of the body (flanks, back, toe) breaks into foam before it dissolves
        float rim = max(smoothstep(mix(0.6, 0.8, nar), 0.95, au), max(smoothstep(mix(0.22, 0.12, nar), 0.0, v), smoothstep(mix(0.9, 0.95, nar), 1.0, v)));
        foam = clamp(foam + rim * mix(0.55, 0.3, nar) * (0.5 + f2), 0.0, 1.0);
        // running water: ripples dragged along by the surge tilt the normal (sky glints break up the body's surface)
        vec2 rq = vec2(x * 0.16, v * 9.0 - uTime * 2.2);
        float r0 = fxFbm(rq), rx = fxFbm(rq + vec2(0.35, 0.0)) - r0, ry = fxFbm(rq + vec2(0.0, 0.35)) - r0;
        n = normalize(n + vec3(rx, 0.0, ry) * mix(0.3, 1.4, nar) * (1.0 - foam));
        vec3 deep = vec3(0.03, 0.2, 0.26), thin = vec3(0.12, 0.55, 0.52);
        vec3 body = mix(deep, thin, smoothstep(0.25, 0.62, v) * (1.0 - face * 0.6));
        body = mix(body, mix(deep, vec3(0.08, 0.42, 0.46), 0.5 + 0.5 * r0), 0.35 * nar);   // silt-green and blue swirls
        float diff = 0.4 + 0.6 * max(dot(n, normalize(uSun)), 0.0);
        float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0);
        float spec = pow(max(dot(reflect(-normalize(uSun), n), V), 0.0), 60.0);
        vec3 col = body * diff * uLight + vec3(0.45, 0.58, 0.68) * uLight * (fres * 0.6 + 0.08 * nar) + uLight * spec * 1.5;
        col = mix(col, vec3(0.9, 0.95, 0.96) * uLight * (0.72 + 0.28 * diff), foam);
        // soft, noise-eroded outline: no straight polygon edge at the flanks, the back or the toe
        float erode = (f - 0.5) * 0.35;
        float ends = 1.0 - smoothstep(mix(0.55, 0.5, nar), 1.0, au + erode);
        float back = smoothstep(0.0, mix(0.2, 0.3, nar), v + erode * 0.5), toe = 1.0 - smoothstep(mix(0.93, 0.88, nar), 1.0, v - erode * 0.15);
        float alpha = mix(mix(0.86, 0.8, nar), 1.0, foam) * ends * back * toe * uAlpha;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col * alpha, alpha);
        ${GLSL_FOG}
        ${GLSL_OUTPUT}
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 24;
  return {
    object: mesh, u,
    /** Shape the body: crest line through (cx,cz), travelling along (dx,dz) (unit), half-width hw, crest height H. */
    shape(cx, cz, dx, dz, hw, H) {
      waveSurface(pos, nrm, cx, cz, dx, dz, hw, H, F.sy);
      pa.needsUpdate = true; na.needsUpdate = true;
      u.uWidth.value = hw;
    },
  };
}

// ───────────────────────────────────────────── aegis dome ─────────────────────────────────────────────
function buildDome(F) {
  const geo = new THREE.SphereGeometry(1, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  const hits = [new THREE.Vector4(0, 1, 0, -100), new THREE.Vector4(0, 1, 0, -100), new THREE.Vector4(0, 1, 0, -100), new THREE.Vector4(0, 1, 0, -100)];
  const u = { uColor: { value: new THREE.Vector3(0.7, 0.85, 1.0) }, uAlpha: { value: 1 }, uTime: F.ps.shared.uTime, uHex: { value: 14 }, uHit: { value: hits } };
  const mesh = new THREE.Mesh(geo, fxMaterial({
    uniforms: u,
    vertexShader: /* glsl */`
      varying vec3 vO; varying vec3 vW; varying vec3 vN;
      void main() {
        vO = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz; vN = normalize(mat3(modelMatrix) * position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uAlpha; uniform float uTime; uniform float uHex; uniform vec4 uHit[4];
      varying vec3 vO; varying vec3 vW; varying vec3 vN;
      ${GLSL_NOISE}
      // distance to the nearest edge of a hexagonal tiling (0 on an edge … 0.5 at a cell centre), and the cell id
      vec3 hexGrid(vec2 p) {
        const vec2 s = vec2(1.0, 1.7320508);
        vec4 hc = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
        vec4 h = vec4(p - hc.xy * s, p - (hc.zw + 0.5) * s);
        bool first = dot(h.xy, h.xy) < dot(h.zw, h.zw);
        vec2 q = abs(first ? h.xy : h.zw);
        vec2 id = first ? hc.xy : hc.zw + 0.5;
        return vec3(0.5 - max(dot(q, s * 0.5), q.x), id);
      }
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(vN);
        float ndv = abs(dot(N, V));
        float fres = pow(1.0 - ndv, 2.6);
        // stereographic projection keeps the hexagons regular over the whole dome
        vec3 o = normalize(vO);
        vec3 hx = hexGrid(o.xz / (1.0 + o.y) * uHex);
        float line = 1.0 - smoothstep(0.0, 0.05 + fwidth(hx.x) * 1.5, hx.x);
        float cell = fxHash(hx.yz);
        float shimmer = pow(0.5 + 0.5 * sin(o.y * 8.0 - uTime * 1.3 + cell * 6.2832), 6.0);
        float sweep = pow(0.5 + 0.5 * sin(atan(o.z, o.x) * 2.0 + o.y * 3.0 - uTime * 0.5), 10.0);
        float flare = 0.0;
        for (int i = 0; i < 4; i++) {
          float age = uTime - uHit[i].w;
          if (age < 0.0 || age > 3.0) continue;
          float d = acos(clamp(dot(o, uHit[i].xyz), -1.0, 1.0));
          flare += exp(-pow((d - age * 0.55) / 0.05, 2.0)) * exp(-age * 1.4) * 2.2;       // ripple racing over the shield
          flare += exp(-d * d / 0.02) * exp(-age * 4.0) * 3.5;                              // the blow itself
          flare += (1.0 - smoothstep(0.0, age * 0.55, d)) * exp(-age * 2.5) * 0.35;         // cells inside the ripple stay lit a moment
        }
        float rim = (1.0 - smoothstep(0.0, 0.07, o.y));
        float I = fres * 0.85 + line * (0.07 + 0.45 * fres + 0.12 * shimmer + 0.25 * sweep) + shimmer * 0.025 + rim * 0.45 + flare * (0.35 + line * 1.6);
        // back faces (the far wall seen through the near one) glow more softly
        if (!gl_FrontFacing) I *= 0.45;
        vec3 c = (uColor * I + vec3(1.0) * flare * line * 0.6) * uAlpha;
        if (max(c.r, max(c.g, c.b)) < 0.003) discard;
        gl_FragColor = vec4(c, 0.0);
        ${GLSL_OUTPUT}
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 26;
  let next = 0;
  return {
    object: mesh, u,
    /** flare the shield where something struck it; (dx,dy,dz) = direction from the dome centre */
    hit(dx, dy, dz, time) {
      const l = Math.hypot(dx, dy, dz) || 1;
      hits[next].set(dx / l, Math.max(0.02, dy / l), dz / l, time);
      next = (next + 1) % hits.length;
    },
    reset() { for (const h of hits) h.w = -100; },
  };
}

// ───────────────────────────────────────────── rainbow ─────────────────────────────────────────────
function buildRainbow(F) {
  const AS = 96, RS = 10;
  const nv = (AS + 1) * (RS + 1), pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = [];
  for (let j = 0; j <= RS; j++) for (let i = 0; i <= AS; i++) {
    const k = j * (AS + 1) + i, th = (i / AS) * Math.PI, rho = 0.72 + (j / RS) * 0.6;
    pos[k * 3] = Math.cos(th) * rho; pos[k * 3 + 1] = Math.sin(th) * rho; pos[k * 3 + 2] = 0;
    uv[k * 2] = i / AS; uv[k * 2 + 1] = rho;
    if (j < RS && i < AS) { const a = k, b = k + 1, c = k + AS + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const u = { uAlpha: { value: 1 }, uTime: F.ps.shared.uTime };
  const mesh = new THREE.Mesh(geo, fxMaterial({
    uniforms: u,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uAlpha; uniform float uTime;
      varying vec2 vUv;
      ${GLSL_NOISE}
      float g(float x, float c, float w) { float d = (x - c) / w; return exp(-d * d); }
      // light dispersed by water drops: t = 0 violet (short waves) … 1 red (long waves)
      vec3 spectrum(float t) {
        float r = g(t, 0.86, 0.2) + 0.32 * g(t, 0.02, 0.09);
        float gr = g(t, 0.5, 0.17);
        float b = g(t, 0.2, 0.15) + 0.2 * g(t, 0.0, 0.1);
        return vec3(r, gr, b) * smoothstep(-0.08, 0.06, t) * (1.0 - smoothstep(0.95, 1.1, t));
      }
      void main() {
        float rho = vUv.y;
        float tp = (rho - 0.9) / 0.1;              // primary bow: violet inside → red outside
        float ts = (1.25 - rho) / 0.13;            // secondary: reversed and fainter
        vec3 c = spectrum(tp) * 1.0 + spectrum(ts) * 0.3;
        c += vec3(0.9, 0.95, 1.0) * smoothstep(0.72, 0.9, rho) * (1.0 - step(0.9, rho)) * 0.07;   // the bright sky inside the bow
        float hgt = sin(vUv.x * 3.14159) * rho;
        float feet = smoothstep(0.0, 0.3, hgt);
        float mist = 0.8 + 0.2 * fxNoise(vec2(vUv.x * 14.0, uTime * 0.2));
        c *= feet * mist * uAlpha;
        if (max(c.r, max(c.g, c.b)) < 0.003) discard;
        gl_FragColor = vec4(c, 0.0);
        ${GLSL_OUTPUT}
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 25;
  return { object: mesh, u };
}

// ───────────────────────────────────────────── gate of the underworld ─────────────────────────────────────────────
function buildGate(F) {
  const group = new THREE.Group();
  const stone = libMat(F.engine, 'obsidian', {});
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const pl = new THREE.Mesh(unit, stone), pr = new THREE.Mesh(unit, stone), lintel = new THREE.Mesh(unit, stone), sill = new THREE.Mesh(unit, stone);
  // proportions for a doorway 1 wide × 2 tall (the group is scaled to size); slightly battered pillars
  pl.position.set(-0.62, 1.0, 0); pl.scale.set(0.24, 2.0, 0.3);
  pr.position.set(0.62, 1.0, 0); pr.scale.set(0.24, 2.0, 0.3);
  lintel.position.set(0, 2.14, 0); lintel.scale.set(1.75, 0.3, 0.36);
  sill.position.set(0, 0.03, 0); sill.scale.set(1.9, 0.08, 0.6);
  for (const m of [pl, pr, lintel, sill]) { m.castShadow = true; group.add(m); }
  const u = { uTime: F.ps.shared.uTime, uAlpha: { value: 1 }, uColor: { value: new THREE.Vector3(1.5, 0.45, 3.6) } };
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.0), fxMaterial({
    uniforms: u,
    vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uAlpha; uniform vec3 uColor;
      varying vec2 vUv;
      ${GLSL_NOISE}
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p * vec2(1.0, 0.55));
        float a = atan(p.y * 0.55, p.x);
        float swirl = fxFbm(vec2(cos(a), sin(a)) * 1.6 + vec2(r * 3.0 - uTime * 0.5, uTime * 0.2));
        float rise = fxFbm(vec2(p.x * 3.0, p.y * 2.2 - uTime * 1.5));
        float edgeX = smoothstep(0.35, 1.0, abs(p.x));
        float low = smoothstep(0.2, -1.0, p.y);
        float fire = pow(rise, 1.6) * (edgeX * 1.3 + low * 0.9 + 0.15) * 2.4;
        float voidness = 1.0 - smoothstep(0.1, 0.75, r);
        vec3 col = uColor * fire + vec3(0.12, 0.02, 0.32) * swirl * (1.0 - voidness * 0.8);
        col += uColor * pow(swirl, 6.0) * 1.2 * (1.0 - voidness);
        float mask = smoothstep(1.0, 0.94, abs(p.x)) * smoothstep(1.0, 0.97, abs(p.y));
        float cover = mask * 0.94 * uAlpha;
        gl_FragColor = vec4(col * mask * uAlpha, cover);
        ${GLSL_OUTPUT}
      }`,
  }));
  portal.position.set(0, 1.0, 0);
  portal.renderOrder = 26;
  group.add(portal);
  return { object: group, u, portal };
}

const BUILDERS = { cone: buildCone, funnel: buildFunnel, wave: buildWave, dome: buildDome, rainbow: buildRainbow, gate: buildGate };

/** One of each bespoke material, for shader pre-warming. */
export function meshMaterials(F) {
  const out = [];
  for (const k of ['cone', 'funnel', 'wave', 'dome', 'rainbow', 'gate']) {
    const m = acquireMesh(F, k);
    out.push(k === 'gate' ? m.portal.material : m.object.material);
    releaseMesh(m);
  }
  return out;
}
