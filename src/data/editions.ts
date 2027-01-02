import type { GameDataInput } from './schema';

// The game comes in three editions from the same code: the page on the web, and the desktop app as a free demo
// and as the full game. A build is one of them for good (EDITION, in vite.config.ts), and it's the web page unless
// it's told otherwise.
export const editions = {
  web: {
    title: 'Snow Day',
    arcade: true,
    friends: true,
    workshop: true,
    save: 'snow-day-career',
  },
  // The start of Career. `ends` is where it stops, and it can be any one of these:
  //   { at: 'afford', tool: 'pusher' }   the moment they've saved up for it, or bought it
  //   { at: 'job', neighbor: 'pruitt' }  once they've finished that neighbor's job and been paid for it
  //   { at: 'day', day: 2 }              when that day's over
  // It ends on Mr. Pruitt's long walk, so everybody's bought the wide pusher, had a good push with it, and seen the truck for
  // sale on the way (Brandon's word, Jan 1). Played as it comes, that's the fourth day.
  demo: {
    title: "It's Sticking!",
    under: 'A Snow Shoveling Game',
    arcade: false,
    friends: false,
    workshop: false,
    save: 'snow-day-career-demo',
    ends: { at: 'job', neighbor: 'pruitt' },
    // For anybody who never takes that job. Without it they could play the whole career for free. Nobody gets here first
    // who's only had a bad day or two.
    lastDay: 7,
  },
  // Carries on from the demo's save the first time it's opened, and leaves that one as it was.
  full: {
    title: "It's Sticking!",
    under: 'A Snow Shoveling Game',
    arcade: true,
    friends: false,
    workshop: false,
    save: 'snow-day-career',
    from: 'snow-day-career-demo',
  },
} satisfies GameDataInput['editions'];

// Steam's achievements. Each is about the career as it stands, so one that was missed (in the demo, or with Steam
// closed) comes with the next thing they do. The ids go into Steamworks as they are here, and a `hidden` one gets its box
// ticked for that there. The game says so itself when they earn one of those, since nobody knew to look for it. Suggested, not decided.
export const achievements = [
  { id: 'FIRST_JOB', name: 'Open for business', says: 'Finish your first job', has: { jobs: 1 } },
  { id: 'FULL_DAY', name: 'Rosy cheeks', says: 'Finish three jobs in a day', has: { jobs: 3 } },
  { id: 'PUSHER', name: 'Now we are moving', says: 'Buy the wide pusher', has: { own: 'pusher' } },
  { id: 'BRUSH', name: 'Not a scratch', says: 'Buy the snow brush', has: { own: 'brush' } },
  { id: 'TRUCK', name: 'It runs', says: 'Buy the truck', has: { own: 'truck' } },
  {
    id: 'FIRECRACKERS_ONLY',
    name: 'Controlled demolition',
    says: 'Finish a whole job with nothing but firecrackers',
    has: { only: 'firecracker' },
    hidden: true,
  },
  { id: 'WEEK', name: 'Snowed in', says: 'Wake up to your seventh day of snow', has: { day: 7 } },
] satisfies GameDataInput['achievements'];
