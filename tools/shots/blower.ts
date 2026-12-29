// The snowblower at work: from behind the bars, from outside, and what its plume costs.
// node blower.mjs [storm] [phone | wide | pc]
import { blowerOf } from '../../src/core/blower';
import type { Friend } from '../../src/coop/friend';
import { IDLE, newGame, type Input } from '../../src/core/state';
import { step } from '../../src/core/step';
import { Rig } from './rig';

const [id = 'deep', screen = 'phone', only = ''] = process.argv.slice(2);
const tier = screen === 'pc' ? 'pc' : 'phone';
const r =
  screen === 'phone' ? new Rig(912, 411, tier, id, 'drive') : new Rig(1280, 720, tier, id, 'drive');
const { state, view } = r;
const p = state.player;
const shoot = (name: string): void => {
  r.run(1 / 60, {}, 1);
  r.save(`blower-${id}-${name}`);
  console.log(name, view.cost, `${p.blow.mps.toFixed(2)} m/s, strain ${p.blow.strain.toFixed(2)}`);
};
for (let i = 0; i < 6 && p.shovel !== 'blower'; i++)
  r.run(0.1, { tool: true }).run(0.3, { tool: false });
if (!blowerOf(state, r.data)) throw new Error('no snowblower');
p.x = 5.6;
p.z = 8.4;
r.look(0, -24).run(0.8);
const want = (name: string): boolean => !only || only.split(',').includes(name);
if (want('ready')) shoot('ready');
r.run(3.2, { main: true });
if (want('right')) shoot('right');
r.run(0.05, { chuteLeft: true }).run(0.05, { chuteLeft: false }).run(1);
if (want('straight')) shoot('straight');
r.run(0.05, { chuteLeft: true }).run(0.05, { chuteLeft: false }).run(1.4);
if (want('left')) shoot('left');
if (want('down')) {
  r.look(0, -52).run(0.4);
  shoot('down');
}
if (want('out')) {
  // Somebody else at it, in the same snow, and you stand and watch.
  const other = newGame(r.data, 'x', state.snow, state.car);
  let input: Input = { ...IDLE, yaw: 0, pitch: -0.4 };
  const o = other.player;
  const play = (seconds: number, change: Partial<Input> = {}): void => {
    input = { ...input, ...change };
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      step(other, input, 1 / 60 + 1e-6, r.data);
      view.friend({ player: o } as Friend, other.events.splice(0) as never, state, 1 / 60);
      r.run(1 / 60, { main: false });
    }
  };
  while (o.shovel !== 'blower') play(0.05, { tool: !input.tool });
  Object.assign(o, { x: 6.6, z: 7.6 });
  Object.assign(p, { x: 9.6, z: 7, shovel: null });
  play(0.5, { tool: false });
  play(3, { main: true });
  const from = (name: string, x: number, z: number): void => {
    Object.assign(p, { x: o.x + x, z: o.z + z, y: state.snow.heightAt(o.x + x, o.z + z, true) });
    r.face(o.digAt.x, 0.6, o.digAt.z + 0.3);
    play(0.6);
    shoot(name);
  };
  from('front', -1.9, -3.4);
  from('side', -2.6, -0.9);
  from('back', -1.9, 1.9);
  play(0.05, { chuteLeft: true });
  play(0.05, { chuteLeft: false });
  play(0.05, { chuteLeft: true });
  play(0.05, { chuteLeft: false });
  from('other', 2.4, -2.2);
}
