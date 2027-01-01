// The street they live on: home, whoever's next door, and the way to the first job. node street.mjs
import * as THREE from 'three';
import { placeOf, toYard } from '../../src/core/town';
import { Rig } from './rig';

const r = new Rig(986, 443, 'phone', 'fresh', 'single');
const at = placeOf(r.data, 'single');
const spot = (x: number, y: number, z: number): THREE.Vector3 => {
  const p = toYard(at, { x, z });
  return new THREE.Vector3(p.x, y, p.z);
};
const from = (name: string, a: [number, number, number], b: [number, number, number], fov = 60) => {
  r.view.still(r.state, spot(...a), spot(...b), fov);
  r.grab(`street-${name}`);
};
from('1home', [-40, 2, 94], [-46, 2, 70]);
from('2out', [-41, 1.6, 82], [-20, 1.5, 88], 70);
from('3corner', [-14, 2.2, 88], [40, 1, 84], 65);
from('4between', [36, 2, 92], [36, 2, 66]);
from('5single', [50, 2.2, 90], [64, 1.5, 68], 65);
from('6back', [20, 2.2, 88], [-46, 2, 76], 55);
from('7above', [0, 75, 150], [5, 0, 70], 60);
