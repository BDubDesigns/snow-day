import type { GameData } from '../data';
import { Rng } from './rng';

/** Smooth, repeatable bumps: the same seed and spot always give the same height. */
export class Bumps {
  readonly #table = new Float32Array(256);

  constructor(seed: string) {
    const rng = new Rng(seed);
    for (let i = 0; i < 256; i++) this.#table[i] = rng.next() * 2 - 1;
  }

  #corner(ix: number, iz: number): number {
    const h = Math.imul(ix, 0x1f1f1f1f) ^ Math.imul(iz, 0x5bd1e995);
    return this.#table[(h ^ (h >>> 13) ^ (h >>> 21)) & 255] as number;
  }

  /** One layer of bumps, about -1 to 1. */
  at(x: number, z: number): number {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const a = this.#corner(ix, iz);
    const b = this.#corner(ix + 1, iz);
    const c = this.#corner(ix, iz + 1);
    const d = this.#corner(ix + 1, iz + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  /** Big swells with smaller ones on top, about -1 to 1. */
  rolling(x: number, z: number): number {
    return (this.at(x, z) + this.at(x * 2.3 + 17, z * 2.3 - 9) * 0.4) / 1.4;
  }
}

/** How deep the snow fell at a spot, before any wind or walls (m). */
export function fallenDepth(
  { depthM, varyM, varyPerM }: Pick<GameData['snow'], 'depthM' | 'varyM' | 'varyPerM'>,
  bumps: Bumps,
  x: number,
  z: number,
): number {
  return depthM + varyM * bumps.rolling(x * varyPerM, z * varyPerM);
}
