import type { GameDataInput } from './schema';

// Whoever's snowed in, and drives off once they've been dug out: three cars in front of the bar, a camper in a barn, and a
// doctor who's late for the clinic. Each stands in the metres of the yard it's in, and goes from one spot to the next in the
// town's own. What comes of that is for good (career.ts, `helped`), so the cars are in the lot from the next morning on.
const car = { w: 1.72, d: 4.3 };
/** Down the main street, and out of sight round the corner at the bottom of it. */
const toWork: [number, number][] = [
  [-2.2, -130],
  [-2.2, -6],
  [-2.2, 74],
  [6, 87],
  [70, 88],
  [126, 88],
];

export const leavers = {
  // How they go: how hard they pull away (m/s²), how fast at most (m/s), how tight they turn (m), and how far ahead of
  // themselves they look for the way (m).
  pullMps2: 1.5,
  topMps: 8.5,
  turnM: 4.9,
  lookM: 3.4,
  /** They wait for anybody this near in front of them (m), and lean on the horn about this often while they do (s). */
  waitM: 3.2,
  honkS: 3.5,
  /** The camper's doors take this long to open (s). */
  doorsS: 2.6,
  // All of them point down the street, the way they came in. The one in front goes first, and the next once it's out of the way.
  who: [
    {
      id: 'blue',
      house: 'bar',
      line: 'path',
      look: { is: 'car', paint: 0x4d6f8c, tag: 0xd8433a },
      size: car,
      stands: { x: -4.1, z: 11.95, noseDeg: 90 },
      goes: toWork,
      afterS: 2.2,
      later: { x: 18.1, z: 2.83, noseDeg: -90 },
    },
    {
      id: 'yellow',
      house: 'bar',
      line: 'second',
      look: { is: 'car', paint: 0xc79a3c },
      size: car,
      stands: { x: 1, z: 11.95, noseDeg: 90 },
      goes: toWork,
      afterS: 4.6,
      later: { x: 18.1, z: 0.07, noseDeg: -90 },
    },
    {
      // It's his trunk that the firecrackers come out of, at night (core/trunk.ts). So he's the one on the end, and it
      // points out at whoever walks into the lot.
      id: 'red',
      house: 'bar',
      line: 'third',
      look: { is: 'car', paint: 0x9c3b32, tag: 0xff8a2a },
      size: car,
      stands: { x: 6.1, z: 11.95, noseDeg: 90 },
      goes: toWork,
      afterS: 7,
      later: { x: 17.9, z: -5.43, noseDeg: -90 },
      sells: 'firecracker',
    },
    {
      id: 'camper',
      house: 'barn',
      look: { is: 'camper' },
      size: { w: 2.02, d: 5.1 },
      stands: { x: 6.6, z: -5.2, noseDeg: 0 },
      // Straight down the tracks, and then right, for the highway and somewhere warm.
      goes: [
        [-86.8, -357.6],
        [-81, -360.6],
        [-78.3, -369],
        [-78.3, -400],
        [-78.3, -522],
        [-72, -533],
        [20, -533.4],
      ],
      afterS: 3.6,
    },
    {
      // Nose to the road, with the town plow's wall across the end of the driveway. Out and away past the town hall.
      id: 'doctor',
      house: 'steps',
      line: 'door',
      only: 'clinic',
      look: { is: 'car', paint: 0x2f5d50 },
      size: car,
      stands: { x: 7.25, z: 6.35, noseDeg: 0 },
      goes: [[3.4, 28.25], [-2.2, 34.5], ...toWork.slice(2)],
      afterS: 2.4,
    },
  ],
} satisfies GameDataInput['leavers'];
