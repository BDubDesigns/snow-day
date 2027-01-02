import type { GameData, Step, ToolId, WareId } from '../data';
import type { GameEvent } from './events';

// Which how-to step is up in Career, if any (src/data/lessons.ts has their words). One at a time, and it stays till they've
// done it. They can make it small, and it's still what there is to do. No drawing in here: the HUD says how things stand, and shows what it's told (view/hud.ts).

/** Where they are, as far as that goes. `yard` is the job's own, and `town` is anywhere with no job on. */
/** `away` is on foot, and too far from wherever they're going to walk it. `kerb` is on foot at the job, with its spot still to park in. */
export type Place =
  'garage' | 'board' | 'wheel' | 'yard' | 'kerb' | 'paid' | 'store' | 'town' | 'away';

/** How things stand for them this frame. */
export interface Now {
  at: Place;
  /** They're out on a job, or picking up what it needs. */
  out: boolean;
  /** How many jobs they've done today, and whether that's all there's time for. */
  worked: number;
  evening: boolean;
  /** There's somebody on the board to pick. */
  calls: boolean;
  /** There's a line to follow to wherever the GPS is taking them, and whether that's where they've just pulled up. */
  going: boolean;
  /** They're off to somewhere they picked themselves. */
  strays: boolean;
  there: boolean;
  /** They can see the spot where the job's to park for, and haven't yet. */
  parks: boolean;
  /** How far they've driven since they got in (m). */
  droveM: number;
  /** They're on what's to be cleared, or as good as. */
  onIt: boolean;
  /** How many loads they've thrown on this job. */
  threw: number;
  /** There's snow on the shovel, up off the ground. */
  load: boolean;
  tool: ToolId;
  /** How many of what the store sells, and what they started with, they own. */
  owns: number;
  /** The clipboard: whether it's up, and whether everything on it is checked. */
  board: boolean;
  ready: boolean;
  /** By the store with something in there they've the money for, and what they're looking at once they're in. */
  store: boolean;
  can: WareId | null;
  sees: WareId | null;
  /** The job needs something that's still on the wall, and one press would load it. */
  packs: boolean;
  /** What they've just bought is on the wall for them to load, and the drawer with their tools in it is out. */
  stows: boolean;
  drawer: boolean;
}

interface Rule {
  /** It's the time for it. */
  up: (now: Now) => boolean;
  /** Something they did that shows they know, whether or not anybody had told them to. */
  did?: (e: GameEvent) => boolean;
  /** Once it's been up: they've done it. `then` is how things stood when it came up. */
  done?: (now: Now, then: Now) => boolean;
  /** What that shows they know as well. They can wander off from one of those without doing it, so it's had along with this. */
  also?: readonly Step['id'][];
}

const SCOOPS: readonly ToolId[] = ['red', 'steel'];

/** Far enough down the road to have got the hang of it (m). */
const HANG_M = 8;
/** They've thrown enough by now to wonder what's left. */
const THREW = 3;
/** A push that got somewhere (m). Across a front walk is a short one. */
const PUSH_M = 0.5;

const digs = ({ at, tool, ready }: Now): boolean =>
  at === 'yard' && !ready && SCOOPS.includes(tool);

