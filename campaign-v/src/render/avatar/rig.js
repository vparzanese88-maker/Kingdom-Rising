// The god's skeleton: three.js bones laid out from anatomy.jointLayout, plus the small forward-kinematics kit the
// animation uses. Every bone has an identity rest rotation, so "model space" directions can be dialled straight in:
// poses are authored as directions ("upper arm points here, thumb points there") rather than Euler angles.
import * as THREE from 'three';
import { ARM_DIR_L } from './anatomy.js';

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _z = new THREE.Vector3(0, 0, 1);

export class Rig {
  constructor(layout) {
    this.names = layout.names;
    this.parents = layout.parents;
    this.index = Object.create(null);
    const n = this.names.length;
    this.bones = [];
    this.rest = [];
    /** model-space bind positions of every joint */
    this.bind = [];
    for (let i = 0; i < n; i++) {
      const b = new THREE.Bone();
      b.name = this.names[i];
      const p = layout.pos[this.names[i]], par = this.parents[i];
      const pp = par >= 0 ? layout.pos[this.names[par]] : [0, 0, 0];
      b.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
      this.rest.push(b.position.clone());
      this.bind.push(new THREE.Vector3(p[0], p[1], p[2]));
      if (par >= 0) this.bones[par].add(b);
      this.bones.push(b);
      this.index[this.names[i]] = i;
    }
    this.root = this.bones[0];
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
    /** model-space pose, refreshed by fk() / the aim helpers */
    this.mq = this.bones.map(() => new THREE.Quaternion());
    this.mp = this.bones.map((b, i) => this.bind[i].clone());
    // rest frames of the arm chain bones (u along the limb, t toward the thumb = +Z)
    this._restFrame = { L: frameQuat(new THREE.Quaternion(), new THREE.Vector3(ARM_DIR_L[0], ARM_DIR_L[1], ARM_DIR_L[2]), _z), R: frameQuat(new THREE.Quaternion(), new THREE.Vector3(-ARM_DIR_L[0], ARM_DIR_L[1], ARM_DIR_L[2]), _z) };
    this._restFrameInv = { L: this._restFrame.L.clone().invert(), R: this._restFrame.R.clone().invert() };
  }

  i(name) { const k = this.index[name]; return k === undefined ? -1 : k; }
  bone(name) { return this.bones[this.index[name]]; }

  /** Reset every bone to the bind pose. */
  reset() {
    for (let i = 0; i < this.bones.length; i++) { this.bones[i].quaternion.identity(); this.bones[i].position.copy(this.rest[i]); }
  }

  /** Recompute model-space transforms of all bones from their local ones. */
  fk() {
    const { bones, parents, mq, mp } = this;
    for (let i = 0; i < bones.length; i++) this._fkOne(i, bones, parents, mq, mp);
  }

  _fkOne(i, bones = this.bones, parents = this.parents, mq = this.mq, mp = this.mp) {
    const p = parents[i], b = bones[i];
    if (p < 0) { mq[i].copy(b.quaternion); mp[i].copy(b.position); } else {
      mq[i].multiplyQuaternions(mq[p], b.quaternion);
      mp[i].copy(b.position).applyQuaternion(mq[p]).add(mp[p]);
    }
  }

  /** Refresh one bone's model transform after its local rotation changed (parents must be current). */
  touch(i) { this._fkOne(i); }

  /** Set a bone's rotation from a MODEL-space quaternion (parent must be current). */
  setModelQuat(i, q) {
    const p = this.parents[i];
    if (p < 0) this.bones[i].quaternion.copy(q); else this.bones[i].quaternion.copy(_q.copy(this.mq[p]).invert()).multiply(q);
    this._fkOne(i);
  }

  /**
   * Orient an arm-chain bone (upper arm, forearm, hand, finger) of side 'L' | 'R' so that its limb axis points along
   * `u` and its thumb-side axis leans toward `t` (both model space; t is orthogonalised against u).
   */
  orient(i, side, u, t) {
    frameQuat(_q2, u, t);
    _q2.multiply(this._restFrameInv[side]);
    this.setModelQuat(i, _q2);
  }

  /** Local rotation about an axis given for the LEFT side; mirrored automatically for the right. */
  localAxisAngle(i, side, ax, ay, az, angle) {
    if (side === 'R') { _v.set(-ax, ay, az); angle = -angle; } else _v.set(ax, ay, az);
    this.bones[i].quaternion.setFromAxisAngle(_v, angle);
  }

  /** Model-space point of a bone-local offset (offset given in model axes at bind, i.e. bind-space delta from the joint). */
  point(i, ox, oy, oz, out) { return out.set(ox, oy, oz).applyQuaternion(this.mq[i]).add(this.mp[i]); }
}

/** Quaternion of the orthonormal frame (x = u, y = t orthogonalised, z = u × t). */
function frameQuat(out, u, t) {
  _a.copy(u).normalize();
  _b.copy(t).addScaledVector(_a, -t.dot(_a));
  if (_b.lengthSq() < 1e-8) { _b.set(0, 0, 1).addScaledVector(_a, -_a.z); if (_b.lengthSq() < 1e-8) _b.set(0, 1, 0); }
  _b.normalize();
  _c.crossVectors(_a, _b);
  _m.makeBasis(_a, _b, _c);
  return out.setFromRotationMatrix(_m);
}


