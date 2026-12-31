const DAY_MS = 86_400_000;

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
  /**
   * The others came this often (frames a second) while it settled, so one that took too long when it was timed was the
   * page still busy with something else. It's timed again after another long settle, this often at most.
   */
  fine: { fps: number; again: number };
  /** The fastest screen worth keeping up with (frames a second), for a finger and for a mouse. */
  aimFps: { touch: number; desk: number };
  /** This many good seconds of play in a row, and a level that was too much once may be tried again. */
  againS: number;
  /** And this many, for one it's below the start with. Anybody with a new one of these gets that one. */
  backS: number;
  /** Below the top, it has a look once nobody's played for this long (s), and then after twice as long, and so on. */
  idleS: number;
  /** A level that takes this share of the time it took before, or less, means the device has got quicker. */
  quicker: number;
  /** Too much this often, and it isn't tried again on this visit. */
  strikes: number;
  /** One that's had all its strikes gets one more try after this many days, then twice as many, and so on up to `most`. */
  again: { days: number; most: number };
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
  /** When a level last had all its strikes (ms), and how many days till it gets another try. */
  out?: { at: number; days: number } | undefined;
  /** It's come down in the middle of play since it last had a look. */
  fell?: boolean;
  /** How long each level took, at its slowest (ms). 0 is one that's never been timed. */
  took?: number[];
}

interface Try {
  /** The level to go back to if this one's too much, or null for a look at the one it's on. */
  from: number | null;
  /** It's only just come down to this one, so there's no use in trying the one above. */
  fell: boolean;
  /** Only to see if the device has got quicker. If not, it's all left as it is. */
  peek?: boolean;
  frames: number;
  waitedMs: number;
  /** How long it was between the ones it settled in (ms). None of those was timed. */
  gaps: number[];
  took: number[];
}

/**
 * Picks how much is drawn, by timing real frames on the device it's on. It goes up only while nobody's playing: it
 * draws the next level where it won't be noticed, times that, and keeps it if there's room to spare. While somebody's
 * playing it can only come down, and a level that's been too much `strikes` times isn't tried again on that visit, so it
 * can't go back and forth. It gets one more try if the device turns out to have got quicker, once in a visit, or else
 * days later: it may have been saving power, or too hot. Getting back to where everybody starts takes no more than
 * staying there does.
 */
export class Ladder {
  readonly #r: LadderRules;
  /** Where every device of this kind starts. */
  readonly #start: number;
  readonly #aimFps: number;
  readonly #px: number;
  /** When this visit began (ms). */
  readonly #now: number;
  #out: Kept['out'];
  readonly #top: number;
  readonly #tookMs: number[];
  #fell: boolean;
  /** How long nobody's played (ms), and how long it takes till it has a look. */
  #idleMs = 0;
  #lookMs: number;
  /** It's already had another try for having got quicker. */
  #spared = false;
  #level: number;
  #most: number;
  #strikes: number[];
  /** There's something to find out, the next time nobody's playing. */
  #due: boolean;
  #try: Try | null = null;
  #first = true;
  /** How often a time's been taken again for being nothing like the frames round it. */
  #doubts = 0;
  #goodS = 0;
  /** What the screen can show, going by the best it's been seen to do (ms a frame). */
  #frameMs = 1000 / 60;
  readonly #gaps: number[] = [];

