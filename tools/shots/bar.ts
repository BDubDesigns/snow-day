// The bar on the main street, from the road out front and from down the street. node bar.mjs [storm]
import { letOut, townOf } from '../../src/core/roam';
import { placeOf, toYard } from '../../src/core/town';
import { data, Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const from = 'steps';
const r = new Rig(1200, 540, 'phone', id, from);
letOut(r.state, r.data, townOf(data));
const at = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({
  ...toYard(placeOf(data, from), { x, z }),
  y,
});
const { at: mid = 0 } = data.town.landmarks.find((l) => l.id === 'bar') ?? {};
for (const [name, x, z, tx, y, tz, deg] of [
  ['road', 3.6, mid - 4, -12, 2.1, mid - 5, 66],
  ['near', 1.5, mid + 1, -16.4, 3, mid, 24],
  ['down', 2, mid + 46, -16.4, 3, mid, 40],
  ['up', 2.4, mid - 34, -9, 1.6, mid - 6, 50],
  ['walk', -8.3, mid + 9, -5.5, 0.9, mid - 3, 56],
  ['lot', -5.5, mid - 27, -14, 1.2, mid - 10, 60],
  ['sign', 0.5, mid - 7.6, -12, 2.4, mid - 7.6, 34],
] as const) {
  Object.assign(r.state.player, at(x, 0, z));
  r.view.still(r.state, at(x, 1.7, z), at(tx, y, tz), deg);
  r.grab(`bar-${name}`);
}
