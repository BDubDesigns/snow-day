// Pushing snow down some steps from the top, one push a step: what it looks like on the way, and the pile at the foot.
// node spill.mjs [storm] [tool] [house]
import { Rig } from './rig';
import { deepOf } from '../../src/core/ground';

const [id = 'fresh', tool = 'red', house = 'steps'] = process.argv.slice(2);
const r = new Rig(912, 411, 'phone', id, house);
const { yard } = r.data;
const { steps, path, legs } = yard;
if (!steps) throw new Error('no steps');
const { snow, player } = r.state;
player.shovel = tool as 'red';
for (const leg of [path, ...legs]) snow.wipe(leg);
const top = steps.z - deepOf(steps) + (yard.decks.length ? -0.3 : 0.3);
const name = `spill-${house}-${id}-${tool}`;
r.put(steps.x - 0.15, top)
  .look(180, -38)
  .run(0.5)
  .save(`${name}-0`);
for (const [n, s] of [0.24, 0.16, 0.16, 0.16, 0.16].entries())
  r.run(s, { main: true }).save(`${name}-1${'abcde'[n]}`);
r.run(0.5, { main: false });
for (const x of [0.45, 0.15, -0.45]) {
  r.put(steps.x + x, top)
    .look(180, -38)
    .run(0.1, { main: true })
    .run(1.1, { main: false });
}
r.put(steps.x - 0.15, steps.z - (steps.rises - 0.5) * steps.treadM)
  .look(180, -42)
  .run(0.3);
for (const [n, s] of [0.34, 0.14, 0.14, 0.2].entries())
  r.run(s, { main: true }).save(`${name}-2${'abcd'[n]}`);
r.run(1.2, { main: false });
// All the way down with the button held, and then back to look at it.
for (const x of [-0.45, -0.1, 0.3, 0.6]) {
  r.put(steps.x + x, top)
    .look(180, -44)
    .run(0.1)
    .run(4.5, { main: true, moveZ: 1 })
    .run(0.3, { main: false, moveZ: 0 });
}
r.put(steps.x + 1, steps.z + 2.6)
  .look(-18, -18)
  .run(0.6)
  .save(`${name}-3`);
