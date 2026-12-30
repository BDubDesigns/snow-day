// Rosewater Ln from outside, over the hedge, and from inside it. node grounds.mjs [phone|pc] [only]
import { letOut, townOf } from '../../src/core/roam';
import { stormOf } from '../../src/core/storm';
import { placeOf, toYard } from '../../src/core/town';
import { data, Rig } from './rig';

const [tier = 'phone', only = '', how = 'loop'] = process.argv.slice(2);
const r = new Rig(1200, 540, tier === 'pc' ? 'pc' : 'phone', 'fresh', 'manor');
const { state, view } = r;
state.snow.fall(stormOf(r.data, 'fresh'), false);
letOut(state, r.data, townOf(data, how as 'loop'));
view.dawn(how as 'loop');
const place = placeOf(data, 'manor');
const from = (name: string, a: [number, number, number], b: [number, number, number], fov = 60) => {
  if (only && !name.includes(only)) return;
  const [at, to] = [toYard(place, { x: a[0], z: a[2] }), toYard(place, { x: b[0], z: b[2] })];
  Object.assign(state.player, at);
  view.render(state, 1 / 60, false);
  view.still(state, { ...at, y: a[1] }, { ...to, y: b[1] }, fov);
  r.grab(`grounds-${name}`);
  console.log(name, JSON.stringify(view.cost));
};
from('1road', [336, 2.6, -214], [341, 3.4, -176]);
from('2gate', [340, 3.4, -192], [340, 3.6, -120]);
from('3corner', [250, 2.4, -196], [300, 5, -140]);
from('4over', [340, 34, -205], [340, 0, -110]);
from('5street', [330, 2.2, -133], [342, 5, -106]);
from('6front', [340, 1.7, -119], [340, 4.2, -106]);
from('7court', [345.5, 2.4, -113.5], [338, 1, -103.5], 70);
from('8west', [306, 2, -100], [282, 4, -80]);
from('9out', [340, 2.4, -140], [340, 3.5, -176]);
