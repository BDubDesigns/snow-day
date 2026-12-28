// Pushing, letting go and pushing again, a picture every few ticks, to catch the pile's look jumping.
// node repush.mjs <storm> [house] [from] [every]
import { Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const house = process.argv[3] ?? 'hall';
const r = new Rig(620, 1159, 'phone', id, house);
const name = (n: number): string => `re-${id}-${String(n).padStart(2, '0')}`;
let n = 0;
/** Plays on in short steps, taking a picture after each. */
const film = (frames: number, change = {}, s = 1 / 60): void => {
  for (let i = 0; i < frames; i++) r.run(s, change).save(name(n++));
};
r.run(0.05, { tool: true }).run(0.6, { tool: false });
r.look(0, -36).run(0.3).run(0.3, { main: true }).run(1.2, { moveZ: 1 });
film(4, {}, 1 / 15);
film(3, { main: false, moveZ: 0 }, 1 / 15);
r.run(0.4);
film(1);
r.run(0.24, { main: true });
film(8, { moveZ: 1 }, 1 / 30);
