// Their own car: getting in, along the main street, sliding round a corner and out through deep snow.
// node drive.mjs [storm] [truck]
import { behind, standing } from '../../src/core/drive';
import { cross, crossing, letOut, townOf } from '../../src/core/roam';
import { stormOf } from '../../src/core/storm';
import { parkedAt } from '../../src/core/drive';
import { Yards } from '../../src/yards';
import type { Input } from '../../src/core/state';
import { data, Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(912, 411, 'phone', id, 'hall');
const { state, view } = r;
const storm = stormOf(r.data, id);
const yards = new Yards(data, view, { data: r.data, snow: state.snow, car: state.car }, 'hall');
letOut(state, r.data, townOf(data));
yards.begin('hall', { storm, icy: false, everyYard: true });
state.motor = parkedAt(data, 'hall', process.argv[3] === 'truck' ? 'truck' : 'car');
for (let i = 0; i < 4000; i++) {
  yards.work(state, 4);
  if (i % 40 === 0) await new Promise((go) => setTimeout(go, 1));
}
let worst: number[] = [];
let most = { triangles: 0, calls: 0 };
/** Drives on, turning the view the way the real controls do. */
const go = (s: number, change: Partial<Input>, draw = false): void => {
  r.input = { ...r.input, moveX: 0, gas: 0, slide: false, grab: false, ...change };
  for (let t = 0; t < s; t += 1 / 60) {
    const a = performance.now();
    r.run(1 / 60);
    const next = crossing(state, r.data);
    const over = next === null ? null : cross(state, next);
    if (over) {
      r.data = over.data;
      r.input = { ...r.input, yaw: state.player.yaw };
      view.cross(over);
    }
    const { motor, town } = state;
    if (motor?.on && town) {
      const by = behind(motor, town.place) - r.input.yaw;
      r.input.yaw += Math.atan2(Math.sin(by), Math.cos(by)) * (1 - Math.exp(-3.4 / 60));
      r.input.pitch = (-9 * Math.PI) / 180;
    }
    worst.push(performance.now() - a);
    if (draw) {
      view.render(state, 0);
      const { triangles, calls } = view.cost;
      if (triangles > most.triangles) most = { triangles, calls };
    }
  }
};
const shoot = (name: string): void => {
  r.save(`drive-${id}-${name}`);
  const { motor: m } = state;
  worst.sort((a, b) => b - a);
  console.log(
    name,
    view.cost,
    'most',
    most,
    m && Math.hypot(m.vx, m.vz).toFixed(1),
    'slip',
    m?.aside.toFixed(1),
    'worst ms',
    worst.slice(0, 4).map((v) => v.toFixed(1)),
  );
  worst = [];
  most = { triangles: 0, calls: 0 };
};
const put = (x: number, z: number, yawDeg: number): void => {
  const { on = false, is = 'car' } = state.motor ?? {};
  state.motor = standing({ x, z }, (yawDeg * Math.PI) / 180, is);
  state.motor.on = on;
  go(0.2, {});
  r.input.yaw = behind(state.motor, state.town?.place ?? { x: 0, z: 0, faces: { x: 0, z: 1 } });
  go(0.1, {});
};
const { spawn } = r.data.yard;
r.put(spawn.x - 2, 10).look(200, -8);
go(0.1, {});
shoot('parked');
const m = state.motor;
if (m) m.on = true;
go(0.8, {});
shoot('in');
go(4, { gas: 1 });
shoot('street');
go(1, { gas: 1 }, true);
shoot('fast');
put(-90, -210, 90);
go(3, { gas: 1 });
go(0.8, { gas: 1, moveX: 1, slide: true });
shoot('slide');
go(0.7, { gas: 1, moveX: 0.4 });
shoot('drift');
put(-60, -535, 270);
go(3.5, { gas: 1 });
shoot('highway');
go(1.2, { gas: 1, moveX: -0.5 });
go(1.2, { gas: 1 });
shoot('field');
