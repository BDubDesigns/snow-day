// The same, played: a pile the pusher packed, scooped up with the red shovel and thrown onto the lawn.
// node heavyplay.mjs <storm> <house> [scoops]
import { Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const house = process.argv[3] ?? 'hall';
const scoops = Number(process.argv[4] ?? 1);
const name = `hplay-${id}`;
const r = new Rig(620, 1159, 'phone', id, house);
const { player: p, snow } = r.state;
r.run(0.05, { tool: true }).run(0.6, { tool: false });
r.look(0, -34).run(0.3).run(0.3, { main: true }).run(2.1, { moveZ: 1 });
r.run(0.5, { main: false, moveZ: 0 });
for (let i = 0; i < 5 && p.shovel !== 'red'; i++)
  r.run(0.05, { tool: true }).run(0.5, { tool: false });
for (let i = 0; i < scoops; i++) {
  r.look([0, 9, -9][i % 3] as number, -40).run(0.4);
  r.run(1 / 60, { main: true });
  for (let t = 1; (p.act.kind === 'dig' || p.act.kind === 'lift') && t < 240; t++)
    r.run(1 / 60, { moveZ: 0.4 });
  r.run(0.1, { moveZ: 0 }).look(-80, -28).run(0.3);
  const { x, z } = p;
  const total = snow.total();
  console.log('load', p.load.toFixed(4), 'packed', p.packed.toFixed(2), 'at', x, z);
  if (i === 0) r.save(`${name}-0`);
  r.run(1.6, { main: false });
  console.log('landed', (snow.total() - total).toFixed(4));
}
r.look(-80, -34).run(0.4).save(`${name}-1`);
r.look(0, -36).run(0.4).save(`${name}-2`);
