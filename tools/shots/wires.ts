// The power lines where one row of poles meets another, from the driver's seat, and out past the last pole.
import * as THREE from 'three';
import { placeOf, toYard } from '../../src/core/town';
import { Rig } from './rig';

const r = new Rig(1100, 520, 'phone', process.argv[2] ?? 'fresh', 'hall');
const home = placeOf(r.data, 'hall');
/** In the town's own metres. */
const own = (x: number, y: number, z: number): THREE.Vector3 => {
  const at = toYard(home, { x, z });
  return new THREE.Vector3(at.x, y, at.z);
};
const from = (name: string, a: [number, number, number], b: [number, number, number], fov = 70) => {
  r.view.still(r.state, own(...a), own(...b), fov);
  r.grab(`wires-${name}`);
};
from('1main', [2, 1.8, -165], [-8, 7, -205]);
from('2top', [26, 1.8, -212], [-20, 7, -203]);
from('3linkTop', [-82, 1.8, -265], [-88, 7, -215]);
from('4linkHigh', [-78, 1.8, -478], [-92, 7, -528]);
from('5highEnd', [-290, 1.8, -537], [-335, 6, -528]);
from('6main', [2, 1.8, 20], [-7, 7, -10]);
from('7south', [2, 1.8, 50], [-7, 7, 80]);
from('8topEnd', [300, 1.8, -212], [340, 6, -204]);
