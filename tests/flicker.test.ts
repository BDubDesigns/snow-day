import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildGarage } from '../src/view/garage/room';
import { fights } from './flicker';
import { data } from './play';

describe('things in the garage sharing a face', () => {
  const steps = buildGarage(data);
  let built = steps.next();
  while (!built.done) built = steps.next();
  const { solid, bright } = built.value;
  const { room } = data.garage;

  it('never has two colours fighting over the same spot anywhere they can see', () => {
    // Up against the walls and under the floor there's nobody to see it.
    const seen = fights([...solid, bright]).filter(
      ({ at }) =>
        at.y > 0.001 && Math.abs(at.x) < room.w / 2 - 0.001 && Math.abs(at.z) < room.d / 2 - 0.001,
    );
    expect(
      seen.map(
        (f) =>
          `${f.colours} at ${f.at
            .toArray()
            .map((v) => v.toFixed(2))
            .join()}`,
      ),
    ).toEqual([]);
  });

  it('finds one when there is one', () => {
    const box = (w: number, colour: number): THREE.BufferGeometry => {
      const geo = new THREE.BoxGeometry(w, 1, 1);
      const { r, g, b } = new THREE.Color(colour);
      const all = Array.from({ length: geo.getAttribute('position').count }, () => [
        r,
        g,
        b,
      ]).flat();
      return geo.setAttribute('color', new THREE.Float32BufferAttribute(all, 3));
    };
    expect(fights([box(1, 0xff0000), box(2, 0x00ff00)]).length).toBeGreaterThan(0);
    expect(fights([box(1, 0xff0000), box(2, 0x00ff00).translate(0, 5, 0)])).toEqual([]);
  });
});
