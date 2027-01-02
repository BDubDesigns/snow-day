import { farms } from './farms';
import type { GameDataInput } from './schema';

// Williamson's Landing, seen from above (metres). x runs east and z runs south. The main street runs
// north to south through 0, 0, where the middle street crosses it. Every house has one place here, so
// what stands round a yard is the same whichever yard they're looking from. Two roads run from the top
// street out to the highway, one either side of the main street, round an open field. The store is out on
// the highway past the west one: from the brick porch it's left, right, left, and there on the right.
const plain = { w: 11, d: 7, h: 5.2 };
/** A farmhouse, out by its barn. */
const farmhouse = { farm: true, w: 10, d: 7.6, h: 8.4, frontM: 19.5 };
const grand = { grand: true, w: 21, d: 11, h: 11.4, frontM: 23.5 };

/** How far back from the middle of its street a plain house stands, for the streets in the middle of town (m). */
const BACK_M: Record<string, number> = {
  ...{ main: 21.9, back: 20.3, upper: 20.3, middle: 20.3, lower: 20.3 },
};

type Posts = NonNullable<GameDataInput['town']['landmarks'][number]['posts']>;

/** A spot every so often from one to the other. */
const along = (from: number, to: number, everyM: number): number[] =>
  Array.from({ length: Math.floor((to - from) / everyM) + 1 }, (_, i) => from + i * everyM);

