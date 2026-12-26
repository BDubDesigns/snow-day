import type { GameDataInput } from './schema';

// Career's jobs, in order, with everything about each in one place. Only the first is there so far.
export const career = {
  jobs: [
    // The first job is meant to be small. To move it to another house, change `house` to that house's
    // id in houses.ts.
    { house: 'short', storm: 'fresh', icy: false, tools: ['red'] },
  ],
} satisfies GameDataInput['career'];
