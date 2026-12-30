/** What a ladder goes by. All of it's in the game's data. */
export interface LadderRules {
  /** Goes up whenever the levels change so much that what a device found out before means nothing. */
  version: number;
  /** A level has this many frames to settle in, or this long (ms), before any are timed. The first of all has longer. */
  settle: { frames: number; ms: number; firstMs: number };
  /** How many frames are timed. The middle one counts. */
  frames: number;
  /** The share of a frame's time one may take, on the spot, for the level to be any good. The rest is for the work. */
  room: number;
  /** Slower than this (frames a second), and it starts out a level lower. */
  poorFps: number;
  /** The fastest screen worth keeping up with (frames a second), for a finger and for a mouse. */
  aimFps: { touch: number; desk: number };
  /** This many good seconds of play in a row, and a level that was too much once may be tried again. */
  againS: number;
  /** Too much this often, and it's never tried again. */
  strikes: number;
  /** A screen with this many times the pixels, or this many times fewer, is another screen. */
  otherScreen: number;
}

/** What a device has found out, to start from the next time. */
export interface Kept {
  version: number;
  level: number;
  /** The highest that's any good here, as far as it knows. */
  most: number;
  /** How often each level has been too much. */
  strikes: number[];
  /** How many pixels its screen had. */
  px: number;
}

interface Try {
  /** The level to go back to if this one's too much, or null for a look at the one it's on. */
  from: number | null;
  /** It's only just come down to this one, so there's no use in trying the one above. */
  fell: boolean;
  frames: number;
  waitedMs: number;
  took: number[];
}

/**
 * Picks how much is drawn, by timing real frames on the device it's on. It goes up only while nobody's playing: it
 * draws the next level where it won't be noticed, times that, and keeps it if there's room to spare. While somebody's
 * playing it can only come down, and a level that's been too much `strikes` times is never tried again, so it can't go
 * back and forth.
 */
export class Ladder {
  readonly #r: LadderRules;
  /** Where every device of this kind starts. */
  readonly #start: number;
  readonly #aimFps: number;
  readonly #px: number;
  #level: number;
  #most: number;
  readonly #strikes: number[];
  /** There's something to find out, the next time nobody's playing. */
  #due: boolean;
  #try: Try | null = null;
  #first = true;
  #goodS = 0;
  /** What the screen can show, going by the best it's been seen to do (ms a frame). */
  #frameMs = 1000 / 60;
  readonly #gaps: number[] = [];

  constructor(
    rules: LadderRules,
    { start, top, touch, px }: { start: number; top: number; touch: boolean; px: number },
    kept: unknown,
  ) {
    this.#r = rules;
    this.#start = start;
    this.#aimFps = touch ? rules.aimFps.touch : rules.aimFps.desk;
    this.#px = px;
    const old = known(kept, rules, px);
    this.#level = Math.min(top, old?.level ?? start);
    this.#most = Math.min(top, old?.most ?? top);
    this.#strikes = old?.strikes ?? [];
    this.#due = !old;
  }

  /** The level to draw. */
  get level(): number {
    return this.#level;
  }

  /** Whether that one's only being tried, so whatever's new in it had better not show yet. */
  get trying(): boolean {
    return this.#try?.from != null;
  }

