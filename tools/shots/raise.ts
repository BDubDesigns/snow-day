// How long each sliver of getting the store ready takes, and what looking out of it costs to draw.
import { Rig } from './rig';
import { enterStore } from '../../src/core/store';
import { data } from './rig';

const r = new Rig(915, 412, 'phone', 'fresh', 'hall');
r.view.render(r.state, 1 / 60);
const steps: number[] = [];
let frames = 0;
const all = data.career.shop.map((w) => w.tool);
const go = async (): Promise<void> => {
  const making = r.view.raiseStore();
  let left = performance.now();
  for (;;) {
    const t = performance.now();
    const got = making.next();
    steps.push(performance.now() - t);
    if (got.done) break;
    if (got.value === 'wait' || performance.now() - left > 2) {
      frames++;
      await new Promise((done) => setTimeout(done, 0));
      left = performance.now();
    }
  }
  const worst = [...steps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  console.log(
    'steps',
    steps.length,
    'frames',
    frames,
    'total',
    steps.reduce((a, b) => a + b, 0).toFixed(0),
  );
  console.log('worst', worst.map(([i, ms]) => `${String(i)}: ${ms.toFixed(1)}`).join('  '));
  if (process.argv[2]) console.log(steps.map((ms, i) => `${String(i)}:${ms.toFixed(1)}`).join(' '));
  const t = performance.now();
  r.view.visit(enterStore(data), all);
  r.view.render(r.state, 1 / 60);
  console.log('first frame inside', (performance.now() - t).toFixed(1));
  for (const n of [2, 3]) {
    const u = performance.now();
    r.view.render(r.state, 1 / 60);
    console.log('frame', n, (performance.now() - u).toFixed(1));
  }
  r.save('raise-in');
};
void go();
