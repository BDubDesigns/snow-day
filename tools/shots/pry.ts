// Getting under the ice: a hole, cracks running out from it, the shovel wiggling in, and the slab coming up.
// node pry.mjs [red|steel] [storm]
import { data, Rig } from './rig';
import { restart } from '../../src/core/state';

const tool = process.argv[2] ?? 'steel';
const id = process.argv[3] ?? 'fresh';
const r = new Rig(1400, 800, 'phone', id);
const { patch } = data.ice;
const { snow } = r.state;
restart(r.state, data, 'shots', snow.storm, true);
const { player: p } = r.state;
const ice = snow.ice.slice();
snow.wipe({ x: patch.x, z: patch.z, w: 1.3, d: patch.d + 1 });
snow.ice.set(ice);
const name = (n: number): string => `pry-${tool}-${String(n)}`;
r.put(patch.x + 0.1, patch.z + 1.9).run(0.3);
while (r.state.player.shovel !== tool) r.run(0.05, { tool: true }).run(0.4, { tool: false });
r.face(patch.x, 0, patch.z + 0.75).run(0.2);
const chops = tool === 'steel' ? 1 : 3;
for (let i = 0; i < chops; i++) r.run(0.62, { second: true });
r.run(0.3, { second: false }).save(name(0));
for (let i = 0; i < 2; i++) r.run(0.62, { second: true });
r.run(0.3, { second: false }).save(name(1));
r.face(patch.x, 0, patch.z + 0.5).run(0.2);
r.run(1 / 60, { main: true });
let n = 2;
let slabs = 0;
for (let i = 0; i < 900 && n < 8; i++) {
  r.run(1 / 60, { moveZ: 0.6 });
  const { work } = p.scoop;
  if (p.act.kind !== 'dig') break;
  if (n === 2 && work.on && work.loose > 0.6) r.save(name(n++));
  if (n === 3 && work.on && work.loose > 0.93) r.save(name(n++));
  if (n === 4 && !work.on && work.sinceS < 0.1) r.save(name(n++));
  if (work.sinceS === 0) slabs++;
  if (n === 5 && slabs === 2) r.run(0.1).save(name(n++));
  if (n === 6 && slabs >= 3) r.save(name(n++));
}
r.run(0.5, { moveZ: 0 }).save(name(7));
r.look(-70, -24).run(0.4).run(0.42, { main: false }).save(name(8));
r.run(0.9).save(name(9));
