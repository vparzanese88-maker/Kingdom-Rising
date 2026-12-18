// Assembles one god: sculpt → skin, hair, eyes → dress and regalia (designs.js) → a handful of skinned meshes that
// share one skeleton. Everything is built at human scale (1.8 m); the avatar scales the group up to its colossal size.
//
// The build is a generator so the caller can spread the second or two of sculpting over several frames.
import * as THREE from 'three';
import { makeBuild, makeFace, jointLayout, sculptFigure, HAND_AXES_L } from './anatomy.js';
import { Rig } from './rig.js';
import { skinSteps } from './skin.js';
import { noise3 } from './sdf.js';
import { sculptHair, buildHair } from './hair.js';
import { makeEnvelope, clothWeights } from './drapery.js';
import { PartBin, mergeParts } from './parts.js';
import { Assembler, finishes, setKitDetail } from './kit.js';
import { buildEyes, sculptHelm } from './regalia.js';
import { createAvatarMaterials, disposeAvatarMaterials, ORDER } from './materials.js';
import { DESIGNS } from './designs.js';

export const HUMAN_HEIGHT = 1.8;
/** The level of detail whose hard-surface pieces keep their full segment counts; coarser levels thin them (kit.js). */
const KIT_FULL = 1.6;

/** Bind-pose frame of a hand's grip (or of a forearm): X along the limb, Y toward the thumb, Z out of the palm. */
function limbFrame(rig, bone, side) {
  const s = side === 'L' ? 1 : -1, A = HAND_AXES_L, o = rig.bind[rig.i(bone + side)];
  return new THREE.Matrix4().set(
    A.u[0] * s, A.t[0] * s, -A.n[0] * s, o.x,
    A.u[1], A.t[1], -A.n[1], o.y,
    A.u[2], A.t[2], -A.n[2], o.z,
    0, 0, 0, 1);
}

/** The smith's skin: forearms and hands black from the forge, smudges of soot across chest, shoulders and brow. */
function smudge(part, amount) {
  const P = part.pos, C = part.col;
  for (let v = 0; v < part.n; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    const n = 0.6 * noise3(x * 9, y * 7, z * 9) + 0.4 * noise3(x * 23 + 5, y * 19, z * 23);
    const reach = Math.min(1, Math.max(0, (Math.abs(x) - 0.36) / 0.14));
    const patch = Math.min(1, Math.max(0, (n - 0.52) / 0.16));
    const d = amount * Math.min(1, reach * (0.55 + 0.45 * n) + 0.75 * patch * patch);
    C[v * 3] *= 1 - 0.8 * d; C[v * 3 + 1] *= 1 - 0.84 * d; C[v * 3 + 2] *= 1 - 0.86 * d;
  }
}

/**
 * Sculpt, skin, dress and bin one level of detail of a god (a generator: yields between stages; returns the PartBin).
 * The skeleton the parts are bound to is `rig` (the bind pose is read, never changed), so several levels of the same
 * god share one rig and one animator.
 */
function* sculptLevel(engine, god, design, rig, detail) {
  const pal = god.palette;
  const B = makeBuild(god.body, design.build), F = makeFace(god.body, design.face);
  const names = jointLayout(B).names;
  const S = sculptFigure(B, F, names);
  const helm = design.helm ? sculptHelm(design.helm, names) : null;
  if (helm) detail *= 1.08;   // helm, cuirass and greaves are a lot of bronze: keep the armoured gods inside the triangle budget
  const hairS = sculptHair(design.hair, design.beard, B, names, { underHelm: !!helm });
  yield 'sculpt';

  const bin = new PartBin();
  const bodyField = (x, y, z) => S.eval(x, y, z);
  const hairField = (x, y, z) => hairS.eval(x, y, z);
  const occluder = hairS.count > 0 ? (helm ? (x, y, z) => Math.min(hairField(x, y, z), helm.eval(x, y, z)) : hairField) : (helm ? (x, y, z) => helm.eval(x, y, z) : null);
  const skin = yield* skinSteps(S, B, names, detail, occluder, new THREE.Color(pal.hair).getHex());
  if (design.soot) for (const part of [skin.body, skin.handL, skin.handR, skin.head]) smudge(part, design.soot);
  bin.add('skin', false, skin.body); bin.add('skin', false, skin.handL); bin.add('skin', false, skin.handR);
  bin.add('skin', true, skin.head);
  yield 'skin';

  bin.add('hair', true, buildHair(hairS, detail, bodyField, helm ? (x, y, z) => helm.solid.eval(x, y, z) : null));
  yield 'hair';
  // hard-surface pieces (regalia, attributes) follow the level too, gently: their round sections lose segments only
  // on the coarse levels that are seen from afar
  setKitDetail(detail / KIT_FULL);
  try {
    buildEyes(bin, rig, pal);
    const asm = new Assembler(bin, rig);
    const col = { robe: new THREE.Color(pal.robe), trim: new THREE.Color(pal.trim), hair: new THREE.Color(pal.hair), aura: new THREE.Color(pal.aura) };
    const ctx = {
      env: makeEnvelope(S, design.girdleY ?? 1.1), bin, rig, S, B, names, pal, col, fin: finishes(engine, pal), asm, detail, helm,
      weights: clothWeights({ chest: rig.i('chest'), spine: rig.i('spine'), hips: rig.i('hips'), thighL: rig.i('thighL'), thighR: rig.i('thighR') }),
      grip: (side) => asm.frame(limbFrame(rig, 'prop', side), 'prop' + side, false),
      forearm: (side) => asm.frame(limbFrame(rig, 'foreArm', side), 'foreArm' + side, false),
      frame: (bone, head = false) => asm.frame(null, bone, head),
      headAdd: asm.frame(null, 'head', true),
    };
    design.dress(ctx);
  } finally { setKitDetail(1); }
  yield 'dress';
  return bin;
}

