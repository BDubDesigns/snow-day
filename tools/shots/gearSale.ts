// The plow or the blower for sale on the lot beside the bar, and on the truck once it's sold.
// node gearSale.mjs [plow|thrower] [storm]
import { newPlow } from '../../src/core/plow';
import { gearStand } from '../../src/core/gearSale';
import { stopAt } from '../../src/core/places';
import { letOut, townOf } from '../../src/core/roam';
import { newThrower } from '../../src/core/thrower';
import { lotAt, placeOf, toTown, toYard } from '../../src/core/town';
import { data, Rig } from './rig';

const what = process.argv[2] === 'thrower' ? 'thrower' : 'plow';
const r = new Rig(1200, 540, 'phone', process.argv[3] ?? 'fresh', 'steps');
letOut(r.state, r.data, townOf(data));
const mark = data.town.landmarks.find((m) => m.id === 'bar');
if (!mark) throw new Error('No bar');
const at = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({
  ...toYard(placeOf(data, 'steps'), toTown(lotAt(data.town, mark), { x, z })),
  y,
});
r.state.motor = stopAt(data, 'bar', 'truck');
r.state.sale = gearStand(data, what);
const { x, z } = data[what].sale.stands;
const from = (name: string, a: [number, number, number], b: [number, number, number], fov = 60) => {
  Object.assign(r.state.player, at(a[0], 0, a[2]));
  r.view.render(r.state, 1 / 60, false);
  r.view.still(r.state, at(...a), at(...b), fov);
  r.grab(`sale-${name}`);
};
from('1road', [x + 9, 1.65, 17], [x - 2, 1.2, z], 60);
from('2walk', [x + 1, 1.65, z + 5.5], [x, 0.7, z], 60);
from('3close', [x - 2.4, 1.65, z + 2.6], [x, 0.5, z], 60);
from('4back', [x + 2.6, 1.65, z - 3.2], [x, 0.5, z], 60);
from('5street', [6, 1.65, 19], [x - 3, 1.4, z], 60);
r.state.sale = null;
if (what === 'plow') r.state.plow = newPlow(data, 'truck');
else r.state.thrower = newThrower(data, 'truck');
Object.assign(r.state.motor, toTown(lotAt(data.town, mark), { x: x + 3, z: 14.7 }));
from('6sold', [x - 7, 1.65, 11.4], [x + 2.4, 0.9, 14.4], 50);
