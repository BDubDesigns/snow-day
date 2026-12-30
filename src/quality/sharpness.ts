/** How the picture softens when frames come slowly, and sharpens again (src/data/schema.ts says what each is). */
export interface SharpRules {
  slowFps: number;
  slowS: number;
  least: number;
  step: number;
  easyFps: number;
  fast: { fps: number; late: number; easy: number; least: number };
  afterS: number;
  trialS: number;
  keeps: number;
  longestS: number;
}

/**
 * How sharp the picture is, from how the frames are coming. It softens a step when they come slowly, and
 * tries a step back once they've come easily for a while. If that costs anything it's taken back, and it
 * waits longer before trying again, so it never goes back and forth.
 */
export class Sharpness {
  readonly #r: SharpRules;
  /** Whether it goes by what the screen can show too (`fast`). */
  readonly #keen: boolean;
  /** The most frames it has managed in a second: what this screen can show. */
  #best = 0;
  /** Seconds in a row that were slow, and that were good. */
  #slow = 0;
  #good: number[] = [];
  #waitS: number;
  /** A step up that's being tried out: what it was before, how fast that went, and how it's going now. */
  #trial: { ratio: number; fps: number; seen: number[] } | null = null;
  #strained = false;

  constructor(rules: SharpRules, keen: boolean) {
    this.#r = rules;
    this.#keen = keen;
    this.#waitS = rules.afterS;
  }

  /** Whether it's just had to put up with too many slow frames in a row, and that wasn't its own doing. */
  get strained(): boolean {
    return this.#strained;
  }

  /** It's been changed from outside, so what it was in the middle of finding out means nothing now. */
  afresh(): void {
    this.#slow = 0;
    this.#good = [];
    this.#trial = null;
  }

  /**
   * Once a second. `ratio` is what's being drawn, and `full` as sharp as it goes here. It never goes softer than
   * `floor`. Returns what to draw.
   */
  next(fps: number, ratio: number, full: number, floor = 0): number {
    const { slowFps, slowS, step, easyFps, fast, trialS, keeps, longestS } = this.#r;
    const least = Math.max(this.#r.least, floor);
    this.#strained = false;
    // Hardly any frames at all is a page that was away, not a slow one.
    if (fps <= 5) {
      this.#good = [];
      return ratio;
    }
    this.#best = Math.max(this.#best, Math.min(fps, 120));
    const hz = this.#keen && this.#best >= fast.fps ? this.#best : 0;
    const late = fps < hz * fast.late && ratio * step >= fast.least;
    const trial = this.#trial;
    if (fps < slowFps || late) {
      this.#good = [];
      if (++this.#slow < slowS) return ratio;
      this.#slow = 0;
      if (trial) this.#waitS = Math.min(longestS, this.#waitS * 2);
      this.#trial = null;
      this.#strained = !trial;
      return Math.min(
        ratio,
        Math.max(fps < slowFps ? least : fast.least, trial?.ratio ?? ratio * step),
      );
    }
    this.#slow = 0;
    if (trial) {
      trial.seen.push(fps);
      if (trial.seen.length < trialS) return ratio;
      this.#trial = null;
      // The first of them has the hitch of changing over in it.
      const seen = trial.seen.slice(1);
      if (seen.reduce((sum, v) => sum + v, 0) / seen.length >= trial.fps * keeps) return ratio;
      this.#waitS = Math.min(longestS, this.#waitS * 2);
      return trial.ratio;
    }
    if (ratio >= full - 0.01 || fps < Math.max(easyFps, hz * fast.easy)) {
      this.#good = [];
      return ratio;
    }
    this.#good.push(fps);
    if (this.#good.length < this.#waitS) return ratio;
    const before = this.#good.reduce((sum, v) => sum + v, 0) / this.#good.length;
    this.#good = [];
    this.#trial = { ratio, fps: before, seen: [] };
    return Math.min(full, ratio / step);
  }
}
