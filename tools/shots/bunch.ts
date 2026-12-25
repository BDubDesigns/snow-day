// The red shovel pushing in, to see the snow bunch up ahead of it. node bunch.mjs <storm>
import { Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(912, 411, 'phone', id);
r.look(-4, -42).run(0.3).run(0.34, { main: true }).save(`bun-${id}-0`);
for (const i of [1, 2, 3]) r.run(0.16).save(`bun-${id}-${i}`);
for (let i = 0; i < 60 && r.state.player.act.kind === 'dig'; i++) r.run(1 / 60);
r.run(0.7).save(`bun-${id}-4`);
r.look(-75, -15).run(0.5).run(0.9, { main: false }).look(-4, -42).run(0.4).save(`bun-${id}-5`);
