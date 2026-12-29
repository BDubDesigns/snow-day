// The truck for sale on the store's lot, the way they'd come up on it. node truckLot.mjs [storm] [size]
import * as THREE from 'three';
import { forSaleAt } from '../../src/core/drive';
import { letOut, townOf } from '../../src/core/roam';
import { lotAt, placeOf, toTown, toYard } from '../../src/core/town';
import { comeOut } from '../../src/core/storeDoor';
import { Rig } from './rig';

const size = Number(process.argv[3] ?? 1);
const r = new Rig(912 * size, 420 * size, 'phone', process.argv[2] ?? 'fresh', 'hall');
const home = placeOf(r.data, 'hall');
const mark = r.data.town.landmarks.find((m) => m.id === 'store');
if (!mark) throw new Error('No store');
const store = lotAt(r.data.town, mark);
const own = (x: number, y: number, z: number): THREE.Vector3 => {
  const at = toYard(home, toTown(store, { x, z }));
  return new THREE.Vector3(at.x, y, at.z);
};
if (!r.state.town) letOut(r.state, r.data, townOf(r.data));
comeOut(r.state, r.data);
const from = (name: string, a: [number, number, number], b: [number, number, number], fov = 58) => {
  r.view.still(r.state, own(...a), own(...b), fov);
  r.grab(`lot-${name}`);
  console.log(name, r.view.cost);
};
from('0none', [9.4, 1.65, 13], [15, 1.1, 24], 64);
r.state.others = [forSaleAt(r.data, 'truck', 'sale')];
const { x, z } = r.data.vehicles.truck.stands;
from('1doors', [9.4, 1.65, 13], [x - 1.5, 1.1, z], 64);
from('2close', [x - 5, 1.65, z - 4.5], [x, 0.9, z], 60);
from('3sign', [x - 5.6, 1.5, z + 0.6], [x, 0.8, z], 48);
from('4road', [x + 16, 1.5, 37], [x - 3, 1.6, z - 4], 50);
from('5west', [x - 22, 1.5, 36], [x, 1.6, z - 3], 46);
from('6back', [x + 5.5, 1.65, z + 3.5], [x, 0.9, z], 60);
