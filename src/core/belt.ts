import type { ToolId } from '../data';
import type { GameState } from './state';

export type { ToolId } from '../data';

export function inHand(state: GameState): ToolId {
  const p = state.player;
  return p.brush ? 'brush' : p.salting ? 'salt' : (p.shovel ?? 'hands');
}

/** What they carry, in the order switching goes through it. Bare hands are for snowballs. */
export function belt(state: GameState): ToolId[] {
  const carried = state.shovels.filter((s) => s.held).map((s) => s.id);
  const others = (['salt', 'hands', 'brush'] as const).filter((t) => state.tools.includes(t));
  return [...carried, ...others];
}

/** The tool that switching would put in their hands, going on or going back. The same one, if it's all they have. */
export function nextTool(state: GameState, way: 1 | -1 = 1): ToolId {
  const all = belt(state);
  const at = all.indexOf(inHand(state));
  return all[(at + way + all.length) % all.length] as ToolId;
}
