// The flag at town hall, a few moments apart. node flag.mjs
import { Rig } from './rig';

const r = new Rig(400, 400, 'phone', 'fresh', 'hall');
r.put(-0.9, 5.4).look(-51, 52);
for (let i = 0; i < 8; i++) r.run(i < 4 ? 0.2 : 1.4).save(`flag-${String(i)}`);
