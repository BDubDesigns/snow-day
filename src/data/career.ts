import type { GameDataInput } from './schema';

// Career: who calls, what they pay, and what falls each night. Pay is in whole dollars.
export const career = {
  /** What they own on the first morning. */
  tools: ['red'],
  /** One job for each part of the day, and then it's evening and time for bed. No clock. */
  parts: ['morning', 'midday', 'afternoon'],
  /** Leave a job early and it pays the share they've done, times this. */
  quitPays: 0.75,
  /** A night's rate rounds each job to a whole number of these. */
  roundTo: 5,
  // The usual pay for a walk, by about how long it takes with the red shovel. The first two together
  // come to $45, and that's what the first upgrade is meant to cost. `firstCalls` is how many jobs into
  // the first day they ring: one at a time, shortest walk first. After that they've all called by morning.
  neighbors: [
    {
      id: 'alder',
      name: 'Mrs. Alder',
      says: 'One little walk',
      house: 'single',
      pays: 15,
      firstCalls: 0,
    },
    {
      id: 'birch',
      name: 'The Birches',
      says: 'A straight front walk',
      house: 'short',
      pays: 30,
      firstCalls: 1,
    },
    {
      id: 'rowan',
      name: 'Dr. Rowan',
      says: 'Round the corner, up the steps',
      house: 'steps',
      pays: 45,
      firstCalls: 2,
    },
  ],
  // What falls each night, over and over, and what that does to the pay. The first is the easiest going.
  // No ice yet: they've nothing for it.
  nights: [
    { storm: 'powder', pays: 1 },
    { storm: 'fresh', pays: 1 },
    { storm: 'wet', pays: 1.2 },
    { storm: 'fresh', pays: 1 },
    { storm: 'deep', pays: 1.7 },
  ],
  // What the shop sells, in order. Each is bought once and theirs for good. The name and the model are the
  // tool's own, so one more thing to buy is one more line here.
  shop: [
    {
      tool: 'pusher',
      says: 'Shoves a wide strip clear in one go. Steps and heavy piles still need your red shovel.',
      price: 45,
    },
  ],
} satisfies GameDataInput['career'];
