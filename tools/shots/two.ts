// The way to the job and the way to somewhere they've picked, both on the road: along the same one, and where they part.
// node two.mjs <which of the looks>
import { behind, parkedAt } from '../../src/core/drive';
import { headFor, stopBy } from '../../src/core/gps';
import { letOut, townOf } from '../../src/core/roam';
import { stormOf } from '../../src/core/storm';
import type { SkyHour } from '../../src/data';
import { Yards } from '../../src/yards';
import { data, Rig } from './rig';

const looks = [
  ['plowed-morning', 'fresh', 'morning', false, 'home', 24],
  ['snow-midday', 'powder', 'midday', true, 'home', 24],
  ['evening', 'fresh', 'evening', false, 'home', 24],
  ['dim', 'fresh', 'sunrise', true, 'home', 24],
  ['part', 'fresh', 'morning', true, 'home', -9],
] as const;
const [which = '0'] = process.argv.slice(2);
const [name, storm, hour, unplowed, own, along] = looks[Number(which)] ?? looks[0];
const r = new Rig(740, 333, 'phone', storm, 'hall');
const { state, view } = r;
view.setHour(hour as SkyHour);
const yards = new Yards(data, view, { data: r.data, snow: state.snow, car: state.car }, 'hall');
letOut(state, r.data, townOf(data));
yards.begin('hall', { storm: stormOf(r.data, storm), icy: false, everyYard: true, unplowed });
for (let i = 0; i < 1500; i++) {
  yards.work(state, 4);
  if (i % 40 === 0) await new Promise((go) => setTimeout(go, 1));
}
const { town } = state;
if (!town) throw new Error('nowhere');
state.motor = { ...parkedAt(data, 'hall', 'car'), on: true };
town.gps.onRoad = town.own.onRoad = true;
headFor(state, 'single');
stopBy(state, own);
r.run(0.3);
const { path } = town.gps;
// Where theirs leaves the job's, or so far along.
const parts = path.findIndex(
  (p) => !town.own.path.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 1),
);
const n = along < 0 ? Math.max(0, parts + along) : along;
const [a, b] = [path[n], path[n + 2]];
if (!a || !b) throw new Error('no way');
console.log(name, 'same for', parts, 'of', path.length, town.own.path.length);
const { motor } = state;
Object.assign(motor, { x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, -(b.z - a.z)), vx: 0, vz: 0 });
town.gps.at = town.own.at = n;
r.input = { ...r.input, yaw: behind(motor, town.place), pitch: (-9 * Math.PI) / 180 };
r.run(1.2);
r.save(`two-${name}`);
