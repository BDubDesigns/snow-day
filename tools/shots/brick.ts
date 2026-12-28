// The brick porch house from all round its front yard. node brick.mjs <storm> [shot names, with commas] [size]
import { walkLegs } from '../../src/core/ground';
import { Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const only = process.argv[3];
const size = Number(process.argv[4] ?? 1);
const r = new Rig(912 * size, 411 * size, 'phone', id, 'brick');
const shots: [string, number, number, number, number][] = [
  ['start', 2.35, 8.7, -6, 2],
  ['left', -6, 8.7, 10, 4],
  ['right', 8.5, 8.7, -38, 4],
  ['front', 0.5, 6.6, 0, 6],
  ['porch', 0.5, 3.4, 0, 4],
  ['door', 2.35, 0.6, 0, 2],
  ['window', 0.2, 0.9, -10, 0],
  ['rail', 4.6, 3.4, -45, -8],
  ['wing', -6, 3, 8, 6],
  ['side', 9, 1.5, -62, 4],
  ['back', 10.5, -3, -70, 6],
  ['maple', -3.6, 6.6, -62, 8],
  ['gate', 2.35, 4.6, 180, -8],
  ['across', 0.6, 0.3, 180, 6],
  ['over', 2.35, 8.7, 198, 6],
  ['fence', 6.2, 5.4, 150, -14],
  ['west', -7, 5.5, -80, 2],
];
// These come after the walk has been cleared.
const bare: typeof shots = [
  ['walk', 2.35, 8.3, 0, -20],
  ['steps', 2.35, 3.6, 0, -30],
  ['close', 2.35, 5, 10, -50],
];
let wiped = false;
for (const [name, x, z, yaw, pitch] of [...shots, ...bare]) {
  if (only && !only.split(',').includes(name)) continue;
  if (!wiped && bare.some((b) => b[0] === name)) {
    for (const leg of walkLegs(r.data.yard)) r.state.snow.wipe(leg);
    wiped = true;
  }
  r.put(x, z).look(yaw, pitch).run(0.4).save(`brick-${id}-${name}`);
}
