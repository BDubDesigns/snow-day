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
  // Every yard's snowed under again each morning, and a new lot of people call. There are always more of them than there's
  // time for, so there's something to choose: this many more than the parts of the day, and never more than fit across a phone.
  spare: 2,
  most: 6,
  /** When a job that can't wait has to be done: in time for one of these. There's no clock, so it's only ever said. */
  dueBy: { morning: '9 AM', midday: '1 PM' },
  // The gold ones on the board, in order, and only so many of them at once. Finished for the first time, each pays this
  // many times over, and then it's one of the regular jobs. Missed, or quit, it's back the next morning. None ever runs out.
  missions: { atOnce: 1, pays: 2, list: ['alder', 'hall'] },
  // Now and then somebody can't wait. It's on the board first thing, with when it's due, and gone by night. Which days is
  // chance, but the same for everybody: the first is `first`, and each one after that is so many days on. It pays
  // this many times over for being quick. The first of `by` is when the first one's due.
  urgent: { who: ['rowan'], pays: 1.5, first: 4, everyDays: [2, 5], by: ['midday', 'morning'] },
  // Ice under the snow, for somebody who `needs` this to deal with it. Till it's theirs nobody mentions any.
  // After that every so many days it freezes hard, and everybody's job has some and pays this much more.
  // Ice melt is charged by the pound (dollars), out of what the job pays and never out of what they've saved.
  ice: { needs: 'steel', everyDays: 3, pays: 10, meltPerLb: 2 },
  // The usual pay for a walk, by about how long it takes with the red shovel. On the first morning there's only the first
  // of the missions. Once that's done everybody else calls, and what the first two jobs come to is enough for the first
  // upgrade. Anybody who `needs` a tool waits to call until it's theirs, and then they're ahead of the rest. The
  // `steady` ones call every day they can, and everybody else takes turns.
  neighbors: [
    {
      id: 'alder',
      name: 'Mrs. Alder',
      says: 'One little walk',
      house: 'single',
      pays: 15,
    },
    {
      // Anybody can see it's open by its doors, so it's the morning or not at all.
      id: 'hall',
      name: 'Town hall',
      says: 'The long walk, before the doors open',
      house: 'hall',
      pays: 40,
      by: 'morning',
    },
    {
      id: 'birch',
      name: 'The Birches',
      says: 'A front walk by a tall hedge',
      house: 'short',
      pays: 30,
    },
    {
      id: 'hawthorn',
      name: 'The Hawthorns',
      says: 'The walk up to the brick porch',
      house: 'brick',
      pays: 20,
    },
    {
      // Only ever in a hurry (`urgent`).
      id: 'rowan',
      name: 'Dr. Rowan',
      says: 'On call today. Up the steps',
      house: 'steps',
      pays: 45,
    },
    {
      // Too much for the red shovel to be any fun, so they only call once there's a pusher, and never on the first day. The
      // first deep night waits for this one too (`weather`), since by then they've met everything it takes.
      id: 'linden',
      name: 'Mr. Linden',
      says: 'A driveway. Bring the pusher',
      house: 'drive',
      pays: 60,
      needs: 'pusher',
      comes: { from: 2 },
    },
    {
      // What the plow's for, from the day it's bought. It takes turns with the loop, once there's a way in to that. What
      // these three pay is a PLACEHOLDER till Brandon has settled it, like the prices (plow.ts, thrower.ts).
      id: 'sides',
      name: 'The town office',
      says: 'Two side streets. Bring the truck and plow',
      house: 'drive',
      route: 'sides',
      pays: 100,
      needs: 'plow',
      steady: true,
      comes: { every: 2 },
    },
    {
      // The big blower's own job, and it's only there once. After that there's a way in.
      id: 'drift',
      name: 'Rosewater Ln',
      says: 'Buried! Bring the truck and its blower',
      house: 'drive',
      route: 'drift',
      pays: 300,
      needs: 'thrower',
      steady: true,
      loop: 'shut',
      // Half a way through is no use to anybody, and by morning it's blown in again.
      whole: true,
    },
    {
      id: 'loop',
      name: 'Rosewater Ln',
      says: 'All the way round. Bring the truck and plow',
      house: 'drive',
      route: 'loop',
      pays: 150,
      needs: 'plow',
      loop: 'open',
      steady: true,
      comes: { from: 2, every: 2 },
    },
    {
      // The big money, and what it's all for: only once there's a way in, and the road to it's been plowed.
      id: 'manor',
      name: 'Mrs. Whitlock',
      says: 'The big stone house. All of the court',
      house: 'manor',
      pays: 140,
      steady: true,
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
      comes: { notAfter: ['deep'] },
    },
    {
      id: 'halloran',
      name: 'The Hallorans',
      says: 'Both ways round the old maple',
      house: 'ring',
      pays: 45,
      comes: { notAfter: ['deep'] },
    },
    {
      id: 'juniper',
      name: 'Miss Juniper',
      says: 'The walk, and a way to the hens',
      house: 'hens',
      pays: 40,
      comes: { notAfter: ['deep'] },
    },
    {
      // Five steps as wide as a road, and nothing but a shovel's any use on them.
      id: 'grange',
      name: 'The Grange',
      says: 'Big front steps, and a dance tonight',
      house: 'grange',
      pays: 45,
      comes: { notAfter: ['deep'] },
    },
    {
      id: 'tamarack',
      name: 'Mr. Tamarack',
      says: 'The walk, the woodshed and the bins',
      house: 'shed',
      pays: 50,
      comes: { notAfter: ['deep'] },
    },
    {
      // Room for two cars is a lot of snow, and it drags on when that's heavy. They wait for a pusher as well, and leave
      // the first few mornings to Mr. Linden's, so nobody's sent out to this one before they've seen a driveway.
      id: 'sorrel',
      name: 'The Sorrels',
      says: 'Room for two cars. Bring the pusher',
      house: 'double',
      pays: 90,
      needs: 'pusher',
      comes: { from: 4, notAfter: ['wet', 'deep'] },
    },
  ],
  // What falls each night, and what that does to the pay. The first ones are the same for everybody, easiest first, and
  // whoever's job they turn up for first says what it's like to shovel: one thing with only a red shovel in the back, and
  // another with a pusher. After that it's `deck`, shuffled, with never the same twice running. That's the same for everybody
  // as well. The ice under it is `ice`, up above.
  weather: {
    pays: { powder: 1, fresh: 1, wet: 1.2, deep: 1.7 },
    // They've a moment to look round before it's said, and then it stays up this long (s).
    told: { afterS: 1.6, forS: 5.5 },
    first: [
      {
        storm: 'powder',
        says: {
          red: "That powder's light as anything. Toss it as far as you like.",
          pusher: "That powder's light as anything. Push all you want.",
        },
      },
      {
        storm: 'fresh',
        says: {
          red: 'Fresh snow today. Full scoops will do fine.',
          pusher: 'Fresh snow today. Run that pusher right down the middle.',
        },
      },
      {
        storm: 'wet',
        says: {
          red: "That's heavy stuff today. Small scoops, and mind your back.",
          pusher: "That's heavy stuff today. Don't try to push it all at once.",
        },
      },
      {
        storm: 'fresh',
        says: {
          red: "Back to the easy stuff. You'll fly through it.",
          pusher: 'Back to the easy stuff. That pusher will fly.',
        },
      },
      {
        storm: 'deep',
        says: {
          red: 'Would you look at it all! Take it down in layers.',
          pusher: 'Would you look at it all! Take the top off with a shovel first.',
        },
      },
    ],
    deck: ['powder', 'fresh', 'wet', 'deep'],
    // Nobody's sent out to their first driveway in the worst of it. Till that's done it's one of the others that falls.
    waits: { storm: 'deep', for: 'linden', meanwhile: ['powder', 'fresh', 'wet'] },
  },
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
