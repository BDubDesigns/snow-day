import type { ToolId, ToyId } from '../data';
import type { GameState } from './state';

export type { ToolId } from '../data';

// One that isn't in here won't compile.
const TOYS: Record<ToyId, true> = { firecracker: true };
export const toyIds = Object.keys(TOYS) as ToyId[];
/** Whether it's only for the fun of it: it takes up no room, and no job calls for it. */
export const isToy = (id: string): id is ToyId => id in TOYS;

export function inHand(state: GameState): ToolId {
  const p = state.player;
  return p.toy ?? (p.brush ? 'brush' : p.salting ? 'salt' : (p.shovel ?? 'hands'));
}

/** What they carry, in the order switching goes through it. Bare hands are for snowballs. */
export function belt(state: GameState): ToolId[] {
  const carried = state.shovels.filter((s) => s.held).map((s) => s.id);
  const others = (['salt', 'hands', 'brush', ...toyIds] as const).filter((t) =>
    state.tools.includes(t),
  );
  return [...carried, ...others];
}

/** The tool that switching would put in their hands, going on or going back. The same one, if it's all they have. */
export function nextTool(state: GameState, way: 1 | -1 = 1): ToolId {
  const all = belt(state);
  const at = all.indexOf(inHand(state));
  return all[(at + way + all.length) % all.length] as ToolId;
}

/** The tool that a quick press goes back to: the one they had before this, or else the next one along. */
export function lastTool(state: GameState): ToolId {
  const all = belt(state);
  const { hadTool } = state.player;
  if (hadTool && hadTool !== inHand(state) && all.includes(hadTool)) return hadTool;
  return nextTool(state);
}
