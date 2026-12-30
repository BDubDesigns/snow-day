import { describe, expect, it } from 'vitest';
import { Sharpness } from '../src/quality/sharpness';
import { data } from './play';

const { sharp } = data.look;

/** A phone that manages this many frames a second at each sharpness. */
class Phone {
  ratio = 1.7;
  s = 0;
  /** Every change, and when it came. */
  readonly moves: [number, number][] = [];
  readonly #sharpness = new Sharpness(sharp, true);

  run(seconds: number, fps: (ratio: number) => number): this {
    for (let i = 0; i < seconds; i++) {
      const next = this.#sharpness.next(fps(this.ratio), this.ratio, 1.7);
      this.s++;
      if (next !== this.ratio) this.moves.push([this.s, next]);
      this.ratio = next;
    }
    return this;
  }
}

describe('how sharp the picture is', () => {
  it('lets one slow second go, and comes back after a bad patch', () => {
    const p = new Phone().run(30, () => 120).run(1, () => 24);
    expect(p.ratio).toBe(1.7);
    p.run(10, () => 120).run(4, () => 24);
    expect(p.ratio).toBeCloseTo(1.7 * sharp.step ** 2, 6);
    p.run(sharp.afterS * 2 + sharp.trialS * 2 + 2, () => 120);
    expect(p.ratio).toBeCloseTo(1.7, 6);
    const { length } = p.moves;
    p.run(600, () => 120);
    expect(p.moves).toHaveLength(length);
  });

  it('gives a step back if it costs frames, and asks less and less often', () => {
    const costs = (ratio: number): number => (ratio > 1.5 ? 90 : 120);
    const p = new Phone().run(2, () => 24).run(3600, costs);
    expect(p.ratio).toBeCloseTo(1.7 * sharp.step, 6);
    const ups = p.moves.filter(([, to]) => to > 1.5).map(([s]) => s);
    expect(ups.length).toBeLessThan(16);
    expect((ups[2] ?? 0) - (ups[1] ?? 0)).toBeGreaterThan((ups[1] ?? 0) - (ups[0] ?? 0));
  });

  it('keeps softening on a phone that cannot keep up, down to its floor and no further', () => {
    const p = new Phone().run(60, () => 20);
    expect(p.ratio).toBe(sharp.least);
    p.run(300, () => 45);
    expect(p.ratio).toBe(sharp.least);
  });

  it('goes down one step, and only one, when a fast screen keeps missing frames', () => {
    const p = new Phone().run(10, () => 120).run(300, () => 70);
    expect(p.ratio).toBeCloseTo(1.7 * sharp.step, 6);
    // It comes back when the frames do, and a screen that only ever shows 60 never knew.
    p.run(300, () => 118);
    expect(p.ratio).toBeCloseTo(1.7, 6);
    expect(new Phone().run(300, () => 59).moves).toEqual([]);
  });

  it('takes no notice of a page that was put away', () => {
    expect(new Phone().run(30, () => 0.2).moves).toEqual([]);
  });
});
