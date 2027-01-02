import type { GameDataInput } from './schema';

// Roads to clear, from behind the wheel. One of these is a job like a walk is. Each `needs` something on the front of the
// truck, and that's put on at home, before they set off.

// It's one car wide with a bit over, and this much of it across the middle has to be clear. Less snow than `clearM` on it
// is clear. Where two of the streets meet, the corners don't count from this far off (`cornerM`). With `doneShare` of that
// clear it's good enough, and it says 100%: two laps, for somebody who weaves about a bit. Once it has its check it keeps
// it, so the banks can go as high as they like. The rest goes when they sign.
const road = { wideM: 3, clearM: 0.06, cornerM: 6.5, doneShare: 0.7 };
// The side streets have a lane each way, so both of those count. Once along each, wherever in it they drive, is good enough.
const lanes = { ...road, wideM: 5, doneShare: 0.45 };

export const routes = [
  {
    // Two streets at the back of town, with nobody's yard on them: up one and along the other, and back.
    id: 'sides',
    name: 'The side streets',
    pick: 'Side streets',
    needs: 'plow',
    streets: ['back', 'upper'],
    // Whose yard is the nearest, for somebody who gets out and wanders off.
    house: 'drive',
    // In the truck, lined up to start.
    start: { x: 100, z: 89.4, yawDeg: 90 },
    road: { ...lanes, label: 'Side streets' },
    // It's all looked over once every this many ticks, a little at a time.
    everyTicks: 40,
    dugByHand: '',
  },
  {
    // The drift across the way in to the loop out past the trees. No plow has been there all winter, and the town's left
    // what it had there too. The truck blower chews through it. Then they
    // make that lane wider, or dig another one next to it. Whatever's left standing comes down when they sign.
    id: 'drift',
    name: 'Way in to Rosewater Ln',
    pick: 'The drift',
    needs: 'thrower',
    streets: ['spur'],
    house: 'drive',
    start: { x: 338.9, z: -217, yawDeg: 180 },
    // It has to be `wideM` clear all the way through, with no more than `overM` lying on it. That's one wide lane, or
    // several that come to as much, and none counts till it's `leastM` across. It's a way through for one car at `laneM`.
    gate: { label: 'The drift', wideM: 3.7, laneM: 1.7, leastM: 1, overM: 0.3, doneShare: 0.94 },
    everyTicks: 40,
    // THE NOTE FROM THE DEV goes between these quotes, in Brandon's own words and nobody else's. It's for whoever digs
    // through the drift by hand, with no truck. Nothing shows it yet: a shovel can't get into the snow out on the roads so
    // far, so there's no way to do that.
    dugByHand: '',
  },
  {
    // And the loop itself, once there's a way in.
    id: 'loop',
    name: 'Rosewater Ln',
    pick: 'Rosewater Ln',
    needs: 'plow',
    streets: ['spur', 'loopTop', 'loopWest', 'loopEnd', 'loopEast'],
    house: 'drive',
    start: { x: 340, z: -216.5, yawDeg: 180 },
    road: { ...road, label: 'Rosewater Ln' },
    everyTicks: 40,
    dugByHand: '',
  },
] satisfies GameDataInput['routes'];
