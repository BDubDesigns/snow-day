// Small numbers packed small, for what two games send each other.

/** Writes numbers one after another, the small ones in one byte. */
export class Writer {
  #a = new Uint8Array(1024);
  #n = 0;

  get length(): number {
    return this.#n;
  }

  /** Back to an earlier length: whatever was written since turned out not to be needed. */
  cut(to: number): void {
    this.#n = to;
  }

  byte(v: number): void {
    if (this.#n === this.#a.length) {
      const more = new Uint8Array(this.#a.length * 2);
      more.set(this.#a);
      this.#a = more;
    }
    this.#a[this.#n++] = v;
  }

  /** A whole number from 0 up. */
  whole(v: number): void {
    let left = v;
    while (left > 127) {
      this.byte((left % 128) + 128);
      left = Math.floor(left / 128);
    }
    this.byte(left);
  }

  /** A whole number either side of 0. */
  signed(v: number): void {
    this.whole(v < 0 ? -2 * v - 1 : 2 * v);
  }

  bytes(): Uint8Array<ArrayBuffer> {
    return this.#a.slice(0, this.#n);
  }
}

/** Reads them back. Anything cut short or out of bounds throws, and nothing of it is used. */
export class Reader {
  readonly #a: Uint8Array;
  #n: number;

  constructor(a: Uint8Array, from = 0) {
    this.#a = a;
    this.#n = from;
  }

  get done(): boolean {
    return this.#n >= this.#a.length;
  }

  byte(): number {
    const v = this.#a[this.#n++];
    if (v === undefined) throw new RangeError('Cut short');
    return v;
  }

  whole(most = 0xffffffff): number {
    let v = 0;
    let by = 1;
    for (let i = 0; i < 5; i++) {
      const b = this.byte();
      v += (b & 127) * by;
      if (b < 128) {
        if (v > most) break;
        return v;
      }
      by *= 128;
    }
    throw new RangeError('Too big');
  }

  signed(most: number): number {
    const v = this.whole(most * 2 + 1);
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }
}
