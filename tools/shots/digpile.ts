// The red shovel into a pile the pusher left: a picture every few ticks through the first scoops.
// node digpile.mjs <storm> <house> [scoops] [ticks between pictures]
import { Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const house = process.argv[3] ?? 'hall';
const scoops = Number(process.argv[4] ?? 2);
const every = Number(process.argv[5] ?? 8);
const r = new Rig(620, 1159, 'phone', id, house);
const { player: p } = r.state;
let n = 0;
const snap = (): void => void r.save(`dig-${id}-${String(n++).padStart(2, '0')}`);
r.run(0.05, { tool: true }).run(0.6, { tool: false });
r.look(0, -34).run(0.3).run(0.3, { main: true }).run(2.1, { moveZ: 1 });
r.run(0.5, { main: false, moveZ: 0 });
for (let i = 0; i < 5 && p.shovel !== 'red'; i++)
  r.run(0.05, { tool: true }).run(0.5, { tool: false });
r.look(0, -40).run(0.4);
snap();
for (let i = 0; i < scoops; i++) {
  r.look([0, 9, -9][i % 3] as number, -40).run(0.2);
  r.run(1 / 60, { main: true });
  for (let t = 1; p.act.kind === 'dig' || p.act.kind === 'lift'; t++) {
    r.run(1 / 60, { moveZ: 0.4 });
    if (t % every === 0) snap();
    if (t > 240) break;
  }
  r.run(0.1, { moveZ: 0 }).look(-80, -15).run(0.25).run(0.75, { main: false });
}
r.look(0, -40).run(0.5);
snap();
console.log(n);
