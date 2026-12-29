// The store out on the highway from the lot, as in the owner's photos of the real one. node storefront.mjs [storm] [size]
import * as THREE from 'three';
import { lotAt, placeOf, toTown, toYard } from '../../src/core/town';
import { letOut, townOf } from '../../src/core/roam';
import { Rig } from './rig';

const size = Number(process.argv[3] ?? 1);
const r = new Rig(912 * size, 640 * size, 'phone', process.argv[2] ?? 'fresh', 'hall');
const home = placeOf(r.data, 'hall');
const mark = r.data.town.landmarks.find((m) => m.id === 'store');
if (!mark) throw new Error('No store');
const store = lotAt(r.data.town, mark);
const own = (x: number, y: number, z: number): THREE.Vector3 => {
  const at = toYard(home, toTown(store, { x, z }));
  return new THREE.Vector3(at.x, y, at.z);
};
const from = (name: string, a: [number, number, number], b: [number, number, number], fov = 58) => {
  r.view.still(r.state, own(...a), own(...b), fov);
  r.grab(`front-${name}`);
  console.log(name, r.view.cost);
};
// Straight on, from out by the road, and from the corner.
from('1on', [8.6, 1.6, 36], [8.6, 4.5, 10], 61);
from('2corner', [27, 1.5, 27], [11, 4.2, 8], 50);
from('3close', [13, 1.65, 19], [9.2, 2.2, 10], 60);
from('4door', [9.5, 1.65, 13.2], [9.5, 1.5, 5], 60);
from('5side', [28, 1.65, 6], [12, 2.6, 2], 60);
from('6road', [60, 1.8, 36], [4, 4, 8], 50);
from('7west', [-40, 1.8, 36], [0, 4, 8], 50);
// The doors, halfway and all the way open, and the carts beside them.
const { town } = r.state;
if (!town) letOut(r.state, r.data, townOf(r.data));
const doors = (open: number) => {
  if (r.state.town) r.state.town.door.open = open;
};
doors(0.5);
from('8half', [9.2, 1.65, 13.4], [9.5, 1.5, 5], 60);
doors(1);
from('9open', [9.5, 1.65, 11.6], [9.4, 1.4, 5], 70);
from('carts', [5, 1.5, 13.4], [7.2, 0.6, 10.4], 55);
