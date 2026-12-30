import { describe, expect, it } from 'vitest';
import { Pace } from '../src/quality/pace';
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
      const next = this.#sharpness.next({ fps: fps(this.ratio), even: false }, this.ratio, 1.7);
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

/** A computer, and what the screen lets it show. It works out when each frame's done, and shows it at the next turn. */
class Computer {
  ratio = 1.4;
  readonly seen: number[] = [];
  strains = 0;
  fps = 0;
  readonly sharpness = new Sharpness(sharp, false);
  readonly #pace = new Pace(sharp.pace);
  #t = 0;
  #shown = 0;

  /** `drawMs` is what a frame takes to draw at a ratio of 1.4, `hz` the turns it has, and `workMs` what the page does. */
  run(seconds: number, drawMs: number, hz: number, workMs = 5, hitchEvery = 0): this {
    const turn = 1000 / hz;
    const till = this.#t + seconds * 1000;
    for (let i = 1; this.#t < till; i++) {
      const hitch = hitchEvery && i % hitchEvery === 0 ? 80 : 0;
      const took = Math.max(drawMs * (this.ratio / 1.4) ** 2, workMs) + hitch;
      // It's busy till then, and the screen shows it the next time it can.
      this.#t = Math.max(this.#t + took, this.#t);
      const shown = Math.max(this.#shown + turn, Math.ceil(this.#t / turn - 1e-6) * turn);
      this.#t = Math.max(this.#t, shown - turn);
      const second = this.#pace.frame(shown - this.#shown, workMs);
      this.#shown = shown;
      if (!second) continue;
      this.fps = second.fps;
      this.ratio = this.sharpness.next(second, this.ratio, 1.4, 0.9);
      if (this.sharpness.strained) this.strains++;
      this.seen.push(this.ratio);
    }
    return this;
  }
}

describe('a computer that is only let show so many', () => {
  it('stays sharp at a steady 30, once it has seen that softer is no faster', () => {
    const c = new Computer().run(600, 8, 30);
    expect(c.fps).toBeCloseTo(30, 0);
    expect(c.ratio).toBe(1.4);
    // One short look, and never again.
    expect(c.seen.filter((r) => r < 1.4).length).toBeLessThanOrEqual(3);
    expect(c.seen.lastIndexOf(Math.min(...c.seen))).toBeLessThan(8);
    expect(c.strains).toBe(0);
  });

  it('needs no second look when they pick another level', () => {
    const c = new Computer().run(30, 8, 30);
    const { length } = c.seen;
    c.sharpness.afresh();
    c.run(60, 14, 30);
    expect(c.seen.slice(length).every((r) => r === 1.4)).toBe(true);
  });

  it('is as soft as it takes to keep that pace, and no softer', () => {
    const c = new Computer().run(300, 40, 30);
    expect(c.fps).toBeCloseTo(30, 0);
    expect(c.ratio).toBeCloseTo(1.4 * sharp.step ** 2, 6);
    expect(c.strains).toBeLessThan(5);
  });

  it('stays sharp when that comes and goes, as it does with a power saver', () => {
    const c = new Computer().run(60, 6, 120).run(120, 6, 30).run(60, 6, 120);
    expect(c.ratio).toBe(1.4);
    expect(c.strains).toBe(0);
    c.run(60, 6, 30);
    expect(c.ratio).toBe(1.4);
  });

  it('gets back to sharp if a rough start has made it soft', () => {
    const c = new Computer().run(3, 90, 30);
    expect(c.ratio).toBeLessThan(1.4);
    c.run(12, 8, 30);
    expect(c.ratio).toBe(1.4);
  });

  it('lets a hitch now and then go by', () => {
    const c = new Computer().run(300, 8, 30, 5, 200);
    expect(c.seen.slice(10).every((r) => r === 1.4)).toBe(true);
  });

  it('still goes softer where that helps, and says so', () => {
    for (const [drawMs, hz] of [
      [30, 60],
      [32, 120],
      [45, 60],
      [60, 60],
      [33.3, 60],
    ] as const) {
      const c = new Computer().run(120, drawMs, hz);
      expect(c.ratio, `${String(drawMs)} ms at ${String(hz)}`).toBeLessThan(1.25);
      expect(c.strains).toBeGreaterThan(0);
    }
  });

  it('goes softer when it cannot even keep up with that', () => {
    const c = new Computer().run(60, 8, 30);
    expect(c.ratio).toBe(1.4);
    c.run(60, 50, 30);
    expect(c.ratio).toBeLessThan(1.2);
    expect(c.strains).toBeGreaterThan(0);
  });

  it('is not taken in by a page that is worn out itself, however even it comes', () => {
    const c = new Computer().run(60, 8, 30, 28);
    expect(c.strains).toBeGreaterThan(0);
  });
});
