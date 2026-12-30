// The truck out on the road with their tools in the back of it, from behind the wheel. node loaded.mjs
import { rideOf } from '../../src/core/drive';
import { goTo, stopAt } from '../../src/core/places';
import { letOut, townOf } from '../../src/core/roam';
import type { ToolId } from '../../src/data';
import { Rig } from './rig';

const r = new Rig(915, 412, 'phone', 'fresh', 'single');
letOut(r.state, r.data, townOf(r.data));
const all: ToolId[] = ['red', 'pusher', 'steel', 'brush', 'salt'];
r.view.carry(all);
r.state.motor = stopAt(r.data, 'bar', 'truck');
goTo(r.state, r.data, 'bar');
console.log(rideOf(r.data, 'truck').w);
r.run(2.2, { moveZ: 1 }).save('loaded-1drive');
console.log(r.view.cost);
r.view.carry(['red']);
r.run(0.2, { moveZ: 1 }).save('loaded-2one');
