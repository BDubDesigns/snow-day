import type { GameData } from '../data';
import { Bumps, crossroads, fallenDepth, plowed } from './ground';
import { RoadSnow } from './roadSnow';
import { FACES, hillAt, type Lane, lanesRound, NOWHERE, padsRound, sidewalksRound } from './town';

/** What's left on ground somebody has cleared (m). */
const SWEPT_M = 0.01;
/** How far past its middle a pile slopes off (m). */
const SIDE_M = 1.6;
/** The same for a long drift: down its sides, up the end they come to it from, and down the far end. */
const DRIFT = { sideM: 4.5, nearM: 2.6, farM: 9 };
/** How far past the edge of a pad the top of what came off it is, and how wide that is (m). */
export const HEAP = { offM: 1, wideM: 0.8 };

/**
 * Which roads nobody has plowed since it snowed: none, all of them, or only the loop that the town never does. That's
 * shut off by a drift, till somebody's been through it. From then on it's `open`, and only needs plowing, and `done` once it's had that. With `+sides`
 * the side streets are still to do as well.
 */
export type Unplowed = boolean | 'loop' | 'open' | 'done' | 'loop+sides' | 'open+sides';

/** Which that is, for somebody out on this road, or on none. */
export const unplowedFor = (opened: boolean, route?: string): Unplowed =>
  `${opened ? 'open' : 'loop'}${route === 'sides' ? '+sides' : ''}`;

/**
 * Whether a job can be done on the roads as they've been since this morning. `plowed` is with the loop done already today,
 * which is all that a house in there asks for.
 */
export function suits(now: Unplowed, wants: Unplowed, plowed: boolean): boolean {
  if (now === wants || now === `${String(wants)}+sides`) return true;
  return wants === 'done' && plowed && (now === 'open' || now === 'open+sides');
}

/** The drift is still there. */
export const shutBy = (unplowed: Unplowed): boolean =>
  !(['open', 'done', 'open+sides'] as Unplowed[]).includes(unplowed);

/** How deep it is at a spot (m), how much of a road that is (0 to 1), and whether somebody keeps it clear. */
export interface Lies {
  deep: number;
  road: number;
  swept: boolean;
}

/** How far out from the middle of a pile there's any of it (m). */
export const pileReach = ({
  w,
  d,
  gives,
}: Pick<GameData['town']['closed'][number], 'w' | 'd' | 'gives'>): { x: number; z: number } => {
  const side = gives ? DRIFT.sideM : SIDE_M;
  return { x: w / 2 + side, z: d / 2 + side };
};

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

  /** The drift's still there, whether or not anybody could get through it. */
  readonly drifted: boolean;

  /** Where it's `unplowed`, the banks are still there from the last time. */
  constructor({ town, street, snow, plow }: GameData, unplowed: Unplowed = false) {
    this.#unplowed = unplowed;
    this.#snow = snow;
    this.#street = street;
    this.#town = town;
    this.#closed = town.closed.filter((p) => !p.gives || shutBy(unplowed));
    this.drifted = this.#closed.some((p) => p.gives);
    this.#pads = town.pads.filter((p) => p.heapM > 0);
    this.#swells = new Bumps(town.seed);
    const sides = unplowed === 'loop+sides' || unplowed === 'open+sides';
    const under = (s: (typeof town.streets)[number]): boolean =>
      (s.snowed && unplowed !== 'done') || (sides && s.hired);
    this.lanes = lanesRound(town, NOWHERE, false, under);
    this.buried = lanesRound(town, NOWHERE, true, under);
    const walks = sidewalksRound(town, NOWHERE);
    const pads = padsRound(town, NOWHERE, unplowed === 'done');
    this.swept = [...walks, ...pads];
    this.tarred = [walks.length, walks.length + town.pads.filter((p) => p.tar).length];
    this.roads =
      unplowed && unplowed !== 'done'
        ? new RoadSnow(
            plow,
            (x, z) => this.#lies(this.#snow, x, z).deep,
            (x, z, sizeM) => {
              const lies = this.within(x, z, sizeM);
              return (px, pz) => lies(this.#snow, px, pz).deep;
            },
          )
        : null;
  }

  /** How it fell anywhere in one square of the town, from its corner, which is a good deal quicker to ask over and over. */
  within(
    x: number,
    z: number,
    sizeM: number,
  ): (snow: GameData['snow'], x: number, z: number) => Lies {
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
    return (snow, px, pz) => this.#lies(snow, px, pz, lanes, swept);
  }

  /** There's a drift in somebody's way that they could get through. */
  get shut(): boolean {
    return this.roads !== null && this.drifted;
  }

  /** It's morning again after this storm, and nobody has plowed. */
  dawn(snow: GameData['snow']): void {
    this.#snow = snow;
    this.roads?.clear();
  }

  /** How deep it lies at a spot, after a storm that left this much (m), and how much of a road that is (0 to 1). */
  at(snow: GameData['snow'], x: number, z: number): Lies {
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
  #lies(snow: GameData['snow'], x: number, z: number, lanes = this.lanes, pads = this.swept): Lies {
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
      if (p.gives) {
        most = Math.max(most, this.#drift(p, x, z));
        continue;
      }
      const out = Math.hypot((x - p.x) / (p.w / 2 + SIDE_M), (z - p.z) / (p.d / 2 + SIDE_M));
      if (out >= 1) continue;
      const lumps = 1 + 0.35 * this.#swells.at(x * 0.9, z * 0.9);
      most = Math.max(most, p.h * lumps * smooth(Math.min(1, (1 - out) * 1.9)));
    }
    return most;
  }

  /** A long drift: steep where the plough left it, and blown into waves behind that, with long tails down its sides (m). */
  #drift(
    { x: midX, z: midZ, w, d, h, faces }: GameData['town']['closed'][number],
    x: number,
    z: number,
  ): number {
    const { x: fx, z: fz } = FACES[faces];
    // How far in it is from the end they come to it from, and how far off its middle.
    const [dx, dz] = [x - midX, z - midZ];
    const long = fx ? w : d;
    const wide = fx ? d : w;
    const from = dx * fx + dz * fz + long / 2;
    const aside = fx ? dz : dx;
    const off = Math.abs(aside);
    const { sideM, nearM, farM } = DRIFT;
    const ramp = (v: number): number => smooth(Math.min(1, Math.max(0, v)));
    // It wanders a bit from side to side, so it isn't the shape of a box.
    const edge = 1.1 * this.#swells.at(from * 0.16 + 9, aside > 0 ? 3 : 7);
    const high =
      ramp((from + 0.6) / nearM) *
      ramp((long + sideM - from) / farM) *
      ramp((wide / 2 + sideM + edge - off) / sideM);
    if (high <= 0) return 0;
    const waves = this.#swells.at(x * 0.11, z * 0.2 + 4);
    const lumps = this.#swells.at(x * 0.9, z * 0.9);
    return h * high * (0.86 + 0.26 * waves + 0.07 * lumps);
  }
}