  constructor(
    rules: LadderRules,
    { start, top, touch, px }: { start: number; top: number; touch: boolean; px: number },
    kept: unknown,
    now: number,
  ) {
    this.#r = rules;
    this.#start = start;
    this.#aimFps = touch ? rules.aimFps.touch : rules.aimFps.desk;
    this.#px = px;
    const old = known(kept, rules, px);
    this.#level = Math.min(top, old?.level ?? start);
    this.#most = Math.min(top, old?.most ?? top);
    this.#strikes = old?.strikes ?? [];
    // One that came down while they played gets a look first thing. Before `fell` was kept, that's one below its most.
    this.#fell = old?.fell ?? (old !== null && old.level < Math.min(old.most, top));
    this.#due = !old || this.#fell;
    this.#top = top;
    this.#tookMs = old?.took ?? [];
    this.#lookMs = rules.idleS * 1000;
    this.#now = now;
    this.#out = old?.out;
    if (old && this.#most < top && this.#rested) this.#oneMore();
  }

  /** Whether it's been long enough since a level had all its strikes. A clock that's been put back doesn't count. */
  get #rested(): boolean {
    if (!this.#out) return true;
    const { at, days } = this.#out;
    return this.#now < at || this.#now - at >= days * DAY_MS;
  }

  /** The level to draw. */
  get level(): number {
    return this.#level;
  }

  /** It's in the middle of finding something out, and whatever's on the screen had better stay much the same. */
  get busy(): boolean {
    return this.#try !== null;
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
      ...(this.#out && { out: this.#out }),
      fell: this.#fell,
      took: [...this.#tookMs],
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
      this.#idleMs = 0;
      this.#lookMs = this.#r.idleS * 1000;
      return false;
    }
    if (!this.#due && !this.#try) {
      if (this.#level >= this.#top || (this.#spared && !this.#fell)) return false;
      this.#idleMs += Math.min(gapMs, 250);
      if (this.#idleMs < this.#lookMs) return false;
      this.#idleMs = 0;
      this.#lookMs *= 2;
      if (this.#fell) this.#due = true;
    }
    this.#try ??= {
      ...{ from: null, fell: false, peek: !this.#due },
      ...{ frames: 0, waitedMs: 0, gaps: [], took: [] },
    };
    const t = this.#try;
    this.#screen(gapMs);
    t.frames++;
    // One that took an age is the page making things, or put away. It hasn't settled any more for that.
    t.waitedMs += Math.min(gapMs, 250);
    if (!t.took.length) t.gaps.push(gapMs);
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
    const enough = this.#level < this.#start ? this.#r.backS : this.#r.againS;
    if (this.#goodS >= enough && this.#level < this.#most) this.#due = true;
    // Above where everybody starts, what's extra goes first. From there on down, it goes softer before it goes plainer.
    if (!strained || this.#level === 0 || (!softest && this.#level <= this.#start)) return false;
    this.#tooMuch(this.#level--);
    this.#due = false;
    this.#fell = true;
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
      this.#try = { from, fell, frames: 0, waitedMs: 0, gaps: [], took: [] };
    };
    const { fps, again } = this.#r.fine;
    const poor = tookMs > this.#poorMs;
    // Nothing that slow could have kept up like that.
    if (poor && middle(t.gaps) <= 1000 / fps) {
      if (!t.peek && this.#doubts++ < again) {
        next(t.from, t.fell);
        this.#first = true;
        return;
      }
      // It goes on like that. The way it plays says more, so it's left where it was.
      if (t.from !== null) this.#level = t.from;
      this.#try = null;
      this.#due = this.#fell = false;
      this.#goodS = 0;
      return;
    }
    const roomy = tookMs <= this.#frameMs * this.#r.room;
    // Up to where everybody starts, it only has to do.
    const good = roomy || (!poor && this.#level <= this.#start);
    const higher = roomy || (!poor && this.#level < this.#start);
    const quicker = this.#quicker(tookMs);
    if (quicker && t.from === null && !this.#spared) {
      this.#spared = true;
      this.#oneMore();
    } else if (t.peek) {
      this.#try = null;
      return;
    }
    if (t.from === null) {
      if (poor && this.#level > 0) {
        // It can't even do this one. Down, and look again.
        this.#tooMuch(this.#level--);
        next(null, true);
        return;
      }
    } else if (!good) this.#level = t.from;
    if (higher && !t.fell && this.#level < this.#most) {
      next(this.#level++);
      return;
    }
    if (!higher && !t.fell && this.#level < this.#most) this.#tooMuch(this.#level + 1);
    this.#try = null;
    this.#due = this.#fell = false;
    this.#goodS = 0;
  }

  /** Whether the level that's been timed took far less than it used to. It remembers how long that was. */
  #quicker(tookMs: number): boolean {
    for (let i = 0; i <= this.#level; i++) this.#tookMs[i] ??= 0;
    const before = this.#tookMs[this.#level] as number;
    const quicker = before > 0 && tookMs <= before * this.#r.quicker;
    this.#tookMs[this.#level] = quicker ? tookMs : Math.max(before, tookMs);
    return quicker;
  }

  /** Every level that's had all its strikes gets one more try. */
  #oneMore(): void {
    this.#most = this.#top;
    this.#strikes = this.#strikes.map((n) => Math.min(n, this.#r.strikes - 1));
    this.#due = true;
  }

  #tooMuch(level: number): void {
    for (let i = 0; i < level; i++) this.#strikes[i] ??= 0;
    const n = (this.#strikes[level] ?? 0) + 1;
    this.#strikes[level] = n;
    if (n < this.#r.strikes) return;
    this.#most = Math.min(this.#most, level - 1);
    if (this.#out?.at === this.#now) return;
    const { days, most } = this.#r.again;
    this.#out = { at: this.#now, days: Math.min(most, this.#out ? this.#out.days * 2 : days) };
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
  if (k.out !== undefined) {
    const { at, days } = (kept as { out: { at?: unknown; days?: unknown } | null }).out ?? {};
    if (!whole(at) || !whole(days)) return null;
  }
  if (k.took !== undefined && !(Array.isArray(k.took) && k.took.every((ms) => ms >= 0)))
    return null;
  const times = Math.max(px / k.px, k.px / px);
  return times < rules.otherScreen ? (k as Kept) : null;
}
