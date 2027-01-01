import type { Achievement, Edition, GameData, WareId } from '../data';
import { type Career, toOwn, wares } from './career';

// What sets the demo and the full game apart, and what Steam remembers: both only ever looked up from the career as
// it stands, so nothing extra has to be saved.

/** Whether this edition's career has come to its end. Only a demo's ever does. */
export function isOver(data: GameData, { ends, lastDay }: Edition, career: Career): boolean {
  if (lastDay !== undefined && career.day > lastDay) return true;
  switch (ends?.at) {
    case undefined:
      return false;
    case 'afford':
      return (
        career.tools.includes(ends.tool) ||
        wares(data, career).some((w) => w.tool === ends.tool && w.price <= career.money)
      );
    case 'job':
      // Left early it isn't, since a gold one's back in the morning.
      return career.done.includes(ends.neighbor);
    case 'day':
      return career.day > ends.day;
  }
}

/** What a career has earned so far. */
export function earned(data: GameData, career: Career): Achievement[] {
  const finished = career.worked.filter((w) => w.percent >= 100).length;
  const owns: readonly string[] = [...career.tools, ...career.rides];
  return data.achievements.filter(({ has }) =>
    'jobs' in has
      ? finished >= has.jobs
      : 'own' in has
        ? owns.includes(has.own)
        : 'only' in has
          ? career.feats.includes(has.only)
          : career.day >= has.day,
  );
}

/** The first thing in the shop they don't own, for saying what's next. */
export const nextUp = (data: GameData, career: Career): WareId | undefined =>
  toOwn(data, career)[0]?.tool;
