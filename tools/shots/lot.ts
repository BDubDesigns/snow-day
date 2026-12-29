// The store's lot, for whether its snow and stains repeat: from the driver's seat, on foot, and from up high.
import * as THREE from 'three';
import { lotAt, placeOf, toTown, toYard } from '../../src/core/town';
import { Rig } from './rig';

const r = new Rig(912, 520, 'phone', process.argv[2] ?? 'fresh', 'hall');
const home = placeOf(r.data, 'hall');
const mark = r.data.town.landmarks.find((m) => m.id === 'store');
if (!mark) throw new Error('No store');
const store = lotAt(r.data.town, mark);
const own = (x: number, y: number, z: number): THREE.Vector3 => {
  const at = toYard(home, toTown(store, { x, z }));
  return new THREE.Vector3(at.x, y, at.z);
};
const from = (name: string, a: [number, number, number], b: [number, number, number], fov = 60) => {
  r.view.still(r.state, own(...a), own(...b), fov);
  r.grab(`lot-${name}`);
};
from('1car', [-12, 2.2, 24], [10, 0.6, 20]);
from('2foot', [9.5, 1.65, 12.5], [6, 0, 26]);
from('3high', [0, 24, 30], [0, 0, 16], 70);
from('4along', [24, 1.65, 22], [-20, 0, 22]);