const RULES: Record<Step['id'], Rule> = {
  // Back in the garage with nothing picked, they still need to find the board.
  calls: {
    up: ({ at, out, evening }) => at === 'garage' && !out && !evening,
    done: ({ out }) => out,
  },
  pick: {
    up: ({ at, out, evening, calls }) => at === 'board' && !out && !evening && calls,
    done: ({ out }) => out,
    also: ['calls'],
  },
  go: { up: ({ at }) => at === 'wheel', done: ({ droveM }) => droveM > HANG_M },
  spot: {
    up: ({ at, parks }) => parks && (at === 'wheel' || at === 'kerb'),
    done: ({ parks, there }) => !parks && there,
    also: ['line'],
  },
  line: {
    up: ({ at, going }) => at === 'wheel' && going,
    done: ({ there }) => there,
  },
  stop: {
    up: ({ at, there, out }) => at === 'wheel' && there && out,
    done: ({ at }) => at !== 'wheel',
  },
  over: { up: ({ at, onIt, ready }) => at === 'yard' && !onIt && !ready, done: ({ onIt }) => onIt },
  fill: {
    up: (now) => digs(now) && !now.load,
    did: (e) => e.type === 'lift',
  },
  throw: {
    up: (now) => digs(now) && now.load,
    did: (e) => e.type === 'toss' || e.type === 'dump',
  },
  look: {
    up: (now) => digs(now) && !now.board && now.threw >= THREW,
    did: (e) => e.type === 'board' && e.up,
  },
  more: {
    up: (now) => digs(now) && !now.board,
    did: (e) => e.type === 'progress' || e.type === 'checked' || e.type === 'ready',
  },
  push: {
    up: ({ at, tool, ready }) => at === 'yard' && tool === 'pusher' && !ready,
    did: (e) => e.type === 'shoved' && e.metres > PUSH_M,
  },
  swap: {
    up: ({ at, tool, ready, board }) => at === 'yard' && tool === 'pusher' && !ready && !board,
    did: (e) => e.type === 'tool',
  },
  ready: {
    // The clipboard can be put down again without signing it.
    up: ({ at, ready, board }) => at === 'yard' && ready && !board,
    did: (e) => e.type === 'cleared',
  },
  sign: {
    up: ({ at, ready, board }) => at === 'yard' && ready && board,
    did: (e) => e.type === 'cleared',
  },
  home: { up: ({ at }) => at === 'paid', done: ({ at }) => at !== 'paid' },
  ride: { up: ({ at }) => at === 'away' },
  park: {
    up: ({ at, there, store, out, can }) =>
      at === 'wheel' && there && store && !out && can !== null,
    done: ({ at }) => at !== 'wheel',
  },
  inside: {
    up: ({ at, store, out, can }) => at === 'town' && store && !out && can !== null,
    done: ({ at }) => at === 'store',
    // Somebody who's been in there knows how to get to places.
    also: ['park', 'ride'],
  },
  ware: {
    up: ({ at, can, sees }) => at === 'store' && can !== null && sees !== can,
  },
  buy: {
    up: ({ at, can, sees }) => at === 'store' && can !== null && sees === can,
    done: ({ owns }, then) => owns > then.owns,
    also: ['ware'],
  },
  back: {
    // Or sitting in the car with nowhere to go.
    up: ({ at, out, going, strays }) =>
      at === 'town' || (at === 'wheel' && !out && !going && !strays),
    done: ({ at }) => at === 'board',
  },
  load: {
    up: ({ at, out, packs }) => at === 'garage' && out && packs,
    done: ({ packs }) => !packs,
  },
  open: {
    up: ({ at, stows, drawer, packs }) => at === 'garage' && stows && !drawer && !packs,
    done: ({ stows, drawer }) => drawer || !stows,
  },
  stow: {
    up: ({ at, stows, drawer, packs }) => at === 'garage' && stows && drawer && !packs,
    done: ({ stows }) => !stows,
    also: ['open'],
  },
  bed: {
    up: ({ at, evening }) => (at === 'board' || at === 'garage') && evening,
    done: ({ evening }) => !evening,
  },
};

/** Hands out the steps, one at a time. */
export class Coach {
  readonly #data: GameData['lessons'];
  /** Which ones this career's had, and what to do about one more. */
  readonly #had: () => readonly string[];
  readonly #teach: (id: Step['id']) => void;
  #up: Step | null = null;
  #then: Now | null = null;
  /** They've just done it, so it says so for this much longer (s). */
  #wellS = 0;
  /** The ones they've made small. */
  readonly #small = new Set<Step['id']>();

  constructor(
    data: GameData['lessons'],
    had: () => readonly string[],
    teach: (id: Step['id']) => void,
  ) {
    this.#data = data;
    this.#had = had;
    this.#teach = teach;
  }

  react(e: GameEvent): void {
    for (const step of this.#data.steps)
      if (!this.#had().includes(step.id) && RULES[step.id].did?.(e)) this.#well(step);
  }

  /** One frame. Null for `now` is somewhere there's nothing to teach, or something's up over it all. */
  update(now: Now | null, dt: number): { step: Step; well: boolean; small: boolean } | null {
    if (!now) return null;
    if (this.#wellS > 0) {
      this.#wellS -= dt;
      if (this.#wellS > 0 && this.#up) return this.#now(this.#up, true);
      this.#up = null;
    }
    const had = this.#had();
    // It isn't theirs to do right now, and it'll be back when it is.
    if (this.#up) {
      const rule = RULES[this.#up.id];
      if (this.#then && rule.done?.(now, this.#then)) {
        this.#well(this.#up);
        // Where they've got to somewhere else, what they did is behind them.
        if (rule.up(now)) return this.#now(this.#up, true);
        this.#up = null;
        this.#wellS = 0;
      } else if (had.includes(this.#up.id) || !rule.up(now)) this.#up = null;
    }
    // The first of them there's any call for, so a sudden one goes ahead of one that's only waiting.
    const next = this.#data.steps.find((s) => !this.#had().includes(s.id) && RULES[s.id].up(now));
    if (next !== this.#up) {
      this.#up = next ?? null;
      this.#then = now;
    }
    return this.#up && this.#now(this.#up, false);
  }

  /** Out of the way, or back again. Either way it's still to do, and the next one comes up in full. */
  shrink(): void {
    if (!this.#up || this.#wellS > 0) return;
    const { id } = this.#up;
    if (!this.#small.delete(id)) this.#small.add(id);
  }

  #now(step: Step, well: boolean): { step: Step; well: boolean; small: boolean } {
    return { step, well, small: this.#small.has(step.id) };
  }

  #well(step: Step): void {
    for (const id of [step.id, ...(RULES[step.id].also ?? [])]) {
      if (!this.#had().includes(id)) this.#teach(id);
      this.#small.delete(id);
    }
    if (step === this.#up) this.#wellS = this.#data.wellS;
  }
}
