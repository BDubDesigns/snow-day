// A shovel coming up at a porch's steps from the walk. node upstep.mjs [house] [tool]
import { Rig } from './rig';
import type { ShovelId } from '../../src/data';

const [, , house = 'short', tool = 'red'] = process.argv;
const r = new Rig(844, 390, 'phone', 'fresh', house);
const { steps, path } = r.data.yard;
if (!steps) throw new Error('no steps');
r.state.player.shovel = tool as ShovelId;
r.state.snow.wipe({ ...path, z: path.z + 1, d: path.d });
r.put(steps.x + 0.1, steps.z + 1.15);
r.face(steps.x, 0, steps.z + 0.1).run(0.4);
for (let i = 0; i < 4; i++)
  r.run(0.3, { main: true, moveZ: 0.5 }).save(`upstep-${tool}-${String(i)}`);
