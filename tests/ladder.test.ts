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
  /**
   * For this long (s) the page is still getting ready. Then a frame that's timed takes this long (ms), whatever's drawn,
   * and one in every six comes late. The rest come as quickly as ever.
   */
  busy?: { s: number; ms: number };
}

/** A device, and somebody on it: some time in a menu, some time at play. */
class Device {
  ladder: Ladder;
  readonly #kind: Kind;
  readonly moves: number[] = [];
  /** Every level that was ever to be seen, and not only tried behind their back. */
  readonly seen: number[] = [];
  px = 1e6;
  day = 0;
  #busyMs: number;

  constructor(kind: Kind, kept: unknown = null) {
    this.#kind = kind;
    this.#busyMs = (kind.busy?.s ?? 0) * 1000;
    this.ladder = this.#made(kept);
  }

  #made(kept: unknown): Ladder {
    const { touch } = this.#kind;
    const [start, top] = touch ? [MEDIUM, HIGH] : [HIGH, ULTRA];
    return new Ladder(rules, { start, top, touch, px: this.px }, kept, this.day * 86_400_000);
  }

  /** Closes the game, and opens it again. */
  again(px = this.px, days = 0): this {
    this.px = px;
    this.day += days;
    this.ladder = this.#made(JSON.parse(JSON.stringify(this.ladder.kept)));
    return this;
  }

  menu(seconds: number): this {
    const { ms, screenMs = 1000 / 120, busy } = this.#kind;
    for (let [t, n] = [0, 0]; t < seconds * 1000; n++) {
      const took = ms[this.ladder.level] as number;
      const late = busy && this.#busyMs > 0 ? busy.ms : 0;
      let gap = Math.max(took, screenMs, n % 6 ? 0 : late);
      if (this.ladder.frame(true, gap)) {
        gap = Math.max(gap, took, late);
        this.ladder.timed(Math.max(took, late));
      }
      this.#look();
      this.#busyMs -= gap;
      t += gap;
    }
    return this;
  }

  /** `strained` says how the seconds go: whether each one's the end of a slow spell. `softest` is whether it's as soft as it goes. */
  play(
    seconds: number,
    strained: (level: number, s: number) => boolean = () => false,
    softest = false,
  ): this {
    this.ladder.frame(false, 8);
    for (let s = 0; s < seconds; s++) {
      this.ladder.second(strained(this.ladder.level, s), softest);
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

  it('does not take a page that is still getting ready for a slow phone', () => {
    // His own, on the day: timed at 27.6 ms while the frames round it came 119 a second. It sat on Low from then on.
    const ms = [4.5, 7, 11, 25];
    for (const s of [4, 7]) {
      const d = new Device({ touch: true, ms, busy: { s, ms: 27.6 } }).menu(20);
      expect(d.moves, `busy for ${String(s)} s`).toEqual([MEDIUM]);
      expect(d.ladder.kept.strikes[MEDIUM] ?? 0).toBe(0);
    }
    // Even if it goes on for as long as they'd ever look at a menu, or they start to play in the middle.
    const on = new Device({ touch: true, ms, busy: { s: 600, ms: 27.6 } })
      .menu(60)
      .play(60)
      .menu(60);
    expect(on.moves).toEqual([MEDIUM]);
    const off = new Device({ touch: true, ms, busy: { s: 9, ms: 27.6 } });
    for (let i = 0; i < 5; i++) off.menu(4).play(60);
    expect(off.moves).toEqual([MEDIUM]);
  });

  it('still starts a slow phone lower while the page is getting ready', () => {
    const busy = { s: 6, ms: 90 };
    const d = new Device({ touch: true, ms: [22, 30, 60, 150], busy }).menu(30);
    expect(d.ladder.level).toBe(LOW);
    d.play(400).menu(10).play(400).menu(10);
    // A look at Medium later on is behind their back, and it's no better.
    expect(d.seen).toEqual([MEDIUM, LOW]);
  });

  it('gets a phone back to where it started, with no more to spare than it had then', () => {
    // Something else had the phone busy for a while, and it came down as they played.
    const d = new Device({ touch: true, ms: [4.5, 7, 11, 25] }).menu(10);
    d.play(10, (_, s) => s === 5, true);
    expect(d.ladder.level).toBe(LOW);
    // Half a minute that's gone well, and then a menu for as long as it takes to pick the next storm.
    expect(d.play(40).menu(2).ladder.level).toBe(MEDIUM);
    // One that really is too much gets no more tries than it ever did.
    for (let i = 0; i < 10; i++) d.play(100, (level, s) => level > LOW && s === 50, true).menu(4);
    expect(d.ladder.level).toBe(LOW);
    expect(d.seen).toEqual([MEDIUM, LOW, MEDIUM, LOW]);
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

  it('gives one that was too much another try days later, and longer after each time', () => {
    const slow = (level: number, s: number): boolean => level === ULTRA && s === 30;
    const d = new Device({ touch: false, ms: [1, 1, 2, 4] });
    for (let i = 0; i < 6; i++) d.menu(10).play(400, slow);
    expect(d.seen).toEqual([HIGH, ULTRA, HIGH, ULTRA, HIGH]);
    const tried: number[] = [];
    for (let day = 1; day <= 40; day++) {
      const { length } = d.seen;
      d.again(d.px, 1);
      for (let i = 0; i < 4; i++) d.menu(10).play(400, slow);
      // Once in a visit at the most.
      expect(d.seen.length - length).toBeLessThanOrEqual(2);
      if (d.seen.length > length) tried.push(day);
    }
    expect(tried).toEqual([1, 3, 7, 15, 31]);
  });

  it('gets back up once whatever held it down has gone, whenever that was', () => {
    // It was saving power, and too slow for anything but Low.
    const weak = new Device({ touch: false, ms: [12, 40, 70, 99] });
    for (let i = 0; i < 6; i++) weak.menu(10).play(400);
    expect(weak.ladder.level).toBe(LOW);
    const { kept } = weak.ladder;
    const strong = new Device({ touch: false, ms: [1, 1, 2, 4] }, kept);
    expect(strong.again(strong.px, 1).menu(20).ladder.level).toBe(ULTRA);
    // From before it kept count of the days, too.
    const old = { ...kept, most: LOW, strikes: [0, 2], out: undefined };
    expect(new Device({ touch: false, ms: [1, 1, 2, 4] }, old).menu(20).ladder.level).toBe(ULTRA);
  });

  it('gets straight back up on the next visit, or a few seconds into a menu', () => {
    // What a computer kept that was held to 30 a second by its power saver, and then sat on Low at 120 a second.
    const kept = { version: rules.version, level: LOW, most: ULTRA, strikes: [0, 1, 1], px: 1e6 };
    const ms = [0.8, 1, 2, 4];
    const d = new Device({ touch: false, ms }, kept).menu(8);
    expect(d.ladder.level).toBe(ULTRA);
    // Or the whole of it in one visit.
    const e = new Device({ touch: false, ms }).menu(10);
    e.play(20, (_, s) => s % 4 === 3, true);
    expect(e.ladder.level).toBe(LOW);
    expect(e.menu(12).ladder.level).toBe(ULTRA);
  });

  it('tries again if it has got quicker, but only once in a visit', () => {
    const kind = { touch: false, ms: [4, 8, 14, 30] };
    const slow = (level: number, s: number): boolean => level > LOW && s % 30 === 29;
    const d = new Device(kind);
    for (let i = 0; i < 8; i++) d.menu(20).play(300, slow, true);
    const { length } = d.seen;
    d.menu(100);
    expect(d.seen).toHaveLength(length);
    // They've plugged it in.
    kind.ms = [0.8, 1, 2, 4];
    expect(d.menu(60).ladder.level).toBe(ULTRA);
    // And if it goes on like that, it's had its try.
    for (let i = 0; i < 20; i++) {
      kind.ms = i % 2 ? [0.8, 1, 2, 4] : [4, 8, 14, 30];
      d.menu(60).play(300, slow, true);
    }
    const now = d.seen.length;
    expect(now - length).toBeLessThan(12);
    for (let i = 0; i < 20; i++) {
      kind.ms = i % 2 ? [0.8, 1, 2, 4] : [4, 8, 14, 30];
      d.menu(60).play(300, slow, true);
    }
    expect(d.seen).toHaveLength(now);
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
      { ...kept, out: null },
      { ...kept, took: ['x'] },
      { ...kept, took: 3 },
      { ...kept, out: { at: 1 } },
      'x',
      7,
    ])
      expect(new Device({ touch: false, ms: [1, 1, 2, 4] }, bad).menu(20).ladder.level).toBe(ULTRA);
  });
});
