import type { GameData } from '../data';

// The weather on TV, the morning before the first freeze. It only knows how far in it is. No drawing in here.

export interface Tv {
  /** How long it's been on, and how long since it was turned off, or finished (s). */
  s: number;
  offS: number;
  off: boolean;
  /** They've got what he says to get already. */
  ready: boolean;
}

export const newTv = (ready: boolean): Tv => ({ s: 0, offS: 0, off: false, ready });

/** Which of the lines is being said, or -1 before the first. After the last it's still that one. */
export function lineOn({ s }: Pick<Tv, 's'>, { news }: GameData): number {
  let at = news.beforeS;
  let n = -1;
  for (const line of news.lines) {
    if (s < at) break;
    n++;
    at += line.s;
  }
  return n;
}

/** What he's saying, for a line under the picture. Nothing before he starts, or once it's off. */
export function saying(tv: Tv, data: GameData): string {
  const line = data.news.lines[lineOn(tv, data)];
  return !line || tv.off ? '' : (tv.ready && line.ready) || line.says;
}

/** How long it goes on for, if nobody turns it off (s). */
export const runsFor = ({ news }: GameData): number =>
  news.lines.reduce((s, line) => s + line.s, news.beforeS);

/** One frame of it. `up` is once it's off, and they're on their way out to the garage. */
export function stepTv(tv: Tv, data: GameData, dt: number): { up: boolean } {
  tv.s += dt;
  if (tv.s >= runsFor(data)) tv.off = true;
  if (tv.off) tv.offS += dt;
  return { up: tv.offS >= data.news.offS };
}