/** Turn a level's PartBin into skinned meshes (a depth pre-pass and a colour pass per material) under one group. */
function makeLevel(bin, rig, materials, detail, name) {
  const group = new THREE.Group();
  group.name = name;
  const identity = new THREE.Matrix4();
  const headMeshes = [], colourMeshes = [], geometries = [];
  for (const [key, parts] of bin.bins) {
    const [kind, where] = key.split(':');
    const geo = mergeParts(parts);
    geometries.push(geo);
    for (const pass of ['depth', 'colour']) {
      const mesh = new THREE.SkinnedMesh(geo, pass === 'depth' ? materials.depth : materials[kind]);
      mesh.name = 'god-' + key + '-' + pass;
      mesh.bind(rig.skeleton, identity);
      mesh.frustumCulled = false;           // the avatar culls the whole figure itself
      mesh.renderOrder = pass === 'depth' ? ORDER.DEPTH : ORDER.COLOR;
      mesh.castShadow = false; mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      if (where === 'head') headMeshes.push(mesh);
      if (pass === 'colour') colourMeshes.push(mesh);
    }
  }
  return { group, detail, triangles: bin.triangles(), headMeshes, colourMeshes, geometries };
}

/**
 * Build steps for one god. Yields between stages; returns the finished figure:
 *   { group, rig, materials, uniforms, design, build, triangles, detail, levels, level, setLevel(i), addLevel(level),
 *     setHeadVisible(bool), setCastShadow(bool), dispose() }
 * The figure starts with one level of detail (`detail`); levelSteps() sculpts more levels of the same god onto its
 * skeleton, and setLevel() picks the one that is drawn (`triangles` and `detail` follow it).
 * @param {object} engine  render engine (or a stub: only materials / setupMaterial are used, both optional)
 * @param {{id:string, body:'m'|'f', palette:object}} god   @param {number} detail  1 = full, larger = coarser
 */
export function* figureSteps(engine, god, detail = 1) {
  const design = DESIGNS[god.id] || DESIGNS.zeus;
  const pal = god.palette;
  const B = makeBuild(god.body, design.build);
  const rig = new Rig(jointLayout(B));
  const bin = yield* sculptLevel(engine, god, design, rig, detail);

  const materials = createAvatarMaterials(engine, pal);
  materials.uniforms.uAvCloth.value.set(design.cloth.stars, design.cloth.wisps, design.cloth.storm);
  const group = new THREE.Group();
  group.name = 'god-avatar:' + god.id;
  group.add(rig.root);
  const first = makeLevel(bin, rig, materials, detail, 'god-level:' + detail);
  group.add(first.group);
  const levels = [first];
  let headVisible = true, shadow = false;
  const fig = {
    group, rig, materials, uniforms: materials.uniforms, design, build: B, godId: god.id, god,
    triangles: first.triangles, detail, levels, level: 0,
    /** Show level i (index into levels); returns the level drawn. */
    setLevel(i) {
      i = Math.max(0, Math.min(levels.length - 1, i | 0));
      if (i !== fig.level) {
        fig.level = i;
        for (let k = 0; k < levels.length; k++) levels[k].group.visible = k === i;
        fig.triangles = levels[i].triangles; fig.detail = levels[i].detail;
      }
      return levels[i];
    },
    /** Adopt a level made by levelSteps() (hidden until setLevel picks it). Returns its index. */
    addLevel(lv) {
      for (const m of lv.headMeshes) m.visible = headVisible;
      for (const m of lv.colourMeshes) m.castShadow = shadow;
      lv.group.visible = false;
      group.add(lv.group);
      levels.push(lv);
      return levels.length - 1;
    },
    setHeadVisible(v) { if (v !== headVisible) { headVisible = v; for (const lv of levels) for (const m of lv.headMeshes) m.visible = v; } },
    setCastShadow(v) { if (v !== shadow) { shadow = v; for (const lv of levels) for (const m of lv.colourMeshes) m.castShadow = v; } },
    dispose() {
      if (group.parent) group.parent.remove(group);
      for (const lv of levels) for (const g of lv.geometries) g.dispose();
      disposeAvatarMaterials(materials);
      rig.skeleton.dispose();
    },
  };
  return fig;
}

/**
 * Build steps for another level of detail of an existing figure: same god, same skeleton and materials (so the
 * animator and every uniform carry over), a different meshing density. Returns the level for figure.addLevel().
 */
export function* levelSteps(engine, figure, detail) {
  const bin = yield* sculptLevel(engine, figure.god, figure.design, figure.rig, detail);
  return makeLevel(bin, figure.rig, figure.materials, detail, 'god-level:' + detail);
}

const drain = (it) => { let r = it.next(); while (!r.done) r = it.next(); return r.value; };

/** Build a god in one go. */
export function buildFigure(engine, god, detail = 1) { return drain(figureSteps(engine, god, detail)); }

/** Add a level of detail to a figure in one go; returns its index. */
export function buildLevel(engine, figure, detail) { return figure.addLevel(drain(levelSteps(engine, figure, detail))); }
