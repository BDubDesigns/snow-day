import { type Dial, type DialGroup, readAt, say, tidy, type Turned, writeAt } from './dials';

/** Who turned it: whoever's holding this device, or somebody with its code. */
export type Hand = 'here' | 'away';
export type How = 'set' | 'undo' | 'back' | 'reset';

/** One dial that moved, in the units on the screen. */
export interface Move {
  dial: Dial;
  from: number;
  to: number;
}

/**
 * How everything stood after each change, oldest first. Nothing's ever taken off the end: undoing is one
 * more change, so "how was it five minutes ago" always has an answer.
 */
export interface Stand {
  n: number;
  atMs: number;
  turned: Turned;
  /** What an undo from here goes back to (its `n`), or null with nothing to undo. */
  undo: number | null;
}

/** Turning one dial by hand sends a change for every pixel. This close together they're all one (ms). */
const DRAG_MS = 1200;

const START: Stand = { n: 0, atMs: 0, turned: {}, undo: null };

/**
 * Turns the dials. It writes straight into the data the game is reading, so a change is felt on the next
 * frame. Switched off, the data is exactly as it shipped.
 */
export class Tuner {
  readonly groups: readonly DialGroup[];
  readonly #data: object;
  readonly #dials = new Map<string, Dial>();
  /** The game's own numbers, as they are in the data. */
  readonly #own = new Map<string, number>();
  readonly #keep: number;
  #line: Stand[];
  #on = false;
  /** The dial that's being dragged, when it last moved, and the change it's making. */
  #drag = { id: '', atMs: 0, n: -1 };
  /** Turned from away since anybody last looked. */
  readonly fresh = new Set<string>();
  /** Called after anything changes. */
  onChange: (moves: readonly Move[], how: How, by: Hand) => void = () => undefined;

  /** `kept` is the history from last time, if any. `keep` is how much of it to hold on to. */
  constructor(data: object, groups: readonly DialGroup[], keep: number, kept: unknown = null) {
    this.#data = data;
    this.groups = groups;
    this.#keep = keep;
    for (const dial of groups.flatMap((g) => g.dials)) {
      this.#dials.set(dial.id, dial);
      this.#own.set(dial.id, readAt(data, dial.id) ?? 0);
    }
    this.#line = this.#remember(kept);
  }

  get on(): boolean {
    return this.#on;
  }

  /** On, the dials are where they were left. Off, the game's just as it shipped. */
  set on(on: boolean) {
    this.#on = on;
    this.#write();
  }

