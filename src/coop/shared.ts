import type { Patch } from '../core/snowField';
import { type Reader, Writer } from './bytes';

// Two games, each with a whole copy of the same grid, and each changing its own at once. Neither waits
// for the other: they tell each other what they changed, a few times a second.
//
// How much snow there is gets sent as what was added or taken away, so two people digging in one spot
// both count, whichever order it arrives in. Everything else about a square is sent as it now is, and
// where they've both changed it, what the yard's owner has is what stands.

/** One of the numbers a grid keeps for every square. */
export interface Field {
  a: Float32Array | Uint8Array;
  /** One step of it as it's sent, and the most steps there can be. */
  step: number;
  most: number;
  /** It's an amount: what's sent is how much more or less of it there is. */
  adds?: boolean;
  /** Told of every square the other game changed. */
  heard?: (k: number) => void;
}

/** Tiles are looked over, and sent, one at a time. */
const WIDE = 64;
const TALL = 16;
/** Stands for a value that has to be sent again whatever it is. */
const AGAIN = 0xffff;

export class Shared {
  /** Which grid it is, in a message about several. */
  readonly id: number;
  readonly cols: number;
  readonly rows: number;
  readonly #fields: readonly Field[];
  /** This game's yard, so it has the last word. */
  readonly #owner: boolean;
  /** For an amount: what the other game has, once everything sent has arrived. */
  readonly #told: (Int32Array | null)[];
  /** As it was when changes here were last looked for. */
  readonly #last: (Int32Array | Uint16Array)[];
  /** Which message last took anything about a square across. */
  readonly #sent: Uint32Array;
  /** Squares that aren't as they lay to begin with. */
  readonly #touched: Uint8Array;
  /** Tiles the other game needs telling about again. */
  readonly #again = new Set<number>();
  readonly #tilesWide: number;

