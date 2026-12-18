// Small helpers shared by every render module. (Integration file — keep it tiny.)
import * as THREE from 'three';
import { heightAt } from '../sim/world.js';

// Fallback look for material names until/unless the engine's procedural PBR library (engine.materials) provides them.
const FALLBACK = {
  stone_rough: [0x8d877c, 0.95, 0], stone_megalith: [0x7f7d78, 0.95, 0], stone_ashlar: [0xa39b8c, 0.9, 0], cyclopean: [0x8a857b, 0.95, 0],
  marble: [0xe9e4d8, 0.55, 0], marble_polished: [0xf1ede4, 0.25, 0], plaster: [0xe6dfd0, 0.9, 0], mudbrick: [0xa5855f, 0.95, 0], wattle: [0x9a8156, 1, 0],
  wood: [0x7a5a3a, 0.85, 0], wood_planks: [0x86643f, 0.8, 0], thatch: [0xb59a55, 1, 0], terracotta_tiles: [0xb5593a, 0.8, 0],
  bronze: [0xb07a3a, 0.35, 1], bronze_patina: [0x5f9a86, 0.6, 0.6], gold: [0xe3c15a, 0.25, 1], iron: [0x55585c, 0.5, 1],
  cloth_linen: [0xd9d2c0, 0.95, 0], cloth_wool: [0xb9a98a, 1, 0], leather: [0x6a4a30, 0.8, 0], skin: [0xcaa98a, 0.7, 0], fur: [0x6b5a48, 1, 0],
  feather: [0x8a7a62, 0.85, 0], scales: [0x3f5a45, 0.5, 0.1], bark: [0x4f3f30, 1, 0], leaf: [0x4f7a3a, 0.8, 0], soil: [0x5a4632, 1, 0],
  ploughed: [0x6a4f35, 1, 0], crops: [0xb9a44a, 0.9, 0], sand: [0xd8c79a, 1, 0], gravel: [0x8f8a80, 1, 0], road_dirt: [0x8a7352, 1, 0],
  road_paved: [0x9c968a, 0.85, 0], crystal: [0x9fe8ff, 0.1, 0], obsidian: [0x16151a, 0.15, 0], lava: [0xff5a1a, 0.6, 0], bone: [0xe4dcc8, 0.7, 0],
  snow: [0xf4f7fb, 0.8, 0], ice: [0xcfe8f4, 0.1, 0],
};
const cache = new Map();
/**
 * Get a (shared, cached) PBR material by library name. Uses engine.materials.get(name, opts) when the engine provides it,
 * otherwise a plain MeshStandardMaterial with a sensible colour. opts: {color, repeat, emissive, emissiveIntensity,
 * roughness, metalness, side, flatShading, transparent, opacity, vertexColors}. Do not mutate the returned material.
 */
export function mat(engine, name, opts = {}) {
  if (engine && engine.materials && engine.materials.get) return engine.materials.get(name, opts);
  const key = name + JSON.stringify(opts);
  let m = cache.get(key);
  if (!m) {
    const f = FALLBACK[name] || [0xaaaaaa, 0.8, 0];
    m = new THREE.MeshStandardMaterial({ color: opts.color !== undefined ? opts.color : f[0], roughness: opts.roughness ?? f[1], metalness: opts.metalness ?? f[2] });
    if (opts.emissive !== undefined || name === 'lava' || name === 'crystal') { m.emissive = new THREE.Color(opts.emissive ?? f[0]); m.emissiveIntensity = opts.emissiveIntensity ?? 1.5; }
    if (opts.side !== undefined) m.side = opts.side;
    if (opts.flatShading) m.flatShading = true;
    if (opts.transparent) { m.transparent = true; m.opacity = opts.opacity ?? 1; }
    if (opts.vertexColors) m.vertexColors = true;
    setup(engine, m);
    cache.set(key, m);
  }
  return m;
}
/** Let the engine patch a material you created yourself (shadows cascades, fog, cloud shadows). Call once per custom material. */
export function setup(engine, material) { if (engine && engine.setupMaterial) engine.setupMaterial(material); return material; }
/** Terrain height under a world position for the current state. */
export function groundY(game, x, z) { return heightAt(game.state.world, x, z); }
/** Height of the walkable/swimmable surface (never below the sea). */
export function surfaceY(game, x, z) { const w = game.state.world; return Math.max(heightAt(w, x, z), w.seaLevel); }
