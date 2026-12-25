// The second house: the way in, the turn, the steps from below and from the top, and the steps being dug.
// node house.mjs [storm]
import { Rig } from './rig';
import { walkLegs } from '../../src/core/ground';

const id = process.argv[2] ?? 'fresh';
const part = process.argv[3] ?? 'far';
const r = new Rig(912, 411, 'phone', id, 'steps');
const { yard } = r.data;
const steps = yard.steps;
if (!steps) throw new Error('no steps');
const { snow } = r.state;
if (part === 'far') {
  r.look(-14, -8).run(0.4).save(`house-${id}-0`);
  r.put(-0.6, 2.2).look(-62, -14).run(0.4).save(`house-${id}-1`);
  r.put(-6.1, 0.2).look(0, -14).run(0.4).save(`house-${id}-2`);
  for (const leg of walkLegs(yard)) snow.wipe(leg);
  r.run(0.3).save(`house-${id}-3`);
  r.put(-4.2, -2.4).look(-55, -22).run(0.3).save(`house-${id}-4`);
  r.put(-6.2, -5.2).look(150, -30).run(0.3).save(`house-${id}-5`);
} else {
  const at = (n: number): [number, number, number] => {
    const z = steps.z - n * steps.treadM - 0.2;
    return [steps.x, snow.heightAt(steps.x, z), z];
  };
  r.put(steps.x + 0.1, steps.z + 0.72)
    .face(...at(0))
    .run(0.4)
    .save(`steps-${id}-0`);
  r.run(0.32, { main: true }).save(`steps-${id}-1`);
  r.run(0.3).save(`steps-${id}-2`);
  r.run(0.7).save(`steps-${id}-3`);
  r.look(75, -25).run(0.4).run(0.1, { main: false }).run(0.5).save(`steps-${id}-4`);
  r.look(0, -40).run(0.2);
  r.put(steps.x + 0.1, steps.z + 0.72 - steps.treadM * 2)
    .face(...at(2))
    .run(0.5)
    .save(`steps-${id}-5`);
  r.run(0.62, { main: true }).save(`steps-${id}-6`);
  r.run(0.7).save(`steps-${id}-7`);
}
