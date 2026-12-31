// The truck blower in the drift, from the board to the far side. node thrower.mjs [storm] [phone|pc] [seconds between]
import { behind, parkedOut } from '../../src/core/drive';
import { letOut, townOf } from '../../src/core/roam';
import { newRoute, startOut } from '../../src/core/route';
import { step } from '../../src/core/step';
import { stormOf } from '../../src/core/storm';
import { newThrower } from '../../src/core/thrower';
import { Yards } from '../../src/yards';
import { data, Rig } from './rig';

const [id = 'deep', tier = 'phone', every = '9', only = ''] = process.argv.slice(2);
const route = newRoute(data, 'drift');
const { house } = route.route;
const r = new Rig(1200, 540, tier === 'pc' ? 'pc' : 'phone', id, house);
const { state, view } = r;
const storm = stormOf(r.data, id);
state.snow.fall(storm, false);
const yards = new Yards(data, view, { data: r.data, snow: state.snow, car: state.car }, house);
letOut(state, r.data, townOf(data, 'loop'));
yards.begin(house, { storm, icy: false, everyYard: false, unplowed: 'loop' });
state.motor = parkedOut(data, house, ['truck', 'car'], true)[0] ?? null;
state.thrower = newThrower(data, 'truck');
state.route = route;
state.job.off = true;
startOut(state, route);
for (let i = 0; i < 3000; i++) {
  yards.work(state, 4);
  if (i % 40 === 0) await new Promise((go) => setTimeout(go, 1));
}
const times: number[] = [];
const heading = (x: number): number => {
  const m = state.motor;
  if (!m) return 0;
  const want = Math.atan2(x - m.x, -8);
  const by = want - m.yaw;
  return Math.max(-1, Math.min(1, Math.atan2(Math.sin(by), Math.cos(by)) * 2.5));
};
const save = (name: string, by = 0, pitch = -0.2): void => {
  if (!state.motor || !state.town || (only && !name.includes(only))) return;
  const { yaw, pitch: was } = r.input;
  r.input = { ...r.input, yaw: behind(state.motor, state.town.place) + by, pitch };
  for (let i = 0; i < 30; i++) {
    step(state, { ...r.input, gas: 0.6 }, 1 / 60 + 1e-6, r.data);
    view.react(state.events.splice(0));
    view.render(state, 1 / 60, i > 28);
  }
  r.save(`thrower-${name}`);
  r.input = { ...r.input, yaw, pitch: was };
};
const tick = (gas: number, moveX: number): void => {
  if (!state.motor || !state.town) return;
  r.input = { ...r.input, gas, moveX, yaw: behind(state.motor, state.town.place), pitch: -0.2 };
  const a = performance.now();
  step(state, r.input, 1 / 60 + 1e-6, r.data);
  const events = state.events.splice(0);
  for (const e of events)
    if (['through', 'opened', 'ready', 'tooDeep', 'checked'].includes(e.type))
      console.log(e.type, state.elapsedS.toFixed(1));
  view.react(events);
  view.render(state, 1 / 60, false);
  times.push(performance.now() - a);
};
const go = (seconds: number, x: number): void => {
  for (let t = 0; t < seconds; t += 1 / 60) tick(1, heading(x));
};
tick(0, 0);
save('1start');
go(3.5, 338.9);
save('2in');
save('2side', 1, -0.12);
go(Number(every), 338.9);
save('3deep');
save('3over', 0.5, -0.45);
save('3behind', Math.PI - 0.6, -0.25);
go(Number(every) * 2, 338.9);
save('4half');
save('4front', Math.PI + 0.4, -0.15);
times.sort((a, b) => a - b);
const at = (share: number): string => (times[Math.floor(times.length * share)] ?? 0).toFixed(1);
console.log('frame ms', at(0.5), at(0.95), at(0.99), JSON.stringify(view.cost), state.motor);
