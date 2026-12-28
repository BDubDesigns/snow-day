import type { GameData } from '../data';

type Rules = GameData['look']['sharp'];

/**
 * How sharp the picture is, from how the frames are coming. It softens a step when they come slowly, and
 * tries a step back once they've come easily for a while. If that costs anything it's taken back, and it
 * waits longer before trying again, so it never goes back and forth.
 */
export class Sharpness {
  readonly #r: Rules;
  /** Seconds in a row that were slow, and that were good. */
  #slow = 0;
  #good: number[] = [];
  #waitS: number;
  /** A step up that's being tried out: what it was before, how fast that went, and how it's going now. */
  #trial: { ratio: number; fps: number; seen: number[] } | null = null;

  constructor(rules: Rules) {
    this.#r = rules;
    this.#waitS = rules.afterS;
  }

  /** Once a second. `ratio` is what's being drawn, and `full` as sharp as it goes here. Returns what to draw. */
  next(fps: number, ratio: number, full: number): number {
    const { slowFps, slowS, least, step, easyFps, trialS, keeps, longestS } = this.#r;
    // Hardly any frames at all is a page that was away, not a slow one.
    if (fps <= 5) {
      this.#good = [];
      return ratio;
    }
    const trial = this.#trial;
    if (fps < slowFps) {
      this.#good = [];
      if (++this.#slow < slowS) return ratio;
      this.#slow = 0;
      if (trial) this.#waitS = Math.min(longestS, this.#waitS * 2);
      this.#trial = null;
      return Math.min(ratio, Math.max(least, trial?.ratio ?? ratio * step));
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
    if (ratio >= full - 0.01 || fps < easyFps) {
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
