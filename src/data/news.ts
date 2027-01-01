import type { GameDataInput } from './schema';

// The morning the first freeze is on TV: who says what, and for how long. It's on before they've so much as gone out to the
// garage, and they can turn it off whenever they like. career.ts says which morning, and what comes of it (`freeze`).
export const news = {
  /** It's on for this long before anybody speaks (s). */
  beforeS: 1.6,
  /**
   * What he says, one after the other, and how long each is up for (s): about as long as it takes to say, and then some. What
   * he says to somebody with the ice melt in already is `ready`. From `low` on, tonight's low is up beside him.
   */
  lines: [
    { says: "Good morning, Williamson's Landing! I'm out in it so you don't have to be.", s: 4.4 },
    {
      says: "Tonight's the first hard freeze of the winter. Nine degrees by sunup.",
      s: 4.4,
      low: true,
    },
    { says: 'So everything that drips today is solid ice tomorrow. Every walk in town.', s: 4.4 },
    {
      says: 'Get down to the store today and stock up on ice melt. Your tailbone will thank you!',
      ready: "If you've got ice melt at home, good for you. Tomorrow's the day for it!",
      s: 4.8,
    },
  ],
  /** What's written on the picture. */
  banner: {
    title: 'HARD FREEZE TONIGHT',
    under: "Live from Williamson's Landing",
    tag: 'MORNING WEATHER',
  },
  low: { title: 'TONIGHT', temp: '9°' },
  /** Turned off: the picture goes at once, and then it goes dark over this long (s). */
  offS: 0.9,
} satisfies GameDataInput['news'];
