import type { GameDataInput } from './schema';

// The snow itself: the grid it lives on, how deep it starts, and how it packs, slides and piles.
export const snow = {
  cols: 512,
  // It runs from behind the house to the far side of the road, so it isn't centred on the yard.
  rows: 572,
  midZM: 4.7,
  cellM: 0.05,
  depthM: 0.15,
  varyM: 0.025,
  varyPerM: 0.22,
  drift: { extraM: 0.13, reachM: 0.6 },
  packSquash: 0.45,
  slopeFresh: 2.6,
  slopeLoose: 0.78,
  slopeCrag: 0.3,
  slopePacked: 1.4,
  settle: { passes: 5, share: 0.24, minM: 0.0006 },
  crumble: { blockM: 0.13, rimM: 0.15, standM: 0.1, share: 0.7, waitS: [0.05, 0.75] },
  // Packed snow and broken ice landing on loose snow. `perM` is how fast it squashes what's under it with
  // every metre that comes down, `iceTimes` that for ice, `most` how packed that can get, and `lumps` how knobbly it lies.
  // More tossed on top `rolls` off whatever stands up, more the higher it is (per metre), and the heap `holds`
  // that much of the steepness it would have pushed together (0 to 1).
  sinks: { perM: 40, iceTimes: 4, most: 0.95, lumps: 1.6, rolls: 14, holds: 0.2 },
  churn: { byCut: 0.9, byShave: 0.3, byAdd: 0.9 },
} satisfies GameDataInput['snow'];
