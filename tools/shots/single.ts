// The single wide: the way in, the walk, the front door, up close to the siding, and the finish.
// node single.mjs [storm] [part]
import { Rig } from './rig';
import { walkLegs } from '../../src/core/ground';

const id = process.argv[2] ?? 'fresh';
const part = process.argv[3] ?? 'far';
const r = new Rig(912, 411, 'phone', id, 'single');
const { path } = r.data.yard;
if (part === 'far') {
  r.look(0, -8).run(0.4).save(`single-${id}-0`);
  r.look(72, -14).run(0.4).save(`single-${id}-1`);
  r.look(-66, -12).run(0.4).save(`single-${id}-2`);
  r.put(5.3, 3.2).look(-48, -6).run(0.4).save(`single-${id}-3`);
} else {
  r.put(path.x, 3.4).look(0, 2).run(0.4).save(`single-${id}-4`);
  r.put(-3.6, 2.2).look(-24, 6).run(0.4).save(`single-${id}-5`);
  for (const leg of walkLegs(r.data.yard)) r.state.snow.wipe(leg);
  r.put(path.x, 7.9).look(0, -22).run(0.4).save(`single-${id}-6`);
  r.put(path.x + 0.1, 3.4)
    .look(170, -20)
    .run(0.4)
    .save(`single-${id}-7`);
}
