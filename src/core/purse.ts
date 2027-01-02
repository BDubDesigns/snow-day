import type { Fuel, GameData, ToyId } from '../data';
import type { GameState } from './state';

// What costs money while it's used: ice melt as it's shaken out, and gas as it burns. It comes out of what they've saved, a
// whole dollar at a time, right when it's used, so they can watch it go and stop. Each dollar is paid just before what it
// buys gets used, like a parking meter, so nobody ever owes anything. Firecrackers are bought ahead, and one goes with
// every throw. One more thing that burns money is one more `Fuel`, what it costs in data/career.ts, and a call to `burn`.

/** What they can spend, and what they've paid for already. There isn't one where nothing costs: in Arcade, or with a friend. */
export interface Purse {
  /** Whole dollars. */
  money: number;
  /** What's been paid for and not used up yet, in dollars, and hardly ever whole ones. */
  credit: Readonly<Record<Fuel, number>>;
  /** How many of each toy are in their pockets. */
  stash: Readonly<Partial<Record<ToyId, number>>>;
}

/** Whether there's any more of it to be had: paid for already, or there's another dollar. */
export const canBurn = ({ purse }: Pick<GameState, 'purse'>, what: Fuel): boolean =>
  !purse || purse.credit[what] > 0 || purse.money >= 1;

/** How much a dollar buys: pounds of ice melt, or seconds of gas. */
export const perDollar = ({ career }: GameData, what: Fuel): number =>
  what === 'melt' ? career.ice.lbPerDollar : 60 / career.gasPerMin;

/**
 * Uses some up: this many pounds, or seconds. Returns false, and says so, if they've nothing left to pay for it with. Then
 * none of it's used.
 */
export function burn(state: GameState, data: GameData, what: Fuel, much: number): boolean {
  const { purse } = state;
  if (!purse) return true;
  const costs = much / perDollar(data, what);
  let has = purse.credit[what];
  let { money } = purse;
  while (has < costs && money >= 1) {
    money--;
    has++;
    state.events.push({ type: 'spent', what, left: money });
  }
  const enough = has >= costs;
  state.purse = { ...purse, money, credit: { ...purse.credit, [what]: Math.max(0, has - costs) } };
  if (!enough) state.events.push({ type: 'broke', what });
  return enough;
}

/** How many of a toy they've left. Nobody counts where there's no purse. */
export const leftOf = ({ purse }: Pick<GameState, 'purse'>, toy: ToyId): number =>
  purse ? (purse.stash[toy] ?? 0) : Infinity;

/** One of them's gone. */
export function useUp(state: GameState, toy: ToyId): void {
  const { purse } = state;
  if (!purse) return;
  const left = Math.max(0, leftOf(state, toy) - 1);
  state.purse = { ...purse, stash: { ...purse.stash, [toy]: left } };
}