  /** From now on, this is how it lay to begin with, in both games. */
  constructor(id: number, cols: number, rows: number, fields: readonly Field[], owner: boolean) {
    this.id = id;
    this.cols = cols;
    this.rows = rows;
    this.#fields = fields;
    this.#owner = owner;
    const n = cols * rows;
    this.#tilesWide = Math.ceil(cols / WIDE);
    this.#last = fields.map((f) => {
      const last = f.adds ? new Int32Array(n) : new Uint16Array(n);
      for (let k = 0; k < n; k++) last[k] = Math.round((f.a[k] as number) / f.step);
      return last;
    });
    this.#told = fields.map((f, i) =>
      f.adds ? Int32Array.from(this.#last[i] as Int32Array) : null,
    );
    this.#sent = new Uint32Array(n);
    this.#touched = new Uint8Array(n);
  }

  /** A number for how it lay to begin with, for telling whether both games laid the same. */
  sum(): number {
    let sum = 0;
    for (const last of this.#last)
      for (let k = 0; k < last.length; k++) sum = (Math.imul(sum, 31) + (last[k] as number)) | 0;
    return sum >>> 0;
  }

  get whole(): Patch {
    return { i0: 0, i1: this.cols - 1, j0: 0, j1: this.rows - 1 };
  }

  /** The tiles some patches reach, and any that need sending again. */
  #tiles(patches: readonly Patch[]): Set<number> {
    const all = new Set(this.#again);
    this.#again.clear();
    for (const p of patches)
      for (let b = Math.floor(p.j0 / TALL); b <= Math.floor(p.j1 / TALL); b++)
        for (let a = Math.floor(p.i0 / WIDE); a <= Math.floor(p.i1 / WIDE); a++)
          all.add(b * this.#tilesWide + a);
    return all;
  }

  /** Notes which squares have changed, while there's nobody to tell. */
  notice(patches: readonly Patch[]): void {
    for (const t of this.#tiles(patches))
      this.#each(t, (k) => {
        this.#fields.forEach((f, n) => {
          const now = Math.round((f.a[k] as number) / f.step);
          if (now !== ((this.#told[n] ?? this.#last[n]) as Int32Array)[k]) this.#touched[k] = 1;
        });
      });
  }

  #each(tile: number, fn: (k: number) => void): void {
    const i0 = (tile % this.#tilesWide) * WIDE;
    const j0 = Math.floor(tile / this.#tilesWide) * TALL;
    const i1 = Math.min(this.cols, i0 + WIDE);
    const j1 = Math.min(this.rows, j0 + TALL);
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) fn(j * this.cols + i);
  }

  /**
   * Writes down what has changed in some patches since last time, a tile at a time. `flush` is called
   * between tiles, to send what's written so far if that's enough for one message, and says which
   * message comes next.
   */
  changes(patches: readonly Patch[], w: Writer, flush: () => number): void {
    let message = flush();
    for (const t of this.#tiles(patches)) {
      this.#tile(t, w, (n, k) => {
        const f = this.#fields[n] as Field;
        const last = this.#last[n] as Int32Array;
        const told = this.#told[n];
        const now = Math.round((f.a[k] as number) / f.step);
        const by = now - ((this.#owner && told ? told : last)[k] as number);
        last[k] = now;
        if (by === 0) return null;
        this.#touched[k] = 1;
        if (told) {
          told[k] = (told[k] as number) + by;
          return by;
        }
        this.#sent[k] = message;
        return now;
      });
      message = flush();
    }
  }

  /**
   * The same, but how everything stands, for somebody who has only what lay there to begin with, or
   * not even that. Goes on a tile at a time, for as long as whoever's asking wants more.
   */
  *everything(w: Writer, flush: () => number, all: boolean): Generator<void> {
    let message = flush();
    for (const t of this.#tiles([this.whole])) {
      this.#tile(t, w, (n, k) => {
        if (!all && !this.#touched[k]) return null;
        const f = this.#fields[n] as Field;
        const now = Math.round((f.a[k] as number) / f.step);
        (this.#last[n] as Int32Array)[k] = now;
        const told = this.#told[n];
        if (told) told[k] = now;
        this.#sent[k] = message;
        return now;
      });
      message = flush();
      yield;
    }
  }

  /** One tile: for each number, the runs of squares `value` has something to say about. */
  #tile(tile: number, w: Writer, value: (field: number, k: number) => number | null): void {
    const from = w.length;
    w.byte(this.id);
    w.whole(tile);
    const run: number[] = [];
    const said = { any: false };
    this.#fields.forEach((f, n) => {
      let gap = 0;
      const put = (): void => {
        if (!run.length) return;
        w.whole(gap);
        w.whole(run.length);
        for (const v of run)
          if (f.adds) w.signed(v);
          else w.whole(v);
        run.length = gap = 0;
        said.any = true;
      };
      this.#each(tile, (k) => {
        const v = value(n, k);
        if (v !== null) run.push(v);
        else {
          put();
          gap++;
        }
      });
      put();
      if (gap) w.whole(gap);
    });
    if (!said.any) w.cut(from);
  }

  /**
   * Puts in one tile of what the other game changed. `whole` is for how everything stands, and `seen`
   * the last message of ours it had read by then. Returns the squares that reached, to be drawn again.
   */
  take(r: Reader, whole: boolean, seen: number): Patch {
    const tiles = this.#tilesWide * Math.ceil(this.rows / TALL);
    const tile = r.whole(tiles - 1);
    const at: number[] = [];
    this.#each(tile, (k) => at.push(k));
    // All of it is read before any of it is used.
    const got: [n: number, k: number, v: number][] = [];
    this.#fields.forEach((f, n) => {
      for (let i = r.whole(at.length); i < at.length;) {
        const long = r.whole(at.length - i);
        if (!long) throw new RangeError('An empty run');
        for (const to = i + long; i < to; i++)
          got.push([n, at[i] as number, f.adds ? r.signed(f.most) : r.whole(f.most)]);
        if (i < at.length) i += r.whole(at.length - i);
      }
    });
    for (const [n, k, v] of got) this.#put(tile, n, k, v, whole, seen);
    const i0 = (tile % this.#tilesWide) * WIDE;
    const j0 = Math.floor(tile / this.#tilesWide) * TALL;
    return {
      i0,
      i1: Math.min(this.cols, i0 + WIDE) - 1,
      j0,
      j1: Math.min(this.rows, j0 + TALL) - 1,
    };
  }

  #put(tile: number, n: number, k: number, v: number, whole: boolean, seen: number): void {
    const f = this.#fields[n] as Field;
    const { a, step, most } = f;
    const last = this.#last[n] as Int32Array;
    const told = this.#told[n];
    this.#touched[k] = 1;
    if (!told || whole) {
      a[k] = v * step;
      last[k] = v;
      if (told) told[k] = v;
      // They hadn't heard ours yet when they sent theirs, so by now they've swapped. Ours is sent again.
      else if (this.#owner && (this.#sent[k] as number) > seen) {
        last[k] = AGAIN;
        this.#again.add(tile);
      }
      f.heard?.(k);
      return;
    }
    told[k] = (told[k] as number) + v;
    if (this.#owner) {
      const now = Math.min(most * step, Math.max(0, (a[k] as number) + v * step));
      a[k] = now < step / 2 ? 0 : now;
      // More was taken than there was, so what they think is left is wrong.
      if (Math.round(a[k] / step) !== told[k]) this.#again.add(tile);
      return;
    }
    // What's changed here and hasn't been sent yet stays on top of it.
    const was = Math.round((a[k] as number) / step);
    const mine = was - (last[k] as number);
    const now = Math.min(most, Math.max(0, told[k] + mine));
    if (now !== was) a[k] = now * step;
    last[k] = now - mine;
  }
}
