import type { GameDataInput } from './schema';

// The houses to pick from. The first is the yard in yard.ts, just as it is. A house with a `yard` of
// its own has its own floor plan, and everything else in src/data stays the same for all of them.
export const houses = [
  { id: 'short', name: 'Short walk' },
  {
    id: 'steps',
    name: 'Long walk, porch steps',
    // Next door: in at the gate, across the lawn, up to the house, and four steps to the porch.
    yard: {
      seed: 'snow-day-yard',
      style: 'blue',
      walk: { minX: -11.35, maxX: 11.35, minZ: -9, maxZ: 8.6 },
      spawn: { x: -0.6, z: 8.45, yawDeg: 0, pitchDeg: -24 },
      boxes: {
        house: { x: -4.4, z: -10.75, w: 13.4, d: 6.5, h: 5.9 },
        porch: { x: -6.2, z: -6.65, w: 4.6, d: 1.7, h: 0.64 },
        garage: { x: 7.25, z: -9.6, w: 6.5, d: 7.2, h: 3.9 },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
        fenceWest: { x: -11.9, z: 0, w: 0.12, d: 19.2, h: 1.35 },
        fenceEast: { x: 11.9, z: 0, w: 0.12, d: 19.2, h: 1.35 },
        fenceSouthWest: { x: -6.75, z: 8.9, w: 10.4, d: 0.12, h: 1.05 },
        fenceSouth: { x: 2.425, z: 8.9, w: 4.15, d: 0.12, h: 1.05 },
        fenceSouthEast: { x: 10.9, z: 8.9, w: 2, d: 0.12, h: 1.05 },
      },
      posts: [
        { kind: 'pine', x: -10.4, z: 5.4, r: 0.3, h: 6.9 },
        { kind: 'pine', x: 10.3, z: 4.6, r: 0.25, h: 5.2 },
        { kind: 'pine', x: -10.5, z: -2.6, r: 0.2, h: 3.9 },
        { kind: 'bare', x: -4.2, z: 5, r: 0.2, h: 5.8 },
        { kind: 'mailbox', x: 3.9, z: 7.9, r: 0.12, h: 1.2 },
      ],
      driveway: { x: 7.25, z: 1.8, w: 5, d: 15.6, lessM: 0.02 },
      path: { x: -0.6, z: 4.3, w: 1.3, d: 7.2 },
      legs: [
        { x: -3.4, z: 1.35, w: 6.9, d: 1.3 },
        { x: -6.2, z: -1.5, w: 1.3, d: 4.4 },
      ],
      steps: { x: -6.2, z: -3.7, w: 1.7, rises: 4, riseM: 0.16, treadM: 0.36, topM: 1.02 },
      plowBank: { x: 7.25, z: 9.1, w: 5.2, d: 1.5, extraM: 0.62 },
      shovelSpots: [],
      snowman: { x: -2.4, z: -2.1, yawDeg: 14 },
    },
    // The frozen puddle is on the way in from the gate here too.
    iceAt: { x: -0.6, z: 4.9 },
  },
] satisfies GameDataInput['houses'];
