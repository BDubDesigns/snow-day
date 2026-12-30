// The yards that play differently: each from where you start, from somewhere along the walk, and from above.
// node yards.mjs <short|side|ring|hens> [storm] [cleared]
import { Rig } from './rig';
import { walkLegs } from '../../src/core/ground';

const [house = 'short', storm = 'fresh', how = ''] = process.argv.slice(2);
const r = new Rig(912, 411, 'phone', storm, house);
if (how) for (const leg of walkLegs(r.data.yard)) r.state.snow.wipe(leg);
const spots: Record<string, [x: number, z: number, yaw: number, pitch: number][]> = {
  short: [
    [-3, 8.45, 0, -12],
    [-3, 4.6, -14, -14],
    [-2.6, 1, 168, -10],
    [4, 6.6, -52, -8],
  ],
  side: [
    [-5.4, 8.7, 4, -8],
    [-5.4, 2, 0, -10],
    [-5.4, -4.4, 180, -8],
    [2, 7.6, -20, -2],
    [-5.3, -1.6, 24, 4],
  ],
  ring: [
    [0, 8.7, 0, -8],
    [-2.15, 4.4, 14, -14],
    [2.6, -0.3, 200, -10],
    [-6.5, 6.8, 48, -8],
  ],
  hens: [
    [-7.6, 8.7, 10, -8],
    [-7.6, -1.4, 100, -6],
    [6.6, -1.2, 28, -6],
    [4, 7.4, -30, -8],
  ],
};
(spots[house] ?? []).forEach(([x, z, yaw, pitch], i) => {
  r.put(x, z)
    .look(yaw, pitch)
    .run(0.35)
    .save(`yard-${house}${how && '-clear'}-${i}`);
});
