// One shared additive point-sprite pool for all creature secondary effects: phoenix sparks, fire breath,
// dryad motes, titan embers, kraken spray, shade wisps. Fixed capacity ring buffer, integrated on the CPU.
import * as THREE from 'three';
import { setup } from '../util.js';

const VERT = /* glsl */`
attribute float psize;
attribute vec3 pcolor;
uniform float uScale;
varying vec3 vCol;
void main() {
  vCol = pcolor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(psize * uScale / max(0.5, -mv.z), 0.0, 220.0);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */`
varying vec3 vCol;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.05, length(d));
  gl_FragColor = vec4(vCol * a * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSparks(engine, parent, cap = 1536) {
  const pos = new Float32Array(cap * 3), col = new Float32Array(cap * 3), size = new Float32Array(cap);
  const vel = new Float32Array(cap * 3), base = new Float32Array(cap * 3), life = new Float32Array(cap), maxLife = new Float32Array(cap);
  const grav = new Float32Array(cap), drag = new Float32Array(cap), size0 = new Float32Array(cap), grow = new Float32Array(cap);
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3), aCol = new THREE.BufferAttribute(col, 3), aSize = new THREE.BufferAttribute(size, 1);
  aPos.setUsage(THREE.DynamicDrawUsage); aCol.setUsage(THREE.DynamicDrawUsage); aSize.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('pcolor', aCol); geo.setAttribute('psize', aSize);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms: { uScale: { value: 600 } },
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  setup(engine, material);
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false; points.renderOrder = 5; points.visible = false;
  parent.add(points);
  let cursor = 0, alive = 0, high = 0;
  const size2 = new THREE.Vector2();

  return {
    points,
    /** Spawn one particle. Colours are linear RGB (may exceed 1). grav: m/s² downward (negative = buoyant). growth: size multiplier per second. */
    emit(x, y, z, vx, vy, vz, lifeS, sizeM, r, g, b, gravity = 0, dragK = 0.5, growth = 0) {
      if (!(lifeS > 0) || !Number.isFinite(x + y + z + vx + vy + vz)) return;
      const i = cursor; cursor = (cursor + 1) % cap; if (cursor > high) high = cursor; if (i >= high) high = i + 1;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
      base[i * 3] = r; base[i * 3 + 1] = g; base[i * 3 + 2] = b; life[i] = lifeS; maxLife[i] = lifeS; size0[i] = sizeM; grav[i] = gravity; drag[i] = dragK; grow[i] = growth;
    },
    update(dt) {
      alive = 0;
      if (high === 0) { points.visible = false; return; }
      const d = Math.min(dt, 0.1);
      for (let i = 0; i < high; i++) {
        if (life[i] <= 0) { continue; }
        life[i] -= d;
        if (life[i] <= 0) { size[i] = 0; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
        alive++;
        const k = Math.max(0, 1 - drag[i] * d), j = i * 3;
        vel[j] *= k; vel[j + 1] = vel[j + 1] * k - grav[i] * d; vel[j + 2] *= k;
        pos[j] += vel[j] * d; pos[j + 1] += vel[j + 1] * d; pos[j + 2] += vel[j + 2] * d;
        const f = life[i] / maxLife[i], fade = Math.min(1, f * 2.2) * Math.min(1, (1 - f) * 8 + 0.15);
        col[j] = base[j] * fade; col[j + 1] = base[j + 1] * fade * (0.55 + 0.45 * f); col[j + 2] = base[j + 2] * fade * f;
        size[i] = size0[i] * (1 + grow[i] * (maxLife[i] - life[i]));
      }
      if (alive === 0) { high = 0; cursor = 0; points.visible = false; return; }
      points.visible = true;
      geo.setDrawRange(0, high);
      aPos.needsUpdate = true; aCol.needsUpdate = true; aSize.needsUpdate = true;
      const cam = engine.camera, rdr = engine.renderer;
      if (cam && rdr && rdr.getDrawingBufferSize) { rdr.getDrawingBufferSize(size2); material.uniforms.uScale.value = 0.5 * size2.y * cam.projectionMatrix.elements[5]; }
    },
    clear() { life.fill(0); size.fill(0); high = 0; cursor = 0; points.visible = false; },
    dispose() { parent.remove(points); geo.dispose(); material.dispose(); },
    get alive() { return alive; },
  };
}
