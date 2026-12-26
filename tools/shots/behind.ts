// The back of the wide pusher's blade in a hard, fast push: a few frames in a row, from the player's view.
// node behind.mjs <storm> <name>
import { Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const name = process.argv[3] ?? 'behind';
const r = new Rig(912, 411, 'phone', id);
r.run(0.05, { tool: true }).run(0.6, { tool: false });
r.look(0, -42).run(0.45, { main: true }).run(0.55, { moveZ: 1, run: true });
r.save(`behind-${name}-${id}-0`);
for (const n of [1, 2, 3]) r.run(0.05).save(`behind-${name}-${id}-${String(n)}`);
