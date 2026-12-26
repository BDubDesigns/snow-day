// One stroke of the brush across the hood, to see how each storm's snow moves. node brushpush.mjs <storm>
import { data, Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(912, 411, 'phone', id);
const { x, z } = data.yard.boxes.car;
r.run(0.05, { toolBack: true }).run(0.3, { toolBack: false });
r.put(x - 1.55, z + 1.45)
  .look(90, -34)
  .run(0.4)
  .run(0.3, { main: true });
for (let i = 0; i < 40; i++) r.look(90, -34 + i * 0.32).run(1 / 60);
r.save(`br-${id}-0`);
for (let i = 0; i < 40; i++) r.look(90, -21 + i * 0.2).run(1 / 60);
r.run(0.2).save(`br-${id}-1`);
