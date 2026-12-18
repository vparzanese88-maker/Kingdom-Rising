// Ground marks for creatures, each ONE dynamic mesh for the whole world:
//  · stance rings — guardians a closed gold ring, ravagers a BROKEN red ring (shape-coded, colourblind-safe),
//    the possessed creature a bright double ring in the god's aura colour. Rings hug the terrain (or the sea).
//  · soft blob shadows under fliers, displaced along the sun direction.
import * as THREE from 'three';
import { setup } from '../util.js';

const SEG = 40, ROW = SEG + 1, RING_VERTS = ROW * 3, RING_TRIS = SEG * 4;
const BLOB_SEG = 18, BLOB_VERTS = BLOB_SEG + 2, BLOB_TRIS = BLOB_SEG;
const TAU = Math.PI * 2;

function dynMesh(engine, parent, vertsPer, trisPer, cap, additive, order) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(cap * vertsPer * 3), col = new Float32Array(cap * vertsPer * 4);
  const aPos = new THREE.BufferAttribute(pos, 3), aCol = new THREE.BufferAttribute(col, 4);
  aPos.setUsage(THREE.DynamicDrawUsage); aCol.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('color', aCol);
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(cap * trisPer * 3), 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !additive });
  if (!additive) material.color.set(0x000000);
  setup(engine, material);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false;
  parent.add(mesh);
  return { geo, pos, col, aPos, aCol, mesh, material, cap };
}

export function createMarks(engine, parent, heightFn) {
  let rings = null, blobs = null, ringCap = 0, blobCap = 0, nRing = 0, nBlob = 0;
  function ensure(kind, need) {
    if (kind === 0 && need > ringCap) {
      if (rings) { parent.remove(rings.mesh); rings.geo.dispose(); rings.material.dispose(); }
      ringCap = Math.max(32, need * 2);
      rings = dynMesh(engine, parent, RING_VERTS, RING_TRIS, ringCap, true, 3);
      const idx = rings.geo.index.array;
      for (let c = 0, o = 0; c < ringCap; c++) {
        const b = c * RING_VERTS;
        for (let j = 0; j < SEG; j++) for (let r = 0; r < 2; r++) {
          const a = b + r * ROW + j, a1 = a + 1, c0 = a + ROW, c1 = c0 + 1;
          idx[o++] = a; idx[o++] = c0; idx[o++] = a1; idx[o++] = a1; idx[o++] = c0; idx[o++] = c1;
        }
      }
      rings.geo.index.needsUpdate = true;
    }
    if (kind === 1 && need > blobCap) {
      if (blobs) { parent.remove(blobs.mesh); blobs.geo.dispose(); blobs.material.dispose(); }
      blobCap = Math.max(16, need * 2);
      blobs = dynMesh(engine, parent, BLOB_VERTS, BLOB_TRIS, blobCap, false, 2);
      const idx = blobs.geo.index.array;
      for (let c = 0, o = 0; c < blobCap; c++) {
        const b = c * BLOB_VERTS;
        for (let j = 0; j < BLOB_SEG; j++) { idx[o++] = b; idx[o++] = b + 1 + j; idx[o++] = b + 2 + j; }
      }
      blobs.geo.index.needsUpdate = true;
    }
  }
  return {
    begin(maxRings, maxBlobs) { ensure(0, maxRings); ensure(1, maxBlobs); nRing = 0; nBlob = 0; },
    /**
     * Ring of radius r around (x,z). broken: dashed (4 arcs). double: a second inner ring. spin: phase (radians).
     * (cr,cg,cb) linear colour, alpha overall strength.
     */
    ring(x, z, r, cr, cg, cb, alpha, broken, double, spin) {
      if (!rings || nRing >= ringCap || !(r > 0)) return;
      const b = nRing * RING_VERTS, P = rings.pos, C = rings.col;
      const w = Math.max(0.12, r * (double ? 0.1 : 0.07)), lift = 0.12 + r * 0.012;
      for (let j = 0; j <= SEG; j++) {
        const a = (j / SEG) * TAU + spin, ca = Math.cos(a), sa = Math.sin(a);
        let on = 1;
        if (broken) { const u = ((j % 10) + 10) % 10; on = u < 6 ? 1 : 0; }
        // one terrain sample per spoke: the band is narrow enough to lie flat across
        const hy = heightFn(x + ca * r, z + sa * r) + lift;
        for (let k = 0; k < 3; k++) {
          const rr = r + (k - 1) * w, px = x + ca * rr, pz = z + sa * rr, i = (b + k * ROW + j);
          P[i * 3] = px; P[i * 3 + 1] = hy; P[i * 3 + 2] = pz;
          const al = k === 1 ? alpha * on : (double && k === 0 ? alpha * 0.5 * on : 0);
          C[i * 4] = cr; C[i * 4 + 1] = cg; C[i * 4 + 2] = cb; C[i * 4 + 3] = al;
        }
      }
      nRing++;
    },
    /** Soft dark disc on the ground at (x,z) with radius r and strength a (0..1). */
    blob(x, z, r, a) {
      if (!blobs || nBlob >= blobCap || !(r > 0) || !(a > 0.01)) return;
      const b = nBlob * BLOB_VERTS, P = blobs.pos, C = blobs.col;
      P[b * 3] = x; P[b * 3 + 1] = heightFn(x, z) + 0.15; P[b * 3 + 2] = z;
      C[b * 4] = 0; C[b * 4 + 1] = 0; C[b * 4 + 2] = 0; C[b * 4 + 3] = a;
      for (let j = 0; j <= BLOB_SEG; j++) {
        const ang = (j / BLOB_SEG) * TAU, px = x + Math.cos(ang) * r, pz = z + Math.sin(ang) * r * 0.8, i = b + 1 + j;
        P[i * 3] = px; P[i * 3 + 1] = heightFn(px, pz) + 0.15; P[i * 3 + 2] = pz;
        C[i * 4] = 0; C[i * 4 + 1] = 0; C[i * 4 + 2] = 0; C[i * 4 + 3] = 0;
      }
      nBlob++;
    },
    end() {
      if (rings) {
        rings.mesh.visible = nRing > 0;
        if (nRing > 0) { rings.geo.setDrawRange(0, nRing * RING_TRIS * 3); rings.aPos.needsUpdate = true; rings.aCol.needsUpdate = true; }
      }
      if (blobs) {
        blobs.mesh.visible = nBlob > 0;
        if (nBlob > 0) { blobs.geo.setDrawRange(0, nBlob * BLOB_TRIS * 3); blobs.aPos.needsUpdate = true; blobs.aCol.needsUpdate = true; }
      }
    },
    dispose() {
      for (const d of [rings, blobs]) if (d) { parent.remove(d.mesh); d.geo.dispose(); d.material.dispose(); }
      rings = blobs = null; ringCap = blobCap = 0;
    },
  };
}
