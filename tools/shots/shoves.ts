// The last few feet before the pusher sticks: the blade waits, they walk up behind it, and shove it on.
// node shoves.mjs <wet|deep|fresh>
import { Rig } from './rig';

const id = process.argv[2] ?? 'wet';
const r = new Rig(912, 411, 'phone', id);
r.run(0.05, { tool: true }).run(0.6, { tool: false });
r.look(0, -32).run(0.3).run(0.3, { main: true });
const { player } = r.state;
r.run(1 / 60, { moveZ: 1 });
for (let i = 0; i < 400 && !player.shove.beat?.shoving; i++) r.run(1 / 60);
r.save(`shove-${id}-0`);
for (let n = 1; n < 7; n++) r.run(0.15).save(`shove-${id}-${n}`);
for (let i = 0; i < 600 && !player.shove.stuck; i++) r.run(1 / 60);
r.save(`shove-${id}-7`);
console.log(id, player.shove);
