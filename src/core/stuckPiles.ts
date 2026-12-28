import type { GameData } from '../data';
import type { GameState } from './state';

/** A pile the pusher got stuck in. It won't take another push until a shovel has made it lighter. */
export interface StuckPile {
  /** Its squares of snow, how deep the snow lay there before (m), and what was piled on top of that when it stuck (kg). */
  cells: readonly number[];
  overM: number;
  /** What it weighed when it stuck, all of it, even once a bit has been let go. */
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

/**
 * Lets go of what's in front of a blade if that's a light bit of a stuck pile, cut off from the rest of
 * it. The rest stays stuck. The edge of a heavy one counts as heavy as all of it, however little of it the
 * blade is up against, so nobody works it along a corner at a time.
 */
export function freeLight(
  state: GameState,
  data: GameData,
  at: { x: number; z: number },
  yaw: number,
  w: number,
): void {
  const { list } = state.stuckPiles;
  const { lightShare, cutShare, frontM, apartM } = data.tools.stuckPile;
  for (const [id, pile] of list) {
    const { cells, overM, kg } = pile;
    const { piece, all, whole } = state.snow.pieceAhead(
      at,
      yaw,
      w,
      frontM,
      overM + apartM,
      id,
      cells,
    );
    const light =
      weight(state, piece, overM) <= kg * lightShare ||
      (!whole && weight(state, all, 0) <= state.snow.storm.stickKg * cutShare);
    if (!all.length || !light) continue;
    state.snow.unclaim(all, id);
    const gone = new Set(all);
    pile.cells = cells.filter((k) => !gone.has(k));
    if (!pile.cells.length) {
      list.delete(id);
      state.events.push({ type: 'unstuck' });
    }
  }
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
