// How far things carry: down the main street, over the river woods and out across the fields. The same spots
// every time, so two versions can be laid side by side. node farlook.mjs <name> [storm]
import { letOut, townOf } from '../../src/core/roam';
import { stormOf } from '../../src/core/storm';
import { placeOf, toYard } from '../../src/core/town';
import { Yards } from '../../src/yards';
import { data, Rig } from './rig';

const [name = 'now', id = 'fresh'] = process.argv.slice(2);
const from = 'steps';
const r = new Rig(1200, 540, 'phone', id, from);
const { state, view } = r;
const yards = new Yards(data, view, { data: r.data, snow: state.snow, car: state.car }, from);
letOut(state, r.data, townOf(data));
yards.begin(from, { storm: stormOf(r.data, id), icy: false, everyYard: true });
for (let i = 0; i < 6000; i++) {
  yards.work(state, 4);
  if (i % 40 === 0) await new Promise((go) => setTimeout(go, 1));
}
const at = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({
  ...toYard(placeOf(data, from), { x, z }),
  y,
});
for (const [what, a, b] of [
  ['south', at(1, 2.4, -120), at(0, 2, 0)],
  ['river', at(1, 2.4, 20), at(10, 3, 100)],
  ['east', at(4, 1.7, -8), at(80, 3, 30)],
  ['fields', at(100, 2.4, -300), at(180, 4, -420)],
] as const) {
  Object.assign(state.player, { ...a, y: 0 });
  view.still(state, a, b, 58);
  console.log(what, view.cost);
  r.grab(`farlook-${name}-${what}`);
}
