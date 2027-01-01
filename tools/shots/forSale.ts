// The truck out at the store with its signs up: at full price, and once it's come down. node forSale.mjs
import { forSaleAt, parkedAt, standsAt } from '../../src/core/drive';
import { letOut, townOf } from '../../src/core/roam';
import { placeOf, toYard } from '../../src/core/town';
import { data, Rig } from './rig';

const from = 'single';
const r = new Rig(1200, 640, 'pc', 'fresh', from);
letOut(r.state, r.data, townOf(data));
const { stands } = data.vehicles.truck;
const at = standsAt(data, stands);
r.state.motor = parkedAt(r.data, from);
r.state.others = [forSaleAt(data, 'truck', 'sale')];
const [fx, fz] = [Math.sin(at.yaw), -Math.cos(at.yaw)];
/** So far ahead of its middle, and off to its right (m). */
const by = (ahead: number, right: number, y: number): { x: number; y: number; z: number } => ({
  ...toYard(placeOf(data, from), {
    x: at.x + fx * ahead - fz * right,
    z: at.z + fz * ahead + fx * right,
  }),
  y,
});
Object.assign(r.state.player, by(6, 0, 0));
const price = Number(process.argv[2] ?? 0);
r.view.still(r.state, by(7, 4, 1.7), by(0, 0, 0.9), 40);
if (price) r.view.asking('truck', price);
for (const [name, ahead, right, y] of [
  ['right', 6.6, 4.6, 1.75],
  ['left', 6.6, -4.6, 1.75],
  ['front', 5.2, 0.5, 1.5],
] as const) {
  r.view.still(r.state, by(ahead, right, y), by(0.3, 0, 0.85), 42);
  r.grab(`sale-${name}${price ? String(price) : ''}`);
}
