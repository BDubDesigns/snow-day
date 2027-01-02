import { look } from './look';
import type { GameDataInput } from './schema';

const { phone, pc } = look.tiers;

// How much is drawn, the plainest first. Medium is what phones have always had, and High what computers have. The game
// picks one by timing real frames (src/quality/ladder.ts), and Settings has them all. A pixel ratio of 1 is a dot for
// every CSS pixel, and no level draws more than the screen has. The desktop app lays its page out about 720 px tall
// whatever the screen, so there 1.5 is 1080p, 2 is 1440p and 3 is 4K.
export const graphics = {
  start: { touch: 'medium', desk: 'high' },
  // A phone that could draw Ultra would soon be too hot to hold. It's there to be picked by hand.
  top: { touch: 'high', desk: 'ultra' },
  levels: [
    {
      id: 'low',
      name: 'Low',
      tier: {
        ...phone,
        maxPixelRatio: 1.25,
        shadowPx: 1024,
        shadowHz: 15,
        slowHz: 12,
        flakes: 350,
        farPines: 24,
        farm: { stubbleM: 13, bits: 60 },
        antialias: false,
        plow: { puffs: 320, powder: 0.8, puffPx: 160, lumps: 0, banksShade: false },
        toys: { sparks: 60, smoke: 12, scraps: 36 },
        softest: 0.75,
        snow: 'plain',
      },
    },
    { id: 'medium', name: 'Medium', tier: phone },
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
        farm: { stubbleM: 46, bits: 600 },
        plow: { puffs: 1600, powder: 2.4, puffPx: 720, lumps: 640, banksShade: true },
        toys: { sparks: 420, smoke: 120, scraps: 480 },
        snow: 'fine',
        farShade: { px: 4096, reachM: 84, everyS: 1.5 },
        finish: {
          ...{ samples: 4, nearM: 0.3, wideM: 2, dark: 0.9, darkInside: 0.5 },
          ...{ spots: 16, handsM: 1.15, farM: 80 },
        },
      },
    },
  ],
  // The numbers are guesses until they've met a few real devices. `room` is what's left for the work itself, which a
  // menu has none of: a blower's plume or a plow's bank costs as much again as a yard with nothing going on in it.
  ladder: {
    version: 2,
    settle: { frames: 24, ms: 1500, firstMs: 3500 },
    frames: 9,
    room: 0.5,
    poorFps: 40,
    fine: { fps: 50, again: 2 },
    aimFps: { touch: 120, desk: 90 },
    againS: 120,
    backS: 30,
    idleS: 8,
    quicker: 0.6,
    strikes: 2,
    again: { days: 1, most: 32 },
    otherScreen: 1.4,
  },
  fadeS: 0.7,
} satisfies GameDataInput['graphics'];
