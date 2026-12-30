import { describe, expect, it } from 'vitest';
import { Ladder } from '../src/quality/ladder';
import { data } from './play';

const rules = data.graphics.ladder;
const [LOW, MEDIUM, HIGH, ULTRA] = [0, 1, 2, 3];

interface Kind {
  touch: boolean;
  /** What a frame takes at each level (ms), and the quickest its screen shows one. */
  ms: number[];
  screenMs?: number;
}

/** A device, and somebody on it: some time in a menu, some time at play. */
class Device {
  ladder: Ladder;
  readonly #kind: Kind;
  readonly moves: number[] = [];
  /** Every level that was ever to be seen, and not only tried behind their back. */
  readonly seen: number[] = [];
  px = 1e6;

  constructor(kind: Kind, kept: unknown = null) {
    this.#kind = kind;
    this.ladder = this.#made(kept);
  }

  #made(kept: unknown): Ladder {
    const { touch } = this.#kind;
    const [start, top] = touch ? [MEDIUM, HIGH] : [HIGH, ULTRA];
    return new Ladder(rules, { start, top, touch, px: this.px }, kept);
  }

  /** Closes the game, and opens it again. */
  again(px = this.px): this {
    this.px = px;
    this.ladder = this.#made(JSON.parse(JSON.stringify(this.ladder.kept)));
    return this;
  }

  menu(seconds: number): this {
    const { ms, screenMs = 1000 / 120 } = this.#kind;
    for (let t = 0; t < seconds * 1000;) {
      const took = ms[this.ladder.level] as number;
      const gap = Math.max(took, screenMs);
      if (this.ladder.frame(true, gap)) this.ladder.timed(took);
      this.#look();
      t += gap;
    }
    return this;
  }

  /** `strained` says how the seconds go: whether each one's the end of a slow spell. */
  play(seconds: number, strained: (level: number, s: number) => boolean = () => false): this {
    this.ladder.frame(false, 8);
    for (let s = 0; s < seconds; s++) {
      this.ladder.second(strained(this.ladder.level, s), false);
      this.ladder.frame(false, 8);
      this.#look();
    }
    return this;
  }

  #look(): void {
    const { level, trying } = this.ladder;
    if (this.moves.at(-1) !== level) this.moves.push(level);
    if (!trying && this.seen.at(-1) !== level) this.seen.push(level);
  }
}

describe('picking how much to draw', () => {
  it('gives a strong computer everything, and never asks again', () => {
    const d = new Device({ touch: false, ms: [1, 1, 2, 4] }).menu(20);
    expect(d.ladder.level).toBe(ULTRA);
    expect(d.seen).toEqual([HIGH, ULTRA]);
    d.again().menu(20).play(1000).menu(20);
    expect(d.seen).toEqual([HIGH, ULTRA]);
  });

  it('leaves a phone that only just manages on what it has always had', () => {
    // His own: a 120 a second screen, and about 8 ms a frame.
    const d = new Device({ touch: true, ms: [5, 8, 14, 25] }).menu(20);
    expect(d.moves).toEqual([MEDIUM]);
    d.play(500).menu(20).play(500).menu(20).again().menu(20);
    expect(d.moves).toEqual([MEDIUM]);
  });

  it('gives a strong phone High, but never Ultra by itself', () => {
    const d = new Device({ touch: true, ms: [1, 1.5, 2.5, 3] }).menu(20);
    expect(d.ladder.level).toBe(HIGH);
    expect(d.moves).not.toContain(ULTRA);
  });

  it('starts a weak one lower, before they have begun', () => {
    expect(new Device({ touch: true, ms: [28, 60, 90, 150] }).menu(30).ladder.level).toBe(LOW);
    expect(new Device({ touch: false, ms: [12, 20, 70, 99] }).menu(30).ladder.level).toBe(MEDIUM);
  });

  it('tries a level that is too much without anybody seeing it', () => {
    const d = new Device({ touch: false, ms: [1, 2, 3, 30] }).menu(20);
    expect(d.moves).toEqual([HIGH, ULTRA, HIGH]);
    expect(d.seen).toEqual([HIGH]);
  });

  it('puts it back when they start to play in the middle of a try', () => {
    const d = new Device({ touch: false, ms: [1, 1, 2, 4] });
    while (!d.ladder.trying) d.menu(0.05);
    d.play(1);
    expect(d.ladder.level).toBe(HIGH);
    // And carries on another time.
    expect(d.menu(20).ladder.level).toBe(ULTRA);
  });

  it('never goes back and forth, however it goes', () => {
    // It looks fine in the menu every time, and bogs down every time they play.
    const d = new Device({ touch: false, ms: [1, 1, 2, 4] });
    for (let i = 0; i < 40; i++) {
      d.menu(10).play(400, (level, s) => level === ULTRA && s === 30);
      if (i % 3 === 0) d.again();
    }
    expect(d.seen).toEqual([HIGH, ULTRA, HIGH, ULTRA, HIGH]);
  });

  it('only ever goes down while they play', () => {
    const d = new Device({ touch: false, ms: [1, 1, 2, 4] }).menu(20);
    const { length } = d.moves;
    d.play(2000, (_, s) => s === 100);
    expect(d.moves.slice(length)).toEqual([HIGH]);
  });

  it('goes softer before it goes plainer, from where everybody starts', () => {
    const { ladder } = new Device({ touch: true, ms: [5, 8, 14, 25] }).menu(20);
    expect(ladder.second(true, false)).toBe(false);
    expect(ladder.second(true, true)).toBe(true);
    expect(ladder.level).toBe(LOW);
    expect(ladder.second(true, true)).toBe(false);
  });

  it('looks again on another screen, after an update, or if what it kept is garbled', () => {
    const made = (): Device => new Device({ touch: false, ms: [1, 2, 3, 30] }).menu(20);
    const looked = (d: Device): boolean => d.menu(20).moves.length > 3;
    expect(looked(made().again())).toBe(false);
    expect(looked(made().again(4e6))).toBe(true);
    const { kept } = made().ladder;
    for (const bad of [
      { ...kept, version: 0 },
      { ...kept, level: 9 },
      { ...kept, strikes: 1 },
      'x',
      7,
    ])
      expect(new Device({ touch: false, ms: [1, 1, 2, 4] }, bad).menu(20).ladder.level).toBe(ULTRA);
  });
});
