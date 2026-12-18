// WEATHER FX — wrap-around particle volumes: rain streaks, snow flakes, ash, wind-blown dust and leaves.
// Owner: vegetation.
//
// Every layer is a box of particles that tiles space: a particle's world position is
//     centre + (fract(seed + fall·speed − centre/box) − 0.5) · box
// so particles are anchored to the WORLD (moving or re-centring the box never drags them along) while the box itself
// follows the view. `fall` is the layer's accumulated travel, integrated on the CPU in double precision and wrapped
// modulo 4 boxes; the three per-particle speeds (0.75, 1, 1.25) all return to the same place after 4 boxes, which
// keeps the wrap seamless and float32-exact forever.
//
// Layers of growing size are stacked along the view ray so the effect holds from eye level (fine near streaks)
// to the divine view (sheets of distant rain over the land). Intensity is the number of instances drawn: the
// particles are in random order, so drawing the first n of them thins the volume evenly at no shader cost.
import * as THREE from 'three';
import { quadInstances, spriteMaterial, makeMesh, fract, clamp01 } from './common.js';

const VERT = (shEnv) => /* glsl */`
attribute vec4 aSeed;
uniform vec3 uCentre;     // box centre (world)
uniform vec3 uCentreN;    // fract(centre / box)
uniform vec3 uBox;        // box size (m)
uniform vec3 uFall;       // accumulated travel / box, wrapped modulo 4
uniform vec3 uVel;        // particle velocity (m/s), for orienting streaks
uniform vec4 uShape;      // x half width (m) · y length (m, streaks) · z minimum half width (px) · w swirl amplitude (m)
uniform vec4 uParams;     // x time (s) · y opacity · z viewport height (px) · w near-fade distance (m)
varying vec2 vUv;
varying vec4 vFog;
varying vec4 vMisc;       // x alpha · y per-particle random · z facing (leaves) · w height above ground / size (puffs)
${shEnv.fogPars}
${shEnv.groundPars}
void main() {
  float r = aSeed.w;
  float speed = 0.75 + 0.25 * floor(r * 2.999);
  vec3 f = fract(aSeed.xyz + uFall * speed - uCentreN + 0.5);
  vec3 p = uCentre + (f - 0.5) * uBox;
  float ph = r * 6.2831853;
  float t = uParams.x;
  p.xz += uShape.w * vec2(sin(t * (0.6 + r * 0.9) + ph * 5.0), cos(t * (0.8 + aSeed.x * 0.7) + ph * 3.0));
  vec3 e = 1.0 - abs(f - 0.5) * 2.0;
#ifdef WFX_GROUND
  // ground-hugging volume: y is a height above the terrain, densest near the ground
  float gy = max(wfxGround(p.xz), uWfxSea);
  p.y = gy + 0.15 + uShape.x * 0.35 + f.y * f.y * uBox.y;
  float edge = smoothstep(0.0, 0.14, min(e.x, e.z)) * smoothstep(0.0, 0.2, e.y);
#else
  float edge = smoothstep(0.0, 0.14, min(e.x, min(e.y, e.z)));
  edge *= step(uWfxSea, p.y);
#endif
  vec3 toCam = cameraPosition - p;
  float d = max(length(toCam), 1e-3);
  vec3 vdir = toCam / d;
  float pxPerM = projectionMatrix[1][1] * uParams.z * 0.5 / d;
  float hw = uShape.x * (0.7 + 0.6 * fract(r * 7.13));
  float grow = max(1.0, uShape.z / max(hw * pxPerM, 1e-5));
  float alpha = uParams.y * edge * smoothstep(uParams.w * 0.35, uParams.w, d);
  vec3 wp;
  float facing = 1.0, soft = 1.0;
#if defined(WFX_STREAK)
  vec3 axis = normalize(uVel + vec3(1e-4, -1e-3, 0.0));
  vec3 side = cross(axis, vdir);
  side = side / max(length(side), 1e-4);
  float len = uShape.y * (0.65 + 0.7 * fract(r * 3.71));
  // a streak seen end-on shrinks to a dot instead of a long line
  wp = p + axis * (position.y * 0.5 * len) + side * (position.x * hw * grow);
  alpha /= grow;
#elif defined(WFX_LEAF)
  float a1 = t * (2.5 + 4.0 * fract(r * 5.3)) + ph, a2 = t * (1.7 + 3.0 * fract(r * 9.7)) + ph * 2.0;
  vec3 u = vec3(cos(a1), sin(a1), 0.0);
  vec3 v = vec3(-sin(a1) * cos(a2), cos(a1) * cos(a2), sin(a2));
  float cy = cos(ph * 3.0), sy = sin(ph * 3.0);
  u = vec3(u.x * cy + u.z * sy, u.y, u.z * cy - u.x * sy);
  v = vec3(v.x * cy + v.z * sy, v.y, v.z * cy - v.x * sy);
  float g2 = min(grow, 6.0);
  wp = p + (u * position.x * 0.55 + v * position.y) * hw * g2;
  alpha /= g2 * g2;
  facing = 0.55 + 0.45 * abs(dot(normalize(cross(u, v)), normalize(uEooSunDirOrUp())));
#else
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float g2 = min(grow, 40.0);
  // soft puffs (dust) stretch a little along the wind into an ellipse; flakes stay round (uShape.y = 0). The stretch
  // is capped against the puff's width: an uncapped shear turned far puffs into thin grey threads hanging over the
  // city when the gale blew away from the camera.
  vec3 along = uVel - vdir * dot(uVel, vdir);
  float al = length(along);
  float w = hw * g2;
  if (al > 1e-3 && uShape.y > 0.0) {
    vec3 ax = along / al;
    vec3 bx = normalize(cross(vdir, ax));
    float L = min(uShape.y * (0.5 + r) * 0.5, w * 1.2);
    wp = p + ax * position.x * (w + L) + bx * position.y * w;
  } else {
    wp = p + (right * position.x + up * position.y) * w;
  }
  alpha /= mix(1.0, g2 * g2, 0.35);
#ifdef WFX_GROUND
  // soft landing: a puff thins out where it meets the ground instead of being sliced by it
  soft = (wp.y - gy) / (hw * g2);
#endif
#endif
  vUv = position.xy;
  vFog = eooFogTerm(p);
  vMisc = vec4(alpha, r, facing, soft);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const FRAG = /* glsl */`
