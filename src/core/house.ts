import type { GameData, House } from '../data';

/** One of the data's houses. An id it doesn't know (an old save) is the first one. */
export function houseOf(data: GameData, id?: string): House {
  return data.houses.find((h) => h.id === id) ?? data.houses[0];
}

/** The game's data as it stands at a house: its own floor plan, and everything else the same. */
export function atHouse(data: GameData, id?: string): GameData {
  const { yard = data.yard, iceAt } = houseOf(data, id);
  if (yard === data.yard) return data;
  return { ...data, yard, ice: { ...data.ice, patch: { ...data.ice.patch, ...iceAt } } };
}
