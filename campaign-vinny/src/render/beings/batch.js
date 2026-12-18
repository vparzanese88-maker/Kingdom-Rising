// A growable InstancedMesh that is refilled every frame: begin() → put(matrix, r, g, b)… → end().
// Matrices come from mx.js (Float64Array(12)); colours are linear RGB multipliers (instanceColor).
import * as THREE from 'three';

export class Batch {
  /**
   * @param {THREE.Object3D} parent
   * @param {THREE.BufferGeometry} geometry
   * @param {THREE.Material} material
   * @param {{cap?:number, cast?:boolean, receive?:boolean, order?:number}} [o]
   */
  constructor(parent, geometry, material, o = {}) {
    this.parent = parent; this.geometry = geometry; this.material = material;
    this.cast = o.cast !== false; this.receive = o.receive !== false; this.order = o.order || 0;
    this.n = 0; this.cap = 0; this.mesh = null; this.mat = null; this.col = null;
    this._alloc(Math.max(8, o.cap || 32));
  }

  _alloc(cap) {
    const old = this.mesh;
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;            // instances are culled individually on the CPU
    mesh.castShadow = this.cast; mesh.receiveShadow = this.receive;
    mesh.renderOrder = this.order;
    mesh.matrixAutoUpdate = false;
    mesh.count = 0; mesh.visible = false;
    if (old) {
      mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      mesh.instanceColor.array.set(old.instanceColor.array);
      this.parent.remove(old); old.dispose();
    }
    this.parent.add(mesh);
    this.mesh = mesh; this.cap = cap;
    this.mat = mesh.instanceMatrix.array; this.col = mesh.instanceColor.array;
  }

  /** Draw this batch with another geometry from now on (a level of detail per quality tier). The batch owns it. */
  setGeometry(geometry) {
    if (geometry === this.geometry) return;
    this.geometry = geometry;
    if (this.mesh) this.mesh.geometry = geometry;
  }

  begin() { this.n = 0; }

  put(m, r, g, b) {
    if (this.n === this.cap) this._alloc(this.cap * 2);
    const a = this.mat, o = this.n * 16, c = this.col, k = this.n * 3;
    a[o] = m[0]; a[o + 1] = m[1]; a[o + 2] = m[2]; a[o + 3] = 0;
    a[o + 4] = m[3]; a[o + 5] = m[4]; a[o + 6] = m[5]; a[o + 7] = 0;
    a[o + 8] = m[6]; a[o + 9] = m[7]; a[o + 10] = m[8]; a[o + 11] = 0;
    a[o + 12] = m[9]; a[o + 13] = m[10]; a[o + 14] = m[11]; a[o + 15] = 1;
    c[k] = r; c[k + 1] = g; c[k + 2] = b;
    this.n++;
  }

  end() {
    const mesh = this.mesh, n = this.n;
    mesh.count = n; mesh.visible = n > 0;
    if (n > 0) {
      const im = mesh.instanceMatrix, ic = mesh.instanceColor;
      im.clearUpdateRanges(); im.addUpdateRange(0, n * 16); im.needsUpdate = true;
      ic.clearUpdateRanges(); ic.addUpdateRange(0, n * 3); ic.needsUpdate = true;
    }
  }

  /** Disposes the instanced mesh and (owned) geometry. Materials are shared and are disposed by their creator. */
  dispose() {
    if (this.mesh) { this.parent.remove(this.mesh); this.mesh.dispose(); this.mesh = null; }
    this.geometry.dispose();
  }
}
