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
from('store', [-285, 2.4, -528], [-257, 2, -560]);
from('store-lot', [-257, 1.7, -546], [-263, 2.2, -565]);
from('highway', [-190, 1.6, -536], [-340, 2, -536]);
from('corner', [-74, 1.8, -528], [-120, 2, -540]);
from('welcome', [-82, 1.6, -290], [-74, 2, -240]);
from('field', [-80, 2, -400], [60, 1, -380]);
from('top', [-10, 1.6, -209], [-120, 1.6, -210]);
from('spur', [332, 1.8, -214], [342, 1, -190]);
from('loop', [340, 9, -190], [340, 0, -90]);
from('end', [410, 1.8, -536], [430, 1, -535]);