  get kept(): Kept {
    return {
      version: this.#r.version,
      level: this.#try?.from ?? this.#level,
      most: this.#most,
      strikes: [...this.#strikes],
      px: this.#px,
    };
  }

  /**
   * Every frame, before it's drawn. `idle` is whether nobody's playing, and `gapMs` how long it's been since the last
   * one. Returns true if this one's to be timed, start to finish, and told to `timed`.
   */
  frame(idle: boolean, gapMs: number): boolean {
    if (!idle) {
      if (this.#try?.from != null) this.#level = this.#try.from;
      this.#try = null;
      return false;
    }
    if (!this.#due) return false;
    this.#try ??= { from: null, fell: false, frames: 0, waitedMs: 0, took: [] };
    const t = this.#try;
    this.#screen(gapMs);
    t.frames++;
    // One that took an age is the page making things, or put away. It hasn't settled any more for that.
    t.waitedMs += Math.min(gapMs, 250);
    const { frames, ms, firstMs } = this.#r.settle;
    if (this.#first ? t.waitedMs < firstMs : t.frames < frames && t.waitedMs < ms) return false;
    this.#first = false;
    return true;
  }

  /** How long that one took, all told (ms). */
  timed(ms: number): void {
    const t = this.#try;
    if (!t) return;
    t.took.push(ms);
    const enough = t.took.length >= this.#r.frames;
    // There's no use in going on about one that's nowhere near.
    const hopeless = t.took.length >= 3 && Math.min(...t.took) > this.#poorMs * 2;
    if (enough || hopeless) this.#judge(t, middle(t.took));
  }

  /**
   * Once a second while somebody's playing. `strained` is whether frames have just been too slow for too long, and
   * `softest` whether the picture's already as soft as it goes at this level. Returns true if it went down.
   */
  second(strained: boolean, softest: boolean): boolean {
    this.#goodS = strained ? 0 : this.#goodS + 1;
    if (this.#goodS >= this.#r.againS && this.#level < this.#most) this.#due = true;
    // Above where everybody starts, what's extra goes first. From there on down, it goes softer before it goes plainer.
    if (!strained || this.#level === 0 || (!softest && this.#level <= this.#start)) return false;
    this.#tooMuch(this.#level--);
    this.#due = false;
    return true;
  }

  get #poorMs(): number {
    return 1000 / this.#r.poorFps;
  }

  /** The quickest frames say what the screen can show. */
  #screen(gapMs: number): void {
    this.#gaps.push(gapMs);
    if (this.#gaps.length < 30) return;
    const quick = this.#gaps.sort((a, b) => a - b)[7] as number;
    this.#gaps.length = 0;
    this.#frameMs = Math.max(1000 / this.#aimFps, Math.min(this.#frameMs, quick));
  }

  #judge(t: Try, tookMs: number): void {
    const next = (from: number | null, fell = false): void => {
      this.#try = { from, fell, frames: 0, waitedMs: 0, took: [] };
    };
    const good = tookMs <= this.#frameMs * this.#r.room;
    if (t.from === null) {
      if (tookMs > this.#poorMs && this.#level > 0) {
        // It can't even do this one. Down, and look again.
        this.#tooMuch(this.#level--);
        next(null, true);
        return;
      }
    } else if (!good) this.#level = t.from;
    if (good && !t.fell && this.#level < this.#most) {
      next(this.#level++);
      return;
    }
    if (!good && !t.fell) this.#tooMuch(this.#level + 1);
    this.#try = null;
    this.#due = false;
    this.#goodS = 0;
  }

  #tooMuch(level: number): void {
    for (let i = 0; i < level; i++) this.#strikes[i] ??= 0;
    const n = (this.#strikes[level] ?? 0) + 1;
    this.#strikes[level] = n;
    if (n >= this.#r.strikes) this.#most = Math.min(this.#most, level - 1);
  }
}

function middle(all: readonly number[]): number {
  return [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)] as number;
}

/** What it found out before, if that still means anything. */
function known(kept: unknown, rules: LadderRules, px: number): Kept | null {
  if (typeof kept !== 'object' || kept === null) return null;
  const k = kept as Partial<Kept>;
  const whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
  if (k.version !== rules.version || !whole(k.level) || !whole(k.most) || k.level > k.most)
    return null;
  if (!Array.isArray(k.strikes) || !k.strikes.every(whole) || typeof k.px !== 'number') return null;
  const times = Math.max(px / k.px, k.px / px);
  return times < rules.otherScreen ? (k as Kept) : null;
}
