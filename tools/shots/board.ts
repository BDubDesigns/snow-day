// The board in the garage that says who called, with so many on it. node board.mjs [how many] [phone width]
import { wakeUp } from '../../src/core/garage';
import { letOut, townOf } from '../../src/core/roam';
import { stopAt } from '../../src/core/places';
import type { Offer } from '../../src/core/career';
import { notesFor } from '../../src/view/garage/notes';
import { createRequire } from 'node:module';
import { data, Rig } from './rig';

const { createCanvas } = createRequire('/opt/node-tools/node_modules/')('@napi-rs/canvas') as {
  createCanvas: (w: number, h: number) => unknown;
};
Object.assign(globalThis, {
  document: { createElement: () => createCanvas(8, 8), createElementNS: () => createCanvas(8, 8) },
});
const n = Number(process.argv[2] ?? 3);
const r = new Rig(Number(process.argv[3] ?? 844), 390, 'phone', 'fresh', 'single');
r.view.setHour('morning');
letOut(r.state, r.data, townOf(r.data));
r.state.motor = stopAt(r.data, 'home', 'car');
const ids =
  n === 1
    ? ['alder']
    : ['hall', 'birch', 'whitlock', 'rowan', 'tamarack', 'manor', 'halloran', 'pruitt', 'juniper'];
const offers = ids
  .flatMap((id) => data.career.neighbors.filter((b) => b.id === id))
  .slice(0, n)
  .map((neighbor, i): Offer => ({
    ...{ neighbor, pays: neighbor.pays, usual: neighbor.pays, car: false, icy: false },
    ...{ story: i === 0, urgent: i === 1, double: i === 0 ? 'first' : i === 1 ? 'rush' : null },
    ...{ ...(i === 1 && { by: 'morning' as const }) },
  }));
const notes = notesFor(data, offers);
console.log(notes.map((v) => v.name + '/' + v.kind).join(', '));
const home = wakeUp(data);
const look = (name: string, x: number, z: number, yaw: number, pitch = 0): void => {
  Object.assign(home, { x, z, yaw: (yaw * Math.PI) / 180, pitch: (pitch * Math.PI) / 180 });
  r.view.stayHome({
    homebody: home,
    tools: ['red'],
    load: ['red'],
    notes,
    is: 'car',
    wanted: [],
    open: 1,
    lit: 1,
  });
  for (let i = 0; i < 40; i++) r.view.render(r.state, 1 / 60, false);
  r.save(`board${String(n)}-${name}`);
  console.log(name, JSON.stringify(r.view.seekAt(r.state)));
};
const { start } = data.garage;
look('1start', start.x, start.z, -52);
look('2near', 0.3, -1.9, 0);
look('3far', 0, 1, 5);
look('4wake', start.x, start.z, start.yawDeg, start.pitchDeg);
