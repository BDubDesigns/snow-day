// The steps up to a porch and whoever's on it: from the walk, from the foot of the steps, and from up on the boards.
// node porches.mjs [house]
import { deepOf, walkLegs } from '../../src/core/ground';
import { Rig } from './rig';

const house = process.argv[2] ?? 'short';
const r = new Rig(844, 390, 'phone', 'fresh', house);
const { steps, boxes } = r.data.yard;
const { porch } = boxes;
if (!steps || !porch) throw new Error('no steps');
const back = steps.z - deepOf(steps);
r.put(steps.x + 0.2, steps.z + 4.2);
r.face(porch.x + 0.5, 1.2, porch.z)
  .run(1.5)
  .save(`porches-${house}-0`);
r.put(steps.x + 0.1, steps.z + 1);
r.face(steps.x, 0.3, back).run(0.5).save(`porches-${house}-1`);
r.put(steps.x, back - 0.4)
  .look(180, -38)
  .run(0.5)
  .save(`porches-${house}-2`);
for (const leg of walkLegs(r.data.yard)) r.state.snow.wipe(leg);
r.put(steps.x - 0.3, steps.z + 1.7);
r.face(porch.x + 0.5, 0.9, porch.z)
  .run(1)
  .save(`porches-${house}-3`);
