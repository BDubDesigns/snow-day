// The three stuck cars out front of the Plowed Inn: as they're found, with a way dug past them, on their way out, and in the
// lot the morning after. node inn.mjs [storm]
import { parkedAt } from '../../src/core/drive';
import { leaversOn, leftFrom } from '../../src/core/leaving';
import { jobOn } from '../../src/core/job';
import { letOut, townOf } from '../../src/core/roam';
import { data, Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const which = process.argv[3] ?? 'all';
const r = new Rig(1200, 540, 'phone', id, 'bar');
const town = townOf(data);
letOut(r.state, r.data, town);
r.state.motor = parkedAt(r.data, 'bar');
const view = (name: string, x: number, z: number, tx: number, ty: number, tz: number): void => {
  r.put(x, z).face(tx, ty, tz).run(0.1);
  r.save(`inn-${name}`);
};
if (which !== 'later') {
  view('found', 9.6, 14.9, 1, 0.9, 12.4);
  view('across', 1, 15.6, 1, 0.9, 11.9);
  view('walk', 4, 8, 0, 0.9, 12);
  view('blue', -7.4, 14.6, -3, 0.7, 11.9);
}
if (which === 'all') {
  const { snow } = r.state;
  for (const a of [r.data.yard.path, ...r.data.yard.legs]) snow.wipe(a);
  const job = jobOn(r.state);
  job.done = true;
  for (let i = 0; i < 12; i++) {
    r.put(12, 14.6).face(0, 0.7, 13).run(1);
    if (i % 2) r.save(`inn-off${String(i).padStart(2, '0')}`);
  }
}
if (which !== 'found') {
  const leavers = leaversOn(data, ['bar']);
  r.state.snow.left = leftFrom(leavers, 'bar');
  r.state.snow.fall(r.state.snow.storm);
  letOut(r.state, r.data, town, leavers);
  view('lot', 9, 4, 18, 0.7, -1);
  view('gone', 9.6, 14.9, 1, 0.9, 12.4);
}
