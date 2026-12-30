// The same pile pushed over again and again: what it costs, and what it looks like. In front of the town hall, or
// `road`: up the street, where nobody has a yard.
// node stack.mjs [storm] [passes] [look] [metres between passes] [hall|road] [phone|pc]
import { behind, parkedAt, standing } from '../../src/core/drive';
import { newPlow } from '../../src/core/plow';
import { cross, crossing, letOut, townOf } from '../../src/core/roam';
import { step } from '../../src/core/step';
import { stormOf } from '../../src/core/storm';
import { Yards } from '../../src/yards';
import { data, Rig } from './rig';

const [id = 'deep', many = '5', how, step1 = '1.2', where = 'hall', tier = 'phone'] =
  process.argv.slice(2);
const on = tier === 'pc' ? 'pc' : 'phone';
const shot = how === 'look';
const r = shot ? new Rig(1600, 900, on, id, 'hall') : new Rig(912, 411, on, id, 'hall');
const { state, view } = r;
const storm = stormOf(r.data, id);
state.snow.snowedIn = true;
state.snow.fall(storm, false);
const yards = new Yards(data, view, { data: r.data, snow: state.snow, car: state.car }, 'hall');
letOut(state, r.data, townOf(data, true));
const began = performance.now();
yards.begin('hall', { storm, icy: false, everyYard: true, snowedIn: true });
// The yard was dressed before anybody said its road isn't plowed.
view.move(state, r.data);
console.log('ground ms', (performance.now() - began).toFixed(0));
state.plow = newPlow(data, 'truck');
state.motor = standing({ x: 2.6, z: 60 }, 0, 'truck');
for (let i = 0; i < 3000; i++) {
  yards.work(state, 4);
  if (i % 40 === 0) await new Promise((go) => setTimeout(go, 1));
}

/** Where it sets off from, always heading south with the snow going over to the right: across the road. */
const FROM = where === 'road' ? { x: 3, z: 44 } : { x: 3, z: -42 };
/** The stretch that's measured. */
const [NEAR, FAR] = where === 'road' ? [50, 58] : [-33, -9];
/** Which way to look, and how far down, with the truck in the middle (radians on from straight ahead). */
const VIEWS = [
  ['behind', 0, -0.2],
  ['side', -Math.PI / 2 + 0.35, -0.12],
  ['back', Math.PI - 0.6, -0.2],
  ['above', 0.12, -1.15],
] as const;
const now = (): number => performance.now();
const all = { cells: 0, rows: 0 };
const seen = new Set<unknown>();
/** Counts the snow that has to be written out again for the graphics chip. */
const watch = (): void => {
  for (const snow of [state.snow, ...[...(state.town?.kept.values() ?? [])].map((k) => k.snow)]) {
    if (seen.has(snow)) continue;
    seen.add(snow);
    const take = snow.takeChanged.bind(snow);
    snow.takeChanged = () => {
      const got = take();
      for (const p of got) {
        all.cells += (p.i1 - p.i0 + 19) * (p.j1 - p.j0 + 19);
        all.rows += p.j1 - p.j0 + 19;
      }
      return got;
    };
  }
};
const at = (list: number[], share: number): string =>
  (list[Math.min(list.length - 1, Math.floor(list.length * share))] ?? 0).toFixed(1);
