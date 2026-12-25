// Working the icy patch: a chop, salt going down, and slush on the shovel and in the air.
// node icework.mjs [storm]
import { data, Rig } from './rig';
import { restart } from '../../src/core/state';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(912, 411, 'phone', id);
const { patch } = data.ice;
const { snow } = r.state;
restart(r.state, data, 'shots', snow.storm, true);
const ice = snow.ice.slice();
snow.wipe({ x: patch.x, z: patch.z, w: 1.24, d: patch.d + 1 });
snow.ice.set(ice);
const next = (): Rig => r.run(0.05, { tool: true }).run(0.4, { tool: false });
r.put(patch.x + 0.1, patch.z + 1.9)
  .look(0, -42)
  .run(0.3);
next();
next();
for (let i = 0; i < 4; i++) {
  r.look(-6 + i * 4, -42 + (i % 2) * 5);
  r.run(0.2, { second: true });
  if (i === 2) r.save(`iw-${id}-0`);
  r.run(0.15);
  if (i === 2) r.save(`iw-${id}-1`);
  r.run(0.3, { second: false });
}
next().look(0, -38);
for (let i = 0; i < 6; i++) r.look(-12 + i * 5, -36 + (i % 3) * 6).run(0.7, { main: true });
r.save(`iw-${id}-2`);
r.run(0.1, { main: false });
for (let i = 0; i < 90; i++) for (const z of [3.4, 4.2, 5]) snow.scatter(-3, z, 0.75, 0.03, 0.05);
r.run(45);
next();
next().look(4, -44).run(0.3, { main: true });
for (let i = 0; i < 100 && r.state.player.act.kind === 'dig'; i++) r.run(1 / 60, { moveZ: 0.6 });
r.run(0.5, { moveZ: 0 }).save(`iw-${id}-3`);
r.look(-70, -24).run(0.4).run(0.4, { main: false }).save(`iw-${id}-4`);
r.run(0.9).save(`iw-${id}-5`);
console.log(r.state.ice, r.state.player.shovel, r.state.player.wet, r.state.player.broken);
