import { Rig } from './rig';
const t0 = Date.now();
const r = new Rig(900, 506, 'pc');
r.run(0.3).save('start');
console.log('first', Date.now() - t0, r.view.cost);
r.put(5, 7).face(-3, 1.2, -3).run(0.2).save('wide');
r.put(-1.4, 1.1).face(-1.5, 1.5, -0.9).run(0.2).save('man');
