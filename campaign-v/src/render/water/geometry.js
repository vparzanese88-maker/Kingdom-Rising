// The sea mesh: a polar grid around the camera. The vertex shader turns the ring parameter into a radius that
// grows geometrically, so one modest mesh is dense under the viewer and still reaches the horizon.
//   position.xz = unit direction (cos a, sin a) · position.y = ring parameter 0..1 (0 = the centre vertex)
import * as THREE from 'three';

/** @param {number} segments around the circle @param {number} rings outward */
export function createSeaGeometry(segments, rings) {
  const verts = 1 + segments * rings;
  const pos = new Float32Array(verts * 3);
  pos[0] = 1; pos[1] = 0; pos[2] = 0; // centre (radius 0 whatever the direction)
  for (let r = 1; r <= rings; r++) {
    // half-step twist on alternate rings keeps the triangles closer to equilateral
    const twist = (r & 1) * 0.5;
    for (let s = 0; s < segments; s++) {
      const a = ((s + twist) / segments) * Math.PI * 2, o = (1 + (r - 1) * segments + s) * 3;
      pos[o] = Math.cos(a); pos[o + 1] = r / rings; pos[o + 2] = Math.sin(a);
    }
  }
  const idx = new (verts > 65535 ? Uint32Array : Uint16Array)(segments * 3 + (rings - 1) * segments * 6);
  let k = 0;
  for (let s = 0; s < segments; s++) { idx[k++] = 0; idx[k++] = 1 + ((s + 1) % segments); idx[k++] = 1 + s; }
  for (let r = 1; r < rings; r++) {
    const inner = 1 + (r - 1) * segments, outer = inner + segments;
    for (let s = 0; s < segments; s++) {
      const s1 = (s + 1) % segments;
      const i0 = inner + s, i1 = inner + s1, o0 = outer + s, o1 = outer + s1;
      // which diagonal is shorter depends on which ring carries the half-step twist
      if (r & 1) { idx[k++] = i0; idx[k++] = o1; idx[k++] = o0; idx[k++] = i0; idx[k++] = i1; idx[k++] = o1; }
      else { idx[k++] = i0; idx[k++] = i1; idx[k++] = o0; idx[k++] = i1; idx[k++] = o1; idx[k++] = o0; }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  // never culled: the shader places it around the camera
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return geo;
}
