import type { GameData } from '../data';
import type { Box, Storm } from '../data/schema';
import { CarShape } from './carShape';
import { Bumps, fallenDepth } from './ground';
import { Rng } from './rng';
import { snowUnder, stormOf } from './storm';

/** A block of grid squares, inclusive: what has changed or may still slide. */
export interface Patch {
  i0: number;
  i1: number;
  j0: number;
  j1: number;
}

/** Where a blade meets the snow: its middle, which way it faces, and its size. */
export interface Blade {
  x: number;
  z: number;
  yaw: number;
  w: number;
  l: number;
}

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Distance from a point to a box's edge, 0 inside it. */
export function distToBox(box: Box, x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x - box.x) - box.w / 2);
  const dz = Math.max(0, Math.abs(z - box.z) - box.d / 2);
  return Math.hypot(dx, dz);
}

/**
 * The yard's snow: an amount for every grid square, sitting on the ground. Digging takes some,
 * dumping adds some, and dug snow slides until it's gentle enough to hold. Nothing here draws.
 */
export class SnowField {
  readonly cols: number;
  readonly rows: number;
  readonly cell: number;
  /** Snow in each square as a height of loose snow (m). Never below zero, so digging stops at the ground. */
  readonly amount: Float32Array;
  /** How packed down each square is (0 to 1). Packing lowers the surface, not the amount. */
  readonly pack: Float32Array;
  /** How dug-up each square is (0 fresh, 1 loose). Loose snow slides more easily. */
  readonly churn: Float32Array;
  /** Squares under a building or a tyre: no snow goes in or out. */
  readonly solid: Uint8Array;
  /** Squares under the car, where nothing falls. */
  readonly roofed: Uint8Array;
  /** How well each square holds its slope (-1 to 1), so piles come out craggy. */
  readonly #grip: Float32Array;
  readonly #bumps: Bumps;
  readonly #data: GameData;
  /** What fell last, and the snow's numbers under it. */
  #storm: Storm;
  #snow: GameData['snow'];
  #changed: Patch | null = null;
  #sliding: Patch | null = null;

  constructor(data: GameData, storm = stormOf(data)) {
    const { cols, rows, cellM } = data.snow;
    this.#data = data;
    this.#storm = storm;
    this.#snow = snowUnder(data, storm);
    this.cols = cols;
    this.rows = rows;
    this.cell = cellM;
    this.amount = new Float32Array(cols * rows);
    this.pack = new Float32Array(cols * rows);
    this.churn = new Float32Array(cols * rows);
    this.solid = new Uint8Array(cols * rows);
    this.#bumps = new Bumps(data.yard.seed);
    this.roofed = new Uint8Array(cols * rows);
    const rng = new Rng(data.yard.seed);
    this.#grip = Float32Array.from({ length: cols * rows }, () => rng.range(-1, 1));
    this.fall();
  }

  /** The storm this snow came from. */
  get storm(): Storm {
    return this.#storm;
  }

