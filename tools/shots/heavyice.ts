// Ice off the walk, played: chop a hole, get the shovel in under it, and throw the slabs on the lawn.
// node heavyice.mjs <storm>
import { data, Rig } from './rig';
import { restart } from '../../src/core/state';

const id = process.argv[2] ?? 'fresh';
const name = `hice-${id}`;
const r = new Rig(620, 1159, 'phone', id);
const { patch } = data.ice;
const { snow } = r.state;
restart(r.state, data, 'shots', snow.storm, true);
const ice = snow.ice.slice();
snow.wipe({ x: patch.x, z: patch.z, w: 1.24, d: patch.d + 1 });
snow.ice.set(ice);
const { player: p } = r.state;
r.put(patch.x + 0.1, patch.z + 1.9)
  .look(0, -42)
  .run(0.3);
for (let i = 0; i < 6 && p.shovel !== 'steel'; i++)
  r.run(0.05, { tool: true }).run(0.5, { tool: false });
for (let i = 0; i < 2; i++)
  r.look(-6 + i * 6, -42)
    .run(0.35, { second: true })
    .run(0.3, { second: false });
for (let n = 0; n < 2; n++) {
  r.look(4 - n * 8, -44).run(1 / 60, { main: true });
  for (let i = 0; i < 260 && p.act.kind === 'dig'; i++) r.run(1 / 60, { moveZ: 0.6 });
  r.run(0.5, { moveZ: 0 }).look(-78, -30).run(0.4);
  console.log('load', p.load.toFixed(4), 'ice', p.broken.toFixed(2));
  if (!n) r.save(`${name}-0`);
  const was = snow.total();
  const high = snow.amount.map((_, k) => snow.surface(k));
  r.run(1.6, { main: false });
  console.log('landed', (snow.total() - was).toFixed(4));
  const rose = Array.from(high, (h, k) => snow.surface(k) - h).filter((d) => Math.abs(d) > 0.004);
  rose.sort((a, b) => a - b);
  const at = (q: number): string => (rose[Math.floor((rose.length - 1) * q)] as number).toFixed(3);
  console.log('squares', rose.length, 'rose', at(0), at(0.25), at(0.5), at(0.75), at(0.95), at(1));
  if (!n) r.look(-78, -36).run(0.4).save(`${name}-3`);
}
r.look(-78, -36).run(0.4).save(`${name}-1`);
r.look(0, -44).run(0.4).save(`${name}-2`);
