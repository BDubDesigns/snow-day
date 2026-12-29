// The lot, from in the store and then from just outside, to see that they match. Argument: storm.
import { atHouse } from '../../src/core/house';
import { stopAt } from '../../src/core/places';
import { letOut, townOf } from '../../src/core/roam';
import { enterStore } from '../../src/core/store';
import { leaveStore, shutDoor } from '../../src/core/storeDoor';
import { lotAt, toTown, toYard } from '../../src/core/town';
import { data, Rig } from './rig';

const r = new Rig(915, 412, 'phone', process.argv[2] ?? 'fresh', 'hall');
const at = atHouse(data, 'hall');
letOut(r.state, at, townOf(data));
r.state.motor = stopAt(data, 'store');
const { town, player } = r.state;
const mark = data.town.landmarks.find((m) => m.id === 'store');
if (!town || !mark) throw new Error('No town');
const { store } = data;
/** Stands them out on the walk, as they'd come out of the doors. */
const outside = (): void => {
  Object.assign(town.door, { ...shutDoor(), inside: true, open: 1 });
  leaveStore(r.state, data);
};
outside();
for (let i = 0; i < 3; i++) r.view.render(r.state, 1 / 60, false);
const all = data.career.shop.map((w) => w.tool);
const from = (name: string, x: number, z: number, yawDeg: number, pitchDeg: number): void => {
  const s = enterStore(data);
  Object.assign(s, { x, z, yaw: (yawDeg * Math.PI) / 180, pitch: (pitchDeg * Math.PI) / 180 });
  r.view.visit(s, all);
  for (let i = 0; i < 40; i++) r.view.render(r.state, 1 / 60, false);
  r.save(`lookout-${name}`);
  console.log(name, r.view.cost);
};
from('1doors', store.door.x, 3, 180, 0);
from('2near', store.door.x, 5.9, 180, 0);
from('3side', 5.4, 3.6, 90, 4);
from('4left', store.door.x, 5.6, 215, 2);
from('5high', -4, 4.4, 180, 26);
from('6back', 1.3, -4.6, 172, 2);
r.view.visit(null);
outside();
r.input = { ...r.input, yaw: player.yaw, pitch: 0 };
r.view.render(r.state, 1 / 60, false);
r.save('lookout-7out');
console.log('from the walk', r.view.cost);
