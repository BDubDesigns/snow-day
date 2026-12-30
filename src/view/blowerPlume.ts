import type { Burst } from './particles';

type Spot = { x: number; y: number; z: number };
type Kind = 'crumbs' | 'lumps' | 'plume' | 'cloud' | 'mouth' | 'falls';

/** Something throwing snow, in the metres of the yard they're in. */
export interface Jet {
  /** Where it leaves the chute, and which way that points (radians). */
  spout: Spot & { yaw: number };
  /** What's coming out, and how much of that is as thick as it gets (m³ a second). */
  flow: number;
  plenty: number;
  /** How far it goes and how far it scatters (m), and how long it's in the air: `flightS`, and more for every metre. */
  farM: number;
  scatterM: number;
  flightS: number;
  flightPerM: number;
  /** The middle of its mouth, which way that faces and how wide it is. */
  mouth: Spot & { yaw: number; w: number };
  /** How big it all is next to what somebody walks behind, and how much more of it there is. */
  size: number;
  more: number;
  /** Snow standing this high over its mouth comes down onto it (m). */
  highM?: number;
}

/** However little it's eating, this much of the plume is there. */
const LEAST = 0.22;

/**
 * What a snowblower throws: a jet of crumbs and powder out of the chute, all along the way to where the rules bring
 * it down, a haze over where it lands, and a little kicked up round the mouth.
 */
export class BlowerPlume {
  readonly #gravity: number;
  readonly #much: number;
  readonly #owed: Record<Kind, number> = {
    crumbs: 0,
    lumps: 0,
    plume: 0,
    cloud: 0,
    mouth: 0,
    falls: 0,
  };
  /** How long it's been coming out, so it takes its time to reach the far end (s). */
  #s = 0;

  /** `much` is how thick the powder is on this machine. */
  constructor(gravity: number, much: number) {
    this.#gravity = gravity;
    this.#much = much;
  }

  /** `lies` is how high the snow stands at a spot (m). Without a jet, nothing's coming out. */
  update(
    jet: Jet | null,
    lies: (x: number, z: number) => number,
    puff: (b: Burst) => void,
    dt: number,
  ): void {
    if (!jet || jet.flow < jet.plenty * 0.02 || dt <= 0) {
      this.#s = 0;
      return;
    }
    this.#s += dt;
    const { spout, mouth, size: big, more, scatterM } = jet;
    const much = LEAST + (1 - LEAST) * Math.min(1, jet.flow / jet.plenty);
    const [fx, fz] = [Math.sin(spout.yaw), -Math.cos(spout.yaw)];
    const far = jet.farM;
    const long = jet.flightS + jet.flightPerM * far;
    const g = this.#gravity;
    const end = { x: spout.x + fx * far, z: spout.z + fz * far };
    const drop = lies(end.x, end.z) - spout.y;
    const across = far / long;
    const up = drop / long + (g * long) / 2;
    /** Part of the way along it: where that is, and how fast it's going there. */
    const along = (t: number, wide: number): { at: Spot; dir: Spot } => {
      const s = t * long;
      const off = (Math.random() - 0.5) * 2 * wide * (0.1 + t);
      return {
        at: {
          x: spout.x + fx * across * s - fz * off,
          y: spout.y + up * s - (g * s * s) / 2 + (Math.random() - 0.5) * wide * (0.12 + t * 0.6),
          z: spout.z + fz * across * s + fx * off,
        },
        dir: { x: fx * across, y: up - g * s, z: fz * across },
      };
    };
    const reached = Math.min(1, this.#s / long);
    this.#each('crumbs', much * 95 * more * dt, () => {
      const { at, dir } = along(Math.random() * 0.35 * reached, scatterM);
      const size = (0.014 + Math.random() * 0.028) * big;
      puff({ at, n: 1, dir, spread: 0.35 * big, size, life: 0.62 });
    });
    // A big one throws whole lumps of it, that fly the full way over.
    if (big > 1.5)
      this.#each('lumps', much * 60 * dt, () => {
        const { at, dir } = along(Math.random() * 0.5 * reached, scatterM * 0.7);
        const size = 0.05 + 0.13 * Math.random() ** 2;
        puff({ at, n: 1, dir, spread: 0.8, size, life: 0.6 + 0.5 * Math.random() });
      });
    this.#each('plume', much * 80 * more * this.#much * dt, () => {
      // Thick where it leaves, and it opens out and thins on the way.
      const t = Math.random() ** 1.8 * reached;
      const { at, dir } = along(t, scatterM * 0.8);
      const slow = 0.32;
      puff({
        at,
        n: 1,
        dir: { x: dir.x * slow, y: dir.y * slow - 0.25, z: dir.z * slow },
        ...{
          spread: (0.18 + 0.35 * t) * big,
          size: (0.19 + 0.44 * t) * big,
          life: 0.34 + 0.45 * t,
        },
        ...{ mist: 1, alpha: (0.95 - 0.5 * t) * (0.6 + 0.4 * much), fluffy: true },
      });
    });
    if (reached >= 1)
      this.#each('cloud', much * 10 * more * this.#much * dt, () => {
        const [a, b] = [(Math.random() - 0.5) * 0.9 * big, (Math.random() - 0.5) * 0.9 * big];
        const [x, z] = [end.x + a, end.z + b];
        puff({
          at: { x, y: lies(x, z) + 0.12, z },
          ...{ n: 1, dir: { x: fx * 0.5, y: 0.45, z: fz * 0.5 }, spread: 0.3 * big },
          ...{
            size: 0.6 * big ** 0.8,
            life: 1.1,
            mist: 1,
            alpha: 0.42 * (0.4 + 0.6 * much),
            fluffy: true,
          },
        });
      });
    const [sin, cos] = [Math.sin(mouth.yaw), Math.cos(mouth.yaw)];
    /** Somewhere along its mouth, this far up and out in front of it. */
    const bite = (up: number, out: number): Spot => {
      const side = (Math.random() - 0.5) * mouth.w;
      return {
        x: mouth.x + cos * side + sin * out,
        y: mouth.y + up,
        z: mouth.z + sin * side - cos * out,
      };
    };
    // Crumbs jump at its mouth, low down where the auger bites.
    this.#each('mouth', much * 16 * more * dt, () => {
      const dir = { x: sin * 0.5, y: 0.9 * big ** 0.5, z: -cos * 0.5 };
      puff({
        at: bite(0.12 * big, 0),
        n: 1,
        dir,
        spread: 0.45 * big,
        size: 0.024 * big,
        life: 0.4,
      });
    });
    // And what stands higher than that breaks off and comes down on it.
    const { highM = 0 } = jet;
    if (highM > 0.15)
      this.#each('falls', much * 34 * Math.min(1, highM) * dt, () => {
        const at = bite(0.75 + highM * Math.random(), 0.1);
        const dir = { x: -sin * 0.7, y: 0.2, z: cos * 0.7 };
        puff({ at, n: 1, dir, spread: 0.5, size: 0.05 + 0.07 * Math.random(), life: 0.5 });
      });
  }

  #each(what: Kind, more: number, go: () => void): void {
    for (this.#owed[what] += more; this.#owed[what] >= 1; this.#owed[what]--) go();
  }
}
