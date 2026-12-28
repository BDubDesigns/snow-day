// Room to walk and shovel behind the car, at every house that has one. node behindcar.mjs
import { Rig } from './rig';

for (const house of ['short', 'steps', 'drive']) {
  const r = new Rig(600, 400, 'phone', 'fresh', house);
  r.put(5.4, -5.5).face(8.4, 0.3, -5.2).run(0.3).save(`behindcar-${house}-0`);
  r.put(3.9, -1.2).face(7.2, 0.6, -5.2).run(0.3).save(`behindcar-${house}-1`);
}
