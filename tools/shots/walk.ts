// A walk through the town, from the brick porch over the road to the town hall and up the street, and how
// long each frame of it takes to work out. node walk.mjs <storm> [icy]
import * as THREE from 'three';
import { cross, crossing, letOut, townOf } from '../../src/core/roam';
import { placeOf, toTown, toYard } from '../../src/core/town';
import { stormOf } from '../../src/core/storm';
import { Yards } from '../../src/yards';
import { data, Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const icy = process.argv[3] === 'icy';
const r = new Rig(912, 411, 'phone', id, 'brick');
const { state, view } = r;
/** What was drawn in the last frame: the biggest things in it. */
const drawn = new Map<string, number>();
THREE.Object3D.prototype.onBeforeRender = function (_r, _s, _c, geometry) {
  if (!(this instanceof THREE.Mesh)) return;
  const g = geometry as THREE.InstancedBufferGeometry;
  const of = Math.min(g.drawRange.count, g.index?.count ?? g.getAttribute('position').count) / 3;
  const many =
    this instanceof THREE.InstancedMesh
      ? this.count
      : g.isInstancedBufferGeometry
        ? g.instanceCount
        : 1;
  let up: THREE.Object3D | null = this;
  const path: string[] = [];
  while (up?.parent) {
    path.push(String(up.parent.children.indexOf(up)));
    up = up.parent;
  }
  const name = path.reverse().slice(0, 4).join('.');
  drawn.set(name, (drawn.get(name) ?? 0) + of * many);
};
const pause = (): Promise<void> => new Promise((go) => setTimeout(go, 1));
const storm = stormOf(r.data, id);
state.snow.fall(storm, icy);
const yards = new Yards(data, view, { data: r.data, snow: state.snow, car: state.car }, 'brick');
letOut(state, r.data, townOf(data));
yards.begin('brick', { storm, icy, everyYard: true });

let worst: [number, string][] = [];
const time = <T>(what: string, f: () => T): T => {
  const a = performance.now();
  const out = f();
  worst.push([performance.now() - a, what]);
  return out;
};
const tell = (what: string): void => {
  worst.sort((a, b) => b[0] - a[0]);
  const top = worst.slice(0, 6).map(([ms, w]) => `${w} ${ms.toFixed(1)}`);
  console.log(what, worst.length, 'frames, worst (ms):', top.join(', '));
  worst = [];
};
// A single step of it at a time, so whatever takes long shows by itself.
const long: string[] = [];
for (let i = 0, idle = 0; idle < 400; i++) {
  const [a, kept] = [performance.now(), state.town?.kept.size];
  yards.work(state, 0);
  const ms = performance.now() - a;
  worst.push([ms, 'ready']);
  idle = ms < 0.02 ? idle + 1 : 0;
  if (ms > 2.5) long.push(`${String(kept)}:${String(i)} ${ms.toFixed(1)}`);
  if (i % 10 === 0) await pause();
}
console.log(long.join(' | '));
tell('getting ready:');

const facing = (deg: number): number => {
  const { x, z } = placeOf(data, state.town?.house ?? '').faces;
  return deg + (Math.atan2(x, z) * 180) / Math.PI;
};
const shoot = (name: string, deg: number, pitch = -2): void => {
  r.look(facing(deg), pitch).run(0.1).save(`walk-${id}-${name}`);
  const shaded = view.cost.triangles;
  view.render(state, 0);
  drawn.clear();
  view.render(state, 0);
  const { triangles, calls } = view.cost;
  const most = [...drawn].sort((x, y) => y[1] - x[1]).slice(0, 9);
  console.log(most.map(([k, v]) => `${k} ${String(Math.round(v / 1000))}k`).join(', '));
  console.log(
    name,
    state.town?.house,
    triangles,
    'triangles',
    calls,
    'calls',
    shaded,
    'the frame before',
  );
};
const to = (x: number, z: number): void => {
  for (let i = 0; i < 60 * 60; i++) {
    const goal = toYard(placeOf(data, state.town?.house ?? ''), { x, z });
    const [dx, dz] = [goal.x - state.player.x, goal.z - state.player.z];
    if (Math.hypot(dx, dz) < 0.25) return;
    r.input = { ...r.input, yaw: Math.atan2(dx, -dz), pitch: -0.05, moveZ: 1 };
    time('step', () => r.run(1 / 60));
    const next = crossing(state, r.data);
    const over = next === null ? null : cross(state, next);
    if (over) {
      r.data = over.data;
      time(`into ${over.to}`, () => {
        view.cross(over);
        view.render(state, 1 / 60, false);
      });
    }
  }
  r.input = { ...r.input, moveZ: 0 };
};
// Somebody's been busy: a path dug from the door out to the gate, with a wall of snow beside it.
const { snow } = state;
const { path, spawn } = r.data.yard;
for (let z = path.z - path.d / 2; z < path.z + path.d / 2 + 1; z += 0.5) {
  snow.wipe({ x: path.x, z, w: path.w, d: 0.52 });
  for (const side of [-1, 1]) snow.add(path.x + side * (path.w / 2 + 0.35), z, 0.25, 0.06);
}
snow.settle();
Object.assign(state.player, { x: path.x, z: spawn.z });
const gate = toTown(placeOf(data, 'brick'), { x: 0, z: 9 });
to(gate.x, gate.z);
shoot('gate', 90);
to(-1.2, gate.z);
r.input = { ...r.input, moveZ: 0 };
shoot('before', 90);
shoot('before-back', -90);
to(0.6, gate.z);
r.input = { ...r.input, moveZ: 0 };
shoot('after', 90);
shoot('after-back', -90);
to(8, -21);
r.input = { ...r.input, moveZ: 0 };
shoot('hall', 90, 6);
shoot('hall-back', -90);
to(-8.3, -40);
r.input = { ...r.input, moveZ: 0 };
shoot('corner', -90);
to(-8.3, -95);
r.input = { ...r.input, moveZ: 0 };
shoot('up', 0);
shoot('up-back', 180);
to(gate.x + 2, -27);
r.input = { ...r.input, moveZ: 0 };
shoot('again', -90, -14);
tell('walking:');
