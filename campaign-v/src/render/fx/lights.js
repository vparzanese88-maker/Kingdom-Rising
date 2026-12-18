// FX · a small pool of dynamic point lights (fire, lightning, lava). Effects REQUEST a light every frame they want
// one; the pool hands its few real THREE.PointLights to the requests that matter most to the camera (bright and near).
// The number of lights in the scene never changes after creation, so no shader is ever recompiled mid-game.
import * as THREE from 'three';

const MAX_REQ = 96;

/** @param {number} count real lights (2 on low … 8 on ultra) */
export function createLights(parent, count) {
  const lights = [];
  for (let i = 0; i < count; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 100, 2);
    l.castShadow = false;
    l.name = 'fx-light-' + i;
    parent.add(l);
    lights.push(l);
  }
  // request arena (struct of arrays — no garbage)
  const rx = new Float32Array(MAX_REQ), ry = new Float32Array(MAX_REQ), rz = new Float32Array(MAX_REQ);
  const rr_ = new Float32Array(MAX_REQ), rg = new Float32Array(MAX_REQ), rb = new Float32Array(MAX_REQ);
  const ri = new Float32Array(MAX_REQ), rrange = new Float32Array(MAX_REQ), score = new Float32Array(MAX_REQ);
  let n = 0;

  return {
    count,
    /** global multiplier applied to every light this frame (day adaptation) */
    gain: 1,
    begin() { n = 0; },
    /**
     * Ask for a light this frame.
     * @param intensity candela (irradiance at d metres ≈ intensity / d²; the sun is ≈ 3)  @param range cut-off distance (m)
     */
    add(x, y, z, r, g, b, intensity, range) {
      if (!(intensity > 0.01) || !(range > 0)) return;
      let i = n;
      if (n < MAX_REQ) n++;
      else { // arena full: replace the weakest
        i = 0; for (let k = 1; k < MAX_REQ; k++) if (ri[k] < ri[i]) i = k;
        if (ri[i] >= intensity) return;
      }
      rx[i] = x; ry[i] = y; rz[i] = z; rr_[i] = r; rg[i] = g; rb[i] = b; ri[i] = intensity; rrange[i] = range;
    },
    /** Assign the real lights. cam = camera position. */
    flush(cam) {
      for (let i = 0; i < n; i++) {
        const dx = rx[i] - cam.x, dy = ry[i] - cam.y, dz = rz[i] - cam.z;
        // what reaches the eye: brightness × lit area, falling with distance
        score[i] = (ri[i] * rrange[i]) / (dx * dx + dy * dy + dz * dz + rrange[i] * rrange[i]);
      }
      for (let k = 0; k < count; k++) {
        let best = -1, bs = 0;
        for (let i = 0; i < n; i++) if (score[i] > bs) { bs = score[i]; best = i; }
        const l = lights[k];
        if (best < 0) { l.intensity = 0; continue; }
        score[best] = -1;
        l.position.set(rx[best], ry[best], rz[best]);
        l.color.setRGB(rr_[best], rg[best], rb[best]);
        l.intensity = ri[best] * this.gain;
        l.distance = rrange[best];
      }
    },
    dispose() { for (const l of lights) { l.removeFromParent(); l.dispose(); } },
  };
}
