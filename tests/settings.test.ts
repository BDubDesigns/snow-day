import { describe, expect, it } from 'vitest';
import { across, landOn } from '../src/view/settings/deck';
import { type Box, near } from '../src/view/settings/near';
import { data } from './play';

const { pages: feel } = data.look;

describe('the pages in Settings', () => {
  it('lie on the left once they have been passed, and wait on the right till then', () => {
    expect([0, 1, 2, 3].map((i) => across(i, 1))).toEqual([0, 0, 1, 1]);
    // Halfway to the next, only that one's on the move.
    expect([0, 1, 2, 3].map((i) => across(i, 1.5))).toEqual([0, 0, 0.5, 1]);
  });

  it('turn for a long swipe or a quick one, and come back for neither', () => {
    const { turnAt, flickPxPerMs: quick } = feel;
    expect(landOn(1, 1 + turnAt + 0.01, 0, feel)).toBe(2);
    expect(landOn(1, 1 - turnAt - 0.01, 0, feel)).toBe(0);
    expect(landOn(1, 1 + turnAt / 2, 0, feel)).toBe(1);
    expect(landOn(1, 1 + turnAt / 2, quick * 2, feel)).toBe(2);
    expect(landOn(1, 1 - turnAt / 2, -quick * 2, feel)).toBe(0);
    // Most of the way over, and then flicked back.
    expect(landOn(1, 1.8, -quick * 2, feel)).toBe(1);
    expect(landOn(1, 1, quick * 2, feel)).toBe(1);
  });
});

describe('going from one thing to the next', () => {
  const at = (left: number, top: number, width = 100, height = 40): Box => ({
    ...{ left, top },
    ...{ right: left + width, bottom: top + height },
  });
  // Two columns, and a wide one under them.
  const [a, b, c, d, wide] = [at(0, 0), at(120, 0), at(0, 50), at(120, 50), at(0, 100, 220)];
  const all = [a, b, c, d, wide];

  it('keeps to its row and its column', () => {
    expect(near(a, all, 'right')).toBe(1);
    expect(near(d, all, 'left')).toBe(2);
    expect(near(b, all, 'down')).toBe(3);
    expect(near(d, all, 'up')).toBe(1);
    expect(near(d, all, 'down')).toBe(4);
  });

  it('has nowhere to go past the end of a row, which is what turns the page', () => {
    expect(near(b, all, 'right')).toBeNull();
    expect(near(a, all, 'left')).toBeNull();
    expect(near(wide, all, 'right')).toBeNull();
    expect(near(a, all, 'up')).toBeNull();
    expect(near(wide, all, 'down')).toBeNull();
  });
});
