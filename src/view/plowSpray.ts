import { bladeAt, type Plow } from '../core/plow';
import type { Motor } from '../core/drive';
import type { GameData } from '../data';
import type { Burst } from './particles';

type Spot = { x: number; y: number; z: number };

/** Where a lump comes off a blade or lands beside it, and how fast it's going (m/s). All in the town's metres. */
export interface Throws {
  puff: (b: Burst) => void;
  /** A lump that tumbles down the bank. Where there are none of those, it's left out. */
  lump?: (at: Spot, go: Spot) => void;
  /** How deep the snow is at a spot (m). */
  lies: (x: number, z: number) => number;
}

type Kind = 'crumbs' | 'curl' | 'cloud' | 'lumps';

/** This much rolling off an end is as thick as it gets (m³ a second), and this fast (m/s). */
const PLENTY = 0.7;
const FAST_MPS = 8;

/**
 * What the snow throws up as it rolls off the end of a blade: crumbs and a curl of powder off the end of it, and a
 * cloud where it comes down that hangs over the bank behind them. The faster they go, the bigger.
 */
export class PlowSpray {
  readonly #data: GameData;
  readonly #much: number;
  /** What's still owed to the air, less than one of each. */
  readonly #owed: Record<Kind, number> = { crumbs: 0, curl: 0, cloud: 0, lumps: 0 };

  /** `much` is how thick the powder is on this machine. */
  constructor(data: GameData, much: number) {
    this.#data = data;
    this.#much = much;
  }

  /** `high` is how high the snow stands at each end of the blade (m). */
  update(plow: Plow, motor: Motor, high: readonly [number, number], to: Throws, dt: number): void {
    const speed = Math.hypot(motor.vx, motor.vz);
    if (dt <= 0 || speed < 0.6) return;
    const at = bladeAt(motor, plow);
    const half = this.#data.plow.blade.w / 2;
    const quick = Math.min(1, speed / FAST_MPS);
    for (const end of [0, 1] as const) {
      // What spills round the end it isn't angled to only slumps down onto the road.
      const throws = Math.sin(plow.angle) * (end ? 1 : -1) > -0.1;
      const much = Math.min(1, plow.off[end] / PLENTY) * (throws ? 1 : 0.25);
      if (much < 0.02) continue;
      const side = end ? 1 : -1;
      const [rx, rz] = [Math.cos(at.yaw) * side, Math.sin(at.yaw) * side];
      const [fx, fz] = [Math.sin(at.yaw), -Math.cos(at.yaw)];
      const top = Math.max(0.2, high[end]);
      /** Off the end of the blade, this far up what's on it. */
      const edge = (up: number): Spot => {
        const [out, on] = [half - 0.1 + Math.random() * 0.3, 0.1 + Math.random() * 0.45];
        return { x: at.x + rx * out + fx * on, y: up, z: at.z + rz * out + fz * on };
      };
      const goes = (out: number, along: number, up: number): Spot => ({
        x: rx * out + motor.vx * along,
        y: up,
        z: rz * out + motor.vz * along,
      });
      this.#each('crumbs', much * (30 + 60 * quick) * dt, () => {
        const go = goes(0.8 + speed * 0.28, 0.5, 0.8 + speed * 0.16);
        const size = 0.03 + Math.random() * 0.04;
        to.puff({
          ...{ at: edge(top * (0.4 + Math.random() * 0.6)), n: 1, dir: go },
          ...{ spread: 0.4 + speed * 0.06, size, life: 0.6 },
        });
      });
      this.#each('curl', much * (9 + 13 * quick) * this.#much * dt, () => {
        to.puff({
          at: edge(top * (0.5 + Math.random() * 0.5)),
          ...{ n: 1, dir: goes(1 + speed * 0.42, 0.6, 0.7 + speed * 0.14) },
          ...{ spread: 0.3 + speed * 0.05, size: 0.4 + speed * 0.045, life: 0.9 },
          ...{ mist: 1, alpha: 0.5 + 0.35 * quick, fluffy: true },
        });
      });
      // It comes down on the bank, and that's where most of it goes up.
      this.#each('cloud', much * (10 + 16 * quick) * this.#much * dt, () => {
        const out = Math.max(half, plow.lands[end] - 0.2 + Math.random() * 0.5);
        const back = Math.random() * 0.5;
        const [x, z] = [at.x + rx * out - fx * back, at.z + rz * out - fz * back];
        const size = 0.75 + speed * 0.12;
        to.puff({
          at: { x, y: to.lies(x, z) + size * 0.3, z },
          ...{ n: 1, dir: goes(0.5 + speed * 0.12, 0.3, 1 + speed * 0.24) },
          ...{ spread: 0.35 + speed * 0.07, size, life: 1.2 + 0.9 * quick },
          ...{ mist: 1, alpha: 0.42 + 0.36 * quick, fluffy: true },
        });
      });
      if (to.lump)
        this.#each('lumps', much * (9 + 16 * quick) * dt, () => {
          const go = goes(0.7 + speed * 0.2 + Math.random() * 0.6, 0.4, 0.5 + Math.random());
          to.lump?.(edge(top * (0.6 + Math.random() * 0.4)), go);
        });
    }
  }

  #each(what: Kind, more: number, go: () => void): void {
    for (this.#owed[what] += more; this.#owed[what] >= 1; this.#owed[what]--) go();
  }
}
