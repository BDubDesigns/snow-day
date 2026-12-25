import { Rig } from './rig';
const r = new Rig(900, 506, 'pc');
r.put(1.2, 4).look(-20, -10).run(0.4).save('h0');
r.run(0.28, { main: true }).save('h1');
r.run(0.6, {}).save('h2');
r.run(0.06, { main: false }).save('h3');
r.run(0.5).look(-10, -40).run(0.5, { second: true }).save('h4');
r.run(1, {}).run(0.4, { second: false }).save('h5');
r.run(0.1, { second: true }).run(1, { second: false });
r.put(-1.2, 3.4)
  .face(-1.5, 1.75, -0.9)
  .run(1.4, { main: true })
  .run(0.22, { main: false })
  .save('hit1');
r.run(0.2).save('hit2');
r.run(0.7).save('hit3');
