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
  // A chop where the ice has already gone sends cracks out into what's round the hole, as far as `reachM`.
  // `by` is how much looser that makes it (0 to 1, where it breaks free), less of it further out. Once
  // it's `givesAt` loose, a chop breaks it from `moreM` further off.
  cracks: { reachM: 0.42, by: { steel: 0.5, red: 0.3 }, givesAt: 0.3, moreM: 0.12 },
  // Sliding a shovel in under it from the edge of a hole. `s` is how long a blade's width of solid ice
  // and `slabM` deep takes to come up, `openSaves` the share of that saved when nothing else holds it,
  // and `least` the share a mere sliver takes. It wiggles `hz` times a second meanwhile, and lifts by
  // `liftM` as it goes. Walking on only leans on it (`walkShare`), and no nearer than `nearM`. `seesM` is
  // how far ahead a blade on bare ice looks for a hole or some snow before it gives up, and `bulk` how
  // much more room slabs take up than flat ice.
  pry: {
    slabM: 0.32,
    s: { steel: 1.4, red: 3.6 },
    openSaves: 0.6,
    least: 0.25,
    hz: { steel: 3.4, red: 2.5 },
    liftM: 0.045,
    walkShare: 0.12,
    nearM: 1.15,
    seesM: 1,
    bulk: 4,
  },
  // The hand spreader. `perS` is how quickly a spot fills up with salt, `needs` the most snow on top
  // it can still get through to ice (m). `lbPerS` is what it shakes out, and they're told how much it
  // comes to every `tellLb`.
  salt: {
    name: 'Ice melt shaker',
    nearM: 0.7,
    farM: 1.9,
    r: 0.5,
    perS: 2.1,
    needs: 0.045,
    lbPerS: 0.2,
    tellLb: 10,
  },
  // Fully salted, ice this thick melts in a second (m). `perM` is the salt used up by a metre of it.
  melt: { mPerS: 0.00062, perM: 9, everyTicks: 6 },
  // Salt on plain snow. A kilo of snow uses up `perKg` of what a spot holds, which is `most` at the most,
  // and the more it holds the quicker it goes: `kgPerS` off a square metre at 1. So it works by weight,
  // and a whole walk takes a silly amount. Every kilo that goes leaves what's there `greys` greyer.
  // Slush off the ice weighs `slushKg` (a cubic metre), so that takes the most.
  onSnow: { perKg: 0.36, most: 4, kgPerS: 2.2, greys: 0.17, slushKg: 800 },
  // Slush: how low it lies, how freely it runs, and how much snow it takes with it as it soaks in.
  slush: { pack: 0.7, runs: 0.72, soaksM: 1.35, eats: 0.2 },
  // Broken ice and slush still count as mess when there's this much (m).
  clearM: 0.007,
} satisfies GameDataInput['ice'];
