// Home from inside the garage. node garage.mjs [car|truck] [hour] [phone|pc] [close]
import { stopAt } from '../../src/core/places';
import { wakeUp } from '../../src/core/garage';
import { letOut, townOf } from '../../src/core/roam';
import type { Hour, RideId, ToolId } from '../../src/data';
import { data, Rig } from './rig';

const is = (process.argv[2] ?? 'car') as RideId;
const r =
  process.argv[4] === 'pc'
    ? new Rig(1600, 720, 'pc')
    : new Rig(915, 412, 'phone', 'fresh', 'single');
r.view.setHour((process.argv[3] ?? 'morning') as Hour);
letOut(r.state, r.data, townOf(r.data));
r.state.motor = stopAt(r.data, 'home', is);
const all: ToolId[] =
  is === 'truck' ? ['red', 'pusher', 'steel', 'brush', 'salt'] : ['red', 'pusher', 'brush'];
const home = wakeUp(data);
const look = (
  name: string,
  load: ToolId[],
  x: number,
  z: number,
  yaw: number,
  pitch: number,
  wait = 90,
) => {
  Object.assign(home, { x, z, yaw: (yaw * Math.PI) / 180, pitch: (pitch * Math.PI) / 180 });
  const at = { homebody: home, tools: all, load, is, wanted: [] };
  r.view.stayHome(at);
  for (let i = 0; i < wait; i++) r.view.render(r.state, 1 / 60, false);
  r.save(`g-${is}-${name}`);
  console.log(name, r.view.cost);
};
const { start } = data.garage;
look('1wake', ['red'], start.x, start.z, start.yawDeg, start.pitchDeg);
if (process.argv[5] !== 'few') {
  look('2tools', ['red'], -0.6, 0.4, -90, -6);
  look('3bench', ['red'], 0.6, 0.6, -30, -8);
  look('4right', ['red'], -1, -0.4, 95, -8);
  look('5fly', all, -0.2, -1.2, 195, -8, 24);
}
look('6loaded', all, -0.9, 1.6, 185, -14);
look('6close', all, -1.15, 3.1, 180, -20);
look('7out', all, 0.6, -2.4, 168, -4);
r.view.stayHome(null);
r.save(`g-${is}-8yard`);
