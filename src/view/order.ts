/**
 * What's painted before what. Nothing hidden behind something that's already there costs anything, and the snow and
 * the things in their hands are by far the dearest to paint, so it goes from their hands outward, by way of the car, and the sky's last.
 * Whatever isn't in here is painted at 0, in between, and things to be seen through come after all of these.
 */
export const ORDER = {
  hands: -6,
  /** Its snow before its paint, which is dearer still and mostly under it. */
  carSnow: -5,
  car: -4,
  /** The snow round their feet, which more of the same lies under. */
  closeSnow: -3,
  piles: -2,
  snow: -1,
  /** What's left to clear, where something's in the way of it. */
  through: 2,
  /** Hands go here while that shows, or it would shine through them too. */
  handsAfter: 3,
  sky: 4,
  hills: 5,
} as const;

/** How far back the sky and the mountains are painted, out of 1: behind everything, but not so far there's nothing there. */
export const LAST = '.999999';
