import type { About } from './about';

/** One report, ready to go. */
export interface Parcel {
  about: About;
  json: string;
}

/** How a try went. `wait`: the site's only just had one from here. `offline`: it never got there. */
export type Went = 'sent' | 'wait' | 'offline' | 'full' | 'failed';
/** What's become of a report: how its last try went, or that it's on its way or behind another. */
export type Fate = Went | 'going' | 'queued';

export interface Clock {
  now: () => number;
  /** Calls back after `ms`. Returns a way to call it off. */
  later: (f: () => void, ms: number) => () => void;
}

const browserClock: Clock = {
  now: () => performance.now(),
  later: (f, ms) => {
    const timer = setTimeout(f, ms);
    return () => {
      clearTimeout(timer);
    };
  },
};

/**
 * Reports on their way out, one at a time. The site takes one every `waitS` from the same place, so a second
 * waits its turn and goes by itself, and so does one made with no connection. One the game sent by itself gets
 * a single try, since it's no loss.
 */
export class Outbox {
  readonly #post: (parcel: Parcel) => Promise<Went>;
  readonly #rules: { waitS: number; retryS: number; waiting: number };
  readonly #told: (about: About, fate: Fate) => void;
  readonly #clock: Clock;
  #waiting: Parcel[] = [];
  #busy = false;
  /** When the next that somebody asked for can go. */
  #clearAt = -Infinity;
  #callOff: (() => void) | null = null;

  constructor(
    post: (parcel: Parcel) => Promise<Went>,
    rules: { waitS: number; retryS: number; waiting: number },
    told: (about: About, fate: Fate) => void,
    clock: Clock = browserClock,
  ) {
    this.#post = post;
    this.#rules = rules;
    this.#told = told;
    this.#clock = clock;
  }

  /** Puts one in. If there's no room for any more, it says so and drops it. */
  add(parcel: Parcel): void {
    if (this.#waiting.length >= this.#rules.waiting) {
      this.#told(parcel.about, 'failed');
      return;
    }
    const behind = this.#busy || this.#waiting.length > 0;
    this.#waiting.push(parcel);
    const early = parcel.about.why === 'asked' && this.#clock.now() < this.#clearAt;
    if (behind || early) this.#told(parcel.about, 'queued');
    void this.#next();
  }

  /** The connection's back, so there's no need to wait out the clock. */
  nudge(): void {
    if (this.#clock.now() >= this.#clearAt) void this.#next();
  }

  #again(ms: number): void {
    this.#callOff?.();
    this.#callOff = this.#clock.later(() => {
      this.#callOff = null;
      void this.#next();
    }, ms);
  }

  async #next(): Promise<void> {
    const [parcel] = this.#waiting;
    if (this.#busy || !parcel) return;
    const { about } = parcel;
    const asked = about.why === 'asked';
    const early = this.#clearAt - this.#clock.now();
    if (asked && early > 0) {
      this.#again(early);
      return;
    }
    this.#busy = true;
    this.#told(about, 'going');
    const went = await this.#post(parcel);
    this.#busy = false;
    const { waitS, retryS } = this.#rules;
    const keep = asked && (went === 'wait' || went === 'offline');
    if (asked && (went === 'sent' || went === 'wait'))
      this.#clearAt = this.#clock.now() + waitS * 1000;
    if (!keep) this.#waiting.shift();
    this.#told(about, went);
    if (went === 'offline' && keep) this.#again(retryS * 1000);
    else void this.#next();
  }
}
