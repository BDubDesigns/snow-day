// The other player, from where you'd see them: standing, walking, and at every kind of work.
import type { Friend } from '../../src/coop/friend';
import { newGame, type Input, IDLE } from '../../src/core/state';
import { SnowField } from '../../src/core/snowField';
import { step } from '../../src/core/step';
import { Rig } from './rig';

const r = new Rig(900, 506, 'phone', 'fresh', 'short');
const other = newGame(r.data, 'x', new SnowField(r.data, r.state.snow.storm));
let input: Input = { ...IDLE };
const put = (x: number, z: number, yawDeg: number, pitchDeg: number): void => {
  Object.assign(other.player, { x, z, y: other.snow.heightAt(x, z, true) });
  input = { ...IDLE, yaw: (yawDeg * Math.PI) / 180, pitch: (pitchDeg * Math.PI) / 180 };
};
/** They get on with it, and you stand and watch. */
const play = (seconds: number, change: Partial<Input> = {}): void => {
  input = { ...input, ...change };
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    step(other, input, 1 / 60 + 1e-6, r.data);
    const did = other.events.splice(0);
    r.view.friend({ player: other.player } as Friend, did as never, r.state, 1 / 60);
    r.run(1 / 60);
  }
};
const from = (x: number, z: number, high = 0.9): void => {
  r.put(x, z).face(other.player.x, other.player.y + high, other.player.z);
};

put(-0.4, 6, -30, -8);
from(-0.9, 4.75, 1.25);
play(0.5);
r.save('f0-face');
put(-0.4, 6, 0, -12);
from(1.5, 5.6);
play(0.4);
r.save('f1-side');
play(0.55, { moveZ: 1 });
from(other.player.x + 1.9, other.player.z);
play(0.05);
r.save('f2-walk');
put(-0.4, 6.5, 0, -40);
from(1.3, 5.9, 0.6);
play(0.6, { moveZ: 0, main: true });
r.save('f3-dig');
play(1.1);
r.save('f4-full');
play(0.9, { pitch: -0.15 });
r.save('f5-carry');
play(0.16, { main: false });
r.save('f6-toss');
play(1);
// Round to the pusher, and off down the yard with it.
while (other.player.shovel !== 'pusher') {
  play(0.1, { tool: true });
  play(0.5, { tool: false, pitch: -0.5 });
}
play(1.1, { main: true, moveZ: 1 });
from(other.player.x + 1.8, other.player.z - 0.6, 0.6);
play(0.1);
r.save('f7-push');
while (other.player.shovel || other.player.brush || other.player.salting) {
  play(0.1, { main: false, moveZ: 0, tool: true });
  play(0.5, { tool: false });
}
play(0.5, { main: true, pitch: 0 });
r.save('f8-windup');
play(0.12, { main: false });
r.save('f9-throw');
console.log(r.view.cost, other.player.shovel, other.player.act.kind);
