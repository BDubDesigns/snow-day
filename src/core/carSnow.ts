import type { GameData, Storm } from '../data';
import { along, CarShape } from './carShape';
import { Bumps } from './ground';
import { stormOf } from './storm';

/** Which face of the car something touches. Snow piles up on top and only clings to the rest. */
export type Face = 'top' | 'left' | 'right' | 'nose' | 'tail';

/** Snow leaving the car: where it goes over the edge, which way, and how much (m³). */
export interface Shed {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  volume: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smooth = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

/** The snow on top covers this many squares either side of the car's middle. */
const I0 = 24;
const J0 = 56;
/** The lowest height a square on a side covers (m). */
const LOW = 0.16;

/** Squares either side of the middle that a brush can cover. */
const LANES = 8;

/** Packed snow can stand this much higher than the square beside it (m). */
const STANDS = 0.07;

/** Even where next to none fell, a push leaves this much (m). */
const THIN = 0.03;

/** How long a crumb too small to break off hangs on before it falls anyway (ticks). */
const HANGS = 20;

function slabOf(data: GameData, { slab }: Storm): GameData['car']['snow']['slab'] {
  const usual = data.car.snow.slab;
  return {
    rises: usual.rises * slab.rises,
    reachM: usual.reachM * slab.reachM,
    climbs: usual.climbs,
    frays: usual.frays * slab.frays,
    crumbles: Math.min(1, usual.crumbles * slab.crumbles),
    chunkM3: usual.chunkM3 * slab.chunkM3,
    givesM: usual.givesM,
    runs: usual.runs,
    sinksM: usual.sinksM,
  };
}

/** How snow lies on a car of one size: none of it ever changes, so every one like it goes by the same. */
interface Fit {
  halfW: number;
  halfD: number;
  base: Float32Array;
  holds: Uint8Array;
  glass: Uint8Array;
  counts: number[];
}

const FITS = new WeakMap<GameData['car'], Fit>();

/** The same number between 0 and 1 for the same input, for things that only need to look uneven. */
const hash = (n: number): number => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * The snow on the parked car. On top it has real depth: a brush pushes it along, it piles up, slumps,
 * and goes over the edge. Everywhere, a little also clings, and takes a stroke or two to come away.
 */
export class CarSnow {
  readonly shape: CarShape;
  readonly cell: number;
  /** The grid on top: `cols` across and `rows` from tail to nose. */
  readonly cols = I0 * 2 + 1;
  readonly rows = J0 * 2 + 1;
  /** Snow on each square (m), how broken up it is (0 to 1), and the car's own height under it. */
  readonly amount: Float32Array;
  readonly loose: Float32Array;
  readonly base: Float32Array;
  /** Squares that hold snow. The rest are too steep, or off the car. */
  readonly holds: Uint8Array;
  readonly #glass: Uint8Array;
  /**
   * What clings (0 to 1), all five faces side by side in one picture `wide` by `tall`: the top, then
   * left over right, then nose and tail. The view draws straight from it.
   */
  readonly cling: Float32Array;
  readonly wide = 164;
  readonly tall = 114;
  /** Squares of `cling` that count toward the car being clear: the glass, and all of the top. */
  readonly #counts: number[];
  /** The little caps on the mirrors: left, then right. */
  readonly caps = [true, true];
  readonly #data: GameData;
  #storm: Storm;
  /** How this storm's snow packs, slides and breaks off. */
  #slab: GameData['car']['snow']['slab'];
  readonly #falling = new Map<number, Shed & { need: number; at: number }>();
  #clock = 0;
  /** Snow under the brush this tick, by how far across the bristles it is. */
  readonly #lanes = new Float32Array(2 * LANES + 1);
  /** What rides along in front of the brush: which squares it's on, and how deep on each (m). */
  readonly #ride = new Map<number, number>();
  /** This stroke so far: how far it has pushed against snow (m), and which way. */
  readonly #stroke = { m: 0, x: 0, z: 0 };
  /** How far the brush has gone since it came down (m). The bristles take a moment to sink in. */
  #downM = 0;
  /** How thick it lay when it fell (m). */
  readonly #fell: Float32Array;
  /** The patch that may still be moving: columns from, to, then rows. Empty when it's all at rest. */
  #moving = [1e9, -1, 1e9, -1] as [number, number, number, number];
  /** It's as good as clear, and the last scraps are sliding off by themselves. */
  finishing = false;
  changed = { top: true, cling: true };

