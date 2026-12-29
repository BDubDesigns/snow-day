// The plow, out on roads nobody has cleared: the blade, a lane down the main street, and a long stretch for what it
// costs. node plow.mjs [storm] [long]
import { behind, parkedAt, standing } from '../../src/core/drive';
import { newPlow, pileHigh } from '../../src/core/plow';
import { cross, crossing, letOut, townOf } from '../../src/core/roam';
import type { Input } from '../../src/core/state';
import { stormOf } from '../../src/core/storm';
import { Yards } from '../../src/yards';
import { data, Rig } from './rig';

const [id = 'fresh', what = 'looks'] = process.argv.slice(2);
const r =
  what === 'close'
    ? new Rig(1600, 900, 'phone', id, 'hall')
    : new Rig(912, 411, 'phone', id, 'hall');
const { state, view } = r;
const storm = stormOf(r.data, id);
state.snow.snowedIn = true;
state.snow.fall(storm, false);
const yards = new Yards(data, view, { data: r.data, snow: state.snow, car: state.car }, 'hall');
letOut(state, r.data, townOf(data, true));
const began = performance.now();
yards.begin('hall', { storm, icy: false, everyYard: true, snowedIn: true });
console.log('ground ms', (performance.now() - began).toFixed(0));
state.plow = newPlow(data, 'truck');
state.motor = standing({ x: 2.6, z: 60 }, 0, 'truck');
for (let i = 0; i < 3000; i++) {
  yards.work(state, 4);
  if (i % 40 === 0) await new Promise((go) => setTimeout(go, 1));
}
let took: number[] = [];
/** Drives on along a line, looking the way the real controls do. */
const go = (
  s: number,
  change: Partial<Input>,
  line?: { x: number } | { z: number; east: boolean },
): void => {
  for (let t = 0; t < s; t += 1 / 60) {
    const m = state.motor;
    if (!m) return;
    let moveX = 0;
    if (line) {
      const north = 'x' in line;
      const off = north ? line.x - m.x : line.east ? line.z - m.z : m.z - line.z;
      const want = north
        ? Math.atan2(off, 7)
        : (line.east ? 1 : -1) * (Math.PI / 2) + Math.atan2(off, 7);
      moveX = Math.max(
        -1,
        Math.min(1, Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw)) * 3),
      );
    }
    r.input = {
      ...r.input,
      gas: 0,
      slide: false,
      blade: false,
      bladeLeft: false,
      bladeRight: false,
      moveX,
      ...change,
    };
    const a = performance.now();
    r.run(1 / 60);
    const next = crossing(state, r.data);
    const over = next === null ? null : cross(state, next);
    if (over) {
      r.data = over.data;
      r.input = { ...r.input, yaw: state.player.yaw };
      view.cross(over);
    }
    if (state.town) {
      const by = behind(m, state.town.place) - r.input.yaw;
      r.input.yaw += Math.atan2(Math.sin(by), Math.cos(by)) * (1 - Math.exp(-3.4 / 60));
      r.input.pitch = (-9 * Math.PI) / 180;
    }
    took.push(performance.now() - a);
  }
};
const shoot = (name: string): void => {
  r.save(`plow-${what === 'looks' ? id : what}-${name}`);
  const { motor: m, plow } = state;
  took.sort((a, b) => b - a);
  const mean = took.reduce((sum, v) => sum + v, 0) / Math.max(1, took.length);
  console.log(
    name.padEnd(10),
    view.cost,
    m && `${(Math.hypot(m.vx, m.vz) * 2.237).toFixed(0)} mph`,
    plow &&
      `${plow.kg.toFixed(0)} kg, ${[...plow.load].map((v) => (pileHigh(data, v) * 100).toFixed(0)).join(' ')} cm`,
    `ms a frame, no drawing: ${mean.toFixed(2)}, worst ${took
      .slice(0, 3)
      .map((v) => v.toFixed(1))
      .join(' ')}`,
  );
  took = [];
};
const put = (x: number, z: number, yawDeg: number): void => {
  state.motor = standing({ x, z }, (yawDeg * Math.PI) / 180, 'truck');
  state.motor.on = true;
  if (state.town) r.input.yaw = behind(state.motor, state.town.place);
  go(0.3, {});
};
put(2.6, 60, 0);
go(0.8, {});
shoot('ready');
if (what === 'looks') {
  go(0.05, { blade: true });
  go(5, { gas: 1 }, { x: 2.6 });
  shoot('lane');
  go(2.5, { gas: 1 }, { x: 2.6 });
  // Swung round to look back along it, and from the side.
  r.input.yaw += Math.PI - 0.5;
  r.input.pitch = -0.22;
  r.run(0.02);
  shoot('back');
  r.input.yaw -= Math.PI / 2 + 0.55;
  r.input.pitch = -0.2;
  r.run(0.02);
  shoot('side');
  put(4.4, 40, 0);
  go(4, { gas: 1 }, { x: 4.4 });
  shoot('second');
  put(-78.4, -240, 0);
  go(5, { gas: 1 }, { x: -78.4 });
  shoot('link');
  go(0.05, { bladeLeft: true });
  go(0.2, { gas: 1 }, { x: -78.4 });
  go(0.05, { bladeLeft: true });
  go(3, { gas: 1 }, { x: -78.4 });
  shoot('left');
}

if (what === 'close') {
  const round = (name: string, yaw: number, pitch: number): void => {
    const was = { ...r.input };
    r.input.yaw += yaw;
    r.input.pitch = pitch;
    r.run(0.02);
    shoot(name);
    r.input = was;
  };
  round('up', Math.PI - 0.7, -0.2);
  go(0.05, { blade: true });
  go(4, { gas: 1 }, { x: 2.6 });
  round('front', Math.PI - 0.7, -0.2);
  round('right', -Math.PI / 2, -0.3);
  round('lee', -0.5, -0.35);
  go(0.05, { bladeLeft: true });
  go(2.5, { gas: 1 }, { x: 2.6 });
  round('straight', Math.PI - 0.6, -0.25);
}

if (what === 'long' || what === 'cruise') {
  // Both sides of the main street, end to end, then what it costs to look down it.
  const look = (name: string): void => {
    put(2.6, 40, 0);
    r.input.pitch = (-9 * Math.PI) / 180;
    go(0.2, {});
    shoot(name);
  };
  look('before');
  let m = 0;
  for (const x of [1.2, 3, 4.4]) {
    put(x, 62, 0);
    go(0.05, { blade: what === 'long' && !state.plow.down });
    const from = state.motor.z;
    go(17, { gas: what === 'long' ? 1 : 0.6 }, { x });
    m += from - state.motor.z;
    shoot(`pass ${String(x)}`);
  }
  const { roads } = state.town?.snow ?? {};
  const kept = [...(roads?.chunks.values() ?? [])];
  console.log(
    m.toFixed(0),
    'm plowed,',
    kept.filter((c) => c.touched).length,
    'of',
    kept.length,
    'squares touched',
  );
  go(0.05, { blade: true });
  look('after');
}

if (what === 'parked') {
  // As it's found, out front, with the car behind it.
  state.motor = parkedAt(data, 'hall', 'truck', 0);
  state.others = [parkedAt(data, 'hall', 'car', 1)];
  const eye = (name: string, x: number, z: number, yaw: number, pitch: number): void => {
    Object.assign(state.player, { x, z });
    r.input.yaw = (yaw * Math.PI) / 180;
    r.input.pitch = (pitch * Math.PI) / 180;
    r.run(0.4);
    shoot(name);
  };
  eye('gate', 0, 9.5, 180, -8);
  eye('walk', -1.5, 13, 262, -10);
}
