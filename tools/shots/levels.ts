// The same spots at every graphics level, and what each costs. node levels.mjs [w] [h] [level] [only]
// Then: python3 tools/shots/png.py level
import { Rig } from './rig';

const [w = '1280', h = '720', which = 'low,medium,high,ultra', only = ''] = process.argv.slice(2);
/** house, storm, x, z, which way they look and how far down, and how long they shovel first (s). */
const SPOTS: Record<string, [string, string, number, number, number, number, number]> = {
  hall: ['hall', 'fresh', 2, 9, -30, -6, 0],
  snowman: ['short', 'fresh', 1.5, 6, -25, -12, 0],
  street: ['short', 'fresh', 1.5, 6, 150, -3, 0],
  drive: ['drive', 'fresh', 4, 9, -20, -8, 0],
  dug: ['short', 'deep', 0, 4, 0, -40, 6],
};
for (const [name, [house, storm, x, z, yaw, pitch, digS]] of Object.entries(SPOTS)) {
  if (only && !only.split(',').includes(name)) continue;
  for (const level of which.split(',')) {
    const r = new Rig(Number(w), Number(h), level, storm, house);
    r.put(x, z).look(yaw, pitch).run(0.4);
    for (let s = 0; s < digS; s += 2) r.run(1.4, { main: true }).run(0.6, { main: false });
    r.look(yaw, pitch).run(1).save(`level-${name}-${level}`);
    const t = performance.now();
    for (let i = 0; i < 4; i++) {
      r.view.time();
      r.view.render(r.state, 1 / 60);
    }
    const { triangles, calls } = r.view.cost;
    console.log(name, level, triangles, calls, `${((performance.now() - t) / 4).toFixed(0)} ms`);
  }
}
