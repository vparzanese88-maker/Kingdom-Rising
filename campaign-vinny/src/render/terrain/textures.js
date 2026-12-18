// GPU textures built from the procedural noise fields (noise.js). They never change, so they are created once per
// page and shared by the terrain and the sea across world rebuilds.
import * as THREE from 'three';
import { buildNoiseRGBA, buildDetailLayers, buildWaterRGBA } from './noise.js';

let noiseTex = null, waterTex = null;
const detailTex = new Map();

function finish(tex, name, anisotropy) {
  tex.name = name;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** RGBA variation noise (see buildNoiseRGBA). */
export function getNoiseTexture() {
  if (!noiseTex) noiseTex = finish(new THREE.DataTexture(buildNoiseRGBA(256), 256, 256, THREE.RGBAFormat, THREE.UnsignedByteType), 'terrain-noise', 4);
  return noiseTex;
}

/** The four ground detail layers as a texture array (see buildDetailLayers). `size` 256 or 512. */
export function getDetailTexture(size, anisotropy = 8) {
  let t = detailTex.get(size);
  if (!t) {
    t = finish(new THREE.DataArrayTexture(buildDetailLayers(size), size, size, 4), 'terrain-detail', anisotropy);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    detailTex.set(size, t);
  }
  return t;
}

/** Water ripple normals + foam pattern (see buildWaterRGBA). */
export function getWaterTexture() {
  if (!waterTex) waterTex = finish(new THREE.DataTexture(buildWaterRGBA(256), 256, 256, THREE.RGBAFormat, THREE.UnsignedByteType), 'water-detail', 8);
  return waterTex;
}
