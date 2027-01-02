import type { GameDataInput } from './schema';

// The houses to pick from. The first is the yard in yard.ts, just as it is. A house with a `yard` of
// its own has its own floor plan, and everything else in src/data stays the same for all of them.
export const houses = [
  { id: 'short', name: 'Hedge walk' },
  {
    id: 'steps',
    name: 'Porch steps',
    // Next door: in at the gate, across the lawn, up to the house, and four steps to the porch.
    yard: {
      seed: 'snow-day-yard',
      style: 'blue',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 10 },
      spawn: { x: -0.6, z: 9.6, yawDeg: 0, pitchDeg: -24 },
      boxes: {
        house: { x: -4.4, z: -10.75, w: 13.4, d: 6.5, h: 5.9 },
        porch: { x: -6.2, z: -6.65, w: 4.6, d: 1.7, h: 0.64, open: true },
        garage: { x: 7.25, z: -9.9, w: 6.5, d: 7.2, h: 3.9 },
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
        { kind: 'mailbox', x: 4.2, z: 10.8, r: 0.12, h: 1.2 },
      ],
      // The doctor's own car, a little smaller than it is so the snow's drawn right up under the sides of it. It's only
      // there the once (leavers.ts).
      blocks: [{ x: 7.25, z: 6.35, w: 1.56, d: 4.06, h: 1.37, on: 'wall', is: 'stuck' }],
      driveway: { x: 7.25, z: 1.65, w: 5, d: 15.9, lessM: 0.02 },
      path: { x: -0.6, z: 4.9, w: 1.3, d: 8.4 },
      legs: [
        { x: -3.4, z: 1.35, w: 6.9, d: 1.3 },
        { x: -6.2, z: -1.5, w: 1.3, d: 4.4 },
      ],
      steps: { x: -6.2, z: -3.7, w: 1.7, rises: 4, riseM: 0.16, treadM: 0.36, topM: 1.02 },
      sidewalk: { x: 0, z: 9.75, w: 190, d: 1.3, leftM: 0.02 },
      plowBank: { x: 7.25, z: 11.4, w: 5.2, d: 1.5, extraM: 0.62 },
      shovelSpots: [],
    },
    // The frozen puddle is on the way in from the gate here too.
    iceAt: { x: -0.6, z: 4.9 },
    // The morning that the town plow goes by and walls the doctor's car in (leavers.ts). There has to be room to open its
    // door, and a gap out to the road that's a bit wider than it is.
    errand: {
      name: "The doctor's car",
      only: ['door', 'wall'],
      areas: [
        { x: 8.62, z: 6.4, w: 0.9, d: 3.2, line: 'door' },
        { x: 7.25, z: 11.7, w: 2.5, d: 2.8, line: 'wall' },
      ],
      spawn: { x: 4.6, z: 9.75, yawDeg: 62, pitchDeg: -16 },
    },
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
    },
    // A small puddle, to suit a small walk.
    iceAt: { x: -1.4, z: 5.6, w: 1.3, d: 1.3 },
    // After the first hard freeze it's the whole walk, end to end.
    errand: {
      name: 'A walk of solid ice',
      only: ['path'],
      iceAt: { x: -1.4, z: 4.725, w: 4, d: 14, dustM: 0.02 },
    },
  },
  {
    id: 'side',
    name: 'Side door',
    // Nobody uses the front of this one. The walk goes down the side, between the house and the fence, to a
    // gate at the back. There's nowhere in there to throw anything, so it all has to come back out the front.
    yard: {
      seed: 'snow-day-yard',
      style: 'sage',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 9 },
      spawn: { x: -5.4, z: 8.7, yawDeg: 0, pitchDeg: -20 },
      boxes: {
        house: { x: 1.2, z: -4.6, w: 11.5, d: 10, h: 6 },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
        fenceWest: { x: -6.35, z: -3.6, w: 0.12, d: 9.2, h: 1.8 },
        fenceEast: { x: 11.9, z: -1, w: 0.12, d: 17.2, h: 1.35 },
      },
      blocks: [{ x: -5.42, z: -5.35, w: 1.74, d: 0.1, h: 1.8, on: 'wood', is: 'gate' }],
      noCar: true,
      posts: [
        { kind: 'pine', x: 9.8, z: 4.9, r: 0.28, h: 6.2 },
        { kind: 'pine', x: -9.6, z: 3.2, r: 0.25, h: 5.4 },
        { kind: 'pine', x: -9.9, z: -4.4, r: 0.22, h: 4.4 },
        { kind: 'bare', x: 1.6, z: 4.7, r: 0.2, h: 5.2 },
        { kind: 'mailbox', x: -3.6, z: 9.75, r: 0.12, h: 1.2 },
      ],
      driveway: { x: 0, z: 40, w: 1, d: 1, lessM: 0 },
      path: { x: -5.4, z: 4.5, w: 1.3, d: 6.9 },
      legs: [{ x: -5.4, z: -2.05, w: 1.4, d: 6.2 }],
      sidewalk: { x: 0, z: 8.6, w: 190, d: 1.3, leftM: 0.02 },
      shovelSpots: [],
    },
    // Under the eave, where the snow on the roof drips and freezes again.
    iceAt: { x: -5.4, z: -0.6, w: 1.3, d: 1.6 },
  },
  {
    id: 'ring',
    name: 'Old maple',
    // The walk goes both ways round an old tree, and meets again at the porch.
    yard: {
      seed: 'snow-day-yard',
      style: 'white',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 9 },
      spawn: { x: 0, z: 8.7, yawDeg: 0, pitchDeg: -20 },
      boxes: {
        house: { x: 0, z: -9.2, w: 13, d: 7.2, h: 5.6 },
        porch: { x: 0, z: -4.75, w: 7.2, d: 1.7, h: 0.48, open: true },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
        fenceWest: { x: -11.9, z: -1, w: 0.12, d: 17.2, h: 1.35 },
        fenceEast: { x: 11.9, z: -1, w: 0.12, d: 17.2, h: 1.35 },
      },
      // Somewhere to sit and look at it.
      blocks: [{ x: 3.75, z: 2.2, w: 0.55, d: 1.6, h: 0.85, on: 'wood', is: 'bench' }],
      noCar: true,
      posts: [
        { kind: 'oldMaple', x: 0, z: 2.2, r: 0.32, h: 7.4 },
        { kind: 'pine', x: -9.6, z: 4.6, r: 0.28, h: 6.2 },
        { kind: 'pine', x: 9.9, z: 5.2, r: 0.24, h: 5 },
        { kind: 'birdhouse', x: -3.6, z: 3.6, r: 0.06, h: 1.95 },
        { kind: 'mailbox', x: 1.8, z: 9.75, r: 0.12, h: 1.2 },
      ],
      driveway: { x: 0, z: 40, w: 1, d: 1, lessM: 0 },
      path: { x: 0, z: 6.6, w: 1.3, d: 2.7 },
      legs: [
        { x: 0, z: 4.7, w: 5.4, d: 1.1 },
        { x: -2.15, z: 2.2, w: 1.1, d: 3.9 },
        { x: 2.15, z: 2.2, w: 1.1, d: 3.9 },
        { x: 0, z: -0.3, w: 5.4, d: 1.1 },
        { x: 0, z: -2.015, w: 1.3, d: 2.33 },
      ],
      steps: {
        x: 0,
        z: -3.18,
        w: 1.5,
        rises: 2,
        riseM: 0.16,
        treadM: 0.36,
        topM: 0.36,
        rails: 'none',
      },
      sidewalk: { x: 0, z: 8.6, w: 190, d: 1.3, leftM: 0.02 },
      shovelSpots: [],
      snowman: { x: 6.6, z: 2.4, yawDeg: -24, kind: 'crooked' },
    },
    iceAt: { x: 0, z: 6.4, w: 1.3, d: 1.5 },
  },
  {
    id: 'hens',
    name: 'Henhouse',
    // A short walk to the door, and then somebody has to get out to the hens. Nobody's laid a path there, so
    // it's up to you which way it goes: round one side of the woodpile, or the other, or by the bush.
    yard: {
      seed: 'snow-day-yard',
      style: 'butter',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 9 },
      spawn: { x: -7.6, z: 8.7, yawDeg: 0, pitchDeg: -20 },
      boxes: {
        house: { x: -6.6, z: -7.2, w: 8.6, d: 6.6, h: 5.2 },
        porch: { x: -7.6, z: -3.05, w: 3.2, d: 1.7, h: 0.48, open: true },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
        fenceWest: { x: -11.9, z: -1, w: 0.12, d: 17.2, h: 1.35 },
        fenceEast: { x: 11.9, z: -1, w: 0.12, d: 17.2, h: 1.35 },
      },
      blocks: [
        { x: 8.6, z: -5.9, w: 3.4, d: 2.6, h: 2.1, on: 'wall', is: 'coop' },
        { x: 2.4, z: -2.2, w: 2.6, d: 0.9, h: 1.1, on: 'wood', is: 'woodpile' },
      ],
      noCar: true,
      posts: [
        { kind: 'bare', x: 0.6, z: 3.4, r: 0.2, h: 5.6 },
        { kind: 'pine', x: 10.2, z: 5.2, r: 0.26, h: 5.6 },
        { kind: 'bush', x: 5.4, z: 0.9, r: 0.8, h: 1.4 },
        { kind: 'mailbox', x: -5.9, z: 9.75, r: 0.12, h: 1.2 },
      ],
      driveway: { x: 0, z: 40, w: 1, d: 1, lessM: 0 },
      path: { x: -7.6, z: 3.235, w: 1.2, d: 9.43 },
      steps: {
        x: -7.6,
        z: -1.48,
        w: 1.4,
        rises: 2,
        riseM: 0.16,
        treadM: 0.36,
        topM: 0.36,
        rails: 'none',
      },
      trail: { x: 8.2, z: -4.1 },
      sidewalk: { x: 0, z: 8.6, w: 190, d: 1.3, leftM: 0.02 },
      shovelSpots: [],
      snowman: { x: -2.8, z: 4.6, yawDeg: -20, kind: 'round' },
    },
    iceAt: { x: -7.6, z: 5.2, w: 1.2, d: 1.6 },
    // The first time, with the hens buried. Nobody's going out by the front door till they've been seen to.
    errand: { name: 'The buried hens', only: ['trail'] },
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
        porch: { x: -4.2, z: -5.75, w: 4.4, d: 1.7, h: 0.48, open: true },
        // Far enough from the car's tail to walk in behind it with a shovel or the brush.
        garage: { x: 6.9, z: -9.9, w: 6.5, d: 7.2, h: 3.9 },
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
      driveway: { x: 6.6, z: 0.925, w: 3.4, d: 14.05, lessM: 0.02 },
      apron: { x: 6.6, z: 10.35, w: 3.4, d: 2.2, leftM: 0.02, toZ: 15.2 },
      // Room to spread what they push out there along the curb, both ways.
      onRoad: { minX: -0.6, maxX: 10 },
      path: { x: -4.2, z: 1.885, w: 1.3, d: 12.13 },
      steps: {
        x: -4.2,
        z: -4.18,
        w: 1.5,
        rises: 2,
        riseM: 0.16,
        treadM: 0.36,
        topM: 0.36,
        rails: 'none',
      },
      sidewalk: { x: 0, z: 8.6, w: 190, d: 1.3, leftM: 0.02 },
      shovelSpots: [],
    },
    // The walk to the porch is a job too, for anybody without a snowblower.
    walk: {
      spawn: { x: -4.2, z: 8.7, yawDeg: 0, pitchDeg: -20 },
      iceAt: { x: -4.2, z: 2.6 },
    },
    // A big puddle froze where the driveway dips, between the car and the sidewalk.
    iceAt: { x: 6.35, z: 4.2, w: 2.3, d: 2.5 },
  },
  {
    id: 'hall',
    name: 'Town hall',
    // The grandest house in town: two tall floors, four columns and a balcony. Old concrete walks go to both
    // its brick porches. The roof keeps the snow off those, so they're bare already, and nobody has to do them.
    yard: {
      seed: 'snow-day-yard',
      style: 'hall',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 9 },
      spawn: { x: -0.7, z: 8.7, yawDeg: 5, pitchDeg: -3 },
      boxes: {
        // The tall part.
        house: { x: 1.5, z: -9.55, w: 7.8, d: 10.3, h: 11.3 },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
      },
      blocks: [
        // The wing, the bay window, and the bench by the front windows.
        { x: -5.9, z: -9.4, w: 7, d: 6.4, h: 9.2, on: 'wall' },
        { x: 5.92, z: -6.9, w: 1.05, d: 3.4, h: 3.9, on: 'wall' },
        { x: 1.5, z: -3.98, w: 1.5, d: 0.56, h: 0.8, on: 'wood' },
      ],
      decks: [
        { x: 1.52, z: -3.175, w: 8.05, d: 2.45, h: 0.32 },
        { x: -5.875, z: -5.25, w: 7.05, d: 1.9, h: 0.17 },
      ],
      noCar: true,
      posts: [
        { kind: 'column', x: -2, z: -2.31, r: 0.29, h: 5.68 },
        { kind: 'column', x: 0.333, z: -2.31, r: 0.29, h: 5.68 },
        { kind: 'column', x: 2.667, z: -2.31, r: 0.29, h: 5.68 },
        { kind: 'column', x: 5, z: -2.31, r: 0.29, h: 5.68 },
        // The wing's own are half as tall.
        { kind: 'column', x: -9.2, z: -4.62, r: 0.22, h: 2.85 },
        { kind: 'column', x: -6.5, z: -4.62, r: 0.22, h: 2.85 },
        { kind: 'column', x: -3.4, z: -4.62, r: 0.22, h: 2.85 },
        { kind: 'flagpole', x: -3.9, z: 2.9, r: 0.075, h: 8.4 },
        { kind: 'marker', x: -4.6, z: 7.3, r: 0.09, h: 1.5 },
        { kind: 'birch', x: -9.4, z: 1.7, r: 0.24, h: 7.6 },
        { kind: 'bush', x: 9.2, z: 0.6, r: 1.25, h: 2.3 },
      ],
      driveway: { x: 0, z: 40, w: 1, d: 1, lessM: 0 },
      paving: 'worn',
      path: { x: -0.7, z: 3.18, w: 1.3, d: 9.54 },
      // Off to the left at the top, and up to the wing's own door.
      legs: [
        { x: -3.25, z: -0.35, w: 3.8, d: 1.1 },
        { x: -4.6, z: -2.6, w: 1.1, d: 3.4 },
      ],
      steps: { x: -1.07, z: -1.59, w: 2.9, rises: 1, riseM: 0.16, treadM: 0.36, topM: 0.36 },
      sidewalk: { x: 0, z: 8.6, w: 190, d: 1.3, leftM: 0.02 },
      shovelSpots: [],
    },
    iceAt: { x: -0.7, z: 5.3 },
  },
  {
    id: 'grange',
    name: 'Big steps',
    // The old Grange hall, up on a high footing. Five steps as wide as the doors and then some: side to side along each
    // one, pushing it down onto the next, and a big heap at the foot of them to throw out.
    yard: {
      seed: 'snow-day-yard',
      style: 'grange',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 9 },
      spawn: { x: 0, z: 8.7, yawDeg: 0, pitchDeg: -10 },
      boxes: {
        house: { x: 0, z: -6.5, w: 10, d: 9, h: 7.2 },
        porch: { x: 0, z: -1.3, w: 4.6, d: 1.4, h: 0.8 },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
      },
      noCar: true,
      posts: [
        { kind: 'pine', x: -9.6, z: 3.6, r: 0.3, h: 7 },
        { kind: 'pine', x: 9.8, z: -4.4, r: 0.28, h: 6.4 },
        { kind: 'birch', x: 9.2, z: 4.6, r: 0.22, h: 6.6 },
        { kind: 'marker', x: 4.6, z: 6.9, r: 0.09, h: 1.5 },
      ],
      driveway: { x: 0, z: 40, w: 1, d: 1, lessM: 0 },
      path: { x: 0, z: 4.88, w: 2.2, d: 6.14 },
      steps: {
        ...{ x: 0, z: 1.81, w: 4.2, rises: 5, riseM: 0.16, treadM: 0.36, topM: 1 },
        rails: 'both',
      },
      sidewalk: { x: 0, z: 8.6, w: 190, d: 1.3, leftM: 0.02 },
      shovelSpots: [],
    },
    iceAt: { x: 0, z: 5.6, w: 1.8, d: 1.8 },
  },
  {
    id: 'double',
    name: 'Double driveway',
    // As wide as two cars, which is too far to push across in one go. So it goes off both sides, half of it each way, or
    // straight down it with the snowblower.
    job: { name: 'Driveway', area: 'driveway', insetM: 0.15, car: true },
    yard: {
      seed: 'snow-day-yard',
      style: 'slate',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 9 },
      spawn: { x: 7.1, z: 8.7, yawDeg: 0, pitchDeg: -20 },
      boxes: {
        house: { x: -4.6, z: -9.4, w: 12.9, d: 7.4, h: 5.4 },
        porch: { x: -3.4, z: -4.85, w: 4.4, d: 1.7, h: 0.48, open: true },
        garage: { x: 6.9, z: -9.9, w: 7.4, d: 7.2, h: 3.9 },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
        fenceWest: { x: -11.9, z: -0.5, w: 0.12, d: 16.8, h: 1.35 },
        fenceEast: { x: 11.9, z: -0.5, w: 0.12, d: 16.8, h: 1.35 },
      },
      posts: [
        { kind: 'pine', x: -9.7, z: 3.4, r: 0.3, h: 6.4 },
        { kind: 'bare', x: -4.6, z: 4.6, r: 0.2, h: 5.6 },
        { kind: 'mailbox', x: 2.6, z: 9.75, r: 0.12, h: 1.2 },
      ],
      driveway: { x: 7.1, z: 0.925, w: 5.2, d: 14.05, lessM: 0.02 },
      apron: { x: 7.1, z: 10.35, w: 5.2, d: 2.2, leftM: 0.02, toZ: 15.2 },
      onRoad: { minX: -0.6, maxX: 10.4 },
      path: { x: -3.4, z: 2.335, w: 1.3, d: 11.23 },
      steps: {
        x: -3.4,
        z: -3.28,
        w: 1.5,
        rises: 2,
        riseM: 0.16,
        treadM: 0.36,
        topM: 0.36,
        rails: 'none',
      },
      sidewalk: { x: 0, z: 8.6, w: 190, d: 1.3, leftM: 0.02 },
      shovelSpots: [],
      snowman: { x: -0.2, z: 0.8, yawDeg: 24, kind: 'tiny' },
    },
    walk: {
      spawn: { x: -3.4, z: 8.7, yawDeg: 0, pitchDeg: -20 },
      iceAt: { x: -3.4, z: 3.2 },
    },
    iceAt: { x: 6.6, z: 4.4, w: 2.2, d: 2 },
  },
  {
    id: 'shed',
    name: 'Woodshed',
    // Three small jobs, and each gets a check of its own: the walk to the door, one off it to the woodshed, and one the
    // other way to the bins. Any order they like.
    yard: {
      seed: 'snow-day-yard',
      style: 'cedar',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 9 },
      spawn: { x: -2.4, z: 8.7, yawDeg: 0, pitchDeg: -20 },
      boxes: {
        house: { x: -3.6, z: -7.6, w: 12.6, d: 7, h: 5.4 },
        porch: { x: -2.4, z: -3.25, w: 4.4, d: 1.7, h: 0.48, open: true },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
        fenceWest: { x: -11.9, z: -1, w: 0.12, d: 17.2, h: 1.35 },
        fenceEast: { x: 11.9, z: -1, w: 0.12, d: 17.2, h: 1.35 },
      },
      blocks: [
        { x: 8.9, z: -1.3, w: 3, d: 2.4, h: 2.3, on: 'wall', is: 'woodshed' },
        { x: -9.8, z: 2.2, w: 1.6, d: 0.8, h: 1.1, on: 'wood', is: 'bins' },
      ],
      noCar: true,
      posts: [
        { kind: 'pine', x: -10.2, z: 5.9, r: 0.28, h: 6 },
        { kind: 'bare', x: 3.4, z: 5.4, r: 0.2, h: 5.2 },
        { kind: 'birdhouse', x: 3.2, z: -0.9, r: 0.06, h: 1.95 },
        { kind: 'mailbox', x: -0.6, z: 9.75, r: 0.12, h: 1.2 },
      ],
      driveway: { x: 0, z: 40, w: 1, d: 1, lessM: 0 },
      path: { x: -2.4, z: 3.135, w: 1.2, d: 9.63 },
      legs: [
        { x: 2.8, z: 1.3, w: 9.2, d: 0.95, line: 'shed' },
        { x: 8, z: 0.95, w: 1.2, d: 1.9, line: 'shed' },
        { x: -6, z: 2.2, w: 6, d: 0.95, line: 'bins' },
      ],
      steps: {
        x: -2.4,
        z: -1.68,
        w: 1.4,
        rises: 2,
        riseM: 0.16,
        treadM: 0.36,
        topM: 0.36,
        rails: 'none',
      },
      sidewalk: { x: 0, z: 8.6, w: 190, d: 1.3, leftM: 0.02 },
      shovelSpots: [],
    },
    iceAt: { x: -2.4, z: 5.2, w: 1.2, d: 1.6 },
    // The first time, with the stove out. All of this yard after a deep night is about twenty minutes, and this is a third of it.
    errand: { name: 'Out of firewood', only: ['shed'] },
  },
  {
    id: 'brick',
    name: 'Brick porch',
    // Across from the town hall: one floor, blue-gray, with a wide point to the street. A short walk goes in at
    // the gate of a low wire fence and up two brick steps to a deep porch. The porch has a roof, so it's bare.
    yard: {
      seed: 'snow-day-yard',
      style: 'brick',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 9 },
      spawn: { x: 2.35, z: 8.7, yawDeg: -6, pitchDeg: -9 },
      boxes: {
        // The part with the point.
        house: { x: 0.5, z: -7.25, w: 6.4, d: 13, h: 5.5 },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
        // The one along the street carries on past the yard. The far side has no fence, just the maple.
        fenceEast: { x: 11.9, z: -1, w: 0.12, d: 17.4, h: 1.04 },
        fenceSouthWest: { x: -10.4, z: 7.7, w: 24.1, d: 0.12, h: 1.04 },
        fenceSouth: { x: 7.5, z: 7.7, w: 8.9, d: 0.12, h: 1.04 },
      },
      fence: 'wire',
      blocks: [
        // The wing, what was built on at the back, and the chairs on the porch.
        { x: -4.65, z: -4.75, w: 3.9, d: 8, h: 4.3, on: 'wall' },
        { x: 4.6, z: -9.35, w: 1.8, d: 8.8, h: 2.9, on: 'wall' },
        { x: -0.35, z: -0.36, w: 1.95, d: 0.6, h: 1.3, on: 'wood' },
      ],
      decks: [{ x: 0.5, z: 0.35, w: 5.8, d: 2.2, h: 0.48 }],
      noCar: true,
      posts: [
        { kind: 'column', x: -2.02, z: 1.24, r: 0.1, h: 2.52 },
        { kind: 'column', x: 1.2, z: 1.24, r: 0.1, h: 2.52 },
        { kind: 'column', x: 3.08, z: 1.24, r: 0.1, h: 2.52 },
        { kind: 'barrel', x: -1.7, z: 1.95, r: 0.31, h: 0.42 },
        { kind: 'barrel', x: 0.5, z: 1.98, r: 0.31, h: 0.42 },
        { kind: 'barrel', x: 3.95, z: 1.05, r: 0.31, h: 0.42 },
        { kind: 'birdhouse', x: -2.72, z: 1.5, r: 0.06, h: 1.95 },
        { kind: 'maple', x: -8.3, z: 4.3, r: 0.24, h: 5.2 },
        { kind: 'pine', x: 10.1, z: 1.2, r: 0.22, h: 5.4 },
      ],
      driveway: { x: 0, z: 40, w: 1, d: 1, lessM: 0 },
      paving: 'worn',
      path: { x: 2.35, z: 5.05, w: 1.1, d: 5.8 },
      steps: {
        x: 2.35,
        z: 2.15,
        w: 1.3,
        rises: 2,
        riseM: 0.16,
        treadM: 0.34,
        topM: 0.36,
        rails: 'both',
      },
      sidewalk: { x: 0, z: 8.6, w: 190, d: 1.3, leftM: 0.02 },
      shovelSpots: [],
    },
    // A small puddle, to suit a small walk.
    iceAt: { x: 2.35, z: 5.6, w: 1.4, d: 1.5 },
  },
  {
    id: 'manor',
    name: 'Stone manor',
    // The big house on Rosewater Ln. Its front court goes all round a fountain, with a clipped hedge on three sides, so
    // the snow has to go over that, or out by one of the two ways through it: down the drive, or into the side garden.
    job: { name: 'Front court', area: 'path', insetM: 0.05, line: 'Front court' },
    yard: {
      seed: 'snow-day-yard',
      style: 'manor',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 12 },
      spawn: { x: 0, z: 9.6, yawDeg: 0, pitchDeg: -6 },
      boxes: {
        house: { x: 0, z: -11.4, w: 22, d: 9.6, h: 12.2 },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
      },
      blocks: [
        { x: -6, z: 1.55, w: 0.85, d: 9.1, h: 1.05, on: 'wood', is: 'hedge' },
        { x: 6, z: -2.35, w: 0.85, d: 2.9, h: 1.05, on: 'wood', is: 'hedge' },
        { x: 6, z: 4.1, w: 0.85, d: 4, h: 1.05, on: 'wood', is: 'hedge' },
        { x: -4.35, z: 5.9, w: 4, d: 0.85, h: 1.05, on: 'wood', is: 'hedge' },
        { x: 4.35, z: 5.9, w: 4, d: 0.85, h: 1.05, on: 'wood', is: 'hedge' },
      ],
      decks: [{ x: 0, z: -5.1, w: 6.4, d: 3, h: 0.48 }],
      noCar: true,
      posts: [
        { kind: 'column', x: -2.75, z: -3.95, r: 0.27, h: 5.2 },
        { kind: 'column', x: -1.95, z: -3.95, r: 0.27, h: 5.2 },
        { kind: 'column', x: 1.95, z: -3.95, r: 0.27, h: 5.2 },
        { kind: 'column', x: 2.75, z: -3.95, r: 0.27, h: 5.2 },
        { kind: 'fountain', x: 0, z: 0.9, r: 1.3, h: 2.3 },
        { kind: 'lantern', x: -1.98, z: 6, r: 0.36, h: 1.75 },
        { kind: 'lantern', x: 1.98, z: 6, r: 0.36, h: 1.75 },
        { kind: 'topiary', x: -4.6, z: -4.2, r: 0.5, h: 2.5 },
        { kind: 'topiary', x: 4.6, z: -4.2, r: 0.5, h: 2.5 },
        { kind: 'topiary', x: -10.2, z: -4.9, r: 0.6, h: 3.2 },
        { kind: 'topiary', x: 10.2, z: -4.9, r: 0.6, h: 3.2 },
        { kind: 'birch', x: -10.4, z: 10.2, r: 0.2, h: 6.4 },
        { kind: 'pine', x: 10.2, z: 11.6, r: 0.26, h: 6.6 },
        { kind: 'mailbox', x: 2.7, z: 18.2, r: 0.12, h: 1.2 },
      ],
      driveway: { x: 0, z: 40, w: 1, d: 1, lessM: 0 },
      paving: 'worn',
      // In between the hedges, then the court, in four pieces round the fountain.
      path: { x: 0, z: 5.95, w: 3.2, d: 2.5 },
      legs: [
        { x: 0, z: 3.5, w: 9.8, d: 2.4 },
        { x: -3.15, z: 0.9, w: 3.5, d: 2.8 },
        { x: 3.15, z: 0.9, w: 3.5, d: 2.8 },
        { x: 0, z: -1.7, w: 9.8, d: 2.4 },
      ],
      steps: { x: 0, z: -2.9, w: 3.2, rises: 2, riseM: 0.16, treadM: 0.34, topM: 0.36 },
      // Whoever plowed the road did the drive as well, up to here.
      apron: { x: 0, z: 13.2, w: 3.6, d: 12, leftM: 0.02, toZ: 17.5 },
      // Out on the front lawn, off to the right of the drive, in the sun, and well clear of the court. Nobody's dug it out yet.
      trampoline: {
        ...{ x: 7.3, z: 9, r: 1.5, matR: 1.2, h: 0.56 },
        ...{ driftM: 1.3, share: 0.8, mostM: 0.17 },
      },
      shovelSpots: [],
    },
    iceAt: { x: -3.1, z: 1.2, w: 2.2, d: 2.4 },
  },
  {
    id: 'bar',
    name: 'Plowed Inn',
    // No house and no yard: only the side of the road out front, where three cars were left and the plow came by. The bar and
    // the fire station next door are the town's (town.ts, `landmarks`), and so is how the snow lies. To get a car out it
    // takes a way along the side of it, and a bit past its nose, on the road's side.
    arcade: false,
    job: { name: 'Three stuck cars', area: 'path', insetM: 0.05, line: 'The blue car' },
    yard: {
      seed: 'snow-day-yard',
      style: 'inn',
      asTown: true,
      walk: { minX: -11.35, maxX: 11.35, minZ: 3.4, maxZ: 16 },
      spawn: { x: 9.6, z: 14.9, yawDeg: -72, pitchDeg: -14 },
      boxes: {
        house: { x: 0, z: 0, w: 11, d: 14, h: 5.1 },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
      },
      blocks: [
        { x: -13.5, z: -10.1, w: 12, d: 29, h: 5.5, on: 'wall' },
        // A little smaller than the cars, so the snow's drawn right up under the sides of them (leavers.ts).
        ...[-4.1, 1, 6.1].map((x) => ({
          ...{ x, z: 11.95, w: 4.06, d: 1.56, h: 1.37 },
          ...{ on: 'wall' as const, is: 'stuck' as const },
        })),
      ],
      noCar: true,
      posts: [],
      driveway: { x: 0, z: 40, w: 1, d: 1, lessM: 0 },
      path: { x: -4.4, z: 13.25, w: 5.1, d: 0.9 },
      legs: [
        { x: 0.7, z: 13.25, w: 5.1, d: 0.9, line: 'second' },
        { x: 5.8, z: 13.25, w: 5.1, d: 0.9, line: 'third' },
      ],
      paving: 'road',
      shovelSpots: [],
      // Under the board with their motto on it, and out of the way of anybody on the sidewalk.
      snowman: { x: 7.6, z: 4.7, yawDeg: 0, kind: 'melted' },
    },
    iceAt: { x: -4.4, z: 13.25, w: 2.2, d: 1.3 },
  },
  {
    id: 'barn',
    name: 'The farm',
    // A white farmhouse, and a red barn with a camper in it. It wants its doors dug out, and then only the two strips its
    // wheels go on, all the way to the road and through what the plow left there. Each is as wide as the pusher.
    arcade: false,
    job: { name: 'Out of the barn', area: 'path', insetM: 0.05, line: 'Left wheel track' },
    yard: {
      seed: 'snow-day-yard',
      style: 'farm',
      walk: { minX: -11.35, maxX: 11.35, minZ: -8.2, maxZ: 13.1 },
      spawn: { x: 2.6, z: 10.6, yawDeg: 20, pitchDeg: -12 },
      boxes: {
        house: { x: -6.3, z: -7.6, w: 9.8, d: 7, h: 5.7 },
        porch: { x: -6.3, z: -3.25, w: 6.2, d: 1.7, h: 0.32 },
        car: { x: 7.3, z: -2.5, w: 1.72, d: 4.3, h: 1.37 },
      },
      blocks: [{ x: 6.6, z: -6.2, w: 7.4, d: 9, h: 6.6, on: 'wood', is: 'barn' }],
      noCar: true,
      posts: [
        { kind: 'maple', x: -9.8, z: 4.2, r: 0.3, h: 7.4 },
        { kind: 'pine', x: 11.4, z: 4.4, r: 0.28, h: 6.4 },
        { kind: 'bare', x: 1.3, z: 2.1, r: 0.2, h: 5.4 },
      ],
      driveway: { x: 0, z: 40, w: 1, d: 1, lessM: 0 },
      path: { x: 5.72, z: 6, w: 0.8, d: 12.2 },
      legs: [
        { x: 7.48, z: 6, w: 0.8, d: 12.2, line: 'right' },
        { x: 6.6, z: -0.9, w: 3.7, d: 1.6, line: 'doors' },
      ],
      paving: 'worn',
      shovelSpots: [],
    },
    iceAt: { x: 5.72, z: 5.4, w: 1.2, d: 2.2 },
  },
] satisfies GameDataInput['houses'];
