// Whoever's out on their porch: node porch.mjs <hello|close|flinch|thanks|yard|stamp|road|cost>
import { behind, standing } from '../../src/core/drive';
import { pelted } from '../../src/core/neighbors';
import { letOut, townOf } from '../../src/core/roam';
import { Rig } from './rig';

const [, , what = 'hello', w = '900', h = '506'] = process.argv;
const r = new Rig(Number(w), Number(h), 'phone', 'fresh', 'short');
const { state, data } = r;
const [n] = state.neighbors;
if (!n) throw new Error('Nobody is out');
const face = (): Rig => r.face(n.x, n.y + 1.15, n.z);

if (what === 'hello') {
  r.put(-2.8, -2.4);
  face().run(0.6).save('porch-look');
  for (const s of [0.75, 0.5, 0.3, 0.5])
    face()
      .run(s)
      .save(`porch-hello${String(Math.round(n.s * 100))}`);
  face().run(3).save('porch-after');
}
if (what === 'close') {
  // Right up against them, which is where everybody goes first: looking up from in front, and from each side.
  const { onPorch } = data.people;
  for (const [name, x, z] of [
    ['front', -2.62, -4.55],
    ['left', -3.15, -4.75],
    ['right', -1.95, -4.75],
  ] as const) {
    r.put(x, z).run(0.1);
    r.face(n.x, n.y + 1.5 * (onPorch[0]?.build.tall ?? 1), n.z)
      .run(5)
      .save(`porch-close-${name}`);
  }
}
if (what === 'flinch') {
  r.put(-2.8, -2.4);
  face().run(5);
  pelted(state, data, n, 1);
  for (const s of [0.1, 0.15, 0.3, 0.5])
    face()
      .run(s)
      .save(`porch-duck${String(Math.round(n.s * 100))}`);
}
if (what === 'thanks') {
  r.put(-2.8, -2.4);
  face().run(5);
  Object.assign(n, { doing: 'wave', why: 'thanks', s: 0, forS: 3.2 });
  for (const s of [0.6, 0.35, 0.35, 1.3])
    face()
      .run(s)
      .save(`porch-thanks${String(Math.round(n.s * 100))}`);
}
if (what === 'yard') {
  // From where they start, and from halfway up the walk.
  r.run(1.7).save('porch-start');
  r.put(-3, 2.2);
  face().run(3).save('porch-walk');
}
if (what === 'stamp') {
  r.put(-2.6, -2.2);
  for (let i = 0; i < 6; i++)
    face()
      .run(i ? 0.2 : 8.05)
      .save(`porch-stamp${String(i)}`);
}
if (what === 'road') {
  // Past in the car, up the main street.
  letOut(state, data, townOf(data));
  state.motor = { ...standing({ x: -1.5, z: -100 }, Math.PI), on: true };
  for (let i = 0; i < 5000 && n.doing !== 'wave'; i++) drive();
  for (const name of ['a', 'b', 'c']) {
    for (let i = 0; i < 14; i++) drive();
    r.save(`porch-road-${name}`);
  }
}
function drive(): void {
  const { motor, town } = state;
  if (!motor || !town) return;
  r.run(1 / 60, { gas: 0.7, yaw: behind(motor, town.place), pitch: -0.12 });
}
if (what === 'cost') {
  // The yard with them out and waving, and the same without. Then the script's share, with nothing painted.
  const tell = (rig: Rig, name: string): void => {
    rig.put(-3, 2.2);
    rig.face(n.x, n.y + 1.15, n.z).run(3);
    const seen = new Set<string>();
    for (let i = 0; i < 24; i++) {
      if (rig.state.neighbors[0]) Object.assign(rig.state.neighbors[0], { doing: 'wave', s: 0.5 });
      rig.view.render(rig.state, 1 / 60);
      const { triangles, calls } = rig.view.cost;
      seen.add(`${String(triangles)} triangles in ${String(calls)} draws`);
    }
    const at = performance.now();
    for (let i = 0; i < 1500; i++) rig.view.render(rig.state, 1 / 60, false);
    const ms = (performance.now() - at) / 1500;
    console.log(name, [...seen].join(', '), `${ms.toFixed(3)} ms of script`);
  };
  tell(r, 'with  ');
  data.people.onPorch.length = 0;
  const alone = new Rig(Number(w), Number(h), 'phone', 'fresh', 'short');
  tell(alone, 'without');
  tell(r, 'with  ');
  tell(alone, 'without');
}
if (what === 'still') {
  // For showing people: from the foot of the walk, mid wave, with nobody's shovel in the way.
  r.put(6, 7);
  r.run(3);
  Object.assign(n, { doing: 'wave', why: 'thanks', s: 1.02, forS: 3.2, watching: true });
  r.put(-2.7, -1.6);
  for (let i = 0; i < 20; i++) r.view.render(state, 0.1, false);
  r.view.still(state, { x: -2.35, y: 1.62, z: -2.35 }, { x: -2.75, y: 1.3, z: -5.3 }, 46);
  r.grab('porch-still');
}
