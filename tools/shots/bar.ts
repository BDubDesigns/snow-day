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
for (const [name, x, z, deg] of [
  ['road', 1.5, mid + 3, 58],
  ['near', 1.5, mid + 1, 24],
  ['down', 2, mid + 46, 40],
  ['cars', -3.5, mid - 20, 50],
] as const) {
  Object.assign(r.state.player, at(x, 0, z));
  r.view.still(
    r.state,
    at(x, 1.7, z),
    name === 'cars' ? at(-15.5, 1.4, mid - 10.5) : at(-16.4, 3, mid),
    deg,
  );
  r.grab(`bar-${name}`);
}
