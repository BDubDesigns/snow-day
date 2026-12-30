import type { Patch, SnowField } from '../core/snowField';

/** The side of a tile, in snow squares. The fine patch hops this far at a time, so its edge is always along tiles. */
export const TILE = 12;

/** The wide sheet can be this far off (m) before a tile is needed, and has to be this near to do again. */
const OFF_M = 0.025;
const NEAR_M = 0.0125;

/**
 * Which bits of the yard the wide sheet, with its bigger squares, gets wrong: piles, ridges and cuts.
 * They're drawn at full detail wherever the player is, so a pile looks the same height from any distance
 * and never jumps as they walk up to it. Only snow that has been moved gets looked at.
 */
export class Tiles {
  readonly cols: number;
  readonly rows: number;
  /** 255 for every tile that's on. */
  readonly on: Uint8Array;
  readonly #field: SnowField;
  /** How many snow squares there are to one of the wide sheet's. */
  #step: number;
  /** Tiles where the snow has changed since they were last looked at. */
  readonly #due = new Set<number>();
  /** All that have changed since the snow fell. */
  readonly #moved = new Set<number>();
  /** They've all just been taken off, and whoever draws them hasn't been told yet. */
  #cleared = false;

  constructor(field: SnowField, step: number) {
    this.#field = field;
    this.#step = step;
    // Whole ones only. What's left over at the far edges is out of the way.
    this.cols = Math.floor((field.cols - 1) / TILE);
    this.rows = Math.floor((field.rows - 1) / TILE);
    this.on = new Uint8Array(this.cols * this.rows);
  }

  /** Notes where the snow has changed. New snow over all of it starts them off afresh. */
  changed(patches: readonly Patch[]): void {
    const { cols, rows } = this.#field;
    for (const { i0, i1, j0, j1 } of patches) {
      if (i0 <= 0 && j0 <= 0 && i1 >= cols - 1 && j1 >= rows - 1) {
        this.#cleared ||= this.on.some(Boolean);
        this.on.fill(0);
        this.#due.clear();
        this.#moved.clear();
        return;
      }
      const to = (v: number, n: number): number => Math.min(n - 1, Math.floor(v / TILE));
      for (let b = to(Math.max(0, j0 - 1), this.rows); b <= to(j1, this.rows); b++)
        for (let a = to(Math.max(0, i0 - 1), this.cols); a <= to(i1, this.cols); a++) {
          this.#due.add(b * this.cols + a);
          this.#moved.add(b * this.cols + a);
        }
    }
  }

  /** The wide sheet's squares are another size now, so what it gets wrong is something else. */
  set step(step: number) {
    this.#step = step;
    for (const n of this.#moved) this.#due.add(n);
  }

  /**
   * Looks over the ones that need it, but for any a patch of fine squares covers already: that's where
   * most of the changing goes on, and they can wait till it has moved off. Returns true if any went on or off.
   */
  look(covered: (a: number, b: number) => boolean): boolean {
    let any = this.#cleared;
    this.#cleared = false;
    for (const n of this.#due) {
      const a = n % this.cols;
      const b = (n - a) / this.cols;
      if (covered(a, b)) continue;
      this.#due.delete(n);
      const was = this.on[n] as number;
      const now = this.#off(a * TILE, b * TILE, was ? NEAR_M : OFF_M) ? 255 : 0;
      if (now === was) continue;
      this.on[n] = now;
      any = true;
    }
    return any;
  }

  /** Whether the wide sheet is out by more than this anywhere on a tile, edges and all. */
  #off(i0: number, j0: number, byM: number): boolean {
    const f = this.#field;
    const step = this.#step;
    for (let j = 0; j < TILE; j += step)
      for (let i = 0; i < TILE; i += step) {
        const k = (j0 + j) * f.cols + i0 + i;
        const [k1, k2, k3] = [k + step, k + step * f.cols, k + step * (f.cols + 1)];
        // It's meant to stop dead at a wall.
        if (f.walled(k) || f.walled(k1) || f.walled(k2) || f.walled(k3)) continue;
        const [h0, h1, h2, h3] = [f.surface(k), f.surface(k1), f.surface(k2), f.surface(k3)];
        for (let v = 0; v <= step; v++)
          for (let u = 0; u <= step; u++) {
            const n = k + v * f.cols + u;
            if (f.solid[n]) continue;
            const top = h0 + ((h1 - h0) * u) / step;
            const low = h2 + ((h3 - h2) * u) / step;
            if (Math.abs(top + ((low - top) * v) / step - f.surface(n)) > byM) return true;
          }
      }
    return false;
  }
}
