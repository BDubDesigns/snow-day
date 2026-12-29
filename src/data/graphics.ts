import { look } from './look';
import type { GameDataInput } from './schema';

const { phone, pc } = look.tiers;

// What the desktop app offers in Settings, the plainest first. High is what the web page draws on a computer. The app
// lays its page out about 720 px tall whatever the screen, so a pixel ratio of 1 is 720p, 1.5 is 1080p, 2 is 1440p
// and 3 is 4K, and no level draws more than the screen has. Guesses: nobody has timed Low, Medium or Ultra on a real
// computer yet.
export const graphics = {
  start: 'high',
  levels: [
    {
      id: 'low',
      name: 'Low',
      tier: { ...phone, maxPixelRatio: 1, flakes: 350, antialias: false },
    },
    {
      id: 'medium',
      name: 'Medium',
      tier: {
        ...pc,
        maxPixelRatio: 1.5,
        shadowPx: 1024,
        shadowHz: 60,
        snowStep: 3,
        flakes: 900,
        farPines: 70,
        plow: { puffs: 850, powder: 1.8, puffPx: 380, lumps: 200, banksShade: true },
      },
    },
    { id: 'high', name: 'High', tier: pc },
    {
      id: 'ultra',
      name: 'Ultra',
      tier: {
        ...pc,
        maxPixelRatio: 3,
        shadowPx: 4096,
        flakes: 2400,
        farPines: 160,
        plow: { puffs: 1600, powder: 2.4, puffPx: 720, lumps: 640, banksShade: true },
      },
    },
  ],
} satisfies GameDataInput['graphics'];
