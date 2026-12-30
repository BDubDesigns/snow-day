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
  /** What a car to clear adds to a job, for somebody with a brush. The same every night. */
  carPays: 15,
  // The most there are to pick from at once, which is as many as fit across a phone. On a busier day than that, the
  // smallest jobs go to somebody else.
  most: 6,
  // Ice under the snow, for somebody who `needs` this to deal with it. Till it's theirs nobody mentions any.
  // After that every so many days it freezes hard, and everybody's job has some and pays this much more.
  // Ice melt is charged by the pound (dollars), out of what the job pays and never out of what they've saved.
  ice: { needs: 'steel', everyDays: 3, pays: 10, meltPerLb: 2 },
  // The usual pay for a walk, by about how long it takes with the red shovel. The first two together
  // come to $45, and that's what the first upgrade is meant to cost. `firstCalls` is how many jobs into
  // the first day they ring: one at a time, shortest walk first. After that they've all called by morning.
  // Anybody who `needs` a tool waits to call until it's theirs. The ones with a `comes` take turns, so
  // there's somebody different most days, and never more on the board than fit across a phone. They come every fourth
  // day and the ice every third, so each of them has ice some of the time.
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
      says: 'A front walk by a tall hedge',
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
    {
      // Too much for the red shovel to be any fun, so they only call once there's a pusher. That gives
      // it somewhere to shine the moment it's bought, and pays the best of all of them.
      id: 'linden',
      name: 'Mr. Linden',
      says: 'A driveway. Bring the pusher',
      house: 'drive',
      pays: 60,
      firstCalls: 2,
      needs: 'pusher',
    },
    {
      // What the plow's for, from the day it's bought. It takes turns with the loop, once there's a way in to that. What
      // these three pay is a PLACEHOLDER till Brandon has settled it, like the prices (plow.ts, thrower.ts).
      id: 'sides',
      name: 'The town office',
      says: 'Two side streets. Bring the plow',
      house: 'drive',
      route: 'sides',
      pays: 100,
      firstCalls: 2,
      needs: 'plow',
      comes: { from: 1, every: 2 },
    },
    {
      // The big blower's own job, and it's only there once. After that there's a way in.
      id: 'drift',
      name: 'Rosewater Ln',
      says: 'Buried! Bring the truck blower',
      house: 'drive',
      route: 'drift',
      pays: 300,
      firstCalls: 2,
      needs: 'thrower',
      loop: 'shut',
      // Half a way through is no use to anybody, and by morning it's blown in again.
      whole: true,
    },
    {
      id: 'loop',
      name: 'Rosewater Ln',
      says: 'All the way round. Bring the plow',
      house: 'drive',
      route: 'loop',
      pays: 150,
      firstCalls: 2,
      needs: 'plow',
      loop: 'open',
      comes: { from: 2, every: 2 },
    },
    {
      // The big money, and what it's all for: only once there's a way in, and the road to it's been plowed.
      id: 'manor',
      name: 'Mrs. Whitlock',
      says: 'The big stone house. All of the court',
      house: 'manor',
      pays: 140,
      firstCalls: 2,
      needs: 'pusher',
      loop: 'open',
    },
    {
      // Nowhere to throw it down there, so a deep night would be all carrying.
      id: 'pruitt',
      name: 'Mr. Pruitt',
      says: 'Down the side, to the door',
      house: 'side',
      pays: 40,
      firstCalls: 0,
      comes: { from: 2, every: 4, notAfter: ['deep'] },
    },
    {
      id: 'halloran',
      name: 'The Hallorans',
      says: 'Both ways round the old maple',
      house: 'ring',
      pays: 45,
      firstCalls: 0,
      comes: { from: 3, every: 4, notAfter: ['deep'] },
    },
    {
      id: 'juniper',
      name: 'Miss Juniper',
      says: 'The walk, and a way to the hens',
      house: 'hens',
      pays: 40,
      firstCalls: 0,
      comes: { from: 4, every: 4, notAfter: ['deep'] },
    },
  ],
  // What falls each night, over and over, and what that does to the pay. The first is the easiest going.
  // The ice under it is `ice`, up above.
  nights: [
    { storm: 'powder', pays: 1 },
    { storm: 'fresh', pays: 1 },
    { storm: 'wet', pays: 1.2 },
    { storm: 'fresh', pays: 1 },
    { storm: 'deep', pays: 1.7 },
  ],
  // What the shop sells, in order. Each is bought once and theirs for good, and one that `needs` another is
  // no use without it, so it waits till that's theirs. The name and the model are the
  // tool's own, so one more thing to buy is one more line here.
  shop: [
    {
      tool: 'pusher',
      says: 'Shoves a wide strip clear in one go. Steps and heavy piles still need your red shovel.',
      price: 45,
    },
    {
      tool: 'brush',
      says: 'Clears a parked car without a scratch. Jobs with a car pay $15 more once you own it.',
      price: 20,
    },
    {
      tool: 'steel',
      says: 'Breaks up ice in half the time. Own it and icy jobs start calling, for $10 more.',
      price: 60,
    },
    {
      tool: 'salt',
      says: 'Melts ice while you shovel. What you shake out comes off the pay, $2 a pound.',
      price: 15,
      needs: 'steel',
    },
  ],
} satisfies GameDataInput['career'];
