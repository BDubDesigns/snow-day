// Whether far piles hold their shape as the player walks: the same view from either side
// of where the sheet of fine squares hops along with them.
// node hop.mjs [storm] [name]
import { Rig } from './rig';

const [, , id = 'powder', name = 'hop'] = process.argv;
const r = new Rig(912, 411, 'phone', id, 'drive');
const p = r.state.player;
const { snow } = r.state;

r.run(0.05, { tool: true }).run(0.6, { tool: false });
// Six pushes out to the road, a little apart.
for (const [x, z, yaw] of [
  [6.6, 6, 180],
  [5.5, 6, 180],
  [7.7, 6, 180],
  [5.9, 9, 180],
  [7.2, 9, 180],
  [6, 10, 200],
] as const) {
  r.put(x, z).look(yaw, -34).run(0.8);
  r.run(3.4, { main: true, moveZ: 1, run: true });
  r.run(0.5, { main: false, moveZ: 0, run: false });
}
[
  [6.6, 8.3, 180, -18],
  [6.6, 7.7, 180, -18],
  [2.6, 12.6, 75, -14],
  [10, 13.2, 290, -14],
].forEach(([x = 0, z = 0, yaw = 0, pitch = 0], n) => {
  // The nearest line it hops at, along the way they face.
  const across = yaw % 180 !== 0;
  const at = across ? x : z;
  const of = (i: number): number => (across ? snow.xOf(i) : snow.zOf(i));
  const line = of(Math.round((at - of(0)) / snow.cell / 12) * 12 + 6);
  for (const side of [-1, 1]) {
    const to = line + side * 0.0001;
    r.look(yaw, pitch);
    Object.assign(p, { x: across ? to : x, z: across ? z : to, vx: 0, vz: 0, y: 0 });
    r.run(1.5, {}, 1);
    Object.assign(p, { x: across ? to : x, z: across ? z : to });
    r.save(`${name}-${n}${side < 0 ? 'a' : 'b'}`);
  }
});
console.log(r.view.cost);
