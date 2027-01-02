import type { GameDataInput } from './schema';

// How Career starts, and how each chapter after the first does as well (career.ts, `chapters`): in the dark, with a phone on the bedside table. It says 5:59, and then it's six and the alarm goes off
// till they press something. Then it's the garage, and the door going up on the first morning.
export const opening = {
  /** They wake this long before it rings (s). Pressing something sooner beats it to it. */
  beforeS: 2.8,
  before: '5:59',
  at: '6:00',
  /** What the phone does when it rings: it buzzes for `onS` and rests for `offS`, over and over. */
  buzz: { onS: 0.85, offS: 0.55 },
  /** How far that shakes it: round (degrees), along (m), and how many times a second. */
  shake: { deg: 1.7, m: 0.0016, hz: 27 },
  /** Getting up: it goes dark over this long, and then comes back up on the garage (s). */
  upS: 0.8,
  dawnS: 1.3,
  /** Which way they're looking then: at the big door, with their one shovel off to the side (degrees). */
  look: { yawDeg: -156, pitchDeg: -2 },
  /** What's on the phone and on the jar beside it, and what's said once they're in the garage. They start on the first of these days. */
  week: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  jar: 'TRUCK',
  alarm: 'Shovel snow',
  note: { from: "Williamson's Landing", says: 'No school today. Snow day!' },
  says: 'All you have is a plastic red shovel and a dream.',
} satisfies GameDataInput['opening'];
