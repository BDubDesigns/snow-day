// What another player costs to draw, against the same yard without them.
import type { Friend } from '../../src/coop/friend';
import { newGame, IDLE } from '../../src/core/state';
import { SnowField } from '../../src/core/snowField';
import { step } from '../../src/core/step';
import { Rig } from './rig';

const r = new Rig(900, 506, 'phone', 'fresh', 'short');
const other = newGame(r.data, 'x', new SnowField(r.data, r.state.snow.storm));
Object.assign(other.player, { x: 0.6, z: 5.5 });
r.put(-0.6, 7).face(0.6, 0.9, 5.5);
for (const there of [false, true, false, true]) {
  let ms = 0;
  let [triangles, calls, most] = [0, 0, 0];
  for (let i = 0; i < 40; i++) {
    step(other, { ...IDLE, main: i % 30 < 20, pitch: -0.7 }, 1 / 60 + 1e-6, r.data);
    const t = performance.now();
    if (there) r.view.friend({ player: other.player } as Friend, [], r.state, 1 / 60);
    else r.view.friend(null, [], r.state, 1 / 60);
    const took = performance.now() - t;
    ms += took;
    r.view.render(r.state, 1 / 60);
    triangles += r.view.cost.triangles / 40;
    calls += r.view.cost.calls / 40;
    most = Math.max(most, r.view.cost.triangles);
  }
  console.log(
    there ? 'with a friend' : 'alone        ',
    `${String(Math.round(triangles / 1000))}k triangles a frame, ${calls.toFixed(0)} draws, at most ${String(Math.round(most / 1000))}k,`,
    `${(ms / 40).toFixed(2)} ms of script`,
  );
}