uniform vec3 uColor;      // lit colour of the particles
uniform vec3 uColorB;     // second colour (per-particle mix: leaves, ash)
varying vec2 vUv;
varying vec4 vFog;
varying vec4 vMisc;
void main() {
  float a;
  vec3 col = uColor;
#if defined(WFX_STREAK)
  float across = 1.0 - abs(vUv.x);
  // bright head (leading end), fading tail
  float along = smoothstep(-1.0, -0.75, vUv.y) * (0.25 + 0.75 * smoothstep(1.0, -0.6, vUv.y));
  a = across * along;
#elif defined(WFX_LEAF)
  float w = (1.0 - vUv.y * vUv.y) * 0.9;
  a = step(abs(vUv.x), w);
  col = mix(uColor, uColorB, fract(vMisc.y * 17.3)) * (0.75 + 0.25 * step(0.0, vUv.x)) * vMisc.z;
#else
  float rr = dot(vUv, vUv);
  a = (1.0 - smoothstep(WFX_CORE, 1.0, rr)) * smoothstep(0.0, 0.7, vMisc.w);
  col = mix(uColor, uColorB, fract(vMisc.y * 17.3));
#endif
  a *= vMisc.x;
  if (a < 0.003) discard;
  gl_FragColor = vec4(col * vFog.a + vFog.rgb, a);
}
`;

/**
 * @typedef {Object} LayerDef
 * @property {number} box       horizontal box size (m)
 * @property {number} [boxY]    vertical size (m); defaults to `box`
 * @property {number} count     particles at intensity 1 and quality.particles 1
 * @property {number} size      half width of a particle (m)
 * @property {number} [length]  streak length / puff stretch (m)
 * @property {number} [minPx]   smallest on-screen half width (px); smaller particles are widened and dimmed instead
 * @property {number} [swirl]   lateral wobble amplitude (m)
 * @property {number} [opacity] layer opacity multiplier
 */

/**
 * A stack of particle layers of one kind.
 * @param {object} shEnv  from createShaderEnv
 * @param {THREE.Object3D} parent
 * @param {{name:string, mode:'streak'|'flake'|'puff'|'leaf', ground?:boolean, order:number, layers:LayerDef[], seed:number}} def
 */
export function createPrecip(shEnv, parent, def) {
  const defines = {};
  if (def.mode === 'streak') defines.WFX_STREAK = 1;
  if (def.mode === 'leaf') defines.WFX_LEAF = 1;
  if (def.ground) defines.WFX_GROUND = 1;
  defines.WFX_CORE = def.mode === 'puff' ? '0.0' : '0.15';
  // Leaves are shaded by the key light when the engine publishes it, else by straight-up light.
  const sunFn = shEnv.uniforms.uEooSunDir ? 'vec3 uEooSunDirOrUp() { return uEooSunDir; }' : 'vec3 uEooSunDirOrUp() { return vec3(0.0, 1.0, 0.0); }';
  const vert = VERT(shEnv).replace('void main() {', sunFn + '\nvoid main() {');

  const layers = def.layers.map((L, i) => {
    const boxY = L.boxY || L.box;
    const uniforms = {
      ...shEnv.uniforms, ...shEnv.groundUniforms,
      uCentre: { value: new THREE.Vector3() }, uCentreN: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector3(L.box, boxY, L.box) }, uFall: { value: new THREE.Vector3() },
      uVel: { value: new THREE.Vector3(0, -1, 0) },
      uShape: { value: new THREE.Vector4(L.size, L.length || 0, L.minPx || 0.7, L.swirl || 0) },
      // the finest layer comes right up to the lens; coarser ones only start where the layer below runs out
      uParams: { value: new THREE.Vector4(0, 1, 1080, Math.max(i === 0 ? 0.7 : L.box * 0.21, def.mode === 'puff' ? L.size * 3 : 0)) },
      uColor: { value: new THREE.Color(1, 1, 1) }, uColorB: { value: new THREE.Color(1, 1, 1) },
    };
    const material = spriteMaterial({ uniforms, defines, vertexShader: vert, fragmentShader: FRAG });
    const max = Math.max(1, Math.round(L.count * 1.5)); // room for quality.particles up to 1.5
    const geometry = quadInstances(max, def.seed + i * 7919, (k, out, rnd) => { out[0] = rnd(); out[1] = rnd(); out[2] = rnd(); out[3] = rnd(); });
    const mesh = makeMesh(geometry, material, `weather:${def.name}:${i}`, def.order);
    parent.add(mesh);
    return { L, boxY, uniforms, material, geometry, mesh, max, fall: [0, 0, 0], opacity: L.opacity === undefined ? 1 : L.opacity };
  });

  return {
    layers,
    /**
     * @param {number} dt        seconds since the last frame
     * @param {object} view      {cam:Vector3, dir:Vector3 (unit, toward the focus), dist, time, viewportH, groundAt(x,z)}
     * @param {number} intensity 0..1 share of the particles drawn
     * @param {number} quality   engine.quality.particles
     * @param {THREE.Vector3} vel particle velocity (m/s)
     * @param {number} opacity
     */
    update(dt, view, intensity, quality, vel, opacity) {
      const amt = clamp01(intensity);
      for (let i = 0; i < layers.length; i++) {
        const ly = layers[i], L = ly.L, u = ly.uniforms;
        const n = amt > 0.004 ? Math.min(ly.max, Math.round(L.count * Math.min(1.5, Math.max(0.1, quality)) * amt)) : 0;
        // keep integrating while hidden so a shower that returns does not replay the same frame
        ly.fall[0] = (ly.fall[0] + (vel.x * dt) / L.box) % 4;
        ly.fall[1] = (ly.fall[1] + (vel.y * dt) / ly.boxY) % 4;
        ly.fall[2] = (ly.fall[2] + (vel.z * dt) / L.box) % 4;
        if (n < 1) { ly.mesh.visible = false; continue; }
        ly.mesh.visible = true;
        ly.geometry.instanceCount = n;
        // centre the box on the view ray, as far ahead as keeps the camera just inside its near face
        const ahead = Math.min(view.dist, L.box * 0.42);
        let cx = view.cam.x + view.dir.x * ahead, cy = view.cam.y + view.dir.y * ahead, cz = view.cam.z + view.dir.z * ahead;
        if (def.ground) cy = 0;
        else {
          // do not waste the volume underground: keep its floor near the terrain
          const floor = view.groundAt(cx, cz) - ly.boxY * 0.12;
          if (cy - ly.boxY * 0.5 < floor) cy = floor + ly.boxY * 0.5;
        }
        u.uCentre.value.set(cx, cy, cz);
        u.uCentreN.value.set(fract(cx / L.box), def.ground ? 0.5 : fract(cy / ly.boxY), fract(cz / L.box));
        u.uFall.value.set(ly.fall[0], ly.fall[1], ly.fall[2]);
        u.uVel.value.copy(vel);
        u.uParams.value.x = view.time; u.uParams.value.y = opacity * ly.opacity; u.uParams.value.z = view.viewportH;
      }
    },
    setColors(a, b) { for (const ly of layers) { ly.uniforms.uColor.value.copy(a); ly.uniforms.uColorB.value.copy(b || a); } },
    hide() { for (const ly of layers) ly.mesh.visible = false; },
    dispose() { for (const ly of layers) { parent.remove(ly.mesh); ly.geometry.dispose(); ly.material.dispose(); } },
  };
}
