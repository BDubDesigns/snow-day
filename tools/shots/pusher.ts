// The wide pusher at work in each storm: carried, going down, mid-lane, letting go, and what it leaves.
// node pusher.mjs <fresh|powder|deep|wet>
import { Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(912, 411, 'phone', id);
r.run(0.3);
r.run(0.05, { tool: true }).run(0.6, { tool: false }).save(`push-${id}-0`);
r.look(0, -30).run(0.3).run(0.22, { main: true }).save(`push-${id}-1`);
r.run(0.35).save(`push-${id}-2`);
r.run(0.9, { moveZ: 1 }).save(`push-${id}-3`);
r.run(1.6).save(`push-${id}-4`);
r.run(0.25, { main: false, moveZ: 0 }).save(`push-${id}-5`);
r.run(0.5).run(0.9, { moveZ: -1 }).run(0.3, { moveZ: 0 }).save(`push-${id}-6`);
console.log(id, r.state.player.shove, r.state.player.z);
