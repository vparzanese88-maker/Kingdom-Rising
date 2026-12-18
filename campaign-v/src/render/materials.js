// PROCEDURAL PBR MATERIAL LIBRARY — engine.materials. Owner: engine.
//
//   materials.get(name, opts?) → shared, cached MeshStandardMaterial (already patched by engine.setupMaterial).
//       opts: color (replaces the surface's average colour; painted detail is kept), repeat (number | [u, v]),
//             rotation (radians, texture rotation), emissive, emissiveIntensity, roughness, metalness, side,
//             flatShading, transparent, opacity, vertexColors, alphaTest, depthWrite, normalScale, envMapIntensity.
//       Identical opts return the identical instance. Works with InstancedMesh / instanceColor / vertex colours.
//       DO NOT mutate the returned material.
//   materials.tex(name)  → { map, normalMap, roughnessMap, aoMap, metalnessMap?, emissiveMap? } (shared textures; clone to transform)
//   materials.info(name) → { tile (metres per repeat the pattern was drawn for), color (hex of its average), roughness, metalness }
//   materials.names      → every library name
//
// Textures are synthesised lazily on first use (textures.js) and cached. Unknown names fall back to a plain grey
// standard material (never throws).
import * as THREE from 'three';
import { synthTexture, TEXTURE_DEFS, TEXTURE_NAMES } from './textures.js';

