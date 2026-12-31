import type { GameDataInput } from './schema';

// Behind the main screen: a slow look round the places there are to shovel and plow, once round the clock from one evening
// to the next. A spot is how far to the right, how high, and how far toward the street, from the middle of whatever
// it's `at`. In the town's own metres it's east, up and south.
export const tour = {
  holdS: 12,
  meltS: 1.8,
  waitS: 7,
  underS: 1.5,
  workMs: 16,
  // A phone lets go of a yard once it's out of sight. A computer has room for them all.
  lean: { touch: true, desk: false },
  menu: { px: 344, most: 0.42 },
  places: [
    {
      // The town hall, from over the road by the brick porch.
      id: 'hall',
      hour: 'evening',
      fovDeg: 44,
      eye: [
        [-12, 6, 6],
        [-8, 5, -4],
        [-4, 4, -10],
      ],
      to: [
        [17, 4.4, -22],
        [17, 4.8, -23],
      ],
    },
    {
      id: 'single',
      at: 'single',
      near: ['single'],
      hour: 'morning',
      fovDeg: 44,
      eye: [
        [-3.4, 1.5, 9.5],
        [-1, 1.7, 11],
        [3.4, 2.1, 9.8],
      ],
      to: [
        [-1.8, 1.3, 0],
        [-1.6, 1.3, 0],
      ],
    },
    {
      // Up the back street, one of the two there are to plow.
      id: 'sides',
      hour: 'midday',
      fovDeg: 44,
      eye: [
        [121.6, 1.7, 40],
        [122.4, 2.4, 42],
        [127.4, 3.4, 43],
      ],
      to: [
        [126.4, 1.2, 26],
        [125.6, 1.4, 20],
      ],
      truck: { x: 127, z: 27, yawDeg: 176 },
    },
    {
      id: 'drive',
      at: 'drive',
      near: ['drive'],
      hour: 'midday',
      fovDeg: 44,
      eye: [
        [12.4, 2.4, 11],
        [9, 2.4, 12],
        [3.4, 2.2, 10.6],
      ],
      to: [
        [6, 1, -2],
        [5.6, 1.1, -3],
      ],
    },
    {
      id: 'hens',
      at: 'hens',
      near: ['hens'],
      hour: 'afternoon',
      fovDeg: 44,
      eye: [
        [2.2, 1.4, 2.6],
        [5, 2.6, 4.4],
        [8.8, 1.8, 1.4],
      ],
      to: [
        [7.4, 1, -5.4],
        [7, 1, -5.6],
      ],
    },
    {
      // The drift nobody gets past without the big blower.
      id: 'gate',
      hour: 'afternoon',
      fovDeg: 42,
      eye: [
        [326, 2.2, -221],
        [331, 2.8, -223],
        [337, 4, -224],
      ],
      to: [
        [339, 1.6, -194],
        [337.2, 2, -190],
      ],
      truck: { x: 334.6, z: -212, yawDeg: 140 },
    },
    {
      id: 'maple',
      at: 'ring',
      near: ['ring'],
      hour: 'evening',
      fovDeg: 50,
      eye: [
        [-5.6, 2.2, 10.6],
        [0, 3.2, 12.4],
        [6.4, 2.6, 10],
      ],
      to: [
        [0, 1.8, -1],
        [0, 1.8, -1],
      ],
    },
    {
      id: 'manor',
      at: 'manor',
      near: ['manor'],
      hour: 'evening',
      fovDeg: 48,
      eye: [
        [-6, 2, 17],
        [0, 3, 19],
        [5, 4.6, 16],
      ],
      to: [
        [0, 3.6, -4],
        [0, 3.6, -4],
      ],
    },
  ],
} satisfies GameDataInput['tour'];
