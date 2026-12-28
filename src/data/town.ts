import type { GameDataInput } from './schema';

// Williamson's Landing, seen from above (metres). x runs east and z runs south. The main street runs
// north to south through 0, 0, where the middle street crosses it. Every house has one place here, so
// what stands round a yard is the same whichever yard they're looking from. Two roads run from the top
// street out to the highway, one either side of the main street, round an open field. The store is out on
// the highway past the west one: from the brick porch it's left, right, left, and there on the right.
const plain = { w: 11, d: 7, h: 5.2 };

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
    { id: 'back', runs: 'south', at: 126, from: -124, to: 88, halfM: 2.6 },
    { id: 'top', runs: 'east', at: -210, from: -340, to: 422, halfM: 3.6 },
    { id: 'upper', runs: 'east', at: -124, from: -70, to: 126, halfM: 2.6 },
    { id: 'middle', runs: 'east', at: 0, from: -70, to: 126, halfM: 2.6, walks: ['north'] },
    { id: 'lower', runs: 'east', at: 88, from: -70, to: 126, halfM: 2.6, walks: ['north'] },
    { id: 'highway', runs: 'east', at: -535, from: -340, to: 422, halfM: 5 },
    { id: 'link', runs: 'south', at: -80, from: -535, to: -210, halfM: 3.4 },
    { id: 'farLink', runs: 'south', at: 190, from: -535, to: -210, halfM: 3.4 },
    // The loop out past the trees. Nobody's ploughed it.
    { id: 'spur', runs: 'south', at: 340, from: -210, to: -128, halfM: 2.6, snowed: true },
    { id: 'loopTop', runs: 'east', at: -128, from: 306, to: 374, halfM: 2.6, snowed: true },
    { id: 'loopEnd', runs: 'east', at: -52, from: 306, to: 374, halfM: 2.6, snowed: true },
    { id: 'loopWest', runs: 'south', at: 306, from: -128, to: -52, halfM: 2.6, snowed: true },
    { id: 'loopEast', runs: 'south', at: 374, from: -128, to: -52, halfM: 2.6, snowed: true },
  ],
  // Where the plough turned round. The snow it left there is too much for a car, or a person.
  closed: [
    { x: 340, z: -203.6, w: 13, d: 3.4, h: 1.75, faces: 'north' },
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
    // Round the corner, with a driveway onto the side street.
    { house: 'drive', street: 'middle', side: 'north', at: 98, frontM: 14.5 },
    // The first job is out at the edge of town, on the last street before the river.
    { house: 'single', street: 'lower', side: 'north', at: 64, frontM: 14.5 },
  ],
  others: [
    // The main street, west side, from the north.
    { street: 'main', side: 'west', at: -187, wall: 0xb9a98c, door: 0x37506e, roof: 0x4f4a48 },
    { street: 'main', side: 'west', at: -106, wall: 0xb8bfc9, door: 0x2f5d50, roof: 0x54505c },
    { street: 'main', side: 'west', at: -80, wall: 0x8fa583, door: 0x6d2f2f, roof: 0x4b4a55 },
    { street: 'main', side: 'west', at: 23, wall: 0xcbb68e, door: 0x37506e, roof: 0x4f4a48 },
    { street: 'main', side: 'west', at: 46, wall: 0xa9584a, door: 0xe7e2d5, roof: 0x4c4540 },
    { street: 'main', side: 'west', at: 68, wall: 0x7f9aa8, door: 0x3a5570, roof: 0x555a66 },
    // And the east side. Between the last two is the open lawn beside the town hall.
    { street: 'main', side: 'east', at: -188, wall: 0x5f7a62, door: 0xe7e2d5, roof: 0x4b4a55 },
    { street: 'main', side: 'east', at: -110, wall: 0x9aa0a6, door: 0x3a5570, roof: 0x54505c },
    { street: 'main', side: 'east', at: 47, wall: 0xb8bfc9, door: 0x6d2f2f, roof: 0x4c4540 },
    // Along the middle street.
    { street: 'middle', side: 'north', at: 71, wall: 0xcbb68e, door: 0x2f5d50, roof: 0x4b4a55 },
    { street: 'middle', side: 'south', at: 60, wall: 0x8fa583, door: 0x37506e, roof: 0x4f4a48 },
    { street: 'middle', side: 'south', at: 83, wall: 0xa9584a, door: 0xe7e2d5, roof: 0x555a66 },
    { street: 'middle', side: 'south', at: 106, wall: 0x7f9aa8, door: 0x6d2f2f, roof: 0x4c4540 },
    { street: 'middle', side: 'south', at: -48, wall: 0xb9a98c, door: 0x2f5d50, roof: 0x54505c },
    // Along the lower one, either side of the single wide.
    { street: 'lower', side: 'north', at: 38.5, wall: 0x7f9aa8, door: 0xe7e2d5, roof: 0x4b4a55 },
    { street: 'lower', side: 'north', at: 90, wall: 0xcbb68e, door: 0x3a5570, roof: 0x4c4540 },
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
    // Farmhouses out by the highway.
    { street: 'link', side: 'west', at: -330, wall: 0xe4e2da, door: 0x6d2f2f, roof: 0x4f4a48 },
    { street: 'farLink', side: 'east', at: -392, wall: 0xb0453a, door: 0xe7e2d5, roof: 0x555a66 },
    { street: 'highway', side: 'south', at: -174, wall: 0x9aa0a6, door: 0x2f5d50, roof: 0x54505c },
    { street: 'highway', side: 'north', at: 352, wall: 0xb9a98c, door: 0x37506e, roof: 0x4c4540 },
    // Round the loop, still snowed in.
    { street: 'loopWest', side: 'west', at: -108, wall: 0x7f9aa8, door: 0x6d2f2f, roof: 0x4b4a55 },
    { street: 'loopWest', side: 'west', at: -74, wall: 0xcbb68e, door: 0x37506e, roof: 0x4f4a48 },
    { street: 'loopEast', side: 'east', at: -108, wall: 0x8fa583, door: 0xe7e2d5, roof: 0x54505c },
    { street: 'loopEast', side: 'east', at: -74, wall: 0xa9584a, door: 0x2f5d50, roof: 0x4c4540 },
    { street: 'loopEnd', side: 'south', at: 324, wall: 0xb8bfc9, door: 0x3a5570, roof: 0x555a66 },
    { street: 'loopEnd', side: 'south', at: 358, wall: 0x5f7a62, door: 0xe7e2d5, roof: 0x4b4a55 },
  ].map((o) => ({ ...plain, frontM: o.street === 'main' ? 21.9 : 19.5, ...o })) as NonNullable<
    GameDataInput['town']
  >['others'],
  // Side by side by the corner of the upper street: one opens onto the sidewalk, and the other stands back
  // behind its concrete.
  landmarks: [
    {
      id: 'bar',
      name: 'Plowed Inn',
      // Out in the road, past the cars that are stuck there.
      stop: { x: -1, z: 14.7 },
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
    // The store by the highway, behind its lot, with a roof out front over the pumps.
    {
      ...{
        id: 'store',
        name: 'Store',
        stop: { x: -5, z: 13.5 },
        street: 'highway',
        side: 'north',
        at: -260,
        frontM: 33,
        w: 24,
        d: 13,
        h: 5.4,
      },
      posts: [
        { x: 7.4, z: 13.2, r: 0.35 },
        { x: 14.6, z: 13.2, r: 0.35 },
      ],
    },
    { id: 'welcome', street: 'link', side: 'east', at: -262, frontM: 7.4, w: 4.4, d: 0.3, h: 2.5 },
  ],
  pads: [
    { x: -8.7, z: -141, w: 7, d: 10.4 },
    { x: -258, z: -550.6, w: 42, d: 20.8 },
    // The lot beside the bar, cleared right to the edges, and nobody in it.
    { x: -14.5, z: -169.8, w: 19, d: 11.6, heapM: 0.55 },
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
  // Power poles down the west side only, and street lamps down the east. None stands in front of a yard.
  poles: {
    street: 'main',
    side: 'west',
    offM: 1.95,
    highM: 9.6,
    at: [-201, -177.4, -148.2, -131, -93, -66.8, -40.25, -13.4, 11, 35, 57, 80],
  },
  // The power comes in along the highway and down the nearer road.
  lines: [
    { street: 'highway', side: 'south', at: along(-326, 412, 44) },
    { street: 'link', side: 'west', at: along(-505, -240, 44) },
    { street: 'top', side: 'south', at: along(-320, 330, 50) },
  ].map((l) => ({ ...l, offM: 2.4, highM: 9.2 })) as GameDataInput['town']['lines'],
  lamps: {
    street: 'main',
    side: 'east',
    offM: 1.95,
    highM: 8.6,
    at: [-202, -172, -145, -117, -80, -36, -5.8, 35.5, 60, 81],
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
    ],
  },
  seenM: 215,
} satisfies GameDataInput['town'];
