import type { GameData, Recipe } from '../data';

// Career's own rules, apart from how shoveling works and with no drawing in them. Money, days and the
// tools they own will live here.

/** The job that's up next. There's only one so far. */
export function careerJob(data: GameData): Recipe {
  return data.career.jobs[0];
}