  get #now(): Stand {
    return this.#line.at(-1) ?? START;
  }

  get turned(): Turned {
    return this.#now.turned;
  }

  /** The history, for keeping. */
  get line(): readonly Stand[] {
    return this.#line;
  }

  dial(id: string): Dial | undefined {
    return this.#dials.get(id);
  }

  /** The game's own number for a dial, and where it is now, in the units on the screen. */
  own(dial: Dial): number {
    return tidy(dial, (this.#own.get(dial.id) ?? 0) * dial.times);
  }
  now(dial: Dial): number {
    return this.turned[dial.id] ?? this.own(dial);
  }

  get canUndo(): boolean {
    return this.#find(this.#now.undo) !== undefined;
  }

  /**
   * Turns some dials at once. Null is back to the game's own number. One it doesn't know, or a number
   * it can't be turned to, is left alone, and its id comes back.
   */
  set(to: Readonly<Record<string, number | null>>, by: Hand, atMs = Date.now()): string[] {
    const turned: Record<string, number> = { ...this.turned };
    const refused: string[] = [];
    for (const [id, value] of Object.entries(to)) {
      const dial = this.#dials.get(id);
      if (!dial || (value !== null && !this.#fits(dial, value))) {
        refused.push(id);
        continue;
      }
      const shown = value === null ? null : tidy(dial, value);
      if (shown === null || shown === this.own(dial)) Reflect.deleteProperty(turned, id);
      else turned[id] = shown;
    }
    const ids = Object.keys(to);
    const [id = ''] = ids;
    const last = this.#now;
    const moves = this.#moves(last.turned, turned);
    if (moves.length === 0) return refused;
    const drag = this.#drag;
    // A drag is one change however long it goes on, so one undo takes all of it back.
    if (by === 'here' && id === drag.id && last.n === drag.n && atMs - drag.atMs < DRAG_MS) {
      this.#line[this.#line.length - 1] = { ...last, atMs, turned };
      this.#write();
      this.onChange(moves, 'set', by);
    } else this.#stand(turned, last.n, atMs, 'set', by);
    this.#drag = { id: by === 'here' && ids.length === 1 ? id : '', atMs, n: this.#now.n };
    return refused;
  }

  /** Takes back the last change, whoever made it. */
  undo(by: Hand, atMs = Date.now()): void {
    const to = this.#find(this.#now.undo);
    if (to) this.#stand(to.turned, to.undo, atMs, 'undo', by);
  }

  /** Puts everything back to how it stood at some time. */
  back(toMs: number, by: Hand, atMs = Date.now()): void {
    const to = this.#line.filter((s) => s.atMs <= toMs).at(-1) ?? this.#line[0] ?? START;
    this.#stand(to.turned, this.#now.n, atMs, 'back', by);
  }

  /** The game's own numbers again. It can be undone too. */
  reset(by: Hand, atMs = Date.now()): void {
    this.#stand({}, this.#now.n, atMs, 'reset', by);
  }

  /** What's been turned, for reading or for putting in the game's data: one dial to a line. */
  words(): string {
    return Object.entries(this.turned)
      .map(([id, shown]) => {
        const dial = this.#dials.get(id) as Dial;
        const own = this.#own.get(id) ?? 0;
        const now = Number((shown / dial.times).toPrecision(4));
        return `${dial.name}: ${say(dial, this.own(dial))} to ${say(dial, shown)} (${id}: ${String(own)} to ${String(now)})`;
      })
      .join('\n');
  }

  #fits(dial: Dial, value: unknown): value is number {
    return typeof value === 'number' && value >= dial.min && value <= dial.max;
  }

  #find(n: number | null): Stand | undefined {
    return n === null ? undefined : this.#line.find((s) => s.n === n);
  }

  #moves(was: Turned, is: Turned): Move[] {
    const at = (turned: Turned, dial: Dial): number => turned[dial.id] ?? this.own(dial);
    return [...this.#dials.values()]
      .map((dial) => ({ dial, from: at(was, dial), to: at(is, dial) }))
      .filter((m) => m.from !== m.to);
  }

  #stand(turned: Turned, undo: number | null, atMs: number, how: How, by: Hand): void {
    const last = this.#now;
    const moves = this.#moves(last.turned, turned);
    if (moves.length === 0 && how !== 'undo') return;
    this.#line.push({ n: last.n + 1, atMs, turned, undo });
    if (this.#line.length > this.#keep) this.#line.splice(0, this.#line.length - this.#keep);
    if (by === 'away') for (const { dial } of moves) this.fresh.add(dial.id);
    this.#write();
    this.onChange(moves, how, by);
  }

  #write(): void {
    for (const [id, dial] of this.#dials) {
      const own = this.#own.get(id) ?? 0;
      const shown = this.#on ? this.turned[id] : undefined;
      // Its own number goes back exactly as it was, not through the screen's units and out again.
      writeAt(this.#data, id, shown === undefined ? own : shown / dial.times);
    }
  }

  /** The history from last time, less anything that no longer fits. */
  #remember(kept: unknown): Stand[] {
    if (!Array.isArray(kept)) return [START];
    const line = kept.filter(
      (s: Partial<Stand> | null): s is Stand =>
        typeof s?.n === 'number' && typeof s.atMs === 'number' && typeof s.turned === 'object',
    );
    if (line.length === 0) return [START];
    return line.map(({ n, atMs, turned, undo }) => ({
      n,
      atMs,
      undo: typeof undo === 'number' ? undo : null,
      turned: Object.fromEntries(
        Object.entries(turned).filter(([id, v]) => {
          const dial = this.#dials.get(id);
          return dial && this.#fits(dial, v) && v !== this.own(dial);
        }),
      ),
    }));
  }
}
