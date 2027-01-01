// The red barn out by the highway: as it's found, from its doors, and the camper coming out. node barn.mjs [storm]
import { parkedAt } from '../../src/core/drive';
import { jobOn } from '../../src/core/job';
import { letOut, townOf } from '../../src/core/roam';
import { data, Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const r = new Rig(1200, 540, 'phone', id, 'barn');
letOut(r.state, r.data, townOf(data));
r.state.motor = parkedAt(r.data, 'barn');
const view = (name: string, x: number, z: number, tx: number, ty: number, tz: number): void => {
  r.put(x, z).face(tx, ty, tz).run(0.1);
  r.save(`barn-${name}`);
};
view('found', 2.6, 10.6, 4, 1.9, -2);
view('house', 0.5, 11.4, -4, 1.6, -4);
view('doors', 6.6, 4.5, 6.6, 1.8, -2);
for (const a of [r.data.yard.path, ...r.data.yard.legs]) r.state.snow.wipe(a);
jobOn(r.state).done = true;
for (let i = 0; i < 12; i++) {
  r.put(2.2, 5.5)
    .face(6.6, 1.2, -1.5 + Math.max(0, i - 4))
    .run(1);
  if (i % 2) r.save(`barn-off${String(i).padStart(2, '0')}`);
}
