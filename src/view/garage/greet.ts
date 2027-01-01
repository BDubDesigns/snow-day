import { type Career, hourOf } from '../../core/career';
import { backOf } from '../../core/garage';
import type { GameData } from '../../data';

/**
 * What the garage says to somebody with no job on, going by how much of the day's gone. `waiting` is how many neighbors
 * still are. Once nobody is, the day's done, whatever the light's like.
 */
export function greet(data: GameData, career: Career, waiting: number): string {
  const more = career.tools.length > 1;
  if (!waiting)
    return more
      ? 'Done for the day. Load up for tomorrow, or go to bed'
      : 'Done for the day. Time for bed';
  const has = more
    ? `What's in the ${backOf(data, career).name.toLowerCase()} comes with you`
    : 'Your shovel is loaded';
  return hourOf(data, career) === 'morning' ? `Good morning! ${has}` : has;
}
