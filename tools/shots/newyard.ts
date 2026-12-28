// The car after moving there from a house without one, the way the page does it. node newyard.mjs
import { atHouse } from '../../src/core/house';
import { SnowField } from '../../src/core/snowField';
import { newGame } from '../../src/core/state';
import { Rig } from './rig';

const r = new Rig(828, 443, 'phone', 'fresh', 'brick');
r.run(0.1);
const here = atHouse(r.data, 'drive');
Object.assign(r.state, newGame(here, 'shots', new SnowField(here), r.state.car));
r.state.car.fall();
r.view.move(r.state, here);
r.put(5.2, -5.2).face(7.3, 0.9, -2.4).run(0.3).save('newyard-behind');
r.put(4.9, 0.9).face(7.3, 0.7, -2).run(0.3).save('newyard-nose');
