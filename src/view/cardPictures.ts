import type { Hour, Neighbor, StormId } from '../data';

const PICTURES = import.meta.glob<string>('./cards/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** Which of them a neighbor's job has: the road, or the yard, or only the front walk where that's a job of its own. */
export const pictureOf = ({ house, route, walk }: Neighbor): string =>
  route ?? (walk ? `${house}Walk` : house);

/**
 * The picture for a job card: that yard with its walk cleared, or that road with somebody plowing it, in that snow and
 * that light. They're taken from the game itself and saved, so the board costs nothing to draw. `npm run cards` retakes
 * them.
 */
export function cardPicture(job: string, storm: StormId, hour: Hour): string | undefined {
  return PICTURES[`./cards/${job}-${storm}-${hour}.webp`];
}
