// Salt on plain snow: a shake, a lot of shakes, and what's left a while after. node saltsnow.mjs [storm]
import { data, Rig } from './rig';
import { restart } from '../../src/core/state';
const id = process.argv[2] ?? 'fresh';
const r = new Rig(1000, 560, 'phone', id);
restart(r.state, data, 'shots', r.state.snow.storm, true);
r.put(-3, 2.2).look(0, -42).run(0.3);
while (!r.state.player.salting) r.run(0.05, { tool: true }).run(0.3, { tool: false });
r.run(1, { main: true }).run(1.2, { main: false }).save(`ss-${id}-0`);
r.run(2, { main: true }).save(`ss-${id}-1`);
r.run(2.5, { main: true }).run(1.5, { main: false }).save(`ss-${id}-2`);
for (let i = 0; i < 14; i++) r.look(-24 + (i % 5) * 12, -36 - (i % 3) * 9).run(1.1, { main: true });
r.run(3, { main: false }).look(0, -42).run(0.2).save(`ss-${id}-3`);
console.log(id, r.state.job.saltLb.toFixed(1), 'lb', r.state.job.share.toFixed(3));
