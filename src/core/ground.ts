import type { Box, GameData, Steps, Yard } from '../data';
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

/**
 * The road along the front: how far onto it a spot is (0 to 1), and how much more snow the plough
 * threw up there (m). It left a gap for a driveway that's been opened up.
 */
export function roadside(
  { street, yard }: Pick<GameData, 'street' | 'yard'>,
  bumps: Bumps,
  x: number,
  z: number,
): { road: number; bank: number } {
  const { halfM, shoulderM } = street;
  const { outM, wideM, extraM } = street.bank;
  const off = Math.abs(z - street.z);
  const road = 1 - Math.min(1, Math.max(0, off - halfM) / shoulderM);
  const { apron } = yard;
  const beside = apron && z < street.z ? (Math.abs(x - apron.x) - apron.w / 2) / GAP_EDGE_M : 1;
  const gap = Math.min(1, Math.max(0, beside));
  const ragged = 0.8 + 0.4 * bumps.at(x, z);
  return { road, bank: extraM * Math.exp(-(((off - outM) / wideM) ** 2)) * ragged * gap };
}

/** How far to each side of a gap the plough's bank takes to reach its full height (m). */
const GAP_EDGE_M = 0.7;

/** The fences a yard has. */
export function fencesOf({ boxes: b }: Yard): Box[] {
  return [b.fenceWest, b.fenceEast, b.fenceSouthWest, b.fenceSouth, b.fenceSouthEast].filter(
    (f) => f !== undefined,
  );
}

/** The part of a yard's front walk that's paved: every leg of it from the street, then any steps. */
export function walkLegs(yard: Yard): { x: number; z: number; w: number; d: number }[] {
  const { path, legs, steps } = yard;
  const flight = steps
    ? [{ x: steps.x, z: steps.z - deepOf(steps) / 2, w: steps.w, d: deepOf(steps) }]
    : [];
  return [path, ...legs, ...flight];
}

/** How far a flight of steps runs, landing and all (m). */
export const deepOf = (s: Steps): number => s.treadM * (s.rises - 1) + s.topM;

/**
 * How high the steps are at a spot, 0 off them. `inM` pulls their edges in a little, so snow drawn over
 * an edge starts from inside the stone.
 */
export function stepAt(s: Steps, x: number, z: number, inM = 0): number {
  const on = s.z - z - inM;
  if (Math.abs(x - s.x) > s.w / 2 - inM + 1e-6 || on < -1e-6 || on > deepOf(s)) return 0;
  return Math.min(s.rises, Math.floor(on / s.treadM + 1e-6) + 1) * s.riseM;
}
