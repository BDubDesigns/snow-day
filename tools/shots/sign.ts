// The clipboard on a phone: ready to sign, and down out of the way while they walk with it.
import { jobOn } from '../../src/core/job';
import { Rig } from './rig';

for (const [name, w, h] of [
  ['wide', 844, 390],
  ['small', 568, 320],
  ['tall', 390, 844],
] as const) {
  const r = new Rig(w, h, 'phone', undefined, 'short');
  r.run(0.3).run(0.05, { board: true }).run(0.6, { board: false }).save(`${name}up`);
  r.view.lowerBoard(true);
  r.run(0.6, { moveZ: 1 }).save(`${name}walk`);
  r.view.lowerBoard(false);
  r.run(1, { moveZ: 0 });
  const job = jobOn(r.state);
  job.ready = true;
  r.view.render(r.state, 1 / 60, true);
  console.log(name, r.view.signAt(), r.state.player.board);
  r.save(`${name}back`);
}
