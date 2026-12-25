// Slush on the walk close up, slush thrown on the lawn, and dry snow thrown beside it to compare.
import { data, Rig } from './rig';
import { restart } from '../../src/core/state';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(912, 411, 'phone', id);
const { patch } = data.ice;
const { snow } = r.state;
restart(r.state, data, 'shots', snow.storm, true);
const box = { x: patch.x, z: patch.z, w: 1.24, d: patch.d + 1 };
const ice = snow.ice.slice();
snow.wipe(box);
snow.ice.set(ice);
for (let i = 0; i < 60; i++) for (const z of [3.4, 4.2, 5]) snow.scatter(-3, z, 0.75, 0.03, 0.05);
r.put(patch.x + 0.1, patch.z + 1.9)
  .look(0, -48)
  .run(16)
  .save(`sl-${id}-0`);
r.run(34).save(`sl-${id}-1`);
for (let i = 0; i < 5; i++) {
  snow.soak(-4.6 + Math.sin(i * 2) * 0.12, 4.4 + Math.cos(i * 3) * 0.12, 0.21, 0.006, 1);
  snow.add(-4.6 + Math.sin(i * 2) * 0.12, 3.2 + Math.cos(i * 3) * 0.12, 0.21, 0.006);
}
r.look(-55, -34).run(0.4).save(`sl-${id}-2`);
r.look(0, -48).run(1.6, { main: true }).save(`sl-${id}-3`);
