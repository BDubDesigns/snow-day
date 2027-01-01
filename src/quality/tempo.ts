/** A frame that's had this long (ms) has room for one share of whatever's being sent or worked out. */
const SHARE_MS = 17;
/** The most shares there ever are. */
const MOST = 40;

/**
 * How many shares of a big job there's room for in a frame. One, when the frames come quickly. Where they're slow there
 * are so few of them that it has to be more, or nothing would ever be ready.
 */
export class Tempo {
  #last = 0;
  #gaps: number[] = [];

  /** Once a frame. */
  tick(now: number): void {
    this.#gaps = [...this.#gaps, now - this.#last].slice(-3);
    this.#last = now;
  }

  /** One slow frame on its own doesn't count, or it would bring on the next. */
  get shares(): number {
    return Math.min(MOST, Math.max(1, Math.min(...this.#gaps) / SHARE_MS));
  }
}
