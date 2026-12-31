import type { GameDataInput } from './schema';

// The cards that bring Career's new things in, one at a time. Each stays up long enough to be read before it can be put
// away, and only ever comes up once in a career. What makes one due is `when`, and that's looked up in
// src/core/lessons.ts, so a new card is a line here, and one there if it's for something none of these are about.
// Only for what's really new: a card is a wait, and there's never more than one between two jobs.
export const lessons = {
  /** How long it's up before it can be put away (s). */
  waitS: 3,
  ok: 'Got it',
  // `at` is where they are when it comes up: at the board, or in the yard they've just got to, once they've had a moment to
  // look round (career.ts, `told`). When two are due, the one that's first here goes up. `shows` is what's in the picture:
  // some yards off the job cards, in whatever fell last night or the snow it names, or a tool.
  cards: [
    {
      id: 'few',
      at: 'board',
      when: 'fewCall',
      title: 'Two more neighbors called',
      says: "You've got time for three jobs a day. Pick whichever one you like next.",
      shows: [{ yard: 'short' }, { yard: 'brick' }],
    },
    {
      id: 'gold',
      at: 'board',
      when: 'goldDue',
      title: 'The town hall needs you',
      says: 'Gold jobs pay double the first time you finish them. This one has to be done by {by}, so do it first.',
      shows: [{ yard: 'hall' }],
    },
    {
      id: 'everybody',
      at: 'board',
      when: 'everybodyCalls',
      title: "Now everybody's calling",
      says: "There's more work than you have time for, so take the jobs you like best. A new lot of neighbors calls every morning.",
      shows: [{ yard: 'ring' }, { yard: 'hens' }, { yard: 'side' }],
    },
    {
      id: 'doctor',
      at: 'board',
      when: 'urgent',
      title: "{who} can't wait",
      says: "Urgent jobs pay extra, but they're gone if you're late. This one is due by {by}.",
      shows: [{ yard: 'steps' }],
    },
    {
      id: 'store',
      at: 'board',
      when: 'firstTool',
      title: 'You can afford the {tool}!',
      says: "It makes short work of a long walk, and it's {price} at the store. Press Visit the store when you want it.",
      shows: [{ tool: 'pusher' }],
    },
    {
      id: 'longWalk',
      at: 'yard',
      when: 'longWalk',
      title: 'This is what the pusher is for',
      says: 'Shove a strip right off the edge, then start the next one beside it. If a pile gets stuck, take it down with your red shovel.',
      shows: [{ yard: 'side' }],
    },
    {
      id: 'driveway',
      at: 'yard',
      when: 'driveway',
      title: 'Time for the snowblower',
      says: 'Walk it down the driveway, and swing the chute so the snow lands on the lawn. The gas comes off your pay, so save it for the big jobs.',
      shows: [{ tool: 'blower' }],
    },
    {
      id: 'wet',
      at: 'yard',
      when: 'storm',
      storm: 'wet',
      title: 'Wet snow is heavy',
      says: 'It weighs three times what fresh snow does, so take small scoops. Everybody pays a bit more for it.',
      shows: [{ yard: 'short', storm: 'wet' }],
    },
    {
      id: 'deep',
      at: 'yard',
      when: 'storm',
      storm: 'deep',
      title: 'This is the deep stuff',
      says: 'Take it down in layers, the top off first and then the rest. It takes longer, so everybody pays a lot more.',
      shows: [{ yard: 'brick', storm: 'deep' }],
    },
  ],
} satisfies GameDataInput['lessons'];
