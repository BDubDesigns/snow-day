import type { GameDataInput } from './schema';

// The parked car: its shape, the snow that fell on it, and the brush that takes it off. It stands in
// the yard's `car` box, nose to the south. Heights are from the ground, and `z` runs toward the nose.
export const car = {
  shape: {
    cornerM: 0.4,
    clearM: 0.2,
    shoulderM: 0.07,
    // The bumpers stand out past the bonnet and the boot, up to this height.
    bumper: { y: 0.53, noseM: 0.055, tailM: 0.035 },
    // The top along the middle: bonnet and boot, then the cabin that rises out of them.
    deck: [
      [-2.13, 0.9],
      [-2.0, 0.945],
      [-1.45, 0.955],
      [-0.9, 0.935],
      [0.4, 0.92],
      [0.95, 0.905],
      [1.45, 0.872],
      [1.85, 0.828],
      [2.03, 0.798],
      [2.13, 0.77],
    ],
    cabin: [
      [-1.47, 0.93],
      [-1.38, 0.985],
      [-0.86, 1.285],
      [-0.72, 1.335],
      [-0.45, 1.362],
      [-0.1, 1.366],
      [0.12, 1.35],
      [0.26, 1.312],
      [0.9, 0.95],
      [0.99, 0.89],
    ],
    // Half the cabin's width at the roof's edge and at the glass's foot.
    rail: [
      [-1.47, 0.67],
      [-0.72, 0.555],
      [0.12, 0.565],
      [0.99, 0.69],
    ],
    crownM: 0.045,
    axles: [-1.24, 1.3],
    tyre: { r: 0.305, w: 0.19, inM: 0.015 },
    archM: 0.36,
    mirror: { z: 0.66, y: 0.99, outM: 0.17, w: 0.1, h: 0.13 },
  },
  // How near a body gets, and how far a shovel's edge tucks under the sills.
  standoffM: 0.42,
  tuckM: 0.06,
  // Snow heaped a little against the sides, and how far in under it any blew.
  under: { driftM: 0.03, blownM: 0.15 },
  snow: {
    cellM: 0.04,
    depthM: 0.15,
    mostM: 0.25,
    varyM: 0.02,
    lipM: 0.17,
    slopeLoose: 0.62,
    slopeGlass: 0.42,
    shedM: 0.035,
    clearM: 0.012,
    clearFilm: 0.3,
    doneShare: 0.95,
    everyTicks: 6,
    settle: { passes: 5, share: 0.24, minM: 0.0008 },
    // How it takes a push from the brush. It packs until it's `rises` times as thick as it fell, then
    // slides as one: the more it packs, the longer before the far edge goes. `reachM` is how far a push
    // carries before the slab gives and heaps up (how well it holds together), and `climbs` how much of
    // that each metre uphill costs. `frays` is how ragged the lane's sides are, `crumbles` how loose
    // packing leaves it (0 to 1), and `chunkM3` how big a piece hangs over an edge before it breaks off.
    // It doesn't let go at once: for the first `givesM` of a stroke it only squashes up against the
    // bristles, and from then on it's moving `runs` metres farther out for every metre they go. Coming
    // down on it, the bristles need `sinksM` of a stroke to work their way in.
    slab: {
      rises: 1.15,
      reachM: 1.1,
      climbs: 4,
      frays: 0.16,
      crumbles: 0.3,
      chunkM3: 0.003,
      givesM: 0.02,
      sinksM: 0.09,
      runs: 6,
    },
    // A little snow doesn't pack or slide as a slab. It rides along in front of the brush, whichever way
    // that turns, till it's off the car: up to `deepM` deep against the bristles and `bankM` less on each
    // of the `squares` ahead. Scraps thinner than `crumbM` get caught up from `tidyM` beyond them, twice
    // as far if they're all alone, and what's riding flies off an edge from `flickM` away.
    ride: { deepM: 0.11, squares: 3, bankM: 0.04, crumbM: 0.05, tidyM: 0.07, flickM: 0.12 },
    mirrorM3: 0.0016,
  },
} satisfies GameDataInput['car'];
