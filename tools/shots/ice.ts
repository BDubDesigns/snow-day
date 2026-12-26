// The icy patch: bare, chopped with steel, chipped with plastic, salted, and gone to slush.
// node ice.mjs [storm]
import { data, Rig } from './rig';
import { restart } from '../../src/core/state';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(912, 411, 'phone', id);
const { patch } = data.ice;
const { snow } = r.state;
restart(r.state, data, 'shots', snow.storm, true);
const box = { x: patch.x, z: patch.z, w: 1.24, d: patch.d + 1 };
snow.wipe(box);
restart(r.state, data, 'shots', snow.storm, true);
const ice = snow.ice.slice();
snow.wipe(box);
snow.ice.set(ice);
r.put(patch.x + 0.1, patch.z + 2.3)
  .look(-2, -40)
  .run(0.4)
  .save(`ice-${id}-0`);
r.look(-2, -28).run(0.3).save(`ice-${id}-1`);
snow.crack(-3.1, 4.5, 0.21);
snow.crack(-2.85, 4.9, 0.21);
r.look(-2, -40).run(0.3).save(`ice-${id}-2`);
for (let i = 0; i < 60; i++) snow.scatter(-3.1, 3.6, 0.7, 0.02, 0.05);
r.look(-2, -34).run(0.3).save(`ice-${id}-3`);
r.run(22).save(`ice-${id}-4`);
r.run(30).save(`ice-${id}-5`);
