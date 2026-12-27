// The red shovel with more and more on it: going in, and held up.
// node load.mjs [shovel]
import { Rig } from './rig';

const id = process.argv[2] === 'steel' ? 'steel' : 'red';
const r = new Rig(760, 460, 'phone', 'fresh', 'single');
const { player: p } = r.state;
p.shovel = id;
r.put(-1.4, 6).look(0, -38).run(0.4);
for (const share of [0.05, 0.12, 0.25, 0.5, 0.75, 1]) {
  p.load = r.data.tools.shovels[id].liftM3 * share;
  r.run(0.35, { main: true }).save(`load-${id}-${String(share * 100)}`);
}
