// What the walk looks like while a sloppy player clears it, start to finish.
import { Script } from '../../tests/play';
import { clearWalk } from '../../tests/walker';
import { Rig } from './rig';

for (const s of [80, 190, 280, 420]) {
  const play = new Script();
  clearWalk(play, { turnS: 0.55, thinkS: 0.5, slopM: 0.12, early: 0.15 }, s);
  const r = new Rig(960, 540, 'pc');
  const { snow } = r.state;
  snow.amount.set(play.state.snow.amount);
  snow.pack.set(play.state.snow.pack);
  snow.churn.set(play.state.snow.churn);
  snow.add(-30, 0, 20, 0.0001);
  r.state.job.done = play.state.job.done;
  r.put(-3, 8.3).look(0, -22).run(0.3).save(`midway-${s}`);
  console.log(s, play.state.job.share.toFixed(2), play.state.elapsedS.toFixed(0));
}
