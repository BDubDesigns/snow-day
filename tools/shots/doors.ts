// The store's doors, lit up for somebody who's looking for the way in, and the board at home. node doors.mjs [hour]
import { stopAt } from '../../src/core/places';
import { letOut, townOf } from '../../src/core/roam';
import { storeIn } from '../../src/core/storeDoor';
import { toTown, toYard } from '../../src/core/town';
import type { Hour } from '../../src/data';
import { data, Rig } from './rig';

const hour = (process.argv[2] ?? 'morning') as Hour;
const r = new Rig(844, 390, 'phone', 'fresh', 'hall');
r.view.setHour(hour);
letOut(r.state, r.data, townOf(r.data));
r.state.motor = stopAt(r.data, 'store', 'car');
const shop = storeIn(data);
if (!shop || !r.state.town) throw new Error('no store');
const place = r.state.town.place;
const at = (x: number, z: number) => toYard(place, toTown(shop.place, { x, z: shop.frontM + z }));
const { way } = data.store;
for (const [name, x, z] of [
  ['far', way.x - 8, 17],
  ['near', way.x + 1, 6],
] as const) {
  const p = at(x, z);
  const door = at(way.x, 0);
  Object.assign(r.state.player, { ...p, y: 0 });
  r.face(door.x, 1.5, door.z);
  r.view.seek('doors', 0.65);
  r.run(0.4);
  r.view.seek('doors', 0.001);
  r.save(`doors-${hour}-${name}`);
  console.log(name, JSON.stringify(r.view.seekAt(r.state)));
}
