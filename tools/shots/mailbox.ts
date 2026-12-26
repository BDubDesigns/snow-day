// The mailbox in each yard: from where you start, and up close from both sides.
// node mailbox.mjs [house]
import { Rig } from './rig';

const id = process.argv[2] ?? 'single';
const r = new Rig(1100, 640, 'phone', process.argv[3] ?? 'fresh', id);
const { posts, spawn } = r.data.yard;
const box = posts.find((p) => p.kind === 'mailbox');
if (!box) throw new Error('no mailbox');
r.put(spawn.x, spawn.z).face(box.x, 0.9, box.z).run(0.3).save(`mailbox-${id}-0`);
for (const [n, x, z] of [
  [1, box.x + 1, box.z - 1],
  [2, box.x - 0.8, box.z - 0.9],
  [3, box.x + 0.9, box.z + 1.1],
] as const)
  r.put(x, z)
    .face(box.x, 1.05, box.z)
    .run(1 / 60)
    .save(`mailbox-${id}-${String(n)}`);
