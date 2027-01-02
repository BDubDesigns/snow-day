import type { GameDataInput } from './schema';

// The yard's floor plan (metres), drawn as if its house faced south: x runs east, z runs south, and the
// house is to the north. town.ts says where it really is, and which way it faces.
// Every box and post is both what you bump into and what the view builds its models from.
export const yard = {
  seed: 'snow-day-yard',
  walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 10 },
  spawn: { x: -3, z: 9.6, yawDeg: 0, pitchDeg: -24 },
  boxes: {
    house: { x: -3.75, z: -10.3, w: 14.5, d: 7.4, h: 5.4 },
    porch: { x: -3, z: -5.75, w: 5, d: 1.7, h: 0.48, open: true },
    // There's room to walk in behind the car, and shovel there.
    garage: { x: 7.25, z: -9.9, w: 6.5, d: 7.2, h: 3.9 },
    car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
    fenceWest: { x: -11.9, z: 0, w: 0.12, d: 19.2, h: 1.35 },
    fenceEast: { x: 11.9, z: 0, w: 0.12, d: 19.2, h: 1.35 },
    fenceSouthWest: { x: -7.95, z: 8.9, w: 8, d: 0.12, h: 1.05 },
    fenceSouth: { x: 1.225, z: 8.9, w: 6.55, d: 0.12, h: 1.05 },
    fenceSouthEast: { x: 10.9, z: 8.9, w: 2, d: 0.12, h: 1.05 },
  },
  // All down the left of the walk, and too tall to throw over without meaning to. So what comes off the walk
  // goes to the right, and the bank there keeps growing.
  blocks: [{ x: -4.2, z: 1.9, w: 0.8, d: 12.2, h: 1.6, on: 'wood', is: 'hedge' }],
  posts: [
    { kind: 'pine', x: -9.1, z: 1.9, r: 0.3, h: 6.6 },
    { kind: 'pine', x: 10.3, z: 4.6, r: 0.25, h: 5.2 },
    { kind: 'pine', x: -10.1, z: 6.6, r: 0.22, h: 4.3 },
    { kind: 'bare', x: -5.9, z: 4.4, r: 0.2, h: 5.4 },
    // Outside the fence, between the sidewalk and the street.
    { kind: 'mailbox', x: 4.2, z: 10.8, r: 0.12, h: 1.2 },
  ],
  driveway: { x: 7.25, z: 1.65, w: 5, d: 15.9, lessM: 0.02 },
  // From the steps out through the gate, and right up to the sidewalk.
  path: { x: -3, z: 2.46, w: 1.3, d: 13.28 },
  steps: {
    x: -3,
    z: -4.18,
    w: 1.5,
    rises: 2,
    riseM: 0.16,
    treadM: 0.36,
    topM: 0.36,
    rails: 'none',
  },
  sidewalk: { x: 0, z: 9.75, w: 190, d: 1.3, leftM: 0.02 },
  plowBank: { x: 7.25, z: 11.4, w: 5.2, d: 1.5, extraM: 0.62 },
  // Shovels lying about to pick up. None for now: each job hands you one.
  shovelSpots: [],
  snowman: { x: 1.2, z: 0.6, yawDeg: -26, kind: 'tall' },
} satisfies GameDataInput['yard'];

// The road past every yard. The snow you can move runs over the bank the plough left and right across it,
// so whatever's pushed out there stays. What the plough left on it is driven flat, and next to nothing.
// `z` is how far the first house is from the middle of it, and `halfM` how wide it's ploughed there. The town
// has every other street's.
export const street = {
  z: 18.05,
  halfM: 5,
  shoulderM: 0.6,
  leftM: 0.02,
  bank: { offM: 1.1, wideM: 0.55, extraM: 0.45 },
} satisfies GameDataInput['street'];
