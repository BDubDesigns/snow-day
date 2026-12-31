import type { GameData } from '../data';
import { belt, type ToolId } from './belt';
import { dumps } from './player';
import type { GameState } from './state';

const NONE: readonly ToolId[] = [];

/**
 * The tools they could pick from right now, all at once: everything they carry. None while the button for it has
 * something else to do: tipping a load out, working the snowblower, putting the clipboard away or lifting a blade.
 */
export function picks(state: GameState, data: GameData, main: boolean): readonly ToolId[] {
  const p = state.player;
  if (state.motor?.on || p.board || p.act.kind === 'blow' || dumps(state, data, main)) return NONE;
  const all = belt(state);
  return all.length > 1 ? all : NONE;
}
