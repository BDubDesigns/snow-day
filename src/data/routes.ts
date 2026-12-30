import type { GameDataInput } from './schema';

// Roads to plow, for somebody with a blade. One of these is a job like a walk is, but it's done from behind the wheel.
export const routes = [
  {
    // The loop out past the trees. No plow has been there all winter, and it's shut off by what the town's left behind.
    id: 'loop',
    name: 'The snowed-in loop',
    pick: 'Plow the loop',
    streets: ['spur', 'loopTop', 'loopWest', 'loopEnd', 'loopEast'],
    // Whose yard is the nearest, for somebody who gets out and wanders off.
    house: 'drive',
    // In the truck, lined up on the pile with some room for a run at it.
    start: { x: 340, z: -216.5, yawDeg: 180 },
    // It's one car wide with a bit over, and this much of it across the middle has to be clear. Less snow than `clearM`
    // on it is clear. Where two of the streets meet, the corners don't count from this far off (`cornerM`).
    wideM: 3,
    clearM: 0.06,
    cornerM: 6.5,
    // With this much of that clear it's good enough, and it says 100%: two laps, for somebody who weaves about a bit.
    // Once it has its check it keeps it, so the banks can go as high as they like. The rest goes when they sign.
    doneShare: 0.7,
    // Once there's a gap this wide nearly all the way through the pile, with less than this lying in it, it's a road again.
    gate: { wideM: 2, overM: 0.3, doneShare: 0.8 },
    // It's all looked over once every this many ticks, a little at a time.
    everyTicks: 40,
    lines: { gate: 'Blockade', road: 'The loop' },
    // THE NOTE FROM THE DEV goes between these quotes, in Brandon's own words and nobody else's. It's for whoever digs
    // through the blockade by hand, with no truck and no plow. Nothing shows it yet: a shovel can't get into the snow out
    // on the roads so far, so there's no way to do that.
    dugByHand: '',
  },
] satisfies GameDataInput['routes'];
