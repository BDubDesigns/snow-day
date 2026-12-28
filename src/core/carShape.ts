import type { GameData } from '../data';

type Curve = readonly (readonly [number, number])[];

/** A smooth line through points sorted by their first number. It never overshoots between them. */
export function along(curve: Curve, at: number): number {
  const n = curve.length;
  const p = (i: number): readonly [number, number] => curve[i] as readonly [number, number];
  if (at <= p(0)[0]) return p(0)[1];
  if (at >= p(n - 1)[0]) return p(n - 1)[1];
  let i = 0;
  while (at > p(i + 1)[0]) i++;
  const run = (k: number): number => (p(k + 1)[1] - p(k)[1]) / (p(k + 1)[0] - p(k)[0]);
  const lean = (k: number): number => {
    if (k === 0) return run(0);
    if (k === n - 1) return run(n - 2);
    const a = run(k - 1);
    const b = run(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const w = p(i + 1)[0] - p(i)[0];
  const t = (at - p(i)[0]) / w;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    p(i)[1] * (2 * t3 - 3 * t2 + 1) +
    lean(i) * w * (t3 - 2 * t2 + t) +
    p(i + 1)[1] * (3 * t2 - 2 * t3) +
    lean(i + 1) * w * (t3 - t2)
  );
}

/** How far off a car that isn't there is (m). */
const FAR_M = 1000;

/**
 * The parked car as the rules know it. Everything is measured from its middle: x to its left (east),
 * z toward its nose. The view builds the paint and glass from these same lines, so what you see is
 * what a blade, a brush, a snowball or a body meets.
 */
export class CarShape {
  readonly x: number;
  readonly z: number;
  readonly halfW: number;
  readonly halfD: number;
  /** Half the width of the ledge the side windows stand on. */
  readonly beltX: number;
  readonly data: GameData['car']['shape'];
  readonly #tuck: number;
  /** Nobody has parked in this yard, so there's nothing here to bump into. */
  gone: boolean;

  constructor(data: GameData) {
    this.gone = data.yard.noCar;
    const { x, z, w, d } = data.yard.boxes.car;
    this.x = x;
    this.z = z;
    this.halfW = w / 2;
    this.halfD = d / 2;
    this.data = data.car.shape;
    this.#tuck = data.car.tuckM;
    this.beltX = this.halfW - 0.01 - this.data.shoulderM;
  }

  /**
   * Measures the car as if it were parked here, even in a yard where it isn't. It's built once and goes
   * from yard to yard, so where that first happened mustn't show.
   */
  parked<T>(measure: () => T): T {
    const { gone } = this;
    this.gone = false;
    try {
      return measure();
    } finally {
      this.gone = gone;
    }
  }

  /** How far outside the car's outline a spot is, seen from above. Negative inside. */
  outside(x: number, z: number, inset = 0): number {
    if (this.gone) return FAR_M;
    const r = Math.max(0.05, this.data.cornerM - inset);
    const qx = Math.abs(x) - (this.halfW - inset) + r;
    const qz = Math.abs(z) - (this.halfD - inset) + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
  }

  /** The way straight out from the outline. */
  away(x: number, z: number): { x: number; z: number } {
    return slopeOf((a, b) => this.outside(a, b), x, z);
  }

  /**
   * How far a spot is from what a blade on the ground would knock into: the tyres, and a little way
   * in under everything else.
   */
  outsideLow(x: number, z: number): number {
    if (this.gone) return FAR_M;
    const { r, w, inM } = this.data.tyre;
    let near = this.outside(x, z) + this.#tuck;
    for (const axle of this.data.axles) {
      const qx = Math.abs(Math.abs(x) - (this.halfW - inM - w / 2)) - w / 2;
      const qz = Math.abs(z - axle) - r * 0.9;
      const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
      near = Math.min(near, d);
    }
    return near;
  }

  awayLow(x: number, z: number): { x: number; z: number } {
    return slopeOf((a, b) => this.outsideLow(a, b), x, z);
  }

  /** Half the width of the roof, or of the front or back glass, at a place along the car. */
  railX(z: number): number {
    return along(this.data.rail, z);
  }

  /** How high the cabin stands at its edge there. */
  railY(z: number): number {
    return along(this.data.cabin, z) - this.data.crownM;
  }

  get cabin(): { from: number; to: number } {
    const { cabin } = this.data;
    const [from] = cabin[0] as readonly [number, number];
    const [to] = cabin[cabin.length - 1] as readonly [number, number];
    return { from, to };
  }

  /** How far in the body stands from the outline there: more at the ends, behind the bumpers. */
  setBack(nz: number): number {
    const { noseM, tailM } = this.data.bumper;
    const t = Math.min(1, Math.max(0, (Math.abs(nz) - 0.35) / 0.55));
    return 0.01 + (nz > 0 ? noseM : tailM) * t * t * (3 - 2 * t);
  }

  /** How far in from the edge of the bonnet, boot or ledge a spot is. Below zero, it's past it. */
  edge(x: number, z: number): number {
    return -this.outside(x, z) - this.setBack(this.away(x, z).z);
  }

  /** The bonnet, boot and window ledge: everything but the cabin. */
  deck(x: number, z: number): number {
    const y = along(this.data.deck, z);
    const u = Math.abs(x) / this.halfW;
    // It rounds over at the edge into the car's sides.
    const r = this.data.shoulderM;
    const near = Math.min(r, Math.max(0, this.edge(x, z)));
    const drop = r - Math.sqrt(Math.max(0, r * r - (r - near) ** 2));
    return y - 0.03 * u * u - drop;
  }

  /** The height of whatever's on top at a spot, or 0 outside the car. */
  top(x: number, z: number): number {
    if (this.outside(x, z) > 0) return 0;
    if (this.edge(x, z) < 0) return this.data.bumper.y;
    const low = this.deck(x, z);
    const { from, to } = this.cabin;
    if (z <= from || z >= to) return low;
    const a = this.railX(z);
    const ax = Math.abs(x);
    if (ax <= a) {
      return Math.max(low, along(this.data.cabin, z) - this.data.crownM * (ax / a) ** 2);
    }
    if (ax >= this.beltX) return low;
    const t = (ax - a) / (this.beltX - a);
    const foot = this.deck(this.beltX, z);
    return Math.max(low, this.railY(z) + (foot - this.railY(z)) * t);
  }

  /** How far out the side stands at a height: door, then the window leaning in to the roof. */
  sideX(z: number, y: number): number {
    const foot = this.deck(this.beltX, z);
    if (y <= foot - this.data.shoulderM) return this.halfW - 0.012;
    if (y <= foot) {
      const r = this.data.shoulderM;
      const up = (y - foot + r) / r;
      return this.beltX + r * Math.sqrt(Math.max(0, 1 - up * up));
    }
    const top = this.railY(z);
    if (top <= foot + 0.01) return this.beltX;
    const t = Math.min(1, (y - foot) / (top - foot));
    return this.beltX + (this.railX(z) - this.beltX) * t;
  }

  /** The lowest part of the car over a spot: its floor, or a tyre standing on the ground. */
  under(x: number, z: number): number {
    const { r, w, inM } = this.data.tyre;
    const out = this.halfW - inM;
    const ax = Math.abs(x);
    if (ax < out && ax > out - w) {
      for (const axle of this.data.axles) {
        const dz = z - axle;
        if (Math.abs(dz) < r) return r - Math.sqrt(r * r - dz * dz);
      }
    }
    return this.data.clearM;
  }

  /** Whether a point is inside the car, or within `r` of it. The mirrors count. */
  inside(x: number, y: number, z: number, r = 0): boolean {
    if (this.gone) return false;
    const { mirror } = this.data;
    const mx = Math.abs(x) - (this.halfW + mirror.outM / 2);
    if (
      Math.abs(mx) < mirror.outM / 2 + r &&
      Math.abs(y - mirror.y) < mirror.h / 2 + r &&
      Math.abs(z - mirror.z) < mirror.w / 2 + r
    ) {
      return true;
    }
    if (this.outside(x, z) > r) return false;
    if (y < this.under(x, z) - r) return false;
    // Just outside the outline there's no top to ask for, so ask at the edge.
    const inX = Math.sign(x) * Math.min(Math.abs(x), this.halfW - 0.001);
    const inZ = Math.sign(z) * Math.min(Math.abs(z), this.halfD - 0.001);
    if (y > this.top(inX, inZ) + r && y > this.top(inX - Math.sign(x) * r, inZ) + r * 0.5)
      return false;
    return true;
  }
}

function slopeOf(
  f: (x: number, z: number) => number,
  x: number,
  z: number,
): { x: number; z: number } {
  const e = 0.004;
  const gx = f(x + e, z) - f(x - e, z);
  const gz = f(x, z + e) - f(x, z - e);
  const len = Math.hypot(gx, gz);
  return len > 1e-9 ? { x: gx / len, z: gz / len } : { x: Math.sign(x) || 1, z: 0 };
}
