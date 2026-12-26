// How the ice looks as it comes loose: cracked a little at one end of the patch and right through at the other.
import { data, Rig } from './rig';
import { restart } from '../../src/core/state';
const id = process.argv[2] ?? 'fresh';
const r = new Rig(1400, 800, 'phone', id);
const { patch } = data.ice;
const { snow } = r.state;
restart(r.state, data, 'shots', snow.storm, true);
const ice = snow.ice.slice();
snow.wipe({ x: patch.x, z: patch.z, w: 1.3, d: patch.d + 1 });
snow.ice.set(ice);
snow.plates.forEach((p, n) => {
  snow.loose[n] = Math.min(0.99, Math.max(0, (patch.z + 1 - p.z) / 2));
});
r.put(patch.x + 0.1, patch.z + 2.1)
  .look(0, -42)
  .run(0.4)
  .save(`cracks-${id}`);