  /** Lays down the morning's untouched snow, over whatever was there. */
  fall(storm = this.#storm): void {
    this.#storm = storm;
    this.#snow = snowUnder(this.#data, storm);
    const { yard } = this.#data;
    const snow = this.#snow;
    const bumps = this.#bumps;
    const {
      house,
      porch,
      garage,
      fenceWest,
      fenceEast,
      fenceSouthWest,
      fenceSouth,
      fenceSouthEast,
    } = yard.boxes;
    const solids = [house, porch, garage];
    const car = new CarShape(this.#data);
    const { under } = this.#data.car;
    const walls = [...solids, fenceWest, fenceEast, fenceSouthWest, fenceSouth, fenceSouthEast];
    const inside = (p: { x: number; z: number; w: number; d: number }, x: number, z: number) =>
      smooth((p.w / 2 - Math.abs(x - p.x)) / 0.5) * smooth((p.d / 2 - Math.abs(z - p.z)) / 0.5);
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        const k = j * this.cols + i;
        const x = this.xOf(i);
        const z = this.zOf(j);
        this.pack[k] = 0;
        if (solids.some((b) => distToBox(b, x, z) < this.cell * 0.4)) {
          this.solid[k] = 1;
          continue;
        }
        let depth = fallenDepth(snow, bumps, x, z);
        const byCar = car.outside(x - car.x, z - car.z);
        let near = Infinity;
        for (const wall of walls) near = Math.min(near, distToBox(wall, x, z));
        depth += snow.drift.extraM * Math.exp(-near / snow.drift.reachM) * 0.8;
        depth += under.driftM * Math.exp(-Math.max(0, byCar) / snow.drift.reachM);
        depth -= yard.driveway.lessM * inside(yard.driveway, x, z);
        const bank = inside(yard.plowBank, x, z);
        depth += yard.plowBank.extraM * bank * (0.85 + 0.3 * bumps.at(x * 1.9, z * 1.9));
        // The car was here before the snow, so the ground under it is bare but for what blew in at the
        // edges, further in some places than others.
        if (byCar < 0) {
          this.roofed[k] = 1;
          const inM = under.blownM * (1 + 0.6 * bumps.at(x * 2.7, z * 2.7));
          depth *= smooth(1 + byCar / inM);
          if (car.under(x - car.x, z - car.z) < 0.02) this.solid[k] = 1;
        }
        this.amount[k] = this.solid[k] ? 0 : Math.max(0, depth);
        this.churn[k] = bank * 0.8;
      }
    }
    this.#sliding = null;
    this.#changed = { i0: 0, i1: this.cols - 1, j0: 0, j1: this.rows - 1 };
  }

  xOf(i: number): number {
    return (i - (this.cols - 1) / 2) * this.cell;
  }

  zOf(j: number): number {
    return (j - (this.rows - 1) / 2) * this.cell;
  }

  #at(x: number, z: number): number {
    const i = Math.round(x / this.cell + (this.cols - 1) / 2);
    const j = Math.round(z / this.cell + (this.rows - 1) / 2);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return -1;
    return j * this.cols + i;
  }

  /** The snow's surface above the ground in one square, after packing (m). */
  surface(k: number): number {
    return (this.amount[k] as number) * (1 - this.#snow.packSquash * (this.pack[k] as number));
  }

  /** The surface at any spot, smoothed between squares. `packed` asks how high it would hold you. */
  heightAt(x: number, z: number, packed = false): number {
    const fi = Math.min(this.cols - 1.001, Math.max(0, x / this.cell + (this.cols - 1) / 2));
    const fj = Math.min(this.rows - 1.001, Math.max(0, z / this.cell + (this.rows - 1) / 2));
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const u = fi - i;
    const v = fj - j;
    const k = j * this.cols + i;
    const squash = 1 - this.#snow.packSquash;
    const h = (n: number): number =>
      packed ? (this.amount[n] as number) * squash : this.surface(n);
    return (
      (h(k) * (1 - u) + h(k + 1) * u) * (1 - v) +
      (h(k + this.cols) * (1 - u) + h(k + this.cols + 1) * u) * v
    );
  }

  /** How dug-up the snow is at a spot. */
  churnAt(x: number, z: number): number {
    const k = this.#at(x, z);
    return k < 0 ? 0 : (this.churn[k] as number);
  }

  /** All the snow in the yard (cubic metres). */
  total(): number {
    let sum = 0;
    for (const a of this.amount) sum += a;
    return sum * this.cell * this.cell;
  }

  #patch(x: number, z: number, reach: number): Patch {
    const ci = x / this.cell + (this.cols - 1) / 2;
    const cj = z / this.cell + (this.rows - 1) / 2;
    const r = reach / this.cell;
    return {
      i0: Math.max(0, Math.floor(ci - r)),
      i1: Math.min(this.cols - 1, Math.ceil(ci + r)),
      j0: Math.max(0, Math.floor(cj - r)),
      j1: Math.min(this.rows - 1, Math.ceil(cj + r)),
    };
  }

  #touch(p: Patch, slides: boolean): void {
    this.#changed = join(this.#changed, p);
    if (slides) this.#sliding = join(this.#sliding, p);
  }

  /** Takes up to `depth` off the snow under a blade, and no more than `most`. Returns the snow taken (m³). */
  cut(blade: Blade, depth: number, most: number): number {
    const edge = this.#data.tools.edgeM;
    const p = this.#patch(blade.x, blade.z, Math.hypot(blade.w, blade.l) / 2 + edge);
    const sin = Math.sin(blade.yaw);
    const cos = Math.cos(blade.yaw);
    const squash = this.#snow.packSquash;
    const area = this.cell * this.cell;
    const take = (k: number, i: number, j: number): number => {
      if (this.solid[k]) return 0;
      const dx = this.xOf(i) - blade.x;
      const dz = this.zOf(j) - blade.z;
      const side = Math.abs(dx * cos - dz * sin);
      const along = Math.abs(dx * sin + dz * cos);
      const cover =
        smooth((blade.w / 2 + edge - side) / (2 * edge)) *
        smooth((blade.l / 2 + edge - along) / (2 * edge));
      if (cover <= 0) return 0;
      return Math.min(
        this.amount[k] as number,
        (depth * cover) / (1 - squash * (this.pack[k] as number)),
      );
    };
    let want = 0;
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) want += take(j * this.cols + i, i, j);
    }
    want *= area;
    if (want <= 0) return 0;
    const share = Math.min(1, most / want);
    const { byCut } = this.#snow.churn;
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) {
        const k = j * this.cols + i;
        const t = take(k, i, j) * share;
        if (t <= 0) continue;
        this.amount[k] = (this.amount[k] as number) - t;
        this.churn[k] = Math.max(this.churn[k] as number, byCut * Math.min(1, t * 60));
      }
    }
    this.#touch(p, true);
    return want * share;
  }

  /** Goes over the squares ahead of a blade's edge (or behind it, below 0), as wide as the blade. */
  #ahead(
    at: { x: number; z: number },
    yaw: number,
    w: number,
    from: number,
    to: number,
    each: (k: number, side: number, ahead: number) => void,
  ): Patch {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const p = this.#patch(at.x, at.z, Math.hypot(w / 2, Math.max(-from, to)) + this.cell);
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) {
        const k = j * this.cols + i;
        if (this.solid[k]) continue;
        const dx = this.xOf(i) - at.x;
        const dz = this.zOf(j) - at.z;
        const side = dx * cos + dz * sin;
        const ahead = dx * sin - dz * cos;
        if (Math.abs(side) <= w / 2 && ahead > from && ahead <= to) each(k, side, ahead);
      }
    }
    return p;
  }

  /**
   * An upright blade shoves everything just behind its edge out in front of it, where it piles up and
   * slumps by itself. `lean` is how far ahead it comes to rest, and `roll` how much a tall pile works
   * its way out to the sides. Returns how much it moved (m³).
   */
  doze(
    at: { x: number; z: number },
    yaw: number,
    w: number,
    thick: number,
    lean: number,
    roll: number,
    wall: { wide: number; pack: number; churn: number },
    next: () => number,
  ): number {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const { byAdd } = this.#snow.churn;
    const load: [number, number, number][] = [];
    let moved = 0;
    this.#ahead(at, yaw, w, -thick, 0, (k, side) => {
      const has = this.amount[k] as number;
      if (has <= 0) return;
      this.amount[k] = 0;
      moved += has;
      load.push([side, 0.03 + lean * next(), has]);
    });
    if (moved <= 0) return 0;
    for (const [side, ahead, has] of load) {
      const x = at.x + cos * side + sin * ahead;
      const z = at.z + sin * side - cos * ahead;
      // Against a tall pile, more of it squeezes out toward the ends of the blade.
      const high = Math.min(1, this.heightAt(x, z) / 0.45);
      const out = side + (side / (w / 2)) * roll * high * next();
      this.#drop(at.x + cos * out + sin * ahead, at.z + sin * out - cos * ahead, has, byAdd);
    }
    // The ends of the blade smooth the walls on either side as they go by, so the lane stays open.
    this.#ahead(at, yaw, w + wall.wide * 2, -thick - this.cell, this.cell, (k, side) => {
      if (Math.abs(side) <= w / 2) return;
      this.pack[k] = Math.max(this.pack[k] as number, wall.pack);
      this.churn[k] = Math.min(this.churn[k] as number, wall.churn);
    });
    this.#touch(this.#patch(at.x, at.z, w / 2 + thick + lean + roll + this.cell * 2), true);
    return moved * this.cell * this.cell;
  }

  /** Heaps snow (m³) up just in front of a blade, all along it, up to `lean` ahead of the edge. */
  bunch(
    at: { x: number; z: number },
    yaw: number,
    w: number,
    volume: number,
    lean: number,
    next: () => number,
  ): void {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const n = Math.max(1, Math.round((w * 1.5) / this.cell));
    const each = volume / (this.cell * this.cell) / n;
    for (let i = 0; i < n; i++) {
      // Thickest in the middle, since the ends spill first.
      const side = (((i + next()) / n - 0.5) * 0.7 + (next() - 0.5) * 0.2) * w;
      const ahead = this.cell * 0.8 + lean * next();
      const x = at.x + cos * side + sin * ahead;
      const z = at.z + sin * side - cos * ahead;
      // Pressed together, it stands steeper than snow that was thrown there.
      this.#drop(x, z, each, this.#snow.churn.byAdd * 0.4);
    }
    this.#touch(this.#patch(at.x, at.z, w / 2 + lean + this.cell * 3), true);
  }

  /** Lays a square's worth of loose snow (m) down between the squares nearest a spot. */
  #drop(x: number, z: number, depth: number, churn: number): void {
    const fi = Math.min(this.cols - 1.001, Math.max(0, x / this.cell + (this.cols - 1) / 2));
    const fj = Math.min(this.rows - 1.001, Math.max(0, z / this.cell + (this.rows - 1) / 2));
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const u = fi - i;
    const v = fj - j;
    const k = j * this.cols + i;
    const into: [number, number][] = [
      [k, (1 - u) * (1 - v)],
      [k + 1, u * (1 - v)],
      [k + this.cols, (1 - u) * v],
      [k + this.cols + 1, u * v],
    ];
    const open = into.filter(([n]) => !this.solid[n]);
    const all = open.reduce((sum, [, share]) => sum + share, 0);
    // Against a wall there may be nowhere to go but the nearest open square.
    if (all < 1e-6) return;
    for (const [n, share] of open) {
      const add = (depth * share) / all;
      const before = this.amount[n] as number;
      if (add <= 0) continue;
      this.amount[n] = before + add;
      this.pack[n] = ((this.pack[n] as number) * before) / (before + add);
      this.churn[n] = Math.max(this.churn[n] as number, churn);
    }
  }

  /** How much snow lies in the space just ahead of a blade (m³). */
  volumeAhead(at: { x: number; z: number }, yaw: number, w: number, far: number): number {
    let sum = 0;
    this.#ahead(at, yaw, w, 0, far, (k) => {
      sum += this.amount[k] as number;
    });
    return sum * this.cell * this.cell;
  }

  /** Pats down the face of a pile, so it holds where a blade left it. */
  pat(
    at: { x: number; z: number },
    yaw: number,
    w: number,
    far: number,
    pack: number,
    churn: number,
  ): void {
    const p = this.#ahead(at, yaw, w * 1.15, -0.05, far, (k) => {
      this.pack[k] = Math.max(this.pack[k] as number, pack);
      this.churn[k] = Math.min(this.churn[k] as number, churn);
    });
    this.#touch(p, true);
  }

  /** How much of a box is clear: less snow than `under` metres on it (0 to 1). */
  clearShare(box: { x: number; z: number; w: number; d: number }, under: number): number {
    let all = 0;
    let clear = 0;
    this.#within(box, (k) => {
      all++;
      if (this.surface(k) < under) clear++;
    });
    return all ? clear / all : 1;
  }

  /** Takes all the snow off a box. Returns how much there was (m³). */
  wipe(box: { x: number; z: number; w: number; d: number }): number {
    let sum = 0;
    this.#within(box, (k) => {
      sum += this.amount[k] as number;
      this.amount[k] = 0;
    });
    if (sum > 0) this.#touch(this.#patch(box.x, box.z, Math.hypot(box.w, box.d) / 2), true);
    return sum * this.cell * this.cell;
  }

  #within(box: { x: number; z: number; w: number; d: number }, each: (k: number) => void): void {
    const at = (v: number, n: number): number => v / this.cell + (n - 1) / 2;
    const i0 = Math.max(0, Math.ceil(at(box.x - box.w / 2, this.cols)));
    const i1 = Math.min(this.cols - 1, Math.floor(at(box.x + box.w / 2, this.cols)));
    const j0 = Math.max(0, Math.ceil(at(box.z - box.d / 2, this.rows)));
    const j1 = Math.min(this.rows - 1, Math.floor(at(box.z + box.d / 2, this.rows)));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * this.cols + i;
        if (!this.solid[k]) each(k);
      }
    }
  }

  /** Is this spot under a building or the car, or off the edge? */
  blocked(x: number, z: number): boolean {
    const k = this.#at(x, z);
    return k < 0 || this.solid[k] === 1;
  }

  /**
   * A blade's edge slides from one spot to the next, `w` wide, and takes everything above `floor`.
   * Going over the same spot twice takes nothing more. Returns the snow taken (m³), `most` at the most.
   */
  shave(
    from: { x: number; z: number },
    to: { x: number; z: number },
    yaw: number,
    w: number,
    floor: number,
    most: number,
  ): number {
    const { packSquash, churn } = this.#snow;
    const edge = this.#data.tools.edgeM;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const mx = (from.x + to.x) / 2;
    const mz = (from.z + to.z) / 2;
    const half = Math.abs((to.x - from.x) * sin - (to.z - from.z) * cos) / 2 + this.cell * 0.55;
    const p = this.#patch(mx, mz, Math.hypot(half, w / 2 + edge));
    const area = this.cell * this.cell;
    const take = (k: number, i: number, j: number): number => {
      if (this.solid[k]) return 0;
      const dx = this.xOf(i) - mx;
      const dz = this.zOf(j) - mz;
      if (Math.abs(dx * sin - dz * cos) > half) return 0;
      const out = (Math.abs(dx * cos + dz * sin) - (w / 2 - edge)) / (2 * edge);
      if (out >= 1) return 0;
      // The blade's sides turn up a little, so the cut has steep walls and a flat floor.
      const low = Math.max(0, floor) + (out > 0 ? out * out * 0.3 : 0);
      const over = this.surface(k) - low;
      if (over <= 0) return 0;
      return Math.min(this.amount[k] as number, over / (1 - packSquash * (this.pack[k] as number)));
    };
    let want = 0;
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) want += take(j * this.cols + i, i, j);
    }
    want *= area;
    if (want <= 1e-9) return 0;
    const share = Math.min(1, most / want);
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) {
        const k = j * this.cols + i;
        const t = take(k, i, j) * share;
        if (t <= 0) continue;
        this.amount[k] = (this.amount[k] as number) - t;
        this.churn[k] = Math.max(this.churn[k] as number, churn.byShave);
      }
    }
    this.#touch(p, true);
    return want * share;
  }

  /**
   * Drops snow (m³) as a mound about `spread` wide. All of it lands somewhere that isn't solid. Snow
   * that sticks together lands in lumps, so the mound is knobbly.
   */
  add(x: number, z: number, spread: number, volume: number): void {
    const { lumps } = this.#storm.toss;
    const p = this.#patch(x, z, spread * 2);
    const weight = (i: number, j: number): number => {
      const k = j * this.cols + i;
      if (this.solid[k] || this.roofed[k]) return 0;
      const px = this.xOf(i);
      const pz = this.zOf(j);
      const d2 = (px - x) ** 2 + (pz - z) ** 2;
      const lump = lumps > 0 ? Math.max(0, 1 + lumps * this.#bumps.at(px * 8.5, pz * 8.5)) : 1;
      return Math.exp(-d2 / (spread * spread)) * lump;
    };
    let sum = 0;
    for (let j = p.j0; j <= p.j1; j++) for (let i = p.i0; i <= p.i1; i++) sum += weight(i, j);
    if (sum <= 1e-6) return;
    const each = volume / (this.cell * this.cell) / sum;
    const { byAdd } = this.#snow.churn;
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) {
        const add = weight(i, j) * each;
        if (add <= 0) continue;
        const k = j * this.cols + i;
        const before = this.amount[k] as number;
        this.amount[k] = before + add;
        // Fresh snow on packed snow is loose again.
        this.pack[k] = ((this.pack[k] as number) * before) / (before + add);
        this.churn[k] = Math.max(this.churn[k] as number, byAdd * Math.min(1, add * 50));
      }
    }
    this.#touch(p, true);
  }

  /** Presses the snow down, as a boot does. The amount stays the same. */
  press(x: number, z: number, radius: number, pack: number): void {
    const p = this.#patch(x, z, radius * 1.4);
    for (let j = p.j0; j <= p.j1; j++) {
      for (let i = p.i0; i <= p.i1; i++) {
        const d = Math.hypot(this.xOf(i) - x, this.zOf(j) - z);
        const cover = smooth((radius * 1.4 - d) / (radius * 0.8));
        const k = j * this.cols + i;
        if (cover <= 0 || this.solid[k]) continue;
        this.pack[k] = Math.max(this.pack[k] as number, pack * cover);
        this.churn[k] = Math.max(this.churn[k] as number, 0.35 * cover);
      }
    }
    this.#touch(p, false);
  }

  /** Lets steep, dug-up snow slide a little way down. Call once a tick. */
  settle(): void {
    const area = this.#sliding;
    if (!area) return;
    const { settle, slopeFresh, slopeLoose, slopeCrag, packSquash } = this.#snow;
    const next: { patch: Patch | null } = { patch: null };
    const grow: Patch = {
      i0: Math.max(0, area.i0 - 1),
      i1: Math.min(this.cols - 1, area.i1 + 1),
      j0: Math.max(0, area.j0 - 1),
      j1: Math.min(this.rows - 1, area.j1 + 1),
    };
    const slide = (k: number, n: number, i: number, j: number): void => {
      if (this.solid[k] || this.solid[n]) return;
      const diff = this.surface(k) - this.surface(n);
      const high = diff > 0 ? k : n;
      const low = diff > 0 ? n : k;
      const loose = this.churn[high] as number;
      const hold =
        (slopeFresh +
          (slopeLoose * (1 + slopeCrag * (this.#grip[high] as number)) - slopeFresh) * loose) *
        this.cell;
      const over = Math.abs(diff) - hold;
      if (over < settle.minM) return;
      const move = Math.min(
        this.amount[high] as number,
        (over * settle.share) / (1 - packSquash * (this.pack[high] as number)),
      );
      if (move < settle.minM * 0.1) return;
      this.amount[high] = (this.amount[high] as number) - move;
      this.amount[low] = (this.amount[low] as number) + move;
      this.churn[low] = Math.max(this.churn[low] as number, loose * 0.96);
      next.patch = join(next.patch, { i0: i, i1: i + 1, j0: j, j1: j + 1 });
    };
    for (let pass = 0; pass < settle.passes; pass++) {
      for (let j = grow.j0; j <= grow.j1; j++) {
        for (let i = grow.i0; i <= grow.i1; i++) {
          const k = j * this.cols + i;
          if (i < this.cols - 1) slide(k, k + 1, i, j);
          if (j < this.rows - 1) slide(k, k + this.cols, i, j);
        }
      }
    }
    this.#sliding = next.patch;
    if (next.patch) {
      this.#changed = join(this.#changed, clampPatch(next.patch, this.cols, this.rows));
    }
  }

  /** What has changed since the last call, for the view to redraw. */
  takeChanged(): Patch | null {
    const p = this.#changed;
    this.#changed = null;
    return p;
  }
}

function join(a: Patch | null, b: Patch): Patch {
  if (!a) return { ...b };
  return {
    i0: Math.min(a.i0, b.i0),
    i1: Math.max(a.i1, b.i1),
    j0: Math.min(a.j0, b.j0),
    j1: Math.max(a.j1, b.j1),
  };
}

function clampPatch(p: Patch, cols: number, rows: number): Patch {
  return {
    i0: Math.max(0, p.i0),
    i1: Math.min(cols - 1, p.i1),
    j0: Math.max(0, p.j0),
    j1: Math.min(rows - 1, p.j1),
  };
}
