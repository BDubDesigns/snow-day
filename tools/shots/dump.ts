// Tipping a load out beside you with the shovel, a few frames in a row.
// node dump.mjs <red|steel> <left|right>
import type { ShovelId } from '../../src/data';
import { Rig } from './rig';

const id = (process.argv[2] ?? 'red') as ShovelId;
const way = process.argv[3] ?? 'left';
const r = new Rig(912, 411, 'phone', 'fresh');
const { player } = r.state;
player.shovel = id;
r.run(0.3).look(0, -38).run(0.3).run(1, { main: true });
for (let i = 0; i < 90 && player.act.kind !== 'none'; i++) r.run(1 / 60);
r.look(0, -30).run(0.2).save(`dump-${id}-${way}-0`);
r.run(0.05, { [way === 'left' ? 'dumpLeft' : 'dumpRight']: true });
for (const n of [1, 2, 3, 4]) r.run(0.1).save(`dump-${id}-${way}-${String(n)}`);
r.run(0.7, { main: false }).save(`dump-${id}-${way}-5`);
