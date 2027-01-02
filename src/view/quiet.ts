import type { ToolId } from '../core/belt';
import type { GameEvent } from '../core/events';
import type { GameData } from '../data';
import type { DeviceKind } from './input/moves';

/**
 * When each thing written over the yard shows, and when it gets out of the way. No drawing in here:
 * the HUD asks, and draws what it's told.
 */
type Timing = GameData['look']['screen'];

/** Shows progress while the job's share is moving, and for the last stretch. */
export class RingTimer {
  readonly #t: Timing;
  /** The share it last showed itself for. */
  #at = 0;
  #left = 0;

  constructor(t: Timing) {
    this.#t = t;
  }

  /** Whether it should be up. `finishing`: the job's done and its card hasn't gone yet. */
  update(share: number, done: boolean, finishing: boolean, dt: number): boolean {
    this.#left -= dt;
    if (Math.abs(share - this.#at) >= this.#t.ringMove) {
      this.#at = share;
      this.#left = this.#t.ringS;
    }
    return this.#left > 0 || finishing || (!done && share >= this.#t.ringStaysAt);
  }
}

export interface Hint {
  id: string;
  /** `{main}` is what shovels on whatever they're using, and `{tool}` what changes tools. */
  say: string | Record<DeviceKind, string>;
  /** Said instead while there's a flight of steps below them to push clear. */
  onSteps?: string;
  /** What brings it up, and what shows they've got it. The first is up from the start. */
  when: ((e: GameEvent) => boolean) | null;
  done: (e: GameEvent) => boolean;
  /** Only makes sense with this in hand, so it waits till it is. */
  tool?: ToolId;
  /** No use to someone who hasn't got this with them. */
  has?: ToolId;
  /** Not for someone who has this, since another one tells them more. */
  without?: ToolId;
  /** It's about driving, so it's only for while they are. The rest are for on foot, but one that's for `both`. */
  at?: 'wheel' | 'both';
  /** Something for them to come across, so it isn't in the list of hints, and it's said right away. */
  quiet?: boolean;
}

const BRUSH = 'Hold {tool} and pick the snow brush';
const WHEEL = 'Hold {tool} to pick from all your tools';
const BOARD = 'Press {board} to see what\u2019s left on the clipboard';
const SIGN_AT_WHEEL = 'All checked! Press {board} to sign';
const SIGN = 'All checked! Press {board}, then hold {main} to sign';

/** With fewer tools than this along, going through them one at a time is as quick as the wheel. */
const MANY = 3;

export const HINTS: readonly Hint[] = [
  {
    id: 'fill',
    say: 'Hold {main} to push in and fill up',
    onSteps: 'On steps, start at the top and push down',
    when: null,
    done: (e) => e.type === 'lift',
    tool: 'red',
  },
  {
    id: 'throw',
    say: {
      touch: 'Keep holding, slide to aim, let go to throw',
      keys: 'Keep holding, aim at the lawn, let go to throw',
      pad: 'Keep holding, aim at the lawn, let go to throw',
    },
    when: (e) => e.type === 'lift',
    done: (e) => e.type === 'toss',
  },
  {
    id: 'dump',
    say: {
      touch: 'With a load up, tap Tip left or Tip right to dump it beside you',
      keys: 'With a load up, press {left} or {right} to dump it to that side',
      pad: 'With a load up, press {left} for left, {right} for right to dump it',
    },
    when: (e) => e.type === 'toss',
    done: (e) => e.type === 'dump',
  },
  {
    id: 'stakes',
    say: 'Clear between the orange stakes, down to the concrete',
    when: (e) => e.type === 'land',
    done: (e) => e.type === 'progress',
  },
  {
    id: 'strip',
    say: 'Walk while you hold, to scrape a long strip',
    when: (e) => e.type === 'progress',
    done: (e) => e.type === 'checked',
    tool: 'red',
  },
  {
    id: 'board',
    say: { touch: 'Tap the clipboard to see what\u2019s left', keys: BOARD, pad: BOARD },
    when: (e) => e.type === 'progress' || e.type === 'checked',
    done: (e) => e.type === 'board',
  },
  {
    id: 'sign',
    say: {
      touch: 'All checked! Tap the clipboard, then hold Sign',
      keys: SIGN,
      pad: SIGN,
    },
    when: (e) => e.type === 'ready' && !e.wheel,
    done: (e) => e.type === 'cleared',
  },
  {
    id: 'signWheel',
    at: 'both',
    say: {
      touch: 'All checked! Tap the clipboard to sign',
      keys: SIGN_AT_WHEEL,
      pad: SIGN_AT_WHEEL,
    },
    when: (e) => e.type === 'ready' && e.wheel,
    done: (e) => e.type === 'cleared',
  },
  {
    id: 'wheel',
    say: { touch: 'Hold the tool button and slide to pick any tool', keys: WHEEL, pad: WHEEL },
    when: (e) => e.type === 'tool' && e.by !== 'wheel' && e.of >= MANY,
    done: (e) => e.type === 'tool' && e.by === 'wheel',
  },
  {
    id: 'lane',
    say: {
      touch: 'Hold Push and walk it off the edge',
      keys: 'Hold {main} and walk it off the edge',
      pad: 'Hold {main} and walk it off the edge',
    },
    when: (e) => e.type === 'tool' && e.to === 'pusher',
    done: (e) => e.type === 'shoved' && e.metres > 1.5,
    tool: 'pusher',
  },
  {
    id: 'angle',
    say: {
      touch: 'The arrows angle the blade, so the snow rolls off that side',
      keys: 'Z and C angle the blade, so the snow rolls off that side',
      pad: 'Still pushing, {left} and {right} angle the blade',
    },
    when: (e) => e.type === 'shoved' && e.metres > 1.5,
    done: (e) => e.type === 'turned',
    tool: 'pusher',
  },
  {
    id: 'blower',
    say: {
      touch: 'Hold Blow and steer by looking. The arrows swing the chute',
      keys: 'Hold {main} and steer by looking. Z and C swing the chute',
      pad: 'Hold {main} and steer by looking. {left} and {right} swing the chute',
    },
    when: (e) => e.type === 'tool' && e.to === 'blower',
    done: (e) => e.type === 'chute',
    tool: 'blower',
  },
  {
    id: 'drive',
    at: 'wheel',
    say: {
      touch: 'Left thumb goes and steers, back is brake. Hold Drift in a turn to slide',
      keys: 'W goes, S brakes, A and D steer. Hold Space in a turn to slide',
      pad: '{gas} goes, {brake} brakes. Hold {slide} in a turn to slide',
    },
    when: (e) => e.type === 'gotIn',
    done: (e) => e.type === 'gotOut',
  },
  {
    id: 'plow',
    at: 'wheel',
    say: {
      touch: 'Tap Drop blade and drive. The arrows swing it around',
      keys: 'Q drops the blade and lifts it. Z and C swing it around',
      pad: '{tool} drops the blade and lifts it. The left and right arrows swing it around',
    },
    when: (e) => e.type === 'plowReady' && !e.down,
    done: (e) => e.type === 'blade',
  },
  {
    id: 'thrower',
    at: 'wheel',
    say: {
      touch: 'Tap Drop blower and creep in. The arrows swing the chute',
      keys: 'Q drops the blower and lifts it. Z and C swing the chute',
      pad: '{tool} drops the blower and lifts it. The left and right arrows swing the chute',
    },
    when: (e) => e.type === 'throwerReady' && !e.down,
    done: (e) => e.type === 'intake',
  },
  {
    id: 'dig',
    at: 'wheel',
    say: {
      touch: 'Drive straight in and let it eat. The arrows swing the chute',
      keys: 'Drive straight in and let it eat. Z and C swing the chute',
      pad: 'Drive straight in and let it eat. The left and right arrows swing the chute',
    },
    when: (e) => e.type === 'shutOff',
    done: (e) => e.type === 'progress' || e.type === 'spout',
  },
  {
    id: 'wider',
    at: 'wheel',
    say: {
      touch: 'Lift the blower to back out. Two tunnels are as good as one wide one',
      keys: 'Q lifts the blower to back out. Two tunnels are as good as one wide one',
      pad: '{tool} lifts the blower to back out. Two tunnels are as good as one wide one',
    },
    when: (e) => e.type === 'through',
    done: (e) => e.type === 'opened',
  },
  {
    id: 'laps',
    at: 'wheel',
    say: {
      touch: 'One run each side clears it. The arrows swing the blade to throw it the other way',
      keys: 'One run each side clears it. Z and C swing the blade to throw it the other way',
      pad: 'One run each side clears it. The left and right arrows swing the blade',
    },
    when: (e) => e.type === 'toPlow',
    done: (e) => e.type === 'angle',
  },
  {
    id: 'ice',
    has: 'salt',
    say: 'Ice! Chop it, or shake ice melt on it',
    when: (e) => e.type === 'iceSeen',
    done: (e) => e.type === 'chop' || (e.type === 'salt' && e.share > 0),
  },
  {
    id: 'chop',
    without: 'salt',
    say: 'Ice! Chop it with your shovel',
    when: (e) => e.type === 'iceSeen',
    done: (e) => e.type === 'chop',
  },
  {
    id: 'pry',
    say: 'Hold {main} at the edge of the hole to get under the rest',
    when: (e) => e.type === 'chop' && e.volume > 0,
    done: (e) => e.type === 'pry',
  },
  {
    id: 'salted',
    has: 'salt',
    say: 'Ice melt takes a minute. Work somewhere else',
    when: (e) => e.type === 'salt' && e.share > 0.2,
    done: (e) => e.type === 'slushy',
  },
  {
    id: 'brush',
    has: 'brush',
    say: { touch: 'Hold the tool button, then slide to the brush', keys: BRUSH, pad: BRUSH },
    when: (e) => e.type === 'byCar',
    done: (e) => e.type === 'tool' && e.to === 'brush',
  },
  {
    id: 'sweep',
    say: {
      touch: 'Hold Brush and slide to sweep the snow off',
      keys: 'Hold {main} and look around to sweep',
      pad: 'Hold {main} and look around to sweep',
    },
    when: (e) => e.type === 'tool' && e.to === 'brush',
    done: (e) => e.type === 'shed',
    tool: 'brush',
  },
  {
    id: 'firecracker',
    say: {
      touch: 'Hold Light it, slide to aim, and let go to throw. Then stand back',
      keys: 'Hold {main} to light it, aim, and let go to throw. Then stand back',
      pad: 'Hold {main} to light it, aim, and let go to throw. Then stand back',
    },
    when: (e) => e.type === 'tool' && e.to === 'firecracker',
    done: (e) => e.type === 'bang' && !e.theirs,
    tool: 'firecracker',
  },
  {
    id: 'mat',
    quiet: true,
    say: 'There\u2019s something springy under here. Shovel it off',
    when: (e) => e.type === 'onMat' && !e.springs,
    done: (e) => e.type === 'onMat' && e.springs,
  },
  {
    id: 'bounce',
    quiet: true,
    say: {
      touch: 'Hold Jump to bounce higher and higher',
      keys: 'Hold {jump} to bounce higher and higher',
      pad: 'Hold {jump} to bounce higher and higher',
    },
    when: (e) => e.type === 'onMat' && e.springs,
    done: (e) => e.type === 'bounce' && e.times >= 4 && !e.muffled,
  },
];

/** The hints that make sense with these tools along. */
export function hintsWith(tools: readonly ToolId[]): Hint[] {
  return HINTS.filter(({ tool, has, without }) => {
    const needs = has ?? tool;
    if (without && tools.includes(without)) return false;
    return !needs || tools.includes(needs);
  });
}

/** The ones that Career's own steps say instead (src/data/lessons.ts). */
export const COVERED: readonly string[] = [
  ...['fill', 'throw', 'stakes', 'board', 'sign', 'lane', 'drive'],
];

/** Said again whenever it applies, since it's about right now. */
export const KEPT = 'Press {main} again, then let go to throw';

/**
 * Hands out one hint at a time. Each stays till they've done it, or waved it away, and that's the last of it. One that's had a
 * good while makes way for the next, and comes round again.
 */
export class Hints {
  readonly #t: Timing;
  /** The ones they've had, by id. Kept between visits. */
  readonly #seen: string[];
  readonly #save: () => void;
  /** What they have with them, so nothing's said about the rest. Null is everything. */
  tools: readonly ToolId[] | null = null;
  /** The ones somebody else is seeing to right now, by id. */
  taught: readonly string[] = [];
  #due: Hint[];
  #up: Hint | null = null;
  #upS = 0;
  #tool: ToolId = 'red';
  /** They're at the wheel, so nothing about being on foot is any use, and the other way round. */
  driving = false;
  /** They're at the top of a flight of steps, or partway down, with a shovel that would push the next one clear. */
  onSteps = false;
  /** The shovel is only up because the button was let go for them. */
  #kept = false;
  #waved = false;

