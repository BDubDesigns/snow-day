import { parkedAt } from '../../src/core/drive';
import { letOut, townOf } from '../../src/core/roam';
import type { GameState } from '../../src/core/state';
import type { GameData } from '../../src/data';
import type { GameView } from '../../src/view/gameView';

/** Puts whoever's snowed in at a yard in its picture, with the barn doors open on whatever's in there. Nothing for anywhere else. */
export function withLeavers(house: string, at: GameData, state: GameState, view: GameView): void {
  if (!at.leavers.who.some((l) => l.house === house)) return;
  letOut(state, at, townOf(at));
  // Their paint shines in the same light as what they drive themselves, so there has to be one of those somewhere.
  state.motor = parkedAt(at, 'home');
  for (const l of state.town?.leavers ?? []) {
    l.is = 'running';
    l.waitS = l.who.look.is === 'camper' ? at.leavers.doorsS : 0;
  }
  // They're built one at a time.
  for (let i = 0; i < 6; i++) view.render(state, 0, false);
}
