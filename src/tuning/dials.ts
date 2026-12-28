/**
 * Live tuning: numbers that can be turned while the game runs, by a thumb on a slider or by somebody
 * else, somewhere else. Nothing in this folder knows which game it's in. A game brings its own list of
 * dials (this one's are in src/data/tuning.ts), so it can move into qc-kit as it is.
 */
export interface Dial {
  /** Where the number lives in the game's data, such as `drive.steer.perS`. That's its name everywhere. */
  id: string;
  /** What it's called on the screen, and a few words on what turning it does. */
  name: string;
  says: string;
  /** How far it can be turned, and by how much at a time, in the units on the screen. */
  min: number;
  max: number;
  step: number;
  /** What comes after the number on the screen, with its own space if it wants one. */
  unit: string;
  /** What the data's number is multiplied by to get the one on the screen: 2.237 shows m/s as mph. */
  times: number;
}

/** Dials that belong together, on one page of the panel. */
export interface DialGroup {
  name: string;
  dials: readonly Dial[];
}

/** Every dial that's been turned, and what to, in the units on the screen. The rest are the game's own. */
export type Turned = Readonly<Record<string, number>>;

/** The data's number for a dial, or undefined where there isn't one. */
export function readAt(data: object, id: string): number | undefined {
  let at: unknown = data;
  for (const key of id.split('.')) {
    if (typeof at !== 'object' || at === null) return undefined;
    at = (at as Record<string, unknown>)[key];
  }
  return typeof at === 'number' ? at : undefined;
}

/** Puts a number in the data, where one already is. */
export function writeAt(data: object, id: string, value: number): void {
  const keys = id.split('.');
  const last = keys.pop() ?? '';
  let at = data as Record<string, unknown>;
  for (const key of keys) at = at[key] as Record<string, unknown>;
  at[last] = value;
}

/** As many places as the dial's steps have. */
export function tidy(dial: Pick<Dial, 'step'>, value: number): number {
  const places = Math.max(0, Math.ceil(-Math.log10(dial.step) - 1e-9));
  // Adding 0 turns a -0 into an ordinary one.
  return Number(value.toFixed(places)) + 0;
}

/** A dial's number as it's read out, such as `85 mph`. */
export const say = (dial: Pick<Dial, 'step' | 'unit'>, value: number): string =>
  `${String(tidy(dial, value))}${dial.unit}`;

/** What's wrong with a list of dials for this data, in words, by dial. Nothing when it's fine. */
export function dialProblems(data: object, groups: readonly DialGroup[]): string[] {
  const seen = new Set<string>();
  return groups.flatMap(({ dials }) =>
    dials.flatMap((dial) => {
      const own = readAt(data, dial.id);
      const twice = seen.has(dial.id);
      seen.add(dial.id);
      if (twice) return [`${dial.id} is listed twice`];
      if (own === undefined) return [`${dial.id} is not a number in the data`];
      const shown = tidy(dial, own * dial.times);
      if (dial.min >= dial.max) return [`${dial.id} has nowhere to turn`];
      if (shown < dial.min || shown > dial.max)
        return [`${dial.id} starts at ${say(dial, shown)}, outside its own range`];
      return [];
    }),
  );
}
