// The walls a push leaves on either side, looked down at from the lane, a little way behind the blade.
// node wall.mjs [storm] [house]
import { Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(620, 900, 'phone', id, process.argv[3] ?? 'hall');
r.run(0.05, { tool: true }).run(0.6, { tool: false });
r.look(0, -50).run(0.3).run(0.3, { main: true }).run(1.6, { moveZ: 1 }).save(`wall-${id}-a`);
r.run(0.6, { main: false, moveZ: 0 }).run(0.4, { main: true }).run(0.6, { moveZ: 1 });
r.save(`wall-${id}-b`);
