import type { GameData } from '../data';
import { Bumps, crossroads, fallenDepth, plowed } from './ground';
import { RoadSnow } from './roadSnow';
import { hillAt, type Lane, lanesRound, NOWHERE, padsRound, sidewalksRound } from './town';

/** What's left on ground somebody has cleared (m). */
const SWEPT_M = 0.01;
/** How far past its middle a pile slopes off (m). */
const SIDE_M = 1.6;
/** How far past the edge of a pad the top of what came off it is, and how wide that is (m). */
export const HEAP = { offM: 1, wideM: 0.8 };

/**
 * Which roads nobody has plowed since it snowed: none, all of them, or only the loop that the town never does. That's
 * shut off by a pile, till somebody's been through it. From then on it's `open`, and only needs plowing.
 */
export type Unplowed = boolean | 'loop' | 'open';

/** With less than this on it, a road drives as if it's been plowed (m). */
const CLEAR_M = 0.05;
/** Nothing further off than this changes how the snow lies at a spot (m). */
const FAR_M = 6;

const smooth = (t: number): number => t * t * (3 - 2 * t);

/**
 * The snow all over town, in the town's own metres, as it lies where nobody can dig: roads driven flat, the
 * bank along each side, cleared sidewalks, and lawns. A yard's own snow carries straight on from it.
 */
export class TownSnow {
  readonly lanes: readonly Lane[];
  /** The ones under the snow, that no plow has been along all winter. */
  readonly buried: readonly Lane[];
  /** Every sidewalk and pad of concrete that's kept clear. */
  readonly swept: readonly { x: number; z: number; w: number; d: number }[];
  /** Which of those are tarred, from the first to the one after the last. */
  readonly tarred: readonly [number, number];
  readonly #town: GameData['town'];
  readonly #closed: GameData['town']['closed'];
  readonly #pads: GameData['town']['pads'];
  readonly #street: GameData['street'];
  readonly #swells: Bumps;
  readonly #unplowed: Unplowed;
  /** The roads, if there's snow lying on any of them for somebody to plow. */
  readonly roads: RoadSnow | null;
  /** How deep it lies where a yard has snow of its own, or null anywhere else. */
  yards: (x: number, z: number) => number | null = () => null;
  /** Last night's snow, for what's kept of it. */
  #snow: GameData['snow'];

  /** Where it's `unplowed`, the banks are still there from the last time. */
  constructor({ town, street, snow, plow }: GameData, unplowed: Unplowed = false) {
    this.#unplowed = unplowed;
    this.#snow = snow;
    this.#street = street;
    this.#town = town;
    this.#closed = town.closed.filter((p) => !p.gives || unplowed !== 'open');
    this.#pads = town.pads.filter((p) => p.heapM > 0);
    this.#swells = new Bumps(town.seed);
    this.lanes = lanesRound(town, NOWHERE);
    this.buried = lanesRound(town, NOWHERE, true);
    const walks = sidewalksRound(town, NOWHERE);
    this.swept = [...walks, ...padsRound(town, NOWHERE)];
    this.tarred = [walks.length, walks.length + town.pads.filter((p) => p.tar).length];
    this.roads = unplowed
      ? new RoadSnow(
          plow,
          (x, z) => this.#lies(this.#snow, x, z).deep,
          (x, z, sizeM) => {
            const lanes = this.lanes.filter((l) => {
              const [along, off] = l.alongX ? [x, z - l.at] : [z, x - l.at];
              const reach = l.halfM + FAR_M;
              return (
                along + sizeM > l.from - reach &&
                along < l.to + reach &&
                off + sizeM > -reach &&
                off < reach
              );
            });
            const swept = this.swept.filter(
              (w) =>
                x + sizeM > w.x - w.w / 2 - 1 &&
                x < w.x + w.w / 2 + 1 &&
                z + sizeM > w.z - w.d / 2 - 1 &&
                z < w.z + w.d / 2 + 1,
            );
            return (px, pz) => this.#lies(this.#snow, px, pz, lanes, swept).deep;
          },
        )
      : null;
  }

  /** There's a pile in somebody's way that they could plow through. */
  get shut(): boolean {
    return this.roads !== null && this.#closed.some((p) => p.gives);
  }

  /** It's morning again after this storm, and nobody has plowed. */
  dawn(snow: GameData['snow']): void {
    this.#snow = snow;
    this.roads?.clear();
  }

  /** How deep it lies at a spot, after a storm that left this much (m), and how much of a road that is (0 to 1). */
  at(snow: GameData['snow'], x: number, z: number): { deep: number; road: number; swept: boolean } {
    const lies = this.#lies(snow, x, z);
    if (!this.roads) return lies;
    const deep = this.roads.heightAt(x, z) ?? lies.deep;
    // A road's only any use once it's been cleared, in somebody's yard or out of it.
    const clear = (over: number): number =>
      1 - Math.min(1, Math.max(0, (this.yards(x, z) ?? deep) - over) / CLEAR_M);
    let under = 0;
    for (const l of this.buried) {
      const [along, off] = l.alongX ? [x, z - l.at] : [z, x - l.at];
      const past = Math.hypot(Math.max(0, l.from - along, along - l.to), off) - l.halfM;
      under = Math.max(under, plowed(this.#street, past).road);
    }
    const all = this.#unplowed === true;
    const road = lies.road * clear(all ? 0 : this.#flat(snow));
    return { deep, road: Math.max(road, under * clear(0)), swept: lies.swept && deep < CLEAR_M };
  }

  /** The same as it fell, before anybody's plow. */
  #lies(
    snow: GameData['snow'],
    x: number,
    z: number,
    lanes = this.lanes,
    pads = this.swept,
  ): { deep: number; road: number; swept: boolean } {
    const swept = pads.some(
      (w) => Math.abs(x - w.x) < w.w / 2 + 0.01 && Math.abs(z - w.z) < w.d / 2 + 0.01,
    );
    const { road, bank } = crossroads(this.#street, lanes, this.#swells, x, z);
    if (swept) return { deep: SWEPT_M, road, swept };
    const lies = fallenDepth(snow, this.#swells, x, z) + Math.max(bank, this.#heap(x, z));
    // With nobody round to plow it, what's on the road is as deep as it is anywhere else.
    const open = this.#unplowed === true ? lies : lies + (this.#flat(snow) - lies) * road;
    const pile = this.#pile(x, z) + hillAt(this.#town, x, z);
    return { deep: open + pile, road: pile > 0.05 ? 0 : road, swept };
  }

  /** What's left on a road that's been plowed, and driven flat since (m). */
  #flat({ packSquash }: GameData['snow']): number {
    return this.#street.leftM * (1 - packSquash);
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
