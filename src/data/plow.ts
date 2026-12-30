import type { GameDataInput } from './schema';

// A snowplow's blade, and the snow it moves. It goes on the front of whatever they're driving: `mounts` says
// where on each. Pulls are m/s² on something as heavy as the car, so a heavier truck shrugs off more.
export const plow = {
  // Outside the yards, the snow is only kept where a blade has been: this fine, a square of this many at a time.
  cellM: 0.25,
  chunk: 64,
  blade: {
    w: 2.5,
    h: 0.7,
    // How far it swings to each side, how quickly, and how long it takes to go up or down.
    angleDeg: 32,
    swingDegPerS: 75,
    liftS: 0.45,
    liftsM: 0.42,
    // The load is kept track of in this many pieces across it.
    pieces: 11,
    // What it leaves behind on the road (m).
    leavesM: 0.007,
  },
  // Rolling along in front of the blade, fresh snow packs down to this share of itself. `rolls` is how fast it works
  // its way over to the side the blade is angled to, as a multiple of how fast they're going.
  packs: 0.62,
  rolls: 1.7,
  // How steep a pile stands in front of the blade, and how high before it spills round both ends (shares of the blade).
  slope: 0.95,
  spillsAt: 1.05,
  spillPerS: 24,
  // Where what rolls off the end comes down: this far past it, further the faster they go, and spread this wide (m).
  // On a bank that's higher than `bankM` beside them already, it tumbles on over that, up to `overM` further.
  // Along the lane, the bank is pushed back to a slope of `cut`, this far out (`leanM`). Pressed like that, the edge can
  // take a lot more on top of it before any comes down on the lane (`stands`).
  off: {
    pastM: 0.24,
    perMps: 0.045,
    wideM: 0.3,
    bankM: 0.6,
    overM: 2.4,
    leanM: 0.8,
    cut: 2.2,
    stands: 4,
  },
  // What holds it back: every 100 kg in front of it, throwing snow aside at speed, and the blade on the road.
  // Past `fullKg`, a blade that's all the way round to a side only pushes some of the rest, and `angledEases` of it
  // slides on by (0 to 1). Straight on, it's all in the way.
  drag: { per100kg: 1.1, throwing: 0.011, scrape: 0.25, fullKg: 150, angledEases: 0.6 },
  // Slower than this for this long with the gas down, and it's stuck.
  stuck: { mps: 0.3, s: 0.6 },
  // A pile that shuts a road off has to be rammed: from this fast up, wherever it stands higher than this. Each hit takes
  // a bite this deep out of it, deeper the faster it is, and a bit wider than the blade. That leaves crumbs, and the rest
  // goes up over the sides, out to `flankM`. They keep this share of their speed, and can only creep up
  // to it until they've backed off for another run.
  rams: {
    fromMps: 1.6,
    overM: 0.55,
    fromM: 1.7,
    perMps: 0.2,
    mostM: 2.8,
    widerM: 0.6,
    leavesM: 0.05,
    flankM: 4,
    keeps: 0.3,
    creepMps: 0.2,
  },
  mounts: {
    truck: { aheadM: 3.22, postM: 1, heavy: 1.4 },
  },
  // In Career it's the old guy at the bar who has one, out on the lot beside it. The price is a PLACEHOLDER till Brandon
  // has settled it. Where it stands is in the metres of the bar, like the truck's (vehicles.ts).
  sale: {
    name: 'Snowplow',
    says: 'The old guy at the Plowed Inn cleared this town with it for thirty winters. He says it still throws snow just fine, and he will help you bolt it on.',
    price: 500,
    stands: { at: 'bar', x: 15.3, z: 5.2, noseDeg: -24 },
  },
} satisfies GameDataInput['plow'];
