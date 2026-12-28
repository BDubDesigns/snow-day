// Snow shoved out of a driveway onto the road: the road before, two pushes out there, one along the curb.
// node road.mjs [storm]
import { Rig } from './rig';

const id = process.argv[2] ?? 'powder';
const r = new Rig(912, 411, 'phone', id, 'drive');
const { apron, driveway } = r.data.yard;
if (!apron) throw new Error('no way out');
const p = r.state.player;

/** Off with the pusher from one spot, that far. */
const push = (x: number, z: number, yawDeg: number, m: number): void => {
  r.put(x, z).look(yawDeg, -34).run(0.4).run(0.3, { main: true });
  const from = { x: p.x, z: p.z };
  for (let i = 0; i < 900 && Math.hypot(p.x - from.x, p.z - from.z) < m; i++) {
    if (p.shove.stuck) break;
    r.run(1 / 60, { moveZ: 1 });
  }
  r.run(0.5, { main: false, moveZ: 0 });
};
const show = (name: string, x: number, z: number, yaw: number, pitch: number): void => {
  r.put(x, z).look(yaw, pitch).run(0.6, {}, 2).save(`road-${id}-${name}`);
};

r.run(0.05, { tool: true }).run(0.6, { tool: false });
show('0-before', 6.6, 10.4, 180, -14);
show('0-along', 9.6, 12.6, 255, -14);
for (const u of [-1.2, -0.45, 0.35, 1.2]) push(driveway.x + u, 3.4, 180, 7.6);
show('1-piles', 6.6, 8.6, 180, -20);
show('1-back', 5.2, 15.2, 20, -16);
for (const z of [12.2, 12.9, 13.6]) push(8.6, z, 270, 5.5);
show('2-along', 9.4, 12.6, 262, -18);
show('2-out', 6.6, 8.6, 180, -18);
// Everything else done but one pile right behind the car: it's shut in, and lit up.
r.state.snow.wipe({ ...driveway, d: 19, z: driveway.z + 3.1 });
for (const x of [6.4, 7.1]) r.state.snow.add(x, 13.2, 0.42, 0.16);
show('3-shut-in', 6.6, 8.6, 180, -18);
