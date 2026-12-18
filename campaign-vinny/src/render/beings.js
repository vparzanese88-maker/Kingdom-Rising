// PEOPLE, FAUNA and the god's ANIMAL FORM. Owner: "people, fauna, animal forms". See src/render/beings/*.
//
// game.beings = { update(rdt, simDt), getFormObject(), formHeight(), people, fauna, forms, dispose() }
//   getFormObject()  the Object3D of the god's animal body (positioned at the form, rotation.y = heading) or null
//   formHeight()     height in metres of that body above its origin (1 when the god wears no animal form)
//   people.stats / fauna.stats   { total, near, mid?, far, dot, culled, ms } of the last frame (dot: the lightest, most
//                                distant silhouettes). Both also register per-cascade shadow cullers (engine.shadowCullers).
import * as THREE from 'three';
import { createPeople } from './beings/people.js';
import { createFauna } from './beings/fauna.js';
import { createForms } from './beings/forms.js';

export function createBeings(game) {
  const engine = game.engine;
  const root = new THREE.Group(); root.name = 'beings';
  (engine.groups && engine.groups.beings ? engine.groups.beings : engine.scene).add(root);
  const people = createPeople(game, root);
  const fauna = createFauna(game, root);
  const forms = createForms(game, root);
  people.setBeastSink(fauna.drawBeast);
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), planes = new Float64Array(24);
  const warned = new Set();
  const guard = (name, fn, a, b, c) => { try { fn(a, b, c); } catch (e) { if (!warned.has(name)) { warned.add(name); console.error('[beings] ' + name, e); } } };
  const onReplaced = () => { people.reset(); fauna.reset(); forms.reset(); };
  game.events.on('state:replaced', onReplaced);
  return {
    people, fauna, forms,
    update(rdt, simDt) {
      if (!game.state) return;
      const cam = engine.camera;
      cam.updateMatrixWorld();
      pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pv);
      for (let i = 0; i < 6; i++) { const pl = frustum.planes[i]; planes[i * 4] = pl.normal.x; planes[i * 4 + 1] = pl.normal.y; planes[i * 4 + 2] = pl.normal.z; planes[i * 4 + 3] = pl.constant; }
      fauna.begin(rdt, simDt);
      guard('fauna', fauna.update, rdt, simDt, planes);
      guard('people', people.update, rdt, simDt);
      fauna.end();
      guard('forms', forms.update, rdt);
    },
    getFormObject() { return forms.object(); },
    formHeight() { return forms.height(); },
    dispose() {
      if (game.events.off) game.events.off('state:replaced', onReplaced);
      people.dispose(); fauna.dispose(); forms.dispose();
      if (root.parent) root.parent.remove(root);
    },
  };
}
