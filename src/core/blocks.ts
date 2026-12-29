import type { Patch } from './snowField';

/** The side of a block, in snow squares, as a power of two. */
const BITS = 3;
const SIDE = 1 << BITS;

/**
 * Which small blocks of a snow grid something is going on in. A bank as long as the street still slides in a few
 * places here and there, and one patch round all of those would be the whole street, over and over again.
 */
export class Blocks {
  readonly #cols: number;
  readonly #rows: number;
  /** Blocks across, with a spare one past each edge, so a mark just over it does no harm. */
  readonly across: number;
  readonly down: number;
  readonly on: Uint8Array;
  /** Whether any are on, and the first and last rows of them that might be. */
  any = false;
  #first = Infinity;
  #last = -1;

  constructor(cols: number, rows: number) {
    this.#cols = cols;
    this.#rows = rows;
    this.across = Math.ceil(cols / SIDE) + 2;
    this.down = Math.ceil(rows / SIDE) + 2;
    this.on = new Uint8Array(this.across * this.down);
  }

  /** The block a square is in. */
  of(i: number, j: number): number {
    return ((j >> BITS) + 1) * this.across + (i >> BITS) + 1;
  }

  /** A square and the next one along or down, and everything right round the two of them. */
  round(i: number, j: number): void {
    const { on, across } = this;
    const [a0, a1] = [((i - 1) >> BITS) + 1, ((i + 2) >> BITS) + 1];
    const [b0, b1] = [(((j - 1) >> BITS) + 1) * across, (((j + 2) >> BITS) + 1) * across];
    on[b0 + a0] = on[b0 + a1] = on[b1 + a0] = on[b1 + a1] = 1;
    this.#reach(((j - 1) >> BITS) + 1, ((j + 2) >> BITS) + 1);
  }

  /** Every block of a patch, and of whatever's within `edge` squares of it. */
  mark({ i0, i1, j0, j1 }: Patch, edge = 0): void {
    if (i1 < i0 || j1 < j0) return;
    const to = (v: number, n: number): number => (Math.min(n - 1, Math.max(0, v)) >> BITS) + 1;
    const [a0, a1] = [to(i0 - edge, this.#cols), to(i1 + edge, this.#cols)];
    const [b0, b1] = [to(j0 - edge, this.#rows), to(j1 + edge, this.#rows)];
    for (let b = b0; b <= b1; b++) this.on.fill(1, b * this.across + a0, b * this.across + a1 + 1);
    this.#reach(b0, b1);
  }

  /** One block, by its number (`of`). */
  set(b: number): void {
    this.on[b] = 1;
    const row = Math.floor(b / this.across);
    this.#reach(row, row);
  }

  /** Every block that's on in another grid just like it. */
  add(other: Blocks): void {
    if (!other.any) return;
    const [from, to] = [other.#first * this.across, (other.#last + 1) * this.across];
    for (let b = from; b < to; b++) if (other.on[b]) this.on[b] = 1;
    this.#reach(other.#first, other.#last);
  }

  #reach(b0: number, b1: number): void {
    if (b0 < this.#first) this.#first = b0;
    if (b1 > this.#last) this.#last = b1;
    this.any = true;
  }

  clear(): void {
    if (this.any) this.on.fill(0, this.#first * this.across, (this.#last + 1) * this.across);
    this.any = false;
    this.#first = Infinity;
    this.#last = -1;
  }

  /** The ones that are on, in as many patches as it takes: none of them meet, and there's nothing else in them. */
  patches(): Patch[] {
    const all: Patch[] = [];
    if (!this.any) return all;
    /** The ones that go down as far as the row before. */
    let above: Patch[] = [];
    const last = Math.min(this.down - 2, this.#last);
    for (let b = Math.max(1, this.#first); b <= last; b++) {
      const j0 = (b - 1) * SIDE;
      const j1 = Math.min(this.#rows, j0 + SIDE) - 1;
      const here: Patch[] = [];
      for (let a = 1; a < this.across - 1; a++) {
        if (!this.on[b * this.across + a]) continue;
        const from = a;
        while (a + 1 < this.across - 1 && this.on[b * this.across + a + 1]) a++;
        const i0 = (from - 1) * SIDE;
        const i1 = Math.min(this.#cols, a * SIDE) - 1;
        const same = above.find((p) => p.i0 === i0 && p.i1 === i1);
        if (same) same.j1 = j1;
        else all.push({ i0, i1, j0, j1 });
        here.push(same ?? (all.at(-1) as Patch));
      }
      above = here;
    }
    return all;
  }
}
