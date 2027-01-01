import type { Box, GameData, Steps, Yard } from '../data';
import type { Lane } from './town';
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
  const { road, bank } = plowed(street, Math.abs(z - street.z) - street.halfM);
  const { apron } = yard;
  const beside = apron && z < street.z ? (Math.abs(x - apron.x) - apron.w / 2) / GAP_EDGE_M : 1;
  const gap = Math.min(1, Math.max(0, beside));
  return { road, bank: bank * ragged(bumps, x, z) * gap };
}

/** The same this far past the edge of any road, before the bank is made ragged. */
export function plowed({ shoulderM, bank }: GameData['street'], pastM: number) {
  return {
    road: 1 - Math.min(1, Math.max(0, pastM) / shoulderM),
    bank: bank.extraM * Math.exp(-(((pastM - bank.offM) / bank.wideM) ** 2)),
  };
}

export const ragged = (bumps: Bumps, x: number, z: number): number => 0.8 + 0.4 * bumps.at(x, z);

/**
 * The same again for the rest of the town's streets. Where two cross, the plough went through both ways,
 * so neither has a bank over the other.
 */
export function crossroads(
  street: GameData['street'],
  lanes: readonly Lane[],
  bumps: Bumps,
  x: number,
  z: number,
): { road: number; bank: number } {
  const near = lanes.map(({ alongX, at, from, to, halfM, round }) => {
    const [along, off] = alongX ? [x, z - at] : [z, x - at];
    // It turns the corner at the end, the same as down the side.
    let pastM = Math.hypot(Math.max(0, from - along, along - to), off) - halfM;
    let heap = 0;
    for (const r of round) {
      if (off * r.side <= 0) continue;
      // It swung out for whatever was in the way, and back in again.
      const t = Math.min(
        1,
        Math.max(0, (Math.min(along - r.from, r.to - along) + SWING_M) / SWING_M),
      );
      const over = t * t * (3 - 2 * t);
      pastM += r.roundM * over;
      heap += r.heapM * over;
    }
    const clear = Math.min(1, Math.max(0, (pastM - street.shoulderM) / GAP_EDGE_M));
    const { road, bank } = plowed(street, pastM);
    return { road, bank: bank * (1 + heap / street.bank.extraM), clear };
  });
  let [road, bank] = [0, 0];
  near.forEach((one, i) => {
    road = Math.max(road, one.road);
    const open = near.reduce((least, o, j) => (i === j ? least : Math.min(least, o.clear)), 1);
    bank = Math.max(bank, one.bank * open);
  });
  return { road, bank: bank * ragged(bumps, x, z) };
}

/** How far to each side of a gap the plough's bank takes to reach its full height (m). */
const GAP_EDGE_M = 0.7;
/** How far along the road the plough takes to go round something (m). */
const SWING_M = 1.6;

/** The fences a yard has. */
export function fencesOf({ boxes: b }: Yard): Box[] {
  return [b.fenceWest, b.fenceEast, b.fenceSouthWest, b.fenceSouth, b.fenceSouthEast].filter(
    (f) => f !== undefined,
  );
}

/** The part of a yard's front walk that's paved: every leg of it from the street, then any steps. */
export function walkLegs(yard: Yard): Yard['legs'] {
  const { path, legs, steps } = yard;
  const flight = steps
    ? [{ x: steps.x, z: steps.z - deepOf(steps) / 2, w: steps.w, d: deepOf(steps) }]
    : [];
  return [path, ...legs, ...flight];
}

/** The raised floors they can walk on, a porch with steps up to it included. There's a roof over every one. */
export function decksOf({ decks, boxes: { porch } }: Yard): Box[] {
  return porch?.open ? [...decks, porch] : decks;
}

/** How far a porch's railing stands in from its edges, and its first post from the side of the steps (m). */
export const RAIL_IN_M = 0.12;

/** The railing along the front of an open porch, one piece either side of the steps, from post to post. */
export function porchRails({ boxes: { porch }, steps }: Yard): Box[] {
  if (!porch?.open || !steps) return [];
  const z = porch.z + porch.d / 2 - RAIL_IN_M;
  return [-1, 1].map((s) => {
    const [from, to] = [
      steps.x + s * (steps.w / 2 + RAIL_IN_M),
      porch.x + s * (porch.w / 2 - RAIL_IN_M),
    ];
    return { x: (from + to) / 2, z, w: Math.abs(to - from), d: 0.1, h: porch.h + 0.9 };
  });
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
