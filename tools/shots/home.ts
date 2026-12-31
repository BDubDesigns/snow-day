// Home from outside: from the road, up the driveway, and with the garage door up. node home.mjs [storm] [size]
import * as THREE from 'three';
import { stopAt } from '../../src/core/places';
import { letOut, townOf } from '../../src/core/roam';
import { shutDoor } from '../../src/core/storeDoor';
import { lotAt, placeOf, toTown, toYard } from '../../src/core/town';
import type { RideId } from '../../src/data';
import { Rig } from './rig';

const size = Number(process.argv[3] ?? 1);
const r = new Rig(912 * size, 412 * size, 'phone', process.argv[2] ?? 'fresh', 'single');
const at = placeOf(r.data, 'single');
const mark = r.data.town.landmarks.find((m) => m.id === 'home');
if (!mark) throw new Error('No home');
const lot = lotAt(r.data.town, mark);
const own = (x: number, y: number, z: number): THREE.Vector3 => {
  const p = toYard(at, toTown(lot, { x, z }));
  return new THREE.Vector3(p.x, y, p.z);
};
const from = (name: string, a: [number, number, number], b: [number, number, number], fov = 60) => {
  r.view.still(r.state, own(...a), own(...b), fov);
  r.grab(`home-${name}`);
  console.log(name, r.view.cost);
};
from('1road', [2, 1.7, 20], [0, 2, 0], 60);
from('2west', [-13, 1.7, 15], [0, 1.8, 0], 55);
from('3near', [3.4, 1.65, 10.5], [3.6, 1.7, 3], 62);
if (!r.state.town) letOut(r.state, r.data, townOf(r.data));
const { town } = r.state;
if (!town) throw new Error('Not out');
const drive = (is: RideId): void => {
  r.state.motor = stopAt(r.data, 'home', is);
};
town.home = shutDoor();
r.view.carry({ tools: ['red', 'pusher', 'steel', 'brush'], load: ['red'] });
for (const open of [0, 0.3, 0.5, 1]) {
  town.home.open = open;
  from(`4door${String(open)}`, [5.4, 1.65, 9.5], [5, 1.3, 2], 62);
  from(`7road${String(open)}`, [1.5, 1.7, 18], [4, 1.4, 0], 55);
}
from('8in', [6.3, 1.65, 6.2], [4.6, 1.2, -2], 70);
drive('car');
from('5car', [9.5, 1.65, 13], [4, 1.2, 4], 55);
drive('truck');
from('6truck', [9.5, 1.65, 13], [4, 1.2, 4], 55);
