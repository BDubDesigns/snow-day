// The parked car and the bare ground under it, in one storm. node bycar.mjs <fresh|powder|deep|wet>
import { data, Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(912, 411, 'phone', id);
const { x, z } = data.yard.boxes.car;
r.put(x - 2.6, z + 2.6)
  .face(x - 0.4, 0.2, z + 0.6)
  .run(0.4)
  .save(`car-${id}`);
