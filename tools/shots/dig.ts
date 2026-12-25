import { Rig } from './rig';
const r = new Rig(900, 506, 'pc');
r.put(0.6, 4.1).run(0.05, { grab: true }).run(0.05, { grab: false });
r.put(2.2, 4.4).look(0, -38).run(0.3).save('hold');
r.run(0.3, { main: true }).save('digging');
r.run(0.6, { main: true }).run(0.3, { main: false }).save('loaded');
r.look(40, -28).run(0.05, { main: true }).run(0.12, { main: false }).save('toss');
// A trench and a pile.
for (let i = 0; i < 14; i++) {
  r.put(2.2, 4.4 - (i % 7) * 0.3)
    .look(0, -42)
    .run(0.8, { main: true }, 1)
    .run(0.3, { main: false }, 1);
  r.face(4.2, 0.6, 2.6).run(0.1, { main: true }, 1).run(0.5, { main: false }, 1);
}
r.put(2.4, 5.2).look(12, -26).run(0.5).save('trench');
r.put(4.6, 1.0).look(200, -30).run(0.5).save('trench2');
