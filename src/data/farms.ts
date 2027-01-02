import type { GameDataInput } from './schema';

// The farms out between the roads, in the town's own metres (town.ts). What's fenced off with boards is a field, and a field is there
// to drive in: the boards give way to anything with an engine. Nobody's lawn has a fence like that round it.

type Farms = NonNullable<GameDataInput['town']['farms']>;
type Line = Farms['lines'][number];

/** All round a field, with a gate this far along whichever sides have one. */
const round = (
  [x0, x1, z0, z1]: readonly [number, number, number, number],
  gates: Partial<Record<'north' | 'south' | 'west' | 'east', number[]>> = {},
  sides: readonly ('north' | 'south' | 'west' | 'east')[] = ['north', 'south', 'west', 'east'],
): Line[] =>
  sides.map((side) => {
    const along = side === 'north' || side === 'south';
    return {
      runs: along ? ('east' as const) : ('south' as const),
      at: { north: z0, south: z1, west: x0, east: x1 }[side],
      ...(along ? { from: x0, to: x1 } : { from: z0, to: z1 }),
      gates: gates[side] ?? [],
    };
  });

export const farms: Farms = {
  seed: 'town-farms',
  fence: {
    highM: 1.3,
    everyM: 3,
    gateM: 5.4,
    thickM: 0.05,
    postM: 0.075,
    // It costs them next to nothing to go through, but they feel it. Any slower than `fromMps`, and it only leans on it.
    fromMps: 0.25,
    slows: 0.045,
  },
  // The big round ones, left out where the baler dropped them.
  bale: { r: 0.78, wideM: 1.25, edgeM: 9 },
  corn: { rowM: 0.92, stalkM: 0.44 },
  // What's left of a crop pokes through in rows. There's hay lying on the others.
  fields: [
    // Between the two roads out.
    { x: -7, z: -456.5, w: 126, d: 133, grows: 'hay', bales: { rowM: 23, everyM: 25 } },
    { x: 119, z: -484, w: 122, d: 78, grows: 'corn' },
    { x: 55, z: -315.5, w: 250, d: 139, grows: 'corn' },
    // West of them, behind the farm with the camper in its barn.
    { x: -262, z: -454, w: 132, d: 139, grows: 'hay', bales: { rowM: 24, everyM: 27 } },
    { x: -122.5, z: -456, w: 61, d: 131, grows: 'hay', bales: { rowM: 21, everyM: 24 } },
    { x: -226, z: -313, w: 204, d: 130, grows: 'corn' },
    // East, as far as the trees.
    { x: 265, z: -467, w: 130, d: 113, grows: 'corn' },
    { x: 265, z: -309.5, w: 130, d: 127, grows: 'hay', bales: { rowM: 24, everyM: 26 } },
    // North of the highway, up against the woods.
    { x: -85, z: -566, w: 210, d: 39, grows: 'hay', bales: { rowM: 15, everyM: 27 } },
    { x: 222, z: -566, w: 190, d: 39, grows: 'corn' },
    // West of town, down to the river.
    { x: -211, z: -105, w: 238, d: 142, grows: 'hay', bales: { rowM: 25, everyM: 28 } },
    { x: -211, z: 28, w: 238, d: 108, grows: 'corn' },
    // And behind the houses on the back street.
    { x: 207, z: 41, w: 82, d: 86, grows: 'hay', bales: { rowM: 22, everyM: 24 } },
  ],
  lines: [
    ...round([-70, 56, -523, -390], { west: [-456], south: [30] }),
    ...round([58, 180, -523, -445], { north: [120], east: [-470] }),
    ...round([-70, 180, -385, -246], { west: [-300], east: [-330], north: [90] }),
    ...round([-328, -196, -523.5, -384.5], { north: [-262], east: [-430] }),
    ...round([-153, -92, -521.5, -390.5], { east: [-470], west: [-430] }),
    ...round([-328, -124, -378, -248], { east: [-262], north: [-170] }),
    ...round([200, 330, -523.5, -410.5], { west: [-440], north: [270] }),
    ...round([200, 330, -373, -246], { west: [-300] }),
    ...round([-190, 20, -585.5, -546.5], { south: [-60] }, ['south', 'west', 'east']),
    ...round([127, 317, -585.5, -546.5], { south: [200] }, ['south', 'west', 'east']),
    ...round([-330, -92, -176, -34], { east: [-90], north: [-230] }),
    ...round([-330, -92, -26, 82], { east: [30] }, ['north', 'west', 'east']),
    ...round([166, 248, -2, 84], { west: [44] }, ['north', 'west', 'east']),
  ],
  // Stacked two high, for the winter: the middle of the row, and how many there are along the bottom.
  stacks: [
    { x: 96, z: -437, runs: 'east', long: 8 },
    { x: -165, z: -392, runs: 'east', long: 6 },
    { x: 58, z: -566, runs: 'south', long: 7 },
  ],
  buildings: [
    // Off the second road out: a red barn, two silos, and the shed the tractor lives in.
    { is: 'barn', x: 126, z: -420, faces: 'south', w: 9.6, d: 13, h: 8.4 },
    { is: 'silo', x: 117.6, z: -424.6, faces: 'south', w: 4.4, d: 4.4, h: 12.5 },
    { is: 'silo', x: 112.6, z: -424.6, faces: 'south', w: 3.8, d: 3.8, h: 9.8 },
    { is: 'shed', x: 146, z: -426, faces: 'south', w: 15, d: 7, h: 4.3 },
    { is: 'tractor', x: 138, z: -409, faces: 'south', w: 2, d: 3.6, h: 2.3 },
    // Along the highway, on the far side of it.
    { is: 'barn', x: 42, z: -568, faces: 'south', w: 8.4, d: 11, h: 7.6 },
    { is: 'silo', x: 34.8, z: -572, faces: 'south', w: 4, d: 4, h: 11 },
    { is: 'shed', x: 101, z: -570, faces: 'south', w: 12, d: 6.4, h: 4 },
    // Out west of town, at the end of the upper street.
    { is: 'barn', x: -81, z: -146, faces: 'east', w: 8.8, d: 11.5, h: 7.8 },
    { is: 'silo', x: -84, z: -137.6, faces: 'east', w: 4.2, d: 4.2, h: 11.5 },
    // Over by the trees to the east.
    { is: 'shed', x: 228, z: -391, faces: 'west', w: 13, d: 6.6, h: 4.1 },
  ],
};
