import type { GameData } from '../data';
import { Bumps, crossroads, fallenDepth } from './ground';
import { type Lane, lanesRound, NOWHERE, padsRound, sidewalksRound } from './town';

/** What's left on ground somebody has cleared (m). */
const SWEPT_M = 0.01;

/**
 * The snow all over town, in the town's own metres, as it lies where nobody can dig: roads driven flat, the
 * bank along each side, cleared sidewalks, and lawns. A yard's own snow carries straight on from it.
 */
export class TownSnow {
  readonly lanes: readonly Lane[];
  /** Every sidewalk and pad of concrete that's kept clear. */
  readonly swept: readonly { x: number; z: number; w: number; d: number }[];
  readonly #street: GameData['street'];
  readonly #swells: Bumps;

  constructor({ town, street }: GameData) {
    this.#street = street;
    this.#swells = new Bumps(town.seed);
    this.lanes = lanesRound(town, NOWHERE);
    this.swept = [...sidewalksRound(town, NOWHERE), ...padsRound(town, NOWHERE)];
  }

  /** How deep it lies at a spot, after a storm that left this much (m), and how much of a road that is (0 to 1). */
  at(snow: GameData['snow'], x: number, z: number): { deep: number; road: number; swept: boolean } {
    const swept = this.swept.some(
      (w) => Math.abs(x - w.x) < w.w / 2 + 0.01 && Math.abs(z - w.z) < w.d / 2 + 0.01,
    );
    const { road, bank } = crossroads(this.#street, this.lanes, this.#swells, x, z);
    if (swept) return { deep: SWEPT_M, road, swept };
    const lies = fallenDepth(snow, this.#swells, x, z) + bank;
    const flat = this.#street.leftM * (1 - snow.packSquash);
    return { deep: lies + (flat - lies) * road, road, swept };
  }
}
