import type { GameData, Recipe, ToolId } from '../data';

/** The two ways to play. */
export type Mode = 'arcade' | 'career';

/** Every tool there's a use for. The steel shovel and the salt only come along when there's ice. */
export function allTools(data: GameData, icy: boolean): ToolId[] {
  const { shovel, also, onIce } = data.jobs[0];
  return [shovel, ...also, ...(icy ? [...onIce, 'salt' as const] : []), 'hands', 'brush'];
}

/** Arcade's job: whatever they picked, with every tool. */
export function arcadeJob(data: GameData, picked: Omit<Recipe, 'tools'>): Recipe {
  return { ...picked, tools: allTools(data, picked.icy) };
}
