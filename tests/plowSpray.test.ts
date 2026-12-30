import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { standing } from '../src/core/drive';
import { newPlow } from '../src/core/plow';
import type { Burst } from '../src/view/particles';
import { PlowSpray } from '../src/view/plowSpray';
import { Tumblers } from '../src/view/tumblers';
import { data } from './play';

/** A second of plowing at this speed (m/s), heading north, with the snow going off to the right. */
function plowed(mps: number, off: [number, number] = [0, 0.7], much = 1): Burst[] {
  const motor = { ...standing({ x: 0, z: 0 }, 0, 'truck'), vz: -mps };
  const plow = Object.assign(newPlow(data, 'truck'), { up: 0, off, lands: [1.6, 1.6] });
  const spray = new PlowSpray(data, much);
  const all: Burst[] = [];
  const to = { puff: (b: Burst) => all.push(b), lies: () => 0.4 };
  for (let i = 0; i < 60; i++) spray.update(plow, motor, [0.5, 0.5], to, 1 / 60);
  return all;
}
const powder = (all: readonly Burst[]): Burst[] => all.filter((b) => b.mist);
/** How much of the sky it fills. */
const cloud = (all: readonly Burst[]): number =>
  powder(all).reduce((sum, b) => sum + b.size ** 2 * b.life * (b.alpha ?? 1), 0);

describe('the snow a plow throws up', () => {
  it('is a cloud on the side it throws to, that gets bigger the faster they go', () => {
    const [slow, fast] = [plowed(2), plowed(7)];
    for (const b of fast) expect(b.at.x).toBeGreaterThan(0.5);
    expect(powder(slow).length).toBeGreaterThan(5);
    expect(cloud(fast)).toBeGreaterThan(cloud(slow) * 3);
  });

  it('is thicker where the machine is good for it, and gone when nothing rolls off', () => {
    expect(powder(plowed(5, [0, 0.7], 2)).length).toBeGreaterThan(powder(plowed(5)).length * 1.7);
    expect(plowed(5, [0, 0])).toHaveLength(0);
    expect(plowed(0)).toHaveLength(0);
  });
});

describe('the lumps that tumble down a bank', () => {
  /** A bank that slopes down to the east, onto a bare road. */
  const bank = (x: number): number => Math.max(0, 1 - Math.max(0, x) * 0.7);

  it('roll downhill, come to rest on the snow, and never run past the pool', () => {
    const lumps = new Tumblers(new THREE.BufferGeometry(), 12);
    for (let i = 0; i < 30; i++) lumps.add({ x: 0.1, y: 1.1, z: i }, { x: 0.4, y: 0.3, z: 0 });
    for (let i = 0; i < 240; i++) lumps.update(bank, 1 / 60);
    expect(lumps.mesh.count).toBeLessThanOrEqual(12);
    const [m, at] = [new THREE.Matrix4(), new THREE.Vector3()];
    for (let i = 0; i < lumps.mesh.count; i++) {
      lumps.mesh.getMatrixAt(i, m);
      at.setFromMatrixPosition(m);
      expect(at.x).toBeGreaterThan(0.3);
      expect(at.y - bank(at.x)).toBeLessThan(0.05);
    }
  });

  it('go when a blade comes by and takes the snow they lie on', () => {
    const lumps = new Tumblers(new THREE.BufferGeometry(), 12);
    lumps.add({ x: 0, y: 0.5, z: 0 }, { x: 0, y: 0, z: 0 });
    for (let i = 0; i < 120; i++) lumps.update(() => 0.5, 1 / 60);
    expect(lumps.mesh.count).toBe(1);
    for (let i = 0; i < 120; i++) lumps.update(() => 0, 1 / 60);
    expect(lumps.mesh.count).toBe(0);
  });
});
