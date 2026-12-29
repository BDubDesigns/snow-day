// Packed snow and broken ice, thrown onto fresh snow: how it lands, how far it sinks, and what still shows.
// node heavy.mjs <packed|ice|loose> <storm> [name] [throws]
import { Rig } from './rig';

const what = process.argv[2] ?? 'packed';
const id = process.argv[3] ?? 'fresh';
const name = process.argv[4] ?? `heavy-${what}-${id}`;
const throws = Number(process.argv[5] ?? 1);
const r = new Rig(620, 1159, 'phone', id);
const { state } = r;
const { player: p, snow } = state;
if (what === 'ice') snow.icy = true;
// Standing on the front walk, looking across the lawn, with a red shovel.
r.put(1.5, 4).look(0, -30).run(0.3);
const spots = [0, 0.16, -0.14, 0.08, -0.05];
for (let i = 0; i < throws; i++) {
  p.shovel = 'red';
  p.load = r.data.tools.shovels.red.liftM3 * (what === 'ice' ? 0.45 : 1);
  Object.assign(p, { wet: 0, broken: what === 'ice' ? 1 : 0, packed: what === 'packed' ? 0.9 : 0 });
  r.look((spots[i % 5] as number) * 40, -34).run(0.05, { main: true });
  r.run(0.4, { main: false });
  if (i === throws - 1) r.save(`${name}-air`);
  r.run(1.4);
}
r.look(0, -34).run(0.6).save(`${name}-1`);
r.put(1.5, 3.1).look(0, -48).run(0.4).save(`${name}-2`);
const at = { x: 0, h: 0 };
let line = '';
for (let z = 0; z < 4; z += 0.1) line += `${snow.heightAt(1.5, z).toFixed(3)} `;
console.log(name, p.load, snow.total(), at.x, line);
r.put(1.5, 2.9).look(0, -58).run(0.4);
p.shovel = null;
r.run(0.2).save(`${name}-3`);
