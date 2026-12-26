// Working on the steps: from the walk, from the landing looking down, and the finish.
// node onsteps.mjs [storm]
import { Rig } from './rig';
import { walkLegs } from '../../src/core/ground';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(912, 411, 'phone', id, 'steps');
const { yard } = r.data;
const { steps, path, legs } = yard;
if (!steps) throw new Error('no steps');
const { snow } = r.state;
for (const leg of [path, ...legs]) snow.wipe(leg);
// The left half of the lower steps is done.
snow.wipe({ x: steps.x - 0.45, z: steps.z - 0.54, w: 0.8, d: 1.08 });
for (const x of [-7.6, -7.8, -7.4, -7.7]) snow.add(x, steps.z - 0.1 + x * 0.1 + 0.7, 0.3, 0.045);
for (let i = 0; i < 90; i++) snow.settle();
r.put(steps.x + 0.25, steps.z + 0.8)
  .look(4, -32)
  .run(0.5);
r.face(steps.x + 0.35, 0.3, steps.z - 0.2)
  .run(0.55, { main: true })
  .save(`onsteps-${id}-0`);
r.run(0.7).look(60, -20).run(0.5).save(`onsteps-${id}-1`);
r.run(0.1, { main: false }).run(1);
for (const leg of walkLegs(yard)) snow.wipe(leg);
r.put(steps.x + 0.2, steps.z - 1.6)
  .look(168, -26)
  .run(0.4)
  .save(`onsteps-${id}-2`);
r.put(-3.6, 0.6).look(-32, -10).run(0.4).save(`onsteps-${id}-3`);
