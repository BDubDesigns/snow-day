import { describe, expect, it } from 'vitest';
import { Tempo } from '../src/quality/tempo';

const after = (...gaps: number[]): number => {
  const tempo = new Tempo();
  let now = 1000;
  for (const gap of [0, ...gaps]) tempo.tick((now += gap));
  return tempo.shares;
};

describe('how much fits in a frame', () => {
  it('is one share at the pace of a good phone, and no more after a single slow frame', () => {
    expect(after(8, 8, 8, 8)).toBe(1);
    expect(after(8, 8, 300)).toBe(1);
  });

  it('is more where every frame is slow, up to a point', () => {
    expect(after(170, 170, 170)).toBe(10);
    expect(after(9000, 9000, 9000)).toBe(40);
  });
});