  /** With `later` there's no snow on it till some `falls`. */
  constructor(
    data: GameData,
    storm = stormOf(data),
    shape = new CarShape(data),
    { later = false } = {},
  ) {
    this.#storm = storm;
    this.#slab = slabOf(data, storm);
    this.#data = data;
    this.shape = shape;
    this.cell = data.car.snow.cellM;
    const n = this.cols * this.rows;
    this.amount = new Float32Array(n);
    this.loose = new Float32Array(n);
    this.#fell = new Float32Array(n);
    this.cling = new Float32Array(this.wide * this.tall);
    // It's the same car in every yard, so that's only worked out for the first.
    const { halfW, halfD } = shape;
    const known = FITS.get(data.car);
    const same = known?.halfW === halfW && known.halfD === halfD ? known : null;
    const fit = same ?? {
      ...{ halfW, halfD, counts: [] },
      ...{ base: new Float32Array(n), holds: new Uint8Array(n), glass: new Uint8Array(n) },
    };
    this.base = fit.base;
    this.holds = fit.holds;
    this.#glass = fit.glass;
    this.#counts = fit.counts;
    if (!same) {
      shape.parked(() => {
        this.#fit();
      });
      FITS.set(data.car, fit);
    }
    if (!later) this.fall();
  }

  /** Finds which squares hold snow, and how high the car is under each one. */
  #fit(): void {
    const { shape } = this;
    const { from, to } = shape.cabin;
    const { crownM } = shape.data;
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        const k = j * this.cols + i;
        const x = this.xOf(i);
        const z = this.zOf(j);
        const inCabin = z > from && z < to;
        const foot = shape.deck(shape.beltX, z);
        const rises = inCabin && along(shape.data.cabin, z) - crownM - foot > 0.05;
        const past = Math.abs(x) - shape.railX(z);
        this.holds[k] = shape.edge(x, z) > 0.012 && !(rises && past > 0.015) ? 1 : 0;
        // Off the edge, carry on a little below it, so the snow's side has somewhere to come down to.
        let bx = x;
        let bz = z;
        for (let t = 0; t < 40 && shape.edge(bx, bz) < 0.012; t++) {
          const out = shape.away(bx, bz);
          bx -= out.x * 0.01;
          bz -= out.z * 0.01;
        }
        this.base[k] = shape.top(bx, bz);
        const y = along(shape.data.cabin, z);
        const steep = y - foot > 0.03 && y < 1.325 && (z > 0.2 || z < -0.8);
        this.#glass[k] = inCabin && steep && past < -0.03 ? 1 : 0;
        if (this.holds[k]) this.#counts.push(j * this.wide + i);
      }
    }
    for (const face of ['left', 'right'] as const) {
      for (let j = 0; j < 32; j++) {
        for (let i = 0; i < this.rows; i++) {
          const z = this.zOf(i);
          const y = LOW + j * this.cell;
          if (this.#window(z, y)) this.#counts.push(this.#at(face, z, y));
        }
      }
    }
  }

  #window(z: number, y: number): boolean {
    const back = z > -1.0 && z < -0.3;
    const front = z > -0.14 && z < 0.68 - (y - 0.97) * 1.9;
    return y > 0.97 && y < 1.24 && (front || back);
  }

  xOf(i: number): number {
    return (i - I0) * this.cell;
  }

  zOf(j: number): number {
    return (j - J0) * this.cell;
  }

  /** The square of `cling` for a spot: along the car (or across it, on the nose and tail), and up. */
  #at(face: Face, a: number, y: number): number {
    const u = Math.round(a / this.cell);
    if (face === 'top')
      return (
        clamp(Math.round(y / this.cell) + J0, 0, this.rows - 1) * this.wide +
        clamp(u + I0, 0, this.cols - 1)
      );
    const v = clamp(Math.round((y - LOW) / this.cell), 0, 31);
    if (face === 'left' || face === 'right')
      return (v + (face === 'left' ? 0 : 32)) * this.wide + 50 + clamp(u + J0, 0, this.rows - 1);
    return (64 + v) * this.wide + 50 + (face === 'nose' ? 0 : 52) + clamp(u + I0, 0, this.cols - 1);
  }

  /** Lays the night's snow on it, over whatever was there. */
  fall(storm = this.#storm): void {
    const steps = this.falls(storm);
    while (!steps.next().done);
  }

  /** The same, a little at a time. */
  *falls(storm = this.#storm): Generator<void> {
    this.#storm = storm;
    this.#slab = slabOf(this.#data, storm);
    const { varyM, lipM, mostM } = this.#data.car.snow;
    // As much more or less as the ground got, up to where it would slide off by itself.
    const usual = this.#data.snow.depthM;
    const depthM = Math.min(
      mostM,
      (this.#data.car.snow.depthM * (storm.snow.depthM ?? usual)) / usual,
    );
    const bumps = new Bumps(`${this.#data.yard.seed}-car`);
    const { cols, rows } = this;
    // How far each square is from an edge, going outward a square at a time.
    const far = new Float32Array(cols * rows).fill(0);
    const next = far.slice();
    for (let pass = 1; pass <= 6; pass++) {
      for (let j = 1; j < rows - 1; j++) {
        for (let i = 1; i < cols - 1; i++) {
          const k = j * cols + i;
          if (!this.holds[k]) continue;
          let least = Infinity;
          for (const [d, s] of [
            [1, 1],
            [cols, 1],
            [cols + 1, 1.414],
            [cols - 1, 1.414],
          ] as const) {
            least = Math.min(least, (far[k - d] as number) + s, (far[k + d] as number) + s);
          }
          next[k] = least;
        }
      }
      far.set(next);
      yield;
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        this.loose[k] = 0;
        this.amount[k] = 0;
        if (!this.holds[k]) continue;
        const x = this.xOf(i);
        const z = this.zOf(j);
        // Bits have already slipped off here and there along the edges.
        const bite = 0.75 + 0.55 * bumps.at(x * 5.3 + 40, z * 5.3);
        const e = clamp(((((far[k] as number) - 0.35) * this.cell) / lipM) * bite, 0, 1);
        const depth =
          depthM + varyM * (bumps.rolling(x * 1.7 + 3, z * 1.7) + 0.35 * bumps.at(x * 7, z * 7));
        this.amount[k] = depth * (0.42 + 0.58 * Math.sqrt(1 - (1 - e) ** 2));
      }
    }
    // Wind and weight round it over: hollows fill, ridges thin.
    for (let pass = 0; pass < 14; pass++) {
      yield;
      const s = this.amount.map((a, k) => a + (this.base[k] as number));
      for (let j = 1; j < rows - 1; j++) {
        for (let i = 1; i < cols - 1; i++) {
          const k = j * cols + i;
          if (!this.holds[k]) continue;
          let sum = 0;
          let n = 0;
          for (const d of [1, -1, cols, -cols]) {
            if (!this.holds[k + d]) continue;
            sum += s[k + d] as number;
            n++;
          }
          if (n < 3) continue;
          const to = (sum / n) * 0.5 + (s[k] as number) * 0.5 - (this.base[k] as number);
          this.amount[k] = Math.max(depthM * 0.55, to);
        }
      }
    }
    yield;
    this.#fell.set(this.amount);
    this.cling.fill(0);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++)
        this.cling[j * this.wide + i] = this.holds[j * cols + i] ? 1 : 0.62;
    for (const face of ['left', 'right', 'nose', 'tail'] as const) {
      const ends = face === 'nose' || face === 'tail';
      const n = ends ? cols : rows;
      // It blew in from the west, so that side caught the most.
      const wind = { left: 0.84, right: 1.06, nose: 0.86, tail: 0.92 }[face];
      for (let i = 0; i < n; i++) {
        const a = ends ? this.xOf(i) : this.zOf(i);
        for (let j = 0; j < 32; j++) {
          const y = LOW + j * this.cell;
          const vary =
            bumps.at(a * 2.1 + (ends ? 9 : 0), y * 3.7 + wind * 20) * 0.26 +
            bumps.at(a * 7, y * 9) * 0.16;
          // Thick where the glass meets its ledge, thinning toward the roof. A dusting on the doors.
          const window = ends
            ? 0
            : smooth((y - 0.9) / 0.05) * (1 - 0.72 * smooth((y - 0.95) / 0.25));
          const paint = ends ? smooth((y - 0.42) / 0.2) * 0.72 : smooth((y - 0.6) / 0.35) * 0.42;
          this.cling[this.#at(face, a, y)] = clamp(
            Math.max(window * 0.8, paint) * wind + vary,
            0,
            1.1,
          );
        }
      }
    }
    this.caps[0] = this.caps[1] = true;
    this.#falling.clear();
    this.#ride.clear();
    this.finishing = false;
    this.#moving = [1e9, -1, 1e9, -1];
    this.changed = { top: true, cling: true };
  }

  /** How high the snow stands over a spot on top, or the car itself where there's none. */
  surface(x: number, z: number): number {
    if (this.shape.gone) return 0;
    const top = this.shape.top(x, z);
    return top > 0 ? top + this.depthAt(x, z) : 0;
  }

  depthAt(x: number, z: number): number {
    const i = clamp(Math.round(x / this.cell) + I0, 0, this.cols - 1);
    const j = clamp(Math.round(z / this.cell) + J0, 0, this.rows - 1);
    return this.amount[j * this.cols + i] as number;
  }

  /** What's clinging at a spot on one of the faces. */
  clingAt(face: Face, a: number, y: number): number {
    return this.cling[this.#at(face, a, y)] as number;
  }

  /** All the snow lying on it (m³). */
  total(): number {
    let sum = 0;
    for (const a of this.amount) sum += a;
    for (const s of this.#falling.values()) sum += s.volume / (this.cell * this.cell);
    return sum * this.cell * this.cell;
  }

  /** How much of it is clear (0 to 1): the top and all the glass. */
  share(): number {
    const { clearM, clearFilm } = this.#data.car.snow;
    let clear = 0;
    for (const c of this.#counts) {
      if ((this.cling[c] as number) >= clearFilm) continue;
      const i = c % this.wide;
      const j = (c - i) / this.wide;
      if (i >= this.cols || (this.amount[j * this.cols + i] as number) < clearM) clear++;
    }
    return clear / this.#counts.length;
  }

  /** Snow goes over the edge near a spot. It gathers there until there's a lump's worth to fall. */
  shedAt(x: number, z: number, volume: number): void {
    const { shape } = this;
    const { from, to } = shape.cabin;
    const offRoof =
      z > from &&
      z < to &&
      Math.abs(x) < shape.beltX &&
      shape.railY(z) - shape.deck(shape.beltX, z) > 0.05;
    const out = offRoof ? { x: Math.sign(x) || 1, z: 0 } : shape.away(x, z);
    const key = Math.round(x / 0.14) * 1000 + Math.round(z / 0.14);
    const old = this.#falling.get(key);
    if (old) {
      old.volume += volume;
      old.at = this.#clock;
    } else {
      // No two lumps the same size.
      const need = this.#slab.chunkM3 * (0.5 + 1.2 * hash(key + this.#clock));
      const inX = clamp(x, -shape.halfW + 0.05, shape.halfW - 0.05);
      const inZ = clamp(z, -shape.halfD + 0.05, shape.halfD - 0.05);
      this.#falling.set(key, {
        x,
        z,
        y: shape.top(inX, inZ),
        nx: out.x,
        nz: out.z,
        volume,
        need,
        at: this.#clock,
      });
    }
  }

  /** Lumps ready to fall: big enough to break off, or left hanging a moment. Call once a tick. */
  takeShed(): Shed[] {
    const out: Shed[] = [];
    this.#clock++;
    for (const [key, s] of this.#falling) {
      if (s.volume < s.need && this.#clock - s.at < HANGS) continue;
      this.#falling.delete(key);
      if (s.volume > 1e-6) out.push(s);
    }
    return out;
  }

  /**
   * One short stretch of a stroke over the top: bristles `w` wide and `thick` deep, moving from one
   * spot to the next. A little snow rides along in front of them, whichever way they go, till it's off
   * an edge. The rest pushes on the snow ahead of it. Returns how much there was (m³).
   */
  sweep(
    from: { x: number; z: number },
    to: { x: number; z: number },
    w: number,
    thick: number,
    jitter: () => number,
  ): number {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) return 0;
    const ux = dx / len;
    const uz = dz / len;
    const { cell, cols, rows } = this;
    const slab = this.#slab;
    const { crumbM, tidyM } = this.#data.car.snow.ride;
    // Turning back is a new stroke, against snow that hasn't started moving.
    const stroke = this.#stroke;
    if (stroke.x * ux + stroke.z * uz < 0.5) stroke.m = 0;
    stroke.x += (ux - stroke.x) * 0.3;
    stroke.z += (uz - stroke.z) * 0.3;
    const sunk = (m: number): number => smooth(m / slab.sinksM);
    const [had, has] = [sunk(this.#downM), sunk(this.#downM + len)];
    this.#downM += len;
    const sinks = had >= 1 ? 1 : (has - had) / (1 - had);
    const reach = Math.hypot(w, thick + len) / 2 + tidyM * 2 + cell;
    const mx = (from.x + to.x) / 2;
    const mz = (from.z + to.z) / 2;
    const front = (thick + len) / 2;
    const lane = (px: number, pz: number): number =>
      clamp(Math.round((-px * uz + pz * ux) / cell) + LANES, 0, 2 * LANES);
    let moved = 0;
    // What rode along last time comes too, even when they've turned round and left it behind them.
    for (const [k, depth] of this.#ride) {
      const i = k % cols;
      const px = this.xOf(i) - mx;
      const pz = this.zOf((k - i) / cols) - mz;
      if (Math.hypot(px, pz) > reach + 0.1) {
        this.#rest(k);
        continue;
      }
      const took = Math.min(depth, this.amount[k] as number);
      this.amount[k] = (this.amount[k] as number) - took;
      moved += took;
      const row = lane(px, pz);
      this.#lanes[row] = (this.#lanes[row] as number) + took;
    }
    this.#ride.clear();
    for (
      let j = Math.max(0, Math.floor((mz - reach) / cell) + J0);
      j <= Math.min(rows - 1, Math.ceil((mz + reach) / cell) + J0);
      j++
    ) {
      for (
        let i = Math.max(0, Math.floor((mx - reach) / cell) + I0);
        i <= Math.min(cols - 1, Math.ceil((mx + reach) / cell) + I0);
        i++
      ) {
        const px = this.xOf(i) - mx;
        const pz = this.zOf(j) - mz;
        const ahead = px * ux + pz * uz;
        const side = -px * uz + pz * ux;
        const k = j * cols + i;
        const under = ahead >= -front && ahead <= front + cell / 2 && Math.abs(side) <= w / 2;
        if (!under) {
          // Scraps just beyond the bristles get caught up too, so nobody has to hit them just right.
          const by = Math.max(Math.abs(ahead) - front, Math.abs(side) - w / 2);
          const alone = by > tidyM && this.#alone(k);
          if (by > tidyM * (alone ? 2 : 1)) continue;
          if (!alone && (this.amount[k] as number) > crumbM) continue;
        }
        const c = j * this.wide + i;
        this.cling[c] = (this.cling[c] as number) * Math.exp(-len * (this.#glass[k] ? 13 : 21));
        const lies = this.amount[k] as number;
        // Their front edge moves over a square a bit at a time, so what's on it goes a bit at a time.
        const lying = lies * sinks * (under ? this.#taken(ahead - len / 2, len, thick / 2) : 1);
        if (lying <= 0) continue;
        this.amount[k] = lies - lying;
        this.loose[k] = 1;
        this.#stir(i, j);
        moved += lying;
        // Everything in line with the same bristles pushes as one.
        const row = lane(px, pz);
        this.#lanes[row] = (this.#lanes[row] as number) + lying;
      }
    }
    if (moved > 0) stroke.m += len;
    const runs = Math.max(0, stroke.m - slab.givesM) * slab.runs + 3 * cell;
    this.#share(Math.floor(w / 2 / cell));
    for (let row = 0; row <= 2 * LANES; row++) {
      const side = (row - LANES) * cell;
      const x = mx + ux * front - uz * side;
      const z = mz + uz * front + ux * side;
      const depth = this.#carry(x, z, ux, uz, this.#lanes[row] as number);
      this.#lanes[row] = 0;
      if (depth <= 0) continue;
      this.#push(x, z, ux, uz, depth, (side * 2) / w, Math.min(slab.reachM, runs), jitter);
    }
    this.changed.cling = true;
    if (moved > 0) this.changed.top = true;
    return moved * cell * cell;
  }

  /** How much of what's left on a square the bristles' front edge takes, moving `len` to `at` from it. */
  #taken(at: number, len: number, front: number): number {
    const over = (a: number): number => clamp((front - a) / this.cell + 0.5, 0, 1);
    const [now, was] = [over(at), over(at + len)];
    return was >= 1 ? 1 : (now - was) / (1 - was);
  }

  #height(k: number): number {
    return (this.amount[k] ?? 0) + (this.base[k] ?? 0);
  }

  /** Whether a square's snow has nothing beside it but bare car. */
  #alone(k: number): boolean {
    const { clearM } = this.#data.car.snow;
    return (
      (this.amount[k] as number) > 0 &&
      [1, -1, this.cols, -this.cols].every((d) => (this.amount[k + d] ?? 0) < clearM)
    );
  }

  /** Evens out the load: what's too much for one lane to carry goes to the lanes with room for it. */
  #share(half: number): void {
    const { deepM, squares, bankM } = this.#data.car.snow.ride;
    let most = 0;
    for (let n = 0; n < squares; n++) most += Math.max(0, deepM - bankM * n);
    const lanes = this.#lanes;
    let last = 0;
    for (let row = LANES - half; row <= LANES + half; row++) {
      const has = lanes[row] as number;
      const next = row < LANES + half ? (lanes[row + 1] as number) : has;
      lanes[row] = has + ((row > LANES - half ? last : has) + next - 2 * has) * 0.25;
      last = has;
    }
    let over = 0;
    let room = 0;
    for (let row = 0; row <= 2 * LANES; row++) {
      const has = lanes[row] as number;
      const fits = Math.abs(row - LANES) > half ? 0 : most;
      if (has > fits) over += has - fits;
      else room += fits - has;
    }
    if (over <= 0 || room <= 0) return;
    const share = Math.min(1, room / over);
    const given = over * share;
    for (let row = 0; row <= 2 * LANES; row++) {
      const has = lanes[row] as number;
      const fits = Math.abs(row - LANES) > half ? 0 : most;
      lanes[row] = has > fits ? has - (has - fits) * share : has + ((fits - has) / room) * given;
    }
  }

  /**
   * Lets a little of a lane's snow ride along just ahead of the bristles, and flicks it off an edge
   * that's close. Returns whatever's too much to ride, or has thicker snow in its way.
   */
  #carry(x: number, z: number, ux: number, uz: number, depth: number): number {
    const { cell, cols, rows, amount } = this;
    const { deepM, squares, bankM, crumbM, flickM } = this.#data.car.snow.ride;
    const at = (n: number): number => {
      const i = Math.round((x + ux * (n + 0.5) * cell) / cell) + I0;
      const j = Math.round((z + uz * (n + 0.5) * cell) / cell) + J0;
      const k = j * cols + i;
      return i < 0 || j < 0 || i >= cols || j >= rows || !this.holds[k] ? -1 : k;
    };
    if (depth <= 0) return 0;
    let scraps = 0;
    for (let n = 0; n * cell < flickM; n++) {
      const k = at(n);
      if (k < 0) {
        for (let m = 0; m < n; m++) {
          const kk = at(m);
          this.#ride.delete(kk);
          amount[kk] = 0;
        }
        const on = (n + 0.5) * cell;
        this.shedAt(x + ux * on, z + uz * on, (depth + scraps) * cell * cell);
        return 0;
      }
      if ((amount[k] as number) > crumbM + (this.#ride.get(k) ?? 0)) break;
      scraps += amount[k] as number;
    }
    // It banks up against the bristles, and runs out ahead of them. What won't fit that fills it out.
    let high = depth;
    for (let n = 2; n <= squares && high > bankM * (n - 1); n++)
      high = (depth + (bankM * n * (n - 1)) / 2) / n;
    high = Math.min(deepM, high);
    for (let n = 0; n < squares * 2 && depth > 1e-6; n++) {
      const on = ((n % squares) + 0.5) * cell;
      const to = n < squares ? high - bankM * n : deepM;
      const most = Math.min(depth, to);
      // Shared out between the four squares round the spot, so it glides instead of stepping.
      for (const [k, share] of this.#round(x + ux * on, z + uz * on)) {
        const put = Math.min(depth, most * share, to - (amount[k] as number));
        if (put <= 0) continue;
        amount[k] = (amount[k] as number) + put;
        this.#ride.set(k, (this.#ride.get(k) ?? 0) + put);
        depth -= put;
      }
    }
    return depth;
  }

  /** The squares round a spot that hold snow, and how near each is (0 to 1). */
  #round(x: number, z: number): [number, number][] {
    const { cell, cols, rows } = this;
    const fi = x / cell + I0;
    const fj = z / cell + J0;
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const [u, v] = [fi - i, fj - j];
    const out: [number, number][] = [];
    for (const [ii, jj, share] of [
      [i, j, (1 - u) * (1 - v)],
      [i + 1, j, u * (1 - v)],
      [i, j + 1, (1 - u) * v],
      [i + 1, j + 1, u * v],
    ] as const) {
      const k = jj * cols + ii;
      if (share > 0 && ii >= 0 && jj >= 0 && ii < cols && jj < rows && this.holds[k])
        out.push([k, share]);
    }
    return out;
  }

  /** Snow that was riding on a square lies there loose from now on. */
  #rest(k: number): void {
    this.loose[k] = 1;
    this.#stir(k % this.cols, Math.floor(k / this.cols));
  }

  /** The brush comes away, and leaves what it was pushing. */
  letGo(): void {
    this.#stroke.m = this.#downM = 0;
    if (!this.#ride.size) return;
    for (const k of this.#ride.keys()) this.#rest(k);
    this.#ride.clear();
  }

  /**
   * Pushes snow into the lane ahead. What's there packs until it's `rises` times as thick as it fell,
   * and once it's packed all the way to an edge it slides as one: what goes in here comes off over
   * there. A push that runs out first squeezes out to the sides, and only then heaps up. `lean` is how
   * far across the bristles it came from (-1 to 1), and `reach` how far it can carry (m).
   */
  #push(
    x: number,
    z: number,
    ux: number,
    uz: number,
    depth: number,
    lean: number,
    reach: number,
    jitter: () => number,
    squeezed = false,
  ): void {
    const { cell, cols, rows, amount, base, holds } = this;
    const slab = this.#slab;
    let carry = depth;
    let left = reach;
    let first = -1;
    let under = 0;
    for (let n = 0; carry > 1e-6 && left > 0; n++) {
      const on = (n + 0.5) * cell;
      const off = ((lean + jitter()) * slab.frays * on + jitter() * cell) / 2;
      const px = x + ux * on - uz * off;
      const pz = z + uz * on + ux * off;
      const i = Math.round(px / cell) + I0;
      const j = Math.round(pz / cell) + J0;
      const k = j * cols + i;
      if (i < 0 || j < 0 || i >= cols || j >= rows || !holds[k]) {
        this.shedAt(px, pz, carry * cell * cell);
        return;
      }
      const here = base[k] as number;
      if (first < 0) {
        first = k;
        under = here;
      }
      const thick = Math.max(THIN, this.#fell[k] as number) * slab.rises;
      const room = thick * (1 + 0.08 * jitter()) - (amount[k] as number);
      if (room > 0) {
        const put = Math.min(carry, room);
        amount[k] = (amount[k] as number) + put;
        carry -= put;
        this.loose[k] = Math.max(this.loose[k] as number, slab.crumbles);
        const c = j * this.wide + i;
        this.cling[c] = Math.max(this.cling[c] as number, 0.22);
        // Packed snow stands by itself. Only a wall of it needs watching, in case it slumps.
        const top = here + amount[k] - STANDS;
        if (
          top > this.#height(k - 1) ||
          top > this.#height(k + 1) ||
          top > this.#height(k - cols) ||
          top > this.#height(k + cols)
        )
          this.#stir(i, j);
      }
      // Uphill costs more. Downhill it slides by itself.
      left -= Math.max(0, cell + slab.climbs * (here - under));
      under = here;
    }
    if (carry <= 0) return;
    if (!squeezed && reach < slab.reachM) {
      // The rest hasn't let go yet, so it squashes up against the bristles for now.
      const near = Math.max(5, Math.round(reach / cell));
      let rest = carry;
      for (let n = 0; n < near; n++) {
        const on = (n + 0.5) * cell;
        for (const [k, share] of this.#round(x + ux * on, z + uz * on)) {
          const put = (carry / near) * share;
          amount[k] = (amount[k] as number) + put;
          rest -= put;
        }
      }
      if (rest > 1e-9) this.shedAt(x + ux * near * cell, z + uz * near * cell, rest * cell * cell);
      return;
    }
    if (!squeezed && first >= 0) {
      const s = lean >= 0 ? 0.85 : -0.85;
      this.#push(x, z, ux * 0.5 - uz * s, uz * 0.5 + ux * s, carry, 0, reach * 0.7, jitter, true);
      return;
    }
    for (const n of [-1, 0, 1])
      this.#drop(x + (ux - uz * n) * cell, z + (uz + ux * n) * cell, carry / 3);
  }

  /** Puts a square's worth of loose snow down at a spot, or over the edge if that's where it is. */
  #drop(x: number, z: number, depth: number): void {
    const { cell, cols, rows } = this;
    const fi = x / cell + I0;
    const fj = z / cell + J0;
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const u = fi - i;
    const v = fj - j;
    for (const [ii, jj, share] of [
      [i, j, (1 - u) * (1 - v)],
      [i + 1, j, u * (1 - v)],
      [i, j + 1, (1 - u) * v],
      [i + 1, j + 1, u * v],
    ] as const) {
      if (share <= 0) continue;
      const on = ii >= 0 && jj >= 0 && ii < cols && jj < rows && this.holds[jj * cols + ii];
      if (!on) {
        this.shedAt(this.xOf(ii), this.zOf(jj), depth * share * cell * cell);
        continue;
      }
      const k = jj * cols + ii;
      this.amount[k] = (this.amount[k] as number) + depth * share;
      this.loose[k] = 1;
      this.#stir(ii, jj);
      this.cling[jj * this.wide + ii] = Math.max(this.cling[jj * this.wide + ii] as number, 0.22);
    }
  }

  /** Wipes a side, the nose or the tail between two spots on it. Returns how much came away (0 to 1). */
  wipe(face: Exclude<Face, 'top'>, a: number, y: number, r: number, rubbed: number): number {
    const n = Math.ceil(r / this.cell);
    let off = 0;
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const d = Math.hypot(i, j) * this.cell;
        if (d > r) continue;
        const yy = y + j * this.cell;
        if (yy < LOW || yy > LOW + 31 * this.cell) continue;
        const k = this.#at(face, a + i * this.cell, yy);
        const was = this.cling[k] as number;
        const now = was * Math.exp(-rubbed * 15 * (1 - 0.5 * (d / r) ** 2));
        this.cling[k] = now;
        off += was - now;
      }
    }
    if (off > 0) this.changed.cling = true;
    return off * this.cell * this.cell;
  }

  /** Loose snow lands on top. Whatever misses the flat parts slides off. */
  add(x: number, z: number, spread: number, volume: number): void {
    const n = Math.ceil((spread * 1.8) / this.cell);
    const spots: [number, number, number][] = [];
    let sum = 0;
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const d2 = (i * i + j * j) * this.cell * this.cell;
        const share = Math.exp(-d2 / (spread * spread));
        spots.push([x + i * this.cell, z + j * this.cell, share]);
        sum += share;
      }
    }
    const depth = volume / (this.cell * this.cell) / sum;
    for (const [sx, sz, share] of spots) this.#drop(sx, sz, depth * share);
    this.changed.top = this.changed.cling = true;
  }

  /** A splat sticks to a side. */
  splat(face: Exclude<Face, 'top'>, a: number, y: number, r: number): void {
    const n = Math.ceil(r / this.cell);
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const t = 1 - (Math.hypot(i, j) * this.cell) / r;
        if (t <= 0) continue;
        const k = this.#at(face, a + i * this.cell, y + j * this.cell);
        this.cling[k] = Math.max(this.cling[k] as number, Math.min(1.1, t * 1.7));
      }
    }
    this.changed.cling = true;
  }

  /** Knocks the cap off a mirror. Returns the snow in it, if it was still there. */
  knock(side: 0 | 1): number {
    if (!this.caps[side]) return 0;
    this.caps[side] = false;
    return this.#data.car.snow.mirrorM3;
  }

  /** A bang shakes a share of what's on top loose, out to `r` from a spot. Returns the snow in it (m³). */
  shake(x: number, z: number, r: number, share: number): number {
    let off = 0;
    for (let j = 0; j < this.rows; j++)
      for (let i = 0; i < this.cols; i++) {
        const k = j * this.cols + i;
        const has = this.amount[k] as number;
        const near = 1 - Math.hypot(this.xOf(i) - x, this.zOf(j) - z) / r;
        if (has <= 0 || near <= 0) continue;
        const go = has * share * Math.min(1, near * 2);
        this.amount[k] = has - go;
        this.loose[k] = 1;
        this.#stir(i, j);
        off += go;
        this.shedAt(this.xOf(i), this.zOf(j), go * this.cell * this.cell);
      }
    if (off > 0) this.changed.top = this.changed.cling = true;
    return off * this.cell * this.cell;
  }

  /** One tick of the last scraps letting go. */
  finish(): void {
    let left = 0;
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        const k = j * this.cols + i;
        const a = this.amount[k] as number;
        if (a <= 0) continue;
        const go = a < 0.002 ? a : a * 0.07;
        this.amount[k] = a - go;
        left += a - go;
        this.shedAt(this.xOf(i), this.zOf(j), go * this.cell * this.cell);
      }
    }
    for (const c of this.#counts) {
      const was = this.cling[c] as number;
      this.cling[c] = was < 0.02 ? 0 : was * 0.93;
      left += this.cling[c];
    }
    this.changed.top = this.changed.cling = true;
    // Some of it may still be in the air, and about to come down on the car again.
    if (left <= 0 && !this.#falling.size) this.finishing = false;
  }

  #stir(i: number, j: number): void {
    const m = this.#moving;
    if (i < m[0]) m[0] = i;
    if (i > m[1]) m[1] = i;
    if (j < m[2]) m[2] = j;
    if (j > m[3]) m[3] = j;
  }

  /** Lets broken-up snow slump, slide down the glass, and go over the edges. Call once a tick. */
  settle(): void {
    if (this.#moving[1] < 0) return;
    const { settle, slopeLoose, slopeGlass, shedM } = this.#data.car.snow;
    const { slopeFresh } = this.#data.snow;
    const { cols, rows, cell, amount, base, loose, holds } = this;
    const ride = this.#ride;
    // Only the patch that's moving, with room around it for a tick's worth of sliding.
    const room = settle.passes + 1;
    const iFrom = Math.max(0, this.#moving[0] - room);
    const iTo = Math.min(cols, this.#moving[1] + room + 1);
    const jFrom = Math.max(0, this.#moving[2] - room);
    const jTo = Math.min(rows, this.#moving[3] + room + 1);
    this.#moving = [1e9, -1, 1e9, -1];
    const slide = (k: number, n: number): void => {
      if (!holds[k] || !holds[n]) return;
      const diff =
        (amount[k] as number) + (base[k] as number) - (amount[n] as number) - (base[n] as number);
      const high = diff > 0 ? k : n;
      const low = diff > 0 ? n : k;
      const has = amount[high] as number;
      // The bristles hold up what rides in front of them, so it doesn't slump till they let go.
      if (has <= 0 || ride.has(high)) return;
      const l = loose[high] as number;
      const holdsAt = slopeFresh + ((this.#glass[high] ? slopeGlass : slopeLoose) - slopeFresh) * l;
      const over = Math.abs(diff) - holdsAt * cell;
      if (over < settle.minM) return;
      const move = Math.min(has, over * settle.share);
      amount[high] = has - move;
      amount[low] = (amount[low] as number) + move;
      loose[low] = Math.max(loose[low] as number, l * 0.97);
      const c = Math.floor(low / cols) * this.wide + (low % cols);
      this.cling[c] = Math.max(this.cling[c] as number, 0.2);
      this.#stir(low % cols, Math.floor(low / cols));
      this.#stir(high % cols, Math.floor(high / cols));
    };
    for (let pass = 0; pass < settle.passes; pass++) {
      for (let j = jFrom; j < jTo; j++) {
        for (let i = iFrom; i < iTo; i++) {
          const k = j * cols + i;
          if (i < cols - 1) slide(k, k + 1);
          if (j < rows - 1) slide(k, k + cols);
        }
      }
    }
    for (let j = Math.max(1, jFrom); j < Math.min(rows - 1, jTo); j++) {
      for (let i = Math.max(1, iFrom); i < Math.min(cols - 1, iTo); i++) {
        const k = j * cols + i;
        const has = amount[k] as number;
        if (!holds[k] || has < 0.004 || (loose[k] as number) < 0.5) continue;
        for (const [di, dj] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          if (holds[k + dj * cols + di]) continue;
          // With nothing behind it, even a little ridge along the edge crumbles away.
          const behind = amount[k - dj * cols - di] as number;
          const go = (has - Math.min(shedM, behind + 0.003)) * 0.3;
          if (go < 0.0004) continue;
          amount[k] = has - go;
          this.shedAt(this.xOf(i + di), this.zOf(j + dj), go * cell * cell);
          this.#stir(i, j);
          break;
        }
      }
    }
    if (this.#moving[1] >= 0) this.changed.top = this.changed.cling = true;
  }
}
