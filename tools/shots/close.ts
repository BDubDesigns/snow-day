// A few big stills, for the detail that small frames hide.
import { Rig } from './rig';

const r = new Rig(900, 506, 'pc');
r.put(1.2, 4).look(-20, -14).run(0.5).run(0.55, { main: true }).save('close-ball');
r.run(0.35).save('close-wind');
r.run(0.4)
  .run(6 / 60, { main: false })
  .save('close-throw');
r.run(5 / 60).save('close-follow');
r.run(1);
r.put(3.75, -4.5).run(0.05, { grab: true }).run(0.05, { grab: false });
r.put(2.2, 4.6).look(0, -42).run(0.6).save('close-idle');
r.run(0.55, { main: true }).save('close-push');
r.run(0.9).look(0, -30).run(0.4, { main: false }).save('close-full');
r.run(0.1, { main: true }).run(0.2, { main: false }).save('close-toss');
