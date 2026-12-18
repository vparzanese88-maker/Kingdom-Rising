// MORTALS — up to ~900 on screen. Each visible person is a rig of rigid parts whose matrices are composed on the CPU
// (mx.js) and written into per-part InstancedMeshes (batch.js). Four levels of detail:
//   near: full rig (two-segment limbs, IK'd legs, garments, gear)   mid: one-piece limbs, simple swing   far: body + head
//   dot: the far figure at half its triangles, for crowds a few pixels tall.
// Shadows: only near and mid figures cast, and only into the shadow cascades fine enough to show them (per tier; see
// shadowCull) — a mid-distance figure is a texel or two in an outer cascade.
// People are culled against the camera frustum and by distance; positions and headings are smoothed so the fixed-rate
// simulation never shows as jitter, and the gait phase is advanced by distance covered so feet do not skate.
import * as THREE from 'three';
import { heightAt } from '../../sim/world.js';
import { PEOPLE_BY_ID } from '../../sim/data/peoples.js';
import { mat } from '../util.js';
import { Batch } from './batch.js';
import { mNew, mCopy, mRoot, mT, mRX, mRY, mRZ, mS, angDiff, hash01, clamp, lerp } from './mx.js';
import { lin, mix3 } from './geo.js';
import { buildPeopleGeometry, buildPeopleMidLite, SK } from './peopleGeo.js';
import { P, ANIM, WORK, HOLD, targetPose, gait } from './peoplePose.js';
import { deckLookup } from './decks.js';

const HALF_PI = Math.PI / 2;
// Mediterranean and North African skin, kept low in saturation (the skin material and the warm sun add the rest); each
// person also gets a small jitter in depth and ruddiness (dress()).
const SKIN = ['#cca37f', '#bc9270', '#a87e5d', '#92694c', '#76543b', '#583d2b'].map(lin);
const HAIR = ['#17120f', '#2c1f17', '#49301f', '#6a3b1f', '#a47e48', '#201a22'].map(lin);
const GREY_HAIR = lin('#b9b4ac'), WHITE_HAIR = lin('#e4e0d8');
const C = {
  white: lin('#efe9dc'), undyed: lin('#cfc5ad'), purple: lin('#5b2a7c'), purpleDeep: lin('#43205f'), indigo: lin('#232c66'), night: lin('#161a3c'),
  crimson: lin('#9c2a22'), linen: lin('#d9d2c0'), leather: lin('#3b2a1f'), hide: lin('#2a2320'), fur: lin('#2e2823'), capRed: lin('#5c2c20'),
  bronze: lin('#f0d9a6'), gold: lin('#ffe9a0'), wool: lin('#b9a98a'), straw: lin('#d9c27a'), stone: lin('#8f8d88'), marble: lin('#e6e2d8'), ore: lin('#5b524c'),
  char: lin('#1d1512'), pale: lin('#b5b89f'), one: [1, 1, 1], glowBlue: [0.7, 2.2, 3.2], food: [1, 1, 1],
};
// What a figure a few pixels tall reads as from the god's seat: the colour of its calling, mixed into its clothes.
const ROLE_FAR = {
  soldier: lin('#9a2c1c'), raider: lin('#2a201c'), priest: lin('#f4f0e6'), leader: lin('#6a2a9a'), mage: lin('#2c48b8'),
  farmer: lin('#8a6c3c'), herder: lin('#9a8a62'), trader: lin('#d8aa34'), builder: lin('#b87a34'), crafter: lin('#b87a34'),
  scholar: lin('#d6ccb0'), hunter: lin('#5a5a30'), miner: lin('#6a5f58'), woodcutter: lin('#6a5230'), fisher: lin('#3c6a8a'),
};
const TOOL = { none: 0, spear: 1, staff: 2, sceptre: 3, axe: 4, pick: 5, hoe: 6, hammer: 7, bow: 8, scroll: 9 };
const GEAR = { none: 0, helmet: 1, raiderCap: 2, sunHat: 3, band: 4, wreath: 5 };
const LOAD = { none: 0, timber: 1, block: 2, basket: 3, amphora: 4, net: 5 };
const ANIM_ID = ANIM;
const ROLE_IDX = { child: 1, idle: 2, forager: 3, farmer: 4, herder: 5, fisher: 6, hunter: 7, woodcutter: 8, miner: 9, builder: 10, crafter: 11, priest: 12, scholar: 13, soldier: 14, trader: 15, mage: 16, leader: 17, raider: 18 };
const LONG_ROLES = { priest: 1, scholar: 1, leader: 1, mage: 1 };
const BARE_ROLES = { woodcutter: 1, miner: 1, builder: 1, fisher: 1, crafter: 1 };
const WORK_BY_ROLE = { woodcutter: WORK.swing, miner: WORK.swing, farmer: WORK.dig, builder: WORK.hammer, crafter: WORK.hammer, forager: WORK.gather, herder: WORK.gather, fisher: WORK.haul,
  priest: WORK.ritual, mage: WORK.ritual, scholar: WORK.study, leader: WORK.orate, trader: WORK.orate, soldier: WORK.drill, raider: WORK.drill, hunter: WORK.draw, idle: WORK.gather, child: WORK.gather };

function makeAuraMaterial() {
  // Soft additive glow shell: bright where the surface faces the viewer, fading to nothing at the silhouette.
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `
      varying float vFacing; varying vec3 vCol;
      void main() {
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vFacing = abs(dot(n, normalize(-mv.xyz)));
        vCol = instanceColor;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vFacing; varying vec3 vCol;
      void main() { float a = pow(vFacing, 2.6); gl_FragColor = vec4(vCol * a, a); }`,
  });
}

