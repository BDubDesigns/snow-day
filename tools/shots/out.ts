// The roads out of town, the highway and the store, from a few spots along them. node out.mjs [storm]
import * as THREE from 'three';
import { placeOf, toYard } from '../../src/core/town';
import { Rig } from './rig';

const r = new Rig(912, 411, 'phone', process.argv[2] ?? 'fresh', 'hall');
const place = placeOf(r.data, 'hall');
const own = (x: number, y: number, z: number): THREE.Vector3 => {
  const at = toYard(place, { x, z });
  return new THREE.Vector3(at.x, y, at.z);
};
const from = (name: string, a: [number, number, number], b: [number, number, number]): void => {
  const t = performance.now();
  r.view.still(r.state, own(...a), own(...b), 58);
  r.grab(`out-${name}`);
  console.log(name, r.view.cost, Math.round(performance.now() - t));
};
from('store', [240, 2.4, -528], [268, 2, -560]);
from('store-lot', [268, 1.7, -546], [262, 2.2, -565]);
from('highway', [180, 1.6, -536], [330, 2, -536]);
from('welcome', [58, 1.6, -290], [66, 2, -240]);
from('field', [60, 2, -400], [200, 1, -380]);
from('top', [90, 1.6, -209], [200, 1.6, -210]);
from('spur', [392, 1.8, -214], [402, 1, -190]);
from('loop', [400, 9, -190], [400, 0, -90]);
from('end', [470, 1.8, -536], [490, 1, -535]);
