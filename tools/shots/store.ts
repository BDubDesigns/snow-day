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
const { store } = data;
const { start, rack } = store;
from('store-1in', start.x, start.z, 0, -2);
from('store-2tools', store.slots[0].x, rack.z + 2.1, -6, -4, true);
from('store-3left', start.x - 0.2, 5.5, -62, -4);
// The tills down the right-hand wall, and what they look like to somebody paying.
from('store-3right', 4.4, 5.6, 38, -6);
from('store-3till', 5.3, 4.4, 84, -14);
from('store-3ice', 5.0, -0.5, 125, -32);
from('store-3coffee', 3.6, 5.4, -48, -14);
from('store-3round', 0.75, 3.0, 60, -12);
from('store-3dry', -0.4, 4.5, 180, -14);
// The same way round as the photos: up the front past the coolers, and down an aisle.
from('store-4coolers', -7, 4.1, 121, 6);
from('store-5aisle', 1.2, 1.7, -90, 2);
from('store-6door', start.x, rack.z + 2.4, 180, -2);
from('store-7back', 2.2, -4.4, -70, 2);
console.log('store', r.view.cost);
from('store-8close', store.slots[0].x, rack.z + 1.2, 0, -6, true);
from('store-8left', 2.6, rack.z + 1.7, -4, -10);
from('store-8brush', store.slots[1].x + 0.3, rack.z + 1.3, -10, -10);
// Just as it's bought: off its peg, and on the way to their hands.
{
  const s = enterStore(data);
  Object.assign(s, { z: rack.z + 1.4 });
  r.view.visit(s, all);
  r.view.render(r.state, 1 / 60, false);
  r.view.visit(s, all.slice(1));
  for (let i = 0; i < 14; i++) r.view.render(r.state, 1 / 60, false);
  r.save('store-9bought');
}
r.view.visit(null);
r.save('store-10yard');
console.log('yard', r.view.cost);