/** How high it stands along the crest, and how much that changes in 10 cm. */
const crest = (from: number, to: number, x0: number, x1: number): string => {
  const roads = state.town?.snow;
  const deep = (x: number, z: number): number =>
    roads ? (roads.yards(x, z) ?? roads.at(state.snow.under, x, z).deep) : 0;
  const tops: number[] = [];
  for (let z = from; z < to; z += 0.1) {
    let top = 0;
    for (let x = x0; x < x1; x += 0.1) top = Math.max(top, deep(x, z));
    tops.push(top);
  }
  let jag = 0;
  for (let i = 1; i < tops.length; i++)
    jag += Math.abs((tops[i] as number) - (tops[i - 1] as number));
  const mean = tops.reduce((s, v) => s + v, 0) / tops.length;
  return `crest ${mean.toFixed(2)} m, most ${Math.max(...tops).toFixed(2)}, ${((jag / tops.length) * 100).toFixed(2)} cm a 10 cm`;
};
for (let pass = 0; pass < Number(many); pass++) {
  const x = FROM.x - pass * Number(step1);
  const m = standing({ x, z: FROM.z }, Math.PI, 'truck');
  m.on = true;
  state.motor = m;
  state.plow.was = null;
  if (state.town) r.input.yaw = behind(m, state.town.place);
  r.run(0.1, { gas: 0, blade: false });
  if (!state.plow.down) r.run(1 / 60, { blade: true });
  r.run(0.6, { blade: false });
  const [rules, draws, frames, cells]: number[][] = [[], [], [], []] as never;
  const z0 = m.z;
  for (let t = 0; t < 9; t += 1 / 60) {
    const off = Math.PI - Math.atan2(x - m.x, 7) - m.yaw;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    r.input = { ...r.input, gas: 1, moveX: Math.max(-1, Math.min(1, turn * 3)) };
    watch();
    all.cells = all.rows = 0;
    const a = now();
    step(state, r.input, 1 / 60 + 1e-6, r.data);
    // Halfway along, with snow rolling off the end of the blade.
    if (shot && (pass === 2 || pass === 0) && Math.abs(t - 4.5) < 1 / 120) {
      const { yaw, pitch } = r.input;
      for (const [name, by, down] of [
        ['pushing', Math.PI - 0.75, -0.18],
        ['pushing-beside', 1.1, -0.18],
        ['pushing-above', 0.12, -1.15],
        ['pushing-behind', 0.25, -0.55],
        ['pushing-edge', 0, -0.85],
      ] as const) {
        r.input = { ...r.input, yaw: yaw + by, pitch: down };
        r.run(1 / 60);
        r.save(`stack-${name}${pass ? '' : '-first'}`);
      }
      r.input = { ...r.input, yaw, pitch };
    }
    const next = crossing(state, r.data);
    const over = next === null ? null : cross(state, next);
    const b = now();
    if (over) {
      r.data = over.data;
      r.input = { ...r.input, yaw: state.player.yaw };
      view.cross(over);
    }
    if (state.town) r.input.yaw = behind(m, state.town.place);
    view.react(state.events.splice(0));
    const c = now();
    view.render(state, 1 / 60, false);
    const d = now();
    rules?.push(b - a);
    draws?.push(d - c);
    frames?.push(b - a + d - c);
    cells?.push(all.cells / 1000);
  }
  for (const list of [rules, draws, frames, cells]) list?.sort((p, q) => p - q);
  console.log(
    `pass ${pass + 1}: ${(m.z - z0).toFixed(0)} m,`,
    crest(NEAR, Math.min(m.z, FAR), x - 4, x + 0.5),
    `| rules ms ${at(rules ?? [], 0.5)} ${at(rules ?? [], 0.95)} ${at(rules ?? [], 1)}`,
    `| view ms ${at(draws ?? [], 0.5)} ${at(draws ?? [], 0.95)} ${at(draws ?? [], 1)}`,
    `| squares written, k ${at(cells ?? [], 0.5)} ${at(cells ?? [], 0.95)}`,
  );
  console.log('  whole frame', at(frames ?? [], 0.5), at(frames ?? [], 0.95), at(frames ?? [], 1));
  if (!shot) continue;
  const ahead = r.input.yaw;
  for (const [name, yaw, pitch] of VIEWS) {
    r.input = { ...r.input, gas: 0, yaw: ahead + yaw, pitch };
    r.run(0.05);
    r.save(`stack-${name}-${pass + 1}`);
    console.log(name, view.cost);
  }
}