export function createMaterials(engine) {
  const sets = new Map();      // name → texture set (or null if unknown)
  const cache = new Map();     // key → material
  const variants = new Map();  // name|repeat|rotation → transformed texture clones
  const missing = new Set();   // unknown names somebody asked for (they got the plain grey fallback)
  let texQuality = 1, anisotropy = 4;

  function makeTex(data, S, format, srgb) {
    const t = new THREE.DataTexture(data, S, S, format, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = anisotropy; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  }
  function getSet(name) {
    if (sets.has(name)) return sets.get(name);
    let set = null;
    const raw = synthTexture(name, texQuality);
    if (raw) {
      const S = raw.size;
      const orm = makeTex(raw.orm, S, raw.ormChannels === 4 ? THREE.RGBAFormat : THREE.RGFormat, false);
      set = {
        name, def: raw.def, mean: raw.mean, k: raw.k, rough: raw.rough,
        map: makeTex(raw.albedo, S, THREE.RGBAFormat, true),
        normalMap: makeTex(raw.normal, S, THREE.RGBAFormat, false),
        roughnessMap: orm, aoMap: orm, metalnessMap: raw.ormChannels === 4 ? orm : null,
        emissiveMap: raw.emissive ? makeTex(raw.emissive, S, THREE.RGBAFormat, true) : null,
      };
    }
    if (!set) missing.add(String(name));
    sets.set(name, set);
    return set;
  }
  /** Texture clones carrying a uv transform (clones share the GPU upload of their source). */
  function transformed(set, ru, rv, rot) {
    if (ru === 1 && rv === 1 && !rot) return set;
    const key = set.name + '|' + ru + '|' + rv + '|' + rot;
    let v = variants.get(key);
    if (!v) {
      v = {};
      const done = new Map();
      for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap', 'metalnessMap', 'emissiveMap']) {
        const src = set[k];
        if (!src) { v[k] = null; continue; }
        let c = done.get(src);
        if (!c) { c = src.clone(); c.repeat.set(ru, rv); c.rotation = rot || 0; c.needsUpdate = true; done.set(src, c); }
        v[k] = c;
      }
      variants.set(key, v);
    }
    return v;
  }
  const colorKey = (c) => (c === undefined || c === null ? '' : c.isColor ? c.getHexString() : String(c));
  function keyOf(name, o) {
    const rp = o.repeat === undefined ? '' : Array.isArray(o.repeat) ? o.repeat.join('x') : o.repeat;
    return name + '|' + colorKey(o.color) + '|' + rp + '|' + (o.rotation || '') + '|' + colorKey(o.emissive) + '|' + (o.emissiveIntensity ?? '') + '|' + (o.roughness ?? '') + '|' + (o.metalness ?? '') + '|' +
      (o.side ?? '') + '|' + (o.flatShading ? 1 : '') + '|' + (o.transparent ? 1 : '') + '|' + (o.opacity ?? '') + '|' + (o.vertexColors ? 1 : '') + '|' + (o.alphaTest ?? '') + '|' + (o.depthWrite ?? '') + '|' + (o.normalScale ?? '') + '|' + (o.envMapIntensity ?? '');
  }

  function get(name, opts) {
    const o = opts || {};
    const key = keyOf(name, o);
    let m = cache.get(key);
    if (m) return m;
    const set = getSet(name);
    m = new THREE.MeshStandardMaterial();
    m.name = 'lib:' + name;
    if (set) {
      const def = set.def;
      const ru = Array.isArray(o.repeat) ? o.repeat[0] : (o.repeat ?? 1), rv = Array.isArray(o.repeat) ? o.repeat[1] : (o.repeat ?? 1);
      const tx = transformed(set, ru, rv, o.rotation || 0);
      m.map = tx.map; m.normalMap = tx.normalMap; m.roughnessMap = tx.roughnessMap; m.aoMap = tx.aoMap;
      if (tx.metalnessMap) m.metalnessMap = tx.metalnessMap;
      // colour: the caller's colour (or the painted average) becomes the mean of the surface
      if (o.color !== undefined && o.color !== null) m.color.set(o.color); else m.color.setRGB(set.mean[0], set.mean[1], set.mean[2], THREE.LinearSRGBColorSpace);
      m.color.multiplyScalar(1 / set.k);
      m.roughness = o.roughness !== undefined ? Math.min(1.6, Math.max(0.04, o.roughness) / Math.max(0.05, set.rough)) : 1;
      m.metalness = o.metalness !== undefined ? o.metalness : (def.metal || 0);
      const ns = o.normalScale ?? 1; m.normalScale.set(ns, ns);
      if (def.emissive) {
        m.emissiveMap = tx.emissiveMap;
        if (o.emissive !== undefined) m.emissive.set(o.emissive);
        else if (name === 'lava') m.emissive.setRGB(1, 1, 1); else m.emissive.setRGB(set.mean[0], set.mean[1], set.mean[2], THREE.LinearSRGBColorSpace);
        m.emissiveIntensity = o.emissiveIntensity ?? def.emissive;
      } else if (o.emissive !== undefined) { m.emissive.set(o.emissive); m.emissiveIntensity = o.emissiveIntensity ?? 1.5; }
    } else {
      m.color.set(o.color !== undefined ? o.color : 0xaaaaaa);
      m.roughness = o.roughness ?? 0.8; m.metalness = o.metalness ?? 0;
      if (o.emissive !== undefined) { m.emissive.set(o.emissive); m.emissiveIntensity = o.emissiveIntensity ?? 1.5; }
    }
    if (o.side !== undefined) m.side = o.side;
    if (o.flatShading) m.flatShading = true;
    if (o.transparent) { m.transparent = true; m.opacity = o.opacity ?? 1; }
    if (o.vertexColors) m.vertexColors = true;
    if (o.alphaTest !== undefined) m.alphaTest = o.alphaTest;
    if (o.depthWrite !== undefined) m.depthWrite = o.depthWrite;
    if (o.envMapIntensity !== undefined) m.envMapIntensity = o.envMapIntensity;
    if (engine.setupMaterial) engine.setupMaterial(m, { surface: set ? set.def.weather : 0 });
    cache.set(key, m);
    return m;
  }

  function tex(name) {
    const s = getSet(name);
    if (!s) return { map: null, normalMap: null, roughnessMap: null, aoMap: null, metalnessMap: null, emissiveMap: null };
    return { map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, aoMap: s.aoMap, metalnessMap: s.metalnessMap, emissiveMap: s.emissiveMap };
  }
  const _c = new THREE.Color();
  function info(name) {
    const def = TEXTURE_DEFS[name];
    if (!def) return null;
    const s = getSet(name);
    return { tile: def.tile, color: s ? _c.setRGB(s.mean[0], s.mean[1], s.mean[2], THREE.LinearSRGBColorSpace).getHex() : 0xaaaaaa, roughness: s ? s.rough : 0.8, metalness: def.metal || 0, emissive: def.emissive || 0 };
  }

  return {
    get, tex, info, names: TEXTURE_NAMES,
    /** Names that were requested but are not in the library (diagnostics: should stay empty). */
    get missing() { return [...missing]; },
    has: (name) => !!TEXTURE_DEFS[name],
    /** Called by the engine when quality changes: affects textures synthesised from now on, and anisotropy of all. */
    configure({ textureQuality, maxAnisotropy }) {
      if (textureQuality !== undefined) texQuality = textureQuality;
      if (maxAnisotropy !== undefined && maxAnisotropy !== anisotropy) {
        anisotropy = maxAnisotropy;
        const touch = (t) => { if (t && t.anisotropy !== anisotropy) { t.anisotropy = anisotropy; t.needsUpdate = true; } };
        for (const s of sets.values()) if (s) { touch(s.map); touch(s.normalMap); touch(s.roughnessMap); touch(s.emissiveMap); }
        for (const v of variants.values()) { touch(v.map); touch(v.normalMap); touch(v.roughnessMap); touch(v.emissiveMap); }
      }
    },
    /** After a lost WebGL context is restored every texture must be uploaded again. */
    restore() {
      const touch = (t) => { if (t) t.needsUpdate = true; };
      for (const s of sets.values()) if (s) { touch(s.map); touch(s.normalMap); touch(s.roughnessMap); touch(s.emissiveMap); }
      for (const v of variants.values()) { touch(v.map); touch(v.normalMap); touch(v.roughnessMap); touch(v.emissiveMap); }
    },
    stats: () => ({ textures: [...sets.values()].filter(Boolean).length, materials: cache.size }),
  };
}
