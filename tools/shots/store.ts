import { enterStore } from '../../src/core/store';
import { data, Rig } from './rig';
// The store, from inside the door and from close up. Argument: phone (default) or pc.
const pc = process.argv[2] === 'pc';
const r = pc ? new Rig(1600, 720, 'pc') : new Rig(915, 412);
const all = data.career.shop.map((w) => w.tool);
const from = (name: string, x: number, z: number, yawDeg: number, pitchDeg: number, at = false) => {
  const s = enterStore(data);
  const yaw = (yawDeg * Math.PI) / 180;
  Object.assign(s, { x, z, yaw, pitch: (pitchDeg * Math.PI) / 180, at: at ? all[0] : null });
  r.view.visit(s, all);
  for (let i = 0; i < 40; i++) r.view.render(r.state, 1 / 60, false);
  r.save(name);
};
from('store-1in', 0, 1.9, 0, -2);
from('store-2tools', 0, -0.9, 6, -4, true);
from('store-3left', 0.6, 0.6, -50, -8);
from('store-4right', -0.6, 0.6, 52, -8);
from('store-5door', 0, -1.6, 180, -4);
console.log('store', r.view.cost);
from('store-7close', 0, -2.15, 0, -6, true);
from('store-8brush', 0.5, -2.15, 40, -10);
// Just as it's bought: off its peg, and on the way to their hands.
{
  const s = enterStore(data);
  Object.assign(s, { z: -1.6 });
  r.view.visit(s, all);
  r.view.render(r.state, 1 / 60, false);
  r.view.visit(s, all.slice(1));
  for (let i = 0; i < 14; i++) r.view.render(r.state, 1 / 60, false);
  r.save('store-9bought');
}
r.view.visit(null);
r.save('store-6yard');
console.log('yard', r.view.cost);
