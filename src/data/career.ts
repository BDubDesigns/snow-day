import type { GameDataInput } from './schema';

// Career's jobs, in order, with everything about each in one place. Only the first is there so far.
export const career = {
  jobs: [
    // A quick one, on the single wide's little walk. To move it, change `house` to another house's
    // id in houses.ts.
    { house: 'single', storm: 'fresh', icy: false, tools: ['red'] },
  ],
} satisfies GameDataInput['career'];
