// How often the shadows are drawn again, a second, on a 120 a second screen: standing in salt, and pushing.
// node shades.mjs
import { restart } from '../../src/core/state';
import { stormOf } from '../../src/core/storm';
import { Rig } from './rig';

const r = new Rig(64, 48, 'phone', 'deep', 'hall');
const count = (what: string, s: number): void => {
  let all = 0;
  const n = Math.round(s * 120);
  const least = Math.min(
    ...Array.from({ length: n }, () => {
      r.half();
      const { triangles } = r.view.cost;
      all += triangles;
      return triangles;
    }),
  );
  console.log(
    what,
    (all / n / 1000).toFixed(0),
    'k triangles a frame, at least',
    (least / 1000).toFixed(0),
  );
};
restart(r.state, r.data, 'shots', stormOf(r.data, 'fresh'), true);
const { path } = r.data.yard;
r.put(path.x, path.z + 2)
  .look(0, -42)
  .run(0.3);
while (!r.state.player.salting) r.run(0.05, { tool: true }).run(0.3, { tool: false });
r.input = { ...r.input, main: true };
r.run(3);
count('salting', 2);
r.run(1.5, { main: false });
count('melting', 2);
