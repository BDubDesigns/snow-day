import { Rig } from './rig';
const up = new Rig(390, 760);
up.run(0.3).save('up0');
up.put(0.6, 4.1).run(0.05, { grab: true }).run(0.05, { grab: false });
up.put(2.2, 4.4).look(0, -20).run(0.35, { main: true }).save('up1');
up.run(0.6, { main: true }).run(0.3, { main: false }).save('up2');
up.run(0.05, { main: true })
  .run(0.5, { main: false })
  .run(0.05, { grab: true })
  .run(0.05, { grab: false });
up.put(-1.2, 3.4).face(-1.5, 1.75, -0.9).run(1.2, { main: true }).save('up3');
up.run(0.3, { main: false }).save('up4');
const side = new Rig(760, 350);
side.run(0.3).save('side0');
side.put(0.6, 4.1).run(0.05, { grab: true }).run(0.05, { grab: false });
side.put(2.2, 4.4).look(0, -20).run(0.35, { main: true }).save('side1');
