// STRUCTURES · model registry: building type → procedural builder, variant count, cached geometry per LOD,
// and the derived ruin of every model.
import * as THREE from 'three';
import { Kit } from '../kit.js';
import { clipGeometry, ruinField } from '../clip.js';
import { GLOW_KEYS } from '../mats.js';
import { P, rubble, blockStack, column } from '../archkit.js';
import { BUILDING_BY_ID } from '../../../sim/data/buildings.js';
import * as early from './early.js';
import * as obs from './observatories.js';
import * as iron from './iron.js';
import * as marble from './marble.js';
import * as wonders from './wonders.js';
import * as aether from './aether.js';
import * as special from './special.js';
import * as houses from './houses.js';

/** type → [builder, number of visual variants picked by b.seed] */
const REG = {
  // I
  shelter: [houses.shelter, 5], campfire: [early.campfire, 1], forager_hut: [early.forager_hut, 2], storage_pit: [early.storage_pit, 2],
  standing_stone: [early.standing_stone, 3], stone_circle: [obs.stone_circle, 2],
  // II
  roundhouse: [houses.roundhouse, 6], farm: [early.farm, 2], pasture: [early.pasture, 2], fisher_hut: [early.fisher_hut, 2],
  woodcutter: [early.woodcutter, 2], quarry: [early.quarry, 2], granary: [early.granary, 2], potter: [early.potter, 2],
  shrine: [early.shrine, 2], watchtower: [early.watchtower, 2], well: [early.well, 2],
  // III
  stonehouse: [houses.stonehouse, 6], smithy: [iron.smithy, 2], mine: [iron.mine, 2], market: [iron.market, 1], barracks: [iron.barracks, 2],
  harbor: [iron.harbor, 1], temple: [iron.temple, 2], gnomon_tower: [obs.gnomon_tower, 2], healer: [iron.healer, 2],
  // IV
  domus: [houses.domus, 6], great_temple: [marble.great_temple, 2], amphitheater: [marble.amphitheater, 1], academy: [marble.academy, 1],
  marble_quarry: [marble.marble_quarry, 1], stoa: [marble.stoa, 2], observatory: [obs.observatory, 1], shipyard: [marble.shipyard, 1],
  statue: [marble.statue, 3],
  // V
  insula: [houses.insula, 6], great_library: [wonders.great_library, 1], colossus_statue: [wonders.colossus_statue, 1],
  lighthouse: [wonders.lighthouse, 1], great_observatory: [obs.great_observatory, 1], hippodrome: [wonders.hippodrome, 1], palace: [wonders.palace, 1],
  // VI
  aether_manor: [aether.aether_manor, 3], aether_well: [aether.aether_well, 1], aether_spire: [aether.aether_spire, 2],
  floating_sanctum: [aether.floating_sanctum, 1], sky_dock: [aether.sky_dock, 1], aether_gate: [aether.aether_gate, 1],
  crystal_garden: [aether.crystal_garden, 2], arcane_academy: [aether.arcane_academy, 1], citadel: [aether.citadel, 1],
  // divine
  divine_monument: [special.divine_monument, 1], ruin: [special.ruin, 4],
  // props used by the manager (not building types)
  _banner: [special.banner_prop, 1], _generic: [special.generic, 3],
};

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const GENERIC_DEF = { w: 8, d: 8, h: 5 };
export function defOf(type) { return BUILDING_BY_ID[type] || (type === '_banner' ? { w: 1, d: 1, h: 5 } : GENERIC_DEF); }
export function variantCount(type) { return (REG[type] || REG._generic)[1]; }
export function hasModel(type) { return !!REG[type]; }

const cache = new Map();
function finish(model, def) {
  let top = 0, r = 0;
  for (const g of model.groups) for (const p of g.parts) {
    const bb = p.geo.boundingBox, pv = g.anim && g.anim.pivot ? g.anim.pivot : [0, 0, 0];
    top = Math.max(top, bb.max.y + pv[1]);
    r = Math.max(r, Math.hypot(Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x)) + Math.abs(pv[0]), Math.max(Math.abs(bb.min.z), Math.abs(bb.max.z)) + Math.abs(pv[2])));
  }
  model.h = top; model.r = r || Math.hypot(def.w, def.d) / 2;
  return model;
}
/**
 * The cached model of a building type. extra: a string that further specialises the model (the god id for the monument).
 * @returns {{groups:Array<{anim:Object|null, parts:Array<{mat:string, geo:THREE.BufferGeometry}>}>, tris:number, h:number, r:number, key:string}}
 */
