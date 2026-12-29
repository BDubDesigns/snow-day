import type { Player } from '../core/state';
import type { GameData } from '../data';
import type { Burst } from './particles';

type Spot = { x: number; y: number; z: number };
type Kind = 'crumbs' | 'plume' | 'cloud' | 'mouth';

/** This much coming out is as thick as it gets (m³ a second). */
const PLENTY = 0.07;
/** However little it's eating, this much of the plume is there. */
const LEAST = 0.22;

/**
 * What a snowblower throws: a jet of crumbs and powder out of the chute, all along the way to where the rules bring
 * it down, a haze over where it lands, and a little kicked up round the mouth.
 */
export class BlowerPlume {
  readonly #data: GameData;
  readonly #much: number;
  readonly #owed: Record<Kind, number> = { crumbs: 0, plume: 0, cloud: 0, mouth: 0 };
  /** How long it's been coming out, so it takes its time to reach the far end (s). */
  #s = 0;

  /** `much` is how thick the powder is on this machine. */
  constructor(data: GameData, much: number) {
    this.#data = data;
    this.#much = much;
  }

  /** `spout` is where it leaves the chute, and `lies` how high the snow stands at a spot (m). */
  update(
    { blow, act, digAt }: Player,
    spout: Spot & { yaw: number },
    lies: (x: number, z: number) => number,
    puff: (b: Burst) => void,
    dt: number,
  ): void {
    const out = this.#data.tools.shovels.blower.blow?.out;
    if (!out || act.kind !== 'blow' || blow.flow < 0.0015 || dt <= 0) {
      this.#s = 0;
      return;
    }
    this.#s += dt;
    const much = LEAST + (1 - LEAST) * Math.min(1, blow.flow / PLENTY);
    const [fx, fz] = [Math.sin(spout.yaw), -Math.cos(spout.yaw)];
    const far = blow.farM;
    const long = out.flightS + out.flightPerM * far;
    const g = this.#data.throwing.gravity;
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
    this.#each('crumbs', much * 95 * dt, () => {
      const { at, dir } = along(Math.random() * 0.35 * reached, out.scatterM);
      const size = 0.014 + Math.random() * 0.028;
      puff({ at, n: 1, dir, spread: 0.35, size, life: 0.62 });
    });
    this.#each('plume', much * 80 * this.#much * dt, () => {
      // Thick where it leaves, and it opens out and thins on the way.
      const t = Math.random() ** 1.8 * reached;
      const { at, dir } = along(t, out.scatterM * 0.8);
      const slow = 0.32;
      puff({
        at,
        n: 1,
        dir: { x: dir.x * slow, y: dir.y * slow - 0.25, z: dir.z * slow },
        ...{ spread: 0.18 + 0.35 * t, size: 0.19 + 0.44 * t, life: 0.34 + 0.45 * t },
        ...{ mist: 1, alpha: (0.95 - 0.5 * t) * (0.6 + 0.4 * much), fluffy: true },
      });
    });
    if (reached >= 1)
      this.#each('cloud', much * 10 * this.#much * dt, () => {
        const [a, b] = [(Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9];
        const [x, z] = [end.x + a, end.z + b];
        puff({
          at: { x, y: lies(x, z) + 0.12, z },
          ...{ n: 1, dir: { x: fx * 0.5, y: 0.45, z: fz * 0.5 }, spread: 0.3 },
          ...{ size: 0.6, life: 1.1, mist: 1, alpha: 0.42 * (0.4 + 0.6 * much), fluffy: true },
        });
      });
    // Crumbs jump at its mouth, low down where the auger bites.
    this.#each('mouth', much * 16 * dt, () => {
      const { bladeW } = this.#data.tools.shovels.blower;
      const side = (Math.random() - 0.5) * bladeW;
      const [sin, cos] = [Math.sin(blow.yaw), Math.cos(blow.yaw)];
      const at = { x: digAt.x + cos * side, y: digAt.y + 0.12, z: digAt.z + sin * side };
      const dir = { x: sin * 0.5, y: 0.9, z: -cos * 0.5 };
      puff({ at, n: 1, dir, spread: 0.45, size: 0.024, life: 0.4 });
    });
  }

  #each(what: Kind, more: number, go: () => void): void {
    for (this.#owed[what] += more; this.#owed[what] >= 1; this.#owed[what]--) go();
  }
}
