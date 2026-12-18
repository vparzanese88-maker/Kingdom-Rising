// FX · immediate-mode sprite batch. Effects push what they want drawn THIS frame (glyphs, flares, light shafts, hounds,
// orbiting debris …); the batch is one instanced draw call and is rebuilt from scratch every frame, so there is no
// lifecycle to manage. Two kinds of sprite share the buffer:
//   · billboards   — camera-facing quads (add)
//   · axis sprites — quads stretched between two world points, turned about that axis to face the camera (beam):
//                    light columns, streaks, banners, silhouettes running along their heading.
// Per-sprite `additive` (0 alpha-blended … 1 pure glow) through premultiplied blending.
import * as THREE from 'three';
import { ATLAS_COLS, ATLAS_ROWS } from './atlas.js';
import { GLSL_OUTPUT, GLSL_FOG, FOG_PARS, premultiplied } from './common.js';

const STRIDE = 16;

const VERT = /* glsl */`
attribute vec4 s0; // centre xyz, width (billboard: size)
attribute vec4 s1; // axis xyz (full length vector; zero = billboard), rotation
attribute vec4 s2; // rgba (rgb HDR)
attribute vec4 s3; // cell, additive, taper (width multiplier at the far end), unused
uniform vec2 uGrid;
uniform vec3 uLight;
varying vec2 vUv;
varying vec4 vCol;
varying float vAdd;
${FOG_PARS}
void main() {
  vec2 c = position.xy;
  vec3 wp;
  float al = length(s1.xyz);
  if (al > 1e-4) {
    vec3 ax = s1.xyz / al;
    vec3 toCam = cameraPosition - s0.xyz;
    vec3 side = cross(ax, toCam);
    float sl = length(side);
    side = sl > 1e-4 ? side / sl : vec3(1.0, 0.0, 0.0);
    // keep silhouettes upright: the quad's "up" always has a positive world-Y share
    if (side.y < 0.0 && abs(ax.y) < 0.9) side = -side;
    float w = s0.w * mix(1.0, s3.z, c.x + 0.5);
    wp = s0.xyz + s1.xyz * c.x + side * (c.y * w);
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  } else {
    vec4 mv = viewMatrix * vec4(s0.xyz, 1.0);
    float cs = cos(s1.w), sn = sin(s1.w);
    mv.xy += vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) * s0.w;
    gl_Position = projectionMatrix * mv;
  }
  float cell = floor(s3.x + 0.5);
  vec2 cxy = vec2(mod(cell, uGrid.x), floor(cell / uGrid.x));
  vUv = (cxy + vec2(c.x + 0.5, 0.5 - c.y)) / uGrid;
  vAdd = s3.y;
  vFog = eooFogTerm(s0.xyz);
  vCol = vec4(s2.rgb * mix(uLight, vec3(1.0), s3.y), s2.a);
}
`;
const FRAG = /* glsl */`
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vCol;
varying float vAdd;
varying vec4 vFog;
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vCol.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol.rgb * t.rgb * a, a * (1.0 - vAdd));
  ${GLSL_FOG}
  ${GLSL_OUTPUT}
}
`;

export function createSprites(atlas, capacity, uLight, fog) {
  const data = new Float32Array(capacity * STRIDE);
  const ib = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
  ib.setUsage(THREE.DynamicDrawUsage);
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  for (let i = 0; i < 4; i++) geo.setAttribute('s' + i, new THREE.InterleavedBufferAttribute(ib, 4, i * 4));
  geo.instanceCount = 0;
  const mat = premultiplied(new THREE.ShaderMaterial({
    vertexShader: fog.vertex(VERT), fragmentShader: FRAG,
    uniforms: { ...fog.uniforms, uGrid: { value: new THREE.Vector2(ATLAS_COLS, ATLAS_ROWS) }, uMap: { value: atlas }, uLight },
    side: THREE.DoubleSide,
  }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 32;
  mesh.matrixAutoUpdate = false;
  mesh.name = 'fx-sprites';
  let n = 0;

  return {
    mesh,
    /** Camera-facing sprite. size in metres; additive 0..1. */
    add(cell, x, y, z, size, r, g, b, a, rot = 0, additive = 1) {
      if (n >= capacity || !(a > 0.003) || !(size > 0)) return;
      const o = n++ * STRIDE;
      data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = size;
      data[o + 4] = 0; data[o + 5] = 0; data[o + 6] = 0; data[o + 7] = rot;
      data[o + 8] = r; data[o + 9] = g; data[o + 10] = b; data[o + 11] = a;
      data[o + 12] = cell; data[o + 13] = additive; data[o + 14] = 1; data[o + 15] = 0;
    },
    /** Axis sprite from A (texture u = 0) to B (u = 1), `width` metres across at A and width·taper at B. */
    beam(cell, ax, ay, az, bx, by, bz, width, r, g, b, a, additive = 1, taper = 1) {
      if (n >= capacity || !(a > 0.003) || !(width > 0)) return;
      const o = n++ * STRIDE;
      data[o] = (ax + bx) * 0.5; data[o + 1] = (ay + by) * 0.5; data[o + 2] = (az + bz) * 0.5; data[o + 3] = width;
      data[o + 4] = bx - ax; data[o + 5] = by - ay; data[o + 6] = bz - az; data[o + 7] = 0;
      data[o + 8] = r; data[o + 9] = g; data[o + 10] = b; data[o + 11] = a;
      data[o + 12] = cell; data[o + 13] = additive; data[o + 14] = taper; data[o + 15] = 0;
    },
    /** Start a new frame. */
    begin() { n = 0; },
    /** Upload what was pushed this frame. */
    flush() {
      geo.instanceCount = n;
      if (n > 0) { ib.clearUpdateRanges(); ib.addUpdateRange(0, n * STRIDE); ib.needsUpdate = true; }
    },
    get count() { return n; },
    dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}
