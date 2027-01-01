import type { GameData, House, Recipe } from '../data';

/** One of the data's houses. An id it doesn't know (an old save) is the first one. */
export function houseOf(data: GameData, id?: string): House {
  return data.houses.find((h) => h.id === id) ?? data.houses[0];
}

/** The data each house's was made from. */
const plain = new WeakMap<GameData, GameData>();

/**
 * The game's data as it stands at a house: its own floor plan, how far off its street is and how wide, and everything
 * else the same. It doesn't matter which house's data it's asked of.
 */
export function atHouse(from: GameData, id?: string): GameData {
  const data = plain.get(from) ?? from;
  const { id: house, yard = data.yard, iceAt, job, walk, errand } = houseOf(data, id);
  if (yard === data.yard) return data;
  const home = data.town.homes.find((h) => h.house === house);
  const { halfM } = data.town.streets.find((s) => s.id === home?.street) ?? data.street;
  const street = { ...data.street, z: home?.frontM ?? data.street.z, halfM };
  const [usual, ...others] = data.jobs;
  const { w, d } = data.ice.patch;
  const patch = { ...data.ice.patch, ...iceAt, w: iceAt?.w ?? w, d: iceAt?.d ?? d };
  const lines = job?.line ? { ...usual.lines, [job.area]: job.line } : usual.lines;
  const jobs: GameData['jobs'] = [
    { ...usual, ...job, lines },
    ...(walk ? [{ ...usual, ...walk, car: job?.car ?? false }] : []),
    ...(errand ? [{ ...usual, ...errand }] : []),
    ...others,
  ];
  const at = { ...data, yard, street, jobs, ice: { ...data.ice, patch } };
  plain.set(at, data);
  return at;
}

/**
 * Which of a yard's jobs they're there for: the first, or only the front walk, or the one thing that can't wait (houses.ts,
 * `walk` and `errand`). No yard has both of those.
 */
export const jobIndex = ({ walk, errand }: Pick<Recipe, 'walk' | 'errand'>): number =>
  walk || errand ? 1 : 0;

/** Which house this is the data for. */
export function houseIn(data: GameData): House {
  return data.houses.find((h) => h.yard === data.yard) ?? data.houses[0];
}
