// The town hall from all round its front yard. node hall.mjs <storm> [shot name to do only that one]
import { walkLegs } from '../../src/core/ground';
import { Rig } from './rig';

const id = process.argv[2] ?? 'fresh';
const only = process.argv[3];
const r = new Rig(912, 411, 'phone', id, 'hall');
const shots: [string, number, number, number, number][] = [
  ['start', -0.7, 8.7, 5, 4],
  ['left', -6.5, 8.7, -10, 6],
  ['right', 5, 8.7, 20, 8],
  ['up', -0.7, 4.5, -8, 18],
  ['porch', -0.7, 1.2, -8, 2],
  ['deck', -0.7, -2.4, -60, -4],
  ['side', 8.8, 2.8, 25, 6],
  ['wing', -4.6, 0.8, 10, 10],
  ['trim', 1.5, 8.7, 0, 24],
  ['bay', 10.6, 4.2, -30, 6],
  ['bush', 6.8, 1.8, 62, -4],
  ['door', 0.4, -2, -30, 2],
];
// These come after the walks have been cleared.
const bare: typeof shots = [
  ['walk', -0.7, 8.3, 2, -18],
  ['walkclose', -0.7, 5, 10, -50],
  ['step', -0.7, 1, 0, -28],
  ['corner', -1.2, -0.3, -70, -22],
  ['back', -0.7, -2.6, 172, -8],
  ['flag', -0.7, 6.8, -38, 40],
  ['nook', -2.9, -2.2, -20, -30],
  ['nook2', -8, -2.4, -32, -16],
  ['nook3', -3.2, -2.6, 10, -24],
  ['nook4', 4, -2.2, 60, -30],
  ['nook5', -2, -0.6, 12, -40],
  ['east', 6.5, 0.5, 60, -4],
];
let wiped = false;
for (const [name, x, z, yaw, pitch] of [...shots, ...bare]) {
  if (only && !only.split(',').includes(name)) continue;
  if (!wiped && bare.some((b) => b[0] === name)) {
    for (const leg of walkLegs(r.data.yard)) r.state.snow.wipe(leg);
    wiped = true;
  }
  r.put(x, z).look(yaw, pitch).run(0.4).save(`hall-${id}-${name}`);
}
