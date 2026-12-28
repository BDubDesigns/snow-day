// The town as it looks from each yard. node town.mjs <storm> <house> [size]
// Turns all the way round at the sidewalk, and once more from the front door.
import { Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const house = process.argv[3] ?? 'hall';
const size = Number(process.argv[4] ?? 1);
const r = new Rig(912 * size, 411 * size, 'phone', id, house);
const { spawn } = r.data.yard;
for (let yaw = 0; yaw < 360; yaw += 60)
  r.put(spawn.x, spawn.z)
    .look(yaw, 2)
    .run(0.3)
    .save(`town-${house}-${id}-${String(yaw)}`);
console.log(house, r.view.cost);
