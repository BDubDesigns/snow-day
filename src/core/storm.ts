import type { GameData, Look, Storm, StormId } from '../data';

/** One of the data's storms. An id it doesn't know (an old save) is the first one. */
export function stormOf(data: GameData, id?: string): Storm {
  return data.storms.find((s) => s.id === id) ?? data.storms[0];
}

export const isStorm = (data: GameData, id: unknown): id is StormId =>
  data.storms.some((s) => s.id === id);

/** The snow's own numbers with a storm laid over them. */
export function snowUnder(data: GameData, storm: Storm): GameData['snow'] {
  return { ...data.snow, ...storm.snow } as GameData['snow'];
}

/** How the day looks after a storm. */
export function lookUnder(data: GameData, storm: Storm): Look {
  const { look } = data;
  return { ...look, ...storm.look, sun: { ...look.sun, ...storm.look.sun } } as Look;
}
