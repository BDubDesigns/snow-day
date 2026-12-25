import { Rig } from './rig';
const which = process.argv[2];
if (which === 'a') {
  const r = new Rig(1280, 720, 'pc');
  r.put(3.4, -4.1).run(0.05, { grab: true }).run(0.05, { grab: false });
  r.put(1.6, 4.2).look(-12, -30).run(0.32, { main: true }).save('steel1');
  r.run(0.5, { main: true }).run(0.3, { main: false }).save('steel2');
  for (let i = 0; i < 8; i++) {
    r.put(1.6 - i * 0.28, 4.2 - i * 0.3)
      .look(-12, -40)
      .run(0.7, { main: true }, 1)
      .run(0.3, { main: false }, 1);
    r.face(2.6, 0.5, 2.0).run(0.1, { main: true }, 1).run(0.5, { main: false }, 1);
  }
  r.put(2.6, 5).look(-14, -20).run(0.8).save('pile');
} else {
  const r = new Rig(1280, 720, 'pc');
  r.put(-2, 2).look(150, -4).run(0.2).save('south');
  r.put(6, 3).look(285, -4).run(0.2).save('west');
  const s = new Rig(640, 320);
  s.put(-1.2, 3.4).face(-1.5, 1.75, -0.9).run(1.4, { main: true }).save('sidewind');
}
