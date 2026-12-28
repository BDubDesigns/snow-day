// Each yard from the same spot just off its ground, as it's drawn from far and from near. The two should look
// alike, since that's where one takes over from the other. node swap.mjs <storm> <name> [house...]
import { letOut, townOf } from '../../src/core/roam';
import { stormOf } from '../../src/core/storm';
import { placeOf, toTown, toYard } from '../../src/core/town';
import { Yards } from '../../src/yards';
import { data, Rig } from './rig';

const [id = 'fresh', name = 'now', ...only] = process.argv.slice(2);
for (const { house } of data.town.homes) {
  if (only.length && !only.includes(house)) continue;
  // They live a good way off, so nothing about this yard is any different for being theirs.
  const from = house === 'single' ? 'hall' : 'single';
  const r = new Rig(1000, 450, 'phone', id, from);
  const { state, view } = r;
  const storm = stormOf(r.data, id);
  const yards = new Yards(data, view, { data: r.data, snow: state.snow, car: state.car }, from);
  letOut(state, r.data, townOf(data));
  yards.begin(from, { storm, icy: false, everyYard: true });
  for (let i = 0; i < 6000; i++) {
    yards.work(state, 4);
    if (i % 40 === 0) await new Promise((go) => setTimeout(go, 1));
  }
  const there = placeOf(data, house);
  const mine = placeOf(data, from);
  const stand = (z: number): void => {
    const at = toYard(mine, toTown(there, { x: 1.5, z }));
    const to = toYard(mine, toTown(there, { x: -0.5, z: 0 }));
    Object.assign(state.player, { x: at.x, z: at.z, y: 0.05 });
    r.face(to.x, 1.2, to.z);
    Object.assign(state.player, { yaw: r.input.yaw, pitch: r.input.pitch });
    view.render(state, 1 / 60);
    view.render(state, 1 / 60);
  };
  // It goes from one to the other 10 m off, and back again at 12.
  const { rows, cellM, midZM } = data.snow;
  const { street = '', frontM = 0 } = data.town.homes.find((h) => h.house === house) ?? {};
  // A narrow road is all in the yard, and only half of a wide one.
  const all = midZM + ((rows - 1) * cellM) / 2;
  const off = (street === 'main' ? Math.min(all, frontM) : all) + 11;
  stand(off + 12);
  stand(off);
  r.grab(`swap-${name}-${house}-far`);
  console.log(house, 'far', view.cost);
  stand(off - 6);
  stand(off);
  r.grab(`swap-${name}-${house}-near`);
  console.log(house, 'near', view.cost);
}
