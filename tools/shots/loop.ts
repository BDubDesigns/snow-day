// The snowed-in loop, played from the start: at the board, through the pile, and round it twice. Also what it costs.
// node loop.mjs [storm] [phone|pc] [look]
import { behind } from '../../src/core/drive';
import { newPlow } from '../../src/core/plow';
import { letOut, townOf } from '../../src/core/roam';
import { newRoute, startOut } from '../../src/core/route';
import { parkedOut } from '../../src/core/drive';
import { step } from '../../src/core/step';
import { stormOf } from '../../src/core/storm';
import { Yards } from '../../src/yards';
import { data, Rig } from './rig';

const [id = 'deep', tier = 'phone', how = 'look'] = process.argv.slice(2);
const look = how === 'look';
const route = newRoute(data, 'loop');
const { house } = route.route;
const r = new Rig(look ? 1600 : 912, look ? 720 : 411, tier === 'pc' ? 'pc' : 'phone', id, house);
const { state, view } = r;
const storm = stormOf(r.data, id);
state.snow.fall(storm, false);
const yards = new Yards(data, view, { data: r.data, snow: state.snow, car: state.car }, house);
letOut(state, r.data, townOf(data, 'loop'));
const began = performance.now();
yards.begin(house, { storm, icy: false, everyYard: false, unplowed: 'loop' });
console.log('ground ms', (performance.now() - began).toFixed(0));
state.motor = parkedOut(data, house, ['truck', 'car'], true)[0] ?? null;
state.plow = newPlow(data, 'truck');
state.route = route;
state.job.off = true;
startOut(state, route);
for (let i = 0; i < 3000; i++) {
  yards.work(state, 4);
  if (i % 40 === 0) await new Promise((go) => setTimeout(go, 1));
}

const times: number[] = [];
let shots = 0;
const save = (name: string, by = 0, pitch = -0.2): void => {
  if (!look || !state.motor || !state.town) return;
  const { yaw, pitch: was } = r.input;
  r.input = { ...r.input, yaw: behind(state.motor, state.town.place) + by, pitch };
  view.render(state, 1 / 60, true);
  r.run(1 / 60, {}, 1);
  r.save(`loop-${String(++shots).padStart(2, '0')}-${name}`);
  r.input = { ...r.input, yaw, pitch: was };
};
const tick = (gas: number, moveX = 0, more = {}): void => {
  if (!state.motor || !state.town) return;
  r.input = {
    ...r.input,
    ...{ gas, moveX, blade: false, bladeLeft: false, bladeRight: false, board: false, ...more },
    yaw: behind(state.motor, state.town.place),
    pitch: -0.2,
  };
  const a = performance.now();
  step(state, r.input, 1 / 60 + 1e-6, r.data);
  const events = state.events.splice(0);
  for (const e of events)
    if (e.type === 'rammed' || e.type === 'checked' || e.type === 'ready')
      console.log(e.type, state.elapsedS.toFixed(1), JSON.stringify(e));
  view.react(events);
  view.render(state, 1 / 60, false);
  times.push(performance.now() - a);
};
const heading = (x: number, z: number): number => {
  const m = state.motor;
  if (!m) return 0;
  const off = Math.atan2(x - m.x, -(z - m.z)) - m.yaw;
  return Math.max(-1, Math.min(1, Math.atan2(Math.sin(off), Math.cos(off)) * 2.5));
};
const rest = (s: number): void => {
  for (let t = 0; t < s; t += 1 / 60) tick(0);
};

rest(1.2);
save('start');
save('start-beside', 1.1, -0.12);
let hits = 0;
let since = 0;
for (let t = 0; t < 70 && !route.job.lines[0]?.checked; t += 1 / 60) {
  const m = state.motor;
  if (!m) break;
  since += 1 / 60;
  const was = state.plow?.hitS ?? 0;
  tick(1, heading(340, m.z + 8));
  if (t > 0.9 && t < 0.92) save('board');
  if ((state.plow?.hitS ?? 9) < was && was > 0.4) {
    hits++;
    since = 0;
    if (hits <= 2) {
      save(`hit-${hits}`);
      for (let i = 0; i < 9; i++) tick(0);
      save(`hit-${hits}-after`);
      save(`hit-${hits}-side`, 0.9, -0.15);
    }
    for (let s = 0; s < 1.5; s += 1 / 60) tick(-1);
  } else if (since > 4) {
    since = 0;
    for (let s = 0; s < 1.5; s += 1 / 60) tick(-1);
  }
}
console.log('through after', hits, 'hits,', state.elapsedS.toFixed(1), 's');
save('through');
save('through-back', Math.PI - 0.5, -0.2);
const follow = (points: [number, number][]): void => {
  for (const [x, z] of points)
    for (let t = 0; t < 40; t += 1 / 60) {
      const m = state.motor;
      if (!m) return;
      const far = Math.hypot(x - m.x, z - m.z);
      if (far < 4.2) break;
      const v = Math.hypot(m.vx, m.vz);
      tick(v < (far < 11 ? 4 : 7.5) ? 1 : 0, heading(x, z));
    }
};
follow([[339, -165]]);
save('spur');
follow([
  [339, -129],
  [305, -129],
  [305, -90],
]);
save('lap-1');
save('lap-1-above', 0.1, -1.1);
follow([
  [305, -51],
  [375, -51],
  [375, -129],
  [330, -129],
]);
tick(0, 0, { bladeLeft: true });
tick(0);
tick(0, 0, { bladeLeft: true });
follow([
  [307, -127],
  [307, -90],
]);
save('lap-2');
save('lap-2-back', Math.PI - 0.4, -0.25);
follow([
  [307, -53],
  [373, -53],
  [373, -127],
  [341, -127],
]);
save('home');
follow([[341, -196]]);
save('out');
console.log(JSON.stringify(route.job.lines), route.job.ready, state.elapsedS.toFixed(1), 's');
times.sort((a, b) => a - b);
const at = (share: number): string => (times[Math.floor(times.length * share)] ?? 0).toFixed(1);
console.log('whole frame ms', at(0.5), at(0.95), at(0.99), at(0.9999), JSON.stringify(view.cost));