export function getModel(type, variant = 0, lod = 0, extra = '') {
  const reg = REG[type] || REG._generic;
  variant = ((variant % reg[1]) + reg[1]) % reg[1];
  const key = type + '|' + variant + '|' + extra + '|' + lod;
  let m = cache.get(key);
  if (m) return m;
  const def = defOf(type);
  const k = new Kit((hashStr(type) ^ Math.imul(variant + 1, 2246822519)) >>> 0, lod);
  try { reg[0](k, def, variant, extra); } catch (e) { console.error('[structures] model "' + type + '" failed', e); }
  m = k.build();
  if (!m.groups.length) { const f = new Kit(1, lod); special.generic(f, def, 0); m = f.build(); }
  m.key = key;
  cache.set(key, finish(m, def));
  return m;
}

/**
 * The ruin of a building: its own walls broken off at a jagged line, the roof gone, soot on what stands, rubble at its foot.
 * Derived from the detailed model and cached per type and variant.
 */
export function getRuin(type, variant = 0, extra = '') {
  if (type === 'ruin') return getModel('ruin', variant, 0);
  const reg = REG[type] || REG._generic;
  variant = ((variant % reg[1]) + reg[1]) % reg[1];
  const key = 'ruin:' + type + '|' + variant + '|' + extra;
  let m = cache.get(key);
  if (m) return m;
  const src = getModel(type, variant, 0, extra), def = defOf(type);
  const seed = (hashStr(type) % 977) + variant * 13.7;
  const field = ruinField(Math.max(2, src.h), seed, def.w, def.d);
  const groups = [{ anim: null, parts: [] }];
  const soot = [0.5, 0.47, 0.45];
  // thatch, cloth and timber burn or rot away almost entirely; stone stands
  const frail = new Set(['thatch', 'linen', 'wool', 'hide', 'leaf', 'crops', 'wattle']);
  for (const g of src.groups) {
    if (g.anim) continue; // whatever floated or turned has fallen: it is in the rubble
    for (const p of g.parts) {
      if (GLOW_KEYS.has(p.mat) && p.mat !== 'water') continue;
      const f = frail.has(p.mat) ? (x, y, z) => Math.max(field(x, y, z), y - 0.5) : p.mat === 'wood' || p.mat === 'planks' || p.mat === 'tiles' ? (x, y, z) => field(x, y * 1.6, z) : field;
      const geo = clipGeometry(p.geo, f, 1.3, soot);
      if (geo) groups[0].parts.push({ mat: p.mat, geo });
    }
  }
  // fallen masonry
  const k = new Kit(hashStr(key), 0);
  const stone = src.groups[0].parts.some((p) => p.mat === 'marble') ? 'marble' : src.groups[0].parts.some((p) => p.mat === 'ashlar') ? 'ashlar' : 'rough';
  const n = Math.min(60, Math.round(def.w * def.d * 0.14) + 5), rr = Math.max(def.w, def.d) * 0.55;
  k.jit = 0.12;
  rubble(k, stone, 0, 0, rr, n, { s: [0.3, Math.min(1.6, 0.5 + src.h * 0.05)], c: 0x9a938a });
  rubble(k, 'rough', 0, 0, rr * 0.8, Math.round(n * 0.6), { s: [0.2, 0.6], c: 0x6a625a });
  if (src.h > 5) for (let i = 0; i < Math.min(10, Math.round(src.h / 3)); i++) { const a = k.rr(0, 6.28), d = k.rr(0.2, 1) * rr; blockStack(k, stone, Math.sin(a) * d, 0, Math.cos(a) * d, k.ri(1, 3), Math.min(1.8, 0.6 + src.h * 0.03), { c: 0x8a847c }); }
  if (stone === 'marble') for (let i = 0; i < 3; i++) { const a = k.rr(0, 6.28), d = k.rr(0.4, 1) * rr; k.push(Math.sin(a) * d, 0.35, Math.cos(a) * d, a, Math.PI / 2 - 0.05); column(k, 'marble', 0, 0, 0, Math.min(6, src.h * 0.4), 0.38, 'doric', { c: 0xa8a29a }); k.pop(); }
  for (const g of k.build().groups) for (const p of g.parts) groups[0].parts.push(p);
  m = { groups, tris: 0, key };
  cache.set(key, finish(m, def));
  return m;
}

/** Drop every cached geometry (GPU buffers are released by the caller disposing batches first). */
export function disposeModels() { for (const m of cache.values()) for (const g of m.groups) for (const p of g.parts) p.geo.dispose(); cache.clear(); }
export { P };
