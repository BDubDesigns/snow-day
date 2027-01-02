// A car and a snowman through a long lens, close up and as they're drawn from over the road, from the same
// spot just off the yard. node farcar.mjs <house> [brushed]
import { toTown, toYard, placeOf } from '../../src/core/town';
import { data, Rig } from './rig';

const id = process.argv[2] ?? 'short';
const r = new Rig(900, 450, 'phone', 'fresh', id);
const { car } = r.state;
if (process.argv[3]) {
  car.amount.forEach((_, k) => {
    if (k % car.cols > car.cols * 0.45) car.amount[k] = 0;
  });
  car.changed.top = true;
}
r.run(1);
const { x, z } = r.data.yard.boxes.car;
const man = r.state.snowman;
const { rows, cellM, midZM } = data.snow;
const { street = '', frontM = 0 } = data.town.homes.find((h) => h.house === id) ?? {};
const all = midZM + ((rows - 1) * cellM) / 2;
const off = (street === 'main' ? Math.min(all, frontM) : all) + 11;
const there = placeOf(data, id);
const from = (v: number): { x: number; y: number; z: number } => ({
  ...toYard(there, toTown(there, { x: 0, z: v })),
  y: 1.7,
});
for (const [what, at] of [
  ['car', { x, y: 0.7, z }] as const,
  ...(man ? [['man', { x: man.x, y: 0.95, z: man.z }] as const] : []),
])
  for (const how of ['far', 'near']) {
    // Whichever it was drawn as last, it stays that way at 11 m.
    for (const v of [how === 'far' ? off + 20 : off - 8, off]) {
      Object.assign(r.state.player, { ...from(v), y: 0 });
      r.view.still(r.state, from(v), at, 8);
    }
    r.grab(`farcar-${what}-${how}`);
  }
