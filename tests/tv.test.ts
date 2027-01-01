import { describe, expect, it } from 'vitest';
import { lineOn, newTv, runsFor, saying, stepTv, type Tv } from '../src/core/tv';
import { game } from './play';

const { news } = game;
/** Leaves it on for this long (s). */
const on = (tv: Tv, s: number): Tv => {
  for (let t = 0; t < s - 1e-9; t += 1 / 60) stepTv(tv, game, 1 / 60);
  return tv;
};

describe('the weather on TV', () => {
  it('says every line in turn, and leaves each up long enough to read', () => {
    const tv = newTv(false);
    expect([lineOn(tv, game), saying(tv, game)]).toEqual([-1, '']);
    const said: string[] = [];
    for (let s = 0; s < runsFor(game); s += 0.1) {
      const line = saying({ ...tv, s }, game);
      if (line && said.at(-1) !== line) said.push(line);
    }
    expect(said).toEqual(news.lines.map((l) => l.says));
    for (const { says, ready = '', s } of news.lines)
      for (const text of [says, ready]) expect(text.length / s, text).toBeLessThan(20);
    // Not so long that anybody's stuck with it.
    expect(runsFor(game)).toBeLessThan(25);
  });

  it('only tells somebody to go and buy it if they have not', () => {
    const last = runsFor(game) - 0.5;
    expect(saying({ ...newTv(false), s: last }, game)).toMatch(/store/);
    expect(saying({ ...newTv(true), s: last }, game)).not.toMatch(/store/);
  });

  it('goes off when it is over, or as soon as they turn it off', () => {
    const tv = on(newTv(false), runsFor(game) - 0.2);
    expect(tv.off).toBe(false);
    on(tv, 0.4);
    expect([tv.off, saying(tv, game)]).toEqual([true, '']);
    const early = on(newTv(false), 2);
    early.off = true;
    let up = false;
    for (let t = 0; !up && t < 5; t += 1 / 60) up = stepTv(early, game, 1 / 60).up;
    expect(up).toBe(true);
    expect(early.s).toBeLessThan(2 + news.offS + 0.1);
  });
});
