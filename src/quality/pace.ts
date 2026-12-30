/** What counts as an even pace (src/data/schema.ts says what each is). */
export interface PaceRules {
  within: number;
  share: number;
  busy: number;
}

/** How the frames came over a second or so. */
export interface Second {
  fps: number;
  /**
   * They came as evenly as a clock, and the page had time to spare between them. That's how it looks when something
   * outside the game has set the pace: a laptop saving power, or a screen that only shows so many. It can also be a
   * graphics chip that only just keeps up, so whoever asks has to try and see.
   */
  even: boolean;
}

/** Listens to how the frames come, and says once a second. */
export class Pace {
  readonly #r: PaceRules;
  #gaps: number[] = [];
  #ms = 0;
  #busyMs = 0;

  constructor(rules: PaceRules) {
    this.#r = rules;
  }

  /** One frame: how long since the last, and how long the page worked on it (ms). Now and then it has news. */
  frame(gapMs: number, busyMs: number): Second | null {
    this.#gaps.push(gapMs);
    this.#ms += gapMs;
    this.#busyMs += busyMs;
    if (this.#ms < 1000) return null;
    const gaps = this.#gaps.sort((a, b) => a - b);
    const { within, share, busy } = this.#r;
    const middle = gaps[Math.floor(gaps.length / 2)] as number;
    const near = gaps.filter((ms) => Math.abs(ms - middle) <= middle * within).length;
    const second = {
      fps: (gaps.length * 1000) / this.#ms,
      even: near >= gaps.length * share && this.#busyMs <= this.#ms * busy,
    };
    this.#gaps = [];
    this.#ms = this.#busyMs = 0;
    return second;
  }
}
