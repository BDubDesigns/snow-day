import type { GameData } from '../data';
import { Bumps, crossroads, fallenDepth } from './ground';
import { hillAt, type Lane, lanesRound, NOWHERE, padsRound, sidewalksRound } from './town';

/** What's left on ground somebody has cleared (m). */
const SWEPT_M = 0.01;
/** How far past its middle a pile slopes off (m). */
const SIDE_M = 1.6;
/** How far past the edge of a pad the top of what came off it is, and how wide that is (m). */
export const HEAP = { offM: 1, wideM: 0.8 };

const smooth = (t: number): number => t * t * (3 - 2 * t);

/**
 * The snow all over town, in the town's own metres, as it lies where nobody can dig: roads driven flat, the
 * bank along each side, cleared sidewalks, and lawns. A yard's own snow carries straight on from it.
 */
export class TownSnow {
  readonly lanes: readonly Lane[];
  /** Every sidewalk and pad of concrete that's kept clear. */
  readonly swept: readonly { x: number; z: number; w: number; d: number }[];
  /** Which of those are tarred, from the first to the one after the last. */
  readonly tarred: readonly [number, number];
  readonly #town: GameData['town'];
  readonly #closed: GameData['town']['closed'];
  readonly #pads: GameData['town']['pads'];
  readonly #street: GameData['street'];
  readonly #swells: Bumps;

  constructor({ town, street }: GameData) {
    this.#street = street;
    this.#town = town;
    this.#closed = town.closed;
    this.#pads = town.pads.filter((p) => p.heapM > 0);
    this.#swells = new Bumps(town.seed);
    this.lanes = lanesRound(town, NOWHERE);
    const walks = sidewalksRound(town, NOWHERE);
    this.swept = [...walks, ...padsRound(town, NOWHERE)];
    this.tarred = [walks.length, walks.length + town.pads.filter((p) => p.tar).length];
  }

  /** How deep it lies at a spot, after a storm that left this much (m), and how much of a road that is (0 to 1). */
  at(snow: GameData['snow'], x: number, z: number): { deep: number; road: number; swept: boolean } {
    const swept = this.swept.some(
      (w) => Math.abs(x - w.x) < w.w / 2 + 0.01 && Math.abs(z - w.z) < w.d / 2 + 0.01,
    );
    const { road, bank } = crossroads(this.#street, this.lanes, this.#swells, x, z);
    if (swept) return { deep: SWEPT_M, road, swept };
    const lies = fallenDepth(snow, this.#swells, x, z) + Math.max(bank, this.#heap(x, z));
    const flat = this.#street.leftM * (1 - snow.packSquash);
    const open = lies + (flat - lies) * road;
    const pile = this.#pile(x, z) + hillAt(this.#town, x, z);
    return { deep: open + pile, road: pile > 0.05 ? 0 : road, swept };
  }

  /** What was pushed off a pad, along the edge of it (m). */
  #heap(x: number, z: number): number {
    let most = 0;
    for (const { heapM, ...p } of this.#pads) {
      const out = Math.hypot(
        Math.max(0, Math.abs(x - p.x) - p.w / 2),
        Math.max(0, Math.abs(z - p.z) - p.d / 2),
      );
      const { offM, wideM } = HEAP;
      const lumps = 1 + 0.4 * this.#swells.at(x * 0.7 + 5, z * 0.7);
      most = Math.max(most, heapM * lumps * Math.exp(-(((out - offM) / wideM) ** 2)));
    }
    return most;
  }

  /** How much higher it is there for the piles that shut a road off (m). */
  #pile(x: number, z: number): number {
    let most = 0;
    for (const p of this.#closed) {
      const out = Math.hypot((x - p.x) / (p.w / 2 + SIDE_M), (z - p.z) / (p.d / 2 + SIDE_M));
      if (out >= 1) continue;
      const lumps = 1 + 0.35 * this.#swells.at(x * 0.9, z * 0.9);
      most = Math.max(most, p.h * lumps * smooth(Math.min(1, (1 - out) * 1.9)));
    }
    return most;
  }
}
