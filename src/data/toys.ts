import type { GameDataInput } from './schema';

// Silly things to buy, a pocketful at a time. None of them is the best way to clear a walk, and that's on purpose: what
// a firecracker digs up comes down all round the hole, some of it where they've just been, there's only ever one of
// theirs burning at a time, and each costs a dollar. But anybody can do a job how they want (Brandon, Jan 1), so they do
// get all the way there, in any snow (tests/bangs.ts throws them): a walk takes about as many dollars' worth as it pays. To add another toy,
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
      r: 0.88,
      digM: 0.5,
      dusts: { by: 1.6, m: 0.035 },
      cracks: 0.85,
      mist: 0.4,
      clumps: 34,
      back: 0.03,
      outM: [1.2, 3.6],
      upMps: [2.6, 5.4],
      car: { m: 1.7, share: 0.7 },
      snowman: { headM: 1.5, allM: 0.85 },
      startlesM: 14,
      shove: { m: 2.2, mps: 3.4 },
    },
  },
} satisfies GameDataInput['toys'];
