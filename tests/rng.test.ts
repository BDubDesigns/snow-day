import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';

const draw = (rng: Rng, count: number): number[] => Array.from({ length: count }, () => rng.next());

describe('Rng', () => {
  it('gives the same sequence for the same seed', () => {
    expect(draw(new Rng('seed'), 20)).toEqual(draw(new Rng('seed'), 20));
    expect(draw(new Rng(42), 20)).toEqual(draw(new Rng(42), 20));
  });

  it('gives a different sequence for a different seed', () => {
    expect(draw(new Rng('a'), 5)).not.toEqual(draw(new Rng('b'), 5));
  });

  it('continues a sequence from its state', () => {
    const rng = new Rng('resume');
    draw(rng, 7);
    const copy = new Rng(rng.state);
    expect(draw(copy, 10)).toEqual(draw(rng, 10));
  });

  it('keeps every draw in range', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 1000; i++) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      const whole = rng.int(3, 5);
      expect(whole).toBeGreaterThanOrEqual(3);
      expect(whole).toBeLessThanOrEqual(5);
    }
  });
});
