import { describe, expect, it } from 'vitest';
import { atHouse } from '../src/core/house';
import { SnowField } from '../src/core/snowField';
import { game as data } from './play';

const sum = (a: Float32Array): number => a.reduce((n, v) => n + v, 0);

describe('yards without any ice', () => {
  const [one, other] = ['short', 'shed'].map((h) => atHouse(data, h));
  if (!one || !other) throw new Error('No yards');

  it('keep nothing of their own for it, so more of them can be ready at once', () => {
    const [a, b] = [new SnowField(one), new SnowField(other)];
    for (const of of ['ice', 'salt', 'wet', 'broken', 'lift', 'iced'] as const)
      expect(a[of]).toBe(b[of]);
  });

  it('are left alone by what goes on where there is some', () => {
    const [icy, plain] = [new SnowField(one, undefined, true), new SnowField(other)];
    icy.fall(icy.storm, true);
    const { patch } = one.ice;
    icy.wipe({ x: patch.x, z: patch.z, w: 0.6, d: 0.6 });
    icy.fall(icy.storm, true);
    icy.scatter(patch.x, patch.z, 0.8, 1, 1);
    for (let i = 0; i < 50; i++) icy.melt(0.1);
    expect(sum(icy.ice)).toBeGreaterThan(0);
    expect(sum(icy.wet)).toBeGreaterThan(0);
    for (const of of ['ice', 'salt', 'wet', 'broken', 'lift'] as const)
      expect(sum(plain[of])).toBe(0);
    // And the next morning it's gone from there too.
    icy.fall(icy.storm, false);
    for (const of of ['ice', 'salt', 'wet', 'broken', 'lift'] as const)
      expect(sum(icy[of])).toBe(0);
  });
});
