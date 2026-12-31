import type { GameDataInput } from './schema';

// Home: a small house with a garage, where every day in Career starts. Their tools hang on the wall in there, and
// what they load into the car or the truck is what they'll have with them on the job.
export const garage = {
  // THE NUMBER TO TRY FIRST: how many tools go along. The car's boot is what makes them choose, and the truck's bed
  // takes the lot. One of what goes is always a shovel that lifts, and there's never two of those. `tooBig` needs something bigger to go in.
  holds: {
    car: { of: 'Car', room: 3, name: 'Trunk', tooBig: ['blower'] },
    truck: { of: 'Truck', room: 8, name: 'Truck bed', tooBig: [] },
  },
  /** One of these always comes along, the best of them first, so nobody's ever stuck without one. */
  lifts: ['steel', 'red'],
  /** What they drive till they've bought something better. It's been theirs all along. */
  starts: 'car',
  // The door, rolling up into the ceiling. It's in the metres of the house as it stands in the town, and says the same things as
  // the store's does (store.ts): but they walk in and out beside whatever's backed up to it, so `x` and `w` are that
  // half of it. Nobody's near enough to open it just by being there: there's a button.
  way: {
    x: 6.55,
    w: 2.1,
    h: 2.13,
    senseM: 9,
    slideS: 1.9,
    passAt: 0.8,
    inM: 0.7,
    throughM: 1,
    outM: 1.7,
  },
  // Inside, the middle of the floor is 0, 0, and the big door is in the wall toward +z. `x` is how far along the front of the
  // house its middle is.
  room: { x: 5.3, w: 6.1, d: 7.1, h: 2.72 },
  /** The whole opening of the big door. */
  opening: { x: -0.1, w: 4.88 },
  // The button for it is on the wall beside it, and there's an opener on the visor of whatever they drive. Left open,
  // it's rolled down again once they're `shutM` off. In the morning it goes up by itself, `wakeS` after they're in.
  // At the wheel it rolls down behind them, and it only goes up again for somebody who's stopped (`stopMps`, m/s).
  button: { reachM: 4.2, openerM: 17, stopMps: 1, shutM: 24, wakeS: 0.7 },
  /** Nothing with wheels gets nearer the garage than this, open or not, so no corner of it's ever through the door. */
  bumperM: 0.46,
  /** On the step inside the door from the kitchen, with the tools ahead of them and the day out past those. */
  start: { x: 1.9, z: -2.35, yawDeg: -133, pitchDeg: -5 },
  door: { x: 1.25, w: 2.1, leaveM: 0.32 },
  // The board on the left wall, with a peg for everything, and the shape of each painted behind it. `z` is how far along the
  // wall, and `y` is the peg.
  wall: { x: -3.05, from: -2.35, to: 2.3, low: 0.62, high: 2.36 },
  slots: {
    red: { z: 1.72, y: 1.86 },
    pusher: { z: 0.88, y: 2.12 },
    steel: { z: 0.04, y: 1.86 },
    brush: { z: -0.62, y: 1.84 },
    salt: { z: -1.22, y: 1.5 },
  },
  /** Where the snowblower goes, once there is one: a spot marked out on the floor. */
  parks: { x: -2.25, z: -2.55, w: 0.95, d: 1.5 },
  /** The board that says who's called, on the wall by the kitchen door. */
  calls: { x: 0.35, y: 1.62, w: 0.98, h: 0.7 },
  // What they're looking at: near enough, and near enough to the middle of the view.
  look: { reachM: 3.4, withinDeg: 17, outM: 0.12, easeS: 0.12 },
  /** How long a tool's in the air between its peg and the back of the car, and how far apart several of them go (s). */
  stowS: 0.6,
  nextS: 0.16,
  /** How long the word on something stays up. */
  newsS: 6,
  // What's in the way on the floor. The bay is where the back of the car comes right up to the door.
  solids: {
    bench: { x: -1.02, z: -3.18, w: 1.75, d: 0.74 },
    step: { x: 2.1, z: -3.3, w: 1.1, d: 0.5 },
    shelves: { x: 2.8, z: -1.35, w: 0.5, d: 1.9 },
    bay: { x: -1.25, z: 4, w: 2.75, d: 1 },
  },
} satisfies GameDataInput['garage'];
