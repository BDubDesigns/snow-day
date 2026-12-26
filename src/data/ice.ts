import type { GameDataInput } from './schema';

// Ice under the snow, what breaks it, and what salt does to it. The snow over it plays as it always
// has, so leaving the ice out changes nothing else.
export const ice = {
  // One frozen puddle across the front walk. Every edge is ragged.
  patch: { x: -3, z: 4.3, w: 1.62, d: 2.7, thickM: 0.026, ragged: 0.55 },
  // It cracks into plates about this big (m).
  plateM: 0.19,
  // Coming down on it with the edge of a shovel. The steel one breaks whole plates loose. The red one
  // only chips a little off the top.
  chop: {
    raiseS: 0.22,
    hitS: 0.31,
    doneS: 0.6,
    missM: 0.4,
    steel: { r: 0.21, takesM: 1 },
    red: { r: 0.12, takesM: 0.0105 },
  },
  // The hand spreader. `perS` is how quickly a spot fills up with salt, `needs` the most snow on top
  // it can still get through (m).
  salt: { nearM: 0.7, farM: 1.9, r: 0.5, perS: 2.1, needs: 0.045 },
  // Fully salted, ice this thick melts in a second (m). `perM` is the salt used up by a metre of it.
  melt: { mPerS: 0.00062, perM: 9, everyTicks: 6 },
  // Slush: how low it lies, how freely it runs, and how much snow it takes with it as it soaks in.
  slush: { pack: 0.7, runs: 0.72, soaksM: 1.35, eats: 0.2 },
  // Broken ice and slush still count as mess when there's this much (m).
  clearM: 0.007,
} satisfies GameDataInput['ice'];
