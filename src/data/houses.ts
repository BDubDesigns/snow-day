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
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 8.6 },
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
        { kind: 'mailbox', x: 4.2, z: 9.4, r: 0.12, h: 1.2 },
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
      snowman: { x: 0.6, z: -2.8, yawDeg: -8 },
    },
    // The frozen puddle is on the way in from the gate here too.
    iceAt: { x: -0.6, z: 4.9 },
  },
  {
    id: 'single',
    name: 'Single wide',
    // A quick first job: one narrow walk, from the sidewalk to the steps of a little mobile home.
    yard: {
      seed: 'snow-day-yard',
      style: 'single',
      walk: { minX: -11.35, maxX: 11.35, minZ: -7.2, maxZ: 9 },
      spawn: { x: -1.4, z: 8.7, yawDeg: 0, pitchDeg: -20 },
      boxes: {
        house: { x: -3, z: -2.4, w: 14.2, d: 4.3, h: 3.5 },
        // Wooden steps up to the door, landing and all.
        porch: { x: -1.4, z: 0.625, w: 1.5, d: 1.75, h: 0.62 },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
        fenceWest: { x: -11.9, z: -1, w: 0.12, d: 17.2, h: 1.35 },
        fenceEast: { x: 11.9, z: -1, w: 0.12, d: 17.2, h: 1.35 },
      },
      posts: [
        { kind: 'pine', x: -10.3, z: 4.9, r: 0.28, h: 6.1 },
        { kind: 'pine', x: 10.5, z: 5.3, r: 0.24, h: 4.8 },
        { kind: 'bare', x: -6.1, z: 5.4, r: 0.2, h: 5.4 },
        // Across the sidewalk, by the street.
        { kind: 'mailbox', x: 0.7, z: 9.75, r: 0.12, h: 1.2 },
      ],
      driveway: { x: 7.3, z: 1.6, w: 3.2, d: 12.7, lessM: 0.02 },
      path: { x: -1.4, z: 4.725, w: 1, d: 6.45 },
      sidewalk: { x: 0, z: 8.6, w: 190, d: 1.3, leftM: 0.02 },
      shovelSpots: [],
      snowman: { x: 2.4, z: 3.8, yawDeg: -24 },
    },
    // A small puddle, to suit a small walk.
    iceAt: { x: -1.4, z: 5.6, w: 1.3, d: 1.3 },
  },
  {
    id: 'drive',
    name: 'Driveway',
    // Just the driveway: wide and flat, with the car up by the garage and off to one side, so a wide
    // pusher has somewhere to go. Half its width is about as far as a push goes before it gets heavy.
    job: { name: 'Driveway', area: 'driveway', insetM: 0.15, car: true },
    yard: {
      seed: 'snow-day-yard',
      style: 'red',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 9 },
      spawn: { x: 6.6, z: 8.7, yawDeg: 0, pitchDeg: -20 },
      boxes: {
        house: { x: -3.9, z: -10.3, w: 14.3, d: 7.4, h: 5.4 },
        porch: { x: -4.2, z: -5.75, w: 4.4, d: 1.7, h: 0.32 },
        // Near enough to the car's tail that there's no walking in behind it.
        garage: { x: 6.9, z: -8.55, w: 6.5, d: 7.2, h: 3.9 },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
        fenceWest: { x: -11.9, z: -0.5, w: 0.12, d: 16.8, h: 1.35 },
        fenceEast: { x: 11.9, z: -0.5, w: 0.12, d: 16.8, h: 1.35 },
      },
      posts: [
        { kind: 'pine', x: -9.7, z: 3.4, r: 0.3, h: 6.4 },
        { kind: 'pine', x: 10.8, z: -3.6, r: 0.22, h: 4.6 },
        { kind: 'bare', x: -0.9, z: 3.9, r: 0.2, h: 5.6 },
        // Across the sidewalk, by the street.
        { kind: 'mailbox', x: 3.7, z: 9.75, r: 0.12, h: 1.2 },
      ],
      driveway: { x: 6.6, z: 1.6, w: 3.4, d: 12.7, lessM: 0.02 },
      apron: { x: 6.6, z: 10.35, w: 3.4, d: 2.2, leftM: 0.02, toZ: 10.6 },
      path: { x: -4.2, z: 1.525, w: 1.3, d: 12.85 },
      sidewalk: { x: 0, z: 8.6, w: 190, d: 1.3, leftM: 0.02 },
      shovelSpots: [],
      snowman: { x: 0.9, z: -0.6, yawDeg: 24 },
    },
    // A big puddle froze where the driveway dips, between the car and the sidewalk.
    iceAt: { x: 6.35, z: 4.2, w: 2.3, d: 2.5 },
  },
] satisfies GameDataInput['houses'];
