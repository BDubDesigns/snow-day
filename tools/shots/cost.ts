// What a frame costs the processor: rules, snow upload and arms, with nothing painted.
// node cost.mjs [storm]
import { Rig } from './rig';

const r = new Rig(64, 64, 'phone', process.argv[2]);
if (process.argv[3]) r.run(0.05, { tool: true }).run(0.3, { tool: false });
const at: number[] = [];
r.put(2, 4).look(0, -40);
r.save('cost');
for (let i = 0; i < 900; i++) {
  if (i % 40 === 0) r.input = { ...r.input, main: i % 80 === 0, moveZ: i % 120 === 0 ? 1 : 0 };
  const t = performance.now();
  r.run(1 / 60);
  at.push(performance.now() - t);
}
const s = at.sort((a, b) => a - b);
r.save('cost');
console.log(process.argv[2] ?? '', 'median', s[450], 'p99', s[890], 'max', s.at(-1), r.view.cost);
