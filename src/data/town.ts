import type { GameDataInput } from './schema';

// Williamson's Landing, seen from above (metres). x runs east and z runs south. The main street runs
// north to south through 0, 0, where the middle street crosses it. Every house has one place here, so
// what stands round a yard is the same whichever yard they're looking from.
const plain = { w: 11, d: 7, h: 5.2, frontM: 19.5 };

export const town = {
  streets: [
    { id: 'main', runs: 'south', at: 0, from: -210, to: 88, walks: ['east', 'west'] },
    { id: 'back', runs: 'south', at: 126, from: -124, to: 88 },
    { id: 'top', runs: 'east', at: -210, from: -230, to: 300 },
    { id: 'upper', runs: 'east', at: -124, from: -70, to: 126 },
    { id: 'middle', runs: 'east', at: 0, from: -70, to: 126, walks: ['north'] },
    { id: 'lower', runs: 'east', at: 88, from: -70, to: 126, walks: ['north'] },
  ],
  sidewalk: { outM: 5.9, wideM: 1.3 },
  homes: [
    // The town hall, and the house with the brick porch across from it.
    { house: 'hall', street: 'main', side: 'east', at: -21, frontM: 14.5 },
    { house: 'brick', street: 'main', side: 'west', at: -27, frontM: 14.5 },
    // Next door to that, and set back a little further.
    { house: 'short', street: 'main', side: 'west', at: -53.5, frontM: 15.65 },
    // Just past the corner from the town hall.
    { house: 'steps', street: 'main', side: 'east', at: 21, frontM: 15.65 },
    // Round the corner, with a driveway onto the side street.
    { house: 'drive', street: 'middle', side: 'north', at: 98, frontM: 14.5 },
    // The first job is out at the edge of town, on the last street before the river.
    { house: 'single', street: 'lower', side: 'north', at: 64, frontM: 14.5 },
  ],
  others: [
    // The main street, west side, from the north.
    { street: 'main', side: 'west', at: -187, wall: 0xb9a98c, door: 0x37506e, roof: 0x4f4a48 },
    { street: 'main', side: 'west', at: -161, wall: 0x6b5240, door: 0x6d2f2f, roof: 0x5a3a30 },
    { street: 'main', side: 'west', at: -141, wall: 0x6b5240, door: 0xe7e2d5, roof: 0x3f5a48 },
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
  ].map((o) => ({ ...plain, ...o })) as NonNullable<GameDataInput['town']>['others'],
  woods: {
    seed: 'town-woods',
    perHa: 30,
    beltPerHa: 130,
    clearM: 8,
    lawns: [
      // Beside and behind the town hall.
      { x: 38, z: -66, w: 56, d: 66 },
      { x: 38, z: -20, w: 56, d: 26 },
    ],
  },
  seenM: 135,
} satisfies GameDataInput['town'];
