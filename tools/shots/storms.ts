// Each storm in the same yard: untouched, a scoop up, a throw, and a trench with its pile.
// node storms.mjs <fresh|powder|deep|wet>
import { Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(912, 411, 'phone', id);
r.run(0.3).save(`${id}-0`);
r.look(-8, -46).run(0.3).run(2.4, { main: true }).save(`${id}-1`);
r.look(-70, -18).run(0.4).run(0.36, { main: false }).save(`${id}-2`);
r.run(0.3).save(`${id}-3`);
r.run(0.6);
for (let i = 0; i < 12; i++) {
  r.put(-3, 7.6 - Math.floor(i / 3) * 0.4)
    .look(0, -46)
    .run(0.1)
    .run(2.2, { main: true });
  r.look(-72, -20).run(0.35).run(0.9, { main: false });
}
r.put(-2.3, 8.1).look(-28, -32).run(0.6).save(`${id}-4`);
