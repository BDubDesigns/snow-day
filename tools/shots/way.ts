// The way there, on the road: over snow, over a plowed road and in the dim of an early morning.
// node way.mjs [colour as hex] [how strong] [how much it glows]
import { behind, parkedAt } from '../../src/core/drive';
import { headFor } from '../../src/core/gps';
import { letOut, townOf } from '../../src/core/roam';
import { stormOf } from '../../src/core/storm';
import type { SkyHour } from '../../src/data';
import { Yards } from '../../src/yards';
import { data, Rig } from './rig';

const [hex = '', strong = '', glow = ''] = process.argv.slice(2);
if (hex) Object.assign(data.gps.dye, { colour: parseInt(hex, 16) });
if (strong) Object.assign(data.gps.dye, { strong: Number(strong) });
if (glow) Object.assign(data.gps.dye, { glow: Number(glow) });
const tag = process.argv.slice(2).join('_') || 'now';
for (const [name, storm, hour, unplowed] of [
  ['plowed-morning', 'fresh', 'morning', false],
  ['snow-morning', 'fresh', 'morning', true],
  ['snow-midday', 'powder', 'midday', true],
  ['dim', 'fresh', 'sunrise', false],
  ['evening', 'fresh', 'evening', false],
  ['deep', 'deep', 'morning', true],
] as const) {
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
  state.motor = { ...parkedAt(data, 'hall', 'car'), on: true };
  if (state.town) state.town.gps.onRoad = true;
  headFor(state, 'single');
  r.run(0.3);
  const { town, motor } = state;
  if (!town || !motor) throw new Error('nowhere');
  const { path } = town.gps;
  const n = Math.min(24, path.length - 3);
  const [a, b] = [path[n], path[n + 2]];
  if (!a || !b) throw new Error('no way');
  Object.assign(motor, { x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, -(b.z - a.z)), vx: 0, vz: 0 });
  town.gps.at = n;
  r.input = { ...r.input, yaw: behind(motor, town.place), pitch: (-9 * Math.PI) / 180 };
  r.run(1.2);
  if (!town.gps.to) throw new Error('there already');
  r.save(`way-${tag}-${name}`);
}
