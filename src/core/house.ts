import type { GameData, House } from '../data';

/** One of the data's houses. An id it doesn't know (an old save) is the first one. */
export function houseOf(data: GameData, id?: string): House {
  return data.houses.find((h) => h.id === id) ?? data.houses[0];
}

/** The game's data as it stands at a house: its own floor plan, and everything else the same. */
export function atHouse(data: GameData, id?: string): GameData {
  const { yard = data.yard, iceAt, job } = houseOf(data, id);
  if (yard === data.yard) return data;
  const [usual, ...others] = data.jobs;
  const { patch } = data.ice;
  const { x, z, w = patch.w, d = patch.d } = iceAt ?? patch;
  const jobs: GameData['jobs'] = [{ ...usual, ...job }, ...others];
  return { ...data, yard, jobs, ice: { ...data.ice, patch: { ...patch, x, z, w, d } } };
}
