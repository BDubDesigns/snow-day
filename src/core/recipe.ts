import type { GameData, Recipe, RideId, ToolId } from '../data';
import { plowRides } from './plow';

/** The two ways to play. */
export type Mode = 'arcade' | 'career';

/** Every tool there's a use for. The steel shovel and the salt only come along when there's ice. */
export function allTools(data: GameData, icy: boolean): ToolId[] {
  const { shovel, also, onIce } = data.jobs[0];
  return [shovel, ...also, ...(icy ? [...onIce, 'salt' as const] : []), 'hands', 'brush'];
}

/**
 * Arcade's job: whatever they picked, with every tool. Whatever they drove last is parked out front, with
 * everything else they've driven here behind it. The car's there from the start. With roads to plow, what wears the
 * blade comes first of all.
 */
export function arcadeJob(
  data: GameData,
  picked: Omit<Recipe, 'tools' | 'rides'>,
  driven: readonly RideId[] = [],
): Recipe {
  const rides = [...new Set<RideId>([...(picked.plow ? plowRides(data) : []), ...driven, 'car'])];
  return { ...picked, tools: allTools(data, picked.icy), rides };
}
