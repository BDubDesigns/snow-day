import type { GameData } from '../data/schema';
import { toyIds } from './belt';

// What gets a save from any version of the game ready for this one. src/core/career.ts makes a career of it. The rule
// is that an update never costs anybody what they've done: what can be read is carried on with, and only what can't is left
// out. Nothing here ever writes anything (src/view/keeper.ts does).

export type Raw = Partial<Record<string, unknown>>;

/** Turns a save from one version into the next one's. */
export type Step = (old: Raw) => Raw;

/**
 * One for each time a save stopped meaning what it did. The first turns version 1 into 2, and so on. Add one at the end, and
 * never change or take out an old one: somebody's save may still have all of them to go through.
 *
 * Most changes need none. Something new in a career is only missing from an old save, and career.ts says what it is then.
 * An id that's changed goes in src/data/saves.ts. This is for the same words meaning something else.
 */
const STEPS: readonly Step[] = [];

/** The version a save has to be for this game to carry on from it, with no steps to go. */
export const VERSION = STEPS.length + 1;

/** With none of them in it twice. */
const once = (list: readonly string[]): string[] => [...new Set(list)];

/** What the ids in a save can be about. */
export type Kind = keyof GameData['saves']['renamed'];

/** Every id there is now that a save can have in it. */
export const idsOf = (data: GameData): Record<Kind, readonly string[]> => ({
  neighbors: data.career.neighbors.map((n) => n.id),
  tools: [...Object.keys(data.tools.shovels), 'salt', 'hands', 'brush'],
  toys: toyIds,
  rides: [...Object.keys(data.vehicles), data.garage.starts],
  // Everywhere with a name, and every road that's a job of its own.
  places: once([
    ...data.town.homes.map((h) => h.house),
    ...data.town.landmarks.flatMap((m) => (m.name === undefined ? [] : [m.id])),
    ...data.routes.map((r) => r.id),
  ]),
  lessons: [...data.lessons.cards, ...data.lessons.steps].map((l) => l.id),
  storms: data.storms.map((s) => s.id),
});

/** Why one can't be carried on from: a newer game made it, or there's no making sense of it. */
export type Shut = 'newer' | 'garbled';

export interface Opened {
  old: Raw & { day: number; money: number; tools: string[]; rides: string[]; worked: Raw[] };
  /** What was in it that this game has no place for. */
  lost: string[];
  /** The version it was. */
  was: number;
}

const isRaw = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
/** What's said about an id, if anything is. */
const said = <T>(about: Record<string, T> | undefined, id: string): T | undefined =>
  about && Object.hasOwn(about, id) ? about[id] : undefined;
const whole = (n: unknown, least: number): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= least;

/**
 * A save as it would have been if this version had made it. `known` is everything a career has, by name. All it takes is a day
 * and a list of tools. Without those there's no telling whose it was.
 */
export function unpack(
  data: GameData,
  text: string,
  known: readonly string[],
  steps = STEPS,
): Opened | Shut {
  let old: Raw;
  let was: number;
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRaw(raw) || !whole(raw['version'], 1)) return 'garbled';
    was = raw['version'];
    if (was > steps.length + 1) return 'newer';
    old = steps.slice(was - 1).reduce((save, step) => step(save), { ...raw });
  } catch {
    return 'garbled';
  }
  const { day } = old;
  if (!whole(day, 1) || !Array.isArray(old['tools'])) return 'garbled';

  const { gone } = data.saves;
  const named = (kind: Kind, id: string): string => said(data.saves.renamed[kind], id) ?? id;
  const lost = Object.keys(old).filter((key) => key !== 'version' && !known.includes(key));
  const ids = idsOf(data);
  /** What something's called by now. Undefined if there isn't one any more. */
  const now = (kind: Kind, then: unknown): string | undefined => {
    const id = typeof then === 'string' ? named(kind, then) : '';
    if (ids[kind].includes(id)) return id;
    if (said(gone[kind], id) === undefined) lost.push(`${kind}.${id}`);
    return undefined;
  };
  /** They get their money back for anything they'd paid for that's been taken out. */
  const back = (kind: 'tools' | 'rides'): number =>
    (Array.isArray(old[kind]) ? (old[kind] as unknown[]) : [])
      .map((then) => said(gone[kind], named(kind, String(then))) ?? 0)
      .reduce((sum, n) => sum + n, 0);
  /** The same for a list of them. */
  const all = (kind: Kind, key: string): string[] => {
    const list = old[key];
    if (!Array.isArray(list)) {
      if (list !== undefined && list !== null) lost.push(key);
      return [];
    }
    return list.flatMap((id) => now(kind, id) ?? []);
  };
  for (const [kind, key] of [
    ['tools', 'load'],
    ['neighbors', 'calls'],
    ['neighbors', 'done'],
    ['places', 'been'],
    ['lessons', 'taught'],
    ['toys', 'feats'],
  ] as const)
    if (old[key] !== undefined) old[key] = key === 'load' ? all(kind, key) : once(all(kind, key));
  for (const [kind, key] of [
    ['rides', 'takes'],
    ['tools', 'toLoad'],
    ['storms', 'storm'],
  ] as const)
    if (old[key] !== undefined) old[key] = now(kind, old[key]);
  /** How many there are of each toy. */
  const many = (had: unknown): unknown =>
    isRaw(had)
      ? Object.fromEntries(Object.entries(had).map(([id, n]) => [named('toys', id), n]))
      : had;
  if (isRaw(old['stash'])) {
    for (const id of Object.keys(old['stash'])) now('toys', id);
    old['stash'] = many(old['stash']);
  }
  if (isRaw(old['news'])) {
    const about = now('neighbors', old['news']['about']);
    old['news'] = about === undefined ? null : { ...old['news'], about };
  }

  const { parts, tools: starts } = data.career;
  if (!Array.isArray(old['worked'])) lost.push('worked');
  const worked: Raw[] = [];
  for (const job of Array.isArray(old['worked']) ? (old['worked'] as unknown[]) : []) {
    const { neighbor: who, percent, paid, spent } = isRaw(job) ? job : {};
    const neighbor = now('neighbors', who);
    if (neighbor === undefined) continue;
    const fits = whole(percent, 0) && percent <= 100 && whole(paid, 0);
    if (!fits || worked.length >= parts.length || worked.some((w) => w['neighbor'] === neighbor))
      lost.push(`worked.${neighbor}`);
    else worked.push({ neighbor, percent, paid, ...(isRaw(spent) && { spent: many(spent) }) });
  }
  const money = Math.floor(Number(old['money'] ?? NaN));
  const counted = whole(money, 0);
  if (!counted) lost.push('money');
  return {
    old: {
      ...old,
      day,
      money: (counted ? money : 0) + back('tools') + back('rides'),
      // Everybody has what a career starts with, whatever that was when they began.
      tools: once([...starts, ...all('tools', 'tools')]),
      rides: once(all('rides', 'rides')).filter((r) => r !== data.garage.starts),
      worked,
    },
    lost,
    was,
  };
}
