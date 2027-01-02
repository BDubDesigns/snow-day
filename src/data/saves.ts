import type { GameDataInput } from './schema';

// Saves last longer than names do. A career is kept by the ids in this folder, and once the game's out there are saves
// with today's ids in them for good. So an id can change, or go, as long as it says so here (README, "Saved careers").

export const saves = {
  /** What something used to be called, and what it's called now: { neighbors: { oldId: 'newId' } }. */
  renamed: {
    // Two of the cards were about gold jobs and the doctor, and are about missions and rush jobs now.
    lessons: { gold: 'mission', doctor: 'rush' },
  },
  /** What's been taken out of the game, and what whoever had it gets back for it in dollars: { tools: { rake: 40 } }. */
  gone: {
    // For a day or two firecrackers were bought once, like a tool. Now they're so many in a pocket (`stash`).
    tools: { firecracker: 0 },
  },
} satisfies GameDataInput['saves'];
