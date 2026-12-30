import type { GameData } from '../data';

/** Where a blade is: its middle, and which way it faces. */
export interface BladeAt {
  x: number;
  z: number;
  yaw: number;
}

/** A square of the town where a blade has been, a corner to every `cell`. */
export interface Chunk {
  key: number;
  /** Which square it is, counting from the middle of the town. */
  a: number;
  b: number;
  /** How high the snow stands at each corner (m). */
  high: Float32Array;
  /** 1 where it's come off a blade or slid, and 2 where one has cleared the road. The rest is just as it fell. */
  moved: Uint8Array;
  /** Something in it has changed since the morning, so it isn't the town's own snow any more. */
  touched: boolean;
  /** What's changed since the view last looked, in corners, or null. */
  dirty: { i0: number; i1: number; j0: number; j1: number } | null;
}

interface Area {
  i0: number;
  i1: number;
  j0: number;
  j1: number;
}

/**
 * Whether a corner is the road's. One on the `edge` is just inside a yard with snow of its own. It's kept level with
 * that, so the two meet, but what's on it is counted in the yard.
 */
export type Whose = (x: number, z: number) => 'road' | 'edge' | null;

/** Far enough either way for any town (squares). */
const WIDE = 4096;
/** Less than this sliding down is as good as none (m). */
const LEAST_M = 0.004;
/** Less than this at the edge of a lane is only crumbs, and this much is left once they're pressed into the bank (m). */
const CRUMBS_M = 0.15;
const SWEPT_M = 0.01;
/** How far out from a strip that's cleared the banks beside it are trimmed (m). */
const LEANS_M = 1;
const LOOSE = 1;
const CLEARED = 2;
/** How much of what's too steep slides each time, and how many times a tick. */
const SLIDES = { share: 0.22, passes: 2 };

/**
 * The snow on the roads once somebody plows them. It's the town's own until a blade gets there. From then
 * on that square of it is kept, corner by corner, for the rest of the day.
 */
export class RoadSnow {
  readonly cell: number;
  /** How many corners a square has each way, and how big it is (m). */
  readonly n: number;
  readonly sizeM: number;
  readonly chunks = new Map<number, Chunk>();
  /** How it lies there with nobody plowing it. */
  readonly #fell: (x: number, z: number) => number;
  /** The same for a whole square at once, which is far quicker. */
  readonly #square: (x: number, z: number, sizeM: number) => (x: number, z: number) => number;
  #sliding: Area[] = [];

  constructor(
    { cellM, chunk }: GameData['plow'],
    fell: (x: number, z: number) => number,
    square: (x: number, z: number, sizeM: number) => (x: number, z: number) => number = () => fell,
  ) {
    this.cell = cellM;
    this.n = chunk;
    this.sizeM = cellM * chunk;
    this.#fell = fell;
    this.#square = square;
  }

  /** A new morning, with nothing plowed. */
  clear(): void {
    this.chunks.clear();
    this.#sliding = [];
  }

  keyOf(a: number, b: number): number {
    return (b + WIDE / 2) * WIDE + a + WIDE / 2;
  }