export function createPeople(game, group) {
  const engine = game.engine;
  const decks = deckLookup(game);   // bridge decks (the sim walks people over them dry): stand them on the drawn deck
  const G = buildPeopleGeometry();
  const own = [];   // materials created here (disposed with the module)
  const cloth = mat(engine, 'cloth_linen', { color: 0xffffff, vertexColors: true, repeat: [5, 10] });
  const skin = mat(engine, 'skin', { color: 0xffffff, vertexColors: true, repeat: [1, 3] });
  const hair = mat(engine, 'fur', { color: 0xffffff, vertexColors: true, repeat: [2, 6], roughness: 0.75 });
  const bronze = mat(engine, 'bronze', { color: 0xffffff, vertexColors: true, roughness: 0.42 });
  const gold = mat(engine, 'gold', { color: 0xffffff, vertexColors: true });
  const leather = mat(engine, 'leather', { color: 0xffffff, vertexColors: true, repeat: [1, 2] });
  const wood = mat(engine, 'wood', { color: 0xffffff, vertexColors: true, repeat: [1, 1] });
  const stone = mat(engine, 'stone_rough', { color: 0xffffff, vertexColors: true, repeat: [0.5, 0.5] });
  const clay = mat(engine, 'plaster', { color: 0xffffff, vertexColors: true, roughness: 0.6 });
  const wool = mat(engine, 'cloth_wool', { color: 0xffffff, vertexColors: true, repeat: [5, 8] });
  const bark = mat(engine, 'bark', { color: 0xffffff, vertexColors: true, repeat: [1, 1] });
  const leaf = mat(engine, 'leaf', { color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, repeat: [1, 1] });
  const auraMat = makeAuraMaterial(); auraMat.userData.eooNoSetup = true; own.push(auraMat);   // unlit additive shader: needs none of the engine's lighting patches

  const q = () => (engine.quality && engine.quality.name) || 'medium';
  const B = {};
  const mk = (name, geo, material, o) => { B[name] = new Batch(group, geo, material, o); return B[name]; };
  mk('torsoM', G.torsoM, cloth, { cap: 96 }); mk('torsoF', G.torsoF, cloth, { cap: 96 }); mk('torsoBare', G.torsoBare, skin, { cap: 48 });
  mk('skirt', G.skirt, cloth, { cap: 160 }); mk('head', G.head, skin, { cap: 160 });
  mk('hairShort', G.hairShort, hair, { cap: 96 }); mk('hairBun', G.hairBun, hair, { cap: 64 }); mk('hairLoose', G.hairLoose, hair, { cap: 48 }); mk('beard', G.beard, hair, { cap: 48 });
  mk('upperArm', G.upperArm, skin, { cap: 320 }); mk('foreArm', G.foreArm, skin, { cap: 320 }); mk('thigh', G.thigh, skin, { cap: 320 }); mk('shin', G.shin, skin, { cap: 320 });
  mk('torsoMid', G.torsoMid, cloth, { cap: 256 }); mk('skirtMid', G.skirtMid, cloth, { cap: 256 }); mk('headMid', G.headMid, skin, { cap: 256 }); mk('hairMid', G.hairMid, hair, { cap: 256 });
  mk('armMid', G.armMid, skin, { cap: 512 }); mk('legMid', G.legMid, skin, { cap: 512 });
  mk('farBody', G.farBody, cloth, { cap: 512, cast: false }); mk('farHead', G.farHead, skin, { cap: 512, cast: false });
  mk('dotBody', G.dotBody, cloth, { cap: 512, cast: false }); mk('dotHead', G.dotHead, skin, { cap: 512, cast: false });
  mk('himation', G.himation, cloth, { cap: 64 }); mk('cape', G.cape, cloth, { cap: 64 });
  mk('helmet', G.helmet, bronze, { cap: 48 }); mk('crest', G.crest, cloth, { cap: 48 }); mk('raiderCap', G.raiderCap, leather, { cap: 32 }); mk('sunHat', G.sunHat, wool, { cap: 48 });
  mk('headBand', G.headBand, cloth, { cap: 32 }); mk('wreath', G.wreath, gold, { cap: 16 });
  mk('aspis', G.aspis, bronze, { cap: 48 }); mk('hideShield', G.hideShield, leather, { cap: 32 });
  mk('spear', G.spear, wood, { cap: 64 }); mk('staff', G.staff, wood, { cap: 48 }); mk('sceptre', G.sceptre, gold, { cap: 16 }); mk('axe', G.axe, wood, { cap: 32 }); mk('pick', G.pick, wood, { cap: 32 });
  mk('hoe', G.hoe, wood, { cap: 32 }); mk('hammer', G.hammer, wood, { cap: 32 }); mk('bow', G.bow, wood, { cap: 32 }); mk('scroll', G.scroll, wood, { cap: 16 });
  mk('basket', G.basket, wood, { cap: 48 }); mk('timber', G.timber, wood, { cap: 48 }); mk('block', G.block, stone, { cap: 48 }); mk('amphora', G.amphora, clay, { cap: 48 }); mk('net', G.net, wool, { cap: 24 });
  mk('laurelTrunk', G.laurelTrunk, bark, { cap: 16 }); mk('laurelLeaves', G.laurelLeaves, leaf, { cap: 16 });
  mk('aura', G.aura, auraMat, { cap: 32, cast: false, receive: false, order: 3 });
  const batches = Object.values(B);
  // which batches belong to which level (for the per-cascade shadow culling); the rest (dress, gear, loads) go with both
  const NEAR_ONLY = ['torsoM', 'torsoF', 'torsoBare', 'skirt', 'head', 'hairShort', 'hairBun', 'hairLoose', 'beard', 'upperArm', 'foreArm', 'thigh', 'shin', 'headBand', 'wreath'].map((k) => B[k]);
  const MID_ONLY = ['torsoMid', 'skirtMid', 'headMid', 'hairMid', 'armMid', 'legMid'].map((k) => B[k]);
  // the mid level at low quality: the same pieces at about half the triangles (swapped in when the tier changes)
  const MID_LITE = buildPeopleMidLite();
  let midTier = '';
  function applyTier(qn) {
    const lite = qn === 'low';
    midTier = qn;
    for (const k of Object.keys(MID_LITE)) B[k].setGeometry(lite ? MID_LITE[k] : G[k]);
  }
  const GEAR_B = batches.filter((b) => b.cast && !NEAR_ONLY.includes(b) && !MID_ONLY.includes(b) && b !== B.laurelTrunk && b !== B.laurelLeaves);
  const toolBatch = [null, B.spear, B.staff, B.sceptre, B.axe, B.pick, B.hoe, B.hammer, B.bow, B.scroll];
  const loadBatch = [null, B.timber, B.block, B.basket, B.amphora, B.net];

  /** @type {Map<number, object>} */
  const recs = new Map();
  let palette = [], trim = C.gold, paletteFor = null;
  let frame = 0, clock = 0, nearScale = 1, midScale = 1;
  const stats = { total: 0, near: 0, mid: 0, far: 0, dot: 0, culled: 0, ms: 0 };
  let reachNear = 0, reachMid = 0;   // how far from the camera the near / mid figures of the last frame reach (m)
  const frustum = new THREE.Frustum(), projView = new THREE.Matrix4();
  const planes = new Float64Array(24);
  const T = new Float32Array(P.N), ctx = { anim: 0, t: 0, phase: 0, v: 0, r0: 0, r1: 0, work: 0, hold: 0, armed: false, shield: false, staff: false, old: 0, sick: 0 };
  const _g = [0, 0, 0];
  // scratch matrices
  const R = mNew(), PV = mNew(), TO = mNew(), HD = mNew(), A = mNew(), FL = mNew(), HR = mNew(), HL = mNew(), LG = mNew(), M = mNew();
  /** Optional sink for mortals turned into beasts: (id, x, y, z, heading, speed, dt) — set by beings.js to the fauna renderer. */
  let beastSink = null;

  function refreshPalette() {
    const st = game.state, id = st && st.civ ? st.civ.peopleId : null;
    if (id === paletteFor) return;
    const def = PEOPLE_BY_ID[id] || PEOPLE_BY_ID.pedioi;
    palette = def.cloth.map(lin); trim = lin(def.trim); paletteFor = id;
    for (const r of recs.values()) r.key = 0;
  }

  function newRec(p) {
    const seed = hash01(p.id * 7919 + 13), r = {
      id: p.id, x: p.x, z: p.z, y: 0, h: p.heading || 0, phase: seed, seen: 0, key: 0, pose: new Float32Array(P.N), posed: false,
      r0: seed, r1: hash01(p.id * 104729 + 7), t0: seed * 40, swim: 0, vis: 0, frozen: false,
      // costume (filled by dress())
      s: 1, hs: 1, build: 1, shw: 1, torso: 0, skirtLen: 0.5, cloak: 0, hairKind: 0, beard: false, gear: 0, shield: 0, tool: 0, toolLeft: false, greaves: false,
      work: 0, armed: false, staffed: false, old: 0, female: false,
      skin: [1, 1, 1], farC: [1, 1, 1], farH: [1, 1, 1], hairC: C.one, clothC: C.one, skirtC: C.one, cloakC: C.one, gearC: C.one, shieldC: C.one, toolC: C.one, shinC: C.one,
    };
    return r;
  }

  /** Decide what a person wears and carries from role, sex, age and look. Re-run only when those change. */
  function dress(r, p) {
    const look = p.look || {}, role = p.role || 'idle', age = p.age === undefined ? 25 : p.age, f = p.sex === 'f';
    const child = age < 14, elder = age >= 58, raider = (p.civId | 0) >= 1 || role === 'raider';
    const k = age < 15 ? 0.42 + 0.58 * Math.pow(Math.max(0.1, age) / 15, 0.8) : 1;
    r.female = f;
    r.s = clamp(look.height || 1, 0.8, 1.25) * k * (f ? 0.945 : 1) * (p.hero ? 1.13 : 1);
    r.hs = child ? 1 + 0.4 * (1 - k) / 0.58 : 1;
    r.build = clamp(look.build || 1, 0.8, 1.25) * (child ? 0.92 : 1) * (p.hero ? 1.06 : 1);
    r.shw = f || child ? 0.88 : 1;
    r.old = elder ? clamp((age - 58) / 20, 0.25, 1) : 0;
    const st0 = SKIN[(look.skin | 0) % SKIN.length] || SKIN[1], skinTone = r.skin;
    const sj = 0.93 + 0.14 * r.r1, ruddy = (r.r0 - 0.5) * 0.06;      // depth and ruddiness differ person to person
    skinTone[0] = st0[0] * sj * (1 + ruddy); skinTone[1] = st0[1] * sj; skinTone[2] = st0[2] * sj * (1 - ruddy * 0.5);
    const hc = HAIR[(look.hair | 0) % HAIR.length] || HAIR[0];
    r.hairC = elder ? (age > 68 ? WHITE_HAIR : mix3(hc, GREY_HAIR, 0.75)) : age > 45 ? mix3(hc, GREY_HAIR, 0.3) : hc;
    const pal = palette.length ? palette : [C.linen];
    const ci = (look.cloth | 0) % pal.length, shade = 0.86 + 0.28 * r.r1;
    // a dyed cloth's depth, hue and sun-fading differ from garment to garment
    const fadeK = 0.28 * r.r0 * r.r0, hj = (hash01(p.id * 31 + 5) - 0.5) * 0.12;
    let c1 = mix3([pal[ci][0] * shade * (1 + hj), pal[ci][1] * shade, pal[ci][2] * shade * (1 - hj)], C.undyed, fadeK), c2 = pal[(ci + 2) % pal.length];
    r.hairKind = f ? (child || (age < 22 && r.r0 < 0.6) ? 2 : 1) : 0;
    r.beard = !f && age >= 24 && (elder || r.r1 < 0.62);
    r.torso = f ? 1 : 0; r.skirtLen = f ? (child ? 0.62 : 0.93) : child ? 0.44 : 0.5;
    r.cloak = 0; r.gear = 0; r.shield = 0; r.tool = 0; r.toolLeft = false; r.greaves = false; r.cloakC = c2; r.gearC = C.one; r.shieldC = C.one; r.toolC = C.one; r.shinC = skinTone;
    r.work = WORK_BY_ROLE[role] === undefined ? WORK.gather : WORK_BY_ROLE[role];
    if (LONG_ROLES[role] || (elder && !raider)) r.skirtLen = 0.93;
    if (raider) {
      c1 = mix3(C.leather, C.hide, r.r0); r.skirtLen = 0.46; r.torso = f ? 1 : 0;
      r.gear = GEAR.raiderCap; r.gearC = mix3(C.capRed, C.leather, r.r1 * 0.6); r.shield = 2; r.shieldC = [0.5 + 0.3 * r.r0, 0.42 + 0.2 * r.r0, 0.34 + 0.15 * r.r0];
      r.tool = r.r1 < 0.6 ? TOOL.spear : TOOL.axe; r.cloak = r.r0 < 0.55 ? 2 : 0; r.cloakC = C.fur; r.work = WORK.drill; r.beard = !f;
      r.shinC = C.leather; r.greaves = true;
    } else if (!child) {
      switch (role) {
        case 'soldier': c1 = C.linen; r.skirtLen = 0.44; r.torso = 0; r.gear = GEAR.helmet; r.gearC = mix3(C.crimson, trim, 0.35); r.shield = 1; r.shieldC = mix3(C.bronze, trim, 0.4);
          r.tool = TOOL.spear; r.greaves = true; r.shinC = mix3(C.bronze, [0.6, 0.42, 0.2], 0.6); r.cloak = r.r0 < 0.3 ? 2 : 0; r.cloakC = C.crimson; r.hairKind = 0; break;
        case 'priest': c1 = C.white; r.cloak = 1; r.cloakC = C.white; r.gear = GEAR.band; r.gearC = mix3(trim, C.crimson, 0.5); r.tool = r.r0 < 0.5 ? TOOL.staff : 0; break;
        case 'scholar': r.cloak = 1; r.cloakC = C.undyed; r.tool = TOOL.scroll; break;
        case 'leader': c1 = C.purple; r.cloak = 1; r.cloakC = C.purpleDeep; r.gear = GEAR.wreath; r.gearC = C.gold; r.tool = TOOL.sceptre; r.toolC = C.gold; break;
        case 'mage': c1 = C.indigo; r.cloak = 2; r.cloakC = C.night; r.gear = GEAR.band; r.gearC = C.glowBlue; r.tool = TOOL.sceptre; r.toolC = C.glowBlue; break;
        case 'trader': r.cloak = 2; r.gear = GEAR.sunHat; r.gearC = C.straw; r.tool = TOOL.staff; break;
        case 'farmer': r.tool = TOOL.hoe; if (r.r0 < 0.55) { r.gear = GEAR.sunHat; r.gearC = C.straw; } if (!f && r.r1 < 0.4) r.torso = 2; break;
        case 'herder': r.tool = TOOL.staff; r.cloak = 2; r.cloakC = C.wool; if (r.r0 < 0.4) { r.gear = GEAR.sunHat; r.gearC = C.straw; } break;
        case 'hunter': r.tool = TOOL.bow; r.toolLeft = true; r.skirtLen = Math.min(r.skirtLen, 0.6); break;
        case 'woodcutter': r.tool = TOOL.axe; break;
        case 'miner': r.tool = TOOL.pick; break;
        case 'builder': case 'crafter': r.tool = TOOL.hammer; break;
        default: if (elder) { r.cloak = 1; r.cloakC = C.undyed; r.tool = TOOL.staff; }
      }
      if (!f && BARE_ROLES[role] && r.r1 < 0.8) r.torso = 2;
    }
    if (p.hero) { r.cloak = 2; r.cloakC = mix3(C.crimson, C.gold, 0.25); if (!r.gear) { r.gear = GEAR.wreath; r.gearC = C.gold; } }
    r.clothC = r.torso === 2 ? skinTone : c1; r.skirtC = raider ? C.hide : role === 'soldier' ? mix3(c2, C.crimson, 0.3) : c1;
    r.armed = r.tool === TOOL.spear || (raider && r.tool === TOOL.axe); r.staffed = r.tool === TOOL.staff || r.tool === TOOL.sceptre;
    // far figure: clothes pulled toward the colour of the calling, head showing helmet, cap, wreath or hair
    const body = r.torso === 2 ? r.skirtC : r.clothC, rc = child ? null : ROLE_FAR[raider ? 'raider' : role];
    const fc = r.farC, wR = rc ? (raider || role === 'soldier' ? 0.85 : role === 'priest' || role === 'leader' || role === 'mage' ? 0.7 : 0.55) : 0;
    for (let k = 0; k < 3; k++) fc[k] = body[k] + ((rc ? rc[k] : 0) - body[k]) * wR;
    const gc = r.gear === GEAR.helmet ? C.bronze : r.gear === GEAR.raiderCap ? C.capRed : r.gear === GEAR.wreath ? C.gold : r.gear === GEAR.sunHat ? C.straw : null, fh = r.farH;
    for (let k = 0; k < 3; k++) fh[k] = gc ? gc[k] * 0.8 + skinTone[k] * 0.2 : (r.hairC[k] + skinTone[k]) * 0.5;
  }

  function loadOf(p, r) {
    const cy = p.carry;
    if (!cy || !cy.kind) return p.role === 'forager' && p.anim !== 'sleep' && p.anim !== 'dead' ? -LOAD.basket : p.role === 'fisher' && (p.anim === 'walk' || p.anim === 'idle') ? LOAD.net : LOAD.none;
    switch (cy.kind) {
      case 'wood': return LOAD.timber;
      case 'stone': case 'marble': case 'metal': case 'ore': return LOAD.block;
      case 'food': case 'fish': case 'grain': case 'berries': return LOAD.basket;
      default: return LOAD.amphora;
    }
  }
  const holdOf = (load, r) => (load === LOAD.timber || load === LOAD.amphora || load === LOAD.net ? HOLD.shoulder : load === LOAD.block ? HOLD.front : load === LOAD.basket ? (r.female ? HOLD.head : HOLD.front) : HOLD.none);

  // ── emission ──────────────────────────────────────────────────────────────────────────────────────────────────
  function tint(r, p, t) {
    // statue / charred / sick / dead colour overrides are folded into a single multiply + lerp so the hot path stays flat
    r._k = 1; r._mix = 0; r._mc = C.stone;
    if (p.shape === 'stone') { r._mix = 1; r._mc = C.stone; return; }
    if (p.burning > 0) { r._mix = 0.72 + 0.12 * Math.sin(t * 23 + r.r0 * 9); r._mc = C.char; return; }
    if (p.sick > 0) { r._mix = 0.38; r._mc = C.pale; }
    if (!p.alive || p.anim === 'dead') { r._mix = Math.max(r._mix, 0.3); r._mc = C.pale; r._k = 0.85; }
  }
  function put(batch, m, c, r, isSkin) {
    const x = r._mix;
    if (x === 0) batch.put(m, c[0], c[1], c[2]);
    else {
      const mc = r._mc, kk = r._k, w = isSkin || mc !== C.pale ? x : x * 0.25;
      batch.put(m, (c[0] + (mc[0] - c[0]) * w) * kk, (c[1] + (mc[1] - c[1]) * w) * kk, (c[2] + (mc[2] - c[2]) * w) * kk);
    }
  }

  function rootMatrix(r, x, y, z) {
    const Q = r.pose;
    mRoot(R, x, y, z, r.h + Q[P.YAW], r.s);
    const lie = Q[P.LIE];
    if (lie !== 0) { mT(R, 0, 0.11 * Math.abs(lie), 0.8 * lie); mRX(R, -HALF_PI * lie); }
    mCopy(PV, R); mT(PV, 0, SK.HIP + Q[P.Y], 0); mRX(PV, Q[P.PITCH]); mRZ(PV, Q[P.ROLL]);
    mCopy(TO, PV); mRX(TO, Q[P.SPINE]); mRY(TO, Q[P.TWIST]);
    mCopy(HD, TO); mT(HD, 0, SK.NECK, 0); mRX(HD, Q[P.HP]); mRY(HD, Q[P.HY]);
    if (r.hs !== 1) mS(HD, r.hs, r.hs, r.hs);
  }

  function emitGear(r, p, load, near) {
    const Q = r.pose, b = r.build;
    // head gear
    if (r.gear) {
      const hb = r.gear === GEAR.helmet ? B.helmet : r.gear === GEAR.raiderCap ? B.raiderCap : r.gear === GEAR.sunHat ? B.sunHat : r.gear === GEAR.band ? (near ? B.headBand : null) : (near ? B.wreath : null);
      if (hb) put(hb, HD, r.gear === GEAR.helmet ? C.bronze : r.gearC, r, false);
      if (r.gear === GEAR.helmet) put(B.crest, HD, r.gearC, r, false);
    }
    if (r.cloak === 1) { mCopy(M, TO); mS(M, b * 1.03, 1, b * 1.04); put(B.himation, M, r.cloakC, r, false); }
    else if (r.cloak === 2) { mCopy(M, TO); mT(M, 0, SK.SHY + 0.035, 0); mRX(M, Q[P.CAPE]); mS(M, b * r.shw * 1.02, 1, b * 1.05); put(B.cape, M, r.cloakC, r, false); }
    if (r.shield) { mCopy(M, FL); mT(M, 0.065, -0.13, 0.0); put(r.shield === 1 ? B.aspis : B.hideShield, M, r.shieldC, r, false); }
    const quiet = p.anim === 'sleep' || p.anim === 'sit';
    const lo = load < 0 ? -load : load;
    if (load > 0) {
      const lb = loadBatch[lo];
      if (lo === LOAD.timber) { mCopy(M, TO); mT(M, -SK.SHX * 0.82 * r.shw, SK.SHY + 0.115, 0.06); mRX(M, -0.1); mRY(M, 0.05); put(lb, M, C.one, r, false); }
      else if (lo === LOAD.block) { mCopy(M, TO); mT(M, 0, 0.2, 0.25); const k = p.carry && p.carry.kind; put(lb, M, k === 'marble' ? C.marble : k === 'metal' || k === 'ore' ? C.ore : C.stone, r, false); }
      else if (lo === LOAD.basket) { if (r.female) { mCopy(M, HD); mT(M, 0, 0.262, -0.012); } else { mCopy(M, TO); mT(M, 0, 0.1, 0.27); } put(lb, M, C.one, r, false); }
      else if (lo === LOAD.amphora) { mCopy(M, TO); mT(M, -SK.SHX * 0.8 * r.shw, SK.SHY + 0.06, 0.02); mRZ(M, 0.25); mRX(M, 0.2); put(lb, M, C.one, r, false); }
      else if (lo === LOAD.net) { mCopy(M, TO); mT(M, -SK.SHX * 0.75 * r.shw, SK.SHY + 0.1, -0.02); put(lb, M, C.one, r, false); }
    } else if (load < 0 && near && !quiet) {       // a forager's basket hanging from the left hand
      mCopy(M, HL); mRX(M, -Q[P.LEL]); mT(M, 0, -0.24, 0); mS(M, 0.8, 0.8, 0.8); put(B.basket, M, C.one, r, false);
    }
    if (r.tool && load <= 0 && !quiet && (near || r.tool <= TOOL.sceptre)) {
      const hide = !r.armed && !r.staffed && (p.anim === 'pray' || p.anim === 'cheer' || p.anim === 'cower' || p.anim === 'mourn' || p.anim === 'fight');
      if (!hide) {
        mCopy(M, r.toolLeft ? HL : HR);
        mRX(M, r.toolLeft ? 0 : Q[P.TOOL]);
        put(toolBatch[r.tool], M, r.toolC, r, false);
      }
    }
  }

  function arm(r, side, sp, sr, tw, el, near) {
    mCopy(A, TO); mT(A, side * SK.SHX * r.shw * r.build, SK.SHY, 0);
    mRZ(A, side * sr); mRX(A, -sp); mRY(A, -side * tw);
    const b = r.build;
    if (near) {
      mCopy(M, A); if (b !== 1) mS(M, b, 1, b); put(B.upperArm, M, r.skin, r, true);
      mT(A, 0, -SK.UA, 0); mRX(A, -el);
      mCopy(M, A); if (b !== 1) mS(M, b, 1, b); put(B.foreArm, M, r.skin, r, true);
    } else {
      mCopy(M, A); mRX(M, -el * 0.5); if (b !== 1) mS(M, b, 1, b); put(B.armMid, M, r.skin, r, true);
      mT(A, 0, -SK.UA, 0); mRX(A, -el);
    }
  }

  function emitFigure(r, p, x, y, z, near, load) {
    const Q = r.pose, b = r.build;
    rootMatrix(r, x, y, z);
    // torso and skirt
    mCopy(M, TO); mS(M, b * (r.torso === 1 ? 1 : r.shw), 1, b);
    if (near) put(r.torso === 1 ? B.torsoF : r.torso === 2 ? B.torsoBare : B.torsoM, M, r.clothC, r, r.torso === 2);
    else put(B.torsoMid, M, r.clothC, r, r.torso === 2);
    const hipAvg = (Q[P.LHIP] + Q[P.RHIP]) * 0.5, spread = Math.abs(Q[P.LHIP] - Q[P.RHIP]), fold = clamp((Q[P.LKN] + Q[P.RKN]) * 0.25, 0, 1);
    mCopy(M, PV); mT(M, 0, SK.WAIST, 0); mRX(M, -hipAvg * 0.85);
    mS(M, b * (1 + 0.25 * Q[P.LEGR]), r.skirtLen * (1 - 0.45 * fold * Math.min(1, Math.abs(hipAvg))), b * (1 + 0.5 * Math.min(1.2, spread)));
    put(near ? B.skirt : B.skirtMid, M, r.skirtC, r, false);
    // head and hair
    if (near) {
      put(B.head, HD, r.skin, r, true);
      if (r.gear !== GEAR.helmet && r.gear !== GEAR.raiderCap) put(r.hairKind === 1 ? B.hairBun : r.hairKind === 2 ? B.hairLoose : B.hairShort, HD, r.hairC, r, false);
      if (r.beard) put(B.beard, HD, r.hairC, r, false);
    } else {
      put(B.headMid, HD, r.skin, r, true);
      if (r.gear !== GEAR.helmet && r.gear !== GEAR.raiderCap) put(B.hairMid, HD, r.hairC, r, false);
    }
    // arms (left first: the shield and left-hand items hang from it)
    arm(r, 1, Q[P.LSP], Q[P.LSR], Q[P.LTW], Q[P.LEL], near);
    mCopy(FL, A); mCopy(HL, A); mT(HL, 0, -SK.GRIP, 0);
    arm(r, -1, Q[P.RSP], Q[P.RSR], Q[P.RTW], Q[P.REL], near);
    mCopy(HR, A); mT(HR, 0, -SK.GRIP, 0);
    // legs
    for (let side = 1; side >= -1; side -= 2) {
      const hip = side === 1 ? Q[P.LHIP] : Q[P.RHIP], kn = side === 1 ? Q[P.LKN] : Q[P.RKN];
      mCopy(LG, PV); mT(LG, side * SK.HX, 0, 0); mRZ(LG, side * Q[P.LEGR]); mRX(LG, -hip);
      if (near) {
        mCopy(M, LG); if (b !== 1) mS(M, b, 1, b); put(B.thigh, M, r.skin, r, true);
        mT(LG, 0, -SK.TH, 0); mRX(LG, kn);
        mCopy(M, LG); if (b !== 1) mS(M, b, 1, b); put(B.shin, M, r.shinC, r, !r.greaves);
      } else { mCopy(M, LG); mRX(M, kn * 0.4); put(B.legMid, M, r.skin, r, true); }
    }
    emitGear(r, p, load, near);
  }

  function emitFar(r, p, x, y, z, boost, dot) {
    const lying = p.anim === 'dead' || p.anim === 'sleep' || !p.alive;
    mRoot(R, x, y, z, r.h, r.s * boost);
    // a far figure is a few pixels tall: thicken it so it stays a readable dot of colour rather than a hairline
    if (boost > 1.05) { const w = 1 + (boost - 1) * 0.45; mS(R, w, 1, w); }
    if (lying) { mT(R, 0, 0.12, 0.8); mRX(R, -HALF_PI); }
    else if (p.anim === 'walk' || p.anim === 'run' || p.anim === 'carry') mT(R, 0, 0.03 * Math.abs(Math.sin(r.phase * 6.2832)), 0);
    else if (p.anim === 'sit' || p.anim === 'cower') mS(R, 1.1, 0.62, 1.1);
    put(dot ? B.dotBody : B.farBody, R, r.farC, r, false);
    put(dot ? B.dotHead : B.farHead, R, r.farH, r, true);
  }

  function update(rdt, simDt) {
    const t0 = performance.now();
    const st = game.state;
    frame++;
    for (let i = 0; i < batches.length; i++) batches[i].begin();
    if (!st || !st.people) { for (let i = 0; i < batches.length; i++) batches[i].end(); return; }
    refreshPalette();
    const adt = Math.min(simDt, rdt * 3);          // animation clock follows game speed but never races
    clock += adt;
    const cam = engine.camera, world = st.world, sea = world.seaLevel, people = st.people, boats = st.boats;
    decks.sync();
    cam.updateMatrixWorld();
    projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(projView);
    for (let i = 0; i < 6; i++) { const pl = frustum.planes[i]; planes[i * 4] = pl.normal.x; planes[i * 4 + 1] = pl.normal.y; planes[i * 4 + 2] = pl.normal.z; planes[i * 4 + 3] = pl.constant; }
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    const qn = q(), qs = qn === 'low' ? 0.6 : qn === 'medium' ? 0.82 : qn === 'ultra' ? 1.35 : 1;
    if (qn !== midTier) applyTier(qn);
    const fovK = Math.tan(((cam.fov || 50) * Math.PI) / 360) / 0.4663;   // narrower lenses see detail further away
    const nearD = (46 * qs * nearScale) / fovK, midD = (150 * qs * midScale) / fovK, farD = (1900 * Math.min(1.15, qs + 0.15)) / fovK;
    // beyond dotD a figure is a few pixels tall however much it is grown (emitFar): the lighter dot silhouette
    const dotD = Math.max(midD * 1.3, (qn === 'low' ? 150 : qn === 'medium' ? 200 : qn === 'ultra' ? 320 : 260) / fovK);
    const nearCap = qn === 'low' ? 50 : qn === 'medium' ? 100 : qn === 'ultra' ? 260 : 170, midCap = qn === 'low' ? 160 : qn === 'medium' ? 300 : qn === 'ultra' ? 700 : 480;
    const kPos = 1 - Math.exp(-rdt * 14), kTurn = 1 - Math.exp(-rdt * 9), kPose = 1 - Math.exp(-Math.max(rdt, 0.001) * 13);
    let nNear = 0, nMid = 0, nFar = 0, nDot = 0, nCull = 0, rN = 0, rM = 0;

    for (let i = 0, n = people.length; i < n; i++) {
      const p = people[i];
      let r = recs.get(p.id);
      if (!r) { r = newRec(p); recs.set(p.id, r); }
      // ── smoothing ──
      const first = r.seen === 0, gap = frame - r.seen > 2;
      r.seen = frame;
      let moved = 0;
      const px = +p.x || 0, pz = +p.z || 0, ph = +p.heading || 0;
      if (first || gap) { r.x = px; r.z = pz; r.h = ph; }
      else {
        const dx = px - r.x, dz = pz - r.z, d2 = dx * dx + dz * dz;
        if (d2 > 900) { r.x = px; r.z = pz; r.h = ph; }           // teleported
        else { const mx = dx * kPos, mz = dz * kPos; r.x += mx; r.z += mz; moved = Math.sqrt(mx * mx + mz * mz); r.h += angDiff(r.h, ph) * kTurn; }
      }
      // ── visibility ──
      let gy = heightAt(world, r.x, r.z);
      // on a bridge: the deck is the ground (only looked up near the water, where a deck can be)
      if (gy < sea + 2.5) { const dk = decks.y(r.x, r.z); if (dk > gy) gy = dk; }
      const ddx = r.x - cx, ddz = r.z - cz, ddy = gy - cy, dist = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
      let vis = dist < farD;
      if (vis) {
        const rad = dist < 80 ? 6 : 3 + dist * 0.004, yy = gy + 1;
        for (let k = 0; k < 24; k += 4) if (planes[k] * r.x + planes[k + 1] * yy + planes[k + 2] * r.z + planes[k + 3] < -rad) { vis = false; break; }
      }
      // gait phase runs even when unseen so that a crowd coming into view is not in step
      const anim = ANIM_ID[p.anim] === undefined ? ANIM.idle : ANIM_ID[p.anim];
      const loco = anim === ANIM.walk || anim === ANIM.run || anim === ANIM.carry;
      const frozen = p.shape === 'stone';
      const sp = p.speed > 0 ? p.speed : 0;
      if (loco && !frozen) {
        const adv = Math.max(sp * adt, moved * 0.92), v = (rdt > 0 ? Math.max(sp, moved / rdt) : sp) / r.s;
        gait(Math.min(v, 7), _g);
        r.phase += Math.min(adv / (_g[1] * r.s), 3.4 * rdt);
        if (r.phase > 1e4) r.phase -= 1e4;
        r.v = Math.min(v, 7);
      } else r.v = 0;
      if (!vis) { nCull++; r.vis = 0; continue; }

      // costume refresh (cheap string-free key)
      const lk = p.look;
      const key = (((((ROLE_IDX[p.role] | 0) * 2 + (p.sex === 'f' ? 1 : 0)) * 64 + (((p.age | 0) >> 1) & 63)) * 2 + (p.hero ? 1 : 0)) * 4 + ((p.civId | 0) & 3)) * 512
        + (lk ? ((lk.cloth | 0) & 7) * 64 + ((lk.skin | 0) & 7) * 8 + ((lk.hair | 0) & 7) : 0) + 1;
      if (key !== r.key) { dress(r, p); r.key = key; }

      // ── metamorphoses that replace the figure ──
      if (p.shape === 'tree') {
        const sway = Math.sin(clock * 1.3 + r.r0 * 6) * 0.03 * (1 + (engine.env ? engine.env.windSpeed || 0 : 0) * 0.08);
        mRoot(R, r.x, gy - 0.03, r.z, r.r0 * 6.283, 0.82 + 0.3 * r.r1); mRX(R, sway); mRZ(R, sway * 0.6);
        B.laurelTrunk.put(R, 1, 1, 1); B.laurelLeaves.put(R, 1, 1, 1);
        nFar++; continue;
      }
      if (p.shape === 'beast' && beastSink) { beastSink(p.id, r.x, gy, r.z, r.h, sp, adt, dist); nFar++; continue; }

      // ── ground, water, boats ──
      let y = gy, swimAnim = -1;
      const depth = sea - gy;
      if (depth > 0.5) {
        let onBoat = false;
        if (boats && boats.length) for (let k = 0; k < boats.length; k++) { const bt = boats[k], bx = bt.x - r.x, bz = bt.z - r.z; if (bx * bx + bz * bz < 36) { y = (bt.y === undefined ? sea : bt.y) + 0.45; onBoat = true; break; } }
        if (!onBoat && depth > 1.05 * r.s && p.alive !== false && anim !== ANIM.dead) { y = sea - 1.42 * r.s; swimAnim = loco || sp > 0.2 ? ANIM.swim : ANIM.tread; if (swimAnim === ANIM.swim && !loco) { r.phase += adt * 0.9; } }
        else if (!onBoat && depth > 1.05 * r.s) y = sea - 0.25;      // the drowned float
      }
      r.y = y;
      tint(r, p, clock);

      // ── level of detail ──
      const lod = dist < nearD ? 0 : dist < midD ? 1 : 2;
      if (lod === 2) {
        const dot = dist > dotD;
        if (dot) nDot++; else nFar++;
        r.posed = false;
        emitFar(r, p, r.x, y, r.z, clamp(dist / (160 / fovK), 1, 2.6), dot);   // grown with distance so a crowd still reads from the god's seat
      } else {
        const load = loadOf(p, r);
        if (!(frozen && r.posed)) {
          ctx.anim = swimAnim >= 0 ? swimAnim : anim; ctx.t = clock + r.t0; ctx.phase = r.phase; ctx.v = r.v || (loco ? 1.3 : 0);
          ctx.r0 = r.r0; ctx.r1 = r.r1; ctx.work = r.work; ctx.hold = loco && load > 0 ? holdOf(load, r) : HOLD.none;
          ctx.armed = r.armed; ctx.shield = r.shield > 0; ctx.staff = r.staffed; ctx.old = r.old; ctx.sick = p.sick > 0 ? clamp(p.sick, 0.4, 1) : 0;
          targetPose(T, ctx);
          const Q = r.pose;
          if (!r.posed) { Q.set(T); r.posed = true; } else for (let k = 0; k < P.N; k++) Q[k] += (T[k] - Q[k]) * kPose;
        }
        emitFigure(r, p, r.x, y, r.z, lod === 0, load);
        if (lod === 0) { nNear++; if (dist > rN) rN = dist; } else { nMid++; if (dist > rM) rM = dist; }
        // hero aura / burning glow
        if (p.hero && p.alive !== false && p.shape !== 'stone') { mRoot(M, r.x, y, r.z, 0, r.s); const k = 0.2 + 0.04 * Math.sin(clock * 2 + r.r0 * 6); B.aura.put(M, 1.0 * k, 0.78 * k, 0.32 * k); }
        if (p.burning > 0) { mRoot(M, r.x, y, r.z, 0, r.s * 0.9); const k = 0.3 + 0.12 * Math.sin(clock * 19 + r.r0 * 9) + 0.07 * Math.sin(clock * 41); B.aura.put(M, 1.5 * k, 0.5 * k, 0.08 * k); }
      }
      r.vis = 1;
    }

    // adaptive budgets: shrink the detailed radius when a crowd fills the view, relax it again afterwards
    if (nNear > nearCap) nearScale = Math.max(0.2, nearScale * 0.88); else if (nNear < nearCap * 0.7 && nearScale < 1) nearScale = Math.min(1, nearScale * 1.04);
    if (nMid > midCap) midScale = Math.max(0.25, midScale * 0.9); else if (nMid < midCap * 0.7 && midScale < 1) midScale = Math.min(1, midScale * 1.04);

    for (let i = 0; i < batches.length; i++) batches[i].end();
    // forget people who have left the state (swept occasionally)
    if (frame % 120 === 0 && recs.size > people.length) for (const [id, r] of recs) if (r.seen !== frame) recs.delete(id);
    stats.total = people.length; stats.near = nNear; stats.mid = nMid; stats.far = nFar; stats.dot = nDot; stats.culled = nCull;
    reachNear = rN; reachMid = rM;
    stats.ms += (performance.now() - t0 - stats.ms) * 0.1;
  }

  // ── shadows, cascade by cascade (lighting.js calls cull before each cascade renders; restore after the frame) ──
  // Near figures cast into the cascades their shadows can reach (low: the first only); mid figures only into the
  // first cascade (high, ultra: the first two; low: none — a mid figure's shadow is a texel or two at that map size).
  // Dress and gear cast with the levels that wear them.
  const SHADOW_PAD = 30;   // a figure's shadow reaches past it (low sun)
  function shadowCull(lo, hi, cs) {
    const i = cs && Number.isFinite(cs.i) ? cs.i : 0, qn = q();
    const nearOK = reachNear > 0 && lo <= reachNear + SHADOW_PAD && (qn === 'low' ? i === 0 : qn === 'medium' ? i <= 1 : true);
    const midOK = reachMid > 0 && lo <= reachMid + SHADOW_PAD && (qn === 'low' ? false : qn === 'medium' || qn === 'high' ? i === 0 : i <= 1);
    for (const b of NEAR_ONLY) b.mesh.visible = b.n > 0 && nearOK;
    for (const b of MID_ONLY) b.mesh.visible = b.n > 0 && midOK;
    // gear is shared by both levels: it casts while the mid figures do (or, when there are none, with the near ones)
    const gearOK = midOK || (nearOK && reachMid === 0);
    for (const b of GEAR_B) b.mesh.visible = b.n > 0 && gearOK;
  }
  function shadowRestore() { for (const b of batches) b.mesh.visible = b.n > 0; }
  const culler = { cull: shadowCull, restore: shadowRestore };
  (engine.shadowCullers || (engine.shadowCullers = [])).push(culler);

  return {
    update, stats, shadowCull, shadowRestore,
    setBeastSink(fn) { beastSink = fn; },
    /** Height a bridge deck is drawn at under (x, z), or NaN (for look checks and tests). */
    deckY(x, z) { return decks.y(x, z); },
    /** Height the person was last drawn standing at (NaN for someone never seen; for look checks and tests). */
    drawnY(id) { const r = recs.get(id); return r && r.y !== undefined ? r.y : NaN; },
    reset() { recs.clear(); paletteFor = null; nearScale = 1; midScale = 1; },
    dispose() {
      const ci = engine.shadowCullers ? engine.shadowCullers.indexOf(culler) : -1;
      if (ci >= 0) engine.shadowCullers.splice(ci, 1);
      for (const b of batches) b.dispose(); for (const m of own) m.dispose(); recs.clear();
      for (const k of Object.keys(MID_LITE)) { MID_LITE[k].dispose(); G[k].dispose(); }
    },
  };
}
