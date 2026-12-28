// New snow over a yard that's been dug: it should lie smooth, with nothing left of the old holes.
// node refall.mjs <name>
import { stormOf } from '../../src/core/storm';
import { Rig } from './rig';

const r = new Rig(1000, 450, 'phone', 'fresh', 'hall');
const { snow } = r.state;
const { path, spawn } = r.data.yard;
const z = path.z - 1;
r.put(spawn.x, spawn.z).face(path.x, 0, z).run(0.2);
snow.wipe({ x: path.x, z, w: path.w, d: 1.2 });
for (const side of [-1, 1]) snow.add(path.x + side * 1.6, z, 0.3, 0.1);
snow.settle();
// They stand well off, so the hole's drawn by the wide sheet and its tiles.
r.put(spawn.x, spawn.z)
  .face(path.x, 0.2, z)
  .run(0.3)
  .save(`refall-${process.argv[2] ?? ''}-dug`);
snow.fall(stormOf(r.data, 'deep'));
r.put(spawn.x, spawn.z - 1.2)
  .run(0.3)
  .save(`refall-${process.argv[2] ?? ''}-new`);
