import type { GameDataInput } from './schema';

// Silly things to buy once Career's been beaten. None of them is the best way to clear a walk, and that's on purpose:
// what a firecracker digs up comes down all round the hole, some of it where they've just shoveled, and there's only ever
// one of theirs burning at a time. Thrown dead on every time, they still take longer than the red shovel over
// anything but powder, and never quite get there in deep or wet snow. To add another toy,
// give it an id (`toyId` in schema.ts), its numbers here, and a line in the shop (career.ts).
export const toys = {
  firecracker: {
    name: 'Firecrackers',
    short: 'Cracker',
    lightS: 0.45,
    fuseS: 3,
    dropS: 0.9,
    slowMps: 5.5,
    fastMps: 15,
    r: 0.035,
    bounce: 0.34,
    blast: {
      r: 0.78,
      digM: 0.42,
      clumps: 34,
      back: 0.15,
      outM: [0.7, 1.8],
      upMps: [2.6, 5.4],
      car: { m: 1.7, share: 0.7 },
      snowman: { headM: 1.9, allM: 1.05 },
      startlesM: 14,
      shove: { m: 2.2, mps: 3.4 },
    },
  },
} satisfies GameDataInput['toys'];
