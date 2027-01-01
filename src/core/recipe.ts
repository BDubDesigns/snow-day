import type { GameData, Recipe, RideId, ToolId } from '../data';
import { toyIds } from './belt';
import { plowRides } from './plow';
import { pastDrift } from './town';

/** The two ways to play. */
export type Mode = 'arcade' | 'career';

/** Every tool there's a use for, and with `toys` what there's none for. The steel shovel and the salt only come along when there's ice. */
export function allTools(data: GameData, icy: boolean, toys = false): ToolId[] {
  const { shovel, also, onIce } = data.jobs[0];
  return [
    shovel,
    ...also,
    ...(icy ? [...onIce, 'salt' as const] : []),
    'hands',
    'brush',
    ...(toys ? toyIds : []),
  ];
}

/** What's theirs in Arcade: whatever they drove last, then everything else they've driven. The car's there from the start. */
export const arcadeRides = (data: GameData, driven: readonly RideId[], plow = false): RideId[] => [
  ...new Set<RideId>([...(plow ? plowRides(data) : []), ...driven, 'car']),
];

/**
 * Arcade's job: whatever they picked, with every tool (and the `toys`, once those are theirs), and what's theirs parked out front. With a road to plow, what
 * wears the blade comes first of all.
 */
export function arcadeJob(
  data: GameData,
  picked: Omit<Recipe, 'tools' | 'rides'>,
  driven: readonly RideId[] = [],
  toys = false,
): Recipe {
  const rides = arcadeRides(data, driven, picked.plow === true || picked.route !== undefined);
  // Nobody can plow a road that's still shut off, or shovel past there, so for those somebody's been through already.
  const route = data.routes.find((r) => r.id === picked.route);
  const buried = data.town.streets.filter((s) => s.snowed).map((s) => s.id);
  const opened = route
    ? !route.gate && route.streets.some((s) => buried.includes(s))
    : pastDrift(data.town, picked.house);
  return {
    ...picked,
    ...(opened && { opened }),
    tools: allTools(data, picked.icy, toys),
    rides,
  };
}
