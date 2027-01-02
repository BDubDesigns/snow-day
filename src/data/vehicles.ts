import type { GameDataInput } from './schema';

// Everything they can drive besides the little car (drive.ts), one entry each: what it's called, what it costs
// and who's asking, where it stands till somebody takes it, how big it is, and how it goes. One more thing to
// drive is one more entry here, and one more body in src/view if none of the bodies there will do.
export const vehicles = {
  truck: {
    name: 'Old pickup',
    says: 'Runs good, heater works, ignore the rust. It gets through snow better than any car, and every tool you own fits in the back.',
    // Brandon, Jan 1: "a grand at first", and then whoever's selling it takes `takes` off for a favor (career.ts, `laurel`).
    // The missions alone don't pay for it, so there are a few ordinary ones to do as well (tests/saving.test.ts).
    // Both are there to be tuned.
    price: 1000,
    // Out by the road at the store's lot, in the metres of whatever it stands at: nose toward whoever's coming
    // out of the doors, and its side to the road. `noseDeg` is how far round from facing the road it's turned.
    stands: { at: 'store', x: 15.9, z: 23, noseDeg: 105 },
    size: { w: 1.96, d: 5.24 },
    body: {
      is: 'pickup',
      // Sun-faded green over cream, with one door off some other truck.
      paint: 0x47614c,
      band: 0xc9bd9c,
      odd: 0x8a8d8e,
      // Heights from the ground, and `z` toward the nose.
      tyre: { r: 0.372, w: 0.24, inM: 0.045 },
      archM: 0.455,
      sillM: 0.43,
      waistM: 0.93,
      beltM: 1.21,
      roofM: 1.8,
      noseM: 1.1,
      cowlZ: 1.02,
      cabZ: -0.64,
      // The box on the back: where it starts and stops, how wide it is inside, and how high its floor is.
      bed: { from: -2.47, to: -0.7, w: 1.6, floorM: 0.76 },
    },
    // Heavier than the car and slower to get going, and with nothing in the bed the back lets go early.
    // It stands higher on taller tyres, so it takes snow a good deal better, and the
    // deepest still slows it right down: a plow has plenty left to do.
    drive: {
      frontM: 1.77,
      rearM: 1.43,
      twist: 1.25,
      settles: 2.2,
      topMps: 21,
      pullMps2: 3.4,
      brakeMps2: 6.8,
      backMps: 5.5,
      rollMps2: 0.4,
      windPerM: 0.0032,
      steer: { mostRad: 0.6, perS: 4.2, halfAtMps: 17, catches: 0.6, nudge: 1 },
      grip: {
        front: 5,
        rear: 6.2,
        onSnow: 0.84,
        onBare: 1.35,
        stiff: 6,
        pullTakes: 0.5,
        slideLeaves: 0.16,
      },
      slideMps2: 1.5,
      deep: { fromM: 0.09, perM: 19, creepMps2: 1.2, creepMps: 3.6 },
      sinks: 0.66,
      ridePerS: 9,
      leans: 0.14,
      bounce: 0.16,
      round: { r: 0.98, alongM: 1.64 },
      sound: { pitch: 0.74, loud: 1.25 },
      camera: { backM: 7.8, lookUpM: 1.95, easePerS: 3.1, idleS: 1.1, fovMore: 14, pitchDeg: -9 },
    },
  },
} satisfies GameDataInput['vehicles'];
