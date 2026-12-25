// A trench, a pile and footprints, to judge the snow itself.
import { Rig } from './rig';

const r = new Rig(900, 506, 'pc');
r.put(3.75, -4.5).run(0.05, { grab: true }).run(0.05, { grab: false });
for (let i = 0; i < 10; i++) {
  r.put(2.2, 4.4 - (i % 5) * 0.35)
    .look(0, -42)
    .run(1.1, { main: true }, 1)
    .run(0.6, { main: false }, 1);
  r.face(4.2, 0.6, 2.6).run(0.1, { main: true }, 1).run(0.8, { main: false }, 1);
}
r.put(2.4, 5.2).look(12, -26).run(0.5).save('trench');
r.put(4.6, 1.0).look(200, -30).run(0.5).save('trench2');
r.put(0.6, 4.6).look(0, -38).run(0.4).run(1.2, { main: true }).save('trench3');