export const town = {
  seed: 'town-snow',
  name: "Williamson's Landing",
  walk: { minX: -350, maxX: 432, minZ: -590, maxZ: 108 },
  // The square the map shows.
  map: { minX: -354, minZ: -640, sideM: 790 },
  streets: [
    { id: 'main', runs: 'south', at: 0, from: -210, to: 88, halfM: 5, walks: ['east', 'west'] },
    { id: 'back', runs: 'south', at: 126, from: -124, to: 88, halfM: 3.4, hired: true },
    { id: 'top', runs: 'east', at: -210, from: -340, to: 422, halfM: 3.6 },
    { id: 'upper', runs: 'east', at: -124, from: -70, to: 126, halfM: 3.4, hired: true },
    { id: 'middle', runs: 'east', at: 0, from: -70, to: 126, halfM: 3.4, walks: ['north'] },
    { id: 'lower', runs: 'east', at: 88, from: -70, to: 126, halfM: 3.4, walks: ['north'] },
    { id: 'highway', runs: 'east', at: -535, from: -340, to: 422, halfM: 5 },
    { id: 'link', runs: 'south', at: -80, from: -535, to: -210, halfM: 3.4 },
    { id: 'farLink', runs: 'south', at: 190, from: -535, to: -210, halfM: 3.4 },
    // Across from the loop, where the plough turns round.
    { id: 'turnout', runs: 'south', at: 340, from: -221, to: -210, halfM: 2.6 },
    // The loop out past the trees. Nobody's ploughed it.
    { id: 'spur', runs: 'south', at: 340, from: -210, to: -128, halfM: 2.6, snowed: true },
    { id: 'loopTop', runs: 'east', at: -128, from: 306, to: 374, halfM: 2.6, snowed: true },
    { id: 'loopEnd', runs: 'east', at: -52, from: 306, to: 374, halfM: 2.6, snowed: true },
    { id: 'loopWest', runs: 'south', at: 306, from: -128, to: -52, halfM: 2.6, snowed: true },
    { id: 'loopEast', runs: 'south', at: 374, from: -128, to: -52, halfM: 2.6, snowed: true },
  ],
  // Where the plough turned round. The snow it left there is too much for a car, or a person. On the way in to the loop
  // it's blown into one long drift behind that, right through the gate.
  closed: [
    { x: 340, z: -182.6, w: 9, d: 46, h: 1.9, faces: 'north', gives: true },
    { x: -342, z: -210, w: 4, d: 14, h: 1.7, faces: 'east' },
    { x: 424, z: -210, w: 4, d: 14, h: 1.7, faces: 'west' },
    { x: -342, z: -535, w: 4, d: 17, h: 1.7, faces: 'east' },
    { x: 424, z: -535, w: 4, d: 17, h: 1.7, faces: 'west' },
  ],
  sidewalk: { offM: 3.3, wideM: 1.3 },
  homes: [
    // The town hall, and the house with the brick porch across from it.
    { house: 'hall', street: 'main', side: 'east', at: -21, frontM: 16.9 },
    { house: 'brick', street: 'main', side: 'west', at: -27, frontM: 16.9 },
    // Next door to that, and set back a little further.
    { house: 'short', street: 'main', side: 'west', at: -53.5, frontM: 18.05 },
    // Just past the corner from the town hall.
    { house: 'steps', street: 'main', side: 'east', at: 21, frontM: 18.05 },
    // Over the road from there, side by side.
    { house: 'side', street: 'main', side: 'west', at: 23, frontM: 16.9 },
    { house: 'ring', street: 'main', side: 'west', at: 48.6, frontM: 16.9 },
    // Next door to the hedge, with a woodshed.
    { house: 'shed', street: 'main', side: 'west', at: -80, frontM: 16.9 },
    // The Grange hall, two along from the town hall.
    { house: 'grange', street: 'main', side: 'east', at: 47, frontM: 16.9 },
    // Next door to the driveway round the corner, and a good deal wider.
    { house: 'double', street: 'middle', side: 'north', at: 71, frontM: 15.3 },
    // Next door to the first job, with hens out the side.
    { house: 'hens', street: 'lower', side: 'north', at: 89.6, frontM: 15.3 },
    // Round the corner, with a driveway onto the side street.
    { house: 'drive', street: 'middle', side: 'north', at: 98, frontM: 15.3 },
    // The first job is out at the edge of town, on the last street before the river.
    { house: 'single', street: 'lower', side: 'north', at: 64, frontM: 15.3 },
    // The biggest of them all, in the middle of the loop. The road in from the gate runs straight at its front door.
    { house: 'manor', street: 'loopTop', side: 'south', at: 340, frontM: 24 },
    // Out in front of the bar, where three cars got plowed in.
    { house: 'bar', street: 'main', side: 'west', at: -154.5, frontM: 16.4, before: 'bar' },
    // A farm on the way out to the store, with a camper in its barn.
    { house: 'barn', street: 'link', side: 'west', at: -351, frontM: 16 },
  ],
  others: [
    // The main street, west side, from the north.
    { street: 'main', side: 'west', at: -187, wall: 0xb9a98c, door: 0x37506e, roof: 0x4f4a48 },
    { street: 'main', side: 'west', at: -106, wall: 0xb8bfc9, door: 0x2f5d50, roof: 0x54505c },
    { street: 'main', side: 'west', at: 68, wall: 0x7f9aa8, door: 0x3a5570, roof: 0x555a66 },
    // And the east side. Between the last two is the open lawn beside the town hall.
    { street: 'main', side: 'east', at: -188, wall: 0x5f7a62, door: 0xe7e2d5, roof: 0x4b4a55 },
    { street: 'main', side: 'east', at: -110, wall: 0x9aa0a6, door: 0x3a5570, roof: 0x54505c },
    // Along the middle street.
    { street: 'middle', side: 'south', at: 60, wall: 0x8fa583, door: 0x37506e, roof: 0x4f4a48 },
    { street: 'middle', side: 'south', at: 83, wall: 0xa9584a, door: 0xe7e2d5, roof: 0x555a66 },
    { street: 'middle', side: 'south', at: 106, wall: 0x7f9aa8, door: 0x6d2f2f, roof: 0x4c4540 },
    { street: 'middle', side: 'south', at: -48, wall: 0xb9a98c, door: 0x2f5d50, roof: 0x54505c },
    // Between home and the first job. They do their own walk.
    { street: 'lower', side: 'north', at: 35.5, wall: 0xa9584a, door: 0x2f5d50, roof: 0x4f4a48 },
    // The far side of the back street, and up by the upper one.
    { street: 'back', side: 'east', at: -92, wall: 0xb8bfc9, door: 0x6d2f2f, roof: 0x4f4a48 },
    { street: 'back', side: 'east', at: -56, wall: 0x8fa583, door: 0xe7e2d5, roof: 0x555a66 },
    { street: 'back', side: 'east', at: -22, wall: 0xa9584a, door: 0x2f5d50, roof: 0x54505c },
    { street: 'back', side: 'east', at: 26, wall: 0x7f9aa8, door: 0x37506e, roof: 0x4c4540 },
    { street: 'back', side: 'east', at: 62, wall: 0xcbb68e, door: 0x6d2f2f, roof: 0x4b4a55 },
    { street: 'upper', side: 'south', at: 62, wall: 0xb9a98c, door: 0x37506e, roof: 0x4f4a48 },
    { street: 'upper', side: 'south', at: 92, wall: 0x9aa0a6, door: 0x6d2f2f, roof: 0x555a66 },
    // Along the top street, on the way out of town.
    { street: 'top', side: 'north', at: -46, wall: 0xa9b7a0, door: 0x6d2f2f, roof: 0x4f4a48 },
    { street: 'top', side: 'north', at: 24, wall: 0xc4b59a, door: 0x2f5d50, roof: 0x54505c },
    { street: 'top', side: 'north', at: 104, wall: 0x7f9aa8, door: 0xe7e2d5, roof: 0x4b4a55 },
    { street: 'top', side: 'south', at: 158, wall: 0xa9584a, door: 0x37506e, roof: 0x4c4540 },
    { street: 'top', side: 'south', at: 206, wall: 0xb8bfc9, door: 0x3a5570, roof: 0x4f4a48 },
    { street: 'top', side: 'south', at: 292, wall: 0x8fa583, door: 0xe7e2d5, roof: 0x555a66 },
    { street: 'top', side: 'north', at: 312, wall: 0xcbb68e, door: 0x6d2f2f, roof: 0x4b4a55 },
    { street: 'top', side: 'south', at: -108, wall: 0x9aa0a6, door: 0x6d2f2f, roof: 0x4c4540 },
    { street: 'top', side: 'north', at: -146, wall: 0xb0453a, door: 0xe7e2d5, roof: 0x555a66 },
    { street: 'top', side: 'south', at: -196, wall: 0xcbb68e, door: 0x2f5d50, roof: 0x4b4a55 },
    { street: 'top', side: 'north', at: -246, wall: 0xb8bfc9, door: 0x37506e, roof: 0x4f4a48 },
    // Farmhouses out by the highway, besides the one with the barn.
    { street: 'farLink', side: 'east', at: -392, wall: 0xb0453a, door: 0xe7e2d5, roof: 0x555a66 },
    { street: 'highway', side: 'south', at: -174, wall: 0x9aa0a6, door: 0x2f5d50, roof: 0x54505c },
    { street: 'highway', side: 'north', at: 352, wall: 0xb9a98c, door: 0x37506e, roof: 0x4c4540 },
    // Out of town there's a tall white one to every farm or so.
    {
      ...farmhouse,
      street: 'farLink',
      side: 'west',
      at: -404,
      wall: 0xe9e6dc,
      door: 0x6d2f2f,
      roof: 0x4f4a48,
    },
    {
      ...farmhouse,
      street: 'highway',
      side: 'north',
      at: 78,
      wall: 0xe4e0d2,
      door: 0x2f5d50,
      roof: 0x54505c,
    },
    {
      ...farmhouse,
      street: 'link',
      side: 'west',
      at: -288,
      wall: 0xc9d2d6,
      door: 0x37506e,
      roof: 0x4b4a55,
    },
    {
      ...farmhouse,
      street: 'upper',
      side: 'north',
      at: -56,
      wall: 0xe6e1cf,
      door: 0x3a5570,
      roof: 0x4c4540,
    },
    // And plain ones wherever there was nothing between two others.
    {
      street: 'upper',
      side: 'north',
      at: 44,
      w: 12.5,
      wall: 0xa9b7a0,
      door: 0x6d2f2f,
      roof: 0x4f4a48,
    },
    { street: 'upper', side: 'north', at: 76, wall: 0xa9584a, door: 0xe7e2d5, roof: 0x4b4a55 },
    {
      street: 'upper',
      side: 'north',
      at: 107,
      w: 9.5,
      h: 5.6,
      wall: 0xcbb68e,
      door: 0x37506e,
      roof: 0x54505c,
    },
    {
      street: 'upper',
      side: 'south',
      at: 36,
      w: 9.5,
      wall: 0x7f9aa8,
      door: 0xe7e2d5,
      roof: 0x4c4540,
    },
    {
      street: 'upper',
      side: 'south',
      at: -49,
      w: 12,
      wall: 0x8fa583,
      door: 0x6d2f2f,
      roof: 0x555a66,
    },
    {
      street: 'middle',
      side: 'north',
      at: -50,
      w: 10,
      h: 5.5,
      wall: 0xb0453a,
      door: 0xe7e2d5,
      roof: 0x4f4a48,
    },
    {
      street: 'back',
      side: 'west',
      at: -74,
      w: 10,
      wall: 0xc4b59a,
      door: 0x2f5d50,
      roof: 0x4b4a55,
    },
    {
      street: 'back',
      side: 'west',
      at: 47,
      w: 9,
      h: 5.5,
      wall: 0xb8bfc9,
      door: 0x37506e,
      roof: 0x54505c,
    },
    {
      street: 'top',
      side: 'south',
      at: 62,
      w: 12.5,
      wall: 0xcbb68e,
      door: 0x3a5570,
      roof: 0x555a66,
    },
    {
      street: 'top',
      side: 'south',
      at: 110,
      w: 9.5,
      h: 5.6,
      wall: 0x5f7a62,
      door: 0xe7e2d5,
      roof: 0x4f4a48,
    },
    {
      street: 'top',
      side: 'south',
      at: 248,
      w: 12,
      wall: 0xa9b7a0,
      door: 0x2f5d50,
      roof: 0x4b4a55,
    },
    {
      street: 'top',
      side: 'north',
      at: 64,
      w: 9.5,
      h: 5.6,
      wall: 0xb0453a,
      door: 0xe7e2d5,
      roof: 0x4c4540,
    },
    {
      street: 'top',
      side: 'north',
      at: 146,
      w: 12.5,
      wall: 0xb9a98c,
      door: 0x37506e,
      roof: 0x54505c,
    },
    { street: 'top', side: 'north', at: 236, wall: 0x9aa0a6, door: 0x6d2f2f, roof: 0x4b4a55 },
    {
      street: 'top',
      side: 'north',
      at: 274,
      w: 9.5,
      h: 5.6,
      wall: 0x8fa583,
      door: 0xe7e2d5,
      roof: 0x4f4a48,
    },
    {
      street: 'top',
      side: 'north',
      at: -198,
      w: 12,
      wall: 0x7f9aa8,
      door: 0x6d2f2f,
      roof: 0x54505c,
    },
    {
      street: 'top',
      side: 'north',
      at: -296,
      w: 9.5,
      h: 5.6,
      wall: 0xa9584a,
      door: 0xe7e2d5,
      roof: 0x4c4540,
    },
    { street: 'top', side: 'south', at: -262, wall: 0xa9b7a0, door: 0x37506e, roof: 0x555a66 },
    {
      street: 'highway',
      side: 'south',
      at: 362,
      w: 12.5,
      wall: 0xc4b59a,
      door: 0x2f5d50,
      roof: 0x4f4a48,
    },
    // The big ones, behind the hedge. The first two are the nearest to the gate, with their backs to the town.
    {
      ...grand,
      street: 'loopTop',
      side: 'north',
      at: 303,
      wall: 0xb9ab95,
      door: 0x2f3f38,
      roof: 0x3d4149,
    },
    {
      ...grand,
      street: 'loopTop',
      side: 'north',
      at: 377,
      wall: 0xa7a59f,
      door: 0x6d2f2f,
      roof: 0x443f45,
    },
    {
      ...grand,
      street: 'loopWest',
      side: 'west',
      at: -84,
      wall: 0xcdc6b6,
      door: 0x37506e,
      roof: 0x39424a,
    },
    {
      ...grand,
      street: 'loopEast',
      side: 'east',
      at: -84,
      wall: 0xb3a28a,
      door: 0x2f5d50,
      roof: 0x3f3b41,
    },
    {
      ...grand,
      street: 'loopEnd',
      side: 'south',
      at: 318,
      wall: 0xaaa49a,
      door: 0x3a2f2a,
      roof: 0x3d4149,
    },
    {
      ...grand,
      street: 'loopEnd',
      side: 'south',
      at: 362,
      wall: 0xc6b79c,
      door: 0x37506e,
      roof: 0x433d3a,
    },
  ].map((o) => ({ ...plain, frontM: BACK_M[o.street] ?? 19.5, ...o })) as NonNullable<
    GameDataInput['town']
  >['others'],
  // Side by side by the corner of the upper street: one opens onto the sidewalk, and the other stands back
  // behind its concrete.
  landmarks: [
    {
      id: 'bar',
      name: 'Plowed Inn',
      // At the side of the road by the way in to the lot, behind the cars that are stuck there and out of their way.
      stop: { x: 14.2, z: 12.7 },
      street: 'main',
      side: 'west',
      at: -154.5,
      frontM: 16.4,
      w: 11,
      d: 14,
      h: 5.1,
      // Its two signs by the lot: the one with their motto, and the one for the parking.
      posts: [
        { x: 6.1, z: 6.3, r: 0.12 },
        { x: 9.1, z: 6.3, r: 0.12 },
        { x: 21.9, z: 6.3, r: 0.08 },
      ],
    },
    {
      id: 'station',
      name: 'Fire station',
      street: 'main',
      side: 'west',
      at: -141,
      frontM: 26.5,
      w: 12,
      d: 29,
      h: 5.5,
    },
    // The store by the highway, on the corner of its lot, with a roof over the pumps off to one side.
    {
      ...{
        id: 'store',
        name: 'Store',
        stop: { x: 5.6, z: 16.2, nose: 'in' },
        street: 'highway',
        side: 'north',
        at: -260,
        frontM: 36.5,
        w: 26,
        d: 20,
        h: 7.7,
      },
      posts: [
        // What holds the roof up over the walk, along the front and down the side.
        ...[-12.9, -7.6, -2.3, 3, 8.2].map((x) => ({ x, z: 12.15, r: 0.2, is: 'leg' })),
        ...[12.15, 6.8, 1.4, -4, -9.4].map((z) => ({ x: 15.15, z, r: 0.2, is: 'leg' })),
        { x: -13.6, z: 23.6, r: 0.35, is: 'pump' },
        { x: -6.4, z: 23.6, r: 0.35, is: 'pump' },
        // The ice chest round the side, the carts by the door, and a table on the walk.
        ...[2.4, 3.3].map((z) => ({ x: 13.5, z, r: 0.45, is: 'thing' })),
        ...[6, 6.9, 7.6].map((x) => ({ x, z: 10.45, r: 0.34, is: 'thing' })),
        ...[-6, -5].map((x) => ({ x, z: 10.95, r: 0.6, is: 'thing' })),
        // The little picnic shelter past the end of the lot.
        ...[-2.1, 2.1].flatMap((x) => [-1.6, 1.6].map((z) => ({ x: 32 + x, z: z - 4, r: 0.16 }))),
        { x: 32, z: -4, r: 0.9 },
      ] as Posts,
    },
    // Their own house, over at the quiet end of the first job's street, with nobody they work for next door: a low one with a
    // garage on the end, and whatever they drive backed up to it.
    {
      id: 'home',
      name: 'Home',
      stop: { x: 4.05, z: 7.25, nose: 'out' },
      street: 'lower',
      side: 'north',
      at: -46,
      frontM: 17.7,
      w: 17.2,
      d: 7.6,
      h: 4.6,
      // The porch, which nobody has a reason to go up on.
      posts: [
        { x: -0.35, z: 5.15, r: 0.7, is: 'leg' },
        { x: 1.75, z: 5.15, r: 0.7, is: 'leg' },
      ],
    },
    { id: 'welcome', street: 'link', side: 'east', at: -262, frontM: 7.4, w: 4.4, d: 0.3, h: 2.5 },
  ],
  pads: [
    { x: -8.7, z: -141, w: 7, d: 10.4 },
    // The store's lot: out front as far as the road, round the side of it, and the concrete under it all.
    { x: -256, z: -550.6, w: 46, d: 20.8, tar: true },
    { x: -240, z: -571, w: 14, d: 20.4, tar: true },
    { x: -258.75, z: -570.25, w: 28.5, d: 22.5 },
    // The driveway at home, from the road to the back of the garage.
    { x: -40.7, z: 75.65, w: 6.1, d: 18.1, heapM: 0.35 },
    // The lot beside the bar, cleared right to the edges, and nobody in it.
    { x: -14.5, z: -169.8, w: 19, d: 11.6, heapM: 0.55 },
    // The end of the drive to the big house, from the road to where its yard begins.
    { x: 340, z: -124.55, w: 3.6, d: 3.5, snowed: true },
  ],
  // Rosewater Ln, fenced off from the rest of town. The gate's in the middle of the drift.
  grounds: [
    {
      name: 'Rosewater Ln',
      ...{ x: 340, z: -93, w: 156, d: 166 },
      street: 'spur',
      gapM: 8.4,
      hedge: { highM: 4.3, wideM: 1.5, everyM: 1.15 },
      fence: { highM: 1.75, outM: 1.5 },
      posts: { sideM: 1.3, highM: 3.5 },
    },
  ],
  // They all left their cars out front instead, and then the plough came by.
  parked: [
    {
      street: 'main',
      side: 'west',
      at: [-160.6, -155.5, -150.4],
      inM: 0.55,
      roundM: 2.1,
      heapM: 0.75,
    },
  ],
  // The hill's right behind the store.
  hills: [{ x: -250, z: -650, w: 330, d: 118, h: 30 }],
  // Power poles down the west side only, and street lamps down the east. None stands in front of a yard.
  poles: {
    street: 'main',
    side: 'west',
    offM: 1.95,
    highM: 9.6,
    at: [-201, -177.4, -148.2, -131, -93, -66.8, -40.25, -13.4, 9.6, 35.8, 62, 80],
  },
  // The power comes in along the highway and down the nearer road. Out of town both ways the poles go on past where the
  // road's shut, as far as anybody can see from there.
  lines: [
    { street: 'highway', side: 'south', at: along(-502, 588, 44) },
    { street: 'link', side: 'west', at: along(-505, -240, 44) },
    { street: 'top', side: 'south', at: along(-520, 580, 50) },
  ].map((l) => ({ ...l, offM: 2.4, highM: 9.2 })) as GameDataInput['town']['lines'],
  tieM: 50,
  lamps: {
    street: 'main',
    side: 'east',
    offM: 1.95,
    highM: 8.6,
    at: [-202, -172, -145, -117, -80, -36, -5.8, 34, 60, 79.6],
  },
  woods: {
    seed: 'town-woods',
    clearM: 5.5,
    // Each patch of it has so many to a hectare. The first is the town, thick only along the river.
    areas: [
      { x: 20, z: -61, w: 740, d: 728, perHa: 30, beltZ: 99, beltPerHa: 130 },
      { x: 206, z: -114, w: 112, d: 150, perHa: 120 },
      { x: 340, z: 12, w: 180, d: 90, perHa: 110 },
      { x: 450, z: -150, w: 120, d: 380, perHa: 90 },
      { x: 40, z: -650, w: 960, d: 160, perHa: 70 },
      // Thick on the hill behind the store.
      { x: -250, z: -622, w: 316, d: 58, perHa: 330, tall: 1.7 },
      { x: -410, z: -330, w: 120, d: 480, perHa: 90 },
      { x: 460, z: -430, w: 280, d: 270, perHa: 55 },
    ],
    lawns: [
      // The field between the roads out, and the one across the road from it.
      { x: 55, z: -372, w: 236, d: 290 },
      { x: -215, z: -400, w: 230, d: 230 },
      // Beside and behind the town hall.
      { x: 38, z: -66, w: 56, d: 66 },
      { x: 38, z: -20, w: 56, d: 26 },
      // Along the hedge round Rosewater Ln, both sides of it, and up the road in from the gate.
      { x: 340, z: -176, w: 168, d: 12 },
      { x: 340, z: -10, w: 168, d: 12 },
      { x: 262, z: -93, w: 12, d: 178 },
      { x: 418, z: -93, w: 12, d: 178 },
      { x: 340, z: -150, w: 40, d: 60 },
    ],
  },
  farms,
  seenM: 215,
} satisfies GameDataInput['town'];
