import { Rig } from './rig';
const r = new Rig(1280, 720, 'pc');
r.put(0.9, 4.3).run(0.05, { grab: true }).run(0.05, { grab: false });
for (let i = 0; i < 7; i++) {
  r.put(2.3, 4.2 - i * 0.28)
    .look(-4, -42)
    .run(0.7, { main: true }, 1)
    .run(0.3, { main: false }, 1);
  r.face(3.6, 0.6, 0.9).run(0.1, { main: true }, 1).run(0.5, { main: false }, 1);
}
r.put(1.9, 5.3).look(-10, -15).run(1).run(0.34, { main: true }).save('card');
