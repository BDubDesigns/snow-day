import * as THREE from 'three';
import type { GameState } from '../core/state';

/** The clods in a pile repeat after this far (m), so that's as far as how it's been carried has to count. */
export const CARRY_M = 1.085;

/** How finely that's kept: two bytes each way. */
const FINE = 65536;

/** Less snow than this is bare ground (m). */
const BARE_M = 0.02;
/** No pile reaches further ahead of the blade than this (m). */
const TALL_M = 1.6;

/**
 * How far the snow in each square has been carried by a blade, so the clods in it go where it goes. Only
 * what the blade is moving changes. Letting go, starting again or going by with something else leaves
 * every clod where it was.
 */
export class Ride {
  /** East in the first two bytes and south in the last two, as shares of `CARRY_M`. */
  readonly tex: THREE.DataTexture;
  readonly #px: Uint8Array;
  readonly #cols: number;
  readonly #rows: number;
  #from: { x: number; z: number } | null = null;
  /** Whether this push has got to any snow yet. */
  #met = false;
  /** How far the pile that's being pushed has come (shares of `CARRY_M`), and how far ahead it moves (m). */
  readonly #pile = { x: 0, z: 0 };
  #farM = 0;

  constructor({ cols, rows }: { cols: number; rows: number }) {
    this.#cols = cols;
    this.#rows = rows;
    this.#px = new Uint8Array(cols * rows * 4);
    this.tex = new THREE.DataTexture(this.#px, cols, rows, THREE.RGBAFormat);
    // Each square's snow has its own, and halfway between two of them is nowhere.
    this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter;
    this.tex.needsUpdate = true;
  }

  /** How far what's in a square has been carried: east, then south (m, less any whole `CARRY_M`). */
  carried(k: number): [number, number] {
    const at = (i: number): number =>
      (((this.#px[i] as number) * 256 + (this.#px[i + 1] as number)) / FINE) * CARRY_M;
    return [at(k * 4), at(k * 4 + 2)];
  }

  /** Takes in where the blade has got to. Returns how far it pushed since the last time (m). */
  update(state: GameState, bladeW: number): number {
    const { act, digAt, yaw } = state.player;
    if (act.kind !== 'shove' || !act.done) {
      this.#from = null;
      return 0;
    }
    const { snow } = state;
    const from = this.#from;
    this.#from = { x: digAt.x, z: digAt.z };
    if (!from) this.#met = false;
    const [dx, dz] = from ? [digAt.x - from.x, digAt.z - from.z] : [0, 0];
    const went = dx * Math.sin(yaw) - dz * Math.cos(yaw);
    if (!this.#met) {
      // Nothing moves until the blade gets to it.
      const k = snow.pileAt(digAt, yaw, bladeW * 0.8);
      if (k >= 0) this.#meet(state, bladeW, k);
      return Math.max(0, went);
    }
    if (went <= 0) return 0;
    const pile = this.#pile;
    pile.x = share(pile.x + dx / CARRY_M);
    pile.z = share(pile.z + dz / CARRY_M);
    this.#farM = Math.max(this.#farM, snow.shovedM);
    this.#mark(snow.pile(digAt, yaw, bladeW, this.#farM), snow.amount);
    return went;
  }

  /** The blade comes up against a pile. It starts from wherever that had got to, so nothing on it jumps. */
  #meet({ snow, player: { digAt, yaw } }: GameState, bladeW: number, k: number): void {
    this.#met = true;
    const [x, z] = this.carried(k);
    Object.assign(this.#pile, { x: x / CARRY_M, z: z / CARRY_M });
    this.#farM = 0;
    if (!x && !z) return;
    // All that came along last time comes along again, right from the start.
    for (const n of snow.pile(digAt, yaw, bladeW, TALL_M)) {
      const [nx, nz] = this.carried(n);
      if (nx !== x || nz !== z) continue;
      const i = n % this.#cols;
      const [ex, ez] = [snow.xOf(i) - digAt.x, snow.zOf((n - i) / this.#cols) - digAt.z];
      this.#farM = Math.max(this.#farM, ex * Math.sin(yaw) - ez * Math.cos(yaw) + 0.01);
    }
  }

  /**
   * Everything in these squares has come as far as the pile has. So has the bare ground right round
   * them, or the pile's steep back, which stands between the two, would lose its clods.
   */
  #mark(squares: readonly number[], amount: ArrayLike<number>): void {
    if (!squares.length) return;
    const [x, z] = [this.#pile.x, this.#pile.z].map((v) =>
      Math.min(FINE - 1, Math.floor(v * FINE)),
    );
    const bytes = [
      (x as number) >> 8,
      (x as number) & 255,
      (z as number) >> 8,
      (z as number) & 255,
    ];
    let [i0, i1, j0, j1] = [this.#cols, 0, this.#rows, 0];
    for (const k of squares) {
      this.#px.set(bytes, k * 4);
      for (const by of [
        -1,
        1,
        -this.#cols,
        this.#cols,
        -this.#cols - 1,
        -this.#cols + 1,
        this.#cols - 1,
        this.#cols + 1,
      ])
        if ((amount[k + by] ?? 1) < BARE_M) this.#px.set(bytes, (k + by) * 4);
      const i = k % this.#cols;
      const j = (k - i) / this.#cols;
      [i0, i1] = [Math.min(i0, i), Math.max(i1, i)];
      [j0, j1] = [Math.min(j0, j), Math.max(j1, j)];
    }
    [i0, i1] = [Math.max(0, i0 - 1), Math.min(this.#cols - 1, i1 + 1)];
    [j0, j1] = [Math.max(0, j0 - 1), Math.min(this.#rows - 1, j1 + 1)];
    for (let j = j0; j <= j1; j++)
      this.tex.addUpdateRange((j * this.#cols + i0) * 4, (i1 - i0 + 1) * 4);
    this.tex.needsUpdate = true;
  }
}

/** What's left of a distance once whole ones are taken off (0 to 1). */
const share = (v: number): number => v - Math.floor(v);
