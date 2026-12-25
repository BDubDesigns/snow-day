import type { ShovelId } from '../data';
import type { GameState } from './state';

/** Anything they can have in hand. */
export type ToolId = ShovelId | 'salt' | 'brush' | 'hands';

export function inHand(state: GameState): ToolId {
  const p = state.player;
  return p.brush ? 'brush' : p.salting ? 'salt' : (p.shovel ?? 'hands');
}

/** What they carry, in the order switching goes through it. Bare hands count once a shovel's been left somewhere. */
export function belt(state: GameState): ToolId[] {
  const carried = state.shovels.filter((s) => s.held).map((s) => s.id);
  const all = carried.length > 0 && carried.length === state.shovels.length;
  const salt = state.snow.icy ? (['salt'] as const) : [];
  return [...carried, ...salt, 'brush', ...(all ? [] : (['hands'] as const))];
}

/** The tool that switching would put in their hands, going on or going back. */
export function nextTool(state: GameState, way: 1 | -1 = 1): ToolId {
  const all = belt(state);
  const at = all.indexOf(inHand(state));
  return all[(at + way + all.length) % all.length] as ToolId;
}