  /** The square a spot is in, if a blade's been near it. */
  #at(a: number, b: number): Chunk | undefined {
    return this.chunks.get(this.keyOf(a, b));
  }

  /** Gets a square ready to be plowed. It's the same whenever that's done, so it can be done early. */
  make(a: number, b: number): Chunk {
    const { n, cell, sizeM } = this;
    const key = this.keyOf(a, b);
    const there = this.chunks.get(key);
    if (there) return there;
    const high = new Float32Array(n * n);
    const fell = this.#square(a * sizeM, b * sizeM, sizeM);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) high[j * n + i] = fell((a * n + i) * cell, (b * n + j) * cell);
    const made = { key, a, b, high, moved: new Uint8Array(n * n), touched: false, dirty: null };
    this.chunks.set(key, made);
    return made;
  }

  /** Makes the nearest square that isn't ready yet, within `reachM` of a spot. At most one, so nothing hitches. */
  ready(x: number, z: number, reachM: number): void {
    const s = this.sizeM;
    let near: { a: number; b: number; far: number } | null = null;
    for (let a = Math.floor((x - reachM) / s); a <= Math.floor((x + reachM) / s); a++)
      for (let b = Math.floor((z - reachM) / s); b <= Math.floor((z + reachM) / s); b++) {
        if (this.#at(a, b)) continue;
        const far = Math.hypot(
          Math.max(0, a * s - x, x - (a + 1) * s),
          Math.max(0, b * s - z, z - (b + 1) * s),
        );
        if (far <= reachM && far < (near?.far ?? Infinity)) near = { a, b, far };
      }
    if (near) this.make(near.a, near.b);
  }

  /** How high it stands at a corner. */
  corner(i: number, j: number): number {
    const { n } = this;
    const [a, b] = [Math.floor(i / n), Math.floor(j / n)];
    const c = this.#at(a, b);
    if (!c) return this.#fell(i * this.cell, j * this.cell);
    return c.high[(j - b * n) * n + i - a * n] as number;
  }

  /** Whether a blade has been in the square a corner's in. */
  keeps(i: number, j: number): boolean {
    return this.#at(Math.floor(i / this.n), Math.floor(j / this.n))?.touched ?? false;
  }

  /** Puts a corner on the edge of a yard at the height of that yard's own snow. */
  level(i: number, j: number, high: number): void {
    this.#set(i, j, high);
    this.#slide({ i0: i, i1: i, j0: j, j1: j });
  }

  /** Whether what's at a corner has been moved. */
  movedAt(i: number, j: number): boolean {
    const { n } = this;
    const [a, b] = [Math.floor(i / n), Math.floor(j / n)];
    return (this.#at(a, b)?.moved[(j - b * n) * n + i - a * n] ?? 0) !== 0;
  }

  /**
   * What's plowing leans on the bank as it goes by, and presses its edge: from one corner that's under it to the next
   * one up. Crumbs on the lane go up against the bank, so the edge is a clean one.
   */
  #press(i: number, j: number, ui: number, uj: number): void {
    const low = this.corner(i, j);
    const crumbs = low < CRUMBS_M ? Math.max(0, low - SWEPT_M) : 0;
    if (!crumbs && this.#cleared(i, j)) return;
    this.#set(i, j, low - crumbs, CLEARED);
    if (crumbs) this.#set(ui, uj, this.corner(ui, uj) + crumbs);
  }

  /** Whether it's part of a lane that a blade has cleared. */
  #cleared(i: number, j: number): boolean {
    const { n } = this;
    const [a, b] = [Math.floor(i / n), Math.floor(j / n)];
    return this.#at(a, b)?.moved[(j - b * n) * n + i - a * n] === CLEARED;
  }

  /** How high it stands at a spot (m), or null where nobody has plowed. */
  heightAt(x: number, z: number): number | null {
    const { n, cell } = this;
    const [fi, fj] = [x / cell, z / cell];
    const [i, j] = [Math.floor(fi), Math.floor(fj)];
    if (!this.#at(Math.floor(i / n), Math.floor(j / n))?.touched) return null;
    const [u, v] = [fi - i, fj - j];
    return (
      (this.corner(i, j) * (1 - u) + this.corner(i + 1, j) * u) * (1 - v) +
      (this.corner(i, j + 1) * (1 - u) + this.corner(i + 1, j + 1) * u) * v
    );
  }

  /** Puts a corner at another height, and lets everything that's drawn from it know. */
  #set(i: number, j: number, high: number, how?: typeof LOOSE | typeof CLEARED): void {
    const { n } = this;
    const [a, b] = [Math.floor(i / n), Math.floor(j / n)];
    const c = this.make(a, b);
    const [ci, cj] = [i - a * n, j - b * n];
    c.high[cj * n + ci] = high;
    // What slides down onto a lane doesn't make it any less of one.
    if (how || !c.moved[cj * n + ci]) c.moved[cj * n + ci] = how ?? LOOSE;
    // The squares beside it are drawn right up to its edge, and lit by what's past that.
    for (let da = ci <= 1 ? -1 : 0; da <= (ci === n - 1 ? 1 : 0); da++)
      for (let db = cj <= 1 ? -1 : 0; db <= (cj === n - 1 ? 1 : 0); db++)
        this.#touch(this.make(a + da, b + db), ci - da * n, cj - db * n);
  }

  #touch(c: Chunk, i: number, j: number): void {
    c.touched = true;
    const d = (c.dirty ??= { i0: Infinity, i1: -Infinity, j0: Infinity, j1: -Infinity });
    d.i0 = Math.min(d.i0, i);
    d.i1 = Math.max(d.i1, i);
    d.j0 = Math.min(d.j0, j);
    d.j1 = Math.max(d.j1, j);
  }

  /**
   * A blade `w` wide goes from one place to the next, and takes all there is down to `leaves` (m).
   * `each` gets what came off (m³), how far along the blade that was (-0.5 to 0.5), and whether it had
   * been moved before. Corners that aren't the road's are left alone. With `leaves` going by how far along it is, it's
   * only shaping what's there, and doesn't clear a lane.
   */
  scrape(
    from: BladeAt,
    to: BladeAt,
    w: number,
    leaves: number | ((along: number) => number),
    whose: Whose,
    each: (volume: number, along: number, moved: boolean) => void,
  ): void {
    const { cell } = this;
    const area = cell * cell;
    const reach = w / 2 + cell;
    const [i0, i1] = [
      Math.floor((Math.min(from.x, to.x) - reach) / cell),
      Math.ceil((Math.max(from.x, to.x) + reach) / cell),
    ];
    const [j0, j1] = [
      Math.floor((Math.min(from.z, to.z) - reach) / cell),
      Math.ceil((Math.max(from.z, to.z) + reach) / cell),
    ];
    const [s0, c0, s1, c1] = [
      Math.sin(from.yaw),
      Math.cos(from.yaw),
      Math.sin(to.yaw),
      Math.cos(to.yaw),
    ];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const [x, z] = [i * cell, j * cell];
        // Ahead of it before, and not any more: every corner goes under the blade just once.
        if ((x - from.x) * s0 - (z - from.z) * c0 < 0) continue;
        if ((x - to.x) * s1 - (z - to.z) * c1 >= 0) continue;
        const side = (x - to.x) * c1 + (z - to.z) * s1;
        // It takes some of what's just past its ends, so the edge of the lane is where the blade's is.
        const on = Math.min(1, (w / 2 - Math.abs(side)) / cell + 0.5);
        if (on <= 0) continue;
        const its = whose(x, z);
        if (!its) continue;
        const high = this.corner(i, j);
        const lane = typeof leaves === 'number';
        const takes = (high - (lane ? leaves : leaves(side / w))) * on;
        if (takes <= 0) continue;
        const moved = this.movedAt(i, j);
        this.#set(i, j, high - takes, lane ? CLEARED : LOOSE);
        if (its === 'road') each(takes * area, Math.max(-0.5, Math.min(0.5, side / w)), moved);
      }
    this.#slide({ i0, i1, j0, j1 });
  }

  /** Puts snow (m³) down as a mound about this wide, on the road's own corners. Returns whether there was any room. */
  drop(x: number, z: number, wide: number, volume: number, whose: Whose): boolean {
    const { cell } = this;
    const reach = wide * 1.8 + cell;
    const area: Area = {
      i0: Math.floor((x - reach) / cell),
      i1: Math.ceil((x + reach) / cell),
      j0: Math.floor((z - reach) / cell),
      j1: Math.ceil((z + reach) / cell),
    };
    const into: [number, number, number][] = [];
    let sum = 0;
    for (let j = area.j0; j <= area.j1; j++)
      for (let i = area.i0; i <= area.i1; i++) {
        const far = Math.hypot(i * cell - x, j * cell - z);
        const its = far > reach ? null : whose(i * cell, j * cell);
        if (!its) continue;
        const share = Math.exp(-((far / wide) ** 2));
        into.push([i, j, share]);
        if (its === 'road') sum += share;
      }
    if (sum < 1e-6) return false;
    const each = volume / (cell * cell) / sum;
    for (const [i, j, share] of into) this.#set(i, j, this.corner(i, j) + each * share, LOOSE);
    this.#slide(area);
    return true;
  }

  /**
   * Clears a strip of the road down to `leaves` (m), between two corners of it. Whatever stands beside it stays where it
   * is, but for what would hang over: from the edge out, nothing's steeper than `cut`. Returns how much went (m³).
   */
  wipe(
    { x, z, w, d }: { x: number; z: number; w: number; d: number },
    leaves: number,
    cut: number,
    whose: Whose,
  ): number {
    const { cell } = this;
    let volume = 0;
    for (let j = Math.ceil((z - d / 2 - LEANS_M) / cell); j * cell <= z + d / 2 + LEANS_M; j++)
      for (let i = Math.ceil((x - w / 2 - LEANS_M) / cell); i * cell <= x + w / 2 + LEANS_M; i++) {
        const past = Math.hypot(
          Math.max(0, Math.abs(i * cell - x) - w / 2),
          Math.max(0, Math.abs(j * cell - z) - d / 2),
        );
        const high = this.corner(i, j);
        const most = leaves + past * cut;
        if (high <= most || !whose(i * cell, j * cell)) continue;
        this.#set(i, j, most, past ? undefined : CLEARED);
        volume += (high - most) * cell * cell;
      }
    return volume;
  }

  /** All the snow in the squares that are kept (m³). */
  total(): number {
    let sum = 0;
    for (const { high } of this.chunks.values()) for (const h of high) sum += h;
    return sum * this.cell * this.cell;
  }

  #slide(a: Area): void {
    for (const s of this.#sliding) {
      if (a.i0 > s.i1 + 1 || a.i1 < s.i0 - 1 || a.j0 > s.j1 + 1 || a.j1 < s.j0 - 1) continue;
      // Grown much bigger, it'd be a lot of ground to go over that isn't moving.
      if ((Math.max(a.i1, s.i1) - Math.min(a.i0, s.i0)) * this.cell > 6) continue;
      if ((Math.max(a.j1, s.j1) - Math.min(a.j0, s.j0)) * this.cell > 6) continue;
      s.i0 = Math.min(a.i0, s.i0);
      s.i1 = Math.max(a.i1, s.i1);
      s.j0 = Math.min(a.j0, s.j0);
      s.j1 = Math.max(a.j1, s.j1);
      return;
    }
    this.#sliding.push({ ...a });
  }

  /** Takes a bite out of what's in front of a spot, `w` wide and `reach` deep, down to `leaves`. Returns how much (m³). */
  bite(at: BladeAt, w: number, reach: number, leaves: number, whose: Whose): number {
    const { cell } = this;
    const [s, c] = [Math.sin(at.yaw), Math.cos(at.yaw)];
    const r = Math.hypot(w / 2, reach) + cell;
    const [i0, i1] = [Math.floor((at.x - r) / cell), Math.ceil((at.x + r) / cell)];
    const [j0, j1] = [Math.floor((at.z - r) / cell), Math.ceil((at.z + r) / cell)];
    let volume = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const [dx, dz] = [i * cell - at.x, j * cell - at.z];
        const [along, ahead] = [dx * c + dz * s, dx * s - dz * c];
        if (ahead < -cell || ahead > reach || Math.abs(along) > w / 2) continue;
        if (!whose(i * cell, j * cell)) continue;
        const high = this.corner(i, j);
        // It goes furthest in the middle, so the hole has a round end to it.
        const round = 1 - 0.35 * (Math.abs(along) / (w / 2)) ** 2;
        if (high <= leaves || ahead > reach * round) continue;
        this.#set(i, j, leaves, CLEARED);
        volume += (high - leaves) * cell * cell;
      }
    this.#slide({ i0, i1, j0, j1 });
    return volume;
  }

  /**
   * Whatever stands too steep slides a little way down. Only snow that's been moved does, or a cut edge of the rest.
   * It stands steeper along the edge of a cleared lane, where it's been pressed, by as much as `edge`.
   * None of it goes through a `blade` that's down, or in under the `ride` that's pushing that until it's gone by.
   */
  settle(
    { slopeLoose, slopeFresh }: GameData['snow'],
    whose: Whose,
    edge = 0,
    blade: (BladeAt & { w: number }) | null = null,
    ride: (BladeAt & { w: number; long: number }) | null = null,
  ): void {
    const { cell } = this;
    const areas = this.#sliding;
    this.#sliding = [];
    // Nothing gentler than this slides, however it got there.
    const least = Math.min(slopeLoose, slopeFresh) * cell + LEAST_M;
    const [sin, cos] = blade ? [Math.sin(blade.yaw), Math.cos(blade.yaw)] : [0, 0];
    /** Which side of the blade a corner is on: 1 ahead of it, -1 behind it, or 0 out past its ends. */
    const sideOf = (i: number, j: number): number => {
      if (!blade) return 0;
      const [x, z] = [i * cell - blade.x, j * cell - blade.z];
      if (Math.abs(x * cos + z * sin) > blade.w / 2) return 0;
      return x * sin - z * cos >= 0 ? 1 : -1;
    };
    /** Right up against the blade, where a yard's own snow is being cut already and the road's beside it isn't yet. */
    const atBlade = (i: number, j: number): boolean => {
      if (!blade) return false;
      const [x, z] = [i * cell - blade.x, j * cell - blade.z];
      return Math.abs(x * cos + z * sin) < blade.w / 2 && Math.abs(x * sin - z * cos) < cell;
    };
    const [rs, rc] = ride ? [Math.sin(ride.yaw), Math.cos(ride.yaw)] : [0, 0];
    const underIt = (i: number, j: number): boolean => {
      if (!ride) return false;
      const [x, z] = [i * cell - ride.x, j * cell - ride.z];
      return Math.abs(x * rc + z * rs) < ride.w / 2 && Math.abs(x * rs - z * rc) < ride.long / 2;
    };
    let next: Area = { i0: Infinity, i1: -Infinity, j0: Infinity, j1: -Infinity };
    /** From one corner to the next. */
    const slide = (
      i: number,
      j: number,
      ni: number,
      nj: number,
      one: number,
      two: number,
    ): void => {
      const down = one > two;
      const loose = down ? this.movedAt(i, j) : this.movedAt(ni, nj);
      let stands = loose ? slopeLoose : slopeFresh;
      const [li, lj, ui, uj] = down ? [ni, nj, i, j] : [i, j, ni, nj];
      if (edge > stands && this.#cleared(li, lj)) stands = edge;
      const over = Math.abs(one - two) - stands * cell;
      if (over < LEAST_M) return;
      const [low, high] = [whose(li * cell, lj * cell), whose(ui * cell, uj * cell)];
      if (!low || !high) return;
      // The blade's in the way, and what's ahead of it leans on that.
      if (blade && sideOf(i, j) * sideOf(ni, nj) < 0) return;
      // What went over the edge of a yard here would land behind it, on what it has just cleared.
      if (low === 'edge' && atBlade(li, lj)) return;
      const leans = ride !== null && underIt(i, j) !== underIt(ni, nj);
      if (!leans) {
        const by = over * SLIDES.share * (down ? 1 : -1);
        this.#set(i, j, one - by);
        this.#set(ni, nj, two + by);
      } else if (underIt(li, lj)) this.#press(li, lj, ui, uj);
      // What leans on it comes down once it's gone by, so that's looked at again.
      next.i0 = Math.min(next.i0, i);
      next.i1 = Math.max(next.i1, ni);
      next.j0 = Math.min(next.j0, j);
      next.j1 = Math.max(next.j1, nj);
    };
    for (const a of areas) {
      // Only where something slid can anything slide next.
      next = { i0: Infinity, i1: -Infinity, j0: Infinity, j1: -Infinity };
      for (let pass = 0; pass < SLIDES.passes; pass++)
        for (let j = a.j0 - 1; j <= a.j1 + 1; j++)
          for (let i = a.i0 - 1; i <= a.i1 + 1; i++) {
            let one = this.corner(i, j);
            const right = this.corner(i + 1, j);
            if (Math.abs(one - right) >= least) {
              slide(i, j, i + 1, j, one, right);
              one = this.corner(i, j);
            }
            const down = this.corner(i, j + 1);
            if (Math.abs(one - down) >= least) slide(i, j, i, j + 1, one, down);
          }
      if (next.i1 >= next.i0) this.#slide(next);
    }
  }
}
