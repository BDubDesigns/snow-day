// The main street from out in it, standing nobody can yet. node street.mjs <storm> <house> [only]
// Every spot is in the town's own metres.
import { placeOf, toYard } from '../../src/core/town';
import { Rig } from './rig';

const r = new Rig(1200, 640, 'phone', process.argv[2] ?? 'fresh', process.argv[3] ?? 'short');
const only = process.argv[4];
const place = placeOf(r.data, process.argv[3] ?? 'short');
const LOOKS: Record<string, [number[], number[], number]> = {
  corner: [[4, 1.7, -122], [-14, 2.4, -146], 58],
  station: [[-1, 1.7, -139], [-14, 2.6, -141], 62],
  bar: [[1, 1.7, -155], [-10, 2.3, -154], 58],
  north: [[2, 1.7, -40], [-1, 6, -140], 50],
  south: [[2, 1.7, -90], [1, 6, 60], 50],
  peaks: [[2, 1.7, 60], [2, 14, 150], 40],
  ridge: [[2, 1.7, -190], [2, 14, -300], 40],
  above: [[60, 70, -40], [-10, 0, -110], 60],
};
for (const [name, [from, to, fov]] of Object.entries(LOOKS)) {
  if (only && only !== name) continue;
  const at = ([x = 0, y = 0, z = 0]: number[]): { x: number; y: number; z: number } => ({
    ...toYard(place, { x, z }),
    y,
  });
  r.view.still(r.state, at(from), at(to), fov);
  r.grab(`street-${name}`);
}
