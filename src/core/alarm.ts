import type { GameData } from '../data';

// The alarm Career starts with. It only knows the time and whether it's been shut off. No drawing in here.

export interface Alarm {
  /** How long since they woke, and since they shut it off (s). */
  s: number;
  offS: number;
  off: boolean;
}

export const newAlarm = (): Alarm => ({ s: 0, offS: 0, off: false });

/** Whether it's six yet. */
export const hasRung = ({ s }: Alarm, { opening }: GameData): boolean => s >= opening.beforeS;

/** Whether it's buzzing this moment. It does that in bursts, from six till it's shut off. */
export function buzzes(alarm: Alarm, data: GameData): boolean {
  const { beforeS, buzz } = data.opening;
  if (alarm.off || !hasRung(alarm, data)) return false;
  return (alarm.s - beforeS) % (buzz.onS + buzz.offS) < buzz.onS;
}

/** One frame of it. `starts` is a burst that's just begun, for whatever makes the noise. `up` is out of bed. */
export function stepAlarm(
  alarm: Alarm,
  data: GameData,
  dt: number,
): { starts: boolean; up: boolean } {
  const before = buzzes(alarm, data);
  alarm.s += dt;
  if (alarm.off) alarm.offS += dt;
  return { starts: !before && buzzes(alarm, data), up: alarm.offS >= data.opening.upS };
}
