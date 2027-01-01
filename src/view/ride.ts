import * as THREE from 'three';
import { edgeOn, facing } from '../core/pusher';
import type { GameState } from '../core/state';

/** The clods in a pile repeat after this far (m), so that's as far as how it's been carried has to count. */
export const CARRY_M = 1.085;

/** How finely that's kept: two bytes each way. */
const FINE = 65536;

/**
 * What a square is given once the blade has gone by and left it behind. The snow in the walls either side
 * was moved a row at a time, each a little further than the last, so clods there would show as rows of dents.
 */
const LEFT = FINE - 1;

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
  /**
   * East in the first two bytes and south in the last two, as shares of `CARRY_M`. It's a single empty square until
   * something has been pushed: most yards never need theirs, and nothing past the edge of it has gone anywhere.
   */
  readonly tex = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
  #px: Uint8Array | null = null;
  readonly #cols: number;
  readonly #rows: number;
  #from: { x: number; z: number } | null = null;
  /** Whether this push has got to any snow yet. */
  #met = false;
  /** How far the pile that's being pushed has come (shares of `CARRY_M`), and how far ahead it moves (m). */
  readonly #pile = { x: 0, z: 0 };
  #farM = 0;
  /** The squares that came along last time. */
  #had = new Set<number>();

  constructor({ cols, rows }: { cols: number; rows: number }) {
    this.#cols = cols;
    this.#rows = rows;
    // Each square's snow has its own, and halfway between two of them is nowhere.
    this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter;
    this.tex.needsUpdate = true;
  }

  /** All of the picture, from the first time it's wanted. */
  #whole(): Uint8Array {
    if (this.#px) return this.#px;
    this.#px = new Uint8Array(this.#cols * this.#rows * 4);
    // It's another size now, so the chip has to start over with it.
    this.tex.dispose();
    this.tex.image = { data: this.#px, width: this.#cols, height: this.#rows };
    return this.#px;
  }

  /** How far what's in a square has been carried: east, then south (m, less any whole `CARRY_M`). */
  carried(k: number): [number, number] {
    const px = this.#px;
    if (!px || this.left(k)) return [0, 0];
    const at = (i: number): number => (px[i] as number) * 256 + (px[i + 1] as number);
    return [(at(k * 4) / FINE) * CARRY_M, (at(k * 4 + 2) / FINE) * CARRY_M];
  }

  /** Whether a blade has gone by and left what's in a square behind, where it shows no clods. */
  left(k: number): boolean {
    return this.#px?.subarray(k * 4, k * 4 + 4).every((v) => v === 255) ?? false;
  }

  /** Takes in how far the snow has been pushed. Returns how much of that is since the last time (m). */
  update(state: GameState, bladeW: number): number {
    const { player } = state;
    const { act, yaw, shove } = player;
    if (act.kind !== 'shove' || !act.done) {
      this.#from = null;
      return 0;
    }
    const { snow } = state;
    const from = this.#from;
    // Only what the snow did counts. Held back by a stuck pile, the blade can shift and move none.
    this.#from = { ...shove.shoved };
    if (!from) this.#met = false;
    const [dx, dz] = from ? [shove.shoved.x - from.x, shove.shoved.z - from.z] : [0, 0];
    const went = dx * Math.sin(yaw) - dz * Math.cos(yaw);
    if (!this.#met) {
      // Nothing moves until the blade gets to it.
      const k = snow.pileAt(edgeOn(player, player.digAt), facing(player), bladeW * 0.8);
      if (k >= 0) this.#meet(state, bladeW, k);
      return Math.max(0, went);
    }
    if (went <= 0) return 0;
    const pile = this.#pile;
    pile.x = share(pile.x + dx / CARRY_M);
    pile.z = share(pile.z + dz / CARRY_M);
    this.#farM = Math.max(this.#farM, snow.shovedM);
    // Scraps can be pushed up against a pile that's stuck, and that one stays where it is.
    const pushed = snow.pile(edgeOn(player, player.digAt), facing(player), bladeW, this.#farM);
    const moving = pushed.filter((k) => !snow.stuckAt(k));
    this.#mark(moving, state);
    return went;
  }

  /** The blade comes up against a pile. It starts from wherever that had got to, so nothing on it jumps. */
  #meet({ snow, player }: GameState, bladeW: number, k: number): void {
    const [at, yaw] = [edgeOn(player, player.digAt), facing(player)];
    this.#met = true;
    const [x, z] = this.carried(k);
    Object.assign(this.#pile, { x: x / CARRY_M, z: z / CARRY_M });
    this.#farM = 0;
    if (!x && !z) return;
    // All that came along last time comes along again, right from the start.
    for (const n of snow.pile(at, yaw, bladeW, TALL_M)) {
      const [nx, nz] = this.carried(n);
      if (nx !== x || nz !== z) continue;
      const i = n % this.#cols;
      const [ex, ez] = [snow.xOf(i) - at.x, snow.zOf((n - i) / this.#cols) - at.z];
      this.#farM = Math.max(this.#farM, ex * Math.sin(yaw) - ez * Math.cos(yaw) + 0.01);
    }
  }

  /**
   * Everything in these squares has come as far as the pile has. So has the bare ground right round
   * them, or the pile's steep back, which stands between the two, would lose its clods.
   */
  #mark(squares: readonly number[], { snow, player }: GameState): void {
    if (!squares.length) return;
    const { digAt } = player;
    const yaw = facing(player);
    const { x, z } = this.#pile;
    const cols = this.#cols;
    const px = this.#whole();
    const now = new Set(squares);
    for (const k of squares)
      for (const by of [-1, 1, -cols, cols, -cols - 1, -cols + 1, cols - 1, cols + 1])
        if ((snow.amount[k + by] ?? 1) < BARE_M) now.add(k + by);
    let [i0, i1, j0, j1] = [cols, 0, this.#rows, 0];
    const set = (k: number, bytes: readonly number[]): void => {
      px.set(bytes, k * 4);
      const i = k % cols;
      const j = (k - i) / cols;
      [i0, i1] = [Math.min(i0, i), Math.max(i1, i)];
      [j0, j1] = [Math.min(j0, j), Math.max(j1, j)];
    };
    const moved = bytesOf(x, z);
    for (const k of now) set(k, moved);
    for (const k of this.#had) {
      if (now.has(k)) continue;
      const i = k % cols;
      const [ex, ez] = [snow.xOf(i) - digAt.x, snow.zOf((k - i) / cols) - digAt.z];
      if (ex * Math.sin(yaw) - ez * Math.cos(yaw) <= 0) set(k, GONE_BY);
    }
    this.#had = now;
    for (let j = j0; j <= j1; j++) this.tex.addUpdateRange((j * cols + i0) * 4, (i1 - i0 + 1) * 4);
    this.tex.needsUpdate = true;
  }
}

/** How far it's come each way (shares of `CARRY_M`), as the picture keeps it. */
function bytesOf(x: number, z: number): number[] {
  return [x, z].flatMap((v) => {
    const n = Math.min(LEFT - 1, Math.floor(v * FINE));
    return [n >> 8, n & 255];
  });
}

const GONE_BY = [255, 255, 255, 255];

/** What's left of a distance once whole ones are taken off (0 to 1). */
const share = (v: number): number => v - Math.floor(v);
