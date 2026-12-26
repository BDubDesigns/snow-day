import type { GameData } from '../data';
import type { GameState } from './state';

/** A pile the pusher got stuck in. It won't take another push until a shovel has made it lighter. */
export interface StuckPile {
  /** Its squares of snow, how deep the snow lay there before (m), and what was piled on top of that when it stuck (kg). */
  cells: readonly number[];
  overM: number;
  kg: number;
}

const weight = (state: GameState, cells: readonly number[], overM: number): number => {
  const { amount, cell, storm } = state.snow;
  let m = 0;
  for (const k of cells) m += Math.max(0, (amount[k] as number) - overM);
  return m * cell * cell * storm.kgPerM3;
};

/** Remembers the pile in front of a blade as one that's stuck. */
export function keepStuck(
  state: GameState,
  at: { x: number; z: number },
  yaw: number,
  w: number,
  far: number,
  highM: number,
  overM: number,
): void {
  const { snow } = state;
  const id = ++state.stuckPiles.made;
  const cells = snow.claim(at, yaw, w, far, highM, id);
  if (cells.length > 0)
    state.stuckPiles.list.set(id, { cells, overM, kg: weight(state, cells, overM) });
}

/** Whether a blade here is up against a pile that's stuck. */
export function atStuck(
  state: GameState,
  data: GameData,
  at: { x: number; z: number },
  yaw: number,
  w: number,
): boolean {
  const { touchM, touch } = data.tools.stuckPile;
  return state.stuckPiles.list.size > 0 && state.snow.claimed(at, yaw, w, touchM) > touch;
}

/** Lets go of the ones that have been dug down far enough to push again. */
export function stepStuck(state: GameState, data: GameData): void {
  const { list } = state.stuckPiles;
  if (list.size === 0 || state.ticks % 6 !== 0) return;
  for (const [id, { cells, overM, kg }] of list) {
    if (weight(state, cells, overM) > kg * data.tools.stuckPile.lightShare) continue;
    state.snow.unclaim(cells, id);
    list.delete(id);
    state.events.push({ type: 'unstuck' });
  }
}