  constructor(t: Timing, seen: string[], save: () => void) {
    this.#t = t;
    this.#seen = seen;
    this.#save = save;
    this.#due = HINTS.filter((h) => !h.when && !seen.includes(h.id));
  }

  /** What's in hand, however it got there: a job can start with any tool. */
  holding(tool: ToolId): void {
    if (tool !== this.#tool) this.react({ type: 'tool', to: tool, by: 'step', of: 0 });
  }

  react(e: GameEvent): void {
    if (e.type === 'tool') this.#tool = e.to;
    if (e.type === 'grab') this.#tool = e.shovel;
    if (this.#up && !this.#fits(this.#up)) {
      this.#due.unshift(this.#up);
      this.#up = null;
    }
    for (const h of HINTS) {
      // Someone who does it unasked has no need of the hint.
      if (h.done(e)) this.#had(h);
      else if (
        h.when?.(e) &&
        (!this.tools || hintsWith(this.tools).includes(h)) &&
        !this.#seen.includes(h.id) &&
        this.#up !== h &&
        !this.#due.includes(h)
      ) {
        if (h.quiet && this.#up) {
          // It's about what's under their feet, so whatever else was up can wait its turn.
          this.#due.unshift(this.#up);
          this.#up = null;
        }
        if (h.quiet) this.#due.unshift(h);
        else this.#due.push(h);
      }
    }
  }

  /** What to say right now, if anything. `awake`: they've touched something, so the clock can run. */
  update(kept: boolean, awake: boolean, dt: number): Hint['say'] | null {
    if (kept !== this.#kept) this.#waved = false;
    this.#kept = kept;
    if (kept && !this.#waved) return KEPT;
    // They've got in or out since, however that came about.
    if (this.#up && !this.#fits(this.#up)) {
      this.#due.unshift(this.#up);
      this.#up = null;
    }
    if (!this.#up) {
      this.#up = this.#due.find((h) => this.#fits(h)) ?? null;
      this.#due = this.#due.filter((h) => h !== this.#up);
      this.#upS = 0;
    }
    // Whatever else there is to say gets its turn.
    if (this.#up && awake && (this.#upS += dt) > this.#t.hintS) {
      const next = this.#due.find((h) => this.#fits(h));
      if (next) {
        this.#due = [...this.#due.filter((h) => h !== next), this.#up];
        this.#up = next;
        this.#upS = 0;
      }
    }
    return (this.onSteps && this.#up?.onSteps) || (this.#up?.say ?? null);
  }

  #fits(h: Hint): boolean {
    if (this.taught.includes(h.id)) return false;
    if (h.at !== 'both' && this.driving !== (h.at === 'wheel')) return false;
    return !h.tool || h.tool === this.#tool;
  }

  dismiss(): void {
    if (this.#kept && !this.#waved) this.#waved = true;
    else if (this.#up) this.#had(this.#up);
  }

  #had(h: Hint): void {
    if (this.#up === h) this.#up = null;
    this.#due = this.#due.filter((d) => d !== h);
    if (this.#seen.includes(h.id)) return;
    this.#seen.push(h.id);
    this.#save();
  }
}

/** One button and what it does at the moment. */
export interface Label {
  /** What's printed on it: a key, a controller's button, or nothing on glass. */
  press: string;
  does: string;
}

/** A frame longer than this is something loading, and nobody's reading labels meanwhile (s). */
const LONGEST_S = 0.1;

/** How often each label has been used, and how long it's been up (s), by button and job together. */
export type Learned = Record<string, { uses: number; s: number }>;

/**
 * Knows which button labels they still need. A label goes once it's been used a few times, or been up
 * a good while. A button that does something new has a new label, so that one shows.
 */
export class Labels {
  readonly #t: Timing;
  readonly #learned: Learned;
  readonly #save: () => void;
  #held = new Set<number>();

  constructor(t: Timing, learned: Learned, save: () => void) {
    this.#t = t;
    this.#learned = learned;
    this.#save = save;
  }

  #of(l: Label): { uses: number; s: number } {
    return (this.#learned[`${l.press}:${l.does}`] ??= { uses: 0, s: 0 });
  }

  known(l: Label): boolean {
    const { uses, s } = this.#of(l);
    return uses >= this.#t.labelUses || s >= this.#t.labelS;
  }

  /** Counts this frame's presses and time. `down` says which of `labels` are held, in the same order. */
  update(labels: readonly (Label | null)[], down: readonly boolean[], dt: number): void {
    labels.forEach((l, i) => {
      const was = this.#held.has(i);
      const is = down[i] === true;
      if (is) this.#held.add(i);
      else this.#held.delete(i);
      if (!l) return;
      const mine = this.#of(l);
      const before = this.known(l);
      mine.s += Math.min(dt, LONGEST_S);
      // "Let go" is used by letting go.
      if (l.does === 'Let go' ? was && !is : is && !was) mine.uses++;
      if (!before && this.known(l)) this.#save();
    });
  }
}
